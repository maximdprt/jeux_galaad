import * as THREE from 'three';
import { TUNE } from '../config.js';
import { OctopusModel } from './octopusModel.js';
import { Projectiles } from './weapons.js';
import { clamp, damp } from '../util/math.js';

/** Déroulé, en secondes : on voit d'abord son éclaboussure, puis l'action revue par-dessus l'épaule du tueur. */
export const AVANT = .6, RECUL = 1.75, RALENTI = .3, LENT = .4, APRES = .14;
/** Durée totale de la revue, attente comprise. La réapparition vient juste après. */
export const DUREE = AVANT + RECUL - RALENTI + (RALENTI + APRES) / LENT;
const PAS = 1 / 40, GARDE = Math.ceil((RECUL + .7) / PAS) + 40, UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _r = new THREE.Vector3(), _d = new THREE.Vector3(), _look = new THREE.Vector3();
const image = () => ({ t: -1, pos: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), vel: new THREE.Vector3(), alive: false, grounded: true, glide: null, wall: null, charge: 0, aiming: false, weapon: 5,
  move: { id: null, t: 0, side: 0, phase: 0, chute: 0, dir: new THREE.Vector3() } });

/**
 * Caméra d'élimination. Le jeu garde les deux dernières secondes de chaque poulpe et de chaque tir ; à ta mort, il les
 * rejoue vues par celui qui t'a eu, au ralenti sur le dernier coup. La partie, elle, continue normalement derrière.
 */
export class KillCam {
  constructor(game) {
    this.g = game;
    this.films = new Map(); // combattant -> { images, i }
    this.tirs = [];
    this.actif = false;
    this.double = null; // ton propre modèle : en vue FPS tu n'en as pas
    this.eye = new THREE.Vector3();
    this.cible = { id: 'double', alive: true, team: 0, hero: 0, color: '#fff', renderPos: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), move: { id: null, t: 0 }, body: { up: UP, radius: TUNE.radius } }; // tout ce que lit `touche`
    const kc = this;
    // les tirs revus volent dans leur propre liste, sans dégâts ni eau au sol
    this.fantomes = new Projectiles(game.scene, { sources: null }, {
      get arena() { return game.arena; }, get time() { return kc.t; }, get camera() { return game.camera; }, get audio() { return game.audio; },
      get combatants() { return kc.actif ? [kc.cible] : []; }, get local() { return kc.actif ? game.local : null; },
      onProjectileHit() {}, wetHit() {},
    });
    this.fantomes.fx = game.fx;
    game.fx.sources?.push(this.fantomes);
  }

  clear() {
    this.stop();
    this.films.clear();
    this.tirs.length = 0;
    this.double?.dispose(); this.double = null;
  }

  /** Une image par quarantième de seconde, tout le temps de la partie. */
  note(dt) {
    const g = this.g;
    if ((this.reste = (this.reste ?? 0) - dt) > 0) return;
    this.reste = Math.max(0, this.reste + PAS);
    for (const c of g.combatants) {
      if (c.dummy) continue;
      let f = this.films.get(c);
      if (!f) this.films.set(c, f = { images: Array.from({ length: GARDE }, image), i: 0 });
      const o = f.images[f.i = (f.i + 1) % GARDE], b = c.body, m = c.move;
      o.t = g.time; o.pos.copy(c.isRemote ? c.renderPos : b.pos); o.look.copy(c.look); o.vel.copy(b.vel); o.alive = c.alive; o.grounded = b.grounded;
      o.glide = b.climb ? 'climb' : b.surf ? 'surf' : null; o.wall = b.climb ? (o.mur ??= new THREE.Vector3()).copy(b.wallN) : null;
      o.charge = c.gesture || c.charge; o.aiming = c.charging || c.fireCd > 0; o.weapon = c.weaponType;
      o.move.id = m.id; o.move.t = m.t; o.move.side = m.side; o.move.phase = m.phase; o.move.chute = m.chute || 0; o.move.dir.copy(m.dir);
    }
    while (this.tirs.length && this.tirs[0].t < g.time - RECUL - .6) this.tirs.shift();
  }

  tir(c, weapon, pos, vel, charge) {
    this.tirs.push({ t: this.g.time, c, weapon, pos: pos.clone(), vel: vel.clone(), charge, fait: false });
    if (this.tirs.length > 400) this.tirs.shift();
  }

  /** Ta mort : la revue partira dans `AVANT` seconde si un adversaire t'a eu. */
  lance(moi, tueur) {
    const g = this.g;
    this.stop();
    if (!tueur || tueur === moi || !this.films.has(tueur) || !this.films.has(moi)) return;
    this.moi = moi; this.tueur = tueur; this.mort = g.time; this.attente = AVANT; this.prevu = true;
    // on fige les films : la partie continue d'écrire dans les siens
    this.copie = new Map([...this.films].map(([c, f]) => [c, f.images.filter((o) => o.t > g.time - RECUL - .2).sort((a, b) => a.t - b.t)
      .map((o) => ({ ...o, pos: o.pos.clone(), look: o.look.clone(), vel: o.vel.clone(), wall: o.wall && o.wall.clone(), move: { ...o.move, dir: o.move.dir.clone() } }))]));
    this.films.clear();
    this.rejoue = this.tirs.splice(0);
    this.effet = { dir: moi.lastHitDir.clone(), couleur: tueur.color, style: g.styleKo?.(tueur) ?? 0 };
  }

  _demarre() {
    const g = this.g, moi = this.moi;
    this.prevu = false;
    this.actif = true;
    this.t = this.mort - RECUL;
    this.eclate = false;
    g.fx.encre.clear(); // l'éclaboussure en cours ne doit pas déborder sur la revue
    if (!this.double || this.double.couleur !== moi.color) {
      this.double?.dispose();
      this.double = new OctopusModel(moi.color, 'Toi', moi.weaponType, moi.skin ?? 0);
      this.double.couleur = moi.color;
      g.scene.add(this.double.root);
    }
    this.double.revive();
    this.double.setHero(moi.hero);
    this.double.setWeaponType(moi.weaponType, moi.skin ?? 0);
    Object.assign(this.cible, { alive: true, team: moi.team, hero: moi.hero, color: moi.color });
    for (const c of g.combatants) if (c.model) { c.model.poseT = -9; if (c.model.deathT >= 0) c.model.revive(); } // les modèles jouent le film : ils ne servent plus de zones de touche
    for (const s of this.rejoue) s.fait = s.t < this.t;
    this.eye.set(0, 0, 0);
    this.neuf = true;
  }

  stop() {
    const etait = this.actif;
    this.actif = this.prevu = false;
    if (!etait) return;
    this.fantomes.clear();
    if (this.double) this.double.root.visible = false;
    for (const c of this.g.combatants) {
      const m = c.model; if (!m) continue;
      if (c.alive) { m.revive(); m.avatar && (m.avatar.spawnT = 9); } else { m.root.visible = false; m.deathT = 99; }
    }
    this.copie = null;
  }

  update(dt) {
    if (this.prevu && (this.attente -= dt) <= 0) this._demarre();
    if (!this.actif) return;
    this.t += dt * (this.t > this.mort - RALENTI ? LENT : 1);
    if (this.t > this.mort + APRES || !this.g.combatants.includes(this.tueur)) { this.stop(); return; }
    const h = dt * (this.t > this.mort - RALENTI ? LENT : 1);
    for (const s of this.rejoue) if (!s.fait && s.t <= this.t) {
      s.fait = true;
      if (!this.copie.has(s.c)) continue;
      this.fantomes.launch(s.c, s.weapon, s.pos, s.vel, s.charge);
      s.c.gesture = 0; // le geste du marteau vient du film
      (s.c === this.moi ? this.double : s.c.model)?.fire(s.weapon);
    }
    this.fantomes.update(h);
  }

  _image(c) {
    const f = this.copie.get(c); if (!f?.length) return null;
    let i = f.length - 1;
    while (i > 0 && f[i].t > this.t) i--;
    const a = f[i], b = f[Math.min(f.length - 1, i + 1)], k = b.t > a.t ? clamp((this.t - a.t) / (b.t - a.t), 0, 1) : 0;
    const o = this.im ??= image();
    if (a.pos.distanceToSquared(b.pos) > 9) o.pos.copy(a.pos); else o.pos.lerpVectors(a.pos, b.pos, k);
    o.look.lerpVectors(a.look, b.look, k).normalize(); o.vel.copy(a.vel);
    o.alive = a.alive; o.grounded = a.grounded; o.glide = a.glide; o.wall = a.wall; o.charge = a.charge; o.aiming = a.aiming; o.move = a.move; o.weapon = a.weapon;
    return o;
  }

  /** Pose tous les modèles sur le film. */
  pose(dt) {
    const g = this.g, h = dt * (this.t > this.mort - RALENTI ? LENT : 1), e = this.etat ??= {};
    for (const c of this.copie.keys()) {
      const moi = c === this.moi, m = moi ? this.double : c.model;
      if (!m || !g.combatants.includes(c)) continue;
      const o = this._image(c);
      if (moi && this.t >= this.mort) {
        if (!this.eclate) {
          this.eclate = true;
          const p = this.cible.renderPos, sol = g.arena.raycast(p, _v.set(0, -1, 0), 12);
          this.cible.alive = false;
          m.root.visible = false;
          g.fx.ko(p, UP, c.color, this.effet.couleur, this.effet.dir, sol ? sol.point.y : p.y - .55, this.effet.style);
          g.audio.play('ko', { position: p });
        }
        continue;
      }
      if (!o || (!o.alive && !moi)) { m.root.visible = false; continue; }
      if (moi) { this.cible.renderPos.copy(o.pos); this.cible.look.copy(o.look); this.cible.move.id = o.move.id; }
      m.root.visible = true;
      Object.assign(e, { grounded: o.grounded, speed: o.vel.length(), vel: o.vel, hook: false, charge: o.charge, ground: null, move: o.move, glide: o.glide, wall: o.wall, protect: false, aiming: o.aiming });
      m.setHero(c.hero);
      m.avatar?.setDistance(c === this.tueur ? 3 : 8);
      m.update(h, o.pos, UP, o.look, e);
      m.setWeaponType(o.weapon, c.skin ?? 0);
      if (m.tag) m.tag.visible = moi;
    }
  }

  /** Par-dessus l'épaule du tueur, jamais dans un mur. */
  camera(cam, dt) {
    const o = this._image(this.tueur); if (!o) return;
    const arena = this.g.arena;
    _look.copy(o.look);
    _r.crossVectors(_look, UP).normalize();
    _v.copy(o.pos).addScaledVector(UP, .72);
    _d.copy(_look).multiplyScalar(-3.3).addScaledVector(_r, 1.15).addScaledVector(UP, .75);
    const l = _d.length(), mur = arena.raycast(_v, _d.multiplyScalar(1 / l), l + .25);
    const p = _v.addScaledVector(_d, mur ? Math.max(.25, mur.t - .25) : l);
    if (this.neuf) { this.neuf = false; this.eye.copy(p); (this.vise ??= new THREE.Vector3()).copy(_look); }
    this.eye.lerp(p, damp(16, dt)); this.vise.lerp(_look, damp(14, dt)).normalize();
    cam.position.copy(this.eye);
    cam.up.copy(UP);
    cam.lookAt(_v.copy(this.eye).addScaledVector(this.vise, 10).addScaledVector(UP, -1.15));
  }
}
