// Server dashboard monitoring divergence saham IDX & AS. Tanpa dependensi (Node >= 18).
require('./lib/env');
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { fetchCandles, fetchSeries, NotFound, TF } = require('./lib/yahoo');
const { analyze, perf, CFG } = require('./lib/analysis');
const universe = require('./lib/universe');
const { MARKETS, marketById, marketOf, bare, isOpen, lastCloseTs } = require('./lib/markets');
const { fetchFundamentals } = require('./lib/fundamentals');
const { valuate } = require('./lib/valuation');
const { buildPlan } = require('./lib/plan');
const ai = require('./lib/ai');

const PORT = +process.env.PORT || 3000;
const CONCURRENCY = +process.env.CONCURRENCY || 10;
const SERVERLESS = !!process.env.VERCEL;   // Vercel: tidak ada proses background & filesystem hanya-baca
const DATA_DIR = SERVERLESS ? path.join(require('os').tmpdir(), 'idx-data') : path.join(__dirname, 'data');
const SCAN_BUDGET = +process.env.SCAN_BUDGET_MS || 8000; // serverless: waktu maksimal scan per request
const PUBLIC = path.join(__dirname, 'public');

// Kunci emiten: kode IDX apa adanya, saham AS berawalan "US:" (lihat lib/markets.js)
const codes = { id: universe.load('id'), us: universe.load('us') };
const store = {};     // store[tf] = Map(key -> {at, name, c, a, last})
const scans = { id: {}, us: {} };   // scans[pasar][tf] = {running, done, total, finishedAt}
const wanted = { id: {}, us: {} };  // wanted[pasar][tf] = waktu permintaan terakhir dari UI
const invalid = new Map();          // key -> waktu (404)
for (const tf of Object.keys(TF)) {
  store[tf] = new Map();
  for (const m of Object.keys(MARKETS)) scans[m][tf] = { running: false, done: 0, total: 0, finishedAt: 0 };
}

// ---------- kesegaran data ----------
const TTL = { '15m': 5, '1h': 10, '1d': 5, '1wk': 30 }; // menit, saat bursa buka
function isFresh(entry, tf, mk, now = Date.now()) {
  if (!entry) return false;
  if (isOpen(mk, now)) return now - entry.at < TTL[tf] * 60e3;
  return entry.at >= lastCloseTs(mk, now);
}

// ---------- ringkasan ----------
function summarize(tf, c, a) {
  const n = c.t.length;
  const price = c.c[n - 1];
  let prev = n > 1 ? c.c[n - 2] : price;
  if (tf === '15m' || tf === '1h') { // bandingkan dengan close hari bursa sebelumnya
    const day = Math.floor(c.t[n - 1] / 86400);
    for (let i = n - 2; i >= 0; i--) if (Math.floor(c.t[i] / 86400) < day) { prev = c.c[i]; break; }
  }
  const k = Math.min(20, n);
  let val = 0;
  for (let i = n - k; i < n; i++) val += c.c[i] * c.v[i];
  const avgVal = (val / k) * TF[tf].perDay;
  const sup = a?.sr.supports[0], res = a?.sr.resistances[0];
  return {
    price, chg: price - prev, chgPct: prev ? ((price - prev) / prev) * 100 : 0,
    vol: c.v[n - 1], avgVal,
    sup: sup?.price ?? null, res: res?.price ?? null,
    t: c.t[n - 1],
  };
}

function put(tf, code, name, c, at) {
  const a = c.t.length >= 60 ? analyze(c, marketOf(code)) : null;
  const last = summarize(tf, c, a);
  if (a) delete a.series; // seri indikator dihitung ulang saat detail diminta
  const entry = { at, name, c, a, last };
  store[tf].set(code, entry);
  return entry;
}

// ---------- scan ----------
async function refreshOne(tf, code) {
  try {
    const { name, c } = await fetchCandles(code, tf);
    if (!c.t.length) throw new NotFound(code);
    return put(tf, code, name === code ? bare(code) : name, c, Date.now());
  } catch (e) {
    if (e instanceof NotFound) invalid.set(code, Date.now());
    return null;
  }
}

async function scan(mk, tf, budgetMs = Infinity) {
  const s = scans[mk.id][tf];
  if (s.running) return s.promise;
  s.promise = scanRun(mk, tf, budgetMs).finally(() => { s.promise = null; });
  return s.promise;
}
async function scanRun(mk, tf, budgetMs) {
  const s = scans[mk.id][tf];
  const todo = codes[mk.id].filter((code) => {
    const inv = invalid.get(code);
    if (inv && Date.now() - inv < 7 * 86400e3) return false;
    return !isFresh(store[tf].get(code), tf, mk);
  });
  if (!todo.length) { s.pending = 0; return; }
  s.running = true; s.done = 0; s.total = todo.length; s.pending = todo.length;
  const t0 = Date.now(), deadline = t0 + budgetMs;
  let idx = 0, sinceSave = 0;
  const worker = async () => {
    while (idx < todo.length && Date.now() < deadline) {
      const code = todo[idx++];
      await refreshOne(tf, code);
      s.done++;
      if (++sinceSave >= 80) { sinceSave = 0; persist(tf); }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  s.running = false; s.finishedAt = Date.now(); s.pending = todo.length - idx;
  persist(tf); persistInvalid();
  console.log(`[scan ${mk.id} ${tf}] ${todo.length} emiten dalam ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);
  if (tf === '1d' && !SERVERLESS) scanFundamentals(mk).catch((e) => console.error(e));
}

// ---------- fundamental ----------
const FUND_TTL = 24 * 3600e3;
const fund = {};           // key -> data fundamental ternormalisasi
const fundScan = { id: { running: false, done: 0, total: 0 }, us: { running: false, done: 0, total: 0 } };
const fundFile = path.join(DATA_DIR, 'fundamentals.json');
const fundFresh = (f) => f && f.v === 2 && Date.now() - f.at < FUND_TTL; // v2 = skema dengan data dividen

async function getFund(code) {
  if (fundFresh(fund[code])) return fund[code];
  try { fund[code] = await fetchFundamentals(code); } catch (e) { if (!fund[code]) return null; }
  return fund[code];
}
async function scanFundamentals(mk, budgetMs = Infinity) {
  const fs_ = fundScan[mk.id];
  if (fs_.running) return;
  const todo = [...store['1d'].keys()].filter((c) => marketOf(c) === mk && !fundFresh(fund[c]));
  if (!todo.length) return;
  const deadline = Date.now() + budgetMs;
  fs_.running = true; fs_.done = 0; fs_.total = todo.length;
  let idx = 0;
  const worker = async () => {
    while (idx < todo.length && Date.now() < deadline) {
      const code = todo[idx++];
      try { fund[code] = await fetchFundamentals(code); } catch { fund[code] = { code, none: true, v: 2, at: Date.now() - FUND_TTL + 600e3 }; } // coba lagi 10 menit kemudian
      fs_.done++;
    }
  };
  await Promise.all(Array.from({ length: SERVERLESS ? 6 : 4 }, worker));
  fs_.running = false;
  try { fs.writeFileSync(fundFile, JSON.stringify(fund)); } catch {}
  console.log(`[fundamental ${mk.id}] ${todo.length} emiten diperbarui`);
}
function loadFund() {
  try { Object.assign(fund, JSON.parse(fs.readFileSync(fundFile, 'utf8'))); console.log(`[cache fundamental] ${Object.keys(fund).length} emiten`); } catch {}
}

// ---------- cache disk ----------
const cacheFile = (tf) => path.join(DATA_DIR, `cache-${tf}.json`);
function persist(tf) {
  try {
    const obj = {};
    for (const [code, e] of store[tf]) obj[code] = { at: e.at, name: e.name, c: e.c };
    fs.writeFileSync(cacheFile(tf) + '.tmp', JSON.stringify(obj));
    fs.renameSync(cacheFile(tf) + '.tmp', cacheFile(tf));
  } catch (e) { console.error('persist gagal', e.message); }
}
function persistInvalid() {
  try { fs.writeFileSync(path.join(DATA_DIR, 'invalid.json'), JSON.stringify([...invalid])); } catch {}
}
function loadCache() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
  try { for (const [k, v] of JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'invalid.json'), 'utf8'))) invalid.set(k, v); } catch {}
  for (const tf of Object.keys(TF)) {
    try {
      const obj = JSON.parse(fs.readFileSync(cacheFile(tf), 'utf8'));
      for (const [code, e] of Object.entries(obj)) put(tf, code, e.name, e.c, e.at);
      console.log(`[cache ${tf}] ${store[tf].size} emiten dimuat`);
    } catch {}
  }
}

function ensure(mk, tf) {
  wanted[mk.id][tf] = Date.now();
  if (SERVERLESS) return; // di serverless scan dijalankan di dalam request (advance)
  const s = scans[mk.id][tf];
  if (!s.running && Date.now() - s.finishedAt > 20e3) scan(mk, tf).catch((e) => console.error(e));
  // fundamental juga disegarkan di sini: bila cache harga masih baru, scan harga tidak berjalan dan tidak memicunya
  if (tf === '1d' && !s.running) scanFundamentals(mk).catch((e) => console.error(e));
}

if (!SERVERLESS) {
  setInterval(() => {
    for (const mk of Object.values(MARKETS)) {
      for (const tf of Object.keys(TF)) if (wanted[mk.id][tf] && Date.now() - wanted[mk.id][tf] < 30 * 60e3) ensure(mk, tf);
    }
  }, 60e3);
}

// Serverless: kerjakan sebagian scan di dalam request, sisanya di request polling berikutnya
async function advance(mk, tf) {
  const t0 = Date.now();
  const left = () => Math.max(0, SCAN_BUDGET - (Date.now() - t0));
  await Promise.race([scan(mk, tf, SCAN_BUDGET), new Promise((r) => setTimeout(r, SCAN_BUDGET + 2000))]);
  if (tf === '1d' && left() > 1500 && !scans[mk.id]['1d'].pending) await scanFundamentals(mk, left());
}

// ---------- API ----------
function activeDivs(a) {
  if (!a) return [];
  return a.divs.filter((d) => d.active).map((d) => ({ k: d.kind, m: d.mode, i: d.ind, age: d.age, f: d.forming ? 1 : 0 }));
}

function compactSetup(su) {
  if (!su) return null;
  return { st: su.state, n: su.count, f: su.flags, b: su.bounce, ba: su.bounceATR, age: su.age, trg: su.trigger, z: su.pull, sl: su.sl, t1: su.t1, rb: su.rrBreak, rp: su.rrPull, rk: su.riskPct, pv: su.pivot, ind: su.inds, hold: su.hold || null, da: su.distATR ?? null, fm: su.fm ? { p1: su.fm.p1, p2: su.fm.p2, c: !!su.fm.confirmed } : null };
}
function quickVal(code, price) {
  const f = fund[code];
  if (!f || f.none) return null;
  const v = valuate(f, price, fund);
  return v.available && v.fair ? { v: v.verdict, r: +v.ratio.toFixed(2), q: v.quality.label } : null;
}

function screenerPayload(mk, tf) {
  const rows = [];
  let at = 0;
  for (const [code, e] of store[tf]) {
    if (!e.a || marketOf(code) !== mk) continue;
    at = Math.max(at, e.at);
    const l = e.last;
    rows.push({
      code: bare(code), name: e.name, price: l.price, chg: l.chg, chgPct: l.chgPct, vol: l.vol, avgVal: l.avgVal,
      sup: l.sup, res: l.res, divs: activeDivs(e.a), trig: e.a.trig,
      setup: compactSetup(e.a.setup), fv: e.a.setup ? quickVal(code, l.price) : null,
    });
  }
  const s = scans[mk.id][tf];
  const pending = s.pending || 0;
  const scanInfo = SERVERLESS ? { running: pending > 0, done: Math.max(0, (s.total || 0) - pending), total: s.total || 0 } : { running: s.running, done: s.done, total: s.total };
  return { tf, market: mk.id, asOf: at, marketOpen: isOpen(mk), scan: scanInfo, total: codes[mk.id].length, rows };
}

async function entryFor(code, tf) {
  let e = store[tf].get(code);
  if (!isFresh(e, tf, marketOf(code))) { const f = await refreshOne(tf, code); if (f) e = f; }
  return e || null;
}

async function stockPayload(code, tf) {
  const mk = marketOf(code);
  const e = await entryFor(code, tf);
  if (!e) return null;
  const a = analyze(e.c, mk);
  if (!a) return { code: bare(code), tf, name: e.name, tooShort: true };
  const n = e.c.t.length;
  const first = Math.max(0, n - CFG.lookbackBars);
  return {
    code: bare(code), tf, name: e.name, at: e.at, marketOpen: isOpen(mk),
    candles: e.c, macd: a.series.macd, stoch: a.series.stoch,
    divs: a.divs.filter((d) => d.i2 >= first), sr: a.sr, perf: (tf === '1d' || tf === '1wk' || !store['1d'].get(code)) ? a.perf : perf(store['1d'].get(code).c), trig: a.trig, last: e.last,
    macdSource: CFG.macdSource,
  };
}

async function buildAnalysis(code, tf) {
  const mk = marketOf(code);
  const e = await entryFor(code, tf);
  if (!e) return null;
  const a = analyze(e.c, mk);
  if (!a) return { code: bare(code), tf, tooShort: true };
  const f = await getFund(code);
  const price = e.c.c[e.c.t.length - 1];
  const val = valuate(f, price, fund);
  const plan = buildPlan({ c: e.c, a, tf, val, mk });
  const act = a.divs.filter((d) => d.active).map((d) => ({ jenis: d.kind === 'bull' ? 'bullish' : 'bearish', tipe: d.mode, indikator: d.ind, umur_bar: d.age, harga_pivot: [d.p1, d.p2] }));
  return {
    code: bare(code), tf, name: e.name, price, at: e.at, fundAt: f?.at || null,
    profile: f && !f.none ? { sector: f.sector, industry: f.industry, summary: f.summary, currency: f.currency } : null,
    val, plan, setup: a.setup, ai: { configured: ai.configured(), model: ai.MODEL },
    _tech: { active: act, trig: a.trig, sr: a.sr, perf: a.perf },
  };
}

function aiPayload(an, mk) {
  const v = an.val, p = an.plan;
  const round = (x) => (typeof x === 'number' ? +x.toFixed(Math.abs(x) < 10 ? 3 : mk.id === 'us' ? 2 : 0) : x);
  return {
    bursa: mk.exchange, mata_uang: mk.currency,
    emiten: { kode: an.code, nama: an.name, sektor: an.profile?.sector, industri: an.profile?.industry, harga_sekarang: an.price, timeframe: an.tf },
    valuasi: v.available ? {
      nilai_wajar: round(v.fair), rentang: [round(v.low), round(v.high)], harga_vs_wajar_rasio: round(v.ratio), verdict: v.verdictLabel, keyakinan: v.confidence,
      harga_beli_dengan_margin_of_safety_15persen: round(v.buyBelow),
      metode: v.methods.map((m) => ({ nama: m.name, nilai: round(m.value), dipakai: !m.dropped, rumus: m.how })),
      kualitas: { skor: v.quality.score, label: v.quality.label, lolos: v.quality.items.filter((i) => i.pass).map((i) => i.label), gagal: v.quality.items.filter((i) => !i.pass).map((i) => i.label) },
      metrik: Object.fromEntries(v.metrics.map((m) => [m.label, { nilai: round(m.value), median_sektor: round(m.ref) }])),
      konsensus_analis: v.target, catatan: v.notes, asumsi: v.assumptions, peer_sektor: v.sector.n,
    } : { tersedia: false, alasan: v.reason },
    teknikal: { tren: p.trend, ema20: round(p.ema20), ema50: round(p.ema50), atr: round(p.atr), divergence_aktif: an._tech.active, trigger_stochrsi: an._tech.trig, support: an._tech.sr.supports.map((x) => ({ harga: round(x.price), sentuhan: x.touches })), resistance: an._tech.sr.resistances.map((x) => ({ harga: round(x.price), sentuhan: x.touches })), performa_persen: Object.fromEntries(Object.entries(an._tech.perf).map(([k, x]) => [k, x == null ? null : +x.toFixed(1)])) },
    besok: an.setup ? { status: an.setup.label, konfirmasi_terpenuhi: an.setup.passed, jumlah_konfirmasi_dari_5: an.setup.count, naik_dari_pivot_persen: +an.setup.bounce.toFixed(1), naik_dalam_kelipatan_ATR: +an.setup.bounceATR.toFixed(1), umur_divergence_bar: an.setup.age, indikator_divergence: an.setup.inds, pivot_low: an.setup.pivot, pemicu_breakout: an.setup.trigger, zona_pullback: an.setup.pull, stop_loss: an.setup.sl, target1: an.setup.t1, target2: an.setup.t2, rr_breakout: +an.setup.rrBreak.toFixed(1), rr_pullback: +an.setup.rrPull.toFixed(1), status_kode: an.setup.state, level_indikator_yang_harus_bertahan: an.setup.hold || null, low_sebelumnya: an.setup.fm?.p1 ?? null, low_kedua_atau_pivot: an.setup.pivot, catatan: 'bar terakhir bisa belum final bila bursa sedang buka; status form = divergence baru terbentuk dan harga belum naik, near = harga mendekati low sebelumnya (antisipasi, belum terjadi)' } : null,
    plan: { action: p.action, alasan_singkat: p.sub, zona_beli: p.zone, stop_loss: p.stop, target1: p.t1, target2: p.t2, rr_t1: round(p.rr1), rr_t2: round(p.rr2), risiko_persen: round(p.riskPct), faktor: p.reasons.map((r) => r.s) },
  };
}

// ---------- strip pasar ----------
const memo = new Map();
async function cached(key, ttlMs, fn) {
  const h = memo.get(key);
  if (h && Date.now() - h.at < ttlMs) return h.v;
  const v = await fn();
  memo.set(key, { at: Date.now(), v });
  return v;
}

async function marketPayload(mk) {
  const indices = (await Promise.all(mk.indices.map(([symbol, name]) => cached('idx:' + symbol, 45e3, async () => {
    const r = await fetchSeries(symbol, '5d', '1d');
    const m = r.meta || {}, n = r.c.c.length;
    const price = m.regularMarketPrice ?? r.c.c[n - 1], prev = r.c.c[n - 2] ?? m.chartPreviousClose;
    return { name, price, chg: price - prev, chgPct: prev ? ((price - prev) / prev) * 100 : 0 };
  }).catch(() => null)))).filter(Boolean);
  let adv = 0, dec = 0, unc = 0;
  const movers = [];
  for (const [code, e] of store['1d']) {
    const l = e.last;
    if (!l || marketOf(code) !== mk) continue;
    if (l.chgPct > 0) adv++; else if (l.chgPct < 0) dec++; else unc++;
    if (l.avgVal >= mk.minMoverValue) movers.push({ code: bare(code), price: l.price, chgPct: l.chgPct });
  }
  movers.sort((a, b) => b.chgPct - a.chgPct);
  return { indices, breadth: { adv, dec, unc }, gainers: movers.slice(0, 5), losers: movers.slice(-5).reverse(), marketOpen: isOpen(mk) };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function sendJson(req, res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(status, headers);
    res.end(zlib.gzipSync(body, { level: 4 }));
  } else {
    res.writeHead(status, headers);
    res.end(body);
  }
}

const handler = async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (SERVERLESS && u.searchParams.has('__p')) p = '/api/' + u.searchParams.get('__p'); // rewrite Vercel membawa path asli di query
    const mk = marketById(u.searchParams.get('m'));
    const tf = TF[u.searchParams.get('tf')] ? u.searchParams.get('tf') : '1d';
    // kode dari URL -> kunci internal (null bila formatnya tidak valid untuk pasar tersebut)
    const toKey = (raw) => { const c = raw.toUpperCase().replace(/\.JK$/, ''); return mk.codeRe.test(c) ? mk.prefix + c : null; };

    if (p === '/api/screener') {
      if (SERVERLESS) await advance(mk, tf); else ensure(mk, tf);
      return sendJson(req, res, 200, screenerPayload(mk, tf));
    }
    if (p.startsWith('/api/analysis/') || p.startsWith('/api/ai/')) {
      const isAi = p.startsWith('/api/ai/');
      const code = toKey(p.slice(isAi ? 8 : 14));
      if (!code) return sendJson(req, res, 400, { error: 'kode tidak valid' });
      const an = await buildAnalysis(code, tf);
      if (!an) return sendJson(req, res, 404, { error: `Data ${bare(code)} tidak ditemukan` });
      if (an.tooShort) return sendJson(req, res, 422, { error: 'Data terlalu pendek untuk analisis' });
      if (!isAi) { delete an._tech; return sendJson(req, res, 200, an); }
      try {
        const key = [code, tf, Math.round(an.price), an.plan.action, Math.floor(Date.now() / 3600e3)].join('|');
        const out = await ai.narrate(key, aiPayload(an, mk), u.searchParams.get('refresh') === '1');
        return sendJson(req, res, 200, { ok: true, ...out });
      } catch (e) {
        return sendJson(req, res, 200, { ok: false, code: e.code || 'error', error: e.message });
      }
    }
    if (p === '/api/market') {
      // jumlah saham naik/turun butuh harga harian: tunggu scan dulu (langsung selesai bila cache masih segar)
      await scan(mk, '1d', SERVERLESS ? SCAN_BUDGET : Infinity);
      return sendJson(req, res, 200, await marketPayload(mk));
    }
    if (p.startsWith('/api/stock/')) {
      const code = toKey(p.slice(11));
      if (!code) return sendJson(req, res, 400, { error: 'kode tidak valid' });
      wanted[mk.id][tf] = Date.now();
      const out = await stockPayload(code, tf);
      return out ? sendJson(req, res, 200, out) : sendJson(req, res, 404, { error: `Data ${bare(code)} tidak ditemukan` });
    }
    // static
    let f = path.normalize(path.join(PUBLIC, p === '/' ? 'index.html' : p));
    if (!f.startsWith(PUBLIC) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e);
    sendJson(req, res, 500, { error: e.message });
  }
};

loadCache();
loadFund();
if (require.main === module) {
  http.createServer(handler).listen(PORT, () => {
    console.log(`Dashboard saham: http://localhost:${PORT}  (IDX ${codes.id.length} emiten, AS ${codes.us.length} simbol)`);
    ensure(MARKETS.id, '1d'); // pasar AS di-scan saat pertama kali diminta
    setTimeout(() => scanFundamentals(MARKETS.id).catch((e) => console.error(e)), 8000);
  });
}
module.exports = handler;
