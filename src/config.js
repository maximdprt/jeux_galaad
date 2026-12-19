/**
 * Feel constants. Tuned live with the debug panel (?debug=1) — copy validated values
 * back here and into GAME_BIBLE.md §5.
 */
export const TUNE = {
  // movement
  runSpeed: 9,
  swimSpeed: 16,
  groundAccel: 70,
  airAccel: 18,
  groundFriction: 12,
  airDrag: 0.08,
  // jump & gravity
  jumpSpeed: 10.5,
  inkLaunchMul: 1.4,
  jumpCut: 0.5,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  defaultGravity: 24,
  maxFallSpeed: 45,
  // ink tank
  inkRefillSwim: 0.42,
  inkRefillIdle: 0.07,
  inkRefillDelay: 0.6,
  bombCost: 0.55,
  // enemy ink
  enemyInkDps: 9,
  enemyInkFloor: 40,
  swimHealRate: 30,
  // special
  specialPerArea: 1 / 55, // gauge per u² of newly painted surface
  specialPerKill: 0.15,
  // grapple
  grappleRange: 36,
  grapplePull: 42,
  grappleMaxSpeed: 27,
  grappleMaxTime: 2.6,
  grappleCooldown: 0.45,
  grappleShootTime: 0.08,
  // camera (third person)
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
  respawnTime: 4,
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
