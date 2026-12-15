/* Собирает e2e-out/REPORT.md из результатов трёх этапов (см. android-tests.sh). */
const fs = require('fs');
const OUT = process.env.E2E_OUT || 'e2e-out';
const rd = (f) => { try { return fs.readFileSync(OUT + '/' + f, 'utf8'); } catch (e) { return ''; } };
const rj = (f) => { try { return JSON.parse(rd(f)); } catch (e) { return null; } };
const lines = (t, re) => t.split('\n').filter((l) => re.test(l));
const bullet = (a) => a.map((x) => '- ' + x).join('\n');
let fail = false; const problems = [];

let md = '## Отчёт о тестировании Android-приложения «От диплома до миллиона»\n\n';
md += '```\n' + rd('env.txt').trim() + '\n```\n\n';

// A
const a = rd('result.txt');
const aTotal = (a.match(/(\d+) провалов из (\d+)/) || []);
const aOk = aTotal.length && aTotal[1] === '0';
if (!aOk) { fail = true; problems.push('Этап A: есть провалы или тест не завершился'); }
md += '### A. Быстрый сквозной тест\n\n' + (aTotal.length ? (aOk ? '✅ Все ' + aTotal[2] + ' проверок пройдены.' : '❌ Провалов: ' + aTotal[1] + ' из ' + aTotal[2] + '.') : '❌ Тест не дошёл до конца.') + '\n\n';
const aFails = lines(a, /^FAIL /); if (aFails.length) md += bullet(aFails) + '\n\n';

// B
const b = rd('deep.md');
if (!b) { fail = true; problems.push('Этап B: нет результата'); }
else if (/❌|СБОЙ/.test(b)) { fail = true; problems.push('Этап B: есть непройденные проверки'); }
md += (b || '### Подробный тест: нет результата\n') + '\n';

// C
md += '### C. Monkey-тест (случайные касания и жесты)\n\n';
const seeds = [101, 202]; let events = 0; let crash = 0; let anr = 0;
for (const sd of seeds) {
  const t = rd('monkey-' + sd + '.txt');
  const inj = (t.match(/Events injected: (\d+)/) || [])[1];
  const fin = /Monkey finished/.test(t);
  const c = lines(t, /\/\/ CRASH|\/\/ Long Msg|\/\/ java\.lang|\/\/ Exception/).length;
  const n = lines(t, /\/\/ NOT RESPONDING|ANR/).length;
  const abort = /Monkey aborted/.test(t);
  const el = (t.match(/elapsed time=(\d+)ms/) || [])[1];
  events += +(inj || 0); crash += c; anr += n;
  md += '- seed ' + sd + ': событий ' + (inj || '?') + (el ? ' за ' + Math.round(el / 1000) + ' с' : '') + ', ' + (fin ? 'завершён штатно' : '❌ не завершён') + (abort ? ', ❌ aborted' : '') + ', падений ' + c + ', зависаний (ANR) ' + n + '\n';
  if (!fin || abort || c || n) { fail = true; problems.push('Monkey seed ' + sd + ': ' + (c ? 'падение; ' : '') + (n ? 'ANR; ' : '') + (!fin ? 'не завершился; ' : '')); }
}
const mj = rj('monkey-js.json'); const mh = rj('monkey-health.json');
if (mj) {
  const uniq = [...new Set(mj.errors)];
  md += '- ошибок JS за время monkey: ' + mj.errors.length + (uniq.length ? ' (уникальных ' + uniq.length + ')' : '') + ', обрывов связи с WebView: ' + mj.lost + '\n';
  if (mj.errors.length) { fail = true; problems.push('Monkey: ошибки JS (' + uniq.length + ' уник.)'); md += '\n' + bullet(uniq.slice(0, 8).map((x) => '`' + x.replace(/`/g, "'") + '`')) + '\n'; }
  if (mj.lost) problems.push('Monkey: был обрыв связи с WebView (' + mj.lost + ') — возможно, приложение перезапускалось');
} else { md += '- наблюдатель за JS не отдал результат\n'; }
if (mh) {
  md += '- состояние после monkey: ' + (mh.hasGame ? 'игра жива (день ' + mh.day + ')' : (mh.createShown ? 'открыт экран создания персонажа (monkey нажал «Новая игра»)' : '❌ игры нет')) + ', текст ' + (mh.bad ? '❌ содержит «' + mh.bad + '»' : 'без NaN/undefined') + ', память JS ' + mh.heap + ' МБ\n';
  if (mh.bad) { fail = true; problems.push('Monkey: в тексте «' + mh.bad + '»'); }
  if (!mh.hasGame && !mh.createShown) { fail = true; problems.push('Monkey: после теста игра не отвечает'); }
} else { fail = true; problems.push('Monkey: не удалось проверить состояние после теста'); md += '- ❌ проверка состояния после monkey не выполнена\n'; }
md += '- всего случайных событий: ' + events + '\n\n';

// память процесса
const mem = (f) => (rd(f).match(/(\d{4,})/) || [])[1];
const m1 = mem('mem-C-start.txt'), m2 = mem('mem-C-end.txt');
if (m1 && m2) md += '**Память процесса (PSS):** до monkey ' + Math.round(m1 / 1024) + ' МБ → после ' + Math.round(m2 / 1024) + ' МБ\n\n';

// logcat
md += '### Системный журнал (logcat)\n\n';
for (const st of ['A', 'B', 'C']) {
  const t = rd('logcat-' + st + '.txt');
  const fatal = lines(t, /FATAL EXCEPTION/).length;
  const mine = lines(t, /Process: dev\.anoptis\.diplomagame/).length;
  const anrs = lines(t, /ANR in dev\.anoptis/).length;
  const native = lines(t, /SIGSEGV|SIGABRT|Fatal signal/).filter((l) => /anoptis|chromium|webview/i.test(l)).length;
  const died = lines(t, /Process dev\.anoptis\.diplomagame \(pid \d+\) has died/).length;
  const js = lines(t, /chromium.*CONSOLE.*Uncaught|chromium.*CONSOLE\(\d+\)\] "?Uncaught/).length;
  md += '- этап ' + st + ': падений приложения ' + mine + ', ANR ' + anrs + ', нативных сбоев ' + native + ', необработанных JS-исключений ' + js + (st === 'B' ? ' (перезапусков процесса: ' + died + ', они вызваны самим тестом)' : ', перезапусков процесса ' + died) + '\n';
  if (mine || anrs || native) { fail = true; problems.push('logcat этап ' + st + ': падение/ANR/нативный сбой'); }
  if (fatal && !mine) md += '  - (в журнале есть FATAL EXCEPTION других системных процессов эмулятора: ' + fatal + ', к приложению не относятся)\n';
}
md += '\n### Итог\n\n';
if (fail) { md += '❌ **Найдены проблемы:**\n\n' + bullet(problems) + '\n'; fs.writeFileSync(OUT + '/verdict.txt', 'FAIL\n'); }
else { md += '✅ **Замечаний нет:** падений, зависаний, ошибок JS и потери прогресса не обнаружено.\n' + (problems.length ? '\nНаблюдения:\n\n' + bullet(problems) + '\n' : ''); fs.writeFileSync(OUT + '/verdict.txt', 'OK\n'); }
md += '\nОграничения: тест на эмуляторе (Android 14, WebView Chrome 113, без GPU) и на отладочной сборке; рейтинг в Google-таблицу не отправлялся (авиарежим). На реальных телефонах WebView новее, а скорость выше.\n';
fs.writeFileSync(OUT + '/REPORT.md', md);
