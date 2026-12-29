import * as T from 'three';
import { HALF_X as X, HALF_Z as Z } from './courts.js';
import { aquarium, glassDistance } from './aquarium.js';
import { WATER, waterTexture } from '../render/water.js';
import { DOME, DOME_CAUSTICS, ECO_AMBIANCE } from './materials.js';
import { ECO } from '../render/profil.js';
import { WET, WET_GLSL } from '../render/wet.js';
import { onShaderFailure } from '../render/shaderGuard.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';

const TEXELS = 4, REACH = 2, EDGE = 3; // texels par mètre ; portées en mètres des deux distances
const LOOKS = {
  lagon: { stone: 0x9fa0a6, joint: 0xdffcff, band: 0xf2a62e, tint: 0x2cc7cf },
  recif: { stone: 0xb59a90, joint: 0xffeede, band: 0x2f7263, tint: 0x35b7ab },
  siphon: { stone: 0x7a6ca6, joint: 0xdcc2ff, band: 0xd06cf5, tint: 0x5a5cf0 },
};

/** Rouge : distance à l'obstacle posé au sol le plus proche. Vert : distance signée au bord du vitrage. */
function bakeMask(arena, areas) {
  const W = 2 * X * TEXELS, H = 2 * Z * TEXELS, data = new Uint8Array(W * H * 4).fill(255);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const d = glassDistance(areas, (i + .5) / TEXELS - X, (j + .5) / TEXELS - Z);
    data[(j * W + i) * 4 + 1] = Math.max(0, Math.min(255, (d / EDGE * .5 + .5) * 255));
  }
  const stamp = (x, z, w, d, distance) => {
    const x0 = Math.max(0, Math.floor((X + x - w - REACH) * TEXELS)), x1 = Math.min(W, Math.ceil((X + x + w + REACH) * TEXELS));
    const y0 = Math.max(0, Math.floor((Z + z - d - REACH) * TEXELS)), y1 = Math.min(H, Math.ceil((Z + z + d + REACH) * TEXELS));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const k = (j * W + i) * 4, value = distance(Math.abs((i + .5) / TEXELS - X - x), Math.abs((j + .5) / TEXELS - Z - z));
      data[k] = Math.min(data[k], Math.max(0, value) / REACH * 255);
    }
  };
  for (const { min, max } of arena.boxes) {
    if (min.y > .3 || max.y < .3) continue;
    const w = (max.x - min.x) / 2, d = (max.z - min.z) / 2;
    stamp((min.x + max.x) / 2, (min.z + max.z) / 2, w, d, (a, b) => Math.hypot(Math.max(0, a - w), Math.max(0, b - d)));
  }
  for (const [x, z, r] of arena.map.towers || []) stamp(x, z, r, r, (a, b) => Math.hypot(a, b) - r);
  const mask = new T.DataTexture(data, W, H);
  mask.magFilter = mask.minFilter = T.LinearFilter;
  mask.needsUpdate = true;
  return mask;
}

const FLOOR_PARS = /* glsl */ `//@vitrage
#include <common>
varying vec3 vFloor;
uniform sampler2D uMask, uWaterTex;
uniform vec2 uHalf;
uniform vec3 uStone, uJoint, uBand, uTint, uDomeTint;
uniform float uTime, uDomeGain;
${DOME_CAUSTICS}
${WET_GLSL}
const vec2 HEX = vec2(1.0, 1.7320508);
const float CELL = 6.4;
// Distance (m) au joint le plus proche d'un pavage hexagonal.
float hexEdge(vec2 p) {
  p = (p + vec2(1.9, 1.1)) / CELL; // aucun joint dans l'axe des départs
  vec2 a = mod(p, HEX) - HEX * .5, b = mod(p - HEX * .5, HEX) - HEX * .5;
  vec2 g = abs(dot(a, a) < dot(b, b) ? a : b);
  return (.5 - max(dot(g, HEX * .5), g.x)) * CELL;
}`;

const FLOOR_COLOR = /* glsl */ `
vec2 w = vFloor.xz;
vec4 mask = texture2D(uMask, w / uHalf * .5 + .5);
float wall = mask.r * ${REACH.toFixed(1)}, pane = (mask.g - .5) * ${(EDGE * 2).toFixed(1)};
vec4 grain = texture2D(uWaterTex, w * .19);
vec3 eyeDir = normalize(cameraPosition - vFloor);
float px = max(length(fwidth(w)), 1e-4);

// Le joint a une épaisseur : son arête basse glisse sous l'arête haute quand on bouge.
float e = hexEdge(w), low = hexEdge(w - eyeDir.xz / max(eyeDir.y, .12) * .22);
float thin = min(1.0, .3 / px);
float joint = (1.0 - smoothstep(.13 - px * .5, .15 + px * .5, e)) * thin;
float flank = (1.0 - smoothstep(.13 - px * .5, .15 + px * .5, low)) * thin;
float frost = (1.0 - smoothstep(.12, .5 + .25 * grain.g, e)) * (.45 + .7 * grain.b) * thin;
float fresnel = pow(1.0 - max(eyeDir.y, 0.0), 5.0);
vec3 paneColor = mix(uTint, uJoint, clamp(frost + flank * .5, 0.0, 1.0));
float paneAlpha = clamp(.05 + frost * .36 + flank * .4 + fresnel * .32, 0.0, .92);
float jointMix = joint;
vec3 glassColor = mix(paneColor, uJoint * (.86 + .2 * grain.b), jointMix);
float glassAlpha = mix(paneAlpha, .93, jointMix);

// Dalle claire : grands carreaux, chanfrein, léger grain.
vec2 slab = abs(fract(w / 4.0) - .5) * 4.0;
float seam = smoothstep(1.972 - px, 1.99 + px * .5, max(slab.x, slab.y)) * min(1.0, .07 / px);
vec3 stone = uStone * (.88 + .16 * grain.g + .06 * grain.b) * (1.0 - .38 * seam);
// Bande antidérapante nervurée le long du vitrage.
float gx = texture2D(uMask, (w + vec2(.5, 0.0)) / uHalf * .5 + .5).g - mask.g;
float rib = smoothstep(.25, .75, abs(fract((abs(gx) > .03 ? w.y : w.x) * 3.2) - .5) * 2.0);
float strip = smoothstep(-1.32 - px, -1.27, pane) * (1.0 - smoothstep(-.5, -.45 + px, pane));
stone = mix(stone, uBand * (.86 + mix(rib, .5, clamp(px * 4.0, 0.0, 1.0)) * .16), strip * .92);
// Grandes lignes de guidage, des bases vers le centre.
float lane = min(abs(abs(w.x) - 6.2 - max(0.0, abs(w.y) - 12.0) * .32), 9.0);
float guide = (1.0 - smoothstep(.1 - px * .5, .13 + px * .5, lane)) * step(7.5, length(w)) * step(abs(w.y), 34.0);
stone = mix(stone, uBand, guide * .85 * min(1.0, .24 / px));

// Margelle claire autour du vitrage et au pied des couvertures.
float inside = smoothstep(-px, px, pane) * smoothstep(.3 - px, .3 + px, wall);
float lip = (1.0 - smoothstep(.0, .09 + px, abs(pane))) + (1.0 - smoothstep(.0, .06 + px, abs(wall - .3))) * step(-.02, pane);
stone *= 1.0 - .22 * clamp(lip, 0.0, 1.0);
diffuseColor.rgb = mix(stone, glassColor, inside);
diffuseColor.a = mix(1.0, glassAlpha, inside);
// Occlusion de contact : ancre les couvertures au sol.
float contact = exp(-wall * 2.6);
diffuseColor.rgb *= 1.0 - .5 * contact;
diffuseColor.a = max(diffuseColor.a, contact * .5 * inside);
float glossy = inside * (1.0 - max(jointMix, frost * .6));
// Eau d'équipe, par-dessus la dalle comme par-dessus le vitrage.
vec3 wTint, wBump;
float wetK = wetCoat(vFloor, vec3(0.0, 1.0, 0.0), distance(cameraPosition, vFloor), wTint, wBump);
diffuseColor.rgb = mix(diffuseColor.rgb, wTint * (1.0 - .3 * contact), wetK * .92);
diffuseColor.a = mix(diffuseColor.a, .97, wetK);`;

/** Retire la dalle pleine posée sous tout le terrain : elle cacherait l'aquarium. */
function openPit(root) {
  for (const mesh of root.children) {
    const g = mesh.geometry, p = g?.attributes?.position;
    if (!p || mesh.isInstancedMesh || mesh.material.transparent) continue;
    const under = (i) => p.getY(i) + mesh.position.y < -.04 && p.getY(i) + mesh.position.y > -1.2 && Math.abs(p.getX(i)) > X - .6 && Math.abs(p.getX(i)) < X + .1;
    const count = g.index ? g.index.count : p.count, at = (i) => (g.index ? g.index.getX(i) : i), kept = [];
    for (let i = 0; i < count; i += 3) if (!(under(at(i)) && under(at(i + 1)) && under(at(i + 2)))) kept.push(at(i), at(i + 1), at(i + 2));
    if (kept.length < count) g.setIndex(kept);
  }
}

/** Masque de profondeur sous la dalle pleine : évite de calculer l'aquarium qu'elle recouvre. */
function occluder(areas) {
  const quads = [], step = 2;
  for (let z = -Z; z < Z; z += step) for (let x = -X, from = null; x <= X; x += step) {
    const stone = x < X && glassDistance(areas, x + step / 2, z + step / 2) < -step;
    if (stone && from === null) from = x;
    if (!stone && from !== null) { quads.push([from, x, z]); from = null; }
  }
  if (!quads.length) return null;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(quads.flatMap(([a, b, z]) => [a, 0, z, a, 0, z + step, b, 0, z, b, 0, z, a, 0, z + step, b, 0, z + step]), 3));
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ colorWrite: false }));
  mesh.position.y = -.06; mesh.renderOrder = -20;
  return mesh;
}

export class CourtFloor {
  constructor(arena) {
    this.arena = arena;
    const areas = arena.glassAreas?.length ? arena.glassAreas : [{ x: 0, z: 0, w: 2 * X - 5, d: 2 * Z - 5 }];
    const look = LOOKS[arena.map.id] || LOOKS.lagon;
    openPit(arena.root);
    aquarium(arena, X, Z, areas);
    const hidden = occluder(areas);
    if (hidden) arena.root.add(hidden);

    this.tex = bakeMask(arena, areas);
    const eco = ECO.on, material = eco ? new T.MeshLambertMaterial({ transparent: true, depthWrite: false }) : new T.MeshStandardMaterial({ roughness: .55, transparent: true, depthWrite: false });
    if (eco) material.defines = { ECO: 1 };
    const uniforms = {
      uMask: { value: this.tex }, uWaterTex: { value: waterTexture() }, uHalf: { value: new T.Vector2(X, Z) },
      uStone: { value: new T.Color(look.stone) }, uJoint: { value: new T.Color(look.joint) },
      uBand: { value: new T.Color(look.band) }, uTint: { value: new T.Color(look.tint) },
    };
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, WET, { uDomeTint: DOME.uDomeTint, uDomeGain: DOME.uDomeGain, uTime: GLOBAL_UNIFORMS.uTime });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vFloor;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFloor = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FLOOR_PARS)
        .replace('#include <color_fragment>', FLOOR_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness - .1, .1, glossy), .1, wetK);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (wetK > .01) normal = normalize(normal + (viewMatrix * vec4(wBump * wetK, 0.0)).xyz);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .16 * step(.5, wetK);')
        .replace('#include <opaque_fragment>', 'outgoingLight += (reflectedLight.directDiffuse * 1.5 + reflectedLight.indirectDiffuse * .55) * uDomeTint * domeWeb(vFloor.xz, uTime) * uDomeGain * mix(1.0, .5, inside) * (1.0 - .7 * wetK);\n#include <opaque_fragment>');
    };
    if (eco) { const f = material.onBeforeCompile; material.onBeforeCompile = (s) => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + ECO_AMBIANCE); }; }
    material.customProgramCacheKey = () => 'vitrage-dome' + eco;
    material.addEventListener('dispose', () => this.tex.dispose());
    this.mesh = new T.Mesh(new T.PlaneGeometry(2 * X, 2 * Z).rotateX(-Math.PI / 2), material);
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = -1; // avant les autres transparences, posées au-dessus
    this.mesh.name = 'vitrage';
    arena.root.add(this.mesh);
    onShaderFailure('vitrage', () => {
      this.tex.dispose(); material.dispose();
      this.mesh.material = new T.MeshLambertMaterial({ color: look.stone });
    });

    // Le panorama peint d'origine est remplacé par le lointain 3D d'Environment.
    if (arena.backdrop) {
      arena.backdrop.removeFromParent();
      arena.backdrop.geometry.dispose(); arena.backdrop.material.dispose(); arena.backdrop.material.map?.dispose();
    }
  }
}
