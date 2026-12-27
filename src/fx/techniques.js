// Signature visuelle de chaque technique E, d'après les planches de Maxim (A tornade, B météore, C tunnel,
// D déferlante) et les prises Match. (E, s) avec s = { ou() position suivie, p départ, dir, c couleur de l'eau, phase, sol, but sortie du tunnel, qui pilote }.
import * as THREE from 'three';
import { BLANC } from './encre.js';
import { NAPPE } from './eau.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rnd = Math.random, TAU = Math.PI * 2;
const AVANT = V(0, 0, -1);
const sortie = (k) => 1 - (1 - k) ** 3;

/** Couronne basse d'un seul tenant qui s'ouvre jusqu'à `r` mètres. */
function couronne(E, q, r, h, duree, c, attente = 0) { E.suite(duree, (t, dt, k) => E.fx.eau.nappe(NAPPE.COURONNE, q, AVANT, k, r, h, c, .97 * Math.min(1, (1 - k) * 4)), attente); }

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
  /** Tornade : trois nappes basses s'enroulent autour de lui pendant que le bord s'étale jusqu'à 3 m. Le souffle part au même instant. */
  tornade(E, { ou, c, sol, qui }) {
    const moi = !!qui?.isLocal, p = V(), eau = E.fx.eau;
    E.suite(.62, (t, dt, k) => {
      if (qui && qui.alive === false) return;
      p.copy(ou()).setY(sol); const fin = Math.min(1, (1 - k) * 3.5);
      eau.nappe(NAPPE.COURONNE, p, AVANT, k, 3, moi ? .42 : .7, c, .95 * fin);
      for (let j = 0; j < 3; j++) eau.nappe(NAPPE.HELICE, p, AVANT, Math.min(1, t / .5), 1.9, moi ? .5 : 1.25, c, .92 * Math.min(1, t * 14) * Math.min(1, Math.max(0, .5 - t) * 8), j * TAU / 3);
      if (rnd() < dt * 26) { const a = rnd() * TAU, r = 1.1 + 1.7 * k; E.goutte(p.x + Math.cos(a) * r, sol + .2, p.z + Math.sin(a) * r, Math.cos(a) * 2.4 - Math.sin(a) * 3, 1.6 + rnd(), Math.sin(a) * 2.4 + Math.cos(a) * 3, .32, .035 + rnd() * .035, 17, rnd() < .4 ? BLANC : c); }
    });
  },
  /** Déferlante : la vague entière est dessinée par FX.crests, qui suit celle du jeu. Ici, juste l'eau qui se ramasse à ses pieds. */
  vague(E, { p, c, sol, qui }) { if (!qui?.isLocal) couronne(E, V(p.x, sol, p.z), 1.1, .3, .3, c); },
  /** Tunnel : pour lui, des nappes tournent autour de l'axe entrée-sortie et laissent voir la sortie. De loin, deux remous. */
  tunnel(E, { p, but, c, phase, sol, qui }) {
    if (phase) { couronne(E, V(p.x, sol, p.z), 1.6, qui?.isLocal ? .34 : .6, .5, c); return; }
    if (!but) { vortex(E, V(p.x, sol, p.z), c, .6, 1.1); return; }
    const s = but.clone(), moi = !!qui?.isLocal && !!qui.updateEye;
    if (!moi) { vortex(E, V(p.x, sol, p.z), c, .55, .95); vortex(E, s, c, .75, .95); return; }
    const eau = E.fx.eau, axe = V(), oeil = V(); let ferme = 0;
    E.suite(.62, (t, dt) => {
      const m = qui.body.mover;
      if (!(m.state.id === 'tunnel' && !m.state.phase) || !qui.alive) { ferme += dt; if (m.state.phase || ferme > .14 || !qui.alive || qui.body.pos.distanceToSquared(p) > 1) return; } // sortie bouchée : l'ouverture se referme sur l'entrée
      oeil.copy(qui.updateEye()); axe.copy(s).setY(s.y + .8).sub(oeil); const d = axe.length(); axe.divideScalar(d);
      const o = sortie(Math.min(1, t * 7)) * (1 - Math.min(1, ferme / .14)), long = d * Math.min(1, t * 8) * (ferme ? 1 - ferme / .14 : 1);
      if (o < .03) return;
      for (let j = 0; j < 4; j++) eau.nappe(NAPPE.TUNNEL, oeil, axe, 0, 1.02 * (.3 + .7 * o), 0, c, .72 * o, j * Math.PI / 2, long);
      for (let j = 0; j < 5; j++) { const z = ((j + 5 - (t * 6) % 5) % 5) / 5 * long; eau.nappe(NAPPE.OURLET, oeil, axe, 0, .98 * (.3 + .7 * o), 0, c, .7 * o * Math.min(1, z), z + .3); }
    });
  },
  /** Météore : le salto est joué par le modèle. L'eau n'arrive qu'à l'impact : une onde à 360° jusqu'à 3 m. */
  meteore(E, { p, c, phase, sol, qui }) {
    if (!phase) return;
    const q = V(p.x, sol, p.z), moi = !!qui?.isLocal;
    couronne(E, q, 3, moi ? .8 : 1.35, .62, c); couronne(E, q, 2.1, moi ? .5 : .85, .46, c, .05);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + rnd() * .3, v = 5 + rnd() * 2; E.goutte(q.x + Math.cos(a) * .9, sol + .25, q.z + Math.sin(a) * .9, Math.cos(a) * v, 3 + rnd() * 2, Math.sin(a) * v, .5, .05 + rnd() * .04, 19, i % 3 ? c : BLANC); }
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
