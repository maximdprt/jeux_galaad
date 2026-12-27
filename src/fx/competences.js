// Compétences proposées : les pistes E à M des planches de Maxim, puis six autres, jouées sur le plateau (src/render/plateau.js). Rien n'est encore branché dans le jeu :
// Maxim choisit dans l'atelier, puis la compétence retenue passe dans moves.js.
// jouer(P) compose la scène ; cam : [œil, regard] ; dur : durée de la boucle.
import * as THREE from 'three';
import { BLANC, rgb } from './encre.js';
import { vortex } from './techniques.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), rnd = Math.random, TAU = Math.PI * 2;
const EAU = rgb('#18b4ee'), V2 = rgb('#ffbe41');
const lisse = (k) => k * k * (3 - 2 * k), sortie = (k) => 1 - (1 - k) ** 3;
export const bille = (P, x, y, z, dx, dy, dz, r, l, c) => P.fx.water.bead.put(x, y, z, dx, dy, dz, r, r, l, c[0], c[1], c[2], 1);
export const cercle = (P, x, y, z, dx, dy, dz, r, c, e = .4) => P.fx.water.ring.put(x, y, z, dx, dy, dz, r, r, r, c[0], c[1], c[2], 1, 0, e, 0);

/** Colonne d'eau tressée, de y0 à h. */
export function colonne(P, x, y0, z, h, r, t, c) {
  const n = 12;
  for (let i = 0; i < n; i++) for (let b = 0; b < 3; b++) {
    const u = i / (n - 1), a = b * TAU / 3 + u * 4 - t * 15, q = r * (.62 + .25 * Math.sin(t * 20 + i));
    bille(P, x + Math.cos(a) * q * .55, y0 + h * u, z + Math.sin(a) * q * .55, Math.sin(a) * .35, .93, -Math.cos(a) * .35, q * .62, h / n * .8 + .1, (i + b) % 4 === 1 ? BLANC : c);
  }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t * 5, q = r * (1.1 + .25 * Math.sin(t * 17 + i * 2)); bille(P, x + Math.cos(a) * q, y0 + h + .08 * Math.sin(t * 22 + i), z + Math.sin(a) * q, Math.cos(a) * .8, .6, Math.sin(a) * .8, r * .42, r * .6, i % 2 ? c : BLANC); }
}

/** Bras de poulpe géant : `h` hauteur sortie, `pli` 0 debout → 1 abattu vers `d`. */
export function bras(P, x, z, h, pli, t, c, d, gros = .34, graine = 0) {
  let px = x, py = -.1, pz = z; const n = 16, pas = h / n;
  for (let i = 0; i < n; i++) {
    const u = i / n, a = pli * 1.9 * u * u + .22 * Math.sin(t * 5 + u * 5 + graine) * u * (1 - pli * .7), cote = .3 * Math.sin(t * 3.4 + u * 4 + graine) * u * (1 - pli);
    const dx = d.x * Math.sin(a) - d.z * cote, dz = d.z * Math.sin(a) + d.x * cote, dy = Math.cos(a), r = gros * (1 - u * .82);
    const nx = px + dx * pas, ny = Math.max(.08, py + dy * pas), nz = pz + dz * pas;
    bille(P, (px + nx) / 2, (py + ny) / 2, (pz + nz) / 2, dx, dy, dz, r, pas * .8 + r * .35, c);
    if (i > 1 && i % 2 === 0) bille(P, nx + d.x * r * .85, ny + .02, nz + d.z * r * .85, d.x, .1, d.z, r * .36, r * .22, BLANC); // ventouses, face intérieure
    px = nx; py = ny; pz = nz;
  }
}

/** Nappe d'eau verticale dans le plan x = 0, large de `l`, haute de 1 (à étirer). */
function nappeEau(P, l, c) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(l, 1, 40, 8).rotateY(Math.PI / 2).translate(0, .5, 0), new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color(c[0], c[1], c[2]) } },
    vertexShader: 'uniform float uT;varying vec2 q;void main(){q=uv;vec3 p=position;p.x+=(.07*sin(uv.x*26.+uT*7.)+.05*sin(uv.x*11.-uT*4.+uv.y*5.))*(.3+uv.y);p.y+=.025*sin(uv.x*30.-uT*9.)*step(.99,uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: `uniform float uT;uniform vec3 uC;varying vec2 q;
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 h=fract(sin(vec4(dot(i,vec2(12.9,78.2)),dot(i+vec2(1,0),vec2(12.9,78.2)),dot(i+vec2(0,1),vec2(12.9,78.2)),dot(i+1.,vec2(12.9,78.2))))*43758.5);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}
void main(){float f=n(vec2(q.x*26.,q.y*3.-uT*4.2)),g=n(vec2(q.x*60.,q.y*5.-uT*6.));float pli=.5+.5*sin(q.x*26.+uT*7.);
 vec3 c=mix(uC*.55,uC*1.12,f*.75+pli*.35);c=mix(c,vec3(1.15),smoothstep(.72,.8,g*.6+f*.45));c=mix(c,vec3(1.2),smoothstep(.93,.96,q.y+.03*sin(q.x*40.+uT*8.))+smoothstep(.07,.02,q.y-.03*n(vec2(q.x*30.,uT*6.)))*.9);
 gl_FragColor=vec4(c,.86);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }));
  m.visible = false; P.groupe.add(m); return m;
}

export const COMPETENCES = [
  { id: 'brume', lettre: 'E', nom: 'Pas de brume', touche: 'Nimbus, 6 s', texte: 'En plein saut, tu condenses un petit nuage sous toi, tu prends appui dessus et tu repars en diagonale.', plus: 'Un second souffle en l’air. Le nuage reste une seconde : un allié peut s’en servir.', dur: 3.8, cam: [[-.4, 3.8, 10.5], [.2, 2, 0]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-4.6, 0] }), { E } = P; P.apres(.3, () => E.couronne(V(-4.6, .02, 0), .3, 1.1, .5, .3, EAU)); a.va([-1.2, 0, 2.1], .6, { attente: .3, ease: sortie });
      const nuage = (t, dt, k, x, y) => { const g = Math.min(1, t * 9) * (1 - Math.max(0, k - .75) * 4); for (let i = 0; i < 16; i++) { const q = i * 2.4, r = .85 * Math.sqrt((i + .5) / 16), s = (.34 - r * .13) * g * (1 + .06 * Math.sin(t * 9 + i)); bille(P, x + Math.cos(q) * r, y + .06 * Math.sin(i * 1.9), Math.sin(q) * r * .7, 0, 1, 0, s, s * .62, i % 3 ? [.75, .95, 1] : BLANC); } if (rnd() < dt * 30) E.goutte(x + (rnd() - .5) * 1.4, y - .1, (rnd() - .5), 0, -.5, 0, .5, .05, 5, EAU); };
      P.suite(1.6, (t, dt, k) => nuage(t, dt, k, -1.1, 2.02), .72);
      a.pose('charge', .22, { attente: .88 }); P.apres(1.1, () => { E.anneau(V(-1.1, 2.05, 0), .3, 1.9, .35, BLANC); E.etoile(V(-1.1, 2.1, 0), .7, EAU); P.fx._spray(V(-1.1, 2, 0), V(-.6, -.8, 0).normalize(), 22, 6, 1.8, .08, .5, 9, BLANC, 1); });
      a.va([5.2, .8, 0], 1.05, { attente: 1.1, saut: 2 }); a.pose('ruee', .8, { attente: 1.1 }); P.apres(2.15, () => E.couronne(V(5.2, .02, .8), .3, 1.3, .6, .35, EAU));
    } },
  { id: 'aspiration', lettre: 'H', nom: 'Aspiration', touche: 'Atlas, 13 s', texte: 'Tu vises un point jusqu’à 10 m. Un tourbillon y attire les adversaires pendant une seconde, puis les rejette.', plus: 'Fait pour la Manta, la Méduse et le Nautile : tout le monde se retrouve au même endroit.', dur: 4.4, cam: [[-1, 4.8, 10.5], [.8, .8, 0]],
    jouer(P) {
      const a = P.acteur(2, { pos: [-5, 0], arme: 14 }), b = P.acteur(4, { pos: [.4, -1.9], vers: [-1, 0], equipe: 2 }), c = P.acteur(0, { pos: [4.8, 1.4], vers: [-1, 0], equipe: 2 }), { E } = P, x = 2.4;
      a.pose('incante', .5); P.apres(.35, () => vortex(E, V(x, 0, 0), EAU, 1.9, 2.3)); P.suite(1.5, (t, dt, k) => { for (let i = 0; i < 3; i++) cercle(P, x, .2 + i * .28, 0, .06 * Math.cos(t * 9 + i), 1, .06 * Math.sin(t * 9 + i), 2.2 - .5 * i - .6 * k, i === 1 ? EAU : BLANC, .35); }, .45);
      const tourne = (o, a0, r0) => { P.suite(1.15, (t, dt, k) => { const r = r0 + (.55 - r0) * lisse(k), q = a0 + k * 4.6; o.renderPos.set(x + Math.cos(q) * r, o.renderPos.y, Math.sin(q) * r); }, .6); };
      tourne(b, Math.atan2(-1.9, -2), 2.76); tourne(c, Math.atan2(1.4, 2.4), 2.78);
      P.apres(1.85, () => { E.etoile(V(x, .7, 0), 1.3); E.couronne(V(x, .02, 0), .5, 2.4, 1.6, .4, EAU); E.gerbe(V(x, .2, 0), 13, 6, 6, .13, 1.2, EAU, 0); E.anneau(V(x, .05, 0), .4, 3.4, .45, BLANC); }); b.va([-.6, -3.2], .6, { attente: 1.86, saut: 1.6 }); b.pose('salto', .6, { attente: 1.86 }); c.va([5.9, 2], .6, { attente: 1.86, saut: 1.7 }); c.pose('salto', .6, { attente: 1.86 });
    } },
  { id: 'canon', lettre: 'I', nom: 'Canon à poulpe', touche: 'Nimbus, 11 s', texte: 'Tu te gonfles d’eau, puis tu te propulses toi-même en cloche sur 14 m, avec une double hélice d’eau derrière toi.', plus: 'Le cercle d’arrivée se voit une demi-seconde avant : à toi de choisir ton moment.', dur: 4, cam: [[-.3, 4.6, 13], [0, 2, 0]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-6.6, 0] }), { E } = P;
      a.pose('charge', .75, { attente: .15 }); P.suite(.75, (t, dt, k) => { const s = 1 + .35 * k + .03 * Math.sin(t * 40); a.model.root.scale.setScalar(s); for (let i = 0; i < 3; i++) { const q = rnd() * TAU, r = 1.7; E.goutte(-6.6 + Math.cos(q) * r, .3 + rnd(), Math.sin(q) * r, -Math.cos(q) * 7, 0, -Math.sin(q) * 7, .22, .08, 0, i ? EAU : BLANC); } if (k >= 1) a.model.root.scale.setScalar(1); }, .15);
      P.apres(.9, () => { E.etoile(V(-6.6, .6, 0), 1.3); E.couronne(V(-6.6, .02, 0), .5, 2, 1.3, .4, EAU); E.gerbe(V(-6.6, .2, 0), 10, 4.5, 5, .13, 1.1, EAU, 0); }); a.pose('ruee', 1.2, { attente: .9 }); a.va([6, 0], 1.2, { attente: .9, saut: 3.6 });
      const trace = []; P.suite(1.5, (t, dt, k) => { if (t < 1.2) trace.push(a.pos.clone()); if (t > .5) trace.shift(); const n = trace.length; for (let b = 0; b < 4; b++) for (let i = 1; i < n; i += 2) { const p = trace[i], o = trace[i - 1], d = V().subVectors(p, o), l = d.length() || 1, q = b * TAU / 4 + i * .42 - t * 5, r = .75 * (i / n) ** .5, N = V(-d.y / l, d.x / l, 0); bille(P, p.x + N.x * Math.cos(q) * r, p.y + N.y * Math.cos(q) * r, Math.sin(q) * r, d.x / l, d.y / l, .5 * Math.cos(q), .16 * (i / n), l * 1.35 + .1, b % 2 ? EAU : BLANC); } if (t < 1.2) { cercle(P, 6, .06, 0, 0, 1, 0, 1.7, V2, .2); cercle(P, 6, .06, 0, 0, 1, 0, 1.7 * (1 - t / 1.2), BLANC, .2); } }, .9);
      P.apres(2.1, () => { E.couronne(V(6, .02, 0), .5, 1.9, 1.1, .4, EAU); E.anneau(V(6, .05, 0), .4, 2.4, .4, BLANC); E.gerbe(V(6, .1, 0), 9, 4, 4.5, .12, 1, EAU, 0); });
    } },
  { id: 'echange', lettre: 'K', nom: 'Échange', touche: 'Raja, 14 s', texte: 'Tu lances une bulle qui file tout droit. Appuie de nouveau quand tu veux : vous échangez vos places.', plus: 'La bulle peut contourner ce que toi tu ne peux pas franchir. Un tir ennemi la crève.', dur: 4.2, cam: [[0, 3.8, 11], [0, 1.1, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-5, 0] }), { E } = P, fil = (x0, x1, t) => { for (let i = 0; i < 20; i++) { const u = i / 20; bille(P, x0 + (x1 - x0) * u, .85 + .28 * Math.sin(u * 7 - t * 6) * Math.sin(u * 3.14), 0, 1, 0, 0, .025, Math.abs(x1 - x0) / 38 + .04, BLANC); } }, bulle = (x, y, r, t) => { P.fx.eau.dome(x, y, 0, r, r, EAU, .7); P.fx.eau.dome(x, y, 0, r, -r, EAU, .7); cercle(P, x, y, 0, Math.sin(t * 3), .3, Math.cos(t * 3), r, BLANC, .2); };
      a.pose('incante', .45); P.suite(1.7, (t, dt, k) => { const x = -4.2 + 8.4 * sortie(k); bulle(x, .95 + .06 * Math.sin(t * 7), .62 * Math.min(1, t * 6), t); fil(-4.4, x - .6, t); }, .35);
      P.apres(2.05, () => { E.etoile(V(-5, .7, 0), .9); E.etoile(V(4.2, .9, 0), .9); a.renderPos.set(4.2, .55, 0); a.avant.copy(a.renderPos); a.model.avatar?.spawn(); E.gerbe(V(4.2, .5, 0), 12, 5, 4, .12, 1, EAU, 0); E.couronne(V(4.2, .02, 0), .4, 1.6, .8, .35, EAU); E.anneau(V(4.2, .8, 0), .4, 1.8, .35, BLANC, V(1)); }); P.suite(.9, (t, dt, k) => { bulle(-5, .95, .62, t); if (k >= 1) { E.anneau(V(-5, .95, 0), .6, 1.4, .3, BLANC); P.fx._spray(V(-5, .95, 0), UP, 26, 4, 2, .07, .5, 10, EAU, 1); } }, 2.05);
    } },
  { id: 'dilution', lettre: 'M', nom: 'Dilution fantôme', touche: 'Raja, 12 s', texte: 'Tu te défais en gouttes, tu traverses un adversaire et tu te reformes dans son dos, en trois quarts de seconde.', plus: 'Avec le Marteau, c’est l’embuscade parfaite. Les gouttes restent visibles : on peut te voir venir.', dur: 3.8, cam: [[-1.2, 3.2, 8.6], [.3, .9, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-4, 0], arme: 11 }), b = P.acteur(2, { pos: [1, 0], vers: [-1, 0], equipe: 2, vie: 60 }), { E } = P, n = 90, g = Array.from({ length: n }, (_, i) => { const u = 1 - 2 * (i + .5) / n, q = i * 2.4, r = Math.sqrt(1 - u * u); return [Math.cos(q) * r, u, Math.sin(q) * r, rnd()]; });
      a.pose('charge', .3, { attente: .2 }); P.apres(.5, () => { a.visible = false; E.anneau(V(-4, .6, 0), .5, 1.4, .3, BLANC, V(1)); });
      P.suite(.85, (t, dt, k) => { g.forEach(([x, y, z, r], i) => { const q = Math.min(1, Math.max(0, k * 1.5 - r * .5)), e = lisse(q), o = Math.sin(q * Math.PI), X = -4 + 6.6 * e + x * (.5 + o * .7), Y = .6 + y * (.5 + o * .35), Z = z * (.5 + o * .9); bille(P, X, Math.max(.06, Y), Z, .95, y * .2, z * .2, .045 + .04 * r, .1 + .12 * o, i % 3 === 0 ? BLANC : i % 3 === 1 ? EAU : a.c); }); }, .45);
      P.apres(1.3, () => { a.renderPos.set(2.6, .55, 0); a.avant.copy(a.renderPos); a.look.set(-1, 0, 0); a.visible = true; a.model.avatar?.spawn(); E.couronne(V(2.6, .02, 0), .4, 1.4, .7, .3, EAU); }); P.apres(1.75, () => a.tire());
    } },
  { id: 'geyser', lettre: 'L', nom: 'Geyser', touche: 'Atlas, 10 s', texte: 'Tu poses une source au sol. Pendant 3 secondes, toi et tes alliés pouvez sauter dedans pour être propulsés à 6 m.', plus: 'Ouvre les toits et les passerelles à toute l’équipe. Un ennemi peut aussi s’en servir.', dur: 5.4, cam: [[1, 4.2, 12.5], [.5, 2.7, 0]],
    jouer(P) {
      const a = P.acteur(0, { pos: [-4.5, 0] }), b = P.acteur(3, { pos: [-7, 1.2] }), { E } = P, x = 0;
      a.pose('incante', .5); P.apres(.35, () => { a.model.fire(5); E.jet(V(-4, .9, 0), 6.2, 4.2, 0, .16, 1, EAU, 0, 13); });
      P.apres(.98, () => { E.couronne(V(x, .02, 0), .4, 1.7, 1, .4, EAU); E.anneau(V(x, .05, 0), .3, 2.4, .45, BLANC); E.peindre(V(x), 1.7, EAU); });
      P.suite(3.4, (t, dt, k) => { const h = 5 * sortie(Math.min(1, t * 3)) * (1 - Math.max(0, k - .9) * 10); if (h < .2) return; colonne(P, x, 0, 0, h, .5, t, EAU); cercle(P, x, .06, 0, 0, 1, 0, 1.1 + .15 * Math.sin(t * 12), BLANC, .25); if (rnd() < dt * 26) { const q = rnd() * TAU; E.jet(V(x, h, 0), Math.cos(q) * 2.4, 2, Math.sin(q) * 2.4, .1, 1.6, EAU, 0, 14); } }, 1);
      [[a, 1.35, 0], [b, 2.3, 1.2]].forEach(([o, t, z]) => { o.va([x - .1, 0], .55, { attente: t }); P.apres(t + .55, () => { E.gerbe(V(x, .4, 0), 7, 3, 5, .1, 1, EAU, 0); }); o.va([x, 0, 5.3], .5, { attente: t + .56, ease: sortie }); o.pose('salto', .7, { attente: t + .95 }); o.va([5.4, z, 0], .95, { attente: t + 1.06, saut: .9 }); P.apres(t + 2.01, () => E.couronne(V(5.4, .02, z), .3, 1, .4, .3, EAU)); });
    } },
  { id: 'rideau', lettre: 'J', nom: 'Rideau d’eau', touche: 'Perle, 12 s', texte: 'Un mur de 5 m de large jaillit devant toi pendant 3 secondes. Il arrête les tirs ennemis ; les tiens passent au travers.', plus: 'Pour avancer à découvert ou protéger un allié. 200 dégâts et il cède.', dur: 5.2, cam: [[-5.2, 4.4, 9.2], [.6, 1.1, 0]],
    jouer(P) {
      const a = P.acteur(1, { pos: [-3.2, 0], arme: 0 }), b = P.acteur(4, { pos: [7, .4], vers: [-1, 0], equipe: 2 }), { E } = P;
      const voile = nappeEau(P, 5, EAU); P.apres(3.9, () => { voile.visible = false; });
      const mur = P.bloc([0, 0, 0, .3, 2.6, 5], { visible: false }); mur.actif = false;
      a.pose('incante', .7); b.mitraille(3.9, .4);
      P.apres(.5, () => { mur.actif = true; E.etoile(V(-.2, .4, 0), .7, EAU); for (let i = 0; i < 9; i++) E.jet(V(0, .1, -2.4 + i * .6), 0, 6.5 + rnd() * 2, 0, .16, 1.2, i % 3 ? EAU : BLANC, 0, 18); E.peindre(V(0), .9, EAU); E.peindre(V(0, 0, 1.6), .9, EAU); E.peindre(V(0, 0, -1.6), .9, EAU); });
      P.suite(3.5, (t, dt, k) => { const h = 2.6 * sortie(Math.min(1, t * 4)) * (1 - Math.max(0, k - .92) * 12); if (h < .1) return;
        voile.visible = true; voile.scale.y = h; voile.material.uniforms.uT.value = t;
        for (let i = 0; i < 14; i++) { const z = -2.4 + ((i * 1.618) % 1) * 4.8, y = ((t * 1.7 + i * .37) % 1) * h; bille(P, .1 * (i % 2 ? 1 : -1), y, z, 0, 1, 0, .05, .3, i % 3 ? BLANC : EAU); }
        for (let i = 0; i < 11; i++) { const z = -2.5 + i * .5; bille(P, 0, h + .08 * Math.sin(t * 13 + i), z, 0, .15, .98, .2, .36, BLANC); } }, .5);
      P.apres(4, () => { mur.actif = false; for (let i = 0; i < 11; i++) E.jet(V(0, 1.6, -2.4 + i * .48), 1.5 + rnd() * 2, 2, 0, .12, 1, EAU, 0); });
      a.mitraille(2.3, 1.6); P.touche = (c) => { if (c === b && c.vie < 0) c.vie = 1; };
    } },
  { id: 'bulle', nom: 'Bulle gardienne', touche: '14 s', texte: 'Une bulle t’entoure et encaisse 100 dégâts pendant 2,5 secondes. Quand elle éclate, elle repousse tout ce qui est à 3 m.', plus: 'Fais-la craquer exprès au corps à corps : c’est aussi une attaque.', dur: 4.8, cam: [[-1.5, 3.6, 8.8], [.8, 1, 0]],
    jouer(P) {
      const a = P.acteur(2, { pos: [-1.2, 0] }), b = P.acteur(0, { pos: [6, -.6], vers: [-1, .1], equipe: 2 }), c = P.acteur(4, { pos: [4.6, 1.8], vers: [-1, -.3], equipe: 2, arme: 10 }), { E } = P;
      const s = { centre: V(-1.2, .75, 0), rayon: 1.35, actif: false }; P.boites.push(s);
      a.pose('incante', .5); P.apres(.35, () => { s.actif = true; E.boule(V(-1.2, .75, 0), { r0: .3, r1: 1.4, vie: .25, c: a.c, trou: [.3, 1] }); });
      let ondes = 0;
      P.suite(2.6, (t) => { const r = 1.35 * (1 + .025 * Math.sin(t * 16)) * Math.min(1, t * 6), p = s.centre; P.fx.eau.dome(p.x, p.y - .72, p.z, r * 1.08, r + .72, a.c, .62); for (let i = 0; i < 3; i++) { const q = t * 1.8 + i * 1.05; cercle(P, p.x, p.y, p.z, Math.sin(q), .3, Math.cos(q), r, i ? a.c : BLANC, .16); } cercle(P, p.x, .05, p.z, 0, 1, 0, r * 1.05, BLANC, .3); }, .35);
      const v = P.fx.impact.bind(P.fx); P.fx.impact = (p, n, col, w) => { v(p, n, col, w); if (s.actif && p.distanceTo(s.centre) < 1.6 && ondes++ < 80) { E.anneau(p.clone(), .1, .75, .3, BLANC, n.clone()); } };
      b.mitraille(2.5, .5); c.mitraille(2.5, .7);
      P.apres(2.95, () => { s.actif = false; delete P.fx.impact; const p = s.centre; E.etoile(p, 1.6); E.boule(p, { r0: 1.3, r1: 2.3, vie: .3, c: a.c, trou: [.35, 1.1] }); E.gerbe(p, 15, 7.5, 3.4, .13, 1.1, a.c, 0, { long: .035 }); for (let i = 0; i < 3; i++) E.anneau(V(p.x, .05, 0), 1.2, 3.2 + i, .45, i % 2 ? a.c : BLANC, UP, i * .06); E.peindre(V(p.x), 2.2, a.c); });
      b.va([8.6, -.9], .45, { attente: 3, saut: .8, ease: sortie }); c.va([7, 3], .45, { attente: 3, saut: .8, ease: sortie });
    } },
  { id: 'harpon', nom: 'Bras-harpon', touche: '9 s', texte: 'Un bras jaillit jusqu’à 12 m, se colle à un adversaire et le ramène devant toi. Sur un mur, c’est toi qu’il tire.', plus: 'Manqué, il laisse une ligne d’encre et te laisse exposé une demi-seconde.', dur: 4.2, cam: [[0, 3.4, 11], [0, 1, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-5, 0], arme: 1 }), b = P.acteur(3, { pos: [5, 0], vers: [-1, 0], equipe: 2 }), { E } = P;
      const bout = V(-4.4, .7, 0); let pris = false, fini = false;
      a.pose('ruee', .32, { attente: .35 });
      P.suite(1.5, (t) => {
        if (fini) return;
        if (!pris) { bout.x = Math.min(b.pos.x - .4, -4.4 + t * 42); if (bout.x >= b.pos.x - .41) { pris = true; E.etoile(bout, .9); E.anneau(bout.clone(), .1, 1, .3, BLANC, V(-1)); b.model.hit(); b.va([-3.4, 0], .55, { attente: .16, saut: 1, ease: lisse }); b.pose('ruee', .6, { attente: .16, dir: V(1) }); } } else bout.set(b.pos.x - .3, b.pos.y + .1, 0);
        const x0 = a.pos.x + .5, L = bout.x - x0, n = 24, mou = pris ? .08 : .34;
        for (let i = 0; i < n; i++) { const u = i / n, y = .75 + (bout.y - .75) * u + mou * Math.sin(u * 13 - t * 34) * Math.sin(u * 3.1); bille(P, x0 + L * u, y, mou * .7 * Math.cos(u * 13 - t * 34) * Math.sin(u * 3.1), 1, 0, 0, .15 - .06 * u, L / n * .8 + .06, i % 6 === 3 ? BLANC : a.c); }
        for (let i = 0; i < 5; i++) { const q = i / 5 * TAU; bille(P, bout.x - .05, bout.y + Math.cos(q) * .2, Math.sin(q) * .2, .9, Math.cos(q) * .4, Math.sin(q) * .4, .09, .2, i % 2 ? BLANC : a.c); }
        if (pris && b.pos.x < -3.3) fini = true;
      }, .5);
      P.suite(.6, (t, dt) => { P.sol.tache(b.pos.x, 0, .3, a.c); }, .9);
      a.mitraille(1.2, 1.5);
    } },
  { id: 'nuage', nom: 'Averse', touche: '16 s', texte: 'Tu lances une boule qui se gonfle en nuage. Il avance sur 8 m, repeint tout dessous et inflige 12 dégâts par seconde.', plus: 'Vide un point de capture ou coupe un couloir.', dur: 6, cam: [[.5, 4.6, 12.5], [.6, 1.9, 0]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-6, 0], vers: [1, 0] }), b = P.acteur(2, { pos: [1.4, .3], vers: [-1, 0], equipe: 2, vie: 60 }), { E } = P;
      a.pose('incante', .5); P.apres(.35, () => { E.jet(V(-5.4, 1, 0), 4.6, 9.4, 0, .24, .62, a.c, -9, 13, .04); });
      P.apres(.95, () => E.boule(V(-2.6, 3.7, 0), { r0: .3, r1: 1.7, vie: .35, c: a.c, trou: [.0, 1] }));
      P.suite(4.4, (t, dt, k) => {
        const g = Math.min(1, t * 3) * (1 - Math.max(0, k - .88) * 8), x = -2.6 + 7 * k; if (g <= 0) return;
        for (let i = 0; i < 22; i++) { const q = i * 2.4, r = 1.5 * Math.sqrt((i + .5) / 22), s = (.62 - r * .17) * g * (1 + .07 * Math.sin(t * 5 + i)); bille(P, x + Math.cos(q) * r, 3.75 + .25 * Math.sin(i * 1.7) + (i % 3) * .1, Math.sin(q) * r * .8, 0, 1, 0, s, s * .72, i % 5 === 0 ? BLANC : a.c); }
        for (let i = 0; i < 3; i++) { const q = rnd() * TAU, r = 1.6 * Math.sqrt(rnd()); E.goutte(x + Math.cos(q) * r, 3.4, Math.sin(q) * r, .6, -9, 0, .34, .055, 6, rnd() < .25 ? BLANC : a.c); }
        if (rnd() < dt * 24) { const q = rnd() * TAU, r = 1.6 * Math.sqrt(rnd()), p = V(x + Math.cos(q) * r, .04, Math.sin(q) * r); E.peindre(p, .38, a.c); E.anneau(p, .08, .45, .3, a.c); }
        P.fx.mark(V(x), 1.7, a.c);
        if (b.alive && Math.abs(b.pos.x - x) < 1.6 && rnd() < dt * 8) P.onProjectileHit({ pos: b.pos.clone().setY(1.2), shooter: a }, b, 9, V(1));
      }, .95);
      b.va([3.4, .9], 1.6, { attente: 2 });
    } },
  { id: 'leurre', lettre: 'G', nom: 'Clone liquide', touche: 'Raja, 11 s', texte: 'Ton double part en courant tout droit pendant 3 secondes. Le premier qui le touche se fait éclabousser et reste marqué 4 secondes.', plus: 'Toi, tu plonges de l’autre côté.', dur: 5, cam: [[.5, 4.2, 11], [.8, .9, 0]],
    jouer(P) {
      const a = P.acteur(0, { pos: [-6, .3] }), d = P.acteur(0, { pos: [-6, .3] }), b = P.acteur(4, { pos: [6, -.2], vers: [-1, 0], equipe: 2 }), { E } = P;
      d.visible = false; d.vie = 1; d.increvable = true;
      a.pose('incante', .4);
      P.apres(.4, () => { d.visible = true; d.model.avatar?.spawn(); E.boule(V(-6, .7, .3), { r0: .5, r1: 1.2, vie: .3, c: EAU, trou: [.1, 1] }); a.body.dive = true; E.couronne(V(-6, .02, .3), .4, 1.3, .7, .35, EAU); });
      P.suite(1.6, () => P.sol.tache(a.pos.x, -a.pos.z, .55, EAU), .4);
      a.va([-1.5, 3], 1.4, { attente: .5 }); d.va([2, 0], 1.75, { attente: .45 });
      P.suite(1.7, (t, dt) => { if (d.alive) for (let i = 0; i < 2; i++) E.goutte(d.pos.x - .3, .2 + rnd() * .9, d.pos.z + (rnd() - .5) * .5, -1.5, .8, 0, .35, .06, 9, EAU); }, .45);
      b.mitraille(1.1, 1.25);
      let fait = false; const boum = () => { if (fait) return; fait = true; const p = d.pos.clone(); d.alive = false; d.visible = false; E.etoile(p, 1.4); E.boule(p, { r0: .4, r1: 2, vie: .4, c: EAU, trou: [0, 1], bosse: .12 }); E.gerbe(p, 14, 7, 4.5, .15, 1.2, EAU, 0); E.peindre(V(p.x, 0, p.z), 2.1, EAU); for (let i = 0; i < 7; i++) E.jet(p, 8 + rnd() * 3, 3.4, (rnd() - .5) * 3, .13, 1.2, EAU, 0, 16); };
      P.touche = (c) => { if (c === d) boum(); }; P.apres(2.2, boum);
      P.suite(2.4, (t) => { const p = b.pos; for (let i = 0; i < 2; i++) cercle(P, p.x, p.y + .95 + i * .22, p.z, 0, 1, 0, .34 + .06 * Math.sin(t * 9 + i), i ? BLANC : EAU, .5); bille(P, p.x, p.y + 1.65 + .08 * Math.sin(t * 7), p.z, 0, -1, 0, .14, .26, EAU); }, 2.45);
      P.apres(2.7, () => { a.body.dive = false; a.vers(b.pos); a.mitraille(1.6); });
    } },
  { id: 'torpille', lettre: 'F', nom: 'Dash torpille', touche: 'Volt, 8 s', texte: 'Tu te roules en torpille et files 9 m tout droit en laissant une traînée. Le premier adversaire percuté prend 60 dégâts et s’envole.', plus: 'Tu peux viser vers le haut pour franchir un vide.', dur: 3.8, cam: [[-.5, 3.4, 10.5], [.3, 1, 0]],
    jouer(P) {
      const a = P.acteur(2, { pos: [-6, 0], arme: 1 }), b = P.acteur(1, { pos: [3.4, 0], vers: [-1, 0], equipe: 2 }), { E } = P;
      a.pose('charge', .5, { attente: .2 }); P.suite(.5, (t, dt, k) => { for (let i = 0; i < 3; i++) { const q = rnd() * TAU, r = 1.5; E.goutte(-6 + Math.cos(q) * r, .3 + rnd() * .9, Math.sin(q) * r, -Math.cos(q) * 6, 0, -Math.sin(q) * 6, .22, .08, 0, i ? EAU : BLANC); } cercle(P, -6, .06, 0, 0, 1, 0, 1.5 * (1 - k) + .3, BLANC, .4); }, .2);
      P.apres(.7, () => { E.etoile(V(-6, .7, 0), .9, EAU); E.couronne(V(-6, .02, 0), .4, 1.6, .8, .3, EAU); });
      a.pose('ruee', .6, { attente: .7 }); a.va([2.7, 0], .52, { attente: .7 });
      P.suite(.52, (t, dt, k) => { const p = a.pos, w = P.fx.water;
        w.lance.put(p.x + .1, p.y + .05, 0, 1, 0, 0, .8, .8, 1.9, ...EAU, 1, .6);
        for (let b = 0; b < 4; b++) for (let i = 0; i < 8; i++) { const u = i / 8, q = b * TAU / 4 + u * 4 - t * 34, r = .85 - .35 * u; bille(P, p.x + .8 - u * 3.2, p.y + .05 + Math.cos(q) * r, Math.sin(q) * r, .9, -Math.sin(q) * .3, Math.cos(q) * .3, .12 * (1 - u * .6), .34, b % 2 ? BLANC : EAU); }
        P.sol.tache(p.x, 0, .8, EAU); E.anneau(V(p.x - 1, p.y, 0), .5, 1.5, .3, BLANC, V(1)); }, .7);
      P.apres(1.22, () => { const p = V(3, .75, 0); E.etoile(p, 1.8); E.boule(p, { r0: .4, r1: 1.6, vie: .3, c: EAU, trou: [.1, 1] }); for (let i = 0; i < 12; i++) { const q = i / 12 * TAU; E.jet(p, 7 + rnd() * 3, 2.5 + Math.cos(q) * 3, Math.sin(q) * 4, .13, 1.1, EAU, 0); } P.onProjectileHit({ pos: p, shooter: a }, b, 60, V(1)); });
      b.va([8, .3], .7, { attente: 1.24, saut: 1.6, ease: sortie }); b.pose('salto', .7, { attente: 1.24 }); a.va([1.9, 0], .35, { attente: 1.26, saut: .5 });
    } },
  { id: 'arroseur', nom: 'Étoile arroseuse', touche: '15 s', texte: 'Tu lances une étoile de mer qui se colle au sol ou au mur. Elle tourne et arrose tout autour pendant 6 secondes.', plus: 'Garde un point tout seul. Deux tirs la cassent.', dur: 5.6, cam: [[-.5, 5.4, 10], [.6, .7, 0]],
    jouer(P) {
      const a = P.acteur(1, { pos: [-5.4, 1] }), b = P.acteur(0, { pos: [4.6, -1.8], vers: [-1, .3], equipe: 2 }), { E } = P, x = 1;
      a.pose('incante', .45);
      const etoile = (px, py, pz, s, t) => { for (let i = 0; i < 5; i++) { const q = i / 5 * TAU + t; bille(P, px + Math.cos(q) * .34 * s, py, pz + Math.sin(q) * .34 * s, Math.cos(q), .1, Math.sin(q), .15 * s, .32 * s, a.c); bille(P, px + Math.cos(q) * .6 * s, py + .04, pz + Math.sin(q) * .6 * s, 0, 1, 0, .07 * s, .07 * s, BLANC); } bille(P, px, py + .08, pz, 0, 1, 0, .2 * s, .2 * s, BLANC); };
      P.suite(.62, (t, dt, k) => etoile(-5 + 6 * k, .8 + 3 * k * (1 - k) * 2 - .55 * k, 1 - k, .8, t * 18), .35);
      P.apres(.97, () => { E.couronne(V(x, .02, 0), .3, 1.1, .5, .3, a.c); E.anneau(V(x, .05, 0), .2, 1.6, .35, BLANC); });
      let j = 0;
      P.suite(4.3, (t, dt, k) => { const s = Math.min(1, t * 6) * (1 - Math.max(0, k - .95) * 18), rot = t * 5.2; if (s <= 0) return; etoile(x, .3 + .04 * Math.sin(t * 9), 0, s, rot); cercle(P, x, .08, 0, 0, 1, 0, .85, a.c, .3);
        if ((j += dt * 34) > 1) { j = 0; for (let i = 0; i < 5; i++) if (rnd() < .8) { const q = i / 5 * TAU + rot, v = 4.6 + 1.6 * Math.sin(t * 2.3); E.jet(V(x + Math.cos(q) * .6, .45, Math.sin(q) * .6), Math.cos(q) * v, 4.6, Math.sin(q) * v, .075, 1.2, i % 5 === 0 ? BLANC : a.c, 0, 13, .045); } } }, .97);
      P.suite(3, (t, dt) => { if (rnd() < dt * 5 && b.alive) P.onProjectileHit({ pos: b.pos.clone().setY(1), shooter: a }, b, 8, V(1)); }, 1.6);
      b.va([7, -2.4], 1.4, { attente: 2.4 });
    } },
  { id: 'sonar', nom: 'Écho', touche: '13 s', texte: 'Un cri part en anneaux sur 20 m. Tous les adversaires traversés apparaissent à travers les murs pour ton équipe pendant 4 secondes.', plus: 'Ils s’affichent aussi sur la minimap.', dur: 5, cam: [[-6.5, 5.2, 9.5], [1.4, 1, -.4]],
    jouer(P) {
      const a = P.acteur(3, { pos: [-5, 0] }), b = P.acteur(0, { pos: [4.2, -1.6], vers: [-1, 0], equipe: 2 }), c = P.acteur(2, { pos: [5.4, 1.4], vers: [-1, 0], equipe: 2 }), { E } = P;
      P.bloc([2, 0, -1.6, .6, 2.4, 3]); P.bloc([3.2, 0, 1.6, .6, 2.4, 2.6]);
      a.pose('incante', .9, { attente: .2 }); P.apres(.45, () => E.etoile(V(-5, 1, 0), .8, a.c));
      P.suite(1.9, (t, dt, k) => { for (let i = 0; i < 4; i++) { const r = t * 11 - i * 1.5; if (r > .3 && r < 15) { cercle(P, -5, .07, 0, 0, 1, 0, r, i % 2 ? a.c : BLANC, .8 / r * (1.4 - r / 15)); if (r < 11) { const h = 24; for (let j = 0; j < h; j++) { const q = (j / h - .5) * 2.4; bille(P, -5 + Math.cos(q) * r, 1 + .3 * Math.sin(j * 1.3 + t * 20), Math.sin(q) * r, -Math.sin(q), 0, Math.cos(q), .035, .16, i % 2 ? a.c : BLANC); } } } } }, .45);
      [[b, 1.32], [c, 1.45]].forEach(([o, t0]) => { P.apres(t0, () => { E.etoile(o.pos.clone(), .7, a.c); o.model.hit(); }); P.suite(3, (t, dt, k) => { o.contour = Math.min(1, t * 5) * (1 - Math.max(0, k - .85) * 6); const p = o.pos; for (let i = 0; i < 3; i++) cercle(P, p.x, p.y - .5 + ((t * .9 + i / 3) % 1) * 1.5, p.z, 0, 1, 0, .68, i ? a.c : BLANC, .3); if (k >= 1) o.contour = 0; }, t0); });
      b.va([4.2, .1], 2.4, { attente: 1.8 }); c.va([5.4, -1.2], 2.4, { attente: 1.8 }); a.mitraille(1.1, 3.2);
    } },
  { id: 'kraken', nom: 'Kraken', touche: 'jauge pleine', texte: 'L’arme ultime. Huit bras géants crèvent le sol dans un cercle de 4 m, ondulent, puis s’abattent tous ensemble.', plus: 'Se charge en peignant et en éliminant. Le cercle prévient une seconde avant.', dur: 5.6, cam: [[-1.5, 6.4, 13.5], [1.4, 1.9, 0]],
    jouer(P) {
      const a = P.acteur(4, { pos: [-6, 0] }), v = [P.acteur(0, { pos: [2, .8], vers: [-1, 0], equipe: 2 }), P.acteur(1, { pos: [3.6, -1.2], vers: [-1, 0], equipe: 2 }), P.acteur(3, { pos: [1.2, -1.4], vers: [-1, 0], equipe: 2 })], { E } = P, x = 2.3;
      a.pose('incante', 1.4); P.suite(1.3, (t) => { for (let i = 0; i < 3; i++) { const q = t * 9 + i * 2.1; bille(P, -6 + Math.cos(q) * .95, .3 + t * .9, Math.sin(q) * .95, -Math.sin(q), .2, Math.cos(q), .1, .3, i ? a.c : BLANC); } });
      P.suite(1.1, (t, dt, k) => { cercle(P, x, .06, 0, 0, 1, 0, 4 * sortie(Math.min(1, k * 2)), BLANC, .12); cercle(P, x, .06, 0, 0, 1, 0, 4 * (1 - k) + .1, a.c, .12); if (rnd() < dt * 60) { const q = rnd() * TAU, r = 4 * Math.sqrt(rnd()); E.goutte(x + Math.cos(q) * r, .05, Math.sin(q) * r, 0, 2 + rnd() * 2, 0, .4, .1, 8, a.c); } P.sol.tache(x + (rnd() - .5) * 5 * k, (rnd() - .5) * 5 * k, .5, a.c); }, .5);
      const N = 8;
      P.apres(1.6, () => { E.peindre(V(x), 4, a.c); for (let i = 0; i < N; i++) { const q = i / N * TAU; E.couronne(V(x + Math.cos(q) * 3.2, .02, Math.sin(q) * 3.2), .3, 1.1, 1.1, .4, a.c); } });
      P.suite(2.9, (t, dt, k) => { const h = 4.4 * sortie(Math.min(1, t * 2.4)) * (1 - lisse(Math.max(0, (k - .84) / .16))), pli = lisse(Math.min(1, Math.max(0, (t - 1.45) / .22))); if (h > .15) for (let i = 0; i < N; i++) { const q = i / N * TAU; bras(P, x + Math.cos(q) * 3.2, Math.sin(q) * 3.2, h * (.85 + .3 * ((i * 5) % 3) / 2), pli, t, a.c, V(-Math.cos(q), 0, -Math.sin(q)), .36, i * 1.3); } }, 1.6);
      P.apres(3.25, () => { E.etoile(V(x, .5, 0), 2.4, BLANC, 18); E.gerbe(V(x, .4, 0), 18, 8, 6, .17, 1.3, a.c, 0); for (let i = 0; i < 4; i++) E.anneau(V(x, .06, 0), 1, 5 + i * .8, .55, i % 2 ? a.c : BLANC, UP, i * .06); v.forEach((o, i) => P.apres(i * .1, () => P.tuer(o, a, 0, V(1)))); });
    } },
];
export { V, lisse, sortie, UP, rgb };

COMPETENCES.sort((a, b) => (a.lettre || 'Z').localeCompare(b.lettre || 'Z'));
