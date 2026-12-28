/* Короткие звуки через Web Audio. Без файлов: тоны рисуются кодом. На iOS звук включается после первого касания. */
(function (root) {
  'use strict';
  const G = (root.Game = root.Game || {});
  let ctx = null;
  let enabled = true;

  let unlocked = false;
  let keepAlive = null;

  // iOS: звук Web Audio глушится кнопкой «без звука» и работает только после касания (touchend/click).
  // Поэтому включаем режим playback и крутим беззвучный <audio>: так звук идёт и при выключенном звонке.
  function silentWavUrl() {
    const rate = 8000, n = 800; // 0.1 с тишины
    const b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    const str = function (o, t) { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }

  // Звук игры выключен → сессия «ambient» и никакой подпорки: игра не перехватывает музыку и видео из других приложений.
  // Звук включён → «playback» + беззвучная подпорка (звук идёт и при выключенном звонке).
  function applySession() {
    try { if (root.navigator && root.navigator.audioSession) root.navigator.audioSession.type = enabled ? 'playback' : 'ambient'; } catch (e) {}
  }

  function startKeepAlive() {
    if (!enabled) return;
    if (!keepAlive && root.Audio && root.URL && root.Blob) {
      try {
        keepAlive = new root.Audio(silentWavUrl());
        keepAlive.loop = true;
        keepAlive.setAttribute('playsinline', '');
        keepAlive.volume = 0.01;
      } catch (e) { keepAlive = null; }
    }
    if (keepAlive) { const p = keepAlive.play(); if (p && p.catch) p.catch(function () {}); }
  }

  function stopKeepAlive() {
    try { if (keepAlive) keepAlive.pause(); } catch (e) {}
  }

  function unlock() {
    applySession();
    startKeepAlive();
    const c = ensure();
    if (c) {
      try {
        const buf = c.createBuffer(1, 1, 22050), src = c.createBufferSource();
        src.buffer = buf; src.connect(c.destination); src.start(0);
      } catch (e) {}
    }
    unlocked = !!c && c.state === 'running';
  }

  if (root.document) {
    ['touchend', 'click', 'pointerup', 'keydown'].forEach(function (ev) {
      root.document.addEventListener(ev, function () { if (!unlocked) unlock(); }, { passive: true, capture: true });
    });
    root.document.addEventListener('visibilitychange', function () {
      if (root.document.hidden) { // свёрнуто: беззвучную «подпорку» ставим на паузу, чтобы не держать звуковую сессию и не тратить батарею
        try { if (keepAlive) keepAlive.pause(); } catch (e) {}
        return;
      }
      if (enabled && keepAlive && unlocked) { try { const p = keepAlive.play(); if (p && p.catch) p.catch(function () { unlocked = false; }); } catch (e) {} }
      if (enabled && ctx && ctx.state !== 'running') { ctx.resume().catch(function () {}); unlocked = false; }
    });
  }

  function ensure() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state !== 'running') ctx.resume().catch(function () {});
    return ctx;
  }

  function tone(freq, at, dur, type, vol) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.07, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  const SOUNDS = {
    tap: function () { tone(520 + Math.random() * 90, 0, 0.07, 'triangle', 0.06); },
    buy: function () { tone(660, 0, 0.09, 'sine', 0.07); tone(880, 0.09, 0.15, 'sine', 0.07); },
    error: function () { tone(180, 0, 0.16, 'sawtooth', 0.04); },
    day: function () { [392, 494, 587, 784].forEach(function (f, i) { tone(f, i * 0.11, 0.22, 'sine', 0.06); }); },
    coin: function () { tone(988, 0, 0.06, 'square', 0.03); tone(1319, 0.06, 0.18, 'square', 0.03); },
    levelup: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.08, 0.2, 'triangle', 0.07); }); tone(1319, 0.34, 0.4, 'sine', 0.06); },
    win: function () { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.14, 0.34, 'triangle', 0.075); tone(f / 2, i * 0.14, 0.34, 'sine', 0.04); }); },
    loan: function () { tone(392, 0, 0.12, 'sine', 0.06); tone(294, 0.12, 0.2, 'sine', 0.06); },
    tick: function () { tone(1200, 0, 0.025, 'sine', 0.025); },
    bad: function () { [330, 262, 196].forEach(function (f, i) { tone(f, i * 0.16, 0.3, 'triangle', 0.07); }); },
  };

  G.audio = {
    setEnabled: function (v) {
      enabled = !!v;
      applySession();
      if (enabled) { startKeepAlive(); if (ctx && ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {}); }
      else { stopKeepAlive(); if (ctx && ctx.state === 'running' && ctx.suspend) ctx.suspend().catch(function () {}); }
    },
    isEnabled: function () { return enabled; },
    play: function (name) {
      if (!enabled || !SOUNDS[name]) return;
      const c = ensure();
      if (!c) return;
      const go = function () { try { SOUNDS[name](); } catch (e) {} };
      if (c.state === 'running') go();
      else if (c.resume) c.resume().then(go, function () {}); // тон ставим в очередь только когда контекст запущен
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
