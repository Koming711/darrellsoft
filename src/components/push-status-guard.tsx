'use client'

// push-status-guard — PENJAGA STATUS PUSH OS (notifikasi di luar aplikasi).
//
// LATAR (keluhan owner, Task 176): "kenapa notif tidak muncul di luar
// aplikasi seperti tampilan WhatsApp Web — hanya ringtone saja".
//
// AKAR MASALAH (terverifikasi via E2E + diagnostik):
// - Server push SEHAT (web-push → FCM accepted, riwayat delivery 'sent').
// - SW (public/sw.js) SELALU menampilkan notifikasi OS saat push datang.
// - TAPI: perangkat yang dipakai user BANYAK yang TIDAK PERNAH menyelesaikan
//   subscribe push: Notification.permission masih 'default' (prompt pernah
//   ditutup / tidak pernah muncul), atau izin granted tapi subscription
//   hilang/bermasalah. Tanpa subscription di PERANGKAT AKTIF user, push
//   TIDAK PERNAH sampai → yang jalan hanya realtime in-app (popup + ringtone).
// - Prompt lama (enable-notification-prompt) bersifat cadence 3 hari —
//   sekali ditutup ("Nanti Saja"), admin TIDAK ditanya lagi 3 hari dan
//   tidak ada indikator lain bahwa push OS mati.
//
// SOLUSI (komponen ini):
// - Banner in-flow di bawah header pada SEMUA halaman (in-flow, tidak
//   menutupi header/menu — aman mobile).
// - Memantau kesehatan push PERANGKAT INI secara nyata:
//     1. permission 'default'  → banner AMBER + tombol AKTIFKAN 1 klik
//        (minta izin → subscribe → daftar device → KIRIM TES PUSH otomatis
//        sehingga user LANGSUNG melihat toast OS = bukti berfungsi).
//     2. permission 'denied'   → banner MERAH + panduan membuka blokir
//        (ikon gembok address bar → Setelan situs → Notifikasi → Izinkan).
//     3. granted tapi subscription hilang → HEAL senyap (subscribe ulang);
//        bila gagal → banner AMBER dgn alasan + tombol COBA LAGI.
//     4. iOS/iPadOS Safari belum standalone → banner panduan Add to Home
//        Screen (push di iOS hanya dari PWA terpasang).
//     5. Push aktif & sehat → banner TIDAK dirender sama sekali.
// - Re-check: saat mount, saat tab kembali terlihat (visibilitychange),
//   dan saat kembali online. Tidak ada polling/interval berat — event-driven.
// - Tutup (X) hanya menyembunyikan banner SESI INI (sessionStorage) —
//   sesi berikutnya banner muncul lagi sampai push benar-benar aktif.

import { useCallback, useEffect, useRef, useState } from 'react'
import { BellOff, BellRing, Loader2, Lock, RefreshCw, Share2, ShieldAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/language-context'
import { getAuthUser } from '@/lib/auth'
import {
  currentPermission,
  isPushSubscribed,
  isPushSupported,
  requestNotificationPermission,
  subscribePush,
} from '@/lib/push-client'

type GuardState =
  | 'hidden' // push aktif / tidak relevan / sedang dicek / ditutup sesi ini
  | 'default' // izin belum diputuskan → aktifkan 1 klik
  | 'denied' // diblokir di browser → panduan manual
  | 'broken' // granted tapi subscription gagal → tampil dgn alasan + retry
  | 'ios-pwa' // iOS belum Add to Home Screen

const DISMISS_PREFIX = 'push-guard-dismissed-'

function isIosLike(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent.toLowerCase()
  const iosUa = /iphone|ipad|ipod/.test(ua)
  const ipadOsMac = /macintosh/.test(ua) && (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints! > 1
  return iosUa || ipadOsMac
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** Deteksi app berjalan di dalam IFRAME (mis. panel preview sandbox).
 *  Browser Membatasi Notification API di dalam iframe — izin sering tidak
 *  bisa diberikan / otomatis ditolak. Solusi: buka app di TAB/NYA sendiri. */
function isInIframe(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true // akses cross-origin ditolak → pasti di iframe
  }
}

export function PushStatusGuard() {
  const { language } = useLanguage()
  const [state, setState] = useState<GuardState>('hidden')
  const [detail, setDetail] = useState('')
  const [busy, setBusy] = useState(false)
  // Catat perubahan permission/push agar re-check tidak mengulang pekerjaan
  const lastPerm = useRef('')

  const maybeShow = useCallback((next: GuardState, reason = '') => {
    try {
      if (sessionStorage.getItem(DISMISS_PREFIX + next) === '1') return
    } catch {
      /* sessionStorage diblokir — tetap tampilkan */
    }
    setDetail(reason)
    setState(next)
  }, [])

  /** Evaluasi kesehatan push perangkat INI — tanpa polling, event-driven. */
  const evaluate = useCallback(async () => {
    try {
      const user = getAuthUser()
      if (!user?.id) {
        setState('hidden')
        return
      }
      if (!isPushSupported()) {
        setState('hidden')
        return
      }
      const perm = currentPermission()
      const permChanged = perm !== lastPerm.current
      lastPerm.current = perm

      if (perm === 'unsupported') {
        setState('hidden')
        return
      }
      if (perm === 'denied') {
        maybeShow('denied')
        return
      }
      // iOS: push hanya dari PWA standalone — pandu pasang ke Home Screen
      if (perm === 'default' && isIosLike() && !isStandalone()) {
        maybeShow('ios-pwa')
        return
      }
      if (perm === 'default') {
        maybeShow('default')
        return
      }

      // perm === 'granted' → pastikan subscription perangkat ini hidup.
      // Subscription ada di browser → sehat, sembunyikan banner.
      const subbed = await isPushSubscribed().catch(() => false)
      if (subbed) {
        setState('hidden')
        return
      }
      // Subscription hilang → HEAL senyap sekali (subscribe ulang + POST device).
      const res = await subscribePush().catch(() => ({ ok: false as const, reason: 'error' }))
      if (res.ok) {
        setState('hidden')
        // Heal sukses diam-diam — tidak perlu toast (auto-ensure juga jalan).
        return
      }
      maybeShow('broken', res.reason || 'error')
    } catch {
      setState('hidden')
    }
  }, [maybeShow])

  useEffect(() => {
    // Delay kecil agar tidak berebut dengan render pertama & socket connect
    const t = setTimeout(() => {
      void evaluate()
    }, 1500)

    const onVisible = () => {
      if (document.visibilityState === 'visible') void evaluate()
    }
    const onOnline = () => void evaluate()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [evaluate])

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_PREFIX + state, '1')
    } catch {
      /* ignore */
    }
    setState('hidden')
  }

  /** AKTIFKAN 1 KLIK: izin → subscribe → device → TES PUSH otomatis. */
  const enable = async () => {
    setBusy(true)
    try {
      const perm = await requestNotificationPermission()
      if (perm === 'granted') {
        const res = await subscribePush()
        if (res.ok) {
          setState('hidden')
          // Bukti langsung: kirim TES PUSH nyata → notifikasi OS muncul di
          // luar aplikasi (ala WhatsApp) dalam beberapa detik.
          fetch('/api/notifications/test-push', { method: 'POST', credentials: 'include' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              if (j && j.sent > 0) {
                toast.success(
                  language === 'en'
                    ? 'System notifications ACTIVE — a test push was sent. Check your device notification (toast / notification center).'
                    : 'Notifikasi di luar aplikasi AKTIF — tes push dikirim. Cek notifikasi sistem perangkat Anda (toast / pusat notifikasi).',
                  { duration: 8000 }
                )
              } else {
                toast.info(
                  language === 'en'
                    ? 'Notifications enabled. Test push could not be sent yet — device may appear shortly.'
                    : 'Notifikasi diaktifkan. Tes push belum terkirim — perangkat akan terdaftar segera.',
                  { duration: 6000 }
                )
              }
            })
            .catch(() => {})
          return
        }
        setDetail(res.reason || 'error')
        maybeShow('broken')
        return
      }
      if (perm === 'denied') {
        toast.error(
          language === 'en'
            ? 'Notifications are blocked by the browser. Open the padlock icon in the address bar > Site settings > Notifications > Allow, then reload.'
            : 'Notifikasi diblokir browser. Buka ikon gembok di address bar > Setelan situs > Notifikasi > Izinkan, lalu muat ulang.',
          { duration: 12000 }
        )
        maybeShow('denied')
        return
      }
      // 'default' setelah diminta (user menutup prompt tanpa menjawab)
      setDetail('dismissed')
      maybeShow('default')
    } catch {
      setDetail('error')
      maybeShow('broken')
    } finally {
      setBusy(false)
    }
  }

  const retry = async () => {
    setBusy(true)
    try {
      const res = await subscribePush()
      if (res.ok) {
        setState('hidden')
        toast.success(
          language === 'en'
            ? 'Push registration repaired on this device.'
            : 'Pendaftaran push berhasil diperbaiki di perangkat ini.',
          { duration: 5000 }
        )
      } else {
        setDetail(res.reason || 'error')
        maybeShow('broken')
      }
    } catch {
      setDetail('error')
      maybeShow('broken')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'hidden') return null

  // ===== Variasi tampilan per status =====
  const isDenied = state === 'denied'
  const isBroken = state === 'broken'
  const isIosPwa = state === 'ios-pwa'

  const headline = isDenied
    ? language === 'en'
      ? 'Notifications are BLOCKED in this browser'
      : 'NOTIFIKASI DIBLOKIR DI BROWSER INI'
    : isIosPwa
      ? language === 'en'
        ? 'Install Darrellsoft to Home Screen for system notifications'
        : 'PASANG DARRELLSOFT KE HOME SCREEN UNTUK NOTIFIKASI SISTEM'
      : language === 'en'
        ? 'Notifications OUTSIDE the app are NOT ACTIVE on this device'
        : 'NOTIFIKASI DI LUAR APLIKASI BELUM AKTIF DI PERANGKAT INI'

  const bodyText = isDenied
    ? language === 'en'
      ? 'Click the padlock icon in the address bar > Site settings > Notifications > Allow, then reload the page. Until then you will only get in-app alerts, no system toast/notification center.'
      : 'Buka ikon gembok di address bar > Setelan situs > Notifikasi > Izinkan, lalu muat ulang halaman. Selama diblokir, Anda hanya mendapat popup di dalam aplikasi — TANPA notifikasi sistem (toast / pusat notifikasi) saat aplikasi di latar/depan.'
    : isIosPwa
      ? language === 'en'
        ? 'On iPhone/iPad, system notifications only work from the installed app: tap Share in Safari > "Add to Home Screen", open Darrellsoft from the new icon, then enable notifications.'
        : 'Di iPhone/iPad, notifikasi sistem hanya berfungsi dari aplikasi yang dipasang: tekan Bagikan di Safari > "Tambahkan ke Home Screen", buka Darrellsoft dari ikon baru, lalu aktifkan notifikasi.'
      : language === 'en'
        ? 'Like WhatsApp Web: when the app is in the background you should still get a system toast + notification center entry. Enable it with one click — a test push will be sent right away as proof.'
        : 'Seperti WhatsApp Web: saat aplikasi di latar/berpindah window, Anda tetap harus menerima notifikasi sistem (toast + pusat notifikasi). Aktifkan sekali klik — tes push langsung dikirim sebagai bukti.'

  // Panduan KHUSUS iframe (panel preview sandbox): banyak browser menolak
  // Notification API di dalam iframe — app harus dibuka di tabnya sendiri.
  const iframeHint =
    isInIframe() && (state === 'default' || isDenied)
      ? language === 'en'
        ? ' This app is running inside an embedded preview frame — browsers often block notifications there. Click "Open in New Tab" (top of the preview panel) and enable notifications in the real tab.'
        : ' Aplikasi ini berjalan di dalam frame preview tertanam — browser sering MEMBLOKIR notifikasi di dalam frame. Klik "Open in New Tab" (di atas panel preview) lalu aktifkan notifikasi di tab yang sebenarnya.'
      : ''

  const reasonText =
    isBroken && detail
      ? language === 'en'
        ? `Registration problem: ${detail}`
        : `Masalah pendaftaran: ${detail}`
      : ''

  return (
    <div
      role="status"
      aria-live="polite"
      className={`border-b transition-colors ${
        isDenied
          ? 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/50'
          : 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
      }`}
    >
      <div className="mx-auto flex w-full max-w-6xl items-start gap-3 px-4 py-2.5 sm:items-center">
        <div
          className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full sm:mt-0 ${
            isDenied
              ? 'bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-400'
              : 'bg-amber-100 text-amber-600 dark:bg-amber-900/50 dark:text-amber-400'
          }`}
        >
          {isDenied ? (
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          ) : isIosPwa ? (
            <Share2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <BellOff className="h-4 w-4" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p
            className={`text-xs font-bold leading-snug ${
              isDenied ? 'text-red-800 dark:text-red-300' : 'text-amber-900 dark:text-amber-200'
            }`}
          >
            {headline}
          </p>
          <p
            className={`mt-0.5 text-[11px] leading-relaxed ${
              isDenied ? 'text-red-700/90 dark:text-red-300/80' : 'text-amber-800/90 dark:text-amber-200/80'
            }`}
          >
            {bodyText}
            {iframeHint && (
              <span className="mt-1 block font-semibold">{iframeHint}</span>
            )}
          </p>
          {reasonText && (
            <p className="mt-0.5 text-[11px] italic text-muted-foreground">{reasonText}</p>
          )}
        </div>

        <div className="flex flex-shrink-0 items-center gap-2">
          {!isDenied && !isIosPwa && (
            <button
              type="button"
              onClick={isBroken ? retry : enable}
              disabled={busy}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white transition-colors disabled:opacity-60 ${
                isBroken ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-500 hover:bg-amber-600'
              }`}
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : isBroken ? (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {busy
                ? language === 'en'
                  ? 'Working…'
                  : 'Memproses…'
                : isBroken
                  ? language === 'en'
                    ? 'Retry'
                    : 'COBA LAGI'
                  : language === 'en'
                    ? 'Enable Now'
                    : 'AKTIFKAN'}
            </button>
          )}
          {isDenied && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-bold text-white transition-colors hover:bg-red-700"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {language === 'en' ? 'Reload' : 'MUAT ULANG'}
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label={language === 'en' ? 'Dismiss' : 'Tutup'}
            className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md transition-colors ${
              isDenied
                ? 'text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-900/40'
                : 'text-amber-600 hover:bg-amber-100 dark:text-amber-400 dark:hover:bg-amber-900/40'
            }`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
