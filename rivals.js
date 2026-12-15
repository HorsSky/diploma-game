/*
 * Соперники: десять богачей страны и рейтинг. Победа: первое место в списке (winWorth = 0, порога суммы нет).
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = G.logic;
  const C = () => G.CONFIG;

  // Состояние соперников на день day: детерминированная кривая роста без случайных колебаний (для новой игры и старых сохранений)
  L.initRivals = (day) => C().rivals.map((r) => ({ id: r.id, worth: Math.round(r.start * Math.exp(r.growth * (day || 0))) }));

  function gauss(rnd) {
    const u = Math.max(1e-9, rnd());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
  }

  // Новый день: дрейф плюс случайный шаг. Состояние не падает ниже нуля.
  L.stepRivals = function (list, rnd) {
    return list.map((x) => {
      const d = C().rivals.find((r) => r.id === x.id);
      if (!d) return x;
      const step = d.growth - 0.5 * d.sigma * d.sigma + d.sigma * gauss(rnd);
      return { id: x.id, worth: Math.max(1, Math.round(x.worth * Math.exp(step))) };
    });
  };

  // Список для таблицы лидеров: игрок и соперники по убыванию капитала
  L.leaderboard = function (s) {
    const rows = (s.rivals || []).map((x) => {
      const d = C().rivals.find((r) => r.id === x.id);
      return { id: x.id, name: d ? d.name : x.id, title: d ? d.title : '', worth: x.worth, you: false };
    });
    rows.push({ id: 'you', name: s.player ? s.player.name : G.t('Ты'), title: G.t('Это ты'), worth: L.netWorth(s), you: true });
    rows.sort((a, b) => b.worth - a.worth);
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
  };
  L.rankOf = (s) => L.leaderboard(s).find((r) => r.you).rank;
  // Капитал самого богатого соперника: именно его нужно обогнать
  L.topRival = (s) => (s.rivals || []).reduce((m, x) => Math.max(m, x.worth), 0);
  L.wonNow = (s) => L.netWorth(s) >= C().winWorth && L.rankOf(s) === 1;
})(typeof window !== 'undefined' ? window : globalThis);
