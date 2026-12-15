/* Layar penuh dan tutup/buka panel grafik. Memakai global dari app.js (state, renderChart, layoutPanes). */
(function () {
  const left = $('.left'), card = $('.chartcard'), fsBtn = $('#fsBtn'), closeBtn = $('#closeChartBtn'), openBtn = $('#openChartBtn');
  const isFull = () => card.classList.contains('full');

  // grafik digambar ulang setelah ukurannya berubah supaya rentang waktunya pas
  const redraw = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (state.stock) renderChart(state.stock, false); layoutPanes(); }));

  function setFull(on) {
    if (on === isFull()) return;
    card.classList.toggle('full', on);
    fsBtn.classList.toggle('on', on);
    fsBtn.title = on ? 'Keluar layar penuh (Esc)' : 'Layar penuh';
    closeBtn.title = on ? 'Keluar layar penuh' : 'Tutup grafik';
    // bila browser menolak atau tidak mendukung Fullscreen API, kelas .full tetap memenuhi jendela
    if (on) card.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    redraw();
  }

  function setClosed(closed) {
    left.classList.toggle('no-chart', closed);
    openBtn.hidden = !closed;
    try { localStorage.setItem('idxchart', closed ? 'closed' : 'open'); } catch {}
    if (!closed) redraw();
  }

  fsBtn.addEventListener('click', () => setFull(!isFull()));
  closeBtn.addEventListener('click', () => (isFull() ? setFull(false) : setClosed(true)));
  openBtn.addEventListener('click', () => setClosed(false));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isFull()) setFull(false); });

  try { if (localStorage.getItem('idxchart') === 'closed') setClosed(true); } catch {}
})();
