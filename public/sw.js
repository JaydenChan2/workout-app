// Lets the app open with no signal. Only the app shell is cached here: workout data lives in
// IndexedDB, and API calls always go to the network.
const CACHE = "shell-v1";
const SHELL = "/";
const ASSET = /\/_next\/static\/[^"'\\\s<>)]+/g;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(refreshShell());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;

  if (request.mode === "navigate" && url.pathname === SHELL) {
    // Open instantly from the phone, then fetch the newest version for next time.
    event.waitUntil(refreshShell().catch(() => {}));
    event.respondWith(caches.match(SHELL).then((cached) => cached ?? fetch(request)));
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

/** Swaps in a new shell only once every file it needs is saved, so a dropped signal can't break it. */
async function refreshShell() {
  const response = await fetch(SHELL, { cache: "no-store" });
  // A redirect means signed out. Keep the shell we have.
  if (!response.ok || response.redirected) return;
  const html = await response.text();

  const cache = await caches.open(CACHE);
  const previous = await cache.match(SHELL);
  const assets = [...new Set(html.match(ASSET) ?? [])];
  await Promise.all(
    assets.map(async (path) => {
      if (await cache.match(path)) return;
      const asset = await fetch(path);
      if (!asset.ok) throw new Error(`Missing ${path}`);
      await cache.put(path, asset);
    }),
  );

  // Drop files that neither the old nor the new version uses.
  const keep = new Set([...assets, ...(((await previous?.text()) ?? "").match(ASSET) ?? [])]);
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url);
    if (pathname !== SHELL && !keep.has(pathname + search)) await cache.delete(request);
  }
  await cache.put(SHELL, new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}
