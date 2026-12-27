import { Vector3 } from 'three';

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), _a = new Vector3();
export const WAVE_WIDTH = 2.1; // demi-largeur de la crête

/**
 * Déferlantes de Perle. Chacun les simule depuis le même départ et le même cap ; elles mouillent leur passage
 * et s'effondrent contre le premier obstacle (`choc`). Ni dégâts, ni souffle, ni passager ; la houle de l'Hippocampe,
 * elle, touche une fois chaque adversaire qu'elle atteint (`def.damage`, `def.push`, par `touche`).
 */
export class Waves {
  constructor(arena, touche = null) { this.arena = arena; this.touche = touche; this.corps = []; this.list = arena.waves; }
  clear() { for (const w of this.list) w.dead = true; this.list.length = 0; }

  launch(team, from, dir, def, owner = null) {
    const w = { team, owner, pos: new Vector3(), dir: new Vector3(dir.x, 0, dir.z).normalize(), speed: def.speed, left: def.distance, wet: 0, age: 0, choc: false, def, dead: false, fade: 1, vus: def.damage ? new Set() : null };
    const floor = this.arena.raycast(from, DOWN, 3);
    w.pos.copy(floor ? floor.point : from);
    this.list.push(w);
    this._wet(w);
    return w;
  }

  _wet(w) { this.arena.wet.stamp(w.team, w.pos, UP, 1.5); }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const w = this.list[i];
      if (w.dead) { if ((w.fade -= dt * 3.5) <= 0) this.list.splice(i, 1); continue; }
      w.age += dt;
      const step = Math.min(w.left, w.speed * dt);
      _a.copy(w.pos).addScaledVector(UP, .75);
      const wall = this.arena.raycast(_a, w.dir, step + .7);
      if (wall && wall.normal.y < .5) { w.dead = w.choc = true; continue; }
      _a.addScaledVector(w.dir, step);
      const floor = this.arena.raycast(_a.addScaledVector(UP, .3), DOWN, 5);
      if (!floor) { w.dead = true; continue; }
      w.pos.set(_a.x, Math.max(floor.point.y, w.pos.y - 9 * dt), _a.z);
      w.left -= step;
      if (w.vus) for (const c of this.corps) {
        if (!c.alive || c.team === w.team || w.vus.has(c)) continue;
        const x = c.renderPos.x - w.pos.x, y = c.renderPos.y - w.pos.y, z = c.renderPos.z - w.pos.z, along = x * w.dir.x + z * w.dir.z;
        if (along < -1.1 || along > .9 || y < -.6 || y > 2.1 || Math.abs(x * w.dir.z - z * w.dir.x) > WAVE_WIDTH + .3) continue;
        w.vus.add(c);
        this.touche?.(w, c);
      }
      if ((w.wet += step) >= .9) { w.wet = 0; this._wet(w); }
      if (w.left <= 0) { this._wet(w); w.dead = true; }
    }
  }
}
