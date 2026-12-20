/**
 * Turf-war arenas. Every map is point-symmetric (180° around the Y axis) so both teams get the
 * same layout. bases[0] belongs to team 1, bases[1] to team 2. Each base has a launch pad that
 * throws you toward the middle. pads[] are extra gravity launch pads.
 * Octopus: walks 9 u/s, swims 16 u/s, jumps ~2.3 high, ink-launches ~4.5 high, grapple range 36.
 */
export const MAPS = [
  {
    id: 'lagon',
    name: 'Le Lagon',
    blurb: 'Deux bases de sable face à face, un grand astre d’algues au milieu. Parfait pour apprendre.',
    sky: 'shallow',
    music: 1,
    seed: 11,
    planets: [
      { pos: [0, 0, 0], r: 12, theme: 'algae' },
      { pos: [-30, 0, 0], r: 7, theme: 'sand', boulders: 2 },
      { pos: [30, 0, 0], r: 7, theme: 'sand', boulders: 2 },
      { pos: [-13, 13, 9], r: 6, theme: 'coral' },
      { pos: [13, 13, -9], r: 6, theme: 'coral' },
      { pos: [-13, -13, -9], r: 6, theme: 'rock' },
      { pos: [13, -13, 9], r: 6, theme: 'rock' },
    ],
    bases: [
      { planet: 1, pad: [1, 0, 0], target: 0 },
      { planet: 2, pad: [-1, 0, 0], target: 0 },
    ],
    pads: [
      { planet: 3, dir: [-0.6, 0.2, 0.75], target: 1 },
      { planet: 4, dir: [0.6, 0.2, -0.75], target: 2 },
    ],
    anchors: [
      [-22, 7, 4], [22, 7, -4], [-22, -7, -4], [22, -7, 4],
      [0, 19, 0], [0, -19, 0], [0, 4, 19], [0, -4, -19],
    ],
  },
  {
    id: 'recif',
    name: 'Le Récif',
    blurb: 'Un récif corallien entouré de quatre îles flottantes. On se bat surtout dans les airs.',
    sky: 'reef',
    music: 3,
    seed: 23,
    planets: [
      { pos: [0, 0, 0], r: 10, theme: 'coral' },
      { pos: [0, 0, -32], r: 7, theme: 'coral', boulders: 2 },
      { pos: [0, 0, 32], r: 7, theme: 'coral', boulders: 2 },
      { pos: [-17, 9, -14], r: 6, theme: 'crystal' },
      { pos: [17, 9, 14], r: 6, theme: 'crystal' },
      { pos: [17, -9, -14], r: 6.5, theme: 'algae' },
      { pos: [-17, -9, 14], r: 6.5, theme: 'algae' },
    ],
    bases: [
      { planet: 1, pad: [0, 0, 1], target: 0 },
      { planet: 2, pad: [0, 0, -1], target: 0 },
    ],
    pads: [
      { planet: 0, dir: [0, 1, 0], target: 3 },
      { planet: 0, dir: [0, -1, 0], target: 4 },
    ],
    anchors: [
      [-9, 12, -22], [9, 12, 22], [9, -12, -22], [-9, -12, 22],
      [-22, 0, 0], [22, 0, 0], [0, 17, 0], [0, -17, 0],
    ],
  },
  {
    id: 'siphon',
    name: 'Le Siphon',
    blurb: 'Un trou noir aquatique au centre, des planètes en orbite autour. Peins vite, ne tombe pas.',
    sky: 'abyss',
    music: 5,
    seed: 37,
    blackHole: { pos: [0, 0, 0], r: 3.2, strength: 4300, field: 62 },
    planets: [
      { pos: [-40, 0, 0], r: 7, theme: 'vent', boulders: 2 },
      { pos: [40, 0, 0], r: 7, theme: 'vent', boulders: 2 },
      { pos: [0, 0, 0], r: 6.5, theme: 'crystal', orbit: { radius: 22, speed: 0.07, axis: [0, 1, 0], phase: 0 }, field: 18.5 },
      { pos: [0, 0, 0], r: 6.5, theme: 'crystal', orbit: { radius: 22, speed: 0.07, axis: [0, 1, 0], phase: Math.PI }, field: 18.5 },
      { pos: [0, 0, 0], r: 6, theme: 'vent', orbit: { radius: 22, speed: 0.07, axis: [0, 1, 0], phase: Math.PI / 2 }, field: 18 },
      { pos: [0, 0, 0], r: 6, theme: 'vent', orbit: { radius: 22, speed: 0.07, axis: [0, 1, 0], phase: -Math.PI / 2 }, field: 18 },
      { pos: [0, 26, 0], r: 7.5, theme: 'rock' },
      { pos: [0, -26, 0], r: 7.5, theme: 'rock' },
    ],
    bases: [
      { planet: 0, pad: [1, 0.25, 0], target: 6 },
      { planet: 1, pad: [-1, -0.25, 0], target: 7 },
    ],
    pads: [
      { planet: 6, dir: [0, 1, 0], target: 1 },
      { planet: 7, dir: [0, -1, 0], target: 0 },
    ],
    anchors: [
      [-30, 12, 8], [30, -12, -8], [-30, -12, -8], [30, 12, 8],
      [0, 14, 22], [0, -14, -22], [14, 14, -14], [-14, -14, 14],
    ],
  },
];

/** Team ink colour pairs (one is picked per match). */
export const TEAM_COLORS = [
  ['#ff6a1f', '#3a6bff'],
  ['#ff3fa4', '#2fe07a'],
  ['#ffd21f', '#8a3bff'],
  ['#ff4a4a', '#22d3ee'],
];

export const BOT_NAMES = [
  'Octave', 'Ventouse', 'Sépia', 'Calamar Joe', 'Bulle', 'Tentacool', 'Kraken Jr', 'Encre-Noire',
  'Nautile', 'Moule Rouge', 'Pieuvre-Lune', 'Abysso', 'Céphalo', 'Gloups', 'Plancton', 'Mollusca',
];

export const WEAPON_NAMES = ['Nautilus', 'Gyroflux', 'Harpon boréal', 'Bombe', 'Trou noir', 'Rafale corail', 'Canon abyssal'];

/** Kept for compatibility with older modules (UI previews); team colours are used in matches. */
export const PLAYER_COLORS = ['#ff6a1f', '#3a6bff', '#ff3fa4', '#2fe07a', '#ffd21f', '#8a3bff', '#ff4a4a', '#22d3ee'];
