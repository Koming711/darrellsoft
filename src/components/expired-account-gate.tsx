'use client'

// ExpiredAccountGate — layar pemblokiran penuh utk akun yang MASA AKTIFNYA
// SUDAH BERAKHIR (mode "tidak aktif" — Task 155/156).
// PERMINTAAN OWNER: "apabila akun sudah expired, maka semua menu tidak bisa
// digunakan kecuali paket saya dan pilih paket untuk perpanjang".
// Dipasang di DashboardLayout menggantikan SELURUH isi aplikasi pada rute
// di luar halaman perpanjangan (/pembukaan, /langganan-saya, /pilih-paket,
// /konfirmasi-paket, /langganan/pembayaran/*). Akun terkunci tetap bisa login
// & membuka halaman perpanjangan — gate terangkat otomatis (heartbeat 10
// detik) begitu masa aktif ditambahkan kembali (perpanjangan disetujui).

import Link from 'next/link'
import {
  Clock3,
  Crown,
  LogOut,
  PackageOpen,
  RefreshCw,
  TimerOff,
  Users,
} from 'lucide-react'
import type { ExpiredLockInfo } from '@/lib/subscription'

function formatTanggalID(iso: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d)
}

interface ExpiredAccountGateProps {
  lock: ExpiredLockInfo
  rechecking: boolean
  onRecheck: () => void
  onLogout: () => void
}

export function ExpiredAccountGate({ lock, rechecking, onRecheck, onLogout }: ExpiredAccountGateProps) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center px-4 py-10"
      style={{ backgroundColor: 'var(--app-content-bg, hsl(var(--background)))' }}
      role="alert"
      aria-live="assertive"
      data-testid="expired-lock-gate"
    >
      <div className="w-full max-w-md">
        {/* Kartu utama */}
        <div
          className="rounded-2xl border shadow-sm p-6 sm:p-8 text-center"
          style={{ backgroundColor: 'var(--card, hsl(var(--card)))', borderColor: 'hsl(var(--border))' }}
        >
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40">
            <TimerOff className="h-8 w-8 text-red-600 dark:text-red-400" />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-red-700 dark:bg-red-900/40 dark:text-red-300">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            Akun Tidak Aktif
          </span>

          <h1 className="mt-3 text-xl font-bold text-foreground">Masa Aktif Akun Sudah Berakhir</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Semua menu dinonaktifkan karena masa aktif akun telah habis
            {lock.expiredAt ? (
              <>
                {' '}pada <span className="font-semibold text-foreground">{formatTanggalID(lock.expiredAt)}</span>
              </>
            ) : null}
            . Perpanjang langganan untuk membuka kembali seluruh aplikasi — data Anda tetap aman.
          </p>

          {/* Kartu status langganan */}
          {(lock.planName || lock.expiredAt) && (
            <div className="mt-5 rounded-xl border bg-muted/40 p-4 text-left" style={{ borderColor: 'hsl(var(--border))' }}>
              {lock.planName && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Paket</span>
                  <span className="text-sm font-medium text-foreground">{lock.planName}</span>
                </div>
              )}
              {lock.expiredAt && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Berakhir Pada</span>
                  <span className="text-sm font-semibold text-foreground">{formatTanggalID(lock.expiredAt)}</span>
                </div>
              )}
            </div>
          )}

          {/* Anggota grup → tanpa tombol Pilih Paket sendiri */}
          {lock.isGroupMember && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left dark:border-amber-900/50 dark:bg-amber-900/20">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                Anda anggota grup perusahaan — masa aktif akun mengikuti paket Owner grup. Silakan hubungi Owner
                grup Anda untuk memperpanjang langganan.
              </p>
            </div>
          )}

          {/* Aksi utama — hanya jalur perpanjangan */}
          <div className="mt-6 space-y-2.5">
            <Link
              href="/langganan-saya"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 min-h-[44px]"
            >
              <Crown className="h-4 w-4" aria-hidden="true" />
              Lihat Paket Saya
            </Link>

            {!lock.isGroupMember && (
              <Link
                href="/pilih-paket"
                className="flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted min-h-[44px]"
                style={{ borderColor: 'hsl(var(--border))' }}
              >
                <PackageOpen className="h-4 w-4" aria-hidden="true" />
                Pilih Paket Perpanjangan
              </Link>
            )}

            <button
              type="button"
              onClick={onRecheck}
              disabled={rechecking}
              className="flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60 min-h-[44px]"
              style={{ borderColor: 'hsl(var(--border))' }}
            >
              <RefreshCw className={`h-4 w-4 ${rechecking ? 'animate-spin' : ''}`} aria-hidden="true" />
              {rechecking ? 'Memeriksa...' : 'Periksa Status Langganan'}
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground min-h-[44px]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Keluar dari Akun
            </button>
          </div>
        </div>

        {/* Catatan otomatis */}
        <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-xs leading-relaxed text-muted-foreground">
          <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Status diperiksa otomatis setiap beberapa detik — seluruh menu terbuka kembali begitu perpanjangan
            disetujui.
          </span>
        </p>
      </div>
    </div>
  )
}
