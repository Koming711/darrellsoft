// GET /api/panel-admin/subscriptions/backup — unduh BACKUP data langganan (.xlsx)
// untuk halaman Panel Admin › Pengguna › Langganan (Kelola Pengguna).
//
// Isi file (5 sheet, ExcelJS — pola sama dgn backup master lain):
//   1. "Langganan"       — SEMUA akun (Pengguna + CalonPembeli, TERMASUK anggota grup
//                          yang di UI disembunyikan di dalam baris owner) dgn status
//                          langganan, paket, tanggal, grup perusahaan, dan tanda
//                          pembayaran tertunda (manusiawi).
//   2. "Tagihan"         — SEMUA tagihan langganan (riwayat penuh, semua status) (manusiawi).
//   3. "Info"            — metadata backup (waktu, jumlah baris, admin pembuat).
//   4. "Mentah Langganan"— DATA MENTAH machine-readable (ID asli, status raw, tanggal
//                          ISO) — dipakai endpoint RESTORE utk pemulihan presisi.
//   5. "Mentah Tagihan"  — data mentah tagihan: ID/status/tanggal ISO.
//
// BACA-ONLY: tidak ada data yang diubah/dihapus. Auth: requireAdmin.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import ExcelJS from 'exceljs'
import { requireAdmin } from '@/lib/server-auth'
import {
  derivedInvoiceStatus,
  derivedSubscriptionStatus,
  ensureSubscriptionSeeded,
} from '@/lib/subscription'

export const dynamic = 'force-dynamic'

const STATUS_LANGGANAN_LABEL: Record<string, string> = {
  belum_aktif: 'Belum Aktif',
  aktif: 'Aktif',
  akan_berakhir: 'Akan Berakhir',
  kedaluwarsa: 'Expired',
  ditangguhkan: 'Ditangguhkan',
  dibatalkan: 'Dibatalkan',
}

const STATUS_TAGIHAN_LABEL: Record<string, string> = {
  menunggu_pembayaran: 'Menunggu Pembayaran',
  menunggu_verifikasi: 'Menunggu Verifikasi',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  kedaluwarsa: 'Kedaluwarsa',
  dibatalkan: 'Dibatalkan',
}

const fmtDateTime = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

const fmtDate = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    : '-'

/** Header bold + hijau muda + freeze baris header + auto filter. */
function styleSheet(ws: ExcelJS.Worksheet) {
  const header = ws.getRow(1)
  header.font = { bold: true, color: { argb: 'FF1F2937' } }
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } }
  header.height = 18
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  if (ws.rowCount > 1)
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: ws.columnCount },
    }
}

export async function GET(request: NextRequest) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    await ensureSubscriptionSeeded()

    // ===== Kumpulkan data (logika sama dgn daftar langganan, TANPA filter) =====
    const [penggunas, calons, subs] = await Promise.all([
      db.pengguna.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, username: true, namaLengkap: true, email: true,
          nomorHP: true, role: true, validUntil: true, createdAt: true,
        },
      }),
      db.calonPembeli.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, username: true, nama: true, email: true,
          nomorHP: true, role: true, expiredDate: true, createdAt: true,
        },
      }),
      db.customerSubscription.findMany({ include: { plan: true } }),
    ])
    const subMap = new Map(subs.map((s) => [s.userId, s]))

    const companySettings = await db.userSetting.findMany({ where: { key: 'company_name' } })
    const companyMap = new Map(companySettings.map((c) => [c.userId, c.value]))

    // Grup perusahaan: semua anggota (status ≠ keluar) dipetakan ke grupnya.
    const grupAnggotaRows = await db.grupAnggota.findMany({
      where: { status: { not: 'keluar' } },
      select: { memberId: true, peran: true, grup: { select: { id: true, nama: true } } },
    })
    const grupMemberMap = new Map(grupAnggotaRows.map((g) => [g.memberId, g]))

    // Nama pelanggan utk sheet Tagihan + Info (Pengguna + CalonPembeli).
    const idToNama = new Map<string, string>()
    const idToEmail = new Map<string, string>()
    for (const u of penggunas) {
      idToNama.set(u.id, u.namaLengkap || u.username || '-')
      idToEmail.set(u.id, u.email || '-')
    }
    for (const c of calons) {
      if (!idToNama.has(c.id)) idToNama.set(c.id, c.nama || c.username || '-')
      if (!idToEmail.has(c.id)) idToEmail.set(c.id, c.email || '-')
    }

    // Pembayaran menunggu verifikasi per user (tanda "pembayaran tertunda").
    const [pendingPayments, invoices] = await Promise.all([
      db.subscriptionPayment.findMany({
        where: { status: 'menunggu_verifikasi', deletedAt: null },
        select: { userId: true },
      }),
      db.subscriptionInvoice.findMany({ orderBy: { createdAt: 'desc' } }),
    ])
    const pendingUserIds = new Set(pendingPayments.map((p) => p.userId))

    // ===== Kumpulkan baris Langganan (SEMUA akun, termasuk anggota grup) =====
    type Baris = {
      username: string; nama: string; email: string; hp: string; role: string
      perusahaan: string; grup: string; paket: string; status: string
      mulai: string; berakhir: string; expiredAkun: string; terdaftar: string
      pending: string
    }
    const barisLangganan: Baris[] = []

    const pushBaris = (u: {
      id: string; username: string | null; nama: string; email: string; hp: string
      role: string; createdAt: Date; expiredAt: Date | null
    }) => {
      const sub = subMap.get(u.id) ?? null
      const derived = sub ? derivedSubscriptionStatus(sub) : 'belum_aktif'
      const gm = grupMemberMap.get(u.id)
      barisLangganan.push({
        username: u.username ?? '-',
        nama: u.nama,
        email: u.email || '-',
        hp: u.hp || '-',
        role: u.role,
        perusahaan: companyMap.get(u.id) ?? '-',
        grup: gm ? `${gm.grup.nama} (${gm.peran})` : '-',
        paket: sub?.plan?.name ?? '-',
        status: STATUS_LANGGANAN_LABEL[derived] ?? derived,
        mulai: sub?.startDate ? fmtDate(sub.startDate) : '-',
        berakhir: sub?.endDate ? fmtDate(sub.endDate) : '-',
        expiredAkun: u.expiredAt ? fmtDate(u.expiredAt) : '-',
        terdaftar: fmtDate(u.createdAt),
        pending: pendingUserIds.has(u.id) ? 'YA' : '-',
      })
    }

    for (const u of penggunas) {
      pushBaris({
        id: u.id, username: u.username, nama: u.namaLengkap, email: u.email,
        hp: u.nomorHP, role: u.role, createdAt: u.createdAt, expiredAt: u.validUntil,
      })
    }
    const penggunaIds = new Set(penggunas.map((u) => u.id))
    for (const c of calons) {
      if (penggunaIds.has(c.id)) continue
      pushBaris({
        id: c.id, username: c.username, nama: c.nama, email: c.email,
        hp: c.nomorHP, role: c.role, createdAt: c.createdAt, expiredAt: c.expiredDate,
      })
    }

    // ===== Kumpulkan baris Tagihan (riwayat penuh, semua status) =====
    const barisTagihan = invoices.map((i) => ({
      nomor: i.invoiceNumber,
      pelanggan: idToNama.get(i.userId) ?? '-',
      email: idToEmail.get(i.userId) ?? '-',
      paket: i.planName,
      jumlah: i.amount,
      status: STATUS_TAGIHAN_LABEL[derivedInvoiceStatus(i)] ?? derivedInvoiceStatus(i),
      jatuhTempo: fmtDate(i.dueDate),
      dibuat: fmtDateTime(i.createdAt),
    }))

    // Admin pembuat (utk sheet Info) — nama dari id sesi cookie bila dikenal.
    const adminNama = ((): string => {
      const id = request.cookies.get('userId')?.value
      if (!id) return '-'
      return idToNama.get(id) ?? id
    })()

    // ===== Bangun workbook =====
    const wb = new ExcelJS.Workbook()
    wb.creator = 'Darrellsoft'
    wb.created = new Date()

    const wsL = wb.addWorksheet('Langganan')
    wsL.columns = [
      { header: 'Username', key: 'username', width: 16 },
      { header: 'Nama', key: 'nama', width: 26 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'No. HP', key: 'hp', width: 16 },
      { header: 'Role', key: 'role', width: 12 },
      { header: 'Perusahaan', key: 'perusahaan', width: 22 },
      { header: 'Grup', key: 'grup', width: 24 },
      { header: 'Paket', key: 'paket', width: 18 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Mulai', key: 'mulai', width: 12 },
      { header: 'Berakhir', key: 'berakhir', width: 12 },
      { header: 'Expired Akun', key: 'expiredAkun', width: 13 },
      { header: 'Terdaftar', key: 'terdaftar', width: 12 },
      { header: 'Pembayaran Tertunda', key: 'pending', width: 12 },
    ]
    for (const b of barisLangganan) wsL.addRow(b)
    styleSheet(wsL)

    const wsT = wb.addWorksheet('Tagihan')
    wsT.columns = [
      { header: 'No. Invoice', key: 'nomor', width: 20 },
      { header: 'Pelanggan', key: 'pelanggan', width: 26 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'Paket', key: 'paket', width: 18 },
      { header: 'Jumlah (Rp)', key: 'jumlah', width: 14, style: { numFmt: '#,##0' } },
      { header: 'Status', key: 'status', width: 19 },
      { header: 'Jatuh Tempo', key: 'jatuhTempo', width: 13 },
      { header: 'Dibuat', key: 'dibuat', width: 18 },
    ]
    for (const t of barisTagihan) wsT.addRow(t)
    styleSheet(wsT)

    const now = new Date()
    const wsI = wb.addWorksheet('Info')
    wsI.columns = [
      { header: 'Keterangan', key: 'k', width: 30 },
      { header: 'Nilai', key: 'v', width: 42 },
    ]
    wsI.addRows([
      { k: 'Backup', v: 'Data Langganan — Panel Admin Darrellsoft' },
      { k: 'Dibuat pada', v: fmtDateTime(now) },
      { k: 'Dibuat oleh', v: adminNama },
      { k: 'Jumlah akun (sheet Langganan)', v: barisLangganan.length },
      { k: 'Jumlah tagihan (sheet Tagihan)', v: barisTagihan.length },
      { k: 'Catatan', v: 'Baca-only — file ini tidak mengubah data aplikasi' },
      { k: 'Restore', v: 'Sheet "Mentah Langganan" + "Mentah Tagihan" dipakai tombol Restore — JANGAN diubah/dihapus' },
    ])
    styleSheet(wsI)

    // ===== Sheet 4: Mentah Langganan (machine-readable — sumber RESTORE) =====
    // Satu baris per akun: ID asli, status raw, tanggal ISO. Tipe: pengguna|calon.
    const wsML = wb.addWorksheet('Mentah Langganan')
    wsML.columns = [
      { header: 'tipe', key: 'tipe', width: 10 },
      { header: 'userId', key: 'userId', width: 26 },
      { header: 'username', key: 'username', width: 16 },
      { header: 'email', key: 'email', width: 26 },
      { header: 'expiredAtISO', key: 'expiredAtISO', width: 26 },
      { header: 'planId', key: 'planId', width: 26 },
      { header: 'statusRaw', key: 'statusRaw', width: 15 },
      { header: 'startDateISO', key: 'startDateISO', width: 26 },
      { header: 'endDateISO', key: 'endDateISO', width: 26 },
      { header: 'suspendReason', key: 'suspendReason', width: 30 },
    ]
    for (const u of penggunas) {
      const s = subMap.get(u.id)
      wsML.addRow({
        tipe: 'pengguna',
        userId: u.id,
        username: u.username ?? '',
        email: u.email ?? '',
        expiredAtISO: u.validUntil ? new Date(u.validUntil).toISOString() : '',
        planId: s?.planId ?? '',
        statusRaw: s?.status ?? '',
        startDateISO: s?.startDate ? new Date(s.startDate).toISOString() : '',
        endDateISO: s?.endDate ? new Date(s.endDate).toISOString() : '',
        suspendReason: s?.suspendReason ?? '',
      })
    }
    for (const c of calons) {
      if (penggunaIds.has(c.id)) continue
      const s = subMap.get(c.id)
      wsML.addRow({
        tipe: 'calon',
        userId: c.id,
        username: c.username ?? '',
        email: c.email ?? '',
        expiredAtISO: c.expiredDate ? new Date(c.expiredDate).toISOString() : '',
        planId: s?.planId ?? '',
        statusRaw: s?.status ?? '',
        startDateISO: s?.startDate ? new Date(s.startDate).toISOString() : '',
        endDateISO: s?.endDate ? new Date(s.endDate).toISOString() : '',
        suspendReason: s?.suspendReason ?? '',
      })
    }
    styleSheet(wsML)

    // ===== Sheet 5: Mentah Tagihan (machine-readable — sumber RESTORE) =====
    const wsMT = wb.addWorksheet('Mentah Tagihan')
    wsMT.columns = [
      { header: 'invoiceNumber', key: 'invoiceNumber', width: 20 },
      { header: 'userId', key: 'userId', width: 26 },
      { header: 'planId', key: 'planId', width: 26 },
      { header: 'planName', key: 'planName', width: 18 },
      { header: 'amount', key: 'amount', width: 12 },
      { header: 'statusRaw', key: 'statusRaw', width: 20 },
      { header: 'dueDateISO', key: 'dueDateISO', width: 26 },
      { header: 'createdAtISO', key: 'createdAtISO', width: 26 },
      { header: 'isPlanChange', key: 'isPlanChange', width: 12 },
    ]
    for (const i of invoices) {
      wsMT.addRow({
        invoiceNumber: i.invoiceNumber,
        userId: i.userId,
        planId: i.planId,
        planName: i.planName,
        amount: i.amount,
        statusRaw: i.status,
        dueDateISO: new Date(i.dueDate).toISOString(),
        createdAtISO: new Date(i.createdAt).toISOString(),
        isPlanChange: i.isPlanChange ? 'YA' : '',
      })
    }
    styleSheet(wsMT)

    const buffer = await wb.xlsx.writeBuffer()
    const stamp = now.toISOString().slice(0, 16).replace(/[-:T]/g, '')
    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="backup-langganan-${stamp}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    console.error('GET /api/panel-admin/subscriptions/backup error:', error)
    return NextResponse.json({ error: 'Gagal membuat backup data langganan' }, { status: 500 })
  }
}
