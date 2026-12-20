'use client'

// ExpiredMenuPopup — popup "AKUN TIDAK AKTIF — perpanjang segera" (Task 157).
// PERMINTAAN OWNER: "menu akun yang tidak aktif muncul, tapi apabila di klik
// maka muncul popup tidak aktif, perpanjang segera."
// Semua menu TETAP TAMPIL di sidebar/bottom bar/Lainnya meski akun expired,
// namun menu terkunci (selain Beranda/Paket Saya/Pilih Paket) TIDAK bernavigasi
// — diklik hanya membuka popup ini. Rute perpanjangan langsung dibuka dari
// popup (keduanya masih diizinkan utk akun terkunci — lihat
// dashboard-layout onExpiredLockAllowedRoute). Layar kunci penuh
// (ExpiredAccountGate) tetap dipasang utk akses langsung lewat URL.

import { useRouter } from 'next/navigation'
import { Clock3, Crown, PackageOpen, TimerOff } from 'lucide-react'
import { useLanguage } from '@/contexts/language-context'
import { startNavigation } from '@/components/navigation-progress'

interface ExpiredMenuPopupProps {
  onClose: () => void
}

export function ExpiredMenuPopup({ onClose }: ExpiredMenuPopupProps) {
  const router = useRouter()
  const { t } = useLanguage()

  const goto = (path: string) => {
    onClose()
    startNavigation()
    window.dispatchEvent(new CustomEvent('navigation-start'))
    router.push(path)
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
      role="alertdialog"
      aria-modal="true"
      aria-label={t('menu_terkunci_tidak_aktif')}
      data-testid="expired-menu-popup"
      onClick={onClose}
    >
      <div
        className="max-w-sm w-full rounded-2xl border border-red-200 p-6 shadow-2xl animate-in fade-in zoom-in duration-200 dark:border-red-800"
        style={{ backgroundColor: 'var(--card)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/30">
            <TimerOff className="h-5 w-5 text-red-600 dark:text-red-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-700 dark:bg-red-900/40 dark:text-red-300">
              <Clock3 className="h-3 w-3" aria-hidden="true" />
              {t('menu_terkunci_tidak_aktif')}
            </span>
            <h3 className="mt-1.5 text-lg font-bold leading-snug text-foreground">
              {t('menu_terkunci_tidak_aktif')}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {t('menu_terkunci_desc')}
            </p>
          </div>
        </div>

        {/* Aksi — jalur perpanjangan (rute yang masih diizinkan akun terkunci) */}
        <div className="mt-5 space-y-2.5">
          <button
            type="button"
            onClick={() => goto('/pilih-paket')}
            data-testid="expired-popup-perpanjang"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
          >
            <PackageOpen className="h-4 w-4" aria-hidden="true" />
            {t('perpanjang_sekarang')}
          </button>

          <button
            type="button"
            onClick={() => goto('/langganan-saya')}
            data-testid="expired-popup-paket-saya"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            style={{ borderColor: 'hsl(var(--border))' }}
          >
            <Crown className="h-4 w-4" aria-hidden="true" />
            {t('lihat_paket_saya')}
          </button>

          <button
            type="button"
            onClick={onClose}
            data-testid="expired-popup-tutup"
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl px-5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t('tutup')}
          </button>
        </div>
      </div>
    </div>
  )
}
