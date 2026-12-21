// GET /api/subscription/my — data langganan milik user yang login (ISOLASI: hanya miliknya).
// Return: subscription (dengan status turunan), tagihan, pembayaran, notifikasi.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser } from '@/lib/server-auth'
import {
  findCustomerById,
  getOrCreateSubscription,
  derivedSubscriptionStatus,
  derivedInvoiceStatus,
  subscriptionDaysLeft,
  accountExpiryStatus,
  INVOICE_STATUS,
} from '@/lib/subscription'
import { ensureExpiryRemindersForUser, stripReminderRef } from '@/lib/subscription-reminders'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Anda harus login terlebih dahulu' }, { status: 401 })
    }

    // Pelanggan bisa berasal dari tabel Pengguna ATAU CalonPembeli (pendaftaran mandiri)
    const customer = await findCustomerById(user.id)
    if (!customer) {
      return NextResponse.json({ error: 'Akun tidak ditemukan' }, { status: 404 })
    }

    const sub = await getOrCreateSubscription(user.id)
    const status = derivedSubscriptionStatus(sub)

    // Aturan #8 — pastikan pengingat 7 hari / 3 hari / berakhir sudah dibuat
    // untuk periode langganan ini (idempoten) SEBELUM daftar notifikasi diambil.
    await ensureExpiryRemindersForUser(user.id)

    const [invoices, payments, notifications] = await Promise.all([
      db.subscriptionInvoice.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
      db.subscriptionPayment.findMany({
        where: { userId: user.id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      }),
      db.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ])

    // Serialisasi ringan
    const invoicesSafe = invoices.map((inv) => {
      // Task 160: ekstrak months/discountPct dari snapshot utk label durasi di daftar tagihan
      let invMonths: number | null = null
      let invDiscountPct: number | null = null
      try {
        const snap = JSON.parse(inv.planSnapshot || '{}') as { months?: unknown; discountPct?: unknown }
        if (typeof snap.months === 'number' && snap.months > 0) invMonths = snap.months
        if (typeof snap.discountPct === 'number') invDiscountPct = snap.discountPct
      } catch { /* snapshot rusak → tanpa label durasi */ }
      return {
      ...inv,
      planSnapshot: undefined,
      months: invMonths,
      discountPct: invDiscountPct,
      status: derivedInvoiceStatus(inv),
      payments: payments.filter((p) => p.invoiceId === inv.id).map((p) => ({
        ...p,
        proofFileUrl: p.proofFileUrl ? 'present' : '', // jangan kirim base64 besar dalam list
        hasProof: !!p.proofFileUrl,
      })),
      }
    })

    // PERMINTAAN OWNER (Task 107): nama paket tampil di beranda juga selagi
    // MENUNGGU VERIFIKASI — utk pendaftar baru sub.planId masih null (diset saat
    // approval), fallback ke nama paket tagihan terbuka terbaru.
    const openSubInv = invoices.find(
      (inv) => inv.status === INVOICE_STATUS.MENUNGGU_PEMBAYARAN || inv.status === INVOICE_STATUS.MENUNGGU_VERIFIKASI,
    )
    const displayPlanName = sub.plan?.name ?? openSubInv?.planName ?? null

    return NextResponse.json({
      user: customer,
      subscription: {
        ...sub,
        planName: sub.plan?.name ?? null,
        planPrice: sub.plan?.monthlyPrice ?? null,
        // Task 160: slug + durasi dasar paket — dipakai Langganan Saya utk dropdown
        // durasi perpanjang (paket berbayar non-trial) & blok perpanjang Semi Basic.
        planSlug: sub.plan?.slug ?? null,
        planDurationDays: sub.plan?.durationDays ?? null,
        status,
        daysLeft: subscriptionDaysLeft(sub.endDate),
      },
      // Indikator masa aktif AKUN (Task 103) — dipakai banner "Langganan
      // Berakhir / Akan Berakhir" di Beranda. Endpoint ini force-dynamic
      // (tidak pernah di-cache) sehingga banner selalu segar: begitu admin
      // memperpanjang / owner mengubah tanggal expired, banner berubah
      // begitu tab kembali aktif — tanpa menunggu cache beranda kadaluarsa.
      // PERMINTAAN OWNER (Task 109): tanggal expired di Beranda harus SAMA dgn
      // halaman "Langganan Saya" — acuan = endDate langganan (sumber benar);
      // fallback ke batas login akun (validUntil) hanya bila endDate kosong.
      // Akun pra-fix Task 104 punya validUntil = endDate + 7 hari tenggang,
      // yang dulu membuat Beranda tampil +7 hari dari Langganan Saya.
      langgananSaya: {
        status: accountExpiryStatus(sub.endDate ?? customer.validUntil).status,
        accountValidUntil:
          customer.validUntil && !Number.isNaN(new Date(customer.validUntil).getTime())
            ? new Date(customer.validUntil).toISOString()
            : null,
        // Tanggal berakhir LANGGANAN (Task 109) — sama dgn "Tanggal Berakhir"
        // di halaman Langganan Saya; dipakai Beranda sbg tanggal expired utama
        subscriptionEndDate:
          sub.endDate && !Number.isNaN(new Date(sub.endDate).getTime())
            ? new Date(sub.endDate).toISOString()
            : null,
        daysLeft: accountExpiryStatus(sub.endDate ?? customer.validUntil).daysLeft,
        planName: displayPlanName,
        // Status langganan mentah (belum_aktif = menunggu verifikasi pembayaran) —
        // dipakai kotak paket beranda (Task 107)
        subscriptionStatus: sub.status,
      },
      invoices: invoicesSafe,
      notifications: notifications.map((n) => ({ ...n, body: stripReminderRef(n.body) })),
    })
  } catch (error) {
    console.error('GET /api/subscription/my error:', error)
    return NextResponse.json({ error: 'Gagal memuat langganan' }, { status: 500 })
  }
}
