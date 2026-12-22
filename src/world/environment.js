import * as THREE from 'three';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { WATER } from '../render/water.js';
import { onShaderFailure, watchShaders } from '../render/shaderGuard.js';
import { HALF_X, HALF_Z } from './courts.js';
import { buildHorizon } from './horizon.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

/** Le cube de ciel est stocké en 8 bits, racine carrée, plage 0..SKY_RANGE. */
export const SKY_RANGE = 2.5;

// Ciel détaillé, calculé une seule fois par carte dans une texture cube.
const PAINT_FRAG = /* glsl */ `//@ciel-peint
varying vec3 vDir;
uniform int uKind;
uniform vec3 uTop, uMid, uHorizon, uBottom, uCloud, uCloudShade, uSunColor, uSunDir;

float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = .5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, .24, h));
  col = mix(col, uTop, smoothstep(.16, .85, h));
  float sun = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sun, 7.0) * .16 + pow(sun, 60.0) * .28);

  if (uKind == 2) {
    // Nébuleuse, étoiles puis rideaux d'aurore.
    col += vec3(.20, .05, .32) * smoothstep(.45, .8, fbm(d * 2.6 + 3.0));
    vec3 cell = d * 70.0, id = floor(cell);
    float star = step(.982, hash(id + 3.0)) * smoothstep(.34, .02, length(fract(cell) - .5));
    col += star * (.5 + hash(id + 9.0)) * vec3(.85, .9, 1.0) * smoothstep(.02, .2, h) * 1.4;
    vec2 q = d.xz / (h + .32);
    float fold = fbm(vec3(q * .9, 4.0)) + .35 * fbm(vec3(q * 2.1, 9.0));
    float curtain = exp(-abs(fold - .66) * 17.0) + .55 * exp(-abs(fold - .50) * 24.0);
    float streak = .55 + .45 * noise(vec3(d.xz * 34.0, 1.0));
    float veil = smoothstep(.03, .16, h) * (1.0 - smoothstep(.45, .95, h));
    vec3 aurora = mix(vec3(.10, 1.0, .72), vec3(.62, .25, 1.0), smoothstep(.10, .55, h));
    col += aurora * curtain * streak * veil * 1.05;
  } else {
    vec3 q = uKind == 0 ? d * vec3(3.4, 6.2, 3.4) : d * vec3(2.4, 13.0, 2.4);
    q += .55 * fbm(q * .8 + 11.0);
    float body = fbm(q), lit = fbm(q + uSunDir * (uKind == 0 ? .42 : .7));
    float cover = uKind == 0 ? mix(.60, .43, smoothstep(.55, .06, h)) : mix(.62, .46, smoothstep(.6, .1, h));
    float density = smoothstep(cover, cover + (uKind == 0 ? .10 : .20), body) * smoothstep(-.01, .05, d.y);
    float light = clamp(.55 + (body - lit) * 3.4 + (body - cover) * .5, 0.0, 1.0);
    vec3 cloud = mix(uCloudShade, uCloud, light) + uSunColor * pow(sun, 9.0) * .3;
    col = mix(col, mix(cloud, uHorizon, exp(-h * 20.0) * .4), density * .96);
  }
  col = mix(col, uBottom, smoothstep(-.01, -.25, d.y));
  gl_FragColor = vec4(sqrt(clamp(col / ${SKY_RANGE.toFixed(1)}, 0.0, 1.0)), 1.0);
}`;

const SKY_FRAG = /* glsl */ `//@ciel
varying vec3 vDir;
uniform samplerCube uSky;
uniform vec3 uSunColor, uSunDir;
uniform float uDisc;
void main() {
  vec3 d = normalize(vDir), c = textureCube(uSky, d).rgb;
  float sun = dot(d, uSunDir);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  c += grain / 255.0;
  gl_FragColor = vec4(c * c * ${SKY_RANGE.toFixed(1)} + uSunColor * uDisc * smoothstep(.9988, .9994, sun), 1.0);
}`;

/** Direction du soleil : hauteur et cap en degrés. */
const toward = (height, heading) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - height), THREE.MathUtils.degToRad(heading));

// `disc` est l'endroit où l'astre est dessiné ; `sun` celui d'où vient la lumière (plus haut, pour des ombres courtes).
export const SKY_PRESETS = {
  shallow: {
    kind: 0, top: '#0d55c4', mid: '#3f9cec', horizon: '#b9e6fa', bottom: '#4fa9b4', cloud: '#ffffff', shade: '#8fb4dc',
    sunColor: '#fff0d2', sun: toward(52, 128), disc: toward(46, 128), discSize: 9, light: 3.1, hemi: 1.15, hemiSky: '#cfeaff', hemiGround: '#c4bcae',
    env: .55, fill: .45, exposure: .92, fog: '#a9dcf2', fogDensity: .0017,
    deep: '#0795a6', caustic: '#d8fff0', clarity: .052, sea: '#0a86a8', shore: '#3fd9cf',
  },
  reef: {
    kind: 1, top: '#38418f', mid: '#d9728a', horizon: '#ffc07a', bottom: '#8a5560', cloud: '#ffb27a', shade: '#8c4f86',
    sunColor: '#ffad5c', sun: toward(33, 150), disc: toward(9, 150), discSize: 8, light: 3.3, hemi: 1.05, hemiSky: '#e6b6d2', hemiGround: '#a8705c',
    env: .55, fill: .45, exposure: .95, fog: '#f2a87e', fogDensity: .0019,
    deep: '#0c8a94', caustic: '#fff0c8', clarity: .075, sea: '#7a5478', shore: '#e0907a',
  },
  abyss: {
    kind: 2, top: '#0c0730', mid: '#22125e', horizon: '#5a3cb4', bottom: '#2c1c66', cloud: '#ffffff', shade: '#ffffff',
    sunColor: '#cfc4ff', sun: toward(56, 215), disc: toward(30, 200), discSize: 4, light: 2.3, hemi: 1.05, hemiSky: '#a99bff', hemiGround: '#5a48b0',
    env: .6, fill: .35, exposure: 1.0, fog: '#402b8c', fogDensity: .0021,
    deep: '#1c46b4', caustic: '#a8f4ff', clarity: .05, sea: '#140d44', shore: '#6a4ae0',
  },
};
SKY_PRESETS.deep = SKY_PRESETS.trench = SKY_PRESETS.shallow;

const SHADOW_SIZE = { low: 1024, medium: 2048, high: 3072 };

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    watchShaders(renderer); // avant le premier shader compilé, celui du ciel
    this.quality = 'high';
    this.preset = null;

    const color = () => ({ value: new THREE.Color() });
    const sun = { uSunColor: color(), uSunDir: { value: new THREE.Vector3(0, 1, 0) } };
    this.paint = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: PAINT_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { uKind: { value: 0 }, uTop: color(), uMid: color(), uHorizon: color(), uBottom: color(), uCloud: color(), uCloudShade: color(), uSunColor: sun.uSunColor, uSunDir: { value: new THREE.Vector3() } },
    });
    this.skyUniforms = { uSky: { value: null }, uDisc: { value: 1 }, uSunColor: sun.uSunColor, uSunDir: this.paint.uniforms.uSunDir };
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 1000; // après l'arène : seuls les pixels libres sont calculés
    scene.add(this.sky);
    const plainSky = () => { this.sky.visible = false; scene.background = scene.fog.color; };
    onShaderFailure('ciel', plainSky);
    onShaderFailure('ciel-peint', plainSky);

    scene.fog = new THREE.FogExp2(0xa9dcf2, .002);
    this.hemi = new THREE.HemisphereLight();
    scene.add(this.hemi);

    this.key = new THREE.DirectionalLight();
    this.key.castShadow = true;
    // Décor immobile : la carte d'ombre n'est rendue qu'au chargement d'une arène.
    this.key.shadow.autoUpdate = false;
    this.key.shadow.mapSize.setScalar(SHADOW_SIZE.high);
    this.key.shadow.bias = -.0004;
    this.key.shadow.normalBias = .05;
    this.key.shadow.radius = 2;
    scene.add(this.key, this.key.target);

    // Appoint sans ombre qui suit le regard : les visages et couvertures à contre-jour restent lisibles.
    this.fill = new THREE.DirectionalLight(0xfff6ee, .5);
    scene.add(this.fill, this.fill.target);

    this.setPreset('shallow');
  }

  setQuality(quality) {
    if (!SHADOW_SIZE[quality] || quality === this.quality) return;
    this.quality = quality;
    const shadow = this.key.shadow;
    shadow.map?.dispose(); shadow.map = null;
    shadow.mapSize.setScalar(SHADOW_SIZE[quality]);
    shadow.needsUpdate = true;
  }

  setPreset(name) {
    this.key.shadow.needsUpdate = true;
    if (!SKY_PRESETS[name]) name = 'shallow';
    if (name === this.preset) return;
    const p = SKY_PRESETS[name], u = this.paint.uniforms;
    this.preset = name;
    u.uKind.value = p.kind;
    u.uTop.value.set(p.top); u.uMid.value.set(p.mid); u.uHorizon.value.set(p.horizon); u.uBottom.value.set(p.bottom);
    u.uCloud.value.set(p.cloud); u.uCloudShade.value.set(p.shade); u.uSunColor.value.set(p.sunColor);
    u.uSunDir.value.copy(p.disc);
    this.skyUniforms.uDisc.value = p.discSize;

    this.scene.fog.color.set(p.fog); this.scene.fog.density = p.fogDensity;
    this.hemi.color.set(p.hemiSky); this.hemi.groundColor.set(p.hemiGround); this.hemi.intensity = p.hemi;
    this.key.color.set(p.sunColor); this.key.intensity = p.light;
    this.fill.intensity = p.fill;
    this.renderer.toneMappingExposure = p.exposure;
    GLOBAL_UNIFORMS.uLightDir.value.copy(p.sun);
    WATER.uWaterDeep.value.set(p.deep); WATER.uCausticTint.value.set(p.caustic); WATER.uClarity.value = p.clarity;

    this._fitShadow(p.sun);
    this._bakeSky();
    this._rebuildEnvMap(p.env);
    this.horizon?.dispose();
    this.horizon = buildHorizon(name, p, this.skyUniforms.uSky);
    this.scene.add(this.horizon.group);
  }

  /** Cadre la caméra d'ombre au plus juste sur l'arène, aquarium compris. */
  _fitShadow(direction) {
    const camera = this.key.shadow.camera, corner = new THREE.Vector3(), bounds = new THREE.Box3();
    this.key.position.copy(direction).multiplyScalar(130);
    camera.position.copy(this.key.position);
    camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    for (const x of [-HALF_X - 1, HALF_X + 1]) for (const y of [-5, 17]) for (const z of [-HALF_Z - 1, HALF_Z + 1])
      bounds.expandByPoint(corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse));
    camera.left = bounds.min.x; camera.right = bounds.max.x; camera.bottom = bounds.min.y; camera.top = bounds.max.y;
    camera.near = Math.max(1, -bounds.max.z - 2); camera.far = -bounds.min.z + 2;
    camera.updateProjectionMatrix();
  }

  _bakeSky() {
    const size = this.quality === 'low' ? 512 : 1024;
    if (this.skyTarget?.width !== size) {
      this.skyTarget?.dispose();
      this.skyTarget = new THREE.WebGLCubeRenderTarget(size, { depthBuffer: false });
    }
    const scene = new THREE.Scene(), dome = new THREE.Mesh(this.sky.geometry, this.paint);
    dome.frustumCulled = false;
    scene.add(dome);
    new THREE.CubeCamera(1, 1000, this.skyTarget).update(this.renderer, scene);
    this.skyUniforms.uSky.value = this.skyTarget.texture;
  }

  _rebuildEnvMap(intensity) {
    const pmrem = new THREE.PMREMGenerator(this.renderer), scene = new THREE.Scene();
    const dome = new THREE.Mesh(this.sky.geometry, this.sky.material);
    scene.add(dome);
    const target = pmrem.fromScene(scene, 0, .1, 1000);
    this.envRT?.dispose();
    this.envRT = target;
    this.scene.environment = target.texture;
    this.scene.environmentIntensity = intensity;
    pmrem.dispose();
  }

  update(camera) {
    this.fill.position.set(-.35, .38, 1).applyQuaternion(camera.quaternion);
    this.sky.position.copy(camera.position);
  }
}
