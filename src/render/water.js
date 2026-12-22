import * as T from 'three';
import { GLOBAL_UNIFORMS } from './shaderMods.js';

/** Surface vitrée à y = 0 ; tout ce qui est dessous baigne dans l'eau. */
const TAU = Math.PI * 2;
let texture = null;

/**
 * Texture répétable partagée par toutes les arènes (jamais libérée) :
 * rouge = caustiques, vert = bruit doux, bleu = grain fin.
 */
export function waterTexture() {
  if (texture) return texture;
  const N = 512, data = new Uint8Array(N * N * 4);
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (u, v, cells) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y);
    const f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g);
    const h = (p, q) => hash(p % cells, q % cells);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  // Réseau de caustiques : arêtes d'un pavage de Voronoï répétable, ondulé.
  const CELLS = 7, wrap = (n) => ((n % CELLS) + CELLS) % CELLS;
  const web = (u, v) => {
    const x = u * CELLS + .22 * Math.sin(TAU * (v * 3 + u)) + .1 * Math.sin(TAU * v * 8), y = v * CELLS + .22 * Math.sin(TAU * (u * 3 - v)) + .1 * Math.sin(TAU * u * 9);
    const i = Math.floor(x), j = Math.floor(y);
    let first = 9, second = 9;
    for (let p = i - 1; p <= i + 1; p++) for (let q = j - 1; q <= j + 1; q++) {
      const d = Math.hypot(p + .15 + .7 * hash(wrap(p), wrap(q)) - x, q + .15 + .7 * hash(wrap(q) + 31, wrap(p)) - y);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    const gap = second - first;
    return .75 * Math.exp(-gap * 15) + .25 * Math.exp(-gap * 4.5);
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, k = (y * N + x) * 4;
    data[k] = 255 * web(u, v);
    data[k + 1] = 255 * (noise(u, v, 4) * .5 + noise(u, v, 8) * .3 + noise(u, v, 16) * .2);
    data[k + 2] = 255 * (noise(u, v, 32) * .5 + noise(u, v, 64) * .5);
    data[k + 3] = 255;
  }
  texture = new T.DataTexture(data, N, N);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Une couleur d'eau par arène ; Environment les met à jour, tous les shaders les lisent. */
export const WATER = {
  uWaterTex: { value: null },
  uWaterDeep: { value: new T.Color(0x0a7f95) },
  uCausticTint: { value: new T.Color(0xd8fff2) },
  uClarity: { value: .055 },
};

/**
 * Matériau vu à travers la vitre : caustiques sur les faces éclairées, puis absorption
 * selon la longueur d'eau réellement traversée par le regard.
 */
export function underwater(material, { caustics = 1, haze = 1, glow = 0, key = 'eau', vertex, fragment } = {}) {
  material.onBeforeCompile = (shader) => {
    WATER.uWaterTex.value = waterTexture();
    Object.assign(shader.uniforms, WATER, { uTime: GLOBAL_UNIFORMS.uTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWet;\nuniform float uTime;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wet = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wet = instanceMatrix * wet;
        #endif
        vWet = (modelMatrix * wet).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `//@${key}
        #include <common>
        varying vec3 vWet;
        uniform float uTime, uClarity;
        uniform sampler2D uWaterTex;
        uniform vec3 uWaterDeep, uCausticTint;`)
      .replace('#include <opaque_fragment>', `
        vec2 cuv = vWet.xz * .082 + vWet.y * .05;
        vec2 wobble = texture2D(uWaterTex, cuv * .6 + uTime * vec2(.013, -.009)).gb - .5;
        float ca = texture2D(uWaterTex, cuv + wobble.x * vec2(.16, .12) + uTime * vec2(.006, .004)).r;
        ca *= .35 + 1.3 * texture2D(uWaterTex, cuv * 1.37 - wobble.x * vec2(.12, .1) - uTime * vec2(.007, .005)).r + .55 * texture2D(uWaterTex, cuv * .31).g;
        outgoingLight += (reflectedLight.directDiffuse + .25 * reflectedLight.indirectDiffuse) * uCausticTint * ca * ${(4.2 * caustics).toFixed(2)};
        outgoingLight += diffuseColor.rgb * ${glow.toFixed(2)};
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `
        vec3 toEye = cameraPosition - vWet;
        float path = length(toEye) * clamp(-vWet.y / max(toEye.y, .01), 0.0, 1.0);
        gl_FragColor.rgb = mix(uWaterDeep, gl_FragColor.rgb, exp(-path * uClarity * ${haze.toFixed(2)}));`);
    vertex && (shader.vertexShader = vertex(shader.vertexShader));
    fragment && (shader.fragmentShader = fragment(shader.fragmentShader));
  };
  material.customProgramCacheKey = () => key + caustics + '/' + haze + '/' + glow;
  return material;
}
