'use client'

// enable-notification-prompt — permintaan izin notifikasi PERTAMA kali
// (setelah install PWA / login pertama).
//
// ATURAN PENTING:
// - Browser tidak selalu mengizinkan prompt otomatis → tampilkan PENJELASAN
//   dulu, izin diminta lewat TOMBOL yang ditekan user (user gesture).
// - KARTU TIDAK SEKALI-SEKALI-SELAMANYA: pelajaran produksi Task 64 — flag
//   lama v1 menyekat kartu SELAMANYA setelah sekali ditutup, padahal push
//   baru ada di v239; akibatnya HP yang sudah pernah menutup kartu di era
//   v236-238 TIDAK PERNAH menerima perintah izin notifikasi push. Sekarang:
//   key v2 + cadence lembut — selama izin masih 'default', kartu muncul
//   lagi tiap ≥3 HARI (maks 1x per sesi browser) sampai user menjawab.
// - permission 'granted' → tidak pernah bertanya lagi (auto-ensure yang
//   menjaga registrasi perangkat); 'denied' → tidak pernah bertanya lagi
//   (spec: jangan terus-menerus meminta; pemulihan via Pengaturan → Notifikasi).
// - Jika izin diblokir → tampilkan panduan membuka pengaturan izin browser.
// - "Nanti Saja" → notifikasi in-app tetap berjalan; tombol Aktifkan
//   tersedia di Pengaturan → Notifikasi.
// - iOS/iPadOS (Safari): Web Push WAJIB dari PWA yang sudah di-Add to Home
//   Screen (standalone). Bila belum → tampilkan panduan, JANGAN minta izin
//   (permintaan di tab biasa iOS tidak pernah mengizinkan push). Panduan
//   ini mengikuti cadence yang sama sehingga diulang tiap 3 hari sampai
//   PWA benar-benar dipasang.
// - AUTO-ENSURE (SEMUA ROLE, Task 172): bila izin sudah granted tapi perangkat
//   belum terdaftar / dimatikan di server (mis. setelah logout menghapus
//   registrasi, endpoint 410, atau subscription dibatalkan push service),
//   daftarkan ULANG secara senyap — sekali per sesi + berulang tiap 15 menit
//   + saat kembali online — tanpa prompt, tanpa mengganggu. Sebelumnya hanya
//   admin/superadmin: pelanggan tidak pernah didaftarkan ulang → notifikasi
//   OS mati, hanya popup in-app yang hidup.

import { useEffect, useState } from 'react'
import { Bell, BellOff, Share2, ShieldCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/language-context'
import { getAuthUser } from '@/lib/auth'
import {
  currentPermission,
  isPushSupported,
  requestNotificationPermission,
  subscribePush,
} from '@/lib/push-client'

const ASKED_KEY = 'notif-permission-asked-v2'
const LAST_ASKED_KEY = 'notif-permission-last-asked-v2'
const SESSION_SHOWN_KEY = 'notif-permission-shown-session'
// Cadence tanya-ulang: selama izin masih 'default', kartu boleh muncul lagi
// setelah 3 hari sejak terakhir tampil (maks 1x per sesi browser).
const REASK_AFTER_MS = 3 * 24 * 60 * 60 * 1000
const ENSURED_PREFIX = 'push-ensured-'

function isIosLike(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent.toLowerCase()
  const iosUa = /iphone|ipad|ipod/.test(ua)
  // iPadOS 13+ menyamar sebagai Mac dengan sentuh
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

export function EnableNotificationPrompt() {
  const { language } = useLanguage()
  const [visible, setVisible] = useState(false)
  const [iosNeedsPwa, setIosNeedsPwa] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    try {
      // Hanya user yang sudah login (prompt dipasang di DashboardLayout &
      // Panel Admin Langganan)
      const user = getAuthUser()
      if (!user?.id) return

      // ---- AUTO-ENSURE (SEMUA ROLE — FIX Task 172): izin granted → pastikan
      // device terdaftar & AKTIF di server. Sebelumnya hanya admin/superadmin —
      // akibatnya pelanggan (role user/owner/demo) yang logout (device dihapus)
      // atau devicenya dimatikan server (endpoint 410) TIDAK PERNAH menerima
      // notifikasi OS lagi: popup in-app (polling) tetap jalan → keluhan owner
      // "notifikasi hanya muncul di dalam aplikasi". Kini:
      //  1. sekali per sesi saat masuk aplikasi (flag sessionStorage),
      //  2. berulang tiap 15 MENIT selagi app terbuka (heal device yang mati
      //     di tengah sesi — murah: 1 GET subscription + 1 POST upsert),
      //  3. langsung saat kembali online.
      if (isPushSupported() && currentPermission() === 'granted') {
        const ensuredKey = `${ENSURED_PREFIX}${user.id}`
        const ensure = (force = false): void => {
          if (!force && sessionStorage.getItem(ensuredKey)) return
          try { sessionStorage.setItem(ensuredKey, '1') } catch {}
          subscribePush()
            .then((res) => {
              if (!res.ok) {
                try { sessionStorage.removeItem(ensuredKey) } catch {}
              }
            })
            .catch(() => {
              try { sessionStorage.removeItem(ensuredKey) } catch {}
            })
        }
        ensure()
        // v338 HEMAT KUOTA: heal 15 menit → 6 jam + hanya saat tab terlihat &
        // online (request berulang saat idle dilarang oleh ketentuan owner).
        const healInterval = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
          if (typeof navigator !== 'undefined' && !navigator.onLine) return
          ensure(true)
        }, 6 * 60 * 60 * 1000)
        window.addEventListener('online', () => ensure(true))
        return () => clearInterval(healInterval)
      }

      // Izin sudah diputuskan (granted/denied) → JANGAN tampilkan kartu lagi:
      // granted ditangani auto-ensure; denied dihormati (pemulihan manual di
      // Pengaturan → Notifikasi yg punya panduan membuka setelan browser).
      if (currentPermission() !== 'default') return
      // Browser/perangkat tidak mendukung push → jangan tanya (in-app tetap jalan)
      if (!isPushSupported()) return

      // CADENCE (Task 64): tampil bila (belum pernah tampil versi v2) ATAU
      // (≥3 hari sejak terakhir tampil) — DAN maks 1x per sesi browser.
      // Flag lama v1 SENGAJA diabaikan → semua perangkat lama (termasuk HP
      // yang pernah menutup kartu sebelum fitur push ada) mendapat kesempatan
      // baru menerima perintah izin notifikasi.
      // FIX Task 176 (keluhan "notif di luar aplikasi tidak muncul, hanya
      // ringtone"): penerima notifikasi pendaftaran/pembayaran adalah
      // admin & superadmin — untuk role ini kartu TIDAK lagi dibatasi
      // cadence 3 hari (yang membuat owner sekali menutup = 3 hari tanpa
      // kesempatan aktifkan push OS). Admin/superadmin dgn izin 'default'
      // ditawari SETIAP sesi (tetap maks 1x per sesi + tombol Nanti Saja
      // dihormati per sesi). Role lain tetap pakai cadence 3 hari.
      let lastAsked = 0
      try {
        lastAsked = Number(localStorage.getItem(LAST_ASKED_KEY)) || 0
      } catch {
        /* ignore */
      }
      const everAskedV2 = localStorage.getItem(ASKED_KEY) === '1'
      const isAdminRecipient = user.role === 'admin' || user.role === 'superadmin'
      const cadenceOk =
        !everAskedV2 ||
        isAdminRecipient ||
        Date.now() - lastAsked >= REASK_AFTER_MS
      if (!cadenceOk) return
      try {
        if (sessionStorage.getItem(SESSION_SHOWN_KEY) === '1') return
        sessionStorage.setItem(SESSION_SHOWN_KEY, '1')
      } catch {
        /* sessionStorage diblokir — tetap tampilkan */
      }

      // iOS belum standalone (belum Add to Home Screen) → jangan minta izin;
      // tampilkan panduan PWA (permintaan izin di tab biasa iOS pasti gagal).
      if (isIosLike() && !isStandalone()) {
        setIosNeedsPwa(true)
        const timer = setTimeout(() => setVisible(true), 4000)
        return () => clearTimeout(timer)
      }

      // Delay kecil agar tidak bentrok dengan UI saat pertama masuk
      const timer = setTimeout(() => setVisible(true), 4000)
      return () => clearTimeout(timer)
    } catch {
      /* ignore */
    }
  }, [])

  const dismiss = () => {
    try {
      localStorage.setItem(ASKED_KEY, '1')
      localStorage.setItem(LAST_ASKED_KEY, String(Date.now()))
    } catch {
      /* ignore */
    }
    setVisible(false)
  }

  const enable = async () => {
    setBusy(true)
    try {
      const permission = await requestNotificationPermission()
      if (permission === 'granted') {
        const res = await subscribePush()
        if (res.ok) {
          toast.success(
            language === 'en'
              ? 'Notifications enabled on this device.'
              : 'Notifikasi berhasil diaktifkan di perangkat ini.'
          )
        } else {
          toast.info(
            language === 'en'
              ? 'Permission granted, but push registration failed. In-app notifications still work.'
              : 'Izin diberikan, namun pendaftaran push gagal. Notifikasi dalam aplikasi tetap berfungsi.'
          )
        }
      } else if (permission === 'denied') {
        toast.error(
          language === 'en'
            ? 'Notifications blocked. Open the padlock icon in the address bar > Site settings > Notifications > Allow.'
            : 'Notifikasi diblokir. Buka ikon gembok di address bar > Setelan situs > Notifikasi > Izinkan.',
          { duration: 10000 }
        )
      }
    } catch {
      /* ignore */
    } finally {
      try {
        localStorage.setItem(ASKED_KEY, '1')
        localStorage.setItem(LAST_ASKED_KEY, String(Date.now()))
      } catch {
        /* ignore */
      }
      setBusy(false)
      setVisible(false)
    }
  }

  if (!visible) return null

  return (
    <div className="fixed inset-x-4 bottom-4 z-[110] mx-auto max-w-md animate-in slide-in-from-bottom-4 fade-in duration-300">
      <div className="rounded-xl border bg-background shadow-2xl overflow-hidden">
        <div className="flex items-start gap-3 p-4 pb-2">
          <div className="mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400">
            {iosNeedsPwa ? <Share2 className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold leading-snug">
              {iosNeedsPwa
                ? (language === 'en' ? 'INSTALL DARRELLSOFT TO HOME SCREEN' : 'PASANG DARRELLSOFT KE HOME SCREEN')
                : (language === 'en' ? 'ENABLE DARRELLSOFT NOTIFICATIONS' : 'AKTIFKAN NOTIFIKASI DARRELLSOFT')}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              {iosNeedsPwa
                ? (language === 'en'
                  ? 'On iPhone/iPad, notifications only work from the installed app. Tap the Share button in Safari > "Add to Home Screen", open Darrellsoft from the new icon, then enable notifications.'
                  : 'Di iPhone/iPad, notifikasi hanya berfungsi dari aplikasi yang dipasang. Tekan tombol Bagikan di Safari > "Tambahkan ke Home Screen", buka Darrellsoft dari ikon baru, lalu aktifkan notifikasi.')
                : (language === 'en'
                  ? 'Enable notifications so you never miss important information from Darrellsoft.'
                  : 'Aktifkan notifikasi agar Anda tidak ketinggalan informasi penting dari Darrellsoft.')}
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label={language === 'en' ? 'Close' : 'Tutup'}
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!iosNeedsPwa && (
          <div className="px-4 pb-3">
            <p className="text-[11px] font-medium text-muted-foreground">
              {language === 'en' ? 'By enabling notifications, you will receive:' : 'Dengan mengaktifkan notifikasi, Anda akan menerima:'}
            </p>
            <ul className="mt-1.5 space-y-1 text-[11px] text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3 flex-shrink-0 text-emerald-500" />
                {language === 'en' ? 'Important notifications from the app.' : 'Pemberitahuan penting dari aplikasi.'}
              </li>
              <li className="flex items-center gap-1.5">
                <Bell className="h-3 w-3 flex-shrink-0 text-amber-500" />
                {language === 'en' ? 'Subscription renewal reminders.' : 'Pengingat masa berlangganan.'}
              </li>
              <li className="flex items-center gap-1.5">
                <BellOff className="h-3 w-3 flex-shrink-0 text-slate-400" />
                {language === 'en' ? 'Account & service info per your access rights.' : 'Informasi akun & layanan sesuai hak akses Anda.'}
              </li>
            </ul>
          </div>
        )}

        <div className="flex items-center gap-2 border-t bg-muted/40 px-4 py-3">
          {iosNeedsPwa ? (
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {language === 'en' ? 'Got it' : 'Mengerti'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={enable}
                disabled={busy}
                className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
              >
                {busy
                  ? (language === 'en' ? 'Enabling…' : 'Mengaktifkan…')
                  : (language === 'en' ? 'Enable Notifications' : 'Aktifkan Notifikasi')}
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="inline-flex h-9 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors hover:bg-muted"
              >
                {language === 'en' ? 'Maybe Later' : 'Nanti Saja'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
