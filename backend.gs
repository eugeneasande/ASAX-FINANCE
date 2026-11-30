/**
 * ============================================================================
 *  ASAX FINANCE  -  Google Sheets backend  (Google Apps Script)   v2.0.0
 * ============================================================================
 *  WHAT THIS DOES
 *    Stores everything in a Google Sheet: staff accounts + PIN logins, sessions,
 *    the Kian account balance and transactions, chat, notifications, reminders,
 *    and all the app's saved data (portfolio, notes, watchlist, alerts, ...).
 *    v1.1.0 adds M-Pesa Daraja STK push + the Safaricom callback handler.
 *    v1.2.0 adds SYSTEM UPDATES: a 'SystemUpdate' sheet + a 'System Update' menu in
 *    v1.4.0: the SystemUpdate + Broadcasts sheets come with SAMPLE rows, dropdown arrows
 *    (staff, type, status, minutes) and AUTO columns (grey): ids, times, titles are filled in
 *    by an edit trigger that setup() installs. Just type in the white/teal columns.
 *    v1.3.0 adds BROADCAST TOASTS: menu 'System Update > Send notification toast' pops a
 *    Dynamic-Island style message on the login screen and inside the app until closed.
 *    the spreadsheet (Start / Pause / Resume / Cancel). While an update is running
 *    every user is logged out and the login screen shows the progress bar.
 *
 *    v1.5.0 adds PASSKEYS (fingerprint / Face ID / Windows Hello sign-in, verified here) and
 *    a background portfolio sync (kvGet). Run setup() once so the Passkeys sheet is created.
 *
 *    v1.9.0 adds the ASAX ENGINE control plane (policy per everyone / role / person with locks,
 *    remote commands, fleet health, device logs) and ASAX MAIL (internal mail @finance.asax.co.ke:
 *    mailboxes, lists, delivery + bounces, quotas, rate limits, admin tools). Run setup() once.
 *
 *    v2.0.0 adds the ASAX LEDGER (tamper-evident internal chain), the COMPANY FUND (salaries, expenses,
 *    network fees, daily market result, daily yield on Kian accounts, staking, check-ins) and APP VERSIONS
 *    (Update system prompt, forced updates). Run setup() once, then redeploy a New version.
 *
 *    Academy sync: Terminal > Academy progress, saved trading plan and a team leaderboard are stored in the
 *    Academy tab (actions acadSave / acadGet / acadBoard). Run setup() once, then redeploy a New version.
 *
 *    ASAX PAY (v2.4.0 add-on): pay.html app, merchants + till numbers + QR. Run setup() once (creates Merchants and
 *    MerchantPays), then redeploy a New version.
 *
 *  INSTALL / UPDATE
 *    1. Paste this whole file over your Apps Script code and Save.
 *    2. Run  setup  once (creates the new MpesaRequests tab; never deletes data).
 *    3. Deploy > Manage deployments > Edit (pencil) > Version: New version >
 *       Deploy.  The /exec URL stays the same, and it is also your M-Pesa
 *       callback URL (Execute as: Me, Who has access: Anyone).
 *    4. Optional: run  selfTest  to check everything is OK.
 *
 *  DEFAULT LOGINS (change the PINs after first sign-in: Hub > Account)
 *    krylov16  Eugene Asande       CEO, Admin, Manager       PIN 5798
 *    hpro1557  Patricia Manneviel  Manager, HR, Finance, Staff   PIN 5798
 *    dylan14   Dylan Rivera        Developer, Staff          PIN 5798
 *
 *  SECURITY NOTES
 *    - Keep the Google Sheet and this script private. PINs are stored salted+
 *      hashed, but anyone who can open the sheet can read chats and balances.
 *    - Every API call except login needs a session token (12h by default).
 *    - M-Pesa keys below are Daraja SANDBOX values. Use new keys for live.
 * ============================================================================
 */

const VERSION = '2.2.0';

const CONFIG = {
  SEED_PIN: '5798',            // initial PIN given to the seeded staff (4 digits)
  SESSION_HOURS: 720,
  MAX_PIN_FAILS: 5,            // wrong PINs before a temporary lock
  LOCK_MINUTES: 5,
  ADMIN_ROLES: ['CEO', 'Admin'],
  MAIL_DOMAIN: 'finance.asax.co.ke',   // internal mail domain. Addresses look like staffcode@finance.asax.co.ke
  MPESA: {
    CONSUMER_KEY:    'VoOvHN84jTBtcgRLnjyNtb0bY99aqpwHxt1qYowlqaGdiOJW',
    CONSUMER_SECRET: 'PGXn3SBaOClWIJNooLe1n9Z5aAg7VijOjZ7BH8xhKbAGgS7st4Lf5uZ4CEpE5zsP',
    SHORTCODE:       '174379',
    PASSKEY:         'bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919',
    BASE_URL:        'https://sandbox.safaricom.co.ke',   // live: https://api.safaricom.co.ke
    TX_TYPE:         'CustomerPayBillOnline',             // Till number: 'CustomerBuyGoodsOnline'
    // Safaricom POSTs payment results here. Must be the /exec URL of THIS backend
    // (same as ASAX_DB_URL in index.html).
    CALLBACK_URL:    'https://script.google.com/macros/s/AKfycbxYUAqclRg8QeqmK1OWlKwoJEbHD-mVjE8y96vsopIU55yJXwHXbrUHfwjGFsuyfny7Zw/exec',
    MIN: 1,
    MAX: 250000,
    // Safaricom B2C API Configurations
    B2C_SHORTCODE:   '600978', // Standard Daraja sandbox B2C shortcode
    INITIATOR_NAME:  'testapi',
    SECURITY_CREDENTIAL: 'sandbox_security_credential'
  },
  SEED_USERS: [
    { code: 'krylov16', name: 'Eugene Asande',      roles: 'CEO,Admin,Manager',        kian: 3284615.40 },
    { code: 'hpro1557', name: 'Patricia Manneviel', roles: 'Manager,HR,Finance,Staff', kian: 3206268.09 },
    { code: 'dylan14',  name: 'Dylan Rivera',       roles: 'Developer,Staff',          kian: 3127920.78 }
  ]
};

// Column types: t=text, d=date/time, n=money (2dp), i=integer
const SCHEMA = {
  SecProfiles:   [['StaffCode','t'],['KeyHash','t'],['KeySalt','t'],['KeyFails','i'],['Profile','t'],['UpdatedAt','d']],
  SecLocks:      [['Key','t'],['StaffCode','t'],['Dev','t'],['Scope','t'],['Status','t'],['Until','d'],['AdminOnly','t'],['Reason','t'],['Details','t'],['Score','i'],['Strikes','i'],['By','t'],['At','d']],
  SecEvents:     [['Time','d'],['StaffCode','t'],['Kind','t'],['Severity','t'],['Detail','t']],
  Users:         [['StaffCode','t'],['Name','t'],['Roles','t'],['PinHash','t'],['Salt','t'],['Status','t'],['FailCount','i'],['LockUntil','d'],['CreatedAt','d'],['LastLogin','d']],
  Sessions:      [['Token','t'],['StaffCode','t'],['Role','t'],['Via','t'],['CreatedAt','d'],['ExpiresAt','d']],
  Accounts:      [['StaffCode','t'],['AccountId','t'],['AccountName','t'],['Balance','n'],['Currency','t'],['UpdatedAt','d']],
  Transactions:  [['Ref','t'],['StaffCode','t'],['AccountId','t'],['Mode','t'],['Method','t'],['Counterparty','t'],['Amount','n'],['Currency','t'],['AmountKES','n'],['Status','t'],['Error','t'],['Timestamp','d']],
  Notifications: [['Id','t'],['StaffCode','t'],['Title','t'],['Body','t'],['Type','t'],['Read','t'],['Timestamp','d']],
  Reminders:     [['Id','t'],['StaffCode','t'],['Title','t'],['Note','t'],['Due','d'],['Repeat','t'],['Category','t'],['Lead','i'],['Status','t'],['Pre','t'],['CreatedAt','d']],
  Chat:          [['Id','t'],['From','t'],['To','t'],['Text','t'],['Timestamp','d']],
  Data:          [['Scope','t'],['Key','t'],['Part','i'],['Value','t'],['UpdatedAt','d'],['UpdatedBy','t']],
  AuditLog:      [['Time','d'],['StaffCode','t'],['Action','t'],['Detail','t']],
  Config:        [['Key','t'],['Value','t']],
  Trades:        [['Id','t'],['StaffCode','t'],['Name','t'],['Symbol','t'],['Side','t'],['Qty','t'],['Lev','i'],['Entry','t'],['Exit','t'],['SL','t'],['TP','t'],['Status','t'],['PnL','n'],['OpenedAt','d'],['ClosedAt','d'],['Note','t'],['CopiedFrom','t']],
  SystemUpdate:  [['Id','t'],['Type','t'],['Title','t'],['Message','t'],['Status','t'],['DurationMin','i'],['StartAt','d'],['ResumedAt','d'],['ElapsedMs','i'],['EndedAt','d'],['ForceLogout','t'],['CreatedBy','t'],['CreatedAt','d'],['UpdatedAt','d']],
  Broadcasts:    [['Id','t'],['CreatedBy','t'],['Title','t'],['Message','t'],['Type','t'],['ShowForMin','i'],['Status','t'],['CreatedAt','d'],['ExpiresAt','d']],
  Salaries:      [['StaffCode','t'],['Dept','t'],['Title','t'],['Basic','i'],['Allowance','i'],['KraPin','t'],['UpdatedAt','d'],['UpdatedBy','t']],
  PayRuns:       [['RunId','t'],['Period','t'],['Status','t'],['Headcount','i'],['Gross','i'],['Net','i'],['CreatedBy','t'],['CreatedAt','d'],['Data','t']],
  Approvals:     [['Id','t'],['Type','t'],['Title','t'],['Amount','i'],['Requester','t'],['Stage','t'],['Status','t'],['Data','t'],['Log','t'],['CreatedAt','d'],['UpdatedAt','d']],
  News:          [['Id','t'],['Group','t'],['Source','t'],['Title','t'],['Link','t'],['Published','d'],['Score','i'],['Summary','t'],['FetchedAt','d']],
  GoogleLinks:   [['Email','t'],['StaffCode','t'],['Role','t'],['Uid','t'],['LinkedAt','d'],['LastUsed','d']],   // Google account -> staff code
  PushTokens:    [['Token','t'],['StaffCode','t'],['Platform','t'],['Agent','t'],['CreatedAt','d'],['LastSeen','d']],   // Firebase web push devices
  Passkeys:      [['CredId','t'],['StaffCode','t'],['Role','t'],['PubKey','t'],['Alg','i'],['RpHash','t'],['SignCount','i'],['Label','t'],['CreatedAt','d'],['LastUsed','d']],
  MpesaRequests: [['CheckoutId','t'],['MerchantId','t'],['StaffCode','t'],['Phone','t'],['Amount','n'],['Status','t'],['ResultCode','i'],['ResultDesc','t'],['Receipt','t'],['CreditRef','t'],['CreatedAt','d'],['UpdatedAt','d']],
  EnginePolicy:   [['Scope','t'],['Key','t'],['Value','t'],['Locked','t'],['UpdatedAt','d'],['UpdatedBy','t']],
  EnginePrefs:    [['StaffCode','t'],['Cfg','t'],['UpdatedAt','d']],
  ThemePrefs:     [['StaffCode','t'],['Cfg','t'],['UpdatedAt','d']],   // ASAX Studio: per-user lighting / colour / sound
  EngineCommands: [['Id','t'],['Target','t'],['Cmd','t'],['Args','t'],['CreatedBy','t'],['CreatedAt','d'],['ExpiresAt','d'],['Acks','t']],
  EngineClients:  [['ClientId','t'],['StaffCode','t'],['Role','t'],['Device','t'],['Version','t'],['FirstSeen','d'],['LastSeen','d'],['Meta','t']],
  EngineLog:      [['Time','d'],['StaffCode','t'],['ClientId','t'],['Level','t'],['Tag','t'],['Message','t']],
  Mailboxes:      [['Address','t'],['StaffCode','t'],['DisplayName','t'],['Status','t'],['Primary','t'],['QuotaMsgs','i'],['Signature','t'],['CreatedAt','d'],['CreatedBy','t']],
  MailLists:      [['Address','t'],['Name','t'],['Members','t'],['Who','t'],['Status','t'],['CreatedAt','d'],['CreatedBy','t']],
  Mail:           [['Id','t'],['ThreadId','t'],['FromAddr','t'],['FromCode','t'],['FromName','t'],['To','t'],['Cc','t'],['Bcc','t'],['Subject','t'],['Snip','t'],['ReplyTo','t'],['Priority','t'],['Kind','t'],['Timestamp','d']],
  MailBody:       [['Id','t'],['Body','t']],
  MailBox:        [['Id','t'],['StaffCode','t'],['Folder','t'],['Read','t'],['Starred','t'],['Addr','t'],['Timestamp','d']],
  Ledger:         [['Seq','i'],['Ts','t'],['Kind','t'],['From','t'],['To','t'],['Amount','n'],['Memo','t'],['Ref','t'],['Prev','t'],['Hash','t']],
  EconDaily:      [['Day','t'],['Open','n'],['Close','n'],['ReturnPct','n'],['Market','n'],['Fees','n'],['Payroll','n'],['Expenses','n'],['Opex','n'],['UserNet','n'],['Bonus','n'],['PfPct','n'],['NewsPct','n'],['Events','t'],['Desks','t'],['DeskNet','n'],['Dividends','n']],
  EconEvents:     [['Id','t'],['Title','t'],['Kind','t'],['Impact','n'],['StartAt','d'],['EndAt','d'],['Status','t'],['Source','t'],['CreatedBy','t']],
  Stakes:         [['Id','t'],['StaffCode','t'],['Principal','n'],['Days','i'],['StartAt','d'],['EndAt','d'],['Accrued','n'],['Status','t'],['ClosedAt','d']],
  AppVersions:    [['Version','t'],['ReleasedAt','d'],['Notes','t'],['Force','t'],['ReleasedBy','t']],
  AppDevices:     [['StaffCode','t'],['DeviceId','t'],['DeviceName','t'],['Platform','t'],['Version','t'],['FromVersion','t'],['Target','t'],['State','t'],['UpdatedAt','d'],['LastSeen','d']],   // per account + device: what it runs, what it is updating to
  AppSeals:       [['Version','t'],['Hash','t'],['SealedBy','t'],['SealedAt','d']],   // SHA-256 of the released index.html, set by an admin device
  Profiles:       [['StaffCode','t'],['Json','t'],['UpdatedAt','d']],
  ProfileDaily:   [['Day','t'],['StaffCode','t'],['Added','t'],['Snap','t'],['CreatedAt','d']],
  ProfConsent:    [['StaffCode','t'],['Consent','t'],['At','d']],
  RoomMsgs:       [['Id','t'],['StaffCode','t'],['Name','t'],['Kind','t'],['Text','t'],['Data','t'],['Timestamp','d']],
  GmailOut:       [['Id','t'],['Time','d'],['By','t'],['To','t'],['Cc','t'],['Bcc','t'],['Subject','t'],['Count','i'],['Status','t'],['Error','t'],['Thread','t']],
  Merchants:      [['Id','t'],['StaffCode','t'],['BizName','t'],['Category','t'],['Phone','t'],['Email','t'],['Address','t'],['Description','t'],['Status','t'],['Till','t'],['CreatedAt','d'],['DecidedAt','d'],['DecidedBy','t'],['Note','t']],   // ASAX PAY Business
  PayUsers:       [['Key','t'],['Email','t'],['Name','t'],['PinHash','t'],['Salt','t'],['FailCount','i'],['LockUntil','d'],['CreatedAt','d'],['LastLogin','d']],   // ASAX PAY customers who are not staff
  PayIds:         [['PayId','t'],['Key','t'],['Email','t'],['Name','t'],['CreatedAt','d']],   // everyone's easy ASAX PAY ID
  MerchantPays:   [['Ref','t'],['Till','t'],['MerchantCode','t'],['PayerCode','t'],['PayerName','t'],['Amount','n'],['Fee','n'],['Net','n'],['Note','t'],['Status','t'],['At','d']],
  Academy:        [['StaffCode','t'],['Name','t'],['Rank','t'],['XP','i'],['Lessons','i'],['DojoTrades','i'],['DojoWinPct','i'],['DojoR','n'],['PlanSaved','t'],['Plan','t'],['Data','t'],['UpdatedAt','d']]
};
const WIDE = { Data: 300, Log: 300, Link: 260, PubKey: 260, CredId: 220, Message: 340, Title: 220, Text: 380, Value: 380, Body: 300, Detail: 320, Title: 220, Note: 240, PinHash: 200, Token: 260, CheckoutId: 260, ResultDesc: 260, Cfg: 380, Meta: 300, Args: 260, Acks: 260, Members: 260, Signature: 260, To: 240, Cc: 200, Bcc: 200, Subject: 260, Snip: 300, Scope: 150, Key: 200 };
WIDE.Json = 380; WIDE.Added = 380; WIDE.Snap = 380; WIDE.Plan = 380;
const FMT = { t: '@', d: 'yyyy-mm-dd hh:mm:ss', n: '#,##0.00', i: '0' };

// App data that is shared company-wide. Every other asax_* key is stored per user.
const GLOBAL_KEYS = ['asax_portfolio_v3', 'asax_pf_prices_v1', 'asax_pay', 'asax_payees'];
const CHUNK = 45000;           // Sheets cells hold max 50,000 characters
const MAX_VALUE = 450000;

/* ============================== SETUP ===================================== */

/** Run this ONCE from the editor. Safe to run again - it never deletes data. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const savedId = props.getProperty('SS_ID');
  if (savedId) { try { ss = SpreadsheetApp.openById(savedId); } catch (e) { ss = null; } }
  if (!ss) ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.create('ASAX Finance Database');
  props.setProperty('SS_ID', ss.getId());
  _ss = ss;

  const keepB = stashBroadcasts_(ss);
  Object.keys(SCHEMA).forEach(function (name) { ensureSheet_(ss, name); });
  const blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);

  CONFIG.SEED_USERS.forEach(function (u) { seedUser_(u); });
  setupUpdateSheet_();
  setupToastSheet_(keepB);
  seedPortfolio_(false);
  setupMail_();                       // default lists (admin@, all@, finance@) + a mailbox for every active person
  econInit_();                        // opening company capital = the GENESIS block of the ledger (only once)
  seedVersions_();                    // version history table

  const cfg = { Version: VERSION, SetupAt: new Date().toISOString(), Note: 'Do not edit. Created by setup().' };
  const have = {};
  table_('Config').forEach(function (r) { have[r.Key] = r; });
  Object.keys(cfg).forEach(function (k) {
    if (have[k]) { have[k].Value = cfg[k]; putRow_('Config', have[k]._row, have[k]); }
    else addRow_('Config', { Key: k, Value: cfg[k] });
  });

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'cleanup' || t.getHandlerFunction() === 'onSheetEdit' || t.getHandlerFunction() === 'refreshPrices' || t.getHandlerFunction() === 'refreshNews' || t.getHandlerFunction() === 'econTick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('cleanup').timeBased().everyDays(1).create();
  ScriptApp.newTrigger('refreshPrices').timeBased().everyMinutes(PRICE_REFRESH_MIN).create();   // shared live prices
  ScriptApp.newTrigger('refreshNews').timeBased().everyMinutes(NEWS_REFRESH_MIN).create();
  ScriptApp.newTrigger('econTick').timeBased().atHour(0).nearMinute(10).everyDays(1).inTimezone(ECON.TZ).create();   // daily company close + Kian yield
  try { refreshPrices(); } catch (e) { Logger.log('First price refresh skipped: ' + e.message); }
  try { refreshNews(); } catch (e) { Logger.log('First news refresh skipped: ' + e.message); }
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss).onEdit().create();   // auto-fills ids/times when you type in the sheets

  Logger.log('ASAX setup complete. Spreadsheet: ' + ss.getUrl());
  Logger.log('Next: Deploy > Manage deployments > New version (Execute as Me, access Anyone).');
  return ss.getUrl();
}

function ensureSheet_(ss, name) {
  const sc = SCHEMA[name];
  let s = ss.getSheetByName(name);
  if (!s) s = ss.insertSheet(name);
  const head = s.getRange(1, 1, 1, sc.length);
  head.setValues([sc.map(function (c) { return c[0]; })]);
  head.setFontWeight('bold').setBackground('#0b2447').setFontColor('#ffffff');
  s.setFrozenRows(1);
  if (s.getMaxRows() < 50) s.insertRowsAfter(s.getMaxRows(), 50 - s.getMaxRows() + 1);
  const rows = s.getMaxRows() - 1;
  sc.forEach(function (c, i) {
    s.getRange(2, i + 1, rows, 1).setNumberFormat(FMT[c[1]]);
    s.setColumnWidth(i + 1, WIDE[c[0]] || (c[1] === 'd' ? 150 : c[1] === 'n' ? 120 : c[1] === 'i' ? 80 : 150));
  });
  return s;
}

function seedUser_(u) {
  const code = norm_(u.code);
  if (!findUser_(code)) {
    const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    addRow_('Users', { StaffCode: code, Name: u.name, Roles: u.roles, PinHash: hashPin_(salt, CONFIG.SEED_PIN), Salt: salt, Status: 'active', FailCount: 0, LockUntil: 0, CreatedAt: Date.now(), LastLogin: 0 });
  }
  if (!getAcct_(code)) {
    addRow_('Accounts', { StaffCode: code, AccountId: 'kian', AccountName: 'Kian Account', Balance: u.kian, Currency: 'KES', UpdatedAt: Date.now() });
    const t = Date.now();
    addRow_('Transactions', { Ref: 'ASX-TRSY-' + code, StaffCode: code, AccountId: 'kian', Mode: 'deposit', Method: 'bank', Counterparty: 'ASAX Treasury', Amount: 2750000, Currency: 'KES', AmountKES: 2750000, Status: 'COMPLETED', Error: '', Timestamp: t - 6 * 864e5 });
    addRow_('Transactions', { Ref: 'ASX-CLST-' + code, StaffCode: code, AccountId: 'kian', Mode: 'deposit', Method: 'bank', Counterparty: 'Client settlement', Amount: round2_(u.kian - 2750000), Currency: 'KES', AmountKES: round2_(u.kian - 2750000), Status: 'COMPLETED', Error: '', Timestamp: t - 2 * 864e5 });
  }
}

/** Checks that everything is in place. Run from the editor; read View > Logs. */
function selfTest() {
  const problems = [];
  try {
    Object.keys(SCHEMA).forEach(function (n) {
      const s = ss_().getSheetByName(n);
      if (!s) { problems.push('Missing sheet: ' + n); return; }
      const h = s.getRange(1, 1, 1, SCHEMA[n].length).getValues()[0];
      SCHEMA[n].forEach(function (c, i) { if (h[i] !== c[0]) problems.push(n + ': column ' + (i + 1) + ' should be ' + c[0]); });
    });
    CONFIG.SEED_USERS.forEach(function (u) { if (!findUser_(norm_(u.code))) problems.push('Missing user: ' + u.code); });
    const r = login_({ code: CONFIG.SEED_USERS[0].code, role: CONFIG.SEED_USERS[0].roles.split(',')[0], pin: CONFIG.SEED_PIN, via: 'selftest' });
    if (!r.token) problems.push('Login test failed');
    else logout_({}, auth_({ token: r.token }));
  } catch (e) { problems.push('Error: ' + e.message + (e.code === undefined ? ' (did you run setup() first?)' : '')); }
  Logger.log(problems.length ? 'PROBLEMS:\n- ' + problems.join('\n- ') : 'ALL GOOD: sheets, headers, users and login work.');
  return problems;
}

/** Run from the editor to check the M-Pesa keys can get a token from Safaricom. */
function mpesaTest() {
  try { CacheService.getScriptCache().remove('mpesa_tok'); darajaToken_(); Logger.log('M-PESA OK: authenticated with ' + CONFIG.MPESA.BASE_URL); }
  catch (e) { Logger.log('M-PESA PROBLEM: ' + e.message); }
}

/** Edit the two values, then Run from the editor to reset someone's PIN. */
function resetPinFromEditor() {
  const CODE = 'krylov16', NEW_PIN = '5798';
  const u = findUser_(CODE);
  if (!u) throw new Error('No such staff code: ' + CODE);
  setPin_(u, NEW_PIN);
  Logger.log('PIN reset for ' + CODE);
}

/** Daily housekeeping (installed automatically by setup). */
function cleanup() {
  const now = Date.now();
  const dead = table_('Sessions').filter(function (r) { return r.ExpiresAt < now; }).map(function (r) { return r._row; });
  deleteRows_('Sessions', dead);
  const old = table_('Notifications').filter(function (r) { return r.Timestamp < now - 180 * 864e5; }).map(function (r) { return r._row; });
  deleteRows_('Notifications', old);
  try { engineMailCleanup_(); } catch (e) { Logger.log('Engine/mail cleanup skipped: ' + e.message); }
}

/* ============================== SYSTEM UPDATES ============================= */
/*  The 'SystemUpdate' sheet keeps one row per update (latest row = current).
 *  Status: Idle | Scheduled | Running | Stopped (paused) | Completed | Cancelled
 *  Running / Stopped  = system LOCKED: everyone is logged out, login shows progress.
 *  Progress % is worked out from real time (elapsed / DurationMin), so the bar and
 *  the remaining time on the front end are always true.
 *  Control it from the spreadsheet menu:  System Update > ...
 */
const UPDATE_TYPES = {
  FULL:     { title: 'Full System Upgrade',          message: 'ASAX Finance is being upgraded. Please wait - you will be able to sign in when it finishes.' },
  SECURITY: { title: 'ASAX CLOUD Security Upgrade',  message: 'ASAX CLOUD security patches are being applied. Please wait - you will be able to sign in when it finishes.' }
};
const UPDATE_DEFAULT_MIN = 30;

function colIdx_(name, key) { const sc = SCHEMA[name]; for (let i = 0; i < sc.length; i++) if (sc[i][0] === key) return i + 1; return 0; }
function growTo_(s, rows) { if (s.getMaxRows() < rows + 1) s.insertRowsAfter(s.getMaxRows(), rows + 1 - s.getMaxRows()); }
function listDV_(vals, strict) { return SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(!strict).build(); }
function staffDV_() { return SpreadsheetApp.newDataValidation().requireValueInRange(ss_().getSheetByName('Users').getRange('A2:A'), true).setAllowInvalid(false).build(); }

/** Grey = AUTOMATIC (filled by the system), teal header = you type / pick here. */
function styleSheet_(name, autoKeys, editKeys) {
  const s = sh_(name), rows = 500;
  growTo_(s, rows);
  autoKeys.forEach(function (k) {
    const c = colIdx_(name, k);
    s.getRange(1, c).setBackground('#475569');
    s.getRange(2, c, rows, 1).setBackground('#f1f5f9').setFontColor('#64748b');
  });
  editKeys.forEach(function (k) { s.getRange(1, colIdx_(name, k)).setBackground('#0f766e'); });
  s.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) { p.remove(); });
  autoKeys.forEach(function (k) {
    const p = s.getRange(2, colIdx_(name, k), rows, 1).protect();
    p.setDescription('Automatic - filled by the system'); p.setWarningOnly(true);
  });
  s.getRange(1, 1).setNote('TEAL header = you fill / pick it (dropdown arrows).\nGREY header = AUTOMATIC, the system fills it. Just leave it alone.');
}

function setupUpdateSheet_() {
  const s = sh_('SystemUpdate'), N = 'SystemUpdate', rows = 500;
  growTo_(s, rows);
  s.getRange(2, colIdx_(N, 'Type'), rows, 1).setDataValidation(listDV_(Object.keys(UPDATE_TYPES), true));
  s.getRange(2, colIdx_(N, 'Status'), rows, 1).setDataValidation(listDV_(['Idle', 'Scheduled', 'Running', 'Stopped', 'Completed', 'Cancelled'], true));
  s.getRange(2, colIdx_(N, 'DurationMin'), rows, 1).setDataValidation(listDV_(['5', '10', '15', '20', '30', '45', '60', '90', '120', '180'], false));
  s.getRange(2, colIdx_(N, 'ForceLogout'), rows, 1).setDataValidation(listDV_(['true', 'false'], true));
  s.getRange(2, colIdx_(N, 'CreatedBy'), rows, 1).setDataValidation(staffDV_());
  s.getRange(1, colIdx_(N, 'Type')).setNote('FULL = Full System Upgrade\nSECURITY = ASAX CLOUD Security Upgrade');
  s.getRange(1, colIdx_(N, 'Status')).setNote('To start an update from here: add a row, pick Type + DurationMin, set Status = Running (or Scheduled).\nRunning / Stopped LOCKS the system and logs everyone out.\nStopped = paused. Cancelled / Completed releases everyone.\n(The "System Update" menu does the same thing.)');
  s.getRange(1, colIdx_(N, 'DurationMin')).setNote('Minutes the progress bar takes to reach 100%. Pick from the list or type your own.');
  s.getRange(1, colIdx_(N, 'StartAt')).setNote('Only used when Status = Scheduled. Auto-set to 5 minutes from now - change it if you like.');
  styleSheet_(N, ['Id', 'Title', 'ResumedAt', 'ElapsedMs', 'EndedAt', 'CreatedAt', 'UpdatedAt'], ['Type', 'Message', 'Status', 'DurationMin', 'StartAt', 'ForceLogout', 'CreatedBy']);

  // sample history so you can see how rows look; the LAST row is a ready-to-edit Idle row
  const last = s.getLastRow(), first = last >= 2 ? s.getRange(2, 1).getValue() : '';
  if (last < 2 || (last === 2 && first === 'U0')) {
    if (last >= 2) s.deleteRow(2);
    const now = Date.now(), D = 864e5, M = 60000;
    function row(daysAgo, type, dur, status, elapsedMin, msg) {
      const t = now - daysAgo * D;
      return { Id: 'U' + t, Type: type, Title: UPDATE_TYPES[type].title, Message: msg, Status: status, DurationMin: dur, StartAt: t, ResumedAt: 0,
        ElapsedMs: elapsedMin * M, EndedAt: status === 'Idle' ? 0 : t + elapsedMin * M, ForceLogout: 'true', CreatedBy: CONFIG.SEED_USERS[0].code, CreatedAt: t - 10 * M, UpdatedAt: t };
    }
    addRows_('SystemUpdate', [
      row(14, 'FULL', 45, 'Completed', 45, '(sample) Monthly full upgrade'),
      row(6, 'SECURITY', 20, 'Completed', 20, '(sample) Security patches applied'),
      row(2, 'SECURITY', 30, 'Cancelled', 8, '(sample) Cancelled early by admin'),
      Object.assign(row(0, 'FULL', 30, 'Idle', 0, ''), { StartAt: 0, CreatedBy: CONFIG.SEED_USERS[0].code })
    ]);
    CacheService.getScriptCache().remove('upd');
  }
}

function curUpd_() {
  const c = CacheService.getScriptCache(), hit = c.get('upd');
  if (hit) return JSON.parse(hit);
  const r = tail_('SystemUpdate', 1)[0] || null;
  c.put('upd', JSON.stringify(r), 5);
  return r;
}
function saveUpd_(r) { r.UpdatedAt = Date.now(); putRow_('SystemUpdate', r._row, r); CacheService.getScriptCache().remove('upd'); bumpVer_(); }

/** Moves the current update forward in time (scheduled->running->completed). Idempotent. */
function updTick_(r) {
  if (!r) return r;
  const now = Date.now();
  let ch = false;
  if (r.Status === 'Scheduled' && r.StartAt && r.StartAt <= now) { r.Status = 'Running'; r.ResumedAt = r.StartAt; ch = true; }
  if (r.Status === 'Running' && !r.ResumedAt) { r.ResumedAt = now; ch = true; }
  if (r.Status === 'Stopped' && r.ResumedAt) { r.ElapsedMs += Math.max(0, now - r.ResumedAt); r.ResumedAt = 0; ch = true; }   // edited by hand
  if (r.Status === 'Running') {
    const total = Math.max(1, r.DurationMin) * 60000;
    if (r.ElapsedMs + (now - r.ResumedAt) >= total) { r.Status = 'Completed'; r.ElapsedMs = total; r.ResumedAt = 0; r.EndedAt = now; ch = true; audit_('system', 'update_done', r.Id + ' ' + r.Type); }
  }
  if (ch) { try { saveUpd_(r); } catch (e) {} }
  return r;
}

function updView_() {
  const now = Date.now();
  const r = updTick_(curUpd_());
  if (!r || !r.Id) return { active: false, locked: false, status: 'Idle', serverTime: now };
  const total = Math.max(1, r.DurationMin) * 60000;
  let el = r.ElapsedMs;
  if (r.Status === 'Running') el += Math.max(0, now - r.ResumedAt);
  if (r.Status === 'Completed') el = total;
  el = Math.min(el, total);
  const locked = (r.Status === 'Running' || r.Status === 'Stopped') && r.ForceLogout !== 'false';
  return {
    active: r.Status === 'Scheduled' || r.Status === 'Running' || r.Status === 'Stopped',
    locked: locked, id: r.Id, type: r.Type, title: r.Title, message: r.Message || (UPDATE_TYPES[r.Type] || UPDATE_TYPES.FULL).message,
    status: r.Status, pct: Math.round(el / total * 1000) / 10, durationMs: total, elapsedMs: el, remainingMs: Math.max(0, total - el),
    startsInMs: r.Status === 'Scheduled' ? Math.max(0, r.StartAt - now) : 0, serverTime: now
  };
}
function updateStatus_() { return { upd: updView_(), toasts: toastsView_(), app: appInfo_() }; }

function isActiveUpd_(r) { return r && (r.Status === 'Scheduled' || r.Status === 'Running' || r.Status === 'Stopped'); }
function withLock_(fn) {   // safe to nest: only the caller that took the lock releases it
  const lock = LockService.getScriptLock(), own = lock.hasLock();
  if (!own) { try { lock.waitLock(25000); } catch (e) { throw fail_('BUSY', 'Server is busy. Please try again.'); } }
  try { return fn(); } finally { if (!own) lock.releaseLock(); }
}
function by_() { try { return Session.getActiveUser().getEmail() || 'sheet'; } catch (e) { return 'sheet'; } }
function creator_() { return norm_(CONFIG.SEED_USERS[0].code); }          // default 'CreatedBy' = first seeded admin (pick another in the dropdown)
function newId_(prefix) { return prefix + Date.now() + Math.floor(100 + Math.random() * 900); }

/** type: 'FULL' | 'SECURITY'. startInMin: 0 = start now. Replaces any update already active. */
function beginUpdate_(type, durationMin, startInMin, message) {
  type = UPDATE_TYPES[type] ? type : 'FULL';
  durationMin = Math.max(1, Math.floor(Number(durationMin) || UPDATE_DEFAULT_MIN));
  startInMin = Math.max(0, Number(startInMin) || 0);
  return withLock_(function () {
    CacheService.getScriptCache().remove('upd');
    const old = tail_('SystemUpdate', 1)[0];
    if (isActiveUpd_(old)) { old.Status = 'Cancelled'; old.EndedAt = Date.now(); old.ResumedAt = 0; saveUpd_(old); }
    const now = Date.now();
    addRow_('SystemUpdate', {
      Id: 'U' + now, Type: type, Title: UPDATE_TYPES[type].title, Message: str_(message, 300),
      Status: startInMin > 0 ? 'Scheduled' : 'Running', DurationMin: durationMin,
      StartAt: now + startInMin * 60000, ResumedAt: startInMin > 0 ? 0 : now, ElapsedMs: 0, EndedAt: 0,
      ForceLogout: 'true', CreatedBy: creator_(), CreatedAt: now, UpdatedAt: now
    });
    CacheService.getScriptCache().remove('upd'); bumpVer_();
    audit_('system', 'update_start', type + ' ' + durationMin + 'min in ' + startInMin + 'min');
    return updView_();
  });
}
function changeUpd_(from, fn, action) {
  return withLock_(function () {
    CacheService.getScriptCache().remove('upd');
    const r = updTick_(tail_('SystemUpdate', 1)[0]);
    if (!r || from.indexOf(r.Status) < 0) return { error: 'Nothing to do (current status: ' + (r ? r.Status : 'none') + ').' };
    fn(r, Date.now());
    saveUpd_(r); audit_('system', action, r.Id);
    return updView_();
  });
}

/* ---- callable from the editor (Run) or from other scripts ---- */
function startFullUpdate(mins, startInMin)     { return beginUpdate_('FULL', mins, startInMin); }
function startSecurityUpdate(mins, startInMin) { return beginUpdate_('SECURITY', mins, startInMin); }
function stopUpdate()   { return changeUpd_(['Running'], function (r, now) { r.ElapsedMs += Math.max(0, now - r.ResumedAt); r.ResumedAt = 0; r.Status = 'Stopped'; }, 'update_stop'); }
function resumeUpdate() { return changeUpd_(['Stopped'], function (r, now) { r.ResumedAt = now; r.Status = 'Running'; }, 'update_resume'); }
function cancelUpdate() { return changeUpd_(['Scheduled', 'Running', 'Stopped'], function (r, now) { r.Status = 'Cancelled'; r.EndedAt = now; r.ResumedAt = 0; }, 'update_cancel'); }
function finishUpdateNow() { return changeUpd_(['Scheduled', 'Running', 'Stopped'], function (r, now) { r.Status = 'Completed'; r.ElapsedMs = r.DurationMin * 60000; r.EndedAt = now; r.ResumedAt = 0; }, 'update_done'); }

/* ---- spreadsheet menu ---- */
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('System Update')
      .addItem('Start Full System Upgrade', 'menuFull')
      .addItem('Start ASAX CLOUD Security Upgrade', 'menuSecurity')
      .addSeparator()
      .addItem('Stop (pause) update', 'menuStop')
      .addItem('Start (resume) update', 'menuResume')
      .addItem('Cancel update (release everyone)', 'menuCancel')
      .addItem('Finish update now', 'menuFinish')
      .addSeparator()
      .addItem('Send notification toast', 'menuToast')
      .addItem('Clear all toasts', 'menuToastClear')
      .addToUi();
  } catch (e) {}
  onOpenEngine_();
}
function ask_(title, text, def) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt(title, text, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  const v = String(r.getResponseText()).trim();
  return v === '' ? def : Number(v);
}
function menuStart_(type) {
  const ui = SpreadsheetApp.getUi();
  const dur = ask_(UPDATE_TYPES[type].title, 'How many MINUTES should the update take? (progress bar runs for this long)', UPDATE_DEFAULT_MIN);
  if (dur == null || !(dur > 0)) return;
  const when = ask_(UPDATE_TYPES[type].title, 'Start in how many minutes? (0 = start now and log everyone out)', 0);
  if (when == null || when < 0) return;
  beginUpdate_(type, dur, when);
  ui.alert(when > 0 ? 'Update scheduled.' : 'Update started. All users are being logged out.');
}
function menuFull()     { menuStart_('FULL'); }
function menuSecurity() { menuStart_('SECURITY'); }
function menuRun_(fn, ok) {
  const r = fn(), ui = SpreadsheetApp.getUi();
  ui.alert(r && r.error ? r.error : ok);
}
function menuStop()   { menuRun_(stopUpdate,   'Update paused. The bar is frozen; users stay locked out.'); }
function menuResume() { menuRun_(resumeUpdate, 'Update resumed.'); }
function menuCancel() { menuRun_(cancelUpdate, 'Update cancelled. Users can sign in again.'); }
function menuFinish() { menuRun_(finishUpdateNow, 'Update marked complete. Users can sign in again.'); }

/* ============================== BROADCAST TOASTS =========================== */
/*  'Broadcasts' sheet: one row per message. A toast shows on the login screen AND
 *  inside the app (Dynamic-Island style) until the person presses X. Status 'off'
 *  or an expired ExpiresAt removes it everywhere. Type: info|success|warning|danger
 */
const TOAST_TYPES = ['info', 'success', 'warning', 'danger'];

/** Old v1.3 layout had Title in column B. Keep those rows, rebuild the sheet in the new layout. */
function stashBroadcasts_(ss) {
  const s = ss.getSheetByName('Broadcasts');
  if (!s || s.getLastColumn() < 2 || String(s.getRange(1, 2).getValue()) !== 'Title') return null;
  const last = s.getLastRow(), out = [];
  if (last >= 2) s.getRange(2, 1, last - 1, 8).getValues().forEach(function (r) {
    if (r[0]) out.push({ Id: String(r[0]), Title: String(r[1]), Message: String(r[2]), Type: String(r[3]), Status: String(r[4]), CreatedAt: r[5] ? new Date(r[5]).getTime() : 0, ExpiresAt: r[6] ? new Date(r[6]).getTime() : 0, CreatedBy: String(r[7] || '') });
  });
  ss.deleteSheet(s);
  return out;
}

function setupToastSheet_(keep) {
  const N = 'Broadcasts', s = sh_(N), rows = 500;
  growTo_(s, rows);
  s.getRange(2, colIdx_(N, 'CreatedBy'), rows, 1).setDataValidation(staffDV_());
  s.getRange(2, colIdx_(N, 'Type'), rows, 1).setDataValidation(listDV_(TOAST_TYPES, true));
  s.getRange(2, colIdx_(N, 'ShowForMin'), rows, 1).setDataValidation(listDV_(['0', '5', '15', '30', '60', '120', '240', '1440'], false));
  s.getRange(2, colIdx_(N, 'Status'), rows, 1).setDataValidation(listDV_(['active', 'off'], true));
  s.getRange(1, colIdx_(N, 'Status')).setNote('HOW TO SEND A TOAST FROM HERE:\n1. Type Title + Message, pick Type (colour) and CreatedBy.\n2. Set Status = active  -> it pops up on every screen within ~15 seconds.\n3. Set Status = off  -> it disappears everywhere.\nNew rows start as "off" (a draft) so nothing goes out by accident.');
  s.getRange(1, colIdx_(N, 'ShowForMin')).setNote('Minutes to keep it up after you set it active. 0 = until you set it off.');
  s.getRange(1, colIdx_(N, 'ExpiresAt')).setNote('Automatic: time sent + ShowForMin.');
  styleSheet_(N, ['Id', 'CreatedAt', 'ExpiresAt'], ['CreatedBy', 'Title', 'Message', 'Type', 'ShowForMin', 'Status']);

  if (keep && keep.length) keep.forEach(function (o) { o.ShowForMin = 0; if (!o.CreatedBy) o.CreatedBy = CONFIG.SEED_USERS[0].code; addRow_(N, o); });
  if (s.getLastRow() < 2) {                      // sample drafts: all 'off' so nothing pops up until you switch one to active
    const now = Date.now(), H = 3600000;
    const u = CONFIG.SEED_USERS;
    function t(i, by, title, msg, type) { return { Id: 'T' + (now - i * H), CreatedBy: by, Title: title, Message: msg, Type: type, ShowForMin: 0, Status: 'off', CreatedAt: now - i * H, ExpiresAt: 0 }; }
    addRows_(N, [
      t(72, u[0].code, '[SAMPLE] Welcome to ASAX', 'Markets open at 09:00. Check your reminders before the day starts.', 'success'),
      t(48, u[1].code, '[SAMPLE] Scheduled maintenance', 'The system will be briefly unavailable tonight at 23:00 for maintenance.', 'warning'),
      t(24, u[2].code, '[SAMPLE] M-Pesa delays', 'Some M-Pesa top-ups are slow right now. Your money is safe - please wait a few minutes.', 'danger'),
      t(1,  u[0].code, '[SAMPLE] Team update', 'New dashboard features are live. Tell us what you think in chat.', 'info'),
      t(0,  u[0].code, 'Edit this draft', 'Change the text, then set Status = active to broadcast it.', 'info')
    ]);
  }
}

function toastsView_() {
  const c = CacheService.getScriptCache(), hit = c.get('toasts');
  if (hit) return JSON.parse(hit);
  const now = Date.now();
  const list = tail_('Broadcasts', 40)
    .filter(function (r) { return r.Id && r.Status === 'active' && (!r.ExpiresAt || r.ExpiresAt > now); })
    .slice(-5)
    .map(function (r) { return { id: r.Id, title: r.Title, msg: r.Message, type: TOAST_TYPES.indexOf(r.Type) < 0 ? 'info' : r.Type, ts: r.CreatedAt }; });
  c.put('toasts', JSON.stringify(list), 8);
  return list;
}

/** type: info|success|warning|danger.  ttlMin: minutes to keep it up (0 = until you clear it). */
function sendToast(title, message, type, ttlMin) {
  title = str_(title, 80).trim(); message = str_(message, 400).trim();
  if (!title && !message) throw fail_('BAD', 'Toast needs a title or a message.');
  type = TOAST_TYPES.indexOf(String(type).toLowerCase()) < 0 ? 'info' : String(type).toLowerCase();
  ttlMin = Math.max(0, Number(ttlMin) || 0);
  return withLock_(function () {
    const now = Date.now();
    addRow_('Broadcasts', { Id: newId_('T'), Title: title || 'Notice', Message: message, Type: type, ShowForMin: ttlMin, Status: 'active',
      CreatedAt: now, ExpiresAt: ttlMin ? now + ttlMin * 60000 : 0, CreatedBy: creator_() });
    CacheService.getScriptCache().remove('toasts'); bumpVer_();
    audit_('system', 'toast_send', title);
    return { ok: true };
  });
}
function clearToasts() {
  return withLock_(function () {
    const s = sh_('Broadcasts'), last = s.getLastRow();
    if (last >= 2) { const rg = s.getRange(2, 5, last - 1, 1), v = rg.getValues().map(function (r) { return ['off']; }); rg.setValues(v); }
    CacheService.getScriptCache().remove('toasts'); bumpVer_();
    audit_('system', 'toast_clear', '');
    return { ok: true };
  });
}
function menuToast() {
  const ui = SpreadsheetApp.getUi();
  function t(q, def) { const r = ui.prompt('Send notification toast', q, ui.ButtonSet.OK_CANCEL); return r.getSelectedButton() === ui.Button.OK ? (String(r.getResponseText()).trim() || def) : null; }
  const title = t('Title (short):', ''); if (title === null) return;
  const msg = t('Message:', ''); if (msg === null) return;
  const type = t('Style: info, success, warning or danger', 'info'); if (type === null) return;
  const ttl = t('Show for how many minutes? (0 = until you clear it)', '0'); if (ttl === null) return;
  sendToast(title, msg, type, ttl);
  ui.alert('Toast sent. It appears on every screen within ~15 seconds.');
}
function menuToastClear() { clearToasts(); SpreadsheetApp.getUi().alert('All toasts removed.'); }

/* ============================== AUTO-FILL ON EDIT ========================== */
/*  Installed by setup() as an onEdit trigger. When you type in 'Broadcasts' or 'SystemUpdate'
 *  it fills the grey columns (id, times, title, defaults) so you only fill the teal ones. */
function onSheetEdit(e) {
  try {
    if (!e || !e.range) return;
    const name = e.range.getSheet().getName();
    if (name !== 'Broadcasts' && name !== 'SystemUpdate') return;
    const r1 = Math.max(2, e.range.getRow()), r2 = Math.min(e.range.getLastRow(), r1 + 199);
    if (e.range.getLastRow() < 2) return;
    const single = e.range.getNumRows() === 1 && e.range.getNumColumns() === 1;
    const sentNow = name === 'Broadcasts' && single && e.range.getColumn() === colIdx_(name, 'Status') && String(e.value) === 'active';
    withLock_(function () {
      const sc = SCHEMA[name], s = sh_(name);
      for (let r = r1; r <= r2; r++) {
        const o = rowsToObjs_(name, s.getRange(r, 1, 1, sc.length).getValues(), r)[0];
        const changed = name === 'Broadcasts' ? fixToast_(o, sentNow) : fixUpdate_(o);
        if (changed) putRow_(name, r, o);
      }
      if (name === 'SystemUpdate') releaseOldUpdates_();
      const c = CacheService.getScriptCache(); c.remove('toasts'); c.remove('upd'); bumpVer_();
    });
  } catch (err) { /* never break sheet editing */ }
}

function fixToast_(o, sentNow) {
  if (!o.Title && !o.Message && !o.Id) return false;               // empty row
  const now = Date.now(); let ch = false;
  function set(k, v) { if (o[k] !== v) { o[k] = v; ch = true; } }
  if (!o.Id || sentNow) set('Id', newId_('T'));                    // fresh id on send so everyone sees it again
  if (!o.Title) set('Title', 'Notice');
  if (TOAST_TYPES.indexOf(o.Type) < 0) set('Type', 'info');
  if (o.Status !== 'active' && o.Status !== 'off') set('Status', 'off');   // new rows are drafts
  if (!o.CreatedBy) set('CreatedBy', creator_());
  if (!o.CreatedAt || sentNow) set('CreatedAt', now);
  if (o.ShowForMin < 0) set('ShowForMin', 0);
  set('ExpiresAt', o.ShowForMin > 0 ? o.CreatedAt + o.ShowForMin * 60000 : 0);
  return ch;
}

function fixUpdate_(o) {
  if (!o.Type && !o.Id && !o.Status && !o.Message) return false;
  const now = Date.now(); let ch = false;
  function set(k, v) { if (o[k] !== v) { o[k] = v; ch = true; } }
  if (!o.Id) set('Id', newId_('U'));
  if (!UPDATE_TYPES[o.Type]) set('Type', 'FULL');
  set('Title', UPDATE_TYPES[o.Type].title);                        // title always follows the Type
  if (['Idle', 'Scheduled', 'Running', 'Stopped', 'Completed', 'Cancelled'].indexOf(o.Status) < 0) set('Status', 'Idle');
  if (!(o.DurationMin >= 1)) set('DurationMin', UPDATE_DEFAULT_MIN);
  if (o.ForceLogout !== 'false') set('ForceLogout', 'true');
  if (!o.CreatedBy) set('CreatedBy', creator_());
  if (!o.CreatedAt) set('CreatedAt', now);
  if (o.Status === 'Scheduled' && !o.StartAt) set('StartAt', now + 5 * 60000);
  if (o.Status === 'Running' && !o.ResumedAt) { set('ResumedAt', now); set('StartAt', o.StartAt || now); }
  if (o.Status === 'Completed') { set('ElapsedMs', o.DurationMin * 60000); set('ResumedAt', 0); if (!o.EndedAt) set('EndedAt', now); }
  if (o.Status === 'Cancelled') { set('ResumedAt', 0); if (!o.EndedAt) set('EndedAt', now); }
  if (ch) o.UpdatedAt = now;
  return ch;
}

/** If the newest row is active, any older still-active rows are closed so only one update is live. */
function releaseOldUpdates_() {
  const rows = table_('SystemUpdate');
  if (!rows.length || !isActiveUpd_(rows[rows.length - 1])) return;
  const now = Date.now();
  rows.slice(0, -1).forEach(function (r) { if (isActiveUpd_(r)) { r.Status = 'Cancelled'; r.EndedAt = now; r.ResumedAt = 0; r.UpdatedAt = now; putRow_('SystemUpdate', r._row, r); } });
}

/* ============================== WEB ENTRY ================================= */

/* ======================================================================================
 *  ASAX PAY  (added in v2.4.0)  -  payments app + ASAX PAY BUSINESS merchants (till numbers, QR)
 *  Customers pay from their Kian account. Merchants are approved in ASAX FINANCE > Merchants,
 *  which issues a 7-digit TILL NUMBER (6 digits + Luhn check digit, so typos are caught).
 *  Run setup() once so the Merchants and MerchantPays sheets are created, then redeploy.
 * ====================================================================================== */
const PAY = { FEE_PCT: 0.5, FEE_CAP: 200, MIN: 1, MAX: 250000, CATS: ['Retail shop','Food & drinks','Groceries','Pharmacy','Transport','Salon & beauty','Services','Education','Health','Online store','Other'] };
const PAY_APP_ACTIONS = ['payHome', 'payLookup', 'paySend', 'merchantApply', 'merchantMine', 'merchantUpdate', 'merchantLookup', 'merchantPay', 'merchantSales', 'payPin', 'notifMark', 'logout'];

function payId_(pre) { return pre + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(); }
function payAdmin_(s) {
  if (isAdmin_(s)) return true;
  const u = findUser_(s.code);
  return !!(u && u.Status === 'active' && String(s.role).toLowerCase() === 'finance' && rolesOf_(u).some(function (r) { return r.toLowerCase() === 'finance'; }));
}
function merchByCode_(code) { const r = table_('Merchants').filter(function (x) { return norm_(x.StaffCode) === code; }); return r.length ? r[r.length - 1] : null; }
function merchByTill_(till) { till = String(till || '').replace(/\D/g, ''); return table_('Merchants').filter(function (x) { return String(x.Till) === till && x.Status === 'APPROVED'; })[0] || null; }
function merchView_(m) { return m ? { id: m.Id, biz: m.BizName, cat: m.Category, phone: m.Phone, address: m.Address, desc: m.Description, status: m.Status, till: String(m.Till || ''), createdAt: m.CreatedAt, decidedAt: m.DecidedAt, note: m.Note, owner: norm_(m.StaffCode) } : null; }
function luhnDigit_(base) { let sum = 0; const d = String(base).split('').reverse(); for (let i = 0; i < d.length; i++) { let n = +d[i]; if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } sum += n; } return (10 - sum % 10) % 10; }
function newTill_() {
  const used = {}; table_('Merchants').forEach(function (m) { if (m.Till) used[String(m.Till)] = 1; });
  for (let i = 0; i < 200; i++) { const base = String(100000 + Math.floor(Math.random() * 899999)), t = base + luhnDigit_(base); if (!used[t]) return t; }
  throw fail_('SERVER', 'Could not issue a till number. Try again.');
}
function payNotify_(code, title, body, type) { addRow_('Notifications', { Id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), StaffCode: code, Title: title, Body: str_(body, 300), Type: type || 'info', Read: 'false', Timestamp: Date.now() }); }

/* ---- identity: ANY ASAX ACCOUNT can use ASAX PAY. Staff who linked their ASAX ACCOUNT keep their staff Kian account;
 *      everyone else gets their own Kian account keyed 'u:<email>' and a Pay PIN stored in the PayUsers sheet. ---- */
function payWho_(key) {
  key = norm_(key); if (!key) return null;
  const u = findUser_(key);
  if (u) return { key: key, staff: true, active: u.Status === 'active', name: u.Name, email: '', u: u };
  const pu = table_('PayUsers').filter(function (r) { return r.Key === key; })[0];
  return pu ? { key: key, staff: false, active: true, name: pu.Name, email: pu.Email, pu: pu } : null;
}
function payNeed_(s) { const w = payWho_(s.code); if (!w || !w.active) throw fail_('AUTH', 'Account disabled.'); return w; }
function payPinCheck_(w, pin) {
  if (w.staff) return checkPin_(w.u, pin);
  const pu = w.pu, now = Date.now();
  if (!pu.PinHash) throw fail_('NOPIN', 'Create your ASAX PAY PIN first.');
  if (pu.LockUntil > now) throw fail_('LOCK', 'Too many attempts. Try again in ' + Math.ceil((pu.LockUntil - now) / 1000) + 's.');
  if (hashPin_(pu.Salt, String(pin == null ? '' : pin)) === pu.PinHash) { if (pu.FailCount) { pu.FailCount = 0; putRow_('PayUsers', pu._row, pu); } return true; }
  pu.FailCount = (pu.FailCount || 0) + 1; let code = 'PIN', msg;
  if (pu.FailCount >= CONFIG.MAX_PIN_FAILS) { pu.LockUntil = now + CONFIG.LOCK_MINUTES * 60000; pu.FailCount = 0; code = 'LOCK'; msg = 'Too many attempts. Locked for ' + CONFIG.LOCK_MINUTES + ' minutes.'; }
  else msg = 'Incorrect PIN (' + (CONFIG.MAX_PIN_FAILS - pu.FailCount) + ' attempts left).';
  putRow_('PayUsers', pu._row, pu); audit_(pu.Key, 'pin_fail', msg); throw fail_(code, msg);
}
function payPin_(p, s) {   // create (first time, non-staff) or change the ASAX PAY PIN
  const w = payNeed_(s);
  if (!/^\d{4}$/.test(String(p.newPin))) throw fail_('BAD', 'PIN must be exactly 4 digits.');
  if (w.staff) { checkPin_(w.u, p.oldPin); setPin_(w.u, p.newPin); }
  else {
    if (w.pu.PinHash) payPinCheck_(w, p.oldPin);
    w.pu.Salt = Utilities.getUuid().replace(/-/g, '').slice(0, 12); w.pu.PinHash = hashPin_(w.pu.Salt, String(p.newPin)); w.pu.FailCount = 0; w.pu.LockUntil = 0;
    putRow_('PayUsers', w.pu._row, w.pu);
  }
  audit_(s.code, 'pay_pin', ''); return {};
}
/* ---- PAY ID: every ASAX PAY user (staff or not) gets an easy 8-digit ID (7 digits + check digit), shown as 4821 7305 ---- */
function newPayId_() {
  const used = {}; table_('PayIds').forEach(function (r) { used[String(r.PayId)] = 1; });
  for (let i = 0; i < 300; i++) { const b = String(1000000 + Math.floor(Math.random() * 8999999)), t = b + luhnDigit_(b); if (!used[t]) return t; }
  throw fail_('SERVER', 'Could not create a Pay ID. Try again.');
}
function payIdFor_(key, email, name) {
  key = norm_(key); let r = table_('PayIds').filter(function (x) { return x.Key === key; })[0];
  if (r) return String(r.PayId);
  let id; withLock_(function () {
    memoDrop_('PayIds'); r = table_('PayIds').filter(function (x) { return x.Key === key; })[0];
    if (r) { id = String(r.PayId); return; }
    id = newPayId_(); addRow_('PayIds', { PayId: id, Key: key, Email: email || '', Name: name || '', CreatedAt: Date.now() });
  });
  return id;
}
function payFind_(q) {   // recipient: Pay ID (anyone), ASAX ACCOUNT email (anyone) or staff code
  q = norm_(q); if (!q) throw fail_('BAD', 'Enter who you are paying.');
  const digits = q.replace(/[\s-]/g, '');
  if (/^\d{8}$/.test(digits)) {
    if (luhnDigit_(digits.slice(0, 7)) !== +digits[7]) throw fail_('BAD', 'That Pay ID looks wrong. Check the digits.');
    const r = table_('PayIds').filter(function (x) { return String(x.PayId) === digits; })[0];
    const w = r && payWho_(r.Key); if (w && w.active) return w;
    throw fail_('BAD', 'No ASAX PAY account has that Pay ID.');
  }
  if (q.indexOf('@') > 0) {
    const l = gTable_().filter(function (r) { return String(r.Email).toLowerCase() === q; })[0];
    if (l) { const w = payWho_(norm_(l.StaffCode)); if (w && w.active) return w; }
    const pu = table_('PayUsers').filter(function (r) { return String(r.Email).toLowerCase() === q; })[0];
    if (pu) return payWho_(pu.Key);
    throw fail_('BAD', 'No ASAX PAY account for that email yet. They need to sign in to ASAX PAY once.');
  }
  const w = payWho_(q); if (w && w.staff && w.active) return w;
  throw fail_('BAD', 'No ASAX PAY account found. Use their ASAX ACCOUNT email.');
}
function payUserView_(w, role) {
  const v = w.staff ? userView_(w.u, role) : { code: w.key, name: w.name, roles: ['Customer'], role: 'Customer' };
  v.staff = w.staff; v.email = w.email || ''; v.payId = payIdFor_(w.key, w.email, w.name); return v;
}
function paySession_(key, role, via) {
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), now = Date.now(), exp = now + CONFIG.SESSION_HOURS * 3600000;
  addRow_('Sessions', { Token: token, StaffCode: key, Role: role, Via: 'pay-app', CreatedAt: now, ExpiresAt: exp });
  audit_(key, 'login', 'ASAX PAY app (' + via + ')');
  cacheSession_(token, { code: key, role: role, exp: exp, scope: 'papp' });
  return { token: token, expires: exp };
}
function payAsaxLogin_(p) {
  const upd = updView_(); if (upd.locked) throw fail_('UPDATE', 'System update in progress (' + upd.title + ').');
  const v = asaxVerify_(p.ticket), em = v.email, now = Date.now();
  const link = gTable_().filter(function (r) { return String(r.Email).toLowerCase() === em; })[0];
  let out;
  withLock_(function () {
    if (link) {   // a staff member: same Kian account as in ASAX FINANCE
      const u = findUser_(norm_(link.StaffCode)); if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Account disabled.');
      const role = rolesOf_(u).filter(function (r) { return r.toLowerCase() === String(link.Role).toLowerCase(); })[0] || rolesOf_(u)[0];
      out = paySession_(norm_(u.StaffCode), role, 'asax account'); out.user = payUserView_(payWho_(norm_(u.StaffCode)), role); out.user.email = em; out.needsPin = false;
    } else {      // anyone else
      memoDrop_('PayUsers');
      let pu = table_('PayUsers').filter(function (r) { return String(r.Email).toLowerCase() === em; })[0];
      if (!pu) { pu = { Key: 'u:' + em, Email: em, Name: str_(v.name, 80) || em, PinHash: '', Salt: '', FailCount: 0, LockUntil: 0, CreatedAt: now, LastLogin: now }; addRow_('PayUsers', pu); audit_(pu.Key, 'pay_signup', em); }
      else { if (v.name) pu.Name = str_(v.name, 80); pu.LastLogin = now; putRow_('PayUsers', pu._row, pu); }
      out = paySession_(pu.Key, 'Customer', 'asax account'); out.user = payUserView_({ key: pu.Key, staff: false, name: pu.Name, email: em }, 'Customer'); out.needsPin = !pu.PinHash;
    }
  });
  return out;
}

/* ---- customer side ---- */
function payHome_(p, s) {
  const w = payNeed_(s), ns = notifsFor_(s.code, 15);
  return { user: payUserView_(w, s.role), needsPin: !w.staff && !w.pu.PinHash, kian: kianView_(s.code), merchant: merchView_(merchByCode_(s.code)), notifs: ns, unread: ns.filter(function (n) { return !n.read; }).length, cfg: { feePct: PAY.FEE_PCT, feeCap: PAY.FEE_CAP, min: PAY.MIN, max: PAY.MAX, cats: PAY.CATS }, time: Date.now() };
}
function payLookup_(p, s) { const w = payFind_(p.code); return { code: w.key, name: w.name, email: w.email || '', payId: payIdFor_(w.key, w.email, w.name) }; }
function payAmt_(v) { const a = round2_(num_(v)); if (!(a >= PAY.MIN) || a > PAY.MAX) throw fail_('BAD', 'Amount must be between KES ' + PAY.MIN + ' and KES ' + PAY.MAX.toLocaleString('en-US') + '.'); return a; }
function paySend_(p, s) {
  const me = payNeed_(s); payPinCheck_(me, p.pin);
  const to = payFind_(p.to); if (to.key === s.code) throw fail_('BAD', 'You cannot send money to yourself.');
  const amt = payAmt_(p.amount), ref = str_(p.ref, 60).trim() || payId_('PS'), note = str_(p.note, 80);
  if (hasTx_(s.code, ref)) return { kian: kianView_(s.code), duplicate: true, ref: ref };
  const a = ensureAcct_(s.code);
  if (a.Balance < amt) { addTx_(s.code, { ref: ref, mode: 'send', method: 'staff', name: to.name, amount: amt, currency: 'KES', amountKES: amt, status: 'FAILED', error: 'Insufficient Funds' }); bumpVer_(); return { ok: false, code: 'INSUFFICIENT', error: 'Insufficient Funds', kian: kianView_(s.code) }; }
  setBal_(a, a.Balance - amt);
  addTx_(s.code, { ref: ref, mode: 'send', method: 'staff', name: to.name, amount: amt, currency: 'KES', amountKES: amt, status: 'COMPLETED' });
  const ra = ensureAcct_(to.key); setBal_(ra, ra.Balance + amt);
  addTx_(to.key, { ref: ref, mode: 'in', method: 'staff', name: me.name, amount: amt, currency: 'KES', amountKES: amt, status: 'COMPLETED' });
  payNotify_(to.key, 'Money received', 'KES ' + amt.toLocaleString('en-US') + ' from ' + me.name + (note ? ' \u00b7 ' + note : ''), 'success');
  audit_(s.code, 'transfer', ref + ' KES ' + amt + ' to ' + to.key); bumpVer_();
  return { kian: kianView_(s.code), ref: ref };
}

/* ---- merchant side ---- */
function merchantApply_(p, s) {
  const ex = merchByCode_(s.code);
  if (ex && ex.Status !== 'REJECTED') throw fail_('BAD', ex.Status === 'PENDING' ? 'Your application is already being reviewed.' : 'You already have an ASAX PAY Business account.');
  const biz = str_(p.biz, 60).trim(), cat = str_(p.cat, 30).trim(), phone = str_(p.phone, 20).trim(), addr = str_(p.address, 120).trim(), desc = str_(p.desc, 240).trim();
  if (biz.length < 2) throw fail_('BAD', 'Enter your business name.');
  if (PAY.CATS.indexOf(cat) < 0) throw fail_('BAD', 'Choose a business category.');
  if (!/^[0-9+ ]{9,16}$/.test(phone)) throw fail_('BAD', 'Enter a valid business phone number.');
  if (addr.length < 3) throw fail_('BAD', 'Enter where the business is located.');
  const u = payNeed_(s), id = payId_('M');
  addRow_('Merchants', { Id: id, StaffCode: s.code, BizName: biz, Category: cat, Phone: phone, Email: '', Address: addr, Description: desc, Status: 'PENDING', Till: '', CreatedAt: Date.now(), DecidedAt: 0, DecidedBy: '', Note: '' });
  table_('Users').forEach(function (a) { if (a.Status === 'active' && rolesOf_(a).some(function (r) { return ['ceo', 'admin', 'finance'].indexOf(r.toLowerCase()) >= 0; })) payNotify_(norm_(a.StaffCode), 'New merchant application', biz + ' (' + u.name + ') is waiting for approval in Finance > Merchants.', 'info'); });
  audit_(s.code, 'merchant_apply', biz);
  bumpVer_();
  return { merchant: merchView_(merchByCode_(s.code)) };
}
function merchantMine_(p, s) { return { merchant: merchView_(merchByCode_(s.code)) }; }
function merchantUpdate_(p, s) {
  const m = merchByCode_(s.code); if (!m || (m.Status !== 'APPROVED' && m.Status !== 'PENDING')) throw fail_('BAD', 'No business to update.');
  const biz = str_(p.biz, 60).trim(); if (biz.length < 2) throw fail_('BAD', 'Enter your business name.');
  m.BizName = biz; m.Phone = str_(p.phone, 20).trim() || m.Phone; m.Address = str_(p.address, 120).trim() || m.Address; m.Description = str_(p.desc, 240).trim();
  putRow_('Merchants', m._row, m); audit_(s.code, 'merchant_update', m.Id); bumpVer_();
  return { merchant: merchView_(m) };
}
function merchantLookup_(p, s) {
  const t = String(p.till || '').replace(/\D/g, '');
  if (t.length !== 7 || luhnDigit_(t.slice(0, 6)) !== +t[6]) throw fail_('BAD', 'That till number looks wrong. Check the digits.');
  const m = merchByTill_(t); if (!m) throw fail_('BAD', 'No active business has that till number.');
  return { biz: m.BizName, cat: m.Category, till: String(m.Till), own: norm_(m.StaffCode) === s.code };
}
function merchantPay_(p, s) {
  const code = s.code, u = payNeed_(s);
  payPinCheck_(u, p.pin);
  const m = merchByTill_(p.till); if (!m) throw fail_('BAD', 'That till number is not active.');
  const mc = norm_(m.StaffCode); if (mc === code) throw fail_('BAD', 'You cannot pay your own till.');
  const mu = payWho_(mc); if (!mu || !mu.active) throw fail_('BAD', 'This business cannot receive payments right now.');
  const amt = payAmt_(p.amount), ref = str_(p.ref, 60).trim() || payId_('PT');
  if (hasTx_(code, ref)) return { kian: kianView_(code), duplicate: true, ref: ref };
  const bizLabel = m.BizName + ' \u00b7 Till ' + m.Till, a = ensureAcct_(code);
  if (a.Balance < amt) { addTx_(code, { ref: ref, mode: 'send', method: 'till', name: bizLabel, amount: amt, currency: 'KES', amountKES: amt, status: 'FAILED', error: 'Insufficient Funds' }); bumpVer_(); return { ok: false, code: 'INSUFFICIENT', error: 'Insufficient Funds', kian: kianView_(code) }; }
  const fee = round2_(Math.min(PAY.FEE_CAP, amt * PAY.FEE_PCT / 100)), net = round2_(amt - fee);
  setBal_(a, a.Balance - amt);
  addTx_(code, { ref: ref, mode: 'send', method: 'till', name: bizLabel, amount: amt, currency: 'KES', amountKES: amt, status: 'COMPLETED' });
  const ma = ensureAcct_(mc); setBal_(ma, ma.Balance + net);
  addTx_(mc, { ref: ref, mode: 'in', method: 'till', name: u.name, amount: net, currency: 'KES', amountKES: net, status: 'COMPLETED' });
  try { econFee_(mc, fee, 'ASAX PAY merchant fee \u00b7 Till ' + m.Till, ref); } catch (e) { Logger.log('pay fee: ' + e.message); }
  addRow_('MerchantPays', { Ref: ref, Till: String(m.Till), MerchantCode: mc, PayerCode: code, PayerName: u.name, Amount: amt, Fee: fee, Net: net, Note: str_(p.note, 80), Status: 'COMPLETED', At: Date.now() });
  payNotify_(mc, 'Payment received', 'KES ' + amt.toLocaleString('en-US') + ' from ' + u.name + ' \u00b7 Till ' + m.Till + ' \u00b7 ' + ref, 'success');
  audit_(code, 'till_pay', ref + ' KES ' + amt + ' to till ' + m.Till);
  bumpVer_();
  return { kian: kianView_(code), ref: ref, receipt: { biz: m.BizName, till: String(m.Till), amount: amt, ref: ref, at: Date.now() } };
}
function merchantSales_(p, s) {
  const m = merchByCode_(s.code); if (!m || !m.Till) throw fail_('BAD', 'No active till.');
  const mine = tail_('MerchantPays', 3000).filter(function (r) { return norm_(r.MerchantCode) === s.code && r.Status === 'COMPLETED'; }).reverse();
  const d0 = new Date(Utilities.formatDate(new Date(), 'Africa/Nairobi', "yyyy-MM-dd'T'00:00:00+03:00")).getTime(), T = { today: { n: 0, gross: 0, net: 0 }, all: { n: 0, gross: 0, net: 0 } };
  mine.forEach(function (r) { const k = r.At >= d0 ? ['today', 'all'] : ['all']; k.forEach(function (x) { T[x].n++; T[x].gross += Number(r.Amount) || 0; T[x].net += Number(r.Net) || 0; }); });
  return { totals: T, sales: mine.slice(0, 100).map(function (r) { return { ref: r.Ref, payer: r.PayerName, amt: r.Amount, fee: r.Fee, net: r.Net, note: r.Note, at: r.At }; }) };
}

/* ---- ASAX FINANCE > Merchants (admins, CEO and Finance role) ---- */
function merchantAdminList_(p, s) {
  if (!payAdmin_(s)) throw fail_('DENIED', 'Only the CEO, Admin or Finance team can manage merchants.');
  const vol = {}, pays = tail_('MerchantPays', 4000);
  pays.forEach(function (r) { const v = vol[r.Till] || (vol[r.Till] = { n: 0, gross: 0 }); v.n++; v.gross += Number(r.Amount) || 0; });
  const names = {}; table_('Users').forEach(function (u) { names[norm_(u.StaffCode)] = u.Name; }); table_('PayUsers').forEach(function (u) { names[u.Key] = u.Name; });
  const rows = table_('Merchants'), st = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 };
  rows.forEach(function (m) { if (st[m.Status] !== undefined) st[m.Status]++; });
  const list = rows.slice().reverse().map(function (m) { const v = merchView_(m); v.ownerName = names[v.owner] || v.owner; v.decidedBy = m.DecidedBy; v.sales = vol[String(m.Till)] || { n: 0, gross: 0 }; return v; });
  const recent = pays.slice(-25).reverse().map(function (r) { return { ref: r.Ref, till: r.Till, payer: r.PayerName, amt: r.Amount, fee: r.Fee, at: r.At }; });
  let total = 0, fees = 0; pays.forEach(function (r) { total += Number(r.Amount) || 0; fees += Number(r.Fee) || 0; });
  return { merchants: list, stats: st, volume: round2_(total), fees: round2_(fees), payments: pays.length, recent: recent, fee: { pct: PAY.FEE_PCT, cap: PAY.FEE_CAP } };
}
function merchantDecide_(p, s) {
  if (!payAdmin_(s)) throw fail_('DENIED', 'Only the CEO, Admin or Finance team can manage merchants.');
  const m = table_('Merchants').filter(function (x) { return x.Id === String(p.id || ''); })[0]; if (!m) throw fail_('BAD', 'Merchant not found.');
  const d = String(p.decision || ''), note = str_(p.note, 200).trim(), owner = norm_(m.StaffCode);
  if (d === 'approve') {
    if (m.Status !== 'PENDING' && m.Status !== 'REJECTED') throw fail_('BAD', 'Only pending applications can be approved.');
    if (!m.Till) m.Till = newTill_();
    m.Status = 'APPROVED'; m.Note = note;
    payNotify_(owner, 'Business approved', m.BizName + ' is live on ASAX PAY. Your till number is ' + m.Till + '.', 'success');
  } else if (d === 'reject') {
    if (m.Status !== 'PENDING') throw fail_('BAD', 'Only pending applications can be rejected.');
    if (note.length < 3) throw fail_('BAD', 'Give a short reason so the applicant knows what to fix.');
    m.Status = 'REJECTED'; m.Note = note;
    payNotify_(owner, 'Business application declined', note, 'error');
  } else if (d === 'suspend') {
    if (m.Status !== 'APPROVED') throw fail_('BAD', 'Only active businesses can be suspended.');
    m.Status = 'SUSPENDED'; m.Note = note;
    payNotify_(owner, 'Business suspended', 'Your till ' + m.Till + ' cannot receive payments.' + (note ? ' ' + note : ''), 'error');
  } else if (d === 'reinstate') {
    if (m.Status !== 'SUSPENDED') throw fail_('BAD', 'Only suspended businesses can be reinstated.');
    m.Status = 'APPROVED'; m.Note = note;
    payNotify_(owner, 'Business reinstated', 'Till ' + m.Till + ' can receive payments again.', 'success');
  } else throw fail_('BAD', 'Unknown decision.');
  m.DecidedAt = Date.now(); m.DecidedBy = s.code;
  putRow_('Merchants', m._row, m);
  audit_(s.code, 'merchant_' + d, m.BizName + ' ' + (m.Till || ''));
  bumpVer_();
  return { merchant: merchView_(m) };
}



function doGet(e) {
  // ?format=json keeps the old machine readable status for health checks
  if (e && e.parameter && e.parameter.format === 'json') {
    return json_({ ok: true, service: 'ASAX Finance DB', version: VERSION, ready: !!PropertiesService.getScriptProperties().getProperty('SS_ID') });
  }
  return HtmlService.createHtmlOutput(LANDING_HTML.replace('__VERSION__', VERSION))
    .setTitle('ASAX FINANCE · Engine Online')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// what people see when they open the /exec link in a browser
const LANDING_HTML = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>ASAX FINANCE \u00b7 Engine Online</title>\n<link rel=\"icon\" href=\"https://finance.asax.co.ke/asax-finance.jpeg\">\n<style>\n*{box-sizing:border-box;margin:0;padding:0}\nhtml,body{height:100%;background:#03060c;color:#cfe9ff;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:hidden}\ncanvas#bg{position:fixed;inset:0;width:100%;height:100%}\n.vig{position:fixed;inset:0;background:radial-gradient(ellipse at center,transparent 35%,#03060c 100%);pointer-events:none}\n.scan{position:fixed;left:0;right:0;height:140px;background:linear-gradient(180deg,transparent,rgba(0,229,255,.07),transparent);animation:scan 6s linear infinite;pointer-events:none}\n@keyframes scan{from{top:-140px}to{top:100%}}\n.wrap{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;text-align:center}\n.logoBox{position:relative;width:132px;height:132px;margin-bottom:22px}\n.logoBox img{position:absolute;inset:14px;width:104px;height:104px;border-radius:24px;object-fit:cover;background:#000;box-shadow:0 0 40px rgba(0,229,255,.35);z-index:2}\n.ring{position:absolute;inset:0;border-radius:34px;border:1px solid rgba(0,229,255,.55);animation:ring 3.2s ease-out infinite}\n.ring:nth-child(2){animation-delay:1.06s}.ring:nth-child(3){animation-delay:2.12s}\n@keyframes ring{0%{transform:scale(.8);opacity:.9}100%{transform:scale(1.7);opacity:0}}\nh1{font-size:clamp(28px,6vw,54px);font-weight:900;letter-spacing:.12em;background:linear-gradient(90deg,#00e5ff,#7c4dff,#00ff9d,#00e5ff);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:flow 6s linear infinite}\n@keyframes flow{to{background-position:300% 0}}\n.sub{margin-top:8px;font-size:12px;letter-spacing:.35em;color:#5fb7d4}\n.chips{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin:22px 0 18px}\n.chip{border:1px solid rgba(0,229,255,.25);background:rgba(0,229,255,.05);border-radius:999px;padding:7px 14px;font-size:11px;letter-spacing:.12em;display:flex;align-items:center;gap:8px;backdrop-filter:blur(6px)}\n.dot{width:8px;height:8px;border-radius:50%;background:#00ff9d;box-shadow:0 0 10px #00ff9d;animation:blink 1.4s infinite}\n@keyframes blink{50%{opacity:.25}}\n.term{width:min(560px,94vw);text-align:left;border:1px solid rgba(0,229,255,.2);background:rgba(2,10,18,.72);border-radius:14px;padding:14px 16px;font-size:12px;line-height:1.75;min-height:150px;backdrop-filter:blur(8px);box-shadow:0 0 40px rgba(0,229,255,.08)}\n.term b{color:#00ff9d;font-weight:600}.term i{color:#5fb7d4;font-style:normal}\n.cur{display:inline-block;width:7px;height:13px;background:#00e5ff;vertical-align:-2px;animation:blink 1s steps(1) infinite}\n.bars{display:flex;gap:3px;align-items:flex-end;height:26px;margin-top:18px}\n.bars span{width:4px;background:linear-gradient(#00e5ff,#7c4dff);border-radius:2px;animation:eq 1.2s ease-in-out infinite}\n@keyframes eq{0%,100%{height:5px}50%{height:26px}}\n.foot{position:fixed;bottom:12px;left:0;right:0;text-align:center;font-size:10px;letter-spacing:.2em;color:#3d6f84;z-index:2}\n</style></head><body>\n<canvas id=\"bg\"></canvas><div class=\"vig\"></div><div class=\"scan\"></div>\n<div class=\"wrap\">\n  <div class=\"logoBox\"><div class=\"ring\"></div><div class=\"ring\"></div><div class=\"ring\"></div><img src=\"https://finance.asax.co.ke/asax-finance.jpeg\" alt=\"ASAX FINANCE\"></div>\n  <h1>ASAX FINANCE</h1>\n  <div class=\"sub\">ASAX ENGINE \u00b7 POWERED BY ASAX CLOUD</div>\n  <div class=\"chips\">\n    <div class=\"chip\"><span class=\"dot\"></span>ENGINE ONLINE</div>\n    <div class=\"chip\">v__VERSION__</div>\n    <div class=\"chip\" id=\"clk\">--:--:-- EAT</div>\n    <div class=\"chip\" id=\"up\">UPTIME 00:00:00</div>\n  </div>\n  <div class=\"term\" id=\"term\"></div>\n  <div class=\"bars\" id=\"bars\"></div>\n</div>\n<div class=\"foot\">SECURE ACCESS ONLY \u00b7 ASAX TECH LLC</div>\n<script>\n(function(){\nvar cv=document.getElementById('bg'),g=cv.getContext('2d'),W,H,P=[],mx=-999,my=-999;\nfunction size(){W=cv.width=innerWidth;H=cv.height=innerHeight;P=[];var n=Math.min(110,Math.floor(W*H/14000));for(var i=0;i<n;i++)P.push({x:Math.random()*W,y:Math.random()*H,vx:(Math.random()-.5)*.4,vy:(Math.random()-.5)*.4})}\nsize();addEventListener('resize',size);\naddEventListener('mousemove',function(e){mx=e.clientX;my=e.clientY});addEventListener('touchmove',function(e){mx=e.touches[0].clientX;my=e.touches[0].clientY});\nvar pulses=[];addEventListener('click',function(e){pulses.push({x:e.clientX,y:e.clientY,r:0})});\nfunction draw(){\n  g.clearRect(0,0,W,H);\n  for(var i=0;i<P.length;i++){var a=P[i];a.x+=a.vx;a.y+=a.vy;if(a.x<0||a.x>W)a.vx*=-1;if(a.y<0||a.y>H)a.vy*=-1;\n    var dm=Math.hypot(a.x-mx,a.y-my);if(dm<140){a.x+=(a.x-mx)/dm*1.2;a.y+=(a.y-my)/dm*1.2}\n    g.fillStyle='rgba(0,229,255,.8)';g.fillRect(a.x,a.y,2,2);\n    for(var j=i+1;j<P.length;j++){var b=P[j],d=Math.hypot(a.x-b.x,a.y-b.y);if(d<120){g.strokeStyle='rgba(0,229,255,'+(0.18*(1-d/120))+')';g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke()}}}\n  pulses=pulses.filter(function(p){p.r+=5;g.strokeStyle='rgba(124,77,255,'+Math.max(0,.6-p.r/300)+')';g.beginPath();g.arc(p.x,p.y,p.r,0,6.28);g.stroke();return p.r<300});\n  requestAnimationFrame(draw)}\ndraw();\nvar bars=document.getElementById('bars');for(var i=0;i<28;i++){var s=document.createElement('span');s.style.animationDelay=(i*0.07)+'s';bars.appendChild(s)}\nfunction p2(n){return n<10?'0'+n:''+n}\nvar t0=Date.now();\nsetInterval(function(){var d=new Date(),u=new Date(d.getTime()+(d.getTimezoneOffset()+180)*60000);\n  document.getElementById('clk').textContent=p2(u.getHours())+':'+p2(u.getMinutes())+':'+p2(u.getSeconds())+' EAT';\n  var s=Math.floor((Date.now()-t0)/1000);document.getElementById('up').textContent='SESSION '+p2(Math.floor(s/3600))+':'+p2(Math.floor(s%3600/60))+':'+p2(s%60)},1000);\nvar L=['<i>[boot]</i> ASAX ENGINE kernel <b>online</b>','<i>[sync]</i> backend link established <b>OK</b>','<i>[guard]</i> sessions, PIN and passkey checks <b>armed</b>','<i>[pay]</i> ASAX PAY rails <b>ready</b>','<i>[omni]</i> trading desk and OMNI analyst <b>standing by</b>','<i>[net]</i> all systems <b>operational</b>','<i>[hint]</i> this is the API gateway. </b>'];\nvar term=document.getElementById('term'),k=0;\nfunction nxt(){if(k<L.length){var d=document.createElement('div');d.innerHTML=L[k++];term.appendChild(d);setTimeout(nxt,520)}else{var c=document.createElement('span');c.className='cur';term.lastChild.appendChild(c)}}\nnxt();\n})();\n</script></body></html>\n";

function doPost(e) {
  let out;
  try {
    let body;
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
    catch (err) { throw fail_('BAD', 'Request was not valid JSON.'); }
    
    // Safaricom Callbacks
    if (body && body.Body && body.Body.stkCallback) return json_(mpesaCallback_(body));
    if (body && body.Result) return json_(b2cCallback_(body)); // Handles B2C async responses
    
    out = route_(body || {});
  } catch (err) {
    out = { ok: false, code: err.code || 'SERVER', error: err.code ? err.message : 'Server error: ' + err.message };
    out.message = out.error;   // the checkout UI reads .message
    if (err.sec) out.sec = err.sec;   // Sentinel: lockdown details for the lock screen
  }
  return json_(out);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

const PUBLIC = { 
  ping: ping_, 
  lookup: lookup_, 
  login: login_,
  updateStatus: updateStatus_,   // login screen asks this with no token
  passkeyChallenge: passkeyChallenge_,   // one-time challenge for register / sign-in
  passkeyLogin: passkeyLogin_,
  asaxLogin: asaxLogin_,   // sign in with ASAX ACCOUNT (one-time ticket)
  payAsaxLogin: payAsaxLogin_,   // ASAX PAY app sign-in (staff code + PIN, or ASAX ACCOUNT)
  googleLogin: googleLogin_,   // sign in with a linked Google account
  appVersion: appVersion_,   // login screen + every device asks which app version is current
  deviceLog: deviceLog_, // Explicit request: allows optional sending of device logs without requiring active session tokens
};

const PRIVATE = {
  pull: pull_, poll: poll_, verifyPin: verifyPin_, changePin: changePin_, kvSet: kvSet_,
  notifAdd: notifAdd_, notifMark: notifMark_, notifClear: notifClear_, remSave: remSave_,
  pushRegister: pushRegister_, pushUnregister: pushUnregister_, pushTest: pushTest_, pushStatus: pushStatus_,   // Firebase web push
  asaxStatus: asaxStatus_, asaxUnlink: asaxUnlink_,
  payPin: payPin_, payHome: payHome_, payLookup: payLookup_, paySend: paySend_, merchantApply: merchantApply_, merchantMine: merchantMine_, merchantUpdate: merchantUpdate_, merchantLookup: merchantLookup_, merchantPay: merchantPay_, merchantSales: merchantSales_,   // ASAX PAY
  merchantAdminList: merchantAdminList_, merchantDecide: merchantDecide_,   // Finance > Merchants

  asaxLink: asaxLink_,   // link an ASAX ACCOUNT to this staff code
  googleLink: googleLink_, googleUnlink: googleUnlink_, googleStatus: googleStatus_,   // link / unlink a Google account
  chatSend: chatSend_, topup: topup_, transfer: transfer_, logout: logout_,
  userList: userList_, userAdd: userAdd_, userUpdate: userUpdate_,
  stkPush: stkPush_, stkStatus: stkStatus_,
  initiate_payment: initiatePayment_, check_status: checkStatus_,
  b2c_payment: b2c_payment_,         // Added explicitly per requirements
  tradeSave: tradeSave_, tradeList: tradeList_, tradeFeed: tradeFeed_, omniKeySet: omniKeySet_, omniKeyGet: omniKeyGet_,   // ASAX OMNI paper trading
  passkeyRegister: passkeyRegister_, passkeyList: passkeyList_, passkeyRemove: passkeyRemove_,
  themeGet: themeGet_, themeSave: themeSave_,   // ASAX Studio
  kvGet: kvGet_, news: news_, newsRefresh: newsRefresh_,
  payLite: payLite_, finOverview: finOverview_, payStaff: payStaff_, payMine: payMine_, paySet: paySet_, runCreate: runCreate_, runList: runList_, runGet: runGet_, runPay: runPay_, apprList: apprList_, apprCreate: apprCreate_, apprAct: apprAct_,
  withdrawRequest: withdrawRequest_,  // Added explicitly per requirements
  // Economy + versions (v2.0.0)
  econMine: econMine_, econCheckin: econCheckin_, econStake: econStake_, econUnstake: econUnstake_, econLedger: econLedger_, econCompany: econCompany_, econVerify: econVerify_, econEventAdd: econEventAdd_, econEventEnd: econEventEnd_,
  appVersions: appVersions_, appRegister: appRegister_, appForce: appForce_, appInstalled: appInstalled_, appStatus: appStatus_, appVerify: appVerify_, appSeal: appSeal_,
  // ASAX Sentinel (v2.1.0)
  secStatus: secStatus_, secSetKey: secSetKey_, secUnlock: secUnlock_, secBeat: secBeat_, secAdminList: secAdminList_, secAdminLock: secAdminLock_, secAdminUnlock: secAdminUnlock_, secAdminResetKey: secAdminResetKey_, secAdminDevDel: secAdminDevDel_, secDeny: secDeny_, secRegister: secRegister_, secTemp: secTemp_, secDevices: secDevices_, secDeviceRemove: secDeviceRemove_,
  // ASAX Engine
  engineSync: engineSync_, engineSavePrefs: engineSavePrefs_, engineBeat: engineBeat_, engineAck: engineAck_, engineLogPush: engineLogPush_,
  engFleet: engFleet_, engPolicyList: engPolicyList_, engPolicySet: engPolicySet_, engPolicyDel: engPolicyDel_, engCmdSend: engCmdSend_, engCmdList: engCmdList_, engLogList: engLogList_, engKick: engKick_,
  // ASAX Mail
  mailInit: mailInit_, mailList: mailList_, mailGet: mailGet_, mailSend: mailSend_, mailMark: mailMark_, mailEmptyTrash: mailEmptyTrash_, mailCounts: mailCounts_,
  mailAdminOverview: mailAdminOverview_, mailAdminBox: mailAdminBox_, mailAdminBoxDel: mailAdminBoxDel_, mailAdminList: mailAdminList_, mailAdminListDel: mailAdminListDel_, mailAdminProvision: mailAdminProvision_, mailAdminLog: mailAdminLog_,
  // ASAX Profiler (v2.3.0)
  profBeat: profBeat_, profAdminList: profAdminList_, profAdminGet: profAdminGet_, profAdminSnapshot: profAdminSnapshot_,
  profConsentGet: profConsentGet_, profConsentSet: profConsentSet_,
  profFolderUnlock: profFolderUnlock_, profFolderSetKey: profFolderSetKey_, profFolderList: profFolderList_, profFolderGet: profFolderGet_,
  // ASAX Academy (Terminal > Academy progress, trading plan, leaderboard)
  poolFeed: poolFeed_, poolState: poolState_, poolTick: poolTick_, poolAlloc: poolAlloc_, poolRecall: poolRecall_, poolLoan: poolLoan_, poolLoanDecide: poolLoanDecide_, poolRepay: poolRepay_, poolSetup: poolSetup_, deskSet: deskSet_, poolMaster: poolMaster_, auditUser: auditUser_,
  acadSave: acadSave_, acadGet: acadGet_, acadBoard: acadBoard_, adminStats: adminStats_, roomPost: roomPost_, roomPoll: roomPoll_,
  // Gmail sender (admin only)
  gmailSend: gmailSend_, gmailStatus: gmailStatus_, gmailLog: gmailLog_, gmailReplies: gmailReplies_, gmailThread: gmailThread_
};
const READONLY = ['appStatus', 'poolState', 'poolTick', 'auditUser', 'gmailStatus', 'gmailLog', 'gmailReplies', 'gmailThread', 'roomPoll', 'adminStats', 'acadGet', 'acadBoard', 'secStatus', 'secAdminList', 'secDevices', 'appVersion', 'appVersions', 'econLedger', 'econVerify', 'ping', 'tradeList', 'tradeFeed', 'omniKeyGet', 'lookup', 'pull', 'poll', 'userList', 'updateStatus', 'passkeyChallenge', 'kvGet', 'passkeyList', 'news', 'newsRefresh', 'finOverview', 'payStaff', 'payMine', 'runList', 'runGet', 'apprList',
  'engineSync', 'engineBeat', 'engFleet', 'engPolicyList', 'engCmdList', 'engLogList', 'mailInit', 'mailList', 'mailGet', 'mailCounts', 'mailAdminOverview', 'mailAdminLog', 'profBeat', 'profAdminList', 'profAdminGet', 'profConsentGet', 'profFolderList', 'profFolderGet',
  'login', 'passkeyLogin', 'googleLogin', 'poolTick', 'payAsaxLogin', 'payHome', 'payLookup', 'merchantMine', 'merchantLookup', 'merchantSales', 'merchantAdminList'];   // sign-ins lock only around their own writes (see login_)   // these take their own lock only when they write

function route_(b) {
  const a = String(b.action || '');
  const pub = PUBLIC[a], priv = PRIVATE[a];
  if (!pub && !priv) throw fail_('BAD', 'Unknown action.');
  const mutating = READONLY.indexOf(a) < 0;
  let lock = null;
  if (mutating) {
    lock = LockService.getScriptLock();
    try { lock.waitLock(12000); } catch (e) { throw fail_('BUSY', 'Server is busy. Please try again.'); }
  }
  _pushDefer = true;
  try {
    const s = priv ? auth_(b) : null;
    if (s) profTouch_(s, b, a);   // ASAX Profiler: learns from every signed-in request
    return Object.assign({ ok: true }, (pub || priv)(b, s));
  } finally {
    if (lock) lock.releaseLock();
    _pushDefer = false;
    pushFlush_();   // device alerts go out only now, so they never keep other people waiting
  }
}


/* ============================================================================
 *  ASAX ACADEMY  (Terminal > Academy)
 * ============================================================================
 *  One row per staff member in the Academy tab: rank, XP, lessons done, Chart Dojo results and the
 *  trading plan they wrote. The browser also keeps a copy under asax_acad_v1 (per-user key/value
 *  sync), this tab adds the admin view and the team leaderboard.
 *  Saves are MERGED, never overwritten: XP only goes up, finished lessons are unioned and the
 *  longer Dojo history wins, so an old tab or device can never wipe your progress.
 *  Run setup() once to create the Academy tab, then redeploy a New version.
 */
const ACAD_RANKS = [[0, 'Rookie'], [100, 'Apprentice'], [300, 'Trader'], [700, 'Pro'], [1500, 'Market Wizard']];
function acadRank_(xp) { let r = ACAD_RANKS[0][1]; ACAD_RANKS.forEach(function (x) { if (xp >= x[0]) r = x[1]; }); return r; }
function acadRow_(code) { const rows = table_('Academy'); for (let i = 0; i < rows.length; i++) if (rows[i].StaffCode === code) return rows[i]; return null; }
function acadClean_(d) {
  d = d && typeof d === 'object' ? d : {};
  const done = {}; if (d.done && typeof d.done === 'object') Object.keys(d.done).slice(0, 60).forEach(function (k) { if (d.done[k] && /^\d{1,3}$/.test(k)) done[k] = 1; });
  const dj = d.dojo && typeof d.dojo === 'object' ? d.dojo : {}, n = Math.max(0, Math.min(100000, Math.floor(Number(dj.n) || 0)));
  return {
    xp: Math.max(0, Math.min(100000, Math.floor(Number(d.xp) || 0))), done: done,
    dojo: { n: n, w: Math.max(0, Math.min(n, Math.floor(Number(dj.w) || 0))), r: round2_(Math.max(-100000, Math.min(100000, Number(dj.r) || 0))), hist: (Array.isArray(dj.hist) ? dj.hist : []).slice(-40).map(Number).filter(isFinite) },
    planSaved: d.planSaved ? 1 : 0, plan: d.plan && typeof d.plan === 'object' && JSON.stringify(d.plan).length < 12000 ? d.plan : null
  };
}
function acadMerge_(a, b) {
  const done = {}; Object.keys(a.done || {}).concat(Object.keys(b.done || {})).forEach(function (k) { done[k] = 1; });
  const dojo = (b.dojo && b.dojo.n >= ((a.dojo || {}).n || 0)) ? b.dojo : (a.dojo || { n: 0, w: 0, r: 0, hist: [] });
  return { xp: Math.max(a.xp || 0, b.xp || 0), done: done, dojo: dojo, planSaved: (a.planSaved || b.planSaved) ? 1 : 0, plan: b.plan || a.plan || null };
}
function acadSave_(p, s) {
  const inc = acadClean_(p.data), prev = acadRow_(s.code); let old = {};
  if (prev) { try { old = acadClean_(JSON.parse(prev.Data || '{}')); } catch (e) { old = {}; } }
  const m = acadMerge_(old, inc), u = findUser_(s.code), lessons = Object.keys(m.done).length;
  const text = str_(p.planText, 8000) || (prev ? prev.Plan : '');
  const row = {
    StaffCode: s.code, Name: u ? u.Name : s.code, Rank: acadRank_(m.xp), XP: m.xp, Lessons: lessons, DojoTrades: m.dojo.n,
    DojoWinPct: m.dojo.n ? Math.round(m.dojo.w / m.dojo.n * 100) : 0, DojoR: m.dojo.r, PlanSaved: m.planSaved ? 'yes' : '', Plan: text,
    Data: JSON.stringify(m), UpdatedAt: Date.now()
  };
  if (prev) putRow_('Academy', prev._row, row); else addRow_('Academy', row);
  return { data: m, rank: row.Rank, xp: m.xp };
}
function acadGet_(p, s) {
  const r = acadRow_(s.code); if (!r) return { data: null };
  try { return { data: acadClean_(JSON.parse(r.Data || '{}')), rank: r.Rank }; } catch (e) { return { data: null }; }
}
function acadBoard_(p, s) {
  const rows = table_('Academy').filter(function (r) { return r.StaffCode && Number(r.XP) > 0; })
    .sort(function (a, b) { return Number(b.XP) - Number(a.XP) || Number(b.Lessons) - Number(a.Lessons); });
  return {
    rows: rows.slice(0, 25).map(function (r, i) { return { pos: i + 1, code: r.StaffCode, name: r.Name, rank: r.Rank, xp: Number(r.XP), lessons: Number(r.Lessons), trades: Number(r.DojoTrades), win: Number(r.DojoWinPct), plan: r.PlanSaved === 'yes' }; }),
    total: rows.length
  };
}


/* ============================================================================
 *  PRO DESK ADMIN ANALYTICS + SERVER ALERTS
 * ============================================================================
 *  The Pro Desk journal, guardian limits and alerts live in the per-user key asax_pro_v1 (synced like
 *  every other asax_ key). adminStats reads them with the Academy tab so admins see learning and trading
 *  behaviour per person. alertsTick checks price alerts on a timer and sends a notification.
 *  After deploying, run installAlertsTrigger once (checks every 5 minutes).
 */
function proLoad_() {
  const parts = {}; table_('Data').forEach(function (r) { if (r.Key === 'asax_pro_v1') (parts[r.Scope] = parts[r.Scope] || []).push(r); });
  const out = {}; Object.keys(parts).forEach(function (c) { try { out[c] = JSON.parse(parts[c].sort(function (x, y) { return Number(x.Part) - Number(y.Part); }).map(function (x) { return x.Value; }).join('')); } catch (e) { out[c] = {}; } });
  return out;
}
function adminStats_(p, s) {
  if (!isAdmin_(s)) throw fail_('AUTH', 'Admins only.');
  const acad = {}; table_('Academy').forEach(function (r) { acad[r.StaffCode] = r; }); const pro = proLoad_(), now = Date.now(), MISTAKE = ['Revenge trade', 'Moved stop', 'Oversized', 'Overtraded', 'FOMO'];
  const rows = table_('Users').filter(function (u) { return u.StaffCode; }).map(function (u) {
    const a = acad[u.StaffCode] || {}, o = pro[u.StaffCode] || {}, j = Array.isArray(o.j) ? o.j : [];
    const w = j.filter(function (x) { return Number(x.r) > 0; }).length, tot = round2_(j.reduce(function (q, x) { return q + (Number(x.r) || 0); }, 0));
    return { code: u.StaffCode, name: u.Name, last: u.LastLogin, rank: a.Rank || 'Rookie', xp: Number(a.XP) || 0, lessons: Number(a.Lessons) || 0, dojo: Number(a.DojoTrades) || 0, plan: a.PlanSaved === 'yes', journal: j.length, win: j.length ? Math.round(w / j.length * 100) : 0, totalR: tot, alerts: Array.isArray(o.al) ? o.al.length : 0, breaks: j.filter(function (x) { return MISTAKE.indexOf(x.tag) >= 0; }).length };
  }).sort(function (x, y) { return y.xp - x.xp; });
  const n = rows.length || 1;
  return { rows: rows, totals: { users: rows.length, active7: rows.filter(function (r) { return Number(r.last) > now - 7 * 864e5; }).length, avgXp: Math.round(rows.reduce(function (q, r) { return q + r.xp; }, 0) / n), journal: rows.reduce(function (q, r) { return q + r.journal; }, 0), planPct: Math.round(rows.filter(function (r) { return r.plan; }).length / n * 100), breaks: rows.reduce(function (q, r) { return q + r.breaks; }, 0) } };
}
function alertPrice_(sym) {
  const url = /USDT$/.test(sym) ? 'https://data-api.binance.vision/api/v3/ticker/price?symbol=' + encodeURIComponent(sym) : 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(sym) + '?range=1d&interval=1m';
  const j = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } }).getContentText());
  return /USDT$/.test(sym) ? Number(j.price) : Number(j.chart.result[0].meta.regularMarketPrice);
}
function alertsTick() {
  const pro = proLoad_(), cache = {}; let fired = 0;
  Object.keys(pro).forEach(function (code) {
    const o = pro[code]; if (!o || !Array.isArray(o.al)) return; let changed = false;
    o.al.forEach(function (a) {
      if (a.fired || (a.type !== 'above' && a.type !== 'below')) return;
      try {
        const px = cache[a.sym] || (cache[a.sym] = alertPrice_(a.sym)); const hit = a.type === 'above' ? px >= a.val : px <= a.val;
        if (hit) { a.fired = Date.now(); changed = true; fired++; addRowLocked_('Notifications', { Id: newId_('N'), StaffCode: code, Title: 'Price alert', Body: a.sym + (a.type === 'above' ? ' rose to ' : ' fell to ') + px + ' (alert ' + a.val + ')', Type: 'info', Read: '', Timestamp: Date.now() }); }
      } catch (e) {}
    });
    if (changed) { try { withLock_(function () { kvSet_({ items: [{ k: 'asax_pro_v1', v: JSON.stringify(o) }] }, { code: code }); }); } catch (e) {} }
  });
  return fired;
}
function addRowLocked_(name, obj) {   // short lock for the write, device push after it
  const d = _pushDefer; _pushDefer = true;
  try { withLock_(function () { addRow_(name, obj); }); } finally { _pushDefer = d; }
  if (!d) pushFlush_();
}
function installAlertsTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'alertsTick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('alertsTick').timeBased().everyMinutes(5).create();
}

/* ASAX TRADING ROOM: team chat, shared setups and levels (Terminal > Studio). Run setup() to create the RoomMsgs tab. */
function roomPost_(p, s) {
  const kind = ['chat', 'call', 'level'].indexOf(p.kind) >= 0 ? p.kind : 'chat', text = str_(p.text, 400).trim(); if (!text) throw fail_('BAD', 'Empty message.');
  if (kind === 'level' && !isAdmin_(s) && String(findUser_(s.code).Roles || '').indexOf('Manager') < 0) throw fail_('AUTH', 'Only managers and admins can post levels.');
  const u = findUser_(s.code), now = Date.now();
  addRow_('RoomMsgs', { Id: newId_('R'), StaffCode: s.code, Name: u ? u.Name : s.code, Kind: kind, Text: text, Data: str_(p.data, 600), Timestamp: now });
  return { ts: now };
}
function roomPoll_(p, s) {
  const since = Number(p.since) || 0, cut = Math.max(since, Date.now() - 864e5);
  const rows = tail_('RoomMsgs', 200).filter(function (r) { return Number(r.Timestamp) > cut; }).map(function (r) { return { code: r.StaffCode, name: r.Name, kind: r.Kind, text: r.Text, data: r.Data, ts: Number(r.Timestamp) }; });
  return { rows: rows.slice(-80) };
}

/* ============================================================================
 *  GMAIL SENDER + REPLIES  (admin only)
 * ============================================================================
 *  Sends real e-mail (announcements, notices, shared reports) FROM the Google account that owns this
 *  script ("Execute as: Me"). Only CEO / Admin sessions can use it, the PIN is checked on every send,
 *  and every send is logged in the 'GmailOut' sheet together with its Gmail thread id.
 *  REPLIES: only conversations that were started from ASAX FINANCE can be read here (the thread ids
 *  come from the GmailOut sheet), so the rest of the inbox is never touched or shown. Those
 *  conversations also get the Gmail label "ASAX FINANCE".
 *  First time (and after this update): run  gmailAuthorize  once from the editor, accept the
 *  permission prompt, then Deploy > Manage deployments > Edit > New version.
 *  Limits are Google's: about 100 recipients/day on free Gmail, about 1,500 on Workspace.
 * ============================================================================ */
const GMAIL = { MAX_RECIPIENTS: 100, MAX_BODY: 120000, BRAND: 'ASAX TECH LLC', LABEL: 'ASAX FINANCE', LOGO: 'https://finance.asax.co.ke/asax-finance.jpeg' };

/** Run once from the editor: triggers Google's permission prompt (send mail + read replies). */
function gmailAuthorize() {
  const lb = gmailLabel_();
  Logger.log('Sending as ' + gmailFrom_() + ' | quota left today: ' + MailApp.getRemainingDailyQuota() + ' | label: ' + (lb ? lb.getName() : 'not created'));
}
function gmailFrom_() {
  try { return Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}
function gmailLabel_() { try { return GmailApp.getUserLabelByName(GMAIL.LABEL) || GmailApp.createLabel(GMAIL.LABEL); } catch (e) { return null; } }
function gmailEnsure_() {
  const c = CacheService.getScriptCache(); if (c.get('gm_ok')) return;
  ensureSheet_(ss_(), 'GmailOut'); c.put('gm_ok', '1', 21600);     // creates the sheet / adds the Thread column, never deletes data
}
function gmailEsc_(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function gmailClip_(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, n); }
function gmailList_(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,;\s\n]+/), seen = {}, ok = [], bad = [];
  arr.forEach(function (x) {
    const a = String(x || '').trim().toLowerCase().replace(/^.*<([^>]+)>\s*$/, '$1');
    if (!a || seen[a]) return; seen[a] = 1;
    if (/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(a)) ok.push(a); else bad.push(a);
  });
  return { ok: ok, bad: bad };
}
function gmailPara_(t) { return gmailEsc_(t).split(/\n{2,}/).map(function (p) { return '<p style="margin:0 0 10px">' + p.replace(/\n/g, '<br>') + '</p>'; }).join(''); }

/** Branded wrapper. bare = the content already has its own title. */
function gmailHtml_(subject, body, isHtml, bare) {
  const inner = isHtml ? body : gmailPara_(body).replace(/margin:0 0 10px/g, 'margin:0 0 14px');
  return '<div style="background:#eef2f7;padding:24px 10px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #dbe3ee">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0b2447"><tr><td style="padding:16px 22px;width:60px"><img src="' + GMAIL.LOGO + '" width="48" height="48" alt="ASAX" style="display:block;border-radius:10px;border:1px solid rgba(255,255,255,.25)"></td>' +
    '<td style="padding:16px 0;color:#ffffff"><div style="font-size:17px;font-weight:bold;letter-spacing:.08em">' + gmailEsc_(GMAIL.LABEL) + '</div><div style="font-size:11px;color:#9fb6d9;letter-spacing:.06em;margin-top:2px">' + gmailEsc_(GMAIL.BRAND) + ' \u00b7 finance.asax.co.ke</div></td></tr></table>' +
    '<div style="height:4px;background:linear-gradient(90deg,#00c2d1,#2563eb,#7c3aed)"></div>' +
    '<div style="padding:26px 24px;color:#1f2937;font-size:15px;line-height:1.6">' + (bare ? '' : '<h2 style="margin:0 0 16px;font-size:20px;color:#0b2447">' + gmailEsc_(subject) + '</h2>') + inner + '</div>' +
    '<div style="padding:16px 24px;background:#f8fafc;color:#6b7280;font-size:11px;line-height:1.6;border-top:1px solid #e3e8f0">Sent via <b>ASAX FINANCE</b> \u00b7 powered by ASAX CLOUD \u00b7 <a href="https://finance.asax.co.ke" style="color:#2563eb;text-decoration:none">finance.asax.co.ke</a><br>Confidential: prepared for the named recipients. Figures come from ASAX FINANCE records at the time shown. Trading and market figures are not guaranteed returns; markets can lose money.</div></div></div>';
}

/* ---- structured "share" payloads: { kind, title, subtitle, facts:[[label,value]], sections:[{heading,text,kv,table:{head,rows}}], link, linkText } ---- */
const GMAIL_KINDS = { news: ['NEWS', '#2563eb'], portfolio: ['PORTFOLIO', '#059669'], journal: ['TRADE JOURNAL', '#7c3aed'], finance: ['FINANCE', '#0891b2'], payslip: ['PAYSLIP', '#0891b2'], report: ['REPORT', '#0b2447'] };
function gmailShare_(sh, who, note) {
  sh = sh && typeof sh === 'object' ? sh : {};
  const k = GMAIL_KINDS[sh.kind] ? sh.kind : 'report', C = gmailClip_;
  const x = { kind: k, label: GMAIL_KINDS[k][0], color: GMAIL_KINDS[k][1], title: C(sh.title, 150) || 'Shared from ASAX FINANCE', sub: C(sh.subtitle, 200),
    link: /^https?:\/\//i.test(String(sh.link || '')) ? C(sh.link, 500) : '', linkText: C(sh.linkText, 40) || 'Open', facts: [], sections: [], note: C(note, 2000), by: who, id: 'AX-' + Utilities.formatDate(new Date(), 'Africa/Nairobi', 'yyyyMMdd-HHmm') + '-' + Math.floor(100 + Math.random() * 900),
    when: Utilities.formatDate(new Date(), 'Africa/Nairobi', 'd MMM yyyy, HH:mm') + ' EAT' };
  (Array.isArray(sh.facts) ? sh.facts : []).slice(0, 18).forEach(function (f) { if (Array.isArray(f) && f.length >= 2) x.facts.push([C(f[0], 40), C(f[1], 80)]); });
  (Array.isArray(sh.sections) ? sh.sections : []).slice(0, 20).forEach(function (s) {
    if (!s || typeof s !== 'object') return;
    const o = { h: C(s.heading, 80), text: C(s.text, 3000), kv: [], head: [], rows: [] };
    (Array.isArray(s.kv) ? s.kv : []).slice(0, 80).forEach(function (r) { if (Array.isArray(r) && r.length >= 2) o.kv.push([C(r[0], 70), C(r[1], 140)]); });
    if (s.table && Array.isArray(s.table.head)) {
      o.head = s.table.head.slice(0, 9).map(function (c) { return C(c, 40); });
      (Array.isArray(s.table.rows) ? s.table.rows : []).slice(0, 150).forEach(function (r) { if (Array.isArray(r)) o.rows.push(r.slice(0, o.head.length).map(function (c) { return C(c, 120); })); });
    }
    x.sections.push(o);
  });
  return x;
}
function gmailShareText_(x) {
  const L = [x.label + ' | ' + x.title]; if (x.sub) L.push(x.sub);
  if (x.note) L.push('', x.note);
  if (x.facts.length) { L.push(''); x.facts.forEach(function (f) { L.push(f[0] + ': ' + f[1]); }); }
  x.sections.forEach(function (s) {
    L.push('', s.h.toUpperCase()); if (s.text) L.push(s.text);
    s.kv.forEach(function (k) { L.push(k[0] + ': ' + k[1]); });
    if (s.head.length) { L.push(s.head.join(' | ')); s.rows.forEach(function (r) { L.push(r.join(' | ')); }); }
  });
  if (x.link) L.push('', x.linkText + ': ' + x.link);
  L.push('', 'Shared from ASAX FINANCE by ' + x.by + ' on ' + x.when);
  return L.join('\n');
}
function gmailShareHtml_(x) {
  const E = gmailEsc_, c = x.color, num = /^[-+\u2212]?\s*(KES|USD|\$)?\s*[\d,.]+\s*%?(\/day)?$/i;
  let h = '<div style="margin:0 0 6px"><span style="display:inline-block;background:' + c + ';color:#ffffff;font:bold 11px Arial;letter-spacing:.1em;padding:4px 10px;border-radius:999px">' + E(x.label) + '</span></div>' +
    '<h1 style="margin:10px 0 4px;font-size:22px;line-height:1.3;color:#0b2447">' + E(x.title) + '</h1>';
  if (x.sub) h += '<div style="color:#6b7280;font-size:13px;margin:0 0 16px">' + E(x.sub) + '</div>';
  if (x.note) h += '<div style="border-left:4px solid ' + c + ';background:#f8fafc;padding:12px 14px;margin:0 0 18px;border-radius:0 8px 8px 0">' + gmailPara_(x.note) + '</div>';
  const clr = function (v) { v = String(v); return /^[+]/.test(v) ? '#16a34a' : /^[-\u2212]\s*(KES|USD|\$)?\s*[\d.,]/.test(v) ? '#dc2626' : '#0b2447'; };
  h += '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;background:#f8fafc;border:1px solid #e3e8f0;border-radius:10px;font-size:12px"><tr>' +
    [['Report ID', x.id], ['Generated', x.when], ['Prepared by', x.by], ['Currency', 'KES unless stated']].map(function (m) { return '<td style="padding:9px 12px;vertical-align:top"><div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.06em">' + E(m[0]) + '</div><div style="font-weight:bold;color:#0b2447;margin-top:2px">' + E(m[1]) + '</div></td>'; }).join('') + '</tr></table>';
  if (x.facts.length) {
    h += '<div style="font:bold 11px Arial;letter-spacing:.12em;color:#6b7280;margin:6px 0 8px">KEY FIGURES</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px"><tr>';
    x.facts.forEach(function (f, i) {
      if (i && i % 3 === 0) h += '</tr><tr>';
      h += '<td width="33%" style="padding:4px;vertical-align:top"><div style="border:1px solid #e3e8f0;border-top:3px solid ' + c + ';border-radius:10px;padding:10px 12px;background:#ffffff"><div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.06em">' + E(f[0]) + '</div><div style="font-size:17px;font-weight:bold;margin-top:4px;color:' + clr(f[1]) + '">' + E(f[1]) + '</div></div></td>';
    });
    for (let z = x.facts.length % 3; z && z < 3; z++) h += '<td width="33%"></td>';
    h += '</tr></table>';
  }
  x.sections.forEach(function (s) {
    if (s.h) h += '<h3 style="margin:20px 0 8px;font-size:15px;color:#0b2447;border-bottom:2px solid ' + c + ';padding-bottom:4px">' + E(s.h) + '</h3>';
    if (s.text) h += '<div style="margin:0 0 10px">' + gmailPara_(s.text) + '</div>';
    if (s.kv.length) {
      h += '<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e3e8f0;margin:0 0 10px">';
      s.kv.forEach(function (k, i) { h += '<tr style="background:' + (i % 2 ? '#ffffff' : '#f8fafc') + '"><td style="padding:7px 10px;color:#6b7280;width:48%">' + E(k[0]) + '</td><td style="padding:7px 10px;font-weight:bold;text-align:right">' + E(k[1]) + '</td></tr>'; });
      h += '</table>';
    }
    if (s.head.length) {
      h += '<div style="overflow-x:auto"><table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;border:1px solid #e3e8f0;margin:0 0 10px"><tr>';
      s.head.forEach(function (t, i) { h += '<th style="background:#0b2447;color:#ffffff;padding:8px 10px;text-align:' + (i ? 'right' : 'left') + ';font-size:12px">' + E(t) + '</th>'; });
      h += '</tr>';
      s.rows.forEach(function (r, i) {
        h += '<tr style="background:' + (i % 2 ? '#ffffff' : '#f8fafc') + '">';
        r.forEach(function (cell, j) { h += '<td style="padding:7px 10px;border-top:1px solid #eef1f6;text-align:' + (j ? 'right' : 'left') + (j === 0 ? ';font-weight:bold' : '') + (j && clr(cell) !== '#0b2447' ? ';color:' + clr(cell) + ';font-weight:bold' : '') + '">' + E(cell) + '</td>'; });
        h += '</tr>';
      });
      h += '</table></div><div style="font-size:11px;color:#9ca3af;margin:0 0 12px">' + s.rows.length + ' row' + (s.rows.length === 1 ? '' : 's') + '</div>';
    }
  });
  if (x.link) h += '<div style="margin:22px 0 4px"><a href="' + E(x.link) + '" style="background:' + c + ';color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:bold;display:inline-block">' + E(x.linkText) + '</a></div>';
  h += '<div style="margin-top:22px;padding-top:12px;border-top:1px solid #e3e8f0;color:#6b7280;font-size:12px">Shared by ' + E(x.by) + ' \u00b7 ' + E(x.when) + '</div>';
  return h;
}

function gmailStatus_(p, s) {
  needAdmin_(s);
  let quota = 0; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) {}
  return { from: gmailFrom_(), quota: quota, maxRecipients: GMAIL.MAX_RECIPIENTS };
}

/** { to, cc, bcc, subject, body, html, hide, name, replyTo, pin }  or  { to, share:{...}, note, hide, pin } */
function gmailSend_(p, s) {
  needAdmin_(s);
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  checkPin_(u, p.pin);
  const to = gmailList_(p.to), cc = gmailList_(p.cc), bcc = gmailList_(p.bcc), bad = to.bad.concat(cc.bad, bcc.bad);
  if (bad.length) throw fail_('BAD', 'Not a valid e-mail address: ' + bad.slice(0, 3).join(', ') + (bad.length > 3 ? ' (+' + (bad.length - 3) + ' more)' : ''));
  const sx = p.share ? gmailShare_(p.share, u.Name + ' (' + s.code + ')', p.note) : null;
  const subject = str_(p.subject || (sx ? sx.label + ': ' + sx.title : ''), 200).trim();
  const body = sx ? gmailShareText_(sx) : String(p.body == null ? '' : p.body), isHtml = !sx && (p.html === true || p.html === 'true');
  if (!subject) throw fail_('BAD', 'Write a subject.');
  if (!body.trim()) throw fail_('BAD', 'The message is empty.');
  if (body.length > GMAIL.MAX_BODY) throw fail_('BAD', 'Message is too long.');
  const from = gmailFrom_(), hide = p.hide !== false && p.hide !== 'false';   // hide = recipients go in BCC so nobody sees the others
  let main = to.ok, hidden = bcc.ok.slice();
  if (hide && main.length > 1) { hidden = hidden.concat(main); main = []; }
  if (!to.ok.length && !hidden.length) throw fail_('BAD', 'Add at least one recipient.');
  if (!main.length) { if (!from) throw fail_('BAD', 'Could not read the sending account. Run gmailAuthorize from the editor.'); main = [from]; }
  const all = {}; main.concat(cc.ok, hidden).forEach(function (a) { all[a] = 1; });
  const count = Object.keys(all).filter(function (a) { return a !== from; }).length || 1;
  if (count > GMAIL.MAX_RECIPIENTS) throw fail_('BAD', 'Too many recipients (limit ' + GMAIL.MAX_RECIPIENTS + ' per message).');
  let quota = 0; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) { throw fail_('GMAIL', 'Mail permission missing. Run gmailAuthorize once from the Apps Script editor, accept the prompt, then redeploy.'); }
  if (quota < count) throw fail_('GMAIL', 'Daily Google mail quota is too low (' + quota + ' left, ' + count + ' needed). It resets within 24 hours.');
  const id = newId_('G'), html = sx ? gmailHtml_(subject, gmailShareHtml_(sx), true, true) : gmailHtml_(subject, body, isHtml, false);
  const plain = isHtml ? subject + '\n\n' + body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : body;
  const name = str_(p.name, 60).trim() || GMAIL.BRAND, rp = gmailList_(p.replyTo).ok[0] || '';
  gmailEnsure_();
  let thread = '';
  try {
    try {                                                           // preferred: a draft that we send, so we learn the Gmail thread and can show replies later
      const d = { htmlBody: html, name: name }; if (cc.ok.length) d.cc = cc.ok.join(','); if (hidden.length) d.bcc = hidden.join(','); if (rp) d.replyTo = rp;
      const th = GmailApp.createDraft(main.join(','), subject, plain, d).send().getThread();
      thread = th.getId();
      try { const lb = gmailLabel_(); if (lb) th.addLabel(lb); } catch (e) { /* label is a nicety */ }
    } catch (e1) {
      if (thread) throw e1;
      const o = { to: main.join(','), subject: subject, body: plain, htmlBody: html, name: name };   // no Gmail permission yet: still send, replies just will not show here
      if (cc.ok.length) o.cc = cc.ok.join(','); if (hidden.length) o.bcc = hidden.join(','); if (rp) o.replyTo = rp;
      MailApp.sendEmail(o);
    }
  } catch (e) {
    addRow_('GmailOut', { Id: id, Time: Date.now(), By: s.code, To: main.join(', '), Cc: cc.ok.join(', '), Bcc: hidden.length + ' hidden', Subject: subject, Count: count, Status: 'FAILED', Error: str_(e.message, 200), Thread: '' });
    audit_(s.code, 'gmail_fail', subject + ' | ' + e.message);
    throw fail_('GMAIL', 'Google refused to send: ' + str_(e.message, 160));
  }
  addRow_('GmailOut', { Id: id, Time: Date.now(), By: s.code, To: main.join(', ').slice(0, 300), Cc: cc.ok.join(', ').slice(0, 300), Bcc: hidden.length ? hidden.length + ' hidden' : '', Subject: subject, Count: count, Status: 'SENT', Error: '', Thread: thread });
  CacheService.getScriptCache().remove('gm_rep');
  audit_(s.code, 'gmail_send', subject + ' -> ' + count + ' recipient(s)' + (sx ? ' [share:' + sx.kind + ']' : ''));
  let left = quota - count; try { left = MailApp.getRemainingDailyQuota(); } catch (e) {}
  return { id: id, sent: count, from: from, quota: left, tracked: !!thread };
}
function gmailLog_(p, s) {
  needAdmin_(s); gmailEnsure_();
  return { log: tail_('GmailOut', Math.max(10, Math.min(100, Number(p.limit) || 40))).filter(function (r) { return r.Id; }).reverse()
    .map(function (r) { return { id: r.Id, t: r.Time, by: r.By, to: r.To, bcc: r.Bcc, sub: r.Subject, n: r.Count, st: r.Status, err: r.Error, tr: !!r.Thread }; }) };
}

/* ---- replies: ONLY threads whose id is in GmailOut (i.e. started from ASAX FINANCE) ---- */
function gmailSentRows_(n) { gmailEnsure_(); return tail_('GmailOut', 300).filter(function (r) { return r.Id && r.Status === 'SENT' && r.Thread; }).slice(-n).reverse(); }
function gmailWho_(from) { const s = String(from || ''); return s.replace(/<[^>]*>/g, '').replace(/"/g, '').trim() || s; }
function gmailMine_(m, me) { return !!me && String(m.getFrom()).toLowerCase().indexOf(me) >= 0; }
function gmailCut_(t) {
  let x = String(t || '').replace(/\r/g, '');
  const m = /\n.{0,3}On .{3,200} wrote:|\n-{2,}\s*Original Message|\n_{5,}|\n>/i.exec(x);
  if (m) x = x.slice(0, m.index);
  return x.replace(/\n{3,}/g, '\n\n').trim();
}
function gmailReplies_(p, s) {
  needAdmin_(s);
  const cache = CacheService.getScriptCache(), hit = p.fresh ? null : cache.get('gm_rep');
  if (hit) return JSON.parse(hit);
  const me = gmailFrom_().toLowerCase(), out = []; let unread = 0;
  try {
    gmailSentRows_(20).forEach(function (r) {
      let th = null; try { th = GmailApp.getThreadById(r.Thread); } catch (e) { th = null; }
      if (!th) { out.push({ id: r.Id, sub: r.Subject, t: r.Time, to: r.To, n: 0, gone: true }); return; }
      const rep = th.getMessages().filter(function (m) { return !gmailMine_(m, me); }), last = rep.length ? rep[rep.length - 1] : null, un = rep.some(function (m) { return m.isUnread(); });
      if (un) unread++;
      out.push({ id: r.Id, sub: r.Subject, t: r.Time, to: r.To, n: rep.length, unread: un, bounce: !!last && /mailer-daemon|postmaster/i.test(last.getFrom()),
        last: last ? { from: gmailWho_(last.getFrom()), at: last.getDate().getTime(), snip: gmailClip_(gmailCut_(last.getPlainBody()).replace(/\s+/g, ' '), 180) } : null });
    });
  } catch (e) { throw fail_('GMAIL', 'Cannot read Gmail. Run gmailAuthorize once from the editor, accept the new permission, then redeploy. (' + str_(e.message, 80) + ')'); }
  const res = { threads: out, unread: unread, at: Date.now() };
  try { cache.put('gm_rep', JSON.stringify(res), 60); } catch (e) { /* too big to cache: fine */ }
  return res;
}
function gmailThread_(p, s) {
  needAdmin_(s);
  const row = gmailSentRows_(300).filter(function (r) { return r.Id === String(p.id || ''); })[0];
  if (!row) throw fail_('BAD', 'That conversation was not started from ASAX FINANCE.');   // the inbox itself is never exposed
  let th = null; try { th = GmailApp.getThreadById(row.Thread); } catch (e) { throw fail_('GMAIL', 'Cannot read Gmail. Run gmailAuthorize once from the editor and redeploy.'); }
  if (!th) throw fail_('BAD', 'This conversation was deleted from Gmail.');
  const me = gmailFrom_().toLowerCase();
  const msgs = th.getMessages().slice(-12).map(function (m) { return { from: gmailWho_(m.getFrom()), mine: gmailMine_(m, me), at: m.getDate().getTime(), body: gmailClip_(gmailCut_(m.getPlainBody()), 5000) }; });
  if (p.markRead !== false) { try { th.markRead(); CacheService.getScriptCache().remove('gm_rep'); } catch (e) { } }
  return { sub: row.Subject, thread: msgs };
}

/* ============================== HELPERS =================================== */

function fail_(code, msg) { const e = new Error(msg); e.code = code; return e; }
function norm_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function str_(v, max) { return String(v == null ? '' : v).slice(0, max); }
function num_(v) { const n = Number(v); if (!isFinite(n)) throw fail_('BAD', 'Invalid number.'); return n; }
function round2_(n) { return Math.round(n * 100) / 100; }
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function hashPin_(salt, pin) { return sha_(salt + ':' + pin); }

function ss_() {
  if (_ss) return _ss;
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw fail_('SETUP', 'Backend not set up. Open the Apps Script editor and run setup().');
  _ss = SpreadsheetApp.openById(id);
  return _ss;
}
let _ss = null;
function sh_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw fail_('SETUP', 'Sheet "' + name + '" is missing. Run setup() again.');
  return s;
}

function conv_(v, t) {
  if (t === 'd') { if (v instanceof Date) return v.getTime(); if (v === '' || v == null) return 0; const n = Date.parse(v); return isNaN(n) ? 0 : n; }
  if (t === 'n' || t === 'i') { const n = Number(v); return isFinite(n) ? n : 0; }
  return v == null ? '' : String(v);
}
function outVal_(v, t) {
  if (t === 'd') return v ? new Date(Number(v)) : '';
  if (t === 'n' || t === 'i') return Number(v) || 0;
  return v == null ? '' : String(v);
}
function rowsToObjs_(name, vals, startRow) {
  const sc = SCHEMA[name];
  return vals.map(function (r, i) {
    const o = { _row: startRow + i };
    sc.forEach(function (c, j) { o[c[0]] = conv_(r[j], c[1]); });
    return o;
  });
}
let _tmemo = {};   // per-request memo (a new request starts with an empty one): Users is read many times per request
function memoDrop_(name) { delete _tmemo[name]; }
function table_(name) {
  if (name === 'Users' && _tmemo.Users) return _tmemo.Users;
  const s = sh_(name), last = s.getLastRow();
  const rows = last < 2 ? [] : rowsToObjs_(name, s.getRange(2, 1, last - 1, SCHEMA[name].length).getValues(), 2);
  if (name === 'Users') _tmemo.Users = rows;
  return rows;
}
function tail_(name, n) {
  const s = sh_(name), last = s.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - n + 1);
  return rowsToObjs_(name, s.getRange(start, 1, last - start + 1, SCHEMA[name].length).getValues(), start);
}
function putRow_(name, row, obj) {
  const s = sh_(name), sc = SCHEMA[name];
  if (row > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), Math.max(100, row - s.getMaxRows()));
  s.getRange(row, 1, 1, sc.length).setValues([sc.map(function (c) { return outVal_(obj[c[0]], c[1]); })]);   // column formats were set once by setup(); rows inherit them
  memoDrop_(name);
}
function addRow_(name, obj) { putRow_(name, sh_(name).getLastRow() + 1, obj); if (name === 'Notifications') pushNotifs_([obj]); }
function addRows_(name, objs) {
  if (!objs.length) return;
  const s = sh_(name), sc = SCHEMA[name], first = s.getLastRow() + 1, last = first + objs.length - 1;
  if (last > s.getMaxRows()) s.insertRowsAfter(s.getMaxRows(), Math.max(100, last - s.getMaxRows()));
  s.getRange(first, 1, objs.length, sc.length).setValues(objs.map(function (o) { return sc.map(function (c) { return outVal_(o[c[0]], c[1]); }); }));
  memoDrop_(name);
  if (name === 'Notifications') pushNotifs_(objs);
}
function deleteRows_(name, rows) {
  if (!rows.length) return;
  const s = sh_(name);
  const list = rows.slice().sort(function (a, b) { return b - a; }).filter(function (v, i, a) { return i === 0 || v !== a[i - 1]; });
  if (s.getMaxRows() - list.length < 3) s.insertRowsAfter(s.getMaxRows(), list.length + 50);
  for (let i = 0; i < list.length;) {   // neighbouring rows go in ONE call instead of one call per row
    let j = i; while (j + 1 < list.length && list[j + 1] === list[j] - 1) j++;
    s.deleteRows(list[j], j - i + 1); i = j + 1;
  }
  memoDrop_(name);
}
function audit_(code, action, detail) {
  try { addRow_('AuditLog', { Time: Date.now(), StaffCode: code || '', Action: action, Detail: str_(detail, 400) }); } catch (e) { /* never block on logging */ }
}

// Version counter lets poll() answer "nothing changed" without reading any sheet.
function getVer_() {
  const c = CacheService.getScriptCache();
  let v = c.get('ver');
  if (!v) { v = String(Date.now()); c.put('ver', v, 21600); }
  return v;
}
function bumpVer_() { CacheService.getScriptCache().put('ver', String(Date.now()) + Math.random().toString(36).slice(2, 5), 21600); }

/* ============================== USERS / AUTH ============================== */

function findUser_(code) {
  const rows = table_('Users');
  for (let i = 0; i < rows.length; i++) if (norm_(rows[i].StaffCode) === code) return rows[i];
  return null;
}
function rolesOf_(u) { return String(u.Roles || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
function userView_(u, role) { return { code: norm_(u.StaffCode), name: u.Name, roles: rolesOf_(u), role: role || '' }; }
function isAdmin_(s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') return false;
  return CONFIG.ADMIN_ROLES.some(function (r) { return r.toLowerCase() === String(s.role).toLowerCase(); }) &&
    rolesOf_(u).some(function (r) { return r.toLowerCase() === String(s.role).toLowerCase(); });
}
function setPin_(u, pin) {
  if (!/^\d{4}$/.test(String(pin))) throw fail_('BAD', 'PIN must be exactly 4 digits.');
  u.Salt = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  u.PinHash = hashPin_(u.Salt, String(pin));
  u.FailCount = 0; u.LockUntil = 0;
  putRow_('Users', u._row, u);
}
function checkPin_(u, pin) {
  const now = Date.now();
  if (u.LockUntil > now) throw fail_('LOCK', 'Too many attempts. Try again in ' + Math.ceil((u.LockUntil - now) / 1000) + 's.');
  if (u.PinHash && hashPin_(u.Salt, String(pin == null ? '' : pin)) === u.PinHash) {
    if (u.FailCount) { u.FailCount = 0; putRow_('Users', u._row, u); }
    return true;
  }
  u.FailCount = (u.FailCount || 0) + 1;
  let code = 'PIN', msg;
  if (u.FailCount >= CONFIG.MAX_PIN_FAILS) {
    u.LockUntil = now + CONFIG.LOCK_MINUTES * 60000; u.FailCount = 0; code = 'LOCK';
    msg = 'Too many attempts. Locked for ' + CONFIG.LOCK_MINUTES + ' minutes.';
  } else msg = 'Incorrect PIN (' + (CONFIG.MAX_PIN_FAILS - u.FailCount) + ' attempts left).';
  putRow_('Users', u._row, u);
  audit_(norm_(u.StaffCode), 'pin_fail', msg);
  throw fail_(code, msg);
}

function ping_() { return { time: Date.now(), version: VERSION, app: appInfo_() }; }

function lookup_(p) {
  const u = findUser_(norm_(p.code));
  if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Staff code not recognised.');
  return { name: u.Name, roles: rolesOf_(u) };
}

function login_(p) {
  const code = norm_(p.code), role = String(p.role || '');
  const upd = updView_();
  if (upd.locked) throw fail_('UPDATE', 'System update in progress (' + upd.title + '). Please try again when it finishes.');
  let u = findUser_(code);
  if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Staff code not recognised.');
  if (!rolesOf_(u).some(function (r) { return r.toLowerCase() === role.toLowerCase(); })) throw fail_('LOGIN', 'This role is not authorised for this staff code.');
  const canon = rolesOf_(u).filter(function (r) { return r.toLowerCase() === role.toLowerCase(); })[0];
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = Date.now(), exp = now + CONFIG.SESSION_HOURS * 3600000;
  withLock_(function () {   // only the writes are serialised: about four sheet calls instead of a whole sign-in
    memoDrop_('Users'); u = findUser_(code);
    if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Staff code not recognised.');
    checkPin_(u, p.pin);
    addRow_('Sessions', { Token: token, StaffCode: code, Role: canon, Via: str_(p.via || 'pin', 20), CreatedAt: now, ExpiresAt: exp });
    u.LastLogin = now; putRow_('Users', u._row, u);
    audit_(code, 'login', canon);
  });
  cacheSession_(token, { code: code, role: canon, exp: exp });
  return { token: token, expires: exp, user: userView_(u, canon), sec: secLogin_(code, p, canon) };
}

function cacheSession_(token, s) {
  const ttl = Math.min(21600, Math.floor((s.exp - Date.now()) / 1000));
  if (ttl > 0) CacheService.getScriptCache().put('s:' + token, JSON.stringify(s), ttl);
}
function auth_(b) {
  const token = String(b.token || '');
  if (!/^[a-f0-9]{64}$/.test(token)) throw fail_('AUTH', 'Please sign in.');
  const cache = CacheService.getScriptCache();
  let s = null;
  const hit = cache.get('s:' + token);
  if (hit) s = JSON.parse(hit);
  else {
    const rows = table_('Sessions');
    for (let i = 0; i < rows.length; i++) if (rows[i].Token === token) { s = { code: rows[i].StaffCode, role: rows[i].Role, exp: rows[i].ExpiresAt, scope: rows[i].Via === 'asax-pay' ? 'pay' : rows[i].Via === 'pay-app' ? 'papp' : '' }; break; }
    if (s) cacheSession_(token, s);
  }
  if (!s || s.exp < Date.now()) throw fail_('AUTH', 'Session expired. Please sign in again.');
  if (updView_().locked) throw fail_('AUTH', 'System update in progress. You have been signed out.');
  if (s.scope === 'pay') {   // read-only ASAX PAY session from ASAX ACCOUNT: already verified by the ASAX ACCOUNT sign-in, so no device master key, but it can do nothing else
    if (['payLite', 'logout'].indexOf(String(b.action || '')) < 0) throw fail_('AUTH', 'This session can only view ASAX PAY. Sign in to ASAX FINANCE to do more.');
    if (String(b.action || '') === 'payLite') {   // an account-level Sentinel lockdown still blocks this view
      try { if (secCfg_(s.code, s.role).enforce && secActive_(s.code, '').some(function (l) { return l.scope === 'account'; })) throw fail_('LOCKDOWN', 'Your ASAX FINANCE account is under a security lockdown. Unlock it in ASAX FINANCE with your master key first.'); } catch (e) { if (e.code) throw e; }
    }
    return s;
  }
  if (s.scope === 'papp') {   // ASAX PAY app session: only money + merchant actions, and every payment still needs the PIN
    if (PAY_APP_ACTIONS.indexOf(String(b.action || '')) < 0) throw fail_('AUTH', 'This session can only use ASAX PAY. Sign in to ASAX FINANCE to do more.');
    try { if (secCfg_(s.code, s.role).enforce && secActive_(s.code, '').some(function (l) { return l.scope === 'account'; })) throw fail_('LOCKDOWN', 'Your account is under a security lockdown. Unlock it in ASAX FINANCE first.'); } catch (e) { if (e.code) throw e; }
    return s;
  }
  sentinel_(b, s);   // ASAX Sentinel: device / network / behaviour check + lockdown
  return s;
}
function logout_(p, s) {
  const token = String(p.token || '');
  if (token) {
    const rows = table_('Sessions').filter(function (r) { return r.Token === token; }).map(function (r) { return r._row; });
    deleteRows_('Sessions', rows);
    CacheService.getScriptCache().remove('s:' + token);
  }
  audit_(s && s.code, 'logout', '');
  return {};
}
function verifyPin_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  checkPin_(u, p.pin);
  return {};
}
function changePin_(p, s) {
  const u = findUser_(s.code);
  if (!u) throw fail_('AUTH', 'Account not found.');
  checkPin_(u, p.oldPin);
  setPin_(u, p.newPin);
  audit_(s.code, 'pin_change', '');
  return {};
}

function userList_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  return { users: table_('Users').map(function (u) { return { code: norm_(u.StaffCode), name: u.Name, roles: rolesOf_(u), status: u.Status, lastLogin: u.LastLogin }; }) };
}
function userAdd_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const code = norm_(p.code), name = str_(p.name, 80).trim();
  const roles = (Array.isArray(p.roles) ? p.roles : String(p.roles || '').split(',')).map(function (r) { return String(r).trim(); }).filter(Boolean);
  if (!/^[a-z0-9_.-]{3,30}$/.test(code)) throw fail_('BAD', 'Staff code must be 3-30 letters, numbers, dot, dash or underscore.');
  if (!name) throw fail_('BAD', 'Name is required.');
  if (!roles.length) throw fail_('BAD', 'Give at least one role.');
  if (findUser_(code)) throw fail_('BAD', 'That staff code already exists.');
  const bal = p.kianBalance == null || p.kianBalance === '' ? 0 : round2_(num_(p.kianBalance));
  if (bal < 0 || bal > 1e9) throw fail_('BAD', 'Invalid starting balance.');
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  if (!/^\d{4}$/.test(String(p.pin))) throw fail_('BAD', 'PIN must be exactly 4 digits.');
  addRow_('Users', { StaffCode: code, Name: name, Roles: roles.join(','), PinHash: hashPin_(salt, String(p.pin)), Salt: salt, Status: 'active', FailCount: 0, LockUntil: 0, CreatedAt: Date.now(), LastLogin: 0 });
  addRow_('Accounts', { StaffCode: code, AccountId: 'kian', AccountName: 'Kian Account', Balance: bal, Currency: 'KES', UpdatedAt: Date.now() });
  audit_(s.code, 'user_add', code);
  try { if (engGet_(s.code, s.role, 'mail.autoProvision')) ensureMailbox_(findUser_(code)); } catch (e) { /* mailbox can be created later */ }
  bumpVer_();
  return {};
}
function userUpdate_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const u = findUser_(norm_(p.code));
  if (!u) throw fail_('BAD', 'No such user.');
  if (p.name != null && String(p.name).trim()) u.Name = str_(p.name, 80).trim();
  if (p.roles != null) {
    const roles = (Array.isArray(p.roles) ? p.roles : String(p.roles).split(',')).map(function (r) { return String(r).trim(); }).filter(Boolean);
    if (!roles.length) throw fail_('BAD', 'Give at least one role.');
    u.Roles = roles.join(',');
  }
  if (p.status != null) {
    if (['active', 'disabled'].indexOf(p.status) < 0) throw fail_('BAD', 'Invalid status.');
    if (norm_(u.StaffCode) === s.code && p.status !== 'active') throw fail_('BAD', 'You cannot disable your own account.');
    u.Status = p.status;
  }
  putRow_('Users', u._row, u);
  if (p.pin != null && p.pin !== '') setPin_(u, p.pin);
  audit_(s.code, 'user_update', norm_(u.StaffCode));
  bumpVer_();
  return {};
}

/* ============================== ACCOUNTS ================================== */

function getAcct_(code) {
  const rows = table_('Accounts');
  for (let i = 0; i < rows.length; i++) if (rows[i].StaffCode === code && rows[i].AccountId === 'kian') return rows[i];
  return null;
}
function ensureAcct_(code) {
  let a = getAcct_(code);
  if (!a) { addRow_('Accounts', { StaffCode: code, AccountId: 'kian', AccountName: 'Kian Account', Balance: 0, Currency: 'KES', UpdatedAt: Date.now() }); a = getAcct_(code); }
  return a;
}
function setBal_(a, bal) { a.Balance = round2_(bal); a.UpdatedAt = Date.now(); putRow_('Accounts', a._row, a); }
function txOut_(r) { return { ref: r.Ref, mode: r.Mode, m: r.Method, name: r.Counterparty, amt: r.Amount, cur: r.Currency, d: r.Timestamp, status: r.Status, err: r.Error }; }
function kianView_(code) {
  const a = getAcct_(code);
  const tx = tail_('Transactions', 3000).filter(function (r) { return r.StaffCode === code && r.AccountId === 'kian'; }).reverse().slice(0, 100).map(txOut_);
  return { bal: a ? a.Balance : 0, tx: tx };
}
function hasTx_(code, ref) {
  return tail_('Transactions', 3000).some(function (r) { return r.StaffCode === code && r.Ref === ref; });
}
function addTx_(code, o) {
  addRow_('Transactions', { Ref: o.ref, StaffCode: code, AccountId: 'kian', Mode: o.mode, Method: o.method, Counterparty: str_(o.name, 120), Amount: o.amount, Currency: o.currency, AmountKES: o.amountKES, Status: o.status, Error: str_(o.error || '', 120), Timestamp: Date.now() });
}

/** System awards and charges (daily yield, bonuses, dividends, salary, stakes...) also appear in ASAX PAY.
 *  amt > 0 = money received (shown as "+"), amt < 0 = money taken (shown as "-"). The caller has already moved the balance. */
function awardRow_(code, name, amt, ref) {
  amt = round2_(amt); if (!amt) return null;
  return { Ref: str_(ref || newId_('AW'), 60), StaffCode: code, AccountId: 'kian', Mode: amt > 0 ? 'in' : 'send', Method: 'award', Counterparty: str_(name, 120), Amount: Math.abs(amt), Currency: 'KES', AmountKES: Math.abs(amt), Status: 'COMPLETED', Error: '', Timestamp: Date.now() };
}
function awardTx_(code, name, amt, ref) {
  try { const r = awardRow_(code, name, amt, ref); if (r) addRows_('Transactions', [r]); } catch (e) { Logger.log('awardTx_: ' + e.message); }   // a log failure must never block a payout
}

/* ============================== M-PESA (DARAJA) =========================== */

function darajaToken_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('mpesa_tok');
  if (hit) return hit;
  const M = CONFIG.MPESA;
  const res = UrlFetchApp.fetch(M.BASE_URL + '/oauth/v1/generate?grant_type=client_credentials', {
    method: 'get', muteHttpExceptions: true,
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(M.CONSUMER_KEY + ':' + M.CONSUMER_SECRET) }
  });
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) { /* handled below */ }
  if (!j.access_token) throw fail_('MPESA', 'Could not authenticate with M-Pesa. Check the consumer key and secret.');
  cache.put('mpesa_tok', j.access_token, Math.max(60, (Number(j.expires_in) || 3599) - 120));
  return j.access_token;
}

function darajaPost_(path, payload) {
  const res = UrlFetchApp.fetch(CONFIG.MPESA.BASE_URL + path, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + darajaToken_() },
    payload: JSON.stringify(payload)
  });
  if (res.getResponseCode() === 401) CacheService.getScriptCache().remove('mpesa_tok');
  try { return JSON.parse(res.getContentText()); } catch (e) { return {}; }
}

function stkAuth_() {
  const M = CONFIG.MPESA;
  const ts = Utilities.formatDate(new Date(), 'Africa/Nairobi', 'yyyyMMddHHmmss');
  return { ts: ts, pw: Utilities.base64Encode(M.SHORTCODE + M.PASSKEY + ts) };
}

function phone254_(v) {
  let d = String(v == null ? '' : v).replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(d)) d = '254' + d.slice(1);
  else if (/^[17]\d{8}$/.test(d)) d = '254' + d;
  if (!/^254[17]\d{8}$/.test(d)) throw fail_('BAD', 'Enter a valid Safaricom number, e.g. 0712 345 678.');
  return d;
}

function findMpesa_(id) {
  if (!id) return null;
  const rows = tail_('MpesaRequests', 500);
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].CheckoutId === id) return rows[i];
  return null;
}

/** Asks Safaricom directly. state = SUCCESS | FAILED | PENDING */
function mpesaQuery_(id) {
  const M = CONFIG.MPESA, a = stkAuth_();
  const res = darajaPost_('/mpesa/stkpushquery/v1/query', { BusinessShortCode: M.SHORTCODE, Password: a.pw, Timestamp: a.ts, CheckoutRequestID: id });
  if (res.ResultCode === undefined || res.ResultCode === null || res.ResultCode === '') {
    return { state: 'PENDING', desc: str_(res.errorMessage || res.ResponseDescription || 'Still processing.', 160) };
  }
  const c = Number(res.ResultCode);
  return { state: c === 0 ? 'SUCCESS' : 'FAILED', code: c, desc: str_(res.ResultDesc, 200) };
}

/** Credits the Kian account once per request. Caller must hold the script lock. */
function creditMpesa_(r, ref) {
  r.CreditRef = ref;
  if (!hasTx_(r.StaffCode, ref)) {
    const a = ensureAcct_(r.StaffCode);
    setBal_(a, a.Balance + r.Amount);
    addTx_(r.StaffCode, { ref: ref, mode: 'deposit', method: 'mpesa', name: 'M-PESA ' + r.Phone, amount: r.Amount, currency: 'KES', amountKES: r.Amount, status: 'COMPLETED' });
    addRow_('Notifications', { Id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), StaffCode: r.StaffCode, Title: 'M-Pesa top-up received', Body: 'KES ' + r.Amount + ' \u00b7 ' + ref, Type: 'success', Read: 'false', Timestamp: Date.now() });
    audit_(r.StaffCode, 'mpesa_credit', ref + ' KES ' + r.Amount);
  }
  bumpVer_();
}

/** Client action: starts an STK push. { phone, amount } -> { checkoutId, message } */
function stkPush_(p, s) {
  const M = CONFIG.MPESA;
  const phone = phone254_(p.phone);
  const amt = Math.round(num_(p.amount));
  if (amt < M.MIN || amt > M.MAX) throw fail_('BAD', 'Amount must be between KES ' + M.MIN + ' and ' + M.MAX + '.');
  const a = stkAuth_();
  const res = darajaPost_('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: M.SHORTCODE, Password: a.pw, Timestamp: a.ts, TransactionType: M.TX_TYPE,
    Amount: amt, PartyA: phone, PartyB: M.SHORTCODE, PhoneNumber: phone,
    CallBackURL: M.CALLBACK_URL, AccountReference: 'ASAX PAY', TransactionDesc: 'ASAX PAY top-up'
  });
  if (String(res.ResponseCode) !== '0' || !res.CheckoutRequestID) {
    throw fail_('MPESA', str_(res.errorMessage || res.ResponseDescription || res.CustomerMessage || 'M-Pesa could not start the payment.', 160));
  }
  const now = Date.now();
  addRow_('MpesaRequests', { CheckoutId: res.CheckoutRequestID, MerchantId: str_(res.MerchantRequestID, 60), StaffCode: s.code, Phone: phone, Amount: amt, Status: 'PENDING', ResultCode: 0, ResultDesc: '', Receipt: '', CreditRef: '', CreatedAt: now, UpdatedAt: now });
  audit_(s.code, 'mpesa_stk', res.CheckoutRequestID + ' KES ' + amt);
  return { checkoutId: res.CheckoutRequestID, message: str_(res.CustomerMessage, 200) };
}

/** Client action: poll after stkPush. { checkoutId } -> { status, desc, receipt, kian }.
 *  If the callback is late, asks Safaricom directly after ~15s. */
function stkStatus_(p, s) {
  const id = String(p.checkoutId || '');
  const r = findMpesa_(id);
  if (!r || r.StaffCode !== s.code) throw fail_('BAD', 'Unknown M-Pesa request.');
  if (r.Status === 'PENDING' && Date.now() - r.CreatedAt > 15000) {
    const q = mpesaQuery_(id);
    if (q.state === 'SUCCESS') { r.Status = 'SUCCESS'; r.ResultCode = 0; r.ResultDesc = q.desc; if (!r.CreditRef) creditMpesa_(r, r.Receipt || ('STK-' + id.slice(-12))); }
    else if (q.state === 'FAILED') { r.Status = q.code === 1032 ? 'CANCELLED' : 'FAILED'; r.ResultCode = q.code; r.ResultDesc = q.desc; }
    r.UpdatedAt = Date.now(); putRow_('MpesaRequests', r._row, r);
  }
  return { status: r.Status, desc: r.ResultDesc, receipt: r.CreditRef || r.Receipt, kian: r.Status === 'SUCCESS' ? kianView_(s.code) : undefined };
}

/** ASAX PAY checkout contract: { phone, amount } -> { success, checkoutId, message } */
function initiatePayment_(p, s) {
  const r = stkPush_(p, s);
  return { success: true, checkoutId: r.checkoutId, message: r.message };
}

/** ASAX PAY checkout contract: { checkoutId } -> { status: 'Success'|'Failed'|'Pending', description, receipt } */
function checkStatus_(p, s) {
  const r = stkStatus_(p, s);
  return { status: r.status === 'SUCCESS' ? 'Success' : r.status === 'PENDING' ? 'Pending' : 'Failed', description: r.desc, receipt: r.receipt };
}

/** Safaricom callback (called from doPost). Always acknowledges so Safaricom stops retrying. */
function mpesaCallback_(body) {
  const ack = { ResultCode: 0, ResultDesc: 'Accepted' };
  let lock = null;
  try {
    lock = LockService.getScriptLock();
    lock.waitLock(25000);
    const cb = body.Body.stkCallback, id = String(cb.CheckoutRequestID || '');
    const r = findMpesa_(id);
    if (!r) { audit_('', 'mpesa_cb_unknown', id); return ack; }   // only requests this backend created are honoured
    const meta = {};
    ((cb.CallbackMetadata && cb.CallbackMetadata.Item) || []).forEach(function (i) { meta[i.Name] = i.Value; });
    const code = Number(cb.ResultCode);
    r.ResultCode = code; r.ResultDesc = str_(cb.ResultDesc, 200); r.UpdatedAt = Date.now();
    if (code === 0) {
      r.Status = 'SUCCESS'; r.Receipt = str_(meta.MpesaReceiptNumber, 30);
      if (!r.CreditRef) {
        if (Math.abs(Number(meta.Amount) - r.Amount) < 0.01 && r.Receipt) creditMpesa_(r, r.Receipt);
        else audit_(r.StaffCode, 'mpesa_cb_mismatch', id + ' paid ' + meta.Amount + ' expected ' + r.Amount);
      }
    } else {
      r.Status = code === 1032 ? 'CANCELLED' : 'FAILED';
    }
    putRow_('MpesaRequests', r._row, r);
    bumpVer_();
  } catch (e) {
    audit_('', 'mpesa_cb_error', e.message);
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (e) { /* not held */ } }
  }
  return ack;
}

/** Safaricom B2C Callback Handler */
function b2cCallback_(body) {
  const res = body.Result;
  audit_('', 'b2c_cb', 'ResultCode: ' + res.ResultCode + ' Desc: ' + str_(res.ResultDesc, 150));
  // In a full production implementation, we would update the transaction status here to COMPLETED/FAILED
  return { ResultCode: 0, ResultDesc: 'Accepted' };
}

/** Used by topup_ before any M-Pesa top-up is credited. */
function verifyMpesa_(checkoutId, code, amt) {
  const id = String(checkoutId || '');
  if (!id) throw fail_('VERIFY', 'Missing M-Pesa checkout ID.');
  const r = findMpesa_(id);
  if (r) {
    if (r.StaffCode !== code) throw fail_('VERIFY', 'This payment belongs to another account.');
    if (Math.abs(r.Amount - amt) > 0.01) throw fail_('VERIFY', 'Amount does not match the M-Pesa request.');
    if (r.CreditRef) return { receipt: r.CreditRef };
    if (r.Status !== 'SUCCESS') {
      const q = mpesaQuery_(id);
      if (q.state !== 'SUCCESS') throw fail_('VERIFY', 'M-Pesa has not confirmed this payment.');
      r.Status = 'SUCCESS'; r.ResultCode = 0;
    }
    r.CreditRef = r.Receipt || ('STK-' + id.slice(-12)); r.UpdatedAt = Date.now();
    putRow_('MpesaRequests', r._row, r);
    return { receipt: r.CreditRef };
  }
  // Not started from this backend (e.g. the old checkout page): confirm with Safaricom directly.
  const q = mpesaQuery_(id);
  if (q.state !== 'SUCCESS') throw fail_('VERIFY', 'M-Pesa has not confirmed this payment.');
  return { receipt: 'STK-' + id.slice(-12) };
}

/* ============================== NEW BUSINESS LOGIC (B2C & WITHDRAWALS) ==== */

/** 
 * Handles sending money out to a customer/business via Daraja B2C 
 * Explicit requirement check: Must check PIN and balance on server, not just in browser 
 */
function b2c_payment_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');

  // Check PIN on the server securely
  checkPin_(u, p.pin);

  const amt = round2_(num_(p.amount));
  const phone = phone254_(p.phone || p.to);
  const ref = str_(p.ref || ('B2C-' + Date.now().toString(36).toUpperCase()), 60);

  if (!(amt > 0)) throw fail_('BAD', 'Invalid payment amount.');

  // Check available balance on the server securely
  const a = ensureAcct_(s.code), wfee = round2_(amt * ECON.WITHDRAW_FEE_PCT / 100);
  if (a.Balance < amt + wfee) {
    addTx_(s.code, { ref: ref, mode: 'send', method: 'mpesa_b2c', name: 'B2C ' + phone, amount: amt, currency: 'KES', amountKES: amt, status: 'FAILED', error: 'Insufficient Funds' });
    throw fail_('INSUFFICIENT', 'Insufficient funds for B2C payment (includes KES ' + wfee + ' withdrawal fee).');
  }

  // Generate Daraja B2C Payload and Call Api
  const M = CONFIG.MPESA;
  const payload = {
    InitiatorName: M.INITIATOR_NAME,
    SecurityCredential: M.SECURITY_CREDENTIAL,
    CommandID: 'BusinessPayment',
    Amount: amt,
    PartyA: M.B2C_SHORTCODE,
    PartyB: phone,
    Remarks: ref,
    QueueTimeOutURL: M.CALLBACK_URL,
    ResultURL: M.CALLBACK_URL,
    Occasion: 'ASAX PAY B2C'
  };

  const res = darajaPost_('/mpesa/b2c/v1/paymentrequest', payload);
  if (String(res.ResponseCode) !== '0') {
    throw fail_('MPESA', str_(res.errorMessage || res.ResponseDescription || 'M-Pesa B2C request failed.', 160));
  }

  // Deduct balance and record transaction as PENDING (B2C async callback handles completion)
  setBal_(a, a.Balance - amt - wfee);
  try { econFee_(s.code, wfee, 'Withdrawal fee \u00b7 B2C', ref); } catch (e) { Logger.log('withdraw fee ledger: ' + e.message); }   // funds the fund's own treasury desks, not other users
  addTx_(s.code, {
    ref: ref,
    mode: 'send',
    method: 'mpesa_b2c',
    name: 'B2C ' + phone,
    amount: amt,
    currency: 'KES',
    amountKES: amt,
    status: 'PENDING',
    error: ''
  });

  audit_(s.code, 'b2c_payment', ref + ' KES ' + amt + ' to ' + phone);
  bumpVer_();

  return { kian: kianView_(s.code), ref: ref, conversationId: res.ConversationID };
}

/** Handles explicit withdrawal requests for manual/HR processing */
function withdrawRequest_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');

  // Check PIN on the server securely
  checkPin_(u, p.pin);

  const amt = round2_(num_(p.amount));
  const ref = str_(p.ref || ('WDR-' + Date.now().toString(36).toUpperCase()), 60);

  if (!(amt > 0)) throw fail_('BAD', 'Invalid withdrawal amount.');

  // Check available balance on the server securely
  const a = ensureAcct_(s.code);
  if (a.Balance < amt) {
    addTx_(s.code, { ref: ref, mode: 'withdraw', method: p.method || 'bank', name: p.name || u.Name, amount: amt, currency: p.currency || 'KES', amountKES: amt, status: 'FAILED', error: 'Insufficient Funds' });
    throw fail_('INSUFFICIENT', 'Insufficient funds for withdrawal.');
  }

  // Deduct/Reserve balance and log as PENDING (HR approval needed)
  setBal_(a, a.Balance - amt);
  addTx_(s.code, {
    ref: ref,
    mode: 'withdraw',
    method: p.method || 'bank',
    name: p.name || u.Name,
    amount: amt,
    currency: p.currency || 'KES',
    amountKES: amt,
    status: 'PENDING',
    error: ''
  });

  audit_(s.code, 'withdraw_request', ref + ' KES ' + amt);
  bumpVer_();

  return { kian: kianView_(s.code), ref: ref };
}

/** Handles optional device logging actions (IP, location, device information) */
function deviceLog_(p, s) {
  const code = s ? s.code : (p.staffCode || 'UNKNOWN');
  const details = 'IP: ' + str_(p.ip, 45) + ' | Loc: ' + str_(p.location, 100) + ' | Dev: ' + str_(p.device, 150);
  audit_(code, 'device_log', details);
  return { logged: true };
}


function topup_(p, s) {
  const code = s.code;
  let ref = str_(p.ref, 60).trim();
  if (!ref) throw fail_('BAD', 'Missing reference.');
  const status = String(p.status || '').toUpperCase();
  if (['COMPLETED', 'PENDING', 'FAILED'].indexOf(status) < 0) throw fail_('BAD', 'Invalid status.');
  const cur = str_(p.currency || 'KES', 6).toUpperCase();
  const amt = round2_(num_(p.amount));
  if (!(amt > 0) || amt > 50000000) throw fail_('BAD', 'Invalid amount.');
  const method = str_(p.method, 20);
  if (status === 'COMPLETED') {
    if (cur !== 'KES') throw fail_('BAD', 'Only KES top-ups can be credited automatically.');
    if (method === 'mpesa') { const v = verifyMpesa_(p.checkoutId, code, amt); if (v && v.receipt) ref = String(v.receipt).slice(0, 60); }
  }
  if (hasTx_(code, ref)) return { kian: kianView_(code), duplicate: true, ref: ref };
  const kes = cur === 'KES' ? amt : round2_(Number(p.amountKES) || 0);
  addTx_(code, { ref: ref, mode: 'deposit', method: method, name: p.name, amount: amt, currency: cur, amountKES: kes, status: status, error: p.err });
  if (status === 'COMPLETED') {
    const a = ensureAcct_(code);
    setBal_(a, a.Balance + amt);
    audit_(code, 'topup', ref + ' KES ' + amt);
  }
  bumpVer_();
  return { kian: kianView_(code), ref: ref };
}

function transfer_(p, s) {
  const code = s.code, u = findUser_(code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  checkPin_(u, p.pin);
  const ref = str_(p.ref, 60).trim();
  if (!ref) throw fail_('BAD', 'Missing reference.');
  const amt = round2_(num_(p.amount)), kesAmt = round2_(num_(p.amountKES)), kesTotal = round2_(num_(p.totalKES));
  const cur = str_(p.currency || 'KES', 6).toUpperCase(), method = str_(p.method, 20), name = str_(p.name, 120);
  if (!(amt > 0) || !(kesAmt > 0) || kesTotal < kesAmt || kesTotal > 50000000) throw fail_('BAD', 'Invalid amount.');
  const toCode = norm_(p.to);
  if (method === 'staff') {
    if (!toCode) throw fail_('BAD', 'Choose a staff member to send to.');
    if (toCode === code) throw fail_('BAD', 'You cannot send money to yourself.');
    const rcp = findUser_(toCode);
    if (!rcp || rcp.Status !== 'active') throw fail_('BAD', 'That staff member was not found or is disabled.');
  }
  if (hasTx_(code, ref)) return { kian: kianView_(code), duplicate: true, ref: ref };
  const a = ensureAcct_(code);
  if (a.Balance < kesTotal) {
    addTx_(code, { ref: ref, mode: 'send', method: method, name: name, amount: amt, currency: cur, amountKES: kesTotal, status: 'FAILED', error: 'Insufficient Funds' });
    bumpVer_();
    return { ok: false, code: 'INSUFFICIENT', error: 'Insufficient Funds', kian: kianView_(code) };
  }
  setBal_(a, a.Balance - kesTotal);
  addTx_(code, { ref: ref, mode: 'send', method: method, name: name, amount: amt, currency: cur, amountKES: kesTotal, status: 'COMPLETED' });
  try { econFee_(code, kesTotal - kesAmt, 'Network fee \u00b7 ' + (method || 'transfer'), ref); } catch (e) { Logger.log('fee ledger: ' + e.message); }   // the fee the sender paid goes to the company fund
  if (method === 'staff') {
    const r = findUser_(toCode);
    if (r) {
      const ra = ensureAcct_(toCode);
      setBal_(ra, ra.Balance + kesAmt);
      addTx_(toCode, { ref: ref, mode: 'in', method: 'staff', name: u.Name, amount: amt, currency: cur, amountKES: kesAmt, status: 'COMPLETED' });
      addRow_('Notifications', { Id: 'n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), StaffCode: toCode, Title: 'Money received', Body: str_(cur + ' ' + amt + ' from ' + u.Name + (p.note ? ' \u00b7 ' + p.note : ''), 300), Type: 'success', Read: 'false', Timestamp: Date.now() });
    }
  }
  audit_(code, 'transfer', ref + ' KES ' + kesTotal + ' to ' + (toCode || name));
  bumpVer_();
  return { kian: kianView_(code), ref: ref };
}

/* ============================== NOTIFICATIONS ============================= */

function notifOut_(r) { return { id: r.Id, ts: r.Timestamp, read: r.Read === 'true', t: r.Title, b: r.Body, ty: r.Type }; }
function notifsFor_(code, n, since) {
  return tail_('Notifications', 1500).filter(function (r) { return r.StaffCode === code && (!since || r.Timestamp > since); }).reverse().slice(0, n).map(notifOut_);
}
function notifAdd_(p, s) {
  const list = Array.isArray(p.list) ? p.list.slice(0, 50) : [];
  const exists = {};
  tail_('Notifications', 600).forEach(function (r) { exists[r.StaffCode + '|' + r.Id] = 1; });
  const users = {};
  const rows = [];
  list.forEach(function (it) {
    const to = norm_(it.to), n = it.n || {};
    if (!to) return;
    if (!(to in users)) { const u = findUser_(to); users[to] = !!(u && u.Status === 'active'); }
    if (!users[to]) return;
    const id = str_(n.id, 40) || ('n' + Utilities.getUuid().replace(/-/g, '').slice(0, 10));
    if (exists[to + '|' + id]) return;
    exists[to + '|' + id] = 1;
    rows.push({ Id: id, StaffCode: to, Title: str_(n.t, 200), Body: str_(n.b, 500), Type: str_(n.ty || 'info', 12), Read: n.read ? 'true' : 'false', Timestamp: Date.now() });
  });
  _pushSkip = s.code;   // the sender's own device already showed these
  try { addRows_('Notifications', rows); } finally { _pushSkip = ''; }
  if (rows.length) bumpVer_();
  return { added: rows.length };
}
function notifMark_(p, s) {
  const ids = {};
  (Array.isArray(p.ids) ? p.ids : []).forEach(function (i) { ids[String(i)] = 1; });
  const sheet = sh_('Notifications'), col = SCHEMA.Notifications.map(function (c) { return c[0]; }).indexOf('Read') + 1;
  let n = 0;
  tail_('Notifications', 1500).forEach(function (r) {
    if (r.StaffCode === s.code && r.Read !== 'true' && (p.all || ids[r.Id])) { sheet.getRange(r._row, col).setValue('true'); n++; memoDrop_('Notifications'); }
  });
  return { marked: n };
}
function notifClear_(p, s) {
  const rows = table_('Notifications').filter(function (r) { return r.StaffCode === s.code; }).map(function (r) { return r._row; });
  deleteRows_('Notifications', rows);
  return { cleared: rows.length };
}


/* ============================================================================
 *  FIREBASE WEB PUSH  (alerts reach phones / PCs even when ASAX is closed)
 * ============================================================================
 *  How it works
 *    - The browser registers its FCM token with  pushRegister  (stored in the PushTokens tab).
 *    - Every row written to the Notifications tab (chat, payments, reminders, price alerts, security,
 *      approvals...) is pushed to that person's devices straight away by pushNotifs_ (hooked into addRow_/addRows_).
 *    - Sending uses the Firebase HTTP v1 API with a SERVICE ACCOUNT. Setup (once):
 *        Firebase console > Project settings > Service accounts > Generate new private key (downloads a .json)
 *        Apps Script > Project Settings > Script properties > Add  FCM_SA  =  the WHOLE contents of that .json file
 *      Never paste that key into index.html or share it.
 *    - Run setup() once so the PushTokens tab exists (it is also created automatically on first use), then Deploy > New version.
 */
const FCM = { PROJECT_ID: 'asax-finance', MAX_DEVICES: 6, TTL_SEC: 86400 };
let _pushSkip = '';
let _fcmSa = undefined;

function fcmSa_() {
  if (_fcmSa !== undefined) return _fcmSa;
  _fcmSa = null;
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('FCM_SA');
    if (raw) { const j = JSON.parse(raw); if (j.client_email && j.private_key) _fcmSa = j; }
  } catch (e) { _fcmSa = null; }
  return _fcmSa;
}
function fcmB64u_(x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); }
function fcmAccessToken_(fresh) {
  const cache = CacheService.getScriptCache();
  if (!fresh) { const hit = cache.get('fcm_at'); if (hit) return hit; }
  const sa = fcmSa_(); if (!sa) throw fail_('BAD', 'Push is not set up on the server yet (FCM_SA script property is missing).');
  const now = Math.floor(Date.now() / 1000);
  const head = fcmB64u_(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = fcmB64u_(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = fcmB64u_(Utilities.computeRsaSha256Signature(head + '.' + claim, sa.private_key));
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true, payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + sig } });
  const j = jparse_(res.getContentText(), null);
  if (res.getResponseCode() !== 200 || !j || !j.access_token) throw new Error('FCM auth failed: ' + res.getContentText().slice(0, 200));
  cache.put('fcm_at', j.access_token, 3300);
  return j.access_token;
}
function ptTable_() {
  try { return table_('PushTokens'); }
  catch (e) { ensureSheet_(ss_(), 'PushTokens'); return table_('PushTokens'); }
}

/* jobs = [{ row: <PushTokens row>, data: {string: string} }]  ->  { sent, dead } */
function fcmSend_(jobs) {
  if (!jobs.length) return { sent: 0, dead: 0 };
  const url = 'https://fcm.googleapis.com/v1/projects/' + FCM.PROJECT_ID + '/messages:send';
  const build = function (tk) {
    return jobs.map(function (j) {
      return { url: url, method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + tk },
        payload: JSON.stringify({ message: { token: j.row.Token, data: j.data, webpush: { headers: { Urgency: 'high', TTL: String(FCM.TTL_SEC) } } } }) };
    });
  };
  let res = UrlFetchApp.fetchAll(build(fcmAccessToken_(false)));
  if (res.some(function (r) { return r.getResponseCode() === 401; })) res = UrlFetchApp.fetchAll(build(fcmAccessToken_(true)));   // cached token expired
  let sent = 0; const dead = [];
  res.forEach(function (r, i) {
    const c = r.getResponseCode(), t = r.getContentText();
    if (c === 200) sent++;
    else if (c === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(t)) dead.push(jobs[i].row._row);   // app uninstalled / permission revoked
    else Logger.log('FCM ' + c + ': ' + t.slice(0, 200));
  });
  if (dead.length) {
    const gone = {}; dead.forEach(function (r) { gone[r] = 1; });
    const bad = {}; jobs.forEach(function (j) { if (gone[j.row._row]) bad[j.row.Token] = 1; });
    try { withLock_(function () { deleteRows_('PushTokens', ptTable_().filter(function (t) { return bad[t.Token]; }).map(function (t) { return t._row; })); }); } catch (e) {}
  }
  return { sent: sent, dead: dead.length };
}

/* called for every new Notifications row. Never throws: a push problem must never break the request that caused it. */
let _pushQ = [], _pushDefer = false;
/* called for every new Notifications row. Inside a request the work is queued and done after the lock is released
   (see route_); from triggers it is sent at once. Never throws: a push problem must never break the request. */
function pushNotifs_(rows) {
  try {
    if (!rows || !rows.length || !fcmSa_()) return;
    _pushQ.push({ skip: _pushSkip, rows: rows.slice() });
    if (!_pushDefer) pushFlush_();
  } catch (e) { try { Logger.log('push skipped: ' + e.message); } catch (x) {} }
}
function pushFlush_() {
  const q = _pushQ; _pushQ = [];
  try {
    if (!q.length) return;
    const by = {};
    q.forEach(function (e) {
      e.rows.forEach(function (r) {
        if (!r || !r.StaffCode || r.Read === 'true' || r.StaffCode === e.skip) return;
        (by[r.StaffCode] = by[r.StaffCode] || []).push(r);
      });
    });
    if (!Object.keys(by).length) return;
    const toks = ptTable_().filter(function (t) { return by[t.StaffCode]; });
    if (!toks.length) return;
    const jobs = [];
    toks.forEach(function (t) {
      const list = by[t.StaffCode];
      if (list.length > 3) { jobs.push({ row: t, data: { title: 'ASAX FINANCE', body: 'You have ' + list.length + ' new notifications.', type: 'info', id: 'multi' + Date.now(), tag: 'asax-n-multi', go: 'alerts' } }); return; }
      list.forEach(function (n) {
        const ty = String(n.Type || 'info');
        jobs.push({ row: t, data: { title: String(n.Title || 'ASAX FINANCE').slice(0, 110), body: String(n.Body || '').slice(0, 240), type: ty, id: String(n.Id || ''), tag: 'asax-n-' + String(n.Id || Date.now()), go: ty === 'chat' ? 'chat' : 'alerts' } });
      });
    });
    fcmSend_(jobs.slice(0, 60));
  } catch (e) { try { Logger.log('push skipped: ' + e.message); } catch (x) {} }
}

function pushRegister_(p, s) {
  const tok = str_(p.token, 400).trim();
  if (tok.length < 50 || /\s/.test(tok)) throw fail_('BAD', 'Invalid push token.');
  const now = Date.now(), rows = ptTable_();
  const same = rows.filter(function (r) { return r.Token === tok; });
  if (same.length === 1 && same[0].StaffCode === s.code) {
    same[0].LastSeen = now; same[0].Platform = str_(p.platform, 20); putRow_('PushTokens', same[0]._row, same[0]);
    return { registered: true, devices: rows.filter(function (r) { return r.StaffCode === s.code; }).length };
  }
  if (same.length) deleteRows_('PushTokens', same.map(function (r) { return r._row; }));   // this device now belongs to someone else
  addRow_('PushTokens', { Token: tok, StaffCode: s.code, Platform: str_(p.platform, 20), Agent: str_(p.ua, 160), CreatedAt: now, LastSeen: now });
  const mine = ptTable_().filter(function (r) { return r.StaffCode === s.code; }).sort(function (a, b) { return b.LastSeen - a.LastSeen; });
  if (mine.length > FCM.MAX_DEVICES) deleteRows_('PushTokens', mine.slice(FCM.MAX_DEVICES).map(function (r) { return r._row; }));
  audit_(s.code, 'pushRegister', str_(p.platform, 20));
  return { registered: true, devices: Math.min(mine.length, FCM.MAX_DEVICES) };
}
function pushUnregister_(p, s) {
  const tok = str_(p.token, 400).trim();
  const rows = ptTable_().filter(function (r) { return r.Token === tok && r.StaffCode === s.code; }).map(function (r) { return r._row; });
  deleteRows_('PushTokens', rows);
  return { removed: rows.length };
}
function pushStatus_(p, s) {
  return { configured: !!fcmSa_(), devices: ptTable_().filter(function (r) { return r.StaffCode === s.code; }).length };
}
function pushTest_(p, s) {
  if (!fcmSa_()) throw fail_('BAD', 'Push is not set up on the server yet (FCM_SA script property is missing).');
  const mine = ptTable_().filter(function (r) { return r.StaffCode === s.code; });
  if (!mine.length) throw fail_('BAD', 'No device of yours is registered for push yet. Allow notifications and try again.');
  const id = 'test' + Date.now();
  const r = fcmSend_(mine.map(function (t) { return { row: t, data: { title: 'ASAX push is live', body: 'This alert came from the server and works even when ASAX is closed.', type: 'success', id: id, tag: 'asax-n-' + id, go: 'alerts', force: '1' } }; }));
  return { sent: r.sent, devices: mine.length, removed: r.dead };
}


/* ============================================================================
 *  SIGN IN WITH GOOGLE  (Firebase Authentication)
 * ============================================================================
 *  A person first signs in normally (PIN or passkey) and taps "Link Google" in the sidebar. From then on the login
 *  screen's "Sign in with Google" button signs them in as that staff code and role.
 *  The browser sends a Firebase ID token; THIS server asks Google to verify it (accounts:lookup), so a forged
 *  token cannot work. Only a verified Google email that was linked by its owner is accepted.
 *  Firebase console setup (once): Authentication > Get started > Sign-in method > Google > Enable,
 *  then Authentication > Settings > Authorized domains > add your site's domain (e.g. finance.asax.co.ke).
 */
const GOOGLE_AUTH = { API_KEY: 'AIzaSyBWXnFD-WPAzrVKQwRo4KTMcnGIfRw2-90', REFERER: 'https://finance.asax.co.ke/' };

function gTable_() {
  try { return table_('GoogleLinks'); }
  catch (e) { ensureSheet_(ss_(), 'GoogleLinks'); return table_('GoogleLinks'); }
}
function googleVerify_(idToken) {
  const t = String(idToken || '').trim();
  if (t.length < 100 || t.length > 4000) throw fail_('GOOGLE', 'Google sign-in failed. Please try again.');
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(GOOGLE_AUTH.API_KEY), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Referer: GOOGLE_AUTH.REFERER }, payload: JSON.stringify({ idToken: t })
  });
  const j = jparse_(res.getContentText(), null);
  if (res.getResponseCode() !== 200 || !j || !j.users || !j.users[0]) throw fail_('GOOGLE', 'Google sign-in could not be verified. Check that Google sign-in is enabled in Firebase and this site is an authorised domain.');
  const u = j.users[0], viaGoogle = (u.providerUserInfo || []).some(function (x) { return x.providerId === 'google.com'; });
  const email = norm_(u.email);
  if (!email || !u.emailVerified || !viaGoogle) throw fail_('GOOGLE', 'This Google account has no verified email.');
  return { email: email, uid: String(u.localId || '') };
}
function googleLogin_(p) {
  const upd = updView_();
  if (upd.locked) throw fail_('UPDATE', 'System update in progress (' + upd.title + '). Please try again when it finishes.');
  const v = googleVerify_(p.idToken);
  const link = gTable_().filter(function (r) { return r.Email === v.email; })[0];
  if (!link) { withLock_(function () { audit_('', 'google_unlinked', v.email); }); throw fail_('GOOGLE', 'This Google account (' + v.email + ') is not linked to a staff account. Sign in with your PIN or passkey, then tap "Link Google" in the sidebar.'); }
  let u = findUser_(norm_(link.StaffCode));
  if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Account disabled.');
  const canon = rolesOf_(u).filter(function (r) { return r.toLowerCase() === String(link.Role).toLowerCase(); })[0];
  if (!canon) throw fail_('LOGIN', 'This role is no longer authorised for this account.');
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = Date.now(), exp = now + CONFIG.SESSION_HOURS * 3600000, code = norm_(u.StaffCode);
  withLock_(function () {   // only the writes are serialised
    const l2 = gTable_().filter(function (r) { return r.Email === v.email; })[0];
    if (!l2) throw fail_('GOOGLE', 'This Google account is not linked to a staff account.');
    l2.LastUsed = now; putRow_('GoogleLinks', l2._row, l2);
    addRow_('Sessions', { Token: token, StaffCode: code, Role: canon, Via: 'google', CreatedAt: now, ExpiresAt: exp });
    memoDrop_('Users'); u = findUser_(code) || u;
    u.LastLogin = now; putRow_('Users', u._row, u);
    audit_(code, 'login', canon + ' (google)');
  });
  cacheSession_(token, { code: code, role: canon, exp: exp });
  return { token: token, expires: exp, user: userView_(u, canon), sec: secLogin_(code, p, canon) };
}
function googleLink_(p, s) {
  const v = googleVerify_(p.idToken), rows = gTable_();
  const other = rows.filter(function (r) { return r.Email === v.email && r.StaffCode !== s.code; })[0];
  if (other) throw fail_('GOOGLE', 'This Google account is already linked to another staff account.');
  const mine = rows.filter(function (r) { return r.StaffCode === s.code; });
  if (mine.length) deleteRows_('GoogleLinks', mine.map(function (r) { return r._row; }));   // one Google account per person
  addRow_('GoogleLinks', { Email: v.email, StaffCode: s.code, Role: s.role, Uid: v.uid, LinkedAt: Date.now(), LastUsed: 0 });
  audit_(s.code, 'googleLink', v.email);
  return { linked: v.email };
}
function googleUnlink_(p, s) {
  const mine = gTable_().filter(function (r) { return r.StaffCode === s.code; }).map(function (r) { return r._row; });
  deleteRows_('GoogleLinks', mine);
  audit_(s.code, 'googleUnlink', '');
  return { removed: mine.length };
}
function googleStatus_(p, s) {
  const r = gTable_().filter(function (x) { return x.StaffCode === s.code; })[0];
  return { linked: r ? r.Email : '' };
}

/* ============================== REMINDERS ================================= */

function remsFor_(code) {
  return table_('Reminders').filter(function (r) { return r.StaffCode === code; }).map(function (r) {
    return { id: r.Id, t: r.Title, n: r.Note, due: r.Due, rep: r.Repeat, cat: r.Category, lead: r.Lead, st: r.Status, pre: r.Pre === 'true' };
  });
}
function remSave_(p, s) {
  const list = (Array.isArray(p.list) ? p.list : []).slice(0, 200);
  const mine = table_('Reminders').filter(function (r) { return r.StaffCode === s.code; }).map(function (r) { return r._row; });
  deleteRows_('Reminders', mine);
  const cats = ['payment', 'trade', 'meeting', 'note', 'other'], reps = ['', 'daily', 'weekdays', 'weekly', 'monthly'], sts = ['on', 'due', 'done'];
  const rows = list.filter(function (r) { return r && r.t && Number(r.due) > 0; }).map(function (r) {
    return { Id: str_(r.id, 40) || Utilities.getUuid().slice(0, 8), StaffCode: s.code, Title: str_(r.t, 80), Note: str_(r.n, 140), Due: Number(r.due), Repeat: reps.indexOf(r.rep) >= 0 ? r.rep : '', Category: cats.indexOf(r.cat) >= 0 ? r.cat : 'other', Lead: Math.max(0, Math.min(10080, parseInt(r.lead, 10) || 0)), Status: sts.indexOf(r.st) >= 0 ? r.st : 'on', Pre: r.pre ? 'true' : 'false', CreatedAt: Date.now() };
  });
  addRows_('Reminders', rows);
  bumpVer_();
  return { saved: rows.length };
}

/* ============================== CHAT ====================================== */

function chatOut_(r) { return { id: r.Id, from: r.From, to: r.To, text: r.Text, ts: r.Timestamp }; }
function chatFor_(code, n, since) {
  return tail_('Chat', 600).filter(function (r) { return (r.To === 'team' || r.To === code || r.From === code) && (!since || r.Timestamp > since); }).slice(-n).map(chatOut_);
}
function chatSend_(p, s) {
  const text = str_(p.text, 500).trim();
  if (!text) throw fail_('BAD', 'Message is empty.');
  const to = norm_(p.to), me = findUser_(s.code);
  let recipients = [];
  if (to === 'team') recipients = table_('Users').filter(function (u) { return u.Status === 'active' && norm_(u.StaffCode) !== s.code; }).map(function (u) { return norm_(u.StaffCode); });
  else { const t = findUser_(to); if (!t || t.Status !== 'active') throw fail_('BAD', 'Unknown recipient.'); if (to !== s.code) recipients = [to]; }
  const id = str_(p.id, 40) || Utilities.getUuid().replace(/-/g, '').slice(0, 10);
  if (tail_('Chat', 300).some(function (r) { return r.Id === id; })) return {};
  const now = Date.now();
  addRow_('Chat', { Id: id, From: s.code, To: to, Text: text, Timestamp: now });
  addRows_('Notifications', recipients.map(function (c) {
    return { Id: 'c' + id + c.slice(0, 4), StaffCode: c, Title: (to === 'team' ? 'Team \u00b7 ' : '') + me.Name, Body: text.slice(0, 120), Type: 'chat', Read: 'false', Timestamp: now };
  }));
  bumpVer_();
  return { ts: now };
}

/* ============================== SYNCED APP DATA =========================== */

function kvKeyOk_(k) {
  return /^asax_[A-Za-z0-9_.-]{1,80}$/.test(k) &&
    !/^asax_(session_v1|passkeys_v1|token|user|owner|hub|dbq)/.test(k) &&
    !/^asax_(n|r|kian)_/.test(k) && k !== 'asax_chat_v1';
}
function kvScope_(k, code) { return GLOBAL_KEYS.indexOf(k) >= 0 ? 'GLOBAL' : code; }
/* reads only Scope / Key / Part first (tiny), then the Value cells of the rows that match: other people's saved data is never downloaded */
function kvRows_(match, noValues) {
  const s = sh_('Data'), last = s.getLastRow(); if (last < 2) return [];
  const idx = s.getRange(2, 1, last - 1, 3).getValues(), hit = [];
  for (let i = 0; i < idx.length; i++) { const sc = String(idx[i][0]), k = String(idx[i][1]); if (match(sc, k)) hit.push({ _row: i + 2, Scope: sc, Key: k, Part: Number(idx[i][2]) || 0, Value: '' }); }
  if (noValues || !hit.length) return hit;
  const runs = [];
  hit.forEach(function (h) { const r = runs[runs.length - 1]; if (r && h._row === r.e + 1) { r.e = h._row; r.items.push(h); } else runs.push({ s: h._row, e: h._row, items: [h] }); });
  if (runs.length <= 8) runs.forEach(function (r) { const v = s.getRange(r.s, 4, r.e - r.s + 1, 1).getValues(); r.items.forEach(function (h, i) { h.Value = conv_(v[i][0], 't'); }); });
  else { const lo = hit[0]._row, hi = hit[hit.length - 1]._row, v = s.getRange(lo, 4, hi - lo + 1, 1).getValues(); hit.forEach(function (h) { h.Value = conv_(v[h._row - lo][0], 't'); }); }
  return hit;
}
function kvLoadAll_(code) {
  const groups = {};
  kvRows_(function (sc) { return sc === 'GLOBAL' || sc === code; }).forEach(function (r) {
    (groups[r.Scope + '|' + r.Key] = groups[r.Scope + '|' + r.Key] || []).push(r);
  });
  const out = {};
  Object.keys(groups).forEach(function (id) {
    const ps = groups[id].sort(function (a, b) { return a.Part - b.Part; });
    out[ps[0].Key] = ps.map(function (x) { return x.Value; }).join('');
  });
  return out;
}
function kvSet_(p, s) {
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, 40), now = Date.now();
  const sh = sh_('Data'), last = sh.getLastRow(), where = {};
  const idx = last >= 2 ? sh.getRange(2, 1, last - 1, 3).getValues() : [];   // Scope / Key / Part only
  for (let i = 0; i < idx.length; i++) { const k = String(idx[i][0]) + '|' + String(idx[i][1]); (where[k] = where[k] || []).push({ row: i + 2, part: Number(idx[i][2]) || 0 }); }
  const del = [], upd = [], add = [], seen = {};
  for (let i = items.length - 1; i >= 0; i--) {              // last write wins per key
    const k = String(items[i].k || '');
    if (seen[k]) continue;
    seen[k] = 1;
    if (!kvKeyOk_(k)) continue;
    const scope = kvScope_(k, s.code), old = (where[scope + '|' + k] || []).sort(function (a, b) { return a.part - b.part; });
    const v = items[i].v;
    if (v === null || v === undefined) { old.forEach(function (o) { del.push(o.row); }); continue; }
    const val = String(v);
    if (val.length > MAX_VALUE) throw fail_('BAD', 'Value for ' + k + ' is too large to store.');
    let part = 0;
    for (let n = 0; n === 0 || n < val.length; n += CHUNK, part++) {
      const rec = { Scope: scope, Key: k, Part: part, Value: val.slice(n, n + CHUNK), UpdatedAt: now, UpdatedBy: s.code };
      if (old[part]) upd.push({ row: old[part].row, rec: rec }); else add.push(rec);   // rewrite the same rows in place
    }
    for (let q = part; q < old.length; q++) del.push(old[q].row);                       // only parts that no longer exist are removed
  }
  upd.forEach(function (u) { putRow_('Data', u.row, u.rec); });
  deleteRows_('Data', del);
  addRows_('Data', add);
  if (Object.keys(seen).some(function (k) { return GLOBAL_KEYS.indexOf(k) >= 0; })) CacheService.getScriptCache().put('pfv', String(now), 21600);
  return { saved: Object.keys(seen).length };
}

/* ============================== DEFAULT PORTFOLIO ========================= */
/*  The company portfolio is stored once (scope GLOBAL) and every signed-in device receives it
 *  on login and through the background sync. Buy prices are in USD, taken from the
 *  purchase prices and dates copied from the brokerage screen.
 */
const DEFAULT_PORTFOLIO = [
  { symbol: 'NVDA', name: 'NVIDIA Corp.',  category: 'stocks', exchange: 'NASDAQ', qty: 5,   buyPrice: 212.17,   dateAdded: '2026-09-16' },
  { symbol: 'ETH',  name: 'Ethereum',      category: 'crypto', exchange: 'Crypto', qty: 58,  buyPrice: 1643.23,  dateAdded: '2023-09-18' },
  { symbol: 'BTC',  name: 'Bitcoin',       category: 'crypto', exchange: 'Crypto', qty: 40,  buyPrice: 39180.38, dateAdded: '2021-06-02' },
  { symbol: 'BNB',  name: 'Binance Coin',  category: 'crypto', exchange: 'Crypto', qty: 200, buyPrice: 589.98,   dateAdded: '2024-10-23' },
  { symbol: 'AAPL', name: 'Apple Inc.',    category: 'stocks', exchange: 'NASDAQ', qty: 14,  buyPrice: 216.79,   dateAdded: '2024-09-16' }
];

function portfolioJson_() {
  return JSON.stringify(DEFAULT_PORTFOLIO.map(function (h, i) {
    return { id: 'seed' + (i + 1), symbol: h.symbol, name: h.name, category: h.category, exchange: h.exchange, qty: h.qty, buyPrice: h.buyPrice, dateAdded: h.dateAdded, notes: 'ASAX TECH LLC' };
  }));
}

function kvRead_(key) {
  const rows = kvRows_(function (sc, k) { return sc === 'GLOBAL' && k === key; }).sort(function (a, b) { return a.Part - b.Part; });
  return rows.length ? { v: rows.map(function (r) { return r.Value; }).join(''), by: String(sh_('Data').getRange(rows[0]._row, 6).getValue() || '') } : null;
}
function kvWrite_(key, val, by) {
  const old = kvRows_(function (sc, k) { return sc === 'GLOBAL' && k === key; }, true).map(function (r) { return r._row; });
  deleteRows_('Data', old);
  const now = Date.now(), add = [];
  for (let n = 0, part = 0; n === 0 || n < val.length; n += CHUNK, part++) add.push({ Scope: 'GLOBAL', Key: key, Part: part, Value: val.slice(n, n + CHUNK), UpdatedAt: now, UpdatedBy: by });
  addRows_('Data', add);
  CacheService.getScriptCache().put('pfv', String(now), 21600);
  bumpVer_();
}

/** Writes the default portfolio when none is stored. An untouched earlier default is upgraded in place;
 *  a portfolio someone edited is left alone. force = true replaces whatever is there. */
function seedPortfolio_(force) {
  const key = 'asax_portfolio_v3', cur = kvRead_(key), json = portfolioJson_();
  if (cur && !force && (cur.by !== 'system' || cur.v === json)) return false;
  kvWrite_(key, json, 'system');
  return true;
}

/** Run from the editor to put the default portfolio back (replaces the stored one). */
function resetPortfolio() { seedPortfolio_(true); Logger.log('Default portfolio written.'); }

/* ============================== FINANCE OPS =============================== */
/*  Payroll, salary records and the approval queue.
 *  Statutory rates below follow Kenya (PAYE, NSSF, SHIF, Housing Levy). Check them against the
 *  current KRA / NSSF / SHA notices before paying real salaries; they are all in PAY_RULES.
 */
const PAY_VIEW = ['CEO', 'Admin', 'Manager', 'HR', 'Finance', 'Accountant'];   // may see everyone's pay
const PAY_EDIT = ['CEO', 'Admin', 'HR'];                                      // may set salaries
const PAY_RUN  = ['CEO', 'Admin', 'Finance', 'Accountant'];                   // may prepare and release payroll
const BIG_EXPENSE = 100000;                                                   // claims at or above this also need the CEO
const PAY_RULES = {
  BANDS: [[24000, 0.10], [8333, 0.25], [467667, 0.30], [300000, 0.325], [Infinity, 0.35]],
  RELIEF: 2400, NSSF_UEL: 108000, NSSF_RATE: 0.06, SHIF: 0.0275, SHIF_MIN: 300, HOUSING: 0.015
};
const APPR_TYPES = { expense: 'Expense claim', leave: 'Leave request', salary: 'Salary change', payroll: 'Payroll run' };

function inRoles_(list, role) { return list.some(function (r) { return r.toLowerCase() === String(role).toLowerCase(); }); }
function need_(list, s) { if (!inRoles_(list, s.role)) throw fail_('DENIED', 'Your role cannot do this.'); }
function money_(v, max) { const n = Math.round(Number(v)); if (!isFinite(n) || n < 0 || n > max) throw fail_('BAD', 'Enter a valid amount.'); return n; }
function jparse_(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }

function calcPay_(basic, allowance) {
  const gross = Math.round(basic + allowance);
  if (gross <= 0) return { gross: 0, paye: 0, nssf: 0, shif: 0, house: 0, net: 0, employer: 0 };
  const nssf = Math.round(Math.min(gross, PAY_RULES.NSSF_UEL) * PAY_RULES.NSSF_RATE);
  const shif = Math.max(PAY_RULES.SHIF_MIN, Math.round(gross * PAY_RULES.SHIF));
  const house = Math.round(gross * PAY_RULES.HOUSING);
  let left = Math.max(0, gross - nssf - shif - house), tax = 0;
  PAY_RULES.BANDS.forEach(function (b) { const part = Math.min(left, b[0]); if (part > 0) tax += part * b[1]; left -= part; });
  const paye = Math.max(0, Math.round(tax - PAY_RULES.RELIEF));
  return { gross: gross, paye: paye, nssf: nssf, shif: shif, house: house, net: gross - paye - nssf - shif - house, employer: gross + nssf + house };
}

function staffRows_() {
  const sal = {}; table_('Salaries').forEach(function (r) { sal[norm_(r.StaffCode)] = r; });
  return table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) {
    const c = norm_(u.StaffCode), r = sal[c], set = !!r, basic = set ? r.Basic : 0, allow = set ? r.Allowance : 0;
    return Object.assign({ code: c, name: u.Name, roles: rolesOf_(u), set: set, dept: set ? r.Dept : '', title: set ? r.Title : '', kra: set ? r.KraPin : '', basic: basic, allowance: allow }, calcPay_(basic, allow));
  });
}
function nameMap_() { const m = {}; table_('Users').forEach(function (u) { m[norm_(u.StaffCode)] = u.Name; }); return m; }

function notifyCodes_(codes, title, body) {
  const now = Date.now(), rows = [];
  codes.forEach(function (c, i) { rows.push({ Id: 'fo' + now.toString(36) + i + c.slice(0, 3), StaffCode: c, Title: String(title).slice(0, 110), Body: String(body || '').slice(0, 160), Type: 'info', Read: 'false', Timestamp: now }); });
  addRows_('Notifications', rows);
}
function codesWithRole_(role) {
  return table_('Users').filter(function (u) { return u.Status === 'active' && inRoles_(rolesOf_(u), role); }).map(function (u) { return norm_(u.StaffCode); });
}
function newId_(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

function payStaff_(p, s) { need_(PAY_VIEW, s); return { staff: staffRows_() }; }

function paySet_(p, s) {
  need_(PAY_EDIT, s);
  const code = norm_(p.code), u = findUser_(code);
  if (!u || u.Status !== 'active') throw fail_('BAD', 'Unknown staff member.');
  const rec = { StaffCode: code, Dept: str_(p.dept, 40), Title: str_(p.title, 60), Basic: money_(p.basic, 50000000), Allowance: money_(p.allowance || 0, 50000000), KraPin: str_(p.kra, 20).toUpperCase(), UpdatedAt: Date.now(), UpdatedBy: s.code };
  const old = table_('Salaries').filter(function (r) { return norm_(r.StaffCode) === code; })[0];
  const direct = !old || inRoles_(['CEO', 'Admin'], s.role);
  if (direct) {
    if (old) putRow_('Salaries', old._row, rec); else addRow_('Salaries', rec);
    audit_(s.code, 'salary_set', code + ' ' + rec.Basic);
    return { saved: true };
  }
  const data = { code: code, rec: rec, was: { basic: old.Basic, allowance: old.Allowance }, chain: ['CEO'], i: 0 };
  addRow_('Approvals', { Id: newId_('A'), Type: 'salary', Title: 'Salary change for ' + u.Name, Amount: rec.Basic + rec.Allowance, Requester: s.code, Stage: 'CEO', Status: 'pending', Data: JSON.stringify(data), Log: '[]', CreatedAt: Date.now(), UpdatedAt: Date.now() });
  notifyCodes_(codesWithRole_('CEO'), 'Salary change waiting for you', u.Name + ' · new gross ' + (rec.Basic + rec.Allowance));
  bumpVer_();
  return { queued: true };
}

/** Read-only ASAX PAY view for ASAX ACCOUNT: Kian balance + recent transactions, nothing else. Needs the ASAX PAY PIN. */
function payLite_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  checkPin_(u, p.pin);   // the balance is only released with the ASAX PAY PIN (same attempt limits and lock-out as ASAX FINANCE)
  return { kian: kianView_(s.code), name: u.Name || '' };
}

function payMine_(p, s) {
  const runs = table_('PayRuns').filter(function (r) { return r.Status === 'approved' || r.Status === 'paid'; }).sort(function (a, b) { return b.CreatedAt - a.CreatedAt; }).slice(0, 12);
  const out = [];
  runs.forEach(function (r) {
    const l = (jparse_(r.Data, []) || []).filter(function (x) { return x.c === s.code; })[0];
    if (l) out.push({ run: r.RunId, period: r.Period, status: r.Status, line: l });
  });
  return { slips: out };
}

function runCreate_(p, s) {
  need_(PAY_RUN, s);
  const period = String(p.period || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw fail_('BAD', 'Choose a month.');
  if (table_('PayRuns').some(function (r) { return r.Period === period && r.Status !== 'rejected'; })) throw fail_('BAD', 'A payroll run for ' + period + ' already exists.');
  const lines = staffRows_().filter(function (x) { return x.set && x.gross > 0; }).map(function (x) {
    return { c: x.code, n: x.name, d: x.dept, t: x.title, b: x.basic, a: x.allowance, g: x.gross, paye: x.paye, nssf: x.nssf, shif: x.shif, h: x.house, net: x.net, e: x.employer };
  });
  if (!lines.length) throw fail_('BAD', 'No salaries are set yet. Ask HR to add them.');
  const data = JSON.stringify(lines);
  if (data.length > 48000) throw fail_('BAD', 'Too many staff for a single run.');
  const gross = lines.reduce(function (a, x) { return a + x.g; }, 0), net = lines.reduce(function (a, x) { return a + x.net; }, 0), id = newId_('R');
  addRow_('PayRuns', { RunId: id, Period: period, Status: 'pending', Headcount: lines.length, Gross: gross, Net: net, CreatedBy: s.code, CreatedAt: Date.now(), Data: data });
  addRow_('Approvals', { Id: newId_('A'), Type: 'payroll', Title: 'Payroll ' + period + ' · ' + lines.length + ' staff', Amount: net, Requester: s.code, Stage: 'HR', Status: 'pending', Data: JSON.stringify({ runId: id, period: period, chain: ['HR', 'CEO'], i: 0 }), Log: '[]', CreatedAt: Date.now(), UpdatedAt: Date.now() });
  notifyCodes_(codesWithRole_('HR'), 'Payroll waiting for HR', period + ' · ' + lines.length + ' staff · net ' + net);
  audit_(s.code, 'payroll_prepare', period);
  bumpVer_();
  return { id: id };
}
function runList_(p, s) {
  need_(PAY_VIEW, s);
  return { runs: table_('PayRuns').sort(function (a, b) { return b.CreatedAt - a.CreatedAt; }).slice(0, 24).map(function (r) { return { id: r.RunId, period: r.Period, status: r.Status, n: r.Headcount, gross: r.Gross, net: r.Net, by: r.CreatedBy, at: r.CreatedAt }; }) };
}
function runGet_(p, s) {
  need_(PAY_VIEW, s);
  const r = table_('PayRuns').filter(function (x) { return x.RunId === String(p.id); })[0];
  if (!r) throw fail_('BAD', 'Run not found.');
  return { id: r.RunId, period: r.Period, status: r.Status, lines: jparse_(r.Data, []) };
}
function runPay_(p, s) {
  need_(PAY_RUN, s);
  const r = table_('PayRuns').filter(function (x) { return x.RunId === String(p.id); })[0];
  if (!r || r.Status !== 'approved') throw fail_('BAD', 'Only an approved run can be marked paid.');
  const lines = jparse_(r.Data, []);
  econPayroll_(r, lines);              // fund pays gross + employer costs, staff Kian accounts receive net (throws if the fund is too low)
  r.Status = 'paid'; putRow_('PayRuns', r._row, r);
  notifyCodes_(lines.map(function (l) { return l.c; }), 'Salary paid', 'Your ' + r.Period + ' payslip is ready in Finance Ops.');
  audit_(s.code, 'payroll_paid', r.Period);
  bumpVer_();
  return { paid: true };
}

function apprOut_(a, s, names) {
  const d = jparse_(a.Data, {}), stage = a.Stage;
  const stageOk = inRoles_([stage], s.role) || inRoles_(['CEO', 'Admin'], s.role);
  const small = {}; Object.keys(d).forEach(function (k) { if (k !== 'rec') small[k] = d[k]; });
  return { id: a.Id, type: a.Type, label: APPR_TYPES[a.Type] || a.Type, title: a.Title, amount: a.Amount, by: a.Requester, byName: names[a.Requester] || a.Requester, stage: stage, status: a.Status, at: a.CreatedAt, upd: a.UpdatedAt, data: small, log: jparse_(a.Log, []), canAct: a.Status === 'pending' && a.Requester !== s.code && stageOk, mine: a.Requester === s.code };
}
function apprList_(p, s) {
  const names = nameMap_(), all = inRoles_(PAY_VIEW, s.role);
  const items = table_('Approvals').filter(function (a) { return all || a.Requester === s.code; }).sort(function (a, b) { return b.CreatedAt - a.CreatedAt; }).slice(0, 150).map(function (a) { return apprOut_(a, s, names); });
  return { items: items, need: items.filter(function (i) { return i.canAct; }).length };
}
function apprCreate_(p, s) {
  const type = String(p.type), d = {}, names = nameMap_();
  let title, amount = 0, chain;
  if (type === 'expense') {
    amount = money_(p.amount, 50000000); if (amount < 1) throw fail_('BAD', 'Enter the amount.');
    d.category = str_(p.category || 'General', 40); d.note = str_(p.note, 300);
    title = 'Expense · ' + d.category + (p.note ? ' · ' + str_(p.note, 50) : '');
    chain = amount >= BIG_EXPENSE ? ['Manager', 'Accountant', 'CEO'] : ['Manager', 'Accountant'];
  } else if (type === 'leave') {
    d.from = str_(p.from, 10); d.to = str_(p.to, 10); d.note = str_(p.note, 300);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.from) || !/^\d{4}-\d{2}-\d{2}$/.test(d.to) || d.to < d.from) throw fail_('BAD', 'Check the leave dates.');
    d.days = Math.round((Date.parse(d.to) - Date.parse(d.from)) / 864e5) + 1;
    title = 'Leave · ' + d.days + ' day' + (d.days > 1 ? 's' : '') + ' from ' + d.from;
    chain = ['HR'];
  } else throw fail_('BAD', 'Unknown request type.');
  d.chain = chain; d.i = 0;
  addRow_('Approvals', { Id: newId_('A'), Type: type, Title: title, Amount: amount, Requester: s.code, Stage: chain[0], Status: 'pending', Data: JSON.stringify(d), Log: '[]', CreatedAt: Date.now(), UpdatedAt: Date.now() });
  notifyCodes_(codesWithRole_(chain[0]).filter(function (c) { return c !== s.code; }), 'Waiting for ' + chain[0], (names[s.code] || s.code) + ' · ' + title);
  bumpVer_();
  return { saved: true };
}
function apprAct_(p, s) {
  const a = table_('Approvals').filter(function (x) { return x.Id === String(p.id); })[0];
  if (!a || a.Status !== 'pending') throw fail_('BAD', 'This request is no longer pending.');
  if (a.Requester === s.code) throw fail_('DENIED', 'You cannot approve your own request.');
  if (!(inRoles_([a.Stage], s.role) || inRoles_(['CEO', 'Admin'], s.role))) throw fail_('DENIED', 'This step is waiting for ' + a.Stage + '.');
  const approve = p.decision === 'approve', note = str_(p.note, 200), names = nameMap_();
  if (!approve && !note) throw fail_('BAD', 'Add a short reason when rejecting.');
  const d = jparse_(a.Data, {}), log = jparse_(a.Log, []);
  log.push({ t: Date.now(), by: s.code, n: names[s.code] || s.code, role: s.role, act: approve ? 'approved' : 'rejected', note: note, stage: a.Stage });
  a.Log = JSON.stringify(log).slice(0, 3000); a.UpdatedAt = Date.now();
  if (!approve) {
    a.Status = 'rejected';
    if (a.Type === 'payroll') { const r = table_('PayRuns').filter(function (x) { return x.RunId === d.runId; })[0]; if (r) { r.Status = 'rejected'; putRow_('PayRuns', r._row, r); } }
    notifyCodes_([a.Requester], 'Rejected: ' + a.Title, (names[s.code] || s.code) + ': ' + note);
  } else {
    d.i = (d.i || 0) + 1;
    if (d.i < d.chain.length) {
      a.Stage = d.chain[d.i];
      notifyCodes_([a.Requester], 'Moved on: ' + a.Title, 'Now waiting for ' + a.Stage);
      notifyCodes_(codesWithRole_(a.Stage).filter(function (c) { return c !== a.Requester; }), 'Waiting for ' + a.Stage, a.Title);
    } else {
      if (a.Type === 'expense') econPayExpense_(a);   // approved claims are paid from the company fund into the requester's Kian account
      a.Status = 'approved';
      if (a.Type === 'payroll') { const r = table_('PayRuns').filter(function (x) { return x.RunId === d.runId; })[0]; if (r) { r.Status = 'approved'; putRow_('PayRuns', r._row, r); } notifyCodes_(codesWithRole_('Accountant').concat(codesWithRole_('Finance')), 'Payroll approved', d.period + ' is ready to be paid.'); }
      if (a.Type === 'salary') { const old = table_('Salaries').filter(function (r) { return norm_(r.StaffCode) === d.code; })[0]; if (old) putRow_('Salaries', old._row, d.rec); else addRow_('Salaries', d.rec); }
      notifyCodes_([a.Requester], 'Approved: ' + a.Title, 'Final approval by ' + (names[s.code] || s.code));
    }
    a.Data = JSON.stringify(d);
  }
  putRow_('Approvals', a._row, a);
  audit_(s.code, 'approval_' + (approve ? 'ok' : 'no'), a.Type + ' ' + a.Id);
  bumpVer_();
  return { status: a.Status, stage: a.Stage };
}

function finOverview_(p, s) {
  need_(PAY_VIEW, s);
  const rows = staffRows_(), set = rows.filter(function (r) { return r.set; }), dept = {};
  set.forEach(function (r) { const k = r.dept || 'Unassigned'; dept[k] = dept[k] || { d: k, n: 0, gross: 0 }; dept[k].n++; dept[k].gross += r.gross; });
  const sum = function (f) { return set.reduce(function (a, r) { return a + f(r); }, 0); };
  const pend = {}; table_('Approvals').filter(function (a) { return a.Status === 'pending'; }).forEach(function (a) { pend[a.Stage] = (pend[a.Stage] || 0) + 1; });
  const runs = table_('PayRuns').sort(function (a, b) { return b.CreatedAt - a.CreatedAt; });
  return { staff: rows.length, withSalary: set.length, gross: sum(function (r) { return r.gross; }), net: sum(function (r) { return r.net; }), employer: sum(function (r) { return r.employer; }), paye: sum(function (r) { return r.paye; }), depts: Object.keys(dept).map(function (k) { return dept[k]; }).sort(function (a, b) { return b.gross - a.gross; }), pending: pend, last: runs[0] ? { period: runs[0].Period, status: runs[0].Status, net: runs[0].Net } : null };
}

/* ============================================================================
 *  ASAX LEDGER + COMPANY ECONOMY + APP VERSIONS                  added in v2.0.0
 * ============================================================================
 *  LEDGER   Sheet 'Ledger' is an append-only chain of blocks. Every block stores the hash of the
 *           block before it, so changing or deleting any old row breaks the chain and the
 *           "Verify chain" button shows exactly where. Only this script writes to it.
 *           Accounts: FUND (company money), u:<staffcode> (a Kian account), LOCK:<staffcode>
 *           (staked money), MARKET (portfolio / market result), STATUTORY (PAYE, NSSF, SHIF, levy),
 *           SYSTEM (money entering or leaving the system: capital, running costs).
 *  FUND     Separate from the investment portfolio. Pays salaries and approved expenses, earns
 *           network fees, takes the daily market result, pays running costs, and shares a daily
 *           yield with every Kian account (or takes their daily loss).
 *  DAILY    econTick runs once a day (trigger at 00:10 Nairobi, and on first use after midnight if
 *           it was missed). The day's return comes from: the portfolio's daily move, Kenya news
 *           sentiment, active economic events, a small drift and daily randomness.
 *  VERSIONS Sheet 'AppVersions' lists every release. Devices on an older version get an
 *           "Update system" prompt; a version marked Force = yes updates them automatically.
 * ============================================================================ */

const ECON = {
  SEED_FUND: 20000000,       // opening company capital (KES), written once as the GENESIS block
  RESERVE_PCT: 0.10, RESERVE_MIN: 1000000,   // the fund never pays yield / bonuses below this reserve
  INVESTED_PCT: 0.70,        // share of the fund that follows the market each day
  BETA: 0.5,                 // how strongly the portfolio's daily move reaches the fund
  DRIFT: 0.015,              // % per day of baseline growth
  OPEX_DAILY: 12000,         // servers, licences, rent... paid from the fund every day
  RET_CAP: 4,                // daily return is limited to +/- this %
  USER_BETA: 0.35, USER_BASE: 0.008, USER_CAP: 1.5,   // Kian accounts: share of the fund's return, % per day
  NEWS_STEP: 0.02, NEWS_CAP: 0.30,
  AUTO_EVENT_CHANCE: 0.14,
  CHECKIN_BASE: 50, CHECKIN_STEP: 10, CHECKIN_MAX: 200,
  STAKE_MIN: 1000, STAKE_PENALTY: 0.02,
  STAKE_TIERS: { 7: { gain: 1.5, shield: 0.6 }, 30: { gain: 2, shield: 0.5 }, 90: { gain: 3, shield: 0.35 } },   // gain = x yield, shield = share of a loss still taken
  WITHDRAW_FEE_PCT: 1,            // % of a B2C withdrawal that goes to FUND, mirrors the existing transfer fee
  TREASURY_PCT: 0.15,             // share of FUND the desks below actively work each day, separate from the user-facing market return
  DESKS: [                        // simulated internal "desks" — this is what makes the fund self-sustaining rather than user-funded
    { key: 'arb',   name: 'Arbitrage desk',      lo: -0.10, hi: 0.35 },
    { key: 'liq',   name: 'Liquidity provision',  lo: -0.15, hi: 0.30 },
    { key: 'carry', name: 'Treasury carry',       lo:  0.02, hi: 0.18 }
  ],
  DIVIDEND_DOW: 1, DIVIDEND_SHARE: 0.5,   // 1 = Monday. Pays out this share of desk + fee profit banked since the last dividend, pro-rata by Kian balance
  TZ: 'Africa/Nairobi'
};
const KE_EVENTS = [
  { t: 'CBK cuts the Central Bank Rate', k: 'CBK', lo: 0.05, hi: 0.25 },
  { t: 'CBK raises rates to fight inflation', k: 'CBK', lo: -0.25, hi: -0.05 },
  { t: 'Shilling strengthens against the dollar', k: 'FX', lo: 0.05, hi: 0.2 },
  { t: 'Shilling weakens past its recent range', k: 'FX', lo: -0.25, hi: -0.05 },
  { t: 'Good long-rains season lifts agriculture', k: 'WEATHER', lo: 0.05, hi: 0.2 },
  { t: 'Drought hits key farming counties', k: 'WEATHER', lo: -0.3, hi: -0.1 },
  { t: 'Finance Bill tax changes unsettle markets', k: 'POLICY', lo: -0.35, hi: -0.1 },
  { t: 'Safaricom and the big banks post strong results', k: 'NSE', lo: 0.1, hi: 0.3 },
  { t: 'Protests disrupt business in Nairobi', k: 'POLITICS', lo: -0.4, hi: -0.1 },
  { t: 'Eurobond buyback eases debt worries', k: 'DEBT', lo: 0.05, hi: 0.2 },
  { t: 'Tea and coffee export prices rise', k: 'TRADE', lo: 0.05, hi: 0.2 },
  { t: 'Fuel price review raises transport costs', k: 'FUEL', lo: -0.2, hi: -0.05 }
];
const NEWS_POS_ = /(surge|rally|growth|record high|profit|beats|rate cut|strengthen|boost|recover|upgrade|inflows|expands)/i;
const NEWS_NEG_ = /(crisis|protest|plunge|slump|loss|rate hike|weaken|inflation rises|drought|default|downgrade|tax hike|outflows|shortage|layoffs)/i;

function clamp_(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function econToday_() { return Utilities.formatDate(new Date(), ECON.TZ, 'yyyy-MM-dd'); }
function econRng_(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- ledger ---------- */
function econState_() { return jparse_(cfgGet_('econ_state'), null); }
function econSave_(st) { cfgSet_('econ_state', JSON.stringify(st)); }
function blockHash_(prev, seq, ts, kind, from, to, amt, memo, ref) { return sha_([prev, seq, ts, kind, from, to, Number(amt).toFixed(2), memo, ref].join('|')); }
/** Appends blocks to the chain. st = the economy state (updated in place and saved). */
function led_(st, entries) {
  const rows = [], ts = String(Date.now());
  entries.forEach(function (e) {
    const amt = round2_(e.amt); if (!(amt > 0)) return;
    const memo = str_(e.memo || '', 160), ref = str_(e.ref || '', 60);
    st.seq++;
    const hash = blockHash_(st.hash, st.seq, ts, e.kind, e.from, e.to, amt, memo, ref);
    rows.push({ Seq: st.seq, Ts: ts, Kind: e.kind, From: e.from, To: e.to, Amount: amt, Memo: memo, Ref: ref, Prev: st.hash, Hash: hash });
    st.hash = hash;
    if (e.to === 'FUND') st.fund = round2_(st.fund + amt);
    if (e.from === 'FUND') st.fund = round2_(st.fund - amt);
  });
  if (rows.length) addRows_('Ledger', rows);
  econSave_(st);
  return rows.length;
}
function econInit_() {
  let st = econState_();
  if (st && st.hash) return st;
  st = { fund: 0, seq: 0, hash: 'GENESIS', lastDay: '', lastTickSeq: 0 };
  led_(st, [{ kind: 'GENESIS', from: 'SYSTEM', to: 'FUND', amt: ECON.SEED_FUND, memo: 'Opening company capital' }]);
  return st;
}
function econReserve_(st) { return Math.max(ECON.RESERVE_MIN, st.fund * ECON.RESERVE_PCT); }
function acctCredit_(code, amt) { const a = ensureAcct_(code); setBal_(a, a.Balance + amt); }
function acctDebit_(code, amt) { const a = ensureAcct_(code); if (a.Balance < amt) throw fail_('INSUFFICIENT', 'Insufficient funds in your Kian account.'); setBal_(a, a.Balance - amt); }
function ledOut_(r) { return { seq: r.Seq, ts: Number(r.Ts), kind: r.Kind, from: r.From, to: r.To, amt: r.Amount, memo: r.Memo, ref: r.Ref, hash: r.Hash, prev: r.Prev }; }

/** A network fee taken from a user's transfer goes into the company fund. */
function econFee_(code, fee, memo, ref) {
  fee = round2_(fee); if (!(fee > 0)) return;
  led_(econInit_(), [{ kind: 'FEE', from: 'u:' + code, to: 'FUND', amt: fee, memo: memo, ref: ref }]);
}
/** Releasing an approved payroll run: the fund pays gross + employer costs; staff get net; the rest goes to statutory bodies. */
function econPayroll_(run, lines) {
  const st = econInit_();
  const cost = lines.reduce(function (a, l) { return a + (Number(l.g) || 0) + (Number(l.e) || 0); }, 0);
  const net = lines.reduce(function (a, l) { return a + (Number(l.net) || 0); }, 0);
  if (st.fund - cost < 0) throw fail_('FUNDS', 'The company fund (KES ' + Math.round(st.fund).toLocaleString('en-US') + ') cannot cover this payroll (KES ' + Math.round(cost).toLocaleString('en-US') + ').');
  const en = lines.filter(function (l) { return Number(l.net) > 0; }).map(function (l) { return { kind: 'PAYROLL', from: 'FUND', to: 'u:' + l.c, amt: Number(l.net), memo: 'Salary ' + run.Period, ref: run.RunId }; });
  if (cost - net > 0) en.push({ kind: 'STATUTORY', from: 'FUND', to: 'STATUTORY', amt: cost - net, memo: 'PAYE, NSSF, SHIF, housing levy ' + run.Period, ref: run.RunId });
  led_(st, en);
  lines.forEach(function (l) { if (Number(l.net) > 0) { acctCredit_(l.c, Number(l.net)); awardTx_(l.c, 'Salary ' + run.Period, Number(l.net), 'SAL-' + run.RunId + '-' + l.c); } });
}
function econPayExpense_(a) {
  const st = econInit_(), amt = Number(a.Amount) || 0;
  if (!(amt > 0)) return;
  if (st.fund - amt < 0) throw fail_('FUNDS', 'The company fund cannot cover this claim right now.');
  led_(st, [{ kind: 'EXPENSE', from: 'FUND', to: 'u:' + a.Requester, amt: amt, memo: str_(a.Title, 100), ref: a.Id }]);
  acctCredit_(a.Requester, amt);
  awardTx_(a.Requester, 'Expense claim paid \u00b7 ' + str_(a.Title, 70), amt, 'EXP-' + a.Id);
}

/* ---------- daily engine ---------- */
function econPortfolioReturn_() {
  try {
    const pf = kvRead_('asax_portfolio_v3'), pr = kvRead_('asax_pf_prices_v1');
    if (!pf || !pr) return 0;
    const hold = JSON.parse(pf.v) || [], P = (JSON.parse(pr.v) || {}).p || {};
    let now = 0, prev = 0;
    hold.forEach(function (h) { const q = Number(h.qty) || 0, px = P[h.symbol]; if (!q || !px || !px[0]) return; const v = q * px[0], chg = Number(px[1]) || 0; now += v; prev += v / (1 + chg / 100); });
    return prev > 0 ? (now / prev - 1) * 100 : 0;
  } catch (e) { return 0; }
}
function econNewsPulse_() {
  let pos = 0, neg = 0;
  try {
    const since = Date.now() - 864e5;
    tail_('News', 500).forEach(function (n) {
      if (n.Group !== 'kenya' || n.Published < since) return;
      const w = n.Score >= NEWS_IMPORTANT ? 2 : 1, t = n.Title + ' ' + (n.Summary || '');
      if (NEWS_NEG_.test(t)) neg += w; else if (NEWS_POS_.test(t)) pos += w;
    });
  } catch (e) {}
  return { pulse: clamp_((pos - neg) * ECON.NEWS_STEP, -ECON.NEWS_CAP, ECON.NEWS_CAP), pos: pos, neg: neg };
}
function econEvents_(all) {
  const now = Date.now();
  return table_('EconEvents').filter(function (e) { return e.Id && (all || (e.Status === 'active' && e.StartAt <= now && e.EndAt > now)); });
}
function streakMap_() {
  const m = {}; table_('Config').forEach(function (r) { if (String(r.Key).indexOf('streak:') === 0) m[String(r.Key).slice(7)] = jparse_(r.Value, {}); });
  return m;
}
/** The fund's own "desks" — simulated internal strategies that earn or lose for the company itself,
 *  separate from the market-move passed on to Kian holders. This is what lets the fund sustain its
 *  own payouts (dividends, bonuses) without needing new deposits: it is still a simulation seeded by
 *  the day's hash, not a connection to a real exchange. */
function econDesks_(st, rng) {
  const pool = Math.max(0, st.fund) * ECON.TREASURY_PCT, en = [], report = [];
  ECON.DESKS.forEach(function (d) {
    const pct = round2_(d.lo + rng() * (d.hi - d.lo)), amt = round2_(pool / ECON.DESKS.length * pct / 100);
    if (amt > 0) en.push({ kind: 'DESK', from: 'DESK:' + d.key, to: 'FUND', amt: amt, memo: d.name + ' \u00b7 ' + pct.toFixed(3) + '%' });
    else if (amt < 0) en.push({ kind: 'DESK', from: 'FUND', to: 'DESK:' + d.key, amt: -amt, memo: d.name + ' \u00b7 ' + pct.toFixed(3) + '%' });
    report.push({ key: d.key, name: d.name, pct: pct, amt: amt });
  });
  if (en.length) led_(st, en);
  return report;
}
/** Weekly dividend: a share of what the desks + fees banked since the last dividend, paid pro-rata by
 *  Kian balance. Funded entirely from the fund's own activity (desks, network fees) — never taken out
 *  of other users' balances the way the daily yield redistribution can be under scale-down. */
function econDividend_(st, day, deskNet) {
  const dow = new Date(day + 'T12:00:00+03:00').getDay();
  if (dow !== ECON.DIVIDEND_DOW) return 0;
  const lastRows = tail_('Ledger', 6000).filter(function (x) { return x.Kind === 'DESK' || x.Kind === 'FEE'; });
  const since = lastRows.filter(function (x) { return !st.lastDivSeq || Number(x.Seq) > st.lastDivSeq; });
  const banked = round2_(since.reduce(function (a, x) { return a + (x.To === 'FUND' ? x.Amount : -x.Amount); }, 0));
  const pot = Math.max(0, banked) * ECON.DIVIDEND_SHARE, room = Math.max(0, st.fund - econReserve_(st));
  const pay = Math.min(pot, room); if (pay < 1) { st.lastDivSeq = st.seq; return 0; }
  const holders = table_('Accounts').filter(function (a) { return a.AccountId === 'kian' && a.Balance >= 1; });
  const total = holders.reduce(function (a, h) { return a + h.Balance; }, 0); if (total <= 0) { st.lastDivSeq = st.seq; return 0; }
  const en = [];
  holders.forEach(function (h) {
    const code = norm_(h.StaffCode), share = round2_(pay * (h.Balance / total)); if (share < 0.01) return;
    en.push({ kind: 'DIVIDEND', from: 'FUND', to: 'u:' + code, amt: share, memo: 'Weekly dividend from fund desks & fees' });
    acctCredit_(code, share);
    awardTx_(code, 'Weekly dividend \u00b7 fund desks & fees', share, 'DIV-' + day + '-' + code);
    notifyCodes_([code], 'Dividend paid', 'KES ' + share.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' \u00b7 your share of the fund\u2019s own earnings this week.');
  });
  if (en.length) led_(st, en);
  st.lastDivSeq = st.seq;
  return round2_(en.reduce(function (a, e) { return a + e.amt; }, 0));
}
function econTick_() {
  const st = econInit_(), day = econToday_();
  if (st.lastDay === day) return null;
  const rng = econRng_('asax' + day), now = Date.now();
  if (rng() < ECON.AUTO_EVENT_CHANCE) {
    const tp = KE_EVENTS[Math.floor(rng() * KE_EVENTS.length)], days = 1 + Math.floor(rng() * 4);
    addRow_('EconEvents', { Id: newId_('E'), Title: tp.t, Kind: tp.k, Impact: round2_(tp.lo + rng() * (tp.hi - tp.lo)), StartAt: now, EndAt: now + days * 864e5, Status: 'active', Source: 'sim', CreatedBy: 'system' });
  }
  const evs = econEvents_(false), evSum = evs.reduce(function (a, e) { return a + Number(e.Impact || 0); }, 0);
  const news = econNewsPulse_(), pf = econPortfolioReturn_(), noise = (rng() - 0.5) * 0.3;
  const r = clamp_(ECON.BETA * pf + ECON.DRIFT + evSum + news.pulse + noise, -ECON.RET_CAP, ECON.RET_CAP);
  const open = st.fund, firstSeq = st.lastTickSeq;
  const sinceRows = tail_('Ledger', 4000).filter(function (x) { return Number(x.Seq) > firstSeq; });
  const sumK = function (kinds, side) { return round2_(sinceRows.filter(function (x) { return kinds.indexOf(x.Kind) >= 0 && (side ? (side === 'in' ? x.To === 'FUND' : x.From === 'FUND') : true); }).reduce(function (a, x) { return a + x.Amount; }, 0)); };
  const fees = sumK(['FEE'], 'in'), payroll = sumK(['PAYROLL', 'STATUTORY'], 'out'), expenses = sumK(['EXPENSE'], 'out');

  const en = [], mkt = round2_(Math.max(0, open) * ECON.INVESTED_PCT * r / 100);
  if (mkt > 0) en.push({ kind: 'MARKET', from: 'MARKET', to: 'FUND', amt: mkt, memo: 'Daily market return ' + r.toFixed(3) + '%' });
  else if (mkt < 0) en.push({ kind: 'MARKET', from: 'FUND', to: 'MARKET', amt: -mkt, memo: 'Daily market return ' + r.toFixed(3) + '%' });
  en.push({ kind: 'OPEX', from: 'FUND', to: 'SYSTEM', amt: Math.min(ECON.OPEX_DAILY, Math.max(0, st.fund + mkt)), memo: 'Servers, licences and running costs' });
  led_(st, en);

  const deskReport = econDesks_(st, rng), deskNet = round2_(deskReport.reduce(function (a, d) { return a + d.amt; }, 0));

  /* Kian accounts: a share of the day's return, with a streak boost on gains */
  const baseRate = clamp_(ECON.USER_BETA * r + ECON.USER_BASE, -ECON.USER_CAP, ECON.USER_CAP), streaks = streakMap_(), codes = [];
  const plan = table_('Accounts').filter(function (a) { return a.AccountId === 'kian' && a.Balance >= 1; }).map(function (a) {
    const code = norm_(a.StaffCode), sk = streaks[code] || { n: 0 }, boost = 1 + Math.min(sk.n || 0, 10) * 0.01;
    const rate = baseRate > 0 ? baseRate * boost : baseRate;
    return { a: a, code: code, rate: rate, d: round2_(a.Balance * rate / 100) };
  });
  let pos = 0, neg = 0; plan.forEach(function (p) { if (p.d > 0) pos += p.d; else neg -= p.d; });
  const room = Math.max(0, st.fund + neg - econReserve_(st)), scale = pos > room ? (pos > 0 ? room / pos : 0) : 1, ye = [];
  let userNet = 0; const txr = [];
  plan.forEach(function (p) {
    const d = p.d > 0 ? round2_(p.d * scale) : p.d;
    if (!d) return;
    setBal_(p.a, p.a.Balance + d); userNet += d;
    txr.push(awardRow_(p.code, d > 0 ? 'Daily yield ' + (p.rate >= 0 ? '+' : '') + p.rate.toFixed(2) + '%' : 'Market dip ' + p.rate.toFixed(2) + '%', d, 'YLD-' + day + '-' + p.code));
    if (d > 0) ye.push({ kind: 'YIELD', from: 'FUND', to: 'u:' + p.code, amt: d, memo: 'Daily yield ' + p.rate.toFixed(3) + '%' });
    else ye.push({ kind: 'YIELD', from: 'u:' + p.code, to: 'FUND', amt: -d, memo: 'Market loss ' + p.rate.toFixed(3) + '%' });
    notifyCodes_([p.code], d > 0 ? 'Kian account grew' : 'Kian account dipped', (d > 0 ? '+' : '-') + 'KES ' + Math.abs(d).toLocaleString('en-US') + ' today (' + (p.rate >= 0 ? '+' : '') + p.rate.toFixed(2) + '%). Company return ' + (r >= 0 ? '+' : '') + r.toFixed(2) + '%.');
  });
  if (ye.length) led_(st, ye);
  try { addRows_('Transactions', txr.filter(Boolean)); } catch (e) { Logger.log('yield tx: ' + e.message); }   // one batched write for every account
  plan.forEach(function (p) { const d = p.d > 0 ? round2_(p.d * scale) : 0; if (d > 0) { try { loanAutoRepay_(p.code, d, 'daily yield', st); } catch (e) {} } });

  /* stakes: accrue the boosted yield; pay out at maturity */
  const se = [];
  table_('Stakes').filter(function (x) { return x.Status === 'active'; }).forEach(function (x) {
    const tier = ECON.STAKE_TIERS[x.Days] || { gain: 1, shield: 1 };
    const rate = baseRate > 0 ? baseRate * tier.gain : baseRate * tier.shield;
    x.Accrued = round2_(Math.max(-x.Principal * 0.05, x.Accrued + x.Principal * rate / 100));
    if (x.EndAt <= now) {
      x.Status = 'matured'; x.ClosedAt = now;
      const code = norm_(x.StaffCode);
      se.push({ kind: 'UNLOCK', from: 'LOCK:' + code, to: 'u:' + code, amt: x.Principal, memo: 'Stake matured (' + x.Days + 'd)', ref: x.Id });
      let pay = x.Accrued;
      if (pay > 0) { pay = round2_(Math.min(pay, Math.max(0, st.fund - econReserve_(st)))); if (pay > 0) se.push({ kind: 'STAKE_YIELD', from: 'FUND', to: 'u:' + code, amt: pay, memo: 'Stake reward', ref: x.Id }); }
      else if (pay < 0) se.push({ kind: 'STAKE_YIELD', from: 'u:' + code, to: 'FUND', amt: -pay, memo: 'Stake market loss', ref: x.Id });
      acctCredit_(code, x.Principal + pay);
      awardTx_(code, 'Stake matured \u00b7 ' + x.Days + 'd' + (pay ? ' (' + (pay > 0 ? 'reward +' : 'loss -') + Math.abs(round2_(pay)).toLocaleString('en-US') + ')' : ''), x.Principal + pay, 'STK-' + x.Id);
      notifyCodes_([code], 'Stake matured', 'KES ' + Math.round(x.Principal + pay).toLocaleString('en-US') + ' is back in your Kian account (' + (pay >= 0 ? '+' : '') + Math.round(pay).toLocaleString('en-US') + ').');
    }
    putRow_('Stakes', x._row, x);
  });
  if (se.length) led_(st, se);

  const bonus = round2_(sinceRows.filter(function (x) { return x.Kind === 'BONUS'; }).reduce(function (a, x) { return a + x.Amount; }, 0));
  const dividends = econDividend_(st, day, deskNet);
  addRow_('EconDaily', { Day: day, Open: open, Close: st.fund, ReturnPct: round2_(r), Market: mkt, Fees: fees, Payroll: payroll, Expenses: expenses, Opex: ECON.OPEX_DAILY, UserNet: round2_(userNet), Bonus: bonus, PfPct: round2_(pf), NewsPct: round2_(news.pulse), Events: str_(evs.map(function (e) { return e.Title; }).join(' | '), 300), Desks: str_(JSON.stringify(deskReport), 500), DeskNet: deskNet, Dividends: dividends });
  st.lastDay = day; st.lastTickSeq = st.seq; econSave_(st);
  bumpVer_();
  return { day: day, r: r };
}
/** Time trigger entry point (also runnable from the editor). */
function econTick() { return withLock_(econTick_); }
function econCatchUp_() { const st = econInit_(); if (st.lastDay !== econToday_()) econTick_(); }

/* ---------- API: everyone ---------- */
function dayKey_(ms) { return Utilities.formatDate(new Date(ms), ECON.TZ, 'yyyy-MM-dd'); }
function econMine_(p, s) {
  econCatchUp_();
  const code = s.code, st = econState_(), me = 'u:' + code, now = Date.now();
  const led = tail_('Ledger', 4000).filter(function (x) { return x.From === me || x.To === me; });
  const byDay = {};
  led.filter(function (x) { return x.Kind === 'YIELD'; }).forEach(function (x) { const d = dayKey_(Number(x.Ts)); byDay[d] = (byDay[d] || 0) + (x.To === me ? x.Amount : -x.Amount); });
  const hist = Object.keys(byDay).sort().slice(-14).map(function (d) { return { d: d, amt: round2_(byDay[d]) }; });
  const fees30 = round2_(led.filter(function (x) { return x.Kind === 'FEE' && Number(x.Ts) > now - 30 * 864e5; }).reduce(function (a, x) { return a + x.Amount; }, 0));
  const divHist = led.filter(function (x) { return x.Kind === 'DIVIDEND'; }).sort(function (x, y) { return Number(y.Ts) - Number(x.Ts); }).slice(0, 12)
    .map(function (x) { return { t: Number(x.Ts), amt: x.Amount }; });
  const a = getAcct_(code), sk = streakMap_()[code] || { n: 0, day: '' }, today = econToday_();
  const daily = table_('EconDaily').sort(function (x, y) { return x.Day < y.Day ? -1 : 1; }), last = daily[daily.length - 1] || null;
  const stakes = table_('Stakes').filter(function (x) { return norm_(x.StaffCode) === code; }).sort(function (x, y) { return y.StartAt - x.StartAt; }).slice(0, 12)
    .map(function (x) { return { id: x.Id, amt: x.Principal, days: x.Days, start: x.StartAt, end: x.EndAt, acc: x.Accrued, status: x.Status }; });
  const next = sk.day === today ? sk.n : (sk.day && dayKey_(Date.parse(sk.day + 'T12:00:00+03:00') + 864e5) === today ? sk.n + 1 : 1);
  return {
    bal: a ? a.Balance : 0, hist: hist, fees30: fees30, stakes: stakes,
    last: last ? {
      day: last.Day, ret: last.ReturnPct, pf: last.PfPct, news: last.NewsPct,
      desks: jparse_(last.Desks, []), deskNet: last.DeskNet || 0, dividends: last.Dividends || 0
    } : null,
    divHist: divHist, nextDividendDow: ECON.DIVIDEND_DOW,
    streak: { n: sk.n || 0, done: sk.day === today, reward: Math.min(ECON.CHECKIN_MAX, ECON.CHECKIN_BASE + ECON.CHECKIN_STEP * (next - 1)) },
    events: econEvents_(false).map(function (e) { return { id: e.Id, t: e.Title, k: e.Kind, imp: e.Impact, end: e.EndAt, src: e.Source }; }),
    tiers: ECON.STAKE_TIERS, min: ECON.STAKE_MIN, penalty: ECON.STAKE_PENALTY,
    blocks: led.slice(-15).reverse().map(ledOut_), height: st ? st.seq : 0
  };
}
function econCheckin_(p, s) {
  const code = s.code, today = econToday_(), key = 'streak:' + code, sk = jparse_(cfgGet_(key), { n: 0, day: '' });
  if (sk.day === today) throw fail_('BAD', 'You already checked in today.');
  const yest = dayKey_(Date.now() - 864e5);
  sk.n = sk.day === yest ? sk.n + 1 : 1; sk.day = today;
  const reward = Math.min(ECON.CHECKIN_MAX, ECON.CHECKIN_BASE + ECON.CHECKIN_STEP * (sk.n - 1)), st = econInit_();
  if (st.fund - reward < econReserve_(st)) throw fail_('BAD', 'The daily bonus pool is paused while the company reserve rebuilds.');
  led_(st, [{ kind: 'BONUS', from: 'FUND', to: 'u:' + code, amt: reward, memo: 'Daily check-in, day ' + sk.n }]);
  acctCredit_(code, reward); cfgSet_(key, JSON.stringify(sk));
  awardTx_(code, 'Daily check-in bonus \u00b7 day ' + sk.n, reward, 'CHK-' + today + '-' + code);
  try { loanAutoRepay_(code, reward, 'check-in bonus', st); } catch (e) {}
  bumpVer_();
  return { reward: reward, streak: sk.n };
}
function econStake_(p, s) {
  const code = s.code, u = findUser_(code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  checkPin_(u, p.pin);
  const days = Number(p.days), tier = ECON.STAKE_TIERS[days], amt = round2_(num_(p.amount));
  if (!tier) throw fail_('BAD', 'Choose 7, 30 or 90 days.');
  if (amt < ECON.STAKE_MIN) throw fail_('BAD', 'The minimum stake is KES ' + ECON.STAKE_MIN + '.');
  acctDebit_(code, amt);
  const now = Date.now(), id = newId_('S');
  addRow_('Stakes', { Id: id, StaffCode: code, Principal: amt, Days: days, StartAt: now, EndAt: now + days * 864e5, Accrued: 0, Status: 'active', ClosedAt: 0 });
  led_(econInit_(), [{ kind: 'STAKE', from: 'u:' + code, to: 'LOCK:' + code, amt: amt, memo: 'Locked for ' + days + ' days', ref: id }]);
  awardTx_(code, 'Locked in ' + days + '-day stake', -amt, 'STKL-' + id);
  audit_(code, 'stake', id + ' KES ' + amt + ' ' + days + 'd'); bumpVer_();
  return { id: id };
}
function econUnstake_(p, s) {
  const code = s.code, u = findUser_(code); checkPin_(u, p.pin);
  const x = table_('Stakes').filter(function (r) { return r.Id === String(p.id) && norm_(r.StaffCode) === code && r.Status === 'active'; })[0];
  if (!x) throw fail_('BAD', 'Stake not found.');
  const st = econInit_(), penalty = round2_(x.Principal * ECON.STAKE_PENALTY), loss = Math.min(0, x.Accrued), back = round2_(x.Principal - penalty + loss);
  led_(st, [{ kind: 'UNLOCK', from: 'LOCK:' + code, to: 'u:' + code, amt: x.Principal, memo: 'Stake broken early', ref: x.Id },
            { kind: 'PENALTY', from: 'u:' + code, to: 'FUND', amt: penalty - loss, memo: 'Early-exit penalty', ref: x.Id }]);
  acctCredit_(code, back);
  awardTx_(code, 'Stake broken early (' + Math.round(ECON.STAKE_PENALTY * 100) + '% penalty)', back, 'STKB-' + x.Id);
  x.Status = 'broken'; x.ClosedAt = Date.now(); putRow_('Stakes', x._row, x);
  audit_(code, 'unstake', x.Id); bumpVer_();
  return { back: back, penalty: penalty };
}
function econLedger_(p, s) {
  const all = inRoles_(PAY_VIEW, s.role), me = 'u:' + s.code, n = clamp_(Number(p.n) || 40, 5, 200);
  const rows = tail_('Ledger', 1500).filter(function (x) { return all || x.From === me || x.To === me; }).slice(-n).reverse().map(ledOut_);
  return { rows: rows, height: (econState_() || {}).seq || 0 };
}

/* ---------- API: finance roles ---------- */
function verifyChain_(maxRows) {
  const rows = table_('Ledger').sort(function (a, b) { return a.Seq - b.Seq; }), use = maxRows ? rows.slice(-maxRows) : rows;
  let prev = maxRows && rows.length > use.length ? rows[rows.length - use.length - 1].Hash : 'GENESIS', fund = 0, bad = 0;
  if (!maxRows) { /* full replay also re-adds the fund balance */ }
  for (let i = 0; i < use.length; i++) {
    const r = use[i];
    if (r.Prev !== prev || r.Hash !== blockHash_(r.Prev, r.Seq, r.Ts, r.Kind, r.From, r.To, r.Amount, r.Memo, r.Ref)) { bad = r.Seq; break; }
    if (r.To === 'FUND') fund += r.Amount; if (r.From === 'FUND') fund -= r.Amount;
    prev = r.Hash;
  }
  const st = econState_() || {};
  const tail = use.length ? use[use.length - 1] : null;
  const linked = !bad && (!tail || (tail.Hash === st.hash && tail.Seq === st.seq));
  return { ok: !bad && linked, blocks: use.length, brokenAt: bad || (linked ? 0 : (tail ? tail.Seq : 0)), fundReplay: maxRows ? null : round2_(fund), fundState: st.fund };
}
function econVerify_(p, s) { need_(PAY_VIEW, s); const v = verifyChain_(0); v.fundOk = v.fundReplay === null || Math.abs(v.fundReplay - v.fundState) < 0.05; v.ok = v.ok && v.fundOk; return v; }
function econCompany_(p, s) {
  need_(PAY_VIEW, s); econCatchUp_();
  const st = econState_(), daily = table_('EconDaily').sort(function (a, b) { return a.Day < b.Day ? -1 : 1; }).slice(-30);
  const sum = function (k) { return round2_(daily.reduce(function (a, d) { return a + (Number(d[k]) || 0); }, 0)); };
  let users = 0; table_('Accounts').forEach(function (a) { if (a.AccountId === 'kian') users += a.Balance; });
  let locked = 0; table_('Stakes').forEach(function (x) { if (x.Status === 'active') locked += x.Principal; });
  const chk = verifyChain_(300), names = nameMap_();
  return {
    fund: st.fund, reserve: round2_(econReserve_(st)), users: round2_(users), locked: round2_(locked), height: st.seq, hash: st.hash, ok: chk.ok, today: econToday_(), lastDay: st.lastDay,
    cfg: { opex: ECON.OPEX_DAILY, invested: ECON.INVESTED_PCT, beta: ECON.BETA, seed: ECON.SEED_FUND },
    daily: daily.map(function (d) { return { day: d.Day, open: d.Open, close: d.Close, ret: d.ReturnPct, mkt: d.Market, fees: d.Fees, pay: d.Payroll, exp: d.Expenses, opex: d.Opex, usr: d.UserNet, bonus: d.Bonus, pf: d.PfPct, news: d.NewsPct, ev: d.Events, desks: jparse_(d.Desks, []), deskNet: d.DeskNet || 0, div: d.Dividends || 0 }; }),
    month: { mkt: sum('Market'), fees: sum('Fees'), pay: sum('Payroll'), exp: sum('Expenses'), opex: sum('Opex'), usr: sum('UserNet'), bonus: sum('Bonus'), deskNet: sum('DeskNet'), div: sum('Dividends') },
    events: econEvents_(true).sort(function (a, b) { return b.StartAt - a.StartAt; }).slice(0, 14).map(function (e) { return { id: e.Id, t: e.Title, k: e.Kind, imp: e.Impact, start: e.StartAt, end: e.EndAt, st: e.Status, src: e.Source, by: names[e.CreatedBy] || e.CreatedBy, live: e.Status === 'active' && e.EndAt > Date.now() }; }),
    blocks: tail_('Ledger', 40).reverse().map(ledOut_).slice(0, 25)
  };
}
function econEventAdd_(p, s) {
  needAdmin_(s);
  const title = str_(p.title, 120).trim(), imp = round2_(clamp_(Number(p.impact), -3, 3)), days = clamp_(Math.round(Number(p.days) || 1), 1, 30);
  if (!title || !isFinite(imp)) throw fail_('BAD', 'Give the event a title and an impact between -3 and +3 (% per day).');
  const now = Date.now(), kind = str_(p.kind || 'OTHER', 12).toUpperCase();
  addRow_('EconEvents', { Id: newId_('E'), Title: title, Kind: kind, Impact: imp, StartAt: now, EndAt: now + days * 864e5, Status: 'active', Source: 'admin', CreatedBy: s.code });
  audit_(s.code, 'econ_event', title + ' ' + imp); bumpVer_();
  return { saved: true };
}
function econEventEnd_(p, s) {
  needAdmin_(s);
  const e = table_('EconEvents').filter(function (x) { return x.Id === String(p.id); })[0];
  if (!e) throw fail_('BAD', 'Event not found.');
  e.Status = 'ended'; e.EndAt = Math.min(e.EndAt, Date.now()); putRow_('EconEvents', e._row, e); bumpVer_();
  return { ended: true };
}

/* ---------- app versions ---------- */
function verCmp_(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; } return 0; }
function appLatest_() { let best = null; table_('AppVersions').forEach(function (r) { if (r.Version && (!best || verCmp_(r.Version, best.Version) > 0)) best = r; }); return best; }
function appInfo_() {
  const c = CacheService.getScriptCache(), hit = c.get('appv');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const r = appLatest_(), o = r ? { v: r.Version, force: r.Force === 'yes', notes: r.Notes, at: r.ReleasedAt, sealed: appSealed_(r.Version) } : { v: '', force: false, notes: '', at: 0 };
  c.put('appv', JSON.stringify(o), 60);
  return o;
}
function appVersion_() { return { app: appInfo_() }; }
function appVersions_(p, s) {
  const names = nameMap_(), use = {}, week = Date.now() - 7 * 864e5;
  table_('EngineClients').forEach(function (c) { if (c.LastSeen > week && c.Version) use[c.Version] = (use[c.Version] || 0) + 1; });
  const rows = table_('AppVersions').filter(function (r) { return r.Version; }).sort(function (a, b) { return verCmp_(b.Version, a.Version); });
  return { latest: appInfo_(), list: rows.map(function (r) { return { v: r.Version, at: r.ReleasedAt, notes: r.Notes, force: r.Force === 'yes', by: names[r.ReleasedBy] || r.ReleasedBy, devices: use[r.Version] || 0 }; }) };
}
function appRegister_(p, s) {
  need_(['CEO', 'Admin', 'Developer'], s);
  const v = String(p.v || '').trim();
  if (!/^\d+\.\d+(\.\d+)?$/.test(v)) throw fail_('BAD', 'Version must look like 2.1.0');
  if (table_('AppVersions').some(function (r) { return r.Version === v; })) return { existing: true };
  const cur = appLatest_();
  if (cur && verCmp_(v, cur.Version) < 0) return { older: true };
  addRow_('AppVersions', { Version: v, ReleasedAt: Date.now(), Notes: str_(p.notes, 800), Force: p.force ? 'yes' : 'no', ReleasedBy: s.code });
  sealPut_(v, p.hash, s.code, false);
  CacheService.getScriptCache().remove('appv'); audit_(s.code, 'app_version', v); bumpVer_();
  return { registered: true };
}
function appForce_(p, s) {
  needAdmin_(s);
  const r = table_('AppVersions').filter(function (x) { return x.Version === String(p.v); })[0];
  if (!r) throw fail_('BAD', 'Version not found.');
  r.Force = p.force ? 'yes' : 'no'; putRow_('AppVersions', r._row, r);
  CacheService.getScriptCache().remove('appv'); audit_(s.code, 'app_force', r.Version + ' ' + r.Force); bumpVer_();
  return { force: p.force ? true : false };
}
function seedVersions_() {
  if (table_('AppVersions').length) return;
  addRows_('AppVersions', [
    { Version: '1.9.0', ReleasedAt: Date.now() - 60 * 864e5, Notes: 'ASAX Engine control plane, ASAX Mail, passkeys, Finance Ops.', Force: 'no', ReleasedBy: CONFIG.SEED_USERS[0].code },
    { Version: '2.0.0', ReleasedAt: Date.now() - 30 * 864e5, Notes: 'Terminal 2.0: engine settings, live prices, news summaries.', Force: 'no', ReleasedBy: CONFIG.SEED_USERS[0].code }
  ]);
}

/* ============================== NEWS AGGREGATOR =========================== */
/*  A timer pulls ~200 feeds on the server (publisher RSS plus Google News topic searches, which
 *  themselves cover thousands of outlets), scores each story for economic impact and stores the
 *  result in the 'News' sheet. Strong-impact stories also become a notification for every user.
 *  Feeds that are down or have moved are skipped; edit the lists below to add or drop sources.
 */
const NEWS_REFRESH_MIN = 30;           // allowed by Apps Script: 1, 5, 10, 15, 30
const NEWS_PER_FEED = 10, NEWS_MAX_AGE_DAYS = 7, NEWS_IMPORTANT = 60;
const NEWS_CAP = { global: 260, kenya: 160, africa: 100, crypto: 100, forex: 40, commodities: 50, tech: 70 };

const NEWS_FEEDS = {
  global: [
    'CNBC Top|https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
    'CNBC Markets|https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=15839069',
    'CNBC Economy|https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
    'CNBC Finance|https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664',
    'CNBC World|https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362',
    'MarketWatch|https://feeds.content.dowjones.io/public/rss/mw_topstories',
    'MarketWatch Live|https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines',
    'MarketWatch Pulse|https://feeds.content.dowjones.io/public/rss/mw_marketpulse',
    'WSJ Markets|https://feeds.content.dowjones.io/public/rss/RSSMarketsMain',
    'WSJ World|https://feeds.content.dowjones.io/public/rss/RSSWorldNews',
    'WSJ Business|https://feeds.content.dowjones.io/public/rss/WSJcomUSBusiness',
    'Yahoo Finance|https://finance.yahoo.com/news/rssindex',
    'BBC Business|https://feeds.bbci.co.uk/news/business/rss.xml',
    'BBC World|https://feeds.bbci.co.uk/news/world/rss.xml',
    'Guardian Business|https://www.theguardian.com/business/rss',
    'Guardian Economics|https://www.theguardian.com/business/economics/rss',
    'Guardian World|https://www.theguardian.com/world/rss',
    'Al Jazeera|https://www.aljazeera.com/xml/rss/all.xml',
    'Investing.com|https://www.investing.com/rss/news.rss',
    'Investing Stocks|https://www.investing.com/rss/news_25.rss',
    'Investing Economy|https://www.investing.com/rss/news_14.rss',
    'Seeking Alpha|https://seekingalpha.com/market_currents.xml',
    'Bloomberg Markets|https://feeds.bloomberg.com/markets/news.rss',
    'Bloomberg Politics|https://feeds.bloomberg.com/politics/news.rss',
    'Bloomberg Wealth|https://feeds.bloomberg.com/wealth/news.rss',
    'Economist Finance|https://www.economist.com/finance-and-economics/rss.xml',
    'Economist Business|https://www.economist.com/business/rss.xml',
    'Economist International|https://www.economist.com/international/rss.xml',
    'Forbes Business|https://www.forbes.com/business/feed/',
    'Forbes Money|https://www.forbes.com/money/feed/',
    'Fortune|https://fortune.com/feed/',
    'Business Insider|https://feeds.businessinsider.com/custom/all',
    'DW Business|https://rss.dw.com/rdf/rss-en-bus',
    'DW World|https://rss.dw.com/rdf/rss-en-all',
    'NPR Economy|https://feeds.npr.org/1017/rss.xml',
    'NPR Business|https://feeds.npr.org/1006/rss.xml',
    'NPR World|https://feeds.npr.org/1004/rss.xml',
    'NYT Business|https://rss.nytimes.com/services/xml/rss/nyt/Business.xml',
    'NYT Economy|https://rss.nytimes.com/services/xml/rss/nyt/Economy.xml',
    'NYT World|https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
    'NYT DealBook|https://rss.nytimes.com/services/xml/rss/nyt/Dealbook.xml',
    'Washington Post Business|https://feeds.washingtonpost.com/rss/business',
    'Federal Reserve|https://www.federalreserve.gov/feeds/press_all.xml',
    'Federal Reserve Policy|https://www.federalreserve.gov/feeds/press_monetary.xml',
    'ECB Press|https://www.ecb.europa.eu/rss/press.html',
    'Bank of England|https://www.bankofengland.co.uk/rss/news',
    'SEC Press|https://www.sec.gov/news/pressreleases.rss',
    'BLS|https://www.bls.gov/feed/bls_latest.rss',
    'BEA|https://apps.bea.gov/rss/rss.xml',
    'Sky News Business|https://feeds.skynews.com/feeds/rss/business.xml',
    'CNN Business|http://rss.cnn.com/rss/money_latest.rss',
    'CNN World|http://rss.cnn.com/rss/edition_world.rss',
    'CBS MoneyWatch|https://www.cbsnews.com/latest/rss/moneywatch',
    'ABC News Business|https://abcnews.go.com/abcnews/moneyheadlines',
    'Fox Business|https://moxie.foxbusiness.com/google-publisher/latest.xml',
    'Independent Business|https://www.independent.co.uk/news/business/rss',
    'Telegraph Business|https://www.telegraph.co.uk/business/rss.xml',
    'SCMP Business|https://www.scmp.com/rss/92/feed',
    'Nikkei Asia|https://asia.nikkei.com/rss/feed/nar',
    'Straits Times Business|https://www.straitstimes.com/news/business/rss.xml',
    'Economic Times Markets|https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
    'Times of India Business|https://timesofindia.indiatimes.com/rssfeeds/1898055.cms',
    'Mint Markets|https://www.livemint.com/rss/markets',
    'CNA Business|https://www.channelnewsasia.com/rssfeeds/8395954',
    'ABC Australia Business|https://www.abc.net.au/news/feed/51120/rss.xml',
    'Globe and Mail Business|https://www.theglobeandmail.com/arc/outboundfeeds/rss/category/business/',
    'Zero Hedge|https://feeds.feedburner.com/zerohedge/feed',
    'Calculated Risk|https://www.calculatedriskblog.com/feeds/posts/default',
    'Wolf Street|https://wolfstreet.com/feed/',
    'Investopedia|https://www.investopedia.com/feedbuilder/feed/getfeed/?feedName=rss_headline',
    'Motley Fool|https://www.fool.com/feeds/index.aspx',
    'Benzinga|https://www.benzinga.com/feed',
    'Nasdaq Markets|https://www.nasdaq.com/feed/rssoutbound?category=Markets',
    'TheStreet|https://www.thestreet.com/feeds/rss/index.xml',
    'Kiplinger|https://www.kiplinger.com/feed/all',
    'Axios|https://api.axios.com/feed/',
    'Quartz|https://qz.com/rss'
  ],
  kenya: [
    'Business Daily|https://www.businessdailyafrica.com/rss/',
    'Nation Business|https://nation.africa/kenya/business/rss.xml',
    'Nation Kenya|https://nation.africa/kenya/rss.xml',
    'The Star|https://www.the-star.co.ke/rss',
    'The Star Business|https://www.the-star.co.ke/rss/business',
    'Capital FM Business|https://www.capitalfm.co.ke/business/feed/',
    'Capital FM News|https://www.capitalfm.co.ke/news/feed/',
    'Kenyans.co.ke|https://www.kenyans.co.ke/feeds/news',
    'The Standard Business|https://www.standardmedia.co.ke/rss/business.php',
    'The Standard|https://www.standardmedia.co.ke/rss/headlines.php',
    'Citizen Digital|https://www.citizen.digital/rss',
    'Tuko|https://www.tuko.co.ke/rss/all.rss',
    'Kenyan Wall Street|https://kenyanwallstreet.com/feed/',
    'Business Today Kenya|https://businesstoday.co.ke/feed/',
    'Techweez|https://techweez.com/feed/',
    'KBC|https://www.kbc.co.ke/feed/',
    'People Daily|https://www.pd.co.ke/feed/',
    'The EastAfrican|https://www.theeastafrican.co.ke/tea/rss',
    'AllAfrica Kenya|https://allafrica.com/tools/headlines/rdf/kenya/headlines.rdf',
    'BBC Africa|https://feeds.bbci.co.uk/news/world/africa/rss.xml'
  ],
  africa: [
    'African Business|https://african.business/feed',
    'BusinessLIVE|https://www.businesslive.co.za/rss/',
    'TechCabal|https://techcabal.com/feed/',
    'Moneyweb|https://www.moneyweb.co.za/feed/',
    'AllAfrica Business|https://allafrica.com/tools/headlines/rdf/business/headlines.rdf',
    'AllAfrica Latest|https://allafrica.com/tools/headlines/rdf/latest/headlines.rdf',
    'CNBC Africa|https://www.cnbcafrica.com/feed/',
    'The Africa Report|https://www.theafricareport.com/feed/',
    'Daily Maverick|https://www.dailymaverick.co.za/feed/',
    'News24|https://feeds.news24.com/articles/news24/TopStories/rss',
    'Punch Nigeria|https://punchng.com/feed/',
    'Premium Times|https://www.premiumtimesng.com/feed',
    'BusinessDay Nigeria|https://businessday.ng/feed/',
    'Nairametrics|https://nairametrics.com/feed/',
    'Citi Newsroom Ghana|https://citinewsroom.com/feed/',
    'Egypt Independent|https://www.egyptindependent.com/feed/',
    'Daily News Tanzania|https://dailynews.co.tz/feed/',
    'Africanews|https://www.africanews.com/feed/rss',
    'Disrupt Africa|https://disrupt-africa.com/feed/',
    'Ventures Africa|https://venturesafrica.com/feed/',
    'ESI Africa|https://www.esi-africa.com/feed/'
  ],
  crypto: [
    'CoinDesk|https://www.coindesk.com/arc/outboundfeeds/rss/',
    'Cointelegraph|https://cointelegraph.com/rss',
    'Decrypt|https://decrypt.co/feed',
    'The Block|https://www.theblock.co/rss.xml',
    'Bitcoin Magazine|https://bitcoinmagazine.com/.rss/full/',
    'CryptoSlate|https://cryptoslate.com/feed/',
    'Bitcoin.com News|https://news.bitcoin.com/feed/',
    'CryptoPotato|https://cryptopotato.com/feed/',
    'NewsBTC|https://www.newsbtc.com/feed/',
    'Bitcoinist|https://bitcoinist.com/feed/',
    'BeInCrypto|https://beincrypto.com/feed/',
    'U.Today|https://u.today/rss',
    'AMBCrypto|https://ambcrypto.com/feed/',
    'CryptoNews|https://cryptonews.com/news/feed/',
    'Blockworks|https://blockworks.co/feed',
    'DL News|https://www.dlnews.com/arc/outboundfeeds/rss/',
    'CoinGape|https://coingape.com/feed/',
    'Crypto Briefing|https://cryptobriefing.com/feed/',
    'The Defiant|https://thedefiant.io/feed',
    'Ethereum Foundation|https://blog.ethereum.org/feed.xml'
  ],
  forex: [
    'FXStreet|https://www.fxstreet.com/rss/news',
    'ForexLive|https://www.forexlive.com/feed/news',
    'Investing Forex|https://www.investing.com/rss/news_1.rss',
    'Action Forex|https://www.actionforex.com/feed/',
    'BabyPips|https://www.babypips.com/feed.rss',
    'Forex Crunch|https://forexcrunch.com/feed/'
  ],
  commodities: [
    'OilPrice|https://oilprice.com/rss/main',
    'Mining.com|https://www.mining.com/feed/',
    'Kitco|https://www.kitco.com/rss/',
    'Rigzone|https://www.rigzone.com/news/rss/rigzone_latest.aspx',
    'Investing Commodities|https://www.investing.com/rss/news_11.rss',
    'EIA Energy|https://www.eia.gov/rss/todayinenergy.xml',
    'Hellenic Shipping|https://www.hellenicshippingnews.com/feed/'
  ],
  tech: [
    'TechCrunch|https://techcrunch.com/feed/',
    'The Verge|https://www.theverge.com/rss/index.xml',
    'Ars Technica|https://feeds.arstechnica.com/arstechnica/index',
    'Wired|https://www.wired.com/feed/rss',
    'Engadget|https://www.engadget.com/rss.xml',
    'VentureBeat|https://venturebeat.com/feed/',
    'ZDNet|https://www.zdnet.com/news/rss.xml',
    'CNET|https://www.cnet.com/rss/news/',
    'The Register|https://www.theregister.com/headlines.atom',
    'MIT Technology Review|https://www.technologyreview.com/feed/',
    'Hacker News|https://hnrss.org/frontpage',
    'Krebs on Security|https://krebsonsecurity.com/feed/',
    'BleepingComputer|https://www.bleepingcomputer.com/feed/',
    '9to5Mac|https://9to5mac.com/feed/',
    "Tom's Hardware|https://www.tomshardware.com/feeds/all",
    'OpenAI|https://openai.com/news/rss.xml',
    'NVIDIA Blog|https://blogs.nvidia.com/feed/',
    'Apple Newsroom|https://www.apple.com/newsroom/rss-feed.rss',
    'Google Blog|https://blog.google/rss/'
  ]
};
/* Google News searches: each one merges many outlets (Reuters, Bloomberg, FT, AP and more). */
const NEWS_TOPICS = {
  global: ['Federal Reserve interest rates', 'inflation CPI report', 'US jobs report payrolls', 'GDP growth economy', 'stock market today', 'Wall Street stocks', 'Treasury yields bond market', 'oil prices OPEC', 'gold price', 'tariffs trade war', 'sanctions economy', 'IMF World Bank', 'ECB interest rates', 'Bank of England rates', 'Bank of Japan yen', 'China economy', 'recession fears', 'bank failure', 'credit rating downgrade', 'US dollar index', 'Nvidia stock', 'Apple stock', 'site:reuters.com business', 'site:bloomberg.com markets', 'site:ft.com markets', 'site:apnews.com business', 'site:cnbc.com markets', 'site:wsj.com economy'],
  kenya: ['Central Bank of Kenya', 'Nairobi Securities Exchange', 'Kenya shilling dollar', 'Kenya Finance Bill', 'Kenya Revenue Authority', 'Safaricom', 'Kenya inflation economy', 'Kenya Treasury bonds', 'Kenya IMF', 'KCB Equity Bank'],
  africa: ['Africa economy', 'Nigeria naira', 'South Africa rand', 'Ghana cedi', 'Egypt pound', 'Africa debt'],
  crypto: ['Bitcoin price', 'Ethereum price', 'Binance BNB', 'crypto regulation', 'Bitcoin ETF', 'crypto hack exploit', 'stablecoin'],
  forex: ['forex dollar outlook', 'EUR/USD', 'USD/JPY'],
  commodities: ['Brent crude', 'natural gas prices', 'copper price', 'coffee tea prices Kenya', 'wheat grain prices'],
  tech: ['AI chips semiconductors', 'Big Tech earnings', 'cybersecurity breach']
};

/* Impact rules: [points, pattern]. A story at or above NEWS_IMPORTANT is flagged important. */
const NEWS_RULES = [
  [60, /\b(fomc|federal reserve|fed|ecb|bank of england|bank of japan|boj|cbk|central bank of kenya|mpc)\b[^.]{0,80}\b(rates?|decision|cuts?|hikes?|holds?|raises?|lowers?|policy)\b/i],
  [60, /\b(rate (cut|hike|decision)|interest rates? (cut|hike|rise|fall|decision)|emergency (rate|meeting|cut)|flash crash|market crash|(stocks?|shares|markets?) (crash|plunge|tumble)|bank run|(bank|banks|market|currency|lender|exchange|fund|company) (collapse|collapses|collapsed|fails|failure)|bankruptcy|sovereign default|debt default|defaulted|devaluation|devalues|recession|circuit breaker|trading halt|contagion|bailout|credit rating (cut|downgrade)|debt crisis)\b/i],
  [38, /\b(inflation|cpi|ppi|gdp|nonfarm|non-farm|payrolls|jobs report|unemployment rate|opec|tariffs?|trade war|sanctions?|embargo|imf|world bank|stimulus|finance bill|budget statement|treasury yields?|brent|crude|oil price|bitcoin etf|hack(ed|s)?|exploit|rug pull|depeg|shilling|kes|nse|nasdaq|s&p 500|dow jones)\b/i],
  [40, /\b(oil|crude|brent|gold|bitcoin|dollar|shilling)( prices?)?\b[^.]{0,30}\b(jumps?|surges?|soars?|plunges?|tumbles?|spikes?|slumps?|crash(es)?)\b/i],
  [12, /\b(earnings|guidance|merger|acquisition|acquires|ipo|record high|record low|rall(y|ies)|surges?|soars?|plunges?|tumbles?|slumps?|jumps?)\b/i],
  [15, /\b(breaking|just in|urgent|alert)\b/i],
  [10, /\b(bitcoin|btc|ethereum|ether|bnb|binance|nvidia|apple|aapl|nvda)\b/i]
];
function scoreNews_(title, desc) {
  const text = title + ' ' + String(desc || '').slice(0, 200);
  let sc = 0;
  NEWS_RULES.forEach(function (r) { if (r[1].test(text)) sc += r[0]; });
  return Math.min(100, sc);
}

function newsFeedList_() {
  const out = [], order = ['kenya', 'global', 'crypto', 'africa', 'forex', 'commodities', 'tech'];
  order.forEach(function (g) {
    NEWS_FEEDS[g].forEach(function (s) { const i = s.indexOf('|'); out.push({ g: g, name: s.slice(0, i), url: s.slice(i + 1), gn: false }); });
  });
  order.forEach(function (g) {
    const region = g === 'kenya' ? '&hl=en-KE&gl=KE&ceid=KE:en' : '&hl=en-US&gl=US&ceid=US:en';
    NEWS_TOPICS[g].forEach(function (q) { out.push({ g: g, name: 'Google News', url: 'https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:2d') + region, gn: true }); });
  });
  return out;
}

function htmlText_(s) {
  return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); }).replace(/\s+/g, ' ').trim();
}
function tagText_(blk, names) {
  for (let i = 0; i < names.length; i++) {
    const m = new RegExp('<' + names[i] + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + names[i] + '>', 'i').exec(blk);
    if (m) return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
  }
  return '';
}
function parseFeed_(xml, f) {
  const now = Date.now(), out = [], re = /<(item|entry)[\s>][\s\S]*?<\/\1>/gi;
  let m;
  while ((m = re.exec(xml)) && out.length < NEWS_PER_FEED) {
    const blk = m[0];
    let title = htmlText_(tagText_(blk, ['title']));
    if (!title) continue;
    let link = '', lm;
    const lre = /<link\b[^>]*>/gi;
    while ((lm = lre.exec(blk))) {
      const h = /href=["']([^"']+)["']/i.exec(lm[0]);
      if (h && !/rel=["'](self|replies|enclosure)["']/i.test(lm[0])) { link = h[1]; break; }
    }
    if (!link) link = htmlText_(tagText_(blk, ['link'])) || htmlText_(tagText_(blk, ['guid']));
    link = link.replace(/&amp;/g, '&');
    if (!/^https?:\/\//.test(link)) continue;
    let p = Date.parse(htmlText_(tagText_(blk, ['pubDate', 'published', 'updated', 'dc:date', 'date'])));
    if (isNaN(p) || p > now + 3600000) p = now;
    const desc = htmlText_(tagText_(blk, ['description', 'summary', 'content:encoded', 'content'])).slice(0, 220);
    let source = f.name;
    if (f.gn) {                                   // Google News: real outlet is in <source> or after the last " - "
      const so = htmlText_(tagText_(blk, ['source']));
      if (so) source = so;
      const cut = title.lastIndexOf(' - ');
      if (cut > 20) { if (!so) source = title.slice(cut + 3); title = title.slice(0, cut); }
    }
    out.push({ g: f.g, s: String(source).slice(0, 40), t: title.slice(0, 220), l: link.slice(0, 600), p: p, d: desc });
  }
  return out;
}

function newsId_(l) { return sha_(l).slice(0, 16); }

function refreshNewsCore_() {
  const cache = CacheService.getScriptCache();
  const feeds = newsFeedList_(), now = Date.now(), cutoff = now - NEWS_MAX_AGE_DAYS * 864e5, got = [];
  let live = 0;
  const t0 = Date.now();
  for (let i = 0; i < feeds.length; i += 40) {
    if (Date.now() - t0 > 230000) break;           // stay inside Apps Script's 6 minute limit; slow hosts are skipped
    const batch = feeds.slice(i, i + 40);
    let res;
    try { res = UrlFetchApp.fetchAll(batch.map(function (f) { return { url: f.url, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ASAXNews/1.0)' } }; })); }
    catch (e) { continue; }
    res.forEach(function (r, j) {
      try {
        if (r.getResponseCode() !== 200) return;
        const items = parseFeed_(r.getContentText(), batch[j]);
        if (items.length) live++;
        items.slice(0, NEWS_PER_FEED).forEach(function (it) { if (it.p >= cutoff) got.push(it); });
      } catch (e) { /* bad or moved feed: skip */ }
    });
  }
  if (!got.length) return 0;

  const seen = {}, best = [];
  got.forEach(function (it) { it.sc = scoreNews_(it.t, it.d); });
  got.sort(function (a, b) { return b.p - a.p; });
  got.forEach(function (it) {
    const k = it.t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 70);
    if (seen[k]) return; seen[k] = 1; best.push(it);
  });
  const per = {}, rows = [];
  best.forEach(function (it) {
    per[it.g] = (per[it.g] || 0) + 1;
    if (per[it.g] > (NEWS_CAP[it.g] || 60)) return;
    rows.push({ Id: newsId_(it.l), Group: it.g, Source: it.s, Title: it.t, Link: it.l, Published: it.p, Score: it.sc, Summary: it.d, FetchedAt: now });
  });

  withLock_(function () {
    const s = sh_('News'), old = {};
    table_('News').forEach(function (r) { old[r.Id] = 1; });
    const first = Object.keys(old).length === 0, last = s.getLastRow();
    if (last > 1) s.getRange(2, 1, last - 1, SCHEMA.News.length).clearContent();
    addRows_('News', rows);
    cacheDropBig_('news');
    cache.remove('newsView');
    const hot = rows.filter(function (r) { return r.Score >= NEWS_IMPORTANT && !old[r.Id] && r.Published > now - 12 * 3600000; })
      .sort(function (a, b) { return b.Score - a.Score; }).slice(0, 3);
    if (!first && hot.length) {
      const users = table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) { return norm_(u.StaffCode); });
      const notes = [];
      hot.forEach(function (h) {
        users.forEach(function (c) {
          notes.push({ Id: 'nw' + h.Id.slice(0, 10) + c.slice(0, 4), StaffCode: c, Title: ('\u26A0 Important: ' + h.Title).slice(0, 110), Body: (h.Source + (h.Summary ? ' \u00b7 ' + h.Summary : '')).slice(0, 160), Type: 'warn', Read: 'false', Timestamp: now });
        });
      });
      addRows_('Notifications', notes);
      bumpVer_();
    }
  });
  return live;
}

/* chunked cache: one cache entry holds only 100 KB */
function cachePutBig_(key, str, ttl) {
  const c = CacheService.getScriptCache(), size = 30000, parts = Math.ceil(str.length / size), all = {};
  for (let i = 0; i < parts; i++) all[key + ':' + i] = str.slice(i * size, (i + 1) * size);
  all[key + ':n'] = String(parts);
  c.putAll(all, ttl);
}
function cacheGetBig_(key) {
  const c = CacheService.getScriptCache(), n = Number(c.get(key + ':n') || 0);
  if (!n) return null;
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  const got = c.getAll(keys), out = [];
  for (let i = 0; i < n; i++) { if (got[keys[i]] == null) return null; out.push(got[keys[i]]); }
  return out.join('');
}
function cacheDropBig_(key) {
  const c = CacheService.getScriptCache(), n = Number(c.get(key + ':n') || 0), keys = [key + ':n'];
  for (let i = 0; i < n; i++) keys.push(key + ':' + i);
  c.removeAll(keys);
}

function newsView_() {
  const hit = cacheGetBig_('news');
  if (hit) return JSON.parse(hit);
  const rows = table_('News'), pub = {};
  rows.forEach(function (r) { pub[r.Source] = 1; });
  const out = {
    items: rows.map(function (r) { return { id: r.Id, g: r.Group, s: r.Source, t: r.Title, l: r.Link, p: r.Published, sc: r.Score, d: r.Summary }; }).sort(function (a, b) { return b.p - a.p; }),
    at: rows.reduce(function (m, r) { return Math.max(m, r.FetchedAt); }, 0), sources: Object.keys(pub).length, feeds: newsFeedList_().length
  };
  if (out.items.length) cachePutBig_('news', JSON.stringify(out), 900);
  return out;
}
/** Runs the refresh in the background through a one-off trigger, so no request has to wait for it. */
function scheduleNews_() {
  const c = CacheService.getScriptCache();
  if (c.get('newsQueued')) return false;
  c.put('newsQueued', '1', 240);
  ScriptApp.newTrigger('refreshNewsOnce').timeBased().after(2000).create();
  return true;
}
function refreshNewsOnce() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshNewsOnce') ScriptApp.deleteTrigger(t); });
  try { refreshNewsCore_(); } finally { CacheService.getScriptCache().remove('newsQueued'); }
}
/** Client action: the stored stories at once. Empty or stale data starts a background refresh by itself. */
function news_(p) {
  const v = newsView_();
  if (!v.items.length || Date.now() - v.at > NEWS_REFRESH_MIN * 2 * 60000) scheduleNews_();
  if (!v.items.length) return { items: [], at: 0, pending: true, sources: 0, feeds: v.feeds };
  return p.at && Number(p.at) === v.at ? { same: true, at: v.at } : v;
}
/** Client action: the Refresh button. Returns immediately; the client polls `news` for the result. */
function newsRefresh_() {
  const c = CacheService.getScriptCache(), last = Number(c.get('newsLast') || 0), v = newsView_();
  if (Date.now() - last < 120000) return Object.assign({ throttled: true }, v);
  c.put('newsLast', String(Date.now()), 600);
  scheduleNews_();
  return Object.assign({ queued: true }, v);
}
/** Timer entry point (installed by setup). */
function refreshNews() { refreshNewsCore_(); }

/* ============================== LIVE PRICES =============================== */
/*  A timer fetches market prices on the server and stores them as one shared snapshot, so every
 *  device gets the same numbers even when its own browser is blocked from the price sites.
 */
const PRICE_REFRESH_MIN = 5;          // allowed by Apps Script: 1, 5, 10, 15, 30
const CRYPTO_IDS = { BTC: 'bitcoin', ETH: 'ethereum', BNB: 'binancecoin', SOL: 'solana', XRP: 'ripple' };

function refreshPrices() {
  (function () {
    const pf = kvRead_('asax_portfolio_v3'), held = {};
    try { (JSON.parse(pf ? pf.v : '[]') || []).forEach(function (h) { held[h.symbol] = h.category; }); } catch (e) {}
    const reqs = [], tags = [], opt = { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } };
    const coins = Object.keys(held).filter(function (x) { return CRYPTO_IDS[x]; });
    if (coins.length) {
      reqs.push(Object.assign({ url: 'https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&include_24hr_change=true&ids=' + coins.map(function (x) { return CRYPTO_IDS[x]; }).join(',') }, opt));
      tags.push({ t: 'crypto', coins: coins });
    }
    Object.keys(held).filter(function (x) { return !CRYPTO_IDS[x] && held[x] !== 'nse'; }).forEach(function (x) {
      reqs.push(Object.assign({ url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(x) + '?interval=1d&range=1d' }, opt));
      tags.push({ t: 'stock', s: x });
    });
    reqs.push(Object.assign({ url: 'https://open.er-api.com/v6/latest/USD' }, opt));
    tags.push({ t: 'fx' });

    let snap = { at: 0, p: {} };
    try { const old = kvRead_('asax_pf_prices_v1'); if (old) snap = JSON.parse(old.v) || snap; } catch (e) {}
    const res = UrlFetchApp.fetchAll(reqs);
    let got = 0;
    res.forEach(function (r, i) {
      try {
        const j = JSON.parse(r.getContentText()), g = tags[i];
        if (g.t === 'crypto') g.coins.forEach(function (c) { const d = j[CRYPTO_IDS[c]]; if (d && d.usd) { snap.p[c] = [d.usd, d.usd_24h_change || 0]; got++; } });
        else if (g.t === 'stock') {
          const m = j.chart.result[0].meta, prev = m.chartPreviousClose || m.previousClose || m.regularMarketPrice;
          snap.p[g.s] = [m.regularMarketPrice, prev ? (m.regularMarketPrice / prev - 1) * 100 : 0]; got++;
        } else if (j.rates && j.rates.KES) { snap.p['USD/KES'] = [j.rates.KES, 0]; got++; }
      } catch (e) { /* keep the previous value for this symbol */ }
    });
    if (!got) return;
    snap.at = Date.now();
    withLock_(function () { kvWrite_('asax_pf_prices_v1', JSON.stringify(snap), 'system'); });
  })();
}

/* ============================== PORTFOLIO SYNC ============================ */

/** Client action: { keys:[...], ver } -> the stored value + time of each key. Cheap when nothing changed. */
function kvGet_(p, s) {
  const ver = CacheService.getScriptCache().get('pfv') || '';
  if (p.ver && ver && p.ver === ver) return { same: true, ver: ver };
  const want = {};
  (Array.isArray(p.keys) ? p.keys : []).slice(0, 10).forEach(function (k) { if (kvKeyOk_(String(k))) want[String(k)] = 1; });
  const groups = {};
  table_('Data').forEach(function (r) {
    if (!want[r.Key] || (r.Scope !== 'GLOBAL' && r.Scope !== s.code)) return;
    (groups[r.Scope + '|' + r.Key] = groups[r.Scope + '|' + r.Key] || []).push(r);
  });
  const items = {};
  Object.keys(groups).forEach(function (id) {
    const ps = groups[id].sort(function (a, b) { return a.Part - b.Part; });
    items[ps[0].Key] = { v: ps.map(function (x) { return x.Value; }).join(''), at: ps.reduce(function (m, x) { return Math.max(m, x.UpdatedAt); }, 0) };
  });
  return { same: false, ver: ver, items: items };
}

/* ============================== PASSKEYS (WebAuthn) ======================= */
/*  The browser keeps the private key behind fingerprint / Face ID / Windows Hello.
 *  We store only the PUBLIC key and verify every sign-in signature here (ES256 + RS256).
 */

function b64uBytes_(s) { s = String(s || '').replace(/=+$/, ''); while (s.length % 4) s += '='; return Utilities.base64DecodeWebSafe(s).map(function (b) { return b & 0xff; }); }
function b64uStr_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function hex_(u) { return u.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join(''); }
function big_(u) { return BigInt('0x' + (hex_(u) || '0')); }
function shaBytes_(bytes) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function (b) { return b & 0xff; }); }
function shaHex_(str) { return hex_(shaBytes_(Utilities.newBlob(str).getBytes())); }

function bmod_(a, m) { const r = a % m; return r >= BigInt(0) ? r : r + m; }
function binv_(a, m) {
  let r0 = bmod_(a, m), r1 = m, s0 = BigInt(1), s1 = BigInt(0);
  while (r1 !== BigInt(0)) { const q = r0 / r1; const t = r0 - q * r1; r0 = r1; r1 = t; const u = s0 - q * s1; s0 = s1; s1 = u; }
  return bmod_(s0, m);
}
function bpow_(b, e, m) {
  let r = BigInt(1); b = bmod_(b, m);
  while (e > BigInt(0)) { if (e & BigInt(1)) r = (r * b) % m; b = (b * b) % m; e >>= BigInt(1); }
  return r;
}
const P256_ = (function () {
  const p = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  return {
    p: p, a: p - BigInt(3),
    n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    g: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')]
  };
})();
function ecAdd_(A, B) {
  if (!A) return B; if (!B) return A;
  const p = P256_.p; let l;
  if (A[0] === B[0]) {
    if (bmod_(A[1] + B[1], p) === BigInt(0)) return null;
    l = bmod_((BigInt(3) * A[0] * A[0] + P256_.a) * binv_(BigInt(2) * A[1], p), p);
  } else l = bmod_((B[1] - A[1]) * binv_(B[0] - A[0], p), p);
  const x = bmod_(l * l - A[0] - B[0], p);
  return [x, bmod_(l * (A[0] - x) - A[1], p)];
}
function ecMul_(k, P) {
  let R = null, A = P;
  while (k > BigInt(0)) { if (k & BigInt(1)) R = ecAdd_(R, A); A = ecAdd_(A, A); k >>= BigInt(1); }
  return R;
}
function derNode_(u, o) {
  let len = u[o + 1], head = 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + u[o + 2 + i]; head = 2 + n; }
  return { tag: u[o], start: o + head, end: o + head + len };
}
function rsaKey_(spki) {
  const seq = derNode_(spki, 0), alg = derNode_(spki, seq.start), bits = derNode_(spki, alg.end);
  const inner = derNode_(spki, bits.start + 1), n = derNode_(spki, inner.start), e = derNode_(spki, n.end);
  return { n: big_(spki.slice(n.start, n.end)), e: big_(spki.slice(e.start, e.end)) };
}
function ecKey_(spki) {
  const k = spki.slice(spki.length - 65);
  if (k[0] !== 4) throw new Error('bad key');
  return [big_(k.slice(1, 33)), big_(k.slice(33, 65))];
}
/** true when `sig` is a valid signature of `data` under the stored public key. */
function verifySig_(alg, spkiB64u, data, sig) {
  const spki = b64uBytes_(spkiB64u), digest = shaBytes_(data);
  if (alg === -7) {
    const q = ecKey_(spki), n = P256_.n;
    const rn = derNode_(sig, 0), r1 = derNode_(sig, rn.start), r2 = derNode_(sig, r1.end);
    const r = big_(sig.slice(r1.start, r1.end)), sv = big_(sig.slice(r2.start, r2.end));
    if (r <= BigInt(0) || r >= n || sv <= BigInt(0) || sv >= n) return false;
    const w = binv_(sv, n), u1 = bmod_(big_(digest) * w, n), u2 = bmod_(r * w, n);
    const X = ecAdd_(ecMul_(u1, P256_.g), ecMul_(u2, q));
    return !!X && bmod_(X[0], n) === r;
  }
  if (alg === -257) {
    const k = rsaKey_(spki), size = Math.ceil(k.n.toString(16).length / 2);
    const em = bpow_(big_(sig), k.e, k.n).toString(16);
    const pre = '3031300d060960864801650304020105000420';
    let ff = ''; for (let i = 0; i < size - 3 - (pre.length + 64) / 2; i++) ff += 'ff';
    const want = '0001' + ff + '00' + pre + hex_(digest);
    return em.replace(/^0+/, '') === want.replace(/^0+/, '');
  }
  return false;
}

function passkeyChallenge_() {
  const ch = b64uStr_(shaBytes_(Utilities.newBlob(Utilities.getUuid() + Utilities.getUuid() + Date.now()).getBytes()));
  CacheService.getScriptCache().put('pkc:' + ch, '1', 180);
  return { challenge: ch };
}
function takeChallenge_(ch) {
  const c = CacheService.getScriptCache(), k = 'pkc:' + String(ch || '');
  if (!ch || !c.get(k)) throw fail_('PASSKEY', 'Passkey request expired. Try again.');
  c.remove(k);
}
function clientData_(b64, type) {
  let cd;
  try { cd = JSON.parse(Utilities.newBlob(b64uBytes_(b64)).getDataAsString()); } catch (e) { throw fail_('PASSKEY', 'Unreadable passkey data.'); }
  if (cd.type !== type) throw fail_('PASSKEY', 'Wrong passkey request type.');
  takeChallenge_(cd.challenge);
  const m = /^https:\/\/([^\/:]+)(:\d+)?$/.exec(String(cd.origin || '')) || /^http:\/\/(localhost)(:\d+)?$/.exec(String(cd.origin || ''));
  if (!m) throw fail_('PASSKEY', 'Passkeys need a secure (https) address.');
  return { rpHash: shaHex_(m[1]) };
}

function passkeyRegister_(p, s) {
  const credId = str_(p.credId, 400), alg = Number(p.alg);
  if (!credId || (alg !== -7 && alg !== -257)) throw fail_('PASSKEY', 'This device made an unsupported passkey type.');
  const cd = clientData_(p.clientDataJSON, 'webauthn.create');
  try { if (alg === -7) ecKey_(b64uBytes_(p.spki)); else rsaKey_(b64uBytes_(p.spki)); } catch (e) { throw fail_('PASSKEY', 'Could not read the passkey public key.'); }
  const all = table_('Passkeys');
  if (all.some(function (r) { return r.CredId === credId; })) throw fail_('PASSKEY', 'This passkey is already registered.');
  if (all.filter(function (r) { return r.StaffCode === s.code; }).length >= 5) throw fail_('PASSKEY', 'You can keep up to 5 passkeys. Remove one first.');
  addRow_('Passkeys', { CredId: credId, StaffCode: s.code, Role: s.role, PubKey: str_(p.spki, 2000), Alg: alg, RpHash: cd.rpHash, SignCount: 0, Label: str_(p.label || 'This device', 60), CreatedAt: Date.now(), LastUsed: 0 });
  audit_(s.code, 'passkey_add', s.role);
  return { saved: true };
}

function passkeyList_(p, s) {
  return { keys: table_('Passkeys').filter(function (r) { return r.StaffCode === s.code; }).map(function (r) { return { id: r.CredId, label: r.Label, at: r.CreatedAt, last: r.LastUsed }; }) };
}
function passkeyRemove_(p, s) {
  const rows = table_('Passkeys').filter(function (r) { return r.StaffCode === s.code && r.CredId === String(p.credId || ''); }).map(function (r) { return r._row; });
  deleteRows_('Passkeys', rows);
  audit_(s.code, 'passkey_remove', String(rows.length));
  return { removed: rows.length };
}

function passkeyLogin_(p) {
  const upd = updView_();
  if (upd.locked) throw fail_('UPDATE', 'System update in progress (' + upd.title + '). Please try again when it finishes.');
  const credId = String(p.credId || '');
  let rec = table_('Passkeys').filter(function (r) { return r.CredId === credId; })[0];
  if (!rec) throw fail_('PASSKEY', 'This passkey is not registered. Sign in with your PIN and add it again.');
  const cd = clientData_(p.clientDataJSON, 'webauthn.get');
  const auth = b64uBytes_(p.authData), sig = b64uBytes_(p.signature);
  if (auth.length < 37 || hex_(auth.slice(0, 32)) !== rec.RpHash || cd.rpHash !== rec.RpHash) throw fail_('PASSKEY', 'This passkey belongs to a different site.');
  if (!(auth[32] & 1) || !(auth[32] & 4)) throw fail_('PASSKEY', 'Approval was not verified on the device.');
  const signed = auth.concat(shaBytes_(b64uBytes_(p.clientDataJSON)));
  let ok = false;
  try { ok = verifySig_(rec.Alg, rec.PubKey, signed, sig); } catch (e) { ok = false; }
  if (!ok) { withLock_(function () { audit_(rec.StaffCode, 'passkey_fail', ''); }); throw fail_('PASSKEY', 'Passkey signature was not valid.'); }
  const count = ((auth[33] * 256 + auth[34]) * 256 + auth[35]) * 256 + auth[36];
  if (count > 0 && count <= rec.SignCount) throw fail_('PASSKEY', 'This passkey looks cloned and was refused.');
  let u = findUser_(norm_(rec.StaffCode));
  if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Account disabled.');
  const canon = rolesOf_(u).filter(function (r) { return r.toLowerCase() === String(rec.Role).toLowerCase(); })[0];
  if (!canon) throw fail_('LOGIN', 'This role is no longer authorised for this account.');
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = Date.now(), exp = now + CONFIG.SESSION_HOURS * 3600000, code = norm_(u.StaffCode);
  withLock_(function () {   // only the writes are serialised
    rec = table_('Passkeys').filter(function (r) { return r.CredId === credId; })[0];
    if (!rec) throw fail_('PASSKEY', 'This passkey is not registered. Sign in with your PIN and add it again.');
    if (count > 0 && count <= rec.SignCount) throw fail_('PASSKEY', 'This passkey looks cloned and was refused.');
    rec.SignCount = count; rec.LastUsed = now; putRow_('Passkeys', rec._row, rec);
    addRow_('Sessions', { Token: token, StaffCode: code, Role: canon, Via: 'passkey', CreatedAt: now, ExpiresAt: exp });
    memoDrop_('Users'); u = findUser_(code) || u;
    u.LastLogin = now; putRow_('Users', u._row, u);
    audit_(code, 'login', canon + ' (passkey)');
  });
  cacheSession_(token, { code: code, role: canon, exp: exp });
  return { token: token, expires: exp, user: userView_(u, canon), sec: secLogin_(code, p, canon) };
}

/* ============================== PULL / POLL =============================== */

function directory_() {
  return table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) { return { code: norm_(u.StaffCode), name: u.Name, roles: rolesOf_(u) }; });
}
function pull_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  let kv = kvLoadAll_(s.code);
  if (!kv.asax_portfolio_v3 && seedPortfolio_(false)) kv = kvLoadAll_(s.code);   // first login after an update: create it
  return {
    user: userView_(u, s.role), directory: directory_(), kian: kianView_(s.code),
    notifs: notifsFor_(s.code, 150), rems: remsFor_(s.code), chat: chatFor_(s.code, 300),
    kv: kv, ver: getVer_(), serverTime: Date.now()
  };
}
function poll_(p, s) {
  const ver = getVer_();
  if (p.ver && p.ver === ver) return { same: true, ver: ver, upd: updView_(), toasts: toastsView_(), app: appInfo_() };
  return {
    same: false, ver: ver, upd: updView_(), toasts: toastsView_(), app: appInfo_(), kian: kianView_(s.code), rems: remsFor_(s.code), eng: engPoll_(), mail: mailSummary_(s.code),
    notifs: notifsFor_(s.code, 50, Number(p.notifSince) || 0), chat: chatFor_(s.code, 100, Number(p.chatSince) || 0)
  };
}

/* ============================================================================
 *  ASAX ENGINE (server side)  +  ASAX MAIL            added in v1.9.0
 * ============================================================================
 *  THE ENGINE IS CONTROLLED FROM HERE
 *    EnginePolicy   one row per setting.  Scope = GLOBAL | role:<role> | user:<staffcode>
 *                   Locked = true  -> the user cannot change it (it is forced on their device)
 *                   Locked = false -> it is only a DEFAULT; the user may still change it
 *                   Order of strength:  user  >  role  >  GLOBAL   (a lock always wins over a user choice)
 *    EnginePrefs    each person's own engine settings (synced from their device)
 *    EngineCommands remote commands to one device / one person / a role / everyone
 *    EngineClients  every device that is signed in, with live health (fleet view)
 *    EngineLog      errors and diagnostics uploaded by devices
 *  You can edit these sheets by hand, or use the Engine > Admin screen in the app.
 *
 *  MAIL  (internal only, domain = CONFIG.MAIL_DOMAIN)
 *    Mailboxes  address -> person.  A person can have several addresses; one is Primary.
 *    MailLists  group addresses such as all@ , finance@ , admin@ (members: all | role:X | staffcode)
 *    Mail / MailBody / MailBox   headers, bodies, and one row per person per message (folder, read, star)
 *    Delivery is instant. Unknown / suspended / full / not-allowed recipients produce a bounce message.
 * ============================================================================ */

const ENG = {
  CLIENT_ONLINE_MS: 4 * 60000,
  CMDS: ['toast', 'message', 'reload', 'clearCache', 'restartEngine', 'runSource', 'preset', 'logout', 'diag', 'hud', 'open', 'ping'],
  SAFE_FIRST: ['toast', 'message'],                 // the only commands a freshly opened device may receive from the past
  TTL_DEFAULT_MIN: 60,
  TTL_BY_CMD: { logout: 2, reload: 2, restartEngine: 5, clearCache: 10, preset: 30 }
};
const SRC_IDS = ['crypto-rest', 'forex', 'stocks', 'indices', 'news'];

/** Every setting the engine understands. u:1 = a person may set it for themselves, u:0 = only admins (policy). */
const EKEYS = (function () {
  const k = {};
  function b(key, u) { k[key] = { t: 'b', u: u ? 1 : 0 }; }
  function n(key, min, max, u) { k[key] = { t: 'n', min: min, max: max, u: u ? 1 : 0 }; }
  function e(key, list, u) { k[key] = { t: 'e', e: list, u: u ? 1 : 0 }; }
  b('engine', 1); e('preset', ['smooth', 'balanced', 'battery', 'max', 'custom'], 1); n('fps', 10, 60, 1);
  ['flash', 'spark', 'visibleOnly', 'stale', 'hud', 'ws', 'restFallbackOnly', 'pauseHidden', 'pauseOffline', 'backoff', 'dedupe', 'netmon', 'netlog', 'cache', 'cacheRestore', 'governor', 'adaptive', 'orb'].forEach(function (x) { b(x, 1); });
  n('extrasSec', 1, 30, 1); n('staleMin', 1, 240, 1); n('cacheSec', 5, 3600, 1); n('cacheMaxHrs', 1, 720, 1);
  e('dock', ['topbar', 'float'], 1);
  n('reqBudget', 20, 600, 0); n('beatSec', 20, 600, 0); b('uploadErrors', 0);
  SRC_IDS.forEach(function (id) { b('src.' + id + '.on', 1); n('src.' + id + '.sec', 5, 3600, 1); });
  b('mail.enabled', 0); b('mail.send', 0); b('mail.sound', 1); b('mail.toast', 1);
  n('mail.perHour', 1, 1000, 0); n('mail.maxRecipients', 1, 200, 0); n('mail.maxKB', 1, 40, 0); n('mail.quota', 50, 20000, 0); n('mail.retentionDays', 0, 3650, 0);
  b('mail.autoProvision', 0); e('mail.listSend', ['all', 'members', 'admins'], 0);
  b('ui.profileCard', 0); b('ui.mailButton', 0);
  b('bot.enabled', 1); b('bot.float', 1); b('bot.bubble', 1); b('bot.power', 0);   // ASAX BOT: on/off, floating button, speech bubbles; power = may run engine/admin commands
  b('sec.enforce', 0); e('sec.newDevice', ['ask', 'lock'], 0); n('sec.askSecs', 30, 900, 0); n('sec.coolHours', 0, 168, 0); n('sec.lockdownAt', 20, 200, 0);   // ASAX SENTINEL policy
  return k;
})();
/** Values the SERVER itself needs when nobody has set anything. */
const ENG_DEFAULTS = { 'mail.enabled': true, 'mail.send': true, 'mail.perHour': 60, 'mail.maxRecipients': 25, 'mail.maxKB': 30, 'mail.quota': 2000, 'mail.retentionDays': 0, 'mail.autoProvision': true, 'mail.listSend': 'all', 'sec.enforce': true, 'sec.newDevice': 'ask', 'sec.askSecs': 180, 'sec.coolHours': 24, 'sec.lockdownAt': 55 };

function ekeyVal_(key, v) {
  const m = EKEYS[key];
  if (!m) throw fail_('BAD', 'Unknown engine setting: ' + key);
  if (m.t === 'b') {
    if (v === true || v === 'true' || v === 1 || v === '1') return true;
    if (v === false || v === 'false' || v === 0 || v === '0') return false;
    throw fail_('BAD', key + ' must be on or off.');
  }
  if (m.t === 'n') {
    const x = Number(v);
    if (!isFinite(x)) throw fail_('BAD', key + ' must be a number.');
    return Math.max(m.min, Math.min(m.max, Math.round(x)));
  }
  const x = String(v);
  if (m.e.indexOf(x) < 0) throw fail_('BAD', key + ' must be one of: ' + m.e.join(', ') + '.');
  return x;
}
function needAdmin_(s) { if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.'); }
function cleanCid_(c) { return String(c || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24); }

/* ---- policy version: a client compares this number to know if anything changed ---- */
function getPV_() {
  const c = CacheService.getScriptCache();
  let v = c.get('epv');
  if (!v) { v = PropertiesService.getScriptProperties().getProperty('EPV') || String(Date.now()); c.put('epv', v, 21600); }
  return v;
}
function bumpPV_() {
  const v = String(Date.now()) + Math.random().toString(36).slice(2, 5);
  CacheService.getScriptCache().put('epv', v, 21600);
  try { PropertiesService.getScriptProperties().setProperty('EPV', v); } catch (e) { }
  bumpVer_();
  return v;
}

/* ---- layers: policy defaults, locks, and the person's own prefs ---- */
function polScope_(sc) {
  sc = String(sc || '').trim();
  if (sc.toUpperCase() === 'GLOBAL') return 'GLOBAL';
  const m = /^(role|user):(.+)$/i.exec(sc);
  if (!m) throw fail_('BAD', 'Scope must be GLOBAL, role:<role> or user:<staffcode>.');
  const kind = m[1].toLowerCase(), val = norm_(m[2]);
  if (!val) throw fail_('BAD', 'Scope is missing a name.');
  if (kind === 'user' && !findUser_(val)) throw fail_('BAD', 'No such user: ' + val);
  return kind + ':' + val;
}
function engPrefsRow_(code) {
  const rows = table_('EnginePrefs');
  for (let i = 0; i < rows.length; i++) if (norm_(rows[i].StaffCode) === code) return rows[i];
  return null;
}
function engLayers_(code, role) {
  const rows = table_('EnginePolicy'), pol = {}, locked = {};
  ['GLOBAL', 'role:' + norm_(role), 'user:' + norm_(code)].forEach(function (sc) {
    rows.forEach(function (r) {
      if (norm_(r.Scope) !== norm_(sc) || !EKEYS[r.Key]) return;
      const v = jparse_(r.Value, undefined);
      if (v === undefined) return;
      if (String(r.Locked) === 'true') locked[r.Key] = v; else pol[r.Key] = v;
    });
  });
  const pr = engPrefsRow_(norm_(code)), raw = pr ? jparse_(pr.Cfg, {}) : {}, prefs = {};
  Object.keys(raw || {}).forEach(function (k) { if (EKEYS[k] && EKEYS[k].u) prefs[k] = raw[k]; });
  return { pol: pol, locked: locked, prefs: prefs };
}
function engGet_(code, role, key) {
  const e = engLayers_(code, role);
  if (key in e.locked) return e.locked[key];
  if (EKEYS[key] && EKEYS[key].u && key in e.prefs) return e.prefs[key];
  if (key in e.pol) return e.pol[key];
  return ENG_DEFAULTS[key];
}

/* ---- commands ---- */
function engCmdsFor_(s, cursor, cid) {
  const now = Date.now(), role = norm_(s.role);
  return tail_('EngineCommands', 60).filter(function (r) {
    if (!r.Id || r.CreatedAt <= cursor) return false;
    if (r.ExpiresAt && r.ExpiresAt < now) return false;
    const t = r.Target;
    if (!(t === 'all' || t === 'user:' + s.code || t === 'role:' + role || (cid && t === 'client:' + cid))) return false;
    if (!cursor && ENG.SAFE_FIRST.indexOf(r.Cmd) < 0) return false;            // never replay old logouts / reloads
    const acks = jparse_(r.Acks, {});
    if (cid && acks[cid]) return false;
    return true;
  }).slice(-10).map(function (r) { return { id: r.Id, cmd: r.Cmd, args: jparse_(r.Args, {}), ts: r.CreatedAt, by: r.CreatedBy }; });
}

/** Client: { pv, cursor, cid, force } -> policy layers + pending commands. Cheap when nothing changed. */
function engineSync_(p, s) {
  const pv = getPV_(), cid = cleanCid_(p.cid), cursor = Number(p.cursor) || 0;
  const cmds = engCmdsFor_(s, cursor, cid);
  if (p.pv && p.pv === pv && !cmds.length && !p.force) return { same: true, pv: pv, ts: Date.now() };
  const e = engLayers_(s.code, s.role);
  return { same: false, pv: pv, pol: e.pol, locked: e.locked, prefs: e.prefs, admin: isAdmin_(s), cmds: cmds, ts: Date.now(), mail: mailSummary_(s.code) };
}

/** Client: { prefs:{flat.key: value} } replaces this person's own engine settings. */
function engineSavePrefs_(p, s) {
  const inc = p.prefs && typeof p.prefs === 'object' ? p.prefs : {}, e = engLayers_(s.code, s.role), out = {};
  Object.keys(inc).slice(0, 80).forEach(function (k) {
    const m = EKEYS[k];
    if (!m || !m.u || (k in e.locked)) return;
    try { out[k] = ekeyVal_(k, inc[k]); } catch (x) { }
  });
  const pr = engPrefsRow_(s.code), row = { StaffCode: s.code, Cfg: JSON.stringify(out), UpdatedAt: Date.now() };
  if (pr) putRow_('EnginePrefs', pr._row, row); else addRow_('EnginePrefs', row);
  return { prefs: out, locked: Object.keys(e.locked) };
}

/** Heartbeat from every signed-in device. Lives in the cache; the sheet row is refreshed every 5 minutes. */
function engineBeat_(p, s) {
  const cid = cleanCid_(p.cid);
  if (!cid) throw fail_('BAD', 'Missing client id.');
  const m = p.m && typeof p.m === 'object' ? p.m : {}, now = Date.now(), cache = CacheService.getScriptCache(), meta = {};
  ['fps', 'health', 'lvl', 'mem', 'memPct', 'dom', 'lt', 'ltMs', 'err', 'ok', 'fail', 'avgMs', 'up', 'idle', 'q', 'w', 'h', 'stall', 'eng'].forEach(function (k) {
    if (m[k] != null && isFinite(Number(m[k]))) meta[k] = Math.round(Number(m[k]) * 10) / 10;
  });
  ['preset', 'page', 'conn', 'ws', 'v', 'dev', 'gov'].forEach(function (k) { if (m[k] != null) meta[k] = str_(m[k], 40); });
  cache.put('ec:' + cid, JSON.stringify({ c: s.code, r: s.role, at: now, m: meta }), 1500);
  if (!cache.get('ecw:' + cid)) {
    try {
      withLock_(function () {
        const rows = table_('EngineClients');
        let row = null;
        for (let i = 0; i < rows.length; i++) if (rows[i].ClientId === cid) { row = rows[i]; break; }
        const o = { ClientId: cid, StaffCode: s.code, Role: s.role, Device: str_(m.dev, 60), Version: str_(m.v, 12), FirstSeen: row ? row.FirstSeen : now, LastSeen: now, Meta: JSON.stringify(meta) };
        if (row) putRow_('EngineClients', row._row, o); else addRow_('EngineClients', o);
      });
      cache.put('ecw:' + cid, '1', 300);
    } catch (e) { /* busy: try again on the next beat */ }
  }
  return { pv: getPV_(), cmds: engCmdsFor_(s, Number(p.cursor) || 0, cid), ts: now };
}

/** Client confirms it ran (or refused) a command. */
function engineAck_(p, s) {
  const id = String(p.id || ''), cid = cleanCid_(p.cid);
  const row = tail_('EngineCommands', 100).filter(function (r) { return r.Id === id; })[0];
  if (!row || !cid) return {};
  const acks = jparse_(row.Acks, {});
  acks[cid] = { c: s.code, ok: p.ok === false ? 0 : 1, n: str_(p.note, 80), at: Date.now() };
  row.Acks = JSON.stringify(acks).slice(0, 45000);
  putRow_('EngineCommands', row._row, row);
  return {};
}

/** Client uploads errors / diagnostics. Capped so one broken device cannot flood the sheet. */
function engineLogPush_(p, s) {
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, 25), cid = cleanCid_(p.cid), cache = CacheService.getScriptCache();
  const key = 'elr:' + s.code + ':' + Math.floor(Date.now() / 3600000), used = Number(cache.get(key)) || 0;
  if (used >= 150) return { accepted: 0 };
  const lv = ['info', 'warn', 'error', 'diag'], rows = items.map(function (it) {
    return { Time: Number(it.t) > 0 ? Number(it.t) : Date.now(), StaffCode: s.code, ClientId: cid, Level: lv.indexOf(it.lv) >= 0 ? it.lv : 'info', Tag: str_(it.tag, 24), Message: str_(it.msg, 400) };
  });
  addRows_('EngineLog', rows);
  cache.put(key, String(used + rows.length), 3700);
  return { accepted: rows.length };
}

/* ---- admin: fleet, policy, commands, logs ---- */
function engFleet_(p, s) {
  needAdmin_(s);
  const rows = table_('EngineClients'), now = Date.now(), cache = CacheService.getScriptCache(), live = {};
  const keys = rows.map(function (r) { return 'ec:' + r.ClientId; });
  for (let i = 0; i < keys.length; i += 90) { const got = cache.getAll(keys.slice(i, i + 90)); Object.keys(got).forEach(function (k) { live[k] = got[k]; }); }
  const names = nameMap_();
  const list = rows.map(function (r) {
    const raw = live['ec:' + r.ClientId], l = raw ? jparse_(raw, null) : null;
    return { cid: r.ClientId, code: r.StaffCode, name: names[norm_(r.StaffCode)] || r.StaffCode, role: r.Role, device: r.Device, ver: r.Version, first: r.FirstSeen,
      last: l ? l.at : r.LastSeen, online: !!l && now - l.at < ENG.CLIENT_ONLINE_MS, m: l ? l.m : jparse_(r.Meta, {}) };
  }).sort(function (a, b) { return b.last - a.last; }).slice(0, 200);
  return { fleet: list, now: now };
}
function engPolicyList_(p, s) {
  needAdmin_(s);
  const roles = {};
  table_('Users').forEach(function (u) { rolesOf_(u).forEach(function (r) { roles[r] = 1; }); });
  return {
    rows: table_('EnginePolicy').filter(function (r) { return r.Key; }).map(function (r) { return { scope: r.Scope, key: r.Key, value: jparse_(r.Value, null), locked: String(r.Locked) === 'true', at: r.UpdatedAt, by: r.UpdatedBy }; }),
    keys: EKEYS, defaults: ENG_DEFAULTS, roles: Object.keys(roles), pv: getPV_()
  };
}
function engPolicySet_(p, s) {
  needAdmin_(s);
  const scope = polScope_(p.scope), key = String(p.key || ''), val = ekeyVal_(key, p.value), locked = p.locked === true || p.locked === 'true';
  const rows = table_('EnginePolicy');
  let row = null;
  for (let i = 0; i < rows.length; i++) if (norm_(rows[i].Scope) === norm_(scope) && rows[i].Key === key) { row = rows[i]; break; }
  const o = { Scope: scope, Key: key, Value: JSON.stringify(val), Locked: locked ? 'true' : 'false', UpdatedAt: Date.now(), UpdatedBy: s.code };
  if (row) putRow_('EnginePolicy', row._row, o); else addRow_('EnginePolicy', o);
  audit_(s.code, 'policy_set', scope + ' ' + key + '=' + JSON.stringify(val) + (locked ? ' LOCK' : ''));
  return { pv: bumpPV_() };
}
function engPolicyDel_(p, s) {
  needAdmin_(s);
  const scope = polScope_(p.scope), key = String(p.key || '');
  const rows = table_('EnginePolicy').filter(function (r) { return norm_(r.Scope) === norm_(scope) && r.Key === key; }).map(function (r) { return r._row; });
  deleteRows_('EnginePolicy', rows);
  audit_(s.code, 'policy_del', scope + ' ' + key);
  return { removed: rows.length, pv: bumpPV_() };
}
function engCmdSend_(p, s) {
  needAdmin_(s);
  const cmd = String(p.cmd || '');
  if (ENG.CMDS.indexOf(cmd) < 0) throw fail_('BAD', 'Unknown command. Allowed: ' + ENG.CMDS.join(', ') + '.');
  const t = String(p.target || '').trim().toLowerCase();
  if (!(t === 'all' || /^(user|role|client):[a-z0-9_.-]{1,40}$/.test(t))) throw fail_('BAD', 'Target must be all, user:<code>, role:<role> or client:<id>.');
  if (t.indexOf('user:') === 0 && !findUser_(t.slice(5))) throw fail_('BAD', 'No such user.');
  let args = p.args && typeof p.args === 'object' ? p.args : {};
  const json = JSON.stringify(args);
  if (json.length > 600) throw fail_('BAD', 'Command arguments are too long.');
  const ttl = Math.max(1, Math.min(1440, Number(p.ttlMin) || ENG.TTL_BY_CMD[cmd] || ENG.TTL_DEFAULT_MIN)), now = Date.now(), id = newId_('X');
  addRow_('EngineCommands', { Id: id, Target: t, Cmd: cmd, Args: json, CreatedBy: s.code, CreatedAt: now, ExpiresAt: now + ttl * 60000, Acks: '{}' });
  audit_(s.code, 'engine_cmd', cmd + ' -> ' + t);
  bumpPV_();
  return { id: id, expires: now + ttl * 60000 };
}
function engCmdList_(p, s) {
  needAdmin_(s);
  const now = Date.now();
  return { cmds: tail_('EngineCommands', 40).filter(function (r) { return r.Id; }).reverse().map(function (r) {
    const acks = jparse_(r.Acks, {}), ids = Object.keys(acks);
    return { id: r.Id, target: r.Target, cmd: r.Cmd, args: jparse_(r.Args, {}), by: r.CreatedBy, at: r.CreatedAt, live: !r.ExpiresAt || r.ExpiresAt > now,
      acks: ids.length, failed: ids.filter(function (k) { return !acks[k].ok; }).length };
  }) };
}
function engLogList_(p, s) {
  needAdmin_(s);
  const lim = Math.max(10, Math.min(300, Number(p.limit) || 120)), lv = String(p.level || ''), who = norm_(p.code);
  return { log: tail_('EngineLog', 600).filter(function (r) { return r.Time && (!lv || r.Level === lv) && (!who || norm_(r.StaffCode) === who); }).slice(-lim).reverse()
    .map(function (r) { return { t: r.Time, code: r.StaffCode, cid: r.ClientId, lv: r.Level, tag: r.Tag, msg: r.Message }; }) };
}
/** Signs a person out everywhere (their next request is refused). */
function engKick_(p, s) {
  needAdmin_(s);
  const code = norm_(p.code);
  if (!findUser_(code)) throw fail_('BAD', 'No such user.');
  if (code === s.code) throw fail_('BAD', 'You cannot sign yourself out here. Use Sign out.');
  const rows = table_('Sessions').filter(function (r) { return norm_(r.StaffCode) === code; }), cache = CacheService.getScriptCache();
  rows.forEach(function (r) { cache.remove('s:' + r.Token); });
  deleteRows_('Sessions', rows.map(function (r) { return r._row; }));
  audit_(s.code, 'engine_kick', code);
  return { kicked: rows.length };
}

/** Piece added to every full poll so devices learn about policy changes within ~15 s. */
function engPoll_() { return { pv: getPV_() }; }

/* ============================== MAIL ======================================= */

const MAIL_FOLDERS = ['inbox', 'sent', 'archive', 'trash'];
const SYSTEM_SENDERS = { admin: 'ASAX Admin', noreply: 'ASAX Notices', 'mailer-daemon': 'Mail Delivery System' };
const MAIL_RESERVED = ['admin', 'noreply', 'no-reply', 'mailer-daemon', 'postmaster', 'root', 'system', 'abuse'];

function mailDomain_() { return String(CONFIG.MAIL_DOMAIN || 'finance.asax.co.ke').toLowerCase(); }
function addrOf_(local) { return local + '@' + mailDomain_(); }
function localOf_(addr) {
  const a = String(addr || '').trim().toLowerCase().replace(/^.*<([^>]+)>\s*$/, '$1'), i = a.lastIndexOf('@');
  if (i < 1 || a.slice(i + 1) !== mailDomain_()) return null;
  const l = a.slice(0, i);
  return /^[a-z0-9][a-z0-9._-]{0,40}$/.test(l) ? l : null;
}
function mailPol_(code, role) {
  const e = engLayers_(code, role), out = {};
  Object.keys(ENG_DEFAULTS).forEach(function (k) {
    out[k] = k in e.locked ? e.locked[k] : (k in e.pol ? e.pol[k] : ENG_DEFAULTS[k]);
  });
  return out;
}
function mbxRows_() { return table_('Mailboxes'); }
function primaryBox_(code, rows) {
  rows = rows || mbxRows_();
  let first = null;
  for (let i = 0; i < rows.length; i++) {
    if (norm_(rows[i].StaffCode) !== code) continue;
    if (String(rows[i].Primary) === 'true') return rows[i];
    if (!first) first = rows[i];
  }
  return first;
}
function mailName_(u) { return u ? u.Name : ''; }

/** Gives a person the address <staffcode>@domain when they have none. Call inside a lock. */
function ensureMailbox_(u) {
  if (!u) return null;
  const code = norm_(u.StaffCode), rows = mbxRows_(), have = primaryBox_(code, rows);
  if (have) return have;
  let local = code.replace(/[^a-z0-9._-]/g, '');
  if (!local) return null;
  const taken = {};
  rows.forEach(function (r) { taken[r.Address] = 1; });
  table_('MailLists').forEach(function (r) { taken[r.Address] = 1; });
  if (taken[local] || MAIL_RESERVED.indexOf(local) >= 0) local = local + '.' + Math.floor(10 + Math.random() * 89);
  const o = { Address: local, StaffCode: code, DisplayName: u.Name, Status: 'active', Primary: 'true', QuotaMsgs: 0, Signature: '', CreatedAt: Date.now(), CreatedBy: 'system' };
  addRow_('Mailboxes', o);
  return o;
}
function setupMail_() {
  if (!table_('MailLists').length) {
    const now = Date.now();
    addRows_('MailLists', [
      { Address: 'admin', Name: 'ASAX Administrators', Members: 'role:ceo,role:admin', Who: 'all', Status: 'active', CreatedAt: now, CreatedBy: 'system' },
      { Address: 'all', Name: 'All staff', Members: 'all', Who: 'admins', Status: 'active', CreatedAt: now, CreatedBy: 'system' },
      { Address: 'finance', Name: 'Finance team', Members: 'role:finance,role:accountant', Who: 'all', Status: 'active', CreatedAt: now, CreatedBy: 'system' }
    ]);
  }
  let n = 0;
  table_('Users').forEach(function (u) { if (u.Status === 'active' && !primaryBox_(norm_(u.StaffCode))) { ensureMailbox_(u); n++; } });
  return n;
}

function mailRate_(code, limit) {
  const c = CacheService.getScriptCache(), key = 'mr:' + code + ':' + Math.floor(Date.now() / 3600000), used = Number(c.get(key)) || 0;
  if (used >= limit) throw fail_('RATE', 'Hourly sending limit reached (' + limit + '). Try again later.');
  c.put(key, String(used + 1), 3700);
}
function mailSnip_(body) { return String(body || '').split('\n').filter(function (l) { return l.trim() && l.charAt(0) !== '>'; }).join(' ').replace(/\s+/g, ' ').trim().slice(0, 140); }

function mailSummary_(code) {
  let unread = 0, lastId = '', lastTs = 0, inbox = 0;
  table_('MailBox').forEach(function (r) {
    if (r.StaffCode !== code || r.Folder !== 'inbox') return;
    inbox++;
    if (r.Read !== 'true') { unread++; if (r.Timestamp >= lastTs) { lastTs = r.Timestamp; lastId = r.Id; } }
  });
  return { unread: unread, lastId: lastId, lastTs: lastTs, inbox: inbox };
}
function mailHdr_(m, me, box) {
  const o = { id: m.Id, th: m.ThreadId, from: m.FromAddr, fn: m.FromName, fc: m.FromCode, to: m.To, cc: m.Cc, sub: m.Subject, snip: m.Snip, ts: m.Timestamp, pri: m.Priority, kind: m.Kind, rt: m.ReplyTo };
  if (m.FromCode === me && m.Bcc) o.bcc = m.Bcc;
  if (box) { o.read = box.Read === 'true'; o.star = box.Starred === 'true'; o.folder = box.Folder; o.addr = box.Addr; }
  return o;
}
function mailHeaders_(ids) {
  const want = {}, out = {};
  ids.forEach(function (i) { want[i] = 1; });
  table_('Mail').forEach(function (m) { if (want[m.Id]) out[m.Id] = m; });
  return out;
}
function mailBody_(id) {
  const sh = sh_('MailBody'), last = sh.getLastRow();
  if (last < 2) return '';
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return String(sh.getRange(i + 2, 2).getValue() || '');
  return '';
}

/** Everything the mail screen needs to start: my address, directory, lists, limits, counts. */
function mailInit_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  const pol = mailPol_(s.code, s.role);
  let box = primaryBox_(s.code);
  if (!box && pol['mail.autoProvision']) box = withLock_(function () { return ensureMailbox_(u); });
  const users = {};
  table_('Users').forEach(function (x) { if (x.Status === 'active') users[norm_(x.StaffCode)] = x; });
  const dir = [];
  mbxRows_().forEach(function (r) {
    if (r.Status !== 'active' || String(r.Primary) !== 'true' || !users[norm_(r.StaffCode)]) return;
    dir.push({ a: addrOf_(r.Address), n: r.DisplayName || users[norm_(r.StaffCode)].Name, c: norm_(r.StaffCode), r: rolesOf_(users[norm_(r.StaffCode)]) });
  });
  const lists = table_('MailLists').filter(function (l) { return l.Status === 'active'; }).map(function (l) { return { a: addrOf_(l.Address), n: l.Name, who: l.Who || pol['mail.listSend'] }; });
  const sys = isAdmin_(s) ? Object.keys(SYSTEM_SENDERS).filter(function (k) { return k !== 'mailer-daemon'; }).map(function (k) { return { a: addrOf_(k), n: SYSTEM_SENDERS[k] }; }) : [];
  const mine = table_('MailBox').filter(function (r) { return r.StaffCode === s.code; }), counts = { inbox: 0, unread: 0, sent: 0, archive: 0, trash: 0, starred: 0 };
  mine.forEach(function (r) {
    if (counts[r.Folder] != null) counts[r.Folder]++;
    if (r.Folder === 'inbox' && r.Read !== 'true') counts.unread++;
    if (r.Starred === 'true' && r.Folder !== 'trash') counts.starred++;
  });
  const enabled = !!pol['mail.enabled'] && !!box && box.Status === 'active';
  return {
    enabled: enabled, reason: !pol['mail.enabled'] ? 'Mail is switched off by your administrator.' : !box ? 'You do not have a mailbox yet. Ask an administrator.' : box.Status !== 'active' ? 'Your mailbox is suspended.' : '',
    domain: mailDomain_(), me: box ? { address: addrOf_(box.Address), name: box.DisplayName || u.Name, signature: box.Signature || '', quota: Number(box.QuotaMsgs) || pol['mail.quota'] } : null,
    dir: dir, lists: lists, sys: sys, counts: counts,
    pol: { send: !!pol['mail.send'], perHour: pol['mail.perHour'], maxRecipients: pol['mail.maxRecipients'], maxKB: pol['mail.maxKB'] }
  };
}

/** { folder, limit, before, q } -> headers only (no bodies), newest first. */
function mailList_(p, s) {
  const folder = String(p.folder || 'inbox'), lim = Math.max(10, Math.min(200, Number(p.limit) || 60)), before = Number(p.before) || 0, q = norm_(p.q);
  const all = table_('MailBox').filter(function (r) { return r.StaffCode === s.code; }), counts = { inbox: 0, unread: 0, sent: 0, archive: 0, trash: 0, starred: 0 };
  all.forEach(function (r) {
    if (counts[r.Folder] != null) counts[r.Folder]++;
    if (r.Folder === 'inbox' && r.Read !== 'true') counts.unread++;
    if (r.Starred === 'true' && r.Folder !== 'trash') counts.starred++;
  });
  let mine = all;
  if (folder === 'starred') mine = mine.filter(function (r) { return r.Starred === 'true' && r.Folder !== 'trash'; });
  else if (MAIL_FOLDERS.indexOf(folder) >= 0) mine = mine.filter(function (r) { return r.Folder === folder; });
  else throw fail_('BAD', 'Unknown folder.');
  mine.sort(function (a, b) { return b.Timestamp - a.Timestamp; });
  const hdr = mailHeaders_(mine.map(function (r) { return r.Id; })), out = [];
  for (let i = 0; i < mine.length && out.length < lim; i++) {
    const r = mine[i], m = hdr[r.Id];
    if (!m || (before && r.Timestamp >= before)) continue;
    if (q && (m.Subject + ' ' + m.FromName + ' ' + m.FromAddr + ' ' + m.To + ' ' + m.Cc + ' ' + m.Snip).toLowerCase().indexOf(q) < 0) continue;
    out.push(mailHdr_(m, s.code, r));
  }
  return { items: out, more: out.length >= lim, counts: counts };
}

/** One message (marks it read) + the other messages of its conversation that I hold. */
function mailGet_(p, s) {
  const id = String(p.id || '');
  const mine = table_('MailBox').filter(function (r) { return r.StaffCode === s.code; });
  const box = mine.filter(function (r) { return r.Id === id; })[0];
  if (!box) throw fail_('BAD', 'Message not found.');
  const m = mailHeaders_([id])[id];
  if (!m) throw fail_('BAD', 'Message not found.');
  if (box.Read !== 'true' && p.markRead !== false) {
    try {
      withLock_(function () {
        const cur = table_('MailBox').filter(function (r) { return r.StaffCode === s.code && r.Id === id; })[0];
        if (cur && cur.Read !== 'true') { cur.Read = 'true'; putRow_('MailBox', cur._row, cur); }
      });
    } catch (e) { /* busy: it will be marked on the next open */ }
    box.Read = 'true';
  }
  const tids = {};
  mine.forEach(function (r) { tids[r.Id] = 1; });
  const thread = [];
  table_('Mail').forEach(function (x) { if (x.ThreadId === m.ThreadId && x.Id !== id && tids[x.Id]) thread.push({ id: x.Id, fn: x.FromName, from: x.FromAddr, ts: x.Timestamp, snip: x.Snip, sub: x.Subject }); });
  thread.sort(function (a, b) { return a.ts - b.ts; });
  return { msg: mailHdr_(m, s.code, box), body: mailBody_(id), thread: thread };
}

function mailParse_(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/[,;\n]/), seen = {}, out = [];
  arr.forEach(function (x) { const a = String(x || '').trim().toLowerCase().replace(/^.*<([^>]+)>\s*$/, '$1'); if (a && !seen[a]) { seen[a] = 1; out.push(a); } });
  return out;
}
function listCodes_(list, users) {
  const out = {};
  String(list.Members || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean).forEach(function (tok) {
    if (tok === 'all' || tok === '*') users.forEach(function (u) { out[norm_(u.StaffCode)] = 1; });
    else if (tok.indexOf('role:') === 0) { const r = tok.slice(5); users.forEach(function (u) { if (rolesOf_(u).some(function (x) { return x.toLowerCase() === r; })) out[norm_(u.StaffCode)] = 1; }); }
    else if (users.some(function (u) { return norm_(u.StaffCode) === tok; })) out[tok] = 1;
  });
  return Object.keys(out);
}
function listMaySend_(list, s, codes, pol) {
  if (isAdmin_(s)) return true;
  const w = String(list.Who || pol['mail.listSend'] || 'all').toLowerCase();
  if (w === 'all') return true;
  if (w === 'admins') return false;
  if (w === 'members') return codes.indexOf(s.code) >= 0;
  return w.split(',').some(function (x) { return x.trim() === 'role:' + norm_(s.role); });
}

/**
 * Core delivery. fromRec = { addr, code, name, kind } ; returns { id, delivered:[addr], bounced:[{addr,reason}] }.
 * Must run inside the script lock (route_ already takes it for mailSend).
 */
function mailDeliver_(fromRec, to, cc, bcc, subject, body, replyTo, pri, s, pol, fid) {
  const all = []; const seen = {};
  to.concat(cc, bcc).forEach(function (a) { if (!seen[a]) { seen[a] = 1; all.push(a); } });
  if (!all.length) throw fail_('BAD', 'Add at least one recipient.');
  if (all.length > pol['mail.maxRecipients'] && !(s && isAdmin_(s))) throw fail_('BAD', 'Too many recipients (limit ' + pol['mail.maxRecipients'] + ').');
  const users = table_('Users').filter(function (u) { return u.Status === 'active'; }), uBy = {};
  users.forEach(function (u) { uBy[norm_(u.StaffCode)] = u; });
  const boxes = mbxRows_(), lists = table_('MailLists');
  const quota = {};
  table_('MailBox').forEach(function (r) { if (r.Folder === 'inbox') quota[r.StaffCode] = (quota[r.StaffCode] || 0) + 1; });
  const deliver = {}, bounced = [];
  let delivered = [];
  all.forEach(function (a) {
    const local = localOf_(a);
    if (!local) { bounced.push({ addr: a, reason: 'Only @' + mailDomain_() + ' addresses can be reached.' }); return; }
    const list = lists.filter(function (l) { return l.Address === local && l.Status === 'active'; })[0];
    if (list) {
      const codes = listCodes_(list, users);
      if (!(fromRec.kind !== 'user' || listMaySend_(list, s, codes, pol))) { bounced.push({ addr: a, reason: 'You are not allowed to send to this list.' }); return; }
      if (!codes.length) { bounced.push({ addr: a, reason: 'The list has no active members.' }); return; }
      codes.forEach(function (c) { if (!deliver[c]) deliver[c] = addrOf_(list.Address); });
      delivered.push(a);
      return;
    }
    const box = boxes.filter(function (b) { return b.Address === local; })[0];
    if (!box) { bounced.push({ addr: a, reason: SYSTEM_SENDERS[local] && local !== 'admin' ? 'This address does not accept replies.' : 'No such address.' }); return; }
    if (box.Status !== 'active') { bounced.push({ addr: a, reason: 'This mailbox is suspended.' }); return; }
    const c = norm_(box.StaffCode);
    if (!uBy[c]) { bounced.push({ addr: a, reason: 'This account is disabled.' }); return; }
    deliver[c] = deliver[c] || a;
    delivered.push(a);
  });
  Object.keys(deliver).forEach(function (c) {
    const mb = primaryBox_(c, boxes), q = (mb && Number(mb.QuotaMsgs)) || pol['mail.quota'];
    if ((quota[c] || 0) >= q) {
      delete deliver[c];
      const nm = uBy[c] ? uBy[c].Name : c;
      bounced.push({ addr: addrOf_(mb ? mb.Address : c), reason: nm + '\u2019s mailbox is full.' });
      delivered = delivered.filter(function (d) { return d !== addrOf_(mb ? mb.Address : c); });
    }
  });
  if (!Object.keys(deliver).length) {
    throw fail_('BOUNCE', 'Not delivered: ' + bounced.map(function (b) { return b.addr + ' (' + b.reason + ')'; }).join('; '));
  }
  const now = Date.now(), id = fid || newId_('M');
  let thread = id;
  if (replyTo) { const prev = mailHeaders_([replyTo])[replyTo]; if (prev) thread = prev.ThreadId; }
  addRow_('Mail', { Id: id, ThreadId: thread, FromAddr: fromRec.addr, FromCode: fromRec.code, FromName: fromRec.name, To: to.join(', '), Cc: cc.join(', '), Bcc: bcc.join(', '),
    Subject: subject, Snip: mailSnip_(body), ReplyTo: replyTo || '', Priority: pri, Kind: fromRec.kind, Timestamp: now });
  addRow_('MailBody', { Id: id, Body: body });
  const rows = Object.keys(deliver).map(function (c) { return { Id: id, StaffCode: c, Folder: 'inbox', Read: c === fromRec.code ? 'true' : 'false', Starred: 'false', Addr: deliver[c], Timestamp: now }; });
  if (fromRec.code && !deliver[fromRec.code]) rows.push({ Id: id, StaffCode: fromRec.code, Folder: 'sent', Read: 'true', Starred: 'false', Addr: fromRec.addr, Timestamp: now });
  addRows_('MailBox', rows);
  if (bounced.length && fromRec.kind === 'user') {
    const bid = newId_('M'), btxt = 'Your message "' + subject + '" could not be delivered to:\n\n' + bounced.map(function (b) { return '  ' + b.addr + '\n    ' + b.reason; }).join('\n') + '\n\nThe other recipients received it normally.';
    addRow_('Mail', { Id: bid, ThreadId: bid, FromAddr: addrOf_('mailer-daemon'), FromCode: '', FromName: SYSTEM_SENDERS['mailer-daemon'], To: fromRec.addr, Cc: '', Bcc: '', Subject: 'Undelivered mail: ' + subject, Snip: mailSnip_(btxt), ReplyTo: id, Priority: 'normal', Kind: 'bounce', Timestamp: now + 1 });
    addRow_('MailBody', { Id: bid, Body: btxt });
    addRow_('MailBox', { Id: bid, StaffCode: fromRec.code, Folder: 'inbox', Read: 'false', Starred: 'false', Addr: fromRec.addr, Timestamp: now + 1 });
  }
  bumpVer_();
  return { id: id, ts: now, delivered: delivered, bounced: bounced, count: Object.keys(deliver).length };
}

/** { to[], cc[], bcc[], subject, body, replyTo, pri, from } */
function mailSend_(p, s) {
  const u = findUser_(s.code);
  if (!u || u.Status !== 'active') throw fail_('AUTH', 'Account disabled.');
  const pol = mailPol_(s.code, s.role);
  if (!pol['mail.enabled'] || !pol['mail.send']) throw fail_('DENIED', 'Sending mail is switched off by your administrator.');
  const box = primaryBox_(s.code);
  if (!box || box.Status !== 'active') throw fail_('DENIED', 'Your mailbox is not active.');
  const subject = str_(p.subject, 200).trim() || '(no subject)', body = String(p.body == null ? '' : p.body);
  if (!body.trim()) throw fail_('BAD', 'The message is empty.');
  if (body.length > pol['mail.maxKB'] * 1024) throw fail_('BAD', 'Message is too large (limit ' + pol['mail.maxKB'] + ' KB).');
  const sysLocal = p.from ? localOf_(p.from) : null;
  let fromRec;
  if (sysLocal && sysLocal !== localOf_(addrOf_(box.Address))) {
    if (!isAdmin_(s) || !SYSTEM_SENDERS[sysLocal] || sysLocal === 'mailer-daemon') throw fail_('DENIED', 'You cannot send from that address.');
    fromRec = { addr: addrOf_(sysLocal), code: s.code, name: SYSTEM_SENDERS[sysLocal], kind: 'system' };
  } else {
    fromRec = { addr: addrOf_(box.Address), code: s.code, name: box.DisplayName || u.Name, kind: 'user' };
    mailRate_(s.code, pol['mail.perHour']);
  }
  const key = String(p.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20), fid = key.length >= 6 ? 'M' + key : '';
  if (fid) { const dup = tail_('Mail', 40).filter(function (m) { return m.Id === fid; })[0]; if (dup) return { id: dup.Id, ts: dup.Timestamp, delivered: [], bounced: [], count: 0, dup: true }; }
  const pri = p.pri === 'high' ? 'high' : 'normal', rt = str_(p.replyTo, 40);
  const r = mailDeliver_(fromRec, mailParse_(p.to), mailParse_(p.cc), mailParse_(p.bcc), subject, body, rt, pri, s, pol, fid);
  audit_(s.code, 'mail_send', r.id + ' to ' + r.count);
  return r;
}

/** { ids[], op: read|unread|star|unstar|move|delete, folder } */
function mailMark_(p, s) {
  const ids = {}, op = String(p.op || '');
  (Array.isArray(p.ids) ? p.ids : []).slice(0, 100).forEach(function (i) { ids[String(i)] = 1; });
  const mine = table_('MailBox').filter(function (r) { return r.StaffCode === s.code && ids[r.Id]; }), del = [];
  mine.forEach(function (r) {
    if (op === 'read') r.Read = 'true';
    else if (op === 'unread') r.Read = 'false';
    else if (op === 'star') r.Starred = 'true';
    else if (op === 'unstar') r.Starred = 'false';
    else if (op === 'move') { if (MAIL_FOLDERS.indexOf(p.folder) < 0) throw fail_('BAD', 'Unknown folder.'); r.Folder = p.folder; }
    else if (op === 'delete') { if (r.Folder === 'trash') { del.push(r._row); return; } r.Folder = 'trash'; }
    else throw fail_('BAD', 'Unknown action.');
    putRow_('MailBox', r._row, r);
  });
  deleteRows_('MailBox', del);
  return { changed: mine.length };
}
function mailEmptyTrash_(p, s) {
  const rows = table_('MailBox').filter(function (r) { return r.StaffCode === s.code && r.Folder === 'trash'; }).map(function (r) { return r._row; });
  deleteRows_('MailBox', rows);
  return { removed: rows.length };
}
function mailCounts_(p, s) { return { sum: mailSummary_(s.code) }; }

/* ---- mail administration (admins only) ---- */
function mailAdminOverview_(p, s) {
  needAdmin_(s);
  const names = nameMap_(), boxes = mbxRows_(), perBox = {};
  table_('MailBox').forEach(function (r) { perBox[r.StaffCode] = (perBox[r.StaffCode] || 0) + (r.Folder === 'inbox' ? 1 : 0); });
  const users = table_('Users').map(function (u) { return { code: norm_(u.StaffCode), name: u.Name, status: u.Status, roles: rolesOf_(u) }; });
  const day = Date.now() - 864e5;
  const heads = tail_('Mail', 500);
  return {
    domain: mailDomain_(), users: users,
    boxes: boxes.map(function (b) { return { address: addrOf_(b.Address), local: b.Address, code: norm_(b.StaffCode), name: b.DisplayName || names[norm_(b.StaffCode)] || '', status: b.Status, primary: String(b.Primary) === 'true', quota: Number(b.QuotaMsgs) || 0, signature: b.Signature, inbox: perBox[norm_(b.StaffCode)] || 0 }; }),
    lists: table_('MailLists').map(function (l) { return { address: addrOf_(l.Address), local: l.Address, name: l.Name, members: l.Members, who: l.Who, status: l.Status }; }),
    stats: { messages: heads.length, today: heads.filter(function (m) { return m.Timestamp > day; }).length, bounces: heads.filter(function (m) { return m.Kind === 'bounce' && m.Timestamp > day; }).length },
    policy: mailPol_(s.code, s.role)
  };
}
function mailAdminBox_(p, s) {
  needAdmin_(s);
  const code = norm_(p.code), u = findUser_(code);
  if (!u) throw fail_('BAD', 'No such user.');
  const local = String(p.address || '').trim().toLowerCase().replace('@' + mailDomain_(), '');
  if (!/^[a-z0-9][a-z0-9._-]{1,40}$/.test(local)) throw fail_('BAD', 'Address may use letters, numbers, dot, dash and underscore (2-41 characters).');
  if (MAIL_RESERVED.indexOf(local) >= 0) throw fail_('BAD', 'That address is reserved.');
  if (table_('MailLists').some(function (l) { return l.Address === local; })) throw fail_('BAD', 'That address is already a mailing list.');
  const rows = mbxRows_(), cur = rows.filter(function (r) { return r.Address === local; })[0];
  if (cur && norm_(cur.StaffCode) !== code) throw fail_('BAD', 'That address belongs to someone else.');
  const status = p.status === 'suspended' ? 'suspended' : 'active', mine = rows.filter(function (r) { return norm_(r.StaffCode) === code; });
  const primary = p.primary === true || p.primary === 'true' || !mine.length || (cur && String(cur.Primary) === 'true' && p.primary !== false && p.primary !== 'false');
  if (primary) mine.forEach(function (r) { if (r.Address !== local && String(r.Primary) === 'true') { r.Primary = 'false'; putRow_('Mailboxes', r._row, r); } });
  const o = { Address: local, StaffCode: code, DisplayName: str_(p.name, 80).trim() || u.Name, Status: status, Primary: primary ? 'true' : 'false', QuotaMsgs: Math.max(0, Math.min(20000, Number(p.quota) || 0)), Signature: str_(p.signature, 300), CreatedAt: cur ? cur.CreatedAt : Date.now(), CreatedBy: cur ? cur.CreatedBy : s.code };
  if (cur) putRow_('Mailboxes', cur._row, o); else addRow_('Mailboxes', o);
  audit_(s.code, 'mailbox_set', local + ' -> ' + code);
  bumpVer_();
  return { address: addrOf_(local) };
}
function mailAdminBoxDel_(p, s) {
  needAdmin_(s);
  const local = String(p.address || '').trim().toLowerCase().replace('@' + mailDomain_(), ''), rows = mbxRows_(), cur = rows.filter(function (r) { return r.Address === local; })[0];
  if (!cur) throw fail_('BAD', 'No such mailbox.');
  const others = rows.filter(function (r) { return norm_(r.StaffCode) === norm_(cur.StaffCode) && r.Address !== local; });
  if (String(cur.Primary) === 'true' && others.length) { others[0].Primary = 'true'; putRow_('Mailboxes', others[0]._row, others[0]); }
  deleteRows_('Mailboxes', [cur._row]);
  audit_(s.code, 'mailbox_del', local);
  bumpVer_();
  return {};
}
function mailAdminList_(p, s) {
  needAdmin_(s);
  const local = String(p.address || '').trim().toLowerCase().replace('@' + mailDomain_(), '');
  if (!/^[a-z0-9][a-z0-9._-]{0,40}$/.test(local)) throw fail_('BAD', 'Invalid list address.');
  if (['noreply', 'no-reply', 'mailer-daemon', 'postmaster'].indexOf(local) >= 0) throw fail_('BAD', 'That address is reserved.');
  if (mbxRows_().some(function (b) { return b.Address === local; })) throw fail_('BAD', 'That address is already a mailbox.');
  const members = mailParse_(String(p.members || '').replace(/\s+/g, ',')).join(','), who = String(p.who || 'all').toLowerCase();
  if (!members) throw fail_('BAD', 'Give at least one member: all, role:<role> or staff codes.');
  const rows = table_('MailLists'), cur = rows.filter(function (r) { return r.Address === local; })[0];
  const o = { Address: local, Name: str_(p.name, 80).trim() || local, Members: members, Who: who, Status: p.status === 'off' ? 'off' : 'active', CreatedAt: cur ? cur.CreatedAt : Date.now(), CreatedBy: cur ? cur.CreatedBy : s.code };
  if (cur) putRow_('MailLists', cur._row, o); else addRow_('MailLists', o);
  audit_(s.code, 'maillist_set', local);
  bumpVer_();
  return { address: addrOf_(local) };
}
function mailAdminListDel_(p, s) {
  needAdmin_(s);
  const local = String(p.address || '').trim().toLowerCase().replace('@' + mailDomain_(), '');
  deleteRows_('MailLists', table_('MailLists').filter(function (r) { return r.Address === local; }).map(function (r) { return r._row; }));
  audit_(s.code, 'maillist_del', local);
  bumpVer_();
  return {};
}
function mailAdminProvision_(p, s) { needAdmin_(s); const n = setupMail_(); audit_(s.code, 'mail_provision', String(n)); bumpVer_(); return { created: n }; }
/** Delivery log: who wrote to whom and when. Message bodies are NOT shown. */
function mailAdminLog_(p, s) {
  needAdmin_(s);
  const lim = Math.max(10, Math.min(300, Number(p.limit) || 100));
  return { log: tail_('Mail', lim).filter(function (m) { return m.Id; }).reverse().map(function (m) { return { id: m.Id, ts: m.Timestamp, from: m.FromAddr, to: m.To, cc: m.Cc, sub: m.Subject, kind: m.Kind }; }) };
}

/** Removes old trash, old engine rows and orphaned message bodies. Called by cleanup(). */
function engineMailCleanup_() {
  const now = Date.now(), day = 864e5;
  deleteRows_('EngineLog', table_('EngineLog').filter(function (r) { return r.Time < now - 14 * day; }).map(function (r) { return r._row; }));
  deleteRows_('EngineClients', table_('EngineClients').filter(function (r) { return r.LastSeen < now - 14 * day; }).map(function (r) { return r._row; }));
  deleteRows_('EngineCommands', table_('EngineCommands').filter(function (r) { return r.CreatedAt < now - 3 * day; }).map(function (r) { return r._row; }));
  const retention = Number(engGet_('', '', 'mail.retentionDays')) || 0;
  deleteRows_('MailBox', table_('MailBox').filter(function (r) { return (r.Folder === 'trash' && r.Timestamp < now - 30 * day) || (retention && r.Timestamp < now - retention * day); }).map(function (r) { return r._row; }));
  const live = {};
  table_('MailBox').forEach(function (r) { live[r.Id] = 1; });
  deleteRows_('Mail', table_('Mail').filter(function (m) { return m.Id && !live[m.Id]; }).map(function (m) { return m._row; }));
  const bs = sh_('MailBody'), last = bs.getLastRow();
  if (last >= 2) {
    const ids = bs.getRange(2, 1, last - 1, 1).getValues(), dead = [];
    ids.forEach(function (r, i) { if (r[0] && !live[String(r[0])]) dead.push(i + 2); });
    deleteRows_('MailBody', dead);
  }
}

/* ---- spreadsheet menu: ASAX Engine ---- */
function onOpenEngine_() {
  try {
    SpreadsheetApp.getUi().createMenu('ASAX Engine')
      .addItem('Send a message to everyone (toast)', 'menuEngToast')
      .addItem('Make every device re-sync now', 'menuEngResync')
      .addSeparator()
      .addItem('Create mailboxes for all staff', 'menuMailProvision')
      .addToUi();
  } catch (e) { }
}
function menuEngToast() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Engine broadcast', 'Message shown on every signed-in screen:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !String(r.getResponseText()).trim()) return;
  withLock_(function () {
    const now = Date.now();
    addRow_('EngineCommands', { Id: newId_('X'), Target: 'all', Cmd: 'toast', Args: JSON.stringify({ msg: str_(r.getResponseText(), 300), type: 'info' }), CreatedBy: 'sheet', CreatedAt: now, ExpiresAt: now + 3600000, Acks: '{}' });
    bumpPV_();
  });
  ui.alert('Sent. Devices pick it up within ~15 seconds.');
}
function menuEngResync() { withLock_(function () { bumpPV_(); }); SpreadsheetApp.getUi().alert('Every device will re-read its settings within ~15 seconds.'); }
function menuMailProvision() { const n = withLock_(setupMail_); SpreadsheetApp.getUi().alert(n + ' mailbox(es) created. Address format: <staffcode>@' + mailDomain_()); }

/* ============================== ASAX OMNI: paper trading =================== */

function ensureTrades_() {
  if (!ss_().getSheetByName('Trades')) ensureSheet_(ss_(), 'Trades');
}

function cfgGet_(key) {
  const r = table_('Config').filter(function (x) { return x.Key === key; })[0];
  return r ? String(r.Value || '') : '';
}

function cfgSet_(key, val) {
  const r = table_('Config').filter(function (x) { return x.Key === key; })[0];
  if (r) { r.Value = val; putRow_('Config', r._row, r); }
  else addRow_('Config', { Key: key, Value: val });
}

// save or update one paper trade (opened or closed). Same Id = update.
function tradeSave_(b, s) {
  ensureTrades_();
  const t = b.trade || {};
  const id = str_(t.id, 40);
  if (!id) throw fail_('BAD', 'Trade id missing.');
  const u = findUser_(s.code);
  const row = {
    Id: id, StaffCode: s.code, Name: u ? u.Name : s.code,
    Symbol: str_(t.sym, 20), Side: str_(t.side, 6), Qty: str_(t.qty, 30), Lev: Math.round(Number(t.lev) || 1),
    Entry: str_(t.entry, 30), Exit: str_(t.exit, 30), SL: str_(t.sl, 30), TP: str_(t.tp, 30),
    Status: t.status === 'closed' ? 'closed' : 'open',
    PnL: round2_(Number(t.pnl) || 0), OpenedAt: Number(t.t) || Date.now(), ClosedAt: Number(t.ct) || 0,
    Note: str_(t.note, 200), CopiedFrom: str_(t.from, 40)
  };
  const mine = table_('Trades').filter(function (r) { return r.Id === id && r.StaffCode === s.code; })[0];
  if (mine) { row._row = mine._row; putRow_('Trades', mine._row, row); }
  else addRow_('Trades', row);
  return { saved: id };
}

// my own trade history, newest last, so any device can continue
function tradeList_(b, s) {
  ensureTrades_();
  const rows = table_('Trades').filter(function (r) { return r.StaffCode === s.code; });
  return { trades: rows.slice(-500) };
}

// everyone's recent trades plus a small leaderboard, used for copy trading
function tradeFeed_(b, s) {
  ensureTrades_();
  const all = table_('Trades');
  const board = {};
  all.forEach(function (r) {
    if (r.Status !== 'closed') return;
    const x = board[r.StaffCode] || (board[r.StaffCode] = { code: r.StaffCode, name: r.Name, n: 0, wins: 0, pnl: 0 });
    x.n++; if (r.PnL > 0) x.wins++; x.pnl = round2_(x.pnl + r.PnL);
  });
  const leaders = Object.keys(board).map(function (k) { return board[k]; }).sort(function (a, c) { return c.pnl - a.pnl; }).slice(0, 20);
  const trades = all.slice(-200).filter(function (r) { return r.StaffCode !== s.code; });
  return { trades: trades, leaders: leaders, me: s.code };
}

// Gemini key: only admins can set it, every signed-in user can read it so the AI works in their browser
function omniKeySet_(b, s) {
  needAdmin_(s);
  const k = str_(b.key, 200).trim();
  cfgSet_('OMNI_KEY', k);
  audit_(s.code, 'omniKeySet', k ? 'key updated' : 'key cleared');
  return { set: !!k };
}

function omniKeyGet_(b, s) {
  return { key: cfgGet_('OMNI_KEY') };
}


/* ============================================================================
 *  ASAX ENGINE  >  SENTINEL  (v2.2.0)  -  adaptive identity, device trust and lockdown
 *  Managed through the ASAX ENGINE policy system (EnginePolicy rows, scope GLOBAL / role:x / user:x):
 *     sec.enforce (on/off kill switch)   sec.newDevice (ask | lock)   sec.askSecs (30-900)
 *     sec.coolHours (0-168)              sec.lockdownAt (20-200)
 *  What it does
 *   - learns each account's devices (and which one is used MOST), networks, countries, locations,
 *     hours, typing speed / click rhythm / key-press style, and where the person last was
 *   - NEW DEVICE  -> pop-up with the device specs: add it to the known list with the master key, or
 *     reject it / let the timer run out and that device is LOCKED DOWN
 *   - bigger mismatches (new country, impossible travel, bot / automation, request floods, behaviour)
 *     go straight to LOCKDOWN: only the 6-digit master key opens it. Wrong keys escalate to a timed
 *     lock, then to "locked until an admin releases it"
 *   - a freshly approved device is in a COOLING period: money, PIN, passkey and admin actions stay
 *     blocked on it until the period ends (the usual device keeps full access)
 *   - every event goes to SecEvents AND the Engine log; admins are notified
 *  Run setup() once after pasting (creates SecProfiles, SecLocks, SecEvents).
 * ============================================================================ */
const SEC = {
  LEARN: 3, LOCKDOWN_AT: 55, TIMED_AT: 100, TIMED_MIN: 10,
  KEY_FAILS: 3, BASE_LOCK_MIN: 15, ADMIN_AFTER: 4,
  MAX_DEVS: 8, MIN_SAMPLES: 25, ASK_SECS: 180, COOL_H: 24, MAX_SPEED: 900, RATE_PER_MIN: 150,
  OK: ['logout', 'secStatus', 'secUnlock', 'secSetKey', 'secDeny', 'secRegister', 'secTemp'],
  SENSITIVE: ['topup', 'transfer', 'withdrawRequest', 'stkPush', 'b2c_payment', 'initiate_payment', 'payStaff', 'paySet', 'runCreate', 'runPay', 'apprAct',
    'changePin', 'userAdd', 'userUpdate', 'passkeyRegister', 'passkeyRemove', 'econStake', 'econUnstake', 'appForce', 'engKick', 'engPolicySet', 'engPolicyDel',
    'engCmdSend', 'mailAdminProvision', 'omniKeySet', 'secDeviceRemove', 'gmailSend']
};
const SEC_W = { device: 40, dtype: 15, ip: 10, country: 30, distance: 20, tz: 15, lang: 5, typing: 25, click: 15, hold: 15, hour: 5, nofp: 60, bot: 60, travel: 40, rate: 60 };
const SEC_SPEC = ['br', 'os', 'model', 'dt', 'scr', 'cores', 'mem', 'gpu', 'touch', 'conn', 'ip', 'rg', 'isp', 'tz', 'lg'];

function secJson_(s, d) { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } }
function secDet_(s) { const v = secJson_(s, []); return Array.isArray(v) ? { R: v, spec: null, usual: null } : { R: v.R || [], spec: v.spec || null, usual: v.usual || null }; }
function secOwn_(fn) {
  const L = LockService.getScriptLock(), own = L.hasLock();
  if (!own) L.waitLock(20000);
  try { return fn(); } finally { if (!own) L.releaseLock(); }
}
function secSpec_(fp) { const o = {}, sp = (fp && fp.sp) || {}; SEC_SPEC.forEach(function (k) { if (sp[k] != null && sp[k] !== '') o[k] = str_(sp[k], 80); }); return o; }
function secCfg_(code, role) {
  const c = CacheService.getScriptCache(), k = 'sc:' + code + ':' + role, h = c.get(k);
  if (h) return JSON.parse(h);
  const o = { enforce: true, newDevice: 'ask', askSecs: SEC.ASK_SECS, cool: SEC.COOL_H, lockAt: SEC.LOCKDOWN_AT };
  try {
    o.enforce = engGet_(code, role, 'sec.enforce') !== false;
    o.newDevice = engGet_(code, role, 'sec.newDevice') === 'lock' ? 'lock' : 'ask';
    o.askSecs = +engGet_(code, role, 'sec.askSecs') || SEC.ASK_SECS;
    const ch = engGet_(code, role, 'sec.coolHours'); o.cool = ch == null ? SEC.COOL_H : +ch;
    o.lockAt = +engGet_(code, role, 'sec.lockdownAt') || SEC.LOCKDOWN_AT;
  } catch (e) { /* engine sheets not ready: defaults */ }
  c.put(k, JSON.stringify(o), 120);
  return o;
}
function secNewProf_() { const z = function () { return { m: 0, s: 0, n: 0 }; }; return { n: 0, devs: {}, ips: [], geo: [], tz: [], lg: [], hrs: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0], last: null, bh: { k: z(), c: z(), h: z() } }; }
function secProf_(code) {
  const c = CacheService.getScriptCache(), h = c.get('sp:' + code);
  if (h) return JSON.parse(h);
  const r = table_('SecProfiles').filter(function (x) { return norm_(x.StaffCode) === code; })[0];
  const o = r ? { row: r._row, kh: r.KeyHash || '', ks: r.KeySalt || '', kf: +r.KeyFails || 0, p: secJson_(r.Profile, null) || secNewProf_() }
              : { row: 0, kh: '', ks: '', kf: 0, p: secNewProf_() };
  c.put('sp:' + code, JSON.stringify(o), 900);
  return o;
}
function secSave_(code, o) {
  secOwn_(function () {
    const rec = { StaffCode: code, KeyHash: o.kh, KeySalt: o.ks, KeyFails: o.kf, Profile: JSON.stringify(o.p).slice(0, 45000), UpdatedAt: Date.now() };
    if (o.row) putRow_('SecProfiles', o.row, rec); else { addRow_('SecProfiles', rec); o.row = sh_('SecProfiles').getLastRow(); }
  });
  CacheService.getScriptCache().put('sp:' + code, JSON.stringify(o), 900);
}
function secEvent_(code, kind, sev, detail) {
  try { addRow_('SecEvents', { Time: Date.now(), StaffCode: code || '', Kind: kind, Severity: sev, Detail: str_(detail, 900) }); } catch (e) {}
  try { addRow_('EngineLog', { Time: Date.now(), StaffCode: code || '', ClientId: 'sentinel', Level: sev === 'high' ? 'error' : sev === 'medium' ? 'warn' : 'info', Tag: 'sentinel', Message: str_(kind + ': ' + detail, 300) }); } catch (e) {}
}
function secNotify_(code, title, body, admins) {
  try {
    const now = Date.now(), tell = [code];
    if (admins) table_('Users').forEach(function (u) { if (u.Status === 'active' && rolesOf_(u).some(function (r) { return CONFIG.ADMIN_ROLES.indexOf(r) >= 0; })) tell.push(norm_(u.StaffCode)); });
    tell.filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (c, i) {
      addRow_('Notifications', { Id: 'SEC' + now + i, StaffCode: c, Title: c === code ? title : title + ' (' + code + ')', Body: str_(body, 300), Type: 'warn', Read: '', Timestamp: now });
    });
    bumpVer_();
  } catch (e) {}
}
function secHashKey_(salt, key) { let h = salt + ':' + key; for (let i = 0; i < 400; i++) h = sha_(h + salt); return h; }
function secWeakKey_(k) { return /^(\d)\1{5}$/.test(k) || '0123456789012345678909876543210987654321'.indexOf(k) >= 0 || /^(\d\d)\1\1$/.test(k) || /^(\d{3})\1$/.test(k); }
function secIpPre_(ip) { ip = String(ip || ''); if (ip.indexOf(':') > 0) return ip.split(':').slice(0, 4).join(':'); const a = ip.split('.'); return a.length === 4 ? a.slice(0, 3).join('.') : ''; }
function secKm_(a, b, c, d) { const R = 6371, r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r; const x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
function secHasLL_(fp) { return fp && fp.la != null && fp.lo != null && isFinite(fp.la) && isFinite(fp.lo); }
function secRate_(code) { const c = CacheService.getScriptCache(), k = 'rl:' + code + ':' + Math.floor(Date.now() / 60000), n = (+c.get(k) || 0) + 1; c.put(k, String(n), 90); return n; }
function secUsual_(p) {
  let tot = 0, top = null;
  Object.keys(p.devs).forEach(function (k) { const u = p.devs[k].u || 1; tot += u; if (!top || u > (p.devs[top].u || 1)) top = k; });
  return top ? { id: top, dn: p.devs[top].dn, pct: Math.round(100 * (p.devs[top].u || 1) / tot), n: Object.keys(p.devs).length } : null;
}

/* ---------- locks (Status: 'on' = lockdown, 'ask' = new-device approval pending) ---------- */
function secLocks_(code) {
  const c = CacheService.getScriptCache(), h = c.get('sl:' + code);
  if (h) return JSON.parse(h);
  const all = table_('SecLocks').filter(function (r) { return norm_(r.StaffCode) === code && (r.Status === 'on' || r.Status === 'ask'); });
  const stale = all.filter(function (r) { return r.Scope === 'device' && !r.Dev; });   // locks filed under a blank device id can never be unlocked: remove them
  if (stale.length) secOwn_(function () { stale.forEach(function (r) { r.Status = ''; putRow_('SecLocks', r._row, r); }); });
  const l = all.filter(function (r) { return !(r.Scope === 'device' && !r.Dev); }).map(function (r) {
    const d = secDet_(r.Details);
    return { key: r.Key, dev: r.Dev, scope: r.Scope, ask: r.Status === 'ask', until: +r.Until || 0, adm: r.AdminOnly === '1', why: r.Reason, det: d.R, spec: d.spec, usual: d.usual, score: +r.Score || 0, at: +r.At || 0, by: r.By };
  });
  c.put('sl:' + code, JSON.stringify(l), 120);
  return l;
}
function secRowByKey_(key) { const rows = table_('SecLocks'); for (let i = 0; i < rows.length; i++) if (rows[i].Key === key) return rows[i]; return null; }
function secEscalate_(code, l, reason, kind) {
  secOwn_(function () {
    const r = secRowByKey_(l.key); if (!r || r.Status !== 'ask') return;
    r.Status = 'on'; r.Until = 0; r.Reason = reason; r.At = Date.now(); putRow_('SecLocks', r._row, r);
    secEvent_(code, kind, 'high', reason + ' [' + (l.spec && l.spec.br) + ' / ' + (l.spec && l.spec.os) + ' ip=' + (l.spec && l.spec.ip) + ']');
    secNotify_(code, 'Device locked down', reason, true);
  });
  CacheService.getScriptCache().remove('sl:' + code);
}
function secActive_(code, dev) {
  let ls = secLocks_(code), now = Date.now(), ch = false;
  ls.forEach(function (l) { if (l.ask && l.until <= now) { secEscalate_(code, l, 'New device was not approved in time: locked down', 'device_timeout'); ch = true; } });
  if (ch) ls = secLocks_(code);
  return ls.filter(function (l) { return l.scope === 'account' || (dev && l.dev === dev) || (!dev && l.scope === 'device'); });
}
function secView_(l) {
  if (!l) return null;
  const now = Date.now();
  return { ask: !!l.ask, deadline: l.ask ? l.until : 0, why: l.why, details: l.det, spec: l.spec, usual: l.usual, score: l.score, until: (!l.ask && l.until > now) ? l.until : 0, adm: l.adm, at: l.at, scope: l.scope, by: l.by, canKey: !l.adm && (l.ask || l.until <= now) };
}
function secSetLock_(code, scope, dev, o) {
  secOwn_(function () {
    const key = code + '|' + (scope === 'account' ? '*' : dev), r = secRowByKey_(key);
    const rec = Object.assign({ Key: key, StaffCode: code, Dev: dev || '', Scope: scope, Status: 'on', Until: 0, AdminOnly: '', Reason: '', Details: '[]', Score: 0, Strikes: r ? (+r.Strikes || 0) : 0, By: 'sentinel', At: Date.now() }, o);
    if (r) putRow_('SecLocks', r._row, rec); else addRow_('SecLocks', rec);
  });
  CacheService.getScriptCache().remove('sl:' + code);
}
function secStrikes_(code) { let n = 0; table_('SecLocks').forEach(function (r) { if (norm_(r.StaffCode) === code) n = Math.max(n, +r.Strikes || 0); }); return n; }
function secClear_(code, devOnly) {
  secOwn_(function () {
    table_('SecLocks').forEach(function (r) {
      if (norm_(r.StaffCode) !== code || !(r.Status === 'on' || r.Status === 'ask')) return;
      if (devOnly && r.Scope === 'device' && r.Dev !== devOnly) return;
      r.Status = ''; r.Strikes = 0; putRow_('SecLocks', r._row, r);
    });
  });
  CacheService.getScriptCache().remove('sl:' + code);
}

/* ---------- scoring ---------- */
function secScore_(o, fp, rate, learning) {
  const p = o.p, R = [];
  function add(k, exp, got, mult) { R.push({ k: k, pts: Math.round(SEC_W[k] * (mult || 1)), exp: str_(exp, 120), got: str_(got, 120) }); }
  if (fp && fp.bot) add('bot', 'A person using a normal browser', 'Automation / headless browser detected');
  if (!fp || !fp.d) { add('nofp', 'Signed device signature', 'Missing: request did not come from the ASAX app'); return R; }
  const dk = Object.keys(p.devs), us = secUsual_(p);
  if (!p.devs[fp.d]) add('device', us ? 'Most used: ' + us.dn + ' (' + us.pct + '% of activity), ' + dk.length + ' known' : 'No known devices', 'Unrecognised: ' + (fp.dn || fp.dt));
  if (rate > SEC.RATE_PER_MIN) add('rate', 'Normal request pace', rate + ' requests in one minute (bot-like)');
  if (learning) return R;
  const types = {}; dk.forEach(function (k) { types[p.devs[k].dt] = 1; });
  if (dk.length && !types[fp.dt]) add('dtype', Object.keys(types).join(' / '), fp.dt);
  const pre = secIpPre_(fp.ip);
  if (pre && p.ips.length && p.ips.indexOf(pre) < 0) add('ip', 'Usual networks: ' + p.ips.slice(-3).join(', '), fp.ip);
  if (fp.cc && p.geo.length) {
    if (!p.geo.some(function (g) { return g.c === fp.cc; })) add('country', 'Usual: ' + p.geo.map(function (g) { return g.c; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(', '), fp.cc + (fp.rg ? ' (' + fp.rg + ')' : ''));
    else if (secHasLL_(fp)) {
      let best = 1e9; p.geo.forEach(function (g) { if (g.la != null) best = Math.min(best, secKm_(g.la, g.lo, +fp.la, +fp.lo)); });
      if (best < 1e9 && best > 300) add('distance', 'Within 300 km of usual places', Math.round(best) + ' km away' + (fp.rg ? ' (' + fp.rg + ')' : ''));
    }
  }
  const Lp = p.last;
  if (Lp && Lp.la != null && secHasLL_(fp)) {
    const km = secKm_(Lp.la, Lp.lo, +fp.la, +fp.lo), hrs = Math.max((Date.now() - Lp.t) / 3600000, 0.05);
    if (km > 200 && km / hrs > SEC.MAX_SPEED) add('travel', 'Possible travel (under ' + SEC.MAX_SPEED + ' km/h)', Math.round(km) + ' km in ' + Math.round(hrs * 60) + ' min (' + Math.round(km / hrs) + ' km/h)');
  }
  if (fp.tz && p.tz.length && p.tz.indexOf(fp.tz) < 0) add('tz', p.tz.join(', '), fp.tz);
  if (fp.lg && p.lg.length && p.lg.indexOf(fp.lg) < 0) add('lang', p.lg.join(', '), fp.lg);
  const bh = fp.bh || {};
  [['k', 'typing', 'ms between keys'], ['c', 'click', 'ms between clicks'], ['h', 'hold', 'ms key held']].forEach(function (x) {
    const a = bh[x[0]], b = p.bh[x[0]];
    if (!a || !b || a.n < SEC.MIN_SAMPLES || b.n < SEC.MIN_SAMPLES) return;
    const z = Math.abs(a.m - b.m) / Math.max(b.s, b.m * 0.15, 5);
    if (z > 3) add(x[1], '~' + b.m + ' ' + x[2], a.m + ' ' + x[2] + ' (' + z.toFixed(1) + 'σ off)');
    else if (z > 2) add(x[1], '~' + b.m + ' ' + x[2], a.m + ' ' + x[2] + ' (' + z.toFixed(1) + 'σ off)', 0.5);
  });
  const tot = p.hrs.reduce(function (s, v) { return s + v; }, 0);
  if (tot >= 20 && isFinite(fp.hr) && p.hrs[fp.hr | 0] === 0) add('hour', 'Usual hours of activity', 'Active at ' + (fp.hr | 0) + ':00');
  // a brand-new device naturally has a different type / network: shown for information but not double-counted
  if (!p.devs[fp.d]) R.forEach(function (r) { if (r.k === 'dtype' || r.k === 'ip') r.pts = 0; });
  return R;
}
function secSum_(R) { return R.reduce(function (s, r) { return s + r.pts; }, 0); }
function secMerge_(a, b) {
  if (!b || !b.n) return a; if (!a.n) return { m: b.m, s: b.s, n: Math.min(b.n, 400) };
  const n = a.n + b.n, m = (a.m * a.n + b.m * b.n) / n, v = (a.n * (a.s * a.s + Math.pow(a.m - m, 2)) + b.n * (b.s * b.s + Math.pow(b.m - m, 2))) / n;
  return { m: Math.round(m), s: Math.round(Math.sqrt(v)), n: Math.min(n, 400) };
}
function secLearn_(o, fp, behaviour, use) {
  const p = o.p; if (!fp || !fp.d) return;
  const now = Date.now();
  if (!p.devs[fp.d]) {
    const ks = Object.keys(p.devs);
    if (ks.length >= SEC.MAX_DEVS) { ks.sort(function (a, b) { return (p.devs[a].u || 0) - (p.devs[b].u || 0); }); delete p.devs[ks[0]]; }
    p.devs[fp.d] = { dt: str_(fp.dt, 10), dn: str_(fp.dn, 60), first: now, last: now, u: use ? 1 : 0, sp: secSpec_(fp) };
  } else { const d = p.devs[fp.d]; d.last = now; d.sp = secSpec_(fp); d.dn = str_(fp.dn, 60) || d.dn; if (use) d.u = (d.u || 0) + 1; }
  const pre = secIpPre_(fp.ip); if (pre && p.ips.indexOf(pre) < 0) { p.ips.push(pre); if (p.ips.length > 20) p.ips.shift(); }
  if (fp.cc) {
    const ll = secHasLL_(fp);
    if (!p.geo.some(function (g) { return g.c === fp.cc && (!ll || g.la == null || secKm_(g.la, g.lo, +fp.la, +fp.lo) < 50); })) { p.geo.push({ c: str_(fp.cc, 4), r: str_(fp.rg, 40), la: ll ? +fp.la : null, lo: ll ? +fp.lo : null }); if (p.geo.length > 10) p.geo.shift(); }
  }
  if (secHasLL_(fp)) p.last = { t: now, la: +fp.la, lo: +fp.lo, d: fp.d };
  if (fp.tz && p.tz.indexOf(fp.tz) < 0) { p.tz.push(str_(fp.tz, 40)); if (p.tz.length > 4) p.tz.shift(); }
  if (fp.lg && p.lg.indexOf(fp.lg) < 0) { p.lg.push(str_(fp.lg, 12)); if (p.lg.length > 4) p.lg.shift(); }
  if (isFinite(fp.hr)) p.hrs[fp.hr | 0] = Math.min(9999, (p.hrs[fp.hr | 0] || 0) + 1);
  if (behaviour && fp.bh) ['k', 'c', 'h'].forEach(function (k) { p.bh[k] = secMerge_(p.bh[k], fp.bh[k]); });
}

/* ---------- decisions ---------- */
function secTrip_(code, fp, R, sc, via, cfg) {
  if (!fp || !fp.d) return;   // never file a lock under a blank device id
  const dev = (fp && fp.d) || '', flagged = R.filter(function (r) { return r.pts > 0; }), why = flagged.map(function (r) { return r.k; }).join(', ');
  const names = { device: 'unrecognised device', dtype: 'different device type', ip: 'new network', country: 'new country', distance: 'unusual location', tz: 'timezone change', lang: 'language change', typing: 'typing rhythm', click: 'click rhythm', hold: 'key-press style', hour: 'unusual hours', nofp: 'missing device signature', bot: 'automation detected', travel: 'impossible travel', rate: 'request flood' };
  const hasDev = R.some(function (r) { return r.k === 'device'; }), hard = R.some(function (r) { return r.k === 'bot' || r.k === 'nofp'; }) || sc >= cfg.lockAt;
  const o = secProf_(code), spec = secSpec_(fp), usual = secUsual_(o.p), ipTxt = ' ip=' + (fp && fp.ip) + ' dev=' + (fp && fp.dn);
  if (cfg.newDevice === 'ask' && hasDev && !hard) {
    secSetLock_(code, 'device', dev, { Status: 'ask', Reason: 'New device detected. Add it to your known devices with your master key, or it will be locked down.', Details: JSON.stringify({ R: R, spec: spec, usual: usual }), Score: sc, Until: Date.now() + cfg.askSecs * 1000, By: 'sentinel' });
    secEvent_(code, 'new_device', 'medium', 'approval requested (' + cfg.askSecs + 's), score ' + sc + ' via ' + via + ipTxt);
    secNotify_(code, 'New device sign-in', (fp && fp.dn) + ' is asking to join your known devices. Approve it with your master key or it is locked.', true);
    return;
  }
  const timed = sc >= SEC.TIMED_AT;
  secSetLock_(code, 'device', dev, { Reason: 'Identity check failed (' + flagged.map(function (r) { return names[r.k] || r.k; }).join(', ') + ')', Details: JSON.stringify({ R: R, spec: spec, usual: usual }), Score: sc, Until: timed ? Date.now() + SEC.TIMED_MIN * 60000 : 0, By: 'sentinel' });
  secEvent_(code, 'lockdown', timed ? 'high' : 'medium', 'score ' + sc + ' via ' + via + ' [' + why + ']' + ipTxt);
  audit_(code, 'sec_lockdown', 'score ' + sc + ' ' + why);
  secNotify_(code, 'Security lockdown', 'Identity check failed (' + why + '). Score ' + sc + '.', true);
}
function secEval_(code, role, fp, via, rate) {
  const cfg = secCfg_(code, role); if (!cfg.enforce) return null;
  const o = secProf_(code); if (!o.kh) return null;
  if (!fp || !fp.d) return { nofp: true };
  const R = secScore_(o, fp, rate || 0, o.p.n < SEC.LEARN), sc = secSum_(R);
  if (sc >= cfg.lockAt || R.some(function (r) { return r.k === 'device' || r.k === 'bot' || r.k === 'nofp'; })) {
    secOwn_(function () { secTrip_(code, fp, R, sc, via, cfg); });
    return { R: R, sc: sc, tripped: true };
  }
  return { R: R, sc: sc };
}
function secErr_(l) {
  const e = fail_('LOCKDOWN', l.ask ? 'New device detected. Approve it with your master key or it will be locked down.' : 'Security lockdown: ' + (l.why || 'identity not verified') + '. Enter your master key.');
  e.sec = secView_(l); return e;
}
function secCool_(code, fp, cfg) {
  if (!cfg.cool || !fp || !fp.d) return;
  const o = secProf_(code); if (!o.kh) return;
  const dv = o.p.devs[fp.d]; if (!dv || Object.keys(o.p.devs).length < 2) return;
  const u = secUsual_(o.p); if (u && u.id === fp.d) return;
  const left = dv.first + cfg.cool * 3600000 - Date.now();
  if (left > 0) throw fail_('COOLING', 'This device was added recently. Money, PIN, passkey and admin actions unlock here in ' + Math.ceil(left / 3600000) + 'h. Use your usual device (' + (u ? u.dn : 'primary') + ') for those meanwhile.');
}

// called by auth_ on every signed-in request
function sentinel_(b, s) {
  const a = String(b.action || ''), fp = b.fp || null, dev = (fp && fp.d) || '';
  try {
    const cfg = secCfg_(s.code, s.role); if (!cfg.enforce) return;
    const tmp = secTempUntil_(s.code, dev);
    if (tmp) { if (SEC.SENSITIVE.indexOf(a) >= 0) throw fail_('COOLING', 'Temporary access: money, PIN, passkey and admin actions are blocked. Register this device or use your usual device.'); return; }
    if (!dev && SEC.OK.indexOf(a) < 0 && secProf_(s.code).kh) throw fail_('NOFP', 'Device signature missing. Close and reopen the ASAX app, then sign in again.');
    const act = secActive_(s.code, dev);
    if (act.length) { if (SEC.OK.indexOf(a) >= 0) return; throw secErr_(act[0]); }
    if (SEC.OK.indexOf(a) >= 0) return;
    const r = secEval_(s.code, s.role, fp, a, secRate_(s.code));
    if (r && r.tripped) throw secErr_(secActive_(s.code, dev)[0]);
    if (SEC.SENSITIVE.indexOf(a) >= 0) secCool_(s.code, fp, cfg);
  } catch (e) { if (e.code) throw e; /* Sentinel sheets missing: run setup() */ }
}
function secLogin_(code, p, role) {
  const fp = p.fp || null, dev = (fp && fp.d) || '';
  try {
    const cfg = secCfg_(code, role), o = secProf_(code);
    if (cfg.enforce && o.kh && fp && fp.d) {
      const R = secScore_(o, fp, 0, o.p.n < SEC.LEARN), sc = secSum_(R);
      if (sc >= cfg.lockAt || R.some(function (r) { return r.k === 'device' || r.k === 'bot' || r.k === 'nofp'; })) secOwn_(function () { secTrip_(code, fp, R, sc, 'login', cfg); });
      else {
        if (sc < 25) { secLearn_(o, fp, false, true); o.p.n = Math.min(o.p.n + 1, 9999); } else if (o.p.devs[fp.d]) o.p.devs[fp.d].u = (o.p.devs[fp.d].u || 0) + 1;
        secSave_(code, o);
      }
    }
    const act = secActive_(code, dev);
    return { keySet: !!o.kh, lock: act.length ? secView_(act[0]) : null };
  } catch (e) { return { keySet: true, lock: null }; }
}

/* ---------- key check shared by unlock / change key / remove device ---------- */
function secCheckKey_(o, code, fp, key, view) {
  if (o.kh && /^\d{6}$/.test(String(key)) && secHashKey_(o.ks, String(key)) === o.kh) { o.kf = 0; return true; }
  const now = Date.now(); o.kf++;
  if (o.kf >= SEC.KEY_FAILS) {
    o.kf = 0; const strikes = secStrikes_(code) + 1, mins = Math.min(1440, SEC.BASE_LOCK_MIN * Math.pow(2, strikes - 1)), adm = strikes >= SEC.ADMIN_AFTER;
    secSetLock_(code, 'account', '', { Reason: adm ? 'Too many wrong master keys: locked until an administrator releases it' : 'Too many wrong master keys: locked for ' + mins + ' min', Details: JSON.stringify([{ k: 'keyfail', pts: 0, exp: 'Correct master key', got: SEC.KEY_FAILS + ' wrong attempts in a row' }]), Score: 100, Until: adm ? 0 : now + mins * 60000, AdminOnly: adm ? '1' : '', Strikes: strikes, By: 'sentinel' });
    secEvent_(code, 'key_lock', 'high', 'strike ' + strikes + (adm ? ' (admin only)' : ' ' + mins + 'min') + ' ip=' + (fp && fp.ip));
    secNotify_(code, 'Master key locked', 'Three wrong master keys. ' + (adm ? 'Admin must release.' : 'Locked for ' + mins + ' minutes.'), true);
    secSave_(code, o);
    throw secErr_(secActive_(code, (fp && fp.d) || '').filter(function (x) { return x.scope === 'account'; })[0]);
  }
  secSave_(code, o); secEvent_(code, 'key_fail', 'medium', 'ip=' + (fp && fp.ip));
  const left = SEC.KEY_FAILS - o.kf, e = fail_('KEY', 'Wrong master key (' + left + ' attempt' + (left === 1 ? '' : 's') + ' left before a lock).');
  e.sec = view ? secView_(view) : null; throw e;
}

/* ---------- actions ---------- */
function secStatus_(p, s) {
  const fp = p.fp || null, dev = (fp && fp.d) || '', tmp = secTempUntil_(s.code, dev);
  if (tmp) { const o0 = secProf_(s.code); return { keySet: !!o0.kh, learning: o0.p.n < SEC.LEARN, learned: o0.p.n, devices: Object.keys(o0.p.devs).length, usual: secUsual_(o0.p), lock: null, temp: tmp, admin: isAdmin_(s) }; }
  try { if (!secActive_(s.code, dev).length) secEval_(s.code, s.role, fp, 'status', 0); } catch (e) { if (e.code) throw e; }
  const o = secProf_(s.code), act = secActive_(s.code, dev), us = secUsual_(o.p);
  return { keySet: !!o.kh, learning: o.p.n < SEC.LEARN, learned: o.p.n, devices: Object.keys(o.p.devs).length, usual: us, lock: act.length ? secView_(act[0]) : null, admin: isAdmin_(s) };
}
function secSetKey_(p, s) {
  const key = String(p.key || ''), u = findUser_(s.code);
  if (!u) throw fail_('AUTH', 'Account not found.');
  if (!/^\d{6}$/.test(key)) throw fail_('BAD', 'Master key must be exactly 6 digits.');
  if (secWeakKey_(key)) throw fail_('BAD', 'That key is too easy to guess. Avoid repeats and sequences.');
  checkPin_(u, p.pin);
  const o = secProf_(s.code);
  if (o.kh) secCheckKey_(o, s.code, p.fp, p.old, null);
  o.ks = Utilities.getUuid().replace(/-/g, '').slice(0, 12); o.kh = secHashKey_(o.ks, key); o.kf = 0;
  if (!Object.keys(o.p.devs).length) { secLearn_(o, p.fp, false, true); o.p.n = Math.max(o.p.n, 1); }
  secSave_(s.code, o);
  secEvent_(s.code, 'key_set', 'info', 'master key saved on ' + (p.fp && p.fp.dn)); audit_(s.code, 'master_key_set', '');
  return { keySet: true };
}
function secUnlock_(p, s) {
  const fp = p.fp || null, dev = (fp && fp.d) || '', key = String(p.key || ''), now = Date.now();
  const act = secActive_(s.code, dev);
  if (!act.length) return { unlocked: true };
  if (act.some(function (x) { return x.adm; })) throw secErr_(act.filter(function (x) { return x.adm; })[0]);
  const waits = act.filter(function (x) { return !x.ask && x.until > now; });
  if (waits.length) throw secErr_(waits[0]);
  const o = secProf_(s.code);
  if (!o.kh) throw fail_('BAD', 'No master key is set. Ask an admin to unlock this account.');
  secCheckKey_(o, s.code, fp, key, act[0]);
  const wasAsk = act.some(function (x) { return x.ask; });
  secLearn_(o, fp, false, true); secSave_(s.code, o);        // identity proven: this device joins the known list
  secClear_(s.code, dev);
  secEvent_(s.code, wasAsk ? 'device_added' : 'unlocked', 'info', 'master key accepted on ' + (fp && fp.dn) + ' ip=' + (fp && fp.ip));
  if (wasAsk) secNotify_(s.code, 'Device added', (fp && fp.dn) + ' was added to the known devices. High-risk actions stay blocked on it for ' + secCfg_(s.code, s.role).cool + 'h.', false);
  audit_(s.code, wasAsk ? 'sec_device_add' : 'sec_unlock', fp && fp.dn);
  return { unlocked: true };
}
function secDeny_(p, s) {            // "This isn't me": reject the new device, kill this session, alert admins
  const fp = p.fp || null, dev = (fp && fp.d) || '', act = secActive_(s.code, dev).filter(function (x) { return x.ask; });
  if (!act.length) return {};
  secEscalate_(s.code, act[0], 'The account owner rejected this device', 'device_denied');
  try {
    const token = String(p.token || ''), rows = table_('Sessions').filter(function (r) { return r.Token === token; }).map(function (r) { return r._row; });
    deleteRows_('Sessions', rows); CacheService.getScriptCache().remove('s:' + token);
  } catch (e) {}
  return {};
}
function secBeat_(p, s) {            // every few minutes: keeps learning behaviour + usage while the person is verified
  const o = secProf_(s.code), fp = p.fp || null; if (!o.kh || !fp || !o.p.devs[fp.d]) return {};
  const R = secScore_(o, fp, 0, false);
  if (secSum_(R) < 20) { secLearn_(o, fp, true, true); secSave_(s.code, o); }
  return {};
}
function secDevices_(p, s) {
  const o = secProf_(s.code), fp = p.fp || {}, us = secUsual_(o.p); let tot = 0;
  Object.keys(o.p.devs).forEach(function (k) { tot += o.p.devs[k].u || 1; });
  return { cool: secCfg_(s.code, s.role).cool, devices: Object.keys(o.p.devs).map(function (k) { const d = o.p.devs[k]; return { id: k, dn: d.dn, dt: d.dt, sp: d.sp || null, first: d.first, last: d.last, pct: Math.round(100 * (d.u || 1) / Math.max(tot, 1)), primary: !!us && us.id === k, current: k === fp.d }; }).sort(function (a, b) { return b.pct - a.pct; }) };
}
function secDeviceRemove_(p, s) {
  const o = secProf_(s.code), id = String(p.id || ''), fp = p.fp || {};
  if (!o.p.devs[id]) throw fail_('BAD', 'Device not found.');
  if (id === fp.d) throw fail_('BAD', 'You cannot remove the device you are using. Sign out instead.');
  secCheckKey_(o, s.code, fp, p.key, null);
  const dn = o.p.devs[id].dn; delete o.p.devs[id]; secSave_(s.code, o);
  secEvent_(s.code, 'device_removed', 'medium', dn + ' removed from known devices'); audit_(s.code, 'sec_device_remove', dn);
  return {};
}
function secAdminList_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const locks = {}, now = Date.now();
  table_('SecLocks').forEach(function (r) { if (r.Status === 'on' || r.Status === 'ask') (locks[norm_(r.StaffCode)] = locks[norm_(r.StaffCode)] || []).push({ ask: r.Status === 'ask', scope: r.Scope, why: r.Reason, until: +r.Until > now ? +r.Until : 0, adm: r.AdminOnly === '1', score: +r.Score, at: +r.At, by: r.By }); });
  const prof = {}; table_('SecProfiles').forEach(function (r) {
    const pr = secJson_(r.Profile, secNewProf_()), us = secUsual_(pr.devs ? pr : secNewProf_());
    prof[norm_(r.StaffCode)] = { keySet: !!r.KeyHash, learned: pr.n || 0, fails: +r.KeyFails || 0, devices: Object.keys(pr.devs || {}).map(function (k) { return { id: k, dn: pr.devs[k].dn, last: pr.devs[k].last, primary: !!us && us.id === k }; }) };
  });
  return {
    users: table_('Users').map(function (u) { const c = norm_(u.StaffCode); return { code: c, name: u.Name, status: u.Status, sec: prof[c] || { keySet: false, learned: 0, fails: 0, devices: [] }, locks: locks[c] || [] }; }),
    events: tail_('SecEvents', 80).reverse().map(function (e) { return { t: e.Time, c: e.StaffCode, k: e.Kind, v: e.Severity, d: e.Detail }; })
  };
}
function secAdminLock_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const code = norm_(p.code), mins = Math.max(0, Math.min(10080, +p.minutes || 0));
  if (!findUser_(code)) throw fail_('BAD', 'Unknown staff code.');
  secSetLock_(code, 'account', '', { Reason: 'Locked by administrator ' + s.code + (p.reason ? ': ' + str_(p.reason, 120) : ''), Details: JSON.stringify([{ k: 'admin', pts: 0, exp: 'Normal access', got: 'Manual lock by ' + s.code }]), Score: 100, Until: mins ? Date.now() + mins * 60000 : 0, AdminOnly: mins ? '' : '1', By: s.code });
  secEvent_(code, 'admin_lock', 'high', s.code + (mins ? ' for ' + mins + ' min' : ' until released')); audit_(s.code, 'sec_admin_lock', code);
  return {};
}
function secAdminUnlock_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const code = norm_(p.code); secClear_(code, '');
  const o = secProf_(code); o.kf = 0; if (o.row) secSave_(code, o);
  secEvent_(code, 'admin_unlock', 'info', s.code); audit_(s.code, 'sec_admin_unlock', code);
  return {};
}
function secAdminResetKey_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const code = norm_(p.code), o = secProf_(code);
  o.kh = ''; o.ks = ''; o.kf = 0; o.p = secNewProf_(); secSave_(code, o); secClear_(code, '');
  secEvent_(code, 'key_reset', 'high', 'by ' + s.code + ': profile wiped, user must set a new master key'); audit_(s.code, 'sec_key_reset', code);
  return {};
}
function secAdminDevDel_(p, s) {
  if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.');
  const code = norm_(p.code), o = secProf_(code), id = String(p.id || '');
  if (!o.p.devs[id]) throw fail_('BAD', 'Device not found.');
  const dn = o.p.devs[id].dn; delete o.p.devs[id]; secSave_(code, o);
  secEvent_(code, 'device_revoked', 'high', dn + ' revoked by ' + s.code); audit_(s.code, 'sec_device_revoke', code + ' ' + dn);
  return {};
}

/* ---------- recovery: force-register this device / temporary use / emergency unlock ---------- */
function secTempUntil_(code, dev) {
  if (!dev) return 0;
  const v = +CacheService.getScriptCache().get('tmp:' + code + ':' + dev) || 0;
  return v > Date.now() ? v : 0;
}
// "Stuck? Register this device": PIN + master key prove identity, the device joins the known list,
// and the system re-learns this person's habits (network, place, hours, typing, clicking) from scratch on it.
function secRegister_(p, s) {
  const fp = p.fp || null;
  if (!fp || !fp.d) throw fail_('NOFP', 'Device signature missing. Close and reopen the ASAX app, then try again.');
  const u = findUser_(s.code); if (!u) throw fail_('AUTH', 'Account not found.');
  checkPin_(u, p.pin);
  const now = Date.now(), dev = fp.d, act = secActive_(s.code, dev);
  const adm = act.filter(function (x) { return x.adm; })[0]; if (adm) throw secErr_(adm);
  const wait = act.filter(function (x) { return !x.ask && x.until > now; })[0]; if (wait) throw secErr_(wait);
  const o = secProf_(s.code);
  if (o.kh) secCheckKey_(o, s.code, fp, p.key, act[0] || null);
  const keep = o.p.devs;
  o.p = secNewProf_(); o.p.devs = keep;
  secLearn_(o, fp, false, true);
  o.p.n = 0;                                   // learning restarts: until it finishes only the device rule is enforced
  secSave_(s.code, o); secClear_(s.code, dev);
  secEvent_(s.code, 'device_registered', 'medium', 'force-registered ' + (fp.dn || '') + ' ip=' + (fp.ip || '') + ' (profile re-learning)');
  secNotify_(s.code, 'Device registered', (fp.dn || 'A device') + ' was force-registered with PIN' + (o.kh ? ' + master key' : '') + '.', true);
  audit_(s.code, 'sec_device_register', fp.dn);
  return { registered: true, keySet: !!o.kh };
}
// Temporary use: PIN only, 30 minutes, normal screens work, money / PIN / passkey / admin actions stay blocked.
function secTemp_(p, s) {
  const fp = p.fp || null;
  if (!fp || !fp.d) throw fail_('NOFP', 'Device signature missing. Close and reopen the ASAX app, then try again.');
  const u = findUser_(s.code); if (!u) throw fail_('AUTH', 'Account not found.');
  checkPin_(u, p.pin);
  const now = Date.now(), act = secActive_(s.code, fp.d);
  const adm = act.filter(function (x) { return x.adm; })[0]; if (adm) throw secErr_(adm);
  const wait = act.filter(function (x) { return !x.ask && x.until > now; })[0]; if (wait) throw secErr_(wait);
  const c = CacheService.getScriptCache();
  if (c.get('tmpr:' + s.code)) throw fail_('BAD', 'Temporary access was used in the last hour. Register this device instead, or try again later.');
  const until = now + 30 * 60000;
  c.put('tmp:' + s.code + ':' + fp.d, String(until), 1800); c.put('tmpr:' + s.code, '1', 3600);
  secEvent_(s.code, 'temp_access', 'high', '30 min on ' + (fp.dn || '') + ' ip=' + (fp.ip || ''));
  secNotify_(s.code, 'Temporary access used', (fp.dn || 'A device') + ' got 30 minutes of limited access (PIN only).', true);
  return { until: until };
}
// Run this from the Apps Script editor if you are ever locked out:  secEmergencyUnlock()  or  secEmergencyUnlock('STAFFCODE')
function secEmergencyUnlock(code) {
  const c = CacheService.getScriptCache(); code = code ? norm_(code) : '';
  table_('SecLocks').forEach(function (r) {
    if (r.Status && (!code || norm_(r.StaffCode) === code)) { r.Status = ''; r.Strikes = 0; putRow_('SecLocks', r._row, r); }
    c.remove('sl:' + norm_(r.StaffCode));
  });
  table_('SecProfiles').forEach(function (r) {
    if (!code || norm_(r.StaffCode) === code) { r.KeyFails = 0; putRow_('SecProfiles', r._row, r); }
    c.remove('sp:' + norm_(r.StaffCode));
  });
  Logger.log('Sentinel: locks cleared ' + (code ? 'for ' + code : 'for everyone'));
}

/* ============================== ASAX PROFILER (v2.3.0) ====================
 * Learns who each person is and how they use the system: devices, networks, places, hours, modules, tabs,
 * and a finance audit. Collected passively from every signed-in request (Sentinel fingerprint) + the app's
 * profBeat. ONLY CEO/Admin can read it (profAdmin*), and every view is written to the AuditLog.
 * A snapshot is saved daily (trigger) or on demand, listing exactly what was ADDED since the last one.
 * Run setupProfiler() once after pasting this version.
 * ========================================================================== */
const PROF = { MAX_DWELL: 300000, FLUSH: 120000, TZ_OFF: 3 };   // EAT = UTC+3
const DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

function profMod_(a) {
  if (/^(poll|pull|ping|secBeat|profBeat|engineBeat|engineSync|kvGet|kvSet|lookup|updateStatus|logout|appVersion|prof)/.test(a)) return '';
  if (/^(topup|transfer|stk|initiate_payment|check_status|b2c_payment|withdraw|econ)/.test(a)) return 'Money';
  if (/^(trade|omni)/.test(a)) return 'Trading';
  if (/^mail/.test(a)) return 'Mail';
  if (a === 'chatSend') return 'Chat';
  if (/^(fin|pay|run|appr)/.test(a)) return 'Payroll & Approvals';
  if (/^(sec|passkey|changePin|verifyPin)/.test(a)) return 'Security';
  if (/^(eng|user)/.test(a)) return 'Admin & Engine';
  if (/^(notif|rem)/.test(a)) return 'Alerts & Reminders';
  if (/^news/.test(a)) return 'News';
  return 'Other';
}
function profNew_() { const z = function (n) { const a = []; for (let i = 0; i < n; i++) a.push(0); return a; }; return { v: 1, first: 0, last: 0, n: 0, mins: 0, saved: 0, _r: 0, hr: z(24), dw: z(7), dev: {}, net: {}, geo: {}, tz: {}, lg: {}, act: {}, mod: {}, tab: {} }; }
function profEnsure_() {
  const c = CacheService.getScriptCache(); if (c.get('pf_ok')) return;
  ['Profiles', 'ProfileDaily'].forEach(function (n) { if (!ss_().getSheetByName(n)) ensureSheet_(ss_(), n); });
  c.put('pf_ok', '1', 21600);
}
function profLoad_(code) {
  const h = CacheService.getScriptCache().get('pf:' + code); if (h) return profSeen_(code, JSON.parse(h));
  let P = null;
  try { const rows = table_('Profiles'); for (let i = 0; i < rows.length; i++) if (norm_(rows[i].StaffCode) === code) { P = secJson_(rows[i].Json, null); if (P) P._r = rows[i]._row; break; } } catch (e) {}
  return profSeen_(code, P || profNew_());
}
function profSeen_(code, P) {   // background polling only moves 'last seen', never the counters
  const pl = +CacheService.getScriptCache().get('pl:' + code) || 0; if (pl > (P.last || 0)) P.last = pl; return P;
}
function profLocked_(ms, fn) {   // read-modify-write under the script lock so two requests cannot overwrite each other
  const lk = LockService.getScriptLock(), had = lk.hasLock();
  if (!had && !lk.tryLock(ms)) return false;
  try { fn(); return true; } finally { if (!had) lk.releaseLock(); }
}
function profSave_(code, P, force) {
  const now = Date.now();
  if (force || now - P.saved >= PROF.FLUSH) {
    P.saved = now; profEnsure_();
    const row = { StaffCode: code, Json: JSON.stringify(P), UpdatedAt: now };
    if (P._r) putRow_('Profiles', P._r, row); else { addRow_('Profiles', row); P._r = sh_('Profiles').getLastRow(); }
  }
  CacheService.getScriptCache().put('pf:' + code, JSON.stringify(P), 21600);
}
function profCap_(o, max) {
  const ks = Object.keys(o); if (ks.length <= max) return;
  const w = function (k) { return (o[k].min || 0) * 1000 + (o[k].n || 0); }; ks.sort(function (a, b) { return w(a) - w(b); }); delete o[ks[0]];
}
// shared by touch + beat: updates device / network / place / language entries. m = real foreground minutes to credit.
function profEnt_(P, fp, now, m, cnt) {
  let fresh = false;
  if (fp.d) {
    let d = P.dev[fp.d]; if (!d) { fresh = true; d = P.dev[fp.d] = { first: now, n: 0, min: 0 }; profCap_(P.dev, 12); }
    d.dn = str_(fp.dn, 60) || d.dn; d.dt = str_(fp.dt, 10) || d.dt; d.sp = secSpec_(fp); d.last = now; if (cnt) d.n++; d.min = Math.round((d.min + m) * 1000) / 1000;
  }
  if (fp.ip) {
    const k = String(fp.ip).replace(/[^0-9a-fA-F:.]/g, '').slice(0, 45); let n = P.net[k];
    if (!n) { fresh = true; n = P.net[k] = { first: now, n: 0, min: 0 }; profCap_(P.net, 25); }
    n.cc = str_(fp.cc, 4) || n.cc; n.rg = str_(fp.rg, 40) || n.rg; n.last = now; if (cnt) n.n++; n.min = Math.round((n.min + m) * 1000) / 1000;
  }
  if (secHasLL_(fp)) {
    const la = Math.round(+fp.la * 100) / 100, lo = Math.round(+fp.lo * 100) / 100, k = la + ',' + lo; let g = P.geo[k];
    if (!g) { fresh = true; g = P.geo[k] = { la: la, lo: lo, first: now, n: 0, min: 0 }; profCap_(P.geo, 40); }
    g.cc = str_(fp.cc, 4) || g.cc; g.rg = str_(fp.rg, 40) || g.rg; g.last = now; if (cnt) g.n++; g.min = Math.round((g.min + m) * 1000) / 1000;
  }
  if (fp.tz) P.tz[str_(fp.tz, 40)] = now; if (fp.lg) P.lg[str_(fp.lg, 12)] = now;
  return fresh;
}
// every signed-in request. Background polling (poll, pull, heartbeats) only refreshes "last seen" and is NEVER counted as use.
function profTouch_(s, b, a) {
  try {
    const now = Date.now(), mod = profMod_(a);
    if (!mod) { CacheService.getScriptCache().put('pl:' + s.code, String(now), 21600); return; }
    profLocked_(1500, function () {
      const P = profLoad_(s.code); let fresh = false;
      if (!P.first) { P.first = now; fresh = true; }
      P.last = now; P.n++;
      if (profEnt_(P, b.fp || {}, now, 0, true)) fresh = true;
      P.act[a] = (P.act[a] || 0) + 1; const o = P.mod[mod] || (P.mod[mod] = { n: 0, min: 0 }); o.n++;
      profSave_(s.code, P, fresh);
    });
  } catch (e) { /* profiling must never break a request */ }
}
// the app reports REAL foreground time (tab in front, visible) once a minute: this is the only source of active minutes
function profBeat_(p, s) {
  const tabs = p.tabs || {}, vis = p.vis || {}, fp = p.fp || {}, nt = p.nt || {}, live = p.live || null;
  profLocked_(3000, function () {
    const P = profLoad_(s.code), now = Date.now(); let ms = 0;
    Object.keys(tabs).slice(0, 40).forEach(function (k) {
      const id = String(k).replace(/[^\w-]/g, '').slice(0, 30); if (!id) return;
      const v = Math.max(0, Math.min(+tabs[k] || 0, 600000)); ms += v;
      const t = P.tab[id] || (P.tab[id] = { s: 0, v: 0 }); t.s += Math.round(v / 1000); t.v += Math.min(+vis[k] || 0, 200);
    });
    const fm = Math.min(ms, 600000) / 60000, eat = new Date(now + PROF.TZ_OFF * 3600000);
    if (fm > 0) { P.mins = Math.round((P.mins + fm) * 1000) / 1000; P.hr[eat.getUTCHours()] += fm; P.dw[eat.getUTCDay()] += fm; }
    const fresh = profEnt_(P, fp, now, fm, false);
    if (fp.ip && nt.t) { const n = P.net[String(fp.ip).replace(/[^0-9a-fA-F:.]/g, '').slice(0, 45)]; if (n) n.nt = str_(nt.t, 12) + (nt.rtt ? ' ' + (+nt.rtt | 0) + 'ms' : ''); }
    profLiveTouch_(P, s.code, live, now);   // no-ops unless this person has consented
    P.last = now; profSave_(s.code, P, fresh);
  });
  return {};
}

/* ---------- finance audit (derived from the sheets at read time) ---------- */
function profTs_(v) { return v instanceof Date ? v.getTime() : (+v || 0); }
function profFinance_(code) {
  const IN = /^(deposit|in)$/, OUT = /^(send|withdraw)$/, now = Date.now();
  const tx = table_('Transactions').filter(function (r) { return norm_(r.StaffCode) === code; });
  let inf = 0, out = 0, fails = 0, night = 0, out30 = 0, big = null; const mo = {}, meth = {}, pay = {}, src = {}, hrO = [], dwO = [], amts = [];
  for (let i = 0; i < 24; i++) hrO.push(0); for (let i = 0; i < 7; i++) dwO.push(0);
  tx.forEach(function (r) {
    if (/fail|cancel|reject|declin/i.test(r.Status || '')) { fails++; return; }
    const a = +r.AmountKES || +r.Amount || 0, t = profTs_(r.Timestamp), e = new Date(t + PROF.TZ_OFF * 3600000), ym = e.toISOString().slice(0, 7), nm = str_(r.Counterparty || 'Unknown', 60);
    const M = mo[ym] || (mo[ym] = { m: ym, i: 0, o: 0 }), me = meth[r.Method || 'other'] || (meth[r.Method || 'other'] = { k: r.Method || 'other', n: 0, a: 0 });
    me.n++; me.a += a;
    if (IN.test(r.Mode)) { inf += a; M.i += a; const x = src[nm] || (src[nm] = { k: nm, n: 0, a: 0 }); x.n++; x.a += a; }
    else if (OUT.test(r.Mode)) {
      out += a; M.o += a; amts.push(a); const x = pay[nm] || (pay[nm] = { k: nm, n: 0, a: 0 }); x.n++; x.a += a;
      hrO[e.getUTCHours()] += a; dwO[e.getUTCDay()] += a; if (e.getUTCHours() >= 22 || e.getUTCHours() < 5) night += a; if (now - t < 30 * 86400000) out30 += a;
      if (!big || a > big.a) big = { a: a, to: nm, at: t };
    }
  });
  const top = function (o, n) { return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.a - a.a; }).slice(0, n).map(function (x) { return { k: x.k, n: x.n, a: Math.round(x.a) }; }); };
  amts.sort(function (a, b) { return a - b; });
  const acct = getAcct_(code), bal = acct ? +acct.Balance : 0, burn = out30 / 30;
  let tr = { n: 0, open: 0, wins: 0, closed: 0, pnl: 0, lev: 0, sym: {} };
  try { table_('Trades').forEach(function (r) { if (norm_(r.StaffCode) !== code) return; tr.n++; tr.lev += +r.Lev || 1; if (/open/i.test(r.Status)) tr.open++; else { tr.closed++; const p = +r.PnL || 0; tr.pnl += p; if (p > 0) tr.wins++; const y = tr.sym[r.Symbol] || (tr.sym[r.Symbol] = { k: r.Symbol, n: 0, a: 0 }); y.n++; y.a += p; } }); } catch (e) {}
  let stk = { principal: 0, accrued: 0 };
  try { table_('Stakes').forEach(function (r) { if (norm_(r.StaffCode) === code && !/closed|ended|done/i.test(r.Status || '')) { stk.principal += +r.Principal || 0; stk.accrued += +r.Accrued || 0; } }); } catch (e) {}
  const peakD = dwO.indexOf(Math.max.apply(null, dwO)), peakH = hrO.indexOf(Math.max.apply(null, hrO)), pm = top(meth, 6), pp = top(pay, 6), H = [];
  if (amts.length) H.push({ tone: 'info', t: 'Spends most on ' + DOW[peakD] + 's, peaking around ' + (peakH < 10 ? '0' : '') + peakH + ':00 EAT.' });
  if (pm.length && tx.length) H.push({ tone: 'info', t: 'Prefers ' + pm[0].k + ' (' + Math.round(100 * pm[0].n / Math.max(1, tx.length - fails)) + '% of movements).' });
  if (inf > 0) { const sr = Math.round(100 * (inf - out) / inf); H.push({ tone: sr >= 20 ? 'good' : sr < 0 ? 'warn' : 'info', t: sr >= 0 ? 'Retains ' + sr + '% of everything received.' : 'Outflows exceed inflows by ' + Math.abs(sr) + '%.' }); }
  if (out > 0 && night / out > .2) H.push({ tone: 'warn', t: Math.round(100 * night / out) + '% of spending happens between 22:00 and 05:00.' });
  if (pp.length && out > 0 && pp[0].a / out > .5) H.push({ tone: 'warn', t: 'Spending is concentrated: ' + Math.round(100 * pp[0].a / out) + '% goes to ' + pp[0].k + '.' });
  const rec = Object.keys(pay).filter(function (k) { return pay[k].n >= 3; }); if (rec.length) H.push({ tone: 'info', t: 'Recurring payees: ' + rec.slice(0, 4).join(', ') + '.' });
  if (burn > 0 && bal > 0) H.push({ tone: bal / burn < 30 ? 'warn' : 'good', t: 'At the 30-day burn of KES ' + Math.round(burn).toLocaleString() + '/day, the balance lasts about ' + Math.round(bal / burn) + ' days.' });
  if (tr.closed) H.push({ tone: tr.pnl >= 0 ? 'good' : 'warn', t: 'Trading: ' + Math.round(100 * tr.wins / tr.closed) + '% win rate over ' + tr.closed + ' closed trades, average leverage ' + (tr.lev / Math.max(1, tr.n)).toFixed(1) + 'x.' });
  if (tx.length > 4 && fails / tx.length > .08) H.push({ tone: 'warn', t: Math.round(100 * fails / tx.length) + '% of attempted transactions failed.' });
  const months = Object.keys(mo).sort().slice(-12).map(function (k) { return { m: k, i: Math.round(mo[k].i), o: Math.round(mo[k].o) }; });
  return { inflow: Math.round(inf), outflow: Math.round(out), net: Math.round(inf - out), count: tx.length, failed: fails, balance: Math.round(bal), burn: Math.round(burn),
    avgOut: amts.length ? Math.round(out / amts.length) : 0, medOut: amts.length ? Math.round(amts[amts.length >> 1]) : 0, largest: big, months: months, methods: pm, payees: pp, sources: top(src, 5), hrOut: hrO.map(Math.round), dwOut: dwO.map(Math.round),
    stake: { principal: Math.round(stk.principal), accrued: Math.round(stk.accrued) },
    trades: { n: tr.n, open: tr.open, closed: tr.closed, winRate: tr.closed ? Math.round(100 * tr.wins / tr.closed) : null, pnl: Math.round(tr.pnl), avgLev: tr.n ? +(tr.lev / tr.n).toFixed(1) : 0, best: top(tr.sym, 1)[0] || null },
    habits: H };
}

/* ---------- full dossier ---------- */
function profDossier_(code) {
  const u = findUser_(code); if (!u) throw fail_('BAD', 'Unknown staff code.');
  const P = profLoad_(code), r1 = function (x) { return Math.round(x * 10) / 10; }, via = {};
  const ses = table_('Sessions').filter(function (r) { return norm_(r.StaffCode) === code; }); ses.forEach(function (r) { via[r.Via || 'pin'] = (via[r.Via || 'pin'] || 0) + 1; });
  let sec = []; try { sec = table_('SecEvents').filter(function (r) { return norm_(r.StaffCode) === code; }).slice(-12).reverse().map(function (r) { return { t: profTs_(r.Time), k: r.Kind, sv: r.Severity, d: r.Detail }; }); } catch (e) {}
  const tot = function (o) { let t = 0; Object.keys(o).forEach(function (k) { t += o[k].min || 0; }); return t || 1; };
  const lst = function (o, f) { const T = tot(o); return Object.keys(o).map(function (k) { return f(k, o[k], Math.round(100 * (o[k].min || 0) / T)); }).sort(function (a, b) { return b.min - a.min; }); };
  const places = lst(P.geo, function (k, g, pct) { return { key: k, la: g.la, lo: g.lo, cc: g.cc || '', rg: g.rg || '', min: r1(g.min), n: g.n, first: g.first, last: g.last, pct: pct }; });
  return {
    id: { code: code, name: u.Name, roles: rolesOf_(u), status: u.Status, created: profTs_(u.CreatedAt), lastLogin: profTs_(u.LastLogin), first: P.first, last: P.last, requests: P.n, minutes: Math.round(P.mins), sessions: ses.length, via: via, tz: Object.keys(P.tz), lg: Object.keys(P.lg), confidence: Math.round(100 * (1 - Math.exp(-P.n / 150))) },
    devices: lst(P.dev, function (k, d, pct) { return { id: k, dn: d.dn, dt: d.dt, sp: d.sp || {}, first: d.first, last: d.last, n: d.n, min: r1(d.min), pct: pct }; }),
    networks: lst(P.net, function (k, n, pct) { return { ip: k, cc: n.cc || '', rg: n.rg || '', nt: n.nt || '', first: n.first, last: n.last, n: n.n, min: r1(n.min), pct: pct }; }),
    places: places,
    rhythm: { hr: P.hr.map(r1), dw: P.dw.map(r1) },
    systems: { mods: Object.keys(P.mod).map(function (k) { return { k: k, n: P.mod[k].n, min: r1(P.mod[k].min) }; }).sort(function (a, b) { return b.n - a.n; }),
      tabs: Object.keys(P.tab).map(function (k) { return { k: k, s: P.tab[k].s, v: P.tab[k].v }; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 14),
      acts: Object.keys(P.act).map(function (k) { return { k: k, n: P.act[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 14) },
    finance: profFinance_(code), security: sec
  };
}

/* ---------- snapshots: "what was added" ---------- */
function profSnap_(D) {
  const s = { dev: {}, net: {}, geo: {}, mod: [], tab: [], pay: [], met: { req: D.id.requests, min: D.id.minutes, tx: D.finance.count, inn: D.finance.inflow, out: D.finance.outflow, tr: D.finance.trades.n, pnl: D.finance.trades.pnl, bal: D.finance.balance, ses: D.id.sessions } };
  D.devices.forEach(function (d) { s.dev[d.id] = d.dn; }); D.networks.forEach(function (n) { s.net[n.ip] = (n.rg ? n.rg + ' ' : '') + n.cc; });
  D.places.forEach(function (g) { s.geo[g.key] = (g.rg ? g.rg + ', ' : '') + g.cc; });
  s.mod = D.systems.mods.map(function (m) { return m.k; }); s.tab = D.systems.tabs.map(function (t) { return t.k; }); s.pay = D.finance.payees.map(function (p) { return p.k; });
  return s;
}
function profDiff_(prev, cur) {
  const A = [];
  if (!prev) return [{ k: 'baseline', t: 'Profile baseline captured', v: cur.met.req + ' requests · ' + Object.keys(cur.dev).length + ' device(s) · ' + Object.keys(cur.geo).length + ' place(s)' }];
  Object.keys(cur.dev).forEach(function (k) { if (!(k in prev.dev)) A.push({ k: 'device', t: 'New device', v: cur.dev[k] || k }); });
  Object.keys(cur.net).forEach(function (k) { if (!(k in prev.net)) A.push({ k: 'network', t: 'New network', v: k + (cur.net[k] ? ' · ' + cur.net[k] : '') }); });
  Object.keys(cur.geo).forEach(function (k) { if (!(k in prev.geo)) A.push({ k: 'place', t: 'New place', v: (cur.geo[k] || 'Unknown') + ' (' + k + ')' }); });
  cur.mod.forEach(function (k) { if (prev.mod.indexOf(k) < 0) A.push({ k: 'module', t: 'Started using', v: k }); });
  cur.tab.forEach(function (k) { if (prev.tab.indexOf(k) < 0) A.push({ k: 'tab', t: 'First visit to', v: k }); });
  cur.pay.forEach(function (k) { if (prev.pay.indexOf(k) < 0) A.push({ k: 'payee', t: 'New payee', v: k }); });
  const d = function (a, b) { return (a || 0) - (b || 0); }, m = cur.met, o = prev.met || {}, f = function (n) { return Math.abs(n).toLocaleString(); };
  if (d(m.out, o.out) > 0) A.push({ k: 'metric', t: 'Spent', v: 'KES ' + f(d(m.out, o.out)) });
  if (d(m.inn, o.inn) > 0) A.push({ k: 'metric', t: 'Received', v: 'KES ' + f(d(m.inn, o.inn)) });
  if (d(m.tx, o.tx) > 0) A.push({ k: 'metric', t: 'Transactions', v: '+' + d(m.tx, o.tx) });
  if (d(m.tr, o.tr) > 0) A.push({ k: 'metric', t: 'Trades opened', v: '+' + d(m.tr, o.tr) });
  if (d(m.pnl, o.pnl) !== 0) A.push({ k: 'metric', t: 'Trading P&L', v: (d(m.pnl, o.pnl) > 0 ? '+' : '-') + 'KES ' + f(d(m.pnl, o.pnl)) });
  if (d(m.ses, o.ses) > 0) A.push({ k: 'metric', t: 'Sign-ins', v: '+' + d(m.ses, o.ses) });
  if (d(m.min, o.min) > 0) A.push({ k: 'metric', t: 'Active time', v: '+' + d(m.min, o.min) + ' min' });
  if (d(m.bal, o.bal) !== 0) A.push({ k: 'metric', t: 'Balance moved', v: (d(m.bal, o.bal) > 0 ? '+' : '-') + 'KES ' + f(d(m.bal, o.bal)) });
  return A;
}
function profLastSnap_(code) {
  const rows = table_('ProfileDaily');
  for (let i = rows.length - 1; i >= 0; i--) if (norm_(rows[i].StaffCode) === code) return { row: rows[i], snap: secJson_(rows[i].Snap, null) };
  return null;
}
function profSnapshot_(code, force) {
  profEnsure_();
  const D = profDossier_(code), cur = profSnap_(D), last = profLastSnap_(code), add = profDiff_(last && last.snap, cur);
  if (!add.length && !force) return null;
  const now = Date.now();
  addRow_('ProfileDaily', { Day: Utilities.formatDate(new Date(now), 'Africa/Nairobi', 'yyyy-MM-dd'), StaffCode: code, Added: JSON.stringify(add.length ? add : [{ k: 'none', t: 'No changes', v: 'Nothing new since the last snapshot' }]), Snap: JSON.stringify(cur), CreatedAt: now });
  return add;
}
function profDailyJob() {   // daily trigger: one snapshot per active person
  withLock_(function () { table_('Users').forEach(function (u) { if (u.Status === 'active') { try { profSnapshot_(norm_(u.StaffCode), true); } catch (e) {} } }); });
}
function setupProfiler() {
  profEnsure_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'profDailyJob') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('profDailyJob').timeBased().everyDays(1).atHour(23).nearMinute(50).inTimezone('Africa/Nairobi').create();
  return 'Profiler ready. Daily snapshot at about 23:50 EAT.';
}

/* ---------- admin-only API ---------- */
function profGuard_(s) { if (!isAdmin_(s)) throw fail_('DENIED', 'Admin access required.'); profEnsure_(); }
function profAdminList_(p, s) {
  profGuard_(s);
  const bal = {}; table_('Accounts').forEach(function (a) { bal[norm_(a.StaffCode)] = +a.Balance || 0; });
  const people = table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) {
    const c = norm_(u.StaffCode), P = profLoad_(c), mods = Object.keys(P.mod).sort(function (a, b) { return P.mod[b].n - P.mod[a].n; });
    return { code: c, name: u.Name, roles: rolesOf_(u), last: P.last, requests: P.n, minutes: Math.round(P.mins), devices: Object.keys(P.dev).length, places: Object.keys(P.geo).length, top: mods[0] || '', balance: Math.round(bal[c] || 0), confidence: Math.round(100 * (1 - Math.exp(-P.n / 150))) };
  });
  return { people: people };
}
function profAdminGet_(p, s) {
  profGuard_(s);
  const code = norm_(p.code), D = profDossier_(code), last = profLastSnap_(code);
  const feed = table_('ProfileDaily').filter(function (r) { return norm_(r.StaffCode) === code; }).slice(-40).reverse().map(function (r) { return { day: r.Day, at: profTs_(r.CreatedAt), added: secJson_(r.Added, []) }; });
  audit_(s.code, 'profile_view', code);
  return { dossier: D, feed: feed, live: profDiff_(last && last.snap, profSnap_(D)), lastSnap: last ? profTs_(last.row.CreatedAt) : 0 };
}
function profAdminSnapshot_(p, s) {
  profGuard_(s);
  const codes = p.code === 'all' ? table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) { return norm_(u.StaffCode); }) : [norm_(p.code)];
  let n = 0; codes.forEach(function (c) { if (profSnapshot_(c, true)) n++; });
  audit_(s.code, 'profile_snapshot', codes.join(',')); return { snapshots: n };
}

/* ============================== LIVE PRESENCE / FOLDER (v2.4.0) ============
 * Opt-in only. A person must explicitly agree (profConsentSet_) before any
 * battery / network-type / precise-location data is accepted from their
 * device. If they decline (or never answered), profBeat_ silently drops
 * those fields for them and nothing is stored or shown — this is enforced
 * here on the server, never trusted to the client.
 * The browser has no API to read a WiFi network's name (SSID) — we store
 * the connection type/effective speed the browser reports instead and say
 * so plainly in the admin UI, rather than faking an SSID reading.
 * Folder reads are admin-only (profGuard_) AND require a separate master
 * password (profFolderUnlock_) scoped to this browser session only.
 * ========================================================================== */
function profConsentEnsure_() { if (!ss_().getSheetByName('ProfConsent')) ensureSheet_(ss_(), 'ProfConsent'); }
function profConsentRow_(code) {
  profConsentEnsure_();
  const rows = table_('ProfConsent');
  for (let i = 0; i < rows.length; i++) if (norm_(rows[i].StaffCode) === code) return rows[i];
  return null;
}
function profConsent_(code) {   // 'yes' | 'no' | '' (never answered)
  const r = profConsentRow_(code); return r ? String(r.Consent || '') : '';
}
function profConsentGet_(p, s) {
  const r = profConsentRow_(s.code);
  return { consent: r ? String(r.Consent || '') : '', at: r ? profTs_(r.At) : 0 };
}
function profConsentSet_(p, s) {
  const v = String(p.consent || '') === 'yes' ? 'yes' : 'no';
  profConsentEnsure_();
  const row = { StaffCode: s.code, Consent: v, At: Date.now() };
  const r = profConsentRow_(s.code);
  if (r) putRow_('ProfConsent', r._row, row); else addRow_('ProfConsent', row);
  if (v === 'no') {   // withdrawing consent also clears whatever live data had been collected
    profLocked_(2000, function () { const P = profLoad_(s.code); P.live = null; P.liveLog = []; profSave_(s.code, P, true); });
  }
  audit_(s.code, 'live_consent_' + v, '');
  return { consent: v };
}
// shared helper: true only when this person has actively agreed
function profConsented_(code) { return profConsent_(code) === 'yes'; }

function profFolderGuard_(p, s) {
  profGuard_(s);
  const tok_ = (p.token || ''), ok = tok_ && CacheService.getScriptCache().get('pff:' + tok_);
  if (!ok) throw fail_('FOLDER_LOCKED', 'Enter the folder master password to continue.');
}
// tolerant compare: exact text, trimmed text, or Unicode-normalised text (phones add trailing spaces / composed characters)
function folderMatch_(salt, hash, key) {
  const c = [key, key.trim()]; try { c.push(key.normalize('NFC'), key.trim().normalize('NFC')); } catch (e) {}
  for (let i = 0; i < c.length; i++) if (hashPin_(salt, c[i]) === hash) return true;
  return false;
}
// run from the Apps Script editor if every admin is locked out: clears the folder master password so a new one can be set
function resetFolderKey() {
  const sp = PropertiesService.getScriptProperties(); sp.deleteProperty('FOLDER_KEY_HASH'); sp.deleteProperty('FOLDER_KEY_SALT'); return 'Folder master password cleared. Open the folder and set a new one.';
}
function profFolderUnlock_(p, s) {
  profGuard_(s);
  const key = String(p.key || ''), sp = PropertiesService.getScriptProperties();
  const hash = sp.getProperty('FOLDER_KEY_HASH'), salt = sp.getProperty('FOLDER_KEY_SALT');
  if (!hash || !salt) throw fail_('BAD', 'No folder master password has been set yet. Ask an admin to set one.');
  if (!folderMatch_(salt, hash, key)) {
    secEvent_(s.code, 'folder_key_fail', 'high', 'wrong folder master password'); throw fail_('KEY', 'Wrong master password. If you are sure it is right, use "Reset with my login PIN" on the unlock screen.');
  }
  CacheService.getScriptCache().put('pff:' + (p.token || ''), '1', 1800);   // 30 min, this browser session only
  audit_(s.code, 'folder_unlock', '');
  return { unlocked: true };
}
function profFolderSetKey_(p, s) {   // admin sets/changes the folder master password (requires current one if already set)
  profGuard_(s);
  const sp = PropertiesService.getScriptProperties(), hash = sp.getProperty('FOLDER_KEY_HASH'), key = String(p.key || '');
  if (!/^.{6,}$/.test(key)) throw fail_('BAD', 'Master password must be at least 6 characters.');
  if (hash) {   // changing needs the current master password, OR the admin's own login PIN (recovery)
    const salt0 = sp.getProperty('FOLDER_KEY_SALT'); let ok = !!(salt0 && p.old != null && folderMatch_(salt0, hash, String(p.old)));
    if (!ok && p.pin) { try { checkPin_(findUser_(s.code), String(p.pin)); ok = true; audit_(s.code, 'folder_key_reset_by_pin', ''); } catch (e) { throw fail_('PIN', 'Wrong login PIN.'); } }
    if (!ok) throw fail_('KEY', 'Current master password, or your login PIN, is required to change it.');
  }
  const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  sp.setProperty('FOLDER_KEY_SALT', salt); sp.setProperty('FOLDER_KEY_HASH', hashPin_(salt, key));
  audit_(s.code, 'folder_key_set', '');
  return { set: true };
}

// called from profBeat_ with the consent-gated extras; no-ops entirely if not consented
function profLiveTouch_(P, code, live, now) {
  if (!profConsented_(code) || !live) return;
  const L = {
    t: now,
    batt: live.batt == null ? null : Math.max(0, Math.min(100, Math.round(+live.batt))),
    charging: !!live.charging,
    online: live.online !== false,
    net: live.net ? str_(live.net, 24) : '',          // connection type the browser reports, e.g. "4g", "wifi" — never an SSID
    downlink: live.downlink == null ? null : (+live.downlink || 0),
    lat: live.lat == null ? null : Math.round(+live.lat * 1e5) / 1e5,     // ~1m precision, exact GPS fix
    lon: live.lon == null ? null : Math.round(+live.lon * 1e5) / 1e5,
    acc: live.acc == null ? null : Math.round(+live.acc)
  };
  P.live = L;
  if (!P.liveLog) P.liveLog = [];
  const last = P.liveLog[P.liveLog.length - 1];
  // only append to the folder timeline on a real change, so it doesn't fill up with duplicate heartbeats
  if (!last || last.batt !== L.batt || last.charging !== L.charging || last.online !== L.online || last.net !== L.net ||
      Math.abs((last.lat || 0) - (L.lat || 0)) > 0.0005 || Math.abs((last.lon || 0) - (L.lon || 0)) > 0.0005) {
    P.liveLog.push(L);
    if (P.liveLog.length > 500) P.liveLog.splice(0, P.liveLog.length - 500);
  }
}
function profFolderList_(p, s) {
  profFolderGuard_(p, s);
  const people = table_('Users').filter(function (u) { return u.Status === 'active'; }).map(function (u) {
    const c = norm_(u.StaffCode), P = profLoad_(c), con = profConsent_(c);
    return { code: c, name: u.Name, consent: con, hasLive: !!(con === 'yes' && P.live), lastSeen: P.last };
  });
  return { people: people };
}
function profFolderGet_(p, s) {
  profFolderGuard_(p, s);
  const code = norm_(p.code), con = profConsent_(code);
  if (con !== 'yes') { audit_(s.code, 'folder_view_blocked', code); return { consent: con, blocked: true }; }
  const P = profLoad_(code), u = findUser_(code);
  audit_(s.code, 'folder_view', code);
  return {
    consent: con, code: code, name: u ? u.Name : code,
    live: P.live || null,
    devices: P.dev || {}, networks: P.net || {},
    log: (P.liveLog || []).slice(-200)
  };
}



/* Automatic loan repayment: every earning that lands in a Kian account (daily yield, check-in bonus, trading profit) pays the loan down by the user's auto-repay % */
function loanAutoRepay_(code, gain, src, st0) {
  if (!(gain > 0)) return 0; const P = poolGet_(code); if (!(P.loan > 0) || !(P.auto > 0)) return 0;
  const a = ensureAcct_(code), cut = Math.min(P.loan, round2_(gain * P.auto / 100), a.Balance); if (!(cut > 0)) return 0;
  const st = st0 || econInit_(); setBal_(a, a.Balance - cut); P.loan = round2_(P.loan - cut); P.repaid = round2_(P.repaid + cut);
  led_(st, [{ kind: 'LOANREPAY', from: 'u:' + code, to: 'FUND', amt: cut, memo: 'Auto-repay from ' + src }]);
  addTx_(code, { ref: 'LRP' + Date.now(), mode: 'send', method: 'pool', name: 'Loan auto-repayment (' + src + ')', amount: cut, currency: 'KES', amountKES: cut, status: 'COMPLETED' });
  poolLog_(P, 'Auto-repaid ' + cut + ' KES from ' + src); poolSave_(code, P);
  gFeedAdd_(code, 'repay', 'Loan auto-repaid KES ' + cut + ' from ' + src + ' (' + P.auto + '% of the KES ' + round2_(gain) + ' earned). Still owed: KES ' + P.loan + '.');
  notifyCodes_([code], 'Loan repaid automatically', 'KES ' + cut + ' taken from your ' + src + '. Still owed: KES ' + P.loan + '.'); return cut;
}


/* Company fund desk: the fund trades a slice of its OWN money on the same live signals, so there is always visible activity. Results settle to the ledger.
 * An admin can STOP the desk (deskSet {on:false}) and ACTIVATE it again (deskSet {on:true}). While stopped it keeps watching prices
 * but opens nothing, and any position still open is closed at the current price so the result is booked and nothing is left unmanaged. */
function deskClose_(D, st, sy, pos, price, why) {
  const pnl = round2_(pos.side * (price - pos.entry) / pos.entry * pos.notional); D.pnl = round2_(D.pnl + pnl);
  if (pnl > 0) { D.wins++; led_(st, [{ kind: 'DESK', from: 'MARKET', to: 'FUND', amt: pnl, memo: 'Fund desk gain ' + sy }]); } else if (pnl < 0) { D.losses++; led_(st, [{ kind: 'DESK', from: 'FUND', to: 'MARKET', amt: -pnl, memo: 'Fund desk loss ' + sy }]); }
  gFeedAdd_('Company fund', pnl >= 0 ? 'win' : 'loss', 'Closed ' + (pos.side > 0 ? 'LONG ' : 'SHORT ') + sy + ' @ ' + price + ' (entry ' + pos.entry + ') = ' + (pnl >= 0 ? '+' : '') + pnl + ' KES. ' + why);
  delete D.pos[sy]; return pnl;
}
function deskCycle_(px) {
  const D = jparse_(cfgGet_('pooldesk'), null) || { pos: {}, hist: {}, pnl: 0, ticks: 0, wins: 0, losses: 0 }, st = econInit_();
  const slice = round2_(Math.min(st.fund * 0.02, 200000)), per = slice / POOL.SYMS.length, LEV = 3;
  POOL.SYMS.forEach(function (sy, i) {
    if ((D.hist[sy] || []).length < 12) { if (!POOLSEED) POOLSEED = poolSeed_(); if (POOLSEED[sy] && POOLSEED[sy].length) D.hist[sy] = POOLSEED[sy].slice(-29); }
    const h = D.hist[sy] = (D.hist[sy] || []).concat([px[i]]).slice(-30), sg = poolSig_(h), pos = D.pos[sy], why = poolReason_(h, sg);
    if (D.paused) { if (pos) deskClose_(D, st, sy, pos, px[i], 'Desk is STOPPED: position closed, no new trades.'); return; }   // price history stays warm so trading resumes cleanly
    if (pos && sg !== pos.side) deskClose_(D, st, sy, pos, px[i], 'Signal flipped: ' + why);
    if (!D.pos[sy] && sg !== 0 && per > 0) { D.pos[sy] = { side: sg, entry: px[i], notional: round2_(per * LEV), t: Date.now() }; gFeedAdd_('Company fund', 'open', 'Opened ' + (sg > 0 ? 'LONG ' : 'SHORT ') + sy + ' @ ' + px[i] + ' size KES ' + D.pos[sy].notional + ' of its own money (x' + LEV + '). Why: ' + why); }
  });
  D.ticks++; cfgSet_('pooldesk', JSON.stringify(D)); return D;
}
function deskView_() {
  const D = jparse_(cfgGet_('pooldesk'), null) || { pos: {}, pnl: 0, ticks: 0, wins: 0, losses: 0 };
  return { on: !D.paused, paused: !!D.paused, by: D.by || '', at: D.at || 0, pnl: D.pnl || 0, wins: D.wins || 0, losses: D.losses || 0, open: Object.keys(D.pos || {}).length };
}
/** Admin only. { on: false } stops the company fund's auto-trading, { on: true } activates it again. */
function deskSet_(p, s) {
  needAdmin_(s);
  if (p.on === undefined || p.on === null || p.on === '') throw fail_('BAD', 'Say whether the desk should be on (true) or off (false).');
  const run = p.on === true || p.on === 'true' || p.on === 1 || p.on === '1';
  const D = jparse_(cfgGet_('pooldesk'), null) || { pos: {}, hist: {}, pnl: 0, ticks: 0, wins: 0, losses: 0 };
  if (!!D.paused === !run) return Object.assign(deskView_(), { unchanged: true });   // already in that state
  D.paused = !run; D.by = s.code; D.at = Date.now(); cfgSet_('pooldesk', JSON.stringify(D));
  gFeedAdd_('Company fund', 'desk', run ? 'Desk ACTIVATED by ' + s.code + ': auto-trading resumes on the next price update.' : 'Desk STOPPED by ' + s.code + ': no new trades; open positions are closed at the current price.');
  audit_(s.code, run ? 'deskResume' : 'deskStop', 'open=' + Object.keys(D.pos).length);
  if (!run && Object.keys(D.pos).length) { const px = poolPxNow_(); if (px) deskCycle_(px); }   // no price right now? the next cycle closes them
  bumpVer_();
  return deskView_();
}

/* ---- company-wide trade log + market status (shown in Company Fund) ---- */
function gFeedAdd_(code, kind, text) { const f = jparse_(cfgGet_('pool_feed'), []); f.unshift({ t: Date.now(), who: code, k: kind, x: String(text).slice(0, 230) }); f.length = Math.min(f.length, 110); cfgSet_('pool_feed', JSON.stringify(f)); }
function poolReason_(h, sg) {
  if (h.length < 8) return 'warming up: ' + h.length + '/8 price points collected, no trade yet';
  const a = h.slice(-3).reduce(function (x, y) { return x + y; }, 0) / 3, w = h.slice(-12), b = w.reduce(function (x, y) { return x + y; }, 0) / w.length, sp = ((a / b - 1) * 100).toFixed(4);
  return sg > 0 ? 'short-term average ' + sp + '% above the 12-cycle average, uptrend, so go LONG' : sg < 0 ? 'short-term average ' + sp + '% below the 12-cycle average, downtrend, so go SHORT' : 'spread ' + sp + '% is inside the noise band, trend unclear, staying out';
}
function poolMarket_(px, H) {
  const m = {}; POOL.SYMS.forEach(function (sy, i) { const h = H[sy] || [], a = h.slice(-3).reduce(function (x, y) { return x + y; }, 0) / (Math.min(3, h.length) || 1), w = h.slice(-12), b = w.reduce(function (x, y) { return x + y; }, 0) / (w.length || 1);
    m[sy] = { p: px[i], s3: a, s12: b, sp: b ? (a / b - 1) * 100 : 0, sig: poolSig_(h), n: h.length }; });
  cfgSet_('pool_market', JSON.stringify({ t: Date.now(), m: m, src: POOLSRC })); return m;
}
function poolTickAllInner_(px0) {
  const px = px0 || poolPrices_(), H = {}, keys = [];
  poolCodes_().forEach(function (c) { keys.push(c); });
  const seen = {}; keys.forEach(function (c) { if (seen[c]) return; seen[c] = 1; const P = poolCycle_(c, px); POOL.SYMS.forEach(function (sy) { if (P.hist && P.hist[sy] && P.hist[sy].length > (H[sy] || []).length) H[sy] = P.hist[sy]; }); });
  if (!Object.keys(H).length) POOL.SYMS.forEach(function (sy, i) { H[sy] = [px[i]]; });
  const mk = poolMarket_(px, H);
  try { deskCycle_(px); } catch (e) { gFeedAdd_('Company fund', 'scan', 'Desk error: ' + e.message); }
  gFeedAdd_('SYSTEM', 'scan', 'Market scan: ' + POOL.SYMS.map(function (sy) { const x = mk[sy]; return sy.replace('USDT', '') + ' ' + x.p + ' ' + (x.sig > 0 ? 'UP' : x.sig < 0 ? 'DOWN' : 'FLAT') + ' (' + x.sp.toFixed(4) + '%)'; }).join(' | '));
  POOLSEED = null;
}
function poolFeed_(p, s) {
  need_(['CEO', 'Admin', 'Manager', 'HR', 'Finance', 'Accountant'], s);
  const mk = jparse_(cfgGet_('pool_market'), null);
  let tickErr = '';
  if (poolMasterOn_() && (!mk || Date.now() - mk.t > 45000)) { try { const px = poolPrices_(); withLock_(function () { const m1 = jparse_(cfgGet_('pool_market'), null); if (!m1 || Date.now() - m1.t > 45000) poolTickAllInner_(px); }); cfgSet_('pool_err', ''); } catch (e) { tickErr = String(e.message || e); cfgSet_('pool_err', tickErr); } }
  const m2 = jparse_(cfgGet_('pool_market'), { t: 0, m: {} }), feed = jparse_(cfgGet_('pool_feed'), []);
  let n = 0, cap = 0, pnl = 0, loan = 0, open = 0; const pend = [];
  table_('Config').forEach(function (r) { const k = String(r.Key); if (k.indexOf('pool_') !== 0 || k === 'pool_feed' || k === 'pool_market' || k === 'pool_err') return; const P = jparse_(r.Value, null); if (!P) return; if (P.req && P.req.status === 'pending') pend.push({ code: k.slice(5), amt: P.req.amt, note: P.req.note || '' }); n++; cap += P.cap || 0; pnl += P.pnl || 0; loan += P.loan || 0; open += Object.keys(P.pos || {}).length; });
  const D0 = jparse_(cfgGet_('pooldesk'), { pos: {}, pnl: 0, wins: 0, losses: 0, ticks: 0 });
  return { err: tickErr || cfgGet_('pool_err'), desk: D0, deskInfo: deskView_(), master: poolMasterOn_(), now: Date.now(), pending: pend, market: m2, feed: feed, books: { pools: n, cap: round2_(cap), pnl: round2_(pnl), loan: round2_(loan), open: open }, fund: (econState_() || {}).fund || 0 };
}

/* ===================== TRADING POOL + LOANS + USER AUDIT (v2.4) ===================== */
/* CHANGES (trading pool / awards / desk)
 *  - Auto-trade opt-out: poolSetup {autoOn:false} now closes open positions at the current price and returns the money to the Kian account with the
 *    profit or loss (reply field `settled`, ASAX PAY transaction, notification, pool feed). If the price feed is down it settles on the next tick.
 *  - A round's 20-tick clock no longer restarts on every top-up (a profitable user's round used to never end, so the money never came back).
 *  - Everything the system pays or takes (daily yield / market dip, check-in bonus, weekly dividend, salary, approved expenses, stakes) is now
 *    written to the Transactions sheet, so it shows in ASAX PAY. Pool profit/returns use mode 'in'.
 *  - Company fund desk: deskSet {on:false|true} (admin only) stops / activates the fund's own auto-trading; poolFeed returns deskInfo.
 *  - MASTER SWITCH: poolMaster {on, flatten} (admin) or poolMasterOff()/poolMasterOn()/poolMasterOffAndClose() from the editor pause ALL auto-trading to cut server load;
 *    poolTick no longer holds the script lock while fetching prices (it was locked by the router).
 *  - Fixed: the 'pool_err' note was being treated as a user pool by the minute trigger (created a phantom pool and overwrote the error message).
 */
const POOL = { SYMS: ['BTCUSDT', 'ETHUSDT', 'PAXGUSDT'], SHARE_USER: 0.7, LOAN_FEE: 0.05, LOAN_MAX_PCT: 0.5, LOAN_MIN: 5000, LEV_MAX: 10, FUND_MAX_PCT: 0.2 };
function poolGet_(code) { return jparse_(cfgGet_('pool_' + code), null) || { cap: 0, pnl: 0, pos: {}, hist: {}, wallet: 0, lev: 5, auto: 40, loan: 0, repaid: 0, fees: 0, feed: [], ticks: 0 }; }
function poolSave_(code, P) { cfgSet_('pool_' + code, JSON.stringify(P)); }
function poolLog_(P, msg) { P.feed.unshift({ t: Date.now(), m: msg }); P.feed.length = Math.min(P.feed.length, 40); }
let POOLSEED = null, POOLSRC = '';
const POOL_ALT = { BTCUSDT: { kr: 'XBTUSD', cb: 'BTC-USD', us: 'BTCUSD' }, ETHUSDT: { kr: 'ETHUSD', cb: 'ETH-USD', us: 'ETHUSD' }, PAXGUSDT: { kr: 'PAXGUSD', cb: 'PAXG-USD', us: 'PAXGUSD' } };
function httpJson_(url) { try { const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }); return r.getResponseCode() === 200 ? jparse_(r.getContentText(), null) : null; } catch (e) { return null; } }
/* Binance blocks some Google server regions (HTTP 451), so every price tries Binance, Binance US, Kraken, then Coinbase */
function priceOne_(sy) {
  const A = POOL_ALT[sy]; let j, v;
  j = httpJson_('https://api.binance.com/api/v3/ticker/price?symbol=' + sy); v = j && Number(j.price); if (v > 0) return { p: v, src: 'Binance' };
  j = httpJson_('https://api.binance.us/api/v3/ticker/price?symbol=' + A.us); v = j && Number(j.price); if (v > 0) return { p: v, src: 'Binance US' };
  j = httpJson_('https://api.kraken.com/0/public/Ticker?pair=' + A.kr); if (j && j.result) { const k = Object.keys(j.result)[0]; v = k && Number(j.result[k].c[0]); if (v > 0) return { p: v, src: 'Kraken' }; }
  j = httpJson_('https://api.coinbase.com/v2/prices/' + A.cb + '/spot'); v = j && j.data && Number(j.data.amount); if (v > 0) return { p: v, src: 'Coinbase' };
  return null;
}
function poolPrices_() {
  const cache = CacheService.getScriptCache(), hit = cache.get('pp');
  if (hit) { const o = jparse_(hit, null); if (o && o.px) { POOLSRC = o.src; return o.px; } }
  let got;
  try {   // first choice for all symbols at once; only the ones that fail fall back one by one
    got = UrlFetchApp.fetchAll(POOL.SYMS.map(function (sy) { return { url: 'https://api.binance.com/api/v3/ticker/price?symbol=' + sy, muteHttpExceptions: true }; })).map(function (r) {
      const j = r.getResponseCode() === 200 ? jparse_(r.getContentText(), null) : null, v = j && Number(j.price);
      return v > 0 ? { p: v, src: 'Binance' } : null;
    });
  } catch (e) { got = POOL.SYMS.map(function () { return null; }); }
  got = got.map(function (g0, i) { return g0 || priceOne_(POOL.SYMS[i]); });
  const bad = [];
  got.forEach(function (g1, i) { if (!g1) bad.push(POOL.SYMS[i]); });
  if (bad.length) throw fail_('FEED', 'No live price source reachable for ' + bad.join(', ') + ' (Binance, Binance US, Kraken, Coinbase all failed). In Apps Script: run poolInstallTrigger() once and approve the "connect to an external service" permission, then run poolSelfTest().');
  POOLSRC = got.map(function (g2) { return g2.src; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(' + ');
  const px = got.map(function (g3) { return g3.p; });
  try { cache.put('pp', JSON.stringify({ px: px, src: POOLSRC }), 15); } catch (e) {}
  return px;
}
function poolSeed_() {
  const out = {};
  POOL.SYMS.forEach(function (sy) {
    const A = POOL_ALT[sy]; let c = [], j;
    j = httpJson_('https://api.binance.com/api/v3/klines?symbol=' + sy + '&interval=1m&limit=30'); if (j && j.length) c = j.map(function (x) { return Number(x[4]); });
    if (!c.length) { j = httpJson_('https://api.binance.us/api/v3/klines?symbol=' + A.us + '&interval=1m&limit=30'); if (j && j.length) c = j.map(function (x) { return Number(x[4]); }); }
    if (!c.length) { j = httpJson_('https://api.kraken.com/0/public/OHLC?pair=' + A.kr + '&interval=1'); if (j && j.result) { const k = Object.keys(j.result).filter(function (x) { return x !== 'last'; })[0]; if (k) c = j.result[k].slice(-30).map(function (x) { return Number(x[4]); }); } }
    out[sy] = c.filter(function (x) { return x > 0; });
  });
  return out;
}
function poolView_(code, P, px) {
  const a = getAcct_(code), st = econState_() || {}; let u = 0;
  if (!px) { const mk0 = jparse_(cfgGet_('pool_market'), null); if (mk0 && mk0.m) px = POOL.SYMS.map(function (sy) { return mk0.m[sy] ? mk0.m[sy].p : null; }); if (px && px.indexOf(null) >= 0) px = null; }
  POOL.SYMS.forEach(function (s, i) { const p = P.pos[s]; if (p && px) u += p.side * (px[i] - p.entry) / p.entry * p.notional; });
  return { now: Date.now(), master: poolMasterOn_(), mkt: jparse_(cfgGet_('pool_market'), null), pool: P, kianBal: a ? a.Balance : 0, fund: st.fund || 0, unreal: round2_(u), prices: px || null, live: !!px, loanLimit: Math.max(POOL.LOAN_MIN, (a ? a.Balance : 0) * POOL.LOAN_MAX_PCT) };
}
function poolSig_(h) { if (h.length < 8) return 0; const a = (h.slice(-3).reduce(function (x, y) { return x + y; }, 0)) / 3, w = h.slice(-12), b = w.reduce(function (x, y) { return x + y; }, 0) / w.length; return a > b * 1.00002 ? 1 : a < b * 0.99998 ? -1 : 0; }
/* ===================== MASTER SWITCH FOR ALL AUTO-TRADING =====================
 * One switch that turns the whole trading engine off (every user pool + the company desk) to take load off the server.
 * OFF = the 1-minute trigger returns immediately (no price fetch, no lock, no sheet work), panels stop ticking, nothing new is opened and
 * no money is auto-moved. Positions that are already open stay frozen until it is switched back on (or closed with flatten).
 * It lives in Script Properties, so checking it is instant and needs no lock.
 * You can flip it WITHOUT logging in: run poolMasterOff() / poolMasterOn() / poolMasterOffAndClose() from the Apps Script editor. */
function poolMasterOn_() { try { return PropertiesService.getScriptProperties().getProperty('POOL_MASTER') !== 'off'; } catch (e) { return true; } }
function poolMasterSet_(on, who, flatten) {
  return withLock_(function () {
    const sp = PropertiesService.getScriptProperties();
    if (on) sp.deleteProperty('POOL_MASTER'); else sp.setProperty('POOL_MASTER', 'off');
    gFeedAdd_('SYSTEM', 'desk', on ? 'AUTO-TRADING SWITCHED ON by ' + who + ': pools and the company desk resume on the next price update.' : 'AUTO-TRADING SWITCHED OFF by ' + who + ': all pools and the company desk are paused.' + (flatten ? ' Open positions are being closed.' : ' Open positions stay frozen.'));
    audit_(who, on ? 'poolMasterOn' : 'poolMasterOff', flatten ? 'flatten' : '');
    bumpVer_();
    const out = { on: poolMasterOn_() };
    if (!on && flatten) out.closed = poolFlattenAll_();
    return out;
  });
}
/** Closes every open position (all user pools + the company desk) at current prices. Users who had auto-trade ON also get their capital returned
 *  with the profit or loss, exactly like an opt-out. One price fetch, one pass: meant to be run once, when switching off. */
function poolFlattenAll_() {
  const px = poolPxNow_();
  if (!px) throw fail_('FEED', 'Prices are unavailable right now, so open positions could not be closed. Auto-trading is off; try closing again in a minute.');
  const st = econInit_(); let n = 0, back = 0;
  poolCodes_().forEach(function (c) {
    const P = poolGet_(c); if (!Object.keys(P.pos || {}).length && !(P.settlePending && !P.autoOn)) return;
    n += Object.keys(P.pos || {}).length;
    if (!P.autoOn && P.settlePending) poolSettle_(c, P, px, st, 'Auto-trade closed');
    else { POOL.SYMS.forEach(function (sy, i) { const pos = P.pos[sy]; if (pos) poolRealize_(c, P, st, sy, px[i], pos, 'Closed because auto-trading was switched off.'); }); if (P.autoOn) back += poolReturn_(c, P, 'Auto-trade paused').returned; }
    poolSave_(c, P);
  });
  const D = jparse_(cfgGet_('pooldesk'), null);
  if (D && Object.keys(D.pos || {}).length) { Object.keys(D.pos).forEach(function (sy) { deskClose_(D, st, sy, D.pos[sy], px[POOL.SYMS.indexOf(sy)], 'Auto-trading switched off.'); n++; }); cfgSet_('pooldesk', JSON.stringify(D)); }
  return { positions: n, returned: round2_(back) };
}
/** Admin only. poolMaster {} = status, {on:false} = switch everything off (frozen), {on:false, flatten:true} = off AND close all positions, {on:true} = on. */
function poolMaster_(p, s) {
  needAdmin_(s);
  if (p.on === undefined || p.on === null || p.on === '') return { on: poolMasterOn_() };
  const on = p.on === true || p.on === 'true' || p.on === 1 || p.on === '1', flat = p.flatten === true || p.flatten === 'true';
  if (on === poolMasterOn_() && !(flat && !on)) return { on: on, unchanged: true };
  return poolMasterSet_(on, s.code, flat);
}
/* Run these from the Apps Script editor (select the function, press Run): no login needed. */
function poolMasterOff() { const r = poolMasterSet_(false, 'editor', false); Logger.log('AUTO-TRADING IS NOW OFF. ' + JSON.stringify(r)); }
function poolMasterOffAndClose() { const r = poolMasterSet_(false, 'editor', true); Logger.log('AUTO-TRADING OFF and positions closed: ' + JSON.stringify(r)); }
function poolMasterOn() { const r = poolMasterSet_(true, 'editor', false); Logger.log('AUTO-TRADING IS NOW ON. ' + JSON.stringify(r)); }

/* ---- helpers shared by the trading cycle and by the auto-trade opt-out ---- */
function poolCodes_() {   // every user pool key (excludes the feed, the market snapshot and the error note, which are not users)
  const out = [], seen = {};
  table_('Config').forEach(function (r) { const k = String(r.Key); if (k.indexOf('pool_') !== 0 || k === 'pool_feed' || k === 'pool_market' || k === 'pool_err') return; const c = k.slice(5); if (c && !seen[c]) { seen[c] = 1; out.push(c); } });
  return out;
}
function poolPxNow_() {   // live prices, or the last market snapshot if the feed is down for a moment (max 5 min old); null if neither
  try { return poolPrices_(); } catch (e) { /* fall through */ }
  const mk = jparse_(cfgGet_('pool_market'), null);
  if (mk && mk.m && Date.now() - mk.t < 5 * 60000) { const px = POOL.SYMS.map(function (sy) { return mk.m[sy] ? Number(mk.m[sy].p) : 0; }); if (px.every(function (v) { return v > 0; })) return px; }
  return null;
}
function money2_(n) { return Math.abs(round2_(n)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function sgn2_(n) { return (n < 0 ? '-' : '+') + money2_(n); }
/** The numbers for the current auto-trade round: what went in, what the user earned and lost, the company's cut. */
function poolRoundReset_(P) { P.rIn = 0; P.rGross = 0; P.rProfit = 0; P.rLoss = 0; P.rFee = 0; }

/** Closes one open position at price px: books the profit/loss, gives the company its share of a profit, takes the loan repayment
 *  cut, and pays the rest into the Kian account with an ASAX PAY transaction. A loss comes out of the pool capital. */
function poolRealize_(code, P, st, sy, px, pos, why) {
  const pnl = round2_(pos.side * (px - pos.entry) / pos.entry * pos.notional), side = pos.side > 0 ? 'LONG ' : 'SHORT ';
  P.pnl = round2_(P.pnl + pnl); P.rGross = round2_((P.rGross || 0) + pnl); delete P.pos[sy];
  poolLog_(P, 'Closed ' + side + sy + ' @ ' + px + ' = ' + pnl + ' KES');
  gFeedAdd_(code, pnl >= 0 ? 'win' : 'loss', 'Closed ' + side + sy + ' @ ' + px + ' (entry ' + pos.entry + ') = ' + (pnl >= 0 ? '+' : '') + pnl + ' KES. ' + why);
  if (pnl < 0) { P.cap = round2_(P.cap + pnl); P.rLoss = round2_((P.rLoss || 0) - pnl); return pnl; }
  if (pnl > 0) {
    const fee = round2_(pnl * (1 - POOL.SHARE_USER)); let share = round2_(pnl - fee), cut = 0;
    P.rFee = round2_((P.rFee || 0) + fee); P.rProfit = round2_((P.rProfit || 0) + share);
    gFeedAdd_(code, 'split', 'Profit ' + pnl + ' KES split: ' + fee + ' to company fund (' + Math.round((1 - POOL.SHARE_USER) * 100) + '%), ' + share + ' to the account holder' + (P.loan > 0 && P.auto > 0 ? ' before the loan cut' : ''));
    led_(st, [{ kind: 'POOLFEE', from: 'u:' + code, to: 'FUND', amt: fee, memo: 'Performance share, trading pool' }]);
    if (P.loan > 0 && P.auto > 0) { cut = Math.min(P.loan, round2_(share * P.auto / 100)); P.loan = round2_(P.loan - cut); P.repaid = round2_(P.repaid + cut); share = round2_(share - cut); led_(st, [{ kind: 'LOANREPAY', from: 'u:' + code, to: 'FUND', amt: cut, memo: 'Auto-repay from trading profit' }]); poolLog_(P, 'Loan auto-repaid ' + cut + ' KES from profit'); }
    if (share > 0) {
      const a = ensureAcct_(code); setBal_(a, a.Balance + share); P.wallet = round2_(P.wallet + share);
      addTx_(code, { ref: 'POOL' + Date.now() + sy, mode: 'in', method: 'pool', name: 'Trading pool profit' + (cut > 0 ? ' (after KES ' + cut + ' loan repayment)' : ''), amount: share, currency: 'KES', amountKES: share, status: 'COMPLETED' });
    }
  }
  return pnl;
}

/** Sends the pool capital back to the Kian account and writes the round result (profit or loss) into ASAX PAY, the pool feed and a notification.
 *  Money still owed on a loan stays in the pool as cover. Used when a round completes and when the user opts out of auto-trade. */
function poolReturn_(code, P, why) {
  const ret = Math.max(0, round2_(P.cap - P.loan)), kept = round2_(P.cap - ret);
  const profit = round2_(P.rProfit || 0), loss = round2_(P.rLoss || 0), net = round2_(profit - loss), moved = round2_(P.rIn || 0);
  const sum = { t: Date.now(), why: why, moved: moved, returned: ret, profit: profit, loss: loss, net: net, gross: round2_(P.rGross || 0), fee: round2_(P.rFee || 0), kept: kept };
  if (ret > 0) {
    const a = ensureAcct_(code); setBal_(a, a.Balance + ret); P.cap = round2_(P.cap - ret);
    addTx_(code, { ref: 'PRET' + Date.now(), mode: 'in', method: 'pool', name: why + ' \u00b7 KES ' + money2_(ret) + ' returned \u00b7 P/L ' + sgn2_(net), amount: ret, currency: 'KES', amountKES: ret, status: 'COMPLETED' });
  }
  const line = why + ': KES ' + money2_(ret) + ' returned to the Kian account' + (moved > 0 ? ' (KES ' + money2_(moved) + ' was moved in)' : '') + '. Result: profit paid to you KES ' + money2_(profit) + ', losses KES ' + money2_(loss) + ', net ' + sgn2_(net) + '.' + (kept > 0 ? ' KES ' + money2_(kept) + ' stays in the pool to cover your loan.' : '');
  gFeedAdd_(code, 'out', line); poolLog_(P, why + ': returned ' + ret + ' KES, net ' + net);
  if (ret > 0 || moved > 0 || profit > 0 || loss > 0) notifyCodes_([code], why, 'KES ' + money2_(ret) + ' back in your Kian account. Net result ' + sgn2_(net) + (net >= 0 ? ' (profit).' : ' (loss).'));
  P.lastRound = sum; poolRoundReset_(P);
  return sum;
}

/** Closes every open position at the given prices and returns the capital. Called the moment a user opts out of auto-trade
 *  (or on the next price update if the feed was unreachable at that moment). */
function poolSettle_(code, P, px, st, why) {
  POOL.SYMS.forEach(function (sy, i) { const pos = P.pos[sy]; if (pos) poolRealize_(code, P, st, sy, px[i], pos, 'Closed because auto-trade was switched off.'); });
  const sum = poolReturn_(code, P, why);
  P.settlePending = false; P.roundStart = P.ticks;
  return sum;
}

/* one trading cycle for one user: the pool trades the user's allocated Kian money; profit splits user/company fund, loan auto-repay taken first */
function poolCycle_(code, px) {
  const P = poolGet_(code);
  if (!P.autoOn && P.settlePending) { const st0 = econInit_(); poolSettle_(code, P, px, st0, 'Auto-trade closed'); econSave_(st0); poolSave_(code, P); return P; }   // opted out while prices were unavailable
  if (P.autoOn) {                       // opt-in: system moves a share of the Kian balance into trading
    const a0 = ensureAcct_(code), target = round2_((a0.Balance + P.cap) * (P.autoPct || 20) / 100), need = round2_(target - P.cap);
    if (need >= 100 && a0.Balance >= need) {
      if (!(P.cap > 0)) P.roundStart = P.ticks;   // only a genuinely NEW round restarts the clock; a top-up must not, or a profitable user's round would never end and the money would never come back
      setBal_(a0, a0.Balance - need); P.cap = round2_(P.cap + need); P.rIn = round2_((P.rIn || 0) + need);
      addTx_(code, { ref: 'PSWP' + Date.now(), mode: 'send', method: 'pool', name: 'Auto-moved to trading pool', amount: need, currency: 'KES', amountKES: need, status: 'COMPLETED' });
      gFeedAdd_(code, 'in', 'SYSTEM took KES ' + need + ' from the Kian account (auto-trade ' + (P.autoPct || 20) + '% of balance) into the trading pool for a new round.'); poolLog_(P, 'Auto-moved ' + need + ' KES into trading');
    }
  }
  if (!(P.cap > 0)) { poolSave_(code, P); return P; }
  const st = econInit_(), per = P.cap / POOL.SYMS.length;
  POOL.SYMS.forEach(function (s, i) {
    if ((P.hist[s] || []).length < 12) { if (!POOLSEED) POOLSEED = poolSeed_(); if (POOLSEED[s] && POOLSEED[s].length) P.hist[s] = POOLSEED[s].slice(-29); }
    const h = P.hist[s] = (P.hist[s] || []).concat([px[i]]).slice(-30), sg = poolSig_(h), pos = P.pos[s], why = poolReason_(h, sg);
    if (pos && sg !== pos.side) poolRealize_(code, P, st, s, px[i], pos, 'Signal flipped: ' + why);
    if (!P.pos[s] && sg !== 0 && P.cap > 0) { P.pos[s] = { side: sg, entry: px[i], notional: round2_(per * P.lev) }; gFeedAdd_(code, 'open', 'Opened ' + (sg > 0 ? 'LONG ' : 'SHORT ') + s + ' @ ' + px[i] + ' size KES ' + P.pos[s].notional + ' (x' + P.lev + '). Why: ' + why); }
  });
  if (P.autoOn && P.ticks - (P.roundStart || 0) >= 20 && !Object.keys(P.pos).length) {   // round over: return the money to the Kian account
    poolReturn_(code, P, 'Auto-trade round complete'); P.roundStart = P.ticks;
  }
  P.ticks++;
  if (P.loan > 0 && P.ticks % 30 === 0) { const f = round2_(P.loan * 0.0005); P.loan = round2_(P.loan + f); P.fees = round2_(P.fees + f); }
  econSave_(st); poolSave_(code, P); return P;
}
function poolState_(p, s) { return poolView_(s.code, poolGet_(s.code), null); }
function poolTick_(p, s) { if (!poolMasterOn_()) return poolView_(s.code, poolGet_(s.code), null); const px = poolPrices_(); return withLock_(function () { const P = poolCycle_(s.code, px); return poolView_(s.code, P, px); }); }   // price fetch outside the lock
function poolAlloc_(p, s) {
  const v = round2_(num_(p.amount)), a = ensureAcct_(s.code), P = poolGet_(s.code);
  if (!(v > 0) || v > a.Balance) throw fail_('INSUFFICIENT', 'Not enough Kian balance.');
  setBal_(a, a.Balance - v); P.cap = round2_(P.cap + v); if (P.autoOn) P.rIn = round2_((P.rIn || 0) + v); P.lev = Math.min(POOL.LEV_MAX, Math.max(1, Number(p.lev) || P.lev));
  addTx_(s.code, { ref: 'PALC' + Date.now(), mode: 'send', method: 'pool', name: 'Allocated to trading pool', amount: v, currency: 'KES', amountKES: v, status: 'COMPLETED' });
  poolLog_(P, 'Allocated ' + v + ' KES to trading'); gFeedAdd_(s.code, 'in', 'Kian money taken into trading: KES ' + v + ' moved from the Kian account into the pool at x' + P.lev + '. The engine will size positions from this once the signal is clear.'); poolSave_(s.code, P); audit_(s.code, 'poolAlloc', String(v)); bumpVer_(); return poolView_(s.code, P, null);
}
function poolRecall_(p, s) {
  const v = round2_(num_(p.amount)), P = poolGet_(s.code);
  if (Object.keys(P.pos).length) throw fail_('BAD', 'Open positions must close first.');
  if (!(v > 0) || v > P.cap) throw fail_('BAD', 'Invalid amount.');
  const a = ensureAcct_(s.code); P.cap = round2_(P.cap - v); setBal_(a, a.Balance + v);
  addTx_(s.code, { ref: 'PREC' + Date.now(), mode: 'in', method: 'pool', name: 'Recalled from trading pool', amount: v, currency: 'KES', amountKES: v, status: 'COMPLETED' });
  poolLog_(P, 'Recalled ' + v + ' KES'); gFeedAdd_(s.code, 'out', 'KES ' + v + ' returned from the pool to the Kian account.'); poolSave_(s.code, P); audit_(s.code, 'poolRecall', String(v)); bumpVer_(); return poolView_(s.code, P, null);
}
function loanGrant_(code, v, byAdmin) {
  const a = ensureAcct_(code), P = poolGet_(code), st = econInit_(), lim = Math.max(POOL.LOAN_MIN, a.Balance * POOL.LOAN_MAX_PCT);
  if (!byAdmin && P.loan + v > lim) return 'Over your limit of KES ' + lim + ' (owed ' + P.loan + ')';
  if (v > st.fund * POOL.FUND_MAX_PCT) return 'Above what the company fund can lend now (max KES ' + round2_(st.fund * POOL.FUND_MAX_PCT) + ')';
  led_(st, [{ kind: 'LOAN', from: 'FUND', to: 'u:' + code, amt: v, memo: 'Loan to trading pool' }]); P.loan = round2_(P.loan + v * (1 + POOL.LOAN_FEE)); P.cap = round2_(P.cap + v); P.req = null; if (!(P.auto > 0) && !P.autoSet) P.auto = 40;
  gFeedAdd_(code, 'loan', 'Loan of KES ' + v + ' APPROVED' + (byAdmin ? ' by admin' : ' automatically') + ' and lent from the company fund into the borrower pool, owes KES ' + round2_(v * 1.05) + '. Automatically repaid from ' + P.auto + '% of every earning (daily yield, check-in bonus, trading profit) or manually.');
  poolLog_(P, 'Loan granted ' + v + ' KES'); econSave_(st); poolSave_(code, P); audit_(code, 'poolLoan', String(v)); bumpVer_(); return '';
}
/* user asks for a loan: system auto-approves inside limits, otherwise it waits for an admin */
function poolLoan_(p, s) {
  const v = round2_(num_(p.amount)); if (!(v > 0)) throw fail_('BAD', 'Enter the loan amount.');
  const P0 = poolGet_(s.code); if (P0.req && P0.req.status === 'pending') throw fail_('BAD', 'You already have a pending request of KES ' + P0.req.amt + '.');
  const why = loanGrant_(s.code, v, false);
  if (why) { const P = poolGet_(s.code); P.req = { amt: v, t: Date.now(), status: 'pending', note: why }; poolSave_(s.code, P); gFeedAdd_(s.code, 'loan', 'Loan REQUEST KES ' + v + ' sent for admin approval. Reason: ' + why); }
  return poolView_(s.code, poolGet_(s.code), null);
}
function poolLoanDecide_(p, s) {
  needAdmin_(s); const code = str_(p.code, 40), P = poolGet_(code);
  if (!P.req || P.req.status !== 'pending') throw fail_('BAD', 'No pending request.');
  if (p.approve) { const why = loanGrant_(code, P.req.amt, true); if (why) throw fail_('BAD', why); }
  else { const amt = P.req.amt; P.req = null; poolSave_(code, P); gFeedAdd_(code, 'loan', 'Loan request KES ' + amt + ' REJECTED by admin.'); }
  audit_(s.code, 'poolLoanDecide', code + ':' + (p.approve ? 'approve' : 'reject')); return { ok: true };
}
function poolRepay_(p, s) {
  const P = poolGet_(s.code), a = ensureAcct_(s.code), st = econInit_(), src = String(p.from || 'kian');
  let v = round2_(Math.min(num_(p.amount), P.loan)); if (!(v > 0)) throw fail_('BAD', 'Nothing to repay.');
  if (src === 'pool') { if (v > P.cap || Object.keys(P.pos).length) throw fail_('BAD', 'Pool cannot cover this right now.'); P.cap = round2_(P.cap - v); }
  else { if (v > a.Balance) throw fail_('INSUFFICIENT', 'Not enough Kian balance.'); setBal_(a, a.Balance - v); }
  P.loan = round2_(P.loan - v); P.repaid = round2_(P.repaid + v); led_(st, [{ kind: 'LOANREPAY', from: 'u:' + s.code, to: 'FUND', amt: v, memo: 'Manual loan repayment' }]);
  poolLog_(P, 'Manual repayment ' + v + ' KES'); gFeedAdd_(s.code, 'repay', 'Loan repaid manually: KES ' + v + ' back to the company fund.'); econSave_(st); poolSave_(s.code, P); audit_(s.code, 'poolRepay', String(v)); bumpVer_(); return poolView_(s.code, P, null);
}
/** Pool settings. Turning auto-trade OFF (autoOn: false after it was on) closes the open positions at the current prices and returns the money
 *  to the Kian account together with the profit or loss; the reply carries a `settled` summary and ASAX PAY gets the transaction. */
function poolSetup_(p, s) {
  const P = poolGet_(s.code); let settled = null;
  if (p.auto !== undefined) { P.auto = Math.min(100, Math.max(0, Number(p.auto) || 0)); P.autoSet = true; }
  if (p.autoOn !== undefined) {
    const was = !!P.autoOn, on = !!p.autoOn;
    P.autoOn = on; P.autoPct = Math.min(80, Math.max(5, Number(p.autoPct) || P.autoPct || 20));
    if (on) {
      P.settlePending = false;
      if (!was) { P.roundStart = P.ticks; poolRoundReset_(P); }
      gFeedAdd_(s.code, 'in', 'Auto-trade ENABLED: the system will move ' + P.autoPct + '% of the Kian balance into trading each round and return it afterwards.');
    } else {
      gFeedAdd_(s.code, 'out', 'Auto-trade DISABLED.' + (was ? ' Closing open positions and returning the money to the Kian account.' : ''));
      if (was) P.settlePending = true;
    }
    if (was !== on) audit_(s.code, on ? 'autoTradeOn' : 'autoTradeOff', P.autoPct + '%');
  }
  if (p.lev) P.lev = Math.min(POOL.LEV_MAX, Math.max(1, Number(p.lev)));
  if (P.settlePending && !P.autoOn) {
    const px = poolPxNow_();
    if (px) settled = poolSettle_(s.code, P, px, econInit_(), 'Auto-trade closed');   // route_ already holds the script lock for this action
  }
  poolSave_(s.code, P); bumpVer_();
  const v = poolView_(s.code, P, null);
  if (settled) v.settled = settled; else if (P.settlePending) v.settlePending = true;   // pending = price feed was down, it settles on the next price update (within a minute)
  return v;
}
/* Time-driven trigger: run poolTickAll once every minute so pools keep trading when nobody is logged in */
function poolTickAll() { if (!poolMasterOn_()) return; try { const px = poolPrices_(); withLock_(function () { poolTickAllInner_(px); }); cfgSet_('pool_err', ''); } catch (e) { cfgSet_('pool_err', String(e.message || e)); } }
function poolInstallTrigger() { ScriptApp.newTrigger('poolTickAll').timeBased().everyMinutes(1).create(); }

/* ---- ADMIN ONLY: full audit of one user, every sheet, secrets redacted ---- */
function auditUser_(p, s) {
  needAdmin_(s);
  const code = str_(p.code, 40).trim(); if (!code) throw fail_('BAD', 'Enter a staff code.');
  const red = /pin|hash|salt|secret|token|passkey|credential|^key$|password/i, out = { code: code, generatedBy: s.code, at: new Date().toISOString(), tables: {}, pool: poolGet_(code) };
  Object.keys(SCHEMA).forEach(function (t) {
    if (t === 'Sessions') return;
    let rows; try { rows = table_(t); } catch (e) { return; }
    const hit = rows.filter(function (r) { return Object.keys(r).some(function (k) { return k !== '_row' && String(r[k]) === code; }); }).slice(-500).map(function (r) {
      const o = {}; Object.keys(r).forEach(function (k) { if (k === '_row') return; o[k] = red.test(k) ? '[REDACTED]' : String(r[k]).slice(0, 300); }); return o;
    });
    if (hit.length) out.tables[t] = hit;
  });
  const st = {}; table_('Data').forEach(function (r) { if (r.Scope === code) st[r.Key] = String(r.Value || '').slice(0, 300); }); out.savedLayouts = st;
  audit_(s.code, 'auditUser', code); return out;
}

/** Run this once from the Apps Script editor: it authorises external requests, checks prices and runs the first cycle. Read the Execution log. */
function poolSelfTest() { const px = poolPrices_(); Logger.log('Prices OK from ' + POOLSRC + ': ' + JSON.stringify(px)); poolTickAllInner_(); Logger.log('First cycle done. Open Company Fund to watch the desk trade.'); }

/* ============================ ASAX STUDIO (theme prefs) ============================ */
function themeRow_(code) {
  const rows = table_('ThemePrefs');
  for (let i = 0; i < rows.length; i++) if (norm_(rows[i].StaffCode) === code) return rows[i];
  return null;
}
/** Client: {} -> { cfg } this person's saved look & sound. */
function themeGet_(p, s) {
  const r = themeRow_(norm_(s.code));
  return { cfg: r ? jparse_(r.Cfg, null) : null };
}
/** Client: { cfg } saves this person's look & sound (validated, whitelisted). */
function themeSave_(p, s) {
  const c = p.cfg && typeof p.cfg === 'object' ? p.cfg : {}, hex = function (v, d) { return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v) : d; };
  const num = function (v, a, z, d) { v = Number(v); return isFinite(v) ? Math.max(a, Math.min(z, v)) : d; };
  const pick = function (v, list, d) { return list.indexOf(v) >= 0 ? v : d; };
  const out = {
    preset: str_(c.preset, 20), c1: hex(c.c1, '#00f3ff'), c2: hex(c.c2, '#8b7bff'),
    glow: num(c.glow, 0, 100, 60), speed: num(c.speed, 2, 16, 6), vol: num(c.vol, 0, 100, 40),
    ambient: c.ambient !== false, boot: c.boot !== false,
    react: c.react !== false, scrollfx: c.scrollfx !== false, haptic: c.haptic !== false, tint: c.tint !== false,
    ev_trade: c.ev_trade !== false, ev_chart: c.ev_chart !== false, ev_alert: c.ev_alert !== false, ev_ui: c.ev_ui !== false,
    tickmin: num(c.tickmin, 0, 100, 0), tintamt: num(c.tintamt, 0, 100, 38),
    upc: c.upc === '' ? '' : hex(c.upc, ''), dnc: c.dnc === '' ? '' : hex(c.dnc, ''),
    smart: c.smart !== false,
    ec: (function (e) { var o = {}; ['warn', 'money', 'secure', 'danger', 'ai', 'notify'].forEach(function (k) { if (e && /^#[0-9a-fA-F]{6}$/.test(String(e[k]))) o[k] = String(e[k]); }); return o; })(c.ec),
    motion: pick(c.motion, ['breathe', 'flow', 'static'], 'breathe'),
    sound: pick(c.sound, ['off', 'chime', 'sonar', 'drive'], 'chime')
  };
  const code = norm_(s.code), pr = themeRow_(code), row = { StaffCode: code, Cfg: JSON.stringify(out), UpdatedAt: Date.now() };
  withLock_(function () { if (pr) putRow_('ThemePrefs', pr._row, row); else addRow_('ThemePrefs', row); });
  return { cfg: out };
}


function cleanDev_(v) { v = String(v || ''); return /^[A-Za-z0-9_-]{6,48}$/.test(v) ? v : ''; }

/** Client: registers THIS device against the signed-in account.
 *  { v: running version, target?: version it is updating to, deviceId, deviceName, platform }
 *  One row per account + device. The recorded version never goes down; a target marks "updating". */
function appInstalled_(p, s) {
  const v = String(p.v || '').trim(), t = String(p.target || '').trim(), id = cleanDev_(p.deviceId), code = String(s.code);
  if (!/^\d+\.\d+(\.\d+)?$/.test(v)) throw fail_('BAD', 'Version must look like 2.1.0');
  if (t && !/^\d+\.\d+(\.\d+)?$/.test(t)) throw fail_('BAD', 'Bad target version.');
  if (!id) throw fail_('BAD', 'Missing device id.');
  const lat = appLatest_();
  if (lat && (verCmp_(v, lat.Version) > 0 || (t && verCmp_(t, lat.Version) > 0))) throw fail_('BAD', 'That version has not been released.');
  const now = Date.now(); let out = null;
  withLock_(function () {
    const rows = table_('AppDevices'); let row = null;
    for (let i = 0; i < rows.length; i++) if (String(rows[i].StaffCode) === code && rows[i].DeviceId === id) { row = rows[i]; break; }
    const prev = row ? String(row.Version || '') : '', up = !prev || verCmp_(v, prev) > 0;
    const o = {
      StaffCode: code, DeviceId: id, DeviceName: str_(p.deviceName, 80) || (row ? row.DeviceName : ''), Platform: str_(p.platform, 40),
      Version: up ? v : prev, FromVersion: up ? (prev || str_(p.from, 20)) : (row ? row.FromVersion : ''),
      Target: t, State: t ? 'updating' : 'current',
      UpdatedAt: (up || t || !row) ? now : (Number(row.UpdatedAt) || now), LastSeen: now
    };
    if (row) putRow_('AppDevices', row._row, o); else addRow_('AppDevices', o);
    out = o;
    if (up || t) audit_(code, 'app_update', (t ? 'updating ' + v + ' -> ' + t : 'running ' + v) + ' on ' + o.DeviceName);
  });
  return { registered: true, v: out.Version, state: out.State, device: out.DeviceName };
}

/** Client: { deviceId } -> what this account's devices run, and this device's own record. */
function appStatus_(p, s) {
  const code = String(s.code), id = cleanDev_(p.deviceId), rows = table_('AppDevices').filter(function (r) { return String(r.StaffCode) === code; });
  let dev = null;
  rows.forEach(function (r) { if (id && r.DeviceId === id) dev = { v: r.Version, target: r.Target, state: r.State, at: Number(r.UpdatedAt) || 0, name: r.DeviceName }; });
  return { dev: dev, devices: rows.map(function (r) { return { name: r.DeviceName, v: r.Version, state: r.State, at: Number(r.LastSeen) || 0 }; }) };
}


/* ---------- update verification: the updater only finishes when these checks pass ---------- */
function appSealed_(v) { return table_('AppSeals').some(function (x) { return String(x.Version) === String(v) && x.Hash; }); }
function sealRow_(v) { const a = table_('AppSeals').filter(function (x) { return String(x.Version) === String(v); }); return a.length ? a[0] : null; }
function sealPut_(v, hash, code, replace) {
  hash = String(hash || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) return false;
  const ex = sealRow_(v);
  if (ex && ex.Hash && !replace) return false;
  const row = { Version: v, Hash: hash, SealedBy: code, SealedAt: Date.now() };
  if (ex) putRow_('AppSeals', ex._row, row); else addRow_('AppSeals', row);
  CacheService.getScriptCache().remove('appv'); bumpVer_();
  return true;
}
/** Admin device: { v, hash, replace? } fingerprints the released build. Never overwrites unless CEO/Admin asks to replace. */
function appSeal_(p, s) {
  need_(['CEO', 'Admin', 'Developer'], s);
  const v = String(p.v || '').trim(), lat = appLatest_();
  if (!lat || v !== String(lat.Version)) throw fail_('BAD', 'Only the current release can be sealed.');
  const rep = !!p.replace && ['ceo', 'admin'].indexOf(String(s.role || '').toLowerCase()) >= 0;
  const done = withLock_(function () { return sealPut_(v, p.hash, s.code, rep); });
  if (done) audit_(s.code, 'app_seal', v);
  return { sealed: appSealed_(v), changed: !!done };
}
/** Updating device: { v, deviceId, stage: 'package'|'final', hash?, bytes? }. Throws unless every check passes. */
function appVerify_(p, s) {
  const v = String(p.v || '').trim(), id = cleanDev_(p.deviceId), code = String(s.code), stage = p.stage === 'final' ? 'final' : 'package', checks = [];
  const lat = appLatest_();
  if (!lat) throw fail_('VERIFY', 'The server has no released version.');
  if (v !== String(lat.Version)) throw fail_('VERIFY', 'Version ' + v + ' is not the current release (' + lat.Version + ').');
  checks.push('release');
  if (!id) throw fail_('VERIFY', 'Missing device id.');
  let row = null;
  table_('AppDevices').forEach(function (r) { if (String(r.StaffCode) === code && r.DeviceId === id) row = r; });
  if (!row || String(row.Target) !== v || (row.State !== 'updating' && row.State !== 'verified')) throw fail_('VERIFY', 'This device is not registered for that update.');
  checks.push('device');
  const seal = sealRow_(v), want = seal && seal.Hash ? String(seal.Hash).toLowerCase() : '';
  if (stage === 'package') {
    const got = String(p.hash || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(got)) throw fail_('VERIFY', 'The package fingerprint is missing.');
    if (want && want !== got) throw fail_('VERIFY', 'The downloaded package does not match the released build.');
    checks.push(want ? 'package' : 'package-unsealed');
  } else {
    withLock_(function () {
      const o = { StaffCode: row.StaffCode, DeviceId: row.DeviceId, DeviceName: row.DeviceName, Platform: row.Platform, Version: row.Version, FromVersion: row.FromVersion, Target: row.Target, State: 'verified', UpdatedAt: Date.now(), LastSeen: Date.now() };
      putRow_('AppDevices', row._row, o);
    });
    audit_(code, 'app_verified', v + ' on ' + row.DeviceName);
    checks.push('saved');
  }
  return { ok: true, v: v, stage: stage, checks: checks, sealed: !!want };
}

/* ═══════════ ASAX ACCOUNT single sign-on ═══════════
 * Script properties to set (Project settings → Script properties):
 *   ASAX_SECRET   = the FINANCE SECRET printed by setup() in the ASAX ACCOUNT script
 *   ASAX_AUTH_URL = (optional) override of the ASAX ACCOUNT /exec URL below
 */
const ASAX_SECRET_DEFAULT = '28cd9ddb3efa422685fdb6ec431f75f7fb43dd5ce83443d5b1cfd974ae4db9d1';   // used when the ASAX_SECRET script property is not set
const ASAX_AUTH_DEFAULT = 'https://script.google.com/macros/s/AKfycbxKfWwKwG6k2__9QtPFuXkehQp76dZqiuqJJRo402K6KnWjmAqmZfxErJOK8yHUW2G_aA/exec';
function asaxVerify_(ticket) {
  const pr = PropertiesService.getScriptProperties(), secret = pr.getProperty('ASAX_SECRET') || ASAX_SECRET_DEFAULT;
  if (!secret) throw fail_('ASAX', 'ASAX ACCOUNT is not configured yet (missing ASAX_SECRET).');
  let r;
  try {
    r = JSON.parse(UrlFetchApp.fetch(pr.getProperty('ASAX_AUTH_URL') || ASAX_AUTH_DEFAULT, {
      method: 'post', contentType: 'text/plain', muteHttpExceptions: true, followRedirects: true,
      payload: JSON.stringify({ action: 'verifyTicket', service: 'finance', secret: secret, ticket: String(ticket || '') })
    }).getContentText());
  } catch (e) { throw fail_('ASAX', 'Could not reach ASAX ACCOUNT. Try again.'); }
  if (!r || !r.ok) throw fail_('ASAX', (r && r.error) || 'ASAX ACCOUNT sign-in failed.');
  return { email: String(r.data.email).toLowerCase(), name: r.data.name };
}
function asaxLogin_(p) {
  const upd = updView_();
  if (upd.locked) throw fail_('UPDATE', 'System update in progress (' + upd.title + '). Please try again when it finishes.');
  const v = asaxVerify_(p.ticket);
  const link = gTable_().filter(function (r) { return r.Email === v.email; })[0];
  if (!link) {
    const lt = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    CacheService.getScriptCache().put('al:' + lt, v.email, 600);
    withLock_(function () { audit_('', 'asax_unlinked', v.email); });
    throw fail_('ASAX', 'ASAX_UNLINKED::' + lt + '::Hi ' + v.name.split(' ')[0] + ', sign in once with your staff code & PIN to link ' + v.email + ' to ASAX FINANCE.');
  }
  let u = findUser_(norm_(link.StaffCode));
  if (!u || u.Status !== 'active') throw fail_('LOGIN', 'Account disabled.');
  const canon = rolesOf_(u).filter(function (r) { return r.toLowerCase() === String(link.Role).toLowerCase(); })[0];
  if (!canon) throw fail_('LOGIN', 'This role is no longer authorised for this account.');
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = Date.now(), exp = now + CONFIG.SESSION_HOURS * 3600000, code = norm_(u.StaffCode), payOnly = p.scope === 'pay';   // payOnly: read-only ASAX PAY view opened from ASAX ACCOUNT
  withLock_(function () {
    const l2 = gTable_().filter(function (r) { return r.Email === v.email; })[0];
    if (!l2) throw fail_('ASAX', 'This ASAX ACCOUNT is not linked to a staff account.');
    l2.LastUsed = now; putRow_('GoogleLinks', l2._row, l2);
    addRow_('Sessions', { Token: token, StaffCode: code, Role: canon, Via: payOnly ? 'asax-pay' : 'asax', CreatedAt: now, ExpiresAt: exp });
    memoDrop_('Users'); u = findUser_(code) || u;
    if (!payOnly) { u.LastLogin = now; putRow_('Users', u._row, u); }
    audit_(code, payOnly ? 'asax_pay_view' : 'login', canon + (payOnly ? ' (ASAX PAY via ASAX ACCOUNT, read-only)' : ' (asax account)'));
  });
  cacheSession_(token, { code: code, role: canon, exp: exp, scope: payOnly ? 'pay' : '' });
  return { token: token, expires: exp, user: userView_(u, canon), sec: payOnly ? { keySet: true, lock: null } : secLogin_(code, p, canon) };
}
function asaxLink_(p, s) {
  let email;
  if (p.ticket) email = asaxVerify_(p.ticket).email;   // linking from inside Finance (Accounts section)
  else {
    const cache = CacheService.getScriptCache(), k = 'al:' + String(p.linkToken || '');
    email = cache.get(k);
    if (!email) throw fail_('ASAX', 'Link request expired. Use Login with ASAX ACCOUNT again.');
    cache.remove(k);
  }
  const rows = gTable_();
  if (rows.filter(function (r) { return r.Email === email && r.StaffCode !== s.code; })[0]) throw fail_('ASAX', 'This ASAX ACCOUNT is already linked to another staff account.');
  const mine = rows.filter(function (r) { return r.StaffCode === s.code; });
  if (mine.length) deleteRows_('GoogleLinks', mine.map(function (r) { return r._row; }));
  addRow_('GoogleLinks', { Email: email, StaffCode: s.code, Role: s.role, Uid: 'asax', LinkedAt: Date.now(), LastUsed: 0 });
  audit_(s.code, 'asaxLink', email);
  return { linked: email };
}

function asaxStatus_(p, s) {
  const r = gTable_().filter(function (x) { return x.StaffCode === s.code && x.Uid === 'asax'; })[0];
  return { linked: r ? r.Email : '' };
}
function asaxUnlink_(p, s) {
  const mine = gTable_().filter(function (x) { return x.StaffCode === s.code && x.Uid === 'asax'; }).map(function (x) { return x._row; });
  if (mine.length) deleteRows_('GoogleLinks', mine);
  audit_(s.code, 'asaxUnlink', '');
  return { removed: mine.length };
}
