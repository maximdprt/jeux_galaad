/** Séries d'éliminations sans mourir : un badge, un son, aucun avantage de jeu. */
export const STREAKS = { 3: 'Courant', 5: 'Déferlante', 8: 'Léviathan' };

/** Ajoute une élimination. Un échange de coups mortels ne compte pas : la série s'arrête au KO. */
export function addKill(c) {
  c.kills++;
  if (!c.alive) return null;
  c.streak++;
  return STREAKS[c.streak] ?? null;
}
