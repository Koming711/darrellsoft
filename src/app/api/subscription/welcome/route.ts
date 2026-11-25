import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { getServerUser } from '@/lib/server-auth'
import { sanitizeError } from '@/lib/api-error'

/**
 * ACK popup "Selamat! Akun Anda telah aktif" (Task 100).
 *
 * POST → tandai popup sudah ditampilkan untuk akun ini (UserSetting key
 * 'welcome_aktif_shown'). Dipanggil beranda (/pembukaan) saat user MENUTUP
 * popup sambutan. Login hanya MENYAJIKAN payload popup bila flag belum ada,
 * jadi popup tidak akan hilang bila user menutup browser sebelum sempat
 * melihatnya (flag baru terbentuk setelah popup benar-benar ditutup).
 * Idempoten: panggilan ulang aman.
 */
export async function POST(request: NextRequest) {
  try {
    const user = getServerUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Tidak terautentikasi' }, { status: 401 })
    }

    await db.userSetting.upsert({
      where: { userId_key: { userId: user.id, key: 'welcome_aktif_shown' } },
      update: { value: '1' },
      create: { userId: user.id, key: 'welcome_aktif_shown', value: '1' },
    })

    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('welcome-ack error:', error)
    const message = sanitizeError(error, 'Terjadi kesalahan server')
    return NextResponse.json({ error: 'Terjadi kesalahan server', details: message }, { status: 500 })
  }
}
