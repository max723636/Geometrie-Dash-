/* PRISM RUSH 3D – game logic, scene building, UI */
(function () {
  'use strict';
  const LEVELS = window.PR_LEVELS, C = Sim.C, DT = C.DT, TW = 4, TAU = Math.PI * 2;
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const h2 = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  const { MESH, LAYER } = Gfx;

  // ------------------------------------------------------------------ save
  const KEY = 'prismrush.save.v1';
  const defSave = () => ({ best: [0, 0, 0, 0, 0], done: [0, 0, 0, 0, 0], attempts: [0, 0, 0, 0, 0], set: { quality: 'auto', music: 0.7, sfx: 0.85, cam: 0, vib: 1, shake: 1, fps: 0 }, skin: { c1: 0, c2: 1 } });
  let save;
  try { const raw = JSON.parse(localStorage.getItem(KEY) || '{}'); save = Object.assign(defSave(), raw); save.set = Object.assign(defSave().set, raw.set || {}); save.skin = Object.assign(defSave().skin, raw.skin || {}); } catch (e) { save = defSave(); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { } };

  // ------------------------------------------------------------------ colours / palettes
  function hsl(h, s, l) { h = (((h % 360) + 360) % 360) / 360; const f = (n) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; }
  const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const sc3 = (a, m) => [a[0] * m, a[1] * m, a[2] * m];
  function mkPal(h1, h2c, hz) {
    const skyMid = hsl(h2c, 0.8, 0.3), skyBot = hsl(h1, 0.7, 0.07);
    const l = [-0.35, 0.8, 0.5], ln = Math.hypot(l[0], l[1], l[2]);
    return {
      skyTop: hsl(h1 + 10, 0.75, 0.05), skyMid, skyBot, sun1: hsl(h2c + 30, 0.95, 0.68), sun2: hsl(h1 - 20, 0.95, 0.55), star: hsl(h2c, 0.3, 0.9),
      fog: sc3(mix3(skyMid, skyBot, 0.5), 0.75), fogDen: 0.0105, light: [l[0] / ln, l[1] / ln, l[2] / ln],
      skyAmb: sc3(hsl(h2c, 0.5, 0.42), 0.7), gndAmb: hsl(h1, 0.5, 0.16), rim: hsl(h2c, 0.9, 0.6), grid: hsl(h2c, 0.95, 0.58),
      block: hsl(h1, 0.6, 0.26), hazard: hsl(hz, 0.95, 0.55), floor: hsl(h1, 0.55, 0.07), ceil: hsl(h1, 0.5, 0.1),
      a1: hsl(h1, 0.95, 0.6), a2: hsl(h2c, 0.95, 0.6), tower: hsl(h1, 0.5, 0.09),
    };
  }
  const PALS = [
    [mkPal(175, 265, 345), mkPal(200, 310, 350), mkPal(150, 230, 350)],
    [mkPal(300, 190, 20), mkPal(265, 330, 60), mkPal(205, 295, 30)],
    [mkPal(215, 285, 350), mkPal(190, 320, 45), mkPal(245, 175, 10)],
    [mkPal(18, 48, 190), mkPal(350, 28, 170), mkPal(40, 8, 200)],
    [mkPal(280, 140, 355), mkPal(320, 85, 180), mkPal(255, 190, 25)],
  ];
  const MODE_COL = [[0.35, 1.0, 0.55], [1.0, 0.35, 0.85], [1.0, 0.6, 0.2], [0.35, 0.65, 1.0]];
  const SKINS = [[0.1, 0.9, 1], [1, 0.2, 0.8], [0.5, 1, 0.2], [1, 0.55, 0.1], [1, 0.9, 0.2], [0.6, 0.3, 1], [0.95, 0.95, 1], [1, 0.2, 0.3], [0.2, 0.4, 1], [0.2, 1, 0.7]];
  function copyPal(p) { const o = {}; for (const k in p) o[k] = Array.isArray(p[k]) ? p[k].slice() : p[k]; return o; }
  function lerpPal(d, s, k) { for (const key in s) { const a = d[key], b = s[key]; if (Array.isArray(b)) { for (let i = 0; i < b.length; i++) a[i] += (b[i] - a[i]) * k; } else d[key] += (b - a) * k; } }

  // ------------------------------------------------------------------ renderer + perf
  const canvas = $('c');
  let R = null;
  try { R = Gfx.create(canvas); } catch (e) { console.error(e); $('err').textContent = 'Grafikfehler: ' + e.message; $('err').classList.remove('hide'); }
  if (!R) { $('err').textContent = 'WebGL 2 wird von diesem Gerät/Browser nicht unterstützt.'; $('err').classList.remove('hide'); return; }
  const PERF = [{ q: 2, s: 1.0 }, { q: 2, s: 0.8 }, { q: 1, s: 0.8 }, { q: 1, s: 0.65 }, { q: 0, s: 0.65 }, { q: 0, s: 0.5 }];
  const perf = { idx: ((navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)) ? 2 : 0, q: 2, scale: 1, auto: true, ema: 0.016, slow: 0, frames: 0 };
  function applyPerf() {
    const qs = save.set.quality; perf.auto = qs === 'auto';
    let p;
    if (qs === 'ultra') p = { q: 3, s: 1.0 }; else if (qs === 'high') p = PERF[0]; else if (qs === 'mid') p = PERF[2]; else if (qs === 'low') p = PERF[4]; else p = PERF[perf.idx];
    perf.q = p.q; perf.scale = p.s; R.setQuality(p.q); resize();
  }
  function resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, perf.q >= 3 ? 3 : 2.5);
    let sc = perf.scale * dpr; sc = Math.min(sc, Math.sqrt((perf.q >= 3 ? 4.2e6 : 2.3e6) / (w * h)));
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; R.resize(w * sc, h * sc);
    $('rotate').classList.toggle('hide', w >= h * 0.95);
  }
  addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 150));

  // ------------------------------------------------------------------ level runtime
  let L = null, li = 0, PAL = null, curPal = null, secIdx = 0;
  function loadLevel(i) {
    li = i; L = LEVELS[i]; Sim.prepareLevel(L);
    L._pg = L.portals.map((p) => {
      let k = 0; for (let j = 0; j < L.sections.length; j++) if (Math.abs(L.sections[j].x0 - p[0]) < 0.01) k = j;
      const a = L.sections[k], b = L.sections[k - 1] || a; return { x: p[0], mode: p[1], h: Math.max(6, a.cY, b.cY) };
    });
    PAL = PALS[i]; curPal = copyPal(PAL[L.sections[0].pal || 0]);
  }
  function sectionAt(x) { let k = 0; for (let j = 0; j < L.sections.length; j++) if (L.sections[j].x0 <= x) k = j; return k; }

  // ------------------------------------------------------------------ game state
  const G = {
    state: 'attract', st: null, prev: { x: 0, y: 0 }, accum: 0, hold: 0, t: 0, practice: false, practiceSel: false, cp: null, nextCp: 0, attempt: 1,
    deadT: 0, shake: 0, flash: 0, ab: 0, pulse: 0, bot: null, runTime: 0, camBlend: null, winT: 0, test: null,
  };
  const V = { rot: 0, tilt: 0, squash: 0, onGround: true, pop: 0, trailT: 0, wAng: 0, spin: 0 };
  const inp = { held: false, edge: false, latch: 0 };
  const ptrs = new Set();

  function newBot(i) { const d = LEVELS[i].demo; return { K: d.K, t: d.t, i: 0, ti: 0, held: false, edge: false }; }
  function botStep(b) {
    if (b.i % b.K === 0) { const idx = b.i / b.K; while (b.ti < b.t.length && b.t[b.ti] <= idx) b.ti++; const held = (b.ti & 1) === 1; b.edge = held && !b.held; b.held = held; }
    const e = b.i % b.K === 0 && b.edge; b.i++; return e;
  }

  // ------------------------------------------------------------------ particles
  const MAXP = 900, P = { n: 0, a: new Float32Array(MAXP * 14), solid: new Uint8Array(MAXP), kind: new Uint8Array(MAXP) };
  // layout: x y z vx vy vz life max size r g b grav rot
  function emit(x, y, z, vx, vy, vz, life, size, col, grav, kind, solid) {
    if (P.n >= MAXP) return; const o = P.n * 14, a = P.a;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = vx; a[o + 4] = vy; a[o + 5] = vz; a[o + 6] = life; a[o + 7] = life; a[o + 8] = size; a[o + 9] = col[0]; a[o + 10] = col[1]; a[o + 11] = col[2]; a[o + 12] = grav; a[o + 13] = Math.random() * 6;
    P.solid[P.n] = solid ? 1 : 0; P.kind[P.n] = kind || 0; P.n++;
  }
  function updateParticles(dt) {
    const a = P.a;
    for (let i = 0; i < P.n; i++) {
      const o = i * 14; a[o + 6] -= dt;
      if (a[o + 6] <= 0) { const l = (P.n - 1) * 14; for (let k = 0; k < 14; k++) a[o + k] = a[l + k]; P.solid[i] = P.solid[P.n - 1]; P.kind[i] = P.kind[P.n - 1]; P.n--; i--; continue; }
      a[o + 4] -= a[o + 12] * dt; a[o] += a[o + 3] * dt; a[o + 1] += a[o + 4] * dt; a[o + 2] += a[o + 5] * dt;
      if (P.solid[i] && a[o + 1] < 0.1 && a[o + 4] < 0 && Math.abs(a[o + 2]) < TW / 2) { a[o + 1] = 0.1; a[o + 4] *= -0.4; a[o + 3] *= 0.8; a[o + 5] *= 0.8; }
    }
  }
  const rings = [];
  function drawParticles() {
    const a = P.a;
    for (let i = 0; i < P.n; i++) {
      const o = i * 14, k = a[o + 6] / a[o + 7], s = a[o + 8];
      if (P.solid[i]) R.push(LAYER.OPAQUE, MESH.CUBE, a[o], a[o + 1], a[o + 2], a[o + 13] + G.t * 3, s * Math.min(1, k * 3), s * Math.min(1, k * 3), s * Math.min(1, k * 3), a[o + 13] * 2 + G.t * 2, a[o + 9], a[o + 10], a[o + 11], 1, 0.35, 1.6, 0, 0);
      else R.push(LAYER.ADD, P.kind[i] ? MESH.SPHERE : MESH.CUBE, a[o], a[o + 1], a[o + 2], a[o + 13], s * (0.3 + 0.7 * k), s * (0.3 + 0.7 * k), s * (0.3 + 0.7 * k), a[o + 13], a[o + 9], a[o + 10], a[o + 11], k, 1.2, 0, 1, 0);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.age += 0; const k = r.t / r.life; if (k >= 1) { rings.splice(i, 1); continue; }
      const s = lerp(r.s0, r.s1, 1 - Math.pow(1 - k, 2));
      R.push(LAYER.ADD, MESH.TORUS, r.x, r.y, 0, 0, s, s, 1.4, 0, r.c[0], r.c[1], r.c[2], (1 - k) * 0.9, 1.5, 0, 1, 0);
    }
  }
  function updateRings(dt) { for (const r of rings) r.t += dt; }
  const vib = (ms) => { if (!save.set.vib) return; try { if (window.Android && Android.vibrate) Android.vibrate(ms); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } };

  // ------------------------------------------------------------------ attempts
  function simTime() { return G.st.x / L.speed; }
  function startMusicAt(ts, delay) { PRAudio.startMusic(li, ts, { delay }); }
  function startAttempt(fromCp) {
    const s = fromCp && G.cp ? Sim.clone(G.cp) : Sim.newState(L, 0);
    s.alive = true; s.win = false; s.h = false; s.buf = 0; s.jumped = s.flipped = s.hitPad = s.hitOrb = s.modeChanged = false;
    G.st = s; G.prev = { x: s.x, y: s.y }; G.accum = 0; G.state = 'play'; G.hold = 0.14; G.runTime = 0;
    if (fromCp && G.cp) { let k = 0; while (k < L.checkpoints.length && L.checkpoints[k] <= s.x + 0.01) k++; G.nextCp = k; } else G.nextCp = 0;
    V.rot = 0; V.tilt = 0; V.squash = 0; V.onGround = true; V.pop = 0; V.wAng = 0;
    P.n = 0; rings.length = 0; inp.latch = 0; G.shake = 0;
    if (!G.bot) startMusicAt(s.x / L.speed, G.hold);
  }
  function startLevel(i, practice) {
    loadLevel(i); G.practice = !!practice; G.cp = null; G.nextCp = 0; G.attempt = 1; G.bot = null; G.winT = 0;
    save.attempts[i] = (save.attempts[i] || 0); persist();
    hideAllScreens(); $('hud').classList.remove('hide'); $('prac').classList.toggle('hide', !G.practice);
    updateHud(true); startAttempt(false); camSnap();
  }
  function onDeath() {
    const s = G.st; G.state = 'dead'; G.deadT = 0.85; G.attempt++;
    const pct = clamp(s.x / L.length * 100, 0, 100);
    if (!G.practice && pct > save.best[li]) { save.best[li] = Math.floor(pct); }
    if (!G.practice) save.attempts[li]++;
    persist();
    const dim = Sim.DIMS[s.mode], cx = s.x, cy = Math.max(-1.5, s.y + dim[1] / 2);
    const c1 = SKINS[save.skin.c1], c2 = SKINS[save.skin.c2];
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * TAU, b = Math.random() * Math.PI, sp = 4 + Math.random() * 9;
      emit(cx, cy, (Math.random() - 0.5) * 1.5, Math.cos(a) * Math.sin(b) * sp - 2, Math.abs(Math.cos(b)) * sp * 0.8 + 3, Math.sin(a) * Math.sin(b) * sp * 0.6, 1.0 + Math.random() * 0.8, 0.12 + Math.random() * 0.22, i % 2 ? c1 : c2, 30, 0, true);
    }
    for (let i = 0; i < 40; i++) { const a = Math.random() * TAU, sp = 3 + Math.random() * 14; emit(cx, cy, 0, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.5) * 6, 0.4 + Math.random() * 0.5, 0.14, i % 2 ? c1 : [1, 1, 1], 0, 1, false); }
    rings.push({ x: cx, y: cy, t: 0, life: 0.55, s0: 1, s1: 12, c: c1 }, { x: cx, y: cy, t: 0, life: 0.4, s0: 0.5, s1: 7, c: [1, 1, 1] });
    G.shake = 1; G.flash = 0.8; G.ab = 1; PRAudio.sfx('death'); PRAudio.stopMusic(0.12); vib(70);
    updateHud(true);
    if (G.test) G.test.deaths.push({ x: s.x, y: s.y, mode: s.mode });
  }
  function onWin() {
    G.state = 'win'; G.winT = 0; PRAudio.stopMusic(0.8); PRAudio.sfx('win'); vib(40);
    const c = [SKINS[save.skin.c1], SKINS[save.skin.c2], [1, 1, 1], [1, 0.9, 0.3]];
    for (let i = 0; i < 160; i++) { emit(L.length - 1 + Math.random() * 3, 6 + Math.random() * 5, (Math.random() - 0.5) * 4, (Math.random() - 0.3) * 7, 2 + Math.random() * 8, (Math.random() - 0.5) * 7, 1.6 + Math.random() * 1.4, 0.16 + Math.random() * 0.14, c[i & 3], 9, 0, true); }
    if (!G.practice) { save.best[li] = 100; save.done[li] = 1; save.attempts[li]++; persist(); }
    G.flash = 0.5;
    if (G.test) G.test.won = true;
    setTimeout(() => { if (G.state === 'win') showWin(); }, 1500);
  }

  // ------------------------------------------------------------------ sim stepping
  let lastJumpSfx = 0;
  function stepOnce(held, edge) {
    const st = G.st; G.prev.x = st.x; G.prev.y = st.y;
    Sim.step(L, st, held, edge, DT);
    G.runTime += DT;
    if (st.jumped) { st.jumped = false; V.onGround = false; if (G.t - lastJumpSfx > 0.06) { PRAudio.sfx('jump'); lastJumpSfx = G.t; } const c = SKINS[save.skin.c2]; for (let i = 0; i < 5; i++) emit(st.x - 0.3, st.y + 0.05, (Math.random() - 0.5) * 1.2, -1 - Math.random() * 3, Math.random() * 2, 0, 0.3, 0.09, c, 0, 0, false); }
    if (st.flipped) { st.flipped = false; PRAudio.sfx('flip'); vib(8); }
    if (st.hitPad) { st.hitPad = false; PRAudio.sfx('pad'); rings.push({ x: st.x, y: st.y + 0.2, t: 0, life: 0.35, s0: 0.8, s1: 4, c: [1, 0.85, 0.2] }); }
    if (st.hitOrb) { st.hitOrb = false; PRAudio.sfx('orb'); rings.push({ x: st.x, y: st.y + 0.5, t: 0, life: 0.35, s0: 0.8, s1: 4.5, c: [1, 0.85, 0.2] }); }
    if (st.modeChanged) { st.modeChanged = false; PRAudio.sfx('portal'); V.pop = 1; V.rot = 0; V.tilt = 0; const mc = MODE_COL[st.mode]; rings.push({ x: st.x, y: st.y + 0.5, t: 0, life: 0.6, s0: 1, s1: 9, c: mc }); for (let i = 0; i < 24; i++) { const a = Math.random() * TAU, sp = 3 + Math.random() * 7; emit(st.x, st.y + 0.5, 0, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - 0.5) * 4, 0.6, 0.12, mc, 0, 0, false); } vib(15); }
    if (G.practice && G.nextCp < L.checkpoints.length) {
      const cx = L.checkpoints[G.nextCp];
      if (st.x > cx + 3) G.nextCp++;
      else if (st.x >= cx && ((st.mode === 0 || st.mode === 2) ? st.grounded : true)) { G.cp = Sim.clone(st); G.nextCp++; PRAudio.sfx('click'); rings.push({ x: st.x, y: 1, t: 0, life: 0.5, s0: 1, s1: 6, c: [0.3, 1, 0.5] }); }
    }
  }
  function stepPlay(dt) {
    if (G.hold > 0) { G.hold -= dt; return; }
    const st = G.st; let scale = 1;
    if (!G.bot) {
      const mt = PRAudio.musicTime();
      if (mt !== null) { const err = mt - simTime(); if (Math.abs(err) > 0.16) { startMusicAt(simTime(), 0.05); G.hold = 0.05; return; } scale = 1 + clamp(err * 0.3, -0.04, 0.04); }
    }
    G.accum += dt * scale; let n = 0;
    while (G.accum >= DT && n < 30) {
      let held, edge;
      if (G.bot) { edge = botStep(G.bot); held = G.bot.held; } else { held = inp.held || inp.latch > 0; edge = inp.edge; inp.edge = false; if (inp.latch > 0) inp.latch--; }
      stepOnce(held, edge); G.accum -= DT; n++;
      if (!st.alive) { onDeath(); return; }
      if (st.win) { onWin(); return; }
    }
    if (n >= 30) G.accum = 0;
  }
  function stepAttract(dt) {
    if (!G.st) return;
    if (!G.bot) G.bot = newBot(0);
    G.accum += dt; let n = 0; const st = G.st;
    while (G.accum >= DT && n < 30) {
      const edge = botStep(G.bot); G.prev.x = st.x; G.prev.y = st.y; Sim.step(L, st, G.bot.held, edge, DT); G.accum -= DT; n++;
      if (st.jumped) { st.jumped = false; V.onGround = false; }
      st.flipped = st.hitPad = st.hitOrb = false; if (st.modeChanged) { st.modeChanged = false; V.pop = 1; V.rot = 0; }
      if (!st.alive || st.win || st.x > 200) { resetAttract(); return; }
    }
    if (n >= 30) G.accum = 0;
  }
  function resetAttract() {
    loadLevel(0); G.bot = newBot(0); G.st = Sim.newState(L, 0); G.prev = { x: 0, y: 0 }; G.accum = 0; V.rot = 0; V.tilt = 0; V.onGround = true; camSnap();
  }

  // ------------------------------------------------------------------ camera
  const CAMS = [
    [{ ox: -7.8, ey: 3.8, ez: 9.0, tx: 7.5, ty: 1.3, tz: -0.4, fov: 60 }, { ox: -8.2, ey: 4.6, ez: 10.2, tx: 7.0, ty: 2.9, tz: -0.4, fov: 62 }, { ox: -9.2, ey: 6.0, ez: 13.2, tx: 6.5, ty: 3.9, tz: -0.4, fov: 64 }],
    [{ ox: -10.5, ey: 4.6, ez: 2.4, tx: 9.0, ty: 1.8, tz: -0.1, fov: 66 }, { ox: -10.8, ey: 5.2, ez: 3.0, tx: 8.5, ty: 3.2, tz: -0.1, fov: 66 }, { ox: -11.5, ey: 6.6, ez: 3.6, tx: 8.0, ty: 4.2, tz: 0, fov: 68 }],
    [{ ox: 1.5, ey: 4.0, ez: 17, tx: 3.2, ty: 2.6, tz: 0, fov: 48 }, { ox: 1.8, ey: 4.6, ez: 18.5, tx: 3.3, ty: 3.2, tz: 0, fov: 50 }, { ox: 2.5, ey: 5.4, ez: 22.5, tx: 3.5, ty: 4.4, tz: 0, fov: 53 }],
  ];
  const cam = { ox: -7.8, ey: 3.8, ez: 9.0, tx: 7.5, ty: 1.3, tz: -0.4, fov: 60, dy: 0, x: 0, roll: 0 };
  const CLS = [0, 2, 1, 2];
  function camTarget(mode) { return CAMS[(G.state === 'attract' ? 0 : save.set.cam) % 3][CLS[mode]]; }
  function camSnap() { const st = G.st; if (!st) return; const t = camTarget(st.mode); Object.assign(cam, t); cam.dy = 0; cam.x = st.x; }
  function updateCam(dt, px, py, mode) {
    const t = camTarget(mode), k = 1 - Math.exp(-dt * 2.6);
    for (const key of ['ox', 'ey', 'ez', 'tx', 'ty', 'tz', 'fov']) cam[key] += (t[key] - cam[key]) * k;
    const wantDy = mode === 0 || mode === 2 ? clamp(py - 1.2, 0, 7) * 0.62 : 0;
    cam.dy += (wantDy - cam.dy) * (1 - Math.exp(-dt * 3.2));
    cam.x = px;
  }

  // ------------------------------------------------------------------ scene drawing
  const O = LAYER.OPAQUE, SC = LAYER.SCENERY, FL = LAYER.FLOOR, AD = LAYER.ADD;
  function drawLevel(camX, pal, beat, t, showCp) {
    const x0 = camX - 16, x1 = camX + 118, bl = L.blocks;
    const reflectA = R.reflect ? 0.72 : 1;
    for (let i = 0; i < bl.length; i++) {
      const b = bl[i]; if (b[0] > x1 || b[0] + b[2] < x0) continue;
      const a = Math.max(b[0], x0 - 4), z = Math.min(b[0] + b[2], x1 + 4), w = z - a; if (w <= 0) continue; const cx = (a + z) / 2;
      if (b[4] === 1) R.push(FL, MESH.CUBE, cx, -0.5, 0, 0, w, 1, TW, 0, pal.floor[0], pal.floor[1], pal.floor[2], reflectA, 0, 1.0, 2, 0);
      else if (b[4] === 2) R.push(O, MESH.CUBE, cx, b[1] + 0.5, 0, 0, w, 1, TW, 0, pal.ceil[0], pal.ceil[1], pal.ceil[2], 1, 0.15, 1.1, 0, 0);
      else R.push(O, MESH.CUBE, b[0] + b[2] / 2, b[1] + b[3] / 2, 0, 0, b[2], b[3], TW, 0, pal.block[0], pal.block[1], pal.block[2], 1, 0.12, 1.15, 0, 0);
    }
    const sp = L.spikes;
    for (let i = 0; i < sp.length; i++) {
      const s = sp[i]; if (s[0] > x1 || s[0] < x0) continue;
      R.push(O, MESH.SPIKES, s[0] + 0.5, s[1] + (s[2] ? 1 : 0), 0, s[2] ? Math.PI : 0, 1, 1, 1, 0, pal.hazard[0], pal.hazard[1], pal.hazard[2], 1, 0.6, 1.6, 0, 0);
    }
    for (const p of L.pads) {
      if (p[0] > x1 || p[0] < x0) continue;
      R.push(O, MESH.CUBE, p[0] + 0.5, p[1] + 0.07, 0, 0, 0.9, 0.14, 1.6, 0, 1, 0.85, 0.2, 1, 1.0, 1.2, 1, 0);
      for (let k = 0; k < 2; k++) { const f = (t * 2 + k * 0.5) % 1; R.push(AD, MESH.ARROW, p[0] + 0.5, p[1] + 0.3 + f * 0.9, 0, Math.PI / 2, 0.55, 0.4, 0.8, 0, 1, 0.8, 0.2, 1 - f, 1.0, 0, 1, 0); }
    }
    for (const o of L.orbs) {
      if (o[0] > x1 || o[0] < x0) continue; const bob = Math.sin(t * 3 + o[0]) * 0.08;
      R.push(O, MESH.SPHERE, o[0], o[1] + bob, 0, 0, 0.55, 0.55, 0.55, 0, 1, 0.85, 0.2, 1, 1.0, 0, 1, 0);
      R.push(O, MESH.TORUS, o[0], o[1] + bob, 0, 0, 1.3, 1.3, 1.3, t * 2 + o[0], 1, 0.9, 0.3, 1, 1.0, 0, 1, 0);
      R.push(AD, MESH.SPHERE, o[0], o[1] + bob, 0, 0, 1.7 + beat * 0.3, 1.7 + beat * 0.3, 1.7 + beat * 0.3, 0, 1, 0.8, 0.2, 0.22, 0, 0, 1, 0);
    }
    for (const g of L._pg) {
      if (g.x > x1 || g.x < x0) continue; const mc = MODE_COL[g.mode];
      R.push(O, MESH.TORUS, g.x, g.h / 2, 0, 0, TW + 1.0, g.h, 1.2, Math.PI / 2, mc[0], mc[1], mc[2], 1, 1.2, 0, 1, 0);
      R.push(AD, MESH.CUBE, g.x, g.h / 2, 0, 0, 0.1, g.h - 0.2, TW + 0.8, 0, mc[0], mc[1], mc[2], 0.1 + beat * 0.08, 0, 0, 1, 0);
      if (Math.random() < 0.5) emit(g.x + (Math.random() - 0.5) * 0.4, Math.random() * g.h, (Math.random() - 0.5) * TW, 0, 1 + Math.random() * 2, 0, 0.7, 0.1, mc, 0, 0, false);
    }
    if (showCp) for (const c of L.checkpoints) {
      if (c > x1 || c < x0) continue; const reached = G.cp && G.cp.x >= c;
      const col = reached ? [0.3, 1, 0.5] : [0.5, 0.6, 0.7], bob = Math.sin(t * 3 + c) * 0.1;
      R.push(O, MESH.PYRAMID, c, 1.7 + bob, 0, 0, 0.5, 0.5, 0.5, t, col[0], col[1], col[2], 1, 1, 1.2, 1, 0);
      R.push(O, MESH.PYRAMID, c, 1.7 + bob, 0, Math.PI, 0.5, 0.5, 0.5, t, col[0], col[1], col[2], 1, 1, 1.2, 1, 0);
    }
    // finish gate
    const fx = L.length;
    if (fx < x1 + 10 && fx > x0) {
      const hue = (t * 80) % 360, cc = hsl(hue, 0.9, 0.6);
      for (const zz of [-TW / 2 - 0.6, TW / 2 + 0.6]) R.push(O, MESH.CUBE, fx, 5, zz, 0, 0.7, 10, 0.7, 0, 0.9, 0.9, 1, 1, 0.5, 1.4, 0, 0);
      R.push(O, MESH.CUBE, fx, 10.2, 0, 0, 0.7, 0.7, TW + 2.5, 0, 0.9, 0.9, 1, 1, 0.5, 1.4, 0, 0);
      R.push(AD, MESH.CUBE, fx, 5, 0, 0, 0.12, 10, TW + 0.8, 0, cc[0], cc[1], cc[2], 0.16, 0, 0, 1, 0);
      R.push(O, MESH.TORUS, fx, 5, 0, 0, TW + 1.4, 10, 1.4, Math.PI / 2, cc[0], cc[1], cc[2], 1, 1.2, 0, 1, 0);
    }
  }
  function drawScenery(camX, pal, beat, t) {
    const CH = 8, c0 = Math.floor((camX - 20) / CH), c1 = Math.floor((camX + 125) / CH), sd = li * 57.3;
    const tallK = [0.7, 1.1, 1.0, 0.9, 1.25][li];
    for (let c = c0; c <= c1; c++) {
      const bx = c * CH + CH / 2;
      // rails + posts
      const pulse = 0.5 + beat * 0.9;
      for (const zz of [-TW / 2 - 0.12, TW / 2 + 0.12]) {
        R.push(O, MESH.CUBE, bx, 0.28, zz, 0, CH - 0.15, 0.14, 0.14, 0, pal.a1[0], pal.a1[1], pal.a1[2], 1, pulse, 0.6, 1, 0);
      }
      for (let i = 0; i < 2; i++) { const px = c * CH + i * 4 + 0.5; for (const zz of [-TW / 2 - 0.12, TW / 2 + 0.12]) R.push(O, MESH.CUBE, px, 0.5, zz, 0, 0.16, 1.0, 0.16, 0, pal.a2[0] * 0.5, pal.a2[1] * 0.5, pal.a2[2] * 0.5, 1, 0.5, 0.9, 0, 0); }
      // far towers
      for (let i = 0; i < 3; i++) {
        const r1 = h2(c + sd, i * 3 + 1), r2 = h2(c + sd, i * 3 + 2), r3 = h2(c + sd, i * 3 + 3);
        const w = 2.2 + r1 * 3.8, dp = 2.4 + r2 * 3.6, z = -(TW / 2 + 3.2 + i * 5.5 + r3 * 4);
        const top = (2 + h2(c * 7.1 + sd, i + 9) * 30 * tallK) * (0.45 + i * 0.35) - 0.5 * (i === 0 ? 1 : 0), bottom = -18;
        R.push(SC, MESH.CUBE, c * CH + r1 * CH, (top + bottom) / 2, z, 0, w, top - bottom, dp, 0, pal.tower[0], pal.tower[1], pal.tower[2], 1, 0.12, 0.35, 3, r2 * 100 + i);
        if (r3 > 0.62) R.push(SC, MESH.CUBE, c * CH + r1 * CH, top + 1.2, z, 0, 0.18, 2.4, 0.18, 0, pal.a2[0], pal.a2[1], pal.a2[2], 1, 1, 0, 1, 0);
      }
      // low city below the track on the camera side
      for (let i = 0; i < 2; i++) {
        const r1 = h2(c + sd, i + 31), r2 = h2(c + sd, i + 41), r3 = h2(c + sd, i + 51);
        const w = 2 + r1 * 3, top = -2.2 - r2 * 5.5, z = TW / 2 + 3.5 + i * 6 + r3 * 4;
        R.push(SC, MESH.CUBE, c * CH + r1 * CH, (top - 18) / 2, z, 0, w, top + 18, 2 + r2 * 3, 0, pal.tower[0], pal.tower[1], pal.tower[2], 1, 0.12, 0.3, 3, r1 * 77);
      }
      // floating shard
      const rs = h2(c + sd, 71);
      if (rs > 0.35) {
        const s = 0.9 + h2(c + sd, 72) * 2.2, z = -(TW / 2 + 5 + h2(c + sd, 73) * 14), y = 5 + h2(c + sd, 74) * 14;
        const cc = h2(c + sd, 75) > 0.5 ? pal.a1 : pal.a2;
        R.push(O, MESH.PYRAMID, c * CH + 3, y + Math.sin(t + c) * 0.4, z, 0, s, s * 1.4, s, t * 0.6 + c, cc[0] * 0.6, cc[1] * 0.6, cc[2] * 0.6, 1, 0.6, 1.2, 0, 0);
        R.push(O, MESH.PYRAMID, c * CH + 3, y + Math.sin(t + c) * 0.4, z, Math.PI, s, s * 1.4, s, t * 0.6 + c, cc[0] * 0.6, cc[1] * 0.6, cc[2] * 0.6, 1, 0.6, 1.2, 0, 0);
      }
      // light pillars
      if (h2(c + sd, 81) > 0.72) { const z = -(TW / 2 + 6 + h2(c + sd, 82) * 12), cc = h2(c + sd, 83) > 0.5 ? pal.a1 : pal.a2; R.push(AD, MESH.CUBE, c * CH + 2, 12, z, 0, 0.35, 60, 0.35, 0, cc[0], cc[1], cc[2], 0.3 + beat * 0.25, 0, 0, 1, 0); }
    }
  }
  function drawPlayer(px, py, dt, pal) {
    const st = G.st, mode = st.mode, dim = Sim.DIMS[mode], cy = py + dim[1] / 2;
    const c1 = SKINS[save.skin.c1], c2 = SKINS[save.skin.c2];
    V.pop = Math.max(0, V.pop - dt * 4); V.squash = Math.max(0, V.squash - dt * 6);
    const pop = 1 + V.pop * 0.3;
    // aura
    R.push(AD, MESH.SPHERE, px, cy, 0, 0, 2.8 * pop, 2.8 * pop, 2.8 * pop, 0, c1[0], c1[1], c1[2], 0.2 + G.pulse * 0.1, 0, 0, 1, 0);
    if (mode === 0) {
      const sq = V.squash;
      R.push(O, MESH.CUBE, px, cy - sq * 0.06, 0, V.rot, pop * (1 + sq * 0.12), pop * (1 - sq * 0.12), 0.96, 0, c1[0], c1[1], c1[2], 1, 0.25, 1.7, 0, 0);
      R.push(O, MESH.CUBE, px, cy - sq * 0.06, 0, V.rot + Math.PI / 4, 0.5 * pop, 0.5 * pop, 1.0, 0, c2[0], c2[1], c2[2], 1, 1.0, 0, 1, 0);
      R.push(O, MESH.CUBE, px, cy - sq * 0.06, 0, V.rot, 0.2 * pop, 0.2 * pop, 1.04, 0, 1, 1, 1, 1, 1.5, 0, 1, 0);
    } else if (mode === 2) {
      R.push(O, MESH.SPHERE, px, cy, 0, V.rot, pop, pop, pop, 0, c1[0], c1[1], c1[2], 1, 0.3, 0, 0, 0);
      R.push(O, MESH.CUBE, px, cy, 0, V.rot, 1.0 * pop, 0.15 * pop, 1.06, 0, c2[0], c2[1], c2[2], 1, 1, 0, 1, 0);
      R.push(O, MESH.CUBE, px, cy, 0, V.rot, 0.15 * pop, 1.0 * pop, 1.06, 0, c2[0], c2[1], c2[2], 1, 1, 0, 1, 0);
      R.push(O, MESH.CUBE, px, cy, 0, V.rot, 0.28 * pop, 0.28 * pop, 1.08, 0, 1, 1, 1, 1, 1.5, 0, 1, 0);
    } else if (mode === 1) {
      const a = V.tilt, ca = Math.cos(a), sa = Math.sin(a), loc = (dx, dy) => [px + dx * ca - dy * sa, cy + dx * sa + dy * ca];
      let q = loc(0, 0); R.push(O, MESH.ARROW, q[0], q[1], 0, a, 1.5 * pop, 0.6 * pop, 0.7 * pop, 0, c1[0], c1[1], c1[2], 1, 0.3, 1.7, 0, 0);
      q = loc(-0.15, 0.2); R.push(O, MESH.SPHERE, q[0], q[1], 0, a, 0.7 * pop, 0.42 * pop, 0.5 * pop, 0, c2[0], c2[1], c2[2], 1, 1, 0, 1, 0);
      for (const zz of [-0.42, 0.42]) { q = loc(-0.3, -0.12); R.push(O, MESH.ARROW, q[0], q[1], zz, a, 0.8 * pop, 0.14, 0.4, 0, c2[0] * 0.8, c2[1] * 0.8, c2[2] * 0.8, 1, 0.8, 1.5, 0, 0); }
      q = loc(-0.95, 0); const fl = 0.7 + Math.random() * 0.5; R.push(AD, MESH.ARROW, q[0], q[1], 0, a + Math.PI, fl, 0.3, 0.3, 0, 1, 0.65, 0.2, 1, 1, 0, 1, 0);
      if (Math.random() < 0.6 && G.state === 'play') emit(q[0], q[1], (Math.random() - 0.5) * 0.4, -5 - Math.random() * 3, (Math.random() - 0.5) * 1.2, 0, 0.4, 0.1, c2, 0, 0, false);
    } else {
      R.push(O, MESH.ARROW, px, cy, 0, V.wAng, 0.95 * pop, 0.7 * pop, 0.4 * pop, 0, c1[0], c1[1], c1[2], 1, 0.5, 1.8, 0, 0);
      R.push(O, MESH.ARROW, px, cy, 0, V.wAng, 0.55 * pop, 0.36 * pop, 0.46 * pop, 0, c2[0], c2[1], c2[2], 1, 1, 0, 1, 0);
      if (G.state === 'play') emit(px - 0.3, cy, 0, 0, 0, 0, 0.5, 0.16, c1, 0, 1, false);
    }
    if (mode === 0 && st.grounded && G.state === 'play' && Math.random() < 0.55) emit(px - 0.45, st.y + 0.05, (Math.random() - 0.5) * 0.8, -3 - Math.random() * 2, 0.8 + Math.random() * 2.2, 0, 0.32, 0.08, c2, 6, 0, false);
    if (mode === 2 && G.state === 'play' && Math.random() < 0.3) emit(px - 0.3, cy - st.gdir * 0.45, 0, -2, 0, 0, 0.3, 0.08, c1, 0, 0, false);
  }
  function updateVisuals(dt) {
    const st = G.st; if (!st) return;
    if (st.mode === 0) {
      if (!st.grounded) { V.rot -= dt * Math.PI / 0.379 * 1.0; V.onGround = false; }
      else { if (!V.onGround) { V.onGround = true; V.squash = 1; for (let i = 0; i < 4; i++) emit(st.x - 0.3, st.y + 0.05, (Math.random() - 0.5), -2 - Math.random() * 2, 0.5 + Math.random(), 0, 0.3, 0.08, SKINS[save.skin.c2], 4, 0, false); }
        const tr = Math.round(V.rot / (Math.PI / 2)) * (Math.PI / 2); V.rot += (tr - V.rot) * (1 - Math.exp(-dt * 28)); }
    } else if (st.mode === 2) { V.rot -= dt * (L.speed / 0.5) * st.gdir; if (st.grounded && !V.onGround) { V.onGround = true; V.squash = 0.6; } if (!st.grounded) V.onGround = false; }
    else if (st.mode === 1) { V.tilt += (clamp(st.vy * 0.055, -0.75, 0.75) - V.tilt) * (1 - Math.exp(-dt * 14)); }
    else { const dy = (st.y - G.prev.y) / DT; V.wAng += (Math.atan2(dy, L.speed) - V.wAng) * (1 - Math.exp(-dt * 30)); }
  }

  // ------------------------------------------------------------------ frame
  const scene = { cam: { e: [0, 0, 0], t: [0, 0, 0], fov: 60, roll: 0 }, pal: null, beat: 0, time: 0, beatLen: 5, bloom: 0.9, flash: 0, ab: 0, vig: 0.55, par: 0, tint: [1, 1, 1] };
  let last = performance.now(), fpsT = 0, fpsN = 0, hudPct = -1, hudAtt = -1;
  function update(dt) {
    G.t += dt;
    if (G.state === 'play') stepPlay(dt);
    else if (G.state === 'dead') { G.deadT -= dt; if (G.deadT <= 0) { if (G.bot) { if (G.test) G.test.failed = true; return; } startAttempt(G.practice && G.cp ? true : false); updateHud(true); } }
    else if (G.state === 'win') { G.winT += dt; }
    else if (G.state === 'attract') stepAttract(dt);
    updateParticles(dt); updateRings(dt);
    G.shake *= Math.exp(-dt * 4.5); G.flash *= Math.exp(-dt * 5); G.ab *= Math.exp(-dt * 4);
    if (G.st) updateVisuals(dt);
  }
  function render(dt) {
    if (!G.st || !L) return;
    const st = G.st, alpha = (G.state === 'play' || G.state === 'attract') ? clamp(G.accum / DT, 0, 1) : 1;
    let px = lerp(G.prev.x, st.x, alpha), py = lerp(G.prev.y, st.y, alpha);
    if (G.state === 'dead') { px = st.x; py = st.y; }
    const k = sectionAt(px), sec = L.sections[k];
    if (k !== secIdx) secIdx = k;
    lerpPal(curPal, PAL[sec.pal || 0], 1 - Math.exp(-dt * 1.4));
    const pal = curPal;
    // beat pulse
    const bd = 60 / L.bpm; let mt = PRAudio.musicTime(); if (mt === null || G.state === 'attract') mt = G.state === 'attract' ? G.t : px / L.speed;
    G.pulse = Math.exp(-((mt / bd) % 1) * 4.2);
    updateCam(dt, px, py, st.mode);
    const shk = save.set.shake ? G.shake * 0.45 : 0;
    const fov = (cam.fov + G.pulse * 0.9 + (L.speed - 10.4) * 0.35) * Math.PI / 180;
    const sx = (Math.random() - 0.5) * shk, sy = (Math.random() - 0.5) * shk;
    const cx = px + cam.ox, cyy = cam.ey + cam.dy;
    scene.cam.e[0] = cx + sx; scene.cam.e[1] = cyy + sy; scene.cam.e[2] = cam.ez;
    scene.cam.t[0] = px + cam.tx; scene.cam.t[1] = cam.ty + cam.dy; scene.cam.t[2] = cam.tz;
    scene.cam.fov = fov; scene.cam.roll = (st.mode === 1 ? V.tilt * 0.06 : 0) + (Math.random() - 0.5) * shk * 0.04;
    scene.pal = pal; scene.beat = G.pulse; scene.time = G.t; scene.beatLen = L.beat; scene.par = px * 0.0006;
    scene.flash = G.flash; scene.ab = G.ab * 0.012; scene.bloom = 0.85 + G.pulse * 0.1; scene.vig = G.state === 'attract' ? 0.8 : 0.55;
    scene.tint = G.state === 'dead' ? [1, 0.4, 0.5] : [1, 1, 1];
    R.begin();
    drawScenery(px, pal, G.pulse, G.t);
    drawLevel(px, pal, G.pulse, G.t, G.practice && G.state !== 'attract');
    if (G.state !== 'dead') drawPlayer(px, py, dt, pal);
    drawParticles();
    R.render(scene);
    if (G.state === 'play') updateHud(false);
  }
  function updateHud(force) {
    if (!G.st || !L) return;
    const pct = Math.floor(clamp(G.st.x / L.length * 100, 0, 100));
    if (force || pct !== hudPct) { hudPct = pct; $('pfill').style.width = pct + '%'; $('ptxt').textContent = pct + '%'; }
    if (force || G.attempt !== hudAtt) { hudAtt = G.attempt; $('att').textContent = 'Versuch ' + G.attempt; }
  }
  function perfTick(dt) {
    perf.frames++; perf.ema = perf.ema * 0.95 + dt * 0.05;
    if (save.set.fps) { fpsT += dt; fpsN++; if (fpsT > 0.5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' FPS · ' + R.W + '×' + R.H + ' · Q' + perf.q; fpsT = 0; fpsN = 0; } }
    if (perf.auto && perf.frames > 90 && !document.hidden) {
      if (perf.ema > 0.0215) perf.slow++; else perf.slow = Math.max(0, perf.slow - 1);
      if (perf.slow > 100 && perf.idx < PERF.length - 1) { perf.idx++; perf.slow = 0; perf.frames = 0; applyPerf(); }
    }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000; last = now; if (!(dt > 0)) dt = 0.016; dt = Math.min(dt, 0.05);
    if (G.state === 'paused') { render(0.0001); return; }
    update(dt); render(dt); perfTick(dt);
  }

  // ------------------------------------------------------------------ UI
  const screens = ['title', 'menu', 'select', 'skins', 'settings', 'pause', 'win'];
  function hideAllScreens() { screens.forEach(s => $(s).classList.add('hide')); }
  function show(id) { hideAllScreens(); $(id).classList.remove('hide'); $('hud').classList.add('hide'); }
  const click = () => PRAudio.sfx('click');
  function toMenu() {
    PRAudio.stopMusic(0.2); G.bot = null; G.practice = false; show('menu'); G.state = 'attract'; resetAttract();
    PRAudio.startMusic(0, 0, { menu: true, delay: 0.1 });
  }
  function buildSelect() {
    const box = $('cards'); box.innerHTML = '';
    LEVELS.forEach((lv, i) => {
      const d = document.createElement('div'); d.className = 'card'; const pa = PALS[i][0];
      const c1 = pa.a1.map(v => Math.round(clamp(v, 0, 1) * 255)).join(','), c2 = pa.a2.map(v => Math.round(clamp(v, 0, 1) * 255)).join(',');
      d.style.setProperty('--c1', 'rgb(' + c1 + ')'); d.style.setProperty('--c2', 'rgb(' + c2 + ')');
      const stars = '★'.repeat(lv.stars) + '☆'.repeat(5 - lv.stars);
      d.innerHTML = '<div class="cn">' + (i + 1) + '</div><div class="ct">' + lv.name + '</div><div class="cs">' + lv.sub + '</div><div class="cst">' + stars + '</div><div class="cb">' + Math.round(lv.bpm) + ' BPM · ' + Math.round(lv.length / lv.speed) + ' s</div>' +
        '<div class="cbar"><i style="width:' + save.best[i] + '%"></i></div><div class="cp">' + (save.done[i] ? '✔ Geschafft' : 'Bestwert ' + save.best[i] + '%') + '</div><button class="btn go">SPIELEN</button>';
      d.querySelector('.go').addEventListener('click', (e) => { e.stopPropagation(); PRAudio.sfx('select'); PRAudio.stopMusic(0.1); startLevel(i, G.practiceSel); });
      box.appendChild(d);
    });
    $('pracToggle').classList.toggle('on', G.practiceSel);
  }
  function showWin() {
    const s = Math.floor(G.runTime); $('wst').innerHTML = '<b>' + (G.practice ? 'Übung geschafft!' : 'LEVEL GESCHAFFT!') + '</b><br>' + L.name + '<br><span>Versuche: ' + G.attempt + ' · Zeit: ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + '</span>';
    $('wnext').classList.toggle('hide', li >= LEVELS.length - 1); show('win'); $('hud').classList.add('hide');
  }
  function pause() { if (G.state !== 'play' && G.state !== 'dead') return; G.pausedFrom = G.state; G.state = 'paused'; PRAudio.stopMusic(0.1); $('pracBtn').textContent = 'Übungsmodus: ' + (G.practice ? 'AN' : 'AUS'); $('pause').classList.remove('hide'); inp.held = false; ptrs.clear(); }
  function resume() {
    $('pause').classList.add('hide');
    if (G.pausedFrom === 'dead') { G.state = 'dead'; G.deadT = 0.2; } else { G.state = 'play'; G.hold = 0.5; G.accum = 0; startMusicAt(simTime(), 0.5); }
  }
  function bindUI() {
    const b = (id, fn) => $(id).addEventListener('click', (e) => { e.stopPropagation(); PRAudio.init(); PRAudio.resume(); click(); fn(); });
    $('title').addEventListener('pointerdown', () => { if (G.titleDone) return; G.titleDone = true; PRAudio.init(); PRAudio.setVol(save.set.music, save.set.sfx); PRAudio.resume(); PRAudio.sfx('select'); try { const el = document.documentElement; if (el.requestFullscreen && !window.Android) el.requestFullscreen().catch(() => { }); } catch (e) { } toMenu(); });
    b('bplay', () => { buildSelect(); show('select'); });
    b('bskins', () => { buildSkins(); show('skins'); });
    b('bset', () => { buildSettings(); show('settings'); });
    b('selBack', () => show('menu')); b('skBack', () => show('menu')); b('stBack', () => { persist(); show('menu'); });
    $('pracToggle').addEventListener('click', () => { G.practiceSel = !G.practiceSel; $('pracToggle').classList.toggle('on', G.practiceSel); click(); });
    $('bpause').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); });
    $('bpause').addEventListener('click', (e) => { e.stopPropagation(); pause(); });
    b('presume', resume);
    b('prestart', () => { $('pause').classList.add('hide'); G.attempt = 1; G.cp = null; startAttempt(false); updateHud(true); });
    $('pracBtn').addEventListener('click', (e) => { e.stopPropagation(); click(); G.practice = !G.practice; G.cp = null; G.nextCp = 0; $('pracBtn').textContent = 'Übungsmodus: ' + (G.practice ? 'AN' : 'AUS'); $('prac').classList.toggle('hide', !G.practice); });
    b('pmenu', () => { $('pause').classList.add('hide'); toMenu(); });
    b('wnext', () => { PRAudio.stopMusic(0.1); startLevel(li + 1, G.practice); });
    b('wagain', () => { startLevel(li, G.practice); });
    b('wmenu', () => { toMenu(); });
    // game input
    const area = $('ui');
    area.addEventListener('pointerdown', (e) => {
      if (G.state !== 'play' && G.state !== 'dead') return; if (e.target.closest('button')) return;
      e.preventDefault(); ptrs.add(e.pointerId); if (!inp.held) { inp.held = true; inp.edge = true; } inp.latch = 2;
    });
    const up = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) inp.held = false; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('contextmenu', (e) => e.preventDefault());
    const KEYS = { Space: 1, ArrowUp: 1, KeyW: 1, Enter: 1 };
    addEventListener('keydown', (e) => {
      if (KEYS[e.code] && (G.state === 'play' || G.state === 'dead')) { e.preventDefault(); if (!inp.held) { inp.held = true; inp.edge = true; } inp.latch = 2; }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (G.state === 'play') pause(); else if (G.state === 'paused') resume(); }
      if (e.code === 'KeyR' && (G.state === 'play' || G.state === 'dead')) { startAttempt(G.practice && G.cp ? true : false); }
    });
    addEventListener('keyup', (e) => { if (KEYS[e.code]) inp.held = false; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.state === 'play') pause(); PRAudio.stopMusic(0.05); if (G.state === 'attract' && G.titleDone) G.needMenuMusic = true; } else if (G.needMenuMusic) { G.needMenuMusic = false; PRAudio.startMusic(0, 0, { menu: true, delay: 0.1 }); } });
    window.onBackPressed = () => {
      if (G.state === 'play') { pause(); return true; } if (G.state === 'paused') { resume(); return true; }
      if (G.state === 'win') { toMenu(); return true; }
      if (!$('select').classList.contains('hide') || !$('skins').classList.contains('hide') || !$('settings').classList.contains('hide')) { persist(); show('menu'); return true; }
      return false;
    };
  }
  function seg(el, opts, cur, onPick) {
    el.innerHTML = ''; opts.forEach(([v, label]) => { const b = document.createElement('button'); b.className = 'seg' + (v === cur ? ' on' : ''); b.textContent = label; b.addEventListener('click', () => { click(); onPick(v); [...el.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); }); el.appendChild(b); });
  }
  function buildSettings() {
    seg($('sQ'), [['auto', 'Auto'], ['low', 'Niedrig'], ['mid', 'Mittel'], ['high', 'Hoch'], ['ultra', 'Ultra']], save.set.quality, (v) => { save.set.quality = v; perf.idx = 0; perf.frames = 0; applyPerf(); });
    seg($('sC'), [[0, '3D Seite'], [1, 'Verfolger'], [2, 'Klassisch']], save.set.cam, (v) => { save.set.cam = v; });
    seg($('sV'), [[1, 'An'], [0, 'Aus']], save.set.vib, (v) => { save.set.vib = v; if (v) vib(30); });
    seg($('sS'), [[1, 'An'], [0, 'Aus']], save.set.shake, (v) => { save.set.shake = v; });
    seg($('sF'), [[0, 'Aus'], [1, 'An']], save.set.fps, (v) => { save.set.fps = v; $('fps').classList.toggle('hide', !v); });
    $('sM').value = save.set.music * 100; $('sE').value = save.set.sfx * 100;
    $('sM').oninput = (e) => { save.set.music = e.target.value / 100; PRAudio.setVol(save.set.music, save.set.sfx); };
    $('sE').oninput = (e) => { save.set.sfx = e.target.value / 100; PRAudio.setVol(save.set.music, save.set.sfx); };
    $('sE').onchange = () => PRAudio.sfx('jump');
    let armed = 0; const rb = $('sReset'); rb.textContent = 'Zurücksetzen';
    rb.onclick = () => {
      if (!armed) { armed = setTimeout(() => { armed = 0; rb.textContent = 'Zurücksetzen'; }, 3000); rb.textContent = 'Wirklich löschen? Nochmal tippen'; click(); return; }
      clearTimeout(armed); armed = 0; const s = defSave(); s.set = save.set; s.skin = save.skin; save = s; persist(); rb.textContent = 'Gelöscht ✔'; click();
    };
  }
  function buildSkins() {
    for (const [id, key] of [['skA', 'c1'], ['skB', 'c2']]) {
      const el = $(id); el.innerHTML = '';
      SKINS.forEach((c, i) => { const b = document.createElement('button'); b.className = 'sw' + (save.skin[key] === i ? ' on' : ''); b.style.background = 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')'; b.addEventListener('click', () => { click(); save.skin[key] = i; persist(); [...el.children].forEach(x => x.classList.remove('on')); b.classList.add('on'); }); el.appendChild(b); });
    }
  }

  // ------------------------------------------------------------------ boot
  loadLevel(0); G.st = Sim.newState(L, 0); G.bot = newBot(0); camSnap();
  if (save.set.fps) $('fps').classList.remove('hide');
  applyPerf(); bindUI(); requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  // test hooks
  window.PR = {
    G, save, startLevel, show, toMenu, R, perf, applyPerf, Sim, update, render, camSnap,
    autoplay(i, practice) { loadLevel(i); G.test = { deaths: [], won: false, failed: false }; G.practice = !!practice; G.cp = null; G.attempt = 1; G.bot = newBot(i); hideAllScreens(); $('hud').classList.remove('hide'); updateHud(true); startAttempt(false); camSnap(); return G.test; },
  };
  const qp = new URLSearchParams(location.search);
  if (qp.has('auto')) { PR.autoplay(+qp.get('auto')); }
})();
