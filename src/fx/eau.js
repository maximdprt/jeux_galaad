// Volumes d'eau de la mobilité : dômes (plongée, bulle de rebond), petite crête du surf et nappes des techniques.
// Redessinés à chaque image depuis des listes : trois appels de rendu au plus, aucune allocation durable.
import * as THREE from 'three';
import { onShaderFailure } from '../render/shaderGuard.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';

const MAX_DOMES = 24, MAX_WAVES = 6, MAX_NAPPES = 40;

const COMMON = /* glsl */ `
uniform float uTime;varying vec3 vN,vP,vTint;varying float vA,vU;varying vec2 vQ;
void main(){
 vec3 n=normalize(gl_FrontFacing?vN:-vN),e=normalize(cameraPosition-vP);
 float f=pow(1.-max(dot(n,e),0.),2.2);
 float web=pow(.5+.5*sin(vQ.x*9.+sin(vQ.y*7.-uTime*3.)*1.6),6.)*.5+pow(.5+.5*sin(vQ.y*11.-uTime*4.+sin(vQ.x*5.)*2.),8.)*.5;
 float sun=pow(max(dot(reflect(-e,n),normalize(vec3(.35,.85,.25))),0.),48.);
 float foam=smoothstep(.8,.98,vU);
 vec3 deep=pow(vTint,vec3(1.3));
 vec3 c=deep*(.5+.42*abs(n.y))+vTint*web*.3+mix(vTint,vec3(1.),.45)*f*.3+vec3(1.)*sun*.7;
 c=mix(c,vec3(1.06),foam*.85);
 float a=vA*clamp(.74+f*.3+web*.12+foam+sun,0.,1.)*smoothstep(.25,.9,distance(cameraPosition,vP));
 if(a<.01)discard;gl_FragColor=vec4(c,a);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const material = (vertex, name, fragment) => {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: GLOBAL_UNIFORMS.uTime }, vertexShader: vertex, fragmentShader: `//@${name}` + fragment });
  return m;
};

/** Profil de vague : dos en pente douce, face creuse, lèvre qui retombe. */
function crestGeometry() {
  const line = [[-1.9, 0], [-1.35, .16], [-.85, .48], [-.4, .88], [0, 1.16], [.34, 1.24], [.6, 1.1], [.7, .88], [.6, .74], [.44, .84], [.3, .72], [.26, .44], [.4, .16], [.75, 0]];
  const W = 14, pos = [], u = [], q = [], index = [], n = line.length;
  for (let i = 0; i <= W; i++) {
    const s = i / W * 2 - 1, k = Math.sqrt(Math.max(0, 1 - s * s * .92)); // la crête s'abaisse vers les bords
    line.forEach(([z, y], j) => { pos.push(s, y * (.25 + .75 * k), z * (.5 + .5 * k) - (1 - k) * .7); u.push(j >= 5 && j <= 9 ? 1 : j === 4 || j === 10 ? .84 : j === n - 1 || !j ? .9 : 0); q.push(s * 2, j * .22); });
  }
  for (let i = 0; i < W; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(u, 1)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** Formes d'une nappe : la surface est calculée dans le vertex shader depuis (u, v), avec son bord d'écume. */
export const NAPPE = { COURONNE: 0, HELICE: 1, TUNNEL: 2, OURLET: 3, SILLAGE: 4, DEFERLANTE: 5 };
function nappeGeometry(U = 96, W = 14) {
  const pos = [], index = [];
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) pos.push(i / U, j / W, 0);
  for (let j = 0; j < W; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index);
  return g;
}
// iA : origine, opacité. iB : forme, avancement 0..1, rayon, hauteur. iC : couleur, décalage. iD : axe avant, longueur.
const NAPPE_VERTEX = /* glsl */ `attribute vec4 iA,iB,iC,iD;varying vec3 vN,vP,vTint;varying float vA,vU,vPres;varying vec2 vQ;uniform float uTime;
const float TAU=6.2831853;
vec3 forme(float u,float v){float q=iB.y,R=iB.z,H=iB.w,s=iC.w,t=uTime;
 if(iB.x<.5){float k=u*TAU,d=R*(.12+.88*(1.-(1.-q)*(1.-q)))-.34*(1.-v*v)*min(1.,R*.4);
  return vec3(d*cos(k),.03+H*v*(1.-q*q)*(.64+.17*sin(7.*k+t*5.)+.12*sin(13.*k+s)+.21*pow(abs(cos(9.*k)),12.)),d*sin(k));}
 if(iB.x<1.5){float k=s+u*4.-q*8.,r=R*(.42+.4*u+.18*v)*(.55+.45*sqrt(q))+.1*sin(k*4.+9.*t);
  return vec3(r*cos(k),.05+u*H*(1.-q*.8)+v*.42*H*sin(3.14159*u)*(1.-q*q),r*sin(k));}
 if(iB.x<2.5){float k=s+v*1.52+u*4.-t*11.,r=R*(1.+.1*sin(19.*u-16.*t+v*3.));
  return vec3(r*cos(k),r*sin(k),.2+u*iD.w);}
 if(iB.x<3.5){float k=u*TAU,r=R*(.93+.045*sin(6.*k+t*22.))-.03*v;
  return vec3(r*cos(k),r*sin(k),s+.04*v+.07*cos(4.*k));}
 if(iB.x<4.5){float w=smoothstep(0.,.12,u)*(1.-smoothstep(.7,1.,u));
  return vec3(s*(.1+R*u+(.05+.24*u)*v),.02+H*w*sin(v*2.6)*(1.+.3*sin(24.*u-26.*t)),1.35-iD.w*u);}
 float x=2.*u-1.,b=1.-.8*abs(x*x*x),h=H*b*(.98+.06*sin(17.*x+12.*t)*v+.04*sin(31.*x-13.*t)*v),w=min(1.,v/.6),y=h*w*w*(3.-2.*w),z=mix(-1.3,.02,w);
 if(v>.6){float a=(v-.6)/.4*(2.5+.35*sin(19.*x+7.*t))*q,c=.34*h;z+=c*sin(a);y+=c*(cos(a)-1.);}
 return vec3(R*x,.02+y,z-.5*x*x);}
void main(){float u=position.x,v=position.y;vec3 p=forme(u,v),a=forme(u+.004,v)-p,b=forme(u,v+.01)-p;
 vec3 f=iD.xyz,r=normalize(cross(f,vec3(0.,1.,0.))+vec3(1e-5,0.,0.)),h=cross(r,f);vec3 n=normalize(cross(a,b)+vec3(0.,1e-6,0.));
 vP=iA.xyz+r*p.x+h*p.y+f*p.z;vN=r*n.x+h*n.y+f*n.z;vTint=iC.rgb;vA=iA.w;vQ=vec2(u*7.,v*2.);
 vU=clamp(.8+(v-.9-.045*sin(u*83.)-.03*sin(u*29.+uTime*5.))*3.,0.,1.);if(iB.x>2.5&&iB.x<3.5)vU=1.;
 if(iB.x>.5&&iB.x<1.5)vA*=smoothstep(0.,.16,u)*(1.-smoothstep(.84,1.,u));
 if(iB.x>3.5&&iB.x<4.5)vU=clamp(.8+(v-.62-.12*sin(u*37.-uTime*9.))*1.6,0.,1.);
 vPres=iB.x>1.5&&iB.x<3.5?.22:.6;
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;

export class Eau {
  constructor(scene) {
    const dome = new THREE.InstancedBufferGeometry(), half = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    for (const k of ['position', 'normal', 'uv']) dome.setAttribute(k, half.attributes[k]);
    dome.setIndex(half.index);
    this.domes = this._layer(scene, dome, MAX_DOMES, `attribute vec4 iA,iB,iC;varying vec3 vN,vP,vTint;varying float vA,vU;varying vec2 vQ;uniform float uTime;
void main(){vec3 s=vec3(iB.x,iB.y,iB.x);vec3 p=position;float w=1.+.045*sin(p.x*7.+uTime*6.)*sin(p.z*6.-uTime*5.);
 vP=iA.xyz+p*s*w;vN=normalize(normal/max(s,vec3(.01)));vTint=iC.rgb;vA=iA.w;vU=1.-smoothstep(0.,.12,p.y)*1.;vU*=.9;vQ=uv*vec2(6.,2.);
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, 'domes');
    this.nappes = this._layer(scene, nappeGeometry(), MAX_NAPPES, NAPPE_VERTEX, 'nappes', 4, COMMON.replace('varying vec2 vQ;', 'varying vec2 vQ;varying float vPres;').replace('smoothstep(.25,.9,distance(cameraPosition,vP))', 'smoothstep(vPres,vPres*2.8,distance(cameraPosition,vP))').replace('vec3 deep=pow(vTint,vec3(1.3));', 'vec3 deep=pow(vTint,vec3(1.55));').replace('mix(vTint,vec3(1.),.45)*f*.3', 'mix(vTint,vec3(1.),.45)*f*.16').replace('clamp(.74+f*.3', 'clamp(.86+f*.2').replace('float foam', 'sun*=smoothstep(1.2,4.,distance(cameraPosition,vP));float foam')); // discret tout près de l'œil
    this.crests = this._layer(scene, crestGeometry(), MAX_WAVES, `attribute vec4 iA,iB,iC;attribute float aU;attribute vec2 aQ;varying vec3 vN,vP,vTint;varying float vA,vU;varying vec2 vQ;uniform float uTime;
void main(){vec3 f=vec3(iB.x,0.,iB.y),r=vec3(-f.z,0.,f.x);vec3 p=position;p.y*=iB.w*(1.+.07*sin(p.x*5.+uTime*9.));
 vP=iA.xyz+r*p.x*iB.z+vec3(0.,p.y,0.)+f*p.z*(.35+.52*iB.w);vN=normalize(r*normal.x+vec3(0.,normal.y,0.)+f*normal.z);vTint=iC.rgb;vA=iA.w;vU=aU;vQ=aQ;
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, 'vagues');
  }

  _layer(scene, geometry, max, vertex, name, attributs = 3, fragment = COMMON) {
    const buf = ['iA', 'iB', 'iC', 'iD'].slice(0, attributs).map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(k, a); return a; });
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material(vertex, name, fragment));
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4; mesh.name = name;
    scene.add(mesh);
    onShaderFailure(name, () => { mesh.visible = false; });
    return { mesh, buf, max, n: 0 };
  }
  _put(l, a, b, c) { if (l.n >= l.max) return; const k = l.n++ * 4; l.buf[0].array.set(a, k); l.buf[1].array.set(b, k); l.buf[2].array.set(c, k); }

  dome(x, y, z, radius, height, tint, alpha) { this._put(this.domes, [x, y, z, alpha], [radius, height, 0, 0], [...tint, 0]); }
  crest(p, dir, width, height, tint, alpha) { this._put(this.crests, [p.x, p.y, p.z, alpha], [dir.x, dir.z, width, height], [...tint, 0]); }

  /** Nappe `forme` : `axe` pointe devant elle, `q` son avancement, `s` son décalage. */
  nappe(forme, p, axe, q, rayon, haut, tint, alpha, s = 0, long = 0) {
    const l = this.nappes; if (l.n >= l.max || alpha <= .01) return;
    const k = l.n++ * 4, [a, b, c, d] = l.buf; // écrit en place : ces nappes changent à chaque image
    a.array[k] = p.x; a.array[k + 1] = p.y; a.array[k + 2] = p.z; a.array[k + 3] = alpha;
    b.array[k] = forme; b.array[k + 1] = q; b.array[k + 2] = rayon; b.array[k + 3] = haut;
    c.array[k] = tint[0]; c.array[k + 1] = tint[1]; c.array[k + 2] = tint[2]; c.array[k + 3] = s;
    d.array[k] = axe.x; d.array[k + 1] = axe.y; d.array[k + 2] = axe.z; d.array[k + 3] = long;
  }

  flush() {
    for (const l of [this.domes, this.crests, this.nappes]) {
      l.mesh.visible = l.n > 0;
      l.mesh.geometry.instanceCount = l.n;
      if (l.n) for (const a of l.buf) a.needsUpdate = true;
      l.n = 0;
    }
  }
  /** Premier dessin pendant le préchargement. */
  prime(on) { for (const l of [this.domes, this.crests, this.nappes]) { l.mesh.visible = on; l.mesh.geometry.instanceCount = on ? 1 : 0; } }
}
