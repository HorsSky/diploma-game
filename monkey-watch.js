/* Помощник для Monkey-теста (см. android-tests.sh).
   prep   — создаёт игру без участия в рейтинге;
   watch  — висит рядом с monkey, собирает ошибки JS и обрывы связи, по сигналу STOP-файла пишет итог;
   health — после monkey проверяет, что игра жива и данные целые. */
const fs = require('fs');
const { attach, wait } = require('./e2e-cdp.js');
const OUT = process.env.E2E_OUT || 'e2e-out';
const mode = process.argv[2];
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  if (mode === 'prep') {
    const p = await attach();
    if (await p.evaluate(() => document.querySelector('#screen-create').hidden)) {
      await p.evaluate(() => document.querySelector('[data-act="menu"]').click()); await wait(300);
      await p.evaluate(() => { const e = [...document.querySelectorAll('.sheet .btn, .sheet button')].find((x) => /Новая игра/.test(x.textContent)); if (e) e.click(); }); await wait(300);
      await p.evaluate(() => { const e = [...document.querySelectorAll('.sheet .btn, .sheet button')].find((x) => /Да, с нуля/.test(x.textContent)); if (e) e.click(); }); await wait(500);
    }
    await p.evaluate(() => { const c = document.querySelector('#rate-on'); if (c && c.checked) c.click(); });
    await p.type('#player-name', 'Monkey');
    await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); await wait(700);
    await p.click('#create-form button[type=submit]'); await wait(900);
    if (!(await p.evaluate(() => !!Game.store.get()))) { await p.evaluate(() => document.querySelector('#create-form').requestSubmit()); await wait(900); }
    const s = await p.evaluate(() => { const g = Game.store.get(); return { day: g.day, cash: g.cash, rate: !!(g.rating && g.rating.on) || !!(g.player && g.player.rating) }; });
    console.log('игра создана:', JSON.stringify(s));
    p.close(); process.exit(0);
  }
  if (mode === 'watch') {
    const stop = OUT + '/monkey.stop';
    const log = { errors: [], reconnects: 0, lost: 0, samples: 0 };
    let p = null;
    const open = async () => { p = await attach(); p.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/redirector|ERR_|favicon|Failed to load resource|net::/.test(m.text())) log.errors.push('console: ' + m.text().slice(0, 200)); }); p.ws.on('close', () => { log.lost++; p.dead = true; }); };
    await open();
    while (!fs.existsSync(stop)) {
      await wait(2000);
      if (p.dead) { try { await open(); log.reconnects++; } catch (e) { /* приложение ещё закрыто */ } }
      else log.samples++;
    }
    fs.writeFileSync(OUT + '/monkey-js.json', JSON.stringify(log, null, 1));
    console.log('наблюдатель завершён:', JSON.stringify({ ошибок: log.errors.length, потерь_связи: log.lost, переподключений: log.reconnects }));
    process.exit(0);
  }
  if (mode === 'health') {
    const p = await attach();
    const r = await p.evaluate(() => {
      const t = document.body.innerText; const m = t.match(/NaN|undefined|Infinity|\[object/);
      let g = null; try { g = Game.store.get(); } catch (e) { /* ок */ }
      const overlayOpen = !!document.querySelector('.sheet');
      return { bad: m ? m[0] : '', hasGame: !!g, cash: g && g.cash, day: g && g.day, energy: g && g.energy, createShown: !document.querySelector('#screen-create').hidden, overlayOpen, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1 };
    });
    fs.writeFileSync(OUT + '/monkey-health.json', JSON.stringify(r, null, 1));
    console.log('состояние после monkey:', JSON.stringify(r));
    p.close(); process.exit(0);
  }
  console.error('режим: prep | watch | health'); process.exit(1);
})().catch((e) => { console.error('СБОЙ', e.message); fs.writeFileSync(OUT + '/monkey-' + (mode || 'x') + '-error.txt', String(e.stack || e)); process.exit(1); });
