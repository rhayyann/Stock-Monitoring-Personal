/* Strip pasar di bawah header: indeks + jumlah saham naik/turun.
   Memakai global dari app.js (cls, fPct, nf2, selectStock). */
(function () {
  const strip = $('#mktStrip');
  async function marketStrip() {
    try {
      const r = await fetch('/api/market');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const m = await r.json();
      const b = m.breadth;
      const mv = (x) => `<span class="mv" data-code="${x.code}"><b>${x.code}</b> <span class="${cls(x.chgPct)}">${fPct(x.chgPct, 1)}</span></span>`;
      const parts = m.indices.map((i) => `<span>${i.name} <b>${nf2.format(i.price)}</b> <span class="${cls(i.chg)}">${fPct(i.chgPct)}</span></span>`);
      // tanpa data saham (mis. Yahoo gagal) jumlah naik/turun disembunyikan, bukan ditampilkan sebagai 0
      if (b.adv + b.dec + b.unc) parts.push(`<span><span class="up">▲ ${b.adv}</span> <span class="dn">▼ ${b.dec}</span> <span>■ ${b.unc}</span></span>`);
      strip.innerHTML = parts.join('<i class="sepd"></i>')
        + (m.gainers.length ? `<span class="mvgrp"><i class="sepd"></i><span>Naik: ${m.gainers.slice(0, 3).map(mv).join(' ')}</span><i class="sepd"></i><span>Turun: ${m.losers.slice(0, 3).map(mv).join(' ')}</span></span>` : '');
    } catch { /* strip bersifat tambahan */ }
    setTimeout(marketStrip, 60000);
  }
  strip.addEventListener('click', (e) => { const el = e.target.closest('.mv'); if (el) selectStock(el.dataset.code, true); });
  marketStrip();
})();
