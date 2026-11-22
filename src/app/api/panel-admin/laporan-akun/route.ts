import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'
import { sanitizeError } from '@/lib/api-error'
import { hashPassword } from '@/lib/password'

/**
 * LAPORAN AKUN Panel Admin (Task 86) — "di menu laporan, buat isi menu laporan
 * akun yang daftar yang simple ui/ux dan crud."
 * Daftar seluruh akun yang mendaftar (tabel CalonPembeli) + CRUD sederhana.
 * HANYA baris CalonPembeli yang tersentuh — Pengguna sistem, langganan, dan
 * data bisnis tidak disentuh supaya aman sebagai laporan.
 *
 * GET  /api/panel-admin/laporan-akun  → daftar (terbaru dulu) + rekap per kategori
 * POST /api/panel-admin/laporan-akun  → tambah akun manual (pendaftaran offline)
 * PUT    /api/panel-admin/laporan-akun/[id]  → ubah data akun
 * DELETE /api/panel-admin/laporan-akun/[id]  → hapus baris pendaftaran
 */

export const dynamic = 'force-dynamic'

const ROLES = ['demo', 'owner', 'user', 'pembeli']
const STATUSES = ['baru', 'aktif', 'ditolak']
const USERNAME_RE = /^[a-zA-Z0-9._]{3,30}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 'yyyy-MM-dd' / ISO → Date | null; string kosong berarti tanpa batas. */
function parseExpired(raw: unknown): { value: Date | null; error?: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { value: null }
  const d = new Date(String(raw))
  if (isNaN(d.getTime())) return { value: null, error: 'Masa berlaku tidak valid.' }
  return { value: d }
}

/** Username unik lintas CalonPembeli & Pengguna (sederhana, exact match). */
async function usernameTaken(username: string, excludeId?: string) {
  const [c, p] = await Promise.all([
    db.calonPembeli.findFirst({
      where: { username, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { id: true },
    }),
    db.pengguna.findFirst({ where: { username }, select: { id: true } }),
  ])
  return !!(c || p)
}

function itemOf(r: {
  id: string
  nama: string
  username: string | null
  nomorHP: string
  email: string
  alamat: string
  catatan: string
  role: string
  status: string
  expiredDate: Date | null
  userId: string | null
  password: string | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: r.id,
    nama: r.nama,
    username: r.username,
    nomorHP: r.nomorHP,
    email: r.email,
    alamat: r.alamat,
    catatan: r.catatan,
    role: r.role,
    status: r.status,
    expiredDate: r.expiredDate ? r.expiredDate.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    punyaKredensial: !!r.username,
    terhubungPengguna: !!r.userId,
  }
}

export async function GET(request: NextRequest) {
  const authErr = requireAdmin(request)
  if (authErr) return authErr

  try {
    const now = new Date()
    const [rows, cSemua, cBaru, cAktif, cExpired, cDitolak] = await Promise.all([
      db.calonPembeli.findMany({
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true, nama: true, username: true, nomorHP: true, email: true,
          alamat: true, catatan: true, role: true, status: true, expiredDate: true,
          userId: true, password: true, createdAt: true, updatedAt: true,
        },
      }),
      db.calonPembeli.count(),
      db.calonPembeli.count({ where: { status: 'baru' } }),
      db.calonPembeli.count({ where: { status: 'aktif', OR: [{ expiredDate: null }, { expiredDate: { gt: now } }] } }),
      db.calonPembeli.count({ where: { status: { not: 'ditolak' }, expiredDate: { lte: now } } }),
      db.calonPembeli.count({ where: { status: 'ditolak' } }),
    ])

    return NextResponse.json({
      items: rows.map(itemOf),
      counts: { semua: cSemua, baru: cBaru, aktif: cAktif, expired: cExpired, ditolak: cDitolak },
    })
  } catch (error) {
    console.error('Laporan akun GET error:', error)
    return NextResponse.json({ error: sanitizeError(error, 'Gagal memuat laporan akun.') }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const authErr = requireAdmin(request)
  if (authErr) return authErr

  try {
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Data tidak valid.' }, { status: 400 })
    }

    const nama = String(body.nama ?? '').trim()
    const nomorHP = String(body.nomorHP ?? '').trim()
    const email = String(body.email ?? '').trim()
    const alamat = String(body.alamat ?? '').trim()
    const catatan = String(body.catatan ?? '').trim()
    const username = String(body.username ?? '').trim()
    const password = String(body.password ?? '')
    const role = ROLES.includes(body.role) ? body.role : 'demo'
    const status = STATUSES.includes(body.status) ? body.status : 'baru'

    if (!nama) return NextResponse.json({ error: 'Nama lengkap wajib diisi.' }, { status: 400 })
    if (!nomorHP) return NextResponse.json({ error: 'Nomor WhatsApp wajib diisi.' }, { status: 400 })
    if (email && !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 })
    }
    if (username && !USERNAME_RE.test(username)) {
      return NextResponse.json({ error: 'Username 3-30 karakter (huruf, angka, titik, underscore).' }, { status: 400 })
    }
    if (username && (await usernameTaken(username))) {
      return NextResponse.json({ error: 'Username sudah digunakan akun lain.' }, { status: 409 })
    }
    if (password && password.length < 6) {
      return NextResponse.json({ error: 'Password minimal 6 karakter.' }, { status: 400 })
    }
    const exp = parseExpired(body.expiredDate)
    if (exp.error) return NextResponse.json({ error: exp.error }, { status: 400 })

    const calon = await db.calonPembeli.create({
      data: {
        nama,
        nomorHP,
        email,
        alamat,
        catatan: catatan || 'Ditambahkan manual oleh admin via Laporan Akun.',
        role,
        status,
        expiredDate: exp.value,
        username: username || null,
        // bcrypt — jangan simpan plaintext (pola sama dgn halaman Daftar Akun)
        password: password ? hashPassword(password) : null,
      },
    })

    return NextResponse.json(
      { success: true, message: `Akun ${calon.nama} ditambahkan ke daftar pendaftaran.`, item: itemOf(calon) },
      { status: 201 },
    )
  } catch (error) {
    console.error('Laporan akun POST error:', error)
    return NextResponse.json({ error: sanitizeError(error, 'Gagal menambah akun.') }, { status: 500 })
  }
}
