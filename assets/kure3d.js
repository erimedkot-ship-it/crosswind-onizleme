/* Crosswind v19 · 3D yakıt küresi (yalnız <canvas>, dış kütüphane yok)
   - Ortografik 3D izdüşüm. Kıtalar baştan sona vektör çokgen (kure3d.json · yuzey): koyu kara, aydınlık okyanus.
     Nokta dokusu yok; küre veri gelmeden önce bile (okyanus gövdesi) anında çizilir.
   - Meydanlar kure3d.json · md'den gelir (sayfada gömülü SVG yok). Tıklanan meydan için gizli bir [data-icao]
     öğesine click gönderilir; forma aktarım site.js'teki tek akıştan geçer.
   - Bölge seçimi #kure[data-secili] üzerinden izlenir: küre o bölgeye döner, bölgedeki meydanlar ekrana sığacak
     kadar yakınlaşır. Türkiye seçiliyken rotalar söner, tüm Türkiye meydanları eşit görünür, Türkiye sınırı
     rota mavisiyle parlar (TR sayfada KKTC de; EN sayfada yalnız Türkiye).
   - Boştayken çok yavaş döner; ekrandan çıkınca ve "hareketi azalt" açıkken durur. Fare ya da parmakla döndürülebilir. */
(function () {
  'use strict';
  var kure = document.getElementById('kure');
  if (!kure || !kure.hasAttribute('data-3d')) return;
  var cizimTesti = document.createElement('canvas');
  if (!cizimTesti.getContext || !cizimTesti.getContext('2d')) return;

  var D = Math.PI / 180;
  var azHareket = window.matchMedia('(prefers-reduced-motion: reduce)');
  // v19: sitenin "hareketi durdur" düğmesi (html.hareket-dur) de boşta dönmeyi ve akan ışığı durdurur
  function durgun() { return azHareket.matches || document.documentElement.classList.contains('hareket-dur'); }
  var kok = document.documentElement, TR = kok.lang === 'tr';
  var veriYolu = (TR ? '../' : '') + 'assets/kure3d.json?v=20';
  var MERKEZ = [35, 39]; // rotaların çıktığı nokta (Türkiye); işaret çizilmez
  // Renkler (v19 · K3, Eren kararı 11 Aralık): yalnız kurumsal palet. Okyanus orta mavi → lacivert → logo mavisi,
  // kıtalar koyu nötr, rota / sınır / hale vurgusu sis (#D5DCE4). kar: metin tarafı karartmasının gücü (açık okyanus
  // üzerinde metin okunsun diye 1'den büyük; geçiş genişliği aynı).
  var P = { okyanus: ['#4E5D77', '#2F3D55', '#18233A'], kara: '#0B1526', kiyi: '162,177,198', kiyiA: 0.45, izgara: 0.07, aksan: '213,220,228', hale: 0.16, nokta: '255,255,255', kar: 1.5 };
  var AKSAN = P.aksan;
  var YAZI = '255,255,255', HALE = '9,18,33', KAR = P.kar;

  var canvas = document.createElement('canvas');
  canvas.className = 'kure3d';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', kure.getAttribute('data-etiket') || '');
  kure.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var sahne = kure.closest('section') || kure.parentNode;
  sahne.classList.add('kure3d-sahne');
  kure.classList.add('kure--3d');
  var buyuk = sahne.classList.contains('sayfa-hero--kure'); // yakıt sayfası açılışı: heybetli gezegen

  // ---------- Durum ----------
  // Görünüm: [boylam, enlem, yakınlaşma, odak (0 = gezegen konumu, 1 = bölge odağı)]
  var g = { lon: 35, lat: 26, z: 1, k: 0 };
  var Z0 = 1;
  var hedef = null, surukle = null, hiz = [0, 0], sonEtkilesim = 0;
  var gorunur = false, calisiyor = false, sonZaman = 0;
  var W = 0, H = 0, dpr = 1, R0 = 0;
  var gez = { x: 0, y: 0 }, odak = { x: 0, y: 0, w: 0, h: 0 }, yatay = true, ustBosluk = 0;
  var secili = '';
  var yuzey = [], sinirlar = [], trSinir = [], meydanlar = [], bolgeAdlari = [], ustteki = null, yaylar = [];
  var karartX = 0, karartY = 0;
  var gizliKutu = null;

  // ---------- Veri ----------
  // Paket: her parça [nokta sayısı, (dx, dy)...] zigzag varint (0,01° birim), base64 → birim vektör dizileri
  function paketAc(b64, yonler) {
    if (!b64) return [];
    var ham = atob(b64), i = 0, sonuc = [];
    function oku() { var v = 0, k = 0, c; do { c = ham.charCodeAt(i++); v |= (c & 127) << k; k += 7; } while (c & 128); return v >>> 0; }
    function zz(v) { return v & 1 ? -(v + 1) / 2 : v / 2; }
    while (i < ham.length) {
      var n = oku(), p = new Float32Array(n * 3), x = 0, y = 0;
      for (var j = 0; j < n; j++) { x += zz(oku()); y += zz(oku()); var v = vektor(x / 100, y / 100); p[j * 3] = v[0]; p[j * 3 + 1] = v[1]; p[j * 3 + 2] = v[2]; }
      // Halka yönü kaynaktaki kuraldan: dış halka saat yönünde (iç taraf sağda: -1), delik ters yönde (+1)
      if (yonler) p.yon = yonler[sonuc.length] === '+' ? 1 : -1;
      sonuc.push(p);
    }
    return sonuc;
  }
  function vektor(lon, lat) { var c = Math.cos(lat * D); return [c * Math.cos(lon * D), c * Math.sin(lon * D), Math.sin(lat * D)]; }

  function meydanlariKur(liste) {
    // Tıklama köprüsü: gizli [data-icao] öğeleri (site.js aynı öğe üzerinden forma yazar)
    gizliKutu = document.createElement('div');
    gizliKutu.className = 'kure-meydanlar'; gizliKutu.hidden = true;
    liste.forEach(function (m) {
      if (m[7] && !TR) return; // yalnız TR sayfada (KKTC, K69)
      var el = document.createElement('span');
      el.className = 'icao'; el.dataset.icao = m[0]; el.dataset.iata = m[1]; el.dataset.bolge = m[2];
      gizliKutu.appendChild(el);
      meydanlar.push({ el: el, icao: m[0], iata: m[1], bolge: m[2], etiket: (m[8] || m[0]).split('\n')[0], sehir: (m[8] || '').split('\n')[1] || '', v: vektor(m[4], m[3]), lon: m[4], lat: m[3], s: [0, 0, 0], yer: -1 });
    });
    kure.appendChild(gizliKutu);
    // Bölge adları sayfadaki bölge düğmelerinden (dile göre), bölgenin meydan ağırlık merkezine yazılır
    var adlar = {};
    [].forEach.call(document.querySelectorAll('.bolge-sec button[data-bolge]'), function (b) { adlar[b.dataset.bolge] = b.textContent.trim(); });
    Object.keys(adlar).forEach(function (b) {
      var x = 0, y = 0, z = 0, n = 0;
      meydanlar.forEach(function (md) { if (md.bolge === b) { x += md.v[0]; y += md.v[1]; z += md.v[2]; n++; } });
      if (!n) return;
      var l = Math.sqrt(x * x + y * y + z * z);
      bolgeAdlari.push({ bolge: b, ad: adlar[b], v: [x / l, y / l, z / l], s: [0, 0, 0] });
    });
  }

  // Merkezden meydanlara büyük daire yayları (yükseltilmiş, 3D derinlik için); Türkiye içi rota yok
  function yaylariKur() {
    var a = vektor(MERKEZ[0], MERKEZ[1]);
    meydanlar.forEach(function (md, k) {
      if (md.bolge === 'tr') return;
      var b = md.v, d = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      if (d < 0.02) return;
      var adim = Math.max(10, Math.round(d * 40)), nokta = [], sd = Math.sin(d);
      for (var i = 0; i <= adim; i++) {
        var t = i / adim, f1 = Math.sin((1 - t) * d) / sd, f2 = Math.sin(t * d) / sd;
        var h = 1 + Math.sin(Math.PI * t) * d * 0.12;
        nokta.push((a[0] * f1 + b[0] * f2) * h, (a[1] * f1 + b[1] * f2) * h, (a[2] * f1 + b[2] * f2) * h);
      }
      yaylar.push({ bolge: md.bolge, p: new Float32Array(nokta), faz: (k * 0.618034) % 1, sure: 3.4 + Math.min(2.6, d * 2.2) });
    });
  }

  // ---------- İzdüşüm ----------
  var ca, sa, cb, sb, cx = 0, cy = 0;
  function matris(lon, lat) { ca = Math.cos(lon * D); sa = Math.sin(lon * D); cb = Math.cos(lat * D); sb = Math.sin(lat * D); }
  // Ekran uzayı: x sağa, y yukarı, z izleyiciye doğru (z > 0 ön yüz)
  function dondur(px, py, pz, o) {
    var e = px * ca + py * sa;
    o[0] = py * ca - px * sa;
    o[1] = cb * pz - sb * e;
    o[2] = sb * pz + cb * e;
    return o;
  }

  // ---------- Boyut ve yerleşim ----------
  var dugmeKutu = null;
  function boyutla() {
    // Tuval bölümün tamamını kaplar: küre büyüdüğünde yalnız bölüm kenarında biter
    var k = kure.getBoundingClientRect(), s = sahne.getBoundingClientRect();
    if (!k.width || !s.width) return;
    canvas.style.left = (s.left - k.left) + 'px'; canvas.style.top = (s.top - k.top) + 'px';
    canvas.style.width = s.width + 'px'; canvas.style.height = s.height + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = s.width; H = s.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    var kx = k.left - s.left, ky = k.top - s.top;
    R0 = Math.min(k.width, k.height) * 0.47;
    // Metin sütunu: karartma sınırı ve gezegenin çakışmaması gereken alan
    var metin = [].filter.call(kure.parentNode.children, function (c) { return c !== kure && c.offsetHeight && !c.classList.contains('bolge-sec'); })[0];
    var m = metin ? metin.getBoundingClientRect() : null;
    karartX = m ? m.right - s.left : 0; karartY = m ? m.bottom - s.top : 0;
    yatay = W >= 761 && !!m && karartX < kx + k.width / 2;
    var bar = document.getElementById('bar');
    ustBosluk = bar && sahne.getBoundingClientRect().top < 4 ? bar.offsetHeight : 0;
    // Gezegen (uzak görünüm): yakıt sayfasında yaklaşık iki kat; metne değmeyecek kadar sağa / aşağı kayar
    Z0 = buyuk ? (yatay ? 1.92 : 1.42) : 1;
    var Rp = R0 * Z0;
    gez.x = kx + k.width / 2; gez.y = ky + k.height / 2;
    if (buyuk && yatay) gez.x = Math.max(gez.x, karartX + 40 + Rp * 0.9);
    if (buyuk && !yatay) gez.y = Math.max(gez.y, karartY + 28 + Rp);
    // Bölge odağı: metnin sağındaki (masaüstü) ya da altındaki (mobil) boş alanın ortası
    // Bölge düğmeleri: etiketler üstüne binmesin; masaüstünde odak alanı düğmelerin üstünde kalır
    var bs = sahne.querySelector('.bolge-sec'), br = bs && bs.offsetHeight ? bs.getBoundingClientRect() : null;
    dugmeKutu = br ? [br.left - s.left - 6, br.top - s.top - 6, br.right - s.left + 6, br.bottom - s.top + 6] : null;
    var alt = yatay && dugmeKutu && dugmeKutu[1] > H * 0.45 ? dugmeKutu[1] - 8 : H;
    if (yatay) { odak.x = (karartX + W) / 2; odak.w = W - karartX; odak.y = ustBosluk + (alt - ustBosluk) / 2; odak.h = alt - ustBosluk; }
    else { odak.x = kx + k.width / 2; odak.w = W; odak.y = Math.max(ky + k.height / 2, karartY + (H - karartY) / 2); odak.h = H - karartY; }
    if (!hedef && !secili) g.z = Z0;
    if (!hedef && secili) { var o = bolgeOdagi(secili); if (o) { g.lon = o[0]; g.lat = o[1]; g.z = o[2]; } }
    zeminAnahtar = '';
    ciz();
  }

  // Bölge odağı: [boylam, enlem, yakınlaşma] — bölgedeki tüm meydanlar odak alanına sığacak biçimde
  function bolgeOdagi(b) {
    var liste = meydanlar.filter(function (md) { return md.bolge === b; });
    if (!liste.length) return null;
    // Türkiye: kadraj ülkenin tamamını kapsar (kürede yalnız ana meydanlar olduğu için doğu kesilmesin)
    if (b === 'tr') liste = liste.concat([[26, 36], [44.8, 36], [26, 42.1], [44.8, 42.1]].map(function (k) { return { lon: k[0], lat: k[1], v: vektor(k[0], k[1]) }; }));
    var lo = [Infinity, -Infinity], la = [Infinity, -Infinity];
    liste.forEach(function (md) { lo[0] = Math.min(lo[0], md.lon); lo[1] = Math.max(lo[1], md.lon); la[0] = Math.min(la[0], md.lat); la[1] = Math.max(la[1], md.lat); });
    var c = [(lo[0] + lo[1]) / 2, (la[0] + la[1]) / 2], o = [0, 0, 0], hw = 0.02, hh = 0.02;
    matris(c[0], c[1]);
    liste.forEach(function (md) { dondur(md.v[0], md.v[1], md.v[2], o); hw = Math.max(hw, Math.abs(o[0])); hh = Math.max(hh, Math.abs(o[1])); });
    // Etiketler (ICAO + şehir) için pay: kenarlarda yaklaşık 70 / 40 piksel
    var z = Math.min((odak.w * 0.5 - 70) / hw, (odak.h * 0.5 - 44) / hh) / R0;
    return [c[0], c[1], Math.max(Z0 * 1.15, Math.min(16, z))];
  }

  // ---------- Çizim ----------
  var gecici = [0, 0, 0];
  function gecis(z, a, b) { var t = Math.max(0, Math.min(1, (z - a) / (b - a))); return t * t * (3 - 2 * t); }
  var zeminC = document.createElement('canvas'), zctx = zeminC.getContext('2d'), zeminAnahtar = '';
  // Animasyonlu saydamlıklar: karartma, rotalar, Türkiye sınırı, etiketler
  var A = { kar: 0, rota: 1, tr: 0, et: 0 }, aSon = 0;

  // Kara halkası ufukta (z = 0) kırpılır; görünür parçalar ufuk yayı boyunca, halkanın yönüne göre yeniden birleştirilir
  var hx = new Float32Array(4096), hy = new Float32Array(4096), hz = new Float32Array(4096);
  function halkaCiz(c, kiyi, p, R) {
    var n = p.length / 3, bas = -1, i;
    if (n > hx.length) { hx = new Float32Array(n * 2); hy = new Float32Array(n * 2); hz = new Float32Array(n * 2); }
    var on = false;
    for (i = 0; i < n; i++) { dondur(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], gecici); hx[i] = gecici[0]; hy[i] = gecici[1]; hz[i] = gecici[2]; if (bas < 0 && hz[i] < 0) bas = i; if (hz[i] >= 0) on = true; }
    if (!on) return; // tamamı arka yüzde
    function X(x) { return cx + x * R; } function Y(y) { return cy - y * R; }
    if (bas < 0) { // tamamı önde
      c.moveTo(X(hx[0]), Y(hy[0])); kiyi.moveTo(X(hx[0]), Y(hy[0]));
      for (i = 1; i < n; i++) { c.lineTo(X(hx[i]), Y(hy[i])); kiyi.lineTo(X(hx[i]), Y(hy[i])); }
      c.closePath(); kiyi.closePath(); return;
    }
    var parcalar = [], cur = null;
    for (var k = 0; k < n; k++) {
      var a = (bas + k) % n, b = (a + 1) % n, za = hz[a], zb = hz[b];
      if (za < 0 && zb >= 0) {
        var t = za / (za - zb), ix = hx[a] + (hx[b] - hx[a]) * t, iy = hy[a] + (hy[b] - hy[a]) * t, l = Math.sqrt(ix * ix + iy * iy) || 1;
        cur = { g: Math.atan2(iy / l, ix / l), p: [ix / l, iy / l, hx[b], hy[b]] };
      } else if (za >= 0 && zb >= 0) { if (cur) cur.p.push(hx[b], hy[b]); }
      else if (za >= 0 && zb < 0 && cur) {
        var t2 = za / (za - zb), jx = hx[a] + (hx[b] - hx[a]) * t2, jy = hy[a] + (hy[b] - hy[a]) * t2, l2 = Math.sqrt(jx * jx + jy * jy) || 1;
        cur.p.push(jx / l2, jy / l2); cur.c = Math.atan2(jy / l2, jx / l2); parcalar.push(cur); cur = null;
      }
    }
    if (!parcalar.length) return;
    var yon = p.yon || -1, IKI = 2 * Math.PI;
    parcalar.forEach(function (pr) { // kıyı çizgisi yalnız gerçek kıyıdan
      kiyi.moveTo(X(pr.p[0]), Y(pr.p[1]));
      for (var q = 2; q < pr.p.length; q += 2) kiyi.lineTo(X(pr.p[q]), Y(pr.p[q + 1]));
    });
    var kalan = parcalar.slice();
    while (kalan.length) {
      var ilk = kalan.shift(), pr = ilk;
      c.moveTo(X(pr.p[0]), Y(pr.p[1]));
      for (var guv = 0; guv < 1000; guv++) {
        for (var q = 2; q < pr.p.length; q += 2) c.lineTo(X(pr.p[q]), Y(pr.p[q + 1]));
        // Çıkış noktasından halkanın iç tarafı yönünde ufuk boyunca ilerleyip ilk giriş noktasını bul
        var en = null, ed = Infinity, adaylar = kalan.concat([ilk]);
        adaylar.forEach(function (cc) {
          var d = ((cc.g - pr.c) * yon) % IKI; if (d < 0) d += IKI;
          if (d < ed) { ed = d; en = cc; }
        });
        c.arc(cx, cy, R, -pr.c, -(pr.c + ed * yon), yon > 0);
        if (en === ilk) { c.closePath(); break; }
        kalan.splice(kalan.indexOf(en), 1); pr = en;
      }
    }
  }
  function acikCizgi(c, p, R) {
    var acik = false;
    for (var i = 0; i < p.length; i += 3) {
      dondur(p[i], p[i + 1], p[i + 2], gecici);
      if (gecici[2] <= 0) { acik = false; continue; }
      var X = cx + gecici[0] * R, Y = cy - gecici[1] * R;
      if (acik) c.lineTo(X, Y); else { c.moveTo(X, Y); acik = true; }
    }
  }
  function zeminCiz(c, R, oran) {
    c.setTransform(oran, 0, 0, oran, 0, 0);
    c.clearRect(0, 0, W, H);
    // Atmosfer halesi (kürenin dışı)
    var hale = c.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 1.1);
    hale.addColorStop(0, 'rgba(' + AKSAN + ',' + P.hale + ')');
    hale.addColorStop(0.4, 'rgba(' + AKSAN + ',' + (P.hale / 3) + ')');
    hale.addColorStop(1, 'rgba(' + AKSAN + ',0)');
    c.fillStyle = hale;
    c.beginPath(); c.arc(cx, cy, R * 1.1, 0, 2 * Math.PI); c.fill();

    // Okyanus: aydınlık lacivert gövde (sol üstten ışık)
    var govde = c.createRadialGradient(cx - R * 0.3, cy - R * 0.34, R * 0.04, cx, cy, R);
    govde.addColorStop(0, P.okyanus[0]);
    govde.addColorStop(0.5, P.okyanus[1]);
    govde.addColorStop(1, P.okyanus[2]);
    c.fillStyle = govde;
    c.beginPath(); c.arc(cx, cy, R, 0, 2 * Math.PI); c.fill();

    // Enlem/boylam ızgarası (yalnız okyanusta görünür; kara üstüne çizilir)
    c.lineWidth = 0.6;
    c.strokeStyle = 'rgba(213,220,228,' + P.izgara + ')';
    c.beginPath();
    for (var lo = -180; lo < 180; lo += 30) cizgi(c, function (t) { return vektor(lo, -80 + 160 * t); }, R);
    for (var la = -60; la <= 60; la += 30) cizgi(c, function (t) { return vektor(-180 + 360 * t, la); }, R);
    c.stroke();

    // Kıtalar: koyu, net çokgenler ve ince kıyı çizgisi
    if (yuzey.length) {
      c.beginPath();
      var kiyi = new Path2D();
      yuzey.forEach(function (p) { halkaCiz(c, kiyi, p, R); });
      c.fillStyle = P.kara;
      c.fill('nonzero');
      c.lineWidth = R > 900 ? 1 : 0.8; c.lineJoin = 'round';
      c.strokeStyle = 'rgba(' + P.kiyi + ',' + P.kiyiA + ')';
      c.stroke(kiyi);
      // Ülke sınırları: yakınlaştıkça belirir
      var sA = gecis(g.z, Z0 * 1.25, Z0 * 2) * 0.32;
      if (sA > 0.01) {
        c.lineWidth = R > 1400 ? 0.9 : 0.7;
        c.strokeStyle = 'rgba(' + P.kiyi + ',' + sA.toFixed(3) + ')';
        c.beginPath();
        sinirlar.forEach(function (p) { acikCizgi(c, p, R); });
        c.stroke();
      }
    }

    // Küre gölgesi: sol üstte hafif ışık, kenara doğru koyulaşma (kara ve okyanus birlikte, 3D hacim)
    var isik = c.createRadialGradient(cx - R * 0.32, cy - R * 0.36, 0, cx, cy, R);
    isik.addColorStop(0, 'rgba(255,255,255,0.07)');
    isik.addColorStop(0.45, 'rgba(255,255,255,0)');
    isik.addColorStop(0.82, 'rgba(6,12,24,0.18)');
    isik.addColorStop(1, 'rgba(6,12,24,0.42)');
    c.fillStyle = isik;
    c.beginPath(); c.arc(cx, cy, R, 0, 2 * Math.PI); c.fill();
    // Kenar ışığı ve ince çizgi
    var kenar = c.createRadialGradient(cx, cy, R * 0.9, cx, cy, R);
    kenar.addColorStop(0, 'rgba(' + AKSAN + ',0)');
    kenar.addColorStop(1, 'rgba(' + AKSAN + ',' + (P.hale * 0.8).toFixed(3) + ')');
    c.fillStyle = kenar;
    c.beginPath(); c.arc(cx, cy, R, 0, 2 * Math.PI); c.fill();
    c.strokeStyle = 'rgba(162,177,198,0.32)'; c.lineWidth = 1;
    c.beginPath(); c.arc(cx, cy, R - 0.5, 0, 2 * Math.PI); c.stroke();
  }
  function cizgi(c, f, R) {
    var acik = false;
    for (var i = 0; i <= 48; i++) {
      var v = f(i / 48); dondur(v[0], v[1], v[2], gecici);
      if (gecici[2] <= 0) { acik = false; continue; }
      var X = cx + gecici[0] * R, Y = cy - gecici[1] * R;
      if (acik) c.lineTo(X, Y); else { c.moveTo(X, Y); acik = true; }
    }
  }

  function ciz(zaman) {
    if (!W) return;
    var simdi = zaman || performance.now();
    var dt = aSon ? Math.min(0.1, (simdi - aSon) / 1000) : 0.016; aSon = simdi;
    // Saydamlık hedefleri: karartma ve etiketler bölge seçilir seçilmez; rotalar Türkiye'de tamamen söner
    function yaklas(ad, h, hizK) { A[ad] = azHareket.matches ? h : A[ad] + (h - A[ad]) * Math.min(1, dt * hizK); if (Math.abs(A[ad] - h) < 0.002) A[ad] = h; }
    yaklas('kar', secili ? 1 : 0, 7);
    yaklas('rota', secili === 'tr' ? 0 : 1, 6);
    yaklas('tr', secili === 'tr' ? 1 : 0, 4);
    yaklas('et', secili && !hedef ? 1 : 0, secili && !hedef ? 6 : 14);

    cx = gez.x + (odak.x - gez.x) * g.k; cy = gez.y + (odak.y - gez.y) * g.k;
    matris(g.lon, g.lat);
    var R = R0 * g.z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Zemin (hale, okyanus, ızgara, kıtalar, sınırlar, gölge) görünüm değişmedikçe önbellekten kopyalanır.
    // Bölge geçişi ve sürüklemede daha düşük çözünürlükte çizilir; durunca keskinleşir.
    var oran = (hedef || surukle) ? Math.min(dpr, 1) : dpr;
    var anahtar = [g.lon.toFixed(4), g.lat.toFixed(4), g.z.toFixed(4), cx.toFixed(1), cy.toFixed(1), canvas.width, canvas.height, oran, yuzey.length].join();
    if (anahtar !== zeminAnahtar) {
      var zw = Math.round(W * oran), zh = Math.round(H * oran);
      if (zeminC.width !== zw || zeminC.height !== zh) { zeminC.width = zw; zeminC.height = zh; }
      zeminCiz(zctx, R, oran);
      zeminAnahtar = anahtar;
    }
    ctx.drawImage(zeminC, 0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Karartma: bölge seçilince metinden itibaren tüm sol taraf (mobilde metnin olduğu üst kısım) hafifçe kararır
    var kA = A.kar * A.kar * (3 - 2 * A.kar);
    if (kA > 0.01 && (karartX || karartY)) {
      var dikey = !yatay, sinir = dikey ? karartY : karartX;
      var son = dikey ? Math.min(H, karartY + H * 0.32) : Math.min(W, karartX + W * 0.34);
      var kg = dikey ? ctx.createLinearGradient(0, 0, 0, son) : ctx.createLinearGradient(0, 0, son, 0);
      var orta = Math.max(0.05, Math.min(0.9, sinir / son)), ara = orta + (1 - orta) * 0.45;
      kg.addColorStop(0, 'rgba(11,21,38,' + Math.min(0.94, (0.62 * kA) * KAR).toFixed(3) + ')');
      kg.addColorStop(orta * 0.6, 'rgba(11,21,38,' + Math.min(0.94, (0.55 * kA) * KAR).toFixed(3) + ')');
      kg.addColorStop(orta, 'rgba(11,21,38,' + Math.min(0.94, (0.42 * kA) * KAR).toFixed(3) + ')');
      kg.addColorStop(ara, 'rgba(11,21,38,' + Math.min(0.94, (0.16 * kA) * KAR).toFixed(3) + ')');
      kg.addColorStop(1, 'rgba(11,21,38,0)');
      ctx.fillStyle = kg;
      ctx.fillRect(0, 0, dikey ? W : son, dikey ? son : H);
    }
    var yakin = !!secili;
    if (yakin !== sahne.classList.contains('kure--yakin')) sahne.classList.toggle('kure--yakin', yakin);

    // Türkiye sınırı: vurgu renginde silik parıltı (11 Aralık: daha ince ve soluk) (TR sayfada KKTC dahil)
    if (A.tr > 0.01 && trSinir.length) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(' + AKSAN + ',' + (0.4 * A.tr).toFixed(3) + ')';
      ctx.shadowBlur = 6;
      ctx.strokeStyle = 'rgba(' + AKSAN + ',' + (0.55 * A.tr).toFixed(3) + ')';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      trSinir.forEach(function (p) { acikCizgi(ctx, p, R); });
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // Rota yayları: seçili bölgede belirgin, diğerleri silik; üzerinde akan ışık. Türkiye seçiliyken hiç yok.
    var t0 = (zaman || 0) / 1000;
    if (A.rota > 0.01) yaylar.forEach(function (y) {
      var vurgu = !secili || y.bolge === secili, uzakYay = y.bolge === 'uzak';
      ctx.lineWidth = vurgu && secili ? 1.2 : 0.8;
      var al = vurgu ? (secili ? 0.55 : (uzakYay ? 0.14 : 0.24)) : 0.06;
      ctx.strokeStyle = 'rgba(' + AKSAN + ',' + (al * A.rota).toFixed(3) + ')';
      ctx.beginPath();
      var acik = false, p = y.p, n = p.length / 3;
      for (var i = 0; i < n; i++) {
        dondur(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], gecici);
        var gizli = gecici[2] < 0 && (gecici[0] * gecici[0] + gecici[1] * gecici[1]) < 1;
        var X = cx + gecici[0] * R, Y = cy - gecici[1] * R;
        if (gizli) { acik = false; continue; }
        if (acik) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); acik = true; }
      }
      ctx.stroke();
      if (vurgu && !durgun()) kuyruk(y, t0, n, R);
    });

    // Meydanlar: ön yüzde parlak, kenara yaklaştıkça söner, arka yüzde gizli.
    // Türkiye seçiliyken tüm Türkiye meydanları aynı boy ve tonda (eşit önem).
    var etiketler = [];
    meydanlar.forEach(function (md) {
      dondur(md.v[0], md.v[1], md.v[2], md.s);
      var z = md.s[2];
      md.X = cx + md.s[0] * R; md.Y = cy - md.s[1] * R;
      md.gorunur = z > 0.06 && md.X > -10 && md.X < W + 10 && md.Y > -10 && md.Y < H + 10;
      if (!md.gorunur) return;
      var a = Math.min(1, (z - 0.06) * 4), sec = secili && md.bolge === secili, soluk = secili && !sec;
      a *= soluk ? 0.32 : 1;
      var yaricap = sec ? 10 : 7;
      var parilti = ctx.createRadialGradient(md.X, md.Y, 0, md.X, md.Y, yaricap);
      parilti.addColorStop(0, 'rgba(' + AKSAN + ',' + (0.55 * a).toFixed(3) + ')');
      parilti.addColorStop(1, 'rgba(' + AKSAN + ',0)');
      ctx.fillStyle = parilti;
      ctx.beginPath(); ctx.arc(md.X, md.Y, yaricap, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = md === ustteki ? 'rgba(255,255,255,' + a + ')' : 'rgba(' + P.nokta + ',' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(md.X, md.Y, md === ustteki ? 3.6 : (sec ? 2.8 : 2.1), 0, 2 * Math.PI); ctx.fill();
      if ((sec && A.et > 0.01) || md === ustteki) etiketler.push(md);
    });
    etiketCiz(etiketler);

    // Bölge seçili değilken bölge adları
    if (!secili) {
      ctx.font = '500 ' + (W < 480 ? 11.5 : 13) + 'px "Inter Tight", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      bolgeAdlari.forEach(function (b) {
        dondur(b.v[0], b.v[1], b.v[2], b.s);
        if (b.s[2] < 0.25) return;
        var a = Math.min(1, (b.s[2] - 0.25) * 3);
        var X = cx + b.s[0] * R, Y = cy - b.s[1] * R + 17;
        if (X < 0 || X > W) return;
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(' + HALE + ',0.75)'; ctx.strokeText(b.ad, X, Y);
        ctx.fillStyle = 'rgba(' + YAZI + ',' + (0.9 * a).toFixed(3) + ')'; ctx.fillText(b.ad, X, Y);
      });
    }
  }

  // Etiketler: yalnız "ICAO / IATA" (mono); aynı noktayı paylaşan ikinci meydan alt satırda. Çakışmasız yerleşim: her meydan için sekiz aday konum denenir,
  // önceki karedeki konum hâlâ boşsa korunur (geçişte etiketler zıplamaz).
  var FONT_K = '500 12px "IBM Plex Mono", ui-monospace, Menlo, monospace', FONT_S = '500 11.5px "Inter Tight", system-ui, sans-serif';
  var ADAY = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];
  function etiketCiz(liste) {
    if (!liste.length) return;
    var sehirA = gecis(g.z, Z0 * 1.3, Z0 * 1.7);
    ctx.textBaseline = 'middle';
    var kutular = [], noktalar = liste.map(function (md) { return [md.X - 5, md.Y - 5, md.X + 5, md.Y + 5]; });
    function cakisma(b) {
      var t = 0;
      for (var i = 0; i < kutular.length; i++) { var o = kutular[i]; if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) t += (Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * (Math.min(b[3], o[3]) - Math.max(b[1], o[1])); }
      for (i = 0; i < noktalar.length; i++) { o = noktalar[i]; if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) t += 60; }
      if (b[0] < 4 || b[2] > W - 4 || b[1] < ustBosluk + 2 || b[3] > H - 4) t += 400;
      if (yatay && b[0] < karartX + 8) t += 200; // metin sütununa taşmasın
      if (dugmeKutu && b[0] < dugmeKutu[2] && b[2] > dugmeKutu[0] && b[1] < dugmeKutu[3] && b[3] > dugmeKutu[1]) t += 300;
      return t;
    }
    liste.sort(function (a, b) { return a.Y - b.Y; });
    liste.forEach(function (md) {
      var ust = md === ustteki, kod = md.etiket;
      var sehirVar = !!md.sehir; // ikinci satır: aynı noktayı paylaşan meydanın kodu (ör. LTFM / IST)
      ctx.font = FONT_K; var gK = ctx.measureText(kod).width;
      var gS = sehirVar ? ctx.measureText(md.sehir).width : 0;
      var gw = Math.max(gK, gS), gh = sehirVar ? 32 : 15; // v19: 12 px, satırlar arası 16 px (iki satır üst üste binmez)
      function sec() {
        var en = null, ep = Infinity, eni = 0;
        if (md.yer >= 0) { var onceki = kutu(ADAY[md.yer]); if (!cakisma(onceki)) { en = onceki; eni = md.yer; ep = 0; } }
        for (var i = 0; i < ADAY.length && ep > 0; i++) { var b = kutu(ADAY[i]), p = cakisma(b) + i * 0.5; if (p < ep) { ep = p; en = b; eni = i; } }
        return [en, ep, eni];
      }
      function kutu(a) {
        var x = a[0] > 0 ? md.X + 8 : a[0] < 0 ? md.X - 8 - gw : md.X - gw / 2;
        var y = a[1] > 0 ? md.Y + 7 : a[1] < 0 ? md.Y - 7 - gh : md.Y - gh / 2;
        if (a[0] && a[1]) { x += a[0] > 0 ? -3 : 3; }
        return [x, y, x + gw, y + gh];
      }
      // Sığmayan etiket: önce şehir adı düşer, yine sığmazsa etiket hiç çizilmez (nokta kalır; dokununca / üstüne gelince görünür)
      var r = sec();
      if (!ust && r[1] >= 8 && sehirVar) { sehirVar = false; gw = gK; gh = 15; r = sec(); }
      if (!ust && r[1] >= 8) { md.yer = -1; return; }
      var en = r[0], eni = r[2];
      md.yer = eni; kutular.push(en);
      var a = ust ? 1 : A.et * Math.min(1, (md.s[2] - 0.06) * 4);
      var hiza = ADAY[eni][0] > 0 ? 'left' : ADAY[eni][0] < 0 ? 'right' : 'center';
      var tx = hiza === 'left' ? en[0] : hiza === 'right' ? en[2] : (en[0] + en[2]) / 2;
      ctx.textAlign = hiza;
      ctx.lineJoin = 'round';
      ctx.font = FONT_K;
      ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(' + HALE + ',' + (0.9 * a).toFixed(3) + ')'; ctx.strokeText(kod, tx, en[1] + 7.5);
      ctx.fillStyle = 'rgba(' + YAZI + ',' + a.toFixed(3) + ')'; ctx.fillText(kod, tx, en[1] + 7.5);
      if (sehirVar) {
        var sa2 = a;
        ctx.font = FONT_K;
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(' + HALE + ',' + (0.9 * sa2).toFixed(3) + ')'; ctx.strokeText(md.sehir, tx, en[1] + 23.5);
        ctx.fillStyle = 'rgba(' + YAZI + ',' + sa2.toFixed(3) + ')'; ctx.fillText(md.sehir, tx, en[1] + 23.5);
      }
    });
  }

  // Akan ışık: yay boyunca kesirli konumla ilerler, arkasında kısa bir kuyruk
  var kuyrukP = [0, 0, 0];
  function yayNoktasi(p, n, u, o) {
    var f = u * (n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i, a = i * 3, b = a + 3;
    dondur(p[a] + (p[b] - p[a]) * t, p[a + 1] + (p[b + 1] - p[a + 1]) * t, p[a + 2] + (p[b + 2] - p[a + 2]) * t, o);
    return !(o[2] < 0 && (o[0] * o[0] + o[1] * o[1]) < 1);
  }
  function kuyruk(y, t0, n, R) {
    // Oturaklı akış: her rota kendi döngüsünde (≈ 14 sn) bir kez, yavaşça (3,5–6 sn) akar
    var DONGU = 14, yer = ((t0 + y.faz * DONGU) % DONGU);
    if (yer > y.sure) return;
    var ham = yer / y.sure, u = ham < 0.5 ? 2 * ham * ham : 1 - Math.pow(-2 * ham + 2, 2) / 2;
    var boy = 0.12, ADIM = 12;
    var guc = (secili ? 1 : (y.bolge === 'uzak' ? 0.45 : 0.7)) * A.rota;
    var sol = Math.min(1, ham / 0.12) * Math.min(1, (1 - ham) / 0.12);
    if (sol <= 0) return;
    ctx.lineCap = 'round';
    var onceki = null;
    for (var k = ADIM; k >= 0; k--) {
      var uu = u - boy * (k / ADIM);
      if (uu < 0) { onceki = null; continue; }
      var gor = yayNoktasi(y.p, n, uu, kuyrukP);
      var X = cx + kuyrukP[0] * R, Y = cy - kuyrukP[1] * R;
      if (gor && onceki) {
        var a = (1 - k / ADIM);
        ctx.strokeStyle = 'rgba(' + AKSAN + ',' + (a * a * 0.85 * guc * sol).toFixed(3) + ')';
        ctx.lineWidth = (secili ? 1.1 : 0.8) + a * (secili ? 1.3 : 0.9);
        ctx.beginPath(); ctx.moveTo(onceki[0], onceki[1]); ctx.lineTo(X, Y); ctx.stroke();
      }
      onceki = gor ? [X, Y] : null;
    }
    if (onceki) {
      ctx.fillStyle = 'rgba(235,245,255,' + (0.95 * guc * sol).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(onceki[0], onceki[1], secili ? 1.9 : 1.5, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.lineCap = 'butt';
  }

  // ---------- Döngü ----------
  function yumusak(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function animasyonda() { return A.kar !== (secili ? 1 : 0) || A.rota !== (secili === 'tr' ? 0 : 1) || A.tr !== (secili === 'tr' ? 1 : 0) || A.et !== (secili && !hedef ? 1 : 0); }
  function kare(zaman) {
    calisiyor = false;
    var dt = sonZaman ? Math.min(0.05, (zaman - sonZaman) / 1000) : 0;
    sonZaman = zaman;
    var hareket = false;
    if (hedef) {
      var t = Math.min(1, (zaman - hedef.t0) / hedef.sure), e = yumusak(t);
      g.lon = hedef.a[0] + (hedef.b[0] - hedef.a[0]) * e;
      g.lat = hedef.a[1] + (hedef.b[1] - hedef.a[1]) * e;
      g.z = hedef.a[2] + (hedef.b[2] - hedef.a[2]) * e;
      g.k = hedef.a[3] + (hedef.b[3] - hedef.a[3]) * e;
      if (t >= 1) hedef = null;
      hareket = true;
    } else if (!surukle && (Math.abs(hiz[0]) > 0.002 || Math.abs(hiz[1]) > 0.002)) {
      // Bırakınca eylemsizlik
      g.lon += hiz[0] * dt * 60; g.lat = sinirla(g.lat + hiz[1] * dt * 60);
      var s = Math.pow(0.92, dt * 60); hiz[0] *= s; hiz[1] *= s;
      hareket = true;
    } else if (!surukle && !secili && !durgun() && zaman - sonEtkilesim > 2500) {
      g.lon += 2.6 * dt; // boşta: saniyede ~2,6° (bir tur ≈ 2,3 dk)
      hareket = true;
    }
    g.lon = ((g.lon + 540) % 360) - 180;
    ciz(zaman);
    if (gorunur && (hareket || surukle || animasyonda() || !durgun())) iste();
    else sonZaman = 0;
  }
  function iste() { if (!calisiyor && gorunur) { calisiyor = true; requestAnimationFrame(kare); } }
  function sinirla(l) { return Math.max(-75, Math.min(75, l)); }

  // ---------- Bölge odağı ----------
  function odaklan(b) {
    secili = b || '';
    var o = b ? bolgeOdagi(b) : [g.lon, Math.max(-10, Math.min(32, g.lat)), Z0];
    if (!o) { secili = ''; return; }
    var fark = ((o[0] - g.lon + 540) % 360) - 180, k = b ? 1 : 0;
    hiz = [0, 0];
    meydanlar.forEach(function (md) { md.yer = -1; });
    if (azHareket.matches) { g.lon += fark; g.lat = o[1]; g.z = o[2]; g.k = k; hedef = null; ciz(); return; }
    hedef = { a: [g.lon, g.lat, g.z, g.k], b: [g.lon + fark, o[1], o[2], k], t0: performance.now(), sure: 1150 + Math.min(650, Math.abs(fark) * 4) };
    sonEtkilesim = performance.now();
    iste();
  }
  new MutationObserver(function () { odaklan(kure.dataset.secili || ''); }).observe(kure, { attributes: true, attributeFilter: ['data-secili'] });

  // ---------- Etkileşim ----------
  function konum(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function enYakin(p) {
    var en = null, ed = 14 * 14;
    meydanlar.forEach(function (md) {
      if (!md.gorunur) return;
      var d = Math.pow(md.X - p[0], 2) + Math.pow(md.Y - p[1], 2);
      if (d < ed) { ed = d; en = md; }
    });
    return en;
  }
  function kureIcinde(p) { return Math.pow(p[0] - cx, 2) + Math.pow(p[1] - cy, 2) < Math.pow(R0 * g.z, 2) * 1.02; }
  canvas.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var p0 = konum(e);
    if (!kureIcinde(p0) && !enYakin(p0)) return;
    surukle = { id: e.pointerId, p: p0, bas: p0, oynadi: false };
    hedef = null; hiz = [0, 0];
    sonEtkilesim = performance.now();
    iste();
  });
  canvas.addEventListener('pointermove', function (e) {
    var p = konum(e);
    if (!surukle) {
      var md = enYakin(p);
      canvas.style.cursor = md ? 'pointer' : (kureIcinde(p) ? 'grab' : 'default');
      if (md !== ustteki) { ustteki = md; if (md) md.yer = -1; iste(); ciz(performance.now()); }
      return;
    }
    if (e.pointerId !== surukle.id) return;
    var dx = p[0] - surukle.p[0], dy = p[1] - surukle.p[1];
    if (!surukle.oynadi && Math.abs(p[0] - surukle.bas[0]) + Math.abs(p[1] - surukle.bas[1]) > 5) {
      surukle.oynadi = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      canvas.classList.add('tutuldu');
    }
    if (!surukle.oynadi) return;
    var k = 180 / Math.PI / (R0 * g.z);
    g.lon -= dx * k; g.lat = sinirla(g.lat + dy * k);
    hiz = [-dx * k, dy * k];
    surukle.p = p;
    sonEtkilesim = performance.now();
    iste();
  });
  function birak(e) {
    if (!surukle || e.pointerId !== surukle.id) return;
    var tik = !surukle.oynadi;
    if (performance.now() - sonEtkilesim > 80) hiz = [0, 0];
    surukle = null;
    canvas.classList.remove('tutuldu');
    sonEtkilesim = performance.now();
    if (tik && e.type === 'pointerup') {
      var md = enYakin(konum(e));
      // Forma aktarım: site.js'teki [data-icao] tıklama akışı (alan doldurma, mobilde teklif paneli, bildirim)
      if (md) md.el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }
    iste();
  }
  canvas.addEventListener('pointerup', birak);
  canvas.addEventListener('pointercancel', birak);
  canvas.addEventListener('pointerleave', function () { if (ustteki && !surukle) { ustteki = null; ciz(performance.now()); } });

  // ---------- Görünürlük, boyut ----------
  new IntersectionObserver(function (gz) {
    gorunur = gz[0].isIntersecting;
    if (gorunur) { sonZaman = 0; iste(); }
  }, { threshold: 0.01 }).observe(canvas);
  if (window.ResizeObserver) { var ro = new ResizeObserver(boyutla); ro.observe(kure); ro.observe(sahne); }
  else window.addEventListener('resize', boyutla);
  if (azHareket.addEventListener) azHareket.addEventListener('change', function () { iste(); ciz(); });
  if ('MutationObserver' in window) new MutationObserver(function () { iste(); ciz(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  // Okyanus gövdesi veri beklenmeden çizilir; kıtalar ve meydanlar gelince eklenir
  boyutla();
  fetch(veriYolu).then(function (r) { return r.json(); }).then(function (v) {
    yuzey = paketAc(v.yuzey, v.yuzeyYon);
    sinirlar = paketAc(v.sinir);
    trSinir = paketAc(v.tr).concat(TR ? paketAc(v.kktc) : []);
    meydanlariKur(v.md || []);
    yaylariKur();
    zeminAnahtar = '';
    if (kure.dataset.secili) odaklan(kure.dataset.secili);
    ciz(); iste();
  }).catch(function () { /* veri yoksa yalnız gövde kalır */ });
})();
