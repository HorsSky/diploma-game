/*
 * Локализация. Исходные тексты игры написаны по-русски и обёрнуты в G.t('...'): перевод ищется по русской строке.
 * Словарь lang-xx.js задаёт G.i18nDict = { 'русская строка': 'перевод', ..., __plural: { 'день|дня|дней': ['day', 'days'] } }.
 * Пробелы по краям строки сохраняются от оригинала. Язык меняется перезагрузкой (G.setLang).
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const KEY = 'zero-to-oligarch.lang';
  G.LANGS = [
    { id: 'ru', name: 'Русский' },
    { id: 'uk', name: 'Українська' },
    { id: 'en', name: 'English' },
    { id: 'es', name: 'Español' },
    { id: 'zh', name: '中文' },
  ];
  G.lang = root.__lang || 'ru';
  const dict = G.i18nDict || {};
  const plural = dict.__plural || {};
  const CYR = /[А-Яа-яЁёІіЇїЄєҐґ]/;
  G.i18nMiss = new Set(); // строки без перевода (для проверки в тестах)

  G.t = function (s) {
    if (G.lang === 'ru' || typeof s !== 'string') return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const k = m[2];
    if (!k) return s;
    const v = dict[k];
    if (v === undefined) {
      if (CYR.test(k)) G.i18nMiss.add(k);
      return s;
    }
    return m[1] + v + m[3];
  };

  // Шаблон с подстановками: G.tf('Ты — самый богатый человек в {c}!', { c: 'Германии' })
  G.tf = function (tpl, vars) {
    return G.t(tpl).replace(/\{(\w+)\}/g, (all, k) => (vars && vars[k] !== undefined ? vars[k] : all));
  };

  const ruRule = (n, f) => {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return f[2];
    if (b > 1 && b < 5) return f[1];
    if (b === 1) return f[0];
    return f[2];
  };
  // Формы слова по числу: forms — три русские формы, для других языков берутся из словаря
  G.plural = function (n, forms) {
    if (G.lang === 'ru') return ruRule(n, forms);
    const tr = plural[forms.join('|')];
    if (!tr) { G.i18nMiss.add('plural:' + forms.join('|')); return ruRule(n, forms); }
    if (G.lang === 'uk') return ruRule(n, tr);
    if (G.lang === 'zh') return tr[0];
    return Math.abs(n) === 1 ? tr[0] : tr[1];
  };

  // Сокращения крупных чисел: млн, млрд, трлн, квадрлн
  const UNITS = {
    ru: [' млн', ' млрд', ' трлн', ' квадрлн'],
    uk: [' млн', ' млрд', ' трлн', ' квадрлн'],
    en: ['M', 'B', 'T', 'Qa'],
    es: [' M', ' mil M', ' B', ' mil B'],
    zh: ['百万', '十亿', '万亿', '千万亿'],
  };
  G.units = () => UNITS[G.lang] || UNITS.ru;

  G.setLang = function (id) {
    try { root.localStorage.setItem(KEY, id); } catch (e) {}
    root.location.reload();
  };

  // Заголовок страницы и подписи в index.html
  if (G.lang !== 'ru' && root.document) {
    root.document.title = G.t('От диплома до миллиона');
    const m = root.document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (m) m.setAttribute('content', G.t('Диплом → млн'));
    const nav = root.document.getElementById('nav');
    if (nav) nav.setAttribute('aria-label', G.t('Разделы'));
  }
})(typeof window !== 'undefined' ? window : globalThis);
