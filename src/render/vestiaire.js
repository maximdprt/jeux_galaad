import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OctopusModel } from '../game/octopusModel.js';
import { CREW } from '../game/crew.js';
import { techById, techNumber } from '../game/moves.js';
import { FX } from '../fx/particles.js';
import { depart } from '../fx/atouts.js';
import { EAU_ALLIEE } from './plateau.js';
import { GLOBAL_UNIFORMS } from './shaderMods.js';

/**
 * Le poulpe choisi, en vrai 3D, devant le décor de la préparation. Toile transparente à part :
 * le jeu ne dessine rien pendant les menus, les deux rendus ne tournent donc jamais ensemble.
 * set({hero, weapon, skin, map}), tech(id), show(bool). Glisser fait tourner le poulpe.
 */
const UP = new THREE.Vector3(0, 1, 0);
const SOL = -.55;
const REST = -.5; // de trois quarts : le visage et l'arme se voient ensemble
/** Lumière de chaque arène : ciel, sol, contre-jour. */
const LIGHT = {
  lagon: [0xd9f6ff, 0xbfae8c, 0x7fe9ff],
  recif: [0xd6f3f0, 0xd99a74, 0xffc38a],
  siphon: [0xb9b4ff, 0x7a4fd0, 0xff8af0],
};
/** Hauteur du corps pendant la démonstration d'une technique (t de 0 à 1). */
const HOP = {
  rebond: (t) => Math.sin(Math.PI * Math.max(0, (t - .3) / .7)) * .75,
  meteore: (t) => (t < .55 ? Math.sin(t / .55 * Math.PI / 2) : Math.max(0, 1 - ((t - .55) / .25) ** 2)) * .8,
  propulsion: (t) => Math.sin(Math.PI * t) * .55,
  ventouses: (t) => Math.sin(Math.PI * t) * .45,
};

const _dir = new THREE.Vector3(), _bouche = new THREE.Vector3();

export class Vestiaire {
  constructor(canvas, { still = false } = {}) {
    this.canvas = canvas;
    this.still = still; // mouvement réduit : le poulpe se pose puis l'image se fige
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    r.setClearColor(0, 0);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = .84;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    this.scene.environmentIntensity = .5;
    pmrem.dispose();
    this.sky = new THREE.HemisphereLight(0xffffff, 0xffffff, .95);
    this.key = new THREE.DirectionalLight(0xfff4e2, 2.6);
    this.key.position.set(-2.4, 3.6, -3.2);
    this.rim = new THREE.DirectionalLight(0xffffff, 2.2);
    this.rim.position.set(2.6, 2.2, 3);
    this.scene.add(this.sky, this.key, this.rim);
    this.camera = new THREE.PerspectiveCamera(26, 1, .1, 30);
    this.turn = new THREE.Group();
    this.turn.position.x = -.16; // l'arme dépasse d'un côté : l'ensemble est recentré
    this.scene.add(this.turn);
    this.pos = new THREE.Vector3();
    // Les vrais effets du jeu, sur un sol imaginaire sous ses pieds.
    this.fx = new FX(this.scene);
    this.fx.arena = { raycast: (o) => ({ point: new THREE.Vector3(o.x, SOL, o.z), normal: UP }) };
    this.qui = { isLocal: false, color: EAU_ALLIEE, move: null, look: null, renderPos: new THREE.Vector3(), body: { dive: false, surf: false, climb: false, vel: new THREE.Vector3() } };
    this.dalle = new THREE.Mesh(new THREE.BoxGeometry(2.6, .16, 1.6), new THREE.MeshStandardMaterial({ color: 0xfbf4e6, roughness: .6 }));
    this.dalle.visible = false; this.scene.add(this.dalle);
    this.look = new THREE.Vector3(0, -.02, -1);
    this.state = { grounded: true, move: null };
    this.demo = null;
    this.yaw = REST; this.yawV = 0; this.pull = 0;
    this.on = false;
    this.frame = this.frame.bind(this);
    this._drag();
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  set({ hero, weapon, skin = 0, map }) {
    if (!this.model) {
      this.model = new OctopusModel(CREW[hero][1], '', weapon, skin);
      this.turn.add(this.model.root);
    }
    if (hero !== this.hero) {
      this.hero = hero;
      this.model.setHero(hero);
      this.model.setColor(CREW[hero][1]);
      this.model.avatar?.setDistance(0);
      this.model.avatar?.spawn();
      this.demo = null;
      this.yaw = REST - .9; // il arrive en tournant
    }
    if (weapon !== this.weapon || skin !== this.skin) {
      this.model.setWeaponType(weapon, skin);
      if (this.weapon !== undefined) { this.model.fire(weapon); this.tir = .06; }
      this.weapon = weapon;
      this.skin = skin;
    }
    const l = LIGHT[map] || LIGHT.lagon;
    this.sky.color.set(l[0]); this.sky.groundColor.set(l[1]); this.rim.color.set(l[2]);
    this._wake();
  }

  /** Joue une fois la technique choisie. */
  tech(id) {
    const def = techById(id);
    if (!def || !this.model || this.still) return;
    this.rejoue = id;
    this._lance(def);
    this._wake();
  }

  _lance(def) {
    this.demo = { id: def.id, t: 0, dir: new THREE.Vector3(0, 0, -1), side: 1, phase: 0, length: Math.min(1.1, Math.max(.65, def.duration)) };
    this.attente = 2.4;
    this._effet(0);
  }

  /** Effets de la technique jouée, au point où se tient le poulpe. */
  _effet(phase) {
    const d = this.demo, p = this.qui.renderPos.set(this.turn.position.x, this.pos.y, 0), dir = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    if (d.id === 'vague') { this.vague = { pos: new THREE.Vector3(p.x, SOL, 0).addScaledVector(dir, .5), dir, age: 0, fade: 1, dead: false, team: 1 }; }
    if (techNumber(d.id) > 8) { // capacité d'arme
      depart(this.fx, d.id, phase, this.montre ??= { color: '#' + new THREE.Color(EAU_ALLIEE).getHexString(), isRemote: true, renderPos: p }, p.clone(), dir, SOL);
      return;
    }
    this.fx.move(d.id, phase, p.clone(), dir, EAU_ALLIEE, p, SOL, d.id === 'tunnel' ? p.clone().setY(SOL) : null);
  }

  show(on) {
    if (on === this.on) return;
    this.on = on;
    if (!on) { this.fx.clear(); this.rejoue = this.demo = this.vague = null; }
    if (on) { this.resize(); this._wake(); } else cancelAnimationFrame(this.raf);
  }

  _wake() {
    this.until = performance.now() + 1600;
    if (!this.on) return;
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    const c = this.camera;
    c.aspect = w / h;
    // Cadrage : le poulpe et son arme tiennent en largeur, et ses pieds restent au-dessus de la part
    // basse réservée par la feuille de style (--pied : les portraits, sur grand écran).
    const foot = parseFloat(getComputedStyle(this.canvas).getPropertyValue('--pied')) || .1;
    const tall = Math.max(1.42 / (.92 - foot), 2.8 / c.aspect);
    const d = tall / (2 * Math.tan(c.fov * Math.PI / 360));
    const y = -.6 + tall * (.5 - foot);
    this.cadre = { y, d };
    this._recule();
    c.updateProjectionMatrix();
    if (this.on) this._wake();
  }

  /** La caméra prend du champ pendant une technique, pour qu'on voie tout l'effet. */
  _recule() {
    if (!this.cadre) return; // toile encore sans taille : onglet caché
    const { y, d } = this.cadre, k = (this.recul || 0), e = k * k * (3 - 2 * k), D = d * (1 + .85 * e), h = y + .32 * e;
    this.camera.position.set(0, h + D * (.13 + .1 * e), -D); this.camera.lookAt(0, h, 0);
  }

  frame(now) {
    if (!this.on) return;
    if (!this.still || now < this.until || this.grab) this.raf = requestAnimationFrame(this.frame);
    if (!this.model) return;
    this.tick(Math.min(.05, (now - this.last) / 1000 || .016));
    this.last = now;
  }

  tick(dt) {
    const d = this.demo, k = 1 - Math.exp(-dt * 6);
    let spin = 0;
    this.pos.y = 0;
    if (d) {
      d.t += dt / d.length;
      if (d.t >= 1) this.demo = null;
      else {
        this.pos.y = HOP[d.id]?.(d.t) ?? 0;
        if (d.id === 'demitour') spin = Math.PI * 2 * (d.t * d.t * (3 - 2 * d.t));
      }
    }
    if (this.demo?.id === 'meteore' && !this.demo.phase && this.demo.t > .8) { this.demo.phase = 1; this._effet(1); }
    if (this.demo?.id === 'rebond' && !this.demo.phase && this.demo.t > .32) { this.demo.phase = 1; this._effet(1); }
    // la technique choisie se rejoue tant qu'on reste devant elle
    if (!this.demo && this.rejoue && !this.grab && (this.attente -= dt) <= 0) this._lance(techById(this.rejoue));
    this.dalle.visible = this.demo?.id === 'ventouses';
    if (this.dalle.visible) this.dalle.position.set(this.turn.position.x, this.pos.y + .78, 0);
    const but = this.demo || this.vague || this.apres > 0 ? 1 : 0; if (this.demo) this.apres = .7; else this.apres = Math.max(0, (this.apres || 0) - dt);
    if (this.recul !== but) { this.recul = Math.min(1, Math.max(0, (this.recul || 0) + Math.sign(but - (this.recul || 0)) * dt * (but ? 5 : 2.2))); this._recule(); }
    this._eau(dt);
    this.state.move = this.demo;
    this.state.grounded = this.pos.y < .03;
    if (!this.grab) {
      this.yaw += this.yawV * dt;
      this.yawV *= Math.exp(-dt * 3);
      if (Math.abs(this.yawV) < .4) this.yaw += (REST + Math.round((this.yaw - REST) / (Math.PI * 2)) * Math.PI * 2 - this.yaw) * k * .55;
    }
    this.turn.rotation.y = this.yaw + spin;
    this.model.update(dt, this.pos, UP, this.look, this.state);
    this.renderer.render(this.scene, this.camera);
  }

  _eau(dt) {
    const q = this.qui, fx = this.fx;
    GLOBAL_UNIFORMS.uTime.value += dt;
    fx.eye = this.camera.position; fx.water.eye = this.camera.position;
    q.renderPos.set(this.turn.position.x, this.pos.y, 0);
    q.look = _dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    if (this.demo) { q.move = this.demo; this.demo.dir.copy(q.look); fx.wake(q, this.demo.id, this.hero, q.renderPos); }
    if (this.vague) { const w = this.vague; w.age += dt; w.pos.addScaledVector(w.dir, dt * 3.4); w.fade = Math.min(1, (1.1 - w.age) * 4); if (w.age > 1.1) this.vague = null; else fx.crests([w], () => EAU_ALLIEE, dt); }
    if (this.tir > 0 && (this.tir -= dt) <= 0) { this.model.muzzleWorld(_bouche, 0); fx.muzzle(_bouche, q.look, EAU_ALLIEE, this.weapon); fx._spray(_bouche, q.look, 16, 4.5, .7, .035, .45, 6, fx._rgb(EAU_ALLIEE), 1); }
    fx.update(dt);
  }

  _drag() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.grab = { x: e.clientX, t: e.timeStamp };
      this.yawV = 0;
      c.setPointerCapture(e.pointerId);
      this._wake();
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.grab) return;
      const a = (e.clientX - this.grab.x) * .011, dt = Math.max(8, e.timeStamp - this.grab.t) / 1000;
      this.yaw += a;
      this.yawV = Math.max(-9, Math.min(9, a / dt)) * .6;
      this.grab = { x: e.clientX, t: e.timeStamp };
    });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { this.grab = null; this._wake(); });
  }
}
