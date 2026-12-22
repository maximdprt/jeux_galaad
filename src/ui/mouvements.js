import { TECHS } from '../game/moves.js';

/** Tracés des techniques (viewBox 92×64) : [chemin, x, y du départ]. */
const TRACES = {
  demitour: ['M10 48H58a17 17 0 0 0 0 -34H22M34 4L20 14l14 11', 10, 48],
  tornade: ['M46 32c8 -6 14 4 5 9c-14 7 -28 -5 -19 -18c12 -16 42 -10 45 11', 46, 32],
  vague: ['M8 50C26 50 32 16 54 14c18 -1 24 18 12 22c-8 2 -11 -7 -4 -9M48 50h36', 8, 50],
  tunnel: ['M16 14v22q0 14 14 14h32q14 0 14 -14V16M66 26l10 -12l10 12', 16, 14],
  meteore: ['M46 8v36M34 32l12 13l12 -13M14 56h64', 46, 8],
  rebond: ['M46 34V8M35 18L46 7l11 11M16 56c6 -22 54 -22 60 0', 46, 36],
  propulsion: ['M30 40C44 30 58 20 78 10M62 9l17 0l-5 15M26 46l-12 10M36 50l-9 9', 30, 42],
  ventouses: ['M12 12h68M28 12v14M46 12v26M64 12v14', 46, 46],
};
export const TECH_IDS = TECHS.flat().map((t) => t.id);

export function traceSVG(id) {
  const [d, x, y] = TRACES[id] || TRACES.demitour;
  return `<svg class="gp-trace" viewBox="0 0 92 64" aria-hidden="true" focusable="false"><path d="${d}"/><circle cx="${x}" cy="${y}" r="7"/></svg>`;
}
