import * as THREE from 'three';
import { Water } from './water.js';
import { Sprites } from './sprites.js';
import { SHOT_TINT } from './palette.js';

const MAX_BEADS = 620;
const MAX_BURSTS = 170;
const BEAD = 14;  // x y z vx vy vz âge durée taille gravité r g b teinte
const BURST = 20; // forme x y z dx dy dz âge durée r0 r1 h r g b teinte vitesse retard roulis -
const RING = 0, CROWN = 1, SPIKE = 2;
const WATER = [0.42, 0.93, 1];
const FOAM = [1, 1, 1];

/** Signature d'impact par arme : [taille, gouttes, vitesse, anneaux, hauteur de couronne]. */
const IMPACT = {
  5: [.30, 4, 3.4, 1, .75],   // Requin
  0: [.40, 5, 3.8, 1, .85],   // Dauphins
  1: [.36, 3, 3.2, 1, .6],    // Manta
  2: [.62, 10, 6.5, 2, 1],  // Espadon
  6: [1, 22, 8.5, 3, .55],   // Homard
  8: [.44, 7, 5, 1, .8],      // Anguille
  10: [.40, 5, 3.8, 2, .7],   // Hippocampe
  7: [.52, 6, 4.4, 3, .45],   // Résonance
  9: [.85, 12, 6, 2, .6],     // Éclipse
};
/** Souffle à la bouche : [rayon, gouttes, anneaux]. */
const MUZZLE = { 5: [.09, 2, 1], 0: [.11, 3, 1], 1: [.22, 6, 1], 2: [.2, 6, 2], 6: [.3, 8, 2], 8: [.12, 3, 1], 10: [.1, 2, 1], 7: [.16, 2, 2], 9: [.26, 4, 2] };

/**
 * Mouvements Shift : [anneaux, rayon, couronne, gouttes, vitesse, dispersion, montée].
 * vitesse < 0 : gouttes éjectées vers l'arrière du trajet.
 */
const MOVE = {
  'volt-a': [2, .55, 0, 12, -4, 1.4, .6], 'volt-b': [1, .6, .7, 10, -5, 1.6, 2], 'volt-c': [1, .4, 0, 10, -3, 2.6, .4],
  'perle-a': [2, .8, .9, 14, -3, 2, 1.6], 'perle-b': [2, .75, .5, 10, -1, 2, 3], 'perle-c': [1, .5, 0, 9, -5, 1, .5],
  'atlas-a': [2, .95, .8, 16, -6, 2.2, 1], 'atlas-b': [2, 1, 1.1, 16, -2, 3.4, 2.4], 'atlas-c': [1, .6, 0, 10, -4, 1, -1],
  'nimbus-a': [3, .6, 0, 8, -4, 1, .4], 'nimbus-b': [3, .7, .6, 14, -6, 1.2, 0], 'nimbus-c': [1, .6, 0, 6, -2, 1.6, .2],
  'raja-a': [2, .6, 0, 12, -3, 1.6, .6], 'raja-b': [2, .5, .5, 9, -4, 1.4, .8], 'raja-c': [1, .5, .6, 11, -4, 1.6, 1.2],
};

const SHOT = Object.fromEntries(Object.entries(SHOT_TINT).map(([k, h]) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [k, [c.r, c.g, c.b].map((v) => Math.pow(v / m, 1.7))]; }));
const rnd = Math.random;
const _c = new THREE.Color();

/** Effets de combat : bassins fixes, aucune allocation en jeu, tout est opaque et disparaît en rétrécissant. */
export class FX {
  constructor(scene) {
    this.water = new Water(scene);
    this.sprites = new Sprites(scene);
    this.eye = new THREE.Vector3();
    this.beads = new Float32Array(MAX_BEADS * BEAD);
    this.nBeads = 0;
    this.bursts = new Float32Array(MAX_BURSTS * BURST);
    this.nBursts = 0;
    this.nextBurst = 0;
    this.arcs = Array.from({ length: 12 }, () => ({ t: 1, dur: 1, a: new THREE.Vector3(), b: new THREE.Vector3(), seed: 0, r: 0, g: 0, b2: 0 }));
    this.nextArc = 0;
    /** Objets dessinés avec les effets : chacun expose draw(water, dt). */
    this.sources = [];
  }

  /** Conservé pour l'appelant : la taille minimale à l'écran est gérée dans le shader. */
  setScale() {}

  /** Force un premier dessin de chaque lot pendant le préchargement (hors écran). */
  prime(on) {
    for (const b of this.water.batches) {
      b.count = 0;
      if (on) b.put(0, 0, 0, 0, 0, 1, 1e-4, 1e-4, 1e-4, 1, 1, 1);
      b.flush();
    }
  }

  clear() {
    this.nBeads = 0;
    this.nBursts = 0;
    this.sprites.clear();
    for (const a of this.arcs) a.t = 1e9;
    this.water.begin();
    this.water.end();
  }

  /* ------------------------------------------------------------ émetteurs */

  _bead(x, y, z, vx, vy, vz, life, size, grav, c, body) {
    if (this.nBeads >= MAX_BEADS) return;
    const b = this.beads, o = this.nBeads++ * BEAD;
    b[o] = x; b[o + 1] = y; b[o + 2] = z; b[o + 3] = vx; b[o + 4] = vy; b[o + 5] = vz;
    b[o + 6] = 0; b[o + 7] = life; b[o + 8] = size; b[o + 9] = grav;
    b[o + 10] = c[0]; b[o + 11] = c[1]; b[o + 12] = c[2]; b[o + 13] = body;
  }

  /** Une forme animée. Bassin plein : la plus ancienne est remplacée. */
  _burst(kind, pos, d, life, r0, r1, h, c, body, speed = 0, delay = 0) {
    let i;
    if (this.nBursts < MAX_BURSTS) i = this.nBursts++;
    else { i = this.nextBurst; this.nextBurst = (i + 1) % MAX_BURSTS; }
    const b = this.bursts, o = i * BURST;
    b[o] = kind; b[o + 1] = pos.x; b[o + 2] = pos.y; b[o + 3] = pos.z;
    b[o + 4] = d.x; b[o + 5] = d.y; b[o + 6] = d.z;
    b[o + 7] = 0; b[o + 8] = life; b[o + 9] = r0; b[o + 10] = r1; b[o + 11] = h;
    b[o + 12] = c[0]; b[o + 13] = c[1]; b[o + 14] = c[2]; b[o + 15] = body;
    b[o + 16] = speed; b[o + 17] = delay; b[o + 18] = rnd() * 6.28;
  }

  _rgb(color) { _c.set(color); this._tint ??= [1, 1, 1]; this._tint[0] = _c.r; this._tint[1] = _c.g; this._tint[2] = _c.b; return this._tint; }

  /** Gouttes en gerbe autour de `d`. */
  _spray(pos, d, n, speed, spread, size, life, grav, c, body) {
    for (let i = 0; i < n; i++) {
      const k = speed * (.45 + rnd() * .75), s = speed * spread;
      this._bead(pos.x, pos.y, pos.z,
        d.x * k + (rnd() - .5) * s, d.y * k + (rnd() - .5) * s, d.z * k + (rnd() - .5) * s,
        life * (.6 + rnd() * .6), size * (.55 + rnd() * .8), grav, c, body);
    }
  }

  /** Goutte abandonnée par un projectile ; on économise quand le bassin se remplit. */
  shed(pos, vel, size) {
    if (this.nBeads > MAX_BEADS * .6) return;
    this._bead(pos.x, pos.y, pos.z, vel.x * .1 + rnd() - .5, vel.y * .1 + rnd() - .3, vel.z * .1 + rnd() - .5,
      .16 + rnd() * .14, size, 9, rnd() < .35 ? FOAM : WATER, 1);
  }

  /* ----------------------------------------------------- interface du jeu */

  muzzle(pos, dir, color, type) {
    const [r, n] = MUZZLE[type] || MUZZLE[5];
    this.sprites.muzzle(pos, dir, type, .34 + r * 3.1);
    this._burst(RING, pos, dir, .1, r * .35, r, 0, this._rgb(color), .8, 3); // l'équipe se lit sur l'anneau
    this._spray(pos, dir, n, 5, .9, r * .16, .16, 6, SHOT[type] || WATER, .85);
  }

  impact(pos, normal, color, type) {
    const [r, n, speed, rings, high] = IMPACT[type] || IMPACT[5];
    this.sprites.impact(pos, normal, type, .3 + r * 2.1);
    for (let i = 0; i < Math.min(2, rings); i++) this._burst(RING, pos, normal, .26 + r * .12, r * .3, r * (1.3 + i * .5), 0, this._rgb(color), .9, .25, i * .05);
    this._spray(pos, normal, n, speed, 1.1, .03 + r * .045, .34, 15, SHOT[type] || WATER, .85);
    this._spray(pos, normal, 1 + (n >> 2), speed * 1.1, 1.2, .03 + r * .04, .3, 15, FOAM, 1);
  }

  /** Touche sur un poulpe : étoile blanche nette et gouttes à la couleur touchée, jamais de couronne. */
  hitBody(pos, dir, color) {
    _back.copy(dir).negate();
    for (let i = 0; i < 6; i++) this._radial(pos, _back, i * 1.047 + rnd() * .5, .35, .15, .075, .62, FOAM, 1, 3);
    const c = this._rgb(color);
    this._burst(RING, pos, _back, .15, .1, .42, 0, FOAM, 1);
    this._spray(pos, _back, 6, 5, 1.3, .06, .3, 13, c, 1);
  }

  /** Langue d'eau inclinée de `lift` par rapport au plan de normale `n`, à l'angle `a`. */
  _radial(pos, n, a, lift, life, r, len, c, body, speed) {
    if (Math.abs(n.y) < .9) _t1.set(n.z, 0, -n.x); else _t1.set(0, -n.z, n.y);
    _t1.normalize();
    _t2.crossVectors(n, _t1);
    _dir.copy(n).multiplyScalar(lift).addScaledVector(_t1, Math.cos(a)).addScaledVector(_t2, Math.sin(a)).normalize();
    this._burst(SPIKE, pos, _dir, life * (.8 + rnd() * .4), r, r * .5, len, c, body, speed);
  }

  /** Élimination : le poulpe éclate en gouttes à sa couleur, écume et anneaux. */
  ko(pos, up, color) {
    const c = this._rgb(color);
    for (let i = 0; i < 46; i++) {
      const u = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - u * u), k = 3.2 + rnd() * 5.2;
      const x = s * Math.cos(a), z = s * Math.sin(a), big = i < 14;
      this._bead(pos.x + x * .3, pos.y + u * .3, pos.z + z * .3, x * k + up.x * 2.2, u * k + up.y * 2.2, z * k + up.z * 2.2,
        .42 + rnd() * .45, big ? .17 + rnd() * .13 : .05 + rnd() * .07, 14, i % 5 === 4 ? FOAM : c, 1);
    }
    for (let i = 0; i < 8; i++) this._radial(pos, up, i * .785 + rnd() * .3, .3 + rnd() * .5, .34, .15, 1.15, i % 2 ? c : FOAM, 1, 5);
    this._burst(RING, pos, up, .36, .3, 1.9, 0, FOAM, 1);
    this._burst(RING, pos, up, .44, .2, 1.45, 0, c, 1, 1.5, .06);
  }

  move(id, phase, pos, dir, color) {
    const m = MOVE[id];
    if (!m) return;
    const [, r, crown, n, speed, spread, lift] = m, k = phase ? .7 : 1, c = this._rgb(color);
    for (let i = 0; i < 1; i++) this._burst(RING, pos, dir, .24 + i * .06, r * .4, r * k * (1.25 - i * .18), 0, i ? c : WATER, i ? .8 : 0, speed * (.4 + i * .5), i * .05);
    if (crown) this._burst(CROWN, _t1.copy(pos).addScaledVector(UP, -.45), UP, .32, r * .5, r * 1.3 * k, crown * .7, WATER, 0);
    for (let i = 0; i < n * k; i++) {
      const s = speed * (.4 + rnd() * .8);
      this._bead(pos.x, pos.y - .2, pos.z, dir.x * s + (rnd() - .5) * spread * 2, dir.y * s + lift + (rnd() - .5) * spread, dir.z * s + (rnd() - .5) * spread * 2,
        .25 + rnd() * .25, .05 + rnd() * .06, 11, i % 3 ? WATER : c, i % 3 ? 0 : 1);
    }
  }

  /** Sillage continu d'un pilote pendant son mouvement Maj. */
  wake(owner, id, hero, pos) { this.sprites.ribbons.follow(owner, id, hero, pos); }
  /** Signature visuelle du passif d'un pilote. */
  passive(hero, pos, dir) { this.sprites.passive(hero, pos, dir); }

  spawn(pos, up, color) {
    const c = this._rgb(color);
    _t1.copy(pos).addScaledVector(up, -.5);
    for (let i = 0; i < 3; i++) this._burst(RING, _t1, up, .55, .95, .5, 0, i === 1 ? c : WATER, i === 1 ? .9 : 0, 3.4, i * .11);
    this._burst(CROWN, _t1, up, .42, .5, 1.05, .9, WATER, 0);
    this.bubblesAt(pos, up, 14);
  }

  land(pos, up, k = .5) {
    const s = .35 + Math.min(1, Math.max(0, k)) * .75;
    this._burst(RING, pos, up, .26, s * .4, s * 1.25, 0, WATER, 0, .2);
    if (k > .3) this._burst(CROWN, pos, up, .26, s * .5, s, s * .45, WATER, 0);
    this._spray(pos, up, 3 + Math.round(6 * s), 2.6 * s + 1, 1.6, .05, .28, 13, WATER, 0);
  }

  /** Filament de l'Anguille entre deux cibles. */
  arc(from, to, color) {
    const a = this.arcs[this.nextArc], c = this._rgb(color);
    this.nextArc = (this.nextArc + 1) % this.arcs.length;
    a.a.copy(from); a.b.copy(to);
    a.t = 0; a.dur = .3; a.seed = rnd() * 100;
    a.r = c[0]; a.g = c[1]; a.b2 = c[2];
  }

  splash(pos, normal, color, count = 12, speed = 7) {
    this._spray(pos, normal, count, speed, 1.2, .06, .32, 14, this._rgb(color), .7);
  }
  cloud(pos, dir, color, count = 10, spread = 1, size = 1.4) {
    this._spray(pos, dir, count, 2 + spread, 1.6, .07 * size, .35, 4, this._rgb(color), 1);
  }
  explosion(pos, normal, color, radius = 4) {
    this._burst(CROWN, pos, normal, .4, radius * .2, radius * .5, radius * .4, WATER, 0);
    this._burst(RING, pos, normal, .4, radius * .15, radius * .8, 0, this._rgb(color), .8);
    this._spray(pos, normal, 26, 9, 1.2, .1, .5, 14, WATER, 0);
  }
  sparkle(pos, color, count = 8, speed = 3) {
    this._spray(pos, UP, count, speed, 2, .035, .26, 3, this._rgb(color), .8);
  }
  bubblesAt(pos, up, count = 8, spread = 1) {
    for (let i = 0; i < count; i++) this._bead(pos.x + (rnd() - .5) * spread, pos.y + (rnd() - .5) * spread, pos.z + (rnd() - .5) * spread,
      up.x * 1.2 + (rnd() - .5) * .8, up.y * (1 + rnd() * 1.6), up.z * 1.2 + (rnd() - .5) * .8, .45 + rnd() * .5, .03 + rnd() * .05, -2, i % 3 ? WATER : FOAM, i % 3 ? 0 : 1);
  }

  /* ------------------------------------------------------- mise à jour */

  update(dt) {
    const w = this.water;
    w.begin();
    this._drawBeads(dt, w.bead);
    this._drawBursts(dt, w);
    this._drawArcs(dt, w.bead);
    for (const s of this.sources) s.draw(w, this, dt);
    w.end();
    this.sprites.update(dt, this.eye);
  }

  _drawBeads(dt, batch) {
    const b = this.beads, drag = Math.exp(-1.6 * dt);
    for (let i = 0; i < this.nBeads; i++) {
      const o = i * BEAD;
      if ((b[o + 6] += dt) >= b[o + 7]) { // échange avec la dernière
        const last = --this.nBeads * BEAD;
        if (last !== o) b.copyWithin(o, last, last + BEAD);
        i--;
        continue;
      }
      const vx = b[o + 3] *= drag, vy = b[o + 4] = b[o + 4] * drag - b[o + 9] * dt, vz = b[o + 5] *= drag;
      b[o] += vx * dt; b[o + 1] += vy * dt; b[o + 2] += vz * dt;
      const speed = Math.hypot(vx, vy, vz), k = b[o + 6] / b[o + 7], s = b[o + 8] * (1 - k * k);
      const stretch = 1 + Math.min(1.7, speed * .13);
      const n = speed > .01 ? 1 / speed : 0;
      batch.put(b[o], b[o + 1], b[o + 2], n ? vx * n : 0, n ? vy * n : 1, n ? vz * n : 0, s, s, s * stretch,
        b[o + 10], b[o + 11], b[o + 12], b[o + 13]);
    }
  }

  _drawBursts(dt, w) {
    const b = this.bursts;
    for (let i = 0; i < this.nBursts; i++) {
      const o = i * BURST;
      if (b[o + 17] > 0) { b[o + 17] -= dt; continue; }
      if ((b[o + 7] += dt) >= b[o + 8]) {
        const last = --this.nBursts * BURST;
        if (last !== o) b.copyWithin(o, last, last + BURST);
        i--;
        continue;
      }
      const kind = b[o], k = b[o + 7] / b[o + 8], out = 1 - (1 - k) * (1 - k);
      const dx = b[o + 4], dy = b[o + 5], dz = b[o + 6], go = b[o + 16] * b[o + 7];
      const x = b[o + 1] + dx * go, y = b[o + 2] + dy * go, z = b[o + 3] + dz * go;
      const r = b[o + 9] + (b[o + 10] - b[o + 9]) * out, cr = b[o + 12], cg = b[o + 13], cb = b[o + 14], body = b[o + 15];
      if (kind === RING) w.ring.put(x + dx * .02, y + dy * .02, z + dz * .02, dx, dy, dz, r, r, r, cr, cg, cb, body, 0, 1.15 * (1 - k) * Math.min(1, .5 / r) + .02, b[o + 18]);
      else if (kind === CROWN) w.crown.put(x, y, z, dx, dy, dz, r, r, b[o + 11] * Math.sin(Math.PI * Math.pow(Math.min(1, k * .92 + .08), .62)) + .001, cr, cg, cb, body, 0, 1 - k * k, b[o + 18]);
      else { // langue : la goutte s'allonge puis s'amincit, base au point d'origine
        const len = b[o + 11] * out, thin = r * (1 - k * k);
        w.drop.put(x + dx * len * .82, y + dy * len * .82, z + dz * len * .82, dx, dy, dz, thin, thin, len, cr, cg, cb, body);
      }
    }
  }

  _drawArcs(dt, batch) {
    const N = 12;
    for (const a of this.arcs) {
      if (a.t >= a.dur) continue;
      a.t += dt;
      const k = Math.min(1, a.t / a.dur), reach = Math.min(1, k * 4), r = .055 * (1 - k * k);
      const lx = a.b.x - a.a.x, ly = a.b.y - a.a.y, lz = a.b.z - a.a.z, flat = 1 / (Math.hypot(lx, lz) || 1);
      let px = a.a.x, py = a.a.y, pz = a.a.z;
      for (let i = 1; i <= N * reach; i++) {
        const u = i / N, amp = .2 * Math.sin(Math.PI * u) * (i % 2 ? 1 : -1);
        const j = amp * (.6 + .4 * Math.sin(a.seed + i * 5.1 + a.t * 40));
        const x = a.a.x + lx * u + lz * flat * j, y = a.a.y + ly * u + j * .9, z = a.a.z + lz * u - lx * flat * j;
        const ex = x - px, ey = y - py, ez = z - pz, len = Math.hypot(ex, ey, ez) || 1;
        batch.put((x + px) / 2, (y + py) / 2, (z + pz) / 2, ex / len, ey / len, ez / len, r, r, len * .62, a.r, a.g, a.b2, i % 3 ? 0 : .8);
        px = x; py = y; pz = z;
      }
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const _back = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _dir = new THREE.Vector3();
