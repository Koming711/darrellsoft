/**
 * Notification sound utility — uses Web Audio API to generate short chimes.
 * No external audio file needed (works offline, PWA-friendly).
 *
 * Suara berbeda per jenis notifikasi:
 *  - 'registration' : RINGTONE pendaftaran akun baru (3–4 dtk) — arpeggio
 *                     lonceng naik 2 frasa + penutup lembut. Jelas tapi tidak
 *                     berlebihan, TIDAK berulang untuk notifikasi yang sama
 *                     (dedupe dilakukan pemanggil).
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

export type NotifSoundKind = 'registration' | 'subscription' | 'security' | 'info'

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

/**
 * Play a short notification chime. `kind` memilih pola nada sesuai jenis
 * notifikasi. Safe to call multiple times — silently fails if audio unavailable.
 * Volume mengikuti setelan perangkat (getNotifVolume).
 */
export function playNotifSound(kind: NotifSoundKind = 'info'): void {
  const ctx = getCtx()
  if (!ctx) return
  const volume = getNotifVolume()
  if (volume <= 0) return // volume 0 = senyap

  try {
    if (kind === 'registration') {
      // RINGTONE PENDAFTARAN AKUN BARU — durasi ±3.8 detik (sesuai ketentuan
      // 3–5 dtk). Dua frasa arpeggio lonceng naik + penutup lembut: terdengar
      // jelas & berbeda dari notifikasi lain, tapi tidak berlebihan dan
      // TIDAK diulang (dedupe event dilakukan pemanggil).
      playTones(
        ctx,
        [
          // Frasa 1 — naik (E6 → G6 → C7)
          { freq: 1318.51, start: 0.0, dur: 0.42, peak: 0.5 }, // E6
          { freq: 1567.98, start: 0.2, dur: 0.5, peak: 0.45 }, // G6
          { freq: 2093.0, start: 0.4, dur: 0.6, peak: 0.4 }, // C7
          // Frasa 2 — balasan lembut (G6 → E6 → C6)
          { freq: 1567.98, start: 1.3, dur: 0.5, peak: 0.4 }, // G6
          { freq: 1318.51, start: 1.5, dur: 0.55, peak: 0.36 }, // E6
          { freq: 1046.5, start: 1.7, dur: 0.7, peak: 0.32 }, // C6
          // Penutup — dengung lonceng tunggal yang meluruh pelan
          { freq: 1567.98, start: 2.7, dur: 1.0, peak: 0.3 }, // G6
          { freq: 1046.5, start: 2.9, dur: 1.2, peak: 0.26 }, // C6
        ],
        4.0,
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
