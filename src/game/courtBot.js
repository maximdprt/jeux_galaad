import {Vector3 as V} from 'three';

// Shared walkable cells. Refresh the next waypoint only a few times per second.
import {HALF_X,HALF_Z} from "../world/courts.js";
const W=2*HALF_X,H=2*HALF_Z,steps4=[-1,1,-W,W];
export function prepareNavigation(arena){
  if(arena.nav)return arena.nav;
  const free=new Uint8Array(W*H).fill(1),q=new V();
  // Visit only cells close enough to intersect a collider.
  function block(x0,z0,x1,z1,test){
    const firstX=Math.max(0,Math.floor(x0+HALF_X-.67));
    const firstZ=Math.max(0,Math.floor(z0+HALF_Z-.67));
    const lastX=Math.min(W,Math.ceil(x1+HALF_X+.67));
    const lastZ=Math.min(H,Math.ceil(z1+HALF_Z+.67));
    for(let j=firstZ;j<lastZ;j++)for(let i=firstX;i<lastX;i++){
      q.set(i-HALF_X+.5,.55,j-HALF_Z+.5);
      if(test(q))free[j*W+i]=0;
    }
  }
  for(const b of arena.boxes)block(b.min.x,b.min.z,b.max.x,b.max.z,q=>b.distanceToPoint(q)<.67);
  for(const [x,z,r] of arena.map.towers)block(x-r,z-r,x+r,z+r,q=>(x-q.x)**2+(z-q.z)**2<(r+.67)**2);
  return arena.nav={W,H,free,queue:new Int16Array(W*H),prev:new Int16Array(W*H)};
}
function waypoint(arena,p,target){
  const {free,queue,prev}=prepareNavigation(arena);
  const start=Math.floor(p.x+HALF_X)+W*Math.floor(p.z+HALF_Z);
  prev.fill(-1);prev[start]=start;queue[0]=start;
  let end=1,best=start,min=Infinity;
  for(let i=0;i<end;i++){
    const a=queue[i],d=(a%W-HALF_X+.5-target.x)**2+(Math.floor(a/W)-HALF_Z+.5-target.z)**2;
    if(d<min){best=a;min=d;if(d<.6)break;}
    for(const offset of steps4){
      const n=a+offset;if(!free[n]||prev[n]!==-1)continue;
      prev[n]=a;queue[end++]=n;
    }
  }
  let at=best,steps=0;
  while(at!==start){steps++;at=prev[at];}
  while(steps-->3)best=prev[best];
  return new V(best%W-HALF_X+.5,.55,Math.floor(best/W)-HALF_Z+.5);
}

// Réglages par difficulté : facile, normal, difficile.
const SIGHT = [16, 22, 29];
const REACTION = [1.2, .58, .32]; // s avant le premier tir sur une nouvelle cible
const BURST = [.9, 1.42, 1.8]; // s de tir par cycle de 2,25 s
const TURN = [3.2, 4.6, 6.1]; // rad/s
const WOBBLE = [.38, .24, .12]; // tremblement de visée, rad
const LEAD = [.07, .27, .5]; // part du déplacement adverse anticipée
const DODGE = [.25, .6, .9]; // chance d'esquiver quand on est touché
const PACK = 2; // au plus deux bots sur le même joueur tant que d'autres sont en vie
const SELF_DEFENSE = 5; // m : on répond toujours à un ennemi collé à soi

const UP = new V(0, 1, 0);
const _to = new V(), _side = new V(), _right = new V(), _probe = new V(), _goal = new V(), _axis = new V();

export class BotBrain {
  constructor(self, game, difficulty) {
    this.c = self;
    this.g = game;
    this.skill = difficulty;
    this.input = {
      moveX: 0, moveY: 1, look: new V(0, 0, -1), fwd: new V(0, 0, -1), fireHeld: false, jumpPressed: false, jumpHeld: true,
      movePressed: false, moveHeld: false, grapplePressed: false, grappleHeld: false,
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
    this.moveCd = 1 + Math.random() * 2;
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
      // une navigation à plusieurs niveaux sait aussi guider depuis les étages
      const levels = !!g.arena.nav?.waypoint;
      this.goal = center || (p.y > 3 && !levels) ? new V().copy(_goal) : levels ? g.arena.nav.waypoint(p, _goal) : waypoint(g.arena, p, _goal);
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
        dir.multiplyScalar(dist < (c.weaponType === 1 ? 3.5 : 6) ? -1 : 1).addScaledVector(_side, Math.sin(t * 2 + this.phase)).normalize();
      }
    }
    this._unstick(dir, t, dt, center);

    // ---- tir
    const burst = (this.lockTime + this.phase) % 2.25 < BURST[skill];
    input.fireHeld = !!enemy && this.lockTime > REACTION[skill] && burst;
    if ((c.weaponType === 2 || c.weaponType === 9) && c.charge > .82) input.fireHeld = false;
    if (this.empty ? c.pressure < .45 : c.pressure < .08) { this.empty = true; input.fireHeld = false; } // laisse remonter la pression
    else this.empty = false;

    // ---- sauts
    this.jumpCd -= dt;
    input.jumpPressed = false;
    input.jumpHeld = true;
    const blocked = g.arena.raycast(p, dir, 2);
    if (body.grounded && this.jumpCd < 0 && (blocked || this.detour > .5)) {
      input.jumpPressed = true;
      this.jumpCd = .8;
    } else if (!body.grounded && p.y > 1.6 && !body.airUsed && blocked) input.jumpPressed = true;

    input.moveX = 0;
    input.moveY = center ? .48 : [.76, .86, .96][skill];
    input.movePressed = false;
    input.moveHeld = c.move.id !== null;
    input.grapplePressed = false;
    if (!enemy && this.highRoute && !center) this._hook(aim);
    if (!input.grapplePressed) this._shift(enemy, dist, dir, blocked, center, dt);
    input.grappleHeld = input.grapplePressed || body.grapple.state === 'shoot' || body.grapple.state === 'attached';

    // ---- la tête tourne à vitesse humaine
    aim.normalize();
    if (!input.grapplePressed) {
      const turn = c.look.angleTo(aim), limit = dt * TURN[skill];
      if (turn > limit) {
        _axis.crossVectors(c.look, aim);
        if (_axis.lengthSq() < 1e-8) _axis.copy(UP);
        aim.copy(c.look).applyAxisAngle(_axis.normalize(), limit);
        input.fireHeld = false;
      }
    }
    return input;
  }

  /** Visée humaine : retard sur les cibles rapides, sursaut sur une nouvelle cible, tremblement continu. */
  _aim(aim, enemy, dist, dt) {
    const c = this.c, skill = this.skill, t = this.g.time;
    const lag = Math.min(.4, dist / (c.weaponType === 2 ? 170 : 48)) * LEAD[skill];
    aim.subVectors(enemy.renderPos, c.eye).addScaledVector(enemy.body.vel, lag);
    aim.y += c.weaponType === 2 ? 0 : Math.min(3, .004 * dist * dist);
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

  /**
   * Mouvement Shift : esquive sous le feu, franchit un obstacle, gagne du terrain à découvert.
   * Chaque variante n'est demandée que là où elle a un sens.
   */
  _shift(enemy, dist, dir, blocked, center, dt) {
    const { c, input, skill } = this, body = c.body, id = body.mover.def.id;
    this.moveCd -= dt;
    const dodge = this.dodge;
    this.dodge = false;
    if (!c.moveCharges || c.move.id || body.grapple.state !== 'idle') return;
    const airborne = !body.grounded;
    const chained = body.mover.window > 0;
    let go = false;
    if (id === 'atlas-c') go = !!blocked && !blocked.anchor && body.mover._findLedge(this.g.arena, dir);
    else if (id === 'atlas-b') go = airborne && c.renderPos.y > 2.2 && body.vel.y < 2 && (dodge || !enemy);
    else if (id === 'raja-c') go = !!blocked && blocked.t < 1.3 && !center;
    else if (id === 'nimbus-b' || id === 'perle-b') go = dodge || (!!blocked && !enemy && this.moveCd < 0);
    else if (id === 'raja-a') go = dodge || (!!enemy && dist < 9 && this.moveCd < 0);
    else if (chained) go = id === 'perle-a' ? dodge : dodge || (!enemy && Math.random() < dt * 4);
    else go = dodge || (!enemy && !center && !blocked && this.moveCd < 0) || (!!enemy && dist > 9 && this.moveCd < 0 && Math.random() < dt * .8);
    if (!go) return;
    if (this._cliff(dir)) return;
    input.movePressed = input.moveHeld = true;
    this.moveCd = [6, 3.5, 2.2][skill] * (.7 + Math.random() * .6);
    if (dodge && enemy) {
      // esquive de côté : l'axe du tir ne passe plus par nous
      _right.crossVectors(dir, UP).normalize();
      const sideways = Math.random() < .5 ? -1 : 1;
      _probe.copy(_right).multiplyScalar(sideways);
      const wall = this.g.arena.raycast(c.renderPos, _probe, 3);
      input.moveX = wall ? -sideways : sideways;
      input.moveY = .25;
    }
  }

  /** Pas de charge dans le vide depuis une passerelle, sauf pour en descendre volontairement. */
  _cliff(dir) {
    const p = this.c.renderPos;
    if (p.y < 3 || !this.c.body.grounded) return false;
    _probe.copy(p).addScaledVector(dir, 3.5);
    return !this.g.arena.raycast(_probe, _axis.set(0, -1, 0), 2);
  }
}
