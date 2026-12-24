'use client'

// push-client — Web Push subscription di sisi browser (client-only).
// - requestNotificationPermission(): minta izin Notification API
// - subscribePush(): daftar service worker + PushManager.subscribe + POST device
// - unsubscribePush(): hapus subscription & hapus device di server
// - detectDeviceType(): android | ios | desktop | browser

export interface PushSubscribeResult {
  ok: boolean
  reason?: string
  permission?: NotificationPermission | 'unsupported'
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  )
}

export function currentPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export function detectDeviceType(): string {
  if (typeof navigator === 'undefined') return 'browser'
  const s = navigator.userAgent.toLowerCase()
  if (/iphone|ipad|ipod/.test(s)) return 'ios'
  if (/android/.test(s)) return 'android'
  if (/electron|windows|mac os|linux/.test(s) || !/mobile/.test(s)) return 'desktop'
  return 'browser'
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/** Serialisasi applicationServerKey subscription → base64url (untuk perbandingan kunci). */
function subKeyToBase64Url(key: BufferSource | null | undefined): string {
  try {
    if (!key) return ''
    const bytes = key instanceof Uint8Array ? key : new Uint8Array(key as ArrayBuffer)
    let s = ''
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  } catch {
    return ''
  }
}

/** Minta izin notifikasi (harus dipanggil dari klik user). */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported'
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

/** Ambil public key VAPID dari server. */
async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await fetch('/api/notifications/vapid-public')
    if (!res.ok) return null
    const json = await res.json()
    return json.publicKey || null
  } catch {
    return null
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { getAuthHeaders: h } = await import('@/lib/auth-fetch')
    return h()
  } catch {
    return { 'Content-Type': 'application/json' }
  }
}

/**
 * Subscribe push + daftarkan perangkat ke server.
 * Asumsi: izin sudah 'granted' (cek permission sebelum memanggil).
 * GUARD Task 172: panggilan BERSAMAAN diledingkan jadi SATU eksekusi —
 * auto-ensure bisa terpicu hampir bersamaan (masuk app + event online +
 * interval heal); dua flow paralel saling meng-unsubscribe/DELETE dan
 * bisa menghapus baris device yang baru dibuat (race nyata saat E2E).
 */
let subscribeInFlight: Promise<PushSubscribeResult> | null = null

export async function subscribePush(): Promise<PushSubscribeResult> {
  if (subscribeInFlight) return subscribeInFlight
  const p = doSubscribePush().finally(() => {
    subscribeInFlight = null
  })
  subscribeInFlight = p
  return p
}

async function doSubscribePush(): Promise<PushSubscribeResult> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'unsupported', permission: 'unsupported' }
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, reason: 'permission', permission: Notification.permission }
  }

  try {
    const reg = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready

    const publicKey = await fetchVapidPublicKey()
    if (!publicKey) return { ok: false, reason: 'no-key', permission: 'granted' }

    // HEAL (Task 68): subscription lama bisa terikat ke VAPID public key yang
    // BERBEDA dari kunci server sekarang (mis. kunci pernah berganti/auto-heal
    // di server). Push dengan kunci tak cocok GAGAL SELAMANYA (403) — device
    // tampak "terdaftar" tapi notifikasi tidak pernah muncul. Solusi:
    // bandingkan applicationServerKey subscription vs kunci server — kalau
    // beda, buang subscription lama dan buat baru, lalu hapus device lama
    // di server supaya tidak menumpuk baris mati.
    let existing = await reg.pushManager.getSubscription()
    let staleEndpoint = ''
    if (existing) {
      const existingKey = subKeyToBase64Url(existing.options?.applicationServerKey)
      if (existingKey && existingKey !== publicKey) {
        staleEndpoint = existing.endpoint
        try {
          await existing.unsubscribe()
        } catch {
          /* ignore — tetap lanjut buat subscription baru */
        }
        existing = null
      }
    }

    const sub =
      existing ||
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      }))

    const subJson = sub.toJSON()
    const headers = await getAuthHeaders()
    const res = await fetch('/api/notifications/devices', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        subscription: subJson,
        deviceType: detectDeviceType(),
        userAgent: navigator.userAgent,
      }),
    })
    if (!res.ok) return { ok: false, reason: 'server', permission: 'granted' }
    const regJson = await res.json().catch(() => null)

    // Subscription baru berhasil didaftarkan → bersihkan device lama (endpoint mati)
    if (staleEndpoint) {
      fetch(`/api/notifications/devices?endpoint=${encodeURIComponent(staleEndpoint)}`, {
        method: 'DELETE',
        headers,
      }).catch(() => {})
    }

    // HEAL Task 172 — endpoint pernah DIMATIKAN server (pernah gagal 410):
    // kemungkinan besar subscription ini sudah mati di push service (FCM),
    // jadi memakai endpoint lama = push tidak pernah sampai ("notifikasi hanya
    // muncul di dalam aplikasi"). Paksa subscription BARU (endpoint baru),
    // daftarkan ulang, lalu hapus baris endpoint lama — DELETE hanya dilakukan
    // SETELAH POST subscription baru BENAR-BENAR SUKSES (guard race).
    if (regJson?.reactivated) {
      try {
        const fresh = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        })
        const freshRes = await fetch('/api/notifications/devices', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            subscription: fresh.toJSON(),
            deviceType: detectDeviceType(),
            userAgent: navigator.userAgent,
          }),
        })
        // Hapus baris endpoint lama HANYA bila subscription baru terdaftar sukses
        if (freshRes.ok && fresh.endpoint !== sub.endpoint) {
          fetch(`/api/notifications/devices?endpoint=${encodeURIComponent(sub.endpoint)}`, {
            method: 'DELETE',
            headers,
          }).catch(() => {})
        }
      } catch {
        /* Gagal buat subscription baru → tetap pakai upsert pertama (sudah aktif) */
      }
    }

    return { ok: true, permission: 'granted' }
  } catch (e) {
    console.warn('subscribePush error:', e)
    return { ok: false, reason: 'error', permission: Notification.permission }
  }
}

/** Hapus subscription push di browser + hapus device di server. */
export async function unsubscribePush(): Promise<boolean> {
  if (!isPushSupported()) return false
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) return false
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return true
    const endpoint = sub.endpoint
    const ok = await sub.unsubscribe()
    const headers = await getAuthHeaders()
    await fetch(
      `/api/notifications/devices?endpoint=${encodeURIComponent(endpoint)}`,
      { method: 'DELETE', headers }
    ).catch(() => {})
    return ok
  } catch {
    return false
  }
}

/** Cek apakah device ini sudah ter-subscribe push (subscription aktif). */
export async function isPushSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) return false
    const sub = await reg.pushManager.getSubscription()
    return !!sub
  } catch {
    return false
  }
}
