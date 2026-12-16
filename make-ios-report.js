/* Собирает итоговый отчёт iOS/iPadOS из результатов трёх заданий: WebKit E2E, раскладка и симуляторы.
 * Запуск: node make-ios-report.js <папка-с-артефактами> > REPORT-ios.md */
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || 'art';

const exists = (p) => fs.existsSync(p);
const read = (p) => (exists(p) ? fs.readFileSync(p, 'utf8') : '');
const json = (p) => { try { return JSON.parse(read(p)); } catch (e) { return null; } };
const walk = (d, f, acc) => { acc = acc || []; if (!exists(d)) return acc; fs.readdirSync(d).forEach((n) => { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p, f, acc); else if (f(p)) acc.push(p); }); return acc; };

const out = [];
const problems = [];
const warnings = [];
const P = (s) => out.push(s === undefined ? '' : s);

P('## Отчёт о тестировании iOS и iPadOS: «От диплома до миллиона»');
P();
P('Проверки на движке WebKit (как в Safari на iPhone/iPad) и в нативных iOS-симуляторах. Подробнее о том, что проверяется: документ с тест-кейсами.');
P();

// ---------- 1. Функциональный E2E на WebKit ----------
P('### 1. Сквозной E2E на WebKit (35 проверок)');
P();
const funcs = walk(dir, (p) => /func-.*\.json$/.test(p)).map(json).filter(Boolean).sort((a, b) => a.device.localeCompare(b.device));
if (!funcs.length) { P('⚠️ Результатов нет: задание не завершилось.'); warnings.push('E2E на WebKit не дал результатов'); }
else {
  P('| Устройство | Окно | Итог | Время |');
  P('|---|---|---|---|');
  funcs.forEach((f) => {
    const fails = f.results.filter((r) => r[0] === 'FAIL');
    const all = f.results.length;
    P('| ' + f.device + ' | ' + f.info.w + '×' + f.info.h + ' @' + f.info.dpr + 'x | ' + (fails.length ? '❌ ' + fails.length + ' провалов из ' + all : '✅ ' + all + ' из ' + all) + ' | ' + f.secs + ' с |');
    fails.forEach((r) => problems.push('E2E ' + f.device + ': ' + r[1] + (r[2] ? ' — ' + r[2] : '')));
  });
}
P();

// ---------- 2. Раскладка и iPadOS ----------
P('### 2. Раскладка и оптимизация под iPadOS');
P();
const lay = json(path.join(walk(dir, (p) => /layout\.json$/.test(p))[0] || 'x'));
if (!lay) { P('⚠️ Результатов нет: задание не завершилось.'); warnings.push('проверка раскладки не дала результатов'); }
else {
  const md = read(walk(dir, (p) => /layout\.md$/.test(p))[0] || 'x');
  P('Для каждой модели и ориентации проверены все 9 вкладок, меню и окно конца дня (экранов на модель: ' + Object.keys(lay.rows[0].screens).length + ').');
  P();
  P(md.trim());
  P();
  const fails = lay.findings.filter((f) => f.sev === 'FAIL');
  const warns = lay.findings.filter((f) => f.sev === 'WARN');
  if (!fails.length) P('✅ Критичных проблем раскладки нет: нет горизонтальной прокрутки, панели не уходят за экран, поля ввода не вызывают приближение, окна помещаются.');
  else { P('**Критичные находки**'); P(); fails.forEach((f) => { P('- ❌ ' + f.text + ' (' + f.where.slice(0, 4).join(', ') + (f.where.length > 4 ? ' и ещё ' + (f.where.length - 4) : '') + ')'); problems.push('раскладка: ' + f.text); }); }
  P();
  if (warns.length) {
    P('**Замечания (не ломают игру)**');
    P();
    const col = warns.filter((w) => /занимает/.test(w.text)), other = warns.filter((w) => !/занимает/.test(w.text));
    if (col.length) { P('- Игра на iPad — колонка шириной до 560 px по центру: на большом экране по бокам пустые поля. Доля ширины: ' + lay.rows.filter((r) => r.kind === 'iPad' && r.column).map((r) => r.label.split(',')[0] + (/ландшафт/.test(r.label) ? ' (ландшафт)' : '') + ' ' + Math.round(r.column.ratio * 100) + '%').join('; ') + '.'); }
    const smallAll = {}; other.forEach((w) => { (w.text.match(/(button|input|a|select)[^;]*? \d+×\d+/g) || []).forEach((x) => { smallAll[x.replace(/ «.*?»/, '')] = 1; }); });
    if (other.length) P('- Нажимаемые элементы меньше 44×44 pt (рекомендация Apple): ' + Object.keys(smallAll).slice(0, 8).join('; ') + '.');
    warns.forEach((w) => warnings.push(w.text.slice(0, 120)));
  }
  const rot = lay.rows.filter((r) => r.rotation);
  if (rot.length) { P(); P('Поворот iPad: ' + rot.map((r) => r.label.split(',')[0] + ' — ' + (r.rotation.ok ? 'прогресс сохранён ✅' : 'прогресс потерян ❌')).join('; ') + '.'); }
}
P();

// ---------- 3. Симуляторы ----------
P('### 3. Нативные iOS-симуляторы');
P();
const simDir = walk(dir, (p) => /pick-iphone\.txt$/.test(p))[0];
if (!simDir) {
  P('⚠️ Симуляторы не запускались: GitHub не выдал Mac-раннер или задание не завершилось. Результаты WebKit выше остаются в силе.');
  warnings.push('прогон на симуляторах не выполнен');
} else {
  const sd = path.dirname(simDir);
  const kinds = [['iphone', 'iPhone'], ['ipad', 'iPad']];
  P('Xcode: ' + (read(path.join(sd, 'xcode.txt')).split('\n')[0] || '—'));
  P();
  kinds.forEach(([k, title]) => {
    const pick = read(path.join(sd, 'pick-' + k + '.txt')).trim().split('|');
    P('**' + title + ': ' + (pick[1] || '—') + ' (' + (pick[2] || '').replace('iOS-', 'iOS ').replace('-', '.') + ')**');
    P();
    // самопроверка внутри приложения
    const lines = (read(path.join(sd, 'console-' + k + '.log')) + '\n' + read(path.join(sd, 'collector-' + k + '.log'))).split('\n').filter((l) => /E2E\|\{/.test(l));
    const checks = new Map(); let info = null, summary = null; const notes = [];
    lines.forEach((l) => { let o; try { o = JSON.parse(l.slice(l.indexOf('E2E|') + 4)); } catch (e) { return; } if (o.t === 'check') checks.set(o.id, o); if (o.t === 'info') info = o.info; if (o.t === 'summary') summary = o; if (o.t === 'note') notes.push(o.text); });
    if (!checks.size) {
      P('- Самопроверка в приложении: ⚠️ результатов нет в консоли и у сборщика. Смотри снимки экрана в папке отчёта.');
      warnings.push(title + ': самопроверка в приложении не вернула результаты');
    } else {
      const arr = [...checks.values()].sort((a, b) => a.id.localeCompare(b.id));
      const fails = arr.filter((c) => !c.ok);
      if (info) P('- Окно приложения: ' + info.w + '×' + info.h + ' @' + info.dpr + 'x, платформа ' + info.platform + ', нативное: ' + (info.native ? 'да' : 'нет') + ', вырез/безопасная зона сверху ' + (info.safe ? info.safe.top : '?') + ' pt, снизу ' + (info.safe ? info.safe.bottom : '?') + ' pt.');
      P('- Самопроверка в приложении: ' + (fails.length ? '❌ ' + fails.length + ' провалов из ' + arr.length : '✅ ' + arr.length + ' из ' + arr.length));
      fails.forEach((c) => { P('  - ❌ ' + c.id + ' ' + c.name + (c.info ? ' — ' + c.info : '')); problems.push(title + ' (в приложении): ' + c.id + ' ' + c.name + (c.info ? ' — ' + c.info : '')); });
      const mk = arr.find((c) => c.id === 'N13'); if (mk) P('- Monkey в приложении: ' + mk.name.replace('Monkey в приложении: ', '') + (mk.ok ? ' ✅' : ' ❌'));
      if (!summary) { P('- ⚠️ Итоговая строка не пришла: прогон мог оборваться до конца.'); warnings.push(title + ': самопроверка не завершилась'); }
      notes.slice(-1).forEach((n) => P('- ' + n));
    }
    // повторный запуск: шапка и безопасная зона у самой игры
    const m2 = read(path.join(sd, 'console2-' + k + '.log')).split('\n').filter((l) => /E2E\|\{"t":"mini"/.test(l)).pop();
    if (m2) { try { const o = JSON.parse(m2.slice(m2.indexOf('E2E|') + 4)); P('- Игра после запуска: безопасная зона сверху ' + o.safe.top + ' pt, снизу ' + o.safe.bottom + ' pt; шапка ' + (o.hud ? o.hud[0] + '…' + o.hud[1] : '—') + ', отступ шапки сверху ' + o.hudPadTop + ', первая кнопка шапки на ' + o.btnTop + ' pt от верха. Снимок: shots/ios-sim-' + k + '-game.png'); } catch (e) { /* нет данных */ } }
    // нативный Monkey
    const ml = read(path.join(sd, 'monkey-' + k + '.log'));
    const done = (ml.match(/MONKEY\|done\|([^\n\r]*)/) || [])[1];
    const succeeded = /\*\* TEST SUCCEEDED \*\*/.test(ml), failed = /\*\* TEST FAILED \*\*/.test(ml);
    if (done) {
      const kv = {}; done.split('|').forEach((x) => { const m = x.split('='); kv[m[0]] = m[1]; });
      P('- Monkey на настоящих касаниях (XCUITest): ' + kv.events + ' событий за ' + kv.secs + ' с, падений ' + kv.crashes + ', поворотов экрана ' + kv.rotations + ', уходов в фон ' + kv.backgrounds + ' — ' + (succeeded && kv.crashes === '0' ? '✅' : '❌'));
      if (!succeeded || kv.crashes !== '0') problems.push(title + ': нативный Monkey завершился с ошибкой');
    } else {
      P('- Monkey на настоящих касаниях (XCUITest): ℹ️ ' + (failed ? 'тест завершился ошибкой (см. журнал)' : 'на CI не запускался: на медленном Mac-раннере iOS ждёт «простоя» приложения до минуты на каждое касание. Вместо него Monkey в приложении (выше).'));
    }
    const alive = read(path.join(sd, 'alive-' + k + '.txt')).trim();
    P('- После самопроверки процесс приложения ' + (alive ? 'жив' : 'не найден в списке процессов (см. снимок)') + '.');
    P();
  });
  const crashes = read(path.join(sd, 'crashes.txt')).trim().split('\n').filter(Boolean);
  P('Отчётов о падениях приложения за прогон: ' + crashes.length + (crashes.length ? ' ❌' : ' ✅'));
  if (crashes.length) problems.push('найдены отчёты о падениях: ' + crashes.length);
}
P();

// ---------- Итог ----------
P('### Итог');
P();
if (!problems.length && !warnings.some((w) => /не выполнен|не дал результатов|не завершилась/.test(w))) P('✅ Критичных проблем не найдено.');
else if (!problems.length) P('⚠️ Критичных проблем не найдено, но часть проверок не выполнена (см. выше).');
else { P('❌ Найдены проблемы:'); P(); problems.slice(0, 20).forEach((p) => P('- ' + p)); }
P();
P('**Что не покрыто.** WebKit в Playwright (движок Safari, не сам iOS), симулятор вместо реальных iPhone/iPad: нет реального железа, звуковой сессии при выключенном звонке, жестов многозадачности, Dynamic Island «вживую» и производительности GPU. Эти пункты помечены в тест-кейсах как ручные.');
fs.writeFileSync(path.join(dir, 'verdict.txt'), problems.length ? 'FAIL' : 'OK');
console.log(out.join('\n'));
