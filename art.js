/* Иллюстрации: сцена карьеры, автомобили, недвижимость, бизнес. Плоский SVG на цветах темы, без файлов. */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  const A = (G.art = {});

  const INK = 'var(--money)';
  const SOFT = 'var(--money-soft)';
  const CARD = 'var(--card)';
  const SUN = 'var(--energy)';
  const tile = (inner) =>
    '<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true"><rect width="64" height="64" rx="16" fill="' + SOFT + '"/>' + inner + '</svg>';
  const stroke = 'stroke="' + INK + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
  const win = (x, y, w, h) => '<rect x="' + x + '" y="' + y + '" width="' + (w || 4) + '" height="' + (h || 3) + '" rx="1" fill="' + SUN + '"/>';
  const grid = (x0, y0, cols, rows, dx, dy, w, h) => {
    let s = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) s += win(x0 + c * dx, y0 + r * dy, w, h);
    return s;
  };
  const ground = '<path d="M8 55.5h48" ' + stroke + '/>';

  // ---------- Автомобили (вид сбоку) ----------
  const wheel = (x) => '<circle cx="' + x + '" cy="45" r="5" fill="' + INK + '"/><circle cx="' + x + '" cy="45" r="1.8" fill="' + CARD + '"/>';
  const CARS = {
    used: () => '<path d="M10 44v-8l6-9h18l8 8h8c3 0 4 1 4 4v5z" fill="' + CARD + '" ' + stroke + '/><path d="M18 29h8v7h-12zM29 29h5l5 7H29z" fill="' + SOFT + '"/>' + wheel(20) + wheel(44),
    sedan: () => '<path d="M8 44v-7l8-2 6-8h16l8 8 8 2v7z" fill="' + CARD + '" ' + stroke + '/><path d="M23 29h7v6H17zM33 29h5l5 6H33z" fill="' + SOFT + '"/>' + wheel(19) + wheel(46),
    business: () => '<path d="M6 44v-7l10-2 6-9h20l8 9 8 2v7z" fill="' + CARD + '" ' + stroke + '/><path d="M24 28h8v7H18zM35 28h6l5 7H35z" fill="' + SOFT + '"/><path d="M10 40h44" stroke="' + SUN + '" stroke-width="1.6" stroke-linecap="round"/>' + wheel(18) + wheel(47),
    sport: () => '<path d="M5 44v-5l14-4 10-6h12l12 8 6 3v4z" fill="' + SUN + '" ' + stroke + '/><path d="M31 31h8l7 5H27z" fill="' + SOFT + '"/>' + wheel(17) + wheel(47),
    limo: () => '<path d="M3 44v-7l9-2 5-7h32l7 8 5 1v7z" fill="' + CARD + '" ' + stroke + '/><path d="M19 29h8v6H14zM30 29h8v6H30zM41 29h5l5 6H41z" fill="' + SOFT + '"/><path d="M6 40h52" stroke="' + SUN + '" stroke-width="1.6" stroke-linecap="round"/>' + wheel(14) + wheel(30) + wheel(51),
  };
  const imgTile = (n, fb) => (G.pics2 && G.pics2[n] ? '<img class="pic2 art-img" src="' + G.pics2[n] + '" width="56" height="56" alt="" draggable="false">' : fb());
  A.car = (id) => imgTile('car_' + id, () => tile((CARS[id] || CARS.used)() + ground));

  // ---------- Недвижимость ----------
  const ESTATE = {
    garage: () => '<path d="M10 55V30l22-12 22 12v25z" fill="' + CARD + '" ' + stroke + '/><rect x="20" y="36" width="24" height="19" rx="1.5" fill="' + SOFT + '" ' + stroke + '/><path d="M20 42h24M20 48h24" stroke="' + INK + '" stroke-width="1.4"/>',
    studio: () => '<rect x="18" y="22" width="28" height="33" rx="3" fill="' + CARD + '" ' + stroke + '/>' + grid(23, 28, 2, 3, 12, 8, 6, 4) + '<rect x="29" y="48" width="6" height="7" rx="1.5" fill="' + INK + '"/>',
    flat: () => '<rect x="14" y="16" width="36" height="39" rx="3" fill="' + CARD + '" ' + stroke + '/>' + grid(19, 21, 3, 4, 10, 7, 5, 3.5) + '<rect x="29" y="49" width="6" height="6" rx="1.2" fill="' + INK + '"/>',
    office: () => '<rect x="16" y="12" width="32" height="43" rx="2.5" fill="' + CARD + '" ' + stroke + '/><path d="M16 22h32M16 32h32M16 42h32M26 12v43M38 12v43" stroke="' + INK + '" stroke-width="1.2" opacity=".55"/>' + win(18, 24, 6, 6) + win(40, 34, 6, 6) + win(28, 14, 8, 6),
    mall: () => '<path d="M6 55V26h52v29z" fill="' + CARD + '" ' + stroke + '/><path d="M6 26 10 16h44l4 10z" fill="' + SUN + '" ' + stroke + '/><rect x="12" y="32" width="14" height="12" rx="1.5" fill="' + SOFT + '"/><rect x="38" y="32" width="14" height="12" rx="1.5" fill="' + SOFT + '"/><rect x="27" y="38" width="10" height="17" rx="1.5" fill="' + INK + '"/>',
    tower: () => '<path d="M32 4v8M24 55V22l8-10 8 10v33z" fill="' + CARD + '" ' + stroke + '/><path d="M12 55V36h12M52 55V32H40" fill="' + CARD + '" ' + stroke + '/>' + grid(28, 26, 2, 5, 6, 6, 3, 3) + win(15, 40, 5, 3) + win(15, 47, 5, 3) + win(44, 37, 5, 3) + win(44, 45, 5, 3),
  };
  A.estate = (id) => imgTile('es_' + id, () => tile((ESTATE[id] || ESTATE.studio)() + ground));

  // ---------- Бизнес ----------
  const BIZ = {
    kiosk: () => '<path d="M16 28h32v27H16z" fill="' + CARD + '" ' + stroke + '/><path d="M12 28l3-10h34l3 10z" fill="' + SUN + '" ' + stroke + '/><rect x="21" y="34" width="22" height="10" rx="1.5" fill="' + SOFT + '"/><path d="M21 44h22" ' + stroke + '/>',
    cafe: () => '<rect x="12" y="24" width="40" height="31" rx="3" fill="' + CARD + '" ' + stroke + '/><path d="M10 24c0-4 4-8 8-8h28c4 0 8 4 8 8z" fill="' + SUN + '" ' + stroke + '/><rect x="17" y="30" width="14" height="12" rx="1.5" fill="' + SOFT + '"/><rect x="36" y="34" width="9" height="21" rx="1.5" fill="' + INK + '"/><path d="M20 48h8M24 48v7" ' + stroke + '/>',
    minimarket: () => '<rect x="8" y="22" width="48" height="33" rx="3" fill="' + CARD + '" ' + stroke + '/><path d="M8 30h48" ' + stroke + '/><rect x="8" y="22" width="48" height="8" fill="' + SUN + '" ' + stroke + '/><rect x="13" y="35" width="20" height="12" rx="1.5" fill="' + SOFT + '"/><rect x="38" y="35" width="11" height="20" rx="1.5" fill="' + INK + '"/>',
    studio: () => '<rect x="10" y="16" width="44" height="30" rx="4" fill="' + CARD + '" ' + stroke + '/><path d="M18 36l8-9 7 6 6-9 7 12" fill="none" stroke="' + SUN + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 55h16M32 46v9" ' + stroke + '/>',
    factory: () => '<path d="M8 55V32l14 8V32l14 8V32l14 8v15z" fill="' + CARD + '" ' + stroke + '/><path d="M12 31V14h7v22M50 55V14h-7" fill="' + CARD + '" ' + stroke + '/><path d="M14 10c3-3 6-1 4-6M46 10c3-3 6-1 4-6" stroke="' + INK + '" stroke-width="1.6" opacity=".5" fill="none" stroke-linecap="round"/>' + win(22, 46, 5, 3) + win(34, 46, 5, 3),
    holding: () => '<path d="M6 55V30h16v25M24 55V14h16v41M42 55V24h16v31" fill="' + CARD + '" ' + stroke + '/>' + grid(28, 19, 2, 6, 6, 6, 3, 3) + grid(10, 34, 2, 3, 6, 6, 3, 3) + grid(46, 28, 2, 4, 6, 6, 3, 3),
    hotels: () => '<path d="M14 55V16h36v39" fill="' + CARD + '" ' + stroke + '/>' + grid(18, 20, 4, 6, 6, 6, 3, 3) + '<path d="M27 55v-8h10v8" fill="' + SUN + '" ' + stroke + '/><circle cx="32" cy="10" r="3.5" fill="' + SUN + '"/>',
    corp: () => '<circle cx="32" cy="28" r="19" fill="' + CARD + '" ' + stroke + '/><path d="M13 28h38M32 9c-8 8-8 30 0 38M32 9c8 8 8 30 0 38" fill="none" stroke="' + INK + '" stroke-width="1.6"/><path d="M20 55h24M32 47v8" ' + stroke + '/><circle cx="47" cy="14" r="4.5" fill="' + SUN + '"/>',
  };
  A.biz = (id) => imgTile('bz_' + id, () => tile((BIZ[id] || BIZ.kiosk)() + (id === 'corp' || id === 'studio' ? '' : ground)));

  // ---------- Сцена карьеры ----------
  // Город растёт вместе с должностью: от утреннего квартала с киоском до ночных небоскрёбов с короной.
  // Время суток тоже идёт вперёд: утро, день, золотой час, ночь. tier 0..max.
  const PAL = {
    morning: { sky: ['#bfe3f2', '#fdf3d9'], sun: '#ffd36b', far: '#bcd5cf', mid: '#8fb8aa', near: '#2f7d63', roof: '#1f5c49', win: '#d9f0f7', lit: '#ffe08a', road: '#34504a', grass: '#7fbf8a' },
    day: { sky: ['#9ed3f0', '#eaf6fb'], sun: '#fff2a6', far: '#b7d0dc', mid: '#7fa9bd', near: '#2a7a76', roof: '#1c5754', win: '#e3f4fb', lit: '#ffe9a0', road: '#3a4c52', grass: '#86c796' },
    golden: { sky: ['#f4a867', '#fde7bd'], sun: '#ffb347', far: '#e3b99a', mid: '#c88d78', near: '#5c4a5e', roof: '#3d3045', win: '#ffd9a0', lit: '#ffe9a0', road: '#3b3340', grass: '#8bb27a' },
    night: { sky: ['#0d1b3a', '#2c3f73'], sun: '#f4f1d8', far: '#27365f', mid: '#1c2a4d', near: '#14213f', roof: '#0c1730', win: '#2a3c66', lit: '#ffd86a', road: '#10182c', grass: '#1d4a45' },
  };
  A.scene = function (tier, max, dark) {
    max = max || 11;
    const k = Math.min(1, tier / max);
    const phase = dark || tier >= 9 ? 'night' : tier >= 6 ? 'golden' : tier >= 3 ? 'day' : 'morning';
    const P = PAL[phase];
    const night = phase === 'night';
    const W = 360, H = 130, GY = 106; // линия земли
    let r = tier * 7919 + 13;
    const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
    let o = '';
    o += '<defs><linearGradient id="sc-sky-' + tier + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + P.sky[0] + '"/><stop offset="1" stop-color="' + P.sky[1] + '"/></linearGradient></defs>';
    o += '<rect width="' + W + '" height="' + H + '" fill="url(#sc-sky-' + tier + ')"/>';
    // светило и звёзды
    if (night) {
      for (let i = 0; i < 26; i++) o += '<circle cx="' + (rnd() * W).toFixed(0) + '" cy="' + (rnd() * 60).toFixed(0) + '" r="' + (0.6 + rnd() * 0.9).toFixed(1) + '" fill="#fff" opacity="' + (0.4 + rnd() * 0.5).toFixed(2) + '"/>';
      o += '<circle cx="300" cy="26" r="11" fill="' + P.sun + '"/><circle cx="305" cy="23" r="10" fill="' + P.sky[0] + '" opacity=".55"/>';
    } else {
      const sy = phase === 'golden' ? 70 : 28 + (2 - Math.min(2, tier)) * 4;
      o += '<circle cx="' + (phase === 'golden' ? 270 : 300) + '" cy="' + sy + '" r="' + (phase === 'golden' ? 20 : 13) + '" fill="' + P.sun + '" opacity=".95"/>';
      if (phase === 'golden') o += '<circle cx="270" cy="70" r="30" fill="' + P.sun + '" opacity=".25"/>';
    }
    // облака (дрейфуют по CSS)
    const cloud = (x, y, sc) => '<g class="cloud"><g transform="translate(' + x + ' ' + y + ') scale(' + sc + ')" opacity="' + (night ? 0.12 : 0.85) + '"><ellipse cx="0" cy="0" rx="18" ry="6" fill="#fff"/><ellipse cx="-9" cy="-4" rx="9" ry="6" fill="#fff"/><ellipse cx="7" cy="-6" rx="11" ry="7" fill="#fff"/></g></g>';
    o += cloud(60, 26, 1) + cloud(200, 18, 0.8) + cloud(330, 40, 0.7);
    // слои домов
    const layer = (n, hmin, hmax, col, opacity, withWin) => {
      let g = '';
      const bw = (W + 20) / n;
      for (let i = 0; i < n; i++) {
        const h = hmin + rnd() * (hmax - hmin);
        const x = -10 + i * bw + rnd() * 3;
        const w = bw - 3 - rnd() * 5;
        g += '<rect x="' + x.toFixed(1) + '" y="' + (GY - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (h + 2).toFixed(1) + '" fill="' + col + '" opacity="' + opacity + '"/>';
        if (rnd() < 0.35) g += '<rect x="' + (x + w / 2 - 0.8).toFixed(1) + '" y="' + (GY - h - 8).toFixed(1) + '" width="1.6" height="8" fill="' + col + '" opacity="' + opacity + '"/>';
        if (withWin) {
          const cols = Math.max(1, Math.floor((w - 6) / 8)), rows = Math.floor((h - 8) / 9);
          for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) {
            const on = rnd() < (night ? 0.55 : 0.4);
            g += '<rect x="' + (x + 4 + b * 8).toFixed(1) + '" y="' + (GY - h + 5 + a * 9).toFixed(1) + '" width="4.5" height="5" rx="1" fill="' + (on ? P.lit : P.win) + '" opacity="' + (on ? 1 : night ? 0.5 : 0.75) + '"/>';
          }
        }
      }
      return g;
    };
    const grow = 0.55 + k * 0.7;
    o += layer(11 + Math.round(k * 3), 18 * grow, 46 * grow, P.far, 0.9, false);
    o += layer(8 + Math.round(k * 2), 28 * grow, 62 * grow, P.mid, 1, true);
    // главный ориентир: чем выше должность, тем выше башня со шпилем
    const th = 40 + k * 40;
    const tx = 128;
    o += '<rect x="' + tx + '" y="' + (GY - th) + '" width="34" height="' + (th + 2) + '" rx="2" fill="' + P.near + '"/>';
    o += '<path d="M' + (tx + 17) + ' ' + (GY - th - 16 - k * 10) + 'l-5 16h10z" fill="' + P.roof + '"/>';
    for (let a = 0; a < Math.floor((th - 8) / 10); a++) for (let b = 0; b < 3; b++) {
      const on = rnd() < (night ? 0.7 : 0.45);
      o += '<rect x="' + (tx + 5 + b * 9) + '" y="' + (GY - th + 6 + a * 10) + '" width="5.5" height="6" rx="1" fill="' + (on ? P.lit : P.win) + '" opacity="' + (on ? 1 : 0.7) + '"/>';
    }
    if (tier >= max) o += '<path d="M' + (tx + 17) + ' ' + (GY - th - 40) + 'l3 6.4 7 1-5.1 4.9 1.2 7-6.1-3.3-6.1 3.3 1.2-7-5.1-4.9 7-1z" fill="#ffc83d"/>';
    // дома переднего плана
    const near = [[4, 52, 40], [48, 38, 34], [196, 58, 44], [244, 44, 36], [290, 66, 46], [330, 40, 40]];
    near.forEach((b, i) => {
      const h = b[1] * (0.7 + k * 0.5);
      o += '<rect x="' + b[0] + '" y="' + (GY - h).toFixed(1) + '" width="' + b[2] + '" height="' + (h + 2).toFixed(1) + '" rx="2" fill="' + P.near + '"/>';
      o += '<rect x="' + (b[0] - 1) + '" y="' + (GY - h - 3).toFixed(1) + '" width="' + (b[2] + 2) + '" height="4" rx="1.5" fill="' + P.roof + '"/>';
      for (let a = 0; a < Math.floor((h - 8) / 11); a++) for (let c = 0; c < Math.floor((b[2] - 6) / 10); c++) {
        const on = rnd() < (night ? 0.65 : 0.4);
        o += '<rect x="' + (b[0] + 5 + c * 10) + '" y="' + (GY - h + 6 + a * 11).toFixed(1) + '" width="6" height="6.5" rx="1.2" fill="' + (on ? P.lit : P.win) + '" opacity="' + (on ? 1 : 0.72) + '"/>';
      }
    });
    // трава, тротуар, дорога
    o += '<rect y="' + (GY - 1) + '" width="' + W + '" height="5" fill="' + P.grass + '"/>';
    o += '<rect y="' + (GY + 3) + '" width="' + W + '" height="' + (H - GY - 3) + '" fill="' + P.road + '"/>';
    o += '<path d="M0 ' + (GY + 17) + 'h' + W + '" stroke="#fff" stroke-width="1.6" stroke-dasharray="14 11" opacity=".55"/>';
    // деревья и фонари
    [100, 176, 276, 318].forEach((x, i) => {
      o += '<rect x="' + (x - 1) + '" y="' + (GY - 12) + '" width="2.4" height="13" fill="' + P.roof + '"/><circle cx="' + x + '" cy="' + (GY - 17) + '" r="' + (7 + (i % 2) * 2) + '" fill="' + (night ? '#1f5b4d' : '#3fa56b') + '"/>';
    });
    [24, 232].forEach((x) => {
      o += '<rect x="' + x + '" y="' + (GY - 22) + '" width="1.8" height="23" fill="' + P.roof + '"/><circle cx="' + (x + 0.9) + '" cy="' + (GY - 23) + '" r="3" fill="' + P.lit + '"' + (night ? ' opacity="1"' : ' opacity=".7"') + '/>';
    });
    // машины: чем выше должность, тем дороже
    const car = (x, y, col, long) => '<g transform="translate(' + x + ' ' + y + ')"><rect x="0" y="4" width="' + (long ? 34 : 24) + '" height="7" rx="2.5" fill="' + col + '"/><path d="M' + (long ? 8 : 5) + ' 4l3-4h' + (long ? 14 : 9) + 'l3 4z" fill="' + col + '"/><rect x="' + (long ? 11 : 8) + '" y="1.2" width="' + (long ? 11 : 6) + '" height="2.6" fill="' + P.win + '" opacity=".9"/><circle cx="6" cy="11" r="2.4" fill="#111"/><circle cx="' + ((long ? 34 : 24) - 6) + '" cy="11" r="2.4" fill="#111"/></g>';
    if (tier >= 0) o += car(70, GY + 5, '#e8b923', false);
    if (tier >= 4) o += car(210, GY + 20, '#f2f4f6', false);
    if (tier >= 8) o += car(280, GY + 5, '#111827', true);
    if (tier >= 10) o += car(20, GY + 20, '#c0392b', true);
    return '<svg class="scene" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMax slice" aria-hidden="true">' + o + '</svg>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
