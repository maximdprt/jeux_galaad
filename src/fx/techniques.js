// Signature visuelle de chaque technique E, d'après les planches de Maxim (A tornade, B météore, C tunnel,
// D déferlante). (E, s) avec s = { ou() position suivie, p départ, dir, c couleur de l'eau, phase, sol, but sortie du tunnel }.
import * as THREE from 'three';
import { BLANC } from './encre.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rnd = Math.random, TAU = Math.PI * 2;
const sortie = (k) => 1 - (1 - k) ** 3;

/** Spirale d'eau à plat, qui tourne et s'ouvre (planche C, images 01 et 03). */
function vortex(E, q, c, duree, r = 1.45, attente = 0) {
  E.suite(duree, (t, dt, k) => {
    const g = sortie(Math.min(1, t * 5)) * (1 - Math.max(0, k - .8) * 5), w = E.fx.water; if (g <= .02) return;
    for (let b = 0; b < 5; b++) for (let i = 0; i < 9; i++) {
      const u = (i + .5) / 9, R = r * (1 - u * .92) * g, a = b * TAU / 5 + u * 4.2 + t * 11, d = 1 + u * 4.2 * .25;
      w.bead.put(q.x + Math.cos(a) * R, q.y + .05 + .03 * (1 - u), q.z + Math.sin(a) * R, -Math.sin(a) * d, 0, Math.cos(a) * d, .1 * (1 - u * .5) * g, .045, .24 * (1 - u * .6) + .05, ...(b % 2 ? c : BLANC), 1);
    }
    for (let i = 0; i < 2; i++) w.ring.put(q.x, q.y + .06, q.z, 0, 1, 0, r * (1.02 + i * .14) * g, r * (1.02 + i * .14) * g, r * g, ...(i ? c : BLANC), 1, 0, .3, t * (i ? -5 : 5));
    if (rnd() < dt * 40) { const a = rnd() * TAU; E.goutte(q.x + Math.cos(a) * r, q.y + .1, q.z + Math.sin(a) * r, -Math.sin(a) * 3, 2, Math.cos(a) * 3, .35, .06, 11, rnd() < .4 ? BLANC : c); }
  }, attente);
}

export const TECHNIQUES = {
  /** Demi-tour : un mur d'eau en croissant se lève à l'extérieur du virage. */
  demitour(E, { p, dir, c, sol }) {
    const a0 = Math.atan2(dir.z, dir.x);
    for (let i = 0; i < 15; i++) E.apres(i * .011, () => { const a = a0 - 1.5 + i * .21, k = Math.sin((i + 1) / 16 * Math.PI); E.jet(V(p.x + Math.cos(a) * 1.05, sol + .05, p.z + Math.sin(a) * 1.05), Math.cos(a) * 2.6, 3 + 4.4 * k, Math.sin(a) * 2.6, .1 + .07 * k, 1, i % 4 === 3 ? BLANC : c, sol, 17, .04); });
    E.couronne(V(p.x, sol + .02, p.z), .6, 1.7, .55, .3, c);
  },
  /** Tornade : l'eau s'enroule à ses pieds, se lève en corolle autour de lui, puis part en onde circulaire. */
  tornade(E, { ou, c, sol }) {
    E.suite(.52, (t, dt, k) => {
      const p = ou(), w = E.fx.water, m = sortie(Math.min(1, t * 4.5)), r = .85 + .65 * m, h = .25 + 1.35 * m;
      w.crown.put(p.x, sol + .02, p.z, 0, 1, 0, r, r, h, ...c, 1, 0, 1, t * 15); w.crown.put(p.x, sol + .02, p.z, 0, 1, 0, r * .9, r * .9, h * .8, ...BLANC, 1, 0, 1, -t * 11 + 1);
      for (let i = 0; i < 3; i++) { const y = sol + .16 + i * .3 * m, a = t * 6 + i * 2; w.ring.put(p.x, y, p.z, .07 * Math.cos(a), 1, .07 * Math.sin(a), r * (1.02 + .06 * i), r * (1.02 + .06 * i), r, ...(i === 1 ? c : BLANC), 1, 0, .5, t * 20); }
      for (let i = 0; i < 3; i++) { const a = rnd() * TAU; E.goutte(p.x + Math.cos(a) * r, sol + h * rnd(), p.z + Math.sin(a) * r, Math.cos(a) * 2 - Math.sin(a) * 6, 2 + rnd() * 2, Math.sin(a) * 2 + Math.cos(a) * 6, .35, .05 + rnd() * .05, 12, rnd() < .4 ? BLANC : c); }
    });
    E.apres(.5, () => { const p = ou(); for (let i = 0; i < 4; i++) E.anneau(V(p.x, sol + .06, p.z), 1.3, 3.1 + i * .22, .42, i % 2 ? c : BLANC, UP, i * .05); E.couronne(V(p.x, sol + .02, p.z), 1.4, 3.1, .55, .4, c); E.gerbe(V(p.x, sol + .2, p.z), 12, 7.4, 2.6, .1, .9, c, sol, { long: .035 }); });
  },
  /** Déferlante : l'eau recule vers lui, puis il la pousse. La crête elle-même est dessinée par FX.crests. */
  vague(E, { p, dir, c, sol }) {
    for (let i = 0; i < 22; i++) { const k = i / 21 - .5, av = 1.8 + rnd() * 1.2; E.goutte(p.x + dir.x * av - dir.z * k * 4.2, sol + .12, p.z + dir.z * av + dir.x * k * 4.2, -dir.x * 7, .6, -dir.z * 7, .22, .1, 2, i % 3 ? c : BLANC); }
    E.apres(.1, () => { E.couronne(V(p.x, sol + .02, p.z), .7, 1.9, .9, .35, c); for (let i = 0; i < 11; i++) { const k = i / 10 - .5; E.jet(V(p.x - dir.z * k * 3.8, sol + .1, p.z + dir.x * k * 3.8), dir.x * 6.5, 4.8 - Math.abs(k) * 4, dir.z * 6.5, .12, 1, i % 3 === 1 ? BLANC : c, sol, 17, .045); } });
  },
  /** Tunnel : deux tourbillons, un par bouche ; il jaillit de l'autre côté sur une colonne d'eau. */
  tunnel(E, { p, but, c, sol }) {
    vortex(E, V(p.x, sol, p.z), c, .75);
    if (!but) return;
    const s = V(but.x, but.y, but.z); vortex(E, s, c, 1.15);
    E.apres(.4, () => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; E.jet(V(s.x + Math.cos(a) * .3, s.y + .05, s.z + Math.sin(a) * .3), Math.cos(a) * 1.3, 6.2, Math.sin(a) * 1.3, .15, 1.1, i % 3 ? c : BLANC, s.y, 18, .05); } E.anneau(V(s.x, s.y + .05, s.z), .4, 2, .4, BLANC); });
  },
  /** Météore : salto avant au sommet, cercle d'alerte doré, puis une vague circulaire à l'impact. */
  meteore(E, { ou, p, c, phase, sol }) {
    if (!phase) {
      E.suite(.3, (t, dt, k) => { const q = ou(), w = E.fx.water; for (let i = 0; i < 9; i++) { const a = i / 9 * 4.4 - k * TAU * 1.05; w.bead.put(q.x, q.y + Math.sin(a) * .85, q.z + Math.cos(a) * .85, 0, Math.cos(a), -Math.sin(a), .07 * (1 - i / 11), .07 * (1 - i / 11), .22, ...(i % 3 ? c : BLANC), 1); } });
      E.suite(.6, (t) => { const q = ou(); if (t < .26 || q.y - sol < .9) return; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t * 9; E.fx.water.bead.put(q.x + Math.cos(a) * .55, q.y + .6, q.z + Math.sin(a) * .55, Math.cos(a) * .3, .95, Math.sin(a) * .3, .07, .07, 1, ...(i % 2 ? BLANC : c), 1); } });
      return;
    }
    const q = V(p.x, sol, p.z);
    E.etoile(V(q.x, sol + .3, q.z), 1.3);
    E.couronne(V(q.x, sol + .02, q.z), .7, 3, 1.9, .55, c); E.couronne(V(q.x, sol + .02, q.z), .5, 2.5, 1.5, .5, BLANC, .05); E.gerbe(V(q.x, sol + .2, q.z), 16, 6.8, 6.6, .14, 1.4, c, sol, { g: 18 });
    for (let i = 0; i < 4; i++) E.anneau(V(q.x, sol + .05, q.z), .6, 3 + i * .3, .5, i % 2 ? c : BLANC, UP, i * .06);
  },
  /** Rebond : la bulle éclate en ressort d'anneaux sous ses pieds. */
  rebond(E, { p, c, phase, sol }) {
    if (!phase) { E.anneau(V(p.x, sol + .05, p.z), 1.7, .5, .3, c); return; }
    E.boule(V(p.x, sol + .4, p.z), { r0: .8, r1: 1.6, vie: .26, c, trou: [.3, 1.1], plat: .6 });
    for (let i = 0; i < 5; i++) E.anneau(V(p.x, sol + .15 + i * .5, p.z), .35, 1.35 - i * .16, .38, i % 2 ? BLANC : c, UP, i * .05);
    E.gerbe(V(p.x, sol + .1, p.z), 9, 3.8, 5, .12, 1, c, sol);
  },
  /** Propulsion : anneaux de pression éjectés l'un après l'autre. */
  propulsion(E, { ou, dir, c, sol }) {
    E.etoile(ou(), .6, c);
    for (let i = 0; i < 7; i++) E.apres(i * .085, () => { const q = ou(), d = V(-dir.x, -.55, -dir.z).normalize(); E.fx._burst(0, q.addScaledVector(d, .5), d, .4, .15, .85, 0, i % 2 ? BLANC : c, 1, 5); });
    E.anneau(V(ou().x, sol + .05, ou().z), .3, 1.6, .4, c);
  },
  /** Ventouses : chaque bras claque au plafond et y laisse son empreinte. */
  ventouses(E, { ou, c }) {
    const q = ou();
    for (let i = 0; i < 8; i++) E.apres(.03 + i * .035, () => { const a = i / 8 * TAU, w = V(q.x + Math.cos(a) * .7, q.y + .62, q.z + Math.sin(a) * .7); E.anneau(w, .3, .1, .16, BLANC); E.anneau(w, .1, .34, .3, c, UP, .1); for (let j = 0; j < 3; j++) E.goutte(w.x, w.y - .05, w.z, (rnd() - .5) * 2, -.5, (rnd() - .5) * 2, .5, .05, 12, c); });
  },
};
export { vortex };
