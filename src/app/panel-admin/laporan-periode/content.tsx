'use client'

// LAPORAN PERIODE — PERMINTAAN USER (Task 81): "rubah isi menu laporan yang
// isinya omset penjualan. yang crud." Isi laporan periode (Harian, Mingguan,
// Bulanan, Tahunan) menjadi LAPORAN OMSET PENJUALAN paket langganan per periode.
// PERMINTAAN USER (Task 82): "ada 2 pengguna masuk tapi di laporan tidak masuk.
// fix" — pendaftaran akun ikut direkap KEMBALI di laporan yang sama: kartu Akun
// Baru (demo/aktif) + kolom tabel Akun Baru & Kumulatif Akun.
// PERMINTAAN USER (Task 83): "omset dilaporan harian tidak sesuai dgn tagihan paket
// yang masuk. chek" — sumber omset diganti dari Payment (demo Midtrans).
// PERMINTAAN USER (Task 85): "verifikasi pembayaran hanya 2 pelanggan. tapi di
// laporan harian ada 3 tagihan yang disetujui. harusnya 2 tagihan saja" — sumber
// omset FINAL = BUKTI PEMBAYARAN yang disetujui lewat halaman VERIFIKASI PEMBAYARAN
// (SubscriptionPayment status disetujui): laporan harian Nov kini = 2 pembayaran
// (Rp199.297 + Rp199.530 = Rp398.827), persis dgn tab Disetujui Verifikasi & kartu
// pendapatan Beranda. Label UI memakai kata "Pembayaran".
// Satu komponen untuk 4 mode (harian | mingguan | bulanan | tahunan) — tata
// letak: kartu ringkasan + grafik batang omzet + tabel detail per periode.

import { useEffect, useState } from 'react'
import { Loader2, TrendingUp, Clock, Receipt, UserPlus, CalendarDays, CalendarRange, Calendar, CalendarClock } from 'lucide-react'
import { panelFetch } from '../panel-fetch'

type Mode = 'harian' | 'mingguan' | 'bulanan' | 'tahunan'

interface PeriodeRow {
  label: string
  labelKe: number
  omsetSettled: number
  omsetPending: number
  omsetTotal: number
  jumlahTransaksi: number
  transaksiSettled: number
  transaksiPending: number
  kumulatif: number
  akunBaru: number
  demo: number
  aktif: number
  penggunaSistem: number
  kumulatifAkun: number
}

interface PeriodeData {
  periode: Mode
  year: number
  month?: number
  unitLabel: string
  rows: PeriodeRow[]
  totals: {
    omsetSettled: number
    omsetPending: number
    omsetTotal: number
    jumlahTransaksi: number
    transaksiSettled: number
    transaksiPending: number
    akunBaru: number
    demo: number
    aktif: number
    penggunaSistem: number
  }
  terbanyak: { label: string; omset: number; jumlahTransaksi: number }
}

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`

const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

const TITLE: Record<Mode, string> = {
  harian: 'Laporan Harian',
  mingguan: 'Laporan Mingguan',
  bulanan: 'Laporan Bulanan',
  tahunan: 'Laporan Tahunan',
}

const SUBTITLE: Record<Mode, string> = {
  harian: 'Rekap pembayaran paket langganan & pendaftaran akun baru per hari dalam satu bulan — omset berhasil (pembayaran disetujui via Verifikasi Pembayaran), menunggu verifikasi, dan kumulatif',
  mingguan: 'Rekap pembayaran paket langganan & pendaftaran akun baru per minggu (ISO) dalam satu tahun — omset berhasil (pembayaran disetujui via Verifikasi Pembayaran), menunggu verifikasi, dan kumulatif',
  bulanan: 'Rekap pembayaran paket langganan & pendaftaran akun baru per bulan dalam satu tahun — omset berhasil (pembayaran disetujui via Verifikasi Pembayaran), menunggu verifikasi, dan kumulatif',
  tahunan: 'Rekap pembayaran paket langganan & pendaftaran akun baru per tahun (6 tahun terakhir) — omset berhasil (pembayaran disetujui via Verifikasi Pembayaran), menunggu verifikasi, dan kumulatif',
}

const LABEL_HEADER: Record<Mode, string> = {
  harian: 'Tanggal',
  mingguan: 'Minggu',
  bulanan: 'Bulan',
  tahunan: 'Tahun',
}

const TERBANYAK_LABEL: Record<Mode, string> = {
  harian: 'Hari Terbanyak',
  mingguan: 'Minggu Terbanyak',
  bulanan: 'Bulan Terbanyak',
  tahunan: 'Tahun Terbanyak',
}

export function LaporanPeriodeContent({ mode }: { mode: Mode }) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
  )
  const [data, setData] = useState<PeriodeData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    const params = new URLSearchParams({ periode: mode, year: String(year) })
    if (mode === 'harian') {
      const [yy, mm] = month.split('-').map((v) => parseInt(v, 10))
      if (Number.isFinite(yy) && Number.isFinite(mm)) {
        params.set('year', String(yy))
        params.set('month', String(mm))
      }
    }
    panelFetch<PeriodeData>(`/api/panel-admin/laporan-periode?${params.toString()}`)
      .then(({ data, error, authError }) => {
        if (!alive || authError) return
        if (error) { setError(error); setData(null) }
        else if (data) { setData(data); setError('') }
      })
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [mode, year, month])

  const currentYear = now.getFullYear()
  const years = Array.from({ length: 6 }, (_, i) => currentYear - i)
  const maxOmset = data ? Math.max(...data.rows.map((r) => r.omsetSettled), 1) : 1
  const monthName = mode === 'harian' && data?.month ? MONTH_NAMES[data.month - 1] : ''

  const periodeKeterangan = mode === 'harian' && monthName ? `${monthName} ${year}` : `tahun ${year}`

  const summaryCards = [
    {
      label: 'Omset Berhasil',
      value: data ? rupiah(data.totals.omsetSettled) : '—',
      sub: `${data ? data.totals.transaksiSettled : 0} pembayaran disetujui • ${periodeKeterangan}`,
      icon: TrendingUp,
      tint: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      label: 'Menunggu Pembayaran',
      value: data ? rupiah(data.totals.omsetPending) : '—',
      sub: `${data ? data.totals.transaksiPending : 0} menunggu verifikasi`,
      icon: Clock,
      tint: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
    },
    {
      label: 'Akun Baru',
      value: data ? String(data.totals.akunBaru) : '—',
      sub: `${data ? data.totals.demo : 0} demo • ${data ? data.totals.aktif : 0} aktif • ${periodeKeterangan}`,
      icon: UserPlus,
      tint: 'text-violet-600 bg-violet-50 dark:bg-violet-950/40',
    },
    {
      label: 'Pembayaran Masuk',
      value: data ? String(data.totals.jumlahTransaksi) : '—',
      sub: `total nilai ${data ? rupiah(data.totals.omsetTotal) : '—'}`,
      icon: Receipt,
      tint: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
    },
    {
      label: TERBANYAK_LABEL[mode],
      value: data ? data.terbanyak.label : '—',
      sub: data && data.terbanyak.omset > 0 ? `${rupiah(data.terbanyak.omset)} • ${data.terbanyak.jumlahTransaksi} pembayaran` : '',
      icon: mode === 'harian' ? CalendarDays : mode === 'mingguan' ? CalendarRange : mode === 'bulanan' ? Calendar : CalendarClock,
      tint: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
    },
  ]

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-8">
      {/* Header halaman */}
      <header>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">{TITLE[mode]}</h1>
        <p className="text-sm text-muted-foreground mt-1">{SUBTITLE[mode]}</p>
      </header>

      {/* Pilih periode */}
      <div className="flex items-center gap-2 flex-wrap">
        {mode === 'harian' ? (
          <>
            <label htmlFor="periode-month-input" className="text-sm font-medium text-foreground">Bulan:</label>
            <input
              id="periode-month-input"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="border border-input rounded-lg px-3 py-2 text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </>
        ) : (
          <>
            <label htmlFor={`periode-year-${mode}`} className="text-sm font-medium text-foreground">
              {mode === 'tahunan' ? 'Sampai Tahun:' : 'Tahun:'}
            </label>
            <select
              id={`periode-year-${mode}`}
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value, 10))}
              className="border border-input rounded-lg px-3 py-2 text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      )}

      {data && !loading && (
        <>
          {/* Ringkasan */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
            {summaryCards.map((c) => (
              <div key={c.label} className="bg-card rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${c.tint}`}>
                  <c.icon className="w-4.5 h-4.5" />
                </div>
                <p className="text-lg md:text-xl font-bold text-foreground leading-tight truncate" title={c.value}>{c.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{c.label}{c.sub ? ` • ${c.sub}` : ''}</p>
              </div>
            ))}
          </div>

          {/* Grafik omset per periode */}
          <div className="bg-card rounded-xl border border-slate-200 dark:border-slate-800 p-4 md:p-6 shadow-sm">
            <h2 className="text-base font-semibold text-foreground mb-4">
              Omset Pembayaran Paket per {data.unitLabel}
              {mode === 'harian' && monthName ? ` — ${monthName} ${data.year}` : mode === 'tahunan' ? ` (${data.year - 5}–${data.year})` : ` ${data.year}`}
            </h2>
            <div className="flex items-end gap-1 h-40 overflow-x-auto pb-1">
              {data.rows.map((r) => (
                <div
                  key={r.labelKe}
                  className="flex min-w-[14px] flex-1 flex-col items-center justify-end h-full gap-1"
                  title={`${r.label}: ${rupiah(r.omsetSettled)} berhasil • ${r.jumlahTransaksi} pembayaran`}
                >
                  <span className="text-[10px] text-muted-foreground hidden md:block">{r.omsetSettled !== 0 ? rupiah(r.omsetSettled) : ''}</span>
                  <div
                    className="w-full rounded-t-md bg-emerald-500/80 transition-all"
                    style={{ height: `${Math.max(4, (r.omsetSettled / maxOmset) * 100)}%` }}
                  />
                  <span className="text-[9px] md:text-[10px] text-muted-foreground whitespace-nowrap">{r.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Tabel detail */}
          <div className="bg-card rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-sm min-w-[900px]">
                <thead className="bg-muted/60 sticky top-0 z-10">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-muted-foreground">{LABEL_HEADER[mode]}</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Pembayaran</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Omset Berhasil</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Menunggu Pembayaran</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Total Nilai</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Kumulatif Omset</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Akun Baru</th>
                    <th className="text-right px-4 py-3 font-medium text-muted-foreground">Kumulatif Akun</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.labelKe} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-2.5 font-medium text-foreground">{r.label}</td>
                      <td className="px-4 py-2.5 text-right text-foreground">{r.jumlahTransaksi || '—'}</td>
                      <td className={`px-4 py-2.5 text-right font-semibold ${r.omsetSettled > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}`}>{r.omsetSettled !== 0 ? rupiah(r.omsetSettled) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">{r.omsetPending !== 0 ? rupiah(r.omsetPending) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{r.omsetTotal !== 0 ? rupiah(r.omsetTotal) : '—'}</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{r.kumulatif !== 0 ? rupiah(r.kumulatif) : '—'}</td>
                      {/* PERMINTAAN USER (Task 82): pendaftaran akun kembali tampil per periode */}
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${r.akunBaru > 0 ? 'text-violet-700 dark:text-violet-400' : 'text-muted-foreground'}`}
                        title={r.akunBaru > 0 ? `${r.akunBaru} akun baru — ${r.demo} demo, ${r.aktif} aktif${r.penggunaSistem ? `, ${r.penggunaSistem} pengguna sistem` : ''}` : undefined}
                      >
                        {r.akunBaru || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">{r.kumulatifAkun || '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-muted/40 font-semibold">
                    <td className="px-4 py-3 text-foreground">
                      TOTAL
                      {mode === 'harian' && monthName ? ` ${monthName} ${data.year}` : mode === 'tahunan' ? ` ${data.year - 5}–${data.year}` : ` ${data.year}`}
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">{data.totals.jumlahTransaksi}</td>
                    <td className="px-4 py-3 text-right text-emerald-700 dark:text-emerald-400">{rupiah(data.totals.omsetSettled)}</td>
                    <td className="px-4 py-3 text-right text-amber-700 dark:text-amber-400">{rupiah(data.totals.omsetPending)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{rupiah(data.totals.omsetTotal)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{rupiah(data.totals.omsetSettled)}</td>
                    <td className="px-4 py-3 text-right text-violet-700 dark:text-violet-400">{data.totals.akunBaru}</td>
                    <td className="px-4 py-3 text-right text-foreground">{data.totals.akunBaru}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
