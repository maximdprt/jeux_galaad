/**
 * Mouvements Shift vus par l'interface : textes de src/game/moves.js quand il existe, sinon repli avec les mêmes textes.
 * import.meta.glob renvoie un objet vide si le fichier manque, le build ne casse donc pas.
 */
const mod = Object.values(import.meta.glob('../game/moves.js', { eager: true }))[0];

const REPLI = [
  [['volt-a', 'Double vrille', 'Deux roulades de 3 m dans la direction de ton choix. Réoriente la seconde sous 0,8 s.', 3, 2],
    ['volt-b', 'Ricochet', 'Un bond de 4 m. Contre un mur, tu rebondis de 2 m.', 3, 1],
    ['volt-c', 'Slalom', 'Deux crochets de 2 m enchaînés. Gauche ou droite choisit le premier côté.', 2.6, 1]],
  [['perle-a', 'Ressac', 'Avance de 4 m, puis rappuie sous 1 s pour revenir par le même chemin.', 4, 2],
    ['perle-b', 'Cloche', 'Un bond de 2,8 m de haut, puis une descente freinée.', 3, 1],
    ['perle-c', 'Sillage', 'Accélère de 35 % pendant 1 s et dirige ta courbe.', 3, 1]],
  [['atlas-a', 'Bélier', 'Une charge droite de 5 m. Elle ne blesse personne.', 3.6, 1],
    ['atlas-b', 'Ancre', 'En vol, plonge vers un point à 3 m puis glisse de 1 m.', 2.6, 1],
    ['atlas-c', 'Treuil', 'Face à une corniche de 3,5 m au plus, hisse-toi dessus.', 3, 1]],
  [['nimbus-a', 'Alizé', 'Une déviation de 4 m en plein vol. Touche le sol pour la recharger.', 2.5, 1],
    ['nimbus-b', 'Ascenseur', 'Un jet vertical de 4,6 m. Aucun saut possible avant de retomber.', 4, 1],
    ['nimbus-c', 'Planeur', 'Maintiens la touche pour planer 1,1 s.', 4, 1]],
  [['raja-a', 'Orbite', 'Tourne de 110° autour du point visé, du côté choisi.', 3, 1],
    ['raja-b', 'Pas royal', 'Une feinte de 1 m sur le côté, puis une fente de 3,5 m en diagonale.', 3, 1],
    ['raja-c', 'Paroi', 'Cours sur un mur pendant 0,75 s, puis saute vers la sortie.', 3.5, 1]],
].map((h) => h.map(([id, name, desc, cooldown, charges]) => ({ id, name, desc, cooldown, charges })));

export const MOVES = Array.isArray(mod?.MOVES) ? mod.MOVES : REPLI;
export const moveAt = (hero, variant) => MOVES[hero]?.[variant] || MOVES[hero]?.[0] || REPLI[0][0];

/** Tracés de la planche (viewBox 92×64) : [chemin, x, y du départ]. */
const TRACES = [
  [['M8 44h34L78 20', 8, 44], ['M8 50L46 14L80 46', 8, 50], ['M8 40L30 18L52 48L82 26', 8, 40]],
  [['M8 24h70c8 0 8 18 0 18H24', 8, 24], ['M8 54C20 6 44 6 56 18S76 44 82 54', 8, 54], ['M8 48C30 48 34 16 82 16', 8, 48]],
  [['M8 32h72M66 20l14 12-14 12', 8, 32], ['M14 10L48 50h34', 14, 10], ['M20 56V14h54', 20, 56]],
  [['M10 48C24 20 36 20 44 22H82', 10, 48], ['M46 58V10M34 22L46 10l12 12', 46, 58], ['M8 16C34 12 60 26 84 40', 8, 16]],
  [['M12 46A36 36 0 0 1 80 46', 12, 46], ['M20 50L12 34L80 14', 20, 50], ['M12 50V22H62L82 44', 12, 50]],
];
const PAR_ID = new Map();
MOVES.forEach((h, i) => h.forEach((m, j) => PAR_ID.set(m.id, TRACES[i]?.[j])));

export function traceSVG(hero, variant, id, cls = 'gp-trace') {
  const [d, x, y] = (id && PAR_ID.get(id)) || TRACES[hero]?.[variant] || TRACES[0][0];
  return `<svg class="${cls}" viewBox="0 0 92 64" aria-hidden="true" focusable="false"><path d="${d}"/><circle cx="${x}" cy="${y}" r="7"/></svg>`;
}
