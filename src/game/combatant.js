import * as THREE from 'three';
import { Body } from './body.js';
import { TUNE } from '../config.js';

/**
 * One octopus in the match: the local player, a bot, or a remote player.
 * - local / bot: simulated here (Body.step); `renderPos` = body position (sim truth).
 * - remote: driven by network snapshots.
 */
export class Combatant {
  constructor({ id, name, color, team, kind, weaponType = 0 }) {
    this.id = id;
    this.name = name;
    this.color = color; // team ink colour
    this.team = team; // 1 | 2
    this.kind = kind; // 'local' | 'bot' | 'remote'
    this.weaponType = weaponType; // 0 Gicleur, 1 Rouleau, 2 Harpon-charge
    this.body = new Body();
    this.renderPos = new THREE.Vector3();
    this.look = new THREE.Vector3(0, 0, -1);
    this.eye = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.alive = false;
    this.health = TUNE.maxHealth;
    this.respawnT = 0;
    this.protectT = 0;
    this.lastHitT = -99;
    this.lastAttacker = null;
    this.kills = 0;
    this.deaths = 0;
    this.paintPoints = 0; // u² of surface painted this match
    this.ink = 1;
    this.inkRefillT = 0;
    this.special = 0;
    this.specialNotified = false;
    this.fireCd = 0;
    this.charge = 0;
    this.charging = false;
    this.rolling = false;
    this.rollHold = 0;
    this.rollPaintT = 0;
    this.rollHits = new Map();
    this.swimming = false;
    this.model = null;
    this.brain = null;
    this.rope = null;
    this.net = null;
  }

  get isLocal() { return this.kind === 'local'; }
  get isBot() { return this.kind === 'bot'; }
  get isRemote() { return this.kind === 'remote'; }

  updateEye() {
    this.eye.copy(this.body.pos).addScaledVector(this.body.up, TUNE.eyeHeight);
    return this.eye;
  }

  resetForSpawn() {
    this.health = TUNE.maxHealth;
    this.ink = 1;
    this.fireCd = 0;
    this.charge = 0;
    this.charging = false;
    this.rolling = false;
    this.rollHold = 0;
    this.swimming = false;
    this.lastHitT = -99;
    this.lastAttacker = null;
  }
}
