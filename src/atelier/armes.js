// Fiches et mise en scène des neuf armes : le vrai tir, la vraie chute, mesurés sur le moteur du jeu.
import * as THREE from 'three';
import { WEAPONS } from '../game/weapons.js';
import { mesurer, RAYON, OEIL } from '../render/plateau.js';

export const X0 = -30; // le tireur est au zéro de la règle
const H = RAYON + OEIL;
const FICHES = {
  5: ['Requin', 'Rafale très rapide', 'Il arrose très vite, mais l’eau retombe fort dès 5 m : vise au-dessus. F : une grenade toutes les 5 s.'],
  0: ['Dauphins', 'Deux pistolets', 'Les deux canons tirent chacun leur tour. Une ligne droite propre jusqu’à 17 m. F : deux roulades dans la direction où tu vas.'],
  10: ['Hippocampe', 'Salve de trois', 'Trois billes roses à la suite, presque au même endroit. L’arme la plus précise des automatiques. F : une vague qui pousse et fait 30 dégâts.'],
  1: ['Manta', 'Éventail court', 'Sept gouttes larges d’un coup. Énorme au contact, les gouttes se défont à 7,5 m. Espace tenu en l’air : elle plane.'],
  2: ['Espadon', 'Tir chargé', 'Le plus proche d’un hitscan : 170 m/s, presque aucune chute. Une charge pleine élimine d’un coup, à la tête seulement. F : un sonar qui montre les adversaires à travers les murs.'],
  11: ['Marteau', 'Ton modèle : embuscade', 'Tu fonces et tu frappes sur le côté : 85 dégâts à 1,9 m. L’eau écrasée gicle jusqu’à 3 m, pour 35. F : une ruée de 6 m.'],
  12: ['Huître', 'Ton modèle : fronde', 'Tu tends, la perle vient vers toi, tu lâches. Un tir court tombe tout de suite, un tir à fond file droit puis plonge. La perle peint un fil sous elle. F : un portail jusqu’à 20 m.'],
  13: ['Méduse', 'Ton modèle : de près', 'La méduse file presque droit jusqu’à 16 m. Au contact, elle paralyse une seconde, puis laisse 2,4 s de répit. F : une bulle qui absorbe 50 dégâts.'],
  14: ['Nautile', 'Ton modèle : le seau', 'Tu balances le seau et un seul grand trait d’eau part par-dessus les murets. Chacun n’est touché qu’une fois par trait. F : un jet droit de 16 m.'],
  15: ['Orque Turbo', 'Ton modèle : la mitrailleuse', 'Tu tiens : le tuyau descend et boit l’encre sous toi. Tu lâches : tout ce qu’il a bu part en rafale, 45 tirs au plus. F : une grande gorgée, la rafale pleine part aussitôt.'],
};
const cache = new Map();
/** Trajectoire d'un tir à plat, à hauteur d'œil ; sert au graphique et aux chiffres. */
export function vol(type) { if (!cache.has(type)) cache.set(type, mesurer(type)); return cache.get(type); }

/** Inclinaison qui fait passer le tir par (dist, haut) : on relève le canon tant que le tir tombe trop court. */
function hausse(type, dist, haut) {
  const p = vol(type), y = (a) => { let best = -9; for (const [x, h] of p) { const X = x * Math.cos(a) - (h - H) * Math.sin(a) * 0; if (X >= dist) { best = h + Math.tan(a) * dist; break; } } return best; };
  for (let a = -.12; a < .5; a += .006) if (y(a) >= haut) return a;
  return .12;
}

const lis = (n, d = 0) => n.toFixed(d).replace('.', ',');
export function chiffres(type) {
  const w = WEAPONS[type], p = vol(type), a = (x) => p.find((q) => q[0] >= x), fin = p[p.length - 1];
  const pleine = w.damage + (w.chargeDamage || 0), jets = w.fan || w.burst || w.drops || 1;
  const mode = type === 2 ? 'Presque hitscan' : w.kind === 'melee' ? 'Corps à corps' : w.kind === 'lob' ? 'Projectile en cloche' : 'Projectile avec chute';
  if (w.kind === 'melee') return { mode, lignes: [['Portée totale', `${lis(w.range, 1)} m`], ['Départ visible', `${lis(w.windup, 2)} s`], ['Récupération', `${lis(w.recover, 2)} s`], ['Dégâts', `${w.damage}, puis ${w.gicle.damage} par l’éclaboussure`], ['Cibles par coup', '1'], ['À travers un mur', 'non']] };
  const d = Math.min(20, Math.floor(w.reach * .8 / 5) * 5 || 5), q = a(d);
  return {
    mode,
    lignes: [
      [w.straight ? `Tout droit jusqu’à` : 'Vitesse de départ', w.straight ? `${w.straight} m` : `${lis(w.speed, w.speed % 1 ? 1 : 0)} m/s`],
      [`Temps pour ${d} m`, q ? `${lis(q[2], 2)} s` : 'hors de portée'],
      [`Chute à ${d} m`, q ? (H - q[1] > 0 ? `${lis(Math.max(0, H - q[1]) * 100)} cm` : 'encore au-dessus de la mire') : 'déjà au sol'],
      ['Touche le sol à', fin[1] > .1 ? `plus de ${lis(fin[0])} m` : `${lis(fin[0])} m`],
      ...(w.head ? [['En pleine tête', `${lis(pleine * w.head)}`]] : []),
      ['Dégâts', `${pleine}${jets > 1 && !w.trait ? ` × ${jets}` : ''}${w.weak ? `, puis ${lis(pleine * w.weak)} en bout de course` : ''}`],
      ['Cadence', w.chargeTime ? `charge de ${lis(w.chargeTime, 1)} s` : `${lis(1 / w.interval, 1)} tirs/s`],
    ],
  };
}

const COULEUR = { 5: '#1f8fe0', 0: '#0fa7c4', 10: '#e0447c', 1: '#7b5be0', 2: '#d99a12', 11: '#2f6f8f', 12: '#d0679b', 13: '#8a45d6', 14: '#12a07c', 15: '#1c2558' };

export const ARMES = [5, 0, 10, 1, 2, 11, 12, 13, 14, 15].map((type) => {
  const w = WEAPONS[type], [nom, tag, texte] = FICHES[type], R = Math.min(w.reach, 46);
  const loin = type === 11 ? 9 : type === 13 ? 7 : Math.min(26, Math.max(5, R * .82)), pres = type === 13 ? 4 : Math.min(9, Math.max(3.4, R * .38)), cible = RAYON + .1;
  return {
    id: 'arme-' + w.id, arme: type, nom, tag, texte, couleur: COULEUR[type], regle: true, sansChoix: true, dejaLa: true, dur: type === 11 ? 5.6 : 5.8,
    cam: [[X0 - 3.2, 2.9, 5.8], [X0 + Math.min(4.6, 1.4 + R * .25), .75, -.3]],
    cote: [[X0 + R * .55, 1.6 + R * .1, R * .98 + 4], [X0 + R * .55, 1.1, 0]],
    jouer(P) {
      P.tracer = true;
      const a = P.acteur([4, 0, 1, 2, 3][type % 5], { pos: [X0, 0], arme: type });
      const b = P.acteur((type + 1) % 5, { pos: [X0 + pres, -.05], vers: [-1, 0], equipe: 2 }), c = P.acteur((type + 3) % 5, { pos: [X0 + loin, type === 11 ? 0 : -1.5], vers: [-1, 0], equipe: 2 });
      const vise = (o, d) => { const D = new THREE.Vector3().subVectors(o.pos, a.pos).setY(0), h = hausse(type, D.length(), cible); a.look.copy(D.normalize().multiplyScalar(Math.cos(h))).setY(Math.sin(h)); };
      vise(b);
      if (type === 11) { // une ruée et un coup, puis un second au sol
        b.renderPos.set(X0 + 5.6, RAYON, 0); b.vie = 60; c.renderPos.set(X0 + 9.4, RAYON, .3); c.look.set(1, 0, 0);
        for (let x = 0; x < 5.4; x += .8) P.sol.tache(X0 + x, 0, 1.1, a.c);
        a.pose('ruee', .4, { attente: 1.5 }); a.va([X0 + 4.35, 0], .4, { attente: 1.5 }); a.look.set(1, 0, 0);
        P.apres(1.5, () => { P.E.gerbe(a.pos.clone().setY(.1), 9, 2.4, 5, .1, 1, a.c, 0); }); P.apres(2.05, () => a.tire());
        a.va([X0 + 8.1, .3], 1, { attente: 3 }); P.apres(4.05, () => a.tire()); return;
      }
      P.suite(5, () => { if (b.alive) vise(b); else if (c.alive) vise(c); }, .1);
      a.mitraille(type === 12 ? 5 : 4.4, .4);
    },
  };
});
