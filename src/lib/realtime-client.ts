'use client'

// realtime-client — koneksi socket.io singleton untuk notifikasi realtime.
// Selalu connect via gateway: io('/?XTransformPort=3003') dengan path '/'.
// JANGAN pernah menulis port langsung di URL.
//
// SATU koneksi bersama per sesi (spesifikasi hemat kuota): semua konsumen
// (NotificationBell, NotificationPopupHost, RealtimeDataSync) memakai socket
// singleton yang sama. Auth room dikirim ulang tiap connect — menyertakan
// username + deviceToken agar SERVER memvalidasi role admin via backend
// (role dari browser tidak dipercaya untuk room 'admins').

import { io, Socket } from 'socket.io-client'
import { getAuthUser } from '@/lib/auth'
import { getOrCreateDeviceToken } from '@/lib/device'

export interface RealtimeNotification {
  id: string
  type: string
  title: string
  body: string
  link: string
  userId: string
  createdAt: string
  /** ringkasan minimal pendaftaran akun baru (opsional, hanya type=registration) */
  reg?: {
    regId: string
    nama: string
    /** username pendaftar (Task 173) */
    username?: string
    perusahaan: string
    email: string
    wa: string
    tanggal: string
    paket: string
    status: string
  }
}

let socket: Socket | null = null

export function getRealtimeSocket(): Socket {
  if (!socket) {
    // Default: gateway sandbox (Caddy XTransformPort → notif-service 3003).
    // Bila service di-host terpisah (mis. VPS utk produksi), set env
    // NEXT_PUBLIC_REALTIME_URL ke URL socket lengkap (mis. wss://host).
    const url = process.env.NEXT_PUBLIC_REALTIME_URL || '/?XTransformPort=3003'
    socket = io(url, {
      transports: ['websocket', 'polling'],
      forceNew: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 8000,
      timeout: 10000,
    })
  }
  return socket
}

/**
 * resetRealtimeSocket — putuskan koneksi & buang singleton. Dipanggil saat
 * LOGOUT: sesi admin berakhir → koneksi realtime ikut berhenti (unsubscribe
 * tuntas, spesifikasi "unsubscribe ketika logout"). Login berikutnya membuat
 * koneksi baru lewat getRealtimeSocket().
 */
export function resetRealtimeSocket(): void {
  try {
    socket?.disconnect()
  } catch {
    /* ignore */
  }
  socket = null
}

/** Auth payload room — identitas + device token utk validasi backend. */
function currentAuthPayload(): { userId: string; role: string; username: string; deviceToken: string } {
  const user = getAuthUser()
  return {
    userId: user?.id || '',
    role: user?.role || '',
    username: user?.username || '',
    deviceToken: getOrCreateDeviceToken(),
  }
}

/**
 * subscribeRealtime — daftarkan handler untuk event 'notif:new'.
 * Mengembalikan fungsi unsubscribe. Auth room dikirim setiap connect
 * agar reconnection otomatis join ulang ke room yang benar (server
 * memvalidasi ulang role admin tiap auth — tidak percayai browser).
 */
export function subscribeRealtime(
  handler: (notif: RealtimeNotification) => void,
): () => void {
  const s = getRealtimeSocket()

  const joinAuth = () => {
    try {
      s.emit('auth', currentAuthPayload())
    } catch {
      /* ignore */
    }
  }

  s.on('connect', joinAuth)
  if (s.connected) joinAuth()

  s.on('notif:new', handler)

  return () => {
    s.off('connect', joinAuth)
    s.off('notif:new', handler)
  }
}

// ============================================================
// DATA-CHANGE: sinkronisasi realtime data perusahaan (grup).
// Event 'data-change' { entities: string[], actorId, at } dikirim server
// setelah mutasi API data bisnis (src/lib/realtime-data.ts). Handler di
// client memanggil notifyDataChange(entity) sehingga mengalir ke pipeline
// sinkronisasi yang sudah ada: invalidasi smart-cache + refetch halaman
// (useDataChange) + BroadcastChannel lintas-tab.
// ============================================================

export interface DataChangeEvent {
  entities: string[]
  actorId: string
  at: number
}

/**
 * subscribeDataChange — daftarkan handler untuk event 'data-change'.
 * Room auth sama seperti notif: emit('auth', ...) tiap connect agar
 * reconnection otomatis join ulang ke room yang benar.
 */
export function subscribeDataChange(
  handler: (event: DataChangeEvent) => void,
): () => void {
  const s = getRealtimeSocket()

  const joinAuth = () => {
    try {
      s.emit('auth', currentAuthPayload())
    } catch {
      /* ignore */
    }
  }

  s.on('connect', joinAuth)
  if (s.connected) joinAuth()

  s.on('data-change', handler)

  return () => {
    s.off('connect', joinAuth)
    s.off('data-change', handler)
  }
}
