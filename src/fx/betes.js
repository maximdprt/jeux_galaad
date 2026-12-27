// Bestiaire d'eau : chaque capacité fait surgir l'animal de son arme, modelé en gouttes (Water) et en tubes (Arche).
// Tout est dessiné dans un repère porté par la bête : devant `d`, droite, dessus.
import * as THREE from 'three';
import { BLANC } from './encre.js';
import { Batch } from './water.js';

const TAU = Math.PI * 2, NUIT = [.02, .03, .09], NACRE = [1, .93, .97];
const D = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3(), O = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const _v = new THREE.Vector3();
let W = null, K = 1;

/** Pose le repère : `p` centre, `d` cap, `k` taille en mètres. */
function repere(w, p, d, k) {
  W = w; K = k; O.copy(p); D.copy(d).normalize();
  R.crossVectors(D, Math.abs(D.y) > .97 ? X : Y).normalize(); U.crossVectors(R, D);
}
const sur = (f, r, u, out = _v) => out.copy(O).addScaledVector(D, f * K).addScaledVector(R, r * K).addScaledVector(U, u * K);
/** Un volume : position (avant, droite, dessus), axe long, demi-tailles (largeur, épaisseur, longueur). */
function vol(f, r, u, af, ar, au, l, e, long, c) {
  const p = sur(f, r, u), n = Math.hypot(af, ar, au) || 1;
  const x = (D.x * af + R.x * ar + U.x * au) / n, y = (D.y * af + R.y * ar + U.y * au) / n, z = (D.z * af + R.z * ar + U.z * au) / n;
  W.bete.put(p.x, p.y, p.z, x, y, z, l * K, e * K, long * K, c[0], c[1], c[2], 1);
}
function oeil(f, r, u, t) { for (const s of [-1, 1]) { vol(f, r * s, u, 0, s, 0, t, t, t * .7, BLANC); vol(f + t * .25, (r + t * .55) * s, u, 0, s, 0, t * .6, t * .6, t * .35, NUIT); } }

/** Dauphin en plein saut ; `t` fait onduler la queue. */
export function dauphin(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const q = Math.sin(t * 16) * .12;
  vol(0, 0, 0, 1, 0, 0, .25, .27, .55, c); vol(.1, 0, -.1, 1, 0, 0, .19, .19, .42, BLANC); vol(-.5, 0, q * .5, 1, 0, -q, .13, .13, .34, c);
  vol(.42, 0, .02, 1, 0, 0, .2, .2, .22, c); vol(.7, 0, -.05, 1, 0, 0, .07, .06, .2, c);
  vol(-.08, 0, .32, -.7, 0, 1, .16, .035, .2, c);
  for (const s of [-1, 1]) { vol(-.86, .16 * s, q, -.6, s, 0, .1, .03, .2, c); vol(.14, .28 * s, -.16, -.6, s, -.5, .09, .03, .2, c); }
  oeil(.44, .17, .06, .055);
}

/** Espadon : rostre, voile dressée, queue en croissant. */
export function espadon(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const q = Math.sin(t * 20) * .1;
  vol(0, 0, 0, 1, 0, 0, .15, .21, .62, c); vol(.08, 0, -.09, 1, 0, 0, .11, .13, .5, BLANC); vol(-.58, q * .4, 0, 1, -q, 0, .07, .1, .3, c);
  const n = sur(1.12, 0, .02, new THREE.Vector3()); W.lance.put(n.x, n.y, n.z, D.x, D.y, D.z, .055 * K, .055 * K, .85 * K, ...BLANC, 1);
  for (let i = 0; i < 5; i++) vol(.32 - i * .16, 0, .26 + .1 * Math.sin(i * .8 + .6), -.35, 0, 1, .075, .02, .24 - i * .02, i % 2 ? c : BLANC);
  for (const s of [-1, 1]) { vol(-.92, q, .17 * s, -.7, 0, s, .07, .03, .24, c); vol(.18, .16 * s, -.08, -.8, s, -.3, .06, .02, .2, c); }
  oeil(.46, .12, .05, .05);
}

/** Requin-marteau : la tête en T, l'aileron, la gueule. */
export function marteau(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const q = Math.sin(t * 22) * .16;
  vol(0, 0, 0, 1, 0, 0, .27, .25, .6, c); vol(.02, 0, -.11, 1, 0, 0, .21, .17, .5, BLANC); vol(-.56, q * .5, 0, 1, -q, 0, .12, .13, .34, c);
  vol(.56, 0, .03, 0, 1, 0, .15, .075, .56, c); vol(.52, 0, -.06, 0, 1, 0, .08, .05, .34, BLANC);
  for (const s of [-1, 1]) { vol(.6, .54 * s, .04, 0, s, 0, .1, .1, .07, BLANC); vol(.63, .59 * s, .04, 0, s, 0, .055, .055, .04, NUIT); vol(.16, .32 * s, -.1, -.6, s, -.25, .12, .03, .28, c); }
  vol(-.02, 0, .36, -.6, 0, 1, .17, .035, .27, c); vol(-.92, q, .2, -.7, 0, 1, .1, .03, .27, c); vol(-.88, q, -.12, -.8, 0, -1, .08, .03, .16, c);
}

/** Orque : dos couleur d'équipe, ventre et tache d'œil blancs, grand aileron. */
export function orque(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const q = Math.sin(t * 15) * .13;
  vol(0, 0, 0, 1, 0, 0, .31, .31, .62, c); vol(.08, 0, -.13, 1, 0, 0, .24, .21, .5, BLANC); vol(-.56, 0, q * .5, 1, 0, -q, .15, .15, .36, c); vol(.46, 0, .02, 1, 0, 0, .25, .23, .27, c);
  vol(-.04, 0, .44, -.45, 0, 1, .17, .035, .32, c);
  for (const s of [-1, 1]) { vol(.36, .235 * s, .1, 1, 0, -.25, .035, .055, .14, BLANC); vol(.54, .2 * s, .04, 0, s, 0, .045, .045, .03, NUIT); vol(-.96, .18 * s, q, -.5, s, 0, .12, .035, .24, c); vol(.14, .34 * s, -.17, -.4, s, -.5, .12, .035, .22, c); }
}

/** Fugu : petite boule tranquille qui gonfle (`g` 0..1) et sort ses piquants. */
export function fugu(fx, p, d, k, c, t, g, flash) {
  repere(fx.water, p, d, k * (1 + g * .75)); const corps = flash ? BLANC : c, q = Math.sin(t * 30) * .25;
  vol(0, 0, .03, 1, 0, 0, .5, .48, .52, corps); vol(.06, 0, -.16, 1, 0, 0, .43, .36, .44, BLANC);
  for (let i = 0; i < 22; i++) { // piquants, en spirale tout autour
    const y = 1 - 2 * (i + .5) / 22, r = Math.sqrt(1 - y * y), a = i * 2.39996, f = Math.cos(a) * r, s = Math.sin(a) * r, l = .1 + .24 * g, o = sur(f * (.5 + l * .4), s * (.48 + l * .4), y * (.46 + l * .4));
    W.lance.put(o.x, o.y, o.z, D.x * f + R.x * s + U.x * y, D.y * f + R.y * s + U.y * y, D.z * f + R.z * s + U.z * y, .045 * K, .045 * K, l * K, ...(i % 3 ? [1, .82, .25] : BLANC), 1);
  }
  for (const s of [-1, 1]) vol(-.05, .55 * s, 0, -.6, s, .3 * Math.sin(t * 26), .13, .03, .16, c);
  vol(-.62, q * .4, 0, 1, -q, 0, .03, .15, .17, c); vol(.52, 0, -.03, 1, 0, 0, .1, .07, .06, [1, .45, .5]);
  oeil(.34, .3, .2, .12);
}

/** Hippocampe : cou en S (tube), museau, crinière de gouttes. */
export function hippocampe(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const b = Math.sin(t * 9) * .06, pts = [];
  for (let i = 0; i <= 7; i++) { const u = i / 7, o = sur(-.02 - .34 * Math.sin(u * 3.1) + .1 * u, 0, .62 - u * 1.35); pts.push([o.x, o.y, o.z, K * (.13 + .1 * Math.sin(Math.min(1, u * 1.5) * 3.1) - .06 * u)]); }
  fx.arche.trace(pts, c, 3 + t);
  vol(.1, 0, .72 + b, 1, 0, -.25, .15, .17, .2, c); vol(.36, 0, .62 + b, 1, 0, -.3, .065, .065, .2, c); vol(.55, 0, .56 + b, 1, 0, -.3, .085, .085, .05, BLANC);
  for (let i = 0; i < 6; i++) { const u = i / 5; vol(-.12 - .3 * Math.sin(u * 2.6), 0, .92 - u * .8 + b, -1, 0, .7 - u * .5, .035, .035, .15 - .04 * u, i % 2 ? BLANC : c); }
  for (const s of [-1, 1]) vol(-.2, .2 * s, .1, -.4, s, .3 + .3 * Math.sin(t * 24), .12, .025, .17, BLANC);
  oeil(.16, .13, .78 + b, .055);
}

/** Tête de murène au bout du jet : gueule ouverte, crocs, crête. */
export function murene(fx, p, d, k, c, t) {
  repere(fx.water, p, d, k); const g = .5 + .12 * Math.sin(t * 30);
  vol(-.1, 0, 0, 1, 0, 0, .42, .42, .46, c); vol(.4, 0, .19, 1, 0, g * .45, .3, .13, .46, c); vol(.36, 0, -.2, 1, 0, -g * .6, .26, .1, .4, c); vol(.2, 0, -.01, 1, 0, 0, .25, .12, .26, [.45, .04, .12]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const o = sur(.72 - i * .2, .17 * s, .2 - i * .03); W.lance.put(o.x, o.y, o.z, -U.x, -U.y, -U.z, .035 * K, .035 * K, .13 * K, ...BLANC, 1); }
  for (let i = 0; i < 5; i++) vol(-.05 - i * .26, 0, .46 - i * .02, -1, 0, 1, .1, .025, .24, i % 2 ? c : BLANC);
  oeil(.24, .29, .3, .1);
}

/**
 * Grande huître posée au sol : `ouvre` 0..1 lève la valve du dessus autour de sa charnière. Nacre dedans, côtes à la
 * couleur de l'équipe dehors. `d` : de la charnière vers la bouche.
 */
export function huitre(fx, p, d, k, c, t, ouvre) {
  repere(fx.water, p, d, k); D.y = 0; D.normalize(); U.copy(Y); R.crossVectors(D, U);
  const e0 = Batch.eye, dedans = e0 && Math.hypot(p.x - e0.x, p.z - e0.z) < 1.9; // on est dedans : on garde la vue libre
  const angle = ouvre * 1.95, ca = Math.cos(angle), sa = Math.sin(angle);
  for (const haut of dedans ? [false] : [false, true]) for (let i = 0; i < 11; i++) {
    const a = (i / 10 - .5) * 2.3, long = 1.02 + .3 * Math.cos(a * .9) + .05 * (i % 2), f = Math.cos(a), s = Math.sin(a), creux = .14 * Math.cos(a);
    const m = long * .5, F = -.62 + (haut ? f * m * ca - creux * sa : f * m), H = haut ? f * m * sa + creux * ca + .03 : .02;
    vol(F, s * m, H, haut ? f * ca : f, s, haut ? f * sa : 0, .125, .045, m, i % 2 ? c : NACRE);
    const e = long * .98; if (!dedans) vol(-.62 + (haut ? f * e * ca : f * e), s * e, haut ? f * e * sa + .05 : .05, 0, 0, 1, .1, .1, .07, BLANC); // bord festonné
  }
  vol(-.66, 0, .06, 0, 1, 0, .12, .1, .3, c);
  if (ouvre > .3 && !dedans) for (let i = 0; i < 3; i++) { const q = t * 5 + i * TAU / 3; vol(.08 + Math.cos(q) * .34, Math.sin(q) * .34, .1 + .1 * Math.sin(t * 7 + i), 0, 0, 1, .07, .07, .07, NACRE); } // perles
}
