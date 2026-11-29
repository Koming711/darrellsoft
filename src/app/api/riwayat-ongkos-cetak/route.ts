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
    // editor: tombol "Invoice" di Hitung Ongkos Cetak → /invoice?riwayatOngkosCetak=
    // <id> — pola sama dengan GET ?id= riwayat-cetakan & riwayat-finishing).
    if (id) {
      const riwayat = await db.riwayatOngkosCetak.findFirst({
        where: { id, ...dataFilter }
      })
      if (!riwayat) {
        return NextResponse.json({ error: 'Riwayat not found' }, { status: 404 })
      }
      return NextResponse.json(riwayat)
    }

    const riwayat = await db.riwayatOngkosCetak.findMany({
      where: dataFilter,
      orderBy: { createdAt: 'desc' }
    })
    return NextResponse.json(riwayat)
  } catch (error) {
    console.error('Error fetching riwayat ongkos cetak:', error)
    return NextResponse.json({ error: 'Failed to fetch riwayat' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-ongkos-cetak')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const body = await request.json()

    const riwayat = await db.riwayatOngkosCetak.create({
      data: {
        namaCustomer: body.namaCustomer || '',
        namaCetakan: body.namaCetakan || '',
        machineName: body.machineName || '',
        machineId: body.machineId || '',
        jumlahWarna: body.jumlahWarna || '0',
        warnaKhusus: body.warnaKhusus || '0',
        hargaPlat: body.hargaPlat || '0',
        jumlahLembar: body.jumlahLembar || '0',
        totalOngkosCetak: body.totalOngkosCetak || 0,
        hargaPerLembar: body.hargaPerLembar || 0,
        machineId2: body.machineId2 || '',
        machineName2: body.machineName2 || '',
        jumlahWarna2: body.jumlahWarna2 || '0',
        warnaKhusus2: body.warnaKhusus2 || '0',
        hargaPlat2: body.hargaPlat2 || '0',
        totalOngkosCetak2: body.totalOngkosCetak2 || 0,
        userId: user?.id || null,
      }
    })

    emitDataChange(['printing-costs'], user)

    return NextResponse.json(riwayat, { status: 201 })
  } catch (error) {
    console.error('Error creating riwayat ongkos cetak:', error)
    return NextResponse.json({ error: 'Failed to save riwayat' }, { status: 500 })
  }
}
