import { WEAPONS } from './weapons.js';
import {Vector3 as V} from 'three';

// Cases praticables sur tous les niveaux, calculées une fois par arène (voir world/navigation.js).
import {HALF_X,HALF_Z} from "../world/plans.js";
import {buildNavigation} from "../world/navigation.js";
export function prepareNavigation(arena){
  return arena.nav??=buildNavigation(arena.volumes,2*HALF_X,2*HALF_Z);
}

// Réglages par difficulté : facile, normal, difficile.
const SIGHT = [16, 22, 29];
const REACTION = [1.1, .46, .26]; // s avant le premier tir sur une nouvelle cible
const BURST = [.95, 1.62, 1.95]; // s de tir par cycle de 2,25 s
const TURN = [3.2, 5.2, 7]; // rad/s
const WOBBLE = [.38, .24, .12]; // tremblement de visée, rad
const LEAD = [.07, .27, .5]; // part du déplacement adverse anticipée
const DODGE = [.25, .6, .9]; // chance d'esquiver quand on est touché
const PACK = 2; // au plus deux bots sur le même joueur tant que d'autres sont en vie
const SELF_DEFENSE = 5; // m : on répond toujours à un ennemi collé à soi

const UP = new V(0, 1, 0);
const _to = new V(), _side = new V(), _probe = new V(), _goal = new V(), _axis = new V();

function waypoint(arena,p,target){return prepareNavigation(arena).waypoint(p,target);}

export class BotBrain {
  constructor(self, game, difficulty) {
    this.c = self;
    this.g = game;
    this.skill = difficulty;
    this.input = {
      moveX: 0, moveY: 1, look: new V(0, 0, -1), fwd: new V(0, 0, -1), fireHeld: false, jumpPressed: false, jumpHeld: true,
      techPressed: false, techHeld: false, atoutPressed: false, atoutHeld: false, surfHeld: false, encrePressed: false, grapplePressed: false, grappleHeld: false,
    };
    this.reset();
  }

  reset() {
    this.highRoute = this.c.botIndex % 3 === 0;
    this.phase = this.c.botIndex * 1.73;
    this.targetId = null; // ennemi visé
    this.chaseId = null; // ennemi vers lequel on court
    this.alert = null; // tireur à chercher du regard
    this.empty = false; // laisse remonter la pression avant de reprendre le tir
    this.lockTime = 0;
    this.goal = null;
    this.next = 0;
    this.jumpCd = 0;
    this.techCd = 1 + Math.random() * 2;
    this.atoutCd = 1.5 + Math.random() * 2.5;
    this.tete = false; // vise-t-il la tête de cette cible ?
    this.dodge = false;
    this.anchor = null; // position au dernier contrôle de blocage
    this.stuckT = 0;
    this.detour = 0;
    this.detourDir = 1;
    this.slip = 0; // erreur de visée après une surprise, se résorbe en suivant la cible
  }

  /** Touché : se retourne vers le tireur et esquive selon la difficulté. */
  onDamaged(attackerId) {
    if (Math.random() < DODGE[this.skill] * .5) this.dodge = true;
    if (Math.random() < DODGE[this.skill]) this.touche = true;
    if (!this.targetId && attackerId) this.alert = attackerId;
  }

  /** Combien de coéquipiers bots s'occupent déjà de ce joueur ? */
  _hunters(id) {
    let n = 0;
    for (const o of this.g.combatants) {
      if (o.isBot && o !== this.c && o.alive && o.team === this.c.team && o.brain && (o.brain.chaseId === id || o.brain.targetId === id)) n++;
    }
    return n;
  }

  _crowded(foe, foesAlive) {
    return foesAlive > 1 && this._hunters(foe.id) >= PACK;
  }

  think(dt) {
    const c = this.c, g = this.g, p = c.renderPos, t = g.time, skill = this.skill, input = this.input;
    const body = c.body;
    const mark = g.marker;
    const marker = mark?.team === c.team && mark.until > t && mark.responder === c.id ? mark : null;
    const capture = g.pvp.rule === 2;
    const center = capture && p.x * p.x + p.z * p.z < 23;

    // ---- qui voit-on, qui poursuit-on ?
    let foesAlive = 0;
    for (const o of g.combatants) if (o.alive && o.team !== c.team) foesAlive++;
    if (foesAlive !== this.foes) { this.foes = foesAlive; this.next = Math.min(this.next, t); } // on se répartit à nouveau
    let enemy = null, dist = SIGHT[skill];
    for (const o of g.combatants) {
      if (o.team === c.team || !o.alive || o.protectT > 0) continue;
      const d = p.distanceTo(o.renderPos);
      if (d >= dist) continue;
      if (d > 1.6 && g.atouts?.voile(c.eye, o.renderPos, c.team)) continue; // derrière un nuage d'encre adverse : perdu de vue
      // on entend de près et un signal d'équipe attire l'attention dans le dos
      if (d > 2.8 && !marker && o.id !== this.targetId && o.id !== this.alert
        && c.look.dot(_to.subVectors(o.renderPos, p)) < d * -.22) continue;
      if (d > SELF_DEFENSE && this._crowded(o, foesAlive)) continue;
      if (g.arena.lineOfSight(c.eye, o.renderPos)) { enemy = o; dist = d; }
    }
    if (this.targetId !== (enemy?.id ?? null)) {
      this.targetId = enemy?.id ?? null;
      this.lockTime = 0;
      this.slip = 1;
      this.tete = Math.random() < [.08, .25, .45][skill];
      if (enemy) this.alert = null;
    }
    this.lockTime += dt;

    if (!this.goal || t > this.next) {
      const a = this.phase + .27 * t;
      _goal.set(3.4 * Math.cos(a), .55, 3.4 * Math.sin(a));
      this.chaseId = null;
      if (!capture) {
        let near = Infinity, prey = null;
        for (const foe of g.combatants) {
          if (!foe.alive || foe.team === c.team || this._crowded(foe, foesAlive)) continue;
          const d = p.distanceToSquared(foe.renderPos);
          if (d < near) { prey = foe; near = d; }
        }
        // personne de libre : on tient le terrain, on ne rejoint pas la meute
        if (prey) { _goal.copy(prey.renderPos); this.chaseId = prey.id; }
      }
      if (this.highRoute && p.y > 4) this.highRoute = false;
      if (this.highRoute && Math.abs(p.z) > 32 && Math.abs(p.x) > 20) _goal.set(Math.sign(p.x) * 34, .55, Math.sign(p.z) * 41);
      if (marker && !enemy) _goal.copy(marker.pos);
      this.goal = center && p.y < 3 ? (this.goal ?? new V()).copy(_goal) : waypoint(g.arena, p, _goal);
      this.next = t + .27 + Math.random() * .09 + (this.next === 0 ? c.botIndex * .018 : 0);
    }

    // ---- trajet
    const dir = input.fwd.subVectors(this.goal, p).setY(0);
    if (dir.lengthSq() < 1e-6) dir.copy(c.fwd).setY(0);
    dir.normalize();
    const aim = input.look.copy(dir).setY(-.26);
    if (enemy) {
      this._aim(aim, enemy, dist, dt);
      if (dist < 15 && !capture) {
        dir.subVectors(enemy.renderPos, p).setY(0).normalize();
        _side.set(dir.z, 0, -dir.x);
        const w = WEAPONS[c.weaponType], garde = w.kind === 'melee' ? .5 : w.kind === 'lob' ? 3 : Math.min(4.2, w.reach * .3); // distance qu'il cherche à tenir
        // de loin il fonce en biais, de près il danse autour de sa cible
        const pas = Math.sin(t * (w.kind === 'melee' ? 3.4 : 2) + this.phase) * (w.kind === 'melee' ? (dist > 4 ? .55 : .1) : 1);
        dir.multiplyScalar(dist < garde ? -1 : 1).addScaledVector(_side, pas).normalize();
      }
    }
    this._unstick(dir, t, dt, center);

    // ---- tir
    const burst = !!WEAPONS[c.weaponType].chargeTime || (this.lockTime + this.phase) % 2.25 < BURST[skill]; // on ne lâche pas une charge à mi-course
    input.fireHeld = !!enemy && this.lockTime > REACTION[skill] && burst;
    const corps = WEAPONS[c.weaponType].kind === 'melee';
    if (corps && enemy) input.fireHeld = dist < 3.2 && this.lockTime > REACTION[skill] * .5; // il arme son coup en arrivant
    if (dist > WEAPONS[c.weaponType].reach * 1.15 + (corps ? 1.2 : 0)) input.fireHeld = false; // hors de portée, l'eau retombe avant la cible
    if (WEAPONS[c.weaponType].chargeTime && c.charge > .9 && this._pret) input.fireHeld = false;
    if (WEAPONS[c.weaponType].kind === 'rafale') { // il boit en marchant, garde sa réserve, et la lâche dès qu'il tient quelqu'un
      const vu = enemy && this.lockTime > REACTION[skill] && dist < WEAPONS[c.weaponType].reach && this._pret;
      input.fireHeld = !(vu && c.charge > (dist < 8 ? .3 : .6)) && !(c.charge === 0 && !enemy && body.under !== c.team);
    } else if (this.empty ? c.pressure < .45 : c.pressure < .08) { this.empty = true; input.fireHeld = false; } // laisse remonter la pression
    else this.empty = false;
    // en route et sans adversaire, il mouille sa piste devant lui par courtes rafales
    if (!enemy && !center && !this.empty && c.pressure > .5 && body.grounded && (t + this.phase) % 3.1 < .75 && !WEAPONS[c.weaponType].chargeTime && body.under !== c.team) input.fireHeld = true;

    // bloqué par un mur : il le mouille devant lui, puis l'escalade
    if (this.wallT > 0 && !enemy) { this.wallT -= dt; aim.copy(dir).setY(.35); input.fireHeld = c.pressure > .1 && WEAPONS[c.weaponType].kind !== 'rafale'; }
    // ---- sauts
    this.jumpCd -= dt;
    input.jumpPressed = false;
    input.jumpHeld = true;
    const hitAhead = g.arena.raycast(p, dir, 2);
    const blocked = hitAhead && hitAhead.normal.y < .5 ? hitAhead : null; // une pente se monte, elle ne bloque pas
    if (blocked && !enemy && !blocked.anchor && !(this.wallT > -2) && skill > 0) this.wallT = .9; else if (!(this.wallT > 0)) this.wallT = (this.wallT ?? -9) - dt;
    if (body.grounded && this.jumpCd < 0 && (blocked || this.detour > .5)) {
      input.jumpPressed = true;
      this.jumpCd = .8;
    } else if (!body.grounded && p.y > 1.6 && !body.airUsed && blocked) input.jumpPressed = true;

    input.moveX = 0;
    input.moveY = center ? .48 : [.76, .86, .96][skill];
    input.techPressed = false;
    input.techHeld = false;
    input.grapplePressed = false;
    if (!enemy && this.highRoute && !center) this._hook(aim);
    const hanging = body.grapple.state === 'shoot' || body.grapple.state === 'attached';
    if (!input.grapplePressed && !hanging) this._tech(enemy, dist, dir, blocked, center, aim, dt);
    // il lâche la corde en haut de l'arc, quand elle le lance vers l'avant
    input.grappleHeld = input.grapplePressed || (hanging && !(body.grapple.t > .55 && body.vel.y > 1 && p.y > body.grapple.point.y - 5.5));
    this._water(enemy, dist, blocked, dt);
    this._atout(enemy, dist, dir, blocked, aim, dt);

    // ---- la tête tourne à vitesse humaine
    aim.normalize();
    this._pret = c.look.angleTo(aim) < .1; // aligné : la charge peut partir
    if (!input.grapplePressed) {
      const turn = c.look.angleTo(aim), limit = dt * TURN[skill];
      if (turn > limit) {
        _axis.crossVectors(c.look, aim);
        if (_axis.lengthSq() < 1e-8) _axis.copy(UP);
        aim.copy(c.look).applyAxisAngle(_axis.normalize(), limit);
        if (!(WEAPONS[c.weaponType].chargeTime && c.charge > 0) && turn > limit + .12) input.fireHeld = false; // il finit d'abord de se tourner
      }
    }
    return input;
  }

  /** Visée humaine : retard sur les cibles rapides, sursaut sur une nouvelle cible, tremblement continu. */
  _aim(aim, enemy, dist, dt) {
    const c = this.c, skill = this.skill, t = this.g.time;
    const w = WEAPONS[c.weaponType], lob = w.kind === 'lob', v = w.kind === 'sling' ? w.speed * .85 : w.speed;
    const lag = Math.min(.55, dist / (lob ? v : v * .7)) * (lob ? [.6, .85, .95][skill] : LEAD[skill]); // une cloche se tire devant la cible
    aim.subVectors(enemy.renderPos, c.eye).addScaledVector(enemy.body.vel, lag);
    if (this.tete) aim.y += .33;
    if (lob) { // hausse exacte de la parabole : tan θ depuis la distance, la chute et l'élan vertical du lancer
      const flat = Math.max(.8, Math.hypot(aim.x, aim.z)), g = 24 * w.gravity, haut = aim.y; let s = 0;
      for (let i = 0; i < 4; i++) { const T = flat / (v * Math.cos(Math.atan(s))); s = Math.min(1.1, Math.max(-1.2, (haut + .5 * g * T * T - w.lift * v * T) / flat)); }
      aim.y = s * flat;
    } else aim.y += w.drop && !w.fan ? .5 * 26 * Math.max(0, (dist - w.straight) / 34) ** 2 * 1.3 : w.straight ? Math.max(0, dist - w.straight) * .09 : (w.gravity || 0) * 12 * (dist / v) ** 2; // il lève un peu le canon quand le tir va retomber
    aim.normalize();
    if (enemy.move.id) this.slip = Math.min(1, this.slip + dt * 5); // une esquive fait décrocher
    this.slip = Math.max(0, this.slip - dt * [.7, 1.2, 2][skill]);
    const speed = Math.min(1, enemy.body.vel.length() / 9);
    const drift = WOBBLE[skill] * (.65 + .35 * speed + .9 * this.slip);
    const wave = Math.sin(t * 3 + this.phase) * .7 + Math.sin(t * 7.3 + this.phase * 2.1) * .3;
    aim.applyAxisAngle(UP, wave * drift);
    aim.y += (Math.cos(t * 2.2 + this.phase) * .7 + Math.sin(t * 5.9 + this.phase) * .3) * drift * .47;
  }

  /** Aucun progrès pendant 0,7 s alors qu'on veut avancer : on contourne d'un côté, puis de l'autre. */
  _unstick(dir, t, dt, center) {
    const p = this.c.renderPos;
    this.anchor ??= p.clone();
    this.stuckT += dt;
    if (this.stuckT > .7) {
      if (!center && this.anchor.distanceToSquared(p) < .5) {
        this.detour = .9;
        this.detourDir = -this.detourDir;
        this.next = 0;
      }
      this.anchor.copy(p);
      this.stuckT = 0;
    }
    if (this.detour > 0) {
      this.detour -= dt;
      _side.set(-dir.z, 0, dir.x).multiplyScalar(this.detourDir);
      dir.multiplyScalar(-.35).add(_side).normalize();
    }
  }

  /** Route haute : s'accroche au plus proche anneau visible au-dessus. */
  _hook(aim) {
    const { c, g, input } = this, grapple = c.body.grapple;
    if (grapple.cooldown || grapple.state !== 'idle' || c.move.id) return;
    let best = 18;
    for (const { pos } of g.arena.anchors) {
      const d = c.eye.distanceTo(pos);
      if (d > 4 && d < best && pos.y > c.renderPos.y + 2 && g.arena.lineOfSight(c.eye, pos)) {
        aim.subVectors(pos, c.eye).normalize();
        best = d;
        input.grapplePressed = true;
      }
    }
  }

  /** Eau d'équipe : surf pour se déplacer et refaire le plein, ascension d'un mur mouillé. */
  _water(enemy, dist, blocked, dt) {
    const { c, input } = this, body = c.body;
    input.surfHeld = (!enemy || dist > (WEAPONS[c.weaponType].kind === 'melee' ? 2.5 : 7) || this.empty);
    // blessé et serré de près : il lâche son encre et décroche
    input.encrePressed = !!enemy && dist < 11 && body.nuage.charges > 0 && !body.occupe && !(c.shockT > 0)
      && c.health < [30, 45, 55][this.skill] && this.lockTime > .15 && Math.random() < dt * [1, 3, 6][this.skill];
    // un mur mouillé devant soi : Espace, déjà tenu, suffit ; le corps y monte tout seul
    if (body.climb) input.moveY = 1;
  }

  /** Capacité de l'arme : une règle simple par arme, au rythme de la difficulté. */
  _atout(enemy, dist, dir, blocked, aim, dt) {
    const { c, input, skill, g } = this, body = c.body, a = body.atout, id = a.def.id;
    input.atoutPressed = false; input.atoutHeld = false;
    this.atoutCd -= dt;
    if (a.active) { input.atoutHeld = id === 'plane'; if (id === 'roulade' || id === 'ruee') input.fireHeld = input.fireHeld && id === 'ruee'; return; }
    if (!a.charges || body.mover.active || body.nuage.active || this.atoutCd > 0 || c.shockT > 0) return;
    const vise = enemy && this.lockTime > REACTION[skill];
    let go = false;
    if (id === 'roulade') { // esquive de côté, ou relance de la poursuite
      go = !!enemy && dist < 16 && (this.touche || Math.random() < dt * 1.1);
      if (go) { input.moveX = Math.random() < .5 ? -1 : 1; input.moveY = dist > 7 ? .4 : -.15; }
    } else if (id === 'grenade') { go = vise && dist > 4 && dist < 15; if (go) { aim.subVectors(enemy.renderPos, c.eye).addScaledVector(enemy.body.vel, dist / 24); aim.y += dist * dist * .02 - 1.2; aim.normalize(); c.look.lerp(aim, .8).normalize(); } }
    else if (id === 'houle') go = vise && body.grounded && dist > 2 && dist < 11 && Math.abs(enemy.renderPos.y - c.renderPos.y) < 1.4 && !blocked;
    else if (id === 'plane') { go = false; if (!body.grounded && body.vel.y < -1.2 && c.renderPos.y > 2.4) input.jumpHeld = true; }
    else if (id === 'sonar') go = !enemy && Math.random() < dt * .3;
    else if (id === 'gorgee') go = vise && dist < 17 && this._pret && c.charge < .25 && !c.rafaleN;
    else if (id === 'ruee') go = vise && dist > 2.2 && dist < 8.5 && !blocked;
    else if (id === 'portail') { // il fuit un corps à corps, ou coupe la route vers un adversaire lointain
      if (body.grounded && ((this.touche && dist < 7) || (!enemy && Math.random() < dt * .25))) {
        _probe.copy(dir).multiplyScalar(enemy ? -1 : 1).setY(-.13).normalize();
        const hit = g.arena.raycast(c.eye, _probe, 20);
        go = !!hit && hit.normal.y > .7 && hit.t > 7;
        if (go) { aim.copy(_probe); c.look.copy(_probe); }
      }
    } else if (id === 'bouclier') go = !!enemy && (this.touche || dist < 9) && c.health < 85;
    else if (id === 'jet') go = vise && dist < 14 && this._pret;
    this.touche = false;
    if (!go) return;
    input.atoutPressed = input.atoutHeld = true;
    this.atoutCd = [4, 1.6, .7][skill] * (.7 + Math.random() * .6);
  }

  /** Technique de la touche E : chacune n'est demandée que là où elle a un sens. */
  _tech(enemy, dist, dir, blocked, center, aim, dt) {
    const { c, input, skill, g } = this, body = c.body, id = body.mover.def.id;
    this.techCd -= dt;
    const dodge = this.dodge;
    this.dodge = false;
    if (c.move.id) { // technique tenue
      input.techHeld = id === 'ventouses' ? !(enemy && dist < 9) && c.move.t < .9 : id === 'propulsion' ? c.renderPos.y < 9.5 : true;
      if (id === 'rebond') input.jumpPressed = c.move.t > .34 + .1 * (2 - skill) && c.move.t < .7;
      return;
    }
    if (!c.moveCharges || body.nuage.active || this.techCd > 0) return;
    let foes = 0, mates = 0;
    for (const o of g.combatants) {
      if (o === c || !o.alive) continue;
      const d = o.renderPos.distanceTo(c.renderPos);
      if (o.team === c.team) mates += d < 7; else foes += d < 3.6;
    }
    let go = false;
    if (id === 'demitour') {
      go = body.surf && dodge;
      if (go) { input.moveX = Math.random() < .5 ? -1 : 1; input.moveY = -.2; }
    } else if (id === 'tornade') go = body.grounded && foes > 0;
    else if (id === 'vague') go = body.grounded && !blocked && !!enemy && dist > 2 && dist < 8;
    else if (id === 'tunnel') {
      if (body.grounded && body.under === c.team && (dodge || !enemy)) { // cherche une sortie sèche de ce côté, d'un coup d'œil au sol
        _probe.copy(dir).setY(-.16).normalize();
        const hit = g.arena.raycast(c.eye, _probe, 12);
        go = !!hit && hit.normal.y > .7 && g.arena.wet.at(hit.point.x, hit.point.y + .05, hit.point.z) === c.team;
        if (go) { aim.copy(_probe); c.look.copy(_probe); }
      }
    } else if (id === 'meteore') go = !body.grounded && c.renderPos.y > 2.9 && body.vel.y < 2 && !!enemy && dist < 9 && c.renderPos.y - enemy.renderPos.y > 1.6;
    else if (id === 'rebond') go = body.grounded && (blocked ? !enemy : Math.random() < dt * (enemy ? .25 : .08)); // le grand bond surprend aussi en duel
    else if (id === 'propulsion') go = !body.grounded && c.pressure > .5 && !enemy && body.vel.y < 1 && c.renderPos.y < 7;
    else if (id === 'ventouses') go = !body.grounded && (!enemy || dist > 12) && body.vel.y > -3 && !!g.arena.raycast(c.renderPos, UP, 2.7);
    if (!go) return;
    input.techPressed = input.techHeld = true;
    this.techCd = [5, 2.5, 1.2][skill] * (.7 + Math.random() * .6);
  }
}
