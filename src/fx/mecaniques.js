// Mouvements et mécaniques proposés, joués sur le plateau. « dejaLa » : déjà dans le jeu.
import { BLANC, rgb } from './encre.js';
import { V, UP, lisse, sortie, bille, cercle, colonne } from './competences.js';
import { WEAPONS } from '../game/weapons.js';
import { EQUIPE, RAYON } from '../render/plateau.js';

const rnd = Math.random, TAU = Math.PI * 2;
const piste = (P, x0, x1, z, c, r = .8) => { for (let x = x0; x <= x1; x += .7) P.sol.tache(x, -z, r, c); };
const CHUTE = (k) => k * k;

/** Grimpeur collé à la face ouest (x-) d'un mur, de bas en haut. */
function grimpe(P, a, x, z, y0, y1, dur, attente = 0) {
  P.apres(attente, () => { a.body.climb = true; a.body.wallN.set(-1, 0, 0); a.look.set(1, 0, 0); });
  a.va([x - RAYON, z, y1], dur, { attente, ease: (k) => k });
}

export const MOUVEMENTS = [
  { id: 'paroi', nom: 'Accroche au mur', dejaLa: true, texte: 'L’ancienne pose est jetée. Le ventre se plaque au mur, six ventouses s’étalent en étoile et grimpent une par une. À l’arrêt, il reste collé et respire.', plus: 'Refait dans le jeu : chaque ventouse claque et laisse une empreinte, l’eau coule sous le corps.', dur: 6, cam: [[-6.4, 3.6, 5.2], [-.3, 2.5, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-4, 0] }), m = P.bloc([1.5, 0, 0, 3, 5.4, 6], { peint: 'ouest' });
      for (let y = -2.6; y < 2.6; y += .45) m.toile.tache((rnd() - .5) * .4, y, 1, a.c); piste(P, -4, 0, 0, a.c);
      a.body.surf = true; a.va([-.55, 0], .5); P.apres(.5, () => { a.body.surf = false; });
      grimpe(P, a, 0, 0, 0, 1.9, 1.1, .5); grimpe(P, a, 0, .01, 1.9, 1.9, 1.7, 1.62); grimpe(P, a, 0, 0, 1.9, 4.2, 1.1, 3.35);
      P.apres(4.5, () => { a.body.climb = false; P.E.gerbe(V(0, 5.2, 0), 8, 2.6, 5, .1, 1, a.c, 0); }); a.pose('salto', .55, { attente: 4.5 }); a.va([1.4, 0, 5.4], .6, { attente: 4.5, saut: 1.2 });
    } },
  { id: 'elan', nom: 'Élan mural', touche: 'Maintenir Espace au mur', texte: 'Collé au mur, tu te comprimes comme un ressort, puis tu fuses jusqu’en haut et tu sors en salto. Pendant le jaillissement, tu encaisses 30 % de moins.', plus: 'Le moyen de surprendre quelqu’un posté sur un toit.', dur: 4.6, cam: [[-6.6, 3.8, 5.4], [.2, 3.2, 0]],
    jouer(P) {
      const a = P.acteur(0, { pos: [-.55, 0, .6] }), m = P.bloc([1.5, 0, 0, 3, 5, 6], { peint: 'ouest' }), { E } = P; for (let y = -2.4; y < 2.5; y += .45) m.toile.tache((rnd() - .5) * .4, y, 1, a.c);
      grimpe(P, a, 0, 0, .6, .9, 1.3); P.suite(1.1, (t, dt, k) => { cercle(P, -.06, 1.45, 0, 1, 0, 0, 1.5 - k * .8, k > .8 ? BLANC : a.c, .3); for (let i = 0; i < 2; i++) { const q = rnd() * TAU; E.goutte(-.2, 1.45 + Math.sin(q) * 1.4, Math.cos(q) * 1.4, 0, -Math.sin(q) * 5, -Math.cos(q) * 5, .24, .07, 0, i ? a.c : BLANC); } }, .2);
      P.apres(1.35, () => { E.etoile(V(-.4, 1.2, 0), 1); for (let i = 0; i < 3; i++) E.anneau(V(-.08, 1.2 + i * .5, 0), .3, 1.6, .35, i % 2 ? BLANC : a.c, V(1), i * .05); });
      a.va([-.55, 0, 4.4], .28, { attente: 1.36 }); P.suite(.3, () => { for (let i = 0; i < 4; i++) E.goutte(-.3, a.pos.y - .6, (rnd() - .5) * .7, -1, -4, 0, .5, .12, 10, i % 2 ? a.c : BLANC); m.toile.tache(0, a.pos.y - 2.5, 1, a.c); }, 1.36);
      P.apres(1.64, () => { a.body.climb = false; a.protege = true; E.gerbe(V(0, 5, 0), 12, 4, 6, .14, 1.4, a.c, 0); E.couronne(V(-.3, 4.9, 0), .4, 1.6, 1, .35, a.c); });
      a.va([1.6, 0, 5], .85, { attente: 1.64, saut: 2.2 }); a.pose('salto', .8, { attente: 1.66 }); P.apres(2.5, () => { a.protege = false; E.couronne(V(1.6, 5.02, 0), .3, 1.2, .4, .3, a.c); });
    } },
  { id: 'roulade', nom: 'Roulade d’encre', touche: 'Ctrl + direction, en surf', texte: 'En pleine glisse, tu changes de direction d’un coup en roulant. La première demi-seconde est protégée par une couche d’encre.', plus: 'Deux roulades d’affilée au maximum, la seconde plus courte.', dur: 3.6, cam: [[0, 5, 9.5], [0, .5, 0]],
    jouer(P) {
      const a = P.acteur(1, { pos: [-6, 1.4] }), { E } = P; piste(P, -6.5, 2.4, 1.4, a.c, 1); for (let k = 0; k < 9; k++) P.sol.tache(1.6 - k * .35, -1.4 + k * .45, 1, a.c);
      a.body.surf = true; a.va([1.4, 1.4], .85); const d = V(-.6, 0, -.8);
      P.apres(.85, () => { a.look.copy(V(-1, 0, -.6).normalize()); a.protege = true; E.couronne(V(1.4, .02, 1.4), .4, 1.6, .8, .3, a.c); for (let i = 0; i < 9; i++) E.jet(V(1.6, .1, 1.4 + (i - 4) * .2), 4 + rnd() * 2, 3 + rnd() * 2, 1 + rnd(), .13, 1, i % 3 ? a.c : BLANC, 0); });
      a.pose('roulade', .5, { attente: .85, dir: d }); a.va([-1.4, -2.2], .5, { attente: .86, ease: sortie });
      P.suite(.5, (t) => { const p = a.pos; for (let i = 0; i < 10; i++) { const q = i / 10 * TAU + t * 26, r = .72; bille(P, p.x + Math.cos(q) * r * .6, p.y + Math.sin(q) * r, p.z + Math.cos(q) * r * .8, -Math.sin(q) * .6, Math.cos(q), -Math.sin(q) * .8, .1, .28, i % 2 ? a.c : BLANC); } }, .86);
      P.apres(1.4, () => { a.protege = false; }); a.va([-4.6, -3], .8, { attente: 1.4 });
    } },
  { id: 'supersaut', nom: 'Super-saut', touche: 'M puis clic sur un allié', texte: 'Depuis la carte, tu t’envoles vers un allié. Un cercle prévient tout le monde de l’endroit où tu atterris, une seconde avant.', plus: 'Pour revenir au combat vite. Risqué si l’ennemi voit le cercle.', dur: 4.8, cam: [[0, 5.2, 15], [0, 3.2, 0]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-7, 0] }), b = P.acteur(1, { pos: [6.4, 1.2], vers: [1, .2] }), { E } = P;
      a.pose('charge', .8); P.suite(.8, (t, dt, k) => { cercle(P, -7, .06, 0, 0, 1, 0, 1.6 - k, BLANC, .35); });
      P.apres(.8, () => { E.etoile(V(-7, .6, 0), 1.2); E.couronne(V(-7, .02, 0), .5, 2.2, 1.6, .45, a.c); E.gerbe(V(-7, .2, 0), 12, 4, 8, .15, 1.4, a.c, 0); });
      a.va([5, 0], 1.9, { attente: .8, saut: 6.4, ease: (k) => k }); a.pose('salto', 1.9, { attente: .8 });
      P.suite(1.9, (t, dt, k) => { for (let i = 0; i < 3; i++) E.goutte(a.pos.x, a.pos.y, (rnd() - .5) * .3, 0, 0, 0, .7, .13, 1, i ? a.c : BLANC); cercle(P, 5, .06, 0, 0, 1, 0, 1.9 - 1.3 * k, a.c, .25); cercle(P, 5, .06, 0, 0, 1, 0, 1.9, BLANC, .12); bille(P, 5, 2.2 + .15 * Math.sin(t * 9), 0, 0, -1, 0, .2, .4, a.c); }, .8);
      P.apres(2.7, () => { E.etoile(V(5, .4, 0), 1.2); E.couronne(V(5, .02, 0), .5, 2, 1.2, .4, a.c); E.gerbe(V(5, .2, 0), 11, 5, 4, .13, 1, a.c, 0); E.peindre(V(5), 1.6, a.c); a.look.set(1, 0, 0); }); a.mitraille(1.2, 3);
    } },
  { id: 'salto', nom: 'Vrille aérienne', touche: 'Espace deux fois en l’air', texte: 'En plein saut, une vrille sur le côté. Tu tires pendant la rotation, avec une précision parfaite une demi-seconde.', plus: 'Récompense celui qui saute au bon moment au lieu de sauter tout le temps.', dur: 3.4, cam: [[-3, 3.4, 9], [0, 1.6, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-3, 2], arme: 0 }), b = P.acteur(2, { pos: [7, 0], vers: [-1, 0], equipe: 2 }), { E } = P;
      P.apres(.2, () => E.couronne(V(-3, .02, 2), .3, 1.1, .5, .3, a.c)); a.va([-1.4, 2, 1.9], .4, { attente: .2, ease: sortie });
      P.apres(.6, () => { E.anneau(V(-1.4, 2, 2), .4, 1.6, .35, BLANC, V(0, .3, 1).normalize()); E.etoile(V(-1.4, 2.2, 2), .5, a.c); }); a.pose('salto', .75, { attente: .6, dir: V(0, 0, -1) }); a.va([-.6, -2, 0], .95, { attente: .6, saut: 1 });
      P.suite(.75, (t) => { const p = a.pos; for (let i = 0; i < 8; i++) { const q = i / 8 * TAU + t * 17; bille(P, p.x + .2 * Math.cos(q), p.y + Math.sin(q) * .95, p.z + Math.cos(q) * .95, 0, Math.cos(q), -Math.sin(q), .07, .3, i % 2 ? a.c : BLANC); } a.vers(b.pos); }, .6);
      a.mitraille(.9, .7);
    } },
  { id: 'mural', nom: 'Saut mural', touche: 'Espace contre un mur', texte: 'Tu prends appui sur un mur sec, même non peint, et tu repars à l’opposé. Deux murs face à face te font monter en zigzag.', plus: 'Marche là où l’accroche au mur ne marche pas.', dur: 4, cam: [[0, 3.2, 10], [0, 2.7, 0]],
    jouer(P) {
      const a = P.acteur(0, { pos: [-1.6, 1.6] }), { E } = P; P.bloc([-3.2, 0, 0, 1.4, 5, 3]); P.bloc([3.2, 0, 0, 1.4, 5.4, 3]);
      const pts = [[1.95, 1.4], [-1.95, 2.8], [1.95, 4.1], [3.2, 5.4]]; let t = .3;
      a.va([-1.6, 0], .3); pts.forEach(([x, y], i) => { const at = t; a.va([x, 0, y], .42, { attente: at, saut: .55 }); P.apres(at, () => { a.look.set(Math.sign(x), .1, 0).normalize(); if (i) { const px = pts[i - 1][0], py = pts[i - 1][1] + .5, n = V(-Math.sign(px)); const q = V(px + Math.sign(px) * .52, py, 0); E.anneau(q, .2, 1.3, .35, BLANC, n); E.anneau(q, .1, .9, .4, a.c, n, .05); P.fx._spray(q, n, 16, 5, 1.6, .08, .4, 12, a.c, 1); } else E.couronne(V(-1.6, .02, 0), .3, 1.1, .5, .3, a.c); }); a.pose('roulade', .3, { attente: at + .02 }); t += .45; });
    } },
  { id: 'glissade', nom: 'Glissade sous les tirs', touche: 'Ctrl en courant', texte: 'Tu te couches et files 5 m au ras du sol, sans avoir besoin de peinture. Tu passes sous les tirs et sous les barres.', plus: 'Plus lente que le surf, mais possible partout.', dur: 3.4, cam: [[-1, 2.4, 8.4], [.4, .8, 0]],
    jouer(P) {
      const a = P.acteur(2, { pos: [-6, 0], arme: 1 }), b = P.acteur(0, { pos: [7, 0], vers: [-1, 0], equipe: 2, arme: 5 }), { E } = P; P.bloc([.6, 1.15, 0, .7, .7, 4]); b.look.set(-1, .035, 0).normalize(); b.mitraille(1.6, .4); a.invincible = true;
      a.va([-2.6, 0], .55); a.pose('ruee', .75, { attente: .55 }); a.va([3.4, 0], .75, { attente: .55, ease: (k) => 1 - (1 - k) ** 1.7 });
      P.suite(.75, (t, dt, k) => { a.corpsBas = 1; const p = a.pos; a.model.root.position.y = .42; for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1; E.goutte(p.x - .4, .08, s * .35, -2 - rnd() * 3, 1.5 + rnd() * 2, s * (1.5 + rnd() * 2), .35, .09, 13, i > 1 ? BLANC : a.c); } P.sol.tache(p.x, 0, .4, a.c); }, .55);
      a.mitraille(1.2, 1.5);
    } },
  { id: 'planeur', nom: 'Bras-parapluie', touche: 'Maintenir Espace en descente', texte: 'Tes bras s’ouvrent en corolle et tu descends en planant, en laissant tomber une pluie d’encre sous toi.', plus: 'Traverse les vides en peignant. Tu es lent, donc une cible facile.', dur: 4.8, cam: [[0, 4, 12], [0, 2.3, 0]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-6, 0, 4] }), { E } = P; P.bloc([-6.6, 0, 0, 2.6, 4, 3]);
      a.va([-3.8, 0, 5], .5, { attente: .2, saut: .7 }); a.va([5.5, 0, 0], 3.1, { attente: .72 }); a.body.grounded = false;
      P.suite(3.1, (t, dt) => { const p = a.pos; a.body.grounded = false; P.fx.eau.dome(p.x, p.y + .5, p.z, 1.25 + .05 * Math.sin(t * 7), .75, a.c, .8); cercle(P, p.x, p.y + .52, p.z, 0, 1, 0, 1.25, BLANC, .25); for (let i = 0; i < 8; i++) { const q = i / 8 * TAU; bille(P, p.x + Math.cos(q) * .8, p.y + .25, p.z + Math.sin(q) * .8, Math.cos(q) * .75, .6, Math.sin(q) * .75, .045, .5, i % 2 ? BLANC : a.c); } if (rnd() < dt * 22) { const x = p.x + (rnd() - .5) * 1.6, z = (rnd() - .5) * 1.6; E.jet(V(x, p.y - .3, z), 1, 0, 0, .08, 1.4, a.c, 0, 12); } }, .72);
    } },
  { id: 'ricochet', nom: 'Ricochet', touche: 'Espace au bord d’une flaque', texte: 'En sortant d’une flaque à pleine vitesse, tu rebondis au ras du sol comme un galet, trois fois, et chaque rebond peint un rond.', plus: 'Trois ronds : une piste pour tes alliés derrière toi.', dur: 3.6, cam: [[.5, 3.2, 10.5], [.5, .8, 0]],
    jouer(P) {
      const a = P.acteur(1, { pos: [-7, 0] }), { E } = P; piste(P, -7.5, -3.4, 0, a.c, 1); a.body.surf = true; a.va([-3, 0], .5); P.apres(.5, () => { a.body.surf = false; });
      [[-3, .2, .42, 1.3], [.2, 3, .38, .9], [3, 5.2, .34, .55]].forEach(([x0, x1, d, h], i) => { const at = .5 + [0, .42, .8][i]; P.apres(at, () => { E.couronne(V(x0, .02, 0), .4, 1.6 - i * .2, .9, .35, a.c); E.anneau(V(x0, .05, 0), .3, 2.2, .45, BLANC); E.gerbe(V(x0, .1, 0), 7, 3, 4, .1, 1, a.c, 0); E.peindre(V(x0), 1.3, a.c); }); a.va([x1, 0], d, { attente: at, saut: h }); a.pose('ruee', d, { attente: at }); });
      a.va([6.2, 0], .3, { attente: 1.65, ease: sortie });
    } },
  { id: 'glisse', nom: 'Surf à deux', touche: 'Maj près d’un allié en surf', texte: 'Tu t’accroches derrière un allié qui surfe. Il conduit, tu tires. À deux, la vague est plus haute et plus rapide.', plus: 'Demande de la coordination : si le pilote tombe, vous tombez tous les deux.', dur: 4, cam: [[-1, 3.6, 10], [.4, .8, 0]],
    jouer(P) {
      const a = P.acteur(2, { pos: [-8, 0] }), b = P.acteur(4, { pos: [-8.9, .1], arme: 5 }), c = P.acteur(0, { pos: [7.5, -2.6], vers: [-1, .2], equipe: 2 }), { E } = P; piste(P, -9, 9, 0, a.c, 1.2);
      a.va([7, 0], 2.6, { ease: lisse }); b.va([6, .1, .35], 2.6, { ease: lisse }); a.body.surf = b.body.surf = true; b.mitraille(1.9, .5);
      P.suite(2.6, (t, dt) => { b.vers(c.pos); const p = a.pos; P.fx.eau.crest(V(p.x - 1.7, 0, 0), V(1), 1.9, 1.35, a.c, .9); for (const s of [-1, 1]) E.goutte(p.x - .6, .1, s * .9, 1, 2.5 + rnd() * 2, s * 3, .4, .11, 13, rnd() < .4 ? BLANC : a.c); });
      P.apres(2.6, () => { a.body.surf = b.body.surf = false; });
    } },
];

/** Bombe : boule d'encre qui rebondit ou se colle, puis éclate. */
function bombe(P, a, { de, v, vie, colle, r = 2.4 }) {
  const { E } = P, p = V(...de), s = V(...v); let pose = false, t0 = 0;
  P.suite(vie, (t, dt, k) => {
    if (!pose) { s.y -= 16 * dt; p.addScaledVector(s, dt); if (p.y < .28) { p.y = .28; E.anneau(V(p.x, .05, p.z), .2, .9, .25, BLANC); if (colle) pose = true; else { s.y = Math.abs(s.y) * .45; s.x *= .62; } } if (colle && P.mur && p.x > P.mur) { p.x = P.mur; pose = true; E.anneau(p.clone(), .2, 1, .3, BLANC, V(-1)); } }
    const f = .26 * (1 + .25 * k + .09 * Math.sin(k * k * 90)), clair = Math.sin(k * k * 90) > .3 && k > .4;
    bille(P, p.x, p.y, p.z, 0, 1, 0, f, f, clair ? BLANC : a.c); for (let i = 0; i < 3; i++) { const q = i / 3 * TAU + t * 5; cercle(P, p.x, p.y, p.z, Math.cos(q), .4, Math.sin(q), f * 1.15, BLANC, .3); }
    if (!pose && rnd() < dt * 50) E.goutte(p.x, p.y, p.z, 0, 0, 0, .35, .08, 6, a.c);
    P.fx.mark(V(p.x), r * k, a.c);
    if (k >= 1) { const q = p.clone(); E.etoile(q, 1.7, BLANC, 16); E.boule(q, { r0: .3, r1: r * .95, vie: .38, c: a.c, trou: [.0, 1], clair: 1, bosse: .1 }); E.gerbe(q, 16, 6.8, 6, .16, 1.3, a.c, 0); E.couronne(V(q.x, .02, q.z), .6, r, 1.5, .42, a.c); E.anneau(V(q.x, .05, q.z), .5, r * 1.5, .45, BLANC); E.peindre(V(q.x, 0, q.z), r, a.c); P.onExplosion({ team: a.team, shooter: a }, q, r, 170); }
  });
}

export const MECANIQUES = [
  { id: 'chute', nom: 'Chute des tirs', dejaLa: true, texte: 'Chaque tir vole en trois temps : tout droit (blanc), l’eau freine (jaune), puis elle retombe (orange) en perdant des dégâts. À longue portée, il faut viser au-dessus.', plus: 'Déjà branché sur les neuf armes. Les robots en tiennent compte.', dur: 4.6, regle: true, cam: [[-16.5, 2.4, 17], [-16.5, 2.6, 0]],
    jouer(P) { const a = P.acteur(4, { pos: [-30, 0], arme: 5 }); P.tracer = true; const w = { ...WEAPONS[5], spread: 0 }; [0, .5, 1, 1.5].forEach((t, i) => P.apres(.3 + t, () => { a.look.set(1, i * .07, 0).normalize(); a.tire(0, a.look, w); })); [10, 20, 30].forEach((x, i) => P.acteur(i, { pos: [x - 30, -1.6], vers: [-1, 0], equipe: 2 })); } },
  { id: 'hitscan', nom: 'Vrai hitscan', touche: 'Espadon', texte: 'Le hitscan, c’est un tir qui touche à l’instant où tu cliques : pas de temps de vol, pas de chute. Devant, le rayon arrive tout de suite. Derrière, un tir normal part au même moment et met un quart de seconde.', plus: 'Aujourd’hui l’Espadon file à 170 m/s, presque un hitscan. Ce choix le rendrait instantané, donc plus facile.', dur: 3.6, cam: [[9, 5, 17], [9, .9, 0]],
    jouer(P) {
      const a = P.acteur(0, { pos: [0, 2], arme: 2 }), b = P.acteur(1, { pos: [0, -2], arme: 0 }), c = P.acteur(2, { pos: [18, 2], vers: [-1, 0], equipe: 2 }), d = P.acteur(3, { pos: [18, -2], vers: [-1, 0], equipe: 2 }), { E } = P; b.look.set(1, .035, 0).normalize();
      P.suite(.6, (t, dt, k) => { a.charge = k; a.vise = true; }); const feu = () => { a.charge = 0; a.model.fire(2); const p = V(17.4, .85, 2); P.suite(.32, (t, dt, k) => { for (let i = 0; i < 34; i++) { const u = i / 33, r = .09 * (1 - k); bille(P, .9 + 16.5 * u, .85, 2 + .12 * k * Math.sin(u * 40), 1, 0, 0, r, .3, i % 3 ? a.c : BLANC); } for (let i = 0; i < 9; i++) cercle(P, 1.4 + i * 1.9, .85, 2, 1, 0, 0, .12 + k * .5, BLANC, .3 * (1 - k)); }); E.etoile(p, 1.3); P.onProjectileHit({ pos: p, shooter: a }, c, 100, V(1)); };
      P.apres(.62, feu); P.apres(.62, () => b.tire(0, b.look, { ...WEAPONS[0], spread: 0 })); P.apres(1.1, () => b.tire(0, b.look, { ...WEAPONS[0], spread: 0 }));
    } },
  { id: 'bombe', nom: 'Bombe à rebond', touche: 'F', texte: 'Une boule d’encre qui rebondit et roule, puis éclate après 1,2 seconde. Le cercle au sol montre jusqu’où ça touche.', plus: 'Coûte 60 % de ta pression : c’est soit la bombe, soit tes tirs.', dur: 3.8, cam: [[-.5, 4, 11], [.6, 1, 0]],
    jouer(P) { const a = P.acteur(0, { pos: [-5.5, 0] }); P.acteur(4, { pos: [2.4, .6], vers: [-1, 0], equipe: 2 }); P.acteur(2, { pos: [4.6, -1], vers: [-1, 0], equipe: 2 }); a.pose('incante', .4); P.apres(.25, () => bombe(P, a, { de: [-5, 1.2, 0], v: [7.4, 5.4, 0], vie: 1.35 })); } },
  { id: 'colle', nom: 'Bombe ventouse', touche: 'F (au choix avec la bombe à rebond)', texte: 'Celle-ci se colle où elle touche, mur ou plafond, et explose après 2 secondes. Elle fait fuir plus qu’elle ne tue.', plus: 'Idéale pour bloquer une porte.', dur: 4.6, cam: [[-1.6, 4, 10.5], [1, 1.2, 0]],
    jouer(P) { const a = P.acteur(1, { pos: [-5.5, 0] }); P.bloc([4, 0, 0, 1.6, 3.4, 5], { peint: 'ouest' }); P.mur = 2.95; const b = P.acteur(3, { pos: [1.6, 1.6], vers: [1, 0], equipe: 2 }); a.pose('incante', .4); P.apres(.25, () => bombe(P, a, { de: [-5, 1.2, 0], v: [11, 5.4, 0], vie: 2.4, colle: true, r: 2.8 })); P.apres(1.3, () => b.look.set(-1, 0, .4).normalize()); b.va([-1.6, 3.8], 1, { attente: 1.35 }); } },
  { id: 'collante', nom: 'Encre ennemie collante', touche: 'Automatique', texte: 'Marcher dans l’encre adverse te ralentit de moitié, te grignote et t’empêche de sauter haut. Tu dois peindre ton chemin.', plus: 'Rend la peinture vraiment utile, comme dans Splatoon. Change beaucoup le rythme.', dur: 4.6, cam: [[0, 3.6, 9.5], [0, .7, 0]],
    jouer(P) { const a = P.acteur(0, { pos: [-6, .3] }), { E } = P, c2 = rgb(EQUIPE[1]); for (let x = -2.4; x < 4; x += .9) for (let z = -1; z <= 1.6; z += .9) P.sol.tache(x, -z, 1, c2); a.va([-2.9, .3], .75); a.va([1.4, .3], 3.1, { attente: .75 });
      P.suite(3.1, (t, dt) => { const p = a.pos; for (let i = 0; i < 6; i++) { const q = i / 6 * TAU, h = .5 * Math.abs(Math.sin(t * 5 + i)); bille(P, p.x + Math.cos(q) * .55, h * .5, p.z + Math.sin(q) * .55, -Math.cos(q) * .3, .95, -Math.sin(q) * .3, .06, h * .5 + .05, c2); } if (rnd() < dt * 12) E.anneau(V(p.x, .05, p.z), .3, .9, .3, c2); if (rnd() < dt * 9) E.goutte(p.x + (rnd() - .5), .2, p.z + (rnd() - .5) * .8, 0, 2, 0, .6, .09, 2, BLANC); }, .75);
      [1.3, 2, 2.7, 3.4].forEach((t) => P.apres(t, () => { a.model.hit(); P.chiffres?.(a.pos, 3, false); })); } },
  { id: 'recharge', nom: 'Recharge en plongée', dejaLa: true, texte: 'Sous ta propre encre, ta pression remonte trois fois plus vite et tu deviens presque invisible. Seules les rides te trahissent.', plus: 'Déjà dans le jeu ; ajout proposé : les bulles qui remontent et le « plop » quand c’est plein.', dur: 4.4, cam: [[-2, 3.4, 8.4], [0, .7, 0]],
    jouer(P) { const a = P.acteur(4, { pos: [-4, 0] }), { E } = P; piste(P, -4.5, 4.5, 0, a.c, 1.3); a.mitraille(.7); P.apres(.85, () => { a.body.dive = true; E.couronne(V(-4, .02, 0), .4, 1.4, .8, .35, a.c); }); a.va([2.5, 0], 2.1, { attente: .95, ease: lisse });
      P.suite(2.1, (t, dt, k) => { const p = a.pos; for (let i = 0; i < 8; i++) if (i / 8 < k) { const q = -Math.PI / 2 + i / 8 * TAU; bille(P, p.x + Math.cos(q) * .95, .9 + .06 * Math.sin(t * 6 + i), p.z + Math.sin(q) * .95, 0, 1, 0, .11, .11, i % 2 ? BLANC : a.c); } if (rnd() < dt * 26) E.goutte(p.x + (rnd() - .5) * 1.2, .1, p.z + (rnd() - .5) * 1.2, 0, 1.6 + rnd(), 0, .6, .07, -1, BLANC); }, .95);
      P.apres(3.1, () => { a.body.dive = false; const p = a.pos; E.etoile(p.clone(), .7); E.anneau(V(p.x, .9, 0), 1, 1.7, .3, BLANC); E.gerbe(V(p.x, .1, 0), 9, 3, 6, .12, 1, a.c, 0); }); a.mitraille(1, 3.3); } },
  { id: 'gardee', nom: 'Charge gardée', touche: 'Maj, charge pleine', texte: 'Avec l’Espadon et le Fugu, tu peux plonger sans perdre ta charge. Elle tourne autour de toi 1,5 seconde, puis tu ressors et tu tires.', plus: 'Le geste des bons tireurs d’élite.', dur: 4.4, cam: [[-1.5, 3.4, 10], [1.2, .9, 0]],
    jouer(P) { const a = P.acteur(3, { pos: [-5.4, 0], arme: 2 }), { E } = P; P.acteur(0, { pos: [7, 0], vers: [-1, 0], equipe: 2 }); piste(P, -6, -.4, 0, a.c, 1.2); P.suite(.8, (t, dt, k) => { a.vise = true; a.charge = k; }); P.apres(.85, () => { a.body.dive = true; E.couronne(V(-5.4, .02, 0), .4, 1.3, .7, .3, a.c); }); a.va([-1, 0], 1.3, { attente: .9, ease: lisse });
      P.suite(1.35, (t) => { const p = a.pos; for (let i = 0; i < 4; i++) { const q = t * 13 + i * TAU / 4; bille(P, p.x + Math.cos(q) * .9, .45, p.z + Math.sin(q) * .9, -Math.sin(q), 0, Math.cos(q), .09, .3, i % 2 ? BLANC : a.c); } cercle(P, p.x, .45, p.z, 0, 1, 0, .9, BLANC, .14); }, .9);
      P.apres(2.25, () => { a.body.dive = false; a.charge = 1; a.vise = true; E.gerbe(V(a.pos.x, .1, 0), 9, 2.6, 5, .11, 1, a.c, 0); }); P.apres(2.55, () => { a.tire(1); a.charge = 0; }); } },
  { id: 'taches', nom: 'Écran éclaboussé', touche: 'Automatique', texte: 'Quand tu prends des dégâts, l’encre adverse gicle sur les bords de ton écran, du côté d’où vient le tir, et coule en séchant.', plus: 'On sait tout de suite d’où ça vient. Le centre reste toujours dégagé.', dur: 3.8, ecran: true, cam: [[-7.6, 2.2, .9], [6, .9, 0]],
    jouer(P) { const a = P.acteur(1, { pos: [-5.4, 0] }), b = P.acteur(4, { pos: [6, -.6], vers: [-1, .05], equipe: 2 }); a.invincible = false; a.increvable = true; b.mitraille(1.6, .5); P.touche = () => P.gicle?.(EQUIPE[1]); } },
];
export { colonne, CHUTE, UP };
