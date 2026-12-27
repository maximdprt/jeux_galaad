/*
 * Les quatre armes de la seconde fournée, modelées ici en code d'après les planches de Maxim : Marteau
 * (corps à corps), Huître (fronde), Méduse (lance-méduse) et Nautile (seau). Les pièces « Gelee… » sont translucides. Même matière, mêmes repères et même réservoir que les modèles Blender,
 * donc même traitement en vue FPS, au loin et dans le menu. Mètres, canon vers -Z.
 */
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Colonnes de finition de fleet.js. */
const PEAU = 0, METAL = 1, GOMME = 2, LUEUR = 3, PORCELAINE = 4;
const V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0);
const _c = new T.Color(), _p = new T.Vector3();

let lots; // pièce en construction : { nom: [géométries] }
let courant = 'Corps';
let finesse = 1; // 1 dans la main du joueur, moins au loin
const seg = (n, min = 5) => Math.max(min, Math.round(n * finesse));

/** Resserre une couleur pour qu'elle reste franche sous la lumière commune des armes. */
export function franche(c) { const h = Math.max(c.r, c.g, c.b, .001), k = (v) => Math.pow(v / h, 1.35) * h * .92; return c.setRGB(k(c.r), k(c.g), k(c.b)); }
/** Peint une géométrie (couleur fixe ou fonction de la position) et la range dans la pièce courante. */
function poser(geo, couleur, fini = PEAU, x = 0, y = 0, z = 0, rot = null, ech = null) {
  if (ech) geo.scale(...ech);
  if (rot) geo.applyQuaternion(rot.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...rot)));
  geo.translate(x, y, z);
  const n = geo.attributes.position.count, col = new Uint8Array(n * 4), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    _c.set(typeof couleur === 'function' ? couleur(_p.fromBufferAttribute(geo.attributes.position, i)) : couleur);
    franche(_c);
    col.set([Math.round(_c.r * 255), Math.round(_c.g * 255), Math.round(_c.b * 255), 255], i * 4);
    uv[i * 2] = (fini + .5) / 8; uv[i * 2 + 1] = .5;
  }
  if (!geo.index) geo.setIndex([...Array(n).keys()]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  g.setAttribute('normal', geo.attributes.normal.clone());
  g.setAttribute('color', new T.BufferAttribute(col, 4, true));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(geo.index.clone());
  (lots[courant] ??= []).push(g);
}
const mix = (a, b, k) => '#' + new T.Color(a).lerp(new T.Color(b), Math.min(1, Math.max(0, k))).getHexString();
const boule = (r, c, f, x, y, z, ech, rot, n = 16) => poser(new T.SphereGeometry(r, seg(n), seg(n * .7, 4)), c, f, x, y, z, rot, ech);
const anneau = (r, t, c, f, x, y, z, rot) => poser(new T.TorusGeometry(r, t, seg(r < .03 ? 5 : 7, 3), seg(r < .03 ? 12 : 22, 6)), c, f, x, y, z, rot);
function tige(a, b, r1, r2, c, f, n = 14) {
  const d = V(...b).sub(V(...a)), m = V(...a).addScaledVector(d, .5);
  poser(new T.CylinderGeometry(r2, r1, d.length(), seg(n), 1), c, f, m.x, m.y, m.z, new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
}
function tube(pts, r, c, f, n = 20, k = 7) { poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => V(...p))), seg(n), r, seg(k, 4)), c, f); }
/** Corps lofté : sections [z, rayon x, rayon y, décalage y], adoucies, fermées aux deux bouts. */
function corps(sections, couleur, fini = PEAU, tours = 24, rangs = 26) {
  tours = seg(tours); rangs = seg(rangs);
  const s = new T.CatmullRomCurve3(sections.map(([z, rx, ry]) => V(z, rx, ry)), false, 'centripetal');
  const y = new T.CatmullRomCurve3(sections.map(([z, , , dy = 0]) => V(z, dy, 0)), false, 'centripetal');
  const pos = [], index = [];
  for (let i = 0; i <= rangs; i++) {
    const p = s.getPoint(i / rangs), q = y.getPoint(i / rangs);
    for (let j = 0; j <= tours; j++) { const a = j / tours * Math.PI * 2; pos.push(Math.cos(a) * Math.max(.0008, p.y), q.y + Math.sin(a) * Math.max(.0008, p.z), p.x); }
  }
  for (let i = 0; i < rangs; i++) for (let j = 0; j < tours; j++) { const a = i * (tours + 1) + j, b = a + tours + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  // sections données de l'arrière (+z) vers l'avant : les faces regardent dehors
  if (sections[0][0] > sections.at(-1)[0]) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  poser(g, couleur, fini);
}
/** Nageoire : contour [avancée, hauteur] épais et bombé, dans un plan orienté par `rot`. */
function nageoire(pts, ep, couleur, fini, x, y, z, rot) {
  const forme = new T.Shape(); forme.moveTo(...pts[0]); forme.splineThru(pts.slice(1).map((p) => new T.Vector2(...p)));
  const g = new T.ExtrudeGeometry(forme, { depth: ep, bevelEnabled: true, bevelThickness: ep * .6, bevelSize: ep * .6, bevelSegments: finesse < 1 ? 1 : 2, curveSegments: seg(12) });
  g.translate(0, 0, -ep / 2); g.rotateY(Math.PI / 2); // avancée -> -Z
  poser(g, couleur, fini, x, y, z, rot);
}
/** Œil fâché, comme sur les autres armes : globe, iris, pupille, reflet et paupière. */
function oeil(x, y, z, r, iris, paupiere, s, colere = .5) {
  boule(r, '#ffffff', PORCELAINE, x, y, z, [.62, 1, 1]);
  boule(r * .66, iris, LUEUR, x + s * r * .3, y - r * .05, z - r * .16, [.5, 1, 1]);
  boule(r * .4, '#0a0a14', PORCELAINE, x + s * r * .52, y - r * .05, z - r * .22, [.42, 1, 1], null, 14);
  boule(r * .15, '#ffffff', LUEUR, x + s * r * .66, y + r * .2, z - r * .4, null, null, 10);
  boule(r * 1.1, paupiere, PEAU, x, y + r * .5, z, [.68, .5, 1.12], [colere, 0, s * .12]);
}
/** Poignée, garde et réservoir communs : les prises tombent là où les tentacules les attendent. */
function monture(P, { avant = [0, -.098, -.23], cuve = [0, .078, -.045], rayon = .08, long = .3 } = {}) {
  tige([0, -.03, .0], [0, -.215, .05], .043, .037, P.gomme, GOMME);
  for (let i = 0; i < 5; i++) anneau(.042 - i * .001, .0045, P.metal, METAL, 0, -.07 - i * .028, .011 + i * .0076, [Math.PI / 2 - .26, 0, 0]);
  boule(.043, P.metal, METAL, 0, -.218, .051, [1, .5, 1]);
  tube([[0, -.055, -.05], [0, -.115, -.068], [0, -.13, -.035], [0, -.1, .0]], .0075, P.metal, METAL, 20, 8);
  if (avant) {
    const [x, y, z] = avant;
    tige([x, y + .07, z], [x, y - .07, z + .008], .036, .032, P.gomme, GOMME);
    for (let i = 0; i < 4; i++) anneau(.036, .004, P.metal, METAL, x, y + .035 - i * .028, z + .002, [Math.PI / 2, 0, 0]);
    boule(.034, P.metal, METAL, x, y - .072, z + .008, [1, .5, 1]);
  }
  const [cx, cy, cz] = cuve;
  for (const k of [-1, 1]) anneau(rayon * 1.02, .0105, P.metal, METAL, cx, cy, cz + k * long * .33);
  boule(rayon * .62, P.metal, METAL, cx, cy, cz + long * .5, [1, 1, .4]);
  const m = {
    GripRear: { pos: V(0, -.115, .02), axe: [0, .965, -.261], rayon: .046 },
    Reservoir: { pos: V(cx, cy, cz), rayon, longueur: long, couleur: P.eau },
  };
  if (avant) m.GripFront = { pos: V(...avant), axe: [0, .998, -.06], rayon: .038 };
  return m;
}
const tache = (p, k, seuil) => Math.sin(p.x * 31 * k + 1.7) * Math.sin(p.z * 23 * k + p.y * 9) + .5 * Math.sin(p.y * 37 * k + p.z * 13 + 2.1) > seuil;

/* ------------------------------------------------------------------ Méduse : le lance-méduse (planche « 04 Méduse ») */
const MEDUSE = [
  { nom: 'Améthyste', gelee: '#7f43e6', bord: '#c48cff', corps: '#5423ac', tuyau: '#bd80ec', cadre: '#e4cfbe', gomme: '#1b2456', eau: '2fffea', lueur: '#2fe6d6', goutte: '#66ccff', metal: '#8f93b8' },
  { nom: 'Corail', gelee: '#ff4f6d', bord: '#ffb3a6', corps: '#b3203f', tuyau: '#ff9a7d', cadre: '#fff0d8', gomme: '#3a1430', eau: 'ffb02e', lueur: '#ffc23a', goutte: '#ffd977', metal: '#a58a94' },
  { nom: 'Lagon', gelee: '#18b9c9', bord: '#a6fff0', corps: '#0b5f8f', tuyau: '#6ff0d0', cadre: '#f4f6ff', gomme: '#10243f', eau: 'ff5fc0', lueur: '#ff7ad0', goutte: '#ffc2ee', metal: '#8aa3b8' },
];
/** Surface paramétrée f(u, v) -> [x, y, z], u et v de 0 à 1. */
function nappe(f, nu, nv, couleur, fini, ferme = false) {
  nu = seg(nu); nv = seg(nv);
  const pos = [], index = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pos.push(...f(i / nu, j / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  if (ferme) { const n = g.attributes.normal; for (let i = 0; i <= nu; i++) { const a = i * (nv + 1), b = a + nv, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
  poser(g, couleur, fini);
}
/** Interpolation douce dans une table [[clé, ...valeurs]]. */
function table(t) {
  const dir = t.at(-1)[0] > t[0][0] ? 1 : -1;
  return (x) => { let i = 0; while (i < t.length - 2 && (x - t[i + 1][0]) * dir > 0) i++; const a = t[i], b = t[i + 1], p = t[i - 1] || a, q = t[i + 2] || b, k = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))); return a.slice(1).map((v, j) => { const m0 = (b[j + 1] - p[j + 1]) / 2, m1 = (q[j + 1] - v) / 2, w = b[j + 1], k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * v + (k3 - 2 * k2 + k) * m0 + (3 * k2 - 2 * k3) * w + (k3 - k2) * m1; }); };
}
function vis(P, x, y, z, r = .0075) { boule(r, P.metal, METAL, x, y, z, null, null, 10); }
/** Tuyau annelé avec ses deux embouts. */
function flexible(P, pts, r) {
  tube(pts, r, P.tuyau, PEAU, 26, 10);
  const c = new T.CatmullRomCurve3(pts.map((p) => V(...p))), n = Math.round(c.getLength() / (finesse < 1 ? .03 : .012));
  for (const p of [pts[0], pts.at(-1)]) boule(r * 1.2, P.cadre, PEAU, ...p, null, null, 12);
  for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), q = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), t), bout = i === 0 || i === n; poser(new T.TorusGeometry(bout ? r * 1.12 : r * .99, bout ? r * .5 : r * .11, seg(bout ? 7 : 4, 3), seg(16, 7)), bout ? P.cadre : mix(P.tuyau, P.corps, .3), PEAU, p.x, p.y, p.z, q); }
}
/** Manomètre : cadran ivoire, arc d'eau puis arc violet, aiguille. Face vers `n`. */
function cadran(P, x, y, z, n, r = .034) {
  const q = new T.Quaternion().setFromUnitVectors(V(0, 0, 1), V(...n)), o = V(x, y, z), at = (a, d, h) => V(Math.cos(a) * d, Math.sin(a) * d, h).applyQuaternion(q).add(o);
  poser(new T.CylinderGeometry(r * .96, r * 1.02, .022, seg(30)), P.cadre, PEAU, x, y, z, q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0))));
  const f = (g, c, fi, h) => { g.applyQuaternion(q); const p = V(0, 0, h).applyQuaternion(q).add(o); poser(g, c, fi, p.x, p.y, p.z); };
  f(new T.TorusGeometry(r * .88, r * .17, seg(9, 4), seg(34)), mix(P.metal, P.cadre, .45), METAL, .011);
  f(new T.CircleGeometry(r * .8, seg(30)), '#f2ead6', PORCELAINE, .0125);
  f(new T.RingGeometry(r * .5, r * .72, 20, 1, Math.PI * .5, Math.PI * .72), '#' + P.eau, LUEUR, .0132);
  f(new T.RingGeometry(r * .5, r * .72, 14, 1, -Math.PI * .02, Math.PI * .44), P.gelee, PEAU, .0132);
  { const g = new T.BoxGeometry(r * 1.15, r * .11, .003); g.rotateZ(.62); f(g, P.gomme, PORCELAINE, .0155); }
  { const p = at(0, 0, .016); boule(r * .15, P.gomme, PORCELAINE, p.x, p.y, p.z, null, null, 12); }
  for (let i = 0; i < 4; i++) { const p = at(Math.PI / 4 + i * Math.PI / 2 + .3, r * 1.16, -.001); vis(P, p.x, p.y, p.z, r * .2); }
}
function meduse(n) {
  const P = MEDUSE[n];
  // --- corps : violet dessus, cadre crème dessous, frontière ondulée
  const vague = table([[.07, -.004], [.0, -.012], [-.07, -.02], [-.14, -.05], [-.2, -.058], [-.25, -.03], [-.3, -.004], [-.34, .03], [-.37, .12]]);
  const fut = table([[.062, .006, .01, -.026], [.054, .033, .032, -.026], [.02, .038, .039, -.028], [-.06, .038, .039, -.03], [-.15, .036, .031, -.036], [-.22, .043, .037, -.03], [-.29, .058, .056, -.018], [-.34, .077, .079, -.012], [-.372, .09, .092, -.01]]);
  // deux coques séparées : la frontière reste une vraie courbe, le cadre crème est en relief sur le violet
  const coque = (haut, plus) => nappe((u, v) => {
    const z = .062 - u * .434, [rx, ry, dy] = fut(z), k = Math.asin(Math.max(-.98, Math.min(.98, (vague(z)[0] - dy) / ry)));
    const a = haut ? k - .06 + v * (Math.PI - 2 * k + .12) : Math.PI - k + v * (Math.PI + 2 * k), e = plus * Math.min(1, Math.min(v, 1 - v) * 22 + .15);
    return [Math.cos(a) * (rx + e), dy + Math.sin(a) * (ry + e), z];
  }, 60, 30, haut ? (p) => mix(P.corps, P.gelee, (p.y + .02) * 5) : P.cadre, PEAU);
  coque(true, 0); coque(false, .0055);
  for (const s of [-1, 1]) { vis(P, s * .066, -.036, -.3, .0085); vis(P, s * .045, -.052, -.235, .006); }
  // --- collier et ses vis
  poser(new T.CylinderGeometry(.1, .101, .026, seg(52), 1, true), P.cadre, PEAU, 0, -.01, -.38, [-Math.PI / 2, 0, 0]);
  for (const [z, r, t] of [[-.367, .096, .0065], [-.393, .0955, .0065]]) poser(new T.TorusGeometry(r, t, seg(10, 4), seg(52)), P.cadre, PEAU, 0, -.01, z);
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * Math.PI * 2; vis(P, Math.cos(a) * .1005, -.01 + Math.sin(a) * .1005, -.38, .0088); }
  // --- poignée marine, quatre bourrelets, talon crème et patin
  { const axe = table([[0, -.004, .031, .038], [.3, .004, .032, .037], [.62, .016, .031, .043], [1, .036, .03, .046]]);
    nappe((u, v) => { const [z, rx, rz] = axe(u), a = v * Math.PI * 2, y = -.04 - u * .132, creux = .004 * Math.cos(u * 21) * Math.max(0, -Math.sin(a)); return [-Math.cos(a) * rx, y, z + Math.sin(a) * (rz - creux)]; }, 26, 26, P.gomme, GOMME, true);
    for (let i = 0; i < 4; i++) { const u = .2 + i * .2, [z, rx, rz] = axe(u); poser(new RoundedBoxGeometry(.053, .0225, .05, seg(4, 1), .0095), mix(P.gomme, '#5a6cc0', .1), GOMME, 0, -.042 - u * .132, z + rz - .0215, [-.26, 0, 0]); }
    poser(new RoundedBoxGeometry(.07, .034, .108, seg(4, 1), .015), P.cadre, PEAU, 0, -.178, .038, [-.14, 0, 0]);
    poser(new RoundedBoxGeometry(.046, .016, .074, seg(3, 1), .007), P.gelee, PEAU, 0, -.1935, .039, [-.14, 0, 0]); }
  // --- pontet et détente
  tube([[0, -.05, -.03], [0, -.1, -.038], [0, -.128, -.062], [0, -.131, -.104], [0, -.112, -.136], [0, -.07, -.158]], .0112, P.cadre, PEAU, 40, 10);
  tube([[0, -.058, -.088], [0, -.082, -.082], [0, -.103, -.088], [0, -.113, -.1]], .0105, P.tuyau, PEAU, 20, 10);
  // --- manomètres : un pour le joueur, un de chaque côté
  cadran(P, 0, -.027, .057, [0, 0, 1], .036);
  for (const s of [-1, 1]) cadran(P, s * .043, -.03, -.064, [s, 0, 0], .036);
  // --- cuve : capuchons marine et cerclages crème boulonnés (l'eau vient de reservoir.js)
  const cy = .026;
  for (const [z, r] of [[-.105, .027], [-.292, .025]]) poser(new T.CylinderGeometry(r, r, .034, seg(24)), P.gomme, GOMME, 0, cy, z, [Math.PI / 2, 0, 0]);
  for (const [z, r, l] of [[-.122, .034, .014], [-.158, .0475, .02], [-.262, .042, .02], [-.276, .034, .014]]) { poser(new T.CylinderGeometry(r, r, l, seg(34)), P.cadre, PEAU, 0, cy, z, [Math.PI / 2, 0, 0]); for (const k of [-1, 1]) anneau(r, .003, P.cadre, PEAU, 0, cy, z + k * l * .4); }
  for (const z of [-.158, -.262]) for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .5, r = z < -.2 ? .044 : .0495; vis(P, Math.cos(a) * r, cy + Math.sin(a) * r, z, .006); }
  // --- flexibles lilas
  for (const s of [-1, 1]) {
    flexible(P, [[s * .052, .05, .006], [s * .058, .016, .006], [s * .056, -.002, -.014], [s * .044, -.006, -.036]], .0115);
    flexible(P, [[s * .046, .06, -.066], [s * .06, .034, -.062], [s * .062, .016, -.084], [s * .05, .018, -.112], [s * .03, .024, -.13]], .0125);
    flexible(P, [[s * .022, .068, -.216], [s * .04, .09, -.238], [s * .054, .076, -.268], [s * .054, .04, -.288]], .0125);
  }
  // --- tube d'eau sous le canon
  tube([[0, -.062, -.196], [0, -.088, -.212], [0, -.1, -.25], [0, -.088, -.288], [0, -.062, -.304]], .0165, mix('#' + P.eau, '#00505e', .42), PORCELAINE, 30, 14);
  for (const [y, z, r] of [[-.062, -.19, .026], [-.062, -.306, .022]]) { poser(new T.CylinderGeometry(r, r * .94, .026, seg(22)), P.cadre, PEAU, 0, y, z, [z < -.25 ? -.5 : .5, 0, 0]); for (const s of [-1, 1]) vis(P, s * r * .98, y, z, .0065); }
  for (let i = 0; i < 9; i++) boule(.003 + (i % 3) * .0012, P.lueur, LUEUR, .0135 * Math.cos(i * 2.4), -.092 + .012 * Math.sin(i * 2.4) + .02 * Math.abs((i - 4) / 4) ** 2, -.212 - i * .0095, null, null, 8);
  // --- intérieur de la cloche : cornet d'eau et dix nervures lumineuses
  const evase = table([[-.385, .084], [-.41, .093], [-.44, .107], [-.47, .126], [-.5, .148], [-.522, .163]]), O = -.01, F = 8;
  const pli = (z) => Math.min(1, Math.max(0, (-.4 - z) / .12)) ** 1.6;
  nappe((u, v) => { const z = -.43 - u * .072, a = v * Math.PI * 2, r = (.03 + (evase(-.5)[0] * .9 - .03) * u ** .62) * (1 + .035 * pli(z) * Math.cos(F * a)); return [Math.cos(-a) * r, O + Math.sin(-a) * r, z]; }, 10, 56, (p) => mix('#0a3f78', mix('#' + P.eau, '#0a5a86', .5), Math.hypot(p.x, p.y + .01) * 6 - .1), PEAU, true);
  boule(.034, mix('#' + P.eau, '#04203f', .6), PEAU, 0, O, -.424, [1, 1, .4]);
  for (let i = 0; i < 10; i++) {
    const a = (i + .5) / 10 * Math.PI * 2, d = V(Math.cos(a), Math.sin(a), 0), p0 = V(d.x * .05, O + d.y * .05, -.449), p1 = V(d.x * .121, O + d.y * .121, -.499), ax = p1.clone().sub(p0), l = ax.length(), m = p0.clone().addScaledVector(ax, .5), q = new T.Quaternion().setFromUnitVectors(UP, ax.normalize());
    const g = new T.CapsuleGeometry(.0085, l, seg(5, 2), seg(12)); const pos = g.attributes.position; for (let k = 0; k < pos.count; k++) { const w = .55 + .62 * (pos.getY(k) / l + .5); pos.setX(k, pos.getX(k) * w); pos.setZ(k, pos.getZ(k) * w); } poser(g, P.lueur, LUEUR, m.x, m.y, m.z, q);
  }
  // --- cloche violette translucide, plissée, au bord ourlé
  courant = 'GeleeCloche';
  const cloche = (z, a) => { const k = pli(z), r = evase(z)[0] * (1 + .05 * k * Math.cos(F * a)); return [Math.cos(a) * r, O + Math.sin(a) * r, z - .012 * k * Math.cos(F * a + .5)]; };
  nappe((u, v) => cloche(-.385 - u * .137, v * Math.PI * 2), 22, 96, (p) => { const a = Math.atan2(p.y - O, p.x), f = Math.max(0, Math.cos(F * a)); return mix(mix(P.corps, P.gelee, .45 + f * .55), P.bord, Math.max(0, (-.47 - p.z) * 9) + f * .12); }, PEAU, true);
  courant = 'Ourlet';
  { const pts = Array.from({ length: 72 }, (_, i) => V(...cloche(-.521, i / 72 * Math.PI * 2))); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), seg(120), .0062, seg(8, 4), true), P.bord, PEAU); }
  // --- ombrelle : dôme allongé, plus bas derrière, festonné
  const ombre = table([[.104, .03, .012, .034], [.07, .052, -.03, .06], [.02, .088, -.022, .086], [-.027, .115, .012, .097], [-.082, .138, .044, .101], [-.136, .149, .066, .1], [-.176, .146, .078, .099], [-.224, .13, .082, .086], [-.262, .108, .078, .066], [-.306, .056, .048, .012]]);
  const dome = (u, v) => { const z = .104 - u * .41, [H, B, W] = ombre(z), a = v * Math.PI, s = Math.sin(a), c = Math.cos(a), bas = Math.max(0, 1 - s * 3.2) ** 2, f = Math.cos(u * 47); return [c * W * (1 + bas * (.1 + .035 * f)), B + (H - B) * s ** .78 - bas * .0075 * (.6 + f), z + bas * .012 * Math.cos(a) * 0 + (u < .5 ? 1 : -1) * bas * .01 * (Math.abs(u - .5) * 2) ** 4]; };
  courant = 'GeleeOmbrelle';
  nappe(dome, 54, 44, (p) => mix(mix(P.corps, P.gelee, .75 + (p.y - .02) * 2), P.bord, .1 + Math.max(0, .03 - p.y) * 3), PEAU);
  courant = 'Lisere';
  { const pts = []; for (let i = 0; i <= 44; i++) pts.push(V(...dome(i / 44, 0))); for (let i = 44; i >= 0; i--) pts.push(V(...dome(i / 44, 1))); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), seg(180), .0068, seg(8, 4), true), P.bord, PEAU); }
  // gouttes lumineuses en éventail sur le dôme
  // chaque goutte épouse la surface : pointe vers le sommet, ventre vers le bord
  const larme = (u0, v0, incl, l = .15) => {
    const cote = v0 < .5 ? 1 : -1, pt = (u, v) => V(...dome(u, v));
    nappe((i, j) => {
      const b = i, a = j * Math.PI * 2, large = Math.sin(Math.PI * Math.min(1, b ** 1.55)) ** .8 * (.35 + .65 * b), h = Math.sin(a) > 0 ? .0045 : 0;
      const u = u0 + incl * (.5 - b) * l * .9 + Math.cos(a) * large * .034, v = v0 + cote * (.5 - b) * l, p = pt(u, v), n = pt(u + .01, v).sub(p).cross(pt(u, v + .01).sub(p)).normalize(); if (n.y < 0) n.negate();
      return p.addScaledVector(n, .0012 + h * large ** .5 * Math.sin(a)).toArray();
    }, 16, 14, P.goutte, LUEUR);
  };
  for (const s of [0, 1]) for (const [u, v, k] of [[.19, .2, .8], [.32, .19, .5], [.45, .185, .12], [.58, .19, -.3], [.7, .22, -.7]]) larme(u, s ? 1 - v : v, k);
  const marks = { GripRear: { pos: V(0, -.105, .012), axe: [0, .955, -.297], rayon: .044 }, GripFront: { pos: V(0, -.078, -.215), axe: [0, .97, -.24], rayon: .036 }, Reservoir: { pos: V(0, cy, -.21), rayon: .0445, longueur: .2, couleur: P.eau }, Muzzle: { pos: V(0, O, -.53) } };
  return { marks, pivots: { GeleeCloche: [0, O, -.385], Ourlet: [0, O, -.385], GeleeOmbrelle: [0, .06, -.1], Lisere: [0, .06, -.1] } };
}

/* ------------------------------------------------------------------ Nautile : le seau (planche « Nautile » de Maxim) */
const NAUTILE = [
  { nom: 'Mandarine', a: '#f2690d', b: '#f3dcc3', bord: '#f6ebe0', anse: '#1f2670', metal: '#c08a35', gomme: '#161a4a', eau: '10d8c4', ecume: '#d8fff8' },
  { nom: 'Perle noire', a: '#1c2440', b: '#6f84c9', bord: '#dfe6ff', anse: '#0d1024', metal: '#b9c4de', gomme: '#0a0d1e', eau: '7a5cff', ecume: '#ece4ff' },
  { nom: 'Corail rose', a: '#ff4f86', b: '#ffe3ea', bord: '#fff6f2', anse: '#2c6f86', metal: '#e8b04a', gomme: '#123a48', eau: 'ffb02e', ecume: '#fff4cf' },
];
function nautile(n) {
  const P = NAUTILE[n], EAU = '#' + P.eau, S = .00047, py = (y) => -.13 + (365 - y) * S, pz = (z) => -(z - 330) * S;
  // hauteur (0 fond, 1 bord) -> [y, arrière, avant, demi-largeur], relevés sur la planche
  const coupe = table([[0, 826, 300, 380, 4], [.06, 812, 205, 480, 108], [.2, 752, 112, 585, 190], [.42, 645, 52, 662, 236], [.62, 540, 36, 706, 244], [.78, 452, 56, 752, 232], [.91, 398, 100, 812, 212], [1, 362, 150, 862, 196]]);
  const point = (u, a, marge = 0) => {
    const [y, ar, av, l] = coupe(u), c = Math.cos(a), s = Math.sin(a), m = 340 + 40 * u, bec = u ** 2.4;
    const z = c > 0 ? m + (av - m) * c ** (1 - .12 * bec) : m + (m - ar) * -(Math.abs(c) ** .92);
    const x = l * Math.sign(s) * Math.abs(s) ** (.86 + .1 * bec) * (1 - (c > 0 ? bec * .5 * c ** 1.5 : 0)), k = 1 - marge / 240;
    const haut = y + bec * (34 * s * s - (c < 0 ? 26 * c * c : -20 * Math.max(0, c) ** 3)); // le bord ondule : creux sur les flancs, lèvre relevée
    return [x * S * k, py(haut) , pz(m + (z - m) * k)];
  };
  // rayures en éventail autour de l'enroulement, comme une vraie coquille
  const hub = [py(588), pz(222)], bande = (p, N = 13) => { const dy = p.y - hub[0], dz = -(p.z - hub[1]), r = Math.hypot(dy, dz); return Math.sin(Math.atan2(dy, dz) * N + Math.log(r + .02) * 3.4); };
  courant = 'CoquilleGrande'; // rayures calculées au pixel par la matière (fleet.js), d'après `coquille`
  nappe((u, v) => {
    const a = v * Math.PI * 2, q = u ** .8, p = point(q, a), w = V(...p), k = Math.cos(Math.asin(Math.max(-1, Math.min(1, bande(w))))) * .0026 * Math.min(1, u * 4) * (u > .9 ? (1 - u) * 10 : 1), d = V(p[0], (p[1] - py(560)) * .8, p[2] + .02).normalize();
    return [p[0] - d.x * k, p[1] - d.y * k, p[2] - d.z * k];
  }, 64, 100, P.b, PORCELAINE, true);
  courant = 'Corps';
  // intérieur, bord épais et eau
  nappe((u, v) => { const a = v * Math.PI * 2, p = point(1 - u * .3, a, 12 + u * 26); return p; }, 10, 60, (p) => mix(P.bord, EAU, (-.15 - p.y) * 22), PORCELAINE, true);
  { const pts = Array.from({ length: 80 }, (_, i) => V(...point(1, i / 80 * Math.PI * 2, 5))); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), seg(150), .0105, seg(10, 5), true), P.bord, PORCELAINE); }
  { const pts = Array.from({ length: 80 }, (_, i) => V(...point(.955, i / 80 * Math.PI * 2, -4))); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), seg(130), .0065, seg(8, 4), true), P.bord, PORCELAINE); }
  for (const s of [-1, 1]) {
    // enroulement : boudin en spirale logarithmique, en relief, qui monte vers le centre
    const tours = 2.9, R0 = 132 * S, x0 = 214 * S, B = .118;
    const centre = (th) => { const r = R0 * Math.exp(-B * th), a = -th + 1.2; return V(s * (x0 + .012 * (1 - r / R0) + .004), hub[0] + Math.sin(a) * r, hub[1] - Math.cos(a) * r); };
    courant = 'CoquilleSpire';
    nappe((u, v) => {
      const th = u * tours * Math.PI * 2, c = centre(th), c2 = centre(th + .02), t = c2.sub(c).normalize(), r = R0 * Math.exp(-B * th), e = r * .375 * Math.min(1, u * 14 + .25), o = V(s, 0, 0), q = o.clone().cross(t).normalize(), a = v * Math.PI * 2;
      const c3 = Math.cos(a), s3 = Math.sin(a); return [c.x + (o.x * c3) * e * 1.05, c.y + (o.y * c3 + q.y * s3) * e, c.z + (o.z * c3 + q.z * s3) * e];
    }, 150, 14, P.b, PORCELAINE, true);
    courant = 'Corps';
    boule(.0085, P.a, PORCELAINE, s * (x0 + .02), hub[0], hub[1], null, null, 12);
    // hublot : ovale d'eau cerclé de crème, couché dans le voile
    { const a0 = .92, u0 = .46, o = V(...point(u0, a0)); o.x *= s; const e1 = V(...point(u0, a0 - .1)), e2 = V(...point(u0 + .06, a0)); e1.x *= s; e2.x *= s; const tz = e1.sub(o).normalize(), ty = e2.sub(o), nor = tz.clone().cross(ty).normalize(); if (nor.x * s < 0) nor.negate();
      const y1 = nor.clone().cross(tz).normalize(); if (y1.y < 0) y1.negate(); const X = tz.clone().multiplyScalar(Math.cos(.55)).addScaledVector(y1, Math.sin(.55)), Y = nor.clone().cross(X).normalize(), Q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, nor)), at = o.clone().addScaledVector(nor, -.004);
      boule(1, mix(EAU, '#004a58', .7), LUEUR, at.x, at.y, at.z, [.05, .0205, .0085], Q, 24);
      const g = new T.TorusGeometry(1, .14, seg(9, 4), seg(40)); g.scale(.0535, .0235, .045); poser(g, P.bord, PORCELAINE, at.x + nor.x * .002, at.y + nor.y * .002, at.z + nor.z * .002, Q);
      for (const [x, y, r] of [[-.004, -.003, .0042], [.007, .003, .003], [.014, -.004, .0024], [.024, .005, .0036], [-.02, .002, .002]]) { const b = at.clone().addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(nor, .0075); boule(r, P.ecume, LUEUR, b.x, b.y, b.z, null, null, 8); } }
    // pivot : patte dorée, anneau, bague marine, axe
    const y = py(420), z = pz(300), x = s * (.1 + .024);
    poser(new T.CylinderGeometry(.0215, .0215, .012, seg(26)), P.metal, METAL, x, y, z, [0, 0, Math.PI / 2]); anneau(.0205, .0035, P.metal, METAL, x + s * .006, y, z, [0, Math.PI / 2, 0]);
    poser(new T.CylinderGeometry(.0145, .0145, .012, seg(24)), P.gomme, GOMME, x + s * .003, y, z, [0, 0, Math.PI / 2]); boule(.0075, P.metal, METAL, x + s * .01, y, z, [.6, 1, 1], null, 14);
    poser(new RoundedBoxGeometry(.016, .062, .027, seg(3, 1), .005), P.metal, METAL, x - s * .003, y + .04, z, [0, 0, s * .1]);
    poser(new RoundedBoxGeometry(.034, .03, .035, seg(3, 1), .006), P.metal, METAL, x - s * .007, y + .068, z, [0, 0, s * .22]);
  }
  // anse marine et sa bague : l'origine de l'arme est la prise
  const hx = .117, y0 = py(420) + .07, z = pz(300); 
  { const pts = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (.03 + .94 * i / 12); return V(Math.cos(a) * hx, y0 + (0 - y0) * Math.sin(a) ** .9, z * (1 - Math.sin(a))); }); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts), seg(54), .0145, seg(14, 7)), P.anse, GOMME); }
  poser(new T.CylinderGeometry(.018, .018, .046, seg(24)), P.metal, METAL, 0, 0, 0, [0, 0, Math.PI / 2]); for (const s of [-1, 1]) anneau(.0175, .0032, P.metal, METAL, s * .023, 0, 0, [0, Math.PI / 2, 0]);
  courant = 'Onde'; // surface de l'eau : caustiques peintes, elle baisse et penche avec le réservoir
  nappe((u, v) => { const [x, , z0] = point(.9, -v * Math.PI * 2, 24), k = Math.max(.001, u); return [x * k, py(408) + .0015 * Math.sin(u * 9 + v * 25), pz(365) + (z0 - pz(365)) * k]; }, 34, 72, (p) => { const q = Math.abs(Math.sin(p.x * 62 + Math.sin(p.z * 47) * 1.9)) * Math.abs(Math.sin(p.z * 55 + Math.sin(p.x * 58) * 1.7)); return mix(mix(EAU, '#004a58', .74), P.ecume, Math.max(0, .12 - q) * 7); }, LUEUR, true);
  const marks = { GripRear: { pos: V(0, 0, 0), axe: [1, 0, 0], rayon: .019 }, GripFront: { pos: V(-.02, py(812), pz(330)), axe: [1, 0, 0], rayon: .03 }, Reservoir: { pos: V(0, py(640), pz(330)), rayon: .02, longueur: .05, couleur: P.eau }, Muzzle: { pos: V(0, py(385), pz(870)) } };
  return { marks, pivots: { Onde: [0, py(408), pz(365)] }, coquille: { a: P.a, b: P.b, hub } };
}

/* ------------------------------------------------------------------ Marteau : requin-marteau (planche « Marteau ») */
const MARTEAU = [
  { nom: 'Requin', a: '#2f6f8f', b: '#1d4a66', ventre: '#efe6d6', bout: '#f6b51d', manche: '#1d2c66', iris: '#8a4a1e', eau: '18cfe0' },
  { nom: 'Tigre', a: '#e8842a', b: '#7a2f12', ventre: '#fff0d8', bout: '#22c4b4', manche: '#3a1a10', iris: '#1a7a4a', eau: '7dff9e' },
  { nom: 'Abyssal', a: '#4a3a9c', b: '#231a5c', ventre: '#c9bcff', bout: '#ff5fa8', manche: '#12103a', iris: '#ffd23b', eau: 'ff7ad0' },
];
function marteau(n) {
  const P = MARTEAU[n], Y = .395, L = .215; // axe de la tête, demi-longueur
  // tête : loft le long de X, taille pincée au milieu, dos bleu et ventre crème
  const tete = table([[-1, .066, .071, .0], [-.86, .069, .074, .0], [-.6, .058, .06, .004], [0, .05, .057, .008], [.6, .058, .06, .004], [.86, .069, .074, 0], [1, .066, .071, 0]]);
  for (const haut of [true, false]) nappe((u, v) => {
    const x = -1 + 2 * u, [rz, ry, dy] = tete(x), k = Math.asin(Math.max(-.95, Math.min(.95, (-.03 - .012 * Math.cos(x * L * 14) - dy) / ry))), a = haut ? k + v * (Math.PI - 2 * k) : Math.PI - k + v * (Math.PI + 2 * k);
    return [x * L, Y + dy + Math.sin(a) * ry, Math.cos(a) * rz];
  }, 40, 26, haut ? (p) => mix(P.a, P.b, (p.y - Y - .02) * 9) : P.ventre, PEAU);
  for (const s of [-1, 1]) {
    // faces de frappe : disque jaune ourlé
    poser(new T.CylinderGeometry(.078, .078, .026, seg(36)), P.bout, PEAU, s * (L + .006), Y, 0, [0, 0, Math.PI / 2]);
    poser(new T.TorusGeometry(.0745, .0125, seg(10, 4), seg(38)), P.bout, PEAU, s * (L + .013), Y, 0, [0, Math.PI / 2, 0]);
    poser(new T.TorusGeometry(.0745, .0095, seg(9, 4), seg(38)), P.bout, PEAU, s * (L - .008), Y, 0, [0, Math.PI / 2, 0]);
    poser(new T.CylinderGeometry(.058, .066, .012, seg(30)), mix(P.bout, '#ffffff', .18), PEAU, s * (L + .022), Y, 0, [0, 0, -s * Math.PI / 2]);
    for (const z of [-1, 1]) {
      // yeux ronds sur les deux flancs, sourcil marqué
      const x = s * .165, zz = z * .063;
      boule(.03, '#fffaf0', PORCELAINE, x, Y + .006, zz, [.92, 1.08, .52], null, 20);
      boule(.0195, P.iris, PORCELAINE, x - s * .004, Y + .005, zz + z * .0085, [.95, 1.08, .5], null, 18);
      boule(.012, '#0b0b12', PORCELAINE, x - s * .005, Y + .005, zz + z * .0145, [.95, 1.08, .4], null, 14);
      boule(.0042, '#ffffff', LUEUR, x + .003, Y + .014, zz + z * .019, null, null, 8);
      tube([[x - s * .034, Y + .03, z * .062], [x - s * .006, Y + .044, z * .066], [x + s * .026, Y + .034, z * .064]], .0085, P.a, PEAU, 14, 7);
      // ouïes
      for (let i = 0; i < 3; i++) { const g = s * (.088 + i * .013); tube([[g, Y + .05 - i * .001, z * .036], [g - s * .004, Y + .04, z * .046], [g - s * .008, Y + .029, z * .052]], .0026, P.b, PEAU, 8, 5); }
    }
  }
  // cuve encastrée : cadre bleu nuit de chaque côté, l'eau du jeu la remplit
  for (const z of [-1, 1]) { const g = new T.TorusGeometry(1, .1, seg(8, 4), seg(44)), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), k = Math.pow(Math.pow(Math.abs(x), 4) + Math.pow(Math.abs(y), 4), .25) / Math.hypot(x, y) || 1; q.setXYZ(i, x / k * .102, y / k * .033, q.getZ(i) * .06); } g.computeVertexNormals(); poser(g, P.b, PEAU, 0, Y + .004, z * .0565);
    tube(Array.from({ length: 13 }, (_, i) => [-.084 + i * .014, Y + .016 + .0032 * Math.sin(i * 1.7), z * .0585]), .0028, '#eafffb', LUEUR, 36, 6);
    for (const [x, y, r] of [[-.05, -.008, .0045], [-.02, .002, .0032], [.018, -.012, .005], [.045, -.002, .0036], [.066, -.012, .0028]]) boule(r, '#b8fff6', LUEUR, x, Y + y, z * .0585, null, null, 8); }
  { const g = new RoundedBoxGeometry(.198, .062, .117, seg(4, 1), .024); poser(g, mix('#' + P.eau, '#00485a', .5), PORCELAINE, 0, Y + .003, 0); }
  // aileron
  nageoire([[-.048, 0], [-.03, .05], [.012, .098], [.03, .104], [.024, .06], [.044, 0], [-.048, 0]], .014, (p) => mix(P.a, P.b, (p.y - Y - .07) * 8), PEAU, 0, Y + .053, 0, new T.Quaternion().setFromAxisAngle(UP, -Math.PI / 2));
  // collier, manche torsadé, bague et pommeau
  const bague = (y, r, h) => { poser(new T.CylinderGeometry(r, r * .96, h, seg(28)), P.bout, PEAU, 0, y, 0); for (const k of [-1, 1]) anneau(r * .97, .0045, P.bout, PEAU, 0, y + k * h * .5, 0, [Math.PI / 2, 0, 0]); };
  bague(Y - .066, .041, .016); bague(Y - .092, .034, .03); bague(.135, .0265, .05); bague(-.128, .031, .018);
  boule(.039, P.bout, PEAU, 0, -.16, 0, [1, .9, 1], null, 22);
  for (const y of [Y - .092, -.16]) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, r = y > 0 ? .0335 : .0375; poser(new T.CapsuleGeometry(.0035, .012, 3, 6), P.manche, GOMME, Math.cos(a) * r, y, Math.sin(a) * r); }
  nappe((u, v) => { const y = -.125 + u * .43, a = v * Math.PI * 2, t = (y / .052 + v) % 1, r = .0225 + .0026 * Math.min(1, Math.min((t + 1) % 1, 1 - (t + 1) % 1) * 7); return [-Math.cos(a) * r, y, Math.sin(a) * r]; }, 90, 18, (p) => mix(P.manche, '#5a6cc0', .08), GOMME, true);
  const marks = { GripRear: { pos: V(0, -.065, 0), axe: [0, 1, 0], rayon: .027 }, Reservoir: { pos: V(0, Y + .003, 0), rayon: .0315, longueur: .2, couleur: P.eau, travers: true }, Muzzle: { pos: V(-L, Y, 0) } };
  return { marks, pivots: {} };
}

/* ------------------------------------------------------------------ Huître : la fronde (planche « Huître ») */
const HUITRE = [
  { nom: 'Nacre', a: '#fbf3ee', b: '#d9a9dc', c: '#9fdce6', bord: '#ee8d8a', coeur: '#f39a98', metal: '#c8963e', brin: '#17c2c4', perle: '#fbf4fb', reflet: '#d7b8f0' },
  { nom: 'Perle noire', a: '#3b4468', b: '#5a4a86', c: '#2f7f8a', bord: '#1c2140', coeur: '#6f7fd0', metal: '#c7d0e4', brin: '#ff5fa8', perle: '#2a2f4c', reflet: '#59e1c8' },
  { nom: 'Corail', a: '#fff0df', b: '#ffc9a8', c: '#ffe39a', bord: '#ff5f4d', coeur: '#ff7d5a', metal: '#e8b04a', brin: '#2f7bff', perle: '#fff6e6', reflet: '#ffb27a' },
];
const FRONDE = { bout: [.107, .124, .004], repos: [0, .052, .012] }; // attache des brins, poche au repos
function huitre(n) {
  const P = HUITRE[n], S = .00052, px = (x) => (x - 370) * S, py = (y) => -.115 + (655 - y) * S;
  const nacre = (p) => { const k = Math.sin(p.x * 70 + p.y * 48) * .5 + .5, q = Math.sin(p.y * 90 - p.x * 40 + 1.3) * .5 + .5; return mix(mix(P.a, P.b, k * .55), P.c, q * .4); };
  const dore = (pts, r, n) => { tube(pts, r, P.metal, METAL, n, 8); for (const p of [pts[0], pts.at(-1)]) boule(r * 1.02, P.metal, METAL, ...p, null, null, 10); };
  // bras : arc intérieur et contour festonné, relevés sur la planche (moitié droite, la gauche en miroir)
  const dedans = new T.CatmullRomCurve3([[400, 462], [470, 432], [545, 372], [592, 300], [604, 236], [600, 190]].map(([x, y]) => V(px(x), py(y), 0)));
  const dehors = new T.CatmullRomCurve3([[402, 505], [478, 500], [565, 466], [648, 398], [700, 300], [702, 208], [650, 150], [612, 160]].map(([x, y]) => V(px(x), py(y), 0)));
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) nappe((u0, v) => {
      const u = s * f > 0 ? 1 - u0 : u0, a = dedans.getPoint(u), b = dehors.getPoint(u), o = b.sub(a), feston = 1 + .05 * Math.abs(Math.sin(u * Math.PI * 8.5)) * v ** 3, x = a.x + o.x * v * feston, y = a.y + o.y * v * feston;
      const cotes = .0042 * Math.sin(u * Math.PI * 8.5) ** 2 * Math.sin(Math.PI * Math.min(1, v * 1.02)), z = f * (.0045 + .0125 * Math.sin(Math.PI * Math.min(1, .18 + v * .82)) + cotes);
      return [s * x, y, z];
    }, 72, 16, (p) => nacre(p), PORCELAINE);
    // ourlet rose et montant nacré
    { const pts = Array.from({ length: 52 }, (_, i) => { const u = i / 51, a = dedans.getPoint(u), b = dehors.getPoint(u), k = 1 + .05 * Math.abs(Math.sin(u * Math.PI * 8.5)); return V(s * (a.x + (b.x - a.x) * k), a.y + (b.y - a.y) * k, 0); }); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts), seg(110), .0088, seg(9, 5)), P.bord, PORCELAINE); }
    poser(new T.TubeGeometry(new T.CatmullRomCurve3(dedans.getPoints(16).map((p) => V(s * p.x, p.y, 0))), seg(44), .0118, seg(11, 6)), nacre, PORCELAINE);
    // ferrures : mâchoire du bout, griffe du bas
    const [bx, by, bz] = FRONDE.bout;
    for (const f of [-1, 1]) dore([[s * (bx + .016), by + .034, f * .006], [s * (bx + .022), by + .014, f * .018], [s * (bx + .012), by - .012, f * .02], [s * (bx - .004), by - .02, f * .012]], .0068, 20);
    boule(.0145, P.metal, METAL, s * (bx + .006), by, bz, [1, 1.15, 1.25], null, 16); boule(.006, mix(P.metal, '#ffffff', .3), METAL, s * (bx + .012), by, .021, null, null, 12); anneau(.0125, .0042, P.metal, METAL, s * (bx - .004), by, bz, [0, Math.PI / 2, 0]);
    for (const f of [-1, 1]) { dore([[s * .062, py(402), f * .012], [s * .05, py(440), f * .021], [s * .054, py(482), f * .021], [s * .03, py(498), f * .02], [s * .012, py(525), f * .016]], .0062, 24); boule(.0078, mix(P.metal, '#ffffff', .25), METAL, s * .05, py(486), f * .0225, null, null, 12); }
  }
  // coquille du cœur, sur les deux faces
  for (const f of [-1, 1]) {
    nappe((u, v) => { const a = -1.15 + v * 2.3, r = u * .049 * (1 + .05 * Math.cos((a / 2.3) * Math.PI * 14)), z = f * (.013 + .0135 * Math.sin(Math.PI * Math.min(1, u * .86 + .1)) + .002 * Math.cos(a * 12.5) * u); return [-Math.sin(a) * r * f, py(532) + Math.cos(a) * r * 1.2, z]; }, 14, 42, (p) => mix('#ffffff', P.coeur, (p.y - py(532)) * 26 - .1), PORCELAINE);
    for (const s of [-1, 1]) boule(.0055, P.a, PORCELAINE, s * .009, py(536), f * .016, null, null, 10);
  }
  // colliers dorés, poignée torsadée, pommeau
  poser(new T.CylinderGeometry(.03, .021, .032, seg(26)), P.metal, METAL, 0, py(520), 0, null, [1.15, 1, .8]);
  for (const [y, r, t] of [[552, .0235, .0062], [562, .0215, .004], [752, .0265, .0075], [768, .0265, .006]]) anneau(r, t, P.metal, METAL, 0, py(y), 0, [Math.PI / 2, 0, 0]);
  boule(.027, P.metal, METAL, 0, py(776), 0, [1, .82, 1], null, 22);
  nappe((u, v) => { const y = py(558 + u * 196), a = v * Math.PI * 2, r = (.0215 + .0075 * Math.sin(Math.min(1, u * 1.1) * Math.PI * .62)) * (1 + .085 * Math.abs(Math.sin(a * 2 + u * 7.5))); return [-Math.cos(a) * r, y, Math.sin(a) * r]; }, 44, 40, (p) => { const a = Math.atan2(p.z, -p.x), u = (py(558) - p.y) / (196 * S), k = Math.abs(Math.sin(a * 2 + u * 7.5)); return mix('#d9b7a0', nacre(p), k * 2.4); }, PORCELAINE, true);
  courant = 'Perle'; // la bille et la boucle qui la porte : elles reculent avec la tension
  const [rx, ry, rz] = FRONDE.repos;
  boule(.0385, (p) => { const k = Math.sin(p.x * 80 + p.y * 60) * .5 + .5; return mix(mix(P.perle, P.reflet, k * .5), P.c, Math.max(0, Math.sin(p.y * 95 - p.x * 50)) * .35); }, PORCELAINE, rx, ry + .006, rz, null, null, 26);
  courant = 'Boucle';
  for (const k of [-1, 1]) tube([[-.041, ry - .004, rz + k * .007], [-.026, ry - .03, rz + k * .011], [0, ry - .039, rz + k * .009], [.026, ry - .03, rz + k * .011], [.041, ry - .004, rz + k * .007]], .0052, P.brin, GOMME, 22, 8);
  const marks = { GripRear: { pos: V(0, -.115, 0), axe: [0, 1, 0], rayon: .03 }, Reservoir: { pos: V(0, py(760), 0), rayon: .008, longueur: .02, couleur: P.brin.slice(1) }, Muzzle: { pos: V(0, ry, -.03) } };
  return { marks, pivots: { Perle: [rx, ry, rz], Boucle: [rx, ry, rz] }, brins: P.brin };
}
/** Geste du marteau selon son avancée u : [lacet, roulis, tangage, décalage x, décalage z]. Le choc tombe à u = .22. */
export function gesteMarteau(u) {
  const e = (a, b) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); };
  const arme = e(0, .15), frappe = Math.min(1, Math.max(0, (u - .15) / .1)) ** 1.6, retour = e(.42, 1);
  const k = arme * (1 - frappe), f = frappe * (1 - retour);
  return [-.75 * k + 1.15 * f, -.7 * k + 1.05 * f, .1 * k - .55 * f, .16 * k - .42 * f, .06 * k - .2 * f];
}
/** Les quatre brins de la fronde, tendus des ferrures à la poche ; au départ ils fouettent vers l'avant. */
export function brinsFronde(couleur) {
  const o = new T.Group(), geo = new T.CylinderGeometry(1, 1, 1, 7), mat = new T.MeshStandardMaterial({ color: couleur, roughness: .35, emissive: couleur, emissiveIntensity: .25 }), a = V(0, 0, 0), b = V(0, 0, 0), d = V(0, 0, 0);
  const brins = [-1, 1].flatMap((s) => [-1, 1].map((k) => { const m = new T.Mesh(geo, mat); o.add(m); return { m, s, k }; }));
  o.userData.tendre = (tire, fouet, t) => {
    const [bx, by, bz] = FRONDE.bout, [, ry, rz] = FRONDE.repos;
    for (const { m, s, k } of brins) {
      a.set(s * (bx - .006), by - .002, bz + k * .005);
      b.set(s * .038, ry - .004 - tire * .02, rz + k * .007 + tire * .2);
      if (fouet > 0) { const q = Math.min(1, fouet); b.set(s * (.038 + .045 * q), ry - .045 * q + .03 * Math.sin(t * 60 + s) * q, rz - .1 * q); } // libres
      d.subVectors(b, a); m.position.copy(a).addScaledVector(d, .5); m.scale.set(.0052, d.length(), .0052); m.quaternion.setFromUnitVectors(UP, d.normalize());
    }
  };
  o.userData.tendre(0, 0, 0);
  return o;
}

/* ------------------------------------------------------------------ Orque Turbo : la mitrailleuse à eau (planche « 01 Orque Turbo ») */
const ORQUE = [
  { nom: 'Banquise', a: '#1c2558', b: '#101638', ventre: '#f7f2f2', vif: '#12c3cc', bague: '#ff8a1c', arc: '#ffd522', gomme: '#1c2558', oeil: '#12b8c6', metal: '#e6ecf5', eau: 'ff6d5e' },
  { nom: 'Lave', a: '#3a1420', b: '#1c0810', ventre: '#ffe7cf', vif: '#ff5a2a', bague: '#ffc02e', arc: '#fff0a0', gomme: '#3a1420', oeil: '#ff7a2a', metal: '#ffe0b8', eau: 'ffb02e' },
  { nom: 'Aurore', a: '#f3f6ff', b: '#c3cdf5', ventre: '#5b3bd0', vif: '#ff6fb5', bague: '#38dcb8', arc: '#c8fff0', gomme: '#5b3bd0', oeil: '#7a4bff', metal: '#ffffff', eau: '7a5cff' },
];
const ORQUE_AXE = [-.012, -.36]; // hauteur de l'axe des canons, plan de la gueule
function orque(n) {
  const P = ORQUE[n], [Y] = ORQUE_AXE, S = .00074, pz = (x) => (x - 830) * S, py = (y) => -.115 + (430 - y) * S;
  // corps en goutte trapue : [z, demi-largeur, demi-hauteur, centre]. La gueule ouverte est au bout, coupée en biais.
  const fut = table([[-.062, .083, .088, .014], [-.1, .098, .103, .006], [-.16, .113, .121, -.006], [-.23, .121, .13, -.012], [-.3, .12, .127, -.012], [-.36, .112, .117, -.01], [-.4, .102, .107, -.008]]);
  const biais = (z, a) => { const k = Math.min(1, Math.max(0, (-z - .2) / .2)); return z - k * k * .062 * Math.sin(a) + k * k * .012 * Math.cos(a) ** 2; };
  const peau = (z, a, e = 0) => { const [rx, ry, dy] = fut(z); return V(Math.cos(a) * (rx + e), dy + Math.sin(a) * (ry + e), biais(z, a)); };
  // frontière noir / blanc : ventre blanc qui remonte jusqu'au coin de la gueule
  const bord = table([[-.062, -.95], [-.12, -.8], [-.19, -.62], [-.25, -.34], [-.31, .06], [-.36, .36], [-.4, .52]]);
  for (const haut of [true, false]) nappe((u, v) => {
    const z = -.062 - u * .338, k = Math.asin(Math.max(-.97, Math.min(.97, bord(z)[0]))), a = haut ? k - .05 + v * (Math.PI - 2 * k + .1) : Math.PI - k + v * (Math.PI + 2 * k);
    return peau(z, a, haut ? 0 : .003 * Math.min(1, Math.min(v, 1 - v) * 20)).toArray();
  }, 44, 40, haut ? (p) => mix(P.b, P.a, .35 + (p.y + .06) * 5) : P.ventre, PORCELAINE);
  // lèvre blanche épaisse tout autour de la gueule, puis le gosier sombre
  { const pts = Array.from({ length: 64 }, (_, i) => peau(-.4, i / 64 * Math.PI * 2, -.004)); poser(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), seg(120), .0125, seg(10, 5), true), P.ventre, PORCELAINE); }
  nappe((u, v) => { const a = v * Math.PI * 2, z = -.4 + u * .11, [rx, ry, dy] = fut(-.4), k = 1 - .12 * u; return [Math.cos(a) * rx * k * .97, dy + Math.sin(a) * ry * k * .97, biais(-.4, a) * (1 - u) + z * u]; }, 8, 40, P.b, GOMME, true);
  poser(new T.CircleGeometry(.093, seg(36)), mix(P.b, '#000000', .35), GOMME, 0, Y, -.3, [0, Math.PI, 0]);
  // couronne orange fixe et ses trois agrafes
  poser(new T.TorusGeometry(.084, .0115, seg(9, 4), seg(44)), P.bague, PORCELAINE, 0, Y, -.392, null, [1, 1, 1.5]);
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, q = new T.Quaternion().setFromAxisAngle(V(0, 0, 1), a); poser(new RoundedBoxGeometry(.03, .034, .042, seg(4, 1), .008), mix(P.bague, '#ffffff', .1), PORCELAINE, Math.cos(a) * .088, Y + Math.sin(a) * .088, -.394, q); }
  // aileron dorsal, nageoires pectorales, taches blanches et yeux
  nageoire([[-.052, -.012], [-.022, .03], [-.018, .07], [-.036, .092], [.01, .078], [.045, .034], [.066, -.012], [-.052, -.012]].map(([x, y]) => [x, y]), .017, P.a, PORCELAINE, 0, .108, -.225);
  for (const s of [-1, 1]) {
    boule(1, P.a, PORCELAINE, s * .118, -.128, -.205, [.017, .062, .036], [.75, 0, s * .5], 22);
    const colle = (z, a, e) => peau(z, s > 0 ? a : Math.PI - a, e), o = colle(-.262, .62, -.004), nr = (z, a) => { const c = colle(z, a, 0), d = colle(z, a, .02).sub(c).normalize(); const X = UP.clone().cross(d).normalize(); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, d.clone().cross(X), d)); }; // X le long du flanc
    poser(new T.SphereGeometry(1, seg(24), seg(14)), P.ventre, PORCELAINE, o.x, o.y, o.z, nr(-.262, .62).multiply(new T.Quaternion().setFromAxisAngle(V(0, 0, 1), s * .24)), [.06, .03, .009]);
    const e = colle(-.322, .56, -.001), q = nr(-.322, .56), at = (x, y, z) => V(x, y, z).applyQuaternion(q).add(e);
    poser(new T.SphereGeometry(1, seg(24), seg(14)), P.oeil, PORCELAINE, e.x, e.y, e.z, q, [.032, .037, .013]);
    { const p = at(0, .003, .004); poser(new T.SphereGeometry(1, seg(22), seg(12)), '#0b1030', PORCELAINE, p.x, p.y, p.z, q, [.0275, .031, .0125]); }
    { const p = at(s * .006, .013, .0135); poser(new T.SphereGeometry(1, seg(12), seg(8)), '#ffffff', LUEUR, p.x, p.y, p.z, q, [.0095, .0115, .004]); }
    { const p = at(s * -.009, -.011, .0138); poser(new T.SphereGeometry(1, seg(10), seg(7)), P.vif, LUEUR, p.x, p.y, p.z, q, [.006, .007, .003]); }
    // manomètre : disque turquoise, bague orange, cadran nuit, sept segments
    const gx = s * .108, gy = -.022, gz = -.132, r = .056, Q = new T.Quaternion().setFromAxisAngle(UP, s * Math.PI / 2), f = (g, c, fi, h) => { g.applyQuaternion(Q); poser(g, c, fi, gx + s * h, gy, gz); };
    f(new T.CylinderGeometry(r * 1.2, r * 1.26, .04, seg(40)).rotateX(Math.PI / 2), P.vif, PORCELAINE, -.012);
    f(new T.TorusGeometry(r * .95, r * .19, seg(10, 4), seg(44)), P.bague, PORCELAINE, .011);
    f(new T.CircleGeometry(r * .92, seg(36)), P.b, PORCELAINE, .013);
    for (let i = 0; i < 7; i++) f(new T.RingGeometry(r * .44, r * .76, seg(5, 2), 1, Math.PI * (1.12 - (i + 1) * .165) + .03, Math.PI * .165 - .06), mix(P.arc, P.bague, i / 6), LUEUR, .0142);
  }
  // cerclages turquoise, bride et son bouton, cuve et capot arrière
  for (const [z, r, l] of [[-.064, .096, .026], [.074, .096, .024]]) { poser(new T.CylinderGeometry(r, r, l, seg(44)), P.vif, PORCELAINE, 0, .015, z, [Math.PI / 2, 0, 0]); for (const k of [-1, 1]) anneau(r - .003, .006, P.vif, PORCELAINE, 0, .015, z + k * l * .5); }
  poser(new RoundedBoxGeometry(.1, .044, .066, seg(5, 2), .014), P.vif, PORCELAINE, 0, .112, -.074);
  for (const s of [-1, 1]) { poser(new RoundedBoxGeometry(.03, .062, .062, seg(5, 2), .012), P.vif, PORCELAINE, s * .072, .086, -.074, [0, 0, s * -.5]); boule(.0145, P.metal, PORCELAINE, s * .087, .094, -.074, [.7, 1, 1], [0, 0, s * .5]); }
  poser(new RoundedBoxGeometry(.075, .024, .15, seg(4, 1), .01), P.vif, PORCELAINE, 0, -.082, .006); // berceau sous la cuve
  nappe((u, v) => { const a = -v * Math.PI * 2, k = Math.cos(u * Math.PI * .5) ** .55; return [Math.cos(a) * .0935 * k, .015 + Math.sin(a) * .0935 * k, .084 + .083 * Math.sin(u * Math.PI * .5)]; }, 18, 40, (p) => mix(P.a, P.b, (p.z - .08) * 5), PORCELAINE, true);
  poser(new T.CylinderGeometry(.031, .035, .03, seg(28)), P.vif, PORCELAINE, 0, .015, .176, [Math.PI / 2, 0, 0]); anneau(.0275, .0065, P.vif, PORCELAINE, 0, .015, .19);
  // anse et ses trois bourrelets
  tube([[0, .118, -.088], [0, .15, -.088], [0, .186, -.068], [0, .197, -.03], [0, .197, .02], [0, .19, .062], [0, .16, .088], [0, .1, .1]], .0195, P.a, PORCELAINE, 60, 14);
  for (let i = 0; i < 3; i++) poser(new T.CapsuleGeometry(.0262, .012, seg(6, 3), seg(20)), P.vif, GOMME, 0, .197, -.034 + i * .032, [Math.PI / 2, 0, 0], [1, 1, 1]);
  poser(new T.SphereGeometry(.03, seg(18), seg(12)), P.a, PORCELAINE, 0, .1, .1, null, [1, .8, 1]);
  // poignée marine à joues blanches, détente turquoise
  poser(new RoundedBoxGeometry(.05, .145, .066, seg(6, 2), .02), P.gomme, GOMME, 0, -.142, .028, [-.24, 0, 0]);
  poser(new RoundedBoxGeometry(.056, .125, .036, seg(6, 2), .015), P.ventre, PORCELAINE, 0, -.138, .012, [-.24, 0, 0]);
  poser(new RoundedBoxGeometry(.046, .026, .11, seg(5, 2), .012), P.ventre, PORCELAINE, 0, -.09, -.03);
  tube([[0, -.094, -.052], [0, -.12, -.046], [0, -.138, -.056]], .0125, P.vif, PORCELAINE, 16, 10);
  // embout du tuyau, sous le ventre
  poser(new T.CylinderGeometry(.031, .025, .03, seg(26)), P.vif, PORCELAINE, 0, -.138, -.135); poser(new T.CylinderGeometry(.02, .02, .03, seg(20)), P.b, GOMME, 0, -.156, -.135);
  anneau(.0245, .006, P.bague, PORCELAINE, 0, -.152, -.135, [Math.PI / 2, 0, 0]);
  // six canons sur leur moyeu : le barillet tourne
  courant = 'Barillet';
  for (let i = 0; i < 6; i++) {
    const a = (i + .5) / 6 * Math.PI * 2, x = Math.cos(a) * .0485, y = Y + Math.sin(a) * .0485;
    nappe((u, v) => { const k = [[.0205, -.3], [.0205, -.455], [.0225, -.463], [.0235, -.474], [.0215, -.483], [.0165, -.484], [.0135, -.478], [.0125, -.44]], q = u * 7, j = Math.min(6, q | 0), w = q - j, r = k[j][0] + (k[j + 1][0] - k[j][0]) * w, z = k[j][1] + (k[j + 1][1] - k[j][1]) * w, b = v * Math.PI * 2; return [x + Math.cos(b) * r, y + Math.sin(b) * r, z]; }, 7, 20, (p) => p.z > -.476 && Math.hypot(p.x - x, p.y - y) < .0145 ? '#0a2b3f' : P.vif, PORCELAINE, true);
    poser(new T.CircleGeometry(.0128, seg(16)), '#06182a', GOMME, x, y, -.445, [0, Math.PI, 0]);
  }
  poser(new T.CylinderGeometry(.07, .074, .03, seg(36)), P.b, GOMME, 0, Y, -.318, [Math.PI / 2, 0, 0]); boule(.022, P.bague, PORCELAINE, 0, Y, -.41, [1, 1, 1.4], null, 18); tige([0, Y, -.31], [0, Y, -.41], .016, .016, P.b, GOMME);
  // aiguilles : elles montent avec la charge
  for (const [nom, s] of [['AiguilleD', 1], ['AiguilleG', -1]]) { courant = nom; const x = s * .1245; poser(new T.ConeGeometry(.0085, .04, seg(10)), P.metal, PORCELAINE, x, -.022 + .015, -.132, null, [.45, 1, 1]); boule(.0098, P.metal, PORCELAINE, x, -.022, -.132, [.5, 1, 1], null, 12); }
  const marks = { GripRear: { pos: V(0, -.135, .024), axe: [0, .97, -.24], rayon: .042 }, GripFront: { pos: V(-.035, -.13, -.262), axe: [.2, .1, .97], rayon: .036 }, Reservoir: { pos: V(0, .015, .005), rayon: .086, longueur: .29, couleur: P.eau }, Muzzle: { pos: V(0, Y, -.49) }, Embout: { pos: V(0, -.17, -.135) } };
  return { marks, pivots: { Barillet: [0, Y, -.39], AiguilleD: [.1245, -.022, -.132], AiguilleG: [-.1245, -.022, -.132] } };
}

export const POISSONS = {
  11: { id: 'marteau', nom: 'Marteau', faire: marteau, finis: MARTEAU }, 12: { id: 'huitre', nom: 'Huître', faire: huitre, finis: HUITRE },
  13: { id: 'meduse', nom: 'Méduse', faire: meduse, finis: MEDUSE }, 14: { id: 'nautile', nom: 'Nautile', faire: nautile, finis: NAUTILE, taille: 1.25 },
  15: { id: 'orque', nom: 'Orque Turbo', faire: orque, finis: ORQUE },
};
export const FINITIONS = Object.fromEntries(Object.entries(POISSONS).map(([t, p]) => [t, p.finis.map((f) => f.nom)]));

const prets = new Map();
/** Même forme qu'un modèle Blender préparé : { pieces: {nom: {geo, pivot}}, marks, fused }. */
export function kitPoisson(type, skin = 0, loin = false) {
  const cle = type + '-' + skin + loin;
  finesse = loin ? .42 : 1;
  if (prets.has(cle)) return prets.get(cle);
  lots = {}; courant = 'Corps';
  const { marks, pivots, coquille, brins } = POISSONS[type].faire(skin), pieces = {};
  const { taille = 1 } = POISSONS[type];
  for (const m of Object.values(marks)) { m.pos.multiplyScalar(taille); if (m.rayon) m.rayon *= taille; if (m.longueur) m.longueur *= taille; }
  if (coquille) Object.assign(coquille, { hub: coquille.hub.map((v) => v * taille), taille });
  for (const [nom, liste] of Object.entries(lots)) {
    const pivot = (pivots[nom] || [0, 0, 0]).map((v) => v * taille), geo = mergeGeometries(liste).scale(taille, taille, taille).translate(-pivot[0], -pivot[1], -pivot[2]);
    pieces[nom] = { geo, pivot };
  }
  const k = { pieces, marks, coquille, brins };
  prets.set(cle, k);
  return k;
}

/** Mouvements des pièces : poche et brins, ombrelle, cloche et onde. `s` garde l'état de l'arme. */
export function animerPoisson(type, parts, s, dt, t, charge, kick) {
  if (type === 12) { // Huître : la poche recule avec la tension ; au lâcher les brins claquent et la perle a disparu
    const parti = s.vide = kick > .55 ? 1 : Math.max(0, (s.vide || 0) - dt * 1.7), tire = charge * charge * (3 - 2 * charge), [x, y, z] = FRONDE.repos;
    parts.Brins.userData.tendre(tire, parti > .45 ? (parti - .45) * 1.8 : 0, t);
    parts.Perle.position.set(x, y - tire * .02, z + tire * .2); parts.Boucle.position.copy(parts.Perle.position);
    parts.Boucle.visible = parti < .45; parts.Perle.scale.setScalar(Math.max(.001, 1 - Math.min(1, parti * 2.2)));
  }
  else if (type === 13) {
    // L'ombrelle respire, se contracte au départ ; la cloche s'évase pour laisser passer la méduse.
    const r = .018 * Math.sin(t * 2.6), k = Math.min(1, kick);
    parts.GeleeOmbrelle.scale.set(1 + r - .1 * k, 1 - r * 1.4 + .16 * k, 1 + r * .5 - .05 * k); parts.Lisere.scale.copy(parts.GeleeOmbrelle.scale);
    parts.GeleeCloche.scale.set(1 + .13 * k, 1 + .13 * k, 1 - .1 * k); parts.Ourlet.scale.copy(parts.GeleeCloche.scale);
  } else if (type === 14) { // l'eau baisse avec la pression, et bascule vers le bec quand on lance
    const n = s.niveau ?? 1, o = parts.Onde; o.position.y = o.userData.pivot[1] - .045 * (1 - n) - .02 * Math.min(1, kick);
    o.rotation.set(.05 * Math.sin(t * 3.1) + .35 * Math.min(1, kick), 0, .06 * Math.sin(t * 2.3)); o.scale.set(1 - .12 * (1 - n), 1, 1 - .12 * (1 - n));
  } else if (type === 15) { // Orque : le barillet s'emballe avec la charge, les aiguilles la mesurent
    s.tours = (s.tours || 0) + ((kick > .05 ? 34 : charge * 15) - (s.tours || 0)) * Math.min(1, dt * 7);
    parts.Barillet.rotation.z += s.tours * dt; parts.Barillet.position.z = parts.Barillet.userData.pivot[2] + .006 * Math.min(1, kick);
    s.aig = (s.aig || 0) + (charge - (s.aig || 0)) * Math.min(1, dt * 18);
    const a = 1.95 - 3.75 * s.aig + .03 * Math.sin(t * 50) * Math.min(1, s.tours * .05); parts.AiguilleD.rotation.x = -a; parts.AiguilleG.rotation.x = -a;
  }
}
