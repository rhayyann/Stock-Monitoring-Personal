/* Tab: Dividend Yield, Money Flow (proksi), Technical */
(function () {
  const pct1 = (v) => (v == null || !isFinite(v) ? '—' : nf1.format(v * 100) + '%');
  const rp = (v) => (v == null || !isFinite(v) ? '—' : (v < 0 ? '-' : '') + 'Rp' + nf0.format(Math.abs(Math.round(v))));
  const chgCell = (v) => `<td class="${cls(v)}">${fPct(v)}</td>`;

  function newChart(box) {
    const ch = LW.createChart(box, {
      autoSize: true,
      layout: { background: { type: 'solid', color: COL.bg }, textColor: COL.mut, fontSize: 11, panes: { separatorColor: COL.line, separatorHoverColor: COL.cross } },
      grid: { vertLines: { color: COL.grid, style: LW.LineStyle.Dotted }, horzLines: { color: COL.grid, style: LW.LineStyle.Dotted } },
      rightPriceScale: { borderColor: COL.line }, timeScale: { borderColor: COL.line },
      crosshair: { mode: LW.CrosshairMode.Normal, vertLine: { color: COL.cross, labelBackgroundColor: COL.cross }, horzLine: { color: COL.cross, labelBackgroundColor: COL.cross } },
    });
    V.charts.push(ch);
    return ch;
  }
  const killChart = (ch) => { if (!ch) return; V.charts = V.charts.filter((c) => c !== ch); try { ch.remove(); } catch {} };

  // ============================ DIVIDEND YIELD ============================
  V.views.div = (() => {
    const S = { cat: 'all', minY: '0', safe: false, soon: false, q: '', sort: { key: 'yld', dir: -1 }, sel: null };
    let data = null, det = null;
    const COLS = [['code', 'Emiten', 'l'], ['price', 'Harga'], ['yld', 'Yield'], ['dps', 'DPS (Rp)'], ['payout', 'Payout'], ['avg5', 'Rata-rata 5Y'], ['rel', 'vs 5Y'], ['exMs', 'Ex-date terakhir'], ['safeScore', 'Keamanan', 'l'], ['sector', 'Sektor', 'l']];

    function enrich(r) {
      const yld = r.divRate > 0 && r.price > 0 ? r.divRate / r.price : (r.divYield > 0.0001 ? r.divYield : null);
      const exMs = r.exDiv ? r.exDiv * 1000 : null;
      const days = exMs ? Math.ceil((exMs - Date.now()) / 86400e3) : null;
      const risky = r.payout != null && r.payout > 1, warn = (r.payout != null && r.payout > 0.8) || r.fcf === false || (r.eps != null && r.eps <= 0);
      const safety = yld == null ? null : risky || (r.eps != null && r.eps <= 0) ? 'berisiko' : warn ? 'waspada' : r.payout != null ? 'aman' : null;
      return { ...r, yld, dps: r.divRate > 0 ? r.divRate : r.lastDiv, rel: yld && r.avg5 > 0 ? (yld - r.avg5) / r.avg5 : null, exMs, days, upcoming: days != null && days > 0, safety, safeScore: { aman: 3, waspada: 2, berisiko: 1 }[safety] || 0 };
    }
    function view() {
      if (!data) return [];
      const q = S.q.toLowerCase();
      let rows = data.rows.filter((r) => r.avgVal >= 5e7).map(enrich).filter((r) => r.yld != null);
      rows = rows.filter((r) => r.yld * 100 >= +S.minY);
      if (S.safe) rows = rows.filter((r) => r.safety === 'aman');
      if (S.soon) rows = rows.filter((r) => r.upcoming && r.days <= 60);
      if (q) rows = rows.filter((r) => (r.code + ' ' + r.name).toLowerCase().includes(q));
      return rows;
    }
    const safeBadge = (s) => (s ? `<span class="badge ${s === 'aman' ? 'cheap' : s === 'waspada' ? 'st-ext' : 'rich'}">${s === 'aman' ? 'Aman' : s === 'waspada' ? 'Waspada' : 'Berisiko'}</span>` : '<span class="mut">—</span>');

    function render() {
      const el = $('#dvBody'); if (!el) return;
      if (!data) { el.innerHTML = '<tr><td colspan="10" class="msg">Memuat data fundamental…</td></tr>'; return; }
      const base = view();
      $('#dvCats').innerHTML = V.catTabsHtml(base, S.cat);
      const rows = base.filter((r) => V.inCat(r, S.cat)).sort(V.sorter(S.sort.key, S.sort.dir, (r, k) => r[k]));
      $('#dvCount').textContent = `${rows.length} emiten pembayar dividen${data.pending ? ' · data masih dimuat ' + data.loaded + '/' + data.total : ''}`;
      $('#dvHead').innerHTML = V.thHtml(COLS, S.sort);
      el.innerHTML = rows.map((r) => `<tr data-code="${r.code}" class="${r.code === S.sel ? 'sel' : ''}">
        <td class="l"><div class="sym"><b>${r.code}</b><span>${esc(shortName(r.name))}</span></div></td><td>${fPrice(r.price)}</td>
        <td><b class="up">${pct1(r.yld)}</b></td><td>${r.dps ? fPrice(r.dps) : '—'}</td><td>${r.payout != null ? nf0.format(r.payout * 100) + '%' : '—'}</td>
        <td>${r.avg5 ? pct1(r.avg5) : '—'}</td><td class="${cls(r.rel)}">${r.rel == null ? '—' : (r.rel > 0 ? '+' : '') + nf0.format(r.rel * 100) + '%'}</td>
        <td>${r.exMs ? V.ts(r.exMs / 1000) : '—'}${r.upcoming ? `<small class="sub up">dalam ${r.days} hari</small>` : ''}</td>
        <td class="l">${safeBadge(r.safety)}</td><td class="l"><span class="mut">${esc(r.sector || '')}</span></td></tr>`).join('')
        || '<tr><td colspan="10" class="msg">Tidak ada emiten yang memenuhi filter.</td></tr>';
    }

    function bars(years, partial) {
      const ys = years.slice(-10), max = Math.max(...ys.map((y) => y.total), 1);
      return `<div class="bars">${ys.map((y) => `<div class="bar ${partial.includes(y.y) ? 'part' : ''}" title="${y.y}: ${nf2.format(y.total)}${partial.includes(y.y) ? ' (parsial)' : ''}"><em>${y.total >= 100 ? nf0.format(y.total) : nf1.format(y.total)}</em><i style="height:${Math.max(2, (y.total / max) * 92)}px"></i><span>${String(y.y).slice(2)}</span></div>`).join('')}</div>`;
    }
    V.divBars = bars; V.divEnrich = enrich;
    function side() {
      const el = $('#dvSide'); if (!el) return;
      if (!S.sel) { el.innerHTML = '<div class="msg">Klik emiten di tabel untuk melihat riwayat dividennya.</div>'; return; }
      if (!det) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">Memuat riwayat dividen…</div>`; return; }
      if (det.error) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">${esc(det.error)}</div>`; return; }
      const e = enrich(data?.rows.find((x) => x.code === det.code) || { price: det.price });
      el.innerHTML = `<h3>${esc(det.code)} <small class="mut" style="font-weight:400">${esc(shortName(det.name))}</small></h3>
        <div class="kpis"><div class="kpi"><small>Yield 12 bulan terakhir</small><b class="up">${pct1(det.yieldTtm)}</b><em>${rp(det.ttm)} per saham</em></div><div class="kpi"><small>Yield berjalan (Yahoo)</small><b>${pct1(e.yld)}</b><em>rata-rata 5 tahun ${det.avg5Yield ? pct1(det.avg5Yield) : '—'}</em></div>
          <div class="kpi"><small>Pertumbuhan dividen (CAGR)</small><b class="${cls(det.cagr)}">${det.cagr == null ? '—' : pct1(det.cagr)}</b><em>tahun penuh dalam data</em></div><div class="kpi"><small>Payout ratio</small><b>${det.payout != null ? nf0.format(det.payout * 100) + '%' : '—'}</b><em>${e.safety ? 'keamanan: ' + e.safety : ''}</em></div></div>
        ${e.upcoming ? `<div class="verdict good" style="margin-bottom:10px"><div class="v-label" style="font-size:14px">Ex-date ${V.ts(e.exMs / 1000)}</div><div class="v-sub">${e.days} hari lagi. Anda harus memegang saham sampai akhir cum date (sehari bursa sebelum ex-date) untuk berhak dividen.</div></div>` : ''}
        <div class="h5">Dividen per tahun (Rp/saham)</div>${det.years.length ? bars(det.years, det.partialYears || []) : '<div class="msg" style="padding:12px">Tidak ada riwayat dividen.</div>'}
        <div class="h5">Pembayaran terakhir</div>
        <table class="mini-tbl">${det.history.slice(-8).reverse().map((h) => `<tr><td>${V.isoDate(h.date)}</td><td><b>${nf2.format(h.amount)}</b></td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'}</table>
        <p class="note-sm">Pada ex-date harga saham cenderung turun sekitar sebesar dividen, jadi dividen bukan "uang gratis". Yield tinggi dari harga yang anjlok bisa menjebak; cek payout, arus kas, dan tren laba.</p>`;
    }
    async function pick(code) {
      S.sel = code; det = null; side(); render();
      try { det = await V.api('/api/dividends/' + code); } catch (e) { det = { error: e.message }; }
      if (V.cur === 'div') side();
    }

    return {
      mount(el) {
        el.innerHTML = `<div class="vgrid"><section class="card vmain">
          <div class="vhead"><h3>Dividend Yield <small id="dvCount"></small></h3><div class="vfilters">
            <input id="dvQ" placeholder="Cari kode / nama" autocomplete="off" style="width:150px" value="${esc(S.q)}">
            <label>Yield ≥ <select id="dvMin"><option value="0">0%</option><option value="3">3%</option><option value="5">5%</option><option value="7">7%</option><option value="10">10%</option></select></label>
            <label><input type="checkbox" id="dvSafe"> Hanya "Aman"</label><label><input type="checkbox" id="dvSoon"> Ex-date ≤ 60 hari</label></div></div>
          <div class="banner" style="margin-top:0"><b>Yield</b> = dividen per saham setahun ÷ harga (data Yahoo Finance). <b>Aman</b> = payout ≤ 80%, laba positif, arus kas bebas positif (non-keuangan). Rata-rata 5Y dan tanggal ex-date juga dari Yahoo; selalu konfirmasi pengumuman resmi emiten.</div>
          <div class="tabs vtabs" id="dvCats"></div>
          <div class="table-wrap"><table class="vtbl"><thead><tr id="dvHead"></tr></thead><tbody id="dvBody"></tbody></table></div></section>
          <aside class="card vside" id="dvSide"></aside></div>`;
        $('#dvMin').value = S.minY; $('#dvSafe').checked = S.safe; $('#dvSoon').checked = S.soon;
        const on = (id, ev, fn) => $('#' + id).addEventListener(ev, fn);
        on('dvQ', 'input', (e) => { S.q = e.target.value; render(); });
        on('dvMin', 'change', (e) => { S.minY = e.target.value; render(); });
        on('dvSafe', 'change', (e) => { S.safe = e.target.checked; render(); });
        on('dvSoon', 'change', (e) => { S.soon = e.target.checked; render(); });
        on('dvCats', 'click', (e) => { const b = e.target.closest('button'); if (b) { S.cat = b.dataset.c; render(); } });
        on('dvHead', 'click', (e) => { const th = e.target.closest('th'); if (!th?.dataset.k) return; const k = th.dataset.k; S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'code' || k === 'sector' ? 1 : -1 }; render(); });
        on('dvBody', 'click', (e) => { const tr = e.target.closest('tr'); if (tr?.dataset.code) { V.setSym(tr.dataset.code); pick(tr.dataset.code); } });
        render(); side();
        V.loadFund('div', (d) => { data = d; render(); if (d && !S.sel) pick(V.sym()); else side(); });
      },
      onSymbol(c) { pick(c); },
      unmount() { data = null; det = null; },
    };
  })();

  // ============================ MONEY FLOW (proksi) ============================
  V.views.flow = (() => {
    const S = { cat: 'all', st: 'all', liq: '500000000', q: '', sort: { key: 'stOrd', dir: -1 }, sel: null };
    let det = null, ch = null;
    const COLS = [['code', 'Emiten', 'l'], ['price', 'Harga'], ['chgPct', 'Chg'], ['cmf', 'CMF 20'], ['mfi', 'MFI 14'], ['obv', 'OBV 20 bar'], ['ud', 'Vol naik/turun'], ['chg20', 'Harga 20 bar'], ['stOrd', 'Status', 'l']];
    const ST = { acc: ['Akumulasi', 'cheap'], acc_h: ['Akumulasi tersembunyi', 'fair'], dist: ['Distribusi', 'rich'], dist_h: ['Distribusi tersembunyi', 'st-ext'], neutral: ['Netral', 'na'] };
    const ORD = { acc: 4, acc_h: 3, neutral: 2, dist_h: 1, dist: 0 };
    const EXPL = {
      acc: 'Dana masuk: CMF positif, OBV naik, dan volume hari naik lebih besar dari hari turun.',
      acc_h: 'Harga turun/datar 20 bar terakhir tetapi OBV dan CMF positif: indikasi pembelian diam-diam (divergence volume).',
      dist: 'Dana keluar: CMF negatif, OBV turun, dan volume hari turun lebih besar.',
      dist_h: 'Harga naik/datar tetapi OBV dan CMF negatif: kenaikan tidak didukung volume, waspada distribusi.',
      neutral: 'Tidak ada pola aliran dana yang konsisten.',
    };

    function view() {
      if (!state.data) return [];
      const q = S.q.toLowerCase();
      let rows = state.data.rows.filter((r) => r.mf && r.avgVal >= +S.liq).map((r) => ({ ...r, ...r.mf, stOrd: ORD[r.mf.st] }));
      if (S.st !== 'all') rows = rows.filter((r) => r.st === S.st);
      if (q) rows = rows.filter((r) => (r.code + ' ' + r.name).toLowerCase().includes(q));
      return rows;
    }
    function render() {
      const el = $('#flBody'); if (!el) return;
      const base = view();
      $('#flCats').innerHTML = V.catTabsHtml(base, S.cat);
      const cmp = V.sorter(S.sort.key, S.sort.dir, (r, k) => r[k]);
      const rows = base.filter((r) => V.inCat(r, S.cat)).sort((a, b) => cmp(a, b) || b.cmf - a.cmf);
      $('#flCount').textContent = state.data ? `${rows.length} emiten · timeframe ${TF_LABEL[state.tf]}` : '';
      $('#flHead').innerHTML = V.thHtml(COLS, S.sort);
      el.innerHTML = rows.map((r) => `<tr data-code="${r.code}" class="${r.code === S.sel ? 'sel' : ''}">
        <td class="l"><div class="sym"><b>${r.code}</b><span>${esc(shortName(r.name))}</span></div></td><td>${fPrice(r.price)}</td>${chgCell(r.chgPct)}
        <td class="${cls(r.cmf)}"><b>${r.cmf > 0 ? '+' : ''}${nf2.format(r.cmf)}</b></td><td>${r.mfi == null ? '—' : nf0.format(r.mfi)}</td>
        <td class="${cls(r.obv)}">${r.obv > 0 ? '▲' : r.obv < 0 ? '▼' : '■'} ${nf2.format(Math.abs(r.obv))}</td><td>${nf2.format(r.ud)}×</td><td class="${cls(r.chg20)}">${fPct(r.chg20, 1)}</td>
        <td class="l"><span class="badge ${ST[r.st][1]}">${ST[r.st][0]}</span></td></tr>`).join('')
        || `<tr><td colspan="9" class="msg">${state.data ? 'Tidak ada emiten yang memenuhi filter.' : 'Memuat data…'}</td></tr>`;
    }

    function draw() {
      killChart(ch); ch = null;
      const box = $('#flChart'); if (!box || !det || det.error) return;
      ch = newChart(box);
      const n = det.t.length, pts = (a) => { const o = []; for (let i = 0; i < n; i++) if (a[i] != null) o.push({ time: det.t[i], value: a[i] }); return o; };
      const price = ch.addSeries(LW.LineSeries, { color: COL.ln, lineWidth: 2, priceLineVisible: false, title: 'Harga' }, 0);
      price.setData(pts(det.close));
      const obv = ch.addSeries(LW.LineSeries, { color: COL.up, lineWidth: 1.5, priceLineVisible: false, title: 'OBV', priceFormat: { type: 'volume' } }, 1);
      obv.setData(pts(det.obv));
      const cmf = ch.addSeries(LW.HistogramSeries, { priceLineVisible: false, title: 'CMF 20' }, 2);
      cmf.setData(det.cmf.map((v, i) => (v == null ? null : { time: det.t[i], value: v, color: rgba(v >= 0 ? COL.up : COL.dn, 0.8) })).filter(Boolean));
      cmf.createPriceLine({ price: 0, color: COL.cross, lineWidth: 1, lineStyle: LW.LineStyle.Dashed, axisLabelVisible: false });
      const panes = ch.panes(); if (panes.length === 3) { panes[1].setHeight(90); panes[2].setHeight(90); }
      ch.timeScale().fitContent();
    }
    function side() {
      const el = $('#flSide'); if (!el) return;
      if (!S.sel) { el.innerHTML = '<div class="msg">Klik emiten di tabel untuk melihat grafik aliran dananya.</div>'; return; }
      if (!det) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">Memuat…</div>`; return; }
      if (det.error) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">${esc(det.error)}</div>`; return; }
      const s = det.summary;
      el.innerHTML = `<h3>${esc(det.code)} <small class="mut" style="font-weight:400">${esc(shortName(det.name))}</small></h3>
        <div class="chartbox" style="margin:10px 0;height:390px;flex:none"><div id="flChart"></div></div>
        ${s ? `<div class="verdict ${s.st === 'acc' || s.st === 'acc_h' ? 'good' : s.st === 'dist' || s.st === 'dist_h' ? 'bad' : ''}"><div class="v-label" style="font-size:15px">${ST[s.st][0]}</div><div class="v-sub">${EXPL[s.st]}</div></div>
        <div class="kpis"><div class="kpi"><small>CMF 20</small><b class="${cls(s.cmf)}">${s.cmf > 0 ? '+' : ''}${nf2.format(s.cmf)}</b><em>&gt; +0,1 akumulasi · &lt; −0,1 distribusi</em></div><div class="kpi"><small>MFI 14</small><b>${s.mfi == null ? '—' : nf0.format(s.mfi)}</b><em>&lt; 20 jenuh jual · &gt; 80 jenuh beli</em></div>
          <div class="kpi"><small>Volume naik / turun (20 bar)</small><b>${nf2.format(s.ud)}×</b></div><div class="kpi"><small>Harga 20 bar</small><b class="${cls(s.chg20)}">${fPct(s.chg20, 1)}</b></div></div>` : ''}
        <p class="note-sm">Ini proksi dari harga dan volume, bukan transaksi per broker. Satu hari volume besar bisa menyesatkan; baca bersama tren harga dan level support/resistance.</p>`;
      draw();
    }
    async function pick(code) {
      S.sel = code; det = null; killChart(ch); ch = null; side(); render();
      try { det = await V.api(`/api/flow/${code}?tf=${state.tf}`); } catch (e) { det = { error: e.message }; }
      if (V.cur === 'flow') side();
    }

    return {
      mount(el) {
        el.innerHTML = `<div class="vgrid"><section class="card vmain">
          <div class="vhead"><h3>Money Flow <small id="flCount"></small></h3><div class="vfilters">
            <input id="flQ" placeholder="Cari kode / nama" autocomplete="off" style="width:150px" value="${esc(S.q)}">
            <label>Status <select id="flSt"><option value="all">Semua</option><option value="acc">Akumulasi</option><option value="acc_h">Akumulasi tersembunyi</option><option value="dist">Distribusi</option><option value="dist_h">Distribusi tersembunyi</option><option value="neutral">Netral</option></select></label>
            <label>Likuiditas <select id="flLiq"><option value="0">Semua</option><option value="100000000">≥ Rp100 jt</option><option value="500000000">≥ Rp500 jt</option><option value="1000000000">≥ Rp1 M</option><option value="5000000000">≥ Rp5 M</option></select></label></div></div>
          <div class="banner" style="margin-top:0"><b>Catatan data:</b> Yahoo Finance tidak menyediakan <i>broker summary</i> (net buy/sell per kode broker) maupun foreign flow. Tab ini memakai <b>proksi aliran dana dari harga &amp; volume</b> (CMF, OBV, MFI, rasio volume naik/turun). Untuk data broker sebenarnya perlu sumber lain (mis. data bursa/penyedia berbayar).</div>
          <div class="tabs vtabs" id="flCats"></div>
          <div class="table-wrap"><table class="vtbl"><thead><tr id="flHead"></tr></thead><tbody id="flBody"></tbody></table></div></section>
          <aside class="card vside" id="flSide"></aside></div>`;
        $('#flSt').value = S.st; $('#flLiq').value = S.liq;
        const on = (id, ev, fn) => $('#' + id).addEventListener(ev, fn);
        on('flQ', 'input', (e) => { S.q = e.target.value; render(); });
        on('flSt', 'change', (e) => { S.st = e.target.value; render(); });
        on('flLiq', 'change', (e) => { S.liq = e.target.value; render(); });
        on('flCats', 'click', (e) => { const b = e.target.closest('button'); if (b) { S.cat = b.dataset.c; render(); } });
        on('flHead', 'click', (e) => { const th = e.target.closest('th'); if (!th?.dataset.k) return; const k = th.dataset.k; S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'code' ? 1 : -1 }; render(); });
        on('flBody', 'click', (e) => { const tr = e.target.closest('tr'); if (tr?.dataset.code) { V.setSym(tr.dataset.code); pick(tr.dataset.code); } });
        V.onThemeChange = () => draw();
        render(); S.sel = null; pick(V.sym());
      },
      onData() { render(); },
      onSymbol(c) { pick(c); },
      unmount() { det = null; ch = null; },
    };
  })();

  // ============================ TECHNICAL ============================
  V.views.tech = (() => {
    const S = { cat: 'all', rt: 'all', liq: '100000000', q: '', sort: { key: 's', dir: -1 }, sel: null, piv: 'classic' };
    let det = null;
    const COLS = [['code', 'Emiten', 'l'], ['price', 'Harga'], ['chgPct', 'Chg'], ['', 'Rating', 'l'], ['s', 'Skor'], ['ob', 'Osilator'], ['mb', 'Moving avg'], ['rsi', 'RSI']];
    const RT = { 'Strong Buy': 'rt-sb', Buy: 'rt-b', Neutral: 'rt-n', Sell: 'rt-s', 'Strong Sell': 'rt-ss' };
    const bsn = (a) => `<span class="bsn"><i class="b">${a[0]}</i> / <i class="s">${a[1]}</i> / <i class="n">${a[2]}</i></span>`;

    function view() {
      if (!state.data) return [];
      const q = S.q.toLowerCase();
      let rows = state.data.rows.filter((r) => r.tr && r.avgVal >= +S.liq).map((r) => ({ ...r, s: r.tr.s, l: r.tr.l, ob: r.tr.o[0] - r.tr.o[1], mb: r.tr.m[0] - r.tr.m[1], rsi: r.tr.rsi }));
      if (S.rt !== 'all') rows = rows.filter((r) => r.l === S.rt);
      if (q) rows = rows.filter((r) => (r.code + ' ' + r.name).toLowerCase().includes(q));
      return rows;
    }
    function render() {
      const el = $('#tcBody'); if (!el) return;
      const base = view();
      $('#tcCats').innerHTML = V.catTabsHtml(base, S.cat);
      const rows = base.filter((r) => V.inCat(r, S.cat)).sort(V.sorter(S.sort.key, S.sort.dir, (r, k) => r[k]));
      $('#tcCount').textContent = state.data ? `${rows.length} emiten · timeframe ${TF_LABEL[state.tf]}` : '';
      $('#tcHead').innerHTML = V.thHtml(COLS, S.sort);
      el.innerHTML = rows.map((r) => `<tr data-code="${r.code}" class="${r.code === S.sel ? 'sel' : ''}">
        <td class="l"><div class="sym"><b>${r.code}</b><span>${esc(shortName(r.name))}</span></div></td><td>${fPrice(r.price)}</td>${chgCell(r.chgPct)}
        <td class="l"><span class="badge ${RT[r.l]}">${r.l}</span></td><td class="${cls(r.s)}">${r.s > 0 ? '+' : ''}${nf2.format(r.s)}</td>
        <td>${bsn(r.tr.o)}</td><td>${bsn(r.tr.m)}</td><td>${r.rsi == null ? '—' : nf0.format(r.rsi)}</td></tr>`).join('')
        || `<tr><td colspan="8" class="msg">${state.data ? 'Tidak ada emiten yang memenuhi filter.' : 'Memuat data…'}</td></tr>`;
    }

    // gauge setengah lingkaran (skor −1..+1)
    function gauge(score) {
      const pt = (a, r) => [110 + r * Math.cos((a * Math.PI) / 180), 100 - r * Math.sin((a * Math.PI) / 180)];
      const arc = (a0, a1) => { const [x0, y0] = pt(a0, 78), [x1, y1] = pt(a1, 78); return `M${x0.toFixed(1)} ${y0.toFixed(1)} A78 78 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
      const segs = [['var(--dn)', 180, 144], ['color-mix(in srgb, var(--dn) 55%, var(--mut2))', 144, 108], ['var(--mut2)', 108, 72], ['color-mix(in srgb, var(--up) 55%, var(--mut2))', 72, 36], ['var(--up)', 36, 0]];
      const ang = Math.max(-1, Math.min(1, score)) * 78;
      const lab = score >= 0.5 ? 'Strong Buy' : score >= 0.1 ? 'Buy' : score <= -0.5 ? 'Strong Sell' : score <= -0.1 ? 'Sell' : 'Neutral';
      const col = score >= 0.1 ? 'var(--up)' : score <= -0.1 ? 'var(--dn)' : 'var(--mut)';
      return `<svg class="gauge" viewBox="0 0 220 124"><g fill="none" stroke-width="11">${segs.map(([c, a0, a1]) => `<path d="${arc(a0 - 1, a1 + 1)}" style="stroke:${c}"/>`).join('')}</g>
        <g transform="rotate(${ang} 110 100)"><path d="M110 100 L106 94 L110 34 L114 94 Z" style="fill:${col}"/></g><circle cx="110" cy="100" r="6" style="fill:var(--card);stroke:${col}" stroke-width="2"/>
        <text x="12" y="118" style="fill:var(--mut2)" font-size="9">SELL</text><text x="208" y="118" text-anchor="end" style="fill:var(--mut2)" font-size="9">BUY</text><text x="110" y="120" text-anchor="middle" font-size="13" font-weight="600" style="fill:${col}">${lab}</text></svg>`;
    }
    V.gauge = gauge;
    const sigRow = (it) => `<tr><td>${esc(it.name)}</td><td>${it.value == null ? '—' : it.value >= 100 ? nf0.format(it.value) : nf2.format(it.value)}</td><td style="width:64px"><span class="sigb ${it.signal}">${it.signal === 'buy' ? 'Buy' : it.signal === 'sell' ? 'Sell' : 'Neutral'}</span></td></tr>`;
    V.sigRow = sigRow;
    function pivots() {
      const p = det.pivots; if (!p) return '<div class="msg" style="padding:12px">Data pivot tidak tersedia.</div>';
      const t = p[S.piv], keys = Object.keys(t);
      return `<div class="seg sm" id="tcPiv" style="margin-bottom:8px"><button data-p="classic" class="${S.piv === 'classic' ? 'on' : ''}">Classic</button><button data-p="fibonacci" class="${S.piv === 'fibonacci' ? 'on' : ''}">Fibonacci</button><button data-p="camarilla" class="${S.piv === 'camarilla' ? 'on' : ''}">Camarilla</button></div>
        <table class="mini-tbl">${keys.map((k) => `<tr><td>${k.toUpperCase()}</td><td><b class="${k[0] === 'r' ? 'dn' : k[0] === 's' ? 'up' : ''}">${fPrice(t[k])}</b>${t[k] ? `<small class="mut" style="margin-left:6px">${fPct(((t[k] - det.price) / det.price) * 100, 1)}</small>` : ''}</td></tr>`).join('')}</table>`;
    }
    function side() {
      const el = $('#tcSide'); if (!el) return;
      if (!S.sel) { el.innerHTML = '<div class="msg">Klik emiten di tabel untuk melihat rincian indikatornya.</div>'; return; }
      if (!det) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">Memuat…</div>`; return; }
      if (det.error) { el.innerHTML = `<h3>${S.sel}</h3><div class="msg">${esc(det.error)}</div>`; return; }
      const s = det.summary;
      el.innerHTML = `<h3>${esc(det.code)} <small class="mut" style="font-weight:400">${esc(shortName(det.name))} · ${TF_LABEL[det.tf]}</small></h3>
        <div style="margin:6px 0 2px;font-size:20px;font-weight:600">${fPrice(det.price)} <span class="${cls(det.last?.chgPct)}" style="font-size:12px;font-weight:500">${fPct(det.last?.chgPct)}</span></div>
        ${gauge(s.all.score)}<div class="gcounts"><span><b class="s">${s.all.sell}</b> Sell</span><span><b class="n">${s.all.neutral}</b> Neutral</span><span><b class="b">${s.all.buy}</b> Buy</span></div>
        <div class="kpis"><div class="kpi"><small>Osilator</small><b>${s.osc.label}</b><em>${s.osc.buy} buy · ${s.osc.sell} sell · ${s.osc.neutral} netral</em></div><div class="kpi"><small>Moving average</small><b>${s.ma.label}</b><em>${s.ma.buy} buy · ${s.ma.sell} sell · ${s.ma.neutral} netral</em></div>
          <div class="kpi"><small>ATR (14)</small><b>${det.atr ? fPrice(det.atr) : '—'}</b><em>${det.atrPct ? nf1.format(det.atrPct) + '% dari harga' : ''}</em></div><div class="kpi"><small>Pivot dari bar</small><b style="font-size:13px">${det.final ? 'terakhir' : 'sebelumnya'}</b><em>${det.final ? 'bar sudah selesai' : 'bar berjalan belum final'}</em></div></div>
        <div class="h5">Osilator</div><table class="mini-tbl">${det.oscillators.map(sigRow).join('')}</table>
        <div class="h5">Moving average</div><table class="mini-tbl">${det.movingAverages.map(sigRow).join('')}</table>
        <div class="h5">Pivot points</div>${pivots()}
        <p class="note-sm">Rating = (jumlah buy − sell) ÷ total indikator: ≥ +0,5 Strong Buy, ≥ +0,1 Buy, ≤ −0,1 Sell, ≤ −0,5 Strong Sell. Aturan sinyal disederhanakan (mis. ADX memakai +DI/−DI saat ADX &gt; 20), jadi bisa berbeda dari platform lain. Ringkasan teknikal bukan sinyal beli/jual tunggal.</p>`;
      const pv = $('#tcPiv'); if (pv) pv.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.piv = b.dataset.p; side(); } });
    }
    async function pick(code) {
      S.sel = code; det = null; side(); render();
      try { det = await V.api(`/api/technical/${code}?tf=${state.tf}`); } catch (e) { det = { error: e.message }; }
      if (V.cur === 'tech') side();
    }

    return {
      mount(el) {
        el.innerHTML = `<div class="vgrid"><section class="card vmain">
          <div class="vhead"><h3>Technical <small id="tcCount"></small></h3><div class="vfilters">
            <input id="tcQ" placeholder="Cari kode / nama" autocomplete="off" style="width:150px" value="${esc(S.q)}">
            <label>Rating <select id="tcRt"><option value="all">Semua</option><option>Strong Buy</option><option>Buy</option><option>Neutral</option><option>Sell</option><option>Strong Sell</option></select></label>
            <label>Likuiditas <select id="tcLiq"><option value="0">Semua</option><option value="100000000">≥ Rp100 jt</option><option value="500000000">≥ Rp500 jt</option><option value="1000000000">≥ Rp1 M</option><option value="5000000000">≥ Rp5 M</option></select></label></div></div>
          <div class="banner" style="margin-top:0">Rating gabungan 9 osilator (RSI, Stochastic, CCI, ADX, Awesome, Momentum, MACD, StochRSI, Williams %R) dan 12 moving average (EMA/SMA 10-200). Mengikuti timeframe yang dipilih di header (default harian). Kolom Osilator/Moving avg: buy / sell / netral.</div>
          <div class="tabs vtabs" id="tcCats"></div>
          <div class="table-wrap"><table class="vtbl"><thead><tr id="tcHead"></tr></thead><tbody id="tcBody"></tbody></table></div></section>
          <aside class="card vside" id="tcSide"></aside></div>`;
        $('#tcRt').value = S.rt; $('#tcLiq').value = S.liq;
        const on = (id, ev, fn) => $('#' + id).addEventListener(ev, fn);
        on('tcQ', 'input', (e) => { S.q = e.target.value; render(); });
        on('tcRt', 'change', (e) => { S.rt = e.target.value; render(); });
        on('tcLiq', 'change', (e) => { S.liq = e.target.value; render(); });
        on('tcCats', 'click', (e) => { const b = e.target.closest('button'); if (b) { S.cat = b.dataset.c; render(); } });
        on('tcHead', 'click', (e) => { const th = e.target.closest('th'); if (!th?.dataset.k) return; const k = th.dataset.k; S.sort = S.sort.key === k ? { key: k, dir: -S.sort.dir } : { key: k, dir: k === 'code' ? 1 : -1 }; render(); });
        on('tcBody', 'click', (e) => { const tr = e.target.closest('tr'); if (tr?.dataset.code) { V.setSym(tr.dataset.code); pick(tr.dataset.code); } });
        render(); S.sel = null; pick(V.sym());
      },
      onData() { render(); },
      onSymbol(c) { pick(c); },
      unmount() { det = null; },
    };
  })();

})();
