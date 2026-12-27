import { FINITIONS } from './poissons.js';
import * as THREE from 'three';

/*
 * Arsenal animal : 7 familles, 3 skins chacune (A, B, C des planches d'atelier/arsenal).
 * Modèles three.js procéduraux, même contrat que weaponMeshes.js :
 *   l'arme pointe vers -Z, la poignée est à l'origine, y vers le haut.
 *   userData = { muzzle, ink, inkMats, grips, skin, family, parts? }
 * Le réservoir (ink) prend la couleur de l'équipe : les skins ne cachent jamais l'équipe.
 * Seules les armes existantes sont jouables : chaque famille habille un type de jeu.
 */

export const FAMILIES = [
  { id: 'requin', name: 'Requin', type: 5, skins: ['Grand blanc', 'Marteau', 'Baleine'] },
  { id: 'dauphins', name: 'Dauphins', type: 0, skins: ['Lagon', 'Perle rose', 'Abysse doré'] },
  { id: 'manta', name: 'Manta', type: 1, skins: ['Nuit étoilée', 'Améthyste', 'Corail'] },
  { id: 'espadon', name: 'Espadon', type: 2, skins: ['Voilier', 'Impérial', 'Spectre'] },
  { id: 'hippocampe', name: 'Hippocampe', type: 10, skins: ['Rubis', 'Dragon perle', 'Jade'] },
  { id: 'marteau', name: 'Marteau', type: 11, skins: FINITIONS[11] },
  { id: 'huitre', name: 'Huître', type: 12, skins: FINITIONS[12] },
  { id: 'meduse', name: 'Méduse', type: 13, skins: FINITIONS[13] },
  { id: 'nautile', name: 'Nautile', type: 14, skins: FINITIONS[14] },
  { id: 'orque', name: 'Orque Turbo', type: 15, skins: FINITIONS[15] },
];
export const FAMILY_BY_TYPE = Object.fromEntries(FAMILIES.map((f) => [f.type, f]));
export const SKIN_LETTERS = ['A', 'B', 'C'];

/* ------------------------------------------------------------------ matériaux */

const matCache = new Map();
function M(color, { r = 0.32, m = 0.1, e = 0, ec = null, cc = 0.7, op = 1, side = THREE.FrontSide } = {}) {
  const key = [color, r, m, e, ec, cc, op, side].join('|');
  let mat = matCache.get(key);
  if (!mat) {
    mat = new THREE.MeshPhysicalMaterial({
      color, roughness: r, metalness: m, clearcoat: cc, clearcoatRoughness: 0.18,
      emissive: e ? (ec ?? color) : 0x000000, emissiveIntensity: e,
      transparent: op < 1, opacity: op, depthWrite: op >= 1, side,
    });
    matCache.set(key, mat);
  }
  return mat;
}
const glow = (c, e = 1.3) => M(c, { r: 0.2, e, cc: 0.4 });
const GLASS = () => M(0xdff8ff, { r: 0.05, op: 0.16, cc: 1 });
const RUBBER = () => M(0x161824, { r: 0.75, cc: 0.1 });
const GUNMETAL = () => M(0x3a4152, { r: 0.35, m: 0.75, cc: 0.3 });
const SILVER = () => M(0xc9d2de, { r: 0.22, m: 0.85, cc: 0.4 });
const GOLD = () => M(0xffc35a, { r: 0.26, m: 0.9, cc: 0.4 });
const WHITE = () => M(0xf4f1ea, { r: 0.4 });
const BLACK = () => M(0x07070c, { r: 0.3 });

function inkMaterial(color) {
  return new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.15, clearcoat: 1 });
}

/* ------------------------------------------------------------------ outils */

const V = (x, y, z) => new THREE.Vector3(x, y, z);
let G; // groupe en construction
let Q = 1; // qualité : 1 vue FPS, 0.6 vue distante

const seg = (n) => Math.max(5, Math.round(n * Q));

function add(geo, mat, x = 0, y = 0, z = 0, parent = G) {
  const o = new THREE.Mesh(geo, mat);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
/** Corps de révolution : profil [[rayon, avancée]], l'avancée part vers -Z. */
function lathe(profile, mat, { sx = 1, sy = 1, x = 0, y = 0, z = 0, n = 22, parent = G } = {}) {
  const pts = profile.map(([r, d]) => new THREE.Vector2(Math.max(r, 0.0005), d));
  const geo = new THREE.LatheGeometry(pts, seg(n));
  geo.rotateX(-Math.PI / 2);
  const o = add(geo, mat, x, y, z, parent);
  o.scale.set(sx, sy, 1);
  return o;
}
function ball(mat, x, y, z, rx, ry = rx, rz = rx, parent = G) {
  const o = add(new THREE.SphereGeometry(1, seg(18), seg(12)), mat, x, y, z, parent);
  o.scale.set(rx, ry, rz);
  return o;
}
/** Cylindre le long de Z (avancée d0 -> d1). */
function tubeZ(r0, r1, d0, d1, mat, x = 0, y = 0, n = 16, parent = G) {
  const geo = new THREE.CylinderGeometry(r1, r0, Math.abs(d1 - d0), seg(n));
  geo.rotateX(-Math.PI / 2);
  return add(geo, mat, x, y, -(d0 + d1) / 2, parent);
}
function ringZ(r, t, d, mat, x = 0, y = 0, parent = G) {
  return add(new THREE.TorusGeometry(r, t, seg(8), seg(28)), mat, x, y, -d, parent);
}
/** Barre entre deux points. */
function rod(a, b, r, mat, parent = G) {
  const va = V(...a), vb = V(...b), d = vb.clone().sub(va);
  const o = add(new THREE.CylinderGeometry(r, r, d.length(), seg(10)), mat, 0, 0, 0, parent);
  o.position.copy(va).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return o;
}
function curve(points, r, mat, parent = G, closed = false) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed);
  return add(new THREE.TubeGeometry(path, seg(32), r, seg(8), closed), mat, 0, 0, 0, parent);
}
/** Nageoire plate : points [avancée, hauteur] dans le plan vertical, épaisseur t, décalée en x. */
function fin(points, t, mat, x = 0, y = 0, z = 0, parent = G) {
  const s = new THREE.Shape(points.map(([d, h]) => new THREE.Vector2(d, h)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.45, bevelSize: t * 0.45, bevelSegments: 2, curveSegments: seg(10) });
  geo.translate(0, 0, -t / 2);
  geo.rotateY(Math.PI / 2);
  return add(geo, mat, x, y, z, parent);
}
/** Aile horizontale : points [avancée, latéral] dans le plan horizontal. */
function wing(points, t, mat, y = 0, parent = G) {
  const s = new THREE.Shape(points.map(([d, l]) => new THREE.Vector2(d, l)));
  const geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.5, bevelSize: t * 0.5, bevelSegments: 2, curveSegments: seg(12) });
  geo.translate(0, 0, -t / 2);
  geo.rotateX(Math.PI / 2); // (d, l, z) -> (d, z, l) ... puis d vers -Z
  geo.rotateY(Math.PI / 2);
  return add(geo, mat, 0, y, 0, parent);
}
/** Œil expressif, côté s (+1 droite, -1 gauche). */
function eye(x, y, d, s, iris, size = 1, angry = 0.5, lid = null) {
  const k = 0.03 * size;
  const g = new THREE.Group();
  g.position.set(x, y, -d);
  g.rotation.y = s * 0.5;
  G.add(g);
  ball(WHITE(), 0, 0, 0, k * 0.55, k, k, g);
  ball(M(iris, { r: 0.2, e: 0.25 }), s * k * 0.42, 0.0, -k * 0.12, k * 0.25, k * 0.62, k * 0.62, g);
  ball(BLACK(), s * k * 0.55, 0.0, -k * 0.16, k * 0.14, k * 0.34, k * 0.32, g);
  ball(WHITE(), s * k * 0.6, k * 0.25, -k * 0.32, k * 0.05, k * 0.12, k * 0.12, g);
  if (lid) {
    const l = ball(lid, 0, k * 0.55, 0, k * 0.62, k * 0.6, k * 1.15, g);
    l.rotation.x = -angry * s * 0.0;
    l.rotation.z = s * angry * 0.6;
  }
  return g;
}
function teeth(xs, y, d0, d1, n, up, mat = WHITE()) {
  const geo = new THREE.ConeGeometry(0.011, 0.03, seg(6));
  if (!up) geo.rotateX(Math.PI);
  for (const x of xs) for (let i = 0; i < n; i++) {
    const d = d0 + (d1 - d0) * (i / Math.max(1, n - 1));
    add(geo, mat, x, y, -d);
  }
}
function spots(fn, n, r, mat, seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const geo = new THREE.SphereGeometry(1, seg(8), seg(6));
  for (let i = 0; i < n; i++) {
    const p = fn(rnd(), rnd());
    if (!p) continue;
    const o = add(geo, mat, p[0], p[1], p[2]);
    const k = r * (0.7 + rnd() * 0.6);
    o.scale.set(k, k, k * 0.55);
    o.lookAt(o.position.clone().add(V(p[3] ?? 0, p[4] ?? 1, p[5] ?? 0)));
  }
}
/** Réservoir vitré + encre de l'équipe. axis 'z' (long) ou 'x' (tambour). */
function tank(x, y, d, len, r, inkMat, band, axis = 'z') {
  const glass = add(new THREE.CapsuleGeometry(r, len, seg(6), seg(18)), GLASS(), x, y, -d);
  const ink = add(new THREE.SphereGeometry(1, seg(16), seg(12)), inkMat, x, y - r * 0.08, -d);
  if (axis === 'z') {
    glass.rotation.x = Math.PI / 2;
    ink.scale.set(r * 0.82, r * 0.78, (len / 2 + r) * 0.85);
    for (const k of [-1, 1]) ringZ(r * 1.04, r * 0.14, d + k * (len / 2 + r * 0.35), band, x, y);
  } else {
    glass.rotation.z = Math.PI / 2;
    ink.scale.set((len / 2 + r) * 0.85, r * 0.8, r * 0.82);
    for (const k of [-1, 1]) {
      const t = add(new THREE.TorusGeometry(r * 1.04, r * 0.14, seg(8), seg(24)), band, x + k * (len / 2 + r * 0.35), y, -d);
      t.rotation.y = Math.PI / 2;
    }
  }
  ink.geometry.parameters.radius = r;
  return ink;
}
/** Poignée pistolet, garde de détente, détente. */
function pistolGrip(accent, { x = 0, y = 0, d = 0, guard = SILVER(), trig = null } = {}) {
  const g = add(new THREE.CapsuleGeometry(0.034, 0.12, seg(4), seg(12)), RUBBER(), x, y - 0.1, -d + 0.03);
  g.scale.set(0.85, 1, 1.15);
  g.rotation.x = 0.28;
  for (let i = 0; i < 4; i++) {
    const rib = add(new THREE.TorusGeometry(0.034, 0.005, seg(5), seg(16)), RUBBER(), x, y - 0.06 - i * 0.03, -d + 0.02 + i * 0.008);
    rib.rotation.x = Math.PI / 2 + 0.28;
    rib.scale.set(0.9, 1.2, 1);
  }
  const cap = add(new THREE.CylinderGeometry(0.036, 0.04, 0.025, seg(14)), accent, x, y - 0.185, -d + 0.055);
  cap.rotation.x = 0.28;
  cap.scale.set(0.9, 1, 1.25);
  curve([[x, y - 0.045, -d - 0.02], [x, y - 0.1, -d - 0.06], [x, y - 0.085, -d - 0.13], [x, y - 0.03, -d - 0.14]], 0.008, guard);
  const t = add(new THREE.TorusGeometry(0.025, 0.007, seg(6), seg(12), Math.PI * 0.8), trig || accent, x, y - 0.045, -d - 0.075);
  t.rotation.set(0, Math.PI / 2, -0.4);
  return { pos: V(x, y - 0.1, -d + 0.03), axis: V(0, 1, -0.28).normalize() };
}
function muzzleAt(x, y, d) {
  const m = new THREE.Object3D();
  m.position.set(x, y, -d);
  G.add(m);
  return m;
}
function begin(fp) {
  G = new THREE.Group();
  Q = fp ? 1 : 0.6;
  return G;
}
/** Ramène les pièces des sous-groupes décoratifs (yeux...) dans leur conteneur animé le plus proche. */
function flatten(root, keep) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    let c = m.parent;
    while (c !== root && !keep.has(c)) c = c.parent;
    if (m.parent !== c) c.attach(m);
  }
  const empty = [];
  root.traverse((o) => { if (o.isGroup && o !== root && !keep.has(o) && !o.children.length) empty.push(o); });
  for (const e of empty) e.removeFromParent();
}
function done(fam, skin, muzzle, ink, inkMat, grips, extra = {}) {
  const g = G;
  const keep = new Set([...(extra.parts || []), g.userData.spin].filter(Boolean));
  flatten(g, keep);
  if (keep.size) extra.animate = () => {}; // batchWeapon descend dans les groupes animés
  g.userData = { muzzle, ink, inkMats: [inkMat], grips, family: fam, skin, ...extra };
  g.name = `${fam}-${SKIN_LETTERS[skin]}`;
  G = null;
  return g;
}
const gripPt = (x, y, z, ax, ay, az) => ({ pos: V(x, y, z), axis: V(ax, ay, az).normalize() });

/* =================================================================== REQUIN (Rafale corail) */

const REQUIN = [
  { body: 0x2459e0, belly: 0xf1f3f6, accent: 0x2f7bff, eye: 0x3ab0ff, stock: 0xe8ecf2 },
  { body: 0x2a2a3c, belly: 0xc9ccd6, accent: 0xff7a1a, eye: 0xffa21a, stock: 0x2a2a3c },
  { body: 0x2aa8a8, belly: 0xeef3f3, accent: 0x8a3cff, eye: 0x9a5cff, stock: 0x2aa8a8 },
];
function makeRequin(ink, skin, fp) {
  begin(fp);
  const P = REQUIN[skin], body = M(P.body, { r: 0.28 }), belly = M(P.belly, { r: 0.4 }), acc = M(P.accent, { r: 0.3 });
  const inkMat = inkMaterial(ink);
  const prof = [[0.0, -0.06], [0.06, -0.04], [0.085, 0.06], [0.095, 0.2], [0.09, 0.34], [0.075, 0.44], [0.05, 0.5], [0.0, 0.52]];
  if (skin === 1) {
    lathe(prof.slice(0, 6).concat([[0.06, 0.46], [0, 0.47]]), body, { sx: 0.9, sy: 0.95, y: 0.04 });
    // tête de marteau
    const head = add(new THREE.CapsuleGeometry(0.05, 0.26, seg(6), seg(14)), body, 0, 0.05, -0.48);
    head.rotation.z = Math.PI / 2;
    head.scale.set(1, 1, 0.75);
    for (const s of [-1, 1]) eye(s * 0.17, 0.06, 0.49, s, P.eye, 1.15, 0.7, body);
    tubeZ(0.03, 0.03, 0.5, 0.56, GUNMETAL(), 0, 0.03);
    ringZ(0.032, 0.008, 0.56, acc, 0, 0.03);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const gl = add(new THREE.BoxGeometry(0.006, 0.05, 0.012), glow(P.accent, 1.6), s * 0.088, 0.03, -0.25 - i * 0.04);
      gl.rotation.x = 0.3;
    }
    fin([[0.05, 0], [0.2, 0], [0.05, 0.13], [0.0, 0.11]], 0.012, body, 0, 0.12, -0.12);
  } else {
    lathe(prof, body, { sx: skin === 2 ? 0.95 : 0.85, sy: 0.95, y: 0.04 });
    // ventre clair
    lathe(prof.map(([r, d]) => [r * 0.97, d]), belly, { sx: 0.88, sy: 0.6, y: 0.0 });
    for (const s of [-1, 1]) eye(s * 0.062, 0.085, 0.4, s, P.eye, 1, 0.8, body);
    fin([[0.0, 0], [0.18, 0], [0.04, 0.15], [-0.03, 0.14]], 0.012, body, 0, 0.12, -0.14);
    for (const s of [-1, 1]) {
      const f = fin([[0, 0], [0.12, 0], [-0.04, -0.08]], 0.01, body, s * 0.08, -0.01, -0.28);
      f.rotation.z = s * 0.6;
      for (let i = 0; i < 3; i++) {
        const gill = add(new THREE.BoxGeometry(0.006, 0.05, 0.008), skin === 0 ? BLACK() : acc, s * 0.083, 0.04, -0.27 - i * 0.03);
        gill.rotation.x = 0.35;
      }
    }
    if (skin === 0) {
      // gueule ouverte et dents
      const mouth = lathe([[0.0, 0.43], [0.055, 0.46], [0.05, 0.52], [0, 0.53]], M(0xa0182a, { r: 0.6 }), { sx: 0.95, sy: 0.55, y: 0.01 });
      mouth.position.z -= 0.005;
      teeth([-0.035, 0.035], 0.04, 0.44, 0.52, 4, false);
      teeth([-0.035, 0.035], -0.02, 0.44, 0.52, 4, true);
      tubeZ(0.022, 0.026, 0.46, 0.56, GUNMETAL(), 0, 0.01);
      ringZ(0.027, 0.006, 0.56, acc, 0, 0.01);
      // damier sur l'aileron
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) add(new THREE.BoxGeometry(0.016, 0.014, 0.014), WHITE(), 0, 0.2 + j * 0.014, -0.17 - i * 0.016);
    } else {
      // requin-baleine : taches et canon à cage violette
      spots((u, v) => {
        const d = 0.05 + u * 0.38, a = -0.3 + v * 1.9;
        const r = 0.09 * 0.95;
        return [Math.cos(a) * r * (Math.cos(a) > 0 ? 1 : -1) * 0.95, 0.04 + Math.sin(a) * r * 0.95, -d, Math.cos(a), Math.sin(a), 0];
      }, 34, 0.008, WHITE(), 3);
      tubeZ(0.05, 0.05, 0.47, 0.56, acc, 0, 0.03);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        add(new THREE.BoxGeometry(0.008, 0.012, 0.08), BLACK(), Math.cos(a) * 0.05, 0.03 + Math.sin(a) * 0.05, -0.515).lookAt(V(0, 0.03, -0.515));
      }
      tubeZ(0.02, 0.02, 0.5, 0.6, GUNMETAL(), 0, 0.03);
      // tambour violet
      const drumInk = tank(-0.09, -0.07, 0.25, 0.04, 0.06, inkMat, acc, 'x');
      drumInk.userData.side = true;
    }
  }
  // réservoir arrière + crosse
  const inkMesh = tank(0, 0.06, 0.02, 0.12, 0.052, inkMat, GUNMETAL());
  curve([[0, 0.06, -0.05], [0.04, 0.0, -0.08], [0.02, -0.04, -0.14]], 0.008, acc);
  if (!fp) {
    // crosse : hors champ en vue FPS (elle encombrerait le bas de l'écran)
    const stock = M(P.stock, { r: 0.35 });
    curve([[0, 0.05, 0.12], [0, 0.03, 0.24], [0, -0.06, 0.27], [0, -0.07, 0.17], [0, -0.03, 0.08]], 0.02, stock);
    ball(stock, 0, -0.01, 0.27, 0.025, 0.06, 0.02);
  } else ball(M(P.stock, { r: 0.35 }), 0, 0.05, 0.1, 0.04, 0.035, 0.03);
  // chargeur
  if (skin !== 2) {
    const mag = add(new THREE.BoxGeometry(0.045, 0.16, 0.06), RUBBER(), 0, -0.1, -0.2);
    mag.rotation.x = -0.12;
    for (let i = 0; i < 2; i++) add(new THREE.BoxGeometry(0.047, 0.012, 0.062), acc, 0, -0.09 - i * 0.03, -0.205);
  }
  const g0 = pistolGrip(acc, { y: 0, d: 0 });
  const muzzle = muzzleAt(0, skin === 0 ? 0.01 : 0.03, 0.6);
  return done('requin', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, -0.02, -0.25, 0, 1, 0)]);
}

/* ================================================================= DAUPHINS (Nautilus) */

const DAUPHIN = [
  { body: 0x3cb8ea, belly: 0xeef6fb, accent: 0x2ad8ff, eye: 0x2a7ad8, metal: SILVER, nose: 0x3cb8ea },
  { body: 0xf28bb4, belly: 0xfad6e4, accent: 0xff4fa6, eye: 0xc8147a, metal: GOLD, nose: 0xf28bb4 },
  { body: 0x1d2a78, belly: 0xc8cce0, accent: 0x2f6bff, eye: 0xffb300, metal: GOLD, nose: 0x1d2a78 },
];
function onePistol(P, skin, inkMat, x, mirror) {
  const body = M(P.body, { r: 0.25 }), belly = M(P.belly, { r: 0.35 }), metal = P.metal();
  const s = mirror ? -1 : 1;
  const sub = new THREE.Group();
  sub.position.x = x;
  const prev = G;
  G.add(sub);
  G = sub;
  lathe([[0, -0.08], [0.045, -0.06], [0.07, 0.02], [0.074, 0.14], [0.062, 0.24], [0.04, 0.3], [0.0, 0.32]], body, { sx: 0.85, y: 0.05 });
  lathe([[0, -0.06], [0.04, -0.03], [0.064, 0.06], [0.06, 0.2], [0.04, 0.27], [0, 0.29]], belly, { sx: 0.82, sy: 0.6, y: 0.02 });
  const noseLen = skin === 1 ? 0.24 : 0.12;
  tubeZ(0.024, skin === 1 ? 0.014 : 0.02, 0.28, 0.3 + noseLen, M(P.nose, { r: 0.25 }), 0, 0.045);
  ringZ(skin === 2 ? 0.022 : 0.016, skin === 2 ? 0.008 : 0.005, 0.3 + noseLen, metal, 0, 0.045);
  if (skin === 2) for (let i = 1; i < 3; i++) ringZ(0.021, 0.006, 0.3 + noseLen - i * 0.02, metal, 0, 0.045);
  for (const k of [-1, 1]) eye(k * 0.045, 0.075, 0.24, k, P.eye, 0.85, 0.6, body);
  // ailerons dorsaux
  fin([[0, 0], [0.14, 0], [0.02, 0.12], [-0.03, 0.11]], 0.01, body, 0, 0.1, -0.08);
  if (skin === 2) {
    fin([[0, 0], [0.1, 0], [0.0, 0.09], [-0.03, 0.08]], 0.01, body, 0, 0.1, 0.03);
    for (const k of [0, 1]) curve([[0.055, 0.08, 0.02 - k * 0.12], [0.065, 0.05, -0.04 - k * 0.12], [0.06, 0.02, -0.1 - k * 0.12]], 0.007, GOLD());
    for (const k of [0, 1]) curve([[-0.055, 0.08, 0.02 - k * 0.12], [-0.065, 0.05, -0.04 - k * 0.12], [-0.06, 0.02, -0.1 - k * 0.12]], 0.007, GOLD());
  }
  if (skin === 0) {
    // mire sur l'aileron
    const ring = add(new THREE.TorusGeometry(0.018, 0.003, seg(6), seg(18)), glow(P.accent, 1.2), 0, 0.17, -0.14);
    ring.rotation.y = Math.PI / 2;
  }
  if (skin === 1) {
    for (const k of [-1, 1]) curve([[k * 0.058, 0.07, 0.0], [k * 0.062, 0.09, -0.07], [k * 0.05, 0.08, -0.15]], 0.006, M(0xffffff, { r: 0.3 }));
    ball(M(0xf8f0ff, { r: 0.08, m: 0.2, cc: 1, e: 0.15, ec: 0xffd0f0 }), s * 0.07, -0.01, -0.02, 0.022);
  }
  const pf = fin([[0, 0], [0.09, 0], [-0.04, -0.07]], 0.01, body, s * 0.06, 0.0, -0.13);
  pf.rotation.z = s * 0.5;
  // réservoir sous le corps
  const ink = tank(0, -0.01, 0.1, 0.1, 0.04, inkMat, metal);
  const g = pistolGrip(M(P.accent, { r: 0.3 }), { y: 0, d: 0, guard: metal });
  const muzzle = muzzleAt(0, 0.045, 0.3 + noseLen + 0.02);
  G = prev;
  g.pos.x += x;
  return { sub, ink, grip: g, muzzle };
}
function makeDauphins(ink, skin, fp) {
  begin(fp);
  const P = DAUPHIN[skin];
  const inkMat = inkMaterial(ink);
  // vue FPS : un pistolet de chaque côté de l'écran ; vue distante : les deux mains rapprochées
  const sep = fp ? 0.86 : 0.34;
  const R = onePistol(P, skin, inkMat, 0, false);
  const L = onePistol(P, skin, inkMat, -sep, true);
  return done('dauphins', skin, R.muzzle, R.ink, inkMat, [R.grip, L.grip], { dual: true, muzzles: [R.muzzle, L.muzzle], parts: [R.sub, L.sub] });
}

/* ==================================================================== MANTA (Gyroflux) */

const MANTA = [
  { top: 0x1b2577, under: 0xe3e8f2, spot: 0x3ee6ff, eye: 0xffb21a, barrels: 3, metal: SILVER },
  { top: 0x6a2fc4, under: 0xcdb7f2, spot: 0xb28af5, eye: 0xff4fd8, barrels: 2, metal: SILVER },
  { top: 0xc4172c, under: 0xf1e9e2, spot: 0xffffff, eye: 0x3bd1ff, barrels: 0, metal: GOLD },
];
function makeManta(ink, skin, fp) {
  begin(fp);
  const P = MANTA[skin], top = M(P.top, { r: 0.28 }), under = M(P.under, { r: 0.4 }), metal = P.metal();
  const inkMat = inkMaterial(ink);
  const span = skin === 2 ? 0.36 : 0.3;
  // aile en losange (vue de dessus), légèrement bombée
  const half = [[0.62, 0], [0.5, 0.06], [0.28, span], [0.18, span * 0.98], [0.08, 0.1], [-0.12, 0.05]];
  const pts = half.concat(half.slice(1, -1).reverse().map(([d, l]) => [d, -l]), [[-0.12, -0.05]]);
  const w = wing(pts, 0.03, top, 0.05);
  w.scale.y = 1;
  const w2 = wing(pts.map(([d, l]) => [d - 0.01, l * 0.96]), 0.02, under, 0.03);
  // relèvement des pointes
  for (const s of [-1, 1]) {
    const tip = fin([[0, 0], [0.12, 0], [0.04, 0.06]], 0.012, top, s * span * 0.92, 0.06, -0.2);
    tip.rotation.z = -s * 1.1;
  }
  // tête bombée
  lathe([[0, 0.25], [0.08, 0.3], [0.09, 0.45], [0.07, 0.58], [0, 0.62]], top, { sx: 1.1, sy: 0.55, y: 0.06 });
  lathe([[0, 0.25], [0.07, 0.3], [0.08, 0.5], [0, 0.6]], under, { sx: 1.05, sy: 0.45, y: 0.03 });
  for (const s of [-1, 1]) {
    eye(s * 0.085, 0.08, 0.5, s, P.eye, 0.9, 0.8, top);
    if (skin === 1) fin([[0, 0], [0.05, 0], [-0.02, 0.07]], 0.01, top, s * 0.06, 0.07, -0.55);
  }
  // taches lumineuses sur le dos
  spots((u, v) => {
    const d = 0.02 + u * 0.5, l = (v * 2 - 1) * Math.max(0.02, Math.min(span, (0.6 - Math.abs(d - 0.24) * 1.6) * span / 0.6)) * 0.85;
    if (Math.abs(l) < 0.05 && d > 0.2) return null;
    return [l, 0.07, -d, 0, 1, 0];
  }, 40, 0.012, skin === 2 ? WHITE() : glow(P.spot, 0.9), 7 + skin);
  // canons
  if (P.barrels) {
    for (let i = 0; i < P.barrels; i++) {
      const x = (i - (P.barrels - 1) / 2) * (P.barrels === 3 ? 0.055 : 0.07);
      tubeZ(0.024, 0.026, 0.56, 0.68, metal, x, 0.04, 14);
      ringZ(0.027, 0.006, 0.68, skin === 0 ? glow(P.spot, 1.2) : glow(0xff4fd8, 1.2), x, 0.04);
    }
  } else {
    // bouche triangulaire tournante
    const tri = new THREE.Group();
    tri.position.set(0, 0.045, -0.64);
    G.add(tri);
    const prev = G;
    G = tri;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      rod([Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0], [Math.cos(a + 2.094) * 0.065, Math.sin(a + 2.094) * 0.065, 0], 0.012, GOLD());
      ball(glow(0xff9a1a, 1.4), Math.cos(a) * 0.035, Math.sin(a) * 0.035, -0.01, 0.014);
    }
    ball(GUNMETAL(), 0, 0, 0, 0.025);
    G = prev;
    tubeZ(0.05, 0.06, 0.56, 0.62, GUNMETAL(), 0, 0.045);
    G.userData.spin = tri;
  }
  // réservoir sur le dos
  const inkMesh = tank(0, 0.14, 0.2, 0.14, 0.045, inkMat, metal);
  rod([0, 0.08, -0.12], [0, 0.11, -0.14], 0.012, metal);
  rod([0, 0.08, -0.28], [0, 0.11, -0.26], 0.012, metal);
  // queue : crosse (B : longue queue fouet)
  if (skin === 1) curve([[0, 0.04, 0.1], [0, 0.0, 0.25], [0, -0.03, 0.4], [0, -0.06, 0.5]], 0.012, top);
  else curve([[0, 0.04, 0.1], [0, 0.03, 0.2]], 0.01, top);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.004, 0.006, 0.03), glow(0xffffff, 1), 0.06, 0.02, -0.06 - i * 0.02).rotation.y = 0.4;
  const g0 = pistolGrip(M(P.top, { r: 0.3 }), { y: 0, d: 0, guard: metal, trig: glow(P.spot, 0.8) });
  const muzzle = muzzleAt(0, 0.045, 0.7);
  const s = G.userData.spin;
  const g = done('manta', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, 0.02, -0.3, 0, 1, 0)]);
  if (s) g.userData.spin = s;
  return g;
}

/* ================================================================= ESPADON (Harpon boréal) */

const ESPADON = [
  { body: 0x1c46c8, belly: 0xd3dbe6, fin: 0x2a8cff, spot: 0x6ad8ff, eye: 0xfff23a, metal: SILVER, glass: false },
  { body: 0x4a1c8c, belly: 0xe2dbea, fin: 0x7b34d8, spot: 0xff5af0, eye: 0xfff23a, metal: GOLD, glass: false },
  { body: 0x2bc49a, belly: 0xbff5e0, fin: 0x47e0b4, spot: 0x6aff4a, eye: 0xd8ff2a, metal: SILVER, glass: true },
];
function makeEspadon(ink, skin, fp) {
  begin(fp);
  const P = ESPADON[skin];
  const body = P.glass ? M(P.body, { r: 0.1, op: 0.55, cc: 1 }) : M(P.body, { r: 0.25 });
  const finM = M(P.fin, { r: 0.2, op: P.glass ? 0.5 : 0.92, e: 0.15, side: THREE.DoubleSide });
  const metal = P.metal();
  const inkMat = inkMaterial(ink);
  lathe([[0, -0.1], [0.05, -0.06], [0.075, 0.05], [0.08, 0.25], [0.07, 0.4], [0.045, 0.48], [0.02, 0.52], [0, 0.53]], body, { sx: 0.8, y: 0.05 });
  if (P.glass) {
    // squelette visible
    tubeZ(0.012, 0.012, -0.08, 0.5, SILVER(), 0, 0.05, 8);
    for (let i = 0; i < 8; i++) {
      const d = 0.0 + i * 0.055;
      const t = add(new THREE.TorusGeometry(0.055 - Math.abs(i - 3) * 0.004, 0.005, seg(6), seg(16), Math.PI), SILVER(), 0, 0.05, -d);
      t.rotation.y = Math.PI / 2;
      t.rotation.x = 0;
    }
  } else {
    lathe([[0, -0.06], [0.06, -0.03], [0.07, 0.15], [0.06, 0.4], [0, 0.5]], M(P.belly, { r: 0.35 }), { sx: 0.82, sy: 0.55, y: 0.02 });
  }
  for (const s of [-1, 1]) eye(s * 0.05, 0.08, 0.42, s, P.eye, 0.9, 0.9, body);
  // rostre-canon
  tubeZ(0.022, 0.012, 0.5, 1.02, P.glass ? M(P.fin, { r: 0.15, op: 0.7 }) : metal, 0, 0.05, 12);
  ringZ(0.014, 0.005, 1.02, glow(P.spot, 1.5), 0, 0.05);
  if (skin === 0) for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.004, 0.006, 0.03), BLACK(), 0.0, 0.066, -0.62 - i * 0.07);
  if (skin === 1) {
    rod([0, 0.07, -0.55], [0, 0.07, -0.98], 0.005, GOLD());
    for (let i = 0; i < 4; i++) {
      const b = fin([[0, 0], [0.07, 0], [0.0, -0.04]], 0.006, glow(P.spot, 1.0), 0, 0.03, -0.62 - i * 0.09);
      b.rotation.z = 0;
    }
  }
  // grande voile dorsale
  const sail = skin === 0
    ? [[-0.1, 0], [0.32, 0], [0.3, 0.06], [0.18, 0.2], [0.02, 0.26], [-0.1, 0.18]]
    : skin === 1
      ? [[-0.08, 0], [0.26, 0], [0.18, 0.12], [0.05, 0.2], [-0.08, 0.14]]
      : [[-0.08, 0], [0.3, 0], [0.22, 0.1], [0.08, 0.24], [-0.06, 0.2]];
  fin(sail, 0.006, finM, 0, 0.11, -0.04);
  const rays = skin === 2 ? 5 : 4;
  for (let i = 0; i < rays; i++) {
    const d = -0.06 + i * 0.07;
    rod([0, 0.11, -d], [0, 0.11 + 0.16 - Math.abs(i - 1.5) * 0.03, -d - 0.02], skin === 2 ? 0.006 : 0.004, skin === 1 ? GOLD() : metal);
  }
  if (skin === 0) spots((u, v) => [0.004 * (v > 0.5 ? 1 : -1), 0.14 + v * 0.08, -(-0.04 + u * 0.3), v > 0.5 ? 1 : -1, 0, 0], 16, 0.012, glow(P.spot, 0.7), 4);
  // queue en crosse
  const tail = [[0, 0], [0.04, 0.02], [0.12, 0.13], [0.08, 0.0], [0.12, -0.13], [0.04, -0.02]];
  fin(tail.map(([d, h]) => [-d - 0.1, h]), 0.012, finM, 0, 0.02, 0);
  // lunette
  tubeZ(0.03, 0.036, 0.0, 0.2, skin === 1 ? M(0x4a1c8c, { r: 0.3, m: 0.4 }) : GUNMETAL(), 0, 0.17, 16);
  ringZ(0.036, 0.007, 0.0, metal, 0, 0.17);
  ringZ(0.031, 0.006, 0.2, metal, 0, 0.17);
  ball(glow(P.spot, 1.3), 0, 0.17, -0.205, 0.026, 0.026, 0.006);
  for (const d of [0.05, 0.15]) rod([0, 0.11, -d], [0, 0.145, -d], 0.008, metal);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.02, seg(10)), metal, 0, 0.21, -0.1);
  // réservoir sous le corps
  const inkMesh = tank(0, -0.04, 0.2, 0.12, 0.04, inkMat, metal);
  const g0 = pistolGrip(glow(P.spot, 0.8), { y: 0, d: 0, guard: metal });
  const muzzle = muzzleAt(0, 0.05, 1.04);
  // jauge de charge (fiole sur le flanc droit) et lueur au bout du rostre
  add(new THREE.CapsuleGeometry(0.016, 0.07, seg(4), seg(10)), GLASS(), 0.066, 0.06, -0.12);
  const gauge = new THREE.BoxGeometry(0.02, 0.08, 0.02);
  gauge.translate(0, 0.04, 0);
  const chargeInk = add(gauge, inkMat, 0.066, 0.02, -0.12);
  const glowG = new THREE.Group();
  glowG.position.copy(muzzle.position);
  glowG.visible = false;
  ball(glow(P.spot, 2.2), 0, 0, 0, 0.03, 0.03, 0.03, glowG);
  G.add(glowG);
  return done('espadon', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, -0.03, -0.3, 0, 1, 0)], { chargeInk, glow: glowG, parts: [glowG] });
}

/* ================================================================== HOMARD (Canon abyssal) */

const HOMARD = [
  { shell: 0xd0182a, claw: 0xd0182a, inner: 0xf5d8c0, eye: 0xffc21a, metal: GOLD },
  { shell: 0x1f3fa8, claw: 0xf2b53a, inner: 0xf5e2b0, eye: 0xffc21a, metal: GOLD },
  { shell: 0xf06a1a, claw: 0xf3e6e0, inner: 0xffffff, eye: 0xffc21a, metal: GOLD },
];
function makeHomard(ink, skin, fp) {
  begin(fp);
  const P = HOMARD[skin], shell = M(P.shell, { r: 0.25 }), metal = P.metal();
  const claw = skin === 2 ? M(P.claw, { r: 0.12, m: 0.3, cc: 1, e: 0.05, ec: 0xffd8f0 }) : M(P.claw, { r: 0.25, m: skin === 1 ? 0.7 : 0.1 });
  const inkMat = inkMaterial(ink);
  // abdomen segmenté (arrière) + éventail de queue
  for (let i = 0; i < 5; i++) lathe([[0, -0.03], [0.07 - i * 0.006, -0.02], [0.075 - i * 0.006, 0.02], [0, 0.03]], shell, { sx: 1.1, sy: 0.9, z: 0.08 + i * 0.05, y: 0.04 });
  for (const a of [-0.5, 0, 0.5]) {
    const f = fin([[0, 0], [0.04, 0.03], [0.1, 0.0], [0.04, -0.03]], 0.008, shell, 0, 0.04, 0.33);
    f.rotation.set(Math.PI / 2, 0, 0);
    f.rotation.y = a;
    f.scale.set(1, 1.3, 1);
  }
  // tête et carapace
  lathe([[0, -0.08], [0.09, -0.04], [0.1, 0.1], [0.085, 0.22], [0.05, 0.27], [0, 0.29]], shell, { sx: 1.0, sy: 0.85, y: 0.06 });
  spots((u, v) => { const a = v * Math.PI; return [Math.cos(a) * 0.098, 0.06 + Math.sin(a) * 0.084, -(-0.05 + u * 0.26), Math.cos(a), Math.sin(a), 0]; }, 22, 0.006, M(P.shell, { r: 0.15 }), 11);
  for (const s of [-1, 1]) {
    eye(s * 0.05, 0.13, 0.2, s, P.eye, 1, 0.9, shell);
    curve([[s * 0.03, 0.14, -0.25], [s * 0.08, 0.26, -0.2], [s * 0.14, 0.34, -0.05], [s * 0.18, 0.36, 0.1]], 0.004, shell);
  }
  // canon central
  if (skin === 1) {
    const barrelGroup = new THREE.Group();
    barrelGroup.position.set(0, 0.03, -0.42);
    G.add(barrelGroup);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      tubeZ(0.02, 0.02, -0.16, 0.16, i % 2 ? GUNMETAL() : glow(0x9a3cff, 0.8), Math.cos(a) * 0.045, Math.sin(a) * 0.045, 10, barrelGroup);
    }
    ringZ(0.075, 0.012, -0.14, metal, 0, 0, barrelGroup);
    ringZ(0.075, 0.012, 0.1, metal, 0, 0, barrelGroup);
    ringZ(0.07, 0.016, 0.16, GUNMETAL(), 0, 0, barrelGroup);
    G.userData.spin = barrelGroup;
  } else {
    tubeZ(0.06, 0.06, 0.26, 0.5, GLASS(), 0, 0.03, 18);
    ball(inkMat, 0, 0.03, -0.38, 0.05, 0.05, 0.11);
    ringZ(0.068, 0.012, 0.27, metal, 0, 0.03);
    ringZ(0.068, 0.014, 0.5, metal, 0, 0.03);
    ringZ(0.05, 0.012, 0.56, GUNMETAL(), 0, 0.03);
    tubeZ(0.055, 0.06, 0.5, 0.58, GUNMETAL(), 0, 0.03);
    if (skin === 2) {
      // bielle mécanique
      for (const s of [-1, 1]) {
        rod([s * 0.09, 0.05, -0.2], [s * 0.1, 0.07, -0.42], 0.014, SILVER());
        add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, seg(12)), metal, s * 0.1, 0.07, -0.42).rotation.z = Math.PI / 2;
      }
    }
  }
  // pinces autour du canon
  for (const s of [-1, 1]) {
    const pts = [[0, 0], [0.12, 0.03], [0.3, 0.06], [0.42, 0.02], [0.36, -0.02], [0.24, 0.0], [0.1, -0.03]];
    const c = fin(pts, 0.05, claw, 0, 0.03 + s * 0.085, -0.28);
    c.scale.set(1.2, s, 1);
    for (let i = 0; i < 4; i++) add(new THREE.ConeGeometry(0.012, 0.03, seg(6)), M(P.inner, { r: 0.4 }), 0, 0.03 + s * 0.07, -0.4 - i * 0.05).rotation.x = s > 0 ? Math.PI : 0;
  }
  // réservoir sur le dos
  const inkMesh = tank(0, 0.17, 0.0, 0.09, 0.048, inkMat, metal);
  add(new THREE.CylinderGeometry(0.03, 0.035, 0.03, seg(14)), metal, 0, 0.24, 0);
  curve([[0.05, 0.15, 0.03], [0.08, 0.08, -0.04], [0.06, 0.05, -0.12]], 0.012, glow(0x9a3cff, 0.6));
  const g0 = pistolGrip(metal, { y: 0, d: 0, guard: metal });
  const muzzle = muzzleAt(0, 0.03, 0.6);
  const sp = G.userData.spin;
  const g = done('homard', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, -0.04, -0.3, 0, 1, 0)]);
  if (sp) g.userData.spin = sp;
  return g;
}

/* ================================================================== ANGUILLE (Méduse) */

const ANGUILLE = [
  { body: 0xf2c418, belly: 0xffe58a, frame: 0x1f2f6a, bolt: 0x4ad8ff, eye: 0x3a7aff },
  { body: 0x1f9a8a, belly: 0xb5f0c8, frame: 0xa9b8b8, bolt: 0x6ab8ff, eye: 0xffd21a },
  { body: 0x14121c, belly: 0x2a1f36, frame: 0x2a2a36, bolt: 0xff3ad0, eye: 0xffb21a },
];
function eelHead(P, x, y, d, scale = 1, mat) {
  const s = scale;
  lathe([[0, -0.06 * s], [0.035 * s, -0.03 * s], [0.04 * s, 0.03 * s], [0.03 * s, 0.07 * s], [0, 0.085 * s]], mat, { sx: 0.9, sy: 0.85, x, y, z: -d });
  for (const k of [-1, 1]) eye(x + k * 0.03 * s, y + 0.02 * s, d + 0.03 * s, k, P.eye, 0.6 * s, 0.8, mat);
  teeth([x - 0.015 * s, x + 0.015 * s], y - 0.012 * s, d + 0.05 * s, d + 0.07 * s, 2, false);
  fin([[0, 0], [0.08 * s, 0], [0.0, 0.05 * s]], 0.006, M(P.belly, { r: 0.3 }), x, y + 0.025 * s, -d + 0.03 * s);
}
function makeAnguille(ink, skin, fp) {
  begin(fp);
  const P = ANGUILLE[skin], body = M(P.body, { r: 0.28 }), frame = M(P.frame, { r: 0.35, m: 0.3 });
  const neon = glow(P.bolt, 1.6);
  const inkMat = inkMaterial(ink);
  // carcasse et crosse
  lathe([[0, -0.08], [0.06, -0.05], [0.07, 0.1], [0.06, 0.22], [0, 0.24]], frame, { sx: 0.85, y: 0.04 });
  if (!fp) curve([[0, 0.05, 0.08], [0, 0.03, 0.22], [0, -0.07, 0.25], [0, -0.06, 0.14]], 0.02, skin === 1 ? M(0xb8c4c4, { r: 0.4 }) : body);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.004, 0.008, 0.03), glow(P.bolt, 1), 0.058, 0.03, -0.02 - i * 0.025).rotation.y = 0.5;
  let muzzle;
  if (skin === 0) {
    // tube électrique et anguille enroulée
    tubeZ(0.03, 0.03, 0.2, 0.68, GLASS(), 0, 0.04, 14);
    curve([[0, 0.04, -0.22], [0.01, 0.045, -0.35], [-0.01, 0.035, -0.5], [0, 0.04, -0.66]], 0.008, neon);
    ringZ(0.036, 0.01, 0.68, SILVER(), 0, 0.04);
    ringZ(0.036, 0.01, 0.22, SILVER(), 0, 0.04);
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, a = t * Math.PI * 5.2;
      pts.push([Math.cos(a) * 0.05, 0.04 + Math.sin(a) * 0.05, -0.16 - t * 0.38]);
    }
    curve(pts, 0.024, body);
    eelHead(P, 0, 0.1, 0.56, 1.2, body);
    muzzle = muzzleAt(0, 0.04, 0.7);
  } else if (skin === 1) {
    // deux anguilles, arc entre les bouches
    for (const s of [-1, 1]) {
      const y = 0.04 + s * 0.06;
      curve([[0, 0.04, -0.15], [0, y, -0.28], [0, y + 0.01 * s, -0.42], [0, y, -0.52]], 0.024, body);
      spots((u, v) => [0.022 * (v > 0.5 ? 1 : -1), y, -0.25 - u * 0.25, v > 0.5 ? 1 : -1, 0, 0], 6, 0.007, M(0xb5f0c8, { r: 0.3 }), 5 + s);
      eelHead(P, 0, y, 0.56, 1.1, body);
      ringZ(0.02, 0.006, 0.64, SILVER(), 0, y);
      fin([[0, 0], [0.22, 0], [0.05, 0.03 * s]], 0.005, M(0x2ad8c0, { r: 0.3, op: 0.8 }), 0, y + s * 0.022, -0.28);
    }
    curve([[0, 0.1, -0.65], [0.01, 0.07, -0.66], [-0.01, 0.04, -0.65], [0.01, 0.01, -0.66], [0, -0.02, -0.65]], 0.004, neon);
    const coil = add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, seg(16)), M(0xb8c4c4, { r: 0.3, m: 0.6 }), 0.06, 0.04, -0.14);
    coil.rotation.z = Math.PI / 2;
    ball(glow(P.bolt, 1.3), 0.078, 0.04, -0.14, 0.006, 0.022, 0.022);
    muzzle = muzzleAt(0, 0.04, 0.68);
  } else {
    // néon : anguille noire sur le dessus, anneaux de bobine
    tubeZ(0.026, 0.026, 0.2, 0.75, M(0x2a2a36, { r: 0.3, m: 0.6 }), 0, 0.03, 14);
    curve([[0, 0.03, -0.25], [0.004, 0.035, -0.45], [0, 0.03, -0.72]], 0.01, neon);
    for (const d of [0.42, 0.55, 0.68]) {
      ringZ(0.075, 0.012, d, M(0x3a3a48, { r: 0.25, m: 0.8 }), 0, 0.03);
      ringZ(0.062, 0.004, d, neon, 0, 0.03);
    }
    curve([[0, 0.08, 0.12], [0, 0.11, -0.05], [0, 0.11, -0.2], [0, 0.1, -0.3]], 0.035, body);
    curve([[0.028, 0.1, 0.1], [0.04, 0.12, -0.1], [0.03, 0.11, -0.3]], 0.004, neon);
    curve([[-0.028, 0.1, 0.1], [-0.04, 0.12, -0.1], [-0.03, 0.11, -0.3]], 0.004, neon);
    fin([[0.1, 0], [0.42, 0], [0.38, 0.03], [0.3, 0.05], [0.2, 0.04], [0.1, 0.05]], 0.006, glow(P.bolt, 0.9), 0, 0.14, 0.02);
    eelHead(P, 0, 0.09, 0.34, 1.3, body);
    curve([[0, -0.04, 0.2], [0.05, -0.1, 0.1], [0.06, -0.12, -0.05]], 0.006, neon);
    muzzle = muzzleAt(0, 0.03, 0.77);
  }
  const inkMesh = tank(0, skin === 2 ? -0.06 : -0.05, 0.1, 0.1, 0.045, inkMat, frame);
  const g0 = pistolGrip(skin === 2 ? neon : M(P.body, { r: 0.3 }), { y: 0, d: 0, guard: frame });
  return done('anguille', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, -0.03, -0.28, 0, 1, 0)]);
}

/* ================================================================== HIPPOCAMPE (Naja) */

const HIPPO = [
  { body: 0xc4142a, scale: 0xe8384a, belly: 0xf5e0c0, metal: GOLD, eye: 0xffb21a, tank: 0xff2ea0 },
  { body: 0xe9eef6, scale: 0xa8d8ff, belly: 0xffffff, metal: SILVER, eye: 0x2a9aff, tank: 0x2a9aff },
  { body: 0x1a1d22, scale: 0x1fa84a, belly: 0x2a2f36, metal: GOLD, eye: 0xff8a1a, tank: 0x5aff3a },
];
function makeHippocampe(ink, skin, fp) {
  begin(fp);
  const P = HIPPO[skin], metal = P.metal();
  const body = skin === 1 ? M(P.body, { r: 0.12, m: 0.25, cc: 1, e: 0.05, ec: 0xd8e8ff }) : M(P.body, { r: 0.25 });
  const scaleM = skin === 1 ? M(P.scale, { r: 0.15, op: 0.75, e: 0.2, side: THREE.DoubleSide }) : M(P.scale, { r: 0.3, m: skin === 2 ? 0.3 : 0.1 });
  const inkMat = inkMaterial(ink);
  // queue en spirale = crosse
  const spiral = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36, a = t * Math.PI * 2.6, r = 0.09 * (1 - t * 0.75);
    spiral.push([0, 0.0 - Math.sin(a) * r + 0.03, 0.18 + Math.cos(a) * r * 0.9 - 0.02]);
  }
  curve([[0, 0.05, 0.02], [0, 0.04, 0.12], ...spiral.slice(0, 1).map((p) => p)], 0.03, body);
  const sp = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral.map((p) => V(...p))), seg(48), 0.022, seg(8)), body);
  sp.scale.set(1, 1, 1);
  for (let i = 0; i < 12; i++) {
    const p = spiral[i * 3];
    add(new THREE.TorusGeometry(0.024, 0.004, seg(5), seg(12)), metal, p[0], p[1], p[2]).rotation.y = Math.PI / 2;
  }
  // corps central
  lathe([[0, -0.08], [0.06, -0.05], [0.07, 0.08], [0.065, 0.2], [0.05, 0.28], [0, 0.3]], body, { sx: 0.85, y: 0.05 });
  // tête de cheval
  lathe([[0, 0.24], [0.06, 0.28], [0.065, 0.36], [0.05, 0.42], [0.03, 0.46], [0, 0.48]], body, { sx: 0.8, sy: 1.1, y: 0.1 });
  for (const s of [-1, 1]) eye(s * 0.045, 0.13, 0.38, s, P.eye, 0.9, 0.9, body);
  // crête d'écailles
  const crest = skin === 1
    ? [[0, 0], [0.22, 0], [0.18, 0.1], [0.12, 0.06], [0.08, 0.13], [0.03, 0.07], [-0.03, 0.12]]
    : [[0, 0], [0.22, 0], [0.2, 0.06], [0.15, 0.04], [0.12, 0.09], [0.07, 0.05], [0.03, 0.1], [-0.02, 0.05]];
  fin(crest, 0.008, scaleM, 0, 0.15, -0.22);
  for (const s of [-1, 1]) {
    const f = fin([[0, 0], [0.1, 0.0], [0.0, 0.08]], 0.006, scaleM, s * 0.06, 0.05, -0.1);
    f.rotation.z = -s * 0.9;
    for (let i = 0; i < 5; i++) {
      const sc = ball(scaleM, s * 0.058, 0.02 + (i % 2) * 0.03, -0.04 - i * 0.045, 0.022, 0.018, 0.012);
      sc.rotation.y = s * 0.9;
    }
  }
  // museau-canon
  let muzzle;
  if (skin === 1) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      tubeZ(0.017, 0.017, 0.45, 0.66, SILVER(), Math.cos(a) * 0.024, 0.09 + Math.sin(a) * 0.024, 10);
    }
    ringZ(0.045, 0.008, 0.5, SILVER(), 0, 0.09);
    ringZ(0.045, 0.008, 0.64, SILVER(), 0, 0.09);
    muzzle = muzzleAt(0, 0.09, 0.67);
  } else {
    tubeZ(0.024, 0.024, 0.45, 0.62, skin === 2 ? M(0x1a1d22, { r: 0.3, m: 0.6 }) : metal, 0, 0.09, 12);
    if (skin === 0) lathe([[0.024, 0.6], [0.05, 0.66], [0.07, 0.7], [0.06, 0.71], [0.022, 0.67]], metal, { y: 0.09 });
    else for (let i = 0; i < 3; i++) ringZ(0.032, 0.008, 0.52 + i * 0.045, metal, 0, 0.09);
    ringZ(0.026, 0.006, 0.62, glow(P.tank, 1), 0, 0.09);
    muzzle = muzzleAt(0, 0.09, skin === 0 ? 0.71 : 0.64);
  }
  // réservoir sur le dos
  const inkMesh = tank(0, 0.16, 0.04, 0.09, 0.045, inkMat, metal);
  add(new THREE.CylinderGeometry(0.028, 0.03, 0.025, seg(14)), metal, 0, 0.225, -0.04);
  // chargeur ambre (C) ou volute dorée
  if (skin === 2) {
    const mag = add(new THREE.BoxGeometry(0.045, 0.17, 0.07), M(0xffa21a, { r: 0.1, op: 0.75, e: 0.35 }), 0, -0.11, -0.2);
    mag.rotation.x = -0.25;
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.048, 0.006, 0.072), GOLD(), 0, -0.05 - i * 0.04, -0.205 + i * 0.01).rotation.x = -0.25;
  } else curve([[0.05, 0.02, -0.15], [0.07, -0.02, -0.22], [0.05, 0.0, -0.3], [0.06, 0.05, -0.3]], 0.006, metal);
  const g0 = pistolGrip(metal, { y: 0, d: 0, guard: metal });
  return done('hippocampe', skin, muzzle, inkMesh, inkMat, [g0, gripPt(0, -0.02, -0.28, 0, 1, 0)]);
}

/* ------------------------------------------------------------------ registre */

const BUILDERS = {
  5: makeRequin,
  0: makeDauphins,
  1: makeManta,
  2: makeEspadon,
  6: makeHomard,
  8: makeAnguille,
  10: makeHippocampe,
};

/** Construit l'arme animale d'un type de jeu, ou null si ce type n'a pas de famille. */
export function makeArsenalWeapon(type, inkColor, skin = 0, { fp = false } = {}) {
  const b = BUILDERS[type];
  if (!b) return null;
  const s = Math.max(0, Math.min(2, skin | 0));
  return b(new THREE.Color(inkColor), s, fp);
}
export const hasArsenal = (type) => !!BUILDERS[type];
