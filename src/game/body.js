import * as THREE from 'three';
import { TUNE } from '../config.js';
import { damp, makeTangent } from '../util/math.js';
import { Mover } from './moves.js';

const _v = new THREE.Vector3();
const _to = new THREE.Vector3();
const _from = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wish = new THREE.Vector3();
const _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const MAX_SLIDE = .12; // déplacement maximal entre deux tests de collision : aucun mur n'est assez fin pour être franchi
const LOW = .3; // rayon du corps en plongée
const DROP = TUNE.radius - LOW;

/**
 * Corps physique d'un poulpe : une sphère soumise à la gravité de l'arène, et les quatre gestes communs :
 * surf (Maj) et plongée (C) sur l'eau alliée, ascension (Espace) d'un mur mouillé, balancier (clic droit).
 * Le même pas fixe sert au joueur local et aux bots ; les joueurs distants sont pilotés par le réseau.
 */
export class Body {
  constructor() {
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.radius = TUNE.radius;
    this.team = 0;
    this.tank = null; // porteur du réservoir de pression (Combatant)
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumping = false;
    this.airUsed = false;
    this.extraUsed = false;
    this.airT = 0;
    this.lostT = 0;
    this.speed = 0;
    this.launched = false; // lancé par un tremplin : pas de saut écourté
    this.padLock = false;
    this.wallN = new THREE.Vector3();
    this.gravity = { acc: new THREE.Vector3(), up: null, source: null, strength: 0 };
    this.contact = { grounded: false, planet: null, normal: new THREE.Vector3(), killed: false, impact: 0 };
    this.grapple = {
      state: 'idle', // idle | shoot | attached | retract
      point: new THREE.Vector3(),
      anchor: null,
      t: 0,
      length: 0,
      goal: 0,
      shootDur: .1,
      cooldown: 0,
      retractT: 0,
    };
    this.events = [];
    this.mover = new Mover(this);
    this.atout = new Mover(this, true); // capacité de l'arme (F)
    this.wallJumps = 0;
    this._move = { wish: _wish, wishLen: 0, fwd: _fwd, right: _right, look: null, eye: null, held: false, pressed: false, jumpPressed: false };
    this._resetGlide();
  }

  /** Vitesse de surf : course +40 %. */
  get surfSpeed() { return TUNE.runSpeed * TUNE.surfBoost; }

  _resetGlide() {
    this.under = 0; // équipe dont l'eau est sous le corps, 0 au sec
    this.surf = this.dive = this.climb = false;
    this.surfT = this.diveT = 0;
    this.climbLock = 0;
    this.eyeOff = 0; // décalage de l'œil, lissé pendant la plongée et les ventouses
    this.radius = TUNE.radius;
  }

  placeAt(pos, up) {
    this.pos.copy(pos);
    this.prevPos.copy(pos);
    this.vel.set(0, 0, 0);
    this.up.copy(up);
    this.grounded = this.contact.grounded = false;
    this.airUsed = this.extraUsed = false;
    this.jumping = this.launched = this.padLock = false;
    this.coyote = this.jumpBuffer = 0;
    this.airT = this.lostT = 0;
    this.grapple.state = 'idle';
    this.grapple.cooldown = 0;
    this._resetGlide();
    this.mover.reset();
    this.atout.reset();
    this.wallJumps = 0;
  }

  /** Une technique ou un atout en cours impose-t-il la vitesse ? */
  get ownsXZ() { return this.mover.ownsXZ || this.atout.ownsXZ; }
  get ownsY() { return this.mover.ownsY || this.atout.ownsY; }
  get occupe() { return this.mover.active || this.atout.active; }
  /** Geste en cours, pour les modèles et le réseau. */
  get geste() { return this.atout.active ? this.atout.state : this.mover.state; }
  interrompre() { this.mover.cancel(); this.atout.cancel(); }

  leaveGround() {
    this.grounded = false;
    this.jumping = false;
    this.coyote = 0;
  }

  /** Point d'accroche valide dans la direction du regard : un anneau, ou une surface nettement au-dessus de soi. */
  findHook(arena, eye, look) {
    let hit = arena.raycast(eye, look, TUNE.grappleRange, true);
    if (hit?.kind === 'anchor') return hit;
    // aide à la visée vers les anneaux d'accroche (cône de 6°)
    let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(6));
    for (const a of arena.anchors) {
      _v.subVectors(a.pos, eye);
      const d = _v.length();
      if (d > TUNE.grappleRange) continue;
      const dot = _v.normalize().dot(look);
      if (dot > bestDot && arena.lineOfSight(eye, a.pos)) { bestDot = dot; best = a; }
    }
    if (best) return { kind: 'anchor', anchor: best, point: best.pos.clone(), t: eye.distanceTo(best.pos) };
    return hit && hit.point.y > this.pos.y + TUNE.grappleRise ? hit : null;
  }

  tryGrapple(arena, eye, look) {
    const g = this.grapple;
    if (g.state !== 'idle' || g.cooldown > 0) return false;
    const hit = this.findHook(arena, eye, look);
    if (!hit) {
      g.state = 'retract';
      g.retractT = .22;
      g.point.copy(eye).addScaledVector(look, TUNE.grappleRange * .6);
      this.events.push({ type: 'grappleMiss' });
      return false;
    }
    g.state = 'shoot';
    g.t = 0;
    g.shootDur = Math.max(.05, TUNE.grappleShootTime * (hit.t / 15));
    g.point.copy(hit.point);
    // le nœud se pose juste devant la surface : la corde ne se croit pas coupée par son propre point d'accroche
    if (!hit.anchor && hit.normal) g.point.addScaledVector(hit.normal, .12);
    g.anchor = hit.anchor || null;
    this.events.push({ type: 'grappleShoot' });
    return true;
  }

  releaseGrapple() {
    const g = this.grapple;
    if (g.state !== 'attached' && g.state !== 'shoot') return;
    const wasAttached = g.state === 'attached';
    g.state = 'retract';
    g.retractT = .18;
    g.cooldown = TUNE.grappleCooldown;
    if (wasAttached) this.events.push({ type: 'grappleRelease' });
  }

  /**
   * Un pas fixe de simulation.
   * @param input { fwd, moveX, moveY, look, eye, jumpPressed, jumpHeld, techPressed, techHeld,
   *                surfHeld, diveHeld, fireHeld, grapplePressed, grappleHeld, speedMul }
   */
  step(input, arena, dt) {
    this.prevPos.copy(this.pos);
    const wasGrounded = this.grounded;
    const vel = this.vel, g = this.grapple, mover = this.mover;
    g.cooldown = Math.max(0, g.cooldown - dt);

    const grav = arena.gravityAt(this.pos, this.gravity);
    if (grav.up) {
      this.up.lerp(grav.up, damp(9, dt)).normalize();
      this.lostT = 0;
    } else this.lostT += dt;
    const up = this.up;

    // intention de déplacement : base de la caméra projetée au sol, diagonale normalisée
    makeTangent(_fwd.copy(input.fwd), up);
    _right.crossVectors(_fwd, up).normalize();
    _wish.set(0, 0, 0).addScaledVector(_fwd, input.moveY).addScaledVector(_right, input.moveX);
    const wishLen = Math.min(1, _wish.length());
    if (wishLen > 1e-3) _wish.normalize();
    this._glide(input, arena, dt);
    const cap = TUNE.runSpeed * (input.speedMul ?? 1) * this.pace;

    if (input.jumpPressed) this.jumpBuffer = TUNE.jumpBuffer;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    this._climb(input, arena, wishLen, dt);
    const held = this.climb; // un geste impose déjà toute la vitesse
    if (!this.ownsXZ && !held) {
      if (this.grounded && g.state !== 'attached') {
        const dx = _wish.x * cap * wishLen - vel.x, dz = _wish.z * cap * wishLen - vel.z;
        const gap = Math.hypot(dx, dz);
        const accel = (this.surf ? (wishLen > .01 ? TUNE.surfAccel : TUNE.surfAccel * .35) : TUNE.groundAccel * (wishLen > .01 ? 1 : .8)) * dt; // sur l'eau, on glisse
        const k = gap > accel ? accel / gap : 1;
        vel.x += dx * k;
        vel.z += dz * k;
      } else {
        // en l'air : on n'ajoute de la vitesse que jusqu'à la vitesse de course
        if (wishLen > .01) {
          const room = TUNE.runSpeed * wishLen - (vel.x * _wish.x + vel.z * _wish.z);
          if (room > 0) {
            const add = Math.min(room, TUNE.airAccel * dt * (g.state === 'attached' ? .6 : 1));
            vel.x += _wish.x * add;
            vel.z += _wish.z * add;
          }
        }
        const drag = 1 - TUNE.airDrag * dt;
        vel.x *= drag;
        vel.z *= drag;
      }
    }

    if (!held) this._jump(input, arena, wasGrounded, wishLen, dt);

    const m = this._move;
    m.wishLen = wishLen;
    m.look = input.look;
    m.eye = input.eye;
    m.held = !!input.techHeld;
    m.pressed = !!input.techPressed;
    m.jumpPressed = !!input.jumpPressed;
    mover.before(m, arena, dt);
    // Manta : Espace tenu en retombant ouvre les ailes, sans autre touche
    const plane = this.atout.def.id === 'plane', ailes = plane && input.jumpHeld && !this.grounded && vel.y < -1.2 && this.airT > .18 && !this.climb;
    m.held = !!input.atoutHeld || (plane && input.jumpHeld);
    m.pressed = !!input.atoutPressed || (ailes && !this.atout.active && this.atout.charges > 0);
    this.atout.before(m, arena, dt);

    this._grapple(input, arena, wishLen, dt);

    // au sol, une fraction de gravité garde le contact
    if (!this.ownsY && !this.climb) vel.addScaledVector(grav.acc, (this.grounded ? .25 : 1) * dt);
    if (g.state === 'attached') this._swing(dt);
    if (vel.y < -TUNE.maxFallSpeed) vel.y = -TUNE.maxFallSpeed;

    // ---------- intégration et collisions, fractionnées aux grandes vitesses
    _from.copy(this.pos);
    const slices = Math.min(8, Math.max(1, Math.ceil(vel.length() * dt / MAX_SLIDE)));
    const c = this.contact;
    let grounded = false, impact = 0;
    for (let i = 0; i < slices; i++) {
      this.pos.addScaledVector(vel, dt / slices);
      arena.resolveSphere(this.pos, vel, this.radius, up, c);
      grounded = c.grounded;
      impact = Math.max(impact, c.impact);
      if (c.killed) break;
    }
    this.grounded = grounded;
    mover.after(_from, arena, dt);
    this.atout.after(_from, arena, dt);
    if (grounded && !wasGrounded) this.events.push({ type: 'land', impact, airT: this.airT });
    if (grounded) {
      this.jumping = this.launched = false;
      this.airT = 0;
    } else this.airT += dt;
    if (c.killed) this.events.push({ type: 'blackhole' });

    this.speed = vel.length();
    if (this.lostT > 4 || this.pos.length() > arena.boundsRadius) this.events.push({ type: 'void' });
  }

  _jump(input, arena, wasGrounded, wishLen, dt) {
    const vel = this.vel, g = this.grapple;
    if (this.grounded) {
      this.coyote = TUNE.coyoteTime;
      this.airUsed = this.extraUsed = false;
      this.wallJumps = 0;
    } else this.coyote = Math.max(0, this.coyote - dt);
    if (!this.mover.allowsJump || !this.atout.allowsJump || this.dive) return;
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0) && g.state !== 'attached') {
      vel.y = Math.max(vel.y, TUNE.jumpSpeed);
      this.leaveGround();
      this.jumpBuffer = 0;
      this.jumping = true;
      this.events.push({ type: 'jump' });
    } else if (!wasGrounded && this.jumpBuffer > 0 && input.jumpPressed && g.state === 'idle' && this._sautMural(arena, wishLen)) {
      this.jumpBuffer = 0;
    } else if (!wasGrounded && this.jumpBuffer > 0 && g.state === 'idle'
      && (!this.airUsed || (this.hero === 3 && !this.extraUsed)) && !this._landsSoon(arena)) {
      // un saut en vol redirige l'élan
      this.extraUsed = this.airUsed;
      this.airUsed = true;
      vel.y = TUNE.airJumpSpeed;
      if (wishLen > .1) {
        vel.x = _wish.x * TUNE.airJumpRun;
        vel.z = _wish.z * TUNE.airJumpRun;
      }
      this.jumping = false;
      this.jumpBuffer = 0;
      this.events.push({ type: 'airJump' });
    }
    if (this.jumping) {
      if (!input.jumpHeld && vel.y > 0 && !this.launched) {
        vel.y *= TUNE.jumpCut;
        this.jumping = false;
      } else if (vel.y <= 0) this.jumping = false;
    }
  }

  /** Saut mural : en l'air, contre n'importe quel mur, Espace repousse loin de lui. Trois de suite, puis il faut toucher le sol. */
  _sautMural(arena, wishLen) {
    if (this.wallJumps >= 3 || this.airT < .1) return false;
    let best = null, d = TUNE.radius + .42;
    for (let i = 0; i < 8; i++) { // huit directions autour du corps, la plus proche gagne
      const a = i * Math.PI / 4;
      _to.set(Math.cos(a), 0, Math.sin(a));
      const hit = arena.raycast(this.pos, _to, d);
      if (hit && Math.abs(hit.normal.y) < .35 && hit.t < d) { d = hit.t; best = hit; }
    }
    if (!best) return false;
    _n.copy(best.normal).setY(0).normalize();
    // on part du mur, en gardant la part de la direction voulue qui le longe
    let x = _n.x * 8.6, z = _n.z * 8.6;
    if (wishLen > .1) { const long = _wish.x * -_n.z + _wish.z * _n.x; x += -_n.z * long * 6.4; z += _n.x * long * 6.4; }
    this.vel.set(x, 10.4, z);
    this.wallN.copy(_n);
    this.wallJumps++;
    this.airUsed = false; // le saut en vol revient
    this.jumping = false;
    this.climbLock = .28;
    this.events.push({ type: 'wallJump', n: _n.clone() });
    return true;
  }

  /** Le sol arrive avant la fin du tampon : la pression attend un vrai saut au lieu de brûler le saut en vol. */
  _landsSoon(arena) {
    if (this.vel.y > -3) return false;
    const reach = -this.vel.y * this.jumpBuffer * .9 + this.radius;
    const hit = arena.raycast(this.pos, _v.set(0, -1, 0), reach);
    return !!hit;
  }

  /* ------------------------------------------------------ eau d'équipe */

  /** Surf et plongée : ce que l'eau sous le corps permet, et l'allure qui en résulte. */
  _glide(input, arena, dt) {
    const { wet } = arena, { pos, team } = this;
    const near = this.grounded || this.airT < .12;
    this.under = wet && near ? wet.at(pos.x, pos.y - this.radius + .05, pos.z) : 0;
    const ally = team > 0 && this.under === team, enemy = this.under > 0 && !ally;
    const free = !this.occupe && !this.climb && this.grapple.state !== 'attached';

    // plongée : C l'emporte sur Maj ; tirer fait émerger d'abord
    const want = !!input.diveHeld && !input.fireHeld;
    if (!this.dive && want && ally && this.grounded && free) this._sink(true);
    if (this.dive) {
      this.diveT = ally ? .25 : Math.max(0, this.diveT - dt);
      if (!want || this.diveT <= 0 || !free || input.jumpPressed) this._sink(false, arena);
    }

    this.surfT = !input.surfHeld || enemy || this.dive ? 0 : this.grounded ? (ally ? .25 : Math.max(0, this.surfT - dt)) : this.surfT;
    const was = this.surf;
    this.surf = this.grounded && this.surfT > 0;
    if (this.surf && !was) this.events.push({ type: 'surf' });
    this.pace = this.dive ? (ally ? TUNE.diveBoost : .55) : this.surf ? TUNE.surfBoost : enemy && this.grounded ? TUNE.enemyWater : 1;

    const off = this.dive ? -.12 : this.mover.state.id === 'ventouses' ? -.42 : this.atout.state.id === 'roulade' ? -.34 : this.atout.state.id === 'portail' ? -.9 * Math.sin(Math.min(1, this.atout.state.t) * Math.PI) : 0;
    this.eyeOff += (off - this.eyeOff) * damp(this.dive ? 12 : 14, dt);
  }

  /** Change de gabarit. Sous un obstacle bas, on reste au ras du sol jusqu'au premier dégagement. */
  _sink(down, arena) {
    if (down === this.dive) return;
    if (!down && arena.raycast(this.pos, UP, 2 * TUNE.radius - LOW + .02)) return;
    this.dive = down;
    this.radius = down ? LOW : TUNE.radius;
    const dy = down ? -DROP : DROP;
    this.pos.y += dy;
    this.prevPos.y += dy;
    this.eyeOff -= dy; // l'œil ne saute pas, il descend en douceur
    this.events.push({ type: down ? 'dive' : 'emerge' });
  }

  /** Ascension : Espace tenu contre un mur mouillé allié. En haut, le rebord est franchi. */
  _climb(input, arena, wishLen, dt) {
    this.climbLock = Math.max(0, this.climbLock - dt);
    const was = this.climb;
    this.climb = false;
    const { wet } = arena;
    if (was && !input.jumpHeld) this.vel.y = Math.min(this.vel.y, 1); // relâcher décroche tout de suite
    if (!wet || !input.jumpHeld || this.climbLock > 0 || this.dive || this.occupe || this.grapple.state === 'attached' || !this.team) return;
    if (was) _to.copy(this.wallN).negate(); else _to.copy(wishLen > .1 ? _wish : _fwd);
    const { pos, vel } = this, hit = arena.raycast(pos, _to, TUNE.radius + (was ? .6 : .4));
    if (!hit || Math.abs(hit.normal.y) > .4) {
      if (was) { // plus de mur devant : c'est le rebord
        vel.set(_to.x * 4.6, 7, _to.z * 4.6);
        this.climbLock = .35;
        this.airUsed = this.extraUsed = false;
        this.jumpBuffer = 0;
        this.jumping = false;
        this.events.push({ type: 'vault' });
      }
      return;
    }
    _n.copy(hit.normal).setY(0).normalize();
    if (!was && -_n.dot(_to) < .35) return;
    const wetAt = (h) => wet.at(hit.point.x + _n.x * .05, hit.point.y + h, hit.point.z + _n.z * .05) === this.team;
    if (!wetAt(0) && !wetAt(-.45)) return;
    // au bout de la trace on reste accroché, sauf si le haut du mur est juste là
    const go = wetAt(.45) || !arena.raycast(_v.copy(pos).addScaledVector(UP, 1.1), _to, TUNE.radius + .7);
    this.climb = true;
    this.wallN.copy(_n);
    this.jumpBuffer = 0;
    if (this.grounded) this.leaveGround();
    const side = wishLen > .1 ? _wish.x * -_n.z + _wish.z * _n.x : 0;
    vel.set(-_n.z * side * 3.4 - _n.x * 2, go ? TUNE.climbSpeed : 0, _n.x * side * 3.4 - _n.z * 2);
    if (!was) this.events.push({ type: 'climb' });
  }

  /* --------------------------------------------------------- balancier */

  _grapple(input, arena, wishLen, dt) {
    const g = this.grapple, vel = this.vel;
    if (input.grapplePressed && g.state === 'idle' && !this.ownsXZ && !this.dive && !this.climb) this.tryGrapple(arena, input.eye, input.look);
    if (g.state === 'shoot' || g.state === 'attached') {
      if (g.anchor) g.point.copy(g.anchor.pos);
      if (!input.grappleHeld) this.releaseGrapple();
    }
    if (g.state === 'shoot') {
      g.t += dt;
      if (g.t >= g.shootDur) {
        g.state = 'attached';
        g.t = 0;
        g.length = g.point.distanceTo(this.pos);
        // corde assez courte pour passer au-dessus du sol sous le point d'accroche
        g.goal = Math.max(2, Math.min(g.length * .8, g.point.y - this.pos.y - .8));
        if (this.grounded) { vel.y = Math.max(vel.y, 5); this.leaveGround(); }
        this.airUsed = this.extraUsed = false;
        this.events.push({ type: 'grappleAttach' });
      }
    } else if (g.state === 'attached') {
      g.t += dt;
      // corde coupée par un angle de mur, ou tenue trop longtemps
      if (g.t > TUNE.grappleMaxTime || !arena.lineOfSight(this.pos, g.point)) {
        this.releaseGrapple();
        this.events.push({ type: 'grappleBreak' });
        return;
      }
      g.length = Math.max(g.goal, g.length - TUNE.grappleReel * dt);
      if (wishLen > .01) vel.addScaledVector(_wish, TUNE.airAccel * .7 * dt);
    } else if (g.state === 'retract') {
      g.retractT -= dt;
      if (g.retractT <= 0) g.state = 'idle';
    }
  }

  /** Corde tendue : ne garde de la vitesse que la part tangente, et ramène le corps sur l'arc. */
  _swing(dt) {
    const g = this.grapple, vel = this.vel;
    _to.copy(this.pos).addScaledVector(vel, dt).sub(g.point);
    const dist = _to.length();
    if (dist > g.length) {
      _to.multiplyScalar(1 / dist);
      const radial = vel.dot(_to);
      if (radial > 0) vel.addScaledVector(_to, -radial);
      vel.addScaledVector(_to, -Math.min(9, (dist - g.length) / dt * .5));
    }
    const sp = vel.length();
    if (sp > TUNE.grappleMaxSpeed) vel.multiplyScalar(TUNE.grappleMaxSpeed / sp);
  }

  /** Élan ajouté par une explosion. */
  impulse(v) {
    this.vel.add(v);
    this.climb = false;
    this.climbLock = .3;
    if (v.y > 1) this.grounded = false;
  }
}
