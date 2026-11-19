// /api/notifications/push-sound — preferensi SUARA push notification per user.
//
// - POST { on: boolean } → simpan Setting 'push_sound:<userId>' ('1'/'0').
//   Dipakai server saat membangun payload push (payload.sound) — Service
//   Worker memakainya utk silent notification (Task 60 spec: "Sediakan
//   pengaturan suara notifikasi" + hormati mode senyap perangkat).
// - GET → { on: boolean } (default true bila belum pernah diatur).
// - Autentikasi: semua user login (Owner juga menerima push pengingat
//   langganan — preferensi suara berlaku umum, bukan hanya admin).
import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { getServerUser, requireAuth } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

const keyFor = (userId: string) => `push_sound:${userId}`

export async function GET(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr
    const user = getServerUser(request)!
    const row = await db.setting
      .findUnique({ where: { key: keyFor(user.id) }, select: { value: true } })
      .catch(() => null)
    return NextResponse.json({ on: row?.value !== '0' })
  } catch {
    return NextResponse.json({ on: true })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr
    const user = getServerUser(request)!

    const body = await request.json().catch(() => ({}))
    const on = body?.on !== false // default nyala

    await db.setting.upsert({
      where: { key: keyFor(user.id) },
      update: { value: on ? '1' : '0' },
      create: { key: keyFor(user.id), value: on ? '1' : '0' },
    })

    return NextResponse.json({ success: true, on })
  } catch (error) {
    console.error('Push sound setting error:', error)
    return NextResponse.json({ error: 'Gagal menyimpan preferensi suara push' }, { status: 500 })
  }
}
