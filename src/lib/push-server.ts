// push-server — Web Push (VAPID) server-side untuk Darrellsoft.
//
// - Kunci VAPID dibaca dari env (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY /
//   VAPID_SUBJECT); fallback: Setting DB ('vapid_public' / 'vapid_private');
//   fallback terakhir: generate sekali & simpan ke Setting DB (persist).
//   Private key TIDAK PERNAH dikirim ke client — hanya public key lewat
//   /api/notifications/vapid-public.
// - sendWebPushToUser: kirim payload push ke semua perangkat aktif user,
//   tandai device 404/410 tidak aktif, catat riwayat NotificationDelivery.
// - Fire-and-forget friendly: error tidak pernah melempar ke alur utama.

import { createECDH } from 'crypto'
import { db } from '@/lib/db'
import type { RegistrationEventInfo } from '@/lib/realtime-notify'
import type { webpush as WebPushType } from 'web-push'

type WebPushModule = typeof WebPushType

let webpushPromise: Promise<WebPushModule | null> | null = null

async function getWebPush(): Promise<WebPushModule | null> {
  if (!webpushPromise) {
    webpushPromise = import('web-push')
      .then((m) => (m.default ?? m) as unknown as WebPushModule)
      .catch(() => null)
  }
  return webpushPromise
}

/**
 * Derive public key VAPID dari private key (ECDSA P-256).
 * Dipakai untuk self-check: public & private HARUS satu pasangan.
 * Public key yang TIDAK cocok dgn private menyebabkan SETIAP send gagal
 * (403 UnauthorizedRegistration) — penyebab senyap push tidak pernah muncul.
 * Mengembalikan '' bila private key tidak valid.
 */
function derivePublicFromPrivate(privateKeyB64u: string): string {
  try {
    const d = Buffer.from(privateKeyB64u, 'base64url')
    if (d.length !== 32) return ''
    const ecdh = createECDH('prime256v1')
    ecdh.setPrivateKey(d)
    return ecdh.getPublicKey('base64url') // titik publik uncompressed 65 byte
  } catch {
    return ''
  }
}

/** Pastikan public & private benar-benar satu pasangan (auto-heal bila tidak). */
function healVapidPair(publicKey: string, privateKey: string, subject: string) {
  const derived = derivePublicFromPrivate(privateKey)
  if (derived && derived !== publicKey) {
    console.warn(
      '[push-server] VAPID public key TIDAK cocok dengan private key — memakai public hasil derive agar pasangan valid (auto-heal). Update env VAPID_PUBLIC_KEY sesuai private key.'
    )
    return { publicKey: derived, privateKey, subject }
  }
  return { publicKey, privateKey, subject }
}

/** Ambil atau buat kunci VAPID (env → Setting DB → generate & simpan). */
export async function getVapidKeys(): Promise<{
  publicKey: string
  privateKey: string
  subject: string
}> {
  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || ''
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || ''
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@darrellsoft.com'

  if (publicKey && privateKey) return healVapidPair(publicKey, privateKey, subject)

  // Fallback: Setting DB (server-only read — tidak pernah masuk public-settings)
  try {
    const rows = await db.setting.findMany({
      where: { key: { in: ['vapid_public', 'vapid_private'] } },
    })
    const map = new Map(rows.map((r) => [r.key, r.value]))
    publicKey = publicKey || map.get('vapid_public') || ''
    privateKey = privateKey || map.get('vapid_private') || ''
    if (publicKey && privateKey) return healVapidPair(publicKey, privateKey, subject)

    // Fallback terakhir: generate sekali & simpan (get-or-create, toleran race)
    const wp = await getWebPush()
    if (wp) {
      const keys = wp.generateVAPIDKeys()
      await db.setting.upsert({
        where: { key: 'vapid_public' },
        update: { value: keys.publicKey },
        create: { key: 'vapid_public', value: keys.publicKey },
      })
      await db.setting.upsert({
        where: { key: 'vapid_private' },
        update: { value: keys.privateKey },
        create: { key: 'vapid_private', value: keys.privateKey },
      })
      return { publicKey: keys.publicKey, privateKey: keys.privateKey, subject }
    }
  } catch {
    /* DB gagal — biarkan throw di bawah bila benar-benar tak ada kunci */
  }

  throw new Error('VAPID keys tidak tersedia (env kosong & Setting DB gagal)')
}

/** Set VAPID details sekali per proses (cache internal). */
let vapidConfigured = false
async function ensureVapidConfigured(): Promise<WebPushModule | null> {
  const wp = await getWebPush()
  if (!wp) return null
  if (!vapidConfigured) {
    try {
      const keys = await getVapidKeys()
      wp.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey)
      vapidConfigured = true
    } catch {
      return null
    }
  }
  return wp
}

export interface PushPayload {
  id: string
  title: string
  body: string
  link: string
  type: string
  /** Suara notifikasi (default true). Diisi otomatis dari Setting
   *  push_sound:<userId> — SW memakai ini utk silent notification. */
  sound?: boolean
  /** Ringkasan pendaftaran (type=registration) — SW pakai utk menyusun
   *  body notifikasi OS yang ringkas ala WhatsApp (nama + paket + status). */
  reg?: RegistrationEventInfo
}

export interface PushResult {
  sent: number
  failed: number
}

/**
 * Baca preferensi suara push milik user (Setting key push_sound:<userId>).
 * Default: NYALA (tanpa baris Setting = suara aktif). Gagal DB → default.
 * 1 SELECT kecil per penerima — event-driven (hanya saat push benar2 dikirim).
 */
async function readPushSoundPref(userId: string): Promise<boolean> {
  try {
    const row = await db.setting.findUnique({
      where: { key: `push_sound:${userId}` },
      select: { value: true },
    })
    return row?.value !== '0'
  } catch {
    return true
  }
}

/**
 * Opsi pengiriman per tipe notifikasi (Task 68):
 * - TTL: registration 2 jam (pendaftaran butuh tindakan cepat — jangan antar
 *   notifikasi basi); tes 10 menit; lainnya 24 jam.
 * - urgency high → Android (FCM) mengantar segera walau perangkat Doze /
 *   layar mati — penting agar notifikasi pendaftaran muncul REALTIME.
 * - topic → pesan pending pada push service saling menggantikan (tidak
 *   menumpuk) untuk event yang sama.
 *
 * FIX Task 175 (keluhan "notif tidak muncul di luar aplikasi" utk pembayaran):
 * type 'payment' sebelumnya urgency 'normal' → Android (Doze/battery saver)
 * BOLEH menunda pengantaran push ber-urgency normal sampai perangkat
 * "bangun" — akibatnya notifikasi pembayaran (konfirmasi pelanggan → admin
 * "MENUNGGU VERIFIKASI", dan hasil setujui/tolak → pelanggan) sering TIDAK
 * muncul saat app ditutup, padahal notifikasi pendaftaran (urgency high)
 * selalu sampai. Kini payment juga urgency high + topic sendiri (ds-pay)
 * agar antrian pembayaran menggantikan antar pembayaran, tidak dgn info lain.
 */
function pushOptions(
  type: string
): { TTL: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } {
  if (type === 'registration') return { TTL: 2 * 60 * 60, urgency: 'high', topic: 'ds-reg' }
  if (type === 'payment') return { TTL: 24 * 60 * 60, urgency: 'high', topic: 'ds-pay' }
  if (type === 'test') return { TTL: 10 * 60, urgency: 'high', topic: 'ds-test' }
  return { TTL: 24 * 60 * 60, urgency: 'normal', topic: 'ds-info' }
}

/** Catat riwayat pengiriman push (1 baris agregat per notif+user) — anti duplikat + diagnosabilitas. */
async function recordDelivery(
  payloadId: string,
  userId: string,
  status: string,
  error: string
): Promise<void> {
  await db.notificationDelivery
    .upsert({
      where: {
        notificationId_userId_channel: {
          notificationId: payloadId,
          userId,
          channel: 'push',
        },
      },
      update: { status, error, sentAt: new Date() },
      create: { notificationId: payloadId, userId, channel: 'push', status, error },
    })
    .catch(() => {})
}

/**
 * Kirim push ke semua perangkat AKTIF milik user.
 * - Endpoint 404/410 → device dimatikan (isActive=false).
 * - Riwayat dicatat di NotificationDelivery (unique per notif+user+channel)
 *   dengan KODE STATUS asli dari push service — agar penyebab kegagalan
 *   (kunci VAPID salah, endpoint mati, payload rusak) langsung terbaca.
 * - Tidak pernah melempar error ke pemanggil.
 */
export async function sendWebPushToUser(
  userId: string,
  payload: PushPayload
): Promise<PushResult> {
  const out: PushResult = { sent: 0, failed: 0 }
  if (!userId) return out
  try {
    const wp = await ensureVapidConfigured()
    if (!wp) {
      await recordDelivery(payload.id, userId, 'failed', 'webpush_module_unavailable')
      return out
    }

    const devices = await db.pushDevice.findMany({
      where: { userId, isActive: true },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    })
    if (devices.length === 0) {
      // Tanpa perangkat aktif → push tidak dikirim. Catat agar terlihat di
      // diagnostik (sebelumnya senyap total — terlihat seperti "push mati").
      await recordDelivery(payload.id, userId, 'skipped', 'no_active_device')
      return out
    }

    // Suara mengikuti preferensi user (tanpa Setting = nyala)
    const wirePayload: PushPayload = {
      ...payload,
      sound: payload.sound ?? (await readPushSoundPref(userId)),
    }

    const opts = pushOptions(payload.type)
    let firstError = ''

    await Promise.all(
      devices.map(async (d) => {
        try {
          await wp.sendNotification(
            { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
            JSON.stringify(wirePayload),
            opts
          )
          out.sent++
          await db.pushDevice
            .update({ where: { id: d.id }, data: { lastUsedAt: new Date() } })
            .catch(() => {})
        } catch (err) {
          out.failed++
          const statusCode =
            typeof err === 'object' && err && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0
          const msg = err instanceof Error ? err.message : String(err ?? '')
          if (!firstError) firstError = `${statusCode || 'ERR'}: ${msg.slice(0, 160)}`
          if (statusCode === 404 || statusCode === 410) {
            // Subscription kedaluwarsa / tidak ada → matikan device
            await db.pushDevice
              .update({ where: { id: d.id }, data: { isActive: false } })
              .catch(() => {})
          }
          console.warn(`push fail (${statusCode}):`, msg.slice(0, 180))
        }
      })
    )

    // Riwayat pengiriman — status + penyebab kegagalan asli (diagnosabilitas)
    await recordDelivery(
      payload.id,
      userId,
      out.sent > 0 ? 'sent' : 'failed',
      out.failed > 0 ? `${out.failed} device gagal (${firstError})` : ''
    )
  } catch (e) {
    console.warn('sendWebPushToUser error (diabaikan):', e)
  }
  return out
}

// ============================================================
// DIAGNOSTIK PUSH (Task 175) — keluhan "notif tidak muncul di luar
// aplikasi" sulit dianalisa karena SEMUA kegagalan push bersifat
// fire-and-forget (tidak terlihat di UI). Endpoint diagnostik membuka
// data ini ke user yang login (isolasi per user):
// - Kesehatan kunci VAPID (configured / pasangan public-private cocok)
// - Perangkat push terdaftar (aktif vs nonaktif)
// - Riwayat pengiriman terakhir (NotificationDelivery): sent / failed /
//   skipped + kode error asli dari push service.
// ============================================================

export interface PushDiagnostics {
  vapid: {
    configured: boolean
    /** true bila public key = hasil derive dari private key (satu pasangan) */
    pairMatch: boolean
    source: 'env' | 'db' | 'none'
    /** awalan public key utk identifikasi (bukan secret) */
    publicKeyPrefix: string
    /** true bila public hasil derive DIPAKSA dipakai (pasangan env/db rusak) */
    autoHealed: boolean
  }
  devices: {
    total: number
    active: number
    rows: Array<{
      deviceType: string
      isActive: boolean
      lastUsedAt: string | null
      createdAt: string
      endpointMasked: string
    }>
  }
  deliveries: Array<{
    notificationId: string
    status: string
    error: string
    sentAt: string
  }>
}

function maskEndpointDiag(endpoint: string): string {
  try {
    const u = new URL(endpoint)
    return `${u.host}…${endpoint.slice(-8)}`
  } catch {
    return `…${endpoint.slice(-8)}`
  }
}

export async function getPushDiagnostics(userId: string): Promise<PushDiagnostics> {
  // --- VAPID ---
  let publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || ''
  let privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || ''
  let source: 'env' | 'db' | 'none' = publicKey && privateKey ? 'env' : 'none'
  if (!(publicKey && privateKey)) {
    try {
      const rows = await db.setting.findMany({
        where: { key: { in: ['vapid_public', 'vapid_private'] } },
      })
      const map = new Map(rows.map((r) => [r.key, r.value]))
      publicKey = publicKey || map.get('vapid_public') || ''
      privateKey = privateKey || map.get('vapid_private') || ''
      if (publicKey && privateKey) source = 'db'
    } catch {
      /* DB gagal — biarkan source 'none' */
    }
  }
  const derived = privateKey ? derivePublicFromPrivate(privateKey) : ''
  const configured = !!(publicKey && privateKey)
  const pairMatch = !!(derived && publicKey && derived === publicKey)
  const autoHealed = configured && !!derived && derived !== publicKey

  // --- Perangkat ---
  let deviceRows: PushDiagnostics['devices']['rows'] = []
  try {
    const devs = await db.pushDevice.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })
    deviceRows = devs.map((d) => ({
      deviceType: d.deviceType,
      isActive: d.isActive,
      lastUsedAt: d.lastUsedAt ? d.lastUsedAt.toISOString() : null,
      createdAt: d.createdAt.toISOString(),
      endpointMasked: maskEndpointDiag(d.endpoint),
    }))
  } catch {
    /* biarkan kosong */
  }

  // --- Riwayat pengiriman ---
  let deliveryRows: PushDiagnostics['deliveries'] = []
  try {
    const dels = await db.notificationDelivery.findMany({
      where: { userId },
      orderBy: { sentAt: 'desc' },
      take: 12,
    })
    deliveryRows = dels.map((d) => ({
      notificationId: d.notificationId,
      status: d.status,
      error: d.error,
      sentAt: d.sentAt.toISOString(),
    }))
  } catch {
    /* biarkan kosong */
  }

  return {
    vapid: {
      configured,
      pairMatch,
      source,
      publicKeyPrefix: publicKey ? `${publicKey.slice(0, 12)}…` : '',
      autoHealed,
    },
    devices: {
      total: deviceRows.length,
      active: deviceRows.filter((d) => d.isActive).length,
      rows: deviceRows,
    },
    deliveries: deliveryRows,
  }
}

/** Kirim push ke beberapa penerima sekaligus (paralel per user). */
export async function sendWebPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<PushResult> {
  const total: PushResult = { sent: 0, failed: 0 }
  await Promise.all(
    userIds.map(async (uid) => {
      const r = await sendWebPushToUser(uid, payload)
      total.sent += r.sent
      total.failed += r.failed
    })
  )
  return total
}
