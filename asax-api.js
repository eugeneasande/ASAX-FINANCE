#!/usr/bin/env node
/* ASAX FINANCE API  v1.0  -  one file: browser SDK, terminal CLI and REST gateway.
   Browser :  <script src="/api/asax-api.js"></script>   const a = AsaxAPI.client(); await a.login(code, role, pin); await a.call('kvGet', {...})
   Terminal:  asaxapi help      (install: curl -fsSL https://finance.asax.co.ke/api/asax-api.js -o ~/.local/bin/asaxapi && chmod +x ~/.local/bin/asaxapi)
   Gateway :  asaxapi serve 8787   ->  REST: /v1/price/BTC, /v1/markets, /v1/login, /v1/call/<action>   (Node 18+, zero dependencies) */
(function (root, make) {
  const A = make(root);
  if (typeof module === 'object' && module.exports) { module.exports = A; if (require.main === module) A.cli(process.argv.slice(2)); }
  else root.AsaxAPI = A;
})(typeof self !== 'undefined' ? self : globalThis, function (root) {
'use strict';
const VERSION = '1.0.0';
const BACKEND = 'https://script.google.com/macros/s/AKfycbxYUAqclRg8QeqmK1OWlKwoJEbHD-mVjE8y96vsopIU55yJXwHXbrUHfwjGFsuyfny7Zw/exec';
const NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined';
const CATALOG = [{"n":"ping","g":"auth","p":[],"a":0,"u":1},{"n":"lookup","g":"auth","p":["code"],"a":0,"u":1},{"n":"login","g":"auth","p":["code","role","pin","via"],"a":0,"u":1},{"n":"updateStatus","g":"auth","p":[],"a":0,"u":1},{"n":"passkeyChallenge","g":"auth","p":[],"a":0,"u":1},{"n":"passkeyLogin","g":"auth","p":["credId","clientDataJSON","authData","signature"],"a":0,"u":1},{"n":"googleLogin","g":"auth","p":["idToken"],"a":0,"u":1},{"n":"appVersion","g":"auth","p":[],"a":0,"u":1},{"n":"deviceLog","g":"auth","p":["staffCode","ip","location","device"],"a":0,"u":1},{"n":"pull","g":"data","p":[],"a":0,"u":0},{"n":"poll","g":"data","p":["ver","notifSince","chatSince"],"a":0,"u":0},{"n":"verifyPin","g":"auth","p":["pin"],"a":0,"u":0},{"n":"changePin","g":"auth","p":["oldPin","newPin"],"a":0,"u":0},{"n":"kvSet","g":"data","p":["items"],"a":0,"u":0},{"n":"notifAdd","g":"app","p":["list"],"a":0,"u":0},{"n":"notifMark","g":"app","p":["ids","all"],"a":0,"u":0},{"n":"notifClear","g":"app","p":[],"a":0,"u":0},{"n":"remSave","g":"app","p":["list"],"a":0,"u":0},{"n":"pushRegister","g":"app","p":["platform","ua"],"a":0,"u":0},{"n":"pushUnregister","g":"app","p":[],"a":0,"u":0},{"n":"pushTest","g":"app","p":[],"a":0,"u":0},{"n":"pushStatus","g":"app","p":[],"a":0,"u":0},{"n":"googleLink","g":"auth","p":["idToken"],"a":0,"u":0},{"n":"googleUnlink","g":"auth","p":[],"a":0,"u":0},{"n":"googleStatus","g":"auth","p":[],"a":0,"u":0},{"n":"chatSend","g":"app","p":["text","to","id"],"a":0,"u":0},{"n":"topup","g":"payments","p":["ref","status","currency","amount","method","checkoutId","amountKES","name","err"],"a":0,"u":0},{"n":"transfer","g":"payments","p":["pin","ref","amount","amountKES","totalKES","currency","method","name","to","note"],"a":0,"u":0},{"n":"logout","g":"auth","p":[],"a":0,"u":0},{"n":"userList","g":"app","p":[],"a":1,"u":0},{"n":"userAdd","g":"app","p":["code","name","roles","kianBalance","pin"],"a":1,"u":0},{"n":"userUpdate","g":"app","p":["code","name","roles","status","pin"],"a":1,"u":0},{"n":"stkPush","g":"payments","p":["phone","amount"],"a":0,"u":0},{"n":"stkStatus","g":"payments","p":["checkoutId"],"a":0,"u":0},{"n":"initiate_payment","g":"payments","p":[],"a":0,"u":0},{"n":"check_status","g":"payments","p":[],"a":0,"u":0},{"n":"b2c_payment","g":"payments","p":["pin","amount","phone","to","ref"],"a":0,"u":0},{"n":"tradeSave","g":"trading","p":["trade"],"a":0,"u":0},{"n":"tradeList","g":"trading","p":[],"a":0,"u":0},{"n":"tradeFeed","g":"trading","p":[],"a":0,"u":0},{"n":"omniKeySet","g":"trading","p":["key"],"a":0,"u":0},{"n":"omniKeyGet","g":"trading","p":[],"a":0,"u":0},{"n":"passkeyRegister","g":"auth","p":["credId","alg","clientDataJSON","spki","label"],"a":0,"u":0},{"n":"passkeyList","g":"auth","p":[],"a":0,"u":0},{"n":"passkeyRemove","g":"auth","p":["credId"],"a":0,"u":0},{"n":"themeGet","g":"data","p":[],"a":0,"u":0},{"n":"themeSave","g":"data","p":["cfg"],"a":0,"u":0},{"n":"kvGet","g":"data","p":["ver","keys"],"a":0,"u":0},{"n":"news","g":"data","p":["at"],"a":0,"u":0},{"n":"newsRefresh","g":"data","p":[],"a":0,"u":0},{"n":"finOverview","g":"finance","p":[],"a":0,"u":0},{"n":"payStaff","g":"finance","p":[],"a":0,"u":0},{"n":"payMine","g":"finance","p":[],"a":0,"u":0},{"n":"paySet","g":"finance","p":["code","dept","title","basic","allowance","kra"],"a":0,"u":0},{"n":"runCreate","g":"finance","p":["period"],"a":0,"u":0},{"n":"runList","g":"finance","p":[],"a":0,"u":0},{"n":"runGet","g":"finance","p":["id"],"a":0,"u":0},{"n":"runPay","g":"finance","p":["id"],"a":0,"u":0},{"n":"apprList","g":"finance","p":[],"a":0,"u":0},{"n":"apprCreate","g":"finance","p":["type","amount","category","note","from","to"],"a":0,"u":0},{"n":"apprAct","g":"finance","p":["id","decision","note"],"a":0,"u":0},{"n":"withdrawRequest","g":"payments","p":["pin","amount","ref","method","name","currency"],"a":0,"u":0},{"n":"econMine","g":"finance","p":[],"a":0,"u":0},{"n":"econCheckin","g":"finance","p":[],"a":0,"u":0},{"n":"econStake","g":"finance","p":["pin","days","amount"],"a":0,"u":0},{"n":"econUnstake","g":"finance","p":["pin","id"],"a":0,"u":0},{"n":"econLedger","g":"finance","p":["n"],"a":0,"u":0},{"n":"econCompany","g":"finance","p":[],"a":0,"u":0},{"n":"econVerify","g":"finance","p":[],"a":0,"u":0},{"n":"econEventAdd","g":"finance","p":["title","impact","days","kind"],"a":0,"u":0},{"n":"econEventEnd","g":"finance","p":["id"],"a":0,"u":0},{"n":"appVersions","g":"auth","p":[],"a":0,"u":0},{"n":"appRegister","g":"app","p":["v","notes","force","hash"],"a":0,"u":0},{"n":"appForce","g":"app","p":["v","force"],"a":0,"u":0},{"n":"appInstalled","g":"app","p":["v","target","deviceId","deviceName","platform","from"],"a":0,"u":0},{"n":"appStatus","g":"app","p":["deviceId"],"a":0,"u":0},{"n":"appVerify","g":"app","p":["v","deviceId","stage","hash"],"a":0,"u":0},{"n":"appSeal","g":"app","p":["v","replace","hash"],"a":0,"u":0},{"n":"secStatus","g":"sentinel","p":["n","devs"],"a":1,"u":0},{"n":"secSetKey","g":"sentinel","p":["key","pin","old","devs","n"],"a":0,"u":0},{"n":"secUnlock","g":"sentinel","p":["key"],"a":0,"u":0},{"n":"secBeat","g":"sentinel","p":["devs"],"a":0,"u":0},{"n":"secAdminList","g":"sentinel","p":[],"a":1,"u":0},{"n":"secAdminLock","g":"sentinel","p":["code","minutes","reason"],"a":1,"u":0},{"n":"secAdminUnlock","g":"sentinel","p":["code"],"a":1,"u":0},{"n":"secAdminResetKey","g":"sentinel","p":["code"],"a":1,"u":0},{"n":"secAdminDevDel","g":"sentinel","p":["code","id","devs"],"a":1,"u":0},{"n":"secDeny","g":"sentinel","p":[],"a":0,"u":0},{"n":"secRegister","g":"sentinel","p":["pin","key","devs","n"],"a":0,"u":0},{"n":"secTemp","g":"sentinel","p":["pin"],"a":0,"u":0},{"n":"secDevices","g":"sentinel","p":["devs"],"a":0,"u":0},{"n":"secDeviceRemove","g":"sentinel","p":["id","devs","key"],"a":0,"u":0},{"n":"engineSync","g":"engine","p":["cid","cursor","pv","force"],"a":1,"u":0},{"n":"engineSavePrefs","g":"engine","p":["prefs"],"a":0,"u":0},{"n":"engineBeat","g":"engine","p":["cid","m","cursor"],"a":0,"u":0},{"n":"engineAck","g":"engine","p":["id","cid","ok","note"],"a":0,"u":0},{"n":"engineLogPush","g":"engine","p":["items","cid"],"a":0,"u":0},{"n":"engFleet","g":"engine","p":[],"a":0,"u":0},{"n":"engPolicyList","g":"engine","p":[],"a":0,"u":0},{"n":"engPolicySet","g":"engine","p":["scope","key","value","locked"],"a":0,"u":0},{"n":"engPolicyDel","g":"engine","p":["scope","key"],"a":0,"u":0},{"n":"engCmdSend","g":"engine","p":["cmd","target","args","ttlMin"],"a":0,"u":0},{"n":"engCmdList","g":"engine","p":[],"a":0,"u":0},{"n":"engLogList","g":"engine","p":["limit","level","code"],"a":0,"u":0},{"n":"engKick","g":"engine","p":["code"],"a":0,"u":0},{"n":"mailInit","g":"mail","p":[],"a":1,"u":0},{"n":"mailList","g":"mail","p":["folder","limit","before","q"],"a":0,"u":0},{"n":"mailGet","g":"mail","p":["id","markRead"],"a":0,"u":0},{"n":"mailSend","g":"mail","p":["subject","body","from","id","pri","replyTo","to","cc","bcc"],"a":1,"u":0},{"n":"mailMark","g":"mail","p":["op","ids","folder"],"a":0,"u":0},{"n":"mailEmptyTrash","g":"mail","p":[],"a":0,"u":0},{"n":"mailCounts","g":"mail","p":[],"a":0,"u":0},{"n":"mailAdminOverview","g":"mail","p":[],"a":0,"u":0},{"n":"mailAdminBox","g":"mail","p":["code","address","status","primary","name","quota","signature"],"a":0,"u":0},{"n":"mailAdminBoxDel","g":"mail","p":["address"],"a":0,"u":0},{"n":"mailAdminList","g":"mail","p":["address","members","who","name","status"],"a":0,"u":0},{"n":"mailAdminListDel","g":"mail","p":["address"],"a":0,"u":0},{"n":"mailAdminProvision","g":"mail","p":[],"a":0,"u":0},{"n":"mailAdminLog","g":"mail","p":["limit"],"a":0,"u":0},{"n":"profBeat","g":"profiler","p":["tabs","vis","nt","live"],"a":0,"u":0},{"n":"profAdminList","g":"profiler","p":[],"a":0,"u":0},{"n":"profAdminGet","g":"profiler","p":["code"],"a":0,"u":0},{"n":"profAdminSnapshot","g":"profiler","p":["code"],"a":0,"u":0},{"n":"profConsentGet","g":"profiler","p":[],"a":0,"u":0},{"n":"profConsentSet","g":"profiler","p":["consent"],"a":0,"u":0},{"n":"profFolderUnlock","g":"profiler","p":["key"],"a":0,"u":0},{"n":"profFolderSetKey","g":"profiler","p":["key","old","pin"],"a":0,"u":0},{"n":"profFolderList","g":"profiler","p":[],"a":0,"u":0},{"n":"profFolderGet","g":"profiler","p":["code"],"a":0,"u":0},{"n":"poolFeed","g":"trading","p":[],"a":0,"u":0},{"n":"poolState","g":"trading","p":[],"a":0,"u":0},{"n":"poolTick","g":"trading","p":[],"a":0,"u":0},{"n":"poolAlloc","g":"trading","p":["amount","lev"],"a":0,"u":0},{"n":"poolRecall","g":"trading","p":["amount"],"a":0,"u":0},{"n":"poolLoan","g":"trading","p":["amount"],"a":0,"u":0},{"n":"poolLoanDecide","g":"trading","p":["code","approve"],"a":0,"u":0},{"n":"poolRepay","g":"trading","p":["from","amount"],"a":0,"u":0},{"n":"poolSetup","g":"trading","p":["auto","autoOn","autoPct","lev"],"a":0,"u":0},{"n":"deskSet","g":"trading","p":["on"],"a":0,"u":0},{"n":"poolMaster","g":"trading","p":["on","flatten"],"a":0,"u":0},{"n":"auditUser","g":"academy","p":["code"],"a":0,"u":0},{"n":"acadSave","g":"academy","p":["data","planText"],"a":0,"u":0},{"n":"acadGet","g":"academy","p":[],"a":0,"u":0},{"n":"acadBoard","g":"academy","p":[],"a":0,"u":0},{"n":"adminStats","g":"academy","p":[],"a":1,"u":0},{"n":"roomPost","g":"academy","p":["kind","text","data"],"a":1,"u":0},{"n":"roomPoll","g":"academy","p":["since"],"a":0,"u":0},{"n":"gmailSend","g":"mail","p":["pin","to","cc","bcc","share","note","subject","body","html","hide","name","replyTo"],"a":0,"u":0},{"n":"gmailStatus","g":"mail","p":[],"a":0,"u":0},{"n":"gmailLog","g":"mail","p":["limit"],"a":0,"u":0},{"n":"gmailReplies","g":"mail","p":["fresh"],"a":0,"u":0},{"n":"gmailThread","g":"mail","p":["id","markRead"],"a":0,"u":0}];   // generated from backend.gs: {n:name, g:group, p:[param hints], a:admin-only, u:public (no sign-in)}
// actions that move money or change accounts: the CLI, the console and the gateway all ask for explicit confirmation
const DANGER = new Set(['topup', 'transfer', 'stkPush', 'initiate_payment', 'b2c_payment', 'withdrawRequest', 'payStaff', 'paySet', 'runCreate', 'runPay', 'econStake', 'econUnstake', 'poolAlloc', 'poolRecall', 'poolLoan', 'poolLoanDecide', 'poolRepay', 'userAdd', 'userUpdate', 'changePin', 'gmailSend', 'engKick', 'secAdminResetKey', 'secAdminDevDel', 'mailAdminBoxDel', 'mailAdminListDel']);
const isDanger = n => DANGER.has(n);
const err = (code, msg) => { const e = new Error(msg); e.code = code; return e; };

/* ---------- storage: ~/.asax/*.json in Node (shared with the asax CLI session), localStorage in the browser ---------- */
let fs, os, path, DIR;
if (NODE) { fs = require('fs'); os = require('os'); path = require('path'); DIR = path.join(os.homedir(), '.asax'); }
const store = {
  get(k) { try { return JSON.parse(NODE ? fs.readFileSync(path.join(DIR, k + '.json'), 'utf8') : localStorage.getItem('asax_api_' + k)); } catch (e) { return null; } },
  set(k, v) { try { if (NODE) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, k + '.json'), JSON.stringify(v, null, 2), { mode: 0o600 }); } else localStorage.setItem('asax_api_' + k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { if (NODE) fs.rmSync(path.join(DIR, k + '.json'), { force: true }); else localStorage.removeItem('asax_api_' + k); } catch (e) {} }
};
const rand = n => { const b = new Uint8Array(n / 2); (root.crypto || require('crypto').webcrypto).getRandomValues(b); return Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); };
function deviceId() { let d = store.get('device'); if (!d || !d.id) { d = { id: (NODE ? 'cli-' : 'web-') + rand(16) }; store.set('device', d); } return d.id; }
const fp = () => ({   // device signature for ASAX Sentinel (same shape the asax CLI sends)
  d: deviceId(), dt: NODE ? 'cli' : 'web', dn: 'ASAX API · ' + (NODE ? os.hostname() : 'browser'), bot: 0, ip: '', cc: '', rg: '', la: null, lo: null,
  tz: (Intl.DateTimeFormat().resolvedOptions().timeZone) || '', lg: ((NODE ? process.env.LANG : navigator.language) || 'en').slice(0, 2).toLowerCase(), hr: new Date().getHours(),
  sp: { sdk: VERSION, rt: NODE ? 'node ' + process.version : 'browser' }
});

/* ---------- client ---------- */
function client(o) {
  o = o || {};
  const stateless = o.token != null;   // gateway mode: the caller's token is used and nothing is stored
  const c = { base: o.base || (NODE && process.env.ASAX_DB_URL) || BACKEND };
  c.session = () => stateless ? { token: o.token } : store.get('session');
  c.call = async (action, params) => {
    const s = c.session();
    let res; try { res = await fetch(c.base, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token: s ? s.token : '', fp: fp() }, params || {})) }); }
    catch (e) { throw err('NET', 'Cannot reach ASAX Cloud: ' + e.message); }
    let j; try { j = JSON.parse(await res.text()); } catch (e) { throw err('BAD_REPLY', 'Backend sent a non-JSON reply (is the Apps Script deployed as a Web app?)'); }
    if (!j.ok) { const e = err(j.code || 'ERR', j.error || 'Request failed'); e.sec = j.sec || null; if (e.code === 'AUTH' && !stateless && s) store.del('session'); throw e; }
    return j;
  };
  c.lookup = code => c.call('lookup', { code });
  c.login = async (code, role, pin) => { const r = await c.call('login', { code, role, pin, via: 'pin' }); if (!stateless) store.set('session', { token: r.token, user: r.user }); return r; };
  c.logout = async () => { try { if (c.session()) await c.call('logout'); } catch (e) {} if (!stateless) store.del('session'); };
  c.unlock = key => c.call('secUnlock', { key });   // approve a new device with the 6-digit master key (ASAX Sentinel)
  c.price = price; c.markets = markets;
  return c;
}

/* ---------- public market data (no sign-in) ---------- */
const j = async (u, init) => { const r = await fetch(u, init); if (!r.ok) throw err('HTTP', new URL(u).host + ' HTTP ' + r.status); return r.json(); };
async function price(sym) {
  sym = String(sym).toUpperCase().trim();
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(sym)) { const [b, q] = sym.split('/'), d = await j('https://open.er-api.com/v6/latest/' + b); if (!d.rates || d.rates[q] == null) throw err('BAD', 'Unknown pair ' + sym); return { sym, price: d.rates[q], chg: null, src: 'er-api' }; }
  if (!/[.^=]/.test(sym)) { try { const d = await j('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=' + sym.replace(/USDT$/, '') + 'USDT'); return { sym, price: +d.lastPrice, chg: +d.priceChangePercent, src: 'binance' }; } catch (e) {} }
  if (!NODE) throw err('BAD', sym + ': stocks and indices need the terminal or gateway (browsers cannot read Yahoo). Crypto and FX pairs work here.');
  const m = (await j('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1d&interval=1d', { headers: { 'User-Agent': 'Mozilla/5.0 ASAX-API/' + VERSION } })).chart.result;
  if (!m) throw err('BAD', 'Unknown symbol ' + sym);
  const mt = m[0].meta; return { sym, price: mt.regularMarketPrice, chg: mt.chartPreviousClose ? (mt.regularMarketPrice - mt.chartPreviousClose) / mt.chartPreviousClose * 100 : null, src: 'yahoo' };
}
const markets = async list => Promise.all((list || ['BTC', 'ETH', 'SOL', 'USD/KES', 'EUR/USD']).map(s => price(s).catch(e => ({ sym: s, error: e.message }))));

/* ---------- param parsing: key=value, JSON (even with quotes stripped by cmd.exe), @file.json, or stdin ---------- */
const STR = /^(pin|newpin|oldpin|key|code|phone|to|msisdn|account|id|token|ref)$/i;
function relaxed(t) {   // cmd.exe turns {"to":"x","amount":5} into {to:x,amount:5}: put the quotes back
  t = t.trim(); try { return JSON.parse(t); } catch (e) {}
  const q = t.replace(/'/g, '"'); try { return JSON.parse(q); } catch (e) {}
  return JSON.parse(q.replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/:\s*([^\s,}\]"][^,}\]]*?)(?=\s*[,}\]])/g, (m, v) => /^(-?(0|[1-9]\d*)(\.\d+)?|true|false|null|[\[{].*)$/.test(v) ? m : ':"' + v + '"'));
}
const fixStr = o => { if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (STR.test(k) && typeof o[k] === 'number') o[k] = String(o[k]); }); return o; };
function parseParams(a, stdin) {
  const first = (a[0] || '').trim();
  if (first[0] === '@') return fixStr(JSON.parse(fs.readFileSync(first.slice(1), 'utf8')));
  if (!a.length) return stdin ? fixStr(relaxed(stdin)) : {};
  if (/^[\[{]/.test(first)) return fixStr(relaxed(a.join(' ')));
  if (a.every(x => /^["']?\w+["']?:/.test(x))) return fixStr(relaxed('{' + a.map(x => x.replace(/,+$/, '')).join(',') + '}'));   // PowerShell: to:dylan14,amount:500
  const o = {}; a.forEach(x => { const i = x.indexOf('='); if (i < 1) throw new Error('use key=value, one JSON object, or @file.json (got "' + x + '")'); const k = x.slice(0, i), v = x.slice(i + 1); let y = v; if (!STR.test(k) && /^(-?\d+(\.\d+)?|true|false|null|\[.*\]|\{.*\})$/.test(v)) { try { y = JSON.parse(v); } catch (e) {} } o[k] = y; });
  return o;
}

/* ---------- REST gateway (Node): reverse-proxy finance.asax.co.ke/api to this and you have /api/v1/... ---------- */
function serve(port, host) {
  const http = require('http'), hits = new Map(), CODES = { AUTH: 401, BAD: 400, BUSY: 503, LOCKDOWN: 423, KEY: 403, NET: 502, BAD_REPLY: 502 };
  const send = (res, st, o) => { res.writeHead(st, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type,x-confirm', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
  const body = req => new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 1e5) { req.destroy(); no(err('BAD', 'Body too large')); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(err('BAD', 'Body must be JSON')); } }); });
  const srv = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') return send(res, 204, {});
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim(), min = Math.floor(Date.now() / 60000), h = hits.get(ip);
      if (h && h.m === min) { if (++h.n > 120) return send(res, 429, { ok: false, code: 'RATE', error: 'Max 120 requests per minute.' }); } else hits.set(ip, { m: min, n: 1 });
      const p = new URL(req.url, 'http://x').pathname.replace(/^\/api/, '').replace(/^\/v1/, '').replace(/\/+$/, ''), tok = (/^Bearer (.+)$/i.exec(req.headers.authorization || '') || [])[1] || '';
      if (p === '') return send(res, 200, { ok: true, service: 'ASAX FINANCE API', version: VERSION, actions: CATALOG.length, docs: '/api/' });
      if (p === '/health') { const t = Date.now(); await client({ token: '' }).call('ping'); return send(res, 200, { ok: true, ms: Date.now() - t }); }
      if (p === '/actions') return send(res, 200, { ok: true, actions: CATALOG });
      if (p === '/markets' && req.method === 'GET') return send(res, 200, { ok: true, quotes: await markets() });
      let m;
      if ((m = /^\/price\/([^/]+)$/.exec(p))) return send(res, 200, Object.assign({ ok: true }, await price(decodeURIComponent(m[1]))));
      if (p === '/login' && req.method === 'POST') { const b = await body(req), r = await client({ token: '' }).call('login', { code: b.code, role: b.role, pin: b.pin, via: 'pin' }); return send(res, 200, r); }
      if ((m = /^\/call\/([A-Za-z_][A-Za-z0-9_]{1,40})$/.exec(p)) && req.method === 'POST') {
        if (isDanger(m[1]) && String(req.headers['x-confirm']).toLowerCase() !== 'yes') return send(res, 412, { ok: false, code: 'CONFIRM', error: m[1] + ' moves money or changes accounts: resend with header  X-Confirm: yes' });
        return send(res, 200, await client({ token: tok }).call(m[1], await body(req)));
      }
      send(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Unknown route. Try GET /v1/actions' });
    } catch (e) { send(res, CODES[e.code] || 500, { ok: false, code: e.code || 'SERVER', error: e.message, sec: e.sec || undefined }); }
  });
  return new Promise(ok => srv.listen(port, host || '127.0.0.1', () => ok(srv)));
}

/* ---------- install / update: one code path for every OS ---------- */
const SITE = 'https://finance.asax.co.ke';
async function install(F) {
  const WIN = process.platform === 'win32', bin = process.env.ASAX_BIN || (WIN ? path.join(DIR, 'bin') : path.join(os.homedir(), '.local', 'bin'));
  fs.mkdirSync(bin, { recursive: true });
  const put = (f, txt, mode) => fs.writeFileSync(path.join(bin, f), txt, { mode: mode || 0o755 });
  const shim = f => '@echo off\r\nchcp 65001 >nul\r\nnode "%~dp0' + f + '" %*\r\nexit /b %errorlevel%\r\n';   // cmd.exe cannot run a .js directly: a tiny .cmd launcher does it
  const self = fs.readFileSync(__filename, 'utf8');
  if (WIN) { put('asax-api.js', self); put('asaxapi.cmd', shim('asax-api.js')); } else put('asaxapi', self);
  console.log('installed  asaxapi  ->  ' + bin);
  if (!F['only-api']) {   // also install the main asax terminal, which has no Windows installer of its own
    try {
      const src = await (await fetch(SITE + '/asax.js?t=' + Date.now())).text();
      if (!/^#!\/usr\/bin\/env node/.test(src)) throw new Error(SITE + '/asax.js is not a valid asax.js');
      if (WIN) { put('asax.js', src); put('asax.cmd', shim('asax.js')); } else put('asax', src);
      console.log('installed  asax     ->  ' + bin);
    } catch (e) { console.log('skipped asax (' + e.message + ')'); }
  }
  if (WIN) {
    const ps = "$b='" + bin.replace(/'/g, "''") + "';$p=[Environment]::GetEnvironmentVariable('Path','User');if(!$p){$p=''};if(($p -split ';') -notcontains $b){[Environment]::SetEnvironmentVariable('Path',($p.TrimEnd(';')+';'+$b).TrimStart(';'),'User')}";
    const r = require('child_process').spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' });
    console.log(r.status === 0 ? 'PATH updated. Close this window and open a NEW Command Prompt, then run:  asaxapi help' : 'Add this folder to your PATH manually: ' + bin);
  } else if (!(':' + process.env.PATH + ':').includes(':' + bin + ':')) console.log('Add to PATH:  echo \'export PATH="' + bin + ':$PATH"\' >> ~/.bashrc && source ~/.bashrc');
  else console.log('Run:  asaxapi help');
}
async function update() {
  const r = await fetch(SITE + '/asax-api.js?t=' + Date.now(), { headers: { 'Cache-Control': 'no-cache' } }); if (!r.ok) throw new Error('server answered HTTP ' + r.status);
  const src = await r.text(), m = /const VERSION = '([0-9.]+)'/.exec(src);
  if (!m || !/ASAX FINANCE API/.test(src)) throw new Error('the server did not return a valid asax-api.js');
  new (require('vm').Script)(src.replace(/^#!.*/, ''));   // refuse a file with a syntax error
  fs.writeFileSync(__filename, src); console.log(m[1] === VERSION ? 'reinstalled v' + VERSION : 'updated v' + VERSION + ' -> v' + m[1]);
}

/* ---------- terminal ---------- */
async function cli(argv) {
  const TTY = !!process.stdout.isTTY, OLDWIN = process.platform === 'win32' && parseInt(os.release(), 10) < 10, col = (n, s) => TTY && !process.env.NO_COLOR && !OLDWIN ? '\x1b[' + n + 'm' + s + '\x1b[0m' : String(s);
  const cy = s => col(36, s), gr = s => col(32, s), rd = s => col(31, s), dm = s => col(90, s), am = s => col(33, s), bd = s => col(1, s);
  const F = {}, R = []; argv.forEach(a => { const m = /^--([a-z-]+)(?:=(.*))?$/.exec(a); if (m) F[m[1]] = m[2] === undefined ? true : m[2]; else R.push(a); });
  const cmd = (R.shift() || 'help'), c = client();
  const print = v => console.log(TTY && !F.raw ? JSON.stringify(v, null, 2) : JSON.stringify(v));
  const ask = (q, hidden) => new Promise(res => { const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout, terminal: true }); if (hidden) { const w = rl._writeToOutput; rl._writeToOutput = s => { if (s.includes(q)) w.call(rl, s); }; } rl.question(q, a => { rl.close(); if (hidden) process.stdout.write('\n'); res(a.trim()); }); });
  const run = async (action, params) => {
    if (isDanger(action) && !F.yes) { if (!process.stdin.isTTY) throw new Error(action + ' moves money or changes accounts: add --yes to confirm'); if (await ask(am('! ') + action + ' moves money or changes accounts. Type YES to continue: ') !== 'YES') throw new Error('cancelled'); }
    try { return await c.call(action, params); }
    catch (e) {
      if (e.code === 'LOCKDOWN' && e.sec && action !== 'secUnlock' && process.stdin.isTTY) { const k = await ask(am('ASAX Sentinel: ') + 'approve this device with your 6-digit master key: ', true); if (!k) throw e; await c.unlock(k); return c.call(action, params); }
      throw e;
    }
  };
  try {
    if (cmd === 'help' || cmd === '-h' || cmd === '--help') {
      console.log(`\n  ${bd(cy('ASAX FINANCE API'))} ${dm('v' + VERSION + '  ' + CATALOG.length + ' actions')}\n
  ${cy('login')} / ${cy('logout')} / ${cy('whoami')}        sign in (shares the session of the asax CLI)
  ${cy('unlock')}                         approve this device with your master key
  ${cy('actions')} [filter]               list actions (admin-only and money actions are marked)
  ${cy('describe')} <action>              parameters an action reads
  ${cy('call')} <action> [k=v ... | {json}]   call any action   ${dm('e.g. call tradeList   call transfer to=dylan14 amount=500 pin=1234')}
  ${cy('price')} <SYM...>                 BTC, ETH, USD/KES, AAPL, SCOM.NR
  ${cy('markets')}                        crypto + FX snapshot
  ${cy('serve')} [port] [--host=0.0.0.0]  start the REST gateway (/v1/price/BTC, /v1/call/<action> ...)
  ${cy('ping')}                           backend health + latency
  ${cy('doctor')}                         check Node, PATH, colours, connection and sign-in
  ${cy('install')} [--only-api]            install asaxapi (and asax) on this machine: Windows cmd/PowerShell, macOS, Linux
  ${cy('update')}                         update asaxapi to the latest version

  ${dm('cmd/PowerShell tip: quotes get stripped, so prefer  call transfer to=dylan14 amount=500   or   call x @params.json   or   --stdin')}

  ${dm('flags: --raw compact JSON (automatic when piped)   --stdin read params from a pipe   --yes confirm money actions   env: ASAX_DB_URL')}\n`); return;
    }
    if (cmd === 'login') {
      const code = await ask(cy('staff code') + dm(' > ')); if (!code) throw new Error('cancelled');
      const lk = await c.lookup(code), u = lk.user || lk; let roles = u.roles || lk.roles || []; roles = (Array.isArray(roles) ? roles : String(roles).split(/[,;]+/)).map(x => x.trim()).filter(Boolean);
      if (u.name) console.log(dm('welcome, ') + bd(u.name)); if (roles.length) console.log(dm('roles: ') + roles.join(', '));
      const role = roles.length === 1 ? roles[0] : await ask(cy('role') + dm(' > ')), pin = await ask(cy('PIN') + dm(' > '), true);
      let r; try { r = await c.login(code, role, pin); } catch (e) { if (e.code === 'LOCKDOWN' && e.sec) { const k = await ask(am('ASAX Sentinel: ') + 'master key: ', true); await c.unlock(k); r = await c.login(code, role, pin); } else throw e; }
      console.log(gr('signed in as ') + bd((r.user && (r.user.name || r.user.code)) || code)); return;
    }
    if (cmd === 'logout') { await c.logout(); return console.log('signed out'); }
    if (cmd === 'whoami') { const s = c.session(); return console.log(s ? bd((s.user && (s.user.name || s.user.code)) || 'signed in') : dm('not signed in')); }
    if (cmd === 'unlock') { const k = await ask('master key (6 digits): ', true); await c.unlock(k); return console.log(gr('device approved')); }
    if (cmd === 'ping') { const t = Date.now(); const r = await c.call('ping'); return console.log(gr('online') + dm('  ' + (Date.now() - t) + ' ms  ') + (r.version ? 'v' + r.version : '')); }
    if (cmd === 'actions') { const q = (R[0] || '').toLowerCase(); let g = ''; CATALOG.filter(a => !q || (a.n + ' ' + a.g).toLowerCase().includes(q)).forEach(a => { if (a.g !== g) { g = a.g; console.log('\n  ' + bd(cy(g.toUpperCase()))); } console.log('  ' + a.n.padEnd(24) + (a.u ? dm('public ') : '') + (a.a ? am('admin ') : '') + (isDanger(a.n) ? rd('money ') : '') + dm(a.p.join(' '))); }); return console.log(); }
    if (cmd === 'describe') { const a = CATALOG.find(x => x.n === R[0]); if (!a) throw new Error('unknown action: ' + R[0]); return print(a); }
    if (cmd === 'price') {
      if (!R.length) throw new Error('usage: price BTC USD/KES AAPL');
      const q = await Promise.all(R.map(s => price(s).catch(e => ({ sym: s, error: e.message }))));
      if (!TTY || F.raw) return print(q);
      const chg = x => x.chg == null ? '' : x.chg >= 0 ? gr('+' + x.chg.toFixed(2) + '%') : rd(x.chg.toFixed(2) + '%');
      return q.forEach(x => console.log(bd(x.sym.padEnd(10)) + (x.error ? rd(x.error) : String(x.price).padEnd(14) + chg(x) + dm('  ' + x.src))));
    }
    if (cmd === 'markets') return print(await markets());
    if (cmd === 'doctor') {
      const ok = x => console.log(gr('  OK  ') + x), no = x => console.log(rd('  !!  ') + x), nv = +process.versions.node.split('.')[0], e = process.env;
      console.log('\n  ' + bd('ASAX API doctor') + dm('  v' + VERSION));
      ok(os.platform() + ' ' + os.release() + ' ' + os.arch() + (process.platform === 'win32' ? dm('  (' + (e.WT_SESSION ? 'Windows Terminal' : e.PSModulePath && !e.PROMPT ? 'PowerShell' : 'Command Prompt / conhost') + ')') : ''));
      nv >= 18 ? ok('Node ' + process.version) : no('Node ' + process.version + ' is too old: install Node 18+ (winget install -e --id OpenJS.NodeJS.LTS)');
      (TTY ? ok : no)('interactive terminal: ' + (TTY ? 'yes' : 'no (piped: colours and prompts are off)'));
      (OLDWIN ? no : ok)('colours: ' + (OLDWIN ? 'off (Windows older than 10)' : TTY ? 'on' : 'off (piped)'));
      const bin = process.platform === 'win32' ? path.join(DIR, 'bin') : path.join(os.homedir(), '.local', 'bin');
      (String(e.PATH || e.Path || '').split(path.delimiter).includes(bin) ? ok : no)('install folder on PATH: ' + bin);
      try { const t = Date.now(); await c.call('ping'); ok('ASAX Cloud reachable (' + (Date.now() - t) + ' ms)'); } catch (x) { no('ASAX Cloud: ' + x.message + dm('  (firewall, proxy or VPN?)')); }
      const ss = c.session(); (ss ? ok : no)(ss ? 'signed in as ' + ((ss.user && (ss.user.name || ss.user.code)) || 'user') : 'not signed in: run  asaxapi login');
      return console.log(dm('  device ' + deviceId() + '   config ' + DIR + '\n'));
    }
    if (cmd === 'install') return install(F);
    if (cmd === 'update') return update();
    if (cmd === 'serve') { const port = +R[0] || +process.env.PORT || 8787, host = F.host || '127.0.0.1'; await serve(port, host); return console.log(gr('ASAX API gateway ') + 'http://' + host + ':' + port + '/v1   ' + dm('(Ctrl-C stops)')); }
    const name = cmd === 'call' ? R.shift() : cmd;   // `call <action>` or just `<action>`
    if (!name || !CATALOG.some(a => a.n === name) && cmd !== 'call') throw new Error('unknown command "' + cmd + '". Run: help');
    let stdin = ''; if (F.stdin) { stdin = await new Promise(ok => { let b = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', d => b += d); process.stdin.on('end', () => ok(b)); }); }
    print(await run(name, parseParams(R, stdin)));
  } catch (e) { console.error(rd('error: ') + e.message + (e.code && e.code !== 'ERR' ? dm('  [' + e.code + ']') : '')); process.exitCode = 1; }
}

return { VERSION, catalog: CATALOG, isDanger, client, price, markets, parseParams, serve, cli };
});
