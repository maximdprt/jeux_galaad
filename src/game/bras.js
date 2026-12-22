import * as THREE from 'three';
import { addRim } from '../render/shaderMods.js';

/*
 * Tentacule de prise en vue FPS : un bras épais qui entre par le bord de l'écran, puis s'enroule autour d'un repère
 * (poignée, garde-main, soupape). La ligne centrale est recalculée à chaque image (Bézier + hélice), le tube et les
 * ventouses en relief la suivent. Aucune allocation dans suivre().
 */

const TAU = Math.PI * 2;
const N_BRAS = 24, N_SPIRE = 44, N = N_BRAS + N_SPIRE, COTES = 18, RANG = COTES + 1;
const ECART = 0.44; // angle des deux rangées de ventouses par rapport au ventre

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _axe = new THREE.Vector3();
const _m = new THREE.Matrix4();

const peaux = new Map();
/** Peau vernie du héros : dos moucheté, ventre plus clair. v = 0 sur le dos, 0,5 sur le ventre. */
function peau(couleur) {
  if (peaux.has(couleur)) return peaux.get(couleur);
  const W = 512, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), t = new THREE.Color(), css = (h, s, l) => '#' + t.set(couleur).offsetHSL(h, s + .12, l - .13).getHexString();
  const d = g.createLinearGradient(0, 0, 0, H);
  for (const [k, v] of [[0, css(0, .05, -.05)], [.2, css(0, .1, 0)], [.36, css(.012, .05, .05)], [.5, css(.03, 0, .13)], [.64, css(.012, .05, .05)], [.8, css(0, .1, 0)], [1, css(0, .05, -.05)]]) d.addColorStop(k, v);
  g.fillStyle = d; g.fillRect(0, 0, W, H);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = css(-.012, .05, -.15);
  for (let i = 0; i < 70; i++) {
    const y = (r() - .5) * H * .5, x = r() * W, q = 1.5 + r() * 5;
    g.globalAlpha = .16 + r() * .26;
    g.beginPath(); g.ellipse(x, (y + H) % H, q * 1.5, q, r() * 3, 0, TAU); g.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
  peaux.set(couleur, map);
  return map;
}

/** Matières partagées par les deux tentacules. */
export function matieresBras(couleur) {
  const verni = { roughness: .3, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: .65 };
  const chair = addRim(new THREE.MeshPhysicalMaterial({ ...verni, map: peau(couleur) }), new THREE.Color(couleur), 2.2, .5);
  const ventouse = new THREE.MeshPhysicalMaterial({ ...verni, roughness: .36, vertexColors: true });
  const m = { chair, ventouse, teindre(c) {
    chair.map = peau(c);
    chair.emissive.set(c); chair.emissiveIntensity = .1; // garde la couleur du héros dans l'ombre bleue de l'arène
    chair.userData.rim.uRimColor.value.set(c).offsetHSL(.02, .05, .12);
    ventouse.color.set(c).offsetHSL(.01, .05, -.04).lerp(_blanc.set('#ffc39a'), .5);
    ventouse.emissive.copy(ventouse.color); ventouse.emissiveIntensity = .06;
  } };
  m.teindre(couleur);
  return m;
}
const _blanc = new THREE.Color();

let coupe;
function geometrieVentouse() {
  if (coupe) return coupe;
  coupe = new THREE.LatheGeometry([[.001, .02], [.4, .06], [.58, .4], [.86, .42], [1.03, .1], [1.05, -.35]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 11);
  const p = coupe.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i)), k = r < .2 ? .34 : r < .5 ? .5 : r < .95 ? 1 : .86;
    col.set([k, k * (r < .5 ? .82 : 1), k * (r < .5 ? .8 : 1)], i * 3);
  }
  coupe.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return coupe;
}

export class Bras {
  /** @param cote +1 bras droit, -1 bras gauche (enroulement en miroir) */
  constructor(mat, cote) {
    this.cote = cote;
    this.groupe = new THREE.Group();
    this.P = []; this.T = []; this.B = [];
    for (let i = 0; i < N; i++) { this.P.push(new THREE.Vector3()); this.T.push(new THREE.Vector3()); this.B.push(new THREE.Vector3(0, 1, 0)); }
    this.R = new Float32Array(N);
    const uv = new Float32Array(N * RANG * 2), index = [];
    for (let i = 0; i < N; i++) for (let k = 0; k < RANG; k++) {
      const v = i * RANG + k;
      uv[v * 2] = i / N_BRAS * .8; uv[v * 2 + 1] = k / COTES;
      if (i < N - 1 && k < COTES) index.push(v, v + 1, v + RANG, v + 1, v + RANG + 1, v + RANG);
    }
    const geo = this.geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(N * RANG * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(N * RANG * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos); geo.setAttribute('normal', this.nor);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(index);
    this.cs = new Float32Array(RANG); this.sn = new Float32Array(RANG);
    for (let k = 0; k < RANG; k++) { this.cs[k] = Math.cos(TAU * k / COTES); this.sn[k] = Math.sin(TAU * k / COTES); }
    this.tube = new THREE.Mesh(geo, mat.chair);
    this.tube.frustumCulled = false;
    // Position des ventouses le long du bras, en indice d'anneau : fixe, pour qu'elles ne glissent jamais sur la peau
    this.places = [];
    for (let i = 3; i < N - 4;) {
      this.places.push(i);
      const r = this._rayon(i, .056, .031, .009), pas = i < N_BRAS ? .55 / N_BRAS : .42 / N_SPIRE;
      i += Math.max(.6, r * .92 / pas);
    }
    this.ventouses = new THREE.InstancedMesh(geometrieVentouse(), mat.ventouse, this.places.length * 2);
    this.ventouses.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ventouses.frustumCulled = false;
    this.groupe.add(this.tube, this.ventouses);
  }

  _rayon(i, r0, r1, r2) {
    if (i < N_BRAS) { const u = i / N_BRAS; return r0 + (r1 - r0) * Math.pow(u, .8); }
    const f = (i - N_BRAS) / (N_SPIRE - 1), r = r1 + (r2 - r1) * Math.pow(f, 1.15);
    return f > .95 ? r * Math.sqrt(Math.max(.03, 1 - ((f - .95) / .05) ** 2)) : r;
  }

  /**
   * @param o.epaule    départ hors écran        @param o.sortie  direction de départ (unitaire)
   * @param o.centre    centre de la prise       @param o.axe     axe de la prise (unitaire)
   * @param o.rayon     rayon de la poignée      @param o.hauteur demi-longueur enroulée
   * @param o.tours, o.serrage (0 relâché, 1 serré), o.presse (0..1 bout sur la détente), o.t horloge
   * @param o.gros, o.moyen, o.fin  rayons du tentacule à l'épaule, à la prise et au bout
   */
  suivre(o) {
    const { P, T, B, R, cote } = this;
    _axe.copy(o.axe);
    // Repère de la prise : e1 vers la droite, e2 vers la caméra
    _e1.set(1, 0, 0).addScaledVector(_axe, -_axe.x).normalize();
    _e2.crossVectors(_e1, _axe);
    const lache = 1 - o.serrage, phi0 = cote > 0 ? .35 : Math.PI - .35;
    for (let j = 0; j < N_SPIRE; j++) {
      const i = N_BRAS + j, f = j / (N_SPIRE - 1), r = R[i] = this._rayon(i, o.gros, o.moyen, o.fin);
      const phi = phi0 - cote * TAU * o.tours * f * (1 - lache * .25);
      const bout = f > .8 ? (f - .8) / .2 : 0;
      // Le bout vit : il se décolle un peu, ondule, et se plaque quand on presse la détente
      const leve = bout * bout * (.016 + .012 * Math.sin(o.t * 2.1 + cote)) * (1 - o.presse) + lache * (.012 + .03 * f);
      const d = o.rayon + r * .98 + leve;
      const h = o.hauteur * (-1 + 2 * Math.pow(f, .9)) + bout * .012 * Math.sin(o.t * 1.7 + 1) * (1 - o.presse) - bout * o.presse * .008;
      const c = Math.cos(phi) * d, s = Math.sin(phi) * d;
      P[i].copy(o.centre).addScaledVector(_e1, c).addScaledVector(_e2, s).addScaledVector(_axe, h);
      B[i].copy(_e1).multiplyScalar(c).addScaledVector(_e2, s).normalize().addScaledVector(_axe, -.85).normalize(); // ventouses vers la poignée et le haut, visibles du joueur
    }
    // Bras : Bézier cubique de l'épaule jusqu'à la tangente d'entrée de l'hélice
    const h0 = P[N_BRAS];
    _a.subVectors(P[N_BRAS + 1], h0).normalize();
    const L = _b.subVectors(h0, o.epaule).length();
    _b.copy(o.epaule).addScaledVector(o.sortie, L * .42);
    _c.copy(h0).addScaledVector(_a, -L * .3);
    for (let i = 0; i < N_BRAS; i++) {
      const u = i / N_BRAS, k = 1 - u;
      P[i].copy(o.epaule).multiplyScalar(k * k * k).addScaledVector(_b, 3 * k * k * u).addScaledVector(_c, 3 * k * u * u).addScaledVector(h0, u * u * u);
      const onde = Math.sin(o.t * 1.4 + u * 4 + cote) * .004 * Math.sin(u * Math.PI);
      P[i].y += onde; P[i].x += onde * .6;
      R[i] = this._rayon(i, o.gros, o.moyen, o.fin);
    }
    for (let i = 0; i < N; i++) T[i].subVectors(P[i < N - 1 ? i + 1 : i], P[i > 0 ? i - 1 : 0]).normalize();
    // Dos vers l'extérieur : les ventouses regardent l'intérieur de l'écran et le joueur
    for (let i = 0; i < N_BRAS; i++) {
      const u = i / N_BRAS, k = u * u * (3 - 2 * u);
      B[i].set(cote * .8, .3, -.6).multiplyScalar(1 - k).addScaledVector(B[N_BRAS], k);
    }
    this._ecrire();
  }

  _ecrire() {
    const { P, T, B, R, cs, sn } = this, pos = this.pos.array, nor = this.nor.array;
    let q = 0;
    for (let i = 0; i < N; i++) {
      const p = P[i], t = T[i], b = B[i], r = R[i];
      b.addScaledVector(t, -b.dot(t)).normalize();
      _a.crossVectors(t, b);
      for (let k = 0; k < RANG; k++) {
        const c = cs[k], s = sn[k];
        const x = b.x * c + _a.x * s, y = b.y * c + _a.y * s, z = b.z * c + _a.z * s;
        pos[q] = p.x + x * r; pos[q + 1] = p.y + y * r; pos[q + 2] = p.z + z * r;
        nor[q] = x; nor[q + 1] = y; nor[q + 2] = z; q += 3;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    let n = 0;
    for (const place of this.places) {
      const i = Math.floor(place), f = place - i, r = R[i] + (R[i + 1] - R[i]) * f;
      _d.lerpVectors(P[i], P[i + 1], f);
      _b.lerpVectors(B[i], B[i + 1], f).normalize();
      _a.crossVectors(T[i], _b).normalize();
      for (const s of COTES_VENTOUSES) {
        const e = r * .43;
        _c.copy(_b).multiplyScalar(-Math.cos(ECART)).addScaledVector(_a, s * Math.sin(ECART)).normalize(); // vers l'extérieur
        _axe.crossVectors(T[i], _c).normalize();
        _e1.crossVectors(_c, _axe);
        _m.makeBasis(_e1.multiplyScalar(e), _e2.copy(_c).multiplyScalar(e), _axe.multiplyScalar(e));
        _m.setPosition(_d.x + _c.x * r * .95, _d.y + _c.y * r * .95, _d.z + _c.z * r * .95);
        this.ventouses.setMatrixAt(n++, _m);
      }
    }
    this.ventouses.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.geo.dispose(); this.ventouses.dispose(); }
}
const COTES_VENTOUSES = [-1, 1];
