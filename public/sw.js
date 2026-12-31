const CACHE_PREFIX = "moress-app-shell-";
const CACHE_NAME = `${CACHE_PREFIX}11`;
const APP_SCOPE_URL = new URL(self.registration.scope);
const APP_SHELL_URL = new URL("./", APP_SCOPE_URL);
const STATIC_ASSET_PATTERN = /\.(?:css|js|png|svg|webmanifest|ico)$/i;
const EXTRA_ASSET_PATHS = [
  "brand/moress-chat-bubble-compact.svg",
  "icons/moress-192.png",
  "icons/moress-512.png",
  "brand/moress-badge.png"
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

// ---------- Push notifications ----------
// An iPhone home-screen app does not say "Safari" in its user agent, so look for WebKit.
const isSafari = /applewebkit/i.test(navigator.userAgent) && !/chrome|chromium|crios|android|edg/i.test(navigator.userAgent);

// Carries out a notification button on the server, using the token from the push.
function act(data, op, text) {
  if (!data.api || !data.token) return Promise.reject(new Error("Not available"));
  return fetch(data.api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: data.token, op, text }) })
    .then(response => { if (!response.ok) throw new Error(`Action failed: ${response.status}`); });
}
const openWindows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });

self.addEventListener("push", event => {
  event.waitUntil((async () => {
    let data = {};
    try { data = event.data.json(); } catch { /* show a plain notice */ }
    // A test is always shown, so the person can see that it reached the phone.
    if (data.test) return self.registration.showNotification(data.title, {
      body: data.body, tag: "moress-test", renotify: true, vibrate: [70, 50, 70],
      icon: new URL("brand/moress-icon-192.png", APP_SCOPE_URL).href,
      badge: new URL("brand/moress-badge.png", APP_SCOPE_URL).href, data: {}
    });
    // Tell the sender it arrived. This runs beside showing it, so nothing waits.
    const delivered = act(data, "delivered").catch(() => {});
    const windows = await openWindows();
    // While Moress is on screen its own banner is used. Safari requires a system notice every time.
    const onScreen = !isSafari && windows.some(w => w.visibilityState === "visible" && w.focused);
    let choice = {};
    try { choice = await (await (await caches.open("moress-alerts")).match(new URL("alert-choice", APP_SCOPE_URL))).json(); } catch { /* not set */ }
    // A short system notice gives the same sound on screen as when Moress is closed.
    if (onScreen && (!choice.phone || choice.open === data.conversationId)) return delivered;

    const tag = data.conversationId || "moress";
    const earlier = await self.registration.getNotifications({ tag });
    const count = (earlier[0]?.data?.count || 0) + 1;
    const lines = [...(earlier[0]?.data?.lines || []), data.body || "New message"].slice(-4);
    const name = data.title || "Moress";
    await self.registration.showNotification(count > 1 ? `${name} · ${count} new` : name, {
      body: lines.join("\n"),
      icon: data.icon || new URL("brand/moress-icon-192.png", APP_SCOPE_URL).href,
      badge: new URL("brand/moress-badge.png", APP_SCOPE_URL).href,
      tag,
      renotify: true,
      timestamp: Date.now(),
      vibrate: [70, 50, 70],
      actions: data.token ? [
        { action: "reply", type: "text", title: "Reply", placeholder: "Message" },
        { action: "read", title: "Mark as read" }
      ] : [],
      data: { conversationId: data.conversationId, api: data.api, token: data.token, count, lines }
    });
    await delivered;
    if (onScreen) {
      await new Promise(done => setTimeout(done, 4000));
      (await self.registration.getNotifications({ tag })).forEach(n => n.close());
    }
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const data = event.notification.data || {};
  const id = data.conversationId;
  const text = (event.reply || "").trim();
  event.waitUntil((async () => {
    if (event.action === "read" || (event.action === "reply" && text)) {
      try {
        await act(data, event.action, text || undefined);
        (await openWindows()).forEach(w => w.postMessage({ type: "refresh" }));
      } catch {
        await self.registration.showNotification(event.action === "reply" ? "Reply not sent" : "Couldn’t mark as read", {
          body: text ? `“${text}” · Tap to open the chat` : "Tap to open the chat",
          icon: new URL("brand/moress-icon-192.png", APP_SCOPE_URL).href,
          tag: id,
          data: { conversationId: id }
        });
      }
      return;
    }
    // A tap, or a Reply button on a phone without a reply box, opens the chat.
    const open = (await openWindows()).find(w => w.url.startsWith(APP_SCOPE_URL.href));
    if (open) {
      await open.focus();
      if (id) open.postMessage({ type: "open-chat", id });
    } else {
      await self.clients.openWindow(id ? `${APP_SCOPE_URL.href}#chat=${id}` : APP_SCOPE_URL.href);
    }
  })());
});
