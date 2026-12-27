// Dessin des capacités d'arme : roulade, grenade, houle, vol plané, bond, ruée, portail, bulle, jet.
import * as THREE from 'three';
import { BLANC, rgb } from './encre.js';
import { NAPPE } from './eau.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2, rnd = Math.random;
const _d = V(), _r = V(), NOIR = [.012, .012, .035];
const tint = (c) => (c.rgbSrc === c.color ? c.rgb : (c.rgbSrc = c.color, c.rgb = rgb(c.color)));

/** Effet de départ. `sol` : hauteur du sol sous le poulpe. */
export function depart(fx, id, phase, qui, pos, dir, sol) {
  const E = fx.encre, c = rgb(qui.color), p = pos.clone(), au = V(p.x, sol + .03, p.z), moi = qui.isLocal, ou = () => (qui.isRemote ? qui.renderPos : qui.body.pos);
  const gerbe = (...a) => { if (!moi) E.gerbe(...a); }; // en vue FPS, aucun bras d'eau ne naît sous l'œil
  const plat = V(dir.x, 0, dir.z).normalize(), cote = V(-plat.z, 0, plat.x);
  if (id === 'roulade') { // une gerbe derrière lui, puis l'eau qu'il enroule
    E.couronne?.(au, .3, 1.3, .55, .3, c);
    gerbe(au, 7, 2.6, 3.4, .1, .7, c, sol);
    if (!moi) E.suite(.34, (t, dt, k) => {
      const q = ou();
      for (let i = 0; i < 12; i++) { const a = i / 12 * 4.6 - t * 26, r = .78 + .08 * Math.sin(i), s = .11 * (1 - i / 14); fx.water.bead.put(q.x + plat.x * Math.cos(a) * r, q.y + Math.sin(a) * r, q.z + plat.z * Math.cos(a) * r, -plat.x * Math.sin(a), Math.cos(a), -plat.z * Math.sin(a), s, s, s * 2.4, ...(i % 4 ? c : BLANC), 1); }
      if (rnd() < dt * 60) E.goutte(q.x, sol + .1, q.z, -plat.x * 3 + (rnd() - .5) * 2, 2 + rnd() * 2, -plat.z * 3 + (rnd() - .5) * 2, .4, .07, 14, c);
    });
  } else if (id === 'ruee') {
    E.couronne?.(au, .3, 1.7, .8, .32, c);
    E.anneau(p.clone(), .3, 1.6, .3, BLANC, plat);
    E.suite(.3, (t, dt, k) => {
      const q = ou();
      if (!moi) {
        fx.eau.nappe(NAPPE.SILLAGE, V(q.x, sol + .02, q.z), plat, k, .45, .6, c, .8 * (1 - k * .5), 1, 3); fx.eau.nappe(NAPPE.SILLAGE, V(q.x, sol + .02, q.z), plat, k, .45, .6, c, .8 * (1 - k * .5), -1, 3);
        for (let i = 0; i < 5; i++) { const y = -.35 + i * .2, l = 2.2 + (i % 2) * .9; fx.sprites.ribbons.streak(q.x + cote.x * (i - 2) * .18, q.y + y, q.z + cote.z * (i - 2) * .18, plat.x, 0, plat.z, l, .07, i % 2 ? BLANC : c, 0, t * 30 + i); }
      }
      if (rnd() < dt * 90) E.goutte(q.x - plat.x * .6, sol + .15, q.z - plat.z * .6, -plat.x * 2 + (rnd() - .5) * 4, 1.5 + rnd() * 2.5, -plat.z * 2 + (rnd() - .5) * 4, .45, .08, 14, c);
    });
  } else if (id === 'bond') { // la pointe de l'Espadon perce l'air : colonne torsadée et trois anneaux
    E.couronne?.(au, .4, 2.3, 1.5, .5, c); E.etoile(V(p.x, sol + .3, p.z), .9);
    gerbe(au, 12, 3.6, 7.5, .13, 1, c, sol);
    E.anneau(au, .4, 3, .5, BLANC);
    E.suite(.5, (t, dt, k) => {
      const q = ou(), h = Math.max(.2, q.y - sol - (moi ? 1.4 : .5));
      for (let i = 0; i < 18; i++) { const u = i / 18, a = u * 7 - t * 18, r = .42 * (1 - u * .55) * (1 - k * .6), s = .13 * (1 - u * .5) * (1 - k * .5); fx.water.bead.put(p.x + (q.x - p.x) * u + Math.cos(a) * r, sol + h * u, p.z + (q.z - p.z) * u + Math.sin(a) * r, 0, 1, 0, s, s, s * 2.6, ...(i % 3 ? c : BLANC), 1); }
    });
    for (let i = 1; i < 4; i++) E.apres(i * .09, () => { const q = ou(); if (!moi) E.anneau(q.clone(), .25, 1.3, .35, i % 2 ? BLANC : c); });
  } else if (id === 'encre') { // un jet noir vers l'avant, le nuage gonfle à sa place
    const av = plat.clone().negate();
    if (!moi) { E.anneau(p.clone(), .2, 1.5, .3, c, av); E.etoile(p.clone().addScaledVector(av, .5), .7, NOIR); }
    fx._spray(p.clone().addScaledVector(av, moi ? 1.3 : .4), av, 26, 9, 2, .1, .6, 7, NOIR, 1);
    if (!moi) E.suite(.36, (t, dt) => { const q = ou(); if (rnd() < dt * 90) E.goutte(q.x + (rnd() - .5) * .6, q.y - .2 + rnd() * .4, q.z + (rnd() - .5) * .6, -plat.x * 3, rnd() * 1.5, -plat.z * 3, .5, .1, 7, rnd() < .3 ? c : NOIR); });
  } else if (id === 'plane') { if (!moi) { E.anneau(p, .3, 1.5, .35, c); fx._spray(p, UP, 10, 3, 1.4, .06, .5, 9, c, 1); } }
  else if (id === 'grenade') { if (!moi) E.etoile(p.clone().addScaledVector(dir, .8), .4, c); }
  else if (id === 'houle') { E.couronne?.(V(p.x + plat.x, sol + .02, p.z + plat.z), .4, 1.8, 1, .4, c); gerbe(V(p.x + plat.x, sol + .1, p.z + plat.z), 10, 4, 5, .12, 1, c, sol); }
  else if (id === 'jet') { const q = p.clone().addScaledVector(dir, moi ? 1.4 : .9); E.anneau(q, .15, 1, .3, BLANC, dir); E.anneau(q, .1, 1.5, .4, c, dir, .06); }
  else if (id === 'bouclier') { if (!moi) { E.boule(p, { r0: .3, r1: 1.15, vie: .25, c, trou: [.3, 1] }); } E.anneau(au, .3, 1.9, .4, c); }
  else if (id === 'portail') {
    if (!phase) { E.anneau(au, .2, 1.7, .4, BLANC); gerbe(au, 9, 2.4, 3.6, .1, .8, c, sol); } else {
      E.couronne?.(au, .4, 2, 1.3, .5, c); E.etoile(p, moi ? .3 : 1); gerbe(au, 14, 3.8, 6.2, .13, 1, c, sol); fx._spray(p, UP, 22, 6, 1.4, .07, .6, 12, c, 1);
    }
  }
}

/** La grenade : une bouée d'eau sous pression, deux anneaux qui tournent, et elle clignote avant d'éclater. */
export function grenade(fx, b, t) {
  const w = fx.water, c = tint(b.c), p = b.pos, vif = b.contact >= 0 && Math.sin(b.contact * 60) > 0, r = .17 * (b.contact >= 0 ? 1 + b.contact * .7 : 1);
  w.bead.put(p.x, p.y, p.z, 0, 1, 0, r, r, r * 1.12, ...(vif ? BLANC : c), 1);
  for (let i = 0; i < 2; i++) { const a = b.spin + i * 1.57; w.ring.put(p.x, p.y, p.z, Math.sin(a), .35, Math.cos(a), r * 1.35, r * 1.35, r * 1.35, ...(i ? BLANC : c), 1, 0, 1, 0); }
  w.bead.put(p.x, p.y + r * 1.15, p.z, 0, 1, 0, .05, .05, .07, 1, .82, .25, 1); // la soupape
  const l = b.vel.length() || 1;
  if (l > 3) fx.sprites.ribbons.streak(p.x, p.y, p.z, b.vel.x / l, b.vel.y / l, b.vel.z / l, Math.min(1.8, b.t * 9), .1, c, .02, t * 20);
}

export function eclat(fx, p, sol, color) {
  const E = fx.encre, c = rgb(color), au = V(p.x, sol + .03, p.z);
  E.etoile(p, 1.8); E.boule(p, { r0: .3, r1: 2.5, vie: .4, c, trou: [.05, 1], clair: 1, bosse: .1 });
  E.couronne?.(au, .5, 3, 1.5, .5, c); E.anneau(au, .4, 3.4, .5, BLANC);
  E.gerbe(p, 14, 6, 6, .15, 1.2, c, sol); fx._spray(p, UP, 30, 8, 1.9, .07, .6, 14, c, 1);
}

/** Jet droit : un tube d'eau épais et rectiligne, des anneaux de pression filent dedans. */
export function jet(fx, j, t) {
  const w = fx.water, c = tint(j.c), { from: o, dir: d, l } = j, k = j.t / .5, ouvre = Math.min(1, j.t * 9), g = .34 * Math.min(1, j.t * 14) * (1 - Math.max(0, k - .55) * 2.2);
  if (g <= .02) return;
  const moi = j.c.isLocal, debut = moi ? .9 : .6, fin = Math.max(debut + .3, l * ouvre), n = Math.min(16, Math.ceil((fin - debut) / 1.1) + 1), bas = moi ? -.42 : -.12, cx = -d.z * (moi ? .42 : .1), cz = d.x * (moi ? .42 : .1), pts = [];
  for (let i = 0; i <= n; i++) { // un seul tube continu, renflé par la pression, veiné d'écume
    const e = fin - (fin - debut) * i / n, u = 1 - Math.min(1, e / l), y = bas * u, r = g * (1 + .14 * Math.sin(e * 3.4 - t * 40)) * (moi ? Math.min(1.1, .45 + e * .1) : 1);
    pts.push([o.x + d.x * e + cx * u, o.y + d.y * e + y, o.z + d.z * e + cz * u, r]);
  }
  fx.arche.trace(pts, c, 7 - t * 26);
  for (let i = 0; i < 3; i++) { const e = debut + ((t * 30 + i * l / 3) % Math.max(.5, fin - debut)); const u = 1 - e / l; w.ring.put(o.x + d.x * e + cx * u, o.y + d.y * e + bas * u, o.z + d.z * e + cz * u, d.x, d.y, d.z, g * 1.75, g * 1.75, g * 1.75, ...BLANC, 1, 0, .5, 0); }
  const q = V(o.x + d.x * fin, o.y + d.y * fin, o.z + d.z * fin);
  if (rnd() < .8) fx._spray(q, _d.copy(d).negate(), 3, 6, 1.5, .06, .4, 13, c, 1);
}

/** Portail : deux disques d'eau qui tournent au sol, reliés dans le temps. Il s'enfonce dans l'un, jaillit de l'autre. */
export function portail(fx, p, t, duree) {
  const w = fx.water, c = tint(p.c), k = p.t / duree;
  for (let j = 0; j < 2; j++) {
    const o = j ? p.b : p.a, vie = j ? Math.min(1, p.t * 5) * Math.min(1, Math.max(0, duree + .35 - p.t) * 5) : Math.min(1, p.t * 7) * Math.min(1, Math.max(0, duree * .62 - p.t) * 6);
    if (vie <= .01) continue;
    const R = 1.05 * vie, s = j ? -1 : 1;
    w.ring.put(o.x, o.y + .05, o.z, 0, 1, 0, R, R, R * .7, ...BLANC, 1, 0, 1.1, t * 5 * s);
    w.ring.put(o.x, o.y + .04, o.z, 0, 1, 0, R * 1.16, R * 1.16, R * .7, ...c, 1, 0, 1.3, -t * 3 * s);
    w.bead.put(o.x, o.y + .01, o.z, 0, 1, 0, R * .96, R * .96, .02, c[0] * .16, c[1] * .16, c[2] * .16 + .03, 1); // le fond sombre
    for (let b = 0; b < 3; b++) for (let i = 0; i < 7; i++) { const u = i / 7, a = b * TAU / 3 + u * 2.6 + t * 9 * s, r = R * (1 - u * .85), q = .075 * (1 - u * .5) * vie; w.bead.put(o.x + Math.cos(a) * r, o.y + .05, o.z + Math.sin(a) * r, -Math.sin(a), 0, Math.cos(a), q, q * .5, q * 2.4, ...(b ? c : BLANC), 1); }
    fx.eau.nappe(NAPPE.HELICE, V(o.x, o.y, o.z), V(0, 0, 1), j ? .15 : .3, R * 1.05, .9 * vie * (j ? 1 : 1 - k * .6), c, .75 * vie, t * 6 * s, 0);
  }
}

/** Nuage d'encre : voir fx/nuage.js. `plein` : 1 opaque pour l'adversaire, moins pour ses alliés. */
export function nuage(fx, n, age, def, plein) {
  if (age < 0 || age >= def.time) return;
  fx.nuage.put(n.pos, def.radius, age, def.time, n.rgb ??= rgb(n.color), plein, n.graine);
  if (plein === 1) return;
  const o = 1 - Math.pow(1 - Math.min(1, age * 4.5), 3), R = def.radius * .95 * o; // son équipe voit au travers, et au sol le cercle qu'il couvre
  fx.water.ring.put(n.pos.x, n.pos.y - 1, n.pos.z, 0, 1, 0, R, R, R * .5, ...n.rgb, 1, 0, .35, age);
}

/** Bulle bouclier autour de lui : elle rougit quand elle s'use. */
export function bulle(fx, c, t) {
  const k = tint(c), p = c.renderPos, use = c.isRemote ? 1 : c.shield / 50, r = 1.02 * (1 + .02 * Math.sin(t * 15));
  fx.eau.dome(p.x, p.y, p.z, r, r, k, .3 + .25 * use); fx.eau.dome(p.x, p.y, p.z, r, -r * .75, k, .25);
  for (let i = 0; i < 3; i++) { const a = t * 1.7 + i * 1.05; fx.water.ring.put(p.x, p.y, p.z, Math.sin(a), .4, Math.cos(a), r, r, r, ...(i ? k : BLANC), 1, 0, .28, 0); }
}
export function bulleEclate(fx, p, color, cassee) {
  const E = fx.encre, c = rgb(color), q = p.clone();
  E.boule(q, { r0: 1, r1: 1.5, vie: .22, c, trou: [.4, 1.1] });
  if (cassee) { E.etoile(q, 1.1); fx._spray(q, UP, 34, 6, 1.9, .06, .6, 13, c, 1); } else fx.bubblesAt(q, UP, 14, 1.2);
}

/** Ailes d'eau de la Manta pendant le vol plané. En vue FPS, seules leurs pointes entrent dans l'image. */
export function ailes(fx, c, t) {
  const k = tint(c), w = fx.water, p = c.isLocal ? c.body.pos : c.renderPos, l = Math.hypot(c.look.x, c.look.z) || 1, fx_ = c.look.x / l, fz = c.look.z / l, rx = -fz, rz = fx_, o = Math.min(1, c.move.t * 14);
  for (const s of [-1, 1]) {
    for (let i = c.isLocal ? 6 : 0; i < 11; i++) {
      const u = i / 10, x = (.35 + 1.75 * u) * s * o, y = .2 + Math.sin(u * 2.4) * .34 + Math.sin(t * 6 - u * 2) * .13 * u - (c.isLocal ? .5 : 0), z = -.55 * u * u + (c.isLocal ? 1.5 : 0), q = .36 * (1 - u * .72);
      w.bead.put(p.x + rx * x + fx_ * z, p.y + y, p.z + rz * x + fz * z, fx_, .12, fz, .11, .05 + .02 * (1 - u), q, ...(i === 10 ? BLANC : k), 1);
    }
    const x = 2.1 * s * o; fx.sprites.ribbons.streak(p.x + rx * x - fx_ * .5, p.y + .3, p.z + rz * x - fz * .5, fx_, 0, fz, 1.9, .05, BLANC, .03, t * 12);
  }
  if (rnd() < .35) { _r.set(p.x + rx * (rnd() - .5) * 3.4, p.y - .1, p.z + rz * (rnd() - .5) * 3.4); fx._bead(_r.x, _r.y, _r.z, 0, -1, 0, .5, .05, 8, k, 1); }
}
