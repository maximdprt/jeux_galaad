import * as THREE from 'three';
import { enamelTexture } from '../util/textures.js';
const gunIds=[0,1,2,5,6,7,8,9,10];
import { WEAPON_MESH_BY_TYPE, fitInstruments, batchWeapon, isArsenal } from './weaponMeshes.js';
import { addRim } from '../render/shaderMods.js';
import { tentacleSkinTexture, softDotTexture, sparkleTexture } from '../util/textures.js';

/*
 * First-person viewmodel: the active ink blaster held by the player's right tentacle
 * (two spiral turns around the grip) and a free left tentacle (idle sway, grapple, reload).
 * Everything lives in its own scene / camera; the game renders it in a second pass.
 *
 * Spaces: camera at the origin looking down -Z. `root` (death drop) > `gun` (weapon rig, all the
 * springs) > weapon meshes. Both tentacle tubes are children of `root` and get their rings
 * rewritten every frame from a centre line (curve -> rings), so they follow the rig.
 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

// ---- layout (camera space, metres-ish) -------------------------------------------------------
const WEAPON_SCALE = 0.6;
const GUN_POS = new THREE.Vector3(0.25, -0.16, -0.47);
const GUN_ROT = new THREE.Vector3(0.03, 0.03, 0.0); // pitch, yaw, roll: muzzle converges on the crosshair
// per-weapon tweak of the rest pose (long harpoon sits a bit further back, fat bomber a bit lower)
const GUN_OFFSET = [
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0.005, -0.012, 0.02),
  new THREE.Vector3(-0.005, 0.0, 0.07),
];

// Grip helix, in weapon-local units: centre of the grip box, range along its (tilted) axis, half-width.
const GRIP_TILT = 0.25;
const GRIPS = [
  { cy: -0.1, cz: 0.02, h0: -0.105, h1: -0.012, r: 0.034 },
  { cy: -0.16, cz: 0.0, h0: -0.115, h1: 0.0, r: 0.04 },
  { cy: -0.12, cz: -0.02, h0: -0.1, h1: 0.012, r: 0.033 },
];
// Where the left tentacle "pours" ink during a reload (weapon-local).
const RELOAD_PT = [
  new THREE.Vector3(0, 0.235, -0.08),
  new THREE.Vector3(0, 0.06, -0.53),
  new THREE.Vector3(0, 0.14, -0.3),
];
const KICK = [
  { z: 0.034, rot: 0.05, y: 0.004, flash: 0.17, light: 2.2, life: 0.06 },
  { z: 0.085, rot: 0.15, y: 0.012, flash: 0.34, light: 4.0, life: 0.1 },
  { z: 0.13, rot: 0.21, y: 0.016, flash: 0.26, light: 3.2, life: 0.08 },
];

const HELIX_TURNS = 2.0;
const HELIX_PHI0 = -0.75;
const N_ARM = 14;
const N_HELIX = 34;
const N_LEFT = 30;
const RING = 10;
const SUCKER_V = 0.23; // centre of the sucker band of tentacleSkinTexture (canvas rows 0.68/0.86, flipped by flipY)

const R_BASE = new THREE.Vector3(0.5, -0.6, 0.06);
const L_IDLE = [
  new THREE.Vector3(-0.66, -0.66, -0.16),
  new THREE.Vector3(-0.53, -0.47, -0.4),
  new THREE.Vector3(-0.45, -0.345, -0.6),
  new THREE.Vector3(-0.39, -0.262, -0.72),
  new THREE.Vector3(-0.33, -0.238, -0.75),
  new THREE.Vector3(-0.305, -0.29, -0.715),
];
const GRAPPLE_FR = [0, 0.035, 0.1, 0.26, 0.56, 1];
const GRAPPLE_LEN = 7;

// spring slots
const SX = 0, SY = 1, LAND = 2, RZ = 3, RROT = 4, RYAW = 5, GR = 6, N_SPR = 7;

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _col = new THREE.Color();

/** A tube whose rings are rebuilt every frame around a centre line P[i] with radius R[i]. */
class TentacleTube {
  constructor(n, ring, material) {
    this.n = n;
    this.ring = ring;
    const row = ring + 1; // duplicated seam vertex so v wraps cleanly
    const pos = new Float32Array(n * row * 3);
    const nor = new Float32Array(n * row * 3);
    const uv = new Float32Array(n * row * 2);
    const idx = [];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < row; k++) {
        const vi = i * row + k;
        uv[vi * 2] = i / (n - 1);
        uv[vi * 2 + 1] = k / ring;
        if (i < n - 1 && k < ring) {
          const a = vi, b = vi + 1, c = vi + row, d = vi + row + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.norAttr = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(uv, 2);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('normal', this.norAttr);
    this.geo.setAttribute('uv', this.uvAttr);
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.P = [];
    this.T = [];
    this.B = []; // "back" of the tentacle (skin side); suckers face -B
    for (let i = 0; i < n; i++) {
      this.P.push(new THREE.Vector3());
      this.T.push(new THREE.Vector3(0, 0, -1));
      this.B.push(new THREE.Vector3(0, 1, 0));
    }
    this.R = new Float32Array(n);
    this.cs = new Float32Array(row);
    this.sn = new Float32Array(row);
    for (let k = 0; k < row; k++) {
      const a = TAU * (k / ring - SUCKER_V) + Math.PI * 1.5;
      this.cs[k] = Math.cos(a);
      this.sn[k] = Math.sin(a);
    }
  }

  /** Remap u so that texture detail follows arc position `f(i)` (0..1) instead of the ring index. */
  setU(fn) {
    const row = this.ring + 1;
    const uv = this.uvAttr.array;
    for (let i = 0; i < this.n; i++) {
      const u = fn(i);
      for (let k = 0; k < row; k++) uv[(i * row + k) * 2] = u;
    }
    this.uvAttr.needsUpdate = true;
  }

  computeTangents() {
    const P = this.P, T = this.T, n = this.n;
    for (let i = 0; i < n; i++) {
      const a = P[i > 0 ? i - 1 : 0], b = P[i < n - 1 ? i + 1 : n - 1];
      T[i].subVectors(b, a);
      const l = T[i].length();
      if (l > 1e-7) T[i].multiplyScalar(1 / l);
      else T[i].set(0, 0, -1);
    }
  }

  /** Parallel-transport B from ring `from` to ring `to` (either direction), adding `twist` rad per ring. */
  transport(from, to, twist) {
    const step = to > from ? 1 : -1;
    const B = this.B, T = this.T;
    const c = Math.cos(twist), s = Math.sin(twist);
    for (let i = from + step; i !== to + step; i += step) {
      const b = B[i], t = T[i];
      b.copy(B[i - step]);
      b.addScaledVector(t, -b.dot(t));
      if (b.lengthSq() < 1e-10) b.set(0, 1, 0).addScaledVector(t, -t.y);
      b.normalize();
      if (twist !== 0) {
        // rotate b around t
        const x = t.y * b.z - t.z * b.y, y = t.z * b.x - t.x * b.z, z = t.x * b.y - t.y * b.x;
        b.set(b.x * c + x * s, b.y * c + y * s, b.z * c + z * s);
      }
    }
  }

  write() {
    const pos = this.posAttr.array, nor = this.norAttr.array;
    const row = this.ring + 1;
    const cs = this.cs, sn = this.sn;
    let o = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.P[i], t = this.T[i], b = this.B[i];
      let bx = b.x, by = b.y, bz = b.z;
      const d = bx * t.x + by * t.y + bz * t.z;
      bx -= t.x * d; by -= t.y * d; bz -= t.z * d;
      let l = Math.sqrt(bx * bx + by * by + bz * bz);
      if (l < 1e-6) { bx = 0; by = 1; bz = 0; l = 1; }
      bx /= l; by /= l; bz /= l;
      // n = b x t
      const nx = by * t.z - bz * t.y, ny = bz * t.x - bx * t.z, nz = bx * t.y - by * t.x;
      const r = this.R[i];
      for (let k = 0; k < row; k++) {
        const c = cs[k], s = sn[k];
        const dx = nx * c + bx * s, dy = ny * c + by * s, dz = nz * c + bz * s;
        pos[o] = p.x + dx * r; pos[o + 1] = p.y + dy * r; pos[o + 2] = p.z + dz * r;
        nor[o] = dx; nor[o + 1] = dy; nor[o + 2] = dz;
        o += 3;
      }
    }
    this.posAttr.needsUpdate = true;
    this.norAttr.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
  }
}

function catmull(c, u, out) {
  const last = c.length - 1;
  let k = Math.floor(u);
  if (k >= last) k = last - 1;
  const t = u - k;
  const p0 = c[k > 0 ? k - 1 : 0], p1 = c[k], p2 = c[k + 1], p3 = c[k + 2 <= last ? k + 2 : last];
  const t2 = t * t, t3 = t2 * t;
  const a = -0.5 * t3 + t2 - 0.5 * t;
  const b = 1.5 * t3 - 2.5 * t2 + 1;
  const d = -1.5 * t3 + 2 * t2 + 0.5 * t;
  const e = 0.5 * t3 - 0.5 * t2;
  out.set(
    p0.x * a + p1.x * b + p2.x * d + p3.x * e,
    p0.y * a + p1.y * b + p2.y * d + p3.y * e,
    p0.z * a + p1.z * b + p2.z * d + p3.z * e
  );
  return out;
}

function toHexString(c) {
  return '#' + _col.set(c).getHexString();
}

export class Viewmodel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.01, 20);
    this.camera.position.set(0, 0, 0);
    this.aspect = 16 / 9;
    this.ax = 1;

    // ---- lights: cold abyss hemisphere, light warm key, cyan rim from behind
    this.hemi = new THREE.HemisphereLight(0x86e2ff, 0x16305c, 1.6);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xffe2bd, 2.2);
    this.key.position.set(-0.55, 1.5, 0.9);
    this.scene.add(this.key);
    this.rim = new THREE.DirectionalLight(0x4fe6ff, 2.1);
    this.rim.position.set(-1.0, 0.55, -1.4);
    this.scene.add(this.rim);
    // weak cool fill from the camera side so faces turned toward the player never go black
    this.fill = new THREE.DirectionalLight(0xa8e0ff, 0.85);
    this.fill.position.set(-0.3, 0.2, 1);
    this.scene.add(this.fill);
    this.scene.environmentIntensity = 0.75;

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.gun = new THREE.Group();
    this.root.add(this.gun);

    // ---- tentacles
    this.color = '#ff6b55';
    this.glowU = { uVmGlow: { value: 0 }, uVmGlowColor: { value: new THREE.Color(0x8ff4ff) } };
    this.tentMat = this._makeTentacleMaterial(this.color);
    this.right = new TentacleTube(N_ARM + N_HELIX, RING, this.tentMat);
    this.left = new TentacleTube(N_LEFT, RING, this.tentMat);
    // the arm takes the first 42 % of the skin, the coil the rest (suckers shrink toward the tip)
    this.right.setU((i) => (i < N_ARM ? (i / N_ARM) * 0.42 : 0.42 + ((i - N_ARM) / (N_HELIX - 1)) * 0.58));
    this.root.add(this.right.mesh, this.left.mesh);
    this.lc = [];
    for (let j = 0; j < 6; j++) this.lc.push(new THREE.Vector3());
    this.grDir = new THREE.Vector3(0, 0, -1);

    // ---- muzzle flash
    this.flash = new THREE.Group();
    this.flashGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDotTexture(), color: 0xffffff, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, depthTest: false, opacity: 0, fog: false,
    }));
    this.flashStar = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sparkleTexture(), color: 0xffffff, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, depthTest: false, opacity: 0, fog: false,
    }));
    this.flashGlow.renderOrder = 5;
    this.flashStar.renderOrder = 6;
    this.flashLight = new THREE.PointLight(0xffffff, 0, 1.6, 2);
    this.flash.add(this.flashGlow, this.flashStar, this.flashLight);
    this.flash.visible = false;
    this.gun.add(this.flash);

    // ---- state
    this.weapons = [];
    this.charge = 0;
    this.weaponIndex = 0; // requested
    this.shown = 0; // currently displayed
    this.sp = new Float32Array(N_SPR); // spring positions
    this.sv = new Float32Array(N_SPR); // spring velocities
    this.t = 0;
    this.bobPhase = 0;
    this.speedS = 0;
    this.deadK = 0;
    this.switchT = 1; // 0..1 progress, 1 = done
    this.reloadT = -1;
    this.reloadDur = 1;
    this.flashT = 0;
    this.flashLife = 0.07;
    this.flashSize = 0.2;
    this.flashPow = 2;
    this.inkPulse = 0;
    this.boltT = 1; // 0 hidden .. 1 seated
    this.boltDelay = 0;
    this.grState = 'idle';
    this.grT = 0;
    this.tremble = 0;
    this.glow = 0;

    this._buildWeapons();
    this.setAspect(this.aspect);
    this.update(0, null);
  }

  // ------------------------------------------------------------------------------------ setup
  _makeTentacleMaterial(color) {
    const mat = addRim(
      new THREE.MeshPhysicalMaterial({
        map: tentacleSkinTexture(color),
        roughness: .23,
        clearcoat: 0.85,
        clearcoatRoughness: .11,
        sheen: 0.5,
        sheenColor: new THREE.Color(color).offsetHSL(0.02, 0, 0.2),
        envMapIntensity: 1.0,
      }),
      new THREE.Color(color).offsetHSL(0.02, 0.1, 0.1),
      2.4,
      0.5
    );
    // faint bioluminescent suckers (driven by inkFrac)
    const rimCompile = mat.onBeforeCompile;
    const glowU = this.glowU;
    mat.onBeforeCompile = (shader, renderer) => {
      rimCompile(shader, renderer);
      shader.uniforms.uVmGlow = glowU.uVmGlow;
      shader.uniforms.uVmGlowColor = glowU.uVmGlowColor;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uVmGlow;\nuniform vec3 uVmGlowColor;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          #ifdef USE_MAP
          {
            float gv = 1.0 - fract(vMapUv.y);
            float band = smoothstep(0.58, 0.66, gv) * (1.0 - smoothstep(0.92, 0.99, gv));
            vec3 sc = sampledDiffuseColor.rgb;
            float sat = max(sc.r, max(sc.g, sc.b)) - min(sc.r, min(sc.g, sc.b));
            float cup = smoothstep(0.10, 0.32, sat);
            totalEmissiveRadiance += uVmGlowColor * band * (0.12 + cup) * uVmGlow;
          }
          #endif`
        );
    };
    mat.customProgramCacheKey = () => 'rim-vmglow';
    return mat;
  }

  _buildWeapons() {
    for (const w of this.weapons) {
      if(!w) continue;
      this.gun.remove(w.mesh);
      w.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const m of w.mats) m.dispose();
    }
    this.weapons = new Array(gunIds.length);
    this._ensureWeapon(this.shown);
    this._ensureWeapon(this.weaponIndex);
    this.weapons[this.shown].mesh.visible=true;

    const fc = _col.set(this.color).lerp(new THREE.Color(0xffffff), 0.35);
    this.flashGlow.material.color.copy(fc);
    this.flashLight.color.copy(fc);
    this.flashStar.material.color.set(0xffffff).lerp(fc, 0.3);
  }

  _ensureWeapon(slot) {
    if(this.weapons[slot]) return;
    const i=gunIds[slot], ink=new THREE.Color(this.color);
      const mesh = WEAPON_MESH_BY_TYPE[i](ink.clone(), this.skins?.[i] ?? 0, { fp: true });
      if(i<7 && !isArsenal(i))fitInstruments(mesh,i);
      batchWeapon(mesh);
      mesh.scale.setScalar(WEAPON_SCALE);
      // private, wetter copies of the shared materials (this scene has its own lights)
      const map = new Map();
      mesh.traverse((o) => {
        if (!o.isMesh) return;
        let m = map.get(o.material);
        if (!m) {
          const src = o.material;
          if (src.isMeshPhysicalMaterial) {
            m = src.clone();
            if (!src.transparent) {
              m.clearcoat = Math.max(src.clearcoat, 0.9);
              m.clearcoatRoughness = Math.min(src.clearcoatRoughness, 0.14);
            }
          } else if (src.isMeshStandardMaterial) {
            m = new THREE.MeshPhysicalMaterial({
              color: src.color, roughness: src.roughness, metalness: src.metalness,
              emissive:src.emissive,emissiveIntensity:src.emissiveIntensity,
              transparent:src.transparent,opacity:src.opacity,side:src.side,depthWrite:!src.transparent,
              clearcoat: 0.6, clearcoatRoughness: 0.2,
            });
            if (m.metalness > 0.6) m.metalness = 0.6; // brass keeps its warm tint under the blue IBL
          } else m = src.clone();
          // the hull is very dark navy: lift it a touch so the gun reads against deep water
          if (m.emissive && !m.transparent && m.emissiveIntensity * (m.emissive.r + m.emissive.g + m.emissive.b) < 0.01) m.color.offsetHSL(0, 0, 0.03);
          if(m.isMeshPhysicalMaterial && !m.transparent && !m.map && m.metalness>.12){
            m.map=enamelTexture();
            m.roughness=Math.min(.29,m.roughness);
            m.clearcoat=.95;
            m.clearcoatRoughness=.115;
          }
          m.envMapIntensity = 1.26;
          map.set(src, m);
        }
        o.material = m;
        o.castShadow = false;
        o.receiveShadow = false;
      });
      mesh.visible = false;
      this.gun.add(mesh);
      const ud = mesh.userData;
      const bolt = ud.bolt || null;
      this.weapons[slot]={
        mesh,
        mats: [...map.values()],
        muzzle: ud.muzzle,
        ink: ud.ink,
        inkY: ud.ink.position.y,
        inkScale: ud.ink.scale.clone(),
        inkR: ud.ink.geometry.parameters && ud.ink.geometry.parameters.radius ? ud.ink.geometry.parameters.radius : 0.08,
        bolt,
        boltZ: bolt ? bolt.map((b) => b.position.z) : null,
      };
  }

  setAspect(aspect) {
    this.aspect = aspect > 0 ? aspect : 16 / 9;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    // keep the gun inside the frame on narrow screens
    this.ax = clamp(this.aspect / (16 / 9), 0.5, 1.12);
  }

  setEnvironment(texture) {
    this.scene.environment = texture || null;
  }

  setColor(hex) {
    const c = toHexString(hex);
    if (c === this.color && this.weapons.length) return;
    this.color = c;
    this.tentMat.map = tentacleSkinTexture(c);
    this.tentMat.sheenColor.set(c).offsetHSL(0.02, 0, 0.2);
    this.tentMat.userData.rim.uRimColor.value.set(c).offsetHSL(0.02, 0.1, 0.1);
    this.tentMat.needsUpdate = true;
    this._buildWeapons();
  }

  /** Skin (0 A, 1 B, 2 C) de l'arme d'un type ; reconstruit seulement l'arme concernée. */
  setSkin(type, skin) {
    this.skins ??= {};
    skin |= 0;
    if ((this.skins[type] ?? 0) === skin) return;
    this.skins[type] = skin;
    const slot = gunIds.indexOf(type);
    const w = this.weapons[slot];
    if (!w) return;
    const vis = w.mesh.visible;
    this.gun.remove(w.mesh);
    w.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of w.mats) m.dispose();
    this.weapons[slot] = null;
    this._ensureWeapon(slot);
    this.weapons[slot].mesh.visible = vis;
  }

  // ---------------------------------------------------------------------------------- actions
  setWeapon(index) {
    index = gunIds.indexOf(index); if (index < 0) index = 0;
    if (index === this.weaponIndex) return;
    this._ensureWeapon(index);
    this.weaponIndex = index;
    // restart the lower/raise from wherever the gun currently is
    if (this.switchT >= 1) this.switchT = 0;
    else if (this.switchT > 0.5) this.switchT = 1 - this.switchT;
    this.reloadT = -1;
  }

  fire(index) {
    const i = index === undefined ? this.shown : clamp(index | 0, 0, this.weapons.length - 1);
    if (i !== this.shown) return; // mid-swap: nothing in hand to kick
    const k = KICK[i] || KICK[0];
    const sp = this.sp, sv = this.sv;
    sp[RZ] = Math.min(sp[RZ] + k.z, k.z * 1.7);
    sp[RROT] = Math.min(sp[RROT] + k.rot, k.rot * 1.6);
    sv[RZ] = k.z * 3;
    sv[RROT] = k.rot * 2;
    sv[RYAW] += (Math.random() - 0.5) * k.rot * 9;
    sv[LAND] -= k.y * 30;
    this.flashT = 1;
    this.flashLife = k.life;
    this.flashSize = k.flash;
    this.flashPow = k.light;
    this.flashStar.material.rotation = Math.random() * TAU;
    this.inkPulse = 1;
    const w = this.weapons[i];
    const ud = w.mesh.userData;
    let mz = w.muzzle;
    if (ud.dual) {
      // Dauphins : tirs alternés, chaque pistolet recule à son tour
      this.dualSide = 1 - (this.dualSide || 0);
      mz = ud.muzzles[this.dualSide];
      ud.parts[this.dualSide].position.z = 0.07;
    }
    if (ud.spin) this.spinV = Math.min(28, (this.spinV || 0) + 9);
    this.flash.position.copy(mz.position);
    if (mz.parent && mz.parent !== w.mesh) this.flash.position.add(mz.parent.position);
    this.flash.position.multiplyScalar(WEAPON_SCALE);
    this.flash.position.z -= 0.012;
    if (w.bolt) {
      this.boltT = 0;
      this.boltDelay = 0.42;
    }
  }

  reload(duration) {
    this.reloadDur = Math.max(0.15, duration || 1);
    this.reloadT = 0;
  }

  setGrapple(state) {
    if (state === this.grState) return;
    if (state === 'shoot') this.grT = 0;
    this.grState = state;
  }

  /** Optional: camera-space direction of the grapple anchor (default straight ahead). */
  setGrappleDir(x, y, z) {
    this.grDir.set(x, y, z);
    if (this.grDir.lengthSq() < 1e-8) this.grDir.set(0, 0, -1);
    this.grDir.normalize();
    if (this.grDir.z > -0.2) this.grDir.set(this.grDir.x, this.grDir.y, -0.2).normalize();
  }

  // ----------------------------------------------------------------------------------- update
  _spring(i, K, C, dt) {
    const sp = this.sp, sv = this.sv;
    sv[i] += (-K * sp[i] - C * sv[i]) * dt;
    sp[i] += sv[i] * dt;
  }

  update(dt, s) {
    const cw = this.weapons[this.shown], cud = cw && cw.mesh.userData;
    if (cud?.parts) for (const p of cud.parts) p.position.z *= Math.exp(-16 * dt);
    if (cud?.spin) {
      this.spinV = (this.spinV || 0) * Math.exp(-3 * dt);
      cud.spin.rotation.z += this.spinV * dt;
    }
    dt = dt > 0.05 ? 0.05 : dt > 0 ? dt : 0;
    const lookDX = s ? s.lookDX || 0 : 0;
    const lookDY = s ? s.lookDY || 0 : 0;
    const speed = s ? clamp(s.speed || 0, 0, 1) : 0;
    const grounded = s ? !!s.grounded : true;
    const landed = s ? s.landed || 0 : 0;
    const dead = s ? !!s.dead : false;
    const ammoFrac = s && s.ammoFrac !== undefined ? clamp(s.ammoFrac, 0, 1) : 1;
    const inkFrac = s && s.inkFrac !== undefined ? clamp(s.inkFrac, 0, 1) : 0;
    this.t += dt;
    const t = this.t;
    const sp = this.sp, sv = this.sv;

    // ---- springs: look inertia, landing, recoil
    sv[SX] -= clamp(lookDX, -120, 120) * 0.0042;
    sv[SY] += clamp(lookDY, -120, 120) * 0.0042;
    if (landed > 0) sv[LAND] -= clamp(landed * 0.07, 0.25, 1.3);
    // two substeps keep the stiff springs stable at low frame rates
    const h = dt * 0.5;
    for (let n = 0; n < 2; n++) {
      this._spring(SX, 95, 13, h);
      this._spring(SY, 95, 13, h);
      this._spring(LAND, 170, 13, h);
      this._spring(RZ, 250, 17, h);
      this._spring(RROT, 230, 15, h);
      this._spring(RYAW, 200, 16, h);
    }
    sp[SX] = clamp(sp[SX], -0.055, 0.055);
    sp[SY] = clamp(sp[SY], -0.045, 0.045);
    sp[LAND] = clamp(sp[LAND], -0.12, 0.05);

    // ---- run bob (lying figure-eight) and breathing
    this.speedS += ((grounded ? speed : 0) - this.speedS) * damp(9, dt);
    this.bobPhase += dt * (4.5 + this.speedS * 7.5) * (this.speedS > 0.02 ? 1 : 0);
    const bp = this.bobPhase;
    const bobX = Math.sin(bp) * 0.017 * this.speedS;
    const bobY = Math.sin(bp * 2) * 0.0095 * this.speedS;
    const breath = Math.sin(t * 1.7);
    const breath2 = Math.sin(t * 1.1 + 0.8);

    // ---- weapon swap: lower, exchange at mid-course, raise
    let sw = 0;
    if (this.switchT < 1) {
      this.switchT = Math.min(1, this.switchT + dt / 0.35);
      if (this.switchT >= 0.5 && this.shown !== this.weaponIndex) {
        this.weapons[this.shown].mesh.visible = false;
        this.shown = this.weaponIndex;
        this.weapons[this.shown].mesh.visible = true;
        this.boltT = 1;
        this.flashT = 0;
        sp[RZ] = sp[RROT] = sv[RZ] = sv[RROT] = 0;
      }
      const p = this.switchT;
      sw = p < 0.5 ? smooth(0, 0.5, p) : 1 - smooth(0.5, 1, p);
      if (p > 0.5) sw -= Math.sin((p - 0.5) * TAU) * 0.06 * (1 - p) * 4; // tiny overshoot on the way up
    }
    const wi = this.shown;
    const w = this.weapons[wi];
    const parts = w.mesh.userData;
    if(parts.animate)parts.animate(dt,s?.time??0,this.charge,this.inkPulse);
    if(parts.needle)parts.needle.rotation.z = 2.23 - 4.46 * ammoFrac;
    if (parts.drum) parts.drum.rotation.x -= dt * (3 + 15 * speed + 18 * this.inkPulse);
    if (parts.chargeInk) {
      parts.chargeInk.scale.y = .05 + .95 * this.charge;
      parts.glow.visible = this.charge > .12;
    }

    // ---- reload envelope
    let rl = 0, pump = 0, rp = 0;
    if (this.reloadT >= 0) {
      this.reloadT += dt;
      rp = this.reloadT / this.reloadDur;
      if (rp >= 1) {
        this.reloadT = -1;
        rp = 0;
        if (w.bolt && this.boltT < 1 && this.boltDelay > 0) this.boltDelay = 0;
      } else {
        rl = smooth(0, 0.2, rp) * (1 - smooth(0.8, 1, rp));
        const pp = (rp - 0.24) / 0.52;
        if (pp > 0 && pp < 1) {
          const ph = pp * 3;
          const f = ph - Math.floor(ph);
          pump = Math.sin(f * Math.PI);
          pump *= pump;
          if (f < 0.5 && f + (dt / this.reloadDur / 0.52) * 3 >= 0.5) this.inkPulse = 0.8;
        }
      }
    }

    // ---- death drop
    this.deadK += ((dead ? 1 : 0) - this.deadK) * damp(dead ? 3.5 : 8, dt);
    const dk = this.deadK;
    this.root.position.set(0, -0.5 * dk, 0.08 * dk);
    this.root.rotation.set(-0.62 * dk, 0, -0.22 * dk);
    this.root.visible = dk < 0.985;

    // ---- gun rig transform
    const g = this.gun;
    const off = GUN_OFFSET[wi] || GUN_OFFSET[0];
    const relicYaw=wi>=5?.28:0;
    g.position.set(
      (GUN_POS.x + off.x + relicYaw*.18) * this.ax + bobX + sp[SX] - rl * 0.075 + breath2 * 0.0016,
      GUN_POS.y + off.y + bobY + sp[SY] + sp[LAND] + breath * 0.0034 - rl * 0.012 - pump * 0.012 - sw * 0.36,
      GUN_POS.z + off.z + sp[RZ] + rl * 0.04 + sw * 0.06 - Math.abs(bobX) * 0.3
    );
    g.rotation.set(
      GUN_ROT.x + sp[RROT] + sp[SY] * 1.9 + sp[LAND] * 1.5 + breath * 0.006 + rl * 0.12 - sw * 0.85 + bobY * 1.2,
      (GUN_ROT.y+relicYaw) * this.ax + sp[RYAW] - sp[SX] * 2.2 + rl * 0.18 - bobX * 1.0 + sw * 0.25,
      GUN_ROT.z + rl * 0.72 + pump * 0.05 - sp[SX] * 1.6 + bobX * 1.6 + sp[RYAW] * 0.6 - sw * 0.35
    );
    g.updateMatrix();

    // ---- ink tank, bolt, muzzle flash
    this.inkPulse = Math.max(0, this.inkPulse - dt * 7);
    const pulse = 1 + this.inkPulse * 0.22;
    if (wi === 0) {
      // level drops in the glass tank; a reload pours it back
      let lvl = ammoFrac;
      if (rl > 0) lvl += (1 - lvl) * smooth(0.26, 0.76, rp);
      const k = 0.1 + 0.9 * lvl;
      const wide = 0.72 + 0.28 * Math.sin(Math.min(1, lvl * 1.3) * Math.PI * 0.5);
      w.ink.scale.set(w.inkScale.x * wide * pulse, w.inkScale.y * k * pulse, w.inkScale.z * wide * pulse);
      w.ink.position.y = w.inkY - w.inkR * (1 - k) * 0.95;
      w.ink.visible = lvl > 0.005 || this.inkPulse > 0;
    } else if (wi === 1) {
      const loaded = ammoFrac > 0 || rl > 0 ? 1 : 0;
      const sc = loaded * pulse * (rl > 0 && ammoFrac <= 0 ? smooth(0.3, 0.7, rp) : 1);
      w.ink.scale.set(w.inkScale.x * sc, w.inkScale.y * sc, w.inkScale.z * sc);
      w.ink.visible = sc > 0.01;
    }
    if (w.bolt) {
      if (this.boltT < 1) {
        if (this.reloadT >= 0) {
          // the new bolt is seated during the reload
          this.boltT = Math.max(this.boltT, smooth(0.45, 0.72, rp));
        } else if (ammoFrac > 0) {
          this.boltDelay -= dt;
          if (this.boltDelay <= 0) this.boltT = Math.min(1, this.boltT + dt / 0.16);
        }
      }
      const bk = this.boltT;
      const e = 1 - (1 - bk) * (1 - bk);
      for (let i = 0; i < w.bolt.length; i++) {
        const b = w.bolt[i];
        b.visible = bk > 0.02;
        b.position.z = w.boltZ[i] + (1 - e) * 0.34;
        if (b === w.ink) b.scale.setScalar(bk > 0.02 ? (0.6 + 0.4 * e) * pulse : 1);
      }
    }
    if (this.flashT > 0) {
      this.flashT = Math.max(0, this.flashT - dt / this.flashLife);
      const f = this.flashT;
      const size = this.flashSize * (0.75 + (1 - f) * 0.6);
      this.flash.visible = f > 0;
      this.flashGlow.scale.set(size, size, 1);
      this.flashGlow.material.opacity = f * 0.95;
      this.flashStar.scale.set(size * 1.35, size * 1.35, 1);
      this.flashStar.material.opacity = f * f;
      this.flashLight.intensity = f * this.flashPow;
    } else if (this.flash.visible) {
      this.flash.visible = false;
      this.flashLight.intensity = 0;
    }

    // ---- sucker glow when the ink gauge is full
    const full = smooth(0.9, 1, inkFrac);
    this.glow += (full - this.glow) * damp(5, dt);
    this.glowU.uVmGlow.value = this.glow * (0.55 + 0.2 * Math.sin(t * 3.1)) + this.inkPulse * 0.15;

    this._updateRight(sw, rl);
    this._updateLeft(dt, rl, pump, bobX, bobY);
  }

  /** Right tentacle: arm from the bottom-right corner, then two spiral turns around the grip. */
  _updateRight(sw, rl) {
    const tube = this.right;
    const P = tube.P, R = tube.R, B = tube.B;
    const grip = GRIPS[this.shown] || GRIPS[0];
    const m = this.gun.matrix;
    const ca = Math.cos(GRIP_TILT), sa = Math.sin(GRIP_TILT);
    const sp = this.sp;
    // helix: weapon-local -> root space
    for (let j = 0; j < N_HELIX; j++) {
      const i = N_ARM + j;
      const f = j / (N_HELIX - 1);
      // tube radius (root units): fat where it arrives, thin rounded tip
      let rad = 0.021 - 0.0145 * Math.pow(f, 0.85);
      if (f > 0.93) rad *= Math.sqrt(Math.max(0.02, 1 - ((f - 0.93) / 0.07) * ((f - 0.93) / 0.07)));
      R[i] = rad;
      const hh = grip.h0 + (grip.h1 - grip.h0) * (f * 0.65 + (1 - (1 - f) * (1 - f)) * 0.35);
      const phi = HELIX_PHI0 + TAU * HELIX_TURNS * f;
      // the very tip peels off the grip a little
      const lift = f > 0.86 ? (f - 0.86) * 0.16 : 0;
      const rr = grip.r + rad / WEAPON_SCALE * 0.92 + lift;
      const cx = Math.cos(phi), sx = Math.sin(phi);
      // axis = (0, ca, sa); e1 = (1,0,0); e2 = (0, sa, -ca)
      const ay = grip.cy + ca * hh, az = grip.cz + sa * hh;
      // B = outward + up the grip: the speckled back shows from above, suckers press on the grip
      _v1.set(0, ay - ca * rr * 0.8, az - sa * rr * 0.8).multiplyScalar(WEAPON_SCALE).applyMatrix4(m);
      P[i].set(cx * rr, ay + sx * rr * sa, az - sx * rr * ca).multiplyScalar(WEAPON_SCALE).applyMatrix4(m);
      B[i].subVectors(P[i], _v1);
    }
    // arm: cubic Bezier from the off-screen shoulder into the helix start tangent
    const h0 = P[N_ARM], h1 = P[N_ARM + 1];
    _v2.subVectors(h1, h0).normalize(); // helix start tangent
    _v1.set(
      R_BASE.x * this.ax + sp[SX] * 0.4,
      R_BASE.y - sw * 0.3 + sp[LAND] * 0.4 + rl * 0.02,
      R_BASE.z
    );
    _v3.set(_v1.x - 0.035, _v1.y + 0.14, _v1.z - 0.2); // leaves the shoulder going forward/up
    _v4.copy(h0).addScaledVector(_v2, -0.13);
    _v4.y -= 0.035;
    for (let i = 0; i < N_ARM; i++) {
      const u = i / N_ARM, k = 1 - u;
      const b0 = k * k * k, b1 = 3 * k * k * u, b2 = 3 * k * u * u, b3 = u * u * u;
      P[i].set(
        _v1.x * b0 + _v3.x * b1 + _v4.x * b2 + h0.x * b3,
        _v1.y * b0 + _v3.y * b1 + _v4.y * b2 + h0.y * b3,
        _v1.z * b0 + _v3.z * b1 + _v4.z * b2 + h0.z * b3
      );
      R[i] = 0.056 - (0.056 - 0.021) * Math.pow(u, 0.8);
    }
    tube.computeTangents();
    // along the arm the speckled back turns toward the player; the pale sucker side only shows
    // on the inner edge and where the coil presses on the grip
    const bh = B[N_ARM];
    for (let i = 0; i < N_ARM; i++) {
      const u = i / N_ARM, k = 1 - u * u;
      B[i].set(bh.x + (-0.35 - bh.x) * k, bh.y + (0.62 - bh.y) * k, bh.z + (0.7 - bh.z) * k);
    }
    tube.write();
  }

  /** Left tentacle: idle curl, grapple stretch, reload pour. */
  _updateLeft(dt, rl, pump, bobX, bobY) {
    const tube = this.left;
    const c = this.lc;
    const t = this.t;
    const sp = this.sp, sv = this.sv;

    // grapple extension 0..1 (GR spring is only used for the retract bounce)
    let gw;
    const st = this.grState;
    if (st === 'shoot' || st === 'attached') {
      this.grT = Math.min(1, this.grT + dt / 0.1);
      const k = 1 - this.grT;
      gw = 1 - k * k;
      sp[GR] = gw;
      sv[GR] = 0;
    } else {
      // 'retract' snaps back with a bounce, 'idle' settles
      const K = st === 'retract' ? 190 : 150, C = st === 'retract' ? 12 : 22;
      const h = dt * 0.5;
      this._spring(GR, K, C, h);
      this._spring(GR, K, C, h);
      sp[GR] = clamp(sp[GR], -0.35, 1.05);
      gw = sp[GR];
      this.grT = clamp(gw, 0, 1);
    }
    const ext = clamp(gw, 0, 1);
    const bounce = gw < 0 ? -gw : 0;
    this.tremble += ((st === 'attached' ? 1 : 0) - this.tremble) * damp(12, dt);
    const trem = this.tremble;
    const rw = rl * (1 - ext);
    const calm = 1 - Math.max(ext, rw);

    for (let j = 0; j < 6; j++) {
      const k = j / 5;
      const p = c[j].copy(L_IDLE[j]);
      p.x *= this.ax;
      // slow underwater sway + drags behind the camera more than the gun does
      p.x += (Math.sin(t * 1.15 + j * 0.85) * 0.013 + sp[SX] * 1.3 + bobX * -0.8) * k * calm;
      p.y += (Math.sin(t * 1.6 + j * 1.2 + 1) * 0.012 + sp[SY] * 1.3 + bobY * 1.4) * k * calm + sp[LAND] * 0.8 * k;
      p.z += Math.sin(t * 0.9 + j * 0.6) * 0.012 * k * calm;
      // retract bounce: the tip recoils toward the camera and curls
      p.z += bounce * 0.55 * k * k;
      p.y -= bounce * 0.22 * k;
    }

    if (rw > 0.001) {
      // pour ink into the tank
      const w = this.weapons[this.shown];
      _v1.copy(RELOAD_PT[this.shown] || RELOAD_PT[0]).multiplyScalar(WEAPON_SCALE).applyMatrix4(this.gun.matrix);
      _v1.y += 0.004 + pump * 0.02;
      _v2.copy(c[1]);
      for (let j = 2; j < 6; j++) {
        const k = (j - 1) / 4;
        _v3.lerpVectors(_v2, _v1, k);
        // sag across the bottom of the screen, then come down onto the tank from above
        _v3.y += (j === 4 ? 0.055 : -0.035 * Math.sin(k * Math.PI));
        _v3.x -= (j === 4 ? 0.045 : 0);
        _v3.z += (j === 4 ? 0.02 : 0.05 * Math.sin(k * Math.PI));
        c[j].lerp(_v3, rw);
      }
      if (w.ink && pump > 0.6 && this.inkPulse < 0.3) this.inkPulse = 0.5;
    }

    if (ext > 0.001) {
      // stretch toward the anchor: a taut line leaving the frame forward
      _v1.copy(this.grDir).multiplyScalar(GRAPPLE_LEN);
      _v2.copy(c[0]);
      _v2.x += 0.1; // shoulder slides in a little
      for (let j = 1; j < 6; j++) {
        const fr = GRAPPLE_FR[j];
        _v3.lerpVectors(_v2, _v1, fr);
        _v3.y += Math.sin(fr * Math.PI) * 0.09 * (1 - trem * 0.45);
        if (j < 5) {
          _v3.x += Math.sin(t * 53 + j * 2.1) * 0.006 * trem;
          _v3.y += Math.sin(t * 47 + j * 1.3) * 0.006 * trem;
        }
        c[j].lerp(_v3, ext);
      }
    }

    const P = tube.P, R = tube.R;
    const n = tube.n;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      catmull(c, f * 5, P[i]);
      let rad = 0.058 - 0.049 * Math.pow(f, 0.7);
      rad = rad * (1 - 0.12 * ext) + (0.034 - rad) * ext * Math.min(1, f * 1.6);
      if (f > 0.93) rad *= Math.sqrt(Math.max(0.02, 1 - ((f - 0.93) / 0.07) * ((f - 0.93) / 0.07)));
      R[i] = rad;
    }
    tube.computeTangents();
    // skin faces left/down, suckers face up-right (the inside of the curl, toward the camera)
    tube.B[0].set(-0.75, 0.65, -0.1);
    tube.transport(0, n - 1, 0);
    tube.write();
  }

  dispose() {
    for (const w of this.weapons) {
      if(!w) continue;
      w.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      for (const m of w.mats) m.dispose();
    }
    this.right.dispose();
    this.left.dispose();
    this.tentMat.dispose();
    this.flashGlow.material.dispose();
    this.flashStar.material.dispose();
  }
}
