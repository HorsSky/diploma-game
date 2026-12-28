/* Рейтинг игроков «От диплома до миллиарда»: Google Apps Script + Google Таблица.
 * Развёртывание: Веб-приложение, запуск от моего имени, доступ у всех.
 * GET ?action=top[&id=...]   -> топ по капиталу и топ по скорости до миллиона
 * GET ?action=submit&id&name&net&day&m1&sec&ses  -> записать результат и время игрока
 * GET ?action=report&id&ref  -> жалоба на ник (ref из списка)
 * GET ?action=remove&id      -> удалить запись игрока (скрытых модератором не трогает) и его события
 * GET ?action=event&id&ev&day&net&plat&ver&lang -> анонимное событие воронки (лист events, сводка funnel)
 *
 * Лист players: id, name, net, day, m1, updated, hidden, sec, time, sessions, first, reports, flag, ref.
 *  - hidden = TRUE скрывает игрока и держит запись, даже если он нажмёт «Не участвовать».
 *  - flag: «жалобы» (скрыт после жалоб), «быстро» (подозрительно мало времени для такого дня), «ник» (скрыт проверкой ников).
 *    Если проверили и всё в порядке, впишите в flag слово ok: автоскрытие по жалобам для этой записи отключится.
 * Лист reports: время, ref, кто пожаловался. Лист stats: сводка (игроки, время в игре, активность), считается формулами.
 * Служебные функции для запуска из редактора: setup (первая настройка и обновление структуры), reviewNames (проверить все ники). */
var SHEET_NAME = 'players';
var HEAD = ['id', 'name', 'net', 'day', 'm1', 'updated', 'hidden', 'sec', 'time', 'sessions', 'first', 'reports', 'flag', 'ref'];
var MAX_ROWS = 20000;
var TOP_N = 50;
var MILLION = 100000000; // €1 млн в центах
var REPORT_HIDE = 3;     // столько разных игроков должны пожаловаться, чтобы ник скрылся
var REPORT_DAILY = 5;    // жалоб в сутки от одного игрока
var HEAD_V = '3';
var EV_HEAD = ['time', 'ref', 'event', 'day', 'net', 'plat', 'ver', 'lang'];
var EV_MAX = 200000;     // строк в листе events
var EV_OK = /^(start|d(1|2|3|5|7|14|30)|day_(10|30|100|365|1000)|net_(10k|100k|1m|10m|100m|1b)|review_prompt)$/;

// <namefilter>
var NF_LAT = { 'а': 'a', 'е': 'e', 'ё': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'к': 'k', 'в': 'b', 'н': 'h', 'м': 'm', 'т': 't', 'і': 'i', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i', '|': 'i' };
var NF_CYR = { 'a': 'а', 'b': 'в', 'c': 'с', 'e': 'е', 'h': 'н', 'k': 'к', 'm': 'м', 'o': 'о', 'p': 'р', 't': 'т', 'x': 'х', 'y': 'у', '0': 'о', '3': 'з', '6': 'б', 'ё': 'е', 'є': 'е', 'і': 'и', 'ґ': 'г' };
function nfCollapse(s) { return s.replace(/(.)\1+/g, '$1'); }
function nfLatin(t) {
  t = String(t).toLowerCase();
  if (t.normalize) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  var o = '';
  for (var i = 0; i < t.length; i++) { var m = NF_LAT[t.charAt(i)]; o += m !== undefined ? m : t.charAt(i); }
  return nfCollapse(o.replace(/[^a-z]/g, ''));
}
function nfCyr(t) {
  t = String(t).toLowerCase();
  var o = '';
  for (var i = 0; i < t.length; i++) { var m = NF_CYR[t.charAt(i)]; o += m !== undefined ? m : t.charAt(i); }
  return nfCollapse(o.replace(/[^а-яї]/g, ''));
}
var NF_LAT_SUB = ['fuck', 'fuking', 'motherf', 'bitch', 'whore', 'faggot', 'retard', 'pussy', 'asshole', 'dickhead', 'cocksuck', 'bastard', 'bullshit', 'jackass', 'wanker', 'hitler', 'neonazi', 'siegheil', 'whitepower', 'pizd', 'blyat', 'blyad', 'pidor', 'pidar', 'mudak', 'govno', 'zalup', 'nahui', 'nahuy', 'pohui', 'pohuy', 'mierda', 'cabron', 'pendejo', 'maricon', 'chinga', 'hijueputa', 'hijoputa', 'hijodeputa', 'gilipollas', 'telegram', 'instagram', 'whatsapp', 'tiktok', 'discord'];
var NF_LAT_WHOLE = ['nigger', 'niggers', 'nigga', 'niggas', 'rapist', 'shit', 'cunt', 'cock', 'dick', 'slut', 'penis', 'vagina', 'sex', 'sexy', 'sexo', 'porn', 'porno', 'xxx', 'nazi', 'nazis', 'kkk', 'tits', 'boobs', 'anal', 'rape', 'suka', 'blya', 'admin', 'administrator', 'moderator', 'support', 'puta', 'puto', 'putas', 'putos', 'joder', 'verga', 'culo', 'culero', 'cono', 'marica', 'zorra', 'follar', 'polla', 'nmsl', 'wdnmd', 'cnm', 'tmd'];
var NF_CYR_SUB = ['хуй', 'хуе', 'хуя', 'хуи', 'пизд', 'пезд', 'ебан', 'ебат', 'ебал', 'ебла', 'ебну', 'ебуч', 'ебыр', 'заеб', 'наеб', 'поеб', 'выеб', 'доеб', 'съеб', 'отъеб', 'уеб', 'їбан', 'їбат', 'їбуч', 'йобан', 'йобат', 'йобн', 'йобу', 'бляд', 'блят', 'мудак', 'мудил', 'мудо', 'гандон', 'гондон', 'пидор', 'пидар', 'пидр', 'педик', 'залуп', 'шлюх', 'шалав', 'дроч', 'говно', 'говн', 'гивн', 'дерьм', 'курв', 'нацист', 'гитлер', 'фашист', 'свастик', 'изнасил', 'телеграм', 'инстаграм', 'тикток', 'дискорд', 'вотсап', 'ватсап'];
var NF_CYR_WHOLE = ['сука', 'суки', 'сучка', 'сучара', 'хер', 'херня', 'манда', 'бля', 'жид', 'жиды', 'нигер', 'нигга', 'ниггер', 'шмара', 'срака', 'сраки', 'кацап', 'хохол', 'хохлы', 'чурка', 'чурки', 'хач', 'жопа', 'жопу', 'порно', 'секс', 'админ', 'модератор', 'администратор', 'поддержка'];
var NF_CJK = ['傻逼', '傻比', '煞笔', '沙比', '妈的', '他妈', '你妈', '操你', '草你', '肏', '鸡巴', '婊子', '狗屎', '去死', '强奸', '共匪', '希特勒', '纳粹', '色情', '做爱', '约炮', '微信'];
function nfPrep(list, fn) { var o = []; for (var i = 0; i < list.length; i++) o.push(fn(list[i])); return o; }
var NF_P = { latSub: nfPrep(NF_LAT_SUB, nfLatin), latWhole: nfPrep(NF_LAT_WHOLE, nfLatin), cyrSub: nfPrep(NF_CYR_SUB, nfCyr), cyrWhole: nfPrep(NF_CYR_WHOLE, nfCyr) };
function nfHasLetter(s) {
  for (var i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    if (c.toLowerCase() !== c.toUpperCase() || /[぀-ヿ㐀-鿿가-힯]/.test(c)) return true;
  }
  return false;
}
function nameProblem(name) {
  var raw = String(name || '').trim();
  if (!raw) return 'empty';
  var low = raw.toLowerCase();
  if (/@|https?:|www\.|t\.me|\.(com|net|org|ru|ua|io|me|gg|ly|xyz|info|biz|su|by|kz)(\b|$)/.test(low)) return 'contact';
  if ((low.match(/[0-9]/g) || []).length >= 6) return 'contact';
  if (!nfHasLetter(raw)) return 'empty';
  var flat = low.replace(/[\s\-_.,;:*\/\\()\[\]{}'"~`^&%#=?<>]+/g, '');
  var cjk = flat.replace(/[^㐀-鿿]/g, '');
  var i;
  for (i = 0; i < NF_CJK.length; i++) if (cjk.indexOf(NF_CJK[i]) >= 0) return 'bad';
  var L = nfLatin(flat), C = nfCyr(flat);
  for (i = 0; i < NF_P.latSub.length; i++) if (L.indexOf(NF_P.latSub[i]) >= 0) return 'bad';
  for (i = 0; i < NF_P.cyrSub.length; i++) if (C.indexOf(NF_P.cyrSub[i]) >= 0) return 'bad';
  var tokens = low.split(/[\s\-_.,;:*\/\\()\[\]{}'"~`^&%#=?<>]+/);
  for (i = 0; i < tokens.length; i++) {
    if (!tokens[i]) continue;
    if (NF_P.latWhole.indexOf(nfLatin(tokens[i])) >= 0 || NF_P.cyrWhole.indexOf(nfCyr(tokens[i])) >= 0) return 'bad';
  }
  return '';
}
// </namefilter>

function props_() { return PropertiesService.getScriptProperties(); }

function sheet_() {
  var p = props_();
  var ssId = p.getProperty('SSID');
  var ss;
  if (ssId) {
    ss = SpreadsheetApp.openById(ssId);
  } else {
    ss = SpreadsheetApp.create('От диплома до миллиарда: рейтинг');
    p.setProperty('SSID', ss.getId());
  }
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName(SHEET_NAME);
    sh.getRange(1, 1, 1, 7).setValues([HEAD.slice(0, 7)]);
    sh.setFrozenRows(1);
    sh.getRange('B:B').setNumberFormat('@');
  }
  if (p.getProperty('HEAD_V') !== HEAD_V) migrate_(ss, sh);
  return sh;
}

// Первая настройка и обновление структуры: заголовки, ссылки на игроков, даты, листы reports и stats
function migrate_(ss, sh) {
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  sh.setFrozenRows(1);
  var n = sh.getLastRow() - 1;
  if (n >= 1) {
    var v = sh.getRange(2, 1, n, HEAD.length).getValues();
    for (var i = 0; i < n; i++) {
      var r = v[i];
      if (!r[13]) r[13] = ref_(String(r[0]));
      if (!r[10]) r[10] = r[5];
      r[7] = Number(r[7]) || 0;
      r[8] = fmtTime_(r[7]);
      r[9] = Number(r[9]) || 0;
      r[11] = Number(r[11]) || 0;
    }
    sh.getRange(2, 1, n, HEAD.length).setValues(v);
  }
  sh.getRange('F:F').setNumberFormat('dd.MM.yyyy HH:mm');
  sh.getRange('K:K').setNumberFormat('dd.MM.yyyy HH:mm');
  reportsSheet_(ss);
  eventsSheet_(ss);
  statsSheet_(ss);
  funnelSheet_(ss);
  props_().setProperty('HEAD_V', HEAD_V);
}

function reportsSheet_(ss) {
  ss = ss || SpreadsheetApp.openById(props_().getProperty('SSID'));
  var rs = ss.getSheetByName('reports');
  if (!rs) {
    rs = ss.insertSheet('reports');
    rs.getRange(1, 1, 1, 3).setValues([['time', 'ref', 'reporter']]);
    rs.setFrozenRows(1);
    rs.getRange('A:A').setNumberFormat('dd.MM.yyyy HH:mm');
  }
  return rs;
}

function statsSheet_(ss) {
  var st = ss.getSheetByName('stats') || ss.insertSheet('stats');
  var P = 'players!';
  var rows = [
    ['Показатель', 'Значение'],
    ['Игроков в таблице', '=COUNTA(' + P + 'A2:A)'],
    ['Скрыто', '=COUNTIF(' + P + 'G2:G,TRUE)'],
    ['Новых за 24 часа', '=COUNTIF(' + P + 'K2:K,">"&(NOW()-1))'],
    ['Новых за 7 дней', '=COUNTIF(' + P + 'K2:K,">"&(NOW()-7))'],
    ['Играли за 24 часа', '=COUNTIF(' + P + 'F2:F,">"&(NOW()-1))'],
    ['Играли за 7 дней', '=COUNTIF(' + P + 'F2:F,">"&(NOW()-7))'],
    ['Общее время в игре, часов', '=IFERROR(ROUND(SUM(' + P + 'H2:H)/3600,1),0)'],
    ['Среднее время на игрока, минут', '=IFERROR(ROUND(AVERAGE(' + P + 'H2:H)/60,1),0)'],
    ['Медианное время на игрока, минут', '=IFERROR(ROUND(MEDIAN(' + P + 'H2:H)/60,1),0)'],
    ['Дольше всех играет, часов', '=IFERROR(ROUND(MAX(' + P + 'H2:H)/3600,1),0)'],
    ['Среднее число запусков игры', '=IFERROR(ROUND(AVERAGE(' + P + 'J2:J),1),0)'],
    ['Средний день игры', '=IFERROR(ROUND(AVERAGE(' + P + 'D2:D),1),0)'],
    ['Дошли до €1 млн', '=COUNTIF(' + P + 'E2:E,">0")'],
    ['С жалобами', '=COUNTIF(' + P + 'L2:L,">0")'],
    ['Помечены «быстро»', '=COUNTIF(' + P + 'M2:M,"быстро")']
  ];
  // В таблицах с русской, украинской и др. локалью аргументы разделяются «;», а не «,»
  var semi = false;
  for (var i = 0; i < rows.length; i++) {
    st.getRange(i + 1, 1).setValue(rows[i][0]);
    if (i === 0) { st.getRange(1, 2).setValue(rows[i][1]); continue; }
    var f = rows[i][1];
    var cell = st.getRange(i + 1, 2);
    cell.setFormula(semi ? f.replace(/,/g, ';') : f);
    if (!semi) SpreadsheetApp.flush();
    if (!semi && String(cell.getDisplayValue()).indexOf('#ERROR') === 0) {
      semi = true;
      cell.setFormula(f.replace(/,/g, ';'));
    }
  }
  st.getRange(1, 1, 1, 2).setFontWeight('bold');
  st.setColumnWidth(1, 300);
  st.setColumnWidth(2, 120);
  return st;
}

function eventsSheet_(ss) {
  ss = ss || SpreadsheetApp.openById(props_().getProperty('SSID'));
  var es = ss.getSheetByName('events');
  if (!es) {
    es = ss.insertSheet('events');
    es.getRange(1, 1, 1, EV_HEAD.length).setValues([EV_HEAD]);
    es.setFrozenRows(1);
    es.getRange('A:A').setNumberFormat('dd.MM.yyyy HH:mm');
  }
  return es;
}

// Воронка и удержание: считается формулами по листам events и players
function funnelSheet_(ss) {
  var fs = ss.getSheetByName('funnel') || ss.insertSheet('funnel');
  var E = 'events!';
  var cnt = function (ev) { return 'COUNTIF(' + E + 'C2:C,"' + ev + '")'; };
  var pct = function (ev) { return '=IFERROR(ROUND(' + cnt(ev) + '/' + cnt('start') + '*100,1),"")'; };
  var rows = [
    ['Событие', 'Игроков', '% от установок (start)'],
    ['Установили (первый запуск)', '=' + cnt('start'), ''],
    ['Вернулись на 1-й день (D1)', '=' + cnt('d1'), pct('d1')],
    ['Вернулись на 2-й день (D2)', '=' + cnt('d2'), pct('d2')],
    ['Вернулись на 3-й день (D3)', '=' + cnt('d3'), pct('d3')],
    ['Вернулись на 5-й день (D5)', '=' + cnt('d5'), pct('d5')],
    ['Вернулись на 7-й день (D7)', '=' + cnt('d7'), pct('d7')],
    ['Вернулись на 14-й день (D14)', '=' + cnt('d14'), pct('d14')],
    ['Вернулись на 30-й день (D30)', '=' + cnt('d30'), pct('d30')],
    ['Дошли до игрового дня 10', '=' + cnt('day_10'), pct('day_10')],
    ['Дошли до игрового дня 30', '=' + cnt('day_30'), pct('day_30')],
    ['Дошли до игрового дня 100', '=' + cnt('day_100'), pct('day_100')],
    ['Дошли до игрового дня 365', '=' + cnt('day_365'), pct('day_365')],
    ['Дошли до игрового дня 1000', '=' + cnt('day_1000'), pct('day_1000')],
    ['Капитал €10 тыс.', '=' + cnt('net_10k'), pct('net_10k')],
    ['Капитал €100 тыс.', '=' + cnt('net_100k'), pct('net_100k')],
    ['Капитал €1 млн', '=' + cnt('net_1m'), pct('net_1m')],
    ['Капитал €10 млн', '=' + cnt('net_10m'), pct('net_10m')],
    ['Капитал €100 млн', '=' + cnt('net_100m'), pct('net_100m')],
    ['Капитал €1 млрд', '=' + cnt('net_1b'), pct('net_1b')],
    ['Показана просьба об оценке', '=' + cnt('review_prompt'), pct('review_prompt')]
  ];
  var semi = false;
  for (var i = 0; i < rows.length; i++) {
    fs.getRange(i + 1, 1).setValue(rows[i][0]);
    if (i === 0) { fs.getRange(1, 2).setValue(rows[i][1]); fs.getRange(1, 3).setValue(rows[i][2]); continue; }
    for (var c = 1; c <= 2; c++) {
      var f = rows[i][c];
      if (!f) continue;
      var cell = fs.getRange(i + 1, c + 1);
      cell.setFormula(semi ? f.replace(/,/g, ';') : f);
      if (!semi) SpreadsheetApp.flush();
      if (!semi && String(cell.getDisplayValue()).indexOf('#ERROR') === 0) {
        semi = true;
        cell.setFormula(f.replace(/,/g, ';'));
      }
    }
  }
  fs.getRange(1, 1, 1, 3).setFontWeight('bold');
  fs.setColumnWidth(1, 300);
  fs.setColumnWidth(2, 100);
  fs.setColumnWidth(3, 180);
  return fs;
}

// Анонимное событие воронки. Один раз на игрока и тип события (повтор из-за сети не пишется дважды)
function event_(q) {
  var id = String(q.id || '');
  var ev = String(q.ev || '');
  if (!/^[a-z0-9]{8,40}$/.test(id)) return { ok: false, error: 'id' };
  if (!EV_OK.test(ev)) return { ok: false, error: 'event' };
  var cache = CacheService.getScriptCache();
  var kd = 'evd_' + id + '_' + ev;
  if (cache.get(kd)) return { ok: true, ev: 1 };
  var kr = 'evr_' + id;
  var n = Number(cache.get(kr) || 0);
  if (n >= 30) return { ok: false, error: 'rate' };
  cache.put(kr, String(n + 1), 60);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet_(); // при необходимости обновит структуру (листы events и funnel)
    var es = eventsSheet_();
    var ref = ref_(id);
    var last = es.getLastRow();
    if (last - 1 >= EV_MAX) return { ok: false, error: 'full' };
    // защита от повторов после перезапуска кэша: ищем это событие этого игрока среди его строк
    var hit = es.getRange('B2:B').createTextFinder(ref).matchEntireCell(true).findAll();
    for (var i = 0; i < hit.length; i++) {
      if (String(es.getRange(hit[i].getRow(), 3).getValue()) === ev) { cache.put(kd, '1', 21600); return { ok: true, ev: 1 }; }
    }
    var clip = function (v, m) { return String(v || '').replace(/[^A-Za-z0-9._\-]/g, '').slice(0, m); };
    es.appendRow([new Date(), ref, ev, clamp_(q.day, 0, 5000), clamp_(q.net, 0, 1e15), clip(q.plat, 12), clip(q.ver, 12), clip(q.lang, 8)]);
    cache.put(kd, '1', 21600);
    return { ok: true, ev: 1 };
  } finally {
    lock.releaseLock();
  }
}

function setup() {
  var ss = sheet_().getParent();
  statsSheet_(ss); // пересоздаёт формулы на листе stats
  funnelSheet_(ss); // и на листе funnel
  Logger.log(ss.getUrl());
}

// Проверить все ники по фильтру и скрыть недопустимые (запуск вручную из редактора)
function reviewNames() {
  var sh = sheet_();
  var rows = readRows_(sh);
  var hidden = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (!r.hidden && nameProblem(r.name)) {
      sh.getRange(r.row, 7).setValue(true);
      sh.getRange(r.row, 13).setValue('ник');
      hidden++;
    }
  }
  CacheService.getScriptCache().remove('top2');
  Logger.log('Скрыто ников: ' + hidden);
}

function ref_(id) {
  var p = props_();
  var salt = p.getProperty('SALT');
  if (!salt) { salt = Utilities.getUuid(); p.setProperty('SALT', salt); }
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, id + salt);
  var s = '';
  for (var i = 0; i < d.length; i++) s += ('0' + (d[i] & 255).toString(16)).slice(-2);
  return s.slice(0, 10);
}

function fmtTime_(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h + ':' + (m < 10 ? '0' : '') + m;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var q = (e && e.parameter) || {};
  try {
    if (q.action === 'submit') return json_(submit_(q));
    if (q.action === 'report') return json_(report_(q));
    if (q.action === 'remove') return json_(remove_(q));
    if (q.action === 'event') return json_(event_(q));
    return json_(top_(q));
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

// Правдоподобный максимум капитала (в центах) к дню day: защита от откровенных подделок
function cap_(day) {
  return Math.min(999e15 * 100, 3000 * 100 * Math.exp(day / 13)); // жёсткий потолок €999 квадрлн (раньше был €2 млрд, потом €10 трлн, потом €999 трлн: у топовых игроков рейтинг «замирал»)
}

function cleanName_(s) {
  s = String(s || '').replace(/[\u0000-\u001f\u007f<>\\"]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^[=+\-@']+/, '').trim();
  return s.slice(0, 16);
}

function clamp_(v, lo, hi) { v = Math.round(Number(v) || 0); return Math.max(lo, Math.min(hi, v)); }

function readRows_(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var v = sh.getRange(2, 1, n, HEAD.length).getValues();
  return v.map(function (r, i) {
    return {
      row: i + 2, id: String(r[0]), name: String(r[1]), net: Number(r[2]) || 0, day: Number(r[3]) || 0, m1: Number(r[4]) || 0,
      updated: r[5] instanceof Date ? r[5].getTime() : 0,
      hidden: r[6] === true || String(r[6]).toUpperCase() === 'TRUE',
      sec: Number(r[7]) || 0, ses: Number(r[9]) || 0, flag: String(r[12] || ''), ref: String(r[13] || '')
    };
  });
}

function submit_(q) {
  var id = String(q.id || '');
  if (!/^[a-z0-9]{8,40}$/.test(id)) return { ok: false, error: 'id' };
  var name = cleanName_(q.name);
  if (!name || nameProblem(name)) return { ok: false, error: 'name' };
  var net = Math.round(Number(q.net));
  var day = Math.round(Number(q.day));
  var m1 = Math.round(Number(q.m1) || 0);
  if (!isFinite(net) || !isFinite(day) || day < 1 || day > 5000 || net < -1e12) return { ok: false, error: 'range' };
  if (net > cap_(day)) return { ok: false, error: 'implausible' };
  if (m1 > 0 && (m1 > day || cap_(m1) < MILLION)) m1 = 0;
  var sec = clamp_(q.sec, 0, 1e7);
  var ses = clamp_(q.ses, 0, 1e6);
  var cache = CacheService.getScriptCache();
  if (cache.get('rl_' + id)) return { ok: false, error: 'rate' };
  cache.put('rl_' + id, '1', 8);
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    var rows = readRows_(sh);
    var mine = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) { mine = rows[i]; break; }
    var now = new Date();
    if (mine) {
      var bestNet = mine.net, bestDay = mine.day;
      if (net > mine.net) { bestNet = net; bestDay = day; }
      var bestM1 = mine.m1 > 0 ? (m1 > 0 ? Math.min(mine.m1, m1) : mine.m1) : m1;
      // Время только растёт и не быстрее реального: прирост не больше, чем прошло с прошлой отправки (плюс запас)
      var maxInc = mine.sec > 0 && mine.updated ? (now.getTime() - mine.updated) / 1000 + 900 : 7 * 86400;
      var newSec = Math.max(mine.sec, Math.min(sec, mine.sec + maxInc));
      var newSes = Math.max(mine.ses, Math.min(ses, mine.ses + 50));
      sh.getRange(mine.row, 2, 1, 5).setValues([[name, bestNet, bestDay, bestM1, now]]);
      sh.getRange(mine.row, 8, 1, 3).setValues([[newSec, fmtTime_(newSec), newSes]]);
      if (mine.flag !== 'ok' && mine.flag !== 'жалобы' && mine.flag !== 'ник') {
        sh.getRange(mine.row, 13).setValue(bestDay > 100 && newSec < bestDay * 3 ? 'быстро' : '');
      }
    } else {
      if (rows.length >= MAX_ROWS) return { ok: false, error: 'full' };
      var cnt = Number(cache.get('newrows') || 0);
      if (cnt >= 40) return { ok: false, error: 'busy' };
      cache.put('newrows', String(cnt + 1), 60);
      var s0 = Math.min(sec, 2 * 86400);
      sh.appendRow([id, name, net, day, m1, now, false, s0, fmtTime_(s0), ses, now, 0, day > 100 && s0 < day * 3 ? 'быстро' : '', ref_(id)]);
    }
    cache.remove('top2');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// Жалоба на ник: только от игрока, который уже есть в таблице; не больше REPORT_DAILY в сутки; REPORT_HIDE разных жалоб скрывают ник
function report_(q) {
  var id = String(q.id || '');
  var ref = String(q.ref || '');
  if (!/^[a-z0-9]{8,40}$/.test(id) || !/^[a-f0-9]{10}$/.test(ref)) return { ok: false, error: 'id' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    var rows = readRows_(sh);
    var me = null, target = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === id) me = rows[i];
      if (rows[i].ref === ref) target = rows[i];
    }
    if (!me || me.hidden) return { ok: false, error: 'member' };
    if (!target || target.id === id) return { ok: true };
    var rs = reportsSheet_();
    var n = rs.getLastRow() - 1;
    var rv = n > 0 ? rs.getRange(2, 1, n, 3).getValues() : [];
    var since = Date.now() - 86400000;
    var today = 0, reporters = {};
    for (var k = 0; k < rv.length; k++) {
      var t = rv[k][0] instanceof Date ? rv[k][0].getTime() : 0;
      if (String(rv[k][2]) === id) {
        if (String(rv[k][1]) === ref) return { ok: true }; // уже жаловался на этого игрока
        if (t > since) today++;
      }
      if (String(rv[k][1]) === ref) reporters[String(rv[k][2])] = true;
    }
    if (today >= REPORT_DAILY) return { ok: false, error: 'limit' };
    rs.appendRow([new Date(), ref, id]);
    reporters[id] = true;
    var count = Object.keys(reporters).length;
    sh.getRange(target.row, 12).setValue(count);
    if (count >= REPORT_HIDE && target.flag !== 'ok' && !target.hidden) {
      sh.getRange(target.row, 7).setValue(true);
      sh.getRange(target.row, 13).setValue('жалобы');
      CacheService.getScriptCache().remove('top2');
    }
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function remove_(q) {
  var id = String(q.id || '');
  if (!/^[a-z0-9]{8,40}$/.test(id)) return { ok: false, error: 'id' };
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    var rows = readRows_(sh);
    for (var i = 0; i < rows.length; i++) {
      // скрытую модератором запись не удаляем: иначе «Не участвовать» и «Участвовать» снимали бы скрытие
      if (rows[i].id === id) { if (!rows[i].hidden) sh.deleteRow(rows[i].row); break; }
    }
    // события воронки этого игрока тоже удаляются («Не участвовать» = и рейтинг, и аналитика)
    var es = eventsSheet_();
    var ref = ref_(id);
    var found = es.getRange('B2:B').createTextFinder(ref).matchEntireCell(true).findAll();
    for (var k = found.length - 1; k >= 0; k--) es.deleteRow(found[k].getRow());
    CacheService.getScriptCache().remove('top2');
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// Первые n записей отсортированного списка с допустимыми никами
function takeTop_(sorted, n, pick) {
  var out = [];
  for (var i = 0; i < sorted.length && out.length < n; i++) {
    if (nameProblem(sorted[i].name)) continue;
    out.push(pick(sorted[i]));
  }
  return out;
}

function top_(q) {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('top2');
  var data;
  if (cached) {
    data = JSON.parse(cached);
  } else {
    var rows = readRows_(sheet_()).filter(function (r) { return !r.hidden && r.name; });
    var byNet = rows.slice().sort(function (a, b) { return b.net - a.net; });
    var fast = rows.filter(function (r) { return r.m1 > 0; }).sort(function (a, b) { return a.m1 - b.m1; });
    data = {
      total: rows.length,
      nets: byNet.map(function (r) { return r.net; }),
      top: takeTop_(byNet, TOP_N, function (r) { return { id: r.id, ref: r.ref, name: r.name, net: r.net, day: r.day }; }),
      fast: takeTop_(fast, TOP_N, function (r) { return { id: r.id, ref: r.ref, name: r.name, m1: r.m1 }; })
    };
    try { cache.put('top2', JSON.stringify(data), 60); } catch (err) { /* слишком большой для кэша: не страшно */ }
  }
  var id = String((q && q.id) || '');
  var me = null;
  if (id) {
    var mine = readRows_(sheet_()).filter(function (r) { return r.id === id && !r.hidden; })[0];
    if (mine) {
      var rank = 1;
      for (var i = 0; i < data.nets.length; i++) if (data.nets[i] > mine.net) rank++;
      me = { rank: rank, net: mine.net, day: mine.day, m1: mine.m1 };
    }
  }
  function strip(list) {
    return list.map(function (r) {
      var o = {}; for (var k in r) if (k !== 'id') o[k] = r[k];
      if (id && r.id === id) o.you = true;
      return o;
    });
  }
  return { ok: true, total: data.total, top: strip(data.top), fast: strip(data.fast), me: me };
}
