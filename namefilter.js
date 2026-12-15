/*
 * Фильтр ников для рейтинга игроков: мат и оскорбления на русском, украинском, английском, испанском и китайском,
 * ссылки и контакты, служебные имена. Тот же блок между маркерами лежит в server/Code.gs и сверяется тестами.
 * Game.nameProblem(name) -> '' (можно) | 'empty' | 'contact' | 'bad'
 */
(function (root) {
  'use strict';
  const G = root.Game;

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

  G.nameProblem = nameProblem;
})(typeof window !== 'undefined' ? window : globalThis);
