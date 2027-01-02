'use client'

// notification-popup-host — PUSAT POPUP NOTIFIKASI IN-APP (semua role).
//
// Sumber notifikasi (dedupe anti-ganda antar kanal & antar tab):
//   1. Realtime socket.io  (event 'notif:new' — saat app aktif, TANPA polling DB)
//   2. Service Worker push (postMessage 'NOTIF_NEW' — saat app fokus; SW
//      SELALU menampilkan notifikasi sistem juga — visual toast OS dijamin
//      tampil di semua kondisi; saat app fokus suara OS dibisukan agar
//      tidak dobel, popup in-app yang berbunyi)
//   3. Polling ringan 60s  (GET /api/notifications?since= — fallback)
//
// POPUP PENDAFTARAN AKUN BARU (admin/superadmin) — kartu terstruktur ala
// notifikasi WhatsApp: logo & nama app, header amber, detail pendaftar
// (nama, perusahaan, email, nomor WhatsApp, tanggal & jam, paket,
// status MENUNGGU VERIFIKASI) + 3 tombol:
//   LIHAT DETAIL → daftar pendaftar lengkap di panel admin (info akun & paket)
//   VERIFIKASI AKUN → halaman verifikasi dgn baris pendaftar di-highlight
//   TUTUP → menutup popup TANPA menghapus notifikasi (+ tombol X di header)
// Ringtone pendaftaran SINGKAT (~1.5 dtk, ala notifikasi WhatsApp) bunyi
// SEKALI per event — beberapa pendaftaran bersamaan digabung (throttle burst)
// agar suara tidak bertumpuk & tidak berulang utk notifikasi yang sama.
// Multi-tab: klaim via localStorage — hanya 1 tab yang menampilkan popup.
// PERINGATAN KEAMANAN (login 1 perangkat) memakai tema merah + ikon perisai,
// suara alarm khusus, dan TETAP tampil meski popup dimatikan di pengaturan.
// Suara berbeda per jenis (pendaftaran/pembayaran lunas/langganan/keamanan)
// via notif-sound — pembayaran "sudah dibayar" memakai LONCENG MP3 custom
// upload owner (Task 174): konfirmasi pembayaran pelanggan → admin (MENUNGGU
// VERIFIKASI) dan hasil verifikasi Disetujui → pelanggan.
// Preferensi: popup (notif-popup-off) & suara (notif-sound-muted) & volume
// (notif-sound-volume) di localStorage — diatur lewat Pengaturan → Notifikasi.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Bell, CalendarClock, ShieldAlert, UserPlus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { authFetch } from '@/lib/auth-fetch'
import { playNotifSound, unlockAudioOnInteraction, notifSoundKindFor, type NotifSoundKind } from '@/lib/notif-sound'
import { subscribeRealtime, type RealtimeNotification } from '@/lib/realtime-client'
import { isSecurityNotifType } from '@/lib/security-notif'
import { useLanguage } from '@/contexts/language-context'

interface RegSummary {
  regId: string
  nama: string
  /** username pendaftar (Task 173) — tampil di baris Username popup */
  username?: string
  perusahaan: string
  email: string
  wa: string
  tanggal: string
  paket: string
  status: string
}

interface PopupItem {
  id: string
  type: string
  title: string
  body: string
  link: string
  createdAt: string
  /** ringkasan pendaftaran (khusus type=registration dari event realtime) */
  reg?: RegSummary
}

const POPUP_OFF_KEY = 'notif-popup-off'
const SOUND_MUTE_KEY = 'notif-sound-muted'
// Task 175: sekali per sesi browser — user menutup peringatan izin push,
// push berikutnya yang gagal tampil tidak menampilkannya lagi sesi ini.
const PUSH_WARN_DISMISSED_KEY = 'push-display-warn-dismissed'
const DEDUPE_WINDOW_MS = 90_000
// Jeda minimum antar bunyi jenis sama — beberapa pendaftaran masuk hampir
// bersamaan digabung: popup tampil berurutan, RINGTONE cukup sekali.
const SOUND_BURST_GAP_MS = 3_000
// Masa berlaku klaim lintas-tab (hanya 1 tab menampilkan popup per event).
const CLAIM_TTL_MS = 15_000
// Jendela eleksi lintas-tab: klaim BC dikumpulkan selama jendela ini sebelum
// pemenang (ts terkecil, lalu tabId terkecil) menampilkan popup.
const ELECTION_WINDOW_MS = 130

function isPopupOff(): boolean {
  try {
    return localStorage.getItem(POPUP_OFF_KEY) === '1'
  } catch {
    return false
  }
}

export function isSoundMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function soundKindFor(type: string, title?: string): NotifSoundKind {
  if (isSecurityNotifType(type)) return 'security'
  // Task 174: mapping konsisten dgn bell pelanggan (notif-sound.ts) —
  // pembayaran "sudah dibayar" (MENUNGGU VERIFIKASI / Disetujui) → lonceng
  // MP3 custom owner; "ditolak" → nada generik.
  return notifSoundKindFor(type, title)
}

function typeIconNode(type: string, className: string) {
  if (isSecurityNotifType(type)) return <ShieldAlert className={className} />
  if (type === 'registration') return <UserPlus className={className} />
  if (type === 'subscription') return <CalendarClock className={className} />
  return <Bell className={className} />
}

export function NotificationPopupHost() {
  const router = useRouter()
  const { language } = useLanguage()
  const [current, setCurrent] = useState<PopupItem | null>(null)
  const [queue, setQueue] = useState<PopupItem[]>([])
  // Task 175 — peringatan "push tidak dapat tampil di luar aplikasi": SW
  // melaporkan showNotification gagal (umumnya izin notifikasi situs hilang/
  // direset di level browser). Tanpa ini, push datang tapi TIDAK PERNAH
  // tampil dan user tidak pernah tahu kenapa (in-app popup tetap normal).

  const seenRef = useRef<Map<string, number>>(new Map())
  const bcRef = useRef<BroadcastChannel | null>(null)
  // Waktu bunyi terakhir per jenis (tab ini + tab lain via BC) — penggabung burst
  const lastSoundAtRef = useRef<Map<string, number>>(new Map())
  const remoteSoundAtRef = useRef<Map<string, number>>(new Map())
  // ELEKSI lintas-tab: klaim (ts, tabId) per event key + event yang menunggu hasil
  const electionClaimsRef = useRef<Map<string, Array<{ ts: number; tabId: string }>>>(new Map())
  const pendingElectionRef = useRef<Map<string, { item: PopupItem; timer: ReturnType<typeof setTimeout> }>>(new Map())
  const tabIdRef = useRef<string>(Math.random().toString(36).slice(2, 10) + Date.now().toString(36))
  const lastPollRef = useRef<string>(new Date().toISOString())
  const popupOffRef = useRef<boolean>(false)
  const soundMutedRef = useRef<boolean>(false)
  const [popupOff, setPopupOff] = useState(false)
  const [pushDisplayBroken, setPushDisplayBroken] = useState(false)

  const readPrefs = useCallback(() => {
    popupOffRef.current = isPopupOff()
    soundMutedRef.current = isSoundMuted()
    setPopupOff(popupOffRef.current)
  }, [])

  // Sinkronkan preferensi antar komponen/tab (Pengaturan mengubah → host ikut)
  useEffect(() => {
    readPrefs()
    const handler = () => readPrefs()
    window.addEventListener('ds-notif-settings-changed', handler)
    window.addEventListener('storage', handler)
    return () => {
      window.removeEventListener('ds-notif-settings-changed', handler)
      window.removeEventListener('storage', handler)
    }
  }, [readPrefs])

  // Self-heal eleksi: jika pemenang lain mengklaim event yang sedang saya
  // tampilkan / antrekan → buang dari current & queue (tab pemenang yang tampil).
  const yieldIfLoser = useCallback((key: string, claims: Array<{ ts: number; tabId: string }>) => {
    const sorted = [...claims].sort((a, b) => a.ts - b.ts || (a.tabId < b.tabId ? -1 : 1))
    const winner = sorted[0]
    if (!winner || winner.tabId === tabIdRef.current) return
    // Cocokkan dengan item yang sedang tampil / antre berdasar id ATAU sig
    const matchKey = (it: PopupItem) => (it.id && it.id === key) || `${it.type}|${it.title}|${it.body}` === key
    setCurrent((cur) => (cur && matchKey(cur) ? null : cur))
    setQueue((q) => q.filter((it) => !matchKey(it)))
  }, [])

  useEffect(() => {
    unlockAudioOnInteraction()
    try {
      bcRef.current = new BroadcastChannel('ds-notif-popup')
      bcRef.current.onmessage = (ev: MessageEvent) => {
        const data = ev?.data
        if (!data || typeof data !== 'object') return

        if (data.type === 'notif-claim' && data.key) {
          // ELEKSI lintas-tab: kumpulkan klaim event (ts, tabId) dari tab lain.
          const claims = electionClaimsRef.current.get(String(data.key)) || []
          claims.push({ ts: Number(data.ts) || 0, tabId: String(data.tabId || '') })
          electionClaimsRef.current.set(String(data.key), claims)
          // Self-heal: klaim pemenang lain datang untuk event yang sedang saya
          // tampilkan/antre → saya mundur (tutup popup itu) agar TIDAK ganda.
          yieldIfLoser(String(data.key), claims)
          return
        }

        if (data.type === 'notif-sound' && data.kind) {
          // Tab lain memutar ringtone — catat agar tab ini tidak menumpuk
          // suara untuk burst yang sama.
          remoteSoundAtRef.current.set(String(data.kind), Number(data.ts) || Date.now())
          return
        }

        // Pesan legacy {key} — penanda "sudah dilihat" lintas tab
        const key = data.key
        if (key) seenRef.current.set(key, Date.now())
      }
    } catch {
      /* BroadcastChannel tak didukung — abaikan */
    }
    return () => {
      try {
        bcRef.current?.close()
      } catch {
        /* ignore */
      }
    }
  }, [yieldIfLoser])

  const markRead = useCallback((id: string) => {
    if (!id) return
    authFetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    }).catch(() => {})
  }, [])

  const showItem = useCallback((item: PopupItem) => {
    // Dedupe 1: signature (type|title|body) — kanal berbeda utk notif sama
    const sig = `${item.type}|${item.title}|${item.body}`
    const now = Date.now()
    const lastSig = seenRef.current.get(sig)
    if (lastSig && now - lastSig < DEDUPE_WINDOW_MS) return
    // Dedupe 2: id notifikasi DB (polling & SW push pakai id DB yang sama)
    if (item.id) {
      const lastId = seenRef.current.get(item.id)
      if (lastId && now - lastId < DEDUPE_WINDOW_MS) return
    }

    const key = item.id || sig
    const markSeen = () => {
      seenRef.current.set(sig, Date.now())
      if (item.id) seenRef.current.set(item.id, Date.now())
      try {
        bcRef.current?.postMessage({ key: sig })
        if (item.id) bcRef.current?.postMessage({ key: item.id })
      } catch {
        /* ignore */
      }
    }

    // Guard instan: pemenang eleksi menulis klaimnya ke localStorage —
    // re-delivery event yang sama (poll/push) dalam TTL di-skip di sini.
    try {
      const raw = localStorage.getItem(`notif-popup-claim:${key}`)
      if (raw) {
        const claimedTs = Number(raw.split('|')[0]) || 0
        if (now - claimedTs < CLAIM_TTL_MS) {
          markSeen()
          return
        }
      }
    } catch {
      /* localStorage diblokir — lanjut */
    }

    // Suara terkompaksi per burst (local + lintas tab via BC) — diputar di
    // jalur kemenangan eleksi / jalur security.
    const playElectedSound = () => {
      if (soundMutedRef.current) return
      const kind = soundKindFor(item.type, item.title)
      const nowS = Date.now()
      const lastMine = lastSoundAtRef.current.get(kind) || 0
      const lastOther = remoteSoundAtRef.current.get(kind) || 0
      if (nowS - Math.max(lastMine, lastOther) < SOUND_BURST_GAP_MS) return
      lastSoundAtRef.current.set(kind, nowS)
      try {
        bcRef.current?.postMessage({ type: 'notif-sound', kind, ts: nowS })
      } catch {
        /* ignore */
      }
      playNotifSound(kind)
    }

    const enqueuePopup = () => {
      // Popup (kecuali dimatikan) — PERINGATAN KEAMANAN SELALU tampil meski
      // preferensi popup dimatikan, karena menyangkut keamanan akun.
      if (popupOffRef.current && !isSecurityNotifType(item.type)) return
      setCurrent((prev) => {
        if (prev) {
          setQueue((q) => [...q.slice(-4), item])
          return prev
        }
        return item
      })
    }

    // PERINGATAN KEAMANAN → tanpa eleksi (langsung tampil + bunyi).
    if (isSecurityNotifType(item.type)) {
      markSeen()
      playElectedSound()
      enqueuePopup()
      return
    }

    // ELEKSI LINTAS-TAB (deterministik via BroadcastChannel): semua tab yang
    // menerima event yang sama saling mengirim klaim (ts, tabId) dalam jendela
    // ELECTION_WINDOW_MS; tab dengan (ts terkecil, lalu tabId terkecil) menang
    // dan SATU-SATUNYA yang menampilkan popup + memutar ringtone. Tab kalah
    // hanya menandai event sebagai dilihat (badge tetap ikut memuat ulang).
    // NB: klaim localStorage check-then-act RACE antar tab — eleksi BC inilah
    // keputusan final yang deterministik.
    const claims = [{ ts: now, tabId: tabIdRef.current }]
    electionClaimsRef.current.set(key, claims)
    try {
      bcRef.current?.postMessage({ type: 'notif-claim', key, ts: now, tabId: tabIdRef.current })
    } catch {
      /* ignore */
    }
    const timer = setTimeout(() => {
      pendingElectionRef.current.delete(key)
      const all = electionClaimsRef.current.get(key) || claims
      electionClaimsRef.current.delete(key)
      const sorted = [...all].sort((a, b) => a.ts - b.ts || (a.tabId < b.tabId ? -1 : 1))
      const winner = sorted[0]
      if (!winner || winner.tabId !== tabIdRef.current) {
        // Kalah eleksi — popup & ringtone cukup di tab pemenang
        markSeen()
        return
      }
      try {
        localStorage.setItem(`notif-popup-claim:${key}`, `${Date.now()}|${tabIdRef.current}`)
      } catch {
        /* ignore */
      }
      markSeen()
      playElectedSound()
      enqueuePopup()
    }, ELECTION_WINDOW_MS)
    pendingElectionRef.current.set(key, { item, timer })
  }, [yieldIfLoser])

  // 1) Realtime socket.io
  useEffect(() => {
    const unsubscribe = subscribeRealtime((notif: RealtimeNotification) => {
      showItem({
        id: notif.id || '',
        type: notif.type || 'info',
        title: notif.title || '',
        body: notif.body || '',
        link: notif.link || '',
        createdAt: notif.createdAt || new Date().toISOString(),
        reg: notif.reg,
      })
    })
    return unsubscribe
  }, [showItem])

  // 2) Service Worker push (saat app fokus) + navigasi dari notifikasi sistem
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const data = event?.data
      if (!data || typeof data !== 'object') return
      if (data.type === 'NOTIF_NEW' && data.payload) {
        const p = data.payload
        showItem({
          id: String(p.id || ''),
          type: String(p.type || 'info'),
          title: String(p.title || ''),
          body: String(p.body || ''),
          link: String(p.link || ''),
          createdAt: new Date().toISOString(),
          // FIX Task 173: ikutkan ringkasan `reg` dari payload push — tanpa ini
          // popup saat app FOKUS jatuh ke kartu generik (hilang detail
          // Nama/Username/Email/Paket/Tanggal & tombol VERIFIKASI AKUN) bila
          // pesan push SW menang race dgn event socket (dedupe id mengambil
          // yang pertama datang). Socket & push kini sama-sama membawa reg.
          reg: (p.reg as RegSummary | undefined) || undefined,
        })
      } else if (data.type === 'NOTIF_NAVIGATE' && data.payload?.link) {
        router.push(String(data.payload.link))
      } else if (data.type === 'PUSH_DISPLAY_FAILED') {
        // FIX Task 175: SW gagal menampilkan notifikasi sistem (izin situs
        // hilang/blokir). Tampilkan peringatan sekali per sesi — user diarahkan
        // ke Pengaturan → Notifikasi untuk mengaktifkan ulang.
        try {
          console.warn('[push] showNotification gagal:', data.reason)
          if (sessionStorage.getItem(PUSH_WARN_DISMISSED_KEY) !== '1') {
            setPushDisplayBroken(true)
          }
        } catch {
          setPushDisplayBroken(true)
        }
      }
    }
    navigator.serviceWorker?.addEventListener('message', handler)
    return () => navigator.serviceWorker?.removeEventListener('message', handler)
  }, [showItem, router])

  // 2b) Tes notifikasi dari Pengaturan → Notifikasi
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (!detail || typeof detail !== 'object') return
      showItem({
        id: String(detail.id || ''),
        type: String(detail.type || 'info'),
        title: String(detail.title || ''),
        body: String(detail.body || ''),
        link: String(detail.link || ''),
        createdAt: String(detail.createdAt || new Date().toISOString()),
      })
    }
    window.addEventListener('ds-notif-test-popup', handler)
    return () => window.removeEventListener('ds-notif-test-popup', handler)
  }, [showItem])

  // 3) Polling fallback ringan (60s) — hanya notifikasi BARU sejak poll terakhir
  useEffect(() => {
    const poll = async () => {
      try {
        const res = await authFetch(
          `/api/notifications?since=${encodeURIComponent(lastPollRef.current)}&take=5`
        )
        lastPollRef.current = new Date().toISOString()
        if (!res.ok) return
        const json = await res.json()
        const items: PopupItem[] = Array.isArray(json.notifications) ? json.notifications : []
        // Tampilkan dari terlama → terbaru agar urutan wajar
        items
          .slice()
          .reverse()
          .forEach((n) =>
            showItem({
              id: n.id,
              type: n.type,
              title: n.title,
              body: n.body,
              link: n.link || '',
              createdAt: n.createdAt,
            })
          )
      } catch {
        /* silent */
      }
    }
    // v338 HEMAT KUOTA: poll popup 60s→90s, HANYA saat tab terlihat & online
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return
      poll()
    }, 90_000)
    return () => clearInterval(timer)
  }, [showItem])

  const closeCurrent = useCallback(() => {
    setCurrent(null)
    setQueue((q) => {
      const [next, ...rest] = q
      if (next) setCurrent(next)
      return rest
    })
  }, [])

  const openDetail = useCallback(
    (item: PopupItem) => {
      markRead(item.id)
      closeCurrent()
      // LIHAT DETAIL utk pendaftaran: daftar pendaftar lengkap di Panel Admin
      // (Pelanggan → Akun Baru) — info akun, status & paket tanpa highlight.
      // VERIFIKASI AKUN (tombol terpisah) yang membuka deep-link highlight.
      if (item.type === 'registration' && item.reg?.regId) {
        router.push('/panel-admin?tab=pelanggan&sub=baru')
        return
      }
      if (item.link) {
        router.push(item.link)
      }
    },
    [markRead, closeCurrent, router]
  )

  // VERIFIKASI AKUN — buka halaman verifikasi akun (Panel Admin →
  // Pendaftar Baru) dengan deep-link verifikasi=<regId> agar baris pendaftar
  // langsung di-highlight + tombol Setujui/Tolak siap. Notifikasi ditandai
  // dibaca.
  const openVerify = useCallback(
    (item: PopupItem) => {
      markRead(item.id)
      closeCurrent()
      const regId = item.reg?.regId || ''
      router.push(
        regId
          ? `/panel-admin?tab=pelanggan&sub=baru&verifikasi=${encodeURIComponent(regId)}`
          : '/panel-admin?tab=pelanggan&sub=baru'
      )
    },
    [markRead, closeCurrent, router]
  )

  // Task 175 — banner peringatan push tidak dapat tampil (izin hilang).
  // HARUS render walau tidak ada popup aktif (early return null) — kegagalan
  // justru paling sering terjadi saat app terbuka tapi push datang dgn izin
  // yang sudah hilang di level browser.
  const dismissPushWarn = () => {
    setPushDisplayBroken(false)
    try { sessionStorage.setItem(PUSH_WARN_DISMISSED_KEY, '1') } catch {}
  }
  const warnBanner = pushDisplayBroken ? (
    <div
      className="fixed bottom-4 left-4 right-4 z-[105] mx-auto max-w-md animate-in slide-in-from-bottom-4 fade-in duration-300 md:left-4 md:right-auto"
      role="alert"
      aria-live="assertive"
      data-testid="banner-push-gagal-tampil"
    >
      <div className="rounded-xl border border-amber-300 bg-amber-50 shadow-xl overflow-hidden dark:border-amber-800 dark:bg-amber-950/70">
        <div className="flex items-start gap-3 p-4 pb-2">
          <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-900 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold leading-snug text-amber-900 dark:text-amber-100">
              {language === 'en'
                ? 'System notifications cannot appear'
                : 'Notifikasi sistem tidak dapat tampil'}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
              {language === 'en'
                ? 'Browser notification permission for Darrellsoft was lost or blocked, so push notifications outside the app will not appear. Open Settings → Notifications to re-enable it.'
                : 'Izin notifikasi browser untuk Darrellsoft hilang atau diblokir, sehingga notifikasi di luar aplikasi tidak akan muncul. Buka Pengaturan → Notifikasi untuk mengaktifkan ulang.'}
            </p>
          </div>
          <button
            type="button"
            onClick={dismissPushWarn}
            aria-label={language === 'en' ? 'Close' : 'Tutup'}
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-900 dark:text-amber-300 dark:hover:bg-amber-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-100/60 px-4 py-2.5 dark:border-amber-900 dark:bg-amber-900/40">
          <button
            type="button"
            data-testid="banner-push-buka-pengaturan"
            onClick={() => {
              dismissPushWarn()
              router.push('/administrasi/pengaturan/notifikasi')
            }}
            className="inline-flex h-8 items-center rounded-lg bg-amber-600 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-amber-700"
          >
            {language === 'en' ? 'Open Settings' : 'Buka Pengaturan'}
          </button>
          <button
            type="button"
            onClick={dismissPushWarn}
            className="inline-flex h-8 items-center rounded-lg px-3 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900"
          >
            {language === 'en' ? 'Later' : 'Nanti'}
          </button>
        </div>
      </div>
    </div>
  ) : null

  // Jangan render apa pun bila popup dimatikan (suara tetap jalan di atas) —
  // KECUALI PERINGATAN KEAMANAN yang selalu wajib tampil.
  if (!current) return warnBanner
  if (popupOff && !isSecurityNotifType(current.type)) return warnBanner

  const created = new Date(current.createdAt)
  const timeLabel = isNaN(created.getTime())
    ? ''
    : created.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })

  const isSecurity = isSecurityNotifType(current.type)
  // Popup terstruktur khusus PENDAFTARAN AKUN BARU (ringkasan reg dari event
  // realtime). Fallback kanal lama (push/poll tanpa reg) → kartu generik.
  const reg = current.type === 'registration' ? current.reg : undefined

  if (reg) {
    const tanggalLabel = (() => {
      const d = new Date(reg.tanggal || current.createdAt)
      return isNaN(d.getTime())
        ? '-'
        : d.toLocaleString('id-ID', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
    })()
    return (
      <>
        {warnBanner}
        <div
          // Mobile (spesifikasi ala WhatsApp): muncul di ATAS layar, selebar
          // layar dikurangi margin 1rem, animasi slide dari atas. Desktop (md+):
          // kanan-bawah, lebar max-w-sm, slide dari bawah — perilaku lama.
          className="fixed left-4 right-4 top-4 z-[100] w-[calc(100vw-2rem)] max-w-sm animate-in slide-in-from-top-4 fade-in duration-300 md:left-auto md:top-auto md:bottom-4 md:right-4 md:w-auto md:slide-in-from-bottom-4"
          role="alert"
          aria-live="polite"
          data-testid="popup-pendaftaran-baru"
        >
        <div className="rounded-xl border border-amber-300 bg-background shadow-xl overflow-hidden dark:border-amber-800">
          {/* Baris app — ala notifikasi WhatsApp desktop: logo + nama aplikasi */}
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-100 px-4 py-1.5 dark:border-amber-900 dark:bg-amber-950/60">
            <img
              src="/logo-ds.png"
              alt="Logo Darrellsoft"
              className="h-5 w-5 rounded-sm object-contain"
            />
            <span className="text-[10px] font-bold tracking-widest text-amber-800 dark:text-amber-200">
              DARRELLSOFT
            </span>
            <button
              type="button"
              onClick={closeCurrent}
              aria-label="Tutup notifikasi"
              className="ml-auto flex h-5 w-5 items-center justify-center rounded text-amber-700 transition-colors hover:bg-amber-200 hover:text-amber-900 dark:text-amber-300 dark:hover:bg-amber-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* Header */}
          <div className="bg-amber-500 px-4 py-2.5 text-white dark:bg-amber-600">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <p className="text-sm font-bold tracking-wide">PENDAFTARAN AKUN BARU!</p>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-amber-50">
              Ada pengguna baru yang berhasil mendaftar dan membutuhkan verifikasi.
            </p>
          </div>

          {/* Detail pendaftaran — informasi minimum, TANPA data rahasia */}
          <dl className="px-4 py-3 space-y-1.5 text-xs">
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Nama Pengguna</dt>
              <dd className="min-w-0 flex-1 break-words font-medium text-foreground">{reg.nama || '-'}</dd>
            </div>
            {/* Username (Task 173) — baris hanya tampil bila data tersedia
                (event lama sebelum fitur ini tidak punya field username). */}
            {reg.username ? (
              <div className="flex gap-2">
                <dt className="w-28 flex-shrink-0 text-muted-foreground">Username</dt>
                <dd className="min-w-0 flex-1 break-words text-foreground">{reg.username}</dd>
              </div>
            ) : null}
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Nama Perusahaan</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{reg.perusahaan || '-'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Email</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{reg.email || '-'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Nomor WhatsApp</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{reg.wa || '-'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Tanggal &amp; Jam</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{tanggalLabel}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 flex-shrink-0 text-muted-foreground">Paket Berlangganan</dt>
              <dd className="min-w-0 flex-1 break-words text-foreground">{reg.paket || '-'}</dd>
            </div>
            <div className="flex items-start gap-2 pt-0.5">
              <dt className="w-28 flex-shrink-0 pt-0.5 text-muted-foreground">Status Verifikasi</dt>
              <dd className="min-w-0 flex-1">
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800">
                  {reg.status || 'MENUNGGU VERIFIKASI'}
                </span>
              </dd>
            </div>
          </dl>

          {/* Tombol tindakan */}
          <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 px-4 py-2.5">
            <button
              type="button"
              data-testid="popup-lihat-detail"
              onClick={() => openDetail(current)}
              className="inline-flex h-8 items-center rounded-lg border bg-background px-3 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
            >
              LIHAT DETAIL
            </button>
            <button
              type="button"
              data-testid="popup-verifikasi-akun"
              onClick={() => openVerify(current)}
              className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              VERIFIKASI AKUN
            </button>
            <button
              type="button"
              onClick={closeCurrent}
              className="inline-flex h-8 items-center rounded-lg px-3 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              TUTUP
            </button>
          </div>
        </div>
      </div>
      </>
    )
  }

  return (
    <>
      {warnBanner}
      <div
        // Mobile: atas layar (ala WhatsApp); desktop (md+): kanan-bawah.
        className="fixed left-4 right-4 top-4 z-[100] w-[calc(100vw-2rem)] max-w-sm animate-in slide-in-from-top-4 fade-in duration-300 md:left-auto md:top-auto md:bottom-4 md:right-4 md:w-auto md:slide-in-from-bottom-4"
        role="alert"
        aria-live="polite"
      >
      <div
        className={cn(
          'rounded-xl border bg-background shadow-xl overflow-hidden',
          isSecurity && 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
        )}
      >
        <div className="flex items-start gap-3 p-4 pb-2">
          <div
            className={cn(
              'mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full',
              isSecurity
                ? 'bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400'
                : 'bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
            )}
          >
            {typeIconNode(current.type, 'h-4 w-4')}
          </div>
          <div className="min-w-0 flex-1">
            {isSecurity && (
              <span className="mb-1 inline-flex items-center gap-1 rounded-md bg-red-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                Peringatan Keamanan
              </span>
            )}
            <p className="text-sm font-semibold leading-snug break-words">{current.title}</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">{timeLabel}</p>
          </div>
          <button
            type="button"
            onClick={closeCurrent}
            aria-label="Tutup notifikasi"
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {current.body && (
          <div className="px-4 pb-3">
            <p className="max-h-40 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
              {current.body}
            </p>
          </div>
        )}
        <div className={cn('flex items-center gap-2 border-t bg-muted/40 px-4 py-2.5', isSecurity && 'border-red-200 dark:border-red-900')}>
          {current.link && (
            <button
              type="button"
              onClick={() => openDetail(current)}
              className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Lihat Detail
            </button>
          )}
          <button
            type="button"
            onClick={closeCurrent}
            className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium transition-colors hover:bg-muted"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
      </>
  )
}
