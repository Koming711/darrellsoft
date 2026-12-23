// /src/lib/expired-wa-reminders.ts
// PENGINGAT WHATSAPP PASCA-BERAKHIR — permintaan owner:
//   • 7 hari setelah langganan berakhir  → WA ajakan aktifkan kembali / daftar akun lagi
//   • 30 hari setelah langganan berakhir → WA ajakan kedua (eskalar)
//
// PENERIMA: nomor WhatsApp TERDAFTAR pemilik langganan (Pengguna.nomorHP;
// fallback CalonPembeli.nomorHP) — bukan seluruh anggota grup.
//
// PENGIRIM: sendWhatsAppMessage (Fonnte — Setting wa_api_key/wa_api_url),
// infrastruktur yang sama dengan OTP & lupa sandi. Bila API key belum
// dikonfigurasi atau gateway gagal, pengingat TIDAK ditandai terkirim dan
// otomatis dicoba ulang pada sweep berikutnya (tanpa duplikat).
//
// MARKER IDEMPOTEN: baris Notification per (penerima, refKey
// [ref:wa-exp-{kind}:{plan}:{endDate}]) — dibuat HANYA SETELAH WA berhasil.
// Marker sekaligus tampil sebagai notifikasi in-app pelanggan (dan admin)
// sehingga ada jejak audit pengiriman.
//
// "TIDAK DIPERPANJANG": endDate masih di masa lalu DAN tidak ada tagihan
// perpanjangan yang menggantung (menunggu_pembayaran / menunggu_verifikasi,
// dibuat pada/setelah tanggal berakhir). Akun yang diperpanjang otomatis
// lolos dari daftar karena endDate-nya tergeser ke masa depan.
//
// KUMULATIF: tahan cron bolong — kedaluwarsa ≥7 hari → 'h7' wajib terkirim;
// ≥30 hari → 'h30' wajib terkirim (marker per jenis mencegah duplikat).
//
// TRIGGER: hanya cron harian /api/cron/subscription-reminders (08:00 WIB)
// agar jam kirim WA dapat diprediksi. Sweep fallback dashboard/per-user
// sengaja TIDAK mengirim WA.

import { db } from '@/lib/db'
import { fanoutNotification } from '@/lib/notify-fanout'
import { sendWhatsAppMessage } from '@/lib/whatsapp'
import { DAY_MS, formatDate } from '@/lib/subscription'

const SWEEP_INTERVAL_MS = 3 * 60 * 1000 // throttle sweep manual (bukan cron)
const LOOKBACK_DAYS = 45 // jendela endDate ke belakang — tahan cron gagal beberapa hari
const MAX_SUBS_PER_RUN = 100 // batasi durasi cron; sisa ditangani run berikutnya

export type ExpiredWaKind = 'h7' | 'h30'

export interface ExpiredWaSweepResult {
  sent: number
  failed: number
  checked: number
}

let lastSweepAt = 0

/** Kunci tanggal (yyyy-mm-dd) zona Asia/Jakarta (UTC+7, tanpa DST). */
function jakartaDateKey(d: Date): string {
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

/** Hari kalender (Jakarta) sejak endDate berakhir (positif = sudah lewat). */
function calendarDaysSince(end: Date): number {
  const today = Date.parse(`${jakartaDateKey(new Date())}T00:00:00Z`)
  const endDay = Date.parse(`${jakartaDateKey(end)}T00:00:00Z`)
  return Math.round((today - endDay) / DAY_MS)
}

/** Susun pesan WA nyata + konten marker in-app per jenis pengingat. */
function waContent(
  kind: ExpiredWaKind,
  ctx: { nama: string; perusahaan: string; planName: string; endDate: Date; daysSince: number }
): { wa: string; notifTitle: string; notifBody: string } {
  const { nama, perusahaan, planName, endDate, daysSince } = ctx
  const tgl = formatDate(endDate)
  const notifTitle = 'MASA BERLANGGANAN BERAKHIR'
  const notifBody =
    `Masa berlangganan ${planName} (${perusahaan}) berakhir pada ${tgl} dan belum diperpanjang. ` +
    `Ajakan aktifkan kembali telah dikirim via WhatsApp ke nomor terdaftar (pengingat ${kind === 'h7' ? '7' : '30'} hari).`

  if (kind === 'h7') {
    return {
      notifTitle,
      notifBody,
      wa:
        `*PENGINGAT DARRELLSOFT*\n\n` +
        `Halo *${nama}*,\n\n` +
        `Masa berlangganan *${planName}* untuk *${perusahaan}* telah berakhir pada *${tgl}* ` +
        `(${daysSince} hari lalu) dan belum diperpanjang.\n\n` +
        `Yuk aktifkan kembali akun Anda:\n` +
        `1. Buka *www.darrellsoft.com*\n` +
        `2. Pilih paket & lakukan pembayaran\n` +
        `3. Akun langsung aktif kembali secara otomatis\n\n` +
        `Belum memiliki akun? Daftar ulang di:\n` +
        `*https://www.darrellsoft.com/daftar*\n\n` +
        `Terima kasih telah menggunakan Darrellsoft.`,
    }
  }
  return {
    notifTitle,
    notifBody,
    wa:
      `*PENGINGAT DARRELLSOFT*\n\n` +
      `Halo *${nama}*,\n\n` +
      `Sudah *${daysSince} hari* masa berlangganan *${planName}* untuk *${perusahaan}* berakhir ` +
      `(pada *${tgl}*) dan belum diperpanjang.\n\n` +
      `Jangan sampai ketinggalan — aktifkan kembali sekarang:\n` +
      `1. Buka *www.darrellsoft.com*\n` +
      `2. Pilih paket & lakukan pembayaran\n` +
      `3. Akun langsung aktif kembali secara otomatis\n\n` +
      `Belum memiliki akun? Daftar ulang di:\n` +
      `*https://www.darrellsoft.com/daftar*\n\n` +
      `Terima kasih telah menggunakan Darrellsoft.`,
  }
}

/**
 * Sweep pengingat WA untuk langganan yang TIDAK diperpanjang.
 * Dipanggil dari /api/cron/subscription-reminders (cron harian 08:00 WIB).
 * @returns {sent} WA terkirim (marker dibuat), {failed} gagal kirim (dicoba ulang
 *          sweep berikutnya), {checked} langganan kedaluwarsa yang dievaluasi.
 */
export async function runExpiredWaReminderSweep(force = false): Promise<ExpiredWaSweepResult> {
  const now = Date.now()
  if (!force && now - lastSweepAt < SWEEP_INTERVAL_MS) {
    return { sent: 0, failed: 0, checked: 0 }
  }
  lastSweepAt = now

  const result: ExpiredWaSweepResult = { sent: 0, failed: 0, checked: 0 }
  try {
    const rangeStart = new Date(now - LOOKBACK_DAYS * DAY_MS)
    const subs = await db.customerSubscription.findMany({
      where: { endDate: { gte: rangeStart, lt: new Date(now) } },
      include: { plan: { select: { name: true } } },
      orderBy: { endDate: 'asc' },
      take: MAX_SUBS_PER_RUN,
    })

    for (const sub of subs) {
      if (!sub.userId || !sub.endDate) continue
      // Ditangguhkan / dibatalkan / belum pernah aktif → tidak dinagih
      if (sub.status === 'ditangguhkan' || sub.status === 'dibatalkan' || sub.status === 'belum_aktif') continue

      const end = new Date(sub.endDate)
      if (isNaN(end.getTime())) continue
      const daysSince = calendarDaysSince(end)
      if (daysSince < 1) continue // hari-H berakhir tidak dihitung

      // Sedang proses perpanjangan (tagihan menggantung dibuat pada/setelah endDate) → jangan dinagih
      const pending = await db.subscriptionInvoice.findFirst({
        where: {
          userId: sub.userId,
          status: { in: ['menunggu_pembayaran', 'menunggu_verifikasi'] },
          createdAt: { gte: end },
        },
        select: { id: true },
      })
      if (pending) continue
      result.checked++

      const kinds: ExpiredWaKind[] = []
      if (daysSince >= 7) kinds.push('h7')
      if (daysSince >= 30) kinds.push('h30')
      if (kinds.length === 0) continue

      // Penerima = nomor WhatsApp terdaftar pemilik langganan
      let nama = ''
      let phone = ''
      try {
        const pg = await db.pengguna.findUnique({
          where: { id: sub.userId },
          select: { namaLengkap: true, nomorHP: true },
        })
        if (pg) {
          nama = pg.namaLengkap
          phone = pg.nomorHP
        }
        if (!phone) {
          const cl = await db.calonPembeli.findUnique({
            where: { id: sub.userId },
            select: { nama: true, nomorHP: true },
          })
          if (cl) {
            if (!nama) nama = cl.nama
            phone = phone || cl.nomorHP
          }
        }
      } catch {
        /* fallback di bawah */
      }
      const target = (phone || '').trim()
      if (!target) continue // tanpa nomor terdaftar → tidak ada yang dikirim
      if (!nama) nama = 'Pelanggan'

      // Nama perusahaan = nama grup (konsisten dengan pengingat in-app), fallback nama pemilik
      let perusahaan = ''
      try {
        const anggota = await db.grupAnggota.findFirst({
          where: { memberId: sub.userId, status: { not: 'keluar' } },
          include: { grup: { select: { nama: true } } },
        })
        perusahaan = anggota?.grup?.nama || ''
      } catch {
        perusahaan = ''
      }
      if (!perusahaan) perusahaan = nama

      const planName = sub.plan?.name ?? 'Langganan'
      const endKey = end.toISOString().slice(0, 10)

      for (const kind of kinds) {
        // Referensi unik per periode — endDate berubah (perpanjangan) → ref baru
        const refKey = `[ref:wa-exp-${kind}:${planName}:${endKey}]`
        const { wa, notifTitle, notifBody } = waContent(kind, {
          nama,
          perusahaan,
          planName,
          endDate: end,
          daysSince,
        })

        // Idempoten: marker dengan refKey sama berarti sudah pernah terkirim
        const exists = await db.notification.findFirst({
          where: { userId: sub.userId, type: 'subscription', title: notifTitle, body: { contains: refKey } },
          select: { id: true },
        })
        if (exists) continue

        const sendRes = await sendWhatsAppMessage(target, wa)
        if (!sendRes.success) {
          result.failed++
          console.warn(`[expired-wa-reminders] Gagal kirim WA ${kind} ke ${target} (sub ${sub.id}): ${sendRes.error}`)
          continue // marker tidak dibuat → sweep berikutnya mencoba ulang
        }

        try {
          await fanoutNotification({
            userIds: [sub.userId],
            title: notifTitle,
            body: notifBody,
            refKey,
            type: 'subscription',
            link: '/langganan-saya',
          })
        } catch (markerErr) {
          // WA sudah terkirim; gagal buat marker hanya berisiko terkirim ulang — catat saja
          console.warn('[expired-wa-reminders] Gagal membuat marker in-app:', markerErr)
        }
        result.sent++
      }
    }
    return result
  } catch (e) {
    console.error('runExpiredWaReminderSweep error:', e)
    return result
  }
}
