'use client'

// /panel-admin/kelola-pelanggan — halaman PENGGUNA panel admin.
// Desain mengikuti workspace referensi (gomesin admin.tsx › PenggunaTab):
// judul "{n} pengguna terdaftar", MOBILE = daftar kartu ringkas (nama + HP,
// klik → popup detail), DESKTOP = tabel (avatar inisial, email, HP, perusahaan,
// role, tanggal bergabung, aksi hapus), popup detail pengguna, konfirmasi hapus.
// Tab filter status (permintaan user): Semua · Aktif · Perlu Verifikasi ·
// Akan Berakhir · Expired · Belum Aktif — difilter di klien (API sudah
// mengirim status TURUNAN + hasPendingPayment, tanpa refetch per tab).
// Aksi langganan (Aktifkan / Tangguhkan / Aktifkan Kembali) tetap ada —
// dipindah ke dalam popup detail agar daftar tetap bersih seperti referensi.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { authFetch } from '@/lib/auth-fetch'
import { useLiveData } from '@/hooks/use-live-data'
import { LiveIndicator } from '../live-indicator'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Ban,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  DatabaseBackup,
  ArchiveRestore,
  Loader2,
  Mail,
  Pencil,
  Phone,
  RefreshCcw,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'

const rupiah = (n: number) => `Rp ${Math.round(n ?? 0).toLocaleString('id-ID')}`
const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'

/** ISO string → 'yyyy-mm-dd' zona lokal utk <input type="date"> ('' bila kosong/tak valid). */
const toInputDate = (d: string | null | undefined) => {
  if (!d) return ''
  const dt = new Date(d)
  if (isNaN(dt.getTime())) return ''
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** Tanggal expired akun (validUntil/expiredDate) — merah = sudah lewat, amber = ≤30 hari lagi. */
const expiryInfo = (d: string | null | undefined) => {
  if (!d) return { text: '-', className: 'text-muted-foreground' }
  const days = Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000)
  if (days < 0) return { text: fmtDate(d), className: 'font-medium text-red-600 dark:text-red-400' }
  if (days <= 30) return { text: fmtDate(d), className: 'font-medium text-amber-600 dark:text-amber-400' }
  return { text: fmtDate(d), className: 'text-muted-foreground' }
}

const STATUS_META: Record<string, { label: string; className: string }> = {
  belum_aktif: { label: 'Belum Aktif', className: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
  aktif: { label: 'Aktif', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' },
  akan_berakhir: { label: 'Akan Berakhir', className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' },
  kedaluwarsa: { label: 'Expired', className: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' },
  ditangguhkan: { label: 'Ditangguhkan', className: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300' },
  dibatalkan: { label: 'Dibatalkan', className: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
}

interface PlanOption {
  id: string
  name: string
  monthlyPrice: number
  durationDays: number
  isActive: boolean
}

interface Row {
  userId: string
  username: string
  namaLengkap: string
  email: string
  nomorHP: string
  role: string
  companyName: string
  registeredAt: string
  expiredAt: string | null
  // Task 165 (permintaan user): durasi langganan (periode start → end, "1 bulan"/
  // "15 hari") — null = belum ada periode langganan.
  durasiLabel: string | null
  subscription: {
    id: string
    planName: string
    status: string
    startDate: string | null
    endDate: string | null
    suspendReason: string
  } | null
  openInvoices: { id: string; invoiceNumber: string; planName: string; amount: number; status: string; dueDate: string }[]
  hasPendingPayment: boolean
  // Keterangan grup perusahaan (owner/anggota grup): "Grup {nama}" + peran.
  grup: { id: string; nama: string; peran: string; ownerNama: string } | null
  // Hanya baris OWNER grup — seluruh anggota + tanggal langganan grup.
  grupDetail: GrupDetail | null
}

/** Detail grup pada baris owner — tampil saat baris owner diklik. */
interface GrupDetail {
  id: string
  nama: string
  kode: string
  status: string
  planName: string | null
  tanggalGabung: string | null
  tanggalExpired: string | null
  durasiLabel: string | null
  anggota: Row[]
}

// Label peran di grup utk keterangan daftar pelanggan (admin grup = "Admin Toko")
const peranGrupLabel = (peran: string) =>
  peran === 'owner' ? 'Owner' : peran === 'admin' ? 'Admin Toko' : peran === 'kasir' ? 'Kasir' : 'Staf'
/** Teks keterangan grup — "Grup william · Owner" */
const grupKeterangan = (g: Row['grup']) => (g ? `Grup ${g.nama} · ${peranGrupLabel(g.peran)}` : null)

/** Kolom "Tanggal Expired" = tanggal expired AKUN (validUntil/expiredDate) utk
 * SEMUA baris — konsisten dgn popup "Edit Pengguna" yang mengedit tanggal akun
 * (Task 102, permintaan owner: "tanggal expire sudah dirubah tapi tidak berubah
 * di tabelnya" — sebelumnya baris owner grup menampilkan endDate langganan yang
 * tidak ikut berubah saat edit). Header detail grup tetap menampilkan masa
 * langganan (terlabel jelas), bukan bagian kolom ini. */
const expiredTampil = (r: Row) => r.expiredAt

const badgePeranKelas = (peran: string) =>
  peran === 'owner'
    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
    : 'bg-muted text-muted-foreground'

/** Inisial avatar — 2 kata pertama (pola referensi PenggunaTab). */
const initials = (name: string) =>
  (name || '?')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

// ===== TAB FILTER STATUS (permintaan user) =====
// 'perlu_verifikasi' = punya pembayaran menunggu verifikasi (hasPendingPayment);
// selain itu = status turunan langganan — API sudah menghitungnya
// (subscription.status = derivedSubscriptionStatus, label sama dgn STATUS_META).
type StatusFilterKey = 'semua' | 'aktif' | 'perlu_verifikasi' | 'akan_berakhir' | 'kedaluwarsa' | 'belum_aktif'

const STATUS_FILTERS: { key: StatusFilterKey; label: string }[] = [
  { key: 'semua', label: 'Semua' },
  { key: 'aktif', label: 'Aktif' },
  { key: 'perlu_verifikasi', label: 'Perlu Verifikasi' },
  { key: 'akan_berakhir', label: 'Akan Berakhir' },
  { key: 'kedaluwarsa', label: 'Expired' },
  { key: 'belum_aktif', label: 'Belum Aktif' },
]

function matchesStatusFilter(r: Row, f: StatusFilterKey): boolean {
  if (f === 'semua') return true
  if (f === 'perlu_verifikasi') return r.hasPendingPayment
  return (r.subscription?.status ?? 'belum_aktif') === f
}

/** Panel grup — muncul saat baris OWNER diklik: info langganan grup
 * (paket, bergabung, expired, durasi) + daftar anggota yang bisa diklik. */
function GrupPanel({ d, onOpenMember }: { d: GrupDetail; onOpenMember: (m: Row) => void }) {
  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Users className="size-4 shrink-0 text-emerald-600" />
        <span className="text-sm font-bold">Grup {d.nama}</span>
        <Badge variant="outline" className="font-mono text-[10px]">
          {d.kode}
        </Badge>
        <Badge
          className={
            d.status === 'aktif'
              ? STATUS_META.aktif.className
              : STATUS_META.ditangguhkan.className
          }
        >
          {d.status === 'aktif' ? 'Aktif' : 'Dinonaktifkan'}
        </Badge>
      </div>

      {/* Tanggal langganan grup: bergabung → expired (+ durasi) */}
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
        <span className="text-muted-foreground">
          Paket: <span className="font-semibold text-foreground">{d.planName ?? '-'}</span>
        </span>
        <span className="flex items-center gap-1 text-muted-foreground">
          <Calendar className="size-3 shrink-0" /> Bergabung:{' '}
          <span className="font-semibold text-foreground">{fmtDate(d.tanggalGabung)}</span>
        </span>
        <span className="flex items-center gap-1 text-muted-foreground">
          <CalendarClock className="size-3 shrink-0" /> Expired:{' '}
          <span className={cn('font-semibold', expiryInfo(d.tanggalExpired).className)}>
            {expiryInfo(d.tanggalExpired).text}
          </span>
        </span>
        {d.durasiLabel && (
          <span className="text-muted-foreground">
            Durasi: <span className="font-semibold text-foreground">{d.durasiLabel}</span>
          </span>
        )}
      </div>

      {/* Daftar anggota — klik utk detail & aksi */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <p className="border-b border-border bg-secondary/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Anggota grup ({d.anggota.length})
        </p>
        {d.anggota.map((m) => (
          <div
            key={m.userId}
            role="button"
            tabIndex={0}
            onClick={() => onOpenMember(m)}
            onKeyDown={(e) => e.key === 'Enter' && onOpenMember(m)}
            aria-label={`Detail ${m.namaLengkap || m.username}`}
            className="flex cursor-pointer items-center gap-2.5 border-b border-border px-3 py-2.5 last:border-0 hover:bg-accent/30"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
              {initials(m.namaLengkap || m.username)}
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold">{m.namaLengkap || m.username}</span>
              <span className="ml-1.5 text-[10px] text-muted-foreground">@{m.username}</span>
            </div>
            <Badge className={badgePeranKelas(m.grup?.peran ?? 'staf')}>
              {peranGrupLabel(m.grup?.peran ?? 'staf')}
            </Badge>
            {(() => {
              const st = m.subscription?.status ?? 'belum_aktif'
              const meta = STATUS_META[st] ?? STATUS_META.belum_aktif
              return <Badge className={meta.className}>{meta.label}</Badge>
            })()}
            <span className="hidden shrink-0 text-[10px] text-muted-foreground lg:block">
              {fmtDate(m.registeredAt)}
            </span>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          </div>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground">
        Klik anggota untuk melihat detail lengkap, langganan, dan aksi.
      </p>
    </div>
  )
}

export function KelolaPelangganContent() {
  const [rows, setRows] = useState<Row[] | null>(null)
  // Tab status aktif (default: Semua)
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('semua')
  // Baris owner grup yg dibuka (userId owner) — grup + anggotanya tampil inline.
  const [expandedOwner, setExpandedOwner] = useState<string | null>(null)
  const [previewUser, setPreviewUser] = useState<Row | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  // PERMINTAAN USER (Task 79): icon EDIT di tiap baris — dialog ubah profil
  // pelanggan (nama, username, email, HP, perusahaan, role, reset password).
  const [editTarget, setEditTarget] = useState<Row | null>(null)
  const [editNama, setEditNama] = useState('')
  const [editUsername, setEditUsername] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editHP, setEditHP] = useState('')
  const [editCompany, setEditCompany] = useState('')
  const [editRole, setEditRole] = useState('user')
  // Task 101: edit Tanggal Bergabung + Tanggal Expired (format 'yyyy-mm-dd' dari input date;
  // '' utk expired = hapus batas). Field "Password Baru" DIHAPUS dari dialog (permintaan owner).
  const [editBergabung, setEditBergabung] = useState('')
  const [editExpired, setEditExpired] = useState('')
  const [editBusy, setEditBusy] = useState(false)
  // Backup data langganan (.xlsx) — unduh langsung, read-only.
  const [backupBusy, setBackupBusy] = useState(false)
  // Restore data langganan dari file backup (.xlsx) — merge aman, konfirmasi dulu.
  const [restoreBusy, setRestoreBusy] = useState(false)
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false)
  const restoreFileRef = useRef<HTMLInputElement>(null)

  // Dialog tangguhkan
  const [suspendTarget, setSuspendTarget] = useState<Row | null>(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [busy, setBusy] = useState(false)

  // Dialog aktivasi
  const [activateTarget, setActivateTarget] = useState<Row | null>(null)
  const [plans, setPlans] = useState<PlanOption[] | null>(null)
  const [planId, setPlanId] = useState('')
  const [durationDays, setDurationDays] = useState('30')
  const [activateNotes, setActivateNotes] = useState('')
  const [activateBusy, setActivateBusy] = useState(false)

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setRows(null) // silent = segarkan tanpa kedip skeleton
    try {
      const res = await authFetch('/api/panel-admin/subscriptions')
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal memuat pengguna')
        setRows([])
        return
      }
      setRows(json.subscriptions ?? [])
    } catch {
      toast.error('Gagal terhubung ke server')
      setRows([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Data masuk real-time: pengguna & status langganan baru tampil otomatis
  const { lastUpdated } = useLiveData({ load, intervalMs: 12000 })

  /** Unduh backup data langganan (.xlsx) — endpoint read-only, tanpa ubah data. */
  const handleBackup = async () => {
    setBackupBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/subscriptions/backup')
      if (!res.ok) {
        let errMsg = 'Gagal membuat backup data langganan'
        try {
          const errData = await res.json()
          errMsg = errData?.error || errMsg
        } catch {}
        toast.error(errMsg)
        return
      }
      const blob = await res.blob()
      if (blob.size === 0) {
        toast.error('Backup kosong — tidak ada data')
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const disposition = res.headers.get('Content-Disposition')
      const match = disposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
      a.download = match ? decodeURIComponent(match[1]) : `backup-langganan-${Date.now()}.xlsx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success('Backup data langganan berhasil diunduh')
    } catch (e) {
      console.error('Backup langganan error:', e)
      toast.error('Gagal membuat backup data langganan')
    } finally {
      setBackupBusy(false)
    }
  }

  /** Restore: pilih file backup → dialog konfirmasi → POST multipart. */
  const handlePickRestoreFile = () => restoreFileRef.current?.click()

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null
    e.target.value = '' // izinkan memilih file yang sama lagi nanti
    if (!f) return
    if (!f.name.toLowerCase().endsWith('.xlsx')) {
      toast.error('Pilih file backup .xlsx hasil tombol Backup')
      return
    }
    setRestoreFile(f)
    setRestoreConfirmOpen(true)
  }

  const doRestore = async () => {
    if (!restoreFile) return
    setRestoreBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', restoreFile)
      const res = await authFetch('/api/panel-admin/subscriptions/restore', {
        method: 'POST',
        body: fd,
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || 'Gagal restore data langganan')
        return
      }
      const l = json.langganan ?? {}
      const t = json.tagihan ?? {}
      const skipCount = (l.skipped?.length ?? 0) + (t.skipped?.length ?? 0)
      toast.success(
        `Restore selesai: ${l.created ?? 0} langganan dibuat, ${l.updated ?? 0} diperbarui, ${t.created ?? 0} tagihan dibuat ulang, ${t.sudahAda ?? 0} sudah ada${skipCount ? `, ${skipCount} baris dilewati` : ''}`,
        { duration: 8000 },
      )
      setRestoreConfirmOpen(false)
      setRestoreFile(null)
      await load({ silent: true })
    } catch (e) {
      console.error('Restore langganan error:', e)
      toast.error('Gagal terhubung ke server saat restore')
    } finally {
      setRestoreBusy(false)
    }
  }

  // Filter tab status di klien — ganti tab instan tanpa refetch;
  // polling live 12s tetap menyegarkan hitungan & isi tab otomatis
  const filteredRows = useMemo(
    () => (rows ?? []).filter((r) => matchesStatusFilter(r, statusFilter)),
    [rows, statusFilter],
  )
  const filterTabs = useMemo(
    () =>
      STATUS_FILTERS.map((t) => ({
        ...t,
        count: (rows ?? []).filter((r) => matchesStatusFilter(r, t.key)).length,
      })),
    [rows],
  )
  const activeFilterLabel = STATUS_FILTERS.find((t) => t.key === statusFilter)?.label ?? 'Semua'

  // Jumlah akun terdaftar sesungguhnya: baris tampil (owner/non-grup) +
  // anggota grup yang tersembunyi di dalam baris owner-nya.
  const totalTerdaftar = useMemo(
    () =>
      (rows ?? []).reduce((n, r) => n + (r.grupDetail ? r.grupDetail.anggota.length : 1), 0),
    [rows],
  )
  const adaGrup = (rows ?? []).some((r) => r.grupDetail)

  const isAdminRow = (r: Row) => r.role === 'admin' || r.role === 'superadmin'
  const subStatusOf = (r: Row) => r.subscription?.status ?? 'belum_aktif'

  // Buka popup anggota dr panel grup — bila anggota belum membawa grupDetail
  // (entri di daftar anggota), tempelkan grupDetail grup induk agar popup
  // menampilkan info langganan grup + daftar anggota juga.
  const openMemberPopup = (m: Row, d: GrupDetail) =>
    setPreviewUser(m.grupDetail ? m : { ...m, grupDetail: d })

  // ---- HAPUS pengguna permanen (pola referensi: AlertDialog konfirmasi) ----
  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      const res = await authFetch(`/api/panel-admin/subscriptions/customers/${deleteTarget.userId}`, {
        method: 'DELETE',
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(json.error || 'Gagal menghapus pengguna')
        return
      }
      toast.success(`Pengguna ${deleteTarget.namaLengkap || deleteTarget.username} dihapus beserta seluruh data terkait`)
      setDeleteTarget(null)
      setPreviewUser(null)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setDeleteBusy(false)
    }
  }

  // ---- TANGGUHKAN (wajib alasan — catatan audit) ----
  // ===== EDIT PENGGUNA (Task 79) — isi form dari baris terpilih =====
  const openEdit = (u: Row) => {
    setEditNama(u.namaLengkap || '')
    setEditUsername(u.username || '')
    setEditEmail(u.email || '')
    setEditHP(u.nomorHP || '')
    setEditCompany(u.companyName || '')
    setEditRole(u.role || 'user')
    setEditBergabung(toInputDate(u.registeredAt))
    setEditExpired(toInputDate(u.expiredAt))
    setEditTarget(u)
  }

  // Simpan perubahan profil — PUT /api/panel-admin/subscriptions/customers/[id].
  // Field kosong TIDAK dikirim (API menolak email/HP/nama kosong — kosong = pertahankan).
  const saveEdit = async () => {
    if (!editTarget) return
    const body: Record<string, string> = {}
    if (editNama.trim() && editNama.trim() !== editTarget.namaLengkap) body.namaLengkap = editNama.trim()
    if (editUsername.trim() && editUsername.trim() !== editTarget.username) body.username = editUsername.trim()
    if (editEmail.trim() && editEmail.trim() !== editTarget.email) body.email = editEmail.trim()
    if (editHP.trim() && editHP.trim() !== editTarget.nomorHP) body.nomorHP = editHP.trim()
    if (editCompany.trim() !== editTarget.companyName) body.companyName = editCompany.trim()
    if (!isAdminRow(editTarget) && editRole !== editTarget.role) body.role = editRole
    // Task 101: tanggal bergabung (createdAt akun) & tanggal expired (validUntil/
    // expiredDate akun — batasan login). '' utk expired = tanpa batas (hapus).
    if (editBergabung && editBergabung !== toInputDate(editTarget.registeredAt)) body.tanggalBergabung = editBergabung
    if (editExpired !== toInputDate(editTarget.expiredAt)) body.tanggalExpired = editExpired
    if (Object.keys(body).length === 0) {
      toast.info('Tidak ada perubahan yang disimpan')
      setEditTarget(null)
      return
    }
    setEditBusy(true)
    try {
      const res = await authFetch(`/api/panel-admin/subscriptions/customers/${editTarget.userId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(json?.error || 'Gagal menyimpan perubahan')
        return
      }
      toast.success('Perubahan pengguna tersimpan')
      setEditTarget(null)
      await load({ silent: true })
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setEditBusy(false)
    }
  }

  const suspend = async () => {
    if (!suspendTarget) return
    if (!suspendReason.trim()) {
      toast.error('Alasan penangguhan wajib diisi (catatan audit)')
      return
    }
    setBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/subscriptions/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: suspendTarget.userId, action: 'suspend', notes: suspendReason.trim() }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal menangguhkan')
        return
      }
      toast.success('Langganan ditangguhkan — akses akun terkunci')
      setSuspendTarget(null)
      setSuspendReason('')
      setPreviewUser(null)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setBusy(false)
    }
  }

  // ---- AKTIFKAN KEMBALI (dari ditangguhkan) ----
  const unsuspend = async (r: Row) => {
    setBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/subscriptions/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: r.userId, action: 'unsuspend', notes: '' }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal mengaktifkan kembali')
        return
      }
      toast.success('Langganan diaktifkan kembali')
      setPreviewUser(null)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setBusy(false)
    }
  }

  // ---- AKTIFKAN (akun belum aktif: pilih paket + durasi) ----
  const openActivate = async (r: Row) => {
    setActivateTarget(r)
    setActivateNotes('')
    try {
      const res = await authFetch('/api/panel-admin/plans')
      const json = await res.json()
      const list: PlanOption[] = (json?.plans ?? []).filter((p: PlanOption) => p.isActive !== false)
      setPlans(list)
      const current = list.find((p) => p.id === planId) ?? list[0]
      if (current) {
        setPlanId(current.id)
        setDurationDays(String(current.durationDays ?? 30))
      }
    } catch {
      setPlans([])
    }
  }

  const selectPlan = (id: string) => {
    setPlanId(id)
    const p = plans?.find((x) => x.id === id)
    if (p?.durationDays) setDurationDays(String(p.durationDays))
  }

  const activate = async () => {
    if (!activateTarget) return
    const dur = Number(durationDays)
    if (!Number.isFinite(dur) || dur <= 0) {
      toast.error('Masa berlaku (hari) harus angka lebih dari 0')
      return
    }
    setActivateBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/subscriptions/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: activateTarget.userId,
          action: 'activate',
          planId: planId || undefined,
          durationDays: Math.floor(dur),
          notes: activateNotes.trim(),
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal mengaktifkan akun')
        return
      }
      toast.success(json.message || 'Langganan diaktifkan')
      setActivateTarget(null)
      setPreviewUser(null)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setActivateBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Kelola Pengguna</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Klik baris owner untuk membuka grup &amp; anggotanya; klik anggota untuk detail
            lengkap, langganan, dan aksi.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleBackup}
            disabled={backupBusy || restoreBusy}
            className="gap-1.5"
            aria-label="Unduh backup data langganan"
            title="Unduh backup data langganan (.xlsx) — semua akun + tagihan"
          >
            {backupBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <DatabaseBackup className="h-3.5 w-3.5" />
            )}
            Backup
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePickRestoreFile}
            disabled={backupBusy || restoreBusy}
            className="gap-1.5"
            aria-label="Restore data langganan dari file backup"
            title="Restore data langganan dari file backup (.xlsx) — tanpa menghapus data"
          >
            {restoreBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArchiveRestore className="h-3.5 w-3.5" />
            )}
            Restore
          </Button>
          <input
            ref={restoreFileRef}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={handleRestoreFileChange}
            aria-hidden="true"
            tabIndex={-1}
          />
          <Button variant="outline" size="sm" onClick={() => load()} className="gap-1.5">
            <RefreshCcw className="h-3.5 w-3.5" /> Muat Ulang
          </Button>
        </div>
        <LiveIndicator lastUpdated={lastUpdated} className="self-center" />
      </div>

      {rows === null ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold">
              {statusFilter === 'semua'
                ? `${totalTerdaftar} pengguna terdaftar`
                : `${filteredRows.length} pengguna — ${activeFilterLabel}`}
            </h2>
            {statusFilter === 'semua' && adaGrup && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tampil per pemilik grup — anggota grup ada di dalam baris owner-nya.
              </p>
            )}
          </div>

          {/* Tab status (permintaan user) — pill + hitungan per status */}
          <div role="tablist" aria-label="Filter status pengguna" className="flex flex-wrap items-center gap-2">
            {filterTabs.map((t) => {
              const active = statusFilter === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(t.key)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    active
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                      : 'border-border bg-card text-muted-foreground hover:bg-accent/40 hover:text-foreground',
                  )}
                >
                  {t.label}
                  <span
                    className={cn(
                      'min-w-5 rounded-full px-1.5 text-center text-[10px] font-bold leading-4',
                      active ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {t.count}
                  </span>
                </button>
              )
            })}
          </div>

          {/* ===== MOBILE: daftar kartu — hanya nama + HP, klik utk detail (pola referensi) ===== */}
          <div className="space-y-2 sm:hidden">
            {filteredRows.map((u) => {
              const expanded = expandedOwner === u.userId
              const grupDetail = u.grupDetail
              return (
                <div
                  key={u.userId}
                  className={cn(
                    'rounded-xl border border-border bg-card transition',
                    expanded && 'border-emerald-600/40',
                  )}
                >
                  <div
                    onClick={() =>
                      u.grupDetail ? setExpandedOwner(expanded ? null : u.userId) : setPreviewUser(u)
                    }
                    aria-expanded={u.grupDetail ? expanded : undefined}
                    className="cursor-pointer p-3 transition hover:bg-accent/30 active:bg-accent/50"
                  >
                    <div className="flex items-center justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{u.namaLengkap || u.username}</p>
                        {u.grup && (
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <Users className="size-3 shrink-0" /> {grupKeterangan(u.grup)}
                            {u.grupDetail ? ` · ${u.grupDetail.anggota.length} akun` : ''}
                          </p>
                        )}
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone className="size-3 shrink-0" /> {u.nomorHP || '-'}
                        </p>
                        {expiredTampil(u) && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs">
                            <CalendarClock className="size-3 shrink-0 text-muted-foreground" />
                            <span className={expiryInfo(expiredTampil(u)).className}>
                              {expiryInfo(expiredTampil(u)).text}
                            </span>
                          </p>
                        )}
                        {/* PERMINTAAN USER (Task 165): durasi langganan di kartu mobile */}
                        {u.durasiLabel && (
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="size-3 shrink-0" /> Durasi <b className="font-semibold text-foreground">{u.durasiLabel}</b>
                          </p>
                        )}
                      </div>
                      {u.grupDetail ? (
                        <ChevronDown
                          className={cn(
                            'size-4 shrink-0 text-muted-foreground transition-transform',
                            expanded && 'rotate-180',
                          )}
                        />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                  {grupDetail && expanded && (
                    <div className="border-t border-border">
                      <GrupPanel d={grupDetail} onOpenMember={(m) => openMemberPopup(m, grupDetail)} />
                    </div>
                  )}
                </div>
              )
            })}
            {filteredRows.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {statusFilter === 'semua'
                  ? 'Belum ada pengguna terdaftar.'
                  : `Tidak ada pengguna berstatus "${activeFilterLabel}".`}
              </p>
            )}
          </div>

          {/* ===== DESKTOP: tabel (pola referensi PenggunaTab) ===== */}
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card sm:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/50 text-left text-xs font-semibold text-muted-foreground">
                  <th className="p-2">Nama</th>
                  <th className="p-2">Email</th>
                  <th className="p-2">No. HP</th>
                  <th className="p-2">Perusahaan</th>
                  <th className="p-2">Role</th>
                  {/* PERMINTAAN USER (Task 166): kolom Durasi dipindah ke sebelah kanan kolom Role */}
                  <th className="p-2">Durasi</th>
                  <th className="p-2">Bergabung</th>
                  <th className="p-2">Tanggal Expired</th>
                  <th className="p-2 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((u) => {
                  const expanded = expandedOwner === u.userId
                  const grupDetail = u.grupDetail
                  return (
                    <Fragment key={u.userId}>
                      <tr
                        onClick={() =>
                          u.grupDetail ? setExpandedOwner(expanded ? null : u.userId) : setPreviewUser(u)
                        }
                        aria-expanded={u.grupDetail ? expanded : undefined}
                        className="cursor-pointer border-b border-border hover:bg-accent/30"
                      >
                        <td className="p-2">
                          <div className="flex items-center gap-2">
                            {u.grupDetail ? (
                              <ChevronDown
                                className={cn(
                                  'size-4 shrink-0 text-muted-foreground transition-transform',
                                  expanded && 'rotate-180',
                                )}
                              />
                            ) : (
                              <span className="size-4 shrink-0" />
                            )}
                            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                              {initials(u.namaLengkap || u.username)}
                            </span>
                            <div className="min-w-0">
                              <span className="text-xs font-medium">{u.namaLengkap || u.username}</span>
                              {u.grup && (
                                <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <Users className="size-3 shrink-0" /> {grupKeterangan(u.grup)}
                                  {u.grupDetail ? ` · ${u.grupDetail.anggota.length} akun` : ''}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-2 text-xs text-muted-foreground">{u.email || '-'}</td>
                        <td className="p-2 text-xs">{u.nomorHP || '-'}</td>
                        <td className="p-2 text-xs">{u.companyName || '-'}</td>
                        <td className="p-2">
                          <Badge className={isAdminRow(u) ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' : 'bg-muted text-muted-foreground'}>
                            {u.role}
                          </Badge>
                        </td>
                        {/* PERMINTAAN USER (Task 166): kolom Durasi tepat di kanan Role — periode langganan (start → end) */}
                        <td className="p-2 text-xs text-muted-foreground">
                          {u.durasiLabel ? <span className="font-semibold text-foreground">{u.durasiLabel}</span> : '-'}
                        </td>
                        <td className="p-2 text-xs text-muted-foreground">{fmtDate(u.registeredAt)}</td>
                        <td className={cn('p-2 text-xs', expiryInfo(expiredTampil(u)).className)}>
                          {expiryInfo(expiredTampil(u)).text}
                        </td>
                        <td className="p-2" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1">
                            {/* PERMINTAAN USER (Task 79): icon edit di tiap baris */}
                            <button
                              onClick={() => openEdit(u)}
                              disabled={editBusy}
                              className="grid size-7 place-items-center rounded bg-primary/10 text-primary transition hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
                              title="Edit pengguna"
                              aria-label={`Edit pengguna ${u.namaLengkap || u.username}`}
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              onClick={() => !isAdminRow(u) && setDeleteTarget(u)}
                              disabled={isAdminRow(u) || deleteBusy}
                              className={cn(
                                'grid size-7 place-items-center rounded transition',
                                isAdminRow(u)
                                  ? 'cursor-not-allowed bg-muted text-muted-foreground/40'
                                  : 'bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70',
                              )}
                              title={isAdminRow(u) ? 'Akun admin tidak dapat dihapus' : 'Hapus pengguna'}
                              aria-label={`Hapus pengguna ${u.namaLengkap || u.username}`}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                      {/* Baris owner diklik → grup + anggota tampil di bawahnya */}
                      {grupDetail && expanded && (
                        <tr className="border-b border-border bg-muted/30">
                          <td colSpan={8} className="p-0">
                            <GrupPanel d={grupDetail} onOpenMember={(m) => openMemberPopup(m, grupDetail)} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
            {filteredRows.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {statusFilter === 'semua'
                  ? 'Belum ada pengguna terdaftar.'
                  : `Tidak ada pengguna berstatus "${activeFilterLabel}".`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ===== POPUP DETAIL PENGGUNA (pola referensi: overlay manual z-[60]) ===== */}
      {previewUser && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4"
          onClick={() => setPreviewUser(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detail pengguna ${previewUser.namaLengkap || previewUser.username}`}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* header */}
            <div className="flex items-center justify-between border-b border-border p-4">
              <h3 className="text-base font-bold">Detail Pengguna</h3>
              <button
                onClick={() => setPreviewUser(null)}
                className="grid size-8 place-items-center rounded-lg hover:bg-accent"
                aria-label="Tutup detail pengguna"
              >
                <XCircle className="size-5" />
              </button>
            </div>

            {/* content */}
            <div className="space-y-4 p-4">
              {/* avatar + nama + role */}
              <div className="flex items-center gap-3">
                <span className="grid size-16 shrink-0 place-items-center rounded-full bg-primary/10 text-xl font-bold text-primary">
                  {initials(previewUser.namaLengkap || previewUser.username)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-lg font-bold">{previewUser.namaLengkap || previewUser.username}</p>
                  <Badge
                    className={
                      isAdminRow(previewUser)
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-muted text-muted-foreground'
                    }
                  >
                    {previewUser.role}
                  </Badge>
                </div>
              </div>

              {/* data lengkap */}
              <div className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><Mail className="size-3.5" /> Email</span>
                  <span className="truncate font-medium">{previewUser.email || '-'}</span>
                </div>
                <Separator className="bg-border" />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><Phone className="size-3.5" /> No. HP</span>
                  <span className="font-medium">{previewUser.nomorHP || '-'}</span>
                </div>
                <Separator className="bg-border" />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><Building2 className="size-3.5" /> Perusahaan</span>
                  <span className="truncate font-medium">{previewUser.companyName || '-'}</span>
                </div>
                {previewUser.grup && (
                  <>
                    <Separator className="bg-border" />
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><Users className="size-3.5" /> Grup</span>
                      <span className="truncate font-medium">{grupKeterangan(previewUser.grup)}</span>
                    </div>
                  </>
                )}
                <Separator className="bg-border" />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><Calendar className="size-3.5" /> Bergabung</span>
                  <span className="font-medium">{fmtDate(previewUser.registeredAt)}</span>
                </div>
                <Separator className="bg-border" />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><CalendarClock className="size-3.5" /> Tanggal Expired</span>
                  {expiredTampil(previewUser) ? (
                    <span className={cn('font-medium', expiryInfo(expiredTampil(previewUser)).className)}>
                      {expiryInfo(expiredTampil(previewUser)).text}
                    </span>
                  ) : (
                    <span className="text-xs italic text-muted-foreground">Tanpa batas waktu</span>
                  )}
                </div>
                <Separator className="bg-border" />
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground"><ShieldCheck className="size-3.5" /> Role</span>
                  <Badge
                    className={
                      isAdminRow(previewUser)
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-muted text-muted-foreground'
                    }
                  >
                    {previewUser.role}
                  </Badge>
                </div>
              </div>

              {/* langganan — konteks khusus aplikasi ini (status turunan real dari DB) */}
              {(() => {
                const st = subStatusOf(previewUser)
                const meta = STATUS_META[st] ?? STATUS_META.belum_aktif
                return (
                  <div className="space-y-2 rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Paket</span>
                      <span className="font-medium">{previewUser.subscription?.planName ?? '-'}</span>
                    </div>
                    <Separator className="bg-border" />
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Status langganan</span>
                      <Badge className={meta.className}>{meta.label}</Badge>
                    </div>
                    {previewUser.subscription?.endDate && (
                      <>
                        <Separator className="bg-border" />
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-muted-foreground">Berlaku s/d</span>
                          <span className="font-medium">{fmtDate(previewUser.subscription.endDate)}</span>
                        </div>
                      </>
                    )}
                    {st === 'ditangguhkan' && previewUser.subscription?.suspendReason && (
                      <>
                        <Separator className="bg-border" />
                        <p className="text-xs text-orange-600">Alasan: {previewUser.subscription.suspendReason}</p>
                      </>
                    )}
                  </div>
                )
              })()}

              {/* grup — baris owner: langganan grup + daftar anggota */}
              {previewUser.grupDetail && (
                <div className="space-y-2 rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
                      <Users className="size-3.5" /> Grup {previewUser.grupDetail.nama}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{previewUser.grupDetail.kode}</span>
                  </div>
                  <Separator className="bg-border" />
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="shrink-0 text-muted-foreground">Langganan grup</span>
                    <span className="text-right text-xs font-medium">
                      {fmtDate(previewUser.grupDetail.tanggalGabung)} – {expiryInfo(previewUser.grupDetail.tanggalExpired).text}
                      {previewUser.grupDetail.durasiLabel ? ` · ${previewUser.grupDetail.durasiLabel}` : ''}
                    </span>
                  </div>
                  <Separator className="bg-border" />
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Anggota ({previewUser.grupDetail.anggota.length})
                  </p>
                  {previewUser.grupDetail.anggota.map((m) => (
                    <div key={m.userId} className="flex items-center gap-2">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-[9px] font-bold text-primary">
                        {initials(m.namaLengkap || m.username)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">
                        {m.namaLengkap || m.username}
                      </span>
                      <Badge className={badgePeranKelas(m.grup?.peran ?? 'staf')}>
                        {peranGrupLabel(m.grup?.peran ?? 'staf')}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}

              {/* aksi langganan */}
              {(() => {
                const st = subStatusOf(previewUser)
                if (st === 'belum_aktif') {
                  return (
                    <Button
                      className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700"
                      onClick={() => {
                        setPreviewUser(null)
                        openActivate(previewUser)
                      }}
                    >
                      <CheckCircle2 className="size-4" /> Aktifkan Langganan
                    </Button>
                  )
                }
                if (st === 'ditangguhkan') {
                  return (
                    <Button
                      className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700"
                      disabled={busy}
                      onClick={() => unsuspend(previewUser)}
                    >
                      {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                      Aktifkan Kembali
                    </Button>
                  )
                }
                return (
                  <Button
                    variant="outline"
                    className="w-full gap-2 border-orange-200 text-orange-600 hover:bg-orange-50 hover:text-orange-700 dark:border-orange-900/60 dark:text-orange-400 dark:hover:bg-orange-950/40"
                    onClick={() => {
                      setPreviewUser(null)
                      setSuspendTarget(previewUser)
                      setSuspendReason('')
                    }}
                  >
                    <Ban className="size-4" /> Tangguhkan Langganan
                  </Button>
                )
              })()}

              {/* PERMINTAAN USER (Task 79): tombol Edit Pengguna di popup detail —
                  jalur mobile (kartu) tidak punya icon per baris */}
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={() => {
                  const u = previewUser
                  setPreviewUser(null)
                  openEdit(u)
                }}
              >
                <Pencil className="size-4" /> Edit Pengguna
              </Button>

              {/* aksi hapus / catatan admin */}
              {!isAdminRow(previewUser) ? (
                <Button
                  variant="destructive"
                  className="w-full gap-2"
                  onClick={() => {
                    setPreviewUser(null)
                    setDeleteTarget(previewUser)
                  }}
                  disabled={deleteBusy}
                >
                  <Trash2 className="size-4" /> Hapus Pengguna
                </Button>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center text-xs text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                  <ShieldCheck className="mx-auto mb-1 size-5" />
                  Akun admin tidak dapat dihapus.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi restore (upload file backup — wajib konfirmasi dulu) */}
      <AlertDialog open={restoreConfirmOpen} onOpenChange={(o) => { if (!o && !restoreBusy) { setRestoreConfirmOpen(false); setRestoreFile(null) } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore Data Langganan?</AlertDialogTitle>
            <AlertDialogDescription>
              File terpilih: {restoreFile?.name ?? '-'}
              <br /><br />
              Data dari file akan diterapkan kembali: status & tanggal langganan tiap akun
              diperbarui sesuai isi backup, dan tagihan yang TIDAK ada di database dibuat ulang.
              Tagihan yang sudah ada (beserta bukti pembayarannya) tidak disentuh, dan tidak ada
              data yang dihapus. Tindakan ini tercatat di log server.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoreBusy}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); doRestore() }}
              disabled={restoreBusy}
              className="bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {restoreBusy ? <Loader2 className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
              {restoreBusy ? 'Memulihkan…' : 'Restore Sekarang'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Konfirmasi hapus (pola referensi: AlertDialog) */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Pengguna?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `${deleteTarget.namaLengkap || deleteTarget.username} (${deleteTarget.email || 'tanpa email'}) beserta SELURUH data yang berhubungan dengan akun ini akan dihapus permanen: langganan, paket, tagihan & pembayaran; dokumen bisnis (customer, barang, invoice, surat jalan, purchase order, riwayat hitung cetak & potong kertas, stok bahan, master harga); salinan backup; sesi login perangkat; serta grup yang dimilikinya. Tindakan ini tidak dapat dibatalkan.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              {deleteBusy ? 'Menghapus…' : 'Hapus'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog aktifkan langganan (akun belum aktif) */}
      <Dialog open={!!activateTarget} onOpenChange={(v) => !v && setActivateTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Aktifkan Langganan
            </DialogTitle>
            <DialogDescription>
              {activateTarget?.namaLengkap || activateTarget?.username} (@{activateTarget?.username}) — pilih paket dan
              masa berlaku. Akses akun langsung dibuka sampai masa berlaku berakhir + masa tenggang.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="paket-aktivasi">Paket</Label>
              <Select value={planId} onValueChange={selectPlan}>
                <SelectTrigger id="paket-aktivasi" aria-label="Pilih paket langganan">
                  <SelectValue placeholder={plans === null ? 'Memuat paket…' : 'Pilih paket'} />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {(plans ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} — {rupiah(p.monthlyPrice)}/bln ({p.durationDays} hari)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="durasi-aktivasi">Masa berlaku (hari)</Label>
              <Input
                id="durasi-aktivasi"
                type="number"
                min={1}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                placeholder="30"
              />
              <p className="text-[11px] text-muted-foreground">Kosong/0 = ikut durasi paket. Contoh akun internal: 3650.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="catatan-aktivasi">Catatan (opsional — tercatat di audit log)</Label>
              <Textarea
                id="catatan-aktivasi"
                rows={2}
                value={activateNotes}
                onChange={(e) => setActivateNotes(e.target.value)}
                placeholder="Mis. aktivasi manual oleh admin"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActivateTarget(null)}>Batal</Button>
            <Button onClick={activate} disabled={activateBusy || !planId} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
              {activateBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <CheckCircle2 className="h-4 w-4" /> Aktifkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PERMINTAAN USER (Task 79): Dialog EDIT PENGGUNA — ubah profil pelanggan */}
      <Dialog open={!!editTarget} onOpenChange={(v) => { if (!v && !editBusy) setEditTarget(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-primary" /> Edit Pengguna
            </DialogTitle>
            <DialogDescription>
              {editTarget
                ? `${editTarget.namaLengkap || editTarget.username} (@${editTarget.username}) — ubah data profil, role, tanggal bergabung, atau tanggal expired.
                  Kosongkan field yang tidak ingin diubah.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <Label htmlFor="edit-nama">Nama Lengkap</Label>
              <Input id="edit-nama" value={editNama} onChange={(e) => setEditNama(e.target.value)} placeholder="Nama lengkap" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-username">Username</Label>
              <Input id="edit-username" value={editUsername} onChange={(e) => setEditUsername(e.target.value)} placeholder="username" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-email">Email</Label>
              <Input id="edit-email" type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="nama@email.com" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-hp">No. HP</Label>
              <Input id="edit-hp" inputMode="tel" value={editHP} onChange={(e) => setEditHP(e.target.value)} placeholder="08xxxxxxxxxx" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-perusahaan">Nama Perusahaan</Label>
              <Input id="edit-perusahaan" value={editCompany} onChange={(e) => setEditCompany(e.target.value)} placeholder="PT / CV / Toko" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-role">Role</Label>
              {editTarget && isAdminRow(editTarget) ? (
                <Input id="edit-role" value={editRole} disabled title="Role akun admin tidak dapat diubah" />
              ) : (
                <Select value={editRole} onValueChange={setEditRole}>
                  <SelectTrigger id="edit-role" aria-label="Pilih role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">user</SelectItem>
                    <SelectItem value="demo">demo</SelectItem>
                    <SelectItem value="admin">admin</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
            {/* Task 101: edit tanggal bergabung & tanggal expired (field "Password Baru" dihapus) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-bergabung">Tanggal Bergabung</Label>
                <Input
                  id="edit-bergabung"
                  type="date"
                  value={editBergabung}
                  onChange={(e) => setEditBergabung(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-expired">Tanggal Expired</Label>
                <Input
                  id="edit-expired"
                  type="date"
                  value={editExpired}
                  onChange={(e) => setEditExpired(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">Kosongkan = tanpa batas</p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={editBusy}>Batal</Button>
            <Button onClick={saveEdit} disabled={editBusy} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
              {editBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <CheckCircle2 className="h-4 w-4" /> Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog tangguhkan */}
      <Dialog open={!!suspendTarget} onOpenChange={(v) => !v && setSuspendTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Ban className="h-5 w-5 text-red-500" /> Tangguhkan Langganan</DialogTitle>
            <DialogDescription>
              {suspendTarget?.namaLengkap || suspendTarget?.username} — akses akun langsung terkunci.
              Data pengguna tidak dihapus.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={suspendReason}
            onChange={(e) => setSuspendReason(e.target.value)}
            placeholder="Alasan penangguhan (wajib) — tercatat di audit log"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSuspendTarget(null)}>Batal</Button>
            <Button variant="destructive" onClick={suspend} disabled={busy} className="gap-1.5">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              <Ban className="h-4 w-4" /> Tangguhkan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
