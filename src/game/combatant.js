import * as THREE from 'three';
import { Body } from './body.js';
import { TUNE } from '../config.js';
import { WEAPONS } from './weapons.js';

/**
 * One octopus in the match: the local player, a bot, or a remote player.
 * - local / bot: simulated here (Body.step), `renderPos` = interpolated body position.
 * - remote: driven by network snapshots, `body.pos` is set from the interpolation buffer.
 */
export class Combatant {
  constructor({ id, name, color, kind }) {
    this.id = id; // string, unique in the match ("me", "bot-3", peer id…)
    this.name = name;
    this.color = color; // hex string, also the colour of their ink
    this.kind = kind; // 'local' | 'bot' | 'remote'
    this.body = new Body();
    this.renderPos = new THREE.Vector3();
    this.look = new THREE.Vector3(0, 0, -1); // aim direction (unit, world)
    this.eye = new THREE.Vector3(); // aim origin (world)
    this.fwd = new THREE.Vector3(0, 0, -1); // movement forward, tangent to body.up
    this.alive = false;
    this.health = TUNE.maxHealth;
    this.respawnT = 0;
    this.protectT = 0;
    this.lastHitT = -99;
    this.lastAttacker = null;
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.weapon = 0;
    this.ammo = WEAPONS.slice(0, 3).map((w) => w.mag);
    this.reloadT = 0;
    this.fireCd = 0;
    this.wellCd = 0;
    this.switchT = 0;
    this.model = null; // OctopusModel (bots, remotes)
    this.brain = null; // BotBrain (bots)
    this.net = null; // network bookkeeping (remotes)
    this.deathSeq = 0;
  }

  get isLocal() { return this.kind === 'local'; }
  get isBot() { return this.kind === 'bot'; }
  get isRemote() { return this.kind === 'remote'; }

  /** Eye position from the current body state. */
  updateEye() {
    this.eye.copy(this.body.pos).addScaledVector(this.body.up, TUNE.eyeHeight);
    return this.eye;
  }

  resetLoadout() {
    this.weapon = 0;
    this.ammo = WEAPONS.slice(0, 3).map((w) => w.mag);
    this.reloadT = 0;
    this.fireCd = 0;
    this.switchT = 0;
  }
}
