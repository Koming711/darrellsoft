'use client'

// AdminPanel — panel admin SATU HALAMAN, pola AdminView Rajamesin:
// semua seksi hidup dalam satu route (/panel-admin), navigasi via state URL
// ?tab=<seksi>&sub=<sub-tab> agar deep-link tetap bisa dibagikan.
// Konten = komponen lama yang sudah ada (tidak ditulis ulang) — sesuai
// permintaan "ganti panel admin … dan sesuaikan dengan conten yang ada".

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Menu,
  UserPlus,
  UserCheck,
  Clock,
  UserX,
  CreditCard,
  Receipt,
  ScrollText,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { getAuthUser } from '@/lib/auth'
import { NotificationBell } from '@/components/notification-bell'
import { NotificationPopupHost } from '@/components/notification-popup-host'
import { EnableNotificationPrompt } from '@/components/enable-notification-prompt'
import { PushStatusGuard } from '@/components/push-status-guard'
import { HubTabs, type HubTab } from './hub-tabs'
import { AdminSidebar, type AdminTab } from './admin-sidebar'
import { BerandaContent } from './beranda-content'
import { KelolaPelangganContent } from './kelola-pelanggan/content'
import { AkunListPage } from './akun-list'
import { KelolaPaketContent } from './kelola-paket/content'
import { VerifikasiPembayaranContent } from './verifikasi-pembayaran/content'
import { PengaturanPembayaranContent } from './pengaturan-pembayaran/content'
import { RiwayatTransaksiContent } from './riwayat-transaksi/content'
import { RiwayatPenjualanContent } from './riwayat-penjualan/content'
import { LaporanAuditContent } from './laporan-audit/content'
import { LaporanAkunContent } from './laporan-akun/content'
import { HakAksesContent } from '@/app/administrasi/hak-akses/page'
import { PengaturanAkunContent } from './pengaturan/content'
import { ManajemenGrupContent } from './grup/content'
import { ManajemenPerangkatContent } from './manajemen-perangkat/content'

interface SectionDef {
  title: string
  desc: string
  /** Sub-tab (pola HubTabs lama — dipertahankan persis) */
  subs?: HubTab[]
}

const SECTIONS: Record<AdminTab, SectionDef> = {
  beranda: {
    title: 'Beranda Admin',
    desc: 'Kondisi langganan & pendapatan Darrellsoft.',
  },
  pelanggan: {
    title: 'Pengguna',
    desc: 'Kelola langganan & daftar akun pelanggan.',
    subs: [
      { key: 'langganan', label: 'Langganan', icon: CreditCard },
      { key: 'baru', label: 'Baru', icon: UserPlus },
      { key: 'aktif', label: 'Aktif', icon: UserCheck },
      { key: 'expired', label: 'Expired', icon: Clock },
      { key: 'ditolak', label: 'Ditolak', icon: UserX },
    ],
  },
  paket: {
    title: 'Paket',
    desc: 'CRUD paket langganan & perincian fitur.',
  },
  pembayaran: {
    title: 'Pendaftar Baru',
    desc: 'Verifikasi pembayaran manual calon pelanggan.',
  },
  pengaturan: {
    title: 'Pengaturan',
    desc: 'Metode pembayaran & pengaturan verifikasi.',
  },
  transaksi: {
    title: 'Transaksi',
    desc: 'Riwayat pembayaran langganan semua pelanggan.',
  },
  grup: {
    title: 'Manajemen Grup',
    desc: 'Seluruh grup perusahaan: owner, anggota, kuota, dan status langganan.',
  },
  // PERMINTAAN USER (dipulihkan): Manajemen Perangkat — sesi "Login 1 Perangkat".
  'manajemen-perangkat': {
    title: 'Manajemen Perangkat',
    desc: 'Perangkat aktif tiap akun (Login 1 Perangkat): cabut sesi, reset perangkat, riwayat login ditolak.',
  },
  laporan: {
    title: 'Laporan',
    // PERMINTAAN USER (Task 87): tab Harian/Mingguan/Bulanan/Tahunan DIHAPUS
    // dari menu Laporan — tersisa Penjualan, Audit, dan Akun.
    desc: 'Riwayat penjualan, audit, dan daftar akun pendaftar.',
    subs: [
      { key: 'penjualan', label: 'Penjualan', icon: Receipt },
      { key: 'audit', label: 'Audit', icon: ScrollText },
      // PERMINTAAN USER (Task 86): laporan akun yang daftar + CRUD sederhana
      { key: 'akun', label: 'Akun', icon: Users },
    ],
  },
  // PERMINTAAN USER: menu "Sistem" DIHAPUS — sub-tab "Pengguna" dihapus dan
  // "Pengaturan Akun" jadi seksi sidebar tersendiri (sejajar "Hak Akses").
  'pengaturan-akun': {
    title: 'Pengaturan Akun',
    desc: 'Masa demo, verifikasi akun baru, masa berlaku default, dan notifikasi akun.',
  },
  'hak-akses': {
    title: 'Hak Akses',
    desc: 'Matrix hak akses pengguna per fitur.',
  },
}

function AdminPanelInner() {
  const router = useRouter()
  const params = useSearchParams()
  const rawTab = params.get('tab') || 'beranda'
  const tab: AdminTab = rawTab in SECTIONS ? (rawTab as AdminTab) : 'beranda'
  const rawSub = params.get('sub') || ''
  const subs = SECTIONS[tab].subs
  const activeSub = subs?.some((s) => s.key === rawSub) ? rawSub : subs?.[0]?.key || ''

  const [drawerOpen, setDrawerOpen] = useState(false)
  // Role untuk ikon Pusat Notifikasi (hanya admin/superadmin yang me-render lonceng;
  // selama belum terbaca komponen diam → tanpa flash).
  const [role, setRole] = useState('')

  useEffect(() => {
    setRole(getAuthUser()?.role ?? '')
  }, [])

  const navigate = (t: AdminTab, sub?: string) => {
    const q = sub ? `?tab=${t}&sub=${sub}` : `?tab=${t}`
    router.replace(`/panel-admin${q}`, { scroll: false })
  }

  const renderContent = () => {
    switch (tab) {
      case 'beranda':
        return <BerandaContent />
      case 'pelanggan':
        // TANPA baris sub-tab di atas konten (permintaan user: hapus tulisan
        // Langganan/Baru/Aktif/Expired/Ditolak di atas judul "Kelola Pelanggan").
        // Sub tetap bisa diakses via deep-link ?sub= dan kartu ringkasan di
        // AkunListPage; daftar akun juga terjangkau dari menu Pengaturan Akun.
        return (
          <>
            {activeSub === 'langganan' && <KelolaPelangganContent />}
            {activeSub === 'baru' && <AkunListPage kategori="baru" />}
            {activeSub === 'aktif' && <AkunListPage kategori="aktif" />}
            {activeSub === 'expired' && <AkunListPage kategori="expired" />}
            {activeSub === 'ditolak' && <AkunListPage kategori="ditolak" />}
          </>
        )
      case 'paket':
        return <KelolaPaketContent />
      case 'pembayaran':
        // Tanpa baris sub-tab — Pengaturan dipindah ke menu sidebar (permintaan user),
        // jadi seksi ini langsung menampilkan antrean verifikasi.
        return <VerifikasiPembayaranContent />
      case 'pengaturan':
        return <PengaturanPembayaranContent />
      case 'transaksi':
        return <RiwayatTransaksiContent />
      case 'grup':
        return <ManajemenGrupContent />
      // PERMINTAAN USER (dipulihkan): Manajemen Perangkat — tabel perangkat
      // aktif + cabut sesi + reset perangkat + riwayat login ditolak
      // (Login 1 Perangkat).
      case 'manajemen-perangkat':
        return <ManajemenPerangkatContent />
      case 'laporan':
        return (
          <>
            <HubTabs tabs={SECTIONS.laporan.subs!} param="sub" />
            {activeSub === 'penjualan' && <RiwayatPenjualanContent />}
            {activeSub === 'audit' && <LaporanAuditContent />}
            {/* PERMINTAAN USER (Task 86): laporan akun yang daftar — CRUD sederhana */}
            {activeSub === 'akun' && <LaporanAkunContent />}
          </>
        )
      // PERMINTAAN USER: "Pengaturan Akun" kini menu sidebar tersendiri (dipindah
      // dari sub-tab halaman Sistem) — konten tetap sama. Sub-tab "Pengguna" dihapus.
      case 'pengaturan-akun':
        return <PengaturanAkunContent />
      // PERMINTAAN USER: Hak Akses kini menu sidebar tersendiri (dipindah dari
      // sub-tab halaman Sistem) — konten tetap sama (Matrix Hak Akses).
      case 'hak-akses':
        return <HakAksesContent />
    }
  }

  return (
    <>
      {/* PERMINTAAN USER: popup realtime pendaftaran & ringtone JUGA aktif di
          Panel Admin Langganan — admin yang sedang berada di panel tetap
          menerima popup + suara tanpa membuka dashboard utama. Host dipasang
          SATU kali di shell (koneksi socket singleton dibagi, tidak dobel).
          Catatan: dashboard-layout (aplikasi utama) punya host sendiri —
          keduanya tidak pernah termuat bersamaan karena beda route. */}
      <NotificationPopupHost />

      {/* Task 60: izin push notification (penjelasan → minta izin → subscribe)
          juga tersedia di Panel Admin Langganan — admin yang bekerja di panel
          tetap mendapat penawaran aktivasi push OS untuk pendaftaran baru. */}
      <EnableNotificationPrompt />

      {/* Task 176: penjaga status push OS — admin yang bekerja di panel tetap
          melihat peringatan + perbaikan 1 klik bila push perangkat ini mati. */}
      <PushStatusGuard />

      <AdminSidebar
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        active={tab}
        onNavigate={(t) => {
          setDrawerOpen(false)
          navigate(t)
        }}
      />

      {/* Kolom konten */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Bar atas MOBILE — hamburger drawer (desktop: cukup sidebar).
            PERMINTAAN USER: ikon Pusat Notifikasi (lonceng) ikut tampil di
            ujung kanan bar — konsisten dgn header aplikasi utama. */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-white px-3 shadow-sm dark:bg-slate-950 lg:hidden">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDrawerOpen(true)}
            aria-label="Buka menu panel admin"
          >
            <Menu className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-sm font-bold">{SECTIONS[tab].title}</div>
            <div className="truncate text-[10px] text-muted-foreground">Panel Admin Langganan</div>
          </div>
          <NotificationBell role={role} />
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-5 pb-8">
            {renderContent()}
          </div>
        </main>

        {/* Footer (menempel di bawah kolom konten) */}
        <footer className="mt-auto border-t bg-white py-4 dark:bg-slate-950">
          <div className="px-4 text-center text-[11px] text-muted-foreground">
            Panel Admin Langganan Darrellsoft — pembayaran diverifikasi manual; langganan hanya aktif setelah
            persetujuan admin.
          </div>
        </footer>
      </div>
    </>
  )
}

export function AdminPanel() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      }
    >
      <AdminPanelInner />
    </Suspense>
  )
}
