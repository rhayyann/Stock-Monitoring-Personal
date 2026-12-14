// Aturan per pasar. Kunci internal emiten AS diberi awalan "US:" (mis. "US:META") agar tidak bertabrakan
// dengan kode IDX yang sama (META juga ada di IDX). Semua cache dan store memakai kunci internal ini.
const nf = (d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = nf(0), n2 = nf(2);

// fraksi harga Bursa Efek Indonesia
const idxTick = (p) => (p < 200 ? 1 : p < 500 ? 2 : p < 2000 ? 5 : p < 5000 ? 10 : 25);

function market(def) {
  const m = { ...def };
  m.roundTick = (p, dir = 'nearest') => {
    const t = m.tick(p), q = p / t;
    const r = (dir === 'down' ? Math.floor(q + 1e-9) : dir === 'up' ? Math.ceil(q - 1e-9) : Math.round(q)) * t;
    return +r.toFixed(4);
  };
  return m;
}

const MARKETS = {
  id: market({
    id: 'id', prefix: '', suffix: '.JK', currency: 'IDR', exchange: 'Bursa Efek Indonesia', tz: 'Asia/Jakarta',
    openMin: 9 * 60, closeMin: 16 * 60, codeRe: /^[A-Z0-9]{2,6}$/,
    tick: idxTick, fmt: (v) => n0.format(Math.round(v)), num: (v) => n0.format(Math.round(v)),
    indices: [['^JKSE', 'IHSG']], minMoverValue: 5e8,
    valuation: { coe: +process.env.COST_OF_EQUITY || 0.12, g: +process.env.LONG_TERM_GROWTH || 0.05, per: { bank: 12, fin: 11, other: 11 }, pbv: { bank: 1.8, fin: 1.2, other: 1.2 }, perRange: [6, 22], pbvMax: 4, roeMax: 0.35, peerPer: [2, 50], peerPbv: [0.1, 12] },
  }),
  us: market({
    id: 'us', prefix: 'US:', suffix: '', currency: 'USD', exchange: 'bursa Amerika Serikat (NYSE/Nasdaq)', tz: 'America/New_York',
    openMin: 9 * 60 + 30, closeMin: 16 * 60, codeRe: /^[A-Z0-9]{1,6}([.-][A-Z]{1,2})?$/,
    tick: () => 0.01, fmt: (v) => `$${n2.format(v)}`, num: (v) => n2.format(v),
    indices: [['^GSPC', 'S&P 500'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow']], minMoverValue: 1e8,
    valuation: { coe: +process.env.US_COST_OF_EQUITY || 0.10, g: +process.env.US_LONG_TERM_GROWTH || 0.035, per: { bank: 12, fin: 15, other: 20 }, pbv: { bank: 1.3, fin: 2, other: 3 }, perRange: [8, 35], pbvMax: 10, roeMax: 0.6, peerPer: [3, 80], peerPbv: [0.2, 40] },
  }),
};

const marketById = (id) => MARKETS[id === 'us' ? 'us' : 'id'];
const marketOf = (key) => (key.startsWith('US:') ? MARKETS.us : MARKETS.id);
const bare = (key) => key.replace(/^US:/, '');
// simbol Yahoo dari kunci internal; indeks (^...) dan kurs (...=X) dipakai apa adanya
const symbolOf = (key) => (key.startsWith('^') || key.includes('=') ? key : bare(key).replace('.', '-') + marketOf(key).suffix);

// ---------- jam bursa (mengikuti zona waktu bursa, termasuk DST) ----------
const formatters = new Map();
function localParts(ms, tz) {
  let f = formatters.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); formatters.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { weekend: p.weekday === 'Sat' || p.weekday === 'Sun', y: +p.year, m: +p.month, d: +p.day, min: +p.hour * 60 + +p.minute };
}
const offsetMs = (ms, tz) => { const p = localParts(ms, tz); return Date.UTC(p.y, p.m - 1, p.d, 0, p.min) - Math.floor(ms / 60000) * 60000; };

function isOpen(mk, ms = Date.now()) {
  const p = localParts(ms, mk.tz);
  return !p.weekend && p.min >= mk.openMin && p.min < mk.closeMin;
}
// 15 menit setelah penutupan hari bursa terakhir yang sudah lewat (hari libur tidak diperhitungkan)
function lastCloseTs(mk, ms = Date.now()) {
  for (let i = 0; i < 8; i++) {
    const t = ms - i * 86400e3, p = localParts(t, mk.tz);
    if (p.weekend) continue;
    const close = Date.UTC(p.y, p.m - 1, p.d, 0, mk.closeMin + 15) - offsetMs(t, mk.tz);
    if (close <= ms) return close;
  }
  return 0;
}

module.exports = { MARKETS, marketById, marketOf, bare, symbolOf, isOpen, lastCloseTs };
