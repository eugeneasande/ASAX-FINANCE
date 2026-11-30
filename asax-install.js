/* ASAX install helper: "Install app" button for Chrome / Edge / Android / desktop, and a how-to card for iPhone / iPad.
   Add once to index.html:  <script src="asax-install.js" defer></script>
   Your own button can call  ASAX_INSTALL.install()  and listen for the 'asax-install-available' event. */
(function () {
  'use strict';
  if (window.ASAX_INSTALL) return;
  var KEY = 'asax_install_hide', WAIT = 7 * 864e5, ev = null, box = null;
  var ua = navigator.userAgent || '';
  var IOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function installed() {
    try { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || matchMedia('(display-mode: minimal-ui)').matches; } catch (e) { return false; }
  }
  function hidden() { try { return Date.now() - (+localStorage.getItem(KEY) || 0) < WAIT; } catch (e) { return false; } }
  function snooze() { try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} }
  function close() { if (box) { box.style.opacity = '0'; box.style.transform = 'translate(-50%,20px)'; var b = box; box = null; setTimeout(function () { b.remove(); }, 250); } }

  function css() {
    if (document.getElementById('asax-inst-css')) return;
    var s = document.createElement('style'); s.id = 'asax-inst-css';
    s.textContent = '.asax-pop{position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));transform:translate(-50%,0);z-index:2147483000;width:min(420px,calc(100vw - 24px));display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:18px;background:rgba(8,16,28,.94);border:1px solid rgba(0,229,255,.35);box-shadow:0 12px 40px rgba(0,0,0,.55),0 0 30px rgba(0,229,255,.12);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:#e3f1ff;font:13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;transition:opacity .25s,transform .25s;opacity:1}'
      + '.asax-pop img{width:44px;height:44px;border-radius:12px;object-fit:cover;flex:none;background:#000}'
      + '.asax-pop b{display:block;font-size:14px}.asax-pop span{color:#8fb4cc;font-size:12px}'
      + '.asax-pop .t{flex:1;min-width:0}.asax-pop button{border:0;cursor:pointer;font:inherit;border-radius:12px}'
      + '.asax-pop .go{background:linear-gradient(90deg,#00e5ff,#7c4dff);color:#02121c;font-weight:700;padding:9px 14px}'
      + '.asax-pop .x{background:transparent;color:#8fb4cc;font-size:18px;padding:4px 8px}';
    document.head.appendChild(s);
  }
  function show(html, goText, goFn) {
    if (box || installed()) return;
    css();
    box = document.createElement('div'); box.id = 'asax-inst'; box.className = 'asax-pop'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Install ASAX FINANCE');
    box.innerHTML = '<img src="asax-finance.jpeg" alt=""><div class="t">' + html + '</div><button class="go"></button><button class="x" aria-label="Not now">&times;</button>';
    box.querySelector('.go').textContent = goText;
    box.querySelector('.go').onclick = goFn;
    box.querySelector('.x').onclick = function () { snooze(); close(); };
    document.body.appendChild(box);
  }
  function install() {
    if (!ev) return Promise.resolve('unavailable');
    var e = ev; ev = null;
    e.prompt();
    return e.userChoice.then(function (c) { close(); if (c.outcome !== 'accepted') snooze(); return c.outcome; });
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); ev = e;
    try { window.dispatchEvent(new Event('asax-install-available')); } catch (x) {}
    if (!hidden()) setTimeout(function () { if (ev) show('<b>Install ASAX FINANCE</b><span>Opens instantly, works offline, full screen.</span>', 'Install', install); }, 2500);
  });
  window.addEventListener('appinstalled', function () { ev = null; close(); snooze(); });
  try { matchMedia('(display-mode: standalone)').addEventListener('change', function (m) { if (m.matches) close(); }); } catch (e) {}

  /* iPhone / iPad have no install event: show the steps once */
  if (IOS && !installed() && !hidden()) {
    window.addEventListener('load', function () {
      setTimeout(function () { show('<b>Add ASAX FINANCE to your Home Screen</b><span>Tap <b style="display:inline">Share</b> &#x2B06;&#xFE0E; then <b style="display:inline">Add to Home Screen</b>.</span>', 'Got it', function () { snooze(); close(); }); }, 4000);
    });
  }


  /* ---- "new version ready" card: shows when sw.js has saved a newer page, or a new worker takes over ---- */
  var upd = null;
  function updateCard() {
    if (upd || !document.body) return;
    css();
    upd = document.createElement('div'); upd.id = 'asax-upd'; upd.className = 'asax-pop';
    upd.style.cssText = 'top:calc(14px + env(safe-area-inset-top,0px));bottom:auto';
    upd.innerHTML = '<img src="asax-finance.jpeg" alt=""><div class="t"><b>New version ready</b><span>Reload to get the latest ASAX FINANCE.</span></div><button class="go">Reload</button><button class="x" aria-label="Later">&times;</button>';
    upd.querySelector('.go').onclick = function () { location.reload(); };
    upd.querySelector('.x').onclick = function () { upd.remove(); };
    document.body.appendChild(upd);
  }
  if ('serviceWorker' in navigator) {
    var hadWorker = !!navigator.serviceWorker.controller;   /* first-ever install is not an "update" */
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.asax === 'sw-update') updateCard(); });
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadWorker) updateCard(); });
  }

  window.ASAX_INSTALL = {
    available: function () { return !!ev; },
    installed: installed,
    install: install,
    ios: IOS
  };
})();