/**
 * Sanitasi data mentah sebelum ditulis ke file backup Excel/JSON.
 *
 * LATAR BELAKANG BUG (permintaan owner): "coba cek download worksheet kenapa
 * besar? sampai 322mb" — file backup Excel (backup-user, auto-backup,
 * backup riwayat/master) membengkak ratusan MB karena kolom FOTO disertakan
 * apa adanya di sheet "Data_...":
 * - RiwayatCetakan.photoUrl  (foto pekerjaan, base64 data URL JPEG ≤300KB)
 * - RiwayatPotongKertas.photoUrl (foto pekerjaan potong kertas)
 * Setiap baris berfoto menambah ±300-400KB data base64 yang SULIT DIKOMPRES
 * (zip hampir tak mengecilkan base64 JPEG) → ratusan baris berfoto = file
 * backup ratusan MB (owner mengalami 322MB). Sel Excel juga punya batas
 * 32.767 karakter — data URL foto selalu melampaui batas itu.
 *
 * SOLUSI: buang kolom photoUrl dari baris mentah SEBELUM ditulis ke sheet
 * "Data_..." dan sebelum salinan JSON disimpan ke tabel BackupFile — pola
 * SAMA dengan backup harga-per-customer yang sudah lebih dulu mengecualikan
 * photoUrl ("photoUrl TIDAK ikut di-backup ... batas sel Excel").
 * Konsekuensi (sengaja & konsisten dgn precedent tsb): foto tidak ikut
 * ter-restore dari backup — restore-cast mengisi field opsional yang hilang
 * dgn null sehingga restore tetap aman.
 */

/** Kolom foto ber-base64 yang dibuang dari backup. */
const HEAVY_PHOTO_KEYS = ['photoUrl'] as const

/**
 * Kembalikan salinan baris TANPA kolom foto berat (photoUrl).
 * Baris tanpa kolom tersebut dikembalikan apa adanya (tanpa salinan) —
 * murah untuk dump ribuan baris.
 */
export function stripHeavyPhotoFields<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    let hasPhoto = false
    for (const k of HEAVY_PHOTO_KEYS) {
      if (k in row) {
        hasPhoto = true
        break
      }
    }
    if (!hasPhoto) return row
    const copy = { ...row }
    for (const k of HEAVY_PHOTO_KEYS) delete copy[k]
    return copy
  })
}
