import * as THREE from 'three';
import { softDotTexture, bubbleTexture, inkPuffTexture, sparkleTexture } from '../util/textures.js';

const VERT = /* glsl */ `
attribute float aSize;
attribute vec4 aColor;
varying vec4 vColor;
uniform float uScale;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  gl_FragColor = vec4(vColor.rgb * t.rgb, t.a * vColor.a);
  if (gl_FragColor.a < 0.003) discard;
}`;

class Pool {
  constructor(max, map, blending, scene) {
    this.max = max;
    this.count = 0;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uMap: { value: map }, uScale: { value: 500 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    // sim arrays
    this.p = [];
    for (let i = 0; i < max; i++) {
      this.p.push({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,
        life: 0, max: 1, s0: 1, s1: 1, r: 1, g: 1, b: 1, a: 1, drag: 0, fadeIn: 0,
      });
    }
  }

  emit(o) {
    if (this.count >= this.max) return null;
    const q = this.p[this.count++];
    q.x = o.x; q.y = o.y; q.z = o.z;
    q.vx = o.vx || 0; q.vy = o.vy || 0; q.vz = o.vz || 0;
    q.ax = o.ax || 0; q.ay = o.ay || 0; q.az = o.az || 0;
    q.life = 0; q.max = o.life || 1;
    q.s0 = o.s0 ?? 0.3; q.s1 = o.s1 ?? q.s0;
    q.r = o.r ?? 1; q.g = o.g ?? 1; q.b = o.b ?? 1; q.a = o.a ?? 1;
    q.drag = o.drag || 0;
    q.fadeIn = o.fadeIn || 0;
    return q;
  }

  update(dt) {
    let n = 0;
    for (let i = 0; i < this.count; i++) {
      const q = this.p[i];
      q.life += dt;
      if (q.life >= q.max) continue;
      const dk = Math.exp(-q.drag * dt);
      q.vx = (q.vx + q.ax * dt) * dk;
      q.vy = (q.vy + q.ay * dt) * dk;
      q.vz = (q.vz + q.az * dt) * dk;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (n !== i) {
        const t = this.p[n];
        this.p[n] = q;
        this.p[i] = t;
      }
      const k = q.life / q.max;
      let alpha = q.a * (1 - k) * (1 - k * 0.3);
      if (q.fadeIn > 0 && q.life < q.fadeIn) alpha *= q.life / q.fadeIn;
      this.pos[n * 3] = q.x; this.pos[n * 3 + 1] = q.y; this.pos[n * 3 + 2] = q.z;
      this.col[n * 4] = q.r; this.col[n * 4 + 1] = q.g; this.col[n * 4 + 2] = q.b; this.col[n * 4 + 3] = alpha;
      this.size[n] = q.s0 + (q.s1 - q.s0) * k;
      n++;
    }
    this.count = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }

  clear() { this.count = 0; this.geo.setDrawRange(0, 0); }
}

function splatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.beginPath();
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 36 + rnd() * 18;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  for (let i = 0; i < 12; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 50 + rnd() * 12;
    g.beginPath();
    g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + rnd() * 6, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** Ink splats stuck to planet surfaces (instanced, shrink away after a while). */
class Splats {
  constructor(scene, max = 160) {
    this.max = max;
    const geo = new THREE.CircleGeometry(0.5, 16);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: splatTexture(),
      transparent: true,
      alphaTest: 0.4,
      roughness: 0.15,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.items = [];
    this.next = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  add(point, normal, color, size, planet) {
    const it = {
      local: planet ? point.clone().sub(planet.center) : point.clone(),
      normal: normal.clone(),
      planet,
      size,
      age: 0,
      rot: Math.random() * Math.PI * 2,
    };
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.items[i] = it;
    this._c.set(color);
    this.mesh.setColorAt(i, this._c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
  }

  update(dt) {
    const up = new THREE.Vector3(0, 1, 0);
    const tw = new THREE.Quaternion();
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it) continue;
      it.age += dt;
      const k = it.age < 0.12 ? it.age / 0.12 : it.age > 9 ? Math.max(0, 1 - (it.age - 9) / 2) : 1;
      this._p.copy(it.local);
      if (it.planet) this._p.add(it.planet.center);
      this._p.addScaledVector(it.normal, 0.05);
      this._q.setFromUnitVectors(up, it.normal);
      tw.setFromAxisAngle(up, it.rot);
      this._q.multiply(tw);
      const s = Math.max(0.0001, it.size * k);
      this._s.set(s, s, s);
      this._m.compose(this._p, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
      if (k <= 0) this.items[i] = null;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.items = [];
    this.mesh.count = 0;
    this.next = 0;
  }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.ink = new Pool(1400, softDotTexture(), THREE.NormalBlending, scene);
    this.mist = new Pool(260, inkPuffTexture(), THREE.NormalBlending, scene);
    this.glow = new Pool(900, softDotTexture(), THREE.AdditiveBlending, scene);
    this.bubbles = new Pool(500, bubbleTexture(), THREE.AdditiveBlending, scene);
    this.sparkles = new Pool(200, sparkleTexture(), THREE.AdditiveBlending, scene);
    this.splats = new Splats(scene);
    this.pools = [this.ink, this.mist, this.glow, this.bubbles, this.sparkles];
    this._c = new THREE.Color();
  }

  setScale(s) { for (const p of this.pools) p.uniforms.uScale.value = s; }

  update(dt) {
    for (const p of this.pools) p.update(dt);
    this.splats.update(dt);
  }

  clear() { for (const p of this.pools) p.clear(); this.splats.clear(); }

  /** Droplets spraying out of an impact. */
  splash(pos, normal, color, count = 12, speed = 7, grav = null) {
    const c = this._c.set(color);
    for (let i = 0; i < count; i++) {
      const rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      const vx = normal.x * speed * (0.4 + Math.random()) + rx * speed * 0.6;
      const vy = normal.y * speed * (0.4 + Math.random()) + ry * speed * 0.6;
      const vz = normal.z * speed * (0.4 + Math.random()) + rz * speed * 0.6;
      this.ink.emit({
        x: pos.x, y: pos.y, z: pos.z, vx, vy, vz,
        ax: grav ? grav.x : 0, ay: grav ? grav.y : 0, az: grav ? grav.z : 0,
        life: 0.35 + Math.random() * 0.4, s0: 0.16 + Math.random() * 0.12, s1: 0.05,
        r: c.r, g: c.g, b: c.b, a: 1, drag: 1.5,
      });
    }
    this.glow.emit({ x: pos.x, y: pos.y, z: pos.z, life: 0.18, s0: 1.2, s1: 2.2, r: c.r * 1.5, g: c.g * 1.5, b: c.b * 1.5, a: 0.8 });
  }

  /** Dark ink cloud (dash, death). */
  cloud(pos, dir, color, count = 10, spread = 1, size = 1.4) {
    const c = this._c.set(color).multiplyScalar(0.35);
    for (let i = 0; i < count; i++) {
      this.mist.emit({
        x: pos.x + (Math.random() - 0.5) * spread * 0.6,
        y: pos.y + (Math.random() - 0.5) * spread * 0.6,
        z: pos.z + (Math.random() - 0.5) * spread * 0.6,
        vx: dir.x * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2 * spread,
        vy: dir.y * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2 * spread,
        vz: dir.z * (2 + Math.random() * 4) + (Math.random() - 0.5) * 2 * spread,
        life: 0.9 + Math.random() * 0.9, s0: size * (0.6 + Math.random() * 0.5), s1: size * (2 + Math.random()),
        r: c.r, g: c.g, b: c.b, a: 0.85, drag: 2.5,
      });
    }
  }

  bubblesAt(pos, up, count = 6, spread = 0.5) {
    for (let i = 0; i < count; i++) {
      this.bubbles.emit({
        x: pos.x + (Math.random() - 0.5) * spread,
        y: pos.y + (Math.random() - 0.5) * spread,
        z: pos.z + (Math.random() - 0.5) * spread,
        vx: up.x * (1 + Math.random() * 2) + (Math.random() - 0.5),
        vy: up.y * (1 + Math.random() * 2) + (Math.random() - 0.5),
        vz: up.z * (1 + Math.random() * 2) + (Math.random() - 0.5),
        ax: up.x * 2, ay: up.y * 2, az: up.z * 2,
        life: 0.8 + Math.random() * 1.2, s0: 0.08 + Math.random() * 0.14, s1: 0.18,
        r: 0.8, g: 0.95, b: 1, a: 0.9, drag: 1.2,
      });
    }
  }

  sparkle(pos, color, count = 10, speed = 4) {
    const c = this._c.set(color);
    for (let i = 0; i < count; i++) {
      const rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      this.sparkles.emit({
        x: pos.x, y: pos.y, z: pos.z, vx: rx * speed, vy: ry * speed, vz: rz * speed,
        life: 0.5 + Math.random() * 0.5, s0: 0.5, s1: 0.1, r: c.r * 2, g: c.g * 2, b: c.b * 2, a: 1, drag: 3,
      });
    }
  }

  /** Short tracer glow left behind a projectile. */
  trail(pos, color, size = 0.35, life = 0.25) {
    const c = this._c.set(color);
    this.glow.emit({ x: pos.x, y: pos.y, z: pos.z, life, s0: size, s1: size * 0.3, r: c.r * 1.3, g: c.g * 1.3, b: c.b * 1.3, a: 0.7 });
  }

  /** Big ink explosion. */
  explosion(pos, normal, color, radius = 4, grav = null) {
    this.splash(pos, normal, color, 40, 12, grav);
    this.cloud(pos, normal, color, 18, radius * 0.6, 2.2);
    const c = this._c.set(color);
    this.glow.emit({ x: pos.x, y: pos.y, z: pos.z, life: 0.35, s0: radius * 1.2, s1: radius * 2.6, r: c.r * 2, g: c.g * 2, b: c.b * 2, a: 1 });
    this.bubblesAt(pos, normal, 14, radius * 0.5);
  }

  /** Particles spiralling into a gravity well. */
  wellSwirl(pos, radius, color) {
    const c = this._c.set(color);
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1);
      const r = radius * (0.6 + Math.random() * 0.4);
      const x = pos.x + Math.sin(b) * Math.cos(a) * r, y = pos.y + Math.cos(b) * r, z = pos.z + Math.sin(b) * Math.sin(a) * r;
      const k = 1.8;
      this.glow.emit({
        x, y, z,
        vx: (pos.x - x) * k + (pos.z - z) * 0.8, vy: (pos.y - y) * k, vz: (pos.z - z) * k - (pos.x - x) * 0.8,
        life: 0.55, s0: 0.25, s1: 0.05, r: c.r * 1.6, g: c.g * 1.6, b: c.b * 1.6, a: 0.9, fadeIn: 0.1,
      });
    }
  }
}
