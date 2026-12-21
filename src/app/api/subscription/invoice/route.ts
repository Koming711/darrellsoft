// POST /api/subscription/invoice — buat tagihan langganan untuk paket pilihan user login.
// KEAMANAN:
// - Nominal tagihan dihitung SERVER dari DB (bukan dari browser) — beku saat dibuat.
//   Nominal final = harga paket + kode unik 3 digit (001–999) untuk membedakan transfer.
// - Cegah tagihan ganda: 1 tagihan terbuka per (user, plan) — diperiksa DI DALAM
//   transaksi DB sehingga tombol ditekan berulang / request bersamaan tetap aman.
// - Cegah tagihan untuk paket non-aktif.
// - Tagihan menunggu_pembayaran yang sudah lewat dueDate otomatis ditandai
//   kedaluwarsa → pelanggan bisa membuat tagihan baru.
// - Paket Trial: dicegah diambil dua kali oleh akun yang sama (anti abuse).
// - Paket gratis (harga 0): langsung diaktifkan tanpa pembayaran, status aktif
//   dengan tanggal kedaluwarsa jelas — tetap tercatat sebagai TRIAL (role demo
//   tidak dipromosikan seperti pembayaran berbayar).
// - PERMINTAAN OWNER (Task 105): pembayaran ulang paket yang SAMA ditolak selagi
//   langganan masih jauh dari masa berakhir — tanpa ini sisa hari menumpuk dan
//   expired akun terlihat dobel (kasus akun bambang: 2× paket Pro 30 hari →
//   expired tampil 24 Jan 2027). Perpanjangan dibuka 7 hari sebelum berakhir,
//   selaras dengan banner "Perpanjang Sekarang" di Beranda.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser } from '@/lib/server-auth'
import {
  getOrCreateSubscription,
  getPaymentSettings,
  generateUniqueInvoiceNumber,
  allocateUniqueCode,
  addAuditLog,
  addNotification,
  formatDate,
  setAccessValidUntil,
  EXPIRY_WARNING_DAYS,
  INVOICE_STATUS,
  SUB_STATUS,
} from '@/lib/subscription'
import {
  DURATION_TIERS,
  getDurationTier,
  isValidMonths,
  planEligibleForDuration,
  tierDurationDays,
  tierLabel,
  tierOriginal,
  tierTotal,
} from '@/lib/subscription-format'

export const dynamic = 'force-dynamic'

const OPEN_STATUSES = [INVOICE_STATUS.MENUNGGU_PEMBAYARAN, INVOICE_STATUS.MENUNGGU_VERIFIKASI]
const DAY_MS = 86_400_000

export async function POST(request: NextRequest) {
  try {
    const user = getServerUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Anda harus login terlebih dahulu' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const planId = typeof body?.planId === 'string' ? body.planId : ''
    if (!planId) {
      return NextResponse.json({ error: 'Paket belum dipilih' }, { status: 400 })
    }

    // Task 160 — durasi langganan (bulan): 1 | 3 | 6 | 12. Default 1 bulan.
    // 3 bulan = diskon 5%, 6 bulan = 10%, 12 bulan = 15% (tier fix, tidak diatur admin).
    const rawMonths = body?.months
    const months =
      rawMonths === undefined || rawMonths === null || rawMonths === ''
        ? 1
        : typeof rawMonths === 'string'
          ? Number(rawMonths)
          : rawMonths
    if (!isValidMonths(months)) {
      return NextResponse.json(
        { error: `Durasi tidak valid — pilihan yang tersedia: ${DURATION_TIERS.map((t) => t.months).join(', ')} bulan.` },
        { status: 400 },
      )
    }

    const plan = await db.subscriptionPlan.findUnique({ where: { id: planId } })
    if (!plan || !plan.isActive) {
      return NextResponse.json({ error: 'Paket tidak tersedia atau tidak aktif' }, { status: 400 })
    }

    // Durasi > 1 bulan hanya utk paket berbayar selain Semi Basic (slug "trial") —
    // Semi Basic durasinya tetap dan tidak bisa diperpanjang dgn paket yang sama.
    if (months > 1 && !planEligibleForDuration(plan)) {
      return NextResponse.json(
        { error: `Paket ${plan.name} tidak tersedia dgn durasi ${months} bulan — durasi paket ini tetap.` },
        { status: 400 },
      )
    }

    const tier = getDurationTier(months)
    const effDurationDays = tierDurationDays(plan.durationDays, months)
    const baseTotal = tierOriginal(plan.monthlyPrice, months) // harga normal N bulan (sebelum diskon durasi)
    const discountedTotal = tierTotal(plan.monthlyPrice, months) // setelah diskon durasi

    const settings = await getPaymentSettings()
    const now = new Date()
    const dueDate = new Date(now.getTime() + (settings.paymentDueHours || 24) * 3600_000)

    const sub = await getOrCreateSubscription(user.id)
    const isPlanChange = !!sub.planId && sub.planId !== plan.id
    const invoiceNumber = await generateUniqueInvoiceNumber()

    // ===== TRANSAKSI: kadaluarsakan tagihan lama → dedupe → trial → buat tagihan =====
    const result = await db.$transaction(async (tx) => {
      // 1. Tagihan menunggu_pembayaran yang sudah lewat batas waktu → kedaluwarsa (persist),
      //    supaya pelanggan bisa membuat tagihan baru (alur tagihan kedaluwarsa).
      await tx.subscriptionInvoice.updateMany({
        where: {
          userId: user.id,
          status: INVOICE_STATUS.MENUNGGU_PEMBAYARAN,
          dueDate: { lt: now },
        },
        data: { status: INVOICE_STATUS.KEDALUWARSA },
      })

      // 2. Cegah tagihan ganda untuk paket yang sama (di dalam tx — anti double-click/race)
      const openInvoice = await tx.subscriptionInvoice.findFirst({
        where: {
          userId: user.id,
          planId,
          status: { in: OPEN_STATUSES },
        },
        orderBy: { createdAt: 'desc' },
      })
      if (openInvoice) {
        return { conflict: openInvoice }
      }

      // 3. PERMINTAAN OWNER (Task 105): blokir pembayaran ulang paket yang SAMA
      //    selagi langganan masih AKTIF dan masa berlakunya masih jauh (sisa hari
      //    > jendela perpanjang). Tanpa ini pembayaran ganda menumpuk +durationDays
      //    di atas sisa hari yang belum terpakai sehingga tanggal expired akun
      //    terlihat dobel (akun bambang: paket Pro 30 hari dibayar 2× → expired
      //    tampil 24 Jan 2027 padahal yang diharapkan 25 Des 2026). Jendela
      //    perpanjang = EXPIRY_WARNING_DAYS (7 hari) terakhir — persis ketika
      //    Beranda mulai menampilkan banner "Perpanjang Sekarang".
      if (
        plan.monthlyPrice > 0 &&
        sub.status === SUB_STATUS.AKTIF &&
        sub.planId === plan.id &&
        !!sub.endDate
      ) {
        const endMs = new Date(sub.endDate).getTime()
        const daysLeft = Math.ceil((endMs - now.getTime()) / DAY_MS)
        if (Number.isFinite(endMs) && daysLeft > EXPIRY_WARNING_DAYS) {
          return {
            renewalBlocked: {
              planName: plan.name,
              endDate: new Date(endMs),
              renewFrom: new Date(endMs - EXPIRY_WARNING_DAYS * DAY_MS),
            },
          }
        }
      }

      // 4. Kelayakan Trial — satu akun hanya sekali memakai paket Trial
      if (plan.slug === 'trial') {
        const [trialSub, trialPaidInvoice] = await Promise.all([
          tx.customerSubscription.findFirst({
            where: { userId: user.id, planId: plan.id, status: { notIn: [SUB_STATUS.BELUM_AKTIF, SUB_STATUS.DIBATALKAN] } },
            select: { id: true },
          }),
          tx.subscriptionInvoice.findFirst({
            where: { userId: user.id, planId: plan.id, status: INVOICE_STATUS.DISETUJUI },
            select: { id: true },
          }),
        ])
        if (trialSub || trialPaidInvoice) {
          return { trialUsed: true as const }
        }
      }

      const snapshot = {
        name: plan.name,
        slug: plan.slug,
        features: JSON.parse(plan.features || '[]'),
        durationDays: effDurationDays, // Task 160: durasi efektif (base × months) — dipakai approval utk endDate
        maxAccounts: plan.maxAccounts,
        months: tier.months,
        discountPct: tier.discountPct,
        baseTotal,
      }

      // ===== 4A. Paket GRATIS (harga 0) → aktifkan langsung tanpa pembayaran =====
      if (plan.monthlyPrice <= 0) {
        const freeInvoice = await tx.subscriptionInvoice.create({
          data: {
            invoiceNumber,
            userId: user.id,
            planId: plan.id,
            subscriptionId: sub.id,
            planName: plan.name,
            amount: 0,
            uniqueCode: null,
            originalPrice: plan.originalPrice,
            planSnapshot: JSON.stringify(snapshot),
            status: INVOICE_STATUS.DISETUJUI,
            dueDate,
            billingPeriodStart: now,
            billingPeriodEnd: new Date(now.getTime() + plan.durationDays * 24 * 3600_000),
            isPlanChange,
          },
        })
        const newEnd = new Date(now.getTime() + plan.durationDays * 24 * 3600_000)
        await tx.customerSubscription.update({
          where: { id: sub.id },
          data: {
            status: SUB_STATUS.AKTIF,
            planId: plan.id,
            startDate: now,
            endDate: newEnd,
          },
        })
        // Akses akun mengikuti masa trial (mendukung akun CalonPembeli & Pengguna)
        await setAccessValidUntil(tx, user.id, newEnd)
        return { invoice: freeInvoice, freeActivated: true as const }
      }

      // ===== 4B. Paket berbayar → alokasi kode unik + nominal final beku =====
      const uniqueCode = await allocateUniqueCode(tx)
      // Task 160: nominal = total N bulan SETELAH diskon durasi + kode unik — dihitung server, beku.
      const amount = discountedTotal + (uniqueCode ?? 0)
      // Strikethrough utk durasi > 1 bulan = harga normal N bulan (menyorot diskon durasi);
      // utk 1 bulan tetap pakai originalPrice paket (harga coret lama).
      const originalSnapshot = months > 1 ? baseTotal : plan.originalPrice

      const invoice = await tx.subscriptionInvoice.create({
        data: {
          invoiceNumber,
          userId: user.id,
          planId: plan.id,
          subscriptionId: sub.id,
          planName: plan.name,
          amount, // BEKU = total diskon + kode unik — tidak ikut perubahan harga paket
          uniqueCode,
          originalPrice: originalSnapshot,
          planSnapshot: JSON.stringify(snapshot),
          status: INVOICE_STATUS.MENUNGGU_PEMBAYARAN,
          dueDate,
          isPlanChange,
        },
      })

      // Status langganan masih belum_aktif → tetap belum_aktif; aktif hanya via approval admin.
      if (sub.status === SUB_STATUS.BELUM_AKTIF) {
        await tx.customerSubscription.update({
          where: { id: sub.id },
          data: { status: SUB_STATUS.BELUM_AKTIF },
        })
        // PERMINTAAN OWNER (Task 104): masa aktif AKUN mengikuti masa berlaku
        // paket yang dipilih — bukan lagi trial demo_days (kasus bambang: expired
        // tampil 1 Jan 2027 padahal paket 30 hari). Hanya untuk langganan yang
        // BELUM pernah aktif (pendaftar baru); akun aktif/kedaluwarsa tidak
        // disentuh di sini — perpanjangan tetap melalui approval admin agar
        // akses tidak bisa diperpanjang tanpa pembayaran terverifikasi.
        // Task 160: durasi efektif ikut jumlah bulan yang dipilih (mis. 3 bulan = 90 hari).
        const accessEnd = new Date(now.getTime() + effDurationDays * 24 * 3600_000)
        await setAccessValidUntil(tx, user.id, accessEnd)
      }

      return { invoice }
    })

    // ===== Tagihan ganda → arahkan ke tagihan terbuka yang ada =====
    if ('conflict' in result && result.conflict) {
      return NextResponse.json(
        {
          error: `Masih ada tagihan terbuka untuk paket ${result.conflict.planName} (${result.conflict.invoiceNumber}). Selesaikan atau tunggu verifikasi tagihan tersebut.`,
          existingInvoiceId: result.conflict.id,
        },
        { status: 409 },
      )
    }

    if ('trialUsed' in result && result.trialUsed) {
      // Task 160 — permintaan owner: pesan menyebut aturan perpanjangan Semi Basic
      // secara eksplisit (paket trial/Semi Basic tidak bisa diperpanjang dgn paket sama).
      return NextResponse.json(
        { error: `Paket ${plan.name} hanya dapat dipilih satu kali dan TIDAK dapat diperpanjang dengan paket yang sama. Silakan pilih paket lain (Basic, Pro, atau Premium) untuk melanjutkan.` },
        { status: 403 },
      )
    }

    // ===== Perpanjangan ditolak — langganan sama masih aktif di tengah masa berlaku =====
    if ('renewalBlocked' in result && result.renewalBlocked) {
      const blocked = result.renewalBlocked
      return NextResponse.json(
        {
          error: `Langganan ${blocked.planName} masih aktif hingga ${formatDate(blocked.endDate)}. Pembayaran ulang untuk paket yang sama dapat dilakukan mulai ${formatDate(blocked.renewFrom)} (7 hari sebelum masa berlaku berakhir) — sisa hari langganan Anda tetap terpakai penuh dan tidak hangus.`,
        },
        { status: 403 },
      )
    }

    const invoice = result.invoice!

    // ===== Audit + notifikasi (non-fatal, di luar transaksi) =====
    const durationSuffix = months > 1 ? ` — ${tierLabel(months)} (Diskon ${tier.discountPct}%)` : ''
    await addAuditLog({
      userId: user.id,
      subscriptionId: sub.id,
      invoiceId: invoice.id,
      action: 'invoice_created',
      newStatus: invoice.status,
      performedBy: user.id,
      notes: `Tagihan ${invoiceNumber} — ${plan.name}${durationSuffix} Rp ${invoice.amount.toLocaleString('id-ID')}${typeof invoice.uniqueCode === 'number' ? ` (kode unik ${String(invoice.uniqueCode).padStart(3, '0')})` : ''}${isPlanChange ? ' (ganti paket)' : ''}`,
    })

    if ('freeActivated' in result && result.freeActivated) {
      // Trial gratis aktif tanpa pembayaran
      await addAuditLog({
        userId: user.id,
        subscriptionId: sub.id,
        invoiceId: invoice.id,
        action: 'subscription_activated',
        oldStatus: sub.status,
        newStatus: SUB_STATUS.AKTIF,
        performedBy: 'system',
        notes: `Paket gratis/trial ${plan.name} diaktifkan otomatis — berlaku ${plan.durationDays} hari (tanpa pembayaran).`,
      })
      await addNotification({
        userId: user.id,
        title: 'Trial Aktif',
        body: `Paket ${plan.name} gratis telah aktif — berlaku ${plan.durationDays} hari sampai ${new Date(invoice.billingPeriodEnd || dueDate).toLocaleDateString('id-ID')}.`,
        type: 'subscription',
        link: '/langganan-saya',
      })
      await addNotification({
        userId: '',
        title: 'Trial Gratis Dimulai',
        body: `${user.id} memulai paket gratis ${plan.name} (${plan.durationDays} hari).`,
        type: 'subscription',
        link: '/panel-admin/pelanggan',
      })
    } else {
      // Notifikasi untuk admin (userId="" = broadcast admin)
      await addNotification({
        userId: '',
        title: 'Tagihan Baru Dibuat',
        body: `Tagihan ${invoiceNumber} — paket ${plan.name}${durationSuffix} (${effDurationDays} hari). Menunggu pembayaran pelanggan.`,
        type: 'payment',
        link: '/panel-admin/pembayaran?tab=verifikasi',
      })
    }

    return NextResponse.json({
      success: true,
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amount: invoice.amount,
        basePrice: discountedTotal,
        uniqueCode: invoice.uniqueCode,
        originalPrice: invoice.originalPrice,
        planName: invoice.planName,
        status: invoice.status,
        dueDate: invoice.dueDate,
        isPlanChange: invoice.isPlanChange,
        freeActivated: 'freeActivated' in result && result.freeActivated,
        months: tier.months,
        discountPct: tier.discountPct,
        durationDays: effDurationDays,
      },
    })
  } catch (error) {
    console.error('POST /api/subscription/invoice error:', error)
    return NextResponse.json({ error: 'Gagal membuat tagihan' }, { status: 500 })
  }
}
