import * as THREE from 'three';
import { Planet } from './planet.js';
import { Body } from '../game/body.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { decorGeometries, decorMaterials } from './decor.js';
import { softDotTexture } from '../util/textures.js';
import { raySphere, clamp, mulberry32 } from '../util/math.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Evenly spread directions on a sphere (Fibonacci lattice), with a rotation offset. */
function fibonacciDirs(n, offset = 0) {
  const out = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = ga * i + offset;
    out.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r));
  }
  return out;
}

export class Arena {
  constructor(scene, map) {
    this.scene = scene;
    this.map = map;
    this.root = new THREE.Group();
    this.root.name = `arena-${map.id}`;
    scene.add(this.root);
    this.planets = map.planets.map((def, i) => new Planet(def, i, map.seed));
    this.wells = []; // temporary gravity wells: { pos, radius, pull }
    this.time = 0;
    this.blackHole = null;
    if (map.blackHole) {
      const bh = map.blackHole;
      this.blackHole = { pos: new THREE.Vector3().fromArray(bh.pos), r: bh.r, strength: bh.strength, field: bh.field };
    }
    this._build();
  }

  _build() {
    const rnd = mulberry32(this.map.seed * 7 + 1);
    // team spawns around each base planet, away from its launch pad; launch pads
    this.spawns = [[], []];
    this.pearls = [];
    this.pads = [];
    const protectedPts = [];
    (this.map.bases || []).forEach((b, ti) => {
      const p = this.planets[b.planet];
      const padDir = new THREE.Vector3().fromArray(b.pad).normalize();
      this.pads.push({ planet: p, dir: padDir, target: this.planets[b.target], team: ti + 1, pos: new THREE.Vector3(), base: true });
      protectedPts.push(p.surfacePoint(padDir, new THREE.Vector3()));
      for (const d of fibonacciDirs(10, rnd() * 6)) {
        if (d.dot(padDir) > 0.35) continue; // keep the pad side free
        this.spawns[ti].push({ planet: p, dir: d });
        protectedPts.push(p.surfacePoint(d, new THREE.Vector3()));
      }
    });
    for (const pd of this.map.pads || []) {
      const p = this.planets[pd.planet];
      const dir = new THREE.Vector3().fromArray(pd.dir).normalize();
      this.pads.push({ planet: p, dir, target: this.planets[pd.target], team: 0, pos: new THREE.Vector3(), base: false });
      protectedPts.push(p.surfacePoint(dir, new THREE.Vector3()));
    }
    for (const p of this.planets) this.root.add(p.build(protectedPts));
    this._buildAnchors();
    this._buildPads();
    if (this.blackHole) this._buildBlackHole();
  }

  _buildPads() {
    const ringGeo = new THREE.RingGeometry(0.75, 1.25, 40, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const discGeo = new THREE.CircleGeometry(0.78, 40);
    discGeo.rotateX(-Math.PI / 2);
    const chevGeo = new THREE.ConeGeometry(0.28, 0.5, 3);
    this.padUniforms = { uTime: GLOBAL_UNIFORMS.uTime };
    for (const pad of this.pads) {
      const g = new THREE.Group();
      const color = new THREE.Color(pad.team ? '#ffffff' : '#7fe8ff');
      const ringMat = new THREE.MeshStandardMaterial({ color: 0x223355, emissive: color, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.3 });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.06;
      g.add(ring);
      const discMat = new THREE.ShaderMaterial({
        uniforms: { uTime: GLOBAL_UNIFORMS.uTime, uColor: { value: color.clone() } },
        vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `varying vec2 vP; uniform float uTime; uniform vec3 uColor;
          void main(){ float r = length(vP) / 0.78; float w = sin(r * 14.0 - uTime * 6.0) * 0.5 + 0.5;
            float a = (0.25 + 0.55 * w) * smoothstep(1.0, 0.85, r);
            gl_FragColor = vec4(uColor * (0.6 + w), a); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = 0.07;
      g.add(disc);
      const chev = new THREE.Mesh(chevGeo, ringMat);
      chev.position.y = 0.9;
      g.add(chev);
      pad.group = g;
      pad.ringMat = ringMat;
      pad.discMat = discMat;
      pad.chev = chev;
      this.root.add(g);
    }
    this._placePads(0);
  }

  _placePads(t) {
    for (const pad of this.pads) {
      pad.planet.surfacePoint(pad.dir, pad.pos, 0.02);
      pad.group.position.copy(pad.pos);
      pad.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pad.dir);
      pad.chev.position.y = 0.9 + Math.sin(t * 4) * 0.15;
      pad.chev.rotation.y = t * 2;
    }
  }

  setTeamColors(c1, c2) {
    for (const pad of this.pads) {
      if (!pad.team) continue;
      const col = new THREE.Color(pad.team === 1 ? c1 : c2);
      pad.ringMat.emissive.copy(col);
      pad.discMat.uniforms.uColor.value.copy(col);
    }
  }

  /** The pad a grounded body stands on, or null. */
  padAt(pos, maxDist = 1.5) {
    for (const pad of this.pads) {
      if (pad.pos.distanceToSquared(pos) < (maxDist + 0.55) * (maxDist + 0.55)) return pad;
    }
    return null;
  }

  /** Initial velocity that throws a body from a pad onto its target planet (solved by simulation). */
  padLaunchVelocity(pad, out = new THREE.Vector3()) {
    if (!pad.launch) pad.launch = this._solveLaunch(pad);
    return out.copy(pad.launch);
  }

  /**
   * Search launch velocities and keep the slowest one that lands on the target planet within
   * a few seconds, simulating the real body physics in this arena's gravity.
   */
  _solveLaunch(pad) {
    const body = new Body();
    const inp = { moveX: 0, moveY: 0, fwd: new THREE.Vector3(1, 0, 0), look: new THREE.Vector3(1, 0, 0), eye: new THREE.Vector3() };
    const start = pad.pos.clone().addScaledVector(pad.dir, 0.6);
    const target = pad.target;
    const aimDir = new THREE.Vector3().subVectors(start, target.center).normalize();
    const aim = target.center.clone().addScaledVector(aimDir, target.r);
    const toAim = new THREE.Vector3().subVectors(aim, start);
    const dist = toAim.length();
    toAim.normalize();
    let best = null;
    const savedT = this.time;
    for (let speed = 12; speed <= 44 && !best; speed += 2) {
      for (let lift = 0; lift <= 1.6 && !best; lift += 0.2) {
        const v = toAim.clone().addScaledVector(pad.dir, lift).normalize().multiplyScalar(speed);
        body.placeAt(start, pad.dir);
        body.vel.copy(v);
        body.grounded = false;
        body.launched = true;
        let ok = false;
        for (let i = 0; i < 4.5 * 120; i++) {
          body.step(inp, this, 1 / 120);
          let dead = false;
          for (const e of body.events) if (e.type === 'void' || e.type === 'blackhole') dead = true;
          body.events.length = 0;
          if (dead) break;
          if (body.grounded && i > 20) { ok = body.groundPlanet === target; break; }
        }
        if (ok) best = v;
      }
    }
    this.time = savedT;
    if (!best) {
      // fallback: straight shot with lift, proportional to distance
      best = toAim.clone().multiplyScalar(Math.min(34, 10 + dist * 0.62)).addScaledVector(pad.dir, 9);
    }
    return best;
  }


  _buildAnchors() {
    const geos = decorGeometries();
    const mats = decorMaterials();
    this.anchors = [];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3d4a6a, roughness: 0.85, flatShading: true });
    const glowMat = new THREE.SpriteMaterial({ map: softDotTexture(), color: 0xff7ae0, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const a of this.map.anchors || []) {
      const g = new THREE.Group();
      g.position.fromArray(a);
      const rock = new THREE.Mesh(geos.rock[1], rockMat);
      rock.scale.set(1.6, 1.2, 1.6);
      rock.position.y = -0.55;
      g.add(rock);
      const an = new THREE.Mesh(geos.anemone, mats.anemone);
      an.scale.setScalar(1.8);
      an.position.y = -0.1;
      g.add(an);
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(3.2);
      glow.position.y = 0.5;
      g.add(glow);
      // orient: anemone faces away from the nearest planet so it reads as "stuck" in the current
      let best = null, bd = Infinity;
      for (const p of this.planets) {
        const dd = p.center.distanceTo(g.position) - p.r;
        if (dd < bd) { bd = dd; best = p; }
      }
      if (best) {
        _d.subVectors(g.position, best.center).normalize();
        g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _d);
      }
      this.root.add(g);
      this.anchors.push({ pos: g.position.clone(), group: g, glow, r: 1.3 });
    }
  }

  _buildBlackHole() {
    const bh = this.blackHole;
    const g = new THREE.Group();
    g.position.copy(bh.pos);
    const core = new THREE.Mesh(new THREE.SphereGeometry(bh.r, 48, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    g.add(core);
    this.bhUniforms = { uTime: GLOBAL_UNIFORMS.uTime, uInner: { value: bh.r * 1.1 }, uOuter: { value: bh.r * 5.5 } };
    const disk = new THREE.Mesh(
      new THREE.RingGeometry(bh.r * 1.1, bh.r * 5.5, 160, 4),
      new THREE.ShaderMaterial({
        uniforms: this.bhUniforms,
        vertexShader: /* glsl */ `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; uniform float uTime; uniform float uInner; uniform float uOuter;
          void main(){
            float r = length(vP);
            float a = atan(vP.y, vP.x);
            float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);
            float swirl = sin(a * 5.0 + r * 1.7 - uTime * 2.6) * 0.5 + 0.5;
            float swirl2 = sin(a * 11.0 - r * 2.9 - uTime * 3.7) * 0.5 + 0.5;
            float band = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.08, t);
            vec3 hot = vec3(1.0, 0.85, 1.0);
            vec3 mid = vec3(0.75, 0.35, 1.0);
            vec3 cold = vec3(0.15, 0.4, 1.0);
            vec3 col = mix(hot, mid, smoothstep(0.0, 0.35, t));
            col = mix(col, cold, smoothstep(0.35, 1.0, t));
            float k = band * (0.45 + 0.55 * swirl * (0.6 + 0.4 * swirl2));
            gl_FragColor = vec4(col * k * 3.2, k);
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    disk.rotation.x = -Math.PI / 2 + 0.35;
    g.add(disk);
    this.bhDisk = disk;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(bh.r * 1.9, 48, 24),
      new THREE.ShaderMaterial({
        uniforms: { uTime: GLOBAL_UNIFORMS.uTime },
        vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: /* glsl */ `varying vec3 vN; varying vec3 vV; uniform float uTime;
          void main(){ float f = pow(clamp(1.0 - abs(dot(vN, vV)), 0.0, 1.0), 2.5); gl_FragColor = vec4(vec3(0.7,0.4,1.0) * f * (1.6 + 0.4*sin(uTime*3.0)), f); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
      })
    );
    g.add(halo);
    this.root.add(g);
    this.bhGroup = g;
  }

  update(t, dt) {
    this.time = t;
    for (const p of this.planets) p.update(t, dt);
    this._placePads(t);
    for (const a of this.anchors) {
      a.glow.material.opacity = 0.4 + Math.sin(t * 2.2) * 0.1;
    }
    if (this.bhDisk) this.bhDisk.rotation.z = t * 0.15;
    // decay wells
    for (let i = this.wells.length - 1; i >= 0; i--) {
      if (this.wells[i].dead) this.wells.splice(i, 1);
    }
  }

  /**
   * Gravity at a point. Dominant planet sets "up"; the black hole competes; gravity wells add.
   * @returns {{acc:THREE.Vector3, up:THREE.Vector3|null, source:any, strength:number}}
   */
  gravityAt(pos, out) {
    out.acc.set(0, 0, 0);
    out.up = null;
    out.source = null;
    out.strength = 0;
    let best = 0;
    let bestPlanet = null;
    for (const p of this.planets) {
      const d = _v.subVectors(pos, p.center).length();
      if (d > p.fieldR) continue;
      const surf = p.r + 1.8;
      const f = d <= surf ? 1 : 1 - ((d - surf) / (p.fieldR - surf)) * 0.6;
      const s = p.g * f;
      if (s > best) { best = s; bestPlanet = p; }
    }
    let bhStrength = 0;
    if (this.blackHole) {
      const bh = this.blackHole;
      const d = Math.max(_w.subVectors(pos, bh.pos).length(), bh.r);
      if (d < bh.field) bhStrength = Math.min(70, bh.strength / (d * d)) * (1 - d / bh.field * 0.3);
    }
    if (bhStrength > best) {
      _d.subVectors(this.blackHole.pos, pos).normalize();
      out.acc.copy(_d).multiplyScalar(bhStrength);
      out.up = _d.clone().negate();
      out.source = this.blackHole;
      out.strength = bhStrength;
    } else if (bestPlanet) {
      _d.subVectors(bestPlanet.center, pos).normalize();
      out.acc.copy(_d).multiplyScalar(best);
      out.up = _d.clone().negate();
      out.source = bestPlanet;
      out.strength = best;
      if (bhStrength > 0) {
        // the hole still tugs a little everywhere in its field
        _w.subVectors(this.blackHole.pos, pos).normalize();
        out.acc.addScaledVector(_w, bhStrength * 0.25);
      }
    }
    for (const w of this.wells) {
      if (!w.active) continue;
      const d = _v.subVectors(w.pos, pos).length();
      if (d < w.radius && d > 0.05) {
        const k = w.pull * (1 - d / w.radius) + w.pull * 0.25;
        out.acc.addScaledVector(_v.normalize(), k);
      }
    }
    return out;
  }

  /**
   * Ray vs planets, obstacles, black hole and (optionally) anchors.
   * @returns {null|{t:number, point:THREE.Vector3, normal:THREE.Vector3, kind:string, planet?:Planet, anchor?:object}}
   */
  raycast(origin, dir, maxDist = 200, withAnchors = false) {
    let bestT = maxDist;
    let hit = null;
    for (const p of this.planets) {
      let t = raySphere(origin, dir, p.center, p.r + p.amp * 0.5);
      if (t < bestT) {
        // refine against the displaced surface
        _v.copy(origin).addScaledVector(dir, t).sub(p.center).normalize();
        const R = p.surfaceRadius(_v);
        const t2 = raySphere(origin, dir, p.center, R);
        if (t2 < Infinity) t = t2;
        if (t < bestT) { bestT = t; hit = { kind: 'planet', planet: p }; }
      }
      for (const o of p.obstacles) {
        _w.copy(o.local).add(p.center);
        const to = raySphere(origin, dir, _w, o.r);
        if (to < bestT) { bestT = to; hit = { kind: 'obstacle', planet: p, center: _w.clone(), r: o.r }; }
      }
    }
    if (this.blackHole) {
      const t = raySphere(origin, dir, this.blackHole.pos, this.blackHole.r);
      if (t < bestT) { bestT = t; hit = { kind: 'blackhole' }; }
    }
    if (withAnchors) {
      for (const a of this.anchors) {
        const t = raySphere(origin, dir, a.pos, a.r);
        if (t < bestT) { bestT = t; hit = { kind: 'anchor', anchor: a }; }
      }
    }
    if (!hit) return null;
    hit.t = bestT;
    hit.point = origin.clone().addScaledVector(dir, bestT);
    if (hit.kind === 'planet') hit.normal = hit.point.clone().sub(hit.planet.center).normalize();
    else if (hit.kind === 'obstacle') hit.normal = hit.point.clone().sub(hit.center).normalize();
    else if (hit.kind === 'anchor') hit.normal = hit.point.clone().sub(hit.anchor.pos).normalize();
    else hit.normal = hit.point.clone().sub(this.blackHole.pos).normalize();
    return hit;
  }

  /** True if nothing solid between a and b. */
  lineOfSight(a, b) {
    _d.subVectors(b, a);
    const len = _d.length();
    if (len < 1e-4) return true;
    _d.multiplyScalar(1 / len);
    for (const p of this.planets) {
      if (raySphere(a, _d, p.center, p.r - 0.2) < len) return false;
      for (const o of p.obstacles) {
        _w.copy(o.local).add(p.center);
        if (raySphere(a, _d, _w, o.r * 0.9) < len) return false;
      }
    }
    if (this.blackHole && raySphere(a, _d, this.blackHole.pos, this.blackHole.r) < len) return false;
    return true;
  }

  /**
   * Push a sphere (pos, radius) out of all solids, cancel inward velocity relative to the
   * solid (planets carry their orbital velocity). Returns ground info relative to `up`.
   */
  resolveSphere(pos, vel, radius, up, out) {
    out.grounded = false;
    out.planet = null;
    out.normal.set(0, 0, 0);
    out.killed = false;
    out.impact = 0;
    for (const p of this.planets) {
      _v.subVectors(pos, p.center);
      const d = _v.length();
      if (d > p.r + p.amp + radius + 0.5) {
        // fast path: also check obstacles only when near the planet
        if (d > p.r + 6) continue;
      }
      if (d > 1e-5) {
        _v.multiplyScalar(1 / d);
        const R = p.surfaceRadius(_v) + radius;
        if (d < R) {
          pos.copy(p.center).addScaledVector(_v, R);
          this._cancelInto(vel, _v, p.vel, out);
          if (!up || _v.dot(up) > 0.55) {
            out.grounded = true;
            out.planet = p;
            out.normal.copy(_v);
          }
        }
      }
      for (const o of p.obstacles) {
        _w.copy(o.local).add(p.center);
        _d.subVectors(pos, _w);
        const dd = _d.length();
        const R = o.r + radius;
        if (dd < R && dd > 1e-5) {
          _d.multiplyScalar(1 / dd);
          pos.copy(_w).addScaledVector(_d, R);
          this._cancelInto(vel, _d, p.vel, out);
          if (up && _d.dot(up) > 0.65) {
            out.grounded = true;
            out.planet = p;
            out.normal.copy(_d);
          }
        }
      }
    }
    if (this.blackHole) {
      const d = pos.distanceTo(this.blackHole.pos);
      if (d < this.blackHole.r + radius * 0.5) out.killed = true;
    }
    return out;
  }

  _cancelInto(vel, n, surfVel, out) {
    // relative velocity
    _w.copy(vel).sub(surfVel);
    const vn = _w.dot(n);
    if (vn < 0) {
      out.impact = Math.max(out.impact, -vn);
      _w.addScaledVector(n, -vn);
      vel.copy(_w).add(surfVel);
    }
  }

  /** Pick a spawn point on a team's base (team 1 or 2); avoids the spot used last. */
  pickSpawn(team, rnd = Math.random) {
    const list = this.spawns[(team === 2 ? 1 : 0)] || [];
    if (!list.length) {
      const p = this.planets[0];
      const d = new THREE.Vector3(0, 1, 0);
      return { pos: p.surfacePoint(d, new THREE.Vector3(), 0.7), up: d, planet: p };
    }
    const s = list[Math.floor(rnd() * list.length)];
    const pos = s.planet.surfacePoint(s.dir, new THREE.Vector3(), 0.7);
    return { pos, up: s.dir.clone(), planet: s.planet };
  }

  /** World bounds for "lost in the void" checks. */
  get boundsRadius() {
    let m = 0;
    for (const p of this.planets) {
      const c = p.orbit ? p.orbit.center.length() + p.orbit.radius : p.center.length();
      m = Math.max(m, c + p.r);
    }
    return m + 45;
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.();
      if (o.isInstancedMesh) o.dispose?.();
    });
  }
}

export { fibonacciDirs, clamp };
