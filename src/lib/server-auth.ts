import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export interface ServerUser {
  id: string
  role: string
}

/** Konteks grup perusahaan milik user yang sedang login. */
export interface GroupContext {
  grupId: string
  grupNama: string
  grupStatus: string // aktif | dinonaktifkan
  peran: string // owner | admin | staf
  status: string // status keanggotaan: aktif | nonaktif
  izin: string[] // daftar featureId menu yang diizinkan (staf/admin)
  memberIds: string[] // SEMUA memberId terdaftar (owner + anggota, tanpa yang keluar) — cakupan data perusahaan
}

/**
 * Extract user identity from request cookies or headers.
 * Returns null if not authenticated.
 *
 * Priority:
 * 1. Cookies (userId, userRole) - set by login API
 * 2. Headers (x-user-id, x-user-role) - fallback for cross-origin/proxy
 */
export function getServerUser(request: NextRequest): ServerUser | null {
  try {
    // Try cookies first
    let userId = request.cookies.get('userId')?.value
    let userRole = request.cookies.get('userRole')?.value

    // Fallback: check headers (for cross-origin/proxy scenarios)
    if (!userId || !userRole) {
      userId = userId || request.headers.get('x-user-id')
      userRole = userRole || request.headers.get('x-user-role')
    }

    if (!userId || !userRole) return null

    return { id: userId, role: userRole }
  } catch {
    return null
  }
}

/**
 * Check if user has admin-level access.
 */
export function isAdmin(role: string): boolean {
  return role === 'superadmin' || role === 'admin'
}

// ============================================================
// GRUP PERUSAHAAN (multi-akun satu langganan)
//
// Semua akun dalam satu grup berbagi data perusahaan yang sama:
// data tidak diduplikasi per anggota — setiap query dilebarkan ke
// seluruh memberId anggota grup melalui getDataFilter. Akun tanpa
// grup tetap berperilaku lama (isolasi per-user penuh).
// ============================================================

/** Cache in-process keanggotaan grup — menghindari query berulang per request. */
const grupCache = new Map<string, { ctx: GroupContext | null; ts: number }>()
const GRUP_CACHE_TTL = 3000 // 3 detik

/** Kosongkan cache keanggotaan (panggil setelah mutasi anggota/grup). */
export function invalidateGroupCache(userId?: string): void {
  if (userId) grupCache.delete(userId)
  else grupCache.clear()
}

/**
 * Ambil konteks grup user (owner atau anggota), atau null bila bukan
 * bagian dari grup mana pun. Hasil di-cache singkat (3s) per user.
 */
export async function getGroupContext(userId: string): Promise<GroupContext | null> {
  if (!userId) return null
  const cached = grupCache.get(userId)
  if (cached && Date.now() - cached.ts < GRUP_CACHE_TTL) return cached.ctx

  let ctx: GroupContext | null = null
  try {
    const anggota = await db.grupAnggota.findFirst({
      where: { memberId: userId, status: { not: 'keluar' } },
      include: { grup: { select: { id: true, nama: true, status: true } } },
    })
    if (anggota) {
      // memberIds = SEMUA yang pernah terdaftar (termasuk yang dinonaktifkan
      // atau dikeluarkan) — data yang pernah dibuat anggota tetap menjadi
      // data perusahaan dan tidak ikut hilang saat keanggotaan berakhir.
      // Kuota dihitung terpisah (hanya status selain "keluar").
      const memberRows = await db.grupAnggota.findMany({
        where: { grupId: anggota.grupId },
        select: { memberId: true },
      })
      let izin: string[] = []
      try {
        const parsed = JSON.parse(anggota.izin || '[]')
        if (Array.isArray(parsed)) izin = parsed.filter((x) => typeof x === 'string')
      } catch {}
      ctx = {
        grupId: anggota.grup.id,
        grupNama: anggota.grup.nama,
        grupStatus: anggota.grup.status,
        peran: anggota.peran,
        status: anggota.status,
        izin,
        memberIds: memberRows.map((m) => m.memberId),
      }
    }
  } catch (e) {
    console.error('getGroupContext error:', e)
  }

  grupCache.set(userId, { ctx, ts: Date.now() })
  return ctx
}

/**
 * Build a Prisma `where` filter for data scoping.
 * - Tanpa grup  : { userId: user.id } (isolasi per-user, perilaku lama)
 * - Dalam grup  : { userId: { in: memberIds } } — semua akun grup berbagi
 *                 data perusahaan yang sama (Owner melihat invoice anggota,
 *                 anggota melihat data yang dibuat Owner, dst).
 * Data grup lain TETAP terisolasi karena memberIds hanya anggota grup sendiri.
 */
export async function getDataFilter(user: ServerUser | null): Promise<Record<string, unknown>> {
  if (!user) return { id: '__unauthenticated__' }

  const ctx = await getGroupContext(user.id)
  if (!ctx || ctx.memberIds.length === 0) {
    // Strict isolation: every user only sees their own data
    return { userId: user.id }
  }
  // Shared company data: cakupan = seluruh akun terdaftar dalam grup
  return { userId: { in: ctx.memberIds } }
}

/**
 * Build ownership check for single-record operations (GET/PUT/DELETE by ID).
 * Returns true if the user can access a record owned by `recordUserId`.
 * - Record milik sendiri → selalu boleh.
 * - Record milik anggota grup lain (data perusahaan sama) → boleh.
 * - Record milik grup/akun lain → ditolak.
 */
export async function canAccessRecord(user: ServerUser | null, recordUserId: string | null): Promise<boolean> {
  if (!user) return false
  if (!recordUserId) return false
  if (recordUserId === user.id) return true

  const ctx = await getGroupContext(user.id)
  if (!ctx) return false
  return ctx.memberIds.includes(recordUserId)
}

/** Daftar menu yang boleh diatur Owner kepada anggota grup (RBAC). */
export const GRUP_MENU_IZIN: { id: string; label: string }[] = [
  // Beranda
  { id: 'pembukaan', label: 'Dashboard / Beranda' },
  // Hitung (produksi)
  { id: 'potong-kertas', label: 'Potong Kertas' },
  { id: 'hitung-cetakan', label: 'Hitung Cetakan' },
  { id: 'hitung-finishing', label: 'Hitung Finishing' },
  { id: 'hitung-ongkos-cetak', label: 'Hitung Ongkos Cetak' },
  { id: 'hitung-harga-kertas', label: 'Hitung Harga Kertas' },
  // Dokumen
  { id: 'invoice', label: 'Invoice' },
  { id: 'surat-jalan', label: 'Surat Jalan' },
  { id: 'purchase-order', label: 'Purchase Order' },
  { id: 'master-customer', label: 'Master Customer' },
  { id: 'master-barang', label: 'Master Produk' },
  // Menu Barang — porting dr app upload (products-view), data satu tabel Barang
  { id: 'barang', label: 'Barang' },
  // Harga Customer — daftar harga jual khusus per customer (BarangCustomer);
  // bila tidak dicentang, anggota tidak melihat menu & tidak bisa ubah harga.
  { id: 'harga-customer', label: 'Harga Customer' },
  // Keuangan & laporan
  { id: 'biaya', label: 'Biaya Operasional (Kas / Bank)' },
  { id: 'laporan', label: 'Laporan Penjualan & Laba Rugi' },
  { id: 'hutang-dagang', label: 'Hutang Dagang' },
  { id: 'piutang-dagang', label: 'Piutang Dagang' },
  // Master cetak
  { id: 'master-harga-kertas', label: 'Master Bahan' },
  { id: 'daftar-kategori', label: 'Daftar Kategori' },
  { id: 'master-ongkos-cetak', label: 'Master Ongkos Cetak' },
  { id: 'master-finishing', label: 'Master Finishing' },
  { id: 'master-toko-pemasok', label: 'Master Toko Pemasok' },
  { id: 'stock-bahan', label: 'Stock Bahan' },
  // Lainnya
  // PERMINTAAN USER: "Pengaturan Notifikasi" DIHAPUS dari kotak Hak Akses
  // Menu (RBAC) halaman Grup — tidak lagi bisa diberikan ke anggota grup;
  // nilai izin lama dgn id ini otomatis dibuang validIzin() saat disimpan.
  { id: 'pengaturan', label: 'Pengaturan' },
  // Langganan — bila TIDAK dicentang, menu Langganan disembunyikan dari
  // anggota grup (owner & non-grup tetap selalu melihat).
  { id: 'langganan-saya', label: 'Langganan' },
  // Data sensitif — bila TIDAK dicentang, anggota tidak melihat profit
  // (kolom & kotak Total Profit di riwayat invoice, baris Profit di editor,
  // kotak Laba Kotor di beranda).
  { id: 'profit', label: 'Profit (Laba Invoice)' },
]

/** Aksi CRUD yang dapat diatur Owner per menu anggota grup (RBAC lengkap). */
export const GRUP_IZIN_AKSI = ['tambah', 'ubah', 'hapus'] as const

/** Semua id izin valid: id menu + varian aksi CRUD (`menu:tambah` dst).
 *  Format aksi memakai pemisah ':' agar tidak bentrok dengan id sub-permission
 *  matriks Hak Akses role (format 'menu-tambah'). */
export const GRUP_IZIN_VALID_IDS: string[] = [
  ...GRUP_MENU_IZIN.map((m) => m.id),
  ...GRUP_MENU_IZIN.flatMap((m) => GRUP_IZIN_AKSI.map((a) => `${m.id}:${a}`)),
]

/**
 * Guard RBAC menu utuk anggota grup (peran admin/staf) pada API data.
 * - Bukan anggota grup / Owner / admin sistem → lolos (perilaku lama).
 * - Anggota nonaktif → 403.
 * - Menu tidak diizinkan Owner → 403.
 * Usage: const err = await requireGroupMenu(request, 'invoice'); if (err) return err;
 */
export async function requireGroupMenu(
  request: NextRequest,
  menuId: string
): Promise<NextResponse | null> {
  const user = getServerUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Anda harus login terlebih dahulu' }, { status: 401 })
  }
  if (isAdmin(user.role)) return null

  const ctx = await getGroupContext(user.id)
  if (!ctx || ctx.peran === 'owner') return null

  if (ctx.status !== 'aktif') {
    return NextResponse.json(
      { error: 'Akun Anda dinonaktifkan oleh Owner grup.' },
      { status: 403 }
    )
  }
  if (!ctx.izin.includes(menuId)) {
    return NextResponse.json(
      { error: 'Akses ditolak: menu ini tidak diizinkan oleh Owner grup.' },
      { status: 403 }
    )
  }

  // ===== RBAC CRUD (permintaan owner: hak akses lengkap seperti CRUD) =====
  // Method HTTP menentukan aksi: POST = tambah, PATCH/PUT = ubah, DELETE = hapus.
  // Aksi diatur Owner lewat centang Tambah/Ubah/Hapus per menu di kotak
  // "Hak Akses Menu (RBAC)" halaman Grup (izin `menu:tambah` dst).
  // Data izin LAMA (tanpa satu pun entri aksi) → semua aksi diizinkan agar
  // perilaku sebelumnya tidak berubah; setelah Owner menyimpan ulang hak
  // akses, nilai eksplisit per aksi berlaku.
  const aksiCRUD =
    request.method === 'POST'
      ? 'tambah'
      : request.method === 'PATCH' || request.method === 'PUT'
        ? 'ubah'
        : request.method === 'DELETE'
          ? 'hapus'
          : null
  if (aksiCRUD) {
    const adaEntriAksi = ctx.izin.some(
      (x) => x.endsWith(':tambah') || x.endsWith(':ubah') || x.endsWith(':hapus')
    )
    if (adaEntriAksi && !ctx.izin.includes(`${menuId}:${aksiCRUD}`)) {
      const labelAksi = aksiCRUD === 'tambah' ? 'menambah data' : aksiCRUD === 'ubah' ? 'mengubah data' : 'menghapus data'
      return NextResponse.json(
        { error: `Akses ditolak: ${labelAksi} pada menu ini tidak diizinkan oleh Owner grup.` },
        { status: 403 }
      )
    }
  }
  return null
}

/**
 * Require authentication — returns 401 if not logged in, null otherwise.
 * Usage: const err = requireAuth(request); if (err) return err;
 */
export function requireAuth(request: NextRequest): NextResponse | null {
  const user = getServerUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Anda harus login terlebih dahulu' }, { status: 401 })
  }
  return null
}

/**
 * Require admin role — returns 401/403 if not admin, null otherwise.
 * Usage: const err = requireAdmin(request); if (err) return err;
 */
export function requireAdmin(request: NextRequest): NextResponse | null {
  const authErr = requireAuth(request)
  if (authErr) return authErr

  const user = getServerUser(request)!
  if (!isAdmin(user.role)) {
    return NextResponse.json({ error: 'Akses ditolak. Hanya admin yang dapat mengakses.' }, { status: 403 })
  }
  return null
}
