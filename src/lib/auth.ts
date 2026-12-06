// Authentication utility functions

import { clearLastRoute } from './last-route'

export interface User {
  id?: string
  username: string
  /** Password is only present on the login form payload, never persisted to
   *  localStorage. Marked optional so the stored auth user (id/username/name/
   *  role/sessionId) satisfies this type. */
  password?: string
  name?: string
  role?: string
  sessionId?: string
  /** Info grup perusahaan (owner/anggota) — ikut disimpan ke grup_info. */
  grup?: { grupId: string; peran: string; status: string; izin: string[] } | null
}

// Custom event name dispatched whenever localStorage 'auth' changes.
// AuthProvider listens for this (plus 'storage' for cross-tab) so that the
// `user` state stays in sync even when auth is written from another component
// (e.g. PaymentDialog auto-login) without a full page reload.
export const AUTH_CHANGE_EVENT = 'auth-change'

function notifyAuthChange() {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT))
  } catch {
    // ignore (very old browsers)
  }
}

export function getAuthUser(): User | null {
  if (typeof window === 'undefined') return null

  const authData = localStorage.getItem('auth')
  if (!authData) return null
  try {
    const parsed = JSON.parse(authData) as User
    // Self-heal: cookie sesi bisa terhapus sendiri (dibersihkan browser /
    // WebView dgn kebijakan cookie) sementara localStorage bertahan — tanpa
    // sinkron ini UI masih "login" tapi semua API berbasis cookie membalas
    // 401 / daftar kosong (mis. dropdown Harga Customer tidak berisi).
    ensureAuthCookies(parsed)
    return parsed
  } catch {
    return null
  }
}

const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 365 * 10 // 10 tahun — sama dgn login

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))
  return match ? decodeURIComponent(match[1]) : null
}

/**
 * Sinkronkan cookie sesi (userId/userRole) dgn identitas di localStorage.
 *
 * Cookie ini memang tidak httpOnly (logout pun menghapusnya via
 * document.cookie), jadi menulisnya ulang dari klien konsisten dgn model
 * keamanan aplikasi. Atribut cookie disamakan dgn yang di-set API login
 * (path=/, max-age 10 tahun, samesite=lax).
 *
 * Bila cookie ditolak browser sepenuhnya, tulisan ini gagal diam-diam —
 * permintaan API masih bisa terautentikasi lewat header x-user-id/
 * x-user-role pada fetch yang memakai authFetch.
 */
export function ensureAuthCookies(user?: User): void {
  if (typeof document === 'undefined') return
  let u = user
  if (!u) {
    try {
      const raw = localStorage.getItem('auth')
      u = raw ? (JSON.parse(raw) as User) : null
    } catch {
      u = null
    }
  }
  if (!u?.id) return
  const wantId = u.id
  const wantRole = u.role || ''
  if (
    readCookie('userId') === wantId &&
    (!wantRole || readCookie('userRole') === wantRole)
  ) {
    return // sudah sinkron — jangan tulis ulang tiap panggilan
  }
  try {
    const attrs = `path=/; max-age=${AUTH_COOKIE_MAX_AGE}; samesite=lax`
    document.cookie = `userId=${encodeURIComponent(wantId)}; ${attrs}`
    if (wantRole) document.cookie = `userRole=${encodeURIComponent(wantRole)}; ${attrs}`
  } catch {
    // cookie diblokir browser — biarkan authFetch mengirim header identitas
  }
}

export function setAuthUser(user: User): void {
  if (typeof window === 'undefined') return
  localStorage.setItem('auth', JSON.stringify(user))
  // Pastikan cookie sesi ikut ter-set — alur login non-API (mis. auto-login
  // PaymentDialog) tidak melewati endpoint login yang men-set cookie.
  ensureAuthCookies(user)
  // Info grup perusahaan (RBAC menu anggota grup) — sinkron dgn cache klien
  try {
    if (user.grup) {
      localStorage.setItem('grup_info', JSON.stringify(user.grup))
    }
  } catch {
    // ignore
  }
  notifyAuthChange()
}

/**
 * Bersihkan sesi login di perangkat ini.
 *
 * Task 68 — KEBIJAKAN PUSH SUBSCRIPTION SAAT SESI BERAKHIR:
 * - Logout MANUAL (user menekan tombol logout) → push subscription
 *   dihancurkan + baris device dihapus (keamanan perangkat bersama).
 * - Sesi berakhir PAKSA (kick device_conflict "Login 1 Perangkat", sesi
 *   dicabut, auto-logout inaktivitas, sesi basi saat login, 401) → push
 *   subscription DIPERTAHANKAN ({ keepPush: true }): perangkat tetap milik
 *   admin yang sama dan wajib terus menerima notifikasi pendaftaran walau
 *   sesi aplikasi di perangkat itu sedang tidak aktif. Sebelumnya SEMUA
 *   akhir sesi menghancurkan subscription → setiap kali admin berpindah
 *   perangkat, push di perangkat yang di-kick mati (FCM 410) dan notifikasi
 *   "di luar aplikasi" tidak pernah muncul lagi sampai enable manual ulang.
 */
export function clearAuthUser(opts?: { keepPush?: boolean }): void {
  const keepPush = opts?.keepPush === true
  if (typeof window === 'undefined') return
  // PUSH UNSUBSCRIBE (keamanan perangkat bersama): HANYA saat logout manual.
  // Sesi berakhir paksa (device_conflict/dicabut server) TIDAK menghancurkan
  // push — device akan terdaftar ulang otomatis (auto-ensure) bila akun yang
  // sama login kembali di perangkat ini.
  if (!keepPush) {
    try {
      const rawAuthPush = localStorage.getItem('auth')
      const pushUser = rawAuthPush ? JSON.parse(rawAuthPush) : null
      if (pushUser?.id && 'serviceWorker' in navigator && 'PushManager' in window) {
        navigator.serviceWorker
          .getRegistration()
          .then(async (reg) => {
            const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
            if (!sub || !reg) return
            const headers: Record<string, string> = { 'Content-Type': 'application/json' }
            headers['x-user-id'] = String(pushUser.id)
            if (pushUser.role) headers['x-user-role'] = String(pushUser.role)
            await fetch(
              `/api/notifications/devices?endpoint=${encodeURIComponent(sub.endpoint)}`,
              { method: 'DELETE', headers, keepalive: true }
            ).catch(() => {})
            await sub.unsubscribe().catch(() => {})
          })
          .catch(() => {})
      }
    } catch {
      /* ignore */
    }
  }
  // LOGIN 1 PERANGKAT: cabut sesi perangkat ini di server (status → revoked)
  // sehingga akun boleh login kembali di perangkat lain. Hanya sesi milik
  // perangkat INI yang dicabut (identifikasi via device token) — fire-and-forget.
  try {
    const rawAuth = localStorage.getItem('auth')
    const uid = rawAuth ? (JSON.parse(rawAuth) as User)?.id : null
    if (uid) {
      const rawToken = localStorage.getItem('ds_device_token')
      const token = rawToken || readCookie('dsDevice') || ''
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: uid, deviceToken: token }),
        keepalive: true,
      }).catch(() => {})
    }
  } catch {
    // ignore
  }
  // Hapus catatan halaman terakhir milik user ini — setelah logout, buka
  // ulang aplikasi kembali mulai dari Beranda (bukan halaman user sebelumnya).
  try {
    const raw = localStorage.getItem('auth')
    const uid = raw ? (JSON.parse(raw) as User)?.id : null
    if (uid) clearLastRoute(String(uid))
    // KEBIJAKAN CACHE PERMANEN (spesifikasi H — "Logout tidak menghapus cache"):
    // logout TIDAK menghapus cache data lokal (IndexedDB per-uid) maupun cache
    // API di service worker. Semua entri cache dikunci PER-UID (uid pemiliknya),
    // jadi akun lain di perangkat yang sama TIDAK bisa membaca data akun ini —
    // isolasi tetap terjaga tanpa penghapusan. Login kembali dengan akun yang
    // sama langsung memakai cache sebelumnya (bisa dipakai offline segera).
    // Penghapusan cache HANYA dilakukan MANUAL oleh pemilik akun lewat
    // Pengaturan → Penyimpanan Lokal → Manajemen Cache (lib/cache-manager.ts).
    // Antrean offline yang belum tersinkron juga tidak tersentuh (IDB terpisah).
  } catch {
    // ignore
  }
  localStorage.removeItem('auth')
  // Hapus juga cache RBAC grup perusahaan
  try {
    localStorage.removeItem('grup_info')
  } catch {
    // ignore
  }
  // Logout manual harus menghapus JUGA cookie sesi (userId, userRole) yang
  // di-set oleh API login. Tanpa ini server masih menganggap browser login
  // dan pengguna bisa "ter-logged in" kembali secara tidak sengaja.
  try {
    document.cookie = 'userId=; Max-Age=0; path=/'
    document.cookie = 'userRole=; Max-Age=0; path=/'
  } catch {
    // ignore
  }
  notifyAuthChange()
}

export function isAuthenticated(): boolean {
  return getAuthUser() !== null
}

export function logout(opts?: { keepPush?: boolean }): void {
  clearAuthUser(opts)
}

/**
 * Get auth headers for API requests.
 * Includes x-user-id and x-user-role so server can identify the user
 * for strict per-user data isolation.
 */
export function getAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  const user = getAuthUser()
  if (!user) return {}
  const headers: Record<string, string> = {}
  if (user.id) headers['x-user-id'] = user.id
  if (user.role) headers['x-user-role'] = user.role
  return headers
}
