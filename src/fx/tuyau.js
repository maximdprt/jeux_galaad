// Le tuyau de l'Orque : une gaine annelée souple qui descend du ventre de l'arme jusqu'à l'eau, avec les gorgées
// d'encre qui remontent dedans. Un seul maillage instancié par scène (monde, ou vue FPS).
import * as THREE from 'three';

const N = 30, V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const _p = V(), _q = V(), _d = V(), _s = V(), _m = new THREE.Matrix4(), _r = new THREE.Quaternion(), _c = new THREE.Color();
const CLAIR = new THREE.Color('#19cbd3'), SOMBRE = new THREE.Color('#0b7f95'), BAGUE = new THREE.Color('#ff8a1c');

export class Tuyau {
  constructor(scene, max = 10) {
    const geo = new THREE.LatheGeometry([[.8, -.56], [.98, -.36], [1.04, 0], [.98, .36], [.8, .56]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: .32, metalness: .02 }), N * max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.setColorAt(0, CLAIR);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false;
    scene.add(this.mesh); this.n = 0; this.max = N * max;
  }

  /**
   * De `a` (embout) à `b` (eau). `k` : part sortie, 0 à 1. `encre` : couleur qui remonte, ou null à sec.
   * `r` : rayon en mètres, `t` : temps. Rend le bout réel dans `bout`.
   */
  put(a, b, k, encre, r, t, bout) {
    if (this.n + N > this.max) return;
    const l = a.distanceTo(b), mou = .16 * l * Math.sin(Math.min(1, k * 1.2) * 3.14 * .5);
    const point = (u, out) => { // il tombe droit, se gonfle d'un ventre qui bat, puis plonge
      out.lerpVectors(a, b, u * k); const s = Math.sin(u * k * Math.PI);
      out.x += s * mou * Math.sin(t * 5.3 + a.z) * .5 + Math.sin(u * 9 - t * 21) * .012 * s; out.z += s * mou; out.y -= s * mou * .15;
      return out;
    };
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1); point(Math.max(0, u - .02), _p); point(Math.min(1, u + .02), _q); _d.subVectors(_q, _p); if (_d.lengthSq() < 1e-9) _d.set(0, -1, 0);
      _r.setFromUnitVectors(UP, _d.normalize()); point(u, _p);
      const g = encre ? Math.max(0, Math.sin(u * 13 + t * 24)) ** 4 : 0, fin = i >= N - 3 ? 1.35 + (i - N + 3) * .32 : i < 2 ? 1.2 : 1; // la gorgée gonfle la gaine, le bout s'évase
      _s.set(r * (fin + g * .55), l * k / N * 1.12 / 1.1, r * (fin + g * .55));
      this.mesh.setMatrixAt(this.n, _m.compose(_p, _r, _s));
      _c.copy(i >= N - 3 || i < 1 ? BAGUE : i % 2 ? CLAIR : SOMBRE); if (g > .05) _c.lerp(encre, Math.min(1, g * 1.3));
      this.mesh.setColorAt(this.n++, _c);
    }
    if (bout) point(1, bout);
  }

  flush() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    this.n = 0;
  }
}
