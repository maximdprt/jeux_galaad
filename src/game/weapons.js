import { voler, averse, claque } from '../fx/meduse.js';
import * as THREE from 'three';
import { touche } from './hitbox.js';
import { SHOT_TINT } from '../fx/palette.js';

/**
 * Armes. L'index dans ce tableau est l'identifiant réseau. Les places 3, 4 et 6 à 9 ont été retirées du jeu
 * (bombe, super-attaque, Homard, Résonance, Anguille, Éclipse) et restent réservées.
 * `radius` est le rayon de collision ; l'apparence est réglée à part, dans LOOK.
 *
 * `damage` est ce que perd la cible, sur 100 : aucun autre coefficient. À la tête, il est multiplié par `head`.
 *
 * Vol d'un tir, en trois temps : `straight` mètres en ligne droite, sans chute ; puis l'eau freine (`brake`, par
 * seconde) jusqu'à `free` m/s ; enfin elle retombe avec toute la gravité. Les dégâts baissent pendant la chute,
 * jusqu'à `weak`. Sans `straight`, le tir suit une parabole simple (`gravity`).
 * `reach` : distance utile, lue par les bots et par les jauges du menu.
 */
export const WEAPONS = [
  {
    id: 'squirt', name: 'Dauphins', kind: 'shooter',
    speed: 75, straight: 17, brake: 7, free: 24, weak: .55, damage: 17, head: 1.5, interval: 0.127, inkCost: 0.011,
    spread: 0.036, radius: 0.13, life: 1.6, reach: 24,
    recoil: 0.013, sound: 'tir-dauphins',
  },
  { // pompe : terrible au contact, plus rien au-delà de `max` mètres (les gouttes se défont)
    id: 'roller', name: 'Manta', kind: 'shooter',
    speed: 40, straight: 2.6, brake: 8, free: 11, drop: 1.7, max: 7.5, weak: .35, damage: 13, head: 1.4, interval: 0.6, inkCost: 0.08, fan: 7, fanAngle: 0.7,
    radius: 0.16, life: 1.2, reach: 5.5,
    recoil: 0.045, sound: 'tir-manta',
  },
  { // tension complète : 75 au corps, 150 à la tête. Seule la tête tue d'un coup.
    id: 'charger', name: 'Espadon', kind: 'charger',
    speed: 170, gravity: 0.05, damage: 25, chargeDamage: 50, head: 2, chargeTime: 0.8, interval: 0.25,
    inkCost: 0.05, chargeCost: 0.13, radius: 0.12, reach: 60,
    rangeMin: 20, rangeMax: 62, recoil: 0.05, sound: 'tir-espadon', scope: .3, // champ de vision dans la lunette
  },
  null,
  null,
  { // arrosage : l'eau part fort et retombe très vite, il faut viser au-dessus
    id: 'smg', name: 'Requin', kind: 'shooter',
    speed: 58, straight: 4.5, brake: 4.5, free: 21, drop: 1.75, weak: .6, damage: 12, head: 1.5, interval: 0.084, inkCost: 0.008,
    spread: 0.09, radius: 0.13, life: 1.4, reach: 13,
    recoil: 0.009, sound: 'tir-requin',
  },
  null,
  null,
  null,
  null,
  {
    id: 'naja', name: 'Hippocampe', kind: 'shooter',
    speed: 72, straight: 22, brake: 6, free: 24, weak: .6, damage: 18, head: 1.5, interval: .46, inkCost: .038, burst: 3, burstDelay: .075, burstAngle: .025,
    radius: .14, life: 1.7, reach: 29, recoil: .025, sound: 'tir-hippocampe',
  },
  { // corps à corps : un coup latéral, une seule cible. L'eau qu'il écrase au sol gicle un peu plus loin (`gicle` :
    // mètres depuis le pilote, dégâts). Portée depuis le pilote, murs compris.
    id: 'marteau', name: 'Marteau', kind: 'melee',
    damage: 85, windup: .16, recover: .55, interval: .7, range: 1.9, arc: 1.05, gicle: { r: 3.1, arc: .8, damage: 35 }, pace: 1.25, inkCost: 0, reach: 1.9, speed: 1, life: 1, radius: .3,
    recoil: .05, sound: 'tir-marteau',
  },
  { // fronde : une perle par tension. La tension fait la vitesse, donc la portée. Elle peint un fil fin sous elle.
    id: 'huitre', name: 'Huître', kind: 'sling',
    speed: 80, speedMin: 22, straight: 24, brake: 1.4, free: 44, weak: .8, damage: 25, chargeDamage: 45, chargeTime: .5, interval: .45,
    head: 1.4, inkCost: .03, chargeCost: .05, radius: .2, life: 3, reach: 38,
    recoil: .03, sound: 'tir-huitre',
  },
  { // lance-méduse : la méduse file presque droit. Le contact paralyse `time` secondes ; `rest` secondes de répit ensuite.
    id: 'meduse', name: 'Méduse', kind: 'lob',
    speed: 28, gravity: .5, lift: .05, damage: 40, head: 1.4, interval: .68, inkCost: .058, radius: .34, life: 1.6, reach: 16,
    shock: { time: 1, rest: 2.4, slow: .12 },
    recoil: .06, sound: 'tir-meduse',
  },
  { // seau : un seul trait d'eau, lancé d'un geste. Il passe par-dessus les obstacles ; une cible n'est touchée qu'une fois.
    id: 'nautile', name: 'Nautile', kind: 'lob', trait: true,
    speed: 19, gravity: 1.05, lift: .34, damage: 55, head: 1.3, interval: .7, inkCost: .072, drops: 12, radius: .32, life: 2.2, reach: 13,
    recoil: .06, sound: 'tir-nautile',
  },
  { // mitrailleuse à eau : détente tenue, le tuyau boit l'encre sous le poulpe ; relâchée, tout ce qu'il a bu part d'un
    // trait, `balles` tirs au plus. Sur l'eau alliée il se remplit en `chargeTime` s, ailleurs `sec` fois plus lentement, sur sa réserve.
    id: 'orque', name: 'Orque Turbo', kind: 'rafale',
    speed: 70, straight: 18, brake: 5, free: 22, weak: .55, damage: 8, head: 1.4, interval: .055, balles: 45, chargeTime: 1, sec: 2.2, elan: .13, repos: .28,
    inkCost: 0, chargeCost: .5, spread: .05, radius: .13, life: 1.5, reach: 22, recoil: .006, sound: 'tir-orque',
  },
];
export const MAIN_WEAPONS = [0, 5, 10, 1, 2, 11, 12, 13, 14, 15];
export const DEFAULT_WEAPON = 5;

const DAUPHINS = 0, ESPADON = 2, MARTEAU = 11, HUITRE = 12, MEDUSE = 13, NAUTILE = 14, ORQUE = 15;

/** Apparence : r rayon du ventre, l longueur, streak filet de queue, shed mètres entre deux gouttes perdues. */
const LOOK = {
  5: { r: .125, l: .8, streak: 1.2, shed: 3 },
  0: { r: .125, l: 1.15, streak: 2.1, shed: 4.5 },
  1: { r: .15, l: .75, streak: .5, shed: 3 },
  2: { r: .085, l: 1.6, streak: 0, shed: 3.5 },
  10: { r: .135, l: .7, streak: 1.3, shed: 4 },
  12: { r: .15, l: .2, streak: 0, shed: 2.2 },
  13: { r: .34, l: .5, streak: 0, shed: 1.2 },
  14: { r: .36, l: .6, streak: 0, shed: 1.6 },
  15: { r: .13, l: .5, streak: 0, shed: 6 },
};


/** Au-delà de cette distance, l'écart entre le canon et l'œil est rattrapé quoi qu'il arrive. */
const CONVERGE_MAX = 20;
/** Canon physique, identique sur toutes les machines : avant, droite, bas (depuis l'œil). */
const BARREL = [.55, .2, .14];

/** Traînées de la planche 04-Tirs/B : [longueur, largeur, ondulation, halo]. */
const STREAK = { 5: [1.2, .06, 0, .45], 0: [2.6, .055, .05, .55], 1: [1.5, .05, 0, .5], 2: [6, .09, 0, .75], 10: [2, .055, .03, .55], 12: [4.2, .11, .02, .7], 13: [.9, .12, .04, 0], 14: [.6, .1, 0, 0], 15: [1, .05, 0, .4] };
const SHOT = Object.fromEntries(Object.entries(SHOT_TINT).map(([k, h]) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [k, [c.r, c.g, c.b].map((v) => Math.pow(v / m, 1.7))]; }));
const V = () => new THREE.Vector3();
/** Eau laissée par arme : [rayon à l'impact, rayon des gouttes tombées en route, mètres entre deux]. */
const WETS = { 5: [1, .8, 1.15], 0: [1, .8, 1.2], 1: [1, .7, 1.5], 2: [1.4, 1.05, 1.3], 10: [1, .8, 1.2], 12: [.85, .42, .7], 13: [1.35, .6, 1.6], 14: [1.35, .85, 1.1], 15: [1, .85, 2.3] };
const DOWN = new THREE.Vector3(0, -1, 0), _drip = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _v = V(), _d = V(), _n = V(), _aim = V(), _right = V(), _barrel = V(), _muzzle = V(), _look = V(), _pos = V(), _vel = V();
const _color = new THREE.Color();
const _g = { acc: V(), up: null, source: null, strength: 0 };

const arches = new Map(); // salve -> gouttes visibles
const rafales = new Map(); // tireur -> perles de l'Orque, de la plus récente à la plus ancienne
let serial = 0; // numéro de départ, pour savoir si deux gouttes se suivent
const newProjectile = () => ({
  pos: V(), prev: V(), vel: V(), offset: V(), wallPoint: V(), wallNormal: V(), tint: [1, 1, 1],
});

export class Projectiles {
  constructor(scene, fx, game) {
    this.fx = fx;
    this.game = game;
    this.list = [];
    this.free = [];
    this.swings = []; // marteaux en mouvement
    fx.sources?.push(this);
  }

  /* ---------------------------------------------------------------- tir */

  /**
   * Tir complet d'un combattant : éventail, rafale, canon, son et souffle.
   * `pos`/`vel` viennent de l'œil : ce rayon fait foi pour les collisions.
   */
  launch(c, weapon, pos, vel, charge = 0) {
    if (!MAIN_WEAPONS.includes(weapon)) return;
    const w = WEAPONS[weapon];
    // Dauphins : la bouche de sortie alterne, un seul fuseau par tir.
    // En vue FPS, c'est le pistolet sur le point de reculer qui tire (`alt` bascule dans viewmodel.fire).
    const alt = c.isLocal ? this.game.viewmodel?.alt : undefined;
    c.shotSide = weapon !== DAUPHINS ? 0 : alt !== undefined ? (alt ? 0 : 1) : 1 - (c.shotSide || 0);
    if (w.kind === 'melee') { c.swing = { t: 0, done: false }; if (!this.swings.includes(c)) this.swings.push(c); return; }
    const count = w.burst || w.fan || w.drops || 1;
    const depart = ++serial, coup = w.trait ? new Set() : null; // un trait ne blesse chacun qu'une fois
    for (let i = 0; i < count; i++) {
      _vel.copy(vel);
      let delay = 0;
      const k = count > 1 ? i / (count - 1) - .5 : 0;
      if (w.kind === 'sling') _vel.normalize().multiplyScalar(w.speedMin + (w.speed - w.speedMin) * charge);
      else if (w.lift) { // en cloche ; le Nautile verse des gouttes liées, de moins en moins rapides : un seul trait
        if (w.drops) _vel.multiplyScalar(1 - i * .05);
        _vel.y += w.speed * w.lift * (1 - i * .03); delay = i * .011;
      } else if (w.burst) { _vel.applyAxisAngle(c.body.up, (i - 1) * w.burstAngle); delay = i * w.burstDelay; }
      else if (w.fan) _vel.applyAxisAngle(c.body.up, k * w.fanAngle);
      const p = this.spawn({ owner: c.id, team: c.team, weapon, pos, vel: _vel, color: c.color, charge, delay });
      p.shooter = c;
      p.salve = depart; // les gouttes d'une même salve forment une arche
      p.coup = coup;
      p.main = c.shotSide;
      p.rang = weapon === ORQUE ? c.rang = (c.rang || 0) + 1 : 0;
      p.lead = i === 0 || !!w.burst; // un souffle et un son par départ, pas par goutte
      if (p.delay <= 0) this._leaveBarrel(p);
    }
  }

  spawn(o) {
    if (!MAIN_WEAPONS.includes(o.weapon)) return null;
    const w = WEAPONS[o.weapon], charge = o.charge ?? 1;
    const p = this.free.pop() || newProjectile();
    p.owner = o.owner; p.team = o.team; p.weapon = o.weapon; p.w = w; p.color = o.color; p.charge = charge;
    p.pos.copy(o.pos); p.prev.copy(o.pos); p.vel.copy(o.vel); p.offset.set(0, 0, 0);
    p.delay = o.delay || 0;
    p.life = 0;
    p.maxLife = w.kind === 'charger' ? (w.rangeMin + (w.rangeMax - w.rangeMin) * charge) / w.speed : w.life;
    p.full = p.damage = w.damage + (w.chargeDamage || 0) * charge;
    p.straight = (w.straight || 0) * (w.kind === 'sling' ? charge * charge : 1); p.head = false;
    p.fall = 0; p.serial = ++serial;
    p.alive = true;
    p.bounced = false;
    p.travelled = 0;
    p.converge = CONVERGE_MAX;
    p.ahead = 0; // distance œil → canon : la traîne ne remonte jamais derrière la buse
    p.wallAt = Infinity;
    p.shooter = null; p.coup = null; p.main = 0; p.lead = false;
    p.shedAt = 3;
    p.dripAt = .8; // première goutte aux pieds du tireur : la piste commence sous lui
    p.seed = Math.random() * 6.28;
    _color.set(o.color);
    p.tint[0] = _color.r; p.tint[1] = _color.g; p.tint[2] = _color.b;
    this.list.push(p);
    return p;
  }

  /** Bouche du canon affichée : modèle à l'écran si possible, sinon un point plausible près de l'œil. */
  _muzzleOf(c, main, eye, dir, out) {
    const g = this.game;
    let ok = false;
    if (c.isLocal) {
      const vm = g.viewmodel;
      if (vm?.muzzleWorld) ok = !!vm.muzzleWorld(g.camera, out, main);
      else {
        const muzzle = vm?.weapons?.[vm.shown]?.muzzle;
        if (muzzle) {
          // La vue FPS a sa propre caméra : on ramène le point dans la perspective du monde.
          // Certains modèles ne rattachent pas leur repère au groupe : on passe par le maillage.
          const mesh = vm.weapons[vm.shown].mesh;
          if (muzzle.parent) muzzle.getWorldPosition(out);
          else mesh.localToWorld(out.copy(muzzle.position));
          if (main) out.x = -Math.abs(out.x);
          const ratio = Math.tan(g.camera.fov * Math.PI / 360) / Math.tan(vm.camera.fov * Math.PI / 360);
          out.x *= ratio; out.y *= ratio;
          out.applyQuaternion(g.camera.quaternion).add(g.camera.position);
          ok = true;
        }
      }
    } else if (c.model?.muzzleWorld) ok = !!c.model.muzzleWorld(out, main);
    if (ok && out.distanceToSquared(eye) < 9) return out;
    _right.crossVectors(dir, c.body.up).normalize();
    return out.copy(eye).addScaledVector(dir, .7).addScaledVector(_right, main ? -.26 : .26).addScaledVector(c.body.up, -.22);
  }

  /** Départ réel d'une goutte : écart visuel canon → œil, convergence, et mur entre le canon et la mire. */
  _leaveBarrel(p) {
    const c = p.shooter, arena = this.game.arena;
    _look.copy(p.vel).normalize();
    this._muzzleOf(c, p.main, p.pos, _look, _muzzle);

    let vu = false; // l'œil voit la cible : un coin de mur devant le canon ne lui vole pas le tir
    let far = arena.raycast(p.pos, _look, 60)?.t ?? 60;
    for (const o of this.game.combatants) {
      if (!o.alive || o.team === p.team) continue;
      _d.subVectors(o.renderPos, p.pos);
      const along = _d.dot(_look);
      if (along > 0 && along < far && _d.lengthSq() - along * along < .8) { far = along; vu = true; }
    }
    far = Math.min(far, CONVERGE_MAX);
    p.converge = Math.max(1.2, far);
    p.offset.subVectors(_muzzle, p.pos);
    // L'avance du canon est absorbée par la vitesse ; seul l'écart latéral est à rattraper.
    p.ahead = Math.max(0, p.offset.dot(_look));
    p.offset.addScaledVector(_look, -p.offset.dot(_look));

    // Contrôle d'obstacle depuis un canon canonique : même verdict chez tous les joueurs.
    _right.crossVectors(_look, c.body.up).normalize();
    _barrel.copy(p.pos).addScaledVector(_look, BARREL[0]).addScaledVector(_right, BARREL[1]).addScaledVector(c.body.up, -BARREL[2]);
    _aim.copy(p.pos).addScaledVector(_look, far).sub(_barrel);
    const reach = _aim.length();
    // Un obstacle tout près de la mire est la cible elle-même : on ne bloque que nettement avant.
    if (far > 1.6 && !vu) {
      const h = arena.raycast(_barrel, _aim.multiplyScalar(1 / reach), reach * .72);
      if (h && h.t > .02) {
        p.wallAt = h.t + BARREL[0];
        p.wallPoint.copy(h.point);
        p.wallNormal.copy(h.normal);
      }
    }
    if (!p.lead) return;
    this.fx.muzzle(_muzzle, _look, p.color, p.weapon);
    this._shotSound(c, p);
  }

  _shotSound(c, p) {
    const audio = this.game.audio;
    if (c.isLocal) audio.play(p.w.sound, { charge: p.charge, prio: 3 });
    else {
      const foe = c.team !== this.game.local?.team;
      audio.play(p.w.sound, { charge: p.charge, position: p.pos, volume: foe ? .8 : .45, prio: foe ? 2 : 1 });
    }
  }

  /* -------------------------------------------------------- simulation */

  update(dt) {
    const arena = this.game.arena;
    const bodies = this.game.combatants;
    this._swing(dt);
    for (const p of this.list) {
      const w = p.w;
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay > 0) continue;
        if (p.shooter) this._leaveBarrel(p);
      }
      p.life += dt;
      arena.gravityAt(p.pos, _g);
      if (w.straight) this._fly(p, dt);
      else p.vel.addScaledVector(_g.acc, w.gravity * dt);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      const segLen = p.prev.distanceTo(p.pos);
      p.travelled += segLen;
      this._drip(p, segLen);

      // Collision balayée entre deux pas : le premier contact l'emporte.
      let hitBody = null, hitT = 2, tete = false;
      for (const c of bodies) {
        if (!c.alive || c.team === p.team || p.coup?.has(c.id)) continue;
        const h = touche(c, p.prev, p.pos, w.radius, this.game.time);
        if (h && h.t < hitT) { hitT = h.t; hitBody = c; tete = h.tete; }
      }
      let worldHit = null;
      if (segLen > 1e-5) {
        if (p.travelled >= p.wallAt) {
          const t = Math.max(0, 1 - (p.travelled - p.wallAt) / segLen);
          if (t < hitT) { worldHit = p; hitBody = null; hitT = t; }
        }
        _n.subVectors(p.pos, p.prev).multiplyScalar(1 / segLen);
        const h = arena.raycast(p.prev, _n, segLen + w.radius);
        if (h) {
          const t = Math.min(1, h.t / segLen);
          if (t < hitT) { worldHit = h; hitBody = null; hitT = t; }
        }
      }

      if (hitBody) {
        p.pos.lerpVectors(p.prev, p.pos, hitT);
        this._impactBody(p, hitBody, tete);
      } else if (worldHit) {
        const byBarrel = worldHit === p;
        const normal = byBarrel ? p.wallNormal : worldHit.normal;
        p.pos.copy(byBarrel ? p.wallPoint : worldHit.point).addScaledVector(normal, 0.03);
        p.wallAt = Infinity;
        this._impactWorld(p, normal);
      } else if (p.life > p.maxLife || (w.max && p.travelled > w.max)) {
        p.alive = false;
        for (let i = 0; i < 3; i++) this.fx.shed(p.pos, p.vel, LOOK[p.weapon].r * .5);
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.alive) continue;
      p.shooter = null;
      this.free.push(p);
      this.list[i] = this.list[this.list.length - 1];
      this.list.pop();
    }
  }

  /** Coups de marteau en cours. `c.gesture` porte l'avancée du geste (0..1) : les deux vues l'animent avec. */
  _swing(dt) {
    for (let i = this.swings.length - 1; i >= 0; i--) {
      const c = this.swings[i], s = c.swing, w = WEAPONS[MARTEAU];
      if (!s || !c.alive || c.weaponType !== MARTEAU) { c.swing = null; c.gesture = 0; this.swings.splice(i, 1); continue; }
      s.t += dt; c.gesture = Math.min(1, s.t / w.interval);
      if (!s.done && s.t >= w.windup) { s.done = true; this._strike(c, w); }
      if (s.t >= w.interval) { c.swing = null; c.gesture = 0; this.swings.splice(i, 1); }
    }
  }

  /** Une cible au plus : la plus proche devant, à portée de bras, sans mur entre les deux. */
  _strike(c, w) {
    const { arena } = this.game, from = c.renderPos, look = _look.copy(c.look).setY(0).normalize();
    let hit = null, best = w.range;
    for (const o of this.game.combatants) {
      if (!o.alive || o.team === c.team) continue;
      _d.subVectors(o.renderPos, from);
      const gap = _d.length() - o.body.radius, flat = Math.hypot(_d.x, _d.z);
      if (gap > best || Math.abs(_d.y) > 1.3 || (flat > .5 && (_d.x * look.x + _d.z * look.z) / flat < Math.cos(w.arc))) continue;
      if (!arena.lineOfSight(_pos.copy(from).addScaledVector(c.body.up, .2), o.renderPos)) continue;
      hit = o; best = gap;
    }
    this.game.audio.play(w.sound, c.isLocal ? { charge: hit ? 1 : 0, prio: 3 } : { charge: hit ? 1 : 0, position: from, volume: .7 });
    this._gicle(c, w, look, hit);
    if (!hit) {
      const wall = arena.raycast(from, look, w.range);
      if (wall) this.fx.impact(wall.point, wall.normal, c.color, MARTEAU);
      return;
    }
    _d.subVectors(hit.renderPos, from).normalize();
    _pos.copy(from).addScaledVector(_d, Math.max(.2, best)); _pos.y += .15;
    _v.crossVectors(c.body.up, look).addScaledVector(look, .5).normalize(); // il pousse vers la gauche, sens du geste
    _color.set(c.color);
    this.fx.hitBody(_pos, _v, hit.color, c.color, .8);
    this.game.onProjectileHit({ owner: c.id, shooter: c, team: c.team, weapon: MARTEAU, w, pos: _pos, vel: _v }, hit, w.damage, _v);
  }

  /** Le marteau s'écrase : l'eau gicle au sol, juste devant, et mouille ceux que la tête a manqués de peu. */
  _gicle(c, w, look, hit) {
    const { arena } = this.game, g = w.gicle, sol = arena.raycast(_pos.copy(c.renderPos).addScaledVector(look, 1.35), DOWN, 2.2);
    if (!sol) return;
    const p = sol.point.clone();
    this.game.wetHit(c.team, p, sol.normal, 1.15);
    const loin = arena.raycast(_pos.copy(p).addScaledVector(look, .95).setY(p.y + .6), DOWN, 1.4);
    if (loin) this.game.wetHit(c.team, loin.point, loin.normal, .7);
    this.fx.gicle(p, look, c.color);
    for (const o of this.game.combatants) {
      if (o === hit || !o.alive || o.team === c.team) continue;
      _d.subVectors(o.renderPos, c.renderPos);
      const flat = Math.hypot(_d.x, _d.z);
      if (flat - o.body.radius > g.r || _d.y > 1 || _d.y < -1.3 || (flat > .5 && (_d.x * look.x + _d.z * look.z) / flat < Math.cos(g.arc))) continue;
      if (!arena.lineOfSight(_aim.copy(c.renderPos).addScaledVector(c.body.up, .2), o.renderPos)) continue;
      const dir = _d.clone().setY(0).normalize();
      this.fx.hitBody(o.renderPos, dir, o.color, c.color, .5);
      this.game.onProjectileHit({ owner: c.id, shooter: c, team: c.team, weapon: MARTEAU, w, pos: p, vel: dir }, o, g.damage, dir);
    }
  }

  /** Gouttes tombées en route : elles dessinent la piste sous le tir, à distances fixes, donc pareil chez tous. */
  _drip(p, segLen) {
    const [, r, gap] = WETS[p.weapon] ?? WETS[5];
    while (p.travelled >= p.dripAt) {
      if (p.wallAt < p.dripAt) return;
      const k = segLen > 1e-5 ? 1 - (p.travelled - p.dripAt) / segLen : 1;
      p.dripAt += gap;
      _drip.lerpVectors(p.prev, p.pos, Math.max(0, k));
      const floor = this.game.arena.raycast(_drip, DOWN, 3.2);
      if (floor) this.game.wetHit(p.team, floor.point, floor.normal, r);
    }
  }

  /** Ligne droite, freinage, puis chute libre : la portée se lit à l'œil et le tir finit toujours au sol. */
  _fly(p, dt) {
    const w = p.w, late = p.travelled - p.straight;
    if (late <= 0) return;
    p.fall += dt;
    const flat = Math.hypot(p.vel.x, p.vel.z), speed = p.vel.length();
    if (speed > w.free && p.fall < .5) p.vel.multiplyScalar(Math.max(w.free / speed, Math.exp(-w.brake * dt)));
    else if (flat > .1) { p.vel.x *= 1 - .9 * dt; p.vel.z *= 1 - .9 * dt; }
    p.vel.addScaledVector(_g.acc, Math.min(1.15, .35 + p.fall * 4) * (w.drop || 1) * dt);
    p.damage = p.full * Math.max(w.weak, 1 - p.fall * 1.6);
  }

  _impactBody(p, c, tete) {
    p.alive = false;
    p.coup?.add(c.id);
    const game = this.game, dir = _look.copy(p.vel).normalize();
    if (p.w.head && tete) { p.head = true; p.damage *= p.w.head; this.fx.encre.etoile(p.pos, .8); }
    if (p.w.shock) claque(this.fx, p.pos, dir, p.team === this.game.local?.team ? SHOT[13] : p.tint);
    this.fx.hitBody(p.pos, dir, c.color, p.color, p.w.kind === 'charger' ? 1 + p.charge * .6 : 1);
    game.onProjectileHit(p, c, Math.max(1, Math.round(p.damage)), dir);
  }

  _impactWorld(p, normal) {
    this.game.wetHit(p.team, p.pos, normal, WETS[p.weapon][0] * (p.w.kind === 'charger' ? .7 + .3 * p.charge : 1));
    p.alive = false;
    if (p.w.shock) averse(this.fx, p.pos, normal, p.tint);
    this.fx.impact(p.pos, normal, p.color, p.weapon);
    this.game.audio.play('impact-decor', { position: p.pos });
  }

  /* ------------------------------------------------------------ dessin */

  draw(water, fx) {
    if (this.cache) return; // une revue d'élimination est à l'écran : elle a ses propres tirs
    const myTeam = this.game.local?.team;
    const time = this.game.time;
    arches.clear(); rafales.clear();
    for (const p of this.list) {
      if (p.delay > 0) continue;
      // Alliés : couleur de l'arme (planche 04-Tirs). Adversaires : couleur d'équipe et liseré franc.
      const foe = p.team !== myTeam, accent = foe ? 1 : .55, look = LOOK[p.weapon], [r, g, b] = foe ? p.tint : SHOT[p.weapon], hue = foe ? 0 : .82;
      const out = Math.max(0, p.travelled - p.ahead); // trajet depuis la buse
      const left = Math.max(0, 1 - p.travelled / p.converge);
      _pos.copy(p.pos).addScaledVector(p.offset, left);
      _d.copy(p.vel).normalize();
      if (left > 0) _d.addScaledVector(p.offset, -1 / p.converge).normalize();
      const fade = Math.min(1, (p.maxLife - p.life) / (p.maxLife * .12) + .15);
      const wob = time * 34 + p.seed;
      // L'eau gonfle en sortant sous pression : l'écran n'est jamais masqué par son propre tir.
      const swell = Math.min(1, .4 + p.travelled * .17) * fade;
      // En chute, la goutte s'arrondit et grossit : on voit que le tir est à bout de portée.
      const tired = Math.min(1, p.fall * 3);
      let rad = look.r * swell * (1 + tired * .45), len = look.l * (1 - tired * .4);
      const x = _pos.x, y = _pos.y, z = _pos.z, dx = _d.x, dy = _d.y, dz = _d.z;

      if (p.travelled > p.shedAt) {
        p.shedAt = p.travelled + look.shed * (.7 + Math.random() * .6);
        fx.shed(_pos, p.vel, Math.min(.06, look.r * .35));
      }

      // Halo et traînée à la couleur de l'arme ; le corps de la goutte garde l'accent d'équipe.
      const [sl, sw, wave, halo] = STREAK[p.weapon], long = Math.min(sl, out);
      if (long > .1) fx.sprites.ribbons.streak(x, y, z, dx, dy, dz, long, sw * swell * (foe ? 1.25 : 1), foe ? p.tint : SHOT[p.weapon], wave, wob);
      if (halo) fx.sprites.head(x, y, z, p.weapon, halo * swell);

      if (p.weapon === ESPADON) {
        rad *= 1 + p.charge * .6;
        len = Math.min(len + 3.4 * p.charge, .25 + out);
        water.lance.put(x, y, z, dx, dy, dz, rad, rad, len, r, g, b, hue, accent);
        const back = len * .62;
        water.ring.put(x - dx * back, y - dy * back, z - dz * back, dx, dy, dz, rad * 2.1, rad * 2.1, rad * 2.1, r, g, b, .15, 0, 1.2, wob);
        continue;
      }
      if (p.weapon === HUITRE) { // la perle : nacre blanche, liseré d'équipe, un filet derrière elle
        const R = rad / swell * fade * 1.1, q = wob * .4;
        water.bead.put(x, y, z, Math.sin(q), Math.cos(q), 0, R, R, R, .98, .9, 1, 1);
        water.bead.put(x - R * .3, y + R * .55, z, 0, 1, 0, R * .3, R * .3, R * .2, 1.6, 1.6, 1.7, 1); // reflet de nacre
        for (let i = 0; i < 2; i++) water.ring.put(x, y, z, Math.sin(q + i * 1.57), Math.cos(q + i * 1.57) * .6, Math.cos(q * .7 + i), R * 1.6, R * 1.6, R * 1.6, r, g, b, 1, 0, .75, 0);
        const n = Math.min(7, out * 2.2) | 0; // le collier : la peinture qu'elle laisse derrière elle
        for (let i = 1; i <= n; i++) { const e = i * .34, a = wob * .5 + i * .9, k = R * .24 * Math.min(1, i * .5), s = R * (.52 - i * .055); water.bead.put(x - dx * e - dz * Math.sin(a) * k, y - dy * e + Math.cos(a) * k, z - dz * e + dx * Math.sin(a) * k, dx, dy, dz, s, s, s * 1.5, r, g, b, 1); }
        continue;
      }
      if (p.weapon === ORQUE) { let l = rafales.get(p.owner); if (!l) rafales.set(p.owner, l = { c: p.tint, qui: p.shooter, pts: [] }); l.pts.push([x, y, z, rad, p.rang, dx, dy, dz, p.life]); continue; }
      if (p.weapon === NAUTILE) { let l = arches.get(p.salve); if (!l) arches.set(p.salve, l = { c: foe ? p.tint : SHOT[14], g: p.seed, pts: [] }); l.pts.push([x, y, z, rad, p.serial]); continue; }
      if (p.weapon === MEDUSE) { voler(fx, x, y, z, p.vel, rad * (.55 + .45 * Math.min(1, out * .8)), foe ? p.tint : SHOT[13], time, p.seed); continue; }

      len = Math.min(len, .2 + out * .8);
      const squash = .05 * Math.sin(wob);
      water.drop.put(x, y, z, dx, dy, dz, rad * (1 + squash), rad * (1 - squash), len * (1 - squash * .6), r, g, b, hue, accent);

      const back = len * .8;
      if (look.streak) { // filet d'eau étiré derrière la queue
        const s = Math.min(look.streak, Math.max(0, out - back) * .8);
        const q = back + s * .45;
        water.bead.put(x - dx * q, y - dy * q, z - dz * q, dx, dy, dz, rad * .3, rad * .3, s * .5, r, g, b, accent * .7);
      }
    }
    // Espadon en charge : un trait de visée que tout le monde voit, sauf le tireur
    for (const c of this.game.combatants) {
      if (c.isLocal || !c.alive || c.weaponType !== ESPADON || !(c.charge > .15) || !c.model?.root.visible) continue;
      c.model.muzzleWorld(_muzzle, 0); _look.copy(c.look);
      const l = this.game.arena.raycast(_muzzle, _look, 60)?.t ?? 60, k = c.charge; _color.set(c.color);
      fx.sprites.ribbons.streak(_muzzle.x + _look.x * l, _muzzle.y + _look.y * l, _muzzle.z + _look.z * l, _look.x, _look.y, _look.z, l, .012 + .022 * k, [_color.r, _color.g, _color.b], 0, 0);
      water.ring.put(_muzzle.x + _look.x * l, _muzzle.y + _look.y * l, _muzzle.z + _look.z * l, _look.x, _look.y, _look.z, .22 - .12 * k, .22 - .12 * k, .1, _color.r, _color.g, _color.b, 1, 0, .8, time * 4);
    }
    for (const l of rafales.values()) { // un seul jet de grosses perles serrées, cerclé d'anneaux d'écume
      l.pts.sort((a, b) => b[4] - a[4]);
      const [n0] = l.pts;
      if (n0[8] < .1 && l.qui?.alive) { n0[5] && this._muzzleOf(l.qui, 0, l.qui.eye, _look.set(n0[5], n0[6], n0[7]), _muzzle); l.pts.unshift([_muzzle.x, _muzzle.y, _muzzle.z, n0[3] * .8, n0[4] + 1, n0[5], n0[6], n0[7], 0]); }
      for (let i = 0; i < l.pts.length; i++) {
        const a = l.pts[i], b = l.pts[i + 1], d = b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : 0;
        if (a[4] % 3 === 0 && a[8] > .02) { const R = .26 + Math.min(.22, a[8] * .7); water.ring.put(a[0], a[1], a[2], a[5], a[6], a[7], R, R, R * .5, .95, .98, 1, 0, 0, .5, time * 9 + a[4]); }
        if (!b || a[4] - b[4] !== 1 || d > 7) { water.bead.put(a[0], a[1], a[2], a[5], a[6], a[7], a[3], a[3], a[3] * 1.5, ...l.c, 1); continue; }
        const n = Math.max(1, Math.min(12, Math.round(d / .33)));
        for (let k = 0; k < n; k++) { const u = k / n, s = (a[3] + (b[3] - a[3]) * u) * (.78 + .3 * Math.sin((a[4] * 5 - k) * 1.9 + time * 30)), o = .035 * Math.sin(k * 2.3 + a[4] + time * 22); water.bead.put(a[0] + (b[0] - a[0]) * u - a[7] * o, a[1] + (b[1] - a[1]) * u + o * .6, a[2] + (b[2] - a[2]) * u + a[5] * o, a[5], a[6], a[7], s, s, s * 1.35, ...l.c, 1); }
      }
    }
    for (const l of arches.values()) { // une goutte perdue (mur, cible) coupe l'arche en deux
      l.pts.sort((a, b) => a[4] - b[4]);
      for (let i = 0; i < l.pts.length;) {
        let j = i + 1; while (j < l.pts.length && l.pts[j][4] === l.pts[j - 1][4] + 1) j++;
        if (j - i > 1) fx.arche.trace(l.pts.slice(i, j), l.c, l.g);
        else { const [x, y, z, r] = l.pts[i]; water.bead.put(x, y, z, 0, 1, 0, r * .8, r * .8, r * .8, l.c[0], l.c[1], l.c[2], 1); }
        i = j;
      }
    }
  }

  clear() {
    for (const p of this.list) { p.shooter = null; this.free.push(p); }
    this.list.length = 0;
    for (const c of this.swings) { c.swing = null; c.gesture = 0; }
    this.swings.length = 0;
  }
}
