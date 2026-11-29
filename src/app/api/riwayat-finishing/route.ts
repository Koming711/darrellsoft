import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const dataFilter = await getDataFilter(user)
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')

    // Jika ID disediakan, ambil satu record spesifik (dipakai alur Invoice
    // editor: tombol "Invoice" di Hitung Finishing → /invoice?riwayatFinishing=
    // <id> — pola sama dengan GET ?id= riwayat-cetakan).
    if (id) {
      const riwayat = await db.riwayatFinishing.findFirst({
        where: { id, ...dataFilter }
      })
      if (!riwayat) {
        return NextResponse.json({ error: 'Riwayat not found' }, { status: 404 })
      }
      return NextResponse.json(riwayat)
    }

    const riwayat = await db.riwayatFinishing.findMany({
      where: dataFilter,
      orderBy: { createdAt: 'desc' }
    })
    return NextResponse.json(riwayat)
  } catch (error) {
    console.error('Error fetching riwayat finishing:', error)
    return NextResponse.json({ error: 'Failed to fetch riwayat' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-finishing')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const body = await request.json()

    const riwayat = await db.riwayatFinishing.create({
      data: {
        namaCustomer: body.namaCustomer || '',
        namaCetakan: body.namaCetakan || '',
        jumlahLembar: body.jumlahLembar || '0',
        lebarCm: body.lebarCm || '0',
        tinggiCm: body.tinggiCm || '0',
        finishingNames: body.finishingNames || '',
        finishingIds: body.finishingIds || '',
        totalCost: body.totalCost || 0,
        hargaPerLembar: body.hargaPerLembar || 0,
        userId: user?.id || null,
      }
    })

    emitDataChange(['finishings'], user)

    return NextResponse.json(riwayat, { status: 201 })
  } catch (error) {
    console.error('Error creating riwayat finishing:', error)
    return NextResponse.json({ error: 'Failed to save riwayat' }, { status: 500 })
  }
}
