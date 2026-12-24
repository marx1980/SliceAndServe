// Template for the service worker. The build (see vite.config.ts) fills in VERSION and FILES.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];

const PREFIX = 'slice-and-serve-';
const CACHE = PREFIX + VERSION;
/** On a connection this slow the stored copy opens instead. */
const SLOW_NETWORK_MS = 4000;

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own cache, so every stored file comes from the same release.
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  // Other games on this origin have caches too, so only older ones of this game go.
  const isOld = (name) => name.startsWith(PREFIX) && name !== CACHE;
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter(isOld).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// Files never differ by request header, and a `Vary` header would make stored files unusable.
const stored = (request) => caches.match(request, { cacheName: CACHE, ignoreVary: true });

/** The newest page when the network answers, otherwise the stored one. */
async function openPage(request) {
  const online = fetch(request);
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_NETWORK_MS));
  try {
    const page = (await Promise.race([online, slow])) ?? (await stored('index.html'));
    return page ?? (await online);
  } catch {
    return (await stored('index.html')) ?? Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else event.respondWith(stored(request).then((file) => file ?? fetch(request)));
});
