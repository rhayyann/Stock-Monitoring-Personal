// Proksi aliran dana dari harga & volume (BUKAN data broker). Dipakai di tab "Money Flow".
const nulls = (n) => new Array(n).fill(null);

function series(c) {
  const n = c.t.length;
  const mfm = c.c.map((v, i) => (c.h[i] === c.l[i] ? 0 : ((v - c.l[i]) - (c.h[i] - v)) / (c.h[i] - c.l[i])));
  const obv = [0], adl = [mfm[0] * c.v[0]];
  for (let i = 1; i < n; i++) {
    obv.push(obv[i - 1] + (c.c[i] > c.c[i - 1] ? c.v[i] : c.c[i] < c.c[i - 1] ? -c.v[i] : 0));
    adl.push(adl[i - 1] + mfm[i] * c.v[i]);
  }
  const cmf = nulls(n);
  for (let i = 19; i < n; i++) {
    let mv = 0, vv = 0;
    for (let j = i - 19; j <= i; j++) { mv += mfm[j] * c.v[j]; vv += c.v[j]; }
    cmf[i] = vv ? mv / vv : 0;
  }
  const tp = c.c.map((v, i) => (c.h[i] + c.l[i] + v) / 3), mfi = nulls(n);
  for (let i = 14; i < n; i++) {
    let pos = 0, neg = 0;
    for (let j = i - 13; j <= i; j++) { const f = tp[j] * c.v[j]; if (tp[j] > tp[j - 1]) pos += f; else if (tp[j] < tp[j - 1]) neg += f; }
    mfi[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  }
  return { cmf, obv, adl, mfi };
}

function summary(c, s = series(c)) {
  const n = c.t.length, i = n - 1;
  if (n < 30) return null;
  let up = 0, dn = 0, vol = 0;
  for (let j = n - 20; j < n; j++) { vol += c.v[j]; if (c.c[j] > c.c[j - 1]) up += c.v[j]; else if (c.c[j] < c.c[j - 1]) dn += c.v[j]; }
  const avgVol = vol / 20 || 1;
  const obvSlope = (s.obv[i] - s.obv[i - 20]) / (avgVol * 20);   // perubahan OBV 20 bar, dinormalisasi volume
  const chg20 = ((c.c[i] - c.c[i - 20]) / c.c[i - 20]) * 100;
  const cmf = s.cmf[i], ud = dn ? up / dn : up ? 9.99 : 1;
  let st = 'neutral';
  if (cmf >= 0.1 && obvSlope > 0 && ud > 1.1) st = 'acc';
  else if (cmf <= -0.1 && obvSlope < 0 && ud < 0.9) st = 'dist';
  else if (chg20 <= 0 && obvSlope > 0.05 && cmf > 0.05) st = 'acc_h';
  else if (chg20 >= 0 && obvSlope < -0.05 && cmf < -0.05) st = 'dist_h';
  return { cmf: +cmf.toFixed(3), mfi: s.mfi[i] == null ? null : +s.mfi[i].toFixed(1), ud: +Math.min(ud, 9.99).toFixed(2), obv: +obvSlope.toFixed(2), chg20: +chg20.toFixed(1), st };
}

const flowSummary = (c) => summary(c);
function flowDetail(c) {
  const s = series(c);
  return { ...s, summary: summary(c, s) };
}

module.exports = { flowSummary, flowDetail };
