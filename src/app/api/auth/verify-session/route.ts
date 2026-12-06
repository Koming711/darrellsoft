import { db } from '@/lib/db'
import { NextRequest, NextResponse } from 'next/server'
import { createHmac } from 'crypto'
import {
  buildDefaultPermissions,
  buildDefaultSubPermissions,
} from '@/lib/permission-defaults'
import { getServerUser } from '@/lib/server-auth'
import { evaluateSubscriptionAccess, accountInGracePeriod, type SubscriptionAccessInfo } from '@/lib/subscription'
import {
  validateDeviceSession,
  getSingleDeviceMessage,
} from '@/lib/device-session'
import { getRolePermsCache, setRolePermsCache } from '@/lib/role-perms-cache'
import { OFFLINE_GRACE_MS } from '@/lib/offline-entitlement'

/**
 * OFFLINE ENTITLEMENT (spesifikasi L): bukti status langganan terakhir yang
 * BERHASIL diverifikasi server — ditandatangani HMAC rahasia server sehingga
 * tidak bisa dipalsukan dari klien. Klien menyimpannya & boleh memakai
 * aplikasi offline maks 30 hari sejak verifikasi (offlineUntil dari SERVER,
 * bukan dari jam perangkat). Tanda tangan: HMAC-SHA256(uid|verifiedAt|offlineUntil).
 */
const ENTITLEMENT_SECRET =
  process.env.OFFLINE_ENTITLEMENT_SECRET || 'darrell-offline-entitlement-v1-2026'

function signOfflineEntitlement(uid: string, verifiedAt: number, offlineUntil: number): string {
  return createHmac('sha256', ENTITLEMENT_SECRET)
    .update(`${uid}|${verifiedAt}|${offlineUntil}`)
    .digest('hex')
}

function buildOfflineEntitlement(
  uid: string,
  username: string,
  access: SubscriptionAccessInfo
) {
  const verifiedAt = Date.now()
  const offlineUntil = verifiedAt + OFFLINE_GRACE_MS
  return {
    v: 1 as const,
    uid,
    username,
    verifiedAt,
    offlineUntil,
    planName: access.subscription?.planName ?? null,
    subscriptionStatus: access.subscription?.status ?? null,
    subscriptionEndDate: access.subscription?.endDate ?? null,
    sig: signOfflineEntitlement(uid, verifiedAt, offlineUntil),
  }
}

/**
 * OPTIMASI KUOTA SUPABASE (Task 34):
 * Heartbeat ini berjalan tiap 10 detik di setiap perangkat aktif — query
 * per poll ditekan tanpa mengubah semantik keamanan:
 * - pengguna & grupAnggota di-fetch SEKALI dan dipakai lintas blok
 *   (sebelumnya 2x per poll — duplikat murni).
 * - setting 'role_permissions' (jarang berubah) di-cache in-memory 60 detik
 *   per instance → perubahan hak akses admin tetap menyebar ≤60 detik.
 *   Cache dipindah ke lib/role-perms-cache.ts agar POST /api/settings bisa
 *   meng-invalidasinya saat Matrix Hak Akses disimpan (tanpa invalidasi,
 *   heartbeat menimpa data baru dgn cache stale selama ≤60 detik).
 */

export async function POST(request: NextRequest) {
  try {
    const { username, sessionId, role, deviceToken } = await request.json()

    // sessionId dipakai untuk cek "Login 1 Perangkat" (saat toggle aktif —
    // setting 'single_device' ≠ 'false'). Username tetap penanda pemanggil sah.
    if (!username) {
      return NextResponse.json({ valid: true })
    }

    // === CHECK ACCOUNT EXPIRY ===
    // Admin and superadmin are exempt from expiry checks
    const isAdminRole = role === 'admin' || role === 'superadmin'

    // Identitas dari cookie/header — dipakai beberapa blok di bawah.
    const serverUser = getServerUser(request)

    // ---- FETCH SEKALI, PAKAI BERSAMA (hemat query per heartbeat) ----
    // pengguna: validUntil (cek expiry), id (pembeli/grup), role (fallback device check)
    const pu = username
      ? await db.pengguna.findFirst({
          where: { username },
          select: { id: true, validUntil: true, role: true },
        })
      : null
    const memberId = pu?.id || serverUser?.id || ''
    // grupAnggota + status grup: dipakai cek keanggotaan (expiry block) DAN
    // info RBAC grup untuk klien — sebelumnya dua fetch terpisah per poll.
    const grupMember = memberId
      ? await db.grupAnggota.findFirst({
          where: { memberId, status: { not: 'keluar' } },
          select: {
            status: true,
            grupId: true,
            peran: true,
            izin: true,
            grup: { select: { status: true } },
          },
        })
      : null

    if (!isAdminRole) {
      // ===== Toleransi masa tenggang (Task 104) =====
      // Tanggal expired AKUN kini = masa berlaku paket (bukan +tenggang). Akun
      // yang sudah lewat tetap valid SELAMA masa tenggang langganan masih
      // berjalan. Cek tolerance hanya dijalankan saat ADA tanggal yang benar-
      // benar lewat (bukan tiap heartbeat) — hemat query.
      const checkUserId = pu?.id || serverUser?.id || ''
      const graceState = { done: false, v: false } // dihitung sekali, dipakai ulang cek 2 & 3

      const inGraceOnce = async (): Promise<boolean> => {
        if (!graceState.done) {
          graceState.v = checkUserId ? await accountInGracePeriod(checkUserId) : false
          graceState.done = true
        }
        return graceState.v
      }

      // 1. Check Pengguna.validUntil
      if (pu?.validUntil && new Date(pu.validUntil) < new Date() && !(await inGraceOnce())) {
        return NextResponse.json({
          valid: false,
          expired: true,
          warningMessage: 'Akun sudah expired. Silahkan diperpanjang lagi akunnya.',
          permissions: { features: {}, subPermissions: {} },
          securitySettings: { auto_logout_min: 0, logout_warning_sec: 0 },
        }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
      }

      // 2. Check CalonPembeli.expiredDate (if the user is a CalonPembeli)
      const calon = await db.calonPembeli.findFirst({
        where: { username },
        select: { expiredDate: true }
      })
      if (calon?.expiredDate && new Date(calon.expiredDate) < new Date() && !(await inGraceOnce())) {
        return NextResponse.json({
          valid: false,
          expired: true,
          warningMessage: 'Akun sudah expired. Silahkan diperpanjang lagi akunnya.',
          permissions: { features: {}, subPermissions: {} },
          securitySettings: { auto_logout_min: 0, logout_warning_sec: 0 },
        }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
      }

      // 3. Check Pembeli.expiredDate (if the user is linked to a Pembeli record)
      if (pu?.id) {
        const pembeli = await db.pembeli.findFirst({
          where: { penggunaId: pu.id },
          select: { expiredDate: true }
        })
        if (pembeli?.expiredDate && new Date(pembeli.expiredDate) < new Date() && !(await inGraceOnce())) {
          return NextResponse.json({
            valid: false,
            expired: true,
            warningMessage: 'Akun sudah expired. Silahkan diperpanjang lagi akunnya.',
            permissions: { features: {}, subPermissions: {} },
            securitySettings: { auto_logout_min: 0, logout_warning_sec: 0 },
          }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
        }
      }

      // 4. GRUP PERUSAHAAN: anggota nonaktif / grup dinonaktifkan → sesi tidak valid
      if (grupMember) {
        if (grupMember.status === 'nonaktif') {
          return NextResponse.json({
            valid: false,
            expired: true,
            warningMessage: 'Akun Anda dinonaktifkan oleh Owner grup.',
            permissions: { features: {}, subPermissions: {} },
            securitySettings: { auto_logout_min: 0, logout_warning_sec: 0 },
          }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
        }
        if (grupMember.grup.status === 'dinonaktifkan') {
          return NextResponse.json({
            valid: false,
            expired: true,
            warningMessage: 'Grup perusahaan dinonaktifkan. Hubungi admin Darrellsoft.',
            permissions: { features: {}, subPermissions: {} },
            securitySettings: { auto_logout_min: 0, logout_warning_sec: 0 },
          }, { headers: { 'Cache-Control': 'no-store, max-age=0' } })
        }
      }
    }

    // === LOAD LATEST PERMISSIONS FROM DATABASE ===
    // Start with defaults so new features are always included
    const defaultFeatures = buildDefaultPermissions(role)
    const defaultSubPermissions = buildDefaultSubPermissions(role)
    let features = { ...defaultFeatures }
    let subPermissions = JSON.parse(JSON.stringify(defaultSubPermissions))
    try {
      // Cache TTL 60 detik: setting ini jarang berubah & heartbeat 10 detik
      // tidak perlu membacanya setiap kali (hemat kuota, propagasi ≤10 detik
      // karena cache di-invalidasi saat matriks disimpan).
      let customPermsValue = ''
      const cachedPerms = getRolePermsCache()
      if (cachedPerms !== null) {
        customPermsValue = cachedPerms
      } else {
        const customPermsSetting = await db.setting.findUnique({ where: { key: 'role_permissions' } })
        customPermsValue = customPermsSetting?.value || ''
        setRolePermsCache(customPermsValue)
      }
      if (customPermsValue) {
        const allPerms = JSON.parse(customPermsValue)
        if (allPerms[role]) {
          // Merge: custom overrides defaults, but new features from defaults are kept
          if (allPerms[role].features) {
            for (const [key, val] of Object.entries(allPerms[role].features)) {
              features[key] = val as boolean
            }
          }
          if (allPerms[role].subPermissions) {
            for (const [group, subs] of Object.entries(allPerms[role].subPermissions)) {
              if (typeof subs === 'object' && subs !== null && !Array.isArray(subs)) {
                subPermissions[group] = { ...(subPermissions[group] || {}), ...(subs as Record<string, boolean>) }
              }
            }
          }
        }
      }
    } catch {}

    const permissions = { features, subPermissions }

    // === SUBSCRIPTION ACCESS GATE ===
    // Aturan pemilik: selama pembayaran BELUM diverifikasi Admin, aplikasi tidak
    // bisa digunakan. Identitas diambil dari cookie/header login (bukan body)
    // agar tidak bisa dipalsukan dari klien. Role admin/superadmin/manager dan
    // role 'user' (akun lama / aktivasi manual Admin) tidak pernah diblokir.
    let subscriptionAccess: SubscriptionAccessInfo | null = null
    try {
      if (serverUser) {
        const effectiveRole = serverUser.role || role || ''
        const exempt =
          effectiveRole === 'admin' ||
          effectiveRole === 'superadmin' ||
          effectiveRole === 'manager' ||
          effectiveRole === 'user'
        if (!exempt) {
          subscriptionAccess = await evaluateSubscriptionAccess(serverUser.id)
        }
      }
    } catch (gateError) {
      // Jangan pernah gagalkan verify-session karena gate — fail-open seperti cek lain.
      console.error('verify-session subscriptionAccess error:', gateError)
    }

    // === SECURITY SETTINGS ===
    // Kebijakan produk: sesi TIDAK berakhir otomatis. Auto-logout idle
    // dimatikan permanen (0) — sesi hanya berakhir lewat logout manual oleh
    // user itu sendiri di aplikasi.
    const securitySettings: { auto_logout_min: number; logout_warning_sec: number } = {
      auto_logout_min: 0,
      logout_warning_sec: 0,
    }

    const cacheHeaders = { 'Cache-Control': 'no-store, max-age=0' }

    // ===== Info grup perusahaan (RBAC menu klien — dari fetch bersama di atas) =====
    let grup: { grupId: string; peran: string; status: string; izin: string[] } | null = null
    try {
      if (grupMember) {
        let izin: string[] = []
        try {
          const parsed = JSON.parse(grupMember.izin || '[]')
          if (Array.isArray(parsed)) izin = parsed.filter((x: unknown) => typeof x === 'string')
        } catch {}
        grup = {
          grupId: grupMember.grupId,
          peran: grupMember.peran,
          status: grupMember.status,
          izin,
        }
      }
    } catch {}

    const responseBase = {
      valid: true as const,
      permissions,
      securitySettings,
      grup,
      ...(subscriptionAccess ? { subscriptionAccess } : {}),
      // Entitlement offline HANYA saat verifikasi langganan SUKSES — bukti
      // ber-tanda-tangan untuk masa akses offline 30 hari (spesifikasi L1-L4).
      ...(subscriptionAccess?.allowed && serverUser?.id
        ? { entitlement: buildOfflineEntitlement(String(serverUser.id), username || '', subscriptionAccess) }
        : {}),
    }

    // ===== LOGIN 1 PERANGKAT (validasi sesi perangkat di server) =====
    // PERMINTAAN USER: 1 akun hanya boleh aktif pada 1 perangkat. Validasi
    // berjalan di server pada polling sesi ini (pembukaan halaman aplikasi,
    // pemulihan sesi, dan setiap 10 detik saat aplikasi aktif):
    // - Bila sesi aktif akun milik perangkat LAIN → perangkat ini ditolak
    //   (valid:false + deviceConflict) → klien memaksa logout + peringatan.
    // - Bila sesi perangkat ini DICABUT ADMINISTRATOR → wajib login ulang.
    // - Perangkat belum terdaftar (pasca deploy / logout normal) → didaftar
    //   otomatis sebagai perangkat aktif.
    // - Berlaku untuk SEMUA role (termasuk admin/superadmin).
    // - Fail-open: bila pemeriksaan gagal, sesi tetap dianggap valid.
    try {
      let userId = serverUser?.id || ''
      const effectiveUsername = username || ''
      if (!userId && username) {
        // Fallback identitas via username (klien tanpa cookie/header).
        // Reuse pu (fetch bersama di atas) → tanpa query tambahan.
        if (pu) {
          userId = pu.id
        } else {
          const cu = await db.calonPembeli.findFirst({ where: { username }, select: { id: true } })
          if (cu) userId = cu.id
        }
      }
      if (userId) {
        const tokenFromCookie = request.cookies.get('dsDevice')?.value || ''
        const deviceCheck = await validateDeviceSession({
          userId,
          username: effectiveUsername,
          role: serverUser?.role || role || '',
          deviceToken: deviceToken || tokenFromCookie,
          userAgent: request.headers.get('user-agent') || '',
        })
        if (deviceCheck.status === 'conflict') {
          const customMessage = await getSingleDeviceMessage()
          const message =
            deviceCheck.kind === 'session_revoked'
              ? 'Sesi perangkat ini telah berakhir — sesi dicabut oleh administrator atau dipindahkan ke perangkat lain. Silakan login kembali dari perangkat ini.'
              : (customMessage || 'Akun Anda sedang digunakan pada perangkat lain. Demi keamanan akun, satu akun hanya dapat digunakan pada satu perangkat.')
          return NextResponse.json({
            valid: false as const,
            deviceConflict: true,
            warningMessage: message,
            forceLogoutAvailable: false,
            permissions,
            securitySettings,
            grup,
            ...(subscriptionAccess ? { subscriptionAccess } : {}),
          }, { headers: cacheHeaders })
        }
      }
    } catch (sessionCheckError) {
      console.error('verify-session device check error:', sessionCheckError)
    }

    // Sesi selalu valid selama akun tidak expired dan perangkat ini adalah
    // perangkat aktif akun (Login 1 Perangkat).
    return NextResponse.json(responseBase, { headers: cacheHeaders })
  } catch (error) {
    console.error('Verify session error:', error)
    return NextResponse.json({ valid: true }) // Fail open
  }
}
