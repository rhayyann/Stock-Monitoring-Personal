/* Modul indikator tambahan yang dipakai bersama oleh panel Analisis/Sinyal (Market Monitor) dan halaman Stock Monitor:
   Benjamin Graham, PBV Band, Dividen, Technical, Money Flow, dan Broker Summary (data diimpor pengguna). */
const Mod = (() => {
  const TTL = { profile: 30 * 60e3, pbv: 30 * 60e3, div: 60 * 60e3, tech: 3 * 60e3, flow: 3 * 60e3 };
  const URL_OF = { profile: (c) => `/api/profile/${c}`, pbv: (c) => `/api/pbv/${c}`, div: (c) => `/api/dividends/${c}`, tech: (c, tf) => `/api/technical/${c}?tf=${tf}`, flow: (c, tf) => `/api/flow/${c}?tf=${tf}` };
  const cache = new Map();
  const keyOf = (k, c, tf) => (k === 'tech' || k === 'flow' ? `${k}:${c}:${tf}` : `${k}:${c}`);

  const peek = (k, c, tf = state.tf) => { const h = cache.get(keyOf(k, c, tf)); return h && h.data !== undefined && Date.now() - h.at < TTL[k] ? h.data : undefined; };
  function get(k, c, tf = state.tf) {
    const key = keyOf(k, c, tf), h = cache.get(key);
    if (h && Date.now() - h.at < TTL[k]) return h.promise;
    const e = { at: Date.now(), data: undefined };
    e.promise = V.api(URL_OF[k](c, tf)).then((d) => { e.data = d; return d; }).catch((err) => { e.data = { error: err.message }; e.at = Date.now() - TTL[k] + 20e3; return e.data; }); // coba lagi setelah 20 dtk
    cache.set(key, e);
    return e.promise;
  }

  // ---------- util tampilan ----------
  const rp = (v) => (v == null || !isFinite(v) ? '—' : (v < 0 ? '-' : '') + 'Rp' + nf0.format(Math.abs(Math.round(v))));
  const x2 = (v) => (v == null || !isFinite(v) ? '—' : nf2.format(v) + '×');
  const pctT = (v, d = 1) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + (d === 0 ? nf0 : nf1).format(v * 100) + '%');
  const p1 = (v) => (v == null || !isFinite(v) ? '—' : nf1.format(v * 100) + '%');
  const mosBadge = (m) => (m == null ? '<span class="mut">—</span>' : `<span class="badge ${m >= 0.3 ? 'cheap' : m >= 0 ? 'fair' : 'rich'}">${pctT(m, 0)}</span>`);
  const msg = (t) => `<div class="msg-sm">${esc(t)}</div>`;
  const kpi = (a, b, c, extra = '') => `<div class="kpi"><small>${a}</small><b ${extra}>${b}</b>${c ? `<em>${c}</em>` : ''}</div>`;

  function spark(values, lines, h = 104) {
    const W = 300, pad = 5;
    const vals = values.filter((v) => v != null), all = vals.concat(lines.map((l) => l.v));
    let lo = Math.min(...all), hi = Math.max(...all);
    if (hi === lo) { hi += 1; lo -= 1; }
    const m = (hi - lo) * 0.06; lo -= m; hi += m;
    const X = (i) => pad + ((W - 2 * pad) * i) / Math.max(1, values.length - 1), Yv = (v) => pad + (h - 2 * pad) * (1 - (v - lo) / (hi - lo));
    let d = '';
    values.forEach((v, i) => { if (v != null) d += (d ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yv(v).toFixed(1); });
    const ls = lines.map((l) => `<line x1="${pad}" x2="${W - pad}" y1="${Yv(l.v).toFixed(1)}" y2="${Yv(l.v).toFixed(1)}" style="stroke:${l.color}" stroke-width="1" ${l.dash ? 'stroke-dasharray="4 3"' : ''}/>`).join('');
    return `<svg class="spark" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" style="height:${h}px">${ls}<path d="${d}" fill="none" style="stroke:var(--linec)" stroke-width="1.7"/></svg>`;
  }
  function barSvg(values, h = 56) {
    const W = 300, n = values.length, mx = Math.max(...values.map((v) => Math.abs(v || 0)), 0.01), bw = (W - 4) / n, mid = h / 2;
    return `<svg class="spark" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" style="height:${h}px"><line x1="0" x2="${W}" y1="${mid}" y2="${mid}" style="stroke:var(--line2)" stroke-width="1"/>${values.map((v, i) => (v == null ? '' : `<rect x="${(2 + i * bw).toFixed(1)}" width="${Math.max(bw - 0.6, 0.5).toFixed(1)}" y="${(v >= 0 ? mid - (v / mx) * (mid - 2) : mid).toFixed(1)}" height="${Math.max((Math.abs(v) / mx) * (mid - 2), 0.5).toFixed(1)}" style="fill:var(${v >= 0 ? '--up' : '--dn'})" opacity=".85"/>`)).join('')}</svg>`;
  }

  // ---------- Benjamin Graham ----------
  let Y = 7;
  try { const v = parseFloat(localStorage.getItem('idxgy')); if (v > 0) Y = v; } catch {}
  const R = {};
  R.graham = (code, { profile: p }) => {
    if (!p || p.error) return msg(p?.error || 'Data tidak tersedia.');
    const r = V.grahamCalc({ ...p.fd, price: p.price }, Y);
    if (r.gn == null && r.iv == null) return msg('EPS atau BVPS tidak positif, jadi rumus Graham tidak berlaku untuk emiten ini.');
    const cons = Math.min(...[r.gn, r.iv].filter((v) => v != null));
    const mosC = (cons - p.price) / cons;
    const verdict = mosC >= 0.3 ? ['good', 'Harga memberi margin of safety ≥ 30%'] : mosC >= 0 ? ['neutral', 'Di bawah nilai Graham, margin tipis'] : ['bad', 'Harga di atas nilai Graham'];
    return `<div class="verdict ${verdict[0]}" style="padding:9px 12px"><div class="v-label" style="font-size:14px">${verdict[1]}</div><div class="v-sub">Nilai konservatif ${rp(cons)} vs harga ${rp(p.price)} (MoS ${pctT(mosC, 0)}).</div></div>
      <table class="mini-tbl" style="margin-top:8px"><tr><td>Graham Number</td><td><b>${rp(r.gn)}</b> ${mosBadge(r.mos)}</td></tr><tr><td>Nilai intrinsik (g ${nf1.format(r.g)}%)</td><td><b>${rp(r.iv)}</b> ${mosBadge(r.mosIv)}</td></tr>
        <tr><td>Harga beli maks (MoS 30%)</td><td><b>${rp(cons * 0.7)}</b></td></tr><tr><td>PER · PBV</td><td><b>${x2(r.pe)} · ${x2(r.pb)}</b></td></tr><tr><td>Kriteria defensif</td><td><b>${r.passed}/${r.applicable}</b></td></tr></table>
      <div class="checks">${r.checks.filter((c) => c[1] != null).map((c) => `<span class="${c[1] ? 'ok' : 'no'}">${esc(c[0])}</span>`).join('')}</div>
      <label class="note-sm" style="display:block">Y obligasi <input class="mod-y" type="number" step="0.1" min="1" max="20" value="${Y}" style="width:60px;background:var(--card2);border:1px solid var(--line);border-radius:6px;padding:2px 6px;color:var(--tx)"> %</label>`;
  };

  // ---------- PBV Band ----------
  R.pbv = (code, { pbv: d }, compact) => {
    if (!d || d.error) return msg(d?.error || 'Data tidak tersedia.');
    if (!d.ok) return msg(d.reason);
    const cl = d.z <= -0.5 ? 'good' : d.z >= 0.5 ? 'bad' : 'neutral';
    const lines = [[d.bands.p2, 'var(--dn)', 0], [d.bands.p1, 'color-mix(in srgb, var(--dn) 60%, transparent)', 0], [d.bands.mean, 'var(--mut)', 1], [d.bands.m1, 'color-mix(in srgb, var(--up) 60%, transparent)', 0], [d.bands.m2, 'var(--up)', 0]].map(([v, color, dash]) => ({ v: Math.max(v, 0), color, dash }));
    return `<div class="verdict ${cl}" style="padding:9px 12px"><div class="v-label" style="font-size:14px">${esc(d.verdict)}</div><div class="v-sub">PBV ${x2(d.cur)} vs rata-rata ${x2(d.mean)} (z = ${nf2.format(d.z)}).</div></div>
      ${spark(d.pbv, lines, compact ? 96 : 120)}
      <div class="kpis k3" style="margin:8px 0">${kpi('PBV sekarang', x2(d.cur), '')}${kpi('Rata-rata ± σ', x2(d.mean), '± ' + nf2.format(d.sd))}${kpi('Persentil', nf0.format(d.pct) + '%', 'PBV ≤ sekarang')}</div>
      <table class="mini-tbl"><tr><td>Harga di +1σ</td><td><b>${rp(d.at.p1)}</b></td></tr><tr><td>Harga di rata-rata (${x2(d.bands.mean)})</td><td><b>${rp(d.at.mean)}</b></td></tr><tr><td>Harga di −1σ</td><td><b>${rp(d.at.m1)}</b></td></tr><tr><td>Harga di −2σ</td><td><b>${rp(d.at.m2)}</b></td></tr></table>
      <p class="note-sm">Berdasarkan ${d.t.length} minggu (±4 tahun laporan Yahoo). PBV rendah secara historis bukan jaminan murah.</p>`;
  };

  // ---------- Dividen ----------
  R.div = (code, { profile: p, div: dv }, compact) => {
    if (!p || p.error) return msg(p?.error || 'Data tidak tersedia.');
    const e = V.divEnrich({ ...p.fd, price: p.price });
    if (e.yld == null) return msg('Emiten ini tidak membayar dividen (atau datanya tidak tersedia di Yahoo).');
    const sb = e.safety ? `<span class="badge ${e.safety === 'aman' ? 'cheap' : e.safety === 'waspada' ? 'st-ext' : 'rich'}">${e.safety === 'aman' ? 'Aman' : e.safety === 'waspada' ? 'Waspada' : 'Berisiko'}</span>` : '—';
    return `<div class="kpis">${kpi('Dividend yield', p1(e.yld), e.avg5 ? 'rata-rata 5Y ' + p1(e.avg5) : '', 'class="up"')}${kpi('Payout', e.payout != null ? nf0.format(e.payout * 100) + '%' : '—', 'keamanan: ' + sb)}${kpi('DPS', e.dps ? nf2.format(e.dps) : '—', 'Rp per saham')}${kpi('Ex-date terakhir', e.exMs ? V.ts(e.exMs / 1000) : '—', e.upcoming ? `<span class="up">dalam ${e.days} hari</span>` : '')}</div>
      ${dv && !dv.error && dv.years?.length ? `<div class="h5" style="margin-top:6px">Dividen per tahun (Rp/saham)</div>${V.divBars(dv.years, dv.partialYears || [])}<div class="note-sm" style="margin:2px 0 0">Yield 12 bulan ${p1(dv.yieldTtm)} · CAGR ${dv.cagr == null ? '—' : p1(dv.cagr)}</div>` : dv?.error ? msg(dv.error) : ''}`;
  };

  // ---------- Technical ----------
  R.tech = (code, { tech: t }, compact) => {
    if (!t || t.error) return msg(t?.error || 'Data tidak tersedia.');
    const s = t.summary;
    const piv = t.pivots?.classic;
    const mini = piv ? `<div class="h5">Pivot classic${t.final ? '' : ' (bar sebelumnya)'}</div><table class="mini-tbl"><tr><td>R2 · R1</td><td><b class="dn">${fPrice(piv.r2)} · ${fPrice(piv.r1)}</b></td></tr><tr><td>Pivot</td><td><b>${fPrice(piv.p)}</b></td></tr><tr><td>S1 · S2</td><td><b class="up">${fPrice(piv.s1)} · ${fPrice(piv.s2)}</b></td></tr></table>` : '';
    const tables = compact ? '' : `<div class="twocol"><div><div class="h5">Osilator</div><table class="mini-tbl">${t.oscillators.map(V.sigRow).join('')}</table></div><div><div class="h5">Moving average</div><table class="mini-tbl">${t.movingAverages.map(V.sigRow).join('')}</table></div></div>`;
    return `${V.gauge(s.all.score)}<div class="gcounts"><span><b class="s">${s.all.sell}</b> Sell</span><span><b class="n">${s.all.neutral}</b> Neutral</span><span><b class="b">${s.all.buy}</b> Buy</span></div>
      <div class="kpis"><div class="kpi"><small>Osilator</small><b>${s.osc.label}</b><em>${s.osc.buy} buy · ${s.osc.sell} sell</em></div><div class="kpi"><small>Moving average</small><b>${s.ma.label}</b><em>${s.ma.buy} buy · ${s.ma.sell} sell</em></div></div>${mini}${tables}
      <p class="note-sm">${TF_LABEL[t.tf]} · ATR ${t.atr ? fPrice(t.atr) : '—'} (${t.atrPct ? nf1.format(t.atrPct) + '%' : '—'}).</p>`;
  };

  // ---------- Money Flow ----------
  const FST = { acc: ['Akumulasi', 'cheap', 'Dana masuk: CMF positif, OBV naik, volume hari naik lebih besar.'], acc_h: ['Akumulasi tersembunyi', 'fair', 'Harga turun/datar tetapi OBV dan CMF positif: indikasi pembelian diam-diam.'], dist: ['Distribusi', 'rich', 'Dana keluar: CMF negatif, OBV turun, volume hari turun lebih besar.'], dist_h: ['Distribusi tersembunyi', 'st-ext', 'Harga naik/datar tetapi OBV dan CMF negatif: kenaikan tidak didukung volume.'], neutral: ['Netral', 'na', 'Tidak ada pola aliran dana yang konsisten.'] };
  R.flow = (code, { flow: f }, compact) => {
    if (!f || f.error) return msg(f?.error || 'Data tidak tersedia.');
    const s = f.summary;
    if (!s) return msg('Data terlalu pendek.');
    const n = Math.min(f.t.length, 90), sl = (a) => a.slice(a.length - n);
    return `<div class="verdict ${s.st === 'acc' || s.st === 'acc_h' ? 'good' : s.st === 'dist' || s.st === 'dist_h' ? 'bad' : ''}" style="padding:9px 12px"><div class="v-label" style="font-size:14px">${FST[s.st][0]}</div><div class="v-sub">${FST[s.st][2]}</div></div>
      <div class="kpis">${kpi('CMF 20', (s.cmf > 0 ? '+' : '') + nf2.format(s.cmf), '> +0,1 akumulasi · < −0,1 distribusi', `class="${cls(s.cmf)}"`)}${kpi('MFI 14', s.mfi == null ? '—' : nf0.format(s.mfi), '< 20 jenuh jual · > 80 jenuh beli')}${kpi('Volume naik/turun', nf2.format(s.ud) + '×', '20 bar')}${kpi('Harga 20 bar', fPct(s.chg20, 1), '', `class="${cls(s.chg20)}"`)}</div>
      <div class="h5" style="margin-top:4px">OBV (${n} bar)</div>${spark(sl(f.obv), [], 70)}<div class="h5">CMF 20</div>${barSvg(sl(f.cmf), 52)}
      <p class="note-sm">Proksi dari harga &amp; volume, bukan data broker. Lihat bagian Broker Summary untuk data per broker.</p>`;
  };

  // ---------- Broker Summary (data diimpor pengguna) ----------
  const bkKey = (c) => `idxbroker:${c}`;
  const bkLoad = (c) => { try { return JSON.parse(localStorage.getItem(bkKey(c)) || 'null'); } catch { return null; } };
  const bkSave = (c, v) => { try { v ? localStorage.setItem(bkKey(c), JSON.stringify(v)) : localStorage.removeItem(bkKey(c)); } catch {} };

  // format baris: KODE <beli lot> <jual lot> | KODE <beli lot> <beli nilai> <jual lot> <jual nilai> | KODE <6 angka: lot, nilai, harga rata-rata untuk beli lalu jual>
  function parseBroker(text) {
    const rows = [], bad = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      let tok = line.split(/\t|;|\s{2,}/).map((x) => x.trim()).filter(Boolean);
      if (tok.length < 3) tok = line.split(/[\s,]+/).filter(Boolean);
      const code = (tok[0] || '').toUpperCase();
      if (!/^[A-Z]{2}$/.test(code)) { if (/[A-Za-z]/.test(line) && rows.length === 0 && bad.length === 0) continue; /* kemungkinan baris judul */ bad.push(line); continue; }
      const nums = tok.slice(1).map((x) => V.num(x));
      if (nums.some((n) => !isFinite(n))) { bad.push(line); continue; }
      let buyLot, sellLot, buyVal = null, sellVal = null;
      if (nums.length === 2) [buyLot, sellLot] = nums;
      else if (nums.length === 4) [buyLot, buyVal, sellLot, sellVal] = nums;
      else if (nums.length === 6) { [buyLot, buyVal, , sellLot, sellVal] = [nums[0], nums[1], nums[2], nums[3], nums[4]]; }
      else { bad.push(line); continue; }
      rows.push({ b: code, buyLot, sellLot, buyVal, sellVal });
    }
    return { rows, bad };
  }
  function analyzeBroker(rows) {
    const totB = rows.reduce((a, r) => a + r.buyLot, 0), totS = rows.reduce((a, r) => a + r.sellLot, 0);
    const list = rows.map((r) => ({ ...r, net: r.buyLot - r.sellLot, avgBuy: r.buyVal && r.buyLot ? r.buyVal / (r.buyLot * 100) : null, avgSell: r.sellVal && r.sellLot ? r.sellVal / (r.sellLot * 100) : null }));
    const buyers = list.filter((r) => r.net > 0).sort((a, b) => b.net - a.net), sellers = list.filter((r) => r.net < 0).sort((a, b) => a.net - b.net);
    const nb3 = buyers.slice(0, 3).reduce((a, r) => a + r.net, 0), ns3 = -sellers.slice(0, 3).reduce((a, r) => a + r.net, 0);
    const bias = nb3 + ns3 > 0 ? (nb3 - ns3) / (nb3 + ns3) : 0;
    const buyConc = totB ? list.slice().sort((a, b) => b.buyLot - a.buyLot).slice(0, 3).reduce((a, r) => a + r.buyLot, 0) / totB : 0;
    const sellConc = totS ? list.slice().sort((a, b) => b.sellLot - a.sellLot).slice(0, 3).reduce((a, r) => a + r.sellLot, 0) / totS : 0;
    const st = bias > 0.25 && nb3 / Math.max(totB, 1) > 0.05 ? 'acc' : bias < -0.25 && ns3 / Math.max(totS, 1) > 0.05 ? 'dist' : 'neutral';
    return { list, buyers, sellers, totB, totS, nb3, ns3, bias, buyConc, sellConc, st };
  }
  const BST = { acc: ['Akumulasi terpusat', 'good', 'Pembeli bersih terbesar menguasai lebih banyak volume daripada penjual bersih terbesar.'], dist: ['Distribusi terpusat', 'bad', 'Penjual bersih terbesar menguasai lebih banyak volume daripada pembeli bersih terbesar.'], neutral: ['Netral / tersebar', '', 'Tidak ada dominasi jelas antara pembeli dan penjual bersih.'] };
  function brokerBars(arr, sign, max, price) {
    return arr.map((r) => `<div class="hbar"><span class="bk">${r.b}</span><div class="bt"><i class="${sign > 0 ? 'bu' : 'se'}" style="width:${Math.max(2, (Math.abs(r.net) / max) * 100).toFixed(1)}%"></i></div><span class="bn ${sign > 0 ? 'up' : 'dn'}">${sign > 0 ? '+' : ''}${nf0.format(r.net)}</span>${(sign > 0 ? r.avgBuy : r.avgSell) ? `<small class="mut">@${fPrice(sign > 0 ? r.avgBuy : r.avgSell)}${price ? ` (${fPct(((price - (sign > 0 ? r.avgBuy : r.avgSell)) / (sign > 0 ? r.avgBuy : r.avgSell)) * 100, 1)})` : ''}</small>` : ''}</div>`).join('');
  }
  R.broker = (code, _d, compact) => {
    const saved = bkLoad(code), price = peek('profile', code)?.price;
    let body = '';
    if (saved && saved.rows?.length) {
      const a = analyzeBroker(saved.rows), top = compact ? 5 : 8, max = Math.max(a.buyers[0]?.net || 0, -(a.sellers[0]?.net || 0), 1);
      body = `<div class="verdict ${BST[a.st][1]}" style="padding:9px 12px"><div class="v-label" style="font-size:14px">${BST[a.st][0]}</div><div class="v-sub">${BST[a.st][2]} Data ${esc(saved.date || 'tanpa tanggal')}.</div></div>
        <div class="kpis k3" style="margin:8px 0">${kpi('Top-3 beli bersih', nf0.format(a.nb3) + ' lot', p1(a.totB ? a.nb3 / a.totB : 0) + ' dari beli', 'class="up"')}${kpi('Top-3 jual bersih', nf0.format(a.ns3) + ' lot', p1(a.totS ? a.ns3 / a.totS : 0) + ' dari jual', 'class="dn"')}${kpi('Konsentrasi top-3', p1(a.buyConc) + ' / ' + p1(a.sellConc), 'beli / jual')}</div>
        <div class="h5">Pembeli bersih terbesar</div>${brokerBars(a.buyers.slice(0, top), 1, max, price)}<div class="h5">Penjual bersih terbesar</div>${brokerBars(a.sellers.slice(0, top), -1, max, price)}
        <p class="note-sm">Angka dalam lot. Persentase di dalam kurung = posisi harga sekarang terhadap rata-rata broker tersebut (bila nilai transaksi disertakan).</p>`;
    } else body = `<div class="msg-sm">Belum ada data broker untuk ${esc(code)}. Yahoo Finance dan situs bursa tidak menyediakan broker summary yang bisa diambil otomatis, jadi tempel tabelnya dari aplikasi sekuritas Anda di bawah ini.</div>`;
    return `<div class="brk" data-code="${code}">${body}
      <details class="more brk-imp" ${saved?.rows?.length ? '' : 'open'}><summary>Impor / ubah data broker</summary>
        <input class="brk-date" placeholder="Tanggal/periode data, mis. 6 Nov 2026" value="${esc(saved?.date || '')}" style="width:100%;margin:6px 0;background:var(--card2);border:1px solid var(--line);border-radius:8px;padding:6px 8px;color:var(--tx);font-size:12px">
        <textarea class="brk-text" rows="6" spellcheck="false" placeholder="Tempel tabel broker summary (satu broker per baris):&#10;YP&#9;12.500&#9;9.800&#10;PD&#9;8.200&#9;15.300&#10;&#10;Kolom: KODE, Beli (lot), Jual (lot). Boleh juga KODE, Beli lot, Beli nilai, Jual lot, Jual nilai.">${esc(saved?.text || '')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn-sm pri" data-brk="save">Simpan &amp; analisis</button><button class="btn-sm" data-brk="clear">Hapus</button><span class="note-sm brk-msg" style="margin:0"></span></div>
        <p class="note-sm">Salin langsung dari tabel (pemisah tab) atau pakai titik koma. Data disimpan di browser ini saja. Kode broker 2 huruf (mis. YP, PD, CC).</p></details></div>`;
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-brk]'); if (!b) return;
    const root = b.closest('.brk'), code = root.dataset.code, msgEl = root.querySelector('.brk-msg');
    if (b.dataset.brk === 'clear') { bkSave(code, null); refreshBroker(code); return; }
    const text = root.querySelector('.brk-text').value, { rows, bad } = parseBroker(text);
    if (!rows.length) { msgEl.textContent = 'Tidak ada baris yang terbaca. Periksa format (KODE, beli lot, jual lot).'; msgEl.style.color = 'var(--dn)'; return; }
    bkSave(code, { date: root.querySelector('.brk-date').value.trim(), text, rows });
    refreshBroker(code, bad.length ? `${rows.length} baris terbaca, ${bad.length} baris dilewati.` : '');
  });
  document.addEventListener('change', (e) => {
    const t = e.target; if (!t.classList?.contains('mod-y')) return;
    Y = Math.min(20, Math.max(1, parseFloat(t.value) || 7)); try { localStorage.setItem('idxgy', String(Y)); } catch {}
    document.querySelectorAll('[data-mod="graham"] .modbody').forEach((el) => { const c = el.closest('[data-code]')?.dataset.code || V.sym(); fillBody('graham', el, c, el.dataset.compact === '1'); });
  });
  function refreshBroker(code, note) {
    document.querySelectorAll('[data-mod="broker"] .modbody').forEach((el) => {
      if ((el.closest('[data-code]')?.dataset.code || V.sym()) !== code) return;
      fillBody('broker', el, code, el.dataset.compact === '1');
      if (note) { const m = el.querySelector('.brk-msg'); if (m) m.textContent = note; }
    });
    document.dispatchEvent(new CustomEvent('idxbroker', { detail: code }));
  }

  // ---------- registri bagian & pemasangan ----------
  const SEC = {
    graham: { title: 'Benjamin Graham', need: ['profile'] },
    pbv: { title: 'PBV Band', need: ['pbv'] },
    div: { title: 'Dividen', need: ['profile', 'div'] },
    tech: { title: 'Technical', need: ['tech'] },
    flow: { title: 'Money Flow (proksi)', need: ['flow'] },
    broker: { title: 'Broker Summary', need: [] },
  };
  function fillBody(kind, el, code, compact) {
    el.dataset.compact = compact ? '1' : '0';
    const need = SEC[kind].need, tf = state.tf;
    const have = need.map((k) => peek(k, code, tf));
    const render = (vals) => { el.innerHTML = R[kind](code, Object.fromEntries(need.map((k, i) => [k, vals[i]])), compact); };
    if (have.every((v) => v !== undefined)) return render(have);
    el.innerHTML = '<div class="skel"></div><div class="skel" style="width:70%"></div>';
    Promise.all(need.map((k) => get(k, code, tf))).then((vals) => { if (el.isConnected && state.tf === tf) render(vals); });
  }
  const openPref = (k) => { try { return localStorage.getItem('idxmod:' + k) !== '0'; } catch { return true; } };
  function mount(host, kinds, code, compact = true) {
    host.querySelector('.modwrap')?.remove();
    const wrap = document.createElement('div');
    wrap.className = 'modwrap'; wrap.dataset.code = code;
    wrap.innerHTML = kinds.map((k) => `<details class="mod" data-mod="${k}" ${openPref(k) ? 'open' : ''}><summary>${SEC[k].title}</summary><div class="modbody"></div></details>`).join('');
    host.appendChild(wrap);
    wrap.querySelectorAll('details.mod').forEach((d) => {
      d.addEventListener('toggle', () => { try { localStorage.setItem('idxmod:' + d.dataset.mod, d.open ? '1' : '0'); } catch {} });
      fillBody(d.dataset.mod, d.querySelector('.modbody'), code, compact);
    });
  }

  // chart sederhana untuk halaman Stock Monitor
  function newChart(box) {
    const ch = LW.createChart(box, {
      autoSize: true,
      layout: { background: { type: 'solid', color: COL.bg }, textColor: COL.mut, fontSize: 11 },
      grid: { vertLines: { color: COL.grid }, horzLines: { color: COL.grid } },
      rightPriceScale: { borderColor: COL.line }, timeScale: { borderColor: COL.line },
      crosshair: { mode: LW.CrosshairMode.Normal, vertLine: { color: COL.cross, labelBackgroundColor: COL.cross }, horzLine: { color: COL.cross, labelBackgroundColor: COL.cross } },
    });
    V.charts.push(ch);
    return ch;
  }

  return { get, peek, SEC, R, mount, fillBody, newChart, rp, x2, pctT, p1, FST, analyzeBroker, parseBroker, bkLoad, getY: () => Y };
})();

// ---- sambungkan ke panel Analisis & Sinyal di Market Monitor ----
(function () {
  const origA = renderAnalysis;
  renderAnalysis = function () {
    origA();
    if (state.analysis && state.analysis.code === state.code) Mod.mount($('#paneAn'), ['graham', 'pbv', 'div'], state.code, true);
  };
  const origS = renderSignals;
  renderSignals = function () {
    origS();
    if (state.stock && state.stock.code === state.code) {
      Mod.mount($('#paneSig'), ['tech', 'flow', 'broker'], state.code, true);
      const wrap = $('#paneSig .modwrap');
      if (wrap) wrap.insertAdjacentHTML('beforeend', '<button class="btn-sm" style="margin-top:12px;width:100%" id="openMon">Buka semua indikator di Stock Monitor →</button>');
    }
  };
  document.addEventListener('click', (e) => { if (e.target.closest('#openMon')) V.setView('mon'); });
})();
