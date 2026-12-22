import * as THREE from 'three';
import { TUNE } from '../config.js';
import { damp, makeTangent } from '../util/math.js';
import { Mover, GRAPPLE_GAP } from './moves.js';

const _v = new THREE.Vector3();
const _to = new THREE.Vector3();
const _from = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _wish = new THREE.Vector3();
const MAX_SLIDE = .12; // déplacement maximal entre deux tests de collision : aucun mur n'est assez fin pour être franchi

/**
 * Corps physique d'un poulpe : une sphère soumise à la gravité de l'arène.
 * Le même pas fixe sert au joueur local et aux bots ; les joueurs distants sont pilotés par le réseau.
 */
export class Body {
  constructor() {
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.radius = TUNE.radius;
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
    this.gravity = { acc: new THREE.Vector3(), up: null, source: null, strength: 0 };
    this.contact = { grounded: false, planet: null, normal: new THREE.Vector3(), killed: false, impact: 0 };
    this.grapple = {
      state: 'idle', // idle | shoot | attached | retract
      point: new THREE.Vector3(),
      anchor: null,
      t: 0,
      shootDur: .1,
      cooldown: 0,
      retractT: 0,
    };
    this.events = [];
    this.mover = new Mover(this);
    this._move = { wish: _wish, wishLen: 0, fwd: _fwd, right: _right, moveX: 0, held: false, pressed: false, jumpPressed: false };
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
    this.mover.reset();
  }

  leaveGround() {
    this.grounded = false;
    this.jumping = false;
    this.coyote = 0;
  }

  /** Lance le grappin vers `look`. Renvoie vrai si quelque chose est accroché. */
  tryGrapple(arena, eye, look) {
    const g = this.grapple;
    if (g.state !== 'idle' || g.cooldown > 0) return false;
    let hit = arena.raycast(eye, look, TUNE.grappleRange, true);
    if (!hit) {
      // aide à la visée vers les anneaux d'accroche (cône de 6°)
      let best = null, bestDot = Math.cos(THREE.MathUtils.degToRad(6));
      for (const a of arena.anchors) {
        _v.subVectors(a.pos, eye);
        const d = _v.length();
        if (d > TUNE.grappleRange) continue;
        const dot = _v.normalize().dot(look);
        if (dot > bestDot && arena.lineOfSight(eye, a.pos)) { bestDot = dot; best = a; }
      }
      if (best) hit = { kind: 'anchor', anchor: best, point: best.pos.clone(), t: eye.distanceTo(best.pos) };
    }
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
    this.mover.lock = GRAPPLE_GAP;
    if (wasAttached) this.events.push({ type: 'grappleRelease' });
  }

  /**
   * Un pas fixe de simulation.
   * @param input { fwd, moveX, moveY, look, eye, jumpPressed, jumpHeld, movePressed, moveHeld,
   *                grapplePressed, grappleHeld, speedMul }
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
    const cap = TUNE.runSpeed * (input.speedMul ?? 1);

    if (input.jumpPressed) this.jumpBuffer = TUNE.jumpBuffer;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (!mover.ownsXZ) {
      if (this.grounded && g.state !== 'attached') {
        const dx = _wish.x * cap * wishLen - vel.x, dz = _wish.z * cap * wishLen - vel.z;
        const gap = Math.hypot(dx, dz);
        const accel = TUNE.groundAccel * (wishLen > .01 ? 1 : .8) * dt;
        const k = gap > accel ? accel / gap : 1;
        vel.x += dx * k;
        vel.z += dz * k;
      } else {
        // en l'air : on n'ajoute de la vitesse que jusqu'à la vitesse de course
        if (wishLen > .01) {
          const room = Math.max(TUNE.runSpeed, cap) * wishLen - (vel.x * _wish.x + vel.z * _wish.z);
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

    this._jump(input, arena, wasGrounded, wishLen, dt);

    const m = this._move;
    m.wishLen = wishLen;
    m.moveX = input.moveX;
    m.held = !!input.moveHeld;
    m.pressed = !!input.movePressed;
    m.jumpPressed = !!input.jumpPressed;
    mover.before(m, arena, dt);

    this._grapple(input, arena, wishLen, dt);

    // au sol, une fraction de gravité garde le contact
    if (!mover.ownsY) vel.addScaledVector(grav.acc, (this.grounded ? .25 : g.state === 'attached' ? .35 : 1) * dt);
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
    } else this.coyote = Math.max(0, this.coyote - dt);
    if (!this.mover.allowsJump) return;
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0) && g.state !== 'attached') {
      vel.y = Math.max(vel.y, TUNE.jumpSpeed);
      this.leaveGround();
      this.jumpBuffer = 0;
      this.jumping = true;
      this.events.push({ type: 'jump' });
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

  /** Le sol arrive avant la fin du tampon : la pression attend un vrai saut au lieu de brûler le saut en vol. */
  _landsSoon(arena) {
    if (this.vel.y > -3) return false;
    const reach = -this.vel.y * this.jumpBuffer * .9 + this.radius;
    const hit = arena.raycast(this.pos, _v.set(0, -1, 0), reach);
    return !!hit;
  }

  _grapple(input, arena, wishLen, dt) {
    const g = this.grapple, vel = this.vel, mover = this.mover;
    if (input.grapplePressed && g.state === 'idle' && !mover.active && mover.grappleLock <= 0) this.tryGrapple(arena, input.eye, input.look);
    if (g.state === 'shoot' || g.state === 'attached') {
      if (g.anchor) g.point.copy(g.anchor.pos);
      if (!input.grappleHeld) this.releaseGrapple();
    }
    if (g.state === 'shoot') {
      g.t += dt;
      if (g.t >= g.shootDur) {
        g.state = 'attached';
        g.t = 0;
        this.events.push({ type: 'grappleAttach' });
      }
    } else if (g.state === 'attached') {
      g.t += dt;
      _to.subVectors(g.point, this.pos);
      const dist = _to.length();
      if (dist < 1.6 || g.t > TUNE.grappleMaxTime) this.releaseGrapple();
      else {
        _to.multiplyScalar(1 / dist);
        vel.addScaledVector(_to, TUNE.grapplePull * dt);
        if (wishLen > .01) vel.addScaledVector(_wish, TUNE.airAccel * .5 * dt);
        const sp = vel.length();
        if (sp > TUNE.grappleMaxSpeed) vel.multiplyScalar(TUNE.grappleMaxSpeed / sp);
        if (this.grounded && _to.y > -.3) {
          this.grounded = false;
          vel.y += 2;
        }
      }
    } else if (g.state === 'retract') {
      g.retractT -= dt;
      if (g.retractT <= 0) g.state = 'idle';
    }
  }

  /** Élan ajouté par une explosion. */
  impulse(v) {
    this.vel.add(v);
    if (v.y > 1) this.grounded = false;
  }
}
