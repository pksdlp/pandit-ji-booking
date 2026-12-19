/* Event Pro — Service Worker (Offline First)
   • ऐप की सभी फाइलें + CDN लाइब्रेरी + फ़ॉन्ट कैश में रहती हैं
   • पहले कैश से तुरंत खुलती है, पीछे से अपने-आप अपडेट होती है
   • Firebase/Firestore/Auth के नेटवर्क कॉल को नहीं छेड़ता (उनका अपना ऑफलाइन-सिंक चलता है) */
const VER = "evpro-v3";
const CORE = ["./", "./index.html", "./khata.html", "./manifest.webmanifest",
  "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png", "./logo.png", "./icon.svg"];
const CDN = [
  "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js",
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore-compat.js",
  "https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;600;700;800;900&display=swap"
];
const NO_INTERCEPT = /(firestore|identitytoolkit|securetoken|firebaseinstallations|googleapis\.com\/(identitytoolkit|oauth2)|accounts\.google|apis\.google|wa\.me|api\.whatsapp)/i;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(VER);
    for (const u of CORE) { try { await c.add(new Request(u, { cache: "reload" })); } catch (_) {} }
    for (const u of CDN) {
      try {
        const r = await fetch(u, { mode: "no-cors" });
        await c.put(u, r);
        // फ़ॉन्ट CSS के अंदर वाली फ़ॉन्ट-फाइलें भी रख लें
        if (u.includes("fonts.googleapis.com")) {
          try {
            const css = await (await fetch(u)).text();
            const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]);
            for (const f of urls) { try { await c.put(f, await fetch(f, { mode: "no-cors" })); } catch (_) {} }
          } catch (_) {}
        }
      } catch (_) {}
    }
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VER) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

async function swr(req, cacheKey) {
  const c = await caches.open(VER);
  const hit = await c.match(cacheKey || req, { ignoreSearch: false });
  const net = fetch(req).then(r => { if (r && (r.ok || r.type === "opaque")) c.put(cacheKey || req, r.clone()); return r; }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  const r = await net;
  return r || new Response("", { status: 504, statusText: "offline" });
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (NO_INTERCEPT.test(req.url)) return;
  if (req.mode === "navigate") {
    // ऐप का पेज: हमेशा कैश से तुरंत (ऑफलाइन-फर्स्ट), पीछे से नया वर्शन ले आओ
    const key = url.pathname.endsWith("khata.html") ? "./khata.html" : "./index.html";
    e.respondWith((async () => {
      const c = await caches.open(VER);
      const hit = await c.match(key);
      const net = fetch(req).then(r => { if (r && r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response("<h3>ऑफलाइन — पहली बार ऐप इंटरनेट से खोलें</h3>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
    })());
    return;
  }
  e.respondWith(swr(req));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (all.length) return all[0].focus();
    return self.clients.openWindow("./");
  })());
});
