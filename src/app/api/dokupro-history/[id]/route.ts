import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAuth, canAccessRecord } from '@/lib/server-auth'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authErr = requireAuth(req)
    if (authErr) return authErr
    const user = getServerUser(req)!
    const { id } = await params
    const doc = await db.documentHistory.findUnique({ where: { id } })
    // Grup-aware: dokumen milik sendiri ATAU sesama anggota grup
    if (!doc || !(await canAccessRecord(user, doc.userId))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    return NextResponse.json({ data: doc })
  } catch (error) {
    console.error('Error fetching document:', error)
    return NextResponse.json({ error: 'Failed to fetch' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authErr = requireAuth(req)
    if (authErr) return authErr
    const user = getServerUser(req)!
    const { id } = await params
    // Grup-aware: konsisten dgn GET — dokumen milik sesama anggota grup
    // adalah data perusahaan bersama.
    const doc = await db.documentHistory.findUnique({ where: { id } })
    if (!doc || !(await canAccessRecord(user, doc.userId))) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    await db.documentHistory.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting document:', error)
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 })
  }
}
