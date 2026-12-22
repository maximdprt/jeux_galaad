// Sprites et rubans de l'« Atlas visuel » : départs, traînées et impacts par arme, sillages des
// quinze mouvements, passifs des pilotes. Bassins fixes, trois appels de rendu, mélange alpha normal.
import * as THREE from 'three';
import atlas from './effets.webp';
import { SHOT_TINT } from './palette.js';
import { onShaderFailure } from '../render/shaderGuard.js';

const TW = 2048, TH = 1848;
/** Rang de l'arme dans la texture, et couleurs de la planche 04-Tirs. */
export const ROW = { 0: 0, 1: 1, 2: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, 10: 8 };
/** Formes des passifs : anneau, disque, hexagone, croix de soin, éclair, grand cercle, halo. */
export const ICON = { ring: 0, dot: 1, hex: 2, cross: 3, bolt: 4, circle: 5, glow: 6 };
const HERO = [0xff7418, 0x4df8b7, 0x396aff, 0xbb9cff, 0xff699b];
/** Teinte franche : les pastels de la planche, faits pour un fond sombre, sont resserrés pour rester lisibles en plein jour. */
const deep = (h, k = 1.7) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [c.r, c.g, c.b].map((v) => Math.pow(v / m, k)); };
const heroTint = HERO.map((h) => deep(h));
const shotTint = Object.fromEntries(Object.entries(SHOT_TINT).map(([k, h]) => [k, deep(h)]));
const ONE = [1, 1, 1];

const MAX = 340, STRIDE = 24;
// x y z  dx dy dz  vx vy vz  âge durée retard  taille0 taille1 rapport  mode image nombre  r g b  roulis vrille opacité
const FACE = 0, AXIS = 1, FLAT = 2; // face caméra ; le long de la direction ; plaqué sur la surface

export class Sprites {
  constructor(scene) {
    this.data = new Float32Array(MAX * STRIDE); this.n = 0; this.next = 0;
    this.eye = new THREE.Vector3();
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = ['iPos', 'iDir', 'iUv', 'iTint'].map((name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; });
    g.instanceCount = 0;
    const map = this.map = new THREE.TextureLoader().load(atlas); map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uMap: { value: map } },
      vertexShader: `attribute vec4 iPos,iDir,iUv,iTint;varying vec2 vUv;varying vec4 vTint;varying float vNear,vIcon;
void main(){
 vIcon=step(iUv.y,.012);vec3 c=iPos.xyz,eye=cameraPosition-c;float d=length(eye);eye/=max(d,1e-4);
 float mode=floor(iDir.w/8.+.001),roll=iDir.w-mode*8.;vec3 X,Y;
 if(mode<.5){X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);}
 else if(mode<1.5){X=normalize(iDir.xyz);vec3 s=cross(eye,X);float l=length(s);Y=l>.08?s/l:vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);}
 else{vec3 n=normalize(iDir.xyz);X=normalize(abs(n.y)<.9?vec3(n.z,0.,-n.x):vec3(0.,-n.z,n.y));Y=cross(n,X);}
 float cs=cos(roll),sn=sin(roll);vec2 p=position.xy;if(mode<.5||mode>1.5)p=mat2(cs,sn,-sn,cs)*p;
 float ratio=iUv.z*${TW}./(iUv.w*${TH}.);vec2 size=vec2(iPos.w*max(1.,ratio),iPos.w*max(1.,ratio)/ratio);
 vec3 w=c+X*p.x*size.x+Y*p.y*size.y;if(mode>.5&&mode<1.5)w+=X*size.x*.42;
 vUv=vec2(iUv.x+(position.x+.5)*iUv.z,iUv.y+(position.y+.5)*iUv.w);vTint=iTint;
 vNear=smoothstep(.3,1.1,d);
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `//@sprites
uniform sampler2D uMap;varying vec2 vUv;varying vec4 vTint;varying float vNear,vIcon;
void main(){vec4 t=texture2D(uMap,vUv);float a=t.a*vNear;vec3 col;
if(vIcon>.5){float ink=smoothstep(.45,.85,t.a);col=mix(vTint.rgb*.16,vTint.rgb*1.35+.1,ink);a=mix(a*.9,vNear,ink);}
else{float m=max(t.r,max(t.g,t.b))+1e-4,white=smoothstep(.5,.92,min(t.r,min(t.g,t.b)));col=mix(pow(t.rgb/m,vec3(1.8))*vTint.rgb*1.15,vec3(1.35),white);a=pow(t.a,.62)*vNear;}
a*=vTint.a;if(a<.01)discard;gl_FragColor=vec4(col,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    });
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'sprites';
    scene.add(this.mesh);
    onShaderFailure('sprites', () => { this.mesh.visible = false; });
    this.ribbons = new Ribbons(scene);
  }

  put(o) {
    let i; if (this.n < MAX) i = this.n++; else { i = this.next; this.next = (i + 1) % MAX; }
    const d = this.data, k = i * STRIDE, v = o.dir ?? UP, c = o.tint ?? ONE, m = o.vel;
    d[k] = o.x; d[k + 1] = o.y; d[k + 2] = o.z; d[k + 3] = v.x; d[k + 4] = v.y; d[k + 5] = v.z;
    d[k + 6] = m ? m.x : 0; d[k + 7] = m ? m.y : 0; d[k + 8] = m ? m.z : 0;
    d[k + 9] = 0; d[k + 10] = o.life; d[k + 11] = o.delay ?? 0; d[k + 12] = o.s0; d[k + 13] = o.s1 ?? o.s0; d[k + 14] = o.ease ?? 1;
    d[k + 15] = o.mode ?? FACE; d[k + 16] = o.image; d[k + 17] = o.kind; d[k + 18] = c[0]; d[k + 19] = c[1]; d[k + 20] = c[2];
    d[k + 21] = o.roll ?? 0; d[k + 22] = o.spin ?? 0; d[k + 23] = o.alpha ?? 1;
  }
  clear() { this.n = 0; this.geometry.instanceCount = 0; this.ribbons.clear(); }

  /* ------------------------------------------------ tirs (planches A et C) */
  muzzle(pos, dir, weapon, size) {
    this.put({ x: pos.x, y: pos.y, z: pos.z, dir, mode: AXIS, kind: 0, image: ROW[weapon] ?? 3, life: .15, s0: size * .8, s1: size * 1.15 });
  }
  impact(pos, normal, weapon, size) {
    this.put({ x: pos.x + normal.x * .05, y: pos.y + normal.y * .05, z: pos.z + normal.z * .05, dir: normal, mode: FLAT, kind: 1, image: ROW[weapon] ?? 3, life: .24 + size * .07, s0: size * .75, s1: size * 1.2, roll: Math.random() * 6.28 });
    this.put({ x: pos.x + normal.x * .16, y: pos.y + normal.y * .16, z: pos.z + normal.z * .16, mode: FACE, kind: 1, image: ROW[weapon] ?? 3, life: .19 + size * .05, s0: size * .4, s1: size * .72, roll: Math.random() * 6.28 });
  }
  /** Tête lumineuse d'un projectile (planche B) ; redessinée à chaque image. */
  head(x, y, z, weapon, size) { this.flash(x, y, z, ICON.glow, shotTint[weapon] ?? ONE, size); }
  flash(x, y, z, image, tint, size) {
    const h = this.heads ??= []; h.push(x, y, z, image, tint[0], tint[1], tint[2], size);
  }

  /* --------------------------------------------------- passifs (01-Pilotes/*-B) */
  passive(hero, pos, dir) {
    const tint = heroTint[hero] ?? ONE, R = Math.random, base = R() * 6.28;
    if (hero === 2) for (let i = 0; i < 10; i++) { // Carapace : plaques hexagonales autour du point touché
      const a = base + i * .628, u = i % 2 ? .45 : -.2, q = Math.sqrt(1 - u * u);
      _d.set(Math.cos(a) * q, u, Math.sin(a) * q); if (dir && _d.dot(dir) > .55) continue;
      this.put({ x: pos.x + _d.x * .72, y: pos.y + .1 + _d.y * .72, z: pos.z + _d.z * .72, dir: _d.clone(), vel: _d.clone().multiplyScalar(1.7), mode: FLAT, kind: 2, image: ICON.hex, tint, life: .5, s0: .5, s1: .68, ease: 2 });
    }
    else if (hero === 3) for (let i = 0; i < 3; i++) // Apesanteur : trois anneaux sous le corps
      this.put({ x: pos.x, y: pos.y - .45, z: pos.z, dir: UP, vel: _v.set(0, -.9 - i * .8, 0).clone(), mode: FLAT, kind: 2, image: ICON.circle, tint, life: .5, delay: i * .06, s0: 1.3, s1: 2.5 - i * .3, ease: 2 });
    else if (hero === 1) { // Soin marin : une croix qui monte en spirale
      const a = base, r = .55 + R() * .35; this.put({ x: pos.x + Math.cos(a) * r, y: pos.y - .25 + R() * .4, z: pos.z + Math.sin(a) * r, vel: _v.set(Math.cos(a) * .25, 1.1, Math.sin(a) * .25).clone(), kind: 2, image: ICON.cross, tint, life: .85, s0: .26, s1: .4, ease: 2 });
    } else if (hero === 0) for (let i = 0; i < 9; i++) { // Survolté : éclairs autour du casque, visage dégagé
      const a = base + i * .698, r = .6; this.put({ x: pos.x + Math.cos(a) * r, y: pos.y + .28 + (i % 3) * .14, z: pos.z + Math.sin(a) * r, vel: _v.set(Math.cos(a) * 1.9, .7, Math.sin(a) * 1.9).clone(), kind: 2, image: ICON.bolt, tint, life: .38, delay: (i % 3) * .03, s0: .42, s1: .56, roll: .3 - R() * .6, ease: 2 });
    } else if (hero === 4) for (let i = 0; i < 14; i++) { // Siphon : les gouttes convergent vers le réservoir
      const a = base + i * .449, u = R() * 1.4 - .4, r = 2.1 + R() * .7; _d.set(Math.cos(a) * r, u * 1.2, Math.sin(a) * r);
      this.put({ x: pos.x + _d.x, y: pos.y + _d.y, z: pos.z + _d.z, vel: _d.clone().multiplyScalar(-2.1), dir: _d.clone().normalize(), kind: 2, image: i % 3 ? ICON.dot : ICON.ring, tint, life: .46, delay: (i % 4) * .035, s0: .3, s1: .16, ease: 1 });
    }
  }

  update(dt, eye) {
    this.eye.copy(eye);
    const d = this.data, [P, D, U, T] = this.buf.map((a) => a.array); let out = 0;
    for (let i = 0; i < this.n; i++) {
      const k = i * STRIDE;
      if (d[k + 11] > 0) { d[k + 11] -= dt; continue; }
      if ((d[k + 9] += dt) >= d[k + 10]) { const last = --this.n * STRIDE; if (last !== k) d.copyWithin(k, last, last + STRIDE); i--; continue; }
      const t = d[k + 9] / d[k + 10], go = d[k + 14] === 2 ? (1 - (1 - t) * (1 - t)) * d[k + 10] * .62 : d[k + 9], s = d[k + 12] + (d[k + 13] - d[k + 12]) * (1 - (1 - t) * (1 - t)), kind = d[k + 17], q = out * 4;
      const x = d[k] + d[k + 6] * go, y = d[k + 1] + d[k + 7] * go, z = d[k + 2] + d[k + 8] * go;
      P[q] = x; P[q + 1] = y; P[q + 2] = z; P[q + 3] = kind === 0 ? s : Math.min(s, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * .6);
      D[q] = d[k + 3]; D[q + 1] = d[k + 4]; D[q + 2] = d[k + 5]; D[q + 3] = d[k + 15] * 8 + ((d[k + 21] + d[k + 22] * d[k + 9]) % 6.2832 + 6.2832) % 6.2832;
      const f = Math.min(7, Math.floor(t * 8)); uv(U, q, kind, d[k + 16], f);
      T[q] = d[k + 18]; T[q + 1] = d[k + 19]; T[q + 2] = d[k + 20]; T[q + 3] = d[k + 23] * (kind === 2 ? Math.min(1, t * 9) * (1 - t * t) : 1);
      out++;
    }
    const h = this.heads;
    if (h?.length) { for (let i = 0; i < h.length && out < MAX; i += 8) { const q = out++ * 4; P[q] = h[i]; P[q + 1] = h[i + 1]; P[q + 2] = h[i + 2]; P[q + 3] = Math.min(h[i + 7], Math.hypot(h[i] - eye.x, h[i + 1] - eye.y, h[i + 2] - eye.z) * .3); D[q] = 0; D[q + 1] = 1; D[q + 2] = 0; D[q + 3] = 0; uv(U, q, 2, h[i + 3], 0); T[q] = h[i + 4]; T[q + 1] = h[i + 5]; T[q + 2] = h[i + 6]; T[q + 3] = .95; } h.length = 0; }
    this.geometry.instanceCount = out; this.mesh.visible = out > 0;
    if (out) for (const a of this.buf) { a.clearUpdateRanges(); a.addUpdateRange(0, out * 4); a.needsUpdate = true; }
    this.ribbons.update(dt, eye, this);
  }
}
const UP = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _e = new THREE.Vector3();
function uv(U, q, kind, image, f) {
  let x, y, w, h;
  if (kind === 0) { x = f * 256 + 2; y = image * 120 + 1; w = 252; h = 118; }
  else if (kind === 1) { const k = image * 8 + f; x = k % 16 * 128 + 2; y = 1080 + Math.floor(k / 16) * 128 + 2; w = h = 124; }
  else { x = image * 128 + 2; y = 1720 + 2; w = h = 124; }
  U[q] = x / TW; U[q + 1] = 1 - (y + h) / TH; U[q + 2] = w / TW; U[q + 3] = h / TH;
}

/* ---------------------------------------------------------- rubans */
const TRAILS = 14, POINTS = 22, STRANDS = 5, VERTS = 3200 * 2;
/** Sillages (02-Mouvements, 07-Sillages) : [rayon des brins, torsion par mètre, forme semée, écart entre deux formes]. */
const WAKE = {
  'volt-a': [.34, 2.6, 0, .34], 'volt-b': [.3, 1.9, 1, .3], 'volt-c': [.26, 2.2, 0, .36], 'perle-a': [.36, 1.3, 0, .34], 'perle-b': [.32, 1.6, 0, .3], 'perle-c': [.3, 1.2, 0, .4],
  'atlas-a': [.34, 1.5, 0, .3], 'atlas-b': [.4, 1.2, 0, .32], 'atlas-c': [.3, 1.8, 1, .26], 'nimbus-a': [.36, 1.7, 0, .34], 'nimbus-b': [.34, 2.8, 0, .24], 'nimbus-c': [.42, 1, 0, .42],
  'raja-a': [.3, 1.6, 0, .32], 'raja-b': [.28, 2, 0, .34], 'raja-c': [.34, 1.4, 1, .28],
};
class Ribbons {
  constructor(scene) {
    this.trails = Array.from({ length: TRAILS }, () => ({ owner: null, n: 0, live: false, p: new Float32Array(POINTS * 4), len: 0, tint: ONE, wake: WAKE['volt-a'], drop: 0, seed: 0, fade: 1 }));
    this.streaks = []; this.count = 0; this.verts = 0;
    const g = this.geometry = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3); this.col = new THREE.BufferAttribute(new Float32Array(VERTS * 4), 4); this.side = new THREE.BufferAttribute(new Float32Array(VERTS), 1);
    for (const a of [this.pos, this.col, this.side]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aCol', this.col); g.setAttribute('aSide', this.side);
    const index = new Uint16Array(VERTS / 2 * 6); for (let i = 0; i + 3 < VERTS; i += 2) index.set([i, i + 1, i + 2, i + 1, i + 3, i + 2], i * 3); g.setIndex(new THREE.BufferAttribute(index, 1)); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute vec4 aCol;attribute float aSide;varying vec4 vC;varying float vS;void main(){vC=aCol;vS=aSide;vC.a*=smoothstep(.35,1.3,distance(cameraPosition,position));gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: '//@rubans\nvarying vec4 vC;varying float vS;void main(){float e=1.-vS*vS;bool core=vC.r>5.;vec3 t=vec3(core?vC.r-10.:vC.r,vC.gb);float a=vC.a*smoothstep(0.,.45,e);if(a<.012)discard;gl_FragColor=vec4(core?mix(t*.85,vec3(1.35),smoothstep(.5,.85,e)):mix(t*.3,t*1.3+.04,smoothstep(.25,.7,e)),a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'rubans'; scene.add(this.mesh);
    onShaderFailure('rubans', () => { this.mesh.visible = false; });
  }
  clear() { for (const t of this.trails) { t.live = false; t.n = 0; t.owner = null; } this.streaks.length = 0; this.geometry.setDrawRange(0, 0); }

  /** Appelé à chaque image pour un pilote en mouvement. */
  follow(owner, id, hero, pos) {
    let t = this.trails.find((o) => o.owner === owner && o.live);
    if (!t) {
      t = this.trails.find((o) => !o.n) ?? this.trails.reduce((a, b) => (a.fade < b.fade ? a : b));
      t.owner = owner; t.n = 0; t.len = 0; t.drop = 0; t.live = true; t.fade = 1; t.seed = Math.random() * 6.28; t.tint = heroTint[hero] ?? ONE; t.wake = WAKE[id] ?? WAKE['volt-a'];
    }
    t.seen = true;
    const p = t.p, l = (t.n - 1) * 4, d = t.n ? Math.hypot(pos.x - p[l], pos.y - p[l + 1], pos.z - p[l + 2]) : 9;
    if (d < .16) return; if (t.n && d > 4) { t.n = 0; } // téléportation : on repart à zéro
    if (t.n === POINTS) p.copyWithin(0, 4, POINTS * 4); else t.n++;
    const k = (t.n - 1) * 4; t.len += t.n > 1 ? d : 0; p[k] = pos.x; p[k + 1] = pos.y; p[k + 2] = pos.z; p[k + 3] = t.len;
  }
  /** Traînée d'un projectile : de la tête vers l'arrière. */
  streak(x, y, z, dx, dy, dz, length, width, tint, wave, phase) { this.streaks.push(x, y, z, dx, dy, dz, length, width, tint[0], tint[1], tint[2], wave, phase); }

  _vertex(x, y, z, sx, sy, sz, w, c0, c1, c2, a) {
    if (this.verts + 2 > VERTS) return;
    const P = this.pos.array, C = this.col.array, S = this.side.array;
    for (const s of [-1, 1]) { const i = this.verts++; P[i * 3] = x + sx * w * s; P[i * 3 + 1] = y + sy * w * s; P[i * 3 + 2] = z + sz * w * s; C[i * 4] = c0; C[i * 4 + 1] = c1; C[i * 4 + 2] = c2; C[i * 4 + 3] = a; S[i] = s; }
  }
  /** Sépare deux bandes : le quadrilatère de liaison est transparent et sans largeur. */
  _cut() { if (this.verts < 2) return; const P = this.pos.array, k = (this.verts - 1) * 3; this._vertex(P[k], P[k + 1], P[k + 2], 0, 0, 0, 0, 0, 0, 0, 0); this.pending = true; }
  _start(x, y, z) { this._vertex(x, y, z, 0, 0, 0, 0, 0, 0, 0, 0); }

  update(dt, eye, sprites) {
    this.verts = 0;
    for (const t of this.trails) {
      if (!t.n) continue;
      if (!t.seen && t.live) { // fin du mouvement : l'onde de réception de la dernière vignette
        t.live = false; const k = (t.n - 1) * 4; sprites.put({ x: t.p[k], y: t.p[k + 1], z: t.p[k + 2], kind: 2, image: ICON.circle, tint: t.tint, life: .34, s0: .7, s1: 1.7, ease: 2, alpha: .8 });
      }
      t.seen = false; t.fade -= t.live ? 0 : dt * 2.6;
      if (t.fade <= 0) { t.n = 0; t.owner = null; continue; }
      if (t.n < 2) continue;
      const p = t.p, [R, twist, shape, gap] = t.wake, head = p[(t.n - 1) * 4 + 3], tail = p[3], span = Math.max(.01, head - tail);
      while (t.drop < head) { // bulles semées le long du trajet
        t.drop += gap * (.7 + Math.random() * .6); const k = (t.n - 1) * 4, a = Math.random() * 6.28, r = R * (.7 + Math.random() * .9);
        sprites.put({ x: p[k] + Math.cos(a) * r, y: p[k + 1] + Math.sin(a * 1.7) * r, z: p[k + 2] + Math.sin(a) * r, vel: _v.set(Math.cos(a) * .3, .35, Math.sin(a) * .3).clone(), kind: 2, image: shape, tint: t.tint, life: .45 + Math.random() * .3, s0: .1 + Math.random() * .1, s1: .16 + Math.random() * .14, ease: 2 });
      }
      for (let s = 0; s < STRANDS; s++) {
        const core = s === 0; let first = true;
        for (let i = 0; i < t.n; i++) {
          const k = i * 4, a = Math.max(0, i - 1) * 4, b = Math.min(t.n - 1, i + 1) * 4, u = (p[k + 3] - tail) / span;
          _d.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize();
          _s.crossVectors(_d, UP); if (_s.lengthSq() < .02) _s.set(1, 0, 0); _s.normalize(); _u.crossVectors(_s, _d);
          const ph = t.seed + p[k + 3] * twist + s * 1.571, r = core ? 0 : R * Math.sin(Math.PI * Math.min(1, .12 + u * .84)) * (.75 + .25 * (s % 2));
          const x = p[k] + _s.x * Math.cos(ph) * r + _u.x * Math.sin(ph) * r, y = p[k + 1] + _s.y * Math.cos(ph) * r + _u.y * Math.sin(ph) * r, z = p[k + 2] + _s.z * Math.cos(ph) * r + _u.z * Math.sin(ph) * r;
          _e.set(eye.x - x, eye.y - y, eye.z - z); _w.crossVectors(_d, _e).normalize();
          if (first) { this._start(x, y, z); first = false; }
          const al = Math.min(1, u * 2.2) * t.fade; core ? this._vertex(x, y, z, _w.x, _w.y, _w.z, .12 * (.25 + .75 * u), t.tint[0] + 10, t.tint[1], t.tint[2], al) : this._vertex(x, y, z, _w.x, _w.y, _w.z, .05, t.tint[0], t.tint[1], t.tint[2], al * .85);
        }
        this._cut();
      }
    }
    const q = this.streaks;
    for (let i = 0; i < q.length; i += 13) {
      const [x, y, z, dx, dy, dz, L, W, r, g, b, wave, phase] = q.slice(i, i + 13);
      _d.set(dx, dy, dz); _e.set(eye.x - x, eye.y - y, eye.z - z); _w.crossVectors(_d, _e); if (_w.lengthSq() < 1e-6) continue; _w.normalize();
      const N = wave > .06 ? 9 : 4; this._start(x, y, z);
      for (let k = 0; k <= N; k++) {
        const t = k / N, o = wave ? wave * Math.min(1, t * 3) * (wave > .06 ? (k % 2 ? 1 : -1) * (.6 + .4 * Math.sin(phase + k * 2)) : Math.sin(phase + t * 7)) : 0;
        this._vertex(x - dx * L * t + _w.x * o, y - dy * L * t + _w.y * o, z - dz * L * t + _w.z * o, _w.x, _w.y, _w.z, W * (1 - t * .8), r + 10, g, b, (1 - t) * .95);
      }
      this._cut();
    }
    q.length = 0;
    const n = this.verts; this.geometry.setDrawRange(0, Math.max(0, (n - 2) * 3)); this.mesh.visible = n > 3;
    if (n > 3) { for (const [a, s] of [[this.pos, 3], [this.col, 4], [this.side, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * s); a.needsUpdate = true; } }
  }
}
