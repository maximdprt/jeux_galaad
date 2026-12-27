// Dix éliminations. `s` : { E (Encre), p centre du corps, sol, dir du coup, tueur [r,g,b], victime [r,g,b] }.
// `garde` : secondes pendant lesquelles le corps reste visible ; `corps(k)` le déforme pendant ce temps
// ({ y, taille, tour, x }). La première est celle du jeu.
import * as THREE from 'three';
import { BLANC } from './encre.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rnd = Math.random, TAU = Math.PI * 2;
const au = (s, y) => V(s.p.x, s.sol + y, s.p.z);

export const ELIMINATIONS = [
  { id: 'eclat', nom: 'Éclaboussure', texte: 'Étoile blanche au choc, puis une boule de ton encre se déchire et projette de longs bras qui repeignent le sol. Son fantôme s’envole.', garde: .1,
    corps: (k) => ({ taille: 1 + .25 * k }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s;
      E.etoile(p, 1.25);
      E.apres(.08, () => {
        E.boule(p, { r0: .35, r1: 1.75, vie: .42, c, trou: [.0, .95], clair: 1, bosse: .09 });
        E.gerbe(p, 13, 6.2, 6.4, .17, 1.4, c, sol, { g: 17, long: .045 });
        E.gerbe(p, 8, 3.2, 8.5, .12, 1.4, c, sol, { g: 17, long: .05, decale: .3 });
        E.fx._spray(p, UP, 26, 7, 1.9, .07, .6, 14, c, 1);
        E.fx._spray(p, UP, 10, 5, 1.7, .06, .5, 14, victime, 1);
      });
      E.apres(.16, () => { E.couronne(au(s, .02), .5, 1.9, 1.15, .42, c); E.anneau(au(s, .05), .4, 2.7, .45, BLANC); E.peindre?.(au(s, 0), 2.2, c); });
      E.apres(.42, () => E.fantome(p, victime));
    } },
  { id: 'geyser', nom: 'Geyser', texte: 'Une colonne d’encre jaillit sous lui, l’emporte vers le haut, puis retombe en pluie.', garde: .5,
    corps: (k) => ({ y: 3.4 * k * k, taille: 1 - .5 * k, tour: k * 2 }),
    jouer(s) {
      const { E, sol, tueur: c, victime } = s;
      E.couronne(au(s, .02), .4, 1.5, .8, .4, c); E.peindre?.(au(s, 0), 1.5, c);
      E.suite(.85, (t, dt, k) => {
        const h = 4.2 * Math.min(1, t * 3.4) * (1 - Math.max(0, k - .75) * 3);
        for (let i = 0; i < 9; i++) { const y = h * i / 8, a = t * 16 + i * .8, r = .3 + .09 * Math.sin(t * 26 + i * 1.7); E.fx.water.bead.put(s.p.x + Math.cos(a) * .1, sol + y, s.p.z + Math.sin(a) * .1, 0, 1, 0, r, r, h / 11 + .16, ...(i % 3 === 2 ? BLANC : c), 1); }
        if (rnd() < dt * 60) { const a = rnd() * TAU; E.jet(V(s.p.x, sol + h, s.p.z), Math.cos(a) * 2.6, 2.6 + rnd() * 2, Math.sin(a) * 2.6, .12, 1.8, c, sol); }
      });
      E.apres(.5, () => { E.etoile(au(s, 4), 1); E.boule(au(s, 4), { r0: .3, r1: 1.2, vie: .35, c, trou: [0, .95] }); E.fantome(au(s, 4), victime); });
    } },
  { id: 'siphon', nom: 'Siphon', texte: 'Un tourbillon s’ouvre au sol, le fait tourner et l’avale comme un évier. Un dernier jet referme le trou.', garde: .8,
    corps: (k) => ({ y: -.75 * k * k, taille: 1 - .85 * k * k, tour: k * k * 4 }),
    jouer(s) {
      const { E, sol, tueur: c, victime } = s;
      E.peindre?.(au(s, 0), 2, c);
      E.suite(.95, (t, dt, k) => {
        for (let b = 0; b < 4; b++) for (let i = 0; i < 9; i++) { const u = i / 9, r = (2 * (1 - u) + .12) * (1 - k * .35), a = b * TAU / 4 + u * 5 + t * 13; E.fx.water.bead.put(s.p.x + Math.cos(a) * r, sol + .07 + .16 * u * (1 - k), s.p.z + Math.sin(a) * r, -Math.sin(a), 0, Math.cos(a), .07 + .06 * (1 - u), .05, .26, ...(b % 2 ? BLANC : c), 1); }
        E.fx.mark(au(s, 0), 1.9 * (1 - k * .5), c);
        if (rnd() < dt * 50) { const a = rnd() * TAU; E.goutte(s.p.x + Math.cos(a) * 1.9, sol + .5 + rnd(), s.p.z + Math.sin(a) * 1.9, -Math.cos(a) * 3.4 - Math.sin(a) * 3, -.6, -Math.sin(a) * 3.4 + Math.cos(a) * 3, .5, .08, 1, rnd() < .5 ? victime : c); }
      });
      E.apres(.95, () => { E.jet(au(s, .05), 0, 9, 0, .26, 1.3, c, sol, 17, .07); E.gerbe(au(s, .05), 7, 1.6, 6, .1, 1.3, c, sol); E.anneau(au(s, .05), .1, 1.6, .4, BLANC); E.apres(.35, () => E.fantome(au(s, .8), victime)); });
    } },
  { id: 'bulle', nom: 'Bulle', texte: 'Il se retrouve prisonnier d’une bulle qui monte doucement… et éclate net.', garde: .95,
    corps: (k) => ({ y: 1.5 * k, taille: 1 - .4 * k, tour: k * .8, x: .1 * Math.sin(k * 14) }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s, h = (t) => 1.5 * t / .95;
      E.suite(.95, (t, dt, k) => {
        const r = .95 * Math.min(1, t * 7) * (1 + .04 * Math.sin(t * 20));
        for (let i = 0; i < 3; i++) { const a = t * 2 + i * 1.05; E.fx.water.ring.put(p.x, p.y + h(t), p.z, Math.sin(a), .35, Math.cos(a), r, r, r, ...(i ? c : BLANC), 1, 0, .28, 0); }
        E.fx.eau.dome(p.x, p.y + h(t), p.z, r, r, c, .5); E.fx.eau.dome(p.x, p.y + h(t), p.z, r, -r, c, .5);
        if (rnd() < dt * 30) E.fx.bubblesAt(V(p.x, sol + .2, p.z), UP, 1, 1.4);
      });
      E.apres(.95, () => { const q = V(p.x, p.y + 1.5, p.z); E.etoile(q, .9); E.anneau(q, .9, 1.9, .3, BLANC); E.boule(q, { r0: .9, r1: 1.25, vie: .2, c, trou: [.45, 1.1] }); E.fx._spray(q, UP, 40, 5, 2, .08, .8, 12, c, 1); E.gerbe(q, 9, 3, 1.5, .1, 1.6, c, sol); E.apres(.1, () => E.fantome(q, victime, { vy: .9 })); });
    } },
  { id: 'artifice', nom: 'Feu d’artifice', texte: 'Propulsé comme une fusée, il explose en l’air en trois couronnes de couleur.', garde: .45,
    corps: (k) => ({ y: 4.6 * k, taille: 1 - .55 * k, tour: k * 3 }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s, haut = V(p.x, p.y + 4.6, p.z);
      E.couronne(au(s, .02), .3, 1.1, .6, .3, c);
      E.suite(.45, (t, dt, k) => { for (let i = 0; i < 4; i++) E.goutte(p.x + (rnd() - .5) * .3, p.y + 4.6 * k - .4, p.z + (rnd() - .5) * .3, (rnd() - .5) * 2, -5 - rnd() * 3, (rnd() - .5) * 2, .4, .11, 2, i % 2 ? BLANC : c); });
      [[.45, c, 5.2, 24], [.62, BLANC, 3.6, 16], [.8, victime, 6.4, 28]].forEach(([t, col, v, n], j) => E.apres(t, () => {
        const q = V(haut.x + (j - 1) * .7, haut.y + (j % 2) * .5, haut.z); E.etoile(q, 1, col);
        for (let i = 0; i < n; i++) { const u = 1 - 2 * (i + .5) / n, a = i * 2.4, r = Math.sqrt(1 - u * u); E.jet(q, Math.cos(a) * r * v, u * v + 1, Math.sin(a) * r * v, .075, .85, col, sol, 5, .035); }
      }));
      E.apres(1.1, () => E.peindre?.(au(s, 0), 1.8, c));
    } },
  { id: 'vague', nom: 'Lame de fond', texte: 'Une vague à ta couleur le percute dans le sens du tir et l’emporte en roulant.', garde: .55,
    corps: (k) => ({ avance: 3.4 * k, y: .5 * Math.sin(k * 3.1), tour: 0, roule: k * 2, taille: 1 - .5 * k }),
    jouer(s) {
      const { E, sol, tueur: c, victime, dir } = s, d = V(dir.x, 0, dir.z).normalize();
      E.suite(.8, (t, dt, k) => {
        const x = -1.4 + 6.2 * k, q = V(s.p.x + d.x * x, sol, s.p.z + d.z * x), h = Math.min(1, t * 6) * (1 - Math.max(0, k - .7) * 3.3);
        E.fx.eau.crest(q, d, 1.7, 1.5 * h, c, .95);
        E.peindre?.(q, 1.1, c);
        if (rnd() < dt * 70) E.goutte(q.x + (rnd() - .5) * 2.6 * d.z, sol + 1.5 * h, q.z + (rnd() - .5) * 2.6 * d.x, d.x * 4, 2 + rnd() * 2, d.z * 4, .5, .09, 13, rnd() < .5 ? BLANC : c);
      });
      E.apres(.72, () => { const q = V(s.p.x + d.x * 4, sol + .6, s.p.z + d.z * 4); E.etoile(q, 1); E.gerbe(q, 11, 3.6, 6, .14, 1.3, c, sol); E.couronne(V(q.x, sol, q.z), .5, 1.6, 1, .4, c); E.apres(.25, () => E.fantome(q, victime)); });
    } },
  { id: 'esprits', nom: 'Banc d’esprits', texte: 'Il se défait en une nuée de mini-poulpes fantômes qui montent en spirale.', garde: .28,
    corps: (k) => ({ taille: 1 - .8 * k, y: .3 * k }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s;
      E.boule(p, { r0: .6, r1: .95, vie: .3, c: victime, trou: [0, 1], bosse: .14 });
      E.apres(.2, () => { E.etoile(p, .8, victime); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? .9 : .5; E.fantome(V(p.x + Math.cos(a) * .3, p.y, p.z + Math.sin(a) * .3), i % 3 ? victime : c, { taille: .34 + .16 * (i % 3), vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: 1.1 + .5 * (i % 4), vie: 1.5 + .12 * i }); } });
      E.suite(1.3, (t, dt, k) => { for (let i = 0; i < 3; i++) { const a = t * 6 + i * 2.1, r = .5 + t * .6; E.goutte(p.x + Math.cos(a) * r, sol + .2 + t * 2.4, p.z + Math.sin(a) * r, 0, .8, 0, .45, .055 * (1 - k * .5), -1, i ? victime : BLANC); } });
      E.apres(.3, () => E.peindre?.(au(s, 0), 1.6, c));
    } },
  { id: 'foudre', nom: 'Court-circuit', texte: 'Des arcs électriques le figent, il clignote en blanc, puis tout saute d’un coup.', garde: .55,
    corps: (k) => ({ x: .07 * Math.sin(k * 120), taille: 1 + .12 * k, clair: Math.sin(k * 70) > 0 ? 1 : .1 }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s;
      for (let i = 0; i < 6; i++) E.apres(i * .09, () => { for (let j = 0; j < 3; j++) { const a = rnd() * TAU, b = rnd() * TAU; E.fx.arc(V(p.x + Math.cos(a) * 1.5, sol + rnd() * 2, p.z + Math.sin(a) * 1.5), V(p.x + Math.cos(b) * .4, p.y + (rnd() - .5) * .8, p.z + Math.sin(b) * .4), j ? '#bdf6ff' : '#ffffff'); } E.anneau(au(s, .05), .3 + i * .15, .9 + i * .25, .16, BLANC); });
      E.apres(.55, () => { E.etoile(p, 1.9, BLANC, 18); E.boule(p, { r0: .4, r1: 1.9, vie: .3, c, trou: [.1, 1], clair: 1 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; E.fx.arc(p, V(p.x + Math.cos(a) * 3, sol + .1, p.z + Math.sin(a) * 3), '#d9fbff'); } E.gerbe(p, 12, 7.5, 4, .1, 1.2, c, sol, { long: .03 }); E.peindre?.(au(s, 0), 2, c); });
      E.apres(.8, () => E.fantome(p, victime));
    } },
  { id: 'fleur', nom: 'Fleur d’encre', texte: 'Des pétales d’encre s’ouvrent en trois étages, comme un lotus, puis se fanent en gouttes.', garde: .16,
    corps: (k) => ({ taille: 1 - .6 * k }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s;
      E.etoile(p, .7);
      E.suite(1.25, (t, dt, k) => {
        for (let e = 0; e < 3; e++) { const n = 6 + e * 2, o = Math.min(1, Math.max(0, t * 4 - e * .5)), ouvre = 1 - Math.pow(1 - o, 3), fane = Math.max(0, k - .68) / .32, col = e === 1 ? BLANC : e ? c : victime;
          for (let i = 0; i < n; i++) { const a = i / n * TAU + e * .3 + t * .5, tilt = .25 + .5 * e + fane * .7, l = (.7 + e * .34) * ouvre * (1 - fane * .6), dx = Math.cos(a) * Math.sin(tilt), dy = Math.cos(tilt), dz = Math.sin(a) * Math.sin(tilt); E.fx.water.bead.put(p.x + dx * l * .8, sol + .35 + dy * l * .8, p.z + dz * l * .8, dx, dy, dz, .16 * ouvre * (1 - fane), .3 * ouvre * (1 - fane), l * .62, ...col, 1); } }
        if (k > .65 && rnd() < dt * 60) { const a = rnd() * TAU, r = 1 + rnd() * .5; E.jet(V(p.x + Math.cos(a) * r, sol + .9, p.z + Math.sin(a) * r), Math.cos(a), 1.5, Math.sin(a), .09, 1, c, sol); }
      });
      E.apres(.12, () => { E.anneau(au(s, .05), .3, 2.2, .5, c); E.peindre?.(au(s, 0), 1.9, c); });
      E.apres(.5, () => E.fantome(V(p.x, p.y + .5, p.z), victime));
    } },
  { id: 'implosion', nom: 'Implosion', texte: 'L’encre alentour est aspirée vers lui, une demi-seconde de silence… puis une onde de choc.', garde: .5,
    corps: (k) => ({ taille: 1 - .75 * k * k, tour: k * k * 2, y: .4 * k }),
    jouer(s) {
      const { E, p, sol, tueur: c, victime } = s, q = V(p.x, p.y + .4, p.z);
      E.suite(.42, (t, dt) => { for (let i = 0; i < 4; i++) { const u = rnd() * 2 - 1, a = rnd() * TAU, r = Math.sqrt(1 - u * u), d = 2.8; E.goutte(q.x + Math.cos(a) * r * d, q.y + Math.abs(u) * d * .8, q.z + Math.sin(a) * r * d, -Math.cos(a) * r * 13, -Math.abs(u) * 10, -Math.sin(a) * r * 13, .24, .09, 0, i % 2 ? c : victime); } E.fx.mark(au(s, 0), 2.6 * (1 - t / .5), BLANC); });
      E.apres(.56, () => { E.etoile(q, 1.6); E.boule(q, { r0: .1, r1: 2.4, vie: .5, c, trou: [.0, 1.1], clair: 1, ease: 5 }); for (let i = 0; i < 3; i++) E.anneau(au(s, .05), .3, 3 + i * .9, .5, i % 2 ? c : BLANC, UP, i * .07); E.gerbe(q, 16, 8.5, 3.2, .13, 1.2, c, sol, { long: .035 }); E.peindre?.(au(s, 0), 2.7, c); });
      E.apres(.85, () => E.fantome(q, victime));
    } },
];
