/*
 * Цели: ежедневные миссии, цепочки миссий и достижения. За них дают деньги и очки опыта в четырёх ветках:
 * Финансы, Экономика, Предпринимательство, Карьера. Уровень ветки даёт разовый бонус деньгами,
 * а сумма уровней всех веток слегка поднимает доход за тап.
 *
 * Как менять баланс: всё в CONFIG.goals ниже. Деньги пишутся в евро через E(...), опыт обычными числами.
 * Награда за ежедневную миссию считается от дневного заработка, поэтому она остаётся заметной на любой должности.
 * Прогресс считается из состояния игры и счётчиков s.goals.counters, награды забирает игрок кнопкой.
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = G.logic;
  const U = G.util;
  const C = () => G.CONFIG;
  const E = (euros) => Math.round(euros * 100);
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); // 10 000 без валюты
  L.goalNum = num;
  const roundEuro = (c) => Math.max(100, Math.round(c / 100) * 100); // награда не меньше евро

  const BRANCHES = [
    { id: 'fin', name: G.t('Финансы'), icon: 'g_fin', blurb: G.t('Вклады, кредиты, накопления') },
    { id: 'eco', name: G.t('Экономика'), icon: 'g_eco', blurb: G.t('Акции, недвижимость, пассивный доход') },
    { id: 'biz', name: G.t('Предприимчивость'), icon: 'g_biz', blurb: G.t('Свои дела и бизнес') },
    { id: 'car', name: G.t('Карьера'), icon: 'g_car', blurb: G.t('Работа, учёба, повышения') },
  ];
  const RANKS = [G.t('Новичок'), G.t('Практик'), G.t('Профи'), G.t('Эксперт'), G.t('Мастер')];

  const CFG = (G.CONFIG.goals = {
    branches: BRANCHES,
    // Накопленный опыт, с которого начинается уровень 1, 2, 3 ... 10
    levels: [0, 50, 120, 220, 360, 550, 800, 1150, 1600, 2200],
    rewardScale: 1, // общий множитель денежных наград миссий и достижений (быстрая ручка баланса)
    levelBonusBase: E(30), // деньги за достижение уровня n: база × рост^(n-2)
    levelBonusGrowth: 2.2,
    levelIncome: 0.004, // +0.4% к доходу за тап за каждый уровень выше первого в любой ветке (максимум +14.4%)
    dailyCount: 3,
  });

  // ---------- Счётчики и метрики ----------
  const cnt = (s, k) => (s.goals && s.goals.counters && s.goals.counters[k]) || 0;
  const sumObj = (o) => Object.keys(o || {}).reduce((a, k) => a + (o[k] || 0), 0);
  const skillMin = (s) => Math.min.apply(null, C().skills.filter((x) => !x.soon).map((x) => L.skillLevel(s, x.id)));

  // money: значение в центах, показывается деньгами
  const MET = {
    taps: { get: (s) => s.stats.taps },
    earnToday: { get: (s) => s.today.earned, money: true },
    days: { get: (s) => s.day - 1 },
    net: { get: (s) => L.netWorth(s), money: true },
    cash: { get: (s) => s.cash, money: true },
    assets: { get: (s) => (L.assets ? L.assets(s).total : 0), money: true },
    deposits: { get: (s) => cnt(s, 'deposits') },
    loans: { get: (s) => cnt(s, 'loans') },
    loanRepays: { get: (s) => cnt(s, 'loanRepays') },
    repaid: { get: (s) => (s.credit && s.credit.repaid) || 0 },
    interest: { get: (s) => s.stats.depositInterest || 0, money: true },
    credit: { get: (s) => L.creditScore(s) },
    stockBuys: { get: (s) => cnt(s, 'stockBuys') },
    stockKinds: { get: (s) => Object.keys(s.portfolio || {}).filter((k) => s.portfolio[k] && s.portfolio[k].qty > 0).length },
    profitSells: { get: (s) => cnt(s, 'profitSells') },
    estateUnits: { get: (s) => sumObj(s.estate) },
    bizBuys: { get: (s) => cnt(s, 'bizBuys') },
    bizUnits: { get: (s) => sumObj(s.business) },
    bizKinds: { get: (s) => Object.keys(s.business || {}).filter((k) => s.business[k] > 0).length },
    passiveDay: { get: (s) => (L.passiveForecast ? Math.max(0, L.passiveForecast(s).total) : 0), money: true },
    studyEnergy: { get: (s) => cnt(s, 'studyEnergy') },
    tier: { get: (s) => L.jobOf(s).tier },
    clothes: { get: (s) => s.clothes },
    skillMin: { get: skillMin },
    education: { get: (s) => L.skillLevel(s, 'education') },
    business: { get: (s) => L.skillLevel(s, 'business') },
    dailyDone: { get: (s) => (s.goals && s.goals.dailyDone) || 0 },
  };
  const metric = (s, k) => MET[k].get(s);

  // ---------- Цепочки миссий: в каждой ветке открыта одна, следующая появляется после получения награды ----------
  // [id, название, описание, метрика, цель, награда в евро, опыт]
  const M = (branch, rows) => rows.map((r) => ({ id: 'm_' + r[0], branch, title: r[1], text: r[2], metric: r[3], target: r[4], reward: roundEuro(E(r[5]) * CFG.rewardScale), xp: r[6] }));
  const MISSIONS = {
    fin: M('fin', [
      ['fin1', G.t('Первый вклад'), G.t('Положи любую сумму на вклад в разделе «Банк».'), 'deposits', 1, 30, 30],
      ['fin2', G.t('Подушка безопасности'), G.t('Накопи на руках 5 000.'), 'cash', E(5000), 50, 30],
      ['fin3', G.t('Кредитная история'), G.t('Возьми кредит. Банк запомнит, как ты с ним обращаешься.'), 'loans', 1, 60, 40],
      ['fin4', G.t('Закрой долг'), G.t('Полностью погаси один кредит.'), 'repaid', 1, 120, 50],
      ['fin5', G.t('Процентные деньги'), G.t('Получи 200 процентов по вкладам за всё время.'), 'interest', E(200), 250, 60],
      ['fin6', G.t('Капитал 50 000'), G.t('Доведи чистый капитал до 50 000.'), 'net', E(50000), 1000, 80],
      ['fin7', G.t('Деньги работают'), G.t('Добейся пассивного дохода от 150 в день.'), 'passiveDay', E(150), 2500, 100],
    ]),
    eco: M('eco', [
      ['eco1', G.t('Первые акции'), G.t('Купи любые акции на бирже (нужна Финансовая грамотность 2).'), 'stockBuys', 1, 50, 30],
      ['eco2', G.t('Не все яйца в одну корзину'), G.t('Держи в портфеле акции трёх разных компаний.'), 'stockKinds', 3, 120, 40],
      ['eco3', G.t('Зафиксируй прибыль'), G.t('Продай акции дороже, чем купил.'), 'profitSells', 1, 150, 50],
      ['eco4', G.t('Свой угол'), G.t('Купи любой объект недвижимости.'), 'estateUnits', 1, 400, 70],
      ['eco5', G.t('Портфель на 50 000'), G.t('Доведи стоимость имущества и акций до 50 000.'), 'assets', E(50000), 1000, 80],
      ['eco6', G.t('Три объекта'), G.t('Владей тремя объектами недвижимости.'), 'estateUnits', 3, 2500, 90],
      ['eco7', G.t('Рентье'), G.t('Получай 1 000 пассивного дохода в день.'), 'passiveDay', E(1000), 6000, 120],
    ]),
    biz: M('biz', [
      ['biz1', G.t('Основы бизнеса'), G.t('Подними навык «Бизнес» до 2 уровня.'), 'business', 2, 50, 30],
      ['biz2', G.t('Первое дело'), G.t('Купи свой первый бизнес.'), 'bizBuys', 1, 250, 60],
      ['biz3', G.t('Растём'), G.t('Владей тремя бизнесами.'), 'bizUnits', 3, 1000, 80],
      ['biz4', G.t('Управленец'), G.t('Подними навык «Бизнес» до 6 уровня.'), 'business', 6, 2500, 90],
      ['biz5', G.t('Сеть точек'), G.t('Владей десятью бизнесами.'), 'bizUnits', 10, 10000, 120],
      ['biz6', G.t('Корпорация'), G.t('Владей двадцатью бизнесами.'), 'bizUnits', 20, 50000, 160],
    ]),
    car: M('car', [
      ['car1', G.t('Первая смена'), G.t('Сделай 50 тапов на работе.'), 'taps', 50, 10, 15],
      ['car2', G.t('Учись, студент'), G.t('Подними Образование до 3 уровня.'), 'education', 3, 30, 25],
      ['car3', G.t('Первое повышение'), G.t('Доберись до 2 уровня карьерной лестницы.'), 'tier', 2, 50, 30],
      ['car4', G.t('Деловой вид'), G.t('Купи одежду уровня «Аккуратная».'), 'clothes', 2, 100, 40],
      ['car5', G.t('Специалист'), G.t('Доберись до 4 уровня карьерной лестницы.'), 'tier', 4, 120, 50],
      ['car6', G.t('Начальник'), G.t('Доберись до 6 уровня карьерной лестницы.'), 'tier', 6, 250, 70],
      ['car7', G.t('Топ-менеджер'), G.t('Доберись до 8 уровня карьерной лестницы.'), 'tier', 8, 1500, 90],
      ['car8', G.t('Директор'), G.t('Доберись до 10 уровня карьерной лестницы.'), 'tier', 10, 4000, 120],
      ['car9', G.t('Вершина'), G.t('Дойди до верха карьерной лестницы.'), 'tier', 12, 30000, 180],
    ]),
  };

  // ---------- Достижения: серии со ступенями [цель, награда в евро, опыт] ----------
  // text(цель) описывает текущую ступень
  const S = (id, branch, title, metricKey, text, rows) => ({ id, branch, title, metric: metricKey, text, tiers: rows.map((r) => ({ target: r[0], reward: roundEuro(E(r[1]) * CFG.rewardScale), xp: r[2] })) });
  const money = (c) => U.money(c, { round: true });
  const ACH = [
    S('taps', 'car', G.t('Труженик'), 'taps', (t) => G.t('Сделай ') + num(t) + ' ' + U.plural(t, ['тап', 'тапа', 'тапов']) + G.t(' на работе.'), [[100, 10, 10], [1000, 50, 20], [10000, 350, 40], [100000, 4500, 80]]),
    S('days', 'car', G.t('Ветеран'), 'days', (t) => G.t('Проживи ') + t + ' ' + U.plural(t, ['день', 'дня', 'дней']) + G.t(' в игре.'), [[7, 25, 10], [30, 100, 20], [100, 500, 40], [365, 5000, 80]]),
    S('tier', 'car', G.t('Карьерист'), 'tier', (t) => G.t('Доберись до ') + t + G.t(' уровня карьерной лестницы.'), [[3, 40, 20], [6, 100, 40], [9, 1000, 80], [12, 25000, 150]]),
    S('skills', 'car', G.t('Всесторонний'), 'skillMin', (t) => G.t('Подними все навыки до ') + t + G.t(' уровня.'), [[3, 50, 20], [5, 250, 40], [8, 3000, 80], [10, 40000, 150]]),
    S('style', 'car', G.t('Дресс-код'), 'clothes', (t) => G.t('Купи одежду «') + (C().clothes[t] ? C().clothes[t].name : '') + '».', [[2, 20, 15], [3, 60, 25], [4, 150, 40], [5, 600, 60]]),
    S('daily', 'car', G.t('Исполнитель'), 'dailyDone', (t) => G.t('Выполни ') + t + G.t(' ежедневных миссий.'), [[5, 30, 15], [20, 200, 30], [60, 1500, 60], [150, 15000, 100]]),
    S('net', 'fin', G.t('Капиталист'), 'net', (t) => G.t('Доведи чистый капитал до ') + money(t) + '.', [[E(10000), 100, 20], [E(100000), 800, 40], [E(1000000), 10000, 80], [E(10000000), 100000, 120], [E(100000000), 1000000, 160], [E(1000000000), 10000000, 250]]),
    S('interest', 'fin', G.t('Процентщик'), 'interest', (t) => G.t('Получи ') + money(t) + G.t(' процентов по вкладам.'), [[E(1000), 250, 40], [E(20000), 3000, 70], [E(500000), 50000, 120]]),
    S('credit', 'fin', G.t('Репутация'), 'credit', (t) => G.t('Подними кредитный рейтинг до ') + t + '.', [[600, 100, 30], [700, 800, 50], [780, 8000, 80], [830, 80000, 120]]),
    S('repaid', 'fin', G.t('Платёжеспособный'), 'repaid', (t) => G.t('Полностью погаси кредитов: ') + t + '.', [[1, 75, 25], [3, 400, 40], [6, 3000, 70], [10, 25000, 110]]),
    S('kinds', 'eco', G.t('Диверсификатор'), 'stockKinds', (t) => G.t('Держи акции ') + t + G.t(' разных компаний.'), [[3, 100, 30], [5, 600, 50], [6, 3000, 80]]),
    S('profit', 'eco', G.t('Трейдер'), 'profitSells', (t) => G.t('Продай акции с прибылью ') + t + ' ' + U.plural(t, ['раз', 'раза', 'раз']) + '.', [[3, 100, 30], [10, 600, 50], [30, 4500, 80], [100, 40000, 130]]),
    S('estate', 'eco', G.t('Собственник'), 'estateUnits', (t) => G.t('Владей объектами недвижимости: ') + t + '.', [[1, 250, 40], [5, 2000, 70], [15, 30000, 110], [40, 400000, 160]]),
    S('passive', 'eco', G.t('Рентье'), 'passiveDay', (t) => G.t('Получай ') + money(t) + G.t(' пассивного дохода в день.'), [[E(100), 200, 40], [E(1000), 3000, 80], [E(10000), 45000, 130], [E(100000), 600000, 180], [E(1000000), 7500000, 250]]),
    S('bizunits', 'biz', G.t('Бизнесмен'), 'bizUnits', (t) => G.t('Владей бизнесами: ') + t + '.', [[1, 250, 40], [5, 2000, 70], [15, 25000, 110], [40, 300000, 160]]),
    S('bizskill', 'biz', G.t('Менеджер'), 'business', (t) => G.t('Подними навык «Бизнес» до ') + t + G.t(' уровня.'), [[3, 30, 25], [5, 150, 45], [8, 800, 85], [10, 8000, 130]]),
    S('bizkinds', 'biz', G.t('Ассортимент'), 'bizKinds', (t) => G.t('Владей бизнесами ') + t + G.t(' разных видов.'), [[2, 500, 50], [4, 5000, 90], [6, 100000, 140]]),
  ];

  // ---------- Ежедневные миссии ----------
  const roundTo = (x, n) => Math.max(n, Math.round(x / n) * n);
  const dayIncome = (s) => Math.max(E(20), L.fullDayIncome(s));
  const DAILY = [
    { key: 'taps', branch: 'car', metric: 'taps', delta: true, title: G.t('Трудовая смена'), text: (t) => G.t('Сделай ') + t + G.t(' тапов на работе сегодня.'), target: (s) => roundTo(s.energyMax * 0.5, 5), pay: 0.06, xp: 12, ok: (s) => s.energyMax > 0 },
    { key: 'earn', branch: 'car', metric: 'earnToday', title: G.t('План на день'), text: (t) => G.t('Заработай на работе ') + money(t) + G.t(' за день.'), target: (s) => Math.max(E(5), roundEuro(L.fullDayIncome(s) * 0.6)), pay: 0.08, xp: 14, ok: (s) => s.energyMax > 0 },
    { key: 'study', branch: 'car', metric: 'studyEnergy', delta: true, title: G.t('Час на учёбу'), text: (t) => G.t('Потрать ') + t + G.t(' энергии на обучение.'), target: (s) => roundTo(s.energyMax * 0.2, 5), pay: 0.07, xp: 15, ok: (s) => s.energyMax > 0 && C().skills.some((x) => !x.soon && L.skillLevel(s, x.id) < C().skillMaxLevel) },
    { key: 'stock', branch: 'eco', metric: 'stockBuys', delta: true, title: G.t('Шаг на бирже'), text: () => G.t('Купи любые акции.'), target: () => 1, pay: 0.1, xp: 18, ok: (s) => L.stocksUnlocked(s) && C().market.stocks.list.some((d) => L.maxBuyQty(s, d.id) >= 1) },
    { key: 'deposit', branch: 'fin', metric: 'deposits', delta: true, title: G.t('Отложи на потом'), text: () => G.t('Открой вклад в банке.'), target: () => 1, pay: 0.1, xp: 18, ok: (s) => s.cash >= Math.max(C().bank.minDeposit * 2, E(50)) },
    { key: 'repay', branch: 'fin', metric: 'loanRepays', delta: true, title: G.t('Долг красен платежом'), text: () => G.t('Внеси досрочный платёж по кредиту.'), target: () => 1, pay: 0.1, xp: 18, ok: (s) => (s.loans || []).length > 0 && s.cash >= E(10) },
  ];
  const dailyDef = (key) => DAILY.find((d) => d.key === key);
  const DELTA_KEYS = ['taps', 'studyEnergy', 'stockBuys', 'deposits', 'loanRepays'];

  function makeDaily(s) {
    let seed = ((s.rng >>> 0) ^ Math.imul(s.day + 1, 0x9e3779b1)) >>> 0;
    const rnd = () => {
      const o = L.nextRand(seed);
      seed = o.seed;
      return o.value;
    };
    const pool = DAILY.filter((d) => d.ok(s)).map((d) => ({ d, k: rnd() }));
    pool.sort((a, b) => a.k - b.k);
    const picked = [];
    const used = {};
    for (const p of pool) if (picked.length < CFG.dailyCount && !used[p.d.branch]) { picked.push(p.d); used[p.d.branch] = 1; } // сначала по одной из ветки
    for (const p of pool) if (picked.length < CFG.dailyCount && !picked.includes(p.d)) picked.push(p.d);
    const base = {};
    DELTA_KEYS.forEach((k) => { base[k] = metric(s, k); });
    const inc = dayIncome(s);
    return {
      day: s.day,
      base,
      items: picked.map((d) => ({ key: d.key, target: d.target(s), reward: Math.max(E(2), roundEuro(inc * d.pay)), xp: d.xp, claimed: false })),
    };
  }

  L.newGoals = () => ({ xp: { fin: 0, eco: 0, biz: 0, car: 0 }, counters: {}, claimed: {}, daily: null, dailyDone: 0 });

  // Если сегодняшних миссий ещё нет, достаёт новые. Случайные числа игры при этом не трогаются.
  L.ensureDaily = function (s) {
    const g = s.goals || L.newGoals();
    if (g.daily && g.daily.day === s.day) return s.goals ? s : { ...s, goals: g };
    return { ...s, goals: { ...g, daily: makeDaily(s) } };
  };

  // ---------- Уровни ----------
  L.goalLevel = function (xp) {
    let lvl = 1;
    CFG.levels.forEach((from, i) => { if (xp >= from) lvl = i + 1; });
    return lvl;
  };
  L.goalLevelBonus = (level) => (level >= 2 ? Math.round(CFG.levelBonusBase * Math.pow(CFG.levelBonusGrowth, level - 2)) : 0);
  L.goalRank = (level) => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 2))];
  // Сумма уровней выше первого по всем веткам: от неё зависит бонус к доходу
  L.goalLevelSum = (s) => BRANCHES.reduce((a, b) => a + L.goalLevel((s.goals && s.goals.xp && s.goals.xp[b.id]) || 0) - 1, 0);
  L.goalIncome = (s) => CFG.levelIncome * L.goalLevelSum(s);

  // ---------- Описание целей для интерфейса ----------
  const fin = (s, def, value) => ({ value: Math.min(value, def.target), done: value >= def.target });
  function missionItem(s, m) {
    const v = metric(s, m.metric);
    return { id: m.id, kind: 'mission', branch: m.branch, title: m.title, text: m.text, target: m.target, money: !!MET[m.metric].money, reward: m.reward, xp: m.xp, claimed: !!s.goals.claimed[m.id], ...fin(s, m, v) };
  }
  function achItem(s, ser, i) {
    const t = ser.tiers[i];
    const id = 'a_' + ser.id + ':' + i;
    const v = metric(s, ser.metric);
    return { id, kind: 'ach', branch: ser.branch, title: ser.title, text: ser.text(t.target), target: t.target, money: !!MET[ser.metric].money, reward: t.reward, xp: t.xp, claimed: !!s.goals.claimed[id], tier: i + 1, tiers: ser.tiers.length, ...fin(s, t, v) };
  }
  function dailyItem(s, i) {
    const d = s.goals.daily;
    const it = d.items[i];
    const def = dailyDef(it.key);
    const raw = metric(s, def.metric);
    const v = def.delta ? raw - (d.base[def.metric] || 0) : raw;
    return { id: 'd' + i, kind: 'daily', branch: def.branch, title: def.title, text: def.text(it.target), target: it.target, money: !!MET[def.metric].money, reward: it.reward, xp: it.xp, claimed: !!it.claimed, ...fin(s, it, v) };
  }

  L.goalItem = function (s, id) {
    if (!s.goals || typeof id !== 'string') return null;
    let m;
    if (id[0] === 'd') {
      const i = Number(id.slice(1));
      return s.goals.daily && s.goals.daily.items[i] ? dailyItem(s, i) : null;
    }
    if (id[0] === 'm') {
      for (const b of BRANCHES) { m = MISSIONS[b.id].find((x) => x.id === id); if (m) break; }
      if (!m) return null;
      // в цепочке доступна только первая миссия без награды
      const first = MISSIONS[m.branch].find((x) => !s.goals.claimed[x.id]);
      return first && first.id === id ? missionItem(s, m) : null;
    }
    if (id[0] === 'a') {
      const [sid, ti] = id.slice(2).split(':');
      const ser = ACH.find((x) => x.id === sid);
      const i = Number(ti);
      if (!ser || !Number.isInteger(i) || i < 0 || i >= ser.tiers.length) return null;
      const firstOpen = ser.tiers.findIndex((_, k) => !s.goals.claimed['a_' + ser.id + ':' + k]);
      return firstOpen === i ? achItem(s, ser, i) : null; // забрать можно только текущую ступень
    }
    return null;
  };

  // Всё, что показывает вкладка «Цели»
  L.goalsView = function (s) {
    const g = s.goals;
    const branches = BRANCHES.map((b) => {
      const xp = g.xp[b.id] || 0;
      const level = L.goalLevel(xp);
      const from = CFG.levels[level - 1];
      const next = CFG.levels[level] != null ? CFG.levels[level] : null;
      return { id: b.id, name: b.name, icon: b.icon, blurb: b.blurb, xp, level, rank: L.goalRank(level), max: next == null, from, next, pct: next == null ? 100 : Math.round(((xp - from) / (next - from)) * 100), bonus: next == null ? 0 : L.goalLevelBonus(level + 1) };
    });
    const daily = g.daily ? g.daily.items.map((_, i) => dailyItem(s, i)) : [];
    const story = BRANCHES.map((b) => {
      const list = MISSIONS[b.id];
      const idx = list.findIndex((x) => !g.claimed[x.id]);
      return { branch: b.id, total: list.length, doneCount: idx < 0 ? list.length : idx, item: idx < 0 ? null : missionItem(s, list[idx]) };
    });
    const ach = ACH.map((ser) => {
      const idx = ser.tiers.findIndex((_, k) => !g.claimed['a_' + ser.id + ':' + k]);
      return { series: ser.id, branch: ser.branch, title: ser.title, total: ser.tiers.length, doneCount: idx < 0 ? ser.tiers.length : idx, item: idx < 0 ? null : achItem(s, ser, idx) };
    });
    const all = daily.concat(story.map((x) => x.item), ach.map((x) => x.item)).filter(Boolean);
    return { branches, daily, story, ach, ready: all.filter((x) => x.done && !x.claimed).length, readyIds: all.filter((x) => x.done && !x.claimed).map((x) => x.id) };
  };
  L.goalsReady = (s) => (s.goals ? L.goalsView(s).ready : 0);

  // ---------- Награды ----------
  L.claimGoal = function (s, id) {
    if (s.over) return { ok: false, reason: 'over', state: s };
    const it = L.goalItem(s, id);
    if (!it) return { ok: false, reason: 'bad-id', state: s };
    if (it.claimed) return { ok: false, reason: 'claimed', state: s };
    if (!it.done) return { ok: false, reason: 'not-done', state: s };
    const g = s.goals;
    const before = L.goalLevel(g.xp[it.branch] || 0);
    const xpNow = (g.xp[it.branch] || 0) + it.xp;
    const after = L.goalLevel(xpNow);
    let bonus = 0;
    const levelUps = [];
    for (let l = before + 1; l <= after; l++) {
      const b = L.goalLevelBonus(l);
      bonus += b;
      levelUps.push({ branch: it.branch, level: l, bonus: b, rank: L.goalRank(l) });
    }
    const gain = it.reward + bonus;
    let goals = { ...g, xp: { ...g.xp, [it.branch]: xpNow } };
    if (it.kind === 'daily') {
      const idx = Number(id.slice(1));
      goals = { ...goals, dailyDone: (g.dailyDone || 0) + 1, daily: { ...g.daily, items: g.daily.items.map((x, i) => (i === idx ? { ...x, claimed: true } : x)) } };
    } else {
      goals = { ...goals, claimed: { ...g.claimed, [id]: s.day } };
    }
    const next = {
      ...s,
      cash: s.cash + gain,
      goals,
      stats: { ...s.stats, goalCash: (s.stats.goalCash || 0) + gain },
      today: { ...s.today, goals: (s.today.goals || 0) + gain },
    };
    return { ok: true, state: next, item: it, reward: it.reward, xp: it.xp, bonus, levelUps, gained: gain };
  };

  // Забрать всё готовое разом
  L.claimAllGoals = function (s) {
    if (s.over) return { ok: false, reason: 'over', state: s };
    let cur = s;
    let gained = 0;
    let xp = 0;
    let n = 0;
    const levelUps = [];
    for (let guard = 0; guard < 200; guard++) {
      const ids = L.goalsView(cur).readyIds;
      if (!ids.length) break;
      const r = L.claimGoal(cur, ids[0]);
      if (!r.ok) break;
      cur = r.state;
      gained += r.gained;
      xp += r.xp;
      n++;
      levelUps.push.apply(levelUps, r.levelUps);
    }
    if (!n) return { ok: false, reason: 'nothing', state: s };
    return { ok: true, state: cur, count: n, gained, xp, levelUps };
  };

  // ---------- Учёт действий ----------
  // Вызывается после каждого успешного действия (в main.js). Копит счётчики, которых нет в состоянии игры.
  L.trackGoals = function (prev, next, name, res) {
    const bump = {};
    switch (name) {
      case 'openDeposit': bump.deposits = 1; break;
      case 'takeLoan': bump.loans = 1; break;
      case 'repayLoan': bump.loanRepays = 1; break;
      case 'buyStock': bump.stockBuys = 1; break;
      case 'sellStock': bump.stockSells = 1; if (res && res.profit > 0) bump.profitSells = 1; break;
      case 'buyEstate': bump.estateBuys = 1; break;
      case 'buyBiz': bump.bizBuys = 1; break;
      case 'buyCar': bump.carBuys = 1; break;
      case 'study': bump.studyEnergy = (res && res.points) || 0; break;
      case 'promote': bump.promotions = 1; break;
      case 'resolveChoice': bump.choices = 1; break;
      case 'lottery': bump.lottery = 1; break;
      case 'endDay': if (res && res.report && res.report.dayTotal > 0) bump.goodDays = 1; break;
      default: break;
    }
    let out = next;
    const keys = Object.keys(bump);
    if (keys.length) {
      const g = next.goals || L.newGoals();
      const counters = { ...g.counters };
      keys.forEach((k) => { counters[k] = (counters[k] || 0) + bump[k]; });
      out = { ...next, goals: { ...g, counters } };
    }
    return L.ensureDaily(out);
  };

  // Сводка для тестов и отладки
  L.goalsCatalog = () => ({ branches: BRANCHES, missions: MISSIONS, ach: ACH, daily: DAILY });
})(typeof window !== 'undefined' ? window : globalThis);
