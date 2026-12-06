/**
 * Idempotency Ledger (spesifikasi F/G) — cegah duplikasi transaksi saat
 * sinkronisasi offline diulang.
 *
 * Alur:
 * - Antrian offline (lib/offline-queue.ts) menyertakan header
 *   `x-idempotency-key` (UUID, SAMA untuk semua retry satu entri).
 * - POST/PUT/PATCH/DELETE ke rute data keuangan/nomor-dokumen (invoice,
 *   surat jalan, PO, biaya, stock) dipangkus `withIdempotency`:
 *   1. Pre-check: kunci sudah pernah dicatat → rute TIDAK diproses ulang;
      balik 200 { ok, idempotentReplay } → antrian aman menghapus entri.
 *   2. Setelah rute selesai SUKSES (2xx) → kunci dicatat (record-after —
 *      kegagalan 5xx tidak membakar kunci, retry tetap boleh memproses).
 *
 * Jendela duplikat yang tersisa: crash di antara "proses sukses" dan
 * "catat kunci" (< milidetik, satu statement DB) — jauh lebih kecil dibanding
 * risiko duplikasi tanpa guard sama sekali.
 *
 * Penyimpanan: tabel `IdempotencyKey` (ledger khusus, BUKAN tabel Setting)
 * — tidak menyentuh data pengguna; retensi 7 hari (bookkeeping server,
 * bukan cache klien).
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

const IDEM_RETAIN_MS = 7 * 24 * 60 * 60 * 1000

/** Ambil kunci ledger dari header x-idempotency-key (null bila tidak ada). */
function ledgerKey(request: NextRequest): string | null {
  const raw = request.headers.get('x-idempotency-key')
  if (!raw) return null
  return `idem:${raw.slice(0, 100)}`
}

/** Pre-check: kunci sudah pernah sukses diproses? → balas replay standar. */
export async function idempotencyPreCheck(request: NextRequest): Promise<NextResponse | null> {
  const key = ledgerKey(request)
  if (!key) return null
  try {
    const row = await db.idempotencyKey.findUnique({ where: { key } })
    if (!row) return null
    if (Date.now() - new Date(row.at).getTime() > IDEM_RETAIN_MS) return null // kedaluwarsa → boleh proses ulang
    return NextResponse.json(
      { ok: true, idempotentReplay: true, duplicate: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return null // fail-open: ledger gagal → proses seperti biasa
  }
}

/** Catat kunci SETELAH proses sukses (dipanggil otomatis oleh withIdempotency). */
async function markIdempotencyDone(request: NextRequest): Promise<void> {
  const key = ledgerKey(request)
  if (!key) return
  try {
    await db.idempotencyKey.upsert({
      where: { key },
      create: { key },
      update: { at: new Date() },
    })
    // Retensi bookkeeping (bukan cache user): 1/20 peluang sapu kunci lama.
    if (Math.random() < 0.05) {
      const cutoff = new Date(Date.now() - IDEM_RETAIN_MS)
      await db.idempotencyKey.deleteMany({ where: { at: { lt: cutoff } } })
    }
  } catch {
    // Ledger gagal menulis → tidak boleh menggagalkan transaksi utama.
  }
}

/**
 * Pangkus handler POST/PUT/PATCH/DELETE dgn guard idempotensi.
 * - Header tanpa x-idempotency-key (submit online normal) → lewat apa adanya.
 * - Kunci sudah ada → balas 200 replay TANPA memproses ulang (nol duplikat).
 * - Handler sukses (2xx) → kunci dicatat.
 */
export async function withIdempotency(
  request: NextRequest,
  handler: () => Promise<NextResponse>
): Promise<NextResponse> {
  const dupRes = await idempotencyPreCheck(request)
  if (dupRes) return dupRes
  const res = await handler()
  if (res.ok) await markIdempotencyDone(request)
  return res
}
