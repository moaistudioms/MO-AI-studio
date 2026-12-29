const cacheName = "mo-studio-" + self.registration.scope + "-v1";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((c) =>
        c.addAll([
          "./",
          "./icon-192.png",
          "./icon-512.png",
          "./app.webmanifest",
        ]),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const r = event.request,
    url = new URL(r.url);
  if (
    r.method !== "GET" ||
    !url.href.startsWith(self.registration.scope) ||
    url.pathname.includes("/api/")
  )
    return;
  if (
    r.mode !== "navigate" &&
    !["script", "style", "image", "font"].includes(r.destination)
  )
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      const key = r.mode === "navigate" ? "./" : r;
      try {
        const res = await fetch(r);
        if (res.ok && res.type === "basic") await cache.put(key, res.clone());
        return res;
      } catch {
        return (await cache.match(key)) || Response.error();
      }
    })(),
  );
});
