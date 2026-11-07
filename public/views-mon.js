/* Halaman Stock Monitor: harga + seluruh indikator tambahan dalam satu layar */
(function () {
  const KINDS = [['graham', 'Benjamin Graham'], ['pbv', 'PBV Band'], ['div', 'Dividen'], ['tech', 'Technical'], ['flow', 'Money Flow (proksi)'], ['broker', 'Broker Summary']];
  const OV = { sr: true, graham: true, pbv: true, plan: false, ema: false };
  try { Object.assign(OV, JSON.parse(localStorage.getItem('idxmonov') || '{}')); } catch {}
  let ch = null, stock = null, an = null, code = null, tfHandler = null, seq = 0;

  const chip = (text, c = 'na') => `<span class="mchip ${c}">${esc(text)}</span>`;
  const lv = (x) => (x === 'good' ? 'good' : x === 'bad' ? 'bad' : x === 'neutral' ? 'neutral' : 'na');

  function chips() {
    const el = $('#moChips'); if (!el) return;
    const out = [];
    if (an && !an.error) {
      out.push(chip(an.plan.action, lv(an.plan.level)));
      if (an.setup) out.push(chip(an.setup.label, an.setup.state === 'form' || an.setup.state === 'ready' ? 'good' : an.setup.state === 'ext' ? 'bad' : 'neutral'));
      if (an.val?.available && an.val.fair) out.push(chip('Valuasi ' + an.val.verdictLabel.toLowerCase(), an.val.verdict === 'cheap' ? 'good' : an.val.verdict === 'rich' ? 'bad' : 'neutral'));
    }
    const prof = Mod.peek('profile', code);
    if (prof && !prof.error) {
      const r = V.grahamCalc({ ...prof.fd, price: prof.price }, Mod.getY());
      const cons = [r.gn, r.iv].filter((v) => v != null);
      if (cons.length) { const m = (Math.min(...cons) - prof.price) / Math.min(...cons); out.push(chip('Graham MoS ' + Mod.pctT(m, 0), m >= 0.3 ? 'good' : m >= 0 ? 'neutral' : 'bad')); }
      const e = V.divEnrich({ ...prof.fd, price: prof.price });
      if (e.yld != null) out.push(chip('Yield ' + Mod.p1(e.yld), e.safety === 'berisiko' ? 'bad' : e.safety === 'aman' ? 'good' : 'neutral'));
    }
    const pbv = Mod.peek('pbv', code);
    if (pbv?.ok) out.push(chip('PBV z ' + nf2.format(pbv.z), pbv.z <= -0.5 ? 'good' : pbv.z >= 0.5 ? 'bad' : 'neutral'));
    const t = Mod.peek('tech', code);
    if (t && !t.error) out.push(chip('Tech ' + t.summary.all.label, t.summary.all.score >= 0.1 ? 'good' : t.summary.all.score <= -0.1 ? 'bad' : 'na'));
    const f = Mod.peek('flow', code);
    if (f?.summary) out.push(chip(Mod.FST[f.summary.st][0], f.summary.st === 'acc' || f.summary.st === 'acc_h' ? 'good' : f.summary.st === 'dist' || f.summary.st === 'dist_h' ? 'bad' : 'na'));
    const bk = Mod.bkLoad(code);
    if (bk?.rows?.length) { const a = Mod.analyzeBroker(bk.rows); out.push(chip('Broker: ' + (a.st === 'acc' ? 'akumulasi' : a.st === 'dist' ? 'distribusi' : 'netral'), a.st === 'acc' ? 'good' : a.st === 'dist' ? 'bad' : 'na')); }
    el.innerHTML = out.join('');
  }

  function head() {
    const el = $('#moTitle'); if (!el) return;
    if (!stock || stock.error) { el.innerHTML = `<b>${esc(code)}</b> <span class="mut">${esc(stock?.error || 'Memuat…')}</span>`; return; }
    const l = stock.last;
    el.innerHTML = `<b style="font-size:17px">${esc(code)}</b> <span class="mut">${esc(shortName(stock.name))}</span> <b style="font-size:17px;margin-left:8px">${fPrice(l.price)}</b> <span class="${cls(l.chg)}">${l.chg > 0 ? '+' : ''}${fPrice(l.chg)} (${fPct(l.chgPct)})</span> <span class="mut" style="margin-left:8px">${TF_LABEL[stock.tf]}${state.data?.marketOpen ? ' · bursa buka' : ''}</span>`;
  }

  function plan() {
    const el = $('#moPlan'); if (!el) return;
    if (!an) { el.innerHTML = '<div class="skel"></div><div class="skel" style="width:70%"></div><div class="skel"></div>'; return; }
    if (an.error) { el.innerHTML = `<div class="msg-sm">${esc(an.error)}</div>`; return; }
    const divs = (stock?.divs || []).filter((d) => d.active).slice(0, 4);
    el.innerHTML = `<h3 style="margin-bottom:10px">Rencana &amp; sinyal</h3>${verdictHtml(an)}${setupHtml(an)}${planHtml(an)}
      ${divs.length ? `<div class="sec"><h4>Divergence aktif</h4>${divs.map((v) => `<div class="dv-row act"><span class="chip ${v.kind}">${v.kind === 'bull' ? '▲ Bull' : '▼ Bear'}</span><div><b>${v.ind}</b> <span class="mut">${v.forming ? 'Sedang terbentuk' : v.mode === 'regular' ? 'Regular' : 'Hidden'}</span></div><div class="age">${v.forming ? '● terbentuk' : v.age + ' ' + BAR_LABEL[stock.tf] + ' lalu'}</div></div>`).join('')}</div>` : ''}`;
  }

  function draw() {
    if (ch) { V.charts = V.charts.filter((x) => x !== ch); try { ch.remove(); } catch {} ch = null; }
    const box = $('#moChart'); if (!box || !stock || stock.error) return;
    ch = Mod.newChart(box);
    const c = stock.candles, n = c.t.length;
    ch.timeScale().applyOptions({ timeVisible: intraday(stock.tf) });
    const cs = ch.addSeries(LW.CandlestickSeries, { upColor: COL.up, downColor: COL.dn, borderUpColor: COL.up, borderDownColor: COL.dn, wickUpColor: COL.up, wickDownColor: COL.dn, priceLineColor: COL.cross, priceLineStyle: LW.LineStyle.Dotted });
    cs.setData(c.t.map((t, i) => ({ time: t, open: c.o[i], high: c.h[i], low: c.l[i], close: c.c[i] })));
    const vol = ch.addSeries(LW.HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
    ch.priceScale('vol').applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    vol.setData(c.t.map((t, i) => ({ time: t, value: c.v[i], color: rgba(c.c[i] >= c.o[i] ? COL.up : COL.dn, 0.25) })));
    if (OV.ema) for (const [p, color] of [[20, '#f5a623'], [50, '#4da3ff']]) {
      const arr = IND.ema(c.c, p), s = ch.addSeries(LW.LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title: 'EMA' + p });
      s.setData(c.t.map((t, i) => (arr[i] == null ? null : { time: t, value: arr[i] })).filter(Boolean));
    }
    const line = (price, color, title, style = LW.LineStyle.Dashed, width = 1) => { if (price > 0) cs.createPriceLine({ price, color, lineWidth: width, lineStyle: style, axisLabelVisible: true, title }); };
    if (OV.sr && stock.sr) {
      stock.sr.supports.forEach((l, i) => line(l.price, COL.sup, 'S' + (i + 1), LW.LineStyle.Solid, 2));
      stock.sr.resistances.forEach((l, i) => line(l.price, COL.res, 'R' + (i + 1), LW.LineStyle.Solid, 2));
    }
    const prof = Mod.peek('profile', code), pbv = Mod.peek('pbv', code);
    if (OV.graham && prof && !prof.error) {
      const r = V.grahamCalc({ ...prof.fd, price: prof.price }, Mod.getY());
      if (r.gn) line(r.gn, '#c084fc', 'Graham', LW.LineStyle.Dashed, 1);
      if (r.iv) line(r.iv, '#e879f9', 'Intrinsik', LW.LineStyle.Dotted, 1);
    }
    if (OV.pbv && pbv?.ok) {
      line(pbv.at.mean, COL.mut, `PBV ${nf2.format(pbv.bands.mean)}×`, LW.LineStyle.Dashed);
      line(pbv.at.m1, rgba(COL.up, 0.9), 'PBV −1σ', LW.LineStyle.Dotted);
      line(pbv.at.p1, rgba(COL.dn, 0.9), 'PBV +1σ', LW.LineStyle.Dotted);
    }
    if (OV.plan && an && !an.error && an.plan) {
      line(an.plan.zone[0], rgba(COL.up, 0.9), 'Beli', LW.LineStyle.Dotted); line(an.plan.zone[1], rgba(COL.up, 0.9), '', LW.LineStyle.Dotted);
      line(an.plan.stop, rgba(COL.dn, 0.9), 'SL', LW.LineStyle.Dotted); line(an.plan.t1, rgba(COL.up, 0.9), 'T1', LW.LineStyle.Dotted);
    }
    ch.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 6 });
  }

  async function load(c) {
    const my = ++seq;
    code = c; stock = null; an = null;
    const host = $('#moMods'); if (!host) return;
    $('#moCode').value = c;
    head(); plan(); chips(); draw();
    host.innerHTML = KINDS.map(([k, title]) => `<section class="card mod-card" data-mod="${k}" data-code="${c}"><h3>${title}</h3><div class="modbody"></div></section>`).join('');
    host.querySelectorAll('.mod-card').forEach((s) => Mod.fillBody(s.dataset.mod, s.querySelector('.modbody'), c, false));
    ['profile', 'pbv', 'tech', 'flow', 'div'].forEach((k) => Mod.get(k, c, state.tf).then(() => { if (seq === my && V.cur === 'mon') { chips(); if (k === 'profile' || k === 'pbv') draw(); } }));
    const [s, a] = await Promise.all([V.api(`/api/stock/${c}?tf=${state.tf}`).catch((e) => ({ error: e.message })), V.api(`/api/analysis/${c}?tf=${state.tf}`).catch((e) => ({ error: e.message }))]);
    if (seq !== my || V.cur !== 'mon') return;
    stock = s; an = a;
    head(); plan(); chips(); draw();
  }
  async function refresh() {
    if (V.cur !== 'mon') return;
    if (state.data?.marketOpen && !document.hidden && code) {
      try {
        const [s, a] = await Promise.all([V.api(`/api/stock/${code}?tf=${state.tf}`), V.api(`/api/analysis/${code}?tf=${state.tf}`)]);
        if (V.cur === 'mon') { stock = s; an = a; head(); plan(); chips(); draw(); }
      } catch {}
    }
    V.after(refresh, 60000);
  }

  V.views.mon = {
    mount(el) {
      el.innerHTML = `<div class="mon">
        <div class="card mon-top"><div class="mon-sym">${V.symInputHtml('moCode', V.sym())}<button class="btn-sm pri" id="moGo">Muat</button></div>
          <div class="mon-title" id="moTitle"></div><div class="mon-chips" id="moChips"></div></div>
        <div class="mon-grid">
          <section class="card mon-chart"><div class="mon-ctl">${[['sr', 'Support/Resistance'], ['graham', 'Graham'], ['pbv', 'PBV band'], ['plan', 'Rencana entry'], ['ema', 'EMA 20/50']].map(([k, l]) => `<button class="pill ${OV[k] ? 'on' : ''}" data-ov="${k}">${l}</button>`).join('')}</div>
            <div class="chartbox" style="margin:0 10px 10px;min-height:440px"><div id="moChart"></div></div></section>
          <section class="card mon-plan" id="moPlan"></section>
        </div>
        <div class="mon-mods" id="moMods"></div></div>`;
      const go = () => { const c = V.setSym($('#moCode').value); if (c) { V.stale = true; load(c); } };
      $('#moGo').addEventListener('click', go);
      $('#moCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      el.querySelector('.mon-ctl').addEventListener('click', (e) => {
        const b = e.target.closest('[data-ov]'); if (!b) return;
        OV[b.dataset.ov] = !OV[b.dataset.ov]; b.classList.toggle('on', OV[b.dataset.ov]);
        try { localStorage.setItem('idxmonov', JSON.stringify(OV)); } catch {}
        draw();
      });
      V.onThemeChange = () => draw();
      document.addEventListener('idxbroker', chips);
      tfHandler = () => { if (V.cur === 'mon') V.after(() => load(code || V.sym()), 0); };
      $('#tfSeg').addEventListener('click', tfHandler);
      V.stale = true;
      load(V.sym());
      V.after(refresh, 60000);
    },
    onSymbol(c) { load(c); },
    unmount() { document.removeEventListener('idxbroker', chips); if (tfHandler) $('#tfSeg').removeEventListener('click', tfHandler); tfHandler = null; ch = null; stock = null; an = null; seq++; },
  };

  V.start();
})();
