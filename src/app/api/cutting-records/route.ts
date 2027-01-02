import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { sanitizeError } from '@/lib/api-error'
import { containsI } from '@/lib/search'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

// GET /api/cutting-records — daftar riwayat potong kertas
export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search')?.trim()
    const paperName = searchParams.get('paperName')?.trim()

    const where: Record<string, unknown> = await getDataFilter(user)
    if (paperName) where.paperName = paperName
    if (search) {
      where.OR = [
        { paperName: containsI(search) },
        { cutWidth: containsI(search) },
      ]
    }

    const records = await db.cuttingRecord.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json(records, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error: unknown) {
    console.error('Error fetching cutting records:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Gagal mengambil riwayat potong kertas') },
      { status: 500 }
    )
  }
}

// POST /api/cutting-records — simpan hasil potong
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
    const {
      paperId, paperName, paperWidth, paperHeight,
      cutWidth, cutHeight, quantity,
      piecesPerSheet, sheetsNeeded, waste, efficiency, rotation,
      pricePerSheet, totalCost,
    } = body

    // Validasi
    if (!(parseFloat(paperWidth) > 0) || !(parseFloat(paperHeight) > 0)) {
      return NextResponse.json({ error: 'Ukuran kertas harus lebih dari 0' }, { status: 400 })
    }
    if (!(parseFloat(cutWidth) > 0) || !(parseFloat(cutHeight) > 0)) {
      return NextResponse.json({ error: 'Ukuran potong harus lebih dari 0' }, { status: 400 })
    }
    if (!(parseInt(quantity) > 0)) {
      return NextResponse.json({ error: 'Jumlah pesanan harus lebih dari 0' }, { status: 400 })
    }

    const record = await db.cuttingRecord.create({
      data: {
        paperId: paperId ? String(paperId) : '',
        paperName: paperName ? String(paperName).trim() : '',
        paperWidth: parseFloat(paperWidth),
        paperHeight: parseFloat(paperHeight),
        cutWidth: parseFloat(cutWidth),
        cutHeight: parseFloat(cutHeight),
        quantity: parseInt(quantity) || 0,
        piecesPerSheet: parseInt(piecesPerSheet) || 0,
        sheetsNeeded: parseInt(sheetsNeeded) || 0,
        waste: parseFloat(waste) || 0,
        efficiency: parseFloat(efficiency) || 0,
        rotation: rotation || 'normal',
        pricePerSheet: parseFloat(pricePerSheet) || 0,
        totalCost: parseFloat(totalCost) || 0,
        userId: user?.id || null,
      },
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user?.id)

    emitDataChange(['riwayat-potong-kertas'], user)

    return NextResponse.json(record, { status: 201 })
  } catch (error: unknown) {
    console.error('Error creating cutting record:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Gagal menyimpan riwayat potong') },
      { status: 500 }
    )
  }
}
