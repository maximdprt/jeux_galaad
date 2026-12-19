/**
 * Arena definitions. Units: the octopus is ~1.1 tall, runs at 10 u/s, jumps ~2.3 high.
 * Gaps between planet surfaces of 3–6 are crossed with jump + ink dash; larger gaps need
 * the tentacle grapple (range 36) or the floating anemone anchors.
 */
export const MAPS = [
  {
    id: 'lagon',
    name: 'Le Lagon',
    blurb: 'Cinq planètes de sable et d’algues sous une lumière claire. Idéal pour apprendre.',
    sky: 'shallow',
    music: 1,
    seed: 11,
    planets: [
      { pos: [0, 0, 0], r: 13, theme: 'sand' },
      { pos: [2, 25, 5], r: 7, theme: 'algae' },
      { pos: [23, -5, -8], r: 6.5, theme: 'coral' },
      { pos: [-21, -9, 9], r: 8, theme: 'algae' },
      { pos: [-5, 6, -26], r: 6, theme: 'sand' },
      { pos: [8, -24, 14], r: 5.5, theme: 'rock' },
    ],
    anchors: [
      [14, 16, 0],
      [-14, 13, -10],
      [-15, -20, -4],
      [18, -17, 6],
      [10, 4, -22],
      [-4, -2, 26],
    ],
  },
  {
    id: 'recif',
    name: 'Le Récif',
    blurb: 'Un anneau de récifs coralliens autour d’un gros astre. Beaucoup de vols planés.',
    sky: 'reef',
    music: 3,
    seed: 23,
    planets: [
      { pos: [0, 0, 0], r: 11, theme: 'coral' },
      { pos: [25, 4, 0], r: 6.5, theme: 'coral' },
      { pos: [8, -3, 24], r: 7, theme: 'sand' },
      { pos: [-20, 5, 15], r: 6, theme: 'crystal' },
      { pos: [-20, -4, -15], r: 7.5, theme: 'coral' },
      { pos: [8, 3, -24], r: 6, theme: 'algae' },
      { pos: [0, 28, 0], r: 5, theme: 'crystal' },
      { pos: [0, -28, 2], r: 5.5, theme: 'rock' },
    ],
    anchors: [
      [16, 14, 10],
      [-12, 16, 0],
      [12, -16, -10],
      [-12, -16, 6],
      [20, -6, -16],
      [-24, 0, 0],
      [0, 6, 30],
    ],
  },
  {
    id: 'siphon',
    name: 'Le Siphon',
    blurb: 'Un trou noir aquatique au centre aspire tout. Les planètes tournent autour. Ne tombe pas.',
    sky: 'abyss',
    music: 5,
    seed: 37,
    blackHole: { pos: [0, 0, 0], r: 3.2, strength: 5200, field: 70 },
    planets: [
      { pos: [0, 0, 0], r: 6.5, theme: 'vent', orbit: { radius: 21, speed: 0.07, axis: [0, 1, 0], phase: 0 } },
      { pos: [0, 0, 0], r: 7, theme: 'crystal', orbit: { radius: 23, speed: 0.07, axis: [0, 1, 0], phase: 2.094 } },
      { pos: [0, 0, 0], r: 6, theme: 'vent', orbit: { radius: 22, speed: 0.07, axis: [0, 1, 0], phase: 4.189 } },
      { pos: [0, 30, 0], r: 8, theme: 'rock' },
      { pos: [0, -30, 0], r: 8, theme: 'crystal' },
      { pos: [40, 4, 0], r: 7, theme: 'vent' },
      { pos: [-38, -4, 10], r: 7, theme: 'rock' },
    ],
    anchors: [
      [14, 18, 10],
      [-14, 18, -10],
      [12, -18, -10],
      [-12, -18, 10],
      [30, 14, 0],
      [-28, -14, 6],
      [30, -10, 12],
      [-26, 10, -14],
    ],
  },
];

export const BOT_NAMES = [
  'Octave', 'Ventouse', 'Sépia', 'Calamar Joe', 'Bulle', 'Tentacool', 'Kraken Jr', 'Encre-Noire',
  'Nautile', 'Moule Rouge', 'Pieuvre-Lune', 'Abysso', 'Céphalo', 'Gloups', 'Plancton', 'Mollusca',
];

/** Octopus skin tints (hue offsets applied to the base coral). */
export const PLAYER_COLORS = [
  '#ff6b55', '#3fd0ff', '#b48cff', '#ffd166', '#6fe08a', '#ff7ad9', '#ff9f43', '#e8f0ff',
];
