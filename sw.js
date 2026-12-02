/* sw.js — Service Worker Hỗ Trợ Hoạt Động Offline 100% cho Engineering Unified OS */
const CACHE_VERSION = 'eng-unified-os-offline-v1';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const CDN_CACHE = `${CACHE_VERSION}-cdn`;

const CORE_ASSETS = [
  './',
  './index.html',
  './bridge.js',
  './manifest.json',
  './logo.png',
  './modules/checklist.html',
  './modules/duty.html',
  './modules/power.html',
  './modules/log.html',
  './modules/stock.html'
];

const CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'unpkg.com',
  'cdn.jsdelivr.net',
  'esm.sh',
  'ga.jspm.io',
  'www.gstatic.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

const BYPASS_HOSTS = [
  'firebasedatabase.app',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'googleapis.com/google.firestore'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(async (cache) => {
      await Promise.allSettled(
        CORE_ASSETS.map((url) =>
          fetch(url, { cache: 'reload' })
            .then((res) => {
              if (res && res.ok) return cache.put(url, res.clone());
            })
            .catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== APP_SHELL_CACHE && k !== CDN_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Không can thiệp vào kết nối thời gian thực của Firebase Database / Firestore / Auth
  if (BYPASS_HOSTS.some((h) => url.hostname.includes(h) || url.href.includes(h))) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;
  const isCdn = CDN_HOSTS.some((h) => url.hostname.includes(h));

  // Tài nguyên nội bộ (HTML, JS, manifest, logo): Network-First để luôn lấy bản mới trên Cloudflare, mất mạng dùng Cache
  if (isSameOrigin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(APP_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req, { ignoreSearch: true });
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        })
    );
    return;
  }

  // Thư viện CDN (Tailwind, Lucide, SheetJS, Firebase JS SDK, React, Fonts): Stale-While-Revalidate
  if (isCdn) {
    event.respondWith(
      caches.open(CDN_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 503 });
      })
    );
  }
});
