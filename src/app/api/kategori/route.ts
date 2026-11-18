import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth, canAccessRecord, requireGroupMenu } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'
import { sanitizeError } from '@/lib/api-error'

/**
 * GET /api/kategori — daftar kategori milik user yang login (untuk halaman
 * Daftar Kategori dan dropdown Kategori di Master Harga Kertas).
 * Diurutkan berdasarkan nama (asc).
 */
export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const kategori = await db.kategori.findMany({
      where: await getDataFilter(user),
      orderBy: { nama: 'asc' },
    })
    return NextResponse.json(kategori, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    })
  } catch (error: any) {
    console.error('Error fetching kategori:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to fetch kategori') },
      { status: 500 }
    )
  }
}

/**
 * POST /api/kategori — tambah kategori baru.
 * Body: { nama }
 * - Nama wajib diisi; nama yang sama (per user) ditolak dengan 409.
 */
export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'daftar-kategori')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const body = await request.json()
    const { nama } = body

    if (!nama || String(nama).trim() === '') {
      return NextResponse.json({ error: 'Nama kategori wajib diisi' }, { status: 400 })
    }

    const trimmed = String(nama).trim()
    const userId = user?.id || null

    // Cegah duplikat dalam scope data perusahaan (grup-aware)
    const duplicate = await db.kategori.findFirst({
      where: { nama: trimmed, ...(await getDataFilter(user)) },
    })
    if (duplicate) {
      return NextResponse.json(
        { error: `Kategori "${trimmed}" sudah ada` },
        { status: 409 }
      )
    }

    const created = await db.kategori.create({
      data: { nama: trimmed, userId },
    })

    emitDataChange(['kategori'], user)

    return NextResponse.json(created, { status: 201 })
  } catch (error: any) {
    console.error('Error creating kategori:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to create kategori') },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/kategori — ubah nama kategori milik user sendiri.
 * Body: { id, nama }
 * - Aman untuk bahan kertas yang memakai kategori ini (Paper menyimpan
 *   kategoriId, bukan nama) — nama lama otomatis ikut terubah di semua
 *   tempat yang membaca relasi kategori.
 * - Nama baru wajib diisi; nama yang sama (per user, selain diri sendiri)
 *   ditolak dengan 409.
 */
export async function PUT(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'daftar-kategori')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const body = await request.json()
    const { id, nama } = body

    if (!id) {
      return NextResponse.json({ error: 'ID kategori wajib diisi' }, { status: 400 })
    }
    if (!nama || String(nama).trim() === '') {
      return NextResponse.json({ error: 'Nama kategori wajib diisi' }, { status: 400 })
    }

    const existing = await db.kategori.findUnique({ where: { id } })
    if (!existing || !(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 404 })
    }

    const trimmed = String(nama).trim()
    if (trimmed === existing.nama) {
      return NextResponse.json(existing)
    }

    // Cegah duplikat per user (kecuali diri sendiri)
    const duplicate = await db.kategori.findFirst({
      where: { nama: trimmed, userId: existing.userId },
    })
    if (duplicate && duplicate.id !== id) {
      return NextResponse.json(
        { error: `Kategori "${trimmed}" sudah ada` },
        { status: 409 }
      )
    }

    const updated = await db.kategori.update({
      where: { id },
      data: { nama: trimmed },
    })

    emitDataChange(['kategori'], user)

    return NextResponse.json(updated)
  } catch (error: any) {
    console.error('Error updating kategori:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to update kategori') },
      { status: 500 }
    )
  }
}

/**
 * DELETE /api/kategori?id=xxx — hapus kategori milik user sendiri.
 * Kategori yang masih dipakai bahan kertas (Paper) TIDAK bisa dihapus (409).
 */
export async function DELETE(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'daftar-kategori')
    if (menuErr) return menuErr

    const user = getServerUser(request)!

    const id = request.nextUrl.searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'ID kategori wajib diisi' }, { status: 400 })
    }

    const existing = await db.kategori.findUnique({ where: { id } })
    if (!existing || !(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 404 })
    }

    // Tolak hapus jika kategori masih dipakai bahan kertas
    const usedCount = await db.paper.count({ where: { kategoriId: id } })
    if (usedCount > 0) {
      return NextResponse.json(
        {
          error: `Kategori "${existing.nama}" masih dipakai oleh ${usedCount} bahan kertas dan tidak bisa dihapus`,
          usedCount,
        },
        { status: 409 }
      )
    }

    await db.kategori.delete({ where: { id } })

    emitDataChange(['kategori'], user)

    return NextResponse.json({ ok: true })
  } catch (error: any) {
    console.error('Error deleting kategori:', error)
    return NextResponse.json(
      { error: sanitizeError(error, 'Failed to delete kategori') },
      { status: 500 }
    )
  }
}
