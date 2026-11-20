// POST /api/panel-admin/subscriptions/restore — pulihkan data langganan dari file
// backup .xlsx (hasil GET /api/panel-admin/subscriptions/backup) untuk halaman
// Panel Admin › Pengguna › Langganan.
//
// SUMBER DATA: sheet "Mentah Langganan" + "Mentah Tagihan" (machine-readable:
// ID asli, status raw, tanggal ISO). Sheet manusiawi (Langganan/Tagihan) hanya
// tampilan — restore TIDAK membacanya.
//
// SEMANTIK AMAN (merge, TIDAK PERNAH menghapus):
//   - Langganan  : upsert per akun (buat CustomerSubscription bila belum ada;
//                  perbarui plan/status/tanggal/alasan penangguhan bila ada) +
//                  tanggal expired akun (Pengguna.validUntil / CalonPembeli.expiredDate).
//   - Tagihan    : HANYA tagihan yang nomornya BELUM ada di DB yang dibuat ulang
//                  (tagihan existing tidak disentuh — bukti pembayaran aman).
//   - TIDAK ada data yang dihapus; akun tidak dibuat (baris dgn userId tak dikenal
//                  dilaporkan "dilewati").
//
// VALIDASI DULU, BARU EKSEKUSI: struktur file salah → 400 tanpa mengubah apa pun.
// Baris bermasalah (user tak dikenal / tanggal rusak) → dilewati & dilaporkan.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import ExcelJS from 'exceljs'
import { requireAdmin } from '@/lib/server-auth'
import { INVOICE_STATUS, SUB_STATUS } from '@/lib/subscription'

export const dynamic = 'force-dynamic'

const RAW_SUB_STATUS = new Set(Object.values(SUB_STATUS))
const RAW_INVOICE_STATUS = new Set(Object.values(INVOICE_STATUS))

const SHEET_SUB = 'Mentah Langganan'
const SHEET_INV = 'Mentah Tagihan'
const MAX_FILE_BYTES = 15 * 1024 * 1024

/** Baca satu sheet → array of object by header row 1. Null bila sheet/header tidak cocok. */
function readSheet(
  wb: ExcelJS.Workbook,
  name: string,
  expectedHeaders: string[],
): { rows: Record<string, string | number>[] } | { error: string } {
  const ws = wb.getWorksheet(name)
  if (!ws || ws.rowCount < 1) return { error: `Sheet "${name}" tidak ditemukan` }
  const headers: string[] = []
  const headerRow = ws.getRow(1)
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    headers[col] = String(cell.value ?? '').trim()
  })
  for (const h of expectedHeaders) {
    if (!headers.includes(h)) {
      return { error: `Sheet "${name}" tidak valid — kolom "${h}" hilang` }
    }
  }
  const rows: Record<string, string | number>[] = []
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return
    const obj: Record<string, string | number> = {}
    let hasValue = false
    for (let col = 1; col < headers.length; col++) {
      const h = headers[col]
      if (!h) continue
      const v = row.getCell(col).value
      if (v === null || v === undefined || v === '') continue
      let out: string | number
      if (v instanceof Date) out = v.toISOString()
      else if (typeof v === 'object' && v !== null && 'text' in (v as object)) {
        out = String((v as { text: string }).text) // cell rich text / formula result
      } else out = v as string | number
      obj[h] = out
      hasValue = true
    }
    if (hasValue) rows.push(obj)
  })
  return { rows }
}

const isoOrNull = (v: unknown): { ok: true; date: Date | null } | { ok: false } => {
  if (v === undefined || v === null || v === '') return { ok: true, date: null }
  const s = String(v).trim()
  if (!s) return { ok: true, date: null }
  const d = new Date(s)
  if (isNaN(d.getTime())) return { ok: false }
  return { ok: true, date: d }
}

export async function POST(request: NextRequest) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    const form = await request.formData()
    const file = form.get('file')
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'File backup (.xlsx) tidak ditemukan' }, { status: 400 })
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'File terlalu besar (maks 15 MB)' }, { status: 400 })
    }

    // ===== Parse workbook =====
    let wb: ExcelJS.Workbook
    try {
      const buf = await file.arrayBuffer()
      wb = new ExcelJS.Workbook()
      await wb.xlsx.load(buf)
    } catch {
      return NextResponse.json(
        { error: 'File tidak dapat dibaca — pastikan ini file backup .xlsx dari tombol Backup' },
        { status: 400 },
      )
    }

    const subSheet = readSheet(wb, SHEET_SUB, [
      'tipe', 'userId', 'expiredAtISO', 'planId', 'statusRaw', 'startDateISO', 'endDateISO', 'suspendReason',
    ])
    if ('error' in subSheet) return NextResponse.json({ error: subSheet.error }, { status: 400 })
    const invSheet = readSheet(wb, SHEET_INV, [
      'invoiceNumber', 'userId', 'planId', 'planName', 'amount', 'statusRaw', 'dueDateISO', 'createdAtISO',
    ])
    if ('error' in invSheet) return NextResponse.json({ error: invSheet.error }, { status: 400 })

    // ===== Data pendukung untuk validasi =====
    const [penggunas, calons, plans, existingSubs, existingInvoices] = await Promise.all([
      db.pengguna.findMany({ select: { id: true, username: true } }),
      db.calonPembeli.findMany({ select: { id: true, username: true } }),
      db.subscriptionPlan.findMany({ select: { id: true } }),
      db.customerSubscription.findMany({ select: { userId: true } }),
      db.subscriptionInvoice.findMany({ select: { invoiceNumber: true } }),
    ])
    const knownUserIds = new Set([...penggunas.map((p) => p.id), ...calons.map((c) => c.id)])
    const knownPlanIds = new Set(plans.map((p) => p.id))
    const existingSubUserIds = new Set(existingSubs.map((s) => s.userId))
    const existingInvoiceNumbers = new Set(existingInvoices.map((i) => i.invoiceNumber))

    // ===== VALIDASI SEMUA BARIS DULU (belum ada perubahan data) =====
    type SubRow = {
      tipe: 'pengguna' | 'calon'; userId: string; expiredAt: Date | null
      planId: string | null; status: string | null
      startDate: Date | null; endDate: Date | null; suspendReason: string
    }
    const subRows: SubRow[] = []
    const subSkipped: { userId: string; username: string; reason: string }[] = []
    for (const [idx, r] of subSheet.rows.entries()) {
      const label = `${r.username || r.userId || `baris ${idx + 2}`}`
      const userId = String(r.userId ?? '').trim()
      if (!userId) {
        subSkipped.push({ userId: '-', username: label, reason: 'userId kosong' })
        continue
      }
      if (!knownUserIds.has(userId)) {
        subSkipped.push({ userId, username: label, reason: 'akun tidak ditemukan di database' })
        continue
      }
      const exp = isoOrNull(r.expiredAtISO)
      const sd = isoOrNull(r.startDateISO)
      const ed = isoOrNull(r.endDateISO)
      if (!exp.ok || !sd.ok || !ed.ok) {
        subSkipped.push({ userId, username: label, reason: 'format tanggal tidak valid' })
        continue
      }
      const planIdRaw = String(r.planId ?? '').trim()
      const statusRaw = String(r.statusRaw ?? '').trim()
      if (planIdRaw && !knownPlanIds.has(planIdRaw)) {
        subSkipped.push({ userId, username: label, reason: 'paket tidak ditemukan di database' })
        continue
      }
      if (statusRaw && !RAW_SUB_STATUS.has(statusRaw)) {
        subSkipped.push({ userId, username: label, reason: `status langganan tidak dikenal (${statusRaw})` })
        continue
      }
      subRows.push({
        tipe: r.tipe === 'calon' ? 'calon' : 'pengguna',
        userId,
        expiredAt: exp.date,
        planId: planIdRaw || null,
        status: statusRaw || null,
        startDate: sd.date,
        endDate: ed.date,
        suspendReason: String(r.suspendReason ?? ''),
      })
    }

    type InvRow = {
      invoiceNumber: string; userId: string; planId: string; planName: string
      amount: number; status: string; dueDate: Date; createdAt: Date; isPlanChange: boolean
    }
    const invRows: InvRow[] = []
    const invSkipped: { invoiceNumber: string; reason: string }[] = []
    for (const [idx, r] of invSheet.rows.entries()) {
      const label = String(r.invoiceNumber ?? `baris ${idx + 2}`)
      const invoiceNumber = label.trim()
      if (!invoiceNumber) {
        invSkipped.push({ invoiceNumber: '-', reason: 'nomor invoice kosong' })
        continue
      }
      if (existingInvoiceNumbers.has(invoiceNumber)) continue // sudah ada → dibiarkan (bukan "skip" bermasalah)
      const userId = String(r.userId ?? '').trim()
      if (!knownUserIds.has(userId)) {
        invSkipped.push({ invoiceNumber, reason: 'akun tidak ditemukan di database' })
        continue
      }
      const planId = String(r.planId ?? '').trim()
      if (!planId || !knownPlanIds.has(planId)) {
        invSkipped.push({ invoiceNumber, reason: 'paket tidak ditemukan di database' })
        continue
      }
      const amountNum = typeof r.amount === 'number' ? r.amount : parseFloat(String(r.amount ?? ''))
      if (!isFinite(amountNum) || amountNum < 0) {
        invSkipped.push({ invoiceNumber, reason: 'nominal tidak valid' })
        continue
      }
      const statusRaw = String(r.statusRaw ?? '').trim()
      if (!RAW_INVOICE_STATUS.has(statusRaw)) {
        invSkipped.push({ invoiceNumber, reason: `status tagihan tidak dikenal (${statusRaw})` })
        continue
      }
      const due = isoOrNull(r.dueDateISO)
      const cr = isoOrNull(r.createdAtISO)
      if (!due.ok || !due.date || !cr.ok) {
        invSkipped.push({ invoiceNumber, reason: 'format tanggal tidak valid' })
        continue
      }
      invRows.push({
        invoiceNumber,
        userId,
        planId,
        planName: String(r.planName ?? '-'),
        amount: amountNum,
        status: statusRaw,
        dueDate: due.date,
        createdAt: cr.date ?? new Date(),
        isPlanChange: String(r.isPlanChange ?? '') === 'YA',
      })
    }

    // ===== EKSEKUSI (merge, tanpa hapus) =====
    let subCreated = 0
    let subUpdated = 0
    for (const row of subRows) {
      const data = {
        planId: row.planId,
        status: row.status ?? SUB_STATUS.BELUM_AKTIF,
        startDate: row.startDate,
        endDate: row.endDate,
        suspendReason: row.suspendReason ?? '',
      }
      if (existingSubUserIds.has(row.userId)) {
        await db.customerSubscription.update({ where: { userId: row.userId }, data })
        subUpdated++
      } else {
        await db.customerSubscription.create({ data: { userId: row.userId, ...data } })
        subCreated++
      }
      // Tanggal expired akun (hanya bila file membawa nilai — kosong = tidak diubah)
      if (row.expiredAt) {
        if (row.tipe === 'calon') {
          await db.calonPembeli.update({ where: { id: row.userId }, data: { expiredDate: row.expiredAt } })
        } else {
          await db.pengguna.update({ where: { id: row.userId }, data: { validUntil: row.expiredAt } })
        }
      }
    }

    let invCreated = 0
    for (const row of invRows) {
      const dup = await db.subscriptionInvoice.findUnique({ where: { invoiceNumber: row.invoiceNumber } })
      if (dup) continue // safety dobel: dibuat antar-baris dgn nomor sama di file yang sama
      await db.subscriptionInvoice.create({
        data: {
          invoiceNumber: row.invoiceNumber,
          userId: row.userId,
          planId: row.planId,
          planName: row.planName,
          amount: row.amount,
          status: row.status,
          dueDate: row.dueDate,
          isPlanChange: row.isPlanChange,
          createdAt: row.createdAt,
        },
      })
      invCreated++
    }

    const skippedInvoicesCount = invSheet.rows.filter((r) => {
      const n = String(r.invoiceNumber ?? '').trim()
      return n && existingInvoiceNumbers.has(n)
    }).length

    return NextResponse.json({
      ok: true,
      message: `Restore selesai: ${subCreated} langganan dibuat, ${subUpdated} diperbarui, ${invCreated} tagihan dibuat ulang, ${skippedInvoicesCount} tagihan sudah ada`,
      langganan: { total: subSheet.rows.length, created: subCreated, updated: subUpdated, skipped: subSkipped },
      tagihan: {
        total: invSheet.rows.length,
        created: invCreated,
        sudahAda: skippedInvoicesCount,
        skipped: invSkipped,
      },
    })
  } catch (error) {
    console.error('POST /api/panel-admin/subscriptions/restore error:', error)
    return NextResponse.json({ error: 'Gagal melakukan restore data langganan' }, { status: 500 })
  }
}
