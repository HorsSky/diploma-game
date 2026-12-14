/* Выбор языка до загрузки игры: сохранённый в браузере или язык устройства. Подключает словарь lang-xx.js (для русского не нужен). */
(function () {
  'use strict';
  var KEY = 'zero-to-oligarch.lang';
  var ok = { ru: 1, uk: 1, en: 1, es: 1, zh: 1 };
  var l = null;
  try {
    var q = /[?&]lang=([a-z]{2})/.exec(window.location.search); // ?lang=en — удобно для проверки и ссылок
    if (q && ok[q[1]]) {
      window.localStorage.setItem(KEY, q[1]);
      // параметр нужен один раз: убираем из адреса, чтобы он не перебивал выбор в игре
      var rest = window.location.search.replace(/([?&])lang=[a-z]{2}&?/, '$1').replace(/[?&]$/, '');
      if (window.history && window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + rest + window.location.hash);
    }
    l = window.localStorage.getItem(KEY);
  } catch (e) {}
  if (!ok[l]) {
    var n = ((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase().slice(0, 2);
    l = ok[n] ? n : 'en';
  }
  window.__lang = l;
  document.documentElement.lang = l;
  if (l !== 'ru') document.write('<script src="lang-' + l + '.js"><\/script>');
})();
