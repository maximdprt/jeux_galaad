// Encre épaisse : bras de liquide, boule trouée, fantôme, et une petite file d'événements dans le temps.
// Sert aux éliminations et aux compétences, en jeu comme dans l'atelier (atelier-vfx.html).
import * as THREE from 'three';
import { Arche } from './arche.js';
import { Batch } from './water.js';
import { onShaderFailure } from '../render/shaderGuard.js';

const JETS = 110, J = 18; // x y z  vx vy vz  g âge durée taille  r g b  sol longueur - - -
const BOULES = 8, FANTOMES = 12, MAILLONS = 6;
const UP = new THREE.Vector3(0, 1, 0);
const rnd = Math.random;
const _c = new THREE.Color(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
export const BLANC = [1, 1, 1];
export const rgb = (h) => { _c.set(h); return [_c.r, _c.g, _c.b]; };

const BOULE_V = `uniform float uT,uBosse;varying vec3 vN,vL,vV;
void main(){vec3 n=normalize(position);float w=sin(n.x*7.+uT*9.)*sin(n.y*8.-uT*7.)*sin(n.z*6.+uT*5.);
 vec3 p=position*(1.+w*uBosse);vL=n;vN=normalize(normalMatrix*(n-w*uBosse*n.zxy));vec4 mv=modelViewMatrix*vec4(p,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`;
// Les trous naissent en cellules et s'élargissent : la nappe se déchire comme de la peinture épaisse.
const BOULE_F = `//@boule
uniform vec3 uC;uniform float uTrou,uClair;varying vec3 vN,vL,vV;
vec3 h3(vec3 p){p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6)));return fract(sin(p)*43758.5453);}
float cell(vec3 p){vec3 i=floor(p),f=fract(p);float d=1.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(float(x),float(y),float(z)),o=h3(i+g);d=min(d,length(g+o-f)*(.75+.7*o.x));}return d;}
void main(){float c=cell(vL*2.6+3.);if(c<uTrou)discard;
 vec3 n=normalize(gl_FrontFacing?vN:-vN),v=normalize(vV);float f=1.-abs(dot(n,v)),bord=1.-smoothstep(uTrou,uTrou+.1,c);
 vec3 col=mix(uC*1.05+.02,uC*.34,smoothstep(.1,.75,f));
 if(!gl_FrontFacing)col=uC*.3;
 col=mix(col,mix(uC,vec3(1.1),.62),bord*step(.02,uTrou)*.8);
 col=mix(col,vec3(1.25),smoothstep(.93,.97,dot(n,normalize(vec3(-.35,.75,.55)))));
 col=mix(col,vec3(1.3),uClair);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

/** Petit esprit de poulpe, dessiné une fois : corps blanc, joues, tentacules ondulés. */
let dessin;
export function esprit() {
  if (dessin) return dessin;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.lineWidth = 7; x.lineJoin = 'round'; x.strokeStyle = '#ff0000'; x.fillStyle = '#ffffff'; // rouge = remplacé par la couleur du joueur
  // grosse tête ronde, quatre bras qui s'écartent et s'enroulent : un poulpe, pas un drap
  x.lineCap = 'round';
  const bras = [[40, 70, 8, 84, 16, 106], [54, 78, 40, 100, 46, 118], [74, 78, 88, 100, 82, 118], [88, 70, 120, 84, 112, 106]];
  for (const [l, c2] of [[21, '#ff0000'], [10, '#ffffff']]) { x.lineWidth = l; x.strokeStyle = c2; for (const [ax, ay, bx, by, ex, ey] of bras) { x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo(bx, by, ex, ey); x.stroke(); } }
  x.lineWidth = 6; x.strokeStyle = '#ff0000'; x.beginPath(); x.ellipse(64, 46, 41, 37, 0, 0, 7); x.stroke(); x.fill();
  x.lineWidth = 10; x.strokeStyle = '#ffffff'; for (const [ax, ay, bx, by, ex, ey] of bras) { x.beginPath(); x.moveTo(ax, ay - 8); x.quadraticCurveTo(bx, by, (ax + ex + 2 * bx) / 4, (ay + ey + 2 * by) / 4); x.stroke(); }
  x.fillStyle = '#000000'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(64 + s * 16, 48, 6.5, 9, 0, 0, 7); x.fill(); }
  x.lineWidth = 4; x.strokeStyle = '#000000'; x.beginPath(); x.arc(64, 60, 6, .3, 2.84); x.stroke();
  dessin = new THREE.CanvasTexture(c);
  return dessin;
}

export class Encre {
  constructor(scene, fx) {
    this.fx = fx;
    this.scene = scene;
    this.jets = new Float32Array(JETS * J); this.n = 0;
    this.tubes = new Arche(scene, 1500, 8, 2); // les bras sont de vrais filets d'eau, pas des perles
    this.lot = new Batch(scene, new THREE.SphereGeometry(1, 11, 8), JETS * MAILLONS, {}, 0);
    this.lot.near = .13; // une éclaboussure qui passe devant l'œil ne bouche pas l'écran
    const sphere = new THREE.IcosahedronGeometry(1, 12);
    this.boules = Array.from({ length: BOULES }, () => {
      const m = new THREE.Mesh(sphere, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 }, uTrou: { value: 0 }, uClair: { value: 0 }, uBosse: { value: .06 } }, vertexShader: BOULE_V, fragmentShader: BOULE_F }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      return { m, t: 9, vie: 0 };
    });
    onShaderFailure('boule', () => { for (const b of this.boules) b.vie = 0; this.muet = true; });
    this.fantomes = Array.from({ length: FANTOMES }, () => {
      const mat = new THREE.SpriteMaterial({ map: esprit(), transparent: true, depthWrite: false });
      mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'float trait=clamp(diffuseColor.r-diffuseColor.g,0.,1.);diffuseColor.rgb=mix(diffuseColor.ggg,vColorE,trait);').replace('uniform vec3 diffuse;', 'uniform vec3 diffuse;uniform vec3 vColorE;'); s.uniforms.vColorE = mat.userData.c; };
      mat.userData.c = { value: new THREE.Color() };
      const m = new THREE.Sprite(mat); m.visible = false; m.renderOrder = 8; scene.add(m);
      return { m, t: 9, vie: 0, v: new THREE.Vector3(), o: new THREE.Vector3() };
    });
    this.file = []; // { t, fn } : à déclencher plus tard
    this.suites = []; // { t, dur, fn(t, dt, k) } : appelé à chaque image pendant dur
    this.temps = 0;
    /** Peint le sol sous un point ; fourni par le jeu (zones mouillées) ou par l'atelier (toile peinte). */
    this.peindre = null;
  }

  apres(t, fn) { this.file.push({ t, fn }); }
  suite(dur, fn, attente = 0) { const s = { t: -attente, dur, fn }; this.suites.push(s); return s; }

  /** Bras de liquide lancé en cloche ; il s'étire derrière sa tête et s'écrase au niveau `sol`. */
  jet(p, vx, vy, vz, taille, vie, c, sol = -99, g = 15, long = .05) {
    if (this.n >= JETS) return;
    if (c !== BLANC) this.teinte = c; // l'écume blanche peint à la couleur du dernier jet
    this.jets.set([p.x, p.y, p.z, vx, vy, vz, g, 0, vie, taille, c[0], c[1], c[2], sol, long, 0, 0, 0], this.n++ * J);
  }

  boule(p, { r0 = .2, r1 = 1.4, vie = .4, c = BLANC, trou = [0, .9], clair = .0, bosse = .06, plat = 1, y1 = 0, ease = 3 }) {
    if (this.muet) return null;
    const b = this.boules.find((o) => o.t >= o.vie) || this.boules[0];
    Object.assign(b, { t: 0, vie, r0, r1, trou, clair, plat, y1, ease });
    b.m.position.copy(p); b.y = p.y; b.m.rotation.set(rnd() * 6, rnd() * 6, 0);
    b.m.material.uniforms.uC.value.setRGB(...c); b.m.material.uniforms.uBosse.value = bosse;
    return b;
  }

  fantome(p, c, { vie = 1.5, taille = .75, vx = 0, vz = 0, vy = 1.35 } = {}) {
    const f = this.fantomes.find((o) => o.t >= o.vie) || this.fantomes[0];
    f.t = 0; f.vie = vie; f.taille = taille; f.v.set(vx, vy, vz); f.o.copy(p); f.phase = rnd() * 6;
    f.m.material.userData.c.value.setRGB(...c);
  }

  /** Étoile d'impact blanche, d'une ou deux images : le choc. */
  etoile(p, r = 1, c = BLANC, n = 11) {
    for (let i = 0; i < n; i++) {
      const u = 1 - 2 * (i + .5) / n, a = i * 2.4 + rnd() * .5, s = Math.sqrt(1 - u * u);
      this.fx._burst(2, p, _d.set(Math.cos(a) * s, u, Math.sin(a) * s), .13 + rnd() * .05, .13 * r, .02, (.7 + rnd() * .6) * r, c, 1, 2);
    }
    this.fx.sprites.put({ x: p.x, y: p.y, z: p.z, kind: 2, image: 6, tint: c, life: .14, s0: 1.5 * r, s1: 2.6 * r });
  }

  /** Couronne de bras lancés tout autour. */
  gerbe(p, n, vitesse, haut, taille, vie, c, sol, { large = .35, g = 15, decale = 0, long = .05 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = decale + (i + rnd() * .6) / n * Math.PI * 2, k = vitesse * (1 - large / 2 + rnd() * large);
      this.jet(_p.set(p.x + Math.cos(a) * .25, p.y, p.z + Math.sin(a) * .25), Math.cos(a) * k, haut * (.7 + rnd() * .6), Math.sin(a) * k, taille * (.7 + rnd() * .6), vie, c, sol, g, long);
    }
  }

  anneau(p, r0, r1, vie, c, d = UP, attente = 0) { this.fx._burst(0, p, d, vie, r0, r1, 0, c, 1, 0, attente); }
  couronne(p, r0, r1, h, vie, c, attente = 0) { this.fx._burst(1, p, UP, vie, r0, r1, h, c, 1, 0, attente); }
  goutte(x, y, z, vx, vy, vz, vie, taille, g, c) { this.fx._bead(x, y, z, vx, vy, vz, vie, taille, g, c, 1); }

  clear() {
    this.n = 0; this.file.length = this.suites.length = 0;
    for (const b of this.boules) { b.t = 9; b.vie = 0; b.m.visible = false; }
    for (const f of this.fantomes) { f.t = 9; f.vie = 0; f.m.visible = false; }
    this.lot.count = 0; this.lot.flush();
  }

  update(dt) {
    this.temps += dt;
    for (let i = this.file.length - 1; i >= 0; i--) if ((this.file[i].t -= dt) <= 0) { const { fn } = this.file[i]; this.file.splice(i, 1); fn(); }
    for (let i = this.suites.length - 1; i >= 0; i--) {
      const s = this.suites[i]; s.t += dt;
      if (s.t < 0) continue;
      if (s.t >= s.dur) { this.suites.splice(i, 1); s.fn(s.dur, dt, 1); s.fin?.(); continue; }
      s.fn(s.t, dt, s.t / s.dur);
    }
    // bras
    const j = this.jets, lot = this.lot; lot.count = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * J, t = j[o + 7] += dt, vie = j[o + 8], g = j[o + 6], sol = j[o + 13];
      const y = j[o + 1] + j[o + 4] * t - g * t * t / 2, x = j[o] + j[o + 3] * t, z = j[o + 2] + j[o + 5] * t;
      const mort = t >= vie, pose = y < sol + .03;
      if (mort || pose) {
        if (pose) { const c = [j[o + 10], j[o + 11], j[o + 12]], r = j[o + 9]; this.anneau(_p.set(x, sol + .04, z), r, r * 5, .28, c); this.peindre?.(_p, r * 4.2, c[0] + c[1] + c[2] > 2.9 && this.teinte ? this.teinte : c, true); for (let q = 0; q < 3; q++) this.goutte(x, sol + .08, z, (rnd() - .5) * 3, 1.5 + rnd() * 2, (rnd() - .5) * 3, .3, r * .3, 14, c); }
        const last = --this.n * J; if (last !== o) j.copyWithin(o, last, last + J); i--; continue;
      }
      const fin = 1 - Math.max(0, t / vie - .6) / .4, taille = j[o + 9] * fin * Math.min(1, t * 12 + .25), pas = j[o + 14];
      const e = Batch.eye, loin = e ? Math.hypot(x - e.x, y - e.y, z - e.z) : 9, gros = Math.min(taille, loin * .1); // devant l'œil, il s'affine
      const pts = [[x, y, z, gros * 1.25]];
      for (let k = 1; k <= MAILLONS; k++) { const u = t - k * pas; if (u <= 0) break; pts.push([j[o] + j[o + 3] * u, j[o + 1] + j[o + 4] * u - g * u * u / 2, j[o + 2] + j[o + 5] * u, gros * (1 - k * .13)]); }
      if (pts.length > 1 && loin > .5) { this.tubes.trace(pts, [j[o + 10], j[o + 11], j[o + 12]], i * 3.7); if (loin > 1.2) { const s = gros * 1.15, L = Math.hypot(j[o + 3], j[o + 4] - g * t, j[o + 5]) || 1; lot.put(x, y, z, j[o + 3] / L, (j[o + 4] - g * t) / L, j[o + 5] / L, s, s, s * 1.25, j[o + 10], j[o + 11], j[o + 12], 1); } continue; }
      let px = x, py = y, pz = z;
      for (let k = 1; k <= MAILLONS; k++) {
        const u = Math.max(0, t - k * pas), qx = j[o] + j[o + 3] * u, qy = j[o + 1] + j[o + 4] * u - g * u * u / 2, qz = j[o + 2] + j[o + 5] * u;
        const ex = px - qx, ey = py - qy, ez = pz - qz, l = Math.hypot(ex, ey, ez);
        const r = taille * (k === 1 ? 1 : .82 - k * .1);
        if (l > .002 || k === 1) lot.put((px + qx) / 2, (py + qy) / 2, (pz + qz) / 2, l ? ex / l : 0, l ? ey / l : 1, l ? ez / l : 0, r, r, Math.max(r, l * .62 + r * .35), j[o + 10], j[o + 11], j[o + 12], 1);
        if (!u) break;
        px = qx; py = qy; pz = qz;
      }
    }
    lot.flush();
    this.tubes.flush(this.temps);
    for (const b of this.boules) {
      if (b.t >= b.vie) { b.m.visible = false; continue; }
      b.t += dt;
      const k = Math.min(1, b.t / b.vie), e = 1 - Math.pow(1 - k, b.ease), r = b.r0 + (b.r1 - b.r0) * e, u = b.m.material.uniforms;
      b.m.visible = true; b.m.scale.set(r, r * b.plat, r); b.m.position.y = b.y + b.y1 * k;
      u.uT.value = this.temps; u.uTrou.value = b.trou[0] + (b.trou[1] - b.trou[0]) * Math.pow(k, 1.6); u.uClair.value = Math.max(0, b.clair * (1 - k * 4));
    }
    for (const f of this.fantomes) {
      if (f.t >= f.vie) { f.m.visible = false; continue; }
      f.t += dt;
      const k = f.t / f.vie, s = f.taille * Math.min(1, k * 7) * (1 + .08 * Math.sin(f.t * 9));
      f.m.visible = true; f.m.scale.set(s, s, 1); f.m.material.rotation = .18 * Math.sin(f.t * 5 + f.phase); f.m.material.opacity = Math.min(1, (1 - k) * 2.6);
      f.m.position.copy(f.o).addScaledVector(f.v, f.t); f.m.position.x += .12 * Math.sin(f.t * 4 + f.phase);
    }
  }
}
