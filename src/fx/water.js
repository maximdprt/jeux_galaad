import * as THREE from 'three';

/**
 * Eau peinte : une seule famille de matériaux, opaque et sans lumière, pour tous les tirs,
 * éclaboussures et gouttes. Chaque forme est un InstancedMesh dont l'axe long est +Z.
 *
 * Paramètres par instance (iFx) :
 *   x  teinte du corps    0 = eau cyan, 1 = couleur de l'instance
 *   y  accent d'équipe    queue et liseré extérieur (0..1)
 *   z  finesse            épaisseur du tube des anneaux (1 → 0 pour disparaître)
 */
const VERT = /* glsl */ `
attribute vec3 iFx;
uniform float uMin;
varying vec3 vN, vView, vTint, vFx;
varying float vUp, vZ;
void main() {
  mat3 m = mat3(instanceMatrix);
  vec3 s2 = max(vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])), vec3(1e-9));
  vec3 p = position;
  #ifdef RING
    vec3 c = vec3(normalize(p.xy), 0.0);
    p = c + (p - c) * iFx.z;
  #endif
  #ifdef CROWN
    p.xy = mix(normalize(p.xy), p.xy, iFx.z); // la collerette se referme en liseré avant de disparaître
  #endif
  vec4 origin = viewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
  // Taille minimale à l'écran : un tir reste lisible au loin, sa collision ne change pas.
  float grow = clamp(uMin * -origin.z / sqrt(s2.x), 1.0, 3.2);
  vec3 world = m * (p * vec3(grow, grow, mix(1.0, grow, 0.35)));
  vec3 n = normalize(m * (normal / s2));
  vec4 mv = viewMatrix * vec4(instanceMatrix[3].xyz + world, 1.0);
  vN = mat3(viewMatrix) * n;
  vUp = n.y;
  vZ = position.z;
  vView = -mv.xyz;
  vTint = instanceColor;
  vFx = iFx;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying vec3 vN, vView, vTint, vFx;
varying float vUp, vZ;
void main() {
  vec3 n = normalize(vN);
  float facing = abs(dot(n, normalize(vView)));
  float edge = 1.0 - facing;
  float up = gl_FrontFacing ? vUp : -vUp;

  float foe = smoothstep(0.7, 0.95, vFx.y); // accent plein = tir adverse
  vec3 core = mix(vec3(0.00, 0.62, 1.05), vTint * 0.95 + 0.02, max(vFx.x, foe * 0.78));
  vec3 deep = mix(vec3(0.00, 0.045, 0.36), vTint * 0.46, vFx.x); // une peinture vive, jamais brune
  deep = mix(deep, vTint * 0.3, foe);
  vec3 foam = vec3(1.05, 1.28, 1.4);

  // Reflets peints : cœur clair, flancs profonds, rebond cyan dessous, éclat blanc dessus.
  vec3 col = mix(core, deep, smoothstep(0.05, 0.42, edge));
  col = mix(col, mix(core * 1.15, vec3(0.05, 0.75, 1.1), foe * 0.7), smoothstep(0.35, 0.8, -up));
  col = mix(col, foam, smoothstep(0.70, 0.78, up) * smoothstep(0.05, 0.3, edge));

  #ifdef TAIL
    float tail = 1.0 - smoothstep(-0.60, -0.18, vZ);
    col = mix(col, vTint * 1.2 + 0.02, tail * vFx.y);
  #endif

  col += vTint * 0.35 * vFx.x * smoothstep(0.35, 0.95, up) * smoothstep(0.9, 0.3, edge); // la lumière glisse dessus
  // Liseré blanc ; un tir adverse (accent plein) porte en plus un large bord à sa couleur.
  col = mix(col, foam, smoothstep(0.74, 0.82, edge));
  col = mix(col, vTint * 1.25 + 0.02, smoothstep(0.62, 0.68, edge) * foe);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const profile = (points) => new THREE.LatheGeometry(
  new THREE.SplineCurve(points.map(([r, z]) => new THREE.Vector2(r, z))).getPoints(13)
    .map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 11).rotateX(Math.PI / 2);

/** Goutte effilée : queue en -0,82, ventre de rayon 1, nez en +0,18. */
const dropGeometry = () => profile([[0, -.82], [.05, -.62], [.13, -.42], [.36, -.24], [.72, -.08], [1, .04], [.84, .12], [.45, .165], [0, .18]]);
/** Lance : long fuseau pointu aux deux bouts. */
const lanceGeometry = () => profile([[0, -.9], [.24, -.7], [.5, -.45], [.78, -.2], [1, -.04], [.82, .03], [.4, .075], [0, .1]]);

/** Couronne d'éclaboussure : collerette évasée à sept langues, base au sol, axe +Z. */
function crownGeometry() {
  const around = 63, rows = 4, pos = [], index = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const a = i / around * Math.PI * 2, u = j / rows;
    const tongue = Math.pow(.5 + .5 * Math.cos(a * 7), .8) * (.72 + .28 * Math.sin(a * 4 + 1));
    const r = .5 + .5 * Math.pow(u, 1.5);
    pos.push(Math.cos(a) * r, Math.sin(a) * r, u * (.3 + .7 * tongue));
    if (j < rows && i < around) {
      const k = j * (around + 1) + i, l = k + around + 1;
      index.push(k, k + 1, l, k + 1, l + 1, l);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Lot d'instances réécrit à chaque image, sans allocation. Au-delà de `max`, on ignore. */
export class Batch {
  constructor(scene, geometry, max, defines, minSize) {
    this.max = max;
    this.near = .24; // taille maximale par mètre de distance à l'œil
    this.hide = 0; // plus près que cette distance, rien n'est dessiné
    this.count = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, defines, side: THREE.DoubleSide,
      uniforms: { uMin: { value: minSize } },
    });
    this.mesh = new THREE.InstancedMesh(geometry, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.fxAttr = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    geometry.setAttribute('iFx', this.fxAttr);
    this.attrs = [this.mesh.instanceMatrix, this.mesh.instanceColor, this.fxAttr];
    for (const a of this.attrs) a.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Instance en (x,y,z), axe long selon (dx,dy,dz) unitaire, `roll` autour de cet axe. */
  put(x, y, z, dx, dy, dz, sx, sy, sz, r, g, b, body = 0, accent = 0, thin = 1, roll = 0) {
    if (this.count >= this.max) return;
    // Collé aux yeux, un effet couvrirait l'écran : sa taille reste bornée par la distance à la caméra.
    const e = Batch.eye;
    if (e) {
      const far = Math.hypot(x - e.x, y - e.y, z - e.z);
      if (far < this.hide) return;
      const cap = far * this.near + .004, big = Math.max(sx, sy, sz * .5);
      if (big > cap) { const f = cap / big; sx *= f; sy *= f; sz *= f; }
    }
    const i = this.count++, m = this.attrs[0].array, o = i * 16;
    // Base orthonormée autour de l'axe (repère de référence : Y, ou X si l'axe est vertical).
    let ax, ay, az;
    if (Math.abs(dy) < .99) { ax = dz; ay = 0; az = -dx; } else { ax = 0; ay = -dz; az = dy; }
    const l = 1 / Math.hypot(ax, ay, az);
    ax *= l; ay *= l; az *= l;
    let bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
    if (roll) {
      const c = Math.cos(roll), s = Math.sin(roll);
      const ux = ax * c + bx * s, uy = ay * c + by * s, uz = az * c + bz * s;
      bx = bx * c - ax * s; by = by * c - ay * s; bz = bz * c - az * s;
      ax = ux; ay = uy; az = uz;
    }
    m[o] = ax * sx; m[o + 1] = ay * sx; m[o + 2] = az * sx; m[o + 3] = 0;
    m[o + 4] = bx * sy; m[o + 5] = by * sy; m[o + 6] = bz * sy; m[o + 7] = 0;
    m[o + 8] = dx * sz; m[o + 9] = dy * sz; m[o + 10] = dz * sz; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const c = this.attrs[1].array, f = this.attrs[2].array, q = i * 3;
    c[q] = r; c[q + 1] = g; c[q + 2] = b;
    f[q] = body; f[q + 1] = accent; f[q + 2] = thin;
  }

  flush() {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

export class Water {
  /** Œil du joueur (position de caméra, lue à chaque image). */
  set eye(v) { Batch.eye = v; }

  constructor(scene) {
    this.drop = new Batch(scene, dropGeometry(), 220, { TAIL: 1 }, .011);
    this.lance = new Batch(scene, lanceGeometry(), 140, { TAIL: 1 }, .007);
    this.ring = new Batch(scene, new THREE.TorusGeometry(1, .13, 6, 28), 140, { RING: 1 }, 0);
    this.crown = new Batch(scene, crownGeometry(), 56, { CROWN: 1 }, 0);
    this.bead = new Batch(scene, new THREE.SphereGeometry(1, 9, 7), 760, {}, .0016);
    this.bead.hide = .8;
    this.bead.near = .05; // une goutte reste une goutte, même collée à la caméra
    this.bete = new Batch(scene, new THREE.SphereGeometry(1, 14, 10), 620, {}, 0); // le bestiaire : gros volumes, jamais rétrécis par la distance
    this.bete.near = .6; this.bete.hide = .35;
    this.batches = [this.drop, this.lance, this.ring, this.crown, this.bead, this.bete];
  }
  begin() { for (const b of this.batches) b.count = 0; }
  end() { for (const b of this.batches) b.flush(); }
}
