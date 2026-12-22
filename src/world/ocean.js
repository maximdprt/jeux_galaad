// L'océan autour du dôme : fond de récif, coraux géants, laminaires, faune et rais de lumière.
// Même contrat que l'ancien lointain : buildOcean(preset) -> { group, update, dispose }.
import * as T from 'three';
import { mulberry32 } from '../util/math.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { waterTexture } from '../render/water.js';
import { onShaderFailure } from '../render/shaderGuard.js';
import { HALF_X, HALF_Z } from './plans.js';
import { CORALS, FAR_CORALS, limb, lump, merged, tinted } from './reef.js';

const V = T.Vector3, c = (hex) => new T.Color(hex);
const X = HALF_X + 3, Z = HALF_Z + 3;

const LOOKS = {
  shallow: { sand: '#8fd6cf', slope: '#3f8f9c', rock: '#4a6f84', corals: ['#ff7a5a', '#a86af0', '#ffc84a', '#ff7fae', '#6fd68a', '#ff9d62'], big: ['#ff7352', '#b06cf2', '#ff9ec0'], fish: ['#ffd23c', '#dff4ff', '#ff9a3c'], shaft: '#dffaff', shaftGain: .16, belly: '#e8f3ea', back: '#4f7f96' },
  reef: { sand: '#7fc4bd', slope: '#3c7f8e', rock: '#5b5c72', corals: ['#ff6a2a', '#ff8d46', '#b45ae0', '#ff6f96', '#ffb04a', '#ff5a3c'], big: ['#ff6420', '#ff7d38', '#ff5a5a'], fish: ['#e9f6ff', '#ffd05a', '#ff8a4a'], shaft: '#ffc9ae', shaftGain: .2, belly: '#dfeef0', back: '#3f6d86' },
  abyss: { sand: '#5b6fd0', slope: '#33479c', rock: '#352f72', corals: ['#e05cff', '#4ad8ff', '#8a6bff', '#ff6fd0', '#5affd8', '#c27aff'], big: ['#d65cf0', '#6a7bff', '#48cdf0'], fish: ['#ffe27a', '#a9e8ff', '#ff9ae0'], shaft: '#9fc4ff', shaftGain: .13, belly: '#bfd8ff', back: '#31508e' },
};

/** Fond et végétation : éclairés simplement, avec reflets d'eau, puis noyés dans la couleur du large. */
function sea(material, sky, key, { sway = false, glow = 0 } = {}) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: GLOBAL_UNIFORMS.uTime, uSky: sky, uWaterTex: { value: waterTexture() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSea;uniform float uTime;attribute float aSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>${sway ? '\nfloat lift=aSway;transformed.x+=sin(uTime*.8+position.x*.3+position.y*.22)*lift*.07;transformed.z+=cos(uTime*.63+position.z*.27+position.y*.2)*lift*.06;' : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSea=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `//@${key}\n#include <common>\nvarying vec3 vSea;uniform float uTime;uniform samplerCube uSky;uniform sampler2D uWaterTex;`)
      .replace('#include <opaque_fragment>', `vec2 q=vSea.xz*.03+vSea.y*.02;
float ca=texture2D(uWaterTex,q+uTime*vec2(.004,.003)).r*(.5+texture2D(uWaterTex,q*1.4-uTime*vec2(.005,.004)).r);
outgoingLight+=reflectedLight.directDiffuse*ca*1.8+diffuseColor.rgb*${glow.toFixed(2)};
#include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `vec3 ray=vSea-cameraPosition;float far=length(ray);vec3 s0=textureCube(uSky,ray/far).rgb;
gl_FragColor.rgb=mix(s0*s0*2.5,gl_FragColor.rgb,exp(-max(0.,far-34.)*.0135));`);
  };
  material.customProgramCacheKey = () => key + sway + glow;
  return material;
}

/** Animaux instanciés : `aRoute` = centre x, hauteur, centre z, rayon ; `aGait` = phase, vitesse, taille, variante. */
function herd(geometry, routes, sky, key, move, paint) {
  const g = new T.InstancedBufferGeometry();
  for (const name of Object.keys(geometry.attributes)) g.setAttribute(name, geometry.attributes[name]);
  g.setIndex(geometry.index);
  g.setAttribute('aRoute', new T.InstancedBufferAttribute(new Float32Array(routes.flatMap((r) => r.route)), 4));
  g.setAttribute('aGait', new T.InstancedBufferAttribute(new Float32Array(routes.flatMap((r) => r.gait)), 4));
  g.instanceCount = routes.length;
  const material = new T.ShaderMaterial({
    uniforms: { uTime: GLOBAL_UNIFORMS.uTime, uSky: sky, uSun: GLOBAL_UNIFORMS.uLightDir, ...paint.uniforms }, side: T.DoubleSide, transparent: !!paint.transparent, depthWrite: !paint.transparent,
    vertexShader: `attribute vec4 aRoute,aGait;attribute vec3 color;uniform float uTime;varying vec3 vC,vN,vP,vL;varying float vK;
void main(){vec3 p=position,n=normal;float t=uTime,ph=aGait.x;vK=aGait.w;vL=position;vC=color;
${move}
p*=aGait.z;float a=ph*6.2832+t*aGait.y/max(aRoute.w,1.);float dirn=sign(aGait.y);
vec3 ahead=vec3(-sin(a),0.,cos(a))*dirn,side=vec3(-ahead.z,0.,ahead.x);
vec3 w=vec3(aRoute.x+cos(a)*aRoute.w,aRoute.y+sin(t*.25+ph*20.)*1.1,aRoute.z+sin(a)*aRoute.w)+ahead*p.x+vec3(0.,p.y,0.)+side*p.z;
vN=ahead*n.x+vec3(0.,n.y,0.)+side*n.z;vP=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `//@${key}
uniform float uTime;uniform samplerCube uSky;uniform vec3 uSun;${paint.pars || ''}varying vec3 vC,vN,vP,vL;varying float vK;
void main(){vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 base=vC;float alpha=1.;
${paint.color}
vec3 lit=base*(.5+.65*max(0.,dot(n,uSun))+.25*max(0.,n.y));
vec3 ray=vP-cameraPosition;float far=length(ray);vec3 s0=textureCube(uSky,ray/far).rgb;
gl_FragColor=vec4(mix(s0*s0*2.5,lit,exp(-max(0.,far-30.)*${(paint.haze ?? .012).toFixed(4)})),alpha);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
  const mesh = new T.Mesh(g, material);
  mesh.frustumCulled = false; mesh.name = key;
  onShaderFailure(key, () => { mesh.visible = false; });
  return mesh;
}

const soft = (g) => { g.computeVertexNormals(); return g; };
/** Surface en peau : sections le long de x, chacune [x, demi-largeur z, haut y, bas y]. */
function hull(sections, sides = 10, shade = () => 1) {
  const pos = [], idx = [];
  for (const [x, w, up, down, y = 0] of sections) for (let i = 0; i < sides; i++) {
    const a = i / sides * Math.PI * 2, s = Math.sin(a);
    pos.push(x, y + (s > 0 ? up : down) * s, Math.cos(a) * w);
  }
  for (let r = 0; r < sections.length - 1; r++) for (let i = 0; i < sides; i++) {
    const a = r * sides + i, b = r * sides + (i + 1) % sides; idx.push(a, b, a + sides, b, b + sides, a + sides);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return tinted(soft(g), shade);
}
function fin(points, shade) {
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
  return tinted(soft(g), shade);
}
const flatParts = (parts) => merged(parts.map((g) => (g.index ? g.toNonIndexed() : g)));

function mantaGeometry(look) {
  const back = c(look.back), belly = c(look.belly), S = 10, F = 7, pos = [], idx = [];
  // Voilure : corde et flèche en fonction de l'envergure.
  for (const up of [1, -1]) {
    const base = pos.length / 3;
    for (let i = -S; i <= S; i++) for (let j = 0; j <= F; j++) {
      const u = i / S, a = Math.abs(u), lead = .55 - .62 * a - .25 * a * a, tail = -.5 - .16 * a + .2 * a * a * a, t = j / F, chord = lead + (tail - lead) * t;
      const thick = .16 * (1 - a) ** 1.4 * Math.sin(Math.PI * Math.min(1, .12 + .88 * t)) + .008;
      pos.push(chord, up * thick * (up > 0 ? 1 : .7), u * 1.25);
    }
    for (let i = 0; i < 2 * S; i++) for (let j = 0; j < F; j++) { const q = base + i * (F + 1) + j, r = q + F + 1; up > 0 ? idx.push(q, r, q + 1, r, r + 1, q + 1) : idx.push(q, q + 1, r, r, q + 1, r + 1); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const wing = tinted(soft(g), (p) => (p.y > 0 ? back : belly));
  const tail = limb(new V(-.45, .02, 0), new V(-1.6, .05, 0), .03, .004, 4), horns = [-1, 1].map((s) => limb(new V(.5, -.02, s * .16), new V(.78, -.08, s * .1), .05, .025, 5));
  return flatParts([wing, ...[tail, ...horns].map((h) => tinted(h, () => back))]);
}
function turtleGeometry() {
  const shell = new T.SphereGeometry(.5, 14, 8).scale(1.1, .42, .85), sh = tinted(shell, (p) => (p.y > -.03 ? c('#7a8f4a').multiplyScalar(.7 + .5 * Math.abs(Math.sin(p.x * 9) * Math.cos(p.z * 9))) : c('#e6d9a4')));
  const skin = () => c('#7fa06a'), head = tinted(new T.SphereGeometry(.17, 8, 6).scale(1.25, .85, .9).translate(.72, .04, 0), skin);
  const flip = (x, z, l, w, s) => fin([[x, 0, z], [x - w, 0, z], [x - w * 1.9, -.02, z + s * l], [x, 0, z], [x - w * 1.9, -.02, z + s * l], [x - w * .9, 0, z + s * l * .8]], skin);
  return flatParts([sh, head, ...[-1, 1].flatMap((s) => [flip(.42, s * .3, .8, .3, s), flip(-.3, s * .26, .4, .2, s)])]);
}
function whaleGeometry(look) {
  const back = c(look.back).multiplyScalar(.85), belly = c(look.belly);
  const body = hull([[1.55, .12, .1, .12, -.02], [1.45, .3, .2, .22], [1, .44, .36, .36], [.35, .46, .42, .4], [-.4, .36, .34, .3], [-1.1, .18, .2, .16, .03], [-1.6, .07, .12, .1, .05], [-1.75, .02, .05, .04, .06]], 14, (p) => {
    const dots = Math.sin(p.x * 23) * Math.sin(p.y * 31 + p.x * 9) > .55 ? 1.6 : 1; return p.y < -.12 ? belly : back.clone().multiplyScalar(dots);
  });
  const f = (pts) => fin(pts, () => back);
  return flatParts([body, f([[-1.62, .06, 0], [-2.1, .72, 0], [-1.86, .1, 0], [-1.62, .04, 0], [-1.86, .1, 0], [-2.02, -.36, 0]]), f([[-.1, .38, 0], [-.5, .74, 0], [-.56, .33, 0]]),
    ...[-1, 1].map((s) => f([[.7, -.2, s * .36], [.15, -.4, s * 1.05], [.3, -.22, s * .36]]))]);
}
function jellyGeometry() {
  const bell = new T.SphereGeometry(.5, 14, 7, 0, Math.PI * 2, 0, Math.PI * .56).scale(1, .9, 1), parts = [tinted(bell, (p) => .75 + .5 * p.y)];
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * 6.283, r = i % 3 ? .36 : .14, l = i % 3 ? 1.3 : 1.7, pos = [], w = i % 3 ? .022 : .06;
    for (let k = 0; k < 6; k++) for (const [t, s] of [[k, -1], [k, 1], [k + 1, -1], [k, 1], [k + 1, 1], [k + 1, -1]]) {
      const y = -t / 6 * l; pos.push([Math.cos(a) * r + Math.cos(a + 1.57) * s * w * (1 - t / 7), y, Math.sin(a) * r + Math.sin(a + 1.57) * s * w * (1 - t / 7)]);
    }
    parts.push(fin(pos, () => .8));
  }
  return flatParts(parts);
}
function fishGeometry() {
  return flatParts([hull([[.5, .01, .01, .01], [.36, .07, .12, .1], [.1, .1, .2, .17], [-.25, .05, .11, .09], [-.42, .015, .04, .04]], 7, (p) => .75 + p.y * 1.2),
    fin([[-.4, .02, 0], [-.68, .2, 0], [-.58, 0, 0], [-.4, -.02, 0], [-.58, 0, 0], [-.68, -.2, 0]], () => .85), fin([[.16, .18, 0], [-.18, .3, 0], [-.22, .1, 0]], () => .8)]);
}

export function buildOcean(name, preset, sky) {
  const look = LOOKS[name] || LOOKS.shallow, rng = mulberry32(name.length * 97 + 5), group = new T.Group();
  group.name = 'ocean';
  const keep = [];
  const add = (mesh) => { group.add(mesh); keep.push(mesh); return mesh; };

  // --- relief : plat sous les baies, puis talus et pinacles.
  const k1 = rng() * 6, k2 = rng() * 6;
  const height = (x, z) => {
    const d = Math.hypot(Math.max(0, Math.abs(x) - X), Math.max(0, Math.abs(z) - Z)), a = Math.atan2(z, x);
    const rise = Math.min(1, Math.max(0, (d - 9) / 62)); // les pentes montent derrière la verrière
    return -2.2 + d * .02 + rise * rise * (15 + 9 * Math.sin(a * 3 + k1) + 6 * Math.sin(a * 7 + k2)) + (d > 1 ? .8 * Math.sin(x * .23 + k1) * Math.cos(z * .19 + k2) + .5 * Math.sin(x * .6 + z * .45) : 0);
  };
  const SEG = 112, RINGS = [0, 3, 7, 12, 18, 26, 36, 48, 62, 80, 105, 140], pos = [], idx = [];
  for (const r of RINGS) for (let i = 0; i < SEG; i++) {
    const a = i / SEG * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), e = Math.min(X / Math.max(1e-6, Math.abs(dx)), Z / Math.max(1e-6, Math.abs(dz)));
    const x = dx * (e + r), z = dz * (e + r); pos.push(x, height(x, z), z);
  }
  for (let r = 0; r < RINGS.length - 1; r++) for (let i = 0; i < SEG; i++) { const a = r * SEG + i, b = r * SEG + (i + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
  const ground = new T.BufferGeometry(); ground.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); ground.setIndex(idx); ground.computeVertexNormals();
  const sand = c(look.sand), slope = c(look.slope), rock = c(look.rock), mix = c('#fff');
  tinted(ground, (p) => mix.copy(sand).lerp(slope, T.MathUtils.smoothstep(p.y, -1, 8)).lerp(rock, .35 * (.5 + .5 * Math.sin(p.x * .4 + p.z * .31))));
  const solid = [ground];
  const put = (g, x, y, z, s, hue, sy = 1) => {
    const col = c(hue), m = new T.Matrix4().compose(new V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler((rng() - .5) * .25, rng() * 6.28, (rng() - .5) * .25)), new V(s, s * sy, s));
    const q = g.clone().applyMatrix4(m), a = q.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getX(i) * col.r, a.getY(i) * col.g, a.getZ(i) * col.b);
    return q;
  };
  const around = (d) => { const side = rng() < .55, s = rng() < .5 ? -1 : 1; return side ? [s * (X + d), (rng() * 2 - 1) * (Z + d * .6)] : [(rng() * 2 - 1) * (X + d * .6), s * (Z + d)]; };

  // --- coraux géants devant les baies, bouquets au-delà.
  const kinds = ['branches', 'tubes', 'rose', 'cerveau', 'anemone', 'table'], near = Object.fromEntries(kinds.map((k) => [k, CORALS[k](rng)])), far = Object.fromEntries(kinds.map((k) => [k, FAR_CORALS[k](rng)]));
  const stone = CORALS.roche(rng), corals = [];
  for (let i = 0; i < 13; i++) {
    const [x, z] = around(3.5 + rng() * 6), y = height(x, z), hero = i % 3 === 0;
    corals.push(put(near.branches, x, y - .3, z, hero ? 9 + rng() * 5 : 4.5 + rng() * 2.5, look.big[i % look.big.length], 1.05));
    for (let k = 0; k < 4; k++) { const a = rng() * 6.28, d = 1.5 + rng() * 2.6; solid.push(put(stone, x + Math.cos(a) * d, y - .3, z + Math.sin(a) * d, 1.8 + rng() * 1.8, look.rock)); }
  }
  for (let i = 0; i < 52; i++) {
    const [x, z] = around(1.6 + rng() * 9), k = kinds[1 + (i % 5)];
    corals.push(put(near[k], x, height(x, z) - .15, z, 1.7 + rng() * 2.4, look.corals[Math.floor(rng() * 6)]));
  }
  for (let i = 0; i < 170; i++) {
    const [x, z] = around(12 + Math.pow(rng(), 1.4) * 60); corals.push(put(far[kinds[i % 6]], x, height(x, z) - .3, z, 3 + rng() * 5.5, look.corals[Math.floor(rng() * 6)]));
  }
  for (let i = 0; i < 26; i++) { const [x, z] = around(26 + rng() * 70), s = 5 + rng() * 9; solid.push(put(tinted(lump(rng, 1, .24), (p) => .7 + .3 * p.y), x, height(x, z) + s * .4, z, s, look.rock, 1.6 + rng() * 1.6)); }
  // Arche naturelle au loin.
  for (const [x, z, R] of [[-112, 34, 24], [104, -62, 20], [30, 128, 26]]) {
    const g = new T.TorusGeometry(R, R * .24, 7, 20, Math.PI), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 1.6 * Math.sin(p.getY(i) * .5), p.getY(i) + 1.5 * Math.sin(p.getX(i) * .6), p.getZ(i) * 1.3);
    g.computeVertexNormals(); solid.push(put(tinted(g, (q) => .7 + q.y * .012), x, 2, z, 1, look.rock));
  }
  for (const g of [...Object.values(near), ...Object.values(far), stone]) g.dispose();

  // --- laminaires ondulantes.
  const kelp = [];
  for (let i = 0; i < 90; i++) {
    const [x, z] = around(2.5 + rng() * 22), y0 = height(x, z), h = 5 + rng() * 9, turn = rng() * 3.14, w = .28 + rng() * .3, pts = [], lean = rng() * 6;
    const at = (t, s) => [x + Math.cos(turn) * s * w * Math.sin(Math.PI * (.15 + .8 * t)) + Math.sin(lean + t * 5) * .5 * t, y0 + h * t, z + Math.sin(turn) * s * w * Math.sin(Math.PI * (.15 + .8 * t)) + Math.cos(lean + t * 4) * .5 * t];
    for (let k = 0; k < 7; k++) { const a = k / 7, b = (k + 1) / 7; pts.push(at(a, -1), at(a, 1), at(b, -1), at(a, 1), at(b, 1), at(b, -1)); }
    kelp.push(fin(pts, (p) => c(name === 'abyss' ? '#3a6fd0' : '#4f9a4a').multiplyScalar(.45 + .75 * (p.y - y0) / h)));
  }
  // Un matériau, dix secteurs : la caméra n'en dessine que quelques-uns.
  const material = sea(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, fog: true }), sky, 'fond-marin', { sway: true, glow: name === 'abyss' ? .36 : .18 });
  const SECTORS = 10, bins = Array.from({ length: SECTORS }, () => []), centre = new V();
  const file = (g, sway) => {
    const p = g.attributes.position, a = new Float32Array(p.count); let y0 = 1e9; for (let i = 0; i < p.count; i++) y0 = Math.min(y0, p.getY(i));
    if (sway) for (let i = 0; i < p.count; i++) a[i] = p.getY(i) - y0;
    g.setAttribute('aSway', new T.BufferAttribute(a, 1)); g.computeBoundingSphere(); centre.copy(g.boundingSphere.center);
    bins[Math.floor((Math.atan2(centre.z, centre.x) / 6.2832 + 1) % 1 * SECTORS)].push(g);
  };
  add(new T.Mesh(merged([solid.shift()].map((g) => { g.setAttribute('aSway', new T.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; })), material)).name = 'fond-marin';
  for (const g of [...solid, ...corals]) file(g, false);
  for (const g of kelp) file(g, true);
  for (const parts of bins) if (parts.length) { const mesh = add(new T.Mesh(merged(parts), material)); mesh.name = 'recif-dome'; mesh.geometry.computeBoundingSphere(); mesh.geometry.boundingSphere.radius += 3; }

  // --- faune : cercles larges autour du dôme, jamais à l'intérieur (la verrière monte à 27 m).
  const outside = (extra) => 76 + extra;
  const hues = look.fish.map(c), fish = [];
  for (let s = 0; s < 9; s++) {
    const phase = rng(), y = 5 + rng() * 21, r = outside(rng() * 26), v = (rng() < .5 ? -1 : 1) * (3 + rng() * 2.4), size = .9 + rng() * .9, n = 18;
    for (let i = 0; i < n; i++) fish.push({ route: [0, y + (rng() - .5) * 5, 0, r + (rng() - .5) * 6], gait: [phase + (rng() - .5) * .055, v, size * (.8 + rng() * .4), s % 3] });
  }
  add(herd(fishGeometry(), fish, sky, 'bancs', 'p.z+=sin(t*9.+ph*300.+p.x*4.)*.09*(.5-p.x);', {
    uniforms: { uHue: { value: hues } }, pars: 'uniform vec3 uHue[3];', color: 'vec3 h=vK<.5?uHue[0]:vK<1.5?uHue[1]:uHue[2];base*=h;base=mix(base,vec3(.02,.05,.1),step(length(vL.xy-vec2(.34,.03)),.03));base*=mix(1.,.55,step(.5,fract(vL.x*3.2))*step(.5,vK)*step(vK,1.5));', haze: .009,
  }));
  add(herd(mantaGeometry(look), [0, 1, 2].map((i) => ({ route: [0, 17 + i * 5, 0, outside(4 + i * 11)], gait: [i / 3 + .08, (i % 2 ? -1 : 1) * 3.4, 6.5 - i * .8, i] })), sky, 'mantas',
    'float sp=abs(p.z);float fl=sin(t*1.3+ph*9.-sp*1.1);p.y+=fl*sp*sp*.3;p.x+=.05*fl*sp;', { color: 'float spot=step(.985,sin(vL.x*26.)*sin(vL.z*24.))*step(0.,vL.y);base+=spot*.8;', haze: .008 }));
  add(herd(turtleGeometry(), [0, 1, 2].map((i) => ({ route: [0, 9 + i * 6, 0, outside(1 + i * 6)], gait: [i / 3 + .3, (i % 2 ? 1 : -1) * 2, 3.4, i] })), sky, 'tortues',
    'float sp=max(0.,abs(p.z)-.3);p.y+=sin(t*1.6+ph*11.)*sp*.7;', { color: '', haze: .008 }));
  add(herd(whaleGeometry(look), [{ route: [0, 24, 0, outside(34)], gait: [.62, 2.6, 11, 0] }], sky, 'baleine', 'float b=max(0.,.4-p.x);p.z+=sin(t*.9-p.x*1.2)*b*b*.08;', { color: '', haze: .0065 }));
  const jelly = Array.from({ length: name === 'abyss' ? 22 : 12 }, (_, i) => ({ route: [0, 6 + rng() * 20, 0, outside(-4 + rng() * 24)], gait: [rng(), (i % 2 ? .5 : -.5), 1.6 + rng() * 2.2, i % 3] }));
  add(herd(jellyGeometry(), jelly, sky, 'meduses', 'float beat=sin(t*1.8+ph*40.);float low=step(p.y,.02);p.xz*=1.+(p.y>-.05?-.12*beat:0.);p.x+=low*sin(t*1.5+p.y*4.+ph*9.)*.1*-p.y;p.z+=low*cos(t*1.3+p.y*3.6)*.1*-p.y;p.y+=.06*beat;', {
    transparent: true, uniforms: { uGlow: { value: c(name === 'abyss' ? '#d88cff' : '#ffb3e6') } }, pars: 'uniform vec3 uGlow;', haze: .007,
    color: 'float rim=1.-abs(dot(n,normalize(cameraPosition-vP)));base=uGlow*(.55+1.1*rim*rim)*base*1.3;alpha=.3+.6*rim;',
  }));

  // --- rais de lumière : nappes additives hors du dôme.
  const rays = [], rayUv = [];
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * 6.283 + rng() * .3, d = 80 + rng() * 34, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 5 + rng() * 9, lean = 9 + rng() * 8, tx = -Math.sin(a), tz = Math.cos(a), top = 62, seed = rng();
    const P = [[-w * .5, top, 0], [w * .5, top, 0], [w * 1.2, -2, 1], [-w * 1.2, -2, 1]].map(([u, y, l]) => [x + tx * (u + lean * (1 - y / top)), y, z + tz * (u + lean * (1 - y / top)), u, l]);
    for (const k of [0, 1, 2, 0, 2, 3]) { rays.push(P[k][0], P[k][1], P[k][2]); rayUv.push(k === 0 || k === 3 ? 0 : 1, P[k][4] + seed * 10 - (seed * 10) % 1 * 0); }
  }
  const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(rays, 3)); rg.setAttribute('uv', new T.Float32BufferAttribute(rayUv, 2));
  const shafts = add(new T.Mesh(rg, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
    uniforms: { uTime: GLOBAL_UNIFORMS.uTime, uTint: { value: c(look.shaft) }, uGain: { value: look.shaftGain } },
    vertexShader: 'varying vec2 vU;varying vec3 vP;void main(){vU=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: '//@rais\nuniform float uTime,uGain;uniform vec3 uTint;varying vec2 vU;varying vec3 vP;void main(){float e=sin(3.1416*vU.x);float h=clamp(vP.y/62.,0.,1.);float s=.65+.35*sin(uTime*.35+floor(vU.y)*2.+vU.x*7.);gl_FragColor=vec4(uTint*e*e*s*pow(h,.7)*uGain,1.);}',
  })));
  shafts.name = 'rais'; shafts.frustumCulled = false; shafts.renderOrder = 1001;
  onShaderFailure('rais', () => { shafts.visible = false; });
  for (const m of keep) { m.matrixAutoUpdate = false; m.frustumCulled = m.name === 'recif-dome'; }

  return { group, dispose() { group.removeFromParent(); for (const m of keep) { m.geometry.dispose(); m.material.dispose(); } } };
}
