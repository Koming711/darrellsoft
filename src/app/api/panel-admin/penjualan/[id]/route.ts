// /api/panel-admin/penjualan/[id] — HAPUS satu baris Riwayat Penjualan paket
// (tabel Payment — transaksi pembelian paket Midtrans) — HANYA ADMIN/SUPERADMIN.
// PERMINTAAN USER (Task 79): tombol delete per baris di tab Penjualan (Laporan).
// Catatan: menghapus baris penjualan TIDAK mengubah akun/langganan pelanggan —
// hanya mencatat transaksi penjualan paket tersebut hilang dari riwayat.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    const { id } = await params
    const existing = await db.payment.findUnique({ where: { id }, select: { id: true, orderId: true } })
    if (!existing) {
      return NextResponse.json({ error: 'Data penjualan tidak ditemukan' }, { status: 404 })
    }
    await db.payment.delete({ where: { id } })
    return NextResponse.json({ ok: true, message: `Penjualan ${existing.orderId} dihapus dari riwayat` })
  } catch (error) {
    console.error('DELETE /api/panel-admin/penjualan/[id] error:', error)
    return NextResponse.json({ error: 'Gagal menghapus data penjualan' }, { status: 500 })
  }
}
