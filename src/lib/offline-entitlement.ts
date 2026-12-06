/**
 * Offline Entitlement (spesifikasi L) — bukti langganan terverifikasi server
 * untuk masa offline (maks 30 hari sejak verifikasi online terakhir).
 *
 * Cara kerja:
 * - Setiap kali verify-session ONLINE sukses & subscriptionAccess.allowed,
 *   server menyertakan `entitlement` bertanda tangan HMAC (dirahasiakan di
 *   server — tidak bisa dipalsukan klien). Klien menyimpan snapshot itu.
 * - offlineUntil berasal dari SERVER (verifiedAt + 30 hari) — BUKAN dihitung
 *   dari jam perangkat (spesifikasi L6). Saat offline, klien hanya MEMBANDING
 *   tanggal sekarang vs offlineUntil dari server untuk menampilkan status.
 * - Masa offline berakhir → hanya NOTIFIKASI "verifikasi online diperlukan"
 *   (spesifikasi L7) — TIDAK mengunci data, TIDAK menghapus cache/transaksi
 *   (spesifikasi L8: cache ≠ izin pakai; cache tetap tersimpan).
 * - Role bebas langganan (admin/superadmin/manager/user) tidak punya gate →
 *   tidak perlu entitlement.
 *
 * Penyimpanan: localStorage per-uid (`ds_entitlement:<uid>`) — terisolasi
 * antar akun, bertahan lintas restart, TIDAK dihapus logout/update.
 */

export interface OfflineEntitlement {
  /** Versi format entitlement */
  v: 1
  /** Pemilik entitlement */
  uid: string
  /** Username (informasi tampilan) */
  username: string
  /** Waktu verifikasi online terakhir yang sukses (epoch ms, dari server) */
  verifiedAt: number
  /** Batas masa offline (epoch ms, dari server = verifiedAt + 30 hari) */
  offlineUntil: number
  /** Info langganan saat verifikasi (untuk tampilan) */
  planName: string | null
  subscriptionStatus: string | null
  subscriptionEndDate: string | null
  /** HMAC-SHA256 dari server: uid|verifiedAt|offlineUntil */
  sig: string
}

/** Masa akses offline maksimum sejak verifikasi online terakhir (30 hari). */
export const OFFLINE_GRACE_MS = 30 * 24 * 60 * 60 * 1000

const KEY_PREFIX = 'ds_entitlement:'

function storageKey(uid: string): string {
  return `${KEY_PREFIX}${uid}`
}

/** Simpan/refresh entitlement (dipanggil dari applyVerifyData saat online). */
export function storeEntitlement(ent: OfflineEntitlement): void {
  if (typeof window === 'undefined' || !ent?.uid || !ent.sig) return
  try {
    localStorage.setItem(storageKey(String(ent.uid)), JSON.stringify(ent))
  } catch { /* storage penuh — bukan fatal */ }
}

/** Ambil entitlement tersimpan uid (null bila tidak ada/rusak). */
export function getEntitlement(uid: string): OfflineEntitlement | null {
  if (typeof window === 'undefined' || !uid) return null
  try {
    const raw = localStorage.getItem(storageKey(String(uid)))
    if (!raw) return null
    const parsed = JSON.parse(raw) as OfflineEntitlement
    if (!parsed?.uid || parsed.uid !== String(uid) || !parsed.sig || !parsed.offlineUntil) return null
    return parsed
  } catch {
    return null
  }
}

export interface OfflineGraceState {
  /** Tidak ada entitlement sama sekali (belum pernah verifikasi / role bebas) */
  missing: boolean
  /** Masih dalam masa offline 30 hari */
  withinGrace: boolean
  /** Sisa hari masa offline (dibulatkan ke bawah; bisa 0/negatif) */
  daysLeft: number
  offlineUntil: number
  lastVerifiedAt: number
}

/**
 * Status masa offline uid. CATATAN: waktu perangkat dipakai HANYA untuk
 * membandingkan terhadap offlineUntil yang ditetapkan server — tanggal
 * kedaluwarsa LANGGANAN itu sendiri tidak pernah diubah dari klien (L6).
 */
export function getOfflineGraceState(uid: string): OfflineGraceState {
  const ent = getEntitlement(uid)
  if (!ent) {
    return { missing: true, withinGrace: false, daysLeft: 0, offlineUntil: 0, lastVerifiedAt: 0 }
  }
  const now = Date.now()
  const withinGrace = now <= ent.offlineUntil
  const daysLeft = Math.floor((ent.offlineUntil - now) / (24 * 60 * 60 * 1000))
  return {
    missing: false,
    withinGrace,
    daysLeft,
    offlineUntil: ent.offlineUntil,
    lastVerifiedAt: ent.verifiedAt,
  }
}

/**
 * Perbarui entitlement dari field `entitlement` di respons verify-session.
 * Mengembalikan true bila field valid dan tersimpan.
 */
export function applyEntitlementFromServer(uid: string, data: unknown): boolean {
  try {
    const ent = (data as { entitlement?: OfflineEntitlement })?.entitlement
    if (!ent || !ent.sig || !ent.offlineUntil || !ent.verifiedAt) return false
    if (String(ent.uid) !== String(uid)) return false
    storeEntitlement({ ...ent, uid: String(uid) })
    return true
  } catch {
    return false
  }
}
