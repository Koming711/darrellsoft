// /api/panel-admin/subscriptions/customers/[id] — CRUD per pelanggan (admin).
// GET    : detail profil + langganan + tagihan + riwayat aktivitas (Read)
// PUT    : update profil / role / reset password / nama perusahaan (Update)
// DELETE : hapus akun + SELURUH data terkait (Delete).
//   PERMINTAAN USER ("apabila pengguna di delete, maka yang berhubungan dengan
//   akun tersebut ikut di delete"): sebelumnya hanya data langganan yang ikut
//   dihapus sementara dokumen bisnis user (customer/barang/invoice/riwayat
//   cetak/stok bahan dll.), salinan backup, sesi perangkat, token reset sandi,
//   keanggotaan & grup milik akun dibiarkan menjadi baris hantu. Kini SEMUA
//   baris yang bertaut userId/memberId/ownerUserId akun ikut dihapus dalam
//   satu transaksi (urutan aman FK) — audit grup historis & entri audit final
//   (userId null) dipertahankan sebagai jejak.
// Target bisa Pengguna ATAU CalonPembeli (pendaftaran mandiri) — dideteksi otomatis.
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, requireAdmin } from '@/lib/server-auth'
import { hashPassword } from '@/lib/password'
import {
  addAuditLog,
  derivedInvoiceStatus,
  derivedSubscriptionStatus,
  invalidateExpiredLockCache,
  INVOICE_STATUS,
} from '@/lib/subscription'

export const dynamic = 'force-dynamic'

const USERNAME_RE = /^[a-zA-Z0-9._]{3,30}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ALLOWED_ROLES = ['user', 'demo', 'admin']

async function resolveTarget(id: string) {
  const p = await db.pengguna.findUnique({ where: { id } })
  if (p) return { source: 'pengguna' as const, pengguna: p, calon: null }
  const c = await db.calonPembeli.findUnique({ where: { id } })
  if (c) return { source: 'calon' as const, pengguna: null, calon: c }
  return null
}

type Target = NonNullable<Awaited<ReturnType<typeof resolveTarget>>>

function profileOf(t: Target) {
  if (t.source === 'pengguna' && t.pengguna) {
    const u = t.pengguna
    return {
      id: u.id,
      source: 'pengguna',
      username: u.username,
      namaLengkap: u.namaLengkap,
      email: u.email,
      nomorHP: u.nomorHP,
      role: u.role,
      createdAt: u.createdAt,
      hasPassword: !!u.password,
    }
  }
  const c = t.calon!
  return {
    id: c.id,
    source: 'calon',
    username: c.username ?? '',
    namaLengkap: c.nama,
    email: c.email,
    nomorHP: c.nomorHP,
    role: c.role ?? 'demo',
    createdAt: c.createdAt,
    hasPassword: !!c.password,
  }
}

// ===== GET — Detail pelanggan =====
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    const { id } = await params
    const t = await resolveTarget(id)
    if (!t) return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 })

    const profile = profileOf(t)

    const [companySetting, sub, invoices, logs] = await Promise.all([
      db.userSetting.findUnique({ where: { userId_key: { userId: id, key: 'company_name' } } }),
      db.customerSubscription.findUnique({ where: { userId: id }, include: { plan: true } }),
      db.subscriptionInvoice.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 10 }),
      db.subscriptionAuditLog.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 8 }),
    ])

    return NextResponse.json({
      customer: profile,
      companyName: companySetting?.value ?? '',
      subscription: sub
        ? {
            id: sub.id,
            planName: sub.plan?.name ?? '-',
            planId: sub.planId,
            status: derivedSubscriptionStatus(sub),
            rawStatus: sub.status,
            startDate: sub.startDate,
            endDate: sub.endDate,
            suspendReason: sub.suspendReason,
          }
        : null,
      invoices: invoices.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        planName: i.planName,
        amount: i.amount,
        status: derivedInvoiceStatus(i),
        createdAt: i.createdAt,
        dueDate: i.dueDate,
      })),
      activities: logs.map((l) => ({
        id: l.id,
        action: l.action,
        notes: l.notes,
        performedBy: l.performedBy,
        createdAt: l.createdAt,
      })),
    })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Gagal memuat detail' }, { status: 500 })
  }
}

// ===== PUT — Update pelanggan =====
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    const { id } = await params
    const admin = getServerUser(request)!
    const adminRow = await db.pengguna.findUnique({ where: { id: admin.id }, select: { username: true, role: true } })
    const adminUsername = adminRow?.username || admin.id
    const adminIsSuper = adminRow?.role === 'superadmin'

    const t = await resolveTarget(id)
    if (!t) return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 })
    const profile = profileOf(t)

    const body = await request.json().catch(() => ({}))
    const namaLengkap = body?.namaLengkap !== undefined ? String(body.namaLengkap).trim() : undefined
    const email = body?.email !== undefined ? String(body.email).trim() : undefined
    const nomorHP = body?.nomorHP !== undefined ? String(body.nomorHP).trim() : undefined
    const role = body?.role !== undefined ? String(body.role).trim() : undefined
    const password = body?.password !== undefined ? String(body.password) : undefined
    const username = body?.username !== undefined ? String(body.username).trim() : undefined
    const companyName = body?.companyName !== undefined ? String(body.companyName).trim().slice(0, 120) : undefined
    // Task 101: edit Tanggal Bergabung (createdAt akun) & Tanggal Expired (validUntil/
    // expiredDate akun — batasan login di /api/auth/login). Format 'yyyy-mm-dd';
    // tanggalExpired '' = hapus batas (akun tanpa batas waktu).
    const tanggalBergabung = body?.tanggalBergabung !== undefined ? String(body.tanggalBergabung) : undefined
    const tanggalExpired = body?.tanggalExpired !== undefined ? String(body.tanggalExpired) : undefined
    // Tanggal expired final — dihitung SEKALI dan dipakai bersama untuk
    // validUntil/expiredDate (batas login akun) DAN endDate CustomerSubscription
    // (data langganan yang tampil di akun — lihat sinkronisasi di bawah).
    // '' = tanpa batas (null); selain itu = akhir hari WIB (23:59:59.999+07:00).
    const expiredFinal =
      tanggalExpired !== undefined && tanggalExpired !== ''
        ? new Date(`${tanggalExpired}T23:59:59.999+07:00`)
        : null
    // True hanya bila tanggal expired BENAR-BENAR berubah — gate sinkronisasi langganan.
    let expiredChanged = false
    // True bila endDate langganan disinkronkan PADAHAL tanggal expired akun tak
    // berubah (nilai sama) — perbaikan data lama: akun yg diedit sebelum sinkron
    // Task 153 aktif punya endDate langganan yg masih tanggal lama, sementara
    // expiredDate akun sudah baru. Simpan ulang form dgn tanggal yg sama kini
    // tetap menyinkronkan endDate (Task 154).
    let subEndSynced = false

    // ===== Guard role =====
    if (role !== undefined) {
      if (!ALLOWED_ROLES.includes(role)) {
        return NextResponse.json({ error: "Role harus 'user', 'demo', atau 'admin'" }, { status: 400 })
      }
      if (role !== profile.role) {
        if (id === admin.id) {
          return NextResponse.json({ error: 'Tidak bisa mengubah role akun sendiri' }, { status: 400 })
        }
        if (profile.role === 'superadmin') {
          return NextResponse.json({ error: 'Role akun superadmin tidak dapat diubah' }, { status: 403 })
        }
      }
    }

    // ===== Validasi field opsional =====
    if (namaLengkap !== undefined && !namaLengkap) {
      return NextResponse.json({ error: 'Nama lengkap tidak boleh kosong' }, { status: 400 })
    }
    if (email !== undefined && !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Format email tidak valid' }, { status: 400 })
    }
    if (nomorHP !== undefined && !nomorHP) {
      return NextResponse.json({ error: 'Nomor HP tidak boleh kosong' }, { status: 400 })
    }
    if (password !== undefined && password !== '' && password.length < 6) {
      return NextResponse.json({ error: 'Password baru minimal 6 karakter' }, { status: 400 })
    }
    // ===== Validasi tanggal (Task 101) =====
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
    if (
      tanggalBergabung !== undefined &&
      (!DATE_RE.test(tanggalBergabung) || isNaN(new Date(`${tanggalBergabung}T00:00:00.000+07:00`).getTime()))
    ) {
      return NextResponse.json({ error: 'Format tanggal bergabung tidak valid (harus yyyy-mm-dd)' }, { status: 400 })
    }
    if (
      tanggalExpired !== undefined &&
      tanggalExpired !== '' &&
      (!DATE_RE.test(tanggalExpired) || isNaN(new Date(`${tanggalExpired}T23:59:59.999+07:00`).getTime()))
    ) {
      return NextResponse.json({ error: 'Format tanggal expired tidak valid (harus yyyy-mm-dd)' }, { status: 400 })
    }
    if (username !== undefined && username !== profile.username) {
      if (!USERNAME_RE.test(username)) {
        return NextResponse.json(
          { error: 'Username 3-30 karakter, hanya huruf/angka/titik/underscore' },
          { status: 400 }
        )
      }
      const [pengUsernames, calonUsernames] = await Promise.all([
        db.pengguna.findMany({ select: { id: true, username: true } }),
        db.calonPembeli.findMany({ where: { username: { not: null } }, select: { id: true, username: true } }),
      ])
      const lowerName = username.toLowerCase()
      const isDup =
        pengUsernames.some((u) => u.id !== id && u.username.toLowerCase() === lowerName) ||
        calonUsernames.some((c) => c.id !== id && (c.username ?? '').toLowerCase() === lowerName)
      if (isDup) {
        return NextResponse.json({ error: `Username "${username}" sudah dipakai akun lain` }, { status: 409 })
      }
    }

    const changed: string[] = []

    if (t.source === 'pengguna' && t.pengguna) {
      const data: Record<string, string | Date | null> = {}
      if (namaLengkap !== undefined && namaLengkap !== t.pengguna.namaLengkap) {
        data.namaLengkap = namaLengkap
        changed.push('nama')
      }
      if (email !== undefined && email !== t.pengguna.email) {
        data.email = email
        changed.push('email')
      }
      if (nomorHP !== undefined && nomorHP !== t.pengguna.nomorHP) {
        data.nomorHP = nomorHP
        changed.push('no. HP')
      }
      if (username !== undefined && username !== t.pengguna.username) {
        data.username = username
        changed.push('username')
      }
      if (role !== undefined && role !== t.pengguna.role) {
        data.role = role
        changed.push(`role (${t.pengguna.role} → ${role})`)
      }
      if (password !== undefined && password !== '') {
        data.password = hashPassword(password) // bcrypt
        changed.push('password (reset)')
      }
      // Task 101: tanggal bergabung & expired (Pengguna.createdAt / Pengguna.validUntil).
      // Bergabung = awal hari WIB dgn tanggal terpilih; expired = akhir hari WIB dgn
      // tanggal terpilih (akun berlaku penuh s/d hari itu, sesuai makna "berlaku s/d").
      if (tanggalBergabung !== undefined) {
        const nd = new Date(`${tanggalBergabung}T00:00:00.000+07:00`)
        if (nd.getTime() !== new Date(t.pengguna.createdAt).getTime()) {
          data.createdAt = nd
          changed.push('tanggal bergabung')
        }
      }
      if (tanggalExpired !== undefined) {
        const curMs = t.pengguna.validUntil ? new Date(t.pengguna.validUntil).getTime() : null
        const nextMs = expiredFinal ? expiredFinal.getTime() : null
        if (curMs !== nextMs) {
          data.validUntil = expiredFinal
          changed.push(tanggalExpired === '' ? 'tanggal expired (dihapus — tanpa batas)' : 'tanggal expired')
          expiredChanged = true
        }
      }
      if (Object.keys(data).length > 0) {
        await db.pengguna.update({ where: { id }, data })
      }
    } else if (t.calon) {
      const data: Record<string, string | Date | null> = {}
      if (namaLengkap !== undefined && namaLengkap !== t.calon.nama) {
        data.nama = namaLengkap
        changed.push('nama')
      }
      if (email !== undefined && email !== t.calon.email) {
        data.email = email
        changed.push('email')
      }
      if (nomorHP !== undefined && nomorHP !== t.calon.nomorHP) {
        data.nomorHP = nomorHP
        changed.push('no. HP')
      }
      if (username !== undefined && username !== (t.calon.username ?? '')) {
        data.username = username
        changed.push('username')
      }
      if (role !== undefined && role !== (t.calon.role ?? 'demo')) {
        data.role = role
        changed.push(`role (${t.calon.role ?? 'demo'} → ${role})`)
      }
      if (password !== undefined && password !== '') {
        data.password = hashPassword(password) // bcrypt
        changed.push('password (reset)')
      }
      // Task 101: tanggal bergabung & expired (CalonPembeli.createdAt / .expiredDate)
      if (tanggalBergabung !== undefined) {
        const nd = new Date(`${tanggalBergabung}T00:00:00.000+07:00`)
        if (nd.getTime() !== new Date(t.calon.createdAt).getTime()) {
          data.createdAt = nd
          changed.push('tanggal bergabung')
        }
      }
      if (tanggalExpired !== undefined) {
        const curMs = t.calon.expiredDate ? new Date(t.calon.expiredDate).getTime() : null
        const nextMs = expiredFinal ? expiredFinal.getTime() : null
        if (curMs !== nextMs) {
          data.expiredDate = expiredFinal
          changed.push(tanggalExpired === '' ? 'tanggal expired (dihapus — tanpa batas)' : 'tanggal expired')
          expiredChanged = true
        }
      }
      if (Object.keys(data).length > 0) {
        await db.calonPembeli.update({ where: { id }, data })
      }
    }

    // companyName — UserSetting upsert (berlaku utk kedua sumber)
    if (companyName !== undefined) {
      const existing = await db.userSetting.findUnique({
        where: { userId_key: { userId: id, key: 'company_name' } },
      })
      if (existing && existing.value !== companyName) {
        await db.userSetting.update({ where: { id: existing.id }, data: { value: companyName } })
        changed.push('nama perusahaan')
      } else if (!existing && companyName) {
        await db.userSetting.create({ data: { userId: id, key: 'company_name', value: companyName } })
        changed.push('nama perusahaan')
      }
    }

    // ===== SINKRON LANGGANAN AKUN (permintaan owner) =====
    // "apabila ada akun yang tanggal expired dirubah (data dirubah), maka di
    // akun tersebut data ikut berubah" — halaman "Langganan Saya" milik akun
    // menampilkan Tanggal Berakhir, status (Aktif/Akan Berakhir/Kedaluwarsa),
    // sisa hari & banner Beranda dari CustomerSubscription.endDate (sumber
    // benar — Task 109), BUKAN dari validUntil akun. Selama ini edit di
    // Kelola Pengguna hanya mengubah validUntil/expiredDate sehingga data di
    // akun tidak ikut berubah. Kini endDate langganan ikut diset ke tanggal
    // yang sama (semua alur lain — aktivasi/perpanjangan/unsuspend — memang
    // selalu menulis keduanya berpasangan). '' → endDate null = tanpa batas.
    // Baris langganan yang belum ada dibuat bila admin menetapkan tanggal.
    // PERMINTAAN OWNER (Task 154): sinkron dijalankan SETIAP form mengirim
    // tanggalExpired (bukan hanya saat nilainya berubah) — akun yg diedit
    // sebelum fix Task 153 tayang punya endDate langganan masih tanggal lama
    // (contoh: akun tomi — expiredDate akun 19 Des tapi endDate langganan
    // masih 25 Des sehingga Beranda/Langganan Saya tampil beda dgn Kelola
    // Pengguna). Simpan ulang dgn tanggal yg sama kini ikut memperbaiki.
    if (tanggalExpired !== undefined) {
      const sub = await db.customerSubscription.findUnique({
        where: { userId: id },
        select: { id: true, endDate: true },
      })
      const curEndMs = sub?.endDate ? new Date(sub.endDate).getTime() : null
      const nextEndMs = expiredFinal ? expiredFinal.getTime() : null
      if (sub && curEndMs !== nextEndMs) {
        await db.customerSubscription.update({ where: { id: sub.id }, data: { endDate: expiredFinal } })
        if (!expiredChanged) subEndSynced = true
      } else if (!sub && expiredFinal) {
        await db.customerSubscription.create({ data: { userId: id, endDate: expiredFinal } })
        if (!expiredChanged) subEndSynced = true
      }
    }

    if (changed.length > 0 || subEndSynced) {
      if (subEndSynced) changed.push('tanggal expired (sinkron endDate langganan)')
      await addAuditLog({
        userId: id,
        action: 'customer_updated',
        performedBy: adminUsername,
        notes: `Admin ubah data @${profile.username}: ${changed.join(', ')}`,
      })
    }

    // Task 155/156: tanggal expired/berakhir berubah → buka gerbang terkunci
    // expired SEGERA (tanpa menunggu cache 10 detik di getExpiredLockState)
    if (changed.length > 0 || subEndSynced) {
      invalidateExpiredLockCache(id)
    }

    return NextResponse.json({ ok: true, changed })
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Gagal memperbarui pelanggan'
    if (msg.includes('Unique constraint')) {
      return NextResponse.json({ error: 'Username sudah dipakai akun lain' }, { status: 409 })
    }
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// ===== DELETE — Hapus pelanggan =====
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const err = requireAdmin(request)
  if (err) return err
  try {
    const { id } = await params
    const admin = getServerUser(request)!
    const adminRow = await db.pengguna.findUnique({ where: { id: admin.id }, select: { username: true } })
    const adminUsername = adminRow?.username || admin.id

    const t = await resolveTarget(id)
    if (!t) return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 })
    const profile = profileOf(t)

    if (id === admin.id) {
      return NextResponse.json({ error: 'Tidak bisa menghapus akun sendiri' }, { status: 400 })
    }
    if (profile.role === 'superadmin') {
      return NextResponse.json({ error: 'Akun superadmin tidak dapat dihapus' }, { status: 403 })
    }

    const usernameSnapshot = profile.username || profile.namaLengkap

    const deleted = await db.$transaction(async (tx) => {
      const summary: Record<string, number> = {}

      // ===== 1) Dokumen bisnis milik akun (daftar tabel = pola transferMemberData
      // di src/lib/group.ts). Urutan aman FK: anak dulu (BarangCustomer →
      // Barang/Customer cascade, BahanMutasi → Bahan cascade, StockMaterial →
      // StockSupplier set-null), baru induknya.
      // FIX (keluhan owner): tabel 'payment' DIKELUARKAN dari daftar hapus —
      // rekam jejak pembayaran paket (Midtrans) adalah RIWAYAT KEUANGAN sisi
      // admin (Riwayat Penjualan, Laporan, Stats). Menghapus akun TIDAK boleh
      // mengubah omset/riwayat penjualan yang sudah tercatat.
      const businessTables = [
        // anak ber-FK dulu
        'barangCustomer', 'stockMaterial', 'bahanMutasi', 'bahanMasuk', 'bahanKeluar', 'bahanPenyesuaian',
        // induk & tabel lepas
        'barang', 'bahan', 'stockSupplier', 'stockKategori', 'kategori', 'customer', 'paper',
        'printingCost', 'finishing', 'tokoPemasok', 'invoice', 'suratJalan',
        'purchaseOrder', 'documentHistory', 'riwayatCetakan', 'riwayatFinishing',
        'riwayatOngkosCetak', 'riwayatHargaKertas', 'riwayatPotongKertas',
        'gabunganHitungCetakan', 'biaya',
      ] as const
      let businessRows = 0
      for (const table of businessTables) {
        const res = await (tx as unknown as Record<string, { deleteMany: (a: unknown) => Promise<{ count: number }> }>)[
          table
        ].deleteMany({ where: { userId: id } })
        businessRows += res.count
      }
      summary.businessRows = businessRows

      // ===== 2) Data langganan
      // FIX (keluhan owner, arah 1): menghapus akun di Kelola Pengguna TIDAK
      // BOLEH menghapus entri di Verifikasi Pembayaran. Sebelumnya baris
      // SubscriptionPayment + SubscriptionInvoice ikut HARD DELETE → bukti
      // bayar "Menunggu/Disetujui/Ditolak" hilang begitu akun dihapus.
      // Kini KEDUANYA DIPERTAHANKAN (riwayat keuangan & verifikasi tetap
      // terbaca di Verifikasi Pembayaran / Riwayat Transaksi / Laporan —
      // info pelanggan menampilkan nama pengirim / "akun dihapus").
      // HANYA state langganan aktif yang dibersihkan (CustomerSubscription) —
      // invoice.subscriptionId otomatis set-null (relasi optional), baris
      // invoice & payment tetap utuh.
      summary.subscriptions = (await tx.customerSubscription.deleteMany({ where: { userId: id } })).count
      // Log aktivitas per-pelanggan ikut dihapus — setelah akun tiada, entri ini
      // tak pernah tampil lagi (hanya dikonsumsi GET detail pelanggan). Entri
      // audit final (userId null) tetap ditulis di akhir transaksi sebagai jejak.
      summary.auditLogs = (await tx.subscriptionAuditLog.deleteMany({ where: { userId: id } })).count

      // ===== 3) Data sistem milik akun
      summary.notificationDeliveries = (await tx.notificationDelivery.deleteMany({ where: { userId: id } })).count
      summary.notifications = (await tx.notification.deleteMany({ where: { userId: id } })).count
      summary.userSettings = (await tx.userSetting.deleteMany({ where: { userId: id } })).count
      summary.pushDevices = (await tx.pushDevice.deleteMany({ where: { userId: id } })).count
      summary.deviceSessions = (await tx.deviceSession.deleteMany({ where: { userId: id } })).count
      summary.deviceLoginAttempts = (await tx.deviceLoginAttempt.deleteMany({ where: { userId: id } })).count
      summary.passwordResetTokens = (await tx.passwordResetToken.deleteMany({ where: { userId: id } })).count
      summary.backupFiles = (await tx.backupFile.deleteMany({ where: { userId: id } })).count

      // ===== 4) Grup: grup yang DIMILIKI akun ikut dihapus (GrupAnggota anggotanya
      // terhapus cascade; AuditLog.grupId set-null — jejak historis tetap ada;
      // Pengguna.grupId anggota set-null — akun anggota bertahan jadi mandiri).
      summary.grups = (await tx.grup.deleteMany({ where: { ownerUserId: id } })).count
      // Keanggotaan akun di grup lain (bila anggota, bukan owner)
      summary.grupAnggota = (await tx.grupAnggota.deleteMany({ where: { memberId: id } })).count

      // ===== 5) Lepas tautan lead (CalonPembeli) yang menunjuk akun Pengguna ini
      // — riwayat lead dipertahankan
      const leadsReleased = await tx.calonPembeli.updateMany({ where: { userId: id }, data: { userId: null } })
      summary.leadsReleased = leadsReleased.count

      // ===== 6) Hapus akun
      if (t.source === 'pengguna') {
        // Hapus juga Pembeli yang menaut ke akun ini — baris hantu (penggunaId
        // menunjuk Pengguna yang sudah dihapus) akan memblokir nomor WhatsApp
        // dari pendaftaran ulang selamanya.
        summary.pembeli = (await tx.pembeli.deleteMany({ where: { penggunaId: id } })).count
        await tx.pengguna.delete({ where: { id } })
      } else {
        await tx.calonPembeli.delete({ where: { id } })
      }

      // ===== 7) Catatan audit final (userId null — entri lepas yang tetap terbaca)
      await tx.subscriptionAuditLog.create({
        data: {
          userId: null,
          action: 'customer_deleted',
          performedBy: adminUsername,
          notes: `Admin hapus akun @${usernameSnapshot} beserta data terkait (bisnis ${summary.businessRows} baris, langganan ${summary.subscriptions}, grup ${summary.grups}) — RIWAYAT PEMBAYARAN & VERIFIKASI DIPERTAHANKAN`,
        },
      })

      return summary
    })

    return NextResponse.json({ ok: true, deleted })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Gagal menghapus pelanggan' }, { status: 500 })
  }
}
