import * as THREE from 'three';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';
import { softDotTexture } from '../util/textures.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uTime;
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uBottom;
uniform vec3 uGlow;
uniform float uRays;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uMid, uTop, smoothstep(0.0, 1.0, h));
  col = mix(col, uBottom, smoothstep(0.0, -0.9, h));
  // light shafts from the surface, swaying
  float ang = atan(d.z, d.x);
  float rays = 0.0;
  rays += vnoise(vec2(ang * 9.0 + uTime * 0.05, 0.0)) * 0.6;
  rays += vnoise(vec2(ang * 23.0 - uTime * 0.08, 3.0)) * 0.4;
  rays = pow(rays, 3.0) * smoothstep(-0.1, 0.85, h) * (1.0 - smoothstep(0.85, 1.0, h) * 0.6);
  col += uGlow * rays * uRays;
  // sun disc glow (the far surface)
  col += uGlow * pow(max(h, 0.0), 28.0) * 0.55;
  // distant bioluminescent specks
  vec2 sp = vec2(ang * 40.0, h * 40.0);
  float n = vnoise(sp * 3.0);
  float star = smoothstep(0.92, 1.0, n) * smoothstep(0.3, -0.6, h);
  col += vec3(0.3, 0.9, 1.0) * star * (0.5 + 0.5 * sin(uTime * 2.0 + n * 40.0));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export const SKY_PRESETS = {
  shallow: { top: '#3fb6c9', mid: '#0f4f6e', bottom: '#041427', glow: '#9ff6ff', fog: '#0d4563', fogDensity: 0.0105, rays: 0.9, hemiSky: '#8fe8ff', hemiGround: '#1d3a5c' },
  reef: { top: '#2fa7b8', mid: '#0b3f62', bottom: '#030f22', glow: '#8ef2ff', fog: '#0b3a58', fogDensity: 0.0105, rays: 0.8, hemiSky: '#7fe0ff', hemiGround: '#1b3156' },
  deep: { top: '#1f6c96', mid: '#082a4c', bottom: '#02081a', glow: '#6fd8ff', fog: '#08294a', fogDensity: 0.0115, rays: 0.55, hemiSky: '#6fc8ff', hemiGround: '#17294f' },
  trench: { top: '#1b4f7a', mid: '#061d3a', bottom: '#010512', glow: '#58c4ff', fog: '#061e3b', fogDensity: 0.012, rays: 0.4, hemiSky: '#5cb3f0', hemiGround: '#152549' },
  abyss: { top: '#3a2c6e', mid: '#120c33', bottom: '#020110', glow: '#c08bff', fog: '#160f3c', fogDensity: 0.0115, rays: 0.35, hemiSky: '#9c8cff', hemiGround: '#20184a' },
};

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    this.skyUniforms = {
      uTime: GLOBAL_UNIFORMS.uTime,
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uBottom: { value: new THREE.Color() },
      uGlow: { value: new THREE.Color() },
      uRays: { value: 1 },
    };
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    scene.fog = new THREE.FogExp2(0x0b3a58, 0.011);

    this.hemi = new THREE.HemisphereLight(0x7fe0ff, 0x1b3156, 0.85);
    scene.add(this.hemi);

    this.key = new THREE.DirectionalLight(0xfff1dc, 1.55);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16;
    sc.near = 1; sc.far = 80;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.04;
    scene.add(this.key);
    scene.add(this.key.target);

    this.fill = new THREE.DirectionalLight(0x5fd0ff, 0.55);
    scene.add(this.fill);
    scene.add(this.fill.target);

    this._buildSnow();
    this.preset = null;
    this.setPreset('shallow');
  }

  _buildSnow() {
    const COUNT = 1800;
    const BOX = 60;
    const pos = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * BOX;
      pos[i * 3 + 1] = (Math.random() - 0.5) * BOX;
      pos[i * 3 + 2] = (Math.random() - 0.5) * BOX;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.snowUniforms = {
      uTime: GLOBAL_UNIFORMS.uTime,
      uCam: { value: new THREE.Vector3() },
      uBox: { value: BOX },
      uMap: { value: softDotTexture() },
      uScale: { value: 400 },
      uColor: { value: new THREE.Color(0.75, 0.95, 1.0) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime; uniform vec3 uCam; uniform float uBox; uniform float uScale;
        varying float vA;
        void main() {
          vec3 p = position;
          p += vec3(sin(uTime * 0.2 + aSeed * 30.0) * 1.2, -uTime * (0.25 + aSeed * 0.35), cos(uTime * 0.17 + aSeed * 20.0) * 1.2);
          vec3 rel = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          vec4 mv = modelViewMatrix * vec4(uCam + rel, 1.0);
          float dist = -mv.z;
          gl_PointSize = (0.05 + aSeed * 0.11) * uScale / max(dist, 0.1);
          vA = smoothstep(uBox * 0.5, uBox * 0.25, length(rel)) * smoothstep(0.3, 2.0, dist) * (0.35 + 0.65 * aSeed);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor * 1.4, t.a * vA * 0.7);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snow = new THREE.Points(geo, mat);
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }

  setPreset(name) {
    const p = SKY_PRESETS[name] || SKY_PRESETS.shallow;
    this.preset = name;
    this.skyUniforms.uTop.value.set(p.top);
    this.skyUniforms.uMid.value.set(p.mid);
    this.skyUniforms.uBottom.value.set(p.bottom);
    this.skyUniforms.uGlow.value.set(p.glow);
    this.skyUniforms.uRays.value = p.rays;
    this.scene.fog.color.set(p.fog);
    this.scene.fog.density = p.fogDensity;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this._rebuildEnvMap();
  }

  _rebuildEnvMap() {
    // IBL from the sky itself: wet highlights on the octopus, pearls, clearcoat.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const skyClone = new THREE.Mesh(this.sky.geometry, this.sky.material);
    envScene.add(skyClone);
    const rt = pmrem.fromScene(envScene, 0, 0.1, 1000);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.45;
    pmrem.dispose();
  }

  /** Key light rides with the camera so whatever we look at is readable. */
  update(camera, focus, quality) {
    const up = camera.up;
    const back = new THREE.Vector3();
    camera.getWorldDirection(back).negate();
    const right = new THREE.Vector3().crossVectors(up, back).normalize();
    const dir = new THREE.Vector3()
      .copy(up).multiplyScalar(1.0)
      .addScaledVector(back, 0.55)
      .addScaledVector(right, 0.35)
      .normalize();
    GLOBAL_UNIFORMS.uLightDir.value.copy(dir);
    this.key.position.copy(focus).addScaledVector(dir, 35);
    this.key.target.position.copy(focus);
    this.key.castShadow = quality !== 'low';
    const fdir = new THREE.Vector3().copy(up).multiplyScalar(-0.6).addScaledVector(right, -0.8).normalize();
    this.fill.position.copy(focus).addScaledVector(fdir, 20);
    this.fill.target.position.copy(focus);
    this.sky.position.copy(camera.position);
    this.snowUniforms.uCam.value.copy(camera.position);
    this.snowUniforms.uScale.value = this.renderer.domElement.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  }
}
