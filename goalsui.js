/* Вкладка «Цели»: ветки опыта, ежедневные миссии, цепочки миссий и достижения.
   Подключается к ui.js через G.ui.kit, G.ui.handlers и G.ui.afterRefresh. */
(function (root) {
  'use strict';
  const G = root.Game;
  const C = () => G.CONFIG;
  const L = G.logic;
  const U = G.util;
  const esc = U.esc;
  const money = U.money;
  const kit = G.ui.kit;
  const store = () => kit.store();
  const toast = G.ui.toast;
  const doc = root.document;

  const SUBS = [
    { id: 'missions', name: G.t('Миссии') },
    { id: 'ach', name: G.t('Достижения') },
  ];
  let sub = 'missions';

  const big = (c) => (Math.abs(c) >= 1e8 ? U.compact(c) : money(c, { round: true }));
  const branchOf = (id) => C().goals.branches.find((b) => b.id === id);
  const val = (it, v) => (it.money ? big(v) : L.goalNum(v));
  const xpWord = (n) => n + ' ' + U.plural(n, ['очко', 'очка', 'очков']) + G.t(' опыта');

  // ---------- Ветки опыта ----------
  function branchesMarkup(v) {
    return (
      '<div class="gb-grid">' +
      v.branches.map((b) =>
        '<button type="button" class="gb" data-act="goal-branch" data-id="' + b.id + '" aria-label="' + esc(b.name) + G.t(': уровень ') + b.level + '">' +
        '<span class="gb-ico">' + G.pic(b.icon, 40) + G.t('</span><span class="gb-text"><b class="gb-lvl">Уровень ') + b.level + '</b><small>' + esc(b.rank) + '</small></span>' +
        '<b class="gb-name">' + esc(b.name) + '</b>' +
        '<span class="bar small"><span class="fill money" style="width:' + b.pct + '%"></span></span>' +
        '<small class="gb-xp num">' + (b.max ? G.t('Максимум') : b.xp + ' / ' + b.next + G.t(' опыта')) + '</small>' +
        '</button>'
      ).join('') +
      '</div>'
    );
  }

  function branchSheet(id) {
    const s = store().get();
    const v = L.goalsView(s);
    const b = v.branches.find((x) => x.id === id);
    const lv = C().goals.levels;
    const rows = lv.map((from, i) => {
      const n = i + 1;
      const cls = n === b.level ? ' class="now"' : n < b.level ? ' class="past"' : '';
      return '<li' + cls + G.t('><span>Ур. ') + n + ' · ' + esc(L.goalRank(n)) + '</span><b class="num">' + (n === 1 ? G.t('старт') : from + G.t(' опыта · ') + big(L.goalLevelBonus(n))) + '</b></li>';
    }).join('');
    kit.openModal({
      title: b.name,
      body:
        '<p class="lead-sm">' + esc(b.blurb) + G.t('. Опыт даёт выполнение миссий и достижений этой ветки.</p><ul class="ledger lvl-list">') + rows + G.t('</ul><p class="hint">За каждый новый уровень сразу выдаётся денежный бонус. Сумма уровней всех веток поднимает доход за тап: сейчас +') + (L.goalIncome(s) * 100).toFixed(1).replace(/\.0$/, '') + '%.</p>',
      actions: [{ label: G.t('Понятно'), kind: 'primary' }],
    });
  }

  // ---------- Карточки целей ----------
  function goalCard(it, o) {
    o = o || {};
    const b = branchOf(it.branch);
    const pct = it.target ? Math.min(100, Math.round((it.value / it.target) * 100)) : 0;
    const tier = it.tiers ? G.t(' <span class="stars" aria-label="Ступень ') + it.tier + G.t(' из ') + it.tiers + '">' + '★'.repeat(it.tier - 1) + '☆'.repeat(it.tiers - it.tier + 1) + '</span>' : '';
    const act = it.claimed
      ? G.t('<span class="badge soft">Получено</span>')
      : it.done
        ? '<button type="button" class="btn primary small" data-act="goal-claim" data-id="' + it.id + G.t('">Забрать</button>')
        : '<span class="badge soft">' + pct + '%</span>';
    return (
      '<article class="goal' + (it.done && !it.claimed ? ' is-ready' : '') + (it.claimed ? ' is-claimed' : '') + '" data-goal="' + it.id + '">' +
      '<div class="goal-ico">' + G.pic(b.icon, 44) + '</div>' +
      '<div class="goal-main"><div class="goal-head"><h3>' + esc(it.title) + tier + '</h3></div>' +
      '<p>' + esc(it.text) + '</p></div>' +
      '<div class="goal-prog"><span class="bar small" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span class="fill money" style="width:' + pct + '%"></span></span>' +
      '<b class="num">' + val(it, Math.min(it.value, it.target)) + ' / ' + val(it, it.target) + '</b></div>' +
      '<div class="goal-rew"><span class="chip pos">+' + big(it.reward) + '</span><span class="chip xp">+' + xpWord(it.xp) + ' · ' + esc(b.name) + '</span>' + act + '</div>' +
      '</article>'
    );
  }

  function missionsMarkup(v) {
    const daily = v.daily.length ? v.daily.map((it) => goalCard(it)).join('') : G.t('<p class="hint">На сегодня миссий нет.</p>');
    const story = v.story.map((x) => {
      if (x.item) return goalCard(x.item, { chain: x });
      const b = branchOf(x.branch);
      return '<article class="goal is-claimed"><div class="goal-ico">' + G.pic(b.icon, 44) + '</div><div class="goal-main"><div class="goal-head"><h3>' + esc(b.name) + G.t('</h3></div><p>Все миссии цепочки выполнены. Продолжай копить опыт в достижениях.</p></div></article>');
    });
    const chainNote = G.t('<p class="hint">Цепочки: в каждой ветке открыта одна миссия, следующая появится после награды. Выполнено: ') +
      v.story.map((x) => esc(branchOf(x.branch).name) + ' ' + x.doneCount + '/' + x.total).join(', ') + '.</p>';
    return (
      G.t('<h3 class="section">Сегодня</h3><div class="goal-list">') + daily + G.t('</div><p class="hint">Ежедневные миссии обновляются утром. Награда считается от заработка за полный день, поэтому остаётся заметной на любой должности.</p><h3 class="section">Цепочки миссий</h3><div class="goal-list">') + story.join('') + '</div>' + chainNote
    );
  }

  function achMarkup(v) {
    const open = v.ach.filter((x) => x.item);
    const done = v.ach.filter((x) => !x.item);
    const rank = (x) => (x.item.done && !x.item.claimed ? -1 : -(x.item.value / x.item.target));
    open.sort((a, b) => rank(a) - rank(b));
    const list = open.map((x) => goalCard(x.item)).join('');
    const total = v.ach.reduce((a, x) => a + x.total, 0);
    const got = v.ach.reduce((a, x) => a + x.doneCount, 0);
    return (
      G.t('<p class="hint first">Получено ступеней: ') + got + G.t(' из ') + total + G.t('. Каждое достижение состоит из нескольких ступеней, новая открывается после награды.</p><div class="goal-list">') + list + '</div>' +
      (done.length ? G.t('<p class="hint">Пройдено полностью: ') + done.map((x) => esc(x.title)).join(', ') + '.</p>' : '')
    );
  }

  G.ui.goalsMarkup = function (s) {
    const v = L.goalsView(s);
    const banner = v.ready
      ? G.t('<section class="card goal-all"><div><div class="eyebrow">Награды ждут</div><div class="big num">') + v.ready + G.t('</div></div><button type="button" class="btn primary" data-act="goal-all">Забрать всё</button></section>')
      : '';
    const tabs =
      '<div class="subtabs" role="tablist">' +
      SUBS.map((x) => '<button class="subtab' + (x.id === sub ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (x.id === sub) + '" data-act="gsub" data-sub="' + x.id + '">' + x.name + '</button>').join('') +
      '</div>';
    return banner + branchesMarkup(v) + tabs + (sub === 'missions' ? missionsMarkup(v) : achMarkup(v));
  };

  // ---------- Награды ----------
  function showLevelUps(ups) {
    if (!ups.length) return;
    G.audio.play('levelup');
    kit.confetti(60);
    const rows = ups.map((u) => '<li><span>' + esc(branchOf(u.branch).name) + G.t(': уровень ') + u.level + ' · ' + esc(u.rank) + '</span><b class="num pos">+' + big(u.bonus) + '</b></li>').join('');
    kit.openModal({
      title: ups.length > 1 ? G.t('Новые уровни!') : G.t('Новый уровень!'),
      body: '<ul class="ledger">' + rows + G.t('</ul><p class="hint">Бонус уже на счёте. Чем выше уровни, тем больше доход за тап.</p>'),
      actions: [{ label: G.t('Отлично'), kind: 'primary' }],
    });
  }

  Object.assign(G.ui.handlers, {
    gsub: (el) => { sub = el.dataset.sub; G.ui.refresh(); },
    'goal-branch': (el) => branchSheet(el.dataset.id),
    'goal-claim': (el) => {
      const r = store().dispatch('claimGoal', el.dataset.id);
      if (!r.ok) { G.audio.play('error'); kit.shake(el); return; }
      G.audio.play('buy');
      toast(G.t('Награда ') + big(r.reward) + G.t(' и ') + xpWord(r.xp) + ' (' + branchOf(r.item.branch).name + ')');
      showLevelUps(r.levelUps);
    },
    'goal-all': (el) => {
      const r = store().dispatch('claimAllGoals');
      if (!r.ok) { G.audio.play('error'); kit.shake(el); return; }
      G.audio.play('buy');
      toast(G.tf('Забрано наград: {n} на {a} и {x}', { n: r.count, a: big(r.gained), x: xpWord(r.xp) }));
      showLevelUps(r.levelUps);
    },
  });

  // ---------- Значок на вкладке и уведомления о готовых целях ----------
  let primed = false;
  let seen = {};
  G.ui.afterRefresh = function (s) {
    if (!s || !s.goals) return;
    const v = L.goalsView(s);
    const dot = doc.querySelector('#nav .tab[data-tab="goals"]');
    if (dot) {
      dot.classList.toggle('has-ready', v.ready > 0);
      const badge = dot.querySelector('.tab-dot');
      if (badge) badge.textContent = v.ready > 9 ? '9+' : String(v.ready || '');
    }
    const now = {};
    v.readyIds.forEach((id) => { now[id] = 1; });
    if (primed) {
      const fresh = v.readyIds.filter((id) => !seen[id]);
      if (fresh.length) {
        const all = v.daily.concat(v.story.map((x) => x.item), v.ach.map((x) => x.item)).filter(Boolean);
        const it = all.find((x) => x.id === fresh[0]);
        G.audio.play('levelup');
        toast((it.kind === 'ach' ? G.t('Достижение: ') : G.t('Миссия выполнена: ')) + it.title + G.t('. Забери награду во вкладке «Цели».'));
      }
    }
    seen = now;
    primed = true;
  };
  const showGame0 = G.ui.showGame;
  G.ui.showGame = function () { primed = false; seen = {}; sub = 'missions'; return showGame0.apply(this, arguments); };
})(typeof window !== 'undefined' ? window : globalThis);
