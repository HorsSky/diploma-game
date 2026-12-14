/* Раздел «Инвестиции» (акции, недвижимость, бизнес, лотерея) и автосалон во вкладке «Транспорт».
   Подключается к ui.js через G.ui.kit и G.ui.handlers. Перед каждой покупкой показывается лист сделки со всем, что получишь. */
(function (root) {
  'use strict';
  const G = root.Game;
  const C = () => G.CONFIG;
  const M = () => C().market;
  const L = G.logic;
  const U = G.util;
  const esc = U.esc;
  const money = U.money;
  const kit = G.ui.kit;
  const store = () => kit.store();
  const toast = G.ui.toast;

  const SUBS = [
    { id: 'stocks', name: 'Акции' },
    { id: 'estate', name: 'Недвижимость' },
    { id: 'business', name: 'Бизнес' },
    { id: 'lottery', name: 'Лотерея' },
  ];
  let sub = 'stocks';
  let lastLottery = null;

  const big = (c) => (Math.abs(c) >= 1e8 ? U.compact(c) : money(c, { round: Math.abs(c) >= 1e5 }));
  const price = (c) => money(c, { decimals: c % 100 !== 0 });
  const pct = (x) => (x >= 0 ? '+' : '−') + Math.abs(x * 100).toFixed(1).replace(/\.0$/, '') + '%';
  const pct1 = (x) => (x * 100).toFixed(1).replace(/\.0$/, '') + '%';
  const li = (arr) => '<ul class="bullets">' + arr.map((t) => '<li>' + t + '</li>').join('') + '</ul>';
  const rowsHtml = (rows) => '<ul class="ledger compact">' + rows.map((r) => '<li><span>' + r[0] + '</span><b class="num">' + r[1] + '</b></li>').join('') + '</ul>';

  const skillName = (id) => C().skills.find((x) => x.id === id).name;

  function reqChips(s, req) {
    return L.reqList(s, req)
      .map((r) => {
        const label = r.key === 'clothes' ? 'Одежда: ' + C().clothes[r.need].name : skillName(r.key) + ' ' + (r.ok ? r.need : r.have + '/' + r.need);
        return '<span class="req ' + (r.ok ? 'ok' : '') + '">' + esc(label) + '</span>';
      })
      .join('');
  }
  const lockedNote = (s, req) => '<div class="rung-tags"><span class="lock">' + G.pic('lock', 16) + '</span>' + reqChips(s, req) + '</div>';

  // ---------- Верхняя карточка ----------
  function summary(s) {
    const a = L.assets(s);
    const pf = L.passiveForecast(s);
    return (
      '<section class="card sum"><div><div class="eyebrow">Активы</div><div class="big num">' + big(a.total) + '</div></div>' +
      '<div class="sum-r"><div class="eyebrow">Доход в день</div><div class="big num pos">' + big(pf.total) + '</div></div></section>'
    );
  }

  function subtabs() {
    return (
      '<div class="subtabs" role="tablist">' +
      SUBS.map((x) => '<button class="subtab' + (x.id === sub ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (x.id === sub) + '" data-act="msub" data-sub="' + x.id + '">' + x.name + '</button>').join('') +
      '</div>'
    );
  }

  // ---------- Акции ----------
  function spark(h) {
    const W = 120, H = 34;
    let min = Infinity, max = -Infinity;
    h.forEach((v) => { if (v < min) min = v; if (v > max) max = v; });
    const span = Math.max(1, max - min);
    const pts = h.map((v, i) => ((i / Math.max(1, h.length - 1)) * W).toFixed(1) + ',' + (H - 3 - ((v - min) / span) * (H - 6)).toFixed(1)).join(' ');
    const up = h[h.length - 1] >= h[0];
    return '<svg class="spark ' + (up ? 'up' : 'down') + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '"/></svg>';
  }

  function stocksMarkup(s) {
    if (!L.stocksUnlocked(s)) {
      return (
        '<section class="card soon"><div class="soon-ico">' + G.icon('market', 36) + '</div><h2>Биржа закрыта</h2>' +
        '<p>Чтобы открыть счёт у брокера, нужна Финансовая грамотность ' + M().stocks.minFinance + '. Сейчас ' + L.skillLevel(s, 'finance') + '.</p>' +
        '<button class="btn primary" type="button" data-act="tab" data-tab="skills">К обучению</button></section>'
      );
    }
    const fee = (L.stockFee(s) * 100).toFixed(1).replace(/\.0$/, '');
    const cards = M().stocks.list
      .map((d) => {
        const st = s.market.stocks[d.id];
        const prev = st.h.length > 1 ? st.h[st.h.length - 2] : st.p;
        const day = st.p / prev - 1;
        const pos = L.position(s, d.id);
        const value = pos.qty * st.p;
        const pl = pos.qty ? (value - pos.cost) / pos.cost : 0;
        return (
          '<article class="stock"><div class="stock-head"><div><b class="ticker">' + d.ticker + '</b> <span class="muted">' + esc(d.name) + '</span></div>' +
          '<div class="stock-price"><b class="num">' + price(st.p) + '</b><small class="num ' + (day >= 0 ? 'pos' : 'neg') + '">' + pct(day) + '</small></div></div>' +
          spark(st.h) +
          '<p class="muted small">' + esc(d.blurb) + (d.div ? ' Платит дивиденды.' : '') + '</p>' +
          (pos.qty
            ? '<div class="hold"><span>В портфеле: <b class="num">' + pos.qty + '</b> шт на <b class="num">' + big(value) + '</b></span><b class="num ' + (pl >= 0 ? 'pos' : 'neg') + '">' + pct(pl) + '</b></div>'
            : '') +
          '<button class="btn ' + (pos.qty ? 'ghost' : 'primary') + ' small" type="button" data-act="trade" data-id="' + d.id + '">Купить или продать</button></article>'
        );
      })
      .join('');
    return '<p class="hint flat">Комиссия брокера ' + fee + '% за каждую сделку. Цены меняются раз в день, после его завершения.</p>' + cards;
  }

  function openTrade(id) {
    const d = L.stockDef(id);
    let mode = 'buy';
    let qty = 0;
    const entry = kit.openModal({
      title: d.ticker + ' · ' + d.name,
      body:
        '<div class="trade"><p class="lead-sm">' + esc(d.blurb) + ' Покупая акцию, ты становишься совладельцем компании: цена меняется каждый день, а дивиденды (если есть) приходят каждый вечер.</p>' +
        rowsHtml([
          ['Ожидаемый рост', 'около ' + Math.round(d.mu * 365 * 100) + '% в год'],
          ['Дивиденды', d.div ? 'около ' + (d.div * 365 * 100).toFixed(0) + '% в год' : 'не платит'],
          ['Колебания за день', 'обычно ±' + (d.sigma * 100).toFixed(1).replace(/\.0$/, '') + '%, ' + (d.sigma < 0.012 ? 'спокойная' : d.sigma < 0.025 ? 'средняя' : 'очень рискованная') + ' бумага'],
          ['Комиссия брокера', pct1(L.stockFee(store().get())) + ' с каждой сделки'],
        ]) +
        '<p class="hint">Рост средний, а не гарантия: цена может упасть, а общий обвал биржи тянет вниз все бумаги. Купил и тут же продал значит потерял на комиссии.</p>' +
        '<div class="seg"><button class="seg-btn active" type="button" data-mode="buy">Купить</button><button class="seg-btn" type="button" data-mode="sell">Продать</button></div>' +
        '<div class="trade-line"><span>Цена за акцию</span><b class="num" data-r="price"></b></div>' +
        '<div class="trade-qty"><b class="num" data-r="qty"></b><span class="muted">шт</span></div>' +
        '<input class="range" type="range" min="0" max="0" step="1" value="0" aria-label="Сколько акций">' +
        '<div class="quick"><button type="button" class="chip-btn" data-p="0.25">25%</button><button type="button" class="chip-btn" data-p="0.5">50%</button><button type="button" class="chip-btn" data-p="1">Всё</button></div>' +
        '<p class="trade-sum" data-r="sum"></p></div>',
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        { label: 'Подтвердить', kind: 'primary', onClick: () => apply() },
      ],
    });
    const el = entry.el;
    const q = (sel) => el.querySelector(sel);
    const range = q('.range');
    const maxQty = () => (mode === 'buy' ? L.maxBuyQty(store().get(), id) : L.position(store().get(), id).qty);
    function sync() {
      const s = store().get();
      const p = L.stockPrice(s, id);
      const mx = maxQty();
      qty = Math.min(qty, mx);
      range.max = String(mx);
      range.value = String(qty);
      range.disabled = mx === 0;
      q('[data-r=price]').textContent = price(p);
      q('[data-r=qty]').textContent = String(qty);
      const gross = p * qty;
      const fee = Math.round(gross * L.stockFee(s));
      let text;
      if (mx === 0) text = mode === 'buy' ? 'Не хватает денег даже на одну акцию.' : 'У тебя нет этих акций.';
      else if (qty === 0) text = 'Выбери количество.';
      else if (mode === 'buy') text = 'Спишется ' + big(gross + fee) + ' (комиссия ' + big(fee) + ').';
      else {
        const pos = L.position(s, id);
        const costPart = qty === pos.qty ? pos.cost : Math.round((pos.cost * qty) / pos.qty);
        const profit = gross - fee - costPart;
        text = 'Придёт ' + big(gross - fee) + ' (комиссия ' + big(fee) + '). Итог по этой части: <b class="' + (profit >= 0 ? 'pos' : 'neg') + '">' + (profit > 0 ? '+' : '') + big(profit) + '</b>.';
      }
      q('[data-r=sum]').innerHTML = text;
      el.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    }
    el.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; qty = 0; sync(); }));
    el.querySelectorAll('.chip-btn').forEach((b) => b.addEventListener('click', () => { qty = Math.floor(maxQty() * Number(b.dataset.p)); if (qty === 0 && maxQty() > 0) qty = 1; sync(); }));
    range.addEventListener('input', () => { qty = Number(range.value); sync(); });
    function apply() {
      if (qty <= 0) { G.audio.play('error'); kit.shake(q('.trade-qty')); return false; }
      const r = store().dispatch(mode === 'buy' ? 'buyStock' : 'sellStock', id, qty);
      if (!r.ok) { G.audio.play('error'); toast('Не получилось: ' + (r.reason === 'no-cash' ? 'не хватает денег.' : 'проверь количество.'), 'warn'); return false; }
      G.audio.play('buy');
      toast((mode === 'buy' ? 'Куплено ' : 'Продано ') + r.qty + ' шт ' + d.ticker);
      return true;
    }
    sync();
  }

  // ---------- Автомобили ----------
  function carsMarkup(s) {
    const own = L.carOwned(s);
    const ownCard = own
      ? '<section class="card"><div class="eyebrow">Твоя машина</div><h3>' + esc(own.name) + '</h3>' +
        '<div class="tags"><span class="tag">Стоит сейчас ' + big(own.value) + '</span><span class="tag">' + money(own.upkeep) + ' в день на дороге</span>' +
        (own.comfort ? '<span class="tag energy">' + G.pic('bolt', 16) + '+' + own.comfort + ' энергии</span>' : '') + '</div>' +
        '<p class="hint">Цена падает каждый день. За продажу берут комиссию ' + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%, ты получишь ' + big(L.carSellPrice(s)) + '. Чтобы ездить на ней, выбери «Свой автомобиль» выше.</p>' +
        '<button class="btn ghost small" type="button" data-act="sell-car">Продать машину</button></section>'
      : '<section class="card"><p class="muted">Машины нет. Своя машина избавляет от траты энергии на дорогу, а дорогая ещё и добавляет сил по утрам. Расходы на неё идут только когда она выбрана как транспорт.</p></section>';
    const list = M().cars
      .map((d) => {
        const ok = L.reqsOk(s, d.req);
        const owned = s.car && s.car.id === d.id;
        const net = d.price - L.carSellPrice(s);
        let side;
        if (owned) side = '<span class="badge">У тебя</span>';
        else if (!ok) side = lockedNote(s, d.req);
        else side = '<button class="btn ' + (s.cash >= net ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-car" data-id="' + d.id + '">' + (s.car ? 'Подробнее и обмен' : 'Подробнее и покупка') + '</button>';
        return (
          '<article class="opt' + (owned ? ' selected' : '') + (!ok ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.car(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + '</h3><p>' + esc(d.blurb) + '</p>' +
          '<div class="tags"><span class="tag">' + big(d.price) + '</span><span class="tag">' + money(d.upkeep) + ' в день</span>' +
          (d.comfort ? '<span class="tag energy">' + G.pic('bolt', 16) + '+' + d.comfort + '</span>' : '') + '</div></div>' +
          '<div class="opt-side">' + side + '</div></article>'
        );
      })
      .join('');
    return ownCard + list;
  }

  // ---------- Лист сделки: что покупаешь, что получишь, какие риски ----------
  function dealSheet(o) {
    const s = store().get();
    const left = s.cash - o.pay;
    const bills = L.forecast(s).total;
    const days = bills > 0 ? Math.floor(left / bills) : 999;
    const warn = left < 0 ? '' : days < 10 ? '<div class="alert">После покупки наличных хватит на ' + days + ' ' + U.plural(days, ['день', 'дня', 'дней']) + ' обязательных расходов. Лучше держать запас.</div>' : '';
    kit.openModal({
      title: o.title,
      body:
        '<p class="lead-sm">' + o.lead + '</p>' +
        '<h4>Что ты получишь</h4>' + li(o.gains) +
        '<h4>Цена и условия</h4>' + rowsHtml(o.rows) +
        '<h4>Что учесть</h4>' + li(o.risks) +
        '<div class="ledger-total"><span>После покупки наличных</span><b class="num ' + (left < 0 ? 'neg' : '') + '">' + big(left) + '</b></div>' + warn,
      actions: [
        { label: 'Не сейчас', kind: 'ghost' },
        { label: o.ok, kind: 'primary', onClick: o.onOk },
      ],
    });
  }
  const noCash = (r) => { G.audio.play('error'); toast(r.reason === 'no-cash' ? 'Не хватает ' + big(r.price - store().get().cash) + '.' : 'Пока рано: не хватает знаний или одежды.', 'warn'); };

  function dealEstate(id) {
    const s = store().get();
    const d = L.estateDef(id);
    if (!L.reqsOk(s, d.req)) return noCash({ reason: 'reqs' });
    const cost = L.estateValue(s, id);
    const rent = L.estateRent(s, id);
    const sell = L.estateSellPrice(s, id);
    const n = L.estateCount(s, id);
    dealSheet({
      title: d.name,
      pay: cost,
      lead: esc(d.blurb) + ' Ты покупаешь объект и сдаёшь его: арендаторы платят каждый вечер, пока он у тебя.',
      gains: [
        '<b>+' + big(rent) + '</b> каждый вечер, примерно ' + big(rent * 30) + ' в месяц, без единого тапа',
        'Объект входит в твой капитал и растёт в цене вместе с рынком недвижимости',
        'Деньги от аренды можно сразу вкладывать в бизнес и акции',
      ],
      rows: [
        ['Цена сейчас', big(cost)],
        ['Аренда в день', big(rent)],
        ['Окупится за', Math.round(cost / rent) + ' дн.'],
        ['Доходность в год', pct1((rent * 365) / cost)],
        ['Если продать сейчас', big(sell) + ' (комиссия ' + pct1(L.sellFee(s)) + ')'],
        ['Уже есть таких', String(n)],
      ],
      risks: ['Цена объекта колеблется: на спаде при продаже можно потерять деньги', 'Сразу после покупки продажа обойдётся в комиссию, так что это вложение на долгий срок', 'Аренда обычно растёт и падает вдвое медленнее цены'],
      ok: 'Купить за ' + big(cost),
      onOk: () => {
        const r = store().dispatch('buyEstate', id);
        if (!r.ok) { noCash(r); return; }
        G.audio.play('coin'); kit.confetti(20); toast('Куплено: ' + d.name + '. Аренда пойдёт уже сегодня вечером.');
      },
    });
  }

  function dealBiz(id) {
    const s = store().get();
    const b = M().business;
    const d = L.bizDef(id);
    if (!L.reqsOk(s, d.req)) return noCash({ reason: 'reqs' });
    const cost = L.bizBuyPrice(s, id);
    const unit = L.bizProfit(s, id);
    const n = L.bizCount(s, id);
    const bonus = Math.round(b.profitPerLevel * 100 * (L.skillLevel(s, 'business') - 1));
    const next = n + 1 < b.maxCount ? big(Math.round(d.price * Math.pow(b.priceGrowth, n + 1))) : 'больше не откроешь';
    dealSheet({
      title: d.name,
      pay: cost,
      lead: esc(d.blurb) + ' Ты открываешь бизнес: он работает без тебя и приносит прибыль каждый вечер.',
      gains: [
        '<b>≈ ' + big(unit) + '</b> прибыли в день, около ' + big(unit * 30) + ' в месяц' + (bonus ? ' (с учётом твоего Предпринимательства +' + bonus + '%)' : ''),
        'Доходность около ' + pct1(unit / cost) + ' в день: это быстрее, чем у недвижимости и акций',
        'Чем выше Предпринимательство, тем больше прибыль',
      ],
      rows: [
        ['Цена', big(cost)],
        ['Прибыль в день, ожидаемая', big(unit)],
        ['Окупится за', Math.round(cost / unit) + ' дн.'],
        ['Если продать', big(L.bizSellPrice({ ...s, business: { ...s.business, [id]: n + 1 } }, id)) + ' (' + Math.round(b.resale * 100) + '% цены)'],
        ['Следующая такая же', next],
        ['Уже есть таких', n + ' из ' + b.maxCount],
      ],
      risks: [
        'Прибыль не постоянная: обычный день от ' + Math.round(0.3 * 100) + '% до ' + Math.round(2 * 100) + '% от плана',
        'Раз в ~' + Math.round(1 / b.crisisChance) + ' дней случается проверка или ремонт, и день уходит в минус на ' + b.crisisMult + ' дневные прибыли',
        'При продаже теряешь ' + Math.round((1 - b.resale) * 100) + '% вложенного',
      ],
      ok: (n ? 'Открыть ещё за ' : 'Открыть за ') + big(cost),
      onOk: () => {
        const r = store().dispatch('buyBiz', id);
        if (!r.ok) { noCash(r); return; }
        G.audio.play('coin'); kit.confetti(20); toast('Открыт бизнес: ' + d.name);
      },
    });
  }

  function dealCar(id) {
    const s = store().get();
    const d = L.carDef(id);
    if (!L.reqsOk(s, d.req)) return noCash({ reason: 'reqs' });
    const credit = L.carSellPrice(s);
    const net = d.price - credit;
    const t = L.transportOf(s);
    const curCommute = t.id === 'car' ? 0 : t.energy;
    const energyGain = curCommute + d.comfort - (t.id === 'car' && s.car ? L.carDef(s.car.id).comfort : 0);
    const tap = L.tapIncome(s);
    const curCost = t.id === 'car' ? 0 : t.cost;
    const worth = energyGain * tap - (d.upkeep - curCost);
    dealSheet({
      title: d.name,
      pay: net,
      lead: esc(d.blurb) + ' Это не вложение, а удобство: машина экономит силы на дорогу и стоит денег каждый день.',
      gains: [
        'Дорога на работу без потери энергии вместо −' + t.energy + ' сейчас',
        d.comfort ? 'Комфорт: ещё <b>+' + d.comfort + '</b> энергии каждое утро' : 'Комфорта сверх этого нет: это самая простая машина',
        'При твоём доходе за тап это около <b>' + (worth >= 0 ? '+' : '') + big(worth) + '</b> в день с учётом расходов на дорогу',
      ],
      rows: [
        ['Цена', big(d.price)],
        s.car ? ['За старую машину зачтут', big(credit)] : null,
        s.car ? [net >= 0 ? 'Доплата' : 'Вернут', big(Math.abs(net))] : null,
        ['Расходы на дороге в день', money(d.upkeep) + (curCost ? ' (вместо ' + money(curCost) + ')' : '')],
        ['Дешевеет в день', big(Math.round(d.price * d.dep))],
        ['Если продать сейчас', big(Math.round(d.price * (1 - L.sellFee(s)))) + ' (комиссия ' + pct1(L.sellFee(s)) + ')'],
      ].filter(Boolean),
      risks: ['Машина дешевеет каждый день, она не приносит дохода сама', 'Расходы на дорогу идут только когда машина выбрана как транспорт', worth < 0 ? 'При твоём нынешнем доходе за тап она пока не окупается: сначала повышайся по службе' : 'Выгода растёт вместе с твоим доходом за тап'],
      ok: s.car ? 'Обменять' : 'Купить за ' + big(d.price),
      onOk: () => {
        const r = store().dispatch('buyCar', id);
        if (!r.ok) { noCash(r); return; }
        store().dispatch('setTransport', 'car');
        G.audio.play('levelup'); kit.confetti(32); toast('Теперь ты ездишь на машине: ' + d.name);
      },
    });
  }

  // ---------- Недвижимость ----------
  function estateMarkup(s) {
    const idx = s.market.re.idx;
    const head =
      '<section class="card"><div class="eyebrow">Цены на недвижимость</div><div class="big num ' + (idx >= 1 ? 'pos' : 'neg') + '">' + pct(idx - 1) + '</div>' +
      '<p class="hint">К началу игры. Цена и аренда колеблются, но в долгую недвижимость растёт. Продажа стоит ' + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '% комиссии.</p></section>';
    const list = M().estate.list
      .map((d) => {
        const ok = L.reqsOk(s, d.req);
        const n = L.estateCount(s, d.id);
        const cost = L.estateValue(s, d.id);
        const rent = L.estateRent(s, d.id);
        const buy = ok ? '<button class="btn ' + (s.cash >= cost ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-estate" data-id="' + d.id + '">Подробнее и покупка · ' + big(cost) + '</button>' : lockedNote(s, d.req);
        const sell = n ? '<button class="btn ghost small" type="button" data-act="sell-estate" data-id="' + d.id + '">Продать за ' + big(L.estateSellPrice(s, d.id)) + '</button>' : '';
        return (
          '<article class="opt' + (n ? ' selected' : '') + (!ok && !n ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.estate(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + (n ? ' <span class="badge">× ' + n + '</span>' : '') + '</h3><p>' + esc(d.blurb) + '</p>' +
          '<div class="tags"><span class="tag">Аренда ' + big(rent) + ' в день</span><span class="tag">Окупится за ' + Math.round(cost / rent) + ' дн.</span></div></div>' +
          '<div class="opt-side two">' + buy + sell + '</div></article>'
        );
      })
      .join('');
    return head + list;
  }

  // ---------- Бизнес ----------
  function businessMarkup(s) {
    const b = M().business;
    const list = b.list
      .map((d) => {
        const ok = L.reqsOk(s, d.req);
        const n = L.bizCount(s, d.id);
        const maxed = n >= b.maxCount;
        const cost = L.bizBuyPrice(s, d.id);
        const unit = L.bizProfit(s, d.id);
        let buy;
        if (maxed) buy = '<span class="badge">Больше не открыть</span>';
        else if (!ok) buy = lockedNote(s, d.req);
        else buy = '<button class="btn ' + (s.cash >= cost ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-biz" data-id="' + d.id + '">' + (n ? 'Подробнее: ещё один · ' : 'Подробнее и открытие · ') + big(cost) + '</button>';
        const sell = n ? '<button class="btn ghost small" type="button" data-act="sell-biz" data-id="' + d.id + '">Продать за ' + big(L.bizSellPrice(s, d.id)) + '</button>' : '';
        return (
          '<article class="opt' + (n ? ' selected' : '') + (!ok && !n ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.biz(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + (n ? ' <span class="badge">' + n + ' из ' + b.maxCount + '</span>' : '') + '</h3><p>' + esc(d.blurb) + '</p>' +
          '<div class="tags"><span class="tag pos">Прибыль ' + big(unit) + ' в день</span><span class="tag">≈ ' + (unit / cost * 100).toFixed(2).replace(/0$/, '') + '% в день</span></div></div>' +
          '<div class="opt-side two">' + buy + sell + '</div></article>'
        );
      })
      .join('');
    return (
      '<section class="card"><p class="muted">Бизнес приносит прибыль каждый вечер, даже когда ты спишь. Каждая следующая единица дороже на ' + Math.round((b.priceGrowth - 1) * 100) +
      '%, при продаже вернётся ' + Math.round(b.resale * 100) + '% её цены. Прибыль колеблется, иногда день выходит в минус.</p></section>' + list
    );
  }

  // ---------- Лотерея ----------
  function lotteryMarkup(s) {
    const cfg = M().lottery;
    const ev = cfg.prizes.reduce((a, p) => a + p.p * p.x, 0);
    const buy = (n) => '<button class="btn ' + (s.cash >= cfg.ticket * n ? 'primary' : 'ghost') + ' small" type="button" data-act="lottery" data-n="' + n + '">' + n + ' ' + U.plural(n, ['билет', 'билета', 'билетов']) + ' · ' + big(cfg.ticket * n) + '</button>';
    const prizes = cfg.prizes
      .slice()
      .reverse()
      .map((p) => '<li><span>' + esc(p.name) + '</span><b class="num">×' + p.x + ' · шанс ' + (p.p * 100).toFixed(1).replace(/\.0$/, '') + '%</b></li>')
      .join('');
    const res = lastLottery
      ? '<div class="event-card ' + (lastLottery.won > lastLottery.cost ? 'good' : lastLottery.won ? '' : 'bad') + '"><div class="eyebrow">Последний розыгрыш</div><h3>' +
        (lastLottery.won > 0 ? 'Выигрыш ' + big(lastLottery.won) : 'Пусто') + ' за ' + lastLottery.tickets + ' ' + U.plural(lastLottery.tickets, ['билет', 'билета', 'билетов']) + '</h3><p>' +
        (lastLottery.best ? esc(lastLottery.best.name) + '.' : 'Не повезло.') + ' Потрачено ' + big(lastLottery.cost) + '.</p></div>'
      : '';
    return (
      '<section class="card"><div class="eyebrow">Лотерея «Счастливый день»</div><h3>Билет ' + money(cfg.ticket) + '</h3>' +
      '<p class="muted">В среднем возвращается около ' + Math.round(ev * 100) + '% потраченного. Это развлечение, а не способ разбогатеть.</p>' +
      '<div class="study-row three">' + buy(1) + buy(10) + buy(50) + '</div>' + res +
      '<ul class="ledger">' + prizes + '</ul></section>'
    );
  }

  // ---------- Сборка ----------
  G.ui.carsMarkup = carsMarkup;
  G.ui.marketMarkup = function (s) {
    let body;
    if (sub === 'stocks') body = stocksMarkup(s);
    else if (sub === 'estate') body = estateMarkup(s);
    else if (sub === 'business') body = businessMarkup(s);
    else body = lotteryMarkup(s);
    return summary(s) + subtabs() + body;
  };

  const sellConfirm = (title, text, action) => kit.confirmModal({ title, body: text, ok: 'Продать', cancel: 'Оставить', danger: true }, action);

  Object.assign(G.ui.handlers, {
    msub: (el) => { sub = el.dataset.sub; G.ui.refresh(); },
    trade: (el) => openTrade(el.dataset.id),
    'buy-car': (el) => dealCar(el.dataset.id),
    'sell-car': () => {
      const s = store().get();
      const own = L.carOwned(s);
      sellConfirm('Продать машину?', '<p>' + esc(own.name) + ' уйдёт за ' + big(L.carSellPrice(s)) + ' (при цене ' + big(own.value) + ', комиссия ' + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%).</p>', () => {
        const r = store().dispatch('sellCar');
        if (r.ok) { G.audio.play('buy'); toast('Машина продана: ' + big(r.proceeds)); }
      });
    },
    'buy-estate': (el) => dealEstate(el.dataset.id),
    'sell-estate': (el) => {
      const s = store().get();
      const d = L.estateDef(el.dataset.id);
      sellConfirm('Продать объект?', '<p>' + esc(d.name) + ' уйдёт за ' + big(L.estateSellPrice(s, d.id)) + ' вместо ' + big(L.estateValue(s, d.id)) + ': комиссия ' + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%.</p>', () => {
        const r = store().dispatch('sellEstate', d.id);
        if (r.ok) { G.audio.play('buy'); toast('Продано: ' + big(r.proceeds)); }
      });
    },
    'buy-biz': (el) => dealBiz(el.dataset.id),
    'sell-biz': (el) => {
      const s = store().get();
      const d = L.bizDef(el.dataset.id);
      sellConfirm('Продать бизнес?', '<p>' + esc(d.name) + ' уйдёт за ' + big(L.bizSellPrice(s, d.id)) + ': покупателю ты уступаешь ' + Math.round((1 - M().business.resale) * 100) + '% цены.</p>', () => {
        const r = store().dispatch('sellBiz', d.id);
        if (r.ok) { G.audio.play('buy'); toast('Продано: ' + big(r.proceeds)); }
      });
    },
    lottery: (el) => {
      const r = store().dispatch('lottery', Number(el.dataset.n));
      if (!r.ok) { G.audio.play('error'); kit.shake(el); toast('Не хватает денег на билеты.', 'warn'); return; }
      lastLottery = { tickets: r.tickets, cost: r.cost, won: r.won, best: r.best };
      if (r.won > r.cost) { G.audio.play('day'); kit.confetti(r.best && r.best.x >= 10 ? 60 : 20); } else G.audio.play(r.won ? 'tap' : 'error');
      G.ui.refresh();
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
