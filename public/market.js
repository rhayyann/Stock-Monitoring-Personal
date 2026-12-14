/* Pasar aktif: IDX atau saham AS. Dimuat sebelum skrip lain. Pindah pasar = simpan pilihan lalu muat ulang halaman,
   sehingga setiap pasar punya emiten terpilih, filter, dan garis gambar sendiri. */
const MARKET = (() => {
  let m = 'id';
  try {
    const q = new URLSearchParams(location.search).get('m');
    if (q === 'us' || q === 'id') localStorage.setItem('idxmarket', q);
    m = localStorage.getItem('idxmarket') || 'id';
  } catch {}
  return m === 'us' ? 'us' : 'id';
})();

const M = (() => {
  const nf = (d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
  const n0 = nf(0), n2 = nf(2);
  const range = (id, label, min, max) => ({ id, label, min, max });
  const ID = {
    id: 'id', sk: '', cur: 'Rp', unit: 'lot', lotSize: 100, defaultCode: 'BBCA', minTyped: 3, codeRe: /^[A-Z0-9]{2,6}$/,
    priceFmt: (v) => (Math.abs(v) >= 200 ? n0.format(Math.round(v)) : n2.format(v)),
    money: (v) => (v < 0 ? '-' : '') + 'Rp' + n0.format(Math.abs(Math.round(v))),
    cats: [range('all', 'Semua', 0, Infinity), range('c1', '< 500', 0, 500), range('c2', '500 – 1.000', 500, 1000), range('c3', '1.000 – 1.500', 1000, 1500), range('c4', '1.500 – 2.000', 1500, 2000), range('c5', '2.000 – 3.000', 2000, 3000), range('c6', '> 3.000', 3000, Infinity)],
    liq: [['0', 'Semua'], ['100000000', '≥ Rp100 jt'], ['500000000', '≥ Rp500 jt'], ['1000000000', '≥ Rp1 M'], ['5000000000', '≥ Rp5 M']],
    liqDefault: '100000000', flowLiq: '500000000', grahamLiq: 1e8, grahamLiqText: 'Rp100 jt', divLiq: 5e7, grahamY: 7, grahamMos: '0', buyFee: '0.15', sellFee: '0.25',
  };
  const US = {
    id: 'us', sk: '_us', cur: '$', unit: 'saham', lotSize: 1, defaultCode: 'AAPL', minTyped: 1, codeRe: /^[A-Z0-9]{1,6}([.-][A-Z]{1,2})?$/,
    priceFmt: (v) => n2.format(v),
    money: (v) => (v < 0 ? '-' : '') + '$' + n2.format(Math.abs(v)),
    cats: [range('all', 'Semua', 0, Infinity), range('c1', '< $20', 0, 20), range('c2', '$20 – 50', 20, 50), range('c3', '$50 – 100', 50, 100), range('c4', '$100 – 200', 100, 200), range('c5', '$200 – 500', 200, 500), range('c6', '> $500', 500, Infinity)],
    liq: [['0', 'Semua'], ['1000000', '≥ $1 jt'], ['10000000', '≥ $10 jt'], ['50000000', '≥ $50 jt'], ['250000000', '≥ $250 jt']],
    liqDefault: '10000000', flowLiq: '50000000', grahamLiq: 5e6, grahamLiqText: '$5 jt', divLiq: 1e6, grahamY: 5, grahamMos: 'all', buyFee: '0', sellFee: '0',
  };
  const cfg = MARKET === 'us' ? US : ID;
  cfg.liqOptions = (suffix = '') => cfg.liq.map(([v, label]) => `<option value="${v}">${label}${v === '0' ? '' : suffix}</option>`).join('');
  return cfg;
})();

// semua panggilan API membawa pasar aktif
if (MARKET === 'us') {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (url, opts) => originalFetch(typeof url === 'string' && url.startsWith('/api/') ? url + (url.includes('?') ? '&' : '?') + 'm=us' : url, opts);
}

// tombol pilih pasar di header
(() => {
  const seg = document.getElementById('mktSeg');
  if (!seg) return;
  seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.mk === MARKET));
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.mk === MARKET) return;
    try { localStorage.setItem('idxmarket', b.dataset.mk); } catch {}
    history.replaceState(null, '', location.pathname + location.hash); // buang ?m= lama lalu muat ulang
    location.reload();
  });
  document.getElementById('symInput').placeholder = `Cari kode, mis. ${M.defaultCode}`;
})();
