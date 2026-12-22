import { TUNE } from '../config.js';

/**
 * Pression d'eau : chaque tir en consomme, elle remonte seule après une courte pause.
 * Les armes automatiques tiennent 6 à 8 s de tir continu, les armes lourdes 5 à 8 coups :
 * assez pour finir un duel, trop peu pour arroser sans jamais relâcher.
 */
const AUTO = 1.5;
export function pressureCost(weapon, charge = 0) {
  return (weapon.inkCost || 0) * (weapon.kind === 'charger' ? 1 : AUTO) + charge * (weapon.chargeCost || 0);
}

/** Remontée pendant `dt` ; renvoie vrai à l'instant où la réserve redevient pleine. */
export function refillPressure(c, dt) {
  c.pressureT -= dt;
  if (c.pressureT > 0 || c.pressure >= 1) return false;
  c.pressure = Math.min(1, c.pressure + dt / TUNE.pressureFill);
  return c.pressure >= 1;
}
