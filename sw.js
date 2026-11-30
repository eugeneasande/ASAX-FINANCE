/* ASAX service worker v10 (an update reload `?_=` always fetches the page fresh) (+ Firebase web push: alerts arrive even when the app is closed): the whole app is saved on the device, so it opens instantly (even offline).
   - Pages open from the saved copy at once, then the new copy is fetched quietly in the background.
   - Libraries (Tailwind, Font Awesome, fonts, TradingView) and every file the page uses are downloaded
     at install, so nothing waits on a slow network.
   - Backend calls (Apps Script) and live market feeds are NEVER cached, so logins, balances, loans, trading-pool
     results and prices always come live. */
const VER = 'asax-v12';
const C_SHELL = 'asax-shell-' + VER;   /* the page + logos: replaced on every release */
const C_LIB   = 'asax-lib-v1';         /* CDN libraries + fonts: kept across releases (no re-download) */
const C_RT    = 'asax-rt-v1';          /* other files the app asks for while running */
const KEEP = [C_SHELL, C_LIB, C_RT];
const MAX_RT = 150;                    /* cap on runtime files so storage never balloons */
const NAV_WAIT = 6000;                 /* only used for a forced refresh (hard reload) */

const SCOPE = self.registration.scope;
const abs = u => new URL(u, SCOPE).href;
const INDEX = abs('./index.html');
const PAY = abs('./pay.html');   /* ASAX PAY gets the same instant-open + quiet-update treatment as ASAX FINANCE */
const CORE = ['./index.html', './pay.html', './manifest.webmanifest', './pay.webmanifest', './asax-pay.jpeg', './asax-finance.jpeg'];

/* immutable / versioned files: saved copy always wins. Changing files: saved copy first, refreshed behind the scenes */
const LIB_FIRST = /^(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.gstatic\.com)$/;
const LIB_SWR   = /^(cdn\.tailwindcss\.com|fonts\.googleapis\.com|s3\.tradingview\.com)$/;
const FALLBACK_LIBS = [   /* used only if cdn.js cannot be read */
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Space+Grotesk:wght@300;400;600;700&family=JetBrains+Mono:wght@400;700&display=swap',
  'https://s3.tradingview.com/tv.js'
];
let LIBS = FALLBACK_LIBS;
try { importScripts('./cdn.js'); if (self.ASAX_CDN) LIBS = self.ASAX_CDN.urls(); } catch (e) {}   /* one list for page and worker */
const M = { ignoreVary: true };

/* ---------- helpers ---------- */
async function grab(url) {   /* CORS first (readable, small); plain fallback for hosts without CORS */
  try { const r = await fetch(url, { mode: 'cors', credentials: 'omit' }); if (r && r.ok) return r; } catch (e) {}
  try { const r = await fetch(url, { mode: 'no-cors', credentials: 'omit' }); if (r && (r.ok || r.type === 'opaque')) return r; } catch (e) {}
  return null;
}
function cacheFor(u) {
  const x = new URL(u);
  if (x.origin === location.origin) return C_RT;
  return (LIB_FIRST.test(x.host) || LIB_SWR.test(x.host)) ? C_LIB : null;
}
/* woff2 files named inside a stylesheet. Google's CSS is split by script: keep only "latin" so we do not download 30 files */
function parseFonts(css, base) {
  const out = [];
  let m, re = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{[^}]*?url\(\s*['"]?([^'")]+)['"]?\s*\)/g, gfonts = false;
  while ((m = re.exec(css))) { gfonts = true; if (m[1] === 'latin') out.push(new URL(m[2], base).href); }
  if (!gfonts) {
    re = /url\(\s*['"]?([^'")]+\.woff2[^'")]*)['"]?\s*\)/g;
    while ((m = re.exec(css))) out.push(new URL(m[1], base).href);
  }
  return out.filter((u, i) => out.indexOf(u) === i);
}
/* every file the page itself points at (scripts, styles, images, icons) that is safe to save */
function pickAssets(html) {
  const out = [], re = /\b(?:src|href)=["']([^"'#?$<>{}\s+]+(?:\?[^"'$<>{}\s+]*)?)["']/g;
  let m;
  while ((m = re.exec(html)) && out.length < 60) {
    let u; try { u = new URL(m[1], SCOPE); } catch (e) { continue; }
    if (!/^https?:$/.test(u.protocol) || u.host === 'script.google.com' || u.hash === '#') continue;
    const same = u.origin === location.origin;
    if (same && !/\.(js|css|png|jpe?g|webp|svg|ico|gif|woff2?|json|webmanifest)$/i.test(u.pathname)) continue;
    if (!same && !(LIB_FIRST.test(u.host) || LIB_SWR.test(u.host))) continue;
    out.push(u.href);
  }
  return out.filter((u, i) => out.indexOf(u) === i);
}
async function put(url, resp) {
  const name = cacheFor(url); if (!name || !resp) return;
  await (await caches.open(name)).put(url, resp);
}
async function tell(msg) {
  const cl = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  cl.forEach(c => { try { c.postMessage(msg); } catch (e) {} });
}
async function trim(name, max) {
  const c = await caches.open(name), ks = await c.keys();
  if (ks.length > max) await Promise.all(ks.slice(0, ks.length - max).map(k => c.delete(k)));
}
const sig = r => (r.headers.get('etag') || '') + '|' + (r.headers.get('last-modified') || '') + '|' + (r.headers.get('content-length') || '');

/* ---------- download everything (install, and again whenever the page sends {type:'WARM'}) ---------- */
async function warmAll(extra) {
  const shell = await caches.open(C_SHELL);
  await Promise.allSettled(CORE.map(async u => {
    const r = await fetch(u, { cache: 'reload' });
    if (r.ok) await shell.put(abs(u), r);
  }));
  const want = new Set(LIBS.map(u => new URL(u, SCOPE).href));
  (extra || []).forEach(u => { try { const a = new URL(u, SCOPE).href; if (cacheFor(a)) want.add(a); } catch (e) {} });
  try {   /* learn what the saved page uses, so a new library never needs a code change here */
    for (const pg of [INDEX, PAY]) { const idx = await shell.match(pg); if (idx) pickAssets(await idx.text()).forEach(u => want.add(u)); }
  } catch (e) {}
  const lib = await caches.open(C_LIB);
  const have = new Set((await lib.keys()).map(k => k.url));
  const css = [];
  await Promise.allSettled([...want].filter(u => !have.has(u) || LIB_SWR.test(new URL(u, SCOPE).host)).map(async u => {
    const r = await grab(u); if (!r) return;
    if (/\.css(\?|$)|fonts\.googleapis\.com/.test(u) && r.type !== 'opaque') css.push([u, await r.clone().text()]);
    await put(u, r);
  }));
  const fonts = new Set();   /* the font files named inside those stylesheets */
  css.forEach(([u, t]) => parseFonts(t, u).forEach(f => fonts.add(f)));
  await Promise.allSettled([...fonts].filter(f => !have.has(f)).map(async f => { const r = await grab(f); if (r) await put(f, r); }));
}

self.addEventListener('install', e => {
  e.waitUntil(warmAll().catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    try { if (self.registration.navigationPreload) await self.registration.navigationPreload.enable(); } catch (x) {}
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => KEEP.indexOf(k) < 0).map(k => caches.delete(k)));   /* removes old asax-v6 etc. */
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'PUT_INDEX' && d.buf) e.waitUntil((async () => {
    let ok = false;
    try { await (await caches.open(C_SHELL)).put(d.page === 'pay' ? PAY : INDEX, new Response(d.buf, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); ok = true; } catch (x) {}
    try { if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok }); } catch (x) {}
  })());
  else if (d.type === 'WARM') e.waitUntil(warmAll(Array.isArray(d.urls) ? d.urls.slice(0, 40) : []).catch(() => {}));
  else if (d.type === 'CLEAR') e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf('asax-') === 0).map(k => caches.delete(k)))));
});

/* ---------- strategies ---------- */
async function refreshIndex(page) {   /* quiet background update of a page (FINANCE or PAY); tells the app when a NEW version arrived */
  page = page || INDEX;
  try {
    const shell = await caches.open(C_SHELL), old = await shell.match(page);
    const r = await fetch(page, { cache: 'no-cache' });
    if (!r || !r.ok) return;
    let changed = !old;
    if (old) {
      const a = sig(old), b = sig(r);
      changed = (a !== '||' || b !== '||') ? a !== b : (await old.clone().arrayBuffer()).byteLength !== (await r.clone().arrayBuffer()).byteLength;
    }
    if (changed && old) {   /* never swap a NEWER saved page for an OLDER one that a stale host still serves */
      const vOf = t => (/ASAX_APP_VERSION\s*=\s*'(\d+(?:\.\d+)*)'/.exec(t) || [])[1];
      const cmpV = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
      const a = vOf(await old.clone().text()), b = vOf(await r.clone().text());
      if (a && b && cmpV(b, a) < 0) changed = false;
    }
    if (changed) { await shell.put(page, r.clone()); await tell(page === PAY ? { asax: 'pay-update', ver: VER } : { asax: 'sw-update', ver: VER, what: 'page' }); }
  } catch (x) {}
}
async function navigate(e, page) {
  page = page || INDEX;
  const req = e.request, shell = await caches.open(C_SHELL), hit = await shell.match(page, M);
  const forced = req.cache === 'reload' || req.cache === 'no-cache' || /[?&]_=\d+/.test(req.url);   /* the updater adds ?_=time: never answer that from the saved copy */
  if (hit && !forced) { e.waitUntil(refreshIndex(page)); return hit; }      /* instant: saved page, update behind the scenes */
  try {
    const net = Promise.resolve(e.preloadResponse).then(p => p || fetch(req));
    const r = await (hit ? Promise.race([net, new Promise(res => setTimeout(res, NAV_WAIT, null))]) : net);
    if (r) { if (r.ok) e.waitUntil(shell.put(page, r.clone())); return r; }
  } catch (x) {}
  return hit || new Response('<!doctype html><meta name=viewport content="width=device-width"><body style="background:#05070d;color:#cfe9ff;font:16px system-ui;padding:32px">' + (page === PAY ? 'ASAX PAY' : 'ASAX FINANCE') + ' is offline and has no saved copy yet. Connect once and reopen.', { status: 503, headers: { 'Content-Type': 'text/html' } });
}
async function find(req) {
  for (const n of KEEP) { const c = await caches.open(n), r = await c.match(req, M); if (r) return { r, n }; }
  return null;
}
async function swr(e, home) {   /* saved copy now, newer copy saved for next time */
  const req = e.request, f = await find(req);
  const net = fetch(req).then(async r => {
    if (r && (r.ok || r.type === 'opaque')) { const n = f ? f.n : home; await (await caches.open(n)).put(req, r.clone()); if (n === C_RT) trim(C_RT, MAX_RT); }
    return r;
  });
  if (f) { e.waitUntil(net.catch(() => {})); return f.r; }
  try { return await net; } catch (x) { return Response.error(); }
}
async function first(e, home) {   /* saved copy always wins (versioned / immutable files) */
  const f = await find(e.request); if (f) return f.r;
  try {
    const r = await fetch(e.request);
    if (r && (r.ok || r.type === 'opaque')) e.waitUntil((await caches.open(home)).put(e.request, r.clone()));
    return r;
  } catch (x) { return Response.error(); }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range') || req.cache === 'no-store') return;
  const url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;
  // never touch the backend or live data feeds
  if (url.host === 'script.google.com' || url.host.endsWith('googleusercontent.com')) return;
  if (url.origin === location.origin && /^\/(api(\.html|\/.*)?|asax-api\.js|apicli(\.cmd|\.ps1)?)$/.test(url.pathname)) return;   /* API portal, SDK and installers: always straight from the network */
  if (/(^|\.)binance\.com$/.test(url.host)) return;   /* live market prices are never saved */   /* includes profiles, balances and every other API reply */

  if (req.mode === 'navigate') {
    if (/(^|\/)(index\.html)?$/.test(url.pathname)) { e.respondWith(navigate(e)); return; }
    if (/(^|\/)pay\.html$/.test(url.pathname)) { e.respondWith(navigate(e, PAY)); return; }
    return;   /* any other page: normal network */
  }
  if (url.origin === location.origin) { e.respondWith(swr(e, C_RT)); return; }
  if (LIB_FIRST.test(url.host)) { e.respondWith(first(e, C_LIB)); return; }
  if (LIB_SWR.test(url.host)) { e.respondWith(swr(e, C_LIB)); return; }
});

/* ---------- device notifications (unchanged) ---------- */
const MAX = 180000;   /* nothing stays in the notification panel longer than this (3 min) */

/* Tapping a notification or one of its buttons */
self.addEventListener('notificationclick', e => {
  const n = e.notification, d = n.data || {}, act = e.action || 'open';
  n.close();
  if (act === 'dismiss') return;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const nm = p => p.replace(/index\.html$/, ''), tp = nm(new URL(d.url || './', self.registration.scope).pathname);
    const c = list.find(x => 'focus' in x && nm(new URL(x.url).pathname) === tp);   /* the matching app window only (FINANCE vs PAY) */
    const payload = { rid: d.rid || null, go: d.go || 'alerts', type: d.type || 'info' };
    if (c) {                                   /* app open: focus it and hand over the action */
      try { await c.focus(); } catch (x) {}
      c.postMessage({ asax: 'action', action: act, data: payload });
    } else if (self.clients.openWindow) {      /* app closed: open it, page runs the action after sign-in */
      const base = new URL(d.url || './', self.registration.scope).href.split('#')[0];
      await self.clients.openWindow(base + '#asaxn=' + encodeURIComponent(JSON.stringify({ a: act, d: payload })));
    }
  })());
});

/* ---------- Firebase Cloud Messaging web push ----------
   The server (backend.gs) sends DATA-ONLY messages, so this worker controls exactly how they look.
   - App open and visible  -> no tray notification; the page is told to refresh at once (it shows its own toast).
   - App closed / hidden   -> a real notification appears in the device notification panel.
   - Same notification id never shows twice (the page polling and the push share the tag asax-n-<id>). */
const ASAX_IOS = /iPad|iPhone|iPod/.test((self.navigator && self.navigator.userAgent) || '');
const jparse = v => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (x) { return undefined; } };

self.addEventListener('push', e => {
  let raw = {};
  try { raw = e.data ? e.data.json() : {}; } catch (x) { raw = { body: e.data ? e.data.text() : '' }; }
  /* FCM wraps the payload as { data:{...}, notification:{...}, from, ... }; a plain Web Push is the object itself */
  const d = (raw && (raw.data || raw.notification)) ? Object.assign({}, raw.notification || {}, raw.data || {}) : (raw || {});
  const now = Date.now(), ttl = Math.min(+d.ttl || 120000, MAX), type = d.type || 'info';
  const tag = d.tag || (d.id ? 'asax-n-' + d.id : 'asax-push-' + now);
  const extra = jparse(d.data) || {};
  let actions = jparse(d.actions);
  if (!Array.isArray(actions)) {
    actions = type === 'reminder' && d.rid ? [{ action: 'snooze', title: 'Snooze 10 min' }, { action: 'done', title: 'Done' }]
      : type === 'chat' ? [{ action: 'open', title: 'Open chat' }]
      : (type === 'error' || type === 'warn') ? [{ action: 'open', title: 'View' }, { action: 'dismiss', title: 'Dismiss' }]
      : [{ action: 'open', title: 'Open ASAX' }];
  }
  const go = d.go || (type === 'chat' ? 'chat' : 'alerts'), pay = d.app === 'pay' || /pay\.html/.test(d.url || '');
  const opt = {
    body: d.body || '', icon: d.icon || (pay ? 'asax-pay.jpeg' : 'asax-finance.jpeg'), tag, renotify: true, timestamp: now,
    vibrate: jparse(d.vibrate) || [120, 60, 120], actions: actions.slice(0, 2),
    requireInteraction: !ASAX_IOS && (type === 'alert' || type === 'error'),
    data: Object.assign({ url: d.url || (pay ? './pay.html' : './'), go, type, rid: d.rid || null, exp: now + ttl, tag }, extra)
  };
  e.waitUntil((async () => {
    const cl = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cl.forEach(c => { try { c.postMessage({ asax: 'push', id: d.id || null, type }); } catch (x) {} });
    const visible = cl.some(c => c.visibilityState === 'visible');
    if (visible && !ASAX_IOS && d.force !== '1') return;            /* app is on screen: the page shows it itself (iOS must always show one) */
    if ((await self.registration.getNotifications({ tag })).length) return;   /* already shown by the page */
    await self.registration.showNotification(d.title || (pay ? 'ASAX PAY' : 'ASAX FINANCE'), opt);
    await new Promise(r => setTimeout(r, ttl));                       /* nothing stays in the panel longer than MAX */
    (await self.registration.getNotifications({ tag })).forEach(n => n.close());
  })());
});