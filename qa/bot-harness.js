/**
 * Bot test bench: a real Arena + Projectiles + 6 Combatants driven by BotBrain, simulated at a
 * fixed 1/60 step as fast as the CPU allows. Driven by qa/bot-run.mjs through window.__bot.
 * Results end up in window.__BOTSTATS__.
 */
import * as THREE from 'three';
import { Arena } from '../src/world/arena.js';
import { MAPS, BOT_NAMES, PLAYER_COLORS } from '../src/world/maps.js';
import { FX } from '../src/fx/particles.js';
import { Projectiles, WEAPONS, ABILITY } from '../src/game/weapons.js';
import { Combatant } from '../src/game/combatant.js';
import { BotBrain } from '../src/game/bot.js';
import { OctopusModel } from '../src/game/octopusModel.js';
import { TUNE } from '../src/config.js';
import { GLOBAL_UNIFORMS } from '../src/render/shaderMods.js';
import { mulberry32 } from '../src/util/math.js';

const DT = 1 / 60;
const MUZZLE = 0.6;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

class Sim {
  constructor({ map = 0, diff = 1, seed = 1, bots = 6 }) {
    this.mapIndex = map;
    this.rng = mulberry32(seed * 9973 + map * 31 + 5);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04142a);
    this.scene.add(new THREE.HemisphereLight(0xbfe8ff, 0x16304a, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(30, 60, 40);
    this.scene.add(sun);
    this.arena = new Arena(this.scene, MAPS[map]);
    this.fx = new FX(this.scene);
    this.audio = null;
    this.time = 0;
    this.combatants = [];
    this.projectiles = new Projectiles(this.scene, this.fx, this);
    this.frames = 0;
    this.errors = [];
    this.stats = {
      map: MAPS[map].id, mapIndex: map, difficulty: diff, seed, bots, simTime: 0,
      kills: 0, killsByWeapon: { squirt: 0, bomb: 0, harpoon: 0, well: 0 },
      deaths: 0, voidDeaths: 0, blackHoleDeaths: 0, selfKills: 0,
      shots: { squirt: 0, bomb: 0, harpoon: 0, well: 0 }, hits: { squirt: 0, bomb: 0, harpoon: 0, well: 0 },
      planetChanges: 0, grapples: 0, grappleMisses: 0, inkJets: 0, jumps: 0, pearls: 0,
      groundTime: 0, airTime: 0, distance: 0, stuckEvents: [], maxStillSeconds: 0, perBot: [], envLog: [],
    };
    const diffs = Array.isArray(diff) ? diff : null;
    for (let i = 0; i < bots; i++) {
      const c = new Combatant({ id: `bot-${i + 1}`, name: BOT_NAMES[i], color: PLAYER_COLORS[i % PLAYER_COLORS.length], kind: 'bot' });
      c.difficulty = diffs ? diffs[i % diffs.length] : diff;
      c.brain = new BotBrain(c, this, c.difficulty);
      c.model = new OctopusModel(c.color, c.name);
      this.scene.add(c.model.root);
      c.line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color: c.color }));
      c.line.frustumCulled = false;
      this.scene.add(c.line);
      c.st = {
        name: c.name, difficulty: c.difficulty, kills: 0, deaths: 0, envDeaths: 0, groundTime: 0, airTime: 0, distance: 0,
        planetChanges: 0, lastPlanet: null, rel: new THREE.Vector3(), samples: [], sampleT: 0, still: 0, stillFlagged: false,
        prev: new THREE.Vector3(), damageDealt: 0, trace: [],
      };
      this.combatants.push(c);
    }
    for (const c of this.combatants) this.spawn(c);
  }

  /* ---------------------------------------------------------- game glue */

  spawn(c) {
    const enemies = this.combatants.filter((o) => o !== c && o.alive).map((o) => o.body.pos);
    const sp = this.arena.pickSpawn(enemies, this.rng);
    c.body.placeAt(sp.pos, sp.up);
    c.body.events.length = 0;
    c.alive = true;
    c.health = TUNE.maxHealth;
    c.protectT = TUNE.spawnProtect;
    c.lastAttacker = null;
    c.lastHitT = -99;
    c.wellCd = 0;
    c.resetLoadout();
    c.renderPos.copy(c.body.pos);
    c.st.lastPlanet = null;
    c.st.prev.copy(c.body.pos);
    c.st.samples.length = 0;
    c.st.still = 0;
    c.st.stillFlagged = false;
    c.st.trace.length = 0;
    c.model.revive();
    c.brain.reset();
  }

  kill(c, killerId, weapon, cause) {
    if (!c.alive) return;
    c.alive = false;
    c.respawnT = TUNE.respawnTime;
    c.deaths++;
    c.st.deaths++;
    c.model.die();
    const S = this.stats;
    S.deaths++;
    if (cause === 'void' || cause === 'blackhole') {
      if (cause === 'void') S.voidDeaths++; else S.blackHoleDeaths++;
      c.st.envDeaths++;
      S.envLog.push({ bot: c.name, t: +this.time.toFixed(1), cause, sinceHit: +(this.time - c.lastHitT).toFixed(1), trace: c.st.trace.slice(-12) });
    } else if (killerId === c.id) S.selfKills++;
    else {
      const k = this.combatants.find((o) => o.id === killerId);
      if (k) { k.kills++; k.st.kills++; }
      S.kills++;
      S.killsByWeapon[WEAPONS[weapon].id]++;
    }
    this.fx.splash(c.body.pos, c.body.up, c.color, 30, 9);
  }

  damage(c, dmg, ownerId, weapon) {
    if (!c.alive || c.protectT > 0 || dmg <= 0) return;
    c.health -= dmg;
    c.lastHitT = this.time;
    if (ownerId !== c.id) {
      c.lastAttacker = ownerId;
      const k = this.combatants.find((o) => o.id === ownerId);
      if (k) k.st.damageDealt += dmg;
      this.stats.hits[WEAPONS[weapon].id]++;
    }
    c.model.hit();
    if (c.health <= 0) this.kill(c, ownerId, weapon, 'weapon');
  }

  onProjectileHit(p, c, damage) {
    this.damage(c, damage, p.owner, p.weapon);
  }

  onExplosion(p, pos, radius, damage, knock, selfScale) {
    for (const c of this.combatants) {
      if (!c.alive) continue;
      const d = c.body.pos.distanceTo(pos);
      if (d > radius + c.body.radius) continue;
      const k = 1 - THREE.MathUtils.clamp((d - c.body.radius) / radius, 0, 1) * 0.75;
      _v.subVectors(c.body.pos, pos).addScaledVector(c.body.up, 0.4).normalize().multiplyScalar(knock * k);
      c.body.impulse(_v);
      this.damage(c, damage * k * (c.id === p.owner ? selfScale : 1), p.owner, p.weapon);
    }
  }

  /* --------------------------------------------------------------- step */

  step(visual) {
    const dt = DT, S = this.stats;
    this.time += dt;
    S.simTime = this.time;
    GLOBAL_UNIFORMS.uTime.value = this.time;
    this.arena.update(this.time, dt);
    for (const c of this.combatants) {
      const st = c.st;
      if (!c.alive) {
        c.respawnT -= dt;
        if (c.respawnT <= 0) this.spawn(c);
        if (visual) c.model.update(dt, c.body.pos, c.body.up, c.look, { grounded: false, speed: 0, vel: c.body.vel, ground: null, radius: 0.55 });
        c.line.visible = false;
        continue;
      }
      c.protectT = Math.max(0, c.protectT - dt);
      c.fireCd = Math.max(0, c.fireCd - dt);
      c.switchT = Math.max(0, c.switchT - dt);
      c.wellCd = Math.max(0, c.wellCd - dt);
      // ---- contract: brain -> body
      const input = c.brain.think(dt);
      if (!(Math.abs(input.look.lengthSq() - 1) < 1e-3) || !(Math.abs(input.fwd.lengthSq() - 1) < 1e-3) ||
        !Number.isFinite(input.moveX + input.moveY)) {
        this.errors.push(`t=${this.time.toFixed(2)} ${c.id}: invalid BotInput look=${input.look.toArray()} fwd=${input.fwd.toArray()} move=${input.moveX},${input.moveY}`);
      }
      c.look.copy(input.look);
      c.fwd.copy(input.fwd);
      c.updateEye();
      c.body.step({ ...input, eye: c.eye }, this.arena, dt);
      c.renderPos.copy(c.body.pos);
      c.updateEye();
      // ---- weapons
      if (input.weaponSel >= 0 && input.weaponSel !== c.weapon) {
        c.weapon = input.weaponSel;
        c.switchT = 0.25;
        c.reloadT = 0;
        c.model.setWeapon(c.weapon);
      }
      const w = WEAPONS[c.weapon];
      if (c.reloadT > 0) {
        c.reloadT -= dt;
        if (c.reloadT <= 0) c.ammo[c.weapon] = w.mag;
      } else if ((input.reloadPressed && c.ammo[c.weapon] < w.mag) || c.ammo[c.weapon] <= 0) {
        c.reloadT = w.reload;
      }
      const trigger = w.auto ? input.fireHeld : input.firePressed;
      if (trigger && c.fireCd <= 0 && c.switchT <= 0 && c.reloadT <= 0 && c.ammo[c.weapon] > 0) {
        this.fire(c, c.weapon);
        c.ammo[c.weapon]--;
        c.fireCd = w.interval;
      }
      if (input.wellPressed && c.wellCd <= 0) {
        this.fire(c, ABILITY);
        c.wellCd = WEAPONS[ABILITY].cooldown;
      }
      // ---- regen & pearls
      if (this.time - c.lastHitT > TUNE.regenDelay) c.health = Math.min(TUNE.maxHealth, c.health + TUNE.regenRate * dt);
      for (const pe of this.arena.pearls) {
        if (pe.available && c.health < TUNE.maxHealth && pe.pos.distanceTo(c.body.pos) < 1.5) {
          pe.available = false;
          pe.timer = 0;
          c.health = Math.min(TUNE.maxHealth, c.health + 40);
          S.pearls++;
        }
      }
      // ---- stats
      const b = c.body;
      if (b.grounded) { st.groundTime += dt; S.groundTime += dt; } else { st.airTime += dt; S.airTime += dt; }
      const moved = _a.subVectors(b.pos, st.prev);
      const ml = moved.length();
      st.distance += ml; S.distance += ml;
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
        st.trace.push(`${this.time.toFixed(2)} ${b.grounded ? 'G' : 'A'} src=${b.gravity.source ? (b.gravity.source.index ?? 'BH') : '-'} goal=${br.goal.type}>${br.goal.planet ? br.goal.planet.index : '-'} hop=${br.hop ? br.hop.kind + ':' + br.hop.phase + (br.hop.rescue ? ':R' : '') : '-'} gr=${b.grapple.state} ink=${b.ink.toFixed(2)} sp=${b.speed.toFixed(0)} uns=${br.unsafe ? 1 : 0}`);
        if (st.trace.length > 16) st.trace.shift();
        st.samples.push(st.rel.clone());
        if (st.samples.length > 41) st.samples.shift();
        if (st.samples.length === 41) {
          let ex = 0;
          for (const q of st.samples) ex = Math.max(ex, q.distanceTo(st.samples[0]));
          if (ex < 2) {
            st.still += 0.25;
            if (!st.stillFlagged) {
              st.stillFlagged = true;
              S.stuckEvents.push({
                bot: c.name, t: +this.time.toFixed(1), goal: c.brain.goal.type, hop: c.brain.hop ? c.brain.hop.kind + ':' + c.brain.hop.phase : null,
                target: c.brain.target ? c.brain.target.name : null, grounded: b.grounded, planet: b.groundPlanet ? b.groundPlanet.index : null,
              });
            }
          } else { st.still = 0; st.stillFlagged = false; }
          S.maxStillSeconds = Math.max(S.maxStillSeconds, st.still ? st.still + 10 : 0);
        }
      }
      // ---- body events
      let dead = null;
      for (const e of b.events) {
        if (e.type === 'jump') { S.jumps++; if (visual) c.model.jump(); }
        else if (e.type === 'ink') { S.inkJets++; if (visual) this.fx.cloud(b.pos, e.dir.clone().negate(), '#101820', 8, 1, 1.2); }
        else if (e.type === 'grappleAttach') S.grapples++;
        else if (e.type === 'grappleMiss') S.grappleMisses++;
        else if (e.type === 'void') dead = dead || 'void';
        else if (e.type === 'blackhole') dead = 'blackhole';
      }
      b.events.length = 0;
      if (dead) this.kill(c, null, 0, dead);
      if (visual) {
        c.model.update(dt, b.pos, b.up, c.look, { grounded: b.grounded, speed: b.speed, vel: b.vel, ground: b.groundPlanet, radius: b.radius });
        c.model.setHealth?.(c.health / TUNE.maxHealth);
        const g = b.grapple;
        c.line.visible = c.alive && (g.state === 'attached' || g.state === 'shoot');
        if (c.line.visible) {
          const pa = c.line.geometry.attributes.position;
          pa.setXYZ(0, b.pos.x, b.pos.y, b.pos.z);
          pa.setXYZ(1, g.point.x, g.point.y, g.point.z);
          pa.needsUpdate = true;
        }
      }
    }
    this.projectiles.update(dt);
    if (visual) this.fx.update(dt);
    this.frames++;
  }

  fire(c, weapon) {
    const w = WEAPONS[weapon];
    const dir = _b.copy(c.look);
    if (w.spread > 0) {
      dir.x += (this.rng() * 2 - 1) * w.spread;
      dir.y += (this.rng() * 2 - 1) * w.spread;
      dir.z += (this.rng() * 2 - 1) * w.spread;
      dir.normalize();
    }
    const pos = _v.copy(c.eye).addScaledVector(c.look, MUZZLE);
    this.projectiles.spawn({ owner: c.id, weapon, pos, vel: dir.clone().multiplyScalar(w.speed), color: c.color });
    this.stats.shots[w.id]++;
    c.model.fire();
  }

  finish() {
    const S = this.stats;
    S.perBot = this.combatants.map((c) => ({
      name: c.st.name, difficulty: c.st.difficulty, kills: c.st.kills, deaths: c.st.deaths, envDeaths: c.st.envDeaths,
      groundPct: +(100 * c.st.groundTime / Math.max(1e-6, c.st.groundTime + c.st.airTime)).toFixed(1),
      distance: Math.round(c.st.distance), planetChanges: c.st.planetChanges, damage: Math.round(c.st.damageDealt),
      persona: { aggr: +c.brain.persona.aggr.toFixed(2), range: +c.brain.persona.range.toFixed(1), fav: WEAPONS[c.brain.persona.fav].id },
    }));
    S.envDeathPct = +(100 * (S.voidDeaths + S.blackHoleDeaths) / Math.max(1, S.deaths)).toFixed(1);
    S.groundPct = +(100 * S.groundTime / Math.max(1e-6, S.groundTime + S.airTime)).toFixed(1);
    S.avgGroundSecondsPerBot = +(S.groundTime / this.combatants.length).toFixed(1);
    S.avgAirSecondsPerBot = +(S.airTime / this.combatants.length).toFixed(1);
    S.distance = Math.round(S.distance);
    S.errors = this.errors.slice(0, 10);
    return S;
  }
}

/* ------------------------------------------------------------ rendering */

let sim = null;
const canvas = document.getElementById('c');
let renderer = null;
const camera = new THREE.PerspectiveCamera(60, 1280 / 720, 0.1, 600);

function render(view = 'overview') {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setSize(1280, 720, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const alive = sim.combatants.filter((c) => c.alive);
  let info = view;
  if (view === 'overview' || alive.length === 0) {
    const R = sim.arena.boundsRadius;
    camera.up.set(0, 1, 0);
    camera.position.set(R * 0.75, R * 0.5, R * 0.95);
    camera.lookAt(0, 0, 0);
  } else {
    // pick the bot in the closest visible fight
    let best = null, bd = Infinity;
    for (const c of alive) {
      const t = c.brain.target;
      if (!t || !t.alive) continue;
      const d = t.body.pos.distanceTo(c.body.pos);
      if (d < bd) { bd = d; best = c; }
    }
    const c = best || alive[0];
    const t = c.brain.target && c.brain.target.alive ? c.brain.target : null;
    const up = c.body.up;
    const fwd = t ? _a.subVectors(t.body.pos, c.body.pos).normalize() : _a.copy(c.look);
    if (view === 'duel' && t) {
      const mid = _v.addVectors(c.body.pos, t.body.pos).multiplyScalar(0.5);
      const side = _b.crossVectors(fwd, up).normalize();
      const d = Math.max(7, t.body.pos.distanceTo(c.body.pos) * 0.75);
      camera.position.copy(mid).addScaledVector(side, d).addScaledVector(up, d * 0.45);
      camera.up.copy(up);
      camera.lookAt(mid);
    } else {
      camera.position.copy(c.body.pos).addScaledVector(fwd, -6).addScaledVector(up, 3.2);
      camera.up.copy(up);
      camera.lookAt(t ? _v.copy(t.body.pos).lerp(c.body.pos, 0.35) : _v.copy(c.body.pos).addScaledVector(fwd, 6));
    }
    info = `${view} — ${c.name} (${['facile', 'normal', 'coriace'][c.difficulty]}, ${WEAPONS[c.weapon].name}, ${Math.round(c.health)} PV) ` +
      (t ? `vise ${t.name} à ${t.body.pos.distanceTo(c.body.pos).toFixed(0)} u` : 'sans cible') + ` — but: ${c.brain.goal.type}`;
  }
  renderer.render(sim.scene, camera);
  const S = sim.stats;
  document.getElementById('hud').textContent =
    `${MAPS[sim.mapIndex].name} — t=${sim.time.toFixed(0)} s — ${info}\n` +
    `éliminations ${S.kills} (gicleur ${S.killsByWeapon.squirt}, bombe ${S.killsByWeapon.bomb}, harpon ${S.killsByWeapon.harpoon}, trou noir ${S.killsByWeapon.well})` +
    ` — vide ${S.voidDeaths}, trou noir central ${S.blackHoleDeaths} — changements de planète ${S.planetChanges}\n` +
    sim.combatants.map((c) => `${c.name}: ${c.kills}/${c.deaths}`).join('   ');
  return info;
}

window.__BOTSTATS__ = {};
window.__bot = {
  init(opts) { sim = new Sim(opts); window.__sim = sim; return { map: MAPS[opts.map || 0].id, planets: sim.arena.planets.length }; },
  /** Simulate `seconds`; the last `visualSeconds` also animate models and particles for a capture. */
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
