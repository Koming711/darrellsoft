// /src/lib/permissions.ts
// Central permission system for role-based access control
// Default definitions are in permission-defaults.ts (single source of truth)

import {
  buildDefaultPermissions,
  buildDefaultSubPermissions,
  getDefaultPermissionsForRole,
  getAllDefaultPermissions,
  ALL_FEATURE_IDS,
  ALWAYS_ALLOWED_FEATURE_IDS,
} from './permission-defaults'

// Re-export for convenience
export { ALL_FEATURE_IDS, getDefaultPermissionsForRole, getAllDefaultPermissions }

// ===== GET PERMISSIONS FROM LOCALSTORAGE =====
interface StoredPermissionData {
  [roleId: string]: {
    features: Record<string, boolean>
    subPermissions: Record<string, Record<string, boolean>>
  }
}

function getStoredPermissionData(): StoredPermissionData | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = localStorage.getItem('permissions')
    if (stored) return JSON.parse(stored)
  } catch {}
  return null
}

function setStoredPermissionData(data: StoredPermissionData) {
  if (typeof window === 'undefined') return
  localStorage.setItem('permissions', JSON.stringify(data))
}

// ===== PUBLIC API =====

/** Get all features a role can access — always merges stored with defaults so new features appear */
export function getFeaturePermissions(roleId: string): Record<string, boolean> {
  const defaults = buildDefaultPermissions(roleId)
  const stored = getStoredPermissionData()
  if (stored && stored[roleId]) {
    // Merge: stored overrides defaults, but new features from defaults are kept
    return { ...defaults, ...stored[roleId].features }
  }
  return defaults
}

/** Get sub-permissions for a role and feature — always merges with defaults */
export function getSubPermissions(roleId: string, featureId: string): Record<string, boolean> {
  const defaults = buildDefaultSubPermissions(roleId)
  const defaultSubs = defaults[featureId] || {}
  const stored = getStoredPermissionData()
  if (stored && stored[roleId]) {
    const subs = stored[roleId].subPermissions[featureId]
    if (subs) return { ...defaultSubs, ...subs }
  }
  return defaultSubs
}

/** Check if a role has page-level access to a feature */
export function hasFeatureAccess(roleId: string, featureId: string): boolean {
  // RBAC GRUP PERUSAHAAN: anggota grup (admin/staf) hanya dapat mengakses
  // menu yang diizinkan Owner (izin disimpan di localStorage 'grup_info'),
  // KECUALI halaman akun 'grup-saya' & 'pilih-paket' yang selalu tersedia.
  // 'panel-admin' tidak pernah untuk anggota. 'pengaturan-notifikasi' juga
  // tidak pernah — DIHAPUS dari kotak Hak Akses Menu (RBAC) halaman Grup
  // (PERMINTAAN USER); nilai izin lama pun diblokir di sini.
  const grup = getGrupInfo()
  if (grup && grup.peran !== 'owner') {
    if (featureId === 'grup-saya' || featureId === 'pilih-paket') return true
    if (featureId === 'panel-admin') return false
    // PERMINTAAN USER: "Pengaturan Notifikasi" DIHAPUS dari kotak Hak Akses
    // Menu (RBAC) halaman Grup — anggota grup tidak pernah mendapat menu ini,
    // termasuk bila data izin lama masih menyimpan 'pengaturan-notifikasi'.
    if (featureId === 'pengaturan-notifikasi') return false
    return grup.izin.includes(featureId)
  }

  // Owner grup & akun non-grup: mengikuti MATRIKS HAK AKSES per role.
  // Catatan: 'harga-customer', 'daftar-kategori', 'langganan-saya', 'grup-saya',
  // 'pilih-paket' & 'pengaturan-notifikasi' kini punya baris sendiri di matriks
  // (default semua role = diizinkan, jadi perilaku lama tidak berubah).
  return getFeaturePermissions(roleId)[featureId] || false
}

/** Check if a role has a specific sub-permission (CRUD operation) */
export function hasSubPermission(roleId: string, featureId: string, subId: string): boolean {
  // ===== RBAC GRUP PERUSAHAAN — HAK AKSES CRUD LENGKAP =====
  // Anggota grup (peran admin/staf/kasir) mengikuti centang Owner di kotak
  // "Hak Akses Menu (RBAC)" halaman Grup:
  // - `-lihat` → menu tercentang (izin `featureId` ada)
  // - `-tambah`/`-edit`(=`-ubah`)/`-hapus` → centang aksi CRUD Owner
  //   (izin `featureId:tambah` dst). Data LAMA (izin tanpa satu pun entri
  //   aksi) dianggap CRUD penuh agar perilaku sebelumnya tidak berubah.
  const grup = getGrupInfo()
  if (grup && grup.peran !== 'owner') {
    if (subId.endsWith('-lihat')) return grup.izin.includes(featureId)
    if (subId.endsWith('-tambah')) return grupAksiIzin(featureId, 'tambah')
    if (subId.endsWith('-edit') || subId.endsWith('-ubah')) return grupAksiIzin(featureId, 'ubah')
    if (subId.endsWith('-hapus')) return grupAksiIzin(featureId, 'hapus')
  }
  return getSubPermissions(roleId, featureId)[subId] || false
}

export type GrupAksiIzin = 'tambah' | 'ubah' | 'hapus'

/**
 * Apakah anggota grup boleh melakukan AKSI CRUD pada menu tertentu —
 * mengikuti centang Tambah/Ubah/Hapus per menu yang diatur Owner di kotak
 * Hak Akses Menu (RBAC) halaman Grup. Owner grup, admin sistem, dan akun
 * non-grup selalu boleh (perilaku lama). Data izin LAMA (tersimpan sebelum
 * fitur CRUD ada — tidak memuat satu pun entri `menu:tambah`/`menu:ubah`/
 * `menu:hapus`) dianggap CRUD penuh supaya anggota lama tidak tiba-tiba
 * kehilangan kemampuan; begitu Owner menyimpan ulang hak akses, nilai
 * eksplisit per aksi berlaku.
 */
export function grupAksiIzin(featureId: string, aksi: GrupAksiIzin): boolean {
  const grup = getGrupInfo()
  if (!grup || grup.peran === 'owner') return true
  if (!grup.izin.includes(featureId)) return false
  const adaEntriAksi = grup.izin.some(
    (x) => x.endsWith(':tambah') || x.endsWith(':ubah') || x.endsWith(':hapus'),
  )
  if (!adaEntriAksi) return true // data lama — CRUD penuh dalam menu terizinkan
  return grup.izin.includes(`${featureId}:${aksi}`)
}

/** Save all permissions (called from hak-akses page) */
export function saveAllPermissions(data: StoredPermissionData) {
  setStoredPermissionData(data)
  // Dispatch event so DashboardLayout can re-render sidebar immediately
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('permissions-updated'))
  }
}

/** Save permissions for a specific role */
export function saveRolePermissions(
  roleId: string,
  features: Record<string, boolean>,
  subPermissions: Record<string, Record<string, boolean>>
) {
  const stored = getStoredPermissionData() || {}
  stored[roleId] = { features, subPermissions }
  setStoredPermissionData(stored)
  // Dispatch event so DashboardLayout can re-render sidebar immediately
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('permissions-updated'))
  }
}

// ===== GRUP PERUSAHAAN (RBAC anggota grup) =====

export interface GrupInfoKlien {
  grupId: string
  peran: string // owner | admin | staf
  status: string
  izin: string[]
}

export function getGrupInfo(): GrupInfoKlien | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem('grup_info')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.grupId === 'string' && Array.isArray(parsed.izin)) return parsed as GrupInfoKlien
  } catch {}
  return null
}

export function setGrupInfo(info: GrupInfoKlien | null): void {
  if (typeof window === 'undefined') return
  try {
    if (info) localStorage.setItem('grup_info', JSON.stringify(info))
    else localStorage.removeItem('grup_info')
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('permissions-updated'))
  }
}

/**
 * Apakah user boleh MELIHAT PROFIT (laba) — kontrol izin grup 'profit'.
 * - Anggota grup (peran admin/staf) → sesuai centangan "Profit (Laba Invoice)"
 *   yang diatur Owner di halaman Tambah/Edit Anggota.
 * - Bukan anggota grup, Owner grup, atau admin sistem → selalu boleh (perilaku lama).
 * Memengaruhi: kolom & kotak Total Profit di riwayat invoice, baris Profit di
 * kotak Informasi Tambahan editor invoice, dan kotak Laba Kotor di beranda.
 */
export function hasProfitAccess(): boolean {
  const grup = getGrupInfo()
  if (grup && grup.peran !== 'owner') return grup.izin.includes('profit')
  return true
}

/**
 * Apakah user boleh MENGUBAH HARGA SECARA MANUAL di invoice (fitur Harga
 * Customer). Owner & akun non-grup selalu boleh; anggota grup (admin/staf)
 * harus punya izin 'harga-customer' atau 'master-barang' dari Owner
 * (staf penjualan tanpa izin hanya melihat harga otomatis).
 */
export function hasManualPriceAccess(): boolean {
  const grup = getGrupInfo()
  if (grup && grup.peran !== 'owner') {
    return grup.izin.includes('harga-customer') || grup.izin.includes('master-barang')
  }
  return true
}

/** Map pathname to feature ID for permission checking */
export function getFeatureIdForPath(pathname: string): string | null {
  if (pathname === '/dashboard') return 'dashboard'
  if (pathname === '/pembukaan') return 'pembukaan'
  if (pathname === '/potong-kertas') return 'potong-kertas'
  if (pathname === '/hitung-cetakan') return 'hitung-cetakan'
  if (pathname === '/hitung-finishing') return 'hitung-finishing'
  if (pathname === '/hitung-ongkos-cetak') return 'hitung-ongkos-cetak'
  if (pathname === '/hitung-harga-kertas') return 'hitung-harga-kertas'
  if (pathname === '/master-harga-kertas') return 'master-harga-kertas'
  if (pathname === '/daftar-kategori') return 'daftar-kategori'
  if (pathname === '/master-ongkos-cetak') return 'master-ongkos-cetak'
  if (pathname === '/master-finishing') return 'master-finishing'
  if (pathname === '/master-customer') return 'master-customer'
  if (pathname === '/master-barang-customer') return 'master-barang-customer'
  if (pathname === '/harga-customer') return 'harga-customer'
  if (pathname === '/master-toko-pemasok') return 'master-toko-pemasok'
  if (pathname === '/stock-bahan') return 'stock-bahan'
  if (pathname === '/riwayat') return 'riwayat'
  if (pathname === '/invoice') return 'invoice'
  if (pathname === '/surat-jalan') return 'surat-jalan'
  if (pathname === '/purchase-order') return 'purchase-order'
  if (pathname === '/barang') return 'barang'
  if (pathname === '/riwayat-pembelian') return 'purchase-order'
  if (pathname === '/hutang-dagang') return 'hutang-dagang'
  if (pathname === '/piutang-dagang') return 'piutang-dagang'
  if (pathname === '/rekap-tagihan') return 'piutang-dagang'
  if (pathname === '/riwayat-penjualan') return 'invoice'
  if (pathname === '/riwayat-hitung-cetakan') return 'hitung-cetakan'
  if (pathname === '/riwayat-potong-kertas') return 'potong-kertas'
  if (pathname === '/laporan') return 'laporan'
  if (pathname === '/biaya' || pathname === '/biaya-operasional') return 'biaya'
  if (pathname === '/administrasi/hak-akses') return 'hak-akses'
  if (pathname === '/administrasi/pengaturan/notifikasi') return 'pengaturan-notifikasi'
  if (pathname === '/administrasi/pengaturan') return 'pengaturan'
  if (pathname === '/administrasi') return 'hak-akses' // default ke fitur administrasi tersisa
  if (pathname === '/pilih-paket') return 'pilih-paket'
  if (pathname === '/langganan-saya') return 'langganan-saya'
  if (pathname === '/grup') return 'grup-saya'
  return null
}

/** Map feature ID back to a pathname */
export function getPathForFeatureId(featureId: string): string | null {
  const map: Record<string, string> = {
    'dashboard': '/dashboard',
    'pembukaan': '/pembukaan',
    'potong-kertas': '/potong-kertas',
    'hitung-cetakan': '/hitung-cetakan',
    'hitung-finishing': '/hitung-finishing',
    'hitung-ongkos-cetak': '/hitung-ongkos-cetak',
    'hitung-harga-kertas': '/hitung-harga-kertas',
    'master-harga-kertas': '/master-harga-kertas',
    'daftar-kategori': '/daftar-kategori',
    'master-ongkos-cetak': '/master-ongkos-cetak',
    'master-finishing': '/master-finishing',
    'master-customer': '/master-customer',
    'master-barang-customer': '/master-barang-customer',
    'harga-customer': '/harga-customer',
    'master-toko-pemasok': '/master-toko-pemasok',
    'stock-bahan': '/stock-bahan',
    'riwayat': '/riwayat',
    'invoice': '/invoice',
    'surat-jalan': '/surat-jalan',
    'purchase-order': '/purchase-order',
    'barang': '/barang',
    'hutang-dagang': '/hutang-dagang',
    'piutang-dagang': '/piutang-dagang',
    'laporan': '/laporan',
    'biaya': '/biaya-operasional',
    'hak-akses': '/administrasi/hak-akses',
    'pengaturan': '/administrasi/pengaturan',
    'pengaturan-notifikasi': '/administrasi/pengaturan/notifikasi',
    'pilih-paket': '/pilih-paket',
    'langganan-saya': '/langganan-saya',
    'grup-saya': '/grup',
  }
  return map[featureId] || null
}

/** Get the first accessible page path for a role (used for redirect when access denied) */
export function getFirstAccessiblePath(roleId: string): string | null {
  // Priority order for default landing pages
  const priorityFeatures = ['dashboard', 'pembukaan', 'potong-kertas', 'hitung-cetakan', 'invoice', 'riwayat']
  const features = getFeaturePermissions(roleId)

  for (const featureId of priorityFeatures) {
    if (features[featureId]) {
      const path = getPathForFeatureId(featureId)
      if (path) return path
    }
  }

  // Fall back to any accessible feature. Fitur akun-level yang dulu selalu
  // terbuka (harga-customer, kategori, langganan/grup, dll) TIDAK dijadikan
  // halaman landing — bukan halaman kerja utama.
  for (const [featureId, allowed] of Object.entries(features)) {
    if (allowed && !ALWAYS_ALLOWED_FEATURE_IDS.includes(featureId)) {
      const path = getPathForFeatureId(featureId)
      if (path) return path
    }
  }

  return null
}
