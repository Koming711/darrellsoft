const CACHE_NAME = 'darrell-soft-v294';
// Cache data API TIDAK ikut versi deploy → data yang pernah dibuka
// tetap tersedia offline meskipun aplikasi baru di-deploy.
// v2: kunci cache kini PER-USER (lihat apiCacheKeyRequest) — cache lama
// (campuran antar akun) dibuang agar offline selalu = data akun yang login.
// KEBIJAKAN PERMANEN: TANPA batas jumlah entri (MAX_API_CACHE_ENTRIES
// dan trimApiCache DIHAPUS) — cache data tidak pernah dibuang otomatis.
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
  '/manifest.json',
  OFFLINE_URL,
];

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

  // CLEAR_API_CACHE: penghapusan MANUAL oleh pemilik akun
  // (Pengaturan → Penyimpanan Lokal → Hapus Cache). TIDAK dipanggil logout
  // / ganti akun / update aplikasi — cache permanen (lihat lib/auth.ts).
  if (event.data && event.data.type === 'CLEAR_API_CACHE' && event.data.uid) {
    event.waitUntil(clearApiCacheForUser(String(event.data.uid)));
    return;
  }
  // CLEAR_ALL_API_CACHE: penghapusan MANUAL seluruh cache data API
  // (diturunkan dari tombol hapus cache milik uid via cache-manager).
  if (event.data && event.data.type === 'CLEAR_ALL_API_CACHE') {
    event.waitUntil(caches.delete(API_CACHE_NAME));
    return;
  }
  // DELETE_APP_CACHES: penghapusan MANUAL cache ASET aplikasi (HTML/JS/CSS)
  // oleh pemilik akun. HANYA cache statis darrell-soft-* — data user
  // (darrell-api-runtime + IndexedDB) TIDAK tersentuh. Aset akan diisi ulang
  // oleh offline warm-up saat online.
  if (event.data && event.data.type === 'DELETE_APP_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('darrell-soft-'))
            .map((k) => caches.delete(k))
        )
      )
    );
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

/**
 * Strategi data API (GET): network-first.
 * - Online  → selalu ambil data terbaru dari server (data tetap fresh),
 *   lalu simpan salinan.
 * - Offline → sajikan salinan terakhir yang pernah dibuka (cached copy),
 *   sehingga aplikasi tetap bisa dipakai tanpa internet — TANPA
 *   "Network Error" / "Failed to fetch" di halaman utama.
 * TANPA batas entri & TANPA pembersihan otomatis (kebijakan permanen) —
 * penghapusan hanya manual oleh pemilik akun.
 */
/** Hapus MANUAL entri cache API milik satu uid (Pengaturan → Penyimpanan Lokal) */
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

  // Navigasi (HTML): CACHE-FIRST (spesifikasi C — "aplikasi langsung
  // menggunakan file aplikasi yang sudah tersimpan secara lokal", tanpa
  // memaksa refresh ke server saat dibuka kembali setelah lama idle).
  // Urutan: cache (exact) → cache start_url/root → network (cache miss /
  // belum pernah dibuka) → simpan salinan. Offline & cache kosong →
  // offline.html. Pembaruan halaman tetap berjalan lewat mekanisme SW
  // versi baru (activate membuang cache aset versi lama + offline warm-up
  // mengisi ulang) — BUKAN lewat refresh tiap navigasi.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const exact = await caches.match(event.request);
        if (exact) return exact;
        // Variants of start_url (mis. '/?source=pwa' saat dibuka dari icon PWA)
        const withStartUrl = await caches.match(START_URL, { ignoreSearch: true });
        if (withStartUrl && url.pathname === '/') return withStartUrl;
        // Root '/' selalu di-cache oleh precache → aplikasi tetap terbuka normal
        const root = url.pathname !== '/' ? await caches.match('/') : null;
        if (root) return root;
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        } catch (e) {
          const offlinePage = await caches.match(OFFLINE_URL);
          return offlinePage || Response.error();
        }
      })()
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
// - App FOKUS (terbuka & terlihat)  → JANGAN tampilkan notifikasi sistem
//   (hindari dobel dengan popup in-app); teruskan payload ke halaman via
//   postMessage → popup in-app yang menampilkan.
// - App di background / ditutup → tampilkan notifikasi sistem (push OS).
// - type 'registration' → judul OS spesifik per permintaan owner (Task 60):
//   "DARRELLSOFT – PENDAFTARAN USER BARU!" (judul popup in-app TIDAK berubah).
// - type 'test' → SELALU tampil sebagai notifikasi sistem (bypass cek fokus)
//   karena tujuannya MENGETES jalur push OS: layar kunci, app lain, browser
//   background. Judul: "DARRELLSOFT – TES PUSH BERHASIL!".
// - payload.sound === false → notifikasi senyap (silent) — menghormati
//   pengaturan suara notifikasi user (Pengaturan → Notifikasi). Mode senyap
//   & Do Not Disturb perangkat TETAP dihormati OS secara otomatis.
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
  var osTitle = payload.title || 'Darrellsoft';
  if (payload.type === 'registration') {
    osTitle = 'DARRELLSOFT – PENDAFTARAN USER BARU!';
  }
  if (payload.type === 'test') {
    osTitle = 'DARRELLSOFT – TES PUSH BERHASIL!';
  }

  var options = {
    body: payload.body || '',
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    tag: payload.id || payload.type || 'darrell-soft',
    renotify: !!payload.id,
    data: { link: payload.link || '/', id: payload.id, type: payload.type },
    vibrate: soundOn ? [100, 50, 100] : undefined,
    silent: !soundOn
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      // type 'test' → TIDAK melewati jalur popup in-app: tampilkan SELALU
      // notifikasi sistem agar tes push benar-benar menguji jalur OS.
      if (payload.type !== 'test') {
        var focused = clientList.filter(function (c) {
          return c.visibilityState === 'visible' || c.focused;
        });
        if (focused.length > 0) {
          // App aktif → popup in-app saja (tanpa notifikasi sistem = tidak dobel)
          focused.forEach(function (c) {
            c.postMessage({ type: 'NOTIF_NEW', payload: payload });
          });
          return;
        }
      }
      return self.registration.showNotification(osTitle, options);
    })
  );
});

// Klik notifikasi sistem → buka / fokus halaman terkait lalu navigasi.
self.addEventListener('notificationclick', (event) => {
  var link = (event.notification.data && event.notification.data.link) || '/';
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
