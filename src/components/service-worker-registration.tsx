'use client'

import { useEffect } from 'react'
import { toast } from 'sonner'
import { scheduleOfflineWarmup } from '@/lib/offline-warmup'
import { requestPersistentStorage } from '@/lib/persistent-storage'

// App version - bump this when deploying new content to force users to get fresh version
const APP_VERSION = '2026-12-06-v294'

/**
 * NUDGE "Versi Baru Siap" — TANPA auto-reload.
 *
 * Sejak v142 aplikasi TIDAK PERNAH me-reload dirinya sendiri (kebijakan
 * "selalu standby"). Akibatnya halaman yang dibiarkan terbuka berhari-hari
 * terus memakai kode LAMA walau deploy baru sudah aktif di SW — bug yang
 * sudah diperbaiki di versi baru tetap terasa ada di perangkat user
 * (contoh nyata: "tambah customer tidak masuk Master Customer" padahal
 * POST 201 sukses — daftar tak di-refresh oleh bundle lama).
 *
 * Solusi seimbang: begitu SW baru selesai AKTIVASI di halaman yang sedang
 * terbuka (arti: ada deploy baru, halaman ini masih jalan dgn kode lama),
 * tampilkan TOAST kecil dengan tombol "Muat Ulang". User memilih waktu —
 * tidak ada reload mendadak, tapi update tak lagi menunggu cold start.
 */
let updateNudgeShown = false
function showUpdateNudge(): void {
  if (updateNudgeShown) return // cukup sekali per sesi halaman
  updateNudgeShown = true
  try {
    toast.info('Versi baru aplikasi siap dipakai', {
      description:
        'Muat ulang sekarang untuk mendapat perbaikan & fitur terbaru. Data tidak hilang.',
      duration: Infinity,
      action: {
        label: 'Muat Ulang',
        onClick: () => window.location.reload(),
      },
    })
  } catch {
    // sonner belum siap — abaikan (nudge berikutnya saat deploy lagi)
  }
}
const IS_DEV = process.env.NODE_ENV !== 'production'

export function ServiceWorkerRegistration() {
  useEffect(() => {
    // DEV MODE: aggressively remove any service worker + caches so the dev preview
    // always serves fresh code (stale SW was causing "halaman balik ke versi lama")
    if (IS_DEV) {
      try {
        if ('caches' in window) {
          caches.keys().then(names => names.forEach(n => caches.delete(n)))
        }
      } catch (e) {}
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(regs => {
          regs.forEach(reg => reg.unregister())
        }).catch(() => {})
      }
      return
    }

    // Always clean up old install_prompt_dismissed flag (we now use sessionStorage)
    // Also clean up old darrellsoft_installed flag that was preventing install popup from showing
    try {
      localStorage.removeItem('install_prompt_dismissed')
      localStorage.removeItem('darrellsoft_installed')
    } catch (e) {}

    // Force clear old version: check app version in localStorage
    // Baca versi TERSIMPAN SEBELUM diupdate — dipakai trigger warm-up
    // (versi berubah = deploy baru = cache asset lama sudah dibuang SW,
    // warm-up harus langsung jalan untuk mengisi ulang semua asset).
    let versionChangedForWarmup = false
    try {
      const storedVersion = localStorage.getItem('app_version')
      if (storedVersion && storedVersion !== APP_VERSION) {
        versionChangedForWarmup = true
        // Versi berubah — TANPA reload, TANPA menghapus data/cache apa pun.
        // KEBIJAKAN PERMANEN (spesifikasi B10 & K9): update/deploy TIDAK
        // boleh menghapus cache data pengguna, IndexedDB, maupun data form
        // lama di localStorage. Dulu ada cleanup key form (potong-kertas,
        // hitung-cetakan, dsb.) di sini — DIHAPUS karena itu termasuk
        // menghapus data user saat update. Kode baru otomatis aktif pada
        // kunjungan berikutnya (SW update berjalan di latar; GET data
        // cache-first → data lokal tetap tersaji).
        console.log('App version changed:', storedVersion, '→', APP_VERSION, '- tanpa hapus data/cache')

        // Simpan versi baru — TANPA reload, TANPA unregister SW
        localStorage.setItem('app_version', APP_VERSION)
      }

      if (!storedVersion) {
        localStorage.setItem('app_version', APP_VERSION)
      }
    } catch (e) {
      console.log('Version check error:', e)
    }

    // PERSISTENT STORAGE (spesifikasi J): minta browser melindungi storage
    // dari eviction otomatis (best-effort, sekali per sesi, senyap).
    requestPersistentStorage()

    // Register service worker (only after version check passes)
    if ('serviceWorker' in navigator) {
      // KEBIJAKAN "SELALU STANDBY — TANPA AUTO-REFRESH":
      // Aplikasi TIDAK PERNAH me-reload dirinya sendiri — walau tidak dipakai
      // 1 hari, 1 minggu, atau lebih, dan walau ada deploy baru di antara
      // waktu itu. Dulu ada auto-reload pada 'controllerchange' (saat SW baru
      // skipWaiting mengambil alih) — itulah penyebab "buka aplikasi setelah
      // lama tidak dipakai, kok tiba-tiba refresh". Sekarang SW baru cukup
      // mengambil alih SENYAP di latar belakang: halaman yang terbuka terus
      // berjalan tanpa reload, data tetap fresh (GET API network-first), dan
      // versi kode baru otomatis dipakai pada cold start BERIKUTNYA (buka
      // ulang aplikasi) karena navigasi HTML juga network-first. Saat
      // offline, seluruh aplikasi tersaji dari cache (offline warm-up) —
      // selalu standby tanpa refresh.
      const registerSW = () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/' })
          .then((reg) => {
            console.log('SW registered:', reg.scope)

            // OFFLINE WARM-UP: simpan SELURUH asset aplikasi (semua route +
            // chunk JS/CSS) ke Cache Storage saat online — aplikasi tetap
            // bisa dibuka penuh saat offline. Throttle internal 12 jam /
            // per versi, jalan di idle tanpa mengganggu user.
            scheduleOfflineWarmup(versionChangedForWarmup)

            // Wait for the service worker to be active
            if (reg.installing) {
              reg.installing.addEventListener('statechange', () => {
                if (reg.installing?.state === 'activated') {
                  console.log('SW activated - PWA should be installable now')
                  window.dispatchEvent(new Event('swactivated'))
                }
              })
            } else if (reg.active) {
              console.log('SW already active - PWA should be installable')
              window.dispatchEvent(new Event('swactivated'))
            }

            reg.addEventListener('updatefound', () => {
              const newWorker = reg.installing
              if (newWorker) {
                // "Update" = sudah ada SW aktif sebelumnya (bukan install
                // pertama). Bila SW BARU mencapai activated di halaman yang
                // terbuka ini, beri tahu user dgn tombol Muat Ulang.
                const isUpdate = !!reg.active
                newWorker.addEventListener('statechange', () => {
                  if (newWorker.state === 'activated') {
                    console.log('New SW activated')
                    window.dispatchEvent(new Event('swactivated'))
                    if (isUpdate) showUpdateNudge()
                  }
                })
              }
            })

            // CEK UPDATE HEMAT-REQUEST (spesifikasi K5-K8): TIDAK ADA
            // setInterval 60 detik. reg.update() hanya dijalankan:
            //   - sekali saat aplikasi dibuka (load),
            //   - saat tab kembali visible (throttle min 10 menit),
            //   - saat koneksi online kembali.
            // Semua cek SENYAP & TANPA reload — SW baru cukup siap di latar;
            // user diberi tahu + memilih waktu muat ulang (nudge di bawah).
            let lastUpdateCheck = 0
            const UPDATE_CHECK_MIN_GAP_MS = 10 * 60 * 1000
            const checkForUpdate = (bypassThrottle = false) => {
              const now = Date.now()
              if (!bypassThrottle && now - lastUpdateCheck < UPDATE_CHECK_MIN_GAP_MS) return
              lastUpdateCheck = now
              reg.update().catch(() => {})
            }
            checkForUpdate(true)
            const handleVisibleForUpdate = () => {
              if (document.visibilityState === 'visible') checkForUpdate()
            }
            document.addEventListener('visibilitychange', handleVisibleForUpdate)
            window.addEventListener('online', () => {
              checkForUpdate(true)
              // Kembali online → pastikan cache asset lengkap (mis. warm-up
              // sebelumnya terlewat karena aplikasi dibuka saat offline)
              scheduleOfflineWarmup(false)
            })
            // Bersihkan listener saat komponen unmount (SSR aman: useEffect)
            window.addEventListener('pagehide', () => {
              document.removeEventListener('visibilitychange', handleVisibleForUpdate)
            }, { once: true })
          })
          .catch((err) => console.log('SW registration failed:', err))
      }

      if (document.readyState === 'complete') {
        registerSW()
      } else {
        window.addEventListener('load', registerSW)
      }
    }

    // Lock orientation to portrait for PWA (works in standalone mode)
    if (window.matchMedia('(display-mode: standalone)').matches) {
      try {
        const orientation = screen.orientation as any
        if (orientation && orientation.lock) {
          orientation.lock('portrait').catch(() => {
            // Orientation lock not supported or not in fullscreen
          })
        }
      } catch (e) {
        // Orientation API not available
      }
    }
  }, [])

  return null
}
