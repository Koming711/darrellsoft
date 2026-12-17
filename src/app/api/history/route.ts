import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getServerUser, getDataFilter, requireAuth , requireGroupMenu } from '@/lib/server-auth';
import { emitDataChange } from '@/lib/realtime-data';
import { generateDocumentHistoryNumber, previewDocumentHistoryNumber } from '@/lib/doc-number';

// Prefix mapping for doc types
const DOC_PREFIX: Record<string, 'INV' | 'PEL' | 'PO' | 'SJ' | 'SPK'> = {
  'invoice': 'INV',
  'invoice-pelunasan': 'PEL',
  'purchase-order': 'PO',
  'surat-jalan': 'SJ',
  'spk': 'SPK',
};

// ============================================================
// Payload daftar RINGAN — buang media berat (base64) dari dataJson.
//
// dataJson tiap dokumen menyimpan snapshot company (termasuk LOGO base64,
// file s.d. 500KB) dan buktiPembayaran (foto s.d. ~300KB). GET list mengirim
// hingga 100 dokumen sekaligus → tanpa strip, satu kali buka riwayat bisa
// memindahkan puluhan MB; di jaringan mobile halaman riwayat invoice terasa
// sangat lama "Memuat data…". Daftar riwayat tidak pernah menampilkan gambar
// — gambar hanya dibutuhkan halaman Detail/Editor yang selalu memuat dokumen
// PENUH via GET /api/history/[id] (tanpa strip).
//
// PENTING untuk konsumen list: dataJson hasil GET list TIDAK boleh ditulis
// balik utuh (PUT /api/history/[id]) — logo/bukti akan hilang. Alur yang
// memutasi dokumen WAJIB memuat ulang dokumen penuh by ID dulu (lihat
// tandaiLunasEntry & handleBatalLunas di halaman Invoice, Tandai Lunas
// Piutang/Hutang Dagang, editor pelunasan, edit laporan penjualan).
// ============================================================
const HEAVY_DATA_URL_MIN_LENGTH = 1000

function stripHeavyMedia(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value.startsWith('data:') && value.length > HEAVY_DATA_URL_MIN_LENGTH ? '' : value;
  }
  if (depth >= 4) return value;
  if (Array.isArray(value)) return value.map((v) => stripHeavyMedia(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = stripHeavyMedia(v, depth + 1);
    }
    return out;
  }
  return value;
}

/** Terapkan strip ke dataJson satu row (toleran dataJson rusak). */
function lightenHistoryRow<T extends { dataJson: string }>(row: T): T {
  try {
    return { ...row, dataJson: JSON.stringify(stripHeavyMedia(JSON.parse(row.dataJson))) };
  } catch {
    return row;
  }
}

// POST /api/history — Save a document to history (per-user isolation)
export async function POST(req: NextRequest) {
  try {
    const user = getServerUser(req);
    const authErr = requireAuth(req);
    if (authErr) return authErr;

    const body = await req.json();
    const { docType, tanggal, pihakKedua, total, dataJson } = body;

    // RBAC grup: menu mengikuti docType dokumen yang disimpan
    // ('invoice'/'invoice-pelunasan'→invoice, 'purchase-order'→purchase-order,
    //  'surat-jalan'→surat-jalan, selain itu → invoice)
    const MENU_BY_DOC_TYPE: Record<string, string> = {
      'invoice': 'invoice',
      'invoice-pelunasan': 'invoice',
      'purchase-order': 'purchase-order',
      'surat-jalan': 'surat-jalan',
    };
    const menuId = MENU_BY_DOC_TYPE[docType] || 'invoice';
    const menuErr = await requireGroupMenu(req, menuId);
    if (menuErr) return menuErr;

    if (!docType || !dataJson) {
      return NextResponse.json({ error: 'docType, dataJson wajib diisi' }, { status: 400 });
    }

    // Check for duplicate: same docType + same content + SAME DATE (within user's own records)
    // PENTING: tanggal adalah bagian dari fingerprint. Tanpa tanggal, pesanan
    // ulang (repeat order) — customer & item sama di tanggal berbeda — salah
    // dianggap duplikat (409) sehingga invoice baru tidak pernah tersimpan dan
    // tidak muncul di riwayat. Isi sama + tanggal sama = hampir pasti
    // double-submit → tetap ditolak; isi sama + tanggal beda = dokumen sah.
    const parsed = JSON.parse(dataJson);
    const items = parsed.items || [];
    const client = parsed.client || parsed.penerima || parsed.pemasok || {};
    const pihakNama = client.nama || pihakKedua || '-';
    const docTanggal = tanggal || parsed.tanggal || '';

    // Build a content-based fingerprint (without nomor — same content = duplicate)
    const itemFingerprint = items.map((it: any) =>
      `${it.deskripsi || ''}|${it.qty || 0}|${it.harga || 0}`
    ).join(';;');

    const fingerprint = `${docType}||${pihakNama}||${docTanggal}||${itemFingerprint}`;

    // Only check THIS user's records for duplicates (exclude sampah —
    // a soft-deleted document must not block re-creating the same content)
    const dataFilter = await getDataFilter(user);
    const existingRecords = await db.documentHistory.findMany({
      where: { docType, deletedAt: null, ...dataFilter },
    });

    for (const existing of existingRecords) {
      try {
        const existParsed = JSON.parse(existing.dataJson);
        const existItems = existParsed.items || [];
        const existClient = existParsed.client || existParsed.penerima || existParsed.pemasok || {};
        const existPihakNama = existClient.nama || existing.pihakKedua || '-';
        const existTanggal = existing.tanggal || existParsed.tanggal || '';
        const existFingerprint = `${existing.docType}||${existPihakNama}||${existTanggal}||${existItems.map((it: any) =>
          `${it.deskripsi || ''}|${it.qty || 0}|${it.harga || 0}`
        ).join(';;')}`;

        if (fingerprint === existFingerprint) {
          return NextResponse.json({ error: 'Dokumen dengan isi yang sama pada tanggal yang sama sudah ada di riwayat.', duplicate: true, id: existing.id }, { status: 409 });
        }
      } catch {
        // If parsing fails for this record, skip and check next
      }
    }

    // Generate sequential number server-side (format: INV/MM/YYYY/0001)
    // If a customNomor is provided, use it instead of auto-generating
    const prefix = DOC_PREFIX[docType];
    const nomor = body.customNomor
      ? body.customNomor
      : prefix
        ? await generateDocumentHistoryNumber(prefix, docType, dataFilter)
        : (body.nomor || '-');

    // Also update the nomor inside dataJson so loaded documents show the correct number
    if (prefix && parsed.nomor !== nomor) {
      parsed.nomor = nomor;
    }

    const history = await db.documentHistory.create({
      data: {
        docType,
        nomor,
        tanggal: tanggal || '',
        pihakKedua: pihakKedua || '-',
        total: total || '-',
        dataJson: JSON.stringify(parsed),
        userId: user!.id,
      },
    });

    emitDataChange(['invoice'], user);

    return NextResponse.json({ success: true, id: history.id, nomor });
  } catch (error) {
    console.error('Error saving document history:', error);
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 });
  }
}

// GET /api/history?docType=invoice&startDate=2024-01-01&endDate=2024-12-31 — List history by document type (per-user isolation)
// GET /api/history?preview=next-number&docType=invoice — Preview next sequential number
export async function GET(req: NextRequest) {
  try {
    const user = getServerUser(req);
    const authErr = requireAuth(req);
    if (authErr) return authErr;

    const { searchParams } = new URL(req.url);
    const docType = searchParams.get('docType');

    // Preview next number
    const preview = searchParams.get('preview');
    if (preview === 'next-number') {
      if (!docType) {
        return NextResponse.json({ error: 'docType wajib diisi' }, { status: 400 });
      }
      const prefix = DOC_PREFIX[docType];
      if (!prefix) {
        return NextResponse.json({ error: 'Unknown docType' }, { status: 400 });
      }
      const dataFilter = await getDataFilter(user);
      const nextNumber = await previewDocumentHistoryNumber(prefix, docType, dataFilter);
      return NextResponse.json({ nextNumber });
    }

    // Sampah mode: ?deleted=1 lists ONLY soft-deleted entries (docType optional).
    // Default (without deleted param) lists only LIVE (not deleted) entries.
    const deletedParam = searchParams.get('deleted');
    const showDeleted = deletedParam === '1';

    if (!docType && !showDeleted) {
      return NextResponse.json({ error: 'docType wajib diisi' }, { status: 400 });
    }

    const startDateStr = searchParams.get('startDate');
    const endDateStr = searchParams.get('endDate');

    // Strict per-user isolation: every account only sees their own data.
    // No admin override — account A cannot see account B's data, and vice versa.
    const dataFilter = await getDataFilter(user);

    // Build date filter
    const dateFilter: Record<string, Date> = {};
    if (startDateStr) {
      const start = new Date(startDateStr);
      start.setHours(0, 0, 0, 0);
      dateFilter.gte = start;
    }
    if (endDateStr) {
      const end = new Date(endDateStr);
      end.setHours(23, 59, 59, 999);
      dateFilter.lte = end;
    }

    const where: Record<string, unknown> = { ...dataFilter };
    if (docType) where.docType = docType;
    // Sampah vs live isolation
    if (showDeleted) {
      where.deletedAt = { not: null };
    } else {
      where.deletedAt = null;
    }
    if (Object.keys(dateFilter).length > 0) {
      where.createdAt = dateFilter;
    }

    const history = await db.documentHistory.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Payload daftar ringan: logo/bukti base64 di-strip (lihat catatan di atas).
    // Dokumen penuh (dgn logo & bukti) hanya via GET /api/history/[id].
    return NextResponse.json({ success: true, data: history.map(lightenHistoryRow) });
  } catch (error) {
    console.error('Error fetching document history:', error);
    return NextResponse.json({ error: 'Gagal mengambil data' }, { status: 500 });
  }
}
