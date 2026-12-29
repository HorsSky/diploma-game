// Симулятор: за сколько дней можно набрать €1 млн. Бот играет через настоящую логику игры (state.js, market.js, bank.js).
// Запуск: node tools/sim-million.js [samples] [seeds]
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = vm.createContext({ console, Math, JSON, String, Number, Object, Array, Date });
for (const f of ['i18n.js', 'config.js', 'util.js', 'state.js', 'market.js', 'events.js', 'bank.js', 'rivals.js', 'goals.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const G = ctx.Game;
const L = G.logic;
const C = G.CONFIG;
const GOAL = 100000000; // €1 млн в центах
const SK = ['education', 'communication', 'endurance', 'finance', 'trading', 'business'];

// Лучшее сочетание жилья, еды и транспорта на завтра: максимум (энергия × доход за тап − расходы) при запасе наличных
function pickLife(s) {
  const tap = L.tapIncome(s);
  let best = null;
  for (const h of C.housing) for (const f of C.foods) for (const t of C.transports) {
    if (t.locked) continue;
    const probe = { ...s, housing: h.id, food: f.id, transport: t.id, sick: false };
    const energy = L.energyParts(probe, f.id !== 'none').total;
    const cost = h.rent * (s.rentMult || 1) + f.cost + t.cost;
    const val = energy * tap - cost;
    if (!best || val > best.val) best = { h: h.id, f: f.id, t: t.id, val, cost };
  }
  return best;
}

function dailyBills(s) {
  return L.dueBills(s).reduce((a, b) => a + b.amount, 0);
}

function play(theta, seed, maxDays) {
  let s = L.newGame({ seed });
  const upd = (r) => { if (r && r.ok) s = r.state; return r && r.ok; };
  while (s.day <= maxDays && !s.over) {
    const net = L.netWorth(s);
    if (net >= GOAL) return { day: s.day, s };

    // 1. Учёба: часть энергии на навык, который ещё ниже цели
    const need = SK.find((k) => L.skillLevel(s, k) < theta.target[k]);
    const order = theta.order.find((k) => L.skillLevel(s, k) < theta.target[k]);
    const sk = order || need;
    if (sk && theta.study > 0) {
      const n = Math.floor(s.energy * theta.study);
      if (n > 0 && s.cash > 0) upd(L.study(s, sk, n));
    }
    // 2. Одежда под цель
    while (s.clothes < theta.clothes && L.nextClothes(s) && s.cash >= L.nextClothes(s).cost * theta.clothesCash) { if (!upd(L.buyClothes(s))) break; }
    // 3. Повышение
    for (let g = 0; g < 12; g++) {
      const vs = L.vacancies(s).filter((v) => v.ok && v.income > L.tapIncome(s));
      if (!vs.length) break;
      vs.sort((a, b) => b.income - a.income);
      if (!upd(L.promote(s, vs[0].job.id))) break;
    }
    // 4. Тапы на остаток энергии
    if (s.energy > 0) upd(L.tap(s, s.energy));

    // 5. Инвестиции и кредиты
    const reserve = dailyBills(s) * theta.reserveDays;
    for (let guard = 0; guard < 40; guard++) {
      const cands = [];
      for (const b of C.market.business.list) {
        if (!L.reqsOk(s, b.req) || L.bizCount(s, b.id) >= C.market.business.maxCount) continue;
        const price = L.bizBuyPrice(s, b.id);
        cands.push({ kind: 'biz', id: b.id, price, y: L.bizProfit(s, b.id) / price });
      }
      for (const e of C.market.estate.list) {
        if (!L.reqsOk(s, e.req)) continue;
        const price = L.estateValue(s, e.id);
        cands.push({ kind: 'est', id: e.id, price, y: L.estateRent(s, e.id) / price * theta.estateW });
      }
      if (!cands.length) break;
      cands.sort((a, b) => b.y - a.y);
      const top = cands.find((c) => c.y > 0);
      if (!top) break;
      const free = s.cash - reserve;
      if (free >= top.price) {
        upd(top.kind === 'biz' ? L.buyBiz(s, top.id) : L.buyEstate(s, top.id));
        continue;
      }
      // не хватает денег: берём кредит, если актив выгоднее процентов
      const rate = L.loanRate(s);
      if (theta.lev > 0 && top.y > rate * theta.margin) {
        const lack = top.price - free;
        const avail = L.creditAvailable(s) * theta.lev;
        const amount = Math.ceil(lack / (1 - C.bank.loan.fee));
        if (amount <= avail && amount >= C.bank.loan.minLoan) {
          if (upd(L.takeLoan(s, amount, theta.term))) continue;
        }
      }
      break;
    }

    // 6. Жильё, еда, транспорт на завтра
    const life = pickLife(s);
    if (life && s.cash > life.cost * 3) {
      if (s.housing !== life.h) upd(L.moveHousing(s, life.h));
      upd(L.setFood(s, life.f));
      upd(L.setTransport(s, life.t));
    }

    const r = L.endDay(s);
    if (!r.ok) break;
    s = r.state;
  }
  return { day: s.over ? Infinity : (L.netWorth(s) >= GOAL ? s.day : Infinity), s };
}

function randTheta(rng) {
  const target = {};
  SK.forEach((k) => { target[k] = 1 + Math.floor(rng() * 9); });
  const order = SK.slice().sort(() => rng() - 0.5);
  return {
    target, order,
    study: [0, 0.25, 0.5, 0.75, 1][Math.floor(rng() * 5)],
    clothes: Math.floor(rng() * 4),
    clothesCash: 1 + rng() * 4,
    reserveDays: rng() * 8,
    lev: [0, 0.5, 0.8, 1][Math.floor(rng() * 4)],
    term: [30, 90, 180, 365][Math.floor(rng() * 4)],
    margin: 1 + rng() * 2,
    estateW: 0.5 + rng(),
  };
}

function mutate(t, rng) {
  const n = JSON.parse(JSON.stringify(t));
  const k = Math.floor(rng() * 8);
  const sk = SK[Math.floor(rng() * SK.length)];
  if (k === 0) n.target[sk] = Math.max(1, Math.min(10, n.target[sk] + (rng() < 0.5 ? -1 : 1)));
  else if (k === 1) { const i = Math.floor(rng() * 5); [n.order[i], n.order[i + 1]] = [n.order[i + 1], n.order[i]]; }
  else if (k === 2) n.study = Math.max(0, Math.min(1, n.study + (rng() - 0.5) * 0.5));
  else if (k === 3) n.clothes = Math.max(0, Math.min(5, n.clothes + (rng() < 0.5 ? -1 : 1)));
  else if (k === 4) n.reserveDays = Math.max(0, n.reserveDays + (rng() - 0.5) * 3);
  else if (k === 5) n.lev = Math.max(0, Math.min(1, n.lev + (rng() - 0.5) * 0.4));
  else if (k === 6) n.margin = Math.max(1, n.margin + (rng() - 0.5));
  else n.term = [30, 90, 180, 365][Math.floor(rng() * 4)];
  return n;
}

function score(theta, seeds, maxDays) {
  let sum = 0, ok = 0;
  const days = [];
  for (const sd of seeds) {
    const r = play(theta, sd, maxDays);
    days.push(r.day);
    sum += isFinite(r.day) ? r.day : maxDays * 2;
    if (isFinite(r.day)) ok++;
  }
  return { mean: sum / seeds.length, ok, days };
}

module.exports = { play, score, randTheta, mutate, SK };

if (require.main === module) {
  let seedState = 12345;
  const rng = () => { seedState = (seedState * 1664525 + 1013904223) >>> 0; return seedState / 4294967296; };
  const samples = Number(process.argv[2]) || 200;
  const seeds = (process.argv[3] ? process.argv[3].split(',').map(Number) : [1, 2, 3, 4]);
  const maxDays = 700;
  let pool = [];
  const t0 = Date.now();
  const start = process.env.START ? JSON.parse(fs.readFileSync(process.env.START, 'utf8')) : null;
  if (start) pool.push({ th: start.th, sc: score(start.th, seeds, maxDays) });
  for (let i = 0; i < (start ? 0 : samples); i++) {
    const th = randTheta(rng);
    const sc = score(th, seeds, maxDays);
    pool.push({ th, sc });
  }
  pool.sort((a, b) => a.sc.mean - b.sc.mean);
  console.log('случайный поиск:', samples, 'проб за', Math.round((Date.now() - t0) / 1000), 'с; лучшие средние дни:', pool.slice(0, 5).map((p) => Math.round(p.sc.mean)).join(', '));
  let best = pool[0];
  for (let i = 0; i < samples; i++) {
    const th = mutate(best.th, rng);
    const sc = score(th, seeds, maxDays);
    if (sc.mean < best.sc.mean) { best = { th, sc }; console.log('улучшение', Math.round(sc.mean), sc.days.join(',')); }
  }
  console.log(JSON.stringify(best, null, 1));
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(best));
}
