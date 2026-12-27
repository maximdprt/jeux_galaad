import * as THREE from 'three';
import { Water } from './water.js';
import { Sprites } from './sprites.js';
import { Eau, NAPPE } from './eau.js';
import { SHOT_TINT } from './palette.js';
import { Arche } from './arche.js';
import { BLANC, Encre, rgb } from './encre.js';
import { ELIMINATIONS } from './eliminations.js';
import { TECHNIQUES } from './techniques.js';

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
  10: [.40, 5, 3.8, 2, .7],   // Hippocampe
  11: [.3, 5, 3.2, 1, .4],    // Marteau : une toute petite éclaboussure
  12: [.26, 4, 3.4, 1, .5],   // Huître
  13: [.8, 14, 6, 2, .6],     // Méduse
  14: [.6, 7, 5, 1, .55],     // Nautile
};
/** Souffle à la bouche : [rayon, gouttes, anneaux]. */
const MUZZLE = { 5: [.09, 2, 1], 0: [.11, 3, 1], 1: [.22, 6, 1], 2: [.2, 6, 2], 10: [.1, 2, 1], 12: [.12, 2, 1], 13: [.3, 9, 2], 14: [.16, 5, 2] };

/**
 * Techniques E et gestes communs : [anneaux, rayon, couronne, gouttes, vitesse, dispersion, montée].
 * vitesse < 0 : gouttes éjectées vers l'arrière du trajet.
 */
const NAPPES = new Set(['tornade', 'vague', 'tunnel', 'meteore']);
const MOVE = {
  demitour: [2, .8, .7, 20, -6, 2.4, 1.4], tornade: [3, 1.2, 1.1, 30, 1, 7, 2.6],
  vague: [2, 1, 1.2, 18, 4, 2.4, 2.6], tunnel: [2, .8, 1, 18, 0, 2, 3.4],
  meteore: [2, .8, 0, 10, 2, 1.4, 5], rebond: [2, 1, 1.2, 20, 5, 2.4, 1],
  propulsion: [2, .6, 0, 12, -7, 1.4, 0], ventouses: [2, .7, 0, 8, 1, 1.6, -2],
};

const SHOT = Object.fromEntries(Object.entries(SHOT_TINT).map(([k, h]) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [k, [c.r, c.g, c.b].map((v) => Math.pow(v / m, 1.7))]; }));
const rnd = Math.random;
const _c = new THREE.Color();

/** Effets de combat : bassins fixes, aucune allocation en jeu, tout est opaque et disparaît en rétrécissant. */
export class FX {
  constructor(scene) {
    this.water = new Water(scene);
    this.sprites = new Sprites(scene);
    this.eau = new Eau(scene);
    this.encre = new Encre(scene, this);
    this.arche = new Arche(scene);
    this.marks = [];
    this.eye = new THREE.Vector3();
    this.beads = new Float32Array(MAX_BEADS * BEAD);
    this.nBeads = 0;
    this.bursts = new Float32Array(MAX_BURSTS * BURST);
    this.nBursts = 0;
    this.nextBurst = 0;
    this.arcs = Array.from({ length: 28 }, () => ({ t: 1, dur: 1, a: new THREE.Vector3(), b: new THREE.Vector3(), seed: 0, r: 0, g: 0, b2: 0 }));
    this.nextArc = 0;
    /** Objets dessinés avec les effets : chacun expose draw(water, dt). */
    this.sources = [];
    /** Dessins demandés hors de update(), exécutés une fois à la prochaine image. */
    this.draws = [];
  }

  /** Conservé pour l'appelant : la taille minimale à l'écran est gérée dans le shader. */
  setScale() {}

  /** Force un premier dessin de chaque lot pendant le préchargement (hors écran). */
  prime(on) {
    this.eau.prime(on);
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
    this.encre.clear();
    this.draws.length = 0;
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
  hitBody(pos, dir, color, shooter = color, force = 1) {
    _back.copy(dir).negate();
    // L'encre du tireur s'écrase sur la cible et gicle de côté : on voit d'où vient le coup et qui l'a mis.
    const ink = rgb(shooter);
    for (let i = 0, n = Math.round(5 * force); i < n; i++) this._radial(pos, _back, i * 6.283 / n + rnd() * .6, .15 + rnd() * .4, .2, .1 * force, .5 + .5 * force * rnd(), ink, 1, 4);
    this._spray(pos, _back, Math.round(9 * force), 6.5, 1.5, .075, .42, 15, ink, 1);
    this.sprites.put({ x: pos.x + _back.x * .1, y: pos.y + _back.y * .1, z: pos.z + _back.z * .1, kind: 2, image: 6, tint: FOAM, life: .09, s0: .5 * force, s1: .95 * force });
    for (let i = 0; i < 6; i++) this._radial(pos, _back, i * 1.047 + rnd() * .5, .35, .15, .075, .62, FOAM, 1, 3);
    const c = this._rgb(color);
    this._burst(RING, pos, _back, .15, .1, .42, 0, FOAM, 1);
    this._spray(pos, _back, 6, 5, 1.3, .06, .3, 13, c, 1);
  }

  /** Langue d'eau inclinée de `lift` par rapport au plan de normale `n`, à l'angle `a`. */
  /** Coup de marteau au sol : une petite lame d'eau s'ouvre en éventail juste devant. `p` au sol. */
  gicle(p, look, color) {
    const c = rgb(color), E = this.encre;
    E.couronne(_t1.copy(p).setY(p.y + .02), .25, 1.25, .75, .28, c);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - .5) * 1.7, x = look.x * Math.cos(a) - look.z * Math.sin(a), z = look.x * Math.sin(a) + look.z * Math.cos(a), v = 4.4 + rnd() * 2;
      E.jet(p, x * v, 2.6 + rnd() * 1.6, z * v, .1 + rnd() * .05, .7, c, p.y, 17, .05);
    }
    E.anneau(_t1.copy(p).setY(p.y + .05), .2, 1.5, .26, BLANC);
  }

  _radial(pos, n, a, lift, life, r, len, c, body, speed) {
    if (Math.abs(n.y) < .9) _t1.set(n.z, 0, -n.x); else _t1.set(0, -n.z, n.y);
    _t1.normalize();
    _t2.crossVectors(n, _t1);
    _dir.copy(n).multiplyScalar(lift).addScaledVector(_t1, Math.cos(a)).addScaledVector(_t2, Math.sin(a)).normalize();
    this._burst(SPIKE, pos, _dir, life * (.8 + rnd() * .4), r, r * .5, len, c, body, speed);
  }

  /** Élimination : l'éclaboussure à la couleur de celui qui l'a mise (choix : src/fx/eliminations.js). */
  ko(pos, up, color, killer = color, dir = UP, floor = pos.y - .55, style = 0) {
    ELIMINATIONS[style].jouer({ E: this.encre, p: pos.clone(), sol: floor, dir: dir.clone(), tueur: rgb(killer), victime: rgb(color) });
  }

  /** `follow` : position vivante du pilote, `floor` : hauteur du sol sous lui. */
  move(id, phase, pos, dir, color, follow = null, floor = pos.y - .55, goal = null, qui = null) {
    const m = MOVE[id];
    if (!m) return;
    const start = pos.clone();
    TECHNIQUES[id]?.(this.encre, { p: start, ou: () => (follow || start).clone(), dir: dir.clone(), c: rgb(color), phase, sol: floor, but: goal && goal.clone(), qui });
    if (NAPPES.has(id)) return; // ces quatre-là sont entièrement dessinées par leurs nappes
    const [, r, crown, n, speed, spread, lift] = m, k = phase ? .7 : 1, c = this._rgb(color);
    for (let i = 0; i < 1; i++) this._burst(RING, pos, dir, .24 + i * .06, r * .4, r * k * (1.25 - i * .18), 0, i ? c : WATER, i ? .8 : 0, speed * (.4 + i * .5), i * .05);
    if (crown) this._burst(CROWN, _t1.copy(pos).addScaledVector(UP, -.45), UP, .32, r * .5, r * 1.3 * k, crown * .7, WATER, 0);
    for (let i = 0; i < n * k; i++) {
      const s = speed * (.4 + rnd() * .8);
      this._bead(pos.x, pos.y - .2, pos.z, dir.x * s + (rnd() - .5) * spread * 2, dir.y * s + lift + (rnd() - .5) * spread, dir.z * s + (rnd() - .5) * spread * 2,
        .25 + rnd() * .25, .05 + rnd() * .06, 11, i % 3 ? WATER : c, i % 3 ? 0 : 1);
    }
  }

  /** Traînée continue d'un pilote pendant sa technique. */
  wake(c, id, hero, pos) {
    const t = this.time ?? 0;
    if (id === 'ventouses' && rnd() < .06) this._burst(RING, _t1.set(pos.x + (rnd() - .5) * 1.3, pos.y + .55, pos.z + (rnd() - .5) * 1.3), UP, .35, .08, .3, 0, this._rgb(c.color), 1);
    if (id === 'tornade') return; // tout est dans techniques.js
    if (id === 'propulsion') { // deux jets dans le dos
      const d = c.move.dir, f = c.look, l = Math.hypot(f.x, f.z) || 1;
      for (const s of [-1, 1]) {
        const x = pos.x - f.x / l * .42 - f.z / l * .2 * s, z = pos.z - f.z / l * .42 + f.x / l * .2 * s;
        for (let i = 0; i < 2; i++) this._bead(x, pos.y + .05, z, -d.x * 9 + (rnd() - .5) * 2, -Math.abs(d.y) * 7 - 4 + (rnd() - .5) * 2, -d.z * 9 + (rnd() - .5) * 2, .22 + rnd() * .2, .05 + rnd() * .08, 6, i ? FOAM : WATER, i);
      }
      return;
    }
    if (id === 'ventouses') { // des gouttes trahissent sa présence
      if (rnd() < .22) this._bead(pos.x + (rnd() - .5) * .7, pos.y - .1, pos.z + (rnd() - .5) * .7, 0, -.4, 0, .75, .05 + rnd() * .04, 14, rnd() < .4 ? FOAM : WATER, 1);
      return;
    }
    if (id === 'rebond') { // bulle : elle gonfle, puis s'écrase au moment d'appuyer sur Espace
      const u = c.move.t, up = Math.min(1, u / .22), press = u > .28 && u < .72 ? Math.sin((u - .28) / .44 * Math.PI) : 0;
      this.eau.dome(pos.x, pos.y - .53, pos.z, 1.15 + press * .55, up * (1.15 - press * .8), this._rgb(c.color), .75);
      if (press) this.mark(_t1.set(pos.x, pos.y - .5, pos.z), 1.9, FOAM);
      return;
    }
    if (id === 'meteore' && !c.move.phase && this.arena) { // cercle d'alerte au sol
      const floor = this.arena.raycast(pos, _down, 40);
      if (floor) { const col = this._rgb('#ffbe41'); this.mark(floor.point, 3, col); this.mark(floor.point, 1.4 + Math.sin(t * 30) * .5, FOAM); }
    }
    if (id !== 'tunnel') this.sprites.ribbons.follow(c, id, hero, pos);
  }

  /** Anneau posé au sol, redessiné tant qu'on le demande. */
  mark(p, r, c) { this.marks.push(p.x, p.y + .05, p.z, r, c[0], c[1], c[2]); }

  /** Sortie annoncée d'un Tunnel d'eau. */
  exit(p, color) {
    const c = this._rgb(color);
    _t1.copy(p); _t1.y += .05;
    for (let i = 0; i < 3; i++) this._burst(RING, _t1, UP, .4, .3, 1.1 + i * .2, 0, i === 1 ? c : FOAM, 1, .4, i * .1);
    for (let i = 0; i < 26; i++) this._bead(p.x + (rnd() - .5) * 1.2, p.y + .05, p.z + (rnd() - .5) * 1.2, (rnd() - .5) * .8, 1.4 + rnd() * 2.6, (rnd() - .5) * .8, .3 + rnd() * .5, .04 + rnd() * .08, 2, i % 3 ? WATER : FOAM, i % 3 ? 0 : 1);
  }

  /** Gestes communs : gerbe du surf, dôme et rides de la plongée, éclaboussures de l'ascension. */
  glide(c, pos, dt, arena) {
    this.arena = arena;
    const b = c.body, v = b.vel, flat = Math.hypot(v.x, v.z);
    c.sprayT = (c.sprayT || 0) - dt;
    if (c.plonge && !b.dive) { // émergence : quelques gouttes
      c.plonge = false; const c3 = rgb(c.color);
      if (c.alive !== false) for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; this._bead(pos.x + Math.cos(a) * .45, pos.y - .3, pos.z + Math.sin(a) * .45, Math.cos(a) * 1.8, 2.4 + rnd() * 1.4, Math.sin(a) * 1.8, .35, .04 + rnd() * .03, 17, i % 3 ? c3 : FOAM, 1); }
    }
    if (b.dive) {
      const c3 = this._rgb(c.color), y = pos.y - (c.isLocal ? .1 : .3);
      c.plonge = true;
      if (!c.isLocal) this.eau.dome(pos.x, y + .02, pos.z, .72 + .05 * Math.min(1, flat / 8), .4, c3, .55);
      if (flat > .8) { // deux filets divergents, couchés dans le sens de la vitesse, éteints à l'arrêt
        const k = Math.min(1, (flat - .8) / 5); _t1.set(pos.x, y, pos.z); _dir.set(v.x / flat, 0, v.z / flat);
        for (const s of [-1, 1]) this.eau.nappe(NAPPE.SILLAGE, _t1, _dir, 0, 1.05, .13 * k, c3, .95 * k, s, 3);
      }
      if (c.sprayT <= 0 && flat > 1.2) {
        c.sprayT = .13;
        this.sprites.put({ x: pos.x - v.x * .05, y: y + .07, z: pos.z - v.z * .05, dir: UP, mode: 2, kind: 2, image: 5, tint: FOAM, life: .6, s0: .7, s1: 2.3, ease: 2, alpha: .75 });
        for (let i = 0; i < 2; i++) this._bead(pos.x, y + .1, pos.z, -v.x * .15 + (rnd() - .5) * 2, 1 + rnd(), -v.z * .15 + (rnd() - .5) * 2, .25, .05, 12, i ? c3 : FOAM, 1);
      }
    } else if (b.surf && flat > 5) {
      const y = pos.y - (c.isLocal ? .3 : .5);
      if (!c.isLocal) { // la petite vague qui le pousse
        _dir.set(v.x / flat, 0, v.z / flat);
        this.eau.crest(_t1.set(pos.x - _dir.x * .85, y, pos.z - _dir.z * .85), _dir, .95, .62 * Math.min(1, flat / 9), this._rgb(c.color), .85);
      }
      if (c.sprayT <= 0) {
        c.sprayT = .035;
        const c3 = this._rgb(c.color), nx = v.x / flat, nz = v.z / flat;
        for (const s of [-1, 1]) this._bead(pos.x - nz * .45 * s, y + .05, pos.z + nx * .45 * s, v.x * .25 - nz * s * (2 + rnd() * 2), 1.6 + rnd() * 2, v.z * .25 + nx * s * (2 + rnd() * 2), .24 + rnd() * .16, .05 + rnd() * .06, 13, rnd() < .5 ? FOAM : c3, 1);
      }
    } else if (b.climb) this._wall(c, pos, dt);
  }

  /** Paroi : chaque ventouse claque et laisse une empreinte, l'eau déplacée coule sous le corps. */
  _wall(c, pos, dt) {
    const b = c.body, n = b.wallN, c3 = rgb(c.color), going = Math.abs(b.vel.y) > .6 || Math.hypot(b.vel.x - n.x * -2, b.vel.z - n.z * -2) > 1;
    const wx = pos.x - n.x * .5, wz = pos.z - n.z * .5, rx = n.z, rz = -n.x;
    c.stepT = (c.stepT || 0) - dt;
    if (c.stepT <= 0) {
      c.stepT = going ? .085 : .34;
      const k = c.stepN = ((c.stepN || 0) + 1) % 6, side = k % 2 ? 1 : -1, up = [.55, -.05, -.55][k >> 1] + (going ? .25 : 0), out = .42 + .22 * (k >> 1 === 1);
      _t1.set(wx + rx * side * out + n.x * .03, pos.y + up, wz + rz * side * out + n.z * .03);
      this._burst(RING, _t1, n, .16, .26, .09, 0, FOAM, 1); // la ventouse se plaque…
      this._burst(RING, _t1, n, .5, .1, .27, 0, c3, 1, 0, .12); // …et son empreinte s'ouvre
      this._spray(_t1, n, going ? 4 : 2, 2.2, 1.6, .05, .35, 12, c3, 1);
    }
    if (c.sprayT <= 0) { // rideau d'eau qui descend le long du mur
      c.sprayT = going ? .035 : .11;
      const o = (rnd() - .5) * 1.1;
      this._bead(wx + rx * o + n.x * .06, pos.y - .35, wz + rz * o + n.z * .06, n.x * .3, -2.4 - rnd() * 2.5, n.z * .3, .4 + rnd() * .3, .05 + rnd() * .06, 6, rnd() < .35 ? FOAM : c3, 1);
    }
    if (going) { _dir.set(-n.x, 0, -n.z); this.sprites.ribbons.follow(c, 'vague', c.hero, _t1.set(pos.x - n.x * .25, pos.y - .2, pos.z - n.z * .25)); }
  }

  /** Déferlantes en cours : une nappe qui roule vers l'avant, suivie d'une écume courte ; elle s'effondre au premier obstacle. */
  crests(list, color, dt = 0) {
    for (const w of list) {
      const c = rgb(color(w.team)), leve = Math.min(1, w.age * 1.9), h = 1.2 * leve * (2 - leve) * w.fade, rx = -w.dir.z, rz = w.dir.x;
      this.eau.nappe(NAPPE.DEFERLANTE, w.pos, w.dir, .35 + .65 * leve, 2.1, h, c, .98 * Math.min(1, w.fade * 1.6));
      if (w.dead) {
        if (!w.choc || w.tombe) continue;
        w.tombe = true; // la crête casse : tout retombe au pied de l'obstacle
        for (let i = 0; i < 20; i++) { const k = (i / 19 - .5) * 3.8; this._bead(w.pos.x + rx * k, w.pos.y + .5 + rnd() * .6, w.pos.z + rz * k, -w.dir.x * (1 + rnd() * 2) + rx * k, 1.2 + rnd() * 2, -w.dir.z * (1 + rnd() * 2) + rz * k, .45, .06 + rnd() * .05, 18, i % 3 ? c : FOAM, 1); }
        continue;
      }
      if (rnd() < dt * 46 && w.age > .12) { // l'écume se détache de la lèvre
        const k = (rnd() - .5) * 3.6; this._bead(w.pos.x + rx * k + w.dir.x * .4, w.pos.y + h * (.95 - .12 * k * k), w.pos.z + rz * k + w.dir.z * .4, w.dir.x * 11, 1 + rnd() * 1.4, w.dir.z * 11, .32, .035 + rnd() * .04, 18, rnd() < .6 ? FOAM : c, 1);
      }
    }
  }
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
    this.encre.update(dt);
    for (const f of this.draws) f();
    this.draws.length = 0;
    const m = this.marks;
    for (let i = 0; i < m.length; i += 7) w.ring.put(m[i], m[i + 1], m[i + 2], 0, 1, 0, m[i + 3], m[i + 3], m[i + 3], m[i + 4], m[i + 5], m[i + 6], 1, 0, .35 / Math.max(1, m[i + 3]), 0);
    m.length = 0;
    this.time = (this.time ?? 0) + dt;
    this.eau.flush();
    this.arche.flush(this.time);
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
const _down = new THREE.Vector3(0, -1, 0);
const _back = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _dir = new THREE.Vector3();
