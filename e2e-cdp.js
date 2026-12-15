const http = require('http');
const WebSocket = require('ws');
const getJson = (u) => new Promise((res) => { http.get(u, (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => res(d)); }).on('error', (e) => res('ошибка: ' + e.message)); });
// Общий модуль для Android-тестов. Android WebView не отдаёт страницы через puppeteer (видна только цель "browser"), поэтому подключаемся к странице напрямую
// по DevTools-протоколу и реализуем только те методы Page, которые нужны тесту.
class CdpPage {
  constructor(wsUrl, pageUrl) { this.wsUrl = wsUrl; this._url = pageUrl; this.id = 0; this.cb = new Map(); this.h = { pageerror: [], console: [] }; this.waiters = []; }
  async open() {
    this.ws = new WebSocket(this.wsUrl, { perMessageDeflate: false });
    this.closed = false; const ws = this.ws;
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    ws.on('message', (raw) => this._msg(JSON.parse(raw.toString())));
    ws.on('close', (code) => { if (ws !== this.ws) return; this.closed = true; this.dead = true; if (!this.quiet) console.log('   (связь с WebView закрыта, код ' + code + ')'); for (const c of this.cb.values()) c.rej(new Error('ws closed during ' + c.method)); this.cb.clear(); });
    await this._send('Page.enable'); await this._send('Runtime.enable');
  }
  async reopen() {
    for (let i = 0; i < 40; i++) {
      try { const pg = JSON.parse(await getJson('http://127.0.0.1:9222/json')).find((x) => x.type === 'page' && /localhost/.test(x.url)); if (pg) { this.wsUrl = pg.webSocketDebuggerUrl; await this.open(); this.dead = false; if (!this.quiet) console.log('   (связь с WebView восстановлена)'); return; } } catch (e) { /* ждём */ }
      await wait(1000);
    }
    let seen = ''; try { seen = JSON.stringify(JSON.parse(await getJson('http://127.0.0.1:9222/json')).map((x) => ({ type: x.type, url: x.url }))); } catch (e) { seen = 'нет ответа /json: ' + e.message; }
    throw new Error('не удалось восстановить связь с WebView; цели DevTools: ' + seen);
  }
  _send(method, params) { return new Promise((res, rej) => { const id = ++this.id; this.cb.set(id, { res, rej, method }); this.ws.send(JSON.stringify({ id, method, params: params || {} })); }); }
  async send(method, params) {
    for (let attempt = 0; ; attempt++) {
      if (this.closed) await this.reopen();
      try { return await this._send(method, params); } catch (e) { if (/ws closed/.test(e.message) && attempt < 3) { await wait(500); continue; } throw e; }
    }
  }
  _msg(m) {
    if (m.id) { const c = this.cb.get(m.id); if (!c) return; this.cb.delete(m.id); if (m.error) c.rej(new Error(c.method + ': ' + m.error.message)); else c.res(m.result); return; }
    if (m.method === 'Page.loadEventFired') { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
    else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) this._url = m.params.frame.url;
    else if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; const e = { message: (d.exception && (d.exception.description || d.exception.value)) || d.text }; this.h.pageerror.forEach((f) => f(e)); }
    else if (m.method === 'Runtime.consoleAPICalled') {
      const p = m.params; const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || ''))).join(' ');
      const fr = ((p.stackTrace || {}).callFrames || [])[0] || {};
      const msg = { type: () => p.type, text: () => text, location: () => ({ url: fr.url || '' }) };
      this.h.console.forEach((f) => f(msg));
    }
  }
  on(ev, f) { (this.h[ev] = this.h[ev] || []).push(f); }
  url() { return this._url; }
  _loaded() { return new Promise((res) => { const t = setTimeout(res, 15000); this.waiters.push(() => { clearTimeout(t); res(); }); }); }
  async goto(u) { const l = this._loaded(); await this.send('Page.navigate', { url: u }); await l; await wait(100); }
  async reload() { const l = this._loaded(); await this.send('Page.reload'); await l; await wait(100); }
  async evaluate(fn, ...args) {
    const expr = '(' + fn.toString() + ').apply(null, ' + JSON.stringify(args.map((x) => (x === undefined ? null : x))) + ')';
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  }
  async click(sel) {
    const pt = await this.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
    if (!pt) throw new Error('нет элемента ' + sel);
    const o = { x: pt.x, y: pt.y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseMoved' }, o));
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mousePressed' }, o));
    await this.send('Input.dispatchMouseEvent', Object.assign({ type: 'mouseReleased' }, o));
  }
  async type(sel, text) {
    await this.evaluate((s) => { const e = document.querySelector(s); e.focus(); }, sel);
    await this.send('Input.insertText', { text });
  }
  close() { this.quiet = true; try { this.ws.close(); } catch (e) { /* уже закрыт */ } }
}

CdpPage.prototype.screenshot = async function (file) {
  const r = await this.send('Page.captureScreenshot', { format: 'png' });
  require('fs').writeFileSync(file, Buffer.from(r.data, 'base64'));
};
// настоящее касание через сенсорный конвейер WebView
CdpPage.prototype.touchTapSel = async function (sel) {
  const pt = await this.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  if (!pt) throw new Error('нет элемента ' + sel);
  await wait(150);
  const pt2 = await this.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
  pt.x = pt2.x; pt.y = pt2.y;
  await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] });
  await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function attach(match) {
  let pg = null;
  for (let i = 0; i < 40 && !pg; i++) {
    try { pg = JSON.parse(await getJson('http://127.0.0.1:9222/json')).find((x) => x.type === 'page' && (match || /localhost/).test(x.url)) || null; } catch (e) { pg = null; }
    if (!pg) await wait(1000);
  }
  if (!pg) throw new Error('страница приложения не найдена в WebView');
  const p = new CdpPage(pg.webSocketDebuggerUrl, pg.url);
  await p.open();
  return p;
}
module.exports = { CdpPage, getJson, wait, attach };
