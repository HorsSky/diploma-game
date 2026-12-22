#!/usr/bin/env node
// Управление версией в App Store Connect через официальный API (без зависимостей).
// Читает release/asc.json. Режимы (поле "mode"):
//   status  — только чтение: показать версии, состояние проверки, сборки (по умолчанию, ничего не меняет)
//   prepare — создать/найти версию, заполнить «Что нового», привязать сборку (в проверку НЕ отправляет)
//   submit  — то же, что prepare, и затем отправить версию на проверку Apple
//   release — изменить способ выпуска версии (releaseType: AFTER_APPROVAL — сразу после проверки, MANUAL — вручную)
//   primary — только сменить основной язык приложения на primaryLocale (версию и тексты не трогает)
// Ключ берётся из переменных окружения ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (секреты GitHub), в лог не печатается.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BASE = process.env.ASC_API_BASE || 'https://api.appstoreconnect.apple.com';
const CONFIG = process.env.ASC_CONFIG || path.join(__dirname, '..', 'release', 'asc.json');

const b64u = (b) => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

function loadKey(raw) {
  let k = String(raw || '').trim();
  if (!k) throw new Error('Не задан ASC_KEY_P8');
  if (!k.includes('BEGIN')) {
    try { const d = Buffer.from(k, 'base64').toString('utf8'); if (d.includes('BEGIN')) k = d; } catch (e) { /* не base64 */ }
  }
  if (!k.includes('BEGIN')) k = '-----BEGIN PRIVATE KEY-----\n' + k.replace(/\s+/g, '').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
  return crypto.createPrivateKey(k.replace(/\\n/g, '\n'));
}

let token = null, tokenAt = 0;
function jwt() {
  if (token && Date.now() - tokenAt < 10 * 60 * 1000) return token;
  const key = loadKey(process.env.ASC_KEY_P8);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: process.env.ASC_KEY_ID, typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ iss: process.env.ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key, dsaEncoding: 'ieee-p1363' });
  token = head + '.' + body + '.' + b64u(sig); tokenAt = Date.now();
  return token;
}

async function api(method, url, body) {
  const res = await fetch(url.startsWith('http') ? url : BASE + url, {
    method,
    headers: { Authorization: 'Bearer ' + jwt(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { /* пусто */ }
  if (!res.ok) {
    const errs = ((json && json.errors) || []).map((e) => `${e.code || ''}: ${e.title || ''} — ${e.detail || ''}`).join('\n   ');
    const err = new Error(`${method} ${url.replace(/\?.*/, '')} → HTTP ${res.status}\n   ${errs}`);
    err.status = res.status; throw err;
  }
  return json;
}
const get = (u) => api('GET', u);
const q = (o) => Object.entries(o).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');

const log = (...a) => console.log(...a);

async function findApp(bundleId) {
  const r = await get('/v1/apps?' + q({ 'filter[bundleId]': bundleId }));
  if (!r.data.length) throw new Error('Приложение с bundle ID ' + bundleId + ' не найдено (проверьте роль ключа)');
  return r.data[0];
}

async function versions(appId) {
  const r = await get(`/v1/apps/${appId}/appStoreVersions?` + q({ 'filter[platform]': 'IOS', limit: 10, include: 'build' }));
  const builds = {};
  for (const i of r.included || []) if (i.type === 'builds') builds[i.id] = i;
  return r.data.map((v) => ({ id: v.id, version: v.attributes.versionString, state: v.attributes.appVersionState || v.attributes.appStoreState, release: v.attributes.releaseType, build: v.relationships.build && v.relationships.build.data ? builds[v.relationships.build.data.id] : null }));
}

async function buildsFor(appId, version) {
  const r = await get('/v1/builds?' + q({ 'filter[app]': appId, 'filter[preReleaseVersion.version]': version, sort: '-uploadedDate', limit: 20 }));
  return r.data.map((b) => ({ id: b.id, number: b.attributes.version, state: b.attributes.processingState, expired: b.attributes.expired, uploaded: b.attributes.uploadedDate }));
}

async function localizations(versionId) {
  const r = await get(`/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations?limit=50`);
  const out = [];
  for (const l of r.data) {
    let sets = '?';
    try { sets = (await get(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?limit=50`)).data.length; } catch (e) { /* нет доступа */ }
    out.push({ id: l.id, locale: l.attributes.locale, whatsNew: l.attributes.whatsNew || '', screenshotSets: sets, hasDescription: !!l.attributes.description });
  }
  return out;
}


// ---------- Локализации карточки (название, описание, ключевые слова, скриншоты) ----------
const ROOT = path.join(__dirname, '..');
const MIME_OK = /\.(jpe?g|png)$/i;

// Размер JPEG/PNG без сторонних библиотек
function imageSize(file) {
  const b = fs.readFileSync(file);
  if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error('Не удалось определить размер ' + file);
}

// Файлы скриншотов нужного размера для языка-источника: store/screenshots/<lang>/(iphone-WxH/)iphone-N.jpg или ipad-N.jpg
function localShots(lang, w, h) {
  const base = path.join(ROOT, 'store', 'screenshots', lang);
  const dirs = [path.join(base, `iphone-${w}x${h}`), base];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    const files = fs.readdirSync(d).filter((f) => /^(iphone|ipad)-\d+\.(jpe?g|png)$/i.test(f)).sort((a, c) => parseInt(a.match(/\d+/)[0], 10) - parseInt(c.match(/\d+/)[0], 10));
    const ok = files.map((f) => path.join(d, f)).filter((f) => { const z = imageSize(f); return z.w === w && z.h === h; });
    if (ok.length) return ok;
  }
  return [];
}

async function listSets(locId) {
  const sets = (await get(`/v1/appStoreVersionLocalizations/${locId}/appScreenshotSets?limit=50`)).data;
  const out = [];
  for (const s of sets) {
    const shots = (await get(`/v1/appScreenshotSets/${s.id}/appScreenshots?limit=20`)).data;
    const a = shots[0] && shots[0].attributes.imageAsset;
    out.push({ id: s.id, type: s.attributes.screenshotDisplayType, count: shots.length, w: a && a.width, h: a && a.height });
  }
  return out;
}

async function uploadShot(setId, file) {
  const buf = fs.readFileSync(file);
  const r = await api('POST', '/v1/appScreenshots', { data: { type: 'appScreenshots', attributes: { fileName: path.basename(file), fileSize: buf.length }, relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: setId } } } } });
  const id = r.data.id;
  for (const op of r.data.attributes.uploadOperations || []) {
    const headers = {}; for (const h of op.requestHeaders || []) headers[h.name] = h.value;
    const res = await fetch(op.url, { method: op.method, headers, body: buf.subarray(op.offset, op.offset + op.length) });
    if (!res.ok) throw new Error('Загрузка части файла ' + path.basename(file) + ' → HTTP ' + res.status);
  }
  await api('PATCH', '/v1/appScreenshots/' + id, { data: { type: 'appScreenshots', id, attributes: { uploaded: true, sourceFileChecksum: crypto.createHash('md5').update(buf).digest('hex') } } });
  for (let i = 0; i < 30; i++) {
    const st = (await get('/v1/appScreenshots/' + id)).data.attributes.assetDeliveryState;
    if (st && st.state === 'COMPLETE') return;
    if (st && st.state === 'FAILED') throw new Error('Apple отклонил ' + path.basename(file) + ': ' + JSON.stringify(st.errors || []));
    await new Promise((ok) => setTimeout(ok, process.env.ASC_API_BASE ? 10 : 2000));
  }
  throw new Error('Скриншот ' + path.basename(file) + ' слишком долго обрабатывается');
}

// Копирует набор скриншотов (те же типы экранов и размеры, что у языка-образца) для нового языка
async function syncScreenshots(loc, locId, srcLang, sample) {
  const have = await listSets(locId);
  for (const s of sample) {
    const files = localShots(srcLang, s.w, s.h);
    if (!files.length) throw new Error(`Для ${loc} нет скриншотов ${s.w}×${s.h} (${s.type}) в store/screenshots/${srcLang}`);
    let set = have.find((x) => x.type === s.type);
    if (!set) {
      const r = await api('POST', '/v1/appScreenshotSets', { data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: s.type }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: locId } } } } });
      set = { id: r.data.id, count: 0 };
    }
    if (set.count) { log(`   ${loc}: ${s.type} — уже ${set.count} скриншотов, пропускаю`); continue; }
    for (const f of files.slice(0, 10)) await uploadShot(set.id, f);
    log(`   ${loc}: ${s.type} — загружено ${Math.min(files.length, 10)}`);
  }
}

async function editableAppInfo(appId) {
  const r = await get(`/v1/apps/${appId}/appInfos?limit=10`);
  const pick = r.data.find((i) => /PREPARE_FOR_SUBMISSION|DEVELOPER_REJECTED|REJECTED|WAITING_FOR_REVIEW/.test(i.attributes.appStoreState || i.attributes.state || '')) || r.data[0];
  if (!pick) throw new Error('Не найден appInfo');
  return pick;
}

async function syncLocales(app, v, cfg) {
  const locales = cfg.locales || [];
  if (!locales.length) return;
  const info = await editableAppInfo(app.id);
  const infoLocs = (await get(`/v1/appInfos/${info.id}/appInfoLocalizations?limit=50`)).data;
  let verLocs = (await get(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?limit=50`)).data;
  const sampleLang = cfg.sampleLocale || 'ru';
  const sampleLoc = verLocs.find((l) => l.attributes.locale === sampleLang);
  let sample = [];
  if (sampleLoc) sample = (await listSets(sampleLoc.id)).filter((s) => s.count && s.w && s.h);
  else log('Нет языка-образца ' + sampleLang + ': скриншоты пропускаю');
  for (const loc of locales) {
    const f = path.join(ROOT, 'release', 'listings', loc + '.json');
    if (!fs.existsSync(f)) throw new Error('Нет файла ' + f);
    const L = JSON.parse(fs.readFileSync(f, 'utf8'));
    log('\nЯзык ' + loc + ': ' + L.name);
    // название и подзаголовок (уровень приложения)
    const il = infoLocs.find((x) => x.attributes.locale === loc);
    const ia = { name: L.name, subtitle: L.subtitle, privacyPolicyUrl: L.privacyPolicyUrl };
    if (il) await api('PATCH', '/v1/appInfoLocalizations/' + il.id, { data: { type: 'appInfoLocalizations', id: il.id, attributes: ia } });
    else await api('POST', '/v1/appInfoLocalizations', { data: { type: 'appInfoLocalizations', attributes: { locale: loc, ...ia }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } } });
    // описание, ключевые слова, «что нового» (уровень версии)
    const va = { description: L.description, keywords: L.keywords, promotionalText: L.promotionalText, supportUrl: L.supportUrl, marketingUrl: L.marketingUrl || undefined, whatsNew: (cfg.whatsNew || {})[loc] || undefined };
    Object.keys(va).forEach((k) => va[k] === undefined && delete va[k]);
    let vl = verLocs.find((x) => x.attributes.locale === loc);
    if (!vl) { verLocs = (await get(`/v1/appStoreVersions/${v.id}/appStoreVersionLocalizations?limit=50`)).data; vl = verLocs.find((x) => x.attributes.locale === loc); }
    if (vl) await api('PATCH', '/v1/appStoreVersionLocalizations/' + vl.id, { data: { type: 'appStoreVersionLocalizations', id: vl.id, attributes: va } });
    else { vl = (await api('POST', '/v1/appStoreVersionLocalizations', { data: { type: 'appStoreVersionLocalizations', attributes: { locale: loc, ...va }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } } } } })).data; verLocs.push(vl); }
    log('   тексты загружены');
    const src = (cfg.screenshotSource || {})[loc] || loc;
    if (sample.length) await syncScreenshots(loc, vl.id, src, sample);
  }
}

async function status(app) {
  const vs = await versions(app.id);
  log(`Приложение: ${app.attributes.name} (${app.attributes.bundleId}), id ${app.id}, основной язык: ${app.attributes.primaryLocale}`);
  for (const v of vs) {
    log(`\nВерсия ${v.version}: ${v.state}, выпуск: ${v.release}, сборка: ${v.build ? v.build.attributes.version + ' (' + v.build.attributes.processingState + ')' : 'не выбрана'}`);
    for (const l of await localizations(v.id)) log(`   ${l.locale}: «что нового» ${l.whatsNew ? l.whatsNew.length + ' симв.' : 'пусто'}, наборов скриншотов: ${l.screenshotSets}, описание: ${l.hasDescription ? 'есть' : 'нет'}`);
  }
  try {
    const rs = await get(`/v1/apps/${app.id}/reviewSubmissions?` + q({ 'filter[platform]': 'IOS', limit: 5 }));
    log('\nОтправки на проверку:');
    for (const s of rs.data) log(`   ${s.id}: ${s.attributes.state}, ${s.attributes.submittedDate || 'не отправлена'}`);
  } catch (e) { log('\nОтправки на проверку: нет доступа (' + e.status + ')'); }
}

async function prepare(app, cfg) {
  const vs = await versions(app.id);
  let v = vs.find((x) => x.version === cfg.version);
  if (!v) {
    log('Создаю версию ' + cfg.version);
    const r = await api('POST', '/v1/appStoreVersions', { data: { type: 'appStoreVersions', attributes: { platform: 'IOS', versionString: cfg.version, releaseType: 'MANUAL' }, relationships: { app: { data: { type: 'apps', id: app.id } } } } });
    v = { id: r.data.id, version: cfg.version, state: r.data.attributes.appVersionState || r.data.attributes.appStoreState };
  } else log('Версия ' + cfg.version + ' уже есть: ' + v.state);
  const editable = /PREPARE_FOR_SUBMISSION|DEVELOPER_REJECTED|REJECTED|METADATA_REJECTED|INVALID_BINARY/.test(v.state || '');
  if (!editable) throw new Error('Версию в состоянии ' + v.state + ' править нельзя');

  // Новые языки карточки: тексты, название, скриншоты
  await syncLocales(app, v, cfg);

  // «Что нового» для остальных языков из конфига
  const have = await localizations(v.id);
  for (const [locale, text] of Object.entries(cfg.whatsNew || {})) {
    if ((cfg.locales || []).includes(locale)) continue;
    const l = have.find((x) => x.locale === locale);
    if (l) { await api('PATCH', '/v1/appStoreVersionLocalizations/' + l.id, { data: { type: 'appStoreVersionLocalizations', id: l.id, attributes: { whatsNew: text } } }); log('Обновил «что нового» для ' + locale); }
    else { await api('POST', '/v1/appStoreVersionLocalizations', { data: { type: 'appStoreVersionLocalizations', attributes: { locale, whatsNew: text }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } } } } }); log('Создал локализацию ' + locale + ' (описание и скриншоты для неё проверьте вручную)'); }
  }

  // Сборка: указанная в конфиге или самая свежая обработанная
  const bs = await buildsFor(app.id, cfg.version);
  const ok = bs.filter((b) => b.state === 'VALID' && !b.expired);
  const b = cfg.build ? ok.find((x) => String(x.number) === String(cfg.build)) : ok[0];
  if (!b) throw new Error('Нет подходящей обработанной сборки ' + cfg.version + (cfg.build ? ' (' + cfg.build + ')' : '') + '. Есть: ' + (bs.map((x) => x.number + ' ' + x.state).join(', ') || 'ничего'));
  await api('PATCH', `/v1/appStoreVersions/${v.id}/relationships/build`, { data: { type: 'builds', id: b.id } });
  log('Привязал сборку ' + b.number);
  return v;
}

async function submit(app, v) {
  const open = await get(`/v1/apps/${app.id}/reviewSubmissions?` + q({ 'filter[platform]': 'IOS', 'filter[state]': 'READY_FOR_REVIEW,UNRESOLVED_ISSUES', limit: 5 }));
  let sub = open.data[0];
  if (!sub) sub = (await api('POST', '/v1/reviewSubmissions', { data: { type: 'reviewSubmissions', attributes: { platform: 'IOS' }, relationships: { app: { data: { type: 'apps', id: app.id } } } } })).data;
  await api('POST', '/v1/reviewSubmissionItems', { data: { type: 'reviewSubmissionItems', relationships: { reviewSubmission: { data: { type: 'reviewSubmissions', id: sub.id } }, appStoreVersion: { data: { type: 'appStoreVersions', id: v.id } } } } });
  await api('PATCH', '/v1/reviewSubmissions/' + sub.id, { data: { type: 'reviewSubmissions', id: sub.id, attributes: { submitted: true } } });
  log('Версия отправлена на проверку Apple.');
}

(async () => {
  const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  for (const k of ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8']) if (!process.env[k]) throw new Error('Не задан секрет ' + k);
  const mode = cfg.mode || 'status';
  if (!['status', 'primary', 'release', 'prepare', 'submit'].includes(mode)) throw new Error('mode должен быть status, primary, release, prepare или submit');
  if (mode !== 'status' && mode !== 'primary' && mode !== 'release' && !/^\d+\.\d+(\.\d+)?$/.test(cfg.version || '')) throw new Error('Не задана version');
  if (mode === 'submit' && !['AFTER_APPROVAL', 'MANUAL'].includes(cfg.releaseType)) throw new Error('Перед отправкой нужно явно решить с владельцем, как выпускать версию, и указать releaseType: AFTER_APPROVAL (автоматически после проверки) или MANUAL (вручную)');
  if (mode === 'submit' && cfg.confirmSubmit !== cfg.version) throw new Error('Для отправки в поле confirmSubmit укажите ту же версию, что и в version (защита от случайной отправки)');
  const app = await findApp(cfg.bundleId || 'horsky.d2m');
  log('Режим: ' + mode);
  if (mode === 'primary') {
    if (!cfg.primaryLocale) throw new Error('Не задан primaryLocale');
    log('Основной язык сейчас: ' + app.attributes.primaryLocale + ' → ' + cfg.primaryLocale);
    if (app.attributes.primaryLocale !== cfg.primaryLocale) {
      await api('PATCH', '/v1/apps/' + app.id, { data: { type: 'apps', id: app.id, attributes: { primaryLocale: cfg.primaryLocale } } });
      log('Основной язык изменён на ' + cfg.primaryLocale);
    } else log('Уже установлен, ничего не меняю');
    return status(await findApp(cfg.bundleId || 'horsky.d2m'));
  }
  if (mode === 'release') {
    const t = cfg.releaseType;
    if (!['AFTER_APPROVAL', 'MANUAL'].includes(t)) throw new Error('releaseType должен быть AFTER_APPROVAL (автоматически после проверки) или MANUAL');
    const v = (await versions(app.id)).find((x) => x.version === cfg.version);
    if (!v) throw new Error('Версия ' + cfg.version + ' не найдена');
    log('Выпуск версии ' + v.version + ' сейчас: ' + v.release + ' → ' + t);
    if (v.release !== t) { await api('PATCH', '/v1/appStoreVersions/' + v.id, { data: { type: 'appStoreVersions', id: v.id, attributes: { releaseType: t } } }); log('Тип выпуска изменён на ' + t); }
    else log('Уже установлен');
    return status(app);
  }
  if (mode === 'status') return status(app);
  const v = await prepare(app, cfg);
  if (mode === 'submit') {
    if (v.release !== cfg.releaseType && v.attributes && v.attributes.releaseType !== cfg.releaseType) await api('PATCH', '/v1/appStoreVersions/' + v.id, { data: { type: 'appStoreVersions', id: v.id, attributes: { releaseType: cfg.releaseType } } });
    await submit(app, v);
  }
  await status(app);
})().catch((e) => { console.error('ОШИБКА: ' + e.message); process.exit(1); });
