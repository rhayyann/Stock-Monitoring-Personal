/* Tab tambahan: navigasi, util bersama, strip pasar, dan Glosarium.
   Memakai global dari app.js (state, CATS, fPrice, fPct, nf0/nf1/nf2, esc, cls, LW, COL, ...). */
const V = { cur: 'market', views: {}, timers: [], charts: [], onThemeChange: null };

(function () {
  const page = $('#page'), market = $('#viewMarket'), nav = $('#navTabs');

  V.api = async (p) => {
    const r = await fetch(p);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'HTTP ' + r.status);
    return d;
  };
  V.after = (fn, ms) => { const id = setTimeout(fn, ms); V.timers.push(id); return id; };
  V.reset = () => {
    V.timers.forEach(clearTimeout); V.timers = [];
    V.charts.forEach((c) => { try { c.remove(); } catch {} }); V.charts = [];
    V.onThemeChange = null;
  };
  V.ts = (sec) => { const d = new Date(sec * 1000); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}`; };
  V.isoDate = (iso) => { const [y, m, d] = iso.split('-'); return `${+d} ${MON[+m - 1]} '${y.slice(2)}`; };
  // baca angka format Indonesia (1.234,5) maupun format titik desimal (1234.5); "1.597" dianggap ribuan
  V.num = (v) => {
    const s = String(v ?? '').trim().replace(/\s/g, '');
    if (!s) return NaN;
    const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
    const x = parseFloat(t);
    return isFinite(x) ? x : NaN;
  };

  // kode emiten aktif dipakai bersama semua tab
  V.sym = () => state.code;
  V.setSym = (code) => { code = String(code || '').toUpperCase().replace(/\.JK$/, ''); if (M.codeRe.test(code)) { state.code = code; save(); return code; } return null; };

  // input kode dengan saran (datalist) dari data screener yang sudah dimuat
  V.symInputHtml = (id, value) => `<input id="${id}" list="vCodes" value="${esc(value || '')}" placeholder="Kode, mis. ${M.defaultCode}" autocomplete="off" spellcheck="false" style="text-transform:uppercase">`;
  V.fillDatalist = () => {
    let dl = $('#vCodes');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'vCodes'; document.body.appendChild(dl); }
    if (state.data) dl.innerHTML = state.data.rows.map((r) => `<option value="${r.code}">${esc(r.name)}</option>`).join('');
  };

  V.catCounts = (rows) => Object.fromEntries(CATS.map((c) => [c.id, rows.filter((r) => r.price >= c.min && r.price < c.max).length]));
  V.catTabsHtml = (rows, cur) => { const n = V.catCounts(rows); return CATS.map((c) => `<button data-c="${c.id}" class="${cur === c.id ? 'on' : ''}">${c.label}<em>${n[c.id]}</em></button>`).join(''); };
  V.inCat = (r, id) => { const c = CATS.find((x) => x.id === id) || CATS[0]; return r.price >= c.min && r.price < c.max; };
  V.sorter = (key, dir, get) => (a, b) => { const x = get(a, key) ?? -Infinity, y = get(b, key) ?? -Infinity; const c = typeof x === 'string' ? x.localeCompare(y) : x - y; return c * dir; };
  V.thHtml = (cols, sort) => cols.map(([k, label, cl]) => `<th ${k ? `data-k="${k}"` : ''} class="${cl || ''}${sort.key === k ? ' sorted' : ''}" ${sort.key === k ? `data-dir="${sort.dir > 0 ? '↑' : '↓'}"` : ''}>${label}</th>`).join('');
  V.nav = (v) => nav.querySelector(`[data-v="${v}"]`);

  // ---------- pindah tab ----------
  V.setView = (v) => {
    if (!V.views[v] && v !== 'market') v = 'market';
    const prev = V.cur;
    if (prev !== 'market') V.views[prev]?.unmount?.();
    V.reset();
    V.cur = v;
    try { localStorage.setItem('idxview', v); } catch {}
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    const isMarket = v === 'market';
    market.hidden = !isMarket; page.hidden = isMarket; page.innerHTML = '';
    try { history.replaceState(null, '', '#' + v); } catch {}
    if (isMarket) {
      if (V.stale) { V.stale = false; selectStock(state.code, true); } else layoutPanes();
    } else { V.fillDatalist(); V.views[v].mount(page); }
  };
  nav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) V.setView(b.dataset.v); });

  // pencarian di header ikut bekerja di semua tab
  const origSelect = selectStock;
  selectStock = function (code, scroll) {
    if (V.cur === 'market') return origSelect(code, scroll);
    const c = V.setSym(code);
    if (c) { V.stale = true; V.views[V.cur]?.onSymbol?.(c); }
  };
  const origRender = renderScreener;
  renderScreener = function () { origRender(); V.fillDatalist(); if (V.cur !== 'market') V.views[V.cur]?.onData?.(); };
  const origTheme = applyTheme;
  applyTheme = function (t) { origTheme(t); V.onThemeChange?.(); };

  // ---------- strip pasar (indeks + jumlah saham naik/turun) ----------
  async function marketStrip() {
    try {
      const m = await V.api('/api/market');
      const b = m.breadth;
      const mv = (r) => `<span class="mv" data-code="${r.code}"><b>${r.code}</b> <span class="${cls(r.chgPct)}">${fPct(r.chgPct, 1)}</span></span>`;
      $('#mktStrip').innerHTML = m.indices.map((i) => `<span>${i.name} <b>${nf2.format(i.price)}</b> <span class="${cls(i.chg)}">${fPct(i.chgPct)}</span></span><i class="sepd"></i>`).join('')
        + `<span><span class="up">▲ ${b.adv}</span> <span class="dn">▼ ${b.dec}</span> <span>■ ${b.unc}</span></span>`
        + (m.gainers.length ? `<span class="mvgrp"><i class="sepd"></i><span>Naik: ${m.gainers.slice(0, 3).map(mv).join(' ')}</span><i class="sepd"></i><span>Turun: ${m.losers.slice(0, 3).map(mv).join(' ')}</span></span>` : '');
    } catch { /* strip bersifat tambahan */ }
    setTimeout(marketStrip, 60000);
  }
  $('#mktStrip').addEventListener('click', (e) => { const el = e.target.closest('.mv'); if (!el) return; if (V.cur !== 'market') V.setView('market'); selectStock(el.dataset.code, true); });
  marketStrip();

  // ---------- Glosarium ----------
  const G = [
    ['Valuasi', 'EPS', 'Earnings Per Share', 'Laba bersih per saham (12 bulan terakhir). EPS naik dari tahun ke tahun menandakan laba tumbuh lebih cepat daripada jumlah saham.'],
    ['Valuasi', 'BVPS', 'Book Value Per Share', 'Nilai buku per saham = ekuitas pemegang saham dibagi jumlah saham. Gambaran kasar "harga aset bersih" tiap saham.'],
    ['Valuasi', 'PER', 'Price to Earnings Ratio', 'Harga dibagi EPS. Berapa kali laba tahunan yang dibayar pasar. PER rendah belum tentu murah (laba bisa menurun), PER tinggi biasanya menuntut pertumbuhan tinggi. Bandingkan dengan sektor yang sama.'],
    ['Valuasi', 'PBV', 'Price to Book Value', 'Harga dibagi BVPS. Di bawah 1× berarti harga lebih rendah dari nilai buku. Paling relevan untuk bank dan emiten berbasis aset; harus dibaca bersama ROE.'],
    ['Valuasi', 'ROE', 'Return on Equity', 'Laba bersih dibagi ekuitas. Seberapa efisien perusahaan mengolah modal pemegang saham. ROE konsisten di atas ±12-15% umumnya baik.'],
    ['Valuasi', 'ROA', 'Return on Assets', 'Laba bersih dibagi total aset. Efisiensi penggunaan seluruh aset, termasuk yang dibiayai utang.'],
    ['Valuasi', 'Margin bersih', 'Net Profit Margin', 'Laba bersih dibagi pendapatan. Berapa persen pendapatan yang menjadi laba. Perbandingan paling adil dilakukan antar emiten di industri yang sama.'],
    ['Valuasi', 'DER', 'Debt to Equity Ratio', 'Total utang dibagi ekuitas. Semakin tinggi semakin besar beban bunga dan risiko saat laba turun. Tidak relevan untuk bank karena utang (dana pihak ketiga) adalah bahan baku usahanya.'],
    ['Valuasi', 'Current ratio', 'Rasio lancar', 'Aset lancar dibagi kewajiban lancar. Di bawah 1× berarti kewajiban jangka pendek lebih besar dari aset yang mudah dicairkan.'],
    ['Valuasi', 'Free Cash Flow', 'Arus kas bebas', 'Arus kas operasi dikurangi belanja modal. Uang yang benar-benar tersisa untuk dividen, pelunasan utang, atau ekspansi.'],
    ['Valuasi', 'CAGR', 'Compound Annual Growth Rate', 'Laju pertumbuhan tahunan majemuk. Dipakai untuk menilai pertumbuhan laba atau dividen selama beberapa tahun.'],
    ['Valuasi', 'Graham Number', '√(22,5 × EPS × BVPS)', 'Batas harga wajar "defensif" menurut Benjamin Graham: PER maksimal 15× dan PBV maksimal 1,5× (15 × 1,5 = 22,5). Berlaku bila EPS dan BVPS positif.'],
    ['Valuasi', 'Nilai intrinsik Graham', 'EPS × (8,5 + 2g) × 4,4 / Y', 'Rumus revisi Graham: 8,5 = PER perusahaan tanpa pertumbuhan, g = perkiraan pertumbuhan laba tahunan (%), 4,4 = imbal hasil obligasi di zamannya, Y = imbal hasil obligasi saat ini (%). Sangat sensitif terhadap g, jadi pakai g konservatif.'],
    ['Valuasi', 'Margin of Safety', 'Margin keamanan', 'Selisih antara nilai wajar dan harga beli, dibagi nilai wajar. Semakin besar, semakin besar bantalan bila estimasi Anda meleset. Graham menyarankan minimal 30%.'],
    ['Valuasi', 'PBV Band', 'Pita PBV historis', 'Grafik PBV dari waktu ke waktu dengan garis rata-rata dan ±1/±2 simpangan baku. Posisi PBV sekarang terhadap band menunjukkan murah/mahal dibanding riwayatnya sendiri, bukan dibanding emiten lain.'],
    ['Valuasi', 'Z-score', 'Simpangan baku', 'Seberapa jauh nilai sekarang dari rata-rata historis, dalam satuan simpangan baku. Di bawah −1 tergolong murah historis, di atas +1 mahal historis.'],
    ['Dividen', 'Dividend yield', 'Imbal hasil dividen', 'Dividen per saham setahun dibagi harga. Yield tinggi bisa menandakan harga yang turun karena risiko, jadi cek payout dan keberlanjutan labanya.'],
    ['Dividen', 'Payout ratio', 'Rasio pembayaran dividen', 'Persentase laba yang dibagikan sebagai dividen. Di atas 100% berarti dividen melebihi laba dan sulit dipertahankan; 30-70% umumnya sehat.'],
    ['Dividen', 'Cum date / Ex date', 'Tanggal berhak dividen', 'Anda berhak dividen bila memegang saham sampai akhir cum date. Pada ex date saham diperdagangkan tanpa hak dividen dan harga cenderung turun sebesar dividen.'],
    ['Teknikal', 'Support', 'Area penyangga', 'Level harga tempat pembeli cenderung muncul dan menahan penurunan. Makin sering diuji, makin dikenal pasar, tetapi bisa jebol.'],
    ['Teknikal', 'Resistance', 'Area hambatan', 'Level harga tempat penjual cenderung muncul dan menahan kenaikan. Resistance yang ditembus sering berubah menjadi support.'],
    ['Teknikal', 'Tren', 'Arah harga', 'Naik bila puncak dan lembah makin tinggi, turun bila makin rendah. EMA yang berurutan (harga > EMA20 > EMA50) sering dipakai sebagai penanda tren.'],
    ['Teknikal', 'SMA / EMA', 'Moving average', 'Rata-rata harga penutupan N bar. EMA memberi bobot lebih pada harga terbaru sehingga lebih cepat bereaksi.'],
    ['Teknikal', 'MACD', 'Moving Average Convergence Divergence', 'Selisih EMA12 dan EMA26 (garis MACD), dengan garis sinyal EMA9. Histogram = MACD − sinyal; histogram yang naik menandakan momentum menguat.'],
    ['Teknikal', 'RSI', 'Relative Strength Index', 'Osilator 0-100 dari kekuatan kenaikan vs penurunan. Di bawah 30 dianggap jenuh jual, di atas 70 jenuh beli; di tren kuat bisa bertahan lama di zona itu.'],
    ['Teknikal', 'Stochastic RSI', 'StochRSI', 'Stochastic yang dihitung atas nilai RSI, sehingga lebih cepat dan sensitif. Cross K di atas D dari area bawah sering dipakai sebagai timing masuk.'],
    ['Teknikal', 'Divergence', 'Bullish / Bearish', 'Harga dan indikator bergerak berlawanan. Bullish: harga membuat low lebih rendah tetapi indikator membuat low lebih tinggi (momentum turun melemah). Bearish: harga membuat high lebih tinggi tetapi indikator lebih rendah.'],
    ['Teknikal', 'Regular vs Hidden', 'Jenis divergence', 'Regular memberi sinyal potensi pembalikan. Hidden (harga higher low, indikator lower low) memberi sinyal kelanjutan tren.'],
    ['Teknikal', 'Bollinger Bands', 'Pita Bollinger', 'Rata-rata 20 bar ± 2 simpangan baku. Pita menyempit = volatilitas rendah (sering mendahului pergerakan besar); harga menyentuh pita bukan otomatis sinyal beli/jual.'],
    ['Teknikal', 'ATR', 'Average True Range', 'Rata-rata rentang pergerakan harga per bar. Dipakai untuk mengatur jarak stop loss dan ukuran posisi sesuai volatilitas.'],
    ['Teknikal', 'Supertrend / PSAR', 'Pengikut tren', 'Indikator berbasis ATR (Supertrend) atau percepatan (Parabolic SAR) yang berbalik arah saat tren patah. Efektif di tren, banyak sinyal palsu saat sideways.'],
    ['Teknikal', 'Ichimoku', 'Ichimoku Kinko Hyo', 'Sistem lima garis: Tenkan (9), Kijun (26), Senkou Span A/B (awan, digeser 26 bar ke depan), Chikou (harga digeser 26 bar ke belakang).'],
    ['Teknikal', 'ADX', 'Average Directional Index', 'Mengukur kekuatan tren (bukan arahnya). Di atas 20-25 berarti ada tren; +DI di atas −DI berarti tren naik.'],
    ['Teknikal', 'CCI / Williams %R', 'Osilator momentum', 'CCI mengukur jarak harga dari rata-ratanya (di bawah −100 jenuh jual, di atas +100 jenuh beli). Williams %R berskala −100..0 (di bawah −80 jenuh jual).'],
    ['Teknikal', 'Pivot point', 'Level harian', 'Level support/resistance yang dihitung dari high, low, close bar sebelumnya (Classic, Fibonacci, atau Camarilla). Dipakai trader jangka pendek sebagai acuan sesi berikutnya.'],
    ['Teknikal', 'Fibonacci retracement', 'Level koreksi', 'Garis pada 23,6%, 38,2%, 50%, 61,8%, 78,6% dari satu ayunan harga, dipakai sebagai area potensi pantulan saat koreksi.'],
    ['Teknikal', 'Breakout / Pullback', 'Tembus / koreksi', 'Breakout: harga menembus resistance (idealnya dengan volume naik). Pullback: harga kembali menguji level yang baru ditembus atau area dukungan.'],
    ['Aliran dana', 'OBV', 'On-Balance Volume', 'Akumulasi volume: ditambah saat harga naik, dikurangi saat turun. OBV naik saat harga datar/turun mengisyaratkan akumulasi tersembunyi.'],
    ['Aliran dana', 'CMF', 'Chaikin Money Flow', 'Rata-rata 20 bar dari posisi penutupan dalam rentang harian dikali volume. Di atas +0,1 condong akumulasi, di bawah −0,1 condong distribusi.'],
    ['Aliran dana', 'MFI', 'Money Flow Index', 'RSI yang memasukkan volume. Di bawah 20 jenuh jual, di atas 80 jenuh beli.'],
    ['Aliran dana', 'Broker summary', 'Net buy/sell per broker', 'Data transaksi bersih per kode broker dari bursa. Tidak tersedia di Yahoo Finance, sehingga tab Money Flow hanya memakai proksi dari harga dan volume.'],
    ['Trading', 'Stop loss', 'Batas rugi', 'Harga keluar yang ditentukan sebelum masuk untuk membatasi kerugian. Taruh di level yang membuktikan skenario Anda salah, bukan sekadar persentase tetap.'],
    ['Trading', 'R:R', 'Risk : Reward', 'Perbandingan potensi untung ke potensi rugi. R:R 2 berarti target dua kali jarak stop loss. R:R di bawah 1,2 jarang layak.'],
    ['Trading', 'Averaging down', 'Rata-rata turun', 'Menambah posisi di harga lebih rendah untuk menurunkan harga rata-rata. Menurunkan titik impas, tetapi menambah modal di saham yang sedang turun; lakukan hanya bila alasan beli awal masih berlaku dan dengan batas total modal.'],
    ['Pasar IDX', 'Lot', '1 lot = 100 saham', 'Satuan perdagangan di BEI. Beli 5 lot berarti 500 saham.'],
    ['Pasar IDX', 'Fraksi harga', 'Tick size', 'Selisih harga minimum: Rp1 (<200), Rp2 (200-<500), Rp5 (500-<2.000), Rp10 (2.000-<5.000), Rp25 (≥5.000). Level di aplikasi ini dibulatkan sesuai fraksi.'],
    ['Pasar IDX', 'ARA / ARB', 'Auto rejection', 'Batas kenaikan/penurunan harga harian. Besarnya bergantung rentang harga dan bisa diubah regulator; cek aturan BEI terbaru.'],
    ['Pasar IDX', 'IHSG', 'Indeks Harga Saham Gabungan', 'Indeks seluruh saham di BEI. Strip di bawah header menampilkan IHSG dan jumlah saham naik/turun hari ini.'],
    ['Pasar IDX', 'Likuiditas', 'Nilai transaksi harian', 'Rata-rata nilai transaksi per hari. Saham tidak likuid sulit dibeli/dijual di harga yang diinginkan; filter likuiditas membantu menyaringnya.'],
    ['Pasar AS', 'Jam bursa AS', 'NYSE & Nasdaq', 'Sesi reguler 09:30-16:00 waktu New York: sekitar 20:30-03:00 WIB saat musim panas (EDT) dan 21:30-04:00 WIB saat musim dingin (EST). Data pre-market dan after-hours tidak disertakan.'],
    ['Pasar AS', 'Indeks AS', 'S&P 500, Nasdaq, Dow', 'S&P 500: 500 perusahaan besar. Nasdaq Composite: condong ke teknologi. Dow Jones: 30 perusahaan blue chip, dibobot menurut harga.'],
    ['Pasar AS', 'Fraksi & lot AS', '$0,01', 'Harga bergerak dalam kelipatan $0,01 dan bisa dibeli per 1 saham (sebagian broker mendukung pecahan saham). Tidak ada ARA/ARB harian; ada penghentian sementara (halt) saat volatilitas ekstrem.'],
    ['Pasar AS', 'ADR', 'American Depositary Receipt', 'Sertifikat saham perusahaan non-AS yang diperdagangkan di bursa AS. Laporan keuangannya sering dalam mata uang lain dan satu ADR bisa mewakili beberapa saham asli, sehingga rasio berbasis nilai buku perlu hati-hati.'],
    ['Pasar AS', 'Risiko kurs & pajak', 'Investor Indonesia', 'Hasil dalam rupiah dipengaruhi kurs USD/IDR. Dividen saham AS umumnya dipotong pajak di sumber; tarifnya bergantung status pajak dan broker Anda.'],
    ['Aplikasi', 'Sedang terbentuk', 'Entry dini', 'Low kedua sudah lebih rendah tetapi indikator lebih tinggi, harga belum naik. Divergence belum terkonfirmasi sehingga bisa batal bila harga menembus lebih rendah.'],
    ['Aplikasi', 'Mendekati', 'Antisipasi', 'Harga tinggal sedikit di atas low sebelumnya sementara indikator masih lebih tinggi dari levelnya saat itu. Divergence belum terjadi.'],
    ['Aplikasi', 'Siap / Mulai terkonfirmasi', '5 konfirmasi', 'Setelah divergence: StochRSI naik, MACD naik, penutupan di atas EMA20, breakout 3 bar, dan volume > 1,2× rata-rata. Siap = minimal 3 konfirmasi dengan R:R memadai.'],
  ];

  V.views.gloss = {
    mount(el) {
      const cats = ['Semua', ...new Set(G.map((g) => g[0]))];
      el.innerHTML = `<div class="card" style="padding:16px"><h3 style="margin-bottom:12px">Glosarium <small>${G.length} istilah</small></h3>
        <div class="gl-search"><input id="glQ" placeholder="Cari istilah, mis. PBV, divergence, payout…" autocomplete="off"><div class="seg sm" id="glCat" style="flex-wrap:wrap">${cats.map((c, i) => `<button data-c="${c}" class="${i ? '' : 'on'}">${c}</button>`).join('')}</div></div>
        <div class="gl-grid" id="glGrid"></div></div>`;
      let cat = 'Semua';
      const draw = () => {
        const q = $('#glQ').value.trim().toLowerCase();
        const list = G.filter((g) => (cat === 'Semua' || g[0] === cat) && (!q || (g[1] + ' ' + g[2] + ' ' + g[3]).toLowerCase().includes(q)));
        $('#glGrid').innerHTML = list.map((g) => `<div class="gl-item"><div class="cat">${g[0]}</div><h4>${esc(g[1])}<small>${esc(g[2])}</small></h4><p>${esc(g[3])}</p></div>`).join('') || '<div class="msg">Tidak ada istilah yang cocok.</div>';
      };
      $('#glQ').addEventListener('input', draw);
      $('#glCat').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; cat = b.dataset.c; $('#glCat').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
      draw();
    },
  };

  // buka tab terakhir / dari hash URL
  let start = (location.hash || '').slice(1);
  try { start = start || localStorage.getItem('idxview') || 'market'; } catch {}
  V.start = () => { if (start && start !== 'market') V.setView(start); };
})();
