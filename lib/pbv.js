// PBV Band: rasio harga terhadap nilai buku per saham (BVPS) dari waktu ke waktu, dengan band rata-rata ± simpangan baku.
// BVPS dihitung dari ekuitas pemegang saham / jumlah saham tiap laporan (tahunan + kuartalan) dan berlaku mulai
// tanggal laporan + jeda publikasi. Untuk emiten yang melapor dalam USD, nilai dikonversi dengan kurs USDIDR.
const LAG_DAYS = 45;
const DAY = 86400;

function nearestFx(fx, dateStr) {
  if (!fx || !fx.t.length) return null;
  const t = Date.parse(dateStr) / 1000;
  let best = null;
  for (let i = 0; i < fx.t.length; i++) { if (fx.t[i] <= t + 7 * DAY) best = fx.c[i]; else break; }
  return best ?? fx.c[0];
}

function buildPbv({ weekly, ts, foreign, fx, price }) {
  if (!weekly || weekly.t.length < 30) return { ok: false, reason: 'Riwayat harga mingguan tidak cukup.' };
  if (!ts || !ts.equity.length) return { ok: false, reason: 'Yahoo Finance tidak menyediakan riwayat ekuitas untuk emiten ini.' };
  if (foreign && !(fx && fx.t.length)) return { ok: false, reason: 'Kurs USDIDR tidak tersedia untuk konversi laporan non-rupiah.' };

  const points = [];
  for (const e of ts.equity) {
    const tE = Date.parse(e.d);
    let sh = null, bestDiff = Infinity;
    for (const s of ts.shares) { const diff = Math.abs(Date.parse(s.d) - tE); if (diff < bestDiff) { bestDiff = diff; sh = s.v; } }
    if (!sh && ts.shares.length) sh = ts.shares[ts.shares.length - 1].v;
    if (!sh || e.v <= 0) continue;
    let bvps = e.v / sh;
    if (foreign) { const rate = nearestFx(fx, e.d); if (!rate) continue; bvps *= rate; }
    points.push({ asOf: e.d, eff: Math.floor(tE / 1000) + LAG_DAYS * DAY, equity: e.v, shares: sh, bvps });
  }
  points.sort((a, b) => a.eff - b.eff);
  if (!points.length) return { ok: false, reason: 'Data ekuitas tidak valid.' };

  const t = [], close = [], bvps = [], pbv = [];
  for (let i = 0; i < weekly.t.length; i++) {
    let p = null;
    for (const q of points) { if (q.eff <= weekly.t[i]) p = q; else break; }
    if (!p) continue;
    t.push(weekly.t[i]); close.push(weekly.c[i]); bvps.push(p.bvps); pbv.push(weekly.c[i] / p.bvps);
  }
  // titik terakhir memakai harga terkini agar konsisten dengan PBV sekarang
  if (price > 0 && t.length) { close[t.length - 1] = price; pbv[t.length - 1] = price / bvps[t.length - 1]; }
  if (pbv.length < 20) return { ok: false, reason: 'Riwayat ekuitas Yahoo terlalu pendek untuk membentuk band (kurang dari 20 minggu).' };

  const mean = pbv.reduce((a, b) => a + b, 0) / pbv.length;
  const sd = Math.sqrt(pbv.reduce((a, b) => a + (b - mean) ** 2, 0) / pbv.length);
  const bvNow = points[points.length - 1].bvps;
  const cur = price / bvNow;
  const z = sd > 0 ? (cur - mean) / sd : 0;
  const pct = (pbv.filter((v) => v <= cur).length / pbv.length) * 100;
  const sorted = [...pbv].sort((a, b) => a - b);
  const bands = { m2: mean - 2 * sd, m1: mean - sd, mean, p1: mean + sd, p2: mean + 2 * sd };
  const at = Object.fromEntries(Object.entries(bands).map(([k, v]) => [k, Math.max(v, 0) * bvNow]));
  const verdict = z <= -1.5 ? 'Sangat murah secara historis' : z <= -0.5 ? 'Murah secara historis' : z <= 0.5 ? 'Wajar (dekat rata-rata)' : z <= 1.5 ? 'Mahal secara historis' : 'Sangat mahal secara historis';
  return {
    ok: true, t, close, bvps, pbv, mean, sd, bands, at, bvNow, cur, z, pct, verdict, min: sorted[0], max: sorted[sorted.length - 1],
    points: points.map((p) => ({ asOf: p.asOf, equity: p.equity, shares: p.shares, bvps: p.bvps })),
    notes: [
      `BVPS dihitung dari ekuitas / jumlah saham tiap laporan, berlaku ${LAG_DAYS} hari setelah tanggal laporan. Yahoo hanya menyediakan sekitar 4 tahun laporan tahunan + beberapa kuartal terakhir, sehingga band hanya mencakup periode itu.`,
      ...(foreign ? ['Emiten melapor dalam USD: BVPS dikonversi dengan kurs USDIDR pada tanggal laporan, sehingga pergerakan kurs ikut memengaruhi band.'] : []),
    ],
  };
}

module.exports = { buildPbv };
