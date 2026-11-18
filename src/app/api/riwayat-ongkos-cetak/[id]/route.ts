import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, requireGroupMenu, canAccessRecord } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-ongkos-cetak')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params
    const body = await request.json()

    const item = await db.riwayatOngkosCetak.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama). FIX: sebelumnya strict ownership (userId !== user.id
    // → 403) sehingga anggota grup selalu gagal mengubah riwayat milik Owner.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    const updated = await db.riwayatOngkosCetak.update({
      where: { id },
      data: {
        namaCustomer: body.namaCustomer ?? item.namaCustomer,
        namaCetakan: body.namaCetakan ?? item.namaCetakan,
        machineName: body.machineName ?? item.machineName,
        machineId: body.machineId ?? item.machineId,
        jumlahWarna: body.jumlahWarna ?? item.jumlahWarna,
        warnaKhusus: body.warnaKhusus ?? item.warnaKhusus,
        hargaPlat: body.hargaPlat ?? item.hargaPlat,
        jumlahLembar: body.jumlahLembar ?? item.jumlahLembar,
        totalOngkosCetak: body.totalOngkosCetak ?? item.totalOngkosCetak,
        hargaPerLembar: body.hargaPerLembar ?? item.hargaPerLembar,
        machineId2: body.machineId2 ?? item.machineId2,
        machineName2: body.machineName2 ?? item.machineName2,
        jumlahWarna2: body.jumlahWarna2 ?? item.jumlahWarna2,
        warnaKhusus2: body.warnaKhusus2 ?? item.warnaKhusus2,
        hargaPlat2: body.hargaPlat2 ?? item.hargaPlat2,
        totalOngkosCetak2: body.totalOngkosCetak2 ?? item.totalOngkosCetak2,
      }
    })

    emitDataChange(['printing-costs'], user)

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error updating riwayat ongkos cetak:', error)
    return NextResponse.json({ error: 'Gagal mengupdate riwayat' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-ongkos-cetak')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const item = await db.riwayatOngkosCetak.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — riwayat milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    await db.riwayatOngkosCetak.delete({ where: { id } })

    emitDataChange(['printing-costs'], user)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting riwayat ongkos cetak:', error)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
