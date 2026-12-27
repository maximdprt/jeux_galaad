import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), _a = new Vector3();
export const WAVE_WIDTH = 2.1; // demi-largeur de la crête

/**
 * Déferlantes de Perle. Chacun les simule depuis le même départ et le même cap ; elles mouillent leur passage,
 * frappent une fois chaque adversaire (`hit`, lu par game.js) et s'arrêtent contre un obstacle solide.
 */
export class Waves {
  constructor(arena) { this.arena = arena; this.list = arena.waves; }
  clear() { for (const w of this.list) w.dead = true; this.list.length = 0; }

  launch(team, from, dir, def, owner = null) {
    const w = { team, owner, pos: new Vector3(), dir: new Vector3(dir.x, 0, dir.z).normalize(), speed: def.speed, left: def.distance, wet: 0, age: 0, def, hit: new Set(), dead: false, fade: 1 };
    const floor = this.arena.raycast(from, DOWN, 3);
    w.pos.copy(floor ? floor.point : from);
    this.list.push(w);
    this._wet(w);
    return w;
  }

  _wet(w) { this.arena.wet.stamp(w.team, w.pos, UP, 1.5); }

  /** Adversaire pris dans la crête, pour la première fois ? */
  takes(w, c) {
    if (w.dead || c.team === w.team || w.hit.has(c.id)) return false;
    _a.subVectors(c.renderPos, w.pos);
    if (Math.abs(_a.x * w.dir.x + _a.z * w.dir.z) > .95 || Math.abs(_a.x * w.dir.z - _a.z * w.dir.x) > WAVE_WIDTH || _a.y < -.4 || _a.y > 1.9) return false;
    w.hit.add(c.id);
    return true;
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i];
      if (w.dead) { if ((w.fade -= dt * 3.5) <= 0) this.list.splice(i, 1); continue; }
      w.age += dt;
      const step = Math.min(w.left, w.speed * dt);
      _a.copy(w.pos).addScaledVector(UP, .75);
      const wall = this.arena.raycast(_a, w.dir, step + .7);
      if (wall && wall.normal.y < .5) { w.dead = true; continue; }
      _a.addScaledVector(w.dir, step);
      const floor = this.arena.raycast(_a.addScaledVector(UP, .3), DOWN, 5);
      if (!floor) { w.dead = true; continue; }
      w.pos.set(_a.x, Math.max(floor.point.y, w.pos.y - 9 * dt), _a.z);
      w.left -= step;
      if ((w.wet += step) >= .9) { w.wet = 0; this._wet(w); }
      if (w.left <= 0) { this._wet(w); w.dead = true; }
    }
  }
}
