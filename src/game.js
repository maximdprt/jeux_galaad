import * as THREE from 'three';
import { TUNE, FLAGS, DEBUG, URLP } from './config.js';
import { clamp, damp, makeTangent, transportVector, raySphere, mulberry32 } from './util/math.js';
import { GLOBAL_UNIFORMS } from './render/shaderMods.js';
import { Post } from './render/post.js';
import { Environment } from './world/environment.js';
import { Arena } from './world/arena.js';
import { MAPS, BOT_NAMES, PLAYER_COLORS } from './world/maps.js';
import { FX } from './fx/particles.js';
import { Input } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { detectRoom, NetSession } from './core/net.js';
import { UI } from './ui/ui.js';
import { Viewmodel } from './game/viewmodel.js';
import { BotBrain } from './game/bot.js';
import { Combatant } from './game/combatant.js';
import { WEAPONS, ABILITY, Projectiles } from './game/weapons.js';
import { OctopusModel } from './game/octopusModel.js';
import { Rope } from './game/rope.js';

const STEP = 1 / 120;
const SETTINGS_KEY = 'gravipoulpe.settings.v1';
const DEFAULT_SETTINGS = {
  sensitivity: 1, invertY: false, fov: 90, master: 0.8, music: 0.55, sfx: 0.9,
  quality: 'high', showFps: false, name: 'Poulpe',
};

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    return { ...DEFAULT_SETTINGS, ...(s || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage may be unavailable */ }
}
function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}
function weaponLabel(w) {
  if (w === -1) return 'le vide';
  if (w === -2) return 'le trou noir';
  return WEAPONS[w]?.name || 'l’encre';
}

export class Game {
  constructor(container) {
    this.container = container;
    this.settings = loadSettings();
    this.time = 0;
    this.realTime = 0;
    this.acc = 0;
    this.alpha = 0;
    this.stepIndex = 0;
    this.mode = 'boot'; // boot | title | match
    this.matchState = null; // countdown | playing | results
    this.paused = false;
    this.combatants = [];
    this.local = null;
    this.arena = null;
    this.mapIndex = 0;
    this.online = false;
    this.net = null;
    this.roomInfo = { kind: null, api: null, message: '' };
    this.matchOpts = { mapIndex: 0, bots: 5, difficulty: 1, fragLimit: TUNE.fragLimit };
    this.timeLeft = TUNE.matchTime;
    this.errors = [];
    this.qaInput = null;
    this.fps = 60;
    this._fpsAcc = 0;
    this._fpsN = 0;
    this.trauma = 0;
    this.damageFlash = 0;
    this.fovKick = 0;
    this.killfeedFirstBlood = false;
    this.view = {
      up: new THREE.Vector3(0, 1, 0),
      fwd: new THREE.Vector3(0, 0, -1),
      pitch: 0,
      recoil: 0,
      bobT: 0,
      dip: 0,
      dipV: 0,
      renderPos: new THREE.Vector3(),
    };
    this.spectate = { t: 0, target: null, pos: new THREE.Vector3(0, 10, 60), look: new THREE.Vector3() };
    this._bodyInput = {
      moveX: 0, moveY: 0, fwd: new THREE.Vector3(), look: new THREE.Vector3(), eye: new THREE.Vector3(),
      jumpPressed: false, jumpHeld: false, inkPressed: false, grapplePressed: false, grappleHeld: false,
    };
    this._lastHeartbeat = 0;
    this._lastLowInk = 0;
    this._landImpact = 0;
    this._minuteWarned = false;
  }

  /* ================================================================ boot */

  async init() {
    const container = this.container;
    // renderer
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(innerWidth, innerHeight);
    renderer.domElement.className = 'game-canvas';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, innerWidth / innerHeight, 0.05, 1200);
    this.scene.add(this.camera);

    // UI first so we can show progress
    const uiRoot = document.createElement('div');
    uiRoot.className = 'ui-root';
    container.appendChild(uiRoot);
    this.ui = new UI(uiRoot, this._uiHandlers());
    this.ui.setMaps(MAPS.map((m) => ({ id: m.id, name: m.name, blurb: m.blurb })));
    this.ui.setSettings(this.settings);
    this.ui.showScreen('loading');
    this.ui.setLoading?.(0.1, 'Remplissage de l’océan…');

    this.env = new Environment(this.scene, renderer);
    this.fx = new FX(this.scene);
    this.input = new Input(renderer.domElement);
    this.input.onPauseRequest = () => this._onPointerLost();
    this.audio = new AudioEngine();
    this.projectiles = new Projectiles(this.scene, this.fx, this);
    this.viewmodel = new Viewmodel();
    this.viewmodel.setAspect(innerWidth / innerHeight);
    this.viewmodel.setEnvironment?.(this.scene.environment);
    this.post = new Post(renderer, this.scene, this.camera, this.viewmodel.scene, this.viewmodel.camera);
    this.localRope = new Rope(this.scene, '#ff6b55');

    addEventListener('resize', () => this._resize());
    // audio needs a user gesture
    const unlock = () => {
      this.audio.init().then(() => {
        this._applyAudioSettings();
        if (this.mode === 'title') this.audio.startMusic(-1);
      }).catch(() => {});
    };
    addEventListener('pointerdown', unlock, { once: false });
    addEventListener('keydown', unlock, { once: false });
    addEventListener('error', (e) => this.errors.push(String(e.message || e)));
    addEventListener('unhandledrejection', (e) => this.errors.push(String(e.reason?.message || e.reason)));

    this.ui.setLoading?.(0.4, 'Sculpture des planètes…');
    await new Promise((r) => setTimeout(r, 0));
    this._applySettings(this.settings, false);
    this._loadArena(URLP.has('map') ? clamp(parseInt(URLP.get('map'), 10) || 0, 0, MAPS.length - 1) : 0);
    this.ui.setLoading?.(0.8, 'Réveil des poulpes…');
    await new Promise((r) => setTimeout(r, 0));
    this._enterTitle();
    this._resize();

    // compile shaders up front to avoid hitches
    try { renderer.compile(this.scene, this.camera); } catch { /* not fatal */ }

    detectRoom(7000).then((info) => {
      this.roomInfo = info || { kind: null };
      this.ui.setOnline({
        status: info && info.kind ? 'available' : 'unavailable',
        message: info?.message || '',
      });
    }).catch(() => this.ui.setOnline({ status: 'unavailable', message: '' }));
    this.ui.setOnline({ status: 'checking', message: 'Recherche des salons…' });

    if (DEBUG) {
      import('./debug/debug.js').then((m) => m.setupDebug(this)).catch((e) => console.warn(e));
    }
    this._installQA();
    this.last = performance.now();
    renderer.setAnimationLoop((t) => this._frame(t));
    if (URLP.has('autostart')) {
      this.startSolo({ name: 'QA', mapIndex: this.mapIndex, bots: parseInt(URLP.get('bots') || '5', 10), difficulty: 1, fragLimit: 15 });
    }
  }

  _resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
    this.viewmodel.setAspect(w / h);
    this._updateParticleScale();
  }

  _updateParticleScale() {
    const h = this.renderer.domElement.height;
    const s = h * 0.5 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.fx.setScale(s);
  }

  /* ============================================================ settings */

  _applySettings(s, save = true) {
    this.settings = { ...this.settings, ...s };
    if (save) saveSettings(this.settings);
    const q = this.settings.quality;
    const dpr = Math.min(devicePixelRatio || 1, q === 'high' ? 1.75 : q === 'medium' ? 1.25 : 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.env.key.shadow.mapSize.x !== size) {
      this.env.key.shadow.mapSize.set(size, size);
      this.env.key.shadow.map?.dispose();
      this.env.key.shadow.map = null;
    }
    this.post.setQuality(q);
    FLAGS.showFps = !!this.settings.showFps || DEBUG;
    this._applyAudioSettings();
    this._resize();
  }

  _applyAudioSettings() {
    const s = this.settings;
    this.audio.setVolumes?.({ master: s.master, music: s.music, sfx: s.sfx });
  }

  /* ============================================================== arena */

  _loadArena(index) {
    if (this.arena) {
      this.projectiles.clear();
      this.fx.clear();
      this.arena.dispose();
    }
    this.mapIndex = index;
    const map = MAPS[index];
    this.env.setPreset(map.sky);
    this.arena = new Arena(this.scene, map);
    this.viewmodel.setEnvironment?.(this.scene.environment);
    this.arena.update(0, 0);
  }

  /* ========================================================== combatants */

  _makeCombatant({ id, name, color, kind }) {
    const c = new Combatant({ id, name, color, kind });
    if (kind !== 'local') {
      c.model = new OctopusModel(color, name);
      this.scene.add(c.model.root);
      c.model.root.visible = false;
    }
    c.rope = kind === 'local' ? this.localRope : new Rope(this.scene, color);
    this.combatants.push(c);
    return c;
  }

  _removeCombatant(c) {
    const i = this.combatants.indexOf(c);
    if (i >= 0) this.combatants.splice(i, 1);
    c.model?.dispose();
    if (c.rope && c.rope !== this.localRope) c.rope.dispose();
    if (this.local === c) this.local = null;
  }

  _clearCombatants() {
    for (const c of [...this.combatants]) this._removeCombatant(c);
    this.combatants = [];
    this.local = null;
    this.localRope.mesh.visible = false;
  }

  bots() {
    return this.combatants.filter((c) => c.isBot);
  }

  _addBots(n, difficulty) {
    const used = new Set(this.combatants.map((c) => c.color));
    const rnd = mulberry32((Date.now() & 0xffff) + 7);
    const names = [...BOT_NAMES].sort(() => rnd() - 0.5);
    for (let i = 0; i < n; i++) {
      const color = PLAYER_COLORS.find((col) => !used.has(col)) || PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length];
      used.add(color);
      const c = this._makeCombatant({ id: `bot-${i}`, name: names[i % names.length], color, kind: 'bot' });
      c.botIndex = i;
      c.brain = new BotBrain(c, this, difficulty);
      this._spawn(c);
    }
  }

  _enemyPositions(c) {
    const out = [];
    for (const o of this.combatants) if (o !== c && o.alive) out.push(o.renderPos);
    return out;
  }

  _spawn(c) {
    const s = this.arena.pickSpawn(this._enemyPositions(c));
    c.body.placeAt(s.pos, s.up);
    c.renderPos.copy(c.body.pos);
    c.alive = true;
    c.health = TUNE.maxHealth;
    c.protectT = TUNE.spawnProtect;
    c.lastHitT = -99;
    c.lastAttacker = null;
    c.resetLoadout();
    c.wellCd = Math.min(c.wellCd, 4);
    // face the arena center-ish / nearest enemy
    let target = null, best = Infinity;
    for (const o of this.combatants) {
      if (o === c || !o.alive) continue;
      const d = o.renderPos.distanceTo(c.body.pos);
      if (d < best) { best = d; target = o; }
    }
    _v.copy(target ? target.renderPos : s.planet.center.clone().add(new THREE.Vector3(1, 0.3, 0.7))).sub(c.body.pos);
    makeTangent(_v, s.up);
    c.fwd.copy(_v);
    c.look.copy(_v);
    c.updateEye();
    if (c.model) { c.model.revive(); c.model.setWeapon(0); }
    c.brain?.reset();
    if (c.isLocal) {
      this.view.up.copy(s.up);
      this.view.fwd.copy(_v);
      this.view.pitch = 0;
      this.view.renderPos.copy(c.body.pos);
      this.viewmodel.setWeapon(0);
      this.viewmodel.setGrapple('idle');
      this.ui.hud.death(null);
      this.fx.bubblesAt(c.body.pos, s.up, 14, 1);
      this.audio.play('respawn');
    }
  }

  /* =============================================================== title */

  _enterTitle() {
    this.mode = 'title';
    this.matchState = null;
    this.paused = false;
    this.online = false;
    this._clearCombatants();
    if (this.mapIndex !== 0 && !URLP.has('map')) this._loadArena(0);
    this._addBots(4, 1);
    this.ui.setInGame(false);
    this.ui.showScreen('title');
    this.post.setViewmodelEnabled(false);
    this.input.releaseLock();
    this.input.enabled = false;
    if (this.audio.ready) this.audio.startMusic(-1);
    this.audio.setTension?.(0);
  }

  /* =============================================================== match */

  startSolo(opts) {
    this.settings.name = (opts.name || this.settings.name || 'Poulpe').slice(0, 14);
    saveSettings(this.settings);
    this.online = false;
    if (this.net) { this.net.leave().catch(() => {}); this.net = null; }
    this.matchOpts = { mapIndex: opts.mapIndex ?? 0, bots: clamp(opts.bots ?? 5, 0, 7), difficulty: opts.difficulty ?? 1, fragLimit: opts.fragLimit ?? 15 };
    this._startMatchCore(this.matchOpts, { online: false });
  }

  _startMatchCore(opts, { online, localId = 'me', colorIndex = 0, spawnBots = true }) {
    this.mode = 'match';
    this.online = online;
    this.paused = false;
    this._clearCombatants();
    if (opts.mapIndex !== this.mapIndex || !this.arena) this._loadArena(opts.mapIndex);
    this.projectiles.clear();
    this.fx.clear();
    for (const p of this.arena.pearls) { p.available = true; p.timer = 0; }
    const color = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];
    this.local = this._makeCombatant({ id: localId, name: this.settings.name || 'Poulpe', color, kind: 'local' });
    if (this.localRope) {
      this.localRope.dispose();
      this.localRope = new Rope(this.scene, color);
      this.local.rope = this.localRope;
    }
    this.viewmodel.setColor(color);
    if (spawnBots) this._addBots(opts.bots, opts.difficulty);
    this._spawn(this.local);
    this.timeLeft = TUNE.matchTime;
    this.fragLimit = opts.fragLimit;
    this.matchState = 'countdown';
    this.countdown = 3.2;
    this._lastCount = 4;
    this._minuteWarned = false;
    this.killfeedFirstBlood = false;
    this.ui.setInGame(true);
    this.ui.showScreen('none');
    this.ui.setTouchMode?.(this.input.isTouch);
    this.post.setViewmodelEnabled(true);
    this.input.enabled = true;
    const map = MAPS[this.mapIndex];
    if (this.audio.ready) this.audio.startMusic(map.music);
    this.audio.setTension?.(map.id === 'siphon' ? 0.4 : 0);
  }

  _endMatch(winnerId) {
    if (this.matchState === 'results') return;
    this.matchState = 'results';
    const rows = this._scoreRows();
    const winner = this.combatants.find((c) => c.id === winnerId) || null;
    const isMeWinner = !!winner && winner === this.local;
    this.input.releaseLock();
    this.ui.hud.death(null);
    this.ui.hud.bigMessage?.(isMeWinner ? 'VICTOIRE' : 'FIN DU MATCH', winner ? `${winner.name} gagne` : '', 2200);
    this.audio.play('matchEnd');
    if (isMeWinner) this.audio.play('complete');
    setTimeout(() => {
      if (this.matchState !== 'results') return;
      this.ui.setInGame(false);
      this.ui.showResults({
        mapName: MAPS[this.mapIndex].name,
        rows,
        winnerName: winner ? winner.name : '—',
        isMeWinner,
        online: this.online,
        isHost: this.online ? !!this.net?.isHost : true,
      });
      this.ui.showScreen('results');
    }, 1800);
  }

  _scoreRows() {
    return [...this.combatants]
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      .map((c) => ({
        name: c.name,
        color: c.color,
        kills: c.kills,
        deaths: c.deaths,
        isMe: c === this.local,
        isBot: c.isBot || !!c.isNetBot,
        ping: c.net?.ping ?? null,
      }));
  }

  _checkWin() {
    if (this.matchState !== 'playing') return;
    if (this.online && !this.net?.isHost) return;
    let leader = null;
    for (const c of this.combatants) if (!leader || c.kills > leader.kills) leader = c;
    if (leader && leader.kills >= this.fragLimit) this._finish(leader.id);
    else if (this.timeLeft <= 0) this._finish(leader ? leader.id : null);
  }

  _finish(winnerId) {
    if (this.online && this.net?.isHost) this.net.endMatch(winnerId);
    this._endMatch(winnerId);
  }

  matchTimeLeft() {
    return this.timeLeft;
  }

  get localName() {
    return this.settings.name;
  }

  /* ============================================================ damage */

  canDamage(c) {
    if (c.isLocal) return true;
    if (c.isBot) return !this.online || !!this.net?.isHost;
    return false;
  }

  onProjectileHit(p, c, damage, dir) {
    c.model?.hit();
    if (this.local && p.owner === this.local.id && c !== this.local) {
      this.ui.hud.hitmarker(false);
      this.audio.play('hitmarker');
    }
    if (this.canDamage(c)) this._applyDamage(c, damage, p.owner, p.weapon, dir);
  }

  onExplosion(p, pos, radius, damage, knock, selfScale) {
    const g = this.arena.gravityAt(pos, { acc: new THREE.Vector3(), up: null, source: null, strength: 0 });
    let hitSomeone = false;
    for (const c of this.combatants) {
      if (!c.alive) continue;
      const d = c.renderPos.distanceTo(pos);
      if (d > radius + c.body.radius) continue;
      let k = clamp(1 - Math.max(0, d - c.body.radius) / radius, 0.2, 1);
      if (!this.arena.lineOfSight(pos, c.renderPos)) k *= 0.4;
      const self = c.id === p.owner;
      const dmg = damage * k * (self ? selfScale : 1);
      if (!self) hitSomeone = true;
      if (c.isLocal || (c.isBot && this.canDamage(c))) {
        _v.subVectors(c.renderPos, pos);
        if (_v.lengthSq() < 1e-4) _v.copy(c.body.up);
        _v.normalize().addScaledVector(c.body.up, 0.35).normalize();
        c.body.impulse(_v.multiplyScalar(knock * k));
      }
      c.model?.hit();
      if (this.canDamage(c)) this._applyDamage(c, dmg, p.owner, p.weapon, _w.subVectors(c.renderPos, pos).normalize());
    }
    if (hitSomeone && this.local && p.owner === this.local.id) {
      this.ui.hud.hitmarker(false);
      this.audio.play('hitmarker');
    }
    const near = this.local ? this.local.renderPos.distanceTo(pos) : 99;
    this.trauma = Math.min(1, this.trauma + clamp(1 - near / (radius * 4), 0, 1) * 0.6);
    this.audio.play('explosion', { position: pos, intensity: p.weapon === ABILITY ? 1 : 0.7 });
    void g;
  }

  _applyDamage(c, amount, attackerId, weapon, dir) {
    if (!c.alive || amount <= 0) return;
    if (c.protectT > 0) return;
    if (c.isLocal && FLAGS.invincible) return;
    c.health -= amount;
    c.lastHitT = this.time;
    if (attackerId && attackerId !== c.id) c.lastAttacker = attackerId;
    if (c.isLocal) {
      this.damageFlash = Math.min(1, this.damageFlash + amount / 45);
      this.trauma = Math.min(1, this.trauma + amount / 90);
      this.audio.play('hurt', { volume: 0.8 });
      if (dir) {
        // angle of the incoming hit relative to where we look (0 = front, + = right)
        const from = _v.copy(dir).negate();
        const up = this.view.up;
        const fwd = _w.copy(this.view.fwd);
        const right = _r.crossVectors(fwd, up).normalize();
        from.addScaledVector(up, -from.dot(up));
        const ang = Math.atan2(from.dot(right), from.dot(fwd));
        this.ui.hud.damage(ang);
      }
    }
    if (c.isBot) c.brain?.onDamaged?.(attackerId);
    if (c.health <= 0) this._kill(c, attackerId, weapon);
  }

  _kill(victim, killerId, weapon) {
    if (!victim.alive) return;
    victim.alive = false;
    victim.health = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.respawnT = TUNE.respawnTime;
    victim.body.releaseGrapple();
    victim.body.grapple.state = 'idle';
    // credit a recent attacker for void / black-hole deaths
    if ((!killerId || killerId === victim.id) && weapon < 0 && victim.lastAttacker && this.time - victim.lastHitT < 6) {
      killerId = victim.lastAttacker;
    }
    if (killerId === victim.id) killerId = null;
    this._deathFx(victim);
    const killer = killerId ? this.combatants.find((c) => c.id === killerId) : null;
    if (killer && (killer.isLocal || killer.isBot)) this._creditKill(killer);
    if (this.online && this.net && (victim.isLocal || victim.isBot)) this.net.reportDeath(victim.id, killerId, weapon);
    this._feed(killer, victim, weapon, killerId);
    if (victim.isLocal) {
      this.deathInfo = {
        killerName: killer ? killer.name : null,
        killerColor: killer ? killer.color : '#ffffff',
        weaponName: weaponLabel(weapon),
        killer,
      };
      this.spectate.pos.copy(this.camera.position);
      this.audio.play('death');
    }
    this._checkWin();
  }

  _creditKill(killer) {
    killer.kills++;
    killer.streak++;
    if (killer.isLocal) {
      this.ui.hud.hitmarker(true);
      this.audio.play('kill');
      if (killer.streak === 3) this.ui.hud.toast('Série de 3 !');
      else if (killer.streak === 5) this.ui.hud.toast('Inarrêtable !');
      else if (killer.streak === 8) this.ui.hud.toast('Kraken déchaîné !');
    }
  }

  _feed(killer, victim, weapon, killerId) {
    if (!this.killfeedFirstBlood && killer) {
      this.killfeedFirstBlood = true;
      if (killer.isLocal) this.ui.hud.toast('Premier sang… d’encre !');
    }
    this.ui.hud.killfeed({
      killer: killer ? killer.name : null,
      killerColor: killer ? killer.color : null,
      victim: victim.name,
      victimColor: victim.color,
      weapon: weaponLabel(weapon),
      mine: victim.isLocal || (killer && killer.isLocal) || (this.local && killerId === this.local.id),
    });
  }

  _deathFx(c) {
    const p = c.renderPos;
    this.fx.explosion(p, c.body.up, c.color, 2.5);
    this.fx.cloud(p, c.body.up, c.color, 16, 1.5, 2);
    c.model?.die();
    if (!c.isLocal) this.audio.play('death', { position: p, volume: 0.7 });
    // ink stain on the ground below
    const h = this.arena.raycast(_v.copy(p), _w.copy(c.body.up).negate(), 3);
    if (h && (h.kind === 'planet' || h.kind === 'obstacle')) this.fx.splats.add(h.point, h.normal, c.color, 2.4, h.planet);
  }

  /* ============================================================ weapons */

  _handleWeapons(c, wi, h) {
    c.fireCd = Math.max(0, c.fireCd - h);
    c.wellCd = Math.max(0, c.wellCd - h);
    if (c.switchT > 0) c.switchT -= h;
    c.protectT = Math.max(0, c.protectT - h);
    let sel = wi.weaponSel ?? -1;
    if (sel < 0 && wi.weaponCycle) sel = (c.weapon + (wi.weaponCycle > 0 ? 1 : 2)) % 3;
    if (sel >= 0 && sel <= 2 && sel !== c.weapon) this._switchWeapon(c, sel);
    const w = WEAPONS[c.weapon];
    if (c.reloadT > 0) {
      c.reloadT -= h;
      if (c.reloadT <= 0) { c.reloadT = 0; c.ammo[c.weapon] = w.mag; }
    } else if (wi.reloadPressed && c.ammo[c.weapon] < w.mag) {
      this._startReload(c);
    }
    const wants = w.auto ? wi.fireHeld : wi.firePressed;
    if (c.reloadT <= 0 && c.switchT <= 0 && c.fireCd <= 0) {
      if (c.ammo[c.weapon] <= 0) {
        if (wants || c.ammo[c.weapon] === 0) {
          if (wants && c.isLocal) this.audio.play('empty');
          this._startReload(c);
        }
      } else if (wants) {
        this._fire(c);
      }
    }
    if (wi.wellPressed && c.wellCd <= 0) this._throwWell(c);
  }

  _switchWeapon(c, i) {
    c.weapon = i;
    c.switchT = 0.3;
    c.reloadT = 0;
    c.model?.setWeapon(i);
    if (c.isLocal) {
      this.viewmodel.setWeapon(i);
      this.audio.play('weaponSwitch');
    }
  }

  _startReload(c) {
    const w = WEAPONS[c.weapon];
    if (c.reloadT > 0 || c.ammo[c.weapon] >= w.mag) return;
    c.reloadT = w.reload;
    if (c.isLocal) {
      this.viewmodel.reload(w.reload);
      this.audio.play('reload');
    }
  }

  _aimPoint(eye, look, self, maxDist = 300) {
    let t = maxDist;
    let target = null;
    const hit = this.arena.raycast(eye, look, maxDist, false);
    if (hit) t = hit.t;
    for (const o of this.combatants) {
      if (o === self || !o.alive) continue;
      const tt = raySphere(eye, look, o.renderPos, o.body.radius + 0.1);
      if (tt < t) { t = tt; target = o; }
    }
    return { t, target };
  }

  _muzzle(c, out) {
    const up = c.body.up;
    const look = c.look;
    _r.crossVectors(look, up);
    if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
    _r.normalize();
    if (c.isLocal) {
      out.copy(c.eye).addScaledVector(_r, 0.2).addScaledVector(up, -0.16).addScaledVector(look, 0.55);
    } else {
      out.copy(c.eye).addScaledVector(_r, 0.12).addScaledVector(look, 0.55);
    }
    return out;
  }

  _fire(c) {
    const w = WEAPONS[c.weapon];
    c.ammo[c.weapon]--;
    c.fireCd = w.interval;
    c.protectT = 0;
    c.updateEye();
    const origin = this._muzzle(c, new THREE.Vector3());
    const dir = new THREE.Vector3();
    if (c.isLocal) {
      const ap = this._aimPoint(c.eye, c.look, c);
      const t = Math.max(ap.t, 3);
      dir.copy(c.eye).addScaledVector(c.look, t).sub(origin).normalize();
    } else {
      dir.copy(c.look);
    }
    let spread = w.spread * (1 + Math.min(1.5, c.body.speed / 14));
    if (!c.body.grounded) spread *= 1.3;
    if (spread > 0) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(-2 * Math.log(Math.max(1e-6, Math.random()))) * spread * 0.6;
      _u.copy(c.body.up);
      _r.crossVectors(dir, _u).normalize();
      _u.crossVectors(_r, dir).normalize();
      dir.addScaledVector(_r, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r).normalize();
    }
    const vel = dir.multiplyScalar(w.speed);
    this.projectiles.spawn({ owner: c.id, weapon: c.weapon, pos: origin, vel, color: c.color, local: c.isLocal });
    if (c.isLocal) {
      this.audio.play(w.sound, { pitch: 0.95 + Math.random() * 0.1 });
      this.viewmodel.fire(c.weapon);
      this.view.recoil += w.recoil;
      this.trauma = Math.min(1, this.trauma + w.shake * 0.35);
      this.fx.trail(origin, c.color, 0.5, 0.08);
    } else {
      this.audio.play(w.sound, { position: origin, volume: 0.75, pitch: 0.95 + Math.random() * 0.1 });
      c.model?.fire();
    }
    if (this.online && this.net && (c.isLocal || c.isBot)) this.net.reportShot(c.id, c.weapon, origin, vel);
  }

  _throwWell(c) {
    const w = WEAPONS[ABILITY];
    c.wellCd = w.cooldown;
    c.protectT = 0;
    c.updateEye();
    const origin = new THREE.Vector3().copy(c.eye).addScaledVector(c.look, 0.7);
    const vel = new THREE.Vector3().copy(c.look).multiplyScalar(w.speed).addScaledVector(c.body.up, 3);
    this.projectiles.spawn({ owner: c.id, weapon: ABILITY, pos: origin, vel, color: c.color, local: c.isLocal });
    this.audio.play('shootBomb', c.isLocal ? { pitch: 0.7 } : { position: origin, pitch: 0.7 });
    if (c.isLocal) this.viewmodel.fire(c.weapon);
    if (this.online && this.net && (c.isLocal || c.isBot)) this.net.reportShot(c.id, ABILITY, origin, vel);
  }

  /* ========================================================= body events */

  _handleEvents(c) {
    const b = c.body;
    for (const e of b.events) {
      switch (e.type) {
        case 'jump':
          c.model?.jump();
          this.audio.play('jump', c.isLocal ? { volume: 0.6 } : { position: b.pos, volume: 0.5 });
          break;
        case 'land': {
          const k = clamp(e.impact / 18, 0, 1);
          c.model?.land(e.impact);
          if (e.airT > 0.25) {
            this.audio.play('land', c.isLocal ? { intensity: k } : { intensity: k, position: b.pos, volume: 0.6 });
            _v.copy(b.pos).addScaledVector(b.up, -b.radius);
            this.fx.bubblesAt(_v, b.up, 3 + Math.round(k * 8), 0.8);
          }
          if (c.isLocal) {
            this.view.dipV -= e.impact * 0.06;
            this._landImpact = e.impact;
            this.trauma = Math.min(1, this.trauma + k * 0.2);
          }
          break;
        }
        case 'ink': {
          _v.copy(b.pos).addScaledVector(e.dir, -0.6);
          this.fx.cloud(_v, _w.copy(e.dir).negate(), c.color, 10, 0.8, 1.1);
          this.fx.bubblesAt(_v, b.up, 6, 0.5);
          this.audio.play('ink', c.isLocal ? {} : { position: b.pos, volume: 0.7 });
          if (c.isLocal) { this.fovKick = Math.min(12, this.fovKick + 9); this.trauma = Math.min(1, this.trauma + 0.12); }
          break;
        }
        case 'lowInk':
          if (c.isLocal && this.time - this._lastLowInk > 0.6) { this._lastLowInk = this.time; this.audio.play('lowInk'); }
          break;
        case 'grappleShoot':
        case 'grappleMiss':
          this.audio.play('grappleShoot', c.isLocal ? { volume: e.type === 'grappleMiss' ? 0.5 : 1 } : { position: b.pos, volume: 0.6 });
          if (c.isLocal) this.viewmodel.setGrapple('shoot');
          break;
        case 'grappleAttach':
          this.audio.play('grappleAttach', c.isLocal ? {} : { position: e.point, volume: 0.7 });
          this.fx.sparkle(e.point, c.color, 6, 2.5);
          if (c.isLocal) this.viewmodel.setGrapple('attached');
          break;
        case 'grappleRelease':
          this.audio.play('grappleRelease', c.isLocal ? { volume: 0.7 } : { position: b.pos, volume: 0.5 });
          if (c.isLocal) this.viewmodel.setGrapple('retract');
          break;
        case 'blackhole':
          if (c.alive) this._kill(c, null, -2);
          break;
        case 'void':
          if (c.alive) this._kill(c, null, -1);
          break;
        default:
          break;
      }
    }
    b.events.length = 0;
    if (c.isLocal && b.grapple.state === 'idle' && this.viewmodel._lastGrapple !== 'idle') {
      this.viewmodel.setGrapple('idle');
    }
    if (c.isLocal) this.viewmodel._lastGrapple = b.grapple.state;
  }

  /* ========================================================= simulation */

  _simStep(h, inp, first) {
    this.arena.update(this.time, h);
    const playing = this.mode === 'title' || this.matchState === 'playing' || this.matchState === 'countdown';
    const frozen = this.matchState === 'countdown';
    // ---- local player
    const c = this.local;
    if (c && c.alive && this.mode === 'match' && this.matchState !== 'results') {
      const bi = this._bodyInput;
      const live = !frozen && !this.paused;
      bi.moveX = live ? inp.moveX : 0;
      bi.moveY = live ? inp.moveY : 0;
      bi.fwd.copy(this.view.fwd);
      bi.look.copy(c.look);
      bi.eye.copy(c.updateEye());
      bi.jumpPressed = live && first && inp.jumpPressed;
      bi.jumpHeld = live && inp.jumpHeld;
      bi.inkPressed = live && first && inp.inkPressed;
      bi.grapplePressed = live && first && inp.grapplePressed;
      bi.grappleHeld = live && inp.grappleHeld;
      c.body.step(bi, this.arena, h);
      c.renderPos.copy(c.body.pos);
      this._handleEvents(c);
      this._handleWeapons(c, {
        fireHeld: live && inp.fireHeld,
        firePressed: live && first && inp.firePressed,
        wellPressed: live && first && inp.wellPressed,
        weaponSel: first ? inp.weaponSel : -1,
        weaponCycle: first ? inp.weaponCycle : 0,
        reloadPressed: live && first && inp.reloadPressed,
      }, h);
      this._pickups(c);
      this._regen(c, h);
    }
    // ---- bots (we are their authority)
    const think = this.stepIndex % 2 === 0;
    for (const b of this.combatants) {
      if (!b.isBot) continue;
      if (!b.alive) continue;
      if (FLAGS.freezeBots || !playing) { b.renderPos.copy(b.body.pos); continue; }
      let bi = b._input;
      if (think || !bi) {
        bi = b.brain.think(h * 2) || {};
        b._input = bi;
        b._fresh = true;
      } else if (b._fresh) {
        b._fresh = false;
      }
      const fresh = b._fresh;
      const fr = frozen;
      b.look.copy(bi.look || b.look).normalize();
      if (bi.fwd) b.fwd.copy(bi.fwd);
      b.updateEye();
      const step = this._botStepInput || (this._botStepInput = { fwd: new THREE.Vector3(), look: new THREE.Vector3(), eye: new THREE.Vector3() });
      step.moveX = fr ? 0 : bi.moveX || 0;
      step.moveY = fr ? 0 : bi.moveY || 0;
      step.fwd.copy(b.fwd);
      step.look.copy(b.look);
      step.eye.copy(b.eye);
      step.jumpPressed = !fr && fresh && !!bi.jumpPressed;
      step.jumpHeld = !fr && !!bi.jumpHeld;
      step.inkPressed = !fr && fresh && !!bi.inkPressed;
      step.grapplePressed = !fr && fresh && !!bi.grapplePressed;
      step.grappleHeld = !fr && !!bi.grappleHeld;
      b.body.step(step, this.arena, h);
      b.renderPos.copy(b.body.pos);
      this._handleEvents(b);
      if (!b.alive) continue;
      this._handleWeapons(b, {
        fireHeld: !fr && !!bi.fireHeld,
        firePressed: !fr && fresh && !!bi.firePressed,
        wellPressed: !fr && fresh && !!bi.wellPressed,
        weaponSel: fresh ? bi.weaponSel ?? -1 : -1,
        weaponCycle: 0,
        reloadPressed: fresh && !!bi.reloadPressed,
      }, h);
      this._pickups(b);
      this._regen(b, h);
    }
    // ---- respawns
    for (const k of this.combatants) {
      if (k.alive || k.isRemote) continue;
      k.respawnT -= h;
      if (k.respawnT <= 0 && this.matchState !== 'results') this._spawn(k);
    }
    this.stepIndex++;
  }

  _pickups(c) {
    if (c.health >= TUNE.maxHealth) return;
    for (const p of this.arena.pearls) {
      if (!p.available) continue;
      if (p.pos.distanceToSquared(c.body.pos) < 1.6 * 1.6) {
        p.available = false;
        p.timer = 0;
        c.health = Math.min(TUNE.maxHealth, c.health + 40);
        this.fx.sparkle(p.pos, '#9ffff0', 14, 4);
        this.audio.play('pearl', c.isLocal ? { combo: 3 } : { position: p.pos, combo: 2, volume: 0.6 });
        if (c.isLocal) this.ui.hud.toast('+40 PV', 900);
      }
    }
  }

  _regen(c, h) {
    if (c.health < TUNE.maxHealth && this.time - c.lastHitT > TUNE.regenDelay) {
      c.health = Math.min(TUNE.maxHealth, c.health + TUNE.regenRate * h);
    }
  }

  /* ============================================================== frame */

  _frame(now) {
    const rawDt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.realTime += rawDt;
    const dt = rawDt * TUNE.timeScale;
    // fps
    this._fpsAcc += rawDt; this._fpsN++;
    if (this._fpsAcc > 0.5) { this.fps = this._fpsN / this._fpsAcc; this._fpsAcc = 0; this._fpsN = 0; }

    let inp = this.input.read(rawDt);
    if (this.qaInput) inp = { ...inp, ...this.qaInput };
    this._globalInput(inp);

    // mouse look before the simulation so shots follow the crosshair
    if (this.mode === 'match' && this.local?.alive && !this.paused) this._applyLook(inp, dt);

    const simRunning = !this.paused;
    if (simRunning) {
      this.acc += dt;
      let first = true;
      let n = 0;
      while (this.acc >= STEP && n < 12) {
        this.acc -= STEP;
        this._simStep(STEP, inp, first);
        first = false;
        this.time += STEP;
        n++;
      }
      if (n >= 12) this.acc = 0;
      this.alpha = this.acc / STEP;
      this.projectiles.update(Math.min(dt, 1 / 30));
      this._matchClock(dt);
    }
    if (this.net) {
      try { this.net.update(rawDt); } catch (e) { this.errors.push('net: ' + e.message); }
    }

    GLOBAL_UNIFORMS.uTime.value = this.realTime;
    this.fx.update(simRunning ? dt : 0);
    this._updateModels(dt);
    this._updateCamera(dt, inp);
    this._updateViewmodel(dt, inp);
    this._updateHud(inp);
    this.env.update(this.camera, this._focusPoint(), this.settings.quality);
    this.audio.update?.(dt);
    if (this.audio.setListener) {
      const f = this.camera.getWorldDirection(_v);
      this.audio.setListener(this.camera.position, f, this.camera.up);
    }
    // post
    const u = this.post.uniforms;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
    u.uTime.value = this.realTime;
    u.uDamage.value = Math.max(this.damageFlash, this.local && this.local.alive && this.local.health < 30 ? 0.25 + Math.sin(this.realTime * 5) * 0.08 : 0);
    u.uProtect.value = this.local && this.local.alive && this.local.protectT > 0 ? 1 : 0;
    u.uDead.value = this.mode === 'match' && this.local && !this.local.alive ? 1 : 0;
    this.post.render(dt);
  }

  _focusPoint() {
    if (this.mode === 'match' && this.local) return this.local.renderPos;
    return this.spectate.look;
  }

  _globalInput(inp) {
    if (this.mode !== 'match') return;
    if (inp.pausePressed && this.matchState !== 'results') {
      if (this.ui.currentScreen === 'none') this._openPause();
      else if (this.ui.currentScreen === 'pause') this._resume();
    }
    if (this.matchState !== 'results') {
      const show = !!inp.scoreHeld;
      if (show !== this._scoreShown || show) {
        this._scoreShown = show;
        this.ui.hud.scoreboard(show, show ? this._scoreRows() : []);
      }
    }
  }

  _matchClock(dt) {
    if (this.mode !== 'match') return;
    if (this.matchState === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 0.2);
      if (n !== this._lastCount && n >= 0) {
        this._lastCount = n;
        if (n > 0) { this.ui.hud.bigMessage?.(String(n), '', 800); this.audio.play('countdown'); }
        else { this.ui.hud.bigMessage?.('ENCRE !', MAPS[this.mapIndex].name, 1100); this.audio.play('matchStart'); }
      }
      if (this.countdown <= 0.2) this.matchState = 'playing';
      return;
    }
    if (this.matchState !== 'playing') return;
    if (this.online && this.net && !this.net.isHost) {
      const m = this.net.match;
      if (m && typeof m.tl === 'number') this.timeLeft = m.tl;
    } else {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
    }
    if (!this._minuteWarned && this.timeLeft < 60) {
      this._minuteWarned = true;
      this.ui.hud.toast('Plus qu’une minute !');
    }
    this._checkWin();
  }

  _applyLook(inp, dt) {
    const v = this.view;
    const c = this.local;
    const sens = this.settings.sensitivity * 0.0022 * (this.camera.fov / 90);
    const yaw = -inp.lookX * sens;
    const pitchD = -inp.lookY * sens * (this.settings.invertY ? -1 : 1);
    // keep the view frame glued to gravity (parallel transport so we don't spin)
    const newUp = _u.copy(v.up).lerp(c.body.up, damp(TUNE.camUpLambda, dt)).normalize();
    transportVector(v.fwd, v.up, newUp);
    v.up.copy(newUp);
    if (yaw) v.fwd.applyAxisAngle(v.up, yaw);
    makeTangent(v.fwd, v.up);
    v.pitch = clamp(v.pitch + pitchD, -1.5, 1.5);
    c.look.copy(v.fwd).multiplyScalar(Math.cos(v.pitch)).addScaledVector(v.up, Math.sin(v.pitch)).normalize();
    c.fwd.copy(v.fwd);
  }

  /* ============================================================ visuals */

  _updateModels(dt) {
    const alpha = this.alpha;
    for (const c of this.combatants) {
      // grapple rope
      const g = c.body.grapple;
      if (c.rope) {
        if (c.isLocal) {
          const up = this.view.up;
          _r.crossVectors(c.look, up).normalize();
          _v.copy(this.camera.position).addScaledVector(_r, -0.32).addScaledVector(up, -0.38).addScaledVector(c.look, 0.35);
          c.rope.update(dt, _v, g.point, c.alive && this.mode === 'match' ? g.state : 'idle', up);
        } else {
          _v.copy(c.model?.root.position || c.renderPos).addScaledVector(c.body.up, 0.05).addScaledVector(c.look, 0.35);
          c.rope.update(dt, _v, g.point, c.alive ? g.state : 'idle', c.body.up);
        }
      }
      if (!c.model) continue;
      if (!c.alive) {
        if (c.model.deathT >= 0) c.model.update(dt, c.renderPos, c.body.up, c.look, { grounded: false, speed: 0, ground: null });
        else c.model.root.visible = false;
        continue;
      }
      c.model.root.visible = true;
      // interpolate simulated bodies between fixed steps
      if (c.isBot) _v.lerpVectors(c.body.prevPos, c.body.pos, alpha);
      else _v.copy(c.renderPos);
      let ground = c.body.groundPlanet;
      if (c.isRemote && c.body.grounded) ground = this._nearestPlanet(_v);
      c.model.update(dt, _v, c.body.up, c.look, {
        grounded: c.body.grounded,
        speed: c.body.vel.length(),
        ground: c.body.grounded ? ground : null,
      });
      c.model.setHealth(c.health / TUNE.maxHealth);
      c.model.setWeapon(c.weapon);
      if (c.model.tag) {
        const d = this.camera.position.distanceTo(_v);
        const visible = d < 55 && this.arena.lineOfSight(this.camera.position, _w.copy(_v).addScaledVector(c.body.up, 1));
        c.model.tag.visible = visible && this.mode === 'match';
        c.model.tag.material.opacity = clamp(1.4 - d / 45, 0.25, 1);
      }
    }
  }

  _nearestPlanet(p) {
    let best = null, bd = Infinity;
    for (const pl of this.arena.planets) {
      const d = p.distanceTo(pl.center) - pl.r;
      if (d < bd) { bd = d; best = pl; }
    }
    return best;
  }

  _updateCamera(dt, inp) {
    const cam = this.camera;
    const v = this.view;
    let fov = this.settings.fov;
    if (this.mode === 'match' && this.local && this.local.alive) {
      const c = this.local;
      // interpolated eye
      v.renderPos.lerpVectors(c.body.prevPos, c.body.pos, this.alpha);
      // view bob, landing dip (spring)
      const sp = clamp(Math.hypot(c.body.vel.x, c.body.vel.y, c.body.vel.z) / TUNE.runSpeed, 0, 1.5);
      if (c.body.grounded) v.bobT += dt * (6 + sp * 6);
      const bob = c.body.grounded ? Math.sin(v.bobT * 2) * 0.035 * Math.min(1, sp) : 0;
      const sway = c.body.grounded ? Math.cos(v.bobT) * 0.02 * Math.min(1, sp) : 0;
      v.dipV += (-v.dip) * 120 * dt;
      v.dipV *= Math.exp(-14 * dt);
      v.dip += v.dipV * dt;
      v.dip = clamp(v.dip, -0.45, 0.2);
      _r.crossVectors(v.fwd, v.up).normalize();
      cam.position.copy(v.renderPos).addScaledVector(v.up, TUNE.eyeHeight + bob + v.dip).addScaledVector(_r, sway);
      // recoil (visual) and shake
      v.recoil = Math.max(0, v.recoil - dt * (0.25 + v.recoil * 6));
      const pitch = clamp(v.pitch + v.recoil, -1.55, 1.55);
      _v.copy(v.fwd).multiplyScalar(Math.cos(pitch)).addScaledVector(v.up, Math.sin(pitch));
      this._shake(dt, _v);
      cam.up.copy(v.up);
      cam.lookAt(_w.copy(cam.position).add(_v));
      // speed / dash FOV kick
      this.fovKick = Math.max(0, this.fovKick - dt * 14);
      const speed = c.body.speed;
      fov += this.fovKick + clamp((speed - 12) * 0.5, 0, 9);
    } else if (this.mode === 'match' && this.local && !this.local.alive) {
      // death cam: float back and look at the killer
      const c = this.local;
      const killer = this.deathInfo?.killer;
      const target = killer && killer.alive ? killer.renderPos : c.renderPos;
      _v.copy(c.renderPos).addScaledVector(c.body.up, 3.5).addScaledVector(v.fwd, -4);
      this.spectate.pos.lerp(_v, damp(2.5, dt));
      cam.position.copy(this.spectate.pos);
      cam.up.copy(c.body.up);
      cam.lookAt(target);
      if (this.matchState !== 'results') {
        this.ui.hud.death({
          killerName: this.deathInfo?.killerName ?? null,
          killerColor: this.deathInfo?.killerColor ?? '#fff',
          weaponName: this.deathInfo?.weaponName ?? '',
          respawnIn: Math.max(0, c.respawnT),
        });
      }
    } else {
      this._spectatorCam(dt);
    }
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * damp(10, dt);
      cam.updateProjectionMatrix();
      this._updateParticleScale();
    }
  }

  _shake(dt, lookDir) {
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    if (s <= 0.0001) return;
    const t = this.realTime * 40;
    const ax = (Math.sin(t * 1.1) + Math.sin(t * 2.3) * 0.5) * 0.05 * s;
    const ay = (Math.cos(t * 1.3) + Math.sin(t * 1.9) * 0.5) * 0.05 * s;
    _r.crossVectors(lookDir, this.view.up).normalize();
    lookDir.addScaledVector(_r, ax).addScaledVector(this.view.up, ay).normalize();
  }

  _spectatorCam(dt) {
    const cam = this.camera;
    const sp = this.spectate;
    sp.t += dt;
    const bots = this.combatants.filter((c) => c.alive);
    const phase = Math.floor(sp.t / 9) % 3;
    let desiredPos, desiredLook, up = _u.set(0, 1, 0);
    if (phase === 1 && bots.length) {
      if (!sp.target || !sp.target.alive || sp.lastPhase !== 1) sp.target = bots[Math.floor(Math.random() * bots.length)];
      const b = sp.target;
      up = _u.copy(b.body.up);
      desiredPos = _v.copy(b.renderPos).addScaledVector(b.body.up, 2.2).addScaledVector(b.look, -6);
      desiredLook = _w.copy(b.renderPos).addScaledVector(b.look, 6);
    } else {
      const R = Math.max(30, this.arena.boundsRadius - 20);
      const a = sp.t * 0.05;
      desiredPos = _v.set(Math.cos(a) * R, Math.sin(sp.t * 0.03) * R * 0.3 + 6, Math.sin(a) * R);
      desiredLook = _w.set(0, 0, 0);
    }
    sp.lastPhase = phase;
    sp.pos.lerp(desiredPos, damp(phase === 1 ? 3 : 1.2, dt));
    sp.look.lerp(desiredLook, damp(phase === 1 ? 4 : 1.5, dt));
    cam.position.copy(sp.pos);
    cam.up.lerp(up, damp(2, dt)).normalize();
    cam.lookAt(sp.look);
  }

  _updateViewmodel(dt, inp) {
    if (this.mode !== 'match' || !this.local) return;
    const c = this.local;
    const sp = clamp(c.body.speed / TUNE.runSpeed, 0, 1);
    this.viewmodel.update(dt, {
      lookDX: inp.lookX || 0,
      lookDY: inp.lookY || 0,
      speed: c.body.grounded ? sp : 0,
      grounded: c.body.grounded,
      landed: this._landImpact,
      time: this.realTime,
      dead: !c.alive || this.matchState === 'results',
      ammoFrac: c.ammo[c.weapon] / WEAPONS[c.weapon].mag,
      inkFrac: c.body.ink,
    });
    this._landImpact = 0;
  }

  _updateHud(inp) {
    if (this.mode !== 'match' || !this.local) return;
    const c = this.local;
    // leader
    let leader = null;
    for (const o of this.combatants) if (!leader || o.kills > leader.kills) leader = o;
    // aim info
    let aimName = null, aimColor = null, grapple = 'none';
    if (c.alive) {
      const ap = this._aimPoint(c.eye, c.look, c, 90);
      if (ap.target && this.arena.lineOfSight(c.eye, ap.target.renderPos)) { aimName = ap.target.name; aimColor = ap.target.color; }
      const gs = c.body.grapple.state;
      if (gs === 'attached' || gs === 'shoot') grapple = 'hooked';
      else if (c.body.grapple.cooldown <= 0) {
        // cheap check every few frames
        if ((this._gCheck = (this._gCheck || 0) + 1) % 4 === 0) {
          const h = this.arena.raycast(c.eye, c.look, TUNE.grappleRange, true);
          this._gReady = !!h && h.kind !== 'blackhole';
        }
        grapple = this._gReady ? 'ready' : 'none';
      }
    }
    const w = WEAPONS[c.weapon];
    const spread = clamp((c.body.speed / 14) * 0.6 + (c.body.grounded ? 0 : 0.3) + this.view.recoil * 6, 0, 1);
    this.ui.hud.update({
      health: Math.max(0, Math.ceil(c.health)),
      maxHealth: TUNE.maxHealth,
      ink: c.body.ink,
      inkCost: TUNE.inkCost,
      weaponIndex: c.weapon,
      weapons: [0, 1, 2].map((i) => ({
        name: WEAPONS[i].name,
        ammo: c.ammo[i],
        mag: WEAPONS[i].mag,
        reload: i === c.weapon && c.reloadT > 0 ? 1 - c.reloadT / WEAPONS[i].reload : null,
      })),
      well: 1 - c.wellCd / WEAPONS[ABILITY].cooldown,
      timeLeft: this.timeLeft,
      myKills: c.kills,
      fragLimit: this.fragLimit,
      leaderName: leader ? leader.name : '',
      leaderKills: leader ? leader.kills : 0,
      leaderIsMe: leader === c,
      grapple,
      spread,
      aimName,
      aimColor,
      protect: c.protectT > 0,
      lowHealth: c.alive && c.health < 30,
      fps: FLAGS.showFps ? Math.round(this.fps) : null,
      online: this.online,
      players: this.combatants.length,
      weaponName: w.name,
    });
    if (c.alive && c.health < 30 && this.realTime - this._lastHeartbeat > 0.9) {
      this._lastHeartbeat = this.realTime;
      this.audio.play('lowHealth');
    }
  }

  /* ============================================================ pause */

  _onPointerLost() {
    if (this.mode !== 'match' || this.matchState === 'results') return;
    if (this.ui.currentScreen === 'none') this._openPause();
  }

  _openPause() {
    this.paused = !this.online;
    this.input.releaseLock();
    this.ui.showScreen('pause');
    this.audio.setPaused?.(true);
  }

  _resume() {
    this.paused = false;
    this.ui.showScreen('none');
    this.audio.setPaused?.(false);
  }

  /* ============================================================ UI glue */

  _uiHandlers() {
    return {
      onPlaySolo: (o) => this.startSolo(o),
      onCreateRoom: (o) => this._createRoom(o),
      onJoinRoom: (o) => this._joinRoom(o),
      onStartOnline: () => { if (this.net?.isHost) this.net.startMatch(); },
      onLobbyOptions: (o) => { if (this.net?.isHost) { this.matchOpts = { ...this.matchOpts, ...o }; this.net.setLobbyOptions(this.matchOpts); } },
      onLeaveRoom: () => this._leaveRoom(),
      onResume: () => this._resume(),
      onQuitMatch: () => this._quitMatch(),
      onRematch: () => {
        if (this.online) { if (this.net?.isHost) this.net.startMatch(); }
        else this._startMatchCore(this.matchOpts, { online: false });
      },
      onBackToMenu: () => {
        if (this.online) this._leaveRoom(true);
        this._enterTitle();
      },
      onSettings: (s) => this._applySettings(s),
      onRequestPointerLock: () => {
        if (!this.input.isTouch) this.input.requestLock();
        this.audio.init().then(() => this._applyAudioSettings()).catch(() => {});
      },
      onUiSound: (n) => this.audio.play(n, { volume: 0.6 }),
      onTouch: (name, down) => this.input.touchButton(name, down),
    };
  }

  _quitMatch() {
    if (this.online) this._leaveRoom(true);
    this._enterTitle();
  }

  async _ensureRoom() {
    if (this.roomInfo?.kind) return this.roomInfo;
    const info = await detectRoom(5000);
    this.roomInfo = info || { kind: null };
    return this.roomInfo;
  }

  async _createRoom(opts) {
    const info = await this._ensureRoom();
    if (!info.kind) {
      this.ui.setOnline({ status: 'unavailable', message: info.message || '' });
      return;
    }
    this.matchOpts = { mapIndex: opts.mapIndex ?? 0, bots: clamp(opts.bots ?? 3, 0, 7), difficulty: opts.difficulty ?? 1, fragLimit: opts.fragLimit ?? 15 };
    await this._joinRoom({ name: opts.name, code: randomCode(), creating: true });
  }

  async _joinRoom({ name, code, creating = false }) {
    const info = await this._ensureRoom();
    if (!info.kind) {
      this.ui.setOnline({ status: 'unavailable', message: info.message || '' });
      return;
    }
    this.settings.name = (name || this.settings.name || 'Poulpe').slice(0, 14);
    saveSettings(this.settings);
    try {
      if (this.net) await this.net.leave();
      this.net = new NetSession(this, info.kind, info.api);
      this.ui.setLobby({ code: code.toUpperCase(), players: [], isHost: creating, ...this.matchOpts, status: 'Connexion…' });
      this.ui.showScreen('lobby');
      await this.net.join(code, { name: this.settings.name });
      if (this.net.isHost) this.net.setLobbyOptions(this.matchOpts);
      this.netLobbyChanged();
    } catch (e) {
      this.net = null;
      this.ui.setOnline({ status: 'available', message: e?.message || 'Impossible de rejoindre ce salon.' });
      this.ui.showScreen('online');
    }
  }

  _leaveRoom(silent = false) {
    if (this.net) { this.net.leave().catch(() => {}); this.net = null; }
    this.online = false;
    if (!silent) this.ui.showScreen('online');
  }

  /* ============================================================ network callbacks */

  netLobbyChanged() {
    if (!this.net) return;
    const m = this.net.match || {};
    this.ui.setLobby({
      code: (this.net.code || '').toUpperCase(),
      players: this.net.players.map((p) => ({ ...p, color: PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length] })),
      isHost: this.net.isHost,
      mapIndex: m.map ?? this.matchOpts.mapIndex,
      bots: m.bots ?? this.matchOpts.bots,
      difficulty: m.diff ?? this.matchOpts.difficulty,
      fragLimit: m.frag ?? this.matchOpts.fragLimit,
      status: this.net.isHost ? 'Tu es l’hôte' : 'En attente de l’hôte…',
    });
  }

  netHostChanged(isHost) {
    if (!isHost || this.mode !== 'match' || this.matchState === 'results') return;
    // we inherit the bots: drop the proxies and spawn real ones
    for (const c of [...this.combatants]) if (c.isNetBot) this._removeCombatant(c);
    this._addBots(this.matchOpts.bots, this.matchOpts.difficulty);
    this.ui.hud.toast('Tu es maintenant l’hôte');
  }

  netMatchState(m) {
    if (!m) return;
    if (m.st === 'playing' && (this._ep !== m.ep || this.mode !== 'match')) {
      this._ep = m.ep;
      this.matchOpts = { mapIndex: m.map ?? 0, bots: m.bots ?? 3, difficulty: m.diff ?? 1, fragLimit: m.frag ?? 15 };
      const me = this.net.players.find((p) => p.isMe);
      this._startMatchCore(this.matchOpts, {
        online: true,
        localId: this.net.myPeer,
        colorIndex: me ? me.colorIndex : 0,
        spawnBots: this.net.isHost,
      });
      // remotes already known
      for (const p of this.net.players) if (!p.isMe) this.net.ensureRemote?.(p.peer);
      if (!this.input.isTouch) this.ui.setPointerHint(true);
    } else if (m.st === 'results' && this.mode === 'match' && this.matchState !== 'results') {
      this._endMatch(m.w);
    } else if (m.st === 'lobby' && this.mode === 'match') {
      this._clearCombatants();
      this.mode = 'lobby';
      this.ui.setInGame(false);
      this.ui.showScreen('lobby');
      this.netLobbyChanged();
    } else {
      this.netLobbyChanged();
    }
  }

  netAddRemote(peer, { name, colorIndex }) {
    let c = this.combatants.find((x) => x.id === peer);
    if (c) return c;
    c = this._makeCombatant({ id: peer, name: name || 'Poulpe', color: PLAYER_COLORS[(colorIndex || 0) % PLAYER_COLORS.length], kind: 'remote' });
    c.alive = false;
    c.net = { lastSeen: performance.now(), ping: null };
    if (this.mode === 'match') this.ui.hud.toast(`${c.name} a rejoint`, 1500);
    return c;
  }

  netRemoveRemote(peer) {
    const c = this.combatants.find((x) => x.id === peer && x.isRemote);
    if (c) {
      if (this.mode === 'match') this.ui.hud.toast(`${c.name} est parti`, 1500);
      this._removeCombatant(c);
    }
  }

  netRemoteAliveChanged(c, alive) {
    if (alive) c.model?.revive();
    else c.model?.die();
  }

  netRemoteShot(ownerId, weapon, pos, vel) {
    const owner = this.combatants.find((c) => c.id === ownerId);
    const color = owner ? owner.color : '#ffffff';
    this.projectiles.spawn({ owner: ownerId, weapon, pos: pos.clone(), vel: vel.clone(), color, local: false });
    const w = WEAPONS[weapon];
    if (w) this.audio.play(w.ability ? 'shootBomb' : w.sound, { position: pos, volume: 0.75 });
    owner?.model?.fire();
  }

  netRemoteDeath(victimId, killerId, weapon) {
    const victim = this.combatants.find((c) => c.id === victimId);
    const killer = killerId ? this.combatants.find((c) => c.id === killerId) : null;
    if (victim && victim.alive && victim.isRemote) {
      victim.alive = false;
      this._deathFx(victim);
    }
    if (killer && killer.isLocal) this._creditKill(killer);
    else if (killer && killer.isBot && this.net?.isHost) killer.kills++;
    if (victim) this._feed(killer, victim, weapon, killerId);
  }

  netBots(list) {
    if (this.mode !== 'match' || this.net?.isHost) return;
    const seen = new Set();
    for (const b of list) {
      seen.add(b.id);
      let c = this.combatants.find((x) => x.id === b.id);
      if (!c) {
        c = this._makeCombatant({ id: b.id, name: b.name, color: PLAYER_COLORS[(b.colorIndex || 0) % PLAYER_COLORS.length], kind: 'remote' });
        c.isNetBot = true;
        c.alive = false;
      }
      const wasAlive = c.alive;
      c.body.pos.copy(b.pos);
      c.renderPos.copy(b.pos);
      c.body.up.copy(b.up);
      if (b.vel) c.body.vel.copy(b.vel);
      c.look.copy(b.look);
      c.health = b.health;
      c.weapon = b.weapon;
      c.kills = b.kills;
      c.deaths = b.deaths;
      c.body.grounded = true;
      if (b.grapple) { c.body.grapple.state = b.grapple.state; c.body.grapple.point.copy(b.grapple.point); }
      c.alive = b.alive;
      if (wasAlive !== c.alive) this.netRemoteAliveChanged(c, c.alive);
    }
    for (const c of [...this.combatants]) if (c.isNetBot && !seen.has(c.id)) this._removeCombatant(c);
  }

  /* ============================================================ QA hook */

  _installQA() {
    const game = this;
    window.__GAME__ = this;
    window.__QA__ = {
      state() {
        const c = game.local;
        return {
          mode: game.mode,
          matchState: game.matchState,
          screen: game.ui.currentScreen,
          map: MAPS[game.mapIndex].id,
          time: game.time,
          fps: game.fps,
          errors: [...game.errors],
          combatants: game.combatants.map((o) => ({ id: o.id, name: o.name, kind: o.kind, alive: o.alive, health: o.health, kills: o.kills, deaths: o.deaths, pos: o.renderPos.toArray().map((x) => +x.toFixed(2)) })),
          local: c ? {
            pos: c.body.pos.toArray().map((x) => +x.toFixed(2)),
            up: c.body.up.toArray().map((x) => +x.toFixed(3)),
            grounded: c.body.grounded,
            alive: c.alive,
            health: c.health,
            ink: c.body.ink,
            weapon: c.weapon,
            ammo: [...c.ammo],
            grapple: c.body.grapple.state,
            speed: c.body.speed,
            planet: c.body.groundPlanet ? c.body.groundPlanet.index : null,
          } : null,
          projectiles: game.projectiles.list.length,
          wells: game.projectiles.wells.length,
        };
      },
      startSolo(o = {}) { game.startSolo({ name: 'QA', mapIndex: 0, bots: 5, difficulty: 1, fragLimit: 15, ...o }); },
      title() { game._enterTitle(); },
      input(o) { game.qaInput = o; },
      clearInput() { game.qaInput = null; },
      look(yaw = 0, pitch = 0) {
        if (!game.local) return;
        game.view.fwd.applyAxisAngle(game.view.up, yaw);
        game.view.pitch = clamp(game.view.pitch + pitch, -1.5, 1.5);
        game._applyLook({ lookX: 0, lookY: 0 }, 0);
      },
      lookAt(x, y, z) {
        const c = game.local;
        if (!c) return;
        const d = new THREE.Vector3(x, y, z).sub(c.updateEye()).normalize();
        const up = game.view.up;
        game.view.pitch = Math.asin(clamp(d.dot(up), -1, 1));
        makeTangent(d, up);
        game.view.fwd.copy(d);
        game._applyLook({ lookX: 0, lookY: 0 }, 0);
      },
      teleport(x, y, z) {
        const c = game.local;
        if (!c) return;
        c.body.placeAt(new THREE.Vector3(x, y, z), c.body.up);
      },
      setFlag(k, v) { FLAGS[k] = v; },
      tune(k, v) { TUNE[k] = v; },
      killLocal() { if (game.local) game._kill(game.local, null, -1); },
      damageLocal(n) { if (game.local) game._applyDamage(game.local, n, null, 0, new THREE.Vector3(1, 0, 0)); },
      endMatch() { game._finish(game.local?.id || null); },
      pause(on) { game.paused = !!on; },
      showScreen(s) { game.ui.showScreen(s); },
      closest() {
        const c = game.local;
        if (!c) return null;
        let best = null, bd = Infinity;
        for (const o of game.combatants) {
          if (o === c || !o.alive) continue;
          const d = o.renderPos.distanceTo(c.body.pos);
          if (d < bd) { bd = d; best = o; }
        }
        return best ? { id: best.id, pos: best.renderPos.toArray(), dist: bd } : null;
      },
    };
  }
}
