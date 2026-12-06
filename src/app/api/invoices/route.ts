import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withIdempotency } from '@/lib/idempotency'
import { getServerUser, getDataFilter, requireAuth, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { generateDocNumber } from '@/lib/doc-number'
import { containsI } from '@/lib/search'

// GET all invoices (per-user isolation)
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
        { invoiceNumber: containsI(search) },
      ]
    }

    const invoices = await db.invoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(invoices)
  } catch (error) {
    console.error('GET /api/invoices error:', error)
    return NextResponse.json({ error: 'Failed to fetch invoices' }, { status: 500 })
  }
}

// POST create invoice (auto-assign userId from auth)
export async function POST(request: NextRequest) {
  // IDEMPOTENSI (spesifikasi F): replay sinkronisasi offline membawa
  // x-idempotency-key — kunci yang sudah pernah sukses diproses TIDAK
  // diproses ulang (anti duplikasi invoice/nomor dokumen/pembayaran/stok).
  return withIdempotency(request, () => postImpl(request))
}

async function postImpl(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'invoice')
    if (menuErr) return menuErr

    const body = await request.json()
    const {
      customerName,
      customerAddress,
      customerPhone,
      customerEmail,
      invoiceDate,
      dueDate,
      items,
      subTotal,
      discount,
      tax,
      grandTotal,
      notes,
      status,
      riwayatCetakanId,
    } = body

    // Generate sequential invoice number (never reuses deleted numbers)
    const dataFilter = await getDataFilter(user)
    const invoiceNumber = await generateDocNumber('invoice', 'invoiceNumber', 'INV', dataFilter)

    const invoice = await db.invoice.create({
      data: {
        invoiceNumber,
        customerName: customerName || '',
        customerAddress: customerAddress || '',
        customerPhone: customerPhone || '',
        customerEmail: customerEmail || '',
        invoiceDate: invoiceDate || '',
        dueDate: dueDate || '',
        items: JSON.stringify(items || []),
        subTotal: subTotal || 0,
        discount: discount || 0,
        tax: tax || 0,
        grandTotal: grandTotal || 0,
        notes: notes || '',
        status: status || 'draft',
        riwayatCetakanId: riwayatCetakanId || null,
        userId: user!.id,
      },
    })

    emitDataChange(['invoice'], user)

    return NextResponse.json(invoice)
  } catch (error) {
    console.error('POST /api/invoices error:', error)
    return NextResponse.json({ error: 'Failed to create invoice' }, { status: 500 })
  }
}
