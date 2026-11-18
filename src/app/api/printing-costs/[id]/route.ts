import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, requireGroupMenu, canAccessRecord } from '@/lib/server-auth'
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
    const printingCost = await db.printingCost.findUnique({
      where: { id }
    })

    if (!printingCost) {
      return NextResponse.json(
        { error: 'Printing cost not found' },
        { status: 404 }
      )
    }

    // Grup-aware: record milik sendiri ATAU sesama anggota grup (data
    // perusahaan sama) — konsisten dgn GET list yang memakai getDataFilter.
    if (!(await canAccessRecord(user, printingCost.userId))) {
      return NextResponse.json({ error: 'Printing cost not found' }, { status: 404 })
    }

    return NextResponse.json(printingCost)
  } catch (error) {
    console.error('Error fetching printing cost:', error)
    return NextResponse.json(
      { error: 'Failed to fetch printing cost' },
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
    const menuErr = await requireGroupMenu(request, 'master-ongkos-cetak')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.printingCost.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Printing cost not found' }, { status: 404 })
    }

    // Grup-aware: anggota grup (owner/admin/staf) berbagi data perusahaan —
    // boleh memperbarui ongkos cetak milik sesama anggota grup.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Printing cost not found' }, { status: 404 })
    }

    const body = await request.json()
    const {
      machineName,
      grammage,
      printAreaWidth,
      printAreaHeight,
      pricePerColor,
      specialColorPrice,
      minimumPrintQuantity,
      priceAboveMinimumPerSheet,
      platePricePerSheet
    } = body

    const printingCost = await db.printingCost.update({
      where: { id },
      data: {
        machineName,
        grammage: parseInt(grammage),
        printAreaWidth: parseFloat(printAreaWidth),
        printAreaHeight: parseFloat(printAreaHeight),
        pricePerColor: parseFloat(pricePerColor),
        specialColorPrice: parseFloat(specialColorPrice),
        minimumPrintQuantity: parseInt(minimumPrintQuantity),
        priceAboveMinimumPerSheet: parseFloat(priceAboveMinimumPerSheet),
        platePricePerSheet: parseFloat(platePricePerSheet)
      }
    })

    emitDataChange(['printing-costs'], user)

    return NextResponse.json(printingCost)
  } catch (error) {
    console.error('Error updating printing cost:', error)
    return NextResponse.json(
      { error: 'Failed to update printing cost' },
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
    const menuErr = await requireGroupMenu(request, 'master-ongkos-cetak')
    if (menuErr) return menuErr

    const user = getServerUser(request)!
    const { id } = await params

    const existing = await db.printingCost.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Printing cost not found' }, { status: 404 })
    }

    // Grup-aware: konsisten dgn PUT — ongkos cetak milik sesama anggota grup
    // adalah data perusahaan bersama.
    if (!(await canAccessRecord(user, existing.userId))) {
      return NextResponse.json({ error: 'Printing cost not found' }, { status: 404 })
    }

    await db.printingCost.delete({
      where: { id }
    })

    // If user has no more master data, set master_cleared flag to prevent auto-reseed
    await checkAndSetMasterCleared(user.id)

    emitDataChange(['printing-costs'], user)

    return NextResponse.json({ message: 'Printing cost deleted successfully' })
  } catch (error) {
    console.error('Error deleting printing cost:', error)
    return NextResponse.json(
      { error: 'Failed to delete printing cost' },
      { status: 500 }
    )
  }
}
