/*
 * Банк: вклады, кредиты, кредитный рейтинг. Подключается к Game.logic после market.js и дополняет его:
 * пассивный доход (проценты по вкладам), ликвидацию при нехватке денег и ежедневные счета (платежи по кредитам).
 */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const L = G.logic;
  const C = () => G.CONFIG;
  const B = () => C().bank;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lvl = (s, id) => (s.skills && s.skills[id]) || 1;

  // ---------- Вклады ----------
  L.depositDef = (id) => B().deposits.find((d) => d.id === id);
  L.depositRate = (s, def) => def.rate * (1 + B().depositRatePerFinance * (lvl(s, 'finance') - 1));
  L.depositsTotal = (s) => (s.deposits || []).reduce((a, d) => a + d.balance, 0);
  L.depositInterest = (s) => (s.deposits || []).reduce((a, d) => a + Math.round(d.balance * d.rate), 0);

  const nextUid = (s) => {
    const seq = ((s.credit && s.credit.seq) || 0) + 1;
    return { seq, uid: 'b' + seq, credit: { ...s.credit, seq } };
  };

  L.openDeposit = function (s, kind, amount) {
    const def = L.depositDef(kind);
    if (!def || s.over) return { ok: false, reason: 'bad-id', state: s };
    amount = Math.round(amount);
    if (!(amount >= B().minDeposit)) return { ok: false, reason: 'min', state: s, min: B().minDeposit };
    if (amount > s.cash) return { ok: false, reason: 'no-cash', state: s, price: amount };
    const n = nextUid(s);
    const dep = { uid: n.uid, kind, balance: amount, rate: L.depositRate(s, def), opened: s.day, until: def.term ? s.day + def.term : null };
    return { ok: true, state: { ...s, cash: s.cash - amount, deposits: (s.deposits || []).concat([dep]), credit: n.credit }, deposit: dep };
  };

  // Снять вклад. Накопительный счёт: любая сумма (amount не задан: всё). Срочный: только целиком, досрочно со штрафом.
  L.withdrawDeposit = function (s, uid, amount) {
    const list = s.deposits || [];
    const d = list.find((x) => x.uid === uid);
    if (!d || s.over) return { ok: false, reason: 'bad-id', state: s };
    const def = L.depositDef(d.kind);
    const early = !!d.until && s.day < d.until;
    let take = def.term ? d.balance : clamp(Math.round(amount == null ? d.balance : amount), 0, d.balance);
    if (take <= 0) return { ok: false, reason: 'min', state: s };
    const fee = early ? Math.round(take * B().earlyFee) : 0;
    const rest = d.balance - take;
    const deposits = rest > 0 ? list.map((x) => (x.uid === uid ? { ...x, balance: rest } : x)) : list.filter((x) => x.uid !== uid);
    return { ok: true, state: { ...s, cash: s.cash + take - fee, deposits, stats: { ...s.stats, spent: s.stats.spent + fee } }, amount: take, fee, early };
  };

  // ---------- Кредитный рейтинг ----------
  L.debt = (s) => (s.loans || []).reduce((a, l) => a + l.balance, 0);

  L.creditScore = function (s) {
    const r = B().rating;
    const nw = Math.max(0, L.netWorth(s));
    const cr = s.credit || {};
    const pts = r.base + r.wealthPts * Math.log10(1 + nw / 100000) + r.perFinance * (lvl(s, 'finance') - 1) + Math.min(r.repaidMax, (cr.repaid || 0) * r.repaidBonus) - (cr.penalty || 0);
    return Math.round(clamp(pts, r.min, r.max));
  };
  L.creditLevel = (score) => {
    let cur = B().rating.levels[0];
    for (const l of B().rating.levels) if (score >= l.from) cur = l;
    return cur;
  };
  const scoreShare = (s) => (L.creditScore(s) - B().rating.min) / (B().rating.max - B().rating.min);
  L.loanRate = (s) => B().loan.baseRate - B().loan.rateDiscount * scoreShare(s);
  // Общий лимит долга: зависит от капитала и рейтинга. Долг уже входит в капитал со знаком минус.
  L.loanLimit = function (s) {
    const c = B().loan;
    const base = Math.max(L.netWorth(s), c.minBase);
    return Math.round((c.limitBase + c.limitSlope * scoreShare(s)) * base);
  };
  L.creditAvailable = (s) => ((s.loans || []).length >= B().loan.maxLoans ? 0 : Math.max(0, L.loanLimit(s) - L.debt(s)));

  // ---------- Кредиты ----------
  // Платёж за день: равная доля основного долга плюс проценты на остаток. В последний день гасится весь остаток.
  L.loanPayment = function (loan) {
    const interest = Math.round(loan.balance * loan.rate);
    const principal = loan.daysLeft <= 1 ? loan.balance : Math.round(loan.balance / loan.daysLeft);
    return { interest, principal, total: interest + principal };
  };

  L.loanQuote = function (s, amount, term) {
    const rate = L.loanRate(s);
    const fee = Math.round(amount * B().loan.fee);
    const first = L.loanPayment({ balance: amount, rate, daysLeft: term });
    // переплата: сумма процентов при равных платежах основного долга (приближённо, но точно по правилам)
    let bal = amount, over = 0;
    for (let d = term; d >= 1; d--) {
      const p = L.loanPayment({ balance: bal, rate, daysLeft: d });
      over += p.interest;
      bal -= p.principal;
    }
    return { rate, fee, payout: amount - fee, daily: first.total, first, overpay: over + fee };
  };

  L.takeLoan = function (s, amount, term) {
    const c = B().loan;
    if (s.over) return { ok: false, reason: 'over', state: s };
    if (!c.terms.includes(term)) return { ok: false, reason: 'bad-term', state: s };
    amount = Math.round(amount);
    if (!(amount >= c.minLoan)) return { ok: false, reason: 'min', state: s, min: c.minLoan };
    if ((s.loans || []).length >= c.maxLoans) return { ok: false, reason: 'max-loans', state: s };
    const avail = L.creditAvailable(s);
    if (amount > avail) return { ok: false, reason: 'limit', state: s, available: avail };
    const q = L.loanQuote(s, amount, term);
    const n = nextUid(s);
    const loan = { uid: n.uid, balance: amount, principal: amount, rate: q.rate, daysLeft: term, term, taken: s.day };
    return {
      ok: true,
      state: { ...s, cash: s.cash + q.payout, loans: (s.loans || []).concat([loan]), credit: n.credit, stats: { ...s.stats, spent: s.stats.spent + q.fee } },
      loan,
      quote: q,
    };
  };

  // Досрочное погашение: всё или часть. Платежи после этого уменьшаются, срок остаётся.
  L.repayLoan = function (s, uid, amount) {
    const list = s.loans || [];
    const l = list.find((x) => x.uid === uid);
    if (!l || s.over) return { ok: false, reason: 'bad-id', state: s };
    const pay = clamp(Math.round(amount == null ? l.balance : amount), 0, Math.min(l.balance, s.cash));
    if (pay <= 0) return { ok: false, reason: s.cash <= 0 ? 'no-cash' : 'min', state: s };
    const left = l.balance - pay;
    const loans = left > 0 ? list.map((x) => (x.uid === uid ? { ...x, balance: left } : x)) : list.filter((x) => x.uid !== uid);
    const credit = left > 0 ? s.credit : { ...s.credit, repaid: ((s.credit && s.credit.repaid) || 0) + 1 };
    return { ok: true, state: { ...s, cash: s.cash - pay, loans, credit }, paid: pay, closed: left <= 0 };
  };

  // Конец дня: платёж уже списан вместе со счетами, здесь двигаем остатки и сроки. Возвращает { state, closed, interest }.
  L.advanceLoans = function (s) {
    let interest = 0;
    let repaid = 0;
    const closed = [];
    const loans = [];
    for (const l of s.loans || []) {
      const p = L.loanPayment(l);
      interest += p.interest;
      const balance = l.balance - p.principal;
      if (l.daysLeft <= 1 || balance <= 0) { repaid++; closed.push(l); continue; }
      loans.push({ ...l, balance, daysLeft: l.daysLeft - 1 });
    }
    const credit = { ...s.credit, repaid: ((s.credit && s.credit.repaid) || 0) + repaid };
    return { state: { ...s, loans, credit }, closed, interest };
  };

  // Срочные вклады, у которых вышел срок, возвращаются на карту. Возвращает { state, closed }.
  L.matureDeposits = function (s) {
    const closed = (s.deposits || []).filter((d) => d.until != null && s.day >= d.until);
    if (!closed.length) return { state: s, closed };
    const back = closed.reduce((a, d) => a + d.balance, 0);
    return { state: { ...s, cash: s.cash + back, deposits: s.deposits.filter((d) => !closed.includes(d)) }, closed, back };
  };

  // ---------- Встраивание в проценты, ликвидацию и капитал ----------
  const passiveForecast0 = L.passiveForecast;
  L.passiveForecast = function (s) {
    const f = passiveForecast0(s);
    const d = L.depositInterest(s);
    return { ...f, deposits: d, total: f.total + d };
  };
  const passive0 = L.passive;
  L.passive = function (s, rnd) {
    const r = passive0(s, rnd);
    const d = L.depositInterest(s);
    if (d) r.lines.push({ id: 'deposits', label: G.t('Проценты по вкладам'), amount: d });
    return { ...r, total: r.total + d };
  };

  const assets0 = L.assets;
  L.assets = function (s) {
    const a = assets0(s);
    const deposits = L.depositsTotal(s);
    return { ...a, deposits, debt: L.debt(s), total: a.total + deposits };
  };

  // Нехватка денег: сначала накопительный счёт, потом обычная продажа имущества, в самом конце срочные вклады со штрафом.
  const liquidate0 = L.liquidate;
  L.liquidate = function (s, target) {
    let cur = s;
    const sold = [];
    for (const d of (cur.deposits || []).filter((x) => x.until == null).sort((a, b) => b.balance - a.balance)) {
      if (cur.cash >= target) break;
      const r = L.withdrawDeposit(cur, d.uid, Math.min(d.balance, target - cur.cash));
      if (r.ok) { cur = r.state; sold.push({ label: L.depositDef(d.kind).name, amount: r.amount }); }
    }
    const res = cur.cash >= target ? { state: cur, sold: [], enough: true } : liquidate0(cur, target);
    cur = res.state;
    let enough = res.enough;
    const all = sold.concat(res.sold);
    if (!enough) {
      for (const d of (cur.deposits || []).filter((x) => x.until != null).sort((a, b) => a.until - b.until)) {
        if (cur.cash >= target) break;
        const r = L.withdrawDeposit(cur, d.uid);
        if (r.ok) { cur = r.state; all.push({ label: L.depositDef(d.kind).name + G.t(' (досрочно)'), amount: r.amount - r.fee }); }
      }
      enough = cur.cash >= target;
    }
    return { state: cur, sold: all, enough };
  };
})(typeof window !== 'undefined' ? window : globalThis);
