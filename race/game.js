{
'use strict';
const T3 = THREE, $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tg = window.Telegram?.WebApp?.initData ? window.Telegram.WebApp : null; // відкрито з бота
const touch = matchMedia('(pointer: coarse)').matches || ['ios', 'android'].includes(tg?.platform);
const buzz = k => { try { tg?.HapticFeedback.impactOccurred(k); } catch {} };

/* ---------- Налаштування гри ---------- */
const LAPS = 3, HALF = 10;               // кола; половина ширини траси
const VMAX = 40, VBOOST = 56;            // м/с
const LEVELS = [.82, .93, .985];         // швидкість суперників відносно VMAX

/* ---------- Сцена ---------- */
const renderer = new T3.WebGLRenderer({ canvas: $('view'), antialias: true });
let ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75);
renderer.setPixelRatio(ratio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T3.PCFShadowMap;
renderer.toneMapping = T3.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new T3.Scene();
scene.fog = new T3.Fog(0xf3c3a0, 90, 430);
const camera = new T3.PerspectiveCamera(62, 1, .3, 1500);
scene.add(new T3.HemisphereLight(0xcfe3ff, 0xd9a98c, 1.55));
const sun = new T3.DirectionalLight(0xffd2a0, 3.1), SUN = new T3.Vector3(-60, 52, 45);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(touch ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 200 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);

const sky = new T3.Mesh(new T3.SphereGeometry(1200, 32, 16), new T3.ShaderMaterial({
  side: T3.BackSide, depthWrite: false, fog: false, uniforms: { s: { value: SUN.clone().normalize() } },
  vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform vec3 s;void main(){vec3 n=normalize(d);float h=max(n.y,0.);
    vec3 c=mix(vec3(.96,.70,.53),vec3(.93,.60,.55),smoothstep(0.,.16,h));c=mix(c,vec3(.40,.50,.66),smoothstep(.10,.42,h));c=mix(c,vec3(.13,.27,.45),smoothstep(.4,1.,h));
    float g=max(dot(n,normalize(vec3(s.x,.22*length(s.xz),s.z))),0.);c+=vec3(1.,.62,.30)*(pow(g,18.)*.35+pow(g,900.)*2.);gl_FragColor=vec4(c,1.);}`
}));
scene.add(sky);

/* ---------- Допоміжне: склеїти прості фігури з кольором ---------- */
const M = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new T3.Matrix4().compose(new T3.Vector3(x, y, z), new T3.Quaternion().setFromEuler(new T3.Euler(rx, ry, rz)), new T3.Vector3(sx, sy, sz));
function merge(parts) {
  const pos = [], nor = [], col = [], c = new T3.Color();
  for (const [geo, color, mat] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat) g.applyMatrix4(mat);
    c.set(color);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) col.push(c.r, c.g, c.b);
  }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new T3.Float32BufferAttribute(col, 3));
  return g;
}
const paint = new T3.MeshStandardMaterial({ vertexColors: true, roughness: .8 });
const shiny = new T3.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .15 });
const BOX = new T3.BoxGeometry(1, 1, 1), BALL = new T3.SphereGeometry(1, 20, 14), CYL = new T3.CylinderGeometry(1, 1, 1, 18), CONE = new T3.ConeGeometry(1, 1, 18);
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8; return t;
}
function place(geo, mat, list, shadow = true) {
  const m = new T3.InstancedMesh(geo, mat, list.length);
  list.forEach((x, i) => m.setMatrixAt(i, x));
  m.castShadow = shadow; m.receiveShadow = shadow; m.frustumCulled = false; scene.add(m); return m;
}

/* ---------- Траса ---------- */
const CTRL = [[0, 6, -40], [0, 6, 50], [22, 8, 135], [90, 13, 185], [172, 17, 160], [200, 14, 82], [168, 9, 10], [186, 6, -62], [262, 9, -100], [312, 15, -172], [276, 20, -252], [190, 18, -268], [122, 12, -212], [52, 8, -232], [6, 6, -168]];
const curve = new T3.CatmullRomCurve3(CTRL.map(p => new T3.Vector3(...p)), true, 'centripetal');
curve.arcLengthDivisions = 2000;
const LEN = curve.getLength(), N = Math.round(LEN / 1.5), DS = LEN / N;
const P = [], TX = [], TZ = [], K = [];
for (let i = 0; i < N; i++) P.push(curve.getPointAt(i / N));
const wrap = i => ((i % N) + N) % N;
for (let i = 0; i < N; i++) {
  const a = P[wrap(i - 1)], b = P[wrap(i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z);
  TX.push((b.x - a.x) / l); TZ.push((b.z - a.z) / l);
}
for (let i = 0; i < N; i++) { const j = wrap(i + 5), k = wrap(i - 5); K.push((TX[k] * TZ[j] - TZ[k] * TX[j]) / (10 * DS)); } // >0: поворот праворуч
// Точка траси за відстанню s і зсувом праворуч lat
function at(s, lat, out = {}) {
  const f = ((s / DS) % N + N) % N, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
  const tx = lerp(TX[i], TX[j], t), tz = lerp(TZ[i], TZ[j], t);
  out.x = lerp(P[i].x, P[j].x, t) - tz * lat; out.y = lerp(P[i].y, P[j].y, t); out.z = lerp(P[i].z, P[j].z, t) + tx * lat;
  out.h = Math.atan2(tx, tz); out.i = i; return out;
}
const slopeAt = i => (P[wrap(i + 2)].y - P[wrap(i - 2)].y) / (4 * DS);

{ // полотно зі сніговими валами
  const prof = [[-HALF - 8, -3, .5], [-HALF - 3.4, 1.5, 1], [-HALF - .8, 1, 1], [-HALF, .05, .9], [-HALF / 2, 0, 0], [0, 0, 0], [HALF / 2, 0, 0], [HALF, .05, .9], [HALF + .8, 1, 1], [HALF + 3.4, 1.5, 1], [HALF + 8, -3, .5]];
  const pos = [], uv = [], idx = [], W = prof.length;
  for (let i = 0; i <= N; i++) for (const [l, y] of prof) {
    const k = i % N, bump = Math.abs(l) > HALF + 1 ? Math.sin(i * .9 + l) * .22 : 0;
    pos.push(P[k].x - TZ[k] * l, P[k].y + y + bump, P[k].z + TX[k] * l); uv.push((l + HALF + 8) / (2 * HALF + 16), i * DS / 24);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(5) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  const tex = canvasTex(512, 512, (c, w, h) => {
    const u = l => (l + HALF + 8) / (2 * HALF + 16) * w;
    c.fillStyle = '#fbf6f2'; c.fillRect(0, 0, w, h);
    const gr = c.createLinearGradient(u(-HALF), 0, u(HALF), 0);
    gr.addColorStop(0, '#f3ece8'); gr.addColorStop(.12, '#a9c3d6'); gr.addColorStop(.5, '#bdd2e0'); gr.addColorStop(.88, '#a9c3d6'); gr.addColorStop(1, '#f3ece8');
    c.fillStyle = gr; c.fillRect(u(-HALF), 0, u(HALF) - u(-HALF), h);
    for (let i = 0; i < 240; i++) { c.strokeStyle = rnd() < .5 ? 'rgba(255,255,255,.35)' : 'rgba(88,124,152,.20)'; c.lineWidth = 1 + rnd() * 2.5; const x = u((rnd() * 2 - 1) * HALF * .92), y = rnd() * h, l = 40 + rnd() * 190; for (const o of [0, -h]) { c.beginPath(); c.moveTo(x, y + o); c.lineTo(x + rnd() * 6 - 3, y + l + o); c.stroke(); } }
  });
  tex.wrapT = T3.RepeatWrapping;
  const m = new T3.Mesh(g, new T3.MeshStandardMaterial({ map: tex, roughness: .62 })); m.receiveShadow = true; scene.add(m);
}

/* ---------- Рельєф ---------- */
const CX = 155, CZ = -40;
function nearest(x, z, step = 3) { let b = 1e9, bi = 0; for (let i = 0; i < N; i += step) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < b) { b = d; bi = i; } } return [Math.sqrt(b), bi]; }
const hills = (x, z) => 13 + 9 * Math.sin(x * .017 + 1) * Math.cos(z * .021) + 5 * Math.sin(x * .043 + z * .031) + 1.2 * Math.sin(x * .13) * Math.sin(z * .11);
function ground(x, z) { const [d, i] = nearest(x, z), far = Math.hypot(x - CX, z - CZ); return lerp(P[i].y - 1.4, hills(x, z) + smooth(260, 440, far) * 26, smooth(HALF + 9, HALF + 62, d)); }
{
  const g = new T3.PlaneGeometry(1000, 1000, 165, 165); g.rotateX(-Math.PI / 2); g.translate(CX, 0, CZ);
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const m = new T3.Mesh(g, new T3.MeshStandardMaterial({ color: 0xfaf3ef, roughness: .95 })); m.receiveShadow = true; scene.add(m);
  const peaks = [];
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + rnd() * .15, r = 560 + rnd() * 120, h = 90 + rnd() * 130; peaks.push(M(CX + Math.cos(a) * r, h / 2 - 12, CZ + Math.sin(a) * r, 90 + rnd() * 70, h, 90 + rnd() * 70, 0, rnd() * 6)); }
  const pm = new T3.InstancedMesh(new T3.ConeGeometry(1, 1, 7, 1), new T3.MeshStandardMaterial({ color: 0xb9a9b8, flatShading: true, fog: false, emissive: 0xc98f7c, emissiveIntensity: .35 }), peaks.length);
  peaks.forEach((x, i) => pm.setMatrixAt(i, x)); pm.frustumCulled = false; scene.add(pm);
}

/* ---------- Ліс і прикраси ---------- */
{
  const fir = merge([[CYL, '#5b4637', M(0, .9, 0, .32, 1.8, .32)],
    ...[[2.6, 2.5, 3.2], [4.4, 2, 2.8], [6, 1.45, 2.5], [7.3, .85, 1.9]].flatMap(([y, r, h]) => [[CONE, '#24563f', M(0, y, 0, r, h, r)], [CONE, '#f7f3f0', M(0, y + h * .2, 0, r * .68, h * .66, r * .68)]])]);
  const stump = merge([[new T3.CylinderGeometry(.8, 1.15, 1.6, 11), '#6a5546', M(0, .7, 0)], [BALL, '#fff', M(0, 1.5, 0, .9, .35, .9)], [CYL, '#6a5546', M(.9, 1.1, 0, .22, 1.2, .22, 0, 0, -.8)]]);
  const trees = [], stumps = [];
  for (let n = 0; n < 9000 && trees.length < (touch ? 520 : 900); n++) {
    const x = CX + (rnd() - .5) * 640, z = CZ + (rnd() - .5) * 760, [d] = nearest(x, z, 4);
    if (d < HALF + 9 || (d > 70 && rnd() < .72)) continue;
    const s = .8 + rnd() * .95; (rnd() < .07 && d < 40 ? stumps : trees).push(M(x, ground(x, z) - .3, z, s, s * (.9 + rnd() * .35), s, 0, rnd() * 6));
  }
  place(fir, paint, trees); place(stump, paint, stumps);

  const cane = [], lamps = [], q = {};
  for (let i = 0; i < N; i += 7) for (const sd of [-1, 1]) { at(i * DS, sd * (HALF + .7), q); cane.push(M(q.x, q.y + .9, q.z)); }
  place(merge([0, 1, 2, 3, 4].map(k => [CYL, k % 2 ? '#fff' : '#c8202f', M(0, .3 * k, 0, .13, .3, .13)])), paint, cane);
  for (let i = 0; i < N; i += 28) { const sd = (i / 28) % 2 ? 1 : -1; at(i * DS, sd * (HALF + 3), q); lamps.push(M(q.x, q.y + 1.2, q.z, 1, 1, 1, 0, q.h + (sd > 0 ? 0 : Math.PI))); }
  place(merge([[CYL, '#43352c', M(0, 2.4, 0, .13, 5, .13)], [BOX, '#43352c', M(.8, 4.8, 0, 1.8, .14, .14)], [CONE, '#1f5a41', M(1.5, 4.55, 0, .55, .4, .55)]]), paint, lamps);
  place(new T3.SphereGeometry(.38, 12, 10).translate(1.5, 4.1, 0), new T3.MeshBasicMaterial({ color: 0xffdf9a }), lamps, false);

  // стрілки на крутих поворотах
  const arrows = [[], []];
  for (let i = 0; i < N; i += 9) if (Math.abs(K[i]) > .013) { const right = K[i] > 0; at(i * DS, (right ? -1 : 1) * (HALF + 3), q); arrows[+right].push(M(q.x, q.y + 2.6, q.z, 1, 1, 1, 0, q.h + Math.PI)); }
  arrows.forEach((l, right) => { if (l.length) place(new T3.PlaneGeometry(3.4, 1.9), new T3.MeshStandardMaterial({ side: T3.DoubleSide, map: canvasTex(256, 144, (c, w, h) => { c.fillStyle = '#c8202f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#fff'; c.lineWidth = 24; c.lineJoin = 'miter'; for (const x of [70, 150]) { c.beginPath(); const a = right ? x : w - x, b = right ? x + 48 : w - x - 48; c.moveTo(a, 24); c.lineTo(b, h / 2); c.lineTo(a, h - 24); c.stroke(); } }) }), l); });

  // стартова арка
  at(0, 0, q); const gate = new T3.Group(); gate.position.set(q.x, q.y, q.z); gate.rotation.y = q.h;
  const gm = new T3.Mesh(merge([[CYL, '#6a5546', M(-HALF - 1.6, 4.5, 0, .8, 10, .8)], [CYL, '#6a5546', M(HALF + 1.6, 4.5, 0, .8, 10, .8)], [CYL, '#6a5546', M(0, 9.6, 0, .55, 26, .55, 0, 0, Math.PI / 2)], ...Array.from({ length: 13 }, (_, i) => [BALL, '#fff', M(-12 + i * 2, 10.2, 0, 1.25, .45, .75)])]), paint); gm.castShadow = true;
  const banner = canvasTex(1024, 160, (c, w, h) => { c.fillStyle = '#1f5a41'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '900 104px Rubik, "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('СТАРТ · ФІНІШ', w / 2, h / 2 + 6); });
  for (const r of [0, Math.PI]) { const b = new T3.Mesh(new T3.PlaneGeometry(17, 2.65), new T3.MeshStandardMaterial({ map: banner })); b.position.set(0, 7.6, r ? -.02 : .02); b.rotation.y = r; gate.add(b); }
  const line = new T3.Mesh(new T3.PlaneGeometry(HALF * 2, 2.4).rotateX(-Math.PI / 2), new T3.MeshStandardMaterial({ map: canvasTex(320, 40, c => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? '#2b211c' : '#fff'; c.fillRect(x * 20, y * 20, 20, 20); } }), polygonOffset: true, polygonOffsetFactor: -4 })); line.position.y = .06; line.receiveShadow = true;
  gate.add(gm, line); scene.add(gate);
}

/* ---------- Предмети на трасі ---------- */
const frac = f => f * LEN;
const acorns = [], pads = [], ramps = [], mounds = [];
for (const [f, l, n] of [[.05, -4, 5], [.11, 4, 5], [.17, 0, 4], [.235, 5, 5], [.31, -5, 5], [.38, 3, 4], [.45, -4, 5], [.53, 5, 5], [.60, -5, 4], [.67, 2, 5], [.74, -4, 5], [.82, 4, 5], [.89, -2, 5], [.955, 4, 4]])
  for (let i = 0; i < n; i++) acorns.push({ s: frac(f) + i * 4.5, lat: l, off: 0, ...at(frac(f) + i * 4.5, l) });
for (const [f, l] of [[.085, 3], [.285, 4], [.50, -4], [.79, 0], [.925, -5]]) pads.push({ s: frac(f), lat: l, ...at(frac(f), l) });
for (const [f, l] of [[.41, 0], [.70, 0]]) ramps.push({ s: frac(f), lat: l, ...at(frac(f), l) });
for (const [f, l] of [[.14, -5], [.20, 6], [.26, -3], [.345, 5], [.475, 4], [.57, -1], [.64, 6], [.765, 5], [.86, -6], [.905, 5]]) mounds.push({ s: frac(f), lat: l, ...at(frac(f), l) });
const pitchAt = q => -Math.atan(slopeAt(q.i));
const lay = (q, y = 0) => new T3.Matrix4().compose(new T3.Vector3(q.x, q.y + y, q.z), new T3.Quaternion().setFromEuler(new T3.Euler(pitchAt(q), q.h, 0, 'YXZ')), new T3.Vector3(1, 1, 1));
const acornMesh = place(merge([[BALL, '#f0a21c', M(0, 0, 0, .52, .68, .52)], [BALL, '#7a4a22', M(0, .42, 0, .6, .36, .6)], [CYL, '#7a4a22', M(0, .85, 0, .08, .35, .08)]]), new T3.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .35, emissive: 0x7a3a00, emissiveIntensity: .5 }), acorns.map(q => M(q.x, q.y + 1.2, q.z)));
acornMesh.receiveShadow = false;
const padTex = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#1f5a41'; c.fillRect(0, 0, w, h); c.strokeStyle = '#ffe9a8'; c.lineWidth = 26; for (const y of [70, 150, 230]) { c.beginPath(); c.moveTo(34, y + 20); c.lineTo(w / 2, y - 45); c.lineTo(w - 34, y + 20); c.stroke(); } });
const padGeo = new T3.PlaneGeometry(6, 7).rotateX(-Math.PI / 2).rotateY(Math.PI);
place(padGeo, new T3.MeshStandardMaterial({ map: padTex, emissiveMap: padTex, emissive: 0xffffff, emissiveIntensity: .55, polygonOffset: true, polygonOffsetFactor: -4 }), pads.map(q => lay(q, .09)), false);
{ // трамплін: клин
  const s = new T3.Shape(); s.moveTo(-3.5, 0); s.lineTo(3.5, 0); s.lineTo(3.5, 1.7); s.closePath();
  const g = new T3.ExtrudeGeometry(s, { depth: 12, bevelEnabled: false }); g.translate(0, 0, -6); g.rotateY(-Math.PI / 2);
  place(merge([[g, '#c8202f'], ...[-4, 0, 4].map(x => [BOX, '#fff', M(x, .92, 0, 1.1, .08, 7.2, -Math.atan(1.7 / 7), 0, 0)])]), paint, ramps.map(q => lay(q)));
}
place(merge([[BALL, '#ffffff', M(0, 0, 0, 1.9, 1.25, 1.9)], [BALL, '#ffffff', M(1.2, -.1, .5, 1.2, .8, 1.2)], [CYL, '#5b4637', M(-.4, 1.2, 0, .07, 1.2, .07, .3, 0, .5)]]), paint, mounds.map(q => M(q.x, q.y, q.z, 1, 1, 1, 0, rnd() * 6)));

/* ---------- Гонщики ---------- */
function sled(color) {
  const parts = [];
  for (const x of [-1, 1]) {
    const c = new T3.CatmullRomCurve3([[x, .12, -2], [x, .1, 1.3], [x, .35, 2.1], [x, 1.05, 2.35], [x, 1.2, 1.95]].map(p => new T3.Vector3(...p)));
    parts.push([new T3.TubeGeometry(c, 22, .1, 8), '#3b2c24']);
    for (const z of [-1.3, 0, 1.2]) parts.push([CYL, '#3b2c24', M(x, .4, z, .07, .6, .07)]);
  }
  for (const x of [-.95, -.48, 0, .48, .95]) parts.push([BOX, color, M(x, .76, -.1, .42, .13, 3.7)]);
  parts.push([BOX, color, M(0, .8, 1.95, 2.3, .16, .2)]);
  const m = new T3.Mesh(merge(parts), shiny); m.castShadow = true; return m;
}
function heroMesh() {
  const H = window.HERO, raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.BufferAttribute(new Float32Array(raw(H.pos)), 3));
  g.setAttribute('normal', new T3.BufferAttribute(new Float32Array(raw(H.nor)), 3));
  g.setAttribute('uv', new T3.BufferAttribute(new Float32Array(raw(H.uv)), 2));
  g.setIndex(new T3.BufferAttribute(new Uint16Array(raw(H.idx)), 1));
  const load = (src, srgb) => { const t = new T3.Texture(), im = new Image(); im.onload = () => { t.needsUpdate = true; heroLoaded(); }; im.src = src; t.image = im; if (srgb) t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8; return t; };
  const m = new T3.Mesh(g, new T3.MeshStandardMaterial({ map: load(H.map, true), normalMap: load(H.normalMap), roughness: .75, color: 0xffffff }));
  m.scale.setScalar(19); m.position.y = .72; m.castShadow = true; m.receiveShadow = true; return m;
}
const face = (y, z, s = 1) => [[BALL, '#2b211c', M(-.24 * s, y, z, .08 * s)], [BALL, '#2b211c', M(.24 * s, y, z, .08 * s)]];
const RIVALS = [
  ['Сніговик', '#2f6db0', () => [[BALL, '#fff', M(0, 1.7, 0, 1.05)], [BALL, '#fff', M(0, 3.1, 0, .74)], [CONE, '#ef7a1a', M(0, 3.08, .95, .13, .7, .13, Math.PI / 2)], [CYL, '#c8202f', M(0, 2.52, 0, .7, .24, .7)], [CYL, '#2b211c', M(0, 3.72, 0, .85, .08, .85)], [CYL, '#2b211c', M(0, 4.1, 0, .52, .75, .52)], ...face(3.28, .68)]],
  ['Ялинка', '#d99a1b', () => [[CYL, '#5b4637', M(0, 1.1, 0, .3, .7, .3)], ...[[2, 1.35, 1.6], [3, 1.05, 1.5], [3.9, .7, 1.3]].map(([y, r, h]) => [CONE, '#1f6a45', M(0, y, 0, r, h, r)]), ...[[.9, 1.7, .75], [-.95, 1.8, .6], [.2, 2.7, .82], [-.6, 2.8, -.5], [.75, 1.75, -.8], [-.3, 3.6, -.5]].map(([x, y, z], i) => [BALL, i % 2 ? '#ffc64a' : '#c8202f', M(x, y, z, .19)]), [new T3.OctahedronGeometry(1), '#ffc64a', M(0, 4.75, 0, .4, .5, .4)], ...face(2.2, 1.02)]],
  ['Подарунок', '#1f5a41', () => [[BOX, '#c8202f', M(0, 1.9, 0, 2.1, 2.1, 2.1)], [BOX, '#fff3d8', M(0, 1.9, 0, .4, 2.14, 2.14)], [BOX, '#fff3d8', M(0, 1.9, 0, 2.14, 2.14, .4)], [new T3.TorusGeometry(.42, .14, 8, 18), '#fff3d8', M(.45, 3.25, 0, 1, 1, 1, 0, 0, .6)], [new T3.TorusGeometry(.42, .14, 8, 18), '#fff3d8', M(-.45, 3.25, 0, 1, 1, 1, 0, 0, -.6)], [BALL, '#2b211c', M(-.5, 2.2, 1.06, .13)], [BALL, '#2b211c', M(.5, 2.2, 1.06, .13)]]],
  ['Свічка', '#7a3b8f', () => [[CYL, '#d99a1b', M(0, .98, 0, 1.15, .22, 1.15)], [CYL, '#f7e7c9', M(0, 2.4, 0, .72, 2.7, .72)], [BALL, '#fff6e2', M(0, 3.75, 0, .76, .2, .76)], [BALL, '#ff9a1f', M(0, 4.4, 0, .26, .52, .26)], [CYL, '#2b211c', M(0, 3.95, 0, .05, .3, .05)], ...face(3, .7)]],
  ['Какао', '#c8202f', () => [[CYL, '#e9ddd0', M(0, 1.9, 0, 1.1, 2, 1.1)], [CYL, '#1f5a41', M(0, 1.9, 0, 1.12, .5, 1.12)], [CYL, '#5a3520', M(0, 2.88, 0, .98, .08, .98)], [new T3.TorusGeometry(.55, .15, 8, 20), '#e9ddd0', M(1.3, 1.95, 0)], ...[[.3, .3], [-.35, .15], [.05, -.4]].map(([x, z]) => [BOX, '#fff', M(x, 3.05, z, .48, .36, .48, 0, x * 3)]), ...face(2.5, 1.08, 1.3)]]
];
function racer(name, color, body) {
  const root = new T3.Group(), tilt = new T3.Group(); tilt.add(sled(color), body); root.add(tilt); scene.add(root);
  return { name, color, root, tilt, x: 0, y: 0, z: 0, h: 0, vy: 0, v: 0, s: 0, lat: 0, lean: 0, boost: 0, finish: 0, spin: 0, air: false };
}
let waiting = 2, ready = false;
function heroLoaded() { if (--waiting) return; ready = true; if (net) drawLobby(); $('start').disabled = false; $('start').textContent = 'Поїхали'; }
const me = racer('Білочки', '#c8202f', heroMesh());
const bots = RIVALS.map(([n, c, f], i) => { const b = new T3.Mesh(merge(f()), shiny); b.castShadow = true; return Object.assign(racer(n, c, b), { k: i, bot: true, want: 0, think: 0 }); });
let all = [me, ...bots];

/* ---------- Онлайн: чужі санчата ---------- */
const QS = new URLSearchParams(location.search), API = QS.get('api'), ROOM = QS.get('room');
const COLORS = ['#c8202f', '#2f6db0', '#1f8a55', '#d99a1b', '#7a3b8f', '#d4568c']; // колір санчат за місцем у кімнаті
let net = null;                       // стан кімнати, коли граємо онлайн
const friends = new Map();            // місце -> санчата друга
function tag(name, color) {
  const t = canvasTex(512, 112, (c, w, h) => {
    c.font = '800 58px Rubik, "Arial Black", sans-serif'; const s = Math.min(w - 8, c.measureText(name).width + 60);
    c.fillStyle = color; c.beginPath(); c.roundRect((w - s) / 2, 6, s, h - 12, 26); c.fill(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, w / 2, h / 2 + 3, w - 60);
  });
  const s = new T3.Sprite(new T3.SpriteMaterial({ map: t, fog: false, toneMapped: false })); s.scale.set(4, .875, 1); s.position.y = 5.7; return s;
}
function friend(slot, name) {
  let r = friends.get(slot);
  if (r && r.name === name) return r;
  if (r) { scene.remove(r.root); all = all.filter(x => x !== r); }
  const body = me.tilt.children[1].clone(); if (touch) body.castShadow = false;
  r = racer(name, COLORS[slot], body); r.root.add(tag(name, COLORS[slot])); r.root.visible = false;
  Object.assign(r, { friend: true, slot, k: slot }); friends.set(slot, r); return r;
}
const packed = v => Math.round(v * 100) / 100;
function pack(r) { const q = at(r.s, r.lat); return [r.s, r.lat, r.v, angle(r.h + (r.slip || 0) - q.h), r.y - q.y, (r.air ? 1 : 0) + (r.boost > 0 ? 2 : 0), r.finish].map(packed); }
function unpack(r, d) { r.net = { s: d[0], lat: d[1], v: d[2], rel: d[3], up: d[4], air: !!(d[5] & 1), boost: !!(d[5] & 2), at: performance.now() }; if (d[6]) r.finish = d[6]; }
// Санчата, які рахує інший телефон: їдемо за надісланими позиціями, плавно виправляючи різницю
function follow(r, dt) {
  const n = r.net; if (!n) { const q = at(r.s, r.lat); Object.assign(r, { x: q.x, y: q.y, z: q.z, gi: q.i }); return; }
  const age = (performance.now() - n.at) / 1000 + net.lag, live = age < 1.2, goal = n.s + n.v * Math.min(age, 1.2);
  r.v = live ? n.v : 0; r.s += r.v * dt; const e = goal - r.s; r.s = Math.abs(e) > 30 ? goal : r.s + e * (1 - Math.exp(-6 * dt));
  r.lat = damp(r.lat, n.lat, 9, dt); r.rel = damp(r.rel || 0, n.rel, 10, dt); r.up = damp(r.up || 0, n.up, 14, dt);
  const q = at(r.s, r.lat); r.x = q.x; r.z = q.z; r.gi = q.i; r.h = q.h + r.rel; r.y = q.y + r.up; r.vy = 0; r.slip = 0; r.air = n.air;
  r.lean = damp(r.lean, clamp(-r.rel * .5, -.2, .2), 6, dt); r.boost = n.boost ? .1 : 0;
  if (!r.air && r.v > 10 && Math.random() < r.v / 110) puff(r, 1, 2.5, n.boost ? GOLD : WHITE);
}

/* ---------- Сніг ---------- */
const flakeTex = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.4, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
const FL = touch ? 500 : 1100, BOXR = 60, flakes = new Float32Array(FL * 3).map(() => rnd() * BOXR);
const flakeGeo = new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(new Float32Array(FL * 3), 3));
const snow = new T3.Points(flakeGeo, new T3.PointsMaterial({ map: flakeTex, size: .32, transparent: true, depthWrite: false, opacity: .9 })); snow.frustumCulled = false; scene.add(snow);
const SP = 420, spray = Array.from({ length: SP }, () => ({ t: 0 })); let sprayI = 0;
const sprayGeo = new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(new Float32Array(SP * 3).fill(-999), 3)).setAttribute('color', new T3.BufferAttribute(new Float32Array(SP * 3).fill(1), 3));
const sprayPts = new T3.Points(sprayGeo, new T3.PointsMaterial({ map: flakeTex, size: .75, transparent: true, depthWrite: false, vertexColors: true })); sprayPts.frustumCulled = false; scene.add(sprayPts);
const WHITE = [1, 1, 1], GOLD = [1, .7, .15], RED = [1, .25, .2];
function puff(r, n, power, col = WHITE) {
  const fx = Math.sin(r.h), fz = Math.cos(r.h);
  for (let i = 0; i < n; i++) {
    const p = spray[sprayI], k = sprayI * 3, sd = Math.random() < .5 ? -1 : 1; sprayI = (sprayI + 1) % SP;
    Object.assign(p, { t: .7, x: r.x - fx * 1.8 - fz * sd, y: r.y + .2, z: r.z - fz * 1.8 + fx * sd, vx: -fz * sd * power + (Math.random() - .5) * 4, vy: 1.5 + Math.random() * power * .7, vz: fx * sd * power + (Math.random() - .5) * 4 });
    sprayGeo.attributes.color.array.set(col, k);
  }
  sprayGeo.attributes.color.needsUpdate = true;
}

/* ---------- Звук ---------- */
let ac, slide, slideGain, slideFilter, muted = store.get('squirrel-mute') === '1';
function audio() {
  if (ac) { ac.resume?.().catch?.(() => {}); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    slide = ac.createBufferSource(); slide.buffer = b; slide.loop = true;
    slideFilter = ac.createBiquadFilter(); slideFilter.type = 'bandpass'; slideFilter.frequency.value = 500; slideGain = ac.createGain(); slideGain.gain.value = 0;
    slide.connect(slideFilter).connect(slideGain).connect(ac.destination); slide.start();
  } catch { ac = null; }
}
function tone(f, len = .15, type = 'triangle', vol = .15, to = f, delay = 0) {
  if (!ac || muted) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
}

/* ---------- Керування ---------- */
const keys = {}, KEY = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyQ: 'back' };
addEventListener('keydown', e => {
  if (KEY[e.code] && !['menu', 'over', 'lobby'].includes(mode) && $('paused').hidden) { keys[KEY[e.code]] = true; if (mode !== 'pause') e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyR' && mode === 'race') respawn();
  if (e.code === 'KeyP' || e.code === 'Escape') mode === 'pause' || (net && !$('paused').hidden) ? resume() : pause();
  if (e.code === 'KeyM') mute();
});
addEventListener('keyup', e => { if (KEY[e.code]) keys[KEY[e.code]] = false; });
const release = () => { for (const k in keys) keys[k] = false; };
addEventListener('blur', () => { release(); if (!net) pause(); });
document.addEventListener('visibilitychange', () => { if (net) { release(); tell({ t: 'away', v: document.hidden || mode === 'lobby' }); } else if (document.hidden) pause(); });
document.querySelectorAll('#pad button').forEach(b => {
  b.addEventListener('pointerdown', e => { e.preventDefault(); keys[b.dataset.k] = true; try { b.setPointerCapture(e.pointerId); } catch {} });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => keys[b.dataset.k] = false);
});
addEventListener('contextmenu', e => e.preventDefault());

/* ---------- Стан гри ---------- */
let mode = 'menu', time = 0, count = 0, level = 1, meter = 0, drift = 0, driftT = 0, move = 0, lapStart = 0, bestLap = 0, lapNo = 1, msgT = 0, wrongT = 0, shake = 0, clock = 0, before = 'race';
const say = (t, s = 1.2) => { $('msg').textContent = t; msgT = s; };
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
function setup() {
  time = 0; meter = 40; drift = driftT = 0; lapNo = 1; lapStart = 0; bestLap = 0; wrongT = 0; shake = 0;
  const order = net ? net.order || [me, ...bots] : mode === 'menu' ? [me, ...bots] : [...bots, me]; // у меню білочки попереду, на старті останні
  for (const r of [me, ...bots, ...friends.values()]) r.root.visible = order.includes(r);
  all = [...order];
  order.forEach((r, i) => {
    r.s = -7 - Math.floor(i / 2) * 7 - (i % 2) * 2.5; r.lat = i % 2 ? 4 : -4; Object.assign(r, at(r.s, r.lat)); r.gi = r.i;
    Object.assign(r, { v: 0, vy: 0, lean: 0, boost: 0, finish: 0, spin: 0, air: false, want: r.lat, think: 0, hit: 0, inPad: false, slip: 0, net: null, rel: 0, up: 0 });
  });
  move = me.h; for (const a of acorns) a.off = 0;
  all.forEach(pose); hud();
}
function show(id) { for (const p of ['menu', 'paused', 'result', 'lobby']) $(p).hidden = p !== id; const play = !id; $('hud').hidden = !(play || id === 'paused'); $('top').hidden = !play; $('pad').hidden = !(play && touch); }
function menu() { mode = 'menu'; setup(); show('menu'); const b = +store.get('squirrel-best-' + level); $('intro').textContent = 'Дві білочки, один пеньок, санчата й три кола засніженим лісом. Обжени п’ятьох суперників з ялинкової полиці.' + (b ? ` Твій рекорд: ${fmt(b)}.` : ''); }
function start() { if (!ready) return; audio(); level = +document.querySelector('[name=lvl]:checked').value; store.set('squirrel-level', level); release(); mode = 'count'; setup(); count = 3.6; show(null); say('3', 9); tone(330, .2); snapCam(); document.activeElement?.blur(); }
function pause() {
  if (mode !== 'race' && mode !== 'count') return;
  if (net) { release(); $('ptitle').textContent = 'Гонка триває'; $('ptext').textContent = 'Друзі не чекають: в онлайні паузи немає.'; $('quit').textContent = 'Вийти до кімнати'; show('paused'); return; }
  before = mode; mode = 'pause'; release(); show('paused'); $('resume').focus(); }
function resume() { if (net) { show(null); return; } if (mode !== 'pause') return; mode = before; show(null); document.activeElement?.blur(); }
function mute() { muted = !muted; store.set('squirrel-mute', muted ? '1' : '0'); $('mute').textContent = 'Звук: ' + (muted ? 'ні' : 'так'); }
function respawn() { const s = me.s; Object.assign(me, at(s, 0)); me.gi = me.i; me.s = s; me.lat = 0; me.v = 8; me.vy = 0; me.air = false; me.slip = 0; move = me.h; drift = 0; puff(me, 30, 5); snapCam(); }
function results() {
  mode = 'over'; if (net) { netResults(); show('result'); return; }
  const list = ranking(), pos = list.indexOf(me) + 1, key = 'squirrel-best-' + level, old = +store.get(key), rec = !old || me.finish < old; if (rec) store.set(key, me.finish);
  $('rtitle').textContent = pos === 1 ? 'Перемога!' : `${pos}${suffix[pos] || '-те'} місце`;
  $('rtext').textContent = `Час ${fmt(me.finish)}, найкраще коло ${fmt(bestLap)}. ` + (rec ? 'Це новий рекорд.' : `Рекорд ${fmt(old)}.`);
  $('table').replaceChildren(...list.map((r, i) => { const li = document.createElement('li'); if (r === me) li.className = 'me'; for (const t of [i + 1, r.name, r.finish ? fmt(r.finish) : 'ще їде']) { const s = document.createElement('span'); s.textContent = t; li.append(s); } return li; }));
  show('result'); $('again').focus();
}
function netResults() {
  const list = ranking(), pos = list.indexOf(me) + 1, lead = net.room.lead === net.room.me, busy = net.room.racing;
  $('rtitle').textContent = pos === 1 ? 'Перемога!' : `${pos}${suffix[pos] || '-те'} місце`;
  $('rtext').textContent = `Час ${fmt(me.finish)}, найкраще коло ${fmt(bestLap)}. ` + (busy ? 'Чекаємо, поки доїдуть друзі.' : lead ? 'Можна починати нову гонку.' : `Нову гонку починає ${leadName()}.`);
  $('table').replaceChildren(...list.map((r, i) => { const li = document.createElement('li'); if (r === me) li.className = 'me'; const a = document.createElement('span'), b = document.createElement('span'), c = document.createElement('span'); a.textContent = i + 1; if (r.friend || r === me) { const dot = document.createElement('i'); dot.style.background = COLORS[r === me ? net.room.me : r.slot]; b.append(dot); } b.append(r === me ? `${net.name} (ти)` : r.name); c.textContent = r.finish ? fmt(r.finish) : 'ще їде'; li.append(a, b, c); return li; }));
  $('again').disabled = !lead || busy; $('again').textContent = lead ? 'Ще раз' : `Чекаємо: ${leadName()}`; $('tomenu').textContent = 'До кімнати';
}
const ranking = () => [...all].sort((a, b) => a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : b.s - a.s);

/* ---------- Фізика ---------- */
// Знайти найближчу точку траси біля попередньої, оновити s, lat
function project(r) {
  let b = 1e9, bi = r.gi; for (let k = -14; k <= 14; k++) { const i = wrap(r.gi + k), d = (P[i].x - r.x) ** 2 + (P[i].z - r.z) ** 2; if (d < b) { b = d; bi = i; } }
  r.gi = bi; const dx = r.x - P[bi].x, dz = r.z - P[bi].z, along = dx * TX[bi] + dz * TZ[bi];
  r.lat = -dx * TZ[bi] + dz * TX[bi]; const s = bi * DS + along; let d = (s - r.s) % LEN; if (d > LEN / 2) d -= LEN; if (d < -LEN / 2) d += LEN; r.s += d;
  return P[bi].y + slopeAt(bi) * along;
}
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const near = (r, o, ds, dl) => { let d = (r.s - o.s) % LEN; if (d > LEN / 2) d -= LEN; if (d < -LEN / 2) d += LEN; return Math.abs(d) < ds && Math.abs(r.lat - o.lat) < dl; };
function auto() { // автопілот: після фінішу
  const q = at(me.s + 14 + me.v * .35, 0), want = Math.atan2(q.x - me.x, q.z - me.z), e = angle(want - me.h);
  return { gas: 1, steer: clamp(-e * 3, -1, 1), drift: false, boost: false };
}
function fall(r, g, dt) {
  if (r.air) { r.vy -= 26 * dt; r.y += r.vy * dt; if (r.y <= g && r.vy <= 0) { r.air = false; r.vy = 0; r.y = g; puff(r, 26, 6); if (r === me) { shake = .5; tone(110, .2, 'sine', .25, 50); } } } else r.y = g;
}
function things(r, dt) {
  if (r.hit > 0) r.hit -= dt;
  if (!r.air) {
    for (const p of pads) if (near(r, p, 3.6, 3.8)) { if (r.boost < .9 && r === me) tone(300, .4, 'sawtooth', .08, 900); r.boost = Math.max(r.boost, 1.2); }
    for (const p of ramps) if (near(r, p, 2.6, 6.6) && r.v > 14) { r.air = true; r.vy = 7 + r.v * .13; r.y += .8; if (r === me) { buzz('medium'); tone(220, .45, 'triangle', .15, 660); say('Гоп!', .7); } }
    if (r.hit <= 0) for (const p of mounds) if (near(r, p, 2.5, 2.7)) { r.v *= .42; r.hit = 1.2; r.boost = 0; puff(r, 45, 8); if (r === me) { buzz('heavy'); shake = 1; tone(140, .3, 'square', .1, 50); } }
  }
}
function drive(dt) {
  const inp = me.finish ? auto() : { gas: (keys.up || touch ? 1 : 0) - (keys.down ? (touch ? 2 : 1) : 0), steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0), drift: keys.drift, boost: keys.boost };
  me.steer = damp(me.steer || 0, inp.steer, 9, dt);
  // ривок за жолуді
  if (inp.boost && meter > 0 && me.v > 4) { if (me.boost <= 0) tone(240, .5, 'sawtooth', .08, 800); me.boost = Math.max(me.boost, .12); meter = Math.max(0, meter - 34 * dt); }
  me.boost = Math.max(0, me.boost - dt);
  // занос
  if (!drift && inp.drift && Math.abs(inp.steer) > .5 && me.v > 15 && !me.air) { drift = Math.sign(inp.steer); driftT = 0; }
  if (drift) {
    driftT += dt;
    if (!inp.drift || me.v < 11) { if (driftT > .75 && me.v >= 11) { me.boost = Math.max(me.boost, driftT > 1.6 ? 1.35 : .7); tone(400, .35, 'sawtooth', .08, 1000); say(driftT > 1.6 ? 'Супер занос!' : 'Занос!', .8); } drift = 0; }
  }
  const off = Math.abs(me.lat) > HALF, top = (me.boost > 0 ? VBOOST : VMAX) * (off ? .5 : 1);
  const slope = slopeAt(me.gi) * Math.cos(angle(me.h - Math.atan2(TX[me.gi], TZ[me.gi])));
  if (!me.air) {
    if (inp.gas > 0) me.v += (me.v < top ? (me.boost > 0 ? 38 : 17) * (1 - (me.v / top) ** 2 * .8) : -14) * dt;
    else if (inp.gas < 0) me.v -= (me.v > 0 ? 34 : 9) * dt; else me.v -= Math.sign(me.v) * Math.min(Math.abs(me.v), 6 * dt);
    me.v -= slope * 9 * dt; if (off && me.v > top) me.v -= 26 * dt;
    me.v = Math.max(me.v, -9);
  }
  const grip = me.air ? .25 : 1, turn = drift ? drift * .95 + me.steer * .75 : me.steer * 1.42;
  me.h -= turn * clamp(me.v / 13, -1, 1) * (1 - .18 * clamp(me.v / VBOOST, 0, 1)) * grip * dt;
  move += angle(me.h - move) * (1 - Math.exp(-(me.air ? .6 : drift ? 3.4 : 9) * dt));
  me.x += Math.sin(move) * me.v * dt; me.z += Math.cos(move) * me.v * dt;
  let g = project(me); const lim = HALF + 2.6;
  if (Math.abs(me.lat) > lim) { // сніговий вал
    const o = me.lat - Math.sign(me.lat) * lim, i = me.gi; me.x += TZ[i] * o; me.z -= TX[i] * o; me.lat -= o;
    const th = Math.atan2(TX[i], TZ[i]), fwd = Math.cos(angle(move - th)) >= 0 ? th : th + Math.PI; if (me.v > 0) { me.h += angle(fwd - me.h) * Math.min(1, 5 * dt); move = me.h; }
    me.v *= 1 - 1.1 * dt; if (me.v > 12) puff(me, 2, 6);
  }
  if (Math.abs(me.lat) > HALF) g += (Math.abs(me.lat) - HALF) * .55;
  fall(me, g, dt); things(me, dt);
  me.lean = damp(me.lean, me.steer * clamp(me.v / 25, 0, 1) * .16, 8, dt); me.slip = damp(me.slip, drift ? -drift * .42 : 0, 7, dt);
  if (!me.air && me.v > 10) { if (drift) puff(me, 3, 6, driftT > 1.6 ? RED : driftT > .75 ? GOLD : WHITE); else if (Math.random() < me.v / 70) puff(me, 1, 2.5); if (me.boost > 0) puff(me, 2, 3, GOLD); }
  for (const a of acorns) if (a.off <= 0 && near(me, a, 1.9, 2) && me.y - a.y < 3) { a.off = 9; buzz('light'); meter = Math.min(100, meter + 9); tone(880, .09, 'triangle', .13); tone(1320, .13, 'triangle', .13, 1320, .07); }
  // коло, напрям, фініш
  if (!me.finish) {
    if (me.s >= lapNo * LEN) {
      const t = time - lapStart; lapStart = time; bestLap = bestLap ? Math.min(bestLap, t) : t; lapNo++;
      if (lapNo > LAPS) { me.finish = time; if (net) tell({ t: 'fin', time: packed(time) }); const p = ranking().indexOf(me) + 1; say(p === 1 ? 'Перемога!' : 'Фініш!', 3); [523, 659, 784, 1047].forEach((f, i) => tone(f, .3, 'triangle', .16, f, i * .13)); overT = 3; }
      else { say(lapNo === LAPS ? 'Останнє коло!' : `Коло ${lapNo}`, 1.5); tone(660, .15); tone(880, .25, 'triangle', .15, 880, .14); }
    }
    const back = Math.cos(angle(move - Math.atan2(TX[me.gi], TZ[me.gi]))) < -.3 && me.v > 4; wrongT = back ? wrongT + dt : 0; if (wrongT > .8) say('Не туди!', .3);
  }
}
let overT = 0;
function bot(b, dt) {
  b.think -= dt;
  const ahead = K[wrap(Math.floor((b.s + b.v * .6) / DS))];
  if (b.think <= 0) { b.think = .8 + rnd() * 1.4; b.want = clamp(ahead * 330 + (rnd() - .5) * 9, -7.5, 7.5); }
  for (const m of mounds) { let d = (m.s - b.s) % LEN; if (d < 0) d += LEN; if (d < 34 && Math.abs(b.want - m.lat) < 3.6) b.want = m.lat > 0 ? m.lat - 4.6 : m.lat + 4.6; }
  for (const o of all) if (o !== b) { const d = o.s - b.s; if (d > 0 && d < 8 && Math.abs(o.lat - b.lat) < 2.6 && o.v < b.v + 2) b.want = clamp(o.lat + (o.lat > 0 ? -4 : 4), -8, 8); }
  const people = all.filter(r => !r.bot && !r.finish), gap = people.length ? b.s - people.reduce((a, r) => a + r.s, 0) / people.length : 0, band = !people.length ? 1 : clamp(1 - gap * .0009, .93, 1.07); // легке «гумове» вирівнювання
  const top = VMAX * LEVELS[level] * (1 + (b.k - 2) * .013) * band * (1 - clamp(Math.abs(ahead) * 5.5, 0, .2)) + (b.boost > 0 ? 9 : 0);
  b.boost = Math.max(0, b.boost - dt);
  if (!b.air) b.v += clamp(top - b.v, -20 * dt, 15 * (1 - b.v / 70) * dt);
  const step = clamp((b.want - b.lat) * 1.1, -6.5, 6.5) * clamp(b.v / 20, 0, 1); b.lat += step * dt; b.s += b.v * dt / (1 - clamp(K[b.gi] * b.lat, -.4, .4));
  const q = at(b.s, b.lat); b.x = q.x; b.z = q.z; b.gi = q.i; b.h = q.h - Math.atan2(step, Math.max(b.v, 8)); fall(b, q.y, dt); things(b, dt);
  b.lean = damp(b.lean, clamp(ahead * 7 + step * .02, -.2, .2), 5, dt);
  if (!b.air && Math.random() < b.v / 160) puff(b, 1, 2.5);
  if (!b.finish && b.s >= LAPS * LEN) b.finish = time;
}
function bumps() {
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], ds = b.s - a.s, dl = b.lat - a.lat; if (Math.abs(ds) > 3.7 || Math.abs(dl) > 2.5 || Math.abs(a.y - b.y) > 2.5) continue;
    const push = (2.5 - Math.abs(dl)) * .5 * (dl >= 0 ? 1 : -1);
    if (a === me) { const k = me.gi; me.x += TZ[k] * push; me.z -= TX[k] * push; me.lat -= push; if (!net) b.lat = clamp(b.lat + push, -9, 9); if (Math.abs(ds) > 2 && !(me.hit > 0)) { if (ds > 0 && me.v > b.v) { const m = (me.v + b.v) / 2; b.v = m + 3; me.v = m - 1; } else if (ds < 0 && b.v > me.v) { me.v += 2; b.v -= 5; } me.hit = .3; shake = Math.max(shake, .35); buzz('medium'); tone(170, .12, 'square', .07, 90); } }
    else if (a.friend || b.friend || (net && !net.sim)) { const t = !net.sim || (a.friend && b.friend) ? null : a.friend ? b : a; if (t) t.lat = clamp(t.lat + (t === a ? -push : push), -9, 9); }
    else { a.lat = clamp(a.lat - push * .5, -9, 9); b.lat = clamp(b.lat + push * .5, -9, 9); if (Math.abs(dl) < 1.2) (ds > 0 ? a : b).v *= 1 - .8 / 60; }
  }
}
function update(dt) {
  if (mode === 'count') {
    const was = Math.ceil(count - .6); count = net ? (net.t0 - performance.now()) / 1000 + .6 : count - dt; if (net) for (const r of all) if (r !== me && r.net) follow(r, dt); const now = Math.ceil(count - .6);
    if (now !== was) { if (now > 0) { say(String(now), 9); tone(330, .2); } else { mode = 'race'; say('Гайда!', 1); tone(660, .5); } }
  } else if (mode === 'race' || mode === 'over') {
    time = net ? (performance.now() - net.t0) / 1000 : time + dt;
    drive(dt); for (const r of all) if (r !== me) r.friend || (net && !net.sim) ? follow(r, dt) : bot(r, dt);
    bumps();
    for (const a of acorns) if (a.off > 0) a.off -= dt;
    if (mode === 'race' && me.finish && (overT -= dt) <= 0) results();
  }
  if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = '';
}

/* ---------- Малювання ---------- */
const mat4 = new T3.Matrix4();
function pose(r) {
  r.root.position.set(r.x, r.y, r.z); const pitch = r.air ? -clamp(r.vy * .03, -.25, .3) : -Math.atan(slopeAt(r.gi) * Math.cos(angle(r.h - Math.atan2(TX[r.gi], TZ[r.gi]))));
  r.pitch = lerp(r.pitch ?? pitch, pitch, .2); r.root.rotation.set(r.pitch, r.h + (r.slip || 0), 0, 'YXZ');
  r.tilt.rotation.z = r.lean; r.tilt.position.y = r.air ? 0 : Math.abs(Math.sin(clock * 17 + (r.k || 0))) * .05 * clamp(r.v / 30, 0, 1);
}
const cam = new T3.Vector3(), look = new T3.Vector3(); let camH = 0;
function snapCam() { camH = me.h; cam.set(me.x - Math.sin(camH) * 10, me.y + 5.4, me.z - Math.cos(camH) * 10); }
function view(dt) {
  if (mode === 'menu' || mode === 'lobby') {
    const a = me.h - (calm ? .35 : .35 + Math.sin(clock * .35) * .45), wide = innerWidth > 640, d = wide ? 9.5 : 12.5;
    camera.position.set(me.x + Math.sin(a) * d, me.y + 3.2, me.z + Math.cos(a) * d);
    camera.fov = 48; camera.lookAt(me.x, me.y + (wide ? 1.3 : -.2), me.z);
  } else if (mode === 'over') {
    const a = me.h + .5 + clock * .25; cam.set(me.x + Math.sin(a) * 11, me.y + 4, me.z + Math.cos(a) * 11); camera.position.copy(cam); camera.fov = 52; camera.lookAt(me.x, me.y + .6, me.z);
  } else {
    const back = keys.back ? Math.PI : 0; camH += angle(move * .55 + (move + angle(me.h - move)) * .45 - camH) * (1 - Math.exp(-6 * dt));
    const h = camH + back, tall = innerWidth < innerHeight ? 1.25 : 1, d = (9.4 + clamp(me.v, 0, 60) * .035) * tall;
    cam.set(me.x - Math.sin(h) * d, damp(cam.y, me.y + 5.3 * tall, 9, dt), me.z - Math.cos(h) * d);
    camera.position.copy(cam); if (shake > 0 && !calm) { camera.position.x += (Math.random() - .5) * shake * .5; camera.position.y += (Math.random() - .5) * shake * .5; } shake = Math.max(0, shake - dt * 2.5);
    look.set(me.x + Math.sin(h) * 7, me.y + 2.3, me.z + Math.cos(h) * 7); camera.lookAt(look);
    camera.fov = damp(camera.fov, calm ? 64 : 60 + clamp(me.v / VMAX, 0, 1) * 7 + (me.boost > 0 ? 9 : 0), 5, dt);
  }
  camera.updateProjectionMatrix(); sky.position.copy(camera.position);
  sun.target.position.set(me.x + Math.sin(me.h) * 20, me.y, me.z + Math.cos(me.h) * 20); sun.position.copy(sun.target.position).add(SUN);
}
function effects(dt) {
  acorns.forEach((a, i) => { mat4.makeRotationY(clock * 2.5 + i); const k = a.off > 0 ? 0 : 1; mat4.scale(look.set(k, k, k)); mat4.setPosition(a.x, a.y + 1.25 + Math.sin(clock * 3 + i) * .15, a.z); acornMesh.setMatrixAt(i, mat4); }); acornMesh.instanceMatrix.needsUpdate = true;
  const p = flakeGeo.attributes.position.array, c = camera.position, w = (v, o) => ((v - o) % BOXR + BOXR) % BOXR + o;
  for (let i = 0; i < FL; i++) { const k = i * 3; flakes[k + 1] -= dt * (2.5 + i % 5 * .5); flakes[k] += dt * Math.sin(clock + i) * .6; p[k] = w(flakes[k], c.x - 30); p[k + 1] = w(flakes[k + 1], c.y - 30); p[k + 2] = w(flakes[k + 2], c.z - 30); }
  flakeGeo.attributes.position.needsUpdate = true;
  const q = sprayGeo.attributes.position.array;
  spray.forEach((s, i) => { if (s.t <= 0) { q[i * 3 + 1] = -999; return; } s.t -= dt; s.vy -= 14 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; q[i * 3] = s.x; q[i * 3 + 1] = s.y; q[i * 3 + 2] = s.z; }); sprayGeo.attributes.position.needsUpdate = true;
}
const mapC = $('map').getContext('2d'), mb = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 }; for (const p of P) { mb.x0 = Math.min(mb.x0, p.x); mb.x1 = Math.max(mb.x1, p.x); mb.z0 = Math.min(mb.z0, p.z); mb.z1 = Math.max(mb.z1, p.z); }
const ms = 228 / Math.max(mb.x1 - mb.x0, mb.z1 - mb.z0), mx = x => 264 - (18 + (x - mb.x0) * ms), mz = z => 264 - (18 + (z - mb.z0) * ms); // старт дивиться вгору
const path = new Path2D(); P.forEach((p, i) => path[i ? 'lineTo' : 'moveTo'](mx(p.x), mz(p.z))); path.closePath();
const suffix = { 1: '-ше', 2: '-ге', 3: '-тє' };
function hud() {
  const r = ranking().indexOf(me) + 1, pl = $('place'); if (pl.dataset.r !== r + '/' + all.length) { pl.dataset.r = r + '/' + all.length; pl.textContent = r; const s = document.createElement('small'); s.textContent = (suffix[r] || '-те') + ` з ${all.length}`; pl.append(s); }
  $('lap').textContent = `Коло ${Math.min(lapNo, LAPS)}/${LAPS}   ${fmt(me.finish || time)}`;
  $('speed').innerHTML = `${Math.round(Math.abs(me.v) * 3.6)}<small> км/год</small>`; $('boost').querySelector('b').style.width = meter + '%';
  const c = mapC; c.clearRect(0, 0, 264, 264); c.lineJoin = 'round'; c.lineWidth = 17; c.strokeStyle = 'rgba(43,33,28,.8)'; c.stroke(path); c.lineWidth = 9; c.strokeStyle = '#fff'; c.stroke(path);
  for (const b of [...all.filter(r => r !== me), me]) { c.beginPath(); c.arc(mx(b.x), mz(b.z), b === me ? 12 : 8, 0, 7); c.fillStyle = b === me ? (net?.room ? COLORS[net.room.me] : '#c8202f') : b.friend ? b.color : net ? '#8d8078' : b.color === '#c8202f' ? '#8a5a3c' : b.color; c.fill(); c.lineWidth = 3; c.strokeStyle = '#fff'; c.stroke(); }
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; }
addEventListener('resize', resize); resize();

let last = performance.now(), acc = 0, slow = 0;
function frame(t) {
  requestAnimationFrame(frame); const raw = (t - last) / 1000, dt = clamp(raw, 0, .1); last = t;
  if (mode !== 'pause') {
    clock += dt; acc += dt; while (acc >= 1 / 60) { update(1 / 60); acc -= 1 / 60; }
    all.forEach(pose); view(dt); effects(dt); if (mode === 'race' || mode === 'count') hud();
    slow = damp(slow, raw < .25 ? raw : slow, 1, dt); if (slow > .027 && ratio > .8 && clock > 4) { ratio *= .82; renderer.setPixelRatio(ratio); resize(); slow = .016; } // слабкий комп’ютер: менша чіткість
  }
  if (ac) { const on = !muted && mode === 'race'; slideGain.gain.setTargetAtTime(on && !me.air ? clamp(me.v / 50, 0, 1) * .1 + (drift ? .09 : 0) : 0, ac.currentTime, .06); slideFilter.frequency.setTargetAtTime(300 + me.v * 22 + (drift ? 900 : 0), ac.currentTime, .06); }
  renderer.render(scene, camera);
}
$('start').onclick = start; $('again').onclick = () => net ? netStart() : start(); $('pause').onclick = pause; $('resume').onclick = resume; $('mute').onclick = mute; $('quit').onclick = $('tomenu').onclick = () => net ? lobby(true) : menu();
if (muted) $('mute').textContent = 'Звук: ні';
{ const l = store.get('squirrel-level'); if (l !== null && $('lvl' + l)) { $('lvl' + l).checked = true; level = +l; } }
document.body.classList.toggle('touch', touch);

/* ---------- Онлайн: кімната ---------- */
const tell = m => { if (net?.ws?.readyState === 1) net.ws.send(JSON.stringify(m)); };
const leadName = () => net.room.players.find(p => p.i === net.room.lead)?.name || 'друг';
function notice(t) { $('net').hidden = !t; $('net').textContent = t || ''; }
function lobby(quit) { if (quit && !me.finish) tell({ t: 'quit' }); tell({ t: 'away', v: true }); // іграшки хай рахує той, хто ще на трасі
  net.order = null; mode = 'lobby'; setup(); show('lobby'); drawLobby(); }
function drawLobby() {
  const r = net.room; if (!r) return; const lead = r.lead === r.me, on = r.players.filter(p => p.on).length;
  $('lplayers').replaceChildren(...r.players.map(p => { const li = document.createElement('li'), i = document.createElement('i'), s = document.createElement('span'); i.style.background = COLORS[p.i]; s.textContent = p.name + (p.i === r.me ? ' (ти)' : '') + (p.on ? '' : ' · зникає'); li.append(i, s); return li; }));
  const busy = r.racing;
  $('lwait').textContent = busy ? 'Гонка триває. Ти поїдеш у наступній.' : on < 2 ? 'Поки що тут лише ти. Запроси друзів і чекай на них тут.' : lead ? 'Коли всі зайдуть, починай.' : `Гонку почне ${leadName()}.`;
  $('lhost').hidden = !lead; $('lstart').disabled = busy || !ready; $('linvite').hidden = r.players.length >= 6;
}
function netStart() { audio(); const v = +document.querySelector('[name=olvl]:checked').value; tell({ t: 'start', lvl: v === 9 ? 1 : v, bots: v !== 9 }); }
function go(m) {
  if (!m.grid.includes(net.room.me)) return;
  for (const s of m.grid) if (s !== net.room.me) friend(s, net.room.players.find(p => p.i === s)?.name || 'Друг');
  const people = m.grid.map(s => s === net.room.me ? me : friends.get(s));
  net.order = [...(m.bots ? bots.slice(0, 6 - people.length) : []), ...people];
  if (document.hidden) tell({ t: 'away', v: true });
  net.joined = true; level = m.lvl; release(); mode = 'count'; setup(); count = 3.6; net.t0 = performance.now() + 3000 - net.lag * 1000;
  overT = 0; show(null); say('3', 9); tone(330, .2); buzz('medium'); snapCam(); document.activeElement?.blur();
}
function onRoom(m) {
  const was = net.room; net.room = m; net.sim = m.sim === m.me; net.name = m.players.find(p => p.i === m.me)?.name || 'Ти';
  if (!was) paintMine(COLORS[m.me]);
  if (!net.joined && m.racers.includes(m.me) && m.racing) tell({ t: 'quit' });   // сторінку перезавантажили посеред гонки
  if (net.order) { // хто вийшов, того прибираємо з траси
    const here = r => !r.friend || (m.racers.includes(r.slot) && m.players.some(p => p.i === r.slot));
    for (const r of all) if (!here(r)) r.root.visible = false;
    all = all.filter(here); net.order = net.order.filter(here);
  }
  if (mode === 'lobby') { drawLobby(); if (was && m.players.length > was.players.length) { tone(660, .12); buzz('light'); } }
  if (mode === 'over') netResults();
}
function paintMine(color) { const old = me.tilt.children[0], s = sled(color); me.tilt.remove(old); me.tilt.children.unshift(s); s.parent = me.tilt; me.color = color; }
function connect() {
  const ws = net.ws = new WebSocket(API.replace(/^http/, 'ws') + '/race');
  ws.onopen = () => ws.send(JSON.stringify({ init: window.Telegram?.WebApp?.initData || QS.get('init') || '', room: ROOM }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data); net.tries = 0; notice('');
    if (m.t === 'room') onRoom(m);
    else if (m.t === 'go') go(m);
    else if (m.t === 's') { const f = friends.get(m.i); if (f && net.order) unpack(f, m.d); if (m.b && net.order && !net.sim) for (const [k, ...d] of m.b) if (bots[k]) unpack(bots[k], d); }
    else if (m.t === 'pong') { const lag = clamp((performance.now() - m.c) / 2000, 0, .4); net.lag = net.lag ? lerp(net.lag, lag, .3) : lag; }
    else if (m.t === 'error') { net.dead = true; $('lwait').textContent = m.text; $('lhost').hidden = $('linvite').hidden = true; if (mode !== 'lobby') notice(m.text); }
  };
  ws.onclose = e => {
    if (net.ws !== ws || net.dead) return;
    if (e.code === 4001) { net.dead = true; notice('Гру відкрито в іншому вікні'); return; }
    notice(++net.tries > 6 ? 'Немає зв’язку. Відкрий кімнату ще раз із бота' : 'Зв’язок зник, під’єднуюся…'); setTimeout(connect, Math.min(5000, 600 * net.tries));
  };
}
if (API && ROOM) {
  net = { ws: null, room: null, order: null, sim: false, lag: 0, t0: 0, tries: 0, joined: false, name: 'Ти' };
  mode = 'lobby'; setup(); show('lobby'); $('linvite').hidden = true; connect();
  setInterval(() => tell({ t: 'ping', c: performance.now() }), 2000);
  setInterval(() => { // позиція: 12 разів на секунду
    if (!net.order || !['race', 'over', 'count'].includes(mode)) return;
    const m = { t: 's', d: pack(me) }; if (net.sim) m.b = all.filter(r => r.bot).map(r => [r.k, ...pack(r)]); tell(m);
  }, 83);
  setInterval(() => { if (mode === 'over') netResults(); }, 700);
  $('lstart').onclick = netStart;
  $('linvite').onclick = () => {
    audio(); const link = net.room.link, url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Ганяємо на санчатах? 🐿')}`;
    if (tg) tg.openTelegramLink(url); else navigator.clipboard?.writeText(link).then(() => { $('linvite').textContent = 'Посилання скопійовано'; }).catch(() => {});
  };
} else menu();
snapCam(); requestAnimationFrame(frame);

/* ---------- Telegram ---------- */
if (tg) {
  const safe = f => { try { f(); } catch {} };
  safe(() => tg.ready()); safe(() => tg.expand());
  safe(() => tg.disableVerticalSwipes());            // свайп по грі не закриває застосунок
  safe(() => { tg.setHeaderColor('#2b211c'); tg.setBackgroundColor('#fffaf3'); });
  safe(() => { tg.BackButton.show(); tg.BackButton.onClick(() => net ? (mode === 'race' || mode === 'count' ? ($('paused').hidden ? pause() : resume()) : mode === 'over' ? lobby(true) : tg.close()) : mode === 'race' || mode === 'count' ? pause() : mode === 'pause' || mode === 'over' ? menu() : tg.close()); });
  safe(() => tg.onEvent('viewportChanged', resize));
}

// для перевірок із консолі
window.game = { get net() { return net; }, get all() { return all; }, at, me, bots, keys, update, K, LEN, HALF, ranking, start, get mode() { return mode; }, get time() { return time; }, get meter() { return meter; }, set clean(v) { mounds.length = 0; } };
}
