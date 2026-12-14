// Ringkasan indikator teknikal gaya "Technicals": osilator, moving average, dan pivot point.
const { ema, sma, macd, rsi, stochRsi, atr } = require('./indicators');
const { MARKETS } = require('./markets');

const nulls = (n) => new Array(n).fill(null);

function stochKD(h, l, c, n = 14, ks = 3, ds = 3) {
  const raw = nulls(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - n + 1; j <= i; j++) { if (h[j] > hi) hi = h[j]; if (l[j] < lo) lo = l[j]; }
    raw[i] = hi === lo ? 50 : ((c[i] - lo) / (hi - lo)) * 100;
  }
  const k = sma(raw, ks);
  return { k, d: sma(k, ds) };
}

function cci(h, l, c, n = 20) {
  const tp = c.map((v, i) => (h[i] + l[i] + v) / 3), m = sma(tp, n), out = nulls(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let md = 0;
    for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m[i]);
    md /= n;
    out[i] = md === 0 ? 0 : (tp[i] - m[i]) / (0.015 * md);
  }
  return out;
}

function williamsR(h, l, c, n = 14) {
  const out = nulls(c.length);
  for (let i = n - 1; i < c.length; i++) {
    let hi = -Infinity, lo = Infinity;
    for (let j = i - n + 1; j <= i; j++) { if (h[j] > hi) hi = h[j]; if (l[j] < lo) lo = l[j]; }
    out[i] = hi === lo ? -50 : ((hi - c[i]) / (hi - lo)) * -100;
  }
  return out;
}

function adx(h, l, c, n = 14) {
  const len = c.length, pdi = nulls(len), mdi = nulls(len), adxv = nulls(len);
  let sTR = 0, sP = 0, sM = 0, dxSum = 0, dxCnt = 0, prevAdx = null;
  for (let i = 1; i < len; i++) {
    const up = h[i] - h[i - 1], dn = l[i - 1] - l[i];
    const pdm = up > dn && up > 0 ? up : 0, mdm = dn > up && dn > 0 ? dn : 0;
    const tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
    if (i <= n) { sTR += tr; sP += pdm; sM += mdm; if (i < n) continue; }
    else { sTR = sTR - sTR / n + tr; sP = sP - sP / n + pdm; sM = sM - sM / n + mdm; }
    pdi[i] = sTR ? (100 * sP) / sTR : 0; mdi[i] = sTR ? (100 * sM) / sTR : 0;
    const dx = pdi[i] + mdi[i] ? (100 * Math.abs(pdi[i] - mdi[i])) / (pdi[i] + mdi[i]) : 0;
    if (prevAdx == null) { dxSum += dx; if (++dxCnt === n) { prevAdx = dxSum / n; adxv[i] = prevAdx; } }
    else { prevAdx = (prevAdx * (n - 1) + dx) / n; adxv[i] = prevAdx; }
  }
  return { adx: adxv, pdi, mdi };
}

function label(score) {
  return score >= 0.5 ? 'Strong Buy' : score >= 0.1 ? 'Buy' : score <= -0.5 ? 'Strong Sell' : score <= -0.1 ? 'Sell' : 'Neutral';
}
function tally(items) {
  const b = items.filter((x) => x.signal === 'buy').length, s = items.filter((x) => x.signal === 'sell').length, n = items.length - b - s;
  const score = items.length ? (b - s) / items.length : 0;
  return { buy: b, sell: s, neutral: n, score, label: label(score) };
}

// final = bar terakhir sudah selesai (bursa tutup). Pivot dihitung dari bar yang sudah selesai.
function technical(c, final = true, mk = MARKETS.id) {
  const n = c.t.length;
  if (n < 35) return null;
  const i = n - 1, p = i - 1, C = c.c[i];
  const osc = [], mas = [];
  const add = (arr, name, value, signal, d = 2) => arr.push({ name, value: value == null ? null : +value.toFixed(d), signal: value == null ? 'neutral' : signal });

  const r = rsi(c.c, 14)[i];
  add(osc, 'RSI (14)', r, r < 30 ? 'buy' : r > 70 ? 'sell' : 'neutral');
  const st = stochKD(c.h, c.l, c.c);
  add(osc, 'Stochastic %K (14,3,3)', st.k[i], st.k[i] < 20 && st.k[i] > st.d[i] ? 'buy' : st.k[i] > 80 && st.k[i] < st.d[i] ? 'sell' : 'neutral');
  const cc = cci(c.h, c.l, c.c);
  add(osc, 'CCI (20)', cc[i], cc[i] < -100 && cc[i] > cc[p] ? 'buy' : cc[i] > 100 && cc[i] < cc[p] ? 'sell' : 'neutral');
  const ad = adx(c.h, c.l, c.c);
  add(osc, 'ADX (14)', ad.adx[i], ad.adx[i] > 20 && ad.pdi[i] > ad.mdi[i] ? 'buy' : ad.adx[i] > 20 && ad.pdi[i] < ad.mdi[i] ? 'sell' : 'neutral');
  const hl2 = c.h.map((v, k) => (v + c.l[k]) / 2), s5 = sma(hl2, 5), s34 = sma(hl2, 34);
  const aoArr = s5.map((v, k) => (v != null && s34[k] != null ? v - s34[k] : null));
  add(osc, 'Awesome Oscillator', aoArr[i], aoArr[i] > 0 && aoArr[i] > aoArr[p] ? 'buy' : aoArr[i] < 0 && aoArr[i] < aoArr[p] ? 'sell' : 'neutral');
  const mom = (k) => (k >= 10 ? c.c[k] - c.c[k - 10] : null);
  add(osc, 'Momentum (10)', mom(i), mom(i) > mom(p) ? 'buy' : mom(i) < mom(p) ? 'sell' : 'neutral');
  const m = macd(c.c);
  add(osc, 'MACD (12,26,9)', m.line[i], m.line[i] > m.signal[i] ? 'buy' : m.line[i] < m.signal[i] ? 'sell' : 'neutral');
  const sr = stochRsi(c.c).k[i];
  add(osc, 'Stochastic RSI (14)', sr, sr < 20 ? 'buy' : sr > 80 ? 'sell' : 'neutral');
  const wr = williamsR(c.h, c.l, c.c)[i];
  add(osc, 'Williams %R (14)', wr, wr < -80 ? 'buy' : wr > -20 ? 'sell' : 'neutral');

  for (const k of [10, 20, 30, 50, 100, 200]) {
    if (n < k) continue;
    const e = ema(c.c, k)[i], s = sma(c.c, k)[i];
    add(mas, `EMA ${k}`, e, C > e ? 'buy' : 'sell');
    add(mas, `SMA ${k}`, s, C > s ? 'buy' : 'sell');
  }

  const piv = (() => {
    const q = final ? i : p;
    if (q < 1) return null;
    const H = c.h[q], L = c.l[q], Cl = c.c[q], P = (H + L + Cl) / 3, R = H - L, t = (v) => mk.roundTick(Math.max(v, 0.01));
    return {
      base: { h: H, l: L, c: Cl },
      classic: { s3: t(L - 2 * (H - P)), s2: t(P - R), s1: t(2 * P - H), p: t(P), r1: t(2 * P - L), r2: t(P + R), r3: t(H + 2 * (P - L)) },
      fibonacci: { s3: t(P - R), s2: t(P - 0.618 * R), s1: t(P - 0.382 * R), p: t(P), r1: t(P + 0.382 * R), r2: t(P + 0.618 * R), r3: t(P + R) },
      camarilla: { s4: t(Cl - (1.1 * R) / 2), s3: t(Cl - (1.1 * R) / 4), s2: t(Cl - (1.1 * R) / 6), s1: t(Cl - (1.1 * R) / 12), r1: t(Cl + (1.1 * R) / 12), r2: t(Cl + (1.1 * R) / 6), r3: t(Cl + (1.1 * R) / 4), r4: t(Cl + (1.1 * R) / 2) },
    };
  })();

  const a = atr(c.h, c.l, c.c, 14)[i];
  return {
    price: C, atr: a, atrPct: a ? (a / C) * 100 : null,
    oscillators: osc, movingAverages: mas, pivots: piv,
    summary: { osc: tally(osc), ma: tally(mas), all: tally([...osc, ...mas]) },
  };
}

// versi ringkas untuk daftar screener
function techSummary(c) {
  const t = technical(c, true);
  if (!t) return null;
  const s = t.summary;
  const rsiV = t.oscillators[0].value;
  return { s: +s.all.score.toFixed(2), l: s.all.label, o: [s.osc.buy, s.osc.sell, s.osc.neutral], m: [s.ma.buy, s.ma.sell, s.ma.neutral], rsi: rsiV };
}

module.exports = { technical, techSummary, label };
