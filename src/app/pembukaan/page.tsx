'use client'

/**
 * BERANDA (/pembukaan)
 * Port 1:1 dari dashboard-view.tsx (workspace archive "invk") yang diupload user,
 * diadaptasi ke infrastruktur app ini:
 *  - data dari GET /api/beranda via authFetch
 *  - navigasi pakai router.push (Next.js App Router)
 *  - role superadmin/admin/manager = finance; user/demo = terbatas
 *  - strip operasional: Laba Kotor / Purchase Order (finance) / Biaya Operasional / Jatuh Tempo
 */

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ReceiptText,
  Wallet,
  TrendingUp,
  Plus,
  ChevronRight,
  Users,
  Package,
  ClipboardList,
  AlarmClock,
  RefreshCw,
  CheckCircle2,
  Inbox,
  HandCoins,
  Coins,
  Building2,
  Sparkles,
  AlertTriangle,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { DashboardLayout } from '@/components/dashboard-layout'
import { smartGet } from '@/lib/smart-fetch'
import { authFetch } from '@/lib/auth-fetch'
import { formatRupiah } from '@/lib/format'
import { hasProfitAccess } from '@/lib/permissions'
import { startNavigation } from '@/components/navigation-progress'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ChartContainer, type ChartConfig } from '@/components/ui/chart'

// ===== Types (sesuai respons GET /api/beranda) =====
interface BerandaInvoiceItem {
  id: string
  number: string
  date: string
  customerName: string
  total: number
  type: 'REGULER' | 'DP'
  status: 'LUNAS' | 'BELUM'
  dueDate: string
  data: Record<string, unknown> | null
}

interface BerandaDueSoonItem {
  id: string
  number: string
  customerName: string
  sisa: number
  dueDate: string
  overdue: boolean
  overdueDays: number
  data: Record<string, unknown> | null
}

interface BerandaData {
  user: { name: string; role: string }
  cards: {
    revenue: number
    invoiceCount: number
    paidThisMonth: number
    unpaidTotal: number
    unpaidCount: number
    margin: number
    expenseThisMonth: number
    dueSoonCount: number
  }
  status: { lunas: number; belum: number; jatuhTempo: number }
  monthly: { label: string; value: number }[]
  daily: { label: string; value: number }[]
  topCustomers: { name: string; count: number; total: number }[]
  topItems: { name: string; qty: number; unit: string; total: number }[]
  ops: { sjCount: number; poCount: number }
  recent: BerandaInvoiceItem[]
  dueSoon: BerandaDueSoonItem[]
  /** Daftar piutang: SEMUA invoice belum lunas (sisa pembayaran / DP) */
  piutang?: BerandaPiutangItem[]
  /** Ringkasan grup perusahaan (owner & anggota grup) — null bila tanpa grup */
  grupRingkas?: {
    id: string
    kode: string
    nama: string
    peran: string
    paket: string
    kuotaAkun: number
    terpakai: number
    sisa: number
    langgananStatus: string
    endDate: string | null
    /** PERMINTAAN OWNER (Task 78): daftar anggota aktif — tampil langsung di beranda */
    anggota?: { namaLengkap: string; username: string | null; peran: string }[]
  } | null
  /** Indikator langganan akun sendiri (Task 103): batas masa aktif akun
   *  (Pengguna.validUntil / CalonPembeli.expiredDate = batas login) */
  langgananSaya?: {
    status: 'aktif' | 'akan_berakhir' | 'kedaluwarsa' | 'tanpa_batas'
    accountValidUntil: string | null
    daysLeft: number | null
    planName: string | null
    /** Status langganan mentah (Task 107): belum_aktif = menunggu verifikasi pembayaran */
    subscriptionStatus?: string | null
  } | null
}

/** Item daftar piutang (sisa pembayaran yang belum dibayar) — sesuai respons API */
interface BerandaPiutangItem {
  id: string
  number: string
  customerName: string
  date: string
  sisa: number
  dueDate: string
  overdue: boolean
  overdueDays: number
  data: Record<string, unknown> | null
}

const ROLE_LABEL: Record<string, string> = {
  superadmin: 'Super Admin',
  admin: 'Admin',
  manager: 'Manajer',
  owner: 'Owner',
  user: 'User',
  demo: 'Demo',
}

// Nama peran grup perusahaan (Owner / Admin Toko / Kasir / Staf) — dipakai
// badge beranda menggantikan label generik "User" agar identitas peran
// terlihat jelas. Label konsisten dgn halaman Grup (Task 76: Admin → Admin Toko).
const GRUP_PERAN_LABEL: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin Toko',
  kasir: 'Kasir',
  staf: 'Staf',
}

/**
 * Motivasi usaha harian — berganti OTOMATIS setiap hari (indeks = hari ke-n
 * dalam tahun, deterministik: semua pengguna melihat kutipan yang sama pada
 * hari yang sama, dan berbeda setiap hari).
 */
const MOTIVASI_HARIAN: { teks: string; sumber: string }[] = [
  { teks: 'Usaha besar dimulai dari pekerjaan kecil yang dikerjakan konsisten setiap hari.', sumber: 'Semangat hari ini' },
  { teks: 'Pelanggan yang puas adalah iklan termahal yang tidak perlu Anda bayar.', sumber: 'Pelayanan prima' },
  { teks: 'Kualitas cetakan hari ini adalah reputasi toko Anda esok hari.', sumber: 'Jaga kualitas' },
  { teks: 'Catat setiap rupiah — usaha yang terukur tumbuh lebih cepat.', sumber: 'Kelola keuangan' },
  { teks: 'Tidak ada usaha yang gagal, yang ada hanya usaha yang berhenti mencoba.', sumber: 'Pantang menyerah' },
  { teks: 'Pesanan kecil dikerjakan sungguh-sungguh akan membawa pesanan besar.', sumber: 'Setia pada yang kecil' },
  { teks: 'Waktu produksi yang tepat adalah janji yang ditepati — itu modal kepercayaan.', sumber: 'Tepat waktu' },
  { teks: 'Bersainglah dengan kualitas, bukan hanya harga. Kualitas membuat pelanggan kembali.', sumber: 'Nilai lebih' },
  { teks: 'Tim yang hebat menghasilkan cetakan yang hebat. Rawat tim Anda.', sumber: 'Kerja sama' },
  { teks: 'Hari yang sulit di usaha adalah pelatihan terbaik untuk pemilik usaha.', sumber: 'Terus belajar' },
  { teks: 'Kejujuran dalam harga dan waktu adalah alasan pelanggan pulang lagi.', sumber: 'Amanah' },
  { teks: 'Setiap order yang masuk adalah amanah — selesaikan sebaik mungkin.', sumber: 'Amanah' },
  { teks: 'Keuntungan lahir dari kebiasaan baik: hemat, rapi, dan tepat waktu.', sumber: 'Kebiasaan baik' },
  { teks: 'Mesin bisa dibeli, tapi kepercayaan pelanggan harus dibangun bertahun-tahun.', sumber: 'Bangun kepercayaan' },
  { teks: 'Pemilik usaha sukses bukan yang tak pernah rugi, tapi yang pandai belajar dari kerugian.', sumber: 'Belajar dari rugi' },
  { teks: 'Cek stok bahan hari ini, agar besok produksi tidak berhenti.', sumber: 'Siapkan stok' },
  { teks: 'Sukses adalah jumlah dari usaha kecil yang diulang setiap hari.', sumber: 'Konsisten' },
  { teks: 'Pelanggan tidak peduli seberapa besar toko Anda, mereka peduli seberapa besar perhatian Anda.', sumber: 'Perhatian penuh' },
  { teks: 'Rapikan meja kerja, rapikan pembukuan — ketertusan kecil membawa hasil besar.', sumber: 'Teratur' },
  { teks: 'Jangan tunggu sempurna untuk memulai, mulailah agar menjadi sempurna.', sumber: 'Mulai sekarang' },
  { teks: 'Inovasi kecil di produk Anda hari ini membedakan Anda dari pesaing besok.', sumber: 'Berinovasi' },
  { teks: 'Sapa pelanggan dengan nama mereka — itu jasa gratis yang nilainya mahal.', sumber: 'Sahabat pelanggan' },
  { teks: 'Usaha yang jujur mungkin naik lambat, tapi tidak akan pernah jatuh cepat.', sumber: 'Jujur & tabah' },
  { teks: 'Target hari ini lebih berharga daripada alasan untuk menundanya.', sumber: 'Fokus target' },
  { teks: 'Karyawan yang dihargai akan menjaga mesin dan pelanggan seperti miliknya.', sumber: 'Hargai tim' },
  { teks: 'Rekening yang sehat dimulai dari kebiasaan memisahkan uang usaha dan pribadi.', sumber: 'Pisah kas' },
  { teks: 'Setiap cetakan yang keluar adalah nama Anda yang ikut tercetak.', sumber: 'Bangun nama baik' },
  { teks: 'Tertawa dengan pelanggan hari ini, mudah-mudahan dibesarkan besok.', sumber: 'Ramah' },
  { teks: 'Kecepatan melayani adalah senjata usaha cetak yang sering dilupakan.', sumber: 'Cepat tanggap' },
  { teks: 'Niat baik + kerja keras + doa = rezeki yang tidak akan tertukar.', sumber: 'Rezeki halal' },
  { teks: 'Hari terbaik untuk memperbaiki usaha Anda adalah hari ini.', sumber: 'Memperbaiki diri' },
  { teks: 'Buku kas yang rapi membuat tidur pemilik usaha lebih nyenyak.', sumber: 'Pembukuan rapi' },
]

function motivasiHariIni(): { teks: string; sumber: string } {
  const now = new Date()
  const awalTahun = new Date(now.getFullYear(), 0, 1)
  const hariKe = Math.floor((now.getTime() - awalTahun.getTime()) / 86400000)
  return MOTIVASI_HARIAN[hariKe % MOTIVASI_HARIAN.length]
}

const TYPE_LABEL: Record<'REGULER' | 'DP', string> = {
  REGULER: 'Reguler',
  DP: 'DP',
}

function formatTanggalID(iso: string): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Tanggal hari ini pada pukul 00:00 (untuk deteksi jatuh tempo). */
function startOfToday(): number {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()
}

/** Format ringkas utk sumbu grafik: 850rb / 1,2jt / 2M */
function compactIDR(v: number): string {
  const trim = (n: number) => {
    const s = n.toFixed(1)
    return s.endsWith('.0') ? s.slice(0, -2) : s
  }
  if (v >= 1_000_000_000) return `${trim(v / 1_000_000_000)}M`
  if (v >= 1_000_000) return `${trim(v / 1_000_000)}jt`
  if (v >= 1_000) return `${Math.round(v / 1_000)}rb`
  return `${Math.round(v)}`
}

/** Tooltip kustom grafik batang */
function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean
  payload?: Array<{ value?: number | string }>
  label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 shadow-md dark:border-zinc-700 dark:bg-zinc-800">
      <p className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">{label}</p>
      <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100">{formatRupiah(Number(payload[0]?.value ?? 0))}</p>
    </div>
  )
}

const salesChartConfig = {
  penjualan: { label: 'Penjualan', color: '#059669' },
} satisfies ChartConfig

const statusChartConfig = {
  lunas: { label: 'Lunas', color: '#059669' },
  belum: { label: 'Belum Bayar', color: '#d97706' },
  jatuhTempo: { label: 'Jatuh Tempo', color: '#dc2626' },
} satisfies ChartConfig

/**
 * Badge status invoice. Warna (spesifikasi user):
 * Lunas → hijau, Belum Lunas → oranye, Jatuh Tempo → merah.
 * `dueDate` opsional: BELUM + jatuh tempo terlewat → tampil "Jatuh Tempo" (merah).
 */
function StatusBadge({ status, dueDate }: { status: 'LUNAS' | 'BELUM'; dueDate?: string | null }) {
  if (status === 'BELUM' && dueDate && new Date(`${dueDate}T00:00:00`).getTime() < startOfToday()) {
    return (
      <Badge
        variant="outline"
        className="bg-red-50 text-red-700 border-red-200 text-[11px] shrink-0 dark:bg-red-950 dark:text-red-300 dark:border-red-900"
      >
        Jatuh Tempo
      </Badge>
    )
  }
  const map = {
    BELUM: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-900',
    LUNAS: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900',
  } as const
  return (
    <Badge variant="outline" className={`${map[status]} text-[11px] shrink-0`}>
      {status === 'LUNAS' ? 'Lunas' : 'Belum Lunas'}
    </Badge>
  )
}

/** Badge tipe invoice: Reguler = stone, DP = biru */
function TypeBadge({ type }: { type: 'REGULER' | 'DP' }) {
  const map = {
    REGULER: 'bg-stone-50 text-stone-600 border-stone-300 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-700',
    DP: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-900',
  } as const
  return (
    <Badge variant="outline" className={`${map[type]} text-[11px] shrink-0`}>
      {TYPE_LABEL[type]}
    </Badge>
  )
}

export default function PembukaanPage() {
  const router = useRouter()
  const [data, setData] = useState<BerandaData | null>(null)
  const [loading, setLoading] = useState(true)
  // Waktu data diperbarui (dari cache lokal atau server) — label transparansi
  // supaya pengguna tahu bila yang tampil adalah salinan tersimpan.
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [chartMode, setChartMode] = useState<'monthly' | 'daily'>('monthly')
  // Izin grup: anggota tanpa centangan "Profit (Laba Invoice)" tidak melihat Laba Kotor
  const [bisaLihatProfit, setBisaLihatProfit] = useState(true)
  useEffect(() => { setBisaLihatProfit(hasProfitAccess()) }, [])

  // ===== Popup "Selamat! Akun Anda telah aktif" (Task 100) =====
  // Payload di-set halaman login ke sessionStorage saat server melaporkan
  // langganan aktif yang belum pernah disambut (UserSetting 'welcome_aktif_shown'
  // belum ada). Popup tampil SEKALI; menutupnya menandai flag via
  // POST /api/subscription/welcome — login berikutnya tidak memunculkan lagi.
  const [welcomeAktif, setWelcomeAktif] = useState<{ planName: string; endDate: string | null } | null>(null)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('dsWelcomeAktif')
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && typeof (parsed as { planName?: unknown }).planName === 'string') {
        const p = parsed as { planName: string; endDate?: unknown }
        setWelcomeAktif({ planName: p.planName, endDate: typeof p.endDate === 'string' ? p.endDate : null })
      } else {
        sessionStorage.removeItem('dsWelcomeAktif')
      }
    } catch {
      try { sessionStorage.removeItem('dsWelcomeAktif') } catch {}
    }
  }, [])

  const dismissWelcomeAktif = useCallback(() => {
    setWelcomeAktif(null)
    try { sessionStorage.removeItem('dsWelcomeAktif') } catch {}
    // Tandai "sudah ditampilkan" di server — fire and forget, kegagalan hanya
    // membuat popup tampil lagi di login berikutnya (aman).
    fetch('/api/subscription/welcome', { method: 'POST' }).catch(() => {})
  }, [])

  /**
   * Muat data beranda lewat SMART CACHE: tampil instan dari data lokal bila
   * masih segar (hemat request), refresh diam-diam bila basi, dan tetap
   * tersedia saat offline (salinan IndexedDB). Tombol muat-ulang = force
   * (pasti ke server).
   */
  const load = useCallback((force = false) => {
    setLoading(true)
    smartGet('/api/beranda', { force })
      .then(async (r) => {
        if (!r.ok) throw new Error('Gagal memuat data')
        const json = await r.json()
        setData(json)
        const cacheSource = r.headers.get('x-cache')
        const cacheAge = Number(r.headers.get('x-cache-age') || 0)
        setUpdatedAt(cacheSource === 'hit' || cacheSource === 'stale-idb' ? Date.now() - cacheAge : Date.now())
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Terjadi kesalahan'))
      .finally(() => setLoading(false))
  }, [])

  const refresh = useCallback(() => {
    load(true)
  }, [load])

  useEffect(() => {
    load()
  }, [load])

  // ===== Status langganan SEGAR (Task 103) =====
  // Payload /api/beranda bisa berasal dari smart cache (bisa basi beberapa
  // menit). Status masa aktif akun HARUS segar: begitu admin memperpanjang /
  // owner mengubah tanggal expired, banner merah/amber di beranda harus
  // berubah begitu halaman dibuka atau tab kembali aktif. /api/subscription/my
  // = force-dynamic (tidak pernah di-cache) — pola sama dgn banner
  // SubscriptionPendingBanner.
  const [langgananFresh, setLanggananFresh] = useState<BerandaData['langgananSaya']>(null)
  const loadLanggananFresh = useCallback(() => {
    authFetch('/api/subscription/my')
      .then(async (r) => {
        if (!r.ok) {
          setLanggananFresh(null)
          return
        }
        const j: unknown = await r.json()
        const lg = (j as { langgananSaya?: BerandaData['langgananSaya'] })?.langgananSaya ?? null
        setLanggananFresh(lg)
      })
      .catch(() => {
        /* jaringan gagal — biarkan nilai sebelumnya (dari payload beranda) */
      })
  }, [])
  useEffect(() => {
    loadLanggananFresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadLanggananFresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [loadLanggananFresh])

  const navigate = useCallback(
    (path: string) => {
      startNavigation()
      router.push(path)
    },
    [router]
  )

  const s = data
  const hour = new Date().getHours()
  const greeting = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam'
  const todayLabel = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  // Kasir/demo tidak melihat data finansial (laba, biaya, PO)
  const role = s?.user?.role ?? ''
  const canSeeFinance = role !== 'user' && role !== 'demo'

  // ===== Indikator langganan (Task 103) =====
  // PERMINTAAN OWNER: tanda yang JELAS di beranda saat langganan berakhir /
  // hampir berakhir — banner merah (kedaluwarsa) atau amber (≤ 7 hari).
  // Sumber tanggal = batas login akun (validUntil/expiredDate), sama dgn Panel Admin.
  const langganan = langgananFresh ?? s?.langgananSaya ?? null
  const langgananExpired = langganan?.status === 'kedaluwarsa'
  const langgananSoon = langganan?.status === 'akan_berakhir'
  const langgananTgl = langganan?.accountValidUntil ? formatTanggalID(langganan.accountValidUntil) : '-'
  const langgananDaysText =
    langganan?.daysLeft != null && langganan.daysLeft > 0
      ? `dalam ${langganan.daysLeft} hari lagi`
      : 'hari ini'

  // ===== Kotak Paket Dipilih (Task 107) =====
  // PERMINTAAN OWNER: nama paket yang dipilih tampil di beranda sebagai kotak
  // tombol (klik → Langganan Saya). Selagi pembayaran MENUNGGU VERIFIKASI
  // (pendaftar baru, langganan belum_aktif) kotak tetap tampil dgn nama paket
  // dari tagihan terbuka + badge amber; setelah approval → badge Aktif.
  const paketMenungguVerifikasi = langganan?.subscriptionStatus === 'belum_aktif'

  // Data donut status (hapus slice bernilai 0)
  const statusTotal = s ? s.status.lunas + s.status.belum + s.status.jatuhTempo : 0
  const statusData = s
    ? [
        { name: 'Lunas', value: s.status.lunas, fill: '#059669' },
        { name: 'Belum Bayar', value: s.status.belum, fill: '#d97706' },
        { name: 'Jatuh Tempo', value: s.status.jatuhTempo, fill: '#dc2626' },
      ].filter((d) => d.value > 0)
    : []
  const chartData = s ? (chartMode === 'monthly' ? s.monthly : s.daily) : []
  const chartTotal = chartData.reduce((a, b) => a + b.value, 0)

  const maxCust = s?.topCustomers[0]?.total ?? 0
  const maxItem = s?.topItems[0]?.total ?? 0

  // Motivasi usaha harian — deterministik per tanggal (berubah tiap hari)
  const motivasi = motivasiHariIni()

  return (
    <DashboardLayout title="Beranda">
      <div className="space-y-5 md:space-y-6">
        {/* ===== Banner Langganan Berakhir / Akan Berakhir (Task 103) ===== */}
        {/* PERMINTAAN OWNER: tanda yang jelas expired langganan di beranda —
            tampil PALING ATAS, penuh, tidak bisa diabaikan. Merah = sudah
            berakhir, amber = berakhir ≤ 7 hari. Sesi masih hidup (10 tahun)
            sehingga akun expired yang belum logout tetap melihat banner ini. */}
        {(langgananExpired || langgananSoon) && (
          <div
            role="alert"
            data-testid="banner-langganan"
            className={`flex flex-col gap-3 rounded-xl border-2 p-4 sm:flex-row sm:items-center sm:gap-4 ${
              langgananExpired
                ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
                : 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              {langgananExpired ? (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
              ) : (
                <AlarmClock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p
                  className={`text-sm font-bold ${
                    langgananExpired ? 'text-red-700 dark:text-red-300' : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {langgananExpired ? 'Langganan Telah Berakhir' : 'Langganan Akan Berakhir'}
                  {langganan?.planName ? ` — Paket ${langganan.planName}` : ''}
                </p>
                <p
                  className={`mt-0.5 text-xs sm:text-[13px] ${
                    langgananExpired ? 'text-red-700/90 dark:text-red-300/90' : 'text-amber-800/90 dark:text-amber-300/90'
                  }`}
                >
                  {langgananExpired ? (
                    <>
                      Masa aktif akun Anda berakhir pada{' '}
                      <span className="font-semibold">{langgananTgl}</span>. Perpanjang sekarang agar aplikasi tetap
                      dapat digunakan tanpa gangguan.
                    </>
                  ) : (
                    <>
                      Masa aktif akun Anda berakhir {langgananDaysText} —{' '}
                      <span className="font-semibold">{langgananTgl}</span>. Perpanjang sekarang agar tidak terputus.
                    </>
                  )}
                </p>
              </div>
            </div>
            <Button
              onClick={() => navigate('/langganan-saya')}
              className={`min-h-[44px] shrink-0 font-semibold text-white ${
                langgananExpired ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              Perpanjang Sekarang
            </Button>
          </div>
        )}

        {/* ===== Kotak Paket Dipilih (Task 107) ===== */}
        {/* PERMINTAAN OWNER: nama paket yang dipilih tampil di beranda seperti
            kotak tombol — klik menuju halaman Langganan Saya. Amber = pembayaran
            menunggu verifikasi admin (pendaftar baru), emerald = aktif,
            merah = kedaluwarsa (banner besar di atas sudah menjelaskan detail). */}
        {langganan?.planName && (
          <button
            type="button"
            onClick={() => navigate('/langganan-saya')}
            data-testid="kotak-paket"
            aria-label={`Paket ${langganan.planName} — buka Langganan Saya`}
            className={`flex w-full items-center gap-3 rounded-xl border-2 p-4 text-left transition-colors ${
              paketMenungguVerifikasi
                ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:hover:bg-amber-950/60'
                : langgananExpired
                  ? 'border-red-300 bg-red-50 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:hover:bg-red-950/60'
                  : langgananSoon
                    ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:hover:bg-amber-950/60'
                    : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60'
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                paketMenungguVerifikasi
                  ? 'bg-amber-100 dark:bg-amber-900/40'
                  : langgananExpired
                    ? 'bg-red-100 dark:bg-red-900/40'
                    : langgananSoon
                      ? 'bg-amber-100 dark:bg-amber-900/40'
                      : 'bg-emerald-100 dark:bg-emerald-900/40'
              }`}
              aria-hidden="true"
            >
              <Package
                className={`h-5 w-5 ${
                  paketMenungguVerifikasi
                    ? 'text-amber-600 dark:text-amber-400'
                    : langgananExpired
                      ? 'text-red-600 dark:text-red-400'
                      : langgananSoon
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                  Paket {langganan.planName}
                </span>
                {paketMenungguVerifikasi ? (
                  <Badge className="bg-amber-500 text-white hover:bg-amber-500 text-[10px] px-2 py-0">
                    Menunggu Verifikasi
                  </Badge>
                ) : langgananExpired ? (
                  <Badge className="bg-red-600 text-white hover:bg-red-600 text-[10px] px-2 py-0">Kedaluwarsa</Badge>
                ) : langgananSoon ? (
                  <Badge className="bg-amber-500 text-white hover:bg-amber-500 text-[10px] px-2 py-0">
                    Berakhir {langgananDaysText}
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 text-[10px] px-2 py-0">
                    {langganan?.accountValidUntil ? `Aktif s/d ${langgananTgl}` : 'Aktif'}
                  </Badge>
                )}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {paketMenungguVerifikasi
                  ? 'Pembayaran sedang diperiksa admin — langganan aktif otomatis setelah disetujui.'
                  : 'Ketuk untuk melihat detail langganan Anda.'}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        )}

        {/* ===== Header ===== */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-100">
                {s?.user?.name ? (
                  // Sapaan + nama akun tampil BERSAMAAN sebagai satu teks —
                  // selagi data dimuat hanya ada skeleton (tanpa teks apa pun),
                  // sehingga tidak ada tulisan yang muncul lebih dulu
                  // (permintaan owner: "selamat malam, administrator" muncul bersamaan).
                  `${greeting}, ${s.user.name.split(' ')[0]}`
                ) : loading ? (
                  <span
                    aria-hidden="true"
                    className="inline-block h-6 w-52 animate-pulse rounded-md bg-stone-200 align-middle md:h-7 md:w-72 dark:bg-zinc-800"
                  />
                ) : (
                  greeting
                )}
                {' 👋'}
              </h1>
              {s?.user?.role && (
                <Badge
                  variant="outline"
                  className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-900"
                >
                  {/* Nama role: peran grup perusahaan (Owner/Admin/Staf) bila anggota
                      grup, selain itu label role akun (Super Admin/Admin/Manajer/…) */}
                  {(s.grupRingkas && GRUP_PERAN_LABEL[s.grupRingkas.peran]) || ROLE_LABEL[s.user.role] || s.user.role}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              {todayLabel}
              {updatedAt ? (
                <span className="ml-2 text-[11px] text-muted-foreground/70">
                  · Diperbarui{' '}
                  {new Date(updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')}
                </span>
              ) : null}
            </p>
            {/* Motivasi usaha harian — berganti otomatis setiap hari */}
            <div
              className="mt-2 inline-flex max-w-full items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 dark:border-amber-900 dark:bg-amber-950/30"
              data-testid="motivasi-harian"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
              <p className="min-w-0 text-[11px] font-medium text-amber-800 sm:text-xs dark:text-amber-300">
                {motivasi.teks}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              size="icon"
              aria-label="Muat ulang data"
              onClick={refresh}
              disabled={loading}
              className="h-[44px] w-[44px] shrink-0 bg-white dark:bg-zinc-900"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
            <Button
              onClick={() => navigate('/invoice?buat=1')}
              className="bg-emerald-600 hover:bg-emerald-700 min-h-[44px] flex-1 min-w-0 sm:w-auto"
            >
              <Plus className="h-4 w-4" /> Buat Invoice
            </Button>
          </div>
        </div>

        {/* ===== Kartu ringkasan keuangan ===== */}
        <div className={`grid grid-cols-2 gap-3 md:gap-4 ${bisaLihatProfit ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          {/* Penjualan bulan ini */}
          <Card className="p-0 gap-0 dark:border-zinc-800">
            <CardContent className="p-4 md:p-5">
              {loading ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <ReceiptText className="h-4 w-4 text-emerald-600" />
                    <p className="text-xs font-medium">Penjualan Bulan Ini</p>
                  </div>
                  <p className="text-base md:text-2xl font-bold mt-2 text-stone-900 dark:text-zinc-100">
                    {formatRupiah(s?.cards.revenue ?? 0)}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">{s?.cards.invoiceCount ?? 0} invoice aktif &amp; lunas</p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Pembayaran masuk (cash basis) */}
          <Card className="p-0 gap-0 dark:border-zinc-800">
            <CardContent className="p-4 md:p-5">
              {loading ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Wallet className="h-4 w-4 text-emerald-600" />
                    <p className="text-xs font-medium">Pembayaran Masuk</p>
                  </div>
                  <p className="text-base md:text-2xl font-bold mt-2 text-stone-900 dark:text-zinc-100">
                    {formatRupiah(s?.cards.paidThisMonth ?? 0)}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">DP + pelunasan + reguler lunas</p>
                </>
              )}
            </CardContent>
          </Card>

          {/* Piutang dagang (invoice pelunasan = piutang dagang) */}
          <button className="text-left" onClick={() => navigate('/piutang-dagang')} aria-label="Buka Piutang Dagang">
            <Card className="p-0 gap-0 h-full transition-colors hover:border-amber-300 dark:border-zinc-800 dark:hover:border-amber-900">
              <CardContent className="p-4 md:p-5">
                {loading ? (
                  <Skeleton className="h-16 w-full" />
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Coins className="h-4 w-4 text-amber-600" />
                      <p className="text-xs font-medium">Piutang Dagang</p>
                    </div>
                    <p className="text-base md:text-2xl font-bold mt-2 text-amber-700 dark:text-amber-400">
                      {formatRupiah(s?.cards.unpaidTotal ?? 0)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">{s?.cards.unpaidCount ?? 0} invoice belum lunas</p>
                  </>
                )}
              </CardContent>
            </Card>
          </button>

          {/* Laba kotor — disembunyikan utk anggota grup tanpa izin 'profit' */}
          {bisaLihatProfit && (
          <button className="text-left" onClick={() => navigate('/laporan/rugi-laba')} aria-label="Buka Laporan Laba Rugi">
            <Card className="p-0 gap-0 h-full transition-colors hover:border-emerald-300 dark:border-zinc-800 dark:hover:border-emerald-800">
              <CardContent className="p-4 md:p-5">
                {loading ? (
                  <Skeleton className="h-16 w-full" />
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <TrendingUp className="h-4 w-4 text-emerald-600" />
                      <p className="text-xs font-medium">Laba Kotor</p>
                    </div>
                    <p className="text-base md:text-2xl font-bold mt-2 text-stone-900 dark:text-zinc-100">
                      {formatRupiah(s?.cards.margin ?? 0)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">Biaya ops: {formatRupiah(s?.cards.expenseThisMonth ?? 0)}</p>
                  </>
                )}
              </CardContent>
            </Card>
          </button>
          )}
        </div>

        {/* ===== Grup Perusahaan (owner & anggota grup) =====
            Dashboard grup ringkas: nama, kode, paket, kuota akun,
            status langganan, dan tombol ke manajemen grup. */}
        {s?.grupRingkas && (
          <Card className="p-0 gap-0 dark:border-zinc-800" data-testid="kotak-grup-beranda">
            <CardContent className="p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/40">
                    <Building2 className="h-5 w-5 text-emerald-600" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-stone-900 dark:text-zinc-100">{s.grupRingkas.nama}</p>
                      <Badge variant="outline" className="text-[10px]">{s.grupRingkas.kode}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      Grup Perusahaan · {s.grupRingkas.paket} · Akun {s.grupRingkas.terpakai}/{s.grupRingkas.kuotaAkun}
                      {s.grupRingkas.sisa > 0 ? ` (sisa ${s.grupRingkas.sisa})` : ' (penuh)'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <Badge
                      className={
                        s.grupRingkas.langgananStatus === 'aktif'
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : s.grupRingkas.langgananStatus === 'akan_berakhir'
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/40 dark:text-amber-300'
                            : 'bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-900/40 dark:text-red-300'
                      }
                    >
                      {s.grupRingkas.langgananStatus === 'aktif'
                        ? 'Langganan Aktif'
                        : s.grupRingkas.langgananStatus === 'akan_berakhir'
                          ? 'Akan Berakhir'
                          : s.grupRingkas.langgananStatus === 'kedaluwarsa'
                            ? 'Kedaluwarsa'
                            : s.grupRingkas.langgananStatus}
                    </Badge>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {s.grupRingkas.endDate ? `s/d ${formatTanggalID(s.grupRingkas.endDate)}` : '-'}
                    </p>
                  </div>
                  {/* PERMINTAAN OWNER (Task 78): anggota grup TANPA tombol "Lihat Grup" —
                      daftar anggota ditampilkan langsung di bawah. Owner tetap
                      mendapat tombol "Kelola Grup". */}
                  {s.grupRingkas.peran === 'owner' && (
                    <Button
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={() => navigate('/grup')}
                      data-testid="tombol-kelola-grup"
                    >
                      <Building2 className="mr-1.5 h-4 w-4" /> Kelola Grup
                    </Button>
                  )}
                </div>
              </div>

              {/* PERMINTAAN OWNER (Task 78): anggota grup melihat daftar anggota
                  langsung di beranda (tanpa tombol "Lihat Grup"). */}
              {s.grupRingkas.peran !== 'owner' &&
                Array.isArray(s.grupRingkas.anggota) &&
                s.grupRingkas.anggota.length > 0 && (
                  <div className="mt-4 border-t pt-3">
                    <p className="mb-2 text-xs font-semibold text-muted-foreground">
                      Anggota Grup ({s.grupRingkas.anggota.length})
                    </p>
                    <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                      {s.grupRingkas.anggota.map((a, i) => (
                        <div key={`${a.username ?? a.namaLengkap}-${i}`} className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                            {(a.namaLengkap || '?')
                              .split(' ')
                              .filter(Boolean)
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join('')
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-stone-900 dark:text-zinc-100">{a.namaLengkap}</p>
                            {a.username && (
                              <p className="truncate text-[11px] text-muted-foreground">@{a.username}</p>
                            )}
                          </div>
                          <Badge variant="outline" className="shrink-0 text-[10px]">
                            {GRUP_PERAN_LABEL[a.peran] || a.peran}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </CardContent>
          </Card>
        )}

        {/* ===== Grafik + Status ===== */}
        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3 p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <div className="flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Grafik Penjualan</CardTitle>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Total: <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatRupiah(chartTotal)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800">
                  {(['monthly', 'daily'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setChartMode(m)}
                      aria-pressed={chartMode === m}
                      className={`px-2.5 h-7 rounded-md text-[11px] font-medium transition-colors ${
                        chartMode === m
                          ? 'bg-white shadow-sm text-stone-900 dark:bg-zinc-900 dark:text-zinc-100'
                          : 'text-stone-500 hover:text-stone-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      {m === 'monthly' ? '6 Bulan' : '14 Hari'}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-2 md:px-4 pb-4">
              {loading ? (
                <Skeleton className="h-[240px] w-full mx-2" />
              ) : (
                <ChartContainer config={salesChartConfig} className="aspect-auto h-[240px] w-full">
                  <BarChart data={chartData} margin={{ left: 4, right: 8, top: 8 }}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#e7e5e4" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      fontSize={11}
                      stroke="#78716c"
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      width={44}
                      tickLine={false}
                      axisLine={false}
                      fontSize={10}
                      stroke="#78716c"
                      tickFormatter={(v: number) => compactIDR(v)}
                    />
                    <RTooltip cursor={{ fill: 'rgba(5, 150, 105, 0.07)' }} content={<ChartTip />} />
                    <Bar dataKey="value" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ChartContainer>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <CardTitle className="text-sm">Status Invoice Bulan Ini</CardTitle>
            </CardHeader>
            <CardContent className="px-4 md:px-5 pb-5">
              {loading ? (
                <Skeleton className="h-[200px] w-full" />
              ) : statusTotal === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center">
                  <Inbox className="h-10 w-10 text-stone-300 mx-auto mb-2 dark:text-zinc-700" />
                  <p className="text-sm text-muted-foreground">Belum ada invoice bulan ini.</p>
                </div>
              ) : (
                <>
                  <div className="relative mx-auto h-[180px] w-full max-w-[240px]">
                    <ChartContainer config={statusChartConfig} className="h-[180px] w-full">
                      <PieChart>
                        <RTooltip content={<ChartTip />} />
                        <Pie
                          data={statusData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius="62%"
                          outerRadius="88%"
                          paddingAngle={2}
                          strokeWidth={0}
                        >
                          {statusData.map((d) => (
                            <Cell key={d.name} fill={d.fill} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ChartContainer>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <p className="text-2xl font-bold leading-none text-stone-900 dark:text-zinc-100">{statusTotal}</p>
                      <p className="text-[11px] text-muted-foreground mt-1">invoice</p>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-2">
                    {statusData.map((d) => (
                      <li key={d.name} className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: d.fill }} />
                        <span className="flex-1 text-stone-600 dark:text-zinc-300">{d.name}</span>
                        <span className="font-semibold text-stone-900 dark:text-zinc-100">{d.value}</span>
                        <span className="text-[11px] text-muted-foreground w-9 text-right">
                          {Math.round((d.value / statusTotal) * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ===== Peringkat: Top pelanggan & produk terlaris ===== */}
        <div className="grid grid-cols-1 gap-4 md:gap-6 md:grid-cols-2">
          <Card className="p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <CardTitle className="text-sm">Pelanggan Teratas Bulan Ini</CardTitle>
            </CardHeader>
            <CardContent className="px-4 md:px-5 pb-5">
              {loading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : !s?.topCustomers.length ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Belum ada penjualan bulan ini.</p>
              ) : (
                <ul className="space-y-3.5">
                  {s.topCustomers.map((c, i) => (
                    <li key={c.name}>
                      <button onClick={() => navigate('/master-customer')} className="w-full text-left group" aria-label={`Buka Master Customer: ${c.name}`}>
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              i === 0 ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                          >
                            {i + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate group-hover:text-emerald-700 transition-colors text-stone-900 dark:text-zinc-100">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-muted-foreground">{c.count} invoice</p>
                          </div>
                          <p className="text-sm font-semibold shrink-0 text-stone-900 dark:text-zinc-100">{formatRupiah(c.total)}</p>
                        </div>
                        <div className="mt-1.5 ml-9 h-1.5 rounded-full bg-stone-100 overflow-hidden dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${maxCust > 0 ? Math.max(4, (c.total / maxCust) * 100) : 4}%` }}
                          />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card className="p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <CardTitle className="text-sm">Produk Terlaris Bulan Ini</CardTitle>
            </CardHeader>
            <CardContent className="px-4 md:px-5 pb-5">
              {loading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : !s?.topItems.length ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Belum ada barang terjual bulan ini.</p>
              ) : (
                <ul className="space-y-3.5">
                  {s.topItems.map((it, i) => (
                    <li key={it.name}>
                      <div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              i === 0 ? 'bg-emerald-600 text-white' : 'bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                          >
                            {i + 1}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate text-stone-900 dark:text-zinc-100">{it.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {it.qty} {it.unit} terjual
                            </p>
                          </div>
                          <p className="text-sm font-semibold shrink-0 text-stone-900 dark:text-zinc-100">{formatRupiah(it.total)}</p>
                        </div>
                        <div className="mt-1.5 ml-9 h-1.5 rounded-full bg-stone-100 overflow-hidden dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-amber-500"
                            style={{ width: `${maxItem > 0 ? Math.max(4, (it.total / maxItem) * 100) : 4}%` }}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ===== Invoice terbaru + Pengingat jatuh tempo ===== */}
        <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3 p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <div className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-sm">Invoice Terbaru</CardTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 h-8"
                  onClick={() => navigate('/invoice')}
                >
                  Lihat semua <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-2 md:px-3 pb-3">
              {loading ? (
                <>
                  {/* Skeleton tabel (desktop) */}
                  <div className="hidden lg:block space-y-1">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Skeleton key={i} className="h-10 w-full" />
                    ))}
                  </div>
                  {/* Skeleton kartu (mobile/tablet) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-2 lg:hidden">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <Skeleton key={i} className="h-[78px] w-full" />
                    ))}
                  </div>
                </>
              ) : !s?.recent?.length ? (
                <div className="text-center py-8 px-4">
                  <ReceiptText className="h-10 w-10 text-stone-300 mx-auto mb-2 dark:text-zinc-700" />
                  <p className="text-sm text-muted-foreground">Belum ada invoice.</p>
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => navigate('/invoice?buat=1')}>
                    <Plus className="h-4 w-4" /> Buat invoice pertama
                  </Button>
                </div>
              ) : (
                <>
                  {/* DESKTOP — tampilan tabel (permintaan owner) */}
                  <div className="hidden lg:block max-h-[420px] overflow-y-auto scrollbar-thin">
                    <Table>
                      <TableHeader className="sticky top-0 z-10 bg-stone-50 dark:bg-zinc-900">
                        <TableRow className="bg-stone-50 hover:bg-stone-50 dark:bg-zinc-900 dark:hover:bg-zinc-900">
                          <TableHead>Pelanggan</TableHead>
                          <TableHead>No. Invoice</TableHead>
                          <TableHead>Tanggal</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead className="text-right">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.recent.map((inv) => (
                          <TableRow
                            key={inv.id}
                            tabIndex={0}
                            onClick={() => navigate(`/invoice?detail=${inv.id}`)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                navigate(`/invoice?detail=${inv.id}`)
                              }
                            }}
                            aria-label={`Buka detail invoice ${inv.number}`}
                            className="cursor-pointer hover:bg-stone-50 dark:hover:bg-zinc-800/60"
                          >
                            <TableCell className="font-medium max-w-44 truncate" title={inv.customerName}>
                              {inv.customerName}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{inv.number}</TableCell>
                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{formatTanggalID(inv.date)}</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">{formatRupiah(inv.total)}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {inv.type !== 'REGULER' && <TypeBadge type={inv.type} />}
                                <StatusBadge status={inv.status} dueDate={inv.dueDate} />
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* MOBILE/TABLET — kartu grid (dipertahankan, permintaan sebelumnya) */}
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-2 md:px-3 max-h-[420px] overflow-y-auto scrollbar-thin lg:hidden">
                    {s.recent.map((inv) => (
                      <li key={inv.id}>
                        <button
                          onClick={() => navigate(`/invoice?detail=${inv.id}`)}
                          aria-label={`Buka detail invoice ${inv.number}`}
                          className="w-full flex flex-col gap-1.5 h-full p-3 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800/60 transition-colors text-left"
                        >
                          <p
                            className="text-[11.5pt] font-medium truncate text-stone-900 dark:text-zinc-100"
                            title={inv.customerName}
                          >
                            {inv.customerName}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {inv.number} · {formatTanggalID(inv.date)}
                          </p>
                          <div className="mt-auto flex items-center justify-between gap-2 flex-wrap pt-1">
                            <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100">{formatRupiah(inv.total)}</p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {inv.type !== 'REGULER' && <TypeBadge type={inv.type} />}
                              <StatusBadge status={inv.status} dueDate={inv.dueDate} />
                            </div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 p-0 gap-0 dark:border-zinc-800">
            <CardHeader className="py-4 px-4 md:px-5">
              <CardTitle className="text-sm flex items-center gap-2">
                <AlarmClock className="h-4 w-4 text-amber-600" /> Pengingat Jatuh Tempo
              </CardTitle>
            </CardHeader>
            <CardContent className="px-2 md:px-3 pb-3">
              {loading ? (
                <div className="space-y-2 px-2">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12 w-full" />
                  ))}
                </div>
              ) : !s?.dueSoon?.length ? (
                <div className="text-center py-8 px-4">
                  <CheckCircle2 className="h-10 w-10 text-emerald-200 mx-auto mb-2 dark:text-emerald-900" />
                  <p className="text-sm text-muted-foreground">Tidak ada tagihan jatuh tempo dalam 7 hari.</p>
                </div>
              ) : (
                <ul className="divide-y divide-stone-100 dark:divide-zinc-800">
                  {s.dueSoon.map((d) => (
                    <li key={d.id}>
                      <button
                        onClick={() => navigate(`/invoice?detail=${d.id}`)}
                        aria-label={`Buka detail invoice ${d.number}`}
                        className="w-full flex items-center gap-3 px-2 md:px-3 py-3 rounded-lg hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors text-left min-h-[52px]"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate text-stone-900 dark:text-zinc-100">{d.number}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {d.customerName} · tempo {formatTanggalID(d.dueDate)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100">{formatRupiah(d.sisa)}</p>
                          {d.overdue ? (
                            <p className="text-[11px] font-medium text-red-600">Terlambat {d.overdueDays} hari</p>
                          ) : (
                            <p className="text-[11px] font-medium text-amber-600">
                              H-{Math.ceil((new Date(`${d.dueDate}T00:00:00`).getTime() - startOfToday()) / 86400000)}
                            </p>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ===== Strip operasional ===== */}
        <section aria-label="Operasional">
          <p className="text-[10px] uppercase tracking-wider text-stone-400 dark:text-zinc-500 font-semibold mb-2">Operasional</p>
          <div className={`grid grid-cols-2 ${canSeeFinance ? 'lg:grid-cols-4' : ''} gap-3`}>
            {bisaLihatProfit && (
              <OpsCard
                loading={loading}
                icon={TrendingUp}
                label="Laba Kotor"
                value={formatRupiah(s?.cards.margin ?? 0)}
                hint="bulan ini"
                onClick={() => navigate('/laporan/rugi-laba')}
              />
            )}
            {canSeeFinance && (
              <>
                <OpsCard
                  loading={loading}
                  icon={ClipboardList}
                  label="Purchase Order"
                  value={`${s?.ops.poCount ?? 0}`}
                  hint="dibuat bulan ini"
                  onClick={() => navigate('/purchase-order')}
                />
                <OpsCard
                  loading={loading}
                  icon={Wallet}
                  label="Biaya Operasional"
                  value={formatRupiah(s?.cards.expenseThisMonth ?? 0)}
                  hint="bulan ini"
                  onClick={() => navigate('/biaya-operasional')}
                />
              </>
            )}
            <OpsCard
              loading={loading}
              icon={AlarmClock}
              label="Jatuh Tempo ≤7 Hari"
              value={`${s?.cards.dueSoonCount ?? 0}`}
              hint="termasuk terlambat"
              onClick={() => navigate('/riwayat-pembayaran')}
              tone={s?.cards.dueSoonCount ? 'amber' : 'emerald'}
            />
          </div>
        </section>

        {/* ===== Piutang Dagang (sisa pembayaran invoice DP & invoice belum lunas — invoice pelunasan = piutang dagang) ===== */}
        <Card className="p-0 gap-0 dark:border-zinc-800">
          <CardHeader className="py-4 px-4 md:px-5">
            <div className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Coins className="h-4 w-4 text-amber-600" /> Piutang Dagang
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Total: <span className="font-semibold text-amber-700 dark:text-amber-400">{formatRupiah(s?.cards.unpaidTotal ?? 0)}</span>
              </p>
            </div>
          </CardHeader>
          <CardContent className="px-2 md:px-3 pb-3">
            {loading ? (
              <div className="space-y-2 px-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : !s?.piutang?.length ? (
              <div className="text-center py-8 px-4">
                <CheckCircle2 className="h-10 w-10 text-emerald-200 mx-auto mb-2 dark:text-emerald-900" />
                <p className="text-sm text-muted-foreground">Tidak ada piutang — semua invoice sudah lunas.</p>
              </div>
            ) : (
              <ul className="divide-y divide-stone-100 dark:divide-zinc-800 max-h-96 overflow-y-auto">
                {s.piutang.map((p) => {
                  const isDpRow = Boolean(p.data?.dp) || Number(p.data?.dpAmount ?? 0) > 0
                  return (
                    <li key={p.id}>
                      {/* div role=button (bukan <button>) agar bisa memuat tombol
                          aksi "Pelunasan" di dalam baris — HTML tidak mengizinkan
                          <button> bersarang. */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/invoice?detail=${p.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            navigate(`/invoice?detail=${p.id}`)
                          }
                        }}
                        aria-label={`Buka detail invoice ${p.number}`}
                        className="w-full flex items-center gap-3 px-2 md:px-3 py-3 rounded-lg hover:bg-stone-50 dark:hover:bg-zinc-800 transition-colors text-left min-h-[52px] cursor-pointer"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-medium truncate text-stone-900 dark:text-zinc-100">{p.number}</p>
                            {isDpRow ? (
                              <Badge variant="outline" className="text-[9px] px-1 py-0 border-violet-300 text-violet-700 dark:border-violet-700 dark:text-violet-300">DP</Badge>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {p.customerName} · {formatTanggalID(p.date)}{p.dueDate ? ` · tempo ${formatTanggalID(p.dueDate)}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0" onClick={(e) => e.stopPropagation()}>
                          <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">{formatRupiah(p.sisa)}</p>
                          {p.overdue ? (
                            <p className="text-[11px] font-medium text-red-600">Terlambat {p.overdueDays} hari</p>
                          ) : p.dueDate ? (
                            <p className="text-[11px] font-medium text-amber-600">
                              H-{Math.ceil((new Date(`${p.dueDate}T00:00:00`).getTime() - startOfToday()) / 86400000)}
                            </p>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">Sisa pembayaran</p>
                          )}
                          {isDpRow && (
                            <button
                              onClick={(e) => { e.stopPropagation(); navigate(`/invoice?pelunasan=${p.id}`) }}
                              aria-label={`Buat invoice pelunasan untuk ${p.number}`}
                              className="mt-1 inline-flex items-center rounded-md bg-violet-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-violet-700 transition-colors min-h-[24px]"
                            >
                              Pelunasan
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* ===== Menu pintas ===== */}
        <section aria-label="Menu Pintas">
          <p className="text-[10px] uppercase tracking-wider text-stone-400 dark:text-zinc-500 font-semibold mb-2">Menu Pintas</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {canSeeFinance && (
              <>
                <QuickLink icon={Users} title="Master Customer" desc="Data & kontak pelanggan" onClick={() => navigate('/master-customer')} />
                <QuickLink icon={Package} title="Barang" desc="Harga standar & HPP" onClick={() => navigate('/barang')} />
              </>
            )}
            <QuickLink icon={ReceiptText} title="Riwayat Invoice" desc="Cari, export Excel/PDF, kirim WA" onClick={() => navigate('/invoice')} />
            {canSeeFinance && (
              <>
                {bisaLihatProfit && (
                  <QuickLink icon={TrendingUp} title="Laba Kotor" desc="Laporan laba rugi" onClick={() => navigate('/laporan/rugi-laba')} />
                )}
                <QuickLink icon={HandCoins} title="Hutang Dagang" desc="Tagihan PO ke pemasok" onClick={() => navigate('/hutang-dagang')} />
                <QuickLink icon={Coins} title="Piutang Dagang" desc="Sisa pembayaran pelanggan" onClick={() => navigate('/piutang-dagang')} />
                <QuickLink icon={ClipboardList} title="Purchase Order" desc="Pesan barang ke supplier" onClick={() => navigate('/purchase-order')} />
              </>
            )}
          </div>
        </section>

        {/* ===== Popup "Selamat! Akun Anda telah aktif" (Task 100) ===== */}
        <Dialog
          open={!!welcomeAktif}
          onOpenChange={(open) => { if (!open) dismissWelcomeAktif() }}
        >
          <DialogContent className="sm:max-w-md" showCloseButton={false}>
            <DialogHeader className="items-center text-center">
              <div className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <DialogTitle className="text-center text-xl">Selamat!!!</DialogTitle>
              <DialogDescription className="text-center">
                Akun Anda telah aktif.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/40">
              <p className="text-stone-700 dark:text-zinc-200">
                Paket Anda adalah{' '}
                <span className="font-bold text-emerald-700 dark:text-emerald-300">{welcomeAktif?.planName}</span>.
              </p>
              {welcomeAktif?.endDate && (
                <p className="mt-1 text-stone-700 dark:text-zinc-200">
                  Tanggal berlaku akun Anda s/d{' '}
                  <span className="font-bold text-stone-900 dark:text-zinc-100">
                    {new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(welcomeAktif.endDate))}
                  </span>.
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                onClick={dismissWelcomeAktif}
                className="w-full bg-emerald-600 text-white hover:bg-emerald-700 sm:w-auto"
              >
                Mulai Menggunakan Aplikasi
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  )
}

/** Kartu kecil operasional yang bisa diklik */
function OpsCard({
  icon: Icon,
  label,
  value,
  hint,
  onClick,
  loading,
  tone = 'emerald',
}: {
  icon: typeof TrendingUp
  label: string
  value: string
  hint: string
  onClick: () => void
  loading?: boolean
  tone?: 'emerald' | 'amber'
}) {
  return (
    <button onClick={onClick} className="text-left">
      <Card
        className={`p-0 gap-0 h-full transition-colors dark:border-zinc-800 ${
          tone === 'amber'
            ? 'hover:border-amber-300 hover:bg-amber-50/30 dark:hover:border-amber-900 dark:hover:bg-amber-950/30'
            : 'hover:border-emerald-300 hover:bg-emerald-50/30 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30'
        }`}
      >
        <CardContent className="p-4">
          {loading ? (
            <Skeleton className="h-12 w-full" />
          ) : (
            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  tone === 'amber'
                    ? 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
                    : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
                <p className="text-base md:text-lg font-bold mt-0.5 truncate text-stone-900 dark:text-zinc-100">{value}</p>
                <p className="text-[10px] text-muted-foreground leading-tight mt-0.5">{hint}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-stone-300 dark:text-zinc-600 shrink-0 mt-1" />
            </div>
          )}
        </CardContent>
      </Card>
    </button>
  )
}

function QuickLink({
  icon: Icon,
  title,
  desc,
  onClick,
}: {
  icon: typeof Users
  title: string
  desc: string
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/50 min-h-[60px] dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/30"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
        <Icon className="h-4.5 w-4.5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-stone-900 dark:text-zinc-100">{title}</p>
        <p className="text-xs text-muted-foreground truncate">{desc}</p>
      </div>
      <ChevronRight className="h-4 w-4 text-stone-400 dark:text-zinc-500" />
    </button>
  )
}
