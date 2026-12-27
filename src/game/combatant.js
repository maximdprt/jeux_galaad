import * as THREE from 'three';
import { Body } from './body.js';
import { atoutOf, techOf } from './moves.js';
import { TUNE } from '../config.js';

/** Passif de Volt : sa technique se recharge 15 % plus vite. */
export const VOLT_RECHARGE = 1.15;

/**
 * Un poulpe du match : joueur local, bot ou joueur distant.
 * - local / bot : simulé ici (Body.step) ; `renderPos` suit le corps.
 * - distant : piloté par les instantanés du réseau.
 */
export class Combatant {
  constructor({ id, name, color, team, kind, weaponType = 0, hero = 0, variant = 0 }) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.team = team; // 1 | 2
    this.kind = kind; // 'local' | 'bot' | 'remote'
    this.weaponType = weaponType;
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
    this.lastHitDir = new THREE.Vector3();
    this.kills = 0;
    this.deaths = 0;
    this.streak = 0; // éliminations sans mourir
    this.pressure = 1;
    this.pressureT = 0; // s avant que la pression remonte
    this.fireCd = 0;
    this.charge = this.rafaleN = 0;
    this.charging = false;
    this.shockT = this.shockN = 0; // Méduse : temps de choc, décharges restantes
    this.strikeT = 0; // Marteau : clic en attente de la remontée
    this.swing = null; // Marteau : geste en cours
    this.barrel = 0; // Dauphins : buse du prochain tir
    this.model = null;
    this.brain = null;
    this.rope = null;
    this.net = null;
    this.body.team = team;
    this.body.tank = this;
    this.shield = this.shieldT = 0; // bulle bouclier de la Méduse
    this.setPilot(hero, variant);
    this.body.atout.equip(atoutOf(weaponType));
  }

  setPilot(hero, variant) {
    this.hero = this.body.hero = hero;
    this.variant = variant;
    this.body.mover.equip(techOf(hero, variant));
    this.body.mover.rate = hero === 0 ? VOLT_RECHARGE : 1;
  }

  get isLocal() { return this.kind === 'local'; }
  get isBot() { return this.kind === 'bot'; }
  get isRemote() { return this.kind === 'remote'; }

  /** État de la technique E lu par les modèles, l'interface et le réseau. */
  get move() { return this.body.geste; }
  get moveCharges() { return this.body.mover.charges; }
  get moveMax() { return this.body.mover.max; }
  get moveCd() { return this.body.mover.cd / this.body.mover.rate; }
  get moveCdMax() { return this.body.mover.cdMax / this.body.mover.rate; }
  /** Ancien nom de la pression, encore lu par quelques modules. */
  get ink() { return this.pressure; }
  set ink(v) { this.pressure = v; }

  updateEye() {
    this.eye.copy(this.body.pos).addScaledVector(this.body.up, TUNE.eyeHeight + this.body.eyeOff);
    return this.eye;
  }

  resetForSpawn() {
    this.health = TUNE.maxHealth;
    this.streak = 0;
    this.pressure = 1;
    this.pressureT = 0;
    this.fireCd = 0;
    this.charge = this.rafaleN = 0;
    this.charging = false; this.swing = null;
    this.shield = this.shieldT = 0;
    this.body.atout.equip(atoutOf(this.weaponType));
    this.strikeT = this.shockT = this.shockN = 0;
    this.lastHitT = -99;
    this.lastAttacker = null;
    this.lastHitDir.set(0, 0, 0);
  }
}
