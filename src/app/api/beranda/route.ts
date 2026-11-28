import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getServerUser, getDataFilter , requireGroupMenu } from '@/lib/server-auth'
import { accountExpiryStatus, INVOICE_STATUS } from '@/lib/subscription'

/**
 * GET /api/beranda — agregat data untuk halaman Beranda (/pembukaan).
 * Isolasi per-user via getDataFilter (superadmin/admin melihat semua).
 *
 * Response:
 * {
 *   user: { name, role },
 *   stats: { totalPenjualan, totalPiutang, invoiceBelumLunas, totalPelanggan },
 *   chart: [{ tanggal: 'YYYY-MM-DD', label: 'Sen', penjualan, pembayaran }], // 14 hari
 *   recent: [{ id, number, date, customerName, total, type, status, dueDate, data }],
 *   due:    [{ id, number, date, customerName, total, sisa, dueDate, data }],
 *   piutang:[{ id, number, customerName, date, sisa, dueDate, overdue, overdueDays, data }], // SEMUA invoice belum lunas
 *   // --- Field tambahan Task 30 (desain beranda dari arsip) ---
 *   cards: { revenue, invoiceCount, paidThisMonth, unpaidTotal, unpaidCount,
 *            margin, expenseThisMonth, dueSoonCount },
 *   status: { lunas, belum, jatuhTempo },      // invoice bulan ini (donut)
 *   monthly: [{ label: 'Jan', value }],        // 6 bulan terakhir
 *   daily: [{ label: 'Sen', value }],          // 14 hari (nilai invoice/hari)
 *   topCustomers: [{ name, count, total }],    // bulan ini, top 5
 *   topItems: [{ name, qty, unit, total }],    // bulan ini, top 5
 *   ops: { sjCount, poCount },                 // dokumen dibuat bulan ini
 *   dueSoon: [{ id, number, customerName, sisa, dueDate, overdue, overdueDays, data }]
 * }
 *
 * Rumus margin (selaras laporan rugi-laba):
 *   per item: (harga − modal snapshot) × qty; fallback invoice lama tanpa
 *   snapshot modal → pakai uangCapek; tidak ada keduanya → 0.
 */
export async function GET(request: NextRequest) {
  try {
    const user = getServerUser(request)
  // RBAC grup: anggota grup hanya boleh mengakses menu yang diizinkan Owner
  const menuErr = await requireGroupMenu(request, 'pembukaan')
  if (menuErr) return menuErr

    const dataFilter = await getDataFilter(user)

    const invFilter = { docType: 'invoice', deletedAt: null, ...dataFilter }
    const pelFilter = { docType: 'invoice-pelunasan', deletedAt: null, ...dataFilter }

    const [invoices, pelunasan, pelangganCount, userInfo, calonInfo] = await Promise.all([
      db.documentHistory.findMany({
        where: invFilter,
        orderBy: { createdAt: 'desc' },
        select: { id: true, nomor: true, tanggal: true, pihakKedua: true, dataJson: true, createdAt: true },
      }),
      db.documentHistory.findMany({
        where: pelFilter,
        orderBy: { createdAt: 'desc' },
        select: { id: true, nomor: true, pihakKedua: true, dataJson: true, createdAt: true },
      }),
      db.customer.count({ where: dataFilter }),
      user?.id
        ? db.pengguna.findUnique({ where: { id: user.id }, select: { namaLengkap: true, role: true, validUntil: true } })
        : Promise.resolve(null),
      // Akun demo (CalonPembeli dari checkout) tidak ada di tabel Pengguna —
      // ambil nama asli dari CalonPembeli agar sapaan beranda tetap personal
      user?.id
        ? db.calonPembeli.findUnique({ where: { id: user.id }, select: { nama: true, role: true, expiredDate: true } })
        : Promise.resolve(null),
    ])

    // ===== Indikator langganan akun sendiri (Task 103) =====
    // PERMINTAAN OWNER: beranda harus menampilkan tanda yang JELAS saat
    // langganan berakhir / hampir berakhir.
    // PERMINTAAN OWNER (Task 109): tanggal expired yang tampil di Beranda HARUS
    // SAMA dgn halaman "Langganan Saya" — sumber benar = endDate langganan
    // (CustomerSubscription.endDate). Akun yg aktif sebelum fix Task 104 punya
    // validUntil akun = endDate + 7 hari masa tenggang, sehingga Beranda pernah
    // tampil +7 hari dari tgl di Langganan Saya. Kini: endDate langganan jadi
    // acuan (status + sisa hari + tanggal tampil); fallback ke batas login akun
    // (Pengguna.validUntil / CalonPembeli.expiredDate) hanya bila endDate kosong.
    const validUntilRaw = userInfo?.validUntil ?? calonInfo?.expiredDate ?? null
    // Nama paket akun sendiri (bila ada langganan) untuk konteks banner
    const subSaya = user?.id
      ? await db.customerSubscription.findUnique({
          where: { userId: user.id },
          select: { status: true, endDate: true, plan: { select: { name: true } } },
        })
      : null
    const expiryRef = subSaya?.endDate ?? validUntilRaw
    const expiry = accountExpiryStatus(expiryRef)
    // PERMINTAAN OWNER (Task 107): nama paket yang dipilih harus tampil di beranda
    // juga selagi MENUNGGU VERIFIKASI — utk pendaftar baru sub.planId masih null
    // (baru diset saat approval), jadi fallback ke nama paket di tagihan terbuka.
    let displayPlanName = subSaya?.plan?.name ?? null
    if (user?.id && !displayPlanName) {
      const openSubInv = await db.subscriptionInvoice.findFirst({
        where: {
          userId: user.id,
          status: { in: [INVOICE_STATUS.MENUNGGU_PEMBAYARAN, INVOICE_STATUS.MENUNGGU_VERIFIKASI] },
        },
        orderBy: { createdAt: 'desc' },
        select: { planName: true },
      })
      if (openSubInv?.planName) displayPlanName = openSubInv.planName
    }
    const langgananSaya = user?.id
      ? {
          status: expiry.status,
          accountValidUntil:
            validUntilRaw && !Number.isNaN(new Date(validUntilRaw).getTime())
              ? new Date(validUntilRaw).toISOString()
              : null,
          // Tanggal berakhir LANGGANAN (Task 109) — sama dgn "Tanggal Berakhir"
          // di halaman Langganan Saya; dipakai Beranda sbg tanggal expired utama
          subscriptionEndDate:
            subSaya?.endDate && !Number.isNaN(new Date(subSaya.endDate).getTime())
              ? new Date(subSaya.endDate).toISOString()
              : null,
          daysLeft: expiry.daysLeft,
          planName: displayPlanName,
          // Status langganan mentah (belum_aktif = menunggu verifikasi pembayaran,
          // aktif/akan_berakhir/kedaluwarsa/ditangguhkan) — dipakai kotak paket beranda
          subscriptionStatus: subSaya?.status ?? null,
        }
      : null

    // ===== Parse invoice =====
    type ParsedInvoice = {
      id: string
      number: string
      date: string
      customerName: string
      total: number
      type: 'REGULER' | 'DP'
      status: 'LUNAS' | 'BELUM'
      dueDate: string
      dpAmount: number
      sisa: number
      data: Record<string, unknown>
    }
    const parsed: ParsedInvoice[] = []
    for (const inv of invoices) {
      try {
        const d = JSON.parse(inv.dataJson) as Record<string, unknown>
        const items = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : []
        const subtotal = items.reduce((s, it) => s + Number(it.qty ?? 0) * Number(it.harga ?? 0), 0)
        const ppn = Number(d.ppn ?? 0)
        const total = subtotal + subtotal * (ppn / 100)
        const dpAmount =
          d.dpAmount !== undefined && d.dpAmount !== null && Number(d.dpAmount) > 0
            ? Number(d.dpAmount)
            : total * (Number(d.dp ?? 0) / 100)
        const lunas = d.lunas === true
        // Invoice batal tidak dihitung ke ringkasan apa pun
        // (selaras /api/laporan/penjualan: batal ≠ penjualan/piutang)
        if (d.batal === true || d.batal === 'true') continue
        const isDp = dpAmount > 0
        parsed.push({
          id: inv.id,
          number: inv.nomor,
          date: String(d.tanggal ?? inv.tanggal ?? inv.createdAt.toISOString()).slice(0, 10),
          customerName: inv.pihakKedua || String((d.client as Record<string, unknown> | undefined)?.nama ?? '') || '-',
          total: Math.round(total),
          type: isDp ? 'DP' : 'REGULER',
          status: lunas ? 'LUNAS' : 'BELUM',
          dueDate: String(d.tanggalJatuhTempo ?? ''),
          dpAmount: Math.round(dpAmount),
          sisa: Math.max(0, Math.round(total - dpAmount)),
          data: d,
        })
      } catch {
        /* skip rusak */
      }
    }

    // ===== Stats =====
    const totalPenjualan = parsed.reduce((s, p) => s + p.total, 0)
    const totalPiutang = parsed.reduce((s, p) => s + (p.status === 'LUNAS' ? 0 : p.sisa), 0)
    const invoiceBelumLunas = parsed.filter((p) => p.status === 'BELUM').length

    // ===== Chart 14 hari =====
    const days: { tanggal: string; label: string; penjualan: number; pembayaran: number }[] = []
    const byDateSales = new Map<string, number>()
    for (const p of parsed) byDateSales.set(p.date, (byDateSales.get(p.date) ?? 0) + p.total)

    const byDatePay = new Map<string, number>()
    for (const pel of pelunasan) {
      try {
        const d = JSON.parse(pel.dataJson) as Record<string, unknown>
        const tgl = String(d.tanggalPelunasan ?? d.tanggal ?? pel.createdAt.toISOString()).slice(0, 10)
        const items = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : []
        const subtotal = items.reduce((s, it) => s + Number(it.qty ?? 0) * Number(it.harga ?? 0), 0)
        const ppn = Number(d.ppn ?? 0)
        const docTotal = Number(d.originalTotal ?? 0) > 0 ? Number(d.originalTotal) : subtotal + subtotal * (ppn / 100)
        const dpAmount =
          d.dpAmount !== undefined && d.dpAmount !== null && Number(d.dpAmount) > 0
            ? Number(d.dpAmount)
            : docTotal * (Number(d.dp ?? 0) / 100)
        const nominal = Math.max(0, docTotal - dpAmount)
        byDatePay.set(tgl, (byDatePay.get(tgl) ?? 0) + nominal)
      } catch {
        /* skip rusak */
      }
    }

    const now = new Date()
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(d.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      days.push({
        tanggal: key,
        label: d.toLocaleDateString('id-ID', { weekday: 'short' }),
        penjualan: Math.round(byDateSales.get(key) ?? 0),
        pembayaran: Math.round(byDatePay.get(key) ?? 0),
      })
    }

    // ===== Recent invoices (8 terbaru) =====
    const recent = parsed.slice(0, 8).map((p) => ({
      id: p.id,
      number: p.number,
      date: p.date,
      customerName: p.customerName,
      total: p.total,
      type: p.type,
      status: p.status,
      dueDate: p.dueDate,
      data: p.data,
    }))

    // ===== Jatuh tempo: belum lunas + tanggal jatuh tempo sudah lewat/hari ini =====
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const due = parsed
      .filter((p) => p.status === 'BELUM' && p.dueDate && p.dueDate <= todayKey)
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
      .slice(0, 8)
      .map((p) => ({
        id: p.id,
        number: p.number,
        date: p.date,
        customerName: p.customerName,
        total: p.total,
        sisa: p.sisa,
        dueDate: p.dueDate,
        data: p.data,
      }))

    // ===== Task 30: agregasi tambahan untuk beranda baru =====
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` // YYYY-MM
    const monthStartDate = `${monthKey}-01`
    const inThisMonth = (dateStr: string) => Boolean(dateStr) && dateStr.slice(0, 7) === monthKey

    // --- Kartu ringkasan (bulan berjalan) ---
    let revenue = 0
    let invoiceCount = 0
    let margin = 0
    let paidThisMonth = 0
    for (const p of parsed) {
      if (!inThisMonth(p.date)) continue
      invoiceCount++
      revenue += p.total
      // Laba kotor: snapshot modal per item; fallback uangCapek (invoice lama)
      try {
        const d = p.data as Record<string, unknown>
        const items = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : []
        let hpp = 0
        let hasModal = false
        for (const it of items) {
          const m = Number(it.modal ?? NaN)
          if (Number.isFinite(m)) {
            hasModal = true
            hpp += Number(it.qty ?? 0) * m
          }
        }
        // Laba Kotor = Penjualan − Harga Pokok (selaras /api/laporan/rugi-laba);
        // p.total sudah termasuk PPN, hpp dari snapshot modal per item
        if (hasModal) margin += p.total - hpp
        else margin += Number(d.uangCapek ?? 0)
      } catch {
        /* skip */
      }
      // Pembayaran masuk: DP (saat invoice dibuat) + reguler lunas (penuh)
      if (p.type === 'DP') paidThisMonth += p.dpAmount
      else if (p.status === 'LUNAS') paidThisMonth += p.total
    }
    // Pembayaran masuk dari pelunasan bulan ini (invoice bulan lama pun terhitung)
    for (const pel of pelunasan) {
      try {
        const d = JSON.parse(pel.dataJson) as Record<string, unknown>
        const tgl = String(d.tanggalPelunasan ?? d.tanggal ?? '').slice(0, 10)
        if (!inThisMonth(tgl)) continue
        const items = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : []
        const subtotal = items.reduce((s, it) => s + Number(it.qty ?? 0) * Number(it.harga ?? 0), 0)
        const ppn = Number(d.ppn ?? 0)
        const docTotal = Number(d.originalTotal ?? 0) > 0 ? Number(d.originalTotal) : subtotal + subtotal * (ppn / 100)
        const dpAmount =
          d.dpAmount !== undefined && d.dpAmount !== null && Number(d.dpAmount) > 0
            ? Number(d.dpAmount)
            : docTotal * (Number(d.dp ?? 0) / 100)
        paidThisMonth += Math.max(0, docTotal - dpAmount)
      } catch {
        /* skip rusak */
      }
    }

    // Biaya operasional bulan ini (tabel Biaya — selaras modul Biaya Operasional)
    let expenseThisMonth = 0
    try {
      const biayaAgg = await db.biaya.aggregate({
        where: { ...dataFilter, tanggal: { gte: monthStartDate, lte: `${monthKey}-31` } },
        _sum: { jumlah: true },
      })
      expenseThisMonth = biayaAgg._sum.jumlah ?? 0
    } catch {
      /* biaya ops tidak kritikal */
    }

    // --- Donut status invoice bulan ini ---
    const status = { lunas: 0, belum: 0, jatuhTempo: 0 }
    for (const p of parsed) {
      if (!inThisMonth(p.date)) continue
      if (p.status === 'LUNAS') status.lunas++
      else if (p.dueDate && p.dueDate < todayKey) status.jatuhTempo++
      else status.belum++
    }

    // --- Grafik batang: 6 bulan terakhir ---
    const monthly: { label: string; value: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString('id-ID', { month: 'short' })
      let value = 0
      for (const p of parsed) if (p.date.slice(0, 7) === key) value += p.total
      monthly.push({ label, value: Math.round(value) })
    }

    // --- Grafik batang: 14 hari (nilai invoice per hari) ---
    const daily = days.map((d) => ({ label: d.label, value: d.penjualan }))

    // --- Peringkat pelanggan & produk (bulan ini) ---
    const custMap = new Map<string, { name: string; count: number; total: number }>()
    const itemMap = new Map<string, { name: string; qty: number; unit: string; total: number }>()
    for (const p of parsed) {
      if (!inThisMonth(p.date)) continue
      if (p.customerName && p.customerName !== '-') {
        const c = custMap.get(p.customerName) ?? { name: p.customerName, count: 0, total: 0 }
        c.count++
        c.total += p.total
        custMap.set(p.customerName, c)
      }
      try {
        const d = p.data as Record<string, unknown>
        const items = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : []
        for (const it of items) {
          const nama = String(it.deskripsi ?? '').trim()
          if (!nama) continue
          const qty = Number(it.qty ?? 0)
          const harga = Number(it.harga ?? 0)
          const unit = String(it.satuan ?? 'pcs')
          const prev = itemMap.get(nama) ?? { name: nama, qty: 0, unit, total: 0 }
          prev.qty += qty
          prev.total += qty * harga
          itemMap.set(nama, prev)
        }
      } catch {
        /* skip */
      }
    }
    const topCustomers = Array.from(custMap.values()).sort((a, b) => b.total - a.total).slice(0, 5)
    const topItems = Array.from(itemMap.values()).sort((a, b) => b.total - a.total).slice(0, 5)

    // --- Strip operasional: SJ & PO dibuat bulan ini ---
    let sjCount = 0
    let poCount = 0
    try {
      const [sj, po] = await Promise.all([
        db.documentHistory.count({
          where: { docType: 'surat-jalan', deletedAt: null, ...dataFilter, createdAt: { gte: new Date(`${monthStartDate}T00:00:00.000Z`) } },
        }),
        db.documentHistory.count({
          where: { docType: 'purchase-order', deletedAt: null, ...dataFilter, createdAt: { gte: new Date(`${monthStartDate}T00:00:00.000Z`) } },
        }),
      ])
      sjCount = sj
      poCount = po
    } catch {
      /* non-kritikal */
    }

    // --- Pengingat jatuh tempo: belum lunas & tempo ≤ 7 hari (termasuk terlambat) ---
    const dueSoonParsed = parsed
      .filter((p) => {
        if (p.status !== 'BELUM' || !p.dueDate) return false
        const due = new Date(`${p.dueDate}T00:00:00`)
        if (Number.isNaN(due.getTime())) return false
        const limit = new Date(now)
        limit.setDate(limit.getDate() + 7)
        return p.dueDate <= `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, '0')}-${String(limit.getDate()).padStart(2, '0')}`
      })
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))
    const dueSoonCount = dueSoonParsed.length
    const dueSoon = dueSoonParsed.slice(0, 8).map((p) => {
      // Hari keterlambatan: today − tempo (positif = sudah lewat tempo)
      const daysLate = Math.floor(
        (new Date(todayKey + 'T00:00:00').getTime() - new Date(`${p.dueDate}T00:00:00`).getTime()) / 86400000
      )
      return {
        id: p.id,
        number: p.number,
        customerName: p.customerName,
        sisa: p.sisa,
        dueDate: p.dueDate,
        overdue: daysLate > 0,
        overdueDays: Math.max(0, daysLate),
        data: p.data,
      }
    })

    // ===== Daftar piutang: SEMUA invoice belum lunas =====
    // (bukan hanya yang jatuh tempo ≤7 hari — invoice tanpa tanggal jatuh
    //  tempo juga tetap piutang dan harus tampil di beranda)
    const piutang = parsed
      .filter((p) => p.status === 'BELUM')
      .sort((a, b) => {
        // Ada tempo → duluan (paling dekat/terlambat di atas); tanpa tempo di bawah
        if (a.dueDate && b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
        if (a.dueDate) return -1
        if (b.dueDate) return 1
        return a.date < b.date ? 1 : -1
      })
      .slice(0, 50)
      .map((p) => {
        // Hari keterlambatan: today − tempo (positif = sudah lewat tempo)
        const daysLate = p.dueDate
          ? Math.floor(
              (new Date(todayKey + 'T00:00:00').getTime() - new Date(`${p.dueDate}T00:00:00`).getTime()) / 86400000
            )
          : 0
        return {
          id: p.id,
          number: p.number,
          customerName: p.customerName,
          date: p.date,
          sisa: p.sisa,
          dueDate: p.dueDate,
          overdue: daysLate > 0,
          overdueDays: Math.max(0, daysLate),
          data: p.data,
        }
      })

    // ===== Ringkasan grup perusahaan (Dashboard Grup di beranda) =====
    // Owner & anggota grup melihat kotak ringkas: nama, kode, paket, kuota,
    // pemakaian akun, status langganan. User tanpa grup → null (kotak tak tampil).
    // PERMINTAAN OWNER (Task 78): anggota grup melihat DAFTAR ANGGOTA langsung
    // di beranda (tanpa tombol "Lihat Grup") — kirim daftar anggota aktif.
    let grupRingkas: {
      id: string; kode: string; nama: string; peran: string
      paket: string; kuotaAkun: number; terpakai: number; sisa: number
      langgananStatus: string; endDate: string | null
      anggota: { namaLengkap: string; username: string | null; peran: string }[]
    } | null = null
    if (user?.id) {
      try {
        const anggota = await db.grupAnggota.findFirst({
          where: { memberId: user.id, status: { not: 'keluar' } },
          include: { grup: { include: { plan: { select: { name: true, maxAccounts: true } } } } },
        })
        if (anggota) {
          const g = anggota.grup
          const terpakai = await db.grupAnggota.count({ where: { grupId: g.id, status: { not: 'keluar' } } })
          let kuota = g.plan?.maxAccounts ?? 0
          let paketNama = g.plan?.name ?? '-'
          const subOwner0 = g.ownerUserId
            ? await db.customerSubscription.findUnique({
                where: { userId: g.ownerUserId },
                select: { status: true, endDate: true, plan: { select: { name: true, maxAccounts: true } } },
              })
            : null
          if (subOwner0?.plan) { kuota = subOwner0.plan.maxAccounts; paketNama = subOwner0.plan.name }
          if (!kuota) kuota = 1
          // Daftar anggota aktif (semua peran, termasuk Owner) untuk tampilan
          // langsung di beranda — ringan: nama + username + peran saja.
          const anggotaRows = await db.grupAnggota.findMany({
            where: { grupId: g.id, status: { not: 'keluar' } },
            orderBy: [{ peran: 'asc' }, { tanggalGabung: 'asc' }],
            select: { memberId: true, namaLengkap: true, peran: true },
          })
          const akunRows = await db.pengguna.findMany({
            where: { id: { in: anggotaRows.map((a) => a.memberId) } },
            select: { id: true, namaLengkap: true, username: true },
          })
          const akunMap = new Map(akunRows.map((p) => [p.id, p]))
          const daftarAnggota = anggotaRows.map((a) => {
            const akun = akunMap.get(a.memberId)
            return {
              namaLengkap: akun?.namaLengkap || a.namaLengkap || '-',
              username: akun?.username ?? null,
              peran: a.peran,
            }
          })
          grupRingkas = {
            id: g.id, kode: g.kode, nama: g.nama, peran: anggota.peran,
            paket: paketNama, kuotaAkun: kuota, terpakai,
            sisa: Math.max(0, kuota - terpakai),
            langgananStatus: subOwner0?.status ?? 'belum_aktif',
            endDate: subOwner0?.endDate?.toISOString() ?? null,
            anggota: daftarAnggota,
          }
        }
      } catch (e) {
        console.error('beranda grupRingkas error:', e)
      }
    }

    return NextResponse.json(
      {
        // Sapaan beranda memakai NAMA ASLI (bukan username / "demo"):
        // pengguna terdaftar → namaLengkap, akun demo → nama calon pembeli
        user: {
          name: userInfo?.namaLengkap || calonInfo?.nama || '',
          role: userInfo?.role ?? calonInfo?.role ?? user?.role ?? '',
        },
        stats: { totalPenjualan, totalPiutang, invoiceBelumLunas, totalPelanggan: pelangganCount },
        chart: days,
        recent,
        due,
        cards: {
          revenue: Math.round(revenue),
          invoiceCount,
          paidThisMonth: Math.round(paidThisMonth),
          unpaidTotal: totalPiutang,
          unpaidCount: invoiceBelumLunas,
          margin: Math.round(Math.max(0, margin)),
          expenseThisMonth: Math.round(expenseThisMonth),
          dueSoonCount,
        },
        status,
        monthly,
        daily,
        topCustomers,
        topItems,
        ops: { sjCount, poCount },
        dueSoon,
        piutang,
        grupRingkas,
        langgananSaya,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (e) {
    console.error('GET /api/beranda error:', e)
    return NextResponse.json({ error: 'Gagal memuat data beranda' }, { status: 500 })
  }
}
