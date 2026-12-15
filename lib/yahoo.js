// Pengambil data OHLCV dari Yahoo Finance. Simbol ditentukan lib/markets.js (IDX = <KODE>.JK, AS tanpa akhiran).
const { symbolOf } = require('./markets');
const TF = {
  '15m': { interval: '15m', range: '1mo', perDay: 26 },
  '1h': { interval: '60m', range: '3mo', perDay: 7 },
  '1d': { interval: '1d', range: '1y', perDay: 1 },
  '1wk': { interval: '1wk', range: '5y', perDay: 0.2 },
};

const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class NotFound extends Error {}

async function getChart(symbol, range, interval, extra = '', attempt = 0) {
  const host = HOSTS[attempt % HOSTS.length];
  const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false${extra}`;
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  } catch (e) {
    if (attempt < 3) { await sleep(400 * (attempt + 1)); return getChart(symbol, range, interval, extra, attempt + 1); }
    throw e;
  }
  if (res.status === 404) throw new NotFound(symbol);
  if (res.status === 429 || res.status >= 500) {
    if (attempt < 3) { await sleep(800 * (attempt + 1)); return getChart(symbol, range, interval, extra, attempt + 1); }
    throw new Error(`HTTP ${res.status}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json())?.chart?.result?.[0];
  if (!r || !r.timestamp) throw new NotFound(symbol);
  return r;
}

function toCandles(r) {
  const off = r.meta?.gmtoffset ?? 25200; // tampilkan waktu lokal bursa
  const q = r.indicators.quote[0];
  const c = { t: [], o: [], h: [], l: [], c: [], v: [] };
  for (let i = 0; i < r.timestamp.length; i++) {
    const o = q.open[i];
    let h = q.high[i], l = q.low[i], cl = q.close[i];
    // Yahoo sering belum mengisi close bar harian/mingguan terakhir (terutama saham AS) walau open/high/low sudah ada,
    // padahal harga penutupannya tersedia di meta. Tanpa ini hari bursa terakhir hilang dari chart.
    if (cl == null && i === r.timestamp.length - 1 && o != null && h != null && l != null) {
      const age = (r.meta?.regularMarketTime ?? 0) - r.timestamp[i];
      if (age >= 0 && age < 7 * 86400 && r.meta.regularMarketPrice != null) {
        cl = r.meta.regularMarketPrice; h = Math.max(h, cl); l = Math.min(l, cl);
      }
    }
    if (o == null || h == null || l == null || cl == null) continue;
    c.t.push(r.timestamp[i] + off);
    const r4 = (x) => Math.round(x * 1e4) / 1e4; // buang sisa pembulatan float (338.6499938964844)
    c.o.push(r4(o)); c.h.push(r4(h)); c.l.push(r4(l)); c.c.push(r4(cl)); c.v.push(q.volume[i] || 0);
  }
  return c;
}

async function fetchCandles(code, tf) {
  const cfg = TF[tf];
  const r = await getChart(symbolOf(code), cfg.range, cfg.interval);
  return { name: r.meta?.longName || r.meta?.shortName || code, c: toCandles(r) };
}

// Seri bebas (indeks, kurs, riwayat panjang). Mengembalikan candle + meta kutipan.
async function fetchSeries(code, range, interval) {
  const r = await getChart(symbolOf(code), range, interval);
  return { meta: r.meta, c: toCandles(r) };
}

// Riwayat dividen tunai (ex-date, jumlah per saham)
module.exports = { fetchCandles, fetchSeries, NotFound, TF, symbolOf, UA };
