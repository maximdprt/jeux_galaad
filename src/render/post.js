import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { onShaderFailure, watchShaders } from './shaderGuard.js';

const VERTEX = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Un seul passage final : lissage des bords, halo, vignette, états du joueur, puis ACES.
const GRADE = /* glsl */ `//@etalonnage
uniform sampler2D tDiffuse, tBloom;
uniform float uTime, uVignette, uBloom, uDamage, uProtect, uDead;
uniform vec2 pixel;
uniform vec3 uTint;
varying vec2 vUv;

// Luminance compressée : les hautes lumières HDR se lissent comme à l'écran.
float luma(vec3 x){ float l = dot(x, vec3(.2126, .7152, .0722)); return l / (1.0 + l); }
vec3 smoothEdge(){
  vec3 center = texture2D(tDiffuse, vUv).rgb;
  float c = luma(center);
  float n = luma(texture2D(tDiffuse, vUv + pixel * vec2(0, 1)).rgb), s = luma(texture2D(tDiffuse, vUv - pixel * vec2(0, 1)).rgb);
  float e = luma(texture2D(tDiffuse, vUv + pixel * vec2(1, 0)).rgb), w = luma(texture2D(tDiffuse, vUv - pixel * vec2(1, 0)).rgb);
  float hi = max(c, max(max(n, s), max(e, w))), lo = min(c, min(min(n, s), min(e, w)));
  if (hi - lo < max(.02, hi * .12)) return center;
  vec2 tangent = vec2(n - s, w - e);
  vec2 along = pixel * tangent / (max(abs(tangent.x), abs(tangent.y)) + .001);
  vec3 a = texture2D(tDiffuse, vUv + along * .72).rgb, b = texture2D(tDiffuse, vUv - along * .72).rgb;
  float la = luma(a), lb = luma(b);
  vec3 aa = (a * (1.0 - la) + b * (1.0 - lb)) / (2.0 - la - lb);
  float y = luma(aa);
  return (y < lo || y > hi) ? center : mix(center, aa, .7);
}
void main(){
  vec2 c = vUv - .5;
  float r2 = dot(c, c);
  vec3 col = smoothEdge() * uTint;
  col += texture2D(tBloom, vUv).rgb * uBloom;
  col *= 1.0 - uVignette * smoothstep(.16, .5, r2);
  // Distance au bord de l'écran, en fraction de la hauteur.
  vec2 rim = min(vUv, 1.0 - vUv) * vec2(pixel.y / pixel.x, 1.0);
  float border = min(rim.x, rim.y);
  // Dégâts : rouge sur le pourtour, centre toujours net.
  float hurt = smoothstep(.17, .0, border) * uDamage;
  col = mix(col, col * .45 + vec3(.75, .03, .06) * .5, hurt * .8);
  // Protection : liseré fin, ne masque rien.
  col += vec3(.12, .75, .95) * uProtect * (.8 + .2 * sin(uTime * 6.0)) * (.45 * smoothstep(.0055, .003, border) + .06 * smoothstep(.02, .0, border));
  // KO : désaturation froide, l'arène reste lisible.
  col = mix(col, dot(col, vec3(.299, .587, .114)) * vec3(.72, .82, 1.0) * .85, uDead * .7);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Halo au quart de résolution : extraction des hautes lumières puis flou séparable.
const EXTRACT = /* glsl */ `//@halo
uniform sampler2D tDiffuse; uniform vec2 pixel; varying vec2 vUv;
vec3 tap(vec2 o){ vec3 x = min(texture2D(tDiffuse, vUv + pixel * o).rgb, vec3(6.0)); float l = max(x.r, max(x.g, x.b)); return x * smoothstep(1.05, 2.2, l); }
void main(){ gl_FragColor = vec4((tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * .25, 1.0); }`;
const BLUR = /* glsl */ `//@halo
uniform sampler2D tDiffuse; uniform vec2 along; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tDiffuse, vUv).rgb * .227;
  s += (texture2D(tDiffuse, vUv + along * 1.385).rgb + texture2D(tDiffuse, vUv - along * 1.385).rgb) * .316;
  s += (texture2D(tDiffuse, vUv + along * 3.231).rgb + texture2D(tDiffuse, vUv - along * 3.231).rgb) * .0703;
  gl_FragColor = vec4(s, 1.0);
}`;

const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
const BLOOM = { low: 0, medium: .3, high: .42 };

export class Post {
  constructor(renderer, scene, camera, vmScene, vmCamera) {
    Object.assign(this, { renderer, scene, camera, vmScene, vmCamera });
    watchShaders(renderer);
    this.vmEnabled = true;
    const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type });
    this.halo = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false }));
    this.uniforms = {
      tDiffuse: { value: this.target.texture }, tBloom: { value: this.halo[0].texture }, pixel: { value: new THREE.Vector2() },
      uTime: { value: 0 }, uVignette: { value: .2 }, uBloom: { value: 0 }, uDamage: { value: 0 }, uProtect: { value: 0 }, uDead: { value: 0 },
      uTint: { value: new THREE.Color(1, 1, 1) },
    };
    this.grade = pass(GRADE, this.uniforms);
    this.extract = pass(EXTRACT, { tDiffuse: { value: this.target.texture }, pixel: this.uniforms.pixel });
    this.blur = pass(BLUR, { tDiffuse: { value: null }, along: { value: new THREE.Vector2() } });
    this.quad = new FullScreenQuad(this.grade);
    this.setQuality('high');
    onShaderFailure('halo', () => { this.bloomBroken = true; this.setQuality(this.quality); });
    onShaderFailure('etalonnage', () => { this.direct = true; });
  }
  setViewmodelEnabled(on) { this.vmEnabled = on; }
  setQuality(quality) {
    this.quality = quality;
    this.uniforms.uBloom.value = this.bloomBroken ? 0 : BLOOM[quality] ?? BLOOM.high;
  }
  setSize(w, h) {
    this.target.setSize(w, h);
    this.halo.forEach((t) => t.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)));
    this.uniforms.pixel.value.set(1 / w, 1 / h);
  }
  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }
  render() {
    const r = this.renderer;
    // `direct` : l'étalonnage a échoué, on dessine la scène droit à l'écran.
    r.setRenderTarget(this.direct ? null : this.target);
    r.render(this.scene, this.camera);
    if (this.vmEnabled && this.vmScene) {
      r.autoClear = false;
      r.clearDepth();
      r.render(this.vmScene, this.vmCamera);
      r.autoClear = true;
    }
    if (this.direct) return;
    if (this.uniforms.uBloom.value > 0) {
      const [a, b] = this.halo, along = this.blur.uniforms.along.value, source = this.blur.uniforms.tDiffuse;
      this._pass(this.extract, a);
      source.value = a.texture; along.set(1 / a.width, 0); this._pass(this.blur, b);
      source.value = b.texture; along.set(0, 1 / a.height); this._pass(this.blur, a);
    }
    this._pass(this.grade, null);
  }
}
