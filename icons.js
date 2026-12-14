/* Иконки, аватар и иллюстрации. Всё рисуется встроенным SVG, без картинок и внешних файлов. */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});

  const P = {
    work: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 13h18"/>',
    home: '<path d="M3 11.5 12 4l9 7.5M5.5 10v10h13V10M10 20v-5.5h4V20"/>',
    transport: '<rect x="4.5" y="3.5" width="15" height="14" rx="3.5"/><path d="M4.5 11.5h15M8 20.5v-3M16 20.5v-3"/><circle cx="8.5" cy="14.5" r=".7"/><circle cx="15.5" cy="14.5" r=".7"/>',
    wardrobe: '<path d="M12 7.5V6.2A2.2 2.2 0 1 0 9.8 4M12 7.5l9 6.2a1.4 1.4 0 0 1-.8 2.6H3.8a1.4 1.4 0 0 1-.8-2.6z"/>',
    market: '<path d="M3 17.5 9 11.5l4 4 8-9M15.5 6.5H21V12"/>',
    bank: '<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
    skills: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5V5.5M9 8h6"/>',
    stats: '<path d="M5 21V11M12 21V4M19 21v-7"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
    dots: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    walk: '<circle cx="13.5" cy="4.5" r="1.8"/><path d="M12.5 8.5 10 13.5l3 2.2V21M12.5 8.5l3 2.2 2.5.6M10 13.5l-2.5 1.8"/>',
    g_goals: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1.5A3 3 0 0 0 7 10.5M17 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4"/>',
    g_ach: '<circle cx="12" cy="9" r="5"/><path d="m9 13.5-1.5 6.5 4.5-2.5 4.5 2.5L15 13.5"/>',
    car: '<path d="M5 16.5V12l2-5h10l2 5v4.5M3.5 12h17M5 16.5h14M7 19.5v-3M17 19.5v-3"/><circle cx="8" cy="14.2" r=".7"/><circle cx="16" cy="14.2" r=".7"/>',
  };

  // Нарисованные иконки (Higgsfield) для вкладок и энергии; если картинки нет, рисуется линейная иконка
  G.pic = function (name, size) {
    size = size || 28;
    const UI = { sound: 'ui_sound', mute: 'ui_mute', moon: 'ui_moon', sun: 'ui_sun', dots: 'ui_menu', lock: 'ui_lock' };
    const src = (G.pics && G.pics[name]) || (G.pics2 && (G.pics2[UI[name]] || (name.indexOf('g_') === 0 ? G.pics2[name] : null)));
    if (!src) return G.icon(name, size);
    return '<img class="pic" src="' + src + '" width="' + size + '" height="' + size + '" alt="" draggable="false">';
  };

  G.icon = function (name, size) {
    size = size || 24;
    return (
      '<svg class="ico" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || '') + '</svg>'
    );
  };

  // Дом: чем дороже жильё, тем выше здание
  const FLOORS = { dorm: 1, commune: 2, studio: 3, flat1: 4, flat2: 5, penthouse: 8 };
  G.housingArt = function (id) {
    if (G.pics2 && G.pics2['h_' + id]) return '<img class="pic2 art-img" src="' + G.pics2['h_' + id] + '" width="56" height="56" alt="" draggable="false">';
    const n = FLOORS[id] || 1;
    const bodyH = 18 + n * 4;
    const top = 56 - bodyH;
    let wins = '';
    for (let r = 0; r < n; r++) {
      const y = top + 4 + r * 4;
      wins += '<rect x="21" y="' + y + '" width="7" height="2.4" rx="1" fill="var(--energy)"/>';
      wins += '<rect x="36" y="' + y + '" width="7" height="2.4" rx="1" fill="var(--energy)"/>';
    }
    const crown = id === 'penthouse' ? '<path d="M24 ' + top + 'l4-6 4 3.5 4-3.5 4 6z" fill="var(--energy)"/>' : '';
    return (
      '<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">' +
      '<rect width="64" height="64" rx="16" fill="var(--money-soft)"/>' +
      crown +
      '<rect x="16" y="' + top + '" width="32" height="' + bodyH + '" rx="3" fill="var(--card)" stroke="var(--money)" stroke-width="2"/>' +
      wins +
      '<rect x="29" y="49" width="6" height="7" rx="1.5" fill="var(--money)"/>' +
      '<path d="M10 56.5h44" stroke="var(--money)" stroke-width="2" stroke-linecap="round"/></svg>'
    );
  };

  G.transportArt = function (id) {
    const tp = id === 'bus' ? (G.pics && G.pics.transport) : G.pics2 && G.pics2[id === 'car' ? 't_car' : 't_walk'];
    if (tp) return '<img class="pic2 art-img" src="' + tp + '" width="56" height="56" alt="" draggable="false">';
    const name = id === 'bus' ? 'transport' : id === 'car' ? 'car' : 'walk';
    return '<span class="art-round">' + G.icon(name, 30) + '</span>';
  };

  // Лица: 10 персонажей игрока и 10 богачей рисуются одним генератором по параметрам (кожа, волосы, борода, очки, возраст).
  // Наряд игрока зависит от уровня одежды (0–5), у богачей он задан костюмом face.suit.
  let avatarN = 0;
  const OUTFIT = [
    ['#7C8B96', '#5F6E79'],
    ['#4F8FD6', '#3A74B5'],
    ['#EEF1F4', '#C9D0D8'],
    ['#2F3B4C', '#1F2937'],
    ['#1A2231', '#0E131D'],
    ['#17120A', '#0B0905'],
  ];
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)));
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
  };

  function hairBack(st, c) {
    const f = (d) => '<path d="' + d + '" fill="' + c + '"/>';
    if (st === 'long') return f('M37 58C32 28 52 18 62 19c22 2 28 25 22 51-1 12 4 22-4 26H42c-8-4-2-14-5-38z');
    if (st === 'bob') return f('M37 62C33 30 50 19 62 19c16 0 27 14 23 43v10c0 5-4 6-9 6H46c-5 0-9-1-9-6z');
    if (st === 'ponytail') return f('M78 40c14 2 18 18 12 34-2 5-7 8-9 4 5-8 4-16-4-22z');
    if (st === 'bun') return '<circle cx="60" cy="21" r="9" fill="' + c + '"/>';
    if (st === 'curly')
      return [[45, 37, 9], [55, 29, 10], [67, 29, 10], [77, 37, 9], [41, 50, 7], [79, 50, 7], [60, 25, 9]].map((a) => '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="' + a[2] + '" fill="' + c + '"/>').join('');
    return '';
  }
  function hairFront(st, c) {
    const f = (d) => '<path d="' + d + '" fill="' + c + '"/>';
    if (st === 'bald') return '';
    if (st === 'long' || st === 'bob' || st === 'bun' || st === 'ponytail') return f('M40 54c1-20 16-24 24-22 12 2 16 12 16 22-4-8-14-12-22-10-8 2-14 6-18 10z');
    if (st === 'side') return f('M40 54C37 30 52 23 64 25c14 2 18 14 16 29-2-9-6-15-14-17-10 6-20 9-26 17z');
    if (st === 'curly') return f('M42 48c3-9 10-12 18-12s15 3 18 12c-6-4-11-5-18-5s-12 1-18 5z');
    return f('M40 54C38 30 54 24 62 25c16 1 21 15 18 29-3-8-8-14-20-14-12 0-17 6-20 14z');
  }
  function beardOf(kind, c, skinDark) {
    if (kind === 'full') return '<path d="M41 58c0 20 8 27 19 27s19-7 19-27c-3 9-8 13-19 13S44 67 41 58z" fill="' + c + '"/><path d="M52 69q8-5 16 0q-8 3-16 0z" fill="' + shade(c, 0.7) + '"/>';
    if (kind === 'stubble') return '<path d="M41 58c0 20 8 27 19 27s19-7 19-27c-3 9-8 13-19 13S44 67 41 58z" fill="' + c + '" opacity=".32"/>';
    if (kind === 'goatee') return '<path d="M52 72q8 3 16 0q-1 9-8 10q-7-1-8-10z" fill="' + c + '"/>';
    return '';
  }

  // who: объект лица, номер персонажа игрока или пол ('m' | 'f') для старых вызовов
  function faceOf(who) {
    const chars = G.CONFIG.characters;
    if (who && typeof who === 'object') return { face: who, gender: who.gender || 'm' };
    if (typeof who === 'number') return { face: chars[who].face, gender: chars[who].gender };
    const k = chars.findIndex((x) => x.gender === (who === 'f' ? 'f' : 'm'));
    return { face: chars[k].face, gender: chars[k].gender };
  }

  G.avatarSvg = function (who, level, size) {
    const { face, gender } = faceOf(who);
    const f = gender === 'f';
    const lv = Math.max(0, Math.min(5, level == null ? 3 : level));
    let [c1, c2] = OUTFIT[lv];
    if (face.suit) { c1 = face.suit; c2 = shade(face.suit, 0.65); }
    const skin = face.skin;
    const skinDark = shade(skin, 0.92);
    const hair = face.hair;
    const age = face.age || 0;
    const id = 'avclip' + ++avatarN;
    let detail = '';
    if (lv === 0) detail = '<path d="M44 85q16 14 32 0" fill="none" stroke="' + c2 + '" stroke-width="3.5" stroke-linecap="round"/><path d="M54 96v9M66 96v9" stroke="' + c2 + '" stroke-width="2" stroke-linecap="round"/>';
    if (lv === 1) detail = '<path d="M49 84q11 14 22 0" fill="' + skin + '" stroke="' + c2 + '" stroke-width="2"/>';
    if (lv === 2) detail = '<path d="M48 83l12 15 12-15" fill="none" stroke="' + c2 + '" stroke-width="2.4" stroke-linejoin="round"/><path d="M60 98v22" stroke="' + c2 + '" stroke-width="2"/><circle cx="60" cy="106" r="1.3" fill="' + c2 + '"/><circle cx="60" cy="114" r="1.3" fill="' + c2 + '"/>';
    if (lv >= 3) detail = '<path d="M50 83l10 27 10-27z" fill="#EEF1F4"/><path d="M44 120l12-34M76 120 64 86" stroke="' + c2 + '" stroke-width="2.5" stroke-linecap="round"/>';
    const tie = face.tie || '#D93A40';
    if (lv === 4) detail += '<path d="M60 88l-4 6 3.2 22h1.6L64 94z" fill="' + tie + '"/>';
    if (lv === 5) detail += '<path d="M50 83l10 27 10-27" fill="none" stroke="#E8B923" stroke-width="1.6" stroke-linejoin="round"/><circle cx="75" cy="102" r="2.6" fill="#E8B923"/>';
    const brow = '<path d="M48 49q5-3 9 0M63 49q5-3 9 0" fill="none" stroke="' + shade(hair, age ? 0.9 : 0.8) + '" stroke-width="' + (age >= 2 ? 2.6 : 2) + '" stroke-linecap="round"/>';
    const glasses = face.glasses ? '<g fill="none" stroke="#2B2420" stroke-width="1.8"><circle cx="53" cy="56" r="6"/><circle cx="67" cy="56" r="6"/><path d="M59 56h2M41 55l5 1M79 55l-5 1"/></g>' : '';
    const wrinkles = age ? '<path d="M44 60q-2 3 0 6M76 60q2 3 0 6M52 41q8-3 16 0" fill="none" stroke="' + shade(skin, 0.8) + '" stroke-width="1.2" stroke-linecap="round" opacity="' + (0.35 + age * 0.15) + '"/>' : '';
    const mouth = face.lips || face.mustache === undefined
      ? '<path d="M53 66q7 6 14 0" fill="none" stroke="' + (face.lips || (f ? '#B65A55' : '#8A4B3C')) + '" stroke-width="' + (face.lips ? 2.6 : 2) + '" stroke-linecap="round"/>'
      : '<path d="M53 67q7 4 14 0" fill="none" stroke="#8A4B3C" stroke-width="2" stroke-linecap="round"/>';
    const mustache = face.mustache ? '<path d="M50 64q10-5 20 0q-4 3-10 1q-6 2-10-1z" fill="' + shade(hair, 0.85) + '"/>' : '';
    return (
      '<svg viewBox="0 0 120 120" width="' + size + '" height="' + size + '" role="img" aria-label="Аватар">' +
      '<defs><clipPath id="' + id + '"><circle cx="60" cy="60" r="60"/></clipPath></defs>' +
      '<circle cx="60" cy="60" r="60" fill="var(--money-soft)"/>' +
      '<g clip-path="url(#' + id + ')">' + hairBack(face.style, hair) +
      '<path d="M16 122C18 96 38 84 60 84s42 12 44 38z" fill="' + c1 + '"/>' + detail +
      '<rect x="53" y="68" width="14" height="20" rx="6" fill="' + skinDark + '"/>' +
      '<circle cx="41" cy="56" r="3.6" fill="' + skin + '"/><circle cx="79" cy="56" r="3.6" fill="' + skin + '"/>' +
      '<ellipse cx="60" cy="54" rx="19" ry="22" fill="' + skin + '"/>' + wrinkles + beardOf(face.beard, hair) + hairFront(face.style, hair) +
      brow + '<circle cx="53" cy="56" r="2" fill="#2B2420"/><circle cx="67" cy="56" r="2" fill="#2B2420"/>' + glasses + mustache + mouth +
      '</g></svg>'
    );
  };
  // Растровые портреты Higgsfield; SVG остаётся запасным вариантом.
  G.avatar = function (who, level, size) {
    let key = null;
    if (typeof who === 'number') key = 'pa' + who;
    else if (who && typeof who === 'object') {
      const r = (G.CONFIG.rivals || []).find((x) => x.face === who);
      if (r) key = 'rv_' + r.id;
    }
    const u = key && G.pics2 && G.pics2[key];
    if (u) return '<img class="pic2 av-img" src="' + u + '" width="' + size + '" height="' + size + '" alt="Аватар" draggable="false">';
    return G.avatarSvg(who, level, size);
  };
})(typeof window !== 'undefined' ? window : globalThis);
