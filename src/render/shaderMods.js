import * as THREE from 'three';

/** Shared uniforms, updated once per frame by the game. */
export const GLOBAL_UNIFORMS = {
  uTime: { value: 0 },
  uLightDir: { value: new THREE.Vector3(0, 1, 0) },
  uCausticColor: { value: new THREE.Color(0.55, 0.95, 1.0) },
  uCausticStrength: { value: 0.32 },
};

const CAUSTIC_FN = /* glsl */ `
float gpCaustic(vec2 p, float t) {
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  float r = clamp(pow(abs(c), 8.0), 0.0, 1.2);
  return (r == r) ? r : 0.0;
}
float gpTriCaustic(vec3 wp, vec3 wn, float t) {
  vec3 w = pow(abs(wn), vec3(4.0));
  w /= (w.x + w.y + w.z + 1e-4);
  vec3 q = wp * 0.55;
  float a = gpCaustic(q.zy + 7.0, t);
  float b = gpCaustic(q.xz + 3.0, t * 0.93);
  float c = gpCaustic(q.xy + 11.0, t * 1.07);
  return a * w.x + b * w.y + c * w.z;
}
`;

/**
 * Animated caustics projected on lit surfaces (planets, rocks).
 * Works on MeshStandardMaterial / MeshPhysicalMaterial / MeshLambertMaterial-free paths.
 */
export function addCaustics(material, strength = 1) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uTime = GLOBAL_UNIFORMS.uTime;
    shader.uniforms.uLightDir = GLOBAL_UNIFORMS.uLightDir;
    shader.uniforms.uCausticColor = GLOBAL_UNIFORMS.uCausticColor;
    shader.uniforms.uCausticStrength = GLOBAL_UNIFORMS.uCausticStrength;
    shader.uniforms.uCausticLocal = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGpWorldPos;\nvarying vec3 vGpWorldNormal;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 gpwp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            gpwp = instanceMatrix * gpwp;
          #endif
          gpwp = modelMatrix * gpwp;
          vGpWorldPos = gpwp.xyz;
          vec3 gpn = objectNormal;
          #ifdef USE_INSTANCING
            gpn = mat3(instanceMatrix) * gpn;
          #endif
          vGpWorldNormal = normalize(mat3(modelMatrix) * gpn);
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGpWorldPos;
        varying vec3 vGpWorldNormal;
        uniform float uTime;
        uniform vec3 uLightDir;
        uniform vec3 uCausticColor;
        uniform float uCausticStrength;
        uniform float uCausticLocal;
        ${CAUSTIC_FN}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float lit = clamp(dot(normalize(vGpWorldNormal), uLightDir) * 0.8 + 0.35, 0.0, 1.0);
          float cs = gpTriCaustic(vGpWorldPos, vGpWorldNormal, uTime * 0.7);
          reflectedLight.directDiffuse += diffuseColor.rgb * uCausticColor * cs * uCausticStrength * uCausticLocal * lit;
        }`
      );
  };
  material.customProgramCacheKey = () => 'caustics' + strength;
  return material;
}

/** Fresnel rim glow (fake subsurface) for the octopus. */
export function addRim(material, color = new THREE.Color(1.0, 0.45, 0.35), power = 2.6, strength = 0.55) {
  const uniforms = {
    uRimColor: { value: color },
    uRimPower: { value: power },
    uRimStrength: { value: strength },
    uFlash: { value: new THREE.Color(0, 0, 0) },
  };
  material.userData.rim = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimPower;
        uniform float uRimStrength;
        uniform vec3 uFlash;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 gpView = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(normal, gpView), 0.0, 1.0), uRimPower);
          totalEmissiveRadiance += uRimColor * fr * uRimStrength + uFlash;
        }`
      );
  };
  material.customProgramCacheKey = () => 'rim';
  return material;
}

/** Underwater sway for kelp / grass. Geometry must grow along +Y from y=0. */
export function addSway(material, amount = 0.05, speed = 1.3) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uTime = GLOBAL_UNIFORMS.uTime;
    shader.uniforms.uSwayAmt = { value: amount };
    shader.uniforms.uSwaySpeed = { value: speed };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uSwayAmt;\nuniform float uSwaySpeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float ph = 0.0;
          #ifdef USE_INSTANCING
            ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].y * 0.21 + instanceMatrix[3].z * 0.29;
          #endif
          float h = max(transformed.y, 0.0);
          float s = sin(uTime * uSwaySpeed + ph + h * 0.9) * uSwayAmt * h * h;
          float s2 = cos(uTime * uSwaySpeed * 0.8 + ph * 1.3 + h * 0.7) * uSwayAmt * 0.6 * h * h;
          transformed.x += s;
          transformed.z += s2;
        }`
      );
  };
  material.customProgramCacheKey = () => 'sway' + amount + (material.userData.causticKey || '');
  return material;
}
