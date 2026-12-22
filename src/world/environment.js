import * as THREE from 'three';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { WATER } from '../render/water.js';
import { onShaderFailure, watchShaders } from '../render/shaderGuard.js';
import { HALF_X, HALF_Z } from './courts.js';
import { buildOcean } from './ocean.js';
import { DOME } from './materials.js';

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

  if (uKind == 3) {
    // Sous la surface : dégradé du large, plafond d'eau agitée et rais autour du soleil.
    float up = d.y;
    col = mix(uBottom, uHorizon, smoothstep(-.5, .02, up));
    col = mix(col, uMid, smoothstep(.0, .42, up));
    col = mix(col, uTop, smoothstep(.35, .95, up));
    vec2 q = d.xz / max(up, .12);
    float web = abs(noise(vec3(q * 2.6, 2.0)) - .5) + .6 * abs(noise(vec3(q * 5.4, 6.0)) - .5);
    float ceilingLight = pow(clamp(1.0 - web * 1.9, 0.0, 1.0), 4.0) * smoothstep(.22, .75, up);
    col += uCloud * ceilingLight * .36;
    float glow = pow(max(dot(d, uSunDir), 0.0), 5.0);
    col += uSunColor * glow * .3;
    vec3 east = normalize(cross(vec3(0, 1, 0), uSunDir)), north = cross(uSunDir, east);
    float turn = atan(dot(d, north), dot(d, east));
    float ray = noise(vec3(cos(turn) * 7.0, sin(turn) * 7.0, 3.0)) * noise(vec3(cos(turn) * 15.0, sin(turn) * 15.0, 8.0));
    col += uCloudShade * smoothstep(.22, .6, ray) * smoothstep(-.12, .3, up) * (1.0 - smoothstep(.6, 1.0, up)) * .5;
    // Reliefs lointains à peine visibles.
    float ridge = .05 + .1 * fbm(vec3(d.xz * 3.2, 1.0)) - .03;
    col = mix(col, uHorizon * .72, smoothstep(ridge + .02, ridge - .03, up) * .55);
    gl_FragColor = vec4(sqrt(clamp(col / ${SKY_RANGE.toFixed(1)}, 0.0, 1.0)), 1.0);
    return;
  }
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
// Trois eaux : lagon clair, récif doré, abysse violet (planches 05-Arenes/*-A-Ambiance).
export const SKY_PRESETS = {
  shallow: {
    kind: 3, top: '#6fd6f4', mid: '#22a6dc', horizon: '#0f7fc4', bottom: '#0b5a86', cloud: '#e8ffff', shade: '#8fe6ff',
    sunColor: '#ffe9c4', sun: toward(58, 128), disc: toward(62, 128), discSize: 0, light: 3.0, hemi: 1.05, hemiSky: '#d6efff', hemiGround: '#d8b78c',
    env: .42, fill: .32, exposure: .92, fog: '#4fb4dc', fogDensity: .0021, domeTint: '#ffdf9c', domeGain: 1.9,
    deep: '#0795a6', caustic: '#d8fff0', clarity: .052,
  },
  reef: {
    kind: 3, top: '#e8b8b0', mid: '#36a5c4', horizon: '#12779f', bottom: '#0c4a68', cloud: '#fff0e4', shade: '#ffb49c',
    sunColor: '#ffc08c', sun: toward(50, 150), disc: toward(58, 150), discSize: 0, light: 3.0, hemi: 1.1, hemiSky: '#ffd9cc', hemiGround: '#b98468',
    env: .5, fill: .42, exposure: .95, fog: '#3f8fa8', fogDensity: .0021, domeTint: '#ffb45e', domeGain: 2.6,
    deep: '#0c8a94', caustic: '#fff0c8', clarity: .075,
  },
  abyss: {
    kind: 3, top: '#6fb6ff', mid: '#2464c4', horizon: '#153f92', bottom: '#101f5c', cloud: '#cfe4ff', shade: '#7fa8ff',
    sunColor: '#e2c4ff', sun: toward(60, 215), disc: toward(56, 200), discSize: 0, light: 2.0, hemi: 1.5, hemiSky: '#d2bcff', hemiGround: '#b06ad0',
    env: .5, fill: .5, exposure: 1.0, fog: '#2b3f9c', fogDensity: .0023, domeTint: '#bcd0ff', domeGain: 1.9,
    deep: '#1c46b4', caustic: '#a8f4ff', clarity: .05,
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

    DOME.uDomeTint.value.set(p.domeTint); DOME.uDomeGain.value = p.domeGain;
    this._fitShadow(p.sun);
    this._bakeSky();
    this._rebuildEnvMap(p.env);
    this.horizon?.dispose();
    this.horizon = buildOcean(name === 'reef' || name === 'abyss' ? name : 'shallow', p, this.skyUniforms.uSky);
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
