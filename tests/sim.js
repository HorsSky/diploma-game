// Бот-симулятор для проверки темпа: node tests/sim.js
// Бот каждый день выбирает самую выгодную комбинацию жилья/еды/дороги, учится под требования следующей должности,
// покупает одежду при запасе денег, повышается и тратит остаток энергии на работу.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = vm.createContext({ console, Math, JSON, String, Number, Object, Array, Date });
for (const f of ['config.js', 'util.js', 'state.js', 'market.js', 'events.js', 'bank.js', 'rivals.js', 'goals.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const G = ctx.Game;
const L = G.logic;
const C = G.CONFIG;
const U = G.util;

// GOALS=1: бот забирает награды целей каждый день, а счётчики копятся так же, как в store.dispatch
const GOALS = !!process.env.GOALS;
if (GOALS) {
  for (const n of ['openDeposit', 'takeLoan', 'repayLoan', 'buyStock', 'sellStock', 'buyEstate', 'buyBiz', 'buyCar', 'study', 'promote', 'resolveChoice', 'lottery', 'endDay']) {
    const orig = L[n];
    L[n] = function (s) {
      const r = orig.apply(this, arguments);
      if (r && r.ok && r.state) r.state = L.trackGoals(s, r.state, n, r);
      return r;
    };
  }
}

function bestSetup(s) {
  let best = null;
  for (const h of C.housing) {
    for (const f of C.foods) {
      for (const t of C.transports) {
        if (t.locked) continue;
        const s2 = { ...s, housing: h.id, food: f.id, transport: t.id, sick: false };
        const fed = f.id !== 'none';
        const energy = L.energyParts(s2, fed).total;
        const bills = L.dueBills(s2).reduce((a, b) => a + b.amount, 0);
        const net = L.tapIncome(s2) * energy - bills;
        if (!best || net > best.net) best = { net, h, f, t };
      }
    }
  }
  return best;
}

const INVEST = process.argv[3] !== 'work';
const CREDIT = process.argv[4] === 'credit'; // бот берёт кредиты под доходные активы и гасит их досрочно
const MARKS = [10000, 100000, 1000000, 10000000, 100000000, 1000000000];
function run(seed, maxDays) {
  const snaps = {};
  let s = L.newGame({ name: 'Бот', gender: 'm', seed });
  const reached = { 0: 1 };
  const picks = {};
  let loansTaken = 0;
  const marks = {};
  for (let day = 1; day <= maxDays && !s.over; day++) {
    if (GOALS && process.env.DBG && seed === 1) { for (const id of L.goalsView(s).readyIds) { const r = L.claimGoal(s, id); if (r.ok) { s = r.state; console.log('claim d' + day, id, U.money(r.reward, { round: true }), '+bonus', U.money(r.bonus, { round: true })); } } }
    if (GOALS) { const cl = L.claimAllGoals(s); if (cl.ok) s = cl.state; }
    if (GOALS && process.env.DBG && seed === 1 && [20, 40, 60, 80, 100, 150].includes(day)) console.log('day', day, 'net', U.money(L.netWorth(s), { round: true }), 'goalCash', U.money(s.stats.goalCash || 0, { round: true }), 'xp', JSON.stringify(s.goals.xp), 'perk', (L.goalIncome(s) * 100).toFixed(1) + '%', 'dailyDone', s.goals.dailyDone);
    // выбираем лучшее жильё, еду и дорогу, но так, чтобы запаса хватало хотя бы на 5 дней
    const b = bestSetup(s);
    const need = (b.h.rent + b.f.cost + b.t.cost) * 5;
    if (s.cash > need * 2) s = { ...s, housing: b.h.id, food: b.f.id, transport: b.t.id };
    // повышение
    while (L.canPromote(s)) {
      const r = L.promote(s);
      s = r.state;
      if (!reached[L.jobOf(s).tier]) reached[L.jobOf(s).tier] = day;
      picks[s.job] = (picks[s.job] || 0) + 1;
    }
    // смена профиля, если на своём уровне есть доступная вакансия с большим доходом
    const side = L.vacancies(s).filter((v) => v.kind === 'side' && v.ok && v.income > L.tapIncome(s) * 1.03).sort((a, b) => b.income - a.income)[0];
    if (side) s = L.promote(s, side.job.id).state;
    // банк: гасим займы, когда есть свободные деньги, лишние деньги кладём на накопительный счёт
    if (CREDIT) for (const l of s.loans.slice()) { const r = L.repayLoan(s, l.uid, s.cash - L.forecast(s).total * 20 > l.balance ? l.balance : 0); if (r.ok) s = r.state; }
    // подготовка к следующей должности: берём вакансию, до которой меньше всего не хватает
    const ups = L.vacancies(s).filter((v) => v.kind === 'up').map((v) => ({ ...v, gap: v.reqs.reduce((a, r) => a + Math.max(0, r.need - r.have), 0) })).sort((a, b) => a.gap - b.gap || b.income - a.income);
    const nj = ups.length ? ups[0].job : null;
    if (nj) {
      const reserve = L.forecast(s).total * 10;
      for (const r of L.jobReqs(s, nj)) {
        if (r.ok) continue;
        if (r.key === 'clothes') {
          const price = L.nextClothes(s).cost;
          if (s.cash - price >= reserve) s = L.buyClothes(s).state;
        } else {
          const budget = Math.max(1, Math.floor(s.energy * 0.7)); // часть энергии на учёбу, остальное на работу
          const st = L.study(s, r.key, budget);
          if (st.ok && st.state.cash >= L.forecast(s).total * 5) s = st.state;
        }
      }
    }
    // выносливость выгодна, пока окупается примерно за 25 дней
    if (s.energy > 0 && s.skills.endurance < 6) {
      const st = L.study(s, 'endurance', 99999);
      if (st.ok && s.cash - st.spent > 20 * L.forecast(s).total) s = st.state;
    }
    // ---- инвестиции: лучший по доходности бизнес или недвижимость, запас на 15 дней счетов ----
    if (INVEST) {
      // сначала откладываем на одежду, которая нужна для следующей должности: карьера окупается быстрее активов
      const hold = nj && nj.req.clothes > s.clothes ? L.nextClothes(s).cost : 0;
      const reserve = L.forecast(s).total * 15 + hold;
      const all = [];
      for (const d of C.market.business.list) all.push({ kind: 'biz', d });
      for (const d of C.market.estate.list) all.push({ kind: 'est', d });
      const view = (c) => {
        const biz = c.kind === 'biz';
        const price = biz ? L.bizBuyPrice(s, c.d.id) : L.estateValue(s, c.d.id);
        const profit = biz ? L.bizProfit(s, c.d.id) : L.estateRent(s, c.d.id);
        const cap = biz ? L.bizCount(s, c.d.id) >= C.market.business.maxCount : false;
        return { ...c, price, yld: profit / price, cap, ok: L.reqsOk(s, c.d.req) };
      };
      // чего не хватает, чтобы открыть более доходный вариант, на который уже почти хватает денег
      let wish = all.map(view).filter((c) => !c.cap && !c.ok && s.cash - reserve >= c.price * 0.15).sort((a, b) => b.yld - a.yld)[0];
      let guard = 0;
      while (guard++ < 40) {
        const spare = s.cash - reserve;
        const views = all.map(view);
        // копим на более доходный открытый вариант, если до него недалеко
        const saveFor = views.filter((d) => !d.cap && d.ok && d.price > spare && d.price <= spare * 8).sort((a, b) => b.yld - a.yld)[0];
        const open = views.filter((c) => !c.cap && c.ok && spare >= c.price && (!wish || c.yld >= wish.yld * 0.9) && !(saveFor && saveFor.yld > c.yld * 1.2)).sort((a, b) => b.yld - a.yld);
        // кредит: если до самого доходного открытого актива не хватает денег, а доходность в разы выше ставки, берём заём
        if (CREDIT && !open.length) {
          const want = views.filter((c) => !c.cap && c.ok && c.price > spare && c.yld > L.loanRate(s) * 2.5).sort((a, b) => b.yld - a.yld)[0];
          if (want) {
            const need = Math.max(C.bank.loan.minLoan, want.price - spare);
            const avail = L.creditAvailable(s);
            if (need <= avail) {
              const t = L.takeLoan(s, Math.min(avail, Math.ceil(need * 1.03)), 365);
              if (t.ok) { s = t.state; loansTaken++; continue; }
            }
          }
        }
        if (!open.length) break;
        const c = open[0];
        const r = c.kind === 'biz' ? L.buyBiz(s, c.d.id) : L.buyEstate(s, c.d.id);
        if (!r.ok) break;
        s = r.state;
      }
      wish = wish && all.map(view).find((c) => c.d.id === wish.d.id && c.kind === wish.kind);
      if (wish && !wish.ok) {
        for (const r of L.reqList(s, wish.d.req)) {
          if (r.ok) continue;
          if (r.key === 'clothes') {
            const price = L.nextClothes(s).cost;
            if (s.cash - price >= reserve) s = L.buyClothes(s).state;
          } else {
            const st = L.study(s, r.key, Math.max(1, Math.floor(s.energy * 0.5)));
            if (st.ok && st.state.cash >= L.forecast(s).total * 5) s = st.state;
          }
        }
      }
    }
    s = L.tap(s, 99999).state;
    const net = L.netWorth(s);
    for (const m of MARKS) if (!marks[m] && net >= m * 100) marks[m] = day;
    s = L.endDay(s).state;
    if ([30, 60, 100, 200, 400, 800, 1500].includes(day)) snaps[day] = { act: s.stats.earned, pas: s.stats.passive || 0, net: L.netWorth(s), clothes: s.clothes, rank: L.rankOf(s), top: L.topRival(s), debt: L.debt(s), score: L.creditScore(s) };
  }
  return { s, reached, marks, snaps, picks, loansTaken };
}

const N_SEEDS = Number(process.env.SEEDS || 8);
const SEEDS = Array.from({ length: N_SEEDS }, (_, i) => i + 1);
const days = Number(process.argv[2]) || 500;
const rows = SEEDS.map((seed) => run(seed, days));
console.log('Первый день, когда бот достиг уровня лестницы (' + SEEDS.length + ' партий по ' + days + ' дней):');
for (let t = 0; t <= L.maxTier(); t++) {
  const ds = rows.map((r) => r.reached[t]).filter(Boolean).sort((a, b) => a - b);
  console.log('  ур. ' + String(t).padEnd(3) + L.jobsOfTier(t).map((j) => j.name).join(' / ').slice(0, 60).padEnd(62) + (ds.length ? 'день ' + ds[Math.floor(ds.length / 2)] + ' (' + ds.length + '/' + SEEDS.length + ')' : 'не достигнуто'));
}
const pk = {};
rows.forEach((r) => Object.keys(r.picks).forEach((k) => (pk[k] = (pk[k] || 0) + r.picks[k])));
console.log('Выбранные вакансии: ' + Object.keys(pk).map((k) => k + ' ' + pk[k]).join(', '));
const last = rows[0].s;
console.log('Капитал через ' + days + ' дней (партия 1): ' + U.compact(L.netWorth(last)) + ', должность: ' + L.jobOf(last).name + ', одежда ' + last.clothes + ', навыки ' + JSON.stringify(last.skills));
console.log('Дней до капитала (медиана по партиям, в скобках сколько достигли):');
for (const m of MARKS) {
  const ds = rows.map((r) => r.marks[m]).filter(Boolean).sort((a, b) => a - b);
  console.log('  ' + U.compact(m * 100).padEnd(10) + (ds.length ? 'день ' + ds[Math.floor(ds.length / 2)] + ' (' + ds.length + '/' + SEEDS.length + ')' : 'не достигнуто'));
}
const a0 = L.assets(last);
console.log('Структура партии 1: наличные ' + U.compact(last.cash) + ', бизнес ' + U.compact(a0.business) + ', недвижимость ' + U.compact(a0.estate) + ', бизнесы ' + JSON.stringify(last.business) + ', навыки ' + JSON.stringify(last.skills));

console.log('Доля пассивного дохода (аренда, прибыль, дивиденды) в общем доходе за всё время, медиана по партиям:');
for (const d of [30, 60, 100, 200, 400, 800, 1500]) {
  const v = rows.map((r) => r.snaps[d]).filter(Boolean);
  if (!v.length) continue;
  const sh = v.map((x) => x.pas / Math.max(1, x.pas + x.act)).sort((a, b) => a - b);
  const cl = v.map((x) => x.clothes).sort((a, b) => a - b);
  console.log('  день ' + String(d).padEnd(5) + 'пассив ' + Math.round(sh[Math.floor(sh.length / 2)] * 100) + '%, одежда ур. ' + cl[Math.floor(cl.length / 2)]);
}

console.log('Богачи и победа (победа: €1 млрд и первое место):');
const wins = rows.map((r) => r.s.won && r.s.won.day).filter(Boolean).sort((a, b) => a - b);
console.log('  победили ' + wins.length + ' из ' + SEEDS.length + (wins.length ? ', дни победы: ' + wins.join(', ') : ''));
for (const d of [100, 200, 400, 800, 1500]) {
  const v = rows.map((r) => r.snaps[d]).filter(Boolean);
  if (!v.length) continue;
  const rk = v.map((x) => x.rank).sort((a, b) => a - b);
  const top = v.map((x) => x.top).sort((a, b) => a - b);
  console.log('  день ' + String(d).padEnd(5) + 'место игрока (медиана) ' + rk[Math.floor(rk.length / 2)] + ' из 11, капитал лидера-соперника ' + U.compact(top[Math.floor(top.length / 2)]) + ', рейтинг ' + v.map((x) => x.score).sort()[Math.floor(v.length / 2)] + ', долг ' + U.compact(v.map((x) => x.debt).sort((a, b) => a - b)[Math.floor(v.length / 2)]));
}
if (CREDIT) console.log('  кредитов взято всего: ' + rows.reduce((a, r) => a + r.loansTaken, 0));
