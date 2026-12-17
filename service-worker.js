/* Service worker: strategia NETWORK-FIRST per i file dell'app.
   Quando sei online vince sempre l'ultima versione pubblicata
   (così aggiornamenti a config.js / app.js sono subito attivi);
   offline si usa la copia in cache. I dati Supabase restano online. */
const CACHE = "spese-condivise-v6";
const ASSETS = [
  "./",
  "./index.html",
  "./css/styles.css",
  "./js/config.js",
  "./js/export.js",
  "./js/app.js",
  "./vendor/supabase.js",
  "./vendor/chart.umd.min.js",
  "./vendor/jspdf.umd.min.js",
  "./vendor/jspdf.plugin.autotable.min.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  // Non intercettare le chiamate a Supabase o ad altri domini.
  if (url.origin !== self.location.origin) return;

  // Network-first: prova la rete, aggiorna la cache, fallback alla cache se offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
