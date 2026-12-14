/* Service worker for the Mr. Winston Calculus Page: keeps a copy of the page on the device, so it opens fast and
   works with no internet. build.py writes site/sw.js from this file: edit this file, not sw.js.

   How a new version reaches a device: build.py puts a new VERSION here whenever any file changes. The browser sees
   that sw.js is different, fetches the whole new set of files into a new cache, and then waits. The page shows
   "New version ready"; a tap (or closing every tab of the page) switches over. So a device never mixes old and new files. */
const VERSION = 'bb9ce4647ad4';
const CACHE = 'calc-' + VERSION;
const OWN = ["./", "apple-touch-icon.png", "chain-rule.html", "icon-192.png", "icon-512.png", "index.html", "integrals.html", "limits.html", "manifest.webmanifest", "rates.html", "sign-chart.html"];   // this site's own files
const CDN = ["https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-svg.js", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css", "https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js", "https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Mono:wght@400;600&family=Atkinson+Hyperlegible+Next:wght@400;600;700&family=Literata:opsz,wght@7..72,500;7..72,650&display=swap"];   // style sheets and scripts the apps load from other servers (the math display, a font list)

async function keep(cache, url, opts) {
  const r = await fetch(new Request(url, opts));
  if (!r.ok) throw new Error(url + ' ' + r.status);
  await cache.put(url, r.clone());
  return r;
}
const FAR = { mode: 'cors', credentials: 'omit' };

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // the site's own files: all of them, fresh from the server, or this version is not installed at all
    await Promise.all(OWN.map(u => keep(cache, u, { cache: 'reload' })));
    // from other servers: as much as can be had now (the page still installs if one of them cannot be reached)
    await Promise.all(CDN.map(async u => {
      try {
        const r = await keep(cache, u, FAR);
        if (!/\.css(\?|$)/.test(u)) return;
        // a style sheet names its fonts: keep the ones that sit beside it (the math display's)
        const css = await r.text(), home = new URL(u).origin, fonts = new Set();
        for (const m of css.matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)) {
          const f = new URL(m[1], u);
          if (f.origin === home) fonts.add(f.href);
        }
        await Promise.all([...fonts].map(f => keep(cache, f, FAR).catch(() => {})));
      } catch (err) {}
    }));
    if (!self.registration.active) self.skipWaiting();   // the very first visit: start working at once
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('calc-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const own = new URL(req.url).origin === self.location.origin;
  if (!own && !/^(style|script|font)$/.test(req.destination)) return;   // nothing else from other servers is touched
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: own, ignoreVary: true });
    if (hit) return hit;
    if (own) {
      try { return await fetch(req); }
      catch (err) {
        if (req.mode === 'navigate') { const home = await cache.match('index.html'); if (home) return home; }
        throw err;
      }
    }
    // from another server and not kept yet (a font a style sheet asks for later): fetch it in a way that can be kept
    try {
      const r = await fetch(req.url, FAR);
      if (r.ok) { cache.put(req.url, r.clone()).catch(() => {}); return r; }
    } catch (err) {}
    return fetch(req);
  })());
});
