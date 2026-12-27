import * as THREE from 'three';

/*
 * Zones de touche : le poulpe tel qu'il est affiché, dans la pose qu'il a à cet instant. Le crâne et le bas du corps
 * sont deux ellipsoïdes portés par leurs os, chaque bras une chaîne de segments ronds. Les tailles sont mesurées sur
 * le modèle (poulpe.js, `mesurer`). Ni casque, ni couronne, ni arme : seulement l'animal.
 * Le tireur décide de ses touches (game._tireurIci) : c'est donc bien ce qu'il voit qui est touchable.
 */
const V = () => new THREE.Vector3();
const _ici = V(), _d = V(), _u = V(), _w = V(), _p = V(), _q = V(), _m = new THREE.Matrix4();
export const PORTEE = 1.7; // sphère qui contient toujours le poulpe entier, bras tendus compris
/** Au-dessus de cette hauteur du crâne (0 : son milieu, 1 : son sommet), c'est la tête ; en dessous, le corps. */
export const SEUIL_TETE = .02;

/** Segment a→b contre la sphère unité : premier t dans [0, 1], ou -1. */
function unite(a, b) {
  _d.subVectors(b, a);
  const A = _d.lengthSq(), B = a.dot(_d), C = a.lengthSq() - 1;
  if (C <= 0) return 0;
  if (A < 1e-12) return -1;
  const h = B * B - A * C; if (h < 0) return -1;
  const t = (-B - Math.sqrt(h)) / A;
  return t >= 0 && t <= 1 ? t : -1;
}

/** Segment a→b contre le segment p→q épais de R : premier t, ou -1. */
function capsule(a, b, p, q, R) {
  _d.subVectors(b, a); _u.subVectors(q, p); _w.subVectors(a, p);
  const A = _d.lengthSq() || 1e-9, B = _d.dot(_u), C = _u.lengthSq() || 1e-9, D = _d.dot(_w), E = _u.dot(_w), n = A * C - B * B;
  let s = n > 1e-9 ? Math.min(1, Math.max(0, (B * E - C * D) / n)) : 0;
  const k = Math.min(1, Math.max(0, (B * s + E) / C));
  s = Math.min(1, Math.max(0, (B * k - D) / A));
  const x = _w.x + _d.x * s - _u.x * k, y = _w.y + _d.y * s - _u.y * k, z = _w.z + _d.z * s - _u.z * k, l = x * x + y * y + z * z;
  return l > R * R ? -1 : Math.max(0, s - Math.sqrt((R * R - l) / A));
}

const neuf = () => ({ quand: -1, tete: new THREE.Matrix4(), corps: new THREE.Matrix4(), kt: 1, kc: 1, m: null, bras: [], n: 0 });
const point = (v, i) => (v.bras[i] ??= { p: V(), q: V(), r: .1 });

/** Zones du modèle affiché, remises à la position exacte du corps simulé. */
function vivant(v, c, A) {
  const o = c.model.root.position, dx = _ici.x - o.x, dy = _ici.y - o.y, dz = _ici.z - o.z, m = v.m = A.mesures;
  A.root.updateWorldMatrix(true, true);
  const pose = (os, out) => { _m.copy(os.matrixWorld); _m.elements[12] += dx; _m.elements[13] += dy; _m.elements[14] += dz; out.copy(_m).invert(); return Math.cbrt(Math.abs(_m.determinant())); };
  v.kt = pose(A.tete, v.tete); v.kc = pose(A.corps, v.corps);
  v.n = 0;
  for (const l of A.chaines) for (let i = 0; i < 5; i++) {
    const s = point(v, v.n++), b = l.bones[i];
    s.p.setFromMatrixPosition(b.matrixWorld);
    if (i < 4) s.q.setFromMatrixPosition(l.bones[i + 1].matrixWorld); else s.q.set(0, m.bout, 0).applyMatrix4(b.matrixWorld);
    s.p.x += dx; s.p.y += dy; s.p.z += dz; s.q.x += dx; s.q.y += dy; s.q.z += dz;
    s.r = m.bras[i] * v.kc;
  }
}

/** Même animal quand son modèle n'est pas à l'écran (tireur qui tourne le dos, joueur local, serveur sans image). */
function calcule(v, c, m) {
  const l = Math.hypot(c.look.x, c.look.z) || 1, fx = c.look.x / l, fz = c.look.z / l, id = c.move.id, K = .41, boule = id === 'roulade' || id === 'meteore';
  const y = _ici.y - .55, matrice = (haut, out) => { // repère du rig : +Z devant
    _m.set(-fz * K, 0, fx * K, _ici.x, 0, K, 0, y + haut * K, fx * K, 0, fz * K, _ici.z, 0, 0, 0, 1); out.copy(_m).invert();
  };
  v.m = m; v.kt = v.kc = K;
  matrice(m.cou - (boule ? .35 : 0), v.tete); matrice(m.socle, v.corps);
  v.n = 0;
  for (let i = 0; i < 8; i++) {
    const a = .36 + i * Math.PI / 4, e = boule ? .5 : id === 'plane' ? 1.25 : 1, x = fx * Math.cos(a) - fz * Math.sin(a), z = fx * Math.sin(a) + fz * Math.cos(a);
    const h = id === 'plane' ? .5 : boule ? .4 : .3, s = point(v, v.n++), f = point(v, v.n++);
    s.p.set(_ici.x + x * .16, y + .36, _ici.z + z * .16); s.q.set(_ici.x + x * .46 * e, y + h, _ici.z + z * .46 * e); s.r = m.bras[1] * K;
    f.p.copy(s.q); f.q.set(_ici.x + x * .72 * e, y + (id === 'plane' ? .5 : .08), _ici.z + z * .72 * e); f.r = m.bras[3] * K;
  }
}

let defaut = null, alpha = 1;
/** Part du pas de simulation déjà affichée : un bot est touché là où on le voit, pas là où il sera au pas suivant. */
export function cadence(a) { alpha = a; }
/** Mesures d'un poulpe, pour ceux dont aucun modèle n'est chargé ici. */
export function reference(m) { defaut ??= m; }

/**
 * Le segment a→b, épais de `r`, touche-t-il le poulpe affiché ? Renvoie { t, tete } (objet réutilisé) ou null.
 * `quand` : temps du jeu, pour ne poser les zones qu'une fois par image.
 */
const _res = { t: 0, tete: false };
export function touche(c, a, b, r, quand) {
  // écart au plus proche : la plupart des tirs s'arrêtent là
  if (c.isBot && !c.dummy) _ici.lerpVectors(c.body.prevPos, c.body.pos, alpha); else _ici.copy(c.renderPos);
  _d.subVectors(b, a); _w.subVectors(_ici, a);
  const L = _d.lengthSq() || 1e-9, k = Math.min(1, Math.max(0, _w.dot(_d) / L));
  if (_w.addScaledVector(_d, -k).lengthSq() > (PORTEE + r) ** 2) return null;
  const v = c.zones ??= neuf();
  if (v.quand !== quand || v.x !== _ici.x || v.z !== _ici.z || v.y !== _ici.y) {
    v.quand = quand; v.x = _ici.x; v.y = _ici.y; v.z = _ici.z;
    const A = c.model?.avatar, m = A?.mesures ?? defaut;
    if (!m) return null;
    if (A && c.model.root.visible && Math.abs(quand - (c.model.poseT ?? -9)) < .15) vivant(v, c, A); else calcule(v, c, m);
  }
  const { m } = v;
  let t = 2, tete = false;
  // crâne : le segment passe dans son repère, où il devient une sphère
  const oeuf = (M, z, kk) => { const g = r / kk; for (const [s, o] of [[a, _p], [b, _q]]) { o.copy(s).applyMatrix4(M); o.x = (o.x - z.c[0]) / (z.r[0] + g); o.y = (o.y - z.c[1]) / (z.r[1] + g); o.z = (o.z - z.c[2]) / (z.r[2] + g); } return unite(_p, _q); };
  const h = oeuf(v.tete, m.tete, v.kt);
  if (h >= 0) { // hauteur du passage au plus près du milieu du crâne
    t = h; _d.subVectors(_q, _p);
    const n = Math.max(0, -_p.dot(_d) / (_d.lengthSq() || 1)); // prolongé au-delà du pas : même verdict à toute cadence
    tete = _p.y + _d.y * n > SEUIL_TETE;
  }
  const cTete = tete, tTete = t;
  const u = oeuf(v.corps, m.corps, v.kc); if (u >= 0 && u < t) { t = u; tete = false; }
  for (let i = 0; i < v.n; i++) { const s = v.bras[i], x = capsule(a, b, s.p, s.q, s.r + r); if (x >= 0 && x < t) { t = x; tete = false; } }
  if (t > 1) return null;
  if (cTete && (tTete - t) * Math.sqrt(L) < .7) tete = true; // un bras levé devant le visage ne protège pas la tête
  _res.t = t; _res.tete = tete;
  return _res;
}
