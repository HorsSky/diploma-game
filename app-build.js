#!/usr/bin/env node
/*
 * Упаковка игры в приложение (Capacitor).
 *   node app-build.js www [--e2e] — копирует файлы игры (всё, что подключено в index.html) в папку www/
 *   node app-build.js assets   — готовит assets/ из app-icon-*.png и app-splash*.png (для @capacitor/assets)
 *   node app-build.js patch    — правит созданные проекты android/ и ios/ (настройки, которых нет в capacitor.config.json)
 * Обычный порядок (его же делает GitHub Actions): npm ci → www → cap add → assets → patch → cap sync → сборка.
 */
const fs = require('fs');
const path = require('path');

const root = __dirname;
const cmd = process.argv[2];

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }

function www() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const files = new Set(['index.html']);
  let m;
  const re = /<(?:script|link)\b[^>]*?\b(?:src|href)="([^"#?]+)"/g;
  while ((m = re.exec(html))) {
    if (/^(https?:)?\/\//.test(m[1])) continue;
    files.add(m[1]);
  }
  // словари языков подключает lang-boot.js через document.write, в index.html их нет
  fs.readdirSync(root).forEach((f) => { if (/^lang-[a-z]{2}\.js$/.test(f)) files.add(f); });
  const out = path.join(root, 'www');
  rm(out);
  fs.mkdirSync(out, { recursive: true });
  files.forEach((f) => {
    const src = path.join(root, f);
    if (!fs.existsSync(src)) throw new Error('В index.html указан файл, которого нет: ' + f);
    fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
    fs.copyFileSync(src, path.join(out, f));
  });
  console.log('www: скопировано файлов — ' + files.size);
  // тестовая сборка: подключаем самопроверку внутри приложения (только для симулятора, в магазин не попадает)
  if (process.argv.includes('--e2e')) {
    ['layout-probe.js', 'e2e-inapp.js'].forEach((f) => fs.copyFileSync(path.join(root, f), path.join(out, f)));
    const idx = path.join(out, 'index.html');
    let h = fs.readFileSync(idx, 'utf8');
    h = h.replace('</body>', '<script src="layout-probe.js"></script>\n<script src="e2e-inapp.js"></script>\n</body>');
    fs.writeFileSync(idx, h);
    console.log('www: добавлена самопроверка (--e2e)');
  }
  // сборка для Monkey на настоящих касаниях: без бесконечных CSS-анимаций, иначе XCUITest минуту ждёт «простоя» приложения на каждое касание
  if (process.argv.includes('--calm')) {
    const idx = path.join(out, 'index.html');
    let h = fs.readFileSync(idx, 'utf8');
    h = h.replace('</head>', '<style>*,*::before,*::after{animation:none!important;transition:none!important}</style>\n</head>');
    fs.writeFileSync(idx, h);
    console.log('www: отключены анимации (--calm)');
  }
}

function assets() {
  const out = path.join(root, 'assets');
  rm(out);
  fs.mkdirSync(out, { recursive: true });
  const map = {
    'app-icon-only.png': 'icon-only.png',
    'app-icon-foreground.png': 'icon-foreground.png',
    'app-icon-background.png': 'icon-background.png',
    'app-splash.png': 'splash.png',
  };
  Object.keys(map).forEach((k) => fs.copyFileSync(path.join(root, k), path.join(out, map[k])));
  fs.copyFileSync(path.join(root, 'app-splash.png'), path.join(out, 'splash-dark.png')); // та же заставка для тёмной темы
  console.log('assets: готово');
}

function read(p) { return fs.readFileSync(p, 'utf8'); }
function write(p, s) { fs.writeFileSync(p, s); }

function patch() {
  // ---- iOS ----
  const plist = path.join(root, 'ios', 'App', 'App', 'Info.plist');
  if (fs.existsSync(plist)) {
    let s = read(plist);
    const add = (key, xml) => { if (s.indexOf('<key>' + key + '</key>') < 0) s = s.replace(/<\/dict>\s*<\/plist>\s*$/, '\t<key>' + key + '</key>\n\t' + xml + '\n</dict>\n</plist>\n'); };
    add('ITSAppUsesNonExemptEncryption', '<false/>');            // игра не шифрует ничего сверх стандартного HTTPS: анкета экспорта не нужна
    add('UIViewControllerBasedStatusBarAppearance', '<true/>');
    // на iPhone только портрет, на iPad все ориентации
    s = s.replace(/(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?(<\/array>)/, '$1\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t$2');
    write(plist, s);
    console.log('ios: Info.plist обновлён');
  }
  // ---- Android ----
  const man = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(man)) {
    let s = read(man);
    if (s.indexOf('android:allowBackup="true"') >= 0) s = s.replace('android:allowBackup="true"', 'android:allowBackup="false"');
    if (s.indexOf('android:screenOrientation') < 0) s = s.replace('<activity', '<activity\n            android:screenOrientation="portrait"');
    write(man, s);
    console.log('android: AndroidManifest.xml обновлён');
  }
  const gradle = path.join(root, 'android', 'app', 'build.gradle');
  if (fs.existsSync(gradle)) {
    let s = read(gradle);
    const vc = process.env.APP_VERSION_CODE || '1';
    const vn = process.env.APP_VERSION_NAME || '1.0.1';
    s = s.replace(/versionCode\s+\d+/, 'versionCode ' + vc).replace(/versionName\s+"[^"]*"/, 'versionName "' + vn + '"');
    // подпись релиза, если ключ задан переменными окружения (GitHub Actions)
    if (process.env.ANDROID_KEYSTORE_FILE && s.indexOf('signingConfigs') < 0) {
      s = s.replace(/android\s*\{/, 'android {\n    signingConfigs {\n        release {\n            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))\n            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")\n            keyAlias System.getenv("ANDROID_KEY_ALIAS")\n            keyPassword System.getenv("ANDROID_KEY_PASSWORD")\n        }\n    }');
      s = s.replace(/buildTypes\s*\{\s*release\s*\{/, 'buildTypes {\n        release {\n            signingConfig signingConfigs.release');
    }
    write(gradle, s);
    console.log('android: build.gradle обновлён');
  }
}

if (cmd === 'www') www();
else if (cmd === 'assets') assets();
else if (cmd === 'patch') patch();
else { console.log('Использование: node app-build.js www | assets | patch'); process.exit(1); }
