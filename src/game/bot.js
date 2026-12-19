import * as THREE from 'three';
import { TUNE } from '../config.js';
import { WEAPONS } from './weapons.js';
import { clamp, damp, makeTangent, mulberry32 } from '../util/math.js';

/**
 * BotBrain — AI for one bot octopus (see docs/ARCHITECTURE.md § Contrat Bot).
 *
 * Layers, run every think():
 *   1. perception   line of sight + field of view, 3 s memory, reaction time, "who hit me"
 *   2. goal         heal on a pearl / fight / chase to another planet / patrol
 *   3. combat       weapon choice, ballistic solver (lead + gravity), smoothed aim noise, strafing
 *   4. navigation   great-circle walking, planet graph, grapple hops, jump + ink hops
 *   5. safety       black hole / void rescue, trajectory prediction before jumps and dashes
 *
 * The brain only reads the world (arena, combatants) and returns a BotInput; it never mutates
 * the game. All randomness comes from a generator seeded by the bot id.
 */

const DIFFS = [
  // facile
  { reaction: 0.6, turn: 2.7, noise: 0.07, settle: 0.6, lead: 0.55, fireK: 1.9, strafe: 0.5, jumpRate: 0.07, dodge: 0.15,
    harpoonStable: 0.42, fovCos: 0.25, lob: 0.25, well: 0.45, pushDelay: 8 },
  // normal
  { reaction: 0.35, turn: 4.6, noise: 0.036, settle: 0.4, lead: 0.88, fireK: 1.35, strafe: 0.85, jumpRate: 0.14, dodge: 0.45,
    harpoonStable: 0.24, fovCos: -0.1, lob: 0.7, well: 0.8, pushDelay: 5.5 },
  // coriace
  { reaction: 0.18, turn: 7.5, noise: 0.017, settle: 0.3, lead: 1.0, fireK: 1.0, strafe: 1.0, jumpRate: 0.36, dodge: 0.8,
    harpoonStable: 0.13, fovCos: -0.35, lob: 1.0, well: 1.0, pushDelay: 4 },
];

const MEMORY = 3; // seconds a lost target is remembered
const SIGHT = 95;
const GRAPPLE_MARGIN = 1.5;
const MAX_HOP = TUNE.grappleRange - 5; // planning range of one grapple hop
const BH_CLEAR = 10; // keep trajectories this far from the black hole surface

const _eye = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _f = new THREE.Vector3();
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _best = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _seg = new THREE.Vector3();
const _g = { acc: new THREE.Vector3(), up: null, source: null, strength: 0 };

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Distance from point c to segment a→b. */
function distPointSeg(c, a, b) {
  _seg.subVectors(b, a);
  const l2 = _seg.lengthSq();
  let t = l2 > 1e-9 ? _v.subVectors(c, a).dot(_seg) / l2 : 0;
  t = clamp(t, 0, 1);
  return _v.copy(a).addScaledVector(_seg, t).distanceTo(c);
}

function angleBetween(a, b) {
  return Math.acos(clamp(a.dot(b), -1, 1));
}

/** Rotate unit vector `v` toward unit vector `to` by at most `maxAngle` radians. */
function rotateToward(v, to, maxAngle) {
  const ang = angleBetween(v, to);
  if (ang < 1e-5) return v.copy(to);
  if (ang <= maxAngle) return v.copy(to);
  _c.crossVectors(v, to);
  if (_c.lengthSq() < 1e-10) {
    // opposite: any perpendicular axis
    _c.set(1, 0, 0);
    if (Math.abs(v.x) > 0.9) _c.set(0, 1, 0);
    _c.addScaledVector(v, -_c.dot(v));
  }
  _c.normalize();
  return v.applyAxisAngle(_c, maxAngle).normalize();
}

export class BotBrain {
  constructor(self, game, difficulty = 1) {
    this.self = self;
    this.game = game;
    this.difficulty = clamp(difficulty | 0, 0, 2);
    this.diff = DIFFS[this.difficulty];
    const h = hashStr(String(self.id));
    const r = mulberry32(h ^ 0x9e3779b9);
    /** Small per-bot variation, stable for a given id. */
    this.persona = {
      aggr: 0.35 + r() * 0.6, // 0.35..0.95 — how hard it pushes
      range: 8 + r() * 9, // preferred fighting distance
      fav: Math.floor(r() * 3), // favourite weapon
      jumpy: 0.6 + r() * 0.8,
      strafe: 0.75 + r() * 0.5,
      wellLove: 0.5 + r(),
    };
    this.rng = mulberry32(h + 7919);
    this.input = {
      moveX: 0, moveY: 0,
      fwd: new THREE.Vector3(0, 0, -1),
      look: new THREE.Vector3(0, 0, -1),
      jumpPressed: false, jumpHeld: false, inkPressed: false, grapplePressed: false, grappleHeld: false,
      fireHeld: false, firePressed: false, wellPressed: false, weaponSel: -1, reloadPressed: false,
    };
    this.mem = new Map(); // enemy id -> memory record
    this.look = new THREE.Vector3(0, 0, -1);
    this.heading = new THREE.Vector3(0, 0, -1);
    this.wish = new THREE.Vector3();
    this.desired = new THREE.Vector3(0, 0, -1);
    this.aimPoint = new THREE.Vector3();
    this.tp = new THREE.Vector3();
    this.aimVel = new THREE.Vector3();
    this.noise = new THREE.Vector2();
    this.noiseTarget = new THREE.Vector2();
    this.lastPos = new THREE.Vector3();
    this.prog = new THREE.Vector3();
    this.progShort = new THREE.Vector3();
    this.progLong = new THREE.Vector3();
    this.goal = { type: 'patrol', planet: null, point: new THREE.Vector3(), dir: new THREE.Vector3(), hasPoint: false, pearl: null, t: 0, done: true };
    this.now = 0;
    this.reset();
  }

  /** Called on every respawn. */
  reset() {
    const s = this.self, b = s.body;
    this.target = null;
    this.targetSince = 0;
    this.reactT = 0;
    this.stableT = 0;
    this.sol = { ok: false, blocked: true, t: 0, miss: 99, weapon: -1, lob: false };
    this.solveT = 0;
    this.aimAge = 0;
    this.senseT = this.rng() * 0.12;
    this.weaponT = 0;
    this.switchLock = 0;
    this.wantWeapon = s.weapon || 0;
    this.strafeSign = this.rng() < 0.5 ? -1 : 1;
    this.strafeT = 0.5 + this.rng();
    this.jumpT = 1 + this.rng() * 3;
    this.jumpHold = 0;
    this.dodgeT = 0;
    this.dodgeSign = 1;
    this.hurtT = -99;
    this.alertId = null;
    this.alertT = -99;
    this.lastHealth = s.health;
    this.hop = null;
    this.hopCool = 0;
    this.nextNode = null;
    this.routeT = 0;
    this.launchT = 0;
    this.launchCheckT = 0;
    this.hopPref = 'grapple';
    this.airPlanT = 0;
    this.safetyT = 0;
    this.unsafe = false;
    this.pushT = 0;
    this.wellWait = 2 + this.rng() * 8;
    this.wellAim = 0;
    this.noTargetT = 0;
    this.scanPhase = this.rng() * 6;
    this.avoidSide = this.rng() < 0.5 ? -1 : 1;
    this.sidestepT = 0;
    this.wanderT = 0;
    this.wanderDir = new THREE.Vector3();
    this.shortT = 0; this.shortMax = 0;
    this.longT = 0; this.longMax = 0;
    this.noiseT = 0;
    this.firedLast = false;
    this.lookOverride = false;
    this.lookRate = 0;
    this.freezeMove = false;
    this.visited = [];
    this.goal.done = true;
    this.goal.type = 'patrol';
    this.goal.planet = null;
    this.goal.pearl = null;
    this.lastPos.copy(b.pos);
    this.prog.set(0, 0, 0);
    this.progShort.set(0, 0, 0);
    this.progLong.set(0, 0, 0);
    // face along the surface, not into it
    makeTangent(this.look.copy(s.look), b.up);
    this.heading.copy(this.look);
    for (const m of this.mem.values()) { m.visible = false; m.seenT = -99; m.knownT = -99; }
  }

  /* ================================================================== main */

  think(dt) {
    const s = this.self, b = s.body, inp = this.input;
    this.now += dt;
    _eye.copy(b.pos).addScaledVector(b.up, TUNE.eyeHeight);

    inp.jumpPressed = inp.inkPressed = inp.grapplePressed = false;
    inp.firePressed = inp.wellPressed = inp.reloadPressed = false;
    inp.jumpHeld = inp.fireHeld = inp.grappleHeld = false;
    inp.weaponSel = -1;
    inp.moveX = inp.moveY = 0;
    this.wish.set(0, 0, 0);
    this.lookOverride = false;
    this.lookRate = this.diff.turn;
    this.freezeMove = false;
    this.wantFire = false;
    this.hopCool = Math.max(0, this.hopCool - dt);
    this.switchLock = Math.max(0, this.switchLock - dt);
    if (this.jumpHold > 0) { this.jumpHold -= dt; inp.jumpHeld = true; }

    this._trackEnemies(dt);
    this._senseDamage();
    this.senseT -= dt;
    if (this.senseT <= 0) {
      this.senseT = 0.12;
      this._perceive();
      this._chooseTarget();
    }
    this._updateGoal(dt);
    this._combat(dt);
    this._navigate(dt);
    this._safety(dt);
    this._steer(dt);
    this._turn(dt);
    this._postAim(dt);
    this._trigger(dt);

    // ---- movement basis: forward = look flattened on the ground (kept stable when looking straight up/down)
    const up = b.up;
    _a.copy(this.look).addScaledVector(up, -this.look.dot(up));
    if (_a.lengthSq() > 0.06) this.heading.copy(_a).normalize();
    else makeTangent(this.heading, up);
    inp.fwd.copy(this.heading);
    inp.look.copy(this.look);
    if (!this.freezeMove) {
      const wl = this.wish.length();
      if (wl > 1e-3) {
        if (wl > 1) this.wish.multiplyScalar(1 / wl);
        _b.crossVectors(this.heading, up).normalize(); // right
        inp.moveY = clamp(this.wish.dot(this.heading), -1, 1);
        inp.moveX = clamp(this.wish.dot(_b), -1, 1);
      }
    }
    this.lastHealth = s.health;
    return inp;
  }

  /* ============================================================ perception */

  _memOf(c) {
    let m = this.mem.get(c.id);
    if (!m) {
      m = {
        id: c.id, visible: false, seenT: -99, sinceT: -99, knownT: -99,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), planet: null,
        prev: new THREE.Vector3().copy(c.body.pos), est: new THREE.Vector3(), wasAlive: false,
      };
      this.mem.set(c.id, m);
    }
    return m;
  }

  /** Velocity estimate from positions (works for remote players whose body.vel is not simulated). */
  _trackEnemies(dt) {
    const s = this.self;
    for (const c of this.game.combatants) {
      if (c === s) continue;
      const m = this._memOf(c);
      if (!c.alive) {
        m.wasAlive = false;
        m.visible = false;
        m.seenT = -99;
        continue;
      }
      if (!m.wasAlive) { m.prev.copy(c.body.pos); m.est.set(0, 0, 0); m.wasAlive = true; }
      _a.subVectors(c.body.pos, m.prev);
      if (_a.lengthSq() > 9 || dt <= 0) m.est.set(0, 0, 0); // teleport / respawn
      else m.est.lerp(_a.multiplyScalar(1 / dt), 0.25);
      m.prev.copy(c.body.pos);
    }
  }

  _nearestPlanet(pos) {
    let best = null, bd = Infinity;
    for (const p of this.game.arena.planets) {
      const d = pos.distanceTo(p.center) - p.r;
      if (d < bd) { bd = d; best = p; }
    }
    return bd < 12 ? best : null;
  }

  _senseDamage() {
    const s = this.self;
    if (s.health < this.lastHealth - 0.5) {
      this.hurtT = this.now;
      const att = s.lastAttacker != null ? this.game.combatants.find((c) => c.id === s.lastAttacker) : null;
      if (att && att !== s && att.alive) {
        this.alertId = att.id;
        this.alertT = this.now;
        const m = this._memOf(att);
        // we know roughly where the shot came from, even without seeing the shooter
        if (!m.visible) {
          m.pos.copy(att.body.pos);
          m.vel.copy(m.est);
          m.planet = this._nearestPlanet(att.body.pos);
          m.seenT = Math.max(m.seenT, this.now - MEMORY + 1.6);
          m.knownT = this.now;
        }
        const cur = this.target ? this.mem.get(this.target.id) : null;
        if (!cur || !cur.visible) this._setTarget(att, 0.6);
      }
      // dodge: side dash of ink
      if (this.rng() < this.diff.dodge) {
        this.dodgeT = 0.05 + this.rng() * 0.15;
        this.dodgeSign = this.rng() < 0.5 ? -1 : 1;
      }
      this.strafeSign = -this.strafeSign;
      this.strafeT = 0.4 + this.rng() * 0.8;
    }
  }

  _perceive() {
    const s = this.self, arena = this.game.arena;
    for (const c of this.game.combatants) {
      if (c === s || !c.alive) continue;
      const m = this._memOf(c);
      _a.copy(c.body.pos).addScaledVector(c.body.up, TUNE.eyeHeight * 0.8);
      const d = _a.distanceTo(_eye);
      let vis = false;
      if (d < SIGHT) {
        _b.subVectors(_a, _eye).multiplyScalar(1 / Math.max(d, 1e-4));
        const aware = d < 12 || c === this.target || (c.id === this.alertId && this.now - this.alertT < 3) ||
          _b.dot(this.look) > this.diff.fovCos;
        if (aware) vis = arena.lineOfSight(_eye, _a);
      }
      if (vis) {
        if (!m.visible) m.sinceT = this.now;
        m.visible = true;
        m.seenT = this.now;
        m.knownT = this.now;
        m.pos.copy(c.body.pos);
        m.vel.copy(m.est);
        m.planet = c.body.groundPlanet || this._nearestPlanet(c.body.pos);
      } else {
        m.visible = false;
      }
    }
  }

  _setTarget(c, reactScale = 1) {
    if (this.target === c) return;
    this.target = c;
    this.targetSince = this.now;
    this.reactT = this.diff.reaction * (0.85 + this.rng() * 0.3) * reactScale;
    this.stableT = 0;
    this.sol.ok = false;
    this.solveT = 0;
    this.pushT = 0;
  }

  _chooseTarget() {
    const s = this.self;
    let best = null, bestScore = -Infinity;
    for (const c of this.game.combatants) {
      if (c === s || !c.alive) continue;
      const m = this.mem.get(c.id);
      if (!m) continue;
      const age = this.now - m.seenT;
      if (!m.visible && age > MEMORY) continue;
      const d = m.pos.distanceTo(s.body.pos);
      let score = -d;
      if (m.visible) score += 22;
      else score -= age * 4;
      if (c === this.target) score += 7;
      if (c.id === this.alertId && this.now - this.alertT < 2.5) score += 14;
      if (c.protectT > 0) score -= 30;
      score += (TUNE.maxHealth - c.health) * 0.09;
      // someone aiming at us is a bigger threat
      _a.subVectors(s.body.pos, c.body.pos).normalize();
      if (m.visible && _a.dot(c.look) > 0.9) score += 5;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best !== this.target) {
      if (best) this._setTarget(best);
      else this.target = null;
    }
    if (this.target) {
      const m = this.mem.get(this.target.id);
      // target came back into view after a while: a shorter reaction delay applies again
      if (m.visible && this.now - m.sinceT < 0.13 && this.now - this.targetSince > 1) {
        this.reactT = Math.max(this.reactT, this.diff.reaction * 0.6);
      }
    }
  }

  /* ================================================================= goals */

  _curPlanet() {
    const b = this.self.body;
    if (b.grounded && b.groundPlanet) return b.groundPlanet;
    const src = b.gravity.source;
    return src && src !== this.game.arena.blackHole ? src : null;
  }

  /** True if a point just above this planet direction is still ruled by the planet (not the black hole). */
  _dirSafe(planet, dir, lift = 3) {
    const arena = this.game.arena;
    if (!arena.blackHole) return true;
    planet.surfacePoint(dir, _p, lift);
    return arena.gravityAt(_p, _g).source === planet;
  }

  _setGoal(type, planet, point, pearl = null) {
    const g = this.goal;
    const changed = g.type !== type || g.planet !== planet || g.pearl !== pearl;
    g.type = type;
    g.planet = planet;
    g.pearl = pearl;
    g.hasPoint = !!point;
    if (point && planet) g.dir.subVectors(point, planet.center).normalize();
    if (changed) { g.t = 0; g.done = false; this.nextNode = null; this.routeT = 0; }
  }

  _pickPatrol() {
    const arena = this.game.arena;
    const cur = this._curPlanet();
    // planet where enemies were last known (kept longer than the aiming memory)
    const counts = new Map();
    for (const m of this.mem.values()) {
      if (this.now - m.knownT < 12 && m.planet) counts.set(m.planet, (counts.get(m.planet) || 0) + 1);
    }
    let best = null, bs = -Infinity;
    for (const p of arena.planets) {
      let sc = this.rng() * 1.5 + (counts.get(p) || 0) * 3;
      if (p === cur) sc -= counts.get(p) ? 0.5 : 5;
      const vi = this.visited.indexOf(p);
      if (vi >= 0) sc -= 2.5 - vi * 0.8; // do not loop between the same planets
      if (cur) sc -= cur.center.distanceTo(p.center) * 0.02;
      if (sc > bs) { bs = sc; best = p; }
    }
    // a point on it, on the safe side
    for (let i = 0; i < 8; i++) {
      _d.set(this.rng() * 2 - 1, this.rng() * 2 - 1, this.rng() * 2 - 1);
      if (_d.lengthSq() < 0.05) continue;
      _d.normalize();
      if (this._dirSafe(best, _d)) break;
    }
    best.surfacePoint(_d, _e, 0.55);
    this._setGoal('patrol', best, _e);
    this.goal.dwell = 2 + this.rng() * 4;
  }

  _nearestPearl() {
    const arena = this.game.arena, b = this.self.body;
    let best = null, bd = Infinity;
    for (const pe of arena.pearls) {
      if (!pe.available) continue;
      if (!this._dirSafe(pe.planet, pe.dir, 1.5)) continue;
      let d = pe.pos.distanceTo(b.pos);
      if (pe.planet !== this._curPlanet()) d += 14;
      if (d < bd) { bd = d; best = pe; }
    }
    return bd < 60 ? best : null;
  }

  _updateGoal(dt) {
    const s = this.self, b = s.body, g = this.goal;
    g.t += dt;
    const cur = this._curPlanet();
    if (cur && this.visited[0] !== cur) {
      this.visited.unshift(cur);
      if (this.visited.length > 3) this.visited.length = 3;
    }
    const tgt = this.target;
    const m = tgt ? this.mem.get(tgt.id) : null;
    this.noTargetT = tgt ? 0 : this.noTargetT + dt;

    // 1. heal
    const hurt = s.health < (tgt ? 35 : 50);
    if (hurt) {
      const pe = g.type === 'pearl' && g.pearl && g.pearl.available ? g.pearl : this._nearestPearl();
      if (pe) { this._setGoal('pearl', pe.planet, pe.pos, pe); g.dir.copy(pe.dir); return; }
    }
    if (g.type === 'pearl') g.done = true;

    // 2. fight / chase
    if (tgt && m) {
      const tp = m.planet;
      if (tp && cur && tp !== cur) {
        this.pushT += dt;
        const d = m.pos.distanceTo(b.pos);
        const delay = this.diff.pushDelay * (1.5 - this.persona.aggr);
        const push = !m.visible || this.pushT > delay || d > 46 || (g.type === 'chase' && g.planet === tp);
        if (push && this._dirSafe(tp, _d.subVectors(m.pos, tp.center).normalize(), 1.5)) {
          this._setGoal('chase', tp, m.pos);
          return;
        }
        this._setGoal('fight', cur, null);
        return;
      }
      this.pushT = Math.max(0, this.pushT - dt * 0.5);
      if (m.visible) this._setGoal('fight', cur, null);
      else this._setGoal('chase', tp || cur, m.pos);
      return;
    }

    // 3. patrol
    if (g.type !== 'patrol' || g.done || g.t > 28 || !g.planet) this._pickPatrol();
  }

  /* ================================================================ combat */

  _prefRange(w) {
    const p = this.persona;
    if (w === 2) return 30 + p.range * 0.6;
    if (w === 1) return 11 + p.range * 0.45;
    return p.range;
  }

  _pickWeapon(dist, visible, targetGrounded, tgt) {
    const s = this.self, p = this.persona;
    const sc = [0, 0, 0];
    sc[0] = dist < 36 ? 1.0 - dist / 70 : 0.2;
    if (dist < 7) sc[0] += 0.4;
    sc[1] = dist > 7.5 && dist < 30 ? (targetGrounded ? 0.82 : 0.5) - Math.abs(dist - 15) / 45 : -0.5;
    sc[2] = dist > 30 ? 1.15 : dist > 19 ? 0.6 : 0.1;
    if (!visible) { sc[1] = dist > 7.5 && dist < 30 ? 1.3 : 0; sc[0] -= 0.3; sc[2] -= 0.3; }
    if (tgt && tgt.health <= 27 && dist < 30) sc[0] += 0.25; // finish with the fast gun
    sc[p.fav] += 0.22;
    for (let i = 0; i < 3; i++) {
      if (s.ammo && s.ammo[i] <= 0) sc[i] -= 0.55;
      if (i === s.weapon) sc[i] += 0.14;
    }
    let best = 0;
    for (let i = 1; i < 3; i++) if (sc[i] > sc[best]) best = i;
    return best;
  }

  /**
   * Shooting-method ballistic solver: find the launch direction from `origin` so that a
   * projectile of weapon `w`, integrated exactly like Projectiles.update in the arena's real
   * gravity (planets, black hole, pocket wells), passes through `target`.
   * @param elev extra elevation (radians, toward `up`) of the first guess — used for lobbed bombs
   */
  _solve(origin, target, w, up, elev, out) {
    const arena = this.game.arena;
    const h = 1 / 60;
    const maxT = Math.min(w.fuse ? w.fuse - 0.05 : w.life, 2.6);
    _aim.copy(target);
    if (elev > 0) {
      _a.subVectors(target, origin);
      const d = _a.length();
      _aim.addScaledVector(up, Math.tan(elev) * d);
    }
    let bestD = Infinity, bestT = 0, blocked = false;
    const dir = out.dir;
    for (let it = 0; it < 4; it++) {
      dir.subVectors(_aim, origin).normalize();
      _p.copy(origin);
      _v.copy(dir).multiplyScalar(w.speed);
      bestD = Infinity; bestT = 0; blocked = false;
      const last = it === 3;
      _prev.copy(_p);
      let n = 0;
      for (let t = h; t <= maxT; t += h) {
        arena.gravityAt(_p, _g);
        _v.addScaledVector(_g.acc, w.gravity * h);
        _p.addScaledVector(_v, h);
        const d = _p.distanceTo(target);
        if (d < bestD) { bestD = d; bestT = t; _best.copy(_p); }
        else if (d > bestD + 1.5) break;
        if (last && ++n % 3 === 0) {
          // obstruction test along the final trajectory
          _f.subVectors(_p, _prev);
          const sl = _f.length();
          if (sl > 1e-4) {
            const hit = arena.raycast(_prev, _f.multiplyScalar(1 / sl), sl);
            if (hit) {
              const near = hit.point.distanceTo(target);
              if (near > (w.splash ? w.splash * 0.55 : 1.1)) blocked = true;
              else { bestD = Math.min(bestD, near); bestT = t; }
              break;
            }
          }
          _prev.copy(_p);
        }
      }
      if (last) break;
      _aim.add(_c.subVectors(target, _best));
      if (bestD < 0.12 && it < 2) it = 2; // converged: go straight to the checked pass
    }
    out.t = bestT;
    out.miss = bestD;
    out.blocked = blocked;
    return out;
  }

  _combat(dt) {
    const s = this.self, b = s.body, D = this.diff, P = this.persona;
    const tgt = this.target;
    const up = b.up;
    this.aimAge += dt;
    this.combatVisible = false;
    this.weaponT -= dt;
    this.wellWait = Math.max(0, this.wellWait - (s.wellCd <= 0 ? dt : 0));

    // ---------- no target: keep the gun loaded, scan the horizon
    if (!tgt) {
      this.sol.ok = false;
      this.stableT = 0;
      if (s.ammo && this.noTargetT > 1.2 && this.switchLock <= 0) {
        const w = WEAPONS[s.weapon];
        if (s.ammo[s.weapon] < w.mag) { if (!(s.reloadT > 0)) this.input.reloadPressed = true; }
        else {
          // top up the other guns while it is quiet
          for (let i = 0; i < 3; i++) {
            if (s.ammo[i] < WEAPONS[i].mag * 0.5) { this.input.weaponSel = i; this.switchLock = 0.6; break; }
          }
        }
      }
      return;
    }

    const m = this.mem.get(tgt.id);
    const visible = m.visible;
    const age = this.now - m.seenT;
    // where we believe the target is
    const tp = this.tp;
    if (visible) tp.copy(tgt.body.pos);
    else tp.copy(m.pos).addScaledVector(m.vel, Math.min(age, 0.6));
    const tv = visible ? m.est : m.vel;
    const dist = tp.distanceTo(_eye);
    const tGrounded = visible ? !!tgt.body.grounded : true;
    if (visible) this.reactT = Math.max(0, this.reactT - dt);

    // ---------- weapon choice
    if (this.weaponT <= 0) {
      this.weaponT = 0.3;
      this.wantWeapon = this._pickWeapon(dist, visible, tGrounded, tgt);
    }
    if (this.wantWeapon !== s.weapon && this.switchLock <= 0 && this.wellAim <= 0) {
      this.input.weaponSel = this.wantWeapon;
      this.switchLock = 1.1;
      this.sol.ok = false;
      this.solveT = 0;
      this.stableT = 0;
    }
    const wi = s.weapon;
    if (s.ammo && s.ammo[wi] <= 0 && !(s.reloadT > 0)) this.input.reloadPressed = true;

    // ---------- pocket black hole
    if (this.wellAim > 0) this.wellAim -= dt;
    else if (visible && s.wellCd <= 0 && this.wellWait <= 0 && this.reactT <= 0 && dist > 11 && dist < 23 && !(tgt.protectT > 0)) {
      this.wellWait = (4 + this.rng() * 9) / (D.well * P.wellLove);
      if (this.rng() < D.well) this.wellAim = 0.7;
    }
    const aimW = this.wellAim > 0 ? 3 : wi;
    const w = WEAPONS[aimW];

    // ---------- ballistic solution (12 Hz), extrapolated in between
    this.solveT -= dt;
    if (this.solveT <= 0 || this.sol.weapon !== aimW) {
      this.solveT = 0.08;
      const sol = this.sol;
      if (!sol.dir) sol.dir = new THREE.Vector3();
      const tup = tgt.body.up;
      // lead: flight time from the previous solution, refined once
      let tf = sol.ok && sol.weapon === aimW ? sol.t : dist / w.speed;
      const lead = D.lead;
      const tPlanet = tGrounded ? (visible ? tgt.body.groundPlanet : m.planet) : null;
      const predict = (out, time) => {
        out.copy(tp).addScaledVector(tv, time * lead);
        if (tPlanet) {
          // a walker follows the curve of its planet
          const r = _b.subVectors(tp, tPlanet.center).length();
          _b.subVectors(out, tPlanet.center).addScaledVector(tPlanet.vel, -time * lead);
          out.copy(tPlanet.center).addScaledVector(tPlanet.vel, time * lead).addScaledVector(_b.normalize(), r);
        } else if (visible && tgt.body.gravity && time > 0.12) {
          out.addScaledVector(tgt.body.gravity.acc, 0.5 * time * time * lead * 0.7);
        }
        if (aimW === 1) out.addScaledVector(tup, -0.25);
        return out;
      };
      const target = predict(_d.set(0, 0, 0), tf);
      this._solve(_eye, target, w, up, 0, sol);
      if (Math.abs(sol.t - tf) > 0.04 && !sol.blocked) {
        predict(target, sol.t);
        this._solve(_eye, target, w, up, 0, sol);
      }
      sol.lob = false;
      if ((sol.blocked || sol.miss > 1.2) && aimW === 1 && dist < 30) {
        // direct line blocked by the horizon: lob the bomb around the planet
        for (const el of [0.5, 0.95]) {
          this._solve(_eye, predict(target, 0.9), w, up, el, sol);
          if (!sol.blocked && sol.miss < 1.6) { sol.lob = true; break; }
        }
      }
      sol.ok = !sol.blocked && sol.miss < (w.splash ? 2.2 : 1.0);
      sol.weapon = aimW;
      sol.dist = dist;
      // store as an aim point that drifts with the target between solves
      this.aimPoint.copy(_eye).addScaledVector(sol.dir, Math.max(dist, 4));
      this.aimVel.copy(tv);
      this.aimAge = 0;
    }
    // desired direction now
    _b.copy(this.aimPoint).addScaledVector(this.aimVel, this.aimAge).sub(_eye);
    if (_b.lengthSq() > 1e-6) this.desired.copy(_b.normalize());

    // ---------- smoothed aim error, shrinking while we stay on the target
    this.noiseT -= dt;
    if (this.noiseT <= 0) {
      this.noiseT = 0.3 + this.rng() * 0.5;
      const ang = this.rng() * Math.PI * 2;
      const mag = Math.sqrt(-2 * Math.log(1 - this.rng() * 0.999)) * 0.7;
      this.noiseTarget.set(Math.cos(ang) * mag, Math.sin(ang) * mag);
    }
    this.noise.lerp(this.noiseTarget, damp(4.5, dt));
    const onT = clamp((this.now - this.targetSince) / 1.6, 0, 1);
    _c.copy(tv).addScaledVector(b.vel, -1);
    _c.addScaledVector(this.desired, -_c.dot(this.desired));
    const angSpeed = _c.length() / Math.max(dist, 3);
    const amp = D.noise * (1 + (D.settle - 1) * onT) * (1 + Math.min(2.2, angSpeed * 1.6)) * (b.grounded ? 1 : 1.35) *
      (visible ? 1 : 1.5);
    _c.crossVectors(this.desired, up);
    if (_c.lengthSq() < 1e-6) _c.set(1, 0, 0);
    _c.normalize();
    _e.crossVectors(_c, this.desired);
    this.desired.addScaledVector(_c, this.noise.x * amp).addScaledVector(_e, this.noise.y * amp).normalize();
    this.fireThresh = aimW === 2 ? 0.006 + 0.3 / Math.max(dist, 4)
      : aimW === 0 ? 0.012 + (0.55 * D.fireK) / Math.max(dist, 3)
        : 0.03 + (0.9 * D.fireK) / Math.max(dist, 5);
    this.combatDist = dist;
    this.combatVisible = visible;

    // ---------- footwork
    _b.subVectors(tp, b.pos);
    makeTangent(_b, up); // along the ground toward the target
    _c.crossVectors(up, _b); // sideways
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = (0.5 + this.rng() * 1.3) / P.strafe;
      if (this.rng() < 0.75) this.strafeSign = -this.strafeSign;
    }
    const pref = this._prefRange(wi);
    let k = clamp((dist - pref) / 6, -1, 1);
    if (k > 0) k *= 0.5 + P.aggr * 0.6;
    if (!visible) k = 1;
    if (s.health < 30 && visible) k = Math.min(k, -0.6);
    if (s.ammo && (s.ammo[wi] <= 0 || s.reloadT > 0)) k = Math.min(k, -0.3);
    this.wish.copy(_b).multiplyScalar(k).addScaledVector(_c, this.strafeSign * D.strafe * (visible ? 1 : 0.25));

    // ---------- hops and side dashes
    this.jumpT -= dt;
    if (visible && this.jumpT <= 0) {
      this.jumpT = (0.6 + this.rng() * 1.6) / (D.jumpRate * 5 * P.jumpy);
      if (b.grounded && !this.hop && dist < 40 && this._selfSafe(_v.copy(b.vel).addScaledVector(up, TUNE.jumpSpeed), false)) {
        this.input.jumpPressed = true;
        this.input.jumpHeld = true;
        this.jumpHold = 0.12 + this.rng() * 0.3;
      }
    }
  }

  /* ============================================================ navigation */

  _nodePos(node) { return node.planet ? node.planet.center : node.anchor.pos; }

  _bhSegSafe(a, b, clear = BH_CLEAR) {
    const bh = this.game.arena.blackHole;
    if (!bh) return true;
    return distPointSeg(bh.pos, a, b) > bh.r + clear;
  }

  /**
   * Cost of one hop between two nodes (planet / anchor / free position), Infinity if impossible.
   * from/to: { planet } | { anchor } | { pos }
   */
  _edge(from, to, maxLen) {
    const arena = this.game.arena;
    const tc = this._nodePos(to);
    const F = _e, E = _f;
    if (from.planet) {
      _c.subVectors(tc, from.planet.center).normalize();
      F.copy(from.planet.center).addScaledVector(_c, from.planet.r + 1.2);
    } else F.copy(from.anchor ? from.anchor.pos : from.pos);
    if (to.planet) {
      _c.subVectors(F, to.planet.center).normalize();
      E.copy(to.planet.center).addScaledVector(_c, to.planet.r + 0.6);
    } else E.copy(to.anchor.pos);
    const len = F.distanceTo(E);
    if (len > maxLen) return Infinity;
    if (!this._bhSegSafe(F, E)) return Infinity;
    if (!arena.lineOfSight(F, E)) return Infinity;
    if (to.planet && arena.blackHole) {
      // landing spot must be ruled by the planet, not by the hole
      if (arena.gravityAt(_p.copy(E).addScaledVector(_c, 1.5), _g).source !== to.planet) return Infinity;
    }
    return len + 9 + (to.anchor ? 7 : 0);
  }

  /** Dijkstra over planets + anemone anchors. Returns the first node to hop to, or null. */
  _route(fromPlanet, goalPlanet) {
    const arena = this.game.arena, b = this.self.body;
    const nodes = this._nodes || (this._nodes = [
      ...arena.planets.map((p) => ({ planet: p })),
      ...arena.anchors.map((a) => ({ anchor: a })),
    ]);
    const n = nodes.length;
    const dist = new Array(n).fill(Infinity);
    const first = new Array(n).fill(-1);
    const done = new Array(n).fill(false);
    const src = fromPlanet ? { planet: fromPlanet } : { pos: b.pos };
    let goalI = -1;
    for (let i = 0; i < n; i++) {
      if (nodes[i].planet === goalPlanet) goalI = i;
      if (nodes[i].planet === fromPlanet && fromPlanet) continue;
      const c = this._edge(src, nodes[i], fromPlanet ? MAX_HOP : TUNE.grappleRange - 3);
      if (c < Infinity) { dist[i] = c; first[i] = i; }
    }
    if (goalI < 0) return null;
    for (;;) {
      let u = -1, ud = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      if (u < 0) return null;
      if (u === goalI) return nodes[first[u]];
      done[u] = true;
      for (let i = 0; i < n; i++) {
        if (done[i] || i === u) continue;
        if (nodes[i].planet && nodes[i].planet === fromPlanet) continue;
        const c = this._edge(nodes[u], nodes[i], MAX_HOP);
        if (ud + c < dist[i]) { dist[i] = ud + c; first[i] = first[u]; }
      }
    }
  }

  /** Find a point on planet T the grapple can really hook from the eye. Returns offset from T.center or null. */
  _grappleOffset(T, out) {
    const arena = this.game.arena, up = this.self.body.up;
    const range = TUNE.grappleRange - GRAPPLE_MARGIN;
    for (let i = 0; i < 4; i++) {
      if (i === 0) _c.set(0, 0, 0);
      else if (i === 1) _c.copy(up).multiplyScalar(T.r * 0.55);
      else if (i === 2) _c.subVectors(_eye, T.center).normalize().multiplyScalar(T.r * 0.75);
      else _c.copy(up).multiplyScalar(T.r * 0.88);
      _d.copy(T.center).add(_c).sub(_eye);
      const l = _d.length();
      if (l - T.r > range) continue;
      _d.multiplyScalar(1 / l);
      const hit = arena.raycast(_eye, _d, range, true);
      if (hit && hit.planet === T && hit.kind !== 'anchor' && this._bhSegSafe(_eye, hit.point, 8.5)) {
        return out.copy(_c);
      }
    }
    return null;
  }

  _startGrapple(node, offset, rescue = false) {
    this.hop = {
      kind: 'grapple', planet: node.planet || null, anchor: node.anchor || null,
      offset: offset ? offset.clone() : new THREE.Vector3(), phase: 'align', t: 0, rescue,
    };
  }

  /** Try to start the hop toward `node` from where we stand / fly. */
  _tryLaunch(node, cur) {
    const b = this.self.body, g = b.grapple, up = b.up;
    const grappleReady = g.state === 'idle' && g.cooldown <= 0;
    if (node.anchor) {
      const d = node.anchor.pos.distanceTo(_eye);
      if (grappleReady && d < TUNE.grappleRange - GRAPPLE_MARGIN && this.game.arena.lineOfSight(_eye, node.anchor.pos) &&
        this._bhSegSafe(_eye, node.anchor.pos, 8.5)) {
        this._startGrapple(node, null);
        return true;
      }
      return false;
    }
    const T = node.planet;
    _a.subVectors(T.center, b.pos);
    const dc = _a.length();
    const gap = dc - T.r - b.radius;
    const overhead = _a.multiplyScalar(1 / dc).dot(up);
    const canJump = cur && b.grounded && gap < 10.5 && overhead > 0.93 && b.ink >= TUNE.inkCost && b.inkCd <= 0 &&
      this._bhSegSafe(b.pos, T.center, 5);
    if (this.hopPref === 'jump' && cur && gap < 10.5) {
      if (canJump) { this.hop = { kind: 'jump', planet: T, phase: 'align', t: 0 }; return true; }
      if (this.launchT < 3.5) return false; // keep walking until the planet is overhead
    }
    if (grappleReady) {
      const off = this._grappleOffset(T, _b);
      if (off) { this._startGrapple(node, off); return true; }
    }
    if (canJump) { this.hop = { kind: 'jump', planet: T, phase: 'align', t: 0 }; return true; }
    return false;
  }

  _endHop(cool = 0.15) {
    this.hop = null;
    this.hopCool = cool;
    this.airPlanT = 0.05;
  }

  _hopAimDir(hop, out) {
    if (hop.anchor) out.subVectors(hop.anchor.pos, _eye);
    else out.copy(hop.planet.center).add(hop.offset).sub(_eye);
    return out.normalize();
  }

  _runHop(dt) {
    const s = this.self, b = s.body, g = b.grapple, hop = this.hop, inp = this.input, up = b.up;
    hop.t += dt;
    if (hop.kind === 'grapple') {
      if (hop.phase === 'align') {
        this.lookOverride = true;
        this._hopAimDir(hop, this.desired);
        this.lookRate = hop.rescue ? Math.max(14, this.diff.turn * 2.5) : Math.max(8, this.diff.turn * 1.8);
        // keep running toward the launch point while lining up
        if (!hop.rescue) makeTangent(this.wish.copy(this.desired), up);
        if (hop.t > (hop.rescue ? 0.8 : 1.4)) this._endHop(0.3);
        return;
      }
      // pulling
      inp.grappleHeld = true;
      if (g.state === 'idle' || g.state === 'retract') {
        // missed, or the body let go by itself (arrived / timed out)
        this._endHop(0.1);
        inp.grappleHeld = false;
        return;
      }
      if (g.state === 'attached') {
        const d = g.point.distanceTo(b.pos);
        const src = b.gravity.source;
        if (hop.planet) {
          if ((src === hop.planet && d < (hop.rescue ? 4 : 7)) || d < 2.5) { inp.grappleHeld = false; this._endHop(0.2); return; }
        } else if (d < 3.2) { inp.grappleHeld = false; this._endHop(0); return; }
        makeTangent(this.wish.subVectors(g.point, b.pos), up).multiplyScalar(0.6);
      }
      return;
    }
    // ---- jump + ink jet
    const T = hop.planet;
    _a.subVectors(T.center, _eye).normalize();
    if (hop.phase === 'align') {
      this.lookOverride = true;
      this.desired.copy(_a);
      this.lookRate = Math.max(8, this.diff.turn * 1.8);
      if (!b.grounded || hop.t > 1.2) { this._endHop(0.3); return; }
      if (angleBetween(this.look, _a) < 0.14) {
        inp.jumpPressed = true;
        inp.jumpHeld = true;
        hop.phase = 'rise';
        hop.t = 0;
      }
      return;
    }
    inp.jumpHeld = true;
    this.lookOverride = hop.t < 0.6 || hop.phase === 'rise';
    this.desired.copy(_a);
    this.lookRate = Math.max(8, this.diff.turn * 1.8);
    if (b.gravity.source === T) { this._endHop(0.1); return; }
    if (hop.phase === 'rise') {
      if (hop.t >= 0.13) {
        inp.inkPressed = true;
        this.freezeMove = true; // no wish: the jet goes exactly along the look direction
        hop.phase = 'coast';
        hop.t = 0;
        hop.jets = 1;
      }
      return;
    }
    // coast
    if (hop.t > 0.4) {
      const toward = b.vel.dot(_a);
      if (toward < 3) {
        if (hop.jets < 2 && b.ink >= TUNE.inkCost && b.inkCd <= 0 && angleBetween(this.look, _a) < 0.3) {
          inp.inkPressed = true;
          this.freezeMove = true;
          this.lookOverride = true;
          hop.jets++;
          hop.t = 0.1;
        } else { this.hopPref = 'grapple'; this._endHop(0.1); return; }
      }
    }
    if (hop.t > 2.2 || (b.grounded && hop.t > 0.3)) { this.hopPref = 'grapple'; this._endHop(0.2); }
  }

  _navigate(dt) {
    const s = this.self, b = s.body, goal = this.goal, up = b.up;
    const cur = this._curPlanet();
    if (this.hop) { this._runHop(dt); return; }
    const gp = goal.planet;
    const fighting = goal.type === 'fight';
    if (this.wanderT > 0) {
      // forced detour after being stuck
      this.wanderT -= dt;
      makeTangent(this.wish.copy(this.wanderDir), up);
      return;
    }
    if (!gp || gp === cur) {
      if (fighting || !goal.hasPoint || !cur) return;
      // walk along the great circle to the goal point
      cur.surfacePoint(goal.dir, _a, 0.55);
      const d = _a.distanceTo(b.pos);
      const visibleFight = this.target && this.combatVisible;
      if (d < 1.6) {
        if (goal.type === 'patrol') { goal.dwell -= dt; if (goal.dwell <= 0) goal.done = true; }
        else if (goal.type === 'chase') { goal.dwell = 0; if (!visibleFight) goal.hasPoint = false; }
        return;
      }
      makeTangent(_b.subVectors(_a, b.pos), up);
      if (visibleFight && goal.type === 'pearl') this.wish.multiplyScalar(0.3).add(_b); // run for the pearl, still weaving
      else if (visibleFight) this.wish.multiplyScalar(0.6).addScaledVector(_b, 0.8);
      else this.wish.copy(_b);
      return;
    }
    // ---- need to change planet
    if (b.grounded && cur) {
      this.routeT -= dt;
      if (this.routeT <= 0 || !this.nextNode) {
        this.routeT = 0.4;
        const node = this._route(cur, gp);
        if (!node) { goal.fail = (goal.fail || 0) + 0.4; if (goal.fail > 1.2) { goal.done = true; goal.fail = 0; if (goal.type !== 'patrol') this._pickPatrol(); } }
        else {
          goal.fail = 0;
          if (!this.nextNode || this.nextNode !== node) {
            this.launchT = 0;
            const gap = this._nodePos(node).distanceTo(b.pos) - (node.planet ? node.planet.r : 0);
            this.hopPref = node.planet && gap < 22 && this.rng() < 0.45 ? 'jump' : 'grapple';
          }
          this.nextNode = node;
        }
      }
      const node = this.nextNode;
      if (!node) { this.wish.multiplyScalar(0.5); return; }
      this.launchT += dt;
      makeTangent(_b.subVectors(this._nodePos(node), b.pos), up);
      const strafe = this.target && this.combatVisible ? 0.35 : 0;
      this.wish.multiplyScalar(strafe).add(_b);
      this.launchCheckT -= dt;
      if (this.launchCheckT <= 0 && this.hopCool <= 0) {
        this.launchCheckT = 0.1;
        this._tryLaunch(node, cur);
      }
      return;
    }
    // ---- airborne, no hop running: chain the next grapple (after an anchor, a jump, a knockback…)
    if (!b.grounded && b.airT > 0.3 && this.hopCool <= 0) {
      this.airPlanT -= dt;
      if (this.airPlanT <= 0) {
        this.airPlanT = 0.15;
        if (b.grapple.state === 'idle' && b.grapple.cooldown <= 0) {
          const node = this._route(null, gp);
          if (node) this._tryLaunch(node, null);
        }
      }
    }
  }

  /* ================================================================ safety */

  /**
   * Predict our free flight for ~2 s from the current position with velocity `v0`.
   * Unsafe when the black hole takes over, when we pass close to it, or when we leave
   * every gravity field.
   */
  _selfSafe(v0, floaty) {
    const arena = this.game.arena, b = this.self.body, bh = arena.blackHole;
    const h = 1 / 20;
    const p = _p.copy(b.pos), v = _f.copy(v0);
    let lost = 0;
    for (let t = 0; t < 2.2; t += h) {
      arena.gravityAt(p, _g);
      v.addScaledVector(_g.acc, h * (floaty && t < TUNE.inkFloatTime ? 0.35 : 1));
      p.addScaledVector(v, h);
      if (bh) {
        if (_g.source === bh) return false;
        if (p.distanceTo(bh.pos) < bh.r + BH_CLEAR - 1) return false;
      }
      if (!_g.source) { lost += h; if (lost > 0.7) return false; }
      else lost = 0;
      if (t > 0.15) {
        for (const pl of arena.planets) {
          if (p.distanceToSquared(pl.center) < (pl.r + 0.7) * (pl.r + 0.7)) return _g.source === pl || !bh;
        }
      }
      if (p.lengthSq() > arena.boundsRadius * arena.boundsRadius) return false;
    }
    return !!_g.source && _g.source !== bh;
  }

  /** Best thing to hook to get out of trouble. */
  _rescueNode(outOffset) {
    const arena = this.game.arena, b = this.self.body, bh = arena.blackHole;
    let best = null, bs = -Infinity;
    const myBh = bh ? b.pos.distanceTo(bh.pos) : 0;
    const off = new THREE.Vector3();
    for (const p of arena.planets) {
      const d = p.center.distanceTo(_eye) - p.r;
      if (d > TUNE.grappleRange - GRAPPLE_MARGIN) continue;
      let sc = -d;
      if (bh) sc += (p.center.distanceTo(bh.pos) - myBh) * 0.6;
      if (sc <= bs) continue;
      if (!this._grappleOffset(p, off)) continue;
      bs = sc; best = { planet: p }; outOffset.copy(off);
    }
    for (const a of arena.anchors) {
      const d = a.pos.distanceTo(_eye);
      if (d > TUNE.grappleRange - GRAPPLE_MARGIN || d < 4) continue;
      let sc = -d - 10;
      if (bh) sc += (a.pos.distanceTo(bh.pos) - myBh) * 0.6;
      if (sc <= bs) continue;
      if (!arena.lineOfSight(_eye, a.pos) || !this._bhSegSafe(_eye, a.pos, 5)) continue;
      bs = sc; best = { anchor: a }; outOffset.set(0, 0, 0);
    }
    return best;
  }

  _safety(dt) {
    const s = this.self, b = s.body, arena = this.game.arena, bh = arena.blackHole, g = b.grapple;
    const src = b.gravity.source;
    this.inner = false;
    if (bh && b.grounded && b.groundPlanet) {
      // standing on the face of a planet that looks at the hole: one hop would hand us to it
      this.inner = arena.gravityAt(_p.copy(b.pos).addScaledVector(b.up, 2.8), _g).source !== b.groundPlanet;
    }
    let danger = (bh && src === bh) || (!src && b.lostT > 0.2);
    if (!danger && !b.grounded && g.state !== 'attached' && g.state !== 'shoot') {
      this.safetyT -= dt;
      if (this.safetyT <= 0) {
        this.safetyT = 0.15;
        this.unsafe = !this._selfSafe(b.vel, b.floatT > 0);
      }
      danger = this.unsafe;
    } else this.unsafe = false;
    if (!danger) return;
    if (this.hop && this.hop.kind === 'grapple' && (this.hop.rescue || this.hop.phase === 'pull')) {
      // a pull that drags us deeper toward the hole is dropped (the grapple is free again after its cooldown)
      const sinking = bh && src === bh && g.state === 'attached' && !this.hop.rescue &&
        b.vel.dot(_a.subVectors(bh.pos, b.pos).normalize()) > 6 && g.point.distanceTo(bh.pos) < b.pos.distanceTo(bh.pos) + 4;
      if (!sinking) return;
      this.hop = null;
    }

    // 1. grapple something safe
    if (g.state === 'idle' && g.cooldown <= 0) {
      const off = _b;
      const node = this._rescueNode(off);
      if (node) {
        this._startGrapple(node, off, true);
        this._runHop(0);
        return;
      }
    }
    // 2. ink jet toward the nearest safe ground / away from the hole
    this.hop = null;
    let bestP = null, bd = Infinity;
    for (const p of arena.planets) {
      const d = p.center.distanceTo(b.pos) - p.r;
      if (d < bd) { bd = d; bestP = p; }
    }
    if (bestP) {
      _a.subVectors(bestP.center, _eye).normalize();
      if (bh) {
        // never jet through the hole: bend the direction away from it
        _c.subVectors(_eye, bh.pos).normalize();
        if (_a.dot(_c) < -0.5) _a.addScaledVector(_c, 1.2).normalize();
      }
      this.lookOverride = true;
      this.desired.copy(_a);
      this.lookRate = Math.max(14, this.diff.turn * 2.5);
      if (b.ink >= TUNE.inkCost && b.inkCd <= 0 && angleBetween(this.look, _a) < 0.4 && b.vel.dot(_a) < 14) {
        this.input.inkPressed = true;
        this.freezeMove = true;
      }
    }
  }

  /* =============================================================== steering */

  _steer(dt) {
    const s = this.self, b = s.body, up = b.up, arena = this.game.arena, inp = this.input;
    // ---- progress bookkeeping (in the frame of the planet we stand on)
    _a.subVectors(b.pos, this.lastPos);
    if (_a.lengthSq() > 25) _a.set(0, 0, 0);
    if (b.grounded && b.groundPlanet) _a.addScaledVector(b.groundPlanet.vel, -dt);
    this.prog.add(_a);
    this.lastPos.copy(b.pos);
    const wantsMove = this.wish.lengthSq() > 0.09;
    this.shortMax = Math.max(this.shortMax, this.prog.distanceTo(this.progShort));
    this.longMax = Math.max(this.longMax, this.prog.distanceTo(this.progLong));
    this.shortT += dt;
    this.longT += dt;
    if (this.shortT > 1.1) {
      if (wantsMove && b.grounded && this.shortMax < 0.9) {
        // blocked by a rock: hop over it and try the other side
        this.avoidSide = -this.avoidSide;
        this.sidestepT = 0.5;
        if (!this.inner && this._selfSafe(_v.copy(b.vel).addScaledVector(up, TUNE.jumpSpeed), false)) {
          inp.jumpPressed = true; inp.jumpHeld = true; this.jumpHold = 0.3;
        }
      }
      this.shortT = 0; this.shortMax = 0; this.progShort.copy(this.prog);
    }
    if (this.longT > 4) {
      if (this.longMax < 2) {
        // no progress at all: drop the plan
        this.hop = null;
        this.goal.done = true;
        this.nextNode = null;
        if (this.goal.type === 'patrol' || !this.target) this._pickPatrol();
        this.wanderT = 1.2;
        this.wanderDir.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5);
        makeTangent(this.wanderDir, up);
        this.strafeSign = -this.strafeSign;
      }
      this.longT = 0; this.longMax = 0; this.progLong.copy(this.prog);
    }

    if (!b.grounded || !b.groundPlanet) return;
    const wl = this.wish.length();

    // ---- stay off the face that looks into the black hole
    if (this.inner && arena.blackHole) {
      _a.subVectors(b.pos, arena.blackHole.pos);
      makeTangent(_a, up);
      this.wish.multiplyScalar(0.35).add(_a);
    }

    // ---- side dash when hit
    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      if (this.dodgeT <= 0 && !this.hop && b.ink >= TUNE.inkCost && b.inkCd <= 0 && !this.inner) {
        _a.crossVectors(this.heading, up).normalize().multiplyScalar(this.dodgeSign); // side
        _v.copy(_a).addScaledVector(up, 0.18).normalize().multiplyScalar(TUNE.inkImpulse).addScaledVector(b.vel, 0.3);
        let ok = this._selfSafe(_v, true);
        if (!ok) {
          _a.negate();
          _v.copy(_a).addScaledVector(up, 0.18).normalize().multiplyScalar(TUNE.inkImpulse).addScaledVector(b.vel, 0.3);
          ok = this._selfSafe(_v, true);
        }
        if (ok) {
          // pure sideways wish (moveY < 0.3) => Body dashes along the wish direction
          this.wish.copy(_a);
          inp.inkPressed = true;
          return;
        }
      }
    }
    if (wl < 0.05) return;

    // ---- walk around boulders
    _b.copy(this.wish).multiplyScalar(1 / wl);
    const p = b.groundPlanet;
    for (const o of p.obstacles) {
      _c.copy(o.local).add(p.center).sub(b.pos);
      const ahead = _c.dot(_b);
      if (ahead < -0.3 || ahead > o.r + 3.2) continue;
      _c.addScaledVector(_b, -ahead).addScaledVector(up, -_c.dot(up)); // lateral offset of the rock
      const lat = _c.length();
      const clear = o.r + b.radius + 0.45;
      if (lat >= clear) continue;
      if (lat < 0.25) _c.crossVectors(up, _b).multiplyScalar(this.avoidSide);
      else _c.multiplyScalar(-1 / lat);
      this.wish.addScaledVector(_c, (1 - lat / clear) * 1.9 * wl);
    }
    if (this.sidestepT > 0) {
      this.sidestepT -= dt;
      _c.crossVectors(up, _b).multiplyScalar(this.avoidSide);
      this.wish.addScaledVector(_c, 1.2);
    }
    makeTangent(this.wish, up).multiplyScalar(Math.min(1, wl));
  }

  /* ================================================================ aiming */

  _turn(dt) {
    const b = this.self.body, up = b.up;
    if (!this.lookOverride && !this.target) {
      // nothing to shoot: look where we go and sweep the horizon
      this.scanPhase += dt;
      if (this.wish.lengthSq() > 0.02) _a.copy(this.wish).normalize();
      else _a.copy(this.heading);
      _a.applyAxisAngle(up, Math.sin(this.scanPhase * 0.9) * 0.75);
      _a.addScaledVector(up, 0.12 + Math.sin(this.scanPhase * 0.53) * 0.22).normalize();
      this.desired.copy(_a);
      this.lookRate = this.diff.turn * 0.6;
    }
    const ang = angleBetween(this.look, this.desired);
    const step = Math.min(this.lookRate * dt, ang * damp(16, dt) + 0.0008);
    rotateToward(this.look, this.desired, step);
    this.aimErr = angleBetween(this.look, this.desired);
  }

  /** Decisions that depend on the look direction the game will really use this frame. */
  _postAim(dt) {
    const s = this.self, b = s.body, hop = this.hop, arena = this.game.arena, inp = this.input;
    if (hop && hop.kind === 'grapple' && hop.phase === 'align') {
      const g = b.grapple;
      if (g.state !== 'idle' || g.cooldown > 0) return;
      const hit = arena.raycast(_eye, this.look, TUNE.grappleRange, true);
      let ok = false;
      if (hop.planet) ok = !!hit && hit.planet === hop.planet && hit.kind !== 'anchor';
      else {
        ok = !!hit && hit.anchor === hop.anchor;
        if (!hit && this.aimErr < 0.07 && hop.anchor.pos.distanceTo(_eye) < TUNE.grappleRange - 0.5) ok = true; // Body's aim assist
      }
      if (ok && hit && !this._bhSegSafe(_eye, hit.point, hop.rescue ? 2 : 8)) ok = false;
      if (ok) {
        inp.grapplePressed = true;
        inp.grappleHeld = true;
        hop.phase = 'pull';
        hop.t = 0;
      }
    }
    void dt;
  }

  _trigger(dt) {
    const s = this.self, inp = this.input, tgt = this.target;
    if (!tgt || this.lookOverride) { this.stableT = 0; this.firedLast = false; return; }
    const m = this.mem.get(tgt.id);
    const sol = this.sol;
    const onAim = this.aimErr < this.fireThresh;
    this.stableT = this.aimErr < this.fireThresh * 1.5 ? this.stableT + dt : 0;
    const ready = this.reactT <= 0 && sol.ok && !(tgt.protectT > 0);

    // pocket black hole
    if (this.wellAim > 0) {
      if (ready && m.visible && this.aimErr < 0.09 && sol.weapon === 3) {
        inp.wellPressed = true;
        this.wellAim = 0;
        this.sol.ok = false;
        this.solveT = 0;
      }
      return;
    }
    if (sol.weapon !== s.weapon) return;
    const wi = s.weapon;
    let fire = false;
    if (m.visible) {
      fire = ready && onAim;
      if (wi === 2) fire = fire && this.stableT >= this.diff.harpoonStable; // slow, heavy shot: only when steady
      if (wi === 1) fire = fire && (this.combatDist > 6.5 || s.health > 80) && this.combatDist > 4;
    } else if (wi === 1 && sol.lob && ready && onAim && this.now - m.seenT < 2.2 && this.rng() < this.diff.lob) {
      fire = true; // bomb lobbed over the horizon at the last known position
    }
    if (fire) {
      inp.fireHeld = true;
      // semi-auto weapons need a fresh press
      inp.firePressed = !this.firedLast || (!(s.fireCd > 0) && !WEAPONS[wi].auto);
      this.firedLast = !inp.firePressed || WEAPONS[wi].auto;
    } else this.firedLast = false;
  }
}
