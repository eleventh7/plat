// Keeps what the visitor has already seen, so the app also opens without a connection.
// Pages and food data always come from the network first: a new deployment shows up at once.
const APP = 'plat-app';
const ASSETS = 'plat-assets';
const MEDIA = 'plat-media';
const API = 'plat-api';
const API_LIMIT = 200;
const WAIT = 3000;

const assetsIn = page => page.match(/\/assets\/[^"' ]+/g) ?? [];

/** Keep the page together with exactly the scripts and styles it needs. */
async function savePage(response) {
  const files = assetsIn(await response.clone().text());
  const assets = await caches.open(ASSETS);
  const missing = [];
  for (const file of files) if (!await assets.match(file)) missing.push(file);
  await assets.addAll(missing);
  await (await caches.open(APP)).put('/', response);
  for (const request of await assets.keys()) {
    if (!files.includes(new URL(request.url).pathname)) await assets.delete(request);
  }
}

async function save(name, request, response, limit) {
  const cache = await caches.open(name);
  await cache.put(request, response);
  if (!limit) return;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(key => cache.delete(key)));
}

/** The network answer, or the saved one when the network fails or stays silent. */
async function networkFirst(event, saved, store) {
  const network = fetch(event.request).then(response => {
    if (response.ok) event.waitUntil(store(response.clone()).catch(() => {}));
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const late = new Promise(resolve => setTimeout(resolve, WAIT));
  const first = await Promise.race([network.catch(() => undefined), late]);
  if (first && first.status < 500) return first;
  return await saved() ?? network;
}

/** The saved file at once, refreshed in the background. */
async function savedFirst(event) {
  const saved = await caches.match(event.request, { cacheName: MEDIA });
  const network = fetch(event.request).then(response => {
    if (response.ok) event.waitUntil(save(MEDIA, event.request, response.clone()).catch(() => {}));
    return response;
  });
  if (!saved) return network;
  event.waitUntil(network.catch(() => {}));
  return saved;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const page = await fetch('/', { cache: 'no-cache' });
    if (!page.ok) throw new Error(`Page unavailable: ${page.status}`);
    await savePage(page);
    await (await caches.open(MEDIA)).addAll(['/data/world.geojson', '/data/korea.geojson']);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// The first visit loads before this worker is in charge; the page then says what it used.
self.addEventListener('message', event => {
  if (!Array.isArray(event.data?.keep)) return;
  event.waitUntil(Promise.all(event.data.keep.map(async address => {
    const url = new URL(address, self.location.origin);
    const name = url.pathname.startsWith('/api/') ? API : MEDIA;
    if (url.origin !== self.location.origin || await caches.match(url.href, { cacheName: name })) return;
    const response = await fetch(url.href);
    if (response.ok) await save(name, url.href, response);
  }).map(done => done.catch(() => {}))));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname !== '/') return;
    event.respondWith(networkFirst(event, () => caches.match('/', { cacheName: APP }), savePage));
  } else if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(event, () => caches.match(request, { cacheName: API }),
      response => save(API, request, response, API_LIMIT)));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request, { cacheName: ASSETS }).then(saved => saved ?? fetch(request)));
  } else if (/^\/(images|data|icons)\//.test(url.pathname)) {
    event.respondWith(savedFirst(event));
  }
});
