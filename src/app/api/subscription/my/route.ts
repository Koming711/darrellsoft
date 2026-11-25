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
    const invoicesSafe = invoices.map((inv) => ({
      ...inv,
      planSnapshot: undefined,
      status: derivedInvoiceStatus(inv),
      payments: payments.filter((p) => p.invoiceId === inv.id).map((p) => ({
        ...p,
        proofFileUrl: p.proofFileUrl ? 'present' : '', // jangan kirim base64 besar dalam list
        hasProof: !!p.proofFileUrl,
      })),
    }))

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
        status,
        daysLeft: subscriptionDaysLeft(sub.endDate),
      },
      // Indikator masa aktif AKUN (Task 103) — dipakai banner "Langganan
      // Berakhir / Akan Berakhir" di Beranda. Endpoint ini force-dynamic
      // (tidak pernah di-cache) sehingga banner selalu segar: begitu admin
      // memperpanjang / owner mengubah tanggal expired, banner berubah
      // begitu tab kembali aktif — tanpa menunggu cache beranda kadaluarsa.
      langgananSaya: {
        status: accountExpiryStatus(customer.validUntil).status,
        accountValidUntil:
          customer.validUntil && !Number.isNaN(new Date(customer.validUntil).getTime())
            ? new Date(customer.validUntil).toISOString()
            : null,
        daysLeft: accountExpiryStatus(customer.validUntil).daysLeft,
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
