const CACHE_PREFIX = "moress-app-shell-";
const CACHE_NAME = `${CACHE_PREFIX}1`;
const APP_SCOPE_URL = new URL(self.registration.scope);
const APP_SHELL_URL = new URL("./", APP_SCOPE_URL);
const STATIC_ASSET_PATTERN = /\.(?:css|js|png|svg|webmanifest|ico)$/i;
const EXTRA_ASSET_PATHS = [
  "assets/Moress_Compact_Logo_Assets_V1/logo/moress-mark-gradient.svg",
  "icons/moress-192.png",
  "icons/moress-512.png"
];

function isAppStaticAsset(url) {
  return url.origin === self.location.origin
    && url.pathname.startsWith(APP_SCOPE_URL.pathname)
    && STATIC_ASSET_PATTERN.test(url.pathname);
}

async function cacheAppShell() {
  const shellResponse = await fetch(APP_SHELL_URL, { cache: "reload" });
  if (!shellResponse.ok) {
    throw new Error(`App shell request failed with status ${shellResponse.status}.`);
  }

  const shellHtml = await shellResponse.clone().text();
  const linkedAssets = [...shellHtml.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map(([, path]) => new URL(path, APP_SHELL_URL));
  const explicitAssets = EXTRA_ASSET_PATHS.map(path => new URL(path, APP_SCOPE_URL));
  const assetUrls = new Map(
    [...linkedAssets, ...explicitAssets]
      .filter(isAppStaticAsset)
      .map(url => [url.href, url])
  );
  const cache = await caches.open(CACHE_NAME);
  await cache.put(APP_SHELL_URL, shellResponse);

  await Promise.all([...assetUrls.values()].map(async url => {
    const response = await fetch(url, { cache: "reload" });
    if (!response.ok) {
      throw new Error(`App asset request failed with status ${response.status}: ${url.pathname}`);
    }
    await cache.put(url, response);
  }));
}

self.addEventListener("install", event => {
  event.waitUntil(cacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (
    requestUrl.origin !== self.location.origin
    || !requestUrl.pathname.startsWith(APP_SCOPE_URL.pathname)
  ) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(APP_SHELL_URL, response.clone());
        }
        return response;
      } catch (error) {
        const cachedShell = await caches.match(APP_SHELL_URL);
        if (cachedShell) return cachedShell;
        console.warn("Moress is offline and its app shell is not cached.", error);
        return new Response("Moress is offline. Connect to the internet and reload.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    })());
    return;
  }

  if (!isAppStaticAsset(requestUrl)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cachedAsset = await caches.match(request);
      if (cachedAsset) return cachedAsset;
      console.warn(`Moress asset is unavailable offline: ${requestUrl.pathname}`, error);
      return new Response("This Moress asset is not available offline.", { status: 503 });
    }
  })());
});
