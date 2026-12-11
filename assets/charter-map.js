/* Charter rota haritası ve haritaya entegre talep paneli (yalnız charter sayfaları). Dış kütüphane ve dış istek yok.
   Veri: assets/charter-harita.json (Natural Earth 50m, sadeleştirilmiş, Equal Earth izdüşümü) + assets/meydanlar.json (meydan-ara.js ile ortak).
   Akış: ülke üzerine gel (ad) → tıkla (yakınlaş, şehirler) → şehir seç (dünyaya dön, Kalkış yazılır) → aynı adımlar Varış için
   → rota yayı, mesafe, tahmini süre ve sınıf önerisi. Kalkış/Varış kutuları formun parçasıdır; rota gizli "route" alanına
   ve mobil paneldeki rota alanına yazılır (iki yönlü eşleme). Listede olmayan yer serbestçe yazılabilir.
   Mesafe, süre ve sınıf her zaman gerçek büyük daire (Haversine) mesafesiyle hesaplanır; 180° meridyenini kesen rotalarda
   yalnızca çizim, harita içinde tek parça bir kavis olarak gösterilir. Üreteç: araclar/charter-harita-uret.js */
(function () {
  'use strict';
  var kok = document.getElementById('rota-planla');
  if (!kok || !window.fetch || !window.requestAnimationFrame) return;
  var betik = document.currentScript;
  var taban = betik ? betik.src : location.href;
  var surum = (/[?&]v=[^&#]+/.exec(taban) || [''])[0].replace(/^&/, '?'); // önbellek tazeleme: betikle aynı sürüm
  var dil = document.documentElement.lang === 'tr' ? 'tr' : 'en';
  var NS = 'http://www.w3.org/2000/svg';
  var azSorgu = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mobilSorgu = window.matchMedia('(max-width: 760px)');
  var NOKTA = 7;       // bütün şehir noktalarının ekrandaki çapı (px); yakınlaştırmada değişmez
  var HALKA = 7.5;     // seçili kalkış / varış vurgu halkasının yarıçapı (px)

  var SINIF = [ // menzil payı bırakılmış eşikler (deniz mili) ve kabaca seyir hızı (knot)
    { en: 'Light Jets', tr: 'Light Jetler', nm: 1500, kt: 400, yolcu: 8 },
    { en: 'Midsize Jets', tr: 'Midsize Jetler', nm: 2300, kt: 440, yolcu: 9 },
    { en: 'Heavy Jets', tr: 'Heavy Jetler', nm: 5000, kt: 470, yolcu: 16 },
    { en: 'Ultra-Long-Range Jets', tr: 'Ultra-Long-Range Jetler', nm: 6500, kt: 480, yolcu: 16 }
  ];
  var T = {
    en: {
      harita: 'Route map. Choose a country, then a city.',
      sehirler: function (n) { return n === 1 ? '1 city' : n + ' cities'; },
      sehirYok: 'Type the city in the From or To field.',
      ulkeSec: function (u) { return u + ': choose a city.'; },
      ulkeBos: function (u) { return u + ': type the city in the From or To field.'; },
      kalkisOl: function (s) { return 'Set ' + s + ' as departure'; },
      varisOl: function (s) { return 'Set ' + s + ' as destination'; },
      kalkisTamam: function (s) { return 'Departure: ' + s + '. Now choose a destination.'; },
      varisTamam: function (s) { return 'Route ready: ' + s + '. Add the date and passengers.'; },
      serbest: function (s) { return s + ' added to your request as typed.'; },
      dunya: 'Back to world view.',
      sifir: 'Route cleared.',
      sa: 'h', dk: 'min',
      eklendi: function (s) { return s + ' added to your request.'; },
      eklendiBtn: 'Added',
      rotaBos: 'Choose a departure and a destination, or type them.',
      secimBaslik: function (s) { return 'Airports in ' + s; },
      coklu: function (s, n) { return s + ': choose one of ' + n + ' airports'; }
    },
    tr: {
      harita: 'Rota haritası. Önce bir ülke, sonra bir şehir seçin.',
      sehirler: function (n) { return n + ' şehir'; },
      sehirYok: 'Şehri Kalkış veya Varış alanına yazabilirsiniz.',
      ulkeSec: function (u) { return u + ': bir şehir seçin.'; },
      ulkeBos: function (u) { return u + ': şehri Kalkış veya Varış alanına yazabilirsiniz.'; },
      kalkisOl: function (s) { return s + ' kalkış olarak seçilsin'; },
      varisOl: function (s) { return s + ' varış olarak seçilsin'; },
      kalkisTamam: function (s) { return 'Kalkış: ' + s + '. Şimdi varış noktasını seçin.'; },
      varisTamam: function (s) { return 'Rota hazır: ' + s + '. Tarih ve yolcu sayısını ekleyin.'; },
      serbest: function (s) { return s + ' talebinize yazdığınız gibi eklendi.'; },
      dunya: 'Dünya görünümüne dönüldü.',
      sifir: 'Rota temizlendi.',
      sa: 'sa', dk: 'dk',
      eklendi: function (s) { return s + ' talebinize eklendi.'; },
      eklendiBtn: 'Eklendi',
      rotaBos: 'Kalkış ve varış noktasını seçin ya da yazın.',
      secimBaslik: function (s) { return s + ' havalimanları'; },
      coklu: function (s, n) { return s + ': ' + n + ' havalimanından birini seçin'; }
    }
  }[dil];

  // ---------- Elemanlar ----------
  var $ = function (s) { return kok.querySelector(s); };
  var tuval = $('.rh__tuval'), ipucu = $('.rh__ipucu'), durumYazi = $('.rh__durum'), dunyaBtn = $('.rh__dunya');
  var degisBtn = $('.rh__degis'), sifirBtn = $('.rh__sifirla'), sinifBtn = $('.rh__sinif-ekle');
  var devamBtn = $('.rh__devam'), duzenleBtn = $('.rh__duzenle'), seciliKutu = $('.rh__secili'), seciliYazi = $('.rh__secili-rota');
  var form = document.getElementById('form-charter');
  var aramalar = { kalkis: $('#rh-kalkis'), varis: $('#rh-varis') };
  var rotaGizli = document.getElementById('rota');
  if (rotaGizli && dil === 'tr' && rotaGizli.dataset.etiketAdTr) rotaGizli.dataset.etiketAd = rotaGizli.dataset.etiketAdTr; // e-posta özetinde alan adı
  kok.setAttribute('data-madim', '1');
  var ozet = { km: $('[data-ozet="mesafe"]'), sure: $('[data-ozet="sure"]'), sinif: $('[data-ozet="sinif"]'), not: $('.rh__durak') };

  // ---------- Durum ----------
  var harita = null, MA = null, sehirler = [], ulkeMap = {}, sehirUlke = {};
  var svg, gUlke, hubYol, gNokta, gRota, gPin, rotaHale, rotaYol;
  var vb = [0, 0, 1000, 437.4], DUNYA = vb.slice(), anim = 0;
  var odak = null;                       // yakınlaşılan ülke (a2)
  var uc = { kalkis: null, varis: null }; // { m: meydan } ya da { serbest: 'metin' }
  var aktif = 'kalkis';                  // haritadan seçilen şehir hangi uca yazılır
  var oneri = null;                      // önerilen sınıf
  var yaziyor = false;
  var genis = false;                     // rota varken kullanıcı dünya görünümüne döndü (rota çizgisi yerinde kalır)
  var mAdim = 1;                         // mobil akış: 1 = kalkış/varış + harita, 2 = küçük rota haritası + diğer bilgiler
  var secimKutu = null, secimPin = null;  // çoklu havalimanlı şehirde harita üstü meydan listesi
  var ESIK = 18, ARA = 20;               // yakın pin ayırma: ekran pikseli eşiği ve ayrılmış aralık

  function az() { return azSorgu.matches; }
  function el(ad, oz) { var e = document.createElementNS(NS, ad); for (var k in oz) e.setAttribute(k, oz[k]); return e; }
  function ad(u) { return u ? (u.serbest ? u.serbest : MA.metin(u.m)) : ''; }
  function sehri(u) { return u && u.m ? u.m.s : null; }
  function ulkeAdi(a2) { return MA ? MA.ulkeAdi(a2) : a2; }
  // Seçili uç her zaman meydanın kendi gerçek koordinatında durur (ikincil ya da haritada gizli meydanlar dahil)
  function ucNokta(u) { if (!u || !u.m) return null; var p = P(u.m.lo, u.m.la); return { x: p[0], y: p[1] }; }
  // Pin etiketi: şehrin ana meydanında şehir adı, ikincil meydanda havalimanının kısa adı (ör. "Atatürk", "Sabiha Gökçen")
  function kisaAd(m) {
    if (!m.sira) return m.s.ad;
    return m.ad.replace(/\s+(?:International\s+|Uluslararası\s+)?(?:Airport|Airfield|Havalimanı|Havaalanı)$/i, '') || m.ad;
  }

  // ---------- İzdüşüm (üreteçle aynı Equal Earth) ----------
  var A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, MM = Math.sqrt(3) / 2, D = Math.PI / 180;
  function P(lon, lat) {
    var l = lon * D, t = Math.asin(MM * Math.sin(lat * D)), t2 = t * t, t6 = t2 * t2 * t2;
    var x = 2 * Math.sqrt(3) * l * Math.cos(t) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1));
    var y = A4 * t6 * t2 * t + A3 * t6 * t + A2 * t2 * t + A1 * t;
    return [500 + x * harita.izdusum.S, (harita.izdusum.YUST - y) * harita.izdusum.S];
  }

  // ---------- Veri yükleme (bölüm görünüme yaklaşınca ya da alana dokununca) ----------
  var yukleniyor = null;
  function yukle() {
    if (yukleniyor) return yukleniyor;
    if (!window.CWMeydan) { kok.classList.add('rh--hata'); return (yukleniyor = Promise.reject(new Error('meydan-ara'))); }
    MA = window.CWMeydan;
    yukleniyor = Promise.all([
      MA.veriAl('charter-harita'),
      MA.yukle()
    ]).then(function (v) { kur(v[0], v[1]); })
      .catch(function () { kok.classList.add('rh--hata'); });
    return yukleniyor;
  }
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (g) { if (g.some(function (x) { return x.isIntersecting; })) { io.disconnect(); yukle(); } }, { rootMargin: '600px 0px' });
    io.observe(kok);
  } else yukle();
  window.addEventListener('load', function () { setTimeout(yukle, 2500); });

  function kur(h, veri) {
    harita = h;
    DUNYA = h.vb.slice();
    h.ulkeler.forEach(function (u) { ulkeMap[u.a2] = u; });
    sehirler = veri.sehirler.filter(function (s) { return !s.haritaGizli; }); // aramada olup haritada nokta olmayanlar dışarıda
    sehirler.forEach(function (s) { (sehirUlke[s.u] = sehirUlke[s.u] || []).push(s); });

    svg = el('svg', { class: 'rh-svg', preserveAspectRatio: 'xMidYMid meet', role: 'group', 'aria-label': T.harita });
    var arka = el('g', { 'aria-hidden': 'true' });
    arka.appendChild(el('path', { class: 'rh-izgara', d: h.izgara }));
    if (h.kara) arka.appendChild(el('path', { class: 'rh-kara', d: h.kara }));
    gUlke = el('g', { class: 'rh-ulkeler' });
    h.ulkeler.forEach(function (u) { gUlke.appendChild(el('path', { d: u.d, 'data-a2': u.a2, class: 'u' })); });
    arka.appendChild(gUlke);
    // Şehir noktaları: tek yol, sıfır uzunluklu yuvarlak uçlu çizgiler + non-scaling-stroke → her yakınlıkta aynı ekran boyu
    hubYol = el('path', { class: 'rh-hub' });
    hubYol.style.strokeWidth = NOKTA + 'px';
    arka.appendChild(hubYol);
    // Haritada çok küçük kalan ülkeler (Malta, Bahreyn, Singapur…): görünmez dokunma alanı; nokta şehrin kendisidir
    gNokta = el('g', { class: 'rh-nokta' });
    (h.nokta || []).forEach(function (a2) {
      var s = (sehirUlke[a2] || [])[0];
      if (!s) return;
      var g = el('g', { 'data-a2': a2, class: 'nk' });
      g.appendChild(el('circle', { r: 11, class: 'nk__alan' }));
      g._x = s.x; g._y = s.y;
      gNokta.appendChild(g);
    });
    gRota = el('g', { class: 'rh-cizgi', 'aria-hidden': 'true' });
    rotaHale = el('path', { class: 'rh-cizgi__hale' });
    rotaYol = el('path', { class: 'rh-cizgi__ana' });
    gRota.appendChild(rotaHale);
    gRota.appendChild(rotaYol);
    gPin = el('g', { class: 'rh-pinler' });
    svg.appendChild(arka); svg.appendChild(gNokta); svg.appendChild(gRota); svg.appendChild(gPin);
    tuval.appendChild(svg);
    secimKur();
    kok.classList.add('rh--hazir');
    hubCiz();

    olaylar();
    var sonGen = tuval.clientWidth, sonYuk = tuval.clientHeight;
    if ('ResizeObserver' in window) new ResizeObserver(function () {
      var w = tuval.clientWidth, h = tuval.clientHeight;
      if (!w || (Math.abs(w - sonGen) < 2 && Math.abs(h - sonYuk) < 2)) return;
      sonGen = w; sonYuk = h;
      pinCiz();
      git(hedefKutu(), 0);
    }).observe(tuval);
    // Sayfa açılırken alanlarda yazı varsa (tarayıcı geri yüklemesi) haritaya taşı
    if (aramalar.kalkis.value.trim() || aramalar.varis.value.trim()) alanlardanOku(false);
    else { var r = document.getElementById('rota'); if (r && r.value.trim()) rotaOku(r.value, false); else { git(hedefKutu(), 0); guncelle(); } }
  }
  // v17: dünya görünümünde havada asılı tekil noktalar yok; harita temiz kalır, mikro ülkeler görünmez alanla tıklanabilir.
  function hubCiz() {
    hubYol.setAttribute('d', '');
  }

  // ---------- Görünüm (viewBox) ----------
  function oran() { var w = tuval.clientWidth || 1000, h = tuval.clientHeight || 437; return w / h; }
  function gorunurAlan() {
    var ch = tuval.clientHeight || 437, panel = kok.querySelector('.rh__panel'), ust = 0, alt = 0;
    var u = kok.querySelector('.rh__ust');
    // Adım çubuğu haritanın üstüne bindiğinde (masaüstü sahnesi) o şerit de görünür alandan düşülür
    if (u && getComputedStyle(u).position === 'absolute') ust = u.offsetHeight + 8;
    if (panel && getComputedStyle(panel).position === 'relative' && panel.getBoundingClientRect().top < tuval.getBoundingClientRect().bottom - 1)
      alt = tuval.getBoundingClientRect().bottom - panel.getBoundingClientRect().top + 24;
    var f = Math.max(0.4, (ch - ust - alt) / ch);
    return { f: f, ust: ust / ch };
  }
  function kutu(x0, y0, x1, y1, minW, pay) {
    var A = oran(), w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    pay = pay == null ? 0.3 : pay;
    w *= 1 + pay; h *= 1 + pay;
    if (w < minW) w = minW;
    // v19: rota, haritaya binen üst adım çubuğu (ve varsa binen panel) dışında kalan görünür alana sığdırılır
    var g = gorunurAlan(), Av = A / g.f;
    if (w / h < Av) w = h * Av; else h = w / Av;
    var hT = h / g.f;
    var W = DUNYA[2], H = DUNYA[3];
    if (w >= W && hT >= H) return dunyaKutu();
    var x = cx - w / 2, y = cy - (g.ust + g.f / 2) * hT;
    h = hT;
    if (w < W) x = Math.min(Math.max(x, 0), W - w); else x = (W - w) / 2;
    if (h < H) y = Math.min(Math.max(y, 0), H - h); else y = (H - h) / 2;
    return [x, y, w, h];
  }
  // Denizaşırı toprağı olan ülkelerde anakara odaklı yakınlaştırma [minLon, minLat, maxLon, maxLat]
  var ANAKARA = {
    FR: [-5.5, 41.2, 9.8, 51.3],
    US: [-125.0, 24.5, -66.5, 49.5],
    NL: [3.2, 50.7, 7.3, 53.6],
    GB: [-8.3, 49.8, 1.9, 60.9],
    ES: [-9.5, 35.8, 4.5, 43.9],
    PT: [-9.6, 36.8, -6.1, 42.2],
    NO: [4.5, 57.9, 31.2, 71.2],
    DK: [8.0, 54.5, 15.2, 57.8],
    AU: [112.5, -44.0, 154.0, -10.5],
    NZ: [166.0, -47.5, 179.0, -34.0],
    CL: [-76.0, -56.0, -66.5, -17.5],
    RU: [26.0, 41.0, 145.0, 72.0]
  };
  function dunyaKutu() {
    var A = oran(), W = DUNYA[2], H = DUNYA[3], w = W, h = H;
    if (W / H < A) w = H * A; else h = W / A;
    return [(W - w) / 2, (H - h) / 2, w, h];
  }
  function ulkeKutu(a2) {
    var b;
    if (ANAKARA[a2]) {
      var m = ANAKARA[a2], p1 = P(m[0], m[3]), p2 = P(m[2], m[3]), p3 = P(m[0], m[1]), p4 = P(m[2], m[1]);
      b = [Math.min(p1[0], p3[0]), Math.min(p1[1], p2[1]), Math.max(p2[0], p4[0]), Math.max(p3[1], p4[1])];
    } else {
      var u = ulkeMap[a2], ss = sehirUlke[a2] || [];
      b = u ? u.b.slice() : [Infinity, Infinity, -Infinity, -Infinity];
      ss.forEach(function (s) { b[0] = Math.min(b[0], s.x); b[1] = Math.min(b[1], s.y); b[2] = Math.max(b[2], s.x); b[3] = Math.max(b[3], s.y); });
    }
    return kutu(b[0], b[1], b[2], b[3], mobilSorgu.matches ? 42 : 46, mobilSorgu.matches ? 0.22 : 0.35);
  }
  function rotaKutu() {
    var a = sehri(uc.kalkis), b = sehri(uc.varis);
    if (!a || !b) return dunyaKutu();
    var pts = rotaNoktalar(), x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    var k = kutu(x0, y0, x1, y1, mobilSorgu.matches ? 60 : 90, 0.45), d = dunyaKutu();
    return k[2] > d[2] * 0.8 ? d : k;
  }
  function hedefKutu() { return odak ? ulkeKutu(odak) : genis ? dunyaKutu() : rotaKutu(); }

  function vbUygula(v) {
    vb = v;
    svg.setAttribute('viewBox', v.map(function (n) { return n.toFixed(2); }).join(' '));
    var k = v[2] / (tuval.clientWidth || 1000); // ekran pikseli başına harita birimi: pinler sabit boyda kalır
    [gPin, gNokta].forEach(function (g) {
      for (var i = 0; i < g.childNodes.length; i++) {
        var n = g.childNodes[i];
        n.setAttribute('transform', 'translate(' + n._x + ' ' + n._y + ') scale(' + k.toFixed(4) + ')' + (n._dx || n._dy ? ' translate(' + n._dx.toFixed(2) + ' ' + n._dy.toFixed(2) + ')' : ''));
      }
    });
    rotaHale.style.strokeWidth = (5.2 * k).toFixed(4);
    rotaYol.style.strokeWidth = (1.85 * k).toFixed(4);
    dunyaBtn.hidden = !odak && esit(v, dunyaKutu());
  }
  function esit(a, b) { return a.every(function (n, i) { return Math.abs(n - b[i]) < 0.5; }); }
  var bekleyen = null; // iptal edilen bir geçişin bitiş işi (ör. rota çizimi) sonraki geçişe devredilir
  function git(h, sure, bitti) {
    cancelAnimationFrame(anim);
    if (bitti === undefined && bekleyen) bitti = bekleyen;
    bekleyen = bitti || null;
    if (!svg) return;
    var bas = vb.slice(), d = az() ? 0 : (sure == null ? 720 : sure), t0 = performance.now();
    var A = h[2] / h[3], bcx = bas[0] + bas[2] / 2, bcy = bas[1] + bas[3] / 2, hcx = h[0] + h[2] / 2, hcy = h[1] + h[3] / 2;
    function kare(now) {
      var p = d ? Math.min(1, (now - t0) / d) : 1;
      var e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      var w = bas[2] * Math.pow(h[2] / bas[2], e), cx = bcx + (hcx - bcx) * e, cy = bcy + (hcy - bcy) * e, hh = w / A;
      vbUygula([cx - w / 2, cy - hh / 2, w, hh]);
      if (p < 1) anim = requestAnimationFrame(kare); else { vbUygula(h); bekleyen = null; if (bitti) bitti(); }
    }
    if (!d) kare(t0); else anim = requestAnimationFrame(kare);
  }

  // ---------- Rota çizgisi ----------
  // Büyük daire yayı (izdüşümlü noktalar); 180° meridyenini kesiyorsa null döner
  function buyukDaire(a, b) {
    var f1 = a.la * D, l1 = a.lo * D, f2 = b.la * D, l2 = b.lo * D;
    var v1 = [Math.cos(f1) * Math.cos(l1), Math.cos(f1) * Math.sin(l1), Math.sin(f1)];
    var v2 = [Math.cos(f2) * Math.cos(l2), Math.cos(f2) * Math.sin(l2), Math.sin(f2)];
    var om = Math.acos(Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2])));
    var n = Math.max(24, Math.ceil(om / D / 1.5)), pts = [], onceki = null;
    for (var i = 0; i <= n; i++) {
      var t = i / n, s = Math.sin(om) || 1, k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s;
      if (!om) { k1 = 1; k2 = 0; }
      var x = k1 * v1[0] + k2 * v2[0], y = k1 * v1[1] + k2 * v2[1], z = k1 * v1[2] + k2 * v2[2];
      var lat = Math.atan2(z, Math.sqrt(x * x + y * y)) / D, lon = Math.atan2(y, x) / D;
      if (onceki !== null && Math.abs(lon - onceki) > 180) return null;
      pts.push(P(lon, lat)); onceki = lon;
    }
    return pts;
  }
  // Çizim noktaları: büyük daire; meridyeni kesen rotada (ör. New York – Tokyo) iki nokta arasında harita içinde
  // tek parça, kuzeye kavislenen yumuşak bir eğri. Hesaplar bu çizgiden bağımsızdır (mesafe()).
  function rotaNoktalar() {
    var A = uc.kalkis.m, B = uc.varis.m, sa = ucNokta(uc.kalkis), sb = ucNokta(uc.varis);
    var gc = buyukDaire(A, B);
    if (gc) { gc[0] = [sa.x, sa.y]; gc[gc.length - 1] = [sb.x, sb.y]; return gc; }
    var p0 = [sa.x, sa.y], p2 = [sb.x, sb.y], dx = p2[0] - p0[0], dy = p2[1] - p0[1], L = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = dy / L, ny = -dx / L; if (ny > 0) { nx = -nx; ny = -ny; }   // normal her zaman yukarı (kuzey)
    var c = [(p0[0] + p2[0]) / 2 + nx * L * 0.22, Math.max(4, (p0[1] + p2[1]) / 2 + ny * L * 0.22)], out = [];
    for (var i = 0; i <= 48; i++) { var t = i / 48, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]); }
    return out;
  }
  function mesafe(a, b) { // Haversine, km
    var f1 = a.la * D, f2 = b.la * D, df = f2 - f1, dl = (b.lo - a.lo) * D;
    var h = Math.sin(df / 2) * Math.sin(df / 2) + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function rotaCiz(animasyon) {
    gRota.classList.remove('ciziliyor', 'cizili');
    var a = sehri(uc.kalkis), b = sehri(uc.varis);
    if (!a || !b || uc.kalkis.m === uc.varis.m) {
      rotaHale.setAttribute('d', '');
      rotaYol.setAttribute('d', '');
      return;
    }
    var d = rotaNoktalar().map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join('');
    rotaHale.setAttribute('d', d);
    rotaYol.setAttribute('d', d);
    var len = rotaYol.getTotalLength ? rotaYol.getTotalLength() : 0;
    if (animasyon && !az() && len > 0) {
      [rotaHale, rotaYol].forEach(function (el_) {
        el_.style.transition = 'none';
        el_.style.strokeDasharray = len.toFixed(2);
        el_.style.strokeDashoffset = len.toFixed(2);
      });
      void rotaYol.getBoundingClientRect();
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          [rotaHale, rotaYol].forEach(function (el_) {
            el_.style.transition = 'stroke-dashoffset 1.15s cubic-bezier(.32, .08, .24, 1)';
            el_.style.strokeDashoffset = '0';
          });
          gRota.classList.add('cizili');
        });
      });
    } else {
      [rotaHale, rotaYol].forEach(function (el_) {
        el_.style.transition = 'none';
        el_.style.strokeDasharray = '';
        el_.style.strokeDashoffset = '';
      });
      gRota.classList.add('cizili');
    }
  }

  // ---------- Pinler ----------
  function pinCiz() {
    secimKapat();
    while (gPin.firstChild) gPin.removeChild(gPin.firstChild);
    var liste = [];
    if (odak && sehirUlke[odak]) sehirUlke[odak].forEach(function (s) { liste.push({ s: s, x: s.x, y: s.y, secilebilir: true }); });
    // Seçili uçlar meydanın gerçek koordinatında; şehrin ana meydanıysa şehir pini ile birleşir
    ['kalkis', 'varis'].forEach(function (k) {
      var m = uc[k] && uc[k].m;
      if (!m) return;
      var n = ucNokta(uc[k]);
      var ayni = !m.sira ? liste.filter(function (p) { return p.s === m.s && p.secilebilir && !p.uc; })[0] : null;
      if (ayni) { ayni.uc = k; ayni.m = m; ayni.x = n.x; ayni.y = n.y; }
      else liste.push({ s: m.s, m: m, uc: k, x: n.x, y: n.y });
    });
    var hedef = hedefKutu(), cw = tuval.clientWidth || 1000, ch = tuval.clientHeight || 437, k = cw / hedef[2], kutular = [];
    liste.forEach(function (p) { p.ox = p.px = (p.x - hedef[0]) * k; p.oy = p.py = (p.y - hedef[1]) * k; });
    ayir(liste);
    // Seçili uçlar önce yerleşir; etiketler çakışırsa sağ, sol, üst, alt denenir, olmazsa gizlenir (ad ipucunda kalır)
    liste.sort(function (a, b) { return (b.uc ? 1 : 0) - (a.uc ? 1 : 0); });
    liste.forEach(function (p) { kutular.push([p.px - 6, p.py - 6, p.px + 6, p.py + 6]); });
    liste.forEach(function (p) {
      var s = p.s, coklu = p.secilebilir && s.m.length > 1;
      var g = el('g', { class: 'pin' + (p.uc ? ' pin--' + p.uc : '') + (p.secilebilir ? ' pin--sec' : '') + (coklu ? ' pin--coklu' : '') });
      g._x = p.x; g._y = p.y; g._s = s; g._m = p.m || null;
      g._dx = p.px - p.ox; g._dy = p.py - p.oy;
      if (Math.abs(g._dx) + Math.abs(g._dy) > 1.5) {
        // Ayrılan pinden gerçek konuma ince referans çizgisi
        g.appendChild(el('line', { x1: 0, y1: 0, x2: (-g._dx).toFixed(2), y2: (-g._dy).toFixed(2), class: 'pin__bag' }));
        g.appendChild(el('circle', { cx: (-g._dx).toFixed(2), cy: (-g._dy).toFixed(2), r: 1.6, class: 'pin__koken' }));
      }
      if (p.secilebilir) {
        g.setAttribute('tabindex', '0');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', coklu ? T.coklu(s.ad, s.m.length) : (aktif === 'kalkis' ? T.kalkisOl : T.varisOl)(s.ad + ' · ' + s.m[0].icao));
        if (coklu) g.setAttribute('aria-haspopup', 'true');
        g.appendChild(el('circle', { r: 14, class: 'pin__alan' }));
      }
      if (p.uc) g.appendChild(el('circle', { r: HALKA, class: 'pin__halka' }));
      g.appendChild(el('circle', { r: NOKTA / 2, class: 'pin__nokta' }));
      var px = p.px, py = p.py, etiket = p.m ? kisaAd(p.m) : s.ad, kod = p.m ? p.m.icao : '';
      var gen = etiket.length * 7.2 + (kod ? kod.length * 7 + 8 : 0), yuk = 16;
      var yer = [[12, 4, 'start', px + 10, py - 9], [-12, 4, 'end', px - 10 - gen, py - 9], [0, -13, 'middle', px - gen / 2, py - 27], [0, 21, 'middle', px - gen / 2, py + 9]];
      var secim = null;
      for (var i = 0; i < yer.length && !secim; i++) {
        var r = [yer[i][3], yer[i][4], yer[i][3] + gen, yer[i][4] + yuk];
        var icerde = r[0] >= 4 && r[2] <= cw - 4 && r[1] >= 4 && r[3] <= ch - 4;
        if (icerde && !kutular.some(function (q) { return r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]; })) { secim = yer[i]; kutular.push(r); }
      }
      if (secim) {
        var t = el('text', { x: secim[0], y: secim[1], 'text-anchor': secim[2], class: 'pin__ad', 'aria-hidden': 'true' });
        t.textContent = etiket;
        if (kod) { var ts = el('tspan', { class: 'pin__kod', dx: 6 }); ts.textContent = kod; t.appendChild(ts); }
        g.appendChild(t);
      }
      if (!p.secilebilir) g.setAttribute('aria-hidden', 'true');
      gPin.appendChild(g);
    });
    hubCiz();
    vbUygula(vb);
  }
  // Hedef görünümde birbirine ESIK pikselden yakın düşen pinleri (kümeleri) simetrik olarak ayırır.
  // Yalnız çizim kayar; rota ve mesafe her zaman gerçek koordinatı kullanır.
  function ayir(liste) {
    // Her yakın çift, aradaki farkın yarısı kadar iki yana simetrik itilir; zincir halindeki kümeler (ör. Bern–Gstaad–Sion)
    // birkaç turda dengeye gelir. Üst üste düşen noktalar sıralarına göre sabit bir açıyla ayrılır.
    for (var tur = 0; tur < 60; tur++) {
      var degisti = false;
      for (var i = 0; i < liste.length; i++) for (var j = i + 1; j < liste.length; j++) {
        var a = liste[i], b = liste[j], dx = b.px - a.px, dy = b.py - a.py, L = Math.hypot(dx, dy);
        if (L >= ESIK) continue;
        if (L < 0.01) { var t = (i * 2.399963) % (2 * Math.PI); dx = Math.cos(t); dy = Math.sin(t); L = 1; }
        else { dx /= L; dy /= L; }
        var it = (ARA - Math.min(L, ARA)) / 2;
        a.px -= dx * it; a.py -= dy * it;
        b.px += dx * it; b.py += dy * it;
        degisti = true;
      }
      if (!degisti) return;
    }
  }

  // ---------- Çoklu havalimanlı şehir: harita üstü meydan listesi ----------
  function secimKur() {
    secimKutu = document.createElement('div');
    secimKutu.className = 'rh-secim';
    secimKutu.setAttribute('role', 'dialog');
    secimKutu.hidden = true;
    tuval.parentNode.appendChild(secimKutu);
    secimKutu.addEventListener('click', function (e) {
      var b = e.target.closest('.rh-secim__oge');
      if (!b) return;
      var klavye = e.detail === 0;
      secimKapat();
      sec(aktif, { m: b._m }, 'harita');
      if (klavye) aramalar[uc.varis ? 'varis' : 'kalkis'].focus();
    });
    secimKutu.addEventListener('keydown', function (e) {
      var ogeler = [].slice.call(secimKutu.querySelectorAll('.rh-secim__oge')), i = ogeler.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var n = ogeler.length, y = e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n;
        ogeler[y].focus();
      } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); ogeler[e.key === 'Home' ? 0 : ogeler.length - 1].focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); ogeler[(i + (e.shiftKey ? -1 : 1) + ogeler.length) % ogeler.length].focus(); }
    });
    document.addEventListener('pointerdown', function (e) {
      if (!secimKutu.hidden && !secimKutu.contains(e.target) && !(secimPin && secimPin.contains(e.target))) secimKapat();
    }, true);
  }
  function secimAc(pin, klavye) {
    var s = pin._s;
    ipucuGizle();
    secimPin = pin;
    secimKutu.innerHTML = '';
    secimKutu.setAttribute('aria-label', T.secimBaslik(s.ad));
    var bas = document.createElement('p');
    bas.className = 'rh-secim__bas';
    bas.textContent = T.secimBaslik(s.ad);
    secimKutu.appendChild(bas);
    s.m.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rh-secim__oge';
      b.innerHTML = '<span></span><b></b>';
      b.firstChild.textContent = m.ad;
      b.lastChild.textContent = MA.kodMetni(m);
      b._m = m;
      secimKutu.appendChild(b);
    });
    secimKutu.hidden = false;
    pin.setAttribute('aria-expanded', 'true');
    // Konum: pinin altında; sığmazsa üstünde, o da olmazsa yanında. Harita kutusunun dışına taşmaz.
    var kap = tuval.parentNode.getBoundingClientRect(), nr = pin.querySelector('.pin__nokta').getBoundingClientRect();
    var cx = nr.left + nr.width / 2 - kap.left, cy = nr.top + nr.height / 2 - kap.top;
    var W = secimKutu.offsetWidth, H = secimKutu.offsetHeight, P_ = 8, ara = 14, x, y;
    var sigdi = function (v) { return v >= P_ && v + H <= kap.height - P_; };
    if (sigdi(cy + ara)) { y = cy + ara; x = cx - W / 2; secimKutu.dataset.yon = 'alt'; }
    else if (sigdi(cy - ara - H)) { y = cy - ara - H; x = cx - W / 2; secimKutu.dataset.yon = 'ust'; }
    else {
      y = Math.min(Math.max(cy - H / 2, P_), Math.max(P_, kap.height - H - P_));
      x = cx + ara + W <= kap.width - P_ ? cx + ara : cx - ara - W;
      secimKutu.dataset.yon = 'yan';
    }
    x = Math.min(Math.max(x, P_), Math.max(P_, kap.width - W - P_));
    secimKutu.style.left = Math.round(x) + 'px';
    secimKutu.style.top = Math.round(y) + 'px';
    if (klavye) secimKutu.querySelector('.rh-secim__oge').focus();
  }
  function secimKapat(odakGeri) {
    if (!secimKutu || secimKutu.hidden) return false;
    secimKutu.hidden = true;
    if (secimPin) {
      secimPin.setAttribute('aria-expanded', 'false');
      if (odakGeri && secimPin.isConnected) secimPin.focus();
    }
    secimPin = null;
    return true;
  }
  function pinSec(pin, klavye) {
    if (pin._s.m.length > 1) {
      if (secimPin === pin && !secimKutu.hidden) secimKapat(klavye);
      else secimAc(pin, klavye);
      return true;
    }
    sec(aktif, { m: pin._s.m[0] }, 'harita');
    return false;
  }

  // ---------- Akış ----------
  function durum(m) { durumYazi.textContent = ''; setTimeout(function () { durumYazi.textContent = m; }, 30); }
  function ulkeAc(a2) {
    ipucuGizle();
    if (!sehirUlke[a2]) { durum(T.ulkeBos(ulkeAdi(a2))); vurgula(a2); return; }
    odak = a2;
    svg.classList.add('rh-svg--odak');
    isaretle();
    pinCiz();
    git(ulkeKutu(a2));
    durum(T.ulkeSec(ulkeAdi(a2)));
  }
  function dunyayaDon(sessiz) {
    // Ülkeden çıkarken rota görünümüne; rota görünümündeyken dünya görünümüne döner. Rota çizgisi ve seçimler yerinde kalır.
    if (!odak && sehri(uc.kalkis) && sehri(uc.varis)) genis = true;
    odak = null;
    svg.classList.remove('rh-svg--odak');
    isaretle();
    pinCiz();
    git(hedefKutu());
    if (!sessiz) durum(T.dunya);
  }
  function isaretle() {
    [].forEach.call(gUlke.childNodes, function (p) { p.classList.toggle('odak', p.getAttribute('data-a2') === odak); });
  }
  var vurguZaman = 0;
  function vurgula(a2) {
    var p = gUlke.querySelector('[data-a2="' + a2 + '"]');
    if (!p) return;
    p.classList.add('bos'); clearTimeout(vurguZaman);
    vurguZaman = setTimeout(function () { p.classList.remove('bos'); }, 900);
  }
  // Seçili ülkeler (kalkış ve varış) haritada vurgulu kalır
  function seciliUlkeler() {
    var a = sehri(uc.kalkis), b = sehri(uc.varis);
    [].forEach.call(gUlke.childNodes, function (p) {
      var k = p.getAttribute('data-a2');
      p.classList.toggle('secili', (!!a && a.u === k) || (!!b && b.u === k));
    });
  }
  function sec(k, u, kaynak) {
    uc[k] = u;
    genis = false;
    var diger = k === 'kalkis' ? 'varis' : 'kalkis';
    if (u && u.m && uc[diger] && uc[diger].m === u.m) uc[diger] = null;
    aktif = !uc.kalkis ? 'kalkis' : 'varis';
    odak = null;
    if (svg) { svg.classList.remove('rh-svg--odak'); isaretle(); }
    rotaYaz();
    aramaYaz();
    var hazir = sehri(uc.kalkis) && sehri(uc.varis);
    if (svg) {
      pinCiz();
      git(rotaKutu(), null, function () { if (hazir) rotaCiz(true); });
      if (!hazir) rotaCiz(false);
    }
    guncelle();
    if (u && u.serbest) durum(T.serbest(u.serbest));
    else if (uc.kalkis && uc.varis) durum(T.varisTamam(ad(uc.kalkis) + ' – ' + ad(uc.varis)));
    else if (uc.kalkis) durum(T.kalkisTamam(ad(uc.kalkis)));
    // Klavye akışı: kalkış seçilince varışa, varış seçilince tarih alanına geçilir
    if (kaynak === 'arama') {
      if (k === 'kalkis' && !uc.varis) aramalar.varis.focus();
      else if (uc.kalkis && uc.varis) { var t = document.getElementById('tarih-c'); if (t && !t.value) t.focus(); }
    }
  }
  function degistir() {
    var a = uc.kalkis; uc.kalkis = uc.varis; uc.varis = a;
    rotaYaz(); aramaYaz(); if (svg) { pinCiz(); rotaCiz(true); } guncelle();
    if (uc.kalkis && uc.varis) durum(T.varisTamam(ad(uc.kalkis) + ' – ' + ad(uc.varis)));
  }
  function sifirla(alanlar) {
    uc.kalkis = uc.varis = null; aktif = 'kalkis'; odak = null; genis = false;
    secimKapat(); ipucuGizle();
    // Bekleyen bir rota çizimi sıfırlamadan sonra geri gelmesin diye kendi (boş) bitiş işiyle dünyaya döner
    if (svg) { svg.classList.remove('rh-svg--odak'); isaretle(); pinCiz(); rotaCiz(false); git(dunyaKutu(), null, function () {}); }
    mAdimAyarla(1);
    if (alanlar !== false) rotaYaz();
    aramaYaz(); guncelle();
    durum(T.sifir);
  }
  function guncelle() {
    var a = uc.kalkis, b = uc.varis, adim = !a ? 'kalkis' : !b ? 'varis' : 'hazir';
    kok.setAttribute('data-durum', adim);
    kok.querySelectorAll('.rh__adimlar li').forEach(function (li) {
      var d = li.getAttribute('data-adim');
      if (d === adim) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      li.classList.toggle('tamam', (d === 'kalkis' && !!a) || (d === 'varis' && !!b));
    });
    degisBtn.disabled = !(a || b);
    sifirBtn.hidden = !(a || b);
    if (svg) seciliUlkeler();
    var sayisal = a && b && a.m && b.m && a.m !== b.m;
    if (sayisal) {
      var km = mesafe(a.m, b.m), nm = km / 1.852, sn = SINIF.filter(function (x) { return nm <= x.nm; })[0] || SINIF[3];
      // Önerilen sınıf yolcu sayısını da gözetir (sınıf kartlarındaki kabin aralıkları); 16'yı aşan grupta sınıf önerilmez
      var yEl = document.getElementById('yolcu'), pax = yEl ? parseInt(yEl.value, 10) : NaN;
      var oner = isNaN(pax) ? sn : SINIF.filter(function (x) { return x.nm >= sn.nm && pax <= x.yolcu; })[0] || null;
      var sa = nm / sn.kt + 0.5, dkTop = Math.round(sa * 4) * 15, saat = Math.floor(dkTop / 60), dk = dkTop % 60;
      var f = function (n) { return Math.round(n).toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US'); };
      ozet.km.textContent = '≈ ' + f(km) + ' km · ' + f(nm) + ' nm';
      ozet.sure.textContent = ('≈ ' + (saat ? saat + ' ' + T.sa + ' ' : '') + (dk ? dk + ' ' + T.dk : '')).trim();
      ozet.sinif.textContent = oner ? oner[dil] : '—';
      ozet.not.hidden = nm <= SINIF[3].nm;
      oneri = oner;
      sinifBtn.hidden = !oner; sinifBtn.disabled = false;
      sinifBtn.textContent = sinifBtn.getAttribute('data-metin') || sinifBtn.textContent;
    } else {
      ozet.km.textContent = ozet.sure.textContent = ozet.sinif.textContent = '—';
      ozet.not.hidden = true; oneri = null; sinifBtn.hidden = true;
    }
    kok.classList.toggle('rh--sayisal', !!sayisal);
    // Mobil akış: iki uç da seçilince "Devam" görünür; rota bozulursa 1. adıma dönülür
    var ikiUc = !!(a && b);
    devamBtn.hidden = !ikiUc;
    seciliYazi.textContent = ikiUc ? ad(a) + ' – ' + ad(b) : '';
    if (!ikiUc && mAdim === 2) mAdimAyarla(1);
  }
  function mAdimAyarla(n, odakla) {
    var degisti = mAdim !== n;
    mAdim = n;
    kok.setAttribute('data-madim', String(n));
    if (!degisti || !svg || !mobilSorgu.matches) return;
    // Harita yüksekliği değişti: rota yeni kadraja göre yeniden yerleşir
    requestAnimationFrame(function () {
      pinCiz();
      git(hedefKutu(), 0);
      if (sehri(uc.kalkis) && sehri(uc.varis)) rotaCiz(false);
    });
    if (odakla) {
      var hedef = n === 2 ? seciliKutu : aramalar.kalkis;
      kok.scrollIntoView({ block: 'start', behavior: az() ? 'auto' : 'smooth' });
      if (n === 2) seciliKutu.focus({ preventScroll: true });
      else if (hedef) hedef.focus({ preventScroll: true });
    }
  }

  // ---------- Rota alanları ile eşleme ----------
  // Gizli "route" alanı (entegre form) ve mobil paneldeki görünür rota alanı aynı metni taşır: "İstanbul · LTFM – Nice · LFMN"
  function rotaAlanlari() { return [].slice.call(document.querySelectorAll('input[name="route"]')); }
  function rotaYaz() {
    var metin = [ad(uc.kalkis), ad(uc.varis)].filter(Boolean).join(' – ');
    yaziyor = true;
    rotaAlanlari().forEach(function (i) { if (i.value !== metin) { i.value = metin; i.dispatchEvent(new Event('input', { bubbles: true })); } });
    yaziyor = false;
  }
  function aramaYaz() {
    ['kalkis', 'varis'].forEach(function (k) {
      var i = aramalar[k], v = ad(uc[k]);
      if (i.value !== v) i.value = v;
      i.setCustomValidity && i.setCustomValidity('');
    });
  }
  function coz(metin) { metin = String(metin || '').trim(); if (!metin) return null; var m = MA && MA.bul(metin); return m ? { m: m } : { serbest: metin }; }
  var rotaZaman = 0;
  function rotaOku(v, animasyon) {
    var p = String(v || '').split(/\s+[-–—>→]\s+|\s*[–—→]\s*|\s+(?:to|ile)\s+/i).map(function (x) { return x.trim(); }).filter(Boolean);
    uc.kalkis = coz(p[0]); uc.varis = coz(p[1]); aktif = !uc.kalkis ? 'kalkis' : 'varis'; genis = false;
    if (svg) {
      odak = null; svg.classList.remove('rh-svg--odak'); isaretle();
      pinCiz(); git(rotaKutu(), animasyon === false ? 0 : null, function () { rotaCiz(animasyon !== false); });
    }
    aramaYaz(); guncelle();
    yaziyor = true;
    rotaAlanlari().forEach(function (i) { if (i.value !== v && document.activeElement !== i) i.value = v; });
    yaziyor = false;
  }
  // Kalkış/Varış kutularındaki yazıyı (seçilmeden yazılmış olsa da) uçlara taşır
  function alanlardanOku(animasyon) {
    var degisti = false;
    ['kalkis', 'varis'].forEach(function (k) {
      var v = aramalar[k].value.trim();
      if (v === ad(uc[k])) return;
      uc[k] = coz(v); degisti = true;
    });
    if (!degisti) return;
    aktif = !uc.kalkis ? 'kalkis' : 'varis';
    genis = false;
    rotaYaz();
    if (svg) { odak = null; svg.classList.remove('rh-svg--odak'); isaretle(); pinCiz(); git(rotaKutu(), animasyon === false ? 0 : null, function () { rotaCiz(animasyon !== false); }); }
    guncelle();
  }
  document.addEventListener('input', function (e) {
    var i = e.target;
    if (yaziyor || !i.matches || !i.matches('input[name="route"]:not([type="hidden"])')) return;
    clearTimeout(rotaZaman);
    rotaZaman = setTimeout(function () { yukle().then(function () { rotaOku(i.value); }); }, 380);
  });
  // Yolcu sayısı değişince önerilen sınıf yenilenir
  var yolcuAlan = document.getElementById('yolcu');
  if (yolcuAlan) yolcuAlan.addEventListener('input', function () { if (uc.kalkis && uc.varis) guncelle(); });
  document.addEventListener('reset', function (e) {
    if (e.target === form || (e.target.matches && e.target.matches('.sheet__form[data-form="charter"]'))) setTimeout(function () { sifirla(e.target !== form ? false : undefined); }, 0);
  }, true);
  // Gönderimden hemen önce kutulardaki son yazı rotaya işlenir (site.js gönderimi belgede dinler; bu dinleyici formda, önce çalışır)
  if (form) form.addEventListener('submit', function () {
    if (MA && MA.veri.meydanlar.length) alanlardanOku(false);
    else { var r = document.getElementById('rota'); if (r) r.value = [aramalar.kalkis.value.trim(), aramalar.varis.value.trim()].filter(Boolean).join(' – '); }
  });

  // ---------- Kalkış / Varış kutuları (ortak otomatik doldurma) ----------
  ['kalkis', 'varis'].forEach(function (k) {
    var i = aramalar[k];
    i.addEventListener('focus', function () { yukle(); aktif = k; });
    i.addEventListener('change', function (e) { if (e.isTrusted && i.value.trim() !== ad(uc[k])) yukle().then(function () { var u = coz(i.value); sec(k, u, u && u.m ? 'arama' : null); }); });
    if (window.CWMeydan) window.CWMeydan.bagla(i, {
      mod: 'tek',
      sec: function (m) { sec(k, { m: m }, 'arama'); },
      enter: function (e) { e.preventDefault(); yukle().then(function () { var u = coz(i.value); if (u) sec(k, u, u.m ? 'arama' : null); }); }
    });
  });

  // ---------- Harita olayları ----------
  function ipucuGoster(e, baslik, alt) {
    ipucu.innerHTML = '<b></b>' + (alt ? '<span></span>' : '');
    ipucu.firstChild.textContent = baslik;
    if (alt) ipucu.lastChild.textContent = alt;
    ipucu.hidden = false;
    var r = tuval.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    var w = ipucu.offsetWidth, sag = x + 16 + w > r.width;
    ipucu.style.transform = 'translate(' + Math.round(sag ? x - w - 14 : x + 14) + 'px,' + Math.round(Math.max(4, y - 44)) + 'px)';
  }
  function ipucuGizle() { ipucu.hidden = true; }
  function pinAlt(s) { var m = s.m[0]; return MA.kodMetni(m) + (s.m.length > 1 ? ' +' + (s.m.length - 1) : ''); }
  var ustte = null;
  function olaylar() {
    svg.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var pin = e.target.closest('.pin'), hedef = pin ? null : e.target.closest('[data-a2]');
      if (pin) { if (!secimKutu.hidden) return; if (pin._m && !pin.classList.contains('pin--sec')) ipucuGoster(e, pin._m.ad, MA.kodMetni(pin._m)); else ipucuGoster(e, pin._s.ad, pinAlt(pin._s)); ustteYap(null); return; }
      if (!hedef) { ipucuGizle(); ustteYap(null); return; }
      var a2 = hedef.getAttribute('data-a2'), n = (sehirUlke[a2] || []).length;
      ustteYap(gUlke.querySelector('[data-a2="' + a2 + '"]'));
      ipucuGoster(e, ulkeAdi(a2), a2 === odak ? '' : n ? T.sehirler(n) : T.sehirYok);
    });
    svg.addEventListener('pointerleave', function () { ipucuGizle(); ustteYap(null); });
    svg.addEventListener('click', function (e) {
      if (mobilSorgu.matches) return; // mobilde harita yalnız gösterir; seçim Kalkış/Varış alanlarından
      var pin = e.target.closest('.pin--sec');
      if (pin) { pinSec(pin, e.detail === 0); return; }
      var hedef = e.target.closest('[data-a2]');
      if (!hedef) return;
      var a2 = hedef.getAttribute('data-a2');
      if (a2 === odak) return;
      ulkeAc(a2);
    });
    svg.addEventListener('keydown', function (e) {
      var pin = e.target.closest && e.target.closest('.pin--sec');
      if (pin && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!pinSec(pin, true)) aramalar[uc.varis ? 'varis' : 'kalkis'].focus(); }
    });
    svg.addEventListener('focusin', function (e) {
      var pin = e.target.closest && e.target.closest('.pin--sec');
      if (pin && secimKutu.hidden) { var r = pin.getBoundingClientRect(); ipucuGoster({ clientX: r.left + r.width / 2, clientY: r.top }, pin._s.ad, pinAlt(pin._s)); }
    });
    svg.addEventListener('focusout', ipucuGizle);
    dunyaBtn.addEventListener('click', function () { dunyayaDon(); });
    degisBtn.addEventListener('click', degistir);
    // Reset route: formun tamamı (uçuş türü, tarih, yolcu, iletişim, sınıf) ve harita en başa döner
    sifirBtn.addEventListener('click', function () {
      if (form) form.reset(); else sifirla();
      setTimeout(function () { aramalar.kalkis.focus({ preventScroll: true }); }, 30);
    });
    devamBtn.addEventListener('click', function () { mAdimAyarla(2, true); });
    duzenleBtn.addEventListener('click', function () { mAdimAyarla(1, true); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || document.body.classList.contains('sheet-acik')) return;
      if (secimKapat(true)) { e.preventDefault(); return; }
      if (odak || (!dunyaBtn.hidden && kok.contains(document.activeElement))) {
        var odaktaydi = gPin.contains(document.activeElement);
        dunyayaDon();
        if (odaktaydi) aramalar[aktif].focus();
      }
    });
    mobilSorgu.addEventListener && mobilSorgu.addEventListener('change', function () {
      // Mobilde harita etkileşimsiz: ülke yakınlaşması ve açık liste kapanır
      if (mobilSorgu.matches && odak) { odak = null; svg.classList.remove('rh-svg--odak'); isaretle(); }
      secimKapat(); ipucuGizle();
      pinCiz(); git(hedefKutu(), 0);
    });
  }
  function ustteYap(p) {
    if (ustte === p) return;
    if (ustte) ustte.classList.remove('ustte');
    ustte = p;
    if (p) p.classList.add('ustte');
  }

  // ---------- Sınıf önerisi ----------
  sinifBtn.setAttribute('data-metin', sinifBtn.textContent);
  sinifBtn.addEventListener('click', function () {
    if (!oneri || !window.CW || !window.CW.sinifSec) return;
    window.CW.sinifSec(oneri.en, oneri[dil], 'Private');
    sinifBtn.textContent = T.eklendiBtn;
    sinifBtn.disabled = true;
    durum(T.eklendi(oneri[dil]));
  });
})();
