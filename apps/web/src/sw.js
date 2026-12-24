/*
 * Makes Fieldbook open with no signal. vite.config.ts fills in the version and
 * the file list, and writes this to dist/sw.js. It only ever keeps the app's
 * own files: nothing from the account, and no client data, passes through here.
 */
const CACHE = 'fieldbook-__VERSION__';
const FILES = new Set(__FILES__);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([...FILES].map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((all) => Promise.all(all.filter((k) => k.startsWith('fieldbook-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// A new version waits, so it never swaps files under an open page. The page asks when it has only just
// opened (src/offline.ts), and another open window still says no.
self.addEventListener('message', (e) => {
  if (e.data !== 'switch') return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => (open.length <= 1 ? self.skipWaiting() : undefined)));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !FILES.has(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(url.pathname)) ?? fetch(e.request)));
});
