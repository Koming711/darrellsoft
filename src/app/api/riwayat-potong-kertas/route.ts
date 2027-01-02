import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth , requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { generatePotongKertasNumber, previewPotongKertasNumber } from '@/lib/doc-number'
import { validatePhotoDataUrl } from '@/lib/image-compress'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const dataFilter = await getDataFilter(user)
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const preview = searchParams.get('preview')

    // Preview next number
    if (preview === 'next-number') {
      const nextNumber = await previewPotongKertasNumber(dataFilter)
      return NextResponse.json({ nextNumber })
    }

    // If an ID is provided, fetch a single specific record
    if (id) {
      const riwayat = await db.riwayatPotongKertas.findFirst({
        where: { id, ...dataFilter }
      })
      if (!riwayat) {
        return NextResponse.json({ error: 'Riwayat not found' }, { status: 404 })
      }
      return NextResponse.json(riwayat)
    }

    // Otherwise fetch all records
    // Urut per TANGGAL TERAKHIR DISIMPAN (updatedAt) — konsisten dgn halaman
    // riwayat hitung cetakan: riwayat yang diedit & disimpan naik ke atas tabel.
    const riwayat = await db.riwayatPotongKertas.findMany({
      where: dataFilter,
      orderBy: { updatedAt: 'desc' }
    })
    return NextResponse.json(riwayat)
  } catch (error) {
    console.error('Error fetching riwayat potong kertas:', error)
    return NextResponse.json({ error: 'Failed to fetch riwayat' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'potong-kertas')
    if (menuErr) return menuErr
    const user = getServerUser(request)!

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json()

    // Generate sequential number (never reuses deleted numbers)
    const dataFilter = await getDataFilter(user)
    const nomorUrut = await generatePotongKertasNumber(dataFilter)

    const riwayat = await db.riwayatPotongKertas.create({
      data: {
        nomorUrut,
        namaCustomer: body.namaCustomer || '',
        namaCetakan: body.namaCetakan || '',
        paperName: body.paperName || '',
        paperId: body.paperId || '',
        grammage: body.grammage || '0',
        paperWidth: body.paperWidth || '0',
        paperHeight: body.paperHeight || '0',
        cutWidth: body.cutWidth || '0',
        cutHeight: body.cutHeight || '0',
        quantity: body.quantity || '0',
        setelanKertas: body.setelanKertas || '0',
        sheetsNeeded: body.sheetsNeeded || '0',
        totalPrice: body.totalPrice || 0,
        pricePerSheet: body.pricePerSheet || 0,
        efficiency: body.efficiency || 0,
        strategy: body.strategy || '',
        jumlahPesanan: body.jumlahPesanan || '',
        berapaMata: body.berapaMata || '',
        namaSuplier: body.namaSuplier || '',
        resultData: body.resultData || '',
        photoUrl: validatePhotoDataUrl(body.photoUrl),
        userId: user?.id || null,
      }
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user?.id)

    emitDataChange(['riwayat-potong-kertas'], user)

    return NextResponse.json(riwayat, { status: 201 })
  } catch (error) {
    console.error('Error creating riwayat potong kertas:', error)
    return NextResponse.json({ error: 'Failed to save riwayat' }, { status: 500 })
  }
}
