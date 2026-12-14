/* Tab: Benjamin Graham, PBV Band, Averaging Down */
(function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const x2 = (v) => (v == null || !isFinite(v) ? '—' : nf2.format(v) + '×');
  const rp = (v) => (v == null || !isFinite(v) ? '—' : M.money(v));
  const pctTxt = (v, d = 1) => (v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + (d === 1 ? nf1 : nf2).format(v * 100) + '%');
  const mosBadge = (m) => (m == null ? '<span class="mut">—</span>' : `<span class="badge ${m >= 0.3 ? 'cheap' : m >= 0 ? 'fair' : 'rich'}">${pctTxt(m, 0)}</span>`);

  // pemuat fundamental bersama (Graham & Dividend): polling selama server masih mengisi data
  V.loadFund = async (viewName, cb) => {
    try {
      const d = await V.api('/api/fundamentals');
      if (V.cur !== viewName) return;
      V.fund = d; cb(d, null);
      if (d.pending) V.after(() => V.loadFund(viewName, cb), 3000);
    } catch (e) {
      if (V.cur !== viewName) return;
      cb(null, e); V.after(() => V.loadFund(viewName, cb), 8000);
    }
  };

  // ======================= BENJAMIN GRAHAM =======================
  V.views.graham = (() => {
    const S = { cat: 'all', mos: M.grahamMos, crit: '0', y: M.grahamY, q: '', sort: { key: 'mos', dir: -1 }, sel: null };
    let data = null;
    const COLS = [['code', 'Emiten', 'l'], ['price', 'Harga'], ['eps', 'EPS'], ['bvps', 'BVPS'], ['gn', 'Graham Number'], ['mos', 'MoS (GN)'], ['iv', 'Nilai intrinsik'], ['mosIv', 'MoS (intrinsik)'], ['pe', 'PER'], ['pb', 'PBV'], ['passed', 'Kriteria']];

    function calc(r, Y) {
      const eps = r.eps, bv = r.bvps;
      const gn = eps > 0 && bv > 0 ? Math.sqrt(22.5 * eps * bv) : null;
      const g = clamp((r.fg ?? r.cagr ?? 0.05) * 100, 0, 15);
      const iv = eps > 0 && Y > 0 ? (eps * (8.5 + 2 * g) * 4.4) / Y : null;
      const pe = eps > 0 ? r.price / eps : null, pb = bv > 0 ? r.price / bv : null;
      const checks = [
        ['PER ≤ 15×', pe != null ? pe <= 15 : null], ['PBV ≤ 1,5×', pb != null ? pb <= 1.5 : null], ['PER × PBV ≤ 22,5', pe != null && pb != null ? pe * pb <= 22.5 : null],
        ['Laba positif', eps != null ? eps > 0 : null], ['DER ≤ 1×', r.fin ? null : r.der != null ? r.der <= 1 : null], ['Current ratio ≥ 1,5', r.fin ? null : r.cr != null ? r.cr >= 1.5 : null],
        ['Membayar dividen', (r.divRate > 0 || r.divYield > 0) ? true : (r.divRate === 0 || r.divYield === 0 ? false : null)], ['Laba tumbuh (CAGR)', r.cagr != null ? r.cagr > 0 : null],
      ];
      const app = checks.filter((c) => c[1] != null);
      return { ...r, gn, g, iv, pe, pb, checks, passed: app.filter((c) => c[1]).length, applicable: app.length, mos: gn ? (gn - r.price) / gn : null, mosIv: iv ? (iv - r.price) / iv : null };
    }

    function view() {
      if (!data) return [];
      const q = S.q.toLowerCase();
      let rows = data.rows.filter((r) => r.avgVal >= M.grahamLiq).map((r) => calc(r, S.y));
      rows = rows.filter((r) => r.gn != null);
      if (S.mos !== 'all') rows = rows.filter((r) => r.mos != null && r.mos * 100 >= +S.mos);
      if (+S.crit) rows = rows.filter((r) => r.passed >= +S.crit);
      if (q) rows = rows.filter((r) => (r.code + ' ' + r.name).toLowerCase().includes(q));
      return rows;
    }

    function render() {
      const el = $('#grBody'); if (!el) return;
      if (!data) { el.innerHTML = '<tr><td colspan="11" class="msg">Memuat data fundamental…</td></tr>'; return; }
      const base = view();
      $('#grCats').innerHTML = V.catTabsHtml(base, S.cat);
      const rows = base.filter((r) => V.inCat(r, S.cat)).sort(V.sorter(S.sort.key, S.sort.dir, (r, k) => r[k]));
      $('#grCount').textContent = `${rows.length} emiten${data.pending ? ' · data fundamental masih dimuat ' + data.loaded + '/' + data.total : ''}`;
      $('#grHead').innerHTML = V.thHtml(COLS, S.sort);
      el.innerHTML = rows.map((r) => `<tr data-code="${r.code}" class="${r.code === S.sel ? 'sel' : ''}">
        <td class="l"><div class="sym"><b>${r.code}</b><span>${esc(shortName(r.name))}</span></div></td>
        <td>${fPrice(r.price)}</td><td>${fPrice(r.eps)}</td><td>${fPrice(r.bvps)}</td><td><b>${fPrice(r.gn)}</b></td><td>${mosBadge(r.mos)}</td>
        <td>${r.iv ? fPrice(r.iv) : '—'}<small class="sub">g ${nf1.format(r.g)}%</small></td><td>${mosBadge(r.mosIv)}</td>
        <td>${x2(r.pe)}</td><td>${x2(r.pb)}</td><td title="${esc(r.checks.map((c) => (c[1] == null ? '– ' : c[1] ? '✓ ' : '✕ ') + c[0]).join('\n'))}">${r.passed}/${r.applicable}</td></tr>`).join('')
        || '<tr><td colspan="11" class="msg">Tidak ada emiten yang memenuhi filter.</td></tr>';
    }

    // ---- kalkulator ----
    const f = (id) => V.num($('#' + id).value);
    function recalc() {
      const eps = f('grEps'), bv = f('grBv'), g = clamp(f('grG') || 0, 0, 30), Y = f('grY'), price = f('grPrice'), mt = (f('grMt') || 0) / 100;
      const gn = eps > 0 && bv > 0 ? Math.sqrt(22.5 * eps * bv) : null;
      const iv = eps > 0 && Y > 0 ? (eps * (8.5 + 2 * g) * 4.4) / Y : null;
      const vals = [gn, iv].filter((v) => v != null);
      const cons = vals.length ? Math.min(...vals) : null;
      const row = (label, val, hint) => `<tr><td>${label}${hint ? `<br><small class="mut">${hint}</small>` : ''}</td><td><b>${val}</b></td></tr>`;
      const mos = (v) => (v && price > 0 ? pctTxt((v - price) / v, 0) : '—');
      let verdict = '';
      if (cons && price > 0) {
        const buy = cons * (1 - mt);
        verdict = price <= buy ? `<div class="verdict good" style="margin-top:12px"><div class="v-label" style="font-size:14px">Memenuhi margin of safety</div><div class="v-sub">Harga ${rp(price)} di bawah harga beli maksimal ${rp(buy)}.</div></div>`
          : price <= cons ? `<div class="verdict neutral" style="margin-top:12px"><div class="v-label" style="font-size:14px">Wajar, margin tipis</div><div class="v-sub">Di bawah nilai konservatif ${rp(cons)} tetapi belum mencapai margin ${nf0.format(mt * 100)}% (maks ${rp(buy)}).</div></div>`
            : `<div class="verdict bad" style="margin-top:12px"><div class="v-label" style="font-size:14px">Di atas nilai wajar Graham</div><div class="v-sub">Harga ${rp(price)} melebihi nilai konservatif ${rp(cons)}.</div></div>`;
      }
      $('#grOut').innerHTML = `<table class="mini-tbl">${row('Graham Number', gn ? rp(gn) : '—', '√(22,5 × EPS × BVPS)')}${row('Margin of safety (Graham Number)', mos(gn))}${row('Nilai intrinsik (growth)', iv ? rp(iv) : '—', 'EPS × (8,5 + 2g) × 4,4 / Y')}${row('Margin of safety (intrinsik)', mos(iv))}${row('Nilai konservatif (yang terendah)', cons ? rp(cons) : '—')}${row(`Harga beli maksimal (MoS ${nf0.format(mt * 100)}%)`, cons ? rp(cons * (1 - mt)) : '—')}</table>${verdict}`;
    }
    function loadCalc(code) {
      const r0 = data?.rows.find((x) => x.code === code);
      if (!r0) return;
      const r = calc(r0, S.y);
      $('#grCode').value = code; $('#grEps').value = Math.round(r.eps * 100) / 100 || ''; $('#grBv').value = Math.round(r.bvps * 100) / 100 || '';
      $('#grG').value = nf1.format(r.g).replace(',', '.'); $('#grPrice').value = Math.round(r.price * 100) / 100;
      S.sel = code; recalc(); render();
    }

    return {
      mount(el) {
        S.y = +S.y || M.grahamY;
        el.innerHTML = `<div class="vgrid">
          <section class="card vmain">
            <div class="vhead"><h3>Benjamin Graham <small id="grCount"></small></h3>
              <div class="vfilters">
                <input id="grQ" placeholder="Cari kode / nama" autocomplete="off" style="width:150px" value="${esc(S.q)}">
                <label>MoS ≥ <select id="grMos"><option value="all">Semua</option><option value="0">0%</option><option value="20">20%</option><option value="30">30%</option><option value="50">50%</option></select></label>
                <label>Kriteria ≥ <select id="grCrit"><option value="0">Semua</option><option value="4">4</option><option value="5">5</option><option value="6">6</option><option value="7">7</option></select></label>
                <label>Y obligasi <input id="grYf" type="number" step="0.1" min="1" max="20" value="${S.y}">%</label>
              </div></div>
            <div class="banner" style="margin-top:0"><b>Graham Number</b> = √(22,5 × EPS × BVPS) &nbsp;·&nbsp; <b>Nilai intrinsik</b> = EPS × (8,5 + 2g) × 4,4 / Y. g diambil dari proyeksi/riwayat pertumbuhan laba (dibatasi 0–15%). Hanya emiten dengan EPS &amp; BVPS positif dan likuiditas ≥ ${M.grahamLiqText}/hari. Data: Yahoo Finance.</div>
            <div class="tabs vtabs" id="grCats"></div>
            <div class="table-wrap"><table class="vtbl"><thead><tr id="grHead"></tr></thead><tbody id="grBody"></tbody></table></div>
          </section>
          <aside class="card vside">
            <h3 style="margin-bottom:12px">Kalkulator Graham</h3>
            <div class="fld"><span>Muat dari emiten</span><div class="row">${V.symInputHtml('grCode', V.sym())}<button class="btn-sm" id="grLoad">Muat</button></div></div>
            <div class="fgrid">
              <label class="fld"><span>EPS (${M.cur})</span><input id="grEps" inputmode="decimal"></label>
              <label class="fld"><span>BVPS (${M.cur})</span><input id="grBv" inputmode="decimal"></label>
              <label class="fld"><span>Pertumbuhan g (%/tahun)</span><input id="grG" inputmode="decimal" value="5"></label>
              <label class="fld"><span>Imbal hasil obligasi Y (%)</span><input id="grY" inputmode="decimal" value="${S.y}"></label>
              <label class="fld"><span>Harga saat ini (${M.cur})</span><input id="grPrice" inputmode="decimal"></label>
              <label class="fld"><span>Margin of safety diinginkan (%)</span><input id="grMt" inputmode="decimal" value="30"></label>
            </div>
            <div id="grOut"></div>
            <p class="note-sm">Graham menyarankan margin of safety ≥ 30% karena estimasi pertumbuhan dan laba bisa meleset. Rumus ini paling cocok untuk emiten non-keuangan yang labanya stabil; untuk bank, bandingkan juga dengan PBV Band.</p>
          </aside></div>`;
        $('#grMos').value = S.mos; $('#grCrit').value = S.crit;
        const on = (id, ev, fn) => $('#' + id).addEventListener(ev, fn);
        on('grQ', 'input', (e) => { S.q = e.target.value; render(); });
        on('grMos', 'change', (e) => { S.mos = e.target.value; render(); });
        on('grCrit', 'change', (e) => { S.crit = e.target.value; render(); });
        on('grYf', 'change', (e) => { S.y = clamp(+e.target.value || M.grahamY, 1, 20); $('#grY').value = S.y; render(); recalc(); });
        on('grCats', 'click', (e) => { const b = e.target.closest('button'); if (b) { S.cat = b.dataset.c; render(); } });
        on('grHead', 'click', (e) => { const th = e.target.closest('th'); if (!th?.dataset.k) return; const k = th.dataset.k; S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'code' ? 1 : -1 }; render(); });
        on('grBody', 'click', (e) => { const tr = e.target.closest('tr'); if (tr?.dataset.code) { V.setSym(tr.dataset.code); loadCalc(tr.dataset.code); } });
        on('grLoad', 'click', () => { const c = V.setSym($('#grCode').value); if (c) loadCalc(c); });
        on('grCode', 'keydown', (e) => { if (e.key === 'Enter') $('#grLoad').click(); });
        for (const id of ['grEps', 'grBv', 'grG', 'grY', 'grPrice', 'grMt']) on(id, 'input', recalc);
        render(); recalc();
        V.loadFund('graham', (d) => { data = d; render(); if (d && !$('#grEps').value) loadCalc(V.sym()); });
      },
      onSymbol(c) { $('#grCode').value = c; loadCalc(c); },
      unmount() { data = null; },
    };
  })();

  // ============================ PBV BAND ============================
  V.views.pbv = (() => {
    let d = null, mode = 'pbv', chart = null;
    const bandDef = [['p2', '+2σ', () => COL.dn, 1], ['p1', '+1σ', () => rgba(COL.dn, 0.6), 1], ['mean', 'Rata-rata', () => COL.mut, 1], ['m1', '−1σ', () => rgba(COL.up, 0.6), 1], ['m2', '−2σ', () => COL.up, 1]];

    function draw() {
      const box = $('#pbChart'); if (!box || !d?.ok) return;
      if (chart) { V.charts = V.charts.filter((c) => c !== chart); try { chart.remove(); } catch {} }
      chart = LW.createChart(box, {
        autoSize: true,
        layout: { background: { type: 'solid', color: COL.bg }, textColor: COL.mut, fontSize: 11 },
        grid: { vertLines: { color: COL.grid, style: LW.LineStyle.Dotted }, horzLines: { color: COL.grid, style: LW.LineStyle.Dotted } },
        rightPriceScale: { borderColor: COL.line }, timeScale: { borderColor: COL.line },
        crosshair: { mode: LW.CrosshairMode.Normal, vertLine: { color: COL.cross, labelBackgroundColor: COL.cross }, horzLine: { color: COL.cross, labelBackgroundColor: COL.cross } },
        localization: { priceFormatter: (p) => (mode === 'pbv' ? nf2.format(p) + '×' : nf0.format(p)) },
      });
      V.charts.push(chart);
      const n = d.t.length, t0 = d.t[0], t1 = d.t[n - 1];
      const main = chart.addSeries(LW.LineSeries, { color: COL.ln, lineWidth: 2, lastValueVisible: true, priceLineVisible: false, title: mode === 'pbv' ? 'PBV' : 'Harga' });
      main.setData(d.t.map((t, i) => ({ time: t, value: mode === 'pbv' ? d.pbv[i] : d.close[i] })));
      for (const [k, title, color] of bandDef) {
        const s = chart.addSeries(LW.LineSeries, { color: color(), lineWidth: k === 'mean' ? 2 : 1, lineStyle: k === 'mean' ? LW.LineStyle.Dashed : LW.LineStyle.Solid, lastValueVisible: true, priceLineVisible: false, crosshairMarkerVisible: false, title, lineType: mode === 'pbv' ? 0 : LW.LineType.WithSteps });
        s.setData(mode === 'pbv' ? [{ time: t0, value: d.bands[k] }, { time: t1, value: d.bands[k] }] : d.t.map((t, i) => ({ time: t, value: Math.max(d.bands[k], 0) * d.bvps[i] })));
      }
      chart.timeScale().fitContent();
    }

    function stats() {
      const el = $('#pbSide'); if (!el) return;
      if (!d) { el.innerHTML = '<div class="msg">Memuat…</div>'; return; }
      if (!d.ok) { el.innerHTML = `<h3>PBV Band</h3><div class="msg">${esc(d.reason)}</div>`; return; }
      const cls2 = d.z <= -0.5 ? 'good' : d.z >= 0.5 ? 'bad' : 'neutral';
      const at = d.at;
      el.innerHTML = `<h3>${esc(d.code)} <small class="mut" style="font-weight:400">${esc(shortName(d.name))}</small></h3>
        <div class="verdict ${cls2}" style="margin-top:10px"><div class="v-label" style="font-size:15px">${esc(d.verdict)}</div><div class="v-sub">PBV sekarang ${x2(d.cur)} vs rata-rata ${x2(d.mean)} (z = ${nf2.format(d.z)}).</div></div>
        <div class="kpis"><div class="kpi"><small>PBV sekarang</small><b>${x2(d.cur)}</b><em>harga ${rp(d.price)} / BVPS ${rp(d.bvNow)}</em></div><div class="kpi"><small>Persentil historis</small><b>${nf0.format(d.pct)}%</b><em>${nf0.format(d.pct)}% minggu punya PBV ≤ sekarang</em></div>
          <div class="kpi"><small>Rata-rata</small><b>${x2(d.mean)}</b><em>σ = ${nf2.format(d.sd)}</em></div><div class="kpi"><small>Rentang</small><b>${x2(d.min)} – ${x2(d.max)}</b><em>${d.t.length} minggu</em></div></div>
        <div class="h5">Harga pada PBV band (BVPS ${rp(d.bvNow)})</div>
        <table class="mini-tbl"><tr><td>+2σ (${x2(d.bands.p2)})</td><td><b>${rp(at.p2)}</b></td></tr><tr><td>+1σ (${x2(d.bands.p1)})</td><td><b>${rp(at.p1)}</b></td></tr><tr><td>Rata-rata (${x2(d.bands.mean)})</td><td><b>${rp(at.mean)}</b></td></tr><tr><td>−1σ (${x2(d.bands.m1)})</td><td><b>${rp(at.m1)}</b></td></tr><tr><td>−2σ (${x2(Math.max(d.bands.m2, 0))})</td><td><b>${rp(at.m2)}</b></td></tr></table>
        <details class="more"><summary>Laporan yang dipakai (${d.points.length})</summary>
          <table class="mini-tbl">${d.points.map((p) => `<tr><td>${V.isoDate(p.asOf)}</td><td>BVPS ${rp(p.bvps)}</td></tr>`).join('')}</table></details>
        ${d.notes.map((n) => `<p class="note-sm">${esc(n)}</p>`).join('')}
        <p class="note-sm">PBV rendah secara historis bukan jaminan murah: bisa berarti prospek laba memburuk. Gabungkan dengan ROE, tren laba, dan tab Benjamin Graham.</p>`;
    }

    async function load(code) {
      d = null; stats();
      if (chart) { V.charts = V.charts.filter((c) => c !== chart); try { chart.remove(); } catch {} chart = null; }
      $('#pbMsg').textContent = 'Memuat riwayat harga & ekuitas…';
      try { d = await V.api('/api/pbv/' + code); } catch (e) { d = { ok: false, reason: e.message }; }
      if (V.cur !== 'pbv') return;
      $('#pbMsg').textContent = d.ok ? '' : d.reason;
      stats(); draw();
    }

    return {
      mount(el) {
        el.innerHTML = `<div class="vgrid">
          <section class="card vmain"><div class="vhead"><h3>PBV Band</h3>
            <div class="vfilters">${V.symInputHtml('pbCode', V.sym())}<button class="btn-sm pri" id="pbGo">Tampilkan</button>
              <div class="seg sm" id="pbMode"><button data-m="pbv" class="on">PBV (×)</button><button data-m="price">Harga &amp; band</button></div></div></div>
            <div class="chartbox"><div id="pbChart"></div><div class="msg" id="pbMsg" style="position:absolute;inset:0;display:grid;place-items:center;pointer-events:none"></div></div></section>
          <aside class="card vside" id="pbSide"></aside></div>`;
        const go = () => { const c = V.setSym($('#pbCode').value); if (c) load(c); };
        $('#pbGo').addEventListener('click', go);
        $('#pbCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
        $('#pbMode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.m; $('#pbMode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
        V.onThemeChange = () => draw();
        load(V.sym());
      },
      onSymbol(c) { $('#pbCode').value = c; load(c); },
      unmount() { chart = null; d = null; },
    };
  })();

  // ========================= AVERAGING DOWN =========================
  V.views.avg = (() => {
    let rows = [{ p: '', l: '' }], supports = [], last = null;
    const g = (id) => V.num($('#' + id).value);

    function planHtml() {
      return rows.map((r, i) => `<div class="prow"><label class="fld" style="margin:0"><span>Harga beli ${i + 1}</span><input class="pp" data-i="${i}" inputmode="decimal" value="${esc(r.p)}"></label><label class="fld" style="margin:0"><span>Jumlah ${M.unit}</span><input class="pl" data-i="${i}" inputmode="decimal" value="${esc(r.l)}"></label><button class="x" data-i="${i}" title="Hapus">×</button></div>`).join('');
    }
    function chips() {
      $('#avSup').innerHTML = supports.length ? `<div class="note-sm" style="margin:0 0 6px">Klik level untuk menambah rencana beli:</div>` + supports.map((s) => `<button class="btn-sm" data-p="${s.price}" style="margin:0 6px 6px 0">${s.label} ${fPrice(s.price)}</button>`).join('') : '';
    }

    function calc() {
      const lots0 = g('avLots'), avg0 = g('avAvg'), px = g('avPrice'), bf = (g('avBf') || 0) / 100, sf = (g('avSf') || 0) / 100;
      const out = $('#avOut');
      if (!(lots0 > 0) || !(avg0 > 0) || !(px > 0)) { out.innerHTML = '<div class="msg">Isi jumlah yang dimiliki, harga rata-rata, dan harga sekarang untuk melihat hasil.</div>'; return; }
      const bep = (a) => (a * (1 + bf)) / (1 - sf);
      let shares = lots0 * M.lotSize, cost = shares * avg0;
      const pl0 = shares * px - cost;
      const steps = [];
      for (const r of rows) {
        const p = V.num(r.p), l = V.num(r.l);
        if (!(p > 0) || !(l > 0)) continue;
        shares += l * M.lotSize; cost += l * M.lotSize * p;
        const avg = cost / shares;
        steps.push({ p, l, lots: shares / M.lotSize, avg, bep: bep(avg), toBep: bep(avg) / p - 1, add: l * M.lotSize * p });
      }
      const addTotal = steps.reduce((s, x) => s + x.add, 0);
      const fin = steps.length ? steps[steps.length - 1] : null;
      const kpi = (a, b, c) => `<div class="kpi"><small>${a}</small><b>${b}</b>${c ? `<em>${c}</em>` : ''}</div>`;
      out.innerHTML = `<div class="h5" style="margin-top:0">Posisi saat ini</div>
        <div class="kpis k3">${kpi('Modal', rp(lots0 * M.lotSize * avg0), nf0.format(lots0) + ' ' + M.unit)}${kpi('Nilai pasar', rp(lots0 * M.lotSize * px))}${kpi('Untung/rugi', `<span class="${cls(pl0)}">${rp(pl0)}</span>`, `<span class="${cls(pl0)}">${pctTxt(pl0 / (lots0 * M.lotSize * avg0))}</span>`)}</div>
        <table class="mini-tbl"><tr><td>Harga impas (termasuk biaya beli/jual)</td><td><b>${rp(bep(avg0))}</b></td></tr><tr><td>Kenaikan dari harga sekarang untuk impas</td><td><b>${pctTxt(bep(avg0) / px - 1)}</b></td></tr></table>
        ${steps.length ? `<div class="h5">Setelah rencana beli</div>
        <div class="kpis k3">${kpi('Rata-rata baru', rp(fin.avg), `turun ${pctTxt(fin.avg / avg0 - 1)} dari ${rp(avg0)}`)}${kpi('Total ' + M.unit, nf0.format(fin.lots), `+${nf0.format(fin.lots - lots0)} ${M.unit}`)}${kpi('Modal tambahan', rp(addTotal), `total ${rp(cost)}`)}</div>
        <table class="mini-tbl"><tr><td>Harga impas baru (termasuk biaya)</td><td><b>${rp(fin.bep)}</b></td></tr><tr><td>Kenaikan dari harga sekarang untuk impas</td><td><b>${pctTxt(fin.bep / px - 1)}</b></td></tr></table>
        <div class="table-wrap" style="margin-top:10px;border:1px solid var(--line);border-radius:10px"><table><thead><tr><th class="l">Beli di</th><th>${M.unit}</th><th>Total ${M.unit}</th><th>Rata-rata</th><th>Impas</th></tr></thead><tbody>${steps.map((s) => `<tr><td class="l">${rp(s.p)}<small class="mut" style="display:block;font-size:10.5px">${pctTxt(s.p / px - 1)} dari harga sekarang</small></td><td>${nf0.format(s.l)}</td><td>${nf0.format(s.lots)}</td><td>${rp(s.avg)}</td><td>${rp(s.bep)}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="msg" style="padding:16px">Tambahkan rencana pembelian di sebelah kiri untuk melihat rata-rata barunya.</div>'}
        <p class="note-sm">Averaging down menurunkan titik impas tetapi menambah modal pada saham yang sedang turun. Lakukan hanya bila alasan beli awal masih berlaku (bukan karena sekadar "sudah terlanjur"), tetapkan batas total modal per emiten, dan siapkan level di mana Anda mengakui salah.</p>`;
    }

    function solve() {
      const lots0 = g('avLots'), avg0 = g('avAvg'), T = g('avT'), P = g('avTp'), el = $('#avSolve');
      if (!(lots0 > 0 && avg0 > 0 && T > 0 && P > 0)) { el.innerHTML = ''; return; }
      if (!(P < T && T < avg0)) { el.innerHTML = '<span class="dn">Syarat: harga beli &lt; target rata-rata &lt; rata-rata sekarang.</span>'; return; }
      const need = Math.ceil((lots0 * (avg0 - T)) / (T - P));
      el.innerHTML = `Perlu beli <b>${nf0.format(need)} ${M.unit}</b> di ${rp(P)} (modal ${rp(need * M.lotSize * P)}) agar rata-rata menjadi ${rp(T)}. Total posisi ${nf0.format(lots0 + need)} ${M.unit}.`;
    }

    async function fetchLevels() {
      const code = V.setSym($('#avCode').value); if (!code) return;
      $('#avInfo').textContent = 'Mengambil harga & level…';
      try {
        const d = await V.api(`/api/stock/${code}?tf=1d`);
        last = Math.round(d.last.price * 100) / 100; $('#avPrice').value = last;
        supports = d.sr.supports.map((s, i) => ({ label: 'S' + (i + 1), price: Math.round(s.price) }));
        $('#avInfo').innerHTML = `${esc(shortName(d.name))} · harga ${fPrice(last)}${supports.length ? '' : ' · tidak ada support terdekat'}`;
        chips(); calc();
      } catch (e) { $('#avInfo').textContent = e.message; }
    }

    function bind() {
      $('#avPlan').innerHTML = planHtml();
      const root = $('#avRoot');
      root.addEventListener('input', (e) => {
        const t = e.target;
        if (t.classList.contains('pp') || t.classList.contains('pl')) rows[+t.dataset.i][t.classList.contains('pp') ? 'p' : 'l'] = t.value;
        calc(); solve();
      });
      root.addEventListener('click', (e) => {
        const x = e.target.closest('.x'); if (x) { rows.splice(+x.dataset.i, 1); if (!rows.length) rows.push({ p: '', l: '' }); $('#avPlan').innerHTML = planHtml(); calc(); return; }
        const c = e.target.closest('[data-p]'); if (c) { const empty = rows.find((r) => !r.p); const row = empty || rows[rows.push({ p: '', l: '' }) - 1]; row.p = c.dataset.p; if (!row.l) row.l = String(Math.max(1, Math.round(g('avLots') / 2) || 1)); $('#avPlan').innerHTML = planHtml(); calc(); }
      });
      $('#avAdd').addEventListener('click', () => { rows.push({ p: '', l: '' }); $('#avPlan').innerHTML = planHtml(); });
      $('#avSuggest').addEventListener('click', () => {
        const lots0 = g('avLots'), px = g('avPrice');
        if (!(lots0 > 0) || !(px > 0)) { $('#avInfo').textContent = 'Isi jumlah yang dimiliki dan harga sekarang dulu.'; return; }
        const lv = supports.length ? supports.slice(0, 2).map((s) => s.price) : [Math.round(px * 0.95), Math.round(px * 0.9)];
        rows = lv.map((p) => ({ p: String(p), l: String(Math.max(1, Math.round(lots0 * 0.5))) }));
        $('#avPlan').innerHTML = planHtml(); calc();
      });
      $('#avLoad').addEventListener('click', fetchLevels);
      $('#avCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') fetchLevels(); });
    }

    return {
      mount(el) {
        rows = [{ p: '', l: '' }]; supports = [];
        el.innerHTML = `<div class="vgrid eq" id="avRoot">
          <section class="card vside"><h3 style="margin-bottom:12px">Kalkulator Averaging Down</h3>
            <div class="fld"><span>Emiten (opsional, untuk mengambil harga &amp; support)</span><div class="row">${V.symInputHtml('avCode', V.sym())}<button class="btn-sm" id="avLoad">Ambil harga &amp; level</button></div><div class="note-sm" id="avInfo" style="margin:2px 0 0"></div></div>
            <div class="fgrid">
              <label class="fld"><span>${M.lotSize > 1 ? 'Lot dimiliki (1 lot = 100 saham)' : 'Jumlah saham dimiliki'}</span><input id="avLots" inputmode="decimal"></label>
              <label class="fld"><span>Harga rata-rata (${M.cur})</span><input id="avAvg" inputmode="decimal"></label>
              <label class="fld"><span>Harga sekarang (${M.cur})</span><input id="avPrice" inputmode="decimal"></label>
              <span></span>
              <label class="fld"><span>Biaya beli (%)</span><input id="avBf" inputmode="decimal" value="${M.buyFee}"></label>
              <label class="fld"><span>Biaya jual + pajak (%)</span><input id="avSf" inputmode="decimal" value="${M.sellFee}"></label>
            </div>
            <div id="avSup"></div>
            <div class="h5">Rencana pembelian</div>
            <div class="plan-rows" id="avPlan"></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn-sm" id="avAdd">+ Tambah baris</button><button class="btn-sm pri" id="avSuggest">Saran dari support</button></div>
            <div class="h5">Berapa ${M.unit} untuk mencapai rata-rata tertentu?</div>
            <div class="fgrid"><label class="fld"><span>Target rata-rata (${M.cur})</span><input id="avT" inputmode="decimal"></label><label class="fld"><span>Beli di harga (${M.cur})</span><input id="avTp" inputmode="decimal"></label></div>
            <div class="note-sm" id="avSolve" style="margin:0"></div>
          </section>
          <aside class="card vside" id="avOut"></aside></div>`;
        bind(); calc();
      },
      onSymbol(c) { $('#avCode').value = c; fetchLevels(); },
      unmount() {},
    };
  })();
})();
