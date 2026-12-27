import { Vector3 } from 'three';

/**
 * Les huit techniques de la touche E (brief Gravipoulpe — Mobilité) : une seule équipée par pilote.
 * Surf, plongée, ascension et balancier appartiennent à tous et vivent dans body.js.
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

const LIST = TECHS.flat();
/** Technique d'un pilote ; un choix inconnu donne celle par défaut. */
export function techOf(hero, choice = 0) {
  const list = TECHS[hero] ?? TECHS[0];
  return list[choice] ?? list[0];
}
/** Numéro réseau d'une technique : 1 à 8, 0 hors technique. */
export const techNumber = (id) => LIST.findIndex((m) => m.id === id) + 1;
export const techByNumber = (n) => LIST[n - 1] ?? null;
export const techById = (id) => LIST.find((m) => m.id === id) ?? null;

export const TECH_BUFFER = .09;

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const _a = new Vector3();
const _b = new Vector3();

export class Mover {
  constructor(body) {
    this.body = body;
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
    this.charges = 1;
    this.cd = 0;
    this.buffer = 0;
  }

  get active() { return this.state.id !== null; }
  get max() { return 1; }
  get cdMax() { return this.def.cooldown; }
  get allowsJump() { return !this.active || this.def.id === 'propulsion'; }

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
    if (spent) this.cd = this.def.cooldown;
    else this.charges = 1;
    this.body.events.push({ type: 'moveEnd', id: this.def.id });
  }

  _deny(why) { this.body.events.push({ type: 'moveDenied', id: this.def.id, why }); return false; }

  /** Avant l'intégration. `inp` : { wish, wishLen, fwd, look, eye, held, pressed, jumpPressed }. */
  before(inp, arena, dt) {
    const { body } = this;
    if (inp.pressed) this.buffer = TECH_BUFFER + dt;
    this.buffer = Math.max(0, this.buffer - dt);
    if (this.cd > 0) this.cd = Math.max(0, this.cd - dt * this.rate);
    if (!this.charges && this.cd <= 0 && !this.active) {
      this.charges = 1;
      body.events.push({ type: 'moveReady' });
    }
    if (this.buffer > 0 && !this.active && this.charges > 0) {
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
    this.charges = 0;
    this.elapsed = 0;
    state.id = def.id;
    state.t = 0;
    body.climb = false;
    if (def.id !== 'tunnel') body.releaseGrapple();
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
    if (done) this._finish();
  }

  _phase(n) {
    this.state.phase = n;
    this.body.events.push({ type: 'move', id: this.def.id, phase: n });
  }
}
