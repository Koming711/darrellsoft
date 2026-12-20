'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './theme-toggle'
import { LanguageToggle } from './language-toggle'
import { NotificationBell } from './notification-bell'
import { CustomerNotificationBell } from './customer-notification-bell'
import {
  Calculator,
  Scissors,
  FileStack,
  Printer,
  Layers,
  ArrowLeft,
  History,
  Settings,
  Users,
  LogOut,
  X,
  Paintbrush,
  Sheet,
  Receipt,
  Truck,
  ClipboardList,
  Store,
  Home,
  Boxes,
  PackagePlus,
  MoreHorizontal,
  Wallet,
  Tags,
  ListTree,
  PackageOpen,
  PackageCheck,
  LayoutDashboard,
  TrendingUp,
  PieChart,
  HandCoins,
  Coins,
  ReceiptText,
  BadgePercent,
  PiggyBank,
  BellRing,
  Lock,
} from 'lucide-react'
import { getAuthUser } from '@/lib/auth'
import { hasFeatureAccess, getGrupInfo } from '@/lib/permissions'
import { useLanguage } from '@/contexts/language-context'
import { TranslationKey } from '@/lib/i18n'
import { startNavigation } from '@/components/navigation-progress'
import { MenuHomeScreen } from '@/components/menu-home-screen'
import { ExpiredMenuPopup } from '@/components/expired-menu-popup'
import { canGoBackInApp } from '@/lib/app-history'
import { useBackOverlay } from '@/lib/use-back-overlay'


// Menu items with their feature IDs for permission checking
const menuItems = [
  {
    titleKey: 'pembukaan' as TranslationKey,
    href: '/pembukaan',
    icon: Home,
    featureId: 'pembukaan',
    section: undefined,
  },
  {
    titleKey: 'potong_kertas' as TranslationKey,
    href: '/potong-kertas',
    icon: Scissors,
    featureId: 'potong-kertas',
    section: 'hitung_biaya_produksi',
  },
  {
    titleKey: 'hitung_cetakan' as TranslationKey,
    href: '/hitung-cetakan',
    icon: Calculator,
    featureId: 'hitung-cetakan',
    section: 'hitung_biaya_produksi',
  },
  {
    titleKey: 'invoice' as TranslationKey,
    href: '/invoice',
    icon: Receipt,
    featureId: 'invoice',
    section: 'dokumen',
  },
  {
    titleKey: 'surat_jalan' as TranslationKey,
    href: '/surat-jalan',
    icon: Truck,
    featureId: 'surat-jalan',
    section: 'dokumen',
  },
  {
    titleKey: 'purchase_order' as TranslationKey,
    href: '/purchase-order',
    icon: ClipboardList,
    featureId: 'purchase-order',
    section: 'dokumen',
  },
  {
    titleKey: 'barang' as TranslationKey,
    href: '/barang',
    icon: PackagePlus,
    featureId: 'barang',
    section: 'dokumen',
  },
  {
    titleKey: 'harga_customer' as TranslationKey,
    href: '/harga-customer',
    icon: BadgePercent,
    featureId: 'harga-customer',
    section: 'dokumen',
  },
  // PERMINTAAN OWNER (Task 78): grup HITUNG PRODUKSI pindah ke BAWAH grup
  // DOKUMEN (desktop & mobile sinkron).
  {
    titleKey: 'hitung_finishing' as TranslationKey,
    href: '/hitung-finishing',
    icon: Paintbrush,
    featureId: 'hitung-finishing',
    section: 'biaya_produksi',
  },
  {
    titleKey: 'hitung_ongkos_cetak' as TranslationKey,
    href: '/hitung-ongkos-cetak',
    icon: Printer,
    featureId: 'hitung-ongkos-cetak',
    section: 'biaya_produksi',
  },
  {
    titleKey: 'hitung_harga_kertas' as TranslationKey,
    href: '/hitung-harga-kertas',
    icon: FileStack,
    featureId: 'hitung-harga-kertas',
    section: 'biaya_produksi',
  },
  {
    titleKey: 'master_customer' as TranslationKey,
    href: '/master-customer',
    icon: Users,
    featureId: 'master-customer',
    section: 'master_cetakan',
  },
  {
    titleKey: 'menu_master_harga_kertas' as TranslationKey,
    href: '/master-harga-kertas',
    icon: Tags,
    featureId: 'master-harga-kertas',
    section: 'master_cetakan',
  },
  {
    titleKey: 'master_ongkos_cetak' as TranslationKey,
    href: '/master-ongkos-cetak',
    icon: PiggyBank,
    featureId: 'master-ongkos-cetak',
    section: 'master_cetakan',
  },
  {
    titleKey: 'master_finishing' as TranslationKey,
    href: '/master-finishing',
    icon: Layers,
    featureId: 'master-finishing',
    section: 'master_cetakan',
  },
  {
    titleKey: 'master_toko_pemasok' as TranslationKey,
    href: '/master-toko-pemasok',
    icon: Store,
    featureId: 'master-toko-pemasok',
    section: 'master_cetakan',
  },
  // PERMINTAAN OWNER: "Kategori" dipindah ke BAWAH "Master Suplier" (grup Master).
  {
    titleKey: 'menu_daftar_kategori' as TranslationKey,
    href: '/daftar-kategori',
    icon: ListTree,
    featureId: 'daftar-kategori',
    section: 'master_cetakan',
  },
  {
    titleKey: 'stock_bahan' as TranslationKey,
    href: '/stock-bahan',
    icon: Boxes,
    featureId: 'stock-bahan',
    section: 'master_cetakan',
  },
  // PERMINTAAN OWNER: grup OPERASIONAL (Biaya Operasional) di atas grup LAPORAN,
  // dan di dalam grup LAPORAN: "Rekap Tagihan Cust" paling atas (di atas
  // "Laporan Penjualan"), sisanya mengikuti urutan lama.
  {
    titleKey: 'biaya_operasional' as TranslationKey,
    href: '/biaya-operasional',
    icon: Wallet,
    featureId: 'biaya',
    section: 'biaya',
  },
  {
    titleKey: 'rekap_tagihan_cust' as TranslationKey,
    href: '/rekap-tagihan',
    icon: ReceiptText,
    featureId: 'piutang-dagang',
    section: 'laporan',
  },
  {
    titleKey: 'laporan_penjualan' as TranslationKey,
    href: '/laporan/penjualan',
    icon: TrendingUp,
    featureId: 'laporan',
    section: 'laporan',
  },
  {
    titleKey: 'laporan_rugi_laba' as TranslationKey,
    href: '/laporan/rugi-laba',
    icon: PieChart,
    featureId: 'laporan',
    section: 'laporan',
  },
  {
    titleKey: 'hutang_dagang' as TranslationKey,
    href: '/hutang-dagang',
    icon: HandCoins,
    featureId: 'hutang-dagang',
    section: 'laporan',
  },
  {
    titleKey: 'piutang_dagang' as TranslationKey,
    href: '/piutang-dagang',
    icon: Coins,
    featureId: 'piutang-dagang',
    section: 'laporan',
  },

  {
    titleKey: 'paket_saya' as TranslationKey,
    href: '/langganan-saya',
    icon: PackageCheck,
    featureId: 'langganan-saya',
    section: 'langganan',
  },
  {
    titleKey: 'grup_saya' as TranslationKey,
    href: '/grup',
    icon: Users,
    featureId: 'grup-saya',
    section: 'langganan',
  },
  {
    titleKey: 'pilih_paket' as TranslationKey,
    href: '/pilih-paket',
    icon: PackageOpen,
    featureId: 'pilih-paket',
    section: 'langganan',
  },
  // PERMINTAAN USER: menu "Hak Akses" DIHAPUS dari seksi Administrasi.
  // Halaman /administrasi/hak-akses tetap ada (dipakai Panel Admin › Sistem ›
  // Hak Akses) — hanya entrinya yang tidak tampil di menu.
  {
    titleKey: 'panel_admin' as TranslationKey,
    href: '/panel-admin',
    icon: LayoutDashboard,
    featureId: 'panel-admin',
    section: 'administrasi',
  },
  {
    titleKey: 'pengaturan' as TranslationKey,
    href: '/administrasi/pengaturan',
    icon: Settings,
    featureId: 'pengaturan',
    section: 'setting',
  },
  {
    titleKey: 'settings_notif_title' as TranslationKey,
    href: '/administrasi/pengaturan/notifikasi',
    icon: BellRing,
    featureId: 'pengaturan-notifikasi',
    section: 'setting',
  },
]

// Bottom nav items — the 5 main items shown in the mobile bottom bar
// + "More" button that opens the full sidebar
// shortTitleKey is used for the bottom nav label (shorter text, translatable)
const bottomNavItems = [
  {
    titleKey: 'pembukaan' as TranslationKey,
    shortTitleKey: 'short_beranda' as TranslationKey,
    href: '/pembukaan',
    icon: Home,
    featureId: 'pembukaan',
  },
  {
    titleKey: 'potong_kertas' as TranslationKey,
    shortTitleKey: 'short_potong' as TranslationKey,
    href: '/potong-kertas',
    icon: Scissors,
    featureId: 'potong-kertas',
  },
  {
    titleKey: 'hitung_cetakan' as TranslationKey,
    shortTitleKey: 'short_cetakan' as TranslationKey,
    href: '/hitung-cetakan',
    icon: Calculator,
    featureId: 'hitung-cetakan',
  },
  {
    titleKey: 'invoice' as TranslationKey,
    shortTitleKey: 'short_invoice' as TranslationKey,
    href: '/invoice',
    icon: Receipt,
    featureId: 'invoice',
  },
  {
    titleKey: 'harga_customer' as TranslationKey,
    shortTitleKey: 'short_barang' as TranslationKey,
    href: '/harga-customer',
    icon: BadgePercent,
    featureId: 'harga-customer',
  },
]

interface SidebarProps {
  username?: string
  role?: string
  onLogout?: () => void | Promise<void>
  isOpen?: boolean
  onToggle?: () => void
  permVersion?: number
  // Task 155/156/157: akun expired = tidak aktif — menu TETAP tampil, yang
  // di luar perpanjangan terkunci (klik → popup perpanjang, tidak navigasi)
  accountLocked?: boolean
}

// Task 157 — menu yang TETAP BOLEH DIBUKA utk akun terkunci expired (tidak
// aktif): Beranda (banner peringatan "sudah lewat N hari"), Paket Saya &
// Pilih Paket utk perpanjang. SELURUH MENU LAIN TETAP TAMPIL (permintaan
// owner: "menu akun yang tidak aktif muncul"), tapi DIKLIK hanya membuka
// popup "Akun Tidak Aktif — perpanjang segera" (ExpiredMenuPopup), tidak
// bernavigasi. Akses langsung lewat URL tetap ditahan layar kunci penuh
// (ExpiredAccountGate) + API dibalas 403 expiredLock (proxy).
const EXPIRED_LOCK_ALLOWED_FEATURES = ['pembukaan', 'langganan-saya', 'pilih-paket']

// localStorage key — posisi scroll sidebar bertahan ANTAR SESI:
// scroll ke menu yang dituju → tutup/buka browser (atau reload) → posisi tetap.
const SIDEBAR_SCROLL_KEY = 'ds_sidebar_scroll'

function loadSavedSidebarScroll(): number {
  if (typeof window === 'undefined') return 0
  try {
    const v = Number(localStorage.getItem(SIDEBAR_SCROLL_KEY) || '0')
    return Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

export function Sidebar({ username, role, onLogout, isOpen = true, onToggle, permVersion, accountLocked = false }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  const navRef = useRef<HTMLElement>(null)
  // Task 157: popup "Akun Tidak Aktif" saat menu terkunci diklik
  const [showExpiredPopup, setShowExpiredPopup] = useState(false)

  // Pulihkan posisi scroll sidebar saat sidebar dibuka lagi (mount / route change)
  // — posisi terakhir tersimpan di localStorage sehingga tetap sama.
  useEffect(() => {
    const restore = () => {
      const nav = navRef.current
      if (!nav) return
      const saved = loadSavedSidebarScroll()
      if (saved > 0 && nav.scrollHeight > saved) {
        nav.scrollTop = saved
      }
    }
    restore()
    const t1 = window.setTimeout(restore, 50)
    const t2 = window.setTimeout(restore, 200)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [pathname])

  // Lacak posisi scroll terus-menerus agar tersimpan saat sidebar ditutup/dibuka
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const handleScroll = () => {
      try {
        localStorage.setItem(SIDEBAR_SCROLL_KEY, String(nav.scrollTop))
      } catch {
        /* storage penuh / private mode — abaikan */
      }
    }
    nav.addEventListener('scroll', handleScroll, { passive: true })
    return () => nav.removeEventListener('scroll', handleScroll)
  }, [])

  const isActive = (href: string) => {
    if (href === '/potong-kertas') {
      return pathname === '/potong-kertas'
    }
    if (href === '/pembukaan') {
      return pathname === '/pembukaan'
    }
    return pathname.startsWith(href)
  }

  // Determine which menu items are accessible:
  // PERMINTAAN USER (Matrix Hak Akses): menu/fitur yang TIDAK dicentang di
  // matrix Hak Akses DISEMBUNYIKAN TOTAL dari menu — tidak ada lagi menu
  // terkunci dgn badge PRO; yang tampil hanya menu yang diizinkan role tsb.
  // - ANGGOTA GRUP (RBAC Owner): menu yang tidak diizinkan Owner DISEMBUNYIKAN
  const grupInfo = getGrupInfo()
  const isAnggotaGrup = !!grupInfo && grupInfo.peran !== 'owner'
  // Admin sistem (admin/superadmin) tidak mengelola grup pelanggan — menu
  // "Grup Saya" disembunyikan. Grup hanya milik akun Owner (pelanggan);
  // admin memantau grup via Panel Admin → Manajemen Grup.
  const isAdminSistem = role === 'admin' || role === 'superadmin'
  const menuWithAccess = menuItems
    .map(item => {
      if (!role || role === 'superadmin') return { ...item, isPro: false }
      const accessible = hasFeatureAccess(role, item.featureId)
      return { ...item, isPro: !accessible }
    })
    .filter(item => !item.isPro)
    // Task 157: akun expired (tidak aktif) — SEMUA menu TETAP TAMPIL; menu
    // di luar perpanjangan hanya terkunci (klik → popup, tidak navigasi).
    .filter(item => !isAdminSistem || item.featureId !== 'grup-saya')
    .filter(item => {
      if (!isAnggotaGrup) return true
      // Anggota grup: hanya lihat menu yang diizinkan Owner + halaman akun.
      // 'langganan-saya' & 'pengaturan' TIDAK bypass — mengikuti centangan
      // RBAC Owner (kotak Hak Akses Menu halaman Grup Saya).
      // Item bypass (Grup Saya & Beli Paket) IKUT HILANG bila izin "Langganan"
      // tidak dicentang — selaras dgn seksi LANGGANAN di sidebar desktop.
      if (['grup-saya', 'pilih-paket'].includes(item.featureId)) {
        return grupInfo!.izin.includes('langganan-saya')
      }
      return grupInfo!.izin.includes(item.featureId)
    })

  return (
    <>
      {/* Backdrop — only visible on lg+ (desktop sidebar) or when sidebar is explicitly opened on mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onToggle}
        />
      )}

      {/* Sidebar — slide-in overlay on mobile, always visible on lg+ */}
      <div
        className={cn(
          "fixed left-0 top-0 z-50 h-screen w-16 flex flex-col items-center transition-transform duration-300 ease-in-out border-r",
          // On mobile: hidden by default, slides in when isOpen
          isOpen ? "translate-x-0" : "-translate-x-full",
          // On desktop (lg+): always visible
          "lg:translate-x-0"
        )}
        style={{ backgroundColor: '#1e40af', borderColor: 'rgba(255,255,255,0.12)' }}
      >
        {/* Close button - only on mobile */}
        <div className="flex justify-center pt-2 lg:hidden">
          <button
            onClick={onToggle}
            className="p-1.5 rounded-lg transition-colors" style={{ color: '#93c5fd' }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.15)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav ref={navRef} className="flex-1 overflow-y-auto overflow-x-hidden pb-4 space-y-0.5 w-full hide-scrollbar">
          {/* Logo - Icon Only */}
          <div className="flex flex-col items-center mb-3 mt-2">
            <img
              src={'/logo-ds.png'}
              alt="Logo"
              className="w-9 h-9 rounded-lg object-contain shadow-none"
            />
          </div>

          {menuWithAccess.map((item, idx) => {
            // Show section label if this item has a section and the previous visible item doesn't share the same section
            const prevSection = idx > 0 ? (menuWithAccess[idx - 1] as any).section : undefined
            const showSection = item.section && item.section !== prevSection
            // Task 157: menu terkunci utk akun tidak aktif — tampil tapi diklik → popup
            const expiredLocked = accountLocked && !EXPIRED_LOCK_ALLOWED_FEATURES.includes(item.featureId)

            return (
            <div key={item.href}>
              {showSection && (
                <div className="my-2 mx-2">
                  <div className="border-t" style={{ borderColor: 'rgba(255,255,255,0.3)', borderWidth: '0.1px' }}></div>
                </div>
              )}
              <Link
                href={item.href}
                onClick={(e) => {
                  if (expiredLocked) {
                    // Akun tidak aktif — menu tidak bisa dibuka, popup perpanjang
                    e.preventDefault()
                    setShowExpiredPopup(true)
                    return
                  }
                  startNavigation()
                  window.dispatchEvent(new CustomEvent('navigation-start'))
                  if (onToggle) onToggle()
                }}
                title={t(item.titleKey)}
                aria-disabled={expiredLocked || undefined}
                className={cn(
                  'flex items-center justify-center w-full py-2.5 rounded-lg transition-colors relative',
                  isActive(item.href)
                    ? 'sidebar-active'
                    : expiredLocked
                      ? 'opacity-60 hover:bg-white/10'
                      : 'hover:bg-white/10'
                )}
                style={isActive(item.href) ? { backgroundColor: 'rgba(255,255,255,0.15)', color: '#ffffff' } : { color: '#f1f5f9' }}
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
                {expiredLocked && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 shadow"
                  >
                    <Lock className="h-2 w-2 text-white" strokeWidth={3} />
                  </span>
                )}
              </Link>
            </div>
            )
          })}
        </nav>

        {/* Logout */}
        <div className="py-2 border-t w-full flex justify-center" style={{ borderColor: 'rgba(255,255,255,0.3)', borderWidth: '0.1px' }}>
          <button
            onClick={async () => {
              if (onLogout) {
                await onLogout()
              }
              router.push('/')
            }}
            title={t('keluar')}
            className="p-2 rounded-lg text-red-400 hover:bg-white/10 transition-colors"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Task 157: popup "Akun Tidak Aktif — perpanjang segera" saat menu terkunci diklik */}
      {showExpiredPopup && <ExpiredMenuPopup onClose={() => setShowExpiredPopup(false)} />}
    </>
  )
}

// ===== Mobile Bottom Navigation Bar =====
interface MobileBottomNavProps {
  role?: string
  onMoreClick: () => void
  username?: string
  onLogout?: () => void | Promise<void>
  // Task 155/156/157: akun expired = tidak aktif — semua menu tetap tampil,
  // yang di luar perpanjangan terkunci (klik → popup perpanjang)
  accountLocked?: boolean
}

export function MobileBottomNav({ role, onMoreClick, username, onLogout, accountLocked = false }: MobileBottomNavProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  const [showPopup, setShowPopup] = useState(false)
  // Task 157: popup "Akun Tidak Aktif" saat menu terkunci diklik
  const [showExpiredPopup, setShowExpiredPopup] = useState(false)
  // Menu terkunci = di luar perpanjangan (Beranda/Paket Saya/Pilih Paket)
  const isExpiredLocked = (featureId: string) =>
    accountLocked && !EXPIRED_LOCK_ALLOWED_FEATURES.includes(featureId)

  const isActive = (href: string) => {
    if (href === '/potong-kertas') return pathname === '/potong-kertas'
    if (href === '/pembukaan') return pathname === '/pembukaan'
    return pathname.startsWith(href)
  }

  // Bottom nav items — PERMINTAAN USER (Matrix Hak Akses): menu yang tidak
  // dicentang di matrix DISEMBUNYIKAN dari bottom bar (dulu tampil terkunci
  // dgn badge PRO). Bar hanya berisi menu yang diizinkan role.
  // ANGGOTA GRUP (RBAC Owner): menu yang tidak diizinkan DISEMBUNYIKAN dari bottom bar.
  const grupInfoNav = getGrupInfo()
  const isAnggotaNav = !!grupInfoNav && grupInfoNav.peran !== 'owner'
  // Admin sistem tidak melihat menu grup pelanggan (sama dgn sidebar desktop)
  const isAdminNav = role === 'admin' || role === 'superadmin'
  // ANGGOTA GRUP (RBAC Owner): menu yang tidak diizinkan DISEMBUNYIKAN dari bottom bar.
  // 'pengaturan' mengikuti izin Owner (bypass dihapus — konsisten dengan
  // sidebar desktop). Item bypass (Grup Saya & Beli Paket)
  // ikut hilang bila izin "Langganan" tidak dicentang — selaras sidebar desktop.
  const bolehGrupNav = (featureId: string) => {
    if (['grup-saya', 'pilih-paket'].includes(featureId)) {
      return grupInfoNav!.izin.includes('langganan-saya')
    }
    return grupInfoNav!.izin.includes(featureId)
  }
  const visibleItems = bottomNavItems
    // Task 157: akun expired (tidak aktif) — SEMUA menu bottom bar tetap tampil
    .filter(item => !isAnggotaNav || bolehGrupNav(item.featureId))
    .filter(item => !isAdminNav || item.featureId !== 'grup-saya')
    .map(item => {
      if (!role || role === 'superadmin') return { ...item, isPro: false }
      const accessible = hasFeatureAccess(role, item.featureId)
      return { ...item, isPro: !accessible }
    })
    // Menu tidak dicentang di matrix → tidak muncul di bottom bar
    .filter(item => !item.isPro)

  // All menu items for the "Lainnya" popup — PERMINTAAN USER (Matrix Hak Akses):
  // menu yang tidak dicentang DISEMBUNYIKAN TOTAL (tanpa badge PRO/terkunci).
  // anggota grup: menu yang tidak diizinkan Owner disembunyikan
  const allMenuItems = menuItems
    .map(item => {
      if (!role || role === 'superadmin') return { ...item, isPro: false }
      const accessible = hasFeatureAccess(role, item.featureId)
      return { ...item, isPro: !accessible }
    })
    .filter(item => !item.isPro)
    // Task 157: akun expired (tidak aktif) — SEMUA menu tetap tampil di
    // "Lainnya"; yang terkunci diklik → popup perpanjang (onOpenItem)
    .filter(item => !isAdminNav || item.featureId !== 'grup-saya')
    .filter(item => !isAnggotaNav || bolehGrupNav(item.featureId))

  // Check if current page is one of the bottom nav items
  const isOnBottomNavPage = visibleItems.some(item => isActive(item.href))

  // TOMBOL BACK FISIK HP: menu "Lainnya" adalah layar penuh (bukan modal kecil)
  // — back fisik harus MENUTUP menu dulu (tetap di halaman), bukan langsung
  // kembali ke halaman sebelumnya / menutup PWA.
  const requestCloseMenuPopup = useBackOverlay(showPopup, () => setShowPopup(false))

  return (
    <>
      {/* Full-page menu popup — compact, fit 1 layar mobile */}
      {showPopup && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="fixed inset-0 z-[60] lg:hidden flex flex-col"
          style={{ backgroundColor: '#1e40af' }}
        >
          {/* Header — px eksplisit: geometri popup kebal pengaturan ukuran font user */}
          <div className="flex items-center justify-between px-[16px] h-[48px] flex-shrink-0">
            <div className="flex items-center gap-[8px]">
              <img src="/logo-ds.png" alt="Logo" className="w-[28px] h-[28px] rounded-[8px] object-contain" />
              <span className="text-white font-extrabold text-[15px] tracking-tight">darrellsoft.com</span>
            </div>
            <button
              onClick={requestCloseMenuPopup}
              aria-label="Tutup menu"
              className="p-[8px] -mr-[4px] rounded-[8px] text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-[20px] h-[20px]" />
            </button>
          </div>

          {/* Menu — home screen Android: ikon berwarna + FOLDER, bisa dipindah (tekan lama & geser) */}
          <div
            className="flex-1 overflow-y-auto overscroll-contain pb-[max(10px,env(safe-area-inset-bottom))] hide-scrollbar"
            style={{ maxHeight: 'calc(100dvh - 48px)' }}
          >
            <MenuHomeScreen
              storageKey={`darrellsoft_menu_home_v2_${username ?? 'anon'}`}
              items={allMenuItems.map(i => ({
                href: i.href,
                title: t(i.titleKey),
                isPro: i.isPro,
                icon: i.icon,
                section: i.section,
                // Task 157: tandai menu terkunci (akun tidak aktif) utk badge gembok
                locked: isExpiredLocked(i.featureId),
              }))}
              isActiveHref={isActive}
              onOpenItem={item => {
                // Task 157: menu terkunci → popup "Akun Tidak Aktif", tidak navigasi
                if (item.locked) {
                  setShowExpiredPopup(true)
                  return
                }
                startNavigation()
                window.dispatchEvent(new CustomEvent('navigation-start'))
                setShowPopup(false)
                router.push(item.href)
              }}
            />

            {/* Logout — compact */}
            {username && onLogout && (
              <div
                className="mx-[12px] mt-[4px] pt-[4px]"
                style={{ borderColor: 'rgba(255,255,255,0.22)', borderWidth: '0.1px', borderTopWidth: '0.1px' }}
              >
                <button
                  onClick={async () => {
                    setShowPopup(false)
                    if (onLogout) await onLogout()
                  }}
                  className="flex items-center justify-center gap-[6px] w-full min-h-[34px] py-[4px] rounded-[8px] text-red-300 hover:bg-white/15 hover:text-red-200 transition-colors [@media(max-height:700px)]:min-h-[32px]"
                >
                  <LogOut className="w-[16px] h-[16px]" />
                  <span className="text-[12px] font-semibold">{t('keluar')}</span>
                </button>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* Bottom nav bar */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 lg:hidden border-t safe-area-bottom"
        style={{ backgroundColor: '#1e40af', borderColor: 'rgba(255,255,255,0.3)', borderWidth: '0.1px' }}
      >
        <div className="flex items-stretch h-14">
          {visibleItems.map((item) => {
            const active = isActive(item.href)
            // Task 157: menu terkunci utk akun tidak aktif — tampil tapi diklik → popup
            const expiredLocked = isExpiredLocked(item.featureId)
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  if (expiredLocked) {
                    // Akun tidak aktif — popup perpanjang, tidak navigasi
                    e.preventDefault()
                    setShowExpiredPopup(true)
                    return
                  }
                  startNavigation()
                  window.dispatchEvent(new CustomEvent('navigation-start'))
                }}
                aria-disabled={expiredLocked || undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 h-full transition-colors',
                  active
                    ? 'text-white'
                    : expiredLocked
                      ? 'text-blue-200/50'
                      : 'text-blue-200/70'
                )}
              >
                <item.icon className={cn('w-5 h-5 flex-shrink-0', active && 'drop-shadow-sm')} strokeWidth={active ? 2.5 : 1.8} />
                <span className={cn('text-[10px] leading-tight truncate w-full text-center px-0.5', active ? 'font-bold' : 'font-medium')}>
                  {t(item.shortTitleKey)}
                </span>
                {expiredLocked && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1/2 translate-x-[18px] flex h-3 w-3 items-center justify-center rounded-full bg-red-500 shadow"
                  >
                    <Lock className="h-1.5 w-1.5 text-white" strokeWidth={3.5} />
                  </span>
                )}
              </Link>
            )
          })}

          {/* More button — opens full-page menu popup */}
          <button
            onClick={() => setShowPopup(true)}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 h-full transition-colors',
              !isOnBottomNavPage
                ? 'text-white'
                : 'text-blue-200/70'
            )}
          >
            <MoreHorizontal className={cn('w-5 h-5 flex-shrink-0', !isOnBottomNavPage && 'drop-shadow-sm')} strokeWidth={!isOnBottomNavPage ? 2.5 : 1.8} />
            <span className={cn('text-[9px] leading-tight', !isOnBottomNavPage ? 'font-bold' : 'font-medium')}>
              {t('lainnya')}
            </span>
          </button>
        </div>
      </nav>

      {/* Task 157: popup "Akun Tidak Aktif — perpanjang segera" saat menu terkunci diklik */}
      {showExpiredPopup && <ExpiredMenuPopup onClose={() => setShowExpiredPopup(false)} />}
    </>
  )
}

function formatDateIndo(dateStr: string | null | undefined, lang: 'id' | 'en' = 'id'): string {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleDateString(lang === 'en' ? 'en-US' : 'id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function MobileHeader({ username, role, title, subtitle, userProfile }: { username?: string; role?: string; title?: string; subtitle?: string; userProfile?: { createdAt: string | null; validUntil: string | null } | null }) {
  const { t, language } = useLanguage()
  const pathname = usePathname()
  const router = useRouter()

  // Tombol back mobile: kembali ke halaman sebelumnya (router.back).
  // Deteksi "ada riwayat in-app" via tag dsAppIdx (lib/app-history) — Next.js
  // 15/16 TIDAK menyimpan idx di history.state (hanya __NA &
  // __PRIVATE_NEXTJS_INTERNALS_TREE), sehingga pengecekan lama selalu gagal
  // dan tombol back selalu fallback ke Beranda, tidak pernah ke halaman
  // sebelumnya. Fallback Beranda tetap dipakai saat cold-start PWA /
  // refresh (entry pertama) agar back tidak menutup aplikasi.
  const isHome = pathname === '/pembukaan'
  const handleBack = () => {
    if (canGoBackInApp()) {
      router.back()
    } else {
      router.push('/pembukaan')
    }
  }

  return (
    <header className="px-3 py-3 lg:py-3 sticky top-0 z-30 border-b" style={{ backgroundColor: 'var(--app-banner-bg)', borderColor: 'var(--border)' }}>
      <div className="flex items-center gap-2 lg:gap-3">

        {/* Tombol Back — hanya mobile (lg:hidden), disembunyikan di Beranda */}
        {!isHome && (
          <button
            onClick={handleBack}
            aria-label={t('kembali')}
            title={t('kembali')}
            className="lg:hidden flex-shrink-0 flex items-center justify-center w-9 h-9 -ml-1 rounded-full active:bg-black/10 dark:active:bg-white/10 transition-colors"
          >
            <ArrowLeft className="w-[22px] h-[22px]" style={{ color: 'var(--app-banner-text)' }} />
          </button>
        )}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="flex-shrink-0">
            <img src={'/logo-ds.png'} alt="Logo" className="w-[32px] h-[32px] lg:w-[32px] lg:h-[32px] rounded-lg object-contain shadow-none" />
          </div>
          {title ? (
            <div className="min-w-0">
              <h1 className="text-base font-bold truncate lg:text-sm" style={{ color: 'var(--app-banner-text)' }}>{title}</h1>
              {subtitle && <p className="text-[11px] truncate lg:text-[10px]" style={{ color: 'var(--app-banner-text-muted)' }}>{subtitle}</p>}
            </div>
          ) : (
            <span className="font-extrabold text-base lg:text-[17px] truncate" style={{ color: 'var(--app-banner-text)' }}>{t('app_name')}</span>
          )}
        </div>
        {/* Mobile: simple date (hidden on md+) */}
        <div className="flex-shrink-0 md:hidden flex items-center gap-1">
          <span className="text-[11px] hidden sm:block" style={{ color: 'var(--app-banner-text-muted)' }}>
            {new Date().toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
          <NotificationBell role={role} />
          <CustomerNotificationBell role={role} />
          <LanguageToggle compact />
          <ThemeToggle className="h-8 w-8" />
        </div>
        {/* Desktop: full date + account info (visible on md+) */}
        <div className="hidden md:flex flex-col items-end justify-center gap-1 flex-shrink-0">
          <div className="flex items-center gap-2">
            <NotificationBell role={role} />
            <CustomerNotificationBell role={role} />
            <LanguageToggle compact />
            <ThemeToggle className="h-8 w-8" />
            <span className="text-[13px] font-semibold" style={{ color: 'var(--app-banner-text)' }}>
              {new Date().toLocaleDateString(language === 'en' ? 'en-US' : 'id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {userProfile?.createdAt && (
              <span className="text-[11px]" style={{ color: 'var(--app-banner-text-muted)' }}>{t('registered')} {formatDateIndo(userProfile.createdAt, language)}</span>
            )}
            {userProfile?.validUntil && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">{t('expired_label')} {formatDateIndo(userProfile.validUntil, language)}</span>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
