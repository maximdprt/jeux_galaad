import * as THREE from 'three';
import { octopusSkinTexture, tentacleSkinTexture, nameTagCanvas, drawNameTag } from '../util/textures.js';
import { addRim } from '../render/shaderMods.js';
import { damp, makeTangent, clamp } from '../util/math.js';
import { WEAPON_MESH_BUILDERS } from './weaponMeshes.js';

const N_TENT = 8;
const N_PTS = 10;
const SEG = 0.105;
const RING = 7;
const UP = new THREE.Vector3(0, 1, 0);

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();

/**
 * Third-person octopus: wet mantle, big eyes with horizontal pupils, eight verlet tentacles
 * that trail, splay and "walk", and a blaster held in a front tentacle.
 */
export class OctopusModel {
  constructor(color = '#ff6b55', name = '') {
    this.color = color;
    this.root = new THREE.Group();
    this.root.name = 'octopus';
    this.body = new THREE.Group(); // oriented: +Y = up, -Z = facing
    this.root.add(this.body);

    // ---- mantle
    const mGeo = new THREE.SphereGeometry(0.42, 36, 26);
    mGeo.scale(1, 1.22, 1.08);
    const p = mGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      // lean the dome backward and pinch the bottom into a skirt
      const t = clamp((y + 0.1) / 0.6, 0, 1);
      p.setZ(i, p.getZ(i) + t * t * 0.2);
      if (y < -0.15) {
        const k = 1 + (-0.15 - y) * 1.2;
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    mGeo.computeVertexNormals();
    this.skinMat = addRim(
      new THREE.MeshPhysicalMaterial({
        map: octopusSkinTexture(color),
        roughness: 0.38,
        clearcoat: 0.7,
        clearcoatRoughness: 0.25,
        sheen: 0.6,
        sheenColor: new THREE.Color(color).offsetHSL(0.02, 0, 0.2),
        envMapIntensity: 0.8,
      }),
      new THREE.Color(color).offsetHSL(0.02, 0.1, 0.1),
      2.4,
      0.6
    );
    this.mantle = new THREE.Mesh(mGeo, this.skinMat);
    this.mantle.position.y = 0.18;
    this.mantle.castShadow = true;
    this.body.add(this.mantle);

    // ---- eyes
    this.eyes = [];
    const white = new THREE.MeshStandardMaterial({ color: 0xfffbf2, roughness: 0.2 });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050510 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.19, 0.12, -0.33);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 14), white);
      eye.add(ball);
      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.032, 0.02), pupilMat);
      pupil.position.z = -0.106;
      eye.add(pupil);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), glint);
      gl.position.set(s * -0.03, 0.04, -0.112);
      eye.add(gl);
      this.body.add(eye);
      this.eyes.push({ group: eye, pupil });
    }

    // ---- weapon in hand
    this.weapons = WEAPON_MESH_BUILDERS.map((b) => {
      const w = b(new THREE.Color(color));
      w.scale.setScalar(0.9);
      w.position.set(0.28, -0.08, -0.38);
      w.visible = false;
      w.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.body.add(w);
      return w;
    });
    this.weaponIndex = 0;
    this.weapons[0].visible = true;

    // ---- tentacles
    this.tentMat = addRim(
      new THREE.MeshPhysicalMaterial({
        map: tentacleSkinTexture(color),
        roughness: 0.42,
        clearcoat: 0.5,
        sheen: 0.4,
        sheenColor: new THREE.Color(color).offsetHSL(0.02, 0, 0.2),
        envMapIntensity: 0.8,
      }),
      new THREE.Color(color).offsetHSL(0.02, 0.1, 0.1),
      2.6,
      0.45
    );
    this._buildTentacles();

    // ---- name tag
    this.name = name;
    if (name) {
      this.tagCanvas = nameTagCanvas(name, color, 1);
      this.tagTex = new THREE.CanvasTexture(this.tagCanvas);
      this.tagTex.colorSpace = THREE.SRGBColorSpace;
      this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTex, transparent: true, depthWrite: false, depthTest: false, fog: false }));
      this.tag.scale.set(2.2, 0.62, 1);
      this.tag.renderOrder = 10;
      this.root.add(this.tag);
      this.tagHealth = 1;
    }

    // animation state
    this.upS = new THREE.Vector3(0, 1, 0);
    this.fwdS = new THREE.Vector3(0, 0, -1);
    this.squash = 1;
    this.squashV = 0;
    this.blinkT = 2 + Math.random() * 3;
    this.flash = 0;
    this.walkPhase = Math.random() * 10;
    this.deathT = -1;
    this.initialized = false;
    this.recoil = 0;
  }

  _buildTentacles() {
    const nVerts = N_TENT * N_PTS * RING;
    const pos = new Float32Array(nVerts * 3);
    const nor = new Float32Array(nVerts * 3);
    const uv = new Float32Array(nVerts * 2);
    const idx = [];
    for (let t = 0; t < N_TENT; t++) {
      for (let i = 0; i < N_PTS; i++) {
        for (let k = 0; k < RING; k++) {
          const vi = (t * N_PTS + i) * RING + k;
          uv[vi * 2] = i / (N_PTS - 1);
          uv[vi * 2 + 1] = k / RING;
          if (i < N_PTS - 1) {
            const a = vi, b = (t * N_PTS + i) * RING + ((k + 1) % RING);
            const c = a + RING, d = b + RING;
            idx.push(a, b, c, b, d, c);
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.tentGeo = geo;
    this.tentMesh = new THREE.Mesh(geo, this.tentMat);
    this.tentMesh.frustumCulled = false;
    this.tentMesh.castShadow = true;
    this.root.add(this.tentMesh); // world-space vertices: root stays at origin? no: root moves, so we write vertices relative to root

    // simulation state (world space)
    this.pts = [];
    this.prev = [];
    this.rootLocal = [];
    this.outLocal = [];
    for (let t = 0; t < N_TENT; t++) {
      const a = (t / N_TENT) * Math.PI * 2 + Math.PI / N_TENT;
      const out = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a));
      this.outLocal.push(out);
      this.rootLocal.push(new THREE.Vector3(out.x * 0.26, -0.12, out.z * 0.26));
      const arr = [], prv = [];
      for (let i = 0; i < N_PTS; i++) { arr.push(new THREE.Vector3()); prv.push(new THREE.Vector3()); }
      this.pts.push(arr);
      this.prev.push(prv);
    }
    this.frames = [];
    for (let i = 0; i < N_PTS; i++) this.frames.push({ n: new THREE.Vector3(), b: new THREE.Vector3() });
  }

  setWeapon(i) {
    if (i === this.weaponIndex) return;
    this.weapons[this.weaponIndex].visible = false;
    this.weaponIndex = i;
    this.weapons[i].visible = true;
  }

  setHealth(h) {
    if (!this.tag) return;
    const q = Math.round(h * 20) / 20;
    if (q !== this.tagHealth) {
      this.tagHealth = q;
      drawNameTag(this.tagCanvas, this.name, this.color, q);
      this.tagTex.needsUpdate = true;
    }
  }

  hit() { this.flash = 1; }
  fire() { this.recoil = 1; }
  land(impact) { this.squashV -= Math.min(4, impact * 0.25); }
  jump() { this.squashV += 2.2; }

  die() { this.deathT = 0; }
  revive() { this.deathT = -1; this.root.visible = true; this.root.scale.setScalar(1); this.initialized = false; }

  /**
   * @param pos world center of the body collider
   * @param up gravity up (unit)
   * @param look aim direction (unit, world)
   * @param state { grounded, speed, vel, ground (Planet|null), radius }
   */
  update(dt, pos, up, look, state) {
    if (this.deathT >= 0) {
      this.deathT += dt;
      const k = Math.max(0, 1 - this.deathT / 0.35);
      this.root.scale.setScalar(Math.max(0.001, k * (1 + Math.sin(this.deathT * 40) * 0.1)));
      if (k <= 0) this.root.visible = false;
      return;
    }
    this.root.position.copy(pos);
    // smooth orientation
    this.upS.lerp(up, damp(10, dt)).normalize();
    _fwd.copy(look);
    makeTangent(_fwd, this.upS);
    if (!this.initialized) this.fwdS.copy(_fwd);
    this.fwdS.lerp(_fwd, damp(14, dt));
    makeTangent(this.fwdS, this.upS);
    _right.crossVectors(this.fwdS, this.upS).normalize();
    // basis: x = right, y = up, z = -fwd
    _m.makeBasis(_right, this.upS, _c.copy(this.fwdS).negate());
    this.body.quaternion.setFromRotationMatrix(_m);

    // squash & stretch spring
    this.squashV += (1 - this.squash) * 160 * dt;
    this.squashV *= Math.exp(-11 * dt);
    this.squash += this.squashV * dt;
    const sq = clamp(this.squash, 0.7, 1.35);
    const speedK = clamp(state.speed / 10, 0, 1);
    const bob = state.grounded ? Math.sin(this.walkPhase * 2) * 0.04 * speedK : 0;
    this.mantle.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.mantle.position.y = 0.18 + bob + (sq - 1) * 0.2;
    // pitch the head a little toward the aim
    const pitch = Math.asin(clamp(look.dot(this.upS), -1, 1));
    this.mantle.rotation.x = -pitch * 0.35;
    this.eyes.forEach((e) => { e.group.rotation.x = pitch * 0.6; });
    const w = this.weapons[this.weaponIndex];
    w.rotation.x = pitch;
    this.recoil = Math.max(0, this.recoil - dt * 8);
    w.position.z = -0.38 + this.recoil * 0.08;

    // blink
    this.blinkT -= dt;
    let lid = 1;
    if (this.blinkT < 0) {
      lid = Math.abs(Math.sin((this.blinkT + 0.12) * Math.PI / 0.12)) * 0.9 + 0.1;
      if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 4;
    }
    for (const e of this.eyes) e.group.scale.set(1, lid, 1);

    // hit flash
    this.flash = Math.max(0, this.flash - dt * 7);
    this.skinMat.userData.rim.uFlash.value.setScalar(this.flash * 0.8);
    this.tentMat.userData.rim.uFlash.value.setScalar(this.flash * 0.8);

    if (state.grounded) this.walkPhase += dt * (2 + state.speed * 1.4);
    this._simTentacles(dt, state);

    if (this.tag) this.tag.position.copy(this.upS).multiplyScalar(1.25);
    this.initialized = true;
  }

  _simTentacles(dt, state) {
    const rootW = new THREE.Vector3();
    const target = new THREE.Vector3();
    const upS = this.upS;
    const bq = this.body.quaternion;
    const center = this.root.position;
    const grounded = state.grounded;
    const speedK = clamp(state.speed / 10, 0, 1);
    const sub = Math.min(3, Math.max(1, Math.ceil(dt / (1 / 90))));
    const h = dt / sub;
    const grav = _b.copy(upS).multiplyScalar(-9 * h * h);
    // grip point for tentacle 0 (holds the weapon)
    const gripLocal = new THREE.Vector3(0.28, -0.12, -0.36);

    for (let s = 0; s < sub; s++) {
      for (let t = 0; t < N_TENT; t++) {
        const P = this.pts[t], Q = this.prev[t];
        rootW.copy(this.rootLocal[t]).applyQuaternion(bq).add(center);
        const out = _a.copy(this.outLocal[t]).applyQuaternion(bq);
        if (!this.initialized) {
          for (let i = 0; i < N_PTS; i++) {
            P[i].copy(rootW).addScaledVector(out, i * SEG * 0.8).addScaledVector(upS, -i * SEG * 0.5);
            Q[i].copy(P[i]);
          }
        }
        P[0].copy(rootW);
        Q[0].copy(rootW);
        const phase = this.walkPhase + (t % 2) * Math.PI;
        const lift = grounded ? Math.max(0, Math.sin(phase)) * 0.18 * speedK : 0;
        for (let i = 1; i < N_PTS; i++) {
          const p = P[i], q = Q[i];
          const vx = (p.x - q.x) * 0.985, vy = (p.y - q.y) * 0.985, vz = (p.z - q.z) * 0.985;
          q.copy(p);
          p.x += vx + grav.x; p.y += vy + grav.y; p.z += vz + grav.z;
          // rest pose attraction (local curve), stronger near the root
          const f = i / (N_PTS - 1);
          if (t === 0) {
            // reach toward the weapon grip
            target.copy(gripLocal).applyQuaternion(bq).add(center);
            target.lerp(rootW, 1 - f);
            target.addScaledVector(upS, Math.sin(f * Math.PI) * -0.05);
          } else if (grounded) {
            target.copy(rootW)
              .addScaledVector(out, f * 0.62 + Math.cos(phase) * 0.12 * speedK * f)
              .addScaledVector(upS, -f * 0.48 + lift * Math.sin(f * Math.PI) + Math.max(0, f - 0.8) * 0.4);
          } else {
            // airborne: splay like a parachute, tips curl
            target.copy(rootW)
              .addScaledVector(out, f * 0.55 + Math.sin(f * 3.2) * 0.1)
              .addScaledVector(upS, -f * 0.62 + f * f * 0.3);
          }
          const k = (t === 0 ? 0.5 : 0.22) * (1 - f * 0.65);
          p.lerp(target, k);
        }
        // distance constraints
        for (let it = 0; it < 2; it++) {
          for (let i = 1; i < N_PTS; i++) {
            const a = P[i - 1], b = P[i];
            _c.subVectors(b, a);
            const d = _c.length() || 1e-5;
            const diff = (d - SEG) / d;
            if (i === 1) b.addScaledVector(_c, -diff);
            else {
              a.addScaledVector(_c, diff * 0.5);
              b.addScaledVector(_c, -diff * 0.5);
            }
          }
        }
        // ground collision against the planet we stand on
        const gp = state.ground;
        if (gp) {
          for (let i = 2; i < N_PTS; i++) {
            _c.subVectors(P[i], gp.center);
            const d = _c.length();
            _c.multiplyScalar(1 / d);
            const R = gp.surfaceRadius(_c) + 0.035;
            if (d < R) P[i].copy(gp.center).addScaledVector(_c, R);
          }
        }
      }
    }
    this._writeTentacleMesh();
  }

  _writeTentacleMesh() {
    const pos = this.tentGeo.attributes.position.array;
    const nor = this.tentGeo.attributes.normal.array;
    const center = this.root.position;
    const tangent = new THREE.Vector3();
    const n = new THREE.Vector3();
    const b = new THREE.Vector3();
    const v = new THREE.Vector3();
    // inverse root rotation is identity (root has no rotation), root scale may shrink on death
    const inv = 1 / (this.root.scale.x || 1);
    for (let t = 0; t < N_TENT; t++) {
      const P = this.pts[t];
      // initial normal: outward from body center (so suckers face down/in)
      n.subVectors(P[1], center);
      for (let i = 0; i < N_PTS; i++) {
        if (i === 0) tangent.subVectors(P[1], P[0]);
        else if (i === N_PTS - 1) tangent.subVectors(P[i], P[i - 1]);
        else tangent.subVectors(P[i + 1], P[i - 1]);
        tangent.normalize();
        // parallel transport of n
        n.addScaledVector(tangent, -n.dot(tangent));
        if (n.lengthSq() < 1e-8) n.copy(this.upS);
        n.normalize();
        b.crossVectors(tangent, n).normalize();
        const f = i / (N_PTS - 1);
        const rad = 0.085 * (1 - f * 0.82) + 0.012;
        for (let k = 0; k < RING; k++) {
          const ang = (k / RING) * Math.PI * 2;
          const cs = Math.cos(ang), sn = Math.sin(ang);
          v.copy(n).multiplyScalar(cs).addScaledVector(b, sn);
          const vi = ((t * N_PTS + i) * RING + k) * 3;
          pos[vi] = (P[i].x - center.x) * inv + v.x * rad;
          pos[vi + 1] = (P[i].y - center.y) * inv + v.y * rad;
          pos[vi + 2] = (P[i].z - center.z) * inv + v.z * rad;
          nor[vi] = v.x; nor[vi + 1] = v.y; nor[vi + 2] = v.z;
        }
      }
    }
    this.tentGeo.attributes.position.needsUpdate = true;
    this.tentGeo.attributes.normal.needsUpdate = true;
    this.tentGeo.computeBoundingSphere();
  }

  dispose() {
    this.root.parent?.remove(this.root);
    this.tentGeo.dispose();
    this.mantle.geometry.dispose();
    this.skinMat.dispose();
    this.tentMat.dispose();
    if (this.tagTex) this.tagTex.dispose();
  }
}
