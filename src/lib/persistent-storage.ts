/**
 * Persistent Storage (spesifikasi J) — perlindungan penyimpanan offline.
 *
 * - requestPersistentStorage(): meminta browser menandai storage aplikasi
 *   sebagai "persisted" (tidak di-evict otomatis saat perangkat penuh).
 *   Best-effort: dipanggil sekali per sesi, hasil dicatat untuk Manajemen
 *   Cache. Chrome/Safari menilai permohonan ini (PWA terpasang + notifikasi
 *   aktif → hampir selalu disetujui; ditolak = tetap best-effort).
 * - getStorageEstimate(): navigator.storage.estimate() → kuota & pemakaian.
 * - TIDAK ADA penghapusan otomatis di sini walau storage hampir penuh —
 *   hanya info/peringatan untuk pemilik akun (kebijakan "cache permanen").
 */

export interface StorageEstimateInfo {
  supported: boolean
  usage: number
  quota: number
  usagePercent: number
}

export type PersistentStorageState = 'granted' | 'denied' | 'unsupported'

let requestedInThisSession = false

/** Minta storage permanen (persist) — sekali per sesi, tanpa ganggu UI. */
export async function requestPersistentStorage(): Promise<PersistentStorageState> {
  if (typeof navigator === 'undefined' || !('storage' in navigator) || typeof navigator.storage?.persist !== 'function') {
    return 'unsupported'
  }
  if (requestedInThisSession) return getPersistentStorageState()
  requestedInThisSession = true
  try {
    // Sudah persisted? Jangan minta lagi.
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted()
      if (already) return 'granted'
    }
    const granted = await navigator.storage.persist()
    try {
      const w = window as unknown as { __dsStoragePersisted?: boolean }
      w.__dsStoragePersisted = granted
    } catch { /* ignore */ }
    return granted ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}

/** Baca status persisted saat ini (tanpa meminta). */
export async function getPersistentStorageState(): Promise<PersistentStorageState> {
  if (typeof navigator === 'undefined' || !('storage' in navigator) || typeof navigator.storage?.persisted !== 'function') {
    return 'unsupported'
  }
  try {
    return (await navigator.storage.persisted()) ? 'granted' : 'denied'
  } catch {
    return 'unsupported'
  }
}

/**
 * Pemakaian & kuota storage perangkat (semua origin, bukan hanya cache ini).
 * Tidak tersedia → supported: false.
 */
export async function getStorageEstimate(): Promise<StorageEstimateInfo> {
  if (typeof navigator === 'undefined' || !('storage' in navigator) || typeof navigator.storage?.estimate !== 'function') {
    return { supported: false, usage: 0, quota: 0, usagePercent: 0 }
  }
  try {
    const est = await navigator.storage.estimate()
    const usage = est.usage ?? 0
    const quota = est.quota ?? 0
    const usagePercent = quota > 0 ? Math.min(100, Math.round((usage / quota) * 100)) : 0
    return { supported: true, usage, quota, usagePercent }
  } catch {
    return { supported: false, usage: 0, quota: 0, usagePercent: 0 }
  }
}

/** Format bytes → teks ringkas (id-ID). */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let val = bytes
  let i = 0
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024
    i += 1
  }
  const digits = val >= 100 ? 0 : val >= 10 ? 1 : 2
  return `${val.toFixed(digits).replace('.', ',')} ${units[i]}`
}
