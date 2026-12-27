// La méduse du lance-méduse : cloche d'eau qui bat, six filaments qui traînent, averse à l'impact, décharge au contact.
import * as THREE from 'three';
import { BLANC, rgb } from './encre.js';

const TAU = Math.PI * 2, rnd = Math.random, UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const VIOLET = rgb('#b98cff'), ECLAIR = '#c9f7ff';

/** Méduse en vol, de rayon R, centrée en (x, y, z) ; `v` vitesse, `t` temps, `graine` propre au tir. */
export function voler(fx, x, y, z, v, R, c, t, graine) {
  const w = fx.water, bat = Math.sin(t * 13 + graine), r = R * (1 + .1 * bat), h = R * (1.05 - .16 * bat), vx = v.x * .05, vz = v.z * .05, vy = v.y * .035;
  fx.eau.dome(x, y, z, r, h, c, .95);
  fx.eau.dome(x, y + h * .06, z, r * .55, h * .62, BLANC, .4); // organe clair au milieu
  w.ring.put(x, y + .01, z, 0, 1, 0, r, r, r, c[0], c[1], c[2], 1, 0, .85, t * 3);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + graine; w.bead.put(x + Math.cos(a) * r, y - .015, z + Math.sin(a) * r, Math.cos(a) * .3, -.95, Math.sin(a) * .3, R * .12, R * .12, R * .2, ...(i % 3 ? c : VIOLET), 1); }
  for (let i = 0; i < 6; i++) { // filaments : ils prennent du retard sur la cloche
    const a = i / 6 * TAU + graine; let px = x + Math.cos(a) * r * .55, py = y, pz = z + Math.sin(a) * r * .55;
    for (let k = 1; k <= 7; k++) {
      const u = k / 7, q = Math.sin(t * 15 - k * 1.1 + i) * R * .16 * u;
      const nx = x + Math.cos(a) * (r * .55 + q) - vx * u * 1.7, ny = y - R * 2 * u - vy * u * 1.2, nz = z + Math.sin(a) * (r * .55 + q) - vz * u * 1.7;
      const ex = nx - px, ey = ny - py, ez = nz - pz, l = Math.hypot(ex, ey, ez) || 1, s = R * .1 * (1 - u * .65);
      w.bead.put((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2, ex / l, ey / l, ez / l, s, s, l * .62, ...(i % 2 ? VIOLET : c), 1);
      px = nx; py = ny; pz = nz;
    }
  }
  if (rnd() < .3) { const a = rnd() * TAU; fx.arc(_a.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r), _b.set(x - Math.cos(a) * r * .6, y - R * (1 + rnd()), z - Math.sin(a) * r * .6), ECLAIR); }
}

/** Contact au sol : la cloche s'étale et retombe en rideau d'averse. */
export function averse(fx, p, n, c) {
  const E = fx.encre, x = p.x, y = p.y, z = p.z, haut = n.y > .5 ? 1.25 : 0;
  E.anneau(_a.set(x, y + .04, z), .2, 1.5, .4, BLANC, n);
  if (!haut) { E.anneau(_a.set(x + n.x * .04, y, z + n.z * .04), .1, 1, .35, c, n, .05); fx._spray(p, n, 20, 4.5, 1.4, .07, .5, 13, c, 1); return; }
  E.couronne(_a.set(x, y + .02, z), .3, 1.2, .6, .35, c);
  E.suite(.6, (t, dt, k) => {
    const r = .3 + .75 * Math.min(1, t * 5), h = haut * Math.min(1, t * 6) * (1 - Math.max(0, k - .7) * 3.2);
    fx.eau.dome(x, y + h, z, r, .22, c, .8 * (1 - k * .5));
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, q = r * (i % 2 ? .97 : .6); for (let j = 0; j < 2; j++) { const u = (t * 3 + i * .37 + j * .5) % 1; fx.water.bead.put(x + Math.cos(a) * q, y + h * (1 - u), z + Math.sin(a) * q, 0, 1, 0, .024, .024, .2, ...(i % 4 ? c : BLANC), 1); } }
  });
}

/** Décharge sur un poulpe touché : à rappeler à chaque image tant que dure le choc (`k` de 1 à 0). */
export function electrise(fx, c, dt, k) {
  const p = c.renderPos;
  c.arcT = (c.arcT || 0) - dt;
  if (c.arcT <= 0) {
    c.arcT = .055;
    for (let i = 0; i < 2; i++) { const a = rnd() * TAU, b = a + 1.6 + rnd() * 2, h = (rnd() - .5) * 1.1; fx.arc(_a.set(p.x + Math.cos(a) * .66, p.y + h, p.z + Math.sin(a) * .66), _b.set(p.x + Math.cos(b) * .66, p.y - h * .8, p.z + Math.sin(b) * .66), i ? ECLAIR : '#ffffff'); }
    if (rnd() < .5) c.model?.hit();
  }
  fx.draws.push(() => { for (let i = 0; i < 2; i++) { const q = fx.time * 9 + i * 1.57; fx.water.ring.put(p.x, p.y + .1 * Math.sin(q * 2), p.z, Math.sin(q), .5, Math.cos(q), .72, .72, .72, ...(i ? BLANC : VIOLET), 1, 0, .16 * k + .05, q); } });
}
/** Premier contact : la méduse se plaque sur la cible et claque. */
export function claque(fx, p, dir, c) {
  const E = fx.encre;
  E.etoile(p, .9); E.boule(p, { r0: .25, r1: .75, vie: .16, c, trou: [.3, 1.05], bosse: .14 });
  for (let i = 0; i < 5; i++) { const a = rnd() * TAU, u = rnd() * 2 - .6; fx.arc(p, _b.set(p.x + Math.cos(a) * 1.3, p.y + u, p.z + Math.sin(a) * 1.3), ECLAIR); }
}
export { UP };
