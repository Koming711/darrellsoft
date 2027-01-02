import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  getServerUser,
  getDataFilter,
  requireAuth,
  requireGroupMenu,
} from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { sanitizeError } from '@/lib/api-error'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const papers = await db.paper.findMany({
      where: await getDataFilter(user),
      orderBy: { createdAt: 'desc' },
      include: { kategori: { select: { id: true, nama: true } } }
    })
    return NextResponse.json(papers, {
      headers: { 'Cache-Control': 'no-store, max-age=0' }
    })
  } catch (error: any) {
    console.error('Error fetching papers:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to fetch papers') },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'master-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json()
    const { name, grammage, width, height, pricePerRim, kategoriId, suplier } = body

    if (!name || !grammage || !width || !height || !pricePerRim) {
      return NextResponse.json(
        { error: 'All fields are required' },
        { status: 400 }
      )
    }

    // Kategori opsional — validasi pakai getDataFilter (grup-aware) agar
    // kategori milik sesama anggota grup juga valid (dropdown kategori
    // di Master Bahan memakai cakupan grup yang sama).
    let validKategoriId: string | null = null
    if (kategoriId) {
      const kategori = await db.kategori.findFirst({
        where: { id: String(kategoriId), ...(await getDataFilter(user)) }
      })
      if (!kategori) {
        return NextResponse.json(
          { error: 'Kategori tidak ditemukan' },
          { status: 400 }
        )
      }
      validKategoriId = kategori.id
    }

    const paper = await db.paper.create({
      data: {
        name,
        grammage: parseInt(grammage),
        width: parseFloat(width),
        height: parseFloat(height),
        pricePerRim: parseFloat(pricePerRim),
        kategoriId: validKategoriId,
        suplier: suplier ? String(suplier).trim() || null : null,
        userId: user?.id || null,
      },
      include: { kategori: { select: { id: true, nama: true } } }
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user?.id)

    // Broadcast realtime ke seluruh anggota grup (data perusahaan sama)
    emitDataChange(['papers'], user)

    return NextResponse.json(paper, { status: 201 })
  } catch (error: any) {
    console.error('Error creating paper:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to create paper') },
      { status: 500 }
    )
  }
}
