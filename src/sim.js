/* PRISM RUSH – deterministic game simulation (shared by game + level generator/verifier) */
(function (root) {
  'use strict';

  const C = {
    DT: 1 / 120,
    G: 140, JUMP_V: 26.5, MAX_FALL: 40,
    PAD_V: 35.8, ORB_V: 26.5,
    BALL_G: 150, BALL_MAX: 38,
    SHIP_UP: 62, SHIP_DN: 58, SHIP_VMAX: 11.5,
    COYOTE: 0.06, BUF: 0.1,
    TRACK_W: 6, BUCKET: 8,
  };
  // mode ids: 0 cube, 1 ship, 2 ball, 3 wave  -> [width, height]
  const DIMS = [[1, 1], [0.9, 0.7], [1, 1], [0.5, 0.5]];

  function prepareLevel(L) {
    const nb = Math.ceil((L.length + 80) / C.BUCKET) + 6;
    const off = 4; // buckets start at x = -4*BUCKET
    L._off = off;
    const mk = () => { const a = new Array(nb + off); for (let i = 0; i < a.length; i++) a[i] = []; return a; };
    L._bB = mk(); L._bS = mk(); L._bP = mk(); L._bO = mk();
    const bi = (x) => Math.max(0, Math.min(nb + off - 1, Math.floor(x / C.BUCKET) + off));
    L.blocks.forEach((b, i) => { for (let k = bi(b[0] - 0.01); k <= bi(b[0] + b[2] + 0.01); k++) L._bB[k].push(i); });
    L.spikes.forEach((s, i) => { L._bS[bi(s[0])].push(i); if (bi(s[0] + 1) !== bi(s[0])) L._bS[bi(s[0] + 1)].push(i); });
    L.pads.forEach((s, i) => { L._bP[bi(s[0])].push(i); });
    L.orbs.forEach((s, i) => { L._bO[bi(s[0] - 1)].push(i); L._bO[bi(s[0] + 1)].push(i); });
    L._bi = bi;
    L.portals.sort((a, b) => a[0] - b[0]);
    return L;
  }

  function newState(L, x) {
    return {
      x: x || 0, y: 0, vy: 0, mode: L.startMode || 0, gdir: 1, grounded: true, coyote: 0,
      buf: 0, alive: true, win: false, pi: 0, pad: -1, orb: -1, h: false, fx: null,
    };
  }
  function portalIndexAt(L, x) { let i = 0; while (i < L.portals.length && L.portals[i][0] <= x) i++; return i; }
  function clone(s) { return Object.assign({}, s); }

  function die(s) { s.alive = false; }

  function step(L, s, held, edge, dt) {
    if (!s.alive || s.win) return;
    const sp = L.speed, m = s.mode;
    if (edge) s.buf = C.BUF; else if (s.buf > 0) s.buf -= dt;

    // ---- vertical control per mode
    if (m === 0) {
      if (held && (s.grounded || s.coyote > 0)) { s.vy = C.JUMP_V; s.grounded = false; s.coyote = 0; s.buf = 0; s.jumped = true; }
      s.vy -= C.G * dt; if (s.vy < -C.MAX_FALL) s.vy = -C.MAX_FALL;
    } else if (m === 2) {
      if (s.buf > 0 && s.grounded) { s.gdir = -s.gdir; s.grounded = false; s.buf = 0; s.flipped = true; }
      s.vy -= C.BALL_G * s.gdir * dt;
      if (s.vy > C.BALL_MAX) s.vy = C.BALL_MAX; else if (s.vy < -C.BALL_MAX) s.vy = -C.BALL_MAX;
    } else if (m === 1) {
      s.vy += (held ? C.SHIP_UP : -C.SHIP_DN) * dt;
      if (s.vy > C.SHIP_VMAX) s.vy = C.SHIP_VMAX; else if (s.vy < -C.SHIP_VMAX) s.vy = -C.SHIP_VMAX;
    } else {
      s.vy = held ? sp : -sp;
    }

    // ---- horizontal move + side collisions
    s.x += sp * dt;
    const dim = DIMS[m], w = dim[0], h = dim[1], hw = w / 2;
    const mg = m === 3 ? 0 : 0.12;
    const x0 = s.x - hw, x1 = s.x + hw;
    const k0 = L._bi(x0), k1 = L._bi(x1);
    const B = L.blocks;
    for (let k = k0; k <= k1; k++) {
      const lst = L._bB[k];
      for (let i = 0; i < lst.length; i++) {
        const b = B[lst[i]];
        if (x1 > b[0] + 1e-4 && x0 < b[0] + b[2] - 1e-4 && s.y + h > b[1] + mg && s.y < b[1] + b[3] - mg) { die(s); return; }
      }
    }

    // ---- vertical move + resolve
    const wasG = s.grounded;
    s.y += s.vy * dt;
    s.grounded = false;
    for (let k = k0; k <= k1; k++) {
      const lst = L._bB[k];
      for (let i = 0; i < lst.length; i++) {
        const b = B[lst[i]];
        if (x1 > b[0] + 1e-4 && x0 < b[0] + b[2] - 1e-4 && s.y < b[1] + b[3] && s.y + h > b[1]) {
          if (m === 3 && b[4] === 0) { die(s); return; }
          const penTop = b[1] + b[3] - s.y, penBot = s.y + h - b[1];
          if (penTop <= penBot) {
            s.y = b[1] + b[3]; if (s.vy < 0) s.vy = 0; if (s.gdir > 0) s.grounded = true;
          } else {
            s.y = b[1] - h; if (s.vy > 0) s.vy = 0; if (s.gdir < 0) s.grounded = true;
          }
        }
      }
    }
    if (m === 0) {
      if (wasG && !s.grounded && s.vy <= 0) s.coyote = C.COYOTE;
      else if (!s.grounded && s.coyote > 0) s.coyote -= dt;
      if (s.grounded) s.coyote = 0;
    }

    // ---- hazards
    const sh = m === 3 ? 0 : 0.1;
    const px0 = s.x - hw + sh, px1 = s.x + hw - sh, py0 = s.y + sh, py1 = s.y + h - sh;
    const SP = L.spikes;
    const ks = L._bi(s.x);
    const ls = L._bS[ks];
    for (let i = 0; i < ls.length; i++) {
      const p = SP[ls[i]];
      const sx0 = p[0] + 0.4, sx1 = p[0] + 0.6;
      if (px1 > sx0 && px0 < sx1) {
        const sy0 = p[2] === 0 ? p[1] : p[1] + 0.5, sy1 = p[2] === 0 ? p[1] + 0.5 : p[1] + 1;
        if (py1 > sy0 && py0 < sy1) { die(s); return; }
      }
    }
    // pads
    const lp = L._bP[ks];
    for (let i = 0; i < lp.length; i++) {
      const id = lp[i], p = L.pads[id];
      if (s.pad !== id && px1 > p[0] + 0.1 && px0 < p[0] + 0.9) {
        const ya = p[2] === 0 ? p[1] : p[1] + 0.7, yb = p[2] === 0 ? p[1] + 0.3 : p[1] + 1;
        if (s.y + h > ya && s.y < yb && m !== 1 && m !== 3) {
          s.vy = p[2] === 0 ? C.PAD_V : -C.PAD_V; s.pad = id; s.grounded = false; s.coyote = 0; s.hitPad = true;
          if (m === 2) s.gdir = p[2] === 0 ? 1 : -1;
        }
      }
    }
    // orbs
    if (s.buf > 0 && m === 0) {
      const lo = L._bO[ks];
      const cx = s.x, cy = s.y + 0.5;
      for (let i = 0; i < lo.length; i++) {
        const id = lo[i], o = L.orbs[id];
        if (s.orb !== id) {
          const dx = cx - o[0], dy = cy - o[1];
          if (dx * dx + dy * dy < 0.85 * 0.85) { s.vy = C.ORB_V; s.orb = id; s.buf = 0; s.grounded = false; s.hitOrb = true; break; }
        }
      }
    }
    // portals
    const PT = L.portals;
    while (s.pi < PT.length && s.x >= PT[s.pi][0]) {
      const nm = PT[s.pi][1];
      if (nm !== s.mode) {
        s.mode = nm; s.gdir = 1; s.grounded = false; s.coyote = 0; s.modeChanged = true;
        if (nm === 3) s.vy = 0;
        else if (nm === 1) { if (s.vy > C.SHIP_VMAX) s.vy = C.SHIP_VMAX; if (s.vy < -C.SHIP_VMAX) s.vy = -C.SHIP_VMAX; }
      }
      s.pi++;
    }
    if (s.y < -6 || s.y > 70) { die(s); return; }
    if (s.x >= L.length) s.win = true;
  }

  // ---------------- solver helpers (used by the level generator) ----------------
  function stateKey(s) {
    return s.mode + '|' + s.gdir + '|' + (s.grounded ? 1 : 0) + '|' + Math.round(s.y * 25) + '|' + Math.round(s.vy * 2) + '|' +
      (s.h ? 1 : 0) + '|' + (s.buf > 0 ? 1 : 0) + '|' + s.pad + '|' + s.orb + '|' + (s.coyote > 0 ? 1 : 0);
  }
  // advance a set of states (all at same x) until x >= x1, with input decisions every K sim steps
  function advance(L, nodes, x1, K, cap, rnd) {
    K = K || 6; cap = cap || 500;
    const dt = C.DT;
    let cur = nodes;
    if (!cur.length) return cur;
    const total = Math.round((x1 - cur[0].x) / (L.speed * dt));
    let done = 0;
    while (done < total && cur.length) {
      const n = Math.min(K, total - done);
      const next = new Map();
      for (let i = 0; i < cur.length; i++) {
        for (let hh = 0; hh < 2; hh++) {
          const held = hh === 1;
          const t = clone(cur[i]);
          const edge0 = held && !t.h;
          t.h = held;
          for (let j = 0; j < n && t.alive; j++) step(L, t, held, edge0 && j === 0, dt);
          if (!t.alive) continue;
          const key = stateKey(t);
          if (!next.has(key)) next.set(key, t);
        }
      }
      cur = Array.from(next.values());
      if (cur.length > cap) {
        // keep a diverse random subset
        for (let i = cur.length - 1; i > 0; i--) { const j = Math.floor((rnd ? rnd() : Math.random()) * (i + 1)); const tmp = cur[i]; cur[i] = cur[j]; cur[j] = tmp; }
        cur.length = cap;
      }
      done += n;
    }
    return cur;
  }

  const Sim = { C, DIMS, prepareLevel, newState, portalIndexAt, clone, step, advance, stateKey };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim; else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : globalThis);
