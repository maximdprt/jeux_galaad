// Arche d'eau du Nautile : un boudin continu tendu entre les gouttes d'une même salve, veiné d'écume.
import * as THREE from 'three';
import { onShaderFailure } from '../render/shaderGuard.js';

const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** anneaux par image, côtés, anneaux entre deux points */
export class Arche {
  constructor(scene, ANNEAUX = 640, COTES = 10, PAR = 4) {
    Object.assign(this, { ANNEAUX, COTES, PAR });
    const n = ANNEAUX * (COTES + 1), g = this.g = new THREE.BufferGeometry(), index = [];
    for (const [nom, k] of [['position', 3], ['normal', 3], ['aQ', 3], ['color', 3]]) { const a = new THREE.BufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nom, a); }
    for (let i = 0; i < ANNEAUX - 1; i++) for (let j = 0; j < COTES; j++) { const q = i * (COTES + 1) + j, r = q + COTES + 1; index.push(q, r, q + 1, r, r + 1, q + 1); }
    g.setIndex(index);
    const m = this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
      vertexShader: `attribute vec3 aQ,color;varying vec3 vN,vV,vC,vQ;void main(){vN=normalize(normalMatrix*normal);vC=color;vQ=aQ;vec4 p=modelViewMatrix*vec4(position,1.);vV=-p.xyz;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `//@arche
uniform float uT;varying vec3 vN,vV,vC,vQ;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
 if(vQ.z<.5)discard;
 vec3 N=normalize(gl_FrontFacing?vN:-vN);float f=1.-abs(dot(N,normalize(vV)));
 float tour=abs(vQ.y*2.-1.),fil=n(vec2(tour*9.+vQ.x*.6,vQ.x*1.6+uT*9.)),fin=n(vec2(tour*22.,vQ.x*3.4+uT*13.));
 vec3 c=mix(vC*.95,vC*.3,smoothstep(.25,.85,f));
 c=mix(c,vC*1.35+.08,smoothstep(.5,.75,fil)*.7);
 c=mix(c,vec3(1.2),smoothstep(.74,.8,fil*.62+fin*.4)+smoothstep(.86,.93,f+.12*(fin-.5)));
 c=mix(c,vec3(1.3),smoothstep(.95,.985,dot(N,normalize(vec3(-.35,.8,.45)))));
 gl_FragColor=vec4(c,.93);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }));
    m.frustumCulled = false; m.name = 'arche'; m.visible = false; scene.add(m);
    onShaderFailure('arche', () => { this.mort = true; m.visible = false; });
    this.n = 0;
  }
  /** pts : [[x, y, z, rayon], …] de la tête à la queue ; c : couleur linéaire ; graine : décalage des veines. */
  trace(pts, c, graine) {
    const { ANNEAUX, PAR } = this;
    const L = pts.length; if (L < 2) return;
    const N = (L - 1) * PAR + 1; if (this.n + N + 3 > ANNEAUX) return;
    const at = (i) => pts[Math.max(0, Math.min(L - 1, i))]; let long = graine;
    _n.set(0, 0, 0);
    for (let k = -1; k <= N; k++) {
      const q = Math.max(0, Math.min(N - 1, k)) / PAR, i = Math.min(L - 2, q | 0), t = q - i, p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      _p.set(cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t), cr(p0[2], p1[2], p2[2], p3[2], t));
      _t.set(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]); const l = _t.length() || 1; _t.multiplyScalar(1 / l);
      _n.crossVectors(_t, Math.abs(_t.y) > .97 ? _a.set(1, 0, 0) : UP).normalize(); _b.crossVectors(_n, _t);
      const u = Math.max(0, Math.min(N - 1, k)) / (N - 1), bout = k < 0 || k === N, tete = Math.min(1, u * 9 + .55), queue = Math.min(1, (1 - u) * 5 + .12);
      const r = bout ? .001 : (p1[3] + (p2[3] - p1[3]) * t) * tete * queue * (1 + .13 * Math.sin(long * 5));
      if (bout) _p.addScaledVector(_t, k < 0 ? -p1[3] * .55 : p2[3] * .4);
      this._anneau(_p, r, c, long, k > -1 || true); long += l / PAR;
    }
    this._anneau(_p, .001, c, long, false); // coupure entre deux arches
  }
  _anneau(p, r, c, long, plein) {
    const { COTES } = this;
    const A = this.g.attributes, o = this.n++ * (COTES + 1);
    for (let j = 0; j <= COTES; j++) {
      const a = j / COTES * Math.PI * 2, s = Math.sin(a), k = Math.cos(a), i = o + j; _a.set(_n.x * k + _b.x * s, _n.y * k + _b.y * s, _n.z * k + _b.z * s);
      A.position.setXYZ(i, p.x + _a.x * r, p.y + _a.y * r, p.z + _a.z * r); A.normal.setXYZ(i, _a.x, _a.y, _a.z); A.aQ.setXYZ(i, long, j / COTES, plein ? 1 : 0); A.color.setXYZ(i, c[0], c[1], c[2]);
    }
  }
  flush(temps) {
    const { COTES } = this;
    const m = this.mesh; m.visible = this.n > 1 && !this.mort;
    if (m.visible) { m.material.uniforms.uT.value = temps; this.g.setDrawRange(0, (this.n - 1) * COTES * 6); for (const a of Object.values(this.g.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * (COTES + 1) * a.itemSize); a.needsUpdate = true; } }
    this.n = 0;
  }
}
