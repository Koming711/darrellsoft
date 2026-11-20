import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'
import { sanitizeError } from '@/lib/api-error'
import { hashPassword } from '@/lib/password'

/**
 * LAPORAN AKUN Panel Admin (Task 86) — ubah & hapus baris pendaftaran akun.
 * PUT    /api/panel-admin/laporan-akun/[id]  → ubah data akun (partial)
 * DELETE /api/panel-admin/laporan-akun/[id]  → hapus baris pendaftaran
 * Catatan aman: hanya CalonPembeli yang tersentuh. Akun Pengguna sistem yang
 * sudah terhubung (userId) TIDAK ikut dihapus/diubah.
 */

export const dynamic = 'force-dynamic'

const ROLES = ['demo', 'owner', 'user', 'pembeli']
const STATUSES = ['baru', 'aktif', 'ditolak']
const USERNAME_RE = /^[a-zA-Z0-9._]{3,30}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseExpired(raw: unknown): { value: Date | null; error?: string } {
  if (raw === undefined || raw === null || String(raw).trim() === '') return { value: null }
  const d = new Date(String(raw))
  if (isNaN(d.getTime())) return { value: null, error: 'Masa berlaku tidak valid.' }
  return { value: d }
}

async function usernameTaken(username: string, excludeId: string) {
  const [c, p] = await Promise.all([
    db.calonPembeli.findFirst({
      where: { username, id: { not: excludeId } },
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

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = requireAdmin(request)
  if (authErr) return authErr

  try {
    const { id } = await params
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Data tidak valid.' }, { status: 400 })
    }

    const calon = await db.calonPembeli.findUnique({ where: { id } })
    if (!calon) return NextResponse.json({ error: 'Akun tidak ditemukan.' }, { status: 404 })

    const data: Record<string, unknown> = {}

    // Field teks — hanya diubah bila dikirim (partial update)
    if (body.nama !== undefined) {
      const v = String(body.nama).trim()
      if (!v) return NextResponse.json({ error: 'Nama lengkap wajib diisi.' }, { status: 400 })
      data.nama = v
    }
    if (body.nomorHP !== undefined) {
      const v = String(body.nomorHP).trim()
      if (!v) return NextResponse.json({ error: 'Nomor WhatsApp wajib diisi.' }, { status: 400 })
      data.nomorHP = v
    }
    if (body.email !== undefined) {
      const v = String(body.email).trim()
      if (v && !EMAIL_RE.test(v)) {
        return NextResponse.json({ error: 'Format email tidak valid.' }, { status: 400 })
      }
      data.email = v
    }
    if (body.alamat !== undefined) data.alamat = String(body.alamat).trim()
    if (body.catatan !== undefined) data.catatan = String(body.catatan).trim()
    if (body.role !== undefined) {
      if (!ROLES.includes(body.role)) return NextResponse.json({ error: 'Role tidak dikenal.' }, { status: 400 })
      data.role = body.role
    }
    if (body.status !== undefined) {
      if (!STATUSES.includes(body.status)) return NextResponse.json({ error: 'Status tidak dikenal.' }, { status: 400 })
      data.status = body.status
    }
    if (body.expiredDate !== undefined) {
      const exp = parseExpired(body.expiredDate)
      if (exp.error) return NextResponse.json({ error: exp.error }, { status: 400 })
      data.expiredDate = exp.value
    }
    if (body.username !== undefined) {
      const v = String(body.username).trim()
      if (v) {
        if (!USERNAME_RE.test(v)) {
          return NextResponse.json({ error: 'Username 3-30 karakter (huruf, angka, titik, underscore).' }, { status: 400 })
        }
        if (await usernameTaken(v, id)) {
          return NextResponse.json({ error: 'Username sudah digunakan akun lain.' }, { status: 409 })
        }
        data.username = v
      } else {
        data.username = null
      }
    }
    if (body.password !== undefined && String(body.password) !== '') {
      const v = String(body.password)
      if (v.length < 6) return NextResponse.json({ error: 'Password minimal 6 karakter.' }, { status: 400 })
      // password kosong = tidak diganti; diisi = ganti (bcrypt)
      data.password = hashPassword(v)
    }

    const updated = await db.calonPembeli.update({ where: { id }, data })

    return NextResponse.json({
      success: true,
      message: `Data akun ${updated.nama} diperbarui.`,
      item: itemOf(updated),
    })
  } catch (error) {
    console.error('Laporan akun PUT error:', error)
    return NextResponse.json({ error: sanitizeError(error, 'Gagal mengubah data akun.') }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = requireAdmin(request)
  if (authErr) return authErr

  try {
    const { id } = await params
    const calon = await db.calonPembeli.findUnique({ where: { id } })
    if (!calon) return NextResponse.json({ error: 'Akun tidak ditemukan.' }, { status: 404 })

    // Hapus HANYA baris pendaftaran — Pengguna sistem terkait (bila ada)
    // tidak ikut dihapus agar data akun yang sudah aktif tetap aman.
    await db.calonPembeli.delete({ where: { id } })

    return NextResponse.json({
      success: true,
      message: calon.userId
        ? `Pendaftaran ${calon.nama} dihapus dari daftar. Akun Pengguna sistem terkait tidak diubah.`
        : `Pendaftaran ${calon.nama} dihapus dari daftar.`,
    })
  } catch (error) {
    console.error('Laporan akun DELETE error:', error)
    return NextResponse.json({ error: sanitizeError(error, 'Gagal menghapus pendaftaran akun.') }, { status: 500 })
  }
}
