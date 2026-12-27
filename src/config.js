/**
 * Feel constants. Tuned live with the debug panel (?debug=1) — copy validated values
 * back here and into GAME_BIBLE.md §5.
 */
export const TUNE = {
  // déplacement (mesures : qa/moves.mjs)
  runSpeed: 7.8,
  groundAccel: 79,
  airAccel: 24,
  airDrag: 0.08,
  // saut et gravité
  jumpSpeed: 10.5,
  airJumpSpeed: 9,
  airJumpRun: 9,
  jumpCut: 0.5,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  maxFallSpeed: 45,
  // pression d'eau
  pressureDelay: 0.65, // s sans tir avant la recharge
  pressureFill: 1.8, // s pour une recharge complète
  // eau d'équipe : surf (Maj), ascension (Espace)
  surfBoost: 1.4,
  surfAccel: 46,
  surfRefill: 3, // la pression remonte trois fois plus vite en surfant sur son eau
  enemyWater: .72,
  climbSpeed: 6.4,
  // balancier (clic droit)
  grappleRange: 19,
  grappleRise: 1.5, // une surface sert d'accroche au-dessus de cette hauteur
  grappleReel: 7,
  grappleMaxSpeed: 17,
  grappleMaxTime: 4,
  grappleCooldown: 1.25,
  grappleShootTime: 0.18,
  // caméra (troisième personne)
  fov: 70,
  camDistance: 4.6,
  camHeight: 1.35,
  camShoulder: 0.65,
  mouseSensitivity: 1,
  camUpLambda: 5,
  eyeHeight: 0.42,
  // body
  radius: 0.55,
  maxHealth: 100,
  regenDelay: 2.5,
  regenRate: 18,
  respawnTime: 3.2,
  spawnProtect: 2,
  // match
  matchTime: 180,
  // misc
  timeScale: 1,
};

export const DEBUG = (() => {
  try {
    return new URLSearchParams(location.search).has('debug');
  } catch {
    return false;
  }
})();

export const URLP = (() => {
  try {
    return new URLSearchParams(location.search);
  } catch {
    return new URLSearchParams();
  }
})();

export const FLAGS = {
  invincible: false,
  showColliders: false,
  showFps: DEBUG,
  freezeBots: false,
};
