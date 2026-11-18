'use client'

// realtime-data-sync — jembatan WebSocket 'data-change' → pipeline
// sinkronisasi data yang sudah ada (data-sync.ts).
//
// Terpasang SEKALI di DashboardLayout (render null — murni side-effect),
// pola sama seperti NotificationPopupHost/realtime-notifications.
//
// ALUR REALTIME (tanpa polling database → tidak menghabiskan kuota Supabase):
// 1. API Next.js selesai mutasi data bisnis → emitDataChange(entities, user)
//    (src/lib/realtime-data.ts) → POST ke notif-service (fire-and-forget).
// 2. notif-service broadcast event 'data-change' { entities, actorId, at }
//    ke room socket `user:<id>` seluruh anggota grup (data perusahaan sama).
// 3. Komponen ini menerima event → dispatch CustomEvent window 'data-change'
//    (pola sama seperti offline-queue & connectivity-keeper utk event dari
//    sumber jauh) → mengalir ke DUA jalur sekaligus:
//    - smart-fetch listener → invalidasi smart-cache tab ini
//    - useDataChange/onDataChange → refetch halaman yang ber-subscribe

import { useEffect } from 'react'
import { subscribeDataChange, type DataChangeEvent } from '@/lib/realtime-client'
import { getAuthUser } from '@/lib/auth'

// Daftar entity valid (harus sama dengan DataEntity di data-sync.ts).
const VALID_ENTITIES: readonly string[] = [
  'items',
  'papers',
  'master-kertas',
  'printing-costs',
  'finishings',
  'customers',
  'settings',
  'riwayat-potong-kertas',
  'riwayat-cetakan',
  'invoice',
  'surat-jalan',
  'biaya',
  'kategori',
  'toko-pemasok',
  'stock-bahan',
  'harga-customer',
  'beranda',
  'laporan',
]

export function RealtimeDataSync() {
  useEffect(() => {
    const handler = (event: DataChangeEvent) => {
      try {
        const entities = Array.isArray(event?.entities) ? event.entities : []
        for (const raw of entities) {
          const entity = String(raw)
          if (VALID_ENTITIES.includes(entity)) {
            // Event dari sumber jauh (perangkat/akun lain) → dispatch
            // 'data-change' langsung: invalidasi smart-cache + refetch
            // halaman yang subscribe di tab ini (pola offline-queue).
            window.dispatchEvent(
              new CustomEvent('data-change', {
                detail: { entity, source: 'realtime' },
              }),
            )
          }
        }
      } catch {
        /* jangan sampai handler realtime memecah halaman */
      }
    }

    const unsubscribe = () => {
      /* diisi di bawah setelah auth tersedia */
    }

    // Auth room bisa berubah saat login/logout — refresh handler auth tiap
    // 'auth-change' (dipancarkan setAuthUser) + kirim auth ulang tiap connect
    // sudah ditangani di dalam subscribeDataChange; cukup subscribe sekali
    // dengan userId terkini saat mount, lalu ikuti perubahan auth.
    let unsub: (() => void) | null = null
    const attach = () => {
      const user = getAuthUser()
      const auth = { userId: user?.id || '', role: user?.role || 'user' }
      unsub?.()
      unsub = subscribeDataChange(handler, auth)
    }
    attach()

    window.addEventListener('auth-change', attach)
    return () => {
      window.removeEventListener('auth-change', attach)
      unsub?.()
    }
  }, [])

  return null
}
