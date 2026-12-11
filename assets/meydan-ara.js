/* v16 · Ortak meydan otomatik doldurma (K79). Dış kütüphane ve dış istek yok.
   Veri: assets/meydanlar.json (üreteç: araclar/charter-harita-uret.js; OurAirports ile doğrulanmış, elle seçilmiş şehir ve meydanlar).
   Bağlanan alanlar: yakıt formlarındaki meydan alanı (name="airport"), charter formlarındaki rota alanı (name="route"; iki parçalı)
   ve charter haritasının Kalkış/Varış kutuları (charter-map.js bağlar).
   Liste: "Şehir, Ülke — Havalimanı Adı" + sağda "ICAO / IATA". Seçilince alana kısa biçim yazılır: "İstanbul · LTBA".
   Listede olmayan yer yazılabilir; serbest metin engellenmez. Klavye: ↑ ↓ Enter Esc; ARIA combobox + listbox. */
(function () {
  'use strict';
  if (!window.fetch) return;
  var betik = document.currentScript;
  var taban = betik ? betik.src : location.href;
  var surum = (/[?&]v=[^&#]+/.exec(taban) || [''])[0].replace(/^&/, '?'); // önbellek tazeleme: betikle aynı sürüm
  var dil = document.documentElement.lang === 'tr' ? 'tr' : 'en';
  var AYRAC = ' – ';
  var T = {
    en: { liste: 'Airport suggestions', yok: 'No match. Use it as typed; the team will check it.', ipucu: 'City, airport, ICAO or IATA' },
    tr: { liste: 'Havalimanı önerileri', yok: 'Eşleşme yok. Yazdığınız gibi gönderebilirsiniz; ekip kontrol eder.', ipucu: 'Şehir, havalimanı, ICAO veya IATA' }
  }[dil];
  var ULKE = { HK: { en: 'Hong Kong', tr: 'Hong Kong' }, MO: { en: 'Macau', tr: 'Makao' }, XK: { en: 'Kosovo', tr: 'Kosova' } };

  function sade(s) {
    return String(s || '').replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  var bolgeAd = null, bolgeAdEn = null;
  try { bolgeAd = new Intl.DisplayNames([dil], { type: 'region' }); bolgeAdEn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (x) {}
  function ulkeAdi(a2, d) {
    d = d || dil;
    if (ULKE[a2]) return ULKE[a2][d];
    var n = null;
    try { n = (d === dil ? bolgeAd : bolgeAdEn).of(a2); } catch (x) {}
    return n && n !== a2 ? n : a2;
  }

  // ---------- Veri ----------
  var V = { sehirler: [], meydanlar: [], kod: {} };
  var yukleniyor = null;
  // Veri: sunucuda JSON (fetch); dosyadan açılınca (file://) ya da fetch olmazsa aynı verinin .js kopyası betik olarak yüklenir
  function betikle(ad) {
    return new Promise(function (ok, hata) {
      var D = window.CWVeri = window.CWVeri || {};
      if (D[ad]) return ok(D[ad]);
      var b = document.createElement('script');
      b.src = new URL(ad + '.js', taban).href + surum;
      b.onload = function () { if (D[ad]) ok(D[ad]); else hata(new Error(ad)); };
      b.onerror = function () { hata(new Error(ad)); };
      document.head.appendChild(b);
    });
  }
  function veriAl(ad) {
    if (location.protocol === 'file:') return betikle(ad);
    return fetch(new URL(ad + '.json', taban).href + surum)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function () { return betikle(ad); });
  }
  function yukle() {
    if (yukleniyor) return yukleniyor;
    yukleniyor = veriAl('meydanlar')
      .then(kur)
      .catch(function (e) { yukleniyor = null; throw e; });
    return yukleniyor;
  }
  function kur(j) {
    j.s.forEach(function (a) {
      // a[6]: "tr"/"en" = yalnız o dilde; "harita-tr" = aramada iki dilde, haritada nokta yalnız TR'de (ör. Ercan)
      var yalniz = a[6] || '';
      if ((yalniz === 'tr' || yalniz === 'en') && yalniz !== dil) return;
      var s = { u: a[0], en: a[1], tr: a[2], x: a[3], y: a[4], diger: a[5], m: [] };
      s.haritaGizli = yalniz.indexOf('harita-') === 0 && yalniz.slice(7) !== dil;
      s.ad = dil === 'tr' ? s.tr : s.en;
      var ua = a[8] ? String(a[8]).split('|') : null; // ülke görünen adı: "TR|EN" ya da tek ad
      s.ulkeAd = ua ? (dil === 'tr' ? ua[0] : (ua[1] || ua[0])) : ulkeAdi(s.u);
      var ulkeAnahtar = [sade(s.ulkeAd), sade(ulkeAdi(s.u, 'en'))].concat(ua ? ua.map(sade) : []);
      var sehirAnahtar = [sade(s.en), sade(s.tr)], digerAnahtar = s.diger.map(sade);
      a[7].forEach(function (b, i) {
        var m = { icao: b[0], iata: b[1], en: b[2], tr: b[3], la: b[4], lo: b[5], s: s, sira: i };
        m.ad = dil === 'tr' ? m.tr : m.en;
        m.k = { kod: [sade(m.icao), sade(m.iata)], sehir: sehirAnahtar, diger: digerAnahtar, ad: [sade(m.en), sade(m.tr)], ulke: ulkeAnahtar };
        s.m.push(m); V.meydanlar.push(m);
        V.kod[m.icao] = m; if (m.iata && !V.kod[m.iata]) V.kod[m.iata] = m;
      });
      s.la = s.m[0].la; s.lo = s.m[0].lo;
      V.sehirler.push(s);
    });
    return V;
  }

  // Seçim metni (forma yazılan): "İstanbul · LTBA"
  function metin(m) { return m ? m.s.ad + ' · ' + m.icao : ''; }
  function kodMetni(m) { return m.icao + (m.iata ? ' / ' + m.iata : ''); }
  // Yazılı metinden meydan: "İstanbul · LTBA", "LTBA", "ISL", "İstanbul (IST)", "Istanbul", "Londra" …
  function bul(q) {
    q = String(q || '').trim();
    if (!q) return null;
    var k = /(?:·|\(|\/)\s*([A-Za-z0-9]{3,4})\s*\)?\s*$/.exec(q) || /^([A-Za-z0-9]{3,4})(?:\s*\/\s*[A-Za-z0-9]{3})?$/.exec(q);
    if (k && V.kod[k[1].toUpperCase()]) return V.kod[k[1].toUpperCase()];
    var n = sade(q.replace(/\s*[·(].*$/, ''));
    if (!n) return null;
    var i, s;
    for (i = 0; i < V.sehirler.length; i++) { s = V.sehirler[i]; if (sade(s.en) === n || sade(s.tr) === n) return s.m[0]; }
    for (i = 0; i < V.meydanlar.length; i++) { var m = V.meydanlar[i]; if (m.k.ad.indexOf(n) > -1) return m; }
    for (i = 0; i < V.sehirler.length; i++) { s = V.sehirler[i]; if (s.diger.some(function (d) { return sade(d) === n; })) return s.m[0]; }
    return null;
  }
  // Arama: kod tam eşleşmesi > şehir adı başı > diğer adlar > havalimanı adı (kelime başı) > ülke > içerir
  function ara(q, sinir) {
    var n = sade(q);
    if (!n) return [];
    var bas = function (a) { return a.indexOf(n) === 0; };
    var kelime = function (a) { return a.indexOf(n) === 0 || a.indexOf(' ' + n) > -1; };
    var sonuc = [];
    V.meydanlar.forEach(function (m) {
      var k = m.k, p = 0;
      if (k.kod[0] === n || k.kod[1] === n) p = 100;
      else if (k.sehir.some(bas)) p = 80;
      else if (n.length > 1 && k.kod.some(bas)) p = 70;
      else if (k.diger.some(bas)) p = 62;
      else if (n.length > 2 && k.ad.some(kelime)) p = 55;
      else if (n.length > 2 && k.ulke.some(kelime)) p = 40;
      else if (n.length > 3 && (k.sehir.concat(k.diger).some(function (a) { return a.indexOf(n) > -1; }))) p = 25;
      // v17: meydanın kendi adı eşleşiyorsa (ör. "Farnborough", "Teterboro") şehrin diğer adlarından gelen eşleşmenin önüne geçer
      if (p && p < 66 && n.length > 2 && k.ad.some(kelime)) p = 66;
      if (p) sonuc.push([p - m.sira * 0.5, m]);
    });
    return sonuc.sort(function (a, b) { return b[0] - a[0]; }).slice(0, sinir || 8).map(function (x) { return x[1]; });
  }

  // ---------- Combobox ----------
  var sayac = 0, vv = window.visualViewport;
  function kirpan(el) {
    for (var e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      if (getComputedStyle(e).overflowX !== 'visible') return e;
    }
    return null;
  }
  function bagla(input, ayar) {
    if (!input || input._meydan) return;
    ayar = ayar || {};
    var rota = ayar.mod === 'rota';
    var id = 'ma-' + (++sayac);
    var kap = input.parentElement;
    kap.classList.add('ma-kap');
    var liste = document.createElement('ul');
    liste.className = 'ma-liste';
    liste.id = id;
    liste.setAttribute('role', 'listbox');
    liste.setAttribute('aria-label', T.liste);
    liste.hidden = true;
    input.insertAdjacentElement('afterend', liste);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', id);
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input._meydan = true;
    var secenek = [], etkin = -1, yaziyor = false;

    // Rota alanında yalnız imlecin bulunduğu parça aranır ("İstanbul · LTFM – ni" → "ni")
    function parca() {
      var v = input.value;
      if (!rota) return { bas: '', q: v, son: '' };
      var i = v.lastIndexOf(AYRAC.trim()), j = Math.max(v.lastIndexOf(' - '), v.lastIndexOf('→'), v.lastIndexOf('>'));
      var k = Math.max(i, j);
      if (k < 0) return { bas: '', q: v, son: '' };
      return { bas: v.slice(0, k).replace(/\s+$/, ''), q: v.slice(k + 1).replace(/^[-\s]+/, ''), son: '' };
    }
    function kapat() {
      liste.hidden = true; etkin = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function yerlestir() {
      if (liste.hidden) return;
      var r = input.getBoundingClientRect();
      var yuk = vv ? vv.height + vv.offsetTop : window.innerHeight, ust = vv ? vv.offsetTop : 0;
      var alt = yuk - r.bottom - 10, yukari = r.top - ust - 10;
      var yukariAc = alt < 190 && yukari > alt;
      liste.classList.toggle('ma-liste--ust', yukariAc);
      liste.style.maxHeight = Math.max(120, Math.min(340, yukariAc ? yukari : alt)) + 'px';
      // Yatay: liste, kırpan kapsayıcının (ya da ekranın) dışına taşmasın
      liste.style.left = '0px';
      var k = kirpan(kap), kr = kap.getBoundingClientRect(), w = liste.offsetWidth;
      var sb = k ? k.getBoundingClientRect() : { left: 0, right: document.documentElement.clientWidth };
      var dx = Math.min(0, sb.right - 8 - (kr.left + w));
      dx = Math.max(dx, sb.left + 8 - kr.left);
      liste.style.left = dx + 'px';
    }
    function ac(sonuc, bosMetin) {
      secenek = sonuc; etkin = -1;
      liste.innerHTML = '';
      sonuc.forEach(function (m, n) {
        var li = document.createElement('li');
        li.id = id + '-' + n;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.innerHTML = '<span class="ma-liste__ad"><b></b><span></span></span><span class="ma-liste__kod"></span>';
        li.querySelector('b').textContent = m.s.ad + ', ' + m.s.ulkeAd;
        li.querySelector('.ma-liste__ad span').textContent = m.ad;
        li.querySelector('.ma-liste__kod').textContent = kodMetni(m);
        li.setAttribute('aria-label', m.s.ad + ', ' + m.s.ulkeAd + ', ' + m.ad + ', ' + kodMetni(m));
        liste.appendChild(li);
      });
      if (!sonuc.length && bosMetin) {
        var b = document.createElement('li'); b.className = 'ma-liste__bos'; b.setAttribute('aria-disabled', 'true'); b.textContent = T.yok; liste.appendChild(b);
      }
      liste.hidden = !liste.childNodes.length;
      input.setAttribute('aria-expanded', String(!liste.hidden));
      input.removeAttribute('aria-activedescendant');
      yerlestir();
    }
    function guncelle() {
      var p = parca();
      if (!p.q.trim() || (rota && /·\s*[A-Z0-9]{3,4}\s*$/.test(p.q))) { kapat(); return; }
      yukle().then(function () { if (document.activeElement === input) ac(ara(p.q), p.q.trim().length > 2); });
    }
    function sec(m) {
      var p = parca(), deger;
      if (rota) {
        var ilk = !p.bas;
        deger = (p.bas ? p.bas + AYRAC : '') + metin(m) + (ilk ? AYRAC : '');
      } else deger = metin(m);
      yaziyor = true;
      input.value = deger;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      yaziyor = false;
      kapat();
      if (rota) { var u = input.value.length; try { input.setSelectionRange(u, u); } catch (x) {} }
      if (ayar.sec) ayar.sec(m, input);
    }
    function isaretle(n) {
      var o = liste.querySelectorAll('[role="option"]');
      if (!o.length) return;
      etkin = (n + o.length) % o.length;
      [].forEach.call(o, function (x, j) { x.setAttribute('aria-selected', String(j === etkin)); });
      input.setAttribute('aria-activedescendant', o[etkin].id);
      o[etkin].scrollIntoView({ block: 'nearest' });
    }
    input.addEventListener('focus', function () { yukle().catch(function () {}); });
    input.addEventListener('input', function () { if (!yaziyor) guncelle(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (liste.hidden) { guncelle(); return; }
        e.preventDefault();
        isaretle(e.key === 'ArrowDown' ? etkin + 1 : (etkin < 0 ? -1 : etkin - 1));
      } else if (e.key === 'Enter') {
        if (liste.hidden) { if (ayar.enter) ayar.enter(e); return; }
        if (etkin > -1) { e.preventDefault(); sec(secenek[etkin]); }
        else if (secenek.length === 1 || (secenek[0] && bul(parca().q) === secenek[0])) { e.preventDefault(); sec(secenek[0]); }
        else { kapat(); if (ayar.enter) ayar.enter(e); }
      } else if (e.key === 'Escape') {
        if (!liste.hidden) { e.preventDefault(); e.stopPropagation(); kapat(); }
      } else if (e.key === 'Tab') kapat();
    });
    input.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== input) kapat(); }, 150); });
    liste.addEventListener('mousedown', function (e) { e.preventDefault(); });
    liste.addEventListener('click', function (e) {
      var li = e.target.closest('[role="option"]');
      if (!li) return;
      sec(secenek[+li.id.split('-').pop()]);
      // Seçim sonrası odak başka alana taşındıysa (ör. kalkış → varış) geri alınmaz
      var ae = document.activeElement;
      if (!ae || ae === document.body || ae === input || liste.contains(ae)) input.focus({ preventScroll: true });
    });
    if (vv) vv.addEventListener('resize', yerlestir);
    window.addEventListener('resize', yerlestir);
    window.addEventListener('scroll', yerlestir, { passive: true });
    return { kapat: kapat };
  }

  // Eski biçimde dolu meydan alanı ("LTAI / AYT", başka sayfadan ?airport= ile gelen) yeni biçime çevrilir
  function duzelt(i) {
    var v = i.value.trim();
    if (!/^[A-Za-z]{4}(?: \/ [A-Za-z]{3})?$/.test(v)) return;
    yukle().then(function () { var m = V.kod[v.slice(0, 4).toUpperCase()]; if (m && i.value.trim() === v) { i.value = metin(m); i.dispatchEvent(new Event('input', { bubbles: true })); } }).catch(function () {});
  }

  window.CWMeydan = { veriAl: veriAl, yukle: yukle, ara: ara, bul: bul, metin: metin, kodMetni: kodMetni, bagla: bagla, duzelt: duzelt, ulkeAdi: ulkeAdi, sade: sade, veri: V, AYRAC: AYRAC };

  function hepsiniBagla() {
    [].forEach.call(document.querySelectorAll('input[name="airport"]'), function (i) { bagla(i, { mod: 'tek' }); duzelt(i); });
    [].forEach.call(document.querySelectorAll('input[name="route"]:not([type="hidden"])'), function (i) { bagla(i, { mod: 'rota' }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hepsiniBagla); else hepsiniBagla();
})();
