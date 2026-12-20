import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uDamage: { value: 0 },
    pixel: { value: new THREE.Vector2() },
    uProtect: { value: 0 },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uDead: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uDamage;
    uniform vec2 pixel; uniform float uProtect; uniform vec3 uTint; uniform float uDead;
    varying vec2 vUv;

    float luma(vec3 x){return dot(x,vec3(.2126,.7152,.0722));}
    vec3 smoothEdge(){
      vec3 center=texture2D(tDiffuse,vUv).rgb;
      float c=luma(center);
      float n=luma(texture2D(tDiffuse,vUv+pixel*vec2(0,1)).rgb);
      float s=luma(texture2D(tDiffuse,vUv-pixel*vec2(0,1)).rgb);
      float e=luma(texture2D(tDiffuse,vUv+pixel*vec2(1,0)).rgb);
      float w=luma(texture2D(tDiffuse,vUv-pixel*vec2(1,0)).rgb);
      float hi=max(c,max(max(n,s),max(e,w)));
      float lo=min(c,min(min(n,s),min(e,w)));
      if(hi-lo<max(.025,hi*.15))return center;
      vec2 tangent=vec2(n-s,w-e);
      vec2 stepUV=pixel*tangent/(max(abs(tangent.x),abs(tangent.y))+.001);
      vec3 aa=.5*(texture2D(tDiffuse,vUv+stepUV*.72).rgb+
                    texture2D(tDiffuse,vUv-stepUV*.72).rgb);
      float y=luma(aa);
      return (y<lo||y>hi)?center:mix(center,aa,.7);
    }
    void main(){
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec3 col=smoothEdge()*uTint;
      col *= 1.0-uVignette*smoothstep(.15,.55,r2)*.55;
      // damage: red edges
      float edge = smoothstep(0.12, 0.5, r2);
      col = mix(col, col * 0.4 + vec3(0.9, 0.05, 0.12) * 0.55, edge * uDamage);
      // spawn protection: cyan pulsing rim
      col += vec3(0.1, 0.8, 1.0) * edge * uProtect * (0.35 + 0.15 * sin(uTime * 8.0));
      // death: desaturate
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(l) * vec3(0.7, 0.8, 1.0), uDead * 0.75);

      gl_FragColor=vec4(col,1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class Post {
  constructor(renderer,scene,camera,vmScene,vmCamera){
    Object.assign(this,{renderer,scene,camera,vmScene,vmCamera});
    this.vmEnabled=true;
    const type=renderer.extensions.has('EXT_color_buffer_float')?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.target=new THREE.WebGLRenderTarget(1,1,{type});
    this.uniforms=THREE.UniformsUtils.clone(GradeShader.uniforms);
    this.uniforms.tDiffuse.value=this.target.texture;
    this.quad=new FullScreenQuad(new THREE.ShaderMaterial({
      ...GradeShader,uniforms:this.uniforms,depthTest:false,depthWrite:false
    }));
  }
  setViewmodelEnabled(on){this.vmEnabled=on}
  setSize(w,h){
    this.target.setSize(w,h);
    this.uniforms.pixel.value.set(1/w,1/h);
  }
  render(){
    const r=this.renderer;
    r.setRenderTarget(this.target);
    r.render(this.scene,this.camera);
    if(this.vmEnabled&&this.vmScene){
      r.autoClear=false;
      r.clearDepth();
      r.render(this.vmScene,this.vmCamera);
      r.autoClear=true;
    }
    r.setRenderTarget(null);
    this.quad.render(r);
  }
}
