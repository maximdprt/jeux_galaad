import * as THREE from 'three';
import { TUNE } from '../config.js';
import { damp, makeTangent } from '../util/math.js';

const _v = new THREE.Vector3();
const _t = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pv = new THREE.Vector3();

/**
 * A physical octopus: sphere collider moving under the arena's spherical gravity.
 * Shared by the local player, bots and (for prediction-free remote rendering) nobody else.
 */
export class Body {
  constructor() {
    this.pos = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.radius = TUNE.radius;
    this.grounded = false;
    this.groundPlanet = null;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumping = false;
    this.ink = 1;
    this.inkCd = 0;
    this.floatT = 0;
    this.lostT = 0;
    this.airT = 0;
    this.speed = 0;
    this.squid = false; // octopus is in its ink form (swim key held)
    this.swimming = false; // squid form AND submerged in own ink on the ground
    this.swimGrace = 0;
    this.launched = false; // thrown by a launch pad: no jump cut, no ground snap
    this.inkUnder = 0; // 1 own ink, -1 enemy ink, 0 none
    this.gravity = { acc: new THREE.Vector3(), up: null, source: null, strength: 0 };
    this.contact = { grounded: false, planet: null, normal: new THREE.Vector3(), killed: false, impact: 0 };
    this.grapple = {
      state: 'idle', // idle | shoot | attached | retract
      point: new THREE.Vector3(),
      local: new THREE.Vector3(),
      planet: null,
      anchor: null,
      t: 0,
      shootDur: 0.1,
      cooldown: 0,
      retractT: 0,
    };
    this.events = [];
  }

  placeAt(pos, up) {
    this.dashCd=0;
    this.dashTime=0;
    this.dashDir=new THREE.Vector3();
    this.airUsed=false;this.extraUsed=false;
    this.slamming=false;
    this.padLock=false;
    this.pos.copy(pos);
    this.prevPos.copy(pos);
    this.vel.set(0, 0, 0);
    this.up.copy(up);
    this.grounded = false;
    this.ink = 1;
    this.grapple.state = 'idle';
    this.grapple.cooldown = 0;
    this.lostT = 0;
    this.floatT = 0;
  }

  /** Fire the grapple toward `look` from `eye`. Returns true if something was hooked. */
  tryGrapple(arena, eye, look) {
    const g = this.grapple;
    if (g.state !== 'idle' || g.cooldown > 0) return false;
    let hit = arena.raycast(eye, look, TUNE.grappleRange, true);
    if (!hit) {
      // aim assist toward anemone anchors (6° cone)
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
    if (!hit || hit.kind === 'blackhole') {
      g.state = 'retract';
      g.retractT = 0.22;
      g.point.copy(eye).addScaledVector(look, TUNE.grappleRange * 0.6);
      this.events.push({ type: 'grappleMiss' });
      return false;
    }
    g.state = 'shoot';
    g.t = 0;
    g.shootDur = Math.max(0.05, TUNE.grappleShootTime * (hit.t / 15));
    g.point.copy(hit.point);
    g.planet = hit.planet || null;
    g.anchor = hit.anchor || null;
    if (g.planet) g.local.subVectors(hit.point, g.planet.center);
    this.events.push({ type: 'grappleShoot' });
    return true;
  }

  releaseGrapple() {
    const g = this.grapple;
    if (g.state === 'attached' || g.state === 'shoot') {
      const wasAttached = g.state === 'attached';
      g.state = 'retract';
      g.retractT = 0.18;
      g.cooldown = TUNE.grappleCooldown;
      if (wasAttached) this.events.push({ type: 'grappleRelease' });
    }
  }

  /**
   * One fixed simulation step.
   * @param input { fwd, moveX, moveY, look, eye, jumpPressed, jumpHeld, swimHeld, inkUnder (1 own, -1 enemy, 0),
   *                 speedMul, grapplePressed, grappleHeld }
   */
  step(input, arena, dt) {
    this.prevPos.copy(this.pos);
    const wasGrounded = this.grounded;
    this.dashCd=Math.max(0,this.dashCd-dt);
    this.inkCd = Math.max(0, this.inkCd - dt);
    this.floatT = Math.max(0, this.floatT - dt);
    const g = this.grapple;
    g.cooldown = Math.max(0, g.cooldown - dt);

    // ---------- gravity & up
    const grav = arena.gravityAt(this.pos, this.gravity);
    if (grav.up) {
      this.up.lerp(grav.up, damp(9, dt)).normalize();
      this.lostT = 0;
    } else {
      this.lostT += dt;
    }
    const up = this.up;

    // ---------- input buffers
    if (input.jumpPressed) this.jumpBuffer = TUNE.jumpBuffer;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // movement basis tangent to our up
    const fwd = _t.copy(input.fwd);
    makeTangent(fwd, up);
    const right = _dir.crossVectors(fwd, up).normalize();
    const wish = _v.set(0, 0, 0).addScaledVector(fwd, input.moveY).addScaledVector(right, input.moveX);
    const wishLen = Math.min(1, wish.length());
    if (wishLen > 1e-3) wish.normalize();

    // ---------- squid / swim state
    const wasSwimming = this.swimming;
    this.inkUnder = input.inkUnder || 0;
    this.squid = !!input.swimHeld && g.state !== 'attached';
    if (this.squid && this.grounded && this.inkUnder === 1) this.swimGrace = 0.12;
    else this.swimGrace = Math.max(0, this.swimGrace - dt);
    this.swimming = this.squid && this.grounded && this.swimGrace > 0;
    if (this.swimming && !wasSwimming) this.events.push({ type: 'dive' });
    if (!this.swimming && wasSwimming && this.grounded) this.events.push({ type: 'surface' });
    let speedCap = TUNE.runSpeed * (input.speedMul ?? 1);
    let accelK = 1;
    if (this.swimming) { speedCap = TUNE.swimSpeed; accelK = 1.8; }
    else if (this.squid && this.grounded) speedCap = TUNE.runSpeed * 0.45;
    else if (this.grounded && this.inkUnder === -1) speedCap *= 0.5;

    // planet surface velocity we stand on
    _pv.set(0, 0, 0);
    if (this.grounded && this.groundPlanet) _pv.copy(this.groundPlanet.vel);
    _rel.copy(this.vel).sub(_pv);
    const radial = _rel.dot(up);
    const tang = _rel.addScaledVector(up, -radial); // tangential relative velocity (mutates _rel)

    if (this.grounded && g.state !== 'attached') {
      // accelerate toward desired tangential velocity
      const target = wish.clone().multiplyScalar(speedCap * wishLen);
      const diff = target.sub(tang);
      const accel = (wishLen > 0.01 ? TUNE.groundAccel * accelK : TUNE.groundAccel * 0.8 * accelK) * dt;
      const dl = diff.length();
      if (dl > accel) diff.multiplyScalar(accel / dl);
      tang.add(diff);
    } else {
      // air control: only add speed along wish up to run speed
      if (wishLen > 0.01) {
        const along = tang.dot(wish);
        const room = Math.max(TUNE.runSpeed, speedCap) * wishLen - along;
        if (room > 0) tang.addScaledVector(wish, Math.min(room, TUNE.airAccel * dt * (g.state === 'attached' ? 0.6 : 1)));
      }
      tang.multiplyScalar(1 - TUNE.airDrag * dt);
    }
    this.vel.copy(tang).addScaledVector(up, radial).add(_pv);

    // ---------- jump
    if (this.grounded) this.coyote = TUNE.coyoteTime;
    else this.coyote = Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && (this.grounded || this.coyote > 0) && g.state !== 'attached') {
      const r = this.vel.clone().sub(_pv).dot(up);
      const launch = this.swimming || this.swimGrace > 0;
      const js = launch ? TUNE.jumpSpeed * TUNE.inkLaunchMul : TUNE.jumpSpeed;
      this.vel.addScaledVector(up, Math.max(0, js - Math.max(0, r)));
      if (launch && wishLen > 0.1) this.vel.addScaledVector(wish, 3);
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      this.jumping = true;
      this.swimming = false;
      this.swimGrace = 0;
      this.events.push({ type: launch ? 'inkLaunch' : 'jump' });
    }
    // A second jump redirects momentum. Diving on the way down commits to a slam.
    if(wasGrounded){this.airUsed=false;this.extraUsed=false;}
    if(!wasGrounded && this.jumpBuffer>0 && (!this.airUsed || (this.hero===3&&!this.extraUsed)) && !this.slamming && g.state==='idle'){
      this.extraUsed=this.airUsed;this.airUsed=true;
      this.vel.y=9;
      if(wishLen>.1){
        this.vel.x=wish.x*9;
        this.vel.z=wish.z*9;
      }
      this.jumping=false;
      this.jumpBuffer=0;
      this.events.push({type:'inkLaunch'});
    }
    if(!wasGrounded && this.airT>.2 && input.swimHeld && this.vel.y<0 && this.pos.y>2 && g.state==='idle'){
      this.slamming=true;
      this.vel.y=-26;
    }
    if (this.jumping) {
      const r = this.vel.clone().sub(_pv).dot(up);
      if (!input.jumpHeld && r > 0 && !this.launched) {
        this.vel.addScaledVector(up, -r * (1 - TUNE.jumpCut));
        this.jumping = false;
      } else if (r <= 0) this.jumping = false;
    }

    // The dash replaces horizontal momentum, keeping gravity and collision response.
    if(input.dashPressed && !this.dashCd && !this.slamming && g.state==='idle'){
      this.dashDir.copy(wishLen>.1?wish:fwd).normalize();
      this.dashTime=TUNE.dashDuration;
      this.dashCd=this.hero===0?1.5:TUNE.dashCooldown;
      this.events.push({type:'dash'});
    }
    if(this.dashTime>0){
      this.vel.x=this.dashDir.x*TUNE.dashSpeed;
      this.vel.z=this.dashDir.z*TUNE.dashSpeed;
      this.dashTime-=dt;
      if(this.dashTime<=0){
        this.vel.x=this.dashDir.x*speedCap;
        this.vel.z=this.dashDir.z*speedCap;
      }
    }
    // ---------- grapple
    if (this.dashTime<=0 && input.grapplePressed && g.state === 'idle') this.tryGrapple(arena, input.eye, input.look);
    if (g.state === 'shoot' || g.state === 'attached') {
      if (g.planet) g.point.copy(g.local).add(g.planet.center);
      if (g.anchor) g.point.copy(g.anchor.pos);
      if (!input.grappleHeld) this.releaseGrapple();
    }
    if (g.state === 'shoot') {
      g.t += dt;
      if (g.t >= g.shootDur) {
        g.state = 'attached';
        g.t = 0;
        this.events.push({ type: 'grappleAttach', point: g.point.clone() });
      }
    } else if (g.state === 'attached') {
      g.t += dt;
      const to = _dir.subVectors(g.point, this.pos);
      const dist = to.length();
      if (dist < 1.6 || g.t > TUNE.grappleMaxTime) {
        this.releaseGrapple();
      } else {
        to.multiplyScalar(1 / dist);
        this.vel.addScaledVector(to, TUNE.grapplePull * dt);
        // light steering from input
        if (wishLen > 0.01) this.vel.addScaledVector(wish, TUNE.airAccel * 0.5 * dt);
        const sp = this.vel.length();
        const cap = TUNE.grappleMaxSpeed;
        if (sp > cap) this.vel.multiplyScalar(cap/sp);
        if (this.grounded && to.dot(up) > -0.3) {
          this.grounded = false;
          this.vel.addScaledVector(up, 2);
        }
      }
    } else if (g.state === 'retract') {
      g.retractT -= dt;
      if (g.retractT <= 0) g.state = 'idle';
    }

    // ---------- gravity
    let gScale = 1;
    if (this.floatT > 0) gScale *= 0.35;
    if (g.state === 'attached') gScale *= 0.35;
    if (!this.grounded) this.vel.addScaledVector(grav.acc, gScale * dt);
    else this.vel.addScaledVector(grav.acc, 0.25 * dt); // keep pressed on the ground
    // terminal velocity along gravity
    if (grav.strength > 0) {
      const gd = _v.copy(grav.acc).normalize();
      const fall = this.vel.dot(gd);
      if (fall > TUNE.maxFallSpeed) this.vel.addScaledVector(gd, TUNE.maxFallSpeed - fall);
    }

    // ---------- integrate & collide
    this.pos.addScaledVector(this.vel, dt);
    const c = arena.resolveSphere(this.pos, this.vel, this.radius, up, this.contact);
    let grounded = c.grounded;
    // ground snap: stay glued over small bumps when walking
    if (!grounded && wasGrounded && !this.jumping && !this.launched && g.state !== 'attached' && this.floatT <= 0 && this.groundPlanet) {
      const p = this.groundPlanet;
      const d = _v.subVectors(this.pos, p.center).length();
      _v.multiplyScalar(1 / d);
      const R = p.surfaceRadius(_v) + this.radius;
      if (d - R < 0.3 && d - R > 0) {
        this.pos.copy(p.center).addScaledVector(_v, R);
        const vn = this.vel.clone().sub(p.vel).dot(_v);
        if (vn > 0) this.vel.addScaledVector(_v, -vn);
        grounded = true;
        c.planet = p;
      }
    }
    if (grounded && !wasGrounded) {
      if(this.slamming && this.pos.y<1)this.events.push({type:'slam'});
      this.slamming=false;
      this.events.push({ type: 'land', impact: c.impact, airT: this.airT });
    }
    this.grounded = grounded;
    this.groundPlanet = grounded ? c.planet : this.grounded ? this.groundPlanet : null;
    if (grounded) { this.jumping = false; this.launched = false; this.airT = 0; } else this.airT += dt;
    if (c.killed) this.events.push({ type: 'blackhole' });

    this.speed = this.vel.length();
    if (this.lostT > 4 || this.pos.length() > arena.boundsRadius) this.events.push({ type: 'void' });
  }

  /** Apply an impulse (explosions, implosions). */
  impulse(v) {
    this.vel.add(v);
    if (v.dot(this.up) > 1) this.grounded = false;
  }
}
