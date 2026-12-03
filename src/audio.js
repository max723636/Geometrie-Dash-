/* PRISM RUSH – procedural music + sound effects (WebAudio, no assets) */
(function (root) {
  'use strict';
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], phryg: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], harm: [0, 2, 3, 5, 7, 8, 11] };
  const MUSIC = [
    { bpm: 120, root: 57, scale: 'minor', prog: [0, 5, 3, 6], seed: 11 },
    { bpm: 128, root: 55, scale: 'phryg', prog: [0, 0, 5, 6], seed: 23 },
    { bpm: 136, root: 52, scale: 'harm', prog: [0, 3, 5, 4], seed: 37 },
    { bpm: 144, root: 50, scale: 'dorian', prog: [0, 3, 6, 4], seed: 41 },
    { bpm: 156, root: 48, scale: 'minor', prog: [0, 6, 5, 4], seed: 59 },
  ];
  function rng(seed) { let a = seed | 0; return function () { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  let ctx = null, comp, musicBus, sfxBus, noiseBuf, delay, delayGain;
  const vol = { music: 0.7, sfx: 0.85 };
  let run = null, timer = null;

  function init() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return null; }
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
    const master = ctx.createGain(); master.gain.value = 0.9;
    musicBus = ctx.createGain(); sfxBus = ctx.createGain();
    musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    delay = ctx.createDelay(1); delayGain = ctx.createGain(); delayGain.gain.value = 0.32;
    const fb = ctx.createGain(); fb.gain.value = 0.38; delay.connect(fb); fb.connect(delay); delay.connect(delayGain); delayGain.connect(musicBus);
    const len = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    setVol(vol.music, vol.sfx);
    return ctx;
  }
  function setVol(m, s) { vol.music = m; vol.sfx = s; if (ctx) { musicBus.gain.value = m * 0.9; sfxBus.gain.value = s; } }
  function resume() { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => { }); }

  // ---------- voices ----------
  function env(g, t, a, peak, d, end) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(end || 0.0001, 0.0001), t + a + d); }
  function osc(type, f, t, dur, dest, peak, a, d, detune) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (detune) o.detune.value = detune;
    env(g, t, a, peak, d); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05); return { o, g };
  }
  function noise(t, dur, dest, peak, hpf, bpf, q) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    let node = s; const g = ctx.createGain(); env(g, t, 0.001, peak, dur);
    if (hpf) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hpf; node.connect(f); node = f; }
    if (bpf) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = bpf; f.Q.value = q || 1; node.connect(f); node = f; }
    node.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function kick(t, d) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); env(g, t, 0.002, 1.0, 0.32); o.connect(g); g.connect(d); o.start(t); o.stop(t + 0.4); noise(t, 0.02, d, 0.25, 2500); }
  function snare(t, d) { noise(t, 0.16, d, 0.5, 1200, 2200, 0.7); osc('triangle', 190, t, 0.1, d, 0.35, 0.001, 0.09); }
  function hat(t, d, open, acc) { noise(t, open ? 0.18 : 0.045, d, (open ? 0.17 : 0.12) * (acc || 1), 7500); }
  function bass(t, f, dur, d) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 5; lp.frequency.setValueAtTime(1400, t); lp.frequency.exponentialRampToValueAtTime(200, t + dur);
    env(g, t, 0.004, 0.5, dur * 0.95, 0.001); lp.connect(g); g.connect(d);
    [['sawtooth', 0], ['square', -7]].forEach(([ty, dt]) => { const o = ctx.createOscillator(); o.type = ty; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); });
    osc('sine', f, t, dur, d, 0.5, 0.004, dur * 0.95);
  }
  function lead(t, f, dur, d, send) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(3600, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    env(g, t, 0.003, 0.17, dur, 0.001); lp.connect(g); g.connect(d); if (send) g.connect(delay);
    [-9, 9].forEach(dt => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); });
  }
  function pad(t, notes, dur, d) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1000; lp.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur); lp.connect(g); g.connect(d);
    notes.forEach(n => [-8, 8].forEach(dt => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); }));
  }

  // ---------- pattern ----------
  function makeSpec(id) {
    const m = MUSIC[id % MUSIC.length], r = rng(m.seed);
    const sc = SCALES[m.scale];
    const note = (deg) => m.root + sc[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7);
    const lp = []; for (let i = 0; i < 32; i++) lp.push(r() < (i % 4 === 0 ? 0.85 : i % 2 === 0 ? 0.6 : 0.38) ? Math.floor(r() * 6) : -1);
    const bp = []; for (let i = 0; i < 16; i++) bp.push([0, 3, 6, 10, 12].includes(i) ? 1 : (r() < 0.18 ? 1 : 0));
    const ex = []; for (let i = 0; i < 16; i++) ex.push(r() < 0.16);
    return { m, note, lp, bp, ex, sd: 60 / m.bpm / 4 };
  }
  function scheduleStep(R, i, t) {
    const S = R.spec, d = R.bus, s = i % 16, bar = Math.floor(i / 16), b8 = bar % 8;
    const inten = R.menu ? 0.5 : (bar < 1 ? 0 : b8 < 2 ? 1 : b8 < 4 ? 2 : b8 < 7 ? 3 : 2);
    const prog = S.m.prog, deg = prog[bar % prog.length];
    const tones = [deg, deg + 2, deg + 4, deg + 7, deg + 9, deg + 11];
    if (s === 0) { pad(t, [S.note(deg) + 12, S.note(deg + 2) + 12, S.note(deg + 4) + 12], S.sd * 16, d); if (b8 === 0 && bar > 0 && !R.menu) { noise(t, 0.9, d, 0.25, 4000); } }
    if (inten >= 1) {
      if (s % 4 === 0 || (S.ex[s] && inten >= 2 && s !== 14)) kick(t, d);
      if (s === 4 || s === 12) snare(t, d);
      if (s % 2 === 1) hat(t, d, false, s % 4 === 3 ? 1.2 : 0.8);
      if (s === 6 || s === 14) hat(t, d, true);
      if (inten >= 3 && s % 2 === 0) hat(t, d, false, 0.5);
      if (b8 === 7 && s >= 8 && inten >= 2) snare(t, d);
    } else if (inten > 0 && s % 4 === 0) hat(t, d, false, 0.6);
    if (inten >= 1 && S.bp[s]) bass(t, mtof(S.note(deg) - 12), S.sd * (S.bp[(s + 1) % 16] ? 1.6 : 2.6), d);
    if (inten >= 2 || R.menu) {
      const idx = S.lp[s + 16 * (bar % 2)];
      if (idx >= 0 && (inten >= 3 || (s % 2 === 0))) lead(t, mtof(S.note(tones[idx]) + 12), S.sd * 1.8, d, true);
    }
  }
  function pump() {
    const R = run; if (!R || !ctx) return;
    while (R.nextStep * R.spec.sd + R.t0 < ctx.currentTime + 0.25) {
      const t = R.t0 + R.nextStep * R.spec.sd;
      if (t >= ctx.currentTime - 0.01) scheduleStep(R, R.nextStep, Math.max(t, ctx.currentTime));
      R.nextStep++;
    }
  }
  // start music so that level-time `ts` plays after `delay` seconds; returns ctx time of level-time 0
  function startMusic(id, ts, opts) {
    if (!init()) return null; resume(); stopMusic(0.03);
    const spec = makeSpec(id), delayS = (opts && opts.delay) || 0.08;
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(musicBus);
    run = { spec, bus, menu: !!(opts && opts.menu), t0: ctx.currentTime + delayS - ts, nextStep: Math.ceil(ts / spec.sd - 1e-6) };
    pump(); clearInterval(timer); timer = setInterval(pump, 40);
    return run.t0;
  }
  function stopMusic(fade) {
    clearInterval(timer); timer = null;
    if (run && ctx) { const b = run.bus, t = ctx.currentTime; try { b.gain.cancelScheduledValues(t); b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(0.0001, t + (fade == null ? 0.25 : fade)); } catch (e) { } setTimeout(() => { try { b.disconnect(); } catch (e) { } }, ((fade == null ? 0.25 : fade) + 0.1) * 1000); }
    run = null;
  }
  function musicTime() { return run && ctx ? ctx.currentTime - run.t0 : null; }
  function beatLen(id) { return 60 / MUSIC[id % MUSIC.length].bpm; }

  // ---------- sfx ----------
  function sfx(name) {
    if (!ctx || vol.sfx <= 0) return; resume(); const t = ctx.currentTime, d = sfxBus;
    switch (name) {
      case 'jump': { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.09); env(g, t, 0.003, 0.22, 0.12); o.connect(g); g.connect(d); o.start(t); o.stop(t + 0.2); break; }
      case 'flip': { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(700, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.12); env(g, t, 0.003, 0.25, 0.14); o.connect(g); g.connect(d); o.start(t); o.stop(t + 0.2); break; }
      case 'pad': { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(1100, t + 0.14); env(g, t, 0.004, 0.16, 0.2); o.connect(g); g.connect(d); o.start(t); o.stop(t + 0.3); break; }
      case 'orb': osc('sine', 880, t, 0.3, d, 0.25, 0.002, 0.28); osc('sine', 1320, t, 0.3, d, 0.14, 0.002, 0.22); break;
      case 'portal': [440, 660, 880].forEach((f, i) => osc('triangle', f, t + i * 0.055, 0.25, d, 0.2, 0.004, 0.22)); break;
      case 'death': { noise(t, 0.5, d, 0.7, 300, 900, 0.5); const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.45); env(g, t, 0.002, 0.45, 0.5); o.connect(g); g.connect(d); o.start(t); o.stop(t + 0.6); kick(t, d); break; }
      case 'win': [523, 659, 784, 1047, 1319].forEach((f, i) => { osc('triangle', f, t + i * 0.09, 0.6, d, 0.25, 0.004, 0.55); osc('sine', f * 2, t + i * 0.09, 0.6, d, 0.08, 0.004, 0.5); }); break;
      case 'click': osc('square', 900, t, 0.06, d, 0.1, 0.001, 0.05); break;
      case 'select': osc('triangle', 600, t, 0.12, d, 0.18, 0.002, 0.1); osc('triangle', 900, t + 0.06, 0.12, d, 0.18, 0.002, 0.1); break;
    }
  }
  root.PRAudio = { init, resume, setVol, startMusic, stopMusic, musicTime, beatLen, sfx, MUSIC, get ctx() { return ctx; }, get t0() { return run ? run.t0 : null; }, get playing() { return !!run; } };
})(typeof window !== 'undefined' ? window : globalThis);
