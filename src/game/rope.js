import * as THREE from 'three';
import { tentacleSkinTexture } from '../util/textures.js';
import { addRim } from '../render/shaderMods.js';

const SEGS = 18;
const RADIAL = 6;
const _t = new THREE.Vector3();
const _n = new THREE.Vector3();
const _b = new THREE.Vector3();
const _v = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * The grapple tentacle drawn in the world: a tapered tube from a hand point to the hook point,
 * extending while shooting, wobbling while attached, snapping back on release.
 */
export class Rope {
  constructor(scene, color = '#ff6b55') {
    const n = (SEGS + 1) * RADIAL;
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const idx = [];
    for (let i = 0; i <= SEGS; i++) {
      for (let k = 0; k < RADIAL; k++) {
        const vi = i * RADIAL + k;
        uv[vi * 2] = i / SEGS;
        uv[vi * 2 + 1] = k / RADIAL;
        if (i < SEGS) {
          const a = vi, b = i * RADIAL + ((k + 1) % RADIAL);
          idx.push(a, b, a + RADIAL, b, b + RADIAL, a + RADIAL);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.geo = geo;
    const mat = addRim(
      new THREE.MeshPhysicalMaterial({ map: tentacleSkinTexture(color), roughness: 0.4, clearcoat: 0.6 }),
      new THREE.Color(color).offsetHSL(0.02, 0.1, 0.1),
      2.5,
      0.5
    );
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.ext = 0; // 0..1 extension
    this.time = 0;
    this.state = 'idle';
  }

  /**
   * @param from hand position (world)
   * @param to hook point (world)
   * @param state grapple state
   * @param up local up (for the wobble plane)
   */
  update(dt, from, to, state, up) {
    this.time += dt;
    if (state === 'shoot') this.ext = Math.min(1, this.ext + dt * 9);
    else if (state === 'attached') this.ext = 1;
    else this.ext = Math.max(0, this.ext - dt * 7);
    this.state = state;
    if (this.ext <= 0.001) { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const dir = _v.subVectors(to, from);
    const len = dir.length();
    if (len < 1e-3) { this.mesh.visible = false; return; }
    dir.multiplyScalar(1 / len);
    const side = _b.crossVectors(dir, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const lift = _n.crossVectors(side, dir).normalize();
    const reach = len * this.ext;
    const slack = state === 'attached' ? 0.05 : 0.35;
    const pts = [];
    for (let i = 0; i <= SEGS; i++) {
      const f = i / SEGS;
      const d = f * reach;
      const env = Math.sin(f * Math.PI);
      const wob = Math.sin(this.time * 30 - f * 12) * env * (state === 'attached' ? 0.04 : 0.18);
      const sag = env * slack * Math.min(1, len / 10);
      pts.push(new THREE.Vector3().copy(from).addScaledVector(dir, d).addScaledVector(side, wob).addScaledVector(lift, -sag));
    }
    // tube with parallel transport
    _n.copy(lift);
    for (let i = 0; i <= SEGS; i++) {
      if (i === 0) _t.subVectors(pts[1], pts[0]);
      else if (i === SEGS) _t.subVectors(pts[i], pts[i - 1]);
      else _t.subVectors(pts[i + 1], pts[i - 1]);
      _t.normalize();
      _n.addScaledVector(_t, -_n.dot(_t)).normalize();
      _b.crossVectors(_t, _n).normalize();
      const f = i / SEGS;
      const r = 0.09 * (1 - f * 0.75) + 0.015 + (i === SEGS ? 0.05 : 0);
      for (let k = 0; k < RADIAL; k++) {
        const a = (k / RADIAL) * Math.PI * 2;
        _p.copy(_n).multiplyScalar(Math.cos(a)).addScaledVector(_b, Math.sin(a));
        const vi = (i * RADIAL + k) * 3;
        this.pos[vi] = pts[i].x + _p.x * r;
        this.pos[vi + 1] = pts[i].y + _p.y * r;
        this.pos[vi + 2] = pts[i].z + _p.z * r;
        this.nor[vi] = _p.x; this.nor[vi + 1] = _p.y; this.nor[vi + 2] = _p.z;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.geo.dispose();
    this.mesh.material.dispose();
  }
}
