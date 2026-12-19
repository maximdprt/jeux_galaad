import * as THREE from 'three';
import { softDotTexture } from '../util/textures.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';

export const WEAPONS = [
  {
    id: 'squirt', name: 'Gicleur', key: '1',
    speed: 80, gravity: 0.3, damage: 9, interval: 0.1, mag: 32, reload: 1.4,
    spread: 0.014, radius: 0.13, life: 2.2, size: 0.22, recoil: 0.012, shake: 0.05,
    sound: 'shootSquirt', auto: true,
  },
  {
    id: 'bomb', name: "Bombe d'encre", key: '2',
    speed: 31, gravity: 1.0, damage: 70, splash: 4.4, interval: 0.75, mag: 4, reload: 1.8,
    spread: 0.0, radius: 0.28, life: 3.2, bounces: 1, fuse: 2.4, size: 0.55, recoil: 0.06, shake: 0.25,
    knock: 17, selfScale: 0.45, sound: 'shootBomb', auto: true,
  },
  {
    id: 'harpoon', name: 'Harpon', key: '3',
    speed: 200, gravity: 0.04, damage: 70, interval: 1.1, mag: 5, reload: 2.0,
    spread: 0.0, radius: 0.12, life: 1.6, size: 0.25, recoil: 0.05, shake: 0.18,
    sound: 'shootHarpoon', auto: false,
  },
  {
    id: 'well', name: 'Trou noir de poche', key: 'Q',
    speed: 26, gravity: 1.0, radius: 0.3, life: 1.0, fuse: 0.85, size: 0.5,
    cooldown: 14, wellRadius: 9.5, wellPull: 48, wellTime: 3, implodeDamage: 55, implodeRadius: 4.8,
    implodeKnock: 15, ability: true, sound: 'shootBomb',
  },
];
export const ABILITY = 3;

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

/**
 * Projectiles physically simulated in the arena's gravity (planets, black hole, wells).
 * Every client simulates every projectile; damage is only applied by the authority of the
 * victim (see Game.canDamage).
 */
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
    this.harpoonGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.3, 6);
    this.harpoonGeo.rotateX(Math.PI / 2);
    this.mats = new Map();
    this.glowMat = new Map();
  }

  _mat(color) {
    if (!this.mats.has(color)) {
      this.mats.set(color, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.2 }));
    }
    return this.mats.get(color);
  }
  _glow(color) {
    if (!this.glowMat.has(color)) {
      this.glowMat.set(color, new THREE.SpriteMaterial({ map: softDotTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    }
    return this.glowMat.get(color);
  }

  /**
   * @param o { owner, weapon, pos, vel, color, local (bool: shot by this client's local player) }
   */
  spawn(o) {
    const w = WEAPONS[o.weapon];
    const mesh = new THREE.Group();
    if (w.id === 'harpoon') {
      const m = new THREE.Mesh(this.harpoonGeo, this._mat(o.color));
      mesh.add(m);
    } else {
      const m = new THREE.Mesh(this.geo, this._mat(o.color));
      m.scale.setScalar(w.radius * (w.id === 'squirt' ? 1.1 : 1));
      mesh.add(m);
    }
    const glow = new THREE.Sprite(this._glow(o.color));
    glow.scale.setScalar(w.size * 3.2);
    mesh.add(glow);
    mesh.position.copy(o.pos);
    this.group.add(mesh);
    const p = {
      owner: o.owner,
      weapon: o.weapon,
      w,
      pos: o.pos.clone(),
      prev: o.pos.clone(),
      vel: o.vel.clone(),
      color: o.color,
      life: 0,
      bounces: 0,
      mesh,
      local: !!o.local,
      alive: true,
      trailT: 0,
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
      arena.gravityAt(p.pos, _g);
      p.vel.addScaledVector(_g.acc, w.gravity * dt);
      p.prev.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);

      // ---- hit combatants
      let hitBody = null, hitT = 2;
      for (const c of bodies) {
        if (!c.alive) continue;
        if (c.id === p.owner && p.life < 0.25) continue;
        if (c.id === p.owner && w.id !== 'bomb') continue;
        const t = segSphere(p.prev, p.pos, c.renderPos, c.body.radius + w.radius + 0.08);
        if (t >= 0 && t < hitT) { hitT = t; hitBody = c; }
      }
      // ---- hit world
      const segLen = p.prev.distanceTo(p.pos);
      let worldHit = null;
      if (segLen > 1e-5) {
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
        p.pos.copy(worldHit.point).addScaledVector(worldHit.normal, 0.02);
        this._impactWorld(p, worldHit);
      } else if (w.fuse && p.life > w.fuse) {
        if (w.id === 'well') this._makeWell(p, p.pos.clone());
        else this._explode(p, p.pos.clone(), _n.copy(p.vel).normalize().negate());
      } else if (p.life > w.life) {
        p.alive = false;
      }

      if (p.alive) {
        p.mesh.position.copy(p.pos);
        if (w.id === 'harpoon') p.mesh.lookAt(_v.copy(p.pos).add(p.vel));
        p.trailT -= dt;
        if (p.trailT <= 0) {
          p.trailT = w.id === 'squirt' ? 0.016 : 0.02;
          this.fx.trail(p.pos, p.color, w.size * (w.id === 'harpoon' ? 1.4 : 1), w.id === 'harpoon' ? 0.4 : 0.22);
        }
      }
    }
    // cleanup
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      if (!p.alive) {
        this.group.remove(p.mesh);
        this.list.splice(i, 1);
      }
    }
    this._updateWells(dt);
  }

  _impactBody(p, c) {
    const w = p.w;
    const normal = _n.copy(p.vel).normalize().negate().clone();
    if (w.id === 'bomb') { this._explode(p, p.pos.clone(), normal); return; }
    if (w.id === 'well') { this._makeWell(p, p.pos.clone()); return; }
    p.alive = false;
    this.fx.splash(p.pos, normal, p.color, w.id === 'harpoon' ? 22 : 9, w.id === 'harpoon' ? 10 : 6, c.body.gravity.acc);
    this.game.onProjectileHit(p, c, w.damage, _v.copy(p.vel).normalize().clone());
  }

  _impactWorld(p, h) {
    const w = p.w;
    if (h.kind === 'blackhole') { p.alive = false; this.fx.sparkle(p.pos, '#c08bff', 6, 3); return; }
    if (w.id === 'bomb') {
      if (p.bounces < (w.bounces || 0) && p.life < w.fuse - 0.15) {
        p.bounces++;
        const vn = p.vel.dot(h.normal);
        p.vel.addScaledVector(h.normal, -vn * 1.55).multiplyScalar(0.62);
        this.game.audio?.play('plop', { position: p.pos, volume: 0.6, pitch: 0.6 });
        return;
      }
      this._explode(p, p.pos.clone(), h.normal.clone());
      return;
    }
    if (w.id === 'well') { this._makeWell(p, p.pos.clone().addScaledVector(h.normal, 1.6)); return; }
    p.alive = false;
    const g = this.game.arena.gravityAt(p.pos, _g).acc.clone().multiplyScalar(0.5);
    this.fx.splash(p.pos, h.normal, p.color, w.id === 'harpoon' ? 16 : 6, 5, g);
    if (h.kind === 'planet' || h.kind === 'obstacle') {
      this.fx.splats.add(p.pos, h.normal, p.color, w.id === 'harpoon' ? 1.1 : 0.75 + Math.random() * 0.35, h.planet);
    }
    if (w.id === 'harpoon') this.game.audio?.play('plop', { position: p.pos, volume: 0.8, pitch: 0.8 });
  }

  _explode(p, pos, normal) {
    p.alive = false;
    const w = p.w;
    const g = this.game.arena.gravityAt(pos, _g).acc.clone().multiplyScalar(0.4);
    this.fx.explosion(pos, normal, p.color, w.splash, g);
    // splat the ground around
    const h = this.game.arena.raycast(pos.clone().addScaledVector(normal, 0.5), normal.clone().negate(), 2.5);
    if (h && (h.kind === 'planet' || h.kind === 'obstacle')) this.fx.splats.add(h.point, h.normal, p.color, 2.6, h.planet);
    this.game.onExplosion(p, pos, w.splash, w.damage, w.knock, w.selfScale);
  }

  _makeWell(p, pos) {
    p.alive = false;
    const w = p.w;
    const well = {
      pos,
      radius: w.wellRadius,
      pull: w.wellPull,
      t: 0,
      dur: w.wellTime,
      owner: p.owner,
      color: p.color,
      active: true,
      dead: false,
      w,
    };
    const grp = new THREE.Group();
    grp.position.copy(pos);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    grp.add(core);
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { uTime: GLOBAL_UNIFORMS.uTime, uColor: { value: new THREE.Color(p.color) }, uK: { value: 0 } },
      vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vP; uniform float uTime; uniform vec3 uColor; uniform float uK;
        void main(){ float r = length(vP); float a = atan(vP.y, vP.x);
          float s = sin(a * 4.0 + r * 3.0 - uTime * 9.0) * 0.5 + 0.5;
          float band = smoothstep(0.6, 0.9, r) * (1.0 - smoothstep(1.8, 3.2, r));
          float k = band * (0.35 + 0.65 * s) * uK;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.3) * k * 2.5, k); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 3.2, 64, 2), ringMat);
    grp.add(ring);
    const ring2 = new THREE.Mesh(ring.geometry, ringMat);
    ring2.rotation.x = Math.PI / 2;
    grp.add(ring2);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.MeshBasicMaterial({ color: p.color, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide })
    );
    sphere.scale.setScalar(w.wellRadius);
    grp.add(sphere);
    well.group = grp;
    well.ring = ring;
    well.ring2 = ring2;
    well.mat = ringMat;
    well.sphere = sphere;
    this.scene.add(grp);
    this.wells.push(well);
    this.game.arena.wells.push(well);
    this.game.audio?.play('gravityWell', { position: pos });
    this.game.onWellSpawn?.(well);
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
      // projectiles are pulled harder so they visibly orbit
      if (well.t >= well.dur && !well.dead) {
        well.dead = true;
        well.active = false;
        this.scene.remove(well.group);
        const n = new THREE.Vector3(0, 1, 0);
        this.fx.explosion(well.pos, n, well.color, well.w.implodeRadius);
        this.fx.sparkle(well.pos, '#ffffff', 24, 9);
        this.game.onExplosion(
          { owner: well.owner, weapon: ABILITY, w: well.w, color: well.color },
          well.pos,
          well.w.implodeRadius,
          well.w.implodeDamage,
          well.w.implodeKnock,
          0.4
        );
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
