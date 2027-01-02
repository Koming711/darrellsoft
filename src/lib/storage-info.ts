/**
 * Storage Info (v338) — kumpulkan statistik penyimpanan lokal untuk UI
 * Pengaturan → Penyimpanan Lokal → Manajemen Cache (bagian I & J).
 *
 * Sumber data:
 * - IndexedDB darrell-local-cache (getUserCacheStats) — salinan data GET per-uid
 * - IndexedDB darrell-offline-queue (getQueueStats) — transaksi belum tersinkron
 * - Service Worker cache darrell-api-runtime-v2 (via postMessage) — salinan
 *   respons API per-uid
 * - navigator.storage.estimate() — kuota & pemakaian perangkat
 * - navigator.storage.persisted() — status penyimpanan permanen
 *
 * Semua pembacaan LOKAL — nol request jaringan/Supabase.
 */

import { getUserCacheStats, getLastSyncAt, type UserCacheStats } from './local-cache'
import { getQueueStats } from './offline-queue'
import { currentUid } from './smart-fetch'

export interface LocalStorageSnapshot {
  uid: string
  /** Statistik cache data (IndexedDB, per-uid) */
  cache: UserCacheStats
  /** Jumlah entri cache API di Service Worker (per-uid) */
  swApiCacheCount: number | null
  /** Antrian transaksi: pending + failed (parkir) */
  queue: { pending: number; failed: number }
  /** Waktu sinkronisasi sukses terakhir (epoch ms, 0 = belum pernah) */
  lastSyncAt: number
  /** Status penyimpanan lokal (IndexedDB terpakai) */
  indexedDbOk: boolean
  /** Status penyimpanan permanen (navigator.storage.persisted) */
  persisted: boolean | null
  /** Pemakaian perangkat (navigator.storage.estimate) */
  usageBytes: number | null
  quotaBytes: number | null
  /** Error kompilasi informasi (bila ada) */
  error?: string
}

/** Format byte → teks manusiawi (KB/MB/GB) */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !isFinite(bytes)) return '-'
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}

/** Tanggal-jam singkat Indonesia (epoch ms → "2 Jan 2027 14.05") */
export function formatDateTimeId(ms: number): string {
  if (!ms) return 'belum pernah'
  try {
    return new Date(ms).toLocaleString('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    }).replace(':', '.')
  } catch {
    return '-'
  }
}

/**
 * Minta jumlah entri cache API milik uid dari Service Worker.
 * Timeout 2 detik → null (SW tidak aktif / tidak menjawab).
 */
function askSwApiCacheCount(uid: string): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        resolve(null)
        return
      }
      let settled = false
      const done = (n: number | null) => {
        if (settled) return
        settled = true
        navigator.serviceWorker.removeEventListener('message', onMsg)
        clearTimeout(timer)
        resolve(n)
      }
      const onMsg = (e: MessageEvent) => {
        if (e.data?.type === 'API_CACHE_STATS_RESULT' && String(e.data.uid) === String(uid)) {
          done(typeof e.data.count === 'number' ? e.data.count : null)
        }
      }
      const timer = setTimeout(() => done(null), 2000)
      navigator.serviceWorker.addEventListener('message', onMsg)
      navigator.serviceWorker.ready
        .then((reg) => {
          const target = reg.active || navigator.serviceWorker.controller
          if (!target) { done(null); return }
          target.postMessage({ type: 'API_CACHE_STATS', uid })
        })
        .catch(() => done(null))
    } catch {
      resolve(null)
    }
  })
}

/** Hapus cache API milik uid di Service Worker (dipakai tombol hapus manual). */
export function clearSwApiCacheForUid(uid: string): void {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_API_CACHE', uid: String(uid) })
  } catch {
    /* SW tidak aktif — abaikan */
  }
}

/** Minta browser melindungi penyimpanan (persist). Kembalikan hasil akhir. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return null
    const already = await navigator.storage.persisted?.().catch(() => false)
    if (already) return true
    return await navigator.storage.persist()
  } catch {
    return null
  }
}

/**
 * Kumpulkan snapshot lengkap penyimpanan lokal untuk uid saat ini.
 * Semua async dijalankan paralel; kegagalan per-bagian tidak saling menjatuhkan.
 */
export async function collectStorageSnapshot(): Promise<LocalStorageSnapshot> {
  const uid = currentUid()
  const [cache, queue, swCount, estimate, persisted] = await Promise.all([
    uid ? getUserCacheStats(uid) : Promise.resolve<UserCacheStats>({ entryCount: 0, approxBytes: 0, oldestAt: 0, newestAt: 0, perEntity: {} }),
    getQueueStats().catch(() => ({ pending: 0, failed: 0 })),
    uid ? askSwApiCacheCount(uid) : Promise.resolve(null),
    (async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null
        const est = await navigator.storage.estimate()
        return { usage: est.usage ?? null, quota: est.quota ?? null }
      } catch { return null }
    })(),
    (async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return null
        return await navigator.storage.persisted()
      } catch { return null }
    })(),
  ])
  return {
    uid,
    cache,
    swApiCacheCount: swCount,
    queue,
    lastSyncAt: uid ? getLastSyncAt(uid) : 0,
    indexedDbOk: cache.entryCount > 0 || cache.approxBytes > 0 || swCount !== null,
    persisted,
    usageBytes: estimate?.usage ?? null,
    quotaBytes: estimate?.quota ?? null,
  }
}
