import { WEAPONS } from '../game/weapons.js';

/** Trois jauges comparables, calculées depuis les vrais réglages d'armes : rien à tenir à jour à la main. */
function brut(w) {
  const jets = w.fan || w.burst || w.drops || 1, part = w.drops ? .55 : 1; // toutes les gouttes ne touchent pas
  return {
    power: w.balles ? w.damage * 5 : (w.damage + (w.chargeDamage || 0)) * jets * part,
    rate: w.balles ? 1 / w.interval : w.chargeTime ? 1 / (w.chargeTime + (w.kind === 'sling' ? w.interval : 0)) : 1 / w.interval,
    range: w.reach,
  };
}
const ALL = WEAPONS.map((w) => w && brut(w));
const max = (k) => Math.max(...ALL.map((s) => (s ? s[k] : 0)));
const TOP = { power: max('power'), rate: max('rate'), range: max('range') };

export const STATS = [['power', 'Dégâts'], ['rate', 'Cadence'], ['range', 'Portée']];
/** Racine carrée : les écarts restent visibles entre petites valeurs. */
export const weaponStat = (type, key) => (ALL[type] ? Math.sqrt(ALL[type][key] / TOP[key]) : 0);
