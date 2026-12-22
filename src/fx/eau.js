// Volumes d'eau de la mobilité : dômes (plongée, bulle de rebond) et crête de la Vague collective.
// Redessinés à chaque image depuis des listes : deux appels de rendu, aucune allocation durable.
import * as THREE from 'three';
import { onShaderFailure } from '../render/shaderGuard.js';
import { GLOBAL_UNIFORMS } from '../render/shaderMods.js';

const MAX_DOMES = 12, MAX_WAVES = 6;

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
const material = (vertex, name) => {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: GLOBAL_UNIFORMS.uTime }, vertexShader: vertex, fragmentShader: `//@${name}` + COMMON });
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

export class Eau {
  constructor(scene) {
    const dome = new THREE.InstancedBufferGeometry(), half = new THREE.SphereGeometry(1, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    for (const k of ['position', 'normal', 'uv']) dome.setAttribute(k, half.attributes[k]);
    dome.setIndex(half.index);
    this.domes = this._layer(scene, dome, MAX_DOMES, `attribute vec4 iA,iB,iC;varying vec3 vN,vP,vTint;varying float vA,vU;varying vec2 vQ;uniform float uTime;
void main(){vec3 s=vec3(iB.x,iB.y,iB.x);vec3 p=position;float w=1.+.045*sin(p.x*7.+uTime*6.)*sin(p.z*6.-uTime*5.);
 vP=iA.xyz+p*s*w;vN=normalize(normal/max(s,vec3(.01)));vTint=iC.rgb;vA=iA.w;vU=1.-smoothstep(0.,.12,p.y)*1.;vU*=.9;vQ=uv*vec2(6.,2.);
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, 'domes');
    this.crests = this._layer(scene, crestGeometry(), MAX_WAVES, `attribute vec4 iA,iB,iC;attribute float aU;attribute vec2 aQ;varying vec3 vN,vP,vTint;varying float vA,vU;varying vec2 vQ;uniform float uTime;
void main(){vec3 f=vec3(iB.x,0.,iB.y),r=vec3(-f.z,0.,f.x);vec3 p=position;p.y*=iB.w*(1.+.07*sin(p.x*5.+uTime*9.));
 vP=iA.xyz+r*p.x*iB.z+vec3(0.,p.y,0.)+f*p.z*(.35+.52*iB.w);vN=normalize(r*normal.x+vec3(0.,normal.y,0.)+f*normal.z);vTint=iC.rgb;vA=iA.w;vU=aU;vQ=aQ;
 gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, 'vagues');
  }

  _layer(scene, geometry, max, vertex, name) {
    const buf = ['iA', 'iB', 'iC'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(k, a); return a; });
    geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material(vertex, name));
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4; mesh.name = name;
    scene.add(mesh);
    onShaderFailure(name, () => { mesh.visible = false; });
    return { mesh, buf, max, n: 0 };
  }
  _put(l, a, b, c) { if (l.n >= l.max) return; const k = l.n++ * 4; l.buf[0].array.set(a, k); l.buf[1].array.set(b, k); l.buf[2].array.set(c, k); }

  dome(x, y, z, radius, height, tint, alpha) { this._put(this.domes, [x, y, z, alpha], [radius, height, 0, 0], [...tint, 0]); }
  crest(p, dir, width, height, tint, alpha) { this._put(this.crests, [p.x, p.y, p.z, alpha], [dir.x, dir.z, width, height], [...tint, 0]); }

  flush() {
    for (const l of [this.domes, this.crests]) {
      l.mesh.visible = l.n > 0;
      l.mesh.geometry.instanceCount = l.n;
      if (l.n) for (const a of l.buf) a.needsUpdate = true;
      l.n = 0;
    }
  }
  /** Premier dessin pendant le préchargement. */
  prime(on) { for (const l of [this.domes, this.crests]) { l.mesh.visible = on; l.mesh.geometry.instanceCount = on ? 1 : 0; } }
}
