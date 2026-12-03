/* PRISM RUSH – WebGL2 renderer: instanced meshes, neon edge shading, fog, sky, reflections, bloom */
(function (root) {
  'use strict';
  const MESH = { CUBE: 0, SPIKES: 1, SPHERE: 2, TORUS: 3, ARROW: 4, PYRAMID: 5 };
  const LAYER = { OPAQUE: 0, SCENERY: 1, FLOOR: 2, ADD: 3 };
  const CAPS = [[3000, 700, 300, 400, 300, 200], [2600, 8, 8, 8, 8, 700], [120, 8, 8, 8, 8, 8], [3600, 8, 500, 400, 400, 300]];

  // ---------- tiny mat4 helpers (column major) ----------
  function perspective(fov, asp, n, f) {
    const t = 1 / Math.tan(fov / 2), m = new Float32Array(16);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m;
  }
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function lookAt(e, t, roll) {
    const f = norm([t[0] - e[0], t[1] - e[1], t[2] - e[2]]);
    let up = [Math.sin(roll), Math.cos(roll), 0];
    let r = norm(cross(f, up)); const u = cross(r, f);
    const m = new Float32Array(16);
    m[0] = r[0]; m[4] = r[1]; m[8] = r[2]; m[1] = u[0]; m[5] = u[1]; m[9] = u[2]; m[2] = -f[0]; m[6] = -f[1]; m[10] = -f[2];
    m[12] = -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]); m[13] = -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]); m[14] = (f[0] * e[0] + f[1] * e[1] + f[2] * e[2]); m[15] = 1;
    return { m, f, r, u };
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
    return o;
  }

  // ---------- mesh builders (pos3 nor3 edge3) ----------
  function MB() {
    const v = [], idx = []; let n = 0;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    function face(p, e) {
      const nr = norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
      for (let i = 0; i < p.length; i++) v.push(p[i][0], p[i][1], p[i][2], nr[0], nr[1], nr[2], e[i][0], e[i][1], e[i][2]);
      if (p.length === 3) idx.push(n, n + 1, n + 2); else idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
      n += p.length;
    }
    const tri = (a, b, c) => face([a, b, c], [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
    const quad = (a, b, c, d) => face([a, b, c, d], [[0, 0, -1], [1, 0, -1], [1, 1, -1], [0, 1, -1]]);
    function smooth(rows, cols, fn) { // parametric surface with smooth normals
      const base = n;
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const r = fn(i / rows, j / cols); v.push(r[0], r[1], r[2], r[3], r[4], r[5], 0, 0, -2); n++; }
      for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = base + i * (cols + 1) + j, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    }
    return { tri, quad, smooth, build: () => ({ v: new Float32Array(v), i: new Uint16Array(idx) }) };
  }
  function meshCube() {
    const b = MB(), h = 0.5;
    const P = (x, y, z) => [x, y, z];
    b.quad(P(-h, -h, h), P(h, -h, h), P(h, h, h), P(-h, h, h));     // +z
    b.quad(P(h, -h, -h), P(-h, -h, -h), P(-h, h, -h), P(h, h, -h)); // -z
    b.quad(P(h, -h, h), P(h, -h, -h), P(h, h, -h), P(h, h, h));     // +x
    b.quad(P(-h, -h, -h), P(-h, -h, h), P(-h, h, h), P(-h, h, -h)); // -x
    b.quad(P(-h, h, h), P(h, h, h), P(h, h, -h), P(-h, h, -h));     // +y
    b.quad(P(-h, -h, -h), P(h, -h, -h), P(h, -h, h), P(-h, -h, h));// -y
    return b.build();
  }
  function meshSpikes() { // row of 4 pyramids across the 4-wide track, base on y=0, tip y=1
    const b = MB();
    for (let i = 0; i < 4; i++) {
      const zc = -1.5 + i, h = 0.5, A = [0, 1, zc];
      const p0 = [-h, 0, zc + h], p1 = [h, 0, zc + h], p2 = [h, 0, zc - h], p3 = [-h, 0, zc - h];
      b.tri(p0, p1, A); b.tri(p1, p2, A); b.tri(p2, p3, A); b.tri(p3, p0, A);
    }
    return b.build();
  }
  function meshPyramid() {
    const b = MB(), h = 0.5, A = [0, 1, 0];
    const p0 = [-h, 0, h], p1 = [h, 0, h], p2 = [h, 0, -h], p3 = [-h, 0, -h];
    b.tri(p0, p1, A); b.tri(p1, p2, A); b.tri(p2, p3, A); b.tri(p3, p0, A); b.quad(p3, p2, p1, p0);
    return b.build();
  }
  function meshSphere() {
    const b = MB();
    b.smooth(14, 22, (u, w) => { const th = u * Math.PI, ph = w * Math.PI * 2; const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph); return [x * 0.5, y * 0.5, z * 0.5, x, y, z]; });
    return b.build();
  }
  function meshTorus() { // ring in the x-y plane (axis z), major radius 0.5, tube 0.07
    const b = MB(), R = 0.5, r = 0.07;
    b.smooth(10, 36, (u, w) => {
      const a = u * Math.PI * 2, t = w * Math.PI * 2;
      const cx = Math.cos(t) * R, cy = Math.sin(t) * R;
      const nx = Math.cos(a) * Math.cos(t), ny = Math.cos(a) * Math.sin(t), nz = Math.sin(a);
      return [cx + nx * r, cy + ny * r, nz * r, nx, ny, nz];
    });
    return b.build();
  }
  function meshArrow() { // flat arrowhead pointing +x: triangle (0.5,0) (-0.5,0.5) (-0.5,-0.5), z in [-.5,.5]
    const b = MB(), z = 0.5;
    const A1 = [0.5, 0, z], B1 = [-0.5, 0.5, z], C1 = [-0.5, -0.5, z], A2 = [0.5, 0, -z], B2 = [-0.5, 0.5, -z], C2 = [-0.5, -0.5, -z];
    b.tri(A1, B1, C1); b.tri(A2, C2, B2);
    b.quad(A1, A2, B2, B1); b.quad(A2, A1, C1, C2); b.quad(B1, B2, C2, C1);
    return b.build();
  }

  // ---------- shaders ----------
  const VS_MESH = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aEdge;
layout(location=3) in vec4 aI0; layout(location=4) in vec4 aI1; layout(location=5) in vec4 aColor; layout(location=6) in vec4 aParams;
uniform mat4 uVP; uniform float uMirror;
out vec3 vW; out vec3 vN; out vec3 vE; out vec4 vC; out vec4 vP;
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
void main(){
  vec3 p = aPos * aI1.xyz;
  p.xy = rot(aI0.w) * p.xy;
  p.xz = rot(aI1.w) * p.xz;
  vec3 n = aNor / aI1.xyz; n.xy = rot(aI0.w) * n.xy; n.xz = rot(aI1.w) * n.xz; n = normalize(n);
  vec3 w = p + aI0.xyz;
  if (uMirror > 0.5) { w.y = -w.y; n.y = -n.y; }
  vW = w; vN = n; vE = aEdge; vC = aColor; vP = aParams;
  gl_Position = uVP * vec4(w, 1.0);
}`;
  const FS_MESH = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec3 vE; in vec4 vC; in vec4 vP;
uniform vec3 uCam, uLight, uSkyAmb, uGndAmb, uFogCol, uRim, uGridCol;
uniform float uFogDen, uBeat, uTime, uMirror, uBeatLen, uAlphaMul;
out vec4 oCol;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  float em = vP.x, edgeAmt = vP.y, kind = vP.z;
  vec3 col = vC.rgb;
  vec3 outc; float alpha = 1.0;
  float dist = length(uCam - vW);
  float fog = clamp(1.0 - exp(-pow(dist * uFogDen, 1.45)), 0.0, 1.0);
  if (kind > 0.5 && kind < 1.5) {
    outc = col * (1.0 + em) * vC.a;
    outc *= (1.0 - fog);
  } else {
    float ndl = clamp(dot(N, uLight), 0.0, 1.0);
    vec3 amb = mix(uGndAmb, uSkyAmb, N.y * 0.5 + 0.5);
    vec3 lit = col * (amb + ndl * vec3(1.0, 0.96, 0.9) * 0.85);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    lit += uRim * fres * 0.5;
    float d;
    if (vE.z < -1.5) d = 1.0;
    else if (vE.z < -0.5) d = min(min(vE.x, 1.0 - vE.x), min(vE.y, 1.0 - vE.y));
    else d = min(min(vE.x, vE.y), vE.z);
    float fw = max(fwidth(d), 1e-4);
    float e = 1.0 - smoothstep(fw * 0.7, fw * 2.4, d);
    if (vE.z < -1.5) e = 0.0;
    vec3 edgeCol = col / max(max(col.r, max(col.g, col.b)), 0.02) * 1.15 + 0.08;
    lit += edgeCol * e * edgeAmt * (1.0 + uBeat * 0.7);
    lit += col * em * 0.5;
    if (kind > 1.5 && kind < 2.5) { // floor with grid
      float top = step(0.9, N.y);
      float lz = abs(fract(vW.z + 0.5) - 0.5); float fz = max(fwidth(vW.z), 1e-4);
      float lx = abs(fract(vW.x / uBeatLen - 0.5) - 0.5) * uBeatLen; float fx = max(fwidth(vW.x), 1e-4);
      float gz = 1.0 - smoothstep(fz * 0.6, fz * 1.8, lz);
      float gx = 1.0 - smoothstep(fx * 0.8, fx * 2.4, lx);
      float centre = 1.0 - smoothstep(fz * 0.8, fz * 3.0, abs(vW.z));
      lit += uGridCol * (gz * 0.22 + gx * (0.5 + uBeat * 0.9) + centre * 0.25) * top;
      alpha = vC.a;
    } else if (kind > 2.5) { // building with windows
      vec2 uv = (abs(N.x) > 0.5) ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
      vec2 cell = floor(vec2(uv.x * 0.9, uv.y * 0.7));
      vec2 fr = fract(vec2(uv.x * 0.9, uv.y * 0.7));
      float win = step(0.2, fr.x) * step(fr.x, 0.8) * step(0.25, fr.y) * step(fr.y, 0.75);
      float on = step(0.62, hash(cell + vP.w)) * (0.65 + 0.35 * step(0.5, hash(cell + vP.w + floor(uTime * 0.5))));
      float side = 1.0 - step(0.9, N.y);
      lit += mix(uGridCol, col * 3.0, 0.4) * win * on * side * 0.9 * (1.0 + uBeat * 0.3);
    }
    if (uMirror > 0.5) lit *= 0.42 * exp(-abs(vW.y) * 0.16);
    outc = mix(lit, uFogCol, fog);
  }
  oCol = vec4(outc, alpha * uAlphaMul);
}`;
  const VS_FULL = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const FS_SKY = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 oCol;
uniform vec3 uFwd, uRight, uUp; uniform float uTanY, uAsp, uTime, uBeat, uPar;
uniform vec3 uTop, uMid, uBot, uSun1, uSun2, uStar;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float ridge(float az, float s){ return 0.045 + 0.04 * sin(az * 5.0 * s + 1.3) + 0.025 * sin(az * 13.0 * s + 4.0) + 0.012 * sin(az * 37.0 * s + 2.0); }
void main(){
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uAsp, 1.0) * uTanY;
  vec3 d = normalize(uFwd + uRight * p.x + uUp * p.y);
  float el = d.y; float az = atan(d.z, d.x) + uPar;
  float t = clamp(el * 1.7 + 0.05, 0.0, 1.0);
  vec3 col = mix(uMid, uTop, pow(t, 0.55));
  col = mix(col, uBot, clamp(-el * 3.0, 0.0, 1.0));
  // stars
  vec2 sc = vec2(az * 90.0, el * 90.0); vec2 cid = floor(sc);
  float st = step(0.993, hash(cid)) * smoothstep(0.08, 0.3, el);
  float tw = 0.6 + 0.4 * sin(uTime * 2.0 + hash(cid + 7.0) * 6.28);
  vec2 f = fract(sc) - 0.5; st *= smoothstep(0.35, 0.0, length(f));
  col += uStar * st * tw * 1.2;
  // sun
  float az0 = -0.42, el0 = 0.2, R = 0.2;
  vec2 sd = vec2((az - az0) * cos(el0), el - el0); float r = length(sd);
  float disc = smoothstep(R, R - 0.006, r);
  float k = clamp((el - (el0 - R)) / (2.0 * R), 0.0, 1.0);
  float s = el - el0;
  float bands = s < 0.0 ? step(0.5 + clamp(-s / R, 0.0, 1.0) * 0.4, fract(s * 34.0)) : 1.0;
  vec3 sunc = mix(uSun2, uSun1, k);
  col += uSun1 * exp(-r * 5.0) * 0.4 * (1.0 + uBeat * 0.3);
  col = mix(col, sunc * 1.15, disc * bands);
  // horizon glow
  col += uSun2 * exp(-abs(el) * 16.0) * 0.3;
  // ridges
  float h1 = ridge(az + 0.7, 1.0) * 1.0, h2 = ridge(az * 1.7 + 3.0, 1.4) * 0.55;
  vec3 m2 = mix(uMid, vec3(0.0), 0.7);
  float inR2 = 1.0 - smoothstep(h2 - 0.003, h2 + 0.003, el);
  col = mix(col, m2, inR2 * step(-0.5, el));
  col += uSun2 * (1.0 - smoothstep(0.0, 0.006, abs(el - h2))) * 0.35 * inR2;
  vec3 m1 = mix(uBot, vec3(0.0), 0.55);
  float inR1 = 1.0 - smoothstep(h1 - 0.003, h1 + 0.003, el);
  col = mix(col, m1, inR1 * step(-0.5, el));
  col += uSun1 * (1.0 - smoothstep(0.0, 0.005, abs(el - h1))) * 0.4 * inR1;
  oCol = vec4(col, 1.0);
}`;
  const FS_BRIGHT = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; uniform vec2 uTexel;
void main(){
  vec3 c = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uTex, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25; float br = max(c.r, max(c.g, c.b)); float k = max(br - 0.5, 0.0) / max(br, 1e-4);
  oCol = vec4(c * k * 1.6, 1.0);
}`;
  const FS_BLUR = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; uniform vec2 uDir;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += texture(uTex, vUv + uDir * 1.3846).rgb * 0.3162162 + texture(uTex, vUv - uDir * 1.3846).rgb * 0.3162162;
  c += texture(uTex, vUv + uDir * 3.2308).rgb * 0.0702703 + texture(uTex, vUv - uDir * 3.2308).rgb * 0.0702703;
  oCol = vec4(c, 1.0);
}`;
  const FS_COMP = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol;
uniform sampler2D uScene, uBloom; uniform float uBloomAmt, uVig, uAb, uFlash, uBeat; uniform vec3 uTint;
void main(){
  vec2 c = vUv - 0.5; float r2 = dot(c, c);
  vec2 off = c * uAb * (0.4 + r2 * 3.0);
  vec3 s = vec3(texture(uScene, vUv - off).r, texture(uScene, vUv).g, texture(uScene, vUv + off).b);
  vec3 b = texture(uBloom, vUv).rgb;
  vec3 col = s + b * uBloomAmt * (1.0 + uBeat * 0.35);
  col *= 1.0 - uVig * smoothstep(0.12, 0.62, r2);
  col += uTint * uFlash;
  col = col / (1.0 + max(col - 0.9, 0.0) * 0.6);
  oCol = vec4(col, 1.0);
}`;
  const FS_COPY = `#version 300 es
precision highp float; in vec2 vUv; out vec4 oCol; uniform sampler2D uTex; void main(){ oCol = vec4(texture(uTex, vUv).rgb, 1.0); }`;

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false });
    if (!gl) return null;
    const R = { gl, canvas, W: 2, H: 2, quality: 2, useBloom: true, reflect: true, msaa: false, ready: false };

    function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n')); return s; }
    function program(vs, fs) {
      const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
      return { p, u };
    }
    function init() {
      R.pMesh = program(VS_MESH, FS_MESH); R.pSky = program(VS_FULL, FS_SKY); R.pBright = program(VS_FULL, FS_BRIGHT);
      R.pBlur = program(VS_FULL, FS_BLUR); R.pComp = program(VS_FULL, FS_COMP); R.pCopy = program(VS_FULL, FS_COPY);
      R.emptyVao = gl.createVertexArray();
      const defs = [meshCube(), meshSpikes(), meshSphere(), meshTorus(), meshArrow(), meshPyramid()];
      R.meshes = defs.map(d => {
        const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.STATIC_DRAW);
        const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.i, gl.STATIC_DRAW);
        return { vbo, ibo, count: d.i.length };
      });
      R.lists = CAPS.map((row) => row.map((cap, mi) => {
        const m = R.meshes[mi];
        const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, cap * 64, gl.DYNAMIC_DRAW);
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
        for (let a = 0; a < 3; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 36, a * 12); }
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        for (let a = 0; a < 4; a++) { gl.enableVertexAttribArray(3 + a); gl.vertexAttribPointer(3 + a, 4, gl.FLOAT, false, 64, a * 16); gl.vertexAttribDivisor(3 + a, 1); }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
        gl.bindVertexArray(null);
        return { buf, vao, data: new Float32Array(cap * 16), n: 0, cap };
      }));
      R.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
      R.ready = true; R.allocTargets();
    }
    function tex(w, h) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function fboWith(t, w, h, depth) {
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      let rb = null;
      if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
      return { f, t, rb, w, h };
    }
    function freeT(o) { if (!o) return; gl.deleteFramebuffer(o.f); if (o.t) gl.deleteTexture(o.t); if (o.rb) gl.deleteRenderbuffer(o.rb); if (o.cb) gl.deleteRenderbuffer(o.cb); }
    R.allocTargets = function () {
      if (!R.ready) return;
      freeT(R.sceneT); freeT(R.msaaT); freeT(R.bA); freeT(R.bB); R.sceneT = R.msaaT = R.bA = R.bB = null;
      const w = R.W, h = R.H;
      if (!R.useBloom) return;
      R.sceneT = fboWith(tex(w, h), w, h, true);
      if (R.msaa && R.maxSamples >= 4) {
        const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        const cb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, cb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cb);
        const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
        R.msaaT = { f, cb, rb, t: null, w, h };
      }
      const bw = Math.max(8, w >> 2), bh = Math.max(8, h >> 2);
      R.bA = fboWith(tex(bw, bh), bw, bh, false); R.bB = fboWith(tex(bw, bh), bw, bh, false);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    R.resize = function (w, h) { R.W = canvas.width = Math.max(2, w | 0); R.H = canvas.height = Math.max(2, h | 0); R.allocTargets(); };
    R.setQuality = function (q) {
      R.quality = q; R.useBloom = q >= 1; R.reflect = q >= 2; R.msaa = q >= 3;
      R.allocTargets();
    };
    R.begin = function () { for (const row of R.lists) for (const l of row) l.n = 0; };
    // push one instance
    R.push = function (layer, mesh, x, y, z, rz, sx, sy, sz, ry, r, g, b, a, em, edge, kind, extra) {
      const l = R.lists[layer][mesh]; if (l.n >= l.cap) return;
      const d = l.data, o = l.n++ * 16;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = rz; d[o + 4] = sx; d[o + 5] = sy; d[o + 6] = sz; d[o + 7] = ry;
      d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a; d[o + 12] = em; d[o + 13] = edge; d[o + 14] = kind; d[o + 15] = extra || 0;
    };
    function drawLayer(layer) {
      const row = R.lists[layer];
      for (let m = 0; m < row.length; m++) {
        const l = row[m]; if (!l.n) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, l.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.data, 0, l.n * 16);
        gl.bindVertexArray(l.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, R.meshes[m].count, gl.UNSIGNED_SHORT, 0, l.n);
      }
      gl.bindVertexArray(null);
    }
    function full(prog) { gl.useProgram(prog.p); gl.bindVertexArray(R.emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null); }
    function bindTex(unit, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }

    // scene: {cam:{e:[],t:[],fov,roll}, pal:{...}, beat, time, beatLen, bloom, flash, ab, vig, par}
    R.render = function (S) {
      if (!R.ready) return;
      const asp = R.W / R.H;
      const view = lookAt(S.cam.e, S.cam.t, S.cam.roll || 0);
      const proj = perspective(S.cam.fov, asp, 0.3, 260);
      const vp = mul(proj, view.m);
      const P = S.pal;
      const target = R.useBloom ? (R.msaaT || R.sceneT) : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null);
      gl.viewport(0, 0, R.W, R.H);
      gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.clearColor(P.fog[0], P.fog[1], P.fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // sky
      let pr = R.pSky; gl.useProgram(pr.p);
      gl.uniform3fv(pr.u.uFwd, view.f); gl.uniform3fv(pr.u.uRight, view.r); gl.uniform3fv(pr.u.uUp, view.u);
      gl.uniform1f(pr.u.uTanY, Math.tan(S.cam.fov / 2)); gl.uniform1f(pr.u.uAsp, asp); gl.uniform1f(pr.u.uTime, S.time); gl.uniform1f(pr.u.uBeat, S.beat); gl.uniform1f(pr.u.uPar, S.par || 0);
      gl.uniform3fv(pr.u.uTop, P.skyTop); gl.uniform3fv(pr.u.uMid, P.skyMid); gl.uniform3fv(pr.u.uBot, P.skyBot);
      gl.uniform3fv(pr.u.uSun1, P.sun1); gl.uniform3fv(pr.u.uSun2, P.sun2); gl.uniform3fv(pr.u.uStar, P.star);
      full(pr);
      // meshes
      pr = R.pMesh; gl.useProgram(pr.p);
      gl.uniformMatrix4fv(pr.u.uVP, false, vp);
      gl.uniform3fv(pr.u.uCam, S.cam.e); gl.uniform3fv(pr.u.uLight, P.light);
      gl.uniform3fv(pr.u.uSkyAmb, P.skyAmb); gl.uniform3fv(pr.u.uGndAmb, P.gndAmb); gl.uniform3fv(pr.u.uFogCol, P.fog);
      gl.uniform3fv(pr.u.uRim, P.rim); gl.uniform3fv(pr.u.uGridCol, P.grid);
      gl.uniform1f(pr.u.uFogDen, P.fogDen); gl.uniform1f(pr.u.uBeat, S.beat); gl.uniform1f(pr.u.uTime, S.time); gl.uniform1f(pr.u.uBeatLen, S.beatLen);
      gl.uniform1f(pr.u.uAlphaMul, 1);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.uniform1f(pr.u.uMirror, 0);
      drawLayer(LAYER.SCENERY);
      if (R.reflect) {
        gl.uniform1f(pr.u.uMirror, 1); gl.frontFace(gl.CW);
        drawLayer(LAYER.OPAQUE);
        gl.frontFace(gl.CCW); gl.uniform1f(pr.u.uMirror, 0);
      }
      drawLayer(LAYER.OPAQUE);
      if (R.reflect) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
      drawLayer(LAYER.FLOOR);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      drawLayer(LAYER.ADD);
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      // post
      if (R.useBloom) {
        let src = R.sceneT;
        if (R.msaaT) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.msaaT.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.sceneT.f);
          gl.blitFramebuffer(0, 0, R.W, R.H, 0, 0, R.W, R.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, R.bA.f); gl.viewport(0, 0, R.bA.w, R.bA.h);
        pr = R.pBright; gl.useProgram(pr.p); bindTex(0, src.t); gl.uniform1i(pr.u.uTex, 0); gl.uniform2f(pr.u.uTexel, 1 / R.W, 1 / R.H); full(pr);
        pr = R.pBlur; gl.useProgram(pr.p); gl.uniform1i(pr.u.uTex, 0);
        for (let i = 0; i < 2; i++) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, R.bB.f); bindTex(0, R.bA.t); gl.uniform2f(pr.u.uDir, 1 / R.bA.w, 0); full(pr);
          gl.bindFramebuffer(gl.FRAMEBUFFER, R.bA.f); bindTex(0, R.bB.t); gl.uniform2f(pr.u.uDir, 0, 1 / R.bA.h); full(pr);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.W, R.H);
        pr = R.pComp; gl.useProgram(pr.p);
        bindTex(0, src.t); bindTex(1, R.bA.t); gl.uniform1i(pr.u.uScene, 0); gl.uniform1i(pr.u.uBloom, 1);
        gl.uniform1f(pr.u.uBloomAmt, S.bloom == null ? 0.9 : S.bloom); gl.uniform1f(pr.u.uVig, S.vig == null ? 0.55 : S.vig);
        gl.uniform1f(pr.u.uAb, S.ab || 0); gl.uniform1f(pr.u.uFlash, S.flash || 0); gl.uniform1f(pr.u.uBeat, S.beat);
        gl.uniform3fv(pr.u.uTint, S.tint || [1, 1, 1]);
        full(pr);
      }
    };
    R.camBasis = function (cam) { return lookAt(cam.e, cam.t, cam.roll || 0); };
    R.project = function (cam, p) {
      const v = lookAt(cam.e, cam.t, cam.roll || 0), pr = perspective(cam.fov, R.W / R.H, 0.3, 260), m = mul(pr, v.m);
      const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [x / w * 0.5 + 0.5, y / w * 0.5 + 0.5, w];
    };

    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); R.ready = false; R.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { R.lost = false; try { init(); } catch (err) { console.error(err); } });
    init();
    return R;
  }
  root.Gfx = { create, MESH, LAYER };
})(typeof window !== 'undefined' ? window : globalThis);
