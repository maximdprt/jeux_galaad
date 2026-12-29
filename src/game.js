import {CREW} from './game/crew.js';
import {reward} from './game/fleet.js';
import {PvP,RULES,GOALS,out, DUEL} from './game/pvp.js';
import { CourtFloor } from './world/courtPaint.js';
import * as THREE from 'three';
import { TUNE, FLAGS, DEBUG, URLP } from './config.js';
import { clamp, damp, makeTangent, transportVector } from './util/math.js';
import { GLOBAL_UNIFORMS } from './render/shaderMods.js';
import { Post } from './render/post.js';
import { ECO, Finesse, lireMachine, garderMachine, mesurer, sansCarte } from './render/profil.js';
import { Environment } from './world/environment.js';
import { Arena, MAPS } from './world/courts.js';
import { BOT_NAMES, TEAM_COLORS } from './world/maps.js';
import { FX } from './fx/particles.js';
import { Input, cleanKeys } from './core/input.js';
import { AudioEngine } from './core/audio.js';
import { detectRoom, NetSession, setGlide } from './core/net.js';
import { BLANC, rgb } from './fx/encre.js';
import { electrise } from './fx/meduse.js';
import { UI } from './ui/ui.js';
import { Vestiaire } from './render/vestiaire.js';
import { Viewmodel } from './game/viewmodel.js';
import { BotBrain, prepareNavigation } from './game/courtBot.js';
import { Combatant } from './game/combatant.js';
import { ATOUTS, ENCRE, TECHS, techById, techByNumber, techNumber } from './game/moves.js';
import { compter } from './game/rang.js';
import { Waves } from './game/waves.js';
import { Atouts } from './game/atouts.js';
import { cadence, touche } from './game/hitbox.js';
import { KillCam } from './game/killcam.js';
import { uploadWet } from './render/wet.js';
import { pressureCost, refillPressure } from './game/pressure.js';
import { addKill } from './game/streak.js';
import { every, cancel } from './core/ticker.js';
import { installQA } from './debug/qa.js';
import { WEAPONS, MAIN_WEAPONS, DEFAULT_WEAPON, Projectiles } from './game/weapons.js';
import { OctopusModel } from './game/octopusModel.js';
import { Rope } from './game/rope.js';
import { loadSkins, equippedSkin, chooseSkin, awardMatch, skinInfo } from './game/skins.js';

const STEP = 1 / 120;
const ATOUT_IDS = new Set([...Object.values(ATOUTS), ENCRE].map((a) => a.id));
/** Élimination propre à chaque arme : numéro dans fx/eliminations.js. */
const KO_STYLE = { 15: 2, 0: 6, 1: 8, 2: 4, 5: 0, 10: 5, 11: 9, 12: 3, 13: 7, 14: 1 };
const SETTINGS_KEY = 'gravipoulpe.settings.v1';
const DEFAULT_SETTINGS = {
  sensitivity: 1, scopeSens: 1, invertY: false, fov: 90, master: 0.8, music: 0.55, sfx: 0.9,
  showFps: false, name: 'Poulpe',
  moves: [0, 0, 0, 0, 0], // anciennes variantes de Shift, conservées telles quelles
  techs: [0, 0, 0, 0, 0], // technique de la touche E par pilote
  keys: null, // touches remappées
  graphismes: 'auto', // 'auto' mesure la machine, 'leger' pour un petit PC, 'beau' garde tout
};
// arrière-plan : sans image depuis ce délai, le minuteur du worker fait avancer le match
const HIDDEN_AFTER = 250, HIDDEN_TICK = 33;
const STALLED_AFTER = 3000; // onglet visible mais lent : ses propres images gardent la main, sinon les touches seraient perdues
const IDLE_INPUT = Object.freeze({ moveX: 0, moveY: 0 });

const _v = new THREE.Vector3();
const _heroPos = new THREE.Vector3();
const _w = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    const out = { ...DEFAULT_SETTINGS, ...(s || {}) };
    out.moves = [0, 1, 2, 3, 4].map((i) => clamp(out.moves?.[i] | 0, 0, 2));
    out.techs = TECHS.map((list, i) => (list[out.techs?.[i]] ? out.techs[i] : 0));
    out.keys = cleanKeys(out.keys);
    return out;
  } catch {
    return { ...DEFAULT_SETTINGS, keys: cleanKeys(null) };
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
  return WEAPONS[w]?.name || 'une vague';
}


export class Game {
  constructor(container) {
    this.container = container;
    this.settings = loadSettings();
    this.skins = loadSkins();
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
    this.matchOpts = { mapIndex:0, bots:9, difficulty:1, weapon:0 };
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
    this._lastHeartbeat = 0;
    this._landImpact = 0;
    this._minuteWarned = false;
  }

  /* ================================================================ boot */

  async init() {
    const container = this.container;
    // renderer
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
    const device=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'';
    this.device=device;this.finesse=new Finesse();
    this.gpu=device.match(/RTX [0-9]+(?: Ti)?/i)?.[0]||(/Intel/i.test(device)?'Intel':'');
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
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
    this.ui.setSkins?.((t) => skinInfo(this.skins, t));
    this.ui.setMaps(MAPS.map((m) => ({ id: m.id, name: m.name, blurb: m.blurb })));
    this.ui.setSettings(this.settings);
    this.ui.showScreen('loading');
    this.ui.setLoading?.(0.1, 'Remplissage de l’océan…');

    this.env = new Environment(this.scene, renderer);
    this.fx = new FX(this.scene);
    this.fx.water.eye = this.camera.position;
    this.fx.eye = this.camera.position;
    // Une élimination mouille le sol autour d'elle, à l'équipe du tueur ; les bras projetés ne sont que décor.
    this.fx.encre.peindre = (p, r, c, jet) => {
      if (jet || !c) return;
      const team = this.teamColors.findIndex((h) => { const k = rgb(h); return Math.abs(k[0] - c[0]) + Math.abs(k[1] - c[1]) + Math.abs(k[2] - c[2]) < .02; }) + 1;
      if (team) this.arena.wet.stamp(team, p, { x: 0, y: 1, z: 0 }, r);
    };
    this.input = new Input(renderer.domElement);
    this.input.onPauseRequest = () => this._onPointerLost();
    // First finger anywhere (menus included) switches the HUD to touch controls, mid-match too.
    this.input.onTouchActive = () => this.ui.setTouchMode?.(true);
    this.audio = new AudioEngine();
    this.projectiles = new Projectiles(this.scene, this.fx, this);
    this.atouts = new Atouts(this.fx, this);
    this.killcam = new KillCam(this);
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

    this.ui.setLoading?.(0.4, 'Préparation des arènes…');
    await new Promise((r) => setTimeout(r, 0));
    this._applySettings(['low','medium','high'].includes(URLP.get('quality')) ? { ...this.settings, quality: URLP.get('quality') } : this.settings, false);
    this._loadArena(URLP.has('map') ? clamp(parseInt(URLP.get('map'), 10) || 0, 0, MAPS.length - 1) : 0);
    this.ui.setLoading?.(0.8, 'Réveil des poulpes…');
    await new Promise((r) => setTimeout(r, 0));
    this._enterTitle();
    this._resize();

    // Finish compiling the common variants before the player enters a match.
    await this._warmShaders();
    await this._mesurerMachine();
    await this._prechauffe();
    this.post.render();
    this.renderer.getContext().flush();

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
    installQA(this);
    if (sansCarte(this.device)) this.ui.alerteCarte();
    this.last = performance.now();
    this.lastFrameAt = performance.now();
    renderer.setAnimationLoop((t) => this._frame(t));
    if (URLP.has('autostart')) {
      this.startSolo({mapIndex:this.mapIndex});
    }
  }

  _warmShaders(){
    const r=this.renderer,previous=r.getRenderTarget(),jobs=[];
    try{
      r.setRenderTarget(this.post.target);
      for(const [scene,cam] of [[this.scene,this.camera],[this.viewmodel.scene,this.viewmodel.camera]]){
        jobs.push(r.compileAsync(scene,cam).catch(err=>console.warn('Préchargement',err)));
      }
      return Promise.all(jobs);
    }finally{r.setRenderTarget(previous)}
  }

  /** Compile et envoie tout ce qu'une partie dessine, derrière l'écran de chargement : sinon le jeu se fige à son début. */
  async _prechauffe() {
    try {
      const couleurs = TEAM_COLORS[0];
      for (let i = 0; i < 10; i++) this._makeCombatant({ id: 'essai-' + i, name: 'x', team: 1 + i % 2, kind: 'bot', weaponType: MAIN_WEAPONS[i], hero: i % 5, skin: 0 }).model.root.visible = true;
      this.viewmodel.setColor(couleurs[0]);
      this.fx.prime(true);
      await this._warmShaders();
      this.fx.prime(false);
      this._primeActors();
      for (const p of this.renderer.info.programs) p.usedTimes++; // three jette un programme avec son dernier matériau : on les garde tous
    } catch (e) { console.warn('Préchauffage', e); } finally { this._clearCombatants(); }
  }

  // Three.compileAsync prepares programs, but vertex buffers and skinning
  // textures are uploaded on first draw. Prime both LODs offscreen at entry.
  _primeActors(){
    if(this.actorsPrimed)return;
    const actors=this.combatants.filter(c=>c.model?.avatar);
    if(!actors.length)return;
    const r=this.renderer,previous=r.getRenderTarget();
    const camera=this.camera.clone();
    camera.position.set(0,0,5);
    camera.lookAt(0,0,0);
    const target=new THREE.WebGLRenderTarget(16,16,{type:this.post.target.texture.type});
    const nodes=[],culled=[];
    function show(node,visible){
      nodes.push([node,node.visible]);
      node.visible=visible;
    }
    try{
      for(const {model} of actors){
        show(model.root,true);
        show(model.bubble,true);
        show(model.drops,true);
      }
      // Exercise draw paths that otherwise first appear on a hook, hit or KO.
      // Empty effect batches draw nothing, so compileAsync alone misses
      // the driver work triggered by the first real draw.
      for(const c of this.combatants)if(c.rope)show(c.rope.mesh,true);
      this.fx.prime(true);
      this.scene.traverseVisible(o=>{
        if(o.frustumCulled && (o.isMesh||o.isSprite)){
          culled.push(o);
          o.frustumCulled=false;
        }
      });
      r.setRenderTarget(target);
      for(const distance of [5,25]){
        for(const {model} of actors)model.avatar.setDistance(distance);
        r.render(this.scene,camera);
      }
      r.render(this.viewmodel.scene,this.viewmodel.camera);
      r.getContext().flush();
      this.actorsPrimed=true;
    }finally{
      this.fx.prime(false);
      for(const o of culled)o.frustumCulled=true;
      for(const [node,visible] of nodes)node.visible=visible;
      r.setRenderTarget(previous);
      target.dispose();
    }
  }

  _resize() {
    const w = Math.max(1,innerWidth), h = Math.max(1,innerHeight);
    const ratio=Math.min(devicePixelRatio||1,ECO.on?1:1.5,Math.sqrt((ECO.on?1440000:2073600)/(w*h)))*(this.renderScale??1);
    if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(this.renderer.domElement.width,this.renderer.domElement.height);
    this.viewmodel.setAspect(w / h);
    this._updateParticleScale();
  }

  /** Finesse de l'image selon la cadence réelle ; l'interface reste nette. */
  _adaptResolution(dt) {
    const f = this.finesse, avant = f.valeur, v = f.note(dt);
    if (v !== null && v !== avant) { this.renderScale = v; this._resize(); }
    if (f.valeur > .58 || !(f.ms > 24) || this.settings.graphismes !== 'auto') return;
    // Au plus bas et toujours lent : plus de halo tout de suite, et le profil léger dès la prochaine partie.
    if (this.post.quality !== 'low') this.post.setQuality('low');
    this.veutEco = true;
  }

  /** Profil léger ou complet. Change les matériaux de l'arène : jamais pendant une partie. */
  _profil(eco) {
    ECO.on = eco;
    this.renderer.shadowMap.type = eco ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.post.setQuality(eco ? 'low' : 'high');
    this.env.setQuality(eco ? 'medium' : 'high');
    this._resize();
  }

  /** Auto : on dessine quelques images de jeu derrière l'écran de chargement et on choisit d'après leur durée. */
  async _mesurerMachine() {
    const voulu = this.settings.graphismes, connu = lireMachine(this.device);
    if (URLP.has('quality') || (URLP.has('qa') && !URLP.has('mesure'))) return;
    const eco = voulu === 'leger' || (voulu === 'auto' && !!connu?.eco);
    if (eco !== ECO.on) { this._profil(eco); this._loadArena(this.mapIndex); await this._warmShaders(); }
    if (connu && voulu === 'auto') { this.finesse.valeur = this.renderScale = connu.finesse; this._resize(); return; }
    const mesure = () => {
      const cam = this.camera, p = cam.position.clone(), q = cam.quaternion.clone();
      cam.position.set(0, 1.4, 34); cam.lookAt(0, 1.2, 0); cam.updateMatrixWorld(); this.env.update(cam);
      const ms = mesurer(this.renderer, () => this.post.render(.016));
      cam.position.copy(p); cam.quaternion.copy(q); return ms;
    };
    let ms = mesure();
    if (voulu === 'auto' && !eco && ms > 11) { this._profil(true); this._loadArena(this.mapIndex); await this._warmShaders(); ms = mesure(); }
    // La partie ajoute poulpes, tirs et calculs : on vise 9 ms pour le décor seul.
    this.finesse.valeur = this.renderScale = Math.round(clamp(Math.sqrt(9 / ms), .5, 1) * 50) / 50;
    this._resize();
    garderMachine({ gpu: this.device, eco: ECO.on, finesse: this.renderScale, ms: +ms.toFixed(1) });
  }

  _updateParticleScale() {
    const h = this.renderer.domElement.height;
    const s = h * 0.5 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.fx.setScale(s);
  }

  /* ============================================================ settings */

  _applySettings(s, save = true) {
    this.settings = { ...this.settings, ...s };
    if (s.quality) { this.post.setQuality(s.quality); this.env.setQuality(s.quality); }
    delete this.settings.quality;
    if (save) saveSettings(this.settings);
    this.input?.setKeys(this.settings.keys);
    FLAGS.showFps = !!this.settings.showFps || DEBUG || URLP.has("rtx");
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
    this.atouts?.clear(); this.killcam?.clear();
      this.fx.clear();
      this.arena.dispose();
    }
    this.mapIndex = index;
    const map = MAPS[index];
    this.env.setPreset(map.sky);
    this.arena = new Arena(this.scene, map);
    prepareNavigation(this.arena);
    this.waves = new Waves(this.arena, (w, c) => { // la houle de l'Hippocampe porte
      const o = w.owner, dir = w.dir.clone();
      this.fx.hitBody(c.renderPos, dir, c.color, o.color, 1.2);
      this.onProjectileHit({ owner: o.id, shooter: o, team: w.team, weapon: 10, atout: true, pos: w.pos, vel: dir }, c, w.def.damage, dir);
      this.pousse(c, dir, w.def.push, 5);
    });
    // une sortie de tunnel est prise si un poulpe s'y tient déjà
    this.arena.occupied = (p, self) => this.combatants.some((c) => c.alive && c.body !== self && Math.hypot(c.renderPos.x - p.x, c.renderPos.z - p.z) < 1 && Math.abs(c.renderPos.y - .55 - p.y) < 1.2);
    this.floor = new CourtFloor(this.arena);
    this.teamColors = TEAM_COLORS[0];
    this.viewmodel.setEnvironment?.(this.scene.environment);
    this.arena.update(0, 0);
  }

  /* ========================================================== combatants */

  _makeCombatant({ id, name, team = 1, kind, weaponType = 0, hero = 0, variant = 0, skin }) {
    if (!MAIN_WEAPONS.includes(weaponType)) weaponType=DEFAULT_WEAPON;
    const color = this.teamColors[team - 1];
    const c = new Combatant({ id, name, color, team, kind, weaponType, hero, variant });
    // skin d'arme : le mien vient de ma progression, celui des bots de leur numéro (identique chez tous)
    const botNo = /^bot-(\d+)$/.exec(String(id));
    c.skin = Math.max(0, Math.min(2, (skin ?? (botNo ? +botNo[1] % 3 : kind === 'local' ? equippedSkin(this.skins, weaponType) : 0)) | 0));
    if (kind !== 'local') {
      c.model = new OctopusModel(color, (team===this.local?.team?"◆ ":"")+name, weaponType, c.skin);
      c.model.setHero(hero);
      if ('onBurst' in c.model) c.model.onBurst = () => this._splat(c);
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
    const fill = this.online ? this.net.botFill() : {1: Math.floor(n / 2), 2: Math.ceil(n / 2)};
    this._botMix = Math.floor(Math.random() * 3); // d'un match à l'autre, les bots changent de variantes
    // Équipes en miroir : les mêmes cinq armes et les mêmes cinq pilotes des deux côtés, joueur compris.
    const melange = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
    const moi = this.local?.weaponType ?? DEFAULT_WEAPON, tir = melange([0, 5, 10, 1, 2, 15].filter((w) => w !== moi)), pres = melange([11, 12, 13, 14].filter((w) => w !== moi));
    this._armes = [moi, tir[0], pres[0], tir[1], [11, 12, 13, 14].includes(moi) ? tir[2] : pres[1]];
    const pilote = this.local?.hero ?? 0;
    if (this.pvp.rule === DUEL) this._armes[4] = melange(MAIN_WEAPONS.slice())[0]; // un adversaire différent à chaque duel
    this._pilotes = [pilote, ...melange([0, 1, 2, 3, 4].filter((h) => h !== pilote))];
    for (const team of [1, 2]) for (let k = 0; k < fill[team]; k++) this._addBot(team, difficulty);
  }

  _addBot(team, difficulty) {
    let i = 0;
    while (this.combatants.some((c) => c.id === 'bot-' + i)) i++;
    let place = 4; // la place 0 est celle du joueur : elle n'est prise que dans l'équipe d'en face
    while (place > 0 && this.combatants.some((c) => c.isBot && c.team === team && c.place === place)) place--;
    const c = this._makeCombatant({ id: 'bot-' + i, name: BOT_NAMES[i % BOT_NAMES.length], team,
      hero: this._pilotes?.[place] ?? i % 5, variant: ((this._botMix || 0) + place) % 2, weaponType: this._armes?.[place] ?? MAIN_WEAPONS[(i + 1) % MAIN_WEAPONS.length], kind: 'bot' });
    c.place = place;
    c.botIndex = i;
    c.brain = new BotBrain(c, this, difficulty);
    this._spawn(c);
    return c;
  }

  /** L'hôte décide des équipes : si la nôtre a changé (retour après une coupure), on rejoint la bonne base. */
  _syncTeam() {
    const c = this.local;
    if (!this.online || this.mode !== 'match' || !c || this.matchState === 'results') return;
    for (const o of this.combatants) if (o.isRemote && o.team && o.color !== this.teamColors[o.team - 1]) {
      o.color = this.teamColors[o.team - 1];
      o.model?.setColor(o.color);
    }
    const team = this.net.teamOf(c.id);
    if (!team || team === c.team) return;
    c.team = c.body.team = team;
    c.color = this.teamColors[team - 1];
    c.rope?.setColor?.(c.color);
    if (c.alive) this._spawn(c);
  }

  /** L'hôte garde 5 contre 5 quand un joueur arrive, part ou revient en cours de match. */
  _balanceBots() {
    if (!this.online || !this.net?.isHost || this.mode !== 'match' || (this.matchState !== 'playing' && this.matchState !== 'countdown')) return;
    const now = performance.now();
    if (now < (this._balanceAt || 0)) return;
    this._balanceAt = now + 1000;
    const want = this.net.botFill();
    for (const team of [1, 2]) {
      const bots = this.combatants.filter((c) => c.isBot && c.team === team);
      while (bots.length > want[team]) this._removeCombatant(bots.pop());
      for (let k = bots.length; k < want[team]; k++) {
        const c = this._addBot(team, this.matchOpts.difficulty);
        // le bot reprend le score et les vies du joueur parti
        const at = (this._left ||= []).findIndex((o) => o.team === team);
        if (at < 0) continue;
        const [o] = this._left.splice(at, 1);
        c.kills = o.kills;
        c.deaths = o.deaths;
        if (out(c, this.pvp.rule)) { c.alive = false; c.respawnT = 1e9; c.model.root.visible = false; }
      }
    }
  }

  _spawn(c) {
    const duel = this.pvp?.rule === DUEL;
    let s = this.arena.pickSpawn(c.team, Math.random, duel);
    for (let i = 0; i < 12 && this.combatants.some(o => o.alive && o.renderPos.distanceTo(s.pos) < (duel ? 16 : 1.2)); i++)
      s = this.arena.pickSpawn(c.team, Math.random, duel);
    c._input = null;
    if (c.isLocal) c.setPilot(c.hero, this.settings.techs[c.hero]);
    c.body.team = c.team;
    c.body.placeAt(s.pos, s.up);
    c.renderPos.copy(c.body.pos);
    c.alive = true;
    c.health = TUNE.maxHealth;
    c.protectT = TUNE.spawnProtect;
    c.lastHitT = -99;
    c.lastAttacker = null;
    c.resetForSpawn();
    // Face an open lane, even when the nearest enemy is behind cover.
    c.body.gravity.team=c.team;
    let best=-Infinity;
    for(let i=-6;i<=6;i++){
      const dir=new THREE.Vector3(i*.15,0,c.team===1?-1:1).normalize();
      const range=this.arena.raycast(c.updateEye(),dir,22)?.t??22;
      const score=range-Math.abs(i)*.45-Math.abs(s.pos.x+dir.x*14)*.3;
      if(score>best){best=score;_v.copy(dir);}
    }
    c.fwd.copy(_v);
    c.look.copy(_v);
    c.updateEye();
    if (c.model) { c.model.revive(); c.model.setWeaponType(c.weaponType,c.skin??0); }
    c.brain?.reset();
    if (c.isLocal) {
      this.killcam.stop();
      this.recus?.clear();
      this.view.up.copy(s.up);
      this.view.fwd.copy(_v);
      this.view.pitch = -.085;
      this.view.renderPos.copy(c.body.pos);
      this.viewmodel.setSkin(c.weaponType, c.skin);
      this.viewmodel.setWeapon(c.weaponType);
      this.viewmodel.setGrapple('idle');
      this.ui.hud.death(null);
      this.audio.play('respawn');
    }
    this.fx.spawn(c.body.pos, s.up, c.color);
  }

  /* =============================================================== title */

  _enterTitle() {
    this.mode = 'title';
    this.matchState = null;
    this.paused = false;
    this.online = false;
    this._clearCombatants();
    this.projectiles.clear();
    this.atouts?.clear(); this.killcam?.clear();
    this.fx.clear();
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
    this._keepAlive(false);
    this.matchOpts = { ranked: !!opts.ranked && !opts.range, range:!!opts.range, mapIndex: opts.range?0:opts.mapIndex ?? 0, rule:opts.range?1:opts.rule??0, bots: opts.range?0:opts.rule===DUEL?1:9, difficulty: opts.difficulty ?? 1, hero:opts.hero??0, weapon: opts.weapon ?? DEFAULT_WEAPON };
    this._startMatchCore(this.matchOpts, { online: false });
  }

  _startMatchCore(opts, { online, localId = 'me', colorIndex = 0, spawnBots = true }) {
    this.mode = 'match';
    this.range=!!opts.range&&!online;
    this.hudRows=null;this.nextHud=0;
    this.marker=null;
    this.lastPing=-Infinity;
    this.online = online;
    this._left = [];
    this.paused = false;
    this._clearCombatants();
    const eco = this.settings.graphismes === 'leger' || (this.settings.graphismes === 'auto' && ((lireMachine(this.device)?.eco ?? ECO.on) || !!this.veutEco)), change = eco !== ECO.on && !URLP.has('quality') && !URLP.has('qa');
    if (change) { this._profil(eco); if (this.settings.graphismes === 'auto') garderMachine({ gpu: this.device, eco, finesse: .8 }); }
    this.veutEco = false;
    if (change || opts.mapIndex !== this.mapIndex || !this.arena) this._loadArena(opts.mapIndex);
    this.finesse.reset(); this.finesse.plancher = .5; this.finesse.plafond = 1; this.finesse.repos = 2;
    this.projectiles.clear();
    this.atouts?.clear(); this.killcam?.clear();
    this.fx.clear();
    this.teamColors = TEAM_COLORS[online ? this.net.match.tc : this.mapIndex % TEAM_COLORS.length];
    this.pvp=new PvP(opts.rule);
    this.arena.zone.visible=this.pvp.rule===2;
    this.arena.wells.length=0;
    this.arena.wet.clear();this.waves.clear();

    this.arena.setTeamColors(...this.teamColors);
    const team = online ? this.net.teamOf(localId) || 1 : 1;
    const color = this.teamColors[team - 1];
    this.local = this._makeCombatant({ id: localId, team, name: this.settings.name, kind: 'local', hero:opts.hero??0, variant:this.settings.techs[opts.hero??0], weaponType: opts.weapon ?? 7 });
    if (this.localRope) {
      this.localRope.dispose();
      this.localRope = new Rope(this.scene, color);
      this.local.rope = this.localRope;
    }
    this.viewmodel.setColor(color);
    this.viewmodel.setPilot(CREW[this.local.hero][1]);
    if (spawnBots) this._addBots(opts.bots, opts.difficulty);
    this._spawn(this.local);
    if(this.range)this._setupRange();
    this._warmShaders();
    this._primeActors();
    this.ui.hud.map.plan(this.arena); // carte dessinée ici, pas à la première image du match
    this.timeLeft = TUNE.matchTime;
    this.matchState = this.range?'playing':'countdown';
    this.countdown = 3.2;
    this._lastCount = 4;
    this._minuteWarned = false;
    this.killfeedFirstBlood = false;
    this.ui.setInGame(true);
    if(!this.range)this.ui.hud.primeCombat();
    this.ui.showScreen('none');
    this.ui.setTouchMode?.(this.input.isTouch);

    this.post.setViewmodelEnabled(true);
    this.input.enabled = true;
    const map = MAPS[this.mapIndex];
    if (this.audio.ready) this.audio.startMusic(map.music);
    this.audio.setTension?.(map.id === 'siphon' ? 0.4 : 0);
  }

  _scoreRows() {
    for (const c of this.combatants) c.bestStreak = Math.max(c.bestStreak || 0, c.streak || 0); // meilleure série, pour l'interface
    return this.combatants.map(c => ({
      hero:c.hero, bestStreak:c.bestStreak,
      name:c.name, team:c.team, color:c.color, paint:Math.max(0,c.kills-c.deaths), kills:c.kills, deaths:c.deaths,
      weapon:c.weaponType, alive:c.alive, isMe:c.isLocal
    }));
  }

  _setupRange(){
    this.rangeHits=0;
    const c=this.local;
    c.body.placeAt(new THREE.Vector3(-15,.55,43),c.body.up);
    c.renderPos.copy(c.body.pos);
    c.protectT=0;
    this.view.fwd.set(1,0,0);
    this.view.pitch=-.04;
    for(const [d,z,hero] of [[5,-2,0],[15,3,1],[30,0,4]]){
      const target=this._makeCombatant({id:'target'+d,name:d+' m',team:2,kind:'bot',hero});
      target.dummy=true;
      target.body.placeAt(new THREE.Vector3(-15+Math.sqrt(d*d-z*z),.55,43+z),target.body.up);
      target.renderPos.copy(target.body.pos);
      target.alive=true;target.health=TUNE.maxHealth;target.protectT=0;
      target.look.set(-1,0,0);target.fwd.copy(target.look);
      target.body.grounded=true;
    }
  }

  _mark(team,pos){
    const ally=this.combatants.filter(c=>c.isBot&&c.team===team&&c.alive&&!c.dummy)
      .sort((a,b)=>a.renderPos.distanceToSquared(pos)-b.renderPos.distanceToSquared(pos))[0];
    this.marker={team,pos:pos.clone(),until:this.time+4,responder:ally?.id};
    if(ally)ally.brain.next=0;
    if(team===this.local.team)this.ui.hud.map.ping(pos);
    if(team===this.local.team)this.ui.hud.toast('Signal • '+Math.round(this.local.renderPos.distanceTo(pos))+' m',900);
  }

  _checkWin(dt=0) {
    if(this.range)return;
    if(this.matchState!=='playing')return;
    const p=this.pvp;
    if(this.online&&!this.net.isHost){
      const remote=this.net.match;
      if(remote?.points){p.score=remote.points.slice();p.zone=remote.zone;}
    }else{
      p.update(this.combatants,dt);
      const winner=p.winner();
      if(winner!==null && this.combatants.some(c=>c.team===1)&&this.combatants.some(c=>c.team===2)){
        const score=p.score.map(Math.floor);
        this.net?.endMatch(winner,score);
        this._endMatch(winner,score);
        return;
      }
    }
    if(p.rule===2)this.arena.zoneColor.color.set(p.zone===3?0xffbe41:this.teamColors[p.zone-1]??0xffffff);
  }

  _endMatch(winnerTeam, percent) {
    if (this.settings.graphismes === 'auto' && !URLP.has('qa') && this.finesse.ms) garderMachine({ gpu: this.device, eco: ECO.on || !!this.veutEco, finesse: this.finesse.valeur });
    if (this.matchState === 'results') return;
    this.matchState = 'results';
    const me = this.local;
    const rang = me && this.matchOpts.ranked && !this.online ? compter({ gagne: winnerTeam === me.team, nul: !winnerTeam, kills: me.kills }) : null;
    this.lastReward = me ? awardMatch(this.skins, { type: me.weaponType, kills: me.kills, won: winnerTeam === me.team }) : null;
    this.input.releaseLock();
    this.ui.hud.death(null);
    this.ui.setInGame(false);
    this.audio.play('matchEnd');
    this.ui.showResults({winnerTeam, percent, myTeam:this.local.team, teamColors:this.teamColors,
      rule:this.pvp.rule,mapName:MAPS[this.mapIndex].name, rows:this._scoreRows(), online:this.online, isHost:this.net?.isHost, reward:this.lastReward, rang});
    this.ui.setSkins?.((t) => skinInfo(this.skins, t));
    this.ui.showScreen('results');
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

  /** Le tireur décide de ses touches : ce qu'il voit toucher blesse, même si la victime a déjà bougé sur son écran. */
  _tireurIci(id) {
    if (!this.online || !id) return true;
    const c = id === this.local?.id ? this.local : this.combatants.find((x) => x.id === id);
    return !!c && this.canDamage(c);
  }

  /** Touche confirmée : appliquée ici si la victime vit sur cette machine, sinon envoyée à la sienne. */
  _touche(ownerId, c, damage, weapon, dir) {
    if (!this.canDamage(c)) { this.net?.reportHit?.(ownerId, c.id, weapon, damage, dir); return; }
    this._applyDamage(c, damage, ownerId, weapon, dir);
  }

  /** Méduse : paralysé une seconde, puis à l'abri d'une nouvelle décharge le temps du répit. */
  _electrocute(c, weapon) {
    const shock = WEAPONS[weapon]?.shock;
    if (!shock || !c.alive || c.protectT > 0 || c.dummy || this.time < (c.shockSafe ?? -9)) return;
    c.shockT = shock.time; c.shockW = weapon; c.shockSafe = this.time + shock.time + shock.rest;
    this.audio.play('electrise', c.isLocal ? {} : { position: c.renderPos });
    if (c.isRemote) return;
    c.body.interrompre(); c.body.releaseGrapple();
    if (c.isLocal) { this.trauma = Math.min(1, this.trauma + .5); this.ui.hud.toast('Paralysé !', 900); }
  }

  /** Bouscule un adversaire simulé ici. Atlas ne bouge pas : c'est son passif. */
  pousse(o, dir, force, haut) {
    if (o.isRemote || o.dummy || !o.alive || o.protectT > 0) return;
    if (o.hero === 2) { this.fx.passive(2, o.renderPos, dir); return; }
    o.body.interrompre();
    o.body.releaseGrapple();
    o.body.impulse(_v.set(dir.x * force, haut, dir.z * force));
  }

  netRemoteHit(ownerId, victimId, weapon, damage, dir, atout = false) {
    const c = this.combatants.find((x) => x.id === victimId), owner = this.combatants.find((x) => x.id === ownerId);
    if (!c || !c.alive || !this.canDamage(c) || !owner || owner.team === c.team || this.matchState === 'results') return;
    if (!atout) this._electrocute(c, weapon);
    c.model?.hit();
    this._touche(ownerId, c, damage, weapon, dir);
  }

  onProjectileHit(p, c, damage, dir) {
    if (!c.alive) return;
    const ici = this._tireurIci(p.owner);
    if (c.protectT > 0) { if (p.owner === this.local?.id) this.ui.hud.toast('Il vient de réapparaître : protégé', 700); return; }
    c.model?.hit();
    if (dir) c.lastHitDir.copy(dir);
    if (this.local && p.owner === this.local.id && c !== this.local) {
      this.ui.hud.damageNumber(damage, p.head, c.shieldT > 0); // le chiffre affiché est celui que la cible perd
      this.ui.hud.hitmarker(false, p.head);
      this.audio.play('hitmarker', p.head ? { pitch: 1.35, volume: 1.1 } : undefined);
    }
    if (ici) this._touche(p.owner, c, damage, p.weapon, dir);
    if (!p.atout) this._electrocute(c, p.weapon);
  }

  /** Arcs électriques autour d'un poulpe paralysé. */
  _shock(c, dt) {
    if (!(c.shockT > 0)) return;
    const s = WEAPONS[c.shockW].shock;
    c.shockT -= dt;
    if (c.alive) electrise(this.fx, c, dt, Math.max(0, c.shockT) / s.time);
  }

  onExplosion(p, pos, radius, damage, knock, selfScale) {
    let hitSomeone = false;
    for (const c of this.combatants) {
      if (!c.alive || c.team === p.team) continue;
      const d = c.renderPos.distanceTo(pos);
      if (d > radius + c.body.radius) continue;
      let k = clamp(1 - Math.max(0, d - c.body.radius) / radius, 0.2, 1);
      if (!this.arena.lineOfSight(pos, c.renderPos)) k *= 0.4;
      const self = c.id === p.owner;
      const dmg = damage * k * (self ? selfScale : 1);
      if (!self && c.protectT<=0) hitSomeone = true;
      if (c.isLocal || (c.isBot && this.canDamage(c))) {
        _v.subVectors(c.renderPos, pos);
        if (_v.lengthSq() < 1e-4) _v.copy(c.body.up);
        _v.normalize().addScaledVector(c.body.up, 0.35).normalize();
        c.body.impulse(_v.multiplyScalar(knock * k));
      }
      if(c.protectT>0)continue;
      c.model?.hit();
      if (this._tireurIci(p.owner)) this._touche(p.owner, c, dmg, p.weapon, _w.subVectors(c.renderPos, pos).normalize());
    }
    if (hitSomeone && this.local && p.owner === this.local.id) {
      this.ui.hud.hitmarker(false);
      this.audio.play('hitmarker');
    }
    const near = this.local ? this.local.renderPos.distanceTo(pos) : 99;
    this.trauma = Math.min(1, this.trauma + clamp(1 - near / (radius * 4), 0, 1) * 0.6);
    this.audio.play('explosion', { position: pos, intensity: 0.7 });
  }

  _applyDamage(c, amount, attackerId, weapon, dir) {
    if (!c.alive || amount <= 0) return;
    if (c.protectT > 0) return;
    if (c.isLocal && FLAGS.invincible) return;
    c.lastHitT = this.time;
    if (c.shield > 0) { // la bulle encaisse d'abord, au point près
      const pris = Math.min(c.shield, amount);
      c.shield -= pris; amount -= pris;
      if (c.shield <= 0) this.atouts.brise(c, true); else if (c.isLocal) this.audio.play('impact-decor');
      if (amount <= 0) return;
    }
    c.health -= amount;
    if (c.isLocal && attackerId) { const r = (this.recus ??= new Map()).get(attackerId) || { n: 0, total: 0 }; r.n++; r.total += amount; this.recus.set(attackerId, r); }
    if (dir) c.lastHitDir.copy(dir);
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
    if(victim.dummy){
      victim.alive=false;victim.model.root.visible=false;victim.respawnT=.7;
      this.ui.hud.hitmarker(true);
      this.rangeHits=(this.rangeHits||0)+1;
      return;
    }
    victim.alive = false;
    victim.health = 0;
    victim.deaths++;
    victim.streak = 0;
    victim.respawnT = TUNE.respawnTime;
    victim.body.interrompre();
    victim.shield = victim.shieldT = victim.shockT = 0;
    victim.body.releaseGrapple();
    victim.body.grapple.state = 'idle';
    // credit a recent attacker for void / black-hole deaths
    if ((!killerId || killerId === victim.id) && weapon < 0 && victim.lastAttacker && this.time - victim.lastHitT < 6) {
      killerId = victim.lastAttacker;
    }
    if (killerId === victim.id) killerId = null;
    const killer = killerId ? this.combatants.find((c) => c.id === killerId) : null;
    this._deathFx(victim, killer);
    if (killer && (killer.isLocal || killer.isBot)) this._creditKill(killer, victim);
    if (this.online && this.net && (victim.isLocal || victim.isBot)) this.net.reportDeath(victim.id, killerId, weapon);
    this._feed(killer, victim, weapon, killerId);
    if (victim.isLocal) {
      this.deathInfo = {
        killerName: killer ? killer.name : null,
        killerColor: killer ? killer.color : '#ffffff',
        weaponName: weaponLabel(weapon),
        killer,
        hero: killer?.hero ?? 0, reste: killer ? Math.max(1, Math.ceil(killer.health)) : 0,
        recu: killer ? this.recus?.get(killer.id) : null,
      };
      this.recus?.clear();
      this.killcam.lance(victim, killer);
      this.spectate.pos.copy(this.camera.position);
      this.audio.play('death');
    }
    this._checkWin();
  }

  _creditKill(killer, victim) {
    const badge = addKill(killer);
    if (killer.hero === 4) { killer.pressure = Math.min(1, killer.pressure + .35); this.fx.passive(4, killer.isLocal ? killer.body.pos : killer.renderPos); }
    if (!killer.isLocal) return;
    const hud = this.ui.hud;
    hud.hitmarker(true);
    this.audio.play('kill');
    if (victim) hud.confirmKill?.(victim.name, victim.color, victim.hero, killer.weaponType);
    if (badge) {
      if (hud.streak) hud.streak(killer.streak, badge);
      else hud.toast(badge + ' • ' + killer.streak + ' éliminations');
      this.audio.play('streak' + killer.streak);
    }
    const unlocked = reward(killer.weaponType);
    if (unlocked) hud.toast(unlocked, 2600);
  }

  _feed(killer, victim, weapon, killerId) {
    if (!this.killfeedFirstBlood && killer) {
      this.killfeedFirstBlood = true;
      if (killer.isLocal) this.ui.hud.toast('Première élimination !');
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

  _deathFx(c, killer = null) {
    const p = c.renderPos;
    c.splatBy = killer?.color ?? null;
    this.fx.encre.etoile(p, 1);
    if (!(c.model && 'onBurst' in c.model) || !c.model.root.visible) this._splat(c); // hors champ, le modèle ne s'anime pas
    c.koStyle = this.styleKo(killer);
    if (this.killcam.actif) this._splat(c); // la revue tient les modèles
    else c.model?.die(c.lastHitDir);
    if (killer?.isLocal) { this.trauma = Math.min(1, this.trauma + .22); this.fovKick = Math.max(this.fovKick, 3); }
    this.audio.play('ko', c.isLocal ? {} : { position: p });
  }

  /** Chaque arme a son élimination (fx/eliminations.js). */
  styleKo(killer) { return killer ? KO_STYLE[killer.weaponType] ?? 0 : 0; }

  /** Éclaboussure d'élimination : couleur du tueur, flaque à son équipe, une seule fois par mort. */
  _splat(c) {
    if (c.splatAt === c.deaths) return;
    c.splatAt = c.deaths;
    const p = c.renderPos, floor = this.arena.raycast(p, _u.set(0, -1, 0), 12);
    this.fx.ko(p, c.body.up, c.color, c.splatBy ?? c.color, c.lastHitDir, floor ? floor.point.y : p.y - .55, c.koStyle ?? 0);
  }

  /* ============================================================ weapons */

  _aimPoint(eye, look, self, maxDist = 300) {
    let t = maxDist;
    let target = null;
    const hit = this.arena.raycast(eye, look, maxDist, false);
    if (hit) t = hit.t;
    for (const o of this.combatants) {
      if (o === self || !o.alive) continue;
      const h = touche(o, eye, _heroPos.copy(eye).addScaledVector(look, maxDist), .03, this.time), tt = h ? h.t * maxDist : Infinity; // le viseur s'allume exactement sur le poulpe
      if (tt < t) { t = tt; target = o; }
    }
    return { t, target };
  }

  _shoot(c, index, charge = 0) {
    if (!MAIN_WEAPONS.includes(index)) return;
    const w = WEAPONS[index];
    const cost = pressureCost(w, charge);
    if (c.pressure + 1e-8 < cost) {
      if (c.isLocal && this.time - (c.emptyAt ?? -1) > .5) {
        c.emptyAt = this.time;
        this.audio.play('pressureEmpty');
      }
      return;
    }
    c.pressure = Math.max(0, c.pressure - cost);
    c.pressureT = TUNE.pressureDelay;
    c.fireCd = w.interval || 0.4;
    const right = _r.crossVectors(c.look, c.body.up).normalize();
    const vel = c.look.clone();
    if (w.spread) {
      vel.addScaledVector(right, (Math.random() - .5) * w.spread)
         .addScaledVector(c.body.up, (Math.random() - .5) * w.spread);
    }
    vel.normalize().multiplyScalar(w.speed);
    c.protectT = 0; // tirer met fin à la protection de réapparition
    this._launch(c, index, c.eye, vel, charge);
    this.net?.reportShot(c.id, index, c.eye, vel, charge);
    if (c.isLocal) {
      this.viewmodel.fire();
      this.view.recoil += w.recoil || .02;
    }
  }

  _launch(c, weapon, pos, vel, charge) {
    if (!MAIN_WEAPONS.includes(weapon)) return;
    this.killcam.tir(c, weapon, pos, vel, charge);
    this.projectiles.launch(c, weapon, pos, vel, charge);
    c.model?.fire(weapon);
  }

  _weapons(c, input, edge, h) {
    if (!MAIN_WEAPONS.includes(c.weaponType)) c.weaponType = DEFAULT_WEAPON; // arme inconnue : on revient au Requin au lieu de figer la partie
    const w = WEAPONS[c.weaponType];
    c.fireCd -= h;
    let held = input.fireHeld || (edge && input.firePressed);
    const b = c.body;
    if (held && c.move.id === 'ventouses') { b.mover.cancel(); c.drawT = .12; } // le tir décroche d'abord
    // sous l'eau ou dans un tunnel, on émerge avant de tirer
    if (c.move.id === 'tunnel' || c.move.id === 'portail' || (c.move.id === 'roulade' && c.move.t < .75)) c.drawT = .1;
    c.drawT = Math.max(0, (c.drawT || 0) - h);
    if (c.drawT > 0) { held = false; }
    // détente tenue = on tire encore : sinon les armes lentes se rechargeraient entre deux coups
    if (held && c.pressure >= pressureCost(w)) c.pressureT = Math.max(c.pressureT, TUNE.pressureDelay);
    if (w.kind === 'rafale') this._rafale(c, w, held, h);
    else if (w.kind === 'melee') { // un clic suffit, il attend la fin du geste précédent
      if ((edge && input.firePressed) || held) c.strikeT = .3;
      c.strikeT = Math.max(0, (c.strikeT || 0) - h);
      if (c.strikeT > 0 && c.fireCd <= 0 && c.drawT <= 0) { c.strikeT = 0; this._shoot(c, c.weaponType); }
    } else if (c.fireCd <= 0) {
      if (w.chargeTime) {
        if (held) c.charge = clamp(c.charge + h / w.chargeTime, 0, clamp((c.pressure - pressureCost(w)) / w.chargeCost, 0, 1));
        else if (c.charge > 0) {
          this._shoot(c, c.weaponType, c.charge);
          c.charge = 0;
        }
      } else if (held) this._shoot(c, c.weaponType);
    }
    c.charging = !!w.chargeTime && c.charge > 0 && !c.rafaleN;
    if (b.surf && b.under === c.team && c.pressureT <= 0) c.pressure = Math.min(1, c.pressure + h * (TUNE.surfRefill - 1) / TUNE.pressureFill); // il se remplit en glissant sur son eau
    if (refillPressure(c, h) && c.isLocal) this.audio.play('pressureFull');
  }

  /** Orque Turbo : tant qu'on tient, le tuyau boit ; quand on lâche, toute la réserve bue part d'un trait. */
  _rafale(c, w, held, h) {
    const b = c.body;
    if (c.rafaleN > 0) {
      while (c.fireCd <= 0 && c.rafaleN > 0 && c.drawT <= 0) {
        const retard = c.fireCd;
        this._shoot(c, c.weaponType);
        c.fireCd = retard + (--c.rafaleN ? w.interval : w.repos);
      }
      c.charge = c.rafaleN / w.balles;
    } else if (held && c.fireCd <= 0) {
      const eau = b.under === c.team && b.grounded;
      let d = Math.min(1 - c.charge, h / (eau ? w.chargeTime : w.chargeTime * w.sec));
      if (!eau && d > 0) { d = Math.min(d, c.pressure / w.chargeCost); c.pressure = Math.max(0, c.pressure - d * w.chargeCost); }
      const plein = c.charge < 1;
      c.charge = Math.min(1, c.charge + d);
      if (plein && c.charge >= 1 && c.isLocal) this.audio.play('chargeFull');
    } else if (c.charge > 0) {
      c.rafaleN = Math.round(c.charge * w.balles);
      if (c.rafaleN) c.fireCd = w.elan; else c.charge = 0;
    }
  }

  /** Joue `name`, ou `fallback` tant que le moteur audio ne connaît pas ce son. */
  _sound(name, fallback, opts) {
    this.audio.play(this.audio.has && !this.audio.has(name) ? fallback : name, opts);
  }

  /** Départ ou changement de phase d'une technique, pour tout le monde : effets, vague, souffle, flaque. */
  _moveFx(c, id, phase, vu = null) {
    const pos = c.renderPos;
    if (ATOUT_IDS.has(id)) {
      if (id === 'gorgee' && !phase && !c.isRemote) { c.rafaleN = WEAPONS[15].balles; c.charge = 1; c.fireCd = .24; }
      if (!phase && !c.isRemote && this.online) { // envoyé comme un tir : un geste d'un quart de seconde ne se perd pas entre deux instantanés
        const d = c.move.dir;
        if (id === 'portail') _w.subVectors(c.body.grapple.point, c.body.pos); else _w.copy(d).multiplyScalar(100);
        this.net?.reportShot(c.id, c.weaponType, c.body.pos, _w, -100 - techNumber(id));
      }
      this.atouts.joue(c, id, phase, vu);
      this._sound('move-' + id, 'inkLaunch', c.isLocal ? { volume: .85 } : { position: pos, volume: .55 });
      if (c.isLocal) { this.fovKick = Math.max(this.fovKick, id === 'ruee' ? 10 : 3); if (id === 'ruee') this.trauma = Math.min(1, this.trauma + .12); }
      return;
    }
    if (this.fx.move) this.fx.move(id, phase, pos, c.move.dir, c.color, c.isRemote ? c.renderPos : c.body.pos, this.arena.raycast(pos, _u.set(0, -1, 0), 14)?.point.y, id === 'tunnel' ? c.body.grapple.point : null, c);
    else this.fx.bubblesAt(pos, c.body.up, 6, .6);
    this._sound('move-' + id, 'inkLaunch', c.isLocal ? { volume: .8 } : { position: pos, volume: .5 });
    if (c.isLocal) this.fovKick = 3;
    if (c.hero === 0 && !c.isLocal) this.fx.passive(0, pos); // jamais devant son propre viseur
    const def = techById(id);
    if (id === 'tornade') this._blast(c, def.radius, def.push);
    else if (id === 'vague') this.waves.launch(c.team, c.body.pos, c.move.dir, def, c);
    else if (id === 'tunnel' && !phase && !c.isLocal) this.fx.exit(c.body.grapple.point, c.color);
    else if (id === 'meteore' && phase === 1) {
      const p = _heroPos.copy(c.body.pos); p.y -= .55;
      this.arena.wet.stamp(c.team, p, _u.set(0, 1, 0), def.puddle);
      this._blast(c, def.radius, def.push);
      if (!c.isLocal) this.fx.land(c.body.pos, c.body.up, 1);
      if (this.local) this.trauma = Math.min(1, this.trauma + clamp(1 - this.local.renderPos.distanceTo(p) / 14, 0, 1) * .5);
    }
  }

  /** Souffle d'eau : écarte une fois les adversaires proches, sans dégât. Chacun pousse les corps qu'il simule. */
  _blast(c, radius, push) {
    const from = c.isRemote ? c.renderPos : c.body.pos;
    for (const o of this.combatants) {
      if (!o.alive || o.team === c.team || o.isRemote || o.dummy || o.protectT > 0) continue;
      const d = o.body.pos.distanceTo(from);
      if (d > radius + o.body.radius || !this.arena.lineOfSight(from, o.body.pos)) continue;
      _v.subVectors(o.body.pos, from).setY(0);
      if (_v.lengthSq() < 1e-4) _v.copy(c.fwd);
      _v.normalize();
      if (o.hero !== 2) o.body.vel.set(0, 0, 0);
      this.pousse(o, _w.copy(_v), push, 6);
    }
  }

  /** Eau laissée par un tir : `r` en mètres. */
  wetHit(team, p, n, r) { this.arena.wet.stamp(team, p, n, r); }

  /** Effets continus des pilotes : sillage du mouvement Maj, soin de Perle. */
  _heroFx(dt) {
    this.fx.crests(this.arena.waves, (team) => this.teamColors[team - 1], dt);
    for (const c of this.combatants) {
      if (!c.alive || c.dummy) continue;
      const pos = _heroPos.copy(c.isLocal || c.isBot ? c.body.pos : c.renderPos);
      if (c.isLocal) pos.addScaledVector(c.body.up, -.2);
      if (c.move.id && !this.killcam.actif) this.fx.wake(c, c.move.id, c.hero, pos);
      if (!this.killcam.actif) this.fx.glide(c, pos, dt, this.arena);
      this._shock(c, dt);
      if (c.hero === 1 && c.health < TUNE.maxHealth - 1 && c.health > (c.healSeen ?? 999) && (c.healT = (c.healT || 0) - dt) <= 0) { c.healT = .16; this.fx.passive(1, pos); }
      c.healSeen = c.health;
    }
  }

  /** Conséquences du pas physique : sons, effets, élimination par le vide. */
  _bodyEvents(c) {
    const b = c.body;
    for (const e of b.events) {
      switch (e.type) {
        case 'void': case 'blackhole':
          if (c.alive) this._kill(c, null, e.type === 'void' ? -1 : -2);
          break;
        case 'move':
          this._moveFx(c, e.id, e.phase);
          break;
        case 'moveReady':
          if (c.isLocal) this.audio.play('moveReady');
          break;
        case 'land':
          if (c.isLocal) {
            this._landImpact = e.impact;
            this.view.dipV -= Math.min(1.2, e.impact * .06);
          }
          if (e.airT > .25 && c.move.id !== 'meteore') this.fx.land?.(b.pos, b.up, clamp(e.impact / 16, .2, 1));
          if (c.isLocal) this.audio.play('land');
          break;
        case 'airJump':
          if (c.isLocal) this.audio.play('inkLaunch');
          if (c.hero === 3) this.fx.passive(3, b.pos);
          break;
        case 'wallJump': {
          const mur = b.pos.clone().addScaledVector(e.n, -.55);
          this.fx.impact(mur, e.n, c.color, 5);
          this.fx.encre.anneau(mur, .2, 1.1, .3, BLANC, e.n);
          this._sound('jump', 'inkLaunch', c.isLocal ? undefined : { position: b.pos, volume: .5 });
          if (c.isLocal) { this.fovKick = 5; this.view.murRoll = Math.sign(e.n.x * -c.look.z + e.n.z * c.look.x) || 1; }
          break;
        }
        case 'bigJump':
          this.fx.move('rebond', 1, b.pos, _u.set(0, 1, 0), c.color);
          this._sound('launch', 'jump', c.isLocal ? undefined : { position: b.pos, volume: .5 });
          if (c.isLocal) this.fovKick = 8;
          break;
        case 'moveDenied':
          if (c.isLocal && this.time - (this.deniedAt ?? -9) > .6) {
            this.deniedAt = this.time;
            this.audio.play('pressureEmpty');
            if (e.why) this.ui.hud.toast(e.why, 1500);
          }
          break;
        case 'moveEnd': break;
        default:
          if (c.isLocal) this.audio.play(e.type);
      }
    }
    b.events.length = 0;
  }

  _simStep(h, inp, first) {
    this.arena.update(this.time, h);
    this.arena.wet.update(this.time);
    this.waves.corps = this.combatants;
    this.waves.update(h);
    this.atouts.update(h);
    const pin=this.arena.pin;
    pin.visible=this.marker?.until>this.time&&this.marker.team===this.local.team;
    if(pin.visible){
      pin.position.copy(this.marker.pos);pin.position.y+=1.3+.11*Math.sin(this.time*7);
      pin.rotation.y=this.time*2;
    }
    if (this.matchState !== 'playing') return;
    for (const c of this.combatants) {
      if(c.dummy){
        if(!c.alive&&(c.respawnT-=h)<=0){c.alive=true;c.health=TUNE.maxHealth;c.model.revive()}
        continue;
      }
      if (c.isRemote) c.protectT = Math.max(0, c.protectT - h);
      if (c.isRemote || (c.isBot && FLAGS.freezeBots)) continue;
      if (!c.alive) {
        if (!out(c,this.pvp.rule) && (c.respawnT -= h) <= 0) this._spawn(c);
        continue;
      }
      c.protectT = Math.max(0, c.protectT - h);
      const b = c.body;
      const edge = c.isLocal ? first : (this.stepIndex+c.botIndex) % 4 === 0 || !c._input;
      if (c.isBot && edge) c._input = c.brain.think(h * 4);
      const input = c.isLocal ? inp : c._input;
      if (c.isBot) {
        c.look.copy(input.look);
        c.fwd.copy(input.fwd);
      }
      const step = this._stepInput ??= {};
      step.fwd = c.fwd;
      step.look = c.look;
      step.eye = c.updateEye();
      step.moveX = input.moveX;
      step.moveY = input.moveY;
      step.jumpHeld = input.jumpHeld;
      step.techHeld = input.techHeld;
      step.surfHeld = input.surfHeld;
      step.encrePressed = edge && input.encrePressed;
      step.fireHeld = (!!(input.fireHeld || c.charging) && c.pressure >= .04) || c.strikeT > 0 || !!c.swing || c.rafaleN > 0;
      step.grappleHeld = input.grappleHeld;
      step.jumpPressed = edge && input.jumpPressed;
      step.techPressed = edge && input.techPressed;
      step.grapplePressed = edge && input.grapplePressed;
      step.atoutPressed = edge && input.atoutPressed;
      step.atoutHeld = input.atoutHeld;
      step.speedMul = c.weaponType === 15 ? (c.charging ? .72 : c.rafaleN ? .8 : 1) : c.charging || (c.isLocal && this.scope > .5) ? .55 : 1;
      if (WEAPONS[c.weaponType].pace) step.speedMul *= WEAPONS[c.weaponType].pace; // le marteau court plus vite : il doit arriver au contact
      if (c.shockT > 0) { // paralysé : il vise et tire encore, mais ne bouge presque plus
        step.speedMul *= WEAPONS[c.shockW].shock.slow;
        step.jumpPressed = step.jumpHeld = step.techPressed = step.atoutPressed = step.grapplePressed = step.surfHeld = step.encrePressed = false;
        const k = Math.exp(-9 * h); b.vel.x *= k; b.vel.z *= k;
      }
      b.step(step, this.arena, h);
      c.renderPos.copy(b.pos);
      c.updateEye();
      this._bodyEvents(c);
      if (!c.alive) continue;
      const pad = b.grounded && this.arena.padAt(b.pos);
      if (pad && !b.padLock) {
        b.padLock=true;
        this.arena.padLaunchVelocity(pad, b.vel);
        b.interrompre();
        b.grounded = false;
        b.launched = true;
        if (c.isLocal) {this.fovKick=10;this.audio.play('launch');}
      }
      if(b.grounded && !pad)b.padLock=false;
      if (this.time - c.lastHitT > TUNE.regenDelay)
        c.health = Math.min(TUNE.maxHealth, c.health + h * TUNE.regenRate * (c.hero === 1 ? 2 : 1));
      if (b.grounded && this.arena.inSpring?.(b.pos)) {
        c.pressure = Math.min(1, c.pressure + h * .9);
        if (c.isLocal && !c.refilling) this.ui.hud.toast('Source • Pression immédiate', 950);
        c.refilling = true;
      } else c.refilling = false;
      this._weapons(c, input, edge, h);
    }
    this.stepIndex++;
  }

  _frame(now) {
    const elapsedSeconds=Math.max(0,(now-this.last)/1000);
    // en ligne, une machine lente doit rester à l'heure des autres
    const rawDt = Math.min(this.online ? .1 : .05,elapsedSeconds);
    this.last = now;
    this.lastFrameAt = performance.now();
    this.realTime += rawDt;
    const dt = rawDt * TUNE.timeScale;
    // fps
    this._fpsAcc += elapsedSeconds; this._fpsN++;
    if (this._fpsAcc > 0.5) { this.fps = this._fpsN / this._fpsAcc; this._fpsAcc = 0; this._fpsN = 0; }

    let inp = this.input.read(rawDt);
    // Keep short taps until a fixed physics step consumes them on high-refresh screens.
    for (const key of this.pendingEdges || []) inp[key] = true;
    this.pendingEdges = [];
    if (this.qaInput) inp = { ...inp, ...this.qaInput };
    this._globalInput(inp);

    // Menus are opaque DOM artwork. Keep audio and the lobby active without a 3D pass.
    if (this.mode !== 'match' || this.paused || this.matchState === 'results') {
      this._updateNet(rawDt);
      this.audio.update?.(rawDt);
      return;
    }
    if(this.matchState==="playing")this._adaptResolution(rawDt);
    // mouse look before the simulation so shots follow the crosshair
    if (this.mode === 'match') this._scope(inp, dt);
    if (this.mode === 'match' && this.local?.alive && !this.paused) this._applyLook(inp, dt);

    this._advance(dt, rawDt, inp, 12);

    GLOBAL_UNIFORMS.uTime.value = this.realTime;
    this._heroFx(dt);
    this.fx.update(dt);

    this._updateCamera(dt, inp);
    this._updateModels(dt);
    this._updateViewmodel(dt, inp);
    // Match DOM refresh to the 120 Hz simulation, leaving the camera and
    // animated weapon free to render at the full display refresh rate.
    if(!this.nextHud||this.realTime>=this.nextHud||inp.firePressed){
      this._updateHud(inp);
      this.ui.hud.map.montre(!this.range);
      if (this.mode === 'match' && !this.range) this.ui.hud.map.tick(this);
      this.nextHud=this.realTime+1/120-.0002;
    }
    uploadWet(this.renderer, this.arena.wet);
    this.env.update(this.camera);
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
    u.uDead.value = this.mode === 'match' && this.local && !this.local.alive && !this.killcam.actif ? 1 : 0;
    this.post.render(dt);
  }

  /** Simulation, horloge du match et réseau : tout ce qui ne dépend pas de l'affichage. */
  _advance(dt, rawDt, inp, maxSteps) {
    this.acc += dt;
    let first = true;
    let n = 0;
    while (this.acc >= STEP && n < maxSteps) {
      this.acc -= STEP;
      this._simStep(STEP, inp, first);
      first = false;
      this.time += STEP;
      n++;
    }
    if (!n && this.matchState === 'playing') {
      this.pendingEdges = ['techPressed','atoutPressed','encrePressed','jumpPressed','firePressed','grapplePressed'].filter(k => inp[k]);
    }
    if (n >= maxSteps) this.acc = 0;
    this.alpha = this.acc / STEP;
    cadence(this.alpha);
    this.projectiles.update(dt);
    this.killcam.note(dt);
    this.killcam.update(dt);
    this.projectiles.cache = this.atouts.cache = this.killcam.actif;
    this._matchClock(dt);
    this._updateNet(rawDt);
  }

  _updateNet(dt) {
    if (!this.net) return;
    try { this.net.update(dt); this._syncTeam(); this._balanceBots(); } catch (e) { this.errors.push('net: ' + e.message); }
  }

  /**
   * Onglet caché : le navigateur n'appelle plus _frame. En ligne, un minuteur de worker prend le
   * relais sans rendu, sinon l'hôte figerait le match de tous et un invité disparaîtrait.
   */
  _keepAlive(on) {
    if (on && !this.keepAlive) this.keepAlive = every(() => this._hiddenTick(), HIDDEN_TICK);
    else if (!on && this.keepAlive) { cancel(this.keepAlive); this.keepAlive = 0; }
  }

  _hiddenTick() {
    const now = performance.now();
    if (!this.net || now - this.lastFrameAt < (document.hidden ? HIDDEN_AFTER : STALLED_AFTER)) return;
    const dt = clamp((now - this.last) / 1000, 0, .25);
    this.last = now;
    this.realTime += dt;
    if (this.mode !== 'match' || this.matchState === 'results') return this._updateNet(dt);
    this._advance(dt, dt, IDLE_INPUT, 30);
    this.fx.update(dt);
  }

  _focusPoint() {
    if (this.mode === 'match' && this.local) return this.local.renderPos;
    return this.spectate.look;
  }

  _globalInput(inp) {
    // The UI already used this Escape to resume: don't let the same press reopen the pause.
    const resumedByUi = this._resumedByUi;
    this._resumedByUi = false;
    if (this.mode !== 'match') return;
    if(inp.pingPressed&&this.local?.alive&&!this.paused&&this.time-this.lastPing>.9){
      const c=this.local;
      const {t}=this._aimPoint(c.eye,c.look,c,55);
      const point=c.eye.clone().addScaledVector(c.look,t);
      this.lastPing=this.time;
      this._mark(c.team,point);
      this.net?.reportShot(c.id,c.weaponType,point,c.look,-2);
    }
    if (inp.pausePressed && !resumedByUi && this.matchState !== 'results') {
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
    if (this.mode !== 'match'||this.range) return;
    if (this.matchState === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown - 0.2);
      if (n !== this._lastCount && n >= 0) {
        this._lastCount = n;
        if (n > 0) { this.ui.hud.bigMessage?.(String(n), '', 800); this.audio.play('countdown'); }
        else { this.ui.hud.bigMessage?.(RULES[this.pvp.rule],GOALS[this.pvp.rule],2100); this.audio.play('matchStart'); }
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
    this._checkWin(dt);
  }

  /** Lunette de l'Espadon : clic droit (ou tir tenu au doigt). `c.scope` va de 0 à 1 en un dixième de seconde. */
  _scope(inp, dt) {
    const c = this.local, on = c?.alive && WEAPONS[c.weaponType]?.scope && !this.paused && !c.move.id;
    this.input.scoped = !!(c && WEAPONS[c.weaponType]?.scope);
    const want = on && (inp.aimHeld || (this.input.isTouch && c.charge > .15)) ? 1 : 0;
    this.vise = !!want;
    this.scope = clamp((this.scope || 0) + clamp(want - (this.scope || 0), -dt / .12, dt / .12), 0, 1);
    this.ui.hud.scope(this.scope > .55);
  }

  /**
   * Radians par point de souris. Ne dépend que des réglages : ni la vitesse, ni un dash, ni le champ de vision du
   * moment n'y touchent. Dans la lunette, un seul autre facteur, fixe : le même geste parcourt la même distance à l'écran.
   */
  sensibilite() {
    const s = this.settings, base = s.sensitivity * .0022;
    if (!this.vise) return base;
    const t = (deg) => Math.tan(deg * Math.PI / 360);
    return base * (s.scopeSens ?? 1) * t(s.fov * WEAPONS[2].scope) / t(s.fov);
  }

  _applyLook(inp, dt) {
    const v = this.view;
    const c = this.local;
    const sens = this.sensibilite();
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
    if (this.killcam.actif) {
      for (const c of this.combatants) { c.animDt = 0; if (c.rope) c.rope.update(dt, c.renderPos, c.body.grapple.point, 'idle', c.body.up); if (c.model) c.model.root.visible = false; }
      this.killcam.pose(dt);
      return;
    }
    const alpha = this.alpha;
    this.camera.updateMatrixWorld();
    this.frustum ??= new THREE.Frustum();
    this.clipMatrix ??= new THREE.Matrix4();
    this.actorBounds ??= new THREE.Sphere(new THREE.Vector3(), 2.8);
    this.frustum.setFromProjectionMatrix(this.clipMatrix.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse));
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
          if (g.state !== 'idle') c.model?.ropeOrigin?.(_v, g.point);
          c.rope.update(dt, _v, g.point, c.alive ? g.state : 'idle', c.body.up);
        }
      }
      if (!c.model) continue;
      if (!c.alive) {
        if (c.model.deathT >= 0) c.model.update(dt, c.renderPos, c.body.up, c.look, { grounded: false, speed: 0, ground: null, vel: c.body.vel, move: c.move });
        else c.model.root.visible = false;
        continue;
      }

      // interpolate simulated bodies between fixed steps
      if (c.isBot) _v.lerpVectors(c.body.prevPos, c.body.pos, alpha);
      else _v.copy(c.renderPos);
      this.actorBounds.center.copy(_v);
      const visible=this.frustum.intersectsSphere(this.actorBounds);
      const distance=this.camera.position.distanceTo(_v);
      c.model.root.visible=visible;
      c.animDt=(c.animDt||0)+dt;
      if(!c.model.root.visible)continue;
      if(c.animDt < (distance>28 ? 1/24 : distance>16 ? 1/40 : 0)){
        c.model.root.position.copy(_v);
        continue;
      }
      const elapsed=c.animDt;
      c.animDt=0;
      c.model.setHero(c.hero);
      c.model.avatar?.setDistance(distance);
      const pose = this._pose ??= {};
      const hook = c.body.grapple.state;
      pose.grounded = c.body.grounded;
      pose.speed = c.body.vel.length();
      pose.vel = c.body.vel;
      pose.hook = hook === 'attached' || hook === 'shoot';
      pose.charge = c.gesture || c.charge;
      pose.ground = null;
      pose.move = c.move;
      pose.glide = c.body.climb ? 'climb' : c.body.surf ? 'surf' : null;
      pose.wall = c.body.climb ? c.body.wallN : null;
      pose.protect = c.protectT > 0;
      pose.aiming = c.charging || c.fireCd > 0;
      c.model.update(elapsed, _v, c.body.up, c.look, pose);
      c.model.poseT = this.time;
      c.model.setHealth(c.health / TUNE.maxHealth);
      c.model.setWeaponType(c.weaponType,c.skin??0);
      if (c.model.tag) {
        const d = this.camera.position.distanceTo(_v);
        const visible = d < 55 && this.arena.lineOfSight(this.camera.position, _w.copy(_v).addScaledVector(c.body.up, 1));
        c.model.tag.visible = visible && this.mode === 'match' && (c.team === this.local?.team || !this.atouts.voile(this.camera.position, _v, this.local?.team));
        c.model.tag.material.opacity = clamp(1.4 - d / 45, 0.25, 1);
      }
    }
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
      const steady = !c.body.grounded || c.move.id !== null || c.body.surf; // image stable pendant un geste
      const bob = !steady ? Math.sin(v.bobT * 2) * 0.035 * Math.min(1, sp) : 0;
      const sway = !steady ? Math.cos(v.bobT) * 0.02 * Math.min(1, sp) : 0;
      v.dipV += (-v.dip) * 120 * dt;
      v.dipV *= Math.exp(-14 * dt);
      v.dip += v.dipV * dt;
      v.dip = clamp(v.dip, -0.45, 0.2);
      _r.crossVectors(v.fwd, v.up).normalize();
      cam.position.copy(v.renderPos).addScaledVector(v.up, TUNE.eyeHeight + c.body.eyeOff + bob + v.dip).addScaledVector(_r, sway);
      // recoil (visual) and shake
      v.recoil = Math.max(0, v.recoil - dt * (0.25 + v.recoil * 6));
      const pitch = clamp(v.pitch + v.recoil, -1.55, 1.55);
      _v.copy(v.fwd).multiplyScalar(Math.cos(pitch)).addScaledVector(v.up, Math.sin(pitch));
      this._shake(dt, _v);
      cam.up.copy(v.up);
      cam.lookAt(_w.copy(cam.position).add(_v));
      // roulis : la roulade couche l'image du côté où il part, un saut mural la pousse, le vol plané la penche
      const mv = c.move, onde = Math.sin(clamp(mv.t, 0, 1) * Math.PI);
      v.murRoll = (v.murRoll || 0) * Math.exp(-7 * dt);
      const penche = (mv.id === 'roulade' ? -mv.side * .42 * onde : mv.id === 'plane' ? -(inp.moveX || 0) * .13 : 0) + v.murRoll * .16;
      v.roll = (v.roll || 0) + (penche - (v.roll || 0)) * damp(22, dt);
      if (mv.id === 'roulade' && !mv.side) cam.rotateX(-.34 * onde);
      if (Math.abs(v.roll) > 1e-4) cam.rotateZ(v.roll);
      // léger champ de vision à grande vitesse
      this.fovKick = Math.max(0, this.fovKick - dt * 14);
      const speed = c.body.speed;
      fov += this.fovKick + clamp((speed - 12) * 0.5, 0, 5) + (c.body.surf ? 5 : 0);
      if (this.scope > 0) { const k = this.scope * this.scope * (3 - 2 * this.scope); fov += (this.settings.fov * WEAPONS[2].scope - fov) * k; }
    } else if (this.mode === 'match' && this.local && !this.local.alive) {
      // d'abord son éclaboussure, puis la revue vue par le tueur (game/killcam.js)
      const c = this.local;
      const killer = this.deathInfo?.killer;
      const eliminated=out(c,this.pvp.rule);
      const ally=eliminated&&this.combatants.find(a=>a.alive&&a.team===c.team);
      const target = ally?ally.renderPos:killer && killer.alive ? killer.renderPos : c.renderPos;
      _v.copy(ally?target:c.renderPos).addScaledVector(c.body.up, 3.5).addScaledVector(v.fwd, -4);
      this.spectate.pos.lerp(_v, damp(2.5, dt));
      cam.position.copy(this.spectate.pos);
      cam.up.copy(c.body.up);
      cam.lookAt(target);
      if (this.killcam.actif) { this.killcam.camera(cam, dt); fov = 66; }
      if (this.matchState !== 'results') {
        this.ui.hud.death({
          killerName: this.deathInfo?.killerName ?? null,
          killerColor: this.deathInfo?.killerColor ?? '#fff',
          weaponName: this.deathInfo?.weaponName ?? '',
          eliminated,respawnIn: eliminated?0:Math.max(0,c.respawnT),
          cam: this.killcam.actif, prevu: this.killcam.prevu, hero: this.deathInfo?.hero, reste: this.deathInfo?.reste, recu: this.deathInfo?.recu,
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
    const me = this.mode === 'match' ? this.local : null;
    // éliminé en match : on suit un allié vivant en continu (un autre toutes les 9 s) ; sinon plan d'ensemble
    const allies = me ? this.combatants.filter((c) => c.alive && c.team === me.team && c !== me) : [];
    const bots = me ? allies : this.combatants.filter((c) => c.alive);
    const slot = Math.floor(sp.t / 9);
    const phase = me ? (bots.length ? 1 : 0) : slot % 3;
    let desiredPos, desiredLook, up = _u.set(0, 1, 0);
    if (phase === 1 && bots.length) {
      if (!sp.target || !sp.target.alive || !bots.includes(sp.target) || sp.lastPhase !== 1 || sp.slot !== slot) { sp.target = bots[Math.floor(Math.random() * bots.length)]; sp.slot = slot; }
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
    this.viewmodel.charge = c.gesture || c.charge;
    this.viewmodel.update(dt, {
      lookDX: inp.lookX || 0,
      lookDY: inp.lookY || 0,
      speed: c.body.grounded ? sp : 0,
      grounded: c.body.grounded,
      landed: this._landImpact,
      time: this.realTime,
      dead: !c.alive || this.matchState === 'results',
      move: c.move,
      scope: this.scope,
      boit: c.weaponType === 15 && c.charging ? (c.body.under === c.team && c.body.grounded ? 2 : 1) : 0,
      low: c.body.climb ? .45 : 0,
      pressure: c.pressure,
      ammoFrac: c.pressure,
      inkFrac: c.pressure,
    });
    this._landImpact = 0;
  }

  _updateHud(inp) {
    if (this.mode !== 'match' || !this.local) return;
    const c = this.local;
    // Team icons need a roster snapshot, not per-frame scoreboard allocations.
    if(!this.hudRows||this.realTime>=this.nextRoster){
      const rows=this._scoreRows();
      this.hudRows=[rows.filter(r=>r.team===1),rows.filter(r=>r.team===2)];
      this.nextRoster=this.realTime+.065;
    }
    // aim info
    let aimName = null, aimColor = null, grapple = 'none';
    if (c.alive) {
      const ap = this._aimPoint(c.eye, c.look, c, 90);
      if (ap.target && this.arena.lineOfSight(c.eye, ap.target.renderPos) && !this.atouts.voile(c.eye, ap.target.renderPos, c.team)) { aimName = ap.target.name; aimColor = ap.target.color; }
      const gs = c.body.grapple.state;
      if (gs === 'attached' || gs === 'shoot') grapple = 'hooked';
      else if (c.body.grapple.cooldown <= 0) {
        // cheap check every few frames
        if ((this._gCheck = (this._gCheck || 0) + 1) % 4 === 0) {
          this._gReady = !!c.body.findHook(this.arena, c.eye, c.look);
        }
        grapple = this._gReady ? 'ready' : 'none';
      }
    }
    const w = WEAPONS[c.weaponType] ?? WEAPONS[DEFAULT_WEAPON];
    const low = c.pressure < pressureCost(w);
    const spread = clamp((c.body.speed / 14) * 0.6 + (c.body.grounded ? 0 : 0.3) + this.view.recoil * 6, 0, 1);
    this.ui.hud.update({
      health: Math.max(0, Math.ceil(c.health)),
      maxHealth: TUNE.maxHealth,
      pressure: c.pressure, pressureLow: low, ink: c.pressure, inkLow: low,
      charge: w.chargeTime ? c.charge : null, balles: w.balles ? Math.round(c.charge * w.balles) : null,
      move: this._hudMove(c), atout: this._hudAtout(c), encre: this._hudEncre(c), shield: c.shield, shieldMax: 50, stun: c.shockT > 0, streak: c.streak,
      weaponIndex:c.weaponType, timeLeft:this.timeLeft, teamColors:this.teamColors, myTeam:c.team,
      team1:this.hudRows[0], team2:this.hudRows[1],
      range:this.range,rangeHits:this.rangeHits,
      aboveZone:this.pvp.rule===2&&c.renderPos.y>=2.8&&Math.hypot(c.renderPos.x,c.renderPos.z)<=5.8,
      pvp:this.pvp,lives:Math.max(0,3-c.deaths), dashCd:c.moveCharges ? 0 : c.moveCd, dashMax:c.moveCdMax, hero:c.hero,
      grapple,
      spread,
      aimName,
      aimColor,
      protect: c.protectT > 0,
      lowHealth: c.alive && c.health < 30,
      gpu:this.gpu, fps: FLAGS.showFps ? Math.round(this.fps) : null,
      online: this.online,
      players: this.combatants.length,
      weaponName: w.name,
      water: c.alive && !c.body.climb && c.body.under ? (c.body.under === c.team ? 'ally' : 'enemy') : null,
      glide: c.body.climb ? 'climb' : c.body.surf ? 'surf' : null,
    });
    if (c.alive && c.health < 30 && this.realTime - this._lastHeartbeat > 0.9) {
      this._lastHeartbeat = this.realTime;
      this.audio.play('lowHealth');
    }
  }

  /** Même fiche, pour la capacité de l'arme et pour le nuage d'encre. */
  _hudAtout(c) { return this._fiche(this._atoutHud ??= {}, c.body.atout); }
  _hudEncre(c) { return this._fiche(this._encreHud ??= {}, c.body.nuage); }
  _fiche(m, a) {
    m.name = a.def.name; m.id = a.def.id; m.charges = a.charges; m.max = a.max; m.cd = a.cd; m.cdMax = a.cdMax;
    return m;
  }

  _hudMove(c) {
    const m = this._moveHud ??= {};
    const def = c.body.mover.def;
    m.name = def.name;
    m.id = def.id;
    m.charges = c.moveCharges;
    m.max = c.moveMax;
    m.cd = c.moveCd;
    m.cdMax = c.moveCdMax;
    return m;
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
      onSelectWeapon: w => { this.matchOpts.weapon = w; this.net?.setWeapon(w); this.net?.setSkin?.(equippedSkin(this.skins, w)); },
      onSelectSkin: (type, skin) => {
        if (!chooseSkin(this.skins, type, skin)) return false;
        if (this.matchOpts.weapon === type) this.net?.setSkin?.(skin);
        return true;
      },
      onSelectMove: (hero, variant) => {
        if (!TECHS[hero]?.[variant]) return false;
        this.settings.techs = this.settings.techs.map((v, i) => (i === hero ? variant : v));
        saveSettings(this.settings);
        if (hero === (this.matchOpts.hero ?? 0)) this.net?.setVariant(variant);
        return true;
      },
      createStage: (canvas, opts) => new Vestiaire(canvas, opts),
      onPlaySolo: (o) => this.startSolo(o),
      onCreateRoom: (o) => this._createRoom(o),
      onJoinRoom: (o) => this._joinRoom(o),
      onStartOnline: () => { if (this.net?.isHost) this.net.startMatch(); },
      onLobbyOptions: (o) => { if (this.net?.isHost) { this.matchOpts = { ...this.matchOpts, ...o }; this.net.setLobbyOptions(this.matchOpts); } },
      onLeaveRoom: () => this._leaveRoom(),
      onResume: () => { this._resumedByUi = true; this._resume(); },
      onPause: () => this._onPointerLost(),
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
        this.ui.setPointerHint(false);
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
    this.matchOpts = { mapIndex: opts.mapIndex ?? 0, rule:opts.rule??0, bots: opts.rule===DUEL?1:9, difficulty: opts.difficulty ?? 1, hero:opts.hero??0, weapon: opts.weapon ?? DEFAULT_WEAPON };
    await this._joinRoom({ name: opts.name, code: randomCode(), creating: true });
  }

  async _joinRoom({ name, code, hero=this.matchOpts.hero??0, weapon = this.matchOpts.weapon, creating = false }) {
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
      this._keepAlive(true);
      this.ui.setLobby({ code: code.toUpperCase(), players: [], isHost: creating, ...this.matchOpts, status: 'Connexion…' });
      this.ui.showScreen('lobby');
      this.matchOpts.hero=hero;this.matchOpts.weapon = weapon;
      await this.net.join(code, { name: this.settings.name, hero, variant: this.settings.techs[hero], weapon, weaponType:weapon, skin: equippedSkin(this.skins, weapon) });
      if (this.net.isHost) this.net.setLobbyOptions(this.matchOpts);
      this.netLobbyChanged();
    } catch (e) {
      this.net = null;
      this._keepAlive(false);
      this.ui.setOnline({ status: 'available', message: e?.message || 'Impossible de rejoindre ce salon.' });
      this.ui.showScreen('online');
    }
  }

  _leaveRoom(silent = false) {
    this._keepAlive(false);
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
      players: this.net.players, teamColors: TEAM_COLORS[m.tc || 0],
      isHost: this.net.isHost,
      rule:m.rule??0,mapIndex: m.map ?? this.matchOpts.mapIndex,
      bots: m.bots ?? this.matchOpts.bots,
      difficulty: m.diff ?? this.matchOpts.difficulty,
      status: this.net.isHost ? 'Tu es l’hôte' : 'En attente de l’hôte…',
    });
  }

  netHostChanged(isHost) {
    if (this.mode !== 'match' || this.matchState === 'results') return;
    if (!isHost) { // un autre a repris la main (coupure réseau) : ses bots remplacent les nôtres
      for (const c of [...this.combatants]) if (c.isBot) this._removeCombatant(c);
      return;
    }
    // we inherit the bots: drop the proxies and spawn real ones
    for (const c of [...this.combatants]) if (c.isNetBot) {
      this._left.push({ team: c.team, kills: c.kills, deaths: c.deaths });
      this._removeCombatant(c);
    }
    this._balanceAt = 0;
    this._balanceBots();
    this.ui.hud.toast('Tu es maintenant l’hôte');
  }

  netMatchState(m) {
    if (!m) return;
    if (m.st === 'playing' && (this._ep !== m.ep || this.mode !== 'match')) {
      this._ep = m.ep;
      this.matchOpts = { ...this.matchOpts, rule:m.rule,mapIndex:m.map, difficulty:m.diff };
      const me = this.net.players.find((p) => p.isMe);
      this._startMatchCore(this.matchOpts, {
        online: true,
        localId: this.net.myPeer,
        colorIndex: me ? me.colorIndex : 0,
        spawnBots: this.net.isHost,
      });
      // remotes already known
      for (const p of this.net.players) if (!p.isMe) this.net.ensureRemote?.(p.peer);
      this._primeActors();
      if (!this.input.isTouch && !this.input.locked) this.ui.setPointerHint(true);
    } else if (m.st === 'results' && this.mode === 'match' && this.matchState !== 'results') {
      this._endMatch(m.w, m.res);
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

  netAddRemote(peer, { name, team, weaponType, hero, variant = 0, skin = 0 }) {
    let c = this.combatants.find((x) => x.id === peer);
    if (c) return c;
    c = this._makeCombatant({ id: peer, name: name || 'Poulpe', team, weaponType, hero, variant, skin, kind: 'remote' });
    c.alive = false;
    c.net = { lastSeen: performance.now(), ping: null };
    if (this.mode === 'match') this.ui.hud.toast(`${c.name} a rejoint`, 1500);
    return c;
  }

  netRemoveRemote(peer) {
    const c = this.combatants.find((x) => x.id === peer && x.isRemote);
    if (c) {
      if (this.mode === 'match') {
        this.ui.hud.toast(`${c.name} est parti`, 1500);
        (this._left ||= []).push({ team: c.team, kills: c.kills, deaths: c.deaths });
      }
      this._removeCombatant(c);
    }
  }

  netRemoteAliveChanged(c, alive) {
    if (alive) { c.model?.revive(); c.protectT = TUNE.spawnProtect - .25; } // il l'apprend avec un peu de retard
    else c.model?.die(c.lastHitDir);
  }

  netRemoteShot(ownerId, weapon, pos, vel, charge) {
    const owner = this.combatants.find(c => c.id === ownerId);
    if (!owner || this.matchState === 'results') return;
    if(charge===-2){
      if(owner.team===this.local.team||this.net?.isHost)this._mark(owner.team,pos);
      return;
    }
    if (charge <= -100) { // capacité d'arme ou nuage d'encre
      const def = techByNumber(-100 - charge);
      if (def && ATOUT_IDS.has(def.id)) this._moveFx(owner, def.id, 0, { pos, dir: def.id === 'portail' ? vel : vel.clone().normalize() });
      return;
    }
    owner.protectT = 0;
    this._launch(owner, weapon, pos, vel, charge);
  }

  netRemoteDeath(victimId, killerId, weapon) {
    const victim = this.combatants.find((c) => c.id === victimId);
    const killer = killerId ? this.combatants.find((c) => c.id === killerId) : null;
    if (victim && victim.alive && victim.isRemote) {
      victim.alive = false;
      this._deathFx(victim, killer);
    }
    if (killer && (killer.isLocal || (killer.isBot && this.net?.isHost))) this._creditKill(killer, victim);
    if (victim) this._feed(killer, victim, weapon, killerId);
  }

  /** Mouvement d'un poulpe distant ; le départ et chaque phase ne déclenchent leur effet qu'une fois. */
  netMove(c, m) {
    const s = c.move, key = m.id ? m.id + m.phase : '';
    if (!key && c.moveKey === 'tunnel0' && c.alive) this.fx.land(c.renderPos, c.body.up, .8);
    s.id = m.id;
    s.t = m.t;
    s.side = m.side;
    s.phase = m.phase;
    s.dir.copy(m.dir);
    if (key !== c.moveKey) {
      c.moveKey = key;
      if (key && c.alive && (m.phase || !ATOUT_IDS.has(m.id))) this._moveFx(c, m.id, m.phase); // le départ d'une capacité arrive à part (netRemoteShot)
    }
  }

  /** Bulle d'un poulpe distant : elle suit le drapeau de sa machine, et éclate quand il tombe. */
  netShield(c, on) {
    if (on) { c.shield = 50; c.shieldT = 1; } else if (c.shieldT > 0) { if (c.alive) this.atouts.brise(c, true); else c.shield = c.shieldT = 0; }
  }

  netBots(list) {
    if (this.mode !== 'match' || this.net?.isHost) return;
    const seen = new Set();
    for (const b of list) {
      seen.add(b.id);
      let c = this.combatants.find((x) => x.id === b.id);
      if (!c) {
        c = this._makeCombatant({ id: b.id, name: b.name, team:b.team,hero:Number(b.id.split("-")[1])%5, weaponType:b.weaponType, kind: 'remote' });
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
      if (MAIN_WEAPONS.includes(b.weaponType)) c.weaponType = b.weaponType;
      c.charging = b.charging;
      c.charge = b.charge;
      c.streak = b.streak;
      if (b.grapple) c.body.grapple.point.copy(b.grapple.point);
      setGlide(c.body, b.glide);
      this.netMove(c, b.move);
      this.netShield(c, (b.glide & 64) !== 0);
      c.kills = b.kills;
      c.deaths = b.deaths;
      c.body.grounded = b.grounded;
      if (b.grapple) { c.body.grapple.state = b.grapple.state; c.body.grapple.point.copy(b.grapple.point); }
      c.alive = b.alive;
      if (wasAlive !== c.alive) this.netRemoteAliveChanged(c, c.alive);
    }
    for (const c of [...this.combatants]) if (c.isNetBot && !seen.has(c.id)) this._removeCombatant(c);
  }
}
