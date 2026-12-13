'use client'

/**
 * Phone Book — halaman daftar pelanggan REALTIME yang dibuka dari tombol
 * "Phone Book" di popup Tambah/Edit Pelanggan (customer-form-dialog.tsx).
 *
 * Perilaku (permintaan owner):
 * - Di mobile phone, klik tombol Phone Book → HALAMAN phone book layar penuh
 *   muncul (bukan picker bawaan OS) berisi daftar pelanggan tersimpan.
 * - REALTIME: data dimuat saat dibuka + refresh otomatis saat ada event
 *   data-change 'customers' (socket.io antar perangkat lewat RealtimeDataSync,
 *   BroadcastChannel antar tab) + polling ringan (fallback, hanya saat
 *   halaman tampak) + refresh saat tab kembali visible/focus — pola sama
 *   dengan panel admin (useLiveData + LiveIndicator). Waktu sinkron terakhir
 *   tampil di header.
 * - Ketuk kontak → Nama & Telepon terisi ke form popup pemanggil.
 * - Pencarian instan (nama / kode / nomor) — filter client-side.
 * - Chrome Android: tombol "Ambil dari Kontak HP…" (footer) membuka halaman
 *   "Kontak HP" DGN TAMPILAN SAMA PERSIS seperti phone book (header tombol
 *   kembali, pencarian instan, daftar bergaya identik) — kontak yang diambil
 *   lewat Web Contact Picker API langsung tampil di daftar tsb, ketuk kontak
 *   utk mengisi form; bisa pilih beberapa kontak sekaligus & tambah lagi.
 *
 * Endpoint: GET /api/customers?phonebook=1 — payload ringan (id, code, name,
 * phone, tanpa perhitungan invoiceCount) + `nocache` agar SELALU segar dari
 * server (realtime, tidak tersandung smart-cache 10 menit).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  BookUser,
  Phone,
  RefreshCw,
  Search,
  Smartphone,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/client'
import { onDataChange } from '@/lib/data-sync'
import { useLiveData } from '@/hooks/use-live-data'
import { LiveIndicator } from '@/app/panel-admin/live-indicator'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'

/* ==== Web Contact Picker API (Chrome Android) — tipe mini ==== */
interface PickerContact {
  name?: string[]
  tel?: string[]
}
interface ContactsManager {
  select(properties: string[], options?: { multiple?: boolean }): Promise<PickerContact[]>
}
type NavigatorWithContacts = Navigator & { contacts?: ContactsManager }

/** Baris ringan dari GET /api/customers?phonebook=1 */
interface RawPhoneBookRow {
  id: string
  code?: string | null
  name: string
  phone?: string | null
}

export interface PhoneBookContact {
  id: string
  code: string
  name: string
  phone: string | null
}

/** Kontak yang dipilih user — dipakai pengisi form popup pemanggil. */
export interface PhoneBookPick {
  name: string
  phone: string
}

interface PhoneBookDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dipanggil saat kontak dipilih (daftar / kontak HP) — form diisi pemanggil. */
  onPick: (contact: PhoneBookPick) => void
}

/** Interval polling fallback realtime (hanya jalan saat halaman open & visible). */
const POLL_INTERVAL_MS = 15_000

export function PhoneBookDialog({ open, onOpenChange, onPick }: PhoneBookDialogProps) {
  // null = belum ada data (skeleton); [] = sudah termuat tapi kosong
  const [contacts, setContacts] = useState<PhoneBookContact[] | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  // Spin ikon refresh hanya utk refresh manual — polling senyap tidak memutar.
  const [refreshing, setRefreshing] = useState(false)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  // Chrome Android: Web Contact Picker API tersedia.
  const [pickable, setPickable] = useState(false)
  // Dua "halaman" dalam dialog yang sama: daftar pelanggan & kontak dari HP.
  // Halaman "Kontak HP" pakai tampilan yang sama persis dengan phone book.
  const [view, setView] = useState<'pelanggan' | 'kontak-hp'>('pelanggan')
  // Kontak yang diambil dari HP (Web Contact Picker) — tampil dengan gaya
  // daftar yang sama (avatar inisial, nama, telepon) di halaman "Kontak HP".
  const [deviceContacts, setDeviceContacts] = useState<PhoneBookContact[]>([])

  /** Muat daftar pelanggan — SELALU network (?nocache), tidak pernah dari cache. */
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setRefreshing(true)
    try {
      const rows = await apiFetch<RawPhoneBookRow[]>('/api/customers?phonebook=1&nocache=1')
      setContacts(
        rows.map((r) => ({ id: r.id, code: r.code ?? '', name: r.name, phone: r.phone ?? null }))
      )
      setError('')
      setUpdatedAt(new Date())
    } catch (e) {
      // Gagal refresh pendulum: jangan musnah daftar yang sudah tampil —
      // error penuh hanya bila belum ada data sama sekali.
      if (e instanceof Error) setError(e.message)
    } finally {
      if (!opts?.silent) setRefreshing(false)
    }
  }, [])

  // Muat ulang saat halaman dibuka + reset pencarian & halaman Kontak HP.
  useEffect(() => {
    if (!open) return
    setQuery('')
    setView('pelanggan')
    setDeviceContacts([])
    void load()
  }, [open, load])

  // REALTIME instant: event data-change 'customers' (socket antar perangkat
  // via RealtimeDataSync, BroadcastChannel antar tab) → segarkan seketika.
  useEffect(() => {
    if (!open) return
    return onDataChange(['customers'], () => {
      void load({ silent: true })
    })
  }, [open, load])

  // Polling fallback + refresh saat visible/focus (hemat kuota: hanya saat open).
  useLiveData({ load, intervalMs: POLL_INTERVAL_MS, enabled: open })

  // Deteksi dukungan Contact Picker tiap halaman dibuka.
  useEffect(() => {
    if (!open) return
    setPickable(
      typeof (navigator as NavigatorWithContacts).contacts?.select === 'function'
    )
  }, [open])

  /** Pilih kontak dari daftar → isi form popup + tutup halaman. */
  const choose = (c: PhoneBookContact, source: 'phonebook' | 'hp' = 'phonebook') => {
    if (!c.name && !c.phone) {
      toast.error('Kontak tidak memiliki nama / nomor telepon')
      return
    }
    toast.success(
      source === 'hp'
        ? 'Nama & Telepon terisi dari Kontak HP — silakan koreksi bila perlu'
        : 'Nama & Telepon terisi dari Phone Book — silakan koreksi bila perlu'
    )
    onPick({ name: c.name, phone: c.phone ?? '' })
    onOpenChange(false)
  }

  /** Ambil kontak dari phone book HP (Web Contact Picker API, Chrome Android).
   * Kontak yang dipilih TIDAK langsung mengisi form — tampil dulu di daftar
   * halaman "Kontak HP" (gaya sama seperti phone book), user ketuk utk mengisi. */
  const pickFromDevice = async () => {
    const contactsApi = (navigator as NavigatorWithContacts).contacts
    if (!contactsApi?.select) {
      toast.error('Perangkat tidak mendukung pemilih kontak')
      return
    }
    try {
      const picked = await contactsApi.select(['name', 'tel'], { multiple: true })
      // User menutup picker tanpa memilih — biarkan halaman apa adanya.
      if (!picked || picked.length === 0) return
      const mapped: PhoneBookContact[] = picked.map((p, i) => ({
        id: `hp-${Date.now()}-${i}`,
        code: '',
        name: p?.name?.[0]?.trim() ?? '',
        phone: p?.tel?.[0]?.trim() || null,
      }))
      // Gabungkan ke daftar (hindari dobel) — tampil bergaya phone book.
      setDeviceContacts((prev) => {
        const seen = new Set(prev.map((c) => `${c.name}|${c.phone ?? ''}`))
        const added = mapped.filter(
          (m) => (m.name || m.phone) && !seen.has(`${m.name}|${m.phone ?? ''}`)
        )
        return added.length > 0 ? [...prev, ...added] : prev
      })
    } catch (e) {
      // User membatalkan picker bawaan HP — bukan error.
      if (e instanceof DOMException && e.name === 'AbortError') return
      toast.error('Gagal mengambil kontak dari phone book')
    }
  }

  /** Buka halaman "Kontak HP" (tampilan sama seperti phone book) + langsung
   * tampilkan picker HP — alur cepat seperti dulu, user langsung memilih. */
  const openKontakHp = () => {
    setQuery('')
    setView('kontak-hp')
    void pickFromDevice()
  }

  // Pencarian kontak HP — client-side, pola sama dengan daftar pelanggan.
  const deviceFiltered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return deviceContacts
    return deviceContacts.filter(
      (c) => `${c.name} ${c.phone ?? ''}`.toLowerCase().includes(q)
    )
  }, [deviceContacts, query])

  // Pencarian instan client-side: nama / kode / nomor.
  const filtered = useMemo(() => {
    if (!contacts) return []
    const q = query.trim().toLowerCase()
    if (!q) return contacts
    return contacts.filter((c) =>
      `${c.name} ${c.code} ${c.phone ?? ''}`.toLowerCase().includes(q)
    )
  }, [contacts, query])

  const isKontakHp = view === 'kontak-hp'

  /** Baris kontak — gaya identik utk pelanggan (badge kode) & kontak HP
   * (badge "HP"); ketuk → isi form. */
  const contactRow = (c: PhoneBookContact, source: 'phonebook' | 'hp') => (
    <button
      key={c.id}
      type="button"
      onClick={() => choose(c, source)}
      className="flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors hover:bg-accent/50 active:bg-accent"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
        {c.name ? c.name.trim().charAt(0).toUpperCase() : '?'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">
            {c.name || (source === 'hp' ? '(Tanpa nama)' : '')}
          </span>
          {source === 'phonebook' && c.code && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {c.code}
            </span>
          )}
          {source === 'hp' && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              HP
            </span>
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Phone className="h-3 w-3 shrink-0" />
          {c.phone ? c.phone : 'Tanpa nomor telepon'}
        </span>
      </span>
    </button>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-label={isKontakHp ? 'Kontak HP' : 'Phone Book'}
        showCloseButton={false}
        className="left-0 top-0 flex h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-none border-0 p-0 translate-x-0 translate-y-0 shadow-lg sm:left-1/2 sm:top-1/2 sm:h-[min(88dvh,660px)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border"
      >
        {/* Header halaman: back + judul (+ indikator Live realtime di phone book).
            Tampilan identik utk kedua halaman — "Kontak HP" ganti judul & deskripsi. */}
        <div className="flex items-center gap-2 border-b bg-card px-2 py-2 sm:px-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-10 w-10 shrink-0 rounded-full"
            onClick={() =>
              isKontakHp ? setView('pelanggan') : onOpenChange(false)
            }
            aria-label={
              isKontakHp
                ? 'Kembali ke daftar pelanggan'
                : 'Kembali ke form pelanggan'
            }
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            {isKontakHp ? (
              <>
                <DialogTitle className="text-base font-semibold leading-tight">
                  Kontak HP
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs leading-snug">
                  Kontak dari perangkat — ketuk kontak untuk mengisi form.
                </DialogDescription>
              </>
            ) : (
              <>
                <DialogTitle className="text-base font-semibold leading-tight">
                  Phone Book
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs leading-snug">
                  Daftar pelanggan realtime — ketuk kontak untuk mengisi form.
                </DialogDescription>
              </>
            )}
          </div>
          {!isKontakHp && (
            <LiveIndicator lastUpdated={updatedAt} className="shrink-0 pr-1" />
          )}
        </div>

        {/* Pencarian (+ refresh manual di halaman phone book) — gaya sama */}
        <div className="flex items-center gap-2 border-b bg-background px-3 py-2 sm:px-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / kode / nomor…"
              aria-label={
                isKontakHp
                  ? 'Cari kontak dari HP'
                  : 'Cari kontak phone book'
              }
              inputMode="search"
              className="h-10 pl-9 text-base sm:text-sm"
            />
          </div>
          {!isKontakHp && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0"
              onClick={() => void load()}
              disabled={refreshing}
              aria-label="Segarkan daftar"
            >
              <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            </Button>
          )}
        </div>

        {/* Baris meta: jumlah kontak — gaya sama utk kedua halaman */}
        <div className="border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground">
          {isKontakHp
            ? query.trim()
              ? `${deviceFiltered.length} dari ${deviceContacts.length} kontak HP`
              : `${deviceContacts.length} kontak HP`
            : contacts === null
              ? 'Memuat…'
              : query.trim()
                ? `${filtered.length} dari ${contacts.length} kontak`
                : `${contacts.length} kontak`}
        </div>

        {/* Daftar kontak — scroll — gaya identik utk kedua halaman */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!isKontakHp && (
            <>
              {contacts === null && !error && (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-lg border p-3">
                      <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-4 w-3/5" />
                        <Skeleton className="h-3 w-2/5" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {contacts === null && error && (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <AlertTriangle className="h-10 w-10 text-destructive" />
                  <p className="text-sm text-muted-foreground">
                    Gagal memuat phone book: {error}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => void load()}
                  >
                    <RefreshCw className="mr-2 h-4 w-4" />
                    Coba Lagi
                  </Button>
                </div>
              )}

              {contacts !== null && contacts.length === 0 && (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <BookUser className="h-10 w-10 text-muted-foreground" />
                  <p className="text-sm font-medium">Belum ada pelanggan</p>
                  <p className="text-xs text-muted-foreground">
                    Pelanggan yang tersimpan akan muncul di sini secara realtime.
                  </p>
                </div>
              )}

              {contacts !== null && contacts.length > 0 && filtered.length === 0 && (
                <div className="flex flex-col items-center gap-3 p-8 text-center">
                  <Search className="h-10 w-10 text-muted-foreground" />
                  <p className="text-sm font-medium">Tidak ada hasil</p>
                  <p className="text-xs text-muted-foreground">
                    Tidak ada kontak yang cocok dengan &quot;{query.trim()}&quot;.
                  </p>
                </div>
              )}

              {contacts !== null &&
                filtered.map((c) => contactRow(c, 'phonebook'))}
            </>
          )}

          {isKontakHp && deviceContacts.length === 0 && (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <Smartphone className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-medium">Belum ada kontak dipilih</p>
              <p className="text-xs text-muted-foreground">
                Ketuk tombol di bawah untuk mengambil kontak dari HP — kontak yang dipilih tampil di sini dengan gaya sama seperti Phone Book.
              </p>
            </div>
          )}

          {isKontakHp && deviceContacts.length > 0 && deviceFiltered.length === 0 && (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <Search className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-medium">Tidak ada hasil</p>
              <p className="text-xs text-muted-foreground">
                Tidak ada kontak HP yang cocok dengan &quot;{query.trim()}&quot;.
              </p>
            </div>
          )}

          {isKontakHp &&
            deviceFiltered.map((c) => contactRow(c, 'hp'))}
        </div>

        {/* Footer: tombol kontak HP — gaya sama, teks menyesuaikan halaman.
            Halaman "Kontak HP" selalu punya tombol utk menambah kontak lagi. */}
        {(isKontakHp || pickable) && (
          <div className="border-t bg-card p-3 sm:p-4">
            {isKontakHp ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] w-full"
                onClick={() => void pickFromDevice()}
                disabled={!pickable}
              >
                <Smartphone className="mr-2 h-4 w-4" />
                Pilih Kontak HP…
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] w-full"
                onClick={openKontakHp}
              >
                <Smartphone className="mr-2 h-4 w-4" />
                Ambil dari Kontak HP…
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
