import * as THREE from 'three';

export const TEAM_NONE = 0;
const NLAT = 36;
const NLON = 72;
const _p = new THREE.Vector3();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

/**
 * Ink painting on planets, stored per vertex (attribute aPaint = (team1, team2) in 0..1).
 * A vertex belongs to a team once its amount passes 0.5. Coverage is area-weighted.
 */
export class Paint {
  constructor(arena) {
    this.arena = arena;
    this.uniforms = {
      uTeam1: { value: new THREE.Color('#ff6a1f') },
      uTeam2: { value: new THREE.Color('#3a6bff') },
    };
    this.planets = arena.planets.map((planet) => this._setupPlanet(planet));
    this.totalArea = this.planets.reduce((a, p) => a + p.area, 0);
  }

  _setupPlanet(planet) {
    const geo = planet.mesh.geometry;
    const pos = geo.attributes.position;
    const n = pos.count;
    const paint = new Float32Array(n * 2);
    const attr = new THREE.BufferAttribute(paint, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPaint', attr);
    // vertex areas (1/3 of adjacent triangles)
    const area = new Float32Array(n);
    const idx = geo.index.array;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let total = 0;
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(pos, idx[i]);
      b.fromBufferAttribute(pos, idx[i + 1]);
      c.fromBufferAttribute(pos, idx[i + 2]);
      const ar = b.sub(a).cross(c.sub(a)).length() * 0.5;
      area[idx[i]] += ar / 3; area[idx[i + 1]] += ar / 3; area[idx[i + 2]] += ar / 3;
      total += ar;
    }
    // direction buckets
    const buckets = Array.from({ length: NLAT * NLON }, () => []);
    const px = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      px[i * 3] = x; px[i * 3 + 1] = y; px[i * 3 + 2] = z;
      const r = Math.hypot(x, y, z) || 1;
      const lat = Math.acos(Math.max(-1, Math.min(1, y / r)));
      const lon = Math.atan2(z, x) + Math.PI;
      const bi = Math.min(NLAT - 1, Math.floor((lat / Math.PI) * NLAT));
      const bj = Math.min(NLON - 1, Math.floor((lon / (Math.PI * 2)) * NLON));
      buckets[bi * NLON + bj].push(i);
    }
    const owner = new Uint8Array(n);
    this._patchMaterial(planet.mesh.material);
    return { planet, geo, attr, paint, vArea: area, px, buckets, owner, n, area1: 0, area2: 0, area: total, dirty: false };
  }

  _patchMaterial(mat) {
    if (mat.userData.paintPatched) return;
    mat.userData.paintPatched = true;
    const prev = mat.onBeforeCompile;
    const U = this.uniforms;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prev) prev(shader, renderer);
      shader.uniforms.uTeam1 = U.uTeam1;
      shader.uniforms.uTeam2 = U.uTeam2;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aPaint;\nvarying vec2 vPaint;\nvarying vec3 vPaintPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint;\nvPaintPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vPaint;
          varying vec3 vPaintPos;
          uniform vec3 uTeam1;
          uniform vec3 uTeam2;
          float gpHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float gpNoise(vec3 x) {
            vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(gpHash(i + vec3(0,0,0)), gpHash(i + vec3(1,0,0)), f.x),
                           mix(gpHash(i + vec3(0,1,0)), gpHash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(gpHash(i + vec3(0,0,1)), gpHash(i + vec3(1,0,1)), f.x),
                           mix(gpHash(i + vec3(0,1,1)), gpHash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          float gpInkMask(float a) {
            float n = gpNoise(vPaintPos * 2.3) * 0.6 + gpNoise(vPaintPos * 6.1) * 0.4;
            return smoothstep(0.47, 0.53, a + (n - 0.5) * 0.32);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float gpM1 = gpInkMask(vPaint.x);
          float gpM2 = gpInkMask(vPaint.y);
          float gpInk = max(gpM1, gpM2);
          vec3 gpTeam = gpM1 >= gpM2 ? uTeam1 : uTeam2;
          float gpSheen = 0.85 + 0.15 * gpNoise(vPaintPos * 11.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, gpTeam * gpSheen, gpInk);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.16, gpInk);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += gpTeam * gpInk * 0.12;`
        );
    };
    const prevKey = mat.customProgramCacheKey?.bind(mat);
    mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|paint';
    mat.needsUpdate = true;
  }

  setTeamColors(c1, c2) {
    this.uniforms.uTeam1.value.set(c1);
    this.uniforms.uTeam2.value.set(c2);
  }

  /**
   * Paint a sphere of ink at a world point. Returns area newly owned by `team`.
   */
  splat(point, radius, team) {
    if (team !== 1 && team !== 2) return 0;
    let gained = 0;
    for (const pd of this.planets) {
      const pl = pd.planet;
      _p.subVectors(point, pl.center);
      const d = _p.length();
      if (d > pl.r + pl.amp + radius + 0.5 || d < pl.r - radius - 1) continue;
      gained += this._splatPlanet(pd, _p, radius, team);
    }
    return gained;
  }

  _splatPlanet(pd, local, radius, team) {
    const r = Math.max(1e-3, local.length());
    const lat = Math.acos(Math.max(-1, Math.min(1, local.y / r)));
    const lon = Math.atan2(local.z, local.x) + Math.PI;
    const R = pd.planet.r;
    const ang = Math.min(Math.PI, (radius + 0.6) / Math.max(1, R - 0.5));
    const i0 = Math.max(0, Math.floor(((lat - ang) / Math.PI) * NLAT));
    const i1 = Math.min(NLAT - 1, Math.floor(((lat + ang) / Math.PI) * NLAT));
    const sinLat = Math.max(0.05, Math.min(Math.sin(Math.max(0, lat - ang)), Math.sin(Math.min(Math.PI, lat + ang))));
    const fullRing = lat - ang <= 0 || lat + ang >= Math.PI || ang / sinLat > Math.PI;
    const dLon = fullRing ? Math.PI : ang / sinLat;
    const j0 = Math.floor(((lon - dLon) / (Math.PI * 2)) * NLON);
    const j1 = Math.floor(((lon + dLon) / (Math.PI * 2)) * NLON);
    const r2 = radius * radius;
    const inner = radius * 0.62;
    const lx = local.x, ly = local.y, lz = local.z;
    const P = pd.paint, X = pd.px, O = pd.owner, A = pd.vArea;
    const mine = team === 1 ? 0 : 1, other = 1 - mine;
    let gained = 0;
    let touched = false;
    for (let i = i0; i <= i1; i++) {
      const jStart = fullRing ? 0 : j0, jEnd = fullRing ? NLON - 1 : j1;
      for (let jj = jStart; jj <= jEnd; jj++) {
        const j = ((jj % NLON) + NLON) % NLON;
        const list = pd.buckets[i * NLON + j];
        for (let k = 0; k < list.length; k++) {
          const v = list[k];
          const dx = X[v * 3] - lx, dy = X[v * 3 + 1] - ly, dz = X[v * 3 + 2] - lz;
          const dd = dx * dx + dy * dy + dz * dz;
          if (dd > r2) continue;
          const dist = Math.sqrt(dd);
          const amt = dist <= inner ? 1 : 1 - ((dist - inner) / (radius - inner)) * 0.55;
          const m = P[v * 2 + mine];
          if (amt <= m && P[v * 2 + other] <= 1 - amt) continue;
          P[v * 2 + mine] = Math.max(m, amt);
          P[v * 2 + other] = Math.min(P[v * 2 + other], 1 - amt);
          touched = true;
          const prevOwner = O[v];
          const newOwner = P[v * 2] > 0.5 ? 1 : P[v * 2 + 1] > 0.5 ? 2 : 0;
          if (newOwner !== prevOwner) {
            if (prevOwner === 1) pd.area1 -= A[v];
            else if (prevOwner === 2) pd.area2 -= A[v];
            if (newOwner === 1) pd.area1 += A[v];
            else if (newOwner === 2) pd.area2 += A[v];
            if (newOwner === team) gained += A[v];
            O[v] = newOwner;
          }
        }
      }
    }
    if (touched) pd.dirty = true;
    return gained;
  }

  /** Team owning the ink nearest to a world point lying on (or just above) a planet surface. */
  teamAt(point, maxDist = 1.0) {
    for (const pd of this.planets) {
      const pl = pd.planet;
      _p.subVectors(point, pl.center);
      const d = _p.length();
      if (d < 1e-3) continue;
      const dir = _p.clone().multiplyScalar(1 / d);
      const surf = pl.surfaceRadius(dir);
      if (Math.abs(d - surf) > maxDist) continue;
      // nearest vertex in the bucket and its neighbours
      const lat = Math.acos(Math.max(-1, Math.min(1, dir.y)));
      const lon = Math.atan2(dir.z, dir.x) + Math.PI;
      const bi = Math.min(NLAT - 1, Math.floor((lat / Math.PI) * NLAT));
      const bj = Math.min(NLON - 1, Math.floor((lon / (Math.PI * 2)) * NLON));
      const lx = dir.x * surf, ly = dir.y * surf, lz = dir.z * surf;
      let best = -1, bd = Infinity;
      for (let i = Math.max(0, bi - 1); i <= Math.min(NLAT - 1, bi + 1); i++) {
        for (let jj = bj - 1; jj <= bj + 1; jj++) {
          const j = ((jj % NLON) + NLON) % NLON;
          const list = pd.buckets[i * NLON + j];
          for (let k = 0; k < list.length; k++) {
            const v = list[k];
            const dx = pd.px[v * 3] - lx, dy = pd.px[v * 3 + 1] - ly, dz = pd.px[v * 3 + 2] - lz;
            const dd = dx * dx + dy * dy + dz * dz;
            if (dd < bd) { bd = dd; best = v; }
          }
        }
      }
      if (best < 0) return TEAM_NONE;
      return pd.owner[best];
    }
    return TEAM_NONE;
  }

  coverage() {
    let a1 = 0, a2 = 0;
    for (const pd of this.planets) { a1 += pd.area1; a2 += pd.area2; }
    return { t1: a1 / this.totalArea, t2: a2 / this.totalArea };
  }

  planetCoverage() {
    return this.planets.map((pd) => ({ t1: pd.area1 / pd.area, t2: pd.area2 / pd.area }));
  }

  /** Random surface point (area-weighted). filter(team) may reject points. */
  randomSurfacePoint(rng = Math.random, filter = null, tries = 24) {
    for (let t = 0; t < tries; t++) {
      let r = rng() * this.totalArea;
      let pd = this.planets[0];
      for (const q of this.planets) { r -= q.area; if (r <= 0) { pd = q; break; } }
      const v = Math.floor(rng() * pd.n);
      const team = pd.owner[v];
      if (filter && !filter(team)) continue;
      const point = new THREE.Vector3(pd.px[v * 3], pd.px[v * 3 + 1], pd.px[v * 3 + 2]).add(pd.planet.center);
      const normal = new THREE.Vector3(pd.px[v * 3], pd.px[v * 3 + 1], pd.px[v * 3 + 2]).normalize();
      return { planet: pd.planet, point, normal, team };
    }
    return null;
  }

  update() {
    for (const pd of this.planets) {
      if (pd.dirty) {
        pd.attr.needsUpdate = true;
        pd.dirty = false;
      }
    }
  }

  reset() {
    for (const pd of this.planets) {
      pd.paint.fill(0);
      pd.owner.fill(0);
      pd.area1 = 0;
      pd.area2 = 0;
      pd.dirty = true;
    }
  }

  /** Blend two colours for UI (e.g. planet pie) */
  static mix(a, b, t) {
    _c1.set(a); _c2.set(b);
    return '#' + _c1.lerp(_c2, t).getHexString();
  }
}
