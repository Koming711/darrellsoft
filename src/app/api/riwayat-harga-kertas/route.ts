import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu, canAccessRecord } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    // GET ?id=<id> → ambil SATU riwayat harga kertas (deep-link Buat PO dari
    // halaman Hitung Harga Kertas: /purchase-order?hargaKertasId=<id> — editor
    // PO mem-fetch record ini utk prefill item PO). Pola sama dgn
    // /api/riwayat-potong-kertas?id= yang dipakai referensi PO.
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (id) {
      const item = await db.riwayatHargaKertas.findUnique({
        where: { id },
      })
      if (!item) {
        return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
      }
      // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
      // perusahaan sama) — konsisten dgn PUT/DELETE handler [id] route.
      if (!(await canAccessRecord(user, item.userId))) {
        return NextResponse.json({ error: 'Riwayat tidak ditemukan' }, { status: 404 })
      }
      return NextResponse.json(item)
    }
    const riwayat = await db.riwayatHargaKertas.findMany({
      where: await getDataFilter(user),
      orderBy: { createdAt: 'desc' }
    })
    return NextResponse.json(riwayat)
  } catch (error) {
    console.error('Error fetching riwayat harga kertas:', error)
    return NextResponse.json({ error: 'Failed to fetch riwayat' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const body = await request.json()

    const riwayat = await db.riwayatHargaKertas.create({
      data: {
        namaCustomer: body.namaCustomer || '',
        namaCetakan: body.namaCetakan || '',
        namaSuplier: body.namaSuplier || '',
        paperName: body.paperName || '',
        paperId: body.paperId || '',
        grammage: body.grammage || '0',
        paperWidth: body.paperWidth || '0',
        paperHeight: body.paperHeight || '0',
        pricePerRim: body.pricePerRim || '0',
        quantity: body.quantity || '0',
        lebarPotong: body.lebarPotong || '0',
        tinggiPotong: body.tinggiPotong || '0',
        totalPrice: body.totalPrice || 0,
        costPerPiece: body.costPerPiece || 0,
        userId: user?.id || null,
      }
    })

    emitDataChange(['papers'], user)

    return NextResponse.json(riwayat, { status: 201 })
  } catch (error) {
    console.error('Error creating riwayat harga kertas:', error)
    return NextResponse.json({ error: 'Failed to save riwayat' }, { status: 500 })
  }
}
