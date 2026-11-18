// realtime-data — broadcast "data perusahaan berubah" ke seluruh akun grup
// via mini-service socket.io (mini-services/notif-service, port 3003).
//
// SKEMA DATA PERUSAHAAN: seluruh akun dalam satu grup bekerja pada SATU
// dataset perusahaan yang sama (scope = userId seluruh anggota grup, lihat
// getDataFilter/canAccessRecord di server-auth). Setiap mutasi API data
// bisnis memanggil emitDataChange(entity, user) agar semua perangkat anggota
// grup (owner/admin/staf) langsung memuat ulang data TANPA polling database
// — kuota Supabase tidak terpakai untuk sinkronisasi.
//
// Fire-and-forget: KESALAHAN TIDAK PERNAH melempar — alur API utama tidak
// boleh gagal hanya karena broadcast realtime tidak terkirim (mis. service
// mati di serverless). Client tetap punya fallback (smart-cache TTL +
// refresh saat reconnect/visibility).

import { getGroupContext } from '@/lib/server-auth'

const NOTIF_WS_URL = process.env.NOTIF_WS_URL || 'http://127.0.0.1:3005'
const NOTIF_WS_SECRET = process.env.NOTIF_WS_SECRET || 'ds-notif-internal-v1'

/**
 * emitDataChange — kirim event 'data-change' ke room socket seluruh akun
 * yang berhak melihat data perusahaan:
 * - Anggota grup aktif  → room `user:<id>` SEMUA anggota grup (data sama).
 * - Bukan anggota grup  → room `user:<id>` miliknya sendiri (perangkat lain
 *   akun yang sama tetap ikut memuat ulang).
 *
 * @param entities daftar entity yang berubah (id dari DataEntity di
 *                 data-sync.ts, mis. 'papers', 'invoice', 'stock-bahan').
 * @param user     user yang melakukan mutasi (untuk resolve scope grup).
 */
export function emitDataChange(
  entities: string[],
  user: { id: string } | null | undefined,
): void {
  if (!entities.length || !user?.id) return
  // Fire-and-forget async: resolve keanggotaan grup dulu (query DB ringan,
  // ber-cache 3 dtk di server-auth), lalu POST ke socket service.
  void (async () => {
    try {
      let userIds = [user.id]
      try {
        const ctx = await getGroupContext(user.id)
        if (ctx && ctx.memberIds.length > 0) userIds = ctx.memberIds
      } catch {
        /* fallback: kirim ke room sendiri saja */
      }

      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 2000)
      await fetch(`${NOTIF_WS_URL}/emit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-notif-secret': NOTIF_WS_SECRET,
        },
        body: JSON.stringify({
          kind: 'data-change',
          entities: entities.slice(0, 10).map((e) => String(e).slice(0, 40)),
          userIds: userIds.slice(0, 64).map((u) => String(u).slice(0, 64)),
          actorId: String(user.id).slice(0, 64),
        }),
        signal: controller.signal,
      }).catch(() => {
        /* service mati / timeout — abaikan, polling fallback tetap jalan */
      }).finally(() => clearTimeout(timer))
    } catch {
      /* jangan pernah throw */
    }
  })()
}
