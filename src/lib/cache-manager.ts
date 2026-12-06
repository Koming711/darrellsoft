/**
 * Cache Manager — Manajemen Cache (Pengaturan → Penyimpanan Lokal).
 *
 * SATU-SATUNYA jalur penghapusan cache data di aplikasi (kebijakan permanen):
 * - Tidak ada penghapusan otomatis (umur/jumlah/idle/logout/update).
 * - Hanya pemilik akun yang login yang dapat menghapus cache MILIKNYA —
 *   selalu difilter uid aktif; cache akun lain tidak tersentuh.
 * - Antrean offline yang belum tersinkron TIDAK PERNAH ikut dihapus
 *   (IndexedDB darrell-offline-queue terpisah) — diperingatkan dulu bila
 *   masih ada transaksi belum tersinkron (konfirmasi dua tahap di UI).
 *
 * Konten yang dikelola:
 * 1. Cache data API (IndexedDB darrell-local-cache, per-uid) — smart-fetch.
 * 2. Cache data API di Service Worker (darrell-api-runtime-v2, per-uid key).
 * 3. Cache aset aplikasi (darrell-soft-*, HTML/JS/CSS) — opsional, ikut
 *    diisi ulang otomatis oleh offline warm-up saat online.
 */

import { getUserCacheOverview, invalidateEntity, type UserCacheOverview } from './local-cache'
import { getQueueCount } from './offline-queue'
import { getLastSyncAt } from './local-cache'
import { getStorageEstimate, getPersistentStorageState, formatBytes, type StorageEstimateInfo, type PersistentStorageState } from './persistent-storage'

export { formatBytes }
export type { StorageEstimateInfo, PersistentStorageState, UserCacheOverview }

export interface CacheOverview {
  uid: string
  /** Jumlah entri cache data milik uid aktif (IndexedDB smart-fetch) */
  totalEntries: number
  /** Perkiraan ukuran cache data uid aktif */
  cacheBytes: number
  cacheSizeLabel: string
  /** Rincian per entity (invoice, customers, ...) */
  perEntity: { entity: string; count: number; bytes: number }[]
  /** Jumlah transaksi di antrean offline (TIDAK dihapus oleh hapus cache) */
  pendingSync: number
  /** Waktu sinkronisasi sukses terakhir (epoch ms; 0 = belum pernah) */
  lastSyncAt: number
  /** Status storage browser */
  persisted: PersistentStorageState
  /** Pemakaian penyimpanan perangkat (semua origin) */
  estimate: StorageEstimateInfo
  /** Cache aset aplikasi di Service Worker ada? */
  appCacheKeys: string[]
}

/** Kumpulkan ringkasan lengkap untuk menu Manajemen Cache (read-only). */
export async function getCacheOverview(uid: string): Promise<CacheOverview> {
  const [overview, pendingSync, persisted, estimate] = await Promise.all([
    getUserCacheOverview(uid),
    getQueueCount(),
    getPersistentStorageState(),
    getStorageEstimate(),
  ])
  let appCacheKeys: string[] = []
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys()
      appCacheKeys = keys.filter(k => k.startsWith('darrell-soft-'))
    }
  } catch { /* ignore */ }
  return {
    uid,
    totalEntries: overview.totalEntries,
    cacheBytes: overview.totalBytes,
    cacheSizeLabel: formatBytes(overview.totalBytes),
    perEntity: overview.perEntity,
    pendingSync,
    lastSyncAt: uid ? getLastSyncAt(uid) : 0,
    persisted,
    estimate,
    appCacheKeys,
  }
}

export interface ClearCacheResult {
  deletedEntries: number
  appCachesDeleted: number
  apiCacheDeleted: boolean
}

/**
 * Hapus cache MILIK uid aktif (panggil SETELAH konfirmasi dua tahap UI).
 * - IndexedDB per-uid (smart-fetch) → dihapus.
 * - Cache API SW milik uid (__uid=uid) → dihapus.
 * - Cache aset aplikasi (darrell-soft-*) → ikut dihapus bila includeAssets.
 * - Antrean offline (belum tersinkron) → TIDAK disentuh, SELALU.
 */
export async function clearAccountCache(uid: string, includeAssets = false): Promise<ClearCacheResult> {
  const result: ClearCacheResult = {
    deletedEntries: 0,
    appCachesDeleted: 0,
    apiCacheDeleted: false,
  }
  if (!uid) return result

  // 1) Cache data IndexedDB milik uid ini saja
  result.deletedEntries = await invalidateEntity(uid, '*')

  // 2) Cache data API di Service Worker milik uid ini saja
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      reg?.active?.postMessage({ type: 'CLEAR_API_CACHE', uid: String(uid) })
      result.apiCacheDeleted = true
    }
  } catch { /* SW tidak aktif — IndexedDB tetap terhapus */ }

  // 3) Cache aset aplikasi (opsional — diisi ulang otomatis saat online)
  if (includeAssets) {
    try {
      if (typeof caches !== 'undefined') {
        const keys = await caches.keys()
        const targets = keys.filter(k => k.startsWith('darrell-soft-'))
        await Promise.all(targets.map(k => caches.delete(k)))
        result.appCachesDeleted = targets.length
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration()
        reg?.active?.postMessage({ type: 'DELETE_APP_CACHES' })
      }
    } catch { /* ignore */ }
  }
  return result
}

/** Sinkronkan sekarang (tombol manual): FIFO replay antrian + segarkan data. */
export async function syncNow(): Promise<{ synced: number; failed: number; remaining: number }> {
  const { replayQueue } = await import('./offline-queue')
  const result = await replayQueue(true)
  // Segarkan data halaman yang terbuka + isi ulang cache master inti.
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('data-change', { detail: { entity: '*', source: 'manual-sync' } }))
    }
  } catch { /* ignore */ }
  try {
    const { runDataWarmupNow } = await import('./data-warmup')
    void runDataWarmupNow()
  } catch { /* ignore */ }
  return result
}
