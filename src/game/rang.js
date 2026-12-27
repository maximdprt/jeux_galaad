// Compétitif : une rotation commune à tous (le mode et la carte changent toutes les deux heures) et un rang
// gardé dans le navigateur. Pas de serveur : le rang est personnel, il n'est comparé à celui de personne.
export const RANGS = ['Crevette', 'Seiche', 'Murène', 'Orque', 'Kraken'];
const PAS = 100, DUREE = 2 * 3600e3, CLE = 'gravipoulpe.rang';
/** [mode, carte] : les neuf combinaisons, sans deux modes ni deux cartes de suite. */
const TOURS = [[1, 0], [2, 1], [0, 2], [1, 1], [2, 2], [0, 0], [1, 2], [2, 0], [0, 1]];

export function rotation(maintenant = Date.now(), decalage = 0) {
  const n = Math.floor(maintenant / DUREE) + decalage, [rule, mapIndex] = TOURS[((n % TOURS.length) + TOURS.length) % TOURS.length];
  return { rule, mapIndex, debut: n * DUREE, fin: (n + 1) * DUREE };
}

const borne = (n) => Math.max(0, Math.min(RANGS.length * PAS, Math.round(+n || 0)));
export function lireRang() { try { return borne(JSON.parse(localStorage.getItem(CLE))?.points); } catch { return 0; } }
export function decrire(points) {
  const i = Math.min(RANGS.length - 1, Math.floor(borne(points) / PAS));
  return { points: borne(points), index: i, nom: RANGS[i], dans: borne(points) - i * PAS, sur: PAS };
}
/** Bots d'en face et de ton équipe : même niveau des deux côtés, il monte avec ton rang. */
export const niveau = (points) => [0, 1, 1, 2, 2][decrire(points).index];
/** Gain d'une partie : la victoire compte d'abord, tes éliminations adoucissent une défaite. */
export const gain = ({ gagne, nul, kills }) => (nul ? 0 : gagne ? 20 + Math.min(10, Math.floor(kills / 3)) : -14 + Math.min(10, Math.floor(kills / 3)));
export function compter(partie) {
  const avant = lireRang(), apres = borne(avant + gain(partie));
  try { localStorage.setItem(CLE, JSON.stringify({ points: apres })); } catch { /* stockage refusé : le rang vaut pour cette visite */ }
  return { avant: decrire(avant), apres: decrire(apres), gain: apres - avant };
}
