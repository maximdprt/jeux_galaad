import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/math.js';
import { addSway, addCaustics } from '../render/shaderMods.js';

/* Procedural decoration meshes. Every geometry grows along +Y from y = 0. */

function colorize(geo, colorFn) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function clean(geo) {
  if (geo.index) geo = geo.toNonIndexed();
  for (const k of Object.keys(geo.attributes)) {
    if (k !== 'position' && k !== 'normal' && k !== 'color' && k !== 'uv') geo.deleteAttribute(k);
  }
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
  }
  return geo;
}

export function kelpGeometry() {
  const parts = [];
  for (let b = 0; b < 2; b++) {
    const g = new THREE.PlaneGeometry(0.32, 3.2, 1, 10);
    g.translate(0, 1.6, 0);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const w = Math.sin((y / 3.2) * Math.PI) * 0.9 + 0.25;
      pos.setX(i, pos.getX(i) * w + Math.sin(y * 1.7 + b) * 0.08);
    }
    g.rotateY(b * Math.PI * 0.5);
    parts.push(clean(g));
  }
  const geo = mergeGeometries(parts);
  colorize(geo, (x, y, z, c) => c.setRGB(0.12 + y * 0.03, 0.32 + y * 0.09, 0.16 + y * 0.02));
  geo.computeVertexNormals();
  return geo;
}

export function grassGeometry() {
  const rnd = mulberry32(3);
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const h = 0.45 + rnd() * 0.55;
    const g = new THREE.ConeGeometry(0.045, h, 3, 3, true);
    g.translate(0, h / 2, 0);
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 0.22;
    g.rotateZ((rnd() - 0.5) * 0.5);
    g.translate(Math.cos(a) * r, 0, Math.sin(a) * r);
    parts.push(clean(g));
  }
  const geo = mergeGeometries(parts);
  colorize(geo, (x, y, z, c) => c.setRGB(0.18 + y * 0.25, 0.48 + y * 0.45, 0.32 + y * 0.12));
  geo.computeVertexNormals();
  return geo;
}

export function coralGeometry(seed = 1) {
  const rnd = mulberry32(seed);
  const parts = [];
  function branch(base, dir, len, rad, depth) {
    const g = new THREE.CylinderGeometry(rad * 0.7, rad, len, 6, 1, false);
    g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyQuaternion(q);
    g.translate(base.x, base.y, base.z);
    parts.push(clean(g));
    const tip = base.clone().addScaledVector(dir, len);
    const cap = new THREE.SphereGeometry(rad * 0.75, 6, 4);
    cap.translate(tip.x, tip.y, tip.z);
    parts.push(clean(cap));
    if (depth <= 0) return;
    const n = 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const nd = dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.6, rnd() * 0.6, (rnd() - 0.5) * 1.6)).normalize();
      if (nd.y < 0.15) nd.y = 0.15;
      nd.normalize();
      branch(tip, nd, len * (0.6 + rnd() * 0.25), rad * 0.72, depth - 1);
    }
  }
  branch(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.55, 0.12, 2);
  const geo = mergeGeometries(parts);
  colorize(geo, (x, y, z, c) => {
    const t = Math.min(1, y / 1.6);
    c.setRGB(0.55 + t * 0.45, 0.55 + t * 0.4, 0.6 + t * 0.4);
  });
  geo.computeVertexNormals();
  return geo;
}

export function spongeGeometry(seed = 2) {
  const rnd = mulberry32(seed);
  const parts = [];
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const h = 0.4 + rnd() * 0.8;
    const r = 0.1 + rnd() * 0.08;
    const g = new THREE.CylinderGeometry(r * 1.15, r, h, 8, 3, true);
    g.translate(0, h / 2, 0);
    const a = (i / n) * Math.PI * 2 + rnd();
    const d = i === 0 ? 0 : 0.16 + rnd() * 0.1;
    g.rotateZ((rnd() - 0.5) * 0.3);
    g.translate(Math.cos(a) * d, 0, Math.sin(a) * d);
    parts.push(clean(g));
    // inner dark lip so the tube reads as hollow
    const inner = new THREE.CircleGeometry(r * 1.05, 8);
    inner.rotateX(-Math.PI / 2);
    inner.translate(Math.cos(a) * d, h - 0.06, Math.sin(a) * d);
    colorize(inner, (x, y, z, c) => c.setRGB(0.12, 0.05, 0.1));
    parts.push(clean(inner));
  }
  const merged = mergeGeometries(parts.map((p) => (p.attributes.color ? p : colorize(p, (x, y, z, c) => c.setRGB(1, 1, 1)))));
  merged.computeVertexNormals();
  return merged;
}

export function rockGeometry(seed = 4) {
  const rnd = mulberry32(seed);
  let g = new THREE.DodecahedronGeometry(0.5, 0);
  if (g.index) g = g.toNonIndexed();
  const pos = g.attributes.position;
  const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    if (!map.has(key)) map.set(key, 0.75 + rnd() * 0.5);
    const s = map.get(key);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.7 + 0.18, pos.getZ(i) * s);
  }
  g.computeVertexNormals();
  colorize(g, (x, y, z, c) => c.setRGB(0.85, 0.88, 0.95));
  return clean(g);
}

export function starfishGeometry() {
  const shape = new THREE.Shape();
  const N = 5;
  for (let i = 0; i <= N * 2; i++) {
    const a = (i / (N * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.36 : 0.13;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.03, 0);
  colorize(g, (x, y, z, c) => c.setRGB(1, 1, 1));
  return clean(g);
}

export function mushroomStemGeometry() {
  const g = new THREE.CylinderGeometry(0.05, 0.08, 0.6, 6, 4);
  g.translate(0, 0.3, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) + Math.sin(y * 4) * 0.04);
  }
  g.computeVertexNormals();
  colorize(g, (x, y, z, c) => c.setRGB(0.75, 0.82, 0.9));
  return clean(g);
}

export function mushroomCapGeometry() {
  const g = new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  g.scale(1, 0.6, 1);
  g.translate(Math.sin(0.6 * 4) * 0.04, 0.58, 0);
  colorize(g, (x, y, z, c) => c.setRGB(1, 1, 1));
  return clean(g);
}

export function anemoneDecorGeometry() {
  const rnd = mulberry32(11);
  const parts = [];
  const base = new THREE.CylinderGeometry(0.16, 0.22, 0.2, 10);
  base.translate(0, 0.1, 0);
  colorize(base, (x, y, z, c) => c.setRGB(0.5, 0.25, 0.55));
  parts.push(clean(base));
  for (let i = 0; i < 14; i++) {
    const h = 0.35 + rnd() * 0.25;
    const g = new THREE.ConeGeometry(0.035, h, 4);
    g.translate(0, h / 2, 0);
    g.rotateZ(0.25 + rnd() * 0.5);
    g.rotateY((i / 14) * Math.PI * 2);
    g.translate(0, 0.18, 0);
    colorize(g, (x, y, z, c) => {
      const t = Math.min(1, (y - 0.18) / 0.5);
      c.setRGB(0.6 + t * 0.4, 0.3 + t * 0.6, 0.7 + t * 0.3);
    });
    parts.push(clean(g));
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  return geo;
}

/* Shared materials (one compile per kind). */
let MATS = null;
export function decorMaterials() {
  if (MATS) return MATS;
  const kelp = addSway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), 0.05, 1.1);
  const grass = addSway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 0.22, 1.6);
  const coral = addCaustics(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }), 0.6);
  const sponge = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const rock = addCaustics(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 0.8);
  const star = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const stem = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const cap = new THREE.MeshStandardMaterial({ color: 0x9ffcff, emissive: 0x39e6ff, emissiveIntensity: 1.6, roughness: 0.4 });
  const anemone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xff5fd2, emissiveIntensity: 0.25 });
  MATS = { kelp, grass, coral, sponge, rock, star, stem, cap, anemone };
  return MATS;
}

let GEOS = null;
export function decorGeometries() {
  if (GEOS) return GEOS;
  GEOS = {
    kelp: kelpGeometry(),
    grass: grassGeometry(),
    coral: [coralGeometry(1), coralGeometry(5), coralGeometry(9)],
    sponge: [spongeGeometry(2), spongeGeometry(6)],
    rock: [rockGeometry(4), rockGeometry(8)],
    star: starfishGeometry(),
    stem: mushroomStemGeometry(),
    cap: mushroomCapGeometry(),
    anemone: anemoneDecorGeometry(),
  };
  for (const v of Object.values(GEOS)) {
    for (const g of Array.isArray(v) ? v : [v]) g.userData.shared = true;
  }
  return GEOS;
}

/** Decoration recipes per planet theme: [kind, density per 100 units² of surface, palette]. */
export const THEME_DECOR = {
  sand: [
    ['grass', 9, ['#7fd08a', '#a8e07c', '#5fbf9a']],
    ['star', 1.6, ['#ff8a4c', '#ffcf5a', '#ff6a7a', '#c77dff']],
    ['rock', 2.0, ['#a79a8c', '#8c96a8']],
    ['kelp', 1.6, ['#6fbf6a', '#8fd16a']],
    ['coral', 0.9, ['#ff7a8a', '#ffb36b', '#ff9ad5']],
  ],
  coral: [
    ['coral', 4.2, ['#ff6f91', '#ffa45b', '#c77dff', '#ffd166', '#ff5e7e']],
    ['sponge', 2.0, ['#ffbe55', '#ff7a5c', '#b48cff']],
    ['anemone', 1.3, ['#ffffff']],
    ['grass', 3, ['#7fd08a', '#5fbf9a']],
    ['star', 0.8, ['#ff8a4c', '#ffcf5a']],
  ],
  rock: [
    ['rock', 5.5, ['#5e6f8f', '#74829c', '#4a5878']],
    ['mushroom', 2.6, ['#ffffff']],
    ['kelp', 1.0, ['#4f8f7a']],
    ['sponge', 0.8, ['#7c6cff', '#5aa0ff']],
  ],
  algae: [
    ['kelp', 6.5, ['#5fae5a', '#7fc76a', '#4f9f6a']],
    ['grass', 7, ['#8fe07c', '#5fbf9a']],
    ['rock', 1.2, ['#7d8a7a']],
    ['mushroom', 0.8, ['#ffffff']],
  ],
  crystal: [
    ['rock', 3.5, ['#9fd8ff', '#c8b6ff', '#7fe8ff']],
    ['mushroom', 3.0, ['#ffffff']],
    ['anemone', 1.0, ['#ffffff']],
  ],
  vent: [
    ['rock', 5, ['#3b2a52', '#4a3264', '#2a2046']],
    ['mushroom', 2.2, ['#ffffff']],
    ['sponge', 1.4, ['#ff5fa8', '#c77dff']],
    ['anemone', 1.2, ['#ffffff']],
  ],
};

export const THEME_GROUND = {
  sand: { a: '#cfae74', b: '#a98552', c: '#7fa476', d: '#93785e' },
  coral: { a: '#4f7fb0', b: '#3b5f92', c: '#6f9fc8', d: '#8a6fa8' },
  rock: { a: '#3f5072', b: '#2e3c5a', c: '#56698c', d: '#26304a' },
  algae: { a: '#4f8f6a', b: '#3a6f58', c: '#7fb08a', d: '#5a7f5a' },
  crystal: { a: '#7fa6cc', b: '#5f86b8', c: '#a6bde8', d: '#7480c4' },
  vent: { a: '#4a3468', b: '#33244e', c: '#6a3f7a', d: '#2a1d40' },
};
