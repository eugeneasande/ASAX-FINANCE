#!/usr/bin/env node
/* ASAX FINANCE terminal client v2.3 — powered by ASAX CLOUD
   Zero dependencies. Needs Node 18+ (built-in fetch).
   Install:  curl -fsSL https://finance.asax.co.ke/cli | bash
*/
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), readline = require('readline'), http = require('http');

const VERSION = '2.7.10', BUILD = '2026-12-30';
const BACKEND = process.env.ASAX_DB_URL || 'https://script.google.com/macros/s/AKfycbxYUAqclRg8QeqmK1OWlKwoJEbHD-mVjE8y96vsopIU55yJXwHXbrUHfwjGFsuyfny7Zw/exec';
const DIR = path.join(os.homedir(), '.asax');
const F = { session: path.join(DIR, 'session.json'), cfg: path.join(DIR, 'config.json'), pf: path.join(DIR, 'portfolio.json'), notes: path.join(DIR, 'notes.txt'), device: path.join(DIR, 'device.json') };
fs.mkdirSync(DIR, { recursive: true }); F.upd = path.join(DIR, 'update.json'); F.alerts = path.join(DIR, 'alerts.json');

/* ---------- tiny helpers ---------- */
const NC = process.env.FORCE_COLOR ? false : (!process.stdout.isTTY || process.env.NO_COLOR);
const c = (n, s) => NC ? String(s) : `\x1b[${n}m${s}\x1b[0m`;
const TC0 = !NC && /truecolor|24bit/i.test(process.env.COLORTERM || '');   // ASAX ACCOUNT palette: silver · mint · soft red · amber
const rgbc = (r, g, b, n) => s => NC ? String(s) : TC0 ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m` : c(n, s);
const green = rgbc(155, 230, 180, 32), red = rgbc(255, 138, 138, 31), dim = s => c(90, s), cyan = rgbc(176, 188, 226, 36), amber = rgbc(255, 217, 138, 33), bold = s => c(1, s);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const writeJSON = (f, v, mode) => fs.writeFileSync(f, JSON.stringify(v, null, 2), { mode: mode || 0o644 });
const cfg = Object.assign({
  crypto: ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'],
  stocks: ['AAPL', 'NVDA', 'MSFT', 'TSLA'],
  indices: ['^GSPC', '^IXIC', '^DJI'],
  nse: ['SCOM.NR', 'EQTY.NR', 'KCB.NR'],          // Yahoo symbols — edit in ~/.asax/config.json
  feeds: ['https://www.capitalfm.co.ke/business/feed/'],
  refreshSec: 5
}, readJSON(F.cfg, {}));

// ---- Categorized news sources (mirror of ASAX Finance GUI index.html FEEDS) ----
const NEWS_FEEDS = {
  global: [['CNBC', 'https://search.cnbc.com/rs/search/combinedcms/view.xml?profile=100006641'], ['CNBC MKTS', 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069'], ['MARKETWATCH', 'https://feeds.content.dowjones.io/public/rss/mw_topstories'], ['YAHOO FIN', 'https://finance.yahoo.com/news/rssindex'], ['BBC BIZ', 'https://feeds.bbci.co.uk/news/business/rss.xml'], ['GUARDIAN', 'https://www.theguardian.com/business/rss'], ['AL JAZEERA', 'https://www.aljazeera.com/xml/rss/all.xml'], ['INVESTING', 'https://www.investing.com/rss/news.rss'], ['SEEKING ALPHA', 'https://seekingalpha.com/market_currents.xml']],
  kenya: [['BUSINESS DAILY', 'https://www.businessdailyafrica.com/rss/'], ['NATION BIZ', 'https://nation.africa/kenya/business/rss.xml'], ['THE STAR', 'https://www.the-star.co.ke/rss'], ['CAPITAL FM', 'https://www.capitalfm.co.ke/business/feed/'], ['KENYANS.CO.KE', 'https://www.kenyans.co.ke/feeds/news'], ['THE STANDARD', 'https://www.standardmedia.co.ke/rss/business.php']],
  africa: [['AFRICAN BUSINESS', 'https://african.business/feed'], ['BUSINESS LIVE SA', 'https://www.businesslive.co.za/rss/'], ['TECHCABAL', 'https://techcabal.com/feed/'], ['MONEYWEB', 'https://www.moneyweb.co.za/feed/'], ['ALLAFRICA BIZ', 'https://allafrica.com/tools/headlines/rdf/business/headlines.rdf']],
  crypto: [['COINDESK', 'https://www.coindesk.com/arc/outboundfeeds/rss/'], ['COINTELEGRAPH', 'https://cointelegraph.com/rss'], ['DECRYPT', 'https://decrypt.co/feed'], ['THE BLOCK', 'https://www.theblock.co/rss.xml'], ['BITCOIN MAG', 'https://bitcoinmagazine.com/.rss/full/'], ['CRYPTOCOMPARE', 'CC']],
  forex: [['FXSTREET', 'https://www.fxstreet.com/rss/news'], ['FOREXLIVE', 'https://www.forexlive.com/feed/news'], ['INVESTING FX', 'https://www.investing.com/rss/news_1.rss']],
  commodities: [['OILPRICE', 'https://oilprice.com/rss/main'], ['MINING.COM', 'https://www.mining.com/feed/'], ['KITCO', 'https://www.kitco.com/rss/']],
  tech: [['TECHCRUNCH', 'https://techcrunch.com/feed/'], ['THE VERGE', 'https://www.theverge.com/rss/index.xml'], ['ARS TECHNICA', 'https://feeds.arstechnica.com/arstechnica/index']]
};
const NEWS_CATS = ['global', 'kenya', 'africa', 'crypto', 'forex', 'commodities', 'tech'];
const CAT_LABEL = { global: 'GLOBAL', kenya: 'KENYA', africa: 'AFRICA', crypto: 'CRYPTO', forex: 'FOREX', commodities: 'COMMODITIES', tech: 'TECH' };
const NEWS_TTL = 5 * 60 * 1000;   // per-feed cache, 5 min (GUI parity)
const newsCache = {};             // url -> {t, items}

// ---- Static NSE fallback (GUI marketData.nse) so NSE shows even when Yahoo .NR fails ----
const NSE_STATIC = [
  { sym: 'SCOM', name: 'Safaricom Plc', price: 14.50, chg: -1.5 }, { sym: 'EQTY', name: 'Equity Group', price: 45.20, chg: 2.1 },
  { sym: 'KCB', name: 'KCB Group', price: 28.90, chg: 0.5 }, { sym: 'EABL', name: 'East African Breweries', price: 120.00, chg: 0.0 },
  { sym: 'COOP', name: 'Co-op Bank', price: 13.40, chg: -0.8 }, { sym: 'BAMB', name: 'Bamburi Cement', price: 23.50, chg: 0.3 },
  { sym: 'BRIT', name: 'Britam Holdings', price: 5.80, chg: -0.5 }, { sym: 'NCBA', name: 'NCBA Group', price: 38.10, chg: 1.2 },
  { sym: 'ABSA', name: 'Absa Bank Kenya', price: 14.90, chg: 0.8 }, { sym: 'DTK', name: 'Diamond Trust Bank', price: 48.00, chg: -0.3 },
  { sym: 'KPLC', name: 'Kenya Power', price: 1.80, chg: 2.2 }, { sym: 'BAT', name: 'BAT Kenya', price: 395.00, chg: -0.1 }
];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let JSON_OUT = false;        // set by --json flag: compact machine-readable output
const jprint = v => console.log(JSON_OUT ? JSON.stringify(v) : JSON.stringify(v, null, 2));
const num = (n, d = 2) => n == null || isNaN(n) ? '-' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = n => n == null || isNaN(n) ? dim('   -   ') : (n >= 0 ? green('▲ +' + n.toFixed(2) + '%') : red('▼ ' + n.toFixed(2) + '%'));
const pad = (s, n) => { s = String(s); const v = s.replace(/\x1b\[[0-9;]*m/g, ''); return s + ' '.repeat(Math.max(0, n - v.length)); };
const rpad = (s, n) => { s = String(s); const v = s.replace(/\x1b\[[0-9;]*m/g, ''); return ' '.repeat(Math.max(0, n - v.length)) + s; };

/* ---------- UI toolkit: gradients, boxes, spinners, skeleton loaders, dropdowns ---------- */
const strip = s => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const vlen = s => strip(s).length;
const TTY = !!(process.stdout.isTTY && process.stdin.isTTY);
const TRUE = !NC && /truecolor|24bit/i.test(process.env.COLORTERM || '');
const BA = [244, 246, 251], BB = [155, 230, 180];   // lumen silver → ASAX mint
const fg = (rgb, s) => NC ? String(s) : TRUE ? `\x1b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m${s}\x1b[0m` : cyan(s);
const grad = (s, a = BA, b = BB) => {
  if (!TRUE) return bold(cyan(s));
  const L = [...String(s)];
  return L.map((ch, i) => fg(a.map((v, k) => Math.round(v + (b[k] - v) * (L.length < 2 ? 0 : i / (L.length - 1)))), ch)).join('');
};
const inv = s => NC ? '› ' + s : '\x1b[7m' + s + '\x1b[0m';
const clip = (s, n) => {
  s = String(s); if (vlen(s) <= n) return s;
  let out = '', v = 0; const re = /\x1b\[[0-9;?]*[A-Za-z]|[\s\S]/g; let m;
  while ((m = re.exec(s))) { if (m[0][0] === '\x1b') { out += m[0]; continue; } if (v >= n - 1) break; out += m[0]; v++; }
  return out + '…' + (NC ? '' : '\x1b[0m');
};
const wrap = (t, w) => { const o = []; let l = ''; String(t).split(/\s+/).forEach(x => { if ((l + ' ' + x).trim().length > w) { o.push(l); l = x; } else l = (l + ' ' + x).trim(); }); if (l) o.push(l); return o; };
const termW = () => Math.max(60, Math.min(process.stdout.columns || 100, 110));
function box(lines, o = {}) {
  const title = o.title || '', col = o.color || cyan, mx = termW() - 6;
  const inner = Math.min(mx, Math.max(o.w || 0, vlen(title) + 4, ...lines.map(vlen)));
  const top = col('╭─ ') + (title ? bold(title) + ' ' : '') + col('─'.repeat(Math.max(1, inner - vlen(title) - (title ? 1 : 2))) + '╮');
  return ['  ' + top].concat(lines.map(l => '  ' + col('│ ') + pad(clip(l, inner), inner) + col(' │')), ['  ' + col('╰' + '─'.repeat(inner + 2) + '╯')]).join('\n');
}
const meter = n => { if (n == null || isNaN(n)) return dim('·····'); const k = Math.min(5, Math.max(1, Math.round(Math.abs(n)))); return (n >= 0 ? green : red)('█'.repeat(k)) + dim('░'.repeat(5 - k)); };
function table(head, rows) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => vlen(r[i]))));
  console.log('  ' + bold(cyan(head.map((h, i) => pad(h, w[i])).join('   '))));
  console.log('  ' + dim(w.map(n => '─'.repeat(n)).join('───')));
  rows.forEach(r => console.log('  ' + r.map((x, i) => pad(x, w[i])).join('   ')));
}
const FR = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const shimmer = i => { const n = 14, p = i % (n * 2 - 2), pos = p < n ? p : n * 2 - 2 - p; let o = ''; for (let j = 0; j < n; j++) { const d = Math.abs(j - pos); o += d === 0 ? fg(BA, '━') : d === 1 ? cyan('━') : dim('─'); } return o; };
const skel = (i, k) => dim('    ' + [9, 12, 10, 8].map((w, c) => { let o = ''; for (let j = 0; j < w; j++) { const x = (i * 2 + j + k * 3 + c * 5) % 34; o += x < 3 ? '▓' : x < 6 ? '▒' : '░'; } return o; }).join('   '));
async function spin(label, p, rows = 0) {            // animated spinner + shimmer bar + optional skeleton rows
  if (NC || !process.stdout.isTTY) return p;
  const out = process.stdout, t0 = Date.now(); let i = 0, drawn = 0;
  const frame = () => {
    const L = ['  ' + grad(FR[i % FR.length]) + ' ' + label + dim('  ' + ((Date.now() - t0) / 1000).toFixed(1) + 's  ') + shimmer(i)];
    for (let k = 0; k < rows; k++) L.push(skel(i, k));
    out.write((drawn ? '\x1b[' + drawn + 'A' : '') + L.map(l => '\r\x1b[2K' + l).join('\n') + '\n'); drawn = L.length; i++;
  };
  out.write('\x1b[?25l'); frame(); const iv = setInterval(frame, 80);
  try { return await p; } finally { clearInterval(iv); out.write('\x1b[' + drawn + 'A\x1b[J\x1b[?25h'); }
}
process.on('exit', () => { if (process.stdout.isTTY) process.stdout.write('\x1b[?25h'); });
/* dropdown: boxed list, type to filter, ↑↓ PgUp/PgDn Home/End, Enter selects, Esc cancels. resolves value or null */
function choose(title, opts, o = {}) {
  if (!TTY || !opts.length) return Promise.resolve(null);
  return new Promise(resolve => {
    const inp = process.stdin, out = process.stdout, hasPv = opts.some(x => x.peek || x.pv), PV = hasPv ? 4 : 0;
    const W = Math.max(54, Math.min(out.columns || 80, 92)), IW = W - 6, VIS = Math.max(4, Math.min(o.rows || 9, (out.rows || 24) - 8 - (hasPv ? PV + 1 : 0)));
    let q = '', cur = 0, top = 0, drawn = 0, tick = 0, rev = 0, closed = false, pt = null; const pc = new Map(), pend = new Set();
    const saved = inp.listeners('keypress'); saved.forEach(l => inp.removeListener('keypress', l));
    readline.emitKeypressEvents(inp);
    const wasRaw = inp.isRaw, wasPaused = inp.isPaused();
    inp.setRawMode(true); inp.resume();
    const L = () => { const t = q.toLowerCase(); return t ? opts.filter(x => (x.label + ' ' + (x.desc || '') + ' ' + (x.group || '')).toLowerCase().includes(t)) : opts; };
    const lw = Math.min(26, Math.max(...opts.map(x => String(x.label).length)) + 1);
    const row = s => cyan('  │ ') + pad(clip(s, IW), IW) + cyan(' │');
    const pvOf = x => { if (!x) return []; if (x.pv) return x.pv; if (x.peek) return pc.get(String(x.label)) || null; return []; };
    const want = x => { if (!x || !x.peek) return; const k = String(x.label); if (pc.has(k) || pend.has(k)) return; pend.add(k); Promise.resolve().then(() => x.peek()).then(r => pc.set(k, Array.isArray(r) ? r : [String(r)]), () => pc.set(k, [dim('preview unavailable')])).then(() => { pend.delete(k); if (!closed) draw(); }); };
    const draw = () => {
      const l = L(); cur = Math.max(0, Math.min(cur, l.length - 1)); if (cur < top) top = cur; if (cur >= top + VIS) top = cur - VIS + 1;
      const lines = [cyan('  ╭─ ') + bold(title) + ' ' + cyan('─'.repeat(Math.max(1, IW - vlen(title) - 1)) + '╮'),
        row((q ? bold(q) : dim('type to filter…')) + (Math.floor(tick / 6) % 2 ? cyan('▏') : ' ') + dim('   ' + opts.length + ' options')), cyan('  ├' + '─'.repeat(IW + 2) + '┤')];
      for (let k = 0; k < VIS; k++) {
        const x = l[top + k]; if (!x || k >= rev) { lines.push(row('')); continue; }
        const lab = pad(clip(String(x.label), lw), lw);
        if (top + k === cur) lines.push(cyan('  │ ') + inv(pad(clip(' ▸ ' + lab + ' ' + (x.desc || ''), IW), IW)) + cyan(' │'));
        else lines.push(row('   ' + bold(cyan(lab)) + ' ' + dim(x.desc || '')));
      }
      if (hasPv) {
        lines.push(cyan('  ├─ ') + bold('PREVIEW') + ' ' + cyan('─'.repeat(Math.max(1, IW - 8)) + '┤'));
        const pv = pvOf(l[cur]), pl = pv === null ? [dim('fetching live data ') + shimmer(tick)] : pv;
        for (let k = 0; k < PV; k++) lines.push(row(pl[k] == null ? '' : '  ' + pl[k]));
      }
      lines.push(cyan('  ├' + '─'.repeat(IW + 2) + '┤'));
      lines.push(row(dim((l.length ? (cur + 1) + '/' + l.length : 'no matches') + '  ·  ↑↓ move  ·  Enter select  ·  Esc cancel' + (top + VIS < l.length ? '  ▾' : ''))));
      lines.push(cyan('  ╰' + '─'.repeat(IW + 2) + '╯'));
      out.write('\x1b[?25l' + (drawn ? '\x1b[' + drawn + 'A' : '') + lines.map(s => '\r\x1b[2K' + s).join('\n') + '\n'); drawn = lines.length;
    };
    const sch = () => { clearTimeout(pt); pt = setTimeout(() => want(L()[cur]), 120); };
    const iv = setInterval(() => { tick++; if (rev < VIS) rev += 2; else if (!(hasPv && pvOf(L()[cur]) === null) && tick % 6) return; draw(); }, 60);
    const done = v => {
      closed = true; clearInterval(iv); clearTimeout(pt);
      inp.removeListener('keypress', onKey); saved.forEach(l => inp.on('keypress', l));
      inp.setRawMode(!!wasRaw); if (wasPaused) inp.pause();
      out.write('\x1b[' + drawn + 'A\x1b[J\x1b[?25h');
      if (v) console.log('  ' + green('✔ ') + dim(title + ' › ') + bold(v.label));
      resolve(v ? v.value : null);
    };
    const onKey = (s, k) => {
      k = k || {}; const l = L();
      if (k.name === 'escape' || (k.ctrl && (k.name === 'c' || k.name === 'd'))) return done(null);
      if (k.name === 'return' || k.name === 'enter') return l.length ? done(l[cur]) : undefined;
      if (k.name === 'up') cur = cur > 0 ? cur - 1 : l.length - 1;
      else if (k.name === 'down') cur = cur < l.length - 1 ? cur + 1 : 0;
      else if (k.name === 'pageup') cur = Math.max(0, cur - VIS);
      else if (k.name === 'pagedown') cur = Math.min(l.length - 1, cur + VIS);
      else if (k.name === 'home') cur = 0; else if (k.name === 'end') cur = l.length - 1;
      else if (k.name === 'backspace') { q = q.slice(0, -1); cur = 0; top = 0; }
      else if (s && s.length === 1 && s >= ' ' && !k.ctrl && !k.meta) { q += s; cur = 0; top = 0; }
      else return;
      sch(); draw();
    };
    inp.on('keypress', onKey); draw(); sch();
  });
}
/* at-a-glance data used by dropdown previews and the menu */
async function glance(sym) {
  sym = String(sym).toUpperCase(); let q;
  try { q = /^[A-Z]{3}\/[A-Z]{3}$/.test(sym) ? await priceOne(sym) : (cfg.crypto.includes(sym) || /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|TON|LTC|DOT)$/.test(sym)) ? await bq(sym) : await yq(sym); } catch (e) { return [dim('no data for ' + sym)]; }
  if (!q || q.price == null) return [dim('no data for ' + sym)];
  const L = [bold(symLabel(sym)) + '   ' + bold(num(q.price, q.price < 10 ? 4 : 2)) + '   ' + pct(q.chg) + '  ' + meter(q.chg)];
  if (q.spark && q.spark.length > 3) { const mn = Math.min(...q.spark), mx = Math.max(...q.spark), d = mx < 10 ? 4 : 2; L.push(spark(q.spark, 44, q.chg == null || q.chg >= 0)); L.push(dim('range ') + num(mn, d) + dim(' – ') + num(mx, d) + dim('   intraday')); }
  return L;
}
const peekFor = e => {
  const r = e.run.split(' ')[0], A = s => dim('  ◆ ') + s;
  if (['markets', 'crypto', 'terminal', 'watch', 'price'].includes(r) && SNAP.q.length) return A(SNAP.q.slice(0, 3).map(x => bold(x.sym) + ' ' + num(x.price, x.price < 10 ? 4 : 2) + ' ' + pct(x.chg)).join('   '));
  if ((r === 'news' || r === 'cnews') && SNAP.news[0]) return A(dim('latest  ') + clip(SNAP.news[0].t, 70));
  if (r === 'pf') { const n = Object.keys(readJSON(F.pf, {})).length; return A(dim('local portfolio  ') + bold(n) + dim(' position' + (n === 1 ? '' : 's'))); }
  if (r === 'note' || r === 'notes') { const n = fs.existsSync(F.notes) ? fs.readFileSync(F.notes, 'utf8').split('\n').filter(Boolean).length : 0; return A(dim('saved notes  ') + bold(n)); }
  if (['kian', 'pay', 'stake', 'unstake', 'checkin', 'loan', 'trade'].includes(r)) return A(SNAP.kian != null ? dim('Kian balance  ') + green('KES ' + num(SNAP.kian)) : dim(sess() ? 'loading your balance…' : 'sign in to see your balance'));
  if (r === 'version' || r === 'update') return A(UPD ? amber('update v' + UPD + ' available') : dim('you are on v' + VERSION));
  if (r === 'login' || r === 'whoami' || r === 'account') { const s = sess(); return A(s ? dim('signed in as ') + bold((s.user && (s.user.name || s.user.code)) || 'you') : dim('not signed in')); }
  if (r === 'alert') { const n = readJSON(F.alerts, []).filter(x => !x.hit).length; return A(dim('armed alerts  ') + bold(n)); }
  return '';
};
const LOGO = [' ▄▀█ █▀ ▄▀█ ▀▄▀', ' █▀█ ▄█ █▀█ █ █'];
const logo = () => LOGO.map(l => grad(l));
const LABEL = { lookup: 'Looking up staff code', login: 'Verifying credentials', logout: 'Signing out', secUnlock: 'Verifying master key', asaxLogin: 'Verifying ASAX Account ticket', tradeList: 'Loading your trades', tradeSave: 'Saving trade', finOverview: 'Reading finance overview', payMine: 'Fetching payslips', econMine: 'Loading Kian wallet', econCheckin: 'Claiming check-in bonus', econCompany: 'Loading company fund', news: 'Pulling the news feed', ping: 'Pinging ASAX Cloud' };

const hget = async (url, opt = {}) => {            // 10s default timeout so a hung feed can't freeze the terminal
  if (!opt.signal) opt.signal = AbortSignal.timeout(10000);
  const r = await fetch(url, Object.assign({ headers: { 'User-Agent': 'Mozilla/5.0 ASAX-CLI/' + VERSION } }, opt));
  if (!r.ok) throw new Error(url.split('/')[2] + ' HTTP ' + r.status);
  return r;
};

/* ---------- ASAX CLOUD (Apps Script) ---------- */
const sess = () => readJSON(F.session, null);
const deviceId = () => {      // one stable id per install, so Sentinel recognises this terminal after you approve it once
  let d = readJSON(F.device, null);
  if (!d || !d.id) { d = { id: 'cli-' + require('crypto').randomBytes(8).toString('hex') }; writeJSON(F.device, d, 0o600); }
  return d.id;
};
const fp = () => ({           // device signature sent to ASAX Sentinel
  d: deviceId(), dt: 'cli', dn: 'ASAX CLI · ' + os.hostname(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  lg: (/^[a-z]{2}/i.exec(process.env.LANG || '') || ['en'])[0].toLowerCase(), hr: new Date().getHours(), bot: 0, ip: '', cc: '', rg: '', la: null, lo: null,
  sp: { os: os.platform() + ' ' + os.release(), node: process.version, cli: VERSION }
});
async function post(action, params, timeoutMs = 45000) {
  const s = sess();
  const res = await fetch(BACKEND, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(Object.assign({ action, token: s ? s.token : '', fp: fp() }, params || {}))
  });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('Server sent an unexpected reply (is the Apps Script deployed as a Web app?)'); }
  if (!j.ok) {
    const e = new Error(j.error || 'Request failed'); e.code = j.code || 'ERR'; e.sec = j.sec || null;
    if (e.code === 'AUTH' && s) { fs.rmSync(F.session, { force: true }); e.message += ' — session cleared, run: login'; }
    throw e;
  }
  return j;
}
/* open a URL in the user's default browser (Linux: xdg-open, macOS: open, Windows: start) */
const openBrowser = url => {
  try { require('child_process').spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open', [url], { stdio: 'ignore', detached: true }); return true; }
  catch (e) { return false; }
};
/* ASAX Account OAuth-style callback — fixed URL registered once in Allowed redirect URLs at accounts.asax.co.ke */
const ASAX_CALLBACK_PORT = 45321;
const ASAX_CALLBACK = 'http://127.0.0.1:' + ASAX_CALLBACK_PORT + '/asax-account/callback';
/* ASAX Sentinel: a new device must be approved with your 6-digit master key (same as the web app) */
async function unlockFlow(lock) {
  const now = Date.now();
  if (lock.adm) throw new Error('Locked until an administrator releases it: ' + (lock.why || ''));
  if (lock.until && lock.until > now) throw new Error('Locked for another ' + Math.ceil((lock.until - now) / 60000) + ' min: ' + (lock.why || ''));
  console.log(amber('\n! ASAX Sentinel: ') + (lock.ask ? 'new device "ASAX CLI" — approve it with your master key.' : (lock.why || 'identity check failed')));
  if (lock.ask && lock.deadline) console.log(dim('  you have until ' + new Date(lock.deadline).toLocaleTimeString() + ' before it is locked down'));
  for (;;) {
    const key = await ask('master key (6 digits, blank to cancel): ', true);
    if (!key) throw new Error('Device not approved.');
    try { await post('secUnlock', { key }); console.log(green('device approved')); return; }
    catch (e) { if (e.code !== 'KEY') throw e; console.log(red(e.message)); }
  }
}
async function api(action, params) {
  const timeout = action === 'asaxLogin' ? 120000 : 45000;
  try { return await spin(LABEL[action] || 'Calling ' + action, post(action, params, timeout), 2); }
  catch (e) {
    if (e.code === 'LOCKDOWN' && e.sec && action !== 'secUnlock') { await unlockFlow(e.sec); return spin(LABEL[action] || 'Calling ' + action, post(action, params, timeout), 2); }
    if (action === 'asaxLogin' && e.name === 'AbortError') {
      console.log(amber('  ! verify timed out, retrying…'));
      try { return await spin(LABEL[action], post(action, params, 120000), 2); }
      catch (e2) { throw e2; }
    }
    throw e;
  }
}
const needLogin = () => { if (!sess()) throw new Error('Not signed in. Run: login'); };

/* ---------- prompts ---------- */
let rl = null;
function ask(q, hidden) {
  return new Promise(res => {
    const own = !rl;
    const r = rl || readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const w = r._writeToOutput; r._writeToOutput = s => { if (s.includes(q)) w.call(r, s); };
      r.question(q, a => { r._writeToOutput = w; process.stdout.write('\n'); if (own) r.close(); res(a.trim()); });
    } else r.question(q, a => { if (own) r.close(); res(a.trim()); });
  });
}

/* ---------- market data ---------- */
async function cryptoQuotes(list) {
  try {
    const out = [];
    for (const s of list) {
      const j = await (await hget('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=' + s + 'USDT')).json();
      out.push({ sym: s, price: +j.lastPrice, chg: +j.priceChangePercent, vol: +j.quoteVolume });
    }
    return out;
  } catch (e) {                                    // fallback: CoinGecko
    const ids = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', BNB: 'binancecoin', XRP: 'ripple' };
    const q = list.map(s => ids[s] || s.toLowerCase()).join(',');
    const j = await (await hget(`https://api.coingecko.com/api/v3/simple/price?ids=${q}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`)).json();
    return list.map(s => { const d = j[ids[s] || s.toLowerCase()] || {}; return { sym: s, price: d.usd, chg: d.usd_24h_change, vol: d.usd_24h_vol }; });
  }
}
async function yahoo(list) {
  return Promise.all(list.map(async s => {
    try {
      const m = (await (await hget('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) + '?interval=1d&range=1d')).json()).chart.result[0].meta;
      const prev = m.chartPreviousClose || m.previousClose;
      return { sym: s, price: m.regularMarketPrice, chg: prev ? (m.regularMarketPrice - prev) / prev * 100 : null, cur: m.currency };
    } catch (e) { return { sym: s, price: null, chg: null }; }
  }));
}
async function forexQuotes() {
  const j = await (await hget('https://open.er-api.com/v6/latest/USD')).json(), r = j.rates;
  return [['EUR/USD', 1 / r.EUR], ['GBP/USD', 1 / r.GBP], ['USD/JPY', r.JPY], ['USD/KES', r.KES], ['EUR/KES', r.KES / r.EUR], ['GBP/KES', r.KES / r.GBP]]
    .map(([sym, price]) => ({ sym, price, chg: null }));
}
const nseStatic = () => NSE_STATIC.map(x => ({ sym: x.sym + '.NR', price: x.price, chg: x.chg, cur: 'KES' }));
const SECTIONS = {
  crypto: async () => cryptoQuotes(cfg.crypto), stocks: async () => yahoo(cfg.stocks),
  indices: async () => yahoo(cfg.indices),
  nse: async () => { const live = await yahoo(cfg.nse); return live.map(x => x.price != null ? x : (nseStatic().find(n => n.sym === x.sym) || { sym: x.sym, price: null, chg: null })); },
  forex: forexQuotes
};
const showQuotes = (title, q) => {
  console.log('\n  ' + grad('▌ ' + title.toUpperCase()) + dim('  ' + q.length + ' symbols · ' + new Date().toLocaleTimeString('en-GB')));
  table(['SYMBOL', 'PRICE', 'CHG 24H', 'MOVE'], q.map(x => [bold(x.sym), rpad(num(x.price, x.price < 10 ? 4 : 2), 12), pct(x.chg), meter(x.chg)]));
};
async function priceOne(sym) {
  sym = sym.toUpperCase();
  if (cfg.crypto.includes(sym) || /^(BTC|ETH|SOL|BNB|XRP|DOGE|ADA|TON|LTC|DOT)$/.test(sym)) return (await cryptoQuotes([sym]))[0];
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(sym)) return (await forexQuotes()).find(x => x.sym === sym) || { sym, price: null };
  const r = (await yahoo([sym]))[0];
  if (r.price == null && sym.endsWith('.NR')) { const s = NSE_STATIC.find(n => n.sym === sym.slice(0, -3)); if (s) return { sym, price: s.price, chg: s.chg, cur: 'KES' }; }
  return r;
}

/* ---------- commands ---------- */
const C = {};
C.clear = async () => process.stdout.write('\x1b[2J\x1b[H');
C.exit = C.quit = async () => { if (rl) rl.close(); process.exit(0); };

const SK = k => k === 'forex' ? 6 : (cfg[k] || []).length || 4;
for (const k of ['crypto', 'forex', 'stocks', 'indices', 'nse']) C[k] = async () => showQuotes(k, await spin('Fetching ' + k + ' quotes', SECTIONS[k](), SK(k)));
C.markets = C.ls = async () => { for (const k of ['crypto', 'forex', 'stocks', 'indices']) { try { showQuotes(k, await spin('Fetching ' + k + ' quotes', SECTIONS[k](), SK(k))); } catch (e) { console.log(red(k + ': ' + e.message)); } } };
C.top = C.crypto;
C.price = async a => {
  if (!a.length) {
    const opts = [].concat(cfg.crypto, cfg.stocks, cfg.nse, cfg.indices, ['EUR/USD', 'USD/KES']).map(x => ({ label: x, value: x, peek: () => glance(x), desc: cfg.crypto.includes(x) ? 'crypto' : cfg.nse.includes(x) ? 'NSE' : cfg.indices.includes(x) ? 'index' : /\//.test(x) ? 'forex' : 'stock' }));
    opts.push({ label: 'Custom…', value: '__c', desc: 'type your own symbols' });
    const v = await choose('Quote which symbol?', opts);
    if (!v) throw new Error('usage: price <SYM...>');
    a = v === '__c' ? (await ask(cyan('symbols') + dim(' › '))).split(/\s+/).filter(Boolean) : [v];
    if (!a.length) throw new Error('usage: price <SYM...>');
  }
  const q = await spin('Looking up ' + a.join(', '), Promise.all(a.map(priceOne)), a.length); showQuotes('quotes', q);
};
C.watch = async a => {
  const list = a.length ? a : null; let first = true;
  let stop = false; const onInt = () => { stop = true; }; process.once('SIGINT', onInt);
  while (!stop) {
    try {
      const pr = list ? Promise.all(list.map(priceOne)) : Promise.all([cryptoQuotes(cfg.crypto), forexQuotes()]).then(x => x[0].concat(x[1])); const out = first ? await spin('Connecting to live feed', pr, 5) : await pr; first = false;
      process.stdout.write('\x1b[2J\x1b[H'); showQuotes('live · ' + new Date().toLocaleTimeString(), out);
      console.log(dim('\nCtrl-C to exit'));
    } catch (e) { console.log(red(e.message)); }
    for (let i = 0; i < cfg.refreshSec * 10 && !stop; i++) await sleep(100);
  }
  console.log();
};
C.news = async a => {
  const cat = (a[0] || 'all').toLowerCase();
  const n = +a[1] || 20;
  if (cat !== 'all' && !NEWS_FEEDS[cat]) return console.log(red('  ✖ unknown news category') + dim('  categories: ' + NEWS_CATS.join(', ')));
  const cats = cat === 'all' ? NEWS_CATS : [cat];
  const { items, ok, total } = await spin('Pulling ' + (cat === 'all' ? 'all ' + NEWS_CATS.length + ' categories' : cat) + ' news sources', gatherNews(cats), cats.length);
  const list = items.slice(0, n);
  console.log('\n  ' + grad('▌ ' + (cat === 'all' ? 'ALL NEWS' : CAT_LABEL[cat] || cat.toUpperCase())) + dim('  ' + ok + '/' + total + ' sources live · ' + list.length + ' headlines'));
  list.forEach(x => console.log(`  ${dim(new Date(x.pubDate).toISOString().slice(5, 16).replace('T', ' '))}  ${cyan('◆')} ${bold(x.title)} ${dim('· ' + tagSrc(x))}`));
  if (!list.length) console.log(dim('  No headlines (feeds unreachable) — try again later'));
  if (cat === 'all') console.log(dim('  filter a section: news global | news kenya | news africa | news crypto | news forex | news commodities | news tech'));
};
C.calc = async a => {
  const e = a.join(' '); if (!/^[0-9+\-*/().%\s,e^]+$/i.test(e)) throw new Error('numbers and + - * / ( ) % only');
  console.log(cyan(String(Function('"use strict";return (' + e.replace(/\^/g, '**') + ')')())));
};

C.pf = async a => {
  const pf = readJSON(F.pf, {});
  if (a[0] === 'add') { const [, s, q, cost] = a; if (!s || !+q || !+cost) throw new Error('usage: pf add <SYM> <qty> <cost>'); pf[s.toUpperCase()] = { qty: +q, cost: +cost }; writeJSON(F.pf, pf); console.log(green('saved ') + s.toUpperCase()); return; }
  if (a[0] === 'rm') { if (!a[1] && process.stdin.isTTY) { const k = Object.keys(pf); if (!k.length) throw new Error('Portfolio is empty'); a[1] = await choose('Remove which position?', k.map(x => ({ label: x, value: x, desc: pf[x].qty + ' @ ' + pf[x].cost, peek: () => glance(x).then(L => L.concat(dim('you hold ') + bold(pf[x].qty) + dim(' @ ' + pf[x].cost))) }))); if (!a[1]) throw new Error('cancelled'); } delete pf[(a[1] || '').toUpperCase()]; writeJSON(F.pf, pf); console.log(green('removed')); return; }
  const syms = Object.keys(pf); if (!syms.length) return console.log(dim('Empty. Add one: pf add BTC 0.5 60000'));
  const q = await spin('Valuing your portfolio', Promise.all(syms.map(priceOne)), syms.length); let tv = 0, tc = 0;
  table(['SYMBOL', 'QTY', 'COST', 'PRICE', 'VALUE', 'P/L'], q.map(x => {
    const p = pf[x.sym], v = (x.price || 0) * p.qty, cst = p.cost * p.qty; tv += v; tc += cst; const pl = cst ? (v - cst) / cst * 100 : null;
    return [bold(x.sym), rpad(num(p.qty, 4), 10), rpad(num(p.cost), 10), rpad(num(x.price), 10), rpad(num(v), 12), pct(pl)];
  }));
  console.log(dim('\nTOTAL ') + bold(num(tv)) + '  ' + pct(tc ? (tv - tc) / tc * 100 : null));
};
C.note = async a => { if (!a.length) throw new Error('usage: note <text>'); fs.appendFileSync(F.notes, new Date().toISOString() + '  ' + a.join(' ') + '\n'); console.log(green('noted')); };
C.notes = async () => console.log(fs.existsSync(F.notes) ? fs.readFileSync(F.notes, 'utf8') : dim('No notes'));
C.config = async () => console.log(F.cfg + '\n' + JSON.stringify(cfg, null, 2));


/* ---------- ASAX TERMINAL: full-screen live market dashboard (v2.3) ---------- */
const FONT = { A: ['▄▀█', '█▀█'], S: ['█▀', '▄█'], X: ['▀▄▀', '█ █'], F: ['█▀▀', '█▀ '], I: ['█', '█'], N: ['█▄ █', '█ ▀█'], C: ['█▀▀', '█▄▄'], E: ['█▀▀', '██▄'], ' ': ['  ', '  '] };
const bigText = t => [0, 1].map(r => [...t].map(ch => (FONT[ch] || FONT[' '])[r]).join(' '));
const lerp = (i, n) => BA.map((v, k) => Math.round(v + (BB[k] - v) * (n < 2 ? 0 : i / (n - 1))));
async function boot() {                                   // short animated intro, purely visual
  if (!TTY || NC || process.env.ASAX_NOINTRO) return;
  const out = process.stdout, a = bigText('ASAX'), b = bigText('FINANCE'), L = [].concat(a, [''], b), mx = Math.max(...L.map(vlen));
  out.write('\x1b[?25l\x1b[2J\x1b[H\n\n');
  const F = 22;
  for (let f = 0; f <= F; f++) {
    const vis = Math.ceil((mx + 3) * f / F);
    out.write('\x1b[3;1H' + L.map(l => '  ' + [...l].map((ch, i) => ch === ' ' ? ' ' : i < vis - 2 ? fg(lerp(i, mx), ch) : i < vis ? fg([255, 255, 255], ch) : ' ').join('')).join('\n') + '\n');
    await sleep(28);
  }
  out.write('\n');
  for (const s of ['securing channel  ·  ASAX CLOUD', 'market engines  ·  crypto  fx  equities  NSE', 'sentinel device trust', 'terminal v' + VERSION + ' ready']) { out.write('  ' + green('◆ ') + dim(s) + '\n'); await sleep(110); }
  await sleep(220); out.write('\x1b[?25h');
}

const SPK = '▁▂▃▄▅▆▇█';
function spark(a, w, up) {
  if (!a || a.length < 2 || w < 4) return '';
  a = a.slice(-w); const mn = Math.min(...a), mx = Math.max(...a), r = (mx - mn) || 1;
  return (up ? green : red)(a.map(v => SPK[Math.min(7, Math.floor((v - mn) / r * 7.999))]).join(''));
}
const flashC = (s, d) => NC ? s : (d > 0 ? '\x1b[30;42m' : '\x1b[30;41m') + s + '\x1b[0m';
const TM = { row: 0, ph: 20, toast: null, q: {}, fl: {}, news: [], pfq: {}, pf: null, err: {}, busy: {}, at: {}, lt: {}, tick: 0 };
const TPAN = [['crypto', 'CRYPTO'], ['indices', 'INDICES'], ['stocks', 'EQUITIES'], ['nse', 'NSE · NAIROBI'], ['fx', 'FOREX'], ['pf', 'PORTFOLIO'], ['news', 'NEWS WIRE']];
const SYMN = { '^GSPC': 'S&P 500', '^IXIC': 'NASDAQ', '^DJI': 'DOW' };
const symLabel = s => SYMN[s] || String(s).replace(/\.NR$/, '');
const tmAll = () => [].concat(TM.q.crypto || [], TM.q.indices || [], TM.q.stocks || [], TM.q.nse || [], TM.q.fx || []);

async function yq(s) {                                    // price + change + intraday sparkline in one call
  const j = await (await hget('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) + '?interval=5m&range=1d')).json();
  const r = j.chart.result[0], m = r.meta, cl = ((r.indicators.quote[0] || {}).close || []).filter(x => x != null), prev = m.chartPreviousClose || m.previousClose;
  return { sym: s, price: m.regularMarketPrice, chg: prev ? (m.regularMarketPrice - prev) / prev * 100 : null, spark: cl.slice(-40) };
}
async function bq(s) {
  try {
    const [t, k] = await Promise.all([hget('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=' + s + 'USDT').then(r => r.json()), hget('https://data-api.binance.vision/api/v3/klines?symbol=' + s + 'USDT&interval=15m&limit=40').then(r => r.json())]);
    return { sym: s, price: +t.lastPrice, chg: +t.priceChangePercent, spark: k.map(x => +x[4]) };
  } catch (e) { return (await cryptoQuotes([s]))[0]; }
}
const TSECS = { crypto: [() => cfg.crypto, bq], indices: [() => cfg.indices, yq], stocks: [() => cfg.stocks, yq], nse: [() => cfg.nse, yq] };
function tmMerge(k, list) {
  const prev = TM.q[k] || [];
  TM.q[k] = list.map(x => {
    const o = prev.find(p => p.sym === x.sym);
    if (x.price == null || isNaN(x.price)) return o || x;
    if (o && o.price != null && x.price !== o.price) { TM.fl[x.sym] = { d: x.price > o.price ? 1 : -1, t: Date.now() }; const mv = (x.price - o.price) / o.price * 100; if (Math.abs(mv) >= 0.15) TM.toast = { t: Date.now(), up: mv > 0, s: symLabel(x.sym) + (mv > 0 ? ' ▲ +' : ' ▼ ') + mv.toFixed(2) + '% tick' }; }
    if (x.spark && x.spark.length > 3) x.h = x.spark.slice(); else { const h = o && o.h ? o.h.slice() : []; h.push(x.price); x.h = h.slice(-40); }
    return x;
  });
}
async function tmNews() {
  const { items } = await gatherNews(NEWS_CATS);
  return items.map(x => ({ t: x.title, s: tagSrc(x), ts: x.pubDate, cat: x.cat })).slice(0, 40);
}
const CAT_COL = { global: cyan, kenya: green, africa: amber, crypto: fg(BB), forex: fg([44, 200, 200]), commodities: fg([250, 204, 21]), tech: fg([74, 222, 128]) };
function catBadge(cat) { const f = CAT_COL[cat] || dim; return f('  ▪ ' + (CAT_LABEL[cat] || cat.toUpperCase()) + '  '); }
async function tmLoad(k) {
  if (TM.busy[k]) return; TM.busy[k] = 1;
  try {
    if (k === 'news') { const n = await tmNews(); if (n.length) { TM.news = n; delete TM.err.news; } else if (!TM.news.length) TM.err.news = 'no headlines (feeds unreachable)'; }
    else if (k === 'pf') {
      const pf = readJSON(F.pf, {}), all = tmAll(), m = {};
      await Promise.all(Object.keys(pf).map(async s => { const f = all.find(x => x.sym === s); if (f && f.price != null) m[s] = f.price; else { try { m[s] = (await priceOne(s)).price; } catch (e) {} } }));
      TM.pf = pf; Object.assign(TM.pfq, m);
    } else if (k === 'fx') tmMerge('fx', await forexQuotes());
    else if (k === 'nse') {
      const [syms, get] = TSECS[k]; const live = await Promise.all(syms().map(s => get(s).catch(() => ({ sym: s, price: null, chg: null }))));
      const filled = live.map(x => x.price != null ? x : (NSE_STATIC.find(n => n.sym === x.sym.replace(/\.NR$/, '')) || { sym: x.sym, price: null, chg: null }));
      tmMerge(k, filled);
    }
    else { const [syms, get] = TSECS[k]; tmMerge(k, await Promise.all(syms().map(s => get(s).catch(() => ({ sym: s, price: null, chg: null }))))); }
    TM.at[k] = Date.now();
    if (k !== 'news') delete TM.err[k];
  } catch (e) { TM.err[k] = String(e.message || 'error').slice(0, 40); } finally { TM.busy[k] = 0; }
}

function tmAlerts() {
  const al = readJSON(F.alerts, []); TM.al = al; if (!al.length) return;
  const all = tmAll(); TM.alp = TM.alp || {}; TM.alb = TM.alb || {}; let ch = false;
  al.forEach(a => {
    if (a.hit) return; const q = all.find(x => x.sym === a.sym); let px = q && q.price != null ? q.price : TM.alp[a.sym];
    if (px == null) { if (!TM.alb[a.sym]) { TM.alb[a.sym] = 1; priceOne(a.sym).then(r => { TM.alp[a.sym] = r.price; }).catch(() => {}).then(() => setTimeout(() => { TM.alb[a.sym] = 0; }, 8000)); } return; }
    if (a.op === '>' ? px >= a.px : px <= a.px) {
      a.hit = Date.now(); a.at = px; ch = true;
      TM.toast = { t: Date.now(), up: a.op === '>', dur: 15000, s: '⚑ ALERT ' + symLabel(a.sym) + (a.op === '>' ? ' rose above ' : ' fell below ') + num(a.px, a.px < 10 ? 4 : 2) };
      if (!NC) process.stdout.write('\x07');
    }
  });
  if (ch) writeJSON(F.alerts, al);
}
/* ---- categorized news fetcher (GUI parity: RSS2JSON + allorigins fallback, 5-min cache) ---- */
async function pullFeed(f) {
  const [name, url] = f, c = newsCache[url];
  if (c && Date.now() - c.t < NEWS_TTL) return c.items;
  let items = [];
  try {
    if (url === 'CC') {
      const d = await (await hget('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', { signal: AbortSignal.timeout(7000) })).json();
      items = (d.Data || []).slice(0, 12).map(i => ({ title: i.title, link: i.url, pubDate: i.published_on * 1000, description: (i.body || '').replace(/<[^>]*>/g, '').slice(0, 450) }));
    } else {
      const d = await (await hget('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(7000) })).json();
      if (d.status !== 'ok') throw 0;
      items = (d.items || []).map(i => ({ title: i.title, link: i.link, pubDate: Date.parse((i.pubDate || '').replace(' ', 'T') + 'Z') || Date.now(), description: (i.description || '').replace(/<[^>]*>/g, '').slice(0, 450) }));
    }
  } catch (e) {
    try {
      const x = new DOMParser().parseFromString(await (await hget('https://api.allorigins.win/raw?url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(7000) })).text(), 'text/xml');
      items = [...x.querySelectorAll('item,entry')].slice(0, 12).map(n => {
        const g = q => n.querySelector(q);
        return { title: (g('title') || {}).textContent, link: (g('link') && g('link').getAttribute('href')) || (g('link') || {}).textContent, pubDate: Date.parse((g('pubDate,updated,published') || {}).textContent) || Date.now(), description: strip((g('description,summary') || {}).textContent) };
      });
    } catch (e2) {}
  }
  items = items.filter(i => i.title).map(i => ({ ...i, source: name }));
  newsCache[url] = { t: Date.now(), items };
  return items;
}
async function gatherNews(cats) {
  const seen = new Set(); const items = []; let ok = 0, total = 0;
  for (const c of cats) {
    const feeds = NEWS_FEEDS[c] || []; total += feeds.length;
    const res = await Promise.allSettled(feeds.map(f => pullFeed([f[0], f[1], c])));
    for (const r of res) {
      if (r.status === 'fulfilled' && r.value.length) { ok++; r.value.forEach(i => { i.cat = c; const k = i.title.toLowerCase().slice(0, 60); if (!seen.has(k)) { seen.add(k); items.push(i); } }); }
    }
  }
  items.sort((a, b) => b.pubDate - a.pubDate);
  return { items, ok, total };
}
const BULL = /(surge|soar|rally|jump|record high|beats?|gains?|rises?|upgrade|rate cut|approval|boom)/i, BEAR = /(plunge|crash|slump|falls?|drops?|tumble|downgrade|rate hike|ban|hack|default|recession|probe)/i;
const tagSrc = i => i.source + (BULL.test(i.title) ? ' ▲' : BEAR.test(i.title) ? ' ▼' : '');

/* ---- company search via Wikidata SPARQL (GUI ownership graph parity) ---- */
async function wdSearch(q) {
  try { return (await (await hget('https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=8&origin=*&search=' + encodeURIComponent(q))).json()).search || []; } catch (e) { return []; }
}
async function wdRelations(id) {
  const L = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }';
  const Q = [
    `SELECT ?rel ?item ?itemLabel ?itemDescription ?pct WHERE { { wd:${id} p:P127 ?st. ?st ps:P127 ?item. OPTIONAL { ?st pq:P1107 ?pct }. BIND("owned by" AS ?rel) } UNION { wd:${id} wdt:P749 ?item. BIND("parent" AS ?rel) } ${L} } LIMIT 80`,
    `SELECT ?rel ?item ?itemLabel ?itemDescription WHERE { { wd:${id} wdt:P355 ?item. BIND("subsidiary" AS ?rel) } UNION { ?item wdt:P127 wd:${id}. BIND("owns" AS ?rel) } UNION { wd:${id} wdt:P1830 ?item. BIND("owns" AS ?rel) } ${L} } LIMIT 100`,
    `SELECT ?rel ?item ?itemLabel ?itemDescription WHERE { { wd:${id} wdt:P169 ?item. BIND("CEO" AS ?rel) } UNION { wd:${id} wdt:P112 ?item. BIND("founder" AS ?rel) } UNION { wd:${id} wdt:P3320 ?item. BIND("board member" AS ?rel) } ${L} } LIMIT 40`
  ];
  const rs = await Promise.allSettled(Q.map(q => hget('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { signal: AbortSignal.timeout(30000) }).then(r => r.json())));
  return rs.filter(r => r.status === 'fulfilled').flatMap(r => r.value.results.bindings || []);
}
function companyLine(rel, label, desc, pct) {
  const p = pct != null ? ('  ·  ' + (pct <= 1 ? (pct * 100).toFixed(0) : pct) + '%') : '';
  return dim('  ' + rel + '  ') + bold(label) + (desc ? dim('  — ' + desc) : '') + amber(p);
}

function pbox(title, lines, w, h, foc, meta) {
  const col = foc ? (s => fg(BA, s)) : dim, iw = w - 4, t = ' ' + title + ' ', m = meta ? ' ' + meta + ' ' : '';
  const out = [col('╭─') + (foc ? bold(t) : dim(t)) + col('─'.repeat(Math.max(0, w - 3 - vlen(t) - vlen(m)))) + dim(m) + col('╮')];
  for (let i = 0; i < h - 2; i++) out.push(col('│') + ' ' + pad(clip(lines[i] == null ? '' : lines[i], iw), iw) + ' ' + col('│'));
  out.push(col('╰' + '─'.repeat(Math.max(0, w - 2)) + '╯'));
  return out;
}
/* zoomed detail: big area chart + stats for the selected symbol */
function tmChart(rows, list, iw) {
  const x = list[Math.min(TM.row, list.length - 1)];
  if (!x || !x.h || x.h.length < 3) return;
  const ch = Math.max(0, Math.min(10, TM.ph - 2 - rows.length - 5)); if (ch < 3) return;
  const cw = Math.max(12, Math.min(iw - 14, 90)), h = x.h, up = x.chg != null ? x.chg >= 0 : h[h.length - 1] >= h[0], col = up ? green : red;
  const d = Array.from({ length: cw }, (_, i) => { const p = i / (cw - 1) * (h.length - 1), a = Math.floor(p), b = Math.min(h.length - 1, a + 1); return h[a] + (h[b] - h[a]) * (p - a); });
  const mn = Math.min(...h), mx = Math.max(...h), r = (mx - mn) || 1, dg = mx < 10 ? 4 : 2, last = h[h.length - 1];
  rows.push('', fg(BB, '◆ ') + bold(symLabel(x.sym)) + dim('  intraday  ') + bold(num(last, dg)) + '  ' + pct(x.chg));
  for (let rr = ch - 1; rr >= 0; rr--) {
    let line = ''; d.forEach(v => { const lv = Math.round((v - mn) / r * ch * 8) - rr * 8; line += lv <= 0 ? ' ' : SPK[Math.min(7, lv - 1)]; });
    rows.push(dim(rpad(rr === ch - 1 ? num(mx, dg) : rr === 0 ? num(mn, dg) : '', 10)) + dim(' ┤') + col(line));
  }
  rows.push(dim(' '.repeat(11) + '└' + '─'.repeat(cw)));
  rows.push(dim('high ') + num(mx, dg) + dim('   low ') + num(mn, dg) + dim('   range ') + num((mx - mn) / mn * 100, 2) + '%' + dim('   now ') + meter(x.chg));
}
function tmQuoteRows(k, iw, zoom) {
  const list = TM.q[k];
  if (!list) return [TM.err[k] ? red('✖ ' + TM.err[k]) : dim('connecting ') + shimmer(TM.tick)];
  const sw = Math.min(zoom ? 44 : 20, iw - 33 - (zoom ? 2 : 0)), rows = [dim((zoom ? '  ' : '') + pad('SYMBOL', 8) + ' ' + rpad('LAST', 11) + ' ' + rpad('CHG 24H', 10) + (sw >= 5 ? ' TREND' : ''))];
  list.forEach(x => {
    const f = TM.fl[x.sym], hot = f && Date.now() - f.t < 900, p = x.price == null ? '—' : num(x.price, x.price < 10 ? 4 : 2);
    const up = x.chg != null ? x.chg >= 0 : (x.h && x.h.length > 1 ? x.h[x.h.length - 1] >= x.h[0] : true);
    rows.push((zoom ? (list.indexOf(x) === TM.row ? fg(BB, '▸ ') : '  ') : '') + pad(bold(symLabel(x.sym)), 8) + ' ' + (hot ? flashC(rpad(p, 11), f.d) : rpad(p, 11)) + ' ' + rpad(pct(x.chg), 10) + (sw >= 5 ? ' ' + spark(x.h, sw, up) : ''));
  });
  if (TM.err[k]) rows.push(red('✖ ' + TM.err[k]));
  if (zoom) tmChart(rows, list, iw);
  return rows;
}
function tmPfRows(iw) {
  const pf = TM.pf || {}, syms = Object.keys(pf);
  if (!syms.length) return [dim(TM.at.pf ? 'no positions yet' : 'loading '), dim('shell: ') + bold('pf add BTC 0.5 60000')];
  const wide = iw >= 46, rows = [dim(pad('SYMBOL', 8) + ' ' + rpad('LAST', 11) + (wide ? ' ' + rpad('VALUE', 12) : '') + ' ' + rpad('P/L', 10))];
  let tv = 0, tc = 0;
  syms.forEach(s => {
    const p = pf[s], px = TM.pfq[s], v = (px || 0) * p.qty, cst = p.cost * p.qty; tv += v; tc += cst;
    rows.push(pad(bold(s), 8) + ' ' + rpad(px == null ? '—' : num(px, px < 10 ? 4 : 2), 11) + (wide ? ' ' + rpad(num(v), 12) : '') + ' ' + rpad(px == null ? dim('-') : pct(cst ? (v - cst) / cst * 100 : null), 10));
  });
  rows.push(dim('─'.repeat(Math.min(iw, 44))));
  rows.push(pad(bold('TOTAL'), 8) + ' ' + rpad(' ', 11) + (wide ? ' ' + rpad(bold(num(tv)), 12) : '') + ' ' + rpad(pct(tc ? (tv - tc) / tc * 100 : null), 10));
  return rows;
}
function tmNewsRows(n) {
  if (!TM.news.length) return [TM.err.news ? red('✖ ' + TM.err.news) : dim('tuning the wire ') + shimmer(TM.tick)];
  const rows = []; let last = null;
  TM.news.slice(0, n).forEach(x => {
    if (x.cat !== last) { last = x.cat; rows.push(dim(catBadge(x.cat) + ' ─ '.repeat(Math.max(0, 2))) ); }
    rows.push(dim(x.ts ? new Date(x.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '--:--') + ' ' + fg(BB, '◆') + ' ' + bold(x.t) + dim('  · ' + x.s));
  });
  return rows;
}
function tmPanel(i, w, h, foc, zoom) {
  const k = TPAN[i][0], iw = w - 4; TM.ph = h;
  const rows = k === 'news' ? tmNewsRows(h - 2) : k === 'pf' ? tmPfRows(iw) : tmQuoteRows(k, iw, zoom);
  const meta = (TM.busy[k] ? FR[TM.tick % FR.length] + ' ' : '') + (TM.at[k] ? new Date(TM.at[k]).toLocaleTimeString('en-GB') : '');
  return pbox((i + 1) + ' ' + TPAN[i][1], rows, w, h, foc, meta);
}
const tmNat = j => {
  const k = TPAN[j][0];
  if (k === 'pf') { const n = Object.keys(TM.pf || {}).length; return n ? n + 5 : 5; }
  return (TM.q[k] ? TM.q[k].length : k === 'fx' ? 6 : (cfg[k] || []).length || 3) + 3 + (TM.err[k] ? 1 : 0);
};
function marquee(segs, w, off) {
  const total = segs.reduce((n, s) => n + s.t.length, 0);
  if (!total) return dim(' waiting for market data ') + shimmer(TM.tick);
  let out = '', need = w, pos = off % total;
  while (need > 0) {
    let acc = 0;
    for (const s of segs) {
      const e = acc + s.t.length;
      if (pos < e && need > 0) { const take = s.t.slice(pos - acc, pos - acc + need); out += s.f(take); need -= take.length; pos += take.length; }
      acc = e;
    }
    pos = 0;
  }
  return out;
}
function mktOpen(tz, oh, om, ch, cm) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
    const m = (+p.hour % 24) * 60 + +p.minute;
    return { t: (p.hour === '24' ? '00' : p.hour) + ':' + p.minute, open: !/^(Sat|Sun)$/.test(p.weekday) && m >= oh * 60 + om && m < ch * 60 + cm };
  } catch (e) { return { t: '--:--', open: false }; }
}
function tmHead(W) {
  const s = sess(), u = (s && s.user) || {}, d = new Date(), down = Object.keys(TM.err).filter(k => k !== 'news').length >= 5;
  const live = down ? red('● OFFLINE') : (Math.floor(Date.now() / 600) % 2 ? green('●') : dim('●')) + ' ' + green('LIVE');
  const left = ' ' + grad('▌ASAX FINANCE') + bold(' TERMINAL') + dim('  v' + VERSION) + (UPD ? '  ' + amber('⬆ v' + UPD) : '');
  const right = live + dim('  │  ') + (s ? bold(u.name || u.code || 'user') + dim(u.role ? ' · ' + u.role : '') : dim('guest')) + dim('  │  ') + bold(d.toLocaleTimeString('en-GB')) + dim(' ' + d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ');
  const l1 = left + ' '.repeat(Math.max(1, W - vlen(left) - vlen(right))) + right;
  const segs = [];
  tmAll().filter(x => x.price != null).forEach(x => {
    const f = x.chg == null ? dim : x.chg >= 0 ? green : red;
    segs.push({ t: ' ' + symLabel(x.sym) + ' ', f: bold }, { t: num(x.price, x.price < 10 ? 4 : 2), f: s => s }, { t: x.chg == null ? '' : (x.chg >= 0 ? ' ▲' : ' ▼') + Math.abs(x.chg).toFixed(2) + '%', f }, { t: '   ◆  ', f: dim });
  });
  const l2 = marquee(segs, W, Math.floor(Date.now() / 120));
  const all = tmAll().filter(x => x.chg != null), up = all.filter(x => x.chg >= 0).length, dn = all.length - up, bw = 16, gu = all.length ? Math.round(up / all.length * bw) : 0;
  const br = ' ' + dim('BREADTH ') + (all.length ? green('█'.repeat(gu)) + red('█'.repeat(bw - gu)) : dim('░'.repeat(bw))) + ' ' + green(up + '▲') + ' ' + red(dn + '▼');
  const ms = [['NBO', 'Africa/Nairobi', 9, 0, 15, 0], ['LON', 'Europe/London', 8, 0, 16, 30], ['NYC', 'America/New_York', 9, 30, 16, 0], ['TYO', 'Asia/Tokyo', 9, 0, 15, 0]].map(m => { const o = mktOpen(m[1], m[2], m[3], m[4], m[5]); return bold(m[0]) + ' ' + dim(o.t) + ' ' + (o.open ? green('●') : dim('○')); }).join(dim('  '));
  const l3 = W >= 96 ? br + ' '.repeat(Math.max(1, W - vlen(br) - vlen(ms) - 1)) + ms : br;
  const mvl = tmAll().filter(x => x.chg != null).sort((a, b) => b.chg - a.chg), fm = (x, f, ar) => f(ar + ' ' + symLabel(x.sym) + ' ' + (x.chg >= 0 ? '+' : '') + x.chg.toFixed(2) + '%');
  const gn = mvl.filter(x => x.chg >= 0).slice(0, 3).map(x => fm(x, green, '▲')).join('  '), ls = mvl.slice().reverse().filter(x => x.chg < 0).slice(0, 3).map(x => fm(x, red, '▼')).join('  ');
  const l4 = ' ' + bold('MOVERS ') + (gn || dim('—')) + dim('   │   ') + (ls || dim('—'));
  return [l1, l2, l3, l4, dim('─'.repeat(W))];
}
function tmFoot(W, st) {
  const key = (k, t) => bold(k) + dim(' ' + t), bad = Object.keys(TM.err).length;
  const l = ' ' + [key('Tab', 'panel'), key('1-7', 'zoom'), key('Enter', 'zoom'), key('↑↓', 'pick'), key('r', 'refresh'), key('+/-', 'speed ' + st.ref + 's'), key('?', 'help'), key('q', 'quit')].join(dim(' · '));
  const tt = TM.toast && Date.now() - TM.toast.t < (TM.toast.dur || 6000) ? (TM.toast.up ? green : red)(' ⚡ ' + TM.toast.s + ' ') : '', r = tt || (bad ? amber(bad + ' feed issue' + (bad > 1 ? 's' : '') + ' ') : dim('all feeds ok' + (TM.al && TM.al.filter(x => !x.hit).length ? ' · ⚑ ' + TM.al.filter(x => !x.hit).length : '') + ' '));
  return l + ' '.repeat(Math.max(1, W - vlen(l) - vlen(r))) + r;
}
function tmHelp() {
  return '\n' + box([bold('Tab / ← →') + dim('   move between panels'), bold('1-7') + dim('         zoom a panel (1 crypto … 6 portfolio, 7 news)'), bold('Enter / z') + dim('   zoom or un-zoom the selected panel'), bold('Esc') + dim('         back (un-zoom, close help, then quit)'), bold('↑ ↓') + dim('         pick a symbol when zoomed (shows its big chart)'), bold('r') + dim('           refresh every feed now'), bold('+ / -') + dim('       faster / slower refresh'), bold('q') + dim('           quit to your shell'), '', dim('Edit symbols in ~/.asax/config.json · positions: pf add <SYM> <qty> <cost>')], { title: 'ASAX TERMINAL · KEYS' });
}
function tmFrame(st) {
  const W = Math.max(40, process.stdout.columns || 100), H = Math.max(10, process.stdout.rows || 30);
  const head = tmHead(W), foot = [tmFoot(W, st)], avail = H - head.length - foot.length;
  let body;
  if (st.zoom == null) st._lz = null;
  if (st.help) body = tmHelp().split('\n');
  else if (st.zoom != null) { if (st._lz !== st.zoom) { st._lz = st.zoom; st.zt = Date.now(); TM.row = 0; } body = tmPanel(st.zoom, W, avail, true, true); const pr = Math.ceil(avail * Math.min(1, (Date.now() - st.zt) / 280)); body = body.map((l, i) => i < pr ? l : ''); }
  else {
    const cols = W >= 150 ? 3 : W >= 100 ? 2 : 1, ks = [0, 1, 2, 3, 4, 5]; body = [];
    for (let i = 0; i < ks.length; i += cols) {
      const grp = ks.slice(i, i + cols), nat = Math.max(...grp.map(tmNat)), bw = Math.floor((W - (grp.length - 1)) / grp.length);
      const ps = grp.map((j, n) => tmPanel(j, n === grp.length - 1 ? W - (bw + 1) * (grp.length - 1) : bw, nat, st.sel === j, false));
      for (let r = 0; r < nat; r++) body.push(ps.map(p => p[r]).join(' '));
    }
    const rem = avail - body.length;
    body = rem >= 5 ? body.concat(tmPanel(6, W, rem, st.sel === 6, false)) : body.slice(0, avail);
  }
  while (body.length < avail) body.push('');
  return head.concat(body.slice(0, avail), foot).map(l => clip(l, W));
}
C.terminal = C.term = C.tm = C.dash = C.dashboard = async () => {
  if (!TTY) throw new Error('terminal needs an interactive terminal');
  await boot();
  const inp = process.stdin, out = process.stdout, st = { sel: 0, zoom: null, help: false, ref: Math.max(3, +cfg.refreshSec || 5) };
  const saved = inp.listeners('keypress'); saved.forEach(l => inp.removeListener('keypress', l));
  readline.emitKeypressEvents(inp);
  const wasRaw = inp.isRaw, wasFlow = inp.readableFlowing;
  inp.setRawMode(true); inp.resume(); out.write('\x1b[?1049h\x1b[?25l\x1b[2J');
  const keys = TPAN.map(p => p[0]);
  return new Promise(resolve => {
    const draw = () => { TM.tick++; try { out.write('\x1b[H' + tmFrame(st).map(l => l + '\x1b[K').join('\n') + '\x1b[J'); } catch (e) {} };
    const sched = () => keys.forEach(k => { if (Date.now() - (TM.lt[k] || 0) >= (k === 'news' ? 120000 : st.ref * 1000)) { TM.lt[k] = Date.now(); tmLoad(k); } });
    TM.lt.pf = Date.now() - st.ref * 1000 + 4000;              // portfolio waits for the first quotes
    const ivD = setInterval(() => { try { draw(); } catch (e) {} }, 120), ivR = setInterval(() => { try { sched(); tmAlerts(); } catch (e) {} }, 1000);
    const fin = () => {
      clearInterval(ivD); clearInterval(ivR); inp.removeListener('keypress', onKey); out.removeListener('resize', draw);
      saved.forEach(l => inp.on('keypress', l)); inp.setRawMode(!!wasRaw); if (wasFlow !== true) inp.pause();
      out.write('\x1b[?25h\x1b[?1049l'); resolve();
    };
    const onKey = (s, k) => {
      k = k || {};
      if ((k.ctrl && (k.name === 'c' || k.name === 'd')) || s === 'q') return fin();
      if (k.name === 'escape') { if (st.help) st.help = false; else if (st.zoom != null) st.zoom = null; else return fin(); }
      else if (s === '?') st.help = !st.help;
      else if (k.name === 'up' || k.name === 'down') { const q = st.zoom != null && TM.q[TPAN[st.zoom][0]]; if (q) TM.row = (TM.row + (k.name === 'down' ? 1 : q.length - 1)) % q.length; else if (st.zoom == null) st.sel = (st.sel + (k.name === 'down' ? 1 : 6)) % 7; }
      else if (k.name === 'tab' && k.shift || k.name === 'left') st.sel = (st.sel + 6) % 7;
      else if (k.name === 'tab' || k.name === 'right') st.sel = (st.sel + 1) % 7;
      else if (k.name === 'return' || k.name === 'enter' || s === 'z') st.zoom = st.zoom == null ? st.sel : null;
      else if (s >= '1' && s <= '7' && s.length === 1) { st.sel = +s - 1; st.zoom = st.sel; st.help = false; }
      else if (s === 'r') { keys.forEach(x => { TM.lt[x] = 0; }); sched(); }
      else if (s === '+' || s === '=') st.ref = Math.max(2, st.ref - 1);
      else if (s === '-' || s === '_') st.ref = Math.min(60, st.ref + 1);
      else return;
      draw();
    };
    inp.on('keypress', onKey); out.on('resize', draw);
    sched(); draw();
  });
};

/* --- cloud --- */
const ROLE_D = { CEO: 'full control · final approvals · company fund', Admin: 'system administration · security · engine', Manager: 'team oversight · can view everyone\'s pay', HR: 'salaries · first stage of payroll approval', Finance: 'prepare & release payroll · expenses', Accountant: 'prepare & release payroll · expense checks' };
C.login = async () => {
  console.log('\n  ' + grad('▌ SIGN IN') + dim('  ASAX CLOUD'));
  const method = await choose('Sign in with?', [
    { label: 'Normal', value: 'normal', desc: 'staff code + role + PIN' },
    { label: 'ASAX Account', value: 'account', desc: 'open accounts.asax.co.ke in your browser' }
  ]);
  if (!method) throw new Error('cancelled');
  if (method === 'account') return C.account();
  const code = await ask(cyan('  staff code') + dim(' › '));
  if (!code) throw new Error('cancelled');
  const lk = await api('lookup', { code });
  const nm = (lk.user && lk.user.name) || lk.name; if (nm) console.log('  ' + dim('welcome, ') + bold(nm));
  let roles = lk.roles || (lk.user && lk.user.roles) || []; roles = (Array.isArray(roles) ? roles : String(roles).split(/[,;]+/)).map(x => x.trim()).filter(Boolean);
  let role;
  if (roles.length > 1 && TTY) { role = await choose('Sign in as which role?', roles.map(x => ({ label: x, value: x, desc: ROLE_D[x] || '', pv: [bold(x), ROLE_D[x] || '', dim('you choose a role each time you sign in')] }))); if (!role) throw new Error('cancelled'); }
  else if (roles.length === 1) { role = roles[0]; console.log('  ' + dim('role ') + bold(role)); }
  if (!role) role = await ask(cyan('  role') + dim(' › '));
  const pin = await ask(cyan('  PIN') + dim(' › '), true);
  const r = await api('login', { code, role, pin, via: 'pin' });
  writeJSON(F.session, { token: r.token, user: r.user }, 0o600);
  console.log(green('  ✔ signed in as ') + bold((r.user && (r.user.name || r.user.code)) || code));
  if (r.sec && r.sec.lock) await unlockFlow(r.sec.lock);
  welcome();
  console.log(dim('  session valid ~30 days · sensitive actions (money, PIN) stay blocked on a newly approved device for the cooling period'));
};
/* Direct verify against ASAX ACCOUNT backend (bypasses Finance proxy) — used as diagnostic when asaxLogin times out */
const ASAX_AUTH_URL = 'https://script.google.com/macros/s/AKfycbxKfWwKwG6k2__9QtPFuXkehQp76dZqiuqJJRo402K6KnWjmAqmZfxErJOK8yHUW2G_aA/exec';
const ASAX_SECRET = '28cd9ddb3efa422685fdb6ec431f75f7fb43dd5ce83443d5b1cfd974ae4db9d1';
async function verifyAsaxTicketDirect(ticket) {
  const res = await fetch(ASAX_AUTH_URL, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ action: 'verifyTicket', service: 'finance', secret: ASAX_SECRET, ticket: String(ticket || '') })
  });
  const text = await res.text();
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('ASAX ACCOUNT returned an unexpected reply'); }
  if (!j || !j.ok) throw new Error(j && j.error ? j.error : 'ASAX ACCOUNT sign-in failed.');
  return j.data;
}

/* Wrap asaxLogin with ASAX_UNLINKED handling + direct verify fallback */
async function doAsaxLogin(ticket) {
  try {
    const r = await api('asaxLogin', { ticket });
    return r;
  } catch (e) {
    if (e.code === 'ASAX_UNLINKED') {
      const m = String(e.message || '').match(/ASAX_UNLINKED::([A-Za-z0-9]+)::(.*)/);
      console.log(red('  ✖ ') + (m ? m[2] : e.message));
      console.log(dim('  Your ASAX ACCOUNT email is not yet linked to an ASAX FINANCE staff account.'));
      console.log(dim('  Run ') + bold('login') + dim(' (staff code + role + PIN) first to link, then try ASAX Account again.'));
      throw e;
    }
    // Timeout or other error: try direct ASAX ACCOUNT verify as diagnostic
    try {
      const v = await verifyAsaxTicketDirect(ticket);
      console.log(green('  ✔ ASAX ACCOUNT verified directly as ') + bold(v.email));
      console.log(red('  ✖ But Finance session creation failed (timeout or link issue).'));
      console.log(dim('  Your ticket is valid — try ' + bold('asax account') + dim(' again, or run ') + bold('login') + dim(' to link first.')));
    } catch (e2) {
      console.log(red('  ✖ ') + String(e.message || e));
      console.log(dim('  Ticket may have expired (2 min TTL). Try ' + bold('asax account') + dim(' again.')));
    }
    throw e;
  }
}

C.logout = async () => { try { if (sess()) await api('logout', {}); } catch (e) {} fs.rmSync(F.session, { force: true }); console.log('signed out'); };
C.whoami = async () => { const s = sess(); console.log(s ? bold((s.user && (s.user.name || s.user.code)) || 'signed in') + dim('  ' + JSON.stringify(s.user || {})) : dim('not signed in')); };
C.account = async () => {                                      // ASAX Account portal sign-in via local callback server
  console.log('\n  ' + grad('▌ SIGN IN') + dim('  ASAX ACCOUNT'));
  console.log(dim('  One-time setup: add ' + cyan(ASAX_CALLBACK) + ' to Allowed redirect URLs in accounts.asax.co.ke developer section.'));
  let server = null, result = null, err = null, gotTicket = null;
  await new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
      try {
        const u = new URL(req.url || '', 'http://localhost:1');
        if (u.pathname === '/asax-account/callback') {
          const q = u.searchParams.get('asax_ticket') || u.searchParams.get('ticket');
          const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>ASAX Account · Connected</title></head>' +
            '<body style="font-family:sans-serif;text-align:center;padding-top:40px;background:#0f121a;color:#f4f6fb">' +
            '<h2 id="status" style="color:#ffd98a">⏳ Loading…</h2>' +
            '<p id="ticket" style="font-family:monospace;font-size:12px;color:#9be6b4;word-break:break-all;margin-top:16px"></p>' +
            '<script>' +
            '(function(){' +
            'var hash=window.location.hash||"";' +
            'var m=hash.match(/asax_ticket=([a-f0-9]+)/i)||hash.match(/ticket=([a-f0-9]+)/i);' +
            'var qp=new URLSearchParams(window.location.search);' +
            'if(!m){m=qp.get("asax_ticket")||qp.get("ticket");m=m?["",m]:null;}' +
            'var el=document.getElementById("ticket");' +
            'if(m&&m[1]){' +
            '  el.textContent=m[1];' +
            '  fetch("/asax-account/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ticket:m[1]})})' +
            '    .then(function(r){return r.json();}).then(function(j){' +
            '      var s=document.getElementById("status");' +
            '      if(j.ok){s.textContent="✔ Connected";s.style.color="#6fe39a";el.style.color="#6fe39a";' +
            '        setTimeout(function(){window.close();},1500);}' +
            '      else{s.textContent="✖ "+(j.error||"failed");s.style.color="#ff7d7d";}' +
            '    }).catch(function(){' +
            '      var s=document.getElementById("status");s.textContent="✖ Verify failed";s.style.color="#ff7d7d";' +
            '    });' +
            '}else{' +
            '  document.getElementById("status").textContent="✖ No ticket in URL";' +
            '  document.getElementById("status").style.color="#ff7d7d";' +
            '}' +
            '})();' +
            '</script></body></html>';
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
          if (q) { gotTicket = q; }
          return;
        }
        if (u.pathname === '/asax-account/verify' && req.method === 'POST') {
          let body = '';
          req.on('data', c => body += c);
          req.on('end', async () => {
            try {
              const p = JSON.parse(body || '{}');
              console.log(dim('  [callback] ticket received, verifying via asaxLogin…'));
              const r = await doAsaxLogin(p.ticket);
              writeJSON(F.session, { token: r.token, user: r.user }, 0o600);
              result = r;
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: true }));
            } catch (e) {
              err = e;
              console.log(amber('  [callback] verify failed: ') + String(e.message || e));
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ ok: false, error: String(e.message || e) }));
            }
          });
          return;
        }
        res.writeHead(404);
        res.end('not found');
      } catch (e) { res.writeHead(500); res.end('server error'); }
    });
    server.on('error', reject);
    server.listen(ASAX_CALLBACK_PORT, '127.0.0.1', () => {
      const url = 'https://accounts.asax.co.ke/?service=finance&return=' + encodeURIComponent(ASAX_CALLBACK);
      console.log('  Opening ASAX Account in your default browser…');
      if (!openBrowser(url)) console.log(amber('  ! could not open browser — go here manually:') + '\n    ' + cyan(url));
      console.log(dim('  Sign in at accounts.asax.co.ke, then you will be redirected back here.'));
    });
    const timer = setTimeout(() => { try { server.close(); } catch (e) {} reject(new Error('timeout — no callback received within 3 minutes')); }, 180000);
    const iv = setInterval(() => { if (result || err || gotTicket) { clearInterval(iv); clearTimeout(timer); try { server.close(); } catch (e) {} if (err) reject(err); else resolve(result || { ticket: gotTicket }); } }, 300);
  });
  if (result) {
    console.log(green('  ✔ signed in via ASAX Account as ') + bold((result.user && (result.user.name || result.user.code)) || 'you'));
    welcome();
  } else if (gotTicket) {
    console.log(dim('  Verifying ticket from callback…'));
    try {
      const r = await doAsaxLogin(gotTicket);
      writeJSON(F.session, { token: r.token, user: r.user }, 0o600);
      console.log(green('  ✔ signed in via ASAX Account as ') + bold((r.user && (r.user.name || r.user.code)) || 'you'));
      welcome();
    } catch (e) {
      console.log(amber('  ! verify failed: ') + String(e.message || e));
      console.log(dim('  Fall back to normal sign-in: run ') + bold('login') + dim(' (staff code + role + PIN)'));
    }
  } else {
    console.log(amber('  ! sign-in did not complete via browser.'));
    const pasted = await ask('  Paste the asax_ticket from the address bar (or blank to cancel): ');
    if (pasted) {
      const clean = String(pasted).replace(/^asax_ticket=/, '').replace(/#.*$/, '').trim();
      if (clean) {
        const r = await doAsaxLogin(clean);
        writeJSON(F.session, { token: r.token, user: r.user }, 0o600);
        console.log(green('  ✔ signed in via ASAX Account as ') + bold((r.user && (r.user.name || r.user.code)) || 'you'));
        welcome();
      }
    }
  }
};
C.journal = async a => {
  needLogin(); const r = await api('tradeList', {}); const t = r.trades || [];
  const sub = (a[0] || '').toLowerCase();
  if (sub === 'stats') {
    const cl = t.filter(x => x.Status === 'closed'), w = cl.filter(x => +x.PnL > 0), tot = cl.reduce((s, x) => s + (+x.PnL || 0), 0);
    console.log(`closed ${bold(cl.length)}   open ${bold(t.length - cl.length)}   wins ${green(w.length)}   win-rate ${bold(cl.length ? (w.length / cl.length * 100).toFixed(1) + '%' : '-')}   net P/L ${(tot >= 0 ? green : red)(num(tot))}`); return;
  }
  if (sub === 'long' || sub === 'short') {                       // journal long BTC 0.1 83000 [sl] [tp] [lev]
    const [, sym, qty, entry, sl, tp, lev] = a; if (!sym || !+qty || !+entry) throw new Error('usage: journal long|short <SYM> <qty> <entry> [sl] [tp] [lev]');
    const id = 'T' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    await api('tradeSave', { trade: { id, sym: sym.toUpperCase(), side: sub, qty: +qty, lev: +lev || 1, entry: +entry, sl: sl && +sl || '', tp: tp && +tp || '', status: 'open', t: Date.now() } });
    console.log(green('opened ') + id); return;
  }
  if (sub === 'close') {                                          // journal close <id> <exit>
    if (!a[1] && process.stdin.isTTY) { const op = t.filter(z => z.Status !== 'closed'); if (!op.length) throw new Error('No open trades'); const id = await choose('Close which trade?', op.map(z => ({ label: z.Id, value: z.Id, desc: z.Symbol + ' ' + z.Side + ' ' + z.Qty + ' @ ' + z.Entry, peek: async () => { const L = await glance(z.Symbol); try { const q = await priceOne(z.Symbol), pnl = (z.Side === 'long' ? q.price - +z.Entry : +z.Entry - q.price) * +z.Qty; L.push(dim('unrealised P/L  ') + (pnl >= 0 ? green : red)(num(pnl)) + dim('  (' + z.Side + ' ' + z.Qty + ' @ ' + z.Entry + ')')); } catch (e) {} return L; } }))); if (!id) throw new Error('cancelled'); a[1] = id; }
    if (a[1] && !a[2] && process.stdin.isTTY) a[2] = await ask(cyan('exit price') + dim(' › '));
    const x = t.find(z => z.Id === a[1]); if (!x || !+a[2]) throw new Error('usage: journal close <id> <exit>  (ids are shown by: journal)');
    const px = +a[2], pnl = (x.Side === 'long' ? px - +x.Entry : +x.Entry - px) * +x.Qty;
    await api('tradeSave', { trade: { id: x.Id, sym: x.Symbol, side: x.Side, qty: +x.Qty, lev: x.Lev, entry: +x.Entry, exit: px, sl: x.SL, tp: x.TP, status: 'closed', pnl, t: +x.OpenedAt, ct: Date.now() } });
    console.log('closed ' + x.Id + '  P/L ' + (pnl >= 0 ? green : red)(num(pnl))); return;
  }
  table(['ID', 'OPENED', 'SYMBOL', 'SIDE', 'QTY', 'ENTRY', 'EXIT', 'P/L', 'STATUS'], t.slice(-30).map(x => [
    dim(x.Id), dim(x.OpenedAt ? new Date(+x.OpenedAt).toISOString().slice(0, 16).replace('T', ' ') : '-'), bold(x.Symbol), x.Side, rpad(num(x.Qty, 4), 10), rpad(num(x.Entry), 10), rpad(num(x.Exit), 10), (+x.PnL >= 0 ? green : red)(num(x.PnL)), x.Status]));
};
const show = (o, ind = '') => {
  Object.keys(o).filter(k => k !== 'ok').forEach(k => {
    const v = o[k];
    if (v && typeof v === 'object') { console.log(ind + bold(k)); if (Array.isArray(v) && v.length && typeof v[0] === 'object') v.slice(0, 15).forEach(x => console.log(ind + '  ' + dim('· ') + Object.keys(x).map(y => y + '=' + (typeof x[y] === 'object' ? JSON.stringify(x[y]) : x[y])).join('  '))); else if (Array.isArray(v)) console.log(ind + '  ' + v.join(', ')); else show(v, ind + '  '); }
    else console.log(ind + pad(dim(k), 18) + (typeof v === 'number' ? num(v) : v));
  });
};
C.wallet = C.finance = async () => { needLogin(); show(await api('finOverview')); };
C.payslips = async () => {
  needLogin(); const r = await api('payMine');
  if (!(r.slips || []).length) return console.log(dim('No approved payslips yet'));
  table(['PERIOD', 'STATUS', 'BASIC', 'GROSS', 'PAYE', 'NSSF', 'SHIF', 'NET'], r.slips.map(s => { const l = s.line; return [bold(s.period), s.status, rpad(num(l.b), 10), rpad(num(l.g), 10), rpad(num(l.paye), 9), rpad(num(l.nssf), 8), rpad(num(l.shif), 8), green(rpad(num(l.net), 10))]; }));
};
C.kian = async () => {
  needLogin(); const r = await api('econMine');
  console.log(bold('KIAN BALANCE ') + green('KES ' + num(r.bal)) + dim('   check-in streak ' + (r.streak ? r.streak.n : 0) + (r.streak && r.streak.done ? ' (done today)' : ' (not yet today)')));
  if (r.last) console.log(dim('last day ') + r.last.day + '  return ' + pct(+r.last.ret));
  if (r.hist && r.hist.length) table(['DAY', 'YIELD'], r.hist.slice(-7).map(h => [h.d, (h.amt >= 0 ? green : red)(rpad(num(h.amt), 10))]));
  if (r.stakes && r.stakes.length) { console.log(); table(['STAKE', 'AMOUNT', 'DAYS', 'ACCRUED', 'STATUS'], r.stakes.map(x => [dim(x.id), rpad(num(x.amt), 10), x.days, rpad(num(x.acc), 8), x.status])); }
};
C.checkin = async () => { needLogin(); const r = await api('econCheckin'); delete r.ok; console.log(green('checked in ') + JSON.stringify(r)); };
C.company = async a => {
  if (a && a[0]) {                                        // company <name|symbol> — Wikidata ownership lookup
    const q = a.join(' ').trim(); const hits = await wdSearch(q); if (!hits.length) return console.log(dim('  No Wikidata match for ') + bold(q));
    const top = hits[0]; const id = top.id; const rows = await wdRelations(id).catch(() => []);
    const byRel = {}; rows.forEach(b => { const rel = b.rel.value; (byRel[rel] = byRel[rel] || []).push({ label: b.itemLabel && b.itemLabel.value, desc: b.itemDescription && b.itemDescription.value, pct: b.pct && b.pct.value }); });
    const parent = (byRel['owned by'] || byRel['parent'] || [])[0];
    const owns = (byRel['owns'] || byRel['subsidiary'] || []);
    const ceo = (byRel['CEO'] || [])[0];
    const founders = byRel['founder'] || [];
    const board = (byRel['board member'] || []);
    console.log('\n  ' + grad('▌ COMPANY') + dim('  ' + bold(top.label) + (top.description ? dim('  — ' + top.description) : '')) + dim('  (Wikidata · ' + id + ')'));
    console.log('  ' + bold('Parent / owned by:') + '  ' + (parent ? companyLine('owned by', parent.label, parent.desc, parent.pct) : dim('  not on file')));
    console.log('  ' + bold('CEO:') + '  ' + (ceo ? companyLine('CEO', ceo.label, ceo.desc) : dim('  not on file')));
    console.log('  ' + bold('Founder' + (founders.length > 1 ? 's' : '') + ':') + (founders.length ? founders.map(f => companyLine('founder', f.label, f.desc)).join('\n' + ' '.repeat(16)) : dim('  not on file')));
    if (board.length) { console.log('  ' + bold('Board members:')); board.forEach(b => console.log(companyLine('board member', b.label, b.desc))); }
    if (owns.length) { console.log('  ' + bold('Owns / subsidiaries:')); owns.slice(0, 8).forEach(o => console.log(companyLine('owns', o.label, o.desc, o.pct))); }
    console.log(dim('  search again: ') + bold('company <name>') + '\n');
    return;
  }
  needLogin(); show(await api('econCompany'));
};
C.cnews = async a => {
  needLogin(); const r = await api('news', {}), n = +a[0] || 15;
  (r.items || []).slice(0, n).forEach(x => console.log(`${dim(new Date(+x.p).toISOString().slice(5, 16).replace('T', ' '))}  ${bold(x.t)} ${dim('· ' + x.s)}`));
  if (!(r.items || []).length) console.log(dim('News is still loading on the server — try again in a minute'));
};
C.unlock = async () => { needLogin(); await unlockFlow({ ask: true }); };
C.api = async a => {
  needLogin(); let picked = false;
  if (!a[0]) { if (!TTY) throw new Error('usage: api <action> [\'{json}\']'); const v = await choose('Run which backend action?', ACT.map(x => ({ label: x.n, value: x.n, desc: '[' + x.m + '] ' + x.d, pv: [bold(x.d), dim('module ') + x.m + dim('    access ') + badge(x.x) + ' ' + (RO.has(x.n) ? green('read-only') : amber('may write')), dim('run  ') + 'api ' + x.n] }))); if (!v) throw new Error('cancelled'); a = [v]; picked = true; }
  if (picked) { const j = await ask(cyan('params JSON') + dim(' (blank for none) › ')); if (j) a.push(j); }
  let p = {}; if (a[1]) { try { p = JSON.parse(a.slice(1).join(' ')); } catch (e) { throw new Error('params must be JSON'); } }
  const r = await api(a[0], p); console.log(JSON.stringify(r, null, 2));
};
C.actions = async a => helpActions((a || []).join(' '));
/* ---------- ASAX PAY & money terminal (v2.2): everything the web app does with money, from the shell ---------- */
const kes = n => 'KES ' + num(n);
const flags = a => { const f = { y: false }; const r = []; (a || []).forEach(x => { if (x === '-y' || x === '--yes') f.y = true; else r.push(x); }); return { f, r }; };
const amt = (v, nm) => { const n = +String(v || '').replace(/,/g, ''); if (!(n > 0)) throw new Error('need a valid ' + (nm || 'amount') + ' (a number above 0)'); return n; };
const rid = p => p + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase();
async function sure(f, msg) {                                     // every money move shows what it will do and asks first (skip with -y)
  console.log('\n' + box([msg], { title: 'CONFIRM', color: amber }));
  if (f.y) return;
  const a = (await ask(amber('  proceed? ') + dim('[y/N] › '))).toLowerCase();
  if (a !== 'y' && a !== 'yes') throw new Error('cancelled — nothing was sent');
}
const askPin = () => ask(cyan('  PIN') + dim(' › '), true);
const ok = m => console.log('  ' + green('✔ ') + m);
const kianBal = async () => { const r = await api('econMine'); return +r.bal || 0; };

C.pay = async a => {
  needLogin(); const sub = (a[0] || '').toLowerCase(), rest = a.slice(1);
  if (!sub || sub === 'balance' || sub === 'bal') {
    const [e, p] = await Promise.all([api('econMine'), api('poolState').catch(() => null)]);
    const L = ['Kian balance   ' + bold(green(kes(e.bal)))];
    if (p) { const s = p.pool || p; L.push('Trading pool   ' + bold(kes(s.cap || s.capital || 0)) + dim('   auto-trade ' + (s.autoOn ? 'ON ' + (s.autoPct || '') + '%' : 'off'))); L.push('Loan owed      ' + bold((+s.loan > 0 ? red : dim)(kes(s.loan || 0)))); }
    L.push(dim('streak ' + (e.streak ? e.streak.n : 0) + (e.streak && e.streak.done ? ' (checked in today)' : ' (check in: checkin)')));
    console.log(box(L, { title: 'ASAX PAY' })); return;
  }
  if (sub === 'topup' || sub === 'deposit') {                     // pay topup <amount> <phone>
    const { f, r } = flags(rest); const m = amt(r[0]); const phone = r[1] || await ask(cyan('  M-Pesa phone') + dim(' › '));
    if (!phone) throw new Error('usage: pay topup <amount> <phone>');
    await sure(f, 'M-Pesa STK push of ' + bold(kes(m)) + ' to ' + bold(phone) + '\nA prompt will appear on that phone — enter the M-Pesa PIN there.');
    const s = await api('stkPush', { phone, amount: m }); ok(s.message || 'STK push sent — check the phone');
    const t0 = Date.now(); let st = { status: 'PENDING' };
    while (st.status === 'PENDING' && Date.now() - t0 < 90000) { await sleep(3000); try { st = await post('stkStatus', { checkoutId: s.checkoutId }); } catch (e) { console.log(red('  ' + e.message)); break; } process.stdout.write(dim('  waiting for payment… ' + Math.round((Date.now() - t0) / 1000) + 's\r')); }
    console.log();
    if (st.status === 'SUCCESS') { ok(green('PAID') + (st.receipt ? '  receipt ' + bold(st.receipt) : '')); if (st.kian) console.log(dim('  balance now ' + kes(st.kian.bal != null ? st.kian.bal : (st.kian.balance)))); }
    else console.log(amber('  ' + st.status + ' ') + (st.desc || '') + dim('   re-check later: pay status ' + s.checkoutId));
    return;
  }
  if (sub === 'status') { const r = await api('stkStatus', { checkoutId: rest[0] }); console.log(bold(r.status) + ' ' + dim(r.desc || '') + (r.receipt ? '  receipt ' + r.receipt : '')); return; }
  if (sub === 'send' || sub === 'transfer') {                      // pay send <staff-code> <amount> [note]
    const { f, r } = flags(rest); const to = (r[0] || '').trim(); if (!to) throw new Error('usage: pay send <staff-code> <amount> [note]'); const m = amt(r[1]);
    await sure(f, 'Send ' + bold(kes(m)) + ' to staff ' + bold(to) + (r[2] ? '\nnote: ' + r.slice(2).join(' ') : ''));
    const pin = await askPin();
    const x = await api('transfer', { ref: rid('TRF'), amount: m, amountKES: m, totalKES: m, currency: 'KES', method: 'staff', to, name: r.slice(2).join(' ') || ('To ' + to), pin });
    ok(x.duplicate ? 'already processed' : 'sent ' + kes(m) + ' to ' + to); return;
  }
  if (sub === 'withdraw') {                                         // pay withdraw <amount>
    const { f, r } = flags(rest); const m = amt(r[0]);
    await sure(f, 'Request withdrawal of ' + bold(kes(m)) + ' from your Kian account'); const pin = await askPin();
    const x = await api('withdrawRequest', { amount: m, currency: 'KES', method: 'bank', pin, ref: rid('WDR') }); delete x.ok; ok('withdrawal requested ' + dim(JSON.stringify(x))); return;
  }
  if (sub === 'mpesa' || sub === 'b2c' || sub === 'cashout') {      // pay mpesa <phone> <amount>
    const { f, r } = flags(rest); if (!r[0]) throw new Error('usage: pay mpesa <phone> <amount>'); const m = amt(r[1]);
    await sure(f, 'M-Pesa payout of ' + bold(kes(m)) + ' to ' + bold(r[0]) + dim('  (a withdrawal fee applies)')); const pin = await askPin();
    const x = await api('b2c_payment', { phone: r[0], amount: m, pin, ref: rid('B2C') }); delete x.ok; ok('payout queued ' + dim(JSON.stringify(x))); return;
  }
  throw new Error('pay: balance | topup <amt> <phone> | send <code> <amt> | withdraw <amt> | mpesa <phone> <amt> | status <id>   (add -y to skip confirmation)');
};

C.stake = async a => {                                              // stake <amount> <7|30|90>
  needLogin(); const { f, r } = flags(a); const m = amt(r[0]); let d = +r[1];
  if (![7, 30, 90].includes(d)) { d = await choose('Lock for how long?', [{ label: '7', value: 7, desc: 'days · 1.5× yield, 60% loss shield' }, { label: '30', value: 30, desc: 'days · 2× yield' }, { label: '90', value: 90, desc: 'days · 3× yield' }]); if (!d) throw new Error('usage: stake <amount> <7|30|90>'); }
  await sure(f, 'Stake ' + bold(kes(m)) + ' for ' + bold(d + ' days')); const pin = await askPin();
  const x = await api('econStake', { amount: m, days: d, pin }); delete x.ok; ok('staked ' + kes(m) + ' / ' + d + 'd'); };
C.unstake = async a => {
  needLogin(); const { f, r } = flags(a); let id = r[0];
  if (!id) { const e = await api('econMine'); const st = (e.stakes || []).filter(x => x.status === 'active'); if (!st.length) throw new Error('no active stakes'); id = await choose('Unstake which?', st.map(x => ({ label: x.id, value: x.id, desc: kes(x.amt) + ' · ' + x.days + 'd · accrued ' + num(x.acc), pv: [bold(kes(x.amt)) + dim('  locked ' + x.days + ' days'), dim('accrued  ') + green(kes(x.acc)), dim('status   ') + x.status] }))); if (!id) throw new Error('cancelled'); }
  await sure(f, 'Unstake ' + bold(id) + dim('  (early exit may cost part of the yield)')); const pin = await askPin();
  const x = await api('econUnstake', { id, pin }); delete x.ok; ok('unstaked ' + dim(JSON.stringify(x))); };

C.loan = async a => {
  needLogin(); const sub = (a[0] || '').toLowerCase(), { f, r } = flags(a.slice(1));
  if (!sub || sub === 'status') { const p = await api('poolState'); const s = p.pool || p; console.log(box(['Owed   ' + bold((+s.loan > 0 ? red : green)(kes(s.loan || 0))), 'Repaid ' + bold(kes(s.repaid || 0)), s.req ? amber('Pending request: ' + kes(s.req.amt) + ' — ' + (s.req.note || 'awaiting admin')) : dim('no pending request')], { title: 'LOAN' })); return; }
  if (sub === 'request' || sub === 'get' || sub === 'borrow') {
    const m = amt(r[0]); await sure(f, 'Request a loan of ' + bold(kes(m)) + dim('  (auto-approved inside your limit, otherwise sent to an admin)'));
    const p = await api('poolLoan', { amount: m }); const s = p.pool || p;
    console.log(s.req && s.req.status === 'pending' ? amber('  ⏳ sent for admin approval: ' + (s.req.note || '')) : green('  ✔ approved — owed ' + kes(s.loan))); return;
  }
  if (sub === 'repay') { const m = amt(r[0]); const from = (r[1] || 'kian').toLowerCase(); await sure(f, 'Repay ' + bold(kes(m)) + ' from your ' + bold(from === 'pool' ? 'trading pool' : 'Kian balance')); await api('poolRepay', { amount: m, from }); ok('repaid'); return; }
  if (sub === 'pending') { const x = await api('poolMaster'); show(x); return; }
  if (sub === 'approve' || sub === 'reject') {                       // admin
    const code = r[0]; if (!code) throw new Error('usage: loan ' + sub + ' <staff-code>   (loan pending shows who is waiting)');
    await sure(f, sub.toUpperCase() + ' loan request of ' + bold(code)); await api('poolLoanDecide', { code, approve: sub === 'approve' }); ok(sub + 'd ' + code); return;
  }
  throw new Error('loan: status | request <amt> | repay <amt> [pool] | pending | approve <code> | reject <code>');
};

C.trade = async a => {                                              // the auto-trading pool
  needLogin(); const sub = (a[0] || '').toLowerCase(), { f, r } = flags(a.slice(1));
  if (!sub || sub === 'status') { const p = await api('poolState'); show(p.pool || p); return; }
  if (sub === 'auto') {                                              // trade auto on [pct 5-80] | off
    const on = /^(on|1|yes|true)$/i.test(r[0] || ''), off = /^(off|0|no|false)$/i.test(r[0] || ''); if (!on && !off) throw new Error('usage: trade auto on [percent 5-80] | trade auto off');
    const pct = +r[1] || 20;
    await sure(f, on ? 'Switch auto-trade ' + bold('ON') + ': the system moves ' + bold(pct + '%') + ' of your Kian balance into trading each round.' : 'Switch auto-trade ' + bold('OFF') + ': positions close and the money returns to your Kian account.');
    const x = await api('poolSetup', on ? { autoOn: true, autoPct: pct } : { autoOn: false }); ok('auto-trade ' + (on ? 'ON ' + pct + '%' : 'OFF')); if (x.settled) show(x.settled); return;
  }
  if (sub === 'alloc' || sub === 'allocate') { const m = amt(r[0]); const lev = +r[1] || undefined; await sure(f, 'Move ' + bold(kes(m)) + ' into the trading pool' + (lev ? ' at x' + lev : '')); await api('poolAlloc', { amount: m, lev }); ok('allocated'); return; }
  if (sub === 'recall') { const m = amt(r[0]); await sure(f, 'Recall ' + bold(kes(m)) + ' from the pool to your Kian account'); await api('poolRecall', { amount: m }); ok('recalled'); return; }
  if (sub === 'tick') { const p = await api('poolTick'); show(p.pool || p); return; }
  if (sub === 'feed') { const x = await api('poolFeed'); (x.feed || x.items || []).slice(-15).forEach(i => console.log(dim(new Date(+i.t || Date.now()).toISOString().slice(5, 16).replace('T', ' ')) + '  ' + (i.m || i.msg || i.text || JSON.stringify(i)))); return; }
  throw new Error('trade: status | auto on [pct] | auto off | alloc <amt> [lev] | recall <amt> | tick | feed');
};

C.approvals = async () => {
  needLogin(); const x = await api('apprList'); const l = x.items || x.list || x.approvals || [];
  if (!l.length) return console.log(dim('  nothing waiting for you'));
  table(['ID', 'FROM', 'STAGE', 'WHAT'], l.map(i => [dim(i.Id || i.id), i.Requester || i.by || i.requester || '-', i.Stage || i.stage || '-', clip(i.Title || i.title || i.kind || i.Kind || JSON.stringify(i.Data || i.data || ''), 50)]));
  console.log(dim('\n  approve <id>   ·   reject <id> <reason>'));
};
C.approve = async a => { needLogin(); const { f, r } = flags(a); if (!r[0]) throw new Error('usage: approve <id> [note]'); await sure(f, 'APPROVE request ' + bold(r[0])); await api('apprAct', { id: r[0], decision: 'approve', note: r.slice(1).join(' ') }); ok('approved ' + r[0]); };
C.reject = async a => { needLogin(); const { f, r } = flags(a); if (!r[0] || !r[1]) throw new Error('usage: reject <id> <reason>'); await sure(f, 'REJECT request ' + bold(r[0])); await api('apprAct', { id: r[0], decision: 'reject', note: r.slice(1).join(' ') }); ok('rejected ' + r[0]); };

C.payroll = async a => {
  needLogin(); const sub = (a[0] || 'runs').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'runs' || sub === 'list') { const x = await api('runList'); const l = x.runs || x.list || []; if (!l.length) return console.log(dim('  no payroll runs')); table(['RUN', 'PERIOD', 'STATUS', 'STAFF', 'NET'], l.map(i => [dim(i.RunId || i.id), bold(i.Period || i.period), i.Status || i.status, i.n || i.count || '-', rpad(num(i.net || i.Net || i.total), 12)])); return; }
  if (sub === 'staff') { show(await api('payStaff')); return; }
  if (sub === 'create') { if (!/^\d{4}-\d{2}$/.test(r[0] || '')) throw new Error('usage: payroll create <YYYY-MM>'); await sure(f, 'Prepare payroll run for ' + bold(r[0])); const x = await api('runCreate', { period: r[0] }); delete x.ok; ok('run prepared ' + dim(JSON.stringify(x))); return; }
  if (sub === 'pay') { if (!r[0]) throw new Error('usage: payroll pay <run-id>'); await sure(f, 'RELEASE payroll run ' + bold(r[0]) + dim('  — the company fund pays all staff Kian accounts'));  await api('runPay', { id: r[0] }); ok('payroll released'); return; }
  if (sub === 'salary') { if (!r[0] || !r[1]) throw new Error('usage: payroll salary <staff-code> <basic> [allowance]'); await sure(f, 'Set salary of ' + bold(r[0]) + ' to basic ' + bold(kes(amt(r[1]))) + (r[2] ? ' + allowance ' + kes(+r[2]) : '')); const x = await api('paySet', { code: r[0], basic: +r[1], allowance: +r[2] || 0 }); delete x.ok; ok('salary saved ' + dim(JSON.stringify(x))); return; }
  throw new Error('payroll: runs | staff | create <YYYY-MM> | pay <run-id> | salary <code> <basic> [allowance]');
};

C.mail = async a => {
  needLogin(); const sub = (a[0] || 'inbox').toLowerCase(), { f, r } = flags(a.slice(1));
  if (['inbox', 'sent', 'archive', 'trash', 'starred'].includes(sub)) { const x = await api('mailList', { folder: sub, limit: 50 }); const l = x.items || x.messages || x.list || []; if (!l.length) return console.log(dim('  ' + sub + ' is empty')); table(['ID', 'WHEN', 'FROM', 'SUBJECT', 'READ'], l.slice(0, 25).map(m => [dim(m.Id || m.id), dim(new Date(+(m.Timestamp || m.ts || 0)).toISOString().slice(5, 16).replace('T', ' ')), clip(m.FromName || m.from || m.From || '', 22), (m.Read === 'false' || m.read === false ? bold : x => x)(clip(m.Subject || m.subject || '', 48)), (m.Read === 'false' || m.read === false) ? amber('●') : dim('○')])); return; }
  if (sub === 'read') { const x = await api('mailGet', { id: a[1] }); const m = x.mail || x.message || x; console.log(bold(m.Subject || m.subject || '') + '\n' + dim('from ' + (m.From || m.from || m.FromName || '') + '\n') + '\n' + (m.Body || m.body || JSON.stringify(m, null, 2))); return; }
  if (sub === 'send') { if (r.length < 3) throw new Error('usage: mail send <to> <subject> <body>'); await sure(f, 'Send mail to ' + bold(r[0]) + '\nsubject: ' + r[1]); const x = await api('mailSend', { to: r[0], subject: r[1], body: r.slice(2).join(' '), id: rid('') }); ok('sent ' + dim('delivered ' + ((x.delivered || []).length))); return; }
  if (sub === 'counts') { const x = await api('mailCounts'); jprint(x); return; }
  if (sub === 'mark') { if (r.length < 2) throw new Error('usage: mail mark <read|star|trash> <id...>'); await sure(f, 'Mark ' + r[0] + ' on ' + r.slice(1).join(', ')); const x = await api('mailMark', { op: r[0], ids: r.slice(1) }); ok('marked'); return; }
  if (sub === 'empty-trash') { await sure(f, 'Empty the trash'); const x = await api('mailEmptyTrash'); ok('trash emptied'); return; }
  if (sub === 'init') { const x = await api('mailInit'); ok('mailbox ready ' + dim(JSON.stringify(x))); return; }
  throw new Error('mail: inbox | sent | read <id> | send <to> "<subject>" "<body>" | counts | mark <read|star|trash> <id...> | empty-trash | init');
};
C.gmail = async a => { needLogin(); const { f, r } = flags(a); if (r.length < 3) throw new Error('usage: gmail <to[,to2]> "<subject>" "<body>"   (CEO/Admin only)'); await sure(f, 'Send external e-mail to ' + bold(r[0]) + '\nsubject: ' + r[1]); const pin = await askPin(); const x = await api('gmailSend', { to: r[0], subject: r[1], body: r.slice(2).join(' '), pin }); delete x.ok; ok('e-mail sent ' + dim(JSON.stringify(x))); };
C.fin = C.wallet; C.q = C.exit; C.money = C.pay;
C.alert = C.alerts = async a => {
  const al = readJSON(F.alerts, []), sub = (a[0] || '').toLowerCase(), dg = p => p < 10 ? 4 : 2;
  if (sub === 'clear') { writeJSON(F.alerts, []); return ok('all alerts removed'); }
  if (sub === 'rm' || sub === 'del') { const i = +a[1]; if (!(i >= 1 && i <= al.length)) throw new Error('usage: alert rm <number>  (numbers are shown by: alert)'); const r = al.splice(i - 1, 1)[0]; writeJSON(F.alerts, al); return ok('removed alert on ' + bold(r.sym)); }
  if (a.length) {
    const m = a.join(' ').match(/^(\S+?)\s*(>|<|above|below)\s*([\d.,]+)$/i); if (!m) throw new Error('usage: alert <SYM> > <price>   or   alert <SYM> < <price>');
    const sym = m[1].toUpperCase(), op = /^(>|above)$/i.test(m[2]) ? '>' : '<', px = amt(m[3], 'price');
    al.push({ id: rid('A'), sym, op, px, hit: 0, made: Date.now() }); writeJSON(F.alerts, al);
    let now = ''; try { const q = await priceOne(sym); if (q && q.price != null) now = dim('   now ') + num(q.price, dg(q.price)); } catch (e) {}
    ok('alert armed: ' + bold(sym) + ' ' + op + ' ' + bold(num(px, dg(px))) + now + dim('   (checked live in: terminal)')); return;
  }
  if (!al.length) return console.log(dim('  no alerts yet — try: ') + bold('alert BTC > 50000'));
  const q = await spin('Checking your alerts', Promise.all(al.map(x => priceOne(x.sym).catch(() => ({ price: null})))), al.length);
  console.log('\n  ' + grad('▌ PRICE ALERTS') + dim('  ' + al.filter(x => !x.hit).length + ' armed'));
  table(['#', 'SYMBOL', 'WHEN', 'NOW', 'TO GO', 'STATUS'], al.map((x, i) => { const p = q[i].price, d = p ? (x.px - p) / p * 100 : null; return [dim(i + 1), bold(x.sym), x.op + ' ' + num(x.px, dg(x.px)), rpad(p == null ? '—' : num(p, dg(p)), 12), x.hit ? dim('—') : d == null ? dim('—') : (Math.abs(d) < 1 ? amber : dim)((d >= 0 ? '+' : '') + d.toFixed(2) + '%'), x.hit ? green('✔ hit ' + new Date(x.hit).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })) : amber('● armed')]; }));
  console.log(dim('\n  alert rm <#> · alert clear · alerts fire (with a bell) while the terminal is open\n'));
};

/* ========================================================================
   MISSING BACKEND COMMANDS — every backend action exposed from the shell
   ======================================================================== */

/* ---------- Mail admin (CEO/Admin/Finance) ---------- */
C.mailadmin = async a => {
  needLogin(); const sub = (a[0] || 'overview').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'overview') { const x = await api('mailAdminOverview'); jprint(x); return; }
  if (sub === 'box') { if (!r[0]) throw new Error('usage: mail admin box <address>'); const x = await api('mailAdminBox', { address: r[0] }); jprint(x); return; }
  if (sub === 'box-del') { if (!r[0]) throw new Error('usage: mail admin box-del <address>'); await sure(f, 'Delete mailbox ' + r[0]); const x = await api('mailAdminBoxDel', { address: r[0] }); ok('deleted'); return; }
  if (sub === 'list') { const x = await api('mailAdminList', { address: r[0] }); jprint(x); return; }
  if (sub === 'list-del') { if (!r[0]) throw new Error('usage: mail admin list-del <address>'); await sure(f, 'Delete mailing list ' + r[0]); const x = await api('mailAdminListDel', { address: r[0] }); ok('deleted'); return; }
  if (sub === 'provision') { const x = await api('mailAdminProvision'); ok('provisioned'); return; }
  if (sub === 'log') { const x = await api('mailAdminLog', { limit: +r[0] || 50 }); jprint(x); return; }
  throw new Error('mail admin: overview | box <addr> | box-del <addr> | list [addr] | list-del <addr> | provision | log [n]');
};

/* ---------- ASAX Sentinel / Devices ---------- */
C.device = async a => {
  needLogin(); const sub = (a[0] || 'status').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'admin') { return C.deviceadmin(a.slice(1)); }
  if (sub === 'status') { const x = await api('secStatus'); jprint(x); const s2 = x.status || x; console.log('  Device: ' + bold(s2.deviceId || x.d || '-') + '  Trusted: ' + (s2.trusted ? green('yes') : red('no')) + '  Locked: ' + (s2.locked ? red('yes') : green('no'))); return; }
  if (sub === 'list') { const x = await api('secDevices'); const d = x.devices || x.list || []; if (!d.length) return console.log(dim('  no devices')); table(['ID', 'NAME', 'PLATFORM', 'SEEN'], d.map(e => [dim(e.id || e.DeviceId || e.ClientId || '-'), clip(e.name || e.DeviceName || '-', 20), clip(e.platform || e.Platform || '-', 14), dim(e.lastSeen || e.LastSeen || '-')])); return; }
  if (sub === 'remove') { if (!r[0]) throw new Error('usage: device remove <id>'); await sure(f, 'Remove device ' + r[0]); const x = await api('secDeviceRemove', { id: r[0] }); ok('removed'); return; }
  if (sub === 'key') { if (!r[0] || !r[1]) throw new Error('usage: device key <old> <new>'); await sure(f, 'Replace your master key'); const x = await api('secSetKey', { key: r[1], old: r[0] }); ok('master key updated'); return; }
  if (sub === 'unlock') { const k = await ask('master key (6 digits): ', true); await api('secUnlock', { key: k }); ok('device approved'); return; }
  if (sub === 'beat') { const x = await api('secBeat'); ok('heartbeat ' + dim(JSON.stringify(x))); return; }
  if (sub === 'register') { const { f2, r2 } = flags(a.slice(1)); await sure(f2, 'Register this device'); const x = await api('secRegister', { pin: r2[0] || '', key: r2[1] || '', devs: r2.slice(2) }); ok('registered ' + dim(JSON.stringify(x))); return; }
  throw new Error('device: status | list | remove <id> | key <old> <new> | unlock | beat | register [pin] [key] [devs...]');
};

/* ---------- Sentinel admin ---------- */
C.deviceadmin = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list') { const x = await api('secAdminList'); jprint(x); return; }
  if (sub === 'lock') { if (!r[0] || !r[1]) throw new Error('usage: device admin lock <code> <minutes>'); await sure(f, 'Lock ' + r[0] + ' for ' + r[1] + ' minutes'); const x = await api('secAdminLock', { code: r[0], minutes: +r[1], reason: r.slice(2).join(' ') }); ok('locked'); return; }
  if (sub === 'unlock') { if (!r[0]) throw new Error('usage: device admin unlock <code>'); const x = await api('secAdminUnlock', { code: r[0] }); ok('unlocked'); return; }
  if (sub === 'reset-key') { if (!r[0]) throw new Error('usage: device admin reset-key <code>'); await sure(f, 'Reset master key for ' + r[0]); const x = await api('secAdminResetKey', { code: r[0] }); ok('key reset'); return; }
  if (sub === 'dev-del') { if (!r[0] || !r[1]) throw new Error('usage: device admin dev-del <code> <id>'); await sure(f, 'Remove device ' + r[1] + ' from ' + r[0]); const x = await api('secAdminDevDel', { code: r[0], id: r[1] }); ok('device removed'); return; }
  if (sub === 'deny') { await sure(f, 'Deny unknown device access'); const x = await api('secDeny'); ok('denied'); return; }
  if (sub === 'temp') { if (!r[0]) throw new Error('usage: device admin temp <pin>'); const x = await api('secTemp', { pin: r[0] }); ok('temp access ' + dim(JSON.stringify(x))); return; }
  throw new Error('device admin: list | lock <code> <minutes> | unlock <code> | reset-key <code> | dev-del <code> <id> | deny | temp <pin>');
};

/* ---------- ASAX Engine / Fleet ---------- */
C.fleet = async a => {
  needLogin(); const sub = (a[0] || 'overview').toLowerCase();
  if (sub === 'overview') { const x = await api('engFleet'); jprint(x); const d = x.devices || x.clients || []; if (!d.length) return console.log(dim('  no fleet devices')); table(['CLIENT', 'STAFF', 'ROLE', 'DEVICE', 'VERSION', 'SEEN'], d.map(e => [dim(e.clientId || e.ClientId || '-'), clip(e.staffCode || e.StaffCode || '-', 14), clip(e.role || e.Role || '-', 12), clip(e.device || e.Device || '-', 18), clip(e.version || e.Version || '-', 10), dim(e.lastSeen || e.LastSeen || '-')])); return; }
  throw new Error('fleet: overview');
};

C.policy = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list') { const x = await api('engPolicyList'); const l = x.policies || x.list || []; if (!l.length) return console.log(dim('  no policies')); table(['SCOPE', 'KEY', 'VALUE', 'LOCKED'], l.map(e => [clip(e.scope || e.Scope || '-', 14), clip(e.key || e.Key || '-', 20), clip(e.value || e.Value || '-', 30), e.locked === 'true' || e.locked === true ? amber('locked') : dim('open')])); return; }
  if (sub === 'set') { if (r.length < 3) throw new Error('usage: policy set <scope> <key> <value> [locked]'); await sure(f, 'Set policy ' + r[1] + ' = ' + r[2]); const x = await api('engPolicySet', { scope: r[0], key: r[1], value: r[2], locked: r[3] || 'false' }); ok('policy set'); return; }
  if (sub === 'del') { if (r.length < 2) throw new Error('usage: policy del <scope> <key>'); await sure(f, 'Delete policy ' + r[1]); const x = await api('engPolicyDel', { scope: r[0], key: r[1] }); ok('deleted'); return; }
  throw new Error('policy: list | set <scope> <key> <value> [locked] | del <scope> <key>');
};

C.cmd = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list') { const x = await api('engCmdList'); const l = x.commands || x.list || []; if (!l.length) return console.log(dim('  no commands')); table(['ID', 'TARGET', 'CMD', 'ACKS'], l.map(e => [dim(e.id || e.Id || '-'), clip(e.target || e.Target || '-', 16), clip(e.cmd || e.Cmd || '-', 20), dim(e.acks || e.Acks || '-')])); return; }
  if (sub === 'send') { if (r.length < 2) throw new Error('usage: cmd send <target> <cmd> [args...] [ttlMin]'); await sure(f, 'Send command to ' + r[0]); const x = await api('engCmdSend', { cmd: r[1], target: r[0], args: r.slice(2, -1).join(' '), ttlMin: r[r.length - 1] }); ok('sent ' + dim(JSON.stringify(x))); return; }
  throw new Error('cmd: list | send <target> <cmd> [args...] [ttlMin]');
};

C.logcmd = async a => {
  needLogin(); const { f, r } = flags(a); const x = await api('engLogList', { limit: r[0] || 50, level: r[1], code: r[2] }); const l = x.logs || x.list || []; if (!l.length) return console.log(dim('  no logs')); table(['TIME', 'STAFF', 'CLIENT', 'LEVEL', 'TAG', 'MESSAGE'], l.map(e => [dim(e.time || e.Time || '-'), clip(e.staffCode || e.StaffCode || '-', 12), clip(e.clientId || e.ClientId || '-', 14), clip(e.level || e.Level || '-', 8), clip(e.tag || e.Tag || '-', 12), clip(e.message || e.Message || '', 40)]));
};

/* ---------- Workspace: KV, notifications, reminders, chat, themes, users ---------- */
C.kv = async a => {
  needLogin(); const sub = (a[0] || 'get').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'get') { const x = await api('kvGet', { keys: r.join(',') }); jprint(x); return; }
  if (sub === 'set') { if (r.length < 2) throw new Error('usage: kv set <key> <value>'); await sure(f, 'Write setting ' + r[0]); const items = r.map(v => { const i = v.indexOf('='); return { k: v.slice(0, i), v: v.slice(i + 1) }; }); const x = await api('kvSet', { items }); ok('saved'); return; }
  throw new Error('kv: get [key...] | set <key=value...>');
};

C.notif = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list' || !sub) { const x = await api('poll'); const n = x.notifications || x.notifs || []; if (!n.length) return console.log(dim('  no notifications')); table(['ID', 'TITLE', 'TYPE', 'READ'], n.slice(0, 25).map(e => [dim(e.id || e.Id || '-'), clip(e.title || e.Title || '-', 30), clip(e.type || e.Type || '-', 10), e.read === 'false' || e.read === false ? amber('●') : dim('○')])); return; }
  if (sub === 'add') { if (r.length < 2) throw new Error('usage: notif add <title> <body> [type]'); await sure(f, 'Create notification'); const x = await api('notifAdd', { list: [{ title: r[0], body: r[1], type: r[2] || 'info' }] }); ok('added'); return; }
  if (sub === 'mark') { if (!r[0]) throw new Error('usage: notif mark <id...> | all'); if (r[0] === 'all') await api('notifMark', { all: true }); else await api('notifMark', { ids: r }); ok('marked'); return; }
  if (sub === 'clear') { await sure(f, 'Clear all notifications'); await api('notifClear'); ok('cleared'); return; }
  throw new Error('notif: list | add <title> <body> [type] | mark <id...>|all | clear');
};

C.remind = async a => {
  needLogin(); const { f, r } = flags(a); if (r.length < 2) throw new Error('usage: remind <title> <due ISO> [note] [category] [lead]'); await sure(f, 'Save reminder'); const x = await api('remSave', { list: [{ title: r[0], due: r[1], note: r[2] || '', category: r[3] || 'general', lead: +r[4] || 0 }] }); ok('reminder saved'); return;
};

C.chat = async a => {
  needLogin(); const { f, r } = flags(a); if (!r[0]) throw new Error('usage: chat <text> [to] [id]'); await sure(f, 'Send message'); const x = await api('chatSend', { text: r[0], to: r[1], id: r[2] }); ok('sent'); return;
};

C.theme = async a => {
  needLogin(); const sub = (a[0] || 'get').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'get') { const x = await api('themeGet'); jprint(x); console.log(dim(JSON.stringify(x.cfg || x, null, 2))); return; }
  if (sub === 'set') { if (!r[0]) throw new Error('usage: theme set <json cfg>'); await sure(f, 'Save theme'); const x = await api('themeSave', { cfg: JSON.parse(r[0]) }); ok('theme saved'); return; }
  throw new Error('theme: get | set <json>');
};

C.users = async a => {
  needLogin(); const x = await api('userList'); const l = x.users || x.list || []; if (!l.length) return console.log(dim('  no staff')); table(['CODE', 'NAME', 'ROLES', 'STATUS'], l.map(e => [bold(e.code || e.StaffCode || '-'), clip(e.name || e.Name || '-', 22), clip(e.roles || e.Roles || '-', 24), dim(e.status || e.Status || '-')])); return;
};

C.user = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list' || !sub) { const x = await api('userList'); const l = x.users || x.list || []; if (!l.length) return console.log(dim('  no staff')); table(['CODE', 'NAME', 'ROLES', 'STATUS'], l.map(e => [bold(e.code || e.StaffCode || '-'), clip(e.name || e.Name || '-', 22), clip(e.roles || e.Roles || '-', 24), dim(e.status || e.Status || '-')])); return; }
  if (sub === 'add' || sub === 'new') { if (r.length < 3) throw new Error('usage: user add <code> <name> <roles> [kianBalance] [pin]'); await sure(f, 'Add staff ' + r[0]); const x = await api('userAdd', { code: r[0], name: r[1], roles: r[2], kianBalance: +r[3] || 0, pin: r[4] || '' }); ok('added ' + r[0]); return; }
  if (sub === 'update' || sub === 'set') { if (r.length < 2) throw new Error('usage: user update <code> <name> <roles> [status] [pin]'); await sure(f, 'Update staff ' + r[0]); const x = await api('userUpdate', { code: r[0], name: r[1], roles: r[2], status: r[3] || 'active', pin: r[4] || '' }); ok('updated'); return; }
  throw new Error('user: list | add <code> <name> <roles> [balance] [pin] | update <code> <name> <roles> [status] [pin]');
};

/* ---------- Academy ---------- */
C.acad = async a => {
  needLogin(); const sub = (a[0] || 'get').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'get') { const x = await api('acadGet'); jprint(x); const d = x.data || {}; console.log('  Rank: ' + bold(d.rank || 'Rookie') + '  XP: ' + bold(d.xp || 0) + '  Lessons: ' + bold(d.lessons || 0)); return; }
  if (sub === 'save') { if (!r[0]) throw new Error('usage: acad save <json data> [planText]'); await sure(f, 'Save academy progress'); const x = await api('acadSave', { data: JSON.parse(r[0]), planText: r[1] || '' }); ok('saved rank ' + bold(x.rank)); return; }
  if (sub === 'board') { const x = await api('acadBoard'); const l = x.rows || []; if (!l.length) return console.log(dim('  no leaderboard entries')); table(['POS', 'CODE', 'NAME', 'RANK', 'XP', 'LESSONS', 'TRADES', 'WIN%'], l.map(e => [dim(e.pos || '#'), bold(e.code || '-'), clip(e.name || '-', 16), e.rank || '-', e.xp || 0, e.lessons || 0, e.trades || 0, e.win != null ? e.win + '%' : '-'])); return; }
  throw new Error('acad: get | save <json> [plan] | board');
};

C.room = async a => {
  needLogin(); const sub = (a[0] || 'poll').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'poll') { const x = await api('roomPoll', { since: r[0] || 0 }); const l = x.rows || []; if (!l.length) return console.log(dim('  no messages')); l.forEach(e => console.log(dim(new Date(e.ts || e.Timestamp || 0).toISOString().slice(5, 16).replace('T', ' ')) + ' ' + bold(e.name || e.code || '-') + '  ' + clip(e.text || '', 80))); return; }
  if (sub === 'post') { if (r.length < 2) throw new Error('usage: room post <kind> <text> [data]'); await sure(f, 'Post to room'); const x = await api('roomPost', { kind: r[0], text: r[1], data: r[2] || '' }); ok('posted'); return; }
  throw new Error('room: poll [since] | post <kind> <text> [data]');
};

/* ---------- App Versions ---------- */
C.versions = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list') { const x = await api('appVersions'); const l = x.versions || x.list || []; if (!l.length) return console.log(dim('  no versions')); table(['VERSION', 'RELEASED', 'FORCE', 'NOTES'], l.map(e => [bold(e.version || e.Version || '-'), dim(e.releasedAt || e.ReleasedAt || '-'), e.force === 'true' || e.force === true ? amber('FORCE') : dim(''), clip(e.notes || e.Notes || '-', 40)])); return; }
  if (sub === 'status') { if (!r[0]) throw new Error('usage: versions status <deviceId>'); const x = await api('appStatus', { deviceId: r[0] }); jprint(x); return; }
  if (sub === 'installed') { if (r.length < 2) throw new Error('usage: versions installed <deviceId> <version> [target] [deviceName] [platform] [from]'); const x = await api('appInstalled', { v: r[1], target: r[2] || 'cli', deviceId: r[0], deviceName: r[3] || 'CLI', platform: r[4] || 'linux', from: r[5] || VERSION }); ok('reported'); return; }
  throw new Error('versions: list | status <deviceId> | installed <deviceId> <version> [target] [deviceName] [platform] [from]');
};

/* ---------- Kian extras ---------- */
C.kledger = async a => {
  needLogin(); const n = +a[0] || 30; const x = await api('econLedger', { n }); const l = x.ledger || x.list || []; if (!l.length) return console.log(dim('  no ledger entries')); table(['SEQ', 'TIME', 'KIND', 'FROM', 'TO', 'AMOUNT', 'MEMO'], l.map(e => [dim(e.seq || e.Seq || '-'), dim(e.ts || e.Ts || '-'), clip(e.kind || e.Kind || '-', 12), clip(e.from || e.From || '-', 14), clip(e.to || e.To || '-', 14), rpad(num(e.amount || e.Amount || 0), 12), clip(e.memo || e.Memo || '-', 30)]));
};

C.kverify = async () => {
  needLogin(); const x = await api('econVerify'); ok('ledger ' + (x.ok ? green('valid') : red('invalid')) + '  ' + dim(JSON.stringify(x)));
};

/* ---------- Auth extras ---------- */
C.pin = async a => {
  needLogin(); const sub = (a[0] || 'verify').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'verify') { await api('verifyPin', { pin: await ask('PIN: ', true) }); ok('PIN verified'); return; }
  if (sub === 'change') { if (r.length < 2) throw new Error('usage: pin change <old> <new>'); await sure(f, 'Change PIN'); const x = await api('changePin', { oldPin: r[0], newPin: r[1] }); ok('PIN changed'); return; }
  throw new Error('pin: verify | change <old> <new>');
};

C.passkey = async a => {
  needLogin(); const sub = (a[0] || 'list').toLowerCase(), { f, r } = flags(a.slice(1));
  if (sub === 'list') { const x = await api('passkeyList'); const l = x.keys || x.list || []; if (!l.length) return console.log(dim('  no passkeys')); table(['CRED ID', 'LABEL', 'CREATED'], l.map(e => [dim(e.credId || e.CredId || '-'), clip(e.label || e.Label || '-', 20), dim(e.createdAt || e.CreatedAt || '-')])); return; }
  if (sub === 'remove') { if (!r[0]) throw new Error('usage: passkey remove <credId>'); await sure(f, 'Remove passkey ' + r[0]); const x = await api('passkeyRemove', { credId: r[0] }); ok('removed'); return; }
  throw new Error('passkey: list | remove <credId>');
};

/* ========================================================================
   END MISSING BACKEND COMMANDS
   ======================================================================== */

/* ---------- command catalogue: drives help, the arrow-key menu and Tab completion ---------- */
const E = (g, run, d, o) => Object.assign({ g, run, d, u: run }, o || {});
const ENTRIES = [
  E('Markets', 'markets', 'Every section at a glance'),
  E('Markets', 'terminal', 'FULL-SCREEN live terminal: panels, sparklines, ticker, news, portfolio', { u: 'terminal' }),
  E('Markets', 'crypto', 'Top crypto prices with 24h change'),
  E('Markets', 'forex', 'Major pairs plus USD/KES, EUR/KES, GBP/KES'),
  E('Markets', 'stocks', 'Your stock watchlist'),
  E('Markets', 'indices', 'S&P 500, Nasdaq, Dow'),
  E('Markets', 'nse', 'Nairobi Securities Exchange watchlist'),
  E('Markets', 'price', 'Quote any symbol (dropdown, or price BTC NVDA EUR/USD)', { u: 'price [SYM...]' }),
  E('Markets', 'watch', 'Live auto-refreshing quotes (Ctrl-C stops)', { u: 'watch [SYM...]', ask: 'Symbols (blank = crypto + forex)' }),
  E('Markets', 'news', 'Categorized headlines: global / kenya / africa / crypto / forex / commodities / tech', { u: 'news [cat] [n]', ask: 'category (blank = all)' }),
  E('Research', 'company', 'Company lookup: parent, CEO, founder, board (Wikidata)', { u: 'company <name|symbol>', ask: 'company name or symbol', req: 1 }),
  E('Markets', 'calc', 'Calculator', { u: 'calc <expr>', ask: 'Expression (e.g. 83000*0.015)', req: 1 }),
  E('Portfolio', 'pf', 'Your positions with live profit / loss'),
  E('Portfolio', 'pf add', 'Add or update a position', { u: 'pf add <SYM> <qty> <cost>', ask: 'SYM qty cost (e.g. BTC 0.5 60000)', req: 1 }),
  E('Portfolio', 'pf rm', 'Remove a position (pick from a dropdown)', { u: 'pf rm [SYM]' }),
  E('Portfolio', 'note', 'Save a quick note', { u: 'note <text>', ask: 'Note', req: 1 }),
  E('Portfolio', 'notes', 'Read your notes'),
  E('Portfolio', 'alert', 'Price alerts: list them, or arm one like  alert BTC > 50000', { u: 'alert [SYM > price | SYM < price | rm n | clear]', ask: 'SYM > price (blank = list)' }),
  E('ASAX Cloud', 'login', 'Sign in: staff code, role, PIN (+ master key on a new device)'),
  E('ASAX Cloud', 'account', 'Sign in via ASAX Account portal (opens accounts.asax.co.ke in your browser)'),
  E('ASAX Cloud', 'logout', 'Sign out and clear the saved session'),
  E('ASAX Cloud', 'whoami', 'Who you are signed in as'),
  E('ASAX Cloud', 'journal', 'Your OMNI trade history', { auth: 1 }),
  E('ASAX Cloud', 'journal stats', 'Win rate, open/closed trades, net P/L', { auth: 1 }),
  E('ASAX Cloud', 'journal long', 'Open a long trade', { u: 'journal long <SYM> <qty> <entry> [sl] [tp] [lev]', ask: 'SYM qty entry [sl] [tp] [lev]', req: 1, auth: 1 }),
  E('ASAX Cloud', 'journal short', 'Open a short trade', { u: 'journal short <SYM> <qty> <entry> [sl] [tp] [lev]', ask: 'SYM qty entry [sl] [tp] [lev]', req: 1, auth: 1 }),
  E('ASAX Cloud', 'journal close', 'Close a trade (pick it from a dropdown)', { u: 'journal close [id] [exit]', auth: 1 }),
  E('ASAX Cloud', 'kian', 'Kian balance, streak, yield history, stakes', { auth: 1 }),
  E('ASAX Cloud', 'checkin', 'Claim today\'s check-in bonus', { auth: 1 }),
  E('ASAX Cloud', 'company', 'Company fund overview', { auth: 1 }),
  E('ASAX Cloud', 'wallet', 'Finance overview (CEO / Admin / HR roles)', { auth: 1 }),
  E('ASAX Cloud', 'payslips', 'Your approved payslips', { auth: 1 }),
  E('ASAX PAY', 'pay', 'Balance, trading pool and loan at a glance'),
  E('ASAX PAY', 'pay topup', 'Top up via M-Pesa STK push (waits for the result)', { u: 'pay topup <amount> <phone>', ask: 'amount phone (e.g. 1000 0712345678)', req: 1, auth: 1 }),
  E('ASAX PAY', 'pay send', 'Send money to a staff member', { u: 'pay send <staff-code> <amount> [note]', ask: 'staff-code amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'pay withdraw', 'Request a withdrawal', { u: 'pay withdraw <amount>', ask: 'Amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'pay mpesa', 'M-Pesa payout to a phone', { u: 'pay mpesa <phone> <amount>', ask: 'phone amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'stake', 'Stake Kian for 7 / 30 / 90 days', { u: 'stake <amount> <7|30|90>', ask: 'amount days', req: 1, auth: 1 }),
  E('ASAX PAY', 'unstake', 'Unstake (pick from a dropdown)', { u: 'unstake [id]', auth: 1 }),
  E('ASAX PAY', 'loan', 'Loan status', { auth: 1 }),
  E('ASAX PAY', 'loan request', 'Ask for a loan (auto-approved inside your limit)', { u: 'loan request <amount>', ask: 'Amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'loan repay', 'Repay a loan from Kian or the pool', { u: 'loan repay <amount> [pool]', ask: 'Amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'loan approve', 'Admin: approve a loan request', { u: 'loan approve <staff-code>', ask: 'Staff code', req: 1, auth: 1 }),
  E('ASAX PAY', 'loan reject', 'Admin: reject a loan request', { u: 'loan reject <staff-code>', ask: 'Staff code', req: 1, auth: 1 }),
  E('ASAX PAY', 'trade', 'Auto-trading pool status', { auth: 1 }),
  E('ASAX PAY', 'trade auto', 'Turn auto-trade on (with %) or off', { u: 'trade auto on [pct] | off', ask: 'on [pct] or off', req: 1, auth: 1 }),
  E('ASAX PAY', 'trade alloc', 'Move money into the trading pool', { u: 'trade alloc <amount> [lev]', ask: 'amount [lev]', req: 1, auth: 1 }),
  E('ASAX PAY', 'trade recall', 'Pull money back from the pool', { u: 'trade recall <amount>', ask: 'Amount', req: 1, auth: 1 }),
  E('ASAX PAY', 'approvals', 'Approvals waiting for you', { auth: 1 }),
  E('ASAX PAY', 'approve', 'Approve a request', { u: 'approve <id> [note]', ask: 'id', req: 1, auth: 1 }),
  E('ASAX PAY', 'reject', 'Reject a request', { u: 'reject <id> <reason>', ask: 'id reason', req: 1, auth: 1 }),
  E('ASAX PAY', 'payroll', 'Payroll runs (create | pay | salary | staff)', { u: 'payroll [runs|create <YYYY-MM>|pay <id>|salary <code> <basic>]', auth: 1 }),
  E('ASAX Cloud', 'mail', 'ASAX Mail: inbox, read, send, counts, mark, empty-trash, init', { u: 'mail [inbox|sent|read <id>|send <to> "<subj>" "<body>"|counts|mark <op> <id...>|empty-trash|init]', auth: 1 }),
  E('ASAX Cloud', 'mail admin', 'Mail admin: boxes, lists, provisioning, log', { u: 'mail admin [overview|box <addr>|list [addr]|provision|log [n]]', auth: 1 }),
  E('ASAX PAY', 'gmail', 'Send external e-mail (CEO/Admin, PIN)', { u: 'gmail <to> "<subject>" "<body>"', ask: 'to "subject" "body"', req: 1, auth: 1 }),
  E('ASAX Cloud', 'cnews', 'The ASAX multi-source news feed', { u: 'cnews [n]', auth: 1 }),
  E('ASAX Cloud', 'unlock', 'Approve this device with your master key', { auth: 1 }),
  E('ASAX Cloud', 'device', 'Sentinel: device status, list, remove, master key, unlock', { u: 'device [status|list|remove|key|unlock|beat]', auth: 1 }),
  E('ASAX Cloud', 'device admin', 'Sentinel admin: locks, resets, device removal', { u: 'device admin [list|lock|unlock|reset-key|dev-del|deny|temp]', auth: 1 }),
  E('Advanced', 'fleet', 'ASAX Engine: fleet overview', { u: 'fleet overview', auth: 1 }),
  E('Advanced', 'policy', 'Engine policies: list / set / delete', { u: 'policy [list|set <scope> <key> <value>|del <scope> <key>]', auth: 1 }),
  E('Advanced', 'cmd', 'Send a remote command to devices', { u: 'cmd [list|send <target> <cmd> [args...] [ttlMin]]', auth: 1 }),
  E('Advanced', 'logcmd', 'Read device logs', { u: 'logcmd [limit] [level] [code]', auth: 1 }),
  E('Advanced', 'kv', 'Workspace key-value settings', { u: 'kv [get [key...]|set <key=value...>]', auth: 1 }),
  E('Advanced', 'notif', 'Notifications: list, add, mark, clear', { u: 'notif [list|add <title> <body> [type]|mark <id...>|all|clear]', auth: 1 }),
  E('Advanced', 'remind', 'Save a reminder', { u: 'remind <title> <due ISO> [note] [category] [lead]', auth: 1 }),
  E('Advanced', 'chat', 'Send a chat message', { u: 'chat <text> [to] [id]', auth: 1 }),
  E('Advanced', 'theme', 'ASAX Studio theme: get / set', { u: 'theme [get|set <json>]', auth: 1 }),
  E('Advanced', 'users', 'Staff directory', { u: 'users', auth: 1 }),
  E('Advanced', 'user add', 'Add a staff member', { u: 'user add <code> <name> <roles> [balance] [pin]', auth: 1 }),
  E('Advanced', 'user update', 'Update a staff member', { u: 'user update <code> <name> <roles> [status] [pin]', auth: 1 }),
  E('Advanced', 'acad', 'Academy: progress, save, leaderboard', { u: 'acad [get|save <json>|board]', auth: 1 }),
  E('Advanced', 'room', 'Rooms: poll, post', { u: 'room [poll [since]|post <kind> <text> [data]]', auth: 1 }),
  E('Advanced', 'versions', 'App versions: list, status, installed', { u: 'versions [list|status <deviceId>|installed <deviceId> <version> ...]', auth: 1 }),
  E('Advanced', 'kledger', 'Kian economy ledger', { u: 'kledger [n]', auth: 1 }),
  E('Advanced', 'kverify', 'Verify Kian ledger integrity', { auth: 1 }),
  E('Advanced', 'pin', 'Verify or change your PIN', { u: 'pin [verify|change <old> <new>]', auth: 1 }),
  E('Advanced', 'passkey', 'List / remove passkeys', { u: 'passkey [list|remove <credId>]', auth: 1 }),
  E('Advanced', 'api', 'Call ANY backend action (dropdown of all of them)', { u: 'api [action] [\'{json}\']', auth: 1 }),
  E('Advanced', 'actions', 'Every backend action, grouped by module', { u: 'actions [module|text]' }),
  E('System', 'features', 'What this system can do for you'),
  E('System', 'explore', 'Browse every command, module and action in a dropdown'),
  E('System', 'ping', 'Test the connection to ASAX Cloud'),
  E('System', 'version', 'Show this terminal\'s version, build, file path and whether the server has a newer one'),
  E('System', 'update', 'Download and install the latest terminal (update --force to reinstall)'),
  E('System', 'help modules', 'Every part of the system explained'),
  E('System', 'help roles', 'Who can do what'),
  E('System', 'help files', 'Config files, env vars and key bindings'),
  E('System', 'help', 'Complete help: commands, modules, actions, roles', { u: 'help [topic|command|search <text>]' }),
  E('System', 'menu', 'Open the arrow-key menu'),
  E('System', 'config', 'Show the config file and settings'),
  E('System', 'clear', 'Clear the screen'),
  E('System', 'exit', 'Quit the terminal')
];
const GROUPS = [...new Set(ENTRIES.map(e => e.g))];
const GROUP_D = { 'ASAX PAY': 'money, loans, auto-trade, payroll, mail', 'Markets': 'live prices, news, calculator', 'Portfolio': 'local positions and notes', 'Research': 'company research + categorized news', 'ASAX Cloud': 'your account, trades, Kian, payroll', 'Advanced': 'every backend action', 'System': 'help, menu, settings' };
const lock = e => e.auth ? amber(' [login]') : '';
const tr = (t, n) => { t = String(t); return t.length > n ? t.slice(0, Math.max(0, n - 1)) + '…' : t; };

/* ---------- the whole system, documented ---------- */
const MODS = [
  { id: 'markets', n: 'Markets', who: 'Everyone — no sign-in', cli: 'markets crypto forex stocks indices nse price watch news calc',
    d: ['Live prices straight from public sources: Binance (CoinGecko fallback), Yahoo Finance, open.er-api, CryptoCompare and RSS feeds.', 'Edit watchlists and feeds in ~/.asax/config.json (see: help files).'] },
  { id: 'portfolio', n: 'Portfolio & Notes', who: 'Everyone — stored only on this computer', cli: 'pf pf add pf rm note notes alert',
    d: ['Positions with live profit / loss, valued at current prices. Never leaves your machine.'] },
  { id: 'auth', n: 'Accounts & Sign-in', who: 'Every staff member', cli: 'login logout whoami',
    d: ['Staff code + role + PIN. Passkeys and linked Google accounts exist in the web app. A CLI session lasts about 30 days.'] },
  { id: 'sentinel', n: 'ASAX Sentinel (device security)', who: 'Everyone; admins manage locks', cli: 'unlock',
    d: ['A new device — including this terminal — must be approved once with your 6-digit master key.', 'Money and PIN actions stay blocked on a freshly approved device during the cooling period. Admins can lock, release and reset.'] },
  { id: 'omni', n: 'ASAX OMNI (trading journal)', who: 'Signed-in staff', cli: 'journal journal stats journal long|short|close',
    d: ['Paper-trading journal: open longs and shorts with stop / take-profit / leverage, close at an exit price, see win-rate and net P/L.'] },
  { id: 'kian', n: 'Kian Economy', who: 'Signed-in staff', cli: 'kian checkin company',
    d: ['Your Kian balance, a daily check-in streak, staking with accrued yield, the company fund, and a verifiable ledger.'] },
  { id: 'payroll', n: 'Finance & Payroll', who: 'Role-based — see: help roles', cli: 'payslips wallet',
    d: ['Payslips (PAYE, NSSF, SHIF), salary changes, payroll runs and an approvals chain.', 'Salary changes by non-admins go to the CEO. Expense claims of KES 100,000 or more also need the CEO.'] },
  { id: 'wallet', n: 'Wallet & Payments', who: 'Signed-in staff (device must be past cooling period)', cli: 'api topup | transfer | withdrawRequest',
    d: ['Top-ups, transfers, withdrawal requests and M-Pesa (STK push, B2C payouts). Safaricom callbacks are handled by the server.'] },
  { id: 'mail', n: 'ASAX Mail', who: 'Staff mailbox; admins manage boxes and lists', cli: 'api mailList | mailGet | mailSend',
    d: ['Internal mail with folders, unread counts and trash. Admins provision mailboxes and mailing lists and read the log.'] },
  { id: 'gmail', n: 'Gmail Sender', who: 'CEO / Admin only (PIN checked on every send)', cli: 'api gmailStatus | gmailSend | gmailThread',
    d: ['Send and track external email through a connected Gmail account, including replies and threads.'] },
  { id: 'engine', n: 'ASAX Engine (device fleet)', who: 'Devices sync; admins control the fleet', cli: 'api engFleet | engCmdList',
    d: ['Per-device policies, remote commands, logs and kick. Every device checks in with a heartbeat and acknowledges commands.'] },
  { id: 'profiler', n: 'ASAX Profiler', who: 'Consent-based; admins read snapshots', cli: 'api profConsentGet',
    d: ['Consent-driven device profiling plus key-protected folders. Users control consent; admins list and snapshot.'] },
  { id: 'academy', n: 'Academy & Trading Pool', who: 'Signed-in staff; some actions role-gated', cli: 'api acadBoard | poolState',
    d: ['Academy progress and leaderboard, the shared trading pool (allocate, recall, loans, repayments) and rooms.'] },
  { id: 'versions', n: 'App Versions', who: 'Everyone reads; admins publish and force', cli: 'api appVersions',
    d: ['Which app version is current, who has what installed, and forced updates.'] },
  { id: 'workspace', n: 'Workspace & Admin', who: 'Signed-in staff; user management is admin', cli: 'cnews api pull | userList',
    d: ['Data sync, key-value settings, notifications, reminders, push, chat, ASAX Studio themes, the news feed and staff directory.'] }
];
const ROLES_H = [
  ['CEO', 'Everything an Admin can do, plus final approval of salary changes and large expenses.'],
  ['Admin', 'Administration: users, security (Sentinel), Engine, Mail, Gmail, versions. May view / edit pay and run payroll.'],
  ['Manager', 'May view everyone\'s pay.'],
  ['HR', 'May view and edit salaries; first stage of payroll approval.'],
  ['Finance', 'May view pay; prepare and release payroll runs.'],
  ['Accountant', 'May view pay; prepare and release payroll runs.']
];
const ACT = `auth|ping|p|Health check — is ASAX Cloud reachable
auth|lookup|p|Look up a staff code: name and the roles you can sign in with
auth|login|p|Sign in with code + role + PIN
auth|logout|u|End the current session
auth|verifyPin|u|Re-check your PIN before a sensitive action
auth|changePin|u|Change your PIN
auth|updateStatus|p|Is a newer app version rolling out
auth|passkeyChallenge|p|One-time challenge for passkey register / sign-in
auth|passkeyLogin|p|Sign in with a registered passkey
auth|passkeyRegister|u|Register a passkey
auth|passkeyList|u|List your passkeys
auth|passkeyRemove|u|Remove a passkey
auth|googleLogin|p|Sign in with a linked Google account
auth|googleLink|u|Link a Google account
auth|googleUnlink|u|Unlink the Google account
auth|googleStatus|u|Is a Google account linked
auth|deviceLog|p|Send an optional device log
workspace|pull|u|Pull your data snapshot (what the web app loads)
workspace|poll|u|Light check for new changes
workspace|kvGet|u|Read a stored setting
workspace|kvSet|u|Write a stored setting
workspace|notifAdd|u|Create a notification
workspace|notifMark|u|Mark notifications read
workspace|notifClear|u|Clear notifications
workspace|remSave|u|Save reminders
workspace|pushRegister|u|Register this device for web push
workspace|pushUnregister|u|Stop push on this device
workspace|pushTest|u|Send yourself a test push
workspace|pushStatus|u|Push registration status
workspace|chatSend|u|Send a chat message
workspace|themeGet|u|Read your ASAX Studio theme
workspace|themeSave|u|Save your ASAX Studio theme
workspace|news|u|ASAX multi-source news (CLI: cnews)
workspace|newsRefresh|u|Ask the server to refresh news now
workspace|userList|u|Staff directory (CLI: api userList)
workspace|userAdd|a|Add a staff member
workspace|userUpdate|a|Update a staff member
omni|tradeSave|u|Create / update a journal trade (CLI: journal long|short|close)
omni|tradeList|u|Your trade history (CLI: journal)
omni|tradeFeed|u|Shared trading feed
omni|omniKeySet|u|Store your OMNI key
omni|omniKeyGet|u|Read your OMNI key
wallet|topup|u|Top up your wallet
wallet|transfer|u|Transfer funds to another staff member
wallet|withdrawRequest|u|Request a withdrawal
wallet|stkPush|u|Start an M-Pesa STK push
wallet|stkStatus|u|Check an STK push
wallet|initiate_payment|u|Start a payment
wallet|check_status|u|Check a payment
wallet|b2c_payment|a|M-Pesa business-to-customer payout
payroll|finOverview|r|Finance overview (CEO / Admin / HR roles; CLI: wallet)
payroll|payStaff|r|Everyone's pay (CEO, Admin, Manager, HR, Finance, Accountant)
payroll|payMine|u|Your approved payslips (CLI: payslips)
payroll|paySet|r|Set a salary (CEO / Admin / HR; others route via CEO approval)
payroll|runCreate|r|Prepare a payroll run (CEO / Admin / Finance / Accountant)
payroll|runList|r|List payroll runs
payroll|runGet|r|One payroll run in detail
payroll|runPay|r|Release a payroll run
payroll|apprList|u|Approvals waiting for you
payroll|apprCreate|u|Raise an approval (expense claim etc.)
payroll|apprAct|u|Approve or reject a step
kian|econMine|u|Your Kian balance, streak, history, stakes (CLI: kian)
kian|econCheckin|u|Claim the daily check-in bonus (CLI: checkin)
kian|econStake|u|Stake Kian
kian|econUnstake|u|Unstake Kian
kian|econLedger|u|Ledger of Kian movements
kian|econCompany|u|Company fund overview (CLI: company)
kian|econVerify|u|Verify ledger integrity
kian|econEventAdd|a|Create an economy event
kian|econEventEnd|a|End an economy event
versions|appVersion|p|Current app version
versions|appVersions|u|All released versions
versions|appRegister|a|Register a new version
versions|appForce|a|Force devices onto a version
versions|appInstalled|u|Report the installed version
versions|appStatus|u|Version status
versions|appVerify|u|Verify a build
versions|appSeal|a|Seal a release
sentinel|secStatus|u|Is this device trusted or locked
sentinel|secSetKey|u|Set / replace your 6-digit master key
sentinel|secUnlock|u|Approve this device with your master key (CLI: unlock)
sentinel|secBeat|u|Device heartbeat
sentinel|secRegister|u|Register a device
sentinel|secDeny|u|Deny an unknown device
sentinel|secTemp|u|Temporary access
sentinel|secDevices|u|Your devices
sentinel|secDeviceRemove|u|Remove one of your devices
sentinel|secAdminList|a|All devices and locks
sentinel|secAdminLock|a|Lock a user or device
sentinel|secAdminUnlock|a|Release a lockdown
sentinel|secAdminResetKey|a|Reset a user's master key
sentinel|secAdminDevDel|a|Remove a device
engine|engineSync|u|A device pulls its policy
engine|engineSavePrefs|u|Save engine preferences
engine|engineBeat|u|Engine heartbeat
engine|engineAck|u|Acknowledge a command
engine|engineLogPush|u|Push logs from a device
engine|engFleet|a|Fleet overview
engine|engPolicyList|a|List policies
engine|engPolicySet|a|Create / change a policy
engine|engPolicyDel|a|Delete a policy
engine|engCmdSend|a|Send a command to devices
engine|engCmdList|a|List commands
engine|engLogList|a|Read device logs
engine|engKick|a|Kick a device
mail|mailInit|u|Set up your ASAX Mail box
mail|mailList|u|List messages in a folder
mail|mailGet|u|Read one message
mail|mailSend|u|Send a message
mail|mailMark|u|Mark read / starred / trash
mail|mailEmptyTrash|u|Empty the trash
mail|mailCounts|u|Unread counts
mail|mailAdminOverview|a|Mail system overview
mail|mailAdminBox|a|Inspect a mailbox
mail|mailAdminBoxDel|a|Delete a mailbox
mail|mailAdminList|a|Mailing lists
mail|mailAdminListDel|a|Delete a mailing list
mail|mailAdminProvision|a|Provision mailboxes
mail|mailAdminLog|a|Mail log
gmail|gmailSend|a|Send an email (PIN checked on every send)
gmail|gmailStatus|a|Is Gmail connected
gmail|gmailLog|a|Sent-mail log
gmail|gmailReplies|a|Incoming replies
gmail|gmailThread|a|One conversation thread
profiler|profBeat|u|Profiler heartbeat
profiler|profConsentGet|u|Read your profiling consent
profiler|profConsentSet|u|Change your profiling consent
profiler|profFolderUnlock|u|Unlock a protected folder with its key
profiler|profFolderSetKey|u|Set a folder key
profiler|profFolderList|u|List protected folders
profiler|profFolderGet|u|Open a protected folder
profiler|profAdminList|a|List profiled devices
profiler|profAdminGet|a|One profile in detail
profiler|profAdminSnapshot|a|Take a snapshot
academy|acadSave|u|Save your Academy progress
academy|acadGet|u|Read your Academy progress
academy|acadBoard|u|Academy leaderboard
academy|roomPost|u|Post to a room
academy|roomPoll|u|Poll a room
academy|poolFeed|u|Trading-pool feed
academy|poolState|u|Pool state
academy|poolTick|u|Refresh the pool
academy|poolAlloc|u|Allocate capital
academy|poolRecall|u|Recall capital
academy|poolLoan|u|Request a loan
academy|poolRepay|u|Repay a loan
academy|poolLoanDecide|r|Approve / decline a loan
academy|poolSetup|r|Set up the pool
academy|deskSet|r|Desk settings
academy|poolMaster|r|Pool master view
academy|auditUser|r|Audit a user
academy|adminStats|r|Admin statistics`.split('\n').map(l => { const [m, n, x, ...d] = l.split('|'); return { m, n, x, d: d.join('|') }; });
const RO = new Set(['appStatus', 'poolState', 'poolTick', 'auditUser', 'gmailStatus', 'gmailLog', 'gmailReplies', 'gmailThread', 'roomPoll', 'adminStats', 'acadGet', 'acadBoard', 'secStatus', 'secAdminList', 'secDevices', 'appVersion', 'appVersions', 'econLedger', 'econVerify', 'ping', 'tradeList', 'tradeFeed', 'omniKeyGet', 'lookup', 'pull', 'poll', 'userList', 'updateStatus', 'passkeyChallenge', 'kvGet', 'passkeyList', 'news', 'finOverview', 'payStaff', 'payMine', 'runList', 'runGet', 'apprList', 'engineSync', 'engFleet', 'engPolicyList', 'engCmdList', 'engLogList', 'mailInit', 'mailList', 'mailGet', 'mailCounts', 'mailAdminOverview', 'mailAdminLog', 'profAdminList', 'profAdminGet', 'profConsentGet', 'profFolderList', 'profFolderGet']);
const badge = x => ({ p: green('public '), u: dim('signed-in'), a: amber('admin  '), r: cyan('role   ') }[x] || '');
const EX = { price: ['price BTC NVDA EUR/USD SCOM.NR'], watch: ['watch', 'watch BTC ETH'], news: ['news 20'], calc: ['calc 83000*0.015'], 'pf add': ['pf add BTC 0.5 60000'], 'pf rm': ['pf rm BTC'], note: ['note review SOL entry on Friday'], alert: ['alert BTC > 50000', 'alert ETH < 1400', 'alert rm 1', 'alert clear'], 'journal long': ['journal long BTC 0.1 83000 81000 90000 5'], 'journal short': ['journal short ETH 2 3200'], 'journal close': ['journal close T1abc 84250'], api: ['api userList', 'api econMine', "api mailList '{\"folder\":\"inbox\"}'"], actions: ['actions mail', 'actions admin', 'actions payroll'], login: ['login   → staff code → role dropdown → PIN'], help: ['help modules', 'help kian', 'help actions mail', 'help search payroll', 'journal --help'] };
const actName = x => cyan(x.n);

function helpAct(x) {
  const mod = MODS.find(m => m.id === x.m);
  console.log('\n' + box([bold(cyan(x.n)) + '   ' + badge(x.x) + '  ' + (RO.has(x.n) ? green('read-only') : amber('may write')), x.d, dim('module: ') + (mod ? mod.n : x.m), dim('run:    ') + 'api ' + x.n + (RO.has(x.n) ? '' : " '{\"key\":\"value\"}'")], { title: 'ACTION' }));
  console.log(dim('  Parameters mirror the web app. The server is the final authority on access and will refuse with a clear reason.\n'));
}
function helpMod(m) {
  const acts = ACT.filter(a => a.m === m.id), L = [];
  m.d.forEach(t => wrap(t, termW() - 12).forEach(x => L.push(x)));
  L.push('', dim('who   ') + m.who, dim('cli   ') + cyan(m.cli));
  console.log('\n' + box(L, { title: m.n.toUpperCase() }));
  if (acts.length) { console.log('\n  ' + grad('▌ BACKEND ACTIONS') + dim('  ' + acts.length + ' · call any with  api <action>')); table(['ACTION', 'ACCESS', 'MODE', 'WHAT IT DOES'], acts.map(a => [actName(a), badge(a.x), RO.has(a.n) ? green('read ') : amber('write'), a.d])); }
  console.log();
}
function helpModules() {
  console.log('\n  ' + grad('▌ EVERY PART OF THE SYSTEM') + dim('  help <module> for details'));
  table(['MODULE', 'ACTIONS', 'WHAT IT IS'], MODS.map(m => [bold(cyan(m.id)), rpad(ACT.filter(a => a.m === m.id).length || '-', 5), bold(m.n) + dim(' — ' + m.who)]));
  console.log('\n  ' + dim('Total backend actions: ') + bold(ACT.length) + dim('   access: ') + green('public') + dim(' no sign-in · ') + dim('signed-in') + dim(' · ') + amber('admin') + dim(' CEO/Admin · ') + cyan('role') + dim(' gated by role\n'));
}
function helpActions(f) {
  f = (f || '').toLowerCase().trim();
  const KW = { admin: a => a.x === 'a', public: a => a.x === 'p', role: a => a.x === 'r', read: a => RO.has(a.n), write: a => !RO.has(a.n) };
  const lst = ACT.filter(a => !f || (KW[f] ? KW[f](a) : (a.m === f || a.n.toLowerCase().includes(f) || a.d.toLowerCase().includes(f))));
  if (!lst.length) return console.log(red('  no actions match "' + f + '"') + dim('  (modules: ' + MODS.map(m => m.id).join(', ') + ')'));
  console.log('\n  ' + grad('▌ BACKEND ACTIONS') + dim('  ' + lst.length + (f ? ' matching "' + f + '"' : ' total') + ' · run with  api <action> [\'{json}\']'));
  [...new Set(lst.map(a => a.m))].forEach(m => { const mm = MODS.find(x => x.id === m); console.log('\n  ' + bold(cyan((mm ? mm.n : m).toUpperCase()))); lst.filter(a => a.m === m).forEach(a => console.log('    ' + pad(actName(a), 30) + badge(a.x) + ' ' + (RO.has(a.n) ? green('r') : amber('w')) + '  ' + dim(clip(a.d, termW() - 52)))); });
  console.log('\n  ' + dim('r = read-only · w = may write (server takes its write lock) · access is a guide; the server decides.') + '\n');
}
function helpRoles() {
  console.log('\n  ' + grad('▌ ROLES & PERMISSIONS')); table(['ROLE', 'CAN DO'], ROLES_H.map(r => [bold(cyan(r[0])), r[1]]));
  console.log('\n  ' + dim('A person can hold several roles (e.g. CEO, Admin, Manager) — you pick one when you sign in.\n'));
}
function helpFiles() {
  console.log('\n' + box([bold('~/.asax/session.json') + dim('   sign-in token (private, mode 600)'), bold('~/.asax/device.json') + dim('    this terminal\'s stable device id (Sentinel)'), bold('~/.asax/config.json') + dim('    watchlists, feeds, refreshSec — edit freely'), bold('~/.asax/portfolio.json') + dim('  your local positions'), bold('~/.asax/notes.txt') + dim('       your notes')], { title: 'FILES' }));
  console.log('\n' + box([bold('ASAX_DB_URL') + dim('  point the terminal at another backend'), bold('NO_COLOR') + dim('     plain output (also automatic when piped)'), bold('FORCE_COLOR') + dim('   keep colour when piped'), bold('COLORTERM=truecolor') + dim('  enables the gradient theme'), bold('ASAX_BIN') + dim('      install folder used by the installer')], { title: 'ENVIRONMENT' }));
  console.log('\n' + box([bold('Menu    ') + dim('↑↓ move · → / Enter open or run · ← back · : shell · h help · q quit'), bold('Dropdown') + dim('type to filter · ↑↓ · PgUp/PgDn · Enter · Esc'), bold('Shell   ') + dim('Tab completes · ↑ history · <command> --help · Ctrl-C stops watch')], { title: 'KEYS' }) + '\n');
}
function helpSearch(t) {
  t = (t || '').toLowerCase(); if (!t) return console.log(red('  usage: help search <text>'));
  const c = ENTRIES.filter(e => (e.run + ' ' + e.d + ' ' + e.g).toLowerCase().includes(t)), a = ACT.filter(x => (x.n + ' ' + x.d + ' ' + x.m).toLowerCase().includes(t)), m = MODS.filter(x => (x.id + ' ' + x.n + ' ' + x.d.join(' ')).toLowerCase().includes(t));
  if (!c.length && !a.length && !m.length) return console.log(dim('  nothing found for "' + t + '"'));
  console.log('\n  ' + grad('▌ SEARCH') + dim('  "' + t + '"'));
  if (c.length) { console.log('\n  ' + bold('Commands')); c.forEach(e => console.log('    ' + pad(cyan(e.u), 44) + dim(clip(e.d, termW() - 52)))); }
  if (m.length) { console.log('\n  ' + bold('Modules')); m.forEach(x => console.log('    ' + pad(cyan(x.id), 14) + dim(x.n))); }
  if (a.length) { console.log('\n  ' + bold('Backend actions')); a.slice(0, 25).forEach(x => console.log('    ' + pad(actName(x), 28) + dim(clip(x.d, termW() - 40)))); if (a.length > 25) console.log(dim('    … ' + (a.length - 25) + ' more — help actions ' + t)); }
  console.log();
}
function helpOverview() {
  const W = termW();
  console.log(); logo().forEach(l => console.log('  ' + l));
  console.log('  ' + bold('FINANCE') + dim(' terminal v' + VERSION + ' · complete help\n'));
  GROUPS.forEach(g => {
    console.log('  ' + grad('▌ ' + g.toUpperCase()) + dim('  ' + GROUP_D[g]));
    ENTRIES.filter(e => e.g === g).forEach(e => console.log('    ' + pad(cyan(e.u), 52) + dim(clip(e.d, W - 62)) + lock(e)));
    console.log();
  });
  console.log('  ' + grad('▌ THE WHOLE SYSTEM') + dim('  ' + MODS.length + ' modules · ' + ACT.length + ' backend actions · all reachable from here'));
  MODS.forEach(m => console.log('    ' + pad(cyan(m.id), 12) + dim(clip(m.n + ' — ' + m.who, W - 20))));
  console.log('\n' + box([bold('help modules') + dim('          every part of the system'), bold('help <module>') + dim('         e.g. help kian · help payroll · help mail'), bold('help <command>') + dim('        usage + examples, e.g. help journal long'), bold('help actions [text]') + dim('   all ' + ACT.length + ' backend actions (try: actions admin)'), bold('help roles') + dim('            who can do what'), bold('help files') + dim('            config, env vars, key bindings'), bold('help search <text>') + dim('    find anything'), bold('explore') + dim('               browse it all in a dropdown'), dim('[login] = needs sign-in · <command> --help also works · Tab completes')], { title: 'MORE HELP' }) + '\n');
}
function helpCmd(q) {
  const m = ENTRIES.filter(e => e.run === q || e.run.split(' ')[0] === q);
  m.forEach(e => {
    const L = [bold(cyan(e.u)) + lock(e), e.d, dim('group: ' + e.g)];
    (EX[e.run] || []).forEach((x, i) => L.push(i ? '        ' + green(x) : dim('try:   ') + green(x)));
    console.log('\n' + box(L, { title: 'COMMAND' }));
  });
  return m.length;
}
C.help = C.man = async a => {
  a = a || []; const q = a.join(' ').toLowerCase().trim(), t = (a[0] || '').toLowerCase();
  if (!q) return helpOverview();
  if (t === 'modules' || t === 'system') return helpModules();
  if (t === 'actions') return helpActions(a.slice(1).join(' '));
  if (t === 'roles') return helpRoles();
  if (t === 'files' || t === 'env' || t === 'keys') return helpFiles();
  if (t === 'search') return helpSearch(a.slice(1).join(' '));
  if (t === 'all') { helpOverview(); helpModules(); MODS.forEach(helpMod); return helpRoles(); }
  const n = helpCmd(q), mod = MODS.find(x => x.id === q || x.n.toLowerCase() === q), act = ACT.find(x => x.n.toLowerCase() === q);
  if (mod) helpMod(mod); if (act) helpAct(act);
  if (!n && !mod && !act) {
    const names = [...new Set(ENTRIES.map(e => e.run.split(' ')[0]).concat(MODS.map(x => x.id), ACT.map(x => x.n)))].filter(k => k.toLowerCase().startsWith(q.slice(0, 3)));
    console.log(red('  ' + q + ': no such command, module or action') + dim('  — try: help search ' + q) + (names.length ? dim('\n  did you mean: ') + names.slice(0, 8).map(cyan).join(dim(', ')) : ''));
  }
};
C.explore = async () => {
  if (!TTY) return helpOverview();
  const opts = [].concat(
    ENTRIES.map(e => ({ label: e.run, value: ['c', e.run], desc: e.d, pv: [bold(cyan(e.u)) + lock(e), e.d, dim('group  ') + e.g, dim('try    ') + green((EX[e.run] || [e.run])[0])] })),
    MODS.map(m => ({ label: '◆ ' + m.id, value: ['m', m.id], desc: m.n + ' — module', pv: [bold(m.n), dim('who  ') + m.who, dim('actions  ') + ACT.filter(a => a.m === m.id).length, dim('cli  ') + m.cli] })),
    ACT.map(x => ({ label: x.n, value: ['a', x.n], desc: '[' + x.m + '] ' + x.d, pv: [bold(x.d), dim('module ') + x.m + dim('    access ') + badge(x.x) + ' ' + (RO.has(x.n) ? green('read-only') : amber('may write')), dim('run  ') + 'api ' + x.n] })));
  const v = await choose('Explore commands, modules & actions', opts, { rows: 11 });
  if (v) { console.log(); await C.help(v[0] === 'c' ? v[1].split(' ') : [v[1]]); }
};
C.ping = async () => { const t0 = Date.now(); const r = await api('ping', {}); console.log(green('  ● online') + dim('  ASAX Cloud answered in ') + bold((Date.now() - t0) + ' ms') + dim('  ' + JSON.stringify(r).slice(0, 80))); };
const UPDATE_URL = process.env.ASAX_UPDATE_URL || 'https://finance.asax.co.ke/asax.js';
const remoteVer = async (ms) => {
  const r = await fetch(UPDATE_URL + '?t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache', 'User-Agent': 'ASAX-CLI/' + VERSION }, signal: AbortSignal.timeout(ms || 8000) });
  if (!r.ok) throw new Error('server answered HTTP ' + r.status);
  const src = await r.text(), m = /const VERSION = '([0-9.]+)'/.exec(src);
  if (!m || !/^#!\/usr\/bin\/env node/.test(src)) throw new Error('that URL did not return a valid asax.js (hosting or cache served something else)');
  try { new (require('vm').Script)(src.replace(/^#!.*/, '')); } catch (e) { throw new Error('server copy of asax.js has a syntax error — not installing it (' + e.message + ')'); }
  const b = /BUILD = '([^']*)'/.exec(src);
  return { v: m[1], b: b ? b[1] : '', src, sha: sha(src) };
};
const sha = t => require('crypto').createHash('sha256').update(t).digest('hex');
const localSha = () => { try { return sha(fs.readFileSync(__filename, 'utf8')); } catch (e) { return ''; } };
/* an update is ANY different file on the server that is not older: newer version, or same version with different content */
const isUpd = r => newer(r.v, VERSION) || (r.v === VERSION && r.sha !== localSha() && String(r.b) >= String(BUILD));
function install(r) {
  const tmp = __filename + '.new';
  try { fs.writeFileSync(tmp, r.src, { mode: 0o755 }); fs.renameSync(tmp, __filename); }
  catch (e) { try { fs.rmSync(tmp, { force: true }); } catch (_) {} throw new Error('cannot write ' + __filename + ' (' + e.code + ') — re-run the installer: curl -fsSL https://finance.asax.co.ke/cli | bash'); }
  writeJSON(F.upd, { t: Date.now(), v: r.v, sha: r.sha });
}
/* on every launch (at most every 15 min): fetch the live asax.js, install it if different, and restart on it so the latest code is always what runs */
async function autoUpdate(args) {
  if (process.env.ASAX_NO_AUTOUPDATE || process.env.ASAX_UPDATED) return;
  if (['update', 'version', 'ver', '-v', '--version', 'help', '-h', '--help'].includes((args[0] || '').toLowerCase())) return;
  const c = readJSON(F.upd, null); if (c && c.sha === localSha() && Date.now() - c.t < 15 * 60e3) return;
  let r; try { r = await remoteVer(3500); } catch (e) { return; }
  if (!isUpd(r)) { writeJSON(F.upd, { t: Date.now(), v: r.v, sha: localSha() }); return; }
  try { install(r); } catch (e) { console.log(amber('  ! update found (v' + r.v + ') but ' + e.message)); return; }
  console.log(green('  ⬆ updated v' + VERSION + ' → v' + r.v) + dim(' — restarting on the latest asax.js'));
  const x = require('child_process').spawnSync(process.execPath, [__filename].concat(args), { stdio: 'inherit', env: Object.assign({}, process.env, { ASAX_UPDATED: '1' }) });
  process.exit(x.status == null ? 0 : x.status);
}
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
let UPD = null;
function checkUpdateBg() {      // quiet background check, at most every 12h
  const c = readJSON(F.upd, null);
  if (c && Date.now() - c.t < 15 * 60e3 && c.sha) { if (newer(c.v, VERSION)) UPD = c.v; return; }
  remoteVer().then(r => { writeJSON(F.upd, { t: Date.now(), v: r.v, sha: r.sha }); if (isUpd(r)) UPD = r.v; }).catch(() => {});
}
C.version = C.ver = async () => {
  console.log(); logo().forEach(l => console.log('  ' + l));
  console.log(box([bold('ASAX CLI v' + VERSION) + dim('   build ' + BUILD), dim('file    ') + __filename, dim('node    ') + process.version, dim('source  ') + UPDATE_URL], { title: 'VERSION' }));
  try {
    const r = await spin('Checking the server for the latest version', remoteVer());
    writeJSON(F.upd, { t: Date.now(), v: r.v, sha: r.sha });
    if (isUpd(r)) console.log('\n  ' + amber('⬆ ' + (newer(r.v, VERSION) ? 'v' + r.v : 'a changed build of v' + r.v) + ' is available') + dim(' — run: ') + bold('asax update'));
    else if (r.v === VERSION) console.log('\n  ' + green('✔ you are on the latest version (v' + VERSION + ')'));
    else console.log('\n  ' + amber('! the server still serves v' + r.v) + dim(' — your newer file is not live there yet (not uploaded, or cached). Re-upload asax.js, then run: asax update'));
  } catch (e) { console.log('\n  ' + dim('could not check for updates: ' + e.message)); }
  console.log();
};
C.update = async a => {
  const force = (a || []).includes('--force');
  const r = await spin('Downloading the latest asax.js', remoteVer());
  if (!force && !isUpd(r)) { console.log(r.v === VERSION ? green('  ✔ already on the latest (v' + VERSION + ')') : amber('  server copy is v' + r.v + ', older than your v' + VERSION + ' — nothing changed') + dim(' (update --force to reinstall it anyway)')); return; }
  install(r);
  console.log(green('  ✔ updated v' + VERSION + ' → v' + r.v) + dim('   (' + r.sha.slice(0, 8) + ')'));
  if (process.stdout.isTTY && !process.env.ASAX_UPDATED) { console.log(dim('  restarting on the new version…\n')); const x = require('child_process').spawnSync(process.execPath, [__filename, 'version'], { stdio: 'inherit', env: Object.assign({}, process.env, { ASAX_UPDATED: '1' }) }); }
};
C.features = async () => welcome();
C.menu = async () => console.log(dim('Menu opens from the interactive terminal: run  asax  (no arguments)'));

function welcome() {
  const s = sess(), u = (s && s.user) || {}, admin = /^(ceo|admin)$/i.test(u.role || '');
  console.log(); logo().forEach(l => console.log('  ' + l));
  console.log(box([s ? green('●') + ' Welcome, ' + bold(u.name || u.code || '') + dim(u.role ? '  ·  ' + u.role : '') : amber('○') + ' Guest mode — markets work now, sign in to unlock your account'], { title: 'ASAX FINANCE' }));
  console.log('\n  ' + bold('WHAT YOU CAN DO') + '\n');
  const line = (k, t, c) => console.log('  ' + grad('◆ ') + bold(pad(k, 11)) + pad(dim(t), 54) + cyan(c));
  line('Markets', 'live crypto, forex, stocks, indices, NSE', 'markets · watch · price · news');
  line('Terminal', 'full-screen live dashboard, sparklines, news', 'terminal · term');
  line('Portfolio', 'positions with live P/L, quick notes', 'pf · note');
  line('Trading', 'OMNI journal, win-rate, open / close', 'journal · journal long|short|close');
  line('Kian', 'balance, check-in, stakes, company fund', 'kian · checkin · company');
  line('Payroll', 'payslips; finance overview by role', 'payslips · wallet');
  line('Everything', ACT.length + ' backend actions across ' + MODS.length + ' modules', 'api · explore · help modules');
  if (admin) line('Admin', 'staff, devices, fleet, mail, versions', 'api userList · secAdminList · engFleet');
  console.log('\n  ' + dim('Type ') + bold('help') + dim(' for everything, ') + bold('explore') + dim(' for a dropdown of it all, ') + bold('menu') + dim(' for the arrow-key menu.\n'));
}

/* ---------- arrow-key menu ---------- */
let TICK = null, TICKFAIL = false, SPIN = 0, SNAP = { q: [], news: [], at: 0, busy: 0 };
async function loadTicker(cb) {
  SNAP.at = Date.now();
  try {
    const [c, f] = await Promise.all([cryptoQuotes(['BTC', 'ETH']), forexQuotes()]);
    TICK = c.map(x => bold(x.sym) + ' ' + num(x.price, 0) + ' ' + pct(x.chg)).join('   ') + '   ' + bold('USD/KES') + ' ' + num(f.find(x => x.sym === 'USD/KES').price) + '   ' + bold('EUR/KES') + ' ' + num(f.find(x => x.sym === 'EUR/KES').price);
    TICKFAIL = false;
  } catch (e) { if (!TICK) TICKFAIL = true; }
  try { const q = await Promise.all(['BTC', 'ETH', 'SOL', 'BNB'].map(x => bq(x).catch(() => null))); const g = q.filter(x => x && x.price != null); if (g.length) SNAP.q = g; } catch (e) {}
  try { const n = await tmNews(); if (n.length) SNAP.news = n; } catch (e) {}
  if (sess() && Date.now() - (SNAP.kat || 0) > 60000) { SNAP.kat = Date.now(); try { const r = await post('econMine'); if (r && r.bal != null) SNAP.kian = +r.bal; } catch (e) {} }
  cb();
}
/* live mini-dashboard that fills the free space under the menu */
function snapLines(W, n) {
  const out = [], T = W - 3; if (n < 7) return out;
  out.push('');
  if (!SNAP.q.length) { out.push('  ' + dim('loading live tiles ') + shimmer(SPIN)); return out; }
  const k = T >= 96 ? 4 : T >= 70 ? 3 : 2, tl = SNAP.q.slice(0, k), bw = Math.floor((T - (k - 1)) / k);
  const ps = tl.map((x, i) => {
    const w = i === tl.length - 1 ? T - (bw + 1) * (tl.length - 1) : bw, up = x.chg != null ? x.chg >= 0 : true;
    return pbox(x.sym + '/USDT', [bold(num(x.price, x.price < 10 ? 4 : 2)) + '  ' + pct(x.chg), spark(x.spark, w - 4, up) || dim('·····')], w, 4, false, '');
  });
  for (let r = 0; r < 4; r++) out.push(ps.map(p => p[r]).join(' '));
  if (n >= 13 && SNAP.news.length) {
    out.push('');
    const items = SNAP.news.slice(0, Math.min(5, n - 10));
    pbox('HEADLINES', items.map(x => dim(x.ts ? new Date(x.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '--:--') + ' ' + fg(BB, '◆') + ' ' + x.t + dim('  · ' + x.s)), T, items.length + 2, false, SNAP.at ? new Date(SNAP.at).toLocaleTimeString('en-GB') : '').forEach(l => out.push(l));
  }
  if (out.length + 2 <= n) out.push('', dim('  tip  t = full-screen terminal  ·  : = shell  ·  explore = search every command'));
  return out.slice(0, n);
}
function waitKey(msg) {
  return new Promise(res => { process.stdout.write(dim(msg)); process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.once('keypress', () => res()); });
}
function menu() {
  return new Promise(resolve => {
    const open = { Markets: true }; let cur = 0, top = 0, busy = false, rev = 0;
    const rows = () => { const r = []; GROUPS.forEach(g => { r.push({ t: 'g', g }); if (open[g]) ENTRIES.filter(e => e.g === g).forEach(e => r.push({ t: 'i', e, g })); }); return r; };
    const draw = () => {
      const W = Math.max(64, Math.min(process.stdout.columns || 80, 104)), H = process.stdout.rows || 30;
      const s = sess(), u = (s && s.user) || {}, R = rows(); cur = Math.max(0, Math.min(cur, R.length - 1));
      const tick = TICK || (TICKFAIL ? dim('market ticker offline') : grad(FR[SPIN % FR.length]) + dim(' loading market ticker ') + shimmer(SPIN));
      const lg = logo();
      const head = ['', '  ' + lg[0] + '  ' + bold('FINANCE') + dim('  terminal v' + VERSION),
        '  ' + lg[1] + '  ' + dim('powered by ') + grad('ASAX CLOUD'),
        '  ' + (s ? (Math.floor(Date.now() / 600) % 2 ? green('● ') : dim('● ')) + bold(u.name || u.code || 'signed in') + dim(u.role ? ' · ' + u.role : '') + (SNAP.kian != null ? dim('  ·  Kian ') + green('KES ' + num(SNAP.kian)) : '') : amber('○ guest') + dim('  — open ASAX Cloud → login')) + dim('   ' + new Date().toLocaleTimeString('en-GB')) + (UPD ? '   ' + amber('⬆ v' + UPD + ' available · run: update') : ''),
        '  ' + tick, dim('  ╶' + '─'.repeat(W - 4) + '╴')];
      const sel = R[cur], n = g => ENTRIES.filter(e => e.g === g).length;
      const info = sel.t === 'g' ? ['  ' + bold(sel.g) + dim(' — ' + GROUP_D[sel.g] + ' · ' + n(sel.g) + ' commands'), '  ' + dim(open[sel.g] ? '← collapse' : '→ expand')]
        : ['  ' + bold(cyan(sel.e.u)) + lock(sel.e), '  ' + sel.e.d + dim(sel.e.ask ? '   (will ask for details)' : '')];
      const key = (k, t) => bold(k) + dim(' ' + t);
      const foot = [dim('  ╶' + '─'.repeat(W - 4) + '╴'), info[0], info[1], (sel.t === 'i' ? peekFor(sel.e) : '  ' + dim('◆ ') + dim('→ expand · Enter toggles')), '  ' + [key('↑↓', 'move'), key('→/Enter', 'open·run'), key('←', 'back'), key(':', 'shell'), key('t', 'terminal'), key('h', 'help'), key('q', 'quit')].join(dim('  ·  '))];
      const vis = Math.max(4, H - head.length - foot.length - 1);
      if (cur < top) top = cur; if (cur >= top + vis) top = cur - vis + 1;
      const tl = Math.max(1, Math.round(vis * vis / R.length)), ts = Math.floor(top / Math.max(1, R.length) * vis);
      const bar = i => R.length <= vis ? ' ' : (i >= ts && i < ts + tl ? cyan('█') : dim('│'));
      const body = R.slice(top, top + vis).map((r, i) => {
        if (i * 1 >= rev) return '';
        const on = top + i === cur;
        if (r.t === 'g') { const t = ` ${open[r.g] ? '▾' : '▸'} ${r.g.toUpperCase()}  (${n(r.g)})  ${GROUP_D[r.g]}`; return (on ? inv(pad(tr(t, W - 3), W - 3)) : grad(tr(` ${open[r.g] ? '▾' : '▸'} ${r.g.toUpperCase()}`, 30)) + dim(`  (${n(r.g)})  ${GROUP_D[r.g]}`)) + ' ' + bar(i); }
        const lk = r.e.auth && !sess() ? ' [login]' : '', t = '     ' + pad(tr(r.e.u, 34), 36) + tr(r.e.d, W - 48) + lk;
        return (on ? inv(pad(tr(t, W - 3), W - 3)) : '     ' + pad(bold(tr(r.e.u, 34)), 36) + dim(tr(r.e.d, W - 48)) + amber(lk)) + ' ' + bar(i);
      });
      snapLines(W, vis - body.length).forEach(l => body.push(l)); while (body.length < vis) body.push('');
      process.stdout.write('\x1b[?25l\x1b[H' + head.concat(body, foot).map(l => l + '\x1b[K').join('\n') + '\x1b[J');
    };
    const ti = setInterval(() => { if (busy) return; SPIN++; if (!SNAP.busy && Date.now() - SNAP.at > 20000) { SNAP.busy = 1; loadTicker(() => { SNAP.busy = 0; }); } if (rev < 80) rev += 3; else if (SPIN % 2) return; draw(); }, 100);
    const leave = v => {
      clearInterval(ti); process.stdin.removeListener('keypress', onKey); process.stdout.removeListener('resize', draw);
      process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\x1b[?25h\x1b[2J\x1b[H'); resolve(v);
    };
    const back = () => { busy = false; rev = 0; process.stdin.on('keypress', onKey); process.stdin.setRawMode(true); process.stdin.resume(); process.stdout.write('\x1b[2J'); draw(); };
    const exec = async e => {
      busy = true; process.stdin.removeListener('keypress', onKey); process.stdin.setRawMode(false); process.stdout.write('\x1b[?25h\x1b[2J\x1b[H');
      try {
        console.log('\n  ' + grad('▌ ' + e.run.toUpperCase()) + dim('  ' + e.d) + '\n');
        if (e.auth && !sess()) { console.log(amber('  This needs a sign-in first.\n')); await run('login'); }
        if (!e.auth || sess()) {
          let line = e.run;
          if (e.ask) { const v = await ask(cyan('  ' + e.ask) + dim(' › ')); if (!v && e.req) { console.log(dim('  cancelled')); line = null; } else line += ' ' + v; }
          if (line === 'exit') return leave('quit');
          if (line === 'menu') return back();
          if (line) await run(line);
        }
      } catch (err) { console.log(red('  ✖ ' + err.message)); }
      console.log(); await waitKey('  press any key to return to the menu…');
      back();
    };
    const onKey = (str, key) => {
      if (busy || !key) return;
      const R = rows(), it = R[cur];
      if ((key.ctrl && key.name === 'c') || str === 'q') return leave('quit');
      if (key.name === 'escape' || str === ':' || str === '/') return leave('shell');
      if (key.name === 'up' || str === 'k') cur = (cur - 1 + R.length) % R.length;
      else if (key.name === 'down' || str === 'j') cur = (cur + 1) % R.length;
      else if (key.name === 'home') cur = 0;
      else if (key.name === 'end') cur = R.length - 1;
      else if (key.name === 'pageup') cur = Math.max(0, cur - 8);
      else if (key.name === 'pagedown') cur = Math.min(R.length - 1, cur + 8);
      else if (key.name === 'right') { if (it.t === 'g') open[it.g] = true; else return exec(it.e); }
      else if (key.name === 'return' || key.name === 'enter') { if (it.t === 'g') open[it.g] = !open[it.g]; else return exec(it.e); }
      else if (key.name === 'left') { if (it.t === 'g') open[it.g] = false; else cur = R.findIndex(r => r.t === 'g' && r.g === it.g); }
      else if (str === 't') return exec(ENTRIES.find(e => e.run === 'terminal'));
      else if (str === 'h' || str === '?') return exec(E('System', 'help', ''));
      draw();
    };
    readline.emitKeypressEvents(process.stdin); process.stdin.setRawMode(true); process.stdin.resume();
    process.stdin.on('keypress', onKey); process.stdout.on('resize', draw);
    draw(); loadTicker(() => { if (!busy) draw(); });
  });
}

/* ---------- normal command shell ---------- */
async function run(line) {
  let parts = (line.match(/'[^']*'|"[^"]*"|\S+/g) || []).map(x => x.replace(/^(['"])(.*)\1$/, '$2'));
  if (!parts.length) return;
  JSON_OUT = parts.includes('--json');
  if (JSON_OUT) parts = parts.filter(x => x !== '--json');
  const cmd = parts[0].toLowerCase(), fn = C[cmd];
  if (!fn) { const sg = Object.keys(C).filter(k => k.startsWith(cmd.slice(0, 2))).slice(0, 5); return console.log(red('  ✖ ' + cmd + ': command not found') + (sg.length ? dim('  did you mean: ') + sg.map(cyan).join(dim(', ')) : '') + dim('  (type help)')); }
  if (parts.slice(1).some(x => x === '--help' || x === '-h')) return C.help([[cmd].concat(parts.slice(1).filter(x => x !== '--help' && x !== '-h' && !x.startsWith('-')))[0]]);
  try { await fn(parts.slice(1)); } catch (e) { console.log(red('  ✖ ') + e.message); process.exitCode = 1; }
}
function shell() {
  return new Promise(res => {
    const s = sess(), who = (s && s.user && (s.user.name || s.user.code) || 'guest').toString().split(' ')[0].toLowerCase();
    console.log(); logo().forEach(l => console.log('  ' + l));
    console.log('  ' + bold('FINANCE') + dim(' shell v' + VERSION + ' — ') + bold('menu') + dim(' arrow-key menu · ') + bold('explore') + dim(' dropdown · ') + bold('help') + dim(' everything') + (UPD ? '\n  ' + amber('⬆ v' + UPD + ' available') + dim(' — type ') + bold('update') : '') + '\n');
    const names = [...new Set(ENTRIES.map(e => e.run.split(' ')[0]).concat(Object.keys(C), ['modules', 'roles', 'files', 'search'].map(x => 'help ' + x)))].sort();
    rl = readline.createInterface({ input: process.stdin, output: process.stdout, completer: l => { const h = names.filter(k => k.startsWith(l)); return [h.length ? h : names, l]; }, historySize: 500 });
    let done = false; const fin = v => { if (done) return; done = true; const r = rl; rl = null; r.close(); res(v); };
    const prompt = () => rl && rl.setPrompt((s ? green('●') : amber('○')) + ' ' + bold(who) + dim('@') + grad('asax') + dim(':') + cyan('~') + dim(' ❯ '));
    prompt(); rl.prompt();
    rl.on('line', async l => {
      const t = l.trim().toLowerCase();
      if (t === 'menu') return fin('menu');
      if (['exit', 'quit', 'q'].includes(t)) return fin('quit');
      rl.pause(); await run(l.trim()); if (!rl) return; rl.resume(); prompt(); rl.prompt();
    });
    rl.on('close', () => fin('quit'));
  });
}
async function interactive() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return C.help([]);
  checkUpdateBg(); await boot(); let mode = 'menu';
  for (;;) { const r = mode === 'menu' ? await menu() : await shell(); if (r === 'quit') break; mode = r; }
  process.exit(0);
}
(async () => {
  const args = process.argv.slice(2);
  await autoUpdate(args);
  if (!args.length || args[0] === 'menu') return interactive();
  if (['-v', '--version'].includes(args[0])) return console.log('ASAX CLI v' + VERSION + ' (build ' + BUILD + ') · ' + __filename);
  if (['-h', '--help'].includes(args[0])) return C.help([]);
  await run(args.map(x => /\s/.test(x) ? JSON.stringify(x) : x).join(' '));
})();
