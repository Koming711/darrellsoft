/**
 * Notification sound utility — uses Web Audio API to generate short chimes.
 * No external audio file needed (works offline, PWA-friendly).
 *
 * Suara berbeda per jenis notifikasi:
 *  - 'registration' : RINGTONE pendaftaran akun baru — SINGKAT (~1.5 dtk)
 *                     ala notifikasi WhatsApp: lonceng naik 3 nada cepat
 *                     + penutup lembut. Jelas, tidak berlebihan, TIDAK
 *                     berulang utk notifikasi yang sama (dedupe pemanggil).
 *  - 'payment'      : LONCENG PEMBAYARAN (Task 174, permintaan owner) —
 *                     file MP3 custom upload owner (cam-bell notification)
 *                     diputar utk notifikasi "sudah dibayar": pelanggan
 *                     mengirim konfirmasi pembayaran (admin) & pembayaran
 *                     disetujui/lunas (pelanggan). Bunyi SEKALI (tanpa
 *                     loop), volume mengikuti setelan. Gagal load/autoplay
 *                     → fallback nada lonceng sintesis.
 *  - 'subscription' : tiga nada turun lembut (E5 → C5 → G4) — pengingat langganan
 *  - 'security'     : alarm ganda cepat (B5 ↔ G5) — peringatan keamanan
 *                     (percobaan login perangkat lain, sesi dicabut, dll)
 *  - 'info'         : dua nada naik (default, kompatibel versi lama)
 *
 * Browser autoplay policy: AudioContext must be resumed after a user gesture.
 * We auto-resume on first call (users have already interacted via login).
 *
 * Volume: disimpan di localStorage 'notif-sound-volume' (0–100, default 80)
 * — diatur dari Pengaturan → Notifikasi (slider). 0 = senyap.
 */

let audioCtx: AudioContext | null = null

export type NotifSoundKind = 'registration' | 'payment' | 'subscription' | 'security' | 'info'

export const NOTIF_VOLUME_KEY = 'notif-sound-volume'
const DEFAULT_VOLUME = 80

/** Baca volume ringtone (0–100). Aman dipanggil di server (return default). */
export function getNotifVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_VOLUME
  try {
    const raw = parseInt(localStorage.getItem(NOTIF_VOLUME_KEY) || '', 10)
    if (isNaN(raw)) return DEFAULT_VOLUME
    return Math.min(100, Math.max(0, raw))
  } catch {
    return DEFAULT_VOLUME
  }
}

/** Simpan volume ringtone (0–100) — dipanggil dari Pengaturan → Notifikasi. */
export function setNotifVolume(v: number): void {
  if (typeof window === 'undefined') return
  try {
    const clamped = Math.min(100, Math.max(0, Math.round(v)))
    localStorage.setItem(NOTIF_VOLUME_KEY, String(clamped))
    window.dispatchEvent(new CustomEvent('ds-notif-settings-changed'))
  } catch {
    /* ignore */
  }
}

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      audioCtx = new Ctor()
    }
    // Resume if suspended (autoplay policy)
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {})
    }
    return audioCtx
  } catch {
    return null
  }
}

interface ToneSpec {
  freq: number
  start: number
  dur: number
  peak: number
  type?: OscillatorType
}

function playTones(ctx: AudioContext, tones: ToneSpec[], masterEnd: number, volume: number): void {
  const now = ctx.currentTime
  const master = ctx.createGain()
  // Volume user (0–100) → faktor gain linear; 0 = senyap total.
  const vol = Math.min(100, Math.max(0, volume)) / 100
  const peakMaster = vol > 0 ? 0.35 * vol : 0.0001
  master.gain.setValueAtTime(0.0001, now)
  master.gain.exponentialRampToValueAtTime(Math.max(peakMaster, 0.0002), now + 0.02)
  master.gain.exponentialRampToValueAtTime(0.0001, now + masterEnd)
  master.connect(ctx.destination)

  for (const t of tones) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = t.type || 'sine'
    osc.frequency.setValueAtTime(t.freq, now + t.start)
    gain.gain.setValueAtTime(0.0001, now + t.start)
    gain.gain.exponentialRampToValueAtTime(t.peak, now + t.start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + t.start + t.dur)
    osc.connect(gain).connect(master)
    osc.start(now + t.start)
    osc.stop(now + t.start + t.dur + 0.05)
  }
}

// ===== LONCENG PEMBAYARAN — MP3 custom upload owner (Task 174) =====
// Diputar via HTMLAudioElement (bukan AudioContext) agar suara asli file
// terjaga. Satu elemen dipakai ulang (preload sekali); setiap pemanggilan
// dimulai dari 0 dan TIDAK loop — bunyi sekali per notifikasi.
const PAYMENT_BELL_SRC = '/sounds/pembayaran-bell.mp3'
let paymentBellAudio: HTMLAudioElement | null = null

function getPaymentBellAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null
  try {
    if (!paymentBellAudio) {
      paymentBellAudio = new Audio(PAYMENT_BELL_SRC)
      paymentBellAudio.preload = 'auto'
      paymentBellAudio.loop = false
    }
    return paymentBellAudio
  } catch {
    return null
  }
}

/** Putar file MP3 lonceng pembayaran. Return false bila elemen tidak bisa dibuat. */
function playPaymentBellFile(volume: number): boolean {
  const el = getPaymentBellAudio()
  if (!el) return false
  try {
    el.pause()
    try {
      el.currentTime = 0
    } catch {
      /* ignore */
    }
    el.volume = Math.min(1, Math.max(0, volume / 100))
    const p = el.play()
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Autoplay ditolak / decode gagal → fallback nada sintesis
        playPaymentBellTones(volume)
      })
    }
    return true
  } catch {
    return false
  }
}

/** Nada lonceng sintesis — fallback bila MP3 gagal load/autoplay ditolak. */
function playPaymentBellTones(volume: number): void {
  const ctx = getCtx()
  if (!ctx) return
  playTones(
    ctx,
    [
      { freq: 1567.98, start: 0.0, dur: 0.4, peak: 0.5 }, // G6 — denting 1
      { freq: 1318.51, start: 0.16, dur: 0.45, peak: 0.45 }, // E6 — denting 2
      { freq: 1046.5, start: 0.42, dur: 0.6, peak: 0.4 }, // C6 — resonansi penutup
    ],
    1.2,
    volume
  )
}

/**
 * Pilih jenis suara untuk notifikasi (type + judul) — DIPAKAI BERSAMA
 * popup host & bell pelanggan agar mapping konsisten di semua kanal.
 * Notifikasi pembayaran "sudah dibayar" (konfirmasi pembayaran pelanggan
 * ke admin "MENUNGGU VERIFIKASI" dan hasil verifikasi "Disetujui" ke
 * pelanggan) memakai LONCENG MP3 custom owner (Task 174). "Ditolak" BUKAN
 * kabar sudah dibayar — tetap nada generik.
 */
export function notifSoundKindFor(type: string, title?: string): NotifSoundKind {
  if (type === 'payment') {
    const t = (title || '').toLowerCase()
    if (t.indexOf('ditolak') !== -1) return 'info'
    return 'payment'
  }
  if (type === 'registration') return 'registration'
  if (type === 'subscription') return 'subscription'
  return 'info'
}

/**
 * Play a short notification chime. `kind` memilih pola nada sesuai jenis
 * notifikasi. Safe to call multiple times — silently fails if audio unavailable.
 * Volume mengikuti setelan perangkat (getNotifVolume).
 */
export function playNotifSound(kind: NotifSoundKind = 'info'): void {
  const volume = getNotifVolume()
  if (volume <= 0) return // volume 0 = senyap

  if (kind === 'payment') {
    // Task 174: MP3 lonceng custom owner utk notifikasi "sudah dibayar".
    // playPaymentBellFile selalu true bila elemen audio bisa dibuat; bila
    // play() ditolak autoplay policy / file gagal, fallback nada sintesis
    // dijalankan dari dalam catch-nya.
    if (playPaymentBellFile(volume)) return
    playPaymentBellTones(volume)
    return
  }

  const ctx = getCtx()
  if (!ctx) return

  try {
    if (kind === 'registration') {
      // RINGTONE PENDAFTARAN AKUN BARU — SINGKAT ±1.5 detik (ala notifikasi
      // WhatsApp): lonceng naik cepat E6 → G6 → C7 + penutup lembut C6.
      // Terdengar jelas & berbeda dari notifikasi lain, tidak mengganggu,
      // dan TIDAK diulang (dedupe event dilakukan pemanggil).
      playTones(
        ctx,
        [
          // Lonceng naik cepat (E6 → G6 → C7) — tiga nada bertumpuk halus
          { freq: 1318.51, start: 0.0, dur: 0.32, peak: 0.55 }, // E6
          { freq: 1567.98, start: 0.12, dur: 0.36, peak: 0.5 }, // G6
          { freq: 2093.0, start: 0.24, dur: 0.5, peak: 0.45 }, // C7
          // Penutup lembut — dengung tunggal meluruh pelan
          { freq: 1567.98, start: 0.7, dur: 0.4, peak: 0.3 }, // G6
          { freq: 1046.5, start: 0.85, dur: 0.55, peak: 0.26 }, // C6
        ],
        1.5,
        volume
      )
      return
    }

    if (kind === 'subscription') {
      // Pengingat langganan: tiga nada turun lembut (beda jelas dari pendaftaran)
      playTones(
        ctx,
        [
          { freq: 659.25, start: 0.0, dur: 0.32, peak: 0.55 }, // E5
          { freq: 523.25, start: 0.22, dur: 0.32, peak: 0.5 }, // C5
          { freq: 392.0, start: 0.44, dur: 0.45, peak: 0.45 }, // G4
        ],
        1.05,
        volume
      )
      return
    }

    if (kind === 'security') {
      // Peringatan keamanan: alarm ganda cepat B5 ↔ G5 — terdengar tegas,
      // jelas berbeda dari notifikasi biasa agar langsung diperhatikan.
      playTones(
        ctx,
        [
          { freq: 987.77, start: 0.0, dur: 0.16, peak: 0.6 }, // B5
          { freq: 783.99, start: 0.18, dur: 0.16, peak: 0.55 }, // G5
          { freq: 987.77, start: 0.36, dur: 0.16, peak: 0.6 }, // B5
          { freq: 783.99, start: 0.54, dur: 0.3, peak: 0.5 }, // G5 (panjang penutup)
        ],
        0.95,
        volume
      )
      return
    }

    // info: dua nada naik (kompatibel versi lama)
    playTones(
      ctx,
      [
        { freq: 880, start: 0.0, dur: 0.5, peak: 0.6 }, // A5-ish bell (kompatibel 880 lama)
        { freq: 659.25, start: 0.18, dur: 0.55, peak: 0.5 }, // G5-ish (kompatibel lama)
      ],
      0.9,
      volume
    )
  } catch {
    // silent fail — audio not critical
  }
}

/**
 * "Unlock" audio on first user interaction (required by browsers for autoplay).
 * Call once on app mount; listens for first click/keydown to resume AudioContext.
 */
let unlocked = false
export function unlockAudioOnInteraction(): void {
  if (typeof window === 'undefined' || unlocked) return
  unlocked = true
  const resume = () => {
    const ctx = getCtx()
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    window.removeEventListener('click', resume)
    window.removeEventListener('keydown', resume)
    window.removeEventListener('touchstart', resume)
  }
  window.addEventListener('click', resume, { once: true })
  window.addEventListener('keydown', resume, { once: true })
  window.addEventListener('touchstart', resume, { once: true })
}
