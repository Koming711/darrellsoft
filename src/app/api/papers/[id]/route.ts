import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import {
  getServerUser,
  requireAuth,
  requireGroupMenu,
  canAccessRecord,
  getDataFilter,
} from '@/lib/server-auth'
import { emitDataChange } from '@/lib/realtime-data'

/**
 * Check if a user has no more master data across all 4 tables.
 * If all empty, set master_cleared flag to prevent auto-reseed.
 */
async function checkAndSetMasterCleared(userId: string): Promise<void> {
  const [papers, costs, finishings, customers] = await Promise.all([
    db.paper.count({ where: { userId } }),
    db.printingCost.count({ where: { userId } }),
    db.finishing.count({ where: { userId } }),
    db.customer.count({ where: { userId } }),
  ])
  if (papers === 0 && costs === 0 && finishings === 0 && customers === 0) {
    await db.setting.upsert({
      where: { key: `master_cleared_${userId}` },
      update: { value: 'true' },
      create: { key: `master_cleared_${userId}`, value: 'true' },
    })
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr
    const user = getServerUser(request)!
    const { id } = await params
    const paper = await db.paper.findUnique({
      where: { id }
    })

    if (!paper) {
      return NextResponse.json(
        { error: 'Paper not found' },
        { status: 404 }
      )
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama) — konsisten dgn GET list yang memakai getDataFilter.
    if (!(await canAccessRecord(user, paper.userId))) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }

    return NextResponse.json(paper)
  } catch (error) {
    console.error('Error fetching paper:', error)
    return NextResponse.json(
      { error: 'Failed to fetch paper' },
      { status: 500 }
    )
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
    const menuErr = await requireGroupMenu(request, 'master-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.paper.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }

    // Grup-aware: anggota grup (owner/admin/staf) berbagi data perusahaan —
    // boleh memperbarui bahan milik sesama anggota grup. FIX: sebelumnya
    // strict ownership (userId !== user.id → 403) sehingga anggota grup
    // selalu gagal "memperbarui kertas" untuk bahan yang dibuat Owner.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }

    const body = await request.json()
    const { name, grammage, width, height, pricePerRim, kategoriId, suplier } = body

    // Kategori opsional (null = Tanpa kategori) — validasi pakai getDataFilter
    // (grup-aware) agar kategori milik sesama anggota grup juga valid.
    let validKategoriId: string | null = null
    if (kategoriId) {
      const kategori = await db.kategori.findFirst({
        where: { id: String(kategoriId), ...(await getDataFilter(user)) }
      })
      if (!kategori) {
        return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 400 })
      }
      validKategoriId = kategori.id
    }

    const paper = await db.paper.update({
      where: { id },
      data: {
        name,
        grammage: parseInt(grammage),
        width: parseFloat(width),
        height: parseFloat(height),
        pricePerRim: parseFloat(pricePerRim),
        kategoriId: validKategoriId,
        suplier: suplier !== undefined ? (String(suplier).trim() || null) : existing.suplier,
      },
      include: { kategori: { select: { id: true, nama: true } } }
    })

    // Broadcast realtime ke seluruh anggota grup (data perusahaan sama)
    emitDataChange(['papers'], user)

    return NextResponse.json(paper)
  } catch (error) {
    console.error('Error updating paper:', error)
    return NextResponse.json(
      { error: 'Failed to update paper' },
      { status: 500 }
    )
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
    const menuErr = await requireGroupMenu(request, 'master-harga-kertas')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.paper.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — bahan milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Paper not found' }, { status: 404 })
    }

    await db.paper.delete({
      where: { id }
    })

    // If user has no more master data, set master_cleared flag to prevent auto-reseed
    await checkAndSetMasterCleared(user.id)

    // Broadcast realtime ke seluruh anggota grup (data perusahaan sama)
    emitDataChange(['papers'], user)

    return NextResponse.json({ message: 'Paper deleted successfully' })
  } catch (error) {
    console.error('Error deleting paper:', error)
    return NextResponse.json(
      { error: 'Failed to delete paper' },
      { status: 500 }
    )
  }
}
