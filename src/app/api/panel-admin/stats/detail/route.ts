// GET /api/panel-admin/stats/detail?type=<kunci> — Perincian kotak statistik
// Beranda Admin. Setiap kotak di Beranda Admin bisa diklik untuk melihat
// daftar rinciannya (permintaan owner).
//
// Response generik: { type, judul, total: number, rows: DetailRow[] }
// DetailRow: { id, akun, keterangan, jumlah, tanggal, status }
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAdmin } from '@/lib/server-auth'
import {
  derivedSubscriptionStatus,
  ensureSubscriptionSeeded,
  INVOICE_STATUS,
  INVOICE_STATUS_LABEL,
  PAYMENT_STATUS,
  SUB_STATUS,
  SUB_STATUS_LABEL,
} from '@/lib/subscription'
import { hiddenGroupMemberIds } from '@/lib/grup-akun'

export const dynamic = 'force-dynamic'

interface DetailRow {
  id: string
  akun: string
  keterangan: string
  jumlah: number | null
  tanggal: string | null
  status: string
  // PERMINTAAN USER (Task 89): kolom "tanggal expired" + icon foto bukti di
  // Riwayat Penjualan — hanya diisi untuk tipe pendapatan (popup Beranda
  // mengabaikan kolom ekstra ini, jadi responsnya tetap kompatibel).
  expired: string | null // akhir masa berlaku yang dibeli (billingPeriodEnd tagihan; fallback endDate langganan)
  punyaBukti: boolean // ada foto/file bukti bayar yang bisa dibuka admin
}

const VALID_TYPES = new Set([
  'total-akun',
  'pelanggan-aktif',
  'pelanggan-kedaluwarsa',
  'menunggu-verifikasi',
  'total-pendapatan',
  'pendapatan-bulan',
  'belum-aktif',
  'tagihan-terbuka',
  'pending-akun',
])

// PERMINTAAN USER (Task 90): kotak "Total Hari Ini" / "Total Bulan Ini" di
// Riwayat Penjualan — batas periode memakai KALENDER Asia/Jakarta (UTC+7,
// tanpa DST), pola sama dgn subscription-reminders & laporan periode, supaya
// transaksi pagi hari (00:00–07:00 WIB) tidak salah masuk kemarin.
function jakartaDateKey(d: Date): string {
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** Akun internal (bukan calon pelanggan) — tidak masuk daftar Pending Akun. */
const INTERNAL_ROLES = new Set(['admin', 'superadmin'])

const CALON_STATUS_LABEL: Record<string, string> = {
  baru: 'Baru',
  demo: 'Demo',
  aktif: 'Aktif',
}

/** Resolusi kumpulan userId → nama akun (Pengguna ∪ CalonPembeli). */
async function resolveAkun(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))]
  const map = new Map<string, string>()
  if (ids.length === 0) return map
  const [penggunaRows, calonRows] = await Promise.all([
    db.pengguna.findMany({
      where: { id: { in: ids } },
      select: { id: true, namaLengkap: true, username: true },
    }),
    db.calonPembeli.findMany({
      where: { id: { in: ids } },
      select: { id: true, nama: true, username: true },
    }),
  ])
  for (const u of penggunaRows) map.set(u.id, u.namaLengkap || u.username || 'Akun')
  for (const c of calonRows) map.set(c.id, c.nama || c.username || 'Akun')
  return map
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)

export async function GET(request: NextRequest) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    await ensureSubscriptionSeeded()

    const type = new URL(request.url).searchParams.get('type') ?? ''
    if (!VALID_TYPES.has(type)) {
      return NextResponse.json({ error: 'Parameter type tidak valid' }, { status: 400 })
    }

    const now = new Date()
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

    // ===== Total Akun Terdaftar =====
    // PERMINTAAN USER ("grup tidak dihitung"): anggota grup (non-owner) tidak
    // masuk daftar — konsisten dgn angka kartu Beranda & halaman Kelola
    // Pengguna yang menyembunyikan anggota di dalam baris owner-nya.
    if (type === 'total-akun') {
      const [penggunaRows, calonRows] = await Promise.all([
        db.pengguna.findMany({
          orderBy: { createdAt: 'desc' },
          select: { id: true, namaLengkap: true, username: true, email: true, role: true, createdAt: true },
        }),
        db.calonPembeli.findMany({
          orderBy: { createdAt: 'desc' },
          select: { id: true, nama: true, username: true, email: true, status: true, createdAt: true },
        }),
      ])
      const hiddenMemberIds = await hiddenGroupMemberIds([
        ...penggunaRows.map((u) => u.id),
        ...calonRows.map((c) => c.id),
      ])
      const rows: DetailRow[] = [
        ...penggunaRows
          .filter((u) => !hiddenMemberIds.has(u.id))
          .map((u) => ({
            id: u.id,
            akun: u.namaLengkap || u.username || 'Akun',
            keterangan: `@${u.username || '-'} · ${u.email || 'tanpa email'}`,
            jumlah: null,
            tanggal: iso(u.createdAt),
            status: u.role,
          })),
        ...calonRows
          .filter((c) => !hiddenMemberIds.has(c.id))
          .map((c) => ({
            id: c.id,
            akun: c.nama || c.username || 'Akun',
            keterangan: `@${c.username || '-'} · ${c.email || 'tanpa email'}`,
            jumlah: null,
            tanggal: iso(c.createdAt),
            status: c.status === 'aktif' ? 'terdaftar' : c.status,
          })),
      ]
      return NextResponse.json({ type, judul: 'Total Akun Terdaftar', total: rows.length, rows })
    }

    // ===== Status langganan: aktif / kedaluwarsa / belum aktif =====
    if (type === 'pelanggan-aktif' || type === 'pelanggan-kedaluwarsa' || type === 'belum-aktif') {
      const [subs, livePenggunaIds, liveCalonIds] = await Promise.all([
        db.customerSubscription.findMany({
          include: { plan: { select: { name: true } } },
        }),
        // Filter baris langganan YATIM (akun sudah terhapus) — identik dgn
        // fix di /api/panel-admin/subscription-stats agar angka kartu Beranda
        // selalu sama dgn jumlah baris popup perinciannya.
        db.pengguna.findMany({ select: { id: true } }),
        db.calonPembeli.findMany({ select: { id: true } }),
      ])
      const liveAkunSet = new Set([...livePenggunaIds.map((p) => p.id), ...liveCalonIds.map((c) => c.id)])
      const liveSubs = subs.filter((s) => liveAkunSet.has(s.userId))
      // Tipa eksplisit string[] — tanpa ini, TS menginfer union of array types
      // sehingga .includes() menuntut parameter never (error TS2345 lama).
      const target: string[] =
        type === 'pelanggan-aktif'
          ? [SUB_STATUS.AKTIF]
          : type === 'pelanggan-kedaluwarsa'
            ? [SUB_STATUS.KEDALUWARSA, SUB_STATUS.DITANGGUHKAN]
            : [SUB_STATUS.BELUM_AKTIF]
      const filtered = liveSubs.filter((s) => target.includes(derivedSubscriptionStatus(s)))
      const akunMap = await resolveAkun(filtered.map((s) => s.userId))
      const rows: DetailRow[] = filtered
        .map((s) => ({
          s,
          st: derivedSubscriptionStatus(s),
        }))
        .sort((a, b) => (b.s.endDate?.getTime() ?? 0) - (a.s.endDate?.getTime() ?? 0))
        .map(({ s, st }) => ({
          id: s.id,
          akun: akunMap.get(s.userId) ?? '—',
          keterangan: s.plan?.name ? `Paket ${s.plan.name}` : 'Tanpa paket',
          jumlah: null,
          tanggal: iso(s.endDate),
          status: st === SUB_STATUS.AKTIF ? 'Aktif' : st === SUB_STATUS.KEDALUWARSA ? 'Kedaluwarsa' : st === SUB_STATUS.DITANGGUHKAN ? 'Ditangguhkan' : 'Belum Aktif',
        }))
      const judul =
        type === 'pelanggan-aktif'
          ? 'Pelanggan Aktif'
          : type === 'pelanggan-kedaluwarsa'
            ? 'Pelanggan Kedaluwarsa'
            : 'Belum Aktif'
      return NextResponse.json({ type, judul, total: rows.length, rows })
    }

    // ===== Pembayaran menunggu verifikasi =====
    if (type === 'menunggu-verifikasi') {
      const payments = await db.subscriptionPayment.findMany({
        where: { status: PAYMENT_STATUS.MENUNGGU_VERIFIKASI, deletedAt: null },
        include: { invoice: { select: { invoiceNumber: true, planName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      })
      const akunMap = await resolveAkun(payments.map((p) => p.userId))
      const rows: DetailRow[] = payments.map((p) => ({
        id: p.id,
        akun: akunMap.get(p.userId) ?? '—',
        keterangan: `${p.invoice.invoiceNumber} · ${p.invoice.planName}`,
        jumlah: p.amount,
        tanggal: iso(p.createdAt),
        status: p.paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank',
      }))
      const total = rows.reduce((sum, r) => sum + (r.jumlah ?? 0), 0)
      return NextResponse.json({ type, judul: 'Menunggu Verifikasi', total, rows })
    }

    // ===== Pendapatan (total / bulan ini) =====
    // PERMINTAAN USER (Task 85): "verifikasi pembayaran hanya 2 pelanggan... harusnya
    // 2 tagihan saja... di beranda admin ada 5 akun total pendapatan disetujui" —
    // sumber pendapatan = BUKTI BAYAR DISETUJUI via Verifikasi Pembayaran
    // (SubscriptionPayment) — sama dgn sumber menu Laporan (Task 85), sehingga
    // angka kartu Beranda, popup perincian, laporan, & tab Disetujui Verifikasi
    // selalu identik. Tagihan invoice disetujui TANPA bukti bayar tidak dihitung.
    if (type === 'total-pendapatan' || type === 'pendapatan-bulan') {
      const payments = await db.subscriptionPayment.findMany({
        where: { status: PAYMENT_STATUS.DISETUJUI, deletedAt: null },
        include: {
          invoice: {
            select: {
              invoiceNumber: true,
              planName: true,
              billingPeriodEnd: true,
              subscription: { select: { endDate: true } },
            },
          },
        },
        orderBy: { reviewedAt: 'desc' },
        take: 1000,
      })
      const filtered = type === 'pendapatan-bulan' ? payments.filter((p) => p.createdAt >= startOfMonth) : payments
      const akunMap = await resolveAkun(filtered.map((p) => p.userId))
      const rows: DetailRow[] = filtered.map((p) => ({
        id: p.id,
        akun: akunMap.get(p.userId) ?? '—',
        keterangan: `${p.invoice.invoiceNumber} · ${p.invoice.planName}`,
        jumlah: p.amount,
        tanggal: iso(p.reviewedAt ?? p.createdAt),
        status: 'Disetujui',
        // Tanggal expired = akhir periode langganan yang dibayar tagihan ini;
        // bila tagihan tanpa periode, pakai endDate langganan terkait.
        expired: iso(p.invoice.billingPeriodEnd ?? p.invoice.subscription?.endDate ?? null),
        // Bukti bayar = data URL tersimpan di kolom proofFileUrl (tidak
        // dikirim utuh ke daftar — cukup penanda; isi diambil via
        // GET /api/subscription/proof/[paymentId] saat icon diklik).
        punyaBukti: !!p.proofFileUrl,
      }))
      const total = filtered.reduce((sum, p) => sum + p.amount, 0)
      const judul = type === 'total-pendapatan' ? 'Total Pendapatan Disetujui' : 'Pendapatan Bulan Ini'

      // PERMINTAAN USER (Task 90): kotak statistik di Riwayat Penjualan —
      // Jumlah Akun (akun pembeli unik), Total Hari Ini & Total Bulan Ini
      // (pendapatan disetujui menurut kalender Asia/Jakarta). Dihitung dari
      // SEMUA pembayaran disetujui (bukan hanya baris yang dikirim) dan hanya
      // dilampirkan utk type=total-pendapatan (popup Beranda mengabaikan
      // field ekstra ini, jadi responsnya tetap kompatibel).
      const stats = (() => {
        const todayKey = jakartaDateKey(now)
        const startHariIni = Date.parse(`${todayKey}T00:00:00Z`)
        const startBulanIni = Date.parse(`${todayKey.slice(0, 7)}-01T00:00:00Z`)
        const at = (p: (typeof payments)[number]) =>
          (p.reviewedAt ?? p.createdAt).getTime()
        return {
          jumlahAkun: new Set(payments.map((p) => p.userId)).size,
          totalHariIni: payments
            .filter((p) => at(p) >= startHariIni)
            .reduce((s, p) => s + p.amount, 0),
          totalBulanIni: payments
            .filter((p) => at(p) >= startBulanIni)
            .reduce((s, p) => s + p.amount, 0),
        }
      })()

      return NextResponse.json(
        type === 'total-pendapatan'
          ? { type, judul, total, rows, stats }
          : { type, judul, total, rows },
      )
    }

    // ===== Pending Akun (Task 90) =====
    // PERMINTAAN USER: "tab pending akun yang isinya akun yang sudah daftar
    // tapi belum dibayar dengan data lengkap" — seluruh akun terdaftar
    // (Pengguna non-internal ∪ CalonPembeli) yang BELUM punya pembayaran
    // DISETUJUI. Anggota grup tersembunyi konsisten dgn Total Akun Terdaftar
    // ("grup tidak dihitung"); langganan yatim (akun terhapus) tidak pernah
    // muncul karena enumerasi dimulai dari akun yang benar-benar hidup.
    if (type === 'pending-akun') {
      const [penggunaRows, calonRows, paidRows] = await Promise.all([
        db.pengguna.findMany({
          orderBy: { createdAt: 'desc' },
          select: { id: true, namaLengkap: true, username: true, email: true, nomorHP: true, role: true, createdAt: true },
        }),
        db.calonPembeli.findMany({
          orderBy: { createdAt: 'desc' },
          select: { id: true, nama: true, username: true, email: true, nomorHP: true, alamat: true, catatan: true, status: true, createdAt: true },
        }),
        db.subscriptionPayment.findMany({
          where: { status: PAYMENT_STATUS.DISETUJUI, deletedAt: null },
          select: { userId: true },
        }),
      ])
      const paidSet = new Set(paidRows.map((p) => p.userId))

      interface Kandidat {
        id: string
        akun: string
        username: string
        email: string
        nomorHP: string
        alamat: string
        catatan: string
        status: string
        tanggalDaftar: Date
      }
      const kandidat: Kandidat[] = [
        ...penggunaRows
          .filter((u) => !INTERNAL_ROLES.has(u.role))
          .map((u) => ({
            id: u.id,
            akun: u.namaLengkap || u.username || 'Akun',
            username: u.username || '',
            email: u.email || '',
            nomorHP: u.nomorHP || '',
            alamat: '',
            catatan: '',
            status: u.role === 'user' ? 'Terdaftar' : u.role,
            tanggalDaftar: u.createdAt,
          })),
        ...calonRows.map((c) => ({
          id: c.id,
          akun: c.nama || c.username || 'Akun',
          username: c.username || '',
          email: c.email || '',
          nomorHP: c.nomorHP || '',
          alamat: c.alamat || '',
          catatan: c.catatan || '',
          status: CALON_STATUS_LABEL[c.status] ?? c.status ?? 'Baru',
          tanggalDaftar: c.createdAt,
        })),
      ]
      const hiddenIds = await hiddenGroupMemberIds(kandidat.map((k) => k.id))
      const pending = kandidat.filter((k) => !paidSet.has(k.id) && !hiddenIds.has(k.id))

      // Perkaya dgn tagihan TERBARU + langganan (paket dipilih, nomor tagihan,
      // nominal, status tagihan) — "data lengkap" sesuai permintaan.
      const ids = pending.map((k) => k.id)
      const [invRows, subRows] = await Promise.all([
        ids.length
          ? db.subscriptionInvoice.findMany({
              where: { userId: { in: ids } },
              orderBy: { createdAt: 'desc' },
              select: { userId: true, invoiceNumber: true, planName: true, amount: true, status: true },
            })
          : Promise.resolve([] as Array<{ userId: string; invoiceNumber: string; planName: string; amount: number; status: string }>),
        ids.length
          ? db.customerSubscription.findMany({
              where: { userId: { in: ids } },
              include: { plan: { select: { name: true } } },
            })
          : Promise.resolve([] as Array<{ userId: string; plan: { name: string } | null; status: string; startDate: Date | null; endDate: Date | null; gracePeriodEnd: Date | null }>),
      ])
      const invByUser = new Map<string, { invoiceNumber: string; planName: string; amount: number; status: string }>()
      for (const i of invRows) if (!invByUser.has(i.userId)) invByUser.set(i.userId, i) // pertama = terbaru
      const subByUser = new Map(subRows.map((s) => [s.userId, s]))

      const rows = pending.map((k) => {
        const inv = invByUser.get(k.id)
        const sub = subByUser.get(k.id)
        const st = sub ? derivedSubscriptionStatus(sub as Parameters<typeof derivedSubscriptionStatus>[0]) : null
        return {
          id: k.id,
          akun: k.akun,
          username: k.username,
          email: k.email,
          nomorHP: k.nomorHP,
          alamat: k.alamat,
          catatan: k.catatan,
          paket: inv?.planName || sub?.plan?.name || '',
          noTagihan: inv?.invoiceNumber || '',
          jumlahTagihan: inv ? inv.amount : null,
          statusTagihan: inv ? INVOICE_STATUS_LABEL[inv.status] ?? inv.status : '',
          tanggalDaftar: iso(k.tanggalDaftar),
          status: st ? SUB_STATUS_LABEL[st] ?? st : k.status,
        }
      })
      return NextResponse.json({ type, judul: 'Pending Akun', total: rows.length, rows })
    }

    // ===== Tagihan terbuka =====
    const invoices = await db.subscriptionInvoice.findMany({
      where: { status: INVOICE_STATUS.MENUNGGU_PEMBAYARAN },
      include: { plan: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    const terbuka = invoices.filter((i) => new Date(i.dueDate).getTime() > now.getTime())
    const akunMap = await resolveAkun(terbuka.map((i) => i.userId))
    const rows: DetailRow[] = terbuka.map((i) => ({
      id: i.id,
      akun: akunMap.get(i.userId) ?? '—',
      keterangan: `${i.invoiceNumber} · ${i.planName || i.plan?.name || '-'}`,
      jumlah: i.amount,
      tanggal: iso(i.dueDate),
      status: 'Menunggu Pembayaran',
    }))
    const total = rows.reduce((sum, r) => sum + (r.jumlah ?? 0), 0)
    return NextResponse.json({ type: 'tagihan-terbuka', judul: 'Tagihan Terbuka', total, rows })
  } catch (error) {
    console.error('GET /api/panel-admin/stats/detail error:', error)
    return NextResponse.json({ error: 'Gagal memuat perincian' }, { status: 500 })
  }
}
