'use client'

/**
 * Dialog Tambah / Edit Pelanggan — diekstrak UTUH dari Master Pelanggan
 * (components/views/customers-view.tsx) supaya popup "tambah pelanggan" yang
 * SAMA PERSIS bisa dipakai halaman lain, mis. tombol "Tambah Customer" di
 * halaman Buat Invoice. Isi & perilaku identik: kode otomatis (preview via
 * /api/customers/next-code), nama *, telepon, email, alamat, catatan, status
 * aktif (edit saja), validasi & toast sama. Save tetap via apiFetch
 * /api/customers (POST/PUT).
 *
 * Mobile: tombol "Phone Book" SELALU tampil (semua perangkat) — membuka
 * HALAMAN phone book realtime (PhoneBookDialog) berisi daftar pelanggan
 * tersimpan yang selalu segar (socket realtime + polling ringan); ketuk
 * kontak → nama + nomor telepon terisi otomatis. Di Chrome Android tersedia
 * pula tombol "Ambil dari Kontak HP…" DI DALAM halaman phone book tsb —
 * membuka halaman "Kontak HP" dengan TAMPILAN SAMA seperti phone book
 * (pencarian + daftar bergaya identik) berisi kontak yang diambil dari
 * perangkat (Web Contact Picker API). Kolom tetap bisa diketik/diedit
 * manual kapan saja.
 *
 * Layout KOMPAK fit-to-mobile: kode otomatis cukup di baris deskripsi
 * (tanpa field disabled), Telepon+Email sejajar 1 baris, tombol Batal &
 * Simpan sejajar, gap/padding rapat — popup muat di layar HP tanpa
 * digulir (fallback scroll tetap ada utk layar sangat pendek).
 */

import { useEffect, useState } from 'react'
import { BookUser } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/client'
import { notifyDataChange } from '@/lib/data-sync'
import type { Customer } from '@/lib/types'
import {
  PhoneBookDialog,
  type PhoneBookPick,
} from '@/components/views/phone-book-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

function errText(e: unknown): string {
  return e instanceof Error ? e.message : 'Terjadi kesalahan'
}

/**
 * True bila respons berasal dari antrian offline (respons sintetis
 * { ok: true, offlineQueued: true }) — data BELUM sampai database, hanya
 * masuk antrian sinkronisasi di perangkat. Toast harus jujur: jangan
 * bilang "berhasil ditambahkan" seolah sudah tersimpan di server.
 */
function isOfflineQueued(d: unknown): boolean {
  return (
    !!d &&
    typeof d === 'object' &&
    (d as { offlineQueued?: boolean }).offlineQueued === true
  )
}

/**
 * Respons API /api/customers (POST & PUT) berupa OBJEK customer LANGSUNG
 * (bukan dibungkus { customer }). Bentuk bungusan lama tetap ditoleransi.
 */
function unwrapCustomer(data: unknown): Customer | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Partial<Customer> & { customer?: Partial<Customer> }
  const c = d.customer ?? d
  return c.id && c.name
    ? (c as Customer)
    : null
}

/** Ringkasan pelanggan yang berhasil disimpan (dikirim ke onSaved). */
export interface CustomerFormSavedCustomer {
  id: string
  code: string
  name: string
  phone: string | null
  email: string | null
  address: string | null
}

interface CustomerFormState {
  name: string
  phone: string
  email: string
  address: string
  notes: string
  isActive: boolean
}

const EMPTY_FORM: CustomerFormState = {
  name: '', phone: '', email: '', address: '', notes: '', isActive: true,
}

interface CustomerFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Pelanggan yang diedit (mode edit) — null/undefined saat tambah */
  editing?: Customer | null
  /** Dipanggil setelah pelanggan berhasil disimpan (data hasil save) */
  onSaved?: (customer: CustomerFormSavedCustomer | null) => void
}

export function CustomerFormDialog({
  open,
  onOpenChange,
  editing = null,
  onSaved,
}: CustomerFormDialogProps) {
  const [form, setForm] = useState<CustomerFormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  // Preview kode otomatis (mis. "CUST-006") untuk dialog Tambah.
  const [nextCode, setNextCode] = useState('')
  // Halaman Phone Book realtime (dibuka dari tombol "Phone Book").
  const [phoneBookOpen, setPhoneBookOpen] = useState(false)

  // Isi form setiap kali dialog dibuka — replika openCreate/openEdit di
  // customers-view (sama persis). Mode tambah juga memuat preview kode
  // berikutnya; jika gagal, biarkan senyap (placeholder saja).
  useEffect(() => {
    if (!open) {
      // Popup tertutup → pastikan halaman Phone Book ikut tertutup (defensif).
      setPhoneBookOpen(false)
      return
    }
    if (editing) {
      setForm({
        name: editing.name,
        phone: editing.phone ?? '',
        email: editing.email ?? '',
        address: editing.address ?? '',
        notes: editing.notes ?? '',
        isActive: editing.isActive,
      })
    } else {
      setForm(EMPTY_FORM)
      setNextCode('')
      apiFetch<{ code: string }>('/api/customers/next-code')
        .then((d) => setNextCode(d.code))
        .catch(() => {})
    }
  }, [open, editing])

  /** Kontak dipilih di halaman Phone Book (daftar / kontak HP) → isi form. */
  const applyPicked = (c: PhoneBookPick) => {
    setForm((f) => ({
      ...f,
      name: c.name || f.name,
      phone: c.phone || f.phone,
    }))
  }

  const handleSave = async () => {
    if (saving) return // cegah dobel submit (klik ganda / Enter)
    if (!form.name.trim()) {
      toast.error('Nama pelanggan wajib diisi')
      return
    }
    setSaving(true)
    try {
      const body = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
        ...(editing ? { isActive: form.isActive } : {}),
      }
      let saved: CustomerFormSavedCustomer | null = null
      if (editing) {
        const data = await apiFetch<unknown>(`/api/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
        if (isOfflineQueued(data)) {
          toast.info(
            'Koneksi terputus — perubahan disimpan di perangkat dan otomatis tersinkron ke database saat online'
          )
        } else {
          toast.success('Pelanggan berhasil diperbarui')
        }
        const c = isOfflineQueued(data) ? null : unwrapCustomer(data)
        saved = c
          ? { id: c.id, code: c.code, name: c.name, phone: c.phone, email: c.email, address: c.address }
          : null
      } else {
        const data = await apiFetch<unknown>('/api/customers', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        if (isOfflineQueued(data)) {
          toast.info(
            'Koneksi terputus — pelanggan disimpan di perangkat dan otomatis tersinkron ke database (Master Customer) saat online'
          )
        } else {
          toast.success('Pelanggan berhasil ditambahkan')
        }
        const c = isOfflineQueued(data) ? null : unwrapCustomer(data)
        saved = c
          ? { id: c.id, code: c.code, name: c.name, phone: c.phone, email: c.email, address: c.address }
          : null
      }
      // Invalidasi smart-cache 'customers' (tab ini + tab lain) supaya halaman
      // Master Customer & dropdown customer di halaman lain memuat data segar
      // (tanpa ini daftar master bisa menampilkan cache basi hingga 10 menit
      // — customer baru terlihat "tidak masuk" padahal sudah tersimpan).
      notifyDataChange('customers')
      onOpenChange(false)
      onSaved?.(saved)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto overscroll-contain p-4 sm:gap-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg">
            {editing ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {editing
              ? `Kode ${editing.code} — perbarui data pelanggan.`
              : nextCode
                ? `Kode otomatis: ${nextCode}`
                : 'Kode pelanggan dibuat otomatis oleh sistem.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3 sm:gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void handleSave()
          }}
        >
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] w-full border-dashed"
            onClick={() => setPhoneBookOpen(true)}
            disabled={saving}
            aria-haspopup="dialog"
          >
            <BookUser className="mr-2 h-4 w-4" />
            Phone Book
          </Button>
          <div className="grid gap-1">
            <Label htmlFor="cust-name">Nama <span className="text-destructive">*</span></Label>
            <Input
              id="cust-name"
              name="name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nama pelanggan / toko"
              autoComplete="name"
              className="text-base sm:text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <div className="grid gap-1">
              <Label htmlFor="cust-phone">Telepon</Label>
              <Input
                id="cust-phone"
                name="tel"
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="08xxxxxxxxxx"
                autoComplete="tel"
                className="text-base sm:text-sm"
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="cust-email">Email</Label>
              <Input
                id="cust-email"
                name="email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="nama@email.com"
                autoComplete="off"
                className="text-base sm:text-sm"
              />
            </div>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cust-address">Alamat</Label>
            <Textarea
              id="cust-address"
              name="address"
              rows={2}
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Alamat lengkap pelanggan"
              className="text-base sm:text-sm"
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cust-notes">Catatan</Label>
            <Textarea
              id="cust-notes"
              name="notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Catatan tambahan (opsional)"
              className="text-base sm:text-sm"
            />
          </div>
          {editing && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 p-3">
              <div>
                <Label htmlFor="cust-active">Status Aktif</Label>
                <p className="text-xs text-muted-foreground">Nonaktif = tidak muncul saat buat invoice.</p>
              </div>
              <Switch
                id="cust-active"
                checked={form.isActive}
                onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
                className="data-[state=checked]:bg-emerald-600"
              />
            </div>
          )}
        </form>
        <DialogFooter className="flex-row gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="min-h-[44px] flex-1 sm:flex-none"
          >
            Batal
          </Button>
          <Button
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-[44px] flex-1 bg-emerald-600 hover:bg-emerald-700 sm:flex-none"
          >
            {saving ? 'Menyimpan…' : 'Simpan'}
          </Button>
        </DialogFooter>
      </DialogContent>

      {/* Halaman Phone Book realtime — layar penuh di HP, daftar pelanggan
          tersimpan; ketuk kontak mengisi Nama & Telepon form di atas. */}
      <PhoneBookDialog
        open={phoneBookOpen}
        onOpenChange={setPhoneBookOpen}
        onPick={applyPicked}
      />
    </Dialog>
  )
}
