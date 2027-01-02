import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, getDataFilter, canAccessRecord, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { sanitizeError } from '@/lib/api-error'
import { containsI } from '@/lib/search'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

/**
 * GET /api/items?q=&active=&customerId=&all=1 — list barang (versi lama "Master Barang").
 * Response: { items: Item[] } dengan Item = { id, code, name, unit, standardPrice, hpp, qty, keterangan, isActive, createdAt, photoUrl, customers[] }.
 * hpp (harga modal) dikirim untuk SEMUA role (permintaan owner; sebelumnya dinol-kan untuk kasir).
 * Default hanya isActive=true; active=0|all untuk semua. q = contains nama/kode.
 * customerId= → hanya barang TERDAFTAR (BarangCustomer) untuk customer tsb.
 *   Kecuali all=1 → SEMUA barang master dikembalikan (dipakai Buat Invoice:
 *   barang belum terdaftar pun bisa dipilih, harganya pakai harga standar —
 *   aturan prioritas harga Darrellsoft).
 * customers[] = daftar pelanggan pemilik registrasi barang (untuk ditampilkan di nama barang).
 */
export async function GET(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr
    const user = getServerUser(request)!

    const sp = new URL(request.url).searchParams
    const q = (sp.get('q') ?? '').trim()
    const activeParam = sp.get('active')
    const customerId = (sp.get('customerId') ?? '').trim()
    const allParam = sp.get('all') === '1'

    const where: Record<string, unknown> = await getDataFilter(user)
    if (q) {
      where.OR = [{ nama: containsI(q) }, { kode: containsI(q) }]
    }
    if (activeParam !== '0' && activeParam !== 'all') where.isActive = true
    if (customerId && customerId !== 'all') {
      const customer = await db.customer.findUnique({ where: { id: customerId } })
      if (!customer || !(await canAccessRecord(user, customer.userId))) {
        return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 })
      }
      // all=1 → semua barang master tetap dikembalikan (dropdown Buat Invoice);
      // harga khusus tetap dihitung per barang terdaftar di bawah.
      if (!allParam) {
        const regs = await db.barangCustomer.findMany({
          where: { customerId, ...(await getDataFilter(user)) },
          select: { barangId: true },
        })
        where.id = { in: regs.map((r) => r.barangId) }
      }
    }

    const rows = await db.barang.findMany({
      where,
      orderBy: { nama: 'asc' },
      include: {
        registrations: {
          include: { customer: { select: { id: true, name: true, companyName: true } } },
        },
      },
    })
    const today = new Date().toISOString().slice(0, 10)
    const items = rows.map((it) => {
      // Harga khusus customer (BarangCustomer) yang AKTIF & berlaku hari ini —
      // dipakai invoice untuk auto-apply harga kesepakatan (prioritas di atas
      // harga standar Barang.jual). Null → tidak ada, pakai standardPrice.
      let customerPrice: number | null = null
      if (customerId) {
        for (const r of it.registrations) {
          if (r.customerId !== customerId) continue
          if (!r.isActive) continue
          if (r.validFrom && r.validFrom > today) continue
          if (r.validUntil && r.validUntil < today) continue
          customerPrice = r.price
          break
        }
      }
      return {
        id: it.id,
        code: it.kode,
        name: it.nama,
        unit: it.satuan,
        standardPrice: it.jual,
        customerPrice,
        hpp: it.modal,
        qty: it.qty,
        keterangan: it.keterangan,
        isActive: it.isActive,
        photoUrl: it.photoUrl,
        createdAt: it.createdAt.toISOString(),
        customers: it.registrations.map((r) => ({
          id: r.customer.id,
          name: r.customer.name,
          companyName: r.customer.companyName,
        })),
      }
    })
    return NextResponse.json(
      { items },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (error: unknown) {
    console.error('Error fetching items:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to fetch items') },
      { status: 500 }
    )
  }
}

/**
 * POST /api/items — tambah barang. Kode otomatis ITM-xxx (unik per user).
 * Body: { name, unit, standardPrice, hpp, qty?, keterangan?, customerId?, photoUrl? }
 * customerId → barang otomatis terdaftar (BarangCustomer) untuk customer tsb.
 * photoUrl = data URL JPEG (hasil kompresi sisi client ≤300KB); opsional.
 */
export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'master-barang')
    if (menuErr) return menuErr

    const user = getServerUser(request)!

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Body tidak valid' }, { status: 400 })
    }

    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) {
      return NextResponse.json({ error: 'Nama item wajib diisi' }, { status: 400 })
    }
    const standardPrice = toNumber(body.standardPrice)
    if (standardPrice === null || standardPrice < 0) {
      return NextResponse.json({ error: 'Harga standar tidak valid' }, { status: 400 })
    }
    const hpp = body.hpp === undefined || body.hpp === null ? 0 : toNumber(body.hpp)
    if (hpp === null || hpp < 0) {
      return NextResponse.json({ error: 'HPP tidak valid' }, { status: 400 })
    }
    const qty = body.qty === undefined || body.qty === null || body.qty === '' ? 0 : toNumber(body.qty)
    if (qty === null || qty < 0) {
      return NextResponse.json({ error: 'Qty tidak valid (min 0)' }, { status: 400 })
    }
    const unit = typeof body.unit === 'string' && body.unit.trim() ? body.unit.trim() : 'pcs'
    const keterangan = typeof body.keterangan === 'string' ? body.keterangan.trim().slice(0, 500) : ''

    // Foto barang (opsional): data URL JPEG hasil kompresi sisi client
    let photoUrl: string | null = null
    if (body.photoUrl !== undefined && body.photoUrl !== null && body.photoUrl !== '') {
      const p = validatePhotoUrl(body.photoUrl)
      if (p === null) {
        return NextResponse.json({ error: 'Foto barang tidak valid (maks 300KB, format data URL JPEG)' }, { status: 400 })
      }
      photoUrl = p
    }

    // Pilih customer (opsional) — barang akan didaftarkan untuk customer tsb
    // (milik sendiri atau sesama anggota grup — data perusahaan sama)
    const customerId = typeof body.customerId === 'string' ? body.customerId.trim() : ''
    if (customerId) {
      const customer = await db.customer.findUnique({ where: { id: customerId } })
      if (!customer || !(await canAccessRecord(user, customer.userId))) {
        return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 })
      }
    }

    const code = await nextCode(user.id)
    const item = await db.barang.create({
      data: { userId: user.id, kode: code, nama: name, satuan: unit, qty, jual: standardPrice, modal: hpp, keterangan, photoUrl },
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user.id)

    if (customerId) {
      await db.barangCustomer.upsert({
        where: { barangId_customerId: { barangId: item.id, customerId } },
        update: {},
        create: { barangId: item.id, customerId, price: standardPrice, userId: user.id },
      })
    }

    emitDataChange(['items'], user)

    return NextResponse.json({
      item: {
        id: item.id,
        code: item.kode,
        name: item.nama,
        unit: item.satuan,
        standardPrice: item.jual,
        hpp: item.modal,
        qty: item.qty,
        keterangan: item.keterangan,
        isActive: item.isActive,
        photoUrl: item.photoUrl,
        createdAt: item.createdAt.toISOString(),
      },
    })
  } catch (error: unknown) {
    console.error('Error creating item:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to create item') },
      { status: 500 }
    )
  }
}

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** Validasi data URL foto: harus image/* dan ≤ ~700 ribu karakter (base64 dari ≤300KB JPG). Return null jika tidak valid. */
function validatePhotoUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v.startsWith('data:image/')) return null
  if (v.length > 700_000) return null
  return v
}

/** Kode ITM-xxx unik per user: mulai dari count+1, loop sampai unik. */
async function nextCode(userId: string): Promise<string> {
  const count = await db.barang.count({ where: { userId } })
  let n = count + 1
  for (;;) {
    const code = `ITM-${String(n).padStart(3, '0')}`
    const exists = await db.barang.findFirst({ where: { userId, kode: code } })
    if (!exists) return code
    n += 1
  }
}
