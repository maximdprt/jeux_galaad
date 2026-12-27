import { Vector3 } from 'three';

/**
 * Les huit techniques de la touche E (brief Gravipoulpe — Mobilité) : une seule équipée par pilote.
 * Surf, ascension et balancier appartiennent à tous et vivent dans body.js.
 * `TECHS` décrit, `Mover` exécute dans le pas fixe de Body, à l'identique pour joueurs et bots.
 * Une technique impossible est refusée sans rien dépenser.
 */
const T = (id, name, desc, cooldown, duration, more = {}) => ({ id, name, desc, cooldown, duration, ...more });

export const TECHS = [
  [ // Volt
    T('demitour', 'Demi-tour', 'En surf, tourne d’un coup vers ta direction en gardant ton élan. Sans direction, tu repars en arrière.', 3, .16),
    T('tornade', 'Tornade', 'Au sol, repousse une fois les adversaires à moins de 3 m.', 8, .5, { radius: 3, push: 11 }),
  ],
  [ // Perle
    T('vague', 'Déferlante', 'Au sol, pousse une vague vers ton viseur. Elle roule sur 10 m et laisse ton eau derrière elle.', 16, .3, { distance: 10, speed: 10.5 }),
    T('tunnel', 'Tunnel d’eau', 'Depuis une flaque alliée, vise une autre flaque alliée à moins de 10 m : tu ressors là-bas.', 12, .4, { distance: 10 }),
  ],
  [ // Atlas
    T('meteore', 'Plongeon météore', 'À plus de 2 m du sol, tombe comme une pierre en salto avant. L’impact repousse à 3 m et laisse une flaque.', 8, 1, { radius: 3, push: 11, speed: 34, height: 2, puddle: 2.6 }),
    T('rebond', 'Rebond hydraulique', 'Une bulle se gonfle sous toi. Espace quand elle s’écrase : grand bond.', 6, .8, { open: .28, close: .72, jump: 16.6 }),
  ],
  [ // Nimbus
    T('propulsion', 'Propulsion dorsale', 'En vol, maintiens pour te pousser vers ton viseur, 1,5 s au plus. Consomme ta pression.', 6, 1.5, { hold: true, cost: .3, speed: 11 }),
  ],
  [ // Raja
    T('ventouses', 'Ventouses', 'Sous une plateforme, maintiens pour rester collé 3 s. Tirer te décroche.', 5, 3, { hold: true, reach: 2.2 }),
  ],
];

/**
 * Atouts : une capacité par arme, sur sa propre touche (F), exécutée par un second `Mover`. Même table que les
 * techniques : `charges` emplacements qui reviennent un par un, `aim` pour viser où regarde le joueur.
 */
export const ATOUTS = {
  0: T('roulade', 'Double roulade', 'Deux roulades d’affilée, dans la direction où tu vas. Tu peux tirer juste après.', 3.2, .34, { charges: 2, speed: 13.5 }),
  5: T('grenade', 'Grenade à eau', 'Lance une grenade qui rebondit une fois puis éclate : jusqu’à 60 dégâts sur 3 m.', 5, .24, { aim: true }),
  10: T('houle', 'Houle', 'Une vague part devant toi sur 12 m. Elle pousse et fait 30 dégâts.', 9, .3, { aim: true, distance: 12, speed: 12.5, damage: 30, push: 9 }),
  1: T('plane', 'Vol plané', 'En l’air, garde Espace : tes ailes s’ouvrent et tu planes jusqu’à 3 s.', 3, 3, { hold: true, fall: 1.7, speed: 9.4 }),
  2: T('bond', 'Bond de l’Espadon', 'Un saut énorme, à 9 m de haut, vers où tu vas.', 7, .3, { jump: 20.6, run: 9 }),
  11: T('ruee', 'Ruée', 'Fonce de 6 m droit devant. Enchaîne avec un coup.', 4, .26, { speed: 23 }),
  12: T('portail', 'Portail', 'Vise le sol à 20 m au plus : un portail s’ouvre sous toi et te ressort là-bas.', 12, 1.1, { aim: true, distance: 20 }),
  13: T('bouclier', 'Bulle bouclier', 'Une bulle absorbe 50 dégâts pendant 4 s.', 12, .3, { shield: 50, time: 4 }),
  14: T('jet', 'Jet droit', 'Un jet d’eau tout droit sur 16 m : 30 dégâts à tout ce qu’il traverse.', 7, .42, { aim: true, reach: 16, damage: 30, width: .45 }),
};
export const atoutOf = (weapon) => ATOUTS[weapon] ?? ATOUTS[5];

/** Fuite du poulpe, commune à tous (C) : il lâche un nuage d'encre à sa place et file en arrière. Troisième `Mover`. */
export const ENCRE = T('encre', 'Nuage d’encre', 'Lâche un nuage noir et file 7 m en arrière. Les adversaires ne voient rien au travers pendant 4 s.', 9, .36, { speed: 21, radius: 2.7, time: 4 });

const LIST = [...TECHS.flat(), ...[0, 5, 10, 1, 2, 11, 12, 13, 14].map((w) => ATOUTS[w]), ENCRE]; // l'ordre est celui du réseau
/** Technique d'un pilote ; un choix inconnu donne celle par défaut. */
export function techOf(hero, choice = 0) {
  const list = TECHS[hero] ?? TECHS[0];
  return list[choice] ?? list[0];
}
/** Numéro réseau d'une technique (1 à 8) ou d'un atout (9 à 17), 18 pour l'encre, 0 sinon. */
export const techNumber = (id) => LIST.findIndex((m) => m.id === id) + 1;
export const techByNumber = (n) => LIST[n - 1] ?? null;
export const techById = (id) => LIST.find((m) => m.id === id) ?? null;

export const TECH_BUFFER = .09;

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const _a = new Vector3();
const _b = new Vector3();

export class Mover {
  constructor(body, atout = false) {
    this.body = body;
    this.atout = atout;
    this.def = TECHS[0][0];
    /** Lu par les modèles, l'interface et le réseau. */
    this.state = { id: null, t: 0, dir: new Vector3(0, 0, -1), side: 0, phase: 0, chute: 0 };
    this.rate = 1; // vitesse de recharge (passif de Volt)
    this.goal = new Vector3(); // cap du demi-tour, sortie du tunnel, point collé
    this.want = new Vector3();
    this.reset();
  }

  equip(def) {
    if (def === this.def) return;
    this.def = def;
    this.reset();
  }

  reset() {
    this._stop();
    this.charges = this.max;
    this.cd = 0;
    this.buffer = 0;
  }

  get active() { return this.state.id !== null; }
  get max() { return this.def?.charges ?? 1; }
  get cdMax() { return this.def.cooldown; }
  get allowsJump() { return !this.active || this.def.id === 'propulsion' || this.def.id === 'plane'; }

  _stop() {
    const s = this.state;
    s.id = null;
    s.t = 0;
    s.phase = 0;
    s.side = 0;
    this.elapsed = 0;
    this.length = this.def?.duration ?? 1;
    /** `ownsXZ` : la technique impose la vitesse horizontale. `ownsY` : aussi la verticale, sans gravité. */
    this.ownsXZ = false;
    this.ownsY = false;
  }

  /** Interruption extérieure : tremplin, élimination, tir sous les ventouses. */
  cancel() {
    if (this.active) this._finish();
    this.buffer = 0;
  }

  _finish(spent = true) {
    if (!this.active) return;
    this._stop();
    if (!spent) this.charges = Math.min(this.max, this.charges + 1);
    else if (this.cd <= 0) this.cd = this.def.cooldown;
    this.body.events.push({ type: 'moveEnd', id: this.def.id });
  }

  _deny(why) { this.body.events.push({ type: 'moveDenied', id: this.def.id, why }); return false; }

  /** Avant l'intégration. `inp` : { wish, wishLen, fwd, look, eye, held, pressed, jumpPressed }. */
  before(inp, arena, dt) {
    const { body } = this;
    if (inp.pressed) this.buffer = TECH_BUFFER + dt;
    this.buffer = Math.max(0, this.buffer - dt);
    if (this.cd > 0) this.cd = Math.max(0, this.cd - dt * this.rate);
    if (this.charges < this.max && this.cd <= 0 && !this.active) {
      this.charges++;
      if (this.charges < this.max) this.cd = this.def.cooldown;
      body.events.push({ type: 'moveReady', atout: this.atout });
    }
    if (this.buffer > 0 && !this.active && !body.occupe && this.charges > 0) {
      this.buffer = 0;
      this._begin(inp, arena);
    }
    this.want.set(0, 0, 0);
    if (this.active) this._drive(inp, arena, dt);
  }

  _begin(inp, arena) {
    const { body, def, state } = this;
    state.side = 0;
    state.phase = 0;
    state.dir.copy(inp.wishLen > .1 ? inp.wish : inp.fwd).setY(0).normalize();
    this.length = def.duration;
    if (!this['_' + def.id](inp, arena, def, state.dir)) return;
    this.charges--;
    this.elapsed = 0;
    state.id = def.id;
    state.t = 0;
    body.climb = false;
    if (def.id !== 'tunnel' && def.id !== 'grenade' && def.id !== 'jet' && def.id !== 'bouclier') body.releaseGrapple();
    body.events.push({ type: 'move', id: def.id, phase: 0 });
  }

  /* ---- conditions de départ */

  _demitour(inp, arena, def, dir) {
    const { body } = this;
    if (!body.surf || !body.grounded) return this._deny('Demi-tour : glisse d’abord avec Maj');
    this.from = Math.atan2(body.vel.x, body.vel.z);
    this.pace = Math.max(Math.hypot(body.vel.x, body.vel.z), body.surfSpeed);
    if (inp.wishLen > .1) this.goal.copy(inp.wish); else this.goal.set(-body.vel.x, 0, -body.vel.z);
    if (this.goal.lengthSq() < .01) this.goal.copy(inp.fwd).negate();
    this.goal.setY(0).normalize();
    let turn = Math.atan2(this.goal.x, this.goal.z) - this.from;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.turn = turn;
    this.state.side = turn < 0 ? 1 : -1;
    dir.set(Math.sin(this.from), 0, Math.cos(this.from));
    this.ownsXZ = true;
    return true;
  }

  _tornade() { return this.body.grounded || this._deny('Tornade : il faut être au sol'); }

  _vague(inp, arena, def, dir) {
    if (!this.body.grounded) return this._deny('Vague : il faut être au sol');
    dir.copy(inp.look).setY(0);
    if (dir.lengthSq() < 1e-4) dir.copy(inp.fwd);
    dir.normalize();
    const wall = arena.raycast(_a.copy(this.body.pos).addScaledVector(UP, .3), dir, 2.2);
    return !(wall && wall.normal.y < .5) || this._deny('Vague : passage bloqué');
  }

  _tunnel(inp, arena, def, dir) {
    const { body } = this;
    if (!body.grounded || body.under !== body.team) return this._deny('Tunnel : pars d’une flaque alliée');
    if (!this._findExit(inp, arena, def)) return this._deny('Tunnel : vise une flaque alliée dégagée, à moins de 10 m');
    dir.subVectors(this.goal, body.pos).setY(0).normalize();
    this.ownsXZ = this.ownsY = true;
    // annonce : la sortie part aussi sur le réseau par le point du grappin, libre à cet instant
    body.grapple.state = 'idle';
    body.grapple.point.copy(this.goal);
    return true;
  }

  _findExit(inp, arena, def) {
    const { body } = this, hit = arena.raycast(inp.eye, inp.look, def.distance + 3);
    if (!hit || hit.normal.y < .7) return false;
    this.goal.copy(hit.point);
    return arena.wet?.at(hit.point.x, hit.point.y + .05, hit.point.z) === body.team && arena.tunnelAllowed(_a.copy(body.pos).addScaledVector(UP, -body.radius), hit.point, body.team);
  }

  _meteore(inp, arena, def, dir) {
    const { body } = this, floor = arena.raycast(body.pos, DOWN, 60);
    if (body.grounded || !floor || floor.t - body.radius < def.height) return this._deny('Météore : il faut être à plus de 2 m du sol');
    dir.set(0, -1, 0);
    this.haut = floor.t - body.radius;
    this.state.chute = 0;
    this.ownsY = true;
    return true;
  }

  _rebond() {
    if (!this.body.grounded) return this._deny('Rebond : il faut être au sol');
    this.ownsXZ = true;
    return true;
  }

  _propulsion() {
    const { body } = this;
    if (body.grounded) return this._deny('Propulsion : saute d’abord');
    if (body.tank && body.tank.pressure < .03) return this._deny('Propulsion : réservoir vide');
    return true;
  }

  _ventouses(inp, arena, def) {
    const { body } = this, roof = arena.raycast(body.pos, UP, def.reach + body.radius);
    if (!roof || roof.normal.y > -.6) return this._deny('Ventouses : approche-toi du dessous d’une plateforme');
    this.goal.copy(roof.point).addScaledVector(UP, -.56);
    this.ownsXZ = this.ownsY = true;
    return true;
  }

  /* ---- atouts d'arme */

  /** Toujours loin de ce qu'il regarde ; les touches de côté l'inclinent. */
  _encre(inp, arena, def, dir) {
    const cote = inp.wishLen > .1 ? inp.wish.dot(inp.right) * inp.wishLen : 0;
    dir.copy(inp.fwd).negate().addScaledVector(inp.right, cote * .8).setY(0).normalize();
    this.ownsXZ = true;
    this.body.vel.y = this.body.grounded ? 3.4 : Math.max(this.body.vel.y, 2);
    this.body.leaveGround();
    return true;
  }

  _roulade(inp, arena, def, dir) {
    // de côté par rapport au regard : la roulade penche vers sa droite ou sa gauche
    this.state.side = dir.x * -inp.fwd.z + dir.z * inp.fwd.x > .3 ? 1 : dir.x * -inp.fwd.z + dir.z * inp.fwd.x < -.3 ? -1 : 0;
    this.ownsXZ = true;
    this.body.vel.y = this.body.grounded ? 2.6 : Math.max(this.body.vel.y, 1.5);
    this.body.leaveGround();
    return true;
  }

  _vise(inp, dir) { dir.copy(inp.look).normalize(); return true; }
  _grenade(inp, arena, def, dir) { return this._vise(inp, dir); }
  _jet(inp, arena, def, dir) { return this._vise(inp, dir); }
  _bouclier() { return true; }

  _houle(inp, arena, def, dir) {
    if (!this.body.grounded && !arena.raycast(this.body.pos, DOWN, 2.4)) return this._deny('Houle : trop haut, rapproche-toi du sol');
    dir.copy(inp.look).setY(0);
    if (dir.lengthSq() < 1e-4) dir.copy(inp.fwd);
    dir.normalize();
    return true;
  }

  _plane() {
    const { body } = this;
    if (body.grounded || body.climb || body.grapple.state === 'attached') return false;
    return true;
  }

  _bond(inp, arena, def, dir) {
    const { body } = this;
    body.vel.y = def.jump;
    if (inp.wishLen > .1) { body.vel.x = inp.wish.x * def.run; body.vel.z = inp.wish.z * def.run; }
    body.leaveGround();
    body.launched = true; // ni écourté, ni freiné par le relâchement d'Espace
    body.airUsed = body.extraUsed = false;
    dir.set(inp.wishLen > .1 ? inp.wish.x : inp.fwd.x, 0, inp.wishLen > .1 ? inp.wish.z : inp.fwd.z).normalize();
    return true;
  }

  _ruee() {
    this.ownsXZ = true;
    this.body.vel.y = Math.max(this.body.vel.y, 0);
    return true;
  }

  _portail(inp, arena, def, dir) {
    const { body } = this, hit = arena.raycast(inp.eye, inp.look, def.distance);
    if (!hit) return this._deny('Portail : vise le sol, à 20 m au plus');
    this.goal.copy(hit.point);
    if (hit.normal.y < .7) { // un mur : on redescend au pied, juste devant
      _a.copy(hit.point).addScaledVector(hit.normal, .9);
      const sol = arena.raycast(_a, DOWN, 12);
      if (!sol || sol.normal.y < .7) return this._deny('Portail : pas de sol à cet endroit');
      this.goal.copy(sol.point);
    }
    for (let i = 0; !this._place(arena); i++) { // trop près d'un mur ou de quelqu'un : la sortie recule vers lui, trois mètres au plus
      _b.subVectors(body.pos, this.goal).setY(0).normalize();
      const sol = i < 6 && arena.raycast(_a.copy(this.goal).addScaledVector(_b, .5).addScaledVector(UP, 1), DOWN, 4);
      if (!sol || sol.normal.y < .7) return this._deny('Portail : pas la place de ressortir ici');
      this.goal.copy(sol.point);
    }
    if (this.goal.distanceTo(body.pos) < 2) return this._deny('Portail : vise plus loin');
    dir.subVectors(this.goal, body.pos).setY(0).normalize();
    this.ownsXZ = this.ownsY = true;
    body.grapple.state = 'idle';
    body.grapple.point.copy(this.goal); // la sortie voyage sur le réseau avec ce point, libre à cet instant
    return true;
  }

  /** Un corps debout tient-il au point visé, hors de la base adverse ? */
  _place(arena) {
    const g = this.goal;
    return !arena.volumes.blocked(g.x, g.y + .6, g.z, .5) && (this.body.team === 1 ? g.z > -33 : g.z < 33) && !arena.occupied?.(g, this.body);
  }

  /* ---- déroulé */

  _drive(inp, arena, dt) {
    const { body, def, state, want } = this;
    this.elapsed += dt;
    const u = state.t = Math.min(1, this.elapsed / this.length);
    switch (def.id) {
      case 'demitour': {
        const a = this.from + this.turn * u * (2 - u);
        state.dir.set(Math.sin(a), 0, Math.cos(a));
        want.copy(state.dir).multiplyScalar(this.pace * dt);
        break;
      }
      case 'tunnel':
        if (u >= 1) this._surface(arena);
        break;
      case 'meteore':
        if (!state.phase) {
          want.y = -def.speed * dt;
          const floor = arena.raycast(body.pos, DOWN, 60); // part de la chute déjà faite : le salto du modèle s'y cale
          state.chute = floor ? Math.min(1, Math.max(0, 1 - (floor.t - body.radius) / this.haut)) : 0;
        } else this.ownsY = false;
        break;
      case 'rebond':
        if (inp.jumpPressed) {
          const good = u >= def.open && u <= def.close;
          this._finish();
          body.jumpBuffer = 0;
          body.vel.y = good ? def.jump : 10.5;
          body.leaveGround();
          body.launched = good;
          body.jumping = !good;
          body.events.push({ type: good ? 'bigJump' : 'jump' });
          return;
        }
        break;
      case 'propulsion': {
        const tank = body.tank;
        if (tank) {
          tank.pressure = Math.max(0, tank.pressure - def.cost / def.duration * dt);
          tank.pressureT = Math.max(tank.pressureT, .3);
        }
        if (!inp.held || (tank && tank.pressure <= 0)) return this._finish();
        // poussée orientée : le regard donne le cap, avec toujours un peu de portance
        _a.copy(inp.look).addScaledVector(UP, .55);
        if (inp.wishLen > .1) _a.addScaledVector(inp.wish, .6);
        _a.normalize();
        state.dir.copy(_a);
        body.vel.lerp(_b.copy(_a).multiplyScalar(def.speed), 1 - Math.exp(-4.5 * dt));
        break;
      }
      case 'roulade': want.copy(state.dir).multiplyScalar(def.speed * (1.18 - .5 * u) * dt); break;
      case 'encre': want.copy(state.dir).multiplyScalar(def.speed * (1.4 - .8 * u) * dt); break;
      case 'ruee': want.copy(state.dir).multiplyScalar(def.speed * dt); break;
      case 'plane':
        if (!inp.held || body.grounded || body.climb) return this._finish();
        body.vel.y = Math.max(body.vel.y, -def.fall);
        if (inp.wishLen > .1) { const k = 1 - Math.exp(-3 * dt); body.vel.x += (inp.wish.x * def.speed - body.vel.x) * k; body.vel.z += (inp.wish.z * def.speed - body.vel.z) * k; state.dir.copy(inp.wish); }
        break;
      case 'portail':
        if (!state.phase && u >= .5) {
          if (!this._place(arena)) { this._finish(false); this._deny('Portail : la sortie s’est bouchée'); return; }
          body.pos.copy(this.goal).addScaledVector(UP, body.radius + .02);
          body.prevPos.copy(body.pos);
          body.vel.set(0, 0, 0);
          this._phase(1);
        }
        break;
      case 'ventouses':
        if (!inp.held) return this._finish();
        want.subVectors(this.goal, body.pos);
        if (want.length() > 11 * dt) want.setLength(11 * dt);
        break;
    }
    if (this.ownsXZ) { body.vel.x = want.x / dt; body.vel.z = want.z / dt; }
    if (this.ownsY) body.vel.y = want.y / dt;
  }

  /** Fin du tunnel : la sortie est revérifiée ; bouchée, on reste à l'entrée sans rien perdre. */
  _surface(arena) {
    const { body, goal } = this;
    if (arena.wet?.at(goal.x, goal.y + .05, goal.z) !== body.team || !arena.tunnelAllowed(_a.copy(body.pos).addScaledVector(UP, -body.radius), goal, body.team) || arena.occupied?.(goal, body)) {
      this._finish(false);
      this._deny('Tunnel : sortie bouchée');
      return;
    }
    body.pos.copy(goal).addScaledVector(UP, body.radius + .02);
    body.prevPos.copy(body.pos);
    body.vel.set(0, 0, 0);
    this.ownsXZ = this.ownsY = false;
    this._phase(1);
    this._finish();
  }

  /** Après collisions. */
  after(from, arena, dt) {
    if (!this.active) return;
    const { body, def, state, want } = this, done = this.elapsed >= this.length - 1e-6;
    if (def.id === 'meteore') {
      if (!state.phase) {
        if (body.grounded) {
          this._phase(1);
          this.elapsed = 0;
          this.length = .22;
          this.ownsXZ = true;
          body.vel.set(0, 0, 0);
        } else if (this.elapsed > 2.5) this._finish();
      } else if (done) this._finish();
      return;
    }
    if (def.id === 'demitour') {
      const flat = Math.hypot(want.x, want.z);
      if (flat > .004 && Math.hypot(body.pos.x - from.x, body.pos.z - from.z) < flat * .4) return this._finish();
    }
    if (def.id === 'encre' && done) { body.vel.x = state.dir.x * 7; body.vel.z = state.dir.z * 7; }
    if (def.id === 'roulade' && done) { body.vel.x = state.dir.x * 8; body.vel.z = state.dir.z * 8; }
    if (def.id === 'ruee') {
      const flat = Math.hypot(want.x, want.z);
      if (done || (flat > .004 && Math.hypot(body.pos.x - from.x, body.pos.z - from.z) < flat * .4)) { body.vel.x = state.dir.x * 9; body.vel.z = state.dir.z * 9; return this._finish(); }
    }
    if (done) this._finish();
  }

  _phase(n) {
    this.state.phase = n;
    this.body.events.push({ type: 'move', id: this.def.id, phase: n });
  }
}
