// realtime-notify — kirim notifikasi realtime dari API Next.js ke
// mini-service socket.io (mini-services/notif-service, port 3003).
//
// Fire-and-forget: KESALAHAN TIDAK PERNAH melempar — alur API utama
// tidak boleh gagal hanya karena notifikasi realtime tidak terkirim.
// (Kalau service mati, client masih punya polling fallback.)

const NOTIF_WS_URL = process.env.NOTIF_WS_URL || 'http://127.0.0.1:3005'
const NOTIF_WS_SECRET = process.env.NOTIF_WS_SECRET || 'ds-notif-internal-v1'

export interface RegistrationEventInfo {
  /** id CalonPembeli — dipakai dedupe event & deep-link verifikasi */
  regId: string
  nama: string
  /** username pendaftar (Task 173: wajib tampil di popup & notifikasi OS) */
  username?: string
  /** nama perusahaan (registrasi mandiri belum mengisi → string kosong) */
  perusahaan: string
  email: string
  /** nomor WhatsApp pendaftar */
  wa: string
  /** ISO tanggal & jam pendaftaran */
  tanggal: string
  /** paket berlangganan yang dipilih (registrasi mandiri = Trial) */
  paket: string
  /** status verifikasi (MENUNGGU VERIFIKASI) */
  status: string
}

export interface RealtimeNotification {
  /** tipe notifikasi: registration | payment | subscription | info */
  type: string
  title: string
  body?: string
  /** href tujuan saat notifikasi diklik */
  link?: string
  /** kosong = broadcast ke semua admin */
  userId?: string
  /** id baris Notification di DB — kunci dedupe antar kanal (socket/push/poll) */
  notifId?: string
  /** ringkasan MINIMAL pendaftaran (tanpa password/data rahasia) untuk popup terstruktur */
  reg?: RegistrationEventInfo
}

export function emitRealtime(notif: RealtimeNotification): void {
  try {
    // fetch dengan timeout pendek — jangan blok response API utama
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2000)
    fetch(`${NOTIF_WS_URL}/emit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-notif-secret': NOTIF_WS_SECRET,
      },
      body: JSON.stringify(notif),
      signal: controller.signal,
    })
      .catch(() => {
        /* service mati / timeout — abaikan, polling fallback tetap jalan */
      })
      .finally(() => clearTimeout(timer))
  } catch {
    /* jangan pernah throw */
  }
}
