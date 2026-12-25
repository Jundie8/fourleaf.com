/* Four Leaf Labs: the clover field behind every page.
   Hand-written WebGL2, no libraries, no downloads: every clover is a small 3D plant whose stem bends
   with the wind. The pointer pushes the field around, and a click or tap sends out a gust.
   It is one world: <body data-field="…"> says where the big clover stands on that page, and going to
   another page pans the camera there. On the home page the clover is also the leaf picker (the page's
   own radio buttons, underneath).
   If anything is missing (WebGL2, a real GPU) pages keep a plain background, and home its flat clover.
   With reduced motion the field is one still picture. */
(() => {
  'use strict';

  const stage = document.querySelector('.stage');
  const box = document.querySelector('.stage .clover-box');
  const HOME = Boolean(stage && box), PAGE = document.body.dataset.field || 'home';
  const root = document.documentElement;
  const canvas = document.createElement('canvas');
  canvas.className = HOME ? 'scene' : 'scene fixed';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, failIfMajorPerformanceCaveat: true });
  if (!gl) { root.classList.add('scene-off'); return; } // scene-off: show the flat clover

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const still = { get matches() { return reduce.matches || root.classList.contains('still'); } }; // the device's setting, or the pause button
  const NEAR = 2.1, FAR = 46, FOCAL = 2.2, CAM = 2.05, HERO = 7.2, SPREAD = 1.15;
  const TAU = Math.PI * 2;
  // the same clovers and clouds on every page, so they need the same "random" numbers
  let seed = 1;
  const reseed = n => { seed = n; };
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---- colours ------------------------------------------------------------- */
  const COLOURS = {
    bg: '#1a1814', top: '#0e1516', low: '#5d7a72', cloud: '#0b1112', lit: '#93aea4',
    deep: '#053527', mid: '#0f8f66', pale: '#d5eedd', fog: '#4b665f', ground: '#04150f', live: '#12c98d', bud: '#1d4a3c', rim: '#a9f0d2',
  };
  for (const k of Object.keys(COLOURS)) COLOURS[k] = [1, 3, 5].map(i => parseInt(COLOURS[k].slice(i, i + 2), 16) / 255);

  /* ---- shaders ------------------------------------------------------------ */
  const COMMON = `#version 300 es
precision highp float;
uniform float uAsp, uShift, uT, uPan; // uPan: how far the camera has moved sideways
uniform vec3 bg, top, low, cloud, lit, deep, mid, pale, fog, ground, live, bud, rim;
uniform sampler2D uNoise, uPush;
const float F = ${FOCAL.toFixed(3)}, CAM = ${CAM.toFixed(3)}, N0 = ${NEAR.toFixed(3)}, F0 = ${FAR.toFixed(3)};
float halfW(float d) { return d * uAsp / F; }
vec4 project(vec3 p) {
  return vec4(F / uAsp * p.x, F * (p.y - CAM) + uShift * p.z, (F0 + N0) / (F0 - N0) * p.z - 2. * F0 * N0 / (F0 - N0), p.z);
}
float terrain(float u, float x, float d) { // keep in step with terrain() below
  float r = max(u - .12, 0.), l = max(-u - .3, 0.);
  return smoothstep(3., 16., d) * d * (r * r * .11 + l * l * .1) + .1 * sin(x * .8 + d * .45) + .07 * sin(d * 1.1 - x * .5);
}
`;
  const WIND = `
vec3 windAt(vec2 p, float u, float d) { // xy: push, z: how hard the gust is
  float a = textureLod(uNoise, vec2(p.x * .018 - uT * .032, p.y * .03 + uT * .006), 0.).r;
  float b = textureLod(uNoise, vec2(p.x * .07 - uT * .11, p.y * .09 + uT * .02), 0.).g;
  float g = smoothstep(.42, .7, a) * (.55 + .9 * b);
  vec2 w = vec2(1., -.22) * (.28 + 1.25 * g + .35 * (b - .5));
  float v = (1. / d - 1. / F0) / (1. / N0 - 1. / F0);
  vec2 push = textureLod(uPush, vec2(u / ${SPREAD.toFixed(2)} * .5 + .5, v), 0.).xy;
  return vec3(w + push, g + .5 * length(push));
}
`;
  const FIELD_V = COMMON + WIND + `
layout(location=0) in vec4 aV; // leaf: across, along, which leaf, edge.  stem: side, height, -1, 0
layout(location=1) in vec4 iA; // across the view, depth, height, random
layout(location=2) in vec4 iB; // three randoms, leaf size
out vec2 vL; out vec3 vN; out float vGust, vRand, vAo, vDist, vStem, vEdge;
void main() {
  const float S = ${SPREAD.toFixed(2)};
  float d = iA.y, u = mod(iA.x - uPan / halfW(d) + S, 2. * S) - S, x = u * halfW(d), g = terrain(u, x + uPan, d);
  vec3 w3 = windAt(vec2(x + uPan, d), u, d);
  float shake = sin(uT * (5. + 4. * iB.x) + iA.w * 40.);
  vec2 w = w3.xy + (iB.xy - .5) * .5 + vec2(1., .4) * shake * .07 * (.4 + w3.z);
  float m = max(length(w), .001), th = 1.75 * (1. - exp(-m * .75)) + .001;
  vec2 dir = w / m;
  float s = aV.z < 0. ? aV.y : 1.;
  vec3 at = vec3(x, g, d) + iA.z * vec3(dir.x * (1. - cos(th * s)), sin(th * s), dir.y * (1. - cos(th * s))) / th;
  vec3 p; vStem = 0.; vL = aV.xy; vEdge = aV.w;
  vec3 cam = normalize(vec3(0., CAM, 0.) - at);
  if (aV.z < 0.) {
    p = at + vec3(aV.x * (.011 + d * .0006), 0., 0.);
    vN = cam; vStem = 1.;
  } else {
    vec3 T = vec3(dir.x * sin(th), cos(th), dir.y * sin(th));
    vec3 N = normalize(T * .5 + cam * .85 + (iB.xyz - .5) * .65);
    vec3 U = normalize(cross(vec3(.05, 1., 0.), N)), V = cross(N, U);
    float a = aV.z * 1.5708 + (iB.z - .5) * 1.3 + shake * .06 * m;
    vec3 A = cos(a) * V + sin(a) * U, S = cos(a) * U - sin(a) * V;
    float l = aV.y, R = iB.w;
    float lift = .3 * l * l - .1 + .42 * abs(aV.x) + sin(uT * 11. + iA.w * 60. + aV.z * 1.7) * .13 * l * min(m, 1.6);
    p = at + R * (A * l + S * aV.x + N * lift + vec3(dir.x, 0., dir.y) * l * l * .22 * m);
    vN = normalize(N - A * .55 * l - S * sign(aV.x) * .4);
  }
  vAo = clamp((p.y - g) / 1.45, 0., 1.);
  vGust = clamp(w3.z, 0., 1.4); vRand = iA.w; vDist = d;
  gl_Position = project(p);
  // Each clover is its own layer, ordered by where it is rooted: leaves pass in front of or behind
  // one another in the wind but never slice through.
  float layer = d - (aV.z < 0. ? 0. : .0002 + .0002 * aV.z);
  gl_Position.z = ((F0 + N0) / (F0 - N0) - 2. * F0 * N0 / (F0 - N0) / layer) * gl_Position.w;
}`;
  const FIELD_F = COMMON + `
in vec2 vL; in vec3 vN; in float vGust, vRand, vAo, vDist, vStem, vEdge;
out vec4 o;
void main() {
  vec3 sun = normalize(vec3(.55, .75, .25)), n = normalize(vN);
  vec3 c = mix(deep, mid, .25 + .75 * vRand);
  float ax = abs(vL.x);
  if (vStem < .5) {
    float band = vL.y - .62 + ax * .55; // the pale chevron real clover leaves carry
    c = mix(c, pale, .22 * smoothstep(.11, .0, abs(band)));
    c = mix(c, pale, .3 * smoothstep(.035, .0, ax) * smoothstep(1., .2, vL.y));
    c = mix(c, pale, .16 * vEdge * vEdge * vEdge);
    c = mix(c, pale, clamp(vGust * .72, 0., .82) * (.35 + .65 * vAo) * (.68 + .32 * fract(vRand * 7.3))); // wind turns up the silver side
    c *= mix(.6, 1.06, smoothstep(.0, .75, vL.y)) * (1. - .16 * smoothstep(.86, 1., vEdge)); // darker heart and rim, so each layer reads
  } else c = mix(deep, mid, .5 * vL.y);
  float light = .62 + .5 * max(dot(n, sun), 0.) + .22 * pow(max(-n.z, 0.), 2.);
  c *= light * mix(.16, 1.04, vAo * vAo * (3. - 2. * vAo));
  c = mix(c, fog, 1. - exp(-max(vDist - 5., 0.) * .036));
  o = vec4(c, 1.);
}`;
  const GROUND_V = COMMON + `
layout(location=0) in vec2 aV; out float vDist;
void main() {
  float d = N0 * pow(F0 / N0, aV.y), x = aV.x * 1.2 * halfW(d);
  vDist = d; gl_Position = project(vec3(x, terrain(aV.x * 1.2, x + uPan, d) + .02 * d, d));
}`;
  const GROUND_F = COMMON + `
in float vDist; out vec4 o;
void main() {
  vec3 c = mix(ground, mix(deep, fog, .6), 1. - exp(-max(vDist - 4., 0.) * .06));
  o = vec4(c, 1.);
}`;
  const SKY_V = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.), 1., 1.); }`;
  const SKY_F = COMMON + `
uniform vec2 uRes; uniform vec3 uGlow; uniform float uWide; out vec4 o;
float fb(vec2 p) { return texture(uNoise, p).r * .65 + texture(uNoise, p * 2.7 + .37).r * .35; }
void main() {
  vec2 q = gl_FragCoord.xy / uRes * 2. - 1.;
  float h = max(q.y - uShift, 0.);
  vec2 p = vec2(q.x * uAsp + uPan * .1, 1.6) / (h * .8 + .42) * vec2(.062, .1) + vec2(-uT * .0032, uT * .0008);
  float warp = texture(uNoise, p * .8 + uT * .0011).g;
  float n = fb(p + warp * .07), n2 = fb(p + warp * .07 + vec2(-.012, .02));
  float dens = smoothstep(.4, .6, n), edge = clamp((n - n2) * 6. + .22, 0., 1.);
  vec3 c = mix(low, top, smoothstep(0., 1.05, h));
  c = mix(c, cloud, dens * .82);
  c = mix(c, lit, edge * .72 * (1. - .6 * smoothstep(.3, 1.2, h)));
  // quieter behind the words
  float quiet = mix(smoothstep(.15, .75, h), smoothstep(.25, -.55, q.x), uWide);
  c = mix(c, mix(bg, top, .6), quiet * .74);
  float r = length((q - uGlow.xy) * vec2(uAsp, 1.)) / uGlow.z;
  c += vec3(.07, .24, .17) * exp(-r * r * 1.1) * 1.;
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160.;
  o = vec4(c, 1.);
}`;
  // things on the wind: loose leaves (mesh) and specks (points)
  const FLY_V = COMMON + `
layout(location=0) in vec4 aV; layout(location=1) in vec4 iA; layout(location=2) in vec4 iB;
uniform float uPoint, uPx; out vec2 vL; out float vA, vLight;
void main() {
  float d = mix(2.6, 15., iA.y * iA.y), run = uT * (.05 + .07 * iA.z) * 7. / (d + 3.) + iA.x - uPan / (2.6 * halfW(d));
  float u = fract(run) * 2.6 - 1.3, lap = floor(run);
  float y0 = fract(iA.w + lap * .618);
  vec3 c = vec3(u * halfW(d), .8 + y0 * d * .42 + .18 * sin(uT * 1.3 + iB.x * 40.) + .3 * sin(u * 3. + iB.y * 9.), d);
  vL = aV.xy; vA = smoothstep(1.3, 1.05, abs(u));
  float a = uT * (1.2 + 2.5 * iB.x) + iB.y * 40., b = uT * (.9 + 2. * iB.z) + iB.x * 30.;
  vec3 X = vec3(cos(a), sin(a) * cos(b), sin(a) * sin(b)), Y = vec3(-sin(a), cos(a) * cos(b), cos(a) * sin(b));
  vLight = .7 + .3 * abs(cos(a) * cos(b));
  vec3 p = uPoint > .5 ? c : c + (X * aV.x + Y * (aV.y - .5)) * iB.w;
  gl_Position = project(p);
  gl_PointSize = uPx * (.5 + iB.w) / d;
}`;
  const FLY_F = COMMON + `
in vec2 vL; in float vA, vLight; uniform float uPoint; out vec4 o;
void main() {
  if (uPoint > .5) {
    float r = length(gl_PointCoord - .5) * 2.;
    o = vec4(pale, vA * (1. - smoothstep(.1, 1., r)) * .6);
  } else o = vec4(mix(mix(live, pale, .35), pale, .4 * smoothstep(.05, .0, abs(vL.x))) * vLight, vA * .95);
}`;
  const HERO_V = COMMON + `
layout(location=0) in vec4 aV;
uniform vec3 uHead, uBase, uBend; uniform vec2 uTilt; uniform float uR, uSpin; out vec4 vL; out vec3 vN, vA, vS; flat out int vK;
void main() {
  vL = aV; vec3 p; vK = int(aV.z);
  if (aV.z < 0.) {
    float s = aV.y, i = 1. - s;
    p = i * i * uBase + 2. * i * s * uBend + s * s * uHead;
    vec3 t = normalize(2. * i * (uBend - uBase) + 2. * s * (uHead - uBend));
    p += vec3(t.y, -t.x, 0.) * aV.x * uR * mix(.062, .034, s);
    float back = 1. + .5 * uR * smoothstep(.2, .9, s) / p.z; // tucked behind the leaves, without moving on screen
    p = vec3(p.x * back, CAM + (p.y - CAM) * back, p.z * back);
    vN = vec3(0., 0., -1.); vA = t; vS = vec3(t.y, -t.x, 0.);
  } else {
    float a = aV.z * 1.5707963 + uSpin, l = aV.y, x = aV.x;
    vec3 N = normalize(vec3(uTilt, -1.)), U = normalize(vec3(1., 0., uTilt.x)), V = normalize(vec3(0., 1., uTilt.y));
    vec3 A = cos(a) * V + sin(a) * U, S = cos(a) * U - sin(a) * V;
    float flut = sin(uT * 2.3 + aV.z * 1.9) * .045 + sin(uT * 7.1 + aV.z * 3.) * .012;
    float lift = .34 * sqrt(x * x + .002) - .3 * x * x + (.16 + flut) * l - .26 * l * l + aV.z * .004;
    p = uHead + uR * .97 * (A * (l - .012) + S * x + N * lift);
    vN = N; vA = A; vS = S;
  }
  gl_Position = project(p);
}`;
  const HERO_F = COMMON + `
in vec4 vL; in vec3 vN, vA, vS; flat in int vK;
uniform vec4 uSel; out vec4 o;
void main() {
  vec3 sun = normalize(vec3(.6, .75, -.55)), eye = vec3(0., 0., -1.), c, n;
  if (vL.z < 0.) {
    n = normalize(vN * sqrt(max(1. - vL.x * vL.x, 0.)) + vS * vL.x);
    c = mix(mix(deep, live, .35), live, vL.y) * (.42 + .75 * max(dot(n, sun), 0.));
    c += .25 * rim * pow(1. - max(dot(n, eye), 0.), 3.);
    o = vec4(c, 1.); return;
  }
  float x = vL.x, l = vL.y, ax = abs(x), on = uSel[vK];
  float ribs = sin((l - ax * .75) * 62.); // side veins sweep up from the midrib
  float dx = sign(x) * (.34 * ax / sqrt(x * x + .002) - .6 * ax) + sign(x) * ribs * .05 * smoothstep(.02, .1, ax);
  float dl = .16 - .52 * l + ribs * .06;
  n = normalize(vN - vS * dx - vA * dl);
  float diff = max(dot(n, sun), 0.), riml = vL.w * vL.w;
  float spec = pow(max(dot(reflect(-sun, n), eye), 0.), 26.);
  float chev = smoothstep(.1, .0, abs(l - .66 + ax * .6)) * smoothstep(1., .55, vL.w);
  vec3 a = mix(live * .8, live * 1.12, l); a = mix(a, pale, .2 * chev);
  vec3 b = mix(bud, live, .12 * l); b = mix(b, pale, .1 * chev);
  c = mix(b, a, on);
  c *= .5 + .72 * diff + .16 * l;
  float vein = smoothstep(.017, .004, ax) * smoothstep(.92, .5, l) + .16 * smoothstep(.75, 1., ribs) * smoothstep(1., .6, vL.w);
  c = mix(c, pale, vein * mix(.35, .6, on));
  c += rim * (spec * mix(.12, .4, on) + smoothstep(.9, 1., vL.w) * mix(.22, .3, on));
  c = mix(live * .62, c, smoothstep(.0, .22, l)); // every leaf runs into the stem's green
  o = vec4(c, 1.);
}`;

  // gusts made visible: thin streaks that ride the wind, some curling into a loop
  const AIR_V = COMMON + `
layout(location=0) in vec2 aV; // along the streak, side
uniform vec2 uRes; uniform float uAir, uPx; out float vA, vS;
vec4 h4(float n) { return fract(sin(vec4(n, n + 1.3, n + 2.7, n + 4.1) * vec4(127.1, 311.7, 74.7, 269.5)) * 43758.5453); }
vec4 r, r2;
vec2 path(float q) {
  float turn = 6.2832 * smoothstep(-.05, .05, q - .3 - .45 * r2.x), size = r2.y > .45 ? .075 + .05 * r2.z : 0.;
  vec2 p = vec2(-1.25 + 2.5 * q, uShift + .1 + r.y * .95 + .07 * sin(q * 5. + r.z * 6.3) + .025 * sin(q * 13. + r.w * 6.3));
  return p + size * vec2(sin(turn) / uAsp, 1. - cos(turn));
}
void main() {
  float id = float(gl_InstanceID), run = uAir * (.3 + .25 * fract(id * .618)) + fract(id * .381);
  float lap = floor(run); r = h4(id * 3.1 + lap * 7.7); r2 = h4(id * 5.3 + lap * 2.9 + 11.);
  float q = fract(run) * 1.4 - aV.x * (.22 + .2 * r.x);
  vec2 p = path(q), t = normalize((path(q + .002) - p) * vec2(uAsp, 1.));
  vA = smoothstep(0., .12, q) * smoothstep(1., .85, q) * pow(max(sin(3.1416 * aV.x), 0.), 1.4) * (.45 + .55 * r.w); vS = aV.y;
  p += vec2(-t.y / uAsp, t.x) * aV.y * (1.1 + 1.5 * r2.w) * uPx * 2. / uRes.y;
  float d = r.x < .45 ? 5. : 12.; // some pass in front of the big clover, some behind
  gl_Position = vec4(p, (F0 + N0) / (F0 - N0) - 2. * F0 * N0 / (F0 - N0) / d, 1.);
}`;
  const AIR_F = COMMON + `
in float vA, vS; uniform float uBlow; out vec4 o;
void main() { o = vec4(pale, vA * uBlow * .5 * (1. - vS * vS)); }`;
  // a seven-spot ladybug, shaded as a small glossy dome in the same light as the clover
  const BUG_V = COMMON + `
uniform vec2 uAt, uRes; uniform float uSize, uTurn; out vec2 q;
void main() {
  q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 3.8 - 1.9;
  float c = cos(uTurn), s = sin(uTurn);
  gl_Position = vec4(uAt + vec2(q.x * c + q.y * s, q.y * c - q.x * s) * uSize * vec2(1. / uAsp, 1.), 0., 1.);
}`;
  const BUG_F = COMMON + `
in vec2 q; uniform float uTurn, uWalk, uOpen, uAlpha, uSide, uFar; out vec4 o; // uSide: 1 seen from the side (flying), 0 from above
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
vec4 col = vec4(0.);
void over(vec3 c, float a) { col = vec4(c * a + col.rgb * (1. - a), a + col.a * (1. - a)); }
float oval(vec2 p, vec2 c, vec2 r, float a) { p -= c; float k = cos(a), l = sin(a); return length(vec2(p.x * k + p.y * l, p.y * k - p.x * l) / r); }
vec3 ball(vec2 p, vec2 c, vec2 r, float a) { // the normal of an egg shape, for shading
  p -= c; float k = cos(a), l = sin(a); vec2 e = vec2(p.x * k + p.y * l, p.y * k - p.x * l) / r;
  vec3 n = vec3(e / r * min(r.x, r.y), sqrt(max(1. - dot(e, e), 0.)) + .08); n.xy = vec2(n.x * k - n.y * l, n.x * l + n.y * k); return normalize(n);
}
void shell(vec2 p, vec2 c, vec2 r, float a, float px, vec3 sun, float shade) { // one raised red wing case
  float e = oval(p, c, r, a); vec3 n = ball(p, c, r, a), dark = vec3(.022, .02, .022);
  vec3 k = mix(vec3(.4, .018, .012), vec3(.8, .09, .025), n.z);
  vec2 d = p - c; d = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a)) / r;
  float sp = min(length((d - vec2(.45, .1)) * vec2(1., .55)) - .19, min(length((d - vec2(-.1, .3)) * vec2(1., .55)) - .2, length((d - vec2(-.52, -.15)) * vec2(1., .55)) - .17));
  k = mix(k, dark, smoothstep(px, -px, sp));
  k = k * (.22 + 1.05 * max(dot(n, sun), 0.)) + vec3(1., .95, .88) * .7 * pow(max(dot(n, normalize(sun + vec3(0., 0., 1.))), 0.), 50.);
  over(k * shade, smoothstep(1. + px * 2., 1. - px * 2., e));
}
void sideView(vec2 p, float px) { // p.x forward, p.y up; the legs hang, the shell is raised and the wings beat above the back
  vec3 sun = normalize(vec3(.35, .8, .6)), dark = vec3(.022, .02, .022);
  shell(p, vec2(.1, .74), vec2(.68, .36), 1.95, px, sun, .6);
  for (int i = 0; i < 3; i++) {
    float a = mix(1.75, 2.75, float(i) * .5) + .25 * sin(uT * 43. + float(i) * 2.1);
    vec2 c = vec2(.12, .26) + vec2(cos(a), sin(a)) * .78;
    float e = oval(p, c, vec2(.8, .25), a);
    over(vec3(.78, .86, .8), smoothstep(1.03, .92, e) * (.16 + .2 * smoothstep(.7, 1., e)));
  }
  for (int k = 0; k < 2; k++) for (int i = 0; i < 3; i++) { // far legs, then near ones
    float f = float(i), far = 1. - float(k), sway = .05 * sin(uT * 5. + f * 1.3 + far);
    vec2 hip = vec2(.42 - f * .3 + far * .09, -.2), knee = hip + vec2(.1 - f * .1, -.27), foot = knee + vec2(-.2 - f * .03 + sway, -.24);
    over(dark + .03 + far * .05, smoothstep(px, -px, min(seg(p, hip, knee) - .045, seg(p, knee, foot) - .028)));
  }
  vec2 ac = vec2(-.14, -.03), ar = vec2(.7, .31); vec3 n = ball(p, ac, ar, -.06); // the body
  float ring = smoothstep(0., .35, abs(fract(p.x * 4.2) - .5));
  over((dark + vec3(.05, .032, .025) * ring) * (.5 + 1.5 * max(dot(n, sun), 0.)) + .1 * pow(max(dot(n, normalize(sun + vec3(0., 0., 1.))), 0.), 30.), smoothstep(1. + px * 2., 1. - px * 2., oval(p, ac, ar, -.06)));
  over(dark + .03, smoothstep(px, -px, min(min(seg(p, vec2(.93, .06), vec2(1.14, .26)), seg(p, vec2(.95, .02), vec2(1.2, .16))) - .02, min(length(p - vec2(1.15, .27)), length(p - vec2(1.21, .165))) - .04)));
  vec2 hc = vec2(.84, -.02), hr = vec2(.2, .2); n = ball(p, hc, hr, 0.); // head and eye
  over(dark + .12 * max(dot(n, sun), 0.), smoothstep(1. + px * 4., 1. - px * 4., oval(p, hc, hr, 0.)));
  over(vec3(.6, .62, .56), smoothstep(px, -px, length(p - vec2(.9, .04)) - .035));
  vec2 cc = vec2(.55, .08), cr = vec2(.29, .32); n = ball(p, cc, cr, -.25); // the collar and its pale mark
  vec3 col2 = mix(dark, vec3(.86, .84, .74), smoothstep(px, -px, length((p - vec2(.63, .1)) / vec2(1., 1.3)) - .1));
  over(col2 * (.35 + .8 * max(dot(n, sun), 0.)) + .25 * pow(max(dot(n, normalize(sun + vec3(0., 0., 1.))), 0.), 40.), smoothstep(1. + px * 3., 1. - px * 3., oval(p, cc, cr, -.25)));
  shell(p, vec2(-.1, .56), vec2(.74, .42), 2.4, px, sun, 1.);
}
void topView(vec2 q) {
  float px = max(fwidth(q.x), fwidth(q.y)) * .8, c = cos(uTurn), s = sin(uTurn), side = q.x < 0. ? -1. : 1.;
  vec2 m = vec2(abs(q.x), q.y);
  vec3 sun = normalize(vec3(.6, .75, .75)); sun.xy = vec2(sun.x * c - sun.y * s, sun.x * s + sun.y * c); // turned into the bug's own frame
  vec3 dark = vec3(.022, .02, .022);
  vec2 sh = q + sun.xy * .3;
  over(vec3(0., .03, .02), .55 * smoothstep(1.25, .45, length((sh - vec2(0., -.02)) / vec2(.9, 1.05))) * (1. - uOpen));
  for (int i = 0; i < 3; i++) { // legs, tripod gait
    float f = float(i), step = sin(uT * 17. + (f + (side > 0. ? 1. : 0.)) * 3.1416) * .11 * uWalk;
    vec2 hip = vec2(.5, .42 - f * .42), knee = vec2(.93, .58 - f * .6 + step), foot = vec2(1.13, .56 - f * .78 + step * 1.6);
    float leg = min(seg(m, hip, knee) - .045, seg(m, knee, foot) - .026);
    over(dark + .03, smoothstep(px, -px, leg));
  }
  over(dark + .03, smoothstep(px, -px, min(seg(m, vec2(.12, 1.02), vec2(.27, 1.22)) - .02, length(m - vec2(.28, 1.24)) - .04)));
  if (uOpen > .01) {
    for (int i = 0; i < 2; i++) { // flight wings, beating too fast to see: two soft positions each
      float beat = mix(1.15, 1.75, float(i)) + .22 * sin(uT * 47. + float(i) * 2.), wc = cos(beat), ws = sin(beat);
      vec2 r = m - vec2(.2, .3); r = vec2(r.x * wc + r.y * ws, r.y * wc - r.x * ws) - vec2(0., -.85); // root at the shoulder
      r = vec2(r.x, r.y) / vec2(.36, .9); float wl = length(r);
      over(vec3(.78, .86, .8), uOpen * smoothstep(1.02, .9, wl) * (.2 + .2 * smoothstep(.7, 1., wl)));
    }
    vec2 g = (q - vec2(0., -.2)) / vec2(.5, .78); float gr = length(g); // the body under the shell
    vec3 gn = normalize(vec3(g, sqrt(max(1. - gr * gr, 0.)) + .1));
    float ring = smoothstep(.0, .35, abs(fract(q.y * 4.2) - .5));
    over((dark + vec3(.05, .032, .025) * ring) * (.5 + 1.4 * max(dot(gn, sun), 0.)) + .12 * pow(max(dot(gn, normalize(sun + vec3(0., 0., 1.))), 0.), 30.), uOpen * smoothstep(1. + px * 2., 1. - px * 2., gr));
  }
  float hd = length((q - vec2(0., .88)) / vec2(.33, .24)); // head
  over(dark + .16 * pow(max(1. - hd, 0.), .5) * max(dot(normalize(vec3(q - vec2(0., .88), .25)), sun), 0.), smoothstep(1. + px * 3., 1. - px * 3., hd));
  vec2 e = (q - vec2(0., .62)) / vec2(.56, .31); // the black collar with its two pale marks
  float er = length(e); vec3 en = normalize(vec3(e, sqrt(max(1. - er * er, 0.)) + .15));
  vec3 cc = mix(dark, vec3(.86, .84, .74), smoothstep(.15, .11, length((m - vec2(.36, .67)) / vec2(1., 1.25))));
  over(cc * (.35 + .8 * max(dot(en, sun), 0.)) + .3 * pow(max(dot(en, normalize(sun + vec3(0., 0., 1.))), 0.), 40.), smoothstep(1. + px * 2., 1. - px * 2., er));
  // the two wing cases, hinged at the shoulders
  float a = uOpen * .95, ca = cos(a), sa = sin(a);
  vec2 w = m - vec2(.12, .55); w = vec2(w.x * ca + w.y * sa, w.y * ca - w.x * sa) + vec2(.12, .55);
  vec2 b = (w - vec2(0., -.13)) / vec2(.8, .88);
  float br = length(b);
  if (w.x > -px * 1.5 && br < 1.1) {
    float z = sqrt(max(1. - br * br, 0.));
    vec3 n = normalize(vec3(b.x * side, b.y, z * 1.05 + .05));
    float diff = max(dot(n, sun), 0.), spec = pow(max(dot(n, normalize(sun + vec3(0., 0., 1.))), 0.), 70.), rimL = pow(1. - n.z, 3.);
    vec3 k = mix(vec3(.4, .018, .012), vec3(.8, .09, .025), z);
    vec2 sp = b; // spots sit on the dome, so they flatten toward its edge
    float d = min(length((sp - vec2(0., .62)) / vec2(1., .85)) - .17, length((sp - vec2(.45, .28)) / vec2(.92, 1.)) - .19);
    d = min(d, min(length((sp - vec2(.68, -.24)) / vec2(.72, 1.)) - .19, length((sp - vec2(.32, -.5)) / vec2(.95, .85)) - .185));
    k = mix(k, dark, smoothstep(.02 + px, -.02 - px, d));
    k = mix(k, dark, .85 * smoothstep(.022 + px, .0, w.x)); // the seam
    vec3 lit2 = k * (.2 + 1.05 * diff) + vec3(1., .95, .88) * spec * .75 + fog * rimL * .35;
    lit2 *= mix(1., .45, smoothstep(.8, 1., br));
    over(lit2, smoothstep(1. + px, 1. - px * 1.5, br) * smoothstep(-px * 1.5, 0., w.x));
  }
}
void main() {
  // landing is a roll: the side turns away as the back comes round
  float roll = (1. - uSide) * 1.5708, k = smoothstep(.35, .65, uSide), px = max(fwidth(q.x), fwidth(q.y)) * .8;
  vec4 side = vec4(0.);
  if (k > 0.) { sideView(vec2(q.y, -q.x / max(cos(roll), .4)), px); side = col; col = vec4(0.); }
  if (k < 1.) topView(vec2(q.x / max(sin(roll), .4), q.y));
  col = mix(col, side, k);
  col.rgb = mix(col.rgb, fog * col.a, uFar); // distance takes the edge off the colours
  o = col * uAlpha;
}`;

  /* ---- plumbing ------------------------------------------------------------ */
  function program(vs, fs) {
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    const check = () => { // waits for the driver, so ask only once everything has been handed over
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) + shaders.map(s => gl.getShaderInfoLog(s)).join('\n'));
    };
    const at = {};
    return { p, check, u: name => (name in at ? at[name] : (at[name] = gl.getUniformLocation(p, name))) };
  }
  const buffer = data => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  function attr(loc, buf, size, stride, offset, divisor) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(loc, divisor);
  }

  // The brand's heart-shaped leaf (the same path as the logo), as points up its right-hand edge.
  const CURVES = [[0, 0, 2, 4, 14, 12, 14, 22], [14, 22, 14, 29, 9, 33, 5, 33], [5, 33, 2, 33, 0, 31, 0, 28]];
  const outline = steps => {
    const pts = [[0, 0]];
    CURVES.forEach((c, k) => {
      for (let i = 1; i <= steps[k]; i++) {
        const t = i / steps[k], q = 1 - t;
        const f = o => (q * q * q * c[o] + 3 * q * q * t * c[2 + o] + 3 * q * t * t * c[4 + o] + t * t * t * c[6 + o]) / 33;
        pts.push([f(0), f(1)]);
      }
    });
    return pts;
  };
  // each half: strips from the midrib out to the edge
  function leaf(out, k, steps, cols) {
    const pts = outline(steps), top = 28 / 33;
    const mix = (p, c) => { const my = Math.min(p[1], top); return [p[0] * c, my + (p[1] - my) * c, k, c]; };
    for (const side of [1, -1]) {
      for (let i = 0; i < pts.length - 1; i++) {
        for (let j = 0; j < cols; j++) {
          const a = mix(pts[i], j / cols), b = mix(pts[i], (j + 1) / cols), c = mix(pts[i + 1], (j + 1) / cols), d = mix(pts[i + 1], j / cols);
          for (const v of [a, b, c, a, c, d]) out.push(v[0] * side, v[1], v[2], v[3]);
        }
      }
    }
  }
  function stem(out, n) {
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      for (const [x, s] of [[-1, a], [1, a], [1, b], [-1, a], [1, b], [-1, b]]) out.push(x, s, -1, 0);
    }
  }
  const mesh = (steps, cols, stems) => {
    const v = [];
    if (stems) stem(v, stems);
    for (let k = 0; k < 4; k++) leaf(v, k, steps, cols);
    // neighbouring triangles share corners: each is worked out once
    const seen = new Map(), corners = [], order = [];
    for (let i = 0; i < v.length; i += 4) {
      const key = v[i] + 0 + ',' + v[i + 1] + ',' + v[i + 2] + ',' + v[i + 3];
      if (!seen.has(key)) { seen.set(key, seen.size); corners.push(v[i] + 0, v[i + 1], v[i + 2], v[i + 3]); }
      order.push(seen.get(key));
    }
    const list = [];
    for (let i = 0; i < order.length; i += 3) {
      const [a, b, c] = order.slice(i, i + 3);
      if (a !== b && b !== c && a !== c) list.push(a, b, c);
    }
    return { buf: buffer(new Float32Array(corners)), list: new Uint16Array(list), n: list.length };
  };

  // one small tiling noise picture feeds the wind and the clouds
  const S = 256, data = new Uint8Array(S * S * 4);
  function noiseTexture() {
    const layer = period => {
      const g = new Float32Array(period * period), at = new Uint8Array(S), next = new Uint8Array(S), part = new Float64Array(S), out = new Float64Array(S * S);
      for (let i = 0; i < g.length; i++) g[i] = rand();
      for (let i = 0; i < S; i++) { const f = (i / S) * period; at[i] = Math.floor(f); next[i] = (at[i] + 1) % period; part[i] = smooth(0, 1, f - at[i]); }
      for (let y = 0, i = 0; y < S; y++) {
        const y0 = at[y] * period, y1 = next[y] * period, ty = part[y];
        for (let x = 0; x < S; x++, i++) {
          const tx = part[x], a = g[y0 + at[x]], b = g[y0 + next[x]], c = g[y1 + at[x]], d = g[y1 + next[x]];
          out[i] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
        }
      }
      return out;
    };
    const big = [5, 10, 20, 40, 80].map(layer), small = [8, 17].map(layer);
    for (let k = 0, i = 0; k < S * S; k++, i += 4) {
      let v = 0, w = 0.5;
      for (let j = 0; j < 5; j++) { v += big[j][k] * w; w /= 2; }
      data[i] = clamp(v / 0.97, 0, 1) * 255;
      data[i + 1] = (small[0][k] * 0.7 + small[1][k] * 0.3) * 255;
      data[i + 3] = 255;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  }

  function noiseAt(u, v, ch) { // the same smooth, repeating lookup the graphics card does
    const x = u * S - 0.5, y = v * S - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (i, j) => data[((j & (S - 1)) * S + (i & (S - 1))) * 4 + ch] / 255;
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  function gustAt(x, d) { // keep in step with windAt() above
    const a = noiseAt(x * 0.018 - time * 0.032, d * 0.03 + time * 0.006, 0), b = noiseAt(x * 0.07 - time * 0.11, d * 0.09 + time * 0.02, 1);
    return smooth(0.42, 0.7, a) * (0.55 + 0.9 * b);
  }

  /* ---- the push map: a springy sheet over the field that pointers dent ------ */
  const GW = 80, GH = 40, pos = new Float32Array(GW * GH * 2), vel = new Float32Array(GW * GH * 2);
  const rings = [];
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, on: false };
  let pushTex, asp = 1, shift = 0, W = 1, H = 1;

  // field cell -> where it sits on screen (-1..1), allowing for the hills
  const cellY = new Float32Array(GW * GH), cellX = new Float32Array(GW);
  function terrain(u, x, d) {
    const r = Math.max(u - 0.12, 0), l = Math.max(-u - 0.3, 0);
    return smooth(3, 16, d) * d * (r * r * 0.11 + l * l * 0.1) + 0.1 * Math.sin(x * 0.8 + d * 0.45) + 0.07 * Math.sin(d * 1.1 - x * 0.5);
  }
  function mapCells() {
    for (let i = 0; i < GW; i++) {
      const u = (((i + 0.5) / GW) * 2 - 1) * SPREAD;
      cellX[i] = u;
      for (let j = 0; j < GH; j++) {
        const d = 1 / (((j + 0.5) / GH) * (1 / NEAR - 1 / FAR) + 1 / FAR);
        cellY[j * GW + i] = (FOCAL * (terrain(u, (u * d * asp) / FOCAL, d) + 1.12 - CAM)) / d + shift;
      }
    }
  }
  function springs(dt) {
    const speed = Math.hypot(pointer.vx, pointer.vy);
    for (let j = 0, c = 0; j < GH; j++) for (let i = 0; i < GW; i++, c++) {
      const k = c * 2;
      let fx = -30 * pos[k] - 4.4 * vel[k], fy = -30 * pos[k + 1] - 4.4 * vel[k + 1];
      if (pointer.on) {
        const dx = (cellX[i] - pointer.x) * asp, dy = cellY[c] - pointer.y, r2 = dx * dx + dy * dy;
        if (r2 < 0.5) {
          const near = Math.exp(-r2 * 22), r = Math.sqrt(r2) + 0.05;
          fx += near * (pointer.vx * 26 + (dx / r) * 30);
          fy += near * (pointer.vy * 26 + (dy / r) * 30 + speed * 2);
        }
      }
      for (const ring of rings) {
        const dx = (cellX[i] - ring.x) * asp, dy = (cellY[c] - ring.y) * 1.7, r = Math.hypot(dx, dy) + 0.02;
        const off = (r - ring.age * 1.9) / 0.2;
        if (off * off < 9) {
          const f = Math.exp(-off * off) * 125 * Math.exp(-ring.age * 1.5);
          fx += (dx / r) * f;
          fy += (dy / r) * f;
        }
      }
      vel[k] += fx * dt;
      vel[k + 1] += fy * dt;
      pos[k] = clamp(pos[k] + vel[k] * dt, -4, 4);
      pos[k + 1] = clamp(pos[k + 1] + vel[k + 1] * dt, -4, 4);
    }
    for (const ring of rings) ring.age += dt;
    while (rings.length && rings[0].age > 2.4) rings.shift();
    const drag = Math.exp(-dt * 9);
    pointer.vx *= drag;
    pointer.vy *= drag;
  }

  /* ---- build ---------------------------------------------------------------- */
  let P, M, vao, noise, flyBuf, nearN = 0, farN = 0, quality = 1;
  function plant() { // sown for the current shape of the window: near clovers detailed, far ones simple
    reseed(26);
    const room = clamp(asp, 0.5, 2.2) / 1.6;
    nearN = Math.round(2100 * room);
    farN = Math.round(9500 * room);
    const sow = (n, from, to, bias) => {
      const rows = Array.from({ length: n }, () => from + (to - from) * rand() ** bias).sort((a, b) => a - b); // nearest first
      const v = new Float32Array(n * 8);
      const placed = [];
      const spot = d => { // up close, take the roomiest of a few random spots so big clovers don't pile up
        if (d >= 6) return (rand() * 2 - 1) * SPREAD;
        let best = 0, room = -1;
        for (let k = 7; k > 0; k--) {
          const u = (rand() * 2 - 1) * SPREAD, x = (u * d * asp) / FOCAL;
          let gap = 9;
          for (let j = Math.max(0, placed.length - 90); j < placed.length; j++) { const a = x - placed[j][0], b = d - placed[j][1]; gap = Math.min(gap, Math.sqrt(a * a + b * b)); }
          if (gap > room) { room = gap; best = u; }
        }
        placed.push([(best * d * asp) / FOCAL, d]);
        return best;
      };
      rows.forEach((d, i) => v.set([
        spot(d), d, 0.98 + rand() * 0.62 + (rand() < 0.06 ? 0.25 : 0), rand(),
        rand(), rand(), rand(), (0.15 + rand() * 0.1) * (1 + d / 34),
      ], i * 8));
      return v;
    };
    for (const [name, data] of [['near', sow(nearN, NEAR, 9.5, 1.15)], ['far', sow(farN, 9.5, FAR - 1, 1.5)]]) {
      gl.bindVertexArray(vao[name]);
      if (vao[name].buf) gl.deleteBuffer(vao[name].buf);
      const b = (vao[name].buf = buffer(data));
      attr(1, b, 4, 32, 0, 1);
      attr(2, b, 4, 32, 16, 1);
    }
    gl.bindVertexArray(null);
  }
  function build() {
    P = {
      sky: program(SKY_V, SKY_F), ground: program(GROUND_V, GROUND_F), field: program(FIELD_V, FIELD_F),
      hero: program(HERO_V, HERO_F), fly: program(FLY_V, FLY_F), air: program(AIR_V, AIR_F), bug: program(BUG_V, BUG_F),
    };
    const g = [];
    const gx = 40, gy = 48;
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const a = (i / gx) * 2 - 1, b = ((i + 1) / gx) * 2 - 1, c = j / gy, d = (j + 1) / gy;
      g.push(a, c, b, c, b, d, a, c, b, d, a, d);
    }
    const one = [], strip = [];
    for (let i = 0; i <= 90; i++) strip.push(i / 90, -1, i / 90, 1);
    leaf(one, 0, [5, 3, 2], 1);
    M = {
      near: mesh([5, 3, 2], 1, 7), far: mesh([2, 2, 1], 1, 3), hero: mesh([18, 12, 8], 7, 28),
      ground: { buf: buffer(new Float32Array(g)), n: g.length / 2 }, fly: { buf: buffer(new Float32Array(one)), n: one.length / 4 },
      air: { buf: buffer(new Float32Array(strip)), n: strip.length / 2 },
    };
    vao = {};
    for (const name of Object.keys(M)) {
      vao[name] = gl.createVertexArray();
      gl.bindVertexArray(vao[name]);
      attr(0, M[name].buf, name === 'ground' || name === 'air' ? 2 : 4, 0, 0, 0);
      if (M[name].list) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, M[name].list, gl.STATIC_DRAW);
      }
    }
    reseed(3);
    const f = new Float32Array(170 * 8);
    for (let i = 0; i < 170; i++) f.set([rand(), rand(), rand(), rand(), rand(), rand(), rand(), 0.07 + rand() * 0.09], i * 8);
    flyBuf = buffer(f);
    gl.bindVertexArray(vao.fly);
    attr(1, flyBuf, 4, 32, 0, 1);
    attr(2, flyBuf, 4, 32, 16, 1);
    vao.dots = gl.createVertexArray();
    gl.bindVertexArray(vao.dots);
    attr(1, flyBuf, 4, 32, 0, 0);
    attr(2, flyBuf, 4, 32, 16, 0);
    gl.bindVertexArray(null);
    reseed(11);
    noise = noiseTexture();
    pushTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, pushTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, GW, GH);
    for (const [k, v] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
      gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl[v]);
    }
  }

  /* ---- where the big clover stands ------------------------------------------- */
  const hero = { x: 0, y: 0, unit: 1 }; // its middle and scale right now, in canvas pixels
  let slipX = 0, slipY = 0, nudged = false; // how far the page's own clover has moved since fit(), when a card of another height comes in
  let target = null, from = null, glide = 1, homeX = 0, pan = 0;
  let wide = true, sown = 0;
  function place(page) {
    const unit = (wide ? clamp(Math.min(W * 0.27, innerHeight * 0.46), 200, 380) : clamp(W * 0.56, 210, 280)) / 120;
    if (page === 'home') {
      const room = Math.min(W - 40, 1112);
      return { unit, x: wide ? (W - room) / 2 + 48 + (room - 48) * 0.759 : W / 2, y: H * 0.525, shift: 1 - 2 * 0.64 };
    }
    // Beside the text, never behind it: half out of the picture, or right out, where there's no room.
    const reach = 54 * unit, margin = (W - 664) / 2;
    const x = page === 'away' ? -W * 0.4 - reach : Math.min(margin / 2, margin - reach - 20);
    return { unit, x: page === 'right' ? W - x : x, y: H * 0.5, shift: 1 - 2 * (wide ? 0.74 : 0.8) };
  }
  function seat() { // where the page has the clover's middle, free of the sway we add below
    let x = 0, y = 0;
    for (let el = box; el; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
    const unit = box.offsetWidth / 120;
    return { x: x + 60 * unit, y: y + 54 * unit, unit };
  }
  function fit() {
    wide = matchMedia('(min-width: 56rem)').matches;
    W = root.clientWidth;
    if (HOME) {
      H = Math.round(stage.getBoundingClientRect().bottom + scrollY);
      canvas.style.height = H + 'px';
      const { x, y, unit } = seat();
      slipX = slipY = 0;
      target = { unit, x, y, shift: 1 - (2 * (wide ? Math.max(0.64 * H, y + 56 * unit) : y + 68 * unit)) / H };
      homeX = x;
    } else {
      H = canvas.clientHeight || innerHeight;
      target = place(PAGE);
      homeX = place('home').x;
    }
    asp = W / H;
    const dpr = Math.min(devicePixelRatio || 1, HOME ? 2 : 1.5) * quality;
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    if (Math.abs(asp / sown - 1) > 0.12 || !sown) { sown = asp; plant(); }
    aim();
  }
  // the camera eases from where the last page left it to where this page wants it
  function aim() {
    const k = glide < 1 && from ? glide * glide * glide * (glide * (glide * 6 - 15) + 10) : 1, start = from || { x: 0, y: 0, shift: 0 };
    hero.unit = target.unit;
    hero.x = start.x * W + (target.x - start.x * W) * k;
    hero.y = start.y * H + (target.y - start.y * H) * k;
    shift = start.shift + (target.shift - start.shift) * k;
    pan = ((homeX - hero.x) * 2 * HERO) / (H * FOCAL);
    mapCells();
  }

  // For the length of a visit, one page tells the next where the wind and the camera were.
  const KEY = 'fl-field';
  function remember() {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), time, whirl, whirlV, air, breeze, x: hero.x / W, y: hero.y / H, shift }));
    } catch (e) { /* no storage: the next page starts fresh */ }
  }
  function recall() {
    try {
      const was = JSON.parse(sessionStorage.getItem(KEY)), gone = was ? (Date.now() - was.at) / 1000 : 1e9;
      if (!(gone < 600) || ![was.time, was.whirl, was.whirlV, was.air, was.breeze, was.x, was.y, was.shift].every(Number.isFinite)) return false;
      time = was.time + Math.min(gone, 2);
      ({ whirl, whirlV, air, breeze } = was);
      from = { x: was.x, y: was.y, shift: was.shift };
      glide = still.matches ? 1 : 0;
      return true;
    } catch (e) { return false; }
  }

  /* ---- the big clover follows the page's leaf picker --------------------------- */
  const inputs = HOME ? [...box.querySelectorAll('input')] : [];
  const lit = i => (HOME ? inputs[i].checked : i === 0);
  const sel = [0, 1, 2, 3].map(i => (lit(i) ? 1 : 0));
  const spun = () => (HOME ? ((parseFloat(box.style.getPropertyValue('--spin')) || 0) * Math.PI) / 180 : 0);
  // Which leaf is under a point, in canvas pixels, as drawn just now: the flower is cut in four from its live
  // middle, so the notches and the gaps between leaves count too. The page's click handler asks the same question,
  // so the leaf that lights up under the mouse is always the one a click picks.
  const crown = { x: 0, y: 0, turn: 0 };
  let hover = -1;
  const leafAt = (x, y) => {
    const a = x - crown.x, b = y - crown.y, far = Math.hypot(a, b) / hero.unit;
    return far > 54 || far < 2 ? -1 : (((Math.round((Math.atan2(a, -b) - crown.turn) / (Math.PI / 2)) % 4) + 4) % 4);
  };

  /* ---- draw ---------------------------------------------------------------------- */
  let time = 40 + Math.random() * 400, sway = 0, swayV = 0, tiltX = 0, tiltY = 0, whirl = 0, whirlV = 0.6, air = Math.random() * 50, breeze = 0;
  /* The clover's spin, in radians a second (clockwise is positive). It has weight: the cursor drags it round
     with a limited grip, so a quick change of direction has to stop it before it swings back. Let go and it
     coasts; then the wind, always from the left, turns it clockwise again. */
  let stirred = 0, stirring = 0, idle = 9, hand = 0; // hand: 1 while it answers to you, 0 to the wind
  /* Spinning it has to be meant, and nobody draws neat circles round the exact middle. So two things are added up:
     how far the pointer has gone round the middle, and how far its own path has curled (a circle anywhere on or
     near the clover). Most of a full circle of either takes hold. Going back unwinds it, a pause or a click
     forgets it, so hopping from leaf to leaf never gets there. */
  let round = 0, curl = 0, grip = 0, moving = false, mark = null;
  const HOLD = 3.9;
  const gather = (sum, by) => (sum * by < 0 ? sum * Math.exp(-3 * Math.abs(by)) : sum) + by;
  function letGo() { round = curl = grip = 0; mark = null; }
  function stir(x, y) {
    const at = (px, py) => [(((px + 1) / 2) * W - crown.x) / hero.unit, (((1 - py) / 2) * H - crown.y) / hero.unit];
    const [ax, ay] = at(pointer.x, pointer.y), [bx, by] = at(x, y), a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
    if (Math.max(a, b) > 115) { mark = null; return; }
    moving = true;
    const swept = Math.min(a, b) > 5 ? Math.atan2(ax * by - ay * bx, ax * bx + ay * by) : 0;
    let bent = 0;
    if (!mark) mark = { x: ax, y: ay, way: null };
    if (Math.hypot(bx - mark.x, by - mark.y) > 5) {
      const way = Math.atan2(by - mark.y, bx - mark.x);
      if (mark.way !== null) bent = Math.atan2(Math.sin(way - mark.way), Math.cos(way - mark.way));
      if (Math.abs(bent) > 2) bent = curl = 0; // straight back the way it came
      mark = { x: bx, y: by, way };
    }
    if (grip > HOLD) { round *= Math.exp(-Math.abs(swept) / 4); curl *= Math.exp(-Math.abs(bent) / 4); } // only the latest turn matters
    round = gather(round, swept);
    curl = gather(curl, bent);
    stirred += Math.abs(round) >= 0.6 * Math.abs(curl) || (HOME && box.classList.contains('spinning')) ? swept : bent;
  }
  function spinClover(held, blow, dt) {
    const grab = HOME && box.classList.contains('spinning'), before = whirlV;
    if (stirred || (moving && grip <= HOLD)) idle = 0;
    else idle += dt;
    moving = false;
    if (grab) grip = 7.2; // dragging it is as clear as it gets, and it coasts when let go
    else if (grip > HOLD) {
      grip = idle > 0.7 ? grip * Math.exp(-dt * 0.45) : Math.min(7.2, grip + Math.abs(stirred) * 0.5);
      if (grip <= HOLD) round = curl = 0;
    } else {
      grip *= Math.exp(-dt * 0.9);
      if (idle > 0.35) { round *= Math.exp(-dt * 4); curl *= Math.exp(-dt * 4); }
      const sum = Math.max(Math.abs(round), Math.abs(curl));
      if (sum > HOLD) grip = sum;
    }
    const meant = grip > HOLD ? grip : Math.max(grip, Math.abs(round), Math.abs(curl));
    if (meant > 1 && idle < 0.6) held = true; // no wind against a circle that has begun
    stirring += (clamp(stirred / dt, -30, 30) - stirring) * (1 - Math.exp(-dt * 20));
    stirred = 0;
    hand = grab ? 1 : smooth(3.3, 5.2, meant);
    const hint = clamp(stirring * 0.08, -0.9, 0.9); // until then it only gives a little, to show that it turns
    let push = 0;
    if (idle < 0.09 || grab) push = clamp((stirring - whirlV) * (grab ? 13 : 8), -120, 120) * hand;
    else push = -0.45 * whirlV * hand; // coasting
    whirlV = clamp(whirlV + push * dt, -28, 28);
    const rate = (held ? 7 : blow > whirlV ? 2.6 : 0.9) * (1 - hand) ** 2;
    whirlV += ((held ? hint : blow) - whirlV) * (1 - Math.exp(-dt * rate));
    if (hand > 0.01) swayV += (whirlV - before) * 0.12; // the stem feels it
  }
  function setUp(p) {
    gl.useProgram(p.p);
    gl.uniform1f(p.u('uAsp'), asp);
    gl.uniform1f(p.u('uShift'), shift);
    gl.uniform1f(p.u('uT'), time);
    gl.uniform1f(p.u('uPan'), pan);
    gl.uniform1i(p.u('uNoise'), 0);
    gl.uniform1i(p.u('uPush'), 1);
    gl.uniform2f(p.u('uRes'), canvas.width, canvas.height);
    for (const k in COLOURS) if (p.u(k)) gl.uniform3f(p.u(k), ...COLOURS[k]);
  }
  function draw(dt) {
    if (glide < 1) { glide = Math.min(1, glide + dt / 1.7); aim(); }
    const calm = still.matches, ease = (a, b, r) => (calm ? b : a + (b - a) * (1 - Math.exp(-dt * r)));
    // the picked leaf lights up; none of them changes size
    const under = HOME && pointer.on && pointer.mouse && hand < 0.3 ? leafAt(((pointer.x + 1) / 2) * W, ((1 - pointer.y) / 2) * H) : -1;
    if (under !== hover) { hover = under; box.style.cursor = hover < 0 ? '' : 'pointer'; }
    for (let i = 0; i < 4; i++) sel[i] = ease(sel[i], lit(i) ? 1 : hover === i ? 0.45 : i === 0 ? 0.2 : 0, 9);

    // the stem springs in the same wind as the field
    const u = (hero.x / W) * 2 - 1;
    const gust = 0.5 + 0.35 * Math.sin(time * 0.7) + 0.25 * Math.sin(time * 1.63 + 1) + 0.12 * Math.sin(time * 3.1);
    const ci = clamp(Math.round(((u / SPREAD) * 0.5 + 0.5) * GW), 0, GW - 1);
    const cj = Math.floor(((1 / HERO - 1 / FAR) / (1 / NEAR - 1 / FAR)) * GH);
    const shove = pos[(cj * GW + ci) * 2];
    swayV += ((gust * 0.7 + shove * 1.6 - sway) * 22 - swayV * 5) * dt;
    sway = calm ? 0.4 : sway + swayV * dt;
    // and the head turns like a pinwheel: a gust whips it up quickly, then it winds down slowly.
    // It nearly stops under a moving mouse or a keyboard focus ring, so a leaf is easy to pick.
    const landing = flight && !flight.off && flight.t > 0.5; // the wind drops as the ladybug comes in to land
    const held = landing || (HOME && (box.classList.contains('spinning') || box.querySelector(':focus-visible'))) || (pointer.mouse && pointer.on && performance.now() - pointer.t < 2500
      && Math.hypot((pointer.x - u) * W, (pointer.y - 1 + (2 * hero.y) / H) * H) / 2 < 62 * hero.unit);
    const blow = 0.3 + 6.5 * gustAt((u * HERO * asp) / FOCAL + pan, HERO) + Math.min(Math.abs(shove) * 5, 7);
    spinClover(held, blow, dt);
    const strong = flight && !flight.off && flight.t < 0.5 ? 1 : smooth(1.4, 4.6, blow); // it rides in on a gust
    breeze = calm ? 0 : ease(breeze, strong, strong > breeze ? 2.4 : 0.8);
    air += dt * (0.25 + 1.1 * breeze);
    whirl = calm ? 0 : (whirl + whirlV * dt) % TAU;
    const px = pointer.on ? (pointer.x - u) * 0.5 : 0, py = pointer.on ? pointer.y * 0.25 : 0;
    tiltX = ease(tiltX, clamp(px, -0.4, 0.4) + sway * 0.12, 4);
    tiltY = ease(tiltY, clamp(py, -0.25, 0.25), 4);
    const dx = clamp(sway, -4, 4) * 7 * hero.unit * 0.5, turn = clamp(sway, -4, 4) * 2.4;
    Object.assign(crown, { x: hero.x + dx, y: hero.y + Math.abs(dx) * 0.12, turn: (turn * Math.PI) / 180 + whirl + spun() });
    if (HOME) { // the real buttons ride along
      if (nudged) { const at = seat(); slipX = at.x - target.x; slipY = at.y - target.y; nudged = false; }
      box.style.translate = `${(hero.x - target.x - slipX + dx).toFixed(2)}px ${(hero.y - target.y - slipY + Math.abs(dx) * 0.12).toFixed(2)}px`;
      box.style.rotate = (turn + (whirl * 180) / Math.PI).toFixed(2) + 'deg';
    }

    const world = (2 * HERO) / (H * FOCAL); // world units per page pixel at the big clover's depth
    const toWorld = (x, y) => [(x - W / 2) * world, CAM + ((1 - (2 * y) / H - shift) * HERO) / FOCAL, HERO];
    const head = toWorld(hero.x + dx, hero.y + Math.abs(dx) * 0.12);
    const footX = hero.x - 26 * hero.unit, fu = (footX / W) * 2 - 1;
    const foot = [(footX - W / 2) * world, 0, HERO];
    foot[1] = terrain(fu, foot[0] + pan, HERO);
    const rad = (turn * Math.PI) / 180, len = (head[1] - foot[1]) * 0.55;
    const bend = [head[0] - Math.sin(rad + 0.16) * len, head[1] - Math.cos(rad + 0.16) * len, HERO];

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, pushTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, GW, GH, gl.RG, gl.FLOAT, pos);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);

    setUp(P.hero);
    gl.uniform3f(P.hero.u('uHead'), ...head);
    gl.uniform3f(P.hero.u('uBase'), ...foot);
    gl.uniform3f(P.hero.u('uBend'), ...bend);
    gl.uniform2f(P.hero.u('uTilt'), tiltX, tiltY);
    gl.uniform1f(P.hero.u('uR'), 49.5 * hero.unit * world);
    gl.uniform1f(P.hero.u('uSpin'), rad + whirl + spun());
    gl.uniform4f(P.hero.u('uSel'), ...sel);
    gl.bindVertexArray(vao.hero);
    gl.drawElements(gl.TRIANGLES, M.hero.n, gl.UNSIGNED_SHORT, 0);

    setUp(P.field);
    gl.bindVertexArray(vao.near);
    gl.drawElementsInstanced(gl.TRIANGLES, M.near.n, gl.UNSIGNED_SHORT, 0, nearN);
    gl.bindVertexArray(vao.far);
    gl.drawElementsInstanced(gl.TRIANGLES, M.far.n, gl.UNSIGNED_SHORT, 0, farN);

    setUp(P.ground);
    gl.bindVertexArray(vao.ground);
    gl.drawArrays(gl.TRIANGLES, 0, M.ground.n);

    setUp(P.sky);
    gl.uniform3f(P.sky.u('uGlow'), u, 1 - (2 * hero.y) / H, (150 * hero.unit) / H);
    gl.uniform1f(P.sky.u('uWide'), wide && HOME ? 1 : 0);
    gl.bindVertexArray(vao.dots);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    setUp(P.fly);
    gl.uniform1f(P.fly.u('uPx'), canvas.height * 0.045);
    gl.uniform1f(P.fly.u('uPoint'), 1);
    gl.drawArrays(gl.POINTS, 0, wide ? 170 : 80);
    gl.uniform1f(P.fly.u('uPoint'), 0);
    gl.bindVertexArray(vao.fly);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, M.fly.n, wide ? 34 : 14);
    if (breeze > 0.01) {
      setUp(P.air);
      gl.uniform1f(P.air.u('uAir'), air);
      gl.uniform1f(P.air.u('uBlow'), breeze);
      gl.uniform1f(P.air.u('uPx'), canvas.width / W);
      gl.bindVertexArray(vao.air);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, M.air.n, wide ? 18 : 9);
    }
    if (HOME) ladybug(dx, turn, dt);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  // site.js walks a small element over the clover; this draws a ladybug wherever it is
  let bug = null, bugStyle = null, flight = null, wings = 0;
  // In from the left edge on the wind, low over the field and under the text, then up to its leaf.
  function flyIn(tx, ty, facing, dt) {
    if (!flight) {
      const card = stage.querySelector('.card'), low = card ? card.getBoundingClientRect().bottom + scrollY + 34 : 0;
      flight = { t: 0, x: -50, y: wide ? clamp(low, hero.y, H - 50) : hero.y + 20 * hero.unit, turn: Math.PI / 2, px: -50, py: 0 };
      flight.py = flight.y;
    }
    const f = flight;
    f.t = still.matches ? 1 : Math.min(1, f.t + dt / 4.4);
    const t = f.t, along = 1 - (1 - t) ** 1.8, up = smooth(0.35, 1, t), loose = 1 - smooth(0.6, 1, t);
    const x = f.x + (tx - f.x) * along;
    const y = f.y + (ty - f.y) * up + loose * hero.unit * (4 * Math.sin(t * 15) + 1.2 * Math.sin(t * 41));
    const aim = Math.atan2(x - f.px, f.py - y), near = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
    // level flight with a slight climb of the nose; it only turns to match the leaf once its feet are down
    const level = Math.PI / 2 + clamp((aim - Math.PI / 2) * 0.4, -0.35, 0.35) - 0.12;
    if (t < 0.93) f.turn += (near(f.turn, level) - f.turn) * (1 - Math.exp(-dt * 6));
    else f.turn += (near(f.turn, facing) - f.turn) * smooth(0.93, 1, t);
    f.px = x;
    f.py = y;
    const at = { x, y, turn: f.turn, size: 0.62 + 0.38 * smooth(0.5, 1, t), side: 1 - smooth(0.87, 0.97, t), far: 0.22 * (1 - smooth(0.4, 0.9, t)) };
    wings = at.side; // folding as it rolls upright onto the leaf
    if (t === 1) { flight = null; bug.dispatchEvent(new Event('landed')); }
    return at;
  }
  // Poked: it rolls back onto its side and leaves with the wind, up and away to the right.
  function flyOff(x, y, facing, dt) {
    if (!flight) flight = { t: 0, x, y, turn: facing, off: true };
    const f = flight, near = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
    f.t = Math.min(1, f.t + dt / 1.2);
    f.turn += (near(f.turn, Math.PI / 2 - 0.4) - f.turn) * (1 - Math.exp(-dt * 14));
    return {
      x: f.x + 300 * f.t ** 1.7, y: f.y - 190 * f.t ** 1.3 + 5 * Math.sin(f.t * 16), turn: f.turn,
      size: 1 - 0.4 * f.t, side: smooth(0, 0.22, f.t), far: 0.25 * f.t,
    };
  }
  function ladybug(dx, turn, dt) {
    if (bug && !bug.isConnected) flight = null;
    if (!bug || !bug.isConnected) { bug = box.querySelector('.bug'); bugStyle = bug && getComputedStyle(bug); }
    const alpha = bug ? +bugStyle.opacity : 0;
    if (alpha < 0.01) return;
    const [x, y = 0] = bugStyle.translate.split(' ').map(parseFloat);
    const spin = (turn * Math.PI) / 180 + whirl + spun();
    const bx = x - 60 * hero.unit, by = y - 54 * hero.unit, c = Math.cos(spin), s = Math.sin(spin);
    const flying = bug.classList.contains('fly');
    let px = hero.x + dx + bx * c - by * s, py = hero.y + Math.abs(dx) * 0.12 + bx * s + by * c;
    let facing = spin + ((parseFloat(bugStyle.rotate) || 0) * Math.PI) / 180, grow = 1, side = 0, far = 0;
    if (bug.classList.contains('in')) ({ x: px, y: py, turn: facing, size: grow, side, far } = flyIn(px, py, facing, dt));
    else if (flying) ({ x: px, y: py, turn: facing, size: grow, side, far } = flyOff(px, py, facing, dt));
    else wings = Math.max(0, wings - dt / 0.35); // folded away once it's down
    const p = P.bug;
    setUp(p);
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(p.u('uAt'), (px / W) * 2 - 1, 1 - (2 * py) / H);
    gl.uniform1f(p.u('uSize'), (2 * 4.4 * hero.unit * grow) / H);
    gl.uniform1f(p.u('uTurn'), facing);
    gl.uniform1f(p.u('uSide'), side);
    gl.uniform1f(p.u('uFar'), far);
    gl.uniform1f(p.u('uWalk'), bug.classList.contains('walking') ? 1 : 0);
    gl.uniform1f(p.u('uOpen'), flying ? 1 : Math.max(wings, smooth(1, 0.6, alpha)));
    gl.uniform1f(p.u('uAlpha'), alpha);
    gl.bindVertexArray(vao.dots);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST);
  }

  /* ---- run only while it can be seen ----------------------------------------------- */
  let raf = 0, last = 0, seen = true, dead = false, slow = 0, frames = 0;
  function tick(now) {
    raf = 0;
    if (dead) return;
    const gap = last ? now - last : 16, dt = clamp(gap / 1000, 0.001, 1 / 30);
    last = now;
    if (!still.matches) { time += dt; springs(dt); }
    // A device that can't keep up gets fewer pixels. This comes before drawing: resizing empties the
    // canvas, and an empty canvas on screen is a dark blink.
    if (gap < 250 && ++frames > 30) {
      slow += gap;
      if (frames === 90) {
        if (slow / 60 > 23 && quality > 0.6) { quality *= 0.8; fit(); }
        slow = 0;
        frames = 0;
      }
    }
    draw(dt);
    if (!still.matches) wake();
  }
  function wake() {
    if (!raf && !dead && seen && !document.hidden) raf = requestAnimationFrame(tick);
  }
  function rest() { cancelAnimationFrame(raf); raf = 0; last = 0; frames = 0; slow = 0; }

  function track(e) {
    const y = 1 - (2 * (e.clientY + (HOME ? scrollY : 0))) / H, x = (2 * e.clientX) / W - 1, now = e.timeStamp;
    if (pointer.on) {
      stir(x, y);
      const dt = Math.max((now - pointer.t) / 1000, 0.004);
      pointer.vx = clamp(pointer.vx * 0.5 + (((x - pointer.x) * asp) / dt) * 0.5, -9, 9);
      pointer.vy = clamp(pointer.vy * 0.5 + ((y - pointer.y) / dt) * 0.5, -9, 9);
    }
    Object.assign(pointer, { x, y, t: now, on: true, mouse: e.pointerType === 'mouse' });
  }
  const leave = () => { pointer.on = false; mark = null; pointer.vx = pointer.vy = 0; };

  function start() {
    const going = recall();
    try { build(); fit(); for (const k in P) P[k].check(); draw(0.016); } catch (err) { console.warn('Clover field off:', err.message); root.classList.add('scene-off'); return; }
    document.body.prepend(canvas);
    root.classList.add('scene-on');
    if (going) root.classList.add('scene-same'); // already in the field: no fade-in
    fit();
    draw(0.001);
    addEventListener('pointermove', track, { passive: true });
    addEventListener('pointerdown', e => {
      track(e);
      letGo(); // a press picks a leaf, so it settles
      if (still.matches || pointer.y < -1 || e.target.closest('a, button, input, label, summary, .card, .panel')) return;
      rings.push({ x: pointer.x, y: pointer.y, age: 0 });
      if (rings.length > 4) rings.shift();
    }, { passive: true });
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
    addEventListener('pointercancel', leave);
    root.addEventListener('mouseleave', leave);
    document.addEventListener('visibilitychange', () => { rest(); wake(); });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) rest(); wake(); }).observe(canvas);
    new ResizeObserver(() => { fit(); draw(0.001); wake(); }).observe(HOME ? stage : canvas);
    reduce.addEventListener('change', wake);
    addEventListener('fl-motion', wake); // site.js's pause button
    addEventListener('pagehide', remember);
    addEventListener('pageshow', e => { if (e.persisted && recall()) { rest(); aim(); wake(); } }); // back button
    if (HOME) {
      box.addEventListener('change', () => { nudged = true; wake(); });
      box.leafAt = (x, y) => (dead ? undefined : leafAt(x, y + scrollY)); // for the click handler in site.js
    }
    canvas.addEventListener('webglcontextlost', () => { // back to the flat clover
      dead = true;
      rest();
      root.classList.replace('scene-on', 'scene-off');
      if (HOME) box.style.translate = box.style.rotate = '';
      if (bug && bug.classList.contains('in')) bug.dispatchEvent(new Event('landed'));
      canvas.remove();
    });
    wake();
  }
  start();
})();
