'use strict';
/* Level generator + solver-verification.
   Every pattern is only accepted if the real game simulation (src/sim.js) can survive it with
   coarse input timing (decision every K sim-steps), so every level is provably beatable. */
const fs = require('fs'), path = require('path');
const Sim = require('../src/sim.js');
const C = Sim.C;

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t;
const CEIL = { 0: 0, 1: 9, 2: 7, 3: 9 };

function genLevel(spec) {
  const rng = mulberry32(spec.seed);
  const R = () => rng();
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const wpick = (items) => { let t = 0; items.forEach(i => t += i[0]); let r = R() * t; for (const i of items) { if ((r -= i[0]) <= 0) return i[1]; } return items[items.length - 1][1]; };

  const speed = spec.speed, beat = speed * 60 / spec.bpm, J = speed * 2 * C.JUMP_V / C.G;
  const K = spec.K;
  const a0 = Math.round((J / 2 - 0.5) * 2) / 2; // takeoff->hazard distance for cube patterns
  const arcY = (u) => { const t = u / speed; return C.JUMP_V * t - 0.5 * C.G * t * t; };

  const L = { name: spec.name, bpm: spec.bpm, speed, length: 0, startMode: 0, blocks: [], spikes: [], pads: [], orbs: [], portals: [], checkpoints: [], sections: [] };

  // ---------- pattern libraries ----------
  const cube = {
    single: (c) => ({ w: 1, spikes: [[c.x, 0, 0]] }),
    double: (c) => ({ w: 2, spikes: [[c.x, 0, 0], [c.x + 1, 0, 0]] }),
    triple: (c) => ({ w: 3, spikes: [[c.x, 0, 0], [c.x + 1, 0, 0], [c.x + 2, 0, 0]] }),
    pit: (c) => { const gw = pick(c.d > 0.5 ? [2, 2.5, 3, 3.5] : [2, 2.5, 3]); return { w: gw, gaps: [[c.x, c.x + gw]] }; },
    blockUp: (c) => {
      const w = pick([1, 2, 2, 3]); const o = { w: w + 1, blocks: [[c.x, 0, w, 1, 0]], spikes: [] };
      if (R() < 0.55) { const g = pick([0, 1, 1, 2]); o.spikes.push([c.x + w + g, 0, 0]); o.w = w + g + 1; }
      return o;
    },
    blockOver: (c) => { const gp = pick([1, 2]); const w = pick([1, 2, 3]); return { w: 1 + gp + w, spikes: [[c.x, 0, 0]], blocks: [[c.x + 1 + gp, 0, w, 1, 0]] }; },
    step2: (c) => {
      const gp = pick([1, 2, 3]), pw = pick([2, 3]); const sp = [];
      for (let i = 0; i < gp; i++) sp.push([c.x + 2 + i, 0, 0]);
      return { w: 2 + gp + pw, blocks: [[c.x, 0, 2, 1, 0], [c.x + 2 + gp, 0, pw, 2, 0]], spikes: sp };
    },
    platSpikes: (c) => {
      const pw = ri(5, 8); const sp = [[c.x + 2, 1, 0]]; if (R() < 0.5) sp.push([c.x + 3, 1, 0]);
      if (pw >= 7 && R() < 0.7) sp.push([c.x + pw - 2, 1, 0]);
      return { w: pw + 1, blocks: [[c.x, 0, pw, 1, 0]], spikes: sp };
    },
    padHigh: (c) => {
      const T = pick([3, 3, 4]), dx = pick([2.5, 3, 3.5]), pw = pick([3, 4]); const sp = [];
      for (let x = c.x + 2; x < c.x + dx + pw; x++) sp.push([x, 0, 0]);
      return { w: dx + pw + 1, pads: [[c.x, 0, 0]], blocks: [[c.x + dx, T - 1, pw, 1, 0]], spikes: sp };
    },
    orbSpan: (c) => {
      const n = pick([4, 5, 5, 6]); const sp = []; for (let i = 0; i < n; i++) sp.push([c.x + i, 0, 0]);
      const xt = c.x - 1.2, u1 = pick([1.8, 2.2, 2.6]);
      const orbs = [[xt + u1 + (R() - 0.5) * 0.3, arcY(u1) + 0.5 + (R() - 0.5) * 0.3]];
      return { w: n + 1, spikes: sp, orbs };
    },
    groove: (c) => {
      const n = ri(3, 5), s = beat >= J + 0.9 ? beat : 2 * beat; const sp = [], bl = []; let xx = c.x;
      for (let i = 0; i < n; i++) {
        const t = wpick([[5, 's'], [3, 'd'], [c.d > 0.5 ? 2 : 0, 't'], [2, 'b']]);
        if (t === 's') sp.push([xx, 0, 0]);
        else if (t === 'd') { sp.push([xx, 0, 0]); sp.push([xx + 1, 0, 0]); }
        else if (t === 't') { sp.push([xx, 0, 0]); sp.push([xx + 1, 0, 0]); sp.push([xx + 2, 0, 0]); }
        else bl.push([xx, 0, 1, 1, 0]);
        xx += s;
      }
      return { w: xx - c.x - s + 3, spikes: sp, blocks: bl };
    },
    pitSpike: (c) => { const gw = pick([2, 2.5, 3]); const g2 = pick([2, 3]); return { w: gw + g2 + 1, gaps: [[c.x, c.x + gw]], spikes: [[c.x + gw + g2, 0, 0]] }; },
    spikePit: (c) => { const g1 = pick([2, 3]); const gw = pick([2, 2.5, 3]); return { w: g1 + gw + 1, spikes: [[c.x, 0, 0]], gaps: [[c.x + 1 + g1, c.x + 1 + g1 + gw]] }; },
  };
  const cubeWeights = (d) => [
    [5, cube.single], [4, cube.double], [d > 0.3 ? 3 : 0, cube.triple], [3, cube.pit], [4, cube.blockUp], [3, cube.blockOver],
    [d > 0.2 ? 3 : 0, cube.step2], [d > 0.25 ? 3 : 0, cube.platSpikes], [d > 0.3 ? 2.5 : 0, cube.padHigh], [d > 0.35 ? 2.5 : 0, cube.orbSpan],
    [4, cube.groove], [d > 0.3 ? 2 : 0, cube.pitSpike], [d > 0.3 ? 2 : 0, cube.spikePit],
  ];

  // slope-limited centre path for corridors
  function centerPath(n, lo, hi, m, flipMin, flipMax, allowFlat) {
    const c = []; let cur = Math.round((lo + hi) / 2), v = pick([-1, 1]), left = ri(flipMin, flipMax);
    for (let i = 0; i < n; i++) {
      c.push(cur);
      if (i % m === 0) { cur += v; }
      if (cur <= lo) { cur = lo; v = 1; } else if (cur >= hi) { cur = hi; v = -1; }
      if (--left <= 0) { v = allowFlat && R() < 0.25 ? 0 : (v === 0 ? pick([-1, 1]) : -v); left = ri(flipMin, flipMax); }
    }
    return c;
  }
  function corridor(c, cY, gapw, m, flipMin, flipMax, allowFlat, spikeP) {
    const n = Math.floor(c.len); const lo = Math.floor(gapw / 2), hi = cY - Math.ceil(gapw / 2);
    const path = centerPath(n, lo, hi, m, flipMin, flipMax, allowFlat);
    const f = path.map(p => p - Math.floor(gapw / 2)), u = f.map(v => v + gapw);
    const blocks = [], spikes = [];
    const rle = (arr, mk) => { let i = 0; while (i < n) { let j = i; while (j + 1 < n && arr[j + 1] === arr[i]) j++; mk(i, j - i + 1, arr[i]); i = j + 1; } };
    rle(f, (i, len, h) => { if (h > 0) { blocks.push([c.x + i, 0, len, h, 0]); if (spikeP && len >= 2 && R() < spikeP) spikes.push([c.x + i + Math.floor(len / 2), h, 0]); } });
    rle(u, (i, len, h) => { if (h < cY) { blocks.push([c.x + i, h, len, cY - h, 0]); if (spikeP && len >= 2 && R() < spikeP) spikes.push([c.x + i + Math.floor(len / 2), h - 1, 1]); } });
    return { w: n, blocks, spikes };
  }
  const ship = {
    corridor: (c) => corridor(c, 9, c.d < 0.25 ? 6 : c.d < 0.5 ? 5 : 4, Math.max(1, Math.round(speed / 9)), 3, 6, true, c.d > 0.3 ? 0.35 : 0),
    gates: (c) => {
      const gapw = c.d < 0.3 ? 6 : c.d < 0.55 ? 5 : 4; const s = beat; const n = Math.max(2, Math.floor((c.len - 1) / s) + 1);
      const blocks = []; let up = R() < 0.5;
      for (let i = 0; i < n; i++) {
        const lo = up ? Math.max(0, 9 - gapw - ri(0, 1)) : ri(0, 1) + (c.d > 0.4 ? 0 : 1); const hi = lo + gapw;
        const x = c.x + i * s;
        if (lo > 0) blocks.push([x, 0, 1, lo, 0]);
        if (hi < 9) blocks.push([x, hi, 1, 9 - hi, 0]);
        up = !up;
      }
      return { w: (n - 1) * s + 1, blocks };
    },
  };
  const ball = {
    floorSpikes: (c) => { const n = ri(1, 3); const sp = []; for (let i = 0; i < n; i++) sp.push([c.x + i, 0, 0]); return { w: n, spikes: sp }; },
    ceilSpikes: (c) => { const n = ri(1, 3); const sp = []; for (let i = 0; i < n; i++) sp.push([c.x + i, 6, 1]); return { w: n, spikes: sp }; },
    alt: (c) => {
      const k = ri(3, 5), s = beat * (c.d > 0.5 ? 0.75 : 1); const sp = []; let floor = R() < 0.5;
      for (let i = 0; i < k; i++) { const n = ri(1, 2); for (let j = 0; j < n; j++) sp.push([c.x + i * s + j, floor ? 0 : 6, floor ? 0 : 1]); floor = !floor; }
      return { w: (k - 1) * s + 2, spikes: sp };
    },
    blocks: (c) => {
      const w = ri(1, 2), h = ri(1, 2); const onFloor = R() < 0.5;
      return { w: w, blocks: [onFloor ? [c.x, 0, w, h, 0] : [c.x, 7 - h, w, h, 0]] };
    },
  };
  const wave = {
    zig: (c) => corridor(c, 9, c.d < 0.4 ? 5 : 4, 1, 2, 5, c.d < 0.3, 0),
  };

  // ---------- region assembly ----------
  function region(a, b, cand, ceilIv, cY) {
    const out = { blocks: [], spikes: [], pads: [], orbs: [], portals: [] };
    const gaps = (cand.gaps || []).slice().sort((p, q) => p[0] - q[0]);
    let x = a;
    for (const g of gaps) { if (g[0] > x + 1e-6) out.blocks.push([x, -20, g[0] - x, 20, 1]); x = g[1]; }
    if (b > x + 1e-6) out.blocks.push([x, -20, b - x, 20, 1]);
    for (const iv of ceilIv) if (iv[1] > iv[0] + 1e-6) out.blocks.push([iv[0], cY, iv[1] - iv[0], 30, 2]);
    for (const k of ['blocks', 'spikes', 'pads', 'orbs', 'portals']) if (cand[k]) cand[k].forEach(o => out[k].push(o));
    return out;
  }
  function view(add, upto) {
    return Sim.prepareLevel({
      name: L.name, bpm: L.bpm, speed: L.speed, startMode: 0, length: upto + 120,
      blocks: L.blocks.concat(add.blocks), spikes: L.spikes.concat(add.spikes), pads: L.pads.concat(add.pads),
      orbs: L.orbs.concat(add.orbs), portals: L.portals.concat(add.portals),
    });
  }
  function commit(add) { for (const k of ['blocks', 'spikes', 'pads', 'orbs', 'portals']) add[k].forEach(o => L[k].push(o)); }

  let cursor = 0, frontier, curMode = 0, curCY = 0, units = 0;
  const stat = { tries: 0, fallbacks: 0 };

  function accept(add, next) { commit(add); cursor = next; }
  function tryRegion(cand, a, b, ceilIv, cY) {
    const add = region(a, b, cand, ceilIv, cY);
    const V = view(add, b);
    const nodes = Sim.advance(V, frontier, b, K, 400, R);
    stat.tries++;
    if (!nodes.length) return false;
    frontier = nodes; accept(add, b); return true;
  }

  // intro
  {
    const intro = 4 * beat;
    const add = region(-80, intro, {}, [], 0);
    const V = view(add, intro);
    frontier = Sim.advance(V, [Sim.newState(V, 0)], intro, K, 400, R);
    if (!frontier.length) throw new Error('intro failed');
    commit(add); cursor = intro;
  }

  spec.sections.forEach((sec, si) => {
    const mode = sec.mode, cY = CEIL[mode];
    const startX = cursor;
    // transition unit
    if (si === 0 && mode === 0) {
      L.sections.push({ x0: 0, x1: 0, mode: 0, cY: 0, pal: sec.pal || 0 });
    } else {
      const xp = cursor + 1, next = cursor + 3 * beat;
      const iv = []; if (curCY > 0) iv.push([cursor, xp]); if (cY > 0) iv.push([xp + 2, next]);
      // ceiling of the new mode needs a start inside region
      const cand = { portals: [[xp, mode]] };
      // the ceiling of old mode ends at portal; for modes with ceiling extend from xp+2
      if (!tryRegion(cand, cursor, next, iv, Math.max(cY, curCY))) throw new Error('transition failed in ' + spec.name);
      // old ceiling had its own height: fix block heights (old cY vs new cY)
      const added = L.blocks.length;
      curMode = mode;
      L.sections.push({ x0: xp, x1: 0, mode, cY, pal: sec.pal || 0 });
      curCY = cY;
      units++;
    }
    const endX = cursor + sec.beats * beat;
    while (cursor < endX - 1e-6) {
      const d = lerp(sec.d[0], sec.d[1], Math.min(1, (cursor - startX) / Math.max(1, endX - startX)));
      let done = false;
      for (let t = 0; t < 70 && !done; t++) {
        let cand, nb;
        if (mode === 0) {
          const pat = wpick(cubeWeights(d)); cand = pat({ x: cursor + a0, d });
          const extra = R() < (0.55 - 0.5 * d) ? 1 : 0;
          nb = Math.max(1, Math.ceil((a0 + cand.w + 1.3) / beat)) + extra;
        } else {
          nb = pick(d > 0.45 ? [2, 2, 3] : [2, 3, 3, 4]);
          const c = { x: cursor + 1, d, len: nb * beat - 2.2 };
          if (mode === 1) cand = (R() < 0.5 ? ship.corridor : ship.gates)(c);
          else if (mode === 2) {
            const f = wpick([[3, ball.floorSpikes], [3, ball.ceilSpikes], [4, ball.alt], [2, ball.blocks]]); cand = f(c);
            nb = Math.max(1, Math.ceil((cand.w + 4) / beat));
          } else cand = wave.zig(c);
        }
        const next = cursor + nb * beat;
        const iv = cY > 0 ? [[cursor, next]] : [];
        done = tryRegion(cand, cursor, next, iv, cY);
      }
      if (!done) { // fallback: empty beat(s)
        stat.fallbacks++;
        const next = cursor + beat;
        if (!tryRegion({}, cursor, next, cY > 0 ? [[cursor, next]] : [], cY)) throw new Error('fallback failed');
      }
      units++;
      if (units % 3 === 0) L.checkpoints.push(+cursor.toFixed(2));
    }
    L.sections[L.sections.length - 1].x1 = cursor;
    curMode = mode; curCY = cY;
  });

  // finish: calm cube ending
  {
    const next = cursor + 3 * beat;
    // leave ceiling mode if needed
    if (curMode !== 0) {
      const xp = cursor + 1;
      const iv = curCY > 0 ? [[cursor, xp]] : [];
      if (!tryRegion({ portals: [[xp, 0]] }, cursor, next, iv, curCY)) throw new Error('exit failed');
      L.sections.push({ x0: xp, x1: next, mode: 0, cY: 0, pal: 0 });
    } else if (!tryRegion({}, cursor, next, [], 0)) throw new Error('end failed');
  }
  L.length = +(cursor + 2).toFixed(2);
  // extra floor behind the finish line
  L.blocks.push([cursor, -20, 120, 20, 1]);
  L.sections[L.sections.length - 1].x1 = L.length;

  // ---------- final independent verification ----------
  Sim.prepareLevel(L);
  const res = Sim.advance(L, [Sim.newState(L, 0)], L.length + 0.5, K, 600, R);
  const ok = res.length > 0 && res.some(s => s.win);
  if (ok) L.demo = solveTrace(L, K, R);
  return { L, ok, stat, beat, J };
}

// replayable winning input trace (used for the title-screen attract mode and automated tests)
function solveTrace(L, K, R) {
  const dt = C.DT, total = Math.round((L.length + 0.5) / (L.speed * dt));
  let cur = [Sim.newState(L, 0)]; cur[0].h = false; let done = 0;
  while (done < total && cur.length) {
    const n = Math.min(K, total - done), next = new Map();
    for (const s of cur) for (let hh = 0; hh < 2; hh++) {
      const held = hh === 1, t = Sim.clone(s); t.par = s; t.hh = held; const e0 = held && !s.h; t.h = held;
      for (let j = 0; j < n && t.alive; j++) Sim.step(L, t, held, e0 && j === 0, dt);
      if (!t.alive) continue; const key = Sim.stateKey(t); if (!next.has(key)) next.set(key, t);
    }
    cur = Array.from(next.values());
    if (cur.length > 300) { for (let i = cur.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const x = cur[i]; cur[i] = cur[j]; cur[j] = x; } cur.length = 300; }
    done += n;
  }
  const w = cur.find(s => s.win); if (!w) throw new Error('no trace');
  const seq = []; for (let n = w; n.par; n = n.par) seq.push(n.hh); seq.reverse();
  const tg = []; let prev = false; seq.forEach((v, i) => { if (v !== prev) { tg.push(i); prev = v; } });
  // replay check
  const s = Sim.newState(L, 0); let held = false, ph = false;
  for (let i = 0; i < total && s.alive && !s.win; i++) {
    if (i % K === 0) { const idx = Math.floor(i / K); held = seq[idx] === true; }
    const edge = (i % K === 0) && held && !ph; if (i % K === 0) ph = held;
    Sim.step(L, s, held, edge, dt);
  }
  if (!s.win) throw new Error('trace replay failed');
  return { K, t: tg };
}

const SPECS = [
  { id: 0, name: 'AURORA', sub: 'Erste Schritte', bpm: 120, speed: 10.4, seed: 101, K: 9, stars: 1, sections: [
    { mode: 0, beats: 28, d: [0.05, 0.3], pal: 0 }, { mode: 1, beats: 20, d: [0.1, 0.3], pal: 0 },
    { mode: 0, beats: 32, d: [0.25, 0.5], pal: 1 }, { mode: 2, beats: 16, d: [0.15, 0.3], pal: 1 }, { mode: 0, beats: 24, d: [0.3, 0.5], pal: 0 }] },
  { id: 1, name: 'NEON DISTRICT', sub: 'Stadt aus Licht', bpm: 128, speed: 10.4, seed: 202, K: 8, stars: 2, sections: [
    { mode: 0, beats: 24, d: [0.25, 0.45], pal: 0 }, { mode: 2, beats: 20, d: [0.25, 0.45], pal: 1 }, { mode: 0, beats: 24, d: [0.4, 0.55], pal: 0 },
    { mode: 1, beats: 24, d: [0.3, 0.5], pal: 1 }, { mode: 3, beats: 16, d: [0.25, 0.4], pal: 2 }, { mode: 0, beats: 24, d: [0.5, 0.65], pal: 0 }] },
  { id: 2, name: 'CRYSTAL CAVERN', sub: 'Echo der Tiefe', bpm: 136, speed: 12.9, seed: 303, K: 7, stars: 3, sections: [
    { mode: 0, beats: 28, d: [0.4, 0.6], pal: 0 }, { mode: 1, beats: 24, d: [0.4, 0.6], pal: 1 }, { mode: 2, beats: 20, d: [0.4, 0.6], pal: 0 },
    { mode: 3, beats: 20, d: [0.4, 0.6], pal: 2 }, { mode: 0, beats: 36, d: [0.5, 0.7], pal: 1 }] },
  { id: 3, name: 'SOLAR FLARE', sub: 'Hitze im Takt', bpm: 144, speed: 12.9, seed: 404, K: 6, stars: 4, sections: [
    { mode: 0, beats: 32, d: [0.5, 0.7], pal: 0 }, { mode: 3, beats: 20, d: [0.45, 0.65], pal: 1 }, { mode: 0, beats: 28, d: [0.55, 0.75], pal: 0 },
    { mode: 1, beats: 28, d: [0.5, 0.7], pal: 2 }, { mode: 2, beats: 20, d: [0.5, 0.7], pal: 1 }, { mode: 0, beats: 28, d: [0.6, 0.8], pal: 0 }] },
  { id: 4, name: 'VOID DRIFT', sub: 'Jenseits des Rands', bpm: 156, speed: 15.6, seed: 505, K: 6, stars: 5, sections: [
    { mode: 0, beats: 36, d: [0.6, 0.8], pal: 0 }, { mode: 1, beats: 28, d: [0.55, 0.75], pal: 1 }, { mode: 0, beats: 28, d: [0.65, 0.85], pal: 2 },
    { mode: 3, beats: 24, d: [0.55, 0.75], pal: 1 }, { mode: 2, beats: 24, d: [0.6, 0.8], pal: 0 }, { mode: 0, beats: 36, d: [0.7, 0.9], pal: 2 }] },
];

if (require.main === module) {
  const only = process.argv[2] !== undefined ? +process.argv[2] : -1;
  const out = [];
  for (const spec of SPECS) {
    if (only >= 0 && spec.id !== only) continue;
    const t0 = Date.now();
    let r, seed = spec.seed, attempt = 0;
    for (; attempt < 6; attempt++) {
      try { spec.seed = seed + attempt * 7919; r = genLevel(spec); if (r.ok) break; console.log('  verify failed, retry'); }
      catch (e) { console.log('  gen error:', e.message); }
    }
    if (!r || !r.ok) { console.error('LEVEL', spec.name, 'FAILED'); process.exit(1); }
    const L = r.L;
    L.id = spec.id; L.sub = spec.sub; L.stars = spec.stars; L.beat = +r.beat.toFixed(4);
    const dur = L.length / L.speed;
    console.log(`${spec.name}: ${dur.toFixed(1)}s, ${L.blocks.length} blocks, ${L.spikes.length} spikes, ${L.pads.length} pads, ${L.orbs.length} orbs, ${L.portals.length} portals, tries=${r.stat.tries} fallbacks=${r.stat.fallbacks}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    out.push(L);
  }
  if (only < 0) {
    const rep = (k, v) => (k[0] === '_' ? undefined : (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
    fs.writeFileSync(path.join(__dirname, '../src/levels.json'), JSON.stringify(out, rep));
    console.log('levels.json written');
  }
}
module.exports = { genLevel, SPECS };
