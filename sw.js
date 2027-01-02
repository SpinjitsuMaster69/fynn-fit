// Zuerst das Netz (höchstens 3 Sekunden), sonst die gespeicherte Version. So läuft die App auch ohne Empfang.
const CACHE = "fynn-fit-11";
const FIGS = "fynn-fit-figuren"; // Übungsbilder, bleiben über App-Updates hinweg liegen
const FILES = ["./", "index.html", "app.css", "app.js", "logic.js", "charts.js", "moves.js", "sheets.js", "guide.js", "calendar.js", "manifest.webmanifest",
  "icons/volley-180.png", "icons/volley-192.png", "icons/volley-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fynn-fit-") && k !== CACHE && k !== FIGS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
// Die App nennt beim Start alle Bilder: Fehlende werden geholt, veraltete gelöscht.
async function fill(list) {
  const cache = await caches.open(FIGS), want = new Set(list.map((f) => new URL(f, self.registration.scope).href));
  const have = new Set((await cache.keys()).map((r) => r.url));
  for (const u of have) if (!want.has(u)) await cache.delete(u);
  const rest = [...want].filter((u) => !have.has(u));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let u; (u = rest.shift());) await fetch(u).then((r) => r.ok && cache.put(u, r)).catch(() => {});
  }));
}
self.addEventListener("message", (e) => { if (Array.isArray(e.data?.figures)) e.waitUntil(fill(e.data.figures)); });

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/fig/")) {
    e.respondWith((async () => {
      const cache = await caches.open(FIGS), hit = await cache.match(url.href);
      if (hit) return hit;
      const r = await fetch(url.href);
      if (r.ok) cache.put(url.href, r.clone());
      return r;
    })());
    return;
  }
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
