// Dessin des capacités d'arme : roulade, grenade, houle, vol plané, sonar, ruée, portail, bulle, jet.
import * as THREE from 'three';
import { BLANC, rgb } from './encre.js';
import { NAPPE } from './eau.js';
import * as BETES from './betes.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2, rnd = Math.random;
const _d = V(), _r = V(), NOIR = [.012, .012, .035], VIOLET = rgb('#b98cff');
const _encre = new THREE.Color();
const tint = (c) => (c.rgbSrc === c.color ? c.rgb : (c.rgbSrc = c.color, c.rgb = rgb(c.color)));

/** Effet de départ. `sol` : hauteur du sol sous le poulpe. */
export function depart(fx, id, phase, qui, pos, dir, sol) {
  const E = fx.encre, c = rgb(qui.color), p = pos.clone(), au = V(p.x, sol + .03, p.z), moi = qui.isLocal, ou = () => (qui.isRemote ? qui.renderPos : qui.body.pos);
  const gerbe = (...a) => { if (!moi) E.gerbe(...a); }; // en vue FPS, aucun bras d'eau ne naît sous l'œil
  const plat = V(dir.x, 0, dir.z).normalize(), cote = V(-plat.z, 0, plat.x);
  if (id === 'roulade') { // une gerbe derrière lui, puis l'eau qu'il enroule
    E.couronne?.(au, .3, 1.3, .55, .3, c);
    gerbe(au, 7, 2.6, 3.4, .1, .7, c, sol);
    for (const z of [-1, 1]) E.suite(.62, (t, dt, k) => { // deux dauphins sautent de chaque côté de lui
      const q = p, av = .3 + 5.4 * k, h = 1.5 * Math.sin(k * 3.1) - .35, e = z * (1.15 + .25 * k), pente = Math.cos(k * 3.1) * .95;
      _d.set(plat.x, pente, plat.z).normalize(); _r.set(q.x + plat.x * av + cote.x * e, sol + h, q.z + plat.z * av + cote.z * e);
      if (h > -.3) BETES.dauphin(fx, _r, _d, .62, c, t + z);
      if (k > .02 && k < .1 || k > .86) E.goutte(_r.x, sol + .05, _r.z, (rnd() - .5) * 2, 2 + rnd() * 2, (rnd() - .5) * 2, .4, .07, 14, rnd() < .4 ? BLANC : c);
    });
    if (!moi) E.suite(.34, (t, dt, k) => {
      const q = ou();
      for (let i = 0; i < 12; i++) { const a = i / 12 * 4.6 - t * 26, r = .78 + .08 * Math.sin(i), s = .11 * (1 - i / 14); fx.water.bead.put(q.x + plat.x * Math.cos(a) * r, q.y + Math.sin(a) * r, q.z + plat.z * Math.cos(a) * r, -plat.x * Math.sin(a), Math.cos(a), -plat.z * Math.sin(a), s, s, s * 2.4, ...(i % 4 ? c : BLANC), 1); }
      if (rnd() < dt * 60) E.goutte(q.x, sol + .1, q.z, -plat.x * 3 + (rnd() - .5) * 2, 2 + rnd() * 2, -plat.z * 3 + (rnd() - .5) * 2, .4, .07, 14, c);
    });
  } else if (id === 'ruee') {
    E.couronne?.(au, .3, 1.7, .8, .32, c);
    E.anneau(p.clone(), .3, 1.6, .3, BLANC, plat);
    E.suite(.42, (t, dt, k) => { // un requin-marteau d'eau l'emporte, puis se défait
      const q = ou(), a = moi ? 2.9 + 2.2 * k : .95 + 2.2 * Math.max(0, k - .55), g = Math.min(1, t * 14) * (1 - Math.max(0, k - .7) * 3.2);
      if (g > .05) BETES.marteau(fx, _r.set(q.x + plat.x * a, q.y + (moi ? -.7 : -.2), q.z + plat.z * a), plat, (moi ? 1.15 : 1.75) * g, c, t);
    });
    E.suite(.3, (t, dt, k) => {
      const q = ou();
      if (!moi) {
        fx.eau.nappe(NAPPE.SILLAGE, V(q.x, sol + .02, q.z), plat, k, .45, .6, c, .8 * (1 - k * .5), 1, 3); fx.eau.nappe(NAPPE.SILLAGE, V(q.x, sol + .02, q.z), plat, k, .45, .6, c, .8 * (1 - k * .5), -1, 3);
        for (let i = 0; i < 5; i++) { const y = -.35 + i * .2, l = 2.2 + (i % 2) * .9; fx.sprites.ribbons.streak(q.x + cote.x * (i - 2) * .18, q.y + y, q.z + cote.z * (i - 2) * .18, plat.x, 0, plat.z, l, .07, i % 2 ? BLANC : c, 0, t * 30 + i); }
      }
      if (rnd() < dt * 90) E.goutte(q.x - plat.x * .6, sol + .15, q.z - plat.z * .6, -plat.x * 2 + (rnd() - .5) * 4, 1.5 + rnd() * 2.5, -plat.z * 2 + (rnd() - .5) * 4, .45, .08, 14, c);
    });
  } else if (id === 'sonar') { // l'espadon bondit en avant, l'onde court au ras du sol et dans l'eau
    E.etoile(p.clone(), moi ? .3 : .8);
    E.suite(.6, (t, dt, k) => { const g = Math.min(1, t * 10) * (1 - Math.max(0, k - .7) * 3.3), a = (moi ? 1.8 : .9) + k * 5; if (g > .05) BETES.espadon(fx, _r.set(p.x + plat.x * a + cote.x * (moi ? 1 : 0), p.y + .5 + .7 * Math.sin(k * 3.1), p.z + plat.z * a + cote.z * (moi ? 1 : 0)), _d.set(plat.x, .7 * Math.cos(k * 3.1), plat.z), 1.05 * g, c, t); });
    E.suite(28 / 34, (t, dt, k) => {
      for (let i = 0; i < 2; i++) { // deux fronts d'eau qui filent au ras du sol
        const r = t * 34 - i * 1.6, tr = []; if (r < 1) continue;
        for (let n = 0; n <= 40; n++) { const a = n / 40 * TAU; tr.push([p.x + Math.cos(a) * r, sol + .3 + .16 * Math.sin(n * 2.6 + t * 30), p.z + Math.sin(a) * r, (.1 + r * .007) * (1 - k * .7) * (i ? .6 : 1)]); }
        fx.arche.trace(tr, i ? BLANC : c, t * 9 + i);
      }
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + k * 2, r = t * 34; fx.water.lance.put(p.x + Math.cos(a) * r, sol + .35, p.z + Math.sin(a) * r, Math.cos(a), .15, Math.sin(a), .07, .07, .9, ...(i % 2 ? c : BLANC), 1); }
    });
  } else if (id === 'gorgee') { // une orque d'eau tourne autour de lui et tout le sol remonte dans la cuve
    if (!moi) E.couronne?.(au, 1.9, .5, 1.1, .4, c);
    E.suite(.8, (t, dt, k) => { const a = t * 8.5, r = moi ? 2.3 : 1.25, g = Math.min(1, t * 9) * (1 - Math.max(0, k - .72) * 3.5), q = ou(); if (g > .05) BETES.orque(fx, _r.set(q.x + Math.cos(a) * r, sol + .15 + 1.5 * Math.sin(k * 3.1), q.z + Math.sin(a) * r), _d.set(-Math.sin(a), 1.1 * Math.cos(k * 3.1), Math.cos(a)), 1.05 * g, c, t); });
    E.suite(.32, (t, dt, k) => { const q = ou(); for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + k * 5, r = 2.6 * (1 - k) + .25, h = sol + .1 + k * k * (q.y - sol) * (moi ? .3 : 1); fx.water.bead.put(q.x + Math.cos(a) * r, h, q.z + Math.sin(a) * r, -Math.sin(a), .5, Math.cos(a), .1, .1, .3, ...(i % 4 ? c : BLANC), 1); } });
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

/** La grenade est un fugu : il file tranquillement, puis gonfle et clignote avant d'éclater. */
export function grenade(fx, b, t) {
  const c = tint(b.c), l = Math.hypot(b.vel.x, b.vel.z), g = b.contact >= 0 ? Math.min(1, b.contact * 3.4) : 0;
  if (l > .4) b.cap = (b.cap ??= V()).set(b.vel.x / l, Math.max(-.6, Math.min(.6, b.vel.y / 14)), b.vel.z / l);
  BETES.fugu(fx, b.pos, b.cap ?? V(0, 0, 1), .5, c, t, g, g > 0 && Math.sin(b.contact * 58) > .2);
  if (l > 3) { const n = b.vel.length(); fx.sprites.ribbons.streak(b.pos.x, b.pos.y, b.pos.z, b.vel.x / n, b.vel.y / n, b.vel.z / n, Math.min(2.2, b.t * 9), .13, c, .03, t * 20); }
  if (rnd() < .25) fx.bubblesAt(b.pos, UP, 1, .3);
}

export function eclat(fx, p, sol, color) {
  const E = fx.encre, c = rgb(color), au = V(p.x, sol + .03, p.z);
  E.etoile(p, 1.8); E.boule(p, { r0: .3, r1: 2.5, vie: .4, c, trou: [.05, 1], clair: 1, bosse: .1 });
  E.couronne?.(au, .5, 3, 1.5, .5, c); E.anneau(au, .4, 3.4, .5, BLANC);
  E.gerbe(p, 16, 6.4, 6.5, .16, 1.2, c, sol); fx._spray(p, UP, 30, 8, 1.9, .07, .6, 14, c, 1);
  const jaune = [1, .82, .25]; // les piquants partent en étoile
  E.suite(.32, (t, dt, k) => { for (let i = 0; i < 18; i++) { const y = 1 - 2 * (i + .5) / 18, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = .5 + 3.1 * (1 - (1 - k) ** 2), s = 1 - k; fx.water.lance.put(p.x + Math.cos(a) * r * d, p.y + y * d, p.z + Math.sin(a) * r * d, Math.cos(a) * r, y, Math.sin(a) * r, .05 * s, .05 * s, .42, ...(i % 3 ? jaune : BLANC), 1); } });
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
  if (k < .8) BETES.murene(fx, _r.copy(q).addScaledVector(d, -.5), d, 1.05 * Math.min(1, j.t * 12) * (1 - Math.max(0, k - .55) * 3), c, t);
  _d.crossVectors(d, UP).normalize(); const hb = V().crossVectors(_d, d);
  for (const z of [0, Math.PI]) { const tr = []; for (let i = 0; i <= 14; i++) { const e = debut + (fin - debut) * (1 - i / 14), u = 1 - Math.min(1, e / l), a = e * 1.9 - t * 24 + z, r = g * 1.55 * (moi ? Math.min(1, .3 + e * .12) : 1); tr.push([o.x + d.x * e + cx * u + (_d.x * Math.cos(a) + hb.x * Math.sin(a)) * r, o.y + d.y * e + bas * u + (_d.y * Math.cos(a) + hb.y * Math.sin(a)) * r, o.z + d.z * e + cz * u + (_d.z * Math.cos(a) + hb.z * Math.sin(a)) * r, .055]); } fx.arche.trace(tr, BLANC, t * 9); }
  if (rnd() < .8) fx._spray(q, _d.copy(d).negate(), 3, 6, 1.5, .06, .4, 13, c, 1);
}

/** Portail : deux disques d'eau qui tournent au sol, reliés dans le temps. Il s'enfonce dans l'un, jaillit de l'autre. */
export function portail(fx, p, t, duree) {
  const w = fx.water, c = tint(p.c), k = p.t / duree;
  for (let j = 0; j < 2; j++) {
    const o = j ? p.b : p.a, vie = j ? Math.min(1, p.t * 5) * Math.min(1, Math.max(0, duree + .35 - p.t) * 5) : Math.min(1, p.t * 7) * Math.min(1, Math.max(0, duree * .62 - p.t) * 6);
    if (vie <= .01) continue;
    const R = 1.05 * vie, s = j ? -1 : 1, ouv = j ? Math.min(1, Math.max(0, k - .3) * 5) * (1 - Math.max(0, k - 1.02) * 5) : Math.min(1, p.t * 5) * (1 - Math.max(0, k - .4) * 7);
    if (!p.cap) p.cap = V(p.b.x - p.a.x, 0, p.b.z - p.a.z).normalize();
    BETES.huitre(fx, _r.set(o.x, o.y + .02, o.z), _d.copy(p.cap).multiplyScalar(s), 1.22 * vie, c, t, Math.max(0, Math.min(1, ouv)));
    w.ring.put(o.x, o.y + .05, o.z, 0, 1, 0, R, R, R * .4, ...BLANC, 1, 0, .4, t * 5 * s);
    w.ring.put(o.x, o.y + .04, o.z, 0, 1, 0, R * 1.1, R * 1.1, R * .4, ...c, 1, 0, .7, -t * 3 * s);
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
  fx.eau.dome(p.x, p.y, p.z, r, r, k, .26 + .24 * use); fx.eau.dome(p.x, p.y, p.z, r, -r * .75, k, .2);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + t * .8, b = r * (1 + .05 * Math.sin(t * 7 + i * 2)); fx.water.bead.put(p.x + Math.cos(a) * b, p.y - .08, p.z + Math.sin(a) * b, 0, 1, 0, .13, .13, .09, ...(i % 2 ? k : BLANC), 1); } // bord festonné
  for (let i = 0; i < 6; i++) { // tentacules qui traînent derrière la cloche
    const a = i / 6 * TAU + t * .8, v = c.body.vel, tr = [];
    for (let q = 0; q <= 6; q++) { const u = q / 6, w = Math.sin(t * 8 - q * .9 + i) * .13 * u; tr.push([p.x + Math.cos(a) * (r * .96 + w) - v.x * .035 * u, p.y - .1 - u * .75, p.z + Math.sin(a) * (r * .96 + w) - v.z * .035 * u, .065 * (1 - u * .7)]); }
    fx.arche.trace(tr, i % 2 ? VIOLET : k, i * 2 + t);
  }
  if (rnd() < .12) { const a = rnd() * TAU, b = rnd() * TAU; fx.arc(_r.set(p.x + Math.cos(a) * r, p.y + .2, p.z + Math.sin(a) * r), _d.set(p.x + Math.cos(b) * r * .7, p.y + .75, p.z + Math.sin(b) * r * .7), '#c9f7ff'); }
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
    for (let i = c.isLocal ? 11 : 0; i < 19; i++) {
      const u = i / 18, x = (.35 + 1.75 * u) * s * o, y = .2 + Math.sin(u * 2.4) * .34 + Math.sin(t * 6 - u * 2) * .13 * u - (c.isLocal ? .5 : 0), z = -.55 * u * u + (c.isLocal ? 1.5 : 0), q = .66 * (1 - Math.pow(u, 1.6) * .88);
      w.bete.put(p.x + rx * x + fx_ * z, p.y + y, p.z + rz * x + fz * z, fx_, .12, fz, .15, .045 + .05 * (1 - u), q, ...(i > 16 || i % 6 === 5 ? BLANC : k), 1);
    }
    const x = 2.1 * s * o; fx.sprites.ribbons.streak(p.x + rx * x - fx_ * .5, p.y + .3, p.z + rz * x - fz * .5, fx_, 0, fz, 1.9, .05, BLANC, .03, t * 12);
  }
  if (!c.isLocal) { const tr = []; for (let i = 0; i <= 8; i++) { const u = i / 8; tr.push([p.x - fx_ * (.5 + 1.9 * u) + rx * Math.sin(t * 7 - i * .7) * .22 * u, p.y + .25 - .25 * u, p.z - fz * (.5 + 1.9 * u) + rz * Math.sin(t * 7 - i * .7) * .22 * u, .11 * (1 - u * .85)]); } fx.arche.trace(tr, k, t); } // la queue fouette
  if (rnd() < .35) { _r.set(p.x + rx * (rnd() - .5) * 3.4, p.y - .1, p.z + rz * (rnd() - .5) * 3.4); fx._bead(_r.x, _r.y, _r.z, 0, -1, 0, .5, .05, 8, k, 1); }
}

/** Trois hippocampes d'eau galopent dans la crête de la houle. */
export function houle(fx, w, t) {
  const c = tint(w.owner), d = w.dir, g = Math.min(1, w.age * 6) * Math.max(0, Math.min(1, w.fade * 1.4)); if (g < .05) return;
  for (let i = -1; i < 2; i++) { const s = Math.sin(t * 11 + i * 2.1); _r.set(w.pos.x - d.z * i * 1.25 + d.x * (.45 - Math.abs(i) * .35), w.pos.y + .95 + .16 * s, w.pos.z + d.x * i * 1.25 + d.z * (.45 - Math.abs(i) * .35)); BETES.hippocampe(fx, _r, _d.set(d.x, .12 * s, d.z), (i ? .92 : 1.15) * g, c, t + i); }
  if (rnd() < .6) fx._bead(w.pos.x + (rnd() - .5) * 3 * d.z, w.pos.y + 1.2, w.pos.z + (rnd() - .5) * 3 * d.x, d.x * 5, 2 + rnd() * 2, d.z * 5, .5, .07, 12, rnd() < .5 ? BLANC : c, 1);
}

/** Tuyau d'une Orque vue de l'extérieur. */
export function tuyau(gaine, a, b, c, t, eau) { gaine.put(a, b, c.tuyau, eau ? _encre.setRGB(...tint(c)) : null, .08, t, null); }
/** L'encre du sol tourne et disparaît sous le bout du tuyau. */
export function aspire(fx, c, p, sol, t, eau) {
  if (!eau) { if (rnd() < .2) fx.bubblesAt(_r.set(p.x, sol + .1, p.z), UP, 1, .3); return; }
  const k = tint(c), av = c.isLocal ? 1.75 : 1.05, x = p.x + c.look.x * av + (c.isLocal ? c.look.z * .5 : 0), z = p.z + c.look.z * av - (c.isLocal ? c.look.x * .5 : 0);
  for (let i = 0; i < 3; i++) { const u = (t * 2.2 + i / 3) % 1, r = 1.15 * (1 - u) + .1; fx.water.ring.put(x, sol + .05 + .05 * u, z, 0, 1, 0, r, r, .18, ...(i === 1 ? BLANC : k), 1, 0, .55 * u + .15, 0); }
  for (let i = 0; i < 8; i++) { const u = (t * 1.7 + i / 8) % 1, a = i * 2.4 + u * 6, r = 1.1 * (1 - u) + .06; fx.water.bead.put(x + Math.cos(a) * r, sol + .07 + .3 * u * u, z + Math.sin(a) * r, -Math.sin(a), .3 * u, Math.cos(a), .06, .05, .16, ...(i % 3 ? k : BLANC), 1); }
}
