# IDX Divergence Monitor

Dashboard monitoring saham IDX untuk mencari entry berdasarkan **divergence harga vs MACD & StochRSI**, **support / resistance**, **valuasi fundamental** (apakah harga wajar?), dan **rencana entry** (zona beli, stop loss, target). Tema terang/gelap. Data real dari Yahoo Finance (kode `.JK`, tertunda ±10 menit).

## Jalankan

```bash
npm install     # sekali saja (lightweight-charts sudah disalin ke public/vendor)
npm start       # lalu buka http://localhost:3000
```

Scan pertama ±5–30 detik (388 emiten, 10 request paralel), setelahnya data di-cache ke `data/` dan di-refresh otomatis di background (tiap 5 menit saat bursa buka). Pindah emiten = instan karena dilayani dari cache.

## Analisis fundamental & waktu masuk
Tab **Analisis** di panel kanan menggabungkan fundamental dan teknikal:
- **Nilai wajar** dari beberapa metode (hasil dirata-rata berbobot, outlier dibuang): P/B wajar dari ROE, P/E wajar sektor (disesuaikan growth & kualitas), P/B median sektor, Graham number, dan diskonto dividen. Median sektor dihitung dari emiten sejenis di universe. Konsensus analis hanya ditampilkan sebagai referensi.
- **Kualitas fundamental**: checklist (laba, ROE, margin, DER, current ratio, arus kas, pertumbuhan laba, dividen).
- **Rencana entry**: zona beli dari pivot divergence / support dan ATR, stop loss, target 1-2 dari resistance, R:R, semuanya dibulatkan ke fraksi harga BEI. Rekomendasi (ENTRY / AKUMULASI / TUNGGU / HINDARI) menggabungkan timing teknikal dengan valuasi, mis. timing bagus tapi valuasi mahal menjadi "ENTRY TAKTIKAL".
- **Analisis dengan Claude** (opsional): tombol di panel mengirim angka hasil perhitungan di atas ke Claude, yang menulis penjelasan naratif (apakah harga wajar, kapan & di harga berapa masuk, risiko, hal yang dipantau). Claude tidak membuat angka sendiri. Butuh API key: salin `.env.example` menjadi `.env`, isi `ANTHROPIC_API_KEY`, restart server. Hasil di-cache 30 menit per emiten. Model default `claude-opus-5-5` (ubah lewat `ANTHROPIC_MODEL`).

Keterbatasan: data fundamental Yahoo untuk IDX kadang tidak lengkap atau tertinggal; emiten yang melapor dalam USD dikoreksi (nilai buku diturunkan dari EPS/ROE). Nilai wajar adalah estimasi berasumsi (biaya ekuitas 12%, growth jangka panjang 5%, bisa diubah di `.env`), bukan angka pasti.

## Cara kerja sinyal
- **Divergence** dicari dari pivot swing harga (3 bar kiri / 2 bar kanan) dan nilai indikator di pivot yang sama.
  - Regular bullish: harga LL, indikator HL (hanya dari zona negatif MACD / StochRSI < 35)
  - Regular bearish: harga HH, indikator LH (MACD positif / StochRSI > 65)
  - Hidden (opsional di filter): kebalikannya, sinyal lanjutan tren.
  - Garis antar-pivot tidak boleh "tertembus" candle/indikator; divergence batal jika harga menembus pivot ke-2.
  - **Aktif** = pivot ke-2 maksimal 8 bar yang lalu dan belum invalid.
- **Trigger**: StochRSI K cross D dalam 3 bar terakhir (cross up dari area bawah 50 untuk bull, cross down dari atas 50 untuk bear).
- **Support/Resistance**: klaster pivot swing (toleransi mengikuti ATR), butuh ≥ 2 sentuhan.
- **Skor** = jumlah indikator yang diverge (+ bobot regular > hidden, + kesegaran, + trigger, + dekat S/R).

Parameter ada di `lib/analysis.js` (`CFG`). `MACD_SOURCE=line npm start` untuk memakai garis MACD (default histogram).

## Stock Monitor & indikator di panel Analisis/Sinyal
- **Stock Monitor** (tab kedua): harga + semua indikator dalam satu layar. Chart harga dengan overlay yang bisa dinyalakan (support/resistance, Graham Number & nilai intrinsik, PBV band rata-rata/±1σ, rencana entry, EMA 20/50), deretan chip ringkasan (rencana, valuasi, Graham MoS, yield, PBV z-score, rating teknikal, money flow, broker), lalu kartu Benjamin Graham, PBV Band, Dividen, Technical, Money Flow, dan Broker Summary.
- Di Market Monitor, panel **Analisis** kini juga memuat Benjamin Graham, PBV Band, dan Dividen; panel **Sinyal** memuat Technical, Money Flow, dan Broker Summary (bagian bisa dilipat, pilihan dibuat tersimpan).
- **Broker Summary memakai data yang Anda impor.** Yahoo Finance tidak menyediakan broker summary, dan situs bursa dilindungi tantangan anti-bot sehingga tidak bisa diambil otomatis. Tempel tabel dari aplikasi sekuritas (mis. Stockbit/RTI/IPOT) dengan satu broker per baris: `KODE  beli_lot  jual_lot` atau `KODE  beli_lot  beli_nilai  jual_lot  jual_nilai` (pemisah tab, titik koma, atau spasi ganda; baris judul dilewati). Dashboard menghitung net per broker, konsentrasi top-3, dan status akumulasi/distribusi terpusat. Data disimpan di browser Anda (localStorage) per emiten, tidak dikirim ke server.

## Tab tambahan
Di bawah header ada menu tab. **Market Monitor** adalah dashboard utama (screener divergence + chart); di sebelah kanan menu ada IHSG dan jumlah saham naik/turun. Tab lainnya:
- **Benjamin Graham**: daftar emiten dengan Graham Number (√(22,5 × EPS × BVPS)), margin of safety, nilai intrinsik dengan rumus pertumbuhan (EPS × (8,5 + 2g) × 4,4 / Y), PER, PBV, dan 8 kriteria defensif Graham. Filter MoS, jumlah kriteria, kategori harga, dan imbal hasil obligasi (Y). Kalkulator di samping bisa diisi manual atau dimuat dari emiten.
- **PBV Band**: PBV historis satu emiten dengan rata-rata dan band ±1σ/±2σ, plus mode "Harga & band" (harga dibandingkan BVPS × PBV band). Menampilkan z-score, persentil, dan harga pada tiap band. BVPS dari ekuitas / jumlah saham tiap laporan (Yahoo menyediakan ±4 tahun), berlaku 45 hari setelah tanggal laporan; emiten pelapor USD dikonversi dengan kurs USDIDR.
- **Averaging Down**: kalkulator rata-rata baru, harga impas termasuk biaya beli/jual (default 0,15% dan 0,25%), rencana beli bertahap (bisa diisi dari level support), dan solver "berapa lot agar rata-rata jadi X".
- **Dividend Yield**: ranking yield, DPS, payout, rata-rata yield 5 tahun, ex-date, dan penilaian keamanan dividen; detail per emiten berisi dividen per tahun, CAGR, dan pembayaran terakhir (riwayat 10 tahun dari Yahoo).
- **Money Flow**: proksi aliran dana dari harga & volume (CMF 20, OBV, MFI, rasio volume naik/turun) dengan status akumulasi/distribusi, termasuk yang "tersembunyi" (harga berlawanan dengan aliran dana). **Bukan data broker**: Yahoo Finance tidak menyediakan broker summary (net buy/sell per kode broker) ataupun foreign flow.
- **Technical**: rating gabungan (Strong Buy … Strong Sell) dari 9 osilator dan 12 moving average untuk semua emiten, plus rincian per emiten (indikator, gauge, dan pivot point Classic/Fibonacci/Camarilla). Mengikuti timeframe di header.
- **Glosarium**: 50+ istilah (valuasi, dividen, teknikal, aliran dana, pasar IDX, status di aplikasi ini).

Sumber data semuanya Yahoo Finance (tertunda, kadang tidak lengkap untuk emiten IDX). Tab berbasis fundamental (Graham, Dividend) memuat data fundamental seluruh emiten di background; di Vercel pertama kali dibuka bisa perlu ±15 detik.

## Mengatur ukuran panel
Pemisah tipis di antara chart dan screener bisa diseret ke atas/bawah untuk memperbesar atau memperkecil screener (chart menyesuaikan). Klik dua kali untuk reset, atau fokuskan pemisah lalu pakai panah atas/bawah. Ukuran tersimpan di browser (di layar kecil/mobile pemisah disembunyikan).

## Siap entry besok
Mode ini punya dua kelompok. Default-nya **Belum naik**: entry dini, yaitu divergence yang sedang terbentuk atau akan terbentuk, sebelum harga sempat naik.
- **Sedang terbentuk**: low kedua sudah lebih rendah dari low sebelumnya (minimal 0,3× ATR) sementara MACD dan/atau StochRSI membuat low yang lebih tinggi, dan harga belum bounce (maks 0,8× ATR dari low kedua). Mencakup low di 1-2 bar terakhir yang belum terkonfirmasi sebagai pivot, serta pivot yang baru terkonfirmasi 1-3 bar lalu. Rencana: zona cicil di dekat low kedua, stop loss di bawahnya (0,5× ATR), target ke swing high di antara dua low / resistance. Garis divergence-nya digambar putus-putus (titik-titik) di chart.
- **Mendekati**: divergence belum terjadi. Harga tinggal ≤ 1,2× ATR di atas low sebelumnya dan sedang turun, sementara indikator masih lebih tinggi dari levelnya saat low itu. Divergence baru terbentuk bila harga menguji/menembus low itu dan indikator bertahan di atas level tersebut (panel menyebut levelnya). Status ini sengaja ketat sehingga jumlahnya sedikit.
- Karena masuk sebelum ada konfirmasi, **risiko salahnya lebih tinggi**: pakai ukuran kecil dan disiplin di stop loss. Low kedua yang belum terkonfirmasi bisa batal bila harga menembus lebih rendah, dan saat bursa buka bar hari ini belum final.

Kelompok **Sudah konfirmasi** (tombol terpisah): emiten yang bullish divergence-nya masih valid (maks 15 bar sejak pivot ke-2, belum ditembus ke bawah) beserta konfirmasi bahwa harga sudah mulai naik:
- 5 konfirmasi: StochRSI K di atas D dan naik, histogram MACD naik 2 bar (atau MACD di atas sinyal), penutupan di atas EMA20, breakout di atas high 3 bar sebelumnya, volume > 1,2× rata-rata 20 bar.
- Status: **Siap** (≥3 konfirmasi dan R:R memadai), **Mulai terkonfirmasi** (2 konfirmasi, atau R:R kecil), **Dini** (belum terkonfirmasi), **Sudah naik jauh** (> 4,5× ATR atau > 15% dari pivot; jangan mengejar, tunggu pullback).
- Level untuk sesi berikutnya: pemicu breakout (high hari ini + 1 tick), zona pullback, stop loss di bawah pivot, Target 1/2 dari resistance, dan R:R; semuanya dibulatkan ke fraksi harga BEI. Kolom Valuasi memberi tahu bila emiten tergolong murah/wajar/mahal secara fundamental.
- Bagian yang sama muncul sebagai "Rencana entry besok" di tab Analisis, dan ikut dikirim ke Claude bila Anda meminta analisis AI.
- Saat bursa buka, bar hari ini belum final (termasuk volume); paling akurat dicek setelah penutupan. Ini penyaring kandidat, bukan jaminan harga naik.

## Chart: indikator opsional, alat gambar, tipe chart
- **Tipe chart**: Candle / Line / Area (tombol di kanan atas chart). Garis divergence, marker, dan level S/R tetap tampil di semua tipe. Mode Line memakai garis biru dengan titik di harga terakhir, garis harga putus-putus, dan grid titik-titik.
- **Support / resistance** digambar sebagai segmen tebal yang mulai dari titik pivot pertama level itu sampai bar terakhir: resistance merah, support biru (tema gelap dan terang), dengan label S1-S3 / R1-R3 di sumbu harga.
- **Indikator** (tombol "Indikator"): overlay di harga — 3 moving average (EMA/SMA, periode bebas), Bollinger Bands, Supertrend, Parabolic SAR, Ichimoku (garis, tanpa awan berwarna), VWAP (hanya 15m/1H); panel terpisah — Volume, MACD, Stochastic RSI, RSI. Parameter bisa diubah di panel. Garis divergence MACD/StochRSI hanya digambar bila panel indikatornya aktif. Pengaturan tersimpan di browser.
- **Alat gambar** (toolbar kiri chart): garis tren, garis horizontal, ray, kotak, Fibonacci retracement. Klik alat lalu klik di chart (2 klik, horizontal 1 klik). Klik garis untuk memilih, seret badan garis atau titik ujungnya untuk memindah, `Del` untuk menghapus, `Esc` untuk membatalkan. Warna bisa dipilih. Gambar tersimpan per emiten di browser (localStorage) dan menempel pada tanggal/harga, jadi tetap pada tempatnya saat pindah timeframe.
- Label sinyal ditulis lengkap: `MACD`, `StochRSI`, atau `MACD + StochRSI` (kedua indikator sama-sama diverge, sinyal lebih kuat). Ikon ⚡ = StochRSI baru cross searah.

## Deploy ke Vercel
Repo ini siap di-import ke Vercel (`vercel.json` + `api/[...path].js`, tanpa build command). Di Vercel, aplikasi berjalan sebagai fungsi serverless sehingga ada perbedaan dari mode lokal:
- Tidak ada proses background. Scan data dikerjakan bertahap di dalam request `/api/screener` (maks ±8 dtk per request, UI otomatis memanggil ulang sampai selesai), jadi **muat pertama setelah instance dingin terasa lebih lambat** (±10-20 dtk). Cache hanya hidup di instance yang sama (memori + folder sementara `/tmp`) dan hilang saat instance di-recycle.
- Isi `ANTHROPIC_API_KEY` di Project Settings → Environment Variables bila ingin tombol "Analisis dengan Claude" (file `.env` tidak ikut ter-deploy).
- Fungsi diset `maxDuration: 60` (cukup untuk scan dan panggilan Claude); batas plan bisa berbeda.
- Bila ingin cache permanen dan refresh otomatis di background, jalankan sebagai server biasa (`npm start`) di hosting yang mendukung proses long-running (Render, Railway, Fly.io, VPS).

## Kustomisasi
- Tambah emiten: buat `data/custom-tickers.json` berisi `["ABCD","EFGH"]`.
- Kategori harga: `CATS` di `public/app.js`.
- Shortcut: `↑ / ↓` pindah emiten di daftar, `/` fokus ke pencarian.

> Alat bantu analisis, bukan rekomendasi investasi.
