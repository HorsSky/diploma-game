/* Общее для запусков на WebKit (Playwright): статический сервер, профили устройств Apple, адаптер страницы. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { webkit, devices } = require('playwright');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const ROOT = __dirname;

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    }).listen(0, '127.0.0.1', () => resolve({ srv, base: 'http://127.0.0.1:' + srv.address().port }));
  });
}

// Профили: берём готовые от Playwright (размер экрана, масштаб, user-agent iOS, касания) и добавляем недостающие.
function profile(name) {
  if (name === 'iPad Pro 13') { // 13 дюймов: 1032×1376 pt
    const b = devices['iPad Pro 11'];
    return Object.assign({}, b, { viewport: { width: 1032, height: 1376 }, screen: { width: 1032, height: 1376 } });
  }
  if (name === 'iPad Pro 13 landscape') {
    const b = devices['iPad Pro 11 landscape'];
    return Object.assign({}, b, { viewport: { width: 1376, height: 1032 }, screen: { width: 1376, height: 1032 } });
  }
  if (devices[name]) return devices[name];
  throw new Error('нет профиля устройства: ' + name);
}

class PwPage {
  constructor(page) { this.page = page; }
  url() { return this.page.url(); }
  async goto(u) { await this.page.goto(u, { waitUntil: 'load' }); }
  async reload() { await this.page.reload({ waitUntil: 'load' }); }
  async evaluate(fn, ...args) {
    return this.page.evaluate(({ src, args: a }) => { const f = (0, eval)('(' + src + ')'); return f(...a); }, { src: fn.toString(), args });
  }
  async click(sel) { await this.page.click(sel); }
  async type(sel, text) { await this.page.fill(sel, text); }
  on(ev, cb) { this.page.on(ev, cb); }
  async close() { await this.page.close(); }
}

async function newContext(browser, base, name, extra) {
  const ctx = await browser.newContext(Object.assign({}, profile(name), { locale: 'ru-RU' }, extra || {}));
  // без интернета: игра должна жить и так; наружу не ходим
  await ctx.route((u) => !/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u.toString()), (r) => r.abort());
  return ctx;
}

module.exports = { webkit, devices, serve, profile, PwPage, newContext };
