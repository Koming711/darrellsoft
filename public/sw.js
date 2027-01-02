const CACHE_NAME = 'darrell-soft-v338';
// Cache data API TIDAK ikut versi deploy → data yang pernah dibuka
// tetap tersedia offline meskipun aplikasi baru di-deploy.
// v2: kunci cache kini PER-USER (lihat apiCacheKeyRequest).
// v338 MODE PERMANEN: cache API TIDAK PERNAH di-trim otomatis
// (MAX_API_CACHE_ENTRIES dihapus) — data milik akun tetap tersedia walau
// aplikasi tidak dibuka berbulan-bulan. Penghapusan HANYA manual oleh
// pemilik akun (CLEAR_API_CACHE dari Manajemen Cache).
const API_CACHE_NAME = 'darrell-api-runtime-v2';
const OFFLINE_URL = '/offline.html';
const START_URL = '/?source=pwa';
const STATIC_ASSETS = [
  '/icon-192x192.png',
  '/icon-512x512.png',
  '/icon-maskable-192x192.png',
  '/icon-maskable-512x512.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/logo-ds.png',
  // Task 174 + Task 176: ringtone MP3 upload owner (cam-bell notification) —
  // notif "sudah dibayar" (Task 174) & PENDAFTARAN AKUN BARU (Task 176)
  // ikut berbunyi walau offline (popup in-app memutar file ini).
  '/sounds/pembayaran-bell.mp3',
  '/manifest.json',
  OFFLINE_URL,
];

// Helper: dekode applicationServerKey VAPID (base64url) → Uint8Array
function urlBase64ToUint8Array(base64String) {
  var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  var rawData = self.atob(base64);
  var outputArray = new Uint8Array(rawData.length);
  for (var i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

// PUSH SUBSCRIPTION CHANGE — push service (FCM) membatalkan/memutar
// subscription (kadaluwarsa, rotasi token, clear data parsial). TANPA handler
// ini device MATI DIAM-DIAM di server: popup in-app (polling) tetap jalan,
// tapi notifikasi OS tidak pernah muncul lagi = keluhan owner "notifikasi
// hanya muncul di dalam aplikasi". Kini SEGERA buat subscription baru +
// daftarkan ulang ke server — browser menjalankan event ini WALAU aplikasi
// ditutup. FIX Task 172.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    var oldEndpoint = '';
    try { if (event.oldSubscription && event.oldSubscription.endpoint) oldEndpoint = event.oldSubscription.endpoint; } catch (e) {}
    try {
      var res = await fetch('/api/notifications/vapid-public');
      if (!res.ok) return;
      var j = await res.json();
      if (!j || !j.publicKey) return;
      var newSub = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(j.publicKey),
      });
      // Fetch same-origin dari SW otomatis menyertakan cookie sesi →
      // device terdaftar ulang ke pemilik sesi yang masih sah.
      await fetch('/api/notifications/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: newSub.toJSON() }),
      });
      if (oldEndpoint && oldEndpoint !== newSub.endpoint) {
        fetch('/api/notifications/devices?endpoint=' + encodeURIComponent(oldEndpoint), { method: 'DELETE' }).catch(function () {});
      }
    } catch (e) {
      // Gagal (mis. sesi habis) → biarkan auto-ensure berkala di halaman
      // menyembuhkan lagi pada kunjungan berikutnya.
    }
  })());
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  // Force the waiting service worker to become the active service worker
  self.skipWaiting();
});

// Handle SKIP_WAITING message from the registration page
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  // PRECACHE_URLS: halaman mengirim daftar URL (semua route aplikasi +
  // asset JS/CSS/font yang terlihat di dokumen) untuk di-cache SEKARANG,
  // selama online. Setelah aplikasi dibuka sekali saat online, SELURUH
  // asset aplikasi tersimpan → aplikasi tetap bisa dibuka saat offline.
  if (event.data && event.data.type === 'PRECACHE_URLS' && Array.isArray(event.data.urls)) {
    event.waitUntil(precacheUrls(event.data.urls));
    return;
  }

  // CLEAR_API_CACHE: logout / ganti akun → buang semua salinan data API
  // milik user tersebut agar data perusahaan tidak bisa diintip akun lain
  // di perangkat yang sama. (Cache data lokal di IndexedDB dibersihkan
  // terpisah oleh lib/smart-fetch via clearAuthUser.)
  if (event.data && event.data.type === 'CLEAR_API_CACHE' && event.data.uid) {
    event.waitUntil(clearApiCacheForUser(String(event.data.uid)));
    return;
  }
  // CLEAR_ALL_API_CACHE: HANYA dari Manajemen Cache (pemilik akun) — tidak
  // pernah dipanggil otomatis oleh aplikasi.
  if (event.data && event.data.type === 'CLEAR_ALL_API_CACHE') {
    event.waitUntil(caches.delete(API_CACHE_NAME));
    return;
  }

  // API_CACHE_STATS: minta jumlah entri cache API milik satu uid (dipakai
  // UI Manajemen Cache: "jumlah data tersimpan"). Balasan dikirim balik ke
  // tab pemanggil via postMessage.
  if (event.data && event.data.type === 'API_CACHE_STATS' && event.data.uid) {
    event.waitUntil((async () => {
      var count = 0;
      try {
        var cache = await caches.open(API_CACHE_NAME);
        var keys = await cache.keys();
        keys.forEach(function (req) {
          try {
            var u = new URL(req.url);
            if (u.searchParams.get('__uid') === String(event.data.uid)) count++;
          } catch (e) {}
        });
      } catch (e) {}
      if (event.source && event.source.postMessage) {
        event.source.postMessage({ type: 'API_CACHE_STATS_RESULT', uid: String(event.data.uid), count: count });
      }
    })());
    return;
  }
});

// Background Sync: browser membangunkan SW saat koneksi kembali (walau app
// ditutup). SW meneruskan ke halaman terbuka untuk menjalankan replay antrian
// offline (logika replay ada di halaman: lib/offline-queue.ts).
self.addEventListener('sync', (event) => {
  if (event.tag === 'darrell-offline-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: 'OFFLINE_SYNC' }));
      })
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          // Hapus cache statis versi lama; cache data API dipertahankan
          .filter((k) => k.startsWith('darrell-soft-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  // Take control of all clients immediately
  self.clients.claim();
});

// ---------------------------------------------------------------------------
// PRECACHE — simpan seluruh asset aplikasi saat online (background, senyap)
// ---------------------------------------------------------------------------

const PRECACHE_CONCURRENCY = 3;

/** Ambil semua URL /_next/static/... & aset lokal lain dari isi HTML */
function extractAssetUrls(htmlText) {
  const found = new Set();
  const re = /\/_next\/static\/[A-Za-z0-9_\-./@%]+/g;
  let m;
  while ((m = re.exec(htmlText)) !== null) {
    // Buang trailing escape/quote yang bisa ikut tertangkap
    found.add(m[0].replace(/[.,;)\]]+$/, ''));
  }
  return Array.from(found);
}

async function precacheOne(cache, url) {
  try {
    const resp = await fetch(url, { cache: 'reload', credentials: 'same-origin' });
    if (!resp.ok || resp.type === 'opaque') return { url, ok: false, assets: [] };
    const contentType = resp.headers.get('content-type') || '';
    const clone = resp.clone();
    await cache.put(url, clone);
    let assets = [];
    // HTML halaman → parse referensi chunk JS/CSS Next.js lalu ikutkan,
    // supaya halaman yang BELUM PERNAH dikunjungi juga punya asset lengkap offline.
    if (contentType.includes('text/html')) {
      const text = await resp.text();
      assets = extractAssetUrls(text);
    }
    return { url, ok: true, assets };
  } catch (e) {
    return { url, ok: false, assets: [] };
  }
}

async function precacheUrls(urls) {
  try {
    const cache = await caches.open(CACHE_NAME);
    // Dedupe + hanya same-origin / path relatif
    const base = self.location.origin;
    const seen = new Set();
    const queue = [];
    urls.forEach((raw) => {
      try {
        const abs = new URL(raw, base);
        if (abs.origin !== base) return;
        if (abs.pathname.startsWith('/api/')) return; // data API lewat strategi tersendiri
        const key = abs.pathname + abs.search;
        if (seen.has(key)) return;
        seen.add(key);
        queue.push(abs.href);
      } catch (e) { /* skip url rusak */ }
    });

    let index = 0;
    async function worker() {
      while (index < queue.length) {
        const url = queue[index++];
        const res = await precacheOne(cache, url);
        // Asset chunk yang ditemukan di HTML → tambahkan ke antrian
        res.assets.forEach((a) => {
          try {
            const abs = new URL(a, base);
            const key = abs.pathname;
            if (!seen.has(key)) {
              seen.add(key);
              queue.push(abs.href);
            }
          } catch (e) { /* skip */ }
        });
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(PRECACHE_CONCURRENCY, queue.length || 1) }, () => worker())
    );
  } catch (e) {
    // Precache gagal → tidak fatal; SWR tetap mengcache asset yang dipakai
  }
}

// ---------------------------------------------------------------------------
// Fetch strategies
// ---------------------------------------------------------------------------

// PERMANEN v338: TIDAK ADA pembatasan jumlah entri cache data API.
// Cache Storage dipakai sebagai penyimpanan data offline jangka panjang —
// di-trim otomatis = data hilang saat aplikasi lama tidak dibuka.

/** Logout/ganti akun: hapus entri cache API milik satu user (kunci __uid).
 *  Sejak v338 logout TIDAK lagi memanggil ini — hanya tombol Hapus Cache
 *  Manual di Manajemen Cache (pemilik akun) yang memanggilnya. */
async function clearApiCacheForUser(uid) {
  try {
    const cache = await caches.open(API_CACHE_NAME);
    const keys = await cache.keys();
    await Promise.all(
      keys.map((req) => {
        try {
          const u = new URL(req.url);
          if (u.searchParams.get('__uid') === uid) return cache.delete(req);
        } catch (e) { /* ignore */ }
        return Promise.resolve();
      })
    );
  } catch (e) {
    // ignore
  }
}

/**
 * Strategi data API (GET): network-first.
 * - Online  → selalu ambil data terbaru dari server (data tetap fresh),
 *   lalu simpan salinan.
 * - Offline → sajikan salinan terakhir yang pernah dibuka (cached copy),
 *   sehingga aplikasi tetap bisa dipakai tanpa internet — TANPA
 *   "Network Error" / "Failed to fetch" di halaman utama.
 */
/**
 * Kunci cache data API PER-USER.
 *
 * Data API ter-isolasi per akun (server memfilter by x-user-id), tapi kunci
 * cache bawaan Cache API hanya URL — dua akun berbeda di perangkat yang sama
 * saling menimpa cache URL yang sama, dan saat OFFLINE SW bisa menyajikan
 * data milik akun LAIN (harga mesin/kertas beda → hitungan offline ≠ online).
 * Solusi: kunci cache = URL + __uid dari header x-user-id, sehingga offline
 * SELALU menyajikan data akun yang sedang login — persis seperti online.
 */
function apiCacheKeyRequest(request) {
  try {
    const uid = request.headers.get('x-user-id') || '';
    const url = new URL(request.url);
    url.searchParams.set('__uid', uid);
    return new Request(url.href, { method: 'GET' });
  } catch (e) {
    return request;
  }
}

async function apiFetchHandler(request) {
  const cacheKey = apiCacheKeyRequest(request);
  try {
    const response = await fetch(request);
    if (response.ok) {
      const contentType = response.headers.get('content-type') || '';
      // Hanya cache respons JSON (data) — file export/pdf/gambar tidak
      if (contentType.includes('application/json')) {
        const cache = await caches.open(API_CACHE_NAME);
        await cache.put(cacheKey, response.clone());
      }
    }
    return response;
  } catch (error) {
    const cache = await caches.open(API_CACHE_NAME);
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }
    return new Response(
      JSON.stringify({ error: 'Anda sedang offline dan data belum pernah dibuka.' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Data API: network-first + cache fallback offline
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(apiFetchHandler(event.request));
    return;
  }

  // Navigasi (HTML): CACHE-FIRST (v338, mode offline permanen).
  // Buka aplikasi = LANGSUNG pakai halaman yang sudah tersimpan lokal
  // (instan, tanpa menunggu server — tetap terbuka walau internet mati
  // berbulan-bulan). Saat online, halaman terbaru direfresh DIAM-DIAM di
  // latar belakang (stale-while-revalidate) supaya kunjungan berikutnya
  // mendapat versi baru — tanpa reload paksa, tanpa memblokir user.
  // Tidak ada cache sama sekali → network lalu offline.html.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        var fetchUpdate = fetch(event.request)
          .then(function (response) {
            if (response.ok) {
              var clone = response.clone();
              caches.open(CACHE_NAME).then(function (cache) { cache.put(event.request, clone); });
            }
            return response;
          })
          .catch(function () { return null; });
        if (cached) {
          // Halaman tersimpan → sajikan instan; refresh diam-diam di latar.
          event.waitUntil(fetchUpdate);
          return cached;
        }
        // Belum pernah tersimpan (mis. route baru belum dikunjungi)
        return fetchUpdate.then(function (response) {
          if (response) return response;
          return caches.match(START_URL, { ignoreSearch: true })
            .then(function (withStartUrl) {
              if (withStartUrl) return withStartUrl;
              return caches.match('/');
            })
            .then(function (root) {
              if (root) return root;
              return caches.match(OFFLINE_URL);
            });
        }).then(function (page) {
          return page || Response.error();
        });
      })
    );
    return;
  }

  // Static assets (images, CSS, JS): stale-while-revalidate
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// ============================================================
// WEB PUSH NOTIFICATION — notifikasi sistem saat app di background
// ============================================================
// - SELALU tampilkan notifikasi sistem (push OS) di SEMUA kondisi — app
//   fokus, background, maupun ditutup (ala WhatsApp). Alasan (keluhan
//   owner): versi lama MENAHAN notifikasi OS saat ada tab app 'visible'
//   atau 'focused' — padahal sinyal tersebut TIDAK reliable (window yang
//   tertutup window lain / multi-monitor / tab latar tetap 'visible' di
//   banyak platform; headless bahkan melaporkan SEMUA tab 'visible'),
//   akibatnya popup in-app tidak terlihat & pendaftaran TERLEWAT saat
//   app/browser "online". Kini notifikasi OS dijamin tampil; popup in-app
//   TETAP ditampilkan via postMessage saat app aktif (tampilan rich dgn
//   tombol VERIFIKASI AKUN / LIHAT DETAIL).
// - FIX v335 (keluhan owner "notif di luar aplikasi tidak muncul, hanya
//   ringtone saja"): definisi "app aktif" DIKETATKAN — kini HANYA tab yang
//   benar-benar sedang DILIHAT user (visibilityState 'visible' DAN focused
//   sekaligus) yang dianggap aktif. Window app yang terlihat tapi tidak
//   dihadapi (user sedang di window/app lain, tab latar, layar menyala dgn
//   app lain, multi-monitor) BUKAN lagi "aktif" → notifikasi OS tampil dgn
//   SUARA PENUH + getar ala WhatsApp — bukan toast senyap yang mudah
//   terlewat. Filter lama ('visible' ATAU 'focused') membuat window yang
//   terlihat tapi tidak difokuskan ikut membisukan notifikasi OS.
// - App benar-benar aktif (tab dilihat + fokus) → suara & getar notifikasi
//   OS DIBISUKAN (popup in-app yang berbunyi) supaya tidak dobel suara;
//   visual toast OS tetap tampil sebagai jaring pengaman.
// - type 'registration' → judul OS spesifik per permintaan owner (Task 60):
//   "DARRELLSOFT – PENDAFTARAN USER BARU!" (judul popup in-app TIDAK berubah).
// - type 'test' → sama: notifikasi sistem SELALU tampil (tujuannya MENGETES
//   jalur push OS: layar kunci, app lain, browser background). Judul:
//   "DARRELLSOFT – TES PUSH BERHASIL!".
// - payload.sound === false → notifikasi senyap (silent) — menghormati
//   pengaturan suara notifikasi user (Pengaturan → Notifikasi). Mode senyap
//   & Do Not Disturb perangkat TETAP dihormati OS secara otomatis.
// Helper: buang param verifikasi= dari deep-link → jadi URL daftar pendaftar
// (dipakai tombol aksi LIHAT DETAIL pada notifikasi OS pendaftaran).
function stripVerifikasiParam(link) {
  try {
    var url = new URL(link, self.location.origin);
    if (url.searchParams.has('verifikasi')) {
      url.searchParams.delete('verifikasi');
      return url.pathname + url.search;
    }
    return link;
  } catch (e) {
    return link;
  }
}

self.addEventListener('push', (event) => {
  var payload = { id: '', title: 'Darrellsoft', body: '', link: '/', type: 'info' };
  try {
    if (event.data) {
      var parsed = event.data.json();
      payload = Object.assign(payload, parsed);
    }
  } catch (e) {
    try { payload.body = event.data ? event.data.text() : ''; } catch (_) {}
  }

  // Suara: default NYALA; pengaturan user (Setting push_sound:<uid>) dikirim
  // server dalam payload.sound. Silent juga mematikan getaran.
  var soundOn = payload.sound !== false;

  // Judul OS untuk notifikasi pendaftaran akun baru (khusus Admin/Super Admin)
  // Task 173: “PENDAFTARAN AKUN BARU!” — selaras dgn prompt notifikasi ala
  // WhatsApp (sebelumnya “PENDAFTARAN USER BARU!”).
  var osTitle = payload.title || 'Darrellsoft';
  if (payload.type === 'registration') {
    osTitle = 'DARRELLSOFT – PENDAFTARAN AKUN BARU!';
  }
  // FIX Task 170: judul OS khusus konfirmasi pembayaran (bukti transfer
  // dikirim & tombol "Kirim Konfirmasi Pembayaran" ditekan) — selaras dgn
  // pendaftaran; notifikasi OS tampil di semua kondisi (sejak v328).
  // FIX Task 171: pelanggan juga menerima HASIL VERIFIKASI admin via push
  // (reviewPayment approve/reject) — judul OS beda per status supaya tidak
  // salah baca "MENUNGGU VERIFIKASI" padahal sudah disetujui/ditolak.
  if (payload.type === 'payment') {
    var payTitle = String(payload.title || '').toLowerCase();
    if (payTitle.indexOf('disetujui') !== -1) {
      osTitle = 'DARRELLSOFT – PEMBAYARAN DISETUJUI!';
    } else if (payTitle.indexOf('ditolak') !== -1) {
      osTitle = 'DARRELLSOFT – PEMBAYARAN DITOLAK';
    } else {
      osTitle = 'DARRELLSOFT – PEMBAYARAN MENUNGGU VERIFIKASI';
    }
  }
  if (payload.type === 'test') {
    osTitle = 'DARRELLSOFT – TES PUSH BERHASIL!';
  }

  // Body OS ringkas ala WhatsApp utk pendaftaran — struktur sesuai prompt
  // owner (Task 173): pesan + detail Nama/Username/Email/Paket/Tanggal.
  // Payload.reg disertakan server (notify-fanout) khusus type registration;
  // fallback = body lengkap dari server (juga sudah memuat Username).
  var osBody = payload.body || '';
  if (payload.type === 'registration' && payload.reg && payload.reg.nama) {
    var regLines = [
      '\uD83D\uDD14 Ada pengguna baru yang berhasil mendaftar.',
      'Akun ini membutuhkan verifikasi Admin.',
      '',
      'Nama: ' + payload.reg.nama
    ];
    if (payload.reg.username) regLines.push('Username: ' + payload.reg.username);
    if (payload.reg.email) regLines.push('Email: ' + payload.reg.email);
    if (payload.reg.paket) regLines.push('Paket: ' + payload.reg.paket);
    if (payload.reg.tanggal) {
      try {
        regLines.push('Tanggal: ' + new Date(payload.reg.tanggal).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }));
      } catch (e) { /* tanggal ISO mentah tidak masalah */ }
    }
    osBody = regLines.join('\n');
  }

  // Tombol aksi ala notifikasi WhatsApp: VERIFIKASI AKUN / LIHAT DETAIL.
  // Didukung Chrome desktop & Android (notification actions); di platform
  // yang tak mendukung, array actions diabaikan aman (klik notifikasi tetap
  // membuka deep-link verifikasi).
  var notifActions = [];
  if (payload.type === 'registration') {
    notifActions = [
      { action: 'verify', title: 'Verifikasi Akun' },
      { action: 'detail', title: 'Lihat Detail' }
    ];
  }

  var options = {
    body: osBody,
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    tag: payload.id || payload.type || 'darrell-soft',
    renotify: !!payload.id,
    data: {
      link: payload.link || '/',
      // LIHAT DETAIL: daftar pendaftar lengkap (tanpa highlight baris) —
      // di-derive dari link dgn membuang param verifikasi=.
      detailLink: stripVerifikasiParam(payload.link || '/'),
      id: payload.id,
      type: payload.type
    },
    actions: notifActions,
    vibrate: soundOn ? [100, 50, 100] : undefined,
    silent: !soundOn
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      // FIX v335: "aktif" = user SEDANG melihat app sekarang juga — tab
      // harus 'visible' DAN 'focused' sekaligus. Tanda '||' lama membuat
      // window yang terlihat tapi TIDAK difokuskan (user sedang di window
      // lain) ikut dianggap aktif → toast OS dibisukan + hanya ringtone
      // in-app yang terdengar = keluhan "notif di luar aplikasi tidak
      // muncul, hanya ringtone saja". Kondisi tab latar/unfocused/ditutup
      // kini SELALU menghasilkan notifikasi OS bersuara penuh (silent:false).
      var active = clientList.filter(function (c) {
        return c.visibilityState === 'visible' && c.focused;
      });
      if (active.length > 0) {
        // App aktif → popup in-app tetap muncul via postMessage (tampilan
        // rich dgn tombol). Dipisah dari notifikasi OS — bukan pengganti.
        active.forEach(function (c) {
          try { c.postMessage({ type: 'NOTIF_NEW', payload: payload }); } catch (e) {}
        });
      }
      // NOTIFIKASI SISTEM SELALU TAMPIL (ala WhatsApp) — TIDAK lagi ditahan
      // walau app terbuka (lihat komentar blok di atas utk alasannya).
      // Saat app aktif: silent=true (tanpa suara/getar OS — popup in-app yang
      // berbunyi) agar tidak dobel suara; visual toast OS tetap tampil.
      var optsShow = active.length > 0
        ? Object.assign({}, options, { silent: true, vibrate: undefined })
        : options;
      // FIX Task 175 ("notif tidak muncul di luar aplikasi"): showNotification
      // BISA gagal diam-diam — penyebab paling umum: izin notifikasi situs
      // hilang/direset di level browser (site settings kembali ke default/
      // blocked, Chrome update/clear data). Tanpa catch, push datang tapi
      // TIDAK PERNAH tampil dan app tidak pernah tahu. Kini kegagalan diberi
      // tahu ke semua tab terbuka (PUSH_DISPLAY_FAILED) agar app bisa
      // menampilkan peringatan "aktifkan ulang notifikasi" ke user.
      return self.registration.showNotification(osTitle, optsShow).catch(function (err) {
        var reason = '';
        try { reason = String((err && err.message) || err || ''); } catch (e) {}
        return self.clients
          .matchAll({ type: 'window', includeUncontrolled: true })
          .then(function (cls) {
            cls.forEach(function (c) {
              try {
                c.postMessage({ type: 'PUSH_DISPLAY_FAILED', reason: reason });
              } catch (e) {}
            });
          })
          .catch(function () {});
      });
    })
  );
});

// Klik notifikasi sistem → buka / fokus halaman terkait lalu navigasi.
// Tombol aksi (Chrome/Android): 'verify' → deep-link verifikasi (highlight
// baris pendaftar); 'detail' → daftar pendaftar lengkap tanpa highlight.
self.addEventListener('notificationclick', (event) => {
  var data = event.notification.data || {};
  var link = data.link || '/';
  if (event.action === 'verify' && data.link) {
    link = data.link;
  } else if (event.action === 'detail' && data.detailLink) {
    link = data.detailLink;
  }
  event.notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        try {
          if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
            return client.focus().then(function (c) {
              c.postMessage({ type: 'NOTIF_NAVIGATE', payload: { link: link } });
            });
          }
        } catch (e) { /* url aneh — lanjut ke client berikutnya */ }
      }
      if (self.clients.openWindow) return self.clients.openWindow(link);
    })
  );
});
