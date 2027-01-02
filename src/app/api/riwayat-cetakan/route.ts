import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter, requireAuth , requireGroupMenu } from '@/lib/server-auth'
import { generateHitungCetakanNumber, previewHitungCetakanNumber } from '@/lib/doc-number'
import { validatePhotoDataUrl } from '@/lib/image-compress'
import { extractPkSource } from '@/lib/potong-sync'
import { checkIdempotentDuplicate, rememberIdempotencyKey } from '@/lib/idempotency-server'

export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
    const dataFilter = await getDataFilter(user)
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const preview = searchParams.get('preview')

    // Preview next number
    if (preview === 'next-number') {
      const nextNumber = await previewHitungCetakanNumber(dataFilter)
      return NextResponse.json({ nextNumber })
    }

    // If an ID is provided, fetch a single specific record
    if (id) {
      const riwayat = await db.riwayatCetakan.findFirst({
        where: { id, ...dataFilter }
      })
      if (!riwayat) {
        return NextResponse.json({ error: 'Riwayat not found' }, { status: 404 })
      }
      return NextResponse.json(riwayat)
    }

    // Otherwise fetch all records
    // Urut per TANGGAL TERAKHIR DISIMPAN (updatedAt): riwayat yang baru DIEDIT
    // & disimpan otomatis naik ke ATAS tabel (nomor HC tetap, tanggal berubah
    // jadi tgl edit). Data yang belum pernah diedit: updatedAt == createdAt,
    // jadi urutannya tetap terbaru-di-atas seperti sebelumnya.
    const riwayat = await db.riwayatCetakan.findMany({
      where: dataFilter,
      orderBy: { updatedAt: 'desc' }
    })
    // Lampirkan nomor Potong Kertas yang terhubung (kolom "No PK" di halaman
    // riwayat hitung cetakan): pkRiwayatId → RiwayatPotongKertas.nomorUrut.
    const pkIds = Array.from(
      new Set(riwayat.map((r) => r.pkRiwayatId).filter((v): v is string => !!v))
    )
    const pkNomorById = new Map<string, string>()
    if (pkIds.length > 0) {
      const pks = await db.riwayatPotongKertas.findMany({
        where: { id: { in: pkIds } },
        select: { id: true, nomorUrut: true },
      })
      for (const p of pks) pkNomorById.set(p.id, p.nomorUrut)
    }
    return NextResponse.json(
      riwayat.map((r) => ({
        ...r,
        pkNomor: r.pkRiwayatId ? pkNomorById.get(r.pkRiwayatId) ?? null : null,
      }))
    )
  } catch (error) {
    console.error('Error fetching riwayat cetakan:', error)
    return NextResponse.json({ error: 'Failed to fetch riwayat' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const authErr = requireAuth(request)
    if (authErr) return authErr

    // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
    const menuErr = await requireGroupMenu(request, 'hitung-cetakan')
    if (menuErr) return menuErr
    const user = getServerUser(request)!

    // v338 IDEMPOTENSI OFFLINE: kunci yang sudah pernah tersimpan sukses
    // dijawab dedup tanpa membuat data ganda (fail-open).
    const __idemDup = await checkIdempotentDuplicate(request)
    if (__idemDup) return __idemDup

    const body = await request.json()

    // Generate sequential number (never reuses deleted numbers)
    const dataFilter = await getDataFilter(user)
    const nomorUrut = await generateHitungCetakanNumber(dataFilter)

    // === SINKRONISASI PERMANEN PK ↔ HC: saat HC pertama kali disimpan dengan
    // link riwayat Potong Kertas, catat snapshot sumber + status 'synced'
    // agar perubahan PK berikutnya terdeteksi (satu pekerjaan = satu relasi).
    const pkId: string | null = typeof body.pkRiwayatId === 'string' && body.pkRiwayatId ? body.pkRiwayatId : null
    let pkSyncFields: {
      pkSyncStatus: string
      pkLastSyncedAt: Date
      pkSourceSnapshot: string
    } | null = null
    if (pkId) {
      const pk = await db.riwayatPotongKertas.findFirst({ where: { id: pkId, ...dataFilter } })
      if (pk) {
        pkSyncFields = {
          pkSyncStatus: 'synced',
          pkLastSyncedAt: new Date(),
          pkSourceSnapshot: JSON.stringify(extractPkSource(pk)),
        }
      }
    }

    const riwayat = await db.riwayatCetakan.create({
      data: {
        nomorUrut,
        type: body.type || 'hitung_cetakan',
        printName: body.printName || '',
        customerName: body.customerName || '',
        namaSuplier: body.namaSuplier || '',
        paperName: body.paperName || '',
        paperGrammage: body.paperGrammage || '0',
        paperLength: body.paperLength || '',
        paperWidth: body.paperWidth || '',
        cutWidth: body.cutWidth || '',
        cutHeight: body.cutHeight || '',
        quantity: body.quantity || '',
        jumlahPesanan: body.jumlahPesanan || '',
        berapaMata: body.berapaMata || '',
        bbs: body.bbs === true,
        bbk: body.bbk === true,
        setelanKertas: body.setelanKertas || '',
        warna: body.warna || '',
        warnaKhusus: body.warnaKhusus || '',
        machineName: body.machineName || '',
        hargaPlat: body.hargaPlat || 0,
        ongkosCetak: body.ongkosCetak || 0,
        ongkosCetakDetail: body.ongkosCetakDetail || '',
        machineName2: body.machineName2 || '',
        warna2: body.warna2 || '',
        warnaKhusus2: body.warnaKhusus2 || '',
        hargaPlat2: body.hargaPlat2 || 0,
        ongkosCetak2: body.ongkosCetak2 || 0,
        ongkosCetak2Detail: body.ongkosCetak2Detail || '',
        totalPaperPrice: body.totalPaperPrice || 0,
        pricePerSheet: body.pricePerSheet || 0,
        finishingNames: body.finishingNames || '',
        finishingBreakdown: body.finishingBreakdown || '',
        finishingCost: body.finishingCost || 0,
        packingCost: body.packingCost || 0,
        shippingCost: body.shippingCost || 0,
        otherCost: body.otherCost || 0,
        otherCost2: body.otherCost2 || 0,
        otherCostLabel: body.otherCostLabel || '',
        otherCostLabel2: body.otherCostLabel2 || '',
        glueCost: body.glueCost || 0,
        glueBorongan: body.glueBorongan || 0,
        glueLengthCm: body.glueLengthCm || '',
        glueCostPerCm: body.glueCostPerCm || '',
        subTotal: body.subTotal || 0,
        profitPercent: body.profitPercent || 0,
        profitAmount: body.profitAmount || 0,
        grandTotal: body.grandTotal || 0,
        // Tabel Simulasi Cepat: JSON array [{jumlah,profit,sheets,modal,modalPcs,jual,jualPcs}]
        simulasiCepat: typeof body.simulasiCepat === 'string' ? body.simulasiCepat.slice(0, 50000) : '',
        pkRiwayatId: pkId,
        ...(pkSyncFields || {}),
        photoUrl: validatePhotoDataUrl(body.photoUrl),
        userId: user?.id || null,
      }
    })

    // v338: kunci dicatat SETELAH create utama sukses — retry dedup aman.
    await rememberIdempotencyKey(request, user?.id)

    return NextResponse.json(riwayat, { status: 201 })
  } catch (error) {
    console.error('Error creating riwayat cetakan:', error)
    return NextResponse.json({ error: 'Failed to save riwayat' }, { status: 500 })
  }
}
