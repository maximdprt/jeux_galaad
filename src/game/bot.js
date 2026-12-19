import * as THREE from 'three';
import { TUNE } from '../config.js';
import { WEAPONS } from './weapons.js';
import { clamp, damp, makeTangent, mulberry32 } from '../util/math.js';

/**
 * BotBrain — AI for one bot octopus in Turf War (see docs/ARCHITECTURE.md § Bot).
 *
 * What matters is painted SURFACE, so the default activity is painting; everything else
 * interrupts it. Each think():
 *   1. perception   enemies (line of sight, field of view, reaction time, "who hit me"), gravity wells
 *   2. goal         which planet / which unpainted zone (spread between team-mates)
 *   3. mode         flee > fight > refill > travel > paint
 *   4. paint        "frontier" steering toward ground that is not ours, weapon-specific technique
 *   5. ink          dive in own ink to refill, swim to travel, ink-launch out of it
 *   6. navigation   great-circle walking, planet graph (launch pads, grapple hops, jumps, anemones)
 *   7. safety       flight prediction, black hole / void rescue, gravity wells, stuck detection
 *
 * The brain only reads the world and returns a BotInput; it never mutates the game.
 * All randomness comes from a generator seeded by the bot id.
 */

const DIFFS = [
  // facile
  { reaction: 0.6, turn: 3.0, noise: 0.075, settle: 0.65, lead: 0.5, fireK: 1.9, strafe: 0.5, fovCos: 0.2,
    scan: 0.5, lowInk: 0.1, fullInk: 0.7, swimTravel: 0.3, bomb: 0.3, bombGap: 18, specialGap: 30, specialDelay: 7,
    fleeHp: 20, wellDodge: 0.3, harpoonStable: 0.4, chargeK: 0.75, leap: 0.3, paintRate: 0.75, mates: 0.4 },
  // normal
  { reaction: 0.35, turn: 4.8, noise: 0.038, settle: 0.42, lead: 0.88, fireK: 1.35, strafe: 0.85, fovCos: -0.15,
    scan: 0.3, lowInk: 0.22, fullInk: 0.88, swimTravel: 0.85, bomb: 0.7, bombGap: 10, specialGap: 16, specialDelay: 2.5,
    fleeHp: 34, wellDodge: 0.8, harpoonStable: 0.22, chargeK: 1, leap: 0.7, paintRate: 1, mates: 1 },
  // coriace
  { reaction: 0.18, turn: 7.5, noise: 0.018, settle: 0.3, lead: 1.0, fireK: 1.0, strafe: 1.0, fovCos: -0.4,
    scan: 0.2, lowInk: 0.28, fullInk: 0.95, swimTravel: 1, bomb: 1, bombGap: 7, specialGap: 9, specialDelay: 0.8,
    fleeHp: 42, wellDodge: 1, harpoonStable: 0.12, chargeK: 1.08, leap: 1, paintRate: 1, mates: 1.3 },
];

// weapon classes (index into the tables below) — several main weapons can share a class
const SHOOTER = 0, ROLLER = 1, CHARGER = 2, BLASTER = 3;
const BOMB = 3, SPECIAL = 4; // WEAPONS indices
const CLASS_OF = { shooter: SHOOTER, roller: ROLLER, charger: CHARGER, blaster: BLASTER };
const ENGAGE = [17, 10.5, 36, 14]; // distance at which each weapon class picks a fight (Mitraillette: 11.5)
const SCAN_D = [[2.6, 5, 7.5], [1.5, 3, 5], [2.6, 5.5, 8.5], [3, 5.5, 8]]; // frontier sampling distances per weapon
const SCAN_W = [1.25, 1, 0.7];
const SCAN_N = 8;
const MEMORY = 2.5; // seconds a lost target is remembered
const SIGHT = 70;
const GRAPPLE_MARGIN = 1.5;
const MAX_HOP = TUNE.grappleRange - 5; // planning range of one grapple hop
const BH_CLEAR = 10; // keep hop lines this far from the black hole surface
const PAD_R = 2.3; // launch pads trigger at ~2.05 u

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
const _h1 = new THREE.Vector3();
const _h2 = new THREE.Vector3();
const _h3 = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _s3 = new THREE.Vector3();
const _s4 = new THREE.Vector3();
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
  if (ang < 1e-5 || ang <= maxAngle) return v.copy(to);
  _h1.crossVectors(v, to);
  if (_h1.lengthSq() < 1e-10) {
    _h1.set(1, 0, 0);
    if (Math.abs(v.x) > 0.9) _h1.set(0, 1, 0);
    _h1.addScaledVector(v, -_h1.dot(v));
  }
  _h1.normalize();
  return v.applyAxisAngle(_h1, maxAngle).normalize();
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
      aggr: 0.3 + r() * 0.65, // how readily it leaves its painting to fight
      range: 6.5 + r() * 5, // preferred Gicleur fighting distance
      sweep: 0.45 + r() * 0.4, // yaw amplitude of the painting sweep (rad)
      sweepHz: 0.9 + r() * 0.8,
      tidy: r(), // 1: finishes a planet before leaving, 0: roams
      bomber: 0.5 + r(),
      special: 0.6 + r() * 0.8,
      swimmer: 0.7 + r() * 0.6,
      contest: r(), // likes repainting enemy turf
      jumpy: 0.6 + r() * 0.8,
      strafe: 0.75 + r() * 0.5,
      seed: h,
    };
    this.rng = mulberry32(h + 7919);
    this.input = {
      moveX: 0, moveY: 0,
      fwd: new THREE.Vector3(0, 0, -1),
      look: new THREE.Vector3(0, 0, -1),
      jumpPressed: false, jumpHeld: false, swimHeld: false, grapplePressed: false, grappleHeld: false,
      fireHeld: false, firePressed: false, bombPressed: false, specialPressed: false,
    };
    this.mem = new Map(); // enemy id -> memory record
    this.look = new THREE.Vector3(0, 0, -1);
    this.heading = new THREE.Vector3(0, 0, -1);
    this.wish = new THREE.Vector3();
    this.moveDir = new THREE.Vector3(0, 0, -1);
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
    this.progAny = new THREE.Vector3();
    this.frontDir = new THREE.Vector3();
    this.ownDir = new THREE.Vector3();
    this.wanderDir = new THREE.Vector3();
    this.fleeDir = new THREE.Vector3();
    this.goal = { planet: null, dir: new THREE.Vector3(0, 1, 0), t: 0, done: true };
    this.badPads = new Set();
    this.avoidPlanets = new Map(); // planet -> time until which it is not chosen as a goal
    this.sol = { ok: false, blocked: true, t: 0, miss: 99, weapon: -1, dir: new THREE.Vector3() };
    this.tsol = { ok: false, blocked: true, t: 0, miss: 99, dir: new THREE.Vector3() };
    this.now = 0;
    this.lastSpecialT = -99;
    this.reset();
  }

  /** Called on every respawn. */
  reset() {
    const s = this.self, b = s.body;
    this.target = null;
    this.targetSince = 0;
    this.reactT = 0;
    this.stableT = 0;
    this.sol.ok = false;
    this.solveT = 0;
    this.aimAge = 0;
    this.senseT = this.rng() * 0.12;
    this.strafeSign = this.rng() < 0.5 ? -1 : 1;
    this.strafeT = 0.5 + this.rng();
    this.jumpT = 1 + this.rng() * 3;
    this.jumpHold = 0;
    this.hurtT = -99;
    this.alertId = null;
    this.alertT = -99;
    this.lastHealth = s.health;
    this.mode = 'paint';
    this.fleeing = false;
    this.fleeT = 0;
    this.needInk = false;
    this.refillT = 0;
    this.hop = null;
    this.hopCool = 0;
    this.step = null;
    this.routeT = 0;
    this.routeFail = 0;
    this.launchT = 0;
    this.launchCheckT = 0;
    this.airPlanT = 0;
    this.safetyT = 0;
    this.unsafe = false;
    this.flight = null;
    this.lastPad = null;
    this.wantPad = null;
    this.inner = false;
    this.scanT = 0;
    this.frontScore = 0;
    this.ownScore = 0;
    this.ownHere = false;
    this.swimOk = false;
    this.swimT = 0;
    this.sweepPhase = this.rng() * 6;
    this.chargeEst = 0;
    this.wantCharge = 0;
    this.releaseOk = false;
    this.holdingCharge = false;
    this.chargeHeldT = 0;
    this.padStandT = 0;
    this.covT = 0;
    this.flickCd = 0;
    this.flickStep = 0;
    this.wantFire = false;
    this.wantPress = false;
    this.wantSwim = false;
    this.throw = null;
    this.bombT = 2 + this.rng() * 6;
    this.utilT = this.rng() * 0.3;
    this.specialReadyT = 0;
    this.avoidSide = this.rng() < 0.5 ? -1 : 1;
    this.sidestepT = 0;
    this.wanderT = 0;
    this.shortT = 0; this.shortMax = 0;
    this.longT = 0; this.longMax = 0; this.longWant = 0;
    this.anyT = 0; this.anyMax = 0;
    this.noiseT = 0;
    this.lookSet = false;
    this.lookRate = 0;
    this.wasGrounded = false;
    this.goal.done = true;
    this.goal.planet = null;
    this.lastPos.copy(b.pos);
    this.prog.set(0, 0, 0);
    this.progShort.set(0, 0, 0);
    this.progLong.set(0, 0, 0);
    this.progAny.set(0, 0, 0);
    makeTangent(this.look.copy(s.look), b.up);
    this.heading.copy(this.look);
    this.moveDir.copy(this.look);
    this.frontDir.copy(this.look);
    this.ownDir.copy(this.look);
    for (const m of this.mem.values()) { m.visible = false; m.seenT = -99; }
  }

  /** Optional hook: the game tells us who just hurt us. */
  onDamaged(attackerId) {
    this.hurtT = this.now;
    if (attackerId != null && attackerId !== this.self.id) {
      this.alertId = attackerId;
      this.alertT = this.now;
    }
  }

  /* ---------------------------------------------------------------- accessors */

  /** WEAPONS index of our main weapon. */
  get wi() { const s = this.self; const i = (s.weaponType ?? s.weapon ?? 0) | 0; return WEAPONS[i] && CLASS_OF[WEAPONS[i].kind] != null ? i : 0; }
  /** Weapon class: SHOOTER (Gicleur, Mitraillette), ROLLER, CHARGER, BLASTER (Tromblon). */
  get wt() { return CLASS_OF[WEAPONS[this.wi].kind]; }
  get engage() { return this.wi === 5 ? 11.5 : ENGAGE[this.wt]; }
  get ink() { const s = this.self; return s.ink ?? s.body.ink ?? 1; }
  get team() { return this.self.team ?? 1; }

  _isEnemy(c) { return c !== this.self && c.team !== this.self.team; }

  _slot() {
    if (this._slotV != null && this._slotN === this.game.combatants.length) return this._slotV;
    let i = 0;
    for (const c of this.game.combatants) {
      if (c === this.self) break;
      if (c.team === this.self.team) i++;
    }
    this._slotN = this.game.combatants.length;
    return (this._slotV = i);
  }

  /* ================================================================== main */

  think(dt) {
    const s = this.self, b = s.body, inp = this.input;
    this.now += dt;
    _eye.copy(b.pos).addScaledVector(b.up, TUNE.eyeHeight);

    inp.jumpPressed = inp.grapplePressed = inp.firePressed = inp.bombPressed = inp.specialPressed = false;
    inp.jumpHeld = inp.fireHeld = inp.grappleHeld = inp.swimHeld = false;
    inp.moveX = inp.moveY = 0;
    this.wish.set(0, 0, 0);
    this.lookSet = false;
    this.lookRate = this.diff.turn;
    this.wantFire = false;
    this.wantPress = false;
    this.wantSwim = false;
    this.wantCharge = 0;
    this.releaseOk = false;
    this.wantPad = null;
    this.hopCool = Math.max(0, this.hopCool - dt);
    this.flickCd = Math.max(0, this.flickCd - dt);
    this.bombT = Math.max(0, this.bombT - dt);
    if (this.jumpHold > 0) { this.jumpHold -= dt; inp.jumpHeld = true; }

    const cur = this._curPlanet();
    this._trackFlight(dt);
    this._trackEnemies(dt);
    this._senseDamage();
    this.senseT -= dt;
    if (this.senseT <= 0) {
      this.senseT = 0.12;
      this._perceive();
      this._chooseTarget();
      this._senseGround(cur);
    }
    this._updateGoal(dt, cur);
    this._decide(dt, cur);
    if (this.hop) this._runHop(dt);
    else if (!b.grounded) {
      // short hops in a fight keep the aim on the target; real flights are steered
      if (this.mode === 'fight' && this.target && b.airT < 0.9 && !this.flight) this._combat(dt, cur);
      else this._air(dt, cur);
    }
    else if (this.wanderT > 0) {
      this.wanderT -= dt;
      makeTangent(this.wish.copy(this.wanderDir), b.up);
      this._paintForward(cur);
    } else if (this.mode === 'flee') this._flee(dt, cur);
    else if (this.mode === 'fight') this._combat(dt, cur);
    else if (this.mode === 'refill') this._refill(dt, cur);
    else if (this.mode === 'travel') this._travel(dt, cur);
    else this._paint(dt, cur);
    if (b.grounded && !this.hop) this._utility(dt, cur);
    this._safety(dt, cur);
    this._steer(dt, cur);
    this._turn(dt);
    this._postAim(dt);

    // ---- movement basis: forward = look flattened on the ground (kept stable when looking straight up/down)
    const up = b.up;
    _a.copy(this.look).addScaledVector(up, -this.look.dot(up));
    if (_a.lengthSq() > 0.06) this.heading.copy(_a).normalize();
    else makeTangent(this.heading, up);
    inp.fwd.copy(this.heading);
    inp.look.copy(this.look);
    const wl = this.wish.length();
    if (wl > 1e-3) {
      if (wl > 1) this.wish.multiplyScalar(1 / wl);
      _b.crossVectors(this.heading, up).normalize(); // right
      inp.moveY = clamp(this.wish.dot(this.heading), -1, 1);
      inp.moveX = clamp(this.wish.dot(_b), -1, 1);
      if (wl > 0.3) makeTangent(this.moveDir.copy(this.wish), up);
    }
    this.lastHealth = s.health;
    this.wasGrounded = b.grounded;
    return inp;
  }

  /* ============================================================ perception */

  _memOf(c) {
    let m = this.mem.get(c.id);
    if (!m) {
      m = {
        id: c.id, visible: false, seenT: -99, sinceT: -99,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        prev: new THREE.Vector3().copy(c.body.pos), est: new THREE.Vector3(), wasAlive: false,
      };
      this.mem.set(c.id, m);
    }
    return m;
  }

  /** Velocity estimate from positions (works for remote players whose body.vel is not simulated). */
  _trackEnemies(dt) {
    for (const c of this.game.combatants) {
      if (!this._isEnemy(c)) continue;
      const m = this._memOf(c);
      if (!c.alive) { m.wasAlive = false; m.visible = false; m.seenT = -99; continue; }
      if (!m.wasAlive) { m.prev.copy(c.body.pos); m.est.set(0, 0, 0); m.wasAlive = true; }
      _a.subVectors(c.body.pos, m.prev);
      if (_a.lengthSq() > 9 || dt <= 0) m.est.set(0, 0, 0); // teleport / respawn
      else m.est.lerp(_a.multiplyScalar(1 / dt), 0.25);
      m.prev.copy(c.body.pos);
    }
  }

  _senseDamage() {
    const s = this.self;
    if (s.health < this.lastHealth - 0.5) {
      const big = s.health < this.lastHealth - 4; // a hit, not the slow burn of enemy ink
      if (big) this.hurtT = this.now;
      const att = big && s.lastAttacker != null ? this.game.combatants.find((c) => c.id === s.lastAttacker) : null;
      if (att && this._isEnemy(att) && att.alive) {
        this.alertId = att.id;
        this.alertT = this.now;
        const m = this._memOf(att);
        if (!m.visible) {
          // we know roughly where the shot came from, even without seeing the shooter
          m.pos.copy(att.body.pos);
          m.vel.copy(m.est);
          m.seenT = Math.max(m.seenT, this.now - MEMORY + 1.4);
        }
        this.strafeSign = -this.strafeSign;
        this.strafeT = 0.4 + this.rng() * 0.8;
      }
    }
  }

  _perceive() {
    const s = this.self, arena = this.game.arena;
    for (const c of this.game.combatants) {
      if (!this._isEnemy(c) || !c.alive) continue;
      const m = this._memOf(c);
      _a.copy(c.body.pos).addScaledVector(c.body.up, 0.3);
      const d = _a.distanceTo(_eye);
      let vis = false;
      const alerted = c.id === this.alertId && this.now - this.alertT < 3;
      // a swimmer hidden in its ink is only noticed from close by
      const hidden = (c.body.swimming || c.swimming) && d > 7 && !alerted && c !== this.target;
      if (d < SIGHT && !hidden) {
        _b.subVectors(_a, _eye).multiplyScalar(1 / Math.max(d, 1e-4));
        const aware = d < 10 || c === this.target || alerted || _b.dot(this.look) > this.diff.fovCos;
        if (aware) vis = arena.lineOfSight(_eye, _a);
      }
      if (vis) {
        if (!m.visible) m.sinceT = this.now;
        m.visible = true;
        m.seenT = this.now;
        m.pos.copy(c.body.pos);
        m.vel.copy(m.est);
      } else m.visible = false;
    }
    void s;
  }

  _setTarget(c, reactScale = 1) {
    if (this.target === c) return;
    this.target = c;
    this.targetSince = this.now;
    this.reactT = c ? this.diff.reaction * (0.85 + this.rng() * 0.3) * reactScale : 0;
    this.stableT = 0;
    this.sol.ok = false;
    this.solveT = 0;
  }

  /** Pick the enemy worth leaving the paint job for (or none). */
  _chooseTarget() {
    const s = this.self, P = this.persona;
    const wt = this.wt;
    const reach = this.engage * (0.85 + P.aggr * 0.35);
    let best = null, bestScore = -Infinity;
    for (const c of this.game.combatants) {
      if (!this._isEnemy(c) || !c.alive) continue;
      const m = this.mem.get(c.id);
      if (!m) continue;
      const age = this.now - m.seenT;
      if (!m.visible && age > MEMORY) continue;
      const d = m.pos.distanceTo(s.body.pos);
      const alerted = c.id === this.alertId && this.now - this.alertT < 3.5;
      const limit = alerted ? Math.max(reach * 1.7, 20) : c === this.target ? reach * 1.25 : reach;
      if (d > limit && d > 6.5) continue;
      let score = -d * (wt === CHARGER ? 0.35 : 1);
      if (m.visible) score += 18;
      else score -= age * 5;
      if (c === this.target) score += 6;
      if (alerted) score += 12;
      if (c.protectT > 0) score -= 30;
      score += (TUNE.maxHealth - c.health) * 0.08;
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (best !== this.target) this._setTarget(best, best && best.id === this.alertId ? 0.6 : 1);
  }

  /** Ink situation around our feet, cached at perception rate. */
  _senseGround(cur) {
    const b = this.self.body, paint = this.game.paint;
    this.ownHere = false;
    this.swimOk = false;
    this.inner = false;
    if (!b.grounded || !cur) return;
    _s1.copy(b.pos).addScaledVector(b.up, -b.radius);
    const here = b.inkUnder === 1 || paint.teamAt(_s1, 1.2) === this.team;
    this.ownHere = here;
    if (here) {
      const dir = this.wish.lengthSq() > 0.05 ? _s2.copy(this.wish).normalize() : _s2.copy(this.moveDir);
      makeTangent(dir, b.up);
      this.swimOk = this._teamAhead(cur, dir, 1.8) === this.team && this._teamAhead(cur, dir, 3.6) === this.team;
    }
    const arena = this.game.arena;
    if (arena.blackHole) {
      // standing on the face of a planet that looks at the hole: one jump would hand us to it
      this.inner = arena.gravityAt(_p.copy(b.pos).addScaledVector(b.up, 2.8), _g).source !== cur;
    }
  }

  /* ============================================================ world helpers */

  _curPlanet() {
    const b = this.self.body;
    if (b.grounded && b.groundPlanet) return b.groundPlanet;
    const src = b.gravity.source;
    return src && src !== this.game.arena.blackHole ? src : null;
  }

  /** Surface point of `planet` reached by walking `dist` from our position along tangent `dir`. */
  _surfAhead(planet, dir, dist, out) {
    const b = this.self.body;
    _h2.subVectors(b.pos, planet.center).normalize();
    const th = dist / planet.r;
    _h2.multiplyScalar(Math.cos(th)).addScaledVector(dir, Math.sin(th)).normalize();
    return planet.surfacePoint(_h2, out, 0);
  }

  _teamAhead(planet, dir, dist) {
    return this.game.paint.teamAt(this._surfAhead(planet, dir, dist, _h3), 1.2);
  }

  _inObstacle(planet, pt, pad = 0.35) {
    for (const o of planet.obstacles) {
      _h1.copy(o.local).add(planet.center);
      if (_h1.distanceToSquared(pt) < (o.r + pad) * (o.r + pad)) return true;
    }
    return false;
  }

  /** True if a point just above this planet direction is still ruled by the planet (not the black hole). */
  _dirSafe(planet, dir, lift = 3) {
    const arena = this.game.arena;
    if (!arena.blackHole) return true;
    planet.surfacePoint(dir, _p, lift);
    return arena.gravityAt(_p, _g).source === planet;
  }

  _bhSegSafe(a, b, clear = BH_CLEAR) {
    const bh = this.game.arena.blackHole;
    if (!bh) return true;
    return distPointSeg(bh.pos, a, b) > bh.r + clear;
  }

  /** Look direction for a given tangent heading and pitch (rad, negative = toward the ground). */
  _lookDir(dir, pitch, out) {
    return out.copy(dir).multiplyScalar(Math.cos(pitch)).addScaledVector(this.self.body.up, Math.sin(pitch)).normalize();
  }

  _setLook(dirUnit, rate) {
    this.desired.copy(dirUnit);
    this.lookSet = true;
    if (rate) this.lookRate = rate;
  }

  /**
   * Sample the ink around us in SCAN_N directions: finds the best direction toward ground that
   * is not ours (frontDir / frontScore) and the best direction that stays in our ink (ownDir / ownScore).
   */
  _scan(cur) {
    const s = this.self, b = s.body, up = b.up, paint = this.game.paint, team = this.team;
    const arena = this.game.arena;
    const dists = SCAN_D[this.wt];
    const base = makeTangent(_s1.copy(this.moveDir), up);
    const right = _s2.crossVectors(base, up).normalize();
    // direction of the goal point, to break ties
    cur.surfacePoint(this.goal.dir, _s3, 0.5);
    const hasGoal = this.goal.planet === cur;
    if (hasGoal) makeTangent(_s3.sub(b.pos), up);
    let bestP = 0, bestO = -1;
    const off = this.rng() * 0.5 - 0.25;
    for (let k = 0; k < SCAN_N; k++) {
      const ang = (k / SCAN_N) * Math.PI * 2 + off;
      const dir = _s4.copy(base).multiplyScalar(Math.cos(ang)).addScaledVector(right, Math.sin(ang));
      let p = 0, o = 0, blockedNear = false;
      for (let j = 0; j < 3; j++) {
        const pt = this._surfAhead(cur, dir, dists[j], _h3);
        if (this._inObstacle(cur, pt)) { if (j === 0) blockedNear = true; continue; }
        const t = paint.teamAt(pt, 1.2);
        if (t === team) o += SCAN_W[j];
        else {
          let w = SCAN_W[j] * (t === 0 ? 1 : 1.3);
          if (arena.blackHole && arena.gravityAt(_p.copy(pt).addScaledVector(_h2, 2.8), _g).source !== cur) w *= 0.5;
          p += w;
        }
        if (j === 0 && !this.wantPad) {
          for (const pad of arena.pads) {
            if (pad.planet === cur && pad.pos.distanceToSquared(pt) < PAD_R * PAD_R) { blockedNear = true; break; }
          }
        }
      }
      const mom = Math.cos(ang);
      let sp = p > 0 ? p * (1 + 0.3 * mom) + (hasGoal ? 0.35 * dir.dot(_s3) : 0) : 0;
      if (blockedNear) sp *= 0.25;
      const so = o + 0.35 * mom - (blockedNear ? 1 : 0);
      if (sp > bestP) { bestP = sp; this.frontDir.copy(dir); }
      if (so > bestO) { bestO = so; this.ownDir.copy(dir); }
    }
    this.frontScore = bestP;
    this.ownScore = bestO;
  }

  /* ================================================================= goals */

  _matesOn(planet) {
    let n = 0;
    for (const c of this.game.combatants) {
      if (c === this.self || c.team !== this.self.team || !c.alive) continue;
      const p = c.brain && c.brain.goal ? c.brain.goal.planet : null;
      if ((p || c.body.groundPlanet) === planet) n++;
    }
    return n;
  }

  _enemyBase() {
    const arena = this.game.arena;
    for (const pad of arena.pads) if (pad.base && pad.team && pad.team !== this.team) return pad.planet;
    return null;
  }

  /** Choose the next zone to paint: a point that is not ours, on a planet that needs us. */
  _pickGoal(cur) {
    const paint = this.game.paint, team = this.team, P = this.persona, b = this.self.body;
    const cov = paint.planetCoverage();
    const notOurs = (t) => t !== team;
    const enemyBase = this._enemyBase();
    const slot = this._slot();
    let best = null, bs = -Infinity;
    const n = 10;
    for (let i = 0; i < n + 3; i++) {
      let cand = null;
      if (i < n) cand = paint.randomSurfacePoint(this.rng, notOurs, 8);
      else if (cur) cand = this._pointOn(cur);
      if (!cand) continue;
      const pl = cand.planet;
      const until = this.avoidPlanets.get(pl);
      if (until && until > this.now) continue;
      const c = cov[pl.index] || { t1: 0, t2: 0 };
      const mine = team === 1 ? c.t1 : c.t2, theirs = team === 1 ? c.t2 : c.t1;
      let sc = (1 - mine + theirs * (0.2 + P.contest * 0.5)) * 10;
      if (pl === cur) sc += 2.5 + P.tidy * 3 - cand.point.distanceTo(b.pos) * 0.04;
      else sc -= 3 + (cur ? cur.center.distanceTo(pl.center) : pl.center.distanceTo(b.pos)) * 0.13;
      sc -= this._matesOn(pl) * 3.2 * this.diff.mates * (700 / (4 * Math.PI * pl.r * pl.r));
      sc += ((Math.imul(slot * 7 + pl.index * 13 + 5, 2654435761) >>> 0) / 4294967296) * 3 * this.diff.mates;
      if (pl === enemyBase) sc -= 3.5 - P.aggr * 2;
      if (cand.team !== 0) sc += P.contest * 1.5;
      if (!this._dirSafe(pl, cand.normal, 2.8)) sc -= 3;
      sc += this.rng() * 1.5;
      if (sc > bs) { bs = sc; best = cand; }
    }
    const g = this.goal;
    if (!best) {
      // everything is ours (or nothing reachable): wander on the current planet
      if (!cur) return;
      g.planet = cur;
      g.dir.set(this.rng() * 2 - 1, this.rng() * 2 - 1, this.rng() * 2 - 1).normalize();
    } else {
      if (g.planet !== best.planet) { this.step = null; this.routeT = 0; this.routeFail = 0; }
      g.planet = best.planet;
      g.dir.copy(best.normal);
    }
    g.t = 0;
    g.done = false;
  }

  /** A point of `planet` that is not ours (or null after a few tries). */
  _pointOn(planet) {
    const paint = this.game.paint;
    for (let i = 0; i < 6; i++) {
      _d.set(this.rng() * 2 - 1, this.rng() * 2 - 1, this.rng() * 2 - 1);
      if (_d.lengthSq() < 0.05) continue;
      _d.normalize();
      const pt = planet.surfacePoint(_d, new THREE.Vector3(), 0);
      const t = paint.teamAt(pt, 1.2);
      if (t !== this.team) return { planet, point: pt, normal: _d.clone(), team: t };
    }
    return null;
  }

  _updateGoal(dt, cur) {
    const g = this.goal;
    g.t += dt;
    if (!cur && g.planet) return;
    let repick = g.done || !g.planet || g.t > 45;
    this.covT -= dt;
    if (!repick && cur === g.planet && g.t > 4 && this.covT <= 0) {
      // the planet is (nearly) ours: move on
      this.covT = 0.6;
      const c = this.game.paint.planetCoverage()[cur.index];
      if (c && (this.team === 1 ? c.t1 : c.t2) > 0.9 && this.frontScore <= 0.3) repick = true;
    }
    if (repick) this._pickGoal(cur);
  }

  /* ================================================================= modes */

  _decide(dt, cur) {
    const s = this.self, D = this.diff, P = this.persona;
    const ink = this.ink, tgt = this.target;
    const m = tgt ? this.mem.get(tgt.id) : null;
    const threat = (tgt && m && m.pos.distanceTo(s.body.pos) < 16) || this.now - this.hurtT < 1.5;
    // ---- flee when hurt
    if (!this.fleeing) {
      if (s.health < D.fleeHp * (1.25 - P.aggr * 0.5) && threat) { this.fleeing = true; this.fleeT = 0; }
    } else {
      this.fleeT += dt;
      if (s.health > 72 || (!threat && this.fleeT > 1.2) || this.fleeT > 7) this.fleeing = false;
    }
    // ---- ink tank
    const left = this.game.matchTimeLeft ? this.game.matchTimeLeft() : 999;
    const low = tgt ? Math.min(D.lowInk, 0.12) : D.lowInk;
    if (!this.needInk) {
      if (ink < low && left > 3) { this.needInk = true; this.refillT = 0; }
    } else if (ink >= D.fullInk * (0.9 + 0.1 * P.swimmer) || ink > 0.97 || this.refillT > 9) this.needInk = false;

    if (this.fleeing) this.mode = 'flee';
    else if (tgt && (!this.needInk || (this.wt === ROLLER && ink > 0.03))) this.mode = 'fight';
    else if (this.needInk) this.mode = 'refill';
    else if (this.goal.planet && cur && cur !== this.goal.planet) this.mode = 'travel';
    else this.mode = 'paint';
  }

  /* ----------------------------------------------------------------- paint */

  /** Weapon-specific painting toward tangent direction `dir`. */
  _paintToward(dir, dt) {
    const P = this.persona, wt = this.wt, ink = this.ink;
    this.sweepPhase += dt * P.sweepHz * Math.PI * 2 * this.diff.paintRate;
    const up = this.self.body.up;
    if (wt === ROLLER) {
      this._setLook(this._lookDir(dir, -0.12, _e), 6);
      this.wantFire = ink > 0.02;
      return;
    }
    const yaw = Math.sin(this.sweepPhase) * P.sweep * (wt === CHARGER ? 1.5 : 1);
    _f.copy(dir).applyAxisAngle(up, yaw);
    if (wt === BLASTER) {
      // the ball only paints where it bursts: aim at the ground 4 to 10 u ahead
      const k = 0.5 + 0.5 * Math.sin(this.sweepPhase * 0.37 + 1);
      this._setLook(this._lookDir(_f, -0.33 + k * 0.24, _e), 7);
      this.wantFire = ink >= WEAPONS[this.wi].inkCost;
    } else if (wt === SHOOTER) {
      // alternate between the ground at our feet and lobbed shots that drip far ahead
      const k = 0.5 + 0.5 * Math.sin(this.sweepPhase * 0.37 + 1);
      const pitch = -0.5 + k * (this.wi === 5 ? 0.5 : 0.62);
      this._setLook(this._lookDir(_f, pitch, _e), 7);
      this.wantFire = ink > 0.02;
    } else {
      // charged lines skimming the ground
      const pitch = -0.1 + 0.07 * Math.sin(this.sweepPhase * 0.29);
      this._setLook(this._lookDir(_f, pitch, _e), 7);
      this.wantCharge = 0.3 + P.tidy * 0.3;
      this.releaseOk = true;
    }
  }

  /** Paint what lies ahead of the current wish (used while walking somewhere). */
  _paintForward(cur) {
    if (!cur || this.wish.lengthSq() < 0.05 || this.ink < 0.3) return;
    const dir = makeTangent(_d.copy(this.wish), this.self.body.up);
    if (this.wt === CHARGER) return;
    if (this._teamAhead(cur, dir, this.wt === ROLLER ? 1.5 : 4) === this.team) return;
    if (this.wt === ROLLER) { this._setLook(this._lookDir(dir, -0.12, _e), 6); this.wantFire = true; }
    else { this._setLook(this._lookDir(dir, -0.22, _e), 7); this.wantFire = true; }
  }

  _paint(dt, cur) {
    const b = this.self.body, up = b.up, g = this.goal;
    if (!cur) return;
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = this.diff.scan * (0.8 + this.rng() * 0.4);
      this._scan(cur);
    }
    if (this.frontScore > 0.45) {
      // there is ground to take right here
      this.wish.copy(this.frontDir);
      this._paintToward(this.frontDir, dt);
      return;
    }
    // everything around is ours: swim to the zone we picked
    cur.surfacePoint(g.dir, _a, 0.55);
    const d = _a.distanceTo(b.pos);
    if (d < 2.2 || g.planet !== cur) { g.done = true; return; }
    makeTangent(_b.subVectors(_a, b.pos), up);
    this.wish.copy(_b);
    this._swimOrPaint(cur, _b);
    // the zone was painted by someone else meanwhile
    if (this.rng() < dt * 2 && this.game.paint.teamAt(cur.surfacePoint(g.dir, _c, 0), 1.2) === this.team) g.done = true;
  }

  /** Travel along `dir`: swim through our ink (fast, refills), leap out at its edge, else paint as we go. */
  _swimOrPaint(cur, dir) {
    const b = this.self.body, D = this.diff, P = this.persona;
    const likes = D.swimTravel * P.swimmer;
    if (this.ownHere && this.swimOk && likes > 0.25) {
      if (!b.swimming && this.swimT <= 0) {
        // (easy bots do not always think of it)
        if (this.rng() < likes) this.swimT = 99; else this.swimT = -1.5;
      }
      if (this.swimT < 0) this.swimT = Math.min(0, this.swimT + 1 / 60);
      if (this.swimT > 0) { this.wantSwim = true; return; }
    } else if (b.swimming && this.swimT > 0) {
      // edge of our ink: burst out of it
      this.swimT = 0;
      if (!this.inner && b.speed > 9 && this.rng() < D.leap * P.jumpy && this._leapSafe()) {
        this.input.jumpPressed = true;
        this.input.jumpHeld = true;
        this.jumpHold = 0.1 + this.rng() * 0.18;
      }
    } else this.swimT = Math.min(0, this.swimT);
    this._paintForward(cur);
    void dir;
  }

  _leapSafe() {
    const b = this.self.body;
    if (!this.game.arena.blackHole) return true;
    _v.copy(b.vel).addScaledVector(b.up, TUNE.jumpSpeed * TUNE.inkLaunchMul);
    return this._predict(_v).safe;
  }

  /* ---------------------------------------------------------------- refill */

  _refill(dt, cur) {
    const b = this.self.body, up = b.up, wt = this.wt, ink = this.ink;
    this.refillT += dt;
    if (!cur) return;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.25; this._scan(cur); }
    const here = b.inkUnder === 1 || this.ownHere;
    if (here) {
      // dive; keep gliding where our ink continues, otherwise stay put in the puddle
      this.wantSwim = true;
      if (this.ownScore > 1.6) this.wish.copy(this.ownDir).multiplyScalar(0.8);
      else if (this.ownScore > 0.9) this.wish.copy(this.ownDir).multiplyScalar(0.25);
      return;
    }
    if (this.ownScore > 0.5) {
      // our ink is close: walk to it
      this.wish.copy(this.ownDir);
      return;
    }
    // no ink of ours around: make a puddle at our feet with what is left
    const fwd = makeTangent(_d.copy(this.moveDir), up);
    this.wish.copy(fwd).multiplyScalar(0.45);
    if (wt === ROLLER) {
      this._setLook(this._lookDir(fwd, -0.12, _e), 6);
      this.wantFire = ink > 0.01;
    } else if (wt !== CHARGER) {
      this._setLook(this._lookDir(fwd, -0.95, _e), 9);
      this.wantFire = ink >= WEAPONS[this.wi].inkCost;
    } else {
      this._setLook(this._lookDir(fwd, -0.6, _e), 9);
      this.wantCharge = 0.12;
      this.releaseOk = true;
    }
  }

  /* ------------------------------------------------------------------ flee */

  _flee(dt, cur) {
    const s = this.self, b = s.body, up = b.up;
    if (!cur) return;
    const tgt = this.target;
    const m = tgt ? this.mem.get(tgt.id) : null;
    // away from the threat, preferring directions covered with our ink
    if (m) makeTangent(_a.subVectors(b.pos, m.pos), up);
    else makeTangent(_a.copy(this.moveDir), up);
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.25;
      const right = _b.crossVectors(_a, up).normalize();
      let bs = -Infinity;
      for (let k = -2; k <= 2; k++) {
        const ang = k * 0.6;
        const dir = _c.copy(_a).multiplyScalar(Math.cos(ang)).addScaledVector(right, Math.sin(ang));
        let sc = Math.cos(ang) * 1.2 + this.rng() * 0.2;
        for (const dd of [1.8, 4]) {
          const pt = this._surfAhead(cur, dir, dd, _h3);
          if (this._inObstacle(cur, pt)) { sc -= 1.5; continue; }
          const t = this.game.paint.teamAt(pt, 1.2);
          sc += t === this.team ? 1 : t === 0 ? 0 : -0.8;
        }
        if (sc > bs) { bs = sc; this.fleeDir.copy(dir); }
      }
    }
    this.wish.copy(this.fleeDir);
    if (b.inkUnder === 1 || this.ownHere) this.wantSwim = true;
    else if (this.ink > 0.1 && this.wt !== CHARGER) {
      // lay ink in front of us to dive into
      this._setLook(this._lookDir(this.fleeDir, this.wt === ROLLER ? -0.12 : -0.45, _e), 9);
      this.wantFire = true;
    }
  }

  /* ================================================================ combat */

  /**
   * Shooting-method ballistic solver: find the launch direction from `origin` so that a
   * projectile of weapon `w`, integrated exactly like Projectiles.update in the arena's real
   * gravity (planets, black hole, wells), passes through `target`.
   * @param elev extra elevation (radians, toward `up`) of the first guess — used for lobbed bombs
   */
  _solve(origin, target, w, up, elev, out) {
    const arena = this.game.arena;
    const h = 1 / 60;
    const maxT = w.kind === 'special' ? w.fuse - 0.05 : Math.min(w.life ?? 1, 2.6);
    _aim.copy(target);
    if (elev > 0) {
      _a.subVectors(target, origin);
      _aim.addScaledVector(up, Math.tan(elev) * _a.length());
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

  _combat(dt, cur) {
    const s = this.self, b = s.body, D = this.diff, P = this.persona, wt = this.wt;
    const tgt = this.target, up = b.up, arena = this.game.arena;
    const m = this.mem.get(tgt.id);
    if (!m) return;
    this.aimAge += dt;
    const visible = m.visible;
    const age = this.now - m.seenT;
    const tp = this.tp;
    if (visible) tp.copy(tgt.body.pos);
    else tp.copy(m.pos).addScaledVector(m.vel, Math.min(age, 0.5));
    const tv = visible ? m.est : m.vel;
    const dist = tp.distanceTo(_eye);
    if (visible) this.reactT = Math.max(0, this.reactT - dt);
    const w = WEAPONS[this.wi];
    const charge = typeof s.charge === 'number' ? Math.max(s.charge, 0) : this.chargeEst;

    // ---------- firing solution (12 Hz), extrapolated in between
    this.solveT -= dt;
    if (this.solveT <= 0) {
      this.solveT = 0.08;
      const sol = this.sol;
      const tPlanet = visible && tgt.body.grounded ? tgt.body.groundPlanet : null;
      const lead = D.lead;
      const predict = (out, time) => {
        out.copy(tp).addScaledVector(tv, time * lead);
        if (tPlanet) {
          // a walker follows the curve of its planet
          const r = _b.subVectors(tp, tPlanet.center).length();
          _b.subVectors(out, tPlanet.center).addScaledVector(tPlanet.vel, -time * lead);
          out.copy(tPlanet.center).addScaledVector(tPlanet.vel, time * lead).addScaledVector(_b.normalize(), r);
        }
        if (wt === BLASTER) out.addScaledVector(tgt.body.up, -0.35); // burst at their feet
        return out;
      };
      if (wt === CHARGER) {
        const target = predict(_d, dist / w.speed);
        sol.dir.subVectors(target, _eye).normalize();
        sol.blocked = !arena.lineOfSight(_eye, target);
        sol.miss = 0;
        sol.t = dist / w.speed;
        sol.ok = !sol.blocked;
      } else {
        let tf = sol.ok ? sol.t : dist / w.speed;
        const target = predict(_d, tf);
        this._solve(_eye, target, w, up, 0, sol);
        if (Math.abs(sol.t - tf) > 0.04 && !sol.blocked) {
          predict(target, sol.t);
          this._solve(_eye, target, w, up, 0, sol);
        }
        sol.ok = !sol.blocked && sol.miss < (wt === BLASTER ? 1.8 : 1.0);
      }
      this.aimPoint.copy(_eye).addScaledVector(sol.dir, Math.max(dist, 4));
      this.aimVel.copy(tv);
      this.aimAge = 0;
    }
    _b.copy(this.aimPoint).addScaledVector(this.aimVel, this.aimAge).sub(_eye);
    if (_b.lengthSq() > 1e-6) this.desired.copy(_b.normalize());
    this.lookSet = true;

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
    const amp = D.noise * (1 + (D.settle - 1) * onT) * (1 + Math.min(2.2, angSpeed * 1.6)) * (b.grounded ? 1 : 1.35) * (visible ? 1 : 1.5);
    _c.crossVectors(this.desired, up);
    if (_c.lengthSq() < 1e-6) _c.set(1, 0, 0);
    _c.normalize();
    _e.crossVectors(_c, this.desired);
    this.desired.addScaledVector(_c, this.noise.x * amp).addScaledVector(_e, this.noise.y * amp).normalize();
    const aimErr = angleBetween(this.look, this.desired);
    const thresh = wt === CHARGER ? 0.008 + 0.35 / Math.max(dist, 4)
      : wt === BLASTER ? 0.03 + (1.1 * D.fireK) / Math.max(dist, 4)
      : wt === SHOOTER ? 0.02 + (0.6 * D.fireK) / Math.max(dist, 3)
        : 0.12 + (0.8 * D.fireK) / Math.max(dist, 4);
    this.stableT = aimErr < thresh * 1.5 ? this.stableT + dt : 0;
    const ready = this.reactT <= 0 && this.sol.ok && visible && !(tgt.protectT > 0);

    // ---------- footwork
    _b.subVectors(tp, b.pos);
    makeTangent(_b, up); // along the ground toward the target
    _c.crossVectors(up, _b); // sideways
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeT = (0.5 + this.rng() * 1.3) / P.strafe;
      if (this.rng() < 0.75) this.strafeSign = -this.strafeSign;
    }
    const ink = this.ink;

    if (wt === SHOOTER || wt === BLASTER) {
      const pref = wt === BLASTER ? 7.5 + P.range * 0.35 : this.wi === 5 ? 4 + P.range * 0.45 : P.range;
      let k = clamp((dist - pref) / 5, -1, 1);
      if (k > 0) k *= 0.5 + P.aggr * 0.6;
      if (!visible) k = 1;
      this.wish.copy(_b).multiplyScalar(k).addScaledVector(_c, this.strafeSign * D.strafe);
      if (ready && aimErr < thresh * 1.3 && dist < this.engage + 2) this.wantFire = true;
      else if (!visible && cur) { this._paintForward(cur); }
    } else if (wt === ROLLER) {
      const rush = dist < 5.5 + P.aggr * 2.5;
      if (rush) {
        // run them over
        this.wish.copy(_b).addScaledVector(_c, this.strafeSign * 0.15);
        this._setLook(this._lookDir(_b, -0.1, _e), Math.max(8, D.turn * 1.6));
        this.wantFire = ink > 0.02;
        if (ready && dist > 3 && this.flickCd <= 0 && ink > 0.2 && aimErr < 0.5 && this.rng() < 0.5) this._flick();
      } else {
        this.wish.copy(_b).addScaledVector(_c, this.strafeSign * D.strafe * 0.5);
        if (ready && dist < ENGAGE[ROLLER] && aimErr < thresh && this.flickCd <= 0 && ink >= w.inkCost) this._flick();
        else if (this.ownHere && this.swimOk && dist > 7 && this.flickCd > 0.15) this.wantSwim = true; // sneak closer
      }
    } else {
      // Harpon-charge: keep the distance, hold the charge, release when steady
      const pref = 22 + P.range;
      let k = clamp((dist - pref) / 8, -1, 0.6);
      if (dist < 9) k = -1;
      if (!visible) k = 0.5;
      this.wish.copy(_b).multiplyScalar(k).addScaledVector(_c, this.strafeSign * D.strafe * (0.55 + 0.45 * P.strafe));
      const kill = clamp((tgt.health - w.damage) / w.chargeDamage + 0.03, 0.1, 1);
      const reachC = clamp((dist - w.rangeMin) / (w.rangeMax - w.rangeMin) + 0.06, 0, 1);
      let need = Math.max(kill * D.chargeK, reachC);
      if (dist > 9 && this.difficulty === 2) need = Math.max(need, 0.9);
      need = clamp(need, 0.12, 1);
      if (dist < 7) need = Math.min(need, 0.45); // too close: quick shots
      this.wantCharge = need;
      this.releaseOk = ready && aimErr < thresh && this.stableT >= D.harpoonStable && charge >= need - 0.01;
      // a charge held too long without a shot is spent on the ground rather than lost
      if (!this.releaseOk && this.chargeHeldT > 2.6 && charge >= 0.99) this.releaseOk = true;
    }

    // ---------- hops while fighting
    this.jumpT -= dt;
    if (visible && this.jumpT <= 0) {
      this.jumpT = (1.2 + this.rng() * 2.5) / P.jumpy;
      if (b.grounded && !this.inner && dist < 14 && wt !== CHARGER && this.rng() < 0.4 + this.difficulty * 0.2) {
        this.input.jumpPressed = true;
        this.input.jumpHeld = true;
        this.jumpHold = 0.12 + this.rng() * 0.2;
      }
    }
  }

  _flick() {
    this.flickStep = 2;
    this.flickCd = (WEAPONS[ROLLER].interval + 0.05 + this.rng() * 0.25) * (0.7 + 0.3 * this.diff.fireK);
  }

  /* ------------------------------------------------------- bombs & special */

  _startThrow(kind, point, planet) {
    this.throw = { kind, planet, local: planet ? point.clone().sub(planet.center) : point.clone(), t: 0, solveT: 0, ok: false, lob: null };
  }

  /** Throw without a precise target: lobbed along tangent `dir` (turf bombs and specials). */
  _startLob(kind, dir, pitch) {
    this.throw = { kind, planet: null, local: null, t: 0, solveT: 0, ok: true, lob: dir.clone(), pitch };
  }

  _utility(dt, cur) {
    const s = this.self, b = s.body, D = this.diff, P = this.persona, up = b.up;
    if (this.throw) {
      const th = this.throw;
      th.t += dt;
      const w = WEAPONS[th.kind === 'bomb' ? BOMB : SPECIAL];
      if (th.lob) {
        this._lookDir(makeTangent(_s1.copy(th.lob), up), th.pitch, this.tsol.dir);
      } else {
        const pt = th.planet ? _s1.copy(th.local).add(th.planet.center) : _s1.copy(th.local);
        th.solveT -= dt;
        if (th.solveT <= 0) {
          th.solveT = 0.12;
          th.ok = false;
          const tol = th.kind === 'bomb' ? 2.2 : 4.5;
          for (const el of [0, 0.35, 0.75, 1.1]) {
            this._solve(_eye, pt, w, up, el, this.tsol);
            if (!this.tsol.blocked && this.tsol.miss < tol) { th.ok = true; break; }
          }
        }
      }
      if (th.ok) {
        this._setLook(this.tsol.dir, Math.max(9, D.turn * 2));
        this.wantFire = false;
        this.wantCharge = 0;
        this.wantSwim = false;
        th.armed = true;
      }
      if (th.t > 1.1 || (!th.ok && th.t > 0.3) || b.swimming) this.throw = null;
      return;
    }
    if (!cur || this.mode === 'flee' || this.inner) return;
    this.utilT -= dt;
    if (this.utilT > 0) return;
    this.utilT = 0.3;
    const paint = this.game.paint, team = this.team;
    const left = this.game.matchTimeLeft ? this.game.matchTimeLeft() : 999;
    const special = s.special ?? 0;
    const tgt = this.target, m = tgt ? this.mem.get(tgt.id) : null;
    const tDist = m ? m.pos.distanceTo(b.pos) : Infinity;

    // ---------- special: black hole on enemies, or on a big patch that is not ours
    if (special >= 1) {
      this.specialReadyT += 0.3;
      const gapOk = this.now - this.lastSpecialT > D.specialGap / P.special || left < 12;
      if (gapOk && this.specialReadyT > D.specialDelay) {
        if (m && m.visible && tDist > 9 && tDist < 22) {
          const tp = tgt.body.groundPlanet || cur;
          this._startThrow('special', _s2.copy(m.pos).addScaledVector(m.vel, 0.5), tp);
          return;
        }
        if (!tgt || tDist > 26) {
          // turf: 12 u ahead in the direction with the most ground to take
          const dir = this.frontScore > 1 ? this.frontDir : makeTangent(_s3.copy(this.moveDir), up);
          let n = 0;
          const pt = this._surfAhead(cur, dir, Math.min(11, cur.r * 1.3), _s2);
          const ld = _s4.subVectors(pt, cur.center).normalize();
          for (let i = 0; i < 5; i++) {
            _a.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5).multiplyScalar(0.7).add(ld).normalize();
            if (paint.teamAt(cur.surfacePoint(_a, _b, 0), 1.2) !== team) n++;
          }
          const wait = this.specialReadyT - D.specialDelay;
          if ((n >= 4 || (n >= 2 && wait > 5) || wait > 14 || left < 10) && this._dirSafe(cur, ld, 4)) {
            this._startLob('special', dir, 0.3);
            return;
          }
        }
      }
    } else this.specialReadyT = 0;

    // ---------- ink bomb
    if (this.bombT > 0 || this.ink < 0.72 || this.rng() > D.bomb * P.bomber) return;
    if (m && tDist > 5.5 && tDist < 17 && this.now - m.seenT < 1.5) {
      // a group, someone standing still (charging), or someone hidden behind the horizon
      let near = 0;
      for (const c of this.game.combatants) {
        if (this._isEnemy(c) && c.alive && c !== tgt && c.body.pos.distanceTo(m.pos) < 4.5) near++;
      }
      const slow = m.vel.length() < 3.5;
      if (near >= 1 || slow || !m.visible || this.rng() < 0.15 * D.bomb) {
        this._startThrow('bomb', _s2.copy(m.pos).addScaledVector(m.vel, 0.6), tgt.body.groundPlanet || cur);
        this.bombT = D.bombGap * (0.7 + this.rng() * 0.6) / P.bomber;
        return;
      }
    }
    if (!tgt && this.mode === 'paint') {
      // turf: a patch of enemy ink ahead
      const dir = this.frontScore > 0.5 ? this.frontDir : makeTangent(_s3.copy(this.moveDir), up);
      const pt = this._surfAhead(cur, dir, Math.min(10, cur.r * 1.4), _s2);
      const ld = _s4.subVectors(pt, cur.center).normalize();
      let foe = 0, free = 0;
      for (let i = 0; i < 5; i++) {
        _a.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5).multiplyScalar(0.45).add(ld).normalize();
        const t = paint.teamAt(cur.surfacePoint(_a, _b, 0), 1.2);
        if (t === 0) free++; else if (t !== team) foe++;
      }
      if (foe >= 3 || (foe + free >= 5 && this.ink > 0.93 && P.bomber > 1)) {
        this._startLob('bomb', dir, 0.28);
        this.bombT = D.bombGap * (0.7 + this.rng() * 0.6) / P.bomber;
      }
    }
  }

  /* ============================================================ navigation */

  _nodePos(node) { return node.planet ? node.planet.center : node.anchor.pos; }

  /**
   * Cost of one grapple/jump hop between two nodes (planet / anchor / free position), Infinity if impossible.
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

  /**
   * Dijkstra over planets + anemone anchors; edges are grapple hops and launch pads.
   * Returns the first step { node, pad } or null.
   */
  _route(fromPlanet, goalPlanet) {
    const arena = this.game.arena, b = this.self.body;
    const nodes = this._nodes || (this._nodes = [
      ...arena.planets.map((p) => ({ planet: p })),
      ...arena.anchors.map((a) => ({ anchor: a })),
    ]);
    const n = nodes.length;
    const dist = new Array(n).fill(Infinity);
    const first = new Array(n).fill(null);
    const done = new Array(n).fill(false);
    const src = fromPlanet ? { planet: fromPlanet } : { pos: b.pos };
    const padEdges = (planet, base, firstOf) => {
      for (const pad of arena.pads) {
        if (pad.planet !== planet || this.badPads.has(pad)) continue;
        const ti = pad.target.index;
        let c = 13;
        if (planet === fromPlanet) c += pad.pos.distanceTo(b.pos) * 0.55;
        if (base + c < dist[ti]) { dist[ti] = base + c; first[ti] = firstOf || { node: nodes[ti], pad }; }
      }
    };
    let goalI = -1;
    for (let i = 0; i < n; i++) {
      if (nodes[i].planet === goalPlanet) goalI = i;
      if (nodes[i].planet === fromPlanet && fromPlanet) continue;
      const c = this._edge(src, nodes[i], fromPlanet ? MAX_HOP : TUNE.grappleRange - 3);
      if (c < Infinity) { dist[i] = c; first[i] = { node: nodes[i], pad: null }; }
    }
    if (fromPlanet) padEdges(fromPlanet, 0, null);
    if (goalI < 0) return null;
    for (;;) {
      let u = -1, ud = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      if (u < 0) return null;
      if (u === goalI) return first[u];
      done[u] = true;
      for (let i = 0; i < n; i++) {
        if (done[i] || i === u) continue;
        if (nodes[i].planet && nodes[i].planet === fromPlanet) continue;
        const c = this._edge(nodes[u], nodes[i], MAX_HOP);
        if (ud + c < dist[i]) { dist[i] = ud + c; first[i] = first[u]; }
      }
      if (nodes[u].planet) padEdges(nodes[u].planet, ud, first[u]);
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
      if (hit && hit.planet === T && hit.kind === 'planet' && this._bhSegSafe(_eye, hit.point, 8.5)) {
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
    this.throw = null;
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
    // a plain jump (or an ink launch when we swim) is enough for close neighbours
    const reach = b.swimming ? 4.6 : 2.6;
    if (cur && b.grounded && !this.inner && gap < reach && overhead > 0.9 && this._bhSegSafe(b.pos, T.center, 5)) {
      this.hop = { kind: 'jump', planet: T, phase: 'rise', t: 0 };
      this.input.jumpPressed = true;
      this.input.jumpHeld = true;
      return true;
    }
    if (cur && gap < reach && this.launchT < 2.5 && !this.inner) return false; // keep walking until it is overhead
    if (grappleReady) {
      const off = this._grappleOffset(T, _b);
      if (off) { this._startGrapple(node, off); return true; }
    }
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
        this._setLook(this._hopAimDir(hop, _e), hop.rescue ? Math.max(14, this.diff.turn * 2.5) : Math.max(8, this.diff.turn * 1.8));
        // keep running toward the launch point while lining up
        if (!hop.rescue && b.grounded) makeTangent(this.wish.copy(this.desired), up);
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
    // ---- jump / ink launch toward a close planet
    const T = hop.planet;
    inp.jumpHeld = true;
    _a.subVectors(T.center, b.pos);
    makeTangent(this.wish.copy(_a), up);
    this._setLook(_e.copy(_a).normalize(), 6);
    if (b.gravity.source === T && hop.t > 0.1) { this._endHop(0.1); return; }
    if (hop.t > 1.3 || (b.grounded && hop.t > 0.35)) this._endHop(0.2);
  }

  _travel(dt, cur) {
    const b = this.self.body, goal = this.goal, up = b.up;
    const gp = goal.planet;
    if (!cur || !gp) return;
    this.routeT -= dt;
    if (this.routeT <= 0 || !this.step) {
      this.routeT = 0.4;
      const step = this._route(cur, gp);
      if (!step) {
        this.routeFail += 0.4;
        if (this.routeFail > 1.2) {
          // cannot get there for now (orbits, black hole in the way): do something else
          this.avoidPlanets.set(gp, this.now + 12);
          goal.done = true;
          this.routeFail = 0;
        }
      } else {
        this.routeFail = 0;
        if (!this.step || this.step.node !== step.node || this.step.pad !== step.pad) this.launchT = 0;
        this.step = step;
      }
    }
    const step = this.step;
    if (!step) {
      // meanwhile, paint here
      this._paint(dt, cur);
      return;
    }
    this.launchT += dt;
    if (this.launchT > 14) {
      // this way does not work: forget the pad / the planet for a while
      if (step.pad) this.badPads.add(step.pad);
      else this.avoidPlanets.set(gp, this.now + 10);
      this.step = null;
      this.launchT = 0;
      goal.done = true;
      return;
    }
    if (step.pad) {
      // walk onto the launch pad: the game does the rest
      this.wantPad = step.pad;
      if (step.pad.pos.distanceToSquared(b.pos) < 2.2) {
        // standing on it and nothing happens: this pad does not deliver
        this.padStandT += dt;
        if (this.padStandT > 1.6) { this.badPads.add(step.pad); this.step = null; this.padStandT = 0; return; }
      } else this.padStandT = Math.max(0, this.padStandT - dt * 0.5);
      makeTangent(_b.subVectors(step.pad.pos, b.pos), up);
      this.wish.copy(_b);
      this._swimOrPaint(cur, _b);
      return;
    }
    const node = step.node;
    makeTangent(_b.subVectors(this._nodePos(node), b.pos), up);
    this.wish.copy(_b);
    this._swimOrPaint(cur, _b);
    this.launchCheckT -= dt;
    if (this.launchCheckT <= 0 && this.hopCool <= 0) {
      this.launchCheckT = 0.1;
      this._tryLaunch(node, cur);
    }
  }

  /* ------------------------------------------------------------------- air */

  /** Remember pad launches so that a pad that does not deliver is not used again. */
  _trackFlight(dt) {
    const b = this.self.body, arena = this.game.arena;
    if (b.grounded) {
      if (this.flight) {
        const fl = this.flight;
        if (fl.t > 0.4) {
          if (b.groundPlanet === fl.from && fl.target !== fl.from) {
            fl.pad.fails = (fl.pad.fails || 0) + 1;
            this.badPads.add(fl.pad);
          }
          this.flight = null;
        } else fl.t += dt;
      }
      this.lastPad = arena.padAt(b.pos);
      return;
    }
    if (this.flight) this.flight.t += dt;
    else if (this.wasGrounded && this.lastPad && b.speed > 15 && !this.hop) {
      this.flight = { pad: this.lastPad, from: this.lastPad.planet, target: this.lastPad.target, t: 0 };
    }
  }

  /**
   * Predict our free flight from the current position with velocity `v0`.
   * @returns {{safe:boolean, planet:object|null}} safe = lands on a planet without meeting the black hole or the void
   */
  _predict(v0) {
    const arena = this.game.arena, b = this.self.body, bh = arena.blackHole;
    const h = 1 / 20;
    const p = _p.copy(b.pos), v = _f.copy(v0);
    const res = this._pred || (this._pred = { safe: true, planet: null });
    res.safe = false;
    res.planet = null;
    const R2 = arena.boundsRadius * arena.boundsRadius;
    for (let t = 0; t < 3.2; t += h) {
      arena.gravityAt(p, _g);
      v.addScaledVector(_g.acc, h);
      p.addScaledVector(v, h);
      if (bh && p.distanceToSquared(bh.pos) < (bh.r + 3) * (bh.r + 3)) return res;
      for (const pl of arena.planets) {
        if (p.distanceToSquared(pl.center) < (pl.r + 0.7) * (pl.r + 0.7)) {
          res.planet = pl;
          res.safe = true;
          return res;
        }
      }
      if (p.lengthSq() > R2) return res;
    }
    // still flying after 3 s: fine only if a planet holds us
    res.safe = !!_g.source && _g.source !== bh;
    return res;
  }

  /** Best thing to hook to get out of trouble. */
  _rescueNode(outOffset) {
    const arena = this.game.arena, b = this.self.body, bh = arena.blackHole;
    let best = null, bs = -Infinity;
    const myBh = bh ? b.pos.distanceTo(bh.pos) : 0;
    const off = _s4;
    const want = this.flight ? this.flight.target : this.goal.planet;
    for (const p of arena.planets) {
      const d = p.center.distanceTo(_eye) - p.r;
      if (d > TUNE.grappleRange - GRAPPLE_MARGIN) continue;
      let sc = -d + (p === want ? 6 : 0);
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

  /** Airborne without a hop: steer the fall, chain the next grapple. */
  _air(dt, cur) {
    const b = this.self.body, up = b.up, gp = this.goal.planet;
    const tgtPlanet = this.flight ? this.flight.target : (cur || gp);
    if (tgtPlanet) {
      makeTangent(this.wish.subVectors(tgtPlanet.center, b.pos), up);
      // look where we fall
      _e.subVectors(tgtPlanet.center, _eye).normalize();
      this._setLook(_e, 4);
    }
    if (b.airT > 0.3 && this.hopCool <= 0 && gp && !this.flight) {
      this.airPlanT -= dt;
      if (this.airPlanT <= 0) {
        this.airPlanT = 0.2;
        const pr = this._predict(b.vel);
        if (pr.planet !== gp && b.grapple.state === 'idle' && b.grapple.cooldown <= 0 && (b.airT > 1.2 || !pr.planet)) {
          const step = this._route(null, gp);
          if (step && !step.pad) this._tryLaunch(step.node, null);
        }
      }
    }
  }

  /* ================================================================ safety */

  _safety(dt, cur) {
    const s = this.self, b = s.body, arena = this.game.arena, bh = arena.blackHole, g = b.grapple;
    if (b.grounded) { this.unsafe = false; return; }
    if (g.state === 'attached' || g.state === 'shoot') {
      if (this.hop && this.hop.kind === 'grapple' && bh && g.state === 'attached' && !this.hop.rescue) {
        // a pull that drags us deeper toward the hole is dropped
        const sinking = b.gravity.source === bh && b.vel.dot(_a.subVectors(bh.pos, b.pos).normalize()) > 6 &&
          g.point.distanceTo(bh.pos) < b.pos.distanceTo(bh.pos) + 4 && b.pos.distanceTo(bh.pos) < bh.r + 9;
        if (sinking) { this.hop = null; this.hopCool = 0.1; }
      }
      return;
    }
    this.safetyT -= dt;
    if (this.safetyT <= 0) {
      this.safetyT = 0.12;
      this.unsafe = !this._predict(b.vel).safe;
    }
    if (!this.unsafe) return;
    if (this.hop && this.hop.kind === 'grapple') return; // already lining up something
    this.hop = null;
    // 1. grapple something safe
    if (g.state === 'idle' && g.cooldown <= 0) {
      const off = _s3;
      const node = this._rescueNode(off);
      if (node) {
        this._startGrapple(node, off, true);
        this._runHop(0);
        return;
      }
    }
    // 2. air control away from the hole / toward the nearest ground
    let bestP = null, bd = Infinity;
    for (const p of arena.planets) {
      const d = p.center.distanceTo(b.pos) - p.r;
      if (d < bd) { bd = d; bestP = p; }
    }
    if (bestP) {
      _a.subVectors(bestP.center, b.pos).normalize();
      if (bh) {
        _c.subVectors(b.pos, bh.pos).normalize();
        if (_a.dot(_c) < -0.5) _a.addScaledVector(_c, 1.2).normalize();
      }
      makeTangent(this.wish.copy(_a), b.up);
      this._setLook(_a, 10);
    }
    void cur;
  }

  /* =============================================================== steering */

  _steer(dt, cur) {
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
    this.anyMax = Math.max(this.anyMax, this.prog.distanceTo(this.progAny));
    this.shortT += dt;
    this.longT += dt;
    this.anyT += dt;
    if (wantsMove) this.longWant += dt;
    if (this.shortT > 1.1) {
      if (wantsMove && b.grounded && this.shortMax < 0.9) {
        // blocked by a rock: hop over it and try the other side
        this.avoidSide = -this.avoidSide;
        this.sidestepT = 0.5;
        if (!this.inner) { inp.jumpPressed = true; inp.jumpHeld = true; this.jumpHold = 0.3; }
      }
      this.shortT = 0; this.shortMax = 0; this.progShort.copy(this.prog);
    }
    let replan = false;
    if (this.longT > 4) {
      if (this.longMax < 2 && this.longWant > 2.5) replan = true; // no progress at all: drop the plan
      this.longT = 0; this.longMax = 0; this.longWant = 0; this.progLong.copy(this.prog);
    }
    if (this.anyT > 5.5) {
      if (this.anyMax < 2.2) replan = true; // never sit still, whatever the reason
      this.anyT = 0; this.anyMax = 0; this.progAny.copy(this.prog);
    }
    if (replan) {
      this.hop = null;
      this.step = null;
      this.throw = null;
      this.goal.done = true;
      this.needInk = false;
      this.wanderT = 1.3;
      this.wanderDir.set(this.rng() - 0.5, this.rng() - 0.5, this.rng() - 0.5);
      makeTangent(this.wanderDir, up);
      this.strafeSign = -this.strafeSign;
    }

    if (!b.grounded || !cur) return;

    // ---- gravity wells (the special): get out of their reach, ours included
    for (const w of arena.wells) {
      if (!w.active) continue;
      const d = w.pos.distanceTo(b.pos);
      const reach = w.radius + 3;
      if (d > reach) continue;
      if (w.team !== this.team && this.rng() > this.diff.wellDodge && d > w.radius * 0.6) continue;
      makeTangent(_a.subVectors(b.pos, w.pos), up);
      const k = w.team === this.team ? 1.2 : 2.5;
      this.wish.multiplyScalar(0.3).addScaledVector(_a, k * (1.2 - d / reach));
      if (this.ownHere && w.team !== this.team) { this.wantSwim = true; this.wantFire = false; this.wantCharge = 0; }
    }

    // ---- do not linger on the face that looks into the black hole
    if (this.inner && arena.blackHole && this.mode !== 'paint') {
      makeTangent(_a.subVectors(b.pos, arena.blackHole.pos), up);
      this.wish.multiplyScalar(0.5).add(_a);
    }
    const wl = this.wish.length();
    if (wl < 0.05) return;

    // ---- walk around boulders and (unless we want it) launch pads
    _b.copy(this.wish).multiplyScalar(1 / wl);
    const avoid = (center, r) => {
      _c.copy(center).sub(b.pos);
      const ahead = _c.dot(_b);
      if (ahead < -0.3 || ahead > r + 3.2) return;
      _c.addScaledVector(_b, -ahead).addScaledVector(up, -_c.dot(up)); // lateral offset of the thing
      const lat = _c.length();
      const clear = r + b.radius + 0.45;
      if (lat >= clear) return;
      if (lat < 0.25) _c.crossVectors(up, _b).multiplyScalar(this.avoidSide);
      else _c.multiplyScalar(-1 / lat);
      this.wish.addScaledVector(_c, (1 - lat / clear) * 1.9 * wl);
    };
    for (const o of cur.obstacles) avoid(_d.copy(o.local).add(cur.center), o.r);
    for (const pad of arena.pads) {
      if (pad.planet !== cur || pad === this.wantPad) continue;
      if (this.wantPad && pad.pos.distanceToSquared(this.wantPad.pos) < 1) continue;
      avoid(pad.pos, PAD_R - 0.9);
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
    if (!this.lookSet) {
      // nothing special to look at: look where we go, slightly down
      if (this.wish.lengthSq() > 0.02) _a.copy(this.wish).normalize();
      else _a.copy(this.heading);
      makeTangent(_a, up);
      this._lookDir(_a, -0.08, this.desired);
      this.lookRate = Math.min(this.lookRate, 5);
    }
    const ang = angleBetween(this.look, this.desired);
    const step = Math.min(this.lookRate * dt, ang * damp(16, dt) + 0.0008);
    rotateToward(this.look, this.desired, step);
    this.aimErr = angleBetween(this.look, this.desired);
  }

  /** Decisions that depend on the look direction the game will really use this frame. */
  _postAim(dt) {
    const s = this.self, b = s.body, hop = this.hop, arena = this.game.arena, inp = this.input;
    const wt = this.wt;
    // ---- grapple: fire when the ray really hits what we want
    if (hop && hop.kind === 'grapple' && hop.phase === 'align') {
      const g = b.grapple;
      if (g.state === 'idle' && g.cooldown <= 0) {
        const hit = arena.raycast(_eye, this.look, TUNE.grappleRange, true);
        let ok = false;
        if (hop.planet) ok = !!hit && hit.planet === hop.planet && hit.kind === 'planet';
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
    }
    const busy = !!hop;
    // ---- swim
    inp.swimHeld = this.wantSwim && !busy && b.grapple.state !== 'attached';
    if (inp.swimHeld) { this.wantFire = false; this.wantCharge = 0; this.flickStep = 0; }

    // ---- bomb / special
    const th = this.throw;
    if (th && th.armed && !busy && !inp.swimHeld) {
      if (this.aimErr < 0.07) {
        if (th.kind === 'bomb') inp.bombPressed = true;
        else { inp.specialPressed = true; this.lastSpecialT = this.now; this.specialReadyT = 0; }
        this.throw = null;
      }
      th.armed = false;
    }

    // ---- main weapon
    if (busy) { this.wantFire = false; this.wantCharge = 0; }
    if (wt === CHARGER) {
      const charge = typeof s.charge === 'number' ? Math.max(s.charge, 0) : this.chargeEst;
      if (this.wantCharge > 0 && this.ink >= WEAPONS[CHARGER].inkCost) {
        if (this.holdingCharge && charge >= this.wantCharge - 0.01 && this.releaseOk) {
          this.holdingCharge = false; // release = shot
          this.chargeEst = 0;
          this.chargeHeldT = 0;
        } else {
          inp.fireHeld = true;
          if (!this.holdingCharge) { inp.firePressed = true; this.chargeHeldT = 0; }
          this.holdingCharge = true;
          this.chargeEst = Math.min(1, this.chargeEst + dt / WEAPONS[CHARGER].chargeTime);
          this.chargeHeldT = (this.chargeHeldT || 0) + dt;
        }
      } else {
        this.holdingCharge = false;
        this.chargeEst = 0;
        this.chargeHeldT = 0;
      }
    } else if (wt === ROLLER) {
      if (this.flickStep === 2) { this.flickStep = 1; } // one frame released, then a fresh press
      else if (this.flickStep === 1) { this.flickStep = 0; inp.firePressed = true; inp.fireHeld = true; }
      else if (this.wantFire) inp.fireHeld = true;
    } else if (this.wantFire) {
      inp.fireHeld = true;
      inp.firePressed = !this.firedLast;
    }
    this.firedLast = inp.fireHeld;
  }
}
