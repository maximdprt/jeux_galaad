import * as THREE from 'three';
import { softDotTexture } from '../util/textures.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';

/**
 * Weapons. 0..2 are main weapons (pick one per match), 3 is the sub (ink bomb), 4 the special.
 * Every projectile paints the planet where it lands in its team's colour.
 */
export const WEAPONS = [
  {
    id: 'squirt', name: 'Gicleur', kind: 'shooter',
    speed: 46, gravity: 0.85, damage: 34, interval: 0.125, inkCost: 0.011,
    spread: 0.055, radius: 0.14, life: 1.4, size: 0.24, paint: 1.05, drip: 0.5,
    recoil: 0.01, shake: 0.04, sound: 'shootSquirt', stats: [2, 3, 2],
  },
  {
    id: 'roller', name: 'Rouleau', kind: 'roller',
    // flick: fan of drops
    speed: 25, gravity: 1.3, damage: 24, interval: 0.6, inkCost: 0.08, fan: 7, fanAngle: 0.7,
    radius: 0.2, life: 1.6, size: 0.3, paint: 1.25, drip: 0,
    rollPaint: 1.35, rollCost: 0.11, rollDamage: 140, rollSpeedMul: 0.75,
    recoil: 0.03, shake: 0.12, sound: 'flick', stats: [1, 5, 4],
  },
  {
    id: 'charger', name: 'Harpon-charge', kind: 'charger',
    speed: 170, gravity: 0.05, damage: 40, chargeDamage: 100, chargeTime: 0.9, interval: 0.25,
    inkCost: 0.05, chargeCost: 0.13, radius: 0.12, size: 0.28, paint: 1.4, line: 0.75,
    rangeMin: 20, rangeMax: 62, chargeSpeedMul: 0.55, recoil: 0.04, shake: 0.18,
    sound: 'shootCharger', stats: [5, 2, 5],
  },
  {
    id: 'bomb', name: 'Bombe d’encre', kind: 'bomb',
    speed: 19, gravity: 1, radius: 0.3, life: 3.5, size: 0.5, fuse: 0.85,
    damage: 100, splash: 3.6, paint: 3.6, knock: 12, inkCost: 0.55, sound: 'bombThrow',
  },
  {
    id: 'well', name: 'Trou noir', kind: 'special',
    speed: 22, gravity: 1, radius: 0.32, life: 1.2, size: 0.6, fuse: 0.8,
    wellRadius: 10, wellPull: 46, wellTime: 3, damage: 110, splash: 4.8, paint: 6.5, knock: 14,
    sound: 'specialActivate',
  },
  {
    id: 'smg', name: 'Mitraillette', kind: 'shooter',
    speed: 52, gravity: 0.9, damage: 22, interval: 0.07, inkCost: 0.008,
    spread: 0.11, radius: 0.12, life: 0.9, size: 0.2, paint: 0.8, drip: 0.35,
    recoil: 0.006, shake: 0.025, sound: 'shootSquirt', stats: [1, 3, 2],
  },
  {
    id: 'blaster', name: 'Tromblon', kind: 'blaster',
    speed: 34, gravity: 0.5, damage: 125, splash: 2.4, interval: 0.85, inkCost: 0.09,
    spread: 0.01, radius: 0.32, life: 0.55, size: 0.6, paint: 2.2, knock: 6,
    recoil: 0.06, shake: 0.22, sound: 'shootBomb', stats: [2, 2, 5],
  },
];
export const BOMB = 3;
export const MAIN_WEAPONS = [0, 1, 2, 5, 6];
export const SPECIAL = 4;

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();
const _g = { acc: new THREE.Vector3(), up: null, source: null, strength: 0 };

/** Segment p0→p1 vs sphere (c, r). Returns t in [0,1] or -1. */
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

export class Projectiles {
  constructor(scene, fx, game) {
    this.scene = scene;
    this.fx = fx;
    this.game = game;
    this.list = [];
    this.wells = [];
    this.group = new THREE.Group();
    scene.add(this.group);
    this.geo = new THREE.SphereGeometry(1, 12, 8);
    this.boltGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6);
    this.boltGeo.rotateX(Math.PI / 2);
    this.mats = new Map();
    this.glowMats = new Map();
    this.bombGeo = new THREE.SphereGeometry(0.3, 16, 12);
  }

  _mat(color) {
    if (!this.mats.has(color)) this.mats.set(color, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.15 }));
    return this.mats.get(color);
  }
  _glow(color) {
    if (!this.glowMats.has(color)) this.glowMats.set(color, new THREE.SpriteMaterial({ map: softDotTexture(), color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    return this.glowMats.get(color);
  }

  /**
   * @param o { owner, team, weapon, pos, vel, color, charge }
   */
  spawn(o) {
    const w = WEAPONS[o.weapon];
    const mesh = new THREE.Group();
    if (w.kind === 'charger') {
      mesh.add(new THREE.Mesh(this.boltGeo, this._mat(o.color)));
    } else if (w.kind === 'bomb' || w.kind === 'special') {
      const m = new THREE.Mesh(this.bombGeo, this._mat(o.color));
      mesh.add(m);
    } else {
      const m = new THREE.Mesh(this.geo, this._mat(o.color));
      m.scale.set(w.radius, w.radius, w.radius * 1.6);
      mesh.add(m);
    }
    const glow = new THREE.Sprite(this._glow(o.color));
    glow.scale.setScalar(w.size * 2.6);
    mesh.add(glow);
    mesh.position.copy(o.pos);
    this.group.add(mesh);
    const charge = o.charge ?? 1;
    const p = {
      owner: o.owner,
      team: o.team,
      weapon: o.weapon,
      w,
      pos: o.pos.clone(),
      prev: o.pos.clone(),
      vel: o.vel.clone(),
      color: o.color,
      charge,
      life: 0,
      maxLife: w.kind === 'charger' ? (w.rangeMin + (w.rangeMax - w.rangeMin) * charge) / w.speed : w.life,
      damage: w.kind === 'charger' ? w.damage + w.chargeDamage * charge : w.damage,
      stuck: null,
      fuseT: 0,
      mesh,
      alive: true,
      trailT: 0,
      dripT: 0,
      travelled: 0,
      lineAcc: 0,
    };
    this.list.push(p);
    return p;
  }

  update(dt) {
    const arena = this.game.arena;
    const bodies = this.game.combatants;
    for (const p of this.list) {
      if (!p.alive) continue;
      const w = p.w;
      p.life += dt;
      if (p.stuck) {
        // a bomb sitting on a planet: ride along with it, tick its fuse
        p.pos.copy(p.stuck.local).add(p.stuck.planet.center);
        p.fuseT += dt;
        p.mesh.position.copy(p.pos);
        const blink = Math.sin(p.fuseT * 30) > 0 ? 1.3 : 0.9;
        p.mesh.scale.setScalar(blink);
        if (p.fuseT >= w.fuse) this._explode(p, p.pos.clone(), p.stuck.normal.clone());
        continue;
      }
      arena.gravityAt(p.pos, _g);
      p.vel.addScaledVector(_g.acc, w.gravity * dt);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      const segLen = p.prev.distanceTo(p.pos);
      p.travelled += segLen;

      // ---- hit enemy combatants (team-mates are ignored)
      let hitBody = null, hitT = 2;
      if (w.kind !== 'bomb' || p.life > 0.05) {
        for (const c of bodies) {
          if (!c.alive || c.team === p.team) continue;
          const t = segSphere(p.prev, p.pos, c.renderPos, c.body.radius + w.radius + 0.1);
          if (t >= 0 && t < hitT) { hitT = t; hitBody = c; }
        }
      }
      // ---- hit world
      let worldHit = null;
      if (segLen > 1e-5) {
        _n.subVectors(p.pos, p.prev).multiplyScalar(1 / segLen);
        const h = arena.raycast(p.prev, _n, segLen + w.radius);
        if (h) {
          const t = Math.min(1, h.t / segLen);
          if (t < hitT) { worldHit = h; hitBody = null; hitT = t; }
        }
      }

      // charger paints a line on the ground under its path
      if (w.kind === 'charger') this._paintLine(p, _g, segLen);
      else if (w.drip && p.life > 0.05) this._drip(p, _g, dt);

      if (hitBody) {
        p.pos.lerpVectors(p.prev, p.pos, hitT);
        this._impactBody(p, hitBody);
      } else if (worldHit) {
        p.pos.copy(worldHit.point).addScaledVector(worldHit.normal, 0.03);
        this._impactWorld(p, worldHit);
      } else if (w.fuse && w.kind === 'special' && p.life > w.fuse) {
        this._makeWell(p, p.pos.clone());
      } else if (p.life > p.maxLife && w.kind === 'blaster') {
        this._explode(p, p.pos.clone(), _n.copy(p.vel).normalize().negate().clone());
      } else if (p.life > p.maxLife) {
        if (w.kind === 'charger') {
          // the end of a charged shot still splashes where it would fall
          this._paintBelow(p.pos, p, w.paint * 0.8);
        }
        p.alive = false;
      }

      if (p.alive) {
        p.mesh.position.copy(p.pos);
        if (w.kind === 'charger' || w.kind === 'shooter') p.mesh.lookAt(_v.copy(p.pos).add(p.vel));
        p.trailT -= dt;
        if (p.trailT <= 0) {
          p.trailT = 0.02;
          this.fx.trail(p.pos, p.color, w.size * (w.kind === 'charger' ? 1.3 : 0.9), w.kind === 'charger' ? 0.35 : 0.16);
        }
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.alive) {
        this.group.remove(p.mesh);
        this.list.splice(i, 1);
      }
    }
    this._updateWells(dt);
  }

  /** Ground point below a world position (toward its gravity source), or null if too high. */
  _groundBelow(pos, maxH) {
    const g = this.game.arena.gravityAt(pos, _g);
    const src = g.source;
    if (!src || !src.surfaceRadius) return null;
    _v.subVectors(pos, src.center);
    const d = _v.length();
    _v.multiplyScalar(1 / d);
    const R = src.surfaceRadius(_v);
    if (d - R > maxH) return null;
    return { point: src.center.clone().addScaledVector(_v, R), normal: _v.clone(), planet: src };
  }

  _paintBelow(pos, p, radius) {
    const gnd = this._groundBelow(pos, 3.2);
    if (!gnd) return;
    this.game.paintAt(gnd.point, radius, p.team, p.owner);
  }

  _paintLine(p, g, segLen) {
    p.lineAcc += segLen;
    while (p.lineAcc >= 1.1) {
      p.lineAcc -= 1.1;
      const back = p.lineAcc;
      _d.copy(p.pos).addScaledVector(p.vel, -back / Math.max(1e-3, p.vel.length()));
      this._paintBelow(_d, p, p.w.line * (0.7 + p.charge * 0.5));
    }
  }

  _drip(p, g, dt) {
    p.dripT -= dt;
    if (p.dripT > 0) return;
    p.dripT = 0.07;
    this._paintBelow(p.pos, p, p.w.drip);
  }

  _impactBody(p, c) {
    const w = p.w;
    const normal = _n.copy(p.vel).normalize().negate().clone();
    if (w.kind === 'bomb' || w.kind === 'blaster') { this._explode(p, p.pos.clone(), normal); return; }
    if (w.kind === 'special') { this._makeWell(p, p.pos.clone()); return; }
    p.alive = false;
    this.fx.splash(p.pos, normal, p.color, w.kind === 'charger' ? 22 : 10, 6, c.body.gravity.acc);
    this.game.onProjectileHit(p, c, p.damage, _v.copy(p.vel).normalize().clone());
    this._paintBelow(p.pos, p, w.paint * 0.8);
  }

  _impactWorld(p, h) {
    const w = p.w;
    if (h.kind === 'blackhole') { p.alive = false; this.fx.sparkle(p.pos, '#c08bff', 6, 3); return; }
    if (w.kind === 'bomb') {
      if (h.kind === 'planet' || h.kind === 'obstacle') {
        p.stuck = { planet: h.planet, local: p.pos.clone().sub(h.planet.center), normal: h.normal.clone() };
        p.vel.set(0, 0, 0);
        this.game.audio?.play('plop', { position: p.pos, volume: 0.8, pitch: 0.7 });
      } else {
        this._explode(p, p.pos.clone(), h.normal.clone());
      }
      return;
    }
    if (w.kind === 'special') { this._makeWell(p, p.pos.clone().addScaledVector(h.normal, 2)); return; }
    if (w.kind === 'blaster') { this._explode(p, p.pos.clone(), h.normal.clone()); return; }
    p.alive = false;
    const g = this.game.arena.gravityAt(p.pos, _g).acc.clone().multiplyScalar(0.5);
    this.fx.splash(p.pos, h.normal, p.color, w.kind === 'charger' ? 14 : 6, 4.5, g);
    if (h.kind === 'planet') this.game.paintAt(p.pos, w.paint * (w.kind === 'charger' ? 0.6 + p.charge * 0.5 : 1), p.team, p.owner);
    else if (h.kind === 'obstacle') this._paintBelow(p.pos, p, w.paint);
    else if (h.kind === 'anchor') this.fx.sparkle(p.pos, p.color, 4, 2);
  }

  _explode(p, pos, normal) {
    p.alive = false;
    const w = p.w;
    const g = this.game.arena.gravityAt(pos, _g).acc.clone().multiplyScalar(0.4);
    this.fx.explosion(pos, normal, p.color, w.splash, g);
    this.game.paintAt(pos, w.paint, p.team, p.owner);
    this.game.onExplosion(p, pos, w.splash, w.damage, w.knock);
  }

  _makeWell(p, pos) {
    p.alive = false;
    const w = p.w;
    const well = {
      pos, radius: w.wellRadius, pull: w.wellPull, t: 0, dur: w.wellTime,
      owner: p.owner, team: p.team, color: p.color, active: true, dead: false, w,
    };
    const grp = new THREE.Group();
    grp.position.copy(pos);
    grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 })));
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { uTime: GLOBAL_UNIFORMS.uTime, uColor: { value: new THREE.Color(p.color) }, uK: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vP; uniform float uTime; uniform vec3 uColor; uniform float uK;
        void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
          float s = sin(a * 4.0 + r * 3.0 - uTime * 9.0) * 0.5 + 0.5;
          float band = smoothstep(0.7, 1.0, r) * (1.0 - smoothstep(2.0, 3.6, r));
          float k = band * (0.35 + 0.65 * s) * uK;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.3) * k * 2.2, k); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 3.6, 64, 2), ringMat);
    grp.add(ring);
    const ring2 = new THREE.Mesh(ring.geometry, ringMat);
    ring2.rotation.x = Math.PI / 2;
    grp.add(ring2);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide })
    );
    sphere.scale.setScalar(w.wellRadius);
    grp.add(sphere);
    Object.assign(well, { group: grp, ring, ring2, mat: ringMat });
    this.scene.add(grp);
    this.wells.push(well);
    this.game.arena.wells.push(well);
    this.game.audio?.play('gravityWell', { position: pos });
  }

  _updateWells(dt) {
    for (const well of this.wells) {
      well.t += dt;
      const k = Math.min(1, well.t / 0.3);
      well.mat.uniforms.uK.value = k;
      well.ring.rotation.z += dt * 2;
      well.ring2.rotation.y += dt * 1.5;
      well.group.scale.setScalar(0.4 + k * 0.6 + Math.sin(well.t * 20) * 0.03);
      this.fx.wellSwirl(well.pos, well.radius, well.color);
      if (well.t >= well.dur && !well.dead) {
        well.dead = true;
        well.active = false;
        this.scene.remove(well.group);
        this.fx.explosion(well.pos, new THREE.Vector3(0, 1, 0), well.color, well.w.splash);
        this.fx.sparkle(well.pos, '#ffffff', 24, 9);
        // paint everything in reach: around the well and on the nearest ground
        this.game.paintAt(well.pos, well.w.paint, well.team, well.owner);
        const gnd = this._groundBelow(well.pos, well.w.paint + 2);
        if (gnd) this.game.paintAt(gnd.point, well.w.paint, well.team, well.owner);
        this.game.onExplosion({ owner: well.owner, team: well.team, weapon: SPECIAL, w: well.w, color: well.color }, well.pos, well.w.splash, well.w.damage, well.w.knock);
      }
    }
    this.wells = this.wells.filter((w) => !w.dead);
  }

  clear() {
    for (const p of this.list) this.group.remove(p.mesh);
    this.list = [];
    for (const w of this.wells) { this.scene.remove(w.group); w.dead = true; }
    this.wells = [];
  }
}
