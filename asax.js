/* ======================================================================
   ASAX FINANCE LIVE TERMINAL (v2.3)  —  run:  asax terminal   (or  asax terminal BTC)
   A full-screen, real-time, keyboard-driven market workstation in the ASAX ACCOUNT look:
   void-black canvas, lumen/silver type, green + red reserved for money, rounded panels with a travelling rim light.
   Live tape · 7 views · candles/line charts · RSI/SMA · order book · heatmap · sessions · news · portfolio · OMNI journal · Kian.
   ====================================================================== */
const TH = { lumen: [244, 246, 251, 97], ink: [226, 229, 236, 97], silver: [163, 168, 181, 37], mute: [108, 114, 128, 90], ok: [155, 230, 180, 92], bad: [255, 138, 138, 91], warn: [255, 217, 138, 93], acc: [150, 165, 215, 96], rim: [58, 62, 74, 90] };
const tc = (k, s) => NC ? String(s) : TC24 ? '\x1b[38;2;' + TH[k][0] + ';' + TH[k][1] + ';' + TH[k][2] + 'm' + s + '\x1b[39m' : '\x1b[' + TH[k][3] + 'm' + s + '\x1b[39m';
const rgbf = (rgb, s, k) => NC ? String(s) : TC24 ? '\x1b[38;2;' + rgb[0] + ';' + rgb[1] + ';' + rgb[2] + 'm' + s + '\x1b[39m' : tc(k || 'silver', s);
const bgf = (rgb, s, alt) => NC ? String(s) : TC24 ? '\x1b[48;2;' + rgb[0] + ';' + rgb[1] + ';' + rgb[2] + 'm' + s + '\x1b[49m' : (alt ? '\x1b[' + alt + 'm' + s + '\x1b[49m' : String(s));
const BD = s => NC ? String(s) : '\x1b[1m' + s + '\x1b[22m';
const mixc = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
const cf = (k, s, sh) => sh && TC24 && !NC ? rgbf(mixc(TH[k], [14, 15, 19], sh), s, k) : tc(k, s);
const SELBG = [34, 37, 47];

/* ---------- state ---------- */
const TQ = {}, TD = { news: [], fng: null, kian: null, jr: null }, S = {};
const TG = { crypto: [], forex: [], stocks: [], indices: [], nse: [] };
const FXN = ['EUR/USD', 'GBP/USD', 'USD/JPY', 'USD/KES', 'EUR/KES', 'GBP/KES'];
let TS = null, ALT = false;
const NAMES = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', BNB: 'BNB', XRP: 'XRP', DOGE: 'Dogecoin', ADA: 'Cardano', TON: 'Toncoin', LTC: 'Litecoin', DOT: 'Polkadot', AAPL: 'Apple', NVDA: 'NVIDIA', MSFT: 'Microsoft', TSLA: 'Tesla', AMZN: 'Amazon', GOOGL: 'Alphabet', META: 'Meta', '^GSPC': 'S&P 500', '^IXIC': 'Nasdaq Comp.', '^DJI': 'Dow Jones', '^FTSE': 'FTSE 100', 'SCOM.NR': 'Safaricom', 'EQTY.NR': 'Equity Group', 'KCB.NR': 'KCB Group', 'EABL.NR': 'EABL', 'EUR/USD': 'Euro / Dollar', 'GBP/USD': 'Pound / Dollar', 'USD/JPY': 'Dollar / Yen', 'USD/KES': 'Dollar / Shilling', 'EUR/KES': 'Euro / Shilling', 'GBP/KES': 'Pound / Shilling' };
const YF = { 'EUR/USD': 'EURUSD=X', 'GBP/USD': 'GBPUSD=X', 'USD/JPY': 'JPY=X', 'USD/KES': 'KES=X', 'EUR/KES': 'EURKES=X', 'GBP/KES': 'GBPKES=X' };
const ysym = s => YF[s] || (/^[A-Z]{3}\/[A-Z]{3}$/.test(s) ? s.replace('/', '') + '=X' : s);
const TFS = [{ k: '5m', b: '5m', y: ['5m', '1d'] }, { k: '15m', b: '15m', y: ['15m', '5d'] }, { k: '1H', b: '1h', y: ['60m', '1mo'] }, { k: '4H', b: '4h', y: ['60m', '3mo'] }, { k: '1D', b: '1d', y: ['1d', '1y'] }, { k: '1W', b: '1w', y: ['1wk', '5y'] }];
const VN = { 1: 'OVERVIEW', 2: 'CRYPTO', 3: 'EQUITIES', 4: 'FOREX', 5: 'HEATMAP', 6: 'NEWS', 7: 'PORTFOLIO' };
const EXCH = [['NSE Nairobi', 'Africa/Nairobi', 540, 900], ['LSE London', 'Europe/London', 480, 990], ['Xetra Frankfurt', 'Europe/Berlin', 540, 1050], ['NYSE New York', 'America/New_York', 570, 960], ['TSE Tokyo', 'Asia/Tokyo', 540, 900]];

function newState() {
  return { view: 1, prev: 1, fid: null, sel: {}, top: {}, tick: 0, cmd: null, hist: [], help: false, toast: null, dead: false, ivs: [], det: null, pl: [], tape: { t: 0, a: [] }, pfC: { t: 0, rows: [] }, sc: null, dev: null };
}
const sp = () => FR[TS.tick % FR.length];
const ses = () => { const n = Date.now(); if (!TS.sc || n - TS.sc.t > 3000) TS.sc = { t: n, v: sess() }; return TS.sc.v; };
const toast = (m, k) => { TS.toast = { m, k: k || 'ok', t: Date.now() }; };

/* ---------- data ---------- */
function tset(sym, kind, p) {
  const q = TQ[sym] || (TQ[sym] = { sym, kind, price: null, chg: null, spark: [], hi: null, lo: null, vol: null, fl: 0, fd: 0 });
  if (p.price != null && isFinite(p.price)) { if (q.price != null && p.price !== q.price) { q.fl = Date.now(); q.fd = p.price > q.price ? 1 : -1; } q.price = +p.price; }
  for (const k of ['chg', 'hi', 'lo', 'vol']) if (p[k] != null && isFinite(p[k])) q[k] = +p[k];
  if (p.cur) q.cur = p.cur;
  if (p.spark && p.spark.length > 1) q.spark = p.spark;
  q.t = Date.now(); return q;
}
const jget = async (u, ms) => (await hget(u, { signal: AbortSignal.timeout(ms || 8000) })).json();
async function fCrypto() {
  const L = TG.crypto; if (!L.length) return; let rows;
  try {
    const j = await jget('https://data-api.binance.vision/api/v3/ticker/24hr?symbols=' + encodeURIComponent(JSON.stringify(L.map(s => s + 'USDT'))));
    rows = j.map(x => ({ sym: x.symbol.replace(/USDT$/, ''), price: +x.lastPrice, chg: +x.priceChangePercent, hi: +x.highPrice, lo: +x.lowPrice, vol: +x.quoteVolume }));
  } catch (e) { rows = (await cryptoQuotes(L)).map(x => ({ sym: x.sym, price: x.price, chg: x.chg, vol: x.vol })); }
  rows.forEach(r => tset(r.sym, 'crypto', r));
}
async function fCryptoSpark() {
  await Promise.all(TG.crypto.map(async s => { try { const k = await jget('https://data-api.binance.vision/api/v3/klines?symbol=' + s + 'USDT&interval=1h&limit=48'); tset(s, 'crypto', { spark: k.map(x => +x[4]) }); } catch (e) {} }));
}
async function yq(sym, kind) {
  const j = await jget('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ysym(sym)) + '?interval=15m&range=1d');
  const r = j.chart.result[0], m = r.meta, cl = ((r.indicators.quote[0] || {}).close || []).filter(x => x != null), prev = m.chartPreviousClose || m.previousClose;
  tset(sym, kind, { price: m.regularMarketPrice, chg: prev ? (m.regularMarketPrice - prev) / prev * 100 : null, hi: m.regularMarketDayHigh, lo: m.regularMarketDayLow, vol: m.regularMarketVolume, cur: m.currency, spark: cl });
}
async function fYahoo(kind) { const res = await Promise.allSettled(TG[kind].map(s => yq(s, kind))); if (res.length && res.every(x => x.status === 'rejected')) throw new Error('no data'); }
async function fForex() {
  try { await fYahoo('forex'); if (TG.forex.some(s => TQ[s] && TQ[s].price != null)) return; } catch (e) {}
  (await forexQuotes()).forEach(x => { if (TG.forex.includes(x.sym)) tset(x.sym, 'forex', x); });
}
async function fFng() { const d = (await jget('https://api.alternative.me/fng/?limit=1')).data[0]; TD.fng = { v: +d.value, c: d.value_classification }; }
async function fNews() {
  const items = [];
  try { (await jget('https://min-api.cryptocompare.com/data/v2/news/?lang=EN')).Data.slice(0, 25).forEach(x => items.push({ t: x.title, s: x.source, ts: x.published_on * 1000, u: x.url })); } catch (e) {}
  for (const f of cfg.feeds || []) {
    try {
      const xml = await (await hget(f, { signal: AbortSignal.timeout(8000) })).text();
      [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).forEach(m => {
        const t = (m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1], d = (m[1].match(/<pubDate>(.*?)<\/pubDate>/) || [])[1], u = (m[1].match(/<link>(?:<!\[CDATA\[)?\s*([^<\s]+)/) || [])[1];
        if (t) items.push({ t: t.replace(/&amp;/g, '&').replace(/&#8217;/g, "'").replace(/&#8211;/g, '-').trim(), s: f.split('/')[2].replace('www.', ''), ts: d ? Date.parse(d) : 0, u });
      });
    } catch (e) {}
  }
  if (!items.length) throw new Error('no headlines');
  TD.news = items.sort((a, b) => b.ts - a.ts).slice(0, 60);
}
async function fPf() {
  const pf = readJSON(F.pf, {}), extra = Object.keys(pf).filter(s => !Object.keys(TG).some(g => TG[g].includes(s)));
  await Promise.all(extra.map(async s => { try { const q = await priceOne(s); if (q && q.price != null) tset(s, 'pf', q); } catch (e) {} }));
}
async function fKian() { if (!sess()) { TD.kian = null; return; } const r = await post('econMine'); TD.kian = { bal: +r.bal || 0, n: r.streak ? r.streak.n : 0, done: !!(r.streak && r.streak.done) }; }
async function fJournal() { if (!sess()) { TD.jr = null; return; } const r = await post('tradeList'); TD.jr = r.trades || []; }
function job(name, ms, fn) {
  const st = S[name] = { ok: null, t: 0, busy: false, ms: 0, err: '' };
  const go = async () => {
    if (st.busy || !TS || TS.dead) return; st.busy = true; const t0 = Date.now();
    try { await fn(); st.ok = true; st.err = ''; } catch (e) { st.ok = false; st.err = e.message; }
    st.t = Date.now(); st.ms = st.t - t0; st.busy = false;
  };
  st.go = go; go(); TS.ivs.push(setInterval(go, ms));
}

/* ---------- symbol detail: candles, depth ---------- */
function openDetail(sym) {
  sym = String(sym).toUpperCase();
  const kind = TG.crypto.includes(sym) ? 'crypto' : (/[\/^.=]/.test(sym) || ['stocks', 'indices', 'nse', 'forex'].some(g => TG[g].includes(sym))) ? 'yahoo' : null;
  if (TS.view !== 8) TS.prev = TS.view;
  TS.det = { sym, kind, tf: TS.det && TS.det.sym === sym ? TS.det.tf : 2, mode: TS.det ? TS.det.mode : 'c', bars: null, book: null, err: '', req: 0, pxT: 0, bkT: 0 };
  TS.view = 8; TS.fid = 'chart'; loadBars(); detTick(true);
}
async function loadBars() {
  const D = TS.det; if (!D) return; const my = ++D.req, T = TFS[D.tf]; D.err = '';
  try {
    let bars = null;
    if (D.kind !== 'yahoo' && /^[A-Z0-9]{2,10}$/.test(D.sym)) {
      try {
        const k = await jget('https://data-api.binance.vision/api/v3/klines?symbol=' + D.sym + 'USDT&interval=' + T.b + '&limit=200');
        bars = k.map(x => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] })); D.kind = 'crypto';
      } catch (e) { if (D.kind === 'crypto') throw e; }
    }
    if (!bars) {
      const j = await jget('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ysym(D.sym)) + '?interval=' + T.y[0] + '&range=' + T.y[1]);
      const r = j.chart.result[0], qd = r.indicators.quote[0], ts = r.timestamp || [];
      bars = ts.map((t, i) => ({ t: t * 1000, o: qd.open[i], h: qd.high[i], l: qd.low[i], c: qd.close[i], v: qd.volume[i] || 0 })).filter(b => b.c != null && b.o != null && b.h != null && b.l != null);
      D.kind = 'yahoo';
    }
    if (my !== D.req) return;
    if (bars.length < 2) throw new Error('no chart data for ' + D.sym);
    D.bars = bars;
  } catch (e) { if (my === D.req) { D.err = /HTTP 4|HTTP 5/.test(e.message) || /Cannot read|undefined/.test(e.message) ? 'no data for "' + D.sym + '" — check the symbol' : e.message; D.bars = null; } }
}
async function loadBook() {
  const D = TS.det; if (!D || D.kind !== 'crypto') return;
  try { const j = await jget('https://data-api.binance.vision/api/v3/depth?symbol=' + D.sym + 'USDT&limit=12', 5000); if (TS.det === D) D.book = { b: j.bids.map(x => [+x[0], +x[1]]), a: j.asks.map(x => [+x[0], +x[1]]) }; } catch (e) {}
}
function detTick(first) {
  const D = TS.det; if (!D) return; const n = Date.now();
  if (n - D.pxT > 7000) { D.pxT = n; priceOne(D.sym).then(q => { if (q && q.price != null) tset(D.sym, D.kind || 'x', q); }).catch(() => {}); }
  if (D.kind === 'crypto' && n - D.bkT > 3000) { D.bkT = n; loadBook(); }
  if (!first && D.bars && n - (D.barT || 0) > 30000) { D.barT = n; loadBars(); }
}

/* ---------- drawing primitives ---------- */
const fp = p => p == null || isNaN(p) ? '-' : p >= 10 ? num(p, 2) : p >= 1 ? num(p, 4) : num(p, 6);
const fchg = c => c == null || isNaN(c) ? tc('mute', '   —   ') : tc(c >= 0 ? 'ok' : 'bad', (c >= 0 ? '▲ +' : '▼ ') + c.toFixed(2) + '%');
const fv = v => v == null || isNaN(v) ? '-' : v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : Number(v).toFixed(0);
const dur = m => m >= 1440 ? Math.floor(m / 1440) + 'd ' + Math.floor(m % 1440 / 60) + 'h' : m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm';
const ageStr = ts => { const m = Math.max(0, (Date.now() - ts) / 60000); return m < 60 ? Math.floor(m) + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd'; };
const ctr = (s, w) => { const v = vlen(s), l = Math.max(0, Math.floor((w - v) / 2)); return ' '.repeat(l) + s + ' '.repeat(Math.max(0, w - v - l)); };
const SPK = '▁▂▃▄▅▆▇█';
function spark(a, n) {
  if (!a || a.length < 2 || n < 2) return tc('mute', '·'.repeat(Math.max(0, n)));
  const out = []; for (let i = 0; i < n; i++) { const s = Math.floor(i * a.length / n), e = Math.min(a.length, Math.max(s + 1, Math.floor((i + 1) * a.length / n))); let t = 0; for (let k = s; k < e; k++) t += a[k]; out.push(t / (e - s)); }
  const mn = Math.min.apply(null, out), mx = Math.max.apply(null, out), r = mx - mn || 1;
  return tc(a[a.length - 1] >= a[0] ? 'ok' : 'bad', out.map(v => SPK[Math.min(7, Math.floor((v - mn) / r * 7.999))]).join(''));
}
const sma = (a, n) => a.length < n ? null : a.slice(-n).reduce((s, x) => s + x, 0) / n;
function rsi(c, n) {
  n = n || 14; if (c.length <= n) return null; let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; d >= 0 ? g += d : l -= d; } g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + (d > 0 ? d : 0)) / n; l = (l * (n - 1) + (d < 0 ? -d : 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
const srcTag = n => {
  const s = S[n]; if (!s || s.ok == null) return tc('mute', sp() + ' connecting');
  const age = Math.round((Date.now() - s.t) / 1000);
  return s.ok ? tc('ok', '●') + tc('mute', ' ' + s.ms + 'ms · ' + age + 's') : tc('bad', '○ ') + tc('mute', 'stale ' + age + 's');
};
const rimAt = (i, w) => { const p = (TS.tick * 0.9) % (w + 20) - 10, d = Math.abs(i - p); return d < 9 ? Math.pow(1 - d / 9, 1.4) : 0; };
function panelRaw(title, right, body, w, h, foc) {
  if (w < 6 || h < 1) return Array.from({ length: Math.max(0, h) }, () => ' '.repeat(Math.max(0, w)));
  const iw = w - 4, ih = Math.max(0, h - 2), out = [];
  const bd = (ch, i) => foc ? (TC24 ? rgbf(mixc(TH.rim, TH.lumen, rimAt(i, w) * .95), ch) : tc(rimAt(i, w) > .3 ? 'lumen' : 'silver', ch)) : tc('rim', ch);
  let T = ' ' + title + ' ', R = right ? ' ' + right + ' ' : '';
  if (vlen(T) + vlen(R) > iw) { R = ''; if (vlen(T) > iw) T = clip(T, iw); }
  const fill = Math.max(0, iw - vlen(T) - vlen(R));
  let top = bd('╭', 0) + bd('─', 1) + (foc ? BD(tc('lumen', T)) : tc('silver', T));
  for (let i = 0; i < fill; i++) top += bd('─', 2 + vlen(T) + i);
  top += R + bd('─', w - 2) + bd('╮', w - 1);
  out.push(h === 1 ? pad(clip(top, w), w) : top);
  if (h === 1) return out;
  const sd = foc ? tc('silver', '│') : tc('rim', '│');
  for (let r = 0; r < ih; r++) out.push(sd + ' ' + pad(clip(body[r] == null ? '' : body[r], iw), iw) + ' ' + sd);
  out.push((foc ? tc('silver', '╰' + '─'.repeat(w - 2) + '╯') : tc('rim', '╰' + '─'.repeat(w - 2) + '╯')));
  return out;
}

/* ---------- quote lists ---------- */
function qcols(iw) { const sw = 9, pw = 11, cw = 9, nw = iw >= 60 ? 14 : 0; return { sw, pw, cw, nw, sp: Math.max(0, Math.min(30, iw - (2 + sw + (nw ? nw + 1 : 0) + pw + 1 + cw + 1))) }; }
function qhead(iw) { const k = qcols(iw); return tc('mute', '  ' + pad('SYMBOL', k.sw) + (k.nw ? pad('NAME', k.nw + 1) : '') + rpad('LAST', k.pw) + ' ' + rpad('CHG', k.cw) + ' ' + (k.sp > 3 ? 'TREND' : '')); }
function qrow(sym, iw, sel) {
  const q = TQ[sym], k = qcols(iw), selw = s => sel ? bgf(SELBG, pad(clip(s, iw), iw), 100) : s;
  if (!q || q.price == null) return selw('  ' + BD(tc('ink', pad(sym, k.sw))) + (k.nw ? pad(tc('mute', NAMES[sym] || ''), k.nw + 1) : '') + tc('mute', sp() + ' loading'));
  const age = Date.now() - q.fl; let ps = rpad(fp(q.price), k.pw);
  ps = age < 800 && q.fd ? bgf(q.fd > 0 ? [24, 66, 46] : [84, 34, 38], BD(tc(q.fd > 0 ? 'ok' : 'bad', ps)), q.fd > 0 ? 42 : 41) : tc('ink', ps);
  return selw((sel ? tc('lumen', '▸ ') : '  ') + BD(tc(sel ? 'lumen' : 'ink', pad(sym, k.sw))) + (k.nw ? pad(tc('mute', clip(NAMES[sym] || '', k.nw)), k.nw + 1) : '') + ps + ' ' + rpad(fchg(q.chg), k.cw) + ' ' + (k.sp > 3 ? spark(q.spark, k.sp) : ''));
}
function listWin(id, n, rows) {
  let sel = Math.max(0, Math.min(TS.sel[id] || 0, n - 1)); TS.sel[id] = sel;
  let top = TS.top[id] || 0; if (sel < top) top = sel; if (sel >= top + rows) top = sel - rows + 1; top = Math.max(0, Math.min(top, Math.max(0, n - rows))); TS.top[id] = top;
  return { sel, top };
}
function qlist(id, syms, iw, ih, foc) {
  const L = [qhead(iw)], rows = Math.max(0, ih - 1), w = listWin(id, syms.length, rows);
  syms.slice(w.top, w.top + rows).forEach((s, i) => L.push(qrow(s, iw, foc && w.top + i === w.sel)));
  return L;
}
const mkQ = (t, grp) => ({ t, items: () => TG[grp], right: () => srcTag(grp), draw: (iw, ih, foc, id) => qlist(id, TG[grp], iw, ih, foc) });
const moversList = () => Object.keys(TQ).map(k => TQ[k]).filter(q => q.chg != null && q.price != null).sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg)).slice(0, 14).map(q => q.sym);

/* ---------- heatmap ---------- */
function heatItems(scope) {
  const g = scope === 'c' ? ['crypto'] : scope === 'e' ? ['indices', 'stocks', 'nse'] : ['crypto', 'indices', 'stocks', 'nse', 'forex'];
  return [].concat.apply([], g.map(k => TG[k])).filter(s => TQ[s] && TQ[s].price != null);
}
const heatColor = c => { const t = Math.min(1, Math.abs(c || 0) / 4); return (c || 0) >= 0 ? mixc([24, 36, 33], [36, 140, 88], t) : mixc([40, 29, 31], [176, 62, 66], t); };
function heat(scope, iw, ih) {
  const items = heatItems(scope); if (!items.length) return [tc('mute', sp() + ' waiting for quotes…')];
  const th = ih >= 7 ? 3 : 1, cols = Math.max(1, Math.floor((iw + 1) / 14)), tw = Math.max(6, Math.floor((iw - (cols - 1)) / cols)), rowsN = Math.max(1, Math.floor((ih + 1) / (th + 1)));
  const sel = items.slice(0, cols * rowsN), L = [];
  for (let r = 0; r < Math.ceil(sel.length / cols); r++) {
    const rowT = sel.slice(r * cols, r * cols + cols);
    for (let k = 0; k < th; k++) {
      L.push(rowT.map(s => {
        const q = TQ[s], al = (q.chg || 0) >= 0 ? 42 : 41, txt = th === 1 ? BD(tc('lumen', clip(s, tw - 9))) + ' ' + tc('lumen', (q.chg >= 0 ? '+' : '') + (q.chg == null ? '—' : q.chg.toFixed(2) + '%'))
          : k === 0 ? BD(tc('lumen', clip(s, tw - 1))) : k === 1 ? tc('ink', clip(fp(q.price), tw - 1)) : BD(tc('lumen', q.chg == null ? '—' : (q.chg >= 0 ? '▲ +' : '▼ ') + q.chg.toFixed(2) + '%'));
        return bgf(heatColor(q.chg), ctr(txt, tw), al);
      }).join(' '));
    }
    if (r < Math.ceil(sel.length / cols) - 1) L.push('');
  }
  return L;
}

/* ---------- sessions ---------- */
const tzf = {};
function exchNow(tz) {
  const f = tzf[tz] || (tzf[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })), p = {};
  f.formatToParts(new Date()).forEach(x => p[x.type] = x.value); return { wd: p.weekday, h: (+p.hour) % 24, m: +p.minute };
}
function mstate(e) {
  const t = exchNow(e[1]), m = t.h * 60 + t.m, WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], di = Math.max(0, WD.indexOf(t.wd)), wk = di < 5, open = wk && m >= e[2] && m < e[3];
  let mins; if (open) mins = e[3] - m; else { let d = 0; if (!(wk && m < e[2])) { d = 1; let nd = (di + 1) % 7; while (nd >= 5) { d++; nd = (nd + 1) % 7; } } mins = d * 1440 + e[2] - m; }
  return { open, mins, clock: String(t.h).padStart(2, '0') + ':' + String(t.m).padStart(2, '0'), prog: open ? (m - e[2]) / (e[3] - e[2]) : 0 };
}

/* ---------- portfolio ---------- */
function pfRows() {
  if (Date.now() - TS.pfC.t < 2000) return TS.pfC.rows;
  const pf = readJSON(F.pf, {});
  TS.pfC = { t: Date.now(), rows: Object.keys(pf).map(s => { const p = pf[s], q = TQ[s], px = q && q.price, v = px != null ? px * p.qty : null, c = p.cost * p.qty; return { sym: s, qty: p.qty, cost: p.cost, px, v, c, pl: v != null && c ? (v - c) / c * 100 : null }; }) };
  return TS.pfC.rows;
}

/* ---------- panels ---------- */
const PN = {};
PN.crypto = mkQ('CRYPTO', 'crypto'); PN.forex = mkQ('FOREX', 'forex'); PN.stocks = mkQ('US EQUITIES', 'stocks'); PN.indices = mkQ('INDICES', 'indices'); PN.nse = mkQ('NAIROBI · NSE', 'nse');
PN.movers = { t: 'TOP MOVERS', items: moversList, right: () => tc('mute', 'by |change|'), draw: (iw, ih, foc, id) => { const l = moversList(); return l.length ? qlist(id, l, iw, ih, foc) : [tc('mute', sp() + ' waiting for quotes…')]; } };
PN.news = {
  t: 'HEADLINES', news: true, items: () => TD.news, right: () => srcTag('news'),
  draw(iw, ih, foc, id) {
    const N = TD.news; if (!N.length) return [tc('mute', sp() + ' gathering headlines…')].concat([0, 1, 2, 3].map(k => skel(TS.tick, k)));
    const det = ih >= 8 ? 3 : 0, rows = ih - det, w = listWin(id, N.length, rows), L = [];
    N.slice(w.top, w.top + rows).forEach((n, i) => {
      const on = foc && w.top + i === w.sel, t = '  ' + tc('mute', rpad(ageStr(n.ts), 4)) + ' ' + tc('acc', '◆') + ' ' + (on ? BD(tc('lumen', n.t)) : tc('ink', n.t));
      L.push(on ? bgf(SELBG, pad(clip(t, iw), iw), 100) : t);
    });
    if (det) { while (L.length < rows) L.push(''); const n = N[w.sel]; L.push(tc('rim', '─'.repeat(iw)), BD(tc('lumen', clip(n.t, iw))), tc('mute', clip(n.s + ' · ' + new Date(n.ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + (n.u ? '   ·   o = open in browser' : ''), iw))); }
    return L;
  }
};
PN.fng = {
  t: 'MARKET MOOD', right: () => srcTag('fng'),
  draw(iw) {
    const L = [tc('mute', 'CRYPTO FEAR & GREED')], f = TD.fng, n = Math.max(10, iw - 1);
    if (!f) L.push(tc('mute', sp() + ' loading'));
    else {
      const pos = Math.round(f.v / 100 * (n - 1)); let g = '';
      for (let i = 0; i < n; i++) { const t = i / (n - 1); g += i === pos ? BD(tc('lumen', '◆')) : rgbf(t < .5 ? mixc(TH.bad, TH.warn, t * 2) : mixc(TH.warn, TH.ok, (t - .5) * 2), '━', t < .5 ? 'bad' : 'ok'); }
      const col = f.v < 40 ? 'bad' : f.v > 60 ? 'ok' : 'warn'; L.push(g, BD(tc(col, String(f.v))) + '  ' + tc(col, f.c) + tc('mute', '    0 fear · 100 greed'));
    }
    const qs = Object.keys(TQ).map(k => TQ[k]).filter(q => q.chg != null), up = qs.filter(q => q.chg >= 0).length, dn = qs.length - up;
    L.push('', tc('mute', 'BREADTH · ' + qs.length + ' symbols'));
    if (qs.length) { const uw = Math.round(up / qs.length * n); L.push(tc('ok', '█'.repeat(uw)) + tc('bad', '█'.repeat(n - uw))); } else L.push(tc('mute', '·'.repeat(n)));
    L.push(tc('ok', '▲ ' + up + ' up') + '    ' + tc('bad', '▼ ' + dn + ' down')); return L;
  }
};
PN.sess = {
  t: 'MARKET SESSIONS', right: () => tc('mute', 'exchange local time'),
  draw(iw) {
    const L = [];
    EXCH.forEach(e => {
      const s = mstate(e), n = 8, k = Math.round(s.prog * n), bar = iw >= 56 ? (s.open ? tc('ok', '▰'.repeat(k)) + tc('rim', '▱'.repeat(n - k)) : tc('rim', '▱'.repeat(n))) + ' ' : '';
      L.push((s.open ? tc('ok', '●') : tc('mute', '○')) + ' ' + BD(tc(s.open ? 'ink' : 'silver', pad(e[0], 16))) + tc('mute', s.clock) + '  ' + (s.open ? tc('ok', 'OPEN  ') : tc('mute', 'CLOSED')) + ' ' + bar + tc('mute', (s.open ? 'closes ' : 'opens ') + dur(s.mins)));
    });
    L.push(tc('ok', '●') + ' ' + BD(tc('ink', pad('Crypto 24/7', 16))) + tc('mute', new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + '  ' + tc('ok', 'OPEN')); return L;
  }
};
PN.heat = { t: 'MARKET HEATMAP', right: () => tc('mute', 'colour = 24h change'), draw: (iw, ih) => heat('a', iw, ih) };
PN.heatc = { t: 'CRYPTO HEATMAP', draw: (iw, ih) => heat('c', iw, ih) };
PN.heate = { t: 'EQUITY HEATMAP', draw: (iw, ih) => heat('e', iw, ih) };
PN.fxm = {
  t: 'CROSS RATES', right: () => tc('mute', '1 row = x column'),
  draw(iw) {
    const g = s => TQ[s] && TQ[s].price, u = { USD: 1, EUR: g('EUR/USD'), GBP: g('GBP/USD'), JPY: g('USD/JPY') ? 1 / g('USD/JPY') : null, KES: g('USD/KES') ? 1 / g('USD/KES') : null }, cs = Object.keys(u);
    if (cs.some(k => !u[k])) return [tc('mute', sp() + ' waiting for forex quotes…')];
    const cw = Math.max(9, Math.min(12, Math.floor((iw - 5) / cs.length))), L = [tc('mute', pad('', 5) + cs.map(c => rpad(c, cw)).join(''))];
    cs.forEach(r => L.push(BD(tc('silver', pad(r, 5))) + cs.map(c => r === c ? tc('rim', rpad('—', cw)) : tc('ink', rpad(fp(u[r] / u[c]), cw))).join(''))); return L;
  }
};
PN.pf = {
  t: 'PORTFOLIO', items: () => pfRows().map(r => r.sym), right: () => tc('mute', 'local · ~/.asax'),
  draw(iw, ih, foc, id) {
    const R = pfRows(); if (!R.length) return [tc('mute', 'No positions yet.'), '', tc('ink', 'Add one from the command bar:'), '  ' + tc('lumen', ': pf add BTC 0.5 60000'), tc('mute', '  symbol · quantity · cost per unit')];
    const tv = R.reduce((s, r) => s + (r.v || 0), 0), tcst = R.reduce((s, r) => s + r.c, 0), d = tv - tcst, PAL = ['acc', 'ok', 'warn', 'lumen', 'silver', 'bad'];
    const L = [BD(tc('lumen', 'VALUE ' + num(tv))) + '   ' + fchg(tcst ? d / tcst * 100 : null) + tc('mute', '   P/L ') + tc(d >= 0 ? 'ok' : 'bad', (d >= 0 ? '+' : '') + num(d))];
    let bar = '', used = 0; const bw = iw - 1; R.forEach((r, i) => { const w = i === R.length - 1 ? bw - used : Math.round((tv ? (r.v || 0) / tv : 0) * bw); used += Math.max(0, w); bar += cf(PAL[i % 6], '█'.repeat(Math.max(0, w)), .1); });
    L.push(bar, tc('mute', R.map((r, i) => '').join('')) + R.slice(0, 6).map((r, i) => tc(PAL[i % 6], '■') + ' ' + tc('ink', r.sym) + tc('mute', ' ' + (tv ? Math.round((r.v || 0) / tv * 100) : 0) + '%')).join('   '), '');
    const full = iw >= 68;
    L.push(tc('mute', '  ' + pad('SYMBOL', 8) + (full ? rpad('QTY', 10) + rpad('COST', 11) : '') + rpad('LAST', 11) + rpad('VALUE', 13) + rpad('P/L', 10)));
    const rows = Math.max(0, ih - L.length), w = listWin(id, R.length, rows);
    R.slice(w.top, w.top + rows).forEach((r, i) => {
      const on = foc && w.top + i === w.sel, l = (on ? tc('lumen', '▸ ') : '  ') + BD(tc(on ? 'lumen' : 'ink', pad(r.sym, 8))) + (full ? tc('ink', rpad(num(r.qty, 4), 10)) + tc('mute', rpad(num(r.cost), 11)) : '') + tc('ink', rpad(fp(r.px), 11)) + tc('ink', rpad(r.v == null ? '-' : num(r.v), 13)) + rpad(fchg(r.pl), 10);
      L.push(on ? bgf(SELBG, pad(clip(l, iw), iw), 100) : l);
    });
    return L;
  }
};
PN.jr = {
  t: 'OMNI JOURNAL', right: () => srcTag('jr'),
  draw(iw, ih) {
    if (!ses()) return [tc('mute', 'Guest mode'), tc('ink', 'Sign in to see your trade journal,'), tc('ink', 'Kian balance and ASAX PAY.'), '', '  ' + tc('lumen', 'asax login')];
    const T = TD.jr; if (!T) return [tc('mute', sp() + ' loading journal…')];
    const cl = T.filter(x => x.Status === 'closed'), w = cl.filter(x => +x.PnL > 0), tot = cl.reduce((s, x) => s + (+x.PnL || 0), 0);
    const L = [tc('mute', 'closed ') + BD(String(cl.length)) + tc('mute', '  open ') + BD(String(T.length - cl.length)) + tc('mute', '  win ') + BD(cl.length ? Math.round(w.length / cl.length * 100) + '%' : '-') + tc('mute', '  net ') + BD(tc(tot >= 0 ? 'ok' : 'bad', (tot >= 0 ? '+' : '') + num(tot))), tc('mute', pad('SYMBOL', 10) + pad('SIDE', 7) + rpad('ENTRY', 12) + rpad('P/L', 12) + '  STATUS')];
    T.slice(-Math.max(1, ih - 2)).reverse().forEach(x => L.push(BD(pad(x.Symbol || '-', 10)) + tc(x.Side === 'long' ? 'ok' : 'bad', pad(x.Side || '', 7)) + rpad(num(x.Entry), 12) + tc(+x.PnL >= 0 ? 'ok' : 'bad', rpad(x.Status === 'closed' ? num(x.PnL) : '—', 12)) + '  ' + tc(x.Status === 'closed' ? 'mute' : 'warn', x.Status || '')));
    if (!T.length) L.push(tc('mute', 'No trades yet — journal long BTC 0.1 83000'));
    return L;
  }
};
PN.sys = {
  t: 'ASAX CLOUD', right: () => tc('mute', 'status'),
  draw() {
    const s = ses(), u = (s && s.user) || {}, L = [];
    if (!TS.dev) TS.dev = deviceId();
    L.push(tc('mute', pad('USER', 8)) + (s ? tc('ok', '● ') + BD(tc('ink', u.name || u.code || 'signed in')) + tc('mute', u.role ? ' · ' + u.role : '') : tc('warn', '○ guest') + tc('mute', '  run: login')));
    if (s) L.push(tc('mute', pad('KIAN', 8)) + (TD.kian ? BD(tc('ok', 'KES ' + num(TD.kian.bal))) + tc('mute', '  streak ' + TD.kian.n + (TD.kian.done ? ' ✔' : '')) : tc('mute', sp() + ' loading')));
    L.push(tc('mute', pad('DEVICE', 8)) + tc('ink', TS.dev.slice(0, 18)) + tc('mute', '  Sentinel'), tc('mute', pad('RUNTIME', 8)) + tc('ink', 'node ' + process.version + ' · CLI v' + VERSION), '', tc('mute', 'FEEDS'));
    Object.keys(S).forEach(k => { const x = S[k]; L.push(' ' + (x.ok == null ? tc('mute', sp()) : x.ok ? tc('ok', '●') : tc('bad', '○')) + ' ' + pad(tc('ink', k), 9) + tc('mute', x.ok == null ? 'connecting' : rpad(x.ms + 'ms', 7) + '   ' + Math.round((Date.now() - x.t) / 1000) + 's ago')); });
    return L;
  }
};

/* ---------- detail view panels ---------- */
const paintCell = (k, text) => { if (k === ' ') return text; const p = k.split('|'); return cf(p[0], text, +p[1]); };
function rowStr(cells, pw, fallback) {
  let out = '', prev = null, buf = '';
  for (let x = 0; x < pw; x++) {
    let c = cells[x]; if (!c && fallback) c = fallback; const k = c ? c[1] + '|' + (c[2] || 0) : ' ';
    if (k !== prev) { if (buf) out += paintCell(prev, buf); buf = ''; prev = k; } buf += c ? c[0] : ' ';
  }
  return out + (buf ? paintCell(prev, buf) : '');
}
const tlab = (t, k) => { const d = new Date(t); return /m|H/.test(k) ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }); };
function chartLines(D, iw, ih) {
  const B = D.bars, T = TFS[D.tf], q = TQ[D.sym], lb = B[B.length - 1];
  const px = q && q.price != null ? q.price : lb.c, chg = q && q.chg != null ? q.chg : (B[0].o ? (lb.c - B[0].o) / B[0].o * 100 : null);
  const yw = 11, ph = Math.max(4, ih - 5), pw = Math.max(10, iw - yw - 1), vis = B.slice(-pw), off = pw - vis.length;
  let mn = Math.min.apply(null, vis.map(b => b.l)), mx = Math.max.apply(null, vis.map(b => b.h)); mn = Math.min(mn, px); mx = Math.max(mx, px);
  const rg = (mx - mn) || Math.abs(mx) * .01 || 1; mn -= rg * .04; mx += rg * .04;
  const N = ph * 2, hy = p => Math.max(0, Math.min(N - 1, Math.round((mx - p) / (mx - mn) * (N - 1)))), upAll = lb.c >= vis[0].o;
  const G = Array.from({ length: ph }, () => []);
  if (D.mode === 'c') vis.forEach((b, i) => {
    const x = off + i, key = b.c >= b.o ? 'ok' : 'bad', hh = hy(b.h), ll = hy(b.l), bt = hy(Math.max(b.o, b.c)), bb = hy(Math.min(b.o, b.c));
    for (let r = 0; r < ph; r++) { const a = 2 * r, c2 = a + 1, bA = a >= bt && a <= bb, bB = c2 >= bt && c2 <= bb, wk = (a >= hh && a <= ll) || (c2 >= hh && c2 <= ll), ch = bA && bB ? '█' : bA ? '▀' : bB ? '▄' : wk ? '│' : null; if (ch) G[r][x] = [ch, key, ch === '│' ? .2 : 0]; }
  });
  else vis.forEach((b, i) => {
    const x = off + i, lv = Math.max(0, Math.min(ph * 8, Math.round((b.c - mn) / (mx - mn) * ph * 8))), key = upAll ? 'ok' : 'bad';
    for (let r = 0; r < ph; r++) { const f = Math.max(0, Math.min(8, lv - (ph - 1 - r) * 8)); if (f > 0) G[r][x] = [f >= 8 ? '█' : '▁▂▃▄▅▆▇'[f - 1], key, f >= 8 ? .6 : 0]; }
  });
  const lr = Math.floor(hy(px) / 2), step = Math.max(1, Math.round(ph / 5)), yl = r => mx - (r * 2 + .5) / (N - 1) * (mx - mn), L = [];
  L.push(BD(tc('lumen', D.sym)) + tc('mute', ' ' + (NAMES[D.sym] || '')) + '   ' + BD(tc('ink', fp(px))) + '  ' + fchg(chg) + tc('mute', '    O ') + tc('ink', fp(lb.o)) + tc('mute', ' H ') + tc('ink', fp(lb.h)) + tc('mute', ' L ') + tc('ink', fp(lb.l)) + tc('mute', ' C ') + tc('ink', fp(lb.c)) + tc('mute', '  V ') + tc('ink', fv(lb.v)));
  for (let r = 0; r < ph; r++) {
    const lab = r === lr ? bgf(px >= lb.o ? [28, 74, 52] : [92, 38, 42], BD(tc('lumen', rpad(fp(px), yw - 1))), px >= lb.o ? 42 : 41) + ' ' : r % step === 0 ? tc('mute', rpad(fp(yl(r)), yw - 1)) + ' ' : ' '.repeat(yw);
    L.push(lab.replace(/ $/, '') + tc('rim', '│') + rowStr(G[r], pw, r === lr ? ['┈', 'mute', .3] : null));
  }
  const vmx = Math.max.apply(null, vis.map(b => b.v)) || 1, V = [[], [], []];
  vis.forEach((b, i) => { const x = off + i, lv = Math.round(b.v / vmx * 24), key = b.c >= b.o ? 'ok' : 'bad'; for (let r = 0; r < 3; r++) { const f = Math.max(0, Math.min(8, lv - (2 - r) * 8)); if (f > 0) V[r][x] = [f >= 8 ? '█' : '▁▂▃▄▅▆▇'[f - 1], key, .45]; } });
  for (let r = 0; r < 3; r++) L.push(tc('mute', rpad(r === 0 ? 'VOL ' + fv(vmx) : '', yw - 1)) + ' ' + tc('rim', '│').replace(/^/, '') .slice(0, 0) + tc('rim', '│') + rowStr(V[r], pw));
  const xl = ' '.repeat(pw).split(''), put = (s, at) => { for (let i = 0; i < s.length; i++) if (at + i >= 0 && at + i < pw) xl[at + i] = s[i]; };
  put(tlab(vis[0].t, T.k), off); const e = tlab(vis[vis.length - 1].t, T.k); put(e, pw - e.length);
  if (pw > 56) { const m = tlab(vis[Math.floor(vis.length / 2)].t, T.k); put(m, Math.floor((off + pw - m.length) / 2)); }
  L.push(' '.repeat(yw) + tc('mute', xl.join(''))); return L;
}
PN.chart = {
  t: () => TS.det ? TS.det.sym + ' · ' + TFS[TS.det.tf].k + ' · ' + (TS.det.mode === 'c' ? 'candles' : 'line') : 'CHART', right: () => TS.det && TS.det.kind ? tc('mute', TS.det.kind === 'crypto' ? 'Binance' : 'Yahoo Finance') : '',
  draw(iw, ih) {
    const D = TS.det; if (!D) return [];
    if (D.err) return [tc('bad', '✖ ' + D.err), '', tc('mute', 'Type  :  to open another symbol, or press Esc to go back')];
    if (!D.bars) return [tc('mute', sp() + ' fetching ' + D.sym + ' ' + TFS[D.tf].k + ' candles…'), ''].concat([0, 1, 2, 3, 4, 5].map(k => skel(TS.tick, k)));
    return chartLines(D, iw, ih);
  }
};
PN.stats = {
  t: 'ANALYSIS', right: () => TS.det ? tc('mute', TFS[TS.det.tf].k + ' window') : '',
  draw(iw) {
    const D = TS.det; if (!D || !D.bars) return [tc('mute', sp() + ' waiting for candles…')];
    const B = D.bars, c = B.map(b => b.c), q = TQ[D.sym] || {}, px = q.price != null ? q.price : c[c.length - 1];
    const s20 = sma(c, 20), s50 = sma(c, 50), r = rsi(c), hi = Math.max.apply(null, B.map(b => b.h)), lo = Math.min.apply(null, B.map(b => b.l)), av = B.reduce((s, b) => s + b.v, 0) / B.length;
    const kv = (k, v) => tc('mute', pad(k, 9)) + v, rel = m => m == null ? tc('mute', '—') : tc(px >= m ? 'ok' : 'bad', fp(m) + (px >= m ? '  ▲' : '  ▼'));
    let sig = 'NEUTRAL', sk = 'warn'; if (r != null) { if (r >= 70) { sig = 'OVERBOUGHT'; sk = 'bad'; } else if (r <= 30) { sig = 'OVERSOLD'; sk = 'ok'; } }
    if (s20 && s50) { if (px > s20 && s20 > s50) { sig = 'BULLISH TREND'; sk = 'ok'; } else if (px < s20 && s20 < s50) { sig = 'BEARISH TREND'; sk = 'bad'; } }
    const bw = Math.max(8, iw - 2), pos = hi > lo ? Math.max(0, Math.min(bw - 1, Math.round((px - lo) / (hi - lo) * (bw - 1)))) : 0, rp = r == null ? 0 : Math.round(r / 100 * (bw - 1));
    let rb = '', pb = ''; for (let i = 0; i < bw; i++) { rb += i === rp ? BD(tc('lumen', '◆')) : rgbf(mixc(TH.ok, TH.bad, i / (bw - 1)), '━', i < bw / 2 ? 'ok' : 'bad'); pb += i === pos ? BD(tc('lumen', '◆')) : tc('rim', '━'); }
    return [kv('LAST', BD(tc('lumen', fp(px)))), kv('CHANGE', fchg(q.chg)), kv('DAY HI', tc('ink', fp(q.hi))), kv('DAY LO', tc('ink', fp(q.lo))), kv('VOLUME', tc('ink', fv(q.vol))), '',
      kv('SMA 20', rel(s20)), kv('SMA 50', rel(s50)), kv('RSI 14', r == null ? tc('mute', '—') : BD(tc(r >= 70 ? 'bad' : r <= 30 ? 'ok' : 'ink', r.toFixed(1)))), rb, '',
      kv('WIN HI', tc('ink', fp(hi))), kv('WIN LO', tc('ink', fp(lo))), pb, kv('AVG VOL', tc('ink', fv(av))), '', kv('SIGNAL', BD(tc(sk, sig))), tc('mute', 'indicators only · not advice')];
  }
};
PN.book = {
  t: 'ORDER BOOK', right: () => tc('mute', 'Binance · live'),
  draw(iw, ih) {
    const D = TS.det; if (!D || !D.book) return [tc('mute', sp() + ' loading depth…')];
    const n = Math.max(2, Math.floor((ih - 2) / 2)), A = D.book.a.slice(0, n).reverse(), Bd = D.book.b.slice(0, n), mxq = Math.max.apply(null, A.concat(Bd).map(x => x[1])) || 1, bw = Math.max(0, iw - 22);
    const row = (x, k) => tc(k, rpad(fp(x[0]), 11)) + tc('ink', rpad(x[1] >= 100 ? num(x[1], 0) : num(x[1], 4), 9)) + ' ' + cf(k, '█'.repeat(Math.max(1, Math.round(x[1] / mxq * bw))), .35);
    const sa = D.book.a.reduce((s, x) => s + x[1], 0), sb = D.book.b.reduce((s, x) => s + x[1], 0), im = sa + sb ? sb / (sa + sb) : .5, spr = D.book.a[0] && D.book.b[0] ? D.book.a[0][0] - D.book.b[0][0] : 0;
    return A.map(x => row(x, 'bad')).concat([tc('rim', '── ') + tc('mute', 'spread ') + tc('ink', fp(spr)) + tc('mute', '   bids ') + tc(im >= .5 ? 'ok' : 'bad', Math.round(im * 100) + '%')], Bd.map(x => row(x, 'ok')));
  }
};

/* ---------- layout ---------- */
function layoutFor(v, W) {
  const wide = W >= 128, D = TS.det, cr = D && D.kind === 'crypto';
  const Ls = {
    1: wide ? [[.35, [['crypto', .58], ['forex', .42]]], [.32, [['indices', .2], ['stocks', .27], ['nse', .2], ['sess', .33]]], [.33, [['fng', .22], ['movers', .3], ['news', .48]]]]
      : [[.5, [['crypto', .5], ['forex', .25], ['sess', .25]]], [.5, [['indices', .2], ['stocks', .25], ['movers', .2], ['news', .35]]]],
    2: [[.62, [['crypto', .62], ['heatc', .38]]], [.38, [['fng', .32], ['news', .68]]]],
    3: [[.6, [['indices', .25], ['stocks', .4], ['nse', .35]]], [.4, [['sess', .38], ['heate', .62]]]],
    4: [[.6, [['forex', .45], ['fxm', .55]]], [.4, [['sess', .32], ['news', .68]]]],
    5: [[1, [['heat', 1]]]],
    6: [[.62, [['news', 1]]], [.38, [['fng', .3], ['sess', .3], ['sys', .4]]]],
    7: [[.55, [['pf', .6], ['jr', .4]]], [.45, [['sys', .45], ['sess', .3], ['fng', .25]]]],
    8: [[.72, [['chart', 1]]], [.28, cr ? [['stats', .5], ['book', .5]] : [['stats', .62], ['sess', .38]]]]
  };
  let cols = Ls[v] || Ls[1];
  if (W < 100 && cols.length > 1) cols = [[1, cols[0][1]]];
  return cols;
}
const panelIds = W => [].concat.apply([], layoutFor(TS.view, W).map(c => c[1].map(p => p[0])));
function bodyLines(W, BH) {
  const cols = layoutFor(TS.view, W), usable = W - (cols.length - 1), ids = panelIds(W);
  if (ids.indexOf(TS.fid) < 0) TS.fid = ids.filter(i => PN[i].items)[0] || ids[0];
  let used = 0;
  const blocks = cols.map((c, ci) => {
    const w = ci === cols.length - 1 ? usable - used : Math.floor(usable * c[0]); used += w;
    let hu = 0, lines = [];
    c[1].forEach((p, pi) => {
      const h = pi === c[1].length - 1 ? Math.max(3, BH - hu) : Math.max(4, Math.floor(BH * p[1])); hu += h;
      const P = PN[p[0]], foc = TS.fid === p[0], t = typeof P.t === 'function' ? P.t() : P.t, iw = w - 4, ih = Math.max(0, h - 2);
      let body = []; try { body = P.draw(iw, ih, foc, p[0]) || []; } catch (e) { body = [tc('bad', 'panel error: ' + e.message)]; }
      lines = lines.concat(panelRaw(t, P.right ? P.right() : '', body, w, h, foc));
    });
    lines = lines.slice(0, BH); while (lines.length < BH) lines.push(' '.repeat(w));
    return { w, lines };
  });
  const out = []; for (let r = 0; r < BH; r++) out.push(blocks.map(b => b.lines[r]).join(' '));
  return out;
}

/* ---------- chrome: header, tape, tabs, command bar ---------- */
function toastStr() {
  const t = TS.toast; if (!t) return ''; const a = Date.now() - t.t; if (a > 3200) { TS.toast = null; return ''; }
  const e = a < 260 ? 1 - Math.pow(1 - a / 260, 3) : a > 2940 ? Math.max(0, 1 - (a - 2940) / 260) : 1, full = ' ● ' + t.m + ' ', n = Math.max(3, Math.round(full.length * e));
  return bgf([30, 33, 42], tc(t.k, full.slice(0, n)), 100);
}
function headerLine(W) {
  const s = ses(), u = (s && s.user) || {}, live = Object.keys(S).some(k => S[k].ok && Date.now() - S[k].t < 45000);
  const brand = NC ? ' ASAX ' : TC24 ? '\x1b[48;2;244;246;251m\x1b[38;2;12;13;16m\x1b[1m ASAX \x1b[0m' : inv(' ASAX ');
  const left = ' ' + brand + ' ' + BD(tc('lumen', 'FINANCE')) + tc('mute', '  terminal v' + VERSION);
  const d = new Date(), tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Africa/Nairobi' ? ' EAT' : ''; } catch (e) { return ''; } })();
  const right = (live ? tc('ok', '● LIVE') : tc('warn', '○ OFFLINE')) + tc('mute', '   ') + (s ? tc('ok', '●') + ' ' + tc('ink', String(u.name || u.code || 'user').split(' ')[0]) + tc('mute', u.role ? ' · ' + u.role : '') : tc('mute', '○ guest')) + tc('mute', '   ') + tc('silver', d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }) + '  ') + BD(tc('lumen', d.toLocaleTimeString('en-GB'))) + tc('mute', tz) + ' ';
  let mid = toastStr(); const free = W - vlen(left) - vlen(right) - vlen(mid);
  if (free < 2) mid = ''; const g1 = mid ? Math.floor((W - vlen(left) - vlen(right) - vlen(mid)) / 2) : 0;
  return left + ' '.repeat(Math.max(0, mid ? g1 : W - vlen(left) - vlen(right))) + mid + ' '.repeat(Math.max(0, mid ? W - vlen(left) - vlen(right) - vlen(mid) - g1 : 0)) + right;
}
function tapeLine(W) {
  const n = Date.now();
  if (n - TS.tape.t > 1000) {
    const a = [], put = (t, k, b) => { for (const ch of t) a.push([ch, k, b]); };
    [].concat(TG.crypto, TG.indices, TG.stocks, TG.forex, TG.nse).forEach(s => { const q = TQ[s]; if (!q || q.price == null) return; put(s, 'lumen', 1); put(' ' + fp(q.price) + ' ', 'ink'); if (q.chg != null) put((q.chg >= 0 ? '▲' : '▼') + Math.abs(q.chg).toFixed(2) + '%', q.chg >= 0 ? 'ok' : 'bad'); put('   ·   ', 'rim'); });
    TS.tape = { t: n, a };
  }
  const a = TS.tape.a; if (!a.length) return ' ' + tc('mute', sp() + ' connecting to market feeds…');
  const off = Math.floor(TS.tick / 2); let s = '', last = null, buf = '';
  const flush = () => { if (!buf) return; const p = last.split('|'); s += p[1] === '1' ? BD(tc(p[0], buf)) : tc(p[0], buf); buf = ''; };
  for (let i = 0; i < W; i++) { const e = a[(off + i) % a.length], edge = i < 4 || i > W - 5, k = (edge ? 'mute' : e[1]) + '|' + (!edge && e[2] ? 1 : 0); if (k !== last) { flush(); last = k; } buf += e[0]; }
  flush(); return s;
}
function tabLine(W) {
  let l = ' ';
  Object.keys(VN).forEach(k => { const on = +k === TS.view, t = ' ' + k + ' ' + VN[k] + ' '; l += (on ? bgf([40, 44, 56], BD(tc('lumen', t)), 100) : tc('mute', t)) + ' '; });
  if (TS.view === 8 && TS.det) l += bgf([40, 44, 56], BD(tc('lumen', ' ⌕ ' + TS.det.sym + ' ')), 100);
  const R = tc('mute', 'refresh ' + cfg.refreshSec + 's '); return pad(clip(l, W - vlen(R)), W - vlen(R)) + R;
}
function cmdLine(W) {
  if (TS.cmd !== null) return ' ' + (NC ? 'ASAX' : TC24 ? '\x1b[48;2;244;246;251m\x1b[38;2;12;13;16m\x1b[1m ASAX \x1b[0m' : inv(' ASAX ')) + ' ' + tc('mute', '❯ ') + BD(tc('lumen', TS.cmd)) + (Math.floor(TS.tick / 5) % 2 ? tc('lumen', '▏') : ' ') + tc('mute', '   Enter go · Esc cancel · BTC · NVDA · EUR/USD · SCOM.NR · crypto · news · pf · help');
  return ' ' + tc('lumen', 'ASAX') + ' ' + tc('mute', '❯ press ') + BD(tc('lumen', ':')) + tc('mute', ' and type a symbol (BTC, NVDA, EUR/USD, SCOM.NR) or a view (crypto, forex, heat, news, pf)');
}
function hintLine(W) {
  const k = (a, b) => BD(tc('ink', a)) + tc('mute', ' ' + b), sep = tc('rim', '  ·  ');
  const L = TS.view === 8 ? [k('←→', 'timeframe'), k('c', 'candles/line'), k('r', 'reload'), k('Esc', 'back'), k(':', 'symbol'), k('?', 'help'), k('q', 'quit')] : [k('↑↓', 'select'), k('Tab', 'panel'), k('←→', 'view'), k('1-7', 'jump'), k('Enter', 'chart'), k('o', 'open news'), k(':', 'command'), k('?', 'help'), k('q', 'quit')];
  const R = tc('mute', 'powered by ') + grad('ASAX CLOUD') + ' ', l = ' ' + L.join(sep); return pad(clip(l, W - vlen(R)), W - vlen(R)) + R;
}
function helpBody(W, BH) {
  const K = (a, b) => '  ' + BD(tc('lumen', pad(a, 14))) + tc('ink', b);
  const lines = [tc('acc', 'NAVIGATE'), K('1 … 7', 'jump to a view'), K('← →', 'previous / next view (timeframe inside a chart)'), K('Tab / Shift-Tab', 'move between panels (the lit rim is focus)'), K('↑ ↓  PgUp PgDn', 'select a row'), K('Enter', 'open the chart for the selected symbol'), K('Esc', 'back from a chart'), '',
    tc('acc', 'COMMAND BAR  (press :)'), K('BTC  NVDA', 'open any symbol — crypto, stock, index, NSE'), K('EUR/USD', 'forex pairs'), K('crypto forex heat news', 'switch view'), K('pf add BTC 0.5 60000', 'add / update a position'), K('pf rm BTC', 'remove a position'), K('refresh', 'reload every feed'), '',
    tc('acc', 'IN A CHART'), K('c', 'toggle candles / line'), K('r', 'reload candles'), K('o', 'open selected headline in your browser (news)'), '', tc('mute', '  Data: Binance · Yahoo Finance · open.er-api · CryptoCompare · alternative.me · your RSS feeds'), tc('mute', '  Press any key to close')];
  const w = Math.min(86, W - 4), h = Math.min(BH, lines.length + 2), box2 = panelRaw('KEYBOARD & COMMANDS', '', lines, w, h, true), m = Math.floor((W - w) / 2), top = Math.max(0, Math.floor((BH - h) / 2));
  const out = []; for (let r = 0; r < BH; r++) { const i = r - top; out.push(i >= 0 && i < box2.length ? ' '.repeat(m) + box2[i] + ' '.repeat(W - m - w) : ' '.repeat(W)); } return out;
}
function frame() {
  const o = process.stdout, W = Math.max(40, o.columns || 100), H = Math.max(10, o.rows || 30);
  if (W < 84 || H < 22) { const m = [tc('lumen', 'ASAX FINANCE'), tc('mute', 'Make the window bigger (at least 84×22) — now ' + W + '×' + H), tc('mute', 'q to quit')], out = []; for (let r = 0; r < H; r++) out.push(pad(clip(ctr(m[r - Math.floor(H / 2) + 1] || '', W), W), W)); return out; }
  const BH = H - 5, L = [headerLine(W), tapeLine(W), tabLine(W)].concat(TS.help ? helpBody(W, BH) : bodyLines(W, BH), [cmdLine(W), hintLine(W)]);
  return L.map(l => pad(clip(l, W), W));
}

/* ---------- input ---------- */
function runCmd(raw) {
  const s = raw.trim(); if (!s) return; const p = s.split(/\s+/), c = p[0].toLowerCase();
  const V = { overview: 1, home: 1, ov: 1, crypto: 2, equities: 3, stocks: 3, indices: 3, nse: 3, forex: 4, fx: 4, heat: 5, heatmap: 5, news: 6, pf: 7, portfolio: 7, journal: 7, account: 7 };
  if (['q', 'quit', 'exit'].includes(c)) return TS.quit();
  if (c === 'r' || c === 'refresh') { refreshAll(); return toast('Refreshing every feed'); }
  if (c === 'help' || c === '?') { TS.help = true; return; }
  if (c === 'pf' && p[1] === 'add') { if (!p[2] || !+p[3] || !+p[4]) return toast('usage: pf add SYM qty cost', 'bad'); const pf = readJSON(F.pf, {}); pf[p[2].toUpperCase()] = { qty: +p[3], cost: +p[4] }; writeJSON(F.pf, pf); TS.pfC.t = 0; fPf().catch(() => {}); setView(7); return toast('Saved ' + p[2].toUpperCase()); }
  if (c === 'pf' && (p[1] === 'rm' || p[1] === 'remove')) { const pf = readJSON(F.pf, {}); delete pf[(p[2] || '').toUpperCase()]; writeJSON(F.pf, pf); TS.pfC.t = 0; return toast('Removed ' + (p[2] || '').toUpperCase()); }
  if (V[c] && p.length === 1) return setView(V[c]);
  const sym = s.toUpperCase().replace(/\s+/g, '');
  if (/^[\^A-Z0-9.\/=\-]{1,14}$/.test(sym)) return openDetail(sym);
  toast('Unknown command: ' + s, 'bad');
}
function setView(v) { TS.view = v; const ids = panelIds(Math.max(40, process.stdout.columns || 100)); TS.fid = ids.filter(i => PN[i].items)[0] || ids[0]; }
function focusStep(d) { const ids = panelIds(Math.max(40, process.stdout.columns || 100)), i = ids.indexOf(TS.fid); TS.fid = ids[(i + d + ids.length) % ids.length]; }
function selStep(d) { const P = PN[TS.fid]; if (!P || !P.items) return; const n = P.items().length; if (!n) return; TS.sel[TS.fid] = Math.max(0, Math.min(n - 1, (TS.sel[TS.fid] || 0) + d)); }
function openLink() {
  const P = PN[TS.fid]; if (!P || !P.news) return toast('Select a headline first (Tab to the news panel)', 'warn');
  const n = TD.news[TS.sel[TS.fid] || 0]; if (!n || !n.u) return toast('No link for that headline', 'warn');
  try { const cp = require('child_process'), cmd = process.platform === 'darwin' ? ['open', [n.u]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', n.u]] : ['xdg-open', [n.u]]; cp.spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' }).on('error', () => toast('Could not open a browser', 'bad')).unref(); toast('Opening in your browser'); } catch (e) { toast('Could not open a browser', 'bad'); }
}
function refreshAll() { Object.keys(S).forEach(k => S[k].go && S[k].go()); if (TS.det) { TS.det.pxT = 0; loadBars(); } }
function tfStep(d) { const D = TS.det; if (!D) return; D.tf = (D.tf + d + TFS.length) % TFS.length; D.bars = null; loadBars(); toast('Timeframe ' + TFS[D.tf].k); }
function onTermKey(str, k) {
  k = k || {};
  if (k.ctrl && k.name === 'c') return TS.quit();
  if (TS.help) { TS.help = false; return; }
  if (TS.cmd !== null) {
    if (k.name === 'escape') TS.cmd = null;
    else if (k.name === 'return' || k.name === 'enter') { const c = TS.cmd; TS.cmd = null; runCmd(c); }
    else if (k.name === 'backspace') TS.cmd = TS.cmd.slice(0, -1);
    else if (str && !k.ctrl && !k.meta && str >= ' ') TS.cmd += str.replace(/[\x00-\x1f\x7f]/g, '');
    return;
  }
  const V = TS.view;
  if (str === 'q') return TS.quit();
  if (str === ':' || str === '/') { TS.cmd = ''; return; }
  if (str === '?') { TS.help = true; return; }
  if (str === 'r') { refreshAll(); return toast('Refreshing every feed'); }
  if (k.name === 'escape') { if (V === 8) setView(TS.prev || 1); return; }
  if (/^[1-7]$/.test(str || '')) return setView(+str);
  if (V === 8) { if (k.name === 'left') tfStep(-1); else if (k.name === 'right' || str === 't') tfStep(1); else if (str === 'c' && TS.det) { TS.det.mode = TS.det.mode === 'c' ? 'l' : 'c'; toast(TS.det.mode === 'c' ? 'Candles' : 'Line chart'); } return; }
  if (k.name === 'tab') return focusStep(k.shift ? -1 : 1);
  if (k.name === 'left') return setView(V <= 1 ? 7 : V - 1);
  if (k.name === 'right') return setView(V >= 7 ? 1 : V + 1);
  if (k.name === 'up' || str === 'k') return selStep(-1);
  if (k.name === 'down' || str === 'j') return selStep(1);
  if (k.name === 'pageup') return selStep(-6);
  if (k.name === 'pagedown') return selStep(6);
  if (k.name === 'home') return selStep(-1e6);
  if (k.name === 'end') return selStep(1e6);
  if (k.name === 'return' || k.name === 'enter') { const P = PN[TS.fid]; if (!P || !P.items) return; if (P.news) return openLink(); const it = P.items()[TS.sel[TS.fid] || 0]; if (it) openDetail(it); return; }
  if (str === 'o') return openLink();
}

/* ---------- boot animation ---------- */
async function boot(full) {
  const o = process.stdout, W = o.columns || 100, H = o.rows || 30;
  if (NC || process.env.ASAX_NO_INTRO || !TTY) return;
  const A = ['  █████╗ ███████╗ █████╗ ██╗  ██╗', ' ██╔══██╗██╔════╝██╔══██╗╚██╗██╔╝', ' ███████║███████╗███████║ ╚███╔╝ ', ' ██╔══██║╚════██║██╔══██║ ██╔██╗ ', ' ██║  ██║███████║██║  ██║██╔╝ ██╗', ' ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═╝  ╚═╝'];
  const top = Math.max(1, Math.floor((H - (A.length + (full ? 9 : 4))) / 2)), left = Math.max(1, Math.floor((W - 34) / 2)), put = (r, c, s) => o.write('\x1b[' + r + ';' + c + 'H' + s);
  o.write('\x1b[2J');
  const N = full ? 16 : 10;
  for (let f = 0; f <= N; f++) {
    const front = Math.round(f / N * 40);
    A.forEach((ln, r) => { let s = ''; [...ln].forEach((ch, i) => { s += i > front ? ' ' : (i > front - 2 && ch !== ' ') ? tc('lumen', ch) : rgbf(mixc(TH.lumen, TH.acc, i / 34), ch, 'silver'); }); put(top + r, left, s); });
    await sleep(26);
  }
  const sub = 'F I N A N C E   T E R M I N A L', sr = top + A.length + 1, sl = Math.max(1, Math.floor((W - sub.length) / 2));
  for (let k = 1; k <= sub.length; k += 2) { put(sr, sl, tc('silver', sub.slice(0, k))); await sleep(9); }
  put(sr, sl, tc('silver', sub));
  if (full) {
    const st = ['Linking ASAX CLOUD', 'Opening market feeds', 'Verifying device with Sentinel', 'Loading your workspace'];
    for (let i = 0; i < st.length; i++) {
      for (let k = 0; k < 3; k++) { put(sr + 2 + i, left + 2, tc('acc', FR[(k * 3 + i) % FR.length]) + ' ' + tc('silver', st[i])); await sleep(34); }
      put(sr + 2 + i, left + 2, tc('ok', '✔') + ' ' + tc('ink', st[i]) + '   ');
    }
    const pb = 'powered by ' + 'ASAX CLOUD'; put(sr + 8, Math.max(1, Math.floor((W - pb.length) / 2)), tc('mute', 'powered by ') + grad('ASAX CLOUD'));
  }
  await sleep(full ? 260 : 120);
}

/* ---------- command ---------- */
C.terminal = C.term = C.tui = C.live = C.t = async a => {
  if (!TTY) throw new Error('the live terminal needs an interactive window — try: asax markets');
  const inp = process.stdin, out = process.stdout; TS = newState();
  ['crypto', 'stocks', 'indices', 'nse'].forEach(k => { TG[k] = (cfg[k] || []).map(x => String(x).toUpperCase()); }); TG.forex = FXN.slice();
  const saved = inp.listeners('keypress'); saved.forEach(l => inp.removeListener('keypress', l));
  readline.emitKeypressEvents(inp);
  const wasRaw = inp.isRaw, wasPaused = inp.isPaused(); inp.setRawMode(true); inp.resume();
  out.write('\x1b[?1049h\x1b[?25l\x1b[2J'); ALT = true;
  return new Promise(async resolve => {
    let iv = null, leaving = false;
    const onResize = () => { TS.pl = []; out.write('\x1b[2J'); };
    TS.quit = (err) => {
      if (leaving) return; leaving = true; TS.dead = true; clearInterval(iv); TS.ivs.forEach(clearInterval);
      inp.removeListener('keypress', onTermKey); out.removeListener('resize', onResize);
      saved.forEach(l => inp.on('keypress', l)); try { inp.setRawMode(!!wasRaw); } catch (e) {} if (wasPaused) inp.pause();
      out.write('\x1b[?25h\x1b[?1049l'); ALT = false;
      if (err) console.log(red('  ✖ terminal stopped: ') + (err.stack || err.message));
      resolve();
    };
    try {
      await boot(true);
      job('crypto', Math.max(3000, (cfg.refreshSec || 5) * 1000), fCrypto); job('trend', 90000, fCryptoSpark);
      job('stocks', 15000, () => fYahoo('stocks')); job('indices', 15000, () => fYahoo('indices')); job('nse', 20000, () => fYahoo('nse')); job('forex', 20000, fForex);
      job('fng', 300000, fFng); job('news', 180000, fNews); job('pf', 15000, fPf); job('kian', 60000, fKian); job('jr', 60000, fJournal);
      if (a && a[0]) openDetail(a[0]); else setView(1);
      out.write('\x1b[2J'); out.on('resize', onResize); inp.on('keypress', onTermKey);
      iv = setInterval(() => {
        if (TS.dead) return; TS.tick++;
        try { if (TS.view === 8) detTick(); const L = frame; const rows = L(); let s = ''; for (let i = 0; i < rows.length; i++) if (rows[i] !== TS.pl[i]) s += '\x1b[' + (i + 1) + ';1H' + rows[i] + '\x1b[K'; TS.pl = rows; if (s) out.write(s); } catch (e) { TS.quit(e); }
      }, 90);
    } catch (e) { TS.quit(e); }
  });
};
process.on('exit', () => { if (ALT) { try { process.stdout.write('\x1b[?25h\x1b[?1049l'); } catch (e) {} } });
