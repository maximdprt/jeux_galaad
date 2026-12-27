import { touche } from '../game/hitbox.js';
import { WEAPONS } from '../game/weapons.js';
import { TUNE, DEBUG, URLP } from '../config.js';
import { HALF_X, HALF_Z } from '../world/courts.js';

/** Crochet de test (?qa) : petit état sérialisable, graine, réglages en direct. Contrat dans qa/QA.md. */
export function installQA(g) {
  if (!(URLP.has('qa') || DEBUG)) return;
  window.__game = g;
  window.__WEAPONS__ = WEAPONS;
  window.__touche__ = touche;
  const r2 = (v) => Math.round(v * 100) / 100;
  window.__QA__ = {
    state() {
      const c = g.local, p = c?.body.pos;
      const nan = g.combatants.some((o) => !Number.isFinite(o.body.pos.x + o.body.pos.y + o.body.pos.z + o.health));
      return {
        mode: g.mode, match: g.matchState, screen: g.ui.currentScreen ?? null, map: g.mapIndex,
        player: c ? {
          x: r2(p.x), y: r2(p.z), h: r2(p.y), hp: Math.round(c.health), ink: r2(c.pressure), pressure: r2(c.pressure),
          weapon: c.weaponType, skin: c.skin, kills: c.kills, deaths: c.deaths, streak: c.streak,
          move: c.move.id, charges: c.moveCharges, moveCd: r2(c.moveCd),
        } : null,
        alive: c ? c.alive : true,
        over: g.matchState === 'results',
        score: g.pvp?.score ? [...g.pvp.score] : null,
        rule: g.pvp?.rule ?? null,
        enemies: g.combatants.filter((o) => c && o.team !== c.team && o.alive).length,
        bots: g.combatants.length,
        nan,
        fps: Math.round(g.fps || 0),
        errors: g.errors.slice(-5),
        bounds: { minX: -HALF_X, maxX: HALF_X, minY: -HALF_Z, maxY: HALF_Z },
      };
    },
    seed(n) {
      let s = (Number(n) >>> 0) || 1;
      Math.random = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    },
    set(v) { for (const [k, x] of Object.entries(v || {})) if (k in TUNE) TUNE[k] = x; },
    start(o = {}) { g.startSolo({ mapIndex: 0, rule: 1, weapon: 5, hero: 0, ...o }); },
  };
}
