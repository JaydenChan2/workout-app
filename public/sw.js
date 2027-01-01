// Lets the app open with no signal. Only the app shell is cached here: workout data lives in
// IndexedDB, and API calls always go to the network.
const CACHE = "shell-v1";
/** The app, and the version without an account. */
const SHELLS = ["/", "/guest"];
const ASSET = /\/_next\/static\/[^"'\\\s<>)]+/g;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all(SHELLS.map(refreshShell)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate" && SHELLS.includes(url.pathname)) {
    // Open instantly from the phone, then fetch the newest version for next time.
    event.waitUntil(refreshShell(url.pathname).catch(() => {}));
    event.respondWith(caches.match(url.pathname).then((cached) => cached ?? fetch(request)));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request));
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request.url);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE);
    await cache.put(request.url, response.clone());
  }
  return response;
}

let queue = Promise.resolve();
/** One at a time, so one page's clean-up can't drop files another is still saving. */
function refreshShell(shell) {
  const run = queue.then(() => saveShell(shell));
  queue = run.catch(() => {});
  return run;
}

/** Swaps in a new shell only once every file it needs is saved, so a dropped signal can't break it. */
async function saveShell(shell) {
  const response = await fetch(shell, { cache: "no-store" });
  // A redirect means signed out. Keep the shell we have.
  if (!response.ok || response.redirected) return;
  const html = await response.text();

  const cache = await caches.open(CACHE);
  const assets = [...new Set(html.match(ASSET) ?? [])];
  await Promise.all(
    assets.map(async (path) => {
      if (await cache.match(path)) return;
      const asset = await fetch(path);
      if (!asset.ok) throw new Error(`Missing ${path}`);
      await cache.put(path, asset);
    }),
  );

  // Drop files that neither this version nor any page saved before it uses.
  const keep = new Set(assets);
  for (const saved of SHELLS) {
    const page = await (await cache.match(saved))?.text();
    for (const path of page?.match(ASSET) ?? []) keep.add(path);
  }
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url);
    if (!SHELLS.includes(pathname) && !keep.has(pathname + search)) await cache.delete(request);
  }
  await cache.put(shell, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}
