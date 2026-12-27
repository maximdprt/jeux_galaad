import { Vector3 } from 'three';
import { ATOUTS, ENCRE } from './moves.js';
import { touche } from './hitbox.js';
import * as FX from '../fx/atouts.js';
import { Tuyau } from '../fx/tuyau.js';

const V = () => new Vector3();
const _a = V(), _d = V(), _n = V();
const DOWN = new Vector3(0, -1, 0), G = 24;
/** Grenade du Requin : rayon et dégâts au centre, puis au bord. */
export const GRENADE = { radius: 3, damage: 60, bord: 25, lancer: 17, meche: .5, vie: 2.4, rebond: .42 };

/**
 * Ce que les capacités d'arme laissent dans le monde : grenades, jets, bulles et portails. Chaque machine les
 * rejoue depuis le même départ ; seule celle du lanceur décide des touches (game._tireurIci), comme pour les tirs.
 */
export class Atouts {
  constructor(fx, game) {
    this.fx = fx; this.game = game;
    this.grenades = []; this.jets = []; this.portails = []; this.nuages = []; this.ondes = [];
    this.tuyau = new Tuyau(game.scene);
    fx.sources?.push(this);
  }

  clear() { this.grenades.length = this.jets.length = this.portails.length = this.nuages.length = this.ondes.length = 0; for (const c of this.game.combatants) c.repere = 0; }

  /** Départ (`phase` 0) ou seconde phase d'une capacité, pour tout le monde. */
  joue(c, id, phase, vu = null) {
    const g = this.game, moi = c.isLocal, pos = vu ? vu.pos : c.isRemote ? c.renderPos : c.body.pos, but = id === 'portail' ? (vu ? vu.pos.clone().add(vu.dir) : c.body.grapple.point.clone()) : null;
    const dir = vu ? vu.dir.clone().normalize() : c.move.dir.clone(); // `vu` : départ exact, reçu du réseau
    FX.depart(this.fx, id, phase, c, pos, dir, this._sol(pos));
    if (phase) return;
    if (id === 'encre') {
      this.nuages.push({ c, team: c.team, color: c.color, pos: pos.clone().setY(Math.max(this._sol(pos), pos.y - 1.4) + 1.05), ne: g.time, graine: Math.random() * 50 });
      return;
    }
    if (id === 'sonar') { this.ondes.push({ team: c.team, pos: pos.clone(), t: 0, vus: new Set() }); return; }
    const oeil = _a.copy(pos).addScaledVector(c.body.up, .3);
    if (id === 'grenade') {
      const right = _d.crossVectors(dir, c.body.up).normalize();
      this.grenades.push({ c, team: c.team, pos: oeil.clone().addScaledVector(right, .3).addScaledVector(dir, .4), vel: dir.clone().multiplyScalar(GRENADE.lancer).add(new Vector3(0, 4.2, 0)), t: 0, contact: -1, spin: 0 });
    } else if (id === 'houle') g.waves.launch(c.team, pos, dir, ATOUTS[10], c);
    else if (id === 'jet') this._jet(c, oeil.clone(), dir, ATOUTS[14]);
    else if (id === 'bouclier') { if (c.isRemote) return; /* suit le drapeau de sa machine (netShield) */ c.shield = ATOUTS[13].shield; c.shieldT = ATOUTS[13].time; }
    else if (id === 'portail') {
      this.portails.push({ c, a: _a.copy(pos).setY(this._sol(pos)).clone(), b: but, t: 0 });
      if (!moi) this.fx.exit(but, c.color);
    }
  }

  /**
   * Un nuage adverse coupe-t-il la vue de `team` entre `a` et `b` ? Le nuage de sa propre équipe reste translucide.
   * Lu par la visée des bots, les étiquettes, le nom sous le viseur et la minicarte.
   */
  voile(a, b, team) {
    const t = this.game.time;
    for (const n of this.nuages) {
      const age = t - n.ne;
      if (n.team === team || age < .12 || age > ENCRE.time - .35) continue;
      _d.subVectors(b, a); const l = _d.lengthSq() || 1, k = Math.min(1, Math.max(0, _n.subVectors(n.pos, a).dot(_d) / l));
      if (_n.copy(a).addScaledVector(_d, k).distanceToSquared(n.pos) < (ENCRE.radius * .84) ** 2) return true;
    }
    return false;
  }

  /** Une gorgée : le bruit, et l'eau du sol aspirée en spirale sous le bout du tuyau. */
  _pompe(c, t) {
    const eau = c.body.under === c.team && c.body.grounded, p = c.renderPos;
    FX.aspire(this.fx, c, p, this._sol(p), t, eau);
    if (t < (c.pompeT ?? 0)) return;
    c.pompeT = t + (eau ? .1 : .2);
    if (c.charge < 1) this.game.audio.play('pompe', { pitch: .7 + c.charge * .9, volume: c.isLocal ? .8 : .5, position: c.isLocal ? undefined : p });
  }

  _sol(p) { return this.game.arena.raycast(p, DOWN, 14)?.point.y ?? p.y - .55; }

  _jet(c, from, dir, def) {
    const g = this.game, mur = g.arena.raycast(from, dir, def.reach), l = mur ? mur.t : def.reach;
    this.jets.push({ c, from, dir, l, t: 0 });
    for (const o of g.combatants) {
      if (!o.alive || o.team === c.team) continue;
      const h = touche(o, from, _a.copy(from).addScaledVector(dir, l), def.width, g.time); if (!h) continue;
      const along = h.t * l;
      const p = _a.copy(from).addScaledVector(dir, along).clone();
      this.fx.hitBody(p, dir, o.color, c.color, 1.2);
      g.onProjectileHit({ owner: c.id, shooter: c, team: c.team, weapon: 14, atout: true, pos: p, vel: dir }, o, def.damage, dir.clone());
      g.pousse(o, dir, 6, 2.5);
    }
    for (let d = 1; d < l; d += 1.1) { // il peint une ligne droite sous lui
      const s = g.arena.raycast(_a.copy(from).addScaledVector(dir, d), DOWN, 3.5);
      if (s) g.wetHit(c.team, s.point, s.normal, .8);
    }
    if (mur) { g.wetHit(c.team, mur.point, mur.normal, 1.3); this.fx.impact(mur.point, mur.normal, c.color, 14); }
  }

  update(dt) {
    const g = this.game, { arena } = g;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const b = this.grenades[i];
      b.t += dt; b.spin += dt * 14;
      if (b.contact >= 0) b.contact += dt;
      b.vel.y -= G * dt;
      (b.avant ??= new Vector3()).copy(b.pos);
      const pas = b.vel.length() * dt;
      let boum = b.t > GRENADE.vie || b.contact > GRENADE.meche;
      if (pas > 1e-5) {
        const hit = arena.raycast(b.pos, _d.copy(b.vel).normalize(), pas + .16);
        if (hit) {
          b.pos.copy(hit.point).addScaledVector(hit.normal, .17);
          const n = b.vel.dot(hit.normal);
          b.vel.addScaledVector(hit.normal, -n * (1 + GRENADE.rebond));
          b.vel.multiplyScalar(hit.normal.y > .6 ? .62 : .8);
          if (b.contact < 0) { b.contact = 0; g.audio.play('impact-decor', { position: b.pos }); }
        } else b.pos.addScaledVector(b.vel, dt);
      }
      for (const o of g.combatants) if (o.alive && o.team !== b.team && o.renderPos.distanceTo(b.pos) < 1.9 && touche(o, b.avant ?? b.pos, b.pos, .2, g.time)) { boum = true; break; }
      if (!boum) continue;
      this.grenades.splice(i, 1);
      this._eclate(b);
    }
    for (let i = this.nuages.length - 1; i >= 0; i--) if (g.time - this.nuages[i].ne > ENCRE.time + 3.5) this.nuages.splice(i, 1); // gardé un peu pour la revue
    for (let i = this.jets.length - 1; i >= 0; i--) if ((this.jets[i].t += dt) > .5) this.jets.splice(i, 1);
    for (let i = this.ondes.length - 1; i >= 0; i--) { // le sonar révèle au passage de l'onde, pour l'équipe du joueur
      const o = this.ondes[i], def = ATOUTS[2]; o.t += dt;
      for (const e of g.combatants) {
        if (!e.alive || e.team === o.team || o.vus.has(e.id) || e.renderPos.distanceTo(o.pos) > Math.min(def.radius, o.t * def.speed)) continue;
        o.vus.add(e.id);
        if (g.local?.team !== o.team) { if (e === g.local) g.audio.play('ping', { pitch: .6 }); continue; }
        e.repere = g.time + def.time; this.fx.encre.anneau(e.renderPos.clone(), .3, 1.5, .5, [1, 1, 1]); g.audio.play('ping', { position: e.renderPos });
      }
      if (o.t * def.speed > def.radius) this.ondes.splice(i, 1);
    }
    for (const c of g.combatants) c.model?.avatar?.reperer?.(c.alive && c.repere > g.time && c.team !== g.local?.team);
    for (let i = this.portails.length - 1; i >= 0; i--) if ((this.portails[i].t += dt) > ATOUTS[12].duration + .35) this.portails.splice(i, 1);
    for (const c of g.combatants) if (c.shieldT > 0 && !c.isRemote && ((c.shieldT -= dt) <= 0 || !c.alive)) this.brise(c, false);
  }

  _eclate(b) {
    const g = this.game, { c } = b, sol = g.arena.raycast(_a.copy(b.pos).setY(b.pos.y + .1), DOWN, 2);
    if (sol) g.wetHit(b.team, sol.point, sol.normal, 2.3);
    FX.eclat(this.fx, b.pos, sol ? sol.point.y : b.pos.y - .3, c.color);
    for (const o of g.combatants) {
      if (!o.alive || o.team === b.team) continue;
      const d = Math.max(0, o.renderPos.distanceTo(b.pos) - o.body.radius);
      if (d > GRENADE.radius || !g.arena.lineOfSight(_a.copy(b.pos).setY(b.pos.y + .15), o.renderPos)) continue;
      const dir = _n.subVectors(o.renderPos, b.pos).setY(0).normalize().clone(), k = Math.min(1, Math.max(0, d - .6) / (GRENADE.radius - .6));
      g.onProjectileHit({ owner: c.id, shooter: c, team: b.team, weapon: 5, atout: true, pos: b.pos, vel: dir }, o, Math.round(GRENADE.damage + (GRENADE.bord - GRENADE.damage) * k), dir);
      g.pousse(o, dir, 6 * (1 - k * .5), 4);
    }
    const pres = g.local ? g.local.renderPos.distanceTo(b.pos) : 99;
    g.trauma = Math.min(1, g.trauma + Math.max(0, 1 - pres / 11) * .45);
    g.audio.play('explosion', { position: b.pos, intensity: .55 });
  }

  /** La bulle disparaît : `cassee` par des tirs, ou au bout de son temps. */
  brise(c, cassee) {
    c.shield = c.shieldT = 0;
    FX.bulleEclate(this.fx, c.renderPos, c.color, cassee);
    this.game.audio.play('impact-decor', { position: c.renderPos });
  }

  draw(water, fx) {
    const g = this.game, vu = this.cache ? g.killcam.t : g.time;
    for (const n of this.nuages) FX.nuage(fx, n, vu - n.ne, ENCRE, this.cache ? 1 : n.team === g.local?.team ? .38 : 1);
    if (this.cache) { this.tuyau.flush(); return; }
    const t = g.time;
    for (const c of g.combatants) { // tuyaux des Orques qui boivent
      const boit = c.alive && c.weaponType === 15 && c.charging, dt = Math.min(.05, Math.max(0, t - (c.tuyauT ?? t))); c.tuyauT = t;
      c.tuyau = (c.tuyau || 0) + ((boit ? 1 : 0) - (c.tuyau || 0)) * (1 - Math.exp(-15 * dt));
      if (boit) this._pompe(c, t);
      if (c.tuyau < .04 || c.isLocal || !c.model?.root.visible || !c.model.emboutWorld(_a)) continue;
      const sol = g.arena.raycast(_a, DOWN, 2.6);
      FX.tuyau(this.tuyau, _a, _d.set(_a.x + c.look.x * .55, sol ? sol.point.y : _a.y - 1.1, _a.z + c.look.z * .55), c, t, c.body.under === c.team && !!sol);
    }
    this.tuyau.flush();
    for (const b of this.grenades) FX.grenade(fx, b, t);
    for (const j of this.jets) FX.jet(fx, j, t);
    for (const w of g.waves.list) if (w.vus) FX.houle(fx, w, t);
    for (const p of this.portails) FX.portail(fx, p, t, ATOUTS[12].duration);
    for (const c of this.game.combatants) {
      if (!c.alive || c.dummy) continue;
      if (c.shieldT > 0 && !c.isLocal) FX.bulle(fx, c, t);
      if (c.move.id === 'plane') FX.ailes(fx, c, t);
    }
  }
}
