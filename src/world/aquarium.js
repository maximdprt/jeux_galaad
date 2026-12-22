import * as T from 'three';
import { mulberry32 } from '../util/math.js';
import { underwater } from '../render/water.js';
import { onShaderFailure } from '../render/shaderGuard.js';
import { CORALS, FAR_CORALS, tinted, merged } from './reef.js';

const SECTOR = 16, DEPTH = 4.7;
const LOOKS = {
  lagon: { sand: 0x66cfc2, dune: 0x2ba3a8, rock: 0x3d6672, corals: [0xff7a3c, 0xa95cf0, 0xffc93a, 0xff5f8d, 0x59d98a, 0xff9a5a], fish: 0xff8a2a },
  recif: { sand: 0x6fc8b4, dune: 0x3a9298, rock: 0x5a5566, corals: [0xff5a3c, 0xff9b3a, 0xe0479a, 0xffd24a, 0x37cfc0, 0xff7f6a], fish: 0xff4a36 },
  siphon: { sand: 0x46b4dc, dune: 0x3658c4, rock: 0x3b3a80, corals: [0xc65cff, 0x38e0ff, 0xff5cc8, 0x7d7bff, 0x4dffc4, 0xff8ad8], fish: 0xb06bff },
};

/** Distance signée au bord des zones vitrées, positive à l'intérieur (m). */
export function glassDistance(areas, x, z) {
  let best = -99;
  for (const a of areas) best = Math.max(best, Math.min(a.w / 2 - Math.abs(x - a.x), a.d / 2 - Math.abs(z - a.z)));
  return best;
}

function fishGeometry() {
  const body = new T.SphereGeometry(.5, 7, 5).scale(1, .36, .15);
  const fin = (points) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
    g.computeVertexNormals();
    return g;
  };
  const parts = [body.toNonIndexed(),
    fin([[-.42, 0, 0], [-.76, .24, 0], [-.66, 0, 0], [-.42, 0, 0], [-.66, 0, 0], [-.76, -.24, 0]]),
    fin([[.18, .15, 0], [-.2, .34, 0], [-.3, .08, 0], [.1, -.15, 0], [-.3, -.08, 0], [-.2, -.3, 0]]),
    fin([[.14, -.02, .06], [-.1, -.06, .24], [-.04, .04, .07], [.14, -.02, -.06], [-.04, .04, -.07], [-.1, -.06, -.24]])];
  body.dispose();
  return merged(parts.map((g) => tinted(g, (p) => .8 + p.y * .7)));
}

const FISH_VERTEX = (source) => source
  .replace('#include <common>', `#include <common>
    attribute vec4 aPath;   // centre x, profondeur, centre z, rayon
    attribute vec4 aSwim;   // phase, vitesse, décalage latéral, décalage vertical
    attribute vec2 aLook;   // espèce, taille
    varying vec3 vFish;
    varying float vKind;
    vec3 fishAhead, fishSide;`)
  .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
    float turn = aSwim.x + uTime * aSwim.y;
    fishAhead = normalize(vec3(-sin(turn), 0.0, .72 * cos(turn))) * sign(aSwim.y);
    fishSide = vec3(-fishAhead.z, 0.0, fishAhead.x);
    objectNormal = fishAhead * objectNormal.x + vec3(0.0, objectNormal.y, 0.0) + fishSide * objectNormal.z;`)
  .replace('#include <begin_vertex>', `
    vFish = position; vKind = aLook.x;
    vec3 swim = position * vec3(1.0, aLook.x < .5 ? 1.75 : 1.0, 1.0);
    float tail = .5 - position.x;
    swim.z += sin(uTime * 8.0 + aSwim.x * 40.0 + aSwim.w * 9.0 + position.x * 4.5) * .085 * tail * tail;
    swim *= aLook.y;
    vec3 transformed = vec3(aPath.x + cos(turn) * aPath.w, aPath.y + aSwim.w + .12 * sin(uTime * .9 + aSwim.x * 13.0), aPath.z + sin(turn) * aPath.w * .72)
      + fishAhead * swim.x + vec3(0.0, swim.y, 0.0) + fishSide * (swim.z + aSwim.z);`);

const FISH_FRAGMENT = (source) => source
  .replace('#include <common>', '#include <common>\nvarying vec3 vFish;\nvarying float vKind;\nuniform vec3 uLocalFish;')
  .replace('#include <color_fragment>', `#include <color_fragment>
    float bx = vFish.x;
    vec3 skin;
    if (vKind < .5) {          // cocher : bandes noires sur blanc, queue jaune
      float band = step(.5, fract(bx * 2.35 + .32 + vFish.y * .35));
      skin = mix(vec3(.94, .95, .86), vec3(.015, .02, .035), band);
      skin = mix(skin, vec3(1.0, .72, .04), step(bx, -.36) + step(.3, vFish.y));
    } else if (vKind < 1.5) {  // chirurgien bleu à queue jaune
      skin = mix(vec3(.03, .27, .95), vec3(.01, .03, .2), smoothstep(.03, .12, vFish.y) * step(-.25, bx) * .75);
      skin = mix(skin, vec3(1.0, .75, .05), step(bx, -.4));
    } else {                   // espèce locale à ventre clair, deux anneaux blancs
      skin = mix(uLocalFish, vec3(1.0, .86, .66), smoothstep(.02, -.14, vFish.y) * .6);
      skin = mix(skin, vec3(1.0), step(abs(bx - .22), .035) + step(abs(bx + .1), .035));
    }
    skin = mix(skin, vec3(.005), step(length(vFish.xy - vec2(.36, .045)), .042));
    diffuseColor.rgb *= skin;`);

/** Fond de sable, récifs et bancs de poissons sous les zones vitrées. Purement décoratif : aucune collision. */
export function aquarium(arena, X, Z, areas) {
  const root = arena.root, rng = mulberry32(arena.map.music * 29), look = LOOKS[arena.map.id] || LOOKS.lagon;
  const inside = (x, z, margin) => Math.abs(x) < X - 1 && Math.abs(z) < Z - 1 && glassDistance(areas, x, z) > margin;

  // Un ou deux récifs par secteur ; le reste du sable reste dégagé pour les caustiques.
  const reefs = [];
  for (let sx = -X; sx < X; sx += SECTOR) for (let sz = -Z; sz < Z; sz += SECTOR) for (let k = 0; k < 2; k++) {
    const x = sx + 2 + rng() * (SECTOR - 4), z = sz + 2 + rng() * (SECTOR - 4), r = 1.9 + rng() * 1.6;
    if (inside(x, z, -1.5) && reefs.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 1.2)) reefs.push({ x, z, r });
  }
  const ground = (x, z) => {
    let h = -DEPTH + .28 * Math.sin(x * .31) * Math.cos(z * .27) + .1 * Math.sin(x * .9 + z * .6);
    for (const o of reefs) h += .85 * Math.exp(-(((x - o.x) ** 2 + (z - o.z) ** 2) / (o.r * o.r)));
    return Math.min(h, -DEPTH + 1.3);
  };

  const solid = underwater(new T.MeshLambertMaterial({ vertexColors: true }), { key: 'recif' });
  onShaderFailure('recif', () => {
    solid.onBeforeCompile = () => {}; solid.customProgramCacheKey = () => 'recif-simple'; solid.needsUpdate = true;
  });
  const bedGeometry = new T.PlaneGeometry(X * 2, Z * 2, X, Z).rotateX(-Math.PI / 2);
  const p = bedGeometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
  bedGeometry.computeVertexNormals();
  const sand = new T.Color(look.sand), dune = new T.Color(look.dune), rock = new T.Color(look.rock), mix = new T.Color();
  tinted(bedGeometry, (v) => {
    let near = 0;
    for (const o of reefs) near = Math.max(near, 1 - Math.hypot(v.x - o.x, v.z - o.z) / (o.r * 1.25));
    return mix.copy(sand).lerp(dune, .5 + .5 * Math.sin(v.x * .45 + Math.sin(v.z * .38) * 2)).lerp(rock, Math.min(.85, Math.max(0, near) * 1.7));
  });
  const walls = [];
  for (const [w, x, z, turn] of [[X * 2, 0, -Z, 0], [X * 2, 0, Z, Math.PI], [Z * 2, -X, 0, Math.PI / 2], [Z * 2, X, 0, -Math.PI / 2]])
    walls.push(new T.PlaneGeometry(w, DEPTH + .8, 24, 3).translate(0, -DEPTH / 2 - .4, 0).rotateY(turn).translate(x, 0, z));
  const bed = new T.Mesh(merged([bedGeometry, ...walls.map((g) => tinted(g, (v) => mix.copy(rock).lerp(dune, .5 + .5 * Math.sin(v.x * .8 + v.z * .8 + v.y * 2))))]), solid);
  bed.receiveShadow = true; bed.name = 'fond';
  root.add(bed);

  // Coraux fusionnés par bloc de terrain : un appel de rendu par bloc visible, version simplifiée au loin.
  const coral = underwater(new T.MeshLambertMaterial({ vertexColors: true }), { key: 'corail', caustics: .4, haze: .5, glow: .22 });
  onShaderFailure('corail', () => { coral.visible = false; });
  const COLS = 3, ROWS = 4, near = Object.fromEntries(Object.keys(CORALS).map((k) => [k, [CORALS[k](rng), CORALS[k](rng)]]));
  const far = Object.fromEntries(Object.keys(CORALS).map((k) => [k, FAR_CORALS[k](rng)])), kinds = Object.keys(CORALS).filter((k) => k !== 'roche');
  const blocks = Array.from({ length: COLS * ROWS }, () => [[], []]), dummy = new T.Object3D(), tint = new T.Color();
  const plant = (kind, x, z, size, hue, bright) => {
    if (Math.abs(x) > X - .8 || Math.abs(z) > Z - .8) return;
    const y = ground(x, z) - .12;
    dummy.position.set(x, y, z);
    dummy.rotation.set((rng() - .5) * .3, rng() * 6.28, (rng() - .5) * .3);
    dummy.scale.set(size, Math.min(size, (-.45 - y) / 1.15), size); dummy.updateMatrix();
    tint.set(hue).multiplyScalar(bright);
    const block = blocks[Math.floor((z + Z) / (2 * Z) * ROWS) * COLS + Math.floor((x + X) / (2 * X) * COLS)];
    [near[kind][rng() < .5 ? 0 : 1], far[kind]].forEach((model, level) => {
      const g = model.clone().applyMatrix4(dummy.matrix), shade = g.attributes.color;
      for (let i = 0; i < shade.count; i++) shade.setXYZ(i, shade.getX(i) * tint.r, shade.getY(i) * tint.g, shade.getZ(i) * tint.b);
      block[level].push(g);
    });
  };
  for (const o of reefs) {
    const theme = Math.floor(rng() * 6);
    for (let i = 0, n = 5 + Math.round(o.r); i < n; i++) {
      const a = rng() * 6.28, d = o.r * Math.sqrt(rng()) * .8;
      plant('roche', o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, .7 + rng() * .8, look.rock, .7 + rng() * .4);
    }
    for (let i = 0, n = 6 + Math.round(o.r * 2.6); i < n; i++) {
      const a = i * 2.4 + rng(), d = o.r * (.2 + .8 * Math.sqrt((i + .5) / n));
      const kind = kinds[(theme + (i % 3) + (i === 4 ? 2 : 0)) % kinds.length];
      plant(kind, o.x + Math.cos(a) * d, o.z + Math.sin(a) * d, 1.05 + rng() * .95, look.corals[(theme + i * 2 + (i % 3)) % 6], 1 + rng() * .4);
    }
  }
  for (const g of [...Object.values(near).flat(), ...Object.values(far)]) g.dispose();
  for (const levels of blocks) {
    if (!levels[0].length) continue;
    const lod = new T.LOD(), centre = new T.Vector3();
    levels.forEach((parts, level) => {
      const g = merged(parts);
      if (!level) { g.computeBoundingBox(); g.boundingBox.getCenter(centre); }
      const mesh = new T.Mesh(g.translate(-centre.x, -centre.y, -centre.z), coral);
      mesh.receiveShadow = true; mesh.name = 'coraux';
      lod.addLevel(mesh, level * 42, .08);
    });
    lod.position.copy(centre);
    root.add(lod);
  }

  // Deux bancs par secteur, trajectoires elliptiques calculées dans le vertex shader.
  const path = [], swim = [], looks = [];
  for (let sx = -X; sx < X; sx += SECTOR) for (let sz = -Z; sz < Z; sz += SECTOR) for (let k = 0; k < 2; k++) {
    const x = sx + SECTOR * (.3 + .4 * rng()), z = sz + SECTOR * (.3 + .4 * rng()), r = 2.6 + rng() * 3;
    if (!inside(x, z, -.5)) continue;
    const kind = Math.floor(rng() * 3), count = kind ? 10 : 8, speed = (rng() < .5 ? -1 : 1) * (.85 + rng() * .5) / r, phase = rng() * 6.28, y = -1.5 - rng() * 1.1;
    for (let i = 0; i < count; i++) {
      path.push(x, y, z, r);
      swim.push(phase + (i % 5) * .95 / r + rng() * .1, speed, (Math.floor(i / 5) - .5) * .95 + (rng() - .5) * .5, (rng() - .5) * .75);
      looks.push(kind, (kind ? .72 : .86) + rng() * .3);
    }
  }
  if (looks.length) {
    const source = fishGeometry(), geometry = new T.InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, source.attributes[name]);
    geometry.setAttribute('aPath', new T.InstancedBufferAttribute(new Float32Array(path), 4));
    geometry.setAttribute('aSwim', new T.InstancedBufferAttribute(new Float32Array(swim), 4));
    geometry.setAttribute('aLook', new T.InstancedBufferAttribute(new Float32Array(looks), 2));
    geometry.instanceCount = looks.length / 2;
    const material = underwater(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), { key: 'poissons', caustics: .35, vertex: FISH_VERTEX, fragment: FISH_FRAGMENT });
    const compile = material.onBeforeCompile, local = { value: new T.Color(look.fish) };
    material.onBeforeCompile = (shader) => { compile(shader); shader.uniforms.uLocalFish = local; };
    const fish = new T.Mesh(geometry, material);
    fish.frustumCulled = false; fish.name = 'poissons';
    root.add(fish);
    onShaderFailure('poissons', () => { fish.visible = false; });
  }
}
