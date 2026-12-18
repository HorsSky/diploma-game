const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { serve } = require('/home/claude/diploma-game/pw-common.js');
const lang = process.argv[2] || 'ru';
const devs = {
  iphone: { viewport: { width: 440, height: 956 }, deviceScaleFactor: 3 },   // 1320x2868 (6.9")
  ipad:   { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2 }, // 2064x2752 (13")
};
const NAMES = { ru: 'Алекс', uk: 'Олекс', en: 'Alex', es: 'Alex', zh: 'Alex' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { srv, base } = await serve();
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [dn, d] of Object.entries(devs)) {
    const ctx = await b.newContext({ ...d, isMobile: true, hasTouch: true, locale: lang === 'zh' ? 'zh-CN' : lang === 'uk' ? 'uk-UA' : lang === 'es' ? 'es-ES' : lang === 'en' ? 'en-US' : 'ru-RU' });
    await ctx.route((u) => !/127\.0\.0\.1/.test(u.toString()), (r) => r.abort());
    const p = await ctx.newPage();
    await p.goto(base); await p.evaluate(() => localStorage.clear()); await p.goto(base); await wait(400);
    await p.evaluate(() => { const c = document.querySelector('#rate-on'); if (c && c.checked) c.click(); });
    await p.fill('#player-name', NAMES[lang]); await p.click('#create-form button[type=submit]'); await wait(500);
    // середина игры
    await p.evaluate(() => {
      const s = Game.store.get(); const L = Game.logic;
      const hist = []; let n = 300000; for (let i = 0; i <= 96; i++) { hist.push({ day: i, net: Math.round(n) }); n *= 1.03 + (i % 7 === 3 ? -0.02 : 0.005) + (i > 60 ? 0.012 : 0); }
      const ns = Object.assign({}, s, { day: 96, cash: 3860000, energy: 118, energyMax: 135, job: 'manager', clothes: 3, housing: 'flat1', transport: 'bus', food: 'normal',
        skills: { education: 6, communication: 7, finance: 5, trading: 5, business: 4, endurance: 4 },
        skillProgress: { education: 0.4, communication: 0.7, finance: 0.2, trading: 0.55, business: 0.3, endurance: 0.8 },
        portfolio: { nrg: { qty: 40, cost: 190000 }, bnk: { qty: 25, cost: 170000 }, tch: { qty: 12, cost: 150000 }, moon: { qty: 80, cost: 70000 } },
        estate: { garage: 1 }, history: hist,
        stats: Object.assign({}, s.stats, { taps: 1840, earned: 5200000, spent: 2100000, passive: 640000 }),
        deposits: [] });
      Game.store.importCode(Game.util.encode(L.serialize(ns)));
      const r = L.openDeposit(Game.store.get(), 't90', 1500000);
      if (r.ok) Game.store.importCode(Game.util.encode(L.serialize(r.state)));
      { const cur = Game.store.get(); const net = L.netWorth(cur); const h = []; const k = Math.pow(net / 300000, 1 / 96);
        for (let i = 0; i <= 96; i++) h.push({ day: i, net: Math.round(300000 * Math.pow(k, i) * (1 + (i % 9 === 4 ? -0.05 : 0) + (i > 50 && i < 90 ? 0 : 0))) });
        h[96].net = net; Game.store.importCode(Game.util.encode(L.serialize(Object.assign({}, cur, { history: h })))); }
      const t = document.querySelector('.toast, #toast'); if (t) t.remove();
    });
    await wait(500);
    const tabs = [['work', '1-work'], ['market', '2-invest'], ['bank', '3-bank'], ['skills', '4-skills'], ['goals', '5-goals'], ['stats', '6-stats']];
    for (const [t, name] of tabs) {
      await p.evaluate((x) => document.querySelector('[data-tab="' + x + '"]').click(), t); await wait(600);
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path: `/home/claude/shots/${lang}-${dn}-${name}.png` });
    }
    await ctx.close();
  }
  await b.close(); srv.close();
})();
