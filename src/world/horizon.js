import * as T from 'three';
import { mulberry32 } from '../util/math.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { waterTexture } from '../render/water.js';
import { HALF_X, HALF_Z } from './courts.js';
import { limb, lump, merged, tinted } from './reef.js';

const V = T.Vector3, SEA = -1.7, FAR = 470;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const c = (hex) => new T.Color(hex);

const LANDS = {
  shallow: { grass: c('#4fae3a'), grass2: c('#2f8a3f'), rock: c('#a39a8c'), rock2: c('#6f7480'), sand: c('#f4e2b4'), fall: c('#e8fbff'), leaf: c('#58b832') },
  reef: { grass: c('#b8743a'), grass2: c('#8a4a3e'), rock: c('#b8583c'), rock2: c('#6e3348'), sand: c('#f2b878'), fall: c('#ffd9b0'), leaf: c('#5e8a3c') },
  abyss: { grass: c('#5a48c8'), grass2: c('#3a2a96'), rock: c('#4a3a9a'), rock2: c('#2a1c66'), sand: c('#7a68e0'), fall: c('#7af0ff'), leaf: c('#7a4ae8') },
};

/** Couleur par facette, selon la pente et l'altitude. */
function paintLand(g, land, rng) {
  const flat = g.toNonIndexed(); g.dispose();
  flat.computeVertexNormals();
  const p = flat.attributes.position, n = flat.attributes.normal, colors = new Float32Array(p.count * 3), col = new T.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, up = Math.abs(n.getY(i));
    if (y < SEA + 2.2 && up > .5) col.copy(land.sand);
    else if (up > .55) col.copy(land.grass).lerp(land.grass2, rng());
    else col.copy(land.rock).lerp(land.rock2, .5 + .5 * Math.sin(y * .75 + rng() * 1.4));
    for (let k = 0; k < 3; k++) col.toArray(colors, (i + k) * 3);
  }
  flat.setAttribute('color', new T.BufferAttribute(colors, 3));
  flat.deleteAttribute('uv');
  return flat;
}

/** Île à falaises : grille polaire dont le profil donne plateau, à-pic puis plage. */
function island(rng, x, z, r, h, land, { floating = 0 } = {}) {
  const a1 = rng() * 6, a2 = rng() * 6, RINGS = 11, SEGMENTS = 34, points = [], index = [];
  const rim = (a) => 1 + .2 * Math.sin(a * 2 + a1) + .1 * Math.sin(a * 5 + a2) + .045 * Math.sin(a * 11 + a1);
  const surface = (t, a) => {
    const ridge = .78 + .16 * Math.sin(a * 3 + a2) + .07 * Math.sin(a * 7 + a1);
    const y = h * (ridge * (1 - .35 * t) * (1 - smooth(.52, .74, t)) + .2 * (1 - smooth(.72, .9, t))) + (1 - t) * h * .16 * Math.sin(t * 9 + a * 2);
    const s = r * t * rim(a);
    return new V(x + Math.cos(a) * s, SEA + floating + y - 1.2 * smooth(.85, 1, t) + .4, z + Math.sin(a) * s);
  };
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j < SEGMENTS; j++) points.push(...surface(i / RINGS, j / SEGMENTS * Math.PI * 2).toArray());
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEGMENTS; j++) {
    const a = i * SEGMENTS + j, b = i * SEGMENTS + (j + 1) % SEGMENTS, d = a + SEGMENTS, e = b + SEGMENTS;
    index.push(a, b, d, b, e, d);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3)); g.setIndex(index);
  const parts = [paintLand(g, land, rng)];
  if (floating) parts.push(paintLand(new T.ConeGeometry(r * .92, h * 1.3, 13, 4).rotateX(Math.PI).translate(x, SEA + floating - h * .65 + .4, z), { ...land, grass: land.rock, grass2: land.rock2 }, rng));
  return { parts, surface };
}

/** Rideau d'eau qui descend la face tournée vers l'arène. */
function fall(surface, angle, width, bottom) {
  const steps = 9, points = [], uv = [], index = [];
  for (let i = 0; i <= steps; i++) {
    const t = .5 + .34 * (i / steps), p = surface(t, angle), out = new V(Math.cos(angle), 0, Math.sin(angle)), side = new V(-out.z, 0, out.x);
    if (i === steps) p.y = bottom;
    p.addScaledVector(out, .9 + i * .16); p.y += i < 2 ? .5 : 0;
    for (const s of [-1, 1]) { points.push(...p.clone().addScaledVector(side, s * width * (.42 + .1 * i / steps)).toArray()); uv.push(s * width * .5, -p.y); }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  return g;
}

function palm(rng, at, size, land) {
  const parts = [], lean = rng() * 6.28, bend = .16 + rng() * .2;
  const mid = at.clone().add(new V(Math.cos(lean) * size * bend * .4, size * .55, Math.sin(lean) * size * bend * .4));
  const top = at.clone().add(new V(Math.cos(lean) * size * bend, size, Math.sin(lean) * size * bend)), trunk = c('#9a7350');
  parts.push(tinted(limb(at, mid, size * .05, size * .038, 5), () => trunk), tinted(limb(mid, top, size * .038, size * .03, 5), () => trunk));
  const points = [], colors = [], light = land.leaf.clone().multiplyScalar(1.25), dark = land.leaf.clone().multiplyScalar(.6);
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * 6.28 + rng() * .4, out = new V(Math.cos(a), 0, Math.sin(a)), side = new V(-out.z, 0, out.x), L = size * (.46 + rng() * .12);
    const rib = [0, .4, .75, 1].map((t) => top.clone().addScaledVector(out, L * t).add(new V(0, L * (.42 * t - .85 * t * t), 0))), w = [.02, .15, .12, 0];
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      const p = rib[i], q = rib[i + 1], pe = p.clone().addScaledVector(side, s * w[i] * L).add(new V(0, -w[i] * L * .5, 0)), qe = q.clone().addScaledVector(side, s * w[i + 1] * L).add(new V(0, -w[i + 1] * L * .5, 0));
      for (const v of [p, pe, q, pe, qe, q]) { points.push(v.x, v.y, v.z); (s > 0 ? light : dark).toArray(colors, colors.length); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3)); g.setAttribute('color', new T.Float32BufferAttribute(colors, 3)); g.computeVertexNormals();
  parts.push(g);
  return parts;
}

const bush = (rng, at, size, land) => tinted(new T.IcosahedronGeometry(size, 1).scale(1, .72, 1).translate(at.x, at.y + size * .3, at.z), (p) => land.leaf.clone().multiplyScalar(.55 + .5 * smooth(-.3, .9, (p.y - at.y) / size) + rng() * .12));
const block = (x, y, z, w, h, d, hex, turn = 0) => tinted(new T.BoxGeometry(w, h, d).translate(0, y, 0).rotateY(turn).translate(x, 0, z), () => c(hex));

function crystal(rng, at, height, hue) {
  const r = height * .13, body = new T.CylinderGeometry(r, r * .72, height * .72, 6).translate(0, height * .36, 0), tip = new T.ConeGeometry(r, height * .3, 6).translate(0, height * .87, 0);
  const g = merged([body, tip]).toNonIndexed();
  g.deleteAttribute('uv');
  const colors = [], base = c(hue), low = base.clone().multiplyScalar(.12), col = new T.Color(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) col.setScalar(.45 + rng() * .85);
    const glow = low.clone().lerp(base, smooth(0, 1, p.getY(i) / height));
    colors.push(glow.r * col.r, glow.g * col.r, glow.b * col.r);
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return g.rotateZ((rng() - .5) * .7).rotateX((rng() - .5) * .7).translate(at.x, at.y, at.z);
}

const SEA_VERT = /* glsl */ `
varying vec3 vSea;
void main() { vSea = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vSea, 1.0); }`;
const seaFragment = (range) => /* glsl */ `//@mer
varying vec3 vSea;
uniform samplerCube uSky;
uniform sampler2D uWaterTex;
uniform vec3 uDeep, uShore, uSunDir, uSunColor;
uniform vec2 uHalf;
uniform float uTime;
vec3 sky(vec3 d) { vec3 s = textureCube(uSky, d).rgb; return s * s * ${range.toFixed(1)}; }
void main() {
  vec3 toSea = vSea - cameraPosition; float far = length(toSea); vec3 eye = toSea / far;
  vec2 p = vSea.xz;
  vec4 a = texture2D(uWaterTex, p * .021 + uTime * vec2(.006, .004)), b = texture2D(uWaterTex, p * .047 - uTime * vec2(.005, .009));
  float calm = 1.0 / (1.0 + far * .012);
  vec3 n = normalize(vec3((a.g - .5) * .5 + (b.g - .5) * .4, 1.0, (a.b - .5) * .28 + (b.g - a.g) * .4) * vec3(calm, 1.0, calm));
  float fresnel = .04 + .8 * pow(1.0 - max(dot(-eye, n), 0.0), 4.0);
  vec3 ray = reflect(eye, n); ray.y = abs(ray.y) + .02;
  vec2 q = max(abs(p) - uHalf, 0.0);
  float shallow = exp(-length(q) * .035);
  vec3 body = mix(uDeep, uShore, shallow * .85 + .12 * a.g);
  body += uShore * min(a.r, b.r) * 1.6 * shallow;
  vec3 col = mix(body, sky(ray), fresnel);
  col += uSunColor * pow(max(dot(ray, uSunDir), 0.0), 220.0) * 2.2 * calm;
  // La mer rejoint exactement la couleur du ciel à l'horizon : pas de couture.
  col = mix(col, sky(normalize(vec3(eye.x, .004, eye.z))), smoothstep(150.0, ${(FAR - 30).toFixed(1)}, length(p)));
  gl_FragColor = vec4(col, 1.0);
}`;

/** Disque de mer troué à l'emplacement de l'arène. */
function seaGeometry(x0, z0) {
  const rings = [0, .03, .08, .18, .4, 1], N = 72, points = [], index = [];
  for (const t of rings) for (let j = 0; j < N; j++) {
    const a = j / N * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), edge = Math.min(x0 / Math.abs(dx || 1e-9), z0 / Math.abs(dz || 1e-9)), r = edge + (FAR - edge) * t;
    points.push(dx * r, 0, dz * r);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * N + j, b = i * N + (j + 1) % N; index.push(a, b, a + N, b, b + N, a + N);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3)); g.setIndex(index);
  return g;
}

export function buildHorizon(name, preset, sky) {
  const land = LANDS[name] || LANDS.shallow, rng = mulberry32(name.length * 97 + 5), group = new T.Group();
  const solid = [], glow = [], falls = [];
  const night = name === 'abyss', dusk = name === 'reef';

  // Quai périphérique : masque la jonction entre l'arène et la mer.
  const stone = night ? '#6a5cc0' : dusk ? '#d9a582' : '#e9e2d6', trim = night ? '#2a1c66' : dusk ? '#6a2f48' : '#23356c';
  for (const s of [-1, 1]) for (const [w, d, x, z] of [[HALF_X * 2 + 14, 6, 0, s * (HALF_Z + 4)], [6, HALF_Z * 2 + 2, s * (HALF_X + 4), 0]])
    solid.push(block(x, -1.45, z, w, 1.9, d, stone), block(x, -2.1, z, w + .3, .8, d + .3, trim));

  // Couronne d'îles : proches et hautes sur les côtés, plus basses dans l'axe des camps.
  const isles = night ? 9 : 11;
  for (let i = 0; i < isles; i++) {
    const a = (i + .5 * rng()) / isles * Math.PI * 2 + .2, near = i % 3 === 0, dist = near ? (dusk ? 168 : 135) + rng() * 25 : 190 + rng() * 110;
    const r = (near ? 24 : 34) + rng() * 20, h = (dusk ? 34 : 24) + rng() * (near ? 16 : 34), x = Math.cos(a) * dist, z = Math.sin(a) * dist;
    const floating = night && i % 2 ? 16 + rng() * 26 : 0, slim = dusk && i % 2 ? .5 : 1;
    const { parts, surface } = island(rng, x, z, r * slim, h, land, { floating });
    solid.push(...parts);
    const facing = Math.atan2(-z, -x);
    if (i % 3 !== 2 || night) {
      const width = 5 + rng() * 5, foot = surface(.84, facing), bottom = floating ? SEA : SEA + .4;
      falls.push(fall(surface, facing, width, bottom));
      if (near) falls.push(fall(surface, facing + .42, width * .45, bottom));
      if (!floating) for (let k = 0; k < 7; k++) {
        const s = 1.4 + rng() * 1.9, q = (rng() - .5) * width * 1.5;
        solid.push(tinted(new T.IcosahedronGeometry(s, 0).scale(1, .55, 1).translate(foot.x + Math.cos(facing) * 2.5 - Math.sin(facing) * q, SEA + .3, foot.z + Math.sin(facing) * 2.5 + Math.cos(facing) * q), () => land.fall));
      }
    }
    for (let k = 0, n = near ? 16 : 11; k < n; k++) {
      const at = surface(.1 + rng() * .45, facing + (rng() - .5) * 3.4);
      if (night) glow.push(crystal(rng, at, 5 + rng() * 15, ['#9a5cff', '#35dcff', '#ff62d2'][k % 3]));
      else if (k % 2 && !(dusk && k % 4 === 1)) solid.push(...palm(rng, at, 11 + rng() * 6, land));
      else solid.push(bush(rng, at, 2.4 + rng() * 2.6, land));
    }
  }
  // Rochers bas entre les îles.
  for (let i = 0; i < 16; i++) {
    const a = rng() * 6.28, d = 100 + rng() * 60, s = 2 + rng() * 4;
    solid.push(paintLand(lump(rng, 1, .22).scale(s, s * .7, s).translate(Math.cos(a) * d, SEA + .3, Math.sin(a) * d), land, rng));
  }
  if (name === 'shallow') {
    // Grandes arches blanches de la cité, comme sur l'image de référence.
    for (const [x, z, R, turn] of [[64, -112, 46, .5], [-70, -128, 34, -.4], [-60, 116, 46, .5], [72, 126, 34, -.4], [128, 20, 40, 1.4]]) {
      const arc = (r, tube, hex, flat) => tinted(new T.TorusGeometry(r, tube, 7, 32, Math.PI).scale(1, .82, flat).rotateY(turn).translate(x, SEA - 1, z), () => c(hex));
      solid.push(arc(R, 2.5, '#f4efe6', 1.5), arc(R + 1.5, 1.6, '#24407f', 1.3), arc(R - 5, .7, '#f4efe6', 1));
    }
  } else if (dusk) {
    // Grues portuaires à contre-jour et arches rocheuses.
    for (const [x, z, h, turn] of [[88, -96, 44, .5], [-92, -88, 36, 2.3], [-86, 98, 44, 3.6], [94, 90, 36, 5.4]]) {
      const g = [], up = h + SEA;
      for (const s of [-1, 1]) for (const t of [-1, 1]) g.push(limb(new V(s * 6, SEA - 1, t * 4), new V(s * 2.4, up, t * 2), .8, .6, 4));
      for (let k = 1; k < 5; k++) { const y = SEA + h * k / 5, w = 6 - 3.6 * k / 5; for (const t of [-1, 1]) g.push(limb(new V(-w, y - 3, t * 3), new V(w, y + 3, t * 3), .3, .3, 4)); }
      g.push(new T.BoxGeometry(58, 2, 3).translate(14, up + 1, 0), new T.BoxGeometry(7, 5, 5).translate(-9, up + 2, 0), limb(new V(0, up, 0), new V(0, up + 13, 0), .8, .5, 4), limb(new V(0, up + 13, 0), new V(40, up + 2, 0), .25, .25, 4), limb(new V(0, up + 13, 0), new V(-13, up + 2, 0), .25, .25, 4), limb(new V(34, up, 0), new V(34, up - 15, 0), .2, .2, 4), new T.BoxGeometry(5, 4, 4).translate(34, up - 16, 0));
      solid.push(tinted(merged(g), (p) => c(p.y > up + .1 ? '#e8653a' : '#7a3550')).rotateY(turn).translate(x, 0, z));
      glow.push(tinted(new T.SphereGeometry(.9, 6, 4).translate(43, up + 2.6, 0), () => c('#ffd27a').multiplyScalar(2)).rotateY(turn).translate(x, 0, z));
    }
    for (const [x, z, R] of [[8, -190, 34], [-20, 186, 30], [176, 30, 32]]) {
      const g = new T.TorusGeometry(R, 8, 7, 22, Math.PI), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + 2 * Math.sin(p.getY(i) * .4), p.getY(i) + 2 * Math.sin(p.getX(i) * .5), p.getZ(i) * 1.3);
      solid.push(paintLand(g.rotateY(Math.atan2(x, z)).translate(x, SEA - 2, z), land, rng));
    }
  } else if (night) {
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * 6.28 + rng() * .2, d = 92 + rng() * 55, at = new V(Math.cos(a) * d, SEA - 1, Math.sin(a) * d);
      for (let k = 0; k < 3; k++) glow.push(crystal(rng, at.clone().add(new V(rng() * 6 - 3, 0, rng() * 6 - 3)), (k ? 7 : 14) + rng() * 16, ['#8a4dff', '#2fd6ff', '#ff5ccf'][(i + k) % 3]));
    }
  }

  const add = (geometry, material, label) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.name = label; mesh.matrixAutoUpdate = false;
    group.add(mesh); return mesh;
  };
  add(merged(solid), new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 'iles');
  if (glow.length) add(merged(glow), new T.MeshBasicMaterial({ vertexColors: true }), 'lueurs');
  if (falls.length) {
    const material = new T.MeshBasicMaterial({ color: land.fall, side: T.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = GLOBAL_UNIFORMS.uTime; shader.uniforms.uWaterTex = { value: waterTexture() };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFall = uv;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '//@cascade\n#include <common>\nuniform float uTime;\nuniform sampler2D uWaterTex;\nvarying vec2 vFall;')
        .replace('#include <color_fragment>', 'float foam = texture2D(uWaterTex, vec2(vFall.x * .09, vFall.y * .012 - uTime * .16)).g * .6 + texture2D(uWaterTex, vec2(vFall.x * .21, vFall.y * .03 - uTime * .3)).g * .5;\ndiffuseColor.rgb *= .35 + .95 * smoothstep(.3, .8, foam);');
    };
    material.customProgramCacheKey = () => 'cascade';
    add(merged(falls), material, 'cascades');
  }
  const sea = add(seaGeometry(HALF_X + 6, HALF_Z + 6), new T.ShaderMaterial({
    vertexShader: SEA_VERT, fragmentShader: seaFragment(2.5),
    uniforms: {
      uSky: sky, uWaterTex: { value: waterTexture() }, uTime: GLOBAL_UNIFORMS.uTime, uDeep: { value: c(preset.sea) }, uShore: { value: c(preset.shore) },
      uSunDir: { value: preset.disc }, uSunColor: { value: c(preset.sunColor) }, uHalf: { value: new T.Vector2(HALF_X, HALF_Z) },
    },
  }), 'mer');
  sea.position.y = SEA; sea.updateMatrix();

  return {
    group,
    sea,
    dispose() {
      group.removeFromParent();
      for (const mesh of group.children) { mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}
