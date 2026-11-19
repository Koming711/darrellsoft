import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { validateDeviceSession } from '@/lib/device-session'

/**
 * POST /api/internal/socket-auth — VALIDASI ROLE UNTUK ROOM 'admins'
 * (mini-services/notif-service, socket.io).
 *
 * Keamanan notifikasi pendaftaran (spesifikasi realtime notif):
 * - JANGAN mempercayai role yang dikirim browser. Role diambil dari DATABASE.
 * - Bind perangkat: deviceToken harus cocok dengan DeviceSession aktif milik
 *   user tsb (mekanisme yang sama dengan heartbeat verify-session) — jadi
 *   user biasa tidak bisa menyaru admin hanya dengan mengetahui userId-nya.
 * - Endpoint INTERNAL: hanya boleh dipanggil mini-service notif-service
 *   (server-side). Browser ditolak via secret header x-notif-secret — nilai
 *   secret tidak pernah dikirim ke client.
 *
 * Body : { userId, username, deviceToken }
 * Reply: { ok: true, isAdmin: boolean, role: string }
 *
 * Fail-closed: error apapun → isAdmin: false (tidak join room admins).
 * Riwayat notifikasi tetap aman karena fanout DB tetap berjalan.
 */
export async function POST(request: NextRequest) {
  const SECRET = process.env.NOTIF_WS_SECRET || 'ds-notif-internal-v1'
  if (request.headers.get('x-notif-secret') !== SECRET) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const userId = String(body?.userId || '').slice(0, 64)
    const username = String(body?.username || '').slice(0, 64)
    const deviceToken = String(body?.deviceToken || '').slice(0, 200)

    if (!userId) {
      return NextResponse.json({ ok: true, isAdmin: false, role: '' })
    }

    // 1) Role SELALU dari database — bukan dari browser.
    const pg = await db.pengguna.findUnique({
      where: { id: userId },
      select: { role: true, username: true },
    })
    const role = pg?.role || ''

    // Hanya superadmin/admin yang boleh join room admins (penerima notifikasi
    // pendaftaran). Manager/owner/user/demo → tidak.
    const isAdmin = role === 'superadmin' || role === 'admin'
    if (!isAdmin) {
      return NextResponse.json({ ok: true, isAdmin: false, role })
    }

    // 2) Validasi sesi perangkat (aturan Login 1 Perangkat yang sama dengan
    //    heartbeat). Status 'skip' berarti toggle single-device mati →
    //    fail-open konsisten dengan perilaku aplikasi.
    const check = await validateDeviceSession({
      userId,
      username: username || pg?.username || '',
      role,
      deviceToken: deviceToken || null,
      userAgent: 'notif-service',
    })

    const deviceOk = check.status === 'ok' || check.status === 'skip'
    return NextResponse.json({ ok: true, isAdmin: deviceOk, role })
  } catch (e) {
    console.warn('[api/internal/socket-auth] error:', e)
    return NextResponse.json({ ok: false, isAdmin: false, role: '' })
  }
}
