/* Tab "Hitung Profit" di panel kanan: simulasi beli lalu jual dengan harga dari candle harian atau diisi manual.
   Dimuat sebelum app.js; variabel global app.js (state, M, fPrice, ...) hanya dipakai di dalam fungsi. */
const Calc = (() => {
  const CFG = MARKET === 'us'
    ? { cur: '$', unit: 'saham', lot: 1, invest: 1000, buyFee: 0, sellFee: 0, dec: 2 }
    : { cur: 'Rp', unit: 'lot', lot: 100, invest: 10000000, buyFee: 0.15, sellFee: 0.25, dec: 0 };
  const KEY = 'idxcalc' + (MARKET === 'us' ? '_us' : '');
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })();
  const inp = { invest: saved.invest ?? CFG.invest, buyFee: saved.buyFee ?? CFG.buyFee, sellFee: saved.sellFee ?? CFG.sellFee, frac: !!saved.frac };
  // tiap sisi transaksi: tanggal candle yang dipilih (null = harga manual) dan harganya
  const side = { buy: { date: null, price: null }, sell: { date: null, price: null } };
  let code = null, days = [], loadedAt = 0, picking = null, bound = false, seq = 0;

  const el = () => document.getElementById('paneCalc');
  const q = (id) => document.getElementById(id);
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(inp)); } catch {} };

  const nf = (d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = (v) => (v < 0 ? '-' : '') + CFG.cur + nf(CFG.dec).format(Math.abs(v));
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${MON[+m - 1]} '${y.slice(2)}`; };
  // angka format Indonesia (1.234,5) maupun titik desimal (1234.5); "1.500" dianggap seribu lima ratus
  const num = (v) => {
    const s = String(v ?? '').trim().replace(/[^\d.,-]/g, '');
    if (!s) return NaN;
    const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
    return parseFloat(t);
  };
  const pct = (v) => parseFloat(String(v).replace(',', '.'));
  const amount = (v) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(v); // 4 desimal untuk pecahan saham

  // candle terakhir pada atau sebelum tanggal yang diminta (hari libur mundur ke hari bursa sebelumnya)
  const dayAt = (iso) => { let hit = days[0]; for (const d of days) { if (d.date > iso) break; hit = d; } return hit; };

  function setDate(which, iso) {
    if (!days.length || !iso) return;
    const d = dayAt(iso);
    side[which] = { date: d.date, price: d.c, asked: iso };
    q(`cl_${which}Date`).value = d.date;
    q(`cl_${which}Price`).value = fPrice(d.c);
    hint(which); result();
  }

  function hint(which) {
    const s = side[which], box = q(`cl_${which}Hint`);
    if (!s.date) { box.textContent = 'Harga diisi manual.'; return; }
    const d = dayAt(s.date);
    const isLast = d === days[days.length - 1];
    box.innerHTML = (s.asked && s.asked !== s.date ? `${fmtDate(s.asked)} bukan hari bursa, dipakai ${fmtDate(s.date)}. ` : '')
      + `${isLast && state.data?.marketOpen ? 'Harga terakhir (belum penutupan)' : 'Harga penutupan'} ${fmtDate(d.date)} · rentang hari itu ${fPrice(d.l)} – ${fPrice(d.h)}`;
  }

  function result() {
    const out = q('cl_out');
    const invest = inp.invest, buy = side.buy.price, sell = side.sell.price;
    const bf = (inp.buyFee || 0) / 100, sf = (inp.sellFee || 0) / 100;
    if (!(invest > 0) || !(buy > 0) || !(sell > 0)) { out.innerHTML = '<div class="cl-msg">Isi nilai investasi, harga beli, dan harga jual.</div>'; return; }
    const perUnit = buy * CFG.lot * (1 + bf); // biaya satu lot / satu saham termasuk fee
    const units = MARKET === 'us' && inp.frac ? Math.floor((invest / perUnit) * 1e4) / 1e4 : Math.floor(invest / perUnit + 1e-9);
    if (!(units > 0)) { out.innerHTML = `<div class="cl-msg">Dana belum cukup untuk 1 ${CFG.unit}. Minimal ${money(perUnit)}.</div>`; return; }
    const shares = units * CFG.lot;
    const cost = shares * buy * (1 + bf), proceeds = shares * sell * (1 - sf), profit = proceeds - cost, left = invest - cost;
    const c = profit > 0 ? 'up' : profit < 0 ? 'dn' : 'mut';
    const span = side.buy.date && side.sell.date ? Math.round((Date.parse(side.sell.date) - Date.parse(side.buy.date)) / 86400e3) : null;
    const row = (label, value) => `<tr><td>${label}</td><td>${value}</td></tr>`;
    out.innerHTML = `
      ${span != null && span < 0 ? '<div class="cl-msg warn">Tanggal jual lebih awal daripada tanggal beli.</div>' : ''}
      <div class="cl-profit ${c}"><small>${profit >= 0 ? 'Keuntungan' : 'Kerugian'}</small><b>${profit > 0 ? '+' : ''}${money(profit)}</b><em>${fPct((profit / cost) * 100)}${span > 0 ? ` dalam ${span} hari` : ''}</em></div>
      <table class="cl-tbl">
        ${row('Jumlah dibeli', `${amount(units)} ${CFG.unit}${CFG.lot > 1 ? ` (${amount(shares)} saham)` : ''}`)}
        ${row('Modal terpakai', money(cost))}
        ${row('Sisa dana tidak terpakai', money(left))}
        ${row('Hasil jual bersih', money(proceeds))}
        ${row('Total uang setelah jual', `<b>${money(proceeds + left)}</b>`)}
      </table>`;
  }

  const sideHtml = (which, title) => `
    <div class="cl-side">
      <div class="cl-title"><b>${title}</b><button type="button" class="cl-pick" data-pick="${which}">Pilih di grafik</button></div>
      <div class="cl-grid">
        <label class="cl-fld"><span>Tanggal candle</span><input type="date" id="cl_${which}Date" min="${days[0].date}" max="${days[days.length - 1].date}"></label>
        <label class="cl-fld"><span>Harga (${CFG.cur})</span><input id="cl_${which}Price" inputmode="decimal" autocomplete="off"></label>
      </div>
      <div class="cl-hint" id="cl_${which}Hint"></div>
    </div>`;

  function build(name) {
    el().innerHTML = `
      <div class="cl-head"><b>${esc(code)}</b> <span class="mut">${esc(name)}</span></div>
      <label class="cl-fld"><span>Nilai investasi (${CFG.cur})</span><input id="cl_invest" inputmode="decimal" autocomplete="off" value="${amount(inp.invest)}"></label>
      ${sideHtml('buy', 'Beli')}
      ${sideHtml('sell', 'Jual')}
      <details class="cl-more"><summary>Biaya transaksi</summary>
        <div class="cl-grid">
          <label class="cl-fld"><span>Fee beli (%)</span><input id="cl_buyFee" inputmode="decimal" value="${String(inp.buyFee).replace('.', ',')}"></label>
          <label class="cl-fld"><span>Fee jual + pajak (%)</span><input id="cl_sellFee" inputmode="decimal" value="${String(inp.sellFee).replace('.', ',')}"></label>
        </div>
      </details>
      ${MARKET === 'us' ? `<label class="cl-chk"><input type="checkbox" id="cl_frac" ${inp.frac ? 'checked' : ''}> Boleh beli pecahan saham</label>` : ''}
      <div id="cl_out"></div>
      <div class="cl-note">Simulasi dari data harga historis, bukan rekomendasi. Tanggal yang bisa dipilih: 1 tahun terakhir. Dividen${MARKET === 'us' ? ' dan kurs USD/IDR' : ''} tidak dihitung.</div>`;
    // default: beli ±1 bulan lalu, jual di harga terakhir
    const last = days[days.length - 1];
    setDate('buy', new Date(Date.parse(last.date) - 30 * 86400e3).toISOString().slice(0, 10));
    setDate('sell', last.date);
    side.buy.asked = side.buy.date; hint('buy');
  }

  function bind() {
    if (bound) return;
    bound = true;
    el().addEventListener('input', (e) => {
      const id = e.target.id;
      if (id === 'cl_invest') inp.invest = num(e.target.value);
      else if (id === 'cl_buyFee') inp.buyFee = pct(e.target.value) || 0;
      else if (id === 'cl_sellFee') inp.sellFee = pct(e.target.value) || 0;
      else if (id === 'cl_frac') inp.frac = e.target.checked;
      else if (id === 'cl_buyPrice' || id === 'cl_sellPrice') { const w = id === 'cl_buyPrice' ? 'buy' : 'sell'; side[w] = { date: null, price: num(e.target.value) }; q(`cl_${w}Date`).value = ''; hint(w); }
      else return;
      persist(); result();
    });
    el().addEventListener('change', (e) => {
      const id = e.target.id;
      if (id === 'cl_buyDate') setDate('buy', e.target.value);
      else if (id === 'cl_sellDate') setDate('sell', e.target.value);
      else if (id === 'cl_invest' && inp.invest > 0) e.target.value = amount(inp.invest); // tampilkan angka yang terbaca
    });
    el().addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) startPick(picking === b.dataset.pick ? null : b.dataset.pick); });
    // klik candle di grafik mengisi tanggal yang sedang dipilih
    chart.subscribeClick((p) => {
      if (!picking || !p.time || code !== state.code) return;
      const which = picking;
      startPick(null);
      setDate(which, new Date(p.time * 1000).toISOString().slice(0, 10));
    });
  }

  function startPick(which) {
    picking = which;
    el().querySelectorAll('[data-pick]').forEach((b) => { const on = b.dataset.pick === which; b.classList.toggle('on', on); b.textContent = on ? 'Klik candle… (batal)' : 'Pilih di grafik'; });
  }

  // dipanggil saat tab dibuka atau emiten berganti
  async function sync() {
    if (el().hidden) return;
    bind();
    if (code === state.code && days.length && Date.now() - loadedAt < 60e3) return;
    const want = state.code, mine = ++seq, changed = want !== code;
    if (changed) { picking = null; el().innerHTML = '<div class="cl-msg">Memuat harga…</div>'; code = null; days = []; }
    try {
      const r = await fetch(`/api/stock/${want}?tf=1d`);
      const d = await r.json();
      if (mine !== seq) return;
      if (!r.ok || !d.candles) throw new Error(d.error || 'Data harga harian tidak cukup.');
      const k = d.candles;
      const fresh = k.t.map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), c: k.c[i], h: k.h[i], l: k.l[i] }));
      days = fresh; code = want; loadedAt = Date.now();
      if (changed) build(d.name);
      else { // data diperbarui: pertahankan pilihan pengguna
        for (const w of ['buy', 'sell']) { q(`cl_${w}Date`).max = days[days.length - 1].date; if (side[w].date) { const x = dayAt(side[w].date); side[w].price = x.c; q(`cl_${w}Price`).value = fPrice(x.c); hint(w); } }
        result();
      }
    } catch (e) {
      if (mine !== seq) return;
      code = null; days = [];
      el().innerHTML = `<div class="cl-msg">${esc(e.message)}</div>`;
    }
  }

  return { sync };
})();
