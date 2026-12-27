// Nuage d'encre : un volume parcouru au pixel dans une bulle aplatie. L'encre roule, s'effiloche, puis se dilue.
// Un seul appel de rendu pour tous. Dense, le rayon s'arrête après quelques pas : le centre ne coûte presque rien.
import * as THREE from 'three';
import { onShaderFailure } from '../render/shaderGuard.js';

const MAX = 12, PLAT = .76; // nuages à l'écran, hauteur par rapport à la largeur

export class Nuages {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), s = new THREE.SphereGeometry(1, 20, 14);
    g.setAttribute('position', s.attributes.position); g.setIndex(s.index);
    this.buf = ['iA', 'iB', 'iD'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      // iA : centre, rayon. iB : couleur d'équipe, opacité. iD : graine, dilution.
      // L'œil est dedans : on dessine l'envers de la bulle, ramené devant tout le décor.
      vertexShader: `attribute vec4 iA,iB,iD;varying vec3 vP,vC;varying vec4 vA,vD;
void main(){vec3 e=iA.w*vec3(1.,${PLAT},1.);vP=iA.xyz+position*e*1.06;vA=iA;vC=iB.rgb;vD=vec4(iD.xy,iB.a,0.);
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
 if(length((cameraPosition-iA.xyz)/e)<1.1){vD.w=1.;gl_Position.z=-gl_Position.w*.999;}}`,
      fragmentShader: `//@nuage
varying vec3 vP,vC;varying vec4 vA,vD;uniform float uT;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z);}
void main(){
 if(gl_FrontFacing==(vD.w>.5))discard;
 vec3 e=vA.w*vec3(1.,${PLAT},1.),ro=(cameraPosition-vA.xyz)/e,rd=normalize(vP-cameraPosition)/e;
 float a=dot(rd,rd),b=dot(ro,rd),c=dot(ro,ro)-1.,d=b*b-a*c;if(d<=0.)discard;
 d=sqrt(d);float t0=max(0.,(-b-d)/a),t1=(-b+d)/a;if(t1<=t0)discard;
 float pas=max((t1-t0)/20.,.05),t=t0+pas*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5),A=0.;vec3 C=vec3(0.);
 for(int i=0;i<20;i++){
  if(t>t1||A>.985)break;
  vec3 q=ro+rd*t;float r=length(q),w=uT*.35+vD.x+(1.-r)*1.6,co=cos(w),si=sin(w); // le coeur tourne plus vite que le bord
  vec3 s=vec3(q.x*co-q.z*si,q.y-uT*.12,q.x*si+q.z*co)*2.3+vD.x;
  float n=n3(s)*.56+n3(s*2.3+uT*.25)*.29+n3(s*5.1-uT*.3)*.15;
  float m=(1.-r)*4.4+(n-.56)*3.1-vD.y*5.;
  if(m>0.){
   float dens=1.-exp(-min(m*m*1.6,3.5)*pas*7.);
   vec3 k=mix(vec3(.004,.005,.016),vec3(.05,.06,.15),clamp(q.y*.55+.3+(n-.5)*1.7,0.,1.)); // eclairee par le dessus
   k=mix(vC*.3+vec3(.01),k,smoothstep(.0,.5,m)); // lisere : on sait a qui il est
   C+=(1.-A)*dens*k;A+=(1.-A)*dens;
  }
  t+=pas;
 }
 if(A<.01)discard;
 gl_FragColor=vec4(C/A,min(1.,A*1.12)*vD.z);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }));
    this.mesh.frustumCulled = false; this.mesh.name = 'nuage'; this.mesh.visible = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
    onShaderFailure('nuage', () => { this.mort = true; this.mesh.visible = false; });
    this.n = 0;
  }

  /** Un nuage de rayon `R` centré en `p` : il gonfle d'un coup, roule, puis se dilue. `plein` : 1 pour l'adversaire. */
  put(p, R, age, vie, c, plein, graine) {
    if (this.n >= MAX) return;
    const k = this.n++, o = 1 - Math.pow(1 - Math.min(1, age * 4.5), 3), fin = Math.max(0, (age - vie + .8) / .8), [a, b, d] = this.buf;
    a.setXYZW(k, p.x, p.y + fin * .4, p.z, R * (.25 + .85 * o + .12 * fin));
    b.setXYZW(k, c[0], c[1], c[2], plein);
    d.setXYZW(k, graine % 40, fin * fin, 0, 0);
  }

  prime(on) { this.mesh.visible = on; this.mesh.geometry.instanceCount = on ? 1 : 0; }
  flush(t) {
    const m = this.mesh; m.visible = this.n > 0 && !this.mort;
    m.geometry.instanceCount = this.n; m.material.uniforms.uT.value = t;
    if (this.n) for (const a of this.buf) a.needsUpdate = true;
    this.n = 0;
  }
}
