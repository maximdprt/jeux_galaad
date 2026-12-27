import * as THREE from 'three';
import { Tuyau } from '../fx/tuyau.js';
import { marine, skin, PEINTURE } from './fleet.js';
import { WEAPON_MESH_BY_TYPE, fitInstruments, batchWeapon, isArsenal } from './weaponMeshes.js';
import { gesteMarteau } from './poissons.js';
import { Bras, matieresBras } from './bras.js';
import { WEAPONS } from './weapons.js';

/*
 * Vue à la première personne : l'arme tenue par deux tentacules, dans sa propre scène (second passage de rendu).
 * Caméra à l'origine, regard vers -Z. root > corps (chute au KO) > gun (ressorts) > arme ; les tentacules sont
 * enfants de root et rejoignent chaque image les repères gripRear et gripFront de l'arme.
 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (lambda, dt) => 1 - Math.exp(-lambda * dt);

const TYPES = [0, 1, 2, 5, 10, 11, 12, 13, 14, 15];
/*
 * Pose et caractère de chaque arme.
 * pos/rot/scale : repos, en espace caméra. queue : échelle de la queue ou de la crosse (0 = repliée hors champ).
 * recul : [course en m, relevé en rad, pulsation, amortissement, coups] ; pic à environ 1/pulsation seconde.
 */
const POSES = {
  0: { pos: [.29, -.232, -.5], rot: [.05, .1, -.05], scale: .47, queue: 0, recul: [.06, .24, 27, .66] },
  1: { pos: [.38, -.3, -.62], rot: [.06, .15, -.05], scale: .76, queue: 0, recul: [.15, .36, 17, .56] },
  2: { pos: [.35, -.3, -.6], rot: [.045, .17, 0], scale: .8, queue: 0, recul: [.17, .3, 15, .56] },
  5: { pos: [.3, -.255, -.52], rot: [.04, .21, 0], scale: .64, queue: 0, recul: [.038, .08, 32, .74] },
  10: { pos: [.3, -.295, -.53], rot: [.04, .21, 0], scale: .6, queue: 0, recul: [.045, .11, 34, .74, 3] },
  11: { pos: [.42, -.56, -.84], rot: [-.42, .12, -.16], scale: 1.3, queue: 0, recul: [0, 0, 20, .8] },
  12: { pos: [.25, -.215, -.62], rot: [.02, .06, 0], scale: 1.02, queue: 0, recul: [.055, .2, 24, .5] },
  13: { pos: [.33, -.28, -.55], rot: [.02, .22, 0], scale: .7, queue: 0, recul: [-.09, .34, 12, .55] },
  14: { pos: [.16, -.1, -.74], rot: [.14, .55, 0], scale: .74, queue: 0, recul: [-.16, -.85, 9, .6] },
  15: { pos: [.33, -.2, -.66], rot: [.03, .3, 0], scale: .74, queue: 0, recul: [.02, .035, 40, .8] },
};
const RAFALE = .075; // écart des trois tirs de l'Hippocampe (game.js)

// Ressorts : regard x/y, réception, recul (course, relevé, lacet), recul du pistolet gauche, bras retardé x/y
const RX = 0, RY = 1, SOL = 2, REC = 3, REL = 4, LAC = 5, REC2 = 6, REL2 = 7, BX = 8, BY = 9, NB = 10;

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Viewmodel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, .01, 20);
    this.scene.add(new THREE.HemisphereLight(0xa9e6ff, 0x1b3a66, 1.35));
    this._lampe(0xfff0d8, 2.7, -.55, 1.5, .9);  // clé chaude
    this._lampe(0x4fe6ff, 2.2, -1, .55, -1.4);  // contre-jour cyan
    this._lampe(0xcfeaff, .8, .3, .1, 1);       // débouchage côté joueur
    this.scene.environmentIntensity = .75;
    this.tuyau = new Tuyau(this.scene, 1); this.sorti = 0;

    this.root = new THREE.Group();
    this.corps = new THREE.Group();
    this.gun = new THREE.Group();
    this.scene.add(this.root);
    this.root.add(this.corps);
    this.corps.add(this.gun);

    this.color = '#ff7418';
    this.mat = matieresBras(this.color);
    this.droit = new Bras(this.mat, 1);
    this.gauche = new Bras(this.mat, -1);
    this.root.add(this.droit.groupe, this.gauche.groupe);
    const prise = () => ({ epaule: new THREE.Vector3(), sortie: new THREE.Vector3(), centre: new THREE.Vector3(), axe: new THREE.Vector3(0, 1, 0),
      rayon: .03, hauteur: .03, tours: 1.3, serrage: 1, presse: 0, t: 0, gros: .056, moyen: .031, fin: .009 });
    this.priseD = prise();
    this.priseG = prise();
    this.lueur = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lueur.visible = false;
    this.corps.add(this.lueur);

    // ---- état
    this.weapons = [];
    this.weaponIndex = this.shown = 0;
    this.charge = 0;       // écrit par game.js
    this.alt = true;       // Dauphins : true = le prochain tir part à droite
    this.x = new Float32Array(NB);
    this.v = new Float32Array(NB);
    this.t = 0;
    this.phase = 0;        // balancement, avance avec la distance parcourue
    this.allure = 0;
    this.auSol = true;
    this.air = 0;
    this.mort = 0;
    this.visee = 0;
    this.elan = 0;         // mouvement Shift en cours
    this.elanCote = 0;
    this.switchT = 1;
    this.niveau = 1;
    this.recharge = 0;     // 0 garde-main .. 1 tentacule avant sur la soupape
    this.aSec = false;
    this.valve = 0;
    this.pulse = 0;
    this.detente = 0;
    this.rafale = 0;
    this.rafaleT = 0;
    this.depuisTir = 9;
    this.grappin = 'idle';
    this.tendu = 0;
    this.grDir = new THREE.Vector3(0, 0, -1);

    this._ensureWeapon(0);
    this.weapons[0].mesh.visible = true;
    this.setAspect(16 / 9);
    this.update(0, null);
  }

  _lampe(color, intensity, x, y, z) {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    this.scene.add(l);
  }

  // ------------------------------------------------------------------------------------ armes
  _ensureWeapon(slot) {
    const type = TYPES[slot], n = skin(type), old = this.weapons[slot];
    if (old) {
      if (!old.mesh.userData.marine || old.mesh.userData.skin === n) return;
      this._jeter(old);
    }
    let mesh = marine(type, n, true);
    if (!mesh) { // modèle Blender absent, ou ?ancien=1 : arme procédurale, repères déduits de ses prises
      mesh = WEAPON_MESH_BY_TYPE[type](new THREE.Color(this.color), n, { fp: true });
      if (type < 7 && !isArsenal(type)) fitInstruments(mesh, type);
      batchWeapon(mesh);
      const ud = mesh.userData;
      for (const [nom, g] of [['gripRear', ud.grips?.[0]], ['gripFront', ud.grips?.[1]]]) if (g && !ud[nom]) {
        const o = ud[nom] = new THREE.Object3D();
        o.position.copy(g.pos); o.quaternion.setFromUnitVectors(_v.set(0, 1, 0), g.axis); o.userData.rayon = .045;
        mesh.add(o);
      }
    }
    const pose = POSES[type], ud = mesh.userData;
    ud.setCouleur?.(this.color);
    mesh.scale.setScalar(pose.scale);
    mesh.visible = slot === this.shown;
    if (ud.guns) for (const g of ud.guns) if (g.parts.Queue) { g.parts.Queue.visible = pose.queue > 0; g.parts.Queue.scale.setScalar(pose.queue || 1); }
    this.gun.add(mesh);
    const muzzles = ud.muzzles || [ud.muzzle];
    this.weapons[slot] = { mesh, type, pose, muzzles, muzzle: muzzles[0], ink: ud.ink };
  }

  _jeter(w) {
    w.mesh.removeFromParent();
    const ud = w.mesh.userData;
    if (ud.marine) for (const m of ud.ownMats) m.dispose(); // géométries partagées avec les autres poulpes
    else w.mesh.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }

  setAspect(aspect) {
    this.aspect = aspect > 0 ? aspect : 16 / 9;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
    this.ax = clamp(this.aspect / (16 / 9), .5, 1.12); // garde l'arme dans le cadre des écrans étroits
  }

  setEnvironment(texture) { this.scene.environment = texture || null; }

  /** Couleur du héros : celle des tentacules. */
  setPilot(color) { this.mat.teindre('#' + new THREE.Color(color).getHexString()); }
  /** Couleur d'équipe : la peinture du réservoir et les taches qui viennent en tirant. */
  setColor(hex) {
    this.color = '#' + new THREE.Color(hex).getHexString();
    PEINTURE.uPeinture.value.set(hex);
    PEINTURE.uTache.value = 0;
    for (const w of this.weapons) w?.mesh.userData.setCouleur?.(hex);
  }

  /** Skin (0 A, 1 B, 2 C) : _ensureWeapon relit fleet.skin() et reconstruit l'arme si besoin. */
  setSkin(type) {
    const slot = TYPES.indexOf(type);
    if (slot >= 0 && this.weapons[slot]) this._ensureWeapon(slot);
  }

  setWeapon(type) {
    const slot = Math.max(0, TYPES.indexOf(type));
    this._ensureWeapon(slot);
    if (slot === this.weaponIndex) return;
    this.weaponIndex = slot;
    // repart d'où en est l'arme si un changement est déjà en cours
    if (this.switchT >= 1) this.switchT = 0;
    else if (this.switchT > .5) this.switchT = 1 - this.switchT;
  }

  // ---------------------------------------------------------------------------------- actions
  fire() {
    const w = this.weapons[this.shown];
    this.depuisTir = 0;
    PEINTURE.uTache.value = Math.min(.82, PEINTURE.uTache.value + (WEAPONS[w.type]?.interval || .4) * .4);
    this.pulse = 1;
    this.detente = 1;
    const droite = !w.mesh.userData.pistolets || this.alt;
    this._impulsion(w.pose.recul, droite);
    if (w.mesh.userData.pistolets) { this.alt = !this.alt; w.muzzle = w.muzzles[this.alt ? 0 : 1]; }
    this.rafale = (w.pose.recul[4] || 1) - 1;
    this.rafaleT = RAFALE;
  }

  /** Pousse le ressort jusqu'à une course donnée ; un tir suivant remplace l'élan, il ne s'y ajoute pas. */
  _impulsion([course, releve, w], droite) {
    const v = this.v, k = w * Math.E * .82, i = droite ? 0 : REC2 - REC;
    v[REC + i] = Math.max(v[REC + i], course * k);
    v[REL + i] = Math.max(v[REL + i], releve * k);
    v[LAC] = (Math.random() - .5) * releve * k * .5;
    v[BY] += releve * 1.2;
  }

  reload() { this.aSec = true; }

  setGrapple(state) { this.grappin = state; }
  /** Direction de l'ancre en espace caméra (droit devant par défaut). */
  setGrappleDir(x, y, z) { this.grDir.set(x, y, Math.min(z, -.2)).normalize(); }

  /**
   * Bouche du canon en coordonnées monde, ramenée au champ de vision de la caméra de jeu.
   * main : 0 droite, 1 gauche (Dauphins) ; absent = la bouche du prochain tir.
   */
  muzzleWorld(camera, out, main) {
    const w = this.weapons[this.shown], m = main === undefined ? w.muzzle : w.muzzles[main] || w.muzzle;
    m.getWorldPosition(out);
    const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(this.camera.fov * Math.PI / 360);
    out.x *= k; out.y *= k;
    return out.applyQuaternion(camera.quaternion).add(camera.position);
  }

  // ----------------------------------------------------------------------------------- update
  /** Ressort amorti résolu exactement : stable et sans dérive à toute cadence d'image. */
  _ressort(i, w, z, dt, but = 0) {
    const x = this.x[i] - but, v = this.v[i], wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt);
    const c = Math.cos(wd * dt), s = Math.sin(wd * dt), k = (v + z * w * x) / wd;
    this.x[i] = but + e * (x * c + k * s);
    this.v[i] = e * (v * c - (z * w * k + x * wd) * s);
  }

  /**
   * @param s { lookDX, lookDY, speed 0..1, grounded, landed, dead, pressure 0..1 (sinon inkFrac), aiming, move, low 0..1 (ascension) }
   */
  update(dt, s) {
    dt = dt > .05 ? .05 : dt > 0 ? dt : 0;
    s ||= REPOS;
    const { x, v } = this, t = this.t += dt;
    const sol = !!s.grounded, vitesse = clamp(s.speed || 0, 0, 1);

    // ---- regard, sauts, réceptions
    v[RX] -= clamp(s.lookDX || 0, -90, 90) * .0042;
    v[RY] += clamp(s.lookDY || 0, -90, 90) * .0042;
    if (this.auSol && !sol) v[SOL] -= .32;                       // l'arme s'écrase au départ du saut
    if (s.landed > 0) v[SOL] -= clamp(s.landed * .075, .3, 1.25); // et encaisse la réception
    this.auSol = sol;
    this.air += ((sol ? 0 : 1) - this.air) * damp(5, dt);
    this._ressort(RX, 10.5, .62, dt);
    this._ressort(RY, 10.5, .62, dt);
    this._ressort(SOL, 14, .5, dt);
    x[RX] = clamp(x[RX], -.05, .05);
    x[RY] = clamp(x[RY], -.035, .03);
    x[SOL] = clamp(x[SOL], -.085, .03);

    // ---- changement d'arme : baisse, échange hors champ, remonte
    let range = 0;
    if (this.switchT < 1) {
      this.switchT = Math.min(1, this.switchT + dt / .36);
      if (this.switchT >= .5 && this.shown !== this.weaponIndex) {
        this.weapons[this.shown].mesh.visible = false;
        this.shown = this.weaponIndex;
        this.weapons[this.shown].mesh.visible = true;
        x[REC] = x[REL] = v[REC] = v[REL] = x[REC2] = x[REL2] = v[REC2] = v[REL2] = 0;
        this.alt = true;
        this.weapons[this.shown].muzzle = this.weapons[this.shown].muzzles[0];
        this.aSec = false;
      }
      const p = this.switchT;
      range = p < .5 ? smooth(0, .5, p) : 1 - smooth(.5, .92, p);
      if (p > .6) range -= Math.sin((p - .6) / .4 * Math.PI) * .05; // léger dépassement à l'arrivée
    }
    const w = this.weapons[this.shown], ud = w.mesh.userData, pose = w.pose, duo = !!ud.pistolets;

    // ---- recul
    if (this.rafale > 0 && (this.rafaleT -= dt) <= 0) {
      this.rafale--; this.rafaleT += RAFALE; this.pulse = 1;
      this._impulsion(pose.recul, true);
    }
    const [, , rw, rz] = pose.recul;
    this._ressort(REC, rw, rz, dt); this._ressort(REL, rw * .86, rz, dt); this._ressort(LAC, rw * .8, .8, dt);
    if (duo) { this._ressort(REC2, rw, rz, dt); this._ressort(REL2, rw * .86, rz, dt); }
    this.pulse = Math.max(0, this.pulse - dt * 7);
    this.depuisTir += dt;
    PEINTURE.uTache.value = Math.max(0, PEINTURE.uTache.value - dt * .035);
    this.detente += ((this.depuisTir < .09 || this.charge > .02 ? 1 : 0) - this.detente) * damp(this.depuisTir < .09 ? 60 : 16, dt);

    // ---- pression d'eau : niveau, manque, recharge à la soupape
    const pression = clamp(s.pressure ?? s.inkFrac ?? 1, 0, 1), monte = pression > this.niveau + .0005;
    this.niveau += (pression - this.niveau) * damp(monte ? 9 : 16, dt);
    if (pression < .1) this.aSec = true;
    else if (pression > .72 || (this.depuisTir < .1 && pression > .2)) this.aSec = false;
    this.recharge += ((this.aSec ? 1 : 0) - this.recharge) * damp(this.aSec ? 7 : 9, dt);
    const main = this.recharge * (1 - range);
    this.valve += ((this.aSec ? (monte ? .55 + .45 * Math.sin(t * 17) : 1) : this.pulse * .3) - this.valve) * damp(18, dt);
    ud.setPressure?.(.03 + this.niveau * .97);
    ud.animate?.(dt, t, this.charge, this.pulse, -x[RX] * 9 + v[REC] * .25);
    if (ud.guns) for (const g of ud.guns) {
      const c = g.parts.Soupape;
      if (!c) continue;
      c.position.y = c.userData.pivot[1] + this.valve * .02;
      c.rotation.y += dt * main * (monte ? 11 : 3);
    }

    // ---- balancement, posé sur la distance parcourue (une foulée = 3,7 m)
    this.allure += ((sol ? vitesse : 0) - this.allure) * damp(9, dt);
    this.phase += this.allure * 7.8 * dt * TAU / 3.74;
    const calme = 1 - this.visee * .75, a = this.allure * calme;
    const bobX = Math.sin(this.phase) * .013 * a, bobY = -Math.abs(Math.cos(this.phase)) * .013 * a + .006 * a;
    const souffle = Math.sin(t * 1.7) * .0032 * calme, souffle2 = Math.sin(t * 1.1 + .8) * .0018 * calme;

    // ---- viser (140 ms), mouvement Shift
    const but = s.aiming ? 1 : 0;
    this.visee += clamp(but - this.visee, -dt / .14, dt / .14);
    const vis = this.visee * this.visee * (3 - 2 * this.visee);
    const m = s.move, actif = m && m.id != null;
    this.elan += ((actif ? 1 : 0) - this.elan) * damp(actif ? 22 : 9, dt);
    if (actif) this.elanCote += ((m.side || 0) - this.elanCote) * damp(20, dt);
    const el = this.elan, tour = actif ? Math.sin(clamp(m.t || 0, 0, 1) * Math.PI) : 0, cote = this.elanCote * el;

    // ---- KO
    this.mort += ((s.dead ? 1 : 0) - this.mort) * damp(s.dead ? 5 : 8, dt);
    this.bas = (this.bas || 0) + ((s.low || 0) - (this.bas || 0)) * damp(14, dt);
    const k = Math.min(1, this.mort + this.bas * .62);
    this.corps.position.set(0, -.5 * k, .08 * k);
    this.corps.rotation.set(-.62 * k, 0, -.22 * k);
    this.root.visible = this.mort < .985 && !(s.scope > .55); // l'œil dans la lunette : l'arme sort du champ

    // ---- pose de l'arme
    const ch = this.charge, trem = ch > .85 && TYPES[this.shown] !== 11 ? (ch - .85) * .02 : 0, g = this.gun;
    const recul = duo ? 0 : x[REC], releve = duo ? 0 : x[REL];
    g.position.set(
      pose.pos[0] * this.ax * (1 - vis * .3) + bobX + x[RX] + souffle2 + cote * .05 + main * .012 + Math.sin(t * 91) * trem,
      pose.pos[1] + bobY + x[RY] + x[SOL] + souffle + this.air * .008 - range * .36 - el * .035 - tour * .02 - main * .012 + vis * .018 + Math.sin(t * 77) * trem,
      pose.pos[2] + recul + (TYPES[this.shown] === 11 ? 0 : ch * .035) + vis * .045 + range * .06 + el * .045,
    );
    g.rotation.set(
      pose.rot[0] + releve + x[RY] * 1.7 + x[SOL] * 1.3 + this.air * .035 - range * .85 - el * .16 + main * .06 + souffle * 1.6,
      pose.rot[1] * this.ax * (1 - vis * .3) + x[LAC] - x[RX] * 2.1 - bobX * .9 + range * .25 + main * .1 + el * .12,
      pose.rot[2] - x[RX] * 1.7 + bobX * 1.7 + x[LAC] * .5 - range * .35 + main * .16 - cote * .55 - tour * .18,
    );
    // ---- le tuyau de l'Orque descend sous l'écran, vers l'eau
    this.sorti += ((s.boit ? 1 : 0) - this.sorti) * damp(s.boit ? 16 : 12, dt);
    if (this.sorti > .03 && ud.embout) { g.updateWorldMatrix(true, true); ud.embout.getWorldPosition(_v); this.tuyau.put(_v, _w.set(_v.x - .4, -.72, _v.z - .5), this.sorti, s.boit === 2 ? (this.encreTuyau ??= new THREE.Color()).set(this.color) : null, .036, t); }
    this.tuyau.flush();
    if (duo) this._poserPistolets(w, ud);
    if (TYPES[this.shown] === 11) this._marteau(g, ch);
    this.corps.updateMatrixWorld(true);

    this._charge(w, ch);
    this._prises(ud, dt, main, range, duo);
  }

  /** Dauphins : le second pistolet est le miroir du premier, chacun a son recul. */
  _poserPistolets(w, ud) {
    const g = this.gun, e = w.pose.scale, [d, q] = ud.pistolets, x = this.x;
    d.position.set(0, 0, x[REC] / e);
    d.rotation.x = x[REL];
    q.position.set(-2 * g.position.x / e * Math.cos(g.rotation.y), 0, x[REC2] / e - 2 * g.position.x / e * Math.sin(g.rotation.y));
    q.rotation.set(x[REL2], -2 * g.rotation.y, -2 * g.rotation.z);
    q.position.y = 2 * g.position.x / e * Math.sin(g.rotation.z);
  }

  /** Marteau : armé à droite pendant .18 s, balayage vers la gauche, retour. `u` : avancée du geste. */
  _marteau(g, u) {
    if (u <= 0) return;
    const [lacet, roulis, tangage, x, z] = gesteMarteau(u);
    g.position.x += x * .7; g.position.z += z * .6; g.position.y += .05 * Math.sin(Math.min(1, u * 3) * Math.PI);
    g.rotation.x += tangage; g.rotation.y += lacet; g.rotation.z += roulis;
  }

  /** Espadon : la pointe du rostre s'illumine et gonfle avec la charge (Éclipse grossit son astre dans animate). */
  _charge(w, ch) {
    const l = this.lueur;
    l.visible = w.type === 2 && ch > .04;
    if (!l.visible) return;
    w.muzzle.getWorldPosition(l.position);
    this.corps.worldToLocal(l.position);
    l.scale.setScalar(.006 + .016 * ch + (ch >= .99 ? .003 * Math.sin(this.t * 40) : 0));
    l.material.opacity = .35 + .55 * ch;
  }

  _prises(ud, dt, main, range, duo) {
    const x = this.x, D = this.priseD, G = this.priseG, e = this.weapons[this.shown].pose.scale;
    // Les épaules suivent avec retard : le bras plie avant d'accompagner l'arme
    this._ressort(BX, 7, .7, dt, x[RX] * .7);
    this._ressort(BY, 8, .6, dt, x[SOL] * .5 + x[RY] * .5);
    const bas = -.5 * this.mort - range * .22, serre = 1 - this.elan * .25 - this.air * .12;

    D.t = G.t = this.t;
    this._viser(D, ud.gripRear, e);
    D.epaule.set(.47 * this.ax + x[BX], -.52 + x[BY] + bas, -.2);
    D.sortie.set(-.1, .55, -.83);
    D.tours = 1.32; D.hauteur = .05 * e / .52; D.serrage = serre; D.presse = this.detente;
    D.gros = .066; D.moyen = .034; D.fin = .011;
    this.droit.suivre(D);

    const prise = ud.gripFront;
    this.gauche.groupe.visible = !!prise;
    if (!prise) return;
    this._viser(G, prise, e);
    G.epaule.set((duo ? -.47 : -.2) * this.ax + x[BX] * 1.2, -.52 + x[BY] * 1.2 + bas, duo ? -.2 : -.24);
    G.sortie.set(duo ? .1 : .12, .5, -.85);
    G.tours = 1.32; G.hauteur = duo ? D.hauteur : .036; G.serrage = serre * (1 - Math.sin(main * Math.PI) * .7); G.presse = duo ? this.detente : 0;
    G.gros = .066; G.moyen = duo ? .034 : .032; G.fin = .011;
    const c = ud.guns?.[0].parts.Soupape;
    if (!duo && c && main > .002) { // va tourner la soupape
      c.getWorldPosition(_v);
      G.centre.lerp(_v, main);
      G.centre.x -= Math.sin(main * Math.PI) * .07;
      G.axe.lerp(_w.set(0, 1, 0).applyQuaternion(c.getWorldQuaternion(_q)), main).normalize();
      G.rayon += (.02 * e - G.rayon) * main;
      G.hauteur += (.012 - G.hauteur) * main;
      G.moyen += (.022 - G.moyen) * main;
      G.tours += (1.05 - G.tours) * main;
    }
    // Grappin : le tentacule avant lâche l'arme et part vers l'ancre
    const tire = this.grappin === 'shoot' || this.grappin === 'attached' ? 1 : 0;
    this.tendu += (tire - this.tendu) * damp(tire ? 26 : 10, dt);
    if (this.tendu > .002) {
      G.centre.lerp(_v.copy(this.grDir).multiplyScalar(1.6).add(_w.set(-.25, -.15, 0)), this.tendu);
      G.serrage *= 1 - this.tendu * .5;
    }
    this.gauche.suivre(G);
  }

  /** Lit la position et l'axe d'un repère de poignée. */
  _viser(p, repere, e) {
    repere.getWorldPosition(p.centre);
    p.axe.set(0, 1, 0).applyQuaternion(repere.getWorldQuaternion(_q));
    p.rayon = (repere.userData.rayon || .045) * e;
  }

  dispose() {
    for (const w of this.weapons) if (w) this._jeter(w);
    this.droit.dispose(); this.gauche.dispose();
    this.mat.chair.dispose(); this.mat.ventouse.dispose();
  }
}
const REPOS = { grounded: true };
