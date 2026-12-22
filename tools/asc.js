#!/usr/bin/env node
// Управление версией в App Store Connect через официальный API (без зависимостей).
// Читает release/asc.json. Режимы (поле "mode"):
//   status  — только чтение: показать версии, состояние проверки, сборки (по умолчанию, ничего не меняет)
//   prepare — создать/найти версию, заполнить «Что нового», привязать сборку (в проверку НЕ отправляет)
//   submit  — то же, что prepare, и затем отправить версию на проверку Apple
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

async function status(app) {
  const vs = await versions(app.id);
  log(`Приложение: ${app.attributes.name} (${app.attributes.bundleId}), id ${app.id}`);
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

  // «Что нового» для каждого языка из конфига
  const have = await localizations(v.id);
  for (const [locale, text] of Object.entries(cfg.whatsNew || {})) {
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
  if (!['status', 'prepare', 'submit'].includes(mode)) throw new Error('mode должен быть status, prepare или submit');
  if (mode !== 'status' && !/^\d+\.\d+(\.\d+)?$/.test(cfg.version || '')) throw new Error('Не задана version');
  if (mode === 'submit' && cfg.confirmSubmit !== cfg.version) throw new Error('Для отправки в поле confirmSubmit укажите ту же версию, что и в version (защита от случайной отправки)');
  const app = await findApp(cfg.bundleId || 'horsky.d2m');
  log('Режим: ' + mode);
  if (mode === 'status') return status(app);
  const v = await prepare(app, cfg);
  if (mode === 'submit') {
    await submit(app, v);
  }
  await status(app);
})().catch((e) => { console.error('ОШИБКА: ' + e.message); process.exit(1); });
