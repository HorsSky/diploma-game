/* Раздел «Инвестиции» (акции, недвижимость, бизнес) и автосалон во вкладке «Транспорт».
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
    { id: 'stocks', name: G.t('Акции') },
    { id: 'estate', name: G.t('Недвижимость') },
    { id: 'business', name: G.t('Бизнес') },
  ];
  let sub = 'stocks';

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
        const label = r.key === 'clothes' ? G.t('Одежда: ') + C().clothes[r.need].name : skillName(r.key) + ' ' + (r.ok ? r.need : r.have + '/' + r.need);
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
      G.t('<section class="card sum"><div><div class="eyebrow">Активы</div><div class="big num">') + big(a.total) + G.t('</div></div><div class="sum-r"><div class="eyebrow">Доход в день</div><div class="big num pos">') + big(pf.total) + '</div></div></section>'
    );
  }

  const subsFor = (s) => (L.charityOpen(s) ? SUBS.concat([{ id: 'charity', name: G.t('Благотворительность') }]) : SUBS);
  function subtabs(s) {
    return (
      '<div class="subtabs" role="tablist">' +
      subsFor(s).map((x) => '<button class="subtab' + (x.id === sub ? ' active' : '') + '" type="button" role="tab" aria-selected="' + (x.id === sub) + '" data-act="msub" data-sub="' + x.id + '">' + x.name + '</button>').join('') +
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
        '<section class="card soon"><div class="soon-ico">' + G.icon('market', 36) + G.t('</div><h2>Биржа закрыта</h2><p>Чтобы открыть счёт у брокера, нужна Финансовая грамотность ') + M().stocks.minFinance + G.t('. Сейчас ') + L.skillLevel(s, 'finance') + G.t('.</p><button class="btn primary" type="button" data-act="tab" data-tab="skills">К обучению</button></section>')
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
          '<p class="muted small">' + esc(d.blurb) + (d.div ? G.t(' Платит дивиденды.') : '') + '</p>' +
          (pos.qty
            ? G.t('<div class="hold"><span>В портфеле: <b class="num">') + pos.qty + G.t('</b> шт на <b class="num">') + big(value) + '</b></span><b class="num ' + (pl >= 0 ? 'pos' : 'neg') + '">' + pct(pl) + '</b></div>'
            : '') +
          '<button class="btn ' + (pos.qty ? 'ghost' : 'primary') + ' small" type="button" data-act="trade" data-id="' + d.id + G.t('">Купить или продать</button></article>')
        );
      })
      .join('');
    return G.t('<p class="hint flat">Комиссия брокера ') + fee + G.t('% за каждую сделку. Цены меняются раз в день, после его завершения.</p>') + cards;
  }

  function openTrade(id) {
    const d = L.stockDef(id);
    let mode = 'buy';
    let qty = 0;
    const entry = kit.openModal({
      title: d.ticker + ' · ' + d.name,
      body:
        '<div class="trade"><p class="lead-sm">' + esc(d.blurb) + G.t(' Покупая акцию, ты становишься совладельцем компании: цена меняется каждый день, а дивиденды (если есть) приходят каждый вечер.</p>') +
        rowsHtml([
          [G.t('Ожидаемый рост'), G.t('около ') + Math.round(d.mu * 365 * 100) + G.t('% в год')],
          [G.t('Дивиденды'), d.div ? G.t('около ') + (d.div * 365 * 100).toFixed(0) + G.t('% в год') : G.t('не платит')],
          [G.t('Колебания за день'), G.t('обычно ±') + (d.sigma * 100).toFixed(1).replace(/\.0$/, '') + '%, ' + (d.sigma < 0.012 ? G.t('спокойная') : d.sigma < 0.025 ? G.t('средняя') : G.t('очень рискованная')) + G.t(' бумага')],
          [G.t('Комиссия брокера'), pct1(L.stockFee(store().get())) + G.t(' с каждой сделки')],
        ]) +
        G.t('<p class="hint">Рост средний, а не гарантия: цена может упасть, а общий обвал биржи тянет вниз все бумаги. Купил и тут же продал значит потерял на комиссии.</p><div class="seg"><button class="seg-btn active" type="button" data-mode="buy">Купить</button><button class="seg-btn" type="button" data-mode="sell">Продать</button></div><div class="trade-line"><span>Цена за акцию</span><b class="num" data-r="price"></b></div><div class="trade-qty"><b class="num" data-r="qty"></b><span class="muted">шт</span></div><input class="range" type="range" min="0" max="0" step="1" value="0" aria-label="Сколько акций"><div class="quick"><button type="button" class="chip-btn" data-p="0.25">25%</button><button type="button" class="chip-btn" data-p="0.5">50%</button><button type="button" class="chip-btn" data-p="1">Всё</button></div><p class="trade-sum" data-r="sum"></p></div>'),
      actions: [
        { label: G.t('Отмена'), kind: 'ghost' },
        { label: G.t('Подтвердить'), kind: 'primary', onClick: () => apply() },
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
      if (mx === 0) text = mode === 'buy' ? G.t('Не хватает денег даже на одну акцию.') : G.t('У тебя нет этих акций.');
      else if (qty === 0) text = G.t('Выбери количество.');
      else if (mode === 'buy') text = G.t('Спишется ') + big(gross + fee) + G.t(' (комиссия ') + big(fee) + ').';
      else {
        const pos = L.position(s, id);
        const costPart = qty === pos.qty ? pos.cost : Math.round((pos.cost * qty) / pos.qty);
        const profit = gross - fee - costPart;
        text = G.t('Придёт ') + big(gross - fee) + G.t(' (комиссия ') + big(fee) + G.t('). Итог по этой части: <b class="') + (profit >= 0 ? 'pos' : 'neg') + '">' + (profit > 0 ? '+' : '') + big(profit) + '</b>.';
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
      if (!r.ok) { G.audio.play('error'); toast(G.t('Не получилось: ') + (r.reason === 'no-cash' ? G.t('не хватает денег.') : G.t('проверь количество.')), 'warn'); return false; }
      G.audio.play('buy');
      toast((mode === 'buy' ? G.t('Куплено ') : G.t('Продано ')) + r.qty + G.t(' шт ') + d.ticker);
      return true;
    }
    sync();
  }

  // ---------- Автомобили ----------
  function carsMarkup(s) {
    const own = L.carOwned(s);
    const ownCard = own
      ? G.t('<section class="card"><div class="eyebrow">Твоя машина</div><h3>') + esc(own.name) + G.t('</h3><div class="tags"><span class="tag">Стоит сейчас ') + big(own.value) + '</span><span class="tag">' + money(own.upkeep) + G.t(' в день на дороге</span>') +
        (own.comfort ? '<span class="tag energy">' + G.pic('bolt', 16) + '+' + own.comfort + G.t(' энергии</span>') : '') + G.t('</div><p class="hint">Цена падает каждый день. За продажу берут комиссию ') + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + G.t('%, ты получишь ') + big(L.carSellPrice(s)) + G.t('. Чтобы ездить на ней, выбери «Свой автомобиль» выше.</p><button class="btn ghost small" type="button" data-act="sell-car">Продать машину</button></section>')
      : G.t('<section class="card"><p class="muted">Машины нет. Своя машина избавляет от траты энергии на дорогу, а дорогая ещё и добавляет сил по утрам. Расходы на неё идут только когда она выбрана как транспорт.</p></section>');
    const list = M().cars
      .map((d) => {
        const ok = L.reqsOk(s, d.req);
        const owned = s.car && s.car.id === d.id;
        const net = d.price - L.carSellPrice(s);
        let side;
        if (owned) side = G.t('<span class="badge">У тебя</span>');
        else if (!ok) side = lockedNote(s, d.req);
        else side = '<button class="btn ' + (s.cash >= net ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-car" data-id="' + d.id + '">' + (s.car ? G.t('Подробнее и обмен') : G.t('Подробнее и покупка')) + '</button>';
        return (
          '<article class="opt' + (owned ? ' selected' : '') + (!ok ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.car(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + '</h3><p>' + esc(d.blurb) + '</p>' +
          '<div class="tags"><span class="tag">' + big(d.price) + '</span><span class="tag">' + money(d.upkeep) + G.t(' в день</span>') +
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
    const warn = left < 0 ? '' : days < 10 ? G.t('<div class="alert">После покупки наличных хватит на ') + days + ' ' + U.plural(days, ['день', 'дня', 'дней']) + G.t(' обязательных расходов. Лучше держать запас.</div>') : '';
    kit.openModal({
      title: o.title,
      body:
        '<p class="lead-sm">' + o.lead + G.t('</p><h4>Что ты получишь</h4>') + li(o.gains) +
        G.t('<h4>Цена и условия</h4>') + rowsHtml(o.rows) +
        G.t('<h4>Что учесть</h4>') + li(o.risks) +
        G.t('<div class="ledger-total"><span>После покупки наличных</span><b class="num ') + (left < 0 ? 'neg' : '') + '">' + big(left) + '</b></div>' + warn,
      actions: [
        { label: G.t('Не сейчас'), kind: 'ghost' },
        { label: o.ok, kind: 'primary', onClick: o.onOk },
      ],
    });
  }
  const noCash = (r) => { G.audio.play('error'); toast(r.reason === 'no-cash' ? G.t('Не хватает ') + big(r.price - store().get().cash) + '.' : G.t('Пока рано: не хватает знаний или одежды.'), 'warn'); };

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
      lead: esc(d.blurb) + G.t(' Ты покупаешь объект и сдаёшь его: арендаторы платят каждый вечер, пока он у тебя.'),
      gains: [
        '<b>+' + big(rent) + G.t('</b> каждый вечер, примерно ') + big(rent * 30) + G.t(' в месяц, без единого тапа'),
        G.t('Объект входит в твой капитал и растёт в цене вместе с рынком недвижимости'),
        G.t('Деньги от аренды можно сразу вкладывать в бизнес и акции'),
      ],
      rows: [
        [G.t('Цена сейчас'), big(cost)],
        [G.t('Аренда в день'), big(rent)],
        [G.t('Окупится за'), Math.round(cost / rent) + G.t(' дн.')],
        [G.t('Доходность в год'), pct1((rent * 365) / cost)],
        [G.t('Если продать сейчас'), big(sell) + G.t(' (комиссия ') + pct1(L.sellFee(s)) + ')'],
        [G.t('Уже есть таких'), String(n)],
      ],
      risks: [G.t('Цена объекта колеблется: на спаде при продаже можно потерять деньги'), G.t('Сразу после покупки продажа обойдётся в комиссию, так что это вложение на долгий срок'), G.t('Аренда обычно растёт и падает вдвое медленнее цены')],
      ok: G.t('Купить за ') + big(cost),
      onOk: () => {
        const r = store().dispatch('buyEstate', id);
        if (!r.ok) { noCash(r); return; }
        G.audio.play('coin'); kit.confetti(20); toast(G.t('Куплено: ') + d.name + G.t('. Аренда пойдёт уже сегодня вечером.'));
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
    const next = n + 1 < b.maxCount ? big(Math.round(d.price * Math.pow(b.priceGrowth, n + 1))) : G.t('больше не откроешь');
    dealSheet({
      title: d.name,
      pay: cost,
      lead: esc(d.blurb) + G.t(' Ты открываешь бизнес: он работает без тебя и приносит прибыль каждый вечер.'),
      gains: [
        '<b>≈ ' + big(unit) + G.t('</b> прибыли в день, около ') + big(unit * 30) + G.t(' в месяц') + (bonus ? G.t(' (с учётом твоего Предпринимательства +') + bonus + '%)' : ''),
        G.t('Доходность около ') + pct1(unit / cost) + G.t(' в день: это быстрее, чем у недвижимости и акций'),
        G.t('Чем выше Предпринимательство, тем больше прибыль'),
      ],
      rows: [
        [G.t('Цена'), big(cost)],
        [G.t('Прибыль в день, ожидаемая'), big(unit)],
        [G.t('Окупится за'), Math.round(cost / unit) + G.t(' дн.')],
        [G.t('Если продать'), big(L.bizSellPrice({ ...s, business: { ...s.business, [id]: n + 1 } }, id)) + ' (' + Math.round(b.resale * 100) + G.t('% цены)')],
        [G.t('Следующая такая же'), next],
        [G.t('Уже есть таких'), n + G.t(' из ') + b.maxCount],
      ],
      risks: [
        G.t('Прибыль не постоянная: обычный день от ') + Math.round(0.3 * 100) + G.t('% до ') + Math.round(2 * 100) + G.t('% от плана'),
        G.t('Раз в ~') + Math.round(1 / b.crisisChance) + G.t(' дней случается проверка или ремонт, и день уходит в минус на ') + b.crisisMult + G.t(' дневные прибыли'),
        G.t('При продаже теряешь ') + Math.round((1 - b.resale) * 100) + G.t('% вложенного'),
      ],
      ok: (n ? G.t('Открыть ещё за ') : G.t('Открыть за ')) + big(cost),
      onOk: () => {
        const r = store().dispatch('buyBiz', id);
        if (!r.ok) { noCash(r); return; }
        G.audio.play('coin'); kit.confetti(20); toast(G.t('Открыт бизнес: ') + d.name);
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
      lead: esc(d.blurb) + G.t(' Это не вложение, а удобство: машина экономит силы на дорогу и стоит денег каждый день.'),
      gains: [
        G.t('Дорога на работу без потери энергии вместо −') + t.energy + G.t(' сейчас'),
        d.comfort ? G.t('Комфорт: ещё <b>+') + d.comfort + G.t('</b> энергии каждое утро') : G.t('Комфорта сверх этого нет: это самая простая машина'),
        G.t('При твоём доходе за тап это около <b>') + (worth >= 0 ? '+' : '') + big(worth) + G.t('</b> в день с учётом расходов на дорогу'),
      ],
      rows: [
        [G.t('Цена'), big(d.price)],
        s.car ? [G.t('За старую машину зачтут'), big(credit)] : null,
        s.car ? [net >= 0 ? G.t('Доплата') : G.t('Вернут'), big(Math.abs(net))] : null,
        [G.t('Расходы на дороге в день'), money(d.upkeep) + (curCost ? G.t(' (вместо ') + money(curCost) + ')' : '')],
        [G.t('Дешевеет в день'), big(Math.round(d.price * d.dep))],
        [G.t('Если продать сейчас'), big(Math.round(d.price * (1 - L.sellFee(s)))) + G.t(' (комиссия ') + pct1(L.sellFee(s)) + ')'],
      ].filter(Boolean),
      risks: [G.t('Машина дешевеет каждый день, она не приносит дохода сама'), G.t('Расходы на дорогу идут только когда машина выбрана как транспорт'), worth < 0 ? G.t('При твоём нынешнем доходе за тап она пока не окупается: сначала повышайся по службе') : G.t('Выгода растёт вместе с твоим доходом за тап')],
      ok: s.car ? G.t('Обменять') : G.t('Купить за ') + big(d.price),
      onOk: () => {
        const r = store().dispatch('buyCar', id);
        if (!r.ok) { noCash(r); return; }
        store().dispatch('setTransport', 'car');
        G.audio.play('levelup'); kit.confetti(32); toast(G.t('Теперь ты ездишь на машине: ') + d.name);
      },
    });
  }

  // ---------- Массовая покупка: кнопки ×5, ×10, ×50 и «Все (N)» ----------
  // Кнопки открываются уровнем навыка. В бизнесе число единиц ограничено maxCount, поэтому одинаковые кнопки не повторяются.
  // число с тонкими пробелами между разрядами: 25000 → 25 000
  const grp = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  function bulkRow(s, kind, d) {
    const steps = L.bulkSteps(s, kind).filter((x) => x.open);
    if (!steps.length) return '';
    const biz = kind === 'biz';
    const mx = biz ? L.bizMax(s, d.id) : { n: L.estateMax(s, d.id) };
    const cap = biz ? mx.room : Infinity; // сколько вообще ещё можно открыть
    const out = [];
    const shown = []; // количества, уже предложенные доступными кнопками ×N
    let last = 0;
    for (const x of steps) {
      if (x.n === 'all') {
        if (mx.n >= 1 && !shown.includes(mx.n)) out.push('<button class="chip-btn primary" type="button" data-act="bulk-' + kind + '" data-id="' + d.id + '" data-n="all">' + G.t('Все') + ' · ' + grp(mx.n) + '</button>');
        continue;
      }
      const q = Math.min(x.n, cap);
      if (q < 1 || q <= last) continue;
      last = q;
      if (mx.n >= q) shown.push(q);
      const afford = biz ? mx.n >= q : mx.n >= q;
      out.push('<button class="chip-btn' + (afford ? '' : ' dim') + '" type="button" data-act="bulk-' + kind + '" data-id="' + d.id + '" data-n="' + q + '">×' + q + '</button>');
    }
    return out.length ? '<div class="quick bulk">' + out.join('') + '</div>' : '';
  }
  // Подсказка о том, какой уровень навыка открывает следующие кнопки
  function bulkHint(s, kind) {
    const st = L.bulkSteps(s, kind);
    if (!st.some((x) => !x.open)) return '';
    const sk = skillName(L.bulkSkill(kind));
    const list = st.map((x) => G.tf('{b}: уровень {n}', { b: x.n === 'all' ? G.t('Все') : '×' + x.n, n: x.lvl })).join(', ');
    return '<section class="card"><p class="hint">' + esc(G.tf('Массовая покупка открывается навыком «{s}»: {l}.', { s: sk, l: list })) + '</p></section>';
  }
  const bulkBuy = (kind, el) => {
    const s = store().get();
    const id = el.dataset.id;
    const biz = kind === 'biz';
    const d = biz ? L.bizDef(id) : L.estateDef(id);
    const cap = biz ? Math.max(0, M().business.maxCount - L.bizCount(s, id)) : Infinity;
    const steps = L.bulkSteps(s, kind).filter((x) => x.open);
    const want = el.dataset.n;
    const open = want === 'all' ? steps.some((x) => x.n === 'all') : steps.some((x) => x.n !== 'all' && Math.min(x.n, cap) >= Number(want));
    if (!open || !L.reqsOk(s, d.req)) { noCash({ reason: 'reqs' }); return; }
    const qty = want === 'all' ? (biz ? L.bizMax(s, id).n : L.estateMax(s, id)) : Number(want);
    if (!(qty >= 1)) { noCash({ reason: 'no-cash', price: biz ? L.bizBuyPrice(s, id) : L.estateValue(s, id) }); return; }
    const r = store().dispatch(biz ? 'buyBizMany' : 'buyEstateMany', id, qty);
    if (!r.ok) { noCash(r); return; }
    G.audio.play('coin'); kit.confetti(24);
    toast((biz ? G.t('Открыто: ') : G.t('Куплено: ')) + d.name + ' × ' + r.count + ' · ' + big(r.price));
  };

  // ---------- Недвижимость ----------
  function estateMarkup(s) {
    const idx = s.market.re.idx;
    const head =
      G.t('<section class="card"><div class="eyebrow">Цены на недвижимость</div><div class="big num ') + (idx >= 1 ? 'pos' : 'neg') + '">' + pct(idx - 1) + G.t('</div><p class="hint">К началу игры. Цена и аренда колеблются, но в долгую недвижимость растёт. Продажа стоит ') + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + G.t('% комиссии.</p></section>') + bulkHint(s, 'estate');
    const list = M().estate.list
      .map((d) => {
        const ok = L.reqsOk(s, d.req);
        const n = L.estateCount(s, d.id);
        const cost = L.estateValue(s, d.id);
        const rent = L.estateRent(s, d.id);
        const buy = ok ? '<button class="btn ' + (s.cash >= cost ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-estate" data-id="' + d.id + G.t('">Подробнее и покупка · ') + big(cost) + '</button>' : lockedNote(s, d.req);
        const sell = n ? '<button class="btn ghost small" type="button" data-act="sell-estate" data-id="' + d.id + G.t('">Продать за ') + big(L.estateSellPrice(s, d.id)) + '</button>' : '';
        return (
          '<article class="opt' + (n ? ' selected' : '') + (!ok && !n ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.estate(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + (n ? ' <span class="badge">× ' + n + '</span>' : '') + '</h3><p>' + esc(d.blurb) + G.t('</p><div class="tags"><span class="tag">Аренда ') + big(rent) + G.t(' в день</span><span class="tag">Окупится за ') + Math.round(cost / rent) + G.t(' дн.</span></div></div><div class="opt-side two">') + buy + sell + (ok ? bulkRow(s, 'estate', d) : '') + '</div></article>'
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
        if (maxed) buy = G.t('<span class="badge">Больше не открыть</span>');
        else if (!ok) buy = lockedNote(s, d.req);
        else buy = '<button class="btn ' + (s.cash >= cost ? 'primary' : 'ghost') + ' small" type="button" data-act="buy-biz" data-id="' + d.id + '">' + (n ? G.t('Подробнее: ещё один · ') : G.t('Подробнее и открытие · ')) + big(cost) + '</button>';
        const sell = n ? '<button class="btn ghost small" type="button" data-act="sell-biz" data-id="' + d.id + G.t('">Продать за ') + big(L.bizSellPrice(s, d.id)) + '</button>' : '';
        return (
          '<article class="opt' + (n ? ' selected' : '') + (!ok && !n ? ' is-locked' : '') + '"><div class="opt-art">' + G.art.biz(d.id) + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + (n ? ' <span class="badge">' + n + G.t(' из ') + b.maxCount + '</span>' : '') + '</h3><p>' + esc(d.blurb) + G.t('</p><div class="tags"><span class="tag pos">Прибыль ') + big(unit) + G.t(' в день</span><span class="tag">≈ ') + (unit / cost * 100).toFixed(2).replace(/0$/, '') + G.t('% в день</span></div></div><div class="opt-side two">') + buy + sell + (ok && !maxed ? bulkRow(s, 'biz', d) : '') + '</div></article>'
        );
      })
      .join('');
    return (
      G.t('<section class="card"><p class="muted">Бизнес приносит прибыль каждый вечер, даже когда ты спишь. Каждая следующая единица дороже на ') + Math.round((b.priceGrowth - 1) * 100) +
      G.t('%, при продаже вернётся ') + Math.round(b.resale * 100) + G.t('% её цены. Прибыль колеблется, иногда день выходит в минус.</p></section>') + bulkHint(s, 'biz') + list
    );
  }

  // ---------- Благотворительность ----------
  const heartArt = '<svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true"><defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b7a"/><stop offset="1" stop-color="#c81e4a"/></linearGradient></defs><rect width="56" height="56" rx="14" fill="#fde8ec"/><path d="M28 43 C14 33 11 24 16 19 C20 15 26 17 28 21 C30 17 36 15 40 19 C45 24 42 33 28 43Z" fill="url(#hg)"/></svg>';
  function charityMarkup(s) {
    const ch = M().charity;
    const lv = L.charityLevel(s);
    const total = ch.list.length;
    const head =
      '<section class="card"><div class="eyebrow">' + G.t('Влияние') + '</div><div class="big num pos">' + G.tf('Уровень {n} из {m}', { n: lv, m: total }) + '</div><p class="hint">' +
      esc(G.tf('Каждый проект даёт +{a}% к аренде и прибыли бизнеса и +{b}% к доходу за тап. Сейчас: +{c}% и +{d}%. Деньги не возвращаются и не считаются в капитале.', { a: Math.round(ch.perkPassive * 100), b: Math.round(ch.perkTap * 100), c: Math.round(ch.perkPassive * 100 * lv), d: Math.round(ch.perkTap * 100 * lv) })) +
      '</p></section>';
    const list = ch.list
      .map((d) => {
        const done = L.charityDone(s, d.id);
        const side = done
          ? '<span class="badge">' + G.t('Построено') + '</span>'
          : '<button class="btn ' + (s.cash >= d.cost ? 'primary' : 'ghost') + ' small" type="button" data-act="donate" data-id="' + d.id + '">' + G.t('Пожертвовать') + ' · ' + big(d.cost) + '</button>';
        return (
          '<article class="opt' + (done ? ' selected' : '') + '"><div class="opt-art">' + heartArt + '</div>' +
          '<div class="opt-main"><h3>' + esc(d.name) + '</h3><p>' + esc(d.blurb) + '</p></div><div class="opt-side">' + side + '</div></article>'
        );
      })
      .join('');
    return head + list;
  }
  function dealCharity(id) {
    const s = store().get();
    const ch = M().charity;
    const d = L.charityDef(id);
    if (L.charityDone(s, id)) return;
    const lv = L.charityLevel(s);
    dealSheet({
      title: d.name,
      pay: d.cost,
      lead: esc(d.blurb),
      gains: [
        G.tf('Влияние растёт до уровня {n}', { n: lv + 1 }),
        G.tf('+{a}% к аренде и прибыли бизнеса насовсем', { a: Math.round(ch.perkPassive * 100) }),
        G.tf('+{b}% к доходу за тап насовсем', { b: Math.round(ch.perkTap * 100) }),
      ],
      rows: [
        [G.t('Сумма'), big(d.cost)],
        [G.t('Влияние после'), G.tf('{n} из {m}', { n: lv + 1, m: ch.list.length })],
        [G.t('Аренда и бизнес после'), '+' + Math.round(ch.perkPassive * 100 * (lv + 1)) + '%'],
        [G.t('Доход за тап после'), '+' + Math.round(ch.perkTap * 100 * (lv + 1)) + '%'],
      ],
      risks: [G.t('Деньги не вернуть: капитал уменьшится на всю сумму'), G.t('Каждый проект финансируется один раз')],
      ok: G.t('Пожертвовать ') + big(d.cost),
      onOk: () => {
        const r = store().dispatch('donate', id);
        if (!r.ok) { noCash(r); return; }
        G.audio.play('levelup'); kit.confetti(40); toast(G.t('Готово: ') + d.name);
      },
    });
  }

  // ---------- Сборка ----------
  G.ui.carsMarkup = carsMarkup;
  G.ui.marketMarkup = function (s) {
    let body;
    if (sub === 'stocks') body = stocksMarkup(s);
    else if (sub === 'estate') body = estateMarkup(s);
    else if (sub === 'business') body = businessMarkup(s);
    else if (sub === 'charity' && L.charityOpen(s)) body = charityMarkup(s);
    else body = stocksMarkup(s);
    return summary(s) + subtabs(s) + body;
  };

  const sellConfirm = (title, text, action) => kit.confirmModal({ title, body: text, ok: G.t('Продать'), cancel: G.t('Оставить'), danger: true }, action);

  Object.assign(G.ui.handlers, {
    msub: (el) => { sub = el.dataset.sub; G.ui.refresh(); },
    trade: (el) => openTrade(el.dataset.id),
    'buy-car': (el) => dealCar(el.dataset.id),
    'sell-car': () => {
      const s = store().get();
      const own = L.carOwned(s);
      sellConfirm(G.t('Продать машину?'), '<p>' + esc(own.name) + G.t(' уйдёт за ') + big(L.carSellPrice(s)) + G.t(' (при цене ') + big(own.value) + G.t(', комиссия ') + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%).</p>', () => {
        const r = store().dispatch('sellCar');
        if (r.ok) { G.audio.play('buy'); toast(G.t('Машина продана: ') + big(r.proceeds)); }
      });
    },
    'buy-estate': (el) => dealEstate(el.dataset.id),
    'sell-estate': (el) => {
      const s = store().get();
      const d = L.estateDef(el.dataset.id);
      sellConfirm(G.t('Продать объект?'), '<p>' + esc(d.name) + G.t(' уйдёт за ') + big(L.estateSellPrice(s, d.id)) + G.t(' вместо ') + big(L.estateValue(s, d.id)) + G.t(': комиссия ') + (L.sellFee(s) * 100).toFixed(1).replace(/\.0$/, '') + '%.</p>', () => {
        const r = store().dispatch('sellEstate', d.id);
        if (r.ok) { G.audio.play('buy'); toast(G.t('Продано: ') + big(r.proceeds)); }
      });
    },
    'buy-biz': (el) => dealBiz(el.dataset.id),
    donate: (el) => dealCharity(el.dataset.id),
    'bulk-estate': (el) => bulkBuy('estate', el),
    'bulk-biz': (el) => bulkBuy('biz', el),
    'sell-biz': (el) => {
      const s = store().get();
      const d = L.bizDef(el.dataset.id);
      sellConfirm(G.t('Продать бизнес?'), '<p>' + esc(d.name) + G.t(' уйдёт за ') + big(L.bizSellPrice(s, d.id)) + G.t(': покупателю ты уступаешь ') + Math.round((1 - M().business.resale) * 100) + G.t('% цены.</p>'), () => {
        const r = store().dispatch('sellBiz', d.id);
        if (r.ok) { G.audio.play('buy'); toast(G.t('Продано: ') + big(r.proceeds)); }
      });
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
