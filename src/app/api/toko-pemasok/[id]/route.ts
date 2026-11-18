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
    const tokoPemasok = await db.tokoPemasok.findUnique({
      where: { id }
    })

    if (!tokoPemasok) {
      return NextResponse.json(
        { error: 'Toko pemasok not found' },
        { status: 404 }
      )
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama) — konsisten dgn GET list yang memakai getDataFilter.
    if (!(await canAccessRecord(user, tokoPemasok.userId))) {
      return NextResponse.json({ error: 'Toko pemasok not found' }, { status: 404 })
    }

    return NextResponse.json(tokoPemasok)
  } catch (error) {
    console.error('Error fetching toko pemasok:', error)
    return NextResponse.json(
      { error: 'Failed to fetch toko pemasok' },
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
    const menuErr = await requireGroupMenu(request, 'master-toko-pemasok')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.tokoPemasok.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Toko pemasok not found' }, { status: 404 })
    }

    // Grup-aware: anggota grup (owner/admin/staf) berbagi data perusahaan —
    // boleh memperbarui toko pemasok milik sesama anggota grup.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Toko pemasok not found' }, { status: 404 })
    }

    const body = await request.json()
    const { namaToko, jenisBarang, kontak, alamat } = body

    const tokoPemasok = await db.tokoPemasok.update({
      where: { id },
      data: {
        namaToko,
        jenisBarang: jenisBarang || '',
        kontak: kontak || '',
        alamat: alamat || ''
      }
    })

    emitDataChange(['toko-pemasok'], user)

    return NextResponse.json(tokoPemasok)
  } catch (error) {
    console.error('Error updating toko pemasok:', error)
    return NextResponse.json(
      { error: 'Failed to update toko pemasok' },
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
    const menuErr = await requireGroupMenu(request, 'master-toko-pemasok')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.tokoPemasok.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Toko pemasok not found' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — toko pemasok milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Toko pemasok not found' }, { status: 404 })
    }

    await db.tokoPemasok.delete({
      where: { id }
    })

    emitDataChange(['toko-pemasok'], user)

    return NextResponse.json({ message: 'Toko pemasok deleted successfully' })
  } catch (error) {
    console.error('Error deleting toko pemasok:', error)
    return NextResponse.json(
      { error: 'Failed to delete toko pemasok' },
      { status: 500 }
    )
  }
}
