'use client'

// LAPORAN BULANAN — PERMINTAAN USER: "rubah isi menu laporan yang isinya
// omset penjualan. yang crud." Isi laporan bulanan DIUBAH dari rekap
// pendaftaran akun menjadi LAPORAN OMSET PENJUALAN bulanan (omzet penjualan
// paket langganan per bulan, bersumber dari tabel Payment — data CRUD Riwayat
// Penjualan). Render didelegasikan ke LaporanPeriodeContent mode "bulanan"
// supaya tampilan & angka konsisten dengan Laporan Harian/Mingguan/Tahunan.

import { LaporanPeriodeContent } from '../laporan-periode/content'

export function LaporanBulananContent() {
  return <LaporanPeriodeContent mode="bulanan" />
}
