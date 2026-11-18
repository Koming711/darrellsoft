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
    const menuErr = await requireGroupMenu(request, 'hitung-finishing')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params
    const body = await request.json()

    const item = await db.riwayatFinishing.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama). FIX: sebelumnya strict ownership (userId !== user.id
    // → 403) sehingga anggota grup selalu gagal mengubah riwayat milik Owner.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    const updated = await db.riwayatFinishing.update({
      where: { id },
      data: {
        namaCustomer: body.namaCustomer ?? item.namaCustomer,
        namaCetakan: body.namaCetakan ?? item.namaCetakan,
        jumlahLembar: body.jumlahLembar ?? item.jumlahLembar,
        lebarCm: body.lebarCm ?? item.lebarCm,
        tinggiCm: body.tinggiCm ?? item.tinggiCm,
        finishingNames: body.finishingNames ?? item.finishingNames,
        finishingIds: body.finishingIds ?? item.finishingIds,
        totalCost: body.totalCost ?? item.totalCost,
        hargaPerLembar: body.hargaPerLembar ?? item.hargaPerLembar,
      }
    })

    emitDataChange(['finishings'], user)

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error updating riwayat finishing:', error)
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
    const menuErr = await requireGroupMenu(request, 'hitung-finishing')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const item = await db.riwayatFinishing.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — riwayat milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    await db.riwayatFinishing.delete({ where: { id } })

    emitDataChange(['finishings'], user)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting riwayat finishing:', error)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
