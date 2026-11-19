// /api/notifications/test-push — kirim REAL Web Push (notifikasi sistem operasi)
// ke semua perangkat AKTIF milik user yang login.
//
// Tujuan (Task 68): admin/superadmin bisa MENGUJI "push di luar aplikasi"
// langsung dari Pengaturan → Notifikasi — tanpa harus menunggu pendaftaran
// baru. Notifikasi tes SELALU tampil sebagai notifikasi sistem (service
// worker bypass cek fokus untuk type 'test'), sehingga mendukung verifikasi:
// - Android (Chrome/Firefox): layar kunci, aplikasi lain, browser background.
// - iOS 16.4+ (Safari PWA): harus dari ikon Home Screen (standalone).
// - Windows 10/11 (Chrome/Edge): muncul sebagai toast notification OS.
//
// Keamanan: hanya user login; push HANYA ke device milik user itu sendiri
// (isolasi per user, sama seperti /api/notifications/devices).

import { NextRequest, NextResponse } from 'next/server'
import { getServerUser, requireAuth } from '@/lib/server-auth'
import { sendWebPushToUser } from '@/lib/push-server'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const authErr = requireAuth(request)
  if (authErr) return authErr
  const user = getServerUser(request)!

  // Payload tes — id unik per klik (tag + renotify di SW → tiap tes muncul
  // sebagai notifikasi baru, tidak menimpa yang lain).
  const result = await sendWebPushToUser(user.id, {
    id: `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'TES PUSH DARRELLSOFT',
    body:
      'Jika notifikasi sistem ini muncul di perangkat Anda (HP/desktop), ' +
      'push notification Darrellsoft berfungsi — termasuk saat aplikasi ditutup.',
    link: '/administrasi/pengaturan/notifikasi',
    type: 'test',
    // sound sengaja tidak diisi → server memakai preferensi push_sound:<uid>
  })

  return NextResponse.json({
    ok: true,
    sent: result.sent,
    failed: result.failed,
  })
}
