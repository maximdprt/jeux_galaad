import { Vector3 } from 'three';
import { ATOUTS } from './moves.js';
import * as FX from '../fx/atouts.js';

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
    this.grenades = []; this.jets = []; this.portails = [];
    fx.sources?.push(this);
  }

  clear() { this.grenades.length = this.jets.length = this.portails.length = 0; }

  /** Départ (`phase` 0) ou seconde phase d'une capacité, pour tout le monde. */
  joue(c, id, phase) {
    const g = this.game, moi = c.isLocal, pos = c.isRemote ? c.renderPos : c.body.pos, dir = c.move.dir.clone();
    FX.depart(this.fx, id, phase, c, pos, dir, this._sol(pos));
    if (phase) return;
    const oeil = _a.copy(pos).addScaledVector(c.body.up, .3);
    if (id === 'grenade') {
      const right = _d.crossVectors(dir, c.body.up).normalize();
      this.grenades.push({ c, team: c.team, pos: oeil.clone().addScaledVector(right, .3).addScaledVector(dir, .4), vel: dir.clone().multiplyScalar(GRENADE.lancer).add(new Vector3(0, 4.2, 0)), t: 0, contact: -1, spin: 0 });
    } else if (id === 'houle') g.waves.launch(c.team, pos, dir, ATOUTS[10], c);
    else if (id === 'jet') this._jet(c, oeil.clone(), dir, ATOUTS[14]);
    else if (id === 'bouclier') { c.shield = ATOUTS[13].shield; c.shieldT = ATOUTS[13].time; }
    else if (id === 'portail') {
      const but = c.body.grapple.point.clone();
      this.portails.push({ c, a: _a.copy(pos).setY(this._sol(pos)).clone(), b: but, t: 0 });
      if (!moi) this.fx.exit(but, c.color);
    }
  }

  _sol(p) { return this.game.arena.raycast(p, DOWN, 14)?.point.y ?? p.y - .55; }

  _jet(c, from, dir, def) {
    const g = this.game, mur = g.arena.raycast(from, dir, def.reach), l = mur ? mur.t : def.reach;
    this.jets.push({ c, from, dir, l, t: 0 });
    for (const o of g.combatants) {
      if (!o.alive || o.team === c.team) continue;
      const along = _d.subVectors(o.renderPos, from).dot(dir);
      if (along < 0 || along > l + .4 || _d.lengthSq() - along * along > (def.width + o.body.radius) ** 2) continue;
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
      for (const o of g.combatants) if (o.alive && o.team !== b.team && o.renderPos.distanceTo(b.pos) < o.body.radius + .3) { boum = true; break; }
      if (!boum) continue;
      this.grenades.splice(i, 1);
      this._eclate(b);
    }
    for (let i = this.jets.length - 1; i >= 0; i--) if ((this.jets[i].t += dt) > .5) this.jets.splice(i, 1);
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
    if (this.cache) return;
    const t = this.game.time;
    for (const b of this.grenades) FX.grenade(fx, b, t);
    for (const j of this.jets) FX.jet(fx, j, t);
    for (const p of this.portails) FX.portail(fx, p, t, ATOUTS[12].duration);
    for (const c of this.game.combatants) {
      if (!c.alive || c.dummy) continue;
      if (c.shieldT > 0 && !c.isLocal) FX.bulle(fx, c, t);
      if (c.move.id === 'plane') FX.ailes(fx, c, t);
    }
  }
}
