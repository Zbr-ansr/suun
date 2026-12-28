const VERSION = 'v10';
const SHELL = `suun-shell-${VERSION}`;
const VENDOR = 'suun-vendor-4.3.2';
const FILES = ['./', './manifest.webmanifest', './css/styles.css', './icons/icon-192.png', './icons/icon-512.png',
  ...['app', 'ui', 'voice', 'dictation', 'models', 'models-worker', 'downloader', 'sorter', 'splitter', 'db',
    'config', 'icons', 'background'].map((name) => `./js/${name}.js`)];

function isolate(res) {
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function install() {
  const cache = await caches.open(SHELL);
  await cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })));
  await self.skipWaiting();
}

async function activate() {
  const old = (await caches.keys()).filter((k) => /^suun-(shell|vendor)-/.test(k) && k !== SHELL && k !== VENDOR);
  await Promise.all(old.map((k) => caches.delete(k)));
  await self.clients.claim();
}

async function fromShell(req) {
  const cache = await caches.open(SHELL);
  return isolate(await cache.match(req, { ignoreSearch: true }) || await fetch(req));
}

async function fromVendor(e) {
  const req = e.request;
  const cache = await caches.open(VENDOR);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok) e.waitUntil(cache.put(req, res.clone()).catch(() => {}));
  return res;
}

self.addEventListener('install', (e) => e.waitUntil(install()));
self.addEventListener('activate', (e) => e.waitUntil(activate()));
self.addEventListener('fetch', (e) => {
  const { origin, hostname } = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (origin === self.location.origin) e.respondWith(fromShell(e.request));
  else if (hostname === 'cdn.jsdelivr.net') e.respondWith(fromVendor(e));
});
