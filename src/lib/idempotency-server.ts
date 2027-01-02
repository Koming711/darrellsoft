// ---------------------------------------------------------------------------
// Idempotensi server-side untuk sinkronisasi offline (v338).
//
// Klien (lib/offline-queue.ts) mengirim header `x-idempotency-key` pada SETIAP
// retry entri antrian yang sama. Route inti keuangan/stok memanggil:
//   const dup = await checkIdempotentDuplicate(request); if (dup) return dup
// di awal handler POST, dan
//   await rememberIdempotencyKey(request, userId)
// tepat SETELAH create utama sukses. Dengan begitu:
// - Retry karena "respons hilang setelah commit"  → dijawab dedup 200 tanpa
//   membuat data ganda.
// - Retry karena validasi 400 (data belum pernah tersimpan) → kunci belum
//   pernah dicatat → eksekusi normal.
// FAIL-OPEN: kegagalan apa pun (tabel belum dimigrasi, DB error) TIDAK BOLEH
// menggagalkan request — alur normal tetap jalan.
// ---------------------------------------------------------------------------
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

/** Respon dedup untuk kunci yang sudah pernah tersimpan sukses. Null = bukan duplikat / gagal cek (fail-open). */
export async function checkIdempotentDuplicate(request: Request): Promise<NextResponse | null> {
  try {
    const key = request.headers.get('x-idempotency-key')
    if (!key) return null
    const existing = await db.syncIdempotencyKey.findUnique({ where: { key }, select: { key: true } })
    if (!existing) return null
    return NextResponse.json(
      {
        ok: true,
        duplicate: true,
        offlineDedup: true,
        message: 'Transaksi ini sudah pernah tersimpan sebelumnya (kunci idempotensi sama) — tidak dibuat ganda.',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return null // fail-open: tabel belum ada / DB error → biarkan route normal
  }
}

/** Catat kunci SETELAH create utama sukses. Jangan pernah melempar error. */
export async function rememberIdempotencyKey(request: Request, userId?: string | null): Promise<void> {
  try {
    const key = request.headers.get('x-idempotency-key')
    if (!key) return
    let url = ''
    try { url = new URL(request.url).pathname } catch { /* ignore */ }
    await db.syncIdempotencyKey.create({ data: { key, userId: userId ?? null, url } })
    // Hemat ukuran tabel: ±1% request memicu pembersihan entri > 45 hari
    if (Math.random() < 0.01) {
      const cutoff = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000)
      await db.syncIdempotencyKey.deleteMany({ where: { createdAt: { lt: cutoff } } })
    }
  } catch {
    // fail-open: dedup adalah pengaman, bukan jalur kritis
  }
}
