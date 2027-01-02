/**
 * Entitlement Offline 30 Hari (v338 — bagian L permintaan owner).
 *
 * Prinsip:
 * - Status langganan adalah keputusan SERVER. Setiap kali verifikasi online
 *   berhasil (verify-session), klien menyimpan BUKTI verifikasi terakhir
 *   per-uid: waktu versi server (serverTime), status langganan, nama paket,
 *   dan tanggal berakhir langganan.
 * - Selama ≤30 hari sejak verifikasi online terakhir, akun yang sudah
 *   terverifikasi boleh terus memakai aplikasi OFFLINE (fitur diizinkan).
 * - Setelah 30 hari tanpa verifikasi sukses → tampilkan PEMBERITAHUAN agar
 *   melakukan verifikasi online. Cache data dan transaksi offline yang
 *   belum tersinkron TIDAK PERNAH dihapus karena masa akses berakhir.
 * - Masa simpan cache ≠ masa izin pakai: cache tetap tersimpan walau masa
 *   akses offline berakhir.
 * - Anti-manipulasi jam perangkat: watermark 'ds_last_seen' diperbarui
 *   setiap aplikasi dibuka dan bersifat monoton naik — bila jam perangkat
 *   dimundur drastis, watermark dipakai agar masa offline tidak "mengulang"
 *   dari awal. Tanggal kedaluwarsa LANGGANAN tidak pernah dihitung dari
 *   waktu lokal perangkat (hanya dari data server).
 *
 * Penyimpanan: localStorage (kunci ds_offline_entitlement) — ringan,
 * tersinkron, dan cukup untuk bukti verifikasi; data bisnis tetap di
 * IndexedDB (local-cache) yang tidak tersentuh modul ini.
 */

export const OFFLINE_GRACE_DAYS = 30
const ENTITLEMENT_KEY = 'ds_offline_entitlement'
const LAST_SEEN_KEY = 'ds_last_seen'
const DAY_MS = 24 * 60 * 60 * 1000

export interface OfflineEntitlement {
  /** Waktu (epoch ms) versi SERVER saat verifikasi online terakhir sukses */
  verifiedAt: number
  /** Apakah langganan diizinkan server pada verifikasi terakhir */
  allowed: boolean
  /** Alasan status langganan (reason dari SubscriptionAccessInfo) */
  reason: string
  /** Nama paket (bila tersedia dari expiredLock/subscriptionAccess) */
  planName: string | null
  /** Tanggal berakhir langganan versi server (ISO string / null) */
  subscriptionEnd: string | null
  /** Apakah akun sedang terkunci expired-lock versi server */
  locked: boolean
  /** Waktu lokal saat bukti ini disimpan (epoch ms) — informasi/debug */
  savedAtLocal: number
}

/** Catat bahwa aplikasi dibuka SEKARANG (watermark anti-mundur jam). */
export function noteAppOpened(): void {
  if (typeof window === 'undefined') return
  try {
    const now = Date.now()
    const prev = Number(localStorage.getItem(LAST_SEEN_KEY) || 0)
    if (now > prev) localStorage.setItem(LAST_SEEN_KEY, String(now))
  } catch {
    /* storage penuh/blokir — abaikan */
  }
}

function readAll(): Record<string, OfflineEntitlement> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(ENTITLEMENT_KEY)
    return raw ? (JSON.parse(raw) as Record<string, OfflineEntitlement>) : {}
  } catch {
    return {}
  }
}

function writeAll(all: Record<string, OfflineEntitlement>): void {
  try {
    localStorage.setItem(ENTITLEMENT_KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
}

/**
 * Simpan/perbarui bukti verifikasi online terakhir untuk uid.
 * Dipanggil dari applyVerifyData setiap verify-session sukses dijawab
 * server (boleh valid:true maupun membawa expiredLock — keduanya bukti
 * bahwa server DIHUBUNGI dan menjawab saat itu).
 */
export function saveEntitlementFromVerify(
  uid: string,
  data: {
    serverTime?: number
    valid?: boolean
    subscriptionAccess?: { allowed?: boolean; reason?: string; message?: string; subscription?: { endDate?: string | null; plan?: { name?: string } | null } | null } | null
    expiredLock?: { locked?: boolean; planName?: string | null; expiredAt?: string | null } | null
  } | null
): void {
  if (!uid || !data) return
  // serverTime adalah waktu versi server; fallback waktu lokal bila server
  // belum mengirim (versi lama) — tetap aman untuk penghitungan grace.
  const verifiedAt =
    typeof data.serverTime === 'number' && data.serverTime > 0
      ? data.serverTime
      : Date.now()
  const sub = data.subscriptionAccess?.subscription || null
  const ent: OfflineEntitlement = {
    verifiedAt,
    allowed: data.valid === true && (data.subscriptionAccess ? data.subscriptionAccess.allowed !== false : true),
    reason: data.subscriptionAccess?.reason || (data.valid ? 'ok' : 'expired'),
    planName:
      data.expiredLock?.planName ||
      sub?.plan?.name ||
      null,
    subscriptionEnd:
      sub?.endDate ||
      data.expiredLock?.expiredAt ||
      null,
    locked: data.expiredLock?.locked === true,
    savedAtLocal: Date.now(),
  }
  const all = readAll()
  all[uid] = ent
  writeAll(all)
}

/** Ambil bukti verifikasi milik uid (null bila belum pernah verifikasi). */
export function getEntitlement(uid: string): OfflineEntitlement | null {
  if (!uid) return null
  return readAll()[uid] || null
}

export type OfflineAccessState =
  | { status: 'ok'; daysLeft: number; verifiedAt: number }
  | { status: 'overdue'; overdueDays: number; verifiedAt: number }
  | { status: 'never-verified' }

/**
 * Evaluasi masa akses offline uid SAAT INI.
 * - 'ok'      → masih dalam masa 30 hari sejak verifikasi online terakhir.
 * - 'overdue' → lebih dari 30 hari — tampilkan pemberitahuan verifikasi
 *               online (JANGAN menghapus apa pun).
 * - 'never-verified' → belum pernah ada bukti verifikasi (mis. perangkat
 *               baru / localStorage dibersihkan). Aplikasi berperilaku
 *               seperti versi lama (tanpa notifikasi masa offline).
 */
export function getOfflineAccessState(uid: string): OfflineAccessState {
  const ent = getEntitlement(uid)
  if (!ent || !ent.verifiedAt) return { status: 'never-verified' }
  const now = Date.now()
  // Anti-jam mundur: pakai waktu efektif terbesar antara jam sekarang dan
  // watermark kapan terakhir aplikasi terbuka.
  let lastSeen = 0
  try {
    lastSeen = Number(localStorage.getItem(LAST_SEEN_KEY) || 0)
  } catch {
    lastSeen = 0
  }
  const effectiveNow = Math.max(now, lastSeen)
  const elapsed = effectiveNow - ent.verifiedAt
  const days = elapsed / DAY_MS
  if (days <= OFFLINE_GRACE_DAYS) {
    return { status: 'ok', daysLeft: Math.max(0, OFFLINE_GRACE_DAYS - days), verifiedAt: ent.verifiedAt }
  }
  return { status: 'overdue', overdueDays: days - OFFLINE_GRACE_DAYS, verifiedAt: ent.verifiedAt }
}

/** Format sisa/lewat masa offline untuk pesan UI (bahasa Indonesia). */
export function describeOfflineState(state: OfflineAccessState): string {
  if (state.status === 'never-verified') return ''
  if (state.status === 'ok') {
    const d = Math.floor(state.daysLeft)
    if (d >= 1) {
      return `Mode offline aktif — verifikasi online terakhir ${new Date(state.verifiedAt).toLocaleDateString('id-ID')} (masa izin offline sisa ±${d} hari).`
    }
    const hours = Math.max(1, Math.floor(state.daysLeft * 24))
    return `Mode offline aktif — masa izin offline sisa ±${hours} jam. Hubungkan internet untuk verifikasi ulang.`
  }
  const d = Math.floor(state.overdueDays)
  return `Sudah lebih dari ${OFFLINE_GRACE_DAYS} hari (${d} hari lewat) sejak verifikasi online terakhir. Sambungkan internet untuk verifikasi ulang — data lokal dan transaksi offline tetap aman tersimpan.`
}
