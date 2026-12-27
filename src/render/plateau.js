// Plateau de démonstration : un sol peint, des poulpes, les vrais tirs et les vrais effets du jeu, sans partie.
// Utilisé par le vestiaire (préparation) et par l'atelier (atelier-vfx.html).
import * as THREE from 'three';
import { OctopusModel } from '../game/octopusModel.js';
import { CREW } from '../game/crew.js';
import { FX } from '../fx/particles.js';
import { rgb, esprit } from '../fx/encre.js';
import { electrise } from '../fx/meduse.js';
import { ELIMINATIONS } from '../fx/eliminations.js';
import { WEAPONS, Projectiles } from '../game/weapons.js';
import { GLOBAL_UNIFORMS } from './shaderMods.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
export const EQUIPE = ['#FF7A1F', '#8A5BFF'], EAU_ALLIEE = '#18b4ee';
export const OEIL = .3; // hauteur des yeux au-dessus du centre du corps
export const RAYON = .55;

/** Surface qui garde la peinture : une toile découpée net, posée à un cheveu du sol ou d'un mur. */
export class Toile {
  constructor(parent, w, h, px = 40) {
    this.w = w; this.h = h; this.px = px;
    this.c = document.createElement('canvas'); this.c.width = w * px; this.c.height = h * px;
    this.x = this.c.getContext('2d');
    this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.anisotropy = 4;
    this.m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: this.t, transparent: false, alphaTest: .5, color: 0xdcdcdc, roughness: .85, envMapIntensity: .25 }));
    parent.add(this.m);
  }
  /** (u, v) en mètres depuis le centre, v vers le haut de la toile. */
  tache(u, v, r, c) {
    const x = this.x, k = this.px, X = (u + this.w / 2) * k, Y = (this.h / 2 - v) * k, R = r * k;
    if (X < -R || Y < -R || X > this.c.width + R || Y > this.c.height + R) return;
    x.fillStyle = `#${_col.setRGB(c[0], c[1], c[2]).getHexString()}`;
    x.beginPath();
    const n = 9 + (Math.random() * 5 | 0), a0 = Math.random() * 6.3; // bord à lobes : une éclaboussure, pas un rond
    for (let i = 0; i <= n * 4; i++) { const a = a0 + i / (n * 4) * Math.PI * 2, q = R * (.8 + .14 * Math.cos(a * n) + .07 * Math.sin(a * 3 + a0)); x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); }
    x.fill();
    if (r > .5) for (let i = 0; i < 7; i++) { const a = Math.random() * 6.3, d = R * (.95 + Math.random() * .45); x.beginPath(); x.arc(X + Math.cos(a) * d, Y + Math.sin(a) * d, R * (.04 + Math.random() * .1), 0, 7); x.fill(); }
    this.t.needsUpdate = true;
  }
  vide() { this.x.clearRect(0, 0, this.c.width, this.c.height); this.t.needsUpdate = true; }
}
const _col = new THREE.Color();

class Acteur {
  constructor(P, hero) {
    this.P = P; this.hero = hero;
    this.model = new OctopusModel(EQUIPE[0], '', 5, 0);
    this.model.setHero(hero);
    this.model.avatar?.setDistance?.(0);
    this.renderPos = new THREE.Vector3(); this.look = new THREE.Vector3(1, 0, 0);
    this.body = { up: UP, radius: RAYON, grounded: true, vel: new THREE.Vector3(), wallN: new THREE.Vector3(), climb: false, dive: false, surf: false };
    this.move = { id: null, t: 0, dir: new THREE.Vector3(1, 0, 0), side: 1, phase: 0 };
    this.avant = new THREE.Vector3();
  }
  init({ pos = [0, 0], vers = [1, 0], equipe = 1, arme = 5, skin = 0, vie = 100, couleur }) {
    const m = this.model;
    this.team = equipe; this.color = couleur || EQUIPE[equipe - 1]; this.c = rgb(this.color);
    this.id = `${this.hero}-${Math.random()}`;
    this.renderPos.set(pos[0], pos.length > 2 ? pos[2] + RAYON : RAYON, pos[1]); this.avant.copy(this.renderPos);
    this.look.set(vers[0], 0, vers[1]).normalize();
    this.alive = true; this.invincible = this.increvable = false; this.vie = vie; this.arme = arme; this.visible = true;
    Object.assign(this.body, { climb: false, dive: false, surf: false, grounded: true }); this.body.vel.set(0, 0, 0);
    this.move.id = null; this.charge = 0; this.vise = false; this.sprayT = this.stepT = 0; this.corps = null; this.swing = null; this.gesture = this.contour = this.choc = 0; this.isLocal = false; this.protege = false;
    m.setColor(this.color); m.setWeaponType(arme, skin);
    m.root.scale.setScalar(1); m.root.rotation.set(0, 0, 0);
    m.revive();
    this.P.scene.add(m.root);
    return this;
  }
  get pos() { return this.renderPos; }
  oeil(out = new THREE.Vector3()) { return out.copy(this.renderPos).addScaledVector(UP, OEIL); }
  vers(p) { this.look.subVectors(p, this.renderPos).normalize(); return this; }

  /** Trajet en `dur` s vers [x, z, y] ; `saut` : hauteur de cloche ; `ease` : fonction sur 0..1. */
  va(to, dur, { attente = 0, saut = 0, ease = (k) => k, fin } = {}) {
    let a = null; const b = new THREE.Vector3(to[0], (to[2] || 0) + RAYON, to[1]);
    this.P.suite(dur, (t, dt, k) => { a ||= this.renderPos.clone(); const e = ease(k); this.renderPos.lerpVectors(a, b, e); this.renderPos.y += 4 * saut * e * (1 - e); this.body.grounded = this.renderPos.y < this.P.solSous(this.renderPos) + RAYON + .06; if (k >= 1) fin?.(); }, attente);
    return this;
  }
  /** Joue une pose de poulpe.js ; `fx` : lance aussi les effets de la technique du même nom. */
  pose(id, dur, { attente = 0, dir = this.look, fx = false, phase = 0, side = 1 } = {}) {
    this.P.apres(attente, () => {
      Object.assign(this.move, { id, t: 0, phase, side }); this.move.dir.copy(dir).setY(0).normalize();
      if (fx) this.P.fx.move(id, phase, this.renderPos, this.move.dir, this.team === 1 ? EAU_ALLIEE : this.color, this.renderPos, this.P.solSous(this.renderPos), this.but);
      const jeton = this.move.jeton = {};
      this.P.suite(dur, (t, dt, k) => { if (this.move.jeton !== jeton) return; this.move.t = k; if (fx) this.P.fx.wake(this, id, this.hero, this.renderPos); if (k >= 1) this.move.id = null; });
    });
    return this;
  }
  /** Un tir réel de l'arme (mêmes gouttes, même chute, même son de cadence que dans une partie). */
  tire(charge = 0, dir = this.look, w = WEAPONS[this.arme]) {
    const v = _v.copy(dir).clone();
    if (w.spread) { const r = new THREE.Vector3().crossVectors(v, UP).normalize(); v.addScaledVector(r, (Math.random() - .5) * w.spread).addScaledVector(UP, (Math.random() - .5) * w.spread); }
    this.model.fire(this.arme);
    this.P.tirs.launch(this, this.arme, this.oeil(), v.normalize().multiplyScalar(w.speed), charge);
  }
  /** Tire en continu, à la cadence de l'arme et selon son mode, pendant `dur` secondes. */
  mitraille(dur, attente = 0) {
    const w = WEAPONS[this.arme]; let next = 0, charge = 0;
    this.P.suite(dur, (t, dt, k) => {
      if (!this.alive) return;
      this.vise = k < 1; next -= dt;
      if (w.chargeTime) {
        if (next <= 0) { charge = Math.min(1, charge + dt / w.chargeTime); this.charge = charge; if (charge >= 1) { this.tire(1); this.charge = charge = 0; next = w.interval; } }
        if (k >= 1) this.charge = 0;
      } else while (next <= 0) { this.tire(); next += w.interval; }
    }, attente);
    return this;
  }
}

export class Plateau {
  constructor(scene, { taille = [64, 24], px = 32, traces = false } = {}) {
    this.scene = scene;
    this.fx = new FX(scene);
    this.E = this.fx.encre;
    this.combatants = []; this.local = { team: 1 }; // on regarde du côté orange : ses tirs gardent la couleur de l'arme, comme en partie
    this.audio = { play() {} };
    this.tirs = new Projectiles(scene, this.fx, this);
    this.arena = this;
    this.boites = []; this.groupe = new THREE.Group(); scene.add(this.groupe);
    this.time = 0; this.reserve = new Map();
    this.encre = new THREE.Group(); scene.add(this.encre);
    this.sol = new Toile(this.encre, taille[0], taille[1], px); this.sol.m.rotation.x = -Math.PI / 2; this.sol.m.position.y = .012;
    this.murs = [];
    const eau = rgb(EAU_ALLIEE), mienne = rgb(EQUIPE[0]); // l'eau bleue des techniques peint à la couleur de l'équipe
    this.E.peindre = (p, r, c) => this.sol.tache(p.x, -p.z, r, Math.abs(c[0] - eau[0]) + Math.abs(c[2] - eau[2]) < .01 ? mienne : c);
    this.chiffres = null; // (pos, dégâts, mort) : affichage des dégâts, fourni par la page
    if (traces) {
      const g = new THREE.BufferGeometry(); // points de taille fixe à l'écran : lisibles de près comme de loin
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRACES * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRACES * 3), 3));
      this.traces = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uPx: { value: 6 } }, vertexShader: 'attribute vec3 color;uniform float uPx;varying vec3 vC;void main(){vC=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=uPx;}', fragmentShader: 'varying vec3 vC;void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(vC,1.);\n#include <colorspace_fragment>\n}' }));
      this.traces.frustumCulled = false; g.setDrawRange(0, 0); scene.add(this.traces); this.nTrace = this.vuTrace = 0;
    }
  }

  /* --------------------------------------------------- ce que Projectiles attend d'une partie */
  gravityAt(p, out) { out.acc.set(0, -24, 0); return out; }
  raycast(o, d, max = 200) {
    let best = max, n = null;
    if (d.y < -1e-5) { const t = -o.y / d.y; if (t >= 0 && t < best) { best = t; n = [0, 1, 0]; } }
    for (const b of this.boites) {
      if (b.actif === false) continue;
      if (b.rayon) { // sphère
        _v.subVectors(o, b.centre); const B = _v.dot(d), C = _v.lengthSq() - b.rayon * b.rayon, D = B * B - C;
        if (C > 0 && D > 0) { const t = -B - Math.sqrt(D); if (t >= 0 && t < best) { best = t; const q = _v.addScaledVector(d, t).normalize(); n = [q.x, q.y, q.z]; } }
        continue;
      }
      let t0 = 0, t1 = best, axe = -1, s = 0;
      for (let i = 0; i < 3 && t1 >= t0; i++) {
        const O = o.getComponent(i), Dd = d.getComponent(i);
        if (Math.abs(Dd) < 1e-7) { if (O < b.a[i] || O > b.b[i]) t1 = -1; continue; }
        let u = (b.a[i] - O) / Dd, v = (b.b[i] - O) / Dd; const sg = u > v ? 1 : -1; if (u > v) [u, v] = [v, u];
        if (u > t0) { t0 = u; axe = i; s = sg; }
        t1 = Math.min(t1, v);
      }
      if (t1 >= t0 && axe >= 0 && t0 < best) { best = t0; n = [0, 0, 0]; n[axe] = s; }
    }
    if (!n) return null;
    const h = { t: best, point: new THREE.Vector3().copy(o).addScaledVector(d, best), normal: new THREE.Vector3(...n) };
    return h;
  }
  lineOfSight(a, b) { const d = _los.subVectors(b, a), l = d.length(); return !this.raycast(a, d.multiplyScalar(1 / l), l - .05); }
  solSous(p) { return this.raycast(_w.set(p.x, p.y + .2, p.z), DOWN, 40)?.point.y ?? 0; }
  wetHit(team, p, n, r) {
    const c = rgb(EQUIPE[team - 1]);
    if (n.y > .7 && p.y < .4) this.sol.tache(p.x, -p.z, r * .85, c);
    else for (const m of this.murs) if (Math.abs(n.dot(m.n)) > .7) { const q = m.vers(p); if (q) m.toile.tache(q[0], q[1], r * .85, c); }
  }
  onProjectileHit(p, c, dmg, dir) {
    if (!c.alive || c.invincible) return;
    c.vie -= dmg; c.model.hit(); c.model.setHealth(Math.max(0, c.vie) / 100);
    this.chiffres?.(p.pos, dmg, c.vie <= 0);
    this.touche?.(c, dmg, p);
    const choc = p.w?.shock; if (choc) { c.choc = choc.time; c.chocN = choc.ticks; c.chocW = choc; c.chocBy = p.shooter; }
    if (c.vie <= 0 && !c.increvable) this.tuer(c, p.shooter, this.style || 0, dir);
  }
  onExplosion(p, pos, r, dmg) { for (const c of this.combatants) { if (!c.alive || c.team === p.team) continue; const d = c.renderPos.distanceTo(pos); if (d < r + .6) this.onProjectileHit({ pos, shooter: p.shooter }, c, dmg * (1 - d / (r + .6) * .5), _v.subVectors(c.renderPos, pos).normalize()); } }

  /* --------------------------------------------------- mise en scène */
  apres(t, fn) { this.E.apres(t, fn); }
  suite(d, fn, attente) { return this.E.suite(d, fn, attente); }

  acteur(hero, o) {
    let l = this.reserve.get(hero); if (!l) this.reserve.set(hero, l = []);
    let a = l.find((x) => !this.combatants.includes(x));
    if (!a) { a = new Acteur(this, hero); l.push(a); }
    a.init(o); this.combatants.push(a);
    return a;
  }

  /** Bloc plein [x, y, z, largeur, hauteur, profondeur], posé sur y ; `peint` : face avant (z+) ou ouest (x-) qui garde l'encre. */
  bloc([x, y, z, w, h, d], { peint, visible = true, couleur = 0x3a4f9c } = {}) {
    const b = { a: [x - w / 2, y, z - d / 2], b: [x + w / 2, y + h, z + d / 2] };
    if (visible) {
      b.m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: couleur, roughness: .55 }));
      b.m.position.set(x, y + h / 2, z); this.groupe.add(b.m);
      const bord = new THREE.Mesh(new THREE.BoxGeometry(w + .12, .14, d + .12), new THREE.MeshStandardMaterial({ color: 0xfbf4e6, roughness: .5 })); bord.position.set(0, h / 2, 0); b.m.add(bord);
    }
    if (peint) {
      const ouest = peint === 'ouest', t = new Toile(this.groupe, ouest ? d : w, h, 40);
      if (ouest) { t.m.rotation.y = -Math.PI / 2; t.m.position.set(x - w / 2 - .012, y + h / 2, z); } else t.m.position.set(x, y + h / 2, z + d / 2 + .012);
      this.murs.push({ toile: t, n: ouest ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, 1), vers: (p) => { const u = ouest ? p.z - z : p.x - x, v = p.y - y - h / 2; return Math.abs(u) < (ouest ? d : w) / 2 + .5 && Math.abs(ouest ? p.x - (x - w / 2) : p.z - (z + d / 2)) < .5 ? [u, v] : null; } });
      b.toile = t;
    }
    this.boites.push(b);
    return b;
  }

  /** Élimination : `style` choisit l'animation ; le corps suit la déformation prévue par celle-ci. */
  tuer(v, tueur, style = 0, dir = v.look) {
    if (!v.alive) return;
    v.alive = false;
    const k = ELIMINATIONS[style], sol = this.solSous(v.renderPos), d = dir.clone().setY(0).normalize();
    v.corps = { t: 0, dur: k.garde, fn: k.corps, d, base: v.renderPos.clone() };
    k.jouer({ E: this.E, p: v.renderPos.clone(), sol, dir: d, tueur: tueur?.c || v.c, victime: rgb(CREW[v.hero][1]) });
    this.mort?.(v, tueur);
  }

  vide() {
    this.fx.clear(); this.tirs.clear(); this.sol.vide(); this.fx.sprites.ribbons.clear?.();
    for (const a of this.combatants) this.scene.remove(a.model.root);
    this.combatants.length = 0; this.boites.length = 0; this.murs.length = 0; this.style = 0;
    for (const m of [...this.groupe.children]) { m.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); this.groupe.remove(m); }
    if (this.traces) { this.nTrace = this.vuTrace = 0; this.traces.geometry.setDrawRange(0, 0); }
    this.touche = this.mort = null; this.tracer = false;
  }

  update(dt, eye) {
    this.time += dt; GLOBAL_UNIFORMS.uTime.value = this.time;
    this.fx.eye = eye; this.fx.water.eye = eye;
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n; i++) { this.tirs.update(dt / n); if (this.tracer) this._trace(); }
    for (const a of this.combatants) this._acteur(a, dt);
    this.fx.update(dt);
  }

  /** Pointillé du premier tir : blanc en ligne droite, jaune au freinage, orange dans la chute. */
  _trace() {
    for (const p of this.tirs.list) {
      if (!p.lead || p.delay > 0 || p.team !== 1) continue;
      if (p.travelled < (p.tracAt ?? 0) && p.life > dt0) continue;
      if (p.life <= dt0) p.tracAt = 0;
      p.tracAt = p.travelled + .45;
      if (this.nTrace >= TRACES) this.nTrace = 0;
      const w = p.w, late = w.straight ? p.travelled - p.straight : w.gravity * p.life * 6 - .6;
      _col.set(late <= 0 ? 0xffffff : p.vel.length() > (w.free || 0) * 1.15 && w.straight ? 0xffe14a : 0xff7a1f);
      const g = this.traces.geometry, i = this.nTrace++;
      g.attributes.position.setXYZ(i, p.pos.x, p.pos.y, p.pos.z); g.attributes.color.setXYZ(i, _col.r, _col.g, _col.b);
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      g.setDrawRange(0, this.vuTrace = Math.max(this.vuTrace, this.nTrace));
    }
  }

  _acteur(a, dt) {
    const b = a.body, m = a.model;
    if (dt > 1e-5) b.vel.subVectors(a.renderPos, a.avant).divideScalar(dt);
    if (b.vel.lengthSq() > 3600) b.vel.set(0, 0, 0);
    a.avant.copy(a.renderPos);
    if (a.alive) this.fx.glide(a, a.renderPos, dt, this);
    if (a.choc > 0) { a.choc -= dt; if (a.alive) { electrise(this.fx, a, dt, a.choc / a.chocW.time); if (a.chocN > 0 && a.choc < a.chocW.time * (a.chocN - .5) / a.chocW.ticks) { a.chocN--; this.onProjectileHit({ pos: a.renderPos, shooter: a.chocBy }, a, a.chocW.damage, a.look); } } }
    m.update(dt, a.renderPos, UP, a.look, { grounded: b.grounded, move: a.move, glide: b.dive ? 'dive' : b.climb ? 'climb' : b.surf ? 'surf' : null, wall: b.climb ? b.wallN : null, charge: a.gesture || a.charge, aiming: a.vise, protect: a.protege });
    if (a.corps) {
      const c = a.corps, k = Math.min(1, (c.t += dt) / c.dur), o = c.fn(k);
      if (k >= 1) { m.root.visible = false; return; }
      m.root.position.set(c.base.x + (o.x || 0) + c.d.x * (o.avance || 0), c.base.y + (o.y || 0), c.base.z + c.d.z * (o.avance || 0));
      m.root.scale.setScalar(Math.max(.01, o.taille ?? 1));
      m.root.quaternion.setFromAxisAngle(UP, (o.tour || 0) * Math.PI * 2);
      if (o.roule) m.root.quaternion.multiply(_q.setFromAxisAngle(_v.set(c.d.z, 0, -c.d.x), o.roule * Math.PI * 2));
      m.avatar?.setFlash(o.clair ?? Math.max(0, 1 - k * 3) * .8);
    } else m.root.visible = a.visible;
    if (a.contour > 0 || a.marque) { // repéré à travers les murs
      a.marque ||= new THREE.Sprite(new THREE.SpriteMaterial({ map: esprit(), transparent: true, depthTest: false, depthWrite: false }));
      if (!a.marque.parent) { a.marque.renderOrder = 20; m.root.add(a.marque); }
      a.marque.visible = a.contour > 0; a.marque.material.opacity = Math.min(1, a.contour || 0) * .85; a.marque.scale.setScalar(1.35);
    }
  }
}
const _los = new THREE.Vector3(), TRACES = 1600, _w = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), dt0 = 1 / 100;

/** Fiche balistique d'une arme, mesurée en faisant voler un vrai tir : [distance, hauteur, temps, dégâts]. */
export function mesurer(type, charge = 1) {
  const fx = { shed() {}, sources: [] }, pts = [], w = WEAPONS[type];
  const jeu = { arena: { gravityAt: (p, o) => { o.acc.set(0, -24, 0); return o; }, raycast: () => null }, combatants: [], audio: { play() {} }, wetHit() {} };
  const t = new Projectiles(null, fx, jeu), H = RAYON + OEIL, vel = new THREE.Vector3(w.speed, 0, 0);
  if (w.lift) vel.y += w.speed * w.lift;
  const p = t.spawn({ owner: 0, team: 1, weapon: type, pos: new THREE.Vector3(0, H, 0), vel, color: '#fff', charge });
  for (let i = 0; i < 1200 && p.alive && p.pos.y > 0; i++) { pts.push([p.pos.x, p.pos.y, p.life, p.damage]); t.update(1 / 240); }
  return pts;
}
