import { ATOUTS, ENCRE, TECHS } from '../game/moves.js';

/** Tracés des techniques (viewBox 92×64) : [chemin, x, y du départ]. */
const TRACES = {
  demitour: ['M10 48H58a17 17 0 0 0 0 -34H22M34 4L20 14l14 11', 10, 48],
  tornade: ['M46 32c8 -6 14 4 5 9c-14 7 -28 -5 -19 -18c12 -16 42 -10 45 11', 46, 32],
  vague: ['M8 50C26 50 32 16 54 14c18 -1 24 18 12 22c-8 2 -11 -7 -4 -9M48 50h36', 8, 50],
  tunnel: ['M16 14v22q0 14 14 14h32q14 0 14 -14V16M66 26l10 -12l10 12', 16, 14],
  meteore: ['M46 8v36M34 32l12 13l12 -13M14 56h64', 46, 8],
  rebond: ['M46 34V8M35 18L46 7l11 11M16 56c6 -22 54 -22 60 0', 46, 36],
  propulsion: ['M30 40C44 30 58 20 78 10M62 9l17 0l-5 15M26 46l-12 10M36 50l-9 9', 30, 42],
  // capacités d'arme
  roulade: ['M12 50h12M80 50a20 20 0 1 0 -20 -20c0 12 14 14 14 4c0 -6 -8 -6 -8 0M70 40l10 11l-13 6', 14, 50],
  grenade: ['M46 24a16 16 0 1 0 .1 0M46 24v-10h12M70 12l8 -6M72 22h10M30 40h32', 58, 14],
  houle: ['M8 54C24 54 28 16 54 14c20 0 24 22 8 24c-10 0 -12 -12 -2 -12M46 54h38M58 46h22', 8, 54],
  plane: ['M46 30C34 10 18 10 8 24c14 -2 22 6 26 14c4 -4 8 -8 12 -8c4 0 8 4 12 8c4 -8 12 -16 26 -14C74 10 58 10 46 30zM30 54h32', 46, 44],
  sonar: ['M30 50a24 24 0 0 1 0 -36M62 14a24 24 0 0 1 0 36M18 58a38 38 0 0 1 0 -52M74 6a38 38 0 0 1 0 52', 46, 32],
  gorgee: ['M46 6v26M34 22l12 13l12 -13M12 40c6 16 18 18 34 18s28 -2 34 -18M12 40c8 6 14 6 20 0M60 40c6 6 12 6 20 0', 46, 48],
  ruee: ['M8 22h30M16 34h26M8 46h30M50 14l24 20l-24 20', 50, 34],
  portail: ['M16 14a20 7 0 1 0 .1 0M26 20v14M76 40a20 7 0 1 0 .1 0M40 30c14 -2 24 2 32 14M74 34l0 12l-12 -3', 26, 12],
  bouclier: ['M46 8c14 8 22 8 30 8c0 22 -8 34 -30 42C24 50 16 38 16 16c8 0 16 0 30 -8zM34 32l9 9l16 -17', 46, 58],
  encre: ['M54 50a11 11 0 0 1 -3 -21a15 15 0 0 1 28 -5a13 13 0 0 1 2 26zM40 20l-14 12l14 12M26 32h16', 14, 32],
  jet: ['M8 32h58M8 20h34M8 44h34M62 18l18 14l-18 14', 10, 32],
  ventouses: ['M12 12h68M28 12v14M46 12v26M64 12v14', 46, 46],
};
export const TECH_IDS = [...TECHS.flat(), ...Object.values(ATOUTS), ENCRE].map((t) => t.id);

export function traceSVG(id) {
  const [d, x, y] = TRACES[id] || TRACES.demitour;
  return `<svg class="gp-trace" viewBox="0 0 92 64" aria-hidden="true" focusable="false"><path d="${d}"/><circle cx="${x}" cy="${y}" r="7"/></svg>`;
}
