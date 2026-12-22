import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/math.js';

const V = T.Vector3, color = new T.Color(), point = new V();

/** Ajoute des couleurs de sommets : `shade(position)` renvoie une valeur de gris ou une couleur. */
export function tinted(geometry, shade) {
  const position = geometry.attributes.position, colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const value = shade(point.fromBufferAttribute(position, i));
    if (typeof value === 'number') color.setRGB(value, value, value); else color.copy(value);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}

export function merged(parts) {
  if (parts.some((g) => !g.attributes.uv)) parts.forEach((g) => g.deleteAttribute('uv'));
  const flat = parts.some((g) => !g.index) ? parts.map((g) => (g.index ? g.toNonIndexed() : g)) : parts;
  const result = mergeGeometries(flat);
  for (const g of new Set([...parts, ...flat])) g.dispose();
  return result;
}

/** Tronc effilé entre deux points, sans bouchons (jamais vus). */
export function limb(from, to, r0, r1, sides = 5) {
  const axis = to.clone().sub(from), length = axis.length();
  return new T.CylinderGeometry(r1, r0, length, sides, 1, true)
    .translate(0, length / 2, 0)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()))
    .translate(from.x, from.y, from.z);
}

/** Caillou bosselé, soudé pour garder un ombrage doux. */
export function lump(rng, detail, rough) {
  const source = new T.IcosahedronGeometry(1, detail);
  source.deleteAttribute('uv'); source.deleteAttribute('normal');
  const g = mergeVertices(source), p = g.attributes.position, a = rng() * 9, b = rng() * 9;
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i);
    point.multiplyScalar(1 + rough * (Math.sin(point.x * 3.1 + a) * Math.cos(point.z * 2.7 + b) + .5 * Math.sin(point.y * 5 + a)));
    p.setXYZ(i, point.x, point.y, point.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Espèces de coraux, chacune haute d'environ 1 m, base en y = 0. La teinte vient de l'instance. */
export const CORALS = {
  branches(rng) {
    const parts = [];
    const grow = (from, dir, length, r, depth) => {
      const to = from.clone().addScaledVector(dir, length);
      parts.push(limb(from, to, r, r * (depth ? .74 : .3), depth > 1 ? 5 : 4));
      if (!depth) return;
      const n = depth === 3 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const a = (i / n + rng() * .3) * Math.PI * 2;
        grow(to, dir.clone().multiplyScalar(.8).add(new V(Math.cos(a) * .62, .34, Math.sin(a) * .62)).normalize(), length * (.72 + rng() * .2), r * .74, depth - 1);
      }
    };
    grow(new V(), new V(0, 1, 0), .24, .085, 3);
    return tinted(merged(parts), (p) => .42 + .75 * Math.min(1, Math.hypot(p.x, p.y, p.z) / .85));
  },
  cerveau(rng) {
    const g = lump(rng, 2, .05).scale(.62, .46, .62).translate(0, .3, 0);
    return tinted(g, (p) => .62 + .42 * Math.sin(p.x * 21 + 2.4 * Math.sin(p.z * 9) + p.y * 8) * Math.cos(p.z * 17 + 2 * Math.sin(p.x * 8)) + p.y * .3);
  },
  table(rng) {
    const parts = [limb(new V(), new V(0, .6, 0), .16, .1, 6)];
    for (const [y, r] of [[.3, .5], [.52, .74], [.72, .48]]) {
      const profile = [[.04, -.05], [r, .035], [r * .93, .07], [0, .015]].map(([a, b]) => new T.Vector2(a, b));
      const g = new T.LatheGeometry(profile, 12), p = g.attributes.position, k = rng() * 6;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i)), s = 1 + .11 * Math.sin(a * 5 + k) + .06 * Math.sin(a * 9);
        p.setXYZ(i, p.getX(i) * s, p.getY(i), p.getZ(i) * s);
      }
      parts.push(g.translate((rng() - .5) * .24, y, (rng() - .5) * .24));
    }
    return tinted(merged(parts), (p) => .5 + .65 * Math.min(1, Math.hypot(p.x, p.z) / .75));
  },
  tubes(rng) {
    const tubes = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = i ? .13 + i * .035 : 0, h = .45 + rng() * .55, w = .075 + rng() * .045;
      const base = new V(Math.cos(a) * r, 0, Math.sin(a) * r), tip = new V(base.x * 1.7, h, base.z * 1.7);
      const lip = new T.CylinderGeometry(w * 1.45, w * 1.1, .07, 7, 1, true).translate(tip.x, tip.y, tip.z);
      tubes.push(tinted(limb(base, tip, w * .75, w * 1.1, 6), (p) => .4 + .6 * p.y), tinted(lip, () => 1.2),
        tinted(new T.CircleGeometry(w * 1.42, 7).rotateX(-Math.PI / 2).translate(tip.x, tip.y + .04, tip.z), () => .1));
    }
    return merged(tubes);
  },
  rose(rng) {
    const parts = [];
    for (let k = 0; k < 3; k++) {
      const r = .66 - k * .17, h = .3 + k * .13;
      const g = new T.CylinderGeometry(r, .1, h, 18, 2, true).translate(0, h / 2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i) / h;
        const wave = 1 + t * t * (.16 * Math.sin(a * 7 + k * 2) + .06 * Math.sin(a * 13));
        p.setXYZ(i, p.getX(i) * wave, p.getY(i) + t * .05 * Math.cos(a * 7 + k), p.getZ(i) * wave);
      }
      g.computeVertexNormals();
      parts.push(g.rotateY(rng() * 6));
    }
    return tinted(merged(parts), (p) => .32 + .95 * Math.min(1, Math.hypot(p.x, p.z) / .62));
  },
  anemone(rng) {
    const parts = [new T.SphereGeometry(.26, 7, 4).scale(1, .6, 1).translate(0, .08, 0)];
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, r = .072 * Math.sqrt(i), lean = .5 + r;
      const base = new V(Math.cos(a) * r, .16, Math.sin(a) * r), mid = new V(base.x * 1.9, .4 + rng() * .1, base.z * 1.9);
      parts.push(limb(base, mid, .05, .04, 3), limb(mid, new V(mid.x * (1 + lean * .5), .58 + rng() * .2, mid.z * (1 + lean * .5)), .04, .055, 3));
    }
    return tinted(merged(parts), (p) => .4 + 1.05 * p.y);
  },
  roche(rng) {
    return tinted(lump(rng, 1, .16).scale(1, .62, .9).translate(0, .2, 0), (p) => .55 + .4 * p.y + .12 * Math.sin(p.x * 9) * Math.sin(p.z * 8));
  },
};

/** Silhouettes de loin (moins de 40 triangles) pour les mêmes espèces. */
export const FAR_CORALS = Object.fromEntries(Object.keys(CORALS).map((kind) => [kind, (rng) => {
  if (kind === 'roche') return tinted(lump(rng, 0, 0).scale(1, .62, .9).translate(0, .2, 0), (p) => .55 + .4 * p.y);
  if (kind === 'cerveau') return tinted(lump(rng, 0, 0).scale(.62, .46, .62).translate(0, .3, 0), (p) => .62 + p.y * .4);
  if (kind === 'table' || kind === 'rose') return tinted(new T.CylinderGeometry(.66, .1, .6, 8, 1, false).translate(0, .3, 0), (p) => .4 + .6 * p.y);
  const spikes = [];
  for (let i = 0; i < 6; i++) spikes.push(limb(new V(), new V(Math.cos(i * 2.4) * .5, .5 + rng() * .4, Math.sin(i * 2.4) * .5), .07, .06, 3));
  return tinted(merged(spikes), (p) => .45 + .7 * p.y);
}]));

/**
 * Appelé par Arena : le décor hors des murs vit maintenant dans horizon.js (Environment),
 * qui survit au changement de partie sur la même carte.
 */
export function reef() {
  return () => {};
}
