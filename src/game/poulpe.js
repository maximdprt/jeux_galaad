// Animation des cinq poulpes : un seul squelette Blender (43 os, 5 par bras), entièrement piloté ici.
// Deux bras avant tiennent l'arme, les six autres marchent sur des appuis réels.
//
// Trois repères : monde, corps (+Y haut, -Z devant, +X droite, origine au centre du collisionneur)
// et rig (unités Blender, +Z devant, origine au sol sous le poulpe).
import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {assets} from './fleet.js';
import {gesteMarteau} from './poissons.js';
import {reference} from './hitbox.js';
import {clamp, damp, lerp, smoothstep} from '../util/math.js';

const NAMES = ['Volt', 'Perle', 'Atlas', 'Nimbus', 'Raja'];
const RIG = .41; // taille d'une unité Blender dans le jeu
const PIVOT = 1.15; // hauteur du centre du manteau dans le rig
const PIVOT_Y = -.55 + PIVOT * RIG;
const FOOT_H = .062; // rayon du bras au point d'appui
const TIP = [.24, .26, .28, .24]; // longueur du dernier os, absente du fichier
const TIP_WRAP = 1.25; // la pointe s'allonge pour faire le tour de la poignée
const TAU = Math.PI * 2;
export const HOLD_SCALE = 1.1;
// Taille de chaque arme dans les bras, par rapport à son modèle : deux petits dauphins, une grosse raie à pompe,
// un espadon plus long que le poulpe, un marteau plus haut que lui.
export const TAILLE = {0: .82, 5: 1.15, 10: 1.12, 1: 1.42, 2: 1.5, 11: 2.6, 12: 2.1, 13: 1.5, 14: 1.5, 15: 1.45};

/* ------------------------------------------------------------ réglages */

// Bras 1 : côté avant, 0 : côté arrière, 2 : arrière. Angle depuis l'avant, rayon au sol, décalage dans le cycle.
const LEGS = {
  1: {a: 1.18, r: .72, off: 0},
  0: {a: 1.94, r: .74, off: .5},
  2: {a: 2.72, r: .68, off: .04},
};
const FRONT_ANGLE = .36;

// Tenue par arme : position de l'arme, recul (m).
const HOLD = {
  0: {x: .473, y: -.12, z: -.50, kick: .06},
  1: {x: .47, y: -.08, z: -.50, kick: .14},
  2: {x: .45, y: -.05, z: -.46, kick: .15},
  5: {x: .36, y: -.09, z: -.52, kick: .042},
  11: {x: .56, y: -.1, z: -.4, kick: .001},
  12: {x: .38, y: .16, z: -.66, kick: .06},
  13: {x: .39, y: -.09, z: -.50, kick: .1},
  14: {x: .36, y: -.09, z: -.50, kick: .1},
  15: {x: .42, y: -.04, z: -.40, kick: .03},
  10: {x: .37, y: -.09, z: -.50, kick: .055},
};
const HOLD_DEFAULT = {x: .37, y: -.07, z: -.46, kick: .04};

// Prises dans le repère de l'arme. axis = axe de la poignée, r = son rayon.
// La position vient de userData.gripRear / gripFront quand l'arme les fournit.
const REAR = {p: [0, -.125, .03], axis: [0, 1, -.28], r: .036};
const FRONT = {
  1: {p: [0, -.02, -.27], axis: [0, 0, 1], r: .075},
  2: {p: [0, -.055, -.19], axis: [0, 0, 1], r: .05},
  5: {p: [0, -.125, -.25], axis: [0, 1, -.1], r: .045},
  10: {p: [0, -.01, -.24], axis: [0, 0, 1], r: .07},
};
const FRONT_DEFAULT = {p: [0, -.02, -.24], axis: [0, 0, 1], r: .06};

/* Poses des techniques et des gestes communs : images clés sur t = 0..1, tout est relatif à la direction du mouvement.
 * lean    penche vers la direction          bank   penche vers sa droite (x side)
 * avance  penche vers le regard             spin   tours complets autour de l'axe perpendiculaire
 * stretch étirement vertical du corps       lift   hauteur ajoutée (m)
 * ball    bras repliés     open  parachute  trail  bras traînés derrière
 * reach   bras lancés devant   down  bras joints dessous   haut  bras lancés vers le haut
 * mur     course sur la paroi du côté side
 * paroi   ventre plaqué au mur, six bras en étoile qui grimpent ventouse après ventouse */
const KEYS = ['lean', 'bank', 'avance', 'spin', 'stretch', 'lift', 'ball', 'open', 'trail', 'reach', 'down', 'haut', 'mur', 'swirl', 'paroi'];
const [LEAN, BANK, AVANCE, SPIN, STRETCH, LIFT, BALL, OPEN, TRAIL, REACH, DOWN, HAUT, MUR, SWIRL, PAROI] = KEYS.map((_, i) => i);
const NK = KEYS.length;
const NEUTRAL = new Float32Array(NK);
NEUTRAL[STRETCH] = 1;

function track(...frames) {
  const data = new Float32Array(frames.length * (NK + 1));
  frames.forEach(([t, pose], i) => {
    data[i * (NK + 1)] = t;
    KEYS.forEach((k, j) => { data[i * (NK + 1) + 1 + j] = pose[k] ?? NEUTRAL[j]; });
  });
  return data;
}
const POSES = {
  demitour: track([0, {stretch: .8, lean: .5, trail: .6}], [.35, {bank: 1.05, lean: .3, stretch: .78, trail: .8}], [.75, {bank: .7, lean: .6, trail: 1, stretch: 1.05}], [1, {lean: .5, trail: .8}]),
  tornade: track([0, {stretch: .74, ball: .4}], [.14, {stretch: .8, open: .8, swirl: .5}], [.5, {stretch: .92, open: 1, swirl: 5, lift: .08}], [.86, {stretch: .96, open: 1, swirl: 9, lift: .04}], [1, {open: .2, swirl: 10}]),
  vague: track([0, {stretch: .74, lean: -.2}], [.4, {stretch: 1.2, haut: .8, lean: .2}], [1, {stretch: .96, reach: .8, lean: .3}]),
  tunnel: track([0, {stretch: .8}], [.35, {stretch: .5, lift: -.25, lean: .5, down: .6}], [1, {stretch: .3, lift: -.55, down: 1}]),
  meteore: track([0, {ball: 1, stretch: .84, lift: .1}], [1, {ball: 1, stretch: .84, lift: .1}]), // le tour lui-même suit la chute (SALTO)
  'meteore:1': track([0, {stretch: .56, open: 1, lift: -.12}], [.5, {stretch: .66, open: .9}], [1, {stretch: .95, open: .3}]),
  rebond: track([0, {stretch: .9, open: .4}], [.26, {stretch: 1.08, open: .8, lift: .5}], [.5, {stretch: .56, open: 1, lift: .06}], [.74, {stretch: 1.05, open: .8, lift: .4}], [1, {}]),
  propulsion: track([0, {stretch: .9, ball: .3}], [.08, {lean: .55, trail: 1, stretch: 1.12}], [1, {lean: .55, trail: 1, stretch: 1.12}]),
  ventouses: track([0, {haut: .6, stretch: 1.1}], [.05, {haut: 1, stretch: .9, spin: .5, lift: .04}], [1, {haut: 1, stretch: .9, spin: .5, lift: .04}]),
  // Gestes communs, tenus aussi longtemps que la touche.
  surf: track([0, {lean: .42, trail: .85, stretch: .92, lift: -.03}], [1, {lean: .42, trail: .85, stretch: .92, lift: -.03}]),
  climb: track([0, {paroi: 1, stretch: .84}], [1, {paroi: 1, stretch: .84}]),
  // Mouvements proposés dans l'atelier (atelier-vfx.html).
  roulade: track([0, {stretch: .8, ball: .6}], [.15, {ball: 1, stretch: .78, spin: .12, lift: -.1}], [.85, {ball: 1, stretch: .78, spin: .95, lift: -.1}], [1, {spin: 1, stretch: .9}]),
  // Capacités d'arme.
  encre: track([0, {stretch: .7, ball: .5}], [.18, {lean: 1.15, trail: 1, stretch: 1.4}], [.75, {lean: .9, trail: 1, stretch: 1.25}], [1, {lean: .2, open: .7, stretch: .9}]),
  sonar: track([0, {stretch: .7, ball: .4}], [.3, {stretch: 1.28, open: 1, haut: .5}], [1, {stretch: 1}]),
  gorgee: track([0, {stretch: 1.1}], [.3, {stretch: .6, ball: .3, open: .6}], [.7, {stretch: 1.26, open: .4}], [1, {stretch: 1}]),
  plane: track([0, {stretch: .9, open: .4}], [.05, {stretch: .7, open: 1, lean: .5, trail: .25}], [1, {stretch: .7, open: 1, lean: .5, trail: .25}]),
  portail: track([0, {stretch: .72, open: .5}], [.12, {stretch: 1.3, haut: 1, lift: .2}], [.42, {stretch: 1.25, haut: 1, lift: -1.15}], [1, {stretch: 1, haut: 1, lift: -1.3}]),
  'portail:1': track([0, {stretch: 1.2, haut: 1, lift: -1.3}], [.5, {stretch: 1.3, haut: 1, lift: -1.2}], [.72, {stretch: 1.42, trail: 1, lift: .55}], [.86, {stretch: 1.05, open: 1, lift: .3}], [1, {stretch: .8, open: .6}]),
  grenade: track([0, {avance: .5, stretch: .86}], [.4, {avance: -.75, stretch: 1.16, reach: 1}], [1, {avance: -.2, reach: .4}]),
  houle: track([0, {stretch: .7, avance: .4, haut: .3}], [.35, {stretch: 1.28, haut: 1}], [.7, {stretch: .82, avance: -.7, reach: 1}], [1, {reach: .4}]),
  bouclier: track([0, {stretch: .72, ball: .8}], [.5, {stretch: 1.2, open: 1, lift: .1}], [1, {stretch: 1}]),
  jet: track([0, {avance: .45, stretch: .84}], [.2, {avance: .7, stretch: .92}], [.8, {avance: .6, stretch: .95}], [1, {avance: .1}]),
  salto: track([0, {stretch: .7}], [.18, {stretch: 1.25, trail: .6}], [.4, {ball: 1, spin: .25}], [.85, {ball: 1, spin: 1}], [1, {spin: 1, open: .8}]),
  ruee: track([0, {stretch: .7, lean: -.3}], [.2, {lean: 1.1, trail: 1, stretch: 1.25}], [1, {lean: 1, trail: 1, stretch: 1.1}]),
  charge: track([0, {stretch: .95}], [1, {stretch: .52, ball: .7, lift: -.12}]),
  incante: track([0, {stretch: .8}], [.35, {haut: .9, stretch: 1.18}], [1, {haut: .6, stretch: 1.04}]),
};
const KO_POSE = track([0, {}], [.17, {open: .7, stretch: 1.16, lift: .06}], [.375, {ball: .8, stretch: .82}], [.6, {ball: 1, stretch: .72}], [.667, {ball: 1, stretch: 1.12}], [1, {ball: 1}]);
export const KO_BURST = .1, KO_END = .34; // le choc, puis tout éclate : pas d'attente entre le coup et l'encre
const SPAWN_TIME = .34, SALTO = .3; // durée minimale du salto du météore : une chute courte le finit dans la réception

/* ------------------------------------------------------------ outils sans allocation */

const V = () => new T.Vector3();
const _p1 = V(), _p2 = V(), _t = V(), _u = V(), _h = V(), _s = V(), _c1 = V(), _c2 = V(), _foot = V(), _foot2 = V(), _ov = V(), _x = V(), _y = V(), _z = V();
const _far = V(), _flank = V(), _axis = V(), _c = V(), _root = V(), _tan = V();
const P = [V(), V(), V(), V()], D = [V(), V(), V(), V(), V()], N = [V(), V(), V(), V(), V()];
const _m = new T.Matrix4(), _m2 = new T.Matrix4();
const _q = new T.Quaternion(), _q2 = new T.Quaternion(), _tilt = new T.Quaternion(), _spin = new T.Quaternion(), _turn = new T.Quaternion(), _inv = new T.Quaternion();
const Q = [0, 1, 2, 3, 4].map(() => new T.Quaternion());
const _e = new T.Euler();
const IDENTITY = new T.Quaternion(), HALF_TURN = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
const X_AXIS = new T.Vector3(1, 0, 0), UP = new T.Vector3(0, 1, 0);
const _want = new Float32Array(NK);

const frac = v => v - Math.floor(v);
const dir_x = o => -o.dir.z, dir_z = o => o.dir.x; // axe horizontal du mur, repère corps

/** Base orthonormée (direction, normale projetée) sous forme de quaternion. */
function frame(out, dir, normal) {
  _x.copy(dir).normalize();
  _y.copy(normal).addScaledVector(_x, -normal.dot(_x));
  if (_y.lengthSq() < 1e-5) _y.set(_x.z, _x.x, _x.y).addScaledVector(_x, -(_x.z * _x.x + _x.x * _x.y + _x.y * _x.z));
  _y.normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

function sample(data, t, out) {
  const stride = NK + 1, n = data.length / stride;
  let i = 0;
  while (i < n - 2 && t > data[(i + 1) * stride]) i++;
  const a = i * stride, b = a + stride;
  const k = smoothstep(data[a], data[b], t);
  for (let j = 0; j < NK; j++) out[j] = lerp(data[a + 1 + j], data[b + 1 + j], k);
  // la rotation complète reste régulière : un adoucissement par segment la ferait hoqueter
  out[SPIN] = lerp(data[a + 1 + SPIN], data[b + 1 + SPIN], clamp((t - data[a]) / (data[b] - data[a]), 0, 1));
}

/** Matrice d'un repère d'arme, relative à l'arme (il peut être rangé dans un sous-groupe animé). */
export function relativeMatrix(o, top, out) {
  out.identity();
  for (; o && o !== top; o = o.parent) { o.updateMatrix(); out.premultiply(o.matrix); }
  return out;
}

/* ------------------------------------------------------------ tête */

const COU = [.72, 1.28]; // hauteur du cou dans le rig : en dessous, la peau suit le corps ; au-dessus, la tête
/**
 * Le squelette Blender n'a qu'un os pour le corps et la tête. On ajoute ici l'os « Tete », au niveau du cou, et on lui
 * confie la peau, le visage et les accessoires du haut : la tête bouge alors toute seule, avec un fondu au cou.
 */
function poserTete(scene, detail) {
  if (scene.userData.tete) return;
  scene.userData.tete = true;
  scene.updateMatrixWorld(true);
  let corps = null; const regards = [], peaux = [];
  scene.traverse(o => { if (o.isBone && o.name === 'Corps') corps = o; else if (o.isBone && o.name.startsWith('Regard')) regards.push(o); else if (o.isSkinnedMesh) peaux.push(o); });
  if (!corps || !peaux.length) return;
  const tete = new T.Bone(); tete.name = 'Tete';
  const cou = corps.worldToLocal(new T.Vector3(0, (COU[0] + COU[1]) / 2, 0).applyMatrix4(scene.matrixWorld));
  corps.add(tete); tete.position.copy(cou); tete.updateMatrixWorld(true);
  for (const r of regards) tete.attach(r);
  const squelettes = new Map();
  const etend = (sk) => {
    if (squelettes.has(sk)) return squelettes.get(sk);
    const i = sk.bones.indexOf(corps), inverse = tete.matrixWorld.clone().invert().multiply(corps.matrixWorld).multiply(sk.boneInverses[i]);
    const neuf = new T.Skeleton([...sk.bones, tete], [...sk.boneInverses.map(m => m.clone()), inverse]);
    squelettes.set(sk, neuf);
    return neuf;
  };
  const inv = scene.matrixWorld.clone().invert(), M = new T.Matrix4(), v = new T.Vector3();
  const repeint = (o, sk) => { // part de l'os « Corps » confiée à la tête, selon la hauteur
    const g = o.geometry; if (g.userData.tete) return; g.userData.tete = true;
    const P = g.attributes.position, J = g.attributes.skinIndex, W = g.attributes.skinWeight, c = sk.bones.findIndex(b => b.name === 'Corps'), n = sk.bones.length;
    const j = new Uint16Array(P.count * 4), w = new Float32Array(P.count * 4);
    M.copy(inv).multiply(sk.bones[c].matrixWorld).multiply(sk.boneInverses[c]).multiply(o.bindMatrix);
    for (let i = 0; i < P.count; i++) {
      const at = [J.getX(i), J.getY(i), J.getZ(i), J.getW(i)], p = [W.getX(i), W.getY(i), W.getZ(i), W.getW(i)];
      const k = smoothstep(COU[0], COU[1], v.fromBufferAttribute(P, i).applyMatrix4(M).y);
      for (let s = 0; s < 4; s++) if (at[s] === c && p[s] > 0 && k > 0) {
        const part = p[s] * k; p[s] -= part;
        let libre = -1; for (let q = 0; q < 4; q++) if (q !== s && (libre < 0 || p[q] < p[libre])) libre = q;
        if (p[s] < p[libre]) { p[libre] += 0; libre = s; }
        at[libre] = n; p[libre] = part + (libre === s ? p[s] : 0);
        break;
      }
      const t = p[0] + p[1] + p[2] + p[3] || 1;
      for (let s = 0; s < 4; s++) { j[i * 4 + s] = at[s]; w[i * 4 + s] = p[s] / t; }
    }
    g.setAttribute('skinIndex', new T.BufferAttribute(j, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(w, 4));
  };
  detail?.updateMatrixWorld(true);
  detail?.traverse(o => { if (o.isSkinnedMesh) repeint(o, o.skeleton); });
  for (const o of peaux) { const sk = o.skeleton; repeint(o, sk); o.bind(etend(sk), o.bindMatrix); }
  scene.userData.mesures = mesurer(scene, peaux.find(o => o.material.name === 'Peau humide'), corps, tete);
}

/** Tailles réelles de l'animal, lues sur sa peau au repos : crâne, bas du corps, épaisseur des bras à chaque os. */
function mesurer(scene, peau, corps, tete) {
  const g = peau.geometry, P = g.attributes.position, J = g.attributes.skinIndex, W = g.attributes.skinWeight, sk = peau.skeleton, v = new T.Vector3(), M = new T.Matrix4();
  const rang = sk.bones.map(b => b.name.match(/^Bras\.?([LR])(\d)\.?(\d)$/)), lots = {tete: [], corps: []}, bras = [[], [], [], [], []];
  const iC = sk.bones.indexOf(corps), iT = sk.bones.indexOf(tete), inv = {corps: corps.matrixWorld.clone().invert(), tete: tete.matrixWorld.clone().invert()};
  M.copy(sk.bones[iC].matrixWorld).multiply(sk.boneInverses[iC]).multiply(peau.bindMatrix);
  const a = new T.Vector3(), b = new T.Vector3();
  let bout = .2;
  for (let i = 0; i < P.count; i++) {
    let s = 0; for (let q = 1; q < 4; q++) if (W.getComponent(i, q) > W.getComponent(i, s)) s = q;
    const os = J.getComponent(i, s); v.fromBufferAttribute(P, i).applyMatrix4(M);
    if (os === iT) lots.tete.push(v.clone().applyMatrix4(inv.tete)); else if (os === iC) lots.corps.push(v.clone().applyMatrix4(inv.corps));
    else if (rang[os]) {
      const j = +rang[os][3], o = sk.bones[os], fin = o.children.find(x => x.isBone);
      a.setFromMatrixPosition(o.matrixWorld);
      if (fin) b.setFromMatrixPosition(fin.matrixWorld); else b.set(0, TIP[+rang[os][2]] ?? .24, 0).applyMatrix4(o.matrixWorld);
      const l = b.sub(a).lengthSq(), k = clamp(v.sub(a).dot(b) / l, 0, 1);
      bras[j].push(v.addScaledVector(b, -k).length());
    }
  }
  const oeuf = l => { // boîte de la peau : l'ellipsoïde qui la remplit
    const c = [], r = [];
    for (const k of ['x', 'y', 'z']) { const t = l.map(p => p[k]).sort((x, y) => x - y), bas = t[0], haut = t[t.length - 1]; c.push((bas + haut) / 2); r.push((haut - bas) / 2); }
    return {c, r};
  };
  const mi = l => { l.sort((x, y) => x - y); return l[Math.floor(l.length * .7)] ?? .1; };
  bout = TIP[0];
  return {tete: oeuf(lots.tete), corps: oeuf(lots.corps), bras: bras.map(mi), bout, cou: tete.getWorldPosition(v).y - scene.position.y, socle: corps.getWorldPosition(v).y - scene.position.y};
}

/* ------------------------------------------------------------ poulpe */

export function swimmer(id) {
  const model = assets.get(NAMES[id]);
  if (model) poserTete(model.scene, assets.get('HD' + NAMES[id])?.scene);
  return model ? new Poulpe(id, model.scene, assets.get('HD' + NAMES[id])?.scene) : null;
}

class Poulpe {
  constructor(id, scene, detailed) {
    this.id = id;
    this.root = clone(scene);
    this.mesures = scene.userData.mesures; // zones de touche (hitbox.js)
    if (this.mesures) reference(this.mesures);
    this.root.updateMatrixWorld(true);
    this._bindMeshes(detailed);
    this._bindBones();
    this.root.quaternion.copy(HALF_TURN);
    this.root.scale.setScalar(RIG);
    this.root.position.y = -.55;

    this.weaponPos = V();
    this.weaponQuat = new T.Quaternion();
    this.kickAmp = .03;
    this.dir = new T.Vector3(0, 0, -1);
    this.velS = V(); this.velSlow = V();
    this.cur = new Float32Array(NEUTRAL);
    this.drop = {pos: V(), vel: V(), spin: 0};
    this.bodyPos = V();
    this.rootInv = new T.Quaternion();
    this.lastFloor = V();
    this.floor = -9;
    this.seed = id * 1.7;
    this.reset();
  }

  _bindMeshes(detailed) {
    const high = new Map();
    detailed?.traverse(o => { if (o.isSkinnedMesh) high.set(o.material.name, o.geometry); });
    this.parts = [];
    this.close = false;
    let skeleton = null;
    this.root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      o.frustumCulled = false;
      // clone() donne un squelette par matériau ; un seul suffit (une texture d'os et un calcul au lieu de cinq).
      if (skeleton) { o.skeleton.dispose(); o.bind(skeleton, o.bindMatrix); } else skeleton = o.skeleton;
      if (o.material.name === 'Peau humide') {
        // Peau propre à chaque poulpe : le flash d'impact ne doit pas éclairer ses voisins.
        const shared = o.material;
        o.material = this.skin = shared.clone();
        o.material.onBeforeCompile = shared.onBeforeCompile;
        o.material.customProgramCacheKey = () => 'poulpe-peau';
      }
      const geometry = high.get(o.material.name);
      if (geometry) this.parts.push({mesh: o, low: o.geometry, high: geometry});
    });
    this.skeleton = skeleton;
  }

  _bindBones() {
    const chains = new Map();
    this.eyes = [];
    let corps = null;
    this.root.traverse(b => {
      if (!b.isBone) return;
      if (b.name === 'Corps') corps = b;
      if (b.name === 'Tete') { this.tete = b; this.cou = b.position.clone(); }
      if (b.name.startsWith('Regard')) this.eyes.push({bone: b, base: b.scale.clone()});
      const m = b.name.match(/^Bras\.?([LR])(\d)\.?(\d)$/);
      if (!m) return;
      const key = m[1] + m[2];
      if (!chains.has(key)) chains.set(key, {side: m[1] === 'L' ? -1 : 1, arm: +m[2], bones: []});
      chains.get(key).bones[+m[3]] = b;
    });
    this.arms = [];
    this.legs = [];
    this.corps = corps; this.chaines = [...chains.values()];
    this.corpsInv = corps.getWorldQuaternion(new T.Quaternion()).invert();
    for (const c of chains.values()) {
      const at = c.bones.map(b => b.getWorldPosition(V()));
      c.base = at[0].clone();
      c.len = [0, 1, 2, 3].map(i => at[i].distanceTo(at[i + 1]));
      c.total = c.len[0] + c.len[1] + c.len[2];
      c.rest = c.bones.map(b => b.position.clone());
      // Passage de la base (direction, ventouses) à l'orientation de l'os, mesuré sur la pose de repos.
      c.offset = c.bones.map((b, i) => {
        const q = b.getWorldQuaternion(new T.Quaternion());
        const dir = i < 4 ? at[i + 1].clone().sub(at[i]) : new T.Vector3(0, 1, 0).applyQuaternion(q);
        return frame(new T.Quaternion(), dir, new T.Vector3(0, i < 3 ? -.66 : -.1, 1)).invert().multiply(q);
      });
      c.tip = TIP[c.arm];
      c.restCurl = c.bones[4].quaternion.clone();
      const spec = LEGS[c.arm];
      const angle = spec ? spec.a : FRONT_ANGLE;
      c.ax = c.side * Math.sin(angle); c.az = -Math.cos(angle);
      c.bones.forEach((bone, joint) => this.arms.push({bone, side: c.side, arm: c.arm, joint}));
      if (c.arm === 3) { if (c.side > 0) this.rear = c; else this.front = c; continue; }
      c.home = spec.r;
      c.phaseOff = frac(spec.off + (c.side > 0 ? .5 : 0));
      c.group = c.phaseOff >= .4 && c.phaseOff < .9 ? 1 : 0;
      c.foot = V(); c.from = V(); c.prev = V(); c.lag = V();
      this.legs.push(c);
    }
    this.holders = [this.rear, this.front];
    for (const c of this.holders) { c.prev = V(); c.lag = V(); }
  }

  setDistance(d) {
    const next = d < (this.close ? 14 : 11);
    if (next === this.close) return;
    this.close = next;
    for (const p of this.parts) p.mesh.geometry = next ? p.high : p.low;
  }

  reset() {
    this.time = this.seed;
    this.phase = 0;
    this.airT = 0;
    this.squash = 1; this.squashV = 0;
    this.kick = 0; this.kickV = 0; this.absorb = 0;
    this.shot = 0;
    this.flinch = 0;
    this.th = new Float32Array(10); // tête : tangage, lacet, roulis, hauteur, taille, puis leurs vitesses
    this.yaw = null; this.oeillade = 0; this.oeilladeT = 1.5 + this.id * .7;
    this.hook = 0; this.aim = 0; this.charge = 0;
    this.blinkIn = 1 + this.id * .6;
    this.grounded = true;
    this.fallV = 0;
    this.spin = 0;
    this.koT = -1; this.spawnT = SPAWN_TIME;
    this.wallPhase = 0;
    this.grip = 1; // 1 : bras avant sur l'arme, 0 : lâchée
    this.fresh = true;
    this.cur.set(NEUTRAL);
    this.velS.set(0, 0, 0); this.velSlow.set(0, 0, 0);
    this.dir.set(0, 0, -1);
  }

  spawn() { this.reset(); this.spawnT = 0; }
  die(dir) {
    this.koT = 0;
    this.koX = dir ? dir.x : 0; this.koZ = dir ? dir.z : 1;
    this.drop.pos.set(0, 0, 0); this.drop.vel.set(.5, 1.7, -.7); this.drop.spin = 0;
  }
  fire(type) {
    const a = this.kickAmp = (HOLD[type] || HOLD_DEFAULT).kick;
    // Vitesse visée et non ajoutée : une rafale ne pousse jamais l'arme plus loin qu'un tir isolé.
    this.kickV = Math.max(this.kickV, a * 63 * (1 - .6 * clamp(this.kick / a, 0, 1)));
    this.shot = 1;
  }
  hit() { this.flinch = 1; this.squashV -= 1.6; this.th[5] -= 7; this.th[7] += (this.time * 13 % 2 > 1 ? 1 : -1) * 6; }

  /** Pose de présentation (galerie, icônes) : repos, sans arme. */
  animate(dt) {
    REST.dt = dt;
    this.update(dt, REST);
  }

  /**
   * @param e { pos, quat (corps -> monde), vel (repère corps), grounded, groundY, slopeX, slopeZ, pitch,
   *   weapon, type, move, glide ('surf' | 'climb' | null), wall, hook (Vector3 repère corps ou null), hooking, charge, aiming }
   */
  update(dt, e) {
    dt = Math.min(dt, .1);
    this.time += dt;
    this._springs(dt, e);
    this._pose(dt, e);
    this._place(e);
    this._legs(dt, e);
    this._hands(dt, e);
    this._tete(dt, e);
    this._face(dt);
    this.fresh = false;
  }

  /* ---------------------------------------------------------- ressorts */

  _springs(dt, e) {
    const v = e.vel;
    if (this.fresh) { this.velS.copy(v); this.velSlow.copy(v); this.grounded = e.grounded; }
    this.velS.lerp(v, damp(16, dt));
    this.velSlow.lerp(v, damp(5, dt));

    if (e.grounded !== this.grounded) {
      if (e.grounded) this.squashV -= clamp(this.fallV * .42, 1.2, 5.2);
      else if (v.y > 2) this.squashV += 3.4; // l'impulsion se lit sur le corps, sans retarder la commande
      this.grounded = e.grounded;
      this.airT = 0;
    }
    if (!e.grounded) { this.airT += dt; this.fallV = Math.max(0, -v.y); }

    const steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.kickV += (-1190 * this.kick - 34 * this.kickV) * h; // sommet à 35 ms, amorti à 145 ms
      this.kick += this.kickV * h;
      this.squashV += ((1 - this.squash) * 230 - this.squashV * 15) * h;
      this.squash += this.squashV * h;
    }
    this.absorb += (this.kick - this.absorb) * damp(30, dt);
    this.shot = Math.max(0, this.shot - dt * 8);
    this.flinch = Math.max(0, this.flinch - dt * 6);
    this.hook += ((e.hooking ? 1 : 0) - this.hook) * damp(14, dt);
    this.aim += ((e.aiming ? 1 : 0) - this.aim) * damp(18, dt);
    this.swing = e.type === 11 ? e.charge : 0; // le marteau joue son geste, il ne se « charge » pas
    this.charge += ((e.type === 11 ? 0 : e.charge) - this.charge) * damp(20, dt);
  }

  /* ---------------------------------------------------------- pose du corps */

  _pose(dt, e) {
    const cur = this.cur, mv = e.move;
    const own = mv && mv.id ? (mv.phase === 1 && POSES[mv.id + ':1']) || POSES[mv.id] : null;
    const poses = own ?? (e.glide && this.hook < .5 ? POSES[e.glide] : null);
    let rate = 13;
    this.moving = !!poses && this.koT < 0;
    if (!own || mv.id !== 'meteore') this.salto = 0;
    if (this.koT >= 0) {
      this.koT += dt;
      sample(KO_POSE, this.koT / KO_END, _want);
      rate = 40;
    } else if (poses) {
      sample(poses, own ? clamp(mv.t, 0, 1) : 0, _want);
      if (own) _t.copy(mv.dir); else if (e.wall) _t.copy(e.wall).negate(); else _t.copy(e.vel).applyQuaternion(e.quat).setY(0);
      _t.applyQuaternion(_inv.copy(e.quat).invert()).setY(0);
      if (_t.lengthSq() > .01) this.dir.copy(_t.normalize());
      const side = own ? mv.side || 1 : 1;
      _want[BANK] *= side;
      this.side = side;
      this.spin = _want[SPIN];
      if (own && mv.id === 'meteore') {
        if (!this.salto) this.salto = 1e-3;
        this.salto = Math.min(mv.phase ? 1 : Math.max(this.salto, .15 + .8 * (mv.chute ?? 1)), this.salto + dt / SALTO);
        this.spin = this.salto >= 1 ? 0 : this.salto;
        const fini = smoothstep(.72, 1, this.salto); // roulé jusqu'au bout du tour, puis écrasé, bras ouverts
        _want[BALL] = lerp(1, _want[BALL], fini); _want[OPEN] *= fini; _want[STRETCH] = lerp(.84, _want[STRETCH], fini);
        if (e.look) { _t.copy(e.look).applyQuaternion(_inv).setY(0); if (_t.lengthSq() > .01) this.dir.copy(_t.normalize()); }
      }
      rate = own ? 45 : 16;
    } else {
      _want.set(NEUTRAL);
      if (!e.grounded) {
        // Montée : bras repliés après la détente. Descente : parachute ouvert avant la réception.
        const vy = e.vel.y;
        _want[BALL] = smoothstep(.05, .13, this.airT) * smoothstep(-1.5, 3, vy) * .85;
        _want[OPEN] = smoothstep(1.5, -5, vy);
        _want[STRETCH] = 1 + .1 * smoothstep(2, 9, vy) - .07 * _want[OPEN];
        rate = 18;
      }
      if (this.hook > .02) {
        _want[BALL] *= 1 - this.hook; _want[OPEN] *= 1 - this.hook;
        _want[TRAIL] = this.hook;
        _want[STRETCH] += .2 * this.hook;
        if (e.hook) this.dir.set(e.hook.x, 0, e.hook.z).normalize();
        else if (Math.hypot(e.vel.x, e.vel.z) > 1) this.dir.set(e.vel.x, 0, e.vel.z).normalize();
        _want[LEAN] = .75 * this.hook;
      }
    }
    if (!this.moving && this.spin > 0) { // roulade interrompue : finir le tour au lieu de se dérouler
      this.spin = this.spin < .02 ? 0 : this.spin + dt * 5;
      if (this.spin >= 1) this.spin = 0;
    }
    if (this.spawnT < SPAWN_TIME) {
      this.spawnT += dt;
      _want[BALL] = 1 - smoothstep(.2, 1, this.spawnT / SPAWN_TIME);
    }
    const k = this.fresh ? 1 : damp(rate, dt);
    for (let j = 0; j < NK; j++) cur[j] += (_want[j] - cur[j]) * k;
  }

  /* ---------------------------------------------------------- racine et arme */

  _place(e) {
    const {cur, velS, velSlow, dir} = this, root = this.root;
    const speed = Math.hypot(velS.x, velS.z);
    const free = 1 - clamp(cur[BALL] + cur[OPEN] + cur[TRAIL] + cur[DOWN], 0, 1);
    this.run = e.grounded ? clamp(speed / 5, 0, 1) * free : 0;

    // Deux foulées par cycle : creux à 12 %, extension à 32 %.
    const beat = frac(this.phase * 2 - .64);
    const wave = beat < .6 ? Math.cos(Math.PI * beat / .6) : -Math.cos(Math.PI * (beat - .6) / .4);
    const breath = Math.sin(this.time * 2.1);
    const height = clamp(this.squash + breath * .014 * (1 - this.run) + wave * .075 * this.run + cur[STRETCH] - 1, .62, 1.45);
    const wide = 1 / Math.sqrt(height);
    let size = 1;
    if (this.spawnT < SPAWN_TIME) {
      const t = clamp(this.spawnT / SPAWN_TIME, 0, 1) - 1;
      size = Math.max(.12, 1 + 2.9 * t * t * t + 1.9 * t * t); // dépasse un peu puis se pose
    }
    if (this.koT >= 0) size = 1 + .22 * smoothstep(0, KO_BURST, this.koT);
    this.size = size;

    // Inclinaison : vecteur horizontal (vers où penche la tête) converti en une seule rotation.
    const acc = .055, vel = .022;
    let lx = (velS.x - velSlow.x) * acc + velS.x * vel, lz = (velS.z - velSlow.z) * acc + velS.z * vel;
    const l = Math.hypot(lx, lz), cap = l > .38 ? .38 / l : 1;
    lx *= cap * free; lz *= cap * free;
    lx += dir.x * cur[LEAN] - dir.z * cur[BANK];
    lz += dir.z * cur[LEAN] + dir.x * cur[BANK] - cur[AVANCE];
    // Attitudes de la planche 01-Pilotes/*-C : cabré à l'impulsion, de trois quarts en vol, tassé et tourné à la réception.
    if (e.grounded) { if (this.aloft > .3) this.settle = .32 * this.airSide; this.airSide = 0; } else if (!this.airSide) this.airSide = velS.x > .8 ? 1 : velS.x < -.8 ? -1 : (this.jumps = (this.jumps || 0) + 1) % 2 ? 1 : -1;
    const seen = Math.min(.1, Math.max(0, this.time - (this.poseAt ?? this.time))); this.poseAt = this.time;
    this.aloft = (this.aloft || 0) + ((e.grounded ? 0 : 1) - (this.aloft || 0)) * (1 - Math.exp(-seen * 11));
    this.settle = (this.settle || 0) * Math.exp(-seen * 9);
    const climb = clamp(velS.y / 7, -1, 1) * this.aloft * free;
    lz += climb > 0 ? climb * .34 : climb * .3;
    lx += (this.airSide || 0) * this.aloft * free * (.1 + .2 * (1 - Math.abs(climb))) + this.settle * free;
    lz += e.pitch * .22 * free + this.absorb * 2.6 + this.flinch * .2;
    lx += Math.sin(this.phase * TAU) * .05 * this.run + this.flinch * .1 * Math.sin(this.time * 50);
    if (cur[PAROI] > .001) { lx = lx * (1 - cur[PAROI]) - dir.x * 1.12 * cur[PAROI]; lz = lz * (1 - cur[PAROI]) - dir.z * 1.12 * cur[PAROI]; }
    if (this.koT >= 0) { const k = .7 * smoothstep(0, .12, this.koT); lx += this.koX * k; lz += this.koZ * k; }
    const angle = Math.hypot(lx, lz);
    _tilt.identity();
    if (angle > 1e-4) _tilt.setFromAxisAngle(_t.set(lz / angle, 0, -lx / angle), angle);
    _spin.identity();
    if (this.spin > 0) _spin.setFromAxisAngle(_t.set(dir.z, 0, -dir.x), this.spin * TAU);

    const bp = this.bodyPos;
    bp.set(0, PIVOT_Y + (height - 1) * .3 + wave * .045 * this.run + cur[LIFT] - (1 - size) * .3, this.absorb * .5);
    if (cur[PAROI] > .001) { // collé au mur : le corps se balance d'un appui à l'autre et respire à l'arrêt
      const k = cur[PAROI], sway = .07 * Math.sin(this.wallPhase * TAU) * k;
      bp.x += dir.x * .17 * k - dir.z * sway; bp.z += dir.z * .17 * k + dir.x * sway; bp.y += .03 * Math.sin(this.time * 2.6) * k;
    }
    if (this.koT >= 0) { const k = .3 * smoothstep(0, .3, this.koT); bp.x += this.koX * k; bp.z += this.koZ * k; bp.y += .12 * smoothstep(0, .1, this.koT); }

    root.quaternion.copy(_spin).multiply(_tilt).multiply(HALF_TURN);
    root.scale.set(RIG * wide * size, RIG * height * size, RIG * wide * size);
    root.position.set(0, -PIVOT, 0).multiply(root.scale).applyQuaternion(root.quaternion).add(bp);
    this.rootInv.copy(root.quaternion).invert();

    this._placeWeapon(e, height);
  }

  _placeWeapon(e, height) {
    const w = e.weapon;
    if (!w) return;
    const hold = HOLD[e.type] || HOLD_DEFAULT, pos = this.weaponPos, bp = this.bodyPos;
    const t = this.time, tremble = this.charge * this.charge * .005;
    pos.set(hold.x * (e.type === 0 ? 1 : 1 - .22 * this.aim) + Math.sin(t * 61) * tremble,
      hold.y - PIVOT_Y + Math.sin(t * 1.7) * .007 + this.aim * .03 + Math.sin(t * 47) * tremble, hold.z + this.aim * .04);
    _q.setFromAxisAngle(X_AXIS, e.pitch * .55);
    pos.applyQuaternion(_q);
    // L'arme suit à moitié l'inclinaison du corps et reste pointée vers le regard.
    pos.applyQuaternion(_q.copy(IDENTITY).slerp(_tilt, .55));
    const wall = this.cur[PAROI];
    this.weaponQuat.setFromAxisAngle(X_AXIS, (e.pitch + this.kick * 1.7) * (1 - wall) + 1.3 * wall); // au mur, l'arme se range le long du corps
    _t.set(0, 0, 1).applyQuaternion(this.weaponQuat);
    pos.addScaledVector(_t, w.userData.marine ? this.kick * .4 : this.kick); // les armes Blender reculent déjà un peu seules
    pos.applyQuaternion(_spin);
    this.weaponQuat.premultiply(_spin);
    pos.multiplyScalar(this.size).add(bp);
    pos.y += (height - 1) * .1 + wall * .3; pos.z += wall * .42;

    let scale = HOLD_SCALE * this.size * (TAILLE[e.type] || 1);
    if (e.type === 11) { // marteau : manche dressé, rangé contre le corps au mur ; le geste balaie de droite à gauche
      const [ly, rz, tx, dx, dz] = gesteMarteau(this.swing || 0);
      this.weaponQuat.multiply(_q.setFromEuler(_e.set(-.5 + tx, ly, -.18 + rz)));
      pos.x += dx; pos.z += dz; pos.y += .06;
    }
    w.position.copy(pos);
    w.quaternion.copy(this.weaponQuat);
    w.scale.setScalar(Math.max(scale, .001));
    w.userData.animate?.(this.lastDt || .016, t, this.charge, clamp(this.kick / this.kickAmp, 0, 1.2));
    w.updateMatrix();
  }

  _dropWeapon(pos) {
    const t = this.koT - .06, d = this.drop;
    pos.x += d.vel.x * t; pos.z += d.vel.z * t;
    pos.y += d.vel.y * t - 9 * t * t;
    this.weaponQuat.multiply(_q.setFromAxisAngle(X_AXIS, -t * 7));
  }

  /* ---------------------------------------------------------- changements de repère */

  _toRig(v) { return v.sub(this.root.position).applyQuaternion(this.rootInv).divide(this.root.scale); }
  _toRigDir(v) { return v.applyQuaternion(this.rootInv).divide(this.root.scale).normalize(); }
  _rootInBody(c, out) { return out.copy(c.base).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position); }

  /* ---------------------------------------------------------- locomotion */

  _legs(dt, e) {
    const {velS, cur} = this;
    this.lastDt = dt;
    const speed = Math.hypot(velS.x, velS.z);
    const dx = speed > .01 ? velS.x / speed : 0, dz = speed > .01 ? velS.z / speed : 0;
    const active = speed > .8;
    // Course d'appui bornée par la longueur des bras : plus vite, l'appui est plus bref et le corps vole entre deux trépieds.
    const stride = Math.min(1, .36 + .075 * speed), duty = lerp(.6, .24, clamp(speed / 8.5, 0, 1));
    if (active && e.grounded) this.phase = frac(this.phase + speed * dt * duty / stride);

    // Hors saut, corde et mouvement, l'appui réel reprend la main d'un coup : pas de pied qui glisse à la réception.
    const posed = !e.grounded || this.moving || this.hook > .3 || this.koT >= 0 || this.spawnT < SPAWN_TIME * .7;
    const override = !posed ? 0 : clamp(cur[BALL] + cur[OPEN] + cur[TRAIL] + cur[REACH] + cur[DOWN] + cur[HAUT] + cur[MUR] + cur[PAROI], 0, 1);
    if (cur[PAROI] > .01) this.wallPhase = frac(this.wallPhase + clamp(e.vel.y, -8, 8) * dt / 1.5 + Math.abs(velS.x * dir_x(this) + velS.z * dir_z(this)) * dt * .3);
    let lifted = 0; // trépieds en l'air au repos : jamais les deux à la fois
    for (const c of this.legs) if (!c.planted) lifted |= 1 << c.group;

    _inv.copy(e.quat).invert();
    // En l'air, le dernier sol connu empêche les bras tendus de traverser la dalle au départ et à l'arrivée.
    if (e.grounded) this.lastFloor.set(0, e.groundY, 0).applyQuaternion(e.quat).add(e.pos);
    this.floor = _t.copy(this.lastFloor).sub(e.pos).applyQuaternion(_inv).y;
    if (this.floor > e.groundY + .05) this.floor = -9;
    for (const c of this.legs) {
      const hx = c.ax * c.home, hz = c.az * c.home;
      if (this.fresh) { c.planted = false; c.s = 1; c.prev.set(hx, e.groundY, hz); c.from.copy(c.prev); c.lag.set(0, 0, 0); }
      const anchored = c.planted && e.grounded === false && this.airT < .07 && cur[BALL] < .3;
      if ((e.grounded || anchored) && override < .6) this._step(c, dt, e, hx, hz, dx, dz, active, stride, duty, lifted, anchored);
      else { c.planted = false; c.late = true; c.s = 0; _foot.set(hx * .85, e.groundY + .1, hz * .85); c.from.copy(c.prev); }

      if (override > 0) {
        this._overrideFoot(c, e, override);
        if (override > .03) { c.planted = false; c.late = true; c.s = 0; }
        _foot.lerp(_ov, override);
      }
      if (!c.planted && !this.fresh) { // rattrapage doux dès que le pied n'est plus un appui
        const k = e.grounded && override < .05 ? 1 : damp(this.moving || this.koT >= 0 ? 34 : 22, dt);
        _foot.sub(c.prev).multiplyScalar(k).add(c.prev);
      }
      _t.subVectors(_foot, c.prev).multiplyScalar(1 / Math.max(dt, .004));
      if (c.planted) _t.set(0, 0, 0);
      c.lag.lerp(_t.clampLength(0, 9), damp(16, dt)); // pointes en retard de 60 ms
      c.prev.copy(_foot);
      if (c.s === 0) c.from.copy(_foot);
      this._solveLeg(c, override);
    }
  }

  /** Pied planté ou en vol, écrit _foot (repère corps). */
  _step(c, dt, e, hx, hz, dx, dz, active, stride, duty, lifted, anchored) {
    const ph = frac(this.phase + c.phaseOff);
    if (c.planted) {
      _foot.copy(c.foot).sub(e.pos).applyQuaternion(_inv);
      const ex = _foot.x - hx, ez = _foot.z - hz, err = Math.hypot(ex, ez);
      this._rootInBody(c, _root);
      const lift = active ? ph >= duty || err > stride * .5 + .2 || _foot.distanceTo(_root) > c.total * RIG * 1.5 : err > .2 && !(lifted & (1 << (1 - c.group)));
      if (!lift || anchored) return;
      c.planted = false;
      c.s = 0;
      c.from.copy(_foot);
    }
    // Décalage de l'appui : devant à la pose, puis il recule sous le corps au fil du cycle.
    const reach = active ? stride * (.5 - (ph < duty ? ph / duty : 0)) : 0;
    if (active) {
      // Un pied levé pendant la phase d'appui (démarrage, demi-tour) rejoint directement le cycle.
      // Le vol se répartit sur ce qu'il reste du cycle : aucun saut, même levé en cours de route.
      const step = Math.hypot(this.velS.x, this.velS.z) * dt * duty / stride;
      c.s = ph >= duty ? Math.min(.999, 1 - (1 - c.s) * (1 - ph) / (1 - ph + step)) : c.s + dt * 12;
    } else c.s += dt / (c.late ? .1 : .17);
    if (c.s >= 1) {
      _foot.x = hx + dx * reach; _foot.z = hz + dz * reach;
      _foot.y = floorAt(e, _foot.x, _foot.z);
      c.planted = true;
      c.late = false;
      c.foot.copy(_foot).applyQuaternion(e.quat).add(e.pos);
      return;
    }
    const k = smoothstep(0, 1, c.s), arc = Math.sin(Math.PI * c.s);
    const tuck = 1 - .22 * arc * (active ? 1 : 0);
    _foot.x = lerp(c.from.x, hx + dx * reach, k) * tuck;
    _foot.z = lerp(c.from.z, hz + dz * reach, k) * tuck;
    _foot.y = lerp(c.from.y, floorAt(e, _foot.x, _foot.z), k) + arc * (active ? .09 + stride * .15 : .09);
  }

  /** Cible des poses aériennes et des mouvements, écrit _ov (repère corps). */
  _overrideFoot(c, e, total) {
    const {cur, dir, bodyPos: bp} = this;
    const swirl = cur[SWIRL], cs = Math.cos(swirl), sn = Math.sin(swirl);
    const ax = c.ax * cs - c.az * sn, az = c.az * cs + c.ax * sn;
    const flap = Math.sin(this.time * 7 + c.arm * 1.3 + c.side) * .05;
    _ov.set(0, 0, 0);
    ovSum = 0;
    add(cur[BALL], ax * .34, -.27, az * .34, true);
    add(cur[OPEN], ax * .98, .1 + flap, az * .98, true);
    add(cur[DOWN], ax * .15, -.86, az * .15, true);
    add(cur[TRAIL], -dir.x * .92 + c.ax * .24, -.08 + flap * 1.6 - .06 * c.arm - .4 * this.hook, -dir.z * .92 + c.az * .24, false);
    const floor = Math.max(e.groundY + FOOT_H - bp.y, -.6);
    add(cur[REACH], dir.x * .8 + c.ax * .3, floor, dir.z * .8 + c.az * .3, false);
    if (c.arm === 2 && this.spin !== .5) add(cur[HAUT], ax * .16, -.85, az * .16, true);
    else add(cur[HAUT], dir.x * .3 + c.ax * .26, .72 + (c.arm === 1 ? .18 : 0), dir.z * .3 + c.az * .26, false);
    if (cur[PAROI] > .001) {
      // Étoile de six ventouses dans le plan du mur : trois plaquées pendant que trois avancent.
      const a = [1.5, .62, 2.45][c.arm], ph = frac(this.wallPhase * 1 + c.phaseOff), on = ph < .58, go = smoothstep(.4, 2, Math.abs(e.vel.y));
      const s = (on ? .5 - ph / .58 : -.5 + smoothstep(.58, 1, ph)) * .5 * go, off = on ? 0 : .2 * Math.sin((ph - .58) / .42 * Math.PI) * go;
      const side = c.side * Math.sin(a) * .74, high = Math.cos(a) * .7 + s, near = .55 - FOOT_H - .17 - off;
      add(cur[PAROI], -dir.z * side + dir.x * near, high, dir.x * side + dir.z * near, false);
    }
    if (cur[MUR] > .001) {
      // Foulée rapide dans le plan de la paroi : même cycle, corps couché.
      const ph = frac(this.time * 2.6 + c.phaseOff), on = ph < .5;
      const s = on ? .5 - ph * 2 : -.5 + smoothstep(.5, 1, ph);
      add(cur[MUR], c.ax * .55 + dir.x * s * .8, -.46 + (on ? 0 : .16 * Math.sin((ph - .5) * TAU)), c.az * .55 + dir.z * s * .8, true);
    }
    _ov.multiplyScalar(1 / (ovSum || 1)).multiplyScalar(this.size).add(bp);
    _ov.y = Math.max(_ov.y, this.floor + FOOT_H);
  }

  _solveLeg(c, override) {
    const {cur} = this;
    this._rootInBody(c, _root);
    // Cap horizontal du bras ; la normale des ventouses reste vers l'avant comme sur le modèle d'origine.
    _h.set(_foot.x - _root.x, 0, _foot.z - _root.z);
    const flat = _h.length();
    _t.set(c.ax, 0, c.az);
    _h.addScaledVector(_t, .18).normalize();
    _s.set(-_h.z * -c.side, 0, _h.x * -c.side);
    const openness = clamp(cur[OPEN] * .8 + cur[TRAIL] + cur[DOWN] + cur[HAUT] + cur[REACH] * .6, 0, 1);
    const sway = Math.sin(this.time * 1.5 + c.arm * 2.1 + c.side), sway2 = Math.sin(this.time * 2.1 + c.arm * 1.4 - c.side * 2);

    // Au sol, la pointe s'enroule sous le bras dans le sens sculpté sur le modèle (l'inverse le froisse) ; en l'air il se déroule.
    _tan.subVectors(_foot, _root).normalize();
    D[3].copy(_h).multiplyScalar(-.9).addScaledVector(UP, .16 + .08 * sway).addScaledVector(_s, .35 + .22 * sway2);
    _t.copy(_tan).multiplyScalar(.95).addScaledVector(_s, .25 * sway2);
    D[3].lerp(_t, openness).addScaledVector(c.lag, -.05).normalize();
    _t.copy(_tan).multiplyScalar(.6).addScaledVector(UP, .55 + .3 * sway).addScaledVector(_s, .4);
    D[4].copy(_t).addScaledVector(c.lag, -.09).normalize();
    this.curl = (1 - openness) * (1 - .4 * clamp(c.lag.length() / 7, 0, 1));

    // Coude : le bras sort du corps, monte puis retombe sur son appui.
    const arch = (1 - openness) * (.16 + .1 * clamp(.8 - flat, 0, .5));
    _c1.copy(_root).addScaledVector(_h, .14 + flat * .38).addScaledVector(UP, arch + .1 * openness * Math.sign(_tan.y || 1) * Math.abs(_tan.y));
    _c2.copy(_foot).addScaledVector(_h, .09 * (1 - openness)).addScaledVector(UP, arch * 1.25).addScaledVector(_tan, -.2 * openness);

    N[0].copy(_s).addScaledVector(UP, -.66);
    N[1].copy(N[0]); N[2].copy(N[0]);
    N[3].copy(_s).addScaledVector(UP, -.1); N[4].copy(N[3]);
    this._solve(c, _foot, 1.3, 1.3, 1.3);
  }

  /* ---------------------------------------------------------- mains */

  _hands(dt, e) {
    const w = e.weapon;
    const released = this.koT >= 0 ? smoothstep(.03, .1, this.koT) : w ? 0 : 1;
    for (const c of this.holders) {
      this._rootInBody(c, _root);
      if (w && released < 1) this._wrap(c, e, w); else { _foot.set(c.side * .3, -.4, -.45); D[3].set(-c.side * .8, .2, .3); D[4].set(0, 1, .2); N[3].set(0, 0, -1); N[4].copy(N[3]); N[2].copy(N[3]); }
      if (released > 0) {
        // Déprise : le bras s'ouvre puis se replie avec les autres.
        this._overrideFoot(c, e, 1);
        _foot.lerp(w ? _ov : _foot, released);
        _t.subVectors(_foot, _root).normalize();
        D[3].lerp(_t, released * .8).normalize();
        D[4].lerp(UP, released * .8).normalize();
      }
      const reach = _foot.distanceTo(_root);
      _c1.copy(_root).addScaledVector(UP, -.05 - .1 * (1 - clamp(reach, 0, 1)));
      _c1.x += c.side * (.17 + .1 * clamp(.8 - reach, 0, .5)); _c1.z -= reach * .3;
      _c2.copy(_foot).addScaledVector(_far, -.16).addScaledVector(UP, -.05);
      N[0].set(0, -1, -.35); N[1].set(-c.side * .5, -.8, -.2);
      this.curl = 0;
      const held = this.koT < 0 && w;
      this._solve(c, _foot, 1.15, held ? c.tipStretch : TIP_WRAP, held ? c.wrapStretch : 1);
    }
  }

  /** Enroule les deux derniers os autour de la poignée : _foot, D[3], D[4], N[2..4] et _far. */
  _wrap(c, e, w) {
    const ud = w.userData, main = c === this.rear;
    const dual = e.type === 0;
    const spec = main || dual ? REAR : FRONT[e.type] || FRONT_DEFAULT;
    let node = main ? ud.gripRear : ud.gripFront;
    if (dual && !main && !(node && relativeMatrix(node, w, _m2).elements[12] < -.3)) node = null;
    _axis.fromArray(spec.axis).normalize();
    if (node) {
      relativeMatrix(node, w, _m2);
      _c.setFromMatrixPosition(_m2);
      _axis.set(0, 1, 0).transformDirection(_m2); // +Y du repère : le long de la poignée
    } else {
      _c.fromArray(spec.p);
      if (dual && !main) _c.x += (ud.second ||= w.children.find(o => o.position.x < -.3) || w).position.x;
    }
    const r = (node?.userData.rayon ?? spec.r) * w.scale.x;
    const level = Math.abs(_axis.z) > .7;
    _c.applyMatrix4(w.matrix);
    _axis.applyQuaternion(w.quaternion);

    // Le bras aborde la poignée par l'extérieur (ou par-dessous pour un garde-main couché) puis passe derrière elle.
    _t.set(level ? c.side * .35 : c.side, level ? -1 : 0, 0).applyQuaternion(_spin);
    _flank.copy(_t).addScaledVector(_axis, -_t.dot(_axis)).normalize();
    _far.crossVectors(_axis, _flank);
    if (_t.subVectors(_c, _root).dot(_far) < 0) _far.negate();

    // Spirale resserrée : le bras s'amincit vers la pointe, son axe se rapproche d'autant de la poignée.
    const k = this.size, r3 = r + .066 * k, r4 = r + .052 * k, r5 = r + .026 * k;
    const start = -.12, mid = start + turn(c.len[3] * RIG * k, r3 + r4), end = mid + turn(c.tip * RIG * TIP_WRAP * k, r4 + r5);
    around(_foot, start, r3, -.012); around(_p1, mid, r4, .012); around(_p2, end, r5, .04);
    D[3].subVectors(_p1, _foot); D[4].subVectors(_p2, _p1);
    // Ventouses vers l'axe de la poignée.
    N[3].addVectors(_foot, _p1).multiplyScalar(-.5).add(_c);
    N[4].addVectors(_p1, _p2).multiplyScalar(-.5).add(_c);
    N[2].copy(_flank).negate();
    // Mi-ventouses vers la poignée, mi-sens d'enroulement sculpté : la pointe épouse la poignée sans se froisser.
    _t.crossVectors(D[3], D[4]).normalize().multiplyScalar(c.side);
    N[3].normalize().multiplyScalar(.75).add(_t); N[4].normalize().multiplyScalar(.75).add(_t);
    // Longueurs exactes dans le rig : l'écrasement du corps ne décolle pas la main.
    this._toRig(_foot2.copy(_foot)); this._toRig(_p1); this._toRig(_p2);
    c.wrapStretch = _p1.distanceTo(_foot2) / c.len[3];
    c.tipStretch = _p2.distanceTo(_p1) / c.tip;
    D[3].normalize(); D[4].normalize();
  }

  /* ---------------------------------------------------------- cinématique inverse */

  /** Courbe guide _root, _c1, _c2, target puis FABRIK sur trois os ; D[3], D[4] orientent la boucle finale. */
  _solve(c, target, tipWide, tipLong, hookScale) {
    P[0].copy(c.base);
    this._toRig(P[3].copy(target));
    this._toRig(_c1); this._toRig(_c2);
    for (let i = 0; i < 5; i++) this._toRigDir(N[i]);
    this._toRigDir(D[3]); this._toRigDir(D[4]);

    bez(P[1], .42); bez(P[2], .74);
    // Un tentacule s'étire et se contracte : la chaîne garde une courbe au lieu de se plier.
    const arc = P[0].distanceTo(P[1]) + P[1].distanceTo(P[2]) + P[2].distanceTo(P[3]);
    const s = clamp(Math.max(arc, P[0].distanceTo(P[3]) * 1.03) / c.total, .72, 1.75);
    const l0 = c.len[0] * s, l1 = c.len[1] * s, l2 = c.len[2] * s;
    _t.copy(P[3]);
    for (let k = 0; k < 7; k++) {
      P[3].copy(_t);
      pull(P[2], P[3], l2); pull(P[1], P[2], l1);
      pull(P[1], P[0], l0); pull(P[2], P[1], l1); pull(P[3], P[2], l2);
    }
    for (let i = 0; i < 3; i++) D[i].subVectors(P[i + 1], P[i]);
    for (let i = 0; i < 5; i++) frame(Q[i], D[i], N[i]).multiply(c.offset[i]);
    if (this.curl > .001) {
      Q[4].slerp(_q2.copy(Q[3]).multiply(c.restCurl), this.curl);
      // La pointe s'ouvre et se referme doucement, chaque bras à son rythme.
      _q2.setFromAxisAngle(X_AXIS, .2 * this.curl * Math.sin(this.time * 2.3 + c.arm * 1.9 + c.side));
      Q[4].multiply(_q2);
    }
    const b = c.bones;
    b[0].quaternion.copy(this.corpsInv).multiply(Q[0]);
    for (let i = 1; i < 5; i++) b[i].quaternion.copy(_q2.copy(Q[i - 1]).invert()).multiply(Q[i]);
    b[1].position.copy(c.rest[1]).multiplyScalar(s);
    b[2].position.copy(c.rest[2]).multiplyScalar(s);
    b[3].position.copy(c.rest[3]).multiplyScalar(s);
    b[4].position.copy(c.rest[4]).multiplyScalar(hookScale);
    b[4].scale.set(tipWide, tipLong, tipWide);
  }

  /* ---------------------------------------------------------- tête */

  /** La tête a sa propre inertie : elle traîne au démarrage, plonge à la réception, encaisse le recul, regarde avant de tourner. */
  _tete(dt, e) {
    const o = this.tete; if (!o) return;
    const {th, cur, velS, velSlow} = this, ax = velS.x - velSlow.x, az = velS.z - velSlow.z;
    _t.set(0, 0, -1).applyQuaternion(e.quat);
    const yaw = Math.atan2(_t.x, _t.z); let tour = this.yaw === null ? 0 : yaw - this.yaw;
    tour = Math.atan2(Math.sin(tour), Math.cos(tour)) / Math.max(dt, .004); this.yaw = yaw;
    if ((this.oeilladeT -= dt) < 0) { const f = frac(Math.sin(this.time * 47.3) * 913); this.oeilladeT = .9 + f * 2.6; this.oeillade = this.oeillade ? 0 : (f - .5) * 1.1; } // un coup d'œil de côté, au repos
    const calme = (1 - this.aim) * (1 - this.run) * (e.grounded ? 1 : 0), pas = this.phase * TAU * 2, roule = cur[BALL];
    // le rig regarde +Z : tangage positif = la tête s'incline vers l'avant
    const but = [
      clamp(-e.pitch * .34 - az * -.05 + this.run * .1 - this.shot * .1 - this.kick * 5.2 + roule * .55 + cur[LEAN] * .16 - (e.grounded ? 0 : clamp(e.vel.y * .035, -.32, .3)) + this.flinch * -.35, -.75, .75),
      clamp(tour * .055, -.5, .5) + this.oeillade * calme,
      clamp(ax * .05, -.3, .3) + Math.sin(this.phase * TAU - .9) * .11 * this.run + Math.sin(this.time * 1.3) * .03 * calme - cur[BANK] * .25,
      (this.squash - 1) * .55 + Math.sin(pas - 1.1) * .055 * this.run + Math.sin(this.time * 2.1 - .8) * .018,
      this.charge * .05 - this.shot * .05,
    ];
    const raide = [210, 150, 190, 260, 420], frein = [15, 15, 13, 13, 24], n = Math.max(1, Math.ceil(dt * 160)), h = dt / n;
    for (let s = 0; s < n; s++) for (let i = 0; i < 5; i++) { th[5 + i] += ((but[i] - th[i]) * raide[i] - th[5 + i] * frein[i]) * h; th[i] += th[5 + i] * h; }
    if (this.koT >= 0) th[0] = lerp(th[0], -.7, smoothstep(0, .1, this.koT));
    o.quaternion.setFromEuler(_e.set(clamp(th[0], -.8, .8), clamp(th[1], -.7, .7), clamp(th[2], -.5, .5), 'YXZ'));
    o.position.set(this.cou.x, this.cou.y + clamp(th[3], -.22, .3), this.cou.z);
    const k = 1 + clamp(th[4], -.1, .12), y = 1 + clamp(th[3] * .5, -.12, .16);
    o.scale.set(k / Math.sqrt(y), k * y, k / Math.sqrt(y));
  }

  /* ---------------------------------------------------------- visage */

  _face(dt) {
    this.blinkIn -= dt;
    let open = 1;
    if (this.blinkIn < 0) {
      open = 1 - Math.sin(clamp(-this.blinkIn / .14, 0, 1) * Math.PI) * .96;
      if (this.blinkIn < -.14) this.blinkIn = 2 + frac(Math.sin(this.time * 91.7) * 437) * 3.5;
    }
    let wide = 1;
    if (this.koT >= 0) wide = open = 1 + .28 * smoothstep(0, .06, this.koT);
    else open *= 1 - .3 * this.flinch - .16 * this.shot - .2 * this.charge;
    for (const eye of this.eyes) eye.bone.scale.set(eye.base.x * wide, eye.base.y * open, eye.base.z);
  }

  /** Flash d'impact, 0..1. */
  /** Repéré au sonar : une silhouette pleine, dessinée seulement là où un mur le cache. */
  reperer(on) {
    if (!on && !this.ombres) return;
    if (!this.ombres) {
      const m = this.matRepere = new T.MeshBasicMaterial({ depthFunc: T.GreaterDepth, depthWrite: false, fog: false });
      this.ombres = this.parts.map(({ mesh }) => { const o = new T.SkinnedMesh(mesh.geometry, m); o.bind(mesh.skeleton, mesh.bindMatrix); o.frustumCulled = false; o.renderOrder = 1; o.matrixAutoUpdate = mesh.matrixAutoUpdate; o.matrix.copy(mesh.matrix); o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale); mesh.parent.add(o); return { o, mesh }; });
    }
    this.matRepere.color.set('#ffd42e'); // jaune soleil : ni l'une ni l'autre des équipes
    for (const { o, mesh } of this.ombres) { o.visible = on; o.geometry = mesh.geometry; mesh.renderOrder = on ? 2 : 0; }
  }

  setFlash(k) { this.skin?.emissive.setScalar(k * .75); if (this.skin) this.skin.emissiveIntensity = 1; }

  dispose() {
    this.root.removeFromParent();
    this.skeleton?.dispose();
    this.skin?.dispose();
  }
}

const floorAt = (e, x, z) => e.groundY + FOOT_H - e.slopeX * x - e.slopeZ * z;

let ovSum = 0;
/** Ajoute une cible pondérée à _ov ; turned : elle tourne avec le corps. */
function add(w, x, y, z, turned) {
  if (w < .001) return;
  _t.set(x, y, z);
  if (turned) _t.applyQuaternion(_tilt).applyQuaternion(_spin);
  _ov.addScaledVector(_t, w);
  ovSum += w;
}

/** Angle parcouru autour de la poignée par un os de longueur l, rayons de départ et d'arrivée sommés. */
const turn = (l, r) => 2 * Math.asin(Math.min(.92, l / r));

/** Point à l'angle a autour de la poignée courante. */
function around(out, a, rho, h) {
  return out.copy(_c).addScaledVector(_flank, Math.cos(a) * rho).addScaledVector(_far, Math.sin(a) * rho).addScaledVector(_axis, h);
}

function bez(out, t) {
  const s = 1 - t;
  out.copy(P[0]).multiplyScalar(s * s * s).addScaledVector(_c1, 3 * s * s * t).addScaledVector(_c2, 3 * s * t * t).addScaledVector(P[3], t * t * t);
}

function pull(p, anchor, length) {
  p.sub(anchor);
  const d = p.length();
  if (d < 1e-6) p.set(0, length, 0); else p.multiplyScalar(length / d);
  p.add(anchor);
}

const REST = {pos: V(), quat: new T.Quaternion(), vel: V(), grounded: true, groundY: -.55, slopeX: 0, slopeZ: 0, pitch: 0,
  weapon: null, type: 5, move: null, glide: null, wall: null, hook: null, hooking: false, charge: 0, aiming: false};
