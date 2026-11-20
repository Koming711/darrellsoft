// GET /api/panel-admin/laporan-periode?periode=harian|mingguan|bulanan|tahunan&year=&month=
// PERMINTAAN USER (Task 81): "rubah isi menu laporan yang isinya omset penjualan.
// yang crud." Isi laporan periode Panel Admin Langganan = LAPORAN OMSET PENJUALAN
// — omzet penjualan paket langganan per periode.
// PERMINTAAN USER (Task 82): "ada 2 pengguna masuk tapi di laporan tidak masuk. fix"
// — pendaftaran akun (CalonPembeli + Pengguna sistem) ikut direkap di laporan yang
// sama (kolom Akun Baru + kumulatif).
// PERMINTAAN USER (Task 83): "omset dilaporan harian tidak sesuai dgn tagihan paket
// yang masuk. chek" — SUMBER OMZET DIGANTI dari tabel Payment (checkout Midtrans,
// hanya berisi data demo) ke tabel SubscriptionInvoice.
// PERMINTAAN USER (Task 85): "verifikasi pembayaran hanya 2 pelanggan. tapi di
// laporan harian ada 3 tagihan yang disetujui. harusnya 2 tagihan saja. dan di
// beranda admin ada 5 akun total pendapatan disetujui" — GROUND TRUTH pemilik =
// HALAMAN VERIFIKASI PEMBAYARAN (bukti bayar yg disetujui Admin = SubscriptionPayment
// status disetujui). Beberapa tagihan invoice berstatus disetujui TANPA bukti bayar
// (sisa alur lama) sehingga menggelembungkan angka. Maka sumber omzet akhir:
// SUBSCRIPTIONPAYMENT (bukti bayar) berstatus disetujui (deletedAt null) = omset
// berhasil; menunggu_verifikasi = menunggu; ditolak hanya masuk jumlah & total nilai.
// Bukti dibucketkan menurut createdAt-nya (saat bukti pembayaran masuk).
// Periode: harian (per hari dlm 1 bulan) | mingguan (per minggu ISO dlm 1 tahun)
//          | bulanan (per bulan dlm 1 tahun) | tahunan (6 tahun terakhir).
import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'
import { sanitizeError } from '@/lib/api-error'

export const dynamic = 'force-dynamic'

// Status bukti pembayaran (SubscriptionPayment) yg dianggap OMSET BERHASIL —
// sama dgn tab Disetujui di halaman Verifikasi Pembayaran.
const SETTLED = ['disetujui']
// Status bukti pembayaran yang masih MENUNGGU verifikasi Admin.
const PENDING = ['menunggu_verifikasi']

/** Nomor minggu ISO-8601 (Senin sebagai hari pertama pekan). */
function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = (t.getUTCDay() + 6) % 7 // Senin=0 .. Minggu=6
  t.setUTCDate(t.getUTCDate() - dayNum + 3) // geser ke Kamis pekan ini
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4))
  const fDayNum = (firstThursday.getUTCDay() + 6) % 7
  firstThursday.setUTCDate(firstThursday.getUTCDate() - fDayNum + 3)
  return 1 + Math.round((t.getTime() - firstThursday.getTime()) / (7 * 86_400_000))
}

interface PeriodeRow {
  label: string
  labelKe: number
  /** Omzet pembayaran BERHASIL/disetujui pada periode ini */
  omsetSettled: number
  /** Omzet bukti pembayaran pending (menunggu verifikasi) */
  omsetPending: number
  /** Total nilai semua pembayaran periode ini (termasuk ditolak) */
  omsetTotal: number
  /** Jumlah pembayaran (bukti bayar) yang masuk pada periode ini */
  jumlahTransaksi: number
  transaksiSettled: number
  transaksiPending: number
  /** Omzet berhasil kumulatif sampai periode ini */
  kumulatif: number
  /** PERMINTAAN USER (Task 82): pendaftaran akun per periode */
  akunBaru: number
  demo: number
  aktif: number
  penggunaSistem: number
  /** Akun baru kumulatif sampai periode ini */
  kumulatifAkun: number
}

export async function GET(request: NextRequest) {
  const authErr = requireAdmin(request)
  if (authErr) return authErr

  try {
    const sp = request.nextUrl.searchParams
    const periodeRaw = (sp.get('periode') || 'harian').trim()
    const periode = ['harian', 'mingguan', 'bulanan', 'tahunan'].includes(periodeRaw) ? periodeRaw : 'harian'

    const now = new Date()
    const yearParam = parseInt(sp.get('year') || '', 10)
    const year = Number.isFinite(yearParam) && yearParam >= 2000 && yearParam <= 2200 ? yearParam : now.getFullYear()
    const monthParam = parseInt(sp.get('month') || '', 10)
    const month = Number.isFinite(monthParam) && monthParam >= 1 && monthParam <= 12 ? monthParam : now.getMonth() + 1

    let rangeStart: Date
    let rangeEnd: Date
    let rows: PeriodeRow[] = []

    const emptyRow = (label: string, labelKe: number): PeriodeRow => ({
      label,
      labelKe,
      omsetSettled: 0,
      omsetPending: 0,
      omsetTotal: 0,
      jumlahTransaksi: 0,
      transaksiSettled: 0,
      transaksiPending: 0,
      kumulatif: 0,
      akunBaru: 0,
      demo: 0,
      aktif: 0,
      penggunaSistem: 0,
      kumulatifAkun: 0,
    })

    if (periode === 'harian') {
      // Satu bulan — per hari (1..28-31)
      rangeStart = new Date(year, month - 1, 1)
      rangeEnd = new Date(year, month, 1)
      const daysInMonth = new Date(year, month, 0).getDate()
      rows = Array.from({ length: daysInMonth }, (_, i) => emptyRow(String(i + 1).padStart(2, '0'), i + 1))
    } else if (periode === 'mingguan') {
      // Satu tahun — per minggu ISO (1..53); baris kosong di ekor dipangkas
      rangeStart = new Date(year, 0, 1)
      rangeEnd = new Date(year + 1, 0, 1)
      rows = Array.from({ length: 53 }, (_, i) => emptyRow(`Mgg ${i + 1}`, i + 1))
    } else if (periode === 'bulanan') {
      // Satu tahun — per bulan (Januari..Desember)
      rangeStart = new Date(year, 0, 1)
      rangeEnd = new Date(year + 1, 0, 1)
      rows = Array.from({ length: 12 }, (_, i) =>
        emptyRow(['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'][i], i + 1),
      )
    } else {
      // TAHUNAN — 6 tahun berurutan berakhir pada tahun terpilih
      rangeStart = new Date(year - 5, 0, 1)
      rangeEnd = new Date(year + 1, 0, 1)
      rows = Array.from({ length: 6 }, (_, i) => emptyRow(String(year - 5 + i), year - 5 + i))
    }

    // Sumber data omset = tabel SubscriptionPayment — BUKTI PEMBAYARAN yang masuk
    // lewat halaman Verifikasi Pembayaran (Task 85: ground truth pemilik). Angka
    // laporan kini persis sama dgn jumlah pelanggan di tab Disetujui Verifikasi
    // Pembayaran. PERMINTAAN USER (Task 82): pendaftaran akun ikut direkap
    // (CalonPembeli = akun baru — demo vs aktif; Pengguna = pengguna sistem).
    // Rentang dibatasi (maks 6 tahun) sehingga findMany tanpa take tetap ringan.
    const [payments, calons, penggunas] = await Promise.all([
      db.subscriptionPayment.findMany({
        where: { deletedAt: null, createdAt: { gte: rangeStart, lt: rangeEnd } },
        select: { amount: true, status: true, createdAt: true },
      }),
      db.calonPembeli.findMany({
        where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
        select: { role: true, createdAt: true },
      }),
      db.pengguna.findMany({
        where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
        select: { createdAt: true },
      }),
    ])

    const bucketOf = (d: Date): number => {
      if (periode === 'harian') return d.getDate() - 1
      if (periode === 'mingguan') return Math.min(52, Math.max(0, isoWeek(d) - 1))
      if (periode === 'bulanan') return Math.min(11, Math.max(0, d.getMonth()))
      return Math.min(5, Math.max(0, d.getFullYear() - (year - 5)))
    }

    for (const pay of payments) {
      const r = rows[bucketOf(new Date(pay.createdAt))]
      if (!r) continue
      const amount = pay.amount || 0
      r.jumlahTransaksi += 1
      r.omsetTotal += amount
      if (SETTLED.includes(pay.status)) {
        r.transaksiSettled += 1
        r.omsetSettled += amount
      } else if (PENDING.includes(pay.status)) {
        r.transaksiPending += 1
        r.omsetPending += amount
      }
    }
    for (const c of calons) {
      const r = rows[bucketOf(new Date(c.createdAt))]
      if (!r) continue
      r.akunBaru += 1
      if (c.role === 'demo') r.demo += 1
      else r.aktif += 1
    }
    for (const u of penggunas) {
      const r = rows[bucketOf(new Date(u.createdAt))]
      if (!r) continue
      r.penggunaSistem += 1
    }

    // Mingguan: pangkas baris kosong di ekor (pekan belum berjalan / sisa tahun)
    if (periode === 'mingguan') {
      while (rows.length > 4 && rows[rows.length - 1].jumlahTransaksi === 0 && rows[rows.length - 1].akunBaru === 0 && rows[rows.length - 1].penggunaSistem === 0) {
        rows.pop()
      }
    }

    // Kumulatif omzet berhasil + akun baru berjalan
    let running = 0
    let runningAkun = 0
    for (const r of rows) {
      running += r.omsetSettled
      r.kumulatif = running
      runningAkun += r.akunBaru
      r.kumulatifAkun = runningAkun
    }

    const totals = {
      omsetSettled: rows.reduce((s, r) => s + r.omsetSettled, 0),
      omsetPending: rows.reduce((s, r) => s + r.omsetPending, 0),
      omsetTotal: rows.reduce((s, r) => s + r.omsetTotal, 0),
      jumlahTransaksi: rows.reduce((s, r) => s + r.jumlahTransaksi, 0),
      transaksiSettled: rows.reduce((s, r) => s + r.transaksiSettled, 0),
      transaksiPending: rows.reduce((s, r) => s + r.transaksiPending, 0),
      akunBaru: rows.reduce((s, r) => s + r.akunBaru, 0),
      demo: rows.reduce((s, r) => s + r.demo, 0),
      aktif: rows.reduce((s, r) => s + r.aktif, 0),
      penggunaSistem: rows.reduce((s, r) => s + r.penggunaSistem, 0),
    }

    // Periode terbanyak = omzet berhasil terbesar
    const terbanyak = rows.reduce(
      (best, r) => (r.omsetSettled > best.omsetSettled ? r : best),
      rows[0],
    )

    return NextResponse.json({
      periode,
      year,
      month: periode === 'harian' ? month : undefined,
      unitLabel: periode === 'harian' ? 'Hari' : periode === 'mingguan' ? 'Minggu' : periode === 'bulanan' ? 'Bulan' : 'Tahun',
      rows,
      totals,
      terbanyak: {
        label: terbanyak?.label ?? '-',
        omset: terbanyak?.omsetSettled ?? 0,
        jumlahTransaksi: terbanyak?.jumlahTransaksi ?? 0,
      },
    })
  } catch (error) {
    console.error('Panel admin laporan periode error:', error)
    return NextResponse.json({ error: sanitizeError(error, 'Gagal memuat laporan periode.') }, { status: 500 })
  }
}
