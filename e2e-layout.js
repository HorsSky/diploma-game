/* Проверка раскладки и «оптимизации под iPadOS» на движке WebKit: матрица моделей iPhone/iPad, ориентаций и ширин
 * Split View / Slide Over. На каждом экране игры измеряется раскладка (layout-probe.js), делаются снимки экрана.
 * Запуск: E2E_OUT=out node e2e-layout.js */
const fs = require('fs');
const path = require('path');
const { webkit, serve, newContext, profile } = require('./pw-common.js');

const OUT = process.env.E2E_OUT || 'e2e-out-ios';
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

// iPhone в игре зафиксирован в портрете (Info.plist), iPad поддерживает все ориентации
const MATRIX = [
  { id: 'iphone-se3', dev: 'iPhone SE (3rd gen)', kind: 'iPhone', label: 'iPhone SE (3-го поколения), 375×667' },
  { id: 'iphone-16', dev: 'iPhone 16', kind: 'iPhone', label: 'iPhone 16, 393×852' },
  { id: 'iphone-16pm', dev: 'iPhone 16 Pro Max', kind: 'iPhone', label: 'iPhone 16 Pro Max, 440×956' },
  { id: 'ipad-mini-p', dev: 'iPad Mini', kind: 'iPad', label: 'iPad mini, портрет 744×1133' },
  { id: 'ipad-mini-l', dev: 'iPad Mini landscape', kind: 'iPad', label: 'iPad mini, ландшафт 1133×744' },
  { id: 'ipad-a16-p', dev: 'iPad (gen 11)', kind: 'iPad', label: 'iPad (A16), портрет 820×1180' },
  { id: 'ipad-a16-l', dev: 'iPad (gen 11) landscape', kind: 'iPad', label: 'iPad (A16), ландшафт 1180×820' },
  { id: 'ipad-pro11-p', dev: 'iPad Pro 11', kind: 'iPad', label: 'iPad Pro 11, портрет 834×1194' },
  { id: 'ipad-pro11-l', dev: 'iPad Pro 11 landscape', kind: 'iPad', label: 'iPad Pro 11, ландшафт 1194×834' },
  { id: 'ipad-pro13-p', dev: 'iPad Pro 13', kind: 'iPad', label: 'iPad Pro 13, портрет 1032×1376' },
  { id: 'ipad-pro13-l', dev: 'iPad Pro 13 landscape', kind: 'iPad', label: 'iPad Pro 13, ландшафт 1376×1032' },
  // многозадачность: игра в Slide Over / Split View занимает узкую колонку
  { id: 'ipad-slideover', dev: 'iPad Pro 11', kind: 'iPad', size: [320, 1024], label: 'iPad: Slide Over, 320×1024' },
  { id: 'ipad-split-third', dev: 'iPad Pro 11', kind: 'iPad', size: [507, 1024], label: 'iPad: Split View 1/3, 507×1024' },
  { id: 'ipad-split-half', dev: 'iPad Pro 11', kind: 'iPad', size: [678, 1024], label: 'iPad: Split View 1/2, 678×1024' },
];
const TABS = ['work', 'home', 'transport', 'wardrobe', 'market', 'bank', 'skills', 'goals', 'stats'];
const SHOT_TABS = new Set(['work', 'market', 'stats']);

const FAILS = {
  overflowX: 'горизонтальная прокрутка страницы',
  overflowY: 'вертикальная прокрутка всей страницы (экран «плывёт» при свайпе)',
  navOut: 'нижняя панель вкладок вышла за экран',
  hudOut: 'верхняя панель вышла за экран',
  offscreen: 'элементы вылезают за край экрана',
  smallFont: 'поле ввода меньше 16 px: Safari приблизит страницу при фокусе',
  tiny: 'кнопки меньше 28 px',
  badText: 'в тексте NaN/undefined',
};

(async () => {
  const { srv, base } = await serve();
  const browser = await webkit.launch();
  const rows = [];
  const findings = new Map(); // ключ → {sev, text, where:Set}
  const note = (sev, key, text, where) => { const k = sev + '|' + key; if (!findings.has(k)) findings.set(k, { sev, text, where: new Set() }); findings.get(k).where.add(where); };

  for (const m of MATRIX) {
    const ctx = await newContext(browser, base, m.dev, m.size ? { viewport: { width: m.size[0], height: m.size[1] } } : {});
    await ctx.addInitScript({ path: path.join(__dirname, 'layout-probe.js') });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(base + '/index.html?lang=ru');
    await page.evaluate(() => localStorage.clear());
    await page.goto(base + '/index.html?lang=ru');
    await page.waitForTimeout(300);
    const row = { id: m.id, label: m.label, kind: m.kind, vp: null, screens: {} };
    const shot = async (name) => { try { await page.screenshot({ path: path.join(SHOTS, m.id + '-' + name + '.jpg'), type: 'jpeg', quality: 72 }); } catch (e) { /* снимок не критичен */ } };
    const probe = async (screen) => {
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => { try { return isFinite(a.effect.getComputedTiming().endTime); } catch (e) { return false; } }).map((a) => a.finished.catch(() => 0)))).catch(() => 0);
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => window.LayoutProbe.run());
      row.screens[screen] = r; row.vp = row.vp || r.vw + '×' + r.vh + ' @' + r.dpr + 'x';
      const w = m.id + ' / ' + screen;
      if (r.overflowX) note('FAIL', 'overflowX', FAILS.overflowX, w);
      if (r.overflowY) note('FAIL', 'overflowY', FAILS.overflowY, w);
      if (!r.navInside) note('FAIL', 'navOut', FAILS.navOut, w);
      if (!r.hudInside) note('FAIL', 'hudOut', FAILS.hudOut, w);
      if (r.offscreen.length) note('FAIL', 'offscreen:' + r.offscreen.map((x) => x.el).join(','), FAILS.offscreen + ': ' + r.offscreen.slice(0, 3).map((x) => x.el).join('; '), w);
      if (r.smallFont.length) note('FAIL', 'smallFont:' + r.smallFont.map((x) => x.el).join(','), FAILS.smallFont + ': ' + r.smallFont.map((x) => x.el + ' ' + x.px + 'px').join('; '), w);
      if (r.tiny.length) note('FAIL', 'tiny:' + r.tiny.map((x) => x.el).join(','), FAILS.tiny + ': ' + r.tiny.slice(0, 3).map((x) => x.el + ' ' + x.w + '×' + x.h).join('; '), w);
      if (r.badText) note('FAIL', 'badText', FAILS.badText + ' («' + r.badText + '»)', w);
      if (r.sheet && !r.sheet.inside) note('FAIL', 'sheetOut', 'всплывающее окно выходит за экран (лево ' + r.sheet.l + ', право ' + r.sheet.r + ', верх ' + r.sheet.t + ', низ ' + r.sheet.b + ' при окне ' + r.sheet.vw + '×' + r.sheet.vh + ')', w);
      if (r.small.length) note('WARN', 'small:' + [...new Set(r.small.map((x) => x.el.replace(/ «.*»/, '')))].slice(0, 4).join(','), 'нажимаемые элементы меньше 44×44 pt (рекомендация Apple): ' + r.small.slice(0, 4).map((x) => x.el + ' ' + x.w + '×' + x.h).join('; '), w);
      return r;
    };

    // экран создания персонажа
    await probe('create');
    await shot('create');
    // создаём персонажа через интерфейс
    await page.evaluate(() => { const c = document.querySelector('#rate-on'); if (c && c.checked) c.click(); });
    await page.click('#create-form button[type=submit]');
    await page.waitForTimeout(500);
    for (const t of TABS) {
      await page.evaluate((x) => document.querySelector('[data-tab="' + x + '"]').click(), t);
      await page.waitForTimeout(200);
      await probe(t);
      if (SHOT_TABS.has(t)) await shot(t);
    }
    // окно меню
    await page.evaluate(() => document.querySelector('[data-tab="work"]').click());
    await page.waitForTimeout(150);
    await page.evaluate(() => document.querySelector('[data-act="menu"]').click());
    await page.waitForTimeout(800);
    await probe('menu'); await shot('menu');
    await page.reload(); await page.waitForTimeout(400);
    // подтверждение конца дня
    await page.evaluate(() => document.querySelector('[data-act="end-day"]').click());
    await page.waitForTimeout(500);
    await probe('end-day'); await shot('end-day');
    await page.reload(); await page.waitForTimeout(400);

    // поворот iPad: тот же экран в другой ориентации, прогресс на месте
    if (m.kind === 'iPad' && !m.size && /-p$/.test(m.id)) {
      const before = await page.evaluate(() => JSON.stringify([Game.store.get().day, Game.store.get().cash]));
      const vp = page.viewportSize();
      await page.setViewportSize({ width: vp.height, height: vp.width });
      await page.waitForTimeout(400);
      const r = await probe('rotated');
      await shot('rotated');
      const after = await page.evaluate(() => JSON.stringify([Game.store.get().day, Game.store.get().cash]));
      row.rotation = { ok: before === after, before, after };
      if (before !== after) note('FAIL', 'rotState', 'при повороте iPad потерялся прогресс', m.id);
    }
    if (errs.length) note('FAIL', 'jsErr:' + errs[0], 'ошибка JS: ' + errs[0], m.id);

    // оценка использования экрана iPad
    const w = row.screens.work;
    if (m.kind === 'iPad' && w && w.column) {
      row.column = w.column;
      if (w.column.ratio < 0.6) note('WARN', 'column:' + m.id, 'игра занимает ' + Math.round(w.column.ratio * 100) + '% ширины (колонка ' + w.column.w + ' px из ' + w.vw + '), по бокам пустые поля', m.id);
    }
    rows.push(row);
    await ctx.close();
    console.log('готово:', m.label, row.vp);
  }
  await browser.close(); srv.close();

  const list = [...findings.values()].map((f) => ({ sev: f.sev, text: f.text, where: [...f.where] }));
  const failCount = list.filter((f) => f.sev === 'FAIL').length;
  fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify({ rows, findings: list }, null, 1));

  // сводная таблица
  const md = [];
  md.push('| Устройство | Окно | Экранов | Критично | Замечаний | Доля ширины |');
  md.push('|---|---|---|---|---|---|');
  for (const r of rows) {
    const where = (s) => list.filter((f) => f.sev === s && f.where.some((w) => w.startsWith(r.id + ' ') || w === r.id)).length;
    md.push('| ' + r.label + ' | ' + r.vp + ' | ' + Object.keys(r.screens).length + ' | ' + where('FAIL') + ' | ' + where('WARN') + ' | ' + (r.column ? Math.round(r.column.ratio * 100) + '%' : '—') + ' |');
  }
  fs.writeFileSync(path.join(OUT, 'layout.md'), md.join('\n') + '\n');
  console.log(md.join('\n'));
  list.forEach((f) => console.log(f.sev, f.text, '←', f.where.slice(0, 6).join(', ') + (f.where.length > 6 ? ' и ещё ' + (f.where.length - 6) : '')));
  console.log('критичных находок: ' + failCount);
  process.exit(failCount ? 2 : 0);
})().catch((e) => { console.error('СБОЙ ЗАПУСКА', e); process.exit(1); });
