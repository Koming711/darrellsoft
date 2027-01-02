import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { generateDocNumber } from '@/lib/doc-number'
import { containsI } from '@/lib/search'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

// GET all surat jalan (per-user isolation)
export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const authErr = requireAuth(request)
    if (authErr) return authErr

    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || ''
    const status = searchParams.get('status') || ''

    const dataFilter = await getDataFilter(user)
    const where: any = { ...dataFilter }
    if (status && status !== 'all') where.status = status
    if (search) {
      where.OR = [
        { customerName: containsI(search) },
        { suratJalanNumber: containsI(search) },
      ]
    }

    const suratJalanList = await db.suratJalan.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(suratJalanList)
  } catch (error) {
    console.error('GET /api/surat-jalan error:', error)
    return NextResponse.json({ error: 'Failed to fetch surat jalan' }, { status: 500 })
  }
}

// POST create surat jalan (auto-assign userId from auth)
export async function POST(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'surat-jalan')
    if (menuErr) return menuErr

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json()
    const {
      customerName,
      customerAddress,
      customerPhone,
      driverName,
      vehicleNumber,
      deliveryDate,
      items,
      notes,
      status,
      invoiceId,
      riwayatCetakanId,
    } = body

    // Generate sequential surat jalan number (never reuses deleted numbers)
    const dataFilter = await getDataFilter(user)
    const suratJalanNumber = await generateDocNumber('suratJalan', 'suratJalanNumber', 'SJ', dataFilter)

    const suratJalan = await db.suratJalan.create({
      data: {
        suratJalanNumber,
        customerName: customerName || '',
        customerAddress: customerAddress || '',
        customerPhone: customerPhone || '',
        driverName: driverName || '',
        vehicleNumber: vehicleNumber || '',
        deliveryDate: deliveryDate || '',
        items: JSON.stringify(items || []),
        notes: notes || '',
        status: status || 'draft',
        invoiceId: invoiceId || null,
        riwayatCetakanId: riwayatCetakanId || null,
        userId: user!.id,
      },
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user!.id)

    emitDataChange(['surat-jalan'], user)

    return NextResponse.json(suratJalan)
  } catch (error) {
    console.error('POST /api/surat-jalan error:', error)
    return NextResponse.json({ error: 'Failed to create surat jalan' }, { status: 500 })
  }
}
