'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, CalendarClock, CheckCheck, ChevronDown, Info, ShieldAlert, Trash2, UserPlus, Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'
import { authFetch } from '@/lib/auth-fetch'
import { useLanguage } from '@/contexts/language-context'
import { startNavigation } from '@/components/navigation-progress'
import { playNotifSound, unlockAudioOnInteraction } from '@/lib/notif-sound'
import { subscribeRealtime } from '@/lib/realtime-client'
import { isSecurityNotifType } from '@/lib/security-notif'
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

interface Registration {
  id: string
  nama: string
  email: string
  nomorHP: string
  username: string | null
  role: string
  createdAt: string
}

interface DbNotification {
  id: string
  title: string
  body: string
  type: string // registration | subscription | payment | system | info
  link: string
  isRead: boolean
  readAt: string | null
  createdAt: string
}

interface NotifResponse {
  count: number
  newCount: number
  registrations: Registration[]
}

interface ListResponse {
  notifications: DbNotification[]
  unreadCount: number
  hasMore: boolean
  total: number
}

const STORAGE_KEY = 'notif-reg-last-seen'
const MUTE_KEY = 'notif-sound-muted'
const POLL_INTERVAL = 90_000 // fallback ringan badge — realtime socket adalah jalur utama (hemat kuota). v338: 45s→90s + hanya saat tab terlihat & online (permintaan owner D.3/D.6)
const PAGE_SIZE = 15

// Filter tanggal riwayat pendaftaran (client-side, tanpa query DB tambahan)
type RegDateFilter = 'all' | 'today' | '7d' | '30d'
const REG_FILTER_MS: Record<Exclude<RegDateFilter, 'all'>, number> = {
  today: 1 * 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

function formatDateTime(dateStr: string, lang: 'id' | 'en'): string {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString(lang === 'en' ? 'en-GB' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

type NotifCategory = 'registration' | 'subscription' | 'security' | 'system'

function categoryOf(type: string): NotifCategory {
  if (type === 'registration') return 'registration'
  if (type === 'subscription') return 'subscription'
  // Keamanan (login 1 perangkat): percobaan login perangkat lain, perangkat
  // baru terdaftar, sesi dicabut/reset — tampil merah dengan ikon perisai.
  if (isSecurityNotifType(type)) return 'security'
  return 'system'
}

interface NotificationBellProps {
  role?: string
  className?: string
}

/**
 * NotificationBell — PUSAT NOTIFIKASI (ikon lonceng di header):
 *
 * - PERMINTAAN OWNER: ikon ini HANYA untuk admin/superadmin/manager.
 *   Role pelanggan (user/demo) tidak merender ikon ini — mereka cukup SATU
 *   ikon notifikasi (CustomerNotificationBell) supaya header tidak dobel.
 * - Badge merah = pendaftaran baru belum dilihat (admin) + notifikasi DB
 *   belum dibaca.
 * - Daftar notifikasi DB flat (tanggal & waktu) — TANPA tab kategori.
 *   PERMINTAAN USER: semua tab kategori (Semua/Pendaftaran/Langganan/Sistem)
 *   DIHAPUS dari popup Pusat Notifikasi.
 * - PERMINTAAN OWNER: daftar HANYA menampilkan notifikasi belum dibaca —
 *   begitu dibaca (diklik) notif hilang otomatis dari daftar; data tetap
 *   tersimpan di DB (tidak dihapus permanen).
 * - PERMINTAAN OWNER (baru): tombol delete kembali tersedia — ikon tempat
 *   sampah per baris (hapus 1 notifikasi tanpa membuka link) + "Hapus
 *   Semua" di header dengan dialog konfirmasi (menghapus permanen semua
 *   notifikasi dalam scope, termasuk riwayat yang sudah dibaca).
 * - Admin/superadmin tetap melihat daftar pendaftaran akun (CalonPembeli
 *   status "baru") di bagian atas — read state via localStorage timestamp.
 * - Popup & suara realtime ditangani NotificationPopupHost (tidak dobel di sini).
 */
export function NotificationBell({ role, className }: NotificationBellProps) {
  const router = useRouter()
  const { t, language } = useLanguage()
  const [data, setData] = useState<NotifResponse | null>(null)
  const [list, setList] = useState<ListResponse | null>(null)
  const [listPage, setListPage] = useState(1)
  const [open, setOpen] = useState(false)
  const [lastSeen, setLastSeen] = useState<string | null | undefined>(undefined) // undefined = not loaded yet
  const [muted, setMuted] = useState<boolean | undefined>(undefined) // undefined = not loaded
  const [regFilter, setRegFilter] = useState<RegDateFilter>('all')

  const isAdmin = role === 'admin' || role === 'superadmin'
  const isAdminChecked = !!role
  // PERMINTAAN OWNER: role pelanggan (user/demo) tidak menampilkan Pusat
  // Notifikasi — cukup satu ikon (CustomerNotificationBell). Admin/superadmin/
  // manager tetap melihat ikon ini.
  const isCustomerRole = role === 'user' || role === 'demo'
  const showBell = isAdminChecked && !isCustomerRole

  // Load lastSeen + muted from localStorage (client-only)
  useEffect(() => {
    if (!showBell) return
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      setLastSeen(isAdmin ? stored : null)
      const mutedStored = localStorage.getItem(MUTE_KEY) === '1'
      setMuted(mutedStored)
    } catch {
      setLastSeen(null)
      setMuted(false)
    }
    // Unlock audio on first user interaction (browser autoplay policy)
    unlockAudioOnInteraction()
  }, [isAdmin, showBell])

  // Badge & riwayat pendaftaran — fallback ringan bila realtime socket
  // tidak tersedia. SUARA tidak dibunyikan di sini: ringtone pendaftaran
  // dimiliki NotificationPopupHost (event-driven realtime) supaya TIDAK
  // PERNAH bunyi ganda antara jalur socket & jalur polling.
  const fetchData = useCallback(async () => {
    if (!isAdmin || lastSeen === undefined || muted === undefined) return
    try {
      const res = await authFetch(`/api/notifications/registrations${lastSeen ? `?since=${encodeURIComponent(lastSeen)}` : ''}`)
      if (!res.ok) return
      const json: NotifResponse = await res.json()
      setData(json)
    } catch {
      // silent fail
    }
  }, [isAdmin, lastSeen, muted])

  const fetchList = useCallback(async (page: number, append: boolean) => {
    try {
      // ?unread=1 — PERMINTAAN OWNER: pusat notifikasi hanya menampilkan yang BELUM dibaca;
      // begitu notif dibaca (klik / tandai semua), notif itu hilang otomatis dari daftar.
      // ?exclude=registration — PERMINTAAN OWNER: pendaftaran akun baru tampil SEKALI
      // saja di pusat notifikasi (lewat seksi "Pendaftaran" di atas); baris DB
      // type=registration dieksklusi dr daftar & badge agar tidak dobel.
      const res = await authFetch(`/api/notifications?page=${page}&take=${PAGE_SIZE}&unread=1&exclude=registration`)
      if (!res.ok) return
      const json: ListResponse = await res.json()
      setList((prev) =>
        append && prev
          ? {
              notifications: [...prev.notifications, ...json.notifications],
              unreadCount: json.unreadCount,
              hasMore: json.hasMore,
              total: json.total,
            }
          : json
      )
    } catch {
      // silent fail
    }
  }, [])

  // Initial fetch + polling — only after lastSeen is loaded.
  // Re-fetches immediately whenever lastSeen changes (e.g. after marking as read).
  useEffect(() => {
    if (!showBell || lastSeen === undefined) return
    fetchData()
    fetchList(1, false)
    setListPage(1)
    // v338 HEMAT KUOTA: poll HANYA saat tab terlihat & online — tab latar /
    // internet mati = NOL request (SW cache menyajikan data offline).
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      fetchData()
    }, POLL_INTERVAL)
    return () => clearInterval(timer)
  }, [showBell, lastSeen, fetchData, fetchList])

  // REALTIME — socket.io push (mini-services/notif-service).
  // Popup in-app + suara ditangani NotificationPopupHost; di sini cukup
  // muat ulang badge & daftar agar angka selalu segar.
  useEffect(() => {
    if (!showBell || lastSeen === undefined || muted === undefined) return
    const unsubscribe = subscribeRealtime(() => {
      fetchData()
      fetchList(1, false)
      setListPage(1)
    })
    return unsubscribe
  }, [showBell, lastSeen, muted, fetchData, fetchList])

  // Mark all as read when popover CLOSES — registration items yang sudah
  // dilihat hilang dari daftar pada poll berikutnya (behavior existing).
  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (!next && isAdmin) {
      const now = new Date().toISOString()
      try {
        localStorage.setItem(STORAGE_KEY, now)
        setLastSeen(now)
      } catch {
        // ignore
      }
    }
    if (next) {
      // Segarkan riwayat setiap kali dibuka
      fetchList(1, false)
      setListPage(1)
    }
  }

  const handleItemClick = (reg: Registration) => {
    setOpen(false)
    startNavigation()
    window.dispatchEvent(new CustomEvent('navigation-start'))
    // TASK 162 (owner, terbaru): klik item pendaftaran di Pusat Notifikasi →
    // halaman VERIFIKASI AKUN yang benar (Panel Admin → Pelanggan → Akun Baru)
    // dengan ?verifikasi=<id> agar baris pendaftar langsung di-highlight —
    // BUKAN tab pembayaran (tempat verifikasi bukti bayar, bukan akun).
    router.push(`/panel-admin?tab=pelanggan&sub=baru&verifikasi=${encodeURIComponent(reg.id)}`)
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    try {
      localStorage.setItem(MUTE_KEY, next ? '1' : '0')
      window.dispatchEvent(new CustomEvent('ds-notif-settings-changed'))
    } catch {
      // ignore
    }
    if (!next) {
      playNotifSound('info')
    }
  }

  const handleNotifClick = async (n: DbNotification) => {
    if (!n.isRead) {
      // Optimistis: HAPUS dari daftar lalu tandai dibaca di server (fire & forget) —
      // notif yang dibaca hilang otomatis dari pusat notifikasi (permintaan owner).
      setList((prev) =>
        prev
          ? {
              ...prev,
              unreadCount: Math.max(0, prev.unreadCount - 1),
              notifications: prev.notifications.filter((x) => x.id !== n.id),
            }
          : prev
      )
      authFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: n.id }),
      }).catch(() => {})
    }
    setOpen(false)
    if (n.link) {
      startNavigation()
      window.dispatchEvent(new CustomEvent('navigation-start'))
      router.push(n.link)
    }
  }

  // PERMINTAAN OWNER (baru): hapus satu notifikasi dari pusat notifikasi —
  // optimis (hilang dari daftar seketika), server menghapus permanen barisnya.
  const handleDelete = async (n: DbNotification) => {
    setList((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: n.isRead ? prev.unreadCount : Math.max(0, prev.unreadCount - 1),
            notifications: prev.notifications.filter((x) => x.id !== n.id),
            total: Math.max(0, prev.total - 1),
          }
        : prev
    )
    try {
      await authFetch(`/api/notifications?id=${encodeURIComponent(n.id)}`, {
        method: 'DELETE',
      })
    } catch {
      // silent fail — buka ulang popup menyegarkan daftar dari server
    }
  }

  // Hapus SEMUA notifikasi dalam scope (admin: broadcast + miliknya) via
  // DELETE ?all=1 — termasuk riwayat yang sudah dibaca. Selalu lewat dialog
  // konfirmasi karena destruktif & permanen.
  const handleDeleteAll = async () => {
    setList((prev) =>
      prev ? { notifications: [], unreadCount: 0, hasMore: false, total: 0 } : prev
    )
    try {
      await authFetch('/api/notifications?all=1', { method: 'DELETE' })
    } catch {
      // silent fail — buka ulang popup menyegarkan daftar dari server
    }
  }

  const handleLoadMore = () => {
    const next = listPage + 1
    setListPage(next)
    fetchList(next, true)
  }

  // TANDAI SEMUA SUDAH DIBACA (spesifikasi pusat notifikasi):
  // - pendaftaran (riwayat seksi Pendaftaran) → lastSeen = sekarang (dot "Baru" hilang)
  // - notifikasi DB (langganan/keamanan/sistem) → POST markAll (isRead semua)
  const handleMarkAllRead = async () => {
    const now = new Date().toISOString()
    try {
      localStorage.setItem(STORAGE_KEY, now)
    } catch {
      /* ignore */
    }
    setLastSeen(now)
    // Optimis: badge DB langsung nol, daftar kosong (unread-only list)
    setList((prev) =>
      prev ? { notifications: [], unreadCount: 0, hasMore: false, total: 0 } : prev
    )
    try {
      await authFetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAll: true }),
      })
    } catch {
      /* silent fail — poll berikutnya menyegarkan */
    }
    fetchData()
  }

  const filteredNotifs = useMemo(() => {
    // Pendaftaran akun (type=registration) tidak ditampilkan di daftar —
    // sudah diwakili seksi "Pendaftaran" di atas (1 notifikasi per akun daftar).
    // Tab kategori dihapus (permintaan user) — semua notif tampil dalam 1 daftar.
    return (list?.notifications ?? []).filter((n) => n.type !== 'registration')
  }, [list])

  // Don't render: until role is known, or for customer roles (user/demo) —
  // pelanggan hanya memakai CustomerNotificationBell (1 ikon, permintaan owner).
  if (!showBell) return null

  const newCount = data?.newCount ?? 0
  const registrations = data?.registrations ?? []

  // Riwayat pendaftaran: SEMUA pendaftar status "baru" tampil (bukan hanya
  // yang belum dilihat) + filter tanggal client-side. Status dibaca =
  // createdAt > lastSeen (dot "Baru"); yang lebih lama tampil redup (dibaca).
  const visibleRegistrations = registrations.filter((r) => {
    if (regFilter === 'all') return true
    const age = Date.now() - new Date(r.createdAt).getTime()
    return age <= REG_FILTER_MS[regFilter]
  })

  const unreadDb = list?.unreadCount ?? 0
  const badgeCount = (isAdmin ? newCount : 0) + unreadDb

  // PERMINTAAN USER: tab kategori DIHAPUS — seksi pendaftaran selalu tampil (admin).
  const showRegistrations = isAdmin

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('notif_center_title')}
          className={cn(
            'relative inline-flex items-center justify-center rounded-lg transition-colors',
            'h-8 w-8 hover:bg-black/5 dark:hover:bg-white/10',
            className
          )}
          style={{ color: 'var(--app-banner-text)' }}
        >
          <Bell className="w-[18px] h-[18px]" />
          {badgeCount > 0 && !open && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-background">
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(19rem,calc(100vw-1.5rem))] max-h-[min(420px,62vh)] p-0 flex flex-col sm:w-88 sm:max-h-[520px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-zinc-800">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {t('notif_center_title')}
          </h3>
          <div className="flex items-center gap-2">
            {badgeCount > 0 && (
              <span className="text-[11px] font-medium text-red-500">
                {badgeCount} {language === 'en' ? 'unread' : 'belum dibaca'}
              </span>
            )}
            {badgeCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                aria-label={language === 'en' ? 'Mark all as read' : 'Tandai semua sudah dibaca'}
                title={language === 'en' ? 'Mark all as read' : 'Tandai semua sudah dibaca'}
                data-testid="tandai-semua-dibaca"
                className="inline-flex items-center justify-center rounded-md h-6 w-6 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:text-slate-500 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400 transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" />
              </button>
            )}
            {(list?.notifications.length ?? 0) > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <button
                    type="button"
                    aria-label={language === 'en' ? 'Delete all notifications' : 'Hapus semua notifikasi'}
                    title={language === 'en' ? 'Delete all' : 'Hapus semua'}
                    data-testid="hapus-semua-notifikasi"
                    className="inline-flex items-center justify-center rounded-md h-6 w-6 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:text-slate-500 dark:hover:bg-red-950/60 dark:hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {language === 'en' ? 'Delete all notifications?' : 'Hapus semua notifikasi?'}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {language === 'en'
                        ? 'All notifications in your scope (including read history) will be permanently deleted. This cannot be undone.'
                        : 'Semua notifikasi dalam scope Anda (termasuk riwayat yang sudah dibaca) akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.'}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{language === 'en' ? 'Cancel' : 'Batal'}</AlertDialogCancel>
                    <AlertDialogAction
                      data-testid="konfirmasi-hapus-semua"
                      onClick={() => void handleDeleteAll()}
                      className="bg-red-600 text-white hover:bg-red-700"
                    >
                      {language === 'en' ? 'Delete All' : 'Hapus Semua'}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? t('notif_sound_on') : t('notif_sound_off')}
              title={muted ? t('notif_sound_on') : t('notif_sound_off')}
              className="inline-flex items-center justify-center rounded-md h-6 w-6 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* PERMINTAAN USER: baris tab kategori dihapus — daftar tunggal.
            Tombol "Tandai semua dibaca" kembali tersedia di header
            (spesifikasi pusat notifikasi pendaftaran baru). */}

        {/* Daftar */}
        <div className="flex-1 overflow-y-auto">
          {/* Riwayat PENDAFTARAN AKUN (admin): semua pendaftar status "baru",
              filter tanggal client-side, penanda sudah/belum dibaca (dot Baru
              vs redup), tampil nomor WhatsApp + tanggal & jam pendaftaran. */}
          {showRegistrations && (
            <div>
              <div className="flex items-center justify-between px-4 pt-2 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  {t('notif_cat_registration')}
                </p>
                <div className="flex items-center gap-1" role="group" aria-label={t('notif_reg_filter_all')}>
                  {([
                    ['all', t('notif_reg_filter_all')],
                    ['today', t('notif_reg_filter_today')],
                    ['7d', t('notif_reg_filter_7d')],
                    ['30d', t('notif_reg_filter_30d')],
                  ] as [RegDateFilter, string][]).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRegFilter(key)}
                      aria-pressed={regFilter === key}
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors',
                        regFilter === key
                          ? 'bg-primary text-primary-foreground'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-zinc-800 dark:hover:text-slate-300'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {visibleRegistrations.length === 0 ? (
                <p className="px-4 pb-3 pt-1 text-xs text-slate-400 dark:text-slate-500">
                  {t('notif_no_new')}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {visibleRegistrations.map((reg) => {
                    const isNew = !lastSeen || new Date(reg.createdAt).getTime() > new Date(lastSeen).getTime()
                    return (
                      <li key={reg.id}>
                        <button
                          type="button"
                          onClick={() => handleItemClick(reg)}
                          data-testid={`riwayat-pendaftaran-${reg.id}`}
                          className={cn(
                            'w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/60 transition-colors flex items-start gap-3',
                            !isNew && 'opacity-70'
                          )}
                        >
                          <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0 text-xs font-bold uppercase">
                            {(reg.nama || '?').charAt(0)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                                {reg.nama}
                              </p>
                              {isNew && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-1.5 py-px text-[9px] font-bold text-red-600 dark:bg-red-950 dark:text-red-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
                                  {t('notif_reg_new_label')}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {reg.email}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {reg.nomorHP}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {formatDateTime(reg.createdAt, language)}
                              {isNew ? ` · ${t('notif_new_registration')}` : ''}
                            </p>
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Notifikasi DB — semua role (seksi pendaftaran punya empty-state sendiri) */}
          {!showRegistrations && filteredNotifs.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400 dark:text-slate-500">
              {t('notif_no_new')}
            </div>
          ) : (
            filteredNotifs.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {filteredNotifs.map((n) => {
                  const cat = categoryOf(n.type)
                  const CatIcon =
                    cat === 'registration'
                      ? UserPlus
                      : cat === 'subscription'
                        ? CalendarClock
                        : cat === 'security'
                          ? ShieldAlert
                          : Info
                  const catLabel =
                    cat === 'registration'
                      ? t('notif_cat_registration')
                      : cat === 'subscription'
                        ? t('notif_cat_subscription')
                        : cat === 'security'
                          ? language === 'en'
                            ? 'Security'
                            : 'Keamanan'
                          : t('notif_cat_system')
                  return (
                    <li key={n.id}>
                      {/* div role=button (bukan <button>) agar bisa memuat tombol
                          hapus per baris — HTML tidak mengizinkan <button> bersarang. */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => handleNotifClick(n)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handleNotifClick(n)
                          }
                        }}
                        className={cn(
                          'w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/60 transition-colors flex items-start gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary',
                          !n.isRead && 'bg-primary/[0.04] dark:bg-primary/[0.06]'
                        )}
                      >
                        <div
                          className={cn(
                            'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                            cat === 'registration' &&
                              'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400',
                            cat === 'subscription' &&
                              'bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400',
                            cat === 'security' &&
                              'bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400',
                            cat === 'system' &&
                              'bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-slate-400'
                          )}
                        >
                          <CatIcon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p
                              className={cn(
                                'text-sm truncate',
                                n.isRead
                                  ? 'font-normal text-slate-700 dark:text-slate-300'
                                  : 'font-semibold text-slate-900 dark:text-slate-100'
                              )}
                            >
                              {n.title}
                            </p>
                            {!n.isRead && (
                              <span
                                className="h-2 w-2 rounded-full bg-red-500 flex-shrink-0"
                                aria-label={language === 'en' ? 'Unread' : 'Belum dibaca'}
                              />
                            )}
                          </div>
                          {n.body && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 whitespace-pre-line">
                              {n.body}
                            </p>
                          )}
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {catLabel} · {formatDateTime(n.createdAt, language)}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={language === 'en' ? 'Delete notification' : 'Hapus notifikasi'}
                          title={language === 'en' ? 'Delete' : 'Hapus'}
                          data-testid="hapus-notifikasi"
                          onClick={(e) => {
                            e.stopPropagation()
                            void handleDelete(n)
                          }}
                          className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-zinc-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )
          )}

          {/* Pagination */}
          {list?.hasMore && (
            <button
              type="button"
              onClick={handleLoadMore}
              className="w-full flex items-center justify-center gap-1 py-2.5 text-xs font-medium text-primary hover:bg-primary/5 transition-colors"
            >
              <ChevronDown className="h-3.5 w-3.5" />
              {t('notif_load_more')}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
