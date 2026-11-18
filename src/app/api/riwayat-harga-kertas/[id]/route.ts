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
    const menuErr = await requireGroupMenu(request, 'hitung-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params
    const body = await request.json()

    const item = await db.riwayatHargaKertas.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama). FIX: sebelumnya strict ownership (userId !== user.id
    // → 403) sehingga anggota grup selalu gagal mengubah riwayat milik Owner.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    const updated = await db.riwayatHargaKertas.update({
      where: { id },
      data: {
        namaCustomer: body.namaCustomer ?? item.namaCustomer,
        namaCetakan: body.namaCetakan ?? item.namaCetakan,
        namaSuplier: body.namaSuplier ?? item.namaSuplier,
        paperName: body.paperName ?? item.paperName,
        paperId: body.paperId ?? item.paperId,
        grammage: body.grammage ?? item.grammage,
        paperWidth: body.paperWidth ?? item.paperWidth,
        paperHeight: body.paperHeight ?? item.paperHeight,
        pricePerRim: body.pricePerRim ?? item.pricePerRim,
        quantity: body.quantity ?? item.quantity,
        lebarPotong: body.lebarPotong ?? item.lebarPotong,
        tinggiPotong: body.tinggiPotong ?? item.tinggiPotong,
        totalPrice: body.totalPrice ?? item.totalPrice,
        costPerPiece: body.costPerPiece ?? item.costPerPiece,
      }
    })

    emitDataChange(['papers'], user)

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error updating riwayat harga kertas:', error)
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
    const menuErr = await requireGroupMenu(request, 'hitung-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const item = await db.riwayatHargaKertas.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — riwayat milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    await db.riwayatHargaKertas.delete({ where: { id } })

    emitDataChange(['papers'], user)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting riwayat harga kertas:', error)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
