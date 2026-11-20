'use client'

// LAPORAN AKUN — PERMINTAAN USER (Task 86): "di menu laporan, buat isi menu
// laporan akun yang daftar yang simple ui/ux dan crud."
// Isi sub-menu "Akun" pada menu Laporan Panel Admin: DAFTAR SELURUH AKUN YANG
// MENDAFTAR (tabel CalonPembeli — akun demo/owner/user/pembeli hasil pendaftaran,
// termasuk yang ditambahkan manual) dengan UI sederhana + CRUD lengkap:
// - Read   : daftar + filter kategori (Semua/Baru/Aktif/Expired/Ditolak) + pencarian
// - Create : tombol "Tambah Akun" — pendaftaran manual oleh admin (mis. pendaftar
//            via WhatsApp) tanpa harus lewat halaman Daftar Akun + OTP
// - Update : tombol pensil — ubah data akun (nama, kontak, kredensial, role,
//            status, masa berlaku, alamat, catatan)
// - Delete : tombol tempat — hapus baris pendaftaran (akun Pengguna sistem yang
//            sudah terhubung TIDAK ikut dihapus)
// Data hanya menyentuh tabel CalonPembeli — Pengguna sistem & data langganan
// tidak disentuh supaya menu ini aman sebagai "laporan".

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Loader2, Search, UserPlus, Pencil, Trash2, Inbox, Users, RefreshCw,
} from 'lucide-react'
import { panelFetch } from '../panel-fetch'

interface LaporanAkunItem {
  id: string
  nama: string
  username: string | null
  nomorHP: string
  email: string
  alamat: string
  catatan: string
  role: string
  status: string
  expiredDate: string | null
  createdAt: string
  updatedAt: string
  punyaKredensial: boolean
  terhubungPengguna: boolean
}

interface LaporanAkunData {
  items: LaporanAkunItem[]
  counts: { semua: number; baru: number; aktif: number; expired: number; ditolak: number }
}

type FilterKey = 'semua' | 'baru' | 'aktif' | 'expired' | 'ditolak'

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'semua', label: 'Semua' },
  { key: 'baru', label: 'Baru' },
  { key: 'aktif', label: 'Aktif' },
  { key: 'expired', label: 'Expired' },
  { key: 'ditolak', label: 'Ditolak' },
]

const STATUS_TINT: Record<string, string> = {
  baru: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
  aktif: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
  ditolak: 'text-red-600 bg-red-50 dark:bg-red-950/40',
}
const STATUS_LABEL: Record<string, string> = {
  baru: 'Baru',
  aktif: 'Aktif',
  ditolak: 'Ditolak',
}

const ROLE_TINT: Record<string, string> = {
  demo: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  owner: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
  user: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300',
  pembeli: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
}
const roleLabel = (role: string) => role.charAt(0).toUpperCase() + role.slice(1)

const fmtTanggal = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })

/** ISO → 'yyyy-MM-dd' untuk <input type="date"> (basis waktu lokal). */
const toInputDate = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

interface FormState {
  nama: string
  nomorHP: string
  email: string
  username: string
  password: string
  role: string
  status: string
  expiredDate: string
  alamat: string
  catatan: string
}

const EMPTY_FORM: FormState = {
  nama: '', nomorHP: '', email: '', username: '', password: '',
  role: 'demo', status: 'baru', expiredDate: '', alamat: '', catatan: '',
}

export function LaporanAkunContent() {
  const [data, setData] = useState<LaporanAkunData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<FilterKey>('semua')
  const [q, setQ] = useState('')

  // State dialog form (tambah/ubah) & hapus
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<LaporanAkunItem | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<LaporanAkunItem | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletingBusy, setDeletingBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    const { data: d, error: err, authError } = await panelFetch<LaporanAkunData>('/api/panel-admin/laporan-akun')
    if (authError) return
    if (err) setError(err)
    else if (d) setData(d)
  }, [])

  useEffect(() => {
    let alive = true
    load().finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [load])

  /** Filter kategori — kategori 'expired' dihitung dari masa berlaku (bukan status). */
  const matchesFilter = useCallback((it: LaporanAkunItem, f: FilterKey) => {
    if (f === 'semua') return true
    if (f === 'baru') return it.status === 'baru'
    if (f === 'aktif') return it.status === 'aktif' && (!it.expiredDate || new Date(it.expiredDate) > new Date())
    if (f === 'expired') return it.status !== 'ditolak' && !!it.expiredDate && new Date(it.expiredDate) <= new Date()
    return it.status === 'ditolak'
  }, [])

  const items = useMemo(() => {
    const src = data?.items ?? []
    const needle = q.trim().toLowerCase()
    return src.filter(it => {
      if (!matchesFilter(it, filter)) return false
      if (!needle) return true
      return (
        it.nama.toLowerCase().includes(needle) ||
        (it.username || '').toLowerCase().includes(needle) ||
        it.nomorHP.toLowerCase().includes(needle) ||
        it.email.toLowerCase().includes(needle)
      )
    })
  }, [data, filter, q, matchesFilter])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormOpen(true)
  }

  const openEdit = (it: LaporanAkunItem) => {
    setEditing(it)
    setForm({
      nama: it.nama,
      nomorHP: it.nomorHP,
      email: it.email || '',
      username: it.username || '',
      password: '', // kosong = tidak diubah
      role: ROLE_TINT[it.role] ? it.role : 'demo',
      status: STATUS_LABEL[it.status] ? it.status : 'baru',
      expiredDate: toInputDate(it.expiredDate),
      alamat: it.alamat || '',
      catatan: it.catatan || '',
    })
    setFormOpen(true)
  }

  const submitForm = async () => {
    if (!form.nama.trim()) { toast.error('Nama lengkap wajib diisi.'); return }
    if (!form.nomorHP.trim()) { toast.error('Nomor WhatsApp wajib diisi.'); return }
    if (form.password && form.password.length < 6) { toast.error('Password minimal 6 karakter.'); return }
    setSaving(true)
    const payload = {
      nama: form.nama.trim(),
      nomorHP: form.nomorHP.trim(),
      email: form.email.trim(),
      username: form.username.trim(),
      // password kosong saat ubah = tidak diganti
      password: form.password,
      role: form.role,
      status: form.status,
      expiredDate: form.expiredDate || null,
      alamat: form.alamat.trim(),
      catatan: form.catatan.trim(),
    }
    const { data: d, error: err, authError } = await panelFetch<{ success: boolean; message: string }>(
      editing ? `/api/panel-admin/laporan-akun/${editing.id}` : '/api/panel-admin/laporan-akun',
      {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    )
    setSaving(false)
    if (authError) return
    if (err) { toast.error(err); return }
    toast.success(d?.message || (editing ? 'Data akun diperbarui.' : 'Akun ditambahkan.'))
    setFormOpen(false)
    load()
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeletingBusy(true)
    const { data: d, error: err, authError } = await panelFetch<{ success: boolean; message: string }>(
      `/api/panel-admin/laporan-akun/${deleting.id}`,
      { method: 'DELETE' },
    )
    setDeletingBusy(false)
    if (authError) return
    if (err) { toast.error(err); return }
    toast.success(d?.message || 'Pendaftaran akun dihapus.')
    setDeleteOpen(false)
    setDeleting(null)
    load()
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-8">
      {/* Header halaman */}
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">Laporan Akun</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Daftar akun yang mendaftar — tambah manual, ubah data, atau hapus pendaftaran.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { setLoading(true); load().finally(() => setLoading(false)) }}
          aria-label="Muat ulang daftar akun"
          className="shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Muat Ulang</span>
        </Button>
      </header>

      {/* Toolbar: filter kategori + pencarian + tambah */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Filter kategori akun">
          {FILTERS.map(f => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              data-testid={`laporan-akun-filter-${f.key}`}
              onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${
                filter === f.key
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-card text-muted-foreground border-slate-200 dark:border-slate-700 hover:border-primary/40'
              }`}
            >
              {f.label}
              {data ? ` (${f.key === 'semua' ? data.counts.semua : data.counts[f.key]})` : ''}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Cari nama, username, HP, email…"
              aria-label="Cari akun"
              data-testid="laporan-akun-search"
              className="pl-8"
            />
          </div>
          <Button onClick={openCreate} data-testid="laporan-akun-add" className="shrink-0">
            <UserPlus className="w-4 h-4" />
            Tambah Akun
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-16 flex flex-col items-center gap-3 text-muted-foreground">
          <Inbox className="w-10 h-10" aria-hidden="true" />
          <p className="text-sm">
            {q.trim() ? 'Tidak ada akun yang cocok dengan pencarian.' : 'Tidak ada akun pada kategori ini.'}
          </p>
        </div>
      )}

      {/* Tabel (desktop) */}
      {!loading && items.length > 0 && (
        <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-card overflow-hidden">
          <div className="max-h-[28rem] overflow-y-auto scrollbar-thin" data-testid="laporan-akun-list">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Akun</th>
                  <th className="px-4 py-3 font-medium">Kontak</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Tgl Daftar</th>
                  <th className="px-4 py-3 font-medium">Masa Berlaku</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map(it => (
                  <tr key={it.id} className="hover:bg-muted/40" data-testid="laporan-akun-row">
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{it.nama}</div>
                      {it.username && <div className="text-xs text-muted-foreground">@{it.username}</div>}
                      {it.catatan && (
                        <div className="text-xs text-muted-foreground mt-0.5 max-w-[16rem] truncate" title={it.catatan}>
                          {it.catatan}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-foreground">{it.nomorHP}</div>
                      {it.email && <div className="text-xs text-muted-foreground">{it.email}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className={ROLE_TINT[it.role] || ''}>{roleLabel(it.role)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_TINT[it.status] || 'text-muted-foreground bg-muted'}`}>
                        {STATUS_LABEL[it.status] || it.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{fmtTanggal(it.createdAt)}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {it.expiredDate ? fmtTanggal(it.expiredDate) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost" size="icon"
                          onClick={() => openEdit(it)}
                          aria-label={`Ubah akun ${it.nama}`}
                          data-testid="laporan-akun-edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost" size="icon"
                          onClick={() => { setDeleting(it); setDeleteOpen(true) }}
                          aria-label={`Hapus pendaftaran ${it.nama}`}
                          data-testid="laporan-akun-delete"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {/* Kartu (mobile) */}
      {!loading && items.length > 0 && (
        <div className="md:hidden max-h-[28rem] overflow-y-auto scrollbar-thin space-y-3" data-testid="laporan-akun-list-mobile">
          {items.map(it => (
            <div
              key={it.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-card p-4 space-y-2"
              data-testid="laporan-akun-row"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate">{it.nama}</div>
                  {it.username && <div className="text-xs text-muted-foreground">@{it.username}</div>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button variant="ghost" size="icon" onClick={() => openEdit(it)} aria-label={`Ubah akun ${it.nama}`} data-testid="laporan-akun-edit">
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost" size="icon"
                    onClick={() => { setDeleting(it); setDeleteOpen(true) }}
                    aria-label={`Hapus pendaftaran ${it.nama}`}
                    data-testid="laporan-akun-delete"
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="secondary" className={ROLE_TINT[it.role] || ''}>{roleLabel(it.role)}</Badge>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_TINT[it.status] || 'text-muted-foreground bg-muted'}`}>
                  {STATUS_LABEL[it.status] || it.status}
                </span>
              </div>
              <div className="text-sm text-foreground">{it.nomorHP}</div>
              {it.email && <div className="text-xs text-muted-foreground">{it.email}</div>}
              <div className="text-xs text-muted-foreground">
                Daftar: {fmtTanggal(it.createdAt)} • Berlaku: {it.expiredDate ? fmtTanggal(it.expiredDate) : '—'}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dialog form Tambah/Ubah */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-lg" data-testid="laporan-akun-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" aria-hidden="true" />
              {editing ? 'Ubah Data Akun' : 'Tambah Akun Manual'}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? 'Perbarui data pendaftaran akun. Biarkan kolom password kosong bila tidak ingin menggantinya.'
                : 'Catat pendaftaran akun secara manual (mis. pendaftar lewat WhatsApp). Kolom bertanda * wajib.'}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="la-nama">Nama Lengkap *</Label>
              <Input
                id="la-nama" value={form.nama}
                onChange={e => setForm(f => ({ ...f, nama: e.target.value }))}
                placeholder="cth. Budi Santoso" data-testid="laporan-akun-field-nama"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="la-hp">Nomor WhatsApp *</Label>
              <Input
                id="la-hp" value={form.nomorHP}
                onChange={e => setForm(f => ({ ...f, nomorHP: e.target.value }))}
                placeholder="cth. 0812xxxxxxx" data-testid="laporan-akun-field-nomorhp"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="la-email">Email</Label>
              <Input
                id="la-email" type="email" value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                placeholder="nama@email.com" data-testid="laporan-akun-field-email"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="la-username">Username</Label>
              <Input
                id="la-username" value={form.username}
                onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
                placeholder="opsional" data-testid="laporan-akun-field-username"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="la-password">
                {editing ? 'Password (kosongkan bila tidak diubah)' : 'Password'}
              </Label>
              <Input
                id="la-password" type="password" value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                placeholder={editing ? '••••••' : 'minimal 6 karakter (opsional)'}
                data-testid="laporan-akun-field-password"
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="la-role">Role</Label>
              <select
                id="la-role" value={form.role}
                onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                data-testid="laporan-akun-field-role"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="demo">Demo</option>
                <option value="owner">Owner</option>
                <option value="user">User</option>
                <option value="pembeli">Pembeli</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="la-status">Status</Label>
              <select
                id="la-status" value={form.status}
                onChange={e => setForm(f => ({ ...f, status: e.target.value }))}
                data-testid="laporan-akun-field-status"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="baru">Baru (menunggu verifikasi)</option>
                <option value="aktif">Aktif</option>
                <option value="ditolak">Ditolak</option>
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="la-expired">Masa Berlaku</Label>
              <Input
                id="la-expired" type="date" value={form.expiredDate}
                onChange={e => setForm(f => ({ ...f, expiredDate: e.target.value }))}
                data-testid="laporan-akun-field-expired"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="la-alamat">Alamat</Label>
              <Textarea
                id="la-alamat" value={form.alamat}
                onChange={e => setForm(f => ({ ...f, alamat: e.target.value }))}
                placeholder="opsional" rows={2} data-testid="laporan-akun-field-alamat"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="la-catatan">Catatan</Label>
              <Textarea
                id="la-catatan" value={form.catatan}
                onChange={e => setForm(f => ({ ...f, catatan: e.target.value }))}
                placeholder="opsional — cth. pendaftar via WhatsApp, info paket, dll."
                rows={2} data-testid="laporan-akun-field-catatan"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Batal</Button>
            <Button onClick={submitForm} disabled={saving} data-testid="laporan-akun-save">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Simpan Perubahan' : 'Simpan Akun'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog konfirmasi hapus */}
      <Dialog open={deleteOpen} onOpenChange={open => { setDeleteOpen(open); if (!open) setDeleting(null) }}>
        <DialogContent className="sm:max-w-md" data-testid="laporan-akun-delete-dialog">
          <DialogHeader>
            <DialogTitle>Hapus Pendaftaran Akun?</DialogTitle>
            <DialogDescription>
              Pendaftaran <span className="font-medium text-foreground">{deleting?.nama}</span>
              {deleting?.username ? ` (@${deleting.username})` : ''} akan dihapus dari daftar.
              {deleting?.terhubungPengguna
                ? ' Akun ini sudah terhubung ke Pengguna sistem — data Pengguna tidak ikut dihapus.'
                : ' Tindakan ini tidak bisa dibatalkan.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setDeleteOpen(false); setDeleting(null) }} disabled={deletingBusy}>
              Batal
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deletingBusy} data-testid="laporan-akun-confirm-delete">
              {deletingBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Ya, Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
