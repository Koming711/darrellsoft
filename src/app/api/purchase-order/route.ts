import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { generateDocNumber } from '@/lib/doc-number'
import { containsI } from '@/lib/search'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

// GET all purchase orders (per-user isolation)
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
        { supplierName: containsI(search) },
        { poNumber: containsI(search) },
      ]
    }

    const purchaseOrders = await db.purchaseOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(purchaseOrders)
  } catch (error) {
    console.error('GET /api/purchase-order error:', error)
    return NextResponse.json({ error: 'Failed to fetch purchase orders' }, { status: 500 })
  }
}

// POST create purchase order (auto-assign userId from auth)
export async function POST(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'purchase-order')
    if (menuErr) return menuErr

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json()
    const {
      supplierName,
      supplierAddress,
      supplierPhone,
      orderDate,
      deliveryDate,
      items,
      subtotal,
      tax,
      total,
      notes,
      status,
    } = body

    // Generate sequential PO number (never reuses deleted numbers)
    const dataFilter = await getDataFilter(user)
    const poNumber = await generateDocNumber('purchaseOrder', 'poNumber', 'PO', dataFilter)

    const purchaseOrder = await db.purchaseOrder.create({
      data: {
        poNumber,
        supplierName: supplierName || '',
        supplierAddress: supplierAddress || '',
        supplierPhone: supplierPhone || '',
        orderDate: orderDate || '',
        deliveryDate: deliveryDate || '',
        items: typeof items === 'string' ? items : JSON.stringify(items || []),
        subtotal: subtotal || 0,
        tax: tax || 0,
        total: total || 0,
        notes: notes || '',
        status: status || 'draft',
        userId: user!.id,
      },
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user!.id)

    // PO pages notify entity 'invoice' by convention
    emitDataChange(['invoice'], user)

    return NextResponse.json(purchaseOrder)
  } catch (error) {
    console.error('POST /api/purchase-order error:', error)
    return NextResponse.json({ error: 'Failed to create purchase order' }, { status: 500 })
  }
}
