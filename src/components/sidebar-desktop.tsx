'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  Calculator,
  Scissors,
  FileStack,
  Printer,
  Layers,
  Settings,
  Users,
  LogOut,
  Paintbrush,
  Receipt,
  Truck,
  ClipboardList,
  Store,
  Home,
  Boxes,
  PackagePlus,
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
import { hasFeatureAccess, getGrupInfo } from '@/lib/permissions'
import { useLanguage } from '@/contexts/language-context'
import { TranslationKey } from '@/lib/i18n'
import { startNavigation } from '@/components/navigation-progress'
import { ExpiredMenuPopup } from '@/components/expired-menu-popup'

// ===== Theme tokens — DS logo blue background =====
const SIDEBAR_BG = '#1e40af'
const SIDEBAR_BORDER = 'rgba(255,255,255,0.12)'

// Module-level cache for sidebar scroll position.
// Survives component re-mounts across route navigations so the sidebar
// doesn't jump back to the top when a menu item is clicked.
let savedSidebarScroll = 0

// localStorage key — posisi scroll sidebar bertahan ANTAR SESI:
// scroll ke menu yang dituju → tutup/buka browser (atau reload) → posisi tetap.
const SIDEBAR_SCROLL_KEY = 'ds_sidebar_scroll'

function loadSavedSidebarScroll(): number {
  if (savedSidebarScroll > 0) return savedSidebarScroll
  if (typeof window === 'undefined') return 0
  try {
    const v = Number(localStorage.getItem(SIDEBAR_SCROLL_KEY) || '0')
    return Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

function persistSidebarScroll(v: number) {
  try {
    localStorage.setItem(SIDEBAR_SCROLL_KEY, String(v))
  } catch {
    /* storage penuh / private mode — abaikan */
  }
}

// Menu items — icon semantik sesuai nama menu (sinkron dengan sidebar mobile)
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

// Section rendering order with their i18n label keys (using dedicated section_* keys for
// proper ID/EN translations of the UPPERCASE sidebar section headers).
// Urutan (permintaan owner Task 78): Dokumen → Hitung Produksi → Master →
// Operasional → Laporan → Langganan → Administrasi (termasuk Panel Admin) → Setting.
// PERMINTAAN OWNER (Task 77): grup OPERASIONAL naik ke ATAS grup LAPORAN.
// PERMINTAAN OWNER (Task 78): grup HITUNG PRODUKSI pindah ke BAWAH grup DOKUMEN.
const sectionOrder: { key: string | undefined; labelKey: TranslationKey }[] = [
  { key: undefined, labelKey: 'section_beranda' as TranslationKey },
  { key: 'hitung_biaya_produksi', labelKey: 'section_total_cost_calc' as TranslationKey },
  { key: 'dokumen', labelKey: 'section_documents' as TranslationKey },
  { key: 'biaya_produksi', labelKey: 'section_production_cost' as TranslationKey },
  { key: 'master_cetakan', labelKey: 'section_print_master' as TranslationKey },
  { key: 'biaya', labelKey: 'section_expenses' as TranslationKey },
  { key: 'laporan', labelKey: 'section_laporan' as TranslationKey },
  { key: 'langganan', labelKey: 'section_langganan' as TranslationKey },
  { key: 'administrasi', labelKey: 'section_administration' as TranslationKey },
  { key: 'setting', labelKey: 'section_setting' as TranslationKey },
]

// PERMINTAAN USER (RBAC "Grup Saya"): seksi sidebar mengikuti hak akses —
// bila anggota grup TIDAK punya SALAH SATU izin penentu di bawah, SELURUH
// seksi (judul + seluruh item di dalamnya, TERMASUK item bypass spt Grup Saya
// & Beli Paket) disembunyikan dari sidebar:
// - seksi LANGGANAN hilang bila izin "Langganan" tidak dicentang.
// - seksi SETTING hilang bila izin "Pengaturan" tidak dicentang (seksi kosong
//   → tidak dirender sama sekali). "Pengaturan Notifikasi" sudah DIHAPUS dari
//   kotak RBAC halaman Grup — menu ini tidak pernah untuk anggota grup.
// Owner grup & akun non-grup selalu melihat semua seksi.
const SEKSI_KONTROL_IZIN: Record<string, string[]> = {
  langganan: ['langganan-saya'],
  // 'pengaturan-notifikasi' DIHAPUS dari kotak RBAC halaman Grup (anggota tak
  // pernah memilikinya) — seksi SETTING kini hanya dikontrol izin Pengaturan.
  setting: ['pengaturan'],
}
// Item halaman akun yang tetap boleh lewat cek izin per-item (nama grup di
// sidebar lama). Blokir level SEKSI tetap berlaku via SEKSI_KONTROL_IZIN.
const BYPASS_IZIN_ANGGOTA = ['grup-saya', 'pilih-paket']

interface SidebarProps {
  username?: string
  role?: string
  onLogout?: () => void | Promise<void>
  permVersion?: number
  // Task 155/156/157: akun expired = tidak aktif — menu TETAP tampil, yang
  // di luar perpanjangan terkunci (klik → popup perpanjang, tidak navigasi)
  accountLocked?: boolean
}

// Task 157 — menu yang TETAP BOLEH DIBUKA utk akun terkunci expired (tidak
// aktif): Beranda (banner peringatan), Paket Saya & Pilih Paket utk perpanjang.
// SELURUH MENU LAIN TETAP TAMPIL (permintaan owner: "menu akun yang tidak
// aktif muncul") dengan badge gembok — diklik hanya membuka popup "Akun
// Tidak Aktif — perpanjang segera" (ExpiredMenuPopup), tidak bernavigasi.
// Akses langsung lewat URL tetap ditahan layar kunci penuh (ExpiredAccountGate)
// + API dibalas 403 expiredLock (proxy).
const EXPIRED_LOCK_ALLOWED_FEATURES = ['pembukaan', 'langganan-saya', 'pilih-paket']

/**
 * Sidebar — Desktop-only navigation rail with hover-expand.
 *
 * - Background: DS logo blue (`#1e40af`), tulisan terang.
 * - DEFAULT: HANYA IKON (w-14). Saat kursor hover di mana saja pada rail
 *   sidebar, SELURUH sidebar melebar (w-56) dan SEMUA nama menu muncul
 *   di sebelah ikon masing-masing (bukan satu nama saja) dengan tulisan
 *   putih terang. Kursor keluar dari sidebar → kembali icon-only.
 * - Ekspansi hover memakai STATE REACT (onMouseEnter/onMouseLeave), BUKAN
 *   CSS :hover — karena Tailwind v4 membungkus varian hover: dalam
 *   @media (hover: hover) yang bisa false di beberapa environment.
 *   JS mouse events selalu bekerja.
 * - Juga melebar via keyboard (focus-within CSS) agar tetap accessible.
 * - position:fixed → saat melebar sidebar OVERLAY di atas konten utama,
 *   konten tidak bergeser (main tetap lg:ml-14).
 * - Visible only on `lg:` and up (`hidden lg:flex`).
 * - Mobile continues to use the existing bottom nav (`MobileBottomNav`).
 */
export function Sidebar({ username, role, onLogout, permVersion: _permVersion, accountLocked = false }: SidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  const navRef = useRef<HTMLElement>(null)
  // Ekspansi sidebar saat kursor hover di rail — pakai state React agar
  // tidak bergantung pada @media (hover: hover) milik varian hover: Tailwind.
  const [railHover, setRailHover] = useState(false)
  // Task 157: popup "Akun Tidak Aktif" saat menu terkunci diklik
  const [showExpiredPopup, setShowExpiredPopup] = useState(false)
  // Menu terkunci = di luar perpanjangan (Beranda/Paket Saya/Pilih Paket)
  const isExpiredLocked = (featureId: string) =>
    accountLocked && !EXPIRED_LOCK_ALLOWED_FEATURES.includes(featureId)

  // Flag: while we are programmatically restoring scroll, ignore scroll
  // events so they don't overwrite the saved position with the transient 0
  // that Next.js' scroll-reset produces right after navigation.
  const isRestoringRef = useRef(false)

  // Restore sidebar scroll position on mount / route change.
  // Without this, clicking a menu item re-mounts the <nav> with scrollTop=0,
  // making the sidebar jump back to the top (Next.js resets scroll on nav).
  useEffect(() => {
    savedSidebarScroll = loadSavedSidebarScroll()
    if (!navRef.current || savedSidebarScroll <= 0) return

    let cancelled = false
    const restore = () => {
      if (cancelled) return
      const nav = navRef.current
      if (!nav) return
      // Only restore once the nav is tall enough to hold the saved offset
      // (menu items may render async and grow the scrollHeight).
      if (nav.scrollHeight >= savedSidebarScroll) {
        isRestoringRef.current = true
        nav.scrollTop = savedSidebarScroll
        // Release the guard on the next frame so subsequent user scrolls are tracked again
        requestAnimationFrame(() => { isRestoringRef.current = false })
      }
    }
    // Schedule restores across several frames to win the race against
    // browser/Next.js scroll reset and async menu rendering.
    const rafs: number[] = []
    for (let i = 0; i < 6; i++) {
      rafs.push(requestAnimationFrame(restore))
    }
    const t1 = window.setTimeout(restore, 50)
    const t2 = window.setTimeout(restore, 150)
    const t3 = window.setTimeout(restore, 300)

    return () => {
      cancelled = true
      isRestoringRef.current = false
      rafs.forEach((r) => cancelAnimationFrame(r))
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.clearTimeout(t3)
    }
  }, [pathname])

  // Continuously track scroll position so it's always up-to-date when a
  // navigation happens (navigations can occur between scroll events).
  // Ignore scroll events that we triggered ourselves during restore.
  useEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const handleScroll = () => {
      if (isRestoringRef.current) return
      savedSidebarScroll = nav.scrollTop
      persistSidebarScroll(savedSidebarScroll)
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
  // matrix Hak Akses DISEMBUNYIKAN TOTAL dari sidebar — tidak ada lagi menu
  // terkunci dgn badge PRO; yang tampil hanya menu yang diizinkan role tsb.
  // - ANGGOTA GRUP (RBAC Owner): menu yang tidak diizinkan Owner DISEMBUNYIKAN
  const grupInfo = getGrupInfo()
  const isAnggotaGrup = !!grupInfo && grupInfo.peran !== 'owner'
  // Admin sistem (admin/superadmin) tidak mengelola grup pelanggan — menu
  // "Grup Saya" disembunyikan. Grup hanya milik akun Owner (pelanggan);
  // admin memantau grup via Panel Admin → Manajemen Grup.
  const isAdminSistem = role === 'admin' || role === 'superadmin'
  const menuWithAccess = menuItems
    .map((item) => {
      if (!role || role === 'superadmin') return { ...item, isPro: false }
      const accessible = hasFeatureAccess(role, item.featureId)
      return { ...item, isPro: !accessible }
    })
    // Semua menu yang tidak diizinkan (tidak dicentang di matrix) disembunyikan
    .filter((item) => !item.isPro)
    // Task 157: akun expired (tidak aktif) — SEMUA menu TETAP TAMPIL; menu
    // di luar perpanjangan hanya terkunci (klik → popup, tidak navigasi).
    .filter((item) => !isAdminSistem || item.featureId !== 'grup-saya')
    .filter((item) => {
      if (!isAnggotaGrup) return true
      // Anggota grup: hanya lihat menu yang diizinkan Owner + halaman akun.
      // 'langganan-saya', 'pengaturan' & 'pengaturan-notifikasi' TIDAK bypass —
      // mengikuti centangan RBAC Owner (kotak Hak Akses Menu halaman Grup Saya;
      // judul seksi ikut disembunyikan bila seksi jadi kosong).
      if (BYPASS_IZIN_ANGGOTA.includes(item.featureId)) return true
      return grupInfo!.izin.includes(item.featureId)
    })

  const handleLogout = async () => {
    if (onLogout) {
      await onLogout()
    }
    router.push('/')
  }

  return (
    <aside
      onMouseEnter={() => setRailHover(true)}
      onMouseLeave={() => setRailHover(false)}
      className={cn(
        'group/sb hidden lg:flex fixed left-0 top-0 z-40 h-screen flex-col print:hidden transition-[width] duration-200 ease-out focus-within:w-56 focus-within:shadow-2xl',
        railHover ? 'w-56 shadow-2xl' : 'w-14'
      )}
      style={{ backgroundColor: SIDEBAR_BG, borderRight: `1px solid ${SIDEBAR_BORDER}` }}
    >
      {/* ===== Header / Branding ===== */}
      <div
        className={cn(
          'flex h-14 items-center overflow-hidden transition-all group-focus-within/sb:justify-start group-focus-within/sb:px-3',
          railHover ? 'justify-start px-3' : 'justify-center px-2'
        )}
        style={{ borderBottom: `1px solid ${SIDEBAR_BORDER}` }}
      >
        <Link
          href="/pembukaan"
          onClick={() => {
            startNavigation()
            window.dispatchEvent(new CustomEvent('navigation-start'))
          }}
          title={t('app_name')}
          className="flex items-center gap-3"
        >
          <img
            src="/logo-ds.png"
            alt="Logo"
            className="h-8 w-8 shrink-0 rounded-lg object-contain"
          />
          <span className={cn(
            'whitespace-nowrap text-sm font-bold text-white group-focus-within/sb:block',
            railHover ? 'block' : 'hidden'
          )}>
            Darrell Soft
          </span>
        </Link>
      </div>

      {/* ===== Navigation ===== */}
      <nav ref={navRef} className="flex-1 overflow-y-auto overflow-x-hidden py-3 hide-scrollbar">
        {sectionOrder.map((section) => {
          const sectionItems = menuWithAccess.filter((item) => item.section === section.key)
          if (sectionItems.length === 0) return null
          // PERMINTAAN USER (RBAC "Grup Saya"): seluruh seksi disembunyikan bila
          // anggota grup tidak punya izin penentu seksi (mis. "Langganan" tidak
          // dicentang → seksi LANGGANAN hilang seluruhnya, termasuk Grup Saya
          // & Beli Paket).
          const izinKontrolSeksi = section.key ? SEKSI_KONTROL_IZIN[section.key] : undefined
          if (
            izinKontrolSeksi &&
            isAnggotaGrup &&
            !izinKontrolSeksi.some((id) => grupInfo!.izin.includes(id))
          ) {
            return null
          }

          return (
            <div key={section.key ?? 'main'} className="mb-1">
              {/* Collapsed: divider saja. Expanded: label section uppercase terang.
                  Seksi yang disembunyikan RBAC sudah return null di atas. */}
              {section.key && (
                <>
                  <div
                    className={cn(
                      'my-2 mx-3 group-focus-within/sb:hidden',
                      railHover && 'hidden'
                    )}
                    style={{ borderTop: `1px solid ${SIDEBAR_BORDER}` }}
                  />
                  <div
                    className={cn(
                      'mt-3 mb-1 px-3 group-focus-within/sb:block',
                      railHover ? 'block' : 'hidden'
                    )}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-widest text-blue-200/80">
                      {t(section.labelKey)}
                    </span>
                  </div>
                </>
              )}

              <ul className={cn(
                'flex flex-col space-y-0.5 px-1 group-focus-within/sb:items-stretch',
                railHover ? 'items-stretch' : 'items-center'
              )}>
                {sectionItems.map((item) => {
                  const active = isActive(item.href)
                  // Task 157: menu terkunci utk akun tidak aktif — tampil tapi diklik → popup
                  const expiredLocked = isExpiredLocked(item.featureId)
                  return (
                    <li key={item.href}>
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
                        }}
                        aria-disabled={expiredLocked || undefined}
                        aria-label={t(item.titleKey)}
                        className={cn(
                          // Collapsed: icon-only kotak rapat di tengah rail.
                          // Hover rail (state): full width, SEMUA nama muncul di samping ikon.
                          'flex items-center rounded-lg py-2.5 transition-colors relative',
                          'group-focus-within/sb:w-full group-focus-within/sb:justify-start group-focus-within/sb:gap-3 group-focus-within/sb:px-3',
                          railHover ? 'w-full justify-start gap-3 px-3' : 'w-fit justify-center px-2',
                          active
                            ? 'bg-white/15 font-medium text-white'
                            : expiredLocked
                              ? 'text-blue-100/60 hover:bg-white/10 hover:text-white/80'
                              : 'text-blue-100 hover:bg-white/10 hover:text-white'
                        )}
                      >
                        <item.icon className="h-5 w-5 shrink-0" />
                        <span
                          className={cn(
                            'whitespace-nowrap text-sm font-semibold text-white group-focus-within/sb:block',
                            railHover ? 'block' : 'hidden'
                          )}
                        >
                          {t(item.titleKey)}
                        </span>
                        {expiredLocked && (
                          <span
                            aria-hidden="true"
                            className={cn(
                              'absolute flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 shadow',
                              // Collapsed: pojok kanan-atas ikon. Expanded: sejajar di ujung kanan nama.
                              railHover
                                ? 'right-2.5 top-1/2 -translate-y-1/2'
                                : 'top-1 right-0.5'
                            )}
                          >
                            <Lock className="h-2 w-2 text-white" strokeWidth={3} />
                          </span>
                        )}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </nav>

      {/* ===== Bottom: Logout ===== */}
      <div
        className="py-3"
        style={{ borderTop: `1px solid ${SIDEBAR_BORDER}` }}
      >
        <div className={cn(
          'flex flex-col space-y-0.5 px-1 group-focus-within/sb:items-stretch',
          railHover ? 'items-stretch' : 'items-center'
        )}>
          {/* Logout */}
          <button
            onClick={handleLogout}
            aria-label={t('keluar')}
            className={cn(
              'flex items-center rounded-lg py-2.5 text-sm text-blue-100 transition-colors hover:bg-white/10 hover:text-white',
              'group-focus-within/sb:w-full group-focus-within/sb:justify-start group-focus-within/sb:gap-3 group-focus-within/sb:px-3',
              railHover ? 'w-full justify-start gap-3 px-3' : 'w-fit justify-center px-2'
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            <span className={cn(
              'whitespace-nowrap text-sm font-semibold text-white group-focus-within/sb:block',
              railHover ? 'block' : 'hidden'
            )}>
              {t('keluar')}
            </span>
          </button>
        </div>
      </div>

      {/* Task 157: popup "Akun Tidak Aktif — perpanjang segera" saat menu terkunci diklik */}
      {showExpiredPopup && <ExpiredMenuPopup onClose={() => setShowExpiredPopup(false)} />}
    </aside>
  )
}
