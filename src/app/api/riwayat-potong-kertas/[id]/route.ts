import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, requireGroupMenu, canAccessRecord, getGroupContext } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { validatePhotoDataUrl } from '@/lib/image-compress'
import { autoSyncLinkedHc } from '@/lib/potong-sync-apply'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'potong-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params
    const body = await request.json()

    const item = await db.riwayatPotongKertas.findUnique({ where: { id } })
    if (!item) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama). FIX: sebelumnya strict ownership (userId !== user.id
    // → 403) sehingga anggota grup selalu gagal mengubah riwayat milik Owner.
    if (!(await canAccessRecord(user, item.userId))) {
      return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
    }

    const updated = await db.riwayatPotongKertas.update({
      where: { id },
      data: {
        namaCustomer: body.namaCustomer ?? item.namaCustomer,
        namaCetakan: body.namaCetakan ?? item.namaCetakan,
        paperName: body.paperName ?? item.paperName,
        paperId: body.paperId ?? item.paperId,
        grammage: body.grammage ?? item.grammage,
        paperWidth: body.paperWidth ?? item.paperWidth,
        paperHeight: body.paperHeight ?? item.paperHeight,
        cutWidth: body.cutWidth ?? item.cutWidth,
        cutHeight: body.cutHeight ?? item.cutHeight,
        quantity: body.quantity ?? item.quantity,
        setelanKertas: body.setelanKertas ?? item.setelanKertas,
        sheetsNeeded: body.sheetsNeeded ?? item.sheetsNeeded,
        totalPrice: body.totalPrice ?? item.totalPrice,
        pricePerSheet: body.pricePerSheet ?? item.pricePerSheet,
        efficiency: body.efficiency ?? item.efficiency,
        strategy: body.strategy ?? item.strategy,
        jumlahPesanan: body.jumlahPesanan ?? item.jumlahPesanan,
        berapaMata: body.berapaMata ?? item.berapaMata,
        namaSuplier: body.namaSuplier ?? item.namaSuplier,
        resultData: body.resultData ?? item.resultData,
        photoUrl: body.photoUrl === undefined ? item.photoUrl : validatePhotoDataUrl(body.photoUrl),
      }
    })

    // === AUTO-SYNC (permintaan user: "data di hitung cetakan turut berubah"):
    // begitu riwayat Potong Kertas diupdate, Hitung Cetakan yang terhubung
    // (pkRiwayatId) langsung diperbarui — field sumber + nilai turunan dihitung
    // ulang, input manual dipertahankan, snapshot & riwayat audit diperbarui.
    // Cakupan grup-aware: HC milik ANGGOTA GRUP mana pun (bukan hanya milik
    // pemilik PK) ikut disinkronkan — data perusahaan bersama.
    const gctx = await getGroupContext(user.id)
    const syncScope = gctx?.memberIds?.length ? gctx.memberIds : [user.id]
    const autoSync = await autoSyncLinkedHc(updated, syncScope)

    emitDataChange(['riwayat-potong-kertas'], user)

    return NextResponse.json({ ...updated, autoSync })
  } catch (error) {
    console.error('Error updating riwayat potong kertas:', error)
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
    const menuErr = await requireGroupMenu(request, 'potong-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const item = await db.riwayatPotongKertas.findUnique({ where: { id } })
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

    await db.riwayatPotongKertas.delete({ where: { id } })

    emitDataChange(['riwayat-potong-kertas'], user)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting riwayat potong kertas:', error)
    return NextResponse.json({ error: 'Gagal menghapus' }, { status: 500 })
  }
}
