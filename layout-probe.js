/* Измеритель раскладки: запускается внутри страницы (Playwright WebKit и нативный iOS WKWebView).
 * Возвращает числа и списки проблем для текущего экрана. Ничего не меняет на странице. */
(function (root) {
  'use strict';
  var INTERACTIVE = 'button, [data-act], [data-tab], [data-avatar], a[href], input:not([type=hidden]), select, textarea, .btn';

  function visible(e) {
    var r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    var cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) return false;
    for (var n = e; n && n !== document.body; n = n.parentElement) { if (n.hidden) return false; }
    return true;
  }
  function inHScroller(e) {
    for (var n = e.parentElement; n && n !== document.body; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1) return true;
    }
    return false;
  }
  function name(e) {
    var s = e.tagName.toLowerCase();
    if (e.id) s += '#' + e.id;
    else if (e.dataset && e.dataset.act) s += '[act=' + e.dataset.act + ']';
    else if (e.dataset && e.dataset.tab) s += '[tab=' + e.dataset.tab + ']';
    else if (e.className && typeof e.className === 'string') s += '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.');
    var t = (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    return t ? s + ' «' + t + '»' : s;
  }
  function safeArea() {
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(d);
    var cs = getComputedStyle(d);
    var r = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
    d.remove();
    return r;
  }

  function run() {
    var vw = innerWidth, vh = innerHeight;
    var out = { vw: vw, vh: vh, dpr: devicePixelRatio, safe: safeArea() };
    var de = document.documentElement;
    out.overflowX = de.scrollWidth > vw + 1;
    out.overflowY = (document.scrollingElement || de).scrollHeight > vh + 1;
    var scr = document.querySelector('#screen-game:not([hidden]), #screen-create:not([hidden])');
    var col = scr ? scr.getBoundingClientRect() : null;
    out.column = col ? { w: Math.round(col.width), ratio: +(col.width / vw).toFixed(2) } : null;
    function box(sel) {
      var e = document.querySelector(sel);
      if (!e || !visible(e)) return null;
      var r = e.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
    }
    out.hud = box('#hud'); out.nav = box('#nav');
    out.navInside = !out.nav || (out.nav.bottom <= vh + 1 && out.nav.top >= -1 && out.nav.left >= -1 && out.nav.right <= vw + 1);
    out.hudInside = !out.hud || (out.hud.top >= -1 && out.hud.left >= -1 && out.hud.right <= vw + 1);

    var els = [].slice.call(document.querySelectorAll(INTERACTIVE)).filter(visible);
    // вложенные элементы считаем один раз (по внешнему)
    els = els.filter(function (e) { return !els.some(function (o) { return o !== e && o.contains(e); }); });
    var small = [], tiny = [], off = [];
    els.forEach(function (e0) {
      // флажок/переключатель нажимается вместе со своей подписью: меряем всю строку
      var e = (e0.matches('input[type=checkbox], input[type=radio]') && e0.closest('label')) || e0;
      var r = e.getBoundingClientRect();
      var m = Math.min(r.width, r.height);
      if (m < 44) small.push({ el: name(e), w: Math.round(r.width), h: Math.round(r.height) });
      if (m < 28 && !e.classList.contains('linkbtn')) tiny.push({ el: name(e), w: Math.round(r.width), h: Math.round(r.height) });
      if ((r.right > vw + 1 || r.left < -1) && !inHScroller(e)) off.push({ el: name(e), left: Math.round(r.left), right: Math.round(r.right) });
    });
    out.targets = els.length;
    out.small = small; out.tiny = tiny; out.offscreen = off;

    // поля ввода: меньше 16 px — Safari на iPhone приближает страницу при фокусе
    var inputs = [].slice.call(document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')).filter(visible);
    out.smallFont = inputs.map(function (e) { return { el: name(e), px: parseFloat(getComputedStyle(e).fontSize) }; }).filter(function (x) { return x.px < 16; });

    // нижние элементы не заходят под «полоску домой», верхние — под вырез/Dynamic Island
    var s = out.safe;
    out.underTop = s.top > 0 && out.hud && out.hud.top < 0;

    // всплывающее окно (если открыто)
    var sh = document.querySelector('.sheet');
    if (sh && visible(sh)) {
      var r2 = sh.getBoundingClientRect();
      out.sheet = { w: Math.round(r2.width), h: Math.round(r2.height), l: Math.round(r2.left), r: Math.round(r2.right), t: Math.round(r2.top), b: Math.round(r2.bottom), vh: vh, vw: vw, inside: r2.left >= -1 && r2.right <= vw + 1 && r2.top >= -1 && r2.bottom <= vh + 1 };
    }
    // текст без NaN
    var m = document.body.innerText.match(/NaN|undefined|Infinity|\[object/);
    out.badText = m ? m[0] : '';
    return out;
  }
  root.LayoutProbe = { run: run };
})(typeof window !== 'undefined' ? window : globalThis);
