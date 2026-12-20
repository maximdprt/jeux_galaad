import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uDamage: { value: 0 },
    uChroma: { value: 0.0012 },
    uGrain: { value: 0.009 },
    uProtect: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uDead: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uDamage;
    uniform float uChroma; uniform float uGrain; uniform float uProtect; uniform vec3 uTint; uniform float uDead;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * (uChroma + uDamage * 0.006) * (1.0 + r2 * 4.0);
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      col *= uTint;
      float vig = smoothstep(0.95, 0.2, r2 * (1.0 + uVignette));
      col *= mix(1.0, vig, 0.85);
      // damage: red edges
      float edge = smoothstep(0.12, 0.5, r2);
      col = mix(col, col * 0.4 + vec3(0.9, 0.05, 0.12) * 0.55, edge * uDamage);
      // spawn protection: cyan pulsing rim
      col += vec3(0.1, 0.8, 1.0) * edge * uProtect * (0.35 + 0.15 * sin(uTime * 8.0));
      // death: desaturate
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l) * vec3(0.7, 0.8, 1.0), uDead * 0.75);
      col += (hash(vUv * 900.0 + uTime) - 0.5) * uGrain;
      if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class Post {
  constructor(renderer, scene, camera, vmScene, vmCamera) {
    this.renderer = renderer;
    this.size = new THREE.Vector2();
    renderer.getSize(this.size);
    const rt = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.worldPass = new RenderPass(scene, camera);
    this.composer.addPass(this.worldPass);
    this.vmPass = null;
    if (vmScene && vmCamera) {
      this.vmPass = new RenderPass(vmScene, vmCamera);
      this.vmPass.clear = false;
      this.vmPass.clearDepth = true;
      this.composer.addPass(this.vmPass);
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.size.x / 2, this.size.y / 2), 0.45, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.quality = 'high';
  }

  setViewmodel(scene, camera) {
    if (this.vmPass) {
      this.vmPass.scene = scene;
      this.vmPass.camera = camera;
    }
  }

  setViewmodelEnabled(on) {
    if (this.vmPass) this.vmPass.enabled = on;
  }

  setQuality(q) {
    this.quality = q;
    const samples = q === 'high' ? 4 : q === 'medium' ? 2 : 0;
    for(const target of [this.composer.renderTarget1,this.composer.renderTarget2]){
      if(target.samples!==samples){
        target.dispose();
        target.samples=samples;
      }
    }
    this.bloom.enabled = q !== 'low';
    this.bloom.strength = q === 'high' ? 0.45 : 0.4;
  }

  setSize(w, h) {
    this.composer.setSize(w, h);
    // EffectComposer otherwise overrides the half-resolution bloom target.
    this.bloom.setSize(Math.ceil(w/2), Math.ceil(h/2));
  }

  get uniforms() {
    return this.grade.uniforms;
  }

  render(dt) {
    this.composer.render(dt);
  }
}
