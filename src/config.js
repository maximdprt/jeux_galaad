/**
 * Feel constants. Tuned live with the debug panel (?debug=1) — copy validated values
 * back here and into GAME_BIBLE.md §5.
 */
export const TUNE = {
  // movement
  runSpeed: 10,
  groundAccel: 75,
  airAccel: 20,
  groundFriction: 12,
  airDrag: 0.08,
  // jump & gravity
  jumpSpeed: 10.5,
  jumpCut: 0.5,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  defaultGravity: 24,
  maxFallSpeed: 45,
  // ink jet (dash)
  inkImpulse: 19,
  inkCost: 0.34,
  inkRechargeGround: 0.5,
  inkRechargeAir: 0.14,
  inkCooldown: 0.25,
  inkFloatTime: 0.22,
  // grapple
  grappleRange: 36,
  grapplePull: 42,
  grappleMaxSpeed: 27,
  grappleMaxTime: 2.6,
  grappleCooldown: 0.45,
  grappleShootTime: 0.08,
  // camera / view
  fov: 90,
  eyeHeight: 0.42,
  mouseSensitivity: 1,
  camUpLambda: 5,
  // body
  radius: 0.55,
  maxHealth: 100,
  regenDelay: 6,
  regenRate: 8,
  respawnTime: 3,
  spawnProtect: 1.5,
  // match
  fragLimit: 15,
  matchTime: 360,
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
