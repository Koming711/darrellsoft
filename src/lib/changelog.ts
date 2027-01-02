// Changelog data for "What's New" feature
// Bump CURRENT_VERSION when deploying new features
// Catatan versi: mulai rilis ini, nomor versi changelog mengikuti nomor rilis
// aplikasi (SW) — mis. "2026-10-03-v145" = rilis v145 — supaya versi yang
// dilihat user (popup What's New & footer) sama dengan versi deploy.
// Khusus v148: label user-facing TETAP "v148" sesuai permintaan user walau ada
// fitur baru (pk→hc); yang berubah hanya tanggal prefix CURRENT_VERSION
// ("2026-10-08-v148") supaya popup What's New muncul lagi, sementara CACHE_NAME
// SW naik sendiri (v150) agar perangkat ber-cache menerima bundle terbaru.

export const CURRENT_VERSION = '2027-01-02-v338'

/** Label versi rilis yang tampil ke user (diambil dari segmen terakhir CURRENT_VERSION, mis. "v145"). */
export function releaseVersionLabel(): string {
  return CURRENT_VERSION.split('-').pop() || CURRENT_VERSION
}

export interface ChangelogEntry {
  version: string
  date: { id: string; en: string }
  title: { id: string; en: string }
  items: { id: string; en: string }[]
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2027-01-02-v338',
    date: { id: '2 Januari 2027', en: '2 January 2027' },
    title: {
      id: 'Mode Offline Permanen: Cache Tanpa Kedaluwarsa & Hemat Kuota Server',
      en: 'Permanent Offline Mode: Never-Expiring Cache & Server Quota Savings',
    },
    items: [
      {
        id: 'MODE OFFLINE PERMANEN: cache data di perangkat tidak lagi kedaluwarsa — batas lama "cache dihapus setelah 7 hari" dan "maksimal 1.000 entri" DIHAPUS. Data yang pernah dibuka tetap tersedia walau aplikasi tidak digunakan 1 bulan, 6 bulan, atau lebih, dan tetap ada setelah browser ditutup, perangkat restart, maupun update aplikasi.',
        en: 'PERMANENT OFFLINE MODE: device cache no longer expires — the old "cache deleted after 7 days" and "max 1,000 entries" limits are REMOVED. Previously opened data stays available even if the app is unused for a month, 6 months or more, surviving browser restarts, device reboots and app updates.',
      },
      {
        id: 'HEMAT KUOTA SERVER: heartbeat verifikasi sesi dikurangi dari tiap 10 DETIK menjadi hanya saat aplikasi terlihat (2 menit + saat kembali fokus/online) — dari ±8.640 request/hari menjadi puluhan saja. Cek update aplikasi tidak lagi tiap 60 detik (kini hemat: saat buka, kembali fokus/online, dan cadangan 6 jam). Semua polling notifikasi/admin hanya berjalan saat aplikasi terlihat & online; saat aplikasi tidak dipakai = nol request ke server.',
        en: 'SERVER QUOTA SAVINGS: session verification heartbeat reduced from every 10 SECONDS to visible-tab-only (2 min + on focus/online) — from ~8,640 requests/day to a few dozen. App update checks no longer every 60s (now: on load, focus/online, and a 6-hour backup). All notification/admin polling runs only while the app is visible & online; unused app = zero server requests.',
      },
      {
        id: 'MENU BARU — Pengaturan → Penyimpanan Lokal: lihat total ukuran & jumlah data tersimpan, transaksi belum tersinkron, waktu sinkron terakhir, status penyimpanan permanen, dan pemakaian kapasitas perangkat. Tombol Lihat Detail Cache, Sinkronkan Sekarang, dan Hapus Cache Secara Manual (konfirmasi dua tahap). Cache TIDAK pernah dihapus otomatis — hanya pemilik akun yang bisa menghapusnya manual; transaksi offline yang belum tersinkron tidak pernah ikut terhapus.',
        en: 'NEW MENU — Settings → Local Storage: view cache size & stored data count, unsynced transactions, last sync time, persistent-storage status, and device capacity usage. Buttons: View Cache Detail, Sync Now, and Manual Cache Deletion (two-step confirmation). Cache is NEVER deleted automatically — only the account owner can delete it manually; unsynced offline transactions are never removed.',
      },
      {
        id: 'BUKA INSTAN & TAHAN LAMA: halaman aplikasi kini dimuat langsung dari penyimpanan lokal (cache-first) tanpa menunggu server; refresh versi terbaru berjalan diam-diam di latar saat online. Transaksi yang ditolak server (mis. validasi) kini DIPARKIR di antrean (bisa dilihat & dikirim ulang manual) — tidak pernah dibuang. Idempotensi diperkuat di server untuk 14 endpoint inti (invoice, biaya, stok, surat jalan, dsb.) agar sinkronisasi ulang tidak membuat data ganda.',
        en: 'INSTANT OPEN & LONG IDLE: app pages now load instantly from local storage (cache-first); latest version refreshes silently in the background when online. Server-rejected transactions (e.g. validation) are now PARKED in the queue (viewable & re-sendable manually) instead of being discarded. Server-side idempotency added on 14 core endpoints (invoices, expenses, stock, delivery notes, etc.) so re-syncs never duplicate data.',
      },
      {
        id: 'LANGGANAN OFFLINE 30 HARI: status verifikasi server tersimpan di perangkat sebagai bukti terakhir — akun terverifikasi tetap bisa bekerja penuh selama ≤30 hari tanpa internet, dan menerima pemberitahuan + tombol Verifikasi Online setelah masa itu (data & transaksi tetap aman). Logout tidak lagi menghapus cache: login ulang akun yang sama langsung memakai data offline sebelumnya, dan isolasi antar akun tetap ketat.',
        en: '30-DAY OFFLINE ENTITLEMENT: last server verification is stored on the device — verified accounts keep working fully for up to 30 days without internet, then see a notice + Verify Online button (data & transactions stay safe). Logout no longer wipes the cache: signing back into the same account reuses previous offline data, while per-account isolation stays strict.',
      },
    ],
  },
  {
    version: '2026-12-26-v337',
    date: { id: '26 Desember 2026', en: '26 December 2026' },
    title: {
      id: 'Riwayat Pembayaran Tidak Lagi Hilang Saat Akun Dihapus',
      en: 'Payment History No Longer Disappears When an Account Is Deleted',
    },
    items: [
      {
        id: 'Perbaikan: menghapus akun di halaman Pengguna (Kelola Pengguna) kini TIDAK lagi menghapus bukti & entri pembayarannya — entri di Verifikasi Pembayaran, Riwayat Transaksi, dan Laporan tetap ada, tampil dengan nama pengirim transfer dan tanda "(akun dihapus)". Sebelumnya seluruh entri pembayaran pelanggan langsung hilang begitu akunnya dihapus sehingga bukti bayar Menunggu/Disetujui/Ditolak ikut lenyap.',
        en: 'Fix: deleting an account on the Users page no longer deletes its payment entries — rows in Payment Verification, Transaction History, and Reports remain, shown with the transfer sender name and an "(account deleted)" mark. Previously all of a customer\'s payment entries vanished the moment their account was deleted.',
      },
      {
        id: 'Arah sebaliknya juga aman: menghapus entri pembayaran di Verifikasi Pembayaran (per baris atau Hapus Semua) tidak pernah menyentuh akun pelanggan — hanya soft delete ke tab Sampah di Riwayat Transaksi dan tetap bisa dipulihkan. Riwayat pembayaran paket (Midtrans) juga dipertahankan agar omset & laporan penjualan tidak berubah.',
        en: 'The reverse direction is safe too: deleting payment entries in Payment Verification (per row or Delete All) never touches the customer account — rows are soft-deleted to the Trash tab in Transaction History and remain recoverable. Midtrans package payment records are also preserved so sales revenue & reports stay unchanged.',
      },
    ],
  },
  {
    version: '2026-12-25-v336',
    date: { id: '25 Desember 2026', en: '25 December 2026' },
    title: {
      id: 'Ringtone MP3 Pendaftaran Akun Baru + Notifikasi Sistem Makin Andal',
      en: 'MP3 Ringtone for New Account Registration + More Reliable System Notifications',
    },
    items: [
      {
        id: 'Ringtone MP3 pilihan Anda (cam-bell notification) kini juga berbunyi untuk notifikasi PENDAFTARAN AKUN BARU di dalam aplikasi — sebelumnya khusus notifikasi "sudah dibayar". Bunyi sekali per notifikasi (tanpa pengulangan), mengikuti pengaturan suara & volume di Pengaturan → Notifikasi. Notifikasi sistem di luar aplikasi tetap memakai suara bawaan perangkat (batasan platform web).',
        en: 'Your chosen MP3 ringtone (cam-bell notification) now also plays for NEW ACCOUNT REGISTRATION notifications inside the app — previously it was specific to "payment received" notifications. It plays once per notification (no looping) and follows the sound & volume settings in Settings → Notifications. Out-of-app system notifications keep using the device default sound (web platform limitation).',
      },
      {
        id: 'Perbaikan notifikasi sistem di luar aplikasi kini lengkap di satu rilis: prioritas TINGGI agar langsung tampil walau HP hemat daya, notifikasi tetap bersuara penuh saat aplikasi tidak sedang dihadapi, peringatan otomatis bila izin notifikasi browser hilang, dan panel Diagnostik Push di Pengaturan → Notifikasi untuk memeriksa perangkat & riwayat pengiriman. PENTING: perangkat harus pernah menekan "Aktifkan Notifikasi" (izin browser) sekali agar notifikasi di luar aplikasi berfungsi — cek panel Diagnostik bila belum muncul.',
        en: 'Out-of-app system notification fixes are now complete in one release: HIGH priority delivery even in battery saver mode, full sound whenever the app is not being attended, an automatic warning when the browser notification permission is lost, and a Push Diagnostics panel in Settings → Notifications to check devices & delivery history. IMPORTANT: each device must accept the notification permission once ("Enable Notifications") for out-of-app notifications to work — check the Diagnostics panel if they never appear.',
      },
    ],
  },
  {
    version: '2026-12-25-v335',
    date: { id: '25 Desember 2026', en: '25 December 2026' },
    title: {
      id: 'Notifikasi Sistem Kini Selalu Bersuara Saat App Tidak Sedang Dihadapi',
      en: 'System Notifications Now Always Sound When the App Is Not Being Viewed',
    },
    items: [
      {
        id: 'Perbaikan: notifikasi sistem di luar aplikasi kini SELALU tampil dengan suara & getar penuh (ala WhatsApp) setiap kali Anda tidak sedang melihat aplikasinya — tab aplikasi di latar, jendela tertutup jendela lain, atau aplikasi ditutup. Sebelumnya, jendela aplikasi yang terlihat tapi tidak sedang dihadapi membuat notifikasi sistem dibisukan sehingga yang terdengar hanya ringtone di dalam aplikasi dan notifikasi sistem mudah terlewat.',
        en: 'Fix: out-of-app system notifications now ALWAYS appear with full sound & vibration (WhatsApp-style) whenever you are not actively viewing the app — app tab in the background, window covered by another window, or app closed. Previously, an app window that was visible but not being attended silenced the system notification, so only the in-app ringtone was heard and the system notification was easy to miss.',
      },
      {
        id: 'Popup dan suara di dalam aplikasi tetap berbunyi hanya saat Anda benar-benar sedang membuka aplikasinya (tab terlihat dan fokus) — tanpa suara dobel.',
        en: 'The in-app popup and ringtone still play only while you are actually using the app (tab visible and focused) — without double sound.',
      },
    ],
  },
  {
    version: '2026-12-25-v334',
    date: { id: '25 Desember 2026', en: '25 December 2026' },
    title: {
      id: 'Notifikasi Di Luar Aplikasi Lebih Andal + Diagnostik Push',
      en: 'More Reliable Out-of-App Notifications + Push Diagnostics',
    },
    items: [
      {
        id: 'Perbaikan: notifikasi pembayaran (konfirmasi "sudah dibayar" untuk Admin dan hasil Disetujui/Ditolak untuk pelanggan) kini dikirim dengan prioritas TINGGI — sama seperti notifikasi pendaftaran — sehingga langsung muncul sebagai notifikasi sistem di luar aplikasi walau HP dalam mode hemat daya/Doze. Sebelumnya prioritas normal membuat Android boleh menunda pengantaran sehingga notifikasi sering tidak terlihat saat aplikasi ditutup.',
        en: 'Fix: payment notifications (payment confirmation for Admins and the Approved/Rejected result for customers) are now sent with HIGH priority — same as registration notifications — so they appear immediately as system notifications outside the app even when the phone is in battery saver/Doze mode. Previously the normal priority allowed Android to delay delivery, so notifications often never showed while the app was closed.',
      },
      {
        id: 'Perbaikan: bila izin notifikasi browser hilang/direset (mis. setelah update browser), push yang datang tidak pernah tampil tanpa penjelasan. Kini aplikasi menampilkan peringatan jelas "Notifikasi sistem tidak dapat tampil" dengan arahan mengaktifkan ulang lewat Pengaturan → Notifikasi.',
        en: 'Fix: when the browser notification permission is lost or reset (e.g. after a browser update), incoming pushes silently never appeared. The app now shows a clear "System notifications cannot appear" warning with guidance to re-enable via Settings → Notifications.',
      },
      {
        id: 'Fitur baru: panel Diagnostik Push di Pengaturan → Notifikasi — menampilkan kesehatan kunci server (VAPID), jumlah perangkat aktif, dan riwayat pengiriman push terakhir (Terkirim/Gagal/Dilewati beserta penyebabnya) sehingga masalah "notifikasi tidak muncul di luar aplikasi" bisa didiagnosa langsung dari dalam aplikasi.',
        en: 'New feature: Push Diagnostics panel in Settings → Notifications — shows server key health (VAPID), active device count, and recent push delivery results (Sent/Failed/Skipped with reasons) so out-of-app notification issues can be diagnosed directly inside the app.',
      },
    ],
  },
  {
    version: '2026-12-24-v333',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Lonceng Pembayaran Khusus Notifikasi "Sudah Dibayar"',
      en: 'Custom Payment Bell for "Paid" Notifications',
    },
    items: [
      {
        id: 'Fitur baru: suara lonceng khusus (file MP3 pilihan owner) kini berbunyi untuk notifikasi pembayaran "sudah dibayar" — saat pelanggan mengirim konfirmasi pembayaran (notifikasi MENUNGGU VERIFIKASI untuk Admin) dan saat pembayaran disetujui/lunas (notifikasi untuk pelanggan). Notifikasi penolakan tetap memakai nada generik.',
        en: 'New feature: a dedicated bell sound (owner-supplied MP3) now plays for "paid" payment notifications — when the customer sends a payment confirmation (AWAITING VERIFICATION notification for Admins) and when the payment is approved/settled (notification for the customer). Rejection notifications keep the generic tone.',
      },
      {
        id: 'Suara berbunyi sekali per notifikasi (tidak berulang), volume mengikuti setelan Pengaturan → Notifikasi, dan tersedia tombol "Lonceng Pembayaran" di bagian Tes suara. File lonceng ikut dicache agar tetap berbunyi saat offline.',
        en: 'The sound plays once per notification (no looping), follows the Settings → Notifications volume, and a "Payment bell" button was added to the Test sound section. The bell file is precached so it still plays offline.',
      },
    ],
  },
  {
    version: '2026-12-24-v332',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Notifikasi Pendaftaran Akun Baru ala WhatsApp',
      en: 'WhatsApp-Style New Account Registration Notification',
    },
    items: [
      {
        id: 'Penyempurnaan: notifikasi pendaftaran akun baru (hanya Admin & Super Admin) kini menampilkan Username pendaftar — di popup dalam aplikasi, di notifikasi sistem (OS), dan di detail notifikasi dalam daftar notifikasi.',
        en: 'Improvement: the new-account registration notification (Admin & Super Admin only) now shows the registrant Username — in the in-app popup, in the OS system notification, and in the notification detail.',
      },
      {
        id: 'Penyempurnaan: judul notifikasi OS menjadi "DARRELLSOFT – PENDAFTARAN AKUN BARU!" dengan isi ringkas ala WhatsApp: pesan verifikasi + Nama, Username, Email, Paket, dan Tanggal pendaftaran.',
        en: 'Improvement: the OS notification title is now "DARRELLSOFT – PENDAFTARAN AKUN BARU!" with WhatsApp-style concise content: verification message + Name, Username, Email, Package, and registration Date.',
      },
    ],
  },
  {
    version: '2026-12-24-v331',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Notifikasi Di Luar Aplikasi Kini Selalu Sembuh Sendiri',
      en: 'Out-of-App Notifications Now Always Self-Heal',
    },
    items: [
      {
        id: 'Perbaikan: notifikasi sistem (OS) kini tidak pernah mati diam-diam lagi — perangkat yang sempat mati di server (endpoint kedaluwarsa) didaftarkan ulang otomatis saat aplikasi dibuka, tiap 15 menit selagi aplikasi terbuka, dan saat kembali online; subscription yang dibatalkan push service dibuat ulang otomatis walau aplikasi ditutup.',
        en: 'Fix: OS-level notifications no longer die silently — devices that were deactivated server-side (expired endpoint) are re-registered automatically when the app opens, every 15 minutes while the app is open, and when back online; subscriptions revoked by the push service are rebuilt automatically even when the app is closed.',
      },
      {
        id: 'Perbaikan: pelanggan (bukan hanya admin) kini juga didaftarkan ulang perangkatnya otomatis — sebelumnya pelanggan yang logout atau ganti perangkat tidak pernah menerima notifikasi OS lagi.',
        en: 'Fix: customers (not only admins) now also get their device re-registered automatically — previously customers who logged out or switched devices never received OS notifications again.',
      },
    ],
  },
  {
    version: '2026-12-24-v330',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Popup Verifikasi Pas di Ponsel + Notifikasi Hasil Verifikasi Terkirim',
      en: 'Mobile-Fit Verification Popup + Verification Result Notification Delivered',
    },
    items: [
      {
        id: 'Perbaikan: popup "Aplikasi Belum Dapat Digunakan" kini pas di layar ponsel — lebih ringkas, tidak terpotong, dan kontennya bisa digulir bila layar pendek.',
        en: 'Fix: the "App Not Yet Usable" popup now fits phone screens — more compact, never cut off, and its content scrolls on short screens.',
      },
      {
        id: 'Perbaikan: saat Admin memverifikasi pendaftaran (menyetujui/menolak pembayaran), pelanggan kini menerima notifikasi lengkap — popup dalam aplikasi, daftar notifikasi, DAN notifikasi sistem (OS) yang muncul walau aplikasi ditutup ("PEMBAYARAN DISETUJUI!" / "PEMBAYARAN DITOLAK"). Sebelumnya notifikasi hasil verifikasi tidak pernah terkirim sebagai push.',
        en: 'Fix: when an Admin verifies a registration (approves/rejects the payment), the customer now receives the full notification — in-app popup, notification list, AND the OS-level notification that appears even when the app is closed ("PAYMENT APPROVED!" / "PAYMENT REJECTED"). Previously the verification result was never sent as a push.',
      },
    ],
  },
  {
    version: '2026-12-24-v329',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Notifikasi Konfirmasi Pembayaran Kini Muncul untuk Admin',
      en: 'Payment Confirmation Notification Now Reaches Admins',
    },
    items: [
      {
        id: 'Perbaikan: saat pelanggan mengirim bukti transfer dan menekan tombol Kirim Konfirmasi Pembayaran, Admin dan Super Admin kini menerima notifikasi lengkap — popup dalam aplikasi, daftar notifikasi, DAN notifikasi sistem (OS) yang muncul walau aplikasi ditutup. Sebelumnya notifikasi ini tidak pernah terkirim sebagai push.',
        en: 'Fix: when a customer submits their transfer proof and presses Send Payment Confirmation, Admins and Super Admins now receive the full notification — in-app popup, notification list, AND the OS-level notification that appears even when the app is closed. Previously this notification was never sent as a push.',
      },
    ],
  },
  {
    version: '2026-12-24-v328',
    date: { id: '24 Desember 2026', en: '24 December 2026' },
    title: {
      id: 'Notifikasi Pendaftaran Kini Selalu Muncul Walau Aplikasi Terbuka',
      en: 'Registration Notification Now Always Appears Even When App Is Open',
    },
    items: [
      {
        id: 'Perbaikan: notifikasi sistem (OS) pendaftaran akun baru kini SELALU tampil di semua kondisi — aplikasi terbuka, di latar belakang, maupun ditutup. Sebelumnya notifikasi tidak muncul saat aplikasi/browser terbuka di latar belakang, sehingga pendaftaran bisa terlewat. Popup dalam aplikasi tetap muncul saat aplikasi aktif, dan suara tidak berbunyi dobel.',
        en: 'Fix: the OS-level notification for new account registrations now ALWAYS appears in every state — app open, in background, or closed. Previously the notification was suppressed while the app/browser was open in the background, so registrations could be missed. The in-app popup still appears when the app is active, and sounds never double up.',
      },
    ],
  },
  {
    version: '2026-12-23-v327',
    date: { id: '23 Desember 2026', en: '23 December 2026' },
    title: {
      id: 'WhatsApp Otomatis untuk Akun yang Tidak Diperpanjang',
      en: 'Automatic WhatsApp for Non-Renewed Accounts',
    },
    items: [
      {
        id: 'Akun yang tidak diperpanjang kini otomatis menerima pesan WhatsApp ajakan aktifkan kembali / daftar akun lagi ke nomor WhatsApp yang didaftarkan — dikirim 7 hari dan 30 hari setelah masa langganan berakhir. Pesan hanya dikirim sekali per tahap (aman dari duplikat) dan otomatis berhenti bila akun diperpanjang.',
        en: 'Non-renewed accounts now automatically receive a WhatsApp message inviting them to reactivate / register again, sent to the registered WhatsApp number — 7 days and 30 days after their subscription expired. Each stage is sent only once (duplicate-safe) and stops automatically once the account is renewed.',
      },
    ],
  },
  {
    version: '2026-12-22-v326',
    date: { id: '22 Desember 2026', en: '22 December 2026' },
    title: {
      id: 'Kolom Durasi di Kelola Pengguna Dipindah ke Sebelah Kanan Kolom Role',
      en: 'Duration Column on Manage Users Moved Next to the Role Column',
    },
    items: [
      {
        id: 'Di halaman Kelola Pengguna, kolom Durasi kini berada tepat di sebelah kanan kolom Role (sebelumnya di sebelah kanan Tanggal Expired) — urutan kolom: Nama, Email, No. HP, Perusahaan, Role, Durasi, Bergabung, Tanggal Expired, Aksi.',
        en: 'On the Manage Users page, the Duration column now sits directly to the right of the Role column (previously right of Expiry Date) — column order: Name, Email, Phone, Company, Role, Duration, Joined, Expiry Date, Actions.',
      },
    ],
  },
  {
    version: '2026-12-22-v325',
    date: { id: '22 Desember 2026', en: '22 December 2026' },
    title: {
      id: 'Kolom Durasi Langganan di Halaman Kelola Pengguna',
      en: 'Subscription Duration Column on the Manage Users Page',
    },
    items: [
      {
        id: 'Halaman Kelola Pengguna Panel Admin kini menampilkan kolom DURASI — menampilkan masa langganan pelanggan (periode mulai → berakhir, mis. "1 bulan", "2 bulan", "15 hari"). Tabel desktop mendapat kolom baru di samping Tanggal Expired, dan kartu mobile menampilkan baris Durasi. Pengguna yang belum punya periode langganan ditandai "-".',
        en: 'The Admin Panel Manage Users page now shows a DURATION column — displaying each customer\'s subscription period (start → end, e.g. "1 month", "2 months", "15 days"). The desktop table gets a new column next to Expiry Date, and mobile cards display a Duration line. Users without an active subscription period show "-".',
      },
    ],
  },
  {
    version: '2026-12-22-v324',
    date: { id: '22 Desember 2026', en: '22 December 2026' },
    title: {
      id: 'Kolom Durasi Langganan di Halaman Verifikasi Pembayaran (Tab Menunggu & Disetujui)',
      en: 'Subscription Duration Column on Payment Verification Page (Pending & Approved Tabs)',
    },
    items: [
      {
        id: 'Halaman Verifikasi Pembayaran Panel Admin kini menampilkan kolom DURASI LANGGUNAN di tab Menunggu dan tab Disetujui — tabel desktop mendapat kolom baru di samping kolom Paket, dan kartu mobile menampilkan baris "Durasi" (mis. "1 bulan", "3 bulan", "15 hari"). Durasi diambil dari tagihan (beku saat tagihan dibuat, termasuk durasi panjang berdiskon 3/6/12 bulan), tab Ditolak tidak berubah.',
        en: 'The Admin Panel Payment Verification page now shows a SUBSCRIPTION DURATION column on the Pending and Approved tabs — the desktop table gets a new column next to the Package column, and mobile cards display the duration (e.g. "1 month", "3 months", "15 days"). Duration comes from the frozen invoice snapshot (including discounted long durations of 3/6/12 months); the Rejected tab is unchanged.',
      },
    ],
  },
  {
    version: '2026-12-22-v323',
    date: { id: '22 Desember 2026', en: '22 December 2026' },
    title: {
      id: 'Popup Pendaftaran di Mobile Kini di Atas Layar ala WhatsApp + Klik Item Pusat Notifikasi Langsung ke Verifikasi Akun',
      en: 'Registration Popup Now Top-of-Screen on Mobile WhatsApp-Style + Notification Center Items Open Account Verification',
    },
    items: [
      {
        id: 'Posisi popup notifikasi pendaftaran diperbaiki: di layar mobile (HP) popup kini muncul di ATAS layar selebar layar dengan animasi slide dari atas — persis seperti notifikasi WhatsApp; di desktop (lebar md ke atas) tetap di kanan bawah seperti sebelumnya. Berlaku juga untuk popup keamanan (peringatan device takeover).',
        en: 'Registration popup position fixed: on mobile screens the popup now appears at the TOP of the screen, full width, sliding in from the top — just like a WhatsApp notification; on desktop (md and wider) it stays bottom-right as before. The same applies to the security popup (device takeover warning).',
      },
      {
        id: 'Klik item pendaftaran di antrean "Pendaftar Baru" Pusat Notifikasi kini membuka halaman VERIFIKASI AKUN yang benar — Panel Admin → Pelanggan → Akun Baru dengan baris pendaftar langsung di-highlight (sebelumnya salah membuka tab pembayaran). Demovensi E2E: 4 pendaftaran contoh → popup realtime muncul di desktop (kanan bawah) & mobile (atas), tombol VERIFIKASI AKUN / LIHAT DETAIL / TUTUP berfungsi, notifikasi tersimpan di Pusat Notifikasi, dan DB terverifikasi hanya admin & superadmin yang menerima (tepat 1 notifikasi per penerima per pendaftaran).',
        en: 'Clicking a registrant item in the Notification Center "New Registrants" queue now opens the correct ACCOUNT VERIFICATION page — Admin Panel → Customers → New Accounts with the registrant row highlighted (previously it wrongly opened the payments tab). E2E demo: 4 sample registrations → realtime popup on desktop (bottom-right) & mobile (top), VERIFIKASI AKUN / LIHAT DETAIL / TUTUP buttons all work, notifications kept in Notification Center, and DB-verified only admin & superadmin receive exactly 1 notification per registration per recipient.',
      },
    ],
  },
  {
    version: '2026-12-21-v322',
    date: { id: '21 Desember 2026', en: '21 December 2026' },
    title: {
      id: 'Notifikasi Pendaftaran Akun Baru Disempurnakan ala WhatsApp + Deep-Link Verifikasi Diperbaiki',
      en: 'New Registration Notification Perfected WhatsApp-Style + Fixed Verification Deep-Link',
    },
    items: [
      {
        id: 'Notifikasi popup pendaftaran akun baru (khusus Admin & Super Admin) kini tampil lebih rapi ala notifikasi WhatsApp: baris logo & nama aplikasi DARRELLSOFT dengan tombol X di atas kartu, detail pendaftar lengkap, dan tiga tombol aksi — LIHAT DETAIL (daftar pendaftar lengkap), VERIFIKASI AKUN (baris pendaftar langsung di-highlight, siap Setujui/Tolak), dan TUTUP. Suara notifikasi dipersingkat menjadi ~1,5 detik ala WhatsApp (tetap sekali bunyi per pendaftaran, bisa dimatikan di Pengaturan → Notifikasi).',
        en: 'The new-registration popup notification (Admin & Super Admin only) now looks cleaner WhatsApp-style: a DARRELLSOFT logo & app-name bar with an X button on top, full registrant details, and three action buttons — LIHAT DETAIL (full registrant list), VERIFIKASI AKUN (registrant row highlighted, ready to Approve/Reject), and TUTUP. The notification sound is shortened to ~1.5s WhatsApp-style (still plays once per registration, can be muted in Settings → Notifications).',
      },
      {
        id: 'Deep-link notifikasi pendaftaran DIPERBAIKI: klik notifikasi (popup, push OS saat app di background, maupun Pusat Notifikasi) kini membuka halaman verifikasi akun yang benar — Panel Admin → Pelanggan → Akun Baru dengan baris pendaftar di-highlight — bukan lagi tab pembayaran. Notifikasi sistem (app background/closed di desktop & Android) kini juga tampil ringkas ala WhatsApp (nama pendaftar + paket + perlu verifikasi) dengan tombol aksi Verifikasi Akun & Lihat Detail. Keamanan role tetap ketat: hanya admin/superadmin yang menerima notifikasi & dapat membuka data pendaftar (server tolak 403 untuk role lain).',
        en: 'Registration notification deep-link FIXED: clicking the notification (popup, OS push while app is backgrounded, or Notification Center) now opens the correct account verification page — Admin Panel → Customers → New Accounts with the registrant row highlighted — no longer the payments tab. System notifications (app background/closed on desktop & Android) now show concise WhatsApp-style text (registrant name + plan + needs verification) with Verify Account & View Detail action buttons. Role security stays strict: only admin/superadmin receive the notification and can open registrant data (server returns 403 for other roles).',
      },
    ],
  },
  {
    version: '2026-12-21-v321',
    date: { id: '21 Desember 2026', en: '21 December 2026' },
    title: {
      id: 'Durasi Langganan 3/6/12 Bulan dengan Diskon untuk Basic, Pro & Premium',
      en: '3/6/12-Month Subscription Durations with Discounts for Basic, Pro & Premium',
    },
    items: [
      {
        id: 'Paket Basic, Pro, dan Premium kini punya dropdown durasi langganan: 1 Bulan, 3 Bulan (Diskon 5%), 6 Bulan (Diskon 10%), dan 12 Bulan (Diskon 15%). Harga total langsung menyesuaikan durasi yang dipilih, masa berlaku ikut diperpanjang (mis. 3 bulan = 90 hari), dan dropdown juga tersedia saat perpanjang langganan di halaman Langganan Saya.',
        en: 'Basic, Pro, and Premium plans now have a duration dropdown: 1 Month, 3 Months (5% off), 6 Months (10% off), and 12 Months (15% off). The total price instantly follows the chosen duration, validity extends accordingly (e.g. 3 months = 90 days), and the same dropdown appears when renewing on the My Subscription page.',
      },
      {
        id: 'Paket Semi Basic tetap tanpa dropdown (durasi tetap 15 hari) dan sekarang jelas tidak dapat diperpanjang dengan paket yang sama — saat diklik muncul pesan "Paket Semi Basic tidak dapat diperpanjang dengan paket yang sama" yang mengarahkan memilih paket lain (Basic, Pro, atau Premium).',
        en: 'The Semi Basic plan stays without a dropdown (fixed 15-day duration) and is now clearly non-renewable with the same package — clicking shows the message "Semi Basic cannot be renewed with the same package" directing you to pick another plan (Basic, Pro, or Premium).',
      },
    ],
  },
  {
    version: '2026-12-20-v320',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Gambar Kunci di Menu Dihapus — Popup Perpanjang Tetap Berfungsi',
      en: 'Lock Icon Removed from Menus — Renewal Popup Still Works',
    },
    items: [
      {
        id: 'Badge gambar kunci (gembok) di setiap menu akun tidak aktif DIHAPUS sesuai permintaan — menu kini tampil bersih tanpa ikon tambahan. Perilaku tidak berubah: menu terkunci tetap terlihat sedikit redup dan saat diklik tetap muncul popup "AKUN TIDAK AKTIF — perpanjang segera" dengan tombol Perpanjang Sekarang, Lihat Paket Saya, dan Tutup.',
        en: 'The lock badge image on every inactive-account menu has been REMOVED as requested — menus now look clean with no extra icon. Behavior is unchanged: locked menus still appear slightly dimmed and clicking them still shows the "AKUN TIDAK AKTIF — renew now" popup with Renew Now, View My Package, and Close buttons.',
      },
    ],
  },
  {
    version: '2026-12-20-v319',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Menu Akun Tidak Aktif Tetap Tampil — Klik Menu Muncul Popup "Perpanjang Segera"',
      en: 'Inactive Account Menus Stay Visible — Clicking Shows a "Renew Now" Popup',
    },
    items: [
      {
        id: 'Untuk akun yang masa aktifnya sudah berakhir (tidak aktif), seluruh menu kini TETAP TAMPIL di sidebar, bottom bar mobile, dan menu Lainnya — dilengkapi badge gembok merah. Sebelumnya menu lain disembunyikan total; kini owner tetap bisa melihat seluruh modul yang dimilikinya.',
        en: 'For accounts whose active period has ended (inactive), all menus now REMAIN VISIBLE in the sidebar, mobile bottom bar, and the More menu — marked with a red lock badge. Previously the other menus were hidden entirely; now the owner can still see every module they own.',
      },
      {
        id: 'Menu terkunci tidak bisa dibuka: saat diklik muncul popup "AKUN TIDAK AKTIF — Masa aktif akun sudah berakhir — menu ini tidak dapat digunakan. Perpanjang segera agar tidak terputus." dengan tombol Perpanjang Sekarang (→ Pilih Paket), Lihat Paket Saya, dan Tutup. Beranda, Paket Saya, dan Pilih Paket tetap bisa dibuka langsung seperti sebelumnya; akses lewat URL tetap ditahan layar kunci.',
        en: 'Locked menus cannot be opened: clicking them shows a popup "AKUN TIDAK AKTIF — your active period has ended — this menu is unavailable. Renew now to stay uninterrupted." with Renew Now (→ Choose Plan), View My Package, and Close buttons. Home, My Subscription, and Choose Plan remain directly accessible as before; direct URL access is still held by the lock screen.',
      },
    ],
  },
  {
    version: '2026-12-20-v318',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Akun Expired Kini Benar-Benar Tidak Aktif & Banner "Sudah Lewat N Hari"',
      en: 'Expired Accounts Are Now Truly Inactive & "Passed N Days" Banner',
    },
    items: [
      {
        id: 'Banner Beranda diperbaiki: akun yang masa aktifnya sudah lewat tadinya salah tampil "berakhir hari ini" (contoh: akun tomi — masa aktif berakhir 19 Des, dilihat 20 Des). Kini banner merah tampil benar: "Masa aktif akun Anda sudah lewat 1 hari — 19 Des 2026. Perpanjang sekarang agar tidak terputus."',
        en: 'Fixed the Home banner: accounts whose active period has already passed incorrectly showed "ends today" (example: account tomi — active period ended 19 Dec, viewed on 20 Dec). The red banner now reads correctly: "Your account active period passed 1 day ago — 19 Dec 2026. Renew now to stay uninterrupted."',
      },
      {
        id: 'Akun yang masa aktifnya sudah berakhir kini benar-benar TIDAK AKTIF: semua menu & modul bisnis terkunci — hanya Beranda (dengan banner peringatan), Paket Saya, dan Pilih Paket untuk perpanjang yang bisa dibuka. Rute lain menampilkan layar "Masa Aktif Akun Sudah Berakhir", API modul lain diblokir server (403), dan menu lain disembunyikan dari sidebar. Akun tetap bisa login & memperpanjang sendiri; seluruh menu terbuka otomatis begitu perpanjangan disetujui.',
        en: 'Accounts whose active period has ended are now truly INACTIVE: all business menus & modules are locked — only Home (with the warning banner), My Subscription, and Choose Plan for renewal remain accessible. Other routes show a "Masa Aktif Akun Sudah Berakhir" lock screen, module APIs are blocked server-side (403), and other menus are hidden from the sidebar. The account can still log in & renew on its own; all menus reopen automatically once the renewal is approved.',
      },
      {
        id: 'Halaman Langganan Saya kini menampilkan "sudah lewat N hari" (bukan "0 hari") untuk langganan yang sudah berakhir, dan akun expired tidak lagi mendapat modal "Akun Expired" ganda di beranda — cukup banner + mode perpanjangan.',
        en: 'The My Subscription page now shows "sudah lewat N hari" (instead of "0 hari") for ended subscriptions, and expired accounts no longer get a duplicate "Account Expired" modal on Home — just the banner + renewal mode.',
      },
    ],
  },
  {
    version: '2026-12-20-v317',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Tanggal Expired Akun Kini Konsisten di Semua Halaman (Beranda = Kelola Pengguna)',
      en: 'Account Expired Date Now Consistent Across All Pages (Home = Manage Users)',
    },
    items: [
      {
        id: 'Memperbaiki selisih tanggal: akun yg Tanggal Expired-nya diedit sebelum pembaruan sebelumnya tayang masih menyimpan Tanggal Berakhir langganan lama, sehingga Beranda & Langganan Saya milik akun menampilkan tanggal berbeda dari tabel Kelola Pengguna (contoh kasus: akun tomi — Kelola Pengguna 19 Des, Beranda 25 Des). Kini keduanya selalu sama: 19 Des.',
        en: 'Fixed a date mismatch: accounts whose Expired Date was edited before the previous update still kept the old subscription End Date, so the Home & My Subscription pages of that account showed a different date than the Manage Users table (example case: account tomi — Manage Users 19 Dec, Home 25 Dec). Both now always match: 19 Dec.',
      },
      {
        id: 'Menyimpan ulang form edit pengguna dengan tanggal expired yang sama kini tetap menyinkronkan Tanggal Berakhir langganan bila masih berbeda — data lama bisa pulih tanpa harus mengubah tanggal dua kali.',
        en: 'Re-saving the user edit form with the same expired date now still syncs the subscription End Date if it still differs — legacy data can be repaired without changing the date twice.',
      },
    ],
  },
  {
    version: '2026-12-20-v316',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Tanggal Expired di Kelola Pengguna Kini Ikut Mengubah Langganan di Akun',
      en: 'Expired Date Edited in Manage Users Now Updates the Account Subscription Too',
    },
    items: [
      {
        id: 'Ketika admin mengubah (atau menghapus) Tanggal Expired sebuah akun di halaman Kelola Pengguna, data langganan di akun tersebut kini ikut berubah secara otomatis — Tanggal Berakhir, status (Aktif/Akan Berakhir/Kedaluwarsa), sisa hari, dan banner di Beranda pada halaman Langganan Saya langsung menyesuaikan tanggal baru, tidak lagi berubah di tabel admin saja.',
        en: 'When the admin changes (or clears) an account Expired Date on the Manage Users page, the subscription data in that account now updates automatically — the End Date, status (Active/Expiring Soon/Expired), remaining days, and the Home banner on the My Subscription page immediately follow the new date instead of only changing in the admin table.',
      },
    ],
  },
  {
    version: '2026-12-20-v315',
    date: { id: '20 Desember 2026', en: '20 December 2026' },
    title: {
      id: 'Perpanjang Langganan Langsung ke Halaman Pembayaran',
      en: 'Renew Subscription Goes Straight to the Payment Page',
    },
    items: [
      {
        id: 'Di halaman Langganan Saya, tombol Perpanjang Langganan kini langsung membuat tagihan perpanjangan untuk paket yang sedang dipakai dan langsung membuka halaman pembayaran — tanpa melewati halaman Pilih Paket. Tombol Ganti Paket tetap menuju halaman Pilih Paket. Jika jendela perpanjangan (7 hari terakhir masa berlaku) belum terbuka, pesan penjelasan tetap ditampilkan; bila masih ada tagihan terbuka, tagihan tersebut langsung dibuka.',
        en: 'On the My Subscription page, the Renew Subscription button now directly creates a renewal invoice for the current plan and opens the payment page immediately — no longer going through the plan selection page. The Change Plan button still goes to plan selection. If the renewal window (last 7 days of validity) is not open yet, an explanatory message is shown; if an open invoice already exists, that invoice is opened directly.',
      },
    ],
  },
  {
    version: '2026-12-18-v314',
    date: { id: '18 Desember 2026', en: '18 December 2026' },
    title: {
      id: 'Bukti Pembayaran: Maks 20KB, 2 Bukti, Auto-Simpan & Unduh',
      en: 'Payment Proof: Max 20KB, 2 Proofs, Auto-Save & Download',
    },
    items: [
      {
        id: 'Di halaman detail invoice, kompresi otomatis bukti pembayaran kini maks 20KB per foto (sebelumnya 25KB) dan bisa memasang maks 2 bukti per invoice — juga untuk bukti pembayaran pelunasan. Foto langsung tersimpan otomatis saat di-upload/ganti/dihapus (tanpa tombol Simpan), dan setiap bukti kini punya tombol Unduh untuk mengunduh fotonya.',
        en: 'On the invoice detail page, payment proof auto-compression is now max 20KB per photo (previously 25KB) and up to 2 proofs can be attached per invoice — same for settlement payment proofs. Photos are saved automatically on upload/replace/remove (no save button), and each proof now has a Download button to download its photo.',
      },
    ],
  },
  {
    version: '2026-12-18-v313',
    date: { id: '18 Desember 2026', en: '18 December 2026' },
    title: {
      id: 'Bukti Pembayaran Invoice Kini Otomatis Dikompres Maks 25KB',
      en: 'Invoice Payment Proof Now Auto-Compressed to Max 25KB',
    },
    items: [
      {
        id: 'Di halaman detail invoice, upload Bukti Pembayaran (termasuk bukti pembayaran pelunasan) kini otomatis dikompres menjadi maksimal 25KB — dataJson invoice jadi jauh lebih ringan sehingga dokumen dengan bukti tetap cepat dibuka & dicetak di mobile.',
        en: 'On the invoice detail page, uploading a payment proof (including settlement payment proof) is now auto-compressed to max 25KB — the invoice dataJson stays far lighter so documents with proofs remain fast to open & print on mobile.',
      },
    ],
  },
  {
    version: '2026-12-18-v312',
    date: { id: '18 Desember 2026', en: '18 December 2026' },
    title: {
      id: 'Riwayat Invoice Kini Jauh Lebih Cepat Dimuat di Mobile',
      en: 'Invoice History Now Loads Much Faster on Mobile',
    },
    items: [
      {
        id: 'Halaman riwayat invoice (dan menu lain yang membaca daftar dokumen) kini memuat data jauh lebih ringan: foto/logo base64 yang tersimpan di tiap dokumen tidak lagi ikut dikirim ke daftar — di jaringan mobile, muat yang sebelumnya bisa puluhan MB kini hanya beberapa KB. Foto bukti & logo tetap tampil penuh di halaman Detail dan editor.',
        en: 'The invoice history page (and other menus reading document lists) now loads far lighter: base64 photos/logos stored in each document are no longer sent in list responses — on mobile networks, previously multi-MB loads are now just a few KB. Payment proof photos & logos still appear in full on the Detail page and editors.',
      },
    ],
  },
  {
    version: '2026-12-18-v311',
    date: { id: '18 Desember 2026', en: '18 December 2026' },
    title: {
      id: 'Perbaikan: Tanggal Invoice Pelunasan Tidak Lagi Mengikuti Tanggal Invoice DP',
      en: 'Fix: Settlement Invoice Date No Longer Follows the DP Invoice Date',
    },
    items: [
      {
        id: 'Saat membuat invoice pelunasan (online), tanggal dokumen kini otomatis tanggal pembuatan pelunasan — sama seperti di offline — bukan lagi tanggal invoice DP-nya.',
        en: 'When creating a settlement invoice (online), the document date is now automatically the settlement creation date — same as offline — instead of the DP invoice date.',
      },
      {
        id: 'Berlaku juga saat Tandai Lunas: dokumen pelunasan tertaut yang baru difinalisasi memakai tanggal hari ini; invoice DP tetap memakai tanggal aslinya.',
        en: 'Also applies to Mark as Paid: a newly finalized linked settlement document uses today\'s date; the DP invoice keeps its original date.',
      },
    ],
  },
  {
    version: '2026-12-17-v310',
    date: { id: '18 Desember 2026', en: '18 December 2026' },
    title: {
      id: 'Riwayat Invoice: Isi Tidak Hilang Saat Pindah Halaman',
      en: 'Invoice History: Content No Longer Flashes When Navigating',
    },
    items: [
      {
        id: 'Isi riwayat invoice kini langsung tampil saat kembali ke halaman (tidak lagi hilang lalu muncul lagi) — data disimpan di cache dan disegarkan di latar belakang.',
        en: 'Invoice history now appears instantly when returning to the page (no more disappear-then-reappear flash) — data is cached and refreshed in the background.',
      },
    ],
  },
  {
    version: '2026-12-17-v309',
    date: { id: '17 Desember 2026', en: '17 December 2026' },
    title: {
      id: 'Riwayat Invoice Mobile: Nama Pelanggan Di-bold',
      en: 'Invoice History Mobile: Customer Name Bolded',
    },
    items: [
      {
        id: 'Nama pelanggan di kartu riwayat invoice mobile (tab Invoice) kini dibuat tebal (bold), ukuran tetap 19px.',
        en: 'Customer name on the mobile invoice history card (Invoice tab) is now bolded, size stays 19px.',
      },
    ],
  },
  {
    version: '2026-12-17-v308',
    date: { id: '17 Desember 2026', en: '17 December 2026' },
    title: {
      id: 'Riwayat Invoice Mobile: Nama Pelanggan Disamakan dgn Tab Pembayaran',
      en: 'Invoice History Mobile: Customer Name Matched to Payment Tab',
    },
    items: [
      {
        id: 'Di kartu riwayat invoice mobile (tab Invoice), ukuran nama pelanggan disamakan dgn tab Pembayaran (16px -> 19px).',
        en: 'On the mobile invoice history card (Invoice tab), customer name size is matched to the Payment tab (16px -> 19px).',
      },
    ],
  },
  {
    version: '2026-12-17-v307',
    date: { id: '17 Desember 2026', en: '17 December 2026' },
    title: {
      id: 'Riwayat Pembayaran Mobile: Nama Pelanggan +2pt',
      en: 'Payment History Mobile: Customer Name +2pt',
    },
    items: [
      {
        id: 'Nama pelanggan di kartu Daftar Invoice DP tab Pembayaran (mobile) diperbesar lagi +2pt (16px -> 19px), tetap tebal.',
        en: 'Customer name on the Payment tab’s DP Invoice list card (mobile) enlarged again +2pt (16px -> 19px), still bold.',
      },
    ],
  },
  {
    version: '2026-12-17-v306',
    date: { id: '17 Desember 2026', en: '17 December 2026' },
    title: {
      id: 'Riwayat Pembayaran Mobile: Nama Pelanggan Diperbesar & Tebal',
      en: 'Payment History Mobile: Customer Name Enlarged & Bold',
    },
    items: [
      {
        id: 'Di kartu Daftar Invoice DP tab Pembayaran (mobile), nama pelanggan diperbesar +3pt dan dibuat tebal (bold) agar menonjol.',
        en: 'On the Payment tab’s DP Invoice list card (mobile), the customer name is enlarged +3pt and bolded for prominence.',
      },
    ],
  },
  {
    version: '2026-12-17-v305',
    date: { id: '17 Desember 2026', en: '17 December 2026' },
    title: {
      id: 'Riwayat Invoice Mobile: Nama Pelanggan Diperbesar',
      en: 'Invoice History Mobile: Customer Name Enlarged',
    },
    items: [
      {
        id: 'Di kartu riwayat invoice mobile, nama pelanggan kini ditampilkan lebih besar (+3pt) agar lebih mudah dibaca',
        en: 'On the mobile invoice history card, the customer name is now displayed larger (+3pt) for easier reading',
      },
    ],
  },
  {
    version: '2026-12-16-v304',
    date: { id: '16 Desember 2026', en: '16 December 2026' },
    title: {
      id: 'Riwayat Invoice: Kolom Qty + Keterangan DP',
      en: 'Invoice History: Qty Column + DP Label',
    },
    items: [
      {
        id: 'Di tabel Riwayat Invoice kini ada kolom Qty (total kuantitas semua item) di samping Jumlah Item; setiap invoice DP kini diberi keterangan/badge "DP" (violet) di nomornya — berlaku di tabel desktop dan kartu mobile',
        en: 'The Invoice History table now has a Qty column (total quantity across all items) next to the item count; each DP invoice now shows a "DP" badge (violet) on its number — applies to both the desktop table and mobile cards',
      },
    ],
  },
  {
    version: '2026-12-16-v303',
    date: { id: '16 Desember 2026', en: '16 December 2026' },
    title: {
      id: 'Tab Periode Riwayat: 2 Baris di Mobile (Tanpa Geser)',
      en: 'History Period Tabs: 2 Rows on Mobile (No Swipe)',
    },
    items: [
      {
        id: 'Di halaman riwayat invoice (mobile), tab periode (Hari ini / Minggu ini / Bulan ini / Tahun ini / Custom / Semua) kini WRAP menjadi 2 baris alih-alih digeser horizontal — semua tab langsung terlihat tanpa scroll, dan kotak pencarian menempati baris penuh di bawahnya',
        en: 'On the invoice history page (mobile), the period tabs (Today / This Week / This Month / This Year / Custom / All) now WRAP into 2 rows instead of a horizontal swipe scroll — every tab is visible at once without scrolling, and the search box takes a full row below them',
      },
    ],
  },
  {
    version: '2026-12-16-v302',
    date: { id: '16 Desember 2026', en: '16 December 2026' },
    title: {
      id: 'Nomor Invoice Berlanjut Lintas Bulan, Reset per Tahun',
      en: 'Invoice Numbering Continues Across Months, Resets per Year',
    },
    items: [
      {
        id: 'Nomor urut invoice (INV/PEL/PO/SJ/SPK) kini BERLANJUT TERUS walaupun bulan berganti (mis. Jan #0005 → Feb #0006), tetapi RESET ke 0001 saat tahun berganti (Des #0099 → Jan tahun baru #0001) — counter terpisah per tahun, bulan tetap lanjut, nomor lama tidak pernah dipakai ulang',
        en: 'Document sequence numbers (INV/PEL/PO/SJ/SPK) now CONTINUE across month changes (e.g. Jan #0005 → Feb #0006) but RESET to 0001 when the year changes (Dec #0099 → Jan of new year #0001) — the counter is now year-scoped, months keep advancing within a year, and old numbers are never reused',
      },
    ],
  },
  {
    version: '2026-12-16-v301',
    date: { id: '16 Desember 2026', en: '16 December 2026' },
    title: {
      id: 'Tanggal Invoice Pelunasan: Tanggal Dibuat, Bukan Tanggal DP',
      en: 'Pelunasan Invoice Date: Creation Date, Not DP Date',
    },
    items: [
      {
        id: 'Saat membuat invoice pelunasan, tanggal invoice kini otomatis terisi tanggal hari ini (tanggal pelunasan dibuat) — bukan tanggal invoice DP yang dilunasi — sehingga tanggal dokumen pelunasan mencerminkan kapan pelunasan benar-benar dicatat',
        en: 'When creating a pelunasan (final-payment) invoice, the invoice date now defaults to today (when the pelunasan is created) instead of the original DP invoice date, so the pelunasan document reflects when the settlement was actually recorded',
      },
    ],
  },
  {
    version: '2026-12-13-v300',
    date: { id: '13 Desember 2026', en: '13 December 2026' },
    title: {
      id: 'Ambil dari Kontak HP: Halaman Serupa Phone Book',
      en: 'Take from Device Contacts: Phone-Book-Style Page',
    },
    items: [
      {
        id: 'Di popup Tambah Pelanggan (HP), tombol "Ambil dari Kontak HP" kini membuka halaman "Kontak HP" dengan tampilan SAMA seperti Phone Book — tombol kembali, pencarian instan, dan daftar kontak bergaya identik (avatar inisial, nama, nomor telepon); kontak yang diambil dari picker HP langsung tampil di daftar, ketuk kontak untuk mengisi Nama & Telepon ke form',
        en: 'In the Add Customer popup (mobile), the "Ambil dari Kontak HP" button now opens a "Kontak HP" page styled JUST like the Phone Book — back button, instant search, and an identical contact list (initial avatars, name, phone number); contacts picked from the device picker appear right in the list, tap one to fill Name & Phone into the form',
      },
      {
        id: 'Bisa memilih beberapa kontak dari HP sekaligus, ditambah lagi kapan saja lewat tombol "Pilih Kontak HP…", dan hasil pencarian bekerja sama persis seperti di halaman Phone Book',
        en: 'Pick multiple device contacts at once, add more anytime via the "Pilih Kontak HP…" button, and search works exactly like on the Phone Book page',
      },
    ],
  },
  {
    version: '2026-12-13-v299',
    date: { id: '13 Desember 2026', en: '13 December 2026' },
    title: {
      id: 'Popup Tambah Pelanggan: Halaman Phone Book Realtime di HP',
      en: 'Add Customer Popup: Realtime Phone Book Page on Mobile',
    },
    items: [
      {
        id: 'Tombol "Phone Book" di popup Tambah Pelanggan kini membuka halaman phone book layar penuh berisi daftar pelanggan tersimpan yang REALTIME — otomatis terbarui tanpa menutup halaman, lengkap dengan indikator Live, waktu sinkron terakhir, dan pencarian instan (nama/kode/nomor); ketuk kontak untuk mengisi Nama & Telepon ke form',
        en: 'The "Phone Book" button in the Add Customer popup now opens a full-screen phone book page listing saved customers in REALTIME — auto-refreshing live with a Live indicator, last-sync time, and instant search (name/code/number); tap a contact to fill Name & Phone into the form',
      },
      {
        id: 'Tombol phone book kini tampil di SEMUA perangkat (tidak lagi hanya Chrome Android); fitur "Isi dari kontak HP" (Chrome Android) tetap tersedia di dalam halaman phone book',
        en: 'The phone book button now appears on ALL devices (no longer Chrome Android only); the device-contacts fill (Chrome Android) remains available inside the phone book page',
      },
    ],
  },
  {
    version: '2026-12-13-v298',
    date: { id: '13 Desember 2026', en: '13 December 2026' },
    title: {
      id: 'Hitung Ongkos Cetak & Harga Kertas: Dropdown Seperti Desktop di HP',
      en: 'Printing Cost & Paper Price Calculators: Desktop-style Dropdowns on Mobile',
    },
    items: [
      {
        id: 'Halaman Hitung Ongkos Cetak: dropdown Mesin (Ongkos Cetak 1 & 2) di HP tidak lagi membuka picker bawaan yang merubah tampilan halaman — sekarang panel dropdown dalam aplikasi sama seperti tampilan desktop',
        en: 'Printing Cost page: the Machine dropdowns (Printing Cost 1 & 2) on phones no longer open the native picker that changes the page appearance — now an in-app dropdown panel identical to desktop',
      },
      {
        id: 'Halaman Hitung Harga Kertas: dropdown Nama Suplier dan Jenis Kertas juga diganti panel dropdown dalam aplikasi bergaya desktop',
        en: 'Paper Price Calculator page: the Supplier Name and Paper Type dropdowns are also replaced with desktop-style in-app dropdown panels',
      },
    ],
  },
  {
    version: '2026-12-13-v297',
    date: { id: '13 Desember 2026', en: '13 December 2026' },
    title: {
      id: 'Hitung Finishing Mobile: Dropdown Seperti Desktop + Tombol Kembali',
      en: 'Mobile Finishing Calculator: Desktop-style Dropdown + Back Button',
    },
    items: [
      {
        id: 'Di HP, klik "Pilih Finishing" tidak lagi membuka picker bawaan yang merubah tampilan halaman — sekarang membuka panel dropdown dalam aplikasi yang tampilan & perilakunya sama seperti desktop (sama dengan halaman Hitung Cetakan)',
        en: 'On phones, tapping "Pilih Finishing" no longer opens the native picker that changes the page appearance — it now opens an in-app dropdown panel that looks and behaves exactly like desktop (same as the Hitung Cetakan page)',
      },
      {
        id: 'Tombol "Kembali" baru di halaman Hitung Finishing (khusus mobile) untuk kembali ke halaman sebelumnya dengan cepat',
        en: 'New "Kembali" (Back) button on the Finishing Calculator page (mobile only) to quickly return to the previous page',
      },
    ],
  },
  {
    version: '2026-12-08-v296',
    date: { id: '8 Desember 2026', en: '8 December 2026' },
    title: {
      id: 'Fix: Pesanan Ulang Invoice (Customer Sama) Kini Bisa Disimpan',
      en: 'Fix: Repeat Orders (Same Customer) Can Now Be Saved',
    },
    items: [
      {
        id: 'Perbaikan: membuat invoice dengan customer & isi yang sama di tanggal berbeda tidak lagi ditolak sebagai "duplikat" — sebelumnya invoice baru tidak pernah tersimpan sehingga tidak muncul di Riwayat Invoice (terutama invoice bertanggal hari ini)',
        en: 'Fixed: creating an invoice with the same customer and items on a different date is no longer rejected as a "duplicate" — previously the new invoice was never saved so it did not appear in Invoice History (especially invoices dated today)',
      },
      {
        id: 'Proteksi double-submit tetap berjalan: dokumen dengan isi identik pada tanggal yang sama masih ditolak satu kali, dengan pesan yang lebih jelas',
        en: 'Double-submit protection remains: documents with identical content on the same date are still rejected once, now with a clearer message',
      },
    ],
  },
  {
    version: '2026-12-07-v295',
    date: { id: '7 Desember 2026', en: '7 December 2026' },
    title: {
      id: 'Kolom Aksi di Riwayat Invoice: Edit & Lunas',
      en: 'Action Column on Invoice History: Edit & Mark Paid',
    },
    items: [
      {
        id: 'Baru: kolom Aksi di tabel Riwayat Invoice (desktop) dan di setiap kartu (mobile) berisi ikon Edit untuk membuka invoice langsung di editor (tombol berubah jadi "Update" — data tersimpan ke invoice yang sama, bukan dokumen baru) dan tombol "Lunas" untuk menandai invoice lunas cepat',
        en: 'New: an Action column on the Invoice History table (desktop) and on each card (mobile) with an Edit icon that opens the invoice directly in the editor (the save button becomes "Update" — changes are saved to the same invoice, not a new document) and a "Lunas" button for quick mark-as-paid',
      },
      {
        id: 'Tombol "Lunas" hanya tampil pada invoice yang belum lunas dan membuka dialog konfirmasi; menandai lunas ikut menyinkronkan dokumen tertaut (Invoice DP ⇄ Invoice Pelunasan) — sama dengan halaman Detail Invoice',
        en: 'The "Lunas" button only appears on unpaid invoices and opens a confirmation dialog; marking as paid also syncs the linked documents (DP invoice ⇄ Settlement invoice) — same as the Invoice Detail page',
      },
    ],
  },
  {
    version: '2026-12-07-v294',
    date: { id: '7 Desember 2026', en: '7 December 2026' },
    title: {
      id: 'Tombol Tandai Lunas di Detail Invoice DP & Pelunasan',
      en: 'Mark-as-Paid Button on DP & Settlement Invoice Detail',
    },
    items: [
      {
        id: 'Baru: tombol "Tandai Lunas" kini tersedia di halaman Detail Invoice untuk invoice DP dan Invoice Pelunasan saat statusnya masih belum lunas (sebelumnya invoice DP hanya punya tombol "Buat Invoice Pelunasan")',
        en: 'New: the "Tandai Lunas" (Mark as Paid) button is now available on the Invoice Detail page for DP invoices and Settlement invoices while their status is still unpaid (previously DP invoices only had the "Buat Invoice Pelunasan" button)',
      },
      {
        id: 'Status selalu konsisten: menandai Invoice Pelunasan lunas ikut menandai lunas Invoice DP pemiliknya, dan menandai Invoice DP lunas ikut menandai lunas Invoice Pelunasan tertautnya — tanggal pelunasan terisi otomatis hari ini di kedua dokumen',
        en: 'Status always in sync: marking a Settlement invoice as paid also marks its parent DP invoice as paid, and marking a DP invoice as paid also marks its linked Settlement invoice as paid — the settlement date is auto-filled with today on both documents',
      },
    ],
  },
  {
    version: '2026-11-29-v293',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Hitung Ongkos Cetak Desktop Kini 3 Kolom',
      en: 'Hitung Ongkos Cetak Now 3 Columns on Desktop',
    },
    items: [
      {
        id: 'Baru: pada layar desktop, halaman Hitung Ongkos Cetak kini tersusun 3 kolom sejajar — Informasi | Ongkos Cetak (Mesin 1) | Ongkos Cetak 2 (Mesin 2) — sehingga kedua mesin bisa diisi dan dibandingkan berdampingan; hasil kalkulasi tampil sebagai panel penuh di bawahnya (rincian di kiri, tombol aksi di kanan)',
        en: 'New: on desktop screens, the Hitung Ongkos Cetak page is now arranged in 3 side-by-side columns — Information | Printing Cost (Machine 1) | Printing Cost 2 (Machine 2) — so both machines can be filled and compared next to each other; the calculation results appear as a full-width panel below (details on the left, action buttons on the right)',
      },
      {
        id: 'Tampilan mobile tidak berubah: kartu tetap tersusun ke bawah dengan urutan yang sama (Informasi → Ongkos Cetak → Ongkos Cetak 2 → Hasil Kalkulasi), kini dengan kartu terpisah yang lebih rapi',
        en: 'The mobile view is unchanged: cards remain stacked in the same order (Information → Printing Cost → Printing Cost 2 → Calculation Results), now with tidier separate cards',
      },
    ],
  },
  {
    version: '2026-11-29-v292',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Tombol Invoice Baru di Hitung Ongkos Cetak',
      en: 'New Invoice Button on Hitung Ongkos Cetak',
    },
    items: [
      {
        id: 'Baru: tombol “Cetak” di Hitung Ongkos Cetak diganti menjadi tombol “Invoice” — klik untuk langsung menuju layar “Buat Invoice Baru”; data hitungan (nama customer, nama cetakan, mesin, jumlah warna, jumlah lembar, dan grand total ongkos cetak) otomatis tersimpan ke Riwayat Ongkos Cetak dan terisi ke invoice, siap dicek dan dicetak',
        en: 'New: the “Cetak” (Print) button on Hitung Ongkos Cetak is replaced by an “Invoice” button — clicking it goes straight to the “Buat Invoice Baru” (Create New Invoice) screen; the calculation data (customer name, print name, machine, color count, sheet count, and grand total printing cost) is automatically saved to Printing Cost History and filled into the invoice, ready to review and print',
      },
      {
        id: 'Data hitungan yang sama tidak disimpan ganda — bila sudah ada di Riwayat Ongkos Cetak, tombol Invoice langsung membuka invoice dari data yang sudah tersimpan (pola sama dengan tombol Invoice di Hitung Cetakan & Hitung Finishing)',
        en: 'Identical calculations are not duplicated — when the data already exists in Printing Cost History, the Invoice button opens the invoice from the saved data directly (same pattern as the Invoice button on Hitung Cetakan & Hitung Finishing)',
      },
    ],
  },
  {
    version: '2026-11-29-v291',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Tombol Invoice Baru di Hitung Finishing',
      en: 'New Invoice Button on Hitung Finishing',
    },
    items: [
      {
        id: 'Baru: tombol “Cetak” di Hitung Finishing diganti menjadi tombol “Invoice” — klik untuk langsung menuju layar “Buat Invoice Baru”; data hitungan (nama customer, nama cetakan, ukuran, daftar finishing, jumlah lembar, dan total biaya) otomatis tersimpan ke Riwayat Finishing dan terisi ke invoice, siap dicek dan dicetak',
        en: 'New: the “Cetak” (Print) button on Hitung Finishing is replaced by an “Invoice” button — clicking it goes straight to the “Buat Invoice Baru” (Create New Invoice) screen; the calculation data (customer name, print name, size, finishing list, sheet count, and total cost) is automatically saved to Finishing History and filled into the invoice, ready to review and print',
      },
      {
        id: 'Data hitungan yang sama tidak disimpan ganda — bila sudah ada di Riwayat Finishing, tombol Invoice langsung membuka invoice dari data yang sudah tersimpan (pola sama dengan tombol Invoice di Hitung Cetakan)',
        en: 'Identical calculations are not duplicated — when the data already exists in Finishing History, the Invoice button opens the invoice from the saved data directly (same pattern as the Invoice button on Hitung Cetakan)',
      },
    ],
  },
  {
    version: '2026-11-29-v290',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Tombol Cetak Halaman Hitung Diperbaiki',
      en: 'Print Buttons on Calculation Pages Fixed',
    },
    items: [
      {
        id: 'Perbaikan: tombol “Cetak” di Hitung Finishing (juga Hitung Harga Kertas & Hitung Ongkos Cetak) tidak lagi membuka halaman lain — dilaporkan malah membuka halaman “Buat Invoice Baru” di browser mobile/PWA — karena jendela cetak kini dibuka dengan cara yang sama seperti Hitung Cetakan yang sudah terbukti stabil (popup tanpa parameter ukuran + fallback iframe bila popup diblokir, disertai pesan jelas agar izin popup diberikan)',
        en: 'Fixed: the “Cetak” (Print) button on Hitung Finishing (also Hitung Harga Kertas & Hitung Ongkos Cetak) no longer opens other pages — reported to unexpectedly open the “Buat Invoice Baru” (Create Invoice) page on mobile browsers/PWA — because the print window now opens the same proven way as Hitung Cetakan (sized-features-free popup + iframe fallback when popups are blocked, with a clear message to allow popups)',
      },
      {
        id: 'Dialog cetak kini dipicu dari dalam dokumen yang dicetak (bukan dari halaman asal) sehingga lebih andal di perangkat mobile; isi/hasil cetak tidak berubah sama sekali',
        en: 'The print dialog is now triggered from within the printed document itself (not from the originating page), making it more reliable on mobile devices; the printed content/output is completely unchanged',
      },
    ],
  },
  {
    version: '2026-11-29-v289',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Daftar Invoice DP Mobile Kini Satu Baris',
      en: 'DP Invoice List Now Single Row on Mobile',
    },
    items: [
      {
        id: 'Permintaan owner: kartu invoice DP di tab Pembayaran (mobile) kini menampilkan Total, DP, dan Sisa berdampingan dalam SATU baris (3 kolom sejajar) — tidak lagi menumpuk tiga baris — sehingga kartu lebih ringkas; angka 9 digit otomatis mengecil ke 11px dan 10 digit ke atas ke 10px agar tetap muat per kolom di layar 320–375px tanpa terpotong',
        en: 'Owner request: DP invoice cards in the Payments tab (mobile) now show Total, DP, and Remaining side by side in ONE row (3 aligned columns) instead of three stacked lines, making cards more compact; 9-digit numbers automatically shrink to 11px and 10+ digits to 10px so each value fits its column on 320–375px screens without wrapping',
      },
      {
        id: 'Pengaman tetap aktif: bila font sistem diperbesar atau angka lebih panjang lagi, teks dipecah di dalam kolomnya sendiri (break-all) tanpa keluar kartu atau menumpuk kolom sebelah; tampilan desktop (tabel Daftar Invoice DP) tidak berubah sama sekali',
        en: 'Safety nets remain active: with enlarged system fonts or longer numbers, text wraps within its own column (break-all) without escaping the card or overlapping neighbouring columns; the desktop table view (DP invoice list) is completely unchanged',
      },
    ],
  },
  {
    version: '2026-11-29-v288',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Tampilan Mobile Tab Pembayaran Dirapikan',
      en: 'Payments Tab Mobile Layout Tidied Up',
    },
    items: [
      {
        id: 'Kotak “Total Piutang” di tab Pembayaran (mobile) kini ditumpuk rapi: angka besar tampil penuh di baris sendiri dan keterangan “N invoice DP · N pelunasan” pindah ke bawahnya — sebelumnya angka 9 digit ke atas (mis. Rp130.864.197) bisa menumpuk teks keterangan di layar sempit (320–360px)',
        en: 'The “Total Piutang” box in the Payments tab (mobile) is now stacked neatly: large numbers display in full on their own line with the “N DP invoices · N settlements” caption moved below — previously 9-digit numbers (e.g. Rp130,864,197) could overlap the caption on narrow screens (320–360px)',
      },
      {
        id: 'Kartu invoice DP di mobile kini menampilkan Total/DP/Sisa menumpuk satu per satu (3 kolom kembali di layar ≥640px) sehingga angka tidak lagi terpotong dua baris di tengah (mis. “Rp98.765.4 / 32”), dan nominal pelunasan selalu satu baris penuh tanpa menumpuk tanggal; tampilan desktop tidak berubah',
        en: 'DP invoice cards on mobile now show Total/DP/Remaining stacked one by one (3 columns return on screens ≥640px) so numbers are no longer cut mid-digit across two lines (e.g. “Rp98,765.4 / 32”), and settlement amounts always stay on a single full line without covering the date; desktop display is unchanged',
      },
    ],
  },
  {
    version: '2026-11-29-v287',
    date: { id: '29 November 2026', en: '29 November 2026' },
    title: {
      id: 'Tampilan Mobile Riwayat Invoice Dirapikan',
      en: 'Invoice History Mobile Layout Tidied Up',
    },
    items: [
      {
        id: 'Kotak “Total Invoice” & “Total Profit” di tab Riwayat Invoice tidak lagi meluber/menumpuk kartu sebelah di layar mobile — angka besar (9 digit ke atas, mis. Rp123.456.789) otomatis menyesuaikan ukuran agar tetap muat rapi di dalam kotaknya di semua lebar layar (320–375px)',
        en: 'The “Total Invoice” & “Total Profit” boxes in the Invoice History tab no longer overflow/overlap the neighboring card on mobile — large numbers (9 digits and up, e.g. Rp123,456,789) automatically adjust their size to fit neatly inside their box at all screen widths (320–375px)',
      },
      {
        id: 'Nilai total pada kartu invoice mobile (tab Riwayat, kartu pelunasan, kartu invoice DP di tab Pembayaran) dan kartu “Nilai Penjualan” di halaman Riwayat Penjualan kini juga aman dari angka panjang — teks melipat di dalam kartu, tidak pernah keluar border atau menutupi elemen lain; tampilan desktop tidak berubah',
        en: 'Totals on mobile invoice cards (History tab, settlement sub-cards, DP invoice cards in the Payments tab) and the “Sales Value” card on the Sales History page are also safe from long numbers — text wraps inside the card, never crossing borders or covering other elements; desktop display is unchanged',
      },
    ],
  },
  {
    version: '2026-11-28-v286',
    date: { id: '28 November 2026', en: '28 November 2026' },
    title: {
      id: 'Perhitungan Persentase Margin Diperbaiki',
      en: 'Margin Percentage Calculation Fixed',
    },
    items: [
      {
        id: 'Persentase margin di popup Tambah Harga Customer (juga popup Tambah Barang & Buat Invoice, serta popup di halaman Barang) kini dihitung dari Harga MODAL: profit ÷ harga modal × 100 — modal Rp10.000, harga jual Rp15.000 → Margin 50%. Sebelumnya dihitung dari harga jual (33,3%) sehingga dianggap salah',
        en: 'The margin percentage in the Add Customer Price popup (also the Add Item & Create Invoice popups, plus the Items page popup) is now calculated from the MODAL price: profit ÷ cost price × 100 — cost Rp10,000, selling price Rp15,000 → 50% margin. Previously it was divided by the selling price (33.3%), which was considered wrong',
      },
      {
        id: 'Kasus khusus: margin bisa lebih dari 100% bila untung melebihi modal, tetap muncul peringatan merah “rugi!” bila harga jual < modal, dan bila modal 0 (Rp) persentase tidak ditampilkan (hanya profit rupiah)',
        en: 'Special cases: the margin can exceed 100% when profit exceeds cost, the red “loss!” warning still appears when the selling price < cost, and when the cost is 0 (Rp) the percentage is hidden (only the rupiah profit shows)',
      },
    ],
  },
  {
    version: '2026-11-28-v285',
    date: { id: '28 November 2026', en: '28 November 2026' },
    title: {
      id: 'Menu Pintas Dihapus dari Beranda',
      en: 'Quick Menu Removed from Home',
    },
    items: [
      {
        id: 'Seksi "Menu Pintas" di bagian bawah Beranda dihapus sesuai permintaan — halaman kini ditutup langsung oleh seksi Plutang Dagang tanpa deretan tautan cepat di bawahnya',
        en: 'The "Quick Menu" section at the bottom of Home has been removed as requested — the page now ends directly with the Trade Receivables section without a row of quick links below it',
      },
      {
        id: 'Semua fitur tidak hilang — Master Customer, Barang, Riwayat Invoice, Laba Kotor, Hutang & Piutang Dagang, dan Purchase Order tetap bisa dibuka lewat menu sidebar / navigasi seperti biasa',
        en: 'No features are lost — Master Customer, Items, Invoice History, Gross Profit, Payables & Receivables, and Purchase Orders remain accessible via the sidebar menu / navigation as usual',
      },
    ],
  },
  {
    version: '2026-11-25-v284',
    date: { id: '28 November 2026', en: '28 November 2026' },
    title: {
      id: 'Beranda Kini 3 Kolom di Layar Desktop',
      en: 'Home Now Uses a 3-Column Layout on Desktop Screens',
    },
    items: [
      {
        id: 'Tampilan baru: kartu utama Beranda disusun 3 kolom mulai layar desktop (768px ke atas, mencakup laptop & tablet landscape) — Grafik Penjualan (lebar 2 kolom) berdampingan dengan Status Invoice, lalu Pelanggan Teratas, Produk Terlaris, dan Pengingat Jatuh Tempo berjajar rapi 3 kolom; Invoice Terbaru tampil penuh 1 baris agar tabelnya tetap lega',
        en: 'New layout: the main Home cards are arranged in 3 columns starting from desktop screens (768px and up, covering laptops & landscape tablets) — Sales Chart (2 columns wide) beside Invoice Status, then Top Customers, Best-Selling Products, and Due-Date Reminders neatly in a 3-column row; Latest Invoices spans the full row so its table stays roomy',
      },
      {
        id: 'Responsif: layar mobile (< 768px) tetap 1 kolom bertumpuk tanpa overflow — semua kartu, grafik, dan tombol tetap berfungsi seperti biasa',
        en: 'Responsive: mobile screens (< 768px) stay a single stacked column without overflow — all cards, charts, and buttons keep working as before',
      },
    ],
  },
  {
    version: '2026-11-25-v283',
    date: { id: '28 November 2026', en: '28 November 2026' },
    title: {
      id: 'Tab Halaman Langganan Saya Rapi di Layar Mobile',
      en: 'My Subscription Page Tabs Are Now Tidy on Mobile Screens',
    },
    items: [
      {
        id: 'Perbaikan tampilan mobile: tombol tab di halaman Langganan Saya (Ringkasan / Tagihan / Riwayat Pembayaran) tidak lagi terpotong atau menumpuk di layar kecil — tab ketiga memakai label pendek "Pembayaran" di mobile dan teks sedikit diperkecil agar ketiganya muat rapi satu baris penuh',
        en: 'Mobile layout fix: the tabs on the My Subscription page (Ringkasan / Tagihan / Riwayat Pembayaran) are no longer cut off or overlapping on small screens — the third tab uses a shorter "Pembayaran" label on mobile with slightly smaller text so all three fit neatly in one full-width row',
      },
      {
        id: 'Tampilan desktop tidak berubah: label lengkap "Riwayat Pembayaran" tetap ditampilkan pada layar besar, tinggi tab sedikit ditambah di mobile agar lebih mudah disentuh',
        en: 'Desktop view is unchanged: the full "Riwayat Pembayaran" label still shows on larger screens, while tab height is slightly increased on mobile for easier tapping',
      },
    ],
  },
  {
    version: '2026-11-25-v282',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Tanggal Expired di Beranda Kini Sama dengan Halaman Langganan Saya',
      en: 'Expiry Date on Home Now Matches the My Subscription Page',
    },
    items: [
      {
        id: 'Perbaikan: tanggal expired di Beranda (kotak paket & banner) kini diambil dari tanggal berakhir LANGGANAN — sama persis dengan "Tanggal Berakhir" di halaman Langganan Saya. Sebelumnya Beranda memakai batas login akun yang pada akun lama bernilai +7 hari masa tenggang, sehingga tampil beda dari Langganan Saya',
        en: 'Fix: the expiry date shown on the Home page (package box & banner) now comes from the subscription end date — exactly the same as "Tanggal Berakhir" on the My Subscription page. Previously Home used the account login limit, which on older accounts is +7 days of grace period, causing it to differ from My Subscription',
      },
      {
        id: 'Sisa hari & status (Aktif / Akan Berakhir / Kedaluwarsa) di Beranda ikut dihitung dari tanggal berakhir langganan; fallback ke batas login akun hanya bila langganan belum memiliki tanggal berakhir',
        en: 'Days remaining & status (Aktif / Akan Berakhir / Kedaluwarsa) on Home are now computed from the subscription end date as well; the account login limit is only used as a fallback when the subscription has no end date yet',
      },
    ],
  },
  {
    version: '2026-11-25-v281',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Kotak Nama Paket di Beranda Diperkecil & Dipindah ke Bawah Kata-Kata Mutiara',
      en: 'Package Name Box on Home Made Smaller & Moved Below the Daily Quote',
    },
    items: [
      {
        id: 'Kotak nama paket yang dipilih di Beranda kini tampil KECIL (satu baris ramping) tepat di bawah kotak kata-kata mutiara harian — sebelumnya berupa kotak besar di atas sapaan; klik tetap membuka halaman Langganan Saya',
        en: 'The selected package name box on the Home page now appears SMALL (a single slim row) right below the daily quote pill — previously a large box above the greeting; tapping it still opens the My Subscription page',
      },
      {
        id: 'Status warna tetap dipertahankan: amber "Menunggu Verifikasi" selagi pembayaran diperiksa admin, emerald "Aktif s/d …" saat berjalan, amber "Berakhir …" saat hampir berakhir, merah "Kedaluwarsa" saat berakhir',
        en: 'Status colors are preserved: amber "Menunggu Verifikasi" while the payment is being reviewed, emerald "Aktif s/d …" while active, amber "Berakhir …" when almost expiring, red "Kedaluwarsa" when expired',
      },
    ],
  },
  {
    version: '2026-11-25-v280',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Alur Daftar Akun Baru: Langsung ke Beranda + Popup Data Perusahaan + Kotak Paket di Beranda',
      en: 'New-Account Flow: Straight to Home + Company Data Popup + Package Box on Home',
    },
    items: [
      {
        id: 'Setelah mengirim konfirmasi pembayaran (bukti bayar terunggah) di halaman pembayaran pendaftaran akun baru, aplikasi otomatis langsung masuk ke Beranda dan popup "Lengkapi Data Perusahaan" muncul untuk diisi — setelah disimpan, popup "Menunggu Verifikasi Admin" tampil otomatis sampai pembayaran disetujui',
        en: 'After sending the payment confirmation (proof uploaded) on the new-account registration payment page, the app goes straight to the Home page and the "Lengkapi Data Perusahaan" (Complete Company Data) popup opens automatically — once saved, the "Waiting for Admin Verification" popup appears automatically until the payment is approved',
      },
      {
        id: 'Baru: kotak tombol nama paket yang dipilih di Beranda — tampil "Menunggu Verifikasi" (amber) selagi pembayaran diperiksa admin, "Aktif s/d …" (emerald) saat langganan berjalan, "Kedaluwarsa" (merah) saat berakhir; mengetuk kotak membuka halaman Langganan Saya',
        en: 'New: a box-style button showing the selected package name on the Home page — shows "Menunggu Verifikasi" (amber) while the payment is being reviewed, "Aktif s/d …" (emerald) while the subscription is active, "Kedaluwarsa" (red) when expired; tapping the box opens the My Subscription page',
      },
    ],
  },
  {
    version: '2026-11-25-v279',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Tombol "Simpan ke Harga Customer" di Halaman Hitung Cetakan',
      en: '"Save to Customer Price" Button on the Print Calculation Page',
    },
    items: [
      {
        id: 'Perubahan label: tombol "Simpan ke Master Barang" di halaman Hitung Cetakan diganti menjadi "Simpan ke Harga Customer" (versi desktop dan mobile) — nama tombol kini sesuai fungsinya: perhitungan tersimpan sebagai harga khusus untuk customer yang dipilih',
        en: 'Label change: the "Simpan ke Master Barang" (Save to Item Master) button on the Print Calculation page is renamed to "Simpan ke Harga Customer" (Save to Customer Price) on both desktop and mobile — the button name now matches its function: the calculation is saved as a dedicated price for the selected customer',
      },
      {
        id: 'Pesan konfirmasi ikut disesuaikan: setelah menyimpan dengan customer terpilih muncul "tersimpan ke Harga Customer" (tanpa customer tetap "tersimpan ke Master Barang"), sehingga umpan balik konsisten dengan nama tombol',
        en: 'Confirmation messages updated to match: saving with a selected customer now shows "tersimpan ke Harga Customer" (without a customer it still says "tersimpan ke Master Barang"), keeping the feedback consistent with the button name',
      },
    ],
  },
  {
    version: '2026-11-25-v278',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Pembayaran Ulang Paket yang Sama Ditolak Selagi Langganan Masih Aktif — Expired Akun Tidak Lagi Terlihat Dobel',
      en: 'Repeat Payment for the Same Package Is Rejected While the Subscription Is Still Active — Account Expiry No Longer Looks Doubled',
    },
    items: [
      {
        id: 'Perbaikan: pembayaran ulang untuk paket yang SAMA kini ditolak dengan pesan yang jelas selagi langganan masih aktif dan masa berlakunya masih jauh — sebelumnya pembayaran ganda diam-diam menumpuk sisa hari (kasus nyata: paket Pro 30 hari tercatat dibayar 2× → expired akun tampil 24 Januari 2027 padahal yang diharapkan 25 Desember 2026)',
        en: 'Fix: paying again for the SAME package is now rejected with a clear message while the subscription is still active and far from its end — previously duplicate payments silently stacked remaining days (real case: a 30-day Pro package recorded as paid twice showed the account expiring 24 January 2027 instead of the expected 25 December 2026)',
      },
      {
        id: 'Perpanjangan tetap tersedia saat memasuki 7 hari terakhir masa berlaku (selaras dengan banner "Perpanjang Sekarang" di Beranda) serta untuk akun yang sudah kedaluwarsa — pesan penolakan menampilkan tanggal berakhir langganan dan tanggal kapan perpanjangan bisa dilakukan',
        en: 'Renewal remains available once the subscription enters its last 7 days (aligned with the "Perpanjang Sekarang" banner on the Home page) and for already-expired accounts — the rejection message shows the current end date and the date renewal opens',
      },
      {
        id: 'Registrasi akun baru, ganti paket, dan akun kedaluwarsa/masa tenggang tidak berubah: akun baru tetap bisa memilih dan membayar paket apa pun, penggantian paket tetap dimulai dari tanggal persetujuan',
        en: 'New account registration, plan changes, and expired/grace-period accounts are unchanged: new accounts can still choose and pay for any package, and switching packages still starts from the approval date',
      },
    ],
  },
  {
    version: '2026-11-25-v277',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Tanggal Expired Akun Kini Selalu Sesuai Masa Berlaku Paket yang Dipilih',
      en: 'Account Expiry Date Now Always Matches the Selected Package Validity Period',
    },
    items: [
      {
        id: 'Perbaikan: setelah pembayaran paket disetujui admin, tanggal expired akun kini = masa berlaku paket yang dipilih (mis. paket 30 hari → expired 30 hari dari aktivasi) — sebelumnya tanggal expired ditambah masa tenggang 7 hari (paket 30 hari tampil expired 37 hari, mis. 1 Januari 2027 padahal masa berlaku 25 Desember 2026)',
        en: 'Fix: after the admin approves a package payment, the account expiry date now equals the selected package validity period (e.g. a 30-day package expires 30 days from activation) — previously the grace period (7 days) was added on top (a 30-day package showed a 37-day expiry, e.g. 1 January 2027 even though the actual period ended 25 December 2026)',
      },
      {
        id: 'Saat memilih paket berbayar di alur pendaftaran akun baru, tanggal expired akun langsung mengikuti masa berlaku paket yang dipilih (bukan lagi masa trial) sejak tagihan dibuat — tetap menunggu verifikasi admin sebelum aplikasi bisa digunakan',
        en: 'When choosing a paid package during new account registration, the account expiry date immediately follows the selected package validity period (no longer the trial period) from the moment the invoice is created — admin verification is still required before the app can be used',
      },
      {
        id: 'Masa tenggang tetap berlaku: akun yang melewati masa berlaku masih bisa login & menggunakan aplikasi selama masa tenggang langganan berjalan — kini dikelola otomatis tanpa mengubah data tanggal expired akun',
        en: 'Grace period still applies: accounts past their validity can still log in and use the app while the subscription grace period lasts — now handled automatically without altering the account expiry date data',
      },
    ],
  },
  {
    version: '2026-11-25-v276',
    date: { id: '25 November 2026', en: '25 November 2026' },
    title: {
      id: 'Beranda — Tanda Jelas Saat Langganan Berakhir / Hampir Berakhir',
      en: 'Home — Clear Indicator When the Subscription Has Expired / Is About to Expire',
    },
    items: [
      {
        id: 'Baru: saat masa aktif akun sudah lewat, halaman Beranda kini menampilkan banner MERAH mencolok "Langganan Telah Berakhir" di paling atas (berisi tanggal berakhir + tombol Perpanjang Sekarang) — sebelumnya tidak ada tanda apa pun sehingga pengguna tidak sadar langganannya sudah berakhir',
        en: 'New: when the account validity period has passed, the Home page now shows a prominent RED banner "Langganan Telah Berakhir" (Subscription Has Ended) at the very top — with the end date and a "Perpanjang Sekarang" (Renew Now) button — previously there was no indicator at all, so users did not realize their subscription had expired',
      },
      {
        id: 'Peringatan dini: 7 hari sebelum masa aktif habis, Beranda menampilkan banner KUNING "Langganan Akan Berakhir" (sisa hari + tanggal berakhir + tombol perpanjang); banner otomatis hilang saat langganan kembali aktif dan selalu menampilkan status TERBARU (tidak terpaku cache) — sumber tanggal sama dengan batas login & Panel Admin',
        en: 'Early warning: within 7 days of expiry, the Home page shows an AMBER banner "Langganan Akan Berakhir" (Subscription About to End) with the remaining days, end date, and a renew button; the banner disappears automatically once the subscription is active again and always reflects the LATEST status (never stuck on cache) — sourced from the same account expiry date used by the login boundary and the Admin Panel',
      },
    ],
  },
  {
    version: '2026-11-24-v275',
    date: { id: '24 November 2026', en: '24 November 2026' },
    title: {
      id: 'Panel Admin — Kolom "Tanggal Expired" di Kelola Pengguna Kini Selalu Menunjukkan Tanggal Akun (Konsisten dengan Popup Edit)',
      en: 'Admin Panel — "Tanggal Expired" Column in User Management Now Always Shows the Account Date (Consistent with Edit Popup)',
    },
    items: [
      {
        id: 'Perbaikan: setelah Tanggal Expired diedit lewat popup "Edit Pengguna", kolom "Tanggal Expired" di tabel Kelola Pengguna kini langsung menunjukkan tanggal yang baru — sebelumnya baris pemilik grup menampilkan tanggal berakhirnya langganan grup (bukan tanggal akun), sehingga tabel tampak tidak berubah setelah diedit',
        en: 'Fix: after the Expiry Date is edited via the "Edit Pengguna" (Edit User) popup, the "Tanggal Expired" column in the User Management table now immediately shows the new date — previously, group owner rows displayed the group subscription end date (not the account date), so the table appeared unchanged after editing',
      },
      {
        id: 'Kolom "Tanggal Expired" (tampilan desktop, mobile, dan panel detail) kini selalu menampilkan tanggal expired akun — sama persis dengan yang bisa diedit di popup; masa langganan grup tetap tampil di header detail grup',
        en: 'The "Tanggal Expired" column (desktop view, mobile view, and detail panel) now always shows the account expiry date — exactly what can be edited in the popup; the group subscription period remains visible in the group detail header',
      },
    ],
  },
  {
    version: '2026-11-24-v274',
    date: { id: '24 November 2026', en: '24 November 2026' },
    title: {
      id: 'Panel Admin — Edit Pengguna: Bisa Edit Tanggal Bergabung & Tanggal Expired (Field Password Dihapus)',
      en: 'Admin Panel — Edit User: Join Date & Expiry Date Now Editable (Password Field Removed)',
    },
    items: [
      {
        id: 'Popup "Edit Pengguna" di Panel Admin (menu Pengguna) kini punya kolom "Tanggal Bergabung" dan "Tanggal Expired" yang bisa diedit: tanggal bergabung = tanggal akun dibuat, tanggal expired = batas berlaku akun (kosongkan = tanpa batas) — perubahan tercatat di audit log',
        en: 'The "Edit Pengguna" (Edit User) popup in the Admin Panel (Pengguna menu) now has editable "Tanggal Bergabung" (Join Date) and "Tanggal Expired" (Expiry Date) fields: join date = account creation date, expiry date = account validity limit (leave empty = no limit) — changes are recorded in the audit log',
      },
      {
        id: 'Field "Password Baru" dihapus dari popup Edit Pengguna sesuai permintaan — reset password tidak lagi tersedia dari popup ini',
        en: 'The "Password Baru" (New Password) field has been removed from the Edit User popup as requested — password reset is no longer available from this popup',
      },
    ],
  },
  {
    version: '2026-11-24-v273',
    date: { id: '24 November 2026', en: '24 November 2026' },
    title: {
      id: 'Popup Selamat pada Login Pertama Setelah Akun Berbayar Diverifikasi Admin',
      en: 'Congratulations Popup on First Login After Admin Verifies Paid Account',
    },
    items: [
      {
        id: 'Akun baru yang datanya lengkap, paketnya sudah dibayar, dan sudah diverifikasi admin kini disambut popup "Selamat!!!" pada saat pertama kali login dan masuk: popup menampilkan nama paket yang dibeli serta tanggal berlaku akun s/d kapan',
        en: 'New accounts with complete data, a paid package, and admin verification are now greeted with a "Selamat!!!" (Congratulations) popup the first time they log in: the popup shows the purchased package name and the account validity date',
      },
      {
        id: 'Popup hanya tampil satu kali — menutupnya menandai status di server, sehingga login berikutnya langsung masuk ke beranda tanpa popup; bila user menutup browser sebelum sempat menutup popup, popup akan tampil lagi pada login berikutnya',
        en: 'The popup appears only once — closing it marks the status on the server, so the next login goes straight to the home page without the popup; if the user closes the browser before dismissing the popup, it will appear again on the next login',
      },
    ],
  },
  {
    version: '2026-11-23-v272',
    date: { id: '23 November 2026', en: '23 November 2026' },
    title: {
      id: 'Halaman File Drop: Tombol Unduh untuk File di Server (Streaming)',
      en: 'File Drop Page: Download Button for Server Files (Streaming)',
    },
    items: [
      {
        id: 'Halaman Transfer File ke Server kini punya tombol "Unduh" untuk setiap file di daftar "File di server" — mengatasi file workspace yang tidak bisa dikirim lewat chat karena kebesaran: file diunduh langsung lewat browser dengan respons streaming, jadi ukuran file ratusan MB tetap bisa',
        en: 'The Transfer File to Server page now has a "Unduh" (Download) button for every file in the "File di server" list — solving large workspace archives that cannot be sent via chat because of their size: files download directly through the browser with a streaming response, so even hundreds of MB work',
      },
      {
        id: 'Download streaming tanpa memuat file utuh ke memori, nama file asli dipertahankan, wajib login, dan tervalidasi hanya mengizinkan file yang benar-benar ada di folder upload (aman dari path traversal)',
        en: 'Streaming download without loading the whole file into memory, original file names preserved, login required, and validated to only allow files that actually exist in the upload folder (safe from path traversal)',
      },
    ],
  },
  {
    version: '2026-11-23-v271',
    date: { id: '23 November 2026', en: '23 November 2026' },
    title: {
      id: 'Potong Kertas: Posisi Kolom Panjang & Lebar Potongan Ditukar (Tab Otomatis)',
      en: 'Paper Cutting: Length & Width Input Positions Swapped (Auto Tab)',
    },
    items: [
      {
        id: 'Halaman Potong Kertas, tab Otomatis (permintaan owner): urutan kolom input ukuran potongan ditukar — kolom "Panjang Potongan (cm)" kini berada di kiri (pertama) dan "Lebar Potongan (cm)" di kanan (kedua)',
        en: 'Paper Cutting page, Auto tab (owner request): the cut size input columns have been swapped — "Panjang Potongan (cm)" (Cut Length) now sits on the left (first) and "Lebar Potongan (cm)" (Cut Width) on the right (second)',
      },
      {
        id: 'Tidak ada perubahan cara kerja — nilai yang tersimpan tetap benar (panjang = dimensi potongan H, lebar = dimensi potongan W); berlaku juga di tampilan mobile',
        en: 'No behavior changed — saved values remain correct (length = cut dimension H, width = cut dimension W); also applies on mobile view',
      },
    ],
  },
  {
    version: '2026-11-23-v270',
    date: { id: '23 November 2026', en: '23 November 2026' },
    title: {
      id: 'Potong Kertas: Label "Tinggi Potongan" Menjadi "Panjang Potongan"',
      en: 'Paper Cutting: "Cut Height" Label Renamed to "Cut Length"',
    },
    items: [
      {
        id: 'Halaman Potong Kertas (permintaan owner): teks label kolom input "Tinggi Potongan (cm)" diganti menjadi "Panjang Potongan (cm)" — berlaku di tampilan desktop maupun mobile; pesan validasi "Isi lebar & tinggi potongan" dan pesan error API juga ikut disesuaikan menjadi "panjang potongan"',
        en: 'Paper Cutting page (owner request): the "Cut Height (cm)" input label has been renamed to "Cut Length (cm)" (Panjang Potongan) — applies to both desktop and mobile views; the "Isi lebar & tinggi potongan" validation message and the API error message were updated to match as well',
      },
      {
        id: 'Tidak ada perubahan cara kerja perhitungan — kolom ini tetap mewakili dimensi potongan (H) seperti sebelumnya, hanya penamaan yang diperbarui',
        en: 'No calculation behavior changed — this field still represents the cut dimension (H) as before; only the naming was updated',
      },
    ],
  },
  {
    version: '2026-11-23-v269',
    date: { id: '23 November 2026', en: '23 November 2026' },
    title: {
      id: 'Hitung Cetakan: Form Otomatis Bersih Setelah Simpan/Update',
      en: 'Print Calculation: Form Auto-Clears After Save/Update',
    },
    items: [
      {
        id: 'Perubahan alur halaman Hitung Cetakan (permintaan owner): setelah klik Simpan Riwayat maupun Update Riwayat, form kini OTOMATIS di-reset bersih — semua kolom (nama cetakan, ukuran bahan & potong, jumlah pesanan, harga kertas, biaya lain, foto lampiran) dikosongkan dan nomor berikutnya langsung tampil, siap untuk hitungan baru tanpa perlu klik tombol Reset dulu',
        en: 'Print Calculation page flow change (owner request): after clicking Save History or Update History, the form now automatically resets — all fields (item name, paper & cut sizes, order quantity, paper price, other costs, attachment photo) are cleared and the next number appears immediately, ready for a new calculation without pressing the Reset button first',
      },
      {
        id: 'Berlaku di tampilan desktop & mobile (tombol sama); data lama yang sudah disimpan tetap aman di tab Riwayat dan bisa dibuka lagi kapan saja lewat tombol Buka/Restore — panel status sinkron Potong Kertas juga ikut bersih dari form',
        en: 'Applies to both desktop & mobile views (same button); previously saved data stays safe in the History tab and can be reopened anytime via the Open/Restore button — the Paper Cutting sync status panel is also cleared from the form',
      },
    ],
  },
  {
    version: '2026-11-22-v268',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Perbaikan Error Konsol di Kartu Status Server',
      en: 'Console Error Fix on the Server Status Card',
    },
    items: [
      {
        id: 'Perbaikan error konsol (hydration) di tab Manajemen Perangkat: indikator "Respons server" memakai kerangka pemuatan <div> di dalam paragraf <p> yang tidak valid pada HTML — kini diganti elemen div agar tidak memunculkan error di console browser saat kartu memeriksa status server',
        en: 'Fixed a console (hydration) error on the Device Management tab: the "Respons server" indicator rendered a <div> loading skeleton inside a <p> paragraph, which is invalid HTML — it now uses a div element so no error appears in the browser console while the card checks server status',
      },
      {
        id: 'Tampilan dan perilaku kartu Status Server tidak berubah — hanya perbaikan struktur elemen yang benar secara HTML',
        en: 'The Server Status card looks and behaves exactly the same — purely an HTML structure correctness fix',
      },
    ],
  },
  {
    version: '2026-11-22-v267',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Hapus Pengguna Kini Menghapus Semua Data Terkait',
      en: 'Deleting a User Now Removes All Related Data',
    },
    items: [
      {
        id: 'Perbaikan Kelola Pengguna: saat akun dihapus, SELURUH data yang berhubungan ikut dihapus permanen — sebelumnya hanya data langganan yang terhapus sementara dokumen bisnis (customer, barang, invoice, surat jalan, purchase order, riwayat hitung cetak & potong kertas, stok bahan, master harga), salinan backup, sesi login perangkat, dan keanggotaan grup dibiarkan menjadi baris hantu di database',
        en: 'Manage Users fix: deleting an account now permanently removes ALL related data — previously only subscription data was deleted while business documents (customers, items, invoices, delivery notes, purchase orders, print calculation & paper cutting history, material stock, price masters), backup copies, device sessions and group memberships were left behind as ghost rows',
      },
      {
        id: 'Grup yang dimiliki akun ikut dihapus (anggota grup tetap bertahan sebagai akun mandiri), keanggotaan akun di grup lain ikut terhapus, tautan lead pendaftaran dilepas, dan nomor WhatsApp bekas akun langsung bebas untuk pendaftaran ulang — semuanya dalam satu transaksi aman dengan ringkasan jumlah baris yang dihapus',
        en: 'Groups owned by the account are deleted too (group members remain as standalone accounts), memberships in other groups are removed, registration lead links are released, and the account WhatsApp number becomes immediately free for re-registration — all in one safe transaction with a summary of deleted row counts',
      },
      {
        id: 'Dialog konfirmasi hapus kini menjelaskan cakupan penuh yang akan dihapus; jejak audit "akun dihapus" tetap dicatat untuk riwayat admin',
        en: 'The delete confirmation dialog now explains the full deletion scope; the "account deleted" audit trail is still recorded for admin history',
      },
    ],
  },
  {
    version: '2026-11-22-v266',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'File Backup Excel Tidak Lagi Ratusan MB',
      en: 'Excel Backup Files No Longer Hundreds of MB',
    },
    items: [
      {
        id: 'Perbaikan file backup/Excel (worksheet) yang membengkak sampai ratusan MB: kolom foto pekerjaan (base64 ±300-400KB per baris) di Riwayat Hitung Cetakan & Riwayat Potong Kertas tidak lagi ditulis ke sheet data backup — dari pengujian, 1 baris berfoto dulu menambah ±300KB ke setiap unduhan',
        en: 'Fixed backup/Excel worksheet files bloating to hundreds of MB: the work photo column (±300-400KB base64 per row) on Print Calculation & Paper Cutting history is no longer written into backup data sheets — in testing, a single row with a photo used to add ±300KB to every download',
      },
      {
        id: 'Berlaku untuk semua unduhan backup: Backup Database (Pengaturan), Auto Backup, backup per tabel riwayat (Hitung Cetakan, Potong Kertas, dll.) dan backup master — foto bukan bagian data tabel sehingga restore tetap aman (foto diisi null, pola sama dengan backup harga per customer yang sudah lebih dulu mengecualikan foto)',
        en: 'Applies to every backup download: Database Backup (Settings), Auto Backup, per-table history backups (Print Calculation, Paper Cutting, etc.) and master backups — photos are not part of table data so restore stays safe (photo fills as null, same pattern as the per-customer price backup that already excluded photos)',
      },
      {
        id: 'Salinan JSON backup yang tersimpan di Riwayat Backup kini ikut ringan (dari ±600KB per file berfoto menjadi ±10KB di pengujian) sehingga tabel backup di database tidak lagi menimbun ratusan MB; backup lama yang besar otomatis tergantikan lewat retensi 7 file',
        en: 'The JSON backup copies stored in Backup History are now lightweight too (from ±600KB per photo-bearing file to ±10KB in testing) so the backup table in the database no longer hoards hundreds of MB; old large backups rotate out automatically via the 7-file retention',
      },
    ],
  },
  {
    version: '2026-11-22-v265',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Pending Akun: Popup Detail dan Tombol WhatsApp',
      en: 'Pending Accounts: Detail Popup and WhatsApp Button',
    },
    items: [
      {
        id: 'Tab Pending Akun otomatis memuat akun yang berhasil mendaftar sampai pembayarannya disetujui, dengan tombol Muat Ulang sehingga pendaftar baru langsung terlihat tanpa membuka ulang halaman',
        en: 'The Pending Accounts tab automatically lists accounts that finished registering until their payment is approved, with a Refresh button so new registrants appear without reloading the page',
      },
      {
        id: 'Mengklik baris tabel (desktop) atau kartu (mobile) membuka popup detail berisi data lengkap akun: username, email, no. HP, alamat, catatan, paket, nomor tagihan beserta nominal dan statusnya, tanggal daftar, dan status akun',
        en: 'Clicking a table row (desktop) or card (mobile) opens a detail popup with the complete account data: username, email, phone, address, notes, package, invoice number with amount and status, registration date, and account status',
      },
      {
        id: 'Tombol "Kirim ke WhatsApp" di popup membuka WhatsApp dengan pesan ajakan lanjut pembayaran yang terisi otomatis sesuai paket/tagihan; nomor HP dinormalisasi ke format internasional (08… menjadi 62…) dan tombol nonaktif bila no. HP kosong',
        en: 'A "Send via WhatsApp" button in the popup opens WhatsApp with a payment-continuation invitation prefilled from the package/invoice data; phone numbers are normalized to international format (08… becomes 62…) and the button is disabled when no phone number exists',
      },
    ],
  },
  {
    version: '2026-11-22-v264',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Riwayat Penjualan: Kotak Statistik dan Tab Pending Akun',
      en: 'Sales History: Stat Boxes and Pending Accounts Tab',
    },
    items: [
      {
        id: 'Tiga kotak statistik baru di tab Penjualan: Jumlah Akun (akun pembeli unik yang sudah membayar), Total Hari Ini, dan Total Bulan Ini — pendapatan dihitung menurut kalender Asia/Jakarta agar transaksi pagi hari tidak salah periode',
        en: 'Three new stat boxes on the Sales tab: Account Count (unique paying accounts), Total Today, and Total This Month — revenue follows the Asia/Jakarta calendar so early-morning transactions land in the right period',
      },
      {
        id: 'Tab bagian baru "Pending Akun" berisi akun yang sudah mendaftar tetapi belum menyelesaikan pembayaran, lengkap dengan username, email, no. HP, alamat/catatan, paket yang dipilih, nomor tagihan beserta nominal dan statusnya, tanggal daftar, serta status akun — tabel di desktop dan kartu di mobile, ditambah kotak pencarian sendiri dan badge jumlah di tabnya',
        en: 'A new "Pending Accounts" section tab lists accounts that registered but have not completed payment, complete with username, email, phone, address/notes, chosen package, invoice number with amount and status, registration date, and account status — table on desktop, cards on mobile, plus its own search box and a count badge on the tab',
      },
      {
        id: 'Akun internal admin dan anggota grup di bawah owner tidak dihitung sebagai pending (konsisten dengan kartu Total Akun Terdaftar), dan popup perincian Beranda Admin tetap bekerja seperti sebelumnya',
        en: 'Internal admin accounts and group members under an owner are not counted as pending (consistent with the Registered Accounts card), and the Admin Home detail popup still works exactly as before',
      },
    ],
  },
  {
    version: '2026-11-22-v263',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Riwayat Penjualan: Kolom Tanggal Expired, Foto Bukti, dan Filter Lengkap',
      en: 'Sales History: Expiry Date Column, Payment Proof Photo, and Full Filters',
    },
    items: [
      {
        id: 'Dua kolom baru di tabel Riwayat Penjualan: Tgl. Expired (akhir masa berlaku langganan yang dibayar tagihan tersebut) dan Bukti — icon foto bukti bayar yang bisa diklik untuk melihat foto bukti yang diunggah pelanggan, atau icon redup bila tidak ada bukti',
        en: 'Two new columns in the Sales History table: Expiry Date (the end of the subscription period paid by that invoice) and Proof — a clickable payment proof photo icon showing the photo uploaded by the customer, or a dim icon when there is no proof',
      },
      {
        id: 'Tab filter periode baru: Hari Ini, Minggu Ini, Bulan Ini, Tahun Ini, Custom (rentang tanggal Dari–Sampai), dan Semua — ditambah dropdown Bulan dan dropdown Tahun pada tab Semua serta kotak pencarian akun/tagihan/paket yang selalu tersedia',
        en: 'New period filter tabs: Today, This Week, This Month, This Year, Custom (From–To date range), and All — plus Month and Year dropdowns on the All tab and an always-available search box for account/invoice/package',
      },
      {
        id: 'Baris Total di bawah tabel kini mengikuti filter aktif beserta jumlah transaksinya, dan popup perincian Beranda Admin tetap bekerja seperti sebelumnya',
        en: 'The Total row under the table now follows the active filter along with the transaction count, and the Admin Home detail popup still works exactly as before',
      },
    ],
  },
  {
    version: '2026-11-22-v262',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Riwayat Penjualan Sekarang Tampil seperti Popup Pendapatan Bulan Ini',
      en: 'Sales History Now Looks like the This-Month Revenue Popup',
    },
    items: [
      {
        id: 'Halaman Riwayat Penjualan di menu Laporan Panel Admin kini tampil persis seperti popup perincian Pendapatan Bulan Ini di Beranda Admin: tabel Akun, Keterangan, Jumlah, Tanggal, Status ditambah baris Total rupiah di bawahnya',
        en: 'The Sales History page in the Admin Panel Reports menu now looks exactly like the This-Month Revenue detail popup on the Admin Home: an Account, Description, Amount, Date, Status table with a rupiah Total row underneath',
      },
      {
        id: 'Sumber data disamakan dengan popup: daftar penjualan = pembayaran paket langganan yang dibayar dan disetujui lewat Verifikasi Pembayaran, sehingga angka Riwayat Penjualan selalu sama dengan Beranda Admin dan Laporan',
        en: 'The data source now matches the popup: sales list = subscription package payments that were paid and approved via Payment Verification, so Sales History figures always match the Admin Home and Reports',
      },
      {
        id: 'Tampilan lama berbasis data demo Midtrans (filter bulanan, kartu ringkasan, hapus per baris, popup data pendaftar) digantikan gaya popup yang lebih sederhana dan konsisten',
        en: 'The old view based on Midtrans demo data (monthly filter, summary cards, per-row delete, registrant popup) is replaced by this simpler, consistent popup style',
      },
    ],
  },
  {
    version: '2026-11-22-v261',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Tab Harian, Mingguan, Bulanan, dan Tahunan Dihapus dari Menu Laporan',
      en: 'Daily, Weekly, Monthly, and Yearly Tabs Removed from the Reports Menu',
    },
    items: [
      {
        id: 'Menu Laporan kini hanya berisi tiga sub-tab: Penjualan, Audit, dan Akun — tab Harian/Mingguan/Bulanan/Tahunan tidak lagi ditampilkan sesuai permintaan',
        en: 'The Reports menu now contains only three sub-tabs: Sales, Audit, and Accounts — the Daily/Weekly/Monthly/Yearly tabs are no longer shown as requested',
      },
      {
        id: 'Tautan lama ke tab yang dihapus otomatis jatuh ke tab Penjualan sebagai isi default menu Laporan',
        en: 'Old links to the removed tabs automatically fall back to the Sales tab as the default Reports content',
      },
    ],
  },
  {
    version: '2026-11-22-v260',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Menu Baru di Laporan: Akun — Daftar Pendaftar dengan CRUD',
      en: 'New Reports Menu Tab: Accounts — Registered Accounts List with CRUD',
    },
    items: [
      {
        id: 'Sub-menu baru "Akun" di menu Laporan Panel Admin: daftar seluruh akun yang mendaftar (Semua/Baru/Aktif/Expired/Ditolak) lengkap dengan pencarian nama, username, HP, dan email',
        en: 'New "Accounts" sub-tab in the Admin Panel Reports menu: list of all registered accounts (All/New/Active/Expired/Rejected) with search by name, username, phone, and email',
      },
      {
        id: 'CRUD lengkap: admin bisa menambah pendaftaran akun manual (mis. pendaftar lewat WhatsApp), mengubah data akun (kontak, kredensial, role, status, masa berlaku, alamat, catatan), dan menghapus baris pendaftaran dengan dialog konfirmasi',
        en: 'Full CRUD: admins can manually add account registrations (e.g. WhatsApp sign-ups), edit account data (contact, credentials, role, status, expiry, address, notes), and delete registration rows with a confirmation dialog',
      },
      {
        id: 'Aman: menu ini hanya menyentuh data pendaftaran — akun Pengguna sistem yang sudah terhubung, langganan, dan data bisnis tidak ikut terhapus',
        en: 'Safe: this menu only touches registration records — linked system user accounts, subscriptions, and business data are never removed',
      },
    ],
  },
  {
    version: '2026-11-22-v259',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Pendapatan Dihitung dari Verifikasi Pembayaran (Bukti Bayar Disetujui)',
      en: 'Revenue Now Counted from Verified Payments (Approved Proofs)',
    },
    items: [
      {
        id: 'Omset di Laporan Harian/Mingguan/Bulanan/Tahunan serta Pendapatan di Beranda kini dihitung dari bukti pembayaran yang DISETUJUI lewat halaman Verifikasi Pembayaran — jumlah dan nilainya persis sama di semua halaman (2 pembayaran = Rp398.827)',
        en: 'Revenue in Daily/Weekly/Monthly/Yearly Reports and on the Home page is now counted from payment proofs APPROVED via the Payment Verification page — counts and values match exactly across all pages (2 payments = Rp398,827)',
      },
      {
        id: 'Tagihan invoice lama yang berstatus disetujui tanpa bukti pembayaran (sisa alur lama) tidak lagi dihitung sebagai pendapatan, sehingga tidak ada lagi angka yang membengkak',
        en: 'Legacy invoices marked approved without a payment proof are no longer counted as revenue, eliminating inflated figures',
      },
    ],
  },
  {
    version: '2026-11-22-v258',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Beranda Admin: Pendapatan Kini Sama dengan Menu Laporan',
      en: 'Admin Home: Revenue Now Matches the Reports Menu',
    },
    items: [
      {
        id: 'Total Pendapatan Disetujui & Pendapatan Bulan Ini di Beranda Admin kini dihitung dari sumber yang sama dengan menu Laporan (tagihan paket disetujui) — angka keduanya selalu cocok',
        en: 'Total Approved Revenue & This Month\'s Revenue on the Admin Home are now calculated from the same source as the Reports menu (approved package invoices) — both figures always match',
      },
      {
        id: 'Popup perincian kedua kartu pendapatan juga menampilkan daftar tagihan yang sama, termasuk tagihan yang disetujui tanpa bukti bayar (alur lama) yang sebelumnya tidak terhitung',
        en: 'The detail popup of both revenue cards also lists the same invoices, including invoices approved without a payment proof (legacy flow) that were previously not counted',
      },
    ],
  },
  {
    version: '2026-11-22-v257',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Panel Admin: Omset Laporan Kini Sama dengan Tagihan Paket yang Masuk',
      en: 'Admin Panel: Report Revenue Now Matches Incoming Package Invoices',
    },
    items: [
      {
        id: 'Omset di Laporan Harian/Mingguan/Bulanan/Tahunan kini dihitung dari tagihan paket langganan yang masuk (SubscriptionInvoice) — tagihan disetujui dihitung sebagai omset berhasil, angka laporan persis sama dengan daftar tagihan paket',
        en: 'Revenue in Daily/Weekly/Monthly/Yearly Reports is now calculated from incoming subscription package invoices (SubscriptionInvoice) — approved invoices count as successful revenue; report figures now exactly match the package invoice list',
      },
      {
        id: 'Kartu & kolom tabel disesuaikan: Tagihan Masuk (jumlah tagihan per periode), Omset Berhasil = tagihan disetujui, Menunggu Pembayaran = tagihan menunggu pembayaran/verifikasi; rekap Akun Baru tetap tampil',
        en: 'Cards & table columns adjusted: Incoming Invoices (invoice count per period), Successful Revenue = approved invoices, Awaiting Payment = invoices awaiting payment/verification; the Accounts summary remains',
      },
    ],
  },
  {
    version: '2026-11-22-v256',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Panel Admin: Pendaftaran Akun Kembali Tampil di Laporan',
      en: 'Admin Panel: Account Registrations Back in Reports',
    },
    items: [
      {
        id: 'Laporan Harian, Mingguan, Bulanan, dan Tahunan kini juga menampilkan pendaftaran akun baru per periode — kartu Akun Baru (demo/aktif) serta kolom Akun Baru & Kumulatif Akun di tabel, di samping omset penjualan',
        en: 'Daily, Weekly, Monthly, and Yearly Reports now also show new account registrations per period — an Accounts card (demo/active) plus Accounts & Cumulative Accounts columns in the table, alongside the sales revenue',
      },
    ],
  },
  {
    version: '2026-11-22-v255',
    date: { id: '22 November 2026', en: '22 November 2026' },
    title: {
      id: 'Panel Admin: Isi Laporan Diubah Jadi Omset Penjualan',
      en: 'Admin Panel: Reports Now Show Sales Revenue',
    },
    items: [
      {
        id: 'Laporan Harian, Mingguan, Bulanan, dan Tahunan di Panel Admin kini berisi omset penjualan paket (bukan rekap pendaftaran akun): kartu omzet, grafik batang, dan tabel per periode — data bersumber dari penjualan yang sama dengan tab Penjualan sehingga angka konsisten',
        en: 'Daily, Weekly, Monthly, and Yearly Reports in the Admin Panel now contain package sales revenue (instead of account registration recap): revenue cards, bar chart, and per-period table — sourced from the same sales data as the Sales tab so the numbers stay consistent',
      },
    ],
  },
  {
    version: '2026-11-21-v254',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Panel Admin: Hapus & Edit, Laporan Harian/Mingguan/Tahunan',
      en: 'Admin Panel: Delete & Edit, Daily/Weekly/Yearly Reports',
    },
    items: [
      {
        id: 'Riwayat Penjualan (Laporan → Penjualan): tombol hapus di tiap baris (dengan konfirmasi) dan klik baris menampilkan popup Data Pendaftar — akun pendaftar & detail transaksi',
        en: 'Sales History (Reports → Sales): a delete button on each row (with confirmation) and clicking a row shows the Registrant Data popup — registrant account & transaction details',
      },
      {
        id: 'Kelola Pengguna: icon Edit di tiap baris — ubah nama, username, email, no. HP, perusahaan, role, dan reset password; di HP tersedia tombol Edit di popup detail pengguna',
        en: 'User Management: an Edit icon on each row — change name, username, email, phone, company, role, and reset password; on mobile an Edit button is available in the user detail popup',
      },
      {
        id: 'Verifikasi Pembayaran: tombol Hapus di tiap baris/kartu — pembayaran dipindahkan ke Sampah (masih bisa dipulihkan), langganan pelanggan tidak terpengaruh',
        en: 'Payment Verification: a Delete button on each row/card — the payment moves to Trash (still restorable); customer subscriptions are unaffected',
      },
      {
        id: 'Seksi Laporan Panel Admin kini punya Laporan Harian, Laporan Mingguan (ISO) & Laporan Tahunan — rekap pendaftaran akun (demo vs aktif + kumulatif) per hari, per minggu, dan per tahun 6 tahun terakhir',
        en: 'The Admin Panel Reports section now has Daily, Weekly (ISO) & Yearly Reports — registration recaps (demo vs active + cumulative) per day, per week, and per year for the last 6 years',
      },
    ],
  },
  {
    version: '2026-11-21-v253',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Grup Hitung Produksi Naik, Anggota Grup di Beranda & Perangkat Mobile Rapi',
      en: 'Production Calc Group Moved, Group Members on Home & Neater Mobile Devices',
    },
    items: [
      {
        id: 'Urutan menu sidebar: grup HITUNG PRODUKSI (Hitung Finishing, Hitung Ongkos Cetak, Hitung Harga Kertas) pindah ke bawah grup DOKUMEN — di sidebar desktop & mobile',
        en: 'Sidebar menu order: the PRODUCTION CALC group (Finishing Calc, Print Cost Calc, Paper Price Calc) moved below the DOCUMENTS group — on both desktop & mobile sidebar',
      },
      {
        id: 'Beranda: anggota grup tidak lagi melihat tombol "Lihat Grup" — daftar anggota grup (nama, username, peran) kini tampil langsung di kotak Grup Perusahaan; Owner tetap dengan tombol "Kelola Grup"',
        en: 'Home: group members no longer see the "View Group" button — the group member list (name, username, role) now appears directly in the Company Group box; owners still get the "Manage Group" button',
      },
      {
        id: 'Tampilan mobile Panel Admin → Manajemen Perangkat dirapikan: kartu Status Server & info rapi, tab dalam grid 2 kolom, daftar perangkat jadi kartu ringkas (tanpa scroll horizontal)',
        en: 'Mobile view of Panel Admin → Device Management tidied up: Server Status & info cards stacked neatly, tabs in a 2-column grid, device lists become compact cards (no horizontal scrolling)',
      },
    ],
  },
  {
    version: '2026-11-21-v252',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Menu Sidebar Dirapikan: Laba Rugi & Urutan Grup',
      en: 'Sidebar Menu Cleanup: Profit & Loss & Group Order',
    },
    items: [
      {
        id: 'Semua tulisan "Rugi Laba" diganti "Laba Rugi": menu sidebar, judul & isi halaman Laporan Laba Rugi (termasuk judul cetak/PDF), pesan di Biaya Operasional, beranda, dan Master Produk',
        en: 'All "Rugi Laba" texts renamed to "Laba Rugi" (Profit & Loss): sidebar menu, Profit & Loss report page title & contents (including print/PDF title), messages on Operational Costs, home, and Product Master',
      },
      {
        id: 'Urutan menu sidebar baru: grup OPERASIONAL naik ke atas grup LAPORAN; di grup LAPORAN, "Rekap Tagihan Cust" kini paling atas (di atas "Laporan Penjualan"); di grup MASTER, "Kategori" pindah ke bawah "Master Suplier"',
        en: 'New sidebar menu order: the OPERATIONAL group now sits above the REPORTS group; inside REPORTS, "Customer Billing Recap" moved to the top (above "Sales Report"); in the MASTER group, "Categories" moved below "Supplier Master"',
      },
    ],
  },
  {
    version: '2026-11-21-v251',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Peran "Admin" di Grup Saya jadi "Admin Toko"',
      en: '"Admin" group role renamed to "Store Admin"',
    },
    items: [
      {
        id: 'Di dropdown Peran (Tambah & Edit Anggota Grup), pilihan "Admin" diganti label "Admin Toko" — jelas beda dengan Admin sistem Darrellsoft. Data & hak akses anggota lama tidak berubah',
        en: 'In the Role dropdown (Add & Edit Group Member), the "Admin" option is now labeled "Store Admin" (Admin Toko) — clearly distinct from the Darrellsoft system admin. Existing member data & permissions are unchanged',
      },
      {
        id: 'Label "Admin Toko" kini konsisten di semua tampilan: daftar anggota Grup Saya (tabel & kartu HP), teks "Anda sebagai", Panel Admin → Manajemen Grup & Kelola Pelanggan (termasuk anggota Kasir yang sebelumnya tampil sebagai Staf)',
        en: 'The "Store Admin" label is now consistent everywhere: My Group member list (table & mobile cards), "You are the" text, Panel Admin → Group Management & Customer Management (including Cashier members that previously showed as Staff)',
      },
    ],
  },
  {
    version: '2026-11-21-v250',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Peran Kasir + Hak Akses Menu Lengkap CRUD untuk Anggota Grup',
      en: 'Cashier Role + Full CRUD Menu Permissions for Group Members',
    },
    items: [
      {
        id: 'Peran baru "Kasir" di halaman Tambah & Edit Anggota Grup (Grup Saya): menu yang dicentang untuk Kasir default hanya bisa Tambah — Ubah/Hapus bisa diaktifkan Owner per menu bila perlu',
        en: 'New "Cashier" role on the Add & Edit Group Member pages (My Group): menus checked for a Cashier default to Add-only — the Owner can enable Edit/Delete per menu as needed',
      },
      {
        id: 'Kotak Hak Akses Menu (RBAC) kini lengkap seperti CRUD: setiap menu tercentang punya pilihan Tambah / Ubah / Hapus, dan pilihan itu benar-benar berlaku — tombol tambah/ubah/hapus di halaman aplikasi menyesuaikan, plus dijaga server (aksi di luar izin ditolak 403)',
        en: 'The Menu Permissions (RBAC) box is now full CRUD: every checked menu has Add / Edit / Delete options that are actually enforced — add/edit/delete buttons across the app adapt, and the server rejects disallowed actions with 403',
      },
      {
        id: 'Hak akses anggota lama tetap berfungsi tanpa perubahan; begitu Owner menyimpan ulang hak akses, pilihan CRUD baru tersimpan eksplisit',
        en: 'Existing member permissions keep working unchanged; once the Owner re-saves permissions, the new CRUD choices are stored explicitly',
      },
    ],
  },
  {
    version: '2026-11-21-v249',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Popup Perincian Dirapikan di Layar HP',
      en: 'Detail Popup Polished on Mobile Screens',
    },
    items: [
      {
        id: 'Popup perincian di Beranda Admin kini memakai tinggi layar HP yang SEBENARNYA (dvh): bagian bawah popup tidak lagi tertutup address bar/tombol browser — footer Total selalu terlihat di semua ukuran HP, termasuk HP kecil dan mode landscape',
        en: 'The Admin Dashboard detail popup now uses the ACTUAL phone screen height (dvh): the bottom of the popup is no longer hidden behind the address bar/browser buttons — the Total footer stays visible on every phone size, including small phones and landscape mode',
      },
    ],
  },
  {
    version: '2026-11-21-v248',
    date: { id: '21 November 2026', en: '21 November 2026' },
    title: {
      id: 'Popup Perincian Beranda Admin Dirapikan',
      en: 'Admin Dashboard Detail Popup Polished',
    },
    items: [
      {
        id: 'Popup perincian di Beranda Admin tidak lagi terpotong: header tetap terlihat, tabel perincian otomatis mengisi sisa ruang dan bisa di-scroll (vertikal & horizontal di layar kecil), dan baris Total selalu tampil di bagian bawah',
        en: 'Detail popup on the Admin Dashboard is no longer cut off: the header stays visible, the table fills the remaining space and scrolls (vertically and horizontally on small screens), and the Total row always stays visible at the bottom',
      },
      {
        id: 'Popup lebih lega dan rapi di HP dengan padding yang disesuaikan ukuran layar',
        en: 'More comfortable popup on phones with screen-size-aware padding',
      },
    ],
  },
  {
    version: '2026-11-19-v247',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Restore Data Langganan di Panel Admin + File Backup Diperkuat',
      en: 'Subscription Data Restore in Admin Panel + Hardened Backup File',
    },
    items: [
      {
        id: 'Tombol "Restore" di samping "Backup" di Panel Admin › Pengguna › Langganan: unggah file backup (.xlsx) untuk memulihkan status, tanggal langganan, dan tagihan yang hilang — dengan dialog konfirmasi, validasi penuh SEBELUM data disentuh (file tidak valid dibatalkan tanpa mengubah apa pun), dan tidak ada data yang dihapus',
        en: 'New "Restore" button next to "Backup" in Admin Panel › Users › Subscriptions: upload a backup (.xlsx) file to restore subscription statuses, dates, and missing invoices — with a confirmation dialog, full validation BEFORE touching data (invalid files are rejected without changing anything), and no data is ever deleted',
      },
      {
        id: 'File backup kini menyertakan sheet data mentah (ID asli, status, tanggal ISO) sehingga restore memulihkan data secara presisi — tagihan yang sudah ada beserta bukti pembayarannya tidak pernah ditimpa',
        en: 'Backup files now include raw data sheets (original IDs, statuses, ISO dates) so restore recovers data precisely — existing invoices with their payment proofs are never overwritten',
      },
    ],
  },
  {
    version: '2026-11-19-v246',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Backup Data Langganan di Panel Admin',
      en: 'Subscription Data Backup in Admin Panel',
    },
    items: [
      {
        id: 'Tombol "Backup" baru di Panel Admin › Pengguna › Langganan: mengunduh seluruh data langganan dalam file Excel (.xlsx) berisi semua akun (termasuk anggota grup) dengan status langganan, paket, tanggal, grup perusahaan, tanda pembayaran tertunda, dan riwayat lengkap semua tagihan — read-only, tidak mengubah data apa pun',
        en: 'New "Backup" button in Admin Panel › Users › Subscriptions: downloads all subscription data as an Excel (.xlsx) file containing every account (including group members) with subscription status, plan, dates, company group, pending payment flag, and the full invoice history — read-only, changes no data',
      },
    ],
  },
  {
    version: '2026-11-19-v245',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Tombol Login Masuk di Beranda Lebih Kecil (Mobile)',
      en: 'Smaller Login Button on Landing Page (Mobile)',
    },
    items: [
      {
        id: 'Tombol "Login Masuk" di pojok kanan atas beranda kini lebih kecil di layar mobile — tinggi lebih pendek, teks lebih kecil, dan ukuran teks memakai piksel tetap sehingga tidak ikut membesar saat pengaturan ukuran font aplikasi diperbesar',
        en: 'The "Login" button in the top-right corner of the landing page is now smaller on mobile screens — shorter height, smaller text, and a fixed-pixel text size so it no longer grows when the app font-size setting is enlarged',
      },
    ],
  },
  {
    version: '2026-11-19-v244',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Perbaikan Push Notification di Luar Aplikasi (Android/iOS/Desktop) + Tombol Tes Push',
      en: 'Fix for Out-of-App Push Notifications (Android/iOS/Desktop) + Test Push Button',
    },
    items: [
      {
        id: 'Tombol baru "Tes Push Sistem" di Pengaturan → Notifikasi: mengirim notifikasi sistem sungguhan ke semua perangkat aktif Anda untuk membuktikan push benar-benar muncul di luar aplikasi (layar kunci, aplikasi lain, desktop Windows) tanpa harus menunggu pendaftaran baru',
        en: 'New "Test System Push" button in Settings → Notifications: sends a real system notification to all your active devices to prove push truly appears outside the app (lock screen, other apps, Windows desktop) without waiting for a new registration',
      },
      {
        id: 'Pengiriman push kini memakai TTL dan prioritas tinggi untuk notifikasi pendaftaran — Android mengantar segera walau layar mati/Doze, dan notifikasi basi (lebih dari 2 jam) tidak lagi terkirim terlambat',
        en: 'Push delivery now uses TTL and high priority for registration notifications — Android delivers promptly even with the screen off/Doze, and stale notifications (older than 2 hours) no longer arrive late',
      },
      {
        id: 'Perbaikan akar masalah pasangan kunci VAPID: kunci publik otomatis diverifikasi terhadap kunci privat saat server start — bila tidak cocok (penyebab push gagal senyap), sistem memakai pasangan yang valid secara otomatis tanpa perlu deploy ulang kredensial',
        en: 'Fixed a root cause in the VAPID key pair: the public key is now verified against the private key at server start — if mismatched (a cause of silent push failures), the system automatically uses the valid pair without re-deploying credentials',
      },
      {
        id: 'Perangkat yang terdaftar dengan kunci lama otomatis dipasangkan ulang saat aplikasi dibuka (subscription usang dibuang, subscription baru dibuat) sehingga semua perangkat lama pulih sendiri tanpa proses manual',
        en: 'Devices registered with an old key are automatically re-paired when the app opens (stale subscription replaced with a fresh one), so all old devices recover on their own without manual steps',
      },
      {
        id: 'Perbaikan akar masalah terpenting: subscription push sebelumnya DIHANCURKAN setiap kali sesi berakhir paksa — saat fitur Login 1 Perangkat me-kick perangkat lain, sesi dicabut, atau auto-logout inaktivitas — sehingga setiap kali admin berpindah HP/desktop, push notification di perangkat yang di-kick mati permanen dan tidak pernah muncul lagi. Kini hanya logout manual yang menghapus push; perangkat yang di-kick tetap menerima notifikasi',
        en: 'Most important root-cause fix: the push subscription was previously DESTROYED on every forced session end — when the single-device login feature kicked the other device, a session was revoked, or inactivity auto-logout fired — so every time an admin switched phones/desktops, push on the kicked device died permanently. Now only manual logout removes push; kicked devices keep receiving notifications',
      },
      {
        id: 'Log pengiriman push kini mencatat kode error asli dari layanan push (mis. 403/404/410) dan kasus "tidak ada perangkat aktif" — memudahkan diagnosa bila notifikasi tidak muncul',
        en: 'The push delivery log now records the original error code from the push service (e.g. 403/404/410) and the "no active device" case — making it much easier to diagnose missing notifications',
      },
    ],
  },
  {
    version: '2026-11-19-v243',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Kotak QRIS Lebih Besar & Tidak Gepeng di Halaman Pembayaran',
      en: 'Bigger & Undistorted QRIS Box on the Payment Page',
    },
    items: [
      {
        id: 'Gambar QRIS di halaman pembayaran kini ditampilkan ukuran penuh mengikuti rasio aslinya — sebelumnya dipaksa kotak persegi kecil sehingga poster QRIS tampak gepeng dan sulit discan; kini jauh lebih besar di HP maupun desktop dan tetap tajam',
        en: 'The QRIS image on the payment page now renders at full size following its original aspect ratio — previously it was forced into a small square box making the QRIS poster look squashed and hard to scan; it is now much larger on both mobile and desktop while staying sharp',
      },
      {
        id: 'Popup QRIS diperbesar juga diperbesar: kotak desktop 560×720 maksimum dan tinggi mengikuti 80% layar HP agar kode QR mudah discan langsung dari layar',
        en: 'The enlarged QRIS popup is also bigger: desktop box up to 560×720 with height following 80% of the phone screen so the QR code can be scanned directly from the screen',
      },
    ],
  },
  {
    version: '2026-11-19-v242',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Halaman Buat Akun Baru Kini Pas Penuh di Layar HP',
      en: 'Create Account Page Now Fits Perfectly on Mobile Screens',
    },
    items: [
      {
        id: 'Perbaikan tampilan mobile halaman pendaftaran: baris langkah (Daftar–Selesai) sebelumnya terpotong keluar layar sehingga muncul scroll menyamping — kini hanya lingkaran nomor langkah yang tampil di HP dengan nama langkah tetap terbaca screen reader, dan nama langkah tampil penuh di layar lebih lebar',
        en: 'Mobile layout fix on the registration page: the step row (Daftar–Selesai) previously overflowed off-screen causing sideways scrolling — now only numbered step circles show on phones with step names still readable by screen readers, and full step names appear on wider screens',
      },
      {
        id: 'Teks petunjuk OTP tidak lagi pecah menjadi kolom-kolom, dan kotak kode OTP menyesuaikan lebar agar tetap muat di layar HP paling sempit (320px)',
        en: 'OTP hint text no longer breaks into odd columns, and the OTP code boxes adapt their width to fit even the narrowest phone screens (320px)',
      },
    ],
  },
  {
    version: '2026-11-19-v241',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Perbaikan: Perintah Izin Notifikasi Kini Muncul Lagi di Perangkat Lama',
      en: 'Fix: Notification Permission Prompt Now Appears Again on Old Devices',
    },
    items: [
      {
        id: 'Perbaikan akar masalah push tidak berfungsi: kartu permintaan izin notifikasi sebelumnya hanya muncul SEKALI seumur perangkat — perangkat yang pernah menutupnya sebelum fitur push ada tidak pernah menerima perintah izin. Kini kartu muncul kembali (maks 1x per sesi, diulang tiap 3 hari) selama izin belum dijawab',
        en: 'Fixed the root cause of push not working: the permission prompt previously appeared only ONCE per device lifetime — devices that dismissed it before push existed never got asked again. The prompt now reappears (max once per session, retried every 3 days) while the permission is still unanswered',
      },
      {
        id: 'Perangkat dengan izin ditolak tetap tidak diganggu (pemulihan lewat Pengaturan → Notifikasi); perangkat dengan izin diizinkan tetap dipasangkan otomatis tanpa prompt',
        en: 'Devices with denied permission remain undisturbed (recovery via Settings → Notifications); devices with granted permission stay auto-registered without prompts',
      },
    ],
  },
  {
    version: '2026-11-19-v240',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Teks Notifikasi Pendaftaran Baru Sesuai Spesifikasi',
      en: 'New Registration Notification Text Matches Specification',
    },
    items: [
      {
        id: 'Kalimat pembuka notifikasi pendaftaran user baru (popup, pusat notifikasi, dan push OS) kini persis sesuai spesifikasi: "Ada pengguna baru yang berhasil mendaftar dan membutuhkan verifikasi."',
        en: 'The opening line of new-registration notifications (popup, notification center, and OS push) now exactly matches the specification: "A new user has successfully registered and needs verification."',
      },
    ],
  },
  {
    version: '2026-11-19-v239',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Push Notification Sistem Operasi untuk Pendaftaran User Baru (Admin & Super Admin)',
      en: 'OS-Level Push Notification for New Registrations (Admins & Super Admins)',
    },
    items: [
      {
        id: 'Pendaftaran user baru kini mengirim PUSH NOTIFIKASI sistem operasi ke seluruh perangkat Admin & Super Admin — muncul di notification bar, lock screen, dan layar depan HP meskipun aplikasi tidak sedang dibuka (Web Push API + Service Worker + Push Subscription)',
        en: 'New registrations now send OS-level push notifications to all Admin & Super Admin devices — appears in the notification bar, lock screen, and home screen even when the app is closed (Web Push API + Service Worker + Push Subscription)',
      },
      {
        id: 'Notifikasi sistem berjudul "DARRELLSOFT – PENDAFTARAN USER BARU!" dengan detail nama, perusahaan, email, WhatsApp, paket, waktu, dan status verifikasi; ikon logo Darrellsoft; ditekan → langsung membuka halaman Verifikasi Pembayaran dengan pendaftar di-highlight',
        en: 'The system notification is titled "DARRELLSOFT – NEW USER REGISTRATION!" with name, company, email, WhatsApp, plan, time, and verification status; Darrellsoft logo icon; tapping it opens the Payment Verification page with the registrant highlighted',
      },
      {
        id: 'Perangkat yang izin notifikasinya aktif terdaftar otomatis (Web Push Subscription per perangkat); logout menghapus registrasi perangkat dan login kembali mendaftarkannya ulang secara senyap — tanpa polling, tanpa koneksi realtime tambahan (hemat kuota)',
        en: 'Devices with granted permission are registered automatically (per-device Web Push Subscription); logout removes the device registration and re-login silently re-registers it — no polling, no extra realtime connections (quota-friendly)',
      },
      {
        id: 'Pengaturan suara notifikasi kini juga berlaku untuk push OS (Pengaturan → Notifikasi) — suara mati membuat push hadir senyap; mode senyap & Do Not Disturb perangkat selalu dihormati',
        en: 'The notification sound setting now also applies to OS push (Settings → Notifications) — sound off makes push arrive silently; device silent mode & Do Not Disturb are always respected',
      },
      {
        id: 'Panduan iOS: notifikasi di iPhone/iPad memerlukan PWA terpasang di Home Screen — prompt kini menampilkan langkah Add to Home Screen untuk perangkat iOS yang belum memasang aplikasi',
        en: 'iOS guidance: notifications on iPhone/iPad require the PWA installed to Home Screen — the prompt now shows Add to Home Screen steps for iOS devices without the installed app',
      },
    ],
  },
  {
    version: '2026-11-19-v238',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Popup Versi Baru Kini Khusus Admin & Super Admin',
      en: 'New Version Popup Is Now Admin & Super Admin Only',
    },
    items: [
      {
        id: 'Popup "Versi Baru!" (info rilis) kini hanya muncul untuk akun Admin & Super Admin — owner grup, staf, kasir, dan pengunjung yang belum login tidak lagi melihat popup info rilis saat ada pembaruan aplikasi',
        en: 'The "New Version!" release popup now appears only for Admin & Super Admin accounts — group owners, staff, cashiers, and logged-out visitors no longer see release info popups when the app is updated',
      },
    ],
  },
  {
    version: '2026-11-19-v237',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Notifikasi Realtime Pendaftaran Akun Baru + Panel Admin Lengkap dengan Ikon Notifikasi',
      en: 'Realtime New Registration Notifications + Admin Panel Gets the Notification Icon',
    },
    items: [
      {
        id: 'Pendaftaran akun baru kini memicu popup terstruktur + ringtone realtime untuk Admin & Super Admin di semua halaman (nama, perusahaan, email, WhatsApp, tanggal & jam, paket, status MENUNGGU VERIFIKASI) dengan tombol Lihat Detail, Verifikasi Sekarang, dan Tutup',
        en: 'New registrations now trigger a structured popup + realtime ringtone for Admins & Super Admins on every page (name, company, email, WhatsApp, date & time, plan, AWAITING VERIFICATION status) with View Detail, Verify Now, and Close buttons',
      },
      {
        id: 'Panel Admin Langganan kini menampilkan ikon Pusat Notifikasi (desktop & mobile) dan menerima popup + ringtone realtime yang sama',
        en: 'The Subscription Admin Panel now shows the Notification Center icon (desktop & mobile) and receives the same realtime popup + ringtone',
      },
      {
        id: 'Klik item pendaftaran di Pusat Notifikasi langsung membuka halaman Verifikasi Pembayaran (Pendaftar Baru)',
        en: 'Clicking a registration entry in the Notification Center opens the Payment Verification page directly',
      },
      {
        id: 'Pusat Notifikasi: riwayat pendaftaran dengan filter tanggal (Semua/Hari Ini/7/30 hari), Tandai Semua Dibaca, dan hapus per item',
        en: 'Notification Center: registration history with date filters (All/Today/7/30 days), Mark All as Read, and per-item delete',
      },
      {
        id: 'Perbaikan: pendaftaran via halaman Daftar kini mengirim popup terstruktur lengkap (sebelumnya kartu generik tanpa tombol Verifikasi Sekarang & Nomor WhatsApp)',
        en: 'Fixed: sign-ups via the registration page now send the full structured popup (previously a generic card without the Verify Now button & WhatsApp number)',
      },
    ],
  },
  {
    version: '2026-11-19-v236',
    date: { id: '19 November 2026', en: '19 November 2026' },
    title: {
      id: 'Satu Data Perusahaan untuk Semua Akun Grup + Riwayat Hari Ini Diperbaiki',
      en: 'One Shared Company Dataset for Group Accounts + Today Tab Fixed',
    },
    items: [
      {
        id: 'Data perusahaan grup kini SATU dataset bersama: customer/invoice/pembayaran/stok bahan/riwayat yang dibuat owner maupun anggota langsung terlihat oleh semua akun berizin, tersinkron realtime antar anggota tanpa menunggu refresh',
        en: 'Group company data is now ONE shared dataset: customers/invoices/payments/stock/history created by owner or members are instantly visible to all permitted accounts, synced realtime without refresh',
      },
      {
        id: 'Perbaikan tab "Hari ini" di riwayat Potong Kertas & Hitung Cetakan: data yang dibuat pagi hari (00:00–07:00 WIB) tidak lagi lenyap dari periode Hari ini',
        en: 'Fixed the "Today" tab in Potong Kertas & Hitung Cetakan history: records made early morning (WIB) no longer disappear from the Today period',
      },
      {
        id: 'Perbaikan role Admin grup yang gagal memperbarui Master Bahan',
        en: 'Fixed group Admin role failing to update Master Bahan (paper master)',
      },
      {
        id: 'Menu yang tidak dicentang di Matrix Hak Akses kini disembunyikan total dari navigasi (tanpa badge PRO)',
        en: 'Unchecked menus in the Access Matrix are now fully hidden from navigation (no more PRO badge)',
      },
      {
        id: '"Pengaturan Notifikasi" dihapus dari kotak Hak Akses Menu halaman Grup',
        en: '"Notification Settings" removed from the group Access Menu box',
      },
      {
        id: 'Beranda: kotak Invoice Terbaru menjadi tabel di desktop (tetap kartu di mobile); Pusat Notifikasi bisa hapus per item & popover lebih ringkas di mobile',
        en: 'Home: Latest Invoices becomes a table on desktop (cards on mobile); Notification Center supports per-item delete & a more compact mobile popover',
      },
    ],
  },
  {
    version: '2026-11-16-v233',
    date: { id: '16 November 2026', en: '16 November 2026' },
    title: {
      id: 'Verifikasi Perangkat Pengirim OTP WhatsApp (Fonnte)',
      en: 'WhatsApp OTP Sender Device Verification (Fonnte)',
    },
    items: [
      {
        id: 'Pengaturan → Hak Akses → WhatsApp API kini punya field "Nomor WhatsApp Pengirim (OTP)" dan tombol "Cek Perangkat Aktif" untuk memastikan OTP pendaftaran terkirim dari nomor yang benar',
        en: 'Settings → Access Rights → WhatsApp API now has a "WhatsApp OTP Sender Number" field and an "Check Active Device" button to make sure registration OTPs are sent from the correct number',
      },
      {
        id: 'API Key Fonnte kini selalu tersimpan global sehingga pasti dipakai oleh pengirim OTP pendaftaran akun baru & lupa password',
        en: 'The Fonnte API key is now always stored globally, so it is reliably used by the registration & forgot-password OTP sender',
      },
    ],
  },
  {
    version: '2026-11-12-v232',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Pusat Notifikasi: Notif Sudah Dibaca Hilang Otomatis',
      en: 'Notification Center: Read Notifications Disappear Automatically',
    },
    items: [
      {
        id: 'Daftar di Pusat Notifikasi kini hanya menampilkan notifikasi belum dibaca — begitu dibaca (diklik atau Tandai Semua Dibaca), notif hilang otomatis dari daftar',
        en: 'The Notification Center list now only shows unread notifications — once read (clicked or Mark All as Read), the notification disappears automatically from the list',
      },
      {
        id: 'Berlaku untuk admin dan pelanggan; data notifikasi tetap tersimpan aman di server (tidak dihapus permanen)',
        en: 'Applies to both admin and customer views; notification data remains safely stored on the server (not permanently deleted)',
      },
    ],
  },
  {
    version: '2026-11-12-v231',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Panel Admin: Badge Pendaftar Baru Hilang Otomatis Setelah Dilihat',
      en: 'Admin Panel: New Registrant Badge Clears Automatically After Viewing',
    },
    items: [
      {
        id: 'Angka badge di menu sidebar Pendaftar Baru langsung hilang begitu halaman verifikasi dibuka — tidak perlu dihapus manual',
        en: 'The badge number on the New Registrants sidebar menu disappears as soon as the verification page is opened — no manual clearing needed',
      },
      {
        id: 'Badge muncul kembali otomatis hanya saat ada pendaftar BARU yang belum dilihat, di semua perangkat admin',
        en: 'The badge reappears automatically only when a NEW unseen registrant arrives, across all admin devices',
      },
    ],
  },
  {
    version: '2026-11-12-v230',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Panel Admin: Hapus Semua di Tab Disetujui',
      en: 'Admin Panel: Delete All in Approved Tab',
    },
    items: [
      {
        id: 'Tombol Hapus Semua di tab Disetujui halaman Verifikasi Pembayaran — bersihkan seluruh daftar sekaligus setelah konfirmasi',
        en: 'Delete All button in the Approved tab of Payment Verification — clear the entire list at once after confirmation',
      },
      {
        id: 'Item terhapus pindah ke Sampah (Riwayat Transaksi) dan masih bisa dipulihkan; langganan pelanggan yang sudah aktif tidak terpengaruh',
        en: 'Deleted items move to Trash (Transaction History) and remain recoverable; active customer subscriptions are unaffected',
      },
    ],
  },
  {
    version: '2026-11-12-v229',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Panel Admin: Angka di Menu Pengguna Dihapus',
      en: 'Admin Panel: Number on Users Menu Removed',
    },
    items: [
      {
        id: 'Sidebar panel admin tidak lagi menampilkan angka hitungan di samping menu Pengguna — tampilan lebih bersih',
        en: 'Admin panel sidebar no longer shows a count number next to the Users menu — cleaner look',
      },
      {
        id: 'Badge hitungan tetap ada di menu Pendaftar Baru sebagai penanda antrean verifikasi',
        en: 'Count badge remains on the New Registrations menu as a verification queue indicator',
      },
    ],
  },
  {
    version: '2026-11-12-v228',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Panel Admin: Tombol Hapus Grup di Manajemen Grup',
      en: 'Admin Panel: Delete Group Button in Group Management',
    },
    items: [
      {
        id: 'Tombol Hapus di setiap grup (tabel desktop & kartu mobile) — menghapus grup perusahaan permanen setelah konfirmasi',
        en: 'Delete button on every group (desktop table & mobile cards) — permanently removes a company group after confirmation',
      },
      {
        id: 'Menghapus grup menghapus seluruh akun login anggota (owner + staf); riwayat tagihan & pembayaran tetap tersimpan sebagai arsip keuangan',
        en: 'Deleting a group removes all member login accounts (owner + staff); billing & payment history remain stored as financial archive',
      },
      {
        id: 'Halaman Manajemen Grup kini memuat data dengan benar (endpoint API diperbaiki — sebelumnya gagal 404)',
        en: 'Group Management page now loads data correctly (API endpoint fixed — previously failed with 404)',
      },
    ],
  },
  {
    version: '2026-11-12-v227',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Menu Pengaturan Notifikasi Kini Tampil di Desktop',
      en: 'Notification Settings Menu Now Visible on Desktop',
    },
    items: [
      {
        id: 'Menu Pengaturan Notifikasi yang sebelumnya hanya ada di tampilan mobile kini juga tampil di sidebar desktop (seksi Pengaturan, ikon lonceng)',
        en: 'The Notification Settings menu, previously mobile-only, now also appears in the desktop sidebar (Settings section, bell icon)',
      },
      {
        id: 'Anggota grup tetap dapat membuka menu ini mengikuti aturan yang sama seperti di mobile',
        en: 'Group members can still open this menu under the same rules as on mobile',
      },
    ],
  },
  {
    version: '2026-11-12-v226',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Hak Akses: Seluruh Menu Kini Bisa Diatur per Role',
      en: 'Access Rights: All Menus Now Manageable per Role',
    },
    items: [
      {
        id: 'Menu Harga Customer, Kategori, Paket Saya, Grup Saya, Pilih Paket & Pengaturan Notifikasi kini punya baris di Matriks Hak Akses dan dapat diatur per role',
        en: 'Harga Customer, Category, My Package, My Group, Choose Plan & Notification Settings now have rows in the Access Rights matrix and can be managed per role',
      },
      {
        id: 'Perilaku akses tidak berubah — keenam menu baru default aktif untuk semua role; cukup matikan lewat Matriks bila perlu',
        en: 'Access behavior unchanged — all six new menus default to enabled for every role; simply turn them off via the Matrix when needed',
      },
      {
        id: 'Halaman Barang, Rekap Tagihan Cust, Riwayat Hitung Cetakan & Riwayat Potong Kertas kini mengikuti hak akses menu masing-masing',
        en: 'Barang, Customer Billing Recap, Print Calculation History & Paper Cutting History pages now follow their respective menu access rights',
      },
    ],
  },
  {
    version: '2026-11-12-v225',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Sistem Notifikasi Otomatis: Popup, Suara & Push',
      en: 'Automatic Notification System: Popup, Sound & Push',
    },
    items: [
      {
        id: 'Notifikasi pendaftaran akun baru otomatis untuk Admin & Super Admin: popup in-app + suara khusus + push notification',
        en: 'New account registration notifications for Admin & Super Admin: in-app popup + dedicated sound + push notification',
      },
      {
        id: 'Pengingat masa berlangganan otomatis (7/3/1 hari, hari terakhir & habis) untuk Owner dan seluruh anggota grupnya',
        en: 'Automatic subscription reminders (7/3/1 days, last day & expired) for the Owner and all group members',
      },
      {
        id: 'Pusat Notifikasi baru: ikon lonceng semua role dengan jumlah belum dibaca, kategori, riwayat & Tandai Semua Dibaca',
        en: 'New Notification Center: bell icon for all roles with unread count, categories, history & Mark All Read',
      },
      {
        id: 'Push notification PWA saat aplikasi di background + prompt izin pertama kali + menu Pengaturan → Notifikasi (popup, suara, push, tes, daftar perangkat)',
        en: 'PWA push notifications in background + first-use permission prompt + Settings → Notifications menu (popup, sound, push, test, device list)',
      },
    ],
  },
  {
    version: '2026-11-12-v224',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Tanda Tangan Gaya Invoice',
      en: 'Customer Billing Recap: Invoice-Style Signature',
    },
    items: [
      {
        id: 'Tanda tangan "Yang Membuat" kini bergaya sama dengan preview invoice: label tebal + ruang tanda tangan ±12 mm + garis bawah hitam (tanpa kotak)',
        en: 'The "Prepared by" signature now matches the invoice preview style: bold label + ±12 mm signature space + black bottom line (no box)',
      },
      {
        id: 'Berlaku di preview, cetak & Export PDF — format A5 portrait tetap dipertahankan',
        en: 'Applies to preview, print & PDF export — A5 portrait format is kept',
      },
    ],
  },
  {
    version: '2026-11-12-v223',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Kotak Tanda Tangan Kembali',
      en: 'Customer Billing Recap: Signature Box Restored',
    },
    items: [
      {
        id: 'Kotak tanda tangan "Yang Membuat" ditambahkan kembali di bawah laporan — lengkap dengan kotak ttd & garis nama',
        en: 'The "Prepared by" signature box is back below the report — complete with a signature box & name line',
      },
      {
        id: 'Tetap berformat A5 portrait dan ikut tercetak / tersertakan di Export PDF',
        en: 'Still in A5 portrait format and included when printing / in PDF export',
      },
    ],
  },
  {
    version: '2026-11-12-v222',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Kotak Tanda Tangan Dihapus',
      en: 'Customer Billing Recap: Signature Box Removed',
    },
    items: [
      {
        id: 'Kotak tanda tangan "Yang Membuat" di bawah laporan dihapus — preview kini berakhir di tabel TOTAL + catatan kaki',
        en: 'The "Prepared by" signature box below the report has been removed — the preview now ends at the TOTAL row + footnote',
      },
      {
        id: 'Format A5 portrait tetap dipertahankan untuk preview, cetak & Export PDF',
        en: 'The A5 portrait format remains for preview, print & PDF export',
      },
    ],
  },
  {
    version: '2026-11-12-v221',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Format A5 & Kotak Tanda Tangan',
      en: 'Customer Billing Recap: A5 Format & Signature Box',
    },
    items: [
      {
        id: 'Preview & cetak Rekap Tagihan kini berformat A5 portrait (148×210 mm) — lebih ringkas dan hemat kertas',
        en: 'The billing recap preview & print are now A5 portrait (148×210 mm) — more compact and paper-saving',
      },
      {
        id: 'Kotak tanda tangan "Yang Membuat" ditambahkan di bagian bawah laporan',
        en: 'A "Prepared by" signature box has been added at the bottom of the report',
      },
      {
        id: 'Kotak tanda tangan ikut tercetak & tersertakan di Export PDF (kini juga A5 portrait)',
        en: 'The signature box is included when printing & in PDF export (now also A5 portrait)',
      },
    ],
  },
  {
    version: '2026-11-12-v220',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Perbaikan Nama Cetakan & Cetak',
      en: 'Customer Billing Recap: Print Name & Print Fix',
    },
    items: [
      {
        id: 'Perbaikan: kolom Nama Cetakan pada rekap kembali menampilkan daftar item invoice (mis. "paperbowl, ongkir, paperbowl + tutup") — sebelumnya sempat tampil "-"',
        en: 'Fix: the Print Name(s) column in the recap again lists the invoice items (e.g. "paperbowl, ongkir, paperbowl + tutup") — it previously showed "-"',
      },
      {
        id: 'Nominal Total Harga & TOTAL kini tidak terpotong jadi dua baris saat dicetak / Export PDF',
        en: 'Total Amount & TOTAL figures no longer wrap onto two lines when printed / exported to PDF',
      },
      {
        id: 'Perbaikan ikut berlaku di Export PDF & Export Excel',
        en: 'The fixes also apply to PDF & Excel export',
      },
    ],
  },
  {
    version: '2026-11-12-v218',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Halaman Dipulihkan & Stabil',
      en: 'Customer Billing Recap: Page Restored & Stable',
    },
    items: [
      {
        id: 'Halaman "Rekap Tagihan Cust" dipulihkan sepenuhnya — menu Laporan, preview laporan, cetak A4, Export PDF & Excel kembali berfungsi normal',
        en: 'The "Customer Billing Recap" page has been fully restored — Reports menu, report preview, A4 print, PDF & Excel export are working normally again',
      },
      {
        id: 'Semua fitur terakhir tetap ada: opsi "Semua Customer", kolom Status, kolom Total Harga (invoice lunas tampil harga penuh namun tidak masuk TOTAL), dan tanggal berformat dd/mm/yy',
        en: 'All recent features remain: the "All Customers" option, Status column, Total Amount column (paid invoices show full price but are excluded from TOTAL), and dd/mm/yy date format',
      },
    ],
  },
  {
    version: '2026-11-12-v217',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Opsi Semua Customer',
      en: 'Customer Billing Recap: All Customers Option',
    },
    items: [
      {
        id: 'Dropdown "Pilih Customer" kini punya opsi "Semua Customer" di urutan pertama — rekap tagihan seluruh customer sekaligus dalam satu laporan',
        en: 'The "Select Customer" dropdown now has an "All Customers" option at the top — recap billing for all customers in a single report',
      },
      {
        id: 'Pada mode "Semua Customer", tabel rekap menampilkan kolom Customer tambahan agar tiap baris invoice tetap teridentifikasi',
        en: 'In "All Customers" mode, the recap table shows an extra Customer column so each invoice row stays identifiable',
      },
    ],
  },
  {
    version: '2026-11-12-v216',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Harga Penuh saat Lunas',
      en: 'Customer Billing Recap: Full Price When Paid',
    },
    items: [
      {
        id: 'Kolom Total Harga kini tetap menampilkan harga penuh invoice yang SUDAH lunas (sebagai riwayat), tidak lagi Rp 0',
        en: 'The Total Amount column now keeps showing the full price of PAID invoices (as history), no longer Rp 0',
      },
      {
        id: 'Baris TOTAL tidak berubah: hanya menjumlahkan sisa tagihan invoice yang belum lunas — invoice lunas tetap tidak dihitung',
        en: 'The TOTAL row is unchanged: it only sums the outstanding balance of unpaid invoices — paid invoices are still excluded',
      },
    ],
  },
  {
    version: '2026-11-12-v215',
    date: { id: '12 November 2026', en: '12 November 2026' },
    title: {
      id: 'Rekap Tagihan Cust: Kolom Total Harga & Tanggal dd/mm/yy',
      en: 'Customer Billing Recap: Total Amount Column & dd/mm/yy Dates',
    },
    items: [
      {
        id: 'Kolom "Jml Hg" pada preview rekap diganti menjadi "Total Harga" agar lebih jelas',
        en: 'The "Jml Hg" column in the recap preview is renamed to "Total Amount" for clarity',
      },
      {
        id: 'Kolom Tgl kini berformat dd/mm/yy (contoh: 01/10/26) — konsisten di preview, cetak, Export PDF & Excel',
        en: 'The Date column now uses dd/mm/yy format (e.g. 01/10/26) — consistent in preview, print, PDF & Excel export',
      },
    ],
  },
  {
    version: '2026-11-11-v208',
    date: { id: '11 November 2026', en: '11 November 2026' },
    title: {
      id: 'Permintaan Dibatalkan: Halaman Rekap Tagihan per Customer Dihapus',
      en: 'Request Cancelled: Receivables Recap per Customer Page Removed',
    },
    items: [
      {
        id: 'Halaman "Rekap Tagihan per Customer" di menu Laporan dihapus kembali sesuai permintaan (perintah dibatalkan) — menu Laporan kembali seperti semula',
        en: 'The "Receivables Recap per Customer" page in the Reports menu has been removed as requested (order cancelled) — the Reports menu is back as before',
      },
      {
        id: 'Kartu "Rekap Tagihan per Customer" di menu Lainnya TETAP ADA dan kembali membuka halaman Piutang Dagang saat "Lihat semua"',
        en: 'The "Receivables Recap per Customer" card in the More menu REMAINS and opens the Trade Receivables page again on "View all"',
      },
    ],
  },
  {
    version: '2026-11-11-v207',
    date: { id: '11 November 2026', en: '11 November 2026' },
    title: {
      id: 'Laporan: Halaman Baru "Rekap Tagihan per Customer"',
      en: 'Reports: New "Receivables Recap per Customer" Page',
    },
    items: [
      {
        id: 'Menu Laporan kini punya halaman baru "Rekap Tagihan per Customer" — total tagihan, daftar customer dengan jumlah invoice & nominal, kartu bisa dibuka untuk melihat invoice di dalamnya (nomor, tanggal, jatuh tempo, badge terlambat)',
        en: 'The Reports menu now has a new "Receivables Recap per Customer" page — total outstanding, a list of customers with invoice count & amount, expandable cards showing each invoice (number, date, due date, overdue badge)',
      },
      {
        id: 'Angka dihitung sama dengan halaman Piutang Dagang (sisa = total − DP, invoice lunas/batal tidak dihitung) — menu baru ada di bawah Piutang Dagang dan ikut izin aksesnya; halaman Laporan juga diberi tautan langsung',
        en: 'Figures are computed the same way as the Trade Receivables page (balance = total − DP, paid/cancelled invoices excluded) — the new menu sits below Trade Receivables and follows its access permission; the Reports page also got a direct link',
      },
    ],
  },
  {
    version: '2026-11-11-v206',
    date: { id: '11 November 2026', en: '11 November 2026' },
    title: {
      id: 'Menu Lainnya: Rekap Tagihan per Customer',
      en: 'More Menu: Receivables Recap per Customer',
    },
    items: [
      {
        id: 'Di menu Lainnya ada kartu baru "Rekap Tagihan per Customer" di bawah daftar menu — total tagihan + daftar customer yang masih punya invoice belum lunas (jumlah invoice & nominal), angka sama dengan halaman Piutang Dagang',
        en: 'The More menu now has a new "Receivables Recap per Customer" card below the menu list — total outstanding + a list of customers with unpaid invoices (count & amount), figures match the Trade Receivables page',
      },
      {
        id: 'Tap baris customer atau "Lihat semua" langsung membuka halaman Piutang Dagang; kartu hanya tampil bagi user yang berhak melihat Piutang Dagang',
        en: 'Tap a customer row or "View all" to open the Trade Receivables page; the card only appears for users allowed to see Trade Receivables',
      },
    ],
  },
  {
    version: '2026-11-11-v205',
    date: { id: '11 November 2026', en: '11 November 2026' },
    title: {
      id: 'Riwayat Invoice: Kotak Rekap per Pelanggan Dihapus',
      en: 'Invoice History: Per-Customer Recap Box Removed',
    },
    items: [
      {
        id: 'Kotak "Rekap per Pelanggan" di tab Riwayat Invoice dihapus sesuai permintaan — halaman kini lebih ringkas (kotak Total & daftar invoice tidak berubah)',
        en: 'The "Rekap per Pelanggan" box on the Invoice History tab has been removed as requested — the page is now more compact (Total boxes & invoice list unchanged)',
      },
    ],
  },
  {
    version: '2026-11-10-v204',
    date: { id: '10 November 2026', en: '10 November 2026' },
    title: {
      id: 'Tombol Back HP Menutup Layar Dulu (Detail/Buat Invoice, Menu)',
      en: 'Phone Back Button Closes Screens First (Detail/Create Invoice, Menu)',
    },
    items: [
      {
        id: 'Saat layar Detail Invoice, Buat Invoice, Detail Surat Jalan/PO, atau menu Lainnya terbuka — tombol back fisik di HP kini MENUTUP layar itu dulu (tetap di halaman), tidak lagi langsung meninggalkan halaman',
        en: 'When the Invoice Detail, Create Invoice, Surat Jalan/PO Detail screen, or the More menu is open — the phone back button now CLOSES that screen first (stays on the page) instead of leaving the page right away',
      },
      {
        id: 'Setelah layar tertutup, back berikutnya kembali ke halaman sebelumnya seperti biasa',
        en: 'After the screen is closed, the next back press returns to the previous page as usual',
      },
      {
        id: 'Perbaikan internal: pembersihan URL tidak lagi merusak riwayat navigasi (tombol back header tetap akurat setelah buka dokumen via tautan)',
        en: 'Internal fix: URL cleanup no longer breaks navigation history (header back button stays accurate after opening documents via links)',
      },
    ],
  },
  {
    version: '2026-11-09-v203',
    date: { id: '9 November 2026', en: '9 November 2026' },
    title: {
      id: 'Mobile: Tombol Back Kembali ke Halaman Sebelumnya',
      en: 'Mobile: Back Button Returns to Previous Page',
    },
    items: [
      {
        id: 'Perbaikan tombol back (panah kiri) di header mobile — sekarang kembali ke halaman sebelumnya, tidak lagi selalu melompat ke Beranda',
        en: 'Fixed the back button (left arrow) in the mobile header — it now returns to the previous page instead of always jumping to Home',
      },
      {
        id: 'Saat baru membuka aplikasi (PWA/refresh), tombol back tetap membawa ke Beranda agar aplikasi tidak tertutup',
        en: 'When freshly opening the app (PWA/refresh), the back button still goes to Home so the app does not close',
      },
    ],
  },
  {
    version: '2026-11-09-v202',
    date: { id: '9 November 2026', en: '9 November 2026' },
    title: {
      id: 'Riwayat Invoice: Semua Item di Kolom Nama Barang',
      en: 'Invoice History: All Items in Name Column',
    },
    items: [
      {
        id: 'Kolom Nama Barang kini menampilkan SEMUA item — invoice dengan 3 item menampilkan 3 baris nama (sebelumnya hanya item pertama + "+N lainnya")',
        en: 'The Item Name column now shows ALL items — an invoice with 3 items displays 3 name rows (previously only the first item + "+N more")',
      },
      {
        id: 'Baris pelunasan (PEL) & kartu mobile ikut menampilkan semua item; pencarian riwayat kini mencakup nama semua item',
        en: 'Settlement (PEL) rows & mobile cards also show all items; history search now covers every item name',
      },
    ],
  },
  {
    version: '2026-11-09-v201',
    date: { id: '9 November 2026', en: '9 November 2026' },
    title: {
      id: 'Riwayat Invoice: Kolom Nama Barang',
      en: 'Invoice History: Item Name Column',
    },
    items: [
      {
        id: 'Tabel Riwayat Invoice (tab Invoice) kini punya kolom Nama Barang setelah Pelanggan — menampilkan nama barang pertama; invoice multi-item ditandai "+N lainnya" (arahkan kursor untuk lihat semuanya)',
        en: 'The Invoice History table (Invoice tab) now has an Item Name column after Customer — shows the first item name; multi-item invoices get a "+N more" mark (hover to see all)',
      },
      {
        id: 'Baris pelunasan (PEL) & kartu mobile juga menampilkan nama barang; kolom tabel kini: Nomor, Tanggal, Pelanggan, Nama Barang, Status, Jumlah Item, Total',
        en: 'Settlement (PEL) rows & mobile cards also show the item name; table columns are now: Number, Date, Customer, Item Name, Status, Item Count, Total',
      },
    ],
  },
  {
    version: '2026-11-09-v200',
    date: { id: '9 November 2026', en: '9 November 2026' },
    title: {
      id: 'Riwayat Invoice: Rekap per Pelanggan',
      en: 'Invoice History: Per-Customer Recap',
    },
    items: [
      {
        id: 'Di halaman Riwayat Invoice (tab Invoice) ada kartu baru "Rekap per Pelanggan" di bawah kotak Total — daftar pelanggan dengan jumlah invoice, total nilai, belum lunas, dan profit (sesuai izin)',
        en: 'On the Invoice History page (Invoice tab) there is a new "Rekap per Pelanggan" card below the Total boxes — a per-customer list with invoice count, total value, outstanding amount, and profit (per permission)',
      },
      {
        id: 'Rekap mengikuti filter aktif (periode, status, pelanggan, pencarian), diurutkan dari total terbesar, ada baris Total di bawah, bisa dilipat/buka, dan daftar panjang otomatis bisa digulir',
        en: 'The recap follows active filters (period, status, customer, search), sorted by largest total, with a Total row at the bottom, can be collapsed/expanded, and long lists scroll automatically',
      },
    ],
  },
  {
    version: '2026-11-09-v199',
    date: { id: '9 November 2026', en: '9 November 2026' },
    title: {
      id: 'Riwayat Invoice: Dropdown Cari Pelanggan',
      en: 'Invoice History: Customer Search Dropdown',
    },
    items: [
      {
        id: 'Di halaman Riwayat Invoice (tab Invoice) ada kotak dropdown baru "Semua Pelanggan" di samping filter status — ketik nama untuk mencari, klik pelanggan untuk memfilter tabelnya',
        en: 'On the Invoice History page (Invoice tab) there is a new "Semua Pelanggan" dropdown box next to the status filter — type a name to search, click a customer to filter the table',
      },
      {
        id: 'Daftar pelanggan diisi otomatis dari seluruh riwayat invoice & pelunasan (urut abjad), bisa diketik untuk mencari, tombol × untuk hapus filter, dan Export Excel ikut mengikuti pelanggan terpilih',
        en: 'The customer list is auto-filled from all invoice & settlement history (alphabetical), type-to-search supported, × button clears the filter, and Export Excel follows the selected customer',
      },
    ],
  },
  {
    version: '2026-11-08-v198',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Riwayat Invoice: Kolom Profit Dihapus',
      en: 'Invoice History: Profit Column Removed',
    },
    items: [
      {
        id: 'Di halaman Riwayat Invoice (tab Invoice), kolom Profit dihapus dari tabel — kolom kini: Nomor, Tanggal, Pelanggan, Status, Jumlah Item, Total',
        en: 'On the Invoice History page (Invoice tab), the Profit column was removed from the table — columns are now: Number, Date, Customer, Status, Item Count, Total',
      },
      {
        id: 'Baris pelunasan & kartu mobile ikut rapi tanpa kolom Profit; kotak ringkasan Total Profit di atas tetap ada',
        en: 'Settlement rows & mobile cards are tidied up without the Profit column; the Total Profit summary box above remains',
      },
    ],
  },
  {
    version: '2026-11-08-v197',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Tab Riwayat Potong Kertas: Tanggal Kiri No. PK + Tanda Diedit',
      en: 'Paper Cutting History Tab: Date Left of PK No. + Edited Mark',
    },
    items: [
      {
        id: 'Di halaman Potong Kertas → tab Riwayat, kolom Tanggal dipindah ke SEBELAH KIRI kolom No. PK dengan format singkat dd/mm/yy (mis. 08/11/26)',
        en: 'In Paper Cutting → History tab, the Date column moved to the LEFT of the PK Number column with a short dd/mm/yy format (e.g. 08/11/26)',
      },
      {
        id: 'Riwayat yang diedit lalu disimpan naik ke paling atas tabel — nomor PK tetap, tanggalnya berubah jadi tanggal edit, dan diberi tanda "Diedit" (badge kuning ikon pensil)',
        en: 'Histories that are edited and saved move to the very top of the table — the PK number stays, the date becomes the edit date, and they get an "Diedit" (Edited) mark (yellow badge with a pencil icon)',
      },
      {
        id: 'Filter periode (Hari ini dst) ikut memakai tanggal terakhir disimpan',
        en: 'Period filters (Today etc.) now use the last-saved date',
      },
    ],
  },
  {
    version: '2026-11-08-v196',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Tab Riwayat di Hitung Cetakan: Tanggal Kiri No. HC + Tanda Diedit',
      en: 'History Tab in Hitung Cetakan: Date Left of HC No. + Edited Mark',
    },
    items: [
      {
        id: 'Di halaman Hitung Cetakan → tab Riwayat, kolom Tanggal dipindah ke SEBELAH KIRI kolom No. HC dengan format singkat dd/mm/yy (mis. 08/11/26)',
        en: 'In Hitung Cetakan → History tab, the Date column moved to the LEFT of the HC Number column with a short dd/mm/yy format (e.g. 08/11/26)',
      },
      {
        id: 'Riwayat yang pernah diedit & disimpan diberi tanda "Diedit" (badge kuning ikon pensil) — tanggalnya juga berubah jadi tanggal edit & barisnya naik ke paling atas',
        en: 'Histories that were edited & saved get an "Diedit" (Edited) mark — a yellow badge with a pencil icon; their date becomes the edit date and the row moves to the very top',
      },
      {
        id: 'Filter periode (Hari ini dst) & tanggal di detail rincian ikut memakai tanggal terakhir disimpan',
        en: 'Period filters (Today etc.) & the date in the detail preview now use the last-saved date',
      },
    ],
  },
  {
    version: '2026-11-08-v195',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Kolom Nomor Kini Diberi Label Jelas: No HC & No PK',
      en: 'Number Columns Now Clearly Labeled: HC No. & PK No.',
    },
    items: [
      {
        id: 'Di tabel Riwayat Hitung Cetakan, kolom nomor kini berlabel "No HC" (bukan "Nomor") — di sebelah kanan kolom Tanggal dd/mm/yy',
        en: 'In the Hitung Cetakan history table, the number column is now labeled "No HC" (instead of "Nomor") — right next to the dd/mm/yy Date column',
      },
      {
        id: 'Tanda "Diedit" (badge kuning ikon pensil) tampil di kolom Tanggal utk riwayat yang pernah diedit & disimpan — barisnya juga naik ke paling atas',
        en: 'The "Edited" mark (yellow badge with pencil icon) shows in the Date column for histories that were edited & saved — their row also moves to the very top',
      },
      {
        id: 'Halaman Riwayat Potong Kertas ikut konsisten: kolom nomornya berlabel "No PK"',
        en: 'The Paper Cutting history page stays consistent: its number column is labeled "No PK"',
      },
    ],
  },
  {
    version: '2026-11-08-v194',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Riwayat Diedit Naik ke Atas, Tanggal Jadi Tanggal Edit',
      en: 'Edited History Moves to Top, Date Becomes Edit Date',
    },
    items: [
      {
        id: 'Di halaman Riwayat Hitung Cetakan, data yang diedit lalu disimpan kini NAIK ke baris paling atas tabel — nomor HC tetap (tidak buat nomor baru), tapi tanggalnya berubah jadi tanggal edit',
        en: 'On the Hitung Cetakan History page, data that is edited and saved now MOVES to the very top of the table — the HC number stays the same (no new number), but the date changes to the edit date',
      },
      {
        id: 'Baris yang pernah diedit diberi keterangan "Diedit" (badge kuning dgn ikon pensil) di tabel & kartu — supaya kelihatan mana riwayat yang sudah diubah',
        en: 'Edited rows get an "Diedit" (Edited) note — a yellow badge with a pencil icon in the table & cards — so changed histories are easy to spot',
      },
      {
        id: 'Kolom Tanggal dipindah ke SEBELAH KIRI kolom Nomor HC dengan format singkat dd/mm/yy (mis. 08/11/26)',
        en: 'The Date column moved to the LEFT of the HC Number column with a short dd/mm/yy format (e.g. 08/11/26)',
      },
    ],
  },
  {
    version: '2026-11-08-v193',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Klik "Hitung Cetakan Lengkap" Kini Langsung Terbuka Tanpa Menunggu',
      en: '"Hitung Cetakan Lengkap" Button Now Opens Instantly Without Waiting',
    },
    items: [
      {
        id: 'Di halaman Potong Kertas, klik "Hitung Cetakan Lengkap" langsung membuka halaman Hitung Cetakan seketika — hitung otomatis potongan, simpan riwayat & cek relasi berjalan di belakang layar (dulu menunggu semuanya selesai dulu)',
        en: 'On the Paper Cutting page, tapping "Hitung Cetakan Lengkap" now opens the Hitung Cetakan page instantly — auto cutting calculation, history saving & relation checks run in the background (previously everything was awaited first)',
      },
      {
        id: 'Hasil potongan tetap otomatis terisi di form Hitung Cetakan beberapa saat kemudian (ukuran kertas terpilih, harga/lembar, dst.), termasuk nomor Potong Kertas agar riwayat tetap ter-link (kolom No. PK)',
        en: 'Cutting results still auto-fill the Hitung Cetakan form moments later (selected paper size, price per sheet, etc.), including the Potong Kertas number so histories stay linked (No. PK column)',
      },
    ],
  },
  {
    version: '2026-11-08-v192',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Tombol Hitung Cetakan Lengkap Kini Jelas Saat Nonaktif',
      en: 'Hitung Cetakan Lengkap Button Now Clear When Inactive',
    },
    items: [
      {
        id: 'Di halaman Potong Kertas, tombol "Hitung Cetakan Lengkap" yang belum siap (hasil hitung belum ada / data berubah) kini tampil abu-abu redup persis seperti tombol Preview nonaktif — sebelumnya transparan dengan teks putih yang nyaris tak terlihat',
        en: 'On the Paper Cutting page, the "Hitung Cetakan Lengkap" button when not ready (no results / inputs changed) now appears dimmed gray exactly like the disabled Preview button — previously it was transparent with nearly invisible white text',
      },
    ],
  },
  {
    version: '2026-11-08-v191',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: '4 Kartu Paket Harga di Landing Kini Sebaris',
      en: '4 Pricing Cards on the Landing Page Now in One Row',
    },
    items: [
      {
        id: 'Di layar lebar (laptop/desktop), 4 kartu paket (Trial, Basic, Pro, Premium) tampil rapi dalam SATU baris — tidak lagi 3+1; di HP tetap tersusun ke bawah dan di tablet 2×2',
        en: 'On wide screens (laptop/desktop), the 4 plan cards (Trial, Basic, Pro, Premium) now display neatly in ONE row — no more 3+1; on phones they still stack and tablets show 2×2',
      },
    ],
  },
  {
    version: '2026-11-08-v190',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Harga di Landing Selalu Sama dengan Panel Admin',
      en: 'Landing Page Prices Always Match the Admin Panel',
    },
    items: [
      {
        id: 'Sebutan harga "Cuma Rp …/bulan" di landing (bagian Kenapa Bayar? & CTA akhir) kini otomatis mengikuti paket termurah yang aktif di Panel Admin → Kelola Paket — tidak ada lagi harga lama Rp 128.000',
        en: 'The "Only Rp …/month" price mentions on the landing (Why Pay? & final CTA) now automatically follow the cheapest active plan from the Admin Panel — no more stale Rp 128,000',
      },
      {
        id: 'Saat daftar paket dimuat, tampil skeleton alih-alih kartu harga default — harga di landing tidak pernah tampak berbeda dari panel admin walau sesaat',
        en: 'While the plan list loads, a skeleton is shown instead of default price cards — landing prices never even briefly differ from the admin panel',
      },
    ],
  },
  {
    version: '2026-11-08-v189',
    date: { id: '8 November 2026', en: '8 November 2026' },
    title: {
      id: 'Headline Baru di Halaman Utama: Hitung Potong Kertas & Hitung Cetakan Akurat',
      en: 'New Homepage Headline: Paper Cutting & Accurate Printing Calculation',
    },
    items: [
      {
        id: 'Headline halaman utama kini diawali "Hitung Potong Kertas, Hitung Cetakan Akurat" berwarna biru sebelum "Buat Invoice" — kalkulator andalan bisnis cetak makin menonjol',
        en: 'The homepage headline now opens with a blue "Calculate Paper Cutting, Accurate Printing" before "Create Invoices" — the printing calculators are now front and center',
      },
    ],
  },
  {
    version: '2026-11-05-v188',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Tombol Cetak Daftar Barang & Harga Customer + Backup/Restore Master Customer',
      en: 'Print Buttons for Product List & Customer Prices + Customer Master Backup/Restore',
    },
    items: [
      {
        id: 'Halaman Daftar Barang & Harga Customer kini punya tombol Cetak — hasil cetak mengikuti kata kunci pencarian/filter yang sedang aktif',
        en: 'The Product List & Customer Prices pages now have a Print button — the printout follows the currently active search keyword/filters',
      },
      {
        id: 'Halaman Master Customer kini punya tombol Backup (unduh .xlsx) & Restore (pulihkan dari file backup, dengan konfirmasi dulu) untuk keamanan data pelanggan',
        en: 'The Customer Master page now has Backup (download .xlsx) & Restore (recover from a backup file, with confirmation first) buttons for customer data safety',
      },
    ],
  },
  {
    version: '2026-11-05-v187',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Purchase Order: Posisi Subtotal, Total & Terbilang Sejajar dengan Invoice',
      en: 'Purchase Order: Subtotal, Total & Amount-in-Words Aligned with Invoice',
    },
    items: [
      {
        id: 'Preview Purchase Order kini menurunkan blok Subtotal/PPN/Total + Terbilang 4cm dari daftar barang — posisinya persis sama (sejajar) dengan Preview Invoice, dan tetap otomatis menyesuaikan bila barang/catatan banyak agar tetap 1 halaman A5',
        en: 'The Purchase Order preview now lowers the Subtotal/PPN/Total + amount-in-words block 4cm below the item list — positioned exactly level with the Invoice preview, while still auto-adjusting when there are many items/notes to keep it on one A5 page',
      },
      {
        id: 'Hasil cetak dan JPG PO ikut berubah otomatis karena dibuat dari isi preview yang sama',
        en: 'PO print and JPG output follow automatically because they are generated from the same preview content',
      },
    ],
  },
  {
    version: '2026-11-05-v186',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Preview Potong Kertas Kini Menampilkan Perbandingan Ukuran Kertas',
      en: 'Paper Cutting Preview Now Shows Paper Size Comparison',
    },
    items: [
      {
        id: 'Dokumen Preview Potong Kertas kini menyertakan tabel "Perbandingan Ukuran Kertas" (alternatif ukuran dari Master Kertas, lengkap badge TERBAIK & DIPILIH) — tabel ikut tercetak dan ter-JPG karena hasil cetak identik dengan isi preview',
        en: 'The Paper Cutting preview document now includes a "Paper Size Comparison" table (alternatives from the Paper Master, with BEST & SELECTED badges) — it is included in print and JPG output because the print matches the preview exactly',
      },
      {
        id: 'Saat membuka preview dari Riwayat, perbandingan dihitung ulang dari Master Kertas sesuai data baris (bahan, gramatur, ukuran potong, jumlah) sehingga selalu relevan',
        en: 'When opening the preview from History, the comparison is recalculated from the Paper Master based on that row (material, grammage, cut size, quantity) so it always stays relevant',
      },
    ],
  },
  {
    version: '2026-11-05-v185',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Menu Daftar Barang + Popup Nama Harga Khusus',
      en: 'Product List Menu + Special Price Names Popup',
    },
    items: [
      {
        id: 'Menu "Barang" di sidebar kini bernama "Daftar Barang"',
        en: 'The "Products" menu in the sidebar is now named "Product List"',
      },
      {
        id: 'Di halaman Daftar Barang, klik angka di kolom "Harga Khusus" (di tabel maupun kartu) untuk membuka popup daftar nama pemilik harga khusus barang tersebut',
        en: 'On the Product List page, tap the number in the "Special Price" column (table or card) to open a popup listing the names behind that item\'s special prices',
      },
    ],
  },
  {
    version: '2026-11-05-v184',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Perbaikan Dropdown: Pilihan Nama Ganda Disederhanakan',
      en: 'Dropdown Fix: Duplicate Name Options Deduplicated',
    },
    items: [
      {
        id: 'Dropdown pilihan (mis. Nama Customer & Nama Suplier di Hitung Cetakan) kini otomatis menyaring pilihan dengan nama sama yang muncul dua kali — daftar dropdown bersih dan pesan error konsol "Encountered two children with the same key" hilang',
        en: 'Selection dropdowns (e.g. Customer Name & Supplier Name in Print Calculation) now automatically filter out options with the same name appearing twice — the dropdown list is clean and the console error "Encountered two children with the same key" is gone',
      },
    ],
  },
  {
    version: '2026-11-05-v183',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Perbaikan Nomor Potong Kertas — 4 Digit Berlanjut',
      en: 'Paper Cutting Number Fix — Continuing 4-Digit Sequence',
    },
    items: [
      {
        id: 'Nomor Potong Kertas kembali normal: nomor berikutnya PK/11/26/0130 lalu terus bertambah (0131, 0132, …) walau bulan berganti — tidak lagi memakai angka 6 digit gaya PK/11/26/359384',
        en: 'Paper Cutting numbers are back to normal: the next number is PK/11/26/0130 then keeps incrementing (0131, 0132, …) even across months — no more 6-digit numbers like PK/11/26/359384',
      },
    ],
  },
  {
    version: '2026-11-05-v182',
    date: { id: '5 November 2026', en: '5 November 2026' },
    title: {
      id: 'Detail Invoice: Upload Bukti Pembayaran Invoice Pelunasan',
      en: 'Invoice Detail: Upload Payment Proof for the Settlement Invoice',
    },
    items: [
      {
        id: 'Di Detail Invoice DP kini tersedia baris "Bukti Pembayaran Pelunasan" — upload/ganti/hapus foto bukti pembayaran sisa langsung dari detail invoice; foto tersimpan di invoice pelunasan tertaut & bisa diperbesar lewat popup transparan',
        en: 'The DP Invoice Detail page now has a "Bukti Pembayaran Pelunasan" row — upload/replace/delete the remaining-payment proof photo directly from the detail page; the photo is stored on the linked settlement invoice and can be zoomed via the transparent popup',
      },
    ],
  },
  {
    version: '2026-11-04-v181',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Detail Invoice: Kotak Pembayaran 2 Kolom',
      en: 'Invoice Detail: Two-Column Payment Box',
    },
    items: [
      {
        id: 'Kotak Pembayaran di Detail Invoice kini tersusun 2 kolom — Cara Pembayaran di kiri, Tanggal Pembayaran di kanan (garis pemisah vertikal), Bukti Pembayaran full-width di bawahnya; di layar kecil tetap menumpuk 1 kolom',
        en: 'The Payment box on Invoice Detail is now laid out in 2 columns — Payment Method on the left, Payment Date on the right (with a vertical divider), Payment Proof full-width below; on small screens it still stacks in 1 column',
      },
    ],
  },
  {
    version: '2026-11-04-v180',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Halaman Detail Invoice: Font Diperbesar 1pt',
      en: 'Invoice Detail Page: Font Enlarged by 1pt',
    },
    items: [
      {
        id: 'Seluruh teks di halaman Detail Invoice kini tampil +1pt lebih besar (label, badge, tombol, kartu info & pembayaran) — pola sama dengan halaman Panel Admin; dokumen invoice A5 (pratinjau & cetak) tidak berubah',
        en: 'All text on the Invoice Detail page now renders +1pt larger (labels, badges, buttons, info & payment cards) — same approach as the Admin Panel page; the A5 invoice document (preview & print) is unchanged',
      },
    ],
  },
  {
    version: '2026-11-04-v179',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Detail Invoice: Tanggal Pembayaran & Foto Bukti Tampil di Atas Halaman',
      en: 'Invoice Detail: Payment Date & Proof Photo Displayed Over the Page',
    },
    items: [
      {
        id: 'Kartu Pembayaran kini punya Tanggal Pembayaran: pilih lewat input tanggal atau tombol "Hari ini" — ikut tercetak di dokumen invoice (baris "Tgl Bayar:")',
        en: 'The Pembayaran card now has a Payment Date: pick it via the date input or the "Hari ini" (today) button — it is printed on the invoice document ("Tgl Bayar:" line)',
      },
      {
        id: 'Klik gambar bukti pembayaran → foto besar tampil sebagai popup DENGAN latar belakang halaman Detail Invoice tetap terlihat (overlay transparan, bukan layar gelap pekal)',
        en: 'Clicking the payment proof photo now shows the large image as a popup WITH the Invoice Detail page still visible as the backdrop (transparent overlay instead of a solid dark screen)',
      },
    ],
  },
  {
    version: '2026-11-04-v178',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Detail Invoice: Cara Pembayaran, Bukti Pembayaran & Pratinjau Pelunasan Berdampingan',
      en: 'Invoice Detail: Payment Method, Payment Proof & Side-by-Side Settlement Preview',
    },
    items: [
      {
        id: 'Kartu "Pembayaran" baru di Detail Invoice: pilih Cara Pembayaran (Cash / Transfer / Giro — ikut tercetak di dokumen) dan unggah foto Bukti Pembayaran (otomatis dikompres, bisa diperbesar, diganti & dihapus)',
        en: 'New "Pembayaran" card on Invoice Detail: pick the payment method (Cash / Transfer / Giro — printed on the document) and upload a payment proof photo (auto-compressed, zoomable, replaceable & removable)',
      },
      {
        id: 'Invoice DP: pratinjau Invoice Pelunasan tertaut kini tampil DI SAMPING pratinjau invoice (dua kolom di desktop, menumpuk di mobile); bila pelunasan belum dibuat, muncul kotak "Belum ada Invoice Pelunasan" dengan tombol buat cepat',
        en: 'DP invoice: the linked settlement invoice preview now appears BESIDE the invoice preview (two columns on desktop, stacked on mobile); if not created yet, a "Belum ada Invoice Pelunasan" box with a quick-create button is shown',
      },
    ],
  },
  {
    version: '2026-11-04-v177',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Popup Daftar Barang Kini Muncul di Bawah Tombol Tambah',
      en: 'Item List Popup Now Appears Right Below the Add Button',
    },
    items: [
      {
        id: 'Buat Invoice: klik "Tambah" → popup Daftar Barang langsung muncul tepat di bawah tombol Tambah — tidak lagi menempel di baris baru yang posisinya jauh di bawah saat baris sudah banyak',
        en: 'Create Invoice: clicking "Tambah" now opens the item list popup right below the Tambah button — no longer attached to the new row far below when there are many rows',
      },
      {
        id: 'Barang yang dipilih di popup tetap mengisi baris yang baru ditambahkan (baris paling akhir); dropdown chevron di tiap baris tetap berfungsi seperti biasa',
        en: 'Picking an item from the popup still fills the newly added row (the last row); the per-row chevron dropdown still works as before',
      },
    ],
  },
  {
    version: '2026-11-04-v176',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Nama Barang di Invoice Bisa Dipakai Berkali-Kali',
      en: 'Item Names on Invoices Can Now Be Reused',
    },
    items: [
      {
        id: 'Buat Invoice & Pelunasan: tulisan "Sudah dipakai" di Daftar Barang dihapus — nama barang yang sama kini bisa dipilih lagi di beberapa baris (mis. barang sama dijual dengan qty/harga berbeda)',
        en: 'Create Invoice & Pelunasan: the "Sudah dipakai" label is removed from the item list — the same item name can now be picked again on multiple rows (e.g. the same item sold with different qty/price)',
      },
      {
        id: 'Tidak ada lagi pembatasan barang sama — baik saat memilih dari daftar, mengetik manual, maupun saat menyimpan invoice; halaman lain (PO, Surat Jalan, Master Barang) tidak berubah',
        en: 'No more duplicate-item restriction — whether picking from the list, typing manually, or saving the invoice; other pages (PO, Surat Jalan, Master Barang) are unchanged',
      },
    ],
  },
  {
    version: '2026-11-04-v175',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Popup Tambah Barang di Invoice Kini Sama dengan Popup Harga Customer',
      en: 'Add Barang Popup on Invoice Is Now the Same as the Harga Customer Popup',
    },
    items: [
      {
        id: 'Halaman Invoice (Buat Invoice & Pelunasan): popup "Tambah Barang" kini sama dengan popup di halaman Harga Customer — "Untuk Pelanggan" tampil di atas, lalu "Nama Barang" berupa dropdown semua barang dari Master Barang dengan opsi "+ Barang baru (ketik manual)"',
        en: 'Invoice page (regular & pelunasan): the "Tambah Barang" popup is now the same as the one on the Harga Customer page — "Untuk Pelanggan" on top, then "Nama Barang" as a dropdown of all items from Master Barang with a "+ Barang baru (type manually)" option',
      },
      {
        id: 'Pilih barang yang sudah ada → simpan = daftarkan harga khusus untuk customer invoice ini; pilih "+ Barang baru" → barang baru dibuat dan otomatis terdaftar; popup di halaman lain (Purchase Order, Surat Jalan, Master Barang) tidak berubah',
        en: 'Pick an existing item → saving registers a special price for the invoice customer; pick "+ Barang baru" → a new item is created and auto-registered; popups on other pages (Purchase Order, Surat Jalan, Master Barang) are unchanged',
      },
    ],
  },
  {
    version: '2026-11-04-v174',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Kolom Qty di Popup Tambah Harga Customer Tampil Lagi & Ikut Tersimpan',
      en: 'Qty Field Is Back in the Add Harga Customer Popup and Saves Too',
    },
    items: [
      {
        id: 'Popup Tambah Harga Customer: kolom Qty tetap tampil saat barang yang sudah ada dipilih dari dropdown — tidak hilang lagi, dan otomatis terisi stok barang dari Master Barang',
        en: 'Add Harga Customer popup: the Qty field stays visible when an existing item is picked from the dropdown — it no longer disappears and is auto-filled with the item stock from Master Barang',
      },
      {
        id: 'Qty yang diubah lalu disimpan ikut memperbarui stok barang di Master Barang; harga standar & harga modal barang tidak berubah — yang terdaftar tetap harga khusus customer',
        en: 'A changed Qty is saved back to the item stock in Master Barang; the standard & cost price stay untouched — what gets registered is still the customer special price',
      },
    ],
  },
  {
    version: '2026-11-04-v173',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Untuk Pelanggan Kini di Atas Nama Barang di Popup Tambah Harga Customer',
      en: 'Untuk Pelanggan Now Above Nama Barang in the Add Harga Customer Popup',
    },
    items: [
      {
        id: 'Popup Tambah Harga Customer: kolom "Untuk Pelanggan" dipindah ke atas kolom "Nama Barang" — pilih pelanggan lebih dulu, lalu pilih/ketik barang; urutan kolom di popup lain (Master Barang, Buat Invoice) tidak berubah',
        en: 'Add Harga Customer popup: the "Untuk Pelanggan" field moved above "Nama Barang" — pick the customer first, then choose/type the item; field order in other popups (Master Barang, Buat Invoice) is unchanged',
      },
    ],
  },
  {
    version: '2026-11-04-v172',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Judul Popup di Harga Customer Menjadi "Tambah Harga Customer"',
      en: 'Harga Customer Popup Title Is Now "Tambah Harga Customer"',
    },
    items: [
      {
        id: 'Halaman Harga Customer: judul popup penambahan data diganti dari "Tambah Barang" menjadi "Tambah Harga Customer" — isi & perilaku popup tetap sama',
        en: 'Harga Customer page: the add-popup title changed from "Tambah Barang" to "Tambah Harga Customer" — the popup contents and behavior stay the same',
      },
    ],
  },
  {
    version: '2026-11-04-v171',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Popup Tambah Barang Langsung Muncul di Buat Invoice',
      en: 'Add Item Popup Opens Instantly on Buat Invoice',
    },
    items: [
      {
        id: 'Halaman Buat Invoice: tombol "Tambah Barang" kini SELALU bisa diklik — popup form langsung muncul seperti di halaman Harga Customer, tanpa perlu memilih customer lebih dulu',
        en: 'Buat Invoice page: the "Tambah Barang" button is now ALWAYS clickable — the form popup opens instantly like on the Harga Customer page, without having to pick a customer first',
      },
      {
        id: 'Bila customer invoice belum dikenali, select "Untuk Pelanggan" di popup bebas dipilih (termasuk barang umum); bila sudah dikenali, select otomatis mengikuti customer pada invoice',
        en: 'When the invoice customer is not recognized yet, the "Untuk Pelanggan" select in the popup is free to choose (including general items); once recognized, it automatically follows the invoice customer',
      },
    ],
  },
  {
    version: '2026-11-04-v170',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Popup Tambah Barang Kembali di Daftar Barang',
      en: 'Add Item Popup Is Back on the Daftar Barang Page',
    },
    items: [
      {
        id: 'Halaman Daftar Barang: klik "Tambah Barang" kembali memunculkan popup form (nama, satuan, qty awal, harga modal, harga jual, keterangan) di desktop maupun HP — baris isian inline di tabel diganti popup',
        en: 'Daftar Barang page: clicking "Tambah Barang" opens the form popup again (name, unit, initial qty, cost, price, notes) on desktop and mobile — the inline table row is replaced by the popup',
      },
      {
        id: 'Edit barang tetap memakai popup yang sama; kode barang tetap dibuat otomatis oleh sistem',
        en: 'Editing an item still uses the same popup; the item code is still generated automatically by the system',
      },
    ],
  },
  {
    version: '2026-11-04-v169',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Pastikan Versi Terbaru Terpakai di Perangkat Anda',
      en: 'Make Sure the Latest Version Is Used on Your Device',
    },
    items: [
      {
        id: 'Popup "Tambah Barang" di halaman Daftar Barang memang sudah dihapus — barang baru kini diisi langsung di baris pertama tabel. Bila popup masih muncul di perangkat Anda, berarti aplikasi masih memakai versi lama: ketuk tombol "Muat Ulang" pada pemberitahuan "Versi baru aplikasi siap dipakai" di layar',
        en: 'The "Tambah Barang" popup on the Daftar Barang page has been removed — new items are filled directly in the first table row. If the popup still appears on your device, the app is running an old version: tap "Muat Ulang" (Reload) on the "Versi baru aplikasi siap dipakai" notice on screen',
      },
      {
        id: 'Kotak tabel Master Customer kini mengisi penuh sisa tinggi layar desktop (fit to desktop), tabel scroll di dalam kotak saat data banyak',
        en: 'The Master Customer table box now fills the remaining desktop screen height (fit to desktop), with the table scrolling inside the box when there is a lot of data',
      },
    ],
  },
  {
    version: '2026-11-04-v168',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Pemberitahuan Versi Baru dengan Tombol Muat Ulang',
      en: 'New Version Notice with Reload Button',
    },
    items: [
      {
        id: 'Saat ada pembaruan baru, muncul pemberitahuan kecil dengan tombol "Muat Ulang" — ketuk sekali untuk langsung memakai versi terbaru tanpa menunggu buka-tutup aplikasi; tidak ada refresh mendadak tanpa izin',
        en: 'When an update is available, a small notice with a "Muat Ulang" (Reload) button appears — tap once to use the latest version immediately without closing and reopening the app; no unrequested refresh',
      },
      {
        id: 'Memastikan semua perbaikan terbaru (termasuk tambah customer langsung tampil di Master Customer & refresh daftar otomatis) benar-benar terpakai di perangkat yang aplikasinya dibiarkan terbuka lama',
        en: 'Ensures all latest fixes (including added customers appearing right away in Master Customer & automatic list refresh) truly take effect on devices whose app has been left open for a long time',
      },
    ],
  },
  {
    version: '2026-11-04-v167',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Tambah Barang Langsung di Tabel & Pembaruan Paksa Aplikasi',
      en: 'Add Items Directly in the Table & Forced App Update',
    },
    items: [
      {
        id: 'Halaman Daftar Barang: popup tambah barang dihapus — barang baru kini diisi langsung di baris pertama tabel (nama, satuan, qty awal, harga modal, harga jual, keterangan) di desktop maupun HP',
        en: 'Daftar Barang page: the add-item popup is removed — new items are now filled directly in the first table row (name, unit, initial qty, cost, price, notes) on desktop and mobile',
      },
      {
        id: 'Popup Tambah Customer di Buat Invoice: bila koneksi terputus saat menyimpan, muncul pemberitahuan bahwa data tersimpan di perangkat dan akan otomatis tersinkron ke Master Customer saat online — tidak lagi tampak seperti sudah tersimpan padahal belum',
        en: 'Add Customer popup on Create Invoice: if the connection drops while saving, a notice now shows that data is stored on the device and will auto-sync to Master Customer when online — no longer appears saved when it is not',
      },
      {
        id: 'Pembaruan v167 dipaksa ke semua perangkat ber-cache (service worker baru) supaya semua perbaikan terbaru — termasuk refresh otomatis daftar setelah tambah/hapus — langsung terpakai',
        en: 'v167 is forced onto all cached devices (new service worker) so all latest fixes — including auto list refresh after add/delete — take effect immediately',
      },
    ],
  },
  {
    version: '2026-11-04-v166',
    date: { id: '4 November 2026', en: '4 November 2026' },
    title: {
      id: 'Perbaikan: Semua Dropdown Halaman Hitung Cetakan Konsisten di HP',
      en: 'Fix: All Dropdowns on Hitung Cetakan Page Consistent on Mobile',
    },
    items: [
      {
        id: 'Semua tombol dropdown di halaman Hitung Cetakan (customer, suplier, bahan, mesin, mesin 2, finishing, metode profit gabungan) kini membuka panel pilihan dalam aplikasi — tampilannya sama rapi seperti versi desktop, di HP online maupun offline',
        en: 'All dropdown buttons on the Hitung Cetakan page (customer, supplier, material, machine, machine 2, finishing, combined profit method) now open an in-app selection panel — looks as neat as the desktop version, on mobile online or offline',
      },
      {
        id: 'Tidak lagi membuka picker bawaan HP yang membuat tampilan halaman berubah/ter-zoom setelah memilih (khususnya di iPhone)',
        en: 'No longer opens the phone native picker that made the page look changed/zoomed after selecting (especially on iPhone)',
      },
    ],
  },
  {
    version: '2026-11-03-v165',
    date: { id: '3 November 2026', en: '3 November 2026' },
    title: {
      id: 'Perbaikan: Hapus/Tambah Data Langsung Ter-Refresh',
      en: 'Fix: Delete/Add Data Now Refreshes Instantly',
    },
    items: [
      {
        id: 'Perbaikan bug cache: setelah hapus barang/harga customer (atau tambah data baru), daftar kini langsung memperlihatkan perubahan tanpa perlu reload halaman',
        en: 'Cache bug fix: after deleting an item/customer price (or adding new data), the list now reflects the change immediately without needing a page reload',
      },
    ],
  },
  {
    version: '2026-11-03-v164',
    date: { id: '3 November 2026', en: '3 November 2026' },
    title: {
      id: 'Mode Offline & Cache Cerdas — Makin Cepat, Tahan Internet Mati',
      en: 'Offline Mode & Smart Cache — Faster, Survives Internet Outage',
    },
    items: [
      {
        id: 'Menu terbuka instan: data yang pernah dibuka (customer, barang, kertas, ongkos cetak, invoice, dll) tersimpan aman di perangkat per-akun — klik pertama tidak lagi menunggu server, hemat kuota',
        en: 'Menus open instantly: previously opened data (customers, items, papers, print costs, invoices, etc.) is safely cached on your device per account — the first click no longer waits for the server and saves quota',
      },
      {
        id: 'Tahan internet mati: tambah/edit/hapus saat offline otomatis masuk antrian perangkat & tersinkron ke database begitu online (dengan proteksi anti duplikat)',
        en: 'Survives internet outage: add/edit/delete while offline is queued on your device and synced to the database once back online (with duplicate protection)',
      },
      {
        id: 'Seluruh halaman aplikasi tersimpan untuk offline (PWA) + banner status offline dengan waktu sinkron terakhir; data sensitif (login, notifikasi, pembayaran) tetap selalu segar & tidak pernah di-cache',
        en: 'All app pages are stored for offline use (PWA) + offline banner with last-sync time; sensitive data (login, notifications, payments) always stays fresh and is never cached',
      },
    ],
  },
  {
    version: '2026-10-10-v151',
    date: { id: '10 Oktober 2026', en: '10 October 2026' },
    title: {
      id: 'Sistem Langganan SaaS — Pilih Paket, Bayar Manual, Verifikasi Admin',
      en: 'SaaS Subscription System — Choose Plan, Manual Payment, Admin Verification',
    },
    items: [
      {
        id: 'Sistem langganan bulanan lengkap: 3 paket (Basic/Pro/Premium) yang bisa diatur Admin — harga, perincian fitur, harga coret/diskon, batas akun/transaksi/penyimpanan, masa berlaku, dan status aktif',
        en: 'Complete monthly subscription system: 3 plans (Basic/Pro/Premium) fully managed by Admin — price, feature details, strike-through discount price, account/transaction/storage limits, validity period, and active status',
      },
      {
        id: 'Menu baru LANGGANAN: Pilih Paket (halaman pemilihan paket), Langganan Saya (status, tanggal, sisa hari, tagihan, riwayat pembayaran, kuitansi digital), dan Panel Admin khusus admin',
        en: 'New SUBSCRIPTION menu: Choose Plan, My Subscription (status, dates, days left, invoices, payment history, digital receipt), and Admin-only Admin Panel',
      },
      {
        id: 'Pembayaran manual QRIS & Transfer Bank: tagihan bernomor unik dengan nominal beku, unggah bukti pembayaran (file JPG/PNG), status Menunggu Verifikasi — langganan TIDAK aktif sebelum Admin menyetujui',
        en: 'Manual QRIS & Bank Transfer payment: unique invoice number with frozen amount, upload payment proof (JPG/PNG files), Waiting Verification status — subscription NOT active until Admin approves',
      },
      {
        id: 'Panel Admin Langganan: Ringkasan pendapatan, Verifikasi Pembayaran (lihat bukti, Setujui/Tolak dengan alasan — idempoten anti klik ganda), Kelola Pelanggan (cari, tangguhkan/aktifkan dengan catatan audit), Riwayat Transaksi (filter + ekspor CSV), Pengaturan Pembayaran (QRIS, rekening, instruksi, masa tenggang)',
        en: 'Subscription Admin Panel: revenue summary, Payment Verification (view proof, Approve/Reject with reason — idempotent), Customer Management (search, suspend/unsuspend with audit notes), Transaction History (filters + CSV export), Payment Settings (QRIS, bank account, instructions, grace period)',
      },
      {
        id: 'Aktivasi & perpanjangan otomatis setelah persetujuan: perpanjang sebelum berakhir ditambah dari tanggal tercatat; ganti paket mulai dari tanggal persetujuan; akun kedaluwarsa dibatasi aksesnya tapi data tetap aman',
        en: 'Automatic activation & renewal after approval: renewal before expiry extends from the recorded end date; plan change starts from approval date; expired accounts have restricted access but data stays safe',
      },
      {
        id: 'Notifikasi in-app langganan (tagihan baru, bukti terkirim, disetujui, ditolak) + harga landing kini LIVE dari database mengikuti paket yang diatur Admin',
        en: 'In-app subscription notifications (new invoice, proof sent, approved, rejected) + landing page prices now LIVE from the database following Admin-managed plans',
      },
    ],
  },
  {
    version: '2026-10-08-v148',
    date: { id: '8 Oktober 2026', en: '8 October 2026' },
    title: {
      id: 'Riwayat Hitung Cetakan Terhubung dengan Potong Kertas',
      en: 'Print Calculation History Linked to Paper Cutting',
    },
    items: [
      {
        id: 'Edit riwayat Potong Kertas lalu klik "Hitung Cetakan Lengkap" → data hitung cetakan yang sudah tersimpan otomatis terbuka kembali untuk diedit (tombol berubah jadi "Update Riwayat") — tidak dibuat duplikat baru lagi',
        en: 'Edit a Paper Cutting history entry, then click "Hitung Cetakan Lengkap" → its saved print calculation automatically reopens for editing (the button becomes "Update Riwayat") — no more duplicate entries',
      },
      {
        id: 'Nomor Hitung Cetakan yang tampil saat lanjut edit adalah nomor riwayat yang terhubung dengan potong kertas tersebut (mis. HC/10/26/0013) — bukan nomor baru',
        en: 'When continuing an edit, the Print Calculation number shown is the connected history number (e.g. HC/10/26/0013) — not a new number',
      },
      {
        id: 'Hubungan keduanya tersimpan permanen di database — riwayat lama pun otomatis terhubung saat pertama kali disimpan ulang',
        en: 'The link between them is stored permanently in the database — older entries get linked automatically the first time they are re-saved',
      },
      {
        id: 'Halaman Harga per Customer kini menampilkan kolom Tanggal (tanggal dibuat) di tabel versi desktop & kartu di HP',
        en: 'The Price per Customer page now shows a Date column (creation date) in the desktop table & on phone cards',
      },
      {
        id: 'Tabel Riwayat Hitung Cetakan kini menampilkan kolom No PK — nomor Potong Kertas yang terhubung (mis. PK/10/26/0017), juga bisa dicari lewat kotak pencarian',
        en: 'The Print Calculation history table now shows a No PK column — the linked Paper Cutting number (e.g. PK/10/26/0017), also searchable via the search box',
      },
      {
        id: 'Editor Hitung Cetakan kini selalu menampilkan kotak No. Potong Kertas (Referensi) — nomor Potong Kertas asal data informasi cetakan & harga bahan (tampil "—" bila belum terhubung)',
        en: 'The Print Calculation editor now always shows a Paper Cutting No. (Reference) box — the Paper Cutting number the print info & paper prices came from (shows "—" when not linked)',
      },
    ],
  },
  {
    version: '2026-10-03-v147',
    date: { id: '7 Oktober 2026', en: '7 October 2026' },
    title: {
      id: 'Nama Suplier Tersinkron Antar Halaman + Profit Bisa Lebih dari 100%',
      en: 'Supplier Name Synced Across Pages + Profit Can Exceed 100%',
    },
    items: [
      {
        id: 'Pilihan Nama Suplier kini tersinkron antar halaman Hitung Cetakan, Potong Kertas & Hitung Harga Kertas — pilih sekali di halaman mana pun (mis. Bintang Timur di Potong Kertas), halaman lain otomatis mengikuti',
        en: 'The Supplier Name choice now syncs across the Print Calculation, Paper Cutting & Paper Price Calculator pages — pick it once on any page (e.g. Bintang Timur on Paper Cutting) and the other pages follow automatically',
      },
      {
        id: 'Profit (%) kini bisa diisi lebih dari 100% di Hitung Cetakan & Potong Kertas (sebelumnya dibatasi maksimal 100%)',
        en: 'Profit (%) can now be set above 100% in Print Calculation & Paper Cutting (previously capped at 100%)',
      },
    ],
  },
  {
    version: '2026-10-03-v146',
    date: { id: '6 Oktober 2026', en: '6 October 2026' },
    title: {
      id: 'Nama Suplier di Kalkulator + Harga Kertas /kg Dibulatkan',
      en: 'Supplier Name in Calculators + Rounded Paper Price per Kg',
    },
    items: [
      {
        id: 'Hitung Harga Kertas & Hitung Cetakan kini punya pilihan Nama Suplier (dari Master Toko Pemasok) — pilih suplier untuk memfilter bahan & harga mengikuti Master Harga Kertas milik suplier tsb, tersimpan di riwayat',
        en: 'Paper Price Calculator & Print Calculation now have a Supplier Name picker (from the Supplier Master) — picking a supplier filters materials & prices follow that supplier\'s Paper Price Master, saved in history',
      },
      {
        id: 'Harga Kertas /kg di Hitung Cetakan & Potong Kertas dibulatkan ke rupiah penuh — konsisten dengan kolom Harga/kg di Master Harga Kertas (tidak ada desimal lagi)',
        en: 'Paper Price per Kg in Print Calculation & Paper Cutting is now rounded to whole rupiah — consistent with the Price/Kg column in the Paper Price Master (no more decimals)',
      },
    ],
  },
  {
    version: '2026-10-03-v145',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Harga Kertas /kg di Rincian Harga Cetakan',
      en: 'Paper Price per Kg in Print Calculation Details',
    },
    items: [
      {
        id: 'Detail Rincian Cetakan di Hitung Cetakan kini menampilkan Harga Kertas /kg (sesuai harga di form, atau dihitung otomatis dari harga per lembar, ukuran kertas & gramatur) — ikut tampil di hasil cetak & gambar JPG',
        en: 'The print calculation details page now shows Paper Price per Kg (as entered in the form, or auto-calculated from price per sheet, paper size & grammage) — included in print & JPG output too',
      },
    ],
  },
  {
    version: '2026-10-03-v19',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Harga Kertas /kg di Preview Potong Kertas',
      en: 'Paper Price per Kg in Cutting Preview',
    },
    items: [
      {
        id: 'Preview Potong Kertas kini menampilkan Harga Kertas /kg (otomatis dari harga per lembar, atau sesuai input manual) — ikut tampil di hasil cetak & gambar JPG',
        en: 'The paper cutting preview now shows Paper Price per Kg (auto-converted from price per sheet, or as entered manually) — included in print & JPG output too',
      },
      {
        id: 'Perbaikan: Harga/Lembar di preview riwayat kini menampilkan harga sesuai data riwayat (bukan harga yang sedang ada di form)',
        en: 'Fix: Price/Sheet in history preview now shows the price recorded in that history entry (not the form\'s current price)',
      },
    ],
  },
  {
    version: '2026-10-03-v18',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Semua Tabel Bisa Di-Resize Kolomnya',
      en: 'All Tables Have Resizable Columns',
    },
    items: [
      {
        id: 'Tarik tepi kanan judul kolom di semua tabel untuk membesarkan/mengecilkan kolom secara manual — lebar tersimpan otomatis per halaman; dobel-klik handle untuk mengembalikan ke lebar awal',
        en: 'Drag the right edge of any column header in all tables to manually widen/narrow it — widths are saved automatically per page; double-click the handle to reset',
      },
    ],
  },
  {
    version: '2026-10-03-v17',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Aplikasi Selalu Standby — Tanpa Auto-Refresh',
      en: 'App Always Standby — No Auto-Refresh',
    },
    items: [
      {
        id: 'Aplikasi tidak lagi me-refresh dirinya sendiri walau tidak dipakai berhari-hari — selalu langsung siap pakai dari cache, versi baru otomatis aktif saat dibuka ulang',
        en: 'The app no longer refreshes itself even after days of inactivity — always instantly ready from cache; new versions apply automatically on next open',
      },
    ],
  },
  {
    version: '2026-10-03-v16',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Hitungan Ongkos Cetak Konsisten (Online = Offline)',
      en: 'Print Cost Calculation Consistent (Online = Offline)',
    },
    items: [
      {
        id: 'Perbaikan hasil hitungan ongkos cetak di Hitung Cetakan yang berbeda antara mode offline & online: data master (mesin, kertas, dll) di mode offline kini tersimpan per-akun, jadi selalu sama dengan yang terlihat saat online',
        en: 'Fixed print cost results in Hitung Cetakan differing between offline & online modes: master data (machines, papers, etc.) is now cached per-account offline, always matching what online shows',
      },
      {
        id: 'Harga plat kini otomatis mengikuti mesin yang dipilih saat ganti mesin — tidak lagi memakai sisa harga plat dari mesin sebelumnya',
        en: 'Plate price now automatically follows the selected machine when switching machines — no longer reusing the previous machine\'s plate price',
      },
    ],
  },
  {
    version: '2026-10-03-v15',
    date: { id: '5 Oktober 2026', en: '5 October 2026' },
    title: {
      id: 'Kolom Harga/Kg di Master Harga Kertas',
      en: 'Price/Kg Column in Paper Price Master',
    },
    items: [
      {
        id: 'Tabel Master Harga Kertas kini menampilkan kolom Harga/Kg (otomatis dihitung dari Harga/Rim & ukuran kertas) — tampil di desktop, HP, dan hasil cetak tabel',
        en: 'The Paper Price Master table now shows a Price/Kg column (auto-calculated from Price/Rim & paper size) — on desktop, mobile, and printed table',
      },
    ],
  },
  {
    version: '2026-10-03-v14',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Telepon & Email Jadi 2 Baris di HP',
      en: 'Phone & Email on 2 Rows on Phones',
    },
    items: [
      {
        id: 'Di popup Tambah Pelanggan pada layar HP, kolom Telepon dan Email kini tersusun 2 baris (penuh lebar) agar lebih lega diisi — di desktop tetap berdampingan',
        en: 'In the Add Customer popup on phone screens, the Phone and Email fields are now stacked in 2 full-width rows for easier typing — side by side on desktop unchanged',
      },
    ],
  },
  {
    version: '2026-10-03-v13',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Popup Pelanggan Kecil & Pas di Layar HP',
      en: 'Customer Popup Compact & Fits Phone Screens',
    },
    items: [
      {
        id: 'Popup Tambah Pelanggan dibuat lebih kecil & rapat — muat di layar HP tanpa digulir: kode otomatis di baris atas, Telepon & Email sejajar, tombol Batal & Simpan berdampingan',
        en: 'The Add Customer popup is smaller & tighter — fits phone screens without scrolling: auto code on the top line, Phone & Email side by side, Cancel & Save buttons in one row',
      },
      {
        id: 'Tombol phone book lebih ringkas ("Isi dari Phone Book") dan petunjuk browser tak didukung lebih pendek',
        en: 'Shorter phone book button ("Isi dari Phone Book") and a more concise hint on unsupported browsers',
      },
    ],
  },
  {
    version: '2026-10-03-v12',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Popup Tambah Pelanggan Rapi di HP',
      en: 'Neat Add Customer Popup on Phones',
    },
    items: [
      {
        id: 'Popup Tambah/Edit Pelanggan kini pas di layar HP — bisa digulir, tombol Simpan selalu terjangkau, kolom tidak lagi terpotong',
        en: 'The Add/Edit Customer popup now fits phone screens — scrollable, Save always reachable, no more cut-off fields',
      },
      {
        id: 'Isi dari phone book: petunjuk jelas bila browser tidak mendukung, dukungan saran kontak lebih baik di iPhone, huruf kolom lebih besar agar tidak zoom sendiri',
        en: 'Phone book fill: clear hint on unsupported browsers, better contact suggestions on iPhone, larger field text to prevent auto-zoom',
      },
    ],
  },
  {
    version: '2026-10-03-v11',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Isi Pelanggan dari Phone Book & Menu Lebih Ringkas',
      en: 'Fill Customers from Phone Book & Leaner Menu',
    },
    items: [
      {
        id: 'Popup Tambah Pelanggan kini bisa mengisi Nama & Telepon langsung dari phone book HP (Android/Chrome); tetap bisa diketik manual',
        en: 'The Add Customer popup can now fill Name & Phone straight from the phone book (Android/Chrome); manual typing still works',
      },
      {
        id: 'Menu Riwayat Pembayaran dihapus dari sidebar — halaman masih bisa dibuka dari kartu Jatuh Tempo di Beranda',
        en: 'Payment History removed from the sidebar — the page is still reachable from the Due card on Home',
      },
    ],
  },
  {
    version: '2026-10-03-v10',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Kategori di Master Suplier & Daftar Kategori Baru',
      en: 'Category in Supplier Master & New Category List',
    },
    items: [
      {
        id: 'Jenis Barang di Master Toko/Pemasok diganti jadi Kategori — kini dropdown pilihan dari Daftar Kategori',
        en: 'Item Type in Supplier Master is now Category — a dropdown fed from the Category List',
      },
      {
        id: 'Halaman Daftar Kategori tampilan baru: ringkasan, tabel/kartu, tambah, edit nama, dan hapus dengan konfirmasi',
        en: 'Category List page redesigned: summary stats, table/cards, add, rename, and delete with confirmation',
      },
    ],
  },
  {
    version: '2026-10-03-v9',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Dropdown Suplier di Tambah Kertas Baru',
      en: 'Supplier Dropdown in Add New Paper',
    },
    items: [
      {
        id: 'Kolom Suplier di popup Tambah Kertas Baru kini punya dropdown daftar Master Suplier yang selalu muncul saat diklik',
        en: 'The Supplier field in the Add New Paper popup now has a Master Supplier dropdown that always appears on click',
      },
      {
        id: 'Daftar suplier = Master Toko Pemasok + suplier yang pernah dipakai; ketik untuk mencari, ada pilihan hapus nama suplier',
        en: 'Supplier list = Supplier Store master + previously used suppliers; type to search, with a clear-field option',
      },
    ],
  },
  {
    version: '2026-10-03-v8',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Perbaikan Purchase Order & Stok Bahan',
      en: 'Purchase Order & Material Stock Improvements',
    },
    items: [
      {
        id: 'Daftar barang di Buat PO kini mengikuti suplier terpilih — pilih Indojaya → hanya barang Indojaya',
        en: 'Item list in Create PO now follows the selected supplier — pick Indojaya → only Indojaya items',
      },
      {
        id: 'Terima PO kini mencatat nomor SM, tanggal, supplier, no. nota & harga beli lengkap di Riwayat Stok',
        en: 'Receiving a PO now records SM number, date, supplier, receipt no. & purchase price in Stock History',
      },
      {
        id: 'Pengingat setelah simpan PO: barang masuk Stock Bahan setelah klik Terima',
        en: 'Reminder after saving a PO: items enter Stock Bahan once received (Terima)',
      },
    ],
  },
  {
    version: '2026-10-03-v7',
    date: { id: '4 Oktober 2026', en: '4 October 2026' },
    title: {
      id: 'Stock Bahan Lengkap — 8 Menu Transaksi',
      en: 'Complete Material Stock — 8 Menu Module',
    },
    items: [
      {
        id: 'Stok Masuk/Keluar/Penyesuaian dengan nomor otomatis (SM/SK/SP), harga beli, no. nota & supplier',
        en: 'Stock In/Out/Adjustment with auto numbers (SM/SK/SP), purchase price, receipt no. & supplier',
      },
      {
        id: 'Riwayat & Laporan stok dengan filter tanggal/bahan/jenis + Print/PDF',
        en: 'Stock history & report with date/material/type filters + Print/PDF',
      },
      {
        id: 'Opsi "Izinkan stok minus" per pengguna, bahan aktif/nonaktif, lokasi & peringatan stok menipis',
        en: 'Per-user "Allow negative stock" option, active/inactive materials, location & low-stock alerts',
      },
    ],
  },
  {
    version: '2026-10-03-v5',
    date: { id: '3 Oktober 2026', en: '3 October 2026' },
    title: {
      id: 'Perbaikan Nama Halaman & Data Contoh',
      en: 'Page Name Fix & Sample Data',
    },
    items: [
      {
        id: 'Halaman "Harga per Customer": judul di dalam halaman kini ikut berubah dari "Master Barang"',
        en: '"Price per Customer" page: in-page heading now changed from "Item Master" as well',
      },
      {
        id: 'Sample Purchase Order kini tersedia juga untuk akun Superadmin (3 PO, barang otomatis masuk Stock Bahan)',
        en: 'Sample Purchase Orders now available for the Superadmin account too (3 POs, items auto-added to Material Stock)',
      },
    ],
  },
  {
    version: '2026-10-03-v4',
    date: { id: '3 Oktober 2026', en: '3 October 2026' },
    title: {
      id: 'Menu Baru & Tampilan Lebih Bersih',
      en: 'New Menu & Cleaner Look',
    },
    items: [
      {
        id: 'Menu sidebar "Master Barang" diganti nama menjadi "Harga per Customer"',
        en: 'Sidebar menu "Item Master" renamed to "Price per Customer"',
      },
      {
        id: 'Keterangan di bawah field Nama Bahan Kertas di halaman Potong Kertas dihapus agar lebih bersih',
        en: 'Notes below the Paper Material field on the Paper Cutting page removed for a cleaner look',
      },
      {
        id: '3 Purchase Order contoh (Bintang Timur, Buana, Indojaya) sudah dibuat — barangnya otomatis masuk Stock Bahan (BHN-001 s/d BHN-006)',
        en: '3 sample Purchase Orders (Bintang Timur, Buana, Indojaya) created — items auto-added to Material Stock (BHN-001 to BHN-006)',
      },
    ],
  },
  {
    version: '2026-10-03-v3',
    date: { id: '3 Oktober 2026', en: '3 October 2026' },
    title: {
      id: 'Dropdown Bahan Hanya Milik Suplier Terpilih',
      en: 'Paper List Filtered by Selected Supplier',
    },
    items: [
      {
        id: 'Potong Kertas: pilih suplier (mis. Bintang Timur) → dropdown Nama Bahan Kertas HANYA menampilkan kertas milik suplier tsb',
        en: 'Paper Cutting: pick a supplier (e.g. Bintang Timur) → the Paper Material dropdown shows ONLY papers belonging to that supplier',
      },
      {
        id: 'Tanpa suplier → semua kertas tampil seperti biasa; kertas yang bukan milik suplier terpilih otomatis dibatalkan pilihannya',
        en: 'No supplier → all papers shown as usual; a paper not owned by the selected supplier is auto-deselected',
      },
      {
        id: 'Bila suplier belum punya kertas di Master Harga Kertas, muncul petunjuk untuk mengisi kolom Suplier',
        en: 'If the supplier has no papers in the Paper Price Master yet, a hint appears to fill the Suplier column',
      },
    ],
  },
  {
    version: '2026-10-03-v2',
    date: { id: '3 Oktober 2026', en: '3 October 2026' },
    title: {
      id: 'Suplier Menentukan Harga Kertas',
      en: 'Supplier Determines Paper Price',
    },
    items: [
      {
        id: 'Potong Kertas: field Nama Suplier kini di ATAS Nama Bahan Kertas',
        en: 'Paper Cutting: Supplier field now sits ABOVE Paper Material',
      },
      {
        id: 'Pilih suplier (mis. Bintang Timur) → harga bahan otomatis mengikuti harga suplier tsb di Master Harga Kertas (harga/lembar, harga/kg, gramatur & ukuran terisi sendiri)',
        en: 'Pick a supplier (e.g. Bintang Timur) → paper price auto-follows that supplier price in Paper Price Master (per-sheet, per-kg, grammage & size auto-filled)',
      },
      {
        id: 'Kertas milik suplier terpilih tampil paling atas di dropdown dengan label nama suplier',
        en: "Papers of the selected supplier appear first in the dropdown, labelled with the supplier name",
      },
      {
        id: 'Panduan: isi Master Suplier (Master Toko Pemasok) lalu isi kolom Suplier di Master Harga Kertas agar harga per suplier aktif',
        en: 'Guide: fill Master Supplier (Toko Pemasok) then set the Suplier column in Paper Price Master to enable per-supplier pricing',
      },
    ],
  },
  {
    version: '2026-10-03-v1',
    date: { id: '3 Oktober 2026', en: '3 October 2026' },
    title: {
      id: 'Field Customer Fleksibel & Margin Rapi',
      en: 'Flexible Customer Field & Clean Margins',
    },
    items: [
      {
        id: 'Nama Customer di Potong Kertas & Hitung Cetakan bisa diketik bebas ATAU dipilih dari daftar',
        en: 'Customer name in Paper Cutting & Print Calculation can be typed freely OR picked from the list',
      },
      {
        id: 'Tombol Tambah Cust di atas field customer — popup lengkap (telepon, alamat, dll), customer baru langsung terpilih',
        en: 'Add Cust button above the customer field — full popup (phone, address, etc.), new customer auto-selected',
      },
      {
        id: 'Margin kiri-kanan desktop 3mm di semua halaman agar area kerja lebih lebar',
        en: '3mm left-right desktop margin on all pages for a wider workspace',
      },
      {
        id: 'Update aplikasi kini otomatis aktif (maks 1 menit) tanpa perlu tutup-buka PWA',
        en: 'App updates now activate automatically (max 1 minute) without closing/reopening the PWA',
      },
    ],
  },
  {
    version: '2026-06-07-v2',
    date: { id: '7 Juni 2026', en: '7 June 2026' },
    title: {
      id: 'Peningkatan Matrik Hak Akses & Navigasi',
      en: 'Access Rights Matrix & Navigation Improvements',
    },
    items: [
      {
        id: 'Matrik Hak Akses: fitur yang tidak diaktifkan menampilkan badge PRO',
        en: 'Access Rights Matrix: disabled features show PRO badge',
      },
      {
        id: 'Hak Akses & Pengguna disembunyikan dari sidebar jika tidak diaktifkan',
        en: 'Access Rights & Users hidden from sidebar when disabled',
      },
      {
        id: 'Halaman Fitur PRO menampilkan tombol Kembali ke Beranda',
        en: 'PRO Feature page shows Back to Home button',
      },
      {
        id: 'Optimasi performa halaman Hak Akses (tanpa delay saat edit)',
        en: 'Performance optimization on Access Rights page (no delay when editing)',
      },
      {
        id: 'Perbaikan navigasi tombol Kembali ke Beranda di semua halaman dokumen',
        en: 'Fixed Back to Home navigation on all document pages',
      },
    ],
  },
  {
    version: '2026-06-01-v1',
    date: { id: '1 Juni 2026', en: '1 June 2026' },
    title: {
      id: 'Backup & Restore Riwayat',
      en: 'History Backup & Restore',
    },
    items: [
      {
        id: 'Tambah tombol Backup & Restore di tab Riwayat Potong Kertas',
        en: 'Added Backup & Restore button in Paper Cutting History tab',
      },
      {
        id: 'Tambah tombol Backup & Restore di tab Riwayat Hitung Cetakan',
        en: 'Added Backup & Restore button in Print Calculation History tab',
      },
      {
        id: 'Backup data riwayat ke file Excel (.xlsx)',
        en: 'Backup history data to Excel file (.xlsx)',
      },
      {
        id: 'Restore data riwayat dari file Excel backup',
        en: 'Restore history data from Excel backup file',
      },
      {
        id: 'Perbaikan deploy ke production',
        en: 'Production deployment fix',
      },
    ],
  },
  {
    version: '2025-05-18-v1',
    date: { id: '18 Mei 2025', en: '18 May 2025' },
    title: {
      id: 'Peningkatan Sistem Backup',
      en: 'Backup System Improvements',
    },
    items: [
      {
        id: 'Backup Semua dalam format Excel (.xlsx)',
        en: 'Backup All in Excel format (.xlsx)',
      },
      {
        id: 'Backup hanya data user yang sedang login',
        en: 'Backup only currently logged-in user data',
      },
      {
        id: 'Hapus tombol Update Database dari Pengaturan',
        en: 'Removed Update Database button from Settings',
      },
      {
        id: 'Perbaikan restore data dari file backup',
        en: 'Fixed data restore from backup file',
      },
    ],
  },
]
