import { Vector3 } from 'three';
import { TUNE } from '../config.js';

/**
 * Les quinze mouvements Shift : cinq pilotes, trois variantes chacun (Claude-Eau/PROMPT.md).
 * `MOVES` décrit, `Mover` exécute dans le pas fixe de Body, à l'identique pour joueurs et bots.
 *
 * Un mouvement impose une vitesse calculée depuis une courbe de distance : la longueur parcourue ne
 * dépend donc pas du réglage de la course. Les collisions restent celles de l'arène.
 */
const M = (id, name, desc, cooldown, duration, more = {}) => ({ id, name, desc, cooldown, duration, charges: 1, ...more });

export const MOVES = [
  [ // Volt
    M('volt-a', 'Double vrille', 'Deux roulades de 3 m dans la direction de ton choix. Réoriente la seconde sous 0,8 s.', 3, .19,
      { kind: 'dash', distance: 3, charges: 2, window: .8 }),
    M('volt-b', 'Ricochet', 'Un bond de 4 m. Contre un mur, tu rebondis de 2 m.', 3, .36, { kind: 'ricochet', distance: 4, rebound: 2, reboundTime: .2 }),
    M('volt-c', 'Slalom', 'Deux crochets de 2 m enchaînés. Gauche ou droite choisit le premier côté.', 2.6, .42, { kind: 'slalom', distance: 2 }),
  ],
  [ // Perle
    M('perle-a', 'Ressac', 'Avance de 4 m, puis rappuie sous 1 s pour revenir par le même chemin.', 4, .32,
      { kind: 'ressac', distance: 4, charges: 2, window: 1 }),
    M('perle-b', 'Cloche', 'Un bond de 2,8 m de haut, puis une descente freinée.', 3, .88, { kind: 'cloche', height: 2.8, rise: .38, brake: .5 }),
    M('perle-c', 'Sillage', 'Accélère de 35 % pendant 1 s et dirige ta courbe.', 3, 1, { kind: 'sillage', boost: 1.35 }),
  ],
  [ // Atlas
    M('atlas-a', 'Bélier', 'Une charge droite de 5 m. Elle ne blesse personne.', 3.6, .46, { kind: 'dash', distance: 5, brakes: true }),
    M('atlas-b', 'Ancre', 'En vol, plonge vers un point à 3 m puis glisse de 1 m.', 2.6, .4, { kind: 'ancre', distance: 3, slide: 1, slideTime: .14, airOnly: true }),
    M('atlas-c', 'Treuil', 'Face à une corniche de 3,5 m au plus, hisse-toi dessus.', 3, .5, { kind: 'treuil', maxHeight: 3.5, reach: 2.2 }),
  ],
  [ // Nimbus
    M('nimbus-a', 'Alizé', 'Une déviation de 4 m en plein vol. Touche le sol pour la recharger.', 2.5, .32, { kind: 'alize', distance: 4, groundRefill: true }),
    M('nimbus-b', 'Ascenseur', 'Un jet vertical de 4,6 m. Aucun saut possible avant de retomber.', 4, .52, { kind: 'ascenseur', height: 4.6 }),
    M('nimbus-c', 'Planeur', 'Maintiens la touche pour planer 1,1 s.', 4, 1.1, { kind: 'planeur', speed: 6 }),
  ],
  [ // Raja
    M('raja-a', 'Orbite', 'Tourne de 110° autour du point visé, du côté choisi.', 3, .42, { kind: 'orbite', radius: 2.5, angle: 110 * Math.PI / 180 }),
    M('raja-b', 'Pas royal', 'Une feinte de 1 m sur le côté, puis une fente de 3,5 m en diagonale.', 3, .4, { kind: 'royal', feint: 1, feintTime: .12, distance: 3.5 }),
    M('raja-c', 'Paroi', 'Cours sur un mur pendant 0,75 s, puis saute vers la sortie.', 3.5, .75, { kind: 'paroi', speed: 8.5 }),
  ],
];

const LIST = MOVES.flat();
const clampIndex = (x, n) => Math.max(0, Math.min(n, x | 0));
export function moveOf(hero, variant = 0) {
  return MOVES[clampIndex(hero, 4)][clampIndex(variant, 2)];
}
/** Numéro réseau d'un mouvement : 1 à 15, 0 hors mouvement. */
export const moveNumber = (id) => LIST.findIndex((m) => m.id === id) + 1;
export const moveByNumber = (n) => LIST[n - 1] ?? null;

export const MOVE_BUFFER = .09;
export const GRAPPLE_GAP = .2; // délai entre un mouvement et le grappin, dans les deux sens
const BLOCKED = .5; // sous la moitié du trajet voulu, un mur arrête le mouvement
const TRAIL = 96;

/** Part de distance parcourue à la fraction `u` : départ vif, arrivée plus douce. */
const swift = (u) => 1.3 * u - .3 * u * u;
/** Vitesse constante, puis freinage appuyé sur les derniers 30 %. */
function braking(u) {
  const top = 1 / .895;
  if (u <= .7) return top * u;
  const w = u - .7;
  return top * (.7 + w - .7 * w * w / .6);
}
const rising = (u) => 1 - (1 - u) * (1 - u);

const UP = new Vector3(0, 1, 0);
const _a = new Vector3();
const _b = new Vector3();
const _n = new Vector3();
const _best = new Vector3();

export class Mover {
  constructor(body) {
    this.body = body;
    this.def = MOVES[0][0];
    /** Lu par les modèles, l'interface et le réseau. */
    this.state = { id: null, t: 0, dir: new Vector3(0, 0, -1), side: 0, phase: 0 };
    this.rate = 1; // vitesse de recharge (passif de Volt)
    this.want = new Vector3(); // déplacement voulu pendant ce pas
    this.start = new Vector3();
    this.center = new Vector3();
    this.aim = new Vector3();
    this.normal = new Vector3();
    this.target = new Vector3();
    this.trail = new Float32Array(TRAIL * 3);
    this.lastSide = -1;
    this.reset();
  }

  equip(def) {
    if (def === this.def) return;
    this.def = def;
    this.reset();
  }

  reset() {
    this._stop();
    this.charges = this.def.charges;
    this.cd = 0;
    this.buffer = 0;
    this.lock = 0; // après un grappin, pas de mouvement
    this.grappleLock = 0; // après un mouvement, pas de grappin
    this.window = 0;
    this.needsGround = false;
    this.trailN = 0;
  }

  get active() { return this.state.id !== null; }
  get max() { return this.def.charges; }
  get cdMax() { return this.def.cooldown; }
  /** `ownsXZ` : le mouvement impose la vitesse horizontale. `ownsY` : aussi la verticale, sans gravité. */
  get allowsJump() { return !this.active || this.def.kind === 'sillage'; }

  _stop() {
    const s = this.state;
    s.id = null;
    s.t = 0;
    s.phase = 0;
    s.side = 0;
    this.elapsed = 0;
    this.length = 0;
    this.ownsXZ = false;
    this.ownsY = false;
  }

  /** Interruption extérieure : tremplin, élimination, réapparition. */
  cancel() {
    if (this.active) this._finish(false);
    this.buffer = 0;
  }

  _finish(exit = true) {
    if (!this.active) return;
    const { body, def, state } = this;
    if (exit && this.ownsXZ) {
      const out = this.steering ? TUNE.runSpeed : 3;
      const k = Math.min(out, Math.hypot(body.vel.x, body.vel.z));
      const l = Math.hypot(state.dir.x, state.dir.z) || 1;
      body.vel.x = state.dir.x / l * k;
      body.vel.z = state.dir.z / l * k;
    }
    this._stop();
    this.grappleLock = GRAPPLE_GAP;
    body.events.push({ type: 'moveEnd', id: def.id });
    if (this.charges > 0 && def.window) this.window = def.window;
    else this._recharge();
  }

  _recharge() {
    this.charges = 0;
    this.window = 0;
    this.trailN = 0;
    this.cd = this.def.cooldown;
    this.needsGround = !!this.def.groundRefill;
  }

  /** Avant l'intégration. `inp` : { wish, wishLen, fwd, right, moveX, held, pressed }. */
  before(inp, arena, dt) {
    const { body } = this;
    if (inp.pressed) this.buffer = MOVE_BUFFER + dt;
    this.buffer = Math.max(0, this.buffer - dt);
    this.lock = Math.max(0, this.lock - dt);
    this.grappleLock = Math.max(0, this.grappleLock - dt);
    this.steering = inp.wishLen > .1;
    if (body.grounded && !this.active) this.needsGround = false;
    if (this.cd > 0) this.cd = Math.max(0, this.cd - dt * this.rate);
    if (!this.charges && this.cd <= 0 && !this.needsGround && !this.active) {
      this.charges = this.def.charges;
      body.events.push({ type: 'moveReady' });
    }
    if (this.window > 0 && !this.active) {
      this.window -= dt;
      this._record();
      if (this.window <= 0) this._recharge();
    }
    if (this.buffer > 0 && !this.active && this.charges > 0 && this.lock <= 0
      && (body.grapple.state === 'idle' || body.grapple.state === 'retract')) {
      this.buffer = 0;
      this._begin(inp, arena);
    }
    this.want.set(0, 0, 0);
    if (this.active) this._drive(inp, arena, dt);
  }

  _begin(inp, arena) {
    const { body, def, state } = this;
    const second = this.window > 0 && this.charges < def.charges;
    const dir = state.dir;
    dir.copy(inp.wishLen > .1 ? inp.wish : inp.fwd).setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    this.aim.copy(inp.fwd).setY(0).normalize();
    const side = Math.abs(inp.moveX) > .2 ? Math.sign(inp.moveX) : -this.lastSide;
    state.side = 0;
    state.phase = 0;
    if (!this._prepare(def, dir, side, inp, arena, second)) {
      body.events.push({ type: 'moveDenied' });
      return;
    }
    this.lastSide = side;
    this.charges--;
    this.window = 0;
    this.elapsed = 0;
    this.length = this.length || def.duration;
    this.start.copy(body.pos);
    state.id = def.id;
    state.t = 0;
    body.events.push({ type: 'move', id: def.id, phase: state.phase });
  }

  /** Vérifie que le mouvement est possible et prépare sa trajectoire. Rien n'est dépensé sinon. */
  _prepare(def, dir, side, inp, arena, second) {
    const { body, state } = this;
    this.ownsXZ = true;
    this.ownsY = false;
    this.length = 0;
    switch (def.kind) {
      case 'dash':
        state.phase = second ? 1 : 0;
        break;
      case 'ricochet':
        body.vel.y = 4.4;
        body.leaveGround();
        break;
      case 'slalom':
        state.side = side;
        this.aim.copy(dir);
        dir.applyAxisAngle(UP, -side * Math.PI / 4);
        break;
      case 'ressac':
        if (second) {
          if (this.trailN < 2) return this._refuse();
          state.phase = 1;
          this.ownsY = true;
          let total = 0;
          for (let i = 1; i < this.trailN; i++) total += this._trailPoint(i, _a).distanceTo(this._trailPoint(i - 1, _b));
          this.back = Math.max(def.distance / def.duration, total / .6);
          this.length = total / this.back + .1;
          this.backTotal = total;
        } else {
          this.trailN = 0;
          this._record();
        }
        break;
      case 'cloche':
        this.ownsY = true;
        body.leaveGround();
        break;
      case 'ancre':
        if (body.grounded || !this._findDive(arena, dir)) return this._refuse();
        this.ownsY = true;
        break;
      case 'treuil':
        if (!this._findLedge(arena, dir)) return this._refuse();
        this.ownsY = true;
        body.leaveGround();
        break;
      case 'alize':
        if (body.grounded) { body.vel.y = 5; body.leaveGround(); }
        break;
      case 'ascenseur':
        this.ownsXZ = false;
        this.ownsY = true;
        body.leaveGround();
        body.airUsed = body.extraUsed = true;
        dir.copy(UP);
        break;
      case 'planeur':
        if (body.grounded) { body.vel.y = 6.6; body.leaveGround(); }
        break;
      case 'orbite':
        state.side = side;
        this.center.copy(body.pos).addScaledVector(this.aim, def.radius);
        break;
      case 'royal':
        state.side = side;
        dir.crossVectors(this.aim, UP).multiplyScalar(side);
        break;
      case 'paroi':
        if (!this._findWall(arena, inp)) return this._refuse();
        this.ownsY = true;
        body.leaveGround();
        break;
    }
    return true;
  }

  _refuse() {
    this.ownsXZ = this.ownsY = false;
    this.length = 0;
    return false;
  }

  /** Fixe la vitesse du pas depuis la trajectoire. */
  _drive(inp, arena, dt) {
    const { body, def, state, want } = this;
    const dir = state.dir;
    const u0 = Math.min(1, this.elapsed / this.length);
    this.elapsed += dt;
    const u1 = Math.min(1, this.elapsed / this.length);
    state.t = u1;
    switch (def.kind) {
      case 'dash': {
        const curve = def.brakes ? braking : swift;
        want.copy(dir).multiplyScalar((curve(u1) - curve(u0)) * def.distance);
        break;
      }
      case 'ricochet':
        want.copy(dir).multiplyScalar((u1 - u0) * (state.phase ? def.rebound : def.distance));
        break;
      case 'slalom':
        if (!state.phase && u0 >= .5) {
          this._phase(1);
          dir.copy(this.aim).applyAxisAngle(UP, state.side * Math.PI / 4);
        }
        want.copy(dir).multiplyScalar((u1 - u0) * 2 * def.distance);
        break;
      case 'ressac':
        if (state.phase) {
          this._pointBack(Math.min(this.backTotal, this.elapsed * this.back), _a);
          want.subVectors(_a, body.pos);
          if (want.lengthSq() > 1e-6) dir.copy(want).normalize();
          if (this.elapsed * this.back >= this.backTotal) this.elapsed = this.length;
        } else {
          want.copy(dir).multiplyScalar((swift(u1) - swift(u0)) * def.distance);
        }
        break;
      case 'cloche': {
        const h0 = Math.min(1, (this.elapsed - dt) / def.rise), h1 = Math.min(1, this.elapsed / def.rise);
        if (!state.phase && h0 >= 1) this._phase(1);
        if (this.steering) this._turn(inp.wish, 4 * dt);
        want.copy(dir).multiplyScalar((state.phase ? 4.5 : 5.5) * dt);
        want.y = state.phase ? -1.5 * dt : (rising(h1) - rising(h0)) * def.height;
        break;
      }
      case 'sillage':
        this._turn(this.steering ? inp.wish : inp.fwd, 3.6 * dt);
        want.copy(dir).multiplyScalar(TUNE.runSpeed * def.boost * dt);
        break;
      case 'ancre':
        if (state.phase) want.copy(dir).multiplyScalar((swift(u1) - swift(u0)) * def.slide);
        else want.subVectors(this.target, this.start).multiplyScalar(u1 - u0);
        break;
      case 'treuil': {
        const split = .64;
        if (!state.phase && u0 >= split) this._phase(1);
        const rise = this.target.y - this.start.y;
        const y = this.start.y + rise * rising(Math.min(1, u1 / split));
        want.y = y - body.pos.y;
        const ahead = Math.max(0, _a.subVectors(this.target, body.pos).setY(0).length());
        // le long du mur pendant la montée, par-dessus la corniche ensuite
        const step = state.phase ? ahead / Math.max(1, (1 - u0) * this.length / dt) : Math.min(ahead, 6 * dt);
        want.x = dir.x * step;
        want.z = dir.z * step;
        break;
      }
      case 'alize':
        want.copy(dir).multiplyScalar((swift(u1) - swift(u0)) * def.distance);
        break;
      case 'ascenseur':
        want.y = (rising(u1) - rising(u0)) * def.height;
        break;
      case 'planeur':
        if (this.steering) this._turn(inp.wish, 4 * dt);
        want.copy(dir).multiplyScalar(def.speed * dt);
        if (body.vel.y < -1) body.vel.y = -1;
        if (!inp.held && this.elapsed > .12) this.elapsed = this.length;
        break;
      case 'orbite': {
        const a = state.side * def.angle * swift(u1);
        _a.copy(this.aim).multiplyScalar(-def.radius).applyAxisAngle(UP, a).add(this.center);
        want.subVectors(_a, body.pos).setY(0);
        if (want.lengthSq() > 1e-8) dir.copy(want).normalize();
        break;
      }
      case 'royal': {
        const cut = def.feintTime / def.duration;
        if (!state.phase && u0 >= cut) {
          this._phase(1);
          dir.multiplyScalar(-.5).addScaledVector(this.aim, .866).normalize();
        }
        if (state.phase) {
          const k = 1 / (1 - cut);
          want.copy(dir).multiplyScalar((swift(Math.min(1, (u1 - cut) * k)) - swift(Math.max(0, (u0 - cut) * k))) * def.distance);
        } else {
          want.copy(dir).multiplyScalar((Math.min(1, u1 / cut) - u0 / cut) * def.feint);
        }
        break;
      }
      case 'paroi':
        if (this.elapsed > .15 && (inp.jumpPressed || inp.pressed)) this.elapsed = this.length;
        want.copy(dir).multiplyScalar(def.speed * dt);
        want.y = 2.6 * (1 - 1.5 * u1) * dt;
        break;
    }
    if (this.ownsXZ) { body.vel.x = want.x / dt; body.vel.z = want.z / dt; }
    if (this.ownsY) body.vel.y = want.y / dt;
    if (this.ownsXZ && def.kind === 'paroi') body.vel.addScaledVector(this.normal, -1.5);
  }

  /** Après collisions : murs, plafonds, réceptions et fin du mouvement. */
  after(from, arena, dt) {
    if (!this.active) return;
    const { body, def, state, want } = this;
    const done = this.elapsed >= this.length - 1e-6;
    const flat = Math.hypot(want.x, want.z);
    const gone = flat > 1e-5 ? ((body.pos.x - from.x) * want.x + (body.pos.z - from.z) * want.z) / flat : 0;
    const wall = this.ownsXZ && flat > .004 && gone < flat * BLOCKED;
    const ceiling = this.ownsY && want.y > .004 && body.pos.y - from.y < want.y * BLOCKED;
    if (def.kind === 'ressac' && !state.phase) this._record();
    if (def.kind === 'ricochet' && wall && !state.phase) {
      // le décalage imposé par la collision donne la normale du mur
      _n.set(body.pos.x - from.x - want.x, 0, body.pos.z - from.z - want.z);
      if (_n.lengthSq() < 1e-8) _n.copy(state.dir).negate();
      _n.normalize();
      this._phase(1);
      state.dir.reflect(_n).normalize();
      this.elapsed = 0;
      this.length = def.reboundTime;
      body.vel.y = Math.max(body.vel.y, 5);
      return;
    }
    if (def.kind === 'ancre' && !state.phase) {
      if (body.grounded) {
        this._phase(1);
        state.dir.setY(0).normalize();
        this.elapsed = 0;
        this.length = def.slideTime;
        this.ownsY = false;
      } else if (wall) this._finish();
      else if (done) this._finish();
      return;
    }
    if (def.kind === 'treuil') {
      if (ceiling || done || (wall && state.phase)) { body.vel.y = Math.min(0, body.vel.y); this._finish(); }
      return;
    }
    if (def.kind === 'cloche' && ceiling && !state.phase) {
      this.elapsed = def.rise;
      return;
    }
    if (def.kind === 'paroi') {
      const lost = !this._wallNear(arena);
      if (done || wall || lost || ceiling) this._leap();
      return;
    }
    if (def.kind === 'cloche' && state.phase && body.grounded) return this._finish();
    if (def.kind === 'planeur' && body.grounded && this.elapsed > .15) return this._finish();
    if (ceiling) { body.vel.y = 0; return this._finish(); }
    const slides = def.kind === 'cloche' || def.kind === 'planeur' || (def.kind === 'sillage' && gone > flat * .2);
    if (wall && !slides) {
      body.events.push({ type: 'moveWall' });
      return this._finish();
    }
    if (done) this._finish();
  }

  _phase(n) {
    this.state.phase = n;
    this.body.events.push({ type: 'move', id: this.def.id, phase: n });
  }

  /** Tourne la direction vers `goal` d'au plus `limit` radians. */
  _turn(goal, limit) {
    const d = this.state.dir;
    const turn = Math.atan2(goal.x * d.z - goal.z * d.x, goal.x * d.x + goal.z * d.z);
    d.applyAxisAngle(UP, Math.max(-limit, Math.min(limit, turn)));
  }

  /* ---- Ressac : le chemin de l'aller, rejoué à l'envers */

  _record() {
    if (this.def.kind !== 'ressac') return;
    const p = this.body.pos;
    if (this.trailN && this._trailPoint(this.trailN - 1, _a).distanceTo(p) < .12) return;
    if (this.trailN === TRAIL) return;
    const i = this.trailN++ * 3;
    this.trail[i] = p.x; this.trail[i + 1] = p.y; this.trail[i + 2] = p.z;
  }

  _trailPoint(i, out) { return out.fromArray(this.trail, i * 3); }

  _pointBack(dist, out) {
    for (let i = this.trailN - 1; i > 0; i--) {
      this._trailPoint(i, out);
      this._trailPoint(i - 1, _b);
      const l = out.distanceTo(_b);
      if (dist <= l) return out.lerp(_b, l > 1e-6 ? dist / l : 1);
      dist -= l;
    }
    return this._trailPoint(0, out);
  }

  /* ---- Ancre : point au sol à 3 m */

  _findDive(arena, dir) {
    const { pos, radius } = this.body;
    const wall = arena.raycast(pos, dir, this.def.distance + radius);
    const reach = wall ? Math.max(0, wall.t - radius - .02) : this.def.distance;
    _a.copy(pos).addScaledVector(dir, reach);
    const ground = arena.raycast(_a, _b.set(0, -1, 0), 60);
    if (!ground) return false;
    this.target.set(_a.x, ground.point.y + radius - .02, _a.z);
    this.length = Math.max(.1, this.target.distanceTo(pos) / 24);
    return pos.y - this.target.y > .25;
  }

  /* ---- Treuil : dessus d'une corniche devant soi */

  _findLedge(arena, dir) {
    const { pos, radius } = this.body, def = this.def;
    const wall = arena.raycast(pos, dir, def.reach + radius);
    if (!wall || Math.abs(wall.normal.y) > .5) return false;
    // descendre depuis le plus haut point atteignable, juste derrière l'arête
    _a.copy(pos).addScaledVector(dir, wall.t + radius * .8);
    _a.y = pos.y - radius + def.maxHeight + radius + .3;
    // la corniche peut être irrégulière : le corps repose sur son point le plus haut
    let top = -1;
    for (let k = -1; k <= 1; k++) {
      _n.copy(_a).addScaledVector(_best.crossVectors(dir, UP), k * radius * .85);
      const hit = arena.raycast(_n, _b.set(0, -1, 0), def.maxHeight + radius);
      if (hit && hit.normal.y >= .5) top = Math.max(top, hit.point.y);
      else if (!k) return false;
    }
    const rise = top + radius - pos.y;
    if (rise < .4 || rise > def.maxHeight + .02) return false;
    if (arena.raycast(pos, UP, rise + radius + .05)) return false; // plafond au-dessus de soi
    this.target.set(_a.x, top + radius + .04, _a.z);
    if (arena.raycast(this.target, UP, radius + .1)) return false; // pas la place de se tenir debout
    return true;
  }

  /* ---- Paroi */

  _findWall(arena, inp) {
    const { pos, radius } = this.body;
    let near = radius + .95, found = false;
    for (let i = 0; i < 8; i++) {
      _a.copy(this.aim).applyAxisAngle(UP, i * Math.PI / 4);
      const hit = arena.raycast(pos, _a, radius + .95);
      if (!hit || Math.abs(hit.normal.y) > .5) continue;
      const lateral = _a.dot(inp.right) * inp.moveX;
      const d = hit.t - (lateral > .3 ? .5 : 0);
      if (d < near) { near = d; _best.copy(hit.normal).setY(0).normalize(); found = true; }
    }
    if (!found) return false;
    this.normal.copy(_best);
    const { dir } = this.state;
    dir.copy(inp.wishLen > .1 ? inp.wish : inp.fwd);
    dir.addScaledVector(_best, -dir.dot(_best)).setY(0);
    if (dir.lengthSq() < .04) dir.crossVectors(_best, UP).multiplyScalar(this.lastSide);
    dir.normalize();
    this.state.side = _a.crossVectors(dir, UP).dot(_best) < 0 ? 1 : -1;
    return true;
  }

  _wallNear(arena) {
    _a.copy(this.normal).negate();
    const hit = arena.raycast(this.body.pos, _a, this.body.radius + .9);
    if (!hit || Math.abs(hit.normal.y) > .5) return false;
    this.normal.copy(hit.normal).setY(0).normalize(); // suit l'arrondi des tours
    const { dir } = this.state;
    dir.addScaledVector(this.normal, -dir.dot(this.normal)).normalize();
    return true;
  }

  _leap() {
    const { body, state } = this;
    this._phase(1);
    _a.copy(state.dir);
    this._finish(false);
    body.vel.copy(_a).multiplyScalar(6.5).addScaledVector(this.normal, 5.5);
    body.vel.y = 7;
  }
}
