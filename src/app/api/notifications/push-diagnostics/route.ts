// /api/notifications/push-diagnostics — data kesehatan Web Push milik user
// yang login (Task 175).
//
// Latar: keluhan owner "notif tidak muncul di luar aplikasi" — sampai kini
// SEMUA kegagalan push (tanpa perangkat terdaftar, kunci VAPID tidak cocok,
// subscription mati, modul web-push tak tersedia) hanya tercatat server-side
// dan TIDAK PERNAH terlihat di UI, sehingga tampak seperti "push mati total".
// Endpoint ini membuka data yang sama dengan yang dipakai server saat
// mengirim: kesehatan kunci VAPID, perangkat terdaftar, dan riwayat
// pengiriman terakhir (NotificationDelivery) — diisolasi per user (tidak
// pernah membocorkan data user lain / private key).
//
// Dipakai panel "Diagnostik Push" di Pengaturan → Notifikasi.

import { NextResponse, type NextRequest } from 'next/server'
import { getServerUser, requireAuth } from '@/lib/server-auth'
import { getPushDiagnostics } from '@/lib/push-server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const authErr = requireAuth(request)
  if (authErr) return authErr
  const user = getServerUser(request)!

  try {
    const diag = await getPushDiagnostics(user.id)
    return NextResponse.json({ ok: true, ...diag })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Gagal memuat diagnostik push' },
      { status: 500 }
    )
  }
}
