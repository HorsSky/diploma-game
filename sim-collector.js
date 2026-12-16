// Приёмник результатов самопроверки из приложения в симуляторе: принимает POST /log и пишет строки в файл.
const http = require('http');
const fs = require('fs');
const file = process.argv[2] || 'collector.log';
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  let b = '';
  req.on('data', (c) => { b += c; });
  req.on('end', () => { fs.appendFileSync(file, b + '\n'); res.writeHead(200); res.end('ok'); });
}).listen(8787, '127.0.0.1');
