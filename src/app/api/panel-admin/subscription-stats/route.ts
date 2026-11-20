// GET /api/panel-admin/subscription-stats — Ringkasan dashboard admin langganan.
// PERMINTAAN USER (Task 84): "total pendapatan bulan ini di beranda admin tidak
// sama dengan yang di menu laporan" — pendapatan disamakan dgn menu Laporan.
// PERMINTAAN USER (Task 85): "verifikasi pembayaran hanya 2 pelanggan... harusnya
// 2 tagihan saja... di beranda admin ada 5 akun total pendapatan disetujui" —
// GROUND TRUTH pemilik = halaman VERIFIKASI PEMBAYARAN. Pendapatan (Total Pendapatan
// Disetujui & Pendapatan Bulan Ini) kini = bukti bayar yang DISETUJUI lewat
// verifikasi (SubscriptionPayment status disetujui, deletedAt null) — sama dgn
// sumber menu Laporan (Task 85) & tab Disetujui Verifikasi Pembayaran. Tagihan
// invoice disetujui TANPA bukti bayar (sisa alur lama) TIDAK dihitung pendapatan.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import {
  derivedSubscriptionStatus,
  ensureSubscriptionSeeded,
  INVOICE_STATUS,
  PAYMENT_STATUS,
  SUB_STATUS,
} from '@/lib/subscription'
import { runExpiryReminderSweep } from '@/lib/subscription-reminders'
import { hiddenGroupMemberIds } from '@/lib/grup-akun'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    await ensureSubscriptionSeeded()

    // Aturan #8 — sweep pengingat kedaluwarsa (7 hari / 3 hari / berakhir) untuk
    // semua langganan. Throttle in-memory 3 menit — admin buka dashboard = memicu.
    // Fire-and-forget agar dashboard tidak menunggu.
    void runExpiryReminderSweep().catch(() => {})

    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

    const [subs, penggunaIds, calonIds, pendingPayments, approvedPayments, planCounts, recentPayments, pendingInvoices, belumDilihat] =
      await Promise.all([
        db.customerSubscription.findMany({
          select: { id: true, userId: true, status: true, endDate: true, planId: true },
        }),
        // FIX: ambil daftar ID akun yang ADA — statistik hanya menghitung langganan
        // yang userId-nya masih punya akun (Pengguna/CalonPembeli). Baris langganan
        // YATIM (akun sudah terhapus oleh alur lama) tidak lagi menggelembungkan
        // "Pelanggan Aktif" & "Pelanggan per Paket" di Beranda.
        db.pengguna.findMany({ select: { id: true } }),
        db.calonPembeli.findMany({ select: { id: true } }),
        db.subscriptionPayment.findMany({
          where: { status: PAYMENT_STATUS.MENUNGGU_VERIFIKASI, deletedAt: null },
          include: { invoice: true },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        // Sumber pendapatan = BUKTI BAYAR DISETUJUI via Verifikasi Pembayaran
        // (Task 85: sama dgn menu Laporan & tab Disetujui Verifikasi).
        db.subscriptionPayment.findMany({
          where: { status: PAYMENT_STATUS.DISETUJUI, deletedAt: null },
          select: { amount: true, createdAt: true },
        }),
        db.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' }, select: { id: true, name: true } }),
        db.subscriptionPayment.findMany({
          where: { status: PAYMENT_STATUS.DISETUJUI, deletedAt: null },
          include: {
            invoice: { select: { invoiceNumber: true, planName: true } },
          },
          orderBy: { reviewedAt: 'desc' },
          take: 10,
        }),
        db.subscriptionInvoice.findMany({ select: { userId: true, status: true, dueDate: true } }),
        // Badge sidebar "Pendaftar Baru": hanya pendaftar yang BELUM dilihat admin
        // (adminSeenAt null) — hilang otomatis setelah halaman verifikasi dibuka.
        db.subscriptionPayment.count({
          where: {
            status: PAYMENT_STATUS.MENUNGGU_VERIFIKASI,
            deletedAt: null,
            adminSeenAt: null,
          },
        }),
      ])

    // Resolusi userId → NAMA AKUN (Pengguna.namaLengkap / CalonPembeli.nama)
    // untuk daftar pembayaran — kotak "Pembayaran Terakhir Disetujui" menampilkan
    // NAMA AKUN (bukan nomor tagihan) sesuai permintaan owner.
    const paymentUserIds = [...new Set([...pendingPayments, ...recentPayments].map((p) => p.userId))]
    const [penggunaRows, calonRows] = await Promise.all([
      db.pengguna.findMany({
        where: { id: { in: paymentUserIds } },
        select: { id: true, namaLengkap: true, username: true },
      }),
      db.calonPembeli.findMany({
        where: { id: { in: paymentUserIds } },
        select: { id: true, nama: true, username: true },
      }),
    ])
    const akunById = new Map<string, string>()
    for (const u of penggunaRows) akunById.set(u.id, u.namaLengkap || u.username || 'Akun')
    for (const c of calonRows) akunById.set(c.id, c.nama || c.username || 'Akun')

    // Hitung status turunan per AKUN (bukan per baris langganan) — identik dengan
    // logika halaman Pengguna (subMap + status turunan). Akun TANPA baris langganan
    // = belum_aktif, jadi angka Beranda selalu konsisten dgn halaman Pengguna.
    const akunIdSet = new Set([...penggunaIds.map((p) => p.id), ...calonIds.map((c) => c.id)])
    const liveSubs = subs.filter((s) => akunIdSet.has(s.userId))
    const subByUser = new Map(liveSubs.map((s) => [s.userId, s]))
    const statusCounts: Record<string, number> = {
      [SUB_STATUS.BELUM_AKTIF]: 0,
      [SUB_STATUS.AKTIF]: 0,
      [SUB_STATUS.AKAN_BERAKHIR]: 0,
      [SUB_STATUS.KEDALUWARSA]: 0,
      [SUB_STATUS.DITANGGUHKAN]: 0,
      [SUB_STATUS.DIBATALKAN]: 0,
    }
    const perPlan: Record<string, number> = {}
    for (const accId of akunIdSet) {
      const s = subByUser.get(accId)
      const st = s ? derivedSubscriptionStatus(s) : SUB_STATUS.BELUM_AKTIF
      statusCounts[st] = (statusCounts[st] ?? 0) + 1
      if ((st === SUB_STATUS.AKTIF || st === SUB_STATUS.AKAN_BERAKHIR) && s?.planId) {
        perPlan[s.planId] = (perPlan[s.planId] ?? 0) + 1
      }
    }

    const totalPendapatan = approvedPayments.reduce((sum, p) => sum + p.amount, 0)
    const pendapatanBulanIni = approvedPayments
      .filter((p) => p.createdAt >= startOfMonth)
      .reduce((sum, p) => sum + p.amount, 0)

    // Tagihan menunggu aksi pelanggan (belum bayar / belum lewat)
    const tagihanMenungguPembayaran = pendingInvoices.filter((i) => {
      if (i.status !== INVOICE_STATUS.MENUNGGU_PEMBAYARAN) return false
      return new Date(i.dueDate).getTime() > now.getTime()
    }).length

    // PERMINTAAN USER ("grup tidak dihitung"): anggota grup (non-owner) TIDAK
    // dihitung sebagai akun terpisah — konsisten dgn Kelola Pengguna yang
    // menyembunyikan anggota di dalam baris owner-nya. (akunIdSet sudah
    // didefinisikan di atas utk statusCounts.)
    const hiddenMemberIds = await hiddenGroupMemberIds(akunIdSet)
    const totalAkun = [...akunIdSet].filter((id) => !hiddenMemberIds.has(id)).length
    return NextResponse.json({
      totalAkun,
      pelangganAktif: statusCounts[SUB_STATUS.AKTIF],
      pelangganAkanBerakhir: statusCounts[SUB_STATUS.AKAN_BERAKHIR],
      pelangganKedaluwarsa: statusCounts[SUB_STATUS.KEDALUWARSA],
      pelangganDitangguhkan: statusCounts[SUB_STATUS.DITANGGUHKAN],
      pelangganBelumAktif: statusCounts[SUB_STATUS.BELUM_AKTIF],
      pembayaranMenungguVerifikasi: pendingPayments.length,
      pembayaranBelumDilihat: belumDilihat,
      totalPendapatan,
      pendapatanBulanIni,
      tagihanMenungguPembayaran,
      pelangganPerPaket: planCounts.map((p) => ({
        planId: p.id,
        name: p.name,
        count: perPlan[p.id] ?? 0,
      })),
      pendingPaymentList: pendingPayments.slice(0, 10).map((p) => ({
        id: p.id,
        akun: akunById.get(p.userId) ?? '—',
        invoiceNumber: p.invoice.invoiceNumber,
        planName: p.invoice.planName,
        amount: p.amount,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      })),
      recentApproved: recentPayments.map((p) => ({
        id: p.id,
        akun: akunById.get(p.userId) ?? '—',
        planName: p.invoice.planName,
        amount: p.amount,
        reviewedAt: p.reviewedAt,
      })),
    })
  } catch (error) {
    console.error('GET /api/panel-admin/subscription-stats error:', error)
    return NextResponse.json({ error: 'Gagal memuat ringkasan' }, { status: 500 })
  }
}
