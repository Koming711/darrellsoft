// /src/lib/role-perms-cache.ts
// Cache in-memory setting 'role_permissions' (Matrix Hak Akses) yang dipakai
// heartbeat /api/auth/verify-session (tiap 10 detik per perangkat aktif).
//
// PENTING — simpan di globalThis, BUKAN module-level variable: Next.js
// mengompilasi tiap route handler sebagai bundle terpisah sehingga lib yang
// sama bisa terinstansiasi BERULANG per route; cache module-level di route
// settings tidak akan pernah terlihat oleh route verify-session (invalidasi
// jadi sia-sia). globalThis dibagi satu proses Node → invalidasi dari
// POST /api/settings (key 'role_permissions') langsung terlihat oleh
// heartbeat verify-session.
//
// Tanpa invalidasi ini, heartbeat menimpa localStorage perangkat dgn data
// STALE hingga TTL habis → menu yang baru di-uncheck di Matrix Hak Akses
// "muncul lagi" sesaat (≤60 detik) padahal permintaan user: menu yang tidak
// dicentang TIDAK BOLEH muncul.

const ROLE_PERMS_TTL_MS = 60_000
const GLOBAL_KEY = '__dsRolePermsCache'

interface RolePermsCacheEntry {
  value: string
  at: number
}

function readStore(): RolePermsCacheEntry | null {
  const g = globalThis as unknown as Record<string, unknown>
  return (g[GLOBAL_KEY] as RolePermsCacheEntry | undefined) ?? null
}

function writeStore(entry: RolePermsCacheEntry | null): void {
  const g = globalThis as unknown as Record<string, unknown>
  if (entry === null) delete g[GLOBAL_KEY]
  else g[GLOBAL_KEY] = entry
}

/** Nilai cache 'role_permissions' bila masih segar (≤ TTL), selain itu null */
export function getRolePermsCache(): string | null {
  const entry = readStore()
  if (entry && Date.now() - entry.at < ROLE_PERMS_TTL_MS) return entry.value
  return null
}

/** Simpan nilai 'role_permissions' ke cache (dipanggil setelah baca DB) */
export function setRolePermsCache(value: string): void {
  writeStore({ value, at: Date.now() })
}

/** Buang cache — dipanggil saat 'role_permissions' ditulis ulang */
export function invalidateRolePermsCache(): void {
  writeStore(null)
}
