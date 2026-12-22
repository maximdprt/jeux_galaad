import * as THREE from 'three';
import { SHOT_TINT } from '../fx/palette.js';

/**
 * Armes. L'index dans ce tableau est l'identifiant réseau : 3 et 4 (bombe, super-attaque)
 * sont retirés du jeu mais leur place reste réservée.
 * `radius` est le rayon de collision ; l'apparence est réglée à part, dans LOOK.
 */
export const WEAPONS = [
  {
    id: 'squirt', name: 'Dauphins', kind: 'shooter',
    speed: 75, gravity: 0.13, damage: 23, interval: 0.127, inkCost: 0.011,
    spread: 0.036, radius: 0.14, life: 1.05,
    recoil: 0.01, sound: 'tir-dauphins',
  },
  {
    id: 'roller', name: 'Manta', kind: 'shooter',
    speed: 38, gravity: .55, damage: 20, interval: 0.6, inkCost: 0.08, fan: 7, fanAngle: 0.7,
    radius: 0.2, life: .93,
    recoil: 0.03, sound: 'tir-manta',
  },
  {
    id: 'charger', name: 'Espadon', kind: 'charger',
    speed: 170, gravity: 0.05, damage: 40, chargeDamage: 100, chargeTime: 0.9, interval: 0.25,
    inkCost: 0.05, chargeCost: 0.13, radius: 0.12,
    rangeMin: 20, rangeMax: 62, recoil: 0.04, sound: 'tir-espadon',
  },
  null,
  null,
  {
    id: 'smg', name: 'Requin', kind: 'shooter',
    speed: 82, gravity: 0.09, damage: 16, interval: 0.084, inkCost: 0.008,
    spread: 0.11, radius: 0.12, life: 0.64,
    recoil: 0.006, sound: 'tir-requin',
  },
  {
    id: 'blaster', name: 'Homard', kind: 'blaster',
    speed: 34, gravity: 0.5, damage: 108, splash: 2.4, interval: 0.85, inkCost: 0.09,
    spread: 0.01, radius: 0.32, life: 0.55, knock: 6,
    recoil: 0.06, sound: 'tir-homard',
  },
  {
    id: 'resonance', name: 'Résonance', kind: 'shooter',
    speed: 56, gravity: .13, damage: 42, interval: .29, inkCost: .029,
    radius: .16, life: 1.55, recoil: .016, sound: 'tir-resonance',
  },
  {
    id: 'meduse', name: 'Anguille', kind: 'shooter',
    speed: 50, gravity: .16, damage: 32, chainDamage: 22, chainRange: 6.5, interval: .24, inkCost: .026,
    radius: .22, life: .56, recoil: .01, sound: 'tir-anguille',
  },
  {
    id: 'eclipse', name: 'Éclipse', kind: 'charger',
    speed: 39, gravity: .13, damage: 42, chargeDamage: 78, chargeTime: .85, interval: .34,
    inkCost: .055, chargeCost: .11, radius: .34,
    rangeMin: 19, rangeMax: 48, recoil: .045, sound: 'tir-eclipse',
  },
  {
    id: 'naja', name: 'Hippocampe', kind: 'shooter',
    speed: 72, gravity: .16, damage: 26, interval: .46, inkCost: .038, burst: 3, burstDelay: .075, burstAngle: .025,
    radius: .14, life: 1, recoil: .021, sound: 'tir-hippocampe',
  },
];
export const MAIN_WEAPONS = [7, 8, 9, 10, 0, 1, 2, 5, 6];

const DAUPHINS = 0, ESPADON = 2, HOMARD = 6, RESONANCE = 7, ANGUILLE = 8, ECLIPSE = 9;

/** Apparence : r rayon du ventre, l longueur, streak filet de queue, shed mètres entre deux gouttes perdues. */
const LOOK = {
  5: { r: .085, l: 1.15, streak: 2.6, shed: 5 },
  0: { r: .125, l: 1.15, streak: 2.1, shed: 4.5 },
  1: { r: .15, l: .75, streak: .5, shed: 3 },
  2: { r: .085, l: 1.6, streak: 0, shed: 3.5 },
  6: { r: .29, l: 1.4, streak: .5, shed: 1 },
  8: { r: .13, l: 1, streak: 0, shed: 3 },
  10: { r: .135, l: .7, streak: 1.3, shed: 4 },
  7: { r: .135, l: 1.05, streak: 1, shed: 4 },
  9: { r: .34, l: .8, streak: 0, shed: 2 },
};

/** Au-delà de cette distance, l'écart entre le canon et l'œil est rattrapé quoi qu'il arrive. */
const CONVERGE_MAX = 20;
/** Canon physique, identique sur toutes les machines : avant, droite, bas (depuis l'œil). */
const BARREL = [.55, .2, .14];
const TURN_MIN = .7, TURN_MAX = 2.1; // courbure de l'Éclipse, rad/s, selon la charge

/** Traînées de la planche 04-Tirs/B : [longueur, largeur, ondulation, halo]. */
const STREAK = { 5: [2.4, .05, 0, .5], 0: [2.6, .055, .05, .55], 1: [1.5, .05, 0, .5], 2: [6, .09, 0, .75], 6: [2.6, .16, 0, 1.5], 8: [2.2, .06, .13, .65], 10: [2, .055, .03, .55], 7: [2.4, .07, .04, .7], 9: [2.8, .08, 0, 1.2] };
const SHOT = Object.fromEntries(Object.entries(SHOT_TINT).map(([k, h]) => { const c = new THREE.Color(h), m = Math.max(c.r, c.g, c.b); return [k, [c.r, c.g, c.b].map((v) => Math.pow(v / m, 1.7))]; }));
const V = () => new THREE.Vector3();
/** Eau laissée par arme : [rayon à l'impact, rayon des gouttes tombées en route, mètres entre deux]. */
const WETS = { 5: [1, .8, 1.15], 0: [1, .8, 1.2], 1: [1, .7, 1.5], 2: [1.4, 1.05, 1.3], 6: [2, .85, 1.3], 8: [1.05, .8, 1.25], 10: [1, .8, 1.2], 7: [1.2, .85, 1.3], 9: [2.1, 1, 1.4] };
const DOWN = new THREE.Vector3(0, -1, 0), _drip = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _v = V(), _d = V(), _n = V(), _aim = V(), _right = V(), _barrel = V(), _muzzle = V(), _look = V(), _pos = V(), _vel = V();
const _color = new THREE.Color();
const _g = { acc: V(), up: null, source: null, strength: 0 };

/** Segment p0→p1 contre la sphère (c, r). Renvoie t dans [0,1] ou -1. */
function segSphere(p0, p1, c, r) {
  _d.subVectors(p1, p0);
  const a = _d.lengthSq();
  _v.subVectors(p0, c);
  const b = _v.dot(_d);
  const cc = _v.lengthSq() - r * r;
  if (cc <= 0) return 0;
  if (a < 1e-12) return -1;
  const disc = b * b - a * cc;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 ? t : -1;
}

const newProjectile = () => ({
  pos: V(), prev: V(), vel: V(), offset: V(), wallPoint: V(), wallNormal: V(), tint: [1, 1, 1],
});

export class Projectiles {
  constructor(scene, fx, game) {
    this.fx = fx;
    this.game = game;
    this.list = [];
    this.free = [];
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
    const count = w.burst || w.fan || 1;
    for (let i = 0; i < count; i++) {
      _vel.copy(vel);
      if (w.burst) _vel.applyAxisAngle(c.body.up, (i - 1) * w.burstAngle);
      if (w.fan) _vel.applyAxisAngle(c.body.up, (i / (w.fan - 1) - .5) * w.fanAngle);
      const p = this.spawn({ owner: c.id, team: c.team, weapon, pos, vel: _vel, color: c.color, charge, delay: w.burst ? i * w.burstDelay : 0 });
      p.shooter = c;
      p.main = c.shotSide;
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
    p.damage = w.kind === 'charger' ? w.damage + w.chargeDamage * charge : w.damage;
    p.alive = true;
    p.bounced = false;
    p.travelled = 0;
    p.converge = CONVERGE_MAX;
    p.ahead = 0; // distance œil → canon : la traîne ne remonte jamais derrière la buse
    p.wallAt = Infinity;
    p.shooter = null; p.main = 0; p.lead = false;
    p.target = null; p.nextSeek = 0;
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

    let far = arena.raycast(p.pos, _look, CONVERGE_MAX)?.t ?? CONVERGE_MAX;
    for (const o of this.game.combatants) {
      if (!o.alive || o.team === p.team) continue;
      _d.subVectors(o.renderPos, p.pos);
      const along = _d.dot(_look);
      if (along > 0 && along < far && _d.lengthSq() - along * along < .8) far = along;
    }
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
    if (far > 1.6) {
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
    for (const p of this.list) {
      const w = p.w;
      if (p.delay > 0) {
        p.delay -= dt;
        if (p.delay > 0) continue;
        if (p.shooter) this._leaveBarrel(p);
      }
      p.life += dt;
      if (p.weapon === ECLIPSE) this._steer(p, bodies, dt);
      arena.gravityAt(p.pos, _g);
      p.vel.addScaledVector(_g.acc, w.gravity * dt);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      const segLen = p.prev.distanceTo(p.pos);
      p.travelled += segLen;
      this._drip(p, segLen);

      // Collision balayée entre deux pas : le premier contact l'emporte.
      let hitBody = null, hitT = 2;
      for (const c of bodies) {
        if (!c.alive || c.team === p.team) continue;
        const t = segSphere(p.prev, p.pos, c.renderPos, c.body.radius + w.radius + 0.1);
        if (t >= 0 && t < hitT) { hitT = t; hitBody = c; }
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
        this._impactBody(p, hitBody);
      } else if (worldHit) {
        const byBarrel = worldHit === p;
        const normal = byBarrel ? p.wallNormal : worldHit.normal;
        p.pos.copy(byBarrel ? p.wallPoint : worldHit.point).addScaledVector(normal, 0.03);
        p.wallAt = Infinity;
        this._impactWorld(p, normal);
      } else if (p.life > p.maxLife) {
        if (w.kind === 'blaster') this._explode(p, _n.copy(p.vel).normalize().negate());
        else {
          p.alive = false;
          for (let i = 0; i < 3; i++) this.fx.shed(p.pos, p.vel, LOOK[p.weapon].r * .5);
        }
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (p.alive) continue;
      p.shooter = p.target = null;
      this.free.push(p);
      this.list[i] = this.list[this.list.length - 1];
      this.list.pop();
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

  /** Éclipse : tourne vers la cible visible la mieux alignée, sans dépasser sa courbure maximale. */
  _steer(p, bodies, dt) {
    if (p.life >= p.nextSeek) {
      p.nextSeek = p.life + .06;
      p.target = null;
      let best = .78;
      for (const c of bodies) {
        if (!c.alive || c.team === p.team) continue;
        _v.subVectors(c.renderPos, p.pos);
        const range = _v.length() || 1;
        const align = _v.multiplyScalar(1 / range).dot(p.vel) / p.w.speed;
        if (align > best && !this.game.arena.raycast(p.pos, _v, range - .04)) { best = align; p.target = c; }
      }
    }
    if (!p.target?.alive) return;
    const speed = p.w.speed;
    _v.subVectors(p.target.renderPos, p.pos).normalize();
    _d.copy(p.vel).normalize();
    const angle = _d.angleTo(_v);
    if (angle < 1e-4) return;
    const step = Math.min(angle * (1 - Math.exp(-dt * (1 + 5 * p.charge))), (TURN_MIN + (TURN_MAX - TURN_MIN) * p.charge) * dt);
    p.vel.copy(_d).applyAxisAngle(_right.crossVectors(_d, _v).normalize(), step).multiplyScalar(speed);
  }

  _impactBody(p, c) {
    if (p.w.kind === 'blaster') { this._explode(p, _n.copy(p.vel).normalize().negate()); return; }
    p.alive = false;
    const game = this.game, dir = _look.copy(p.vel).normalize();
    this.fx.hitBody(p.pos, dir, c.color);
    if (c.hero === 2) this.fx.passive(2, c.renderPos, dir);
    game.onProjectileHit(p, c, p.damage, dir);
    if (p.weapon !== ANGUILLE) return;

    // Filament : la cible visible la plus proche de la première, jamais à travers un mur.
    let next = null, range = p.w.chainRange;
    for (const other of game.combatants) {
      if (other === c || !other.alive || other.team === p.team) continue;
      const d = other.renderPos.distanceTo(c.renderPos);
      if (d < range && game.arena.lineOfSight(c.renderPos, other.renderPos)) { next = other; range = d; }
    }
    if (!next) return;
    this.fx.arc(c.renderPos, next.renderPos, p.color);
    dir.subVectors(next.renderPos, c.renderPos).normalize();
    this.fx.hitBody(_pos.copy(next.renderPos).addScaledVector(dir, -next.body.radius), dir, next.color);
    game.audio.play('filament', { position: next.renderPos });
    game.onProjectileHit(p, next, p.w.chainDamage, dir);
  }

  _impactWorld(p, normal) {
    if (p.w.kind === 'blaster') { this._explode(p, normal); return; }
    this.game.wetHit(p.team, p.pos, normal, WETS[p.weapon][0] * (p.w.kind === 'charger' ? .7 + .3 * p.charge : 1));
    this.fx.impact(p.pos, normal, p.color, p.weapon);
    if (p.weapon === RESONANCE && !p.bounced) {
      p.bounced = true;
      p.vel.reflect(normal);
      p.pos.addScaledVector(normal, .12);
      p.offset.set(0, 0, 0);
      p.travelled = 0;
      p.dripAt = 1;
      this.game.audio.play('ricochet', { position: p.pos });
      return;
    }
    p.alive = false;
    this.game.audio.play('impact-decor', { position: p.pos });
  }

  _explode(p, normal) {
    p.alive = false;
    const w = p.w;
    this.game.wetHit(p.team, p.pos, normal, WETS[p.weapon]?.[0] ?? 1.5);
    this.fx.impact(p.pos, normal, p.color, p.weapon);
    this.game.onExplosion(p, _pos.copy(p.pos), w.splash, w.damage, w.knock);
  }

  /* ------------------------------------------------------------ dessin */

  draw(water, fx) {
    const myTeam = this.game.local?.team;
    const time = this.game.time;
    for (const p of this.list) {
      if (p.delay > 0) continue;
      // Alliés : couleur de l'arme (planche 04-Tirs). Adversaires : couleur d'équipe et liseré franc.
      const foe = p.team !== myTeam, accent = foe ? 1 : .55, look = LOOK[p.weapon], [r, g, b] = foe ? p.tint : SHOT[p.weapon], hue = foe ? 0 : .82;
      const out = Math.max(0, p.travelled - p.ahead); // trajet depuis la buse
      const left = Math.max(0, 1 - p.travelled / p.converge);
      _pos.copy(p.pos).addScaledVector(p.offset, left);
      _d.copy(p.vel).normalize();
      if (left > 0) _d.addScaledVector(p.offset, -1 / p.converge).normalize();
      const fade = p.w.kind === 'blaster' ? 1 : Math.min(1, (p.maxLife - p.life) / (p.maxLife * .12) + .15);
      const wob = time * 34 + p.seed;
      // L'eau gonfle en sortant sous pression : l'écran n'est jamais masqué par son propre tir.
      const swell = Math.min(1, .4 + p.travelled * .17) * fade;
      let rad = look.r * swell, len = look.l;
      const x = _pos.x, y = _pos.y, z = _pos.z, dx = _d.x, dy = _d.y, dz = _d.z;

      if (p.travelled > p.shedAt) {
        p.shedAt = p.travelled + look.shed * (.7 + Math.random() * .6);
        fx.shed(_pos, p.vel, Math.min(.06, look.r * .35));
      }

      // Halo et traînée à la couleur de l'arme ; le corps de la goutte garde l'accent d'équipe.
      const [sl, sw, wave, halo] = STREAK[p.weapon], long = Math.min(sl, out);
      if (long > .1) fx.sprites.ribbons.streak(x, y, z, dx, dy, dz, long, sw * swell * (foe ? 1.25 : 1), foe ? p.tint : SHOT[p.weapon], wave, wob);
      fx.sprites.head(x, y, z, p.weapon, halo * swell);

      if (p.weapon === ESPADON) {
        rad *= 1 + p.charge * .6;
        len = Math.min(len + 3.4 * p.charge, .25 + out);
        water.lance.put(x, y, z, dx, dy, dz, rad, rad, len, r, g, b, hue, accent);
        const back = len * .62;
        water.ring.put(x - dx * back, y - dy * back, z - dz * back, dx, dy, dz, rad * 2.1, rad * 2.1, rad * 2.1, r, g, b, .15, 0, 1.2, wob);
        continue;
      }
      if (p.weapon === ECLIPSE) {
        // Disque à plat, légèrement cabré : l'anneau reste lisible de dos comme de profil.
        const tilt = .55 + .12 * Math.sin(wob * .4);
        _v.set(UP.x - dx * tilt, UP.y - dy * tilt, UP.z - dz * tilt).normalize();
        const R = (.36 + .16 * p.charge) * swell;
        water.ring.put(x, y, z, _v.x, _v.y, _v.z, R, R, R, r, g, b, hue, foe ? 1 : 0, 1.25, wob);
        water.ring.put(x, y, z, _v.x, _v.y, _v.z, R * .68, R * .68, R * .68, r, g, b, accent, 0, .9, -wob);
        water.drop.put(x + dx * R * .3, y + dy * R * .3, z + dz * R * .3, dx, dy, dz, R * .22, R * .22, Math.min(R * 2.6, .2 + out), r, g, b, hue, accent);
        for (let i = 0; i < 3; i++) this._orbit(water, i * 2.094 + wob * .5, R * 1.02, _v, x, y, z, .035);
        continue;
      }

      len = Math.min(len, .2 + out * .8);
      const squash = p.weapon === HOMARD ? .1 * Math.sin(wob) : .05 * Math.sin(wob);
      water.drop.put(x, y, z, dx, dy, dz, rad * (1 + squash), rad * (1 - squash), len * (1 - squash * .6), r, g, b, hue, accent);

      const back = len * .8;
      if (look.streak) { // filet d'eau étiré derrière la queue
        const s = Math.min(look.streak, Math.max(0, out - back) * .8);
        const q = back + s * .45;
        water.bead.put(x - dx * q, y - dy * q, z - dz * q, dx, dy, dz, rad * .3, rad * .3, s * .5, r, g, b, accent * .7);
      }
      if (p.weapon === HOMARD) {
        for (let i = 0; i < 2; i++) {
          const R = rad * (1.32 + i * .34) * (1 + .06 * Math.sin(wob * .7 + i * 2)), q = -rad * .25 + i * rad * .9;
          water.ring.put(x - dx * q, y - dy * q, z - dz * q, dx, dy, dz, R, R, R, r, g, b, i ? accent : 0, 0, .55, wob * .2);
        }
      } else if (p.weapon === RESONANCE) {
        for (let i = 0; i < 2; i++) { // ondes concentriques qui s'ouvrent vers l'arrière
          const k = (time * 5 + p.seed + i * .5) % 1, R = rad * (1.4 + k * 2), q = .05 + k * .75;
          if (q > out) continue;
          water.ring.put(x - dx * q, y - dy * q, z - dz * q, dx, dy, dz, R, R, R, r, g, b, p.bounced ? accent : 0, 0, 1.1 * (1 - k) + .05, wob * .1);
        }
      } else if (p.weapon === ANGUILLE) this._zigzag(water, p, back, out, rad, accent, wob);
    }
  }

  /** Perle blanche en orbite dans le plan de normale `n`. */
  _orbit(water, a, R, n, x, y, z, size) {
    if (Math.abs(n.y) < .9) _look.set(n.z, 0, -n.x); else _look.set(0, -n.z, n.y);
    _look.normalize();
    _right.crossVectors(n, _look);
    const c = Math.cos(a) * R, s = Math.sin(a) * R;
    water.bead.put(x + _look.x * c + _right.x * s, y + _look.y * c + _right.y * s, z + _look.z * c + _right.z * s, 0, 1, 0, size, size, size, 1, 1, 1, 1);
  }

  /** Traîne électrique de l'Anguille : quatre brins d'eau en ligne brisée. */
  _zigzag(water, p, back, out, rad, accent, wob) {
    _right.crossVectors(_d, UP).normalize();
    const reach = Math.min(1.7, Math.max(0, out - back * .6) * .8) / 4;
    let px = _pos.x - _d.x * back * .6, py = _pos.y - _d.y * back * .6, pz = _pos.z - _d.z * back * .6;
    for (let i = 1; i <= 4; i++) {
      const q = back * .6 + reach * i, j = (i % 2 ? 1 : -1) * .13 * (.7 + .3 * Math.sin(wob + i * 2));
      const x = _pos.x - _d.x * q + _right.x * j, y = _pos.y - _d.y * q + j * .8, z = _pos.z - _d.z * q + _right.z * j;
      const ex = px - x, ey = py - y, ez = pz - z, l = Math.hypot(ex, ey, ez) || 1, s = rad * .34 * (1 - i * .17);
      water.bead.put((x + px) / 2, (y + py) / 2, (z + pz) / 2, ex / l, ey / l, ez / l, s, s, l * .62, p.tint[0], p.tint[1], p.tint[2], i > 2 ? accent : 0);
      px = x; py = y; pz = z;
    }
  }

  clear() {
    for (const p of this.list) { p.shooter = p.target = null; this.free.push(p); }
    this.list.length = 0;
  }
}
