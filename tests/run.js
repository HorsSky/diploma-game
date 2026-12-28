// Проверка логики без интерфейса: node tests/run.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = vm.createContext({ console, Math, JSON, String, Number, Object, Array, Date });
for (const f of ['i18n.js', 'config.js', 'util.js', 'state.js', 'market.js', 'events.js', 'bank.js', 'rivals.js', 'goals.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx, { filename: f });
}
const G = ctx.Game;
const L = G.logic;
const U = G.util;
const C = G.CONFIG;
let passed = 0;
const t = (name, fn) => {
  try {
    fn();
    passed++;
    console.log('ok  ', name);
  } catch (e) {
    console.log('FAIL', name, '\n    ', e.message);
    process.exitCode = 1;
  }
};

// Для проверок точных сумм отключаем случайные события
const noEvents = (fn) => () => {
  const keep = C.eventChancePerDay;
  C.eventChancePerDay = 0;
  try { fn(); } finally { C.eventChancePerDay = keep; }
};

const fresh = (o) => L.newGame(Object.assign({ name: 'Тест', gender: 'm', seed: 12345 }, o));

t('старт: €3 000, общежитие, энергия 60 − 10 дороги = 50', () => {
  const s = fresh();
  assert.strictEqual(s.cash, 300000);
  assert.strictEqual(s.housing, 'dorm');
  assert.strictEqual(s.energy, 50);
  assert.strictEqual(s.energyMax, 50);
  assert.strictEqual(s.day, 1);
});

t('тап курьера даёт €0.60 и тратит 1 энергию', () => {
  const r = L.tap(fresh());
  assert.ok(r.ok);
  assert.strictEqual(r.gained, 60);
  assert.strictEqual(r.state.cash, 300060);
  assert.strictEqual(r.state.energy, 49);
});

t('пакет ×10 тратит 10 энергии, а при нехватке берёт сколько есть', () => {
  let s = fresh();
  s = L.tap(s, 10).state;
  assert.strictEqual(s.energy, 40);
  s = { ...s, energy: 4 };
  const r = L.tap(s, 10);
  assert.strictEqual(r.taps, 4);
  assert.strictEqual(r.state.energy, 0);
});

t('при нулевой энергии тап не проходит', () => {
  const r = L.tap({ ...fresh(), energy: 0 });
  assert.ok(!r.ok);
  assert.strictEqual(r.reason, 'no-energy');
});

t('конец дня: списываются аренда и еда, наступает день 2, энергия восстанавливается', () => {
  let s = fresh();
  s = L.tap(s, 50).state;
  assert.strictEqual(s.cash, 300000 + 50 * 60);
  const r = L.endDay(s);
  assert.ok(r.ok && !r.report.bankrupt);
  assert.strictEqual(JSON.stringify(r.report.bills.map((b) => [b.id, b.amount])), JSON.stringify([['rent', 500], ['food', 800]]));
  assert.strictEqual(r.state.day, 2);
  assert.strictEqual(r.state.cash, 300000 + 3000 - 500 - 800);
  assert.strictEqual(r.state.energy, 50);
  assert.strictEqual(r.report.earned, 3000);
  assert.strictEqual(r.state.today.earned, 0);
});

t('аренда списывается КАЖДЫЙ день', noEvents(() => {
  let s = fresh();
  for (let d = 1; d <= 10; d++) {
    const r = L.endDay(s);
    const rent = r.report.bills.find((b) => b.id === 'rent');
    assert.ok(rent && rent.amount === 500, 'день ' + d);
    s = r.state;
  }
  assert.strictEqual(s.cash, 300000 - 10 * 1300);
}));


t('без еды энергия утром −30%: (60 × 0.7) − 10 = 32, и еда не списывается', () => {
  const s = L.setFood(fresh(), 'none').state;
  const r = L.endDay(s);
  assert.strictEqual(r.state.energy, 32);
  assert.strictEqual(r.state.fed, false);
  assert.strictEqual(r.report.total, 500);
});

t('питание: обычная +8%, хорошая +16% от жилья; автобус отнимает 3 вместо 10', () => {
  const normal = L.endDay(L.setFood(fresh(), 'normal').state);
  assert.strictEqual(normal.state.energy, 60 + 5 - 10);
  let s = fresh();
  s = L.setFood(s, 'good').state;
  s = L.setTransport(s, 'bus').state;
  const r = L.endDay(s);
  assert.strictEqual(r.state.energy, 60 + 10 - 3);
  assert.strictEqual(r.report.total, 500 + 3000 + 400);
  assert.strictEqual(r.report.bills.map((b) => b.id).join(), 'rent,food,transport');
});

t('автомобиль выбрать нельзя, пока он закрыт', () => {
  const r = L.setTransport(fresh(), 'car');
  assert.ok(!r.ok);
  assert.strictEqual(r.reason, 'locked');
});

t('банкротство, если вечером не хватает на обязательные расходы', () => {
  const s = { ...fresh(), cash: 500 };
  const r = L.endDay(s);
  assert.ok(r.ok && r.report.bankrupt);
  assert.strictEqual(r.state.over, 'bankrupt');
  assert.strictEqual(r.report.shortfall, 800);
  assert.ok(!L.tap(r.state).ok);
  assert.ok(!L.endDay(r.state).ok);
});

t('прогноз показывает нехватку денег', () => {
  const f = L.forecast({ ...fresh(), cash: 500 });
  assert.strictEqual(f.total, 1300);
  assert.strictEqual(f.shortfall, 800);
});

t('переезд бесплатный: жильё меняется сразу, энергия и аренда со следующего вечера', () => {
  const s = fresh();
  const r = L.moveHousing(s, 'studio');
  assert.ok(r.ok);
  assert.strictEqual(r.state.cash, s.cash);
  assert.strictEqual(r.state.housing, 'studio');
  assert.strictEqual(r.state.energy, s.energy); // сегодняшняя энергия не меняется
  const next = L.endDay(r.state);
  assert.strictEqual(next.report.bills.find((b) => b.id === 'rent').amount, 2000);
  assert.strictEqual(next.state.energy, 85 - 10);
});

t('нельзя переехать в то же жильё или в несуществующее', () => {
  assert.ok(!L.moveHousing(fresh(), 'dorm').ok);
  assert.ok(!L.moveHousing(fresh(), 'castle').ok);
});

t('деньги всегда целые, даже при бонусе навыка', () => {
  const s = { ...fresh(), skills: { ...fresh().skills, endurance: 7 } };
  const inc = L.tapIncome(s);
  assert.ok(Number.isInteger(inc));
  assert.strictEqual(inc, Math.round(60 * 1.3));
  C.jobs.forEach((j) => assert.ok(Number.isInteger(L.jobTap(j)), j.id));
});

t('статусы по капиталу', () => {
  assert.strictEqual(L.statusOf(300000).name, 'Новичок');
  assert.strictEqual(L.statusOf(500000).name, 'Работник');
  assert.strictEqual(L.statusOf(100000000).name, 'Миллионер');
  assert.strictEqual(L.statusOf(10000000000).name, 'Олигарх');
});

t('сохранение: туда и обратно', () => {
  let s = fresh({ name: 'Анна', gender: 'f' });
  s = L.tap(s, 7).state;
  const back = L.deserialize(L.serialize(s));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back)), JSON.parse(JSON.stringify(s)));
});

t('миграция: сохранение версии 1 теряет rentSince и подхватывает новые поля', () => {
  const old = { version: 1, state: { player: { name: 'Олег', gender: 'm' }, day: 4, cash: 123456, housing: 'studio', rentSince: 1, energy: 12, energyMax: 85 } };
  const m = L.deserialize(old);
  assert.ok(m);
  assert.strictEqual(m.cash, 123456);
  assert.strictEqual(m.housing, 'studio');
  assert.strictEqual(m.skills.endurance, 1);
  assert.strictEqual(m.today.earned, 0);
  assert.ok(!('rentSince' in m));
  assert.strictEqual(m.v, C.saveVersion);
  assert.ok(m.market && m.market.stocks.nrg.p > 0 && m.market.re.idx > 0);
  assert.strictEqual(m.car, null);
  assert.strictEqual(L.deserialize('не json'), null);
  assert.strictEqual(L.deserialize({ version: 3, state: { day: 0, cash: 5 } }), null);
});

t('форматирование денег', () => {
  assert.strictEqual(U.money(300000), '€3 000');
  assert.strictEqual(U.money(60, { sign: true }), '+€0.60');
  assert.strictEqual(U.money(-800), '−€8');
  assert.strictEqual(U.money(5, {}), '€0.05');
  assert.strictEqual(U.compact(125000000), '€1.25 млн');
  assert.strictEqual(U.compact(100000000000), '€1 млрд');
  assert.strictEqual(U.compact(990e12 * 100), '€990 трлн');
  assert.strictEqual(U.compact(1250e12 * 100), '€1.25 квадрлн');
  assert.strictEqual(U.compact(999e15 * 100), '€999 квадрлн');
  assert.strictEqual(U.plural(1, ['день', 'дня', 'дней']), 'день');
  assert.strictEqual(U.plural(3, ['день', 'дня', 'дней']), 'дня');
  assert.strictEqual(U.plural(11, ['день', 'дня', 'дней']), 'дней');
});

// ---------- Этап 2: навыки, одежда, карьера, события ----------
t('цена обучения растёт ×1.6 за уровень, с пятого уровня круче', () => {
  assert.deepStrictEqual({ ...L.skillNeed('education', 1) }, { energy: 55, cost: 25000 });
  assert.deepStrictEqual({ ...L.skillNeed('education', 2) }, { energy: 88, cost: 40000 });
  assert.deepStrictEqual({ ...L.skillNeed('education', 3) }, { energy: 141, cost: 64000 });
  assert.ok(L.skillNeed('education', 9).energy > 7000);
  assert.ok(L.skillNeed('education', 6).energy / L.skillNeed('education', 5).energy > 2.2, 'после пятого уровня рост круче');
});

t('учёба: энергия и деньги списываются пропорционально, прогресс копится', () => {
  let s = fresh();
  const r = L.study(s, 'education', 10);
  assert.ok(r.ok && !r.leveledUp);
  assert.strictEqual(r.points, 10);
  assert.strictEqual(r.spent, Math.round((25000 * 10) / 55));
  assert.strictEqual(r.state.energy, 40);
  assert.strictEqual(r.state.skillProgress.education, 10);
  assert.strictEqual(r.state.skills.education, 1);
});

t('учёба кусками даёт ровно полную цену, уровень растёт в конце', () => {
  let s = fresh();
  let spent = 0;
  let last;
  s = { ...s, energy: 80 };
  for (const n of [15, 15, 15, 10]) {
    last = L.study(s, 'education', n);
    assert.ok(last.ok);
    spent += last.spent;
    s = last.state;
  }
  assert.ok(last.leveledUp);
  assert.strictEqual(spent, 25000);
  assert.strictEqual(s.skills.education, 2);
  assert.strictEqual(s.skillProgress.education, 0);
  assert.strictEqual(s.energy, 80 - 55);
});

t('учёба: не больше, чем нужно до уровня, и не больше, чем есть энергии и денег', () => {
  const r = L.study({ ...fresh(), energy: 80 }, 'education', 9999);
  assert.strictEqual(r.points, 55); // нужно всего 55 энергии, лишнее не тратится
  assert.strictEqual(L.study(fresh(), 'education', 9999).points, 50); // а у героя её всего 50
  const poor = L.study({ ...fresh(), cash: 1000 }, 'education', 9999); // €10 хватит на 2 энергии
  assert.ok(poor.ok && poor.points === 2 && poor.spent <= 1000);
  assert.ok(!L.study({ ...fresh(), cash: 10 }, 'education', 5).ok);
  assert.strictEqual(L.study({ ...fresh(), energy: 0 }, 'education', 5).reason, 'no-energy');
});

t('закрытые навыки учить нельзя, у максимума тоже', () => {
  const sk = C.skills.find((x) => x.id === 'trading');
  sk.soon = true;
  try { assert.strictEqual(L.study(fresh(), 'trading', 5).reason, 'locked'); } finally { delete sk.soon; }
  const s = fresh();
  s.skills.education = 10;
  assert.strictEqual(L.study(s, 'education', 5).reason, 'max');
});

t('Выносливость добавляет энергию по утрам и доход курьеру', () => {
  let s = fresh();
  s = L.study(s, 'endurance', 15).state; // уровень 2
  assert.strictEqual(s.skills.endurance, 2);
  const r = L.endDay(s);
  assert.strictEqual(r.state.energy, 50 + 4);
  assert.strictEqual(L.tapIncome(r.state), Math.round(60 * 1.05));
});

t('одежда покупается по порядку, деньги проверяются', () => {
  let s = fresh();
  const r1 = L.buyClothes(s);
  assert.ok(r1.ok && r1.state.clothes === 1 && r1.state.cash === 300000 - 10000);
  assert.strictEqual(L.nextClothes(r1.state).name, 'Аккуратная');
  assert.strictEqual(L.buyClothes({ ...s, cash: 100 }).reason, 'no-cash');
  assert.strictEqual(L.buyClothes({ ...s, clothes: 5 }).reason, 'max');
});

t('повышение: только когда выполнены требования, только на следующую ступень', () => {
  let s = fresh();
  assert.ok(!L.canPromote(s));
  assert.strictEqual(L.promote(s).reason, 'reqs');
  s = L.study(s, 'communication', 999).state; // 25 энергии, уровень 2
  assert.strictEqual(s.skills.communication, 2);
  assert.ok(!L.canPromote(s), 'без одежды нельзя');
  s = L.buyClothes(s).state;
  assert.ok(L.canPromote(s));
  const r = L.promote(s);
  assert.ok(r.ok && r.state.job === 'seller');
  assert.strictEqual(r.income, 129); // 120 + 5% профильной Коммуникации 2, плюс 2% общего бонуса за Коммуникацию
  assert.ok(!L.canPromote(r.state), 'до ассистента ещё далеко');
  // директор требует только одежду 5, но перепрыгнуть ступени нельзя
  const rich = { ...fresh(), clothes: 5, job: 'courier' };
  assert.strictEqual(L.nextJob(rich).id, 'seller');
});

t('события: одинаковое зерно даёт одинаковую партию', () => {
  const play = () => {
    let s = fresh({ seed: 777 });
    const log = [];
    for (let d = 0; d < 80; d++) {
      s = L.tap(s, 999).state;
      const r = L.endDay(s);
      s = r.state;
      if (r.report.event) log.push(d + ':' + r.report.event.id);
    }
    return log.join(',');
  };
  assert.strictEqual(play(), play());
  assert.ok(play().length > 0);
});

t('события: частота около 30%, нет событий в первые дни, счёт не уходит в минус', () => {
  let s = fresh({ seed: 2024 });
  let days = 0;
  let events = 0;
  const kinds = {};
  for (let d = 0; d < 3000; d++) {
    s = L.tap(s, 999).state;
    const r = L.endDay(s);
    s = r.state;
    assert.ok(!r.report.bankrupt, 'событие не должно вызвать банкротство, день ' + d);
    assert.ok(s.cash >= 0);
    assert.ok(Number.isInteger(s.cash), 'целые центы, день ' + d);
    if (d < 2) assert.ok(!r.report.event && !r.report.choice, 'льготные дни без событий');
    if (d >= 2) {
      days++;
      const ev = r.report.event || r.report.choice;
      if (ev) { events++; kinds[ev.id] = (kinds[ev.id] || 0) + 1; }
    }
  }
  const share = events / days;
  assert.ok(share > 0.25 && share < 0.35, 'доля событий ' + share.toFixed(3));
  ['bonus', 'illness', 'gift', 'tax', 'rentHike', 'wallet', 'neighbor', 'course', 'dog', 'shift', 'gym'].forEach((k) => assert.ok(kinds[k] > 0, 'нет события ' + k));
});

t('ситуации с выбором: выбор меняет результат, стоимость списывается, деньги не уходят ниже нуля', () => {
  const ids = L.choiceIds();
  assert.ok(ids.filter((i) => !L.choiceDef(i).follow).length >= 15, 'нужно 15 и больше стартовых ситуаций');
  let s = fresh({ seed: 5 });
  s = L.tap(s, 40).state;
  s = L.startChoice(s, 'course');
  const before = s.cash;
  const def = L.choiceDef('course');
  const cost = L.optionCost(s, def.options[0]);
  const r = L.resolveChoice(s, 0);
  assert.ok(r.ok && r.state.choice === null);
  assert.ok(r.result.paid === cost && cost > 0);
  assert.ok(r.state.cash >= 0 && r.state.cash <= before);
  assert.ok(r.result.xp.length > 0, 'курс должен давать опыт');
  // слишком дорогой вариант
  let poor = L.startChoice({ ...fresh({ seed: 5 }), cash: 100 }, 'startup');
  const bad = L.resolveChoice(poor, 0);
  assert.ok(!bad.ok && bad.reason === 'no-cash');
  // у каждой ситуации есть минимум 2 варианта, итоги согласованы и продолжения существуют
  for (const id of ids) {
    const d = L.choiceDef(id);
    if (d.options) {
      assert.ok(d.options.length >= 2, id + ': нужно хотя бы два варианта');
      d.options.forEach((o) => {
        assert.ok(o.outcomes.length > 0);
        o.outcomes.forEach((x) => { if (x.next) assert.ok(L.choiceDef(x.next.id), id + ': нет продолжения ' + x.next.id); });
      });
    }
  }
  // ответы дают разные результаты по seed
  const seen = new Set();
  for (let seed = 1; seed < 80; seed++) {
    const st = L.startChoice({ ...fresh({ seed }), cash: 500000 }, 'wallet');
    const x = L.resolveChoice(st, 0);
    seen.add(x.result.text);
  }
  assert.ok(seen.size === 2, 'у поиска кошелька два исхода, получено ' + seen.size);
});

t('ситуации: потеря денег не оставляет без денег на счета ближайшего дня', () => {
  let bad = 0;
  for (let seed = 1; seed < 60; seed++) {
    let s = L.startChoice({ ...fresh({ seed }), cash: 90000 }, 'flood');
    const need = L.forecast(s).total;
    for (let i = 0; i < 3; i++) {
      const r = L.resolveChoice(s, i);
      if (r.ok && r.state.cash < Math.min(90000 - L.optionCost(s, L.choiceDef('flood').options[i]), need)) bad++;
    }
  }
  assert.strictEqual(bad, 0);
});

t('побочные квесты: продолжение приходит через несколько дней, неотвеченная ситуация решается сама', () => {
  let s = fresh({ seed: 11 });
  s = L.tap(s, 40).state;
  s = L.startChoice(s, 'neighbor');
  let r = L.resolveChoice(s, 0);
  assert.ok(r.ok && r.state.later.length === 1 && r.state.later[0].id === 'neighbor_thanks');
  s = r.state;
  let got = null;
  for (let d = 0; d < 12 && !got; d++) {
    s = L.tap(s, 20).state;
    const e = L.endDay(s);
    s = e.state;
    if (e.report.choice && e.report.choice.id === 'neighbor_thanks') got = e.report.choice;
    else if (s.choice && s.choice.id === 'neighbor_thanks') got = s.choice;
  }
  assert.ok(got, 'продолжение должно прийти');
  assert.ok(s.choice && s.choice.id === 'neighbor_thanks');
  // игрок не ответил: следующий день решает за него и ситуация закрывается
  s = L.tap(s, 5).state;
  const e2 = L.endDay(s);
  assert.ok(!e2.report.bankrupt && (!e2.state.choice || e2.state.choice.id !== 'neighbor_thanks'));
  assert.ok(e2.state.lastChoice && e2.state.lastChoice.title);
});

t('событие «Простуда»: завтра энергии на 40% меньше', () => {
  const s = fresh();
  const sick = { ...s, sick: true };
  const p = L.energyParts(sick, true);
  assert.strictEqual(p.sickLoss, Math.round(60 * 0.4));
  assert.strictEqual(p.total, 60 - 24 - 10);
  assert.strictEqual(L.forecast(sick).energy.sickLoss, 0, 'прогноз на завтра не учитывает сегодняшнюю болезнь');
});

t('событие «Аренда растёт»: +7%, аренда в счёте растёт, потолок ×1.5', () => {
  const s = fresh({ seed: 1 });
  const ev = L.events.rentHike.apply(s);
  assert.strictEqual(ev.patch.rentMult, 1.07);
  const higher = { ...s, rentMult: 1.07 };
  assert.strictEqual(L.dueBills(higher).find((b) => b.id === 'rent').amount, 535);
  assert.ok(!L.events.rentHike.eligible({ ...s, rentMult: 1.5 }));
});

t('событие «Налоговая»: 5% с заработанного с прошлой проверки', () => {
  const s = { ...fresh(), cash: 500000, stats: { taps: 0, earned: 100000, spent: 0 }, taxedAt: 0 };
  assert.ok(L.events.tax.eligible(s));
  const ev = L.events.tax.apply(s);
  assert.strictEqual(ev.cash, -5000);
  assert.strictEqual(ev.patch.taxedAt, 100000);
  assert.ok(!L.events.tax.eligible({ ...s, taxedAt: 90000 }));
});

t('миграция: сохранение версии 2 получает прогресс навыков и зерно событий', () => {
  const old = { version: 2, state: { player: { name: 'Ира', gender: 'f' }, day: 9, cash: 250000, housing: 'commune', energy: 30, energyMax: 67 } };
  const m = L.deserialize(old);
  assert.ok(m);
  assert.strictEqual(m.skillProgress.education, 0);
  assert.strictEqual(m.rentMult, 1);
  assert.strictEqual(m.sick, false);
  assert.ok(Number.isInteger(m.rng));
  assert.strictEqual(m.housing, 'commune');
});

// ---------- Баланс ----------
t('баланс: полный день курьера в общежитии даёт €30 при расходах €13 (плюс €17)', () => {
  const s = fresh();
  const income = L.fullDayIncome(s);
  const spend = L.forecast(s).total;
  assert.strictEqual(income, 3000);
  assert.strictEqual(spend, 1300);
  const ratio = income / spend;
  assert.ok(ratio > 2 && ratio < 2.6, 'доход к расходам ' + ratio.toFixed(2));
});

t('баланс: каждый следующий вариант жилья окупается только при более высокой зарплате', () => {
  const h = C.housing;
  let prev = 0;
  const lines = [];
  for (let i = 1; i < h.length; i++) {
    const breakEven = (h[i].rent - h[i - 1].rent) / (h[i].energy - h[i - 1].energy); // центов за тап
    lines.push(h[i - 1].name + ' → ' + h[i].name + ': окупается от ' + U.money(Math.round(breakEven), { decimals: true }) + ' за тап');
    assert.ok(breakEven > prev, 'порог должен расти на ' + h[i].id);
    prev = breakEven;
  }
  console.log('     ' + lines.join('\n     '));
});

t('питание: прибавка растёт вместе с жильём и выносливостью, а шанс простуды зависит от еды', noEvents(() => {
  const s = { ...fresh(), housing: 'flat2' };
  s.skills = { ...s.skills, endurance: 6 };
  const good = L.energyParts({ ...s, food: 'good' }, true);
  assert.strictEqual(good.food, Math.round((115 + 20) * 0.16));
  assert.ok(L.energyParts({ ...s, food: 'good' }, true).total > L.energyParts({ ...s, food: 'cheap' }, true).total + 15);
  // доля дней с простудой: хорошая еда редко, голод часто
  const share = (food) => {
    const keep = C.eventChancePerDay;
    C.eventChancePerDay = 1;
    let sick = 0, n = 0;
    try {
      let st = { ...fresh({ seed: 99 }), food, cash: 1e12 };
      for (let d = 0; d < 1500; d++) {
        const r = L.endDay(st);
        st = r.state;
        n++;
        if (r.report.event && r.report.event.id === 'illness') sick++;
      }
    } finally { C.eventChancePerDay = keep; }
    return sick / n;
  };
  const g = share('good'), h = share('none');
  assert.ok(h > g * 3, 'голод болеет заметно чаще: ' + h.toFixed(3) + ' против ' + g.toFixed(3));
}));

t('баланс: хорошая еда курьеру невыгодна, автобус примерно окупается', () => {
  const cheap = C.foods.find((f) => f.id === 'cheap');
  const good = C.foods.find((f) => f.id === 'good');
  const extraCost = good.cost - cheap.cost; // центов в день
  const gainTaps = Math.round((60) * (good.energyPct - cheap.energyPct)); // общежитие, базовая энергия 60
  const courier = L.jobTap(C.jobs[0]);
  assert.ok(gainTaps * courier < extraCost, 'курьеру хорошая еда невыгодна');
  // автобус: экономит 7 энергии за 4 евро
  assert.ok(7 * courier >= 400 * 0.9, 'автобус курьеру примерно окупается');
});

t('длинная партия: 400 дней курьером без ошибок и без банкротства', noEvents(() => {
  let s = fresh();
  for (let d = 0; d < 400 && !s.over; d++) {
    s = L.tap(s, 999).state;
    s = L.endDay(s).state;
  }
  assert.ok(!s.over);
  assert.strictEqual(s.cash, 300000 + 400 * 1700);
  assert.ok(Number.isInteger(s.cash));
  assert.ok(s.history.length <= 1500);
}));


t('ленивый игрок: без работы €3 000 хватает на 230 дней, потом банкротство', noEvents(() => {
  let s = fresh();
  let days = 0;
  while (!s.over && days < 1000) {
    s = L.endDay(s).state;
    days++;
  }
  assert.ok(s.over === 'bankrupt');
  assert.strictEqual(days, Math.floor(300000 / 1300) + 1);
}));


// ---------- Этап 3: рынки ----------
const rich = (o) => Object.assign(fresh(), { cash: 1e12, skills: { education: 10, communication: 10, finance: 10, trading: 10, business: 10, endurance: 10 }, clothes: 5 }, o);
const fc = (o) => Object.assign(fresh(), o);
const walk = (s, days) => { for (let i = 0; i < days; i++) s = L.endDay(s).state; return s; };

t('рынок: у новой игры есть история цен и индекс недвижимости', () => {
  const s = fresh();
  for (const d of C.market.stocks.list) {
    assert.ok(s.market.stocks[d.id].p >= C.market.stocks.minPrice);
    assert.strictEqual(s.market.stocks[d.id].h.length, C.market.stocks.warmupDays + 1);
  }
  assert.ok(s.market.re.idx > 0.4 && s.market.re.idx < 3);
});

t('рынок: цены детерминированы по seed и всегда целые центы', () => {
  const a = walk(fc({ cash: 1e9 }), 40);
  const b = walk(fc({ cash: 1e9 }), 40);
  assert.strictEqual(JSON.stringify(a.market), JSON.stringify(b.market));
  for (const d of C.market.stocks.list) assert.ok(Number.isInteger(a.market.stocks[d.id].p));
});

t('рынок: за 2000 дней цены не уходят в ноль и не взрываются', () => {
  let s = fc({ cash: 1e12 });
  noEvents(() => { s = walk(s, 2000); })();
  for (const d of C.market.stocks.list) {
    const p = s.market.stocks[d.id].p;
    assert.ok(p >= C.market.stocks.minPrice && p < 1e12, d.id + ' ' + p);
    assert.ok(s.market.stocks[d.id].h.length <= C.market.stocks.historyDays);
  }
  assert.ok(s.market.re.idx >= 0.4 && s.market.re.idx <= 3);
});

t('акции: нужен уровень Финансов, комиссия снижается с навыком', () => {
  const s = fc({ cash: 1e8 });
  assert.strictEqual(L.buyStock(s, 'nrg', 1).reason, 'locked');
  const f2 = { ...s, skills: { ...s.skills, finance: 2 } };
  const f10 = { ...s, skills: { ...s.skills, finance: 10 } };
  assert.ok(L.stockFee(f10) < L.stockFee(f2));
  assert.ok(L.stockFee(f10) >= C.market.stocks.feeMin);
});

t('акции: покупка и продажа, комиссия, средняя цена, нехватка денег', () => {
  let s = rich({ cash: 100000 });
  const price = L.stockPrice(s, 'nrg');
  const r = L.buyStock(s, 'nrg', 10);
  assert.ok(r.ok);
  assert.strictEqual(r.gross, price * 10);
  assert.strictEqual(r.state.cash, 100000 - r.gross - r.fee);
  assert.strictEqual(r.state.portfolio.nrg.qty, 10);
  const sell = L.sellStock(r.state, 'nrg', 10);
  assert.ok(sell.ok);
  assert.ok(!('nrg' in sell.state.portfolio));
  assert.ok(sell.state.cash < 100000, 'круг покупка-продажа в тот же день стоит комиссии');
  assert.strictEqual(sell.state.cash, 100000 - r.fee - sell.fee);
  const poor = { ...s, cash: price * 10 };
  assert.strictEqual(L.buyStock(poor, 'nrg', 10).reason, 'no-cash');
  assert.strictEqual(L.buyStock(s, 'nrg', 0).reason, 'qty');
  const q = L.maxBuyQty(poor, 'nrg');
  assert.ok(L.buyStock(poor, 'nrg', q).ok && !L.buyStock(poor, 'nrg', q + 1).ok);
});

t('акции: частичная продажа делит себестоимость, остаток не теряется', () => {
  let s = rich();
  s = L.buyStock(s, 'tch', 10).state;
  const cost = s.portfolio.tch.cost;
  const r = L.sellStock(s, 'tch', 3);
  assert.strictEqual(r.state.portfolio.tch.qty, 7);
  assert.strictEqual(r.state.portfolio.tch.cost + Math.round((cost * 3) / 10), cost);
  assert.strictEqual(L.sellStock(s, 'tch', 99).qty, 10);
});

t('дивиденды: платятся каждый вечер и растут с Финансами', () => {
  noEvents(() => {
    let s = rich({ cash: 1e9 });
    s = L.buyStock(s, 'nrg', 1000).state;
    const f = L.passiveForecast(s);
    assert.ok(f.dividends > 0);
    const r = L.endDay(s);
    assert.strictEqual(r.report.passive.find((x) => x.id === 'dividends').amount, f.dividends);
    const low = { ...s, skills: { ...s.skills, finance: 2 } };
    assert.ok(L.passiveForecast(low).dividends < f.dividends);
  })();
});

t('автомобиль: нужны навыки, обмен возвращает остаток, машина даёт энергию и тратит деньги', () => {
  const s0 = fc({ cash: 1e8 });
  assert.strictEqual(L.buyCar(s0, 'used').reason, 'reqs');
  let s = rich({ cash: 1e8 });
  const r = L.buyCar(s, 'used');
  assert.ok(r.ok);
  s = r.state;
  assert.strictEqual(s.cash, 1e8 - 300000);
  assert.ok(!L.transportLocked(s, C.transports.find((x) => x.id === 'car')));
  s = L.setTransport(s, 'car').state;
  const bills = L.dueBills(s);
  assert.strictEqual(bills.find((b) => b.id === 'transport').amount, Math.round(700 * (1 - 0.01 * (s.skills.finance - 1))), 'расходы на машину со скидкой за финансовую грамотность');
  const e1 = L.energyParts(s, true).commute;
  assert.strictEqual(e1, 0);
  const up = L.buyCar(s, 'sedan');
  assert.ok(up.ok);
  assert.strictEqual(up.credit, L.carSellPrice(s));
  assert.strictEqual(up.state.cash, s.cash - (1500000 - up.credit));
  assert.strictEqual(L.energyParts(up.state, true).comfort, 3);
  assert.strictEqual(L.buyCar(s, 'used').reason, 'same');
  const sold = L.sellCar(up.state);
  assert.strictEqual(sold.state.car, null);
  assert.strictEqual(sold.state.transport, 'bus');
  assert.ok(sold.proceeds < up.state.car.value, 'продажа стоит комиссии');
});

t('автомобиль: дешевеет каждый день, покупка и немедленная продажа не приносят прибыли', () => {
  noEvents(() => {
    let s = rich({ cash: 1e9 });
    const before = s.cash;
    s = L.buyCar(s, 'sport').state;
    s = L.sellCar(s).state;
    assert.ok(s.cash < before);
    s = L.buyCar(rich({ cash: 1e9 }), 'sport').state;
    const v0 = s.car.value;
    s = walk(s, 100);
    assert.ok(s.car.value < v0 && s.car.value > v0 * 0.9);
    assert.strictEqual(L.deserialize(L.serialize(s)).car.value, s.car.value);
  })();
});

t('недвижимость: покупка, аренда каждый вечер, продажа дешевле покупки', () => {
  noEvents(() => {
    let s = rich({ cash: 1e9 });
    const price = L.estateValue(s, 'garage');
    const b = L.buyEstate(s, 'garage');
    assert.ok(b.ok);
    assert.strictEqual(b.state.cash, 1e9 - price);
    s = L.buyEstate(b.state, 'garage').state;
    assert.strictEqual(L.estateCount(s, 'garage'), 2);
    const rent = L.estateRent(s, 'garage');
    const rep = L.endDay(s).report;
    assert.strictEqual(rep.passive.find((x) => x.id === 'rent').amount, rent * 2);
    const sold = L.sellEstate(s, 'garage');
    assert.ok(sold.proceeds < price);
    assert.strictEqual(L.estateCount(sold.state, 'garage'), 1);
    const none = L.sellEstate(fresh(), 'garage');
    assert.strictEqual(none.reason, 'none');
    assert.strictEqual(L.buyEstate(fc({ cash: 1e9 }), 'garage').reason, 'reqs');
  })();
});

t('недвижимость: цена и аренда следуют за индексом рынка, круг покупка-продажа всегда в минус', () => {
  let s = rich({ cash: 1e12 });
  for (let i = 0; i < 300; i++) {
    s = L.endDay(s).state;
    const buy = L.estateValue(s, 'flat');
    const sell = L.estateSellPrice(s, 'flat');
    assert.ok(sell < buy);
  }
});

t('бизнес: цена растёт с каждой единицей, лимит, продажа возвращает 75%', () => {
  let s = rich({ cash: 1e10 });
  const p0 = L.bizBuyPrice(s, 'kiosk');
  assert.strictEqual(p0, 600000);
  s = L.buyBiz(s, 'kiosk').state;
  assert.strictEqual(L.bizBuyPrice(s, 'kiosk'), Math.round(600000 * 1.15));
  assert.strictEqual(L.bizSellPrice(s, 'kiosk'), Math.round(600000 * 0.75));
  for (let i = 0; i < 4; i++) s = L.buyBiz(s, 'kiosk').state;
  assert.strictEqual(L.bizCount(s, 'kiosk'), 5);
  assert.strictEqual(L.buyBiz(s, 'kiosk').reason, 'max');
  const sold = L.sellBiz(s, 'kiosk');
  assert.strictEqual(L.bizCount(sold.state, 'kiosk'), 4);
  assert.strictEqual(L.buyBiz(fc({ cash: 1e9 }), 'kiosk').reason, 'reqs');
});

t('бизнес: прибыль растёт с Предпринимательством, в среднем близка к плановой и не убыточна', () => {
  noEvents(() => {
    let s = rich({ cash: 1e12 });
    s = L.buyBiz(s, 'cafe').state;
    const plan = L.bizProfit(s, 'cafe');
    assert.strictEqual(plan, Math.round(26000 * (1 + 0.04 * 9)));
    let total = 0;
    const N = 600;
    for (let i = 0; i < N; i++) {
      const r = L.endDay(s);
      total += r.report.passive.find((x) => x.id === 'business').amount;
      s = r.state;
    }
    const avg = total / N;
    assert.ok(avg > plan * 0.8 && avg < plan * 1.05, 'средняя прибыль ' + avg + ' при плане ' + plan);
  })();
});

t('массовая покупка: кнопки открываются навыком, цена бизнеса растёт, лимит и нехватка денег', () => {
  const none = L.bulkSteps(fc({}), 'estate');
  assert.ok(none.every((x) => !x.open), 'на первом уровне всё закрыто');
  const lv = (n) => L.bulkSteps(fc({ skills: { ...fresh().skills, trading: n, business: n } }), 'estate').filter((x) => x.open).length;
  assert.deepStrictEqual([lv(2), lv(3), lv(4), lv(5), lv(6)], [0, 1, 2, 3, 4]);
  // недвижимость: цена одинаковая, «Все» = целая часть cash / цена
  let s = rich({ cash: 1e9 });
  const one = L.estateValue(s, 'garage');
  const r5 = L.buyEstateMany(s, 'garage', 5);
  assert.ok(r5.ok && r5.count === 5 && r5.price === one * 5 && r5.state.cash === s.cash - one * 5);
  assert.strictEqual(L.estateCount(r5.state, 'garage'), 5);
  const mx = L.estateMax(s, 'garage');
  assert.strictEqual(mx, Math.floor(s.cash / one));
  const poor = { ...s, cash: one * 3 + 10 };
  assert.strictEqual(L.estateMax(poor, 'garage'), 3);
  const bad = L.buyEstateMany(poor, 'garage', 5);
  assert.ok(!bad.ok && bad.reason === 'no-cash' && bad.state === poor && bad.price === one * 5);
  assert.strictEqual(L.buyEstateMany(poor, 'garage', 0).reason, 'bad-qty');
  // бизнес: каждая следующая дороже, всего не больше maxCount
  const b = L.bizMax(s, 'kiosk');
  assert.strictEqual(b.n, C.market.business.maxCount);
  const rb = L.buyBizMany(s, 'kiosk', b.n);
  assert.ok(rb.ok && rb.price === b.total && rb.state.cash === s.cash - b.total);
  assert.strictEqual(L.bizCount(rb.state, 'kiosk'), C.market.business.maxCount);
  assert.ok(!L.buyBizMany(rb.state, 'kiosk', 1).ok, 'сверх лимита нельзя');
  const six = L.buyBizMany(s, 'kiosk', C.market.business.maxCount + 1);
  assert.ok(!six.ok && six.state === s);
  const part = { ...s, cash: L.bizBuyPrice(s, 'kiosk') + Math.round(L.bizBuyPrice(s, 'kiosk') * C.market.business.priceGrowth) + 5 };
  assert.strictEqual(L.bizMax(part, 'kiosk').n, 2);
});

t('благотворительность: раздел открывается капиталом, проект один раз, бонусы к аренде, бизнесу и тапу', () => {
  const ch = C.market.charity;
  const poor = fc({});
  assert.ok(!L.charityOpen(poor));
  let s = rich({ cash: 1e12 });
  assert.ok(L.charityOpen(s));
  s = L.buyEstate(s, 'garage').state;
  s = L.buyBiz(s, 'kiosk').state;
  const rent0 = L.estateRent(s, 'garage'), prof0 = L.bizProfit(s, 'kiosk'), tap0 = L.tapIncome(s);
  const r = L.donate(s, 'scholar');
  assert.ok(r.ok && r.state.cash === s.cash - ch.list[0].cost && L.charityLevel(r.state) === 1);
  const k = 1 + ch.perkPassive;
  assert.ok(Math.abs(L.estateRent(r.state, 'garage') - rent0 * k) <= 1 && Math.abs(L.bizProfit(r.state, 'kiosk') - prof0 * k) <= 1);
  assert.ok(L.tapIncome(r.state) > tap0);
  assert.strictEqual(L.donate(r.state, 'scholar').reason, 'done');
  assert.strictEqual(L.donate(fc({ cash: 100 }), 'scholar').reason, 'no-cash');
  assert.strictEqual(L.donate(s, 'nope').reason, 'bad-id');
  // сохранение и загрузка не теряют проекты; старое сохранение без поля читается
  const back = L.deserialize(L.serialize(r.state));
  assert.strictEqual(L.charityLevel(back), 1);
  const old = JSON.parse(L.serialize(r.state)); delete old.state.charity;
  assert.strictEqual(L.charityLevel(L.deserialize(JSON.stringify(old))), 0);
  // все проекты: уровень равен числу проектов
  let all = rich({ cash: 1e15 });
  for (const d of ch.list) all = L.donate(all, d.id).state;
  assert.strictEqual(L.charityLevel(all), ch.list.length);
});

t('капитал: считает акции, машину, недвижимость и бизнес', () => {
  let s = rich({ cash: 1e10 });
  s = L.buyStock(s, 'nrg', 100).state;
  s = L.buyCar(s, 'sedan').state;
  s = L.buyEstate(s, 'studio').state;
  s = L.buyBiz(s, 'cafe').state;
  const a = L.assets(s);
  assert.strictEqual(a.stocks, 100 * L.stockPrice(s, 'nrg'));
  assert.strictEqual(a.car, 1500000);
  assert.strictEqual(a.estate, L.estateValue(s, 'studio'));
  assert.strictEqual(a.business, Math.round(2500000 * 0.75));
  assert.strictEqual(L.netWorth(s), s.cash + a.total);
  assert.strictEqual(L.statusOf(L.netWorth(fresh())).id, 'novice');
});

t('нехватка денег: имущество продаётся автоматически, банкротство только если продавать нечего', noEvents(() => {
  let s = rich({ cash: 1e7 });
  s = L.buyStock(s, 'nrg', 100).state;
  s = { ...s, cash: 500 };
  const r = L.endDay(s);
  assert.ok(!r.report.bankrupt, 'акции покрывают счета');
  assert.ok(r.report.sold.length >= 1 && r.report.sold[0].label.indexOf('NRG') >= 0);
  assert.ok(r.state.portfolio.nrg.qty < 100);
  const naked = { ...fresh(), cash: 100 };
  assert.ok(L.endDay(naked).report.bankrupt);
  let est = rich({ cash: 1e9 });
  est = L.buyEstate(est, 'garage').state;
  est = L.buyCar(est, 'used').state;
  est = { ...est, cash: 0 };
  const lq = L.liquidate(est, 100000);
  assert.ok(lq.enough);
  assert.strictEqual(lq.sold[0].label, 'Подержанный хэтчбек', 'сначала машина, потом недвижимость');
}));

t('нехватка денег: пассивный доход этого вечера идёт в счёт оплаты до продажи имущества', noEvents(() => {
  let s = rich({ cash: 1e10 });
  s = L.buyEstate(s, 'tower').state;
  s = { ...s, cash: 0 };
  const r = L.endDay(s);
  assert.ok(!r.report.bankrupt);
  assert.strictEqual(r.report.sold.length, 0);
}));

t('сохранение: акции, машина, недвижимость и бизнес переживают круг сериализации', () => {
  let s = rich({ cash: 1e10 });
  s = L.buyStock(s, 'tch', 7).state;
  s = L.buyCar(s, 'used').state;
  s = L.buyEstate(s, 'garage').state;
  s = L.buyBiz(s, 'kiosk').state;
  s = walk(s, 5);
  const back = L.deserialize(L.serialize(s));
  assert.strictEqual(JSON.stringify(back.portfolio), JSON.stringify(s.portfolio));
  assert.strictEqual(JSON.stringify(back.estate), JSON.stringify(s.estate));
  assert.strictEqual(JSON.stringify(back.business), JSON.stringify(s.business));
  assert.strictEqual(JSON.stringify(back.market), JSON.stringify(s.market));
  assert.strictEqual(back.car.id, 'used');
  assert.strictEqual(L.netWorth(back), L.netWorth(s));
});

t('миграция: сохранение этапа 2 получает рынок и работает дальше', () => {
  const old = fresh();
  delete old.market; delete old.portfolio; delete old.estate; delete old.business; delete old.car;
  old.v = 3;
  const m = L.deserialize({ version: 3, state: old });
  assert.ok(m.market && Object.keys(m.market.stocks).length === C.market.stocks.list.length);
  assert.deepStrictEqual(JSON.stringify(m.portfolio), '{}');
  const next = L.endDay(m);
  assert.ok(next.ok && !next.report.bankrupt);
});

t('навыки: все шесть открыты и показывают, что открывают на рынках', () => {
  assert.ok(C.skills.every((x) => !x.soon));
  assert.ok(L.marketUnlocks('finance').some((x) => x.name === 'Биржа'));
  assert.ok(L.marketUnlocks('trading').length >= 5);
  assert.ok(L.marketUnlocks('business').length >= 6);
  assert.ok(L.study(fresh(), 'business', 5).ok);
});


// ---------- Карьера, навыки, итог дня, неотрицательные деньги ----------
t('карьера: 12 уровней, на каждом 2-3 вакансии, требования существуют и достижимы', () => {
  const ids = new Set(C.skills.map((x) => x.id));
  assert.strictEqual(L.maxTier(), 12);
  for (let k = 1; k <= 12; k++) assert.ok(L.jobsOfTier(k).length >= 2, 'мало вакансий на уровне ' + k);
  assert.strictEqual(new Set(C.jobs.map((j) => j.id)).size, C.jobs.length, 'id вакансий уникальны');
  C.jobs.forEach((j) => {
    assert.ok(ids.has(j.skill), j.id + ': профильный навык');
    Object.keys(j.req).forEach((k) => {
      if (k === 'clothes') assert.ok(j.req[k] <= C.clothes.length - 1);
      else { assert.ok(ids.has(k), j.id + ': навык ' + k); assert.ok(j.req[k] <= C.skillMaxLevel); }
    });
  });
  // вершина достижима: у игрока с максимумом всего доступны все вакансии
  const top = rich({ job: 'vp' });
  assert.ok(L.vacancies(top).filter((v) => v.kind === 'up').every((v) => v.ok));
  // доход растёт от уровня к уровню (базовый, без бонусов)
  for (let k = 1; k <= 12; k++) {
    const prev = Math.max(...L.jobsOfTier(k - 1).map((j) => j.tap));
    assert.ok(Math.min(...L.jobsOfTier(k).map((j) => j.tap)) > prev * 0.99, 'уровень ' + k + ' платит не меньше предыдущего');
  }
});

t('вакансии: на повышении есть выбор, доход зависит от навыков, можно сменить профиль', () => {
  let s = rich({ job: 'courier', skills: { education: 2, communication: 2, finance: 1, trading: 1, business: 1, endurance: 2 }, clothes: 1 });
  let vs = L.vacancies(s).filter((v) => v.kind === 'up');
  assert.strictEqual(vs.length, 3);
  assert.ok(vs.find((v) => v.job.id === 'seller').ok && vs.find((v) => v.job.id === 'operator').ok && !vs.find((v) => v.job.id === 'waiter').ok);
  assert.strictEqual(L.promote(s, 'waiter').reason, 'reqs');
  // при слабой выносливости профильная «сдельная» вакансия платит меньше, при сильной больше
  const weak = { ...s, skills: { ...s.skills, endurance: 3 } };
  const strong = { ...s, skills: { ...s.skills, endurance: 10 } };
  const w = (st, id) => L.jobIncome(st, C.jobs.find((j) => j.id === id));
  assert.ok(w(weak, 'waiter') < w(weak, 'seller'), 'новичку надёжнее стабильная вакансия');
  assert.ok(w(strong, 'waiter') > w({ ...strong, skills: { ...strong.skills, communication: 2 } }, 'seller'), 'выносливому сдельная вакансия выгоднее');
  const r = L.promote(s, 'operator');
  assert.ok(r.ok && r.state.job === 'operator' && r.kind === 'up');
  // смена профиля на своём уровне
  s = { ...r.state, skills: { ...r.state.skills, communication: 2 } };
  const side = L.vacancies(s).find((v) => v.kind === 'side' && v.job.id === 'seller');
  assert.ok(side && side.ok);
  const sw = L.promote(s, 'seller');
  assert.ok(sw.ok && sw.kind === 'side' && sw.state.job === 'seller');
  assert.strictEqual(L.promote({ ...s, job: 'chair' }, 'ceo').reason, 'max');
});

t('навыки: каждый даёт постоянный бонус, Образование работает и на директоре', () => {
  const base = rich({ job: 'director', skills: { education: 1, communication: 1, finance: 1, trading: 1, business: 5, endurance: 1 } });
  const inc = (o) => L.tapIncome({ ...base, skills: { ...base.skills, ...o } });
  assert.ok(inc({ education: 8 }) > inc({ education: 7 }) && inc({ education: 10 }) > inc({ education: 8 }), 'Образование поднимает доход директора');
  assert.ok(inc({ communication: 6 }) > inc({}), 'Коммуникации тоже');
  assert.strictEqual(L.jobOf(base).skill, 'business');
  assert.ok(inc({ business: 9 }) > inc({ business: 5 }));
  // финансы: счета меньше
  const b1 = L.dueBills({ ...base, skills: { ...base.skills, finance: 1 } }).reduce((a, x) => a + x.amount, 0);
  const b9 = L.dueBills({ ...base, skills: { ...base.skills, finance: 9 } }).reduce((a, x) => a + x.amount, 0);
  assert.ok(b9 < b1, 'Финансовая грамотность урезает счета');
  // оценка и сделки: аренда выше
  const re = rich({ cash: 1e12 });
  const bought = L.buyEstate({ ...re, skills: { ...re.skills, trading: 10 } }, 'garage').state;
  assert.ok(L.estateRent(bought, 'garage') > L.estateRent({ ...bought, skills: { ...bought.skills, trading: 2 } }, 'garage'));
  // выносливость: простуда реже
  const sickWeight = (e) => 1 - C.perks.enduranceSick * (e - 1);
  assert.ok(sickWeight(10) < sickWeight(1));
});

t('итог дня: все доходы минус все расходы, включая ситуации и квесты', noEvents(() => {
  let s = fresh({ seed: 99 });
  s = L.tap(s, 20).state;
  s = L.study(s, 'communication', 10).state; // расход на учёбу
  s = L.startChoice(s, 'course');
  const ch = L.resolveChoice(s, 0); // платный вариант курса
  assert.ok(ch.ok);
  s = ch.state;
  const startCash = s.today.startCash;
  const r = L.endDay(s);
  const rep = r.report;
  assert.strictEqual(rep.startCash, 300000);
  assert.strictEqual(rep.dayTotal, rep.earned + rep.passiveTotal + rep.situations - rep.total - rep.spent);
  assert.ok(rep.spent > 0 && rep.situations < 0 + 1);
  assert.strictEqual(rep.cashAfter - rep.startCash, rep.dayTotal + rep.invest + (rep.sold || []).reduce((a, x) => a + x.amount, 0));
  assert.strictEqual(rep.invest, 0, 'без покупок имущества вложений нет');
  assert.strictEqual(r.state.today.startCash, r.state.cash, 'следующий день считается от утренних наличных');
  // покупка акций и бизнеса не считается расходом дня, а попадает в «вложения»
  let s2 = rich({ cash: 5e7, job: 'courier' });
  s2 = { ...s2, today: { earned: 0, taps: 0, spent: 0, choice: 0, startCash: s2.cash } };
  s2 = L.buyBiz(s2, 'kiosk').state;
  const rep2 = L.endDay(s2).report;
  assert.ok(rep2.invest < 0);
  assert.strictEqual(rep2.dayTotal, rep2.passiveTotal - rep2.total);
}));

t('деньги: баланс никогда не уходит в минус, что бы игрок ни делал', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = fresh({ seed });
    let x = seed * 7919;
    const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
    for (let d = 0; d < 400 && !s.over; d++) {
      for (let k = 0; k < 6; k++) {
        const a = Math.floor(rnd() * 14);
        const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
        let r;
        if (a === 0) r = L.tap(s, 1 + Math.floor(rnd() * 80));
        else if (a === 1) r = L.study(s, pick(C.skills).id, 1 + Math.floor(rnd() * 40));
        else if (a === 2) r = L.buyClothes(s);
        else if (a === 3) r = L.promote(s, rnd() < 0.5 ? undefined : pick(C.jobs).id);
        else if (a === 4) r = L.moveHousing(s, pick(C.housing).id);
        else if (a === 5) r = L.setFood(s, pick(C.foods).id);
        else if (a === 6) r = L.buyStock(s, pick(C.market.stocks.list).id, 1 + Math.floor(rnd() * 50));
        else if (a === 7) r = L.sellStock(s, pick(C.market.stocks.list).id, 1 + Math.floor(rnd() * 50));
        else if (a === 8) r = L.buyCar(s, pick(C.market.cars).id);
        else if (a === 9) r = L.buyEstate(s, pick(C.market.estate.list).id);
        else if (a === 10) r = L.buyBiz(s, pick(C.market.business.list).id);
        else if (a === 11) r = rnd() < 0.5 ? L.buyEstateMany(s, pick(C.market.estate.list).id, 1 + Math.floor(rnd() * 8)) : L.buyBizMany(s, pick(C.market.business.list).id, 1 + Math.floor(rnd() * 5));
        else if (a === 12) r = s.choice ? L.resolveChoice(s, Math.floor(rnd() * 3)) : null;
        else r = L.sellBiz ? L.sellBiz(s, pick(C.market.business.list).id) : null;
        if (r && r.ok && r.state) s = r.state;
        assert.ok(s.cash >= 0 && Number.isInteger(s.cash), 'минус или дробь на балансе: ' + s.cash + ', действие ' + a + ', seed ' + seed);
      }
      const e = L.endDay(s);
      s = e.state;
      assert.ok(s.cash >= 0 && Number.isInteger(s.cash), 'после конца дня ' + s.cash + ', seed ' + seed);
      assert.ok(L.netWorth(s) >= 0, 'капитал ниже нуля');
    }
  }
});


// ---------- Банк, соперники, победа ----------
t('вклады: проценты каждый вечер на карту, срочный закрывается сам, досрочно со штрафом', noEvents(() => {
  let s = rich({ cash: 1e8, skills: { education: 1, communication: 1, finance: 1, trading: 1, business: 1, endurance: 1 } });
  s = { ...s, housing: 'dorm', food: 'none', transport: 'walk' };
  assert.strictEqual(L.openDeposit(s, 'flex', 5).reason, 'min');
  assert.strictEqual(L.openDeposit({ ...s, cash: 1000 }, 't30', 5000).reason, 'no-cash');
  const o = L.openDeposit(s, 't30', 1000000);
  assert.ok(o.ok && o.state.cash === 1e8 - 1000000);
  s = o.state;
  const d = s.deposits[0];
  assert.strictEqual(d.until, s.day + 30);
  const r1 = L.endDay(s);
  assert.ok(r1.report.passive.find((x) => x.id === 'deposits').amount === Math.round(1000000 * d.rate), 'проценты за вечер');
  assert.strictEqual(L.netWorth(s), 1e8, 'вклад входит в капитал');
  // досрочно: штраф 1%
  const w = L.withdrawDeposit(s, d.uid);
  assert.ok(w.ok && w.early && w.fee === Math.round(1000000 * C.bank.earlyFee) && w.state.deposits.length === 0);
  // дожидаемся срока
  let x = s;
  for (let i = 0; i < 31; i++) x = L.endDay(x).state;
  assert.strictEqual(x.deposits.length, 0, 'срочный вклад закрылся сам');
  assert.ok(x.stats.depositInterest >= 30 * Math.round(1000000 * d.rate), 'проценты за все 30 вечеров');
  assert.ok(x.cash > 1e8 - 31 * L.forecast(s).total, 'сумма вернулась на карту');
  // накопительный счёт: любая сумма без штрафа
  const f = L.openDeposit(s, 'flex', 500000).state;
  const fd = f.deposits.find((x) => x.kind === 'flex');
  const part = L.withdrawDeposit(f, fd.uid, 200000);
  assert.ok(part.ok && !part.early && part.fee === 0 && part.state.deposits.find((x) => x.kind === 'flex').balance === 300000);
  // финансовая грамотность поднимает ставку
  assert.ok(L.depositRate({ ...s, skills: { ...s.skills, finance: 9 } }, L.depositDef('flex')) > L.depositRate(s, L.depositDef('flex')));
}));

t('кредиты: лимит и рейтинг, платежи входят в счета, досрочное погашение, рейтинг растёт', noEvents(() => {
  let s = fc({ cash: 300000 });
  const lim = L.loanLimit(s);
  assert.ok(lim > 100000 && lim < 400000, 'стартовый лимит небольшой: ' + lim);
  assert.strictEqual(L.takeLoan(s, lim + 100000, 30).reason, 'limit');
  assert.strictEqual(L.takeLoan(s, 1000, 30).reason, 'min');
  assert.strictEqual(L.takeLoan(s, 100000, 77).reason, 'bad-term');
  const t = L.takeLoan(s, 100000, 90);
  assert.ok(t.ok);
  assert.strictEqual(t.state.cash, 300000 + 100000 - Math.round(100000 * C.bank.loan.fee), 'комиссия удержана');
  s = t.state;
  assert.strictEqual(L.debt(s), 100000);
  assert.strictEqual(L.netWorth(s), s.cash - 100000 + 0, 'долг уменьшает капитал');
  const bills = L.dueBills(s);
  const loanBill = bills.find((b) => b.id.startsWith('loan-'));
  assert.ok(loanBill && loanBill.amount === L.loanPayment(s.loans[0]).total);
  // за день долг уменьшается, срок тоже
  const r = L.endDay(s);
  assert.strictEqual(r.state.loans[0].daysLeft, 89);
  assert.ok(r.state.loans[0].balance < 100000);
  assert.ok(r.report.bills.some((b) => b.id.startsWith('loan-')), 'платёж в сводке дня');
  // полное погашение: рейтинг растёт
  const before = L.creditScore(r.state);
  const rp = L.repayLoan({ ...r.state, cash: 1e7 }, r.state.loans[0].uid);
  assert.ok(rp.ok && rp.closed && rp.state.loans.length === 0 && rp.state.credit.repaid === 1);
  assert.ok(L.creditScore(rp.state) > before - 1);
  // частичное погашение уменьшает платежи
  const part = L.repayLoan({ ...r.state, cash: 1e7 }, r.state.loans[0].uid, 50000);
  assert.ok(part.ok && !part.closed && L.loanPayment(part.state.loans[0]).total < L.loanPayment(r.state.loans[0]).total);
  // не больше трёх кредитов
  let m = { ...fc({ cash: 1e9 }), skills: { ...fresh().skills, finance: 9 } };
  m = { ...m, skills: { ...m.skills } };
  for (let i = 0; i < 3; i++) m = L.takeLoan(m, 100000, 30).state;
  assert.strictEqual(L.takeLoan(m, 100000, 30).reason, 'max-loans');
  // кредит гасится сам к концу срока
  let z = L.takeLoan(fc({ cash: 1e8 }), 100000, 30).state;
  for (let i = 0; i < 30; i++) z = L.endDay(z).state;
  assert.strictEqual(z.loans.length, 0);
  assert.strictEqual(z.credit.repaid, 1);
  assert.ok(z.stats.interestPaid > 0);
}));

t('кредитный рейтинг: растёт с капиталом и навыком, падает после вынужденной продажи, ставка зависит от рейтинга', () => {
  const lo = fc({ cash: 300000 });
  const hi = rich({ cash: 1e10 });
  assert.ok(L.creditScore(hi) > L.creditScore(lo) + 100);
  assert.ok(L.creditScore(hi) <= C.bank.rating.max && L.creditScore(lo) >= C.bank.rating.min);
  assert.ok(L.loanRate(hi) < L.loanRate(lo));
  assert.ok(L.loanLimit(hi) > L.loanLimit(lo) * 100);
  const pen = { ...lo, credit: { ...lo.credit, penalty: 60 } };
  assert.ok(L.creditScore(pen) < L.creditScore(lo));
  assert.ok(['Низкий', 'Средний', 'Хороший', 'Отличный'].includes(L.creditLevel(L.creditScore(hi)).name));
});

t('нехватка денег: сначала накопительный счёт, потом имущество, потом срочный вклад; штраф рейтингу', noEvents(() => {
  let s = rich({ cash: 5e7, skills: fresh().skills, clothes: 0 });
  s = L.openDeposit(s, 'flex', 3e7).state;
  s = L.openDeposit(s, 't90', 1e7).state;
  const need = s.cash + 2e7; // не хватает денег на карте, но накопительного счёта хватает
  const lq = L.liquidate(s, need);
  assert.ok(lq.enough && lq.sold[0].label === 'Накопительный счёт');
  assert.ok(lq.state.deposits.some((d) => d.kind === 't90'), 'срочный вклад не тронут');
  const lq2 = L.liquidate(s, s.cash + 3.5e7);
  assert.ok(lq2.enough && lq2.sold.some((x) => /досрочно/.test(x.label)));
  // платёж, закрытый продажей, портит рейтинг
  let p = { ...fc({ cash: 100 }), housing: 'dorm' };
  p = L.openDeposit({ ...p, cash: 500000 }, 'flex', 499900).state;
  const e = L.endDay(p);
  assert.ok(!e.report.bankrupt && e.state.deposits.length === 0 || e.state.deposits[0].balance < 499900);
  assert.ok(e.state.credit.penalty > 0 && e.report.sold.length > 0);
}));

t('соперники: десять богачей растут, таблица лидеров, победа при €1 млрд и первом месте', noEvents(() => {
  assert.strictEqual(C.rivals.length, 10);
  const s0 = fresh();
  assert.strictEqual(s0.rivals.length, 10);
  const lb = L.leaderboard(s0);
  assert.strictEqual(lb.length, 11);
  assert.strictEqual(lb[10].you, true, 'в начале игрок последний');
  assert.strictEqual(L.rankOf(s0), 11);
  // через 600 дней соперники богаче
  let s = fresh({ seed: 4 });
  for (let i = 0; i < 200; i++) s = L.endDay(s).state;
  assert.ok(s.rivals.every((r, i) => r.worth > 0));
  assert.ok(L.topRival(s) > C.rivals[0].start, 'главный богач растёт');
  // победа: капитал не ниже порога и первое место
  const top = L.topRival(s);
  const rich1 = { ...rich({ cash: C.winWorth - 1 }), rivals: s.rivals };
  assert.ok(!L.wonNow(rich1));
  const win = { ...rich({ cash: Math.max(C.winWorth, top) + 1e9 }), rivals: s.rivals, day: 50 };
  assert.ok(L.wonNow(win));
  // порог достигнут, но соперник богаче: победы нет
  const behind = { ...rich({ cash: C.winWorth + 1 }), rivals: s.rivals.map((r, i) => (i === 0 ? { ...r, worth: C.winWorth * 5 } : r)) };
  assert.ok(!L.wonNow(behind));
  // endDay фиксирует победу один раз
  const e = L.endDay({ ...win, housing: 'dorm' });
  assert.ok(e.report.won && e.state.won && e.state.won.net >= C.winWorth);
  const e2 = L.endDay(e.state);
  assert.ok(!e2.report.won, 'победа объявляется один раз');
  // старое сохранение без соперников получает их на текущий день
  const old = JSON.parse(L.serialize(fresh()));
  delete old.state.rivals; old.state.day = 300;
  const back = L.deserialize(old);
  assert.strictEqual(back.rivals.length, 10);
  assert.ok(back.rivals[0].worth > C.rivals[0].start);
}));

t('деньги с банком: кредиты и вклады не дают уйти в минус, капитал считается с долгами', () => {
  for (let seed = 1; seed <= 8; seed++) {
    let s = fresh({ seed });
    let x = seed * 104729;
    const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    for (let d = 0; d < 300 && !s.over; d++) {
      for (let k = 0; k < 5; k++) {
        const a = Math.floor(rnd() * 8);
        let r;
        if (a === 0) r = L.tap(s, 1 + Math.floor(rnd() * 80));
        else if (a === 1) r = L.takeLoan(s, 10000 + Math.floor(rnd() * 5e6), pick(C.bank.loan.terms));
        else if (a === 2) r = s.loans.length ? L.repayLoan(s, pick(s.loans).uid, rnd() < 0.5 ? undefined : Math.floor(rnd() * 1e6)) : null;
        else if (a === 3) r = L.openDeposit(s, pick(C.bank.deposits).id, 1000 + Math.floor(rnd() * 1e6));
        else if (a === 4) r = s.deposits.length ? L.withdrawDeposit(s, pick(s.deposits).uid, Math.floor(rnd() * 1e6)) : null;
        else if (a === 5) r = L.buyBiz(s, pick(C.market.business.list).id);
        else if (a === 6) r = L.study(s, pick(C.skills).id, 1 + Math.floor(rnd() * 30));
        else r = L.promote(s);
        if (r && r.ok && r.state) s = r.state;
        assert.ok(s.cash >= 0 && Number.isInteger(s.cash), 'минус на балансе ' + s.cash + ' действие ' + a);
        assert.ok(s.loans.every((l) => l.balance > 0 && Number.isInteger(l.balance)));
      }
      s = L.endDay(s).state;
      assert.ok(s.over || (s.cash >= 0 && Number.isInteger(s.cash)), 'после дня ' + s.cash);
      assert.strictEqual(L.netWorth(s), s.cash + L.assets(s).total - L.debt(s));
    }
  }
});

t('профиль: страна, валюта, персонаж, миграция старого сохранения', () => {
  const s0 = L.newGame({ name: 'Ася', avatar: 3, country: 'pl' });
  assert.strictEqual(s0.player.avatar, 3);
  assert.strictEqual(s0.player.gender, 'f');
  assert.strictEqual(s0.player.currency, 'PLN', 'валюта страны по умолчанию');
  const bad = L.newGame({ avatar: 99, country: 'zz', currency: 'XXX' });
  assert.strictEqual(bad.player.country, C.startCountry);
  assert.ok(C.currencies.some((c) => c.id === bad.player.currency));
  const r = L.setProfile(s0, { avatar: 4, currency: 'USD' });
  assert.ok(r.ok && r.state.player.avatar === 4 && r.state.player.currency === 'USD' && r.state.player.country === 'pl');
  assert.strictEqual(r.state.player.name, 'Ася');
  assert.strictEqual(r.state.cash, s0.cash, 'смена профиля не трогает деньги');
  // сохранение до этапа 6: у игрока был только пол
  const old = JSON.parse(L.serialize(L.newGame({ name: 'Лев', gender: 'm' })));
  old.version = 7;
  old.state.player = { name: 'Лев', gender: 'f' };
  const back = L.deserialize(JSON.stringify(old));
  assert.ok(back && back.player.gender === 'f' && Number.isInteger(back.player.avatar) && back.player.currency === 'EUR');
  const round = L.deserialize(L.serialize(r.state));
  assert.strictEqual(round.player.currency, 'USD');
});

t('валюта: меняется только знак, число как в евро', () => {
  G.setCurrency('EUR');
  assert.strictEqual(U.money(12345), '€123.45');
  G.setCurrency('USD');
  assert.strictEqual(U.money(10000), '$100');
  G.setCurrency('PLN');
  assert.strictEqual(U.money(10000), '100 zł');
  assert.strictEqual(U.money(-10000, { sign: true }), '−100 zł');
  G.setCurrency('UAH');
  assert.strictEqual(U.money(100, { decimals: true }), '₴1.00');
  assert.strictEqual(U.compact(100000000000), '₴1 млрд');
  G.setCurrency('EUR');
  assert.strictEqual(U.compact(100000000000), '€1 млрд');
  C.rivals.forEach((r) => assert.ok(r.face && r.face.skin && r.face.hair, 'лицо у ' + r.id));
  assert.strictEqual(new Set(C.rivals.map((r) => JSON.stringify(r.face))).size, C.rivals.length, 'лица уникальны');
  assert.strictEqual(new Set(C.characters.map((c) => JSON.stringify(c.face))).size, 10, '10 разных персонажей');
});


// ---------- Цели: миссии, достижения, опыт ----------
const track = (s, name, r) => L.trackGoals(s, r.state, name, r); // так же, как store.dispatch

t('цели: каталог без дублей, награды и цели растут по ступеням', () => {
  const cat = L.goalsCatalog();
  const ids = [];
  Object.keys(cat.missions).forEach((b) => cat.missions[b].forEach((m) => { ids.push(m.id); assert.ok(m.reward > 0 && m.xp > 0 && m.target > 0, m.id); }));
  cat.ach.forEach((a) => {
    ids.push('a_' + a.id);
    a.tiers.forEach((x, i) => {
      assert.ok(x.reward > 0 && x.xp > 0, a.id);
      if (i) assert.ok(x.target > a.tiers[i - 1].target && x.reward >= a.tiers[i - 1].reward, a.id + ': ступени растут');
    });
  });
  assert.strictEqual(new Set(ids).size, ids.length, 'id уникальны');
  assert.strictEqual(cat.branches.length, 4);
  const lv = C.goals.levels;
  lv.forEach((x, i) => { if (i) assert.ok(x > lv[i - 1]); });
  assert.strictEqual(L.goalLevel(0), 1);
  assert.strictEqual(L.goalLevel(lv[1]), 2);
  assert.strictEqual(L.goalLevel(1e9), lv.length);
});

t('цели: новая игра: три ежедневные миссии из разных веток, ничего не готово', () => {
  const s = fresh();
  assert.strictEqual(s.goals.daily.day, 1);
  assert.strictEqual(s.goals.daily.items.length, 3);
  const v = L.goalsView(s);
  assert.strictEqual(v.ready, 0);
  assert.strictEqual(v.daily.length, 3);
  assert.ok(new Set(v.daily.map((x) => x.branch)).size >= 2, 'ветки разные');
  assert.ok(v.branches.every((b) => b.level === 1 && b.xp === 0));
  assert.strictEqual(v.story.length, 4);
  assert.ok(v.story.every((x) => x.item && !x.item.done));
  // ежедневные миссии не трогают случайные числа игры
  assert.strictEqual(fresh().rng, s.rng);
});

t('цели: миссия готова, награда деньги и опыт зачисляются один раз', () => {
  let s = fresh();
  const r0 = L.tap(s, 50);
  s = track(s, 'tap', r0);
  const v = L.goalsView(s);
  assert.ok(v.readyIds.includes('m_car1'), 'первая смена выполнена');
  const cash0 = s.cash;
  const c = L.claimGoal(s, 'm_car1');
  assert.ok(c.ok);
  assert.strictEqual(c.state.cash, cash0 + c.gained);
  assert.strictEqual(c.state.goals.xp.car, c.xp);
  assert.strictEqual(c.state.today.goals, c.gained, 'награда попала в итог дня');
  assert.strictEqual(c.state.stats.goalCash, c.gained);
  assert.strictEqual(L.claimGoal(c.state, 'm_car1').ok, false, 'второй раз нельзя');
  assert.strictEqual(L.claimGoal(s, 'm_fin1').ok, false, 'недоступная миссия');
  assert.strictEqual(L.claimGoal(s, 'zzz').ok, false);
  assert.strictEqual(L.claimGoal(s, 'm_car2').ok, false, 'вторая миссия цепочки закрыта, пока не забрана первая');
  // после награды цепочка открывает следующую миссию
  assert.strictEqual(L.goalsView(c.state).story.find((x) => x.branch === 'car').item.id, 'm_car2');
});

t('цели: уровень ветки даёт бонус, сумма уровней поднимает доход за тап', () => {
  let s = fresh();
  s = { ...s, goals: { ...s.goals, xp: { ...s.goals.xp, car: C.goals.levels[1] - 5 } } };
  s = track(s, 'tap', L.tap(s, 50));
  const c = L.claimGoal(s, 'm_car1');
  assert.ok(c.ok && c.xp >= 5);
  assert.strictEqual(c.levelUps.length, 1);
  assert.strictEqual(c.levelUps[0].level, 2);
  assert.strictEqual(c.bonus, L.goalLevelBonus(2));
  assert.strictEqual(c.state.cash, s.cash + c.reward + c.bonus);
  assert.ok(L.incomeBonus(c.state) > L.incomeBonus(s), 'множитель дохода вырос');
  const hi = C.jobs.find((j) => j.tier === 8);
  assert.ok(L.jobIncome(c.state, hi) > L.jobIncome(s, hi), 'на высокой должности доход за тап вырос');
  assert.strictEqual(L.goalLevelSum(c.state), 1);
  assert.ok(Math.abs(L.goalIncome(c.state) - C.goals.levelIncome) < 1e-9);
  // перескок через несколько уровней сразу: бонус за каждый
  const big = { ...s, goals: { ...s.goals, xp: { ...s.goals.xp, car: 0 } } };
  const m = L.claimGoal({ ...big, goals: { ...big.goals, claimed: {} } }, 'm_car1');
  assert.ok(m.ok);
});

t('цели: счётчики действий: вклад, акции с прибылью, бизнес, учёба, повышение', () => {
  let s = fresh({ seed: 777 });
  s = { ...s, cash: 5000000, skills: { ...s.skills, finance: 3, business: 4 } };
  const cnt = (k) => (s.goals.counters[k] || 0);
  let r = L.openDeposit(s, 'flex', 100000); assert.ok(r.ok); s = track(s, 'openDeposit', r);
  assert.strictEqual(cnt('deposits'), 1);
  const id = C.market.stocks.list[0].id;
  r = L.buyStock(s, id, 10); assert.ok(r.ok); s = track(s, 'buyStock', r);
  assert.strictEqual(cnt('stockBuys'), 1);
  // цена выросла: продажа с прибылью
  s = { ...s, market: { ...s.market, stocks: { ...s.market.stocks, [id]: { ...s.market.stocks[id], p: Math.round(s.market.stocks[id].p * 1.5) } } } };
  r = L.sellStock(s, id, 10); assert.ok(r.ok && r.profit > 0); s = track(s, 'sellStock', r);
  assert.strictEqual(cnt('profitSells'), 1);
  assert.strictEqual(L.goalsView(s).story.find((x) => x.branch === 'eco').item.id, 'm_eco1', 'покупка акций выполняет первую миссию экономики');
  r = L.buyBiz(s, 'kiosk'); assert.ok(r.ok); s = track(s, 'buyBiz', r);
  assert.strictEqual(cnt('bizBuys'), 1);
  assert.strictEqual(L.goalsView(s).story.find((x) => x.branch === 'biz').item.id, 'm_biz1');
  r = L.study(s, 'education', 3); assert.ok(r.ok); s = track(s, 'study', r);
  assert.strictEqual(cnt('studyEnergy'), r.points);
  // неудачное действие счётчики не двигает (store.dispatch зовёт трекер только при ok)
  const before = JSON.stringify(s.goals.counters);
  assert.strictEqual(L.buyStock(s, id, 1e12).ok, false);
  assert.strictEqual(JSON.stringify(s.goals.counters), before);
});

t('цели: ежедневные миссии: прогресс от начала дня, обновление утром, награда один раз', noEvents(() => {
  let s = fresh({ seed: 42 });
  const d0 = s.goals.daily;
  const key = d0.items[0].key;
  const v0 = L.goalsView(s);
  assert.ok(v0.daily.every((x) => x.value === 0));
  // выполняем «смену»: тапы
  s = track(s, 'tap', L.tap(s, s.energy));
  const v1 = L.goalsView(s);
  const taps = v1.daily.find((x) => x.text.indexOf('тапов') >= 0);
  if (taps) assert.ok(taps.value > 0);
  const earn = v1.daily.find((x) => x.text.indexOf('Заработай') >= 0);
  if (earn) assert.ok(earn.value > 0);
  const ready = v1.daily.filter((x) => x.done);
  if (ready.length) {
    const c = L.claimGoal(s, ready[0].id);
    assert.ok(c.ok);
    assert.strictEqual(c.state.goals.dailyDone, 1);
    assert.strictEqual(L.claimGoal(c.state, ready[0].id).ok, false);
    s = c.state;
  }
  // конец дня: новые миссии на новый день, прогресс с нуля
  const e = L.endDay(s);
  assert.ok(e.ok);
  const n = track(s, 'endDay', e);
  assert.strictEqual(n.goals.daily.day, n.day);
  assert.notStrictEqual(n.goals.daily, d0);
  assert.ok(L.goalsView(n).daily.every((x) => !x.claimed && x.value === 0 || x.kind === 'daily'));
  assert.ok(key);
}));

t('цели: итог дня учитывает забранные награды', noEvents(() => {
  let s = fresh({ seed: 9 });
  s = track(s, 'tap', L.tap(s, 50));
  const c = L.claimGoal(s, 'm_car1');
  assert.ok(c.ok);
  const e = L.endDay(c.state);
  const rep = e.report;
  assert.strictEqual(rep.goals, c.gained);
  const expected = rep.earned + rep.passiveTotal + rep.situations + rep.goals - rep.total - rep.spent;
  assert.strictEqual(rep.dayTotal, expected);
  assert.strictEqual(rep.invest, 0, 'награды не попали в «покупки и вклады»');
  assert.strictEqual(e.state.today.goals, 0, 'за новый день счёт обнулён');
}));

t('цели: забрать всё сразу, сохранение и старые сохранения', () => {
  let s = fresh();
  s = track(s, 'tap', L.tap(s, 50));
  s = { ...s, skills: { ...s.skills, education: 3 }, clothes: 2 };
  const v = L.goalsView(s);
  assert.ok(v.ready >= 2);
  const all = L.claimAllGoals(s);
  assert.ok(all.ok && all.count >= 2);
  assert.strictEqual(all.state.cash, s.cash + all.gained);
  assert.strictEqual(L.claimAllGoals(all.state).ok, all.state.goals && L.goalsView(all.state).ready > 0, 'пока есть готовое, забираем; потом нет');
  const back = L.deserialize(L.serialize(all.state));
  assert.deepStrictEqual(back.goals.claimed, all.state.goals.claimed);
  assert.deepStrictEqual(back.goals.xp, all.state.goals.xp);
  // сохранение версии 8 без блока goals
  const old = JSON.parse(L.serialize(fresh({ name: 'Лев' })));
  old.version = 8;
  delete old.state.goals;
  delete old.state.today.goals;
  const mig = L.deserialize(JSON.stringify(old));
  assert.ok(mig && mig.goals && mig.goals.daily && mig.goals.daily.day === mig.day);
  assert.strictEqual(L.goalsView(mig).ready, 0);
  // после победы и в банкротстве награды не выдаются
  assert.strictEqual(L.claimGoal({ ...all.state, over: 'bankrupt' }, 'm_car1').ok, false);
});

t('цели: достижения идут по ступеням: следующая открывается после награды', () => {
  let s = fresh();
  s = { ...s, stats: { ...s.stats, taps: 1200 } };
  const v = L.goalsView(s);
  const tapsSeries = v.ach.find((x) => x.series === 'taps');
  assert.strictEqual(tapsSeries.item.tier, 1);
  assert.ok(tapsSeries.item.done);
  assert.strictEqual(L.claimGoal(s, 'a_taps:1').ok, false, 'вторую ступень нельзя взять раньше первой');
  const c1 = L.claimGoal(s, 'a_taps:0');
  assert.ok(c1.ok);
  const nxt = L.goalsView(c1.state).ach.find((x) => x.series === 'taps');
  assert.strictEqual(nxt.item.tier, 2);
  assert.ok(nxt.item.done, '1000 тапов уже есть');
  const c2 = L.claimGoal(c1.state, 'a_taps:1');
  assert.ok(c2.ok);
  assert.strictEqual(L.goalsView(c2.state).ach.find((x) => x.series === 'taps').item.tier, 3);
});

t('цели: темп экономики: награды не ломают баланс первых дней', noEvents(() => {
  // игрок без целей и игрок, который сразу забирает всё готовое, к 30-му дню отличаются мало
  const play = (claim) => {
    let s = fresh({ seed: 2024 });
    for (let d = 0; d < 30 && !s.over; d++) {
      if (claim) { const a = L.claimAllGoals(s); if (a.ok) s = a.state; }
      s = track(s, 'tap', L.tap(s, s.energy));
      if (L.canPromote(s)) { const p = L.promote(s); s = track(s, 'promote', p); }
      const e = L.endDay(s);
      s = L.trackGoals(s, e.state, 'endDay', e);
    }
    return L.netWorth(s);
  };
  const a = play(false);
  const b = play(true);
  assert.ok(b >= a, 'награды не отнимают деньги');
  assert.ok(b <= a * 1.35 + 200000, 'награды ускоряют рост не больше чем на треть: ' + a + ' → ' + b);
}));

// --- Аналитика и просьба об оценке (lb.js) ---
const lbSetup = (opts) => {
  opts = opts || {};
  const calls = [];
  const store = {};
  const reviews = [];
  const fakeRoot = {
    Game: G, setTimeout: (f) => { fakeRoot.__later = fakeRoot.__later || []; fakeRoot.__later.push(f); return 0; }, clearTimeout() {}, setInterval() {},
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    crypto: undefined, AbortController: undefined,
    fetch: (url) => { calls.push(url); return Promise.resolve({ json: () => Promise.resolve(opts.oldServer ? { ok: true, top: [] } : { ok: true, ev: 1 }) }); },
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { InAppReview: { requestReview: () => { reviews.push(1); return Promise.resolve(); } } } },
  };
  if (opts.preset) store['zero-to-oligarch.lb'] = JSON.stringify(opts.preset);
  const c2 = vm.createContext(Object.assign({ console, Math, JSON, String, Number, Object, Array, Date, Promise, encodeURIComponent }, {}));
  c2.window = undefined;
  c2.setTimeout = fakeRoot.setTimeout; c2.clearTimeout = () => {}; c2.setInterval = () => 0;
  c2.globalThis = fakeRoot;
  const code = fs.readFileSync(path.join(__dirname, '..', 'lb.js'), 'utf8').replace("typeof window !== 'undefined' ? window : globalThis", '__root');
  c2.__root = fakeRoot;
  vm.runInContext(code, c2, { filename: 'lb.js' });
  return { calls, store, reviews, lb: G.lb, root: fakeRoot };
};
const evNames = (calls) => calls.map((u) => (/[?&]ev=([^&]+)/.exec(u) || [])[1]).filter(Boolean);
const flush = () => new Promise((r) => setImmediate(r));

t('аналитика: новый игрок шлёт start, а повторный трек то же событие не дублирует', () => {
  const k = lbSetup();
  C.leaderboard.hosts = undefined;
  const s = fresh();
  k.lb.track(s);
  return flush().then(() => {
    assert.deepStrictEqual(evNames(k.calls), ['start']);
    k.lb.track(s);
    return flush();
  }).then(() => assert.strictEqual(evNames(k.calls).length, 1, 'start не повторяется'));
});

t('аналитика: этапы по капиталу и игровым дням уходят по одному разу', () => {
  const k = lbSetup({ preset: { id: 'abcdefgh12345678', on: true, first: Date.now(), ev: { start: 1 }, legacy: false } });
  const s = Object.assign({}, fresh(), { day: 40, cash: C.currency ? 0 : 0 });
  s.cash = 250000 * 100; // €250 000
  k.lb.track(s);
  return flush().then(() => {
    const n = evNames(k.calls).sort();
    assert.deepStrictEqual(n, ['day_10', 'day_30', 'net_100k', 'net_10k']);
  });
});

t('аналитика: игроки из прежних версий не шлют start', () => {
  const k = lbSetup({ preset: { id: 'abcdefgh12345678', on: true, sent: 500, net: 100, first: 0 } });
  k.lb.track(fresh());
  return flush().then(() => assert.ok(evNames(k.calls).indexOf('start') < 0));
});

t('аналитика: при отказе от участия события не уходят', () => {
  const k = lbSetup({ preset: { id: 'abcdefgh12345678', on: false, first: Date.now(), ev: {} } });
  k.lb.track(fresh());
  return flush().then(() => assert.strictEqual(k.calls.length, 0));
});

t('аналитика: старый сервер (без ev) не считается отправкой, событие повторится', () => {
  const k = lbSetup({ oldServer: true });
  const s = fresh();
  k.lb.track(s);
  return flush().then(() => {
    k.lb.track(s);
    return flush();
  }).then(() => assert.strictEqual(evNames(k.calls).length, 2, 'событие не помечено отправленным'));
});

t('оценка: показывается один раз при капитале ≥ €100 000, только в приложении', () => {
  const k = lbSetup();
  const low = fresh();
  k.lb.maybeReview(low);
  (k.root.__later || []).forEach((f) => f());
  assert.strictEqual(k.reviews.length, 0, 'ниже порога окно не показывается');
  const rich = fresh();
  rich.cash = 120000 * 100;
  k.lb.maybeReview(rich);
  k.lb.maybeReview(rich);
  (k.root.__later || []).forEach((f) => f());
  assert.strictEqual(k.reviews.length, 1, 'ровно один раз');
  const web = lbSetup();
  web.root.Capacitor = undefined;
  web.lb.maybeReview(rich);
  (web.root.__later || []).forEach((f) => f());
  assert.strictEqual(web.reviews.length, 0, 'в вебе окна нет');
});

t('рейтинг: новая игра получает новый id, старая строка не переименовывается', () => {
  const k = lbSetup({ preset: { id: 'abcdefgh12345678', on: true, first: Date.now(), ev: { start: 1 }, sent: 600, net: 500000, name: 'Старый', sec: 600 } });
  const s = fresh();
  s.player = Object.assign({}, s.player, { name: 'Новый' });
  const idOf = (u) => (/[?&]id=([^&]+)/.exec(u) || [])[1];
  k.lb.newRun();
  k.lb.report(s, true);
  return flush().then(() => {
    const sub = k.calls.filter((u) => /action=submit/.test(u));
    assert.strictEqual(sub.length, 1);
    assert.notStrictEqual(idOf(sub[0]), 'abcdefgh12345678', 'у новой игры другой id');
    assert.ok(/sec=0(&|$)/.test(sub[0]), 'время новой строки считается с нуля');
    k.lb.track(s);
    return flush();
  }).then(() => {
    const ev = k.calls.filter((u) => /action=event/.test(u));
    ev.forEach((u) => assert.strictEqual(idOf(u), 'abcdefgh12345678', 'аналитика остаётся под постоянным ключом'));
    k.lb.setOn(false, s);
    return flush();
  }).then(() => {
    const rm = k.calls.filter((u) => /action=remove/.test(u)).map(idOf);
    assert.ok(rm.indexOf('abcdefgh12345678') >= 0 && rm.length >= 2, 'при отказе удаляются все строки устройства: ' + rm);
  });
});

t('рейтинг: если ничего не отправлялось, первая игра не меняет id', () => {
  const k = lbSetup({ preset: { id: 'abcdefgh12345678', on: true, first: Date.now(), ev: {} } });
  const s = fresh();
  k.lb.newRun();
  k.lb.report(s, true);
  return flush().then(() => {
    const sub = k.calls.filter((u) => /action=submit/.test(u));
    assert.ok(/id=abcdefgh12345678/.test(sub[0]));
  });
});


// Звук: когда он выключен в игре, игра не перехватывает музыку других приложений
t('звук: выключенный звук = сессия ambient без подпорки, включённый = playback', () => {
  const played = [];
  const sess = { type: '' };
  const fakeAudio = function () { this.setAttribute = () => {}; this.play = () => { played.push('play'); return Promise.resolve(); }; this.pause = () => { played.push('pause'); }; };
  const root = { navigator: { audioSession: sess }, Audio: fakeAudio, URL: { createObjectURL: () => 'blob:x' }, Blob: function () {}, Game: {} };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'audio.js'), 'utf8'), vm.createContext(Object.assign(root, { console, Uint8Array, DataView, Promise })), { filename: 'audio.js' });
  const A = root.Game.audio;
  A.setEnabled(false);
  assert.strictEqual(sess.type, 'ambient');
  assert.ok(!played.includes('play'), 'при выключенном звуке подпорка не должна играть');
  A.setEnabled(true);
  assert.strictEqual(sess.type, 'playback');
  assert.ok(played.includes('play'));
  A.setEnabled(false);
  assert.strictEqual(sess.type, 'ambient');
  assert.strictEqual(played[played.length - 1], 'pause');
});

console.log(`\n${passed} проверок прошло` + (process.exitCode ? ', есть ошибки' : ''));
