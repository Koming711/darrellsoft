import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, requireGroupMenu, canAccessRecord } from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr
    const user = getServerUser(request)!
    const { id } = await params
    const biaya = await db.biaya.findUnique({ where: { id } })

    if (!biaya) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama) — konsisten dgn GET list yang memakai getDataFilter.
    if (!(await canAccessRecord(user, biaya.userId))) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    return NextResponse.json(biaya)
  } catch (error) {
    console.error('Error fetching biaya:', error)
    return NextResponse.json({ error: 'Failed to fetch biaya' }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'biaya')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.biaya.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    // Grup-aware: anggota grup (owner/admin/staf) berbagi data perusahaan —
    // boleh memperbarui biaya milik sesama anggota grup. FIX: sebelumnya
    // strict ownership (userId !== user.id → 403).
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    const body = await request.json()
    const { tanggal, kategori, keterangan, jumlah, metodePembayaran, supplier } = body

    if (!tanggal) {
      return NextResponse.json({ error: 'Tanggal wajib diisi' }, { status: 400 })
    }
    if (!kategori || !kategori.trim()) {
      return NextResponse.json({ error: 'Kategori wajib diisi' }, { status: 400 })
    }
    if (jumlah === undefined || jumlah === null || isNaN(Number(jumlah))) {
      return NextResponse.json({ error: 'Jumlah biaya wajib diisi' }, { status: 400 })
    }

    const biaya = await db.biaya.update({
      where: { id },
      data: {
        tanggal,
        kategori: kategori.trim(),
        keterangan: keterangan || '',
        jumlah: Number(jumlah),
        metodePembayaran: metodePembayaran || 'Tunai',
        supplier: supplier || ''
      }
    })

    emitDataChange(['biaya'], user)

    return NextResponse.json(biaya)
  } catch (error) {
    console.error('Error updating biaya:', error)
    return NextResponse.json({ error: 'Failed to update biaya' }, { status: 500 })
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
    const menuErr = await requireGroupMenu(request, 'biaya')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.biaya.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — biaya milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Biaya not found' }, { status: 404 })
    }

    await db.biaya.delete({ where: { id } })

    emitDataChange(['biaya'], user)

    return NextResponse.json({ message: 'Biaya deleted successfully' })
  } catch (error) {
    console.error('Error deleting biaya:', error)
    return NextResponse.json({ error: 'Failed to delete biaya' }, { status: 500 })
  }
}
