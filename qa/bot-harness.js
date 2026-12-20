/**
 * Bot test bench (Turf War): a real Arena + Paint + Projectiles and 10 Combatants (5 v 5) driven by
 * BotBrain, simulated at a fixed 1/60 step as fast as the CPU allows. The `Sim` class is the
 * minimal `game` the AI and Projectiles need, including the weapon / ink / pad / respawn rules
 * described in the bot brief. Driven by qa/bot-run.mjs through window.__bot; results end up in
 * window.__BOTSTATS__.
 */
import * as THREE from 'three';
import { Arena } from '../src/world/arena.js';
import { Paint } from '../src/world/paint.js';
import { MAPS, BOT_NAMES, TEAM_COLORS } from '../src/world/maps.js';
import { FX } from '../src/fx/particles.js';
import { Projectiles, WEAPONS } from '../src/game/weapons.js';
import { Combatant } from '../src/game/combatant.js';
import { BotBrain } from '../src/game/bot.js';
import { TUNE } from '../src/config.js';
import { GLOBAL_UNIFORMS } from '../src/render/shaderMods.js';
import { mulberry32 } from '../src/util/math.js';

const DT = 1 / 60;
const BOMB = 3, SPECIAL = 4;
const WNAME = ['gicleur', 'rouleau', 'harpon', 'bombe', 'trouNoir', 'mitraillette', 'tromblon'];
const KILLW = WNAME;
// every team gets the five main weapons (MAIN_WEAPONS = 0 Gicleur, 1 Rouleau, 2 Harpon-charge, 5 Mitraillette, 6 Tromblon)
const LOADOUT = [[0, 1, 2, 5, 6], [6, 5, 2, 1, 0]];
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Simple stand-in for the octopus model: a blob in its team colour (flat when it swims). */
function makeBlob(color, weaponType) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, emissive: color, emissiveIntensity: 0.25 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), mat);
  g.add(body);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupMat = new THREE.MeshBasicMaterial({ color: 0x101018 });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eyeMat);
    e.position.set(sx * 0.22, 0.25, -0.42);
    g.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), pupMat);
    p.position.set(sx * 0.22, 0.25, -0.56);
    g.add(p);
  }
  // weapon: tube (Gicleur), wide roller, long harpoon
  const wMat = new THREE.MeshStandardMaterial({ color: 0xe8eef8, roughness: 0.4 });
  let wMesh;
  if (weaponType === 1) {
    wMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.2, 14), wMat);
    wMesh.rotation.z = Math.PI / 2;
    wMesh.position.set(0, -0.3, -0.85);
  } else {
    const len = weaponType === 2 ? 1.6 : weaponType === 6 ? 0.9 : 0.7;
    wMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, len, 8), wMat);
    wMesh.rotation.x = Math.PI / 2;
    wMesh.position.set(0.35, 0, -0.3 - len / 2);
  }
  g.add(wMesh);
  return { root: g, body, weapon: wMesh, mat };
}

class Sim {
  constructor({ map = 0, diff = 1, seed = 1, perTeam = 5, duration = 180 }) {
    this.mapIndex = map;
    this.duration = duration;
    this.rng = mulberry32(seed * 9973 + map * 31 + 5);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04142a);
    this.scene.add(new THREE.HemisphereLight(0xcfeaff, 0x1c3552, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2.0);
    sun.position.set(30, 60, 40);
    this.scene.add(sun);
    this.arena = new Arena(this.scene, MAPS[map]);
    this.paint = new Paint(this.arena);
    this.teamColors = TEAM_COLORS[seed % TEAM_COLORS.length];
    this.paint.setTeamColors(this.teamColors[0], this.teamColors[1]);
    this.arena.setTeamColors?.(this.teamColors[0], this.teamColors[1]);
    this.fx = new FX(this.scene);
    this.audio = null;
    this.time = 0;
    this.combatants = [];
    this.projectiles = new Projectiles(this.scene, this.fx, this);
    this.frames = 0;
    this.errors = [];
    this.stats = {
      map: MAPS[map].id, mapIndex: map, difficulty: diff, seed, simTime: 0,
      coverage: { t1: 0, t2: 0, total: 0 }, coverageTimeline: [], planetCoverage: [],
      paintByWeapon: { gicleur: 0, rouleau: 0, harpon: 0, mitraillette: 0, tromblon: 0 }, paintShareByWeapon: {},
      kills: 0, killsByWeapon: { gicleur: 0, rouleau: 0, harpon: 0, bombe: 0, trouNoir: 0, mitraillette: 0, tromblon: 0 },
      deaths: 0, voidDeaths: 0, blackHoleDeaths: 0, envDeathPct: 0,
      swimSeconds: 0, padUses: 0, padFails: 0, grapples: 0, grappleMisses: 0, bombs: 0, specials: 0, inkLaunches: 0, jumps: 0,
      planetChanges: 0, stuckEvents: [], maxStillSeconds: 0, perBot: [], envLog: [], modeSeconds: {},
    };
    const diffs = Array.isArray(diff) ? diff : null;
    let n = 0;
    for (let team = 1; team <= 2; team++) {
      for (let i = 0; i < perTeam; i++) {
        const c = new Combatant({ id: `bot-${n + 1}`, name: BOT_NAMES[n], color: this.teamColors[team - 1], kind: 'bot' });
        c.team = team;
        c.weaponType = LOADOUT[team - 1][i % 5];
        c.ink = 1;
        c.special = 0;
        c.charge = 0;
        c.rolling = false;
        c.swimming = false;
        c.paintPoints = 0;
        c.fireCd = 0;
        c.bombCd = 0;
        c.padCd = 0;
        c.lastFireT = -99;
        c.rollT = 0;
        c.rollHit = new Map();
        c.difficulty = diffs ? diffs[team - 1] : diff;
        c.brain = new BotBrain(c, this, c.difficulty);
        c.blob = makeBlob(c.color, c.weaponType);
        this.scene.add(c.blob.root);
        c.line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
          new THREE.LineBasicMaterial({ color: c.color }));
        c.line.frustumCulled = false;
        this.scene.add(c.line);
        c.st = {
          name: c.name, team, weapon: WNAME[c.weaponType], difficulty: c.difficulty, kills: 0, deaths: 0, envDeaths: 0,
          painted: 0, swim: 0, pads: 0, grapples: 0, bombs: 0, specials: 0, planetChanges: 0, lastPlanet: null,
          rel: new THREE.Vector3(), samples: [], sampleT: 0, still: 0, stillFlagged: false, prev: new THREE.Vector3(),
          trace: [], modes: {}, padFrom: null, padT: 0,
        };
        this.combatants.push(c);
        n++;
      }
    }
    for (const c of this.combatants) this.spawn(c);
  }

  /* ---------------------------------------------------------- game glue (what BotBrain / Projectiles use) */

  matchTimeLeft() { return Math.max(0, this.duration - this.time); }

  byId(id) { return this.combatants.find((o) => o.id === id); }

  paintAt(point, radius, team, ownerId) {
    const gained = this.paint.splat(point, radius, team);
    if (gained > 0) {
      const o = this.byId(ownerId);
      if (o) {
        o.special = Math.min(1, o.special + gained * TUNE.specialPerArea);
        o.paintPoints += gained;
        o.st.painted += gained;
        this.stats.paintByWeapon[WNAME[o.weaponType]] += gained;
      }
    }
    return gained;
  }

  onProjectileHit(p, c, damage) {
    if (c.team === p.team) return;
    this.damage(c, damage, p.owner, p.weapon);
  }

  onExplosion(p, pos, radius, damage, knock) {
    for (const c of this.combatants) {
      if (!c.alive || c.team === p.team) continue;
      const d = c.body.pos.distanceTo(pos);
      if (d > radius + c.body.radius) continue;
      const k = 1 - THREE.MathUtils.clamp((d - c.body.radius) / radius, 0, 1) * 0.75;
      _v.subVectors(c.body.pos, pos).addScaledVector(c.body.up, 0.4).normalize().multiplyScalar(knock * k);
      c.body.impulse(_v);
      this.damage(c, damage * k, p.owner, p.weapon);
    }
  }

  spawn(c) {
    const sp = this.arena.pickSpawn(c.team, this.rng);
    c.body.placeAt(sp.pos, sp.up);
    c.body.events.length = 0;
    c.alive = true;
    c.health = TUNE.maxHealth;
    c.protectT = TUNE.spawnProtect;
    c.lastAttacker = null;
    c.lastHitT = -99;
    c.ink = 1;
    c.charge = 0;
    c.charging = false;
    c.rolling = false;
    c.fireCd = 0;
    c.bombCd = 0;
    c.padCd = 0;
    c.renderPos.copy(c.body.pos);
    // face along the ground
    c.look.set(0.3, 0.2, 0.9).addScaledVector(sp.up, -c.look.dot(sp.up)).normalize();
    c.st.lastPlanet = null;
    c.st.prev.copy(c.body.pos);
    c.st.samples.length = 0;
    c.st.still = 0;
    c.st.stillFlagged = false;
    c.st.trace.length = 0;
    c.st.padFrom = null;
    c.blob.root.visible = true;
    c.brain.reset();
  }

  kill(c, killerId, weapon, cause) {
    if (!c.alive) return;
    c.alive = false;
    c.respawnT = TUNE.respawnTime;
    c.deaths++;
    c.st.deaths++;
    c.blob.root.visible = false;
    c.line.visible = false;
    const S = this.stats;
    S.deaths++;
    if (cause === 'void' || cause === 'blackhole') {
      if (cause === 'void') S.voidDeaths++; else S.blackHoleDeaths++;
      c.st.envDeaths++;
      S.envLog.push({ bot: c.name, t: +this.time.toFixed(1), cause, sinceHit: +(this.time - c.lastHitT).toFixed(1), trace: c.st.trace.slice(-14) });
    } else {
      const k = this.byId(killerId);
      if (k) { k.kills++; k.st.kills++; k.special = Math.min(1, k.special + TUNE.specialPerKill); }
      S.kills++;
      S.killsByWeapon[KILLW[weapon]]++;
    }
    this.fx.splash(c.body.pos, c.body.up, c.color, 30, 9);
  }

  damage(c, dmg, ownerId, weapon) {
    if (!c.alive || c.protectT > 0 || dmg <= 0) return;
    c.health -= dmg;
    c.lastHitT = this.time;
    c.lastAttacker = ownerId;
    c.brain.onDamaged?.(ownerId);
    if (c.health <= 0) this.kill(c, ownerId, weapon, 'weapon');
  }

  /** Projectile from the weapon muzzle toward the point the eye is looking at. */
  shoot(c, weapon, { yaw = 0, charge = 1, spread = 0 } = {}) {
    const w = WEAPONS[weapon];
    const up = c.body.up;
    const hit = this.arena.raycast(c.eye, c.look, 60);
    const aim = _a.copy(c.eye).addScaledVector(c.look, hit ? Math.max(hit.t, 1.5) : 40);
    const right = _b.crossVectors(c.look, up).normalize();
    const muzzle = _v.copy(c.eye).addScaledVector(right, 0.28).addScaledVector(c.look, 0.55).addScaledVector(up, -0.1);
    const dir = _c.subVectors(aim, muzzle).normalize();
    if (yaw) dir.applyAxisAngle(up, yaw);
    if (spread > 0) {
      dir.x += (this.rng() * 2 - 1) * spread;
      dir.y += (this.rng() * 2 - 1) * spread;
      dir.z += (this.rng() * 2 - 1) * spread;
      dir.normalize();
    }
    this.projectiles.spawn({ owner: c.id, team: c.team, weapon, pos: muzzle, vel: dir.clone().multiplyScalar(w.speed), color: c.color, charge });
    c.lastFireT = this.time;
  }

  weapons(c, input, dt) {
    const b = c.body;
    const wt = c.weaponType, w = WEAPONS[wt];
    const canFire = !b.squid;
    c.fireCd = Math.max(0, c.fireCd - dt);
    c.bombCd = Math.max(0, c.bombCd - dt);
    c.rolling = false;
    if (w.kind === 'shooter' || w.kind === 'blaster') {
      const trig = input.fireHeld || (w.kind === 'blaster' && input.firePressed);
      if (canFire && trig && c.fireCd <= 0 && c.ink >= w.inkCost) {
        this.shoot(c, wt, { spread: w.spread });
        c.ink -= w.inkCost;
        c.fireCd = w.interval;
      }
    } else if (wt === 1) {
      if (canFire && input.firePressed && c.fireCd <= 0 && c.ink >= w.inkCost) {
        for (let i = 0; i < w.fan; i++) this.shoot(c, 1, { yaw: (i / (w.fan - 1) - 0.5) * w.fanAngle, spread: 0.03 });
        c.ink -= w.inkCost;
        c.fireCd = w.interval;
        c.rollHold = 0;
      }
      if (canFire && input.fireHeld && b.grounded && c.ink > 0) {
        c.rollHold = (c.rollHold || 0) + dt;
        if (c.rollHold > 0.18) {
          c.rolling = true;
          c.ink = Math.max(0, c.ink - w.rollCost * dt);
          c.lastFireT = this.time;
          // direction the roller moves (falls back to the facing direction)
          const tang = _a.copy(b.vel);
          if (b.groundPlanet) tang.sub(b.groundPlanet.vel);
          tang.addScaledVector(b.up, -tang.dot(b.up));
          if (tang.lengthSq() < 1) tang.copy(c.fwd);
          tang.normalize();
          const front = _b.copy(b.pos).addScaledVector(b.up, -b.radius).addScaledVector(tang, 0.55);
          c.rollT -= dt;
          if (c.rollT <= 0) {
            c.rollT = 1 / 30;
            this.paintAt(front, w.rollPaint, c.team, c.id);
          }
          for (const o of this.combatants) {
            if (!o.alive || o.team === c.team) continue;
            if (o.body.pos.distanceTo(_v.copy(front).addScaledVector(b.up, b.radius)) < 1.45) {
              const last = c.rollHit.get(o.id) ?? -9;
              if (this.time - last > 0.4) { c.rollHit.set(o.id, this.time); this.damage(o, w.rollDamage, c.id, 1); }
            }
          }
        }
      } else c.rollHold = 0;
    } else {
      if (canFire && input.fireHeld && c.fireCd <= 0 && c.ink >= w.inkCost) {
        c.charging = true;
        c.charge = Math.min(1, c.charge + dt / w.chargeTime);
      } else if (c.charging) {
        if (canFire && !input.fireHeld) {
          const cost = w.inkCost + (w.chargeCost - w.inkCost) * c.charge;
          this.shoot(c, 2, { charge: c.charge });
          c.ink = Math.max(0, c.ink - cost);
          c.fireCd = w.interval;
        }
        c.charging = false;
        c.charge = 0;
      }
    }
    if (input.bombPressed && canFire && c.bombCd <= 0 && c.ink >= TUNE.bombCost) {
      this.shoot(c, BOMB);
      c.ink -= TUNE.bombCost;
      c.bombCd = 0.5;
      this.stats.bombs++; c.st.bombs++;
    }
    if (input.specialPressed && canFire && c.special >= 1) {
      this.shoot(c, SPECIAL);
      c.special = 0;
      this.stats.specials++; c.st.specials++;
    }
    // ink tank
    if (b.swimming) c.ink = Math.min(1, c.ink + TUNE.inkRefillSwim * dt);
    else if (this.time - c.lastFireT > TUNE.inkRefillDelay) c.ink = Math.min(1, c.ink + TUNE.inkRefillIdle * dt);
  }

  /* --------------------------------------------------------------- step */

  step(visual) {
    const dt = DT, S = this.stats;
    this.time += dt;
    S.simTime = this.time;
    GLOBAL_UNIFORMS.uTime.value = this.time;
    this.arena.update(this.time, dt);
    for (const c of this.combatants) {
      const st = c.st, b = c.body;
      if (!c.alive) {
        c.respawnT -= dt;
        if (c.respawnT <= 0) this.spawn(c);
        continue;
      }
      c.protectT = Math.max(0, c.protectT - dt);
      c.padCd = Math.max(0, c.padCd - dt);
      // ---- contract: brain -> body
      const input = c.brain.think(dt);
      if (!(Math.abs(input.look.lengthSq() - 1) < 1e-3) || !(Math.abs(input.fwd.lengthSq() - 1) < 1e-3) ||
        !Number.isFinite(input.moveX + input.moveY)) {
        this.errors.push(`t=${this.time.toFixed(2)} ${c.id}: invalid BotInput look=${input.look.toArray()} fwd=${input.fwd.toArray()} move=${input.moveX},${input.moveY}`);
      }
      c.look.copy(input.look);
      c.fwd.copy(input.fwd);
      c.updateEye();
      const feet = _v.copy(b.pos).addScaledVector(b.up, -b.radius);
      const tAt = b.grounded ? this.paint.teamAt(feet, 1.0) : 0;
      const inkUnder = tAt === 0 ? 0 : tAt === c.team ? 1 : -1;
      const speedMul = c.rolling ? WEAPONS[1].rollSpeedMul : c.charging ? WEAPONS[2].chargeSpeedMul : 1;
      b.step({ ...input, eye: c.eye, inkUnder, speedMul }, this.arena, dt);
      c.renderPos.copy(b.pos);
      c.updateEye();
      c.swimming = b.swimming;
      this.weapons(c, input, dt);
      // ---- launch pads
      if (b.grounded && c.padCd <= 0) {
        const pad = this.arena.padAt(b.pos);
        if (pad) {
          this.arena.padLaunchVelocity(pad, b.vel);
          b.grounded = false;
          b.launched = true;
          c.padCd = 1;
          S.padUses++; st.pads++;
          st.padFrom = pad.planet;
          st.padTarget = pad.target;
          st.padT = this.time;
        }
      }
      if (st.padFrom && b.grounded && this.time - st.padT > 0.5) {
        if (b.groundPlanet === st.padFrom && st.padTarget !== st.padFrom) S.padFails++;
        st.padFrom = null;
      }
      // ---- enemy ink, healing
      if (b.grounded && inkUnder === -1 && c.health > TUNE.enemyInkFloor && c.protectT <= 0) {
        c.health = Math.max(TUNE.enemyInkFloor, c.health - TUNE.enemyInkDps * dt);
        c.lastHitT = this.time;
      }
      if (b.swimming) c.health = Math.min(TUNE.maxHealth, c.health + TUNE.swimHealRate * dt);
      else if (this.time - c.lastHitT > TUNE.regenDelay) c.health = Math.min(TUNE.maxHealth, c.health + TUNE.regenRate * dt);
      // ---- stats
      if (b.swimming) { st.swim += dt; S.swimSeconds += dt; }
      const mode = c.brain.hop ? 'hop' : !b.grounded ? 'air' : c.brain.mode;
      st.modes[mode] = (st.modes[mode] || 0) + dt;
      const moved = _a.subVectors(b.pos, st.prev);
      if (b.grounded && b.groundPlanet) moved.addScaledVector(b.groundPlanet.vel, -dt);
      st.rel.add(moved);
      st.prev.copy(b.pos);
      if (b.grounded && b.groundPlanet) {
        if (st.lastPlanet && st.lastPlanet !== b.groundPlanet) { st.planetChanges++; S.planetChanges++; }
        st.lastPlanet = b.groundPlanet;
      }
      // stillness: how far did the bot get from where it was 10 s ago (planet frame)?
      st.sampleT -= dt;
      if (st.sampleT <= 0) {
        st.sampleT = 0.25;
        const br = c.brain;
        st.trace.push(`${this.time.toFixed(2)} ${b.grounded ? 'G' : 'A'}${b.swimming ? 's' : ''} p=${b.groundPlanet ? b.groundPlanet.index : '-'} src=${b.gravity.source ? (b.gravity.source.index ?? 'BH') : '-'} mode=${mode} goal=${br.goal.planet ? br.goal.planet.index : '-'} step=${br.step ? (br.step.pad ? 'pad' : br.step.node.planet ? 'P' + br.step.node.planet.index : 'anchor') : '-'} hop=${br.hop ? br.hop.kind + ':' + br.hop.phase + (br.hop.rescue ? ':R' : '') : '-'} gr=${b.grapple.state} ink=${c.ink.toFixed(2)} hp=${c.health.toFixed(0)} sp=${b.speed.toFixed(0)} uns=${br.unsafe ? 1 : 0} fl=${br.flight ? 1 : 0} front=${br.frontScore.toFixed(1)}`);
        if (st.trace.length > 44) st.trace.shift();
        st.samples.push(st.rel.clone());
        if (st.samples.length > 41) st.samples.shift();
        if (st.samples.length === 41) {
          let ex = 0;
          for (const q of st.samples) ex = Math.max(ex, q.distanceTo(st.samples[0]));
          if (ex < 2) {
            st.still += 0.25;
            if (!st.stillFlagged) {
              st.stillFlagged = true;
              S.stuckEvents.push({ bot: c.name, weapon: st.weapon, t: +this.time.toFixed(1), planet: b.groundPlanet ? b.groundPlanet.index : null, trace: st.trace.slice(-41, -1).filter((_, i) => i % 5 === 0) });
            }
          } else { st.still = 0; st.stillFlagged = false; }
          S.maxStillSeconds = Math.max(S.maxStillSeconds, st.still ? st.still + 10 : 0);
        }
      }
      // ---- body events
      let dead = null;
      for (const e of b.events) {
        if (e.type === 'jump') S.jumps++;
        else if (e.type === 'inkLaunch') S.inkLaunches++;
        else if (e.type === 'grappleAttach') { S.grapples++; st.grapples++; }
        else if (e.type === 'grappleMiss') S.grappleMisses++;
        else if (e.type === 'void') dead = dead || 'void';
        else if (e.type === 'blackhole') dead = 'blackhole';
      }
      b.events.length = 0;
      if (dead) this.kill(c, null, 0, dead);
      if (visual && c.alive) this.pose(c);
    }
    this.projectiles.update(dt);
    if (visual) { this.fx.update(dt); this.paint.update(); }
    this.frames++;
    if (this.frames % 1800 === 0) {
      const cv = this.paint.coverage();
      S.coverageTimeline.push({ t: Math.round(this.time), t1: +(cv.t1 * 100).toFixed(1), t2: +(cv.t2 * 100).toFixed(1) });
    }
  }

  pose(c) {
    const b = c.body, blob = c.blob;
    blob.root.position.copy(b.pos);
    const m = new THREE.Matrix4();
    const z = _a.copy(c.fwd).negate();
    const x = _b.crossVectors(b.up, z).normalize();
    z.crossVectors(x, b.up).normalize();
    m.makeBasis(x, b.up, z);
    blob.root.quaternion.setFromRotationMatrix(m);
    blob.body.scale.set(b.swimming ? 1.5 : 1, b.swimming ? 0.25 : 1, b.swimming ? 1.5 : 1);
    blob.body.position.y = b.swimming ? -0.4 : 0;
    blob.weapon.visible = !b.squid;
    const g = b.grapple;
    c.line.visible = g.state === 'attached' || g.state === 'shoot';
    if (c.line.visible) {
      const pa = c.line.geometry.attributes.position;
      pa.setXYZ(0, b.pos.x, b.pos.y, b.pos.z);
      pa.setXYZ(1, g.point.x, g.point.y, g.point.z);
      pa.needsUpdate = true;
    }
  }

  finish() {
    const S = this.stats;
    const cv = this.paint.coverage();
    S.coverage = { t1: +(cv.t1 * 100).toFixed(1), t2: +(cv.t2 * 100).toFixed(1), total: +((cv.t1 + cv.t2) * 100).toFixed(1) };
    S.planetCoverage = this.paint.planetCoverage().map((p, i) => ({ planet: i, t1: Math.round(p.t1 * 100), t2: Math.round(p.t2 * 100) }));
    const tot = Object.values(S.paintByWeapon).reduce((a, b) => a + b, 0) || 1;
    for (const k of Object.keys(S.paintByWeapon)) {
      S.paintShareByWeapon[k] = +(100 * S.paintByWeapon[k] / tot).toFixed(1);
      S.paintByWeapon[k] = Math.round(S.paintByWeapon[k]);
    }
    S.swimSeconds = +S.swimSeconds.toFixed(1);
    S.envDeathPct = +(100 * (S.voidDeaths + S.blackHoleDeaths) / Math.max(1, S.deaths)).toFixed(1);
    const modes = {};
    S.perBot = this.combatants.map((c) => {
      for (const [k, v] of Object.entries(c.st.modes)) modes[k] = (modes[k] || 0) + v;
      return {
        name: c.st.name, team: c.st.team, weapon: c.st.weapon, difficulty: c.st.difficulty, kills: c.st.kills, deaths: c.st.deaths,
        envDeaths: c.st.envDeaths, painted: Math.round(c.st.painted), swim: +c.st.swim.toFixed(1), pads: c.st.pads, grapples: c.st.grapples,
        bombs: c.st.bombs, specials: c.st.specials, planetChanges: c.st.planetChanges,
      };
    });
    for (const k of Object.keys(modes)) modes[k] = Math.round(modes[k]);
    S.modeSeconds = modes;
    S.errors = this.errors.slice(0, 10);
    return S;
  }
}

/* ------------------------------------------------------------ rendering */

let sim = null;
const canvas = document.getElementById('c');
let renderer = null;
const camera = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 800);

function render(view = 'overview') {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1280, 720, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  sim.paint.update();
  for (const c of sim.combatants) if (c.alive) sim.pose(c);
  const alive = sim.combatants.filter((c) => c.alive);
  let info = view;
  if (view === 'overview' || view === 'overview2' || alive.length === 0) {
    const R = sim.arena.boundsRadius * 0.86;
    camera.up.copy(UP);
    if (view === 'overview2') camera.position.set(-R * 0.75, -R * 0.45, -R * 0.95);
    else camera.position.set(R * 0.75, R * 0.5, R * 0.95);
    camera.lookAt(0, 0, 0);
  } else {
    // a bot in a fight if there is one, otherwise one that paints
    let c = alive.find((o) => o.brain.mode === 'fight' && o.brain.target && o.brain.target.alive && o.body.grounded);
    if (view === 'paint' || !c) c = alive.find((o) => o.brain.mode === 'paint' && o.body.grounded && (view !== 'roller' || o.weaponType === 1)) || alive[0];
    const up = c.body.up;
    const fwd = _a.copy(c.fwd);
    camera.position.copy(c.body.pos).addScaledVector(fwd, -7.5).addScaledVector(up, 4.5);
    camera.up.copy(up);
    camera.lookAt(_v.copy(c.body.pos).addScaledVector(fwd, 5));
    info = `${view} — ${c.name} (équipe ${c.team}, ${WEAPONS[c.weaponType].name}, ${Math.round(c.health)} PV, encre ${Math.round(c.ink * 100)} %, spéciale ${Math.round(c.special * 100)} %) mode ${c.brain.mode}` +
      (c.brain.target ? ` — vise ${c.brain.target.name}` : '');
  }
  renderer.render(sim.scene, camera);
  const S = sim.stats;
  const cv = sim.paint.coverage();
  document.getElementById('hud').textContent =
    `${MAPS[sim.mapIndex].name} — t=${sim.time.toFixed(0)} s — ${info}\n` +
    `surface : équipe 1 ${(cv.t1 * 100).toFixed(1)} % — équipe 2 ${(cv.t2 * 100).toFixed(1)} %   éliminations ${S.kills}   vide ${S.voidDeaths} / trou noir ${S.blackHoleDeaths}\n` +
    `rampes ${S.padUses}  grappins ${S.grapples}  bombes ${S.bombs}  super ${S.specials}  nage ${S.swimSeconds.toFixed ? S.swimSeconds.toFixed(0) : S.swimSeconds} s\n` +
    sim.combatants.map((c) => `${c.team === 1 ? '①' : '②'} ${c.name} [${WNAME[c.weaponType]}] ${c.kills}/${c.deaths} ${Math.round(c.paintPoints)} u²`).join('\n');
  return info;
}

window.__BOTSTATS__ = {};
window.__bot = {
  init(opts) { sim = new Sim(opts); window.__sim = sim; return { map: MAPS[opts.map || 0].id, planets: sim.arena.planets.length }; },
  /** Simulate `seconds`; the last `visualSeconds` also animate particles for a capture. */
  run(seconds, visualSeconds = 0) {
    const n = Math.round(seconds / DT);
    const nv = Math.round(visualSeconds / DT);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) sim.step(i >= n - nv);
    return { simTime: sim.time, wallMs: Math.round(performance.now() - t0), kills: sim.stats.kills };
  },
  render,
  finish(key) {
    const s = sim.finish();
    window.__BOTSTATS__[key || s.map] = s;
    return s;
  },
};
window.__botReady = true;
