'use client'

import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import { Sidebar } from './sidebar-desktop'
import { MobileHeader, MobileBottomNav } from './sidebar'
import { CompanyDataPopup } from './company-data-popup'
import { NotificationPopupHost } from './notification-popup-host'
import { RealtimeDataSync } from './realtime-data-sync'
import { EnableNotificationPrompt } from './enable-notification-prompt'
import { PushStatusGuard } from './push-status-guard'
import { resetRealtimeSocket } from '@/lib/realtime-client'
import { SubscriptionGate } from './subscription-gate'
import { SubscriptionWaitingPopup } from './subscription-waiting-popup'
import { ExpiredAccountGate } from './expired-account-gate'
import type { SubscriptionAccessInfo, ExpiredLockInfo } from '@/lib/subscription'
import { usePathname, useRouter } from 'next/navigation'
import { getAuthUser, setAuthUser, clearAuthUser, type User } from '@/lib/auth'
import { getOrCreateDeviceToken } from '@/lib/device'
import { saveLastRoute } from '@/lib/last-route'
import { tagCurrentHistoryEntry } from '@/lib/app-history'
import { setGrupInfo } from '@/lib/permissions'
import { hasFeatureAccess, getFeatureIdForPath, getFirstAccessiblePath, saveRolePermissions } from '@/lib/permissions'
import { authFetch } from '@/lib/auth-fetch'
import { noteAppOpened, saveEntitlementFromVerify, getOfflineAccessState, describeOfflineState } from '@/lib/offline-entitlement'
import { requestPersistentStorage } from '@/lib/storage-info'
import { AlertTriangle, LogOut, ShieldAlert, TimerOff, Lock, Crown } from 'lucide-react'
import { toast } from 'sonner'
import { useLanguage } from '@/contexts/language-context'

// === MODULE-LEVEL SESSION CACHE ===
// Persists across navigations so DashboardLayout doesn't need to re-verify on every mount
interface CachedSession {
  user: any
  userProfile: { createdAt: string | null; validUntil: string | null } | null
  autoLogoutMin: number
  logoutWarningSec: number
  sessionWarning: string | null
  forceLogoutAvailable: boolean
  accountExpired: boolean
  subBlocked: boolean
  subInfo: SubscriptionAccessInfo | null
  expiredLock: ExpiredLockInfo | null
  cachedAt: number
}
let _sessionCache: CachedSession | null = null
const SESSION_CACHE_TTL = 120_000 // 2 minutes

function getSessionCache(): CachedSession | null {
  // Check module-level cache first
  if (_sessionCache && Date.now() - _sessionCache.cachedAt <= SESSION_CACHE_TTL) {
    return _sessionCache
  }
  // Fallback to sessionStorage
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem('__dashboard_session_cache')
      if (stored) {
        const parsed = JSON.parse(stored) as CachedSession
        if (Date.now() - parsed.cachedAt <= SESSION_CACHE_TTL) {
          _sessionCache = parsed
          return parsed
        }
        sessionStorage.removeItem('__dashboard_session_cache')
      }
    } catch {}
  }
  _sessionCache = null
  return null
}

function setSessionCache(data: Omit<CachedSession, 'cachedAt'>) {
  const entry = { ...data, cachedAt: Date.now() }
  _sessionCache = entry
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem('__dashboard_session_cache', JSON.stringify(entry))
    } catch {}
  }
}

function invalidateSessionCache() {
  _sessionCache = null
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem('__dashboard_session_cache')
    } catch {}
  }
}



interface DashboardLayoutProps {
  children: React.ReactNode
  title?: string
  subtitle?: string
}

export function DashboardLayout({ children, title, subtitle }: DashboardLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<any>(null)
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  // Sidebar desktop kini SELALU icon-only (w-14) — margin konten mengikuti lebar itu.
  // Saat hover, sidebar melebar sebagai OVERLAY (fixed) — konten tidak bergeser.
  const desktopMargin = 'lg:ml-14'

  // === SESSION CHECK STATE ===
  const [sessionWarning, setSessionWarning] = useState<string | null>(null)
  const [forceLogoutAvailable, setForceLogoutAvailable] = useState(false)
  const [accountExpired, setAccountExpired] = useState(false)
  const sessionIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // === AUTO-LOGOUT STATE ===
  const lastActivityRef = useRef(Date.now())
  const countdownActiveRef = useRef(false)
  const [autoLogoutMin, setAutoLogoutMin] = useState(0)
  const [logoutWarningSec, setLogoutWarningSec] = useState(0)
  const [showCountdown, setShowCountdown] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const autoLogoutIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // === NO ACCESS STATE ===
  const [noAccess, setNoAccess] = useState(false)

  // === SUBSCRIPTION GATE STATE (aplikasi terkunci selama pembayaran belum diverifikasi admin) ===
  const [subBlocked, setSubBlocked] = useState(false)
  const [subInfo, setSubInfo] = useState<SubscriptionAccessInfo | null>(null)
  const [subRechecking, setSubRechecking] = useState(false)
  // Popup "Aplikasi Belum Dapat Digunakan" di beranda (/pembukaan) saat
  // konfirmasi pembayaran pelanggan masih menunggu verifikasi admin.
  const [subPopupOpen, setSubPopupOpen] = useState(false)
  // Ref sinkron dgn state — dipakai saat menulis cache (nilai terbaru tanpa dependensi efek)
  const subStateRef = useRef<{ blocked: boolean; info: SubscriptionAccessInfo | null }>({ blocked: false, info: null })

  // === EXPIRED LOCK STATE (Task 155/156 — akun expired = tidak aktif) ===
  // PERMINTAAN OWNER: "apabila akun sudah expired, maka semua menu tidak bisa
  // digunakan kecuali paket saya dan pilih paket untuk perpanjang".
  // Akun terkunci tetap bisa membuka /pembukaan (banner peringatan),
  // /langganan-saya, /pilih-paket, /konfirmasi-paket & pembayaran tagihan —
  // rute lain diganti layar kunci penuh (ExpiredAccountGate) + API modul
  // lain dibalas 403 expiredLock oleh proxy.
  const [expiredLock, setExpiredLock] = useState<ExpiredLockInfo | null>(null)
  const expiredLockRef = useRef<ExpiredLockInfo | null>(null)

  // === INIT GUARD (prevent double init in StrictMode) ===
  const initDoneRef = useRef(false)

  // === USER PROFILE (for header dates) ===
  const [userProfile, setUserProfile] = useState<{ createdAt: string | null; validUntil: string | null } | null>(null)

  // === PERMISSION VERSION (forces re-render of Sidebar when permissions update) ===
  const [permVersion, setPermVersion] = useState(0)

  // === INSTANT RESTORE FROM CACHE (useLayoutEffect runs before browser paint) ===
  // This eliminates the loading spinner flash on client-side navigation.
  // On SSR, cache is null so this is a no-op (spinner shows on first load as expected).
  useLayoutEffect(() => {
    const cache = getSessionCache()
    if (cache) {
      setUser(cache.user)
      setSessionWarning(cache.sessionWarning ?? null)
      setForceLogoutAvailable(cache.forceLogoutAvailable ?? false)
      setAccountExpired(cache.accountExpired ?? false)
      // Auto-logout dinonaktifkan (sesi selalu aktif, logout hanya manual).
      // Cache lama di localStorage bisa menyimpan nilai > 0 — dipaksa 0.
      setAutoLogoutMin(0)
      setLogoutWarningSec(0)
      setUserProfile(cache.userProfile ?? null)
      // Pulihkan juga status gate langganan — agar aplikasi TIDAK sempat tampil
      // (bahkan sekilas) saat sesi cached ternyata masih terkunci verifikasi.
      subStateRef.current = { blocked: cache.subBlocked ?? false, info: cache.subInfo ?? null }
      setSubBlocked(cache.subBlocked ?? false)
      setSubInfo(cache.subInfo ?? null)
      // Pulihkan juga mode terkunci expired (Task 155/156) — akun expired yang
      // navigasi antar halaman tetap terkunci tanpa kedip aplikasi penuh.
      expiredLockRef.current = cache.expiredLock ?? null
      setExpiredLock(cache.expiredLock ?? null)
      setReady(true)
    }
  }, [])

  // Listen for permission updates from hak-akses page (immediate re-render)
  useEffect(() => {
    const handler = () => setPermVersion(v => v + 1)
    window.addEventListener('permissions-updated', handler)
    return () => window.removeEventListener('permissions-updated', handler)
  }, [])

  // === CATAT HALAMAN TERAKHIR + TAG URUTAN HISTORY ===
  // Setiap rute aplikasi yang dikunjungi dicatat per user (localStorage).
  // Dipakai root '/' (termasuk start_url PWA /?source=pwa): membuka/refresh
  // aplikasi mengembalikan pengguna ke halaman terakhir sebelum ditutup/
  // di-refresh — bukan selalu ke Beranda. Rute funnel (login/daftar/checkout)
  // & /panel-admin tidak dicatat (filter di saveLastRoute).
  // tagCurrentHistoryEntry: tandai entry history dengan nomor urut in-app
  // (dsAppIdx) — dipakai tombol back mobile utk membedakan "ada halaman
  // sebelumnya di app" (router.back) vs entry pertama (fallback Beranda).
  useEffect(() => {
    if (!pathname) return
    tagCurrentHistoryEntry()
    if (!user?.id) return
    saveLastRoute(String(user.id), pathname)
  }, [user?.id, pathname])

  // === LOGOUT HANDLER ===
  // Task 68: keepPush=true untuk akhir sesi PAKSA (kick Login 1 Perangkat,
  // sesi dicabut, auto-logout inaktivitas, akun expired) — push subscription
  // DIPERTAHANKAN agar perangkat tetap menerima notifikasi pendaftaran.
  // Logout manual (tombol keluar) tetap memanggil tanpa argumen → push ikut
  // dihapus (keamanan perangkat bersama).
  const handleLogout = useCallback((keepPush?: boolean) => {
    clearAuthUser({ keepPush: keepPush === true })
    invalidateSessionCache()
    // Putuskan koneksi realtime (socket.io) sesi ini — spesifikasi notif:
    // "unsubscribe ketika logout" — sesi berakhir, room admins/user ikut lepas.
    resetRealtimeSocket()
    // Bersihkan cache data API di service worker agar data pribadi akun lama
    // tidak tersaji offline ke pengguna berikutnya di perangkat yang sama
    try {
      if (typeof caches !== 'undefined') {
        caches.delete('darrell-api-runtime').catch(() => {})
      }
    } catch {}
    setAccountExpired(false)
    setSessionWarning(null)
    setForceLogoutAvailable(false)
    // Reset mode terkunci expired (Task 155/156)
    expiredLockRef.current = null
    setExpiredLock(null)
    if (sessionIntervalRef.current) clearInterval(sessionIntervalRef.current)
    if (autoLogoutIntervalRef.current) clearInterval(autoLogoutIntervalRef.current)
    sessionIntervalRef.current = null
    autoLogoutIntervalRef.current = null
    window.location.href = '/'
  }, [])

  // Stay logged in handler (resets activity + dismisses countdown)
  const handleStayLoggedIn = useCallback(() => {
    lastActivityRef.current = Date.now()
    countdownActiveRef.current = false
    setShowCountdown(false)
    setCountdown(0)
  }, [])

  // === APPLY VERIFY-SESSION RESPONSE (dipakai init, bg refresh, interval 10s, recheck manual) ===
  const applyVerifyData = useCallback((data: {
    valid?: boolean
    expired?: boolean
    warningMessage?: string
    forceLogoutAvailable?: boolean
    permissions?: { features: Record<string, boolean>; subPermissions: Record<string, Record<string, boolean>> }
    securitySettings?: { auto_logout_min?: number; logout_warning_sec?: number }
    subscriptionAccess?: SubscriptionAccessInfo | null
    expiredLock?: ExpiredLockInfo | null
    grup?: { grupId: string; peran: string; status: string; izin: string[] } | null
  }) => {
    const authUser = getAuthUser()
    // v338 ENTITLEMENT OFFLINE: simpan bukti verifikasi online terakhir
    // (serverTime + status langganan versi server) — dasar masa akses
    // offline 30 hari (lib/offline-entitlement.ts).
    if (authUser?.id) saveEntitlementFromVerify(authUser.id, data)
    if (data.securitySettings) {
      setAutoLogoutMin(data.securitySettings.auto_logout_min || 0)
      setLogoutWarningSec(data.securitySettings.logout_warning_sec || 0)
    }
    if (data.permissions && authUser?.role) {
      saveRolePermissions(authUser.role, data.permissions.features, data.permissions.subPermissions)
      setPermVersion(v => v + 1)
    }
    // RBAC grup perusahaan: sinkronkan izin menu anggota/owner (poll 10 detik)
    if (data.grup !== undefined) {
      setGrupInfo(data.grup ? data.grup : null)
      setPermVersion(v => v + 1)
    }
    if (!data.valid) {
      if (data.expired) {
        setAccountExpired(true)
        setSessionWarning(data.warningMessage || t('akun_sudah_expired'))
      } else if (data.warningMessage) {
        setSessionWarning(data.warningMessage)
        setForceLogoutAvailable(!!data.forceLogoutAvailable)
      }
    }
    // === SUBSCRIPTION GATE: kunci/buka aplikasi sesuai keputusan server ===
    if (data.subscriptionAccess) {
      const blocked = !data.subscriptionAccess.allowed
      subStateRef.current = { blocked, info: data.subscriptionAccess }
      setSubBlocked(blocked)
      setSubInfo(data.subscriptionAccess)
    }
    // === EXPIRED LOCK (Task 155/156): masuk/keluar mode perpanjangan ===
    // Response tanpa expiredLock berarti akun tidak terkunci (mis. setelah
    // perpanjangan disetujui) — state dikosongkan agar gate terangkat.
    expiredLockRef.current = data.expiredLock ?? null
    setExpiredLock(data.expiredLock ?? null)
  }, [t])

  // === MANUAL RECHECK (tombol "Periksa Status Verifikasi" di layar gate) ===
  const handleSubscriptionRecheck = useCallback(async () => {
    const authUser = getAuthUser()
    if (!authUser) return
    setSubRechecking(true)
    try {
      const res = await authFetch('/api/auth/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: authUser.username, sessionId: authUser.sessionId, role: authUser.role, deviceToken: getOrCreateDeviceToken() }),
      })
      const data = await res.json()
      applyVerifyData(data)
      if (data.subscriptionAccess?.allowed) {
        toast.success('Pembayaran disetujui — aplikasi dapat digunakan.')
      } else if (data.subscriptionAccess) {
        toast.info(data.subscriptionAccess.message)
      } else {
        toast.info('Status belum berubah — menunggu verifikasi admin.')
      }
    } catch {
      toast.error('Gagal memeriksa status. Coba lagi.')
    } finally {
      setSubRechecking(false)
    }
  }, [applyVerifyData])

  // === POPUP BERANDA: pembayaran menunggu verifikasi admin ===
  // reason 'menunggu_verifikasi' (konfirmasi pembayaran sudah terkirim):
  // di beranda (/pembukaan) aplikasi tampil normal + popup pemberitahuan;
  // di rute modul lain tetap layar gate penuh — modul tidak bisa dipakai.
  const subWaitingVerification = subBlocked && subInfo?.reason === 'menunggu_verifikasi'
  const onPembukaan = pathname === '/pembukaan'
  // Popup wajib-data perusahaan terbuka? (broadcast dr CompanyDataPopup)
  // Selagi terbuka, dialog modal Radix lain (popup menunggu verifikasi) HARUS
  // ditunda — Radix meng-inert konten di luarnya (pointer-events:none) sehingga
  // popup perusahaan jadi tidak bisa diketik bila keduanya terbuka bersamaan.
  const [companyPopupOpen, setCompanyPopupOpen] = useState(false)
  useEffect(() => {
    const handler = (e: Event) => setCompanyPopupOpen(Boolean((e as CustomEvent).detail))
    window.addEventListener('company-popup-open', handler)
    return () => window.removeEventListener('company-popup-open', handler)
  }, [])

  // === EXPIRED LOCK INSTANT (Task 155/156): 403 expiredLock dari proxy ===
  // API modul yang dipanggil akun terkunci dibalas 403 expiredLock (lihat
  // auth-fetch) → event ini membuat mode terkunci AKTIF SEGERA tanpa menunggu
  // heartbeat berikutnya. Detail lengkap (tanggal/paket) menyusul dari
  // verify-session.
  useEffect(() => {
    const handler = () => {
      if (expiredLockRef.current) return
      const minimal: ExpiredLockInfo = { locked: true, expiredAt: null, planName: null, isGroupMember: false }
      expiredLockRef.current = minimal
      setExpiredLock(minimal)
    }
    window.addEventListener('ds-expired-lock', handler)
    return () => window.removeEventListener('ds-expired-lock', handler)
  }, [])
  useEffect(() => {
    // Auto-muncul saat mendarat di beranda; tutup saat pindah rute atau
    // saat langganan sudah disetujui (subBlocked false).
    // DITUNDA selagi popup data perusahaan terbuka — muncul otomatis
    // setelah data perusahaan disimpan (companyPopupOpen → false).
    setSubPopupOpen(subWaitingVerification && onPembukaan && !companyPopupOpen)
  }, [subWaitingVerification, onPembukaan, companyPopupOpen])

  // === PEMBERITAHUAN MASA OFFLINE >30 HARI (v338, bagian L) ===
  // Bila >30 hari sejak verifikasi online terakhir → tampilkan pemberitahuan
  // agar melakukan verifikasi online. LOKAL SAJA (tanpa request jaringan);
  // cache data & transaksi offline TIDAK PERNAH dihapus karena ini.
  const [offlineOverdueNotice, setOfflineOverdueNotice] = useState<string>('')
  useEffect(() => {
    const check = () => {
      const authUser = getAuthUser()
      if (!authUser?.id) { setOfflineOverdueNotice(''); return }
      const st = getOfflineAccessState(authUser.id)
      setOfflineOverdueNotice(st.status === 'overdue' ? describeOfflineState(st) : '')
    }
    check()
    window.addEventListener('offline', check)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    const t2 = setInterval(check, 60_000)
    return () => {
      window.removeEventListener('offline', check)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
      clearInterval(t2)
    }
  }, [])

  // === INITIAL AUTH + SETTINGS LOAD (runs once) ===
  useEffect(() => {
    if (initDoneRef.current) return
    initDoneRef.current = true

    // v338: watermark anti-mundur jam untuk masa akses offline 30 hari
    noteAppOpened()
    // v338: minta perlindungan penyimpanan permanen ke browser (best-effort,
    // tanpa UI — tombol manual juga ada di Pengaturan → Penyimpanan Lokal)
    void requestPersistentStorage()

    // If cache was already restored by useLayoutEffect, skip the full init.
    // Just do a background refresh to keep session data up-to-date.
    const existingCache = getSessionCache()
    if (existingCache) {
      // State was already restored by useLayoutEffect — just do background refresh
      // Do a background session refresh without blocking UI
      const bgRefresh = async () => {
        const authUser = getAuthUser()
        if (!authUser) return
        try {
          const sessionRes = await authFetch('/api/auth/verify-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: authUser.username, sessionId: authUser.sessionId, role: authUser.role, deviceToken: getOrCreateDeviceToken() }),
          })
          const data = await sessionRes.json()
          applyVerifyData(data)
          // Update cache with fresh data
          setSessionCache({
            user: authUser,
            userProfile: existingCache.userProfile,
            autoLogoutMin: data.securitySettings?.auto_logout_min || 0,
            logoutWarningSec: data.securitySettings?.logout_warning_sec || 0,
            sessionWarning: data.valid ? null : (data.warningMessage || null),
            forceLogoutAvailable: data.valid ? false : !!data.forceLogoutAvailable,
            accountExpired: data.valid ? false : !!data.expired,
            subBlocked: subStateRef.current.blocked,
            subInfo: subStateRef.current.info,
            expiredLock: expiredLockRef.current,
          })
        } catch {
          // Background refresh failed — keep using cached data
        }
      }
      bgRefresh()
      return
    }

    let cancelled = false

    const init = async () => {
      try {
        let authUser = getAuthUser()
        if (!authUser) {
          // Bootstrap sesi: cookie login masih ada tetapi localStorage 'auth'
          // kosong (mis. dibersihkan browser / di-evict). Cookie userId yang
          // masih valid = sesi sah → pulihkan sesi dari server agar user
          // tetap langsung masuk Beranda tanpa harus login ulang.
          let hasSessionCookie = false
          try {
            hasSessionCookie = /(?:^|;\s*)userId=/.test(document.cookie)
          } catch {}
          if (hasSessionCookie) {
            try {
              const meRes = await fetch('/api/auth/me', { cache: 'no-store' })
              if (meRes.ok) {
                const me = await meRes.json()
                if (me?.id && me?.username) {
                  const restored: User = {
                    id: me.id,
                    username: me.username,
                    name: me.namaLengkap || me.username,
                    role: me.role || '',
                  }
                  setAuthUser(restored)
                  if (!cancelled) {
                    setUser(restored)
                    setUserProfile({ createdAt: me.createdAt || null, validUntil: me.validUntil || null })
                    setReady(true)
                  }
                  // Evaluasi gate langganan segera (jangan tunggu interval 10s)
                  ;(async () => {
                    try {
                      const vRes = await authFetch('/api/auth/verify-session', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ username: restored.username, sessionId: restored.sessionId, role: restored.role, deviceToken: getOrCreateDeviceToken() }),
                      })
                      const vData = await vRes.json()
                      if (!cancelled) applyVerifyData(vData)
                    } catch {}
                  })()
                  return
                }
              }
            } catch {}
          }
          if (!cancelled) setReady(true)
          return
        }
        if (cancelled) return
        setUser(authUser)

        // Fetch user profile for header dates (fire and forget)
        authFetch('/api/auth/me')
          .then(r => {
            if (r.status === 403) return r.json().then(data => {
              if (data?.expired && !cancelled) {
                setAccountExpired(true)
                setSessionWarning(data.error || t('akun_expired_perpanjang'))
              }
              return null
            })
            return r.ok ? r.json() : null
          })
          .then(data => { if (data && !cancelled) {
            setUserProfile({ createdAt: data.createdAt || null, validUntil: data.validUntil || null })
            // Update cache with profile data
            const currentCache = getSessionCache()
            if (currentCache) {
              setSessionCache({ ...currentCache, userProfile: { createdAt: data.createdAt || null, validUntil: data.validUntil || null } })
            }
          } })
          .catch(() => {})

        // Wait for session verification BEFORE checking permissions
        try {
          const sessionRes = await authFetch('/api/auth/verify-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: authUser.username, sessionId: authUser.sessionId, role: authUser.role, deviceToken: getOrCreateDeviceToken() }),
          })
          if (cancelled) return
          const data = await sessionRes.json()
          if (cancelled) return

          applyVerifyData(data)

          // Update session cache with verified data
          setSessionCache({
            user: authUser,
            userProfile: null,
            autoLogoutMin: data.securitySettings?.auto_logout_min || 0,
            logoutWarningSec: data.securitySettings?.logout_warning_sec || 0,
            sessionWarning: data.valid ? null : (data.warningMessage || null),
            forceLogoutAvailable: data.valid ? false : !!data.forceLogoutAvailable,
            accountExpired: data.valid ? false : !!data.expired,
            subBlocked: subStateRef.current.blocked,
            subInfo: subStateRef.current.info,
            expiredLock: expiredLockRef.current,
          })

          // === AUTO-BACKUP CHECK ===
          // Check if auto-backup is due and trigger it silently
          if (data.valid && authUser.role !== 'superadmin') {
            authFetch('/api/database/auto-backup', { method: 'POST' })
              .then(r => r.ok ? r.json() : null)
              .then(backupData => {
                if (backupData?.success && !backupData?.skipped) {
                  console.log(`✅ Auto backup: ${backupData.fileName} (${backupData.totalRows} records)`)
                }
              })
              .catch(() => {}) // silent fail
          }
        } catch {
          // Session verification failed - continue anyway
        }

      } catch {
        // On error, don't redirect — just show the page
      } finally {
        if (!cancelled) {
          setReady(true)
          // Cache session data for instant navigation
          const authUser = getAuthUser()
          if (authUser) {
            setSessionCache({
              user: authUser,
              userProfile: null, // will be updated by authFetch below
              autoLogoutMin: 0,
              logoutWarningSec: 0,
              sessionWarning: null,
              forceLogoutAvailable: false,
              accountExpired: false,
              subBlocked: subStateRef.current.blocked,
              subInfo: subStateRef.current.info,
              expiredLock: expiredLockRef.current,
            })
          }
        }
      }
    }

    init()

    return () => { cancelled = true }
  }, [])

  // === PERMISSION CHECK ON ROUTE CHANGE ===
  useEffect(() => {
    if (!user || !ready) return
    if (user.role === 'superadmin') { setNoAccess(false); return }

    const featureId = getFeatureIdForPath(pathname)
    if (featureId) {
      const allowed = hasFeatureAccess(user.role, featureId)
      setNoAccess(!allowed)
    } else {
      setNoAccess(false)
    }
  }, [pathname, user, ready, permVersion])

  // === PERIODIC SESSION CHECK — HEMAT KUOTA (v338) ===
  // Dulu: POST /api/auth/verify-session tiap 10 DETIK = ±8.640 request DB
  // per hari per perangkat (boros kuota, melanggar ketentuan owner
  // "tidak ada polling tiap 10 detik"). Kini:
  // - HANYA saat tab terlihat (document.visibilityState === 'visible') —
  //   tab latar/background = NOL request.
  // - Interval 120 detik saat aplikasi benar-benar dipakai.
  // - Trigger event: kembali fokus/visible, kembali online, dan setelah
  //   sinkronisasi antrian offline (via window event 'ds-session-recheck').
  // Deteksi kick "Login 1 Perangkat" & expired-lock TETAP CEPAT karena:
  // setiap API call nyata dibalas 403 deviceConflict/expiredLock oleh
  // server dan auth-fetch langsung memprosesnya (tanpa menunggu heartbeat).
  useEffect(() => {
    if (!ready || !user) return

    const HEARTBEAT_MS = 120_000
    let lastBeat = 0
    const beat = (force = false) => {
      const authUser = getAuthUser()
      if (!authUser || !authUser.sessionId) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      const now = Date.now()
      if (!force && now - lastBeat < HEARTBEAT_MS - 5_000) return
      lastBeat = now
      authFetch('/api/auth/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: authUser.username, sessionId: authUser.sessionId, role: authUser.role, deviceToken: getOrCreateDeviceToken() }),
      })
      .then(r => r.json())
      .then(data => {
        applyVerifyData(data)
      })
      .catch(() => {})
    }

    sessionIntervalRef.current = setInterval(() => beat(), HEARTBEAT_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') beat(true) }
    const onOnline = () => beat(true)
    const onRecheck = () => beat(true)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('ds-session-recheck', onRecheck as EventListener)

    return () => {
      if (sessionIntervalRef.current) {
        clearInterval(sessionIntervalRef.current)
        sessionIntervalRef.current = null
      }
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('ds-session-recheck', onRecheck as EventListener)
    }
  }, [ready, user, applyVerifyData])

  // === ACTIVITY LISTENERS ===
  useEffect(() => {
    const events = ['mousemove', 'keydown', 'scroll', 'click', 'touchstart'] as const
    const handler = () => { lastActivityRef.current = Date.now() }
    events.forEach(e => window.addEventListener(e, handler, { passive: true }))
    return () => events.forEach(e => window.removeEventListener(e, handler))
  }, [])

  // === AUTO-LOGOUT INTERVAL ===
  useEffect(() => {
    if (!ready) return

    autoLogoutIntervalRef.current = setInterval(() => {
      if (autoLogoutMin === 0) return

      const elapsed = (Date.now() - lastActivityRef.current) / 1000
      const autoLogoutSec = autoLogoutMin * 60

      if (elapsed >= autoLogoutSec) {
        handleLogout(true) // auto-logout inaktivitas — bukan pilihan user → keep push
        return
      }

      if (logoutWarningSec > 0 && elapsed >= autoLogoutSec - logoutWarningSec) {
        countdownActiveRef.current = true
        setShowCountdown(true)
        setCountdown(Math.ceil(autoLogoutSec - elapsed))
      } else if (countdownActiveRef.current) {
        countdownActiveRef.current = false
        setShowCountdown(false)
        setCountdown(0)
      }
    }, 1000)

    return () => {
      if (autoLogoutIntervalRef.current) {
        clearInterval(autoLogoutIntervalRef.current)
        autoLogoutIntervalRef.current = null
      }
    }
  }, [ready, autoLogoutMin, logoutWarningSec, handleLogout])

  // === LOADING STATE ===
  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--app-content-bg, hsl(var(--background)))' }}>
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--app-content-bg, hsl(var(--background)))' }}>
        <div className="text-center p-8">
          <div className="w-16 h-16 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center mb-4 mx-auto">
            <AlertTriangle className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <h2 className="text-xl font-bold text-foreground mb-2">{t('not_logged_in')}</h2>
          <p className="text-sm text-muted-foreground mb-4">{t('login_required_msg')}</p>
          <button
            onClick={() => {
              clearAuthUser()
              window.location.href = '/login'
            }}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors"
          >
            {t('masuk')}
          </button>
        </div>
      </div>
    )
  }

  // === EXPIRED LOCK GATE (Task 155/156): akun expired = TIDAK AKTIF ===
  // PERMINTAAN OWNER: "apabila akun sudah expired, maka semua menu tidak bisa
  // digunakan kecuali paket saya dan pilih paket untuk perpanjang".
  // Rute yang TETAP terbuka utk akun terkunci: beranda (/pembukaan — tempat
  // banner peringatan "sudah lewat N hari"), Paket Saya (/langganan-saya),
  // Pilih Paket (/pilih-paket), konfirmasi paket & halaman pembayaran tagihan.
  // Rute modul lain diganti layar kunci penuh (ExpiredAccountGate); API-nya
  // juga dibalas 403 expiredLock oleh proxy (lapisan server).
  const onExpiredLockAllowedRoute = (() => {
    if (!pathname) return false
    if (pathname === '/pembukaan') return true
    if (pathname === '/langganan-saya') return true
    if (pathname === '/pilih-paket') return true
    if (pathname === '/konfirmasi-paket') return true
    return pathname.startsWith('/langganan/')
  })()
  if (expiredLock && !onExpiredLockAllowedRoute) {
    return (
      <ExpiredAccountGate
        lock={expiredLock}
        rechecking={subRechecking}
        onRecheck={() => { void handleSubscriptionRecheck() }}
        onLogout={handleLogout}
      />
    )
  }

  // === SUBSCRIPTION GATE: aplikasi TERKUNCI selama pembayaran belum diverifikasi admin ===
  // Seluruh isi aplikasi diganti layar pemblokiran — tidak ada modul yang bisa diakses.
  // PENGECUALIAN: reason 'menunggu_verifikasi' di beranda (/pembukaan) — aplikasi tampil
  // normal dan cukup popup pemberitahuan (sesuai permintaan: login → beranda + popup).
  if (subBlocked && !(subWaitingVerification && onPembukaan)) {
    return (
      <SubscriptionGate
        info={subInfo}
        rechecking={subRechecking}
        onRecheck={handleSubscriptionRecheck}
        onLogout={handleLogout}
      />
    )
  }

  // === NO ACCESS SCREEN (PRO) ===
  // Compute back navigation info
  const berandaPath = user ? (getFirstAccessiblePath(user.role) || '/pembukaan') : '/pembukaan'
  const backLabelMap: Record<string, string> = {
    '/invoice': t('kembali_ke_beranda'),
    '/surat-jalan': t('kembali_ke_beranda'),
    '/purchase-order': t('kembali_ke_beranda'),
    '/riwayat-pembelian': t('kembali_ke_beranda'),
    '/riwayat-penjualan': t('kembali_ke_beranda'),
  }
  const backPathMap: Record<string, string> = {
    '/invoice': berandaPath,
    '/surat-jalan': berandaPath,
    '/purchase-order': berandaPath,
    '/riwayat-pembelian': berandaPath,
    '/riwayat-penjualan': berandaPath,
  }
  const backLabel = backLabelMap[pathname] || t('kembali_ke_beranda')
  const backPath = backPathMap[pathname] || (user ? (getFirstAccessiblePath(user.role) || '/pembukaan') : '/pembukaan')

  if (noAccess) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: 'var(--app-content-bg)' }}>
        <Sidebar
          username={user?.username || 'User'}
          role={user?.role}
          onLogout={handleLogout}
          accountLocked={!!expiredLock}
        />
        <div className={`${desktopMargin} transition-all duration-300`}>
          <MobileHeader username={user?.username} role={user?.role} title={title} subtitle={subtitle} userProfile={userProfile} />
          {/* Task 176: penjaga status push OS — banner perbaikan 1 klik saat
              notifikasi di luar aplikasi belum aktif di perangkat ini. */}
          <PushStatusGuard />
          <main className="p-4 pb-20 lg:py-8 lg:pb-8 lg:px-[3mm]">
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
              <div className="w-20 h-20 rounded-full bg-amber-50 dark:bg-amber-900/20 flex items-center justify-center mb-5 relative">
                <Lock className="w-9 h-9 text-amber-500" />
                <div className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-amber-500 flex items-center justify-center">
                  <Crown className="w-4 h-4 text-white" />
                </div>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-900/30 mb-3">
                <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">{t('fitur_pro')}</span>
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">{t('fitur_belum_tersedia')}</h2>
              <p className="text-sm text-muted-foreground max-w-md">
                {t('fitur_belum_diaktifkan_prefix')}<span className="font-semibold text-foreground">{title}</span>{t('fitur_belum_diaktifkan_suffix')}
                {t('hubungi_admin')}
              </p>
              <a
                href="/pembukaan"
                onClick={(e) => {
                  e.preventDefault()
                  window.location.replace('/pembukaan')
                }}
                className="mt-5 px-5 py-2.5 bg-primary text-primary-foreground text-sm font-medium rounded-lg hover:bg-primary/90 transition-colors no-underline inline-block cursor-pointer"
              >
                {backLabel}
              </a>
            </div>
          </main>
        </div>
      </div>
    )
  }

  // === RENDER ===
  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--app-content-bg)' }}>
      <Sidebar
        username={user?.username || 'User'}
        role={user?.role}
        onLogout={handleLogout}
        permVersion={permVersion}
        accountLocked={!!expiredLock}
      />

      <div className={`${desktopMargin} transition-all duration-300`}>
        <MobileHeader
          username={user?.username}
          role={user?.role}
          title={title}
          subtitle={subtitle}
          userProfile={userProfile}
        />

        {/* ===== PENJAGA STATUS PUSH OS (Task 176) =====
            Banner in-flow di bawah header: bila notifikasi di luar aplikasi
            (toast OS / pusat notifikasi ala WhatsApp Web) belum aktif di
            perangkat ini — izin belum diberikan, subscription hilang, atau
            diblokir browser — tampil peringatan + perbaikan SATU KLIK.
            Push sehat → banner tidak dirender sama sekali. */}
        <PushStatusGuard />

        {/* Main Content — extra bottom padding on mobile for bottom nav + safe area.
            Margin kiri/kanan desktop 3mm untuk SEMUA halaman (permintaan user). Mobile tetap p-4. */}
        <main className="p-4 pb-20 lg:py-8 lg:pb-8 lg:px-[3mm]">
          {children}
        </main>
      </div>

      {/* ===== Mobile Bottom Navigation ===== */}
      <MobileBottomNav role={user?.role} onMoreClick={() => setSidebarOpen(true)} username={user?.username} onLogout={handleLogout} accountLocked={!!expiredLock} />

      {/* ===== MODAL: ACCOUNT EXPIRED ===== */}
      {accountExpired && sessionWarning && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="rounded-2xl shadow-2xl border border-red-200 dark:border-red-800 max-w-sm w-full p-6 animate-in fade-in zoom-in duration-200" style={{ backgroundColor: 'var(--card)' }}>
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                <TimerOff className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">{t('account_expired')}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{t('account_expired_desc')}</p>
              </div>
            </div>
            <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl p-4 mb-5">
              <p className="text-sm text-red-700 dark:text-red-400 leading-relaxed">{sessionWarning}</p>
            </div>
            <div className="space-y-2">
              <button
                onClick={() => router.push('/pilih-paket')}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 rounded-xl transition-colors"
              >
                <span className="flex items-center justify-center gap-2">
                  <Crown className="w-4 h-4" /> {t('perpanjang_langganan')}
                </span>
              </button>
              <button
                onClick={() => handleLogout(true)} // akun expired — paksa, keep push
                className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-xl transition-colors"
                autoFocus
              >
                <span className="flex items-center justify-center gap-2">
                  <LogOut className="w-4 h-4" /> {t('ok_mengerti')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== MODAL: SESSION WARNING (Login 1 Perangkat) =====
          Muncul bila sesi perangkat ini ditolak server: sesi aktif milik
          perangkat lain (device_conflict) atau sesi dicabut administrator
          (session_revoked). Pengambilalihan sesi otomatis TIDAK diizinkan —
          hanya logout ke halaman login. */}
      {/* ===== BANNER: MASA OFFLINE >30 HARI (v338, bagian L) ===== */}
      {offlineOverdueNotice && (
        <div className="fixed inset-x-0 top-0 z-[9998] bg-red-600 text-white shadow-lg" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-center">
            <span className="flex-1 min-w-0">{offlineOverdueNotice}</span>
            <button
              onClick={() => { void handleSubscriptionRecheck() }}
              className="shrink-0 rounded-lg bg-white/20 px-3 py-1 font-semibold hover:bg-white/30 transition-colors"
            >
              Verifikasi Sekarang
            </button>
          </div>
        </div>
      )}

      {sessionWarning && !accountExpired && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="rounded-2xl shadow-2xl border border-red-200 dark:border-red-800 max-w-sm w-full p-6 animate-in fade-in zoom-in duration-200" style={{ backgroundColor: 'var(--card)' }}>
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 flex items-center justify-center flex-shrink-0">
                <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">PERINGATAN KEAMANAN!</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Login 1 Perangkat Darrellsoft</p>
              </div>
            </div>
            <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-xl p-4 mb-5">
              <p className="text-sm text-red-700 dark:text-red-400 leading-relaxed">{sessionWarning}</p>
            </div>
            <button
              onClick={() => handleLogout(true)} // kick Login 1 Perangkat — paksa, keep push
              className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-xl transition-colors"
              autoFocus
            >
              {t('ok_logout')}
            </button>
          </div>
        </div>
      )}

      {/* ===== MODAL: AUTO-LOGOUT COUNTDOWN ===== */}
      {showCountdown && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="rounded-2xl shadow-2xl border border-amber-200 dark:border-amber-800 max-w-sm w-full p-6 animate-in fade-in zoom-in duration-200" style={{ backgroundColor: 'var(--card)' }}>
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-foreground">{t('session_ending')}</h3>
                <p className="text-xs text-muted-foreground mt-0.5">{t('session_ending_desc')}</p>
              </div>
            </div>
            <div className="text-center py-5">
              <div className="text-6xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">{countdown}</div>
              <p className="text-sm text-muted-foreground mt-2">{t('detik_tersisa')}</p>
            </div>
            <button
              onClick={handleStayLoggedIn}
              className="w-full bg-amber-500 hover:bg-amber-600 text-white font-semibold py-2.5 rounded-xl transition-colors"
              autoFocus
            >
              {t('tetap_login')}
            </button>
          </div>
        </div>
      )}

      {/* ===== POPUP: APLIKASI BELUM DAPAT DIGUNAKAN (beranda, menunggu verifikasi admin) ===== */}
      <SubscriptionWaitingPopup
        info={subInfo}
        open={subPopupOpen && !companyPopupOpen}
        onOpenChange={setSubPopupOpen}
        rechecking={subRechecking}
        onRecheck={() => { void handleSubscriptionRecheck() }}
      />

      {/* ===== POPUP: COMPANY DATA POPUP (untuk demo user baru dari checkout) ===== */}
      {user && <CompanyDataPopup />}

      {/* ===== NOTIFIKASI OTOMATIS: popup in-app + suara (semua role) ===== */}
      <NotificationPopupHost />

      {/* ===== REALTIME DATA-SYNC: WebSocket 'data-change' → refetch halaman
           anggota grup tanpa polling database (hemat kuota Supabase) ===== */}
      <RealtimeDataSync />

      {/* ===== PROMPT IZIN NOTIFIKASI PERTAMA KALI (install/login pertama) ===== */}
      {user && <EnableNotificationPrompt />}
    </div>
  )
}
