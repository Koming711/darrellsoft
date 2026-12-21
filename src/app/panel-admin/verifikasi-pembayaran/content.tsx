'use client'

// /panel-admin/verifikasi-pembayaran — Admin memeriksa bukti pembayaran.
// Tab: Menunggu Verifikasi | Disetujui | Ditolak.
// Setujui → langganan aktif/otomatis diperpanjang (IDEMPOTEN — persetujuan ganda
// tidak menambah masa aktif dua kali). Tolak → wajib isi alasan.
// Daftar (permintaan user): DESKTOP = tabel ringkas (pola halaman Pengguna —
// pelanggan, invoice, paket, tagihan, metode, diajukan, status, aksi),
// MOBILE = kartu ringkas yang sudah ada (sentuhan, klik aksi eksplisit).

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { authFetch } from '@/lib/auth-fetch'
import { formatDuration } from '@/lib/subscription-format'
import { useLiveData } from '@/hooks/use-live-data'
import { useAdminCountsStore } from '@/stores/admin-counts-store'
import { LiveIndicator } from '../live-indicator'
import { toast } from 'sonner'
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  RefreshCcw,
  ShieldAlert,
  Landmark,
  QrCode,
  Trash2,
  User,
  XCircle,
} from 'lucide-react'

const rupiah = (n: number) => `Rp ${Math.round(n ?? 0).toLocaleString('id-ID')}`
const fmtDateTime = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'

/** Inisial avatar — 2 kata pertama (pola halaman Pengguna). */
const initials = (name: string) =>
  (name || '?')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

interface PaymentRow {
  id: string
  invoiceNumber: string
  planName: string
  invoiceAmount: number
  uniqueCode: number | null
  isPlanChange: boolean
  durationDays: number // Task 164: durasi langganan (dari planSnapshot tagihan)
  userId: string
  customer: { username: string; namaLengkap: string; email: string; nomorHP: string } | null
  paymentMethod: string
  amount: number
  senderName: string
  transferDate: string
  proofFileName: string
  hasProof: boolean
  status: string
  reviewedBy: string | null
  reviewedAt: string | null
  rejectionReason: string
  createdAt: string
}

export function VerifikasiPembayaranContent() {
  const [tab, setTab] = useState<'menunggu_verifikasi' | 'disetujui' | 'ditolak'>('menunggu_verifikasi')
  const [rows, setRows] = useState<PaymentRow[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<PaymentRow | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectBusy, setRejectBusy] = useState(false)
  const [proofView, setProofView] = useState<{ url: string; name: string; meta: PaymentRow } | null>(null)
  const [approveTarget, setApproveTarget] = useState<PaymentRow | null>(null)
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [deleteAllBusy, setDeleteAllBusy] = useState(false)
  // PERMINTAAN USER (Task 79): tombol hapus PER BARIS — konfirmasi dulu lalu soft delete.
  const [deleteOneTarget, setDeleteOneTarget] = useState<PaymentRow | null>(null)
  const [deleteOneBusy, setDeleteOneBusy] = useState(false)

  // Badge sidebar "Pendaftar Baru" — dibagikan via store Zustand agar pembaruan INSTAN
  // (tidak menunggu polling 30 detik sidebar).
  const setPembayaranBelumDilihat = useAdminCountsStore((s) => s.setPembayaranBelumDilihat)

  // PERMINTAAN USER: halaman Pendaftar Baru DIBUKA = antrean sudah dilihat → tandai di server
  // sehingga badge angka di sidebar LANGSUNG hilang. Pendaftar baru berikutnya dihitung lagi
  // (adminSeenAt-nya masih null) — badge muncul kembali otomatis via polling sidebar.
  const markSeen = useCallback(async () => {
    try {
      const res = await authFetch('/api/panel-admin/payments/mark-seen', { method: 'POST' })
      if (!res.ok) return
      const json = await res.json()
      if (typeof json?.pembayaranBelumDilihat === 'number') {
        setPembayaranBelumDilihat(json.pembayaranBelumDilihat)
      }
    } catch {
      /* senyap — badge hanya pelengkap */
    }
  }, [setPembayaranBelumDilihat])

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setRows(null) // silent = segarkan tanpa kedip skeleton
    try {
      const res = await authFetch(`/api/panel-admin/payments?status=${tab}&limit=200`)
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal memuat pembayaran')
        setRows([])
        return
      }
      setRows(json.payments ?? [])
      // Tab Menunggu Verifikasi terbuka dan daftar berhasil dimuat = pendaftar sudah dilihat.
      // (Juga pada silent refresh 10 detik: pendaftar baru yang muncul saat admin sedang
      // melihat halaman ini langsung dianggap dilihat — badge tidak menyala tanpa perlu.)
      if (tab === 'menunggu_verifikasi') void markSeen()
    } catch {
      toast.error('Gagal terhubung ke server')
      setRows([])
    }
  }, [tab, markSeen])

  useEffect(() => {
    load()
  }, [load])

  // Data masuk real-time: pembayaran baru muncul otomatis tanpa memuat ulang
  const { lastUpdated } = useLiveData({ load, intervalMs: 10000 })

  const openProof = async (p: PaymentRow) => {
    try {
      const res = await authFetch(`/api/subscription/proof/${p.id}`)
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal memuat bukti')
        return
      }
      setProofView({ url: json.proofFileUrl, name: json.proofFileName || 'bukti', meta: p })
    } catch {
      toast.error('Gagal memuat bukti')
    }
  }

  const approve = async (p: PaymentRow) => {
    setBusyId(p.id)
    try {
      const res = await authFetch('/api/panel-admin/payments/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: p.id, action: 'approve' }),
      })
      const json = await res.json()
      if (!res.ok) {
        if (json.idempotent) {
          toast.info(json.error) // sudah diproses — tidak ada perubahan
        } else {
          toast.error(json.error || 'Gagal menyetujui')
        }
        return
      }
      toast.success(json.message + (json.newEndDate ? ` Berlaku hingga ${new Date(json.newEndDate).toLocaleDateString('id-ID')}` : ''))
      setApproveTarget(null)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setBusyId(null)
    }
  }

  const reject = async () => {
    if (!rejectTarget) return
    if (!rejectReason.trim()) {
      toast.error('Alasan penolakan wajib diisi')
      return
    }
    setRejectBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/payments/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: rejectTarget.id, action: 'reject', reason: rejectReason.trim() }),
      })
      const json = await res.json()
      if (!res.ok) {
        if (json.idempotent) toast.info(json.error)
        else toast.error(json.error || 'Gagal menolak')
        return
      }
      toast.success('Pembayaran ditolak — pelanggan melihat alasannya')
      setRejectTarget(null)
      setRejectReason('')
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setRejectBusy(false)
    }
  }

  const deleteAllApproved = async () => {
    setDeleteAllBusy(true)
    try {
      const res = await authFetch('/api/panel-admin/payments?status=disetujui', { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal menghapus pembayaran')
        return
      }
      toast.success(json.message || 'Pembayaran disetujui dipindahkan ke Sampah')
      setDeleteAllOpen(false)
      await load()
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setDeleteAllBusy(false)
    }
  }

  // PERMINTAAN USER (Task 79): hapus PER BARIS — soft delete via
  // /api/panel-admin/transactions/[id] (pindah ke Sampah Riwayat Transaksi,
  // masih bisa dipulihkan — semantik sama dengan "Hapus Semua").
  const deleteOne = async () => {
    if (!deleteOneTarget) return
    setDeleteOneBusy(true)
    try {
      const res = await authFetch(`/api/panel-admin/transactions/${deleteOneTarget.id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.error || 'Gagal menghapus pembayaran')
        return
      }
      toast.success(json.message || 'Pembayaran dipindahkan ke Sampah')
      setDeleteOneTarget(null)
      await load({ silent: true })
    } catch {
      toast.error('Gagal terhubung ke server')
    } finally {
      setDeleteOneBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Verifikasi Pembayaran</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Bukti transfer/QRIS tidak otomatis membuktikan uang masuk — periksa sebelum menyetujui.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* Hapus Semua — hanya di tab Disetujui (permintaan user) */}
          {tab === 'disetujui' && rows !== null && rows.length > 0 && (
            <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setDeleteAllOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Hapus Semua ({rows.length})
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => load()} className="gap-1.5">
            <RefreshCcw className="h-3.5 w-3.5" /> Muat Ulang
          </Button>
          <LiveIndicator lastUpdated={lastUpdated} className="self-center" />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="menunggu_verifikasi">Menunggu</TabsTrigger>
          <TabsTrigger value="disetujui">Disetujui</TabsTrigger>
          <TabsTrigger value="ditolak">Ditolak</TabsTrigger>
        </TabsList>
      </Tabs>

      {rows === null ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <BadgeCheck className="h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {tab === 'menunggu_verifikasi' ? 'Tidak ada pembayaran menunggu verifikasi.' : tab === 'disetujui' ? 'Belum ada pembayaran disetujui.' : 'Belum ada pembayaran ditolak.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {/* ===== MOBILE: kartu ringkas — sentuh, aksi eksplisit ===== */}
          <div className="space-y-3 sm:hidden">
          {rows.map((p) => (
            <Card key={p.id} className="rounded-2xl">
              <CardContent className="p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold">{p.invoiceNumber}</span>
                      {p.isPlanChange && <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-900/40 dark:text-sky-300">Ganti Paket</Badge>}
                      <Badge variant="outline" className="gap-1">
                        {p.paymentMethod === 'qris' ? <QrCode className="h-3 w-3" /> : <Landmark className="h-3 w-3" />}
                        {p.paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><User className="h-3 w-3" /><b className="text-sm text-foreground">{p.customer?.namaLengkap ?? p.userId}</b>{p.customer?.username ? ` (@${p.customer.username})` : ''}</span>
                      {p.customer?.email && <span>{p.customer.email}</span>}
                      {p.customer?.nomorHP && <span>{p.customer.nomorHP}</span>}
                    </div>
                    <div className="text-sm">
                      {/* PERMINTAAN USER (Task 164): durasi langganan tampil di tab Menunggu & Disetujui */}
                      Paket <b>{p.planName}</b>
                      {tab !== 'ditolak' && <> · Durasi <b>{formatDuration(p.durationDays)}</b></>}
                      {' '}· Tagihan <b>{rupiah(p.invoiceAmount)}</b>
                      {typeof p.uniqueCode === 'number' && (
                        <Badge className="ml-2 bg-violet-100 text-violet-800 hover:bg-violet-100 dark:bg-violet-900/40 dark:text-violet-300">
                          Kode Unik {String(p.uniqueCode).padStart(3, '0')}
                        </Badge>
                      )}
                      {p.amount !== p.invoiceAmount && <span className="ml-2 text-xs text-red-600">dibayar: {rupiah(p.amount)}!</span>}
                    </div>
                    {p.paymentMethod === 'transfer_bank' && (p.senderName || p.transferDate) && (
                      <div className="text-xs text-muted-foreground">
                        Pengirim: <b className="text-foreground">{p.senderName || '-'}</b> · Tgl transfer: {p.transferDate || '-'}
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground">Diajukan {fmtDateTime(p.createdAt)}</div>
                    {p.status === 'ditolak' && p.rejectionReason && (
                      <div className="text-xs text-red-600">Ditolak: {p.rejectionReason}</div>
                    )}
                    {p.status === 'disetujui' && (
                      <div className="text-xs text-emerald-700 dark:text-emerald-400">
                        Disetujui oleh {p.reviewedBy ?? '-'} · {fmtDateTime(p.reviewedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {p.hasProof && (
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => openProof(p)}>
                        <Eye className="h-3.5 w-3.5" /> Lihat Bukti
                      </Button>
                    )}
                    {p.status === 'menunggu_verifikasi' && (
                      <>
                        <Button
                          size="sm"
                          className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                          disabled={busyId === p.id}
                          onClick={() => setApproveTarget(p)}
                        >
                          {busyId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          Setujui
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="gap-1.5"
                          disabled={busyId === p.id}
                          onClick={() => {
                            setRejectTarget(p)
                            setRejectReason('')
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" /> Tolak
                        </Button>
                      </>
                    )}
                    {p.status !== 'menunggu_verifikasi' && (
                      <Badge className={
                        p.status === 'disetujui'
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-900/40 dark:text-red-300'
                      }>
                        {p.status === 'disetujui' ? 'Disetujui' : 'Ditolak'}
                      </Badge>
                    )}
                    {/* PERMINTAAN USER (Task 79): tombol hapus per kartu */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                      disabled={busyId === p.id || deleteOneBusy}
                      onClick={() => setDeleteOneTarget(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          </div>

          {/* ===== DESKTOP: tabel ringkas (pola halaman Pengguna) ===== */}
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-card sm:block">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-border bg-secondary/50 text-left text-xs font-semibold text-muted-foreground">
                  <th className="p-2">Pelanggan</th>
                  <th className="p-2">Invoice</th>
                  <th className="p-2">Paket</th>
                  {/* PERMINTAAN USER (Task 164): kolom Durasi Langganan — hanya tab Menunggu & Disetujui */}
                  {tab !== 'ditolak' && <th className="p-2">Durasi</th>}
                  <th className="p-2">Tagihan</th>
                  <th className="p-2">Metode</th>
                  <th className="p-2">Diajukan</th>
                  <th className="p-2">Status</th>
                  <th className="p-2 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-b border-border align-top hover:bg-accent/30">
                    {/* Pelanggan */}
                    <td className="p-2">
                      <div className="flex items-start gap-2">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                          {initials(p.customer?.namaLengkap || p.userId)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold">
                            {p.customer?.namaLengkap ?? p.userId}
                            {p.customer?.username ? <span className="font-normal text-muted-foreground"> @{p.customer.username}</span> : null}
                          </p>
                          {p.customer?.email && <p className="truncate text-[11px] text-muted-foreground">{p.customer.email}</p>}
                          {p.customer?.nomorHP && <p className="text-[11px] text-muted-foreground">{p.customer.nomorHP}</p>}
                        </div>
                      </div>
                    </td>
                    {/* Invoice */}
                    <td className="p-2">
                      <p className="font-mono text-xs font-bold">{p.invoiceNumber}</p>
                      {p.isPlanChange && (
                        <Badge className="mt-1 bg-sky-100 text-sky-800 hover:bg-sky-100 dark:bg-sky-900/40 dark:text-sky-300">Ganti Paket</Badge>
                      )}
                    </td>
                    {/* Paket */}
                    <td className="p-2 text-xs font-medium">{p.planName}</td>
                    {/* PERMINTAAN USER (Task 164): kolom Durasi — formatDuration: 30→"1 bulan", 90→"3 bulan", 15→"15 hari" */}
                    {tab !== 'ditolak' && (
                      <td className="p-2 text-xs font-medium">{formatDuration(p.durationDays)}</td>
                    )}
                    {/* Tagihan */}
                    <td className="p-2">
                      <p className="text-xs font-bold">{rupiah(p.invoiceAmount)}</p>
                      {typeof p.uniqueCode === 'number' && (
                        <Badge className="mt-1 bg-violet-100 text-violet-800 hover:bg-violet-100 dark:bg-violet-900/40 dark:text-violet-300">
                          Kode {String(p.uniqueCode).padStart(3, '0')}
                        </Badge>
                      )}
                      {p.amount !== p.invoiceAmount && (
                        <p className="mt-1 text-[11px] font-semibold text-red-600">dibayar: {rupiah(p.amount)}!</p>
                      )}
                    </td>
                    {/* Metode */}
                    <td className="p-2">
                      <Badge variant="outline" className="gap-1">
                        {p.paymentMethod === 'qris' ? <QrCode className="h-3 w-3" /> : <Landmark className="h-3 w-3" />}
                        {p.paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank'}
                      </Badge>
                      {p.paymentMethod === 'transfer_bank' && (p.senderName || p.transferDate) && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {p.senderName || '-'}
                          {p.transferDate ? ` · ${p.transferDate}` : ''}
                        </p>
                      )}
                    </td>
                    {/* Diajukan */}
                    <td className="p-2 text-xs text-muted-foreground">{fmtDateTime(p.createdAt)}</td>
                    {/* Status */}
                    <td className="p-2">
                      {p.status === 'menunggu_verifikasi' ? (
                        <Badge className="gap-1 bg-amber-100 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/40 dark:text-amber-300">
                          <Clock className="h-3 w-3" /> Menunggu
                        </Badge>
                      ) : p.status === 'disetujui' ? (
                        <>
                          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-900/40 dark:text-emerald-300">Disetujui</Badge>
                          <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                            {p.reviewedBy ?? '-'} · {fmtDateTime(p.reviewedAt)}
                          </p>
                        </>
                      ) : (
                        <>
                          <Badge className="bg-red-100 text-red-800 hover:bg-red-100 dark:bg-red-900/40 dark:text-red-300">Ditolak</Badge>
                          {p.rejectionReason && (
                            <p className="mt-1 max-w-[180px] truncate text-[11px] text-red-600" title={p.rejectionReason}>
                              {p.rejectionReason}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                    {/* Aksi */}
                    <td className="p-2">
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {p.hasProof && (
                          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => openProof(p)}>
                            <Eye className="h-3.5 w-3.5" /> Bukti
                          </Button>
                        )}
                        {p.status === 'menunggu_verifikasi' && (
                          <>
                            <Button
                              size="sm"
                              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                              disabled={busyId === p.id}
                              onClick={() => setApproveTarget(p)}
                            >
                              {busyId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="gap-1.5"
                              disabled={busyId === p.id}
                              onClick={() => {
                                setRejectTarget(p)
                                setRejectReason('')
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Tolak
                            </Button>
                          </>
                        )}
                        {/* PERMINTAAN USER (Task 79): tombol hapus per baris */}
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                          disabled={busyId === p.id || deleteOneBusy}
                          onClick={() => setDeleteOneTarget(p)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dialog bukti */}
      <Dialog open={!!proofView} onOpenChange={(v) => !v && setProofView(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Bukti Pembayaran — {proofView?.meta.invoiceNumber}</DialogTitle>
            <DialogDescription>
              {proofView?.meta.customer?.namaLengkap} · {rupiah(proofView?.meta.amount ?? 0)} ·{' '}
              {proofView?.meta.paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank'}
              {proofView?.meta.paymentMethod === 'transfer_bank' && proofView?.meta.senderName
                ? ` · Pengirim: ${proofView.meta.senderName} (${proofView.meta.transferDate || 'tgl -'})`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {proofView &&
            (proofView.url.startsWith('data:application/pdf') ? (
              <a href={proofView.url} download={proofView.name} className="flex items-center gap-2 rounded-lg border p-4 text-sm hover:bg-muted">
                <Clock className="h-5 w-5" /> Unduh file PDF: {proofView.name}
              </a>
            ) : (
               
              <img src={proofView.url} alt={`Bukti pembayaran ${proofView.meta.invoiceNumber}`} className="max-h-[65vh] w-full rounded-lg border object-contain" />
            ))}
          {proofView?.meta.status === 'menunggu_verifikasi' && (
            <DialogFooter>
              <Button
                variant="destructive"
                className="gap-1.5"
                onClick={() => {
                  setRejectTarget(proofView.meta)
                  setRejectReason('')
                  setProofView(null)
                }}
              >
                <XCircle className="h-3.5 w-3.5" /> Tolak
              </Button>
              <Button
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
                onClick={() => {
                  const target = proofView.meta
                  setProofView(null)
                  setApproveTarget(target)
                }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Setujui
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog konfirmasi setujui */}
      <Dialog open={!!approveTarget} onOpenChange={(v) => !v && setApproveTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-amber-500" /> Setujui Pembayaran?</DialogTitle>
            <DialogDescription>
              {approveTarget?.customer?.namaLengkap} · {approveTarget?.invoiceNumber} · {rupiah(approveTarget?.amount ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <ul className="list-disc space-y-1 pl-4">
              <li>Langganan pelanggan otomatis <b>diaktifkan / diperpanjang</b> sesuai ketentuan.</li>
              <li>Perpanjangan sebelum berakhir → ditambahkan dari tanggal berakhir tercatat.</li>
              <li>Langganan baru / kedaluwarsa / ganti paket → periode baru dari hari persetujuan.</li>
              <li>Aksi ini <b>idempoten</b> — klik ganda tidak menambah masa aktif dua kali.</li>
            </ul>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveTarget(null)}>Batal</Button>
            <Button
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700"
              disabled={!!approveTarget && busyId === approveTarget.id}
              onClick={() => approveTarget && approve(approveTarget)}
            >
              {busyId === approveTarget?.id && <Loader2 className="h-4 w-4 animate-spin" />}
              <CheckCircle2 className="h-4 w-4" /> Ya, Setujui
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog tolak dengan alasan */}
      <Dialog open={!!rejectTarget} onOpenChange={(v) => !v && setRejectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Ban className="h-5 w-5 text-red-500" /> Tolak Pembayaran</DialogTitle>
            <DialogDescription>
              {rejectTarget?.customer?.namaLengkap} · {rejectTarget?.invoiceNumber} · {rupiah(rejectTarget?.amount ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Alasan penolakan (wajib) — contoh: nominal transfer tidak sesuai tagihan / bukti tidak jelas"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>Batal</Button>
            <Button variant="destructive" onClick={reject} disabled={rejectBusy} className="gap-1.5">
              {rejectBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <XCircle className="h-4 w-4" /> Tolak Pembayaran
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog konfirmasi HAPUS SEMUA (tab Disetujui) */}
      <Dialog open={deleteAllOpen} onOpenChange={(v) => !v && setDeleteAllOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-500" /> Hapus Semua Pembayaran Disetujui?
            </DialogTitle>
            <DialogDescription>
              Sebanyak <b>{rows?.length ?? 0}</b> pembayaran berstatus Disetujui akan dihapus dari daftar sekaligus.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <ul className="list-disc space-y-1 pl-4">
              <li>Semua item dipindahkan ke <b>Sampah</b> (Riwayat Transaksi) — masih bisa dipulihkan satu per satu.</li>
              <li>Langganan pelanggan yang sudah aktif <b>tidak terpengaruh</b> — hanya daftar riwayat verifikasi yang dibersihkan.</li>
              <li>Data tidak langsung hilang permanen dari database.</li>
            </ul>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteAllOpen(false)} disabled={deleteAllBusy}>Batal</Button>
            <Button variant="destructive" onClick={deleteAllApproved} disabled={deleteAllBusy} className="gap-1.5">
              {deleteAllBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <Trash2 className="h-4 w-4" /> Ya, Hapus Semua
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* PERMINTAAN USER (Task 79): Dialog konfirmasi hapus PER BARIS */}
      <Dialog open={!!deleteOneTarget} onOpenChange={(v) => { if (!v && !deleteOneBusy) setDeleteOneTarget(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-red-500" /> Hapus Pembayaran Ini?
            </DialogTitle>
            <DialogDescription>
              {deleteOneTarget?.customer?.namaLengkap} · {deleteOneTarget?.invoiceNumber} · {rupiah(deleteOneTarget?.amount ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <ul className="list-disc space-y-1 pl-4">
              <li>Pembayaran dipindahkan ke <b>Sampah</b> (Riwayat Transaksi) — masih bisa dipulihkan.</li>
              <li>Langganan pelanggan yang sudah aktif <b>tidak terpengaruh</b>.</li>
              <li>Data tidak langsung hilang permanen dari database.</li>
            </ul>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOneTarget(null)} disabled={deleteOneBusy}>Batal</Button>
            <Button variant="destructive" onClick={deleteOne} disabled={deleteOneBusy} className="gap-1.5">
              {deleteOneBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              <Trash2 className="h-4 w-4" /> Ya, Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
