'use client'

/**
 * Pengaturan → Notifikasi — /administrasi/pengaturan/notifikasi
 *
 * Pengaturan notifikasi per perangkat (semua role login):
 * - Popup notifikasi in-app (aktif/nonaktif) — disimpan localStorage per perangkat
 * - Suara notifikasi (aktif/nonaktif) + tombol tes suara (pendaftaran & langganan)
 * - Push notification (izin perangkat + subscribe/unsubscribe) + tombol tes notifikasi
 * - Status izin notifikasi perangkat (granted / denied / default / unsupported)
 * - Daftar perangkat terhubung: status aktif, jenis perangkat, terakhir dipakai,
 *   aktif/nonaktifkan & hapus.
 *
 * Hak akses:
 * - Admin & Super Admin: menerima notifikasi pendaftaran akun (popup/push).
 * - Owner & anggota grup: menerima pengingat langganan grupnya.
 * - Preferensi di halaman ini hanya berlaku untuk perangkat ini.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  Monitor,
  Smartphone,
  Tablet,
  Trash2,
  Volume2,
  VolumeX,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { DashboardLayout } from '@/components/dashboard-layout'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { authFetch } from '@/lib/auth-fetch'
import { useLanguage } from '@/contexts/language-context'
import {
  getNotifVolume,
  playNotifSound,
  setNotifVolume,
  type NotifSoundKind,
} from '@/lib/notif-sound'
import {
  currentPermission,
  isPushSubscribed,
  isPushSupported,
  requestNotificationPermission,
  subscribePush,
  unsubscribePush,
} from '@/lib/push-client'

const POPUP_OFF_KEY = 'notif-popup-off'
const SOUND_MUTE_KEY = 'notif-sound-muted'

interface DeviceRow {
  id: string
  deviceType: string
  userAgent: string
  isActive: boolean
  lastUsedAt: string | null
  createdAt: string
  endpointMasked: string
}

// Task 175 — data diagnostik Web Push dari /api/notifications/push-diagnostics
interface DiagPayload {
  ok: boolean
  vapid: {
    configured: boolean
    pairMatch: boolean
    source: string
    publicKeyPrefix: string
    autoHealed: boolean
  }
  devices: {
    total: number
    active: number
  }
  deliveries: Array<{
    notificationId: string
    status: string
    error: string
    sentAt: string
  }>
}

// Terjemahkan kode error mentah dari push service menjadi penjelasan yang
// bisa ditindaklanjuti user (tanpa harus paham protokol Web Push).
function explainDeliveryError(err: string, lang: 'id' | 'en'): string {
  if (!err) return ''
  const e = err.toLowerCase()
  if (e.includes('no_active_device'))
    return lang === 'en'
      ? 'No active push device was registered — enable notifications on the device that should receive them.'
      : 'Tidak ada perangkat push aktif saat itu — aktifkan notifikasi pada perangkat yang harus menerima notifikasi.'
  if (e.includes('webpush_module_unavailable'))
    return lang === 'en'
      ? 'Push module is unavailable on the server (deployment issue).'
      : 'Modul push tidak tersedia di server (masalah deploy).'
  if (e.includes('403') || e.includes('unauthorized'))
    return lang === 'en'
      ? 'The server key was rejected by the push service (VAPID mismatch).'
      : 'Kunci server ditolak layanan push (kunci VAPID tidak cocok).'
  if (e.includes('410') || e.includes('404'))
    return lang === 'en'
      ? 'Device subscription expired — it re-registers automatically when the app is opened.'
      : 'Subscription perangkat kedaluwarsa — akan didaftarkan ulang otomatis saat aplikasi dibuka.'
  return err
}

function deviceIcon(t: string) {
  if (t === 'android') return Smartphone
  if (t === 'ios') return Tablet
  return Monitor
}

function deviceLabel(t: string, lang: 'id' | 'en'): string {
  const map: Record<string, { id: string; en: string }> = {
    android: { id: 'Android / Chrome HP', en: 'Android / Chrome mobile' },
    ios: { id: 'iPhone / iPad (PWA)', en: 'iPhone / iPad (PWA)' },
    desktop: { id: 'Desktop / Laptop', en: 'Desktop / Laptop' },
    browser: { id: 'Browser', en: 'Browser' },
  }
  return (map[t] ? map[t][lang] : t) || t
}

export default function PengaturanNotifikasiPage() {
  const { t, language } = useLanguage()
  const [popupOn, setPopupOn] = useState(true)
  const [soundOn, setSoundOn] = useState(true)
  const [volume, setVolume] = useState(80)
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default')
  const [subscribed, setSubscribed] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [testPushBusy, setTestPushBusy] = useState(false)
  const [devices, setDevices] = useState<DeviceRow[]>([])
  const [loadingDevices, setLoadingDevices] = useState(true)
  // Task 175 — diagnostik push
  const [diag, setDiag] = useState<DiagPayload | null>(null)
  const [diagError, setDiagError] = useState(false)
  const [loadingDiag, setLoadingDiag] = useState(true)
  const volumeDemoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadDevices = useCallback(async () => {
    setLoadingDevices(true)
    try {
      const res = await authFetch('/api/notifications/devices')
      const json = await res.json()
      setDevices(Array.isArray(json.devices) ? json.devices : [])
    } catch {
      setDevices([])
    } finally {
      setLoadingDevices(false)
    }
  }, [])

  // Task 175 — muat diagnostik push (VAPID + perangkat + riwayat kirim)
  const loadDiag = useCallback(async () => {
    setLoadingDiag(true)
    try {
      const res = await authFetch('/api/notifications/push-diagnostics')
      const json = await res.json().catch(() => null)
      if (res.ok && json && typeof json === 'object') {
        setDiag(json as DiagPayload)
        setDiagError(false)
      } else {
        setDiagError(true)
      }
    } catch {
      setDiagError(true)
    } finally {
      setLoadingDiag(false)
    }
  }, [])

  useEffect(() => {
    try {
      setPopupOn(localStorage.getItem(POPUP_OFF_KEY) !== '1')
      setSoundOn(localStorage.getItem(SOUND_MUTE_KEY) !== '1')
    } catch {
      /* ignore */
    }
    setVolume(getNotifVolume())
    setPermission(currentPermission())
    if (isPushSupported()) {
      isPushSubscribed().then(setSubscribed)
    }
    loadDevices()
    loadDiag()
    const onChange = () => {
      try {
        setPopupOn(localStorage.getItem(POPUP_OFF_KEY) !== '1')
        setSoundOn(localStorage.getItem(SOUND_MUTE_KEY) !== '1')
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('ds-notif-settings-changed', onChange)
    return () => {
      window.removeEventListener('ds-notif-settings-changed', onChange)
      if (volumeDemoTimer.current) clearTimeout(volumeDemoTimer.current)
    }
  }, [loadDevices, loadDiag])

  const saveToggle = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value)
      window.dispatchEvent(new CustomEvent('ds-notif-settings-changed'))
    } catch {
      /* ignore */
    }
  }

  const handlePopupToggle = (on: boolean) => {
    setPopupOn(on)
    saveToggle(POPUP_OFF_KEY, on ? '0' : '1')
  }

  const handleSoundToggle = (on: boolean) => {
    setSoundOn(on)
    saveToggle(SOUND_MUTE_KEY, on ? '0' : '1')
    if (on) playNotifSound('info')
    // Sinkron ke server (Setting push_sound:<userId>) — dipakai server saat
    // membangun payload PUSH (silent notification) untuk SEMUA perangkat user.
    // Fire-and-forget: preferensi push tidak boleh menggagalkan toggle in-app.
    authFetch('/api/notifications/push-sound', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on }),
    }).catch(() => {})
  }

  // Volume ringtone (0–100) — tersimpan per perangkat; demo bunyi pendek
  // di-debounce agar geser slider tidak menumpuk suara.
  const handleVolumeChange = (val: number[]) => {
    const v = Math.min(100, Math.max(0, Math.round(val[0] ?? 80)))
    setVolume(v)
    setNotifVolume(v)
    if (volumeDemoTimer.current) clearTimeout(volumeDemoTimer.current)
    volumeDemoTimer.current = setTimeout(() => {
      if (soundOn && v > 0) playNotifSound('info')
    }, 450)
  }

  const handleTestSound = (kind: NotifSoundKind) => {
    if (!soundOn) {
      toast.info(
        language === 'en' ? 'Sound is off. Turn it on first.' : 'Suara sedang nonaktif. Aktifkan dulu.'
      )
      return
    }
    playNotifSound(kind)
  }

  const handleTestNotification = () => {
    if (!popupOn) {
      toast.info(
        language === 'en' ? 'Popup is off. Turn it on first.' : 'Popup sedang nonaktif. Aktifkan dulu.'
      )
      return
    }
    window.dispatchEvent(
      new CustomEvent('ds-notif-test-popup', {
        detail: {
          id: `test-${Date.now()}`,
          type: 'info',
          title: language === 'en' ? 'Test Notification' : 'Notifikasi Tes',
          body:
            language === 'en'
              ? 'This is what an in-app notification popup looks like.'
              : 'Beginilah tampilan popup notifikasi di dalam aplikasi.',
          link: '/administrasi/pengaturan/notifikasi',
          createdAt: new Date().toISOString(),
        },
      })
    )
  }

  const handleEnablePush = async () => {
    setPushBusy(true)
    try {
      const perm = await requestNotificationPermission()
      setPermission(perm)
      if (perm === 'granted') {
        const res = await subscribePush()
        if (res.ok) {
          setSubscribed(true)
          toast.success(
            language === 'en'
              ? 'Notifications enabled on this device.'
              : 'Notifikasi berhasil diaktifkan di perangkat ini.'
          )
        } else {
          toast.error(
            language === 'en' ? 'Failed to register push device.' : 'Gagal mendaftarkan perangkat push.'
          )
        }
      } else if (perm === 'denied') {
        toast.error(
          language === 'en'
            ? 'Blocked. Open the padlock icon in the address bar > Site settings > Notifications > Allow.'
            : 'Diblokir. Buka ikon gembok di address bar > Setelan situs > Notifikasi > Izinkan.',
          { duration: 10000 }
        )
      }
      loadDevices()
    } finally {
      setPushBusy(false)
    }
  }

  const handleDisablePush = async () => {
    setPushBusy(true)
    try {
      await unsubscribePush()
      setSubscribed(false)
      toast.success(
        language === 'en' ? 'Push disabled on this device.' : 'Push dinonaktifkan di perangkat ini.'
      )
      loadDevices()
    } finally {
      setPushBusy(false)
    }
  }

  // Tes Push Sistem (Task 68): kirim REAL Web Push ke SEMUA perangkat aktif
  // akun ini — bukan popup in-app. Notifikasi tes selalu tampil sebagai
  // notifikasi sistem (SW bypass cek fokus utk type 'test'), sehingga bisa
  // diverifikasi di layar kunci / app lain / desktop Windows.
  const handleTestPush = async () => {
    if (!isPushSupported()) {
      toast.info(
        language === 'en'
          ? 'Push is not supported on this device.'
          : 'Push tidak didukung di perangkat ini.'
      )
      return
    }
    if (permission !== 'granted') {
      toast.info(
        language === 'en'
          ? 'Enable notifications first, then send a test push.'
          : 'Aktifkan notifikasi dulu, lalu kirim tes push.'
      )
      return
    }
    setTestPushBusy(true)
    try {
      const res = await authFetch('/api/notifications/test-push', { method: 'POST' })
      const json = await res.json().catch(() => ({}))
      const sent = Number(json?.sent || 0)
      const failed = Number(json?.failed || 0)
      if (!res.ok) {
        toast.error(
          language === 'en' ? 'Failed to send test push.' : 'Gagal mengirim tes push.'
        )
      } else if (sent > 0) {
        toast.success(
          (language === 'en'
            ? `Test push sent to ${sent} device${sent > 1 ? 's' : ''}. Check the system notification on your device (lock screen / other apps / Windows desktop).`
            : `Tes push terkirim ke ${sent} perangkat. Cek notifikasi sistem di perangkat Anda (layar kunci / aplikasi lain / desktop Windows).`),
          { duration: 8000 }
        )
        loadDevices()
      } else if (failed > 0) {
        toast.error(
          language === 'en'
            ? 'Test push failed to deliver. Re-enable notifications on this device, or check the delivery log on the server.'
            : 'Tes push gagal terkirim. Aktifkan ulang notifikasi di perangkat ini, atau cek log pengiriman di server.',
          { duration: 8000 }
        )
      } else {
        toast.info(
          language === 'en'
            ? 'No active push device on this account. Enable notifications on the device you want to receive pushes.'
            : 'Tidak ada perangkat push aktif di akun ini. Aktifkan notifikasi pada perangkat yang ingin menerima push.',
          { duration: 8000 }
        )
      }
    } catch {
      toast.error(language === 'en' ? 'Failed to send test push.' : 'Gagal mengirim tes push.')
    } finally {
      setTestPushBusy(false)
    }
  }

  const toggleDevice = async (d: DeviceRow) => {
    try {
      await authFetch('/api/notifications/devices', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: d.id, isActive: !d.isActive }),
      })
      loadDevices()
    } catch {
      toast.error(language === 'en' ? 'Failed to update device.' : 'Gagal mengubah perangkat.')
    }
  }

  const removeDevice = async (d: DeviceRow) => {
    try {
      await authFetch(`/api/notifications/devices?id=${encodeURIComponent(d.id)}`, {
        method: 'DELETE',
      })
      toast.success(language === 'en' ? 'Device removed.' : 'Perangkat dihapus.')
      loadDevices()
    } catch {
      toast.error(language === 'en' ? 'Failed to delete device.' : 'Gagal menghapus perangkat.')
    }
  }

  const permissionLabel = () => {
    if (permission === 'unsupported')
      return language === 'en' ? 'Not supported by this browser' : 'Tidak didukung browser ini'
    if (permission === 'granted') return language === 'en' ? 'Allowed' : 'Diizinkan'
    if (permission === 'denied') return language === 'en' ? 'Blocked' : 'Diblokir'
    return language === 'en' ? 'Not asked yet' : 'Belum diminta'
  }

  const permBadge = () => {
    if (permission === 'granted')
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
    if (permission === 'denied') return 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400'
    return 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-slate-400'
  }

  return (
    <DashboardLayout title={t('settings_notif_title')} subtitle={t('settings_notif_subtitle')}>
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Preferensi popup & suara */}
        <section className="rounded-xl border bg-card p-4 md:p-6">
          <h2 className="mb-1 text-sm font-semibold">{t('settings_notif_pref_title')}</h2>
          <p className="mb-4 text-xs text-muted-foreground">{t('settings_notif_pref_desc')}</p>

          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Bell className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-500" />
                <div>
                  <p className="text-sm font-medium">{t('settings_notif_popup')}</p>
                  <p className="text-xs text-muted-foreground">{t('settings_notif_popup_desc')}</p>
                </div>
              </div>
              <Switch
                checked={popupOn}
                onCheckedChange={handlePopupToggle}
                aria-label={t('settings_notif_popup')}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Volume2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-500" />
                <div>
                  <p className="text-sm font-medium">{t('settings_notif_sound')}</p>
                  <p className="text-xs text-muted-foreground">{t('settings_notif_sound_desc')}</p>
                </div>
              </div>
              <Switch
                checked={soundOn}
                onCheckedChange={handleSoundToggle}
                aria-label={t('settings_notif_sound')}
              />
            </div>

            {/* Volume ringtone (spesifikasi notifikasi pendaftaran: pengaturan volume) */}
            <div className="flex items-center gap-4 pl-7">
              <VolumeX
                className={cn(
                  'h-4 w-4 flex-shrink-0',
                  volume === 0 ? 'text-red-400' : 'text-slate-300 dark:text-slate-600'
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{t('settings_notif_volume')}</p>
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {volume}%
                  </span>
                </div>
                <p className="mb-2 text-xs text-muted-foreground">{t('settings_notif_volume_desc')}</p>
                <Slider
                  value={[volume]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={handleVolumeChange}
                  disabled={!soundOn}
                  aria-label={t('settings_notif_volume')}
                  data-testid="slider-volume-notifikasi"
                />
              </div>
              <Volume2 className="h-4 w-4 flex-shrink-0 text-emerald-500" aria-hidden="true" />
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <span className="text-xs font-medium text-muted-foreground">
                {t('settings_notif_test_sound')}:
              </span>
              <Button variant="outline" size="sm" onClick={() => handleTestSound('registration')}>
                <Bell className="mr-1.5 h-3.5 w-3.5" />
                {t('settings_notif_test_reg')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleTestSound('subscription')}>
                <CalendarClock className="mr-1.5 h-3.5 w-3.5" />
                {t('settings_notif_test_sub')}
              </Button>
              {/* Task 174: tes lonceng pembayaran (MP3 custom owner) utk notif "sudah dibayar" */}
              <Button variant="outline" size="sm" onClick={() => handleTestSound('payment')} data-testid="btn-tes-suara-pembayaran">
                <BellRing className="mr-1.5 h-3.5 w-3.5" />
                {t('settings_notif_test_pay')}
              </Button>
            </div>
          </div>
        </section>

        {/* Push notification */}
        <section className="rounded-xl border bg-card p-4 md:p-6">
          <h2 className="mb-1 text-sm font-semibold">{t('settings_notif_push_title')}</h2>
          <p className="mb-4 text-xs text-muted-foreground">{t('settings_notif_push_desc')}</p>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {t('settings_notif_perm_status')}:
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${permBadge()}`}>
              {permissionLabel()}
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                subscribed
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                  : 'bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-slate-400'
              }`}
            >
              {subscribed
                ? language === 'en'
                  ? 'Push active'
                  : 'Push aktif'
                : language === 'en'
                  ? 'Push inactive'
                  : 'Push nonaktif'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!subscribed ? (
              <Button
                onClick={handleEnablePush}
                disabled={pushBusy || !isPushSupported() || permission === 'denied'}
                size="sm"
              >
                {pushBusy ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Bell className="mr-1.5 h-3.5 w-3.5" />
                )}
                {t('settings_notif_enable_push')}
              </Button>
            ) : (
              <Button variant="outline" onClick={handleDisablePush} disabled={pushBusy} size="sm">
                {pushBusy ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BellOff className="mr-1.5 h-3.5 w-3.5" />
                )}
                {t('settings_notif_disable_push')}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleTestNotification}>
              <Bell className="mr-1.5 h-3.5 w-3.5" />
              {t('settings_notif_test_popup')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestPush}
              disabled={testPushBusy}
            >
              {testPushBusy ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <BellRing className="mr-1.5 h-3.5 w-3.5" />
              )}
              {t('settings_notif_test_push')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={loadDevices}
              disabled={loadingDevices}
              aria-label={language === 'en' ? 'Refresh' : 'Muat ulang'}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDevices ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          {permission === 'denied' && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
              {t('settings_notif_blocked_help')}
            </div>
          )}
          {!isPushSupported() && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-slate-400">
              {t('settings_notif_unsupported_help')}
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            {t('settings_notif_test_push_desc')}
          </p>
        </section>

        {/* Perangkat terhubung */}
        <section className="rounded-xl border bg-card p-4 md:p-6">
          <h2 className="mb-1 text-sm font-semibold">{t('settings_notif_devices_title')}</h2>
          <p className="mb-4 text-xs text-muted-foreground">{t('settings_notif_devices_desc')}</p>

          {loadingDevices ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {language === 'en' ? 'Loading…' : 'Memuat…'}
            </div>
          ) : devices.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {t('settings_notif_devices_empty')}
            </div>
          ) : (
            <ul className="divide-y">
              {devices.map((d) => {
                const Icon = deviceIcon(d.deviceType)
                return (
                  <li key={d.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-zinc-800">
                        <Icon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">{deviceLabel(d.deviceType, language)}</p>
                          {d.isActive ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                              {language === 'en' ? 'Active' : 'Aktif'}
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-slate-400">
                              {language === 'en' ? 'Inactive' : 'Nonaktif'}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {d.endpointMasked}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {d.lastUsedAt
                            ? `${language === 'en' ? 'Last used' : 'Terakhir dipakai'}: ${new Date(
                                d.lastUsedAt
                              ).toLocaleString(language === 'en' ? 'en-GB' : 'id-ID')}`
                            : `${language === 'en' ? 'Registered' : 'Terdaftar'}: ${new Date(
                                d.createdAt
                              ).toLocaleString(language === 'en' ? 'en-GB' : 'id-ID')}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleDevice(d)}
                        aria-label={
                          d.isActive ? t('settings_notif_deactivate') : t('settings_notif_activate')
                        }
                      >
                        {d.isActive ? (
                          <>
                            <BellOff className="mr-1 h-3 w-3" />
                            {t('settings_notif_deactivate')}
                          </>
                        ) : (
                          <>
                            <Check className="mr-1 h-3 w-3" />
                            {t('settings_notif_activate')}
                          </>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeDevice(d)}
                        className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                        aria-label={t('settings_notif_delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Diagnostik Push (Task 175) — keluhan "notif tidak muncul di luar
            aplikasi" kini bisa didiagnosa dari dalam aplikasi: kesehatan kunci
            server, perangkat terdaftar, dan riwayat pengiriman terakhir. */}
        <section className="rounded-xl border bg-card p-4 md:p-6" data-testid="panel-diagnostik-push">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {language === 'en' ? 'Push Diagnostics' : 'Diagnostik Push'}
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={loadDiag}
              disabled={loadingDiag}
              aria-label={language === 'en' ? 'Refresh diagnostics' : 'Muat ulang diagnostik'}
              data-testid="btn-muat-diagnostik"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDiag ? 'animate-spin' : ''}`} />
            </Button>
          </div>
          <p className="mb-4 text-xs text-muted-foreground">
            {language === 'en'
              ? 'Health check for system notifications (outside the app): server keys, registered devices, and recent delivery results.'
              : 'Pemeriksaan kesehatan notifikasi sistem (di luar aplikasi): kunci server, perangkat terdaftar, dan hasil pengiriman terakhir.'}
          </p>

          {permission !== 'granted' && (
            <div
              className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300"
              data-testid="diag-peringatan-izin"
            >
              <p className="font-semibold">
                {language === 'en'
                  ? 'Notification permission in this browser: '
                  : 'Izin notifikasi browser ini: '}
                {permissionLabel()}
              </p>
              <p className="mt-1">
                {permission === 'denied'
                  ? t('settings_notif_blocked_help')
                  : language === 'en'
                    ? 'System (OS) notifications will NOT appear outside the app until permission is granted. Tap "Enable Notifications" above, then re-send a test push.'
                    : 'Notifikasi sistem (OS) TIDAK akan muncul di luar aplikasi selama izin belum diberikan. Tekan "Aktifkan Notifikasi" di atas, lalu kirim ulang Tes Push.'}
              </p>
            </div>
          )}

          {loadingDiag ? (
            <div className="flex items-center justify-center py-6 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {language === 'en' ? 'Loading…' : 'Memuat…'}
            </div>
          ) : diagError || !diag ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              {language === 'en'
                ? 'Failed to load diagnostics. Try the refresh button.'
                : 'Gagal memuat diagnostik. Coba tombol muat ulang.'}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Kunci server (VAPID) */}
              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {language === 'en' ? 'Server keys (VAPID)' : 'Kunci server (VAPID)'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {diag.vapid.publicKeyPrefix
                      ? `${diag.vapid.source === 'env' ? 'env' : 'database'} · ${diag.vapid.publicKeyPrefix}`
                      : language === 'en'
                        ? 'Not configured'
                        : 'Belum dikonfigurasi'}
                  </p>
                  {diag.vapid.autoHealed && (
                    <p className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      {language === 'en'
                        ? 'Key pair mismatch was auto-healed — update the VAPID_PUBLIC_KEY env to match the private key.'
                        : 'Pasangan kunci tidak cocok & telah diperbaiki otomatis — perbarui env VAPID_PUBLIC_KEY agar sesuai private key.'}
                    </p>
                  )}
                </div>
                {diag.vapid.configured && diag.vapid.pairMatch ? (
                  <span className="flex-shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                    {language === 'en' ? 'OK' : 'Baik'}
                  </span>
                ) : (
                  <span className="flex-shrink-0 rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950 dark:text-red-400">
                    {language === 'en' ? 'Broken' : 'Rusak'}
                  </span>
                )}
              </div>

              {/* Perangkat terdaftar */}
              <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">
                    {language === 'en' ? 'Registered devices' : 'Perangkat terdaftar'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {language === 'en'
                      ? `${diag.devices.active} active of ${diag.devices.total} total. Push is delivered only to active devices — see the list above.`
                      : `${diag.devices.active} aktif dari ${diag.devices.total} total. Push hanya dikirim ke perangkat aktif — lihat daftar di atas.`}
                  </p>
                </div>
                {diag.devices.active > 0 ? (
                  <span className="flex-shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                    {language === 'en' ? 'OK' : 'Baik'}
                  </span>
                ) : (
                  <span className="flex-shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                    {language === 'en' ? 'No device' : 'Kosong'}
                  </span>
                )}
              </div>

              {/* Riwayat pengiriman terakhir */}
              <div className="rounded-lg border p-3">
                <p className="text-xs font-semibold">
                  {language === 'en' ? 'Recent delivery results' : 'Riwayat pengiriman terakhir'}
                </p>
                {diag.deliveries.length === 0 ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {language === 'en'
                      ? 'No push has been sent to this account yet. Send a "Test Push" above to check the delivery path.'
                      : 'Belum ada push yang dikirim ke akun ini. Kirim "Tes Push" di atas untuk memeriksa jalur pengiriman.'}
                  </p>
                ) : (
                  <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto pr-1" data-testid="diag-riwayat-kirim">
                    {diag.deliveries.map((d, i) => (
                      <li key={`${d.notificationId}-${i}`} className="flex items-start justify-between gap-2 text-[11px]">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {new Date(d.sentAt).toLocaleString(language === 'en' ? 'en-GB' : 'id-ID')}
                          </p>
                          {d.error && (
                            <p className="mt-0.5 break-words text-muted-foreground">
                              {explainDeliveryError(d.error, language)}
                            </p>
                          )}
                        </div>
                        <span
                          className={`flex-shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            d.status === 'sent'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400'
                              : d.status === 'skipped'
                                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400'
                                : 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400'
                          }`}
                        >
                          {d.status === 'sent'
                            ? language === 'en'
                              ? 'Sent'
                              : 'Terkirim'
                            : d.status === 'skipped'
                              ? language === 'en'
                                ? 'Skipped'
                                : 'Dilewati'
                              : language === 'en'
                                ? 'Failed'
                                : 'Gagal'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  )
}
