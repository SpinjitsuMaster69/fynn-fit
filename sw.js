// Zuerst das Netz (höchstens 3 Sekunden), sonst die gespeicherte Version. So läuft die App auch ohne Empfang.
const CACHE = "fynn-fit-5";
const FILES = ["./", "index.html", "app.css", "app.js", "logic.js", "charts.js", "figures.js", "guide.js", "calendar.js", "manifest.webmanifest",
  "icons/volley-180.png", "icons/volley-192.png", "icons/volley-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fynn-fit-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(e.request, { cache: "no-cache" }).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    });
    net.catch(() => {});
    const slow = new Promise((_, no) => setTimeout(() => no(new Error("langsam")), 3000));
    try {
      return await Promise.race([net, slow]);
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true })) || net;
    }
  })());
});
