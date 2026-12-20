import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNoise3, fbm3, mulberry32, randomDir, clamp } from '../util/math.js';
import { addCaustics } from '../render/shaderMods.js';
import { decorGeometries, decorMaterials, THEME_DECOR, THEME_GROUND } from './decor.js';
import { TUNE } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class Planet {
  /**
   * @param {object} def { pos, r, g?, field?, theme, orbit?, boulders?, decor? }
   * @param {number} index
   * @param {number} seed
   */
  constructor(def, index, seed = 1) {
    this.def = def;
    this.index = index;
    this.r = def.r;
    this.g = def.g ?? TUNE.defaultGravity;
    this.fieldR = def.field ?? this.r + 9;
    this.theme = def.theme || 'sand';
    this.seed = seed * 131 + index * 17 + 3;
    this.noise = makeNoise3(this.seed);
    this.amp = def.flat ? 0 : Math.min(0.32, this.r * 0.026);
    this.freq = 1.5;
    this.center = new THREE.Vector3().fromArray(def.pos || [0, 0, 0]);
    this.prevCenter = this.center.clone();
    this.vel = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.name = `planet-${index}`;
    this.group.position.copy(this.center);
    this.obstacles = []; // { local: Vector3, r }
    this.anchors = []; // { local: Vector3 }

    if (def.orbit) {
      const o = def.orbit;
      this.orbit = {
        center: new THREE.Vector3().fromArray(o.center || [0, 0, 0]),
        radius: o.radius,
        speed: o.speed,
        phase: o.phase || 0,
      };
      const axis = new THREE.Vector3().fromArray(o.axis || [0, 1, 0]).normalize();
      const a = new THREE.Vector3(1, 0, 0);
      if (Math.abs(axis.dot(a)) > 0.9) a.set(0, 0, 1);
      a.addScaledVector(axis, -a.dot(axis)).normalize();
      const b = new THREE.Vector3().crossVectors(axis, a);
      this.orbit.a = a;
      this.orbit.b = b;
      this.update(0, 0);
      this.prevCenter.copy(this.center);
      this.vel.set(0, 0, 0);
    }
  }

  surfaceHeight(dir) {
    if (this.amp === 0) return 0;
    const f = this.freq;
    const n = fbm3(this.noise, dir.x * f + 5.1, dir.y * f, dir.z * f, 3);
    return n * this.amp;
  }

  surfaceRadius(dir) {
    return this.r + this.surfaceHeight(dir);
  }

  /** World-space surface point in direction `dir` (unit, world) + lift along normal. */
  surfacePoint(dir, out = new THREE.Vector3(), lift = 0) {
    return out.copy(dir).multiplyScalar(this.surfaceRadius(dir) + lift).add(this.center);
  }

  update(t, dt) {
    this.prevCenter.copy(this.center);
    if (this.orbit) {
      const o = this.orbit;
      const th = o.phase + o.speed * t;
      this.center
        .copy(o.center)
        .addScaledVector(o.a, Math.cos(th) * o.radius)
        .addScaledVector(o.b, Math.sin(th) * o.radius);
      if (dt > 0) this.vel.subVectors(this.center, this.prevCenter).multiplyScalar(1 / dt);
      this.group.position.copy(this.center);
    }
  }

  /* ------------------------------------------------------------ mesh */

  build(protectedPoints = []) {
    // vertex spacing ≈ 0.36 u so painted ink has a crisp enough edge
    const area = 4 * Math.PI * this.r * this.r;
    const detail = clamp(Math.round(Math.sqrt(area / 0.13 / 10)) - 1, 8, 46);
    let geo = new THREE.IcosahedronGeometry(1, detail);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo = mergeVertices(geo);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const pal = THEME_GROUND[this.theme] || THEME_GROUND.sand;
    const ca = new THREE.Color(pal.a), cb = new THREE.Color(pal.b), cc = new THREE.Color(pal.c), cd = new THREE.Color(pal.d);
    const d = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      const h = this.surfaceHeight(d);
      pos.setXYZ(i, d.x * (this.r + h), d.y * (this.r + h), d.z * (this.r + h));
      const n2 = this.noise(d.x * 3.1 + 11, d.y * 3.1, d.z * 3.1);
      const n3 = this.noise(d.x * 6.3, d.y * 6.3 + 7, d.z * 6.3);
      _c.copy(ca).lerp(cb, clamp(n2 * 0.7 + 0.5, 0, 1));
      if (n3 > 0.35) _c.lerp(cc, clamp((n3 - 0.35) * 2.5, 0, 0.85));
      if (this.amp > 0) _c.lerp(cd, clamp(-h / this.amp, 0, 1) * 0.6);
      colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = addCaustics(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: this.theme === 'crystal' ? 0.35 : 0.92,
        metalness: 0,
        envMapIntensity: 0.6,
      }),
      1
    );
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.name = 'planet-surface';
    this.group.add(this.mesh);

    this._buildBoulders(protectedPoints);
    if (this.def.decor !== false) this._buildDecor(protectedPoints);
    return this.group;
  }

  /** Protected points are world positions (at build time) to keep clear of decoration. */
  _isClear(dir, protectedPoints, minDist) {
    const p = this.surfacePoint(dir, _v);
    for (const q of protectedPoints) {
      if (p.distanceToSquared(q) < minDist * minDist) return false;
    }
    for (const o of this.obstacles) {
      _s.copy(o.local).add(this.center);
      if (p.distanceTo(_s) < o.r + minDist * 0.6) return false;
    }
    return true;
  }

  _buildBoulders(protectedPoints) {
    const rnd = mulberry32(this.seed + 99);
    const count = this.def.boulders ?? Math.round(this.r * 0.55);
    if (count <= 0) return;
    const geos = decorGeometries();
    const pal = THEME_GROUND[this.theme] || THEME_GROUND.sand;
    const mat = addCaustics(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }), 1);
    const inst = new THREE.InstancedMesh(geos.rock[0], mat, count);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dir = new THREE.Vector3();
    let placed = 0;
    for (let tries = 0; tries < count * 12 && placed < count; tries++) {
      randomDir(rnd, dir);
      if (!this._isClear(dir, protectedPoints, 3.2)) continue;
      const br = 0.9 + rnd() * Math.min(1.9, this.r * 0.14);
      const base = this.surfacePoint(dir, new THREE.Vector3(), -0.15).sub(this.center);
      _q.setFromUnitVectors(UP, dir);
      const twist = new THREE.Quaternion().setFromAxisAngle(UP, rnd() * Math.PI * 2);
      _q.multiply(twist);
      _s.set(br * 2, br * 2 * (0.8 + rnd() * 0.5), br * 2);
      _m.compose(base, _q, _s);
      inst.setMatrixAt(placed, _m);
      _c.set(rnd() < 0.5 ? pal.d : pal.b).multiplyScalar(1.15);
      inst.setColorAt(placed, _c);
      // collider: sphere slightly smaller than the visual rock, centered up the normal
      const local = base.clone().addScaledVector(dir, br * 0.42);
      this.obstacles.push({ local, r: br * 0.82 });
      placed++;
    }
    inst.count = placed;
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.group.add(inst);
  }

  _buildDecor(protectedPoints) {
    const recipes = THEME_DECOR[this.theme] || THEME_DECOR.sand;
    const geos = decorGeometries();
    const mats = decorMaterials();
    const area = 4 * Math.PI * this.r * this.r;
    const rnd = mulberry32(this.seed + 7);
    const dir = new THREE.Vector3();
    for (const [kind, density, palette] of recipes) {
      const n = Math.round((area / 100) * density * (this.def.decorScale ?? 1));
      if (n <= 0) continue;
      const variants = kind === 'mushroom' ? [geos.stem] : Array.isArray(geos[kind]) ? geos[kind] : [geos[kind]];
      const perVariant = Math.ceil(n / variants.length);
      variants.forEach((g, vi) => {
        const inst = new THREE.InstancedMesh(g, mats[kind === 'mushroom' ? 'stem' : kind], perVariant);
        const caps = kind === 'mushroom' ? new THREE.InstancedMesh(geos.cap, mats.cap, perVariant) : null;
        let k = 0;
        for (let tries = 0; tries < perVariant * 6 && k < perVariant; tries++) {
          randomDir(rnd, dir);
          if (!this._isClear(dir, protectedPoints, kind === 'grass' || kind === 'star' ? 0.9 : 1.6)) continue;
          const base = this.surfacePoint(dir, new THREE.Vector3(), -0.03).sub(this.center);
          _q.setFromUnitVectors(UP, dir);
          const twist = new THREE.Quaternion().setFromAxisAngle(UP, rnd() * Math.PI * 2);
          _q.multiply(twist);
          let sc = 0.8 + rnd() * 0.7;
          if (kind === 'kelp') sc = 0.7 + rnd() * 0.9;
          if (kind === 'coral') sc = 0.8 + rnd() * 1.1;
          if (kind === 'rock') sc = 0.6 + rnd() * 1.2;
          _s.set(sc, sc, sc);
          _m.compose(base, _q, _s);
          inst.setMatrixAt(k, _m);
          _c.set(palette[Math.floor(rnd() * palette.length)]);
          inst.setColorAt(k, _c);
          if (caps) {
            caps.setMatrixAt(k, _m);
            _c.setHSL(0.48 + rnd() * 0.12, 0.9, 0.6);
            caps.setColorAt(k, _c);
          }
          k++;
        }
        inst.count = k;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = kind === 'coral' || kind === 'kelp' || kind === 'rock';
        inst.receiveShadow = kind !== 'kelp';
        this.group.add(inst);
        if (caps) {
          caps.count = k;
          caps.instanceMatrix.needsUpdate = true;
          if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
          caps.computeBoundingSphere();
          this.group.add(caps);
        }
      });
    }
  }
}
