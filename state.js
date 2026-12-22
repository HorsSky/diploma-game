/*
 * Логика игры без интерфейса. Состояние state — обычный объект,
 * каждый редьюсер принимает состояние и возвращает { ok, state, ... } без мутаций.
 * Все деньги — целые центы.
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = (G.logic = {});
  const C = () => G.CONFIG;
  const find = (list, id) => list.find((x) => x.id === id);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  L.housingOf = (s) => find(C().housing, s.housing);
  L.foodOf = (s) => find(C().foods, s.food);
  L.transportOf = (s) => find(C().transports, s.transport);
  L.jobOf = (s) => find(C().jobs, s.job);

  // Чистый капитал: наличные плюс стоимость акций, авто, недвижимости и бизнеса. Позже вычтутся долги.
  L.netWorth = (s) => s.cash + (L.assets ? L.assets(s).total : 0) - (L.debt ? L.debt(s) : 0);

  L.statusOf = function (net) {
    let cur = C().statuses[0];
    for (const st of C().statuses) if (net >= st.from) cur = st;
    return cur;
  };

  // Машина доступна для поездок только после покупки
  L.transportLocked = (s, t) => !!t.locked && !(t.id === 'car' && s.car);
  L.transportCost = (s, t) => (t.id === 'car' && s.car ? L.carDef(s.car.id).upkeep : t.cost);
  L.transportName = (s, t) => (t.id === 'car' && s.car ? L.carDef(s.car.id).name : t.name);

  // Аренда жилья в день с учётом роста цен (событие «Аренда растёт»)
  L.rentOf = (s, h) => Math.round(h.rent * (s.rentMult || 1));

  // Базовый доход должности за тап с учётом общего множителя зарплат (в центах)
  L.jobTap = (job) => Math.round(job.tap * C().wageScale);

  // Общий бонус к доходу за тап от Образования и Коммуникаций: работает на любой должности
  L.incomeBonus = function (s) {
    const p = C().perks;
    return 1 + p.educationIncome * (L.skillLevel(s, 'education') - 1) + p.communicationIncome * (L.skillLevel(s, 'communication') - 1) + (L.goalIncome ? L.goalIncome(s) : 0) + (L.charityLevel ? L.charityLevel(s) * C().market.charity.perkTap : 0); // уровни веток опыта из «Целей» и «Влияние» от благотворительности
  };

  // Доход за один тап на должности job при текущих навыках игрока (в центах)
  L.jobIncome = function (s, job) {
    const lvl = L.skillLevel(s, job.skill);
    return Math.round(L.jobTap(job) * (1 + job.bonus * (lvl - 1)) * L.incomeBonus(s));
  };
  L.tapIncome = (s) => L.jobIncome(s, L.jobOf(s));

  // Из чего складывается утренняя энергия
  L.energyParts = function (s, fed) {
    const c = C();
    const h = L.housingOf(s);
    const f = L.foodOf(s);
    const t = L.transportOf(s);
    const base = h.energy;
    const endurance = c.enduranceEnergyPerLevel * (s.skills.endurance - 1);
    const food = fed ? Math.round((base + endurance) * f.energyPct) : 0; // еда даёт процент от жилья и выносливости
    const sub = base + food + endurance;
    const unfedLoss = fed ? 0 : Math.round(sub * c.unfedEnergyPenalty);
    const sickLoss = s.sick ? Math.round((sub - unfedLoss) * c.sickEnergyPenalty) : 0;
    const commute = t.energy;
    const comfort = t.id === 'car' && s.car ? L.carDef(s.car.id).comfort : 0; // дорогая машина добавляет сил
    const total = Math.max(0, sub - unfedLoss - sickLoss - commute + comfort);
    return { base, food, endurance, unfedLoss, sickLoss, commute, comfort, total };
  };
  L.calcMorningEnergy = (s, fed) => L.energyParts(s, fed).total;

  // Что спишется сегодня вечером. Всё списывается каждый день: жильё, еда, транспорт.
  L.dueBills = function (s) {
    const bills = [];
    const h = L.housingOf(s);
    const f = L.foodOf(s);
    const t = L.transportOf(s);
    if (!h.owned && h.rent > 0) bills.push({ id: 'rent', label: G.t('Жильё · ') + h.name, amount: L.rentOf(s, h) });
    if (f.cost > 0) bills.push({ id: 'food', label: G.t('Еда · ') + f.name, amount: f.cost });
    const tc = L.transportCost(s, t);
    if (tc > 0) bills.push({ id: 'transport', label: G.t('Транспорт · ') + L.transportName(s, t), amount: tc });
    // Финансовая грамотность: умеешь экономить, счета меньше на 1% за уровень
    const k = 1 - C().perks.financeBills * (L.skillLevel(s, 'finance') - 1);
    const out = bills.map((b) => ({ ...b, amount: Math.round(b.amount * k) }));
    // платежи по кредитам: скидка за финансовую грамотность на них не распространяется
    for (const l of s.loans || []) out.push({ id: 'loan-' + l.uid, label: G.t('Кредит · осталось ') + l.daysLeft + ' ' + (l.daysLeft % 10 === 1 && l.daysLeft % 100 !== 11 ? G.t('день') : l.daysLeft % 10 >= 2 && l.daysLeft % 10 <= 4 && (l.daysLeft % 100 < 10 || l.daysLeft % 100 >= 20) ? G.t('дня') : G.t('дней')), amount: L.loanPayment(l).total });
    return out;
  };

  L.forecast = function (s) {
    const bills = L.dueBills(s);
    const total = bills.reduce((a, b) => a + b.amount, 0);
    const fed = L.foodOf(s).id !== 'none';
    const passive = L.passiveForecast ? L.passiveForecast(s).total : 0; // ожидаемый доход от активов за вечер
    const shortfall = Math.max(0, total - s.cash - Math.max(0, passive));
    return {
      bills,
      total,
      passive,
      shortfall,
      // нехватку можно закрыть продажей имущества: тогда это не банкротство
      rescue: shortfall > 0 && !!L.liquidate && L.liquidate({ ...s, cash: s.cash + Math.max(0, passive) }, total).enough,
      energy: L.energyParts({ ...s, sick: false }, fed), // болезнь, если она есть, касается только сегодняшнего утра
    };
  };

  // Сколько денег даёт полный день работы текущей должности (для подсказок и тестов баланса)
  L.fullDayIncome = (s) => L.tapIncome(s) * s.energyMax;

  // Детерминированный генератор случайных чисел: состояние хранится в state.rng
  function nextRand(seed) {
    const t = (seed + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return { seed: t, value: ((r ^ (r >>> 14)) >>> 0) / 4294967296 };
  }
  L.nextRand = nextRand;

  // ---------- Профиль: имя, персонаж, страна, валюта ----------
  L.makeProfile = function (opts) {
    opts = opts || {};
    const c = C();
    let avatar = Number.isInteger(opts.avatar) && opts.avatar >= 0 && opts.avatar < c.characters.length ? opts.avatar : -1;
    if (avatar < 0) avatar = c.characters.findIndex((x) => x.gender === (opts.gender === 'f' ? 'f' : 'm'));
    const country = find(c.countries, opts.country) || find(c.countries, c.startCountry);
    const cur = find(c.currencies, opts.currency) || find(c.currencies, country.cur);
    return {
      name: String(opts.name || '').trim().slice(0, 18) || G.t('Игрок'),
      gender: c.characters[avatar].gender,
      avatar,
      country: country.id,
      currency: cur.id,
    };
  };
  // Смена персонажа, страны или валюты: влияет только на внешний вид и показ сумм
  L.setProfile = function (s, patch) {
    const p = L.makeProfile({ ...s.player, ...patch });
    p.name = s.player.name;
    return { ok: true, state: { ...s, player: p } };
  };
  L.countryOf = (s) => find(C().countries, s.player.country) || find(C().countries, C().startCountry);

  // ---------- Новая игра ----------
  L.newGame = function (opts) {
    opts = opts || {};
    const c = C();
    const s = {
      v: c.saveVersion,
      over: null, // null | 'bankrupt' | 'win'
      player: L.makeProfile(opts),
      day: 1,
      cash: c.startCash,
      energy: 0,
      energyMax: 0,
      fed: true,
      housing: c.startHousing,
      food: c.startFood,
      transport: c.startTransport,
      job: c.startJob,
      clothes: 0,
      skills: { education: 1, communication: 1, finance: 1, trading: 1, business: 1, endurance: 1 },
      skillProgress: { education: 0, communication: 0, finance: 0, trading: 0, business: 0, endurance: 0 },
      rentMult: 1,
      charity: { done: {} }, // благотворительные проекты: id -> день финансирования
      choice: null, // ситуация, ждущая ответа игрока: { id, day }
      later: [], // продолжения историй: { id, due }
      lastChoice: null,
      deposits: [], // вклады: { uid, kind, balance, rate, until }
      loans: [], // кредиты: { uid, balance, rate, daysLeft }
      credit: { repaid: 0, penalty: 0, seq: 0 }, // погашено кредитов, штраф рейтинга, счётчик id
      rivals: L.initRivals ? L.initRivals(0) : [], // капитал десяти богачей
      won: null, // { day, net } после победы
      sick: false,
      taxedAt: 0,
      rng: (opts.seed != null ? opts.seed : Math.floor(Math.random() * 4294967296)) >>> 0,
      car: null, // { id, value }
      portfolio: {}, // id акции -> { qty, cost }
      estate: {}, // id объекта -> сколько штук
      business: {}, // id бизнеса -> сколько штук
      market: null,
      stats: { taps: 0, earned: 0, spent: 0, passive: 0, interestPaid: 0, depositInterest: 0 },
      today: { earned: 0, taps: 0, spent: 0, choice: 0, goals: 0, startCash: c.startCash }, // за день: заработано, потрачено на учёбу и одежду, итог ситуаций, наличные утром
      history: [{ day: 0, net: c.startCash }],
      lastReport: null,
      goals: L.newGoals ? L.newGoals() : null, // опыт веток, награды и ежедневные миссии
    };
    const mk = L.initMarket(s.rng);
    s.market = mk.market;
    s.rng = mk.rng;
    s.energyMax = s.energy = L.calcMorningEnergy(s, true);
    return L.ensureDaily ? L.ensureDaily(s) : s;
  };

  // ---------- Действия ----------
  L.tap = function (s, n) {
    n = n || 1;
    if (s.over) return { ok: false, reason: 'over', state: s };
    const k = Math.min(n, s.energy);
    if (k <= 0) return { ok: false, reason: 'no-energy', state: s };
    const gained = L.tapIncome(s) * k;
    const next = {
      ...s,
      cash: s.cash + gained,
      energy: s.energy - k,
      stats: { ...s.stats, taps: s.stats.taps + k, earned: s.stats.earned + gained },
      today: { ...s.today, earned: s.today.earned + gained, taps: s.today.taps + k },
    };
    return { ok: true, state: next, gained, taps: k };
  };

  L.setFood = function (s, id) {
    const f = find(C().foods, id);
    if (!f || s.over) return { ok: false, reason: 'bad-id', state: s };
    return { ok: true, state: { ...s, food: id } };
  };

  L.setTransport = function (s, id) {
    const t = find(C().transports, id);
    if (!t || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (L.transportLocked(s, t)) return { ok: false, reason: 'locked', state: s };
    return { ok: true, state: { ...s, transport: id } };
  };

  // ---------- Навыки ----------
  L.skillLevel = (s, id) => s.skills[id] || 1;

  // Сколько энергии и денег нужно, чтобы поднять навык с уровня level на следующий
  L.skillNeed = function (id, level) {
    const sk = find(C().skills, id);
    const c = C();
    const easy = Math.min(level - 1, c.skillSteepFrom - 1);
    const g = Math.pow(c.skillCostGrowth, easy) * Math.pow(c.skillSteepGrowth, Math.max(0, level - c.skillSteepFrom)); // дешёвый рост, потом крутой
    return {
      energy: Math.max(1, Math.round(sk.baseEnergy * g)),
      cost: Math.round((sk.baseCost * g) / 100) * 100, // до целых евро
    };
  };
  // Деньги, потраченные к моменту, когда вложено p энергии в курс (деньги списываются пропорционально энергии)
  const part = (need, p) => Math.round((need.cost * p) / need.energy);

  // Учёба: тратит энергию и деньги, прогресс копится между днями. n = сколько энергии потратить.
  L.study = function (s, id, n) {
    const sk = find(C().skills, id);
    if (!sk || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (sk.soon) return { ok: false, reason: 'locked', state: s };
    const level = L.skillLevel(s, id);
    if (level >= C().skillMaxLevel) return { ok: false, reason: 'max', state: s };
    if (s.energy <= 0) return { ok: false, reason: 'no-energy', state: s };
    const need = L.skillNeed(id, level);
    const progress = (s.skillProgress && s.skillProgress[id]) || 0;
    const price = (k) => part(need, progress + k) - part(need, progress);
    let k = Math.min(n || 1, s.energy, need.energy - progress);
    while (k > 0 && price(k) > s.cash) k--;
    if (k <= 0) return { ok: false, reason: 'no-cash', state: s };
    const spent = price(k);
    const leveled = progress + k >= need.energy;
    const next = {
      ...s,
      cash: s.cash - spent,
      energy: s.energy - k,
      skills: leveled ? { ...s.skills, [id]: level + 1 } : s.skills,
      skillProgress: { ...s.skillProgress, [id]: leveled ? 0 : progress + k },
      stats: { ...s.stats, spent: s.stats.spent + spent },
      today: { ...s.today, spent: (s.today.spent || 0) + spent },
    };
    return { ok: true, state: next, skill: id, points: k, spent, leveledUp: leveled, level: leveled ? level + 1 : level };
  };

  // ---------- Одежда ----------
  L.nextClothes = (s) => C().clothes[s.clothes + 1] || null;
  L.buyClothes = function (s) {
    const nx = L.nextClothes(s);
    if (!nx || s.over) return { ok: false, reason: 'max', state: s };
    if (s.cash < nx.cost) return { ok: false, reason: 'no-cash', state: s, price: nx.cost };
    const next = { ...s, clothes: nx.level, cash: s.cash - nx.cost, stats: { ...s.stats, spent: s.stats.spent + nx.cost }, today: { ...s.today, spent: (s.today.spent || 0) + nx.cost } };
    return { ok: true, state: next, clothes: nx, price: nx.cost };
  };

  // ---------- Карьера ----------
  // Лестница из 12 уровней, на каждом несколько вакансий. Повышение: взять любую вакансию следующего уровня,
  // для которой хватает навыков и одежды. Можно и сменить профиль на другую вакансию своего уровня.
  L.jobReqs = (s, job) =>
    Object.keys(job.req).map((k) => {
      const need = job.req[k];
      const have = k === 'clothes' ? s.clothes : L.skillLevel(s, k);
      return { key: k, need, have, ok: have >= need };
    });
  L.maxTier = () => C().jobs.reduce((m, j) => Math.max(m, j.tier), 0);
  L.jobsOfTier = (t) => C().jobs.filter((j) => j.tier === t);
  // Вакансии, из которых можно выбирать: следующий уровень (up) и другие вакансии своего уровня (side)
  L.vacancies = function (s) {
    const cur = L.jobOf(s);
    const make = (j, kind) => {
      const reqs = L.jobReqs(s, j);
      return { job: j, kind, reqs, ok: reqs.every((r) => r.ok), income: L.jobIncome(s, j) };
    };
    const up = L.jobsOfTier(cur.tier + 1).map((j) => make(j, 'up'));
    const side = cur.tier > 0 ? L.jobsOfTier(cur.tier).filter((j) => j.id !== cur.id).map((j) => make(j, 'side')) : [];
    return up.concat(side);
  };
  L.nextJob = (s) => { const v = L.vacancies(s).find((x) => x.kind === 'up'); return v ? v.job : null; };
  L.canPromote = (s) => L.vacancies(s).some((v) => v.kind === 'up' && v.ok);
  // id не указан: берём самую доходную из доступных вакансий следующего уровня
  L.promote = function (s, id) {
    if (s.over) return { ok: false, reason: 'over', state: s };
    const vs = L.vacancies(s);
    if (!vs.some((v) => v.kind === 'up')) return { ok: false, reason: 'max', state: s };
    let v;
    if (id) v = vs.find((x) => x.job.id === id);
    else v = vs.filter((x) => x.kind === 'up' && x.ok).sort((a, b) => b.income - a.income)[0];
    if (!v) return { ok: false, reason: id ? 'bad-id' : 'reqs', state: s };
    if (!v.ok) return { ok: false, reason: 'reqs', state: s };
    const next = { ...s, job: v.job.id };
    return { ok: true, state: next, job: v.job, income: L.tapIncome(next), kind: v.kind, before: L.tapIncome(s) };
  };

  // Аренда списывается каждый вечер за выбранное жильё, а утром это же жильё даёт энергию.
  // Поэтому переезд бесплатный и работает со следующего утра.
  L.moveHousing = function (s, id) {
    const target = find(C().housing, id);
    if (!target || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (id === s.housing) return { ok: false, reason: 'same', state: s };
    return { ok: true, state: { ...s, housing: id } };
  };

  L.endDay = function (s) {
    if (s.over) return { ok: false, reason: 'over', state: s };
    const c = C();
    const bills = L.dueBills(s);
    const total = bills.reduce((a, b) => a + b.amount, 0);
    const rep = { day: s.day, bills, total, earned: s.today.earned, taps: s.today.taps, cashBefore: s.cash, startCash: s.today.startCash != null ? s.today.startCash : s.cash, sold: [], passive: [], passiveTotal: 0, news: [] };

    // Если ситуация осталась без ответа, берём первый бесплатный вариант
    if (s.choice) {
      const def = L.choiceDef(s.choice.id);
      const auto = def && def.options ? L.resolveChoice(s, L.defaultOptionIndex(def)) : null;
      s = auto && auto.ok ? auto.state : { ...s, choice: null };
    }
    rep.spent = s.today.spent || 0; // учёба и одежда за день
    rep.goals = s.today.goals || 0; // награды за цели, которые игрок забрал за день
    rep.choiceNet = s.today.choice || 0; // итог ситуаций с выбором, которые игрок решил сегодня
    let seed = s.rng >>> 0;
    const rnd = () => {
      const o = nextRand(seed);
      seed = o.seed;
      return o.value;
    };

    // 1. Доход от активов за день: дивиденды, аренда, прибыль бизнеса
    let cur = s;
    const pas = L.passive(cur, rnd);
    rep.passive = pas.lines;
    rep.passiveTotal = pas.total;
    rep.news = rep.news.concat(pas.news);
    const depLine = pas.lines.find((x) => x.id === 'deposits');
    cur = { ...cur, cash: cur.cash + pas.total, stats: { ...cur.stats, passive: (cur.stats.passive || 0) + Math.max(0, pas.total), depositInterest: (cur.stats.depositInterest || 0) + (depLine ? depLine.amount : 0) } };
    // срочные вклады, у которых вышел срок, возвращаются на карту ещё до оплаты счетов
    const mat = L.matureDeposits(cur);
    cur = mat.state;
    mat.closed.forEach((d) => rep.news.push(G.t('Вклад закрыт: ') + L.depositDef(d.kind).name + G.t(', на карту вернулось ') + G.util.money(d.balance) + '.'));

    // 2. Если денег на счета не хватает, продаём имущество
    if (cur.cash < total) {
      const lq = L.liquidate(cur, total);
      cur = lq.state;
      rep.sold = lq.sold;
    }
    if (rep.sold.length) cur = { ...cur, credit: { ...cur.credit, penalty: (cur.credit.penalty || 0) + C().bank.rating.forcedPenalty } }; // платёж закрывали продажей имущества
    if (cur.cash < total) {
      rep.bankrupt = true;
      rep.shortfall = total - cur.cash;
      return { ok: true, state: { ...cur, rng: seed, over: 'bankrupt', lastReport: rep }, report: rep };
    }

    const fed = L.foodOf(cur).id !== 'none';
    // Если пришлось продать машину, транспорт мог смениться: счёт за него уже посчитан по старому
    let next = {
      ...cur,
      day: s.day + 1,
      cash: cur.cash - total,
      fed,
      sick: false,
      stats: { ...cur.stats, spent: cur.stats.spent + total },
      today: { earned: 0, taps: 0, spent: 0, choice: 0, goals: 0, startCash: 0 },
      lastReport: rep,
    };

    // кредиты: остаток и срок двигаются, штраф рейтинга рассасывается
    const adv = L.advanceLoans(next);
    next = { ...adv.state, credit: { ...adv.state.credit, penalty: Math.max(0, (adv.state.credit.penalty || 0) - C().bank.rating.penaltyDecay) }, stats: { ...adv.state.stats, interestPaid: (adv.state.stats.interestPaid || 0) + adv.interest } };
    adv.closed.forEach((l) => rep.news.push(G.t('Кредит погашен полностью. Кредитный рейтинг вырос.')));
    rep.loanInterest = adv.interest;

    // 3. Новые цены на завтра и износ машины
    const md = L.marketDay(next, rnd);
    next = { ...next, ...md.patch };
    rep.news = rep.news.concat(md.news);

    next.rivals = L.stepRivals(next.rivals || L.initRivals(next.day), rnd); // богачи страны тоже богатеют

    // 4. Случайное событие бывает только после оплаты счетов, поэтому оно не может довести до банкротства
    let energyAfter = 0;
    const fu = L.takeFollowUp(next, rnd); // продолжение истории важнее случайного события
    const ev = fu ? null : L.rollEvent(next, s.day, rnd, { earned: rep.earned });
    next.rng = seed;
    if (fu) {
      next = fu.state;
      if (fu.choice) rep.choice = fu.choice;
      else if (fu.ev) { rep.event = fu.ev; energyAfter = fu.ev.energy || 0; }
    } else if (ev && ev.choice) {
      next = L.startChoice(next, ev.id);
      rep.choice = { id: ev.id, title: ev.title, quest: ev.quest };
    } else if (ev) {
      next = { ...next, ...(ev.patch || {}), cash: next.cash + ev.cash };
      if (ev.earned) next.stats = { ...next.stats, earned: next.stats.earned + ev.earned };
      rep.event = { id: ev.id, title: ev.title, text: ev.text, cash: ev.cash };
    }
    next.energyMax = next.energy = L.calcMorningEnergy(next, fed);
    if (energyAfter) next.energy = clamp(next.energy + energyAfter, 0, Math.round(next.energyMax * 1.25));
    const hist = s.history.concat([{ day: s.day, net: L.netWorth(next) }]);
    next.history = hist.length > c.historyLimit ? hist.slice(hist.length - c.historyLimit) : hist;
    next.today = { earned: 0, taps: 0, spent: 0, choice: 0, goals: 0, startCash: next.cash }; // утренние наличные: от них считается итог следующего дня
    rep.cashAfter = next.cash;
    if (!next.won && L.wonNow(next)) {
      next.won = { day: next.day, net: L.netWorth(next) };
      rep.won = next.won;
    }
    // Итог дня: все доходы минус все расходы, включая ситуации и квесты. Вложения в имущество и акции считаются отдельно,
    // потому что это не расход, а обмен денег на актив.
    rep.eventCash = rep.event ? rep.event.cash || 0 : 0;
    rep.situations = rep.choiceNet + rep.eventCash;
    rep.dayTotal = rep.earned + rep.passiveTotal + rep.situations + rep.goals - rep.total - rep.spent;
    const soldSum = (rep.sold || []).reduce((a, x) => a + x.amount, 0);
    rep.invest = rep.cashAfter - rep.startCash - rep.dayTotal - soldSum;
    rep.energyNext = next.energy;
    rep.sick = next.sick;
    return { ok: true, state: next, report: rep };
  };

  // ---------- Сохранение ----------
  L.serialize = (s) => JSON.stringify({ version: C().saveVersion, state: s });

  // Миграции: ключ = версия, с которой переходим на следующую.
  const MIGRATIONS = {
    // 1 -> 2: аренда стала ежедневной, недельный цикл больше не нужен
    1: (st) => {
      const out = { ...st };
      delete out.rentSince;
      return out;
    },
    // 2 -> 3: навыки с прогрессом, события, болезнь. Новые поля подставятся значениями по умолчанию.
    2: (st) => st,
    // 3 -> 4: рынки. Рынок, портфель и имущество подставятся значениями по умолчанию (цены нарисует newGame).
    3: (st) => st,
    // 4 -> 5: ситуации с выбором (choice, later) подставятся значениями по умолчанию
    4: (st) => st,
    // 5 -> 6: новая карьерная лестница (старые id должностей сохранены), итог дня считается от today.startCash
    5: (st) => ({ ...st, today: { ...(st.today || {}), startCash: st.cash } }),
    // 6 -> 7: банк (вклады, кредиты, рейтинг), соперники и победа подставятся значениями по умолчанию
    6: (st) => st,
    // 7 -> 8: у игрока появились персонаж, страна и валюта. Недостающее подставится значениями по умолчанию.
    7: (st) => st,
    // 8 -> 9: цели (опыт, награды, ежедневные миссии) подставятся значениями по умолчанию
    8: (st) => st,
  };

  function merge(base, over) {
    if (Array.isArray(base) || base === null || typeof base !== 'object') return over === undefined ? base : over;
    const out = { ...base };
    if (over && typeof over === 'object' && !Array.isArray(over)) {
      for (const k of Object.keys(over)) out[k] = k in base ? merge(base[k], over[k]) : over[k];
    }
    return out;
  }

  // Возвращает состояние или null, если сохранение битое
  L.deserialize = function (raw) {
    try {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!data || typeof data !== 'object' || !data.state || typeof data.state !== 'object') return null;
      let st = data.state;
      for (let v = data.version || 0; v < C().saveVersion; v++) if (MIGRATIONS[v]) st = MIGRATIONS[v](st);
      const p = st.player || {};
      const base = L.newGame({ name: p.name, gender: p.gender, avatar: p.avatar, country: p.country, currency: p.currency });
      const s = merge(base, st);
      s.player = L.makeProfile(s.player);
      s.v = C().saveVersion;
      if (!Number.isFinite(s.cash) || !Number.isFinite(s.day) || s.day < 1) return null;
      if (!find(C().housing, s.housing)) s.housing = C().startHousing;
      if (!find(C().foods, s.food)) s.food = C().startFood;
      if (s.car && !L.carDef(s.car.id)) s.car = null;
      const t = find(C().transports, s.transport);
      if (!t || L.transportLocked(s, t)) s.transport = C().startTransport;
      if (!find(C().jobs, s.job)) s.job = C().startJob;
      if (!st.rivals) s.rivals = L.initRivals(s.day); // сохранения до этапа 4: соперники догоняют текущий день
      s.cash = Math.round(s.cash);
      s.energy = clamp(Math.round(s.energy), 0, 9999);
      return L.ensureDaily ? L.ensureDaily(s) : s;
    } catch (e) {
      return null;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
