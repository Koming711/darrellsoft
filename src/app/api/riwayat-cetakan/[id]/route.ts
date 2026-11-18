import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, requireGroupMenu, canAccessRecord } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { validatePhotoDataUrl } from '@/lib/image-compress'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-cetakan')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params
    const body = await request.json()

    const item = await db.riwayatCetakan.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama). FIX: sebelumnya strict ownership (userId !== user.id
    // → 403) sehingga anggota grup selalu gagal mengubah riwayat milik Owner.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    const updated = await db.riwayatCetakan.update({
      where: { id },
      data: {
        printName: body.printName ?? item.printName,
        customerName: body.customerName ?? item.customerName,
        namaSuplier: body.namaSuplier ?? item.namaSuplier,
        paperName: body.paperName ?? item.paperName,
        paperGrammage: body.paperGrammage ?? item.paperGrammage,
        paperLength: body.paperLength ?? item.paperLength,
        paperWidth: body.paperWidth ?? item.paperWidth,
        cutWidth: body.cutWidth ?? item.cutWidth,
        cutHeight: body.cutHeight ?? item.cutHeight,
        quantity: body.quantity ?? item.quantity,
        jumlahPesanan: body.jumlahPesanan ?? item.jumlahPesanan,
        berapaMata: body.berapaMata ?? item.berapaMata,
        bbs: typeof body.bbs === 'boolean' ? body.bbs : item.bbs,
        bbk: typeof body.bbk === 'boolean' ? body.bbk : item.bbk,
        setelanKertas: body.setelanKertas ?? item.setelanKertas,
        warna: body.warna ?? item.warna,
        warnaKhusus: body.warnaKhusus ?? item.warnaKhusus,
        machineName: body.machineName ?? item.machineName,
        hargaPlat: body.hargaPlat ?? item.hargaPlat,
        ongkosCetak: body.ongkosCetak ?? item.ongkosCetak,
        ongkosCetakDetail: body.ongkosCetakDetail ?? item.ongkosCetakDetail,
        machineName2: body.machineName2 ?? item.machineName2,
        warna2: body.warna2 ?? item.warna2,
        warnaKhusus2: body.warnaKhusus2 ?? item.warnaKhusus2,
        hargaPlat2: body.hargaPlat2 ?? item.hargaPlat2,
        ongkosCetak2: body.ongkosCetak2 ?? item.ongkosCetak2,
        ongkosCetak2Detail: body.ongkosCetak2Detail ?? item.ongkosCetak2Detail,
        totalPaperPrice: body.totalPaperPrice ?? item.totalPaperPrice,
        pricePerSheet: body.pricePerSheet ?? item.pricePerSheet,
        finishingNames: body.finishingNames ?? item.finishingNames,
        finishingBreakdown: body.finishingBreakdown ?? item.finishingBreakdown,
        finishingCost: body.finishingCost ?? item.finishingCost,
        packingCost: body.packingCost ?? item.packingCost,
        shippingCost: body.shippingCost ?? item.shippingCost,
        otherCost: body.otherCost ?? item.otherCost,
        otherCost2: body.otherCost2 ?? item.otherCost2,
        otherCostLabel: body.otherCostLabel ?? item.otherCostLabel,
        otherCostLabel2: body.otherCostLabel2 ?? item.otherCostLabel2,
        glueCost: body.glueCost ?? item.glueCost,
        glueBorongan: body.glueBorongan ?? item.glueBorongan,
        glueLengthCm: body.glueLengthCm ?? item.glueLengthCm,
        glueCostPerCm: body.glueCostPerCm ?? item.glueCostPerCm,
        subTotal: body.subTotal ?? item.subTotal,
        profitPercent: body.profitPercent ?? item.profitPercent,
        profitAmount: body.profitAmount ?? item.profitAmount,
        grandTotal: body.grandTotal ?? item.grandTotal,
        pkRiwayatId: body.pkRiwayatId === undefined ? item.pkRiwayatId : (body.pkRiwayatId || null),
        photoUrl: body.photoUrl === undefined ? item.photoUrl : validatePhotoDataUrl(body.photoUrl),
      }
    })

    emitDataChange(['riwayat-cetakan'], user)

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error updating riwayat cetakan:', error)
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
    const menuErr = await requireGroupMenu(request, 'hitung-cetakan')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    // Find the item first to check ownership
    const item = await db.riwayatCetakan.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware access (sendiri / sesama anggota grup), dengan pengecualian:
    // Pengecualian: catatan YATIM (pemilik sudah dihapus / tanpa pemilik)
    // boleh dibersihkan oleh user login mana pun — tanpa ini catatan tidak
    // pernah bisa dihapus siapa pun.
    if (!(await canAccessRecord(user, item.userId))) {
      let orphaned = !item.userId
      if (!orphaned) {
        const owner = await db.pengguna.findUnique({ where: { id: item.userId }, select: { id: true } })
        orphaned = !owner
      }
      if (!orphaned) {
        return NextResponse.json({ error: 'Riwayat ini milik akun lain' }, { status: 403 })
      }
    }

    await db.riwayatCetakan.delete({ where: { id } })

    emitDataChange(['riwayat-cetakan'], user)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting riwayat cetakan:', error)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
