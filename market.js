/*
 * Рынки: акции, авто, недвижимость, бизнес, пассивный доход и продажа имущества при нехватке денег.
 * Все функции чистые: принимают состояние и возвращают { ok, state, ... } без мутаций. Деньги в центах.
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = G.logic;
  const C = () => G.CONFIG;
  const M = () => C().market;
  const find = (list, id) => list.find((x) => x.id === id);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lvl = (s, id) => (s.skills && s.skills[id]) || 1;

  // Нормальное случайное число из двух равномерных (Бокс-Мюллер)
  function gauss(rnd) {
    const u1 = Math.max(1e-9, rnd());
    const u2 = rnd();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  // Требования для покупки: навыки и одежда, в том же виде, что и у должностей
  L.reqList = (s, req) =>
    Object.keys(req || {}).map((k) => {
      const need = req[k];
      const have = k === 'clothes' ? s.clothes : lvl(s, k);
      return { key: k, need, have, ok: have >= need };
    });
  L.reqsOk = (s, req) => L.reqList(s, req).every((r) => r.ok);

  // Что открывает навык на рынках (для экрана навыков)
  L.marketUnlocks = function (skillId) {
    const out = [];
    const m = M();
    if (skillId === 'finance') out.push({ name: G.t('Биржа'), level: m.stocks.minFinance });
    m.cars.forEach((x) => x.req[skillId] && out.push({ name: x.name, level: x.req[skillId] }));
    m.estate.list.forEach((x) => x.req[skillId] && out.push({ name: x.name, level: x.req[skillId] }));
    m.business.list.forEach((x) => x.req[skillId] && out.push({ name: x.name, level: x.req[skillId] }));
    return out;
  };

  // ---------- Комиссии ----------
  L.sellFee = function (s) {
    const m = M();
    return Math.max(m.sellFeeMin, m.sellFeeBase - m.sellFeePerTrading * (lvl(s, 'trading') - 1) - m.sellFeePerCommunication * (lvl(s, 'communication') - 1));
  };
  L.stockFee = function (s) {
    const c = M().stocks;
    return Math.max(c.feeMin, c.feeBase - c.feePerFinance * (lvl(s, 'finance') - 1));
  };

  // ---------- Динамика цен ----------
  function freshMarket() {
    const stocks = {};
    M().stocks.list.forEach((d) => (stocks[d.id] = { p: d.price, h: [d.price] }));
    return { re: { idx: 1, trend: 1 }, stocks };
  }

  // Один день рынка. Возвращает новый market и список новостей.
  function stepMarket(mk, rnd) {
    const cfg = M().stocks;
    const news = [];
    const common = gauss(rnd);
    let shock = 0;
    if (rnd() < cfg.shockChance) {
      const mag = cfg.shockMin + rnd() * (cfg.shockMax - cfg.shockMin);
      shock = rnd() < cfg.crashShare ? -mag : mag * 0.6;
      news.push(shock < 0 ? G.t('Обвал на бирже: рынок упал примерно на ') + Math.round(mag * 100) + '%.' : G.t('Ралли на бирже: рынок вырос примерно на ') + Math.round(mag * 60) + '%.');
    }
    const stocks = {};
    let top = null;
    cfg.list.forEach((d) => {
      const cur = mk.stocks[d.id] || { p: d.price, h: [d.price] };
      const z = gauss(rnd);
      const beta = clamp(d.sigma / 0.015, 0.5, 2.5);
      let lr = d.mu - (d.sigma * d.sigma) / 2 + d.sigma * (cfg.corr * common + Math.sqrt(1 - cfg.corr * cfg.corr) * z) + shock * beta;
      lr = clamp(lr, -0.35, 0.4);
      const p = Math.max(cfg.minPrice, Math.round(cur.p * Math.exp(lr)));
      const h = cur.h.concat([p]);
      stocks[d.id] = { p, h: h.length > cfg.historyDays ? h.slice(h.length - cfg.historyDays) : h };
      const ch = p / cur.p - 1;
      if (!top || Math.abs(ch) > Math.abs(top.ch)) top = { d, ch };
    });
    if (top && Math.abs(top.ch) >= 0.1) news.push(G.tf(top.ch > 0 ? '{name} подорожала на {p}% за день.' : '{name} подешевела на {p}% за день.', { name: top.d.name, p: Math.round(Math.abs(top.ch) * 100) }));
    const e = M().estate;
    const trend = mk.re.trend * (1 + e.trend);
    const idx = clamp(mk.re.idx * Math.exp(e.revert * Math.log(trend / mk.re.idx) + e.sigma * gauss(rnd) + shock * e.shockBeta), 0.4, 3);
    return { market: { re: { idx, trend }, stocks }, news };
  }
  L.stepMarket = stepMarket;

  // Стартовый рынок с прогретой историей цен. Возвращает { market, rng }.
  L.initMarket = function (seed) {
    let sd = seed >>> 0;
    const rnd = () => {
      const o = L.nextRand(sd);
      sd = o.seed;
      return o.value;
    };
    let mk = freshMarket();
    for (let i = 0; i < M().stocks.warmupDays; i++) mk = stepMarket(mk, rnd).market;
    return { market: mk, rng: sd };
  };

  // ---------- Акции ----------
  L.stockDef = (id) => find(M().stocks.list, id);
  L.stockPrice = (s, id) => s.market.stocks[id].p;
  L.stocksUnlocked = (s) => lvl(s, 'finance') >= M().stocks.minFinance;
  L.position = (s, id) => (s.portfolio && s.portfolio[id]) || { qty: 0, cost: 0 };

  L.maxBuyQty = function (s, id) {
    const p = L.stockPrice(s, id);
    return Math.max(0, Math.floor(s.cash / (p * (1 + L.stockFee(s)))));
  };

  L.buyStock = function (s, id, qty) {
    const d = L.stockDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (!L.stocksUnlocked(s)) return { ok: false, reason: 'locked', state: s };
    qty = Math.floor(qty);
    if (!(qty > 0)) return { ok: false, reason: 'qty', state: s };
    const price = L.stockPrice(s, id);
    const gross = price * qty;
    const fee = Math.round(gross * L.stockFee(s));
    if (s.cash < gross + fee) return { ok: false, reason: 'no-cash', state: s, price: gross + fee };
    const pos = L.position(s, id);
    const next = {
      ...s,
      cash: s.cash - gross - fee,
      portfolio: { ...s.portfolio, [id]: { qty: pos.qty + qty, cost: pos.cost + gross + fee } },
      stats: { ...s.stats, spent: s.stats.spent + fee },
    };
    return { ok: true, state: next, qty, price, gross, fee };
  };

  L.sellStock = function (s, id, qty) {
    const d = L.stockDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    const pos = L.position(s, id);
    qty = Math.min(Math.floor(qty), pos.qty);
    if (!(qty > 0)) return { ok: false, reason: 'qty', state: s };
    const price = L.stockPrice(s, id);
    const gross = price * qty;
    const fee = Math.round(gross * L.stockFee(s));
    const costPart = qty === pos.qty ? pos.cost : Math.round((pos.cost * qty) / pos.qty);
    const portfolio = { ...s.portfolio };
    if (qty === pos.qty) delete portfolio[id];
    else portfolio[id] = { qty: pos.qty - qty, cost: pos.cost - costPart };
    const next = { ...s, cash: s.cash + gross - fee, portfolio, stats: { ...s.stats, spent: s.stats.spent + fee } };
    return { ok: true, state: next, qty, price, gross, fee, proceeds: gross - fee, profit: gross - fee - costPart };
  };

  // ---------- Автомобили ----------
  L.carDef = (id) => find(M().cars, id);
  L.carOwned = (s) => (s.car ? { ...L.carDef(s.car.id), value: s.car.value } : null);
  L.carSellPrice = (s) => (s.car ? Math.round(s.car.value * (1 - L.sellFee(s))) : 0);

  L.buyCar = function (s, id) {
    const d = L.carDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (s.car && s.car.id === id) return { ok: false, reason: 'same', state: s };
    if (!L.reqsOk(s, d.req)) return { ok: false, reason: 'reqs', state: s };
    const credit = L.carSellPrice(s);
    const net = d.price - credit;
    if (s.cash < net) return { ok: false, reason: 'no-cash', state: s, price: net };
    const next = { ...s, cash: s.cash - net, car: { id, value: d.price }, stats: { ...s.stats, spent: s.stats.spent + Math.max(0, net) } };
    return { ok: true, state: next, car: d, price: d.price, credit, net };
  };

  L.sellCar = function (s) {
    if (!s.car || s.over) return { ok: false, reason: 'none', state: s };
    const proceeds = L.carSellPrice(s);
    const next = { ...s, cash: s.cash + proceeds, car: null, transport: s.transport === 'car' ? 'bus' : s.transport };
    return { ok: true, state: next, proceeds };
  };

  // ---------- Благотворительность ----------
  L.charityList = () => M().charity.list;
  L.charityDef = (id) => find(M().charity.list, id);
  L.charityDone = (s, id) => !!(s.charity && s.charity.done && s.charity.done[id]);
  L.charityLevel = (s) => (s.charity && s.charity.done ? M().charity.list.filter((d) => s.charity.done[d.id]).length : 0);
  L.charityPassive = (s) => 1 + M().charity.perkPassive * L.charityLevel(s); // множитель аренды и прибыли бизнеса
  L.charityOpen = (s) => L.charityLevel(s) > 0 || L.netWorth(s) >= M().charity.openAt;
  L.donate = function (s, id) {
    const d = L.charityDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (L.charityDone(s, id)) return { ok: false, reason: 'done', state: s };
    if (s.cash < d.cost) return { ok: false, reason: 'no-cash', state: s, price: d.cost };
    const next = { ...s, cash: s.cash - d.cost, charity: { ...s.charity, done: { ...(s.charity && s.charity.done), [id]: s.day } } };
    return { ok: true, state: next, item: d, price: d.cost };
  };

  // ---------- Недвижимость ----------
  L.estateDef = (id) => find(M().estate.list, id);
  L.estateCount = (s, id) => (s.estate && s.estate[id]) || 0;
  L.estateValue = (s, id) => Math.round(L.estateDef(id).price * s.market.re.idx); // цена одного объекта
  L.estateRent = (s, id) => Math.round(L.estateDef(id).rent * (1 + M().estate.rentFollow * (s.market.re.idx - 1)) * (1 + C().perks.tradingRent * (lvl(s, 'trading') - 1)) * L.charityPassive(s));
  L.estateSellPrice = (s, id) => Math.round(L.estateValue(s, id) * (1 - L.sellFee(s)));

  L.buyEstate = function (s, id) {
    const d = L.estateDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (!L.reqsOk(s, d.req)) return { ok: false, reason: 'reqs', state: s };
    const price = L.estateValue(s, id);
    if (s.cash < price) return { ok: false, reason: 'no-cash', state: s, price };
    const next = { ...s, cash: s.cash - price, estate: { ...s.estate, [id]: L.estateCount(s, id) + 1 } };
    return { ok: true, state: next, item: d, price };
  };

  // ---------- Массовая покупка ----------
  // Какие кнопки ×N уже открыты навыком. kind: 'estate' | 'biz'. Возвращает [{ n: 5 | 10 | 50 | 'all', lvl, open }]
  L.bulkSteps = function (s, kind) {
    const b = M().bulk;
    const have = lvl(s, kind === 'estate' ? b.estateSkill : b.bizSkill);
    return b.steps.map((x) => ({ n: x.n, lvl: x.lvl, open: have >= x.lvl }));
  };
  L.bulkSkill = (kind) => (kind === 'estate' ? M().bulk.estateSkill : M().bulk.bizSkill);
  // Сколько объектов можно купить на все деньги
  L.estateMax = (s, id) => Math.max(0, Math.floor(s.cash / L.estateValue(s, id)));
  // Сколько единиц бизнеса можно купить сейчас (цена растёт с каждой, всего не больше maxCount) и сколько это стоит
  L.bizMax = function (s, id) {
    const room = Math.max(0, M().business.maxCount - L.bizCount(s, id));
    let cash = s.cash;
    let n = 0;
    let total = 0;
    while (n < room) {
      const p = bizUnitPrice(L.bizDef(id), L.bizCount(s, id) + n);
      if (cash < p) break;
      cash -= p; total += p; n++;
    }
    return { n, total, room };
  };
  L.buyEstateMany = function (s, id, qty) {
    qty = Math.floor(qty);
    if (!(qty >= 1)) return { ok: false, reason: 'bad-qty', state: s };
    let cur = s, total = 0;
    for (let i = 0; i < qty; i++) {
      const r = L.buyEstate(cur, id);
      if (!r.ok) return { ok: false, reason: r.reason, state: s, price: total + (r.price || 0) + L.estateValue(s, id) * (qty - i - 1) };
      cur = r.state; total += r.price;
    }
    return { ok: true, state: cur, item: L.estateDef(id), count: qty, price: total };
  };
  L.buyBizMany = function (s, id, qty) {
    qty = Math.floor(qty);
    if (!(qty >= 1)) return { ok: false, reason: 'bad-qty', state: s };
    let cur = s, total = 0;
    for (let i = 0; i < qty; i++) {
      const r = L.buyBiz(cur, id);
      if (!r.ok) return { ok: false, reason: r.reason, state: s, price: total + (r.price || 0) };
      cur = r.state; total += r.price;
    }
    return { ok: true, state: cur, item: L.bizDef(id), count: qty, price: total };
  };

  L.sellEstate = function (s, id) {
    const d = L.estateDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    const n = L.estateCount(s, id);
    if (n <= 0) return { ok: false, reason: 'none', state: s };
    const proceeds = L.estateSellPrice(s, id);
    const estate = { ...s.estate };
    if (n === 1) delete estate[id];
    else estate[id] = n - 1;
    return { ok: true, state: { ...s, cash: s.cash + proceeds, estate }, item: d, proceeds };
  };

  // ---------- Бизнес ----------
  L.bizDef = (id) => find(M().business.list, id);
  L.bizCount = (s, id) => (s.business && s.business[id]) || 0;
  const bizUnitPrice = (d, k) => Math.round(d.price * Math.pow(M().business.priceGrowth, k)); // цена k-й по счёту единицы (с нуля)
  L.bizBuyPrice = (s, id) => bizUnitPrice(L.bizDef(id), L.bizCount(s, id));
  L.bizSellPrice = (s, id) => {
    const n = L.bizCount(s, id);
    return n > 0 ? Math.round(bizUnitPrice(L.bizDef(id), n - 1) * M().business.resale) : 0;
  };
  L.bizValue = (s, id) => {
    let v = 0;
    for (let k = 0; k < L.bizCount(s, id); k++) v += Math.round(bizUnitPrice(L.bizDef(id), k) * M().business.resale);
    return v;
  };
  // Ожидаемая прибыль одной единицы в день с учётом навыка
  L.bizProfit = (s, id) => Math.round(L.bizDef(id).profit * (1 + M().business.profitPerLevel * (lvl(s, 'business') - 1)) * L.charityPassive(s));

  L.buyBiz = function (s, id) {
    const d = L.bizDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    if (!L.reqsOk(s, d.req)) return { ok: false, reason: 'reqs', state: s };
    if (L.bizCount(s, id) >= M().business.maxCount) return { ok: false, reason: 'max', state: s };
    const price = L.bizBuyPrice(s, id);
    if (s.cash < price) return { ok: false, reason: 'no-cash', state: s, price };
    const next = { ...s, cash: s.cash - price, business: { ...s.business, [id]: L.bizCount(s, id) + 1 } };
    return { ok: true, state: next, item: d, price };
  };

  L.sellBiz = function (s, id) {
    const d = L.bizDef(id);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    const n = L.bizCount(s, id);
    if (n <= 0) return { ok: false, reason: 'none', state: s };
    const proceeds = L.bizSellPrice(s, id);
    const business = { ...s.business };
    if (n === 1) delete business[id];
    else business[id] = n - 1;
    return { ok: true, state: { ...s, cash: s.cash + proceeds, business }, item: d, proceeds };
  };

  // ---------- Стоимость активов ----------
  L.assets = function (s) {
    let stocks = 0;
    for (const id of Object.keys(s.portfolio || {})) {
      const d = L.stockDef(id);
      if (d) stocks += s.portfolio[id].qty * L.stockPrice(s, id);
    }
    const car = s.car ? s.car.value : 0;
    let estate = 0;
    for (const id of Object.keys(s.estate || {})) if (L.estateDef(id)) estate += L.estateCount(s, id) * L.estateValue(s, id);
    let business = 0;
    for (const id of Object.keys(s.business || {})) if (L.bizDef(id)) business += L.bizValue(s, id);
    return { stocks, car, estate, business, total: stocks + car + estate + business };
  };

  // ---------- Пассивный доход ----------
  // Ожидаемый доход в день без случайных колебаний: для подсказок в интерфейсе
  L.passiveForecast = function (s) {
    let div = 0;
    for (const d of M().stocks.list) {
      const pos = L.position(s, d.id);
      if (pos.qty && d.div) div += Math.round(pos.qty * L.stockPrice(s, d.id) * d.div * (1 + M().stocks.dividendPerFinance * (lvl(s, 'finance') - 1)));
    }
    let rent = 0;
    for (const d of M().estate.list) rent += L.estateCount(s, d.id) * L.estateRent(s, d.id);
    let biz = 0;
    for (const d of M().business.list) biz += L.bizCount(s, d.id) * L.bizProfit(s, d.id);
    return { dividends: div, rent, business: biz, total: div + rent + biz };
  };

  // Фактический доход за вечер. rnd нужен для колебаний прибыли бизнеса.
  L.passive = function (s, rnd) {
    const f = L.passiveForecast(s);
    const b = M().business;
    const lines = [];
    const news = [];
    if (f.dividends) lines.push({ id: 'dividends', label: G.t('Дивиденды'), amount: f.dividends });
    if (f.rent) lines.push({ id: 'rent', label: G.t('Аренда недвижимости'), amount: f.rent });
    let biz = 0;
    for (const d of b.list) {
      const n = L.bizCount(s, d.id);
      if (!n) continue;
      const base = n * L.bizProfit(s, d.id);
      let amount;
      if (rnd && rnd() < b.crisisChance) {
        amount = -Math.round(base * b.crisisMult);
        news.push(d.name + G.t(': неудачный день, проверка и ремонт ушли в минус.'));
      } else {
        const m = rnd ? clamp(1 + b.noise * gauss(rnd), 0.3, 2) : 1;
        amount = Math.round(base * m);
      }
      biz += amount;
    }
    if (biz || f.business) lines.push({ id: 'business', label: G.t('Прибыль бизнеса'), amount: biz });
    const total = lines.reduce((a, l) => a + l.amount, 0);
    return { lines, total, news };
  };

  // ---------- Продажа имущества при нехватке денег ----------
  // Продаём по очереди: акции, машина, недвижимость, бизнес, пока наличных не станет хотя бы target.
  L.liquidate = function (s, target) {
    let cur = s;
    const sold = [];
    const record = (label, amount) => sold.push({ label, amount });
    const enough = () => cur.cash >= target;
    const stockIds = () =>
      Object.keys(cur.portfolio || {})
        .filter((id) => L.stockDef(id))
        .sort((a, b) => cur.portfolio[b].qty * L.stockPrice(cur, b) - cur.portfolio[a].qty * L.stockPrice(cur, a));
    for (const id of stockIds()) {
      if (enough()) break;
      const pos = L.position(cur, id);
      const per = L.stockPrice(cur, id) * (1 - L.stockFee(cur));
      const qty = Math.min(pos.qty, Math.max(1, Math.ceil((target - cur.cash) / per)));
      const r = L.sellStock(cur, id, qty);
      if (r.ok) { cur = r.state; record(G.t('Акции ') + L.stockDef(id).ticker + ' × ' + r.qty, r.proceeds); }
    }
    if (!enough() && cur.car) {
      const name = L.carDef(cur.car.id).name;
      const r = L.sellCar(cur);
      if (r.ok) { cur = r.state; record(name, r.proceeds); }
    }
    const small = (ids, value) => ids.sort((a, b) => value(a) - value(b));
    for (const id of small(Object.keys(cur.estate || {}), (i) => L.estateValue(cur, i))) {
      while (!enough() && L.estateCount(cur, id) > 0) {
        const r = L.sellEstate(cur, id);
        if (!r.ok) break;
        cur = r.state;
        record(r.item.name, r.proceeds);
      }
    }
    for (const id of small(Object.keys(cur.business || {}), (i) => L.bizSellPrice(cur, i))) {
      while (!enough() && L.bizCount(cur, id) > 0) {
        const r = L.sellBiz(cur, id);
        if (!r.ok) break;
        cur = r.state;
        record(r.item.name, r.proceeds);
      }
    }
    return { state: cur, sold, enough: enough() };
  };

  // Ежедневное обновление цен и амортизации. Возвращает { patch, news }.
  L.marketDay = function (s, rnd) {
    const r = stepMarket(s.market, rnd);
    const patch = { market: r.market };
    if (s.car) patch.car = { ...s.car, value: Math.round(s.car.value * (1 - L.carDef(s.car.id).dep)) };
    return { patch, news: r.news };
  };
})(typeof window !== 'undefined' ? window : globalThis);
