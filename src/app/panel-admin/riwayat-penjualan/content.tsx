'use client'

// RIWAYAT PENJUALAN — tab "Penjualan" pada menu Laporan Panel Admin.
//
// PERMINTAAN USER (Task 88): tampilan dasar disamakan dgn popup perincian
// "Pendapatan Bulan Ini" Beranda Admin (tabel Akun/Keterangan/Jumlah/Tanggal/
// Status + footer Total rupiah; sumber data /api/panel-admin/stats/detail
// type=total-pendapatan = pembayaran langganan DISETUJUI).
//
// PERMINTAAN USER (Task 89): "tambahkan kolom tanggal expired dan icon foto
// bukti. dan tambahkan tab hari ini, minggu ini, bulan ini, tahun ini, custom,
// semua dan drop down bulan, dropdown tahun dan kotak cari. check and fix" —
//   • kolom TGL. EXPIRED = akhir masa berlaku yang dibeli tagihan tsb
//     (invoice.billingPeriodEnd, fallback endDate langganan — dihitung API);
//   • kolom BUKTI = icon foto bukti bayar: ada bukti → icon gambar bisa
//     diklik (membuka dialog pratinjau via GET /api/subscription/proof/[id],
//     pola sama dgn Verifikasi Pembayaran); tanpa bukti → icon redup;
//   • TAB PERIODE: Hari Ini / Minggu Ini / Bulan Ini / Tahun Ini / Custom
//     (rentang tanggal Dari–Sampai) / Semua (default);
//   • tab Semua menyediakan DROPDOWN BULAN + DROPDOWN TAHUN (pilihan "Semua");
//   • KOTAK CARI: filter nama akun / no. tagihan / paket (klien-side);
//   • footer Total & jumlah baris mengikuti hasil filter aktif.
//
// PERMINTAAN USER (Task 90): "tambahkan kotak jumlah akun, total hari ini,
// total bulan ini, tambahkan tab pending akun yang isinya akun yang sudah
// daftar tapi belum dibayar dengan data lengkap. fix" —
//   • 3 KOTAK STATISTIK di tab Penjualan: Jumlah Akun (akun pembeli unik yang
//     sudah membayar), Total Hari Ini & Total Bulan Ini (pendapatan disetujui
//     menurut kalender Asia/Jakarta — dihitung API via field `stats`);
//   • TAB BAGIAN baru: Penjualan | PENDING AKUN — tab Pending Akun berisi
//     akun yang sudah mendaftar tetapi BELUM punya pembayaran disetujui,
//     dgn data lengkap (username, email, no. HP, alamat/catatan, paket,
//     no. tagihan + nominal, tgl. daftar, status) — tabel desktop,
//     kartu di mobile, plus kotak cari sendiri.
//
// PERMINTAAN USER (Task 91): "di tab pending akun, apabila ada yang berhasil
// daftar maka masuk ke tab pending akun. dan apabila diklik baris di tabel
// maka muncul popup. di popup tambahkan tombol whatsapp untuk kirim ke
// whatsapp untuk mengajak melanjutkan pembayaran. fix" —
//   • akun yang BERHASIL DAFTAR otomatis masuk daftar Pending Akun (perilaku
//     Task 90: seluruh akun terdaftar tanpa pembayaran disetujui) + tombol
//     MUAT ULANG supaya pendaftar baru langsung terlihat tanpa reload halaman;
//   • BARIS TABEL (desktop) & KARTU (mobile) diklik → POPUP detail data
//     lengkap akun (username, email, no. HP, alamat, catatan, paket, no.
//     tagihan + nominal, status tagihan, tgl. daftar, status akun);
//   • di popup ada TOMBOL WHATSAPP (wa.me) — pesan ajakan lanjut pembayaran
//     otomatis terisi sesuai paket/tagihan, nomor HP dinormalisasi ke format
//     internasional (62…); tombol nonaktif bila no. HP kosong.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarCheck2,
  CalendarDays,
  ChevronRight,
  Hourglass,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { authFetch } from '@/lib/auth-fetch'
import { panelFetch } from '../panel-fetch'

// Bentuk data identik dgn popup perincian Beranda Admin (DetailResp) + kolom
// tambahan Task 89/90 (diabaikan popup Beranda — kompatibel).
interface DetailRow {
  id: string
  akun: string
  keterangan: string
  jumlah: number | null
  tanggal: string | null
  status: string
  expired: string | null
  punyaBukti: boolean
}

// PERMINTAAN USER (Task 90): kotak statistik di tab Penjualan.
interface SalesStats {
  jumlahAkun: number
  totalHariIni: number
  totalBulanIni: number
}

interface DetailResp {
  type: string
  judul: string
  total: number
  rows: DetailRow[]
  stats?: SalesStats
}

// PERMINTAAN USER (Task 90): baris Pending Akun — data lengkap akun yang
// sudah daftar tapi belum membayar.
interface PendingRow {
  id: string
  akun: string
  username: string
  email: string
  nomorHP: string
  alamat: string
  catatan: string
  paket: string
  noTagihan: string
  jumlahTagihan: number | null
  statusTagihan: string
  tanggalDaftar: string | null
  status: string
}

interface PendingResp {
  type: string
  judul: string
  total: number
  rows: PendingRow[]
}

const PENDING_URL = '/api/panel-admin/stats/detail?type=pending-akun'

const rupiah = (n: number | null) =>
  `Rp ${Math.round(n ?? 0).toLocaleString('id-ID')}`

// Format tanggal sama persis dgn popup perincian Beranda Admin.
const fmtDateTime = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

// Tanggal (expired / tgl. daftar) tampil tanpa jam (hanya tanggal).
const fmtDate = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—'

// PERMINTAAN USER (Task 91): tombol WhatsApp di popup detail pending akun.
// Normalisasi no. HP Indonesia → digit internasional wa.me (awalan 62):
// 08… → 628…, 8… → 628…, 62… / +62… tetap.
function waDigits(raw: string): string {
  let d = (raw || '').replace(/\D/g, '')
  if (!d) return ''
  if (d.startsWith('0')) d = `62${d.slice(1)}`
  else if (d.startsWith('8')) d = `62${d}`
  return d
}

// Pesan ajakan lanjut pembayaran — otomatis terisi di WhatsApp (tetap bisa
// diedit admin sebelum dikirim). Menyesuaikan isi dgn data tagihan bila ada.
function waMessage(r: PendingRow): string {
  const lines: string[] = [
    `Halo ${r.akun || r.username || 'kak'},`,
    '',
    'Terima kasih sudah mendaftar. Pendaftaran akun Anda sudah kami terima, namun pembayaran belum kami terima.',
  ]
  if (r.paket || r.noTagihan || r.jumlahTagihan != null) {
    lines.push('')
    if (r.paket) lines.push(`Paket: ${r.paket}`)
    if (r.noTagihan) lines.push(`No. Tagihan: ${r.noTagihan}`)
    if (r.jumlahTagihan != null) lines.push(`Total: ${rupiah(r.jumlahTagihan)}`)
    lines.push('')
    lines.push('Silakan lanjutkan pembayaran agar akun Anda segera diaktifkan.')
  } else {
    lines.push('')
    lines.push('Silakan lanjutkan pembayaran paket langganan agar akun Anda segera diaktifkan.')
  }
  lines.push('')
  lines.push('Jika sudah membayar atau membutuhkan bantuan, silakan balas pesan ini. Terima kasih!')
  return lines.join('\n')
}

const BULAN_LABEL = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

// ===== Tab bagian halaman (Task 90) =====
type SectionKey = 'penjualan' | 'pending'

// ===== Tab periode =====
type TabKey = 'hari-ini' | 'minggu-ini' | 'bulan-ini' | 'tahun-ini' | 'custom' | 'semua'
const TABS: { key: TabKey; label: string }[] = [
  { key: 'hari-ini', label: 'Hari Ini' },
  { key: 'minggu-ini', label: 'Minggu Ini' },
  { key: 'bulan-ini', label: 'Bulan Ini' },
  { key: 'tahun-ini', label: 'Tahun Ini' },
  { key: 'custom', label: 'Custom' },
  { key: 'semua', label: 'Semua' },
]

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999)

/** Minggu Indonesia dimulai hari Senin. */
function weekRange(now: Date): { start: Date; end: Date } {
  const start = startOfDay(now)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)) // Senin
  const end = endOfDay(new Date(start))
  end.setDate(end.getDate() + 6) // Minggu
  return { start, end }
}

/** RIWAYAT PENJUALAN — daftar penjualan paket langganan (pembayaran disetujui)
 * dgn kotak statistik, filter periode, bulan/tahun, pencarian, dan tab
 * Pending Akun (terdaftar tapi belum bayar). */
export function RiwayatPenjualanContent() {
  const [data, setData] = useState<DetailResp | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Tab bagian halaman (Task 90): Penjualan / Pending Akun
  const [section, setSection] = useState<SectionKey>('penjualan')

  // Pending Akun (Task 90)
  const [pending, setPending] = useState<PendingResp | null>(null)
  const [pendingLoading, setPendingLoading] = useState(false)
  const [pendingError, setPendingError] = useState('')
  const [qPending, setQPending] = useState('')
  // PERMINTAAN USER (Task 91): popup detail akun pending — dibuka saat baris
  // tabel (desktop) / kartu (mobile) diklik, berisi data lengkap + tombol WA.
  const [pendingDetail, setPendingDetail] = useState<PendingRow | null>(null)
  const pendingRequested = useRef(false)

  // Filter periode (Task 89)
  const [tab, setTab] = useState<TabKey>('semua')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [selMonth, setSelMonth] = useState('') // '' = semua bulan; '0'..'11'
  const [selYear, setSelYear] = useState('') // '' = semua tahun
  const [q, setQ] = useState('')

  // Dialog pratinjau bukti bayar
  const [proof, setProof] = useState<{ url: string; name: string; akun: string; keterangan: string; jumlah: number | null } | null>(null)
  const [proofLoadingId, setProofLoadingId] = useState<string | null>(null)

  // Muat Pending Akun sekali saja (prefetch setelah data penjualan masuk agar
  // badge jumlah di tab langsung terlihat; muat ulang bisa via "Coba lagi").
  const loadPending = useCallback(() => {
    if (pendingRequested.current) return
    pendingRequested.current = true
    setPendingLoading(true)
    panelFetch<PendingResp>(PENDING_URL)
      .then(({ data: d, error: err, authError }) => {
        if (authError) return
        if (err || !d) {
          setPendingError(err || 'Gagal memuat daftar pending akun.')
        } else {
          setPending(d)
          setPendingError('')
        }
      })
      .finally(() => setPendingLoading(false))
  }, [])

  useEffect(() => {
    let cancelled = false
    panelFetch<DetailResp>('/api/panel-admin/stats/detail?type=total-pendapatan')
      .then(({ data: d, error: err, authError }) => {
        if (cancelled || authError) return
        if (err) {
          setError(err)
          setData(null)
        } else if (d) {
          setData(d)
          setError('')
          loadPending() // prefetch utk badge tab Pending Akun
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [loadPending])

  // Statistik kotak (Task 90) — dari API; fallback dihitung klien bila respons
  // lama (cache offline) belum punya field `stats`.
  const stats = useMemo<SalesStats>(() => {
    if (data?.stats) return data.stats
    const rows = data?.rows ?? []
    const now = new Date()
    const t0 = startOfDay(now).getTime()
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
    const at = (r: DetailRow) => (r.tanggal ? new Date(r.tanggal).getTime() : NaN)
    return {
      jumlahAkun: new Set(rows.map((r) => r.akun)).size,
      totalHariIni: rows.filter((r) => at(r) >= t0).reduce((s, r) => s + (r.jumlah ?? 0), 0),
      totalBulanIni: rows.filter((r) => at(r) >= m0).reduce((s, r) => s + (r.jumlah ?? 0), 0),
    }
  }, [data])

  // Tahun tersedia utk dropdown (dari data + tahun berjalan), terbaru dulu.
  const yearOptions = useMemo(() => {
    const years = new Set<number>()
    for (const r of data?.rows ?? []) {
      if (r.tanggal) years.add(new Date(r.tanggal).getFullYear())
    }
    years.add(new Date().getFullYear())
    return [...years].sort((a, b) => b - a)
  }, [data])

  // Baris hasil filter aktif (periode + bulan/tahun + pencarian) — klien-side.
  const rowsFiltered = useMemo(() => {
    const list = data?.rows ?? []
    const now = new Date()
    let start: Date | null = null
    let end: Date | null = null
    if (tab === 'hari-ini') {
      start = startOfDay(now)
      end = endOfDay(now)
    } else if (tab === 'minggu-ini') {
      const w = weekRange(now)
      start = w.start
      end = w.end
    } else if (tab === 'bulan-ini') {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
      end = endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    } else if (tab === 'tahun-ini') {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
      end = endOfDay(new Date(now.getFullYear(), 11, 31))
    } else if (tab === 'custom') {
      if (customFrom) start = startOfDay(new Date(`${customFrom}T00:00:00`))
      if (customTo) end = endOfDay(new Date(`${customTo}T00:00:00`))
    }

    const qLower = q.trim().toLowerCase()
    const m = selMonth === '' ? null : Number(selMonth)
    const y = selYear === '' ? null : Number(selYear)

    return list.filter((r) => {
      const t = r.tanggal ? new Date(r.tanggal) : null
      if ((start || end) && !t) return false
      if (start && t && t < start) return false
      if (end && t && t > end) return false
      // Dropdown bulan/tahun hanya berlaku di tab Semua.
      if (tab === 'semua') {
        if (m !== null && t && t.getMonth() !== m) return false
        if (y !== null && t && t.getFullYear() !== y) return false
      }
      if (qLower) {
        const hay = `${r.akun} ${r.keterangan}`.toLowerCase()
        if (!hay.includes(qLower)) return false
      }
      return true
    })
  }, [data, tab, customFrom, customTo, selMonth, selYear, q])

  const totalFiltered = useMemo(
    () => rowsFiltered.reduce((sum, r) => sum + (r.jumlah ?? 0), 0),
    [rowsFiltered],
  )

  // Pending Akun hasil pencarian (klien-side).
  const pendingFiltered = useMemo(() => {
    const list = pending?.rows ?? []
    const s = qPending.trim().toLowerCase()
    if (!s) return list
    return list.filter((r) =>
      `${r.akun} ${r.username} ${r.email} ${r.nomorHP} ${r.paket} ${r.noTagihan}`
        .toLowerCase()
        .includes(s),
    )
  }, [pending, qPending])

  /** Buka pratinjau bukti bayar (pola sama dgn Verifikasi Pembayaran). */
  const openProof = async (r: DetailRow) => {
    setProofLoadingId(r.id)
    try {
      const res = await authFetch(`/api/subscription/proof/${r.id}`)
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Gagal memuat bukti')
        return
      }
      if (!json.proofFileUrl) {
        setError('Bukti tidak tersedia untuk pembayaran ini.')
        return
      }
      setProof({ url: json.proofFileUrl, name: json.proofFileName || 'bukti', akun: r.akun, keterangan: r.keterangan, jumlah: r.jumlah })
    } catch {
      setError('Gagal memuat bukti')
    } finally {
      setProofLoadingId(null)
    }
  }

  const selectCls =
    'h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

  const sectionBtnCls = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${
      active
        ? 'bg-primary text-primary-foreground'
        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
    }`

  const now = new Date()
  const bulanIniLabel = `${BULAN_LABEL[now.getMonth()]} ${now.getFullYear()}`

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-8">
      {/* Header halaman */}
      <header>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Riwayat Penjualan</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Daftar penjualan paket langganan yang dibayar dan disetujui — lengkap dengan kotak statistik dan daftar akun yang belum membayar.
        </p>
      </header>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* ===== Tab bagian halaman: Penjualan | Pending Akun (Task 90) ===== */}
      <div
        className="flex gap-1.5 flex-wrap rounded-xl border bg-card p-1.5"
        role="tablist"
        aria-label="Bagian halaman riwayat penjualan"
        data-testid="riwayat-penjualan-section-tabs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={section === 'penjualan'}
          data-testid="riwayat-penjualan-section-penjualan"
          onClick={() => setSection('penjualan')}
          className={sectionBtnCls(section === 'penjualan')}
        >
          <ReceiptText className="size-4" aria-hidden="true" />
          Penjualan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'pending'}
          data-testid="riwayat-penjualan-section-pending"
          onClick={() => {
            setSection('pending')
            loadPending()
          }}
          className={sectionBtnCls(section === 'pending')}
        >
          <Hourglass className="size-4" aria-hidden="true" />
          Pending Akun
          {pending && pending.total > 0 && (
            <span
              data-testid="riwayat-penjualan-pending-badge"
              className="inline-grid min-w-5 place-items-center rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
            >
              {pending.total}
            </span>
          )}
        </button>
      </div>

      {/* ================= TAB PENJUALAN ================= */}
      {section === 'penjualan' && (
        <>
          {loading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            </div>
          )}

          {!loading && !error && data && (
            <>
              {/* ===== Kotak statistik: Jumlah Akun / Total Hari Ini / Total Bulan Ini ===== */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="riwayat-penjualan-stats">
                <div className="rounded-xl border bg-card p-4" data-testid="riwayat-penjualan-kotak-akun">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                      <Users className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Jumlah Akun</p>
                      <p className="text-xl md:text-2xl font-bold tabular-nums" data-testid="riwayat-penjualan-stat-akun">
                        {stats.jumlahAkun}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Akun pembeli unik yang sudah membayar</p>
                </div>
                <div className="rounded-xl border bg-card p-4" data-testid="riwayat-penjualan-kotak-hari-ini">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                      <CalendarCheck2 className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total Hari Ini</p>
                      <p className="text-xl md:text-2xl font-bold tabular-nums" data-testid="riwayat-penjualan-stat-hari-ini">
                        {rupiah(stats.totalHariIni)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Pendapatan disetujui hari ini (WIB)</p>
                </div>
                <div className="rounded-xl border bg-card p-4" data-testid="riwayat-penjualan-kotak-bulan-ini">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                      <CalendarDays className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total Bulan Ini</p>
                      <p className="text-xl md:text-2xl font-bold tabular-nums" data-testid="riwayat-penjualan-stat-bulan-ini">
                        {rupiah(stats.totalBulanIni)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Pendapatan disetujui {bulanIniLabel} (WIB)</p>
                </div>
              </div>

              {/* ===== Filter: tab periode + dropdown bulan/tahun + kotak cari ===== */}
              <div className="space-y-3 rounded-xl border bg-card p-3 md:p-4">
                <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Filter periode penjualan">
                  {TABS.map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.key}
                      data-testid={`riwayat-penjualan-tab-${t.key}`}
                      onClick={() => setTab(t.key)}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
                        tab === t.key
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-card text-muted-foreground border-slate-200 dark:border-slate-700 hover:border-primary/40'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  {/* Kontrol kontekstual: Custom = rentang tanggal; Semua = dropdown bulan & tahun */}
                  {tab === 'custom' && (
                    <div className="flex flex-wrap items-center gap-2" data-testid="riwayat-penjualan-custom-controls">
                      <label htmlFor="rp-from" className="text-sm text-muted-foreground">Dari</label>
                      <input
                        id="rp-from"
                        type="date"
                        value={customFrom}
                        max={customTo || undefined}
                        onChange={(e) => setCustomFrom(e.target.value)}
                        data-testid="riwayat-penjualan-from"
                        className={selectCls}
                        aria-label="Tanggal awal"
                      />
                      <label htmlFor="rp-to" className="text-sm text-muted-foreground">Sampai</label>
                      <input
                        id="rp-to"
                        type="date"
                        value={customTo}
                        min={customFrom || undefined}
                        onChange={(e) => setCustomTo(e.target.value)}
                        data-testid="riwayat-penjualan-to"
                        className={selectCls}
                        aria-label="Tanggal akhir"
                      />
                      {(customFrom || customTo) && (
                        <button
                          type="button"
                          onClick={() => { setCustomFrom(''); setCustomTo('') }}
                          className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                        >
                          Bersihkan
                        </button>
                      )}
                    </div>
                  )}
                  {tab === 'semua' && (
                    <div className="flex flex-wrap items-center gap-2" data-testid="riwayat-penjualan-bulanthn-controls">
                      <label htmlFor="rp-month" className="text-sm text-muted-foreground">Bulan</label>
                      <select
                        id="rp-month"
                        value={selMonth}
                        onChange={(e) => setSelMonth(e.target.value)}
                        data-testid="riwayat-penjualan-month"
                        className={selectCls}
                        aria-label="Filter bulan"
                      >
                        <option value="">Semua Bulan</option>
                        {BULAN_LABEL.map((label, i) => (
                          <option key={i} value={String(i)}>{label}</option>
                        ))}
                      </select>
                      <label htmlFor="rp-year" className="text-sm text-muted-foreground">Tahun</label>
                      <select
                        id="rp-year"
                        value={selYear}
                        onChange={(e) => setSelYear(e.target.value)}
                        data-testid="riwayat-penjualan-year"
                        className={selectCls}
                        aria-label="Filter tahun"
                      >
                        <option value="">Semua Tahun</option>
                        {yearOptions.map((y) => (
                          <option key={y} value={String(y)}>{y}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {/* Kotak cari — selalu tersedia */}
                  <div className="relative md:w-64 md:ml-auto">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
                    <Input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Cari akun, tagihan, atau paket…"
                      aria-label="Cari penjualan"
                      data-testid="riwayat-penjualan-search"
                      className="pl-8"
                    />
                  </div>
                </div>
              </div>

              {rowsFiltered.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-muted-foreground text-sm">
                  Tidak ada penjualan untuk filter ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Tabel — persis gaya tabel popup perincian Beranda Admin */}
                  <div className="max-h-[36rem] overflow-auto rounded-xl border" data-testid="riwayat-penjualan-tabel">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead className="sticky top-0 bg-secondary/70 backdrop-blur">
                        <tr className="text-left text-xs font-semibold text-muted-foreground">
                          <th className="p-2.5">Akun</th>
                          <th className="p-2.5">Keterangan</th>
                          <th className="p-2.5 text-right">Jumlah</th>
                          <th className="p-2.5">Tanggal</th>
                          <th className="p-2.5">Tgl. Expired</th>
                          <th className="p-2.5 text-center">Bukti</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rowsFiltered.map((r) => (
                          <tr key={r.id} className="border-t align-top hover:bg-accent/30" data-testid="riwayat-penjualan-row">
                            <td className="p-2.5 font-medium">{r.akun}</td>
                            <td className="p-2.5 text-muted-foreground">{r.keterangan || '—'}</td>
                            <td className="p-2.5 text-right whitespace-nowrap tabular-nums">
                              {r.jumlah != null ? rupiah(r.jumlah) : '—'}
                            </td>
                            <td className="p-2.5 whitespace-nowrap text-muted-foreground">{fmtDateTime(r.tanggal)}</td>
                            <td className="p-2.5 whitespace-nowrap text-muted-foreground">{fmtDate(r.expired)}</td>
                            <td className="p-2.5 text-center">
                              {r.punyaBukti ? (
                                <button
                                  type="button"
                                  onClick={() => openProof(r)}
                                  disabled={proofLoadingId !== null}
                                  title="Lihat foto bukti bayar"
                                  aria-label={`Lihat bukti bayar ${r.keterangan}`}
                                  data-testid="riwayat-penjualan-bukti"
                                  className="inline-grid size-7 place-items-center rounded bg-emerald-100 text-emerald-700 transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-900/40 dark:text-emerald-300 dark:hover:bg-emerald-900/70"
                                >
                                  {proofLoadingId === r.id ? (
                                    <Loader2 className="size-4 animate-spin" />
                                  ) : (
                                    <ImageIcon className="size-4" />
                                  )}
                                </button>
                              ) : (
                                <span
                                  className="inline-grid size-7 place-items-center rounded text-muted-foreground/40"
                                  title="Tidak ada foto bukti"
                                  aria-label="Tidak ada bukti bayar"
                                  data-testid="riwayat-penjualan-bukti-kosong"
                                >
                                  <ImageOff className="size-4" />
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 whitespace-nowrap">
                              <Badge variant="outline" className="text-[10px]">{r.status || '—'}</Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Footer total — mengikuti filter aktif */}
                  <div
                    className="flex items-center justify-between rounded-xl bg-secondary/50 px-3 py-2 text-sm"
                    data-testid="riwayat-penjualan-total"
                  >
                    <span className="text-muted-foreground">
                      Total ({rowsFiltered.length} transaksi)
                    </span>
                    <span className="font-bold">{rupiah(totalFiltered)}</span>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ================= TAB PENDING AKUN (Task 90) ================= */}
      {section === 'pending' && (
        <div className="space-y-3" data-testid="riwayat-penjualan-pending">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-muted-foreground">
              Akun yang berhasil mendaftar otomatis masuk di sini sampai pembayarannya disetujui
              {pending ? ` — total ${pending.total} akun` : ''}. Klik baris untuk detail lengkap & tombol WhatsApp.
            </p>
            <div className="flex items-center gap-2 md:ml-auto">
              {/* Muat ulang (Task 91): pendaftar baru langsung terlihat tanpa reload halaman */}
              <button
                type="button"
                onClick={() => {
                  pendingRequested.current = false
                  loadPending()
                }}
                disabled={pendingLoading}
                title="Muat ulang — akun yang baru mendaftar akan muncul di sini"
                aria-label="Muat ulang daftar pending akun"
                data-testid="riwayat-penjualan-pending-refresh"
                className="inline-grid size-9 shrink-0 place-items-center rounded-lg border text-muted-foreground transition hover:bg-accent hover:text-foreground disabled:opacity-50"
              >
                {pendingLoading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              </button>
              <div className="relative md:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={qPending}
                  onChange={(e) => setQPending(e.target.value)}
                  placeholder="Cari akun, email, HP, tagihan…"
                  aria-label="Cari pending akun"
                  data-testid="riwayat-penjualan-pending-search"
                  className="pl-8"
                />
              </div>
            </div>
          </div>

          {pendingLoading && (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            </div>
          )}

          {pendingError && (
            <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {pendingError}{' '}
              <button
                type="button"
                onClick={() => {
                  pendingRequested.current = false
                  loadPending()
                }}
                className="underline underline-offset-2 font-medium"
                data-testid="riwayat-penjualan-pending-retry"
              >
                Coba lagi
              </button>
            </div>
          )}

          {!pendingLoading && !pendingError && pending && (
            pendingFiltered.length === 0 ? (
              <div
                className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-muted-foreground text-sm"
                data-testid="riwayat-penjualan-pending-kosong"
              >
                {qPending
                  ? 'Tidak ada akun pending yang cocok dengan pencarian.'
                  : 'Tidak ada akun pending — semua akun yang mendaftar sudah membayar.'}
              </div>
            ) : (
              <>
                {/* Tabel desktop — data lengkap */}
                <div className="hidden md:block max-h-[36rem] overflow-auto rounded-xl border" data-testid="riwayat-penjualan-pending-tabel">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="sticky top-0 bg-secondary/70 backdrop-blur">
                      <tr className="text-left text-xs font-semibold text-muted-foreground">
                        <th className="p-2.5">Akun</th>
                        <th className="p-2.5">Kontak</th>
                        <th className="p-2.5">Paket</th>
                        <th className="p-2.5 text-right">Tagihan</th>
                        <th className="p-2.5">Tgl. Daftar</th>
                        <th className="p-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingFiltered.map((r) => (
                        // PERMINTAAN USER (Task 91): baris diklik → popup detail
                        // + tombol WhatsApp (bisa keyboard: Enter/Spasi).
                        <tr
                          key={r.id}
                          tabIndex={0}
                          title="Klik untuk detail & tombol WhatsApp"
                          aria-label={`Detail akun ${r.akun}`}
                          onClick={() => setPendingDetail(r)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setPendingDetail(r)
                            }
                          }}
                          className="cursor-pointer border-t align-top transition hover:bg-accent/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                          data-testid="riwayat-penjualan-pending-row"
                        >
                          <td className="p-2.5">
                            <p className="font-medium">{r.akun}</p>
                            <p className="text-xs text-muted-foreground">@{r.username || '—'}</p>
                          </td>
                          <td className="p-2.5 text-xs text-muted-foreground">
                            <p className="break-all">{r.email || 'tanpa email'}</p>
                            <p>{r.nomorHP || 'tanpa no. HP'}</p>
                            {r.alamat && <p className="mt-0.5 break-words">{r.alamat}</p>}
                            {r.catatan && <p className="mt-0.5 italic break-words">{r.catatan}</p>}
                          </td>
                          <td className="p-2.5">{r.paket || '—'}</td>
                          <td className="p-2.5 text-right whitespace-nowrap tabular-nums">
                            {r.noTagihan ? (
                              <>
                                <p className="text-xs text-muted-foreground">{r.noTagihan}</p>
                                <p className="font-medium">{r.jumlahTagihan != null ? rupiah(r.jumlahTagihan) : '—'}</p>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="p-2.5 whitespace-nowrap text-muted-foreground">{fmtDate(r.tanggalDaftar)}</td>
                          <td className="p-2.5 whitespace-nowrap">
                            <Badge variant="outline" className="text-[10px]">{r.status || '—'}</Badge>
                            {r.statusTagihan && (
                              <p className="mt-1 text-[10px] text-muted-foreground">Tagihan: {r.statusTagihan}</p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Kartu mobile — data lengkap */}
                <div className="md:hidden space-y-3">
                  {pendingFiltered.map((r) => (
                    // PERMINTAAN USER (Task 91): kartu diklik → popup detail + WA.
                    <div
                      key={r.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Detail akun ${r.akun}`}
                      onClick={() => setPendingDetail(r)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setPendingDetail(r)
                        }
                      }}
                      className="cursor-pointer rounded-xl border bg-card p-4 space-y-2 transition hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      data-testid="riwayat-penjualan-pending-kartu"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium leading-tight">{r.akun}</p>
                          <p className="text-xs text-muted-foreground">@{r.username || '—'}</p>
                        </div>
                        <Badge variant="outline" className="text-[10px] shrink-0">{r.status || '—'}</Badge>
                        <ChevronRight className="size-4 shrink-0 self-center text-muted-foreground" aria-hidden="true" />
                      </div>
                      <dl className="space-y-1 text-xs text-muted-foreground">
                        <div className="flex gap-2">
                          <dt className="shrink-0 w-20">Email</dt>
                          <dd className="break-all">{r.email || '—'}</dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="shrink-0 w-20">No. HP</dt>
                          <dd>{r.nomorHP || '—'}</dd>
                        </div>
                        {r.alamat && (
                          <div className="flex gap-2">
                            <dt className="shrink-0 w-20">Alamat</dt>
                            <dd className="break-words">{r.alamat}</dd>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <dt className="shrink-0 w-20">Paket</dt>
                          <dd>{r.paket || '—'}</dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="shrink-0 w-20">Tagihan</dt>
                          <dd className="text-foreground font-medium">
                            {r.noTagihan ? `${r.noTagihan} · ${r.jumlahTagihan != null ? rupiah(r.jumlahTagihan) : '—'}` : '—'}
                            {r.statusTagihan && (
                              <span className="block font-normal text-muted-foreground">Status: {r.statusTagihan}</span>
                            )}
                          </dd>
                        </div>
                        <div className="flex gap-2">
                          <dt className="shrink-0 w-20">Tgl. Daftar</dt>
                          <dd>{fmtDate(r.tanggalDaftar)}</dd>
                        </div>
                        {r.catatan && (
                          <div className="flex gap-2">
                            <dt className="shrink-0 w-20">Catatan</dt>
                            <dd className="italic break-words">{r.catatan}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  ))}
                </div>
              </>
            )
          )}
        </div>
      )}

      {/* ===== Dialog pratinjau foto bukti bayar (pola sama dgn Verifikasi Pembayaran) ===== */}
      <Dialog open={!!proof} onOpenChange={(v) => !v && setProof(null)}>
        <DialogContent className="max-w-2xl" data-testid="riwayat-penjualan-proof-dialog">
          <DialogHeader>
            <DialogTitle>Bukti Pembayaran — {proof?.akun}</DialogTitle>
            <DialogDescription>
              {proof?.keterangan} · {rupiah(proof?.jumlah ?? 0)}
            </DialogDescription>
          </DialogHeader>
          {proof &&
            (proof.url.startsWith('data:application/pdf') ? (
              <a
                href={proof.url}
                download={proof.name}
                className="flex items-center gap-2 rounded-lg border p-4 text-sm hover:bg-muted"
              >
                <ImageIcon className="h-5 w-5" /> Unduh file PDF: {proof.name}
              </a>
            ) : (
              <img
                src={proof.url}
                alt={`Bukti pembayaran ${proof.keterangan}`}
                className="max-h-[65vh] w-full rounded-lg border object-contain"
              />
            ))}
        </DialogContent>
      </Dialog>

      {/* ===== Popup detail akun pending + tombol WhatsApp (Task 91) ===== */}
      <Dialog open={!!pendingDetail} onOpenChange={(v) => !v && setPendingDetail(null)}>
        <DialogContent className="max-w-lg" data-testid="riwayat-penjualan-pending-dialog">
          <DialogHeader>
            <DialogTitle>Detail Akun Pending</DialogTitle>
            <DialogDescription>
              {pendingDetail
                ? `${pendingDetail.akun} — terdaftar tetapi belum menyelesaikan pembayaran.`
                : 'Akun terdaftar yang belum menyelesaikan pembayaran.'}
            </DialogDescription>
          </DialogHeader>
          {pendingDetail && (
            <div className="space-y-4">
              {/* Data lengkap akun */}
              <dl className="space-y-1.5 text-sm" data-testid="riwayat-penjualan-pending-detail-data">
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">Username</dt>
                  <dd className="font-medium">{pendingDetail.username ? `@${pendingDetail.username}` : '—'}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">Email</dt>
                  <dd className="min-w-0 break-all">{pendingDetail.email || '—'}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">No. HP</dt>
                  <dd>{pendingDetail.nomorHP || '—'}</dd>
                </div>
                {pendingDetail.alamat && (
                  <div className="flex gap-2">
                    <dt className="w-28 shrink-0 text-muted-foreground">Alamat</dt>
                    <dd className="min-w-0 break-words">{pendingDetail.alamat}</dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">Paket</dt>
                  <dd>{pendingDetail.paket || '—'}</dd>
                </div>
                {pendingDetail.noTagihan && (
                  <div className="flex gap-2">
                    <dt className="w-28 shrink-0 text-muted-foreground">No. Tagihan</dt>
                    <dd>{pendingDetail.noTagihan}</dd>
                  </div>
                )}
                {pendingDetail.jumlahTagihan != null && (
                  <div className="flex gap-2">
                    <dt className="w-28 shrink-0 text-muted-foreground">Total Tagihan</dt>
                    <dd className="font-medium tabular-nums">{rupiah(pendingDetail.jumlahTagihan)}</dd>
                  </div>
                )}
                {pendingDetail.statusTagihan && (
                  <div className="flex gap-2">
                    <dt className="w-28 shrink-0 text-muted-foreground">Status Tagihan</dt>
                    <dd>{pendingDetail.statusTagihan}</dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">Tgl. Daftar</dt>
                  <dd>{fmtDateTime(pendingDetail.tanggalDaftar)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-28 shrink-0 text-muted-foreground">Status Akun</dt>
                  <dd>
                    <Badge variant="outline" className="text-[10px]">{pendingDetail.status || '—'}</Badge>
                  </dd>
                </div>
                {pendingDetail.catatan && (
                  <div className="flex gap-2">
                    <dt className="w-28 shrink-0 text-muted-foreground">Catatan</dt>
                    <dd className="min-w-0 italic break-words">{pendingDetail.catatan}</dd>
                  </div>
                )}
              </dl>

              {/* Tombol WhatsApp — ajak lanjut pembayaran (wa.me, pesan terisi otomatis) */}
              <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">
                  Ajak akun ini melanjutkan pembayaran lewat WhatsApp:
                </p>
                {waDigits(pendingDetail.nomorHP) ? (
                  <>
                    <a
                      href={`https://wa.me/${waDigits(pendingDetail.nomorHP)}?text=${encodeURIComponent(waMessage(pendingDetail))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="riwayat-penjualan-pending-wa"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      Kirim ke WhatsApp
                    </a>
                    <p className="text-xs text-muted-foreground">
                      Pesan ajakan otomatis terisi — nomor tujuan {pendingDetail.nomorHP} ({waDigits(pendingDetail.nomorHP)}), bisa diedit sebelum dikirim.
                    </p>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled
                      title="No. HP akun ini belum diisi"
                      data-testid="riwayat-penjualan-pending-wa-off"
                      className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-muted px-4 py-2.5 text-sm font-semibold text-muted-foreground"
                    >
                      <MessageCircle className="size-4" aria-hidden="true" />
                      Kirim ke WhatsApp
                    </button>
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      No. HP akun ini belum diisi sehingga tombol WhatsApp nonaktif — hubungi lewat email atau lengkapi no. HP di menu Laporan Akun.
                    </p>
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
