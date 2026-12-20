/**
 * Banc d'essai de src/core/net.js.
 *  - ?net=local&name=X&code=Y : une NetSession sur le transport BroadcastChannel + un `game` simulé
 *    (joueur local qui tourne en cercle et tire, hôte qui simule des bots). Tout est exposé sur window.__h.
 *  - ?mode=strict : adaptateur « room » strict (lève sur toute méthode non documentée, emit/on compris)
 *    + deux NetSession dans la page ; résultats sur window.__strict.
 */
import * as THREE from 'three';
import { NetSession, detectRoom, ONLINE_UNAVAILABLE_MESSAGE } from '../src/core/net.js';
import { BOT_NAMES } from '../src/world/maps.js';

const URLQ = new URLSearchParams(location.search);
const OUT = document.getElementById('out');
const TITLE = document.getElementById('title');
const epoch = () => performance.timeOrigin + performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WPN = [0, 1, 2, 5, 6]; // armes principales

/* ------------------------------------------------------------------ Combatant (réel si possible) */

class FakeCombatant {
  constructor({ id, name, color, kind }) {
    this.id = id; this.name = name; this.color = color; this.kind = kind;
    this.body = {
      pos: new THREE.Vector3(), prevPos: new THREE.Vector3(), vel: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
      grounded: true, swimming: false, grapple: { state: 'idle', point: new THREE.Vector3() },
    };
    this.renderPos = new THREE.Vector3(); this.look = new THREE.Vector3(0, 0, -1); this.eye = new THREE.Vector3(); this.fwd = new THREE.Vector3(0, 0, -1);
    this.alive = false; this.health = 100; this.kills = 0; this.deaths = 0; this.team = 0; this.weaponType = 0;
    this.swimming = false; this.rolling = false; this.charge = 0; this.net = null;
  }
  get isLocal() { return this.kind === 'local'; }
  get isBot() { return this.kind === 'bot'; }
  get isRemote() { return this.kind === 'remote'; }
  updateEye() { this.eye.copy(this.body.pos).addScaledVector(this.body.up, 0.42); return this.eye; }
}
let Combatant = FakeCombatant;
let combatantSource = 'factice';
try {
  const mod = await import('../src/game/combatant.js');
  if (typeof mod.Combatant === 'function') {
    const probe = new mod.Combatant({ id: 'probe', name: 'probe', color: '#fff', kind: 'remote' });
    if (probe.body && probe.body.pos && probe.renderPos && probe.look) { Combatant = mod.Combatant; combatantSource = 'src/game/combatant.js'; }
  }
} catch (e) {
  combatantSource = 'factice (import réel impossible : ' + (e && e.message) + ')';
}

/* ------------------------------------------------------------------ trajectoires analytiques */

function slotOf(name) {
  if (name.startsWith('Alice')) return 0;
  if (name.startsWith('Bob')) return 1;
  if (name.startsWith('Chlo')) return 2;
  if (name.startsWith('Ana')) return 3;
  if (name.startsWith('Béa')) return 4;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return 5 + (h % 4);
}

/** Joueur `slot` : cercle à 10 u/s. */
function traj(slot, tSec, pos, vel) {
  const R = 7 + slot, y = 10 + 3 * slot, w = 10 / R, a = w * tSec + slot * 1.3;
  pos.set(R * Math.cos(a), y, R * Math.sin(a));
  if (vel) vel.set(-R * w * Math.sin(a), 0, R * w * Math.cos(a));
  return pos;
}

/** Bot `idx` : cercle à 9 u/s. */
function botTraj(idx, tSec, pos, vel) {
  const R = 5 + idx * 0.7, y = -8 - 2 * idx, w = 9 / R, a = w * tSec + idx;
  pos.set(R * Math.cos(a), y, R * Math.sin(a));
  if (vel) vel.set(-R * w * Math.sin(a), 0, R * w * Math.cos(a));
  return pos;
}

/** Valeur x attendue d'un tir (charge pour le Harpon, graine pour le Rouleau). */
function shotX(w, id) {
  if (w === 2) return Math.round((0.3 + (id % 7) / 10) * 100) / 100;
  if (w === 1) return id * 7 + 3;
  return 0;
}
function shotW(wp, id) {
  if (id % 7 === 0) return 3; // bombe
  if (id % 13 === 0) return 4; // trou noir
  if (id % 11 === 0) return 6; // tromblon
  if (id % 5 === 0) return 5; // mitraillette
  return wp;
}

/* ------------------------------------------------------------------ joueur simulé */

function makeHarness({ name, net = null }) {
  const H = {
    name, slot: slotOf(name), net, joined: false, playing: false, ep: 0, timer: null,
    firing: true, botFiring: true, burst: false, stressBots: 0, stressDeaths: false,
    shotBase: 0, botShotBase: 0, shotN: 0, deadUntil: 0, botDeadUntil: {},
    logs: null, combatantSource,
  };
  const resetLogs = () => {
    H.logs = {
      shotsSent: [], botShotsSent: [], shotsRecv: [], deathsRecv: [], aliveChanges: [], matchStates: [], hostChanges: [],
      adds: [], removes: [], lobbyChanges: 0, remoteSamples: {}, botSamples: {}, flags: {}, botsMeta: [], botFlags: {},
      netBotsCalls: 0,
    };
  };
  resetLogs();
  H.resetLogs = resetLogs;
  const bots = [];
  const botShotN = {};

  const game = {
    localName: name,
    local: null,
    combatants: [],
    bots() { return bots; },
    matchTimeLeft() { return H.timer == null ? undefined : H.timer; },
    netLobbyChanged() { H.logs.lobbyChanges++; },
    netHostChanged(isHost) {
      H.logs.hostChanges.push([epoch(), isHost]);
      if (isHost && H.playing) spawnBots();
    },
    netMatchState(m) {
      H.logs.matchStates.push({ t: epoch(), st: m.st, ep: m.ep, map: m.map, diff: m.diff, tl: m.tl, w: m.w, tc: m.tc, res: m.res, tm: m.tm });
      if (m.st === 'playing' && m.ep !== H.ep) startPlaying(m);
      else if (m.st !== 'playing') H.playing = false;
    },
    netAddRemote(peer, info) {
      let c = game.combatants.find((x) => x.id === peer);
      if (c) return c;
      c = new Combatant({ id: peer, name: info.name, color: '#ffffff', kind: 'remote' });
      c.alive = false;
      game.combatants.push(c);
      H.logs.adds.push([peer, info.name, info.colorIndex, info.team, info.weaponType]);
      return c;
    },
    netRemoveRemote(peer) {
      const i = game.combatants.findIndex((x) => x.id === peer);
      if (i >= 0) game.combatants.splice(i, 1);
      H.logs.removes.push(peer);
    },
    netRemoteAliveChanged(c, alive) { H.logs.aliveChanges.push([c.id, c.name, alive, epoch()]); },
    netRemoteShot(owner, w, pos, vel, x) {
      if (!(pos instanceof THREE.Vector3) || !(vel instanceof THREE.Vector3)) throw new Error('pos/vel doivent être des Vector3');
      H.logs.shotsRecv.push([owner, Math.round(vel.x), w, x, Math.round(vel.y)]);
    },
    netRemoteDeath(victim, killer, w) { H.logs.deathsRecv.push([victim, killer, w]); },
    netBots(list) {
      H.logs.netBotsCalls++;
      const te = epoch();
      H.logs.botsMeta = list.map((b) => ({ id: b.id, name: b.name, team: b.team, weaponType: b.weaponType, alive: b.alive }));
      for (const b of list) {
        const arr = H.logs.botSamples[b.id] || (H.logs.botSamples[b.id] = []);
        if (b.alive) { arr.push([te, b.pos.x, b.pos.y, b.pos.z]); if (arr.length > 4000) arr.splice(0, 1000); }
        const f = H.logs.botFlags[b.id] || (H.logs.botFlags[b.id] = { swim: 0, roll: 0, charging: 0, charge: {}, n: 0 });
        f.n++; if (b.swimming) f.swim++; if (b.rolling) f.roll++; if (b.charging) f.charging++;
        f.charge[b.charge.toFixed(2)] = 1;
      }
    },
  };
  H.game = game;

  function startPlaying(m) {
    H.ep = m.ep;
    H.playing = true;
    H.timer = m.tl;
    const id = H.net.myPeer;
    const L = new Combatant({ id, name, color: '#ffffff', kind: 'local' });
    L.alive = true;
    L.weaponType = WPN[H.slot % 5];
    L.team = H.net.teamOf(id);
    game.local = L;
    applyLocal(L, epoch());
    if (!game.combatants.includes(L)) game.combatants.push(L);
    H.nextShot = epoch() + 200;
    if (H.net.isHost) spawnBots();
  }

  function spawnBots() {
    bots.length = 0;
    const fill = H.net.botFill();
    let idx = 0;
    const n = H.stressBots || 0;
    const teams = [];
    if (n) for (let i = 0; i < n; i++) teams.push(1 + (i % 2));
    else { for (let i = 0; i < fill[1]; i++) teams.push(1); for (let i = 0; i < fill[2]; i++) teams.push(2); }
    for (const team of teams) {
      const b = new Combatant({ id: 'bot-' + idx, name: BOT_NAMES[idx % BOT_NAMES.length], color: '#ffffff', kind: 'bot' });
      b.team = team; b.weaponType = WPN[idx % 5]; b.alive = true; b.kills = idx; b.deaths = 0;
      bots.push(b);
      botShotN[idx] = botShotN[idx] || 0;
      idx++;
    }
    H.nextBotShot = epoch() + 300;
  }
  H.spawnBots = spawnBots;

  H.die = (killer, w = 2) => {
    const L = game.local;
    if (!L) return false;
    L.alive = false; L.deaths++;
    H.deadUntil = epoch() + 1500;
    H.net.reportDeath(L.id, killer, w);
    return true;
  };
  H.killBot = (idx, killer, w = 0) => {
    const b = bots.find((x) => x.id === 'bot-' + idx);
    if (!b) return false;
    b.alive = false; b.deaths++;
    H.botDeadUntil[idx] = epoch() + 1000;
    H.net.reportDeath(b.id, killer, w);
    return true;
  };

  /** État simulé du joueur local : cercle + drapeaux (Alice roule, Bob nage et s'accroche, Chloé charge à 0,37). */
  function applyLocal(L, te) {
    traj(H.slot, te / 1000, L.body.pos, L.body.vel);
    L.body.up.set(0, 1, 0);
    L.look.copy(L.body.vel).normalize();
    L.renderPos.copy(L.body.pos);
    L.rolling = H.slot === 0 && Math.floor(te / 1500) % 2 === 0;
    L.swimming = H.slot === 1 && Math.floor(te / 2000) % 2 === 0;
    L.charge = H.slot === 2 ? 0.37 : 0;
    L.charging = H.slot === 2;
    L.body.grapple.state = H.slot === 1 ? 'attached' : 'idle';
    L.body.grapple.point.set(1, 2, 3);
  }

  const _v = new THREE.Vector3();
  H.frame = (dt) => {
    const te = epoch();
    const net = H.net;
    if (!net) return;
    if (H.playing && H.timer != null) H.timer = Math.max(0, H.timer - dt);
    const L = game.local;
    if (L && H.playing) {
      applyLocal(L, te);
      if (H.deadUntil && te > H.deadUntil) { L.alive = true; H.deadUntil = 0; }
      if (H.firing && te >= H.nextShot) {
        const id = H.shotBase + (++H.shotN);
        const w = shotW(L.weaponType, id);
        const x = shotX(w, id);
        _v.set(id, 0, 0);
        net.reportShot(L.id, w, L.body.pos, _v, x);
        H.logs.shotsSent.push([id, w, x]);
        H.nextShot = te + (H.burst ? 100 : 333);
      }
      if (H.stressDeaths && te >= (H.nextStressDeath || 0)) {
        H.nextStressDeath = te + 400;
        net.reportDeath(L.id, 'xxxxxxxx-killer-' + 'k'.repeat(H.longIds ? 100 : 20), 2);
        L.deaths++;
      }
    }
    if (net.isHost && H.playing) {
      for (const b of bots) {
        const idx = Number(b.id.slice(4));
        botTraj(idx, te / 1000, b.body.pos, b.body.vel);
        b.look.copy(b.body.vel).normalize();
        b.body.up.set(0, 1, 0);
        b.swimming = idx % 2 === 0;
        b.rolling = b.weaponType === 1;
        b.charge = b.weaponType === 2 ? 0.5 : 0;
        b.charging = b.weaponType === 2;
        if (H.botDeadUntil[idx] && te > H.botDeadUntil[idx]) { b.alive = true; H.botDeadUntil[idx] = 0; }
      }
      if (H.botFiring && te >= (H.nextBotShot || 0)) {
        for (const b of bots) {
          const idx = Number(b.id.slice(4));
          const id = H.botShotBase + (++botShotN[idx]);
          const w = shotW(b.weaponType, id);
          const x = shotX(w, id);
          _v.set(id, idx, 0);
          net.reportShot(b.id, w, b.body.pos, _v, x);
          H.logs.botShotsSent.push([b.id, id, w, x]);
        }
        H.nextBotShot = te + (H.burst ? 100 : 400);
      }
      if (H.stressDeaths && te >= (H.nextBotDeath || 0)) {
        H.nextBotDeath = te + 250;
        const b = bots[Math.floor(Math.random() * bots.length)];
        if (b) net.reportDeath(b.id, 'yyyyyyyy-killer-' + 'k'.repeat(H.longIds ? 100 : 20), 1);
      }
    }
    net.update(dt);
    // journal des distants
    for (const c of game.combatants) {
      if (c.kind !== 'remote') continue;
      const f = H.logs.flags[c.name] || (H.logs.flags[c.name] = { swimT: 0, swimF: 0, rollT: 0, rollF: 0, chargingT: 0, charge: {}, weaponType: {}, team: {}, grapple: {}, n: 0 });
      if (c.alive) {
        const arr = H.logs.remoteSamples[c.name] || (H.logs.remoteSamples[c.name] = []);
        arr.push([te, c.renderPos.x, c.renderPos.y, c.renderPos.z]);
        if (arr.length > 4000) arr.splice(0, 1000);
        f.n++;
        if (c.swimming) f.swimT++; else f.swimF++;
        if (c.rolling) f.rollT++; else f.rollF++;
        if (c.charging) f.chargingT++;
        f.charge[Number(c.charge).toFixed(2)] = 1;
        f.grapple[c.body.grapple.state] = 1;
      }
      f.weaponType[c.weaponType] = 1;
      f.team[c.team] = 1;
    }
  };

  /** Erreur d'interpolation : pour chaque pair distant, retard D qui minimise l'erreur max. */
  H.interpReport = (t0, t1) => {
    const out = {};
    const _q = new THREE.Vector3();
    const evalSet = (samples, fn) => {
      const s = samples.filter((x) => x[0] >= t0 && x[0] <= t1);
      if (s.length < 20) return { n: s.length, D: null, max: null, p95: null, at100: null };
      let best = null;
      const errAt = (D) => {
        const errs = s.map(([te, x, y, z]) => { fn((te - D) / 1000, _q); return Math.hypot(x - _q.x, y - _q.y, z - _q.z); });
        errs.sort((a, b) => a - b);
        return { max: errs[errs.length - 1], p95: errs[Math.floor(errs.length * 0.95)] };
      };
      for (let D = 60; D <= 240; D += 2) {
        const e = errAt(D);
        if (!best || e.max < best.max) best = { D, ...e };
      }
      const e100 = errAt(100);
      return { n: s.length, D: best.D, max: +best.max.toFixed(3), p95: +best.p95.toFixed(3), at100max: +e100.max.toFixed(3) };
    };
    for (const [nm, samples] of Object.entries(H.logs.remoteSamples)) {
      const slot = slotOf(nm);
      out[nm] = evalSet(samples, (t, q) => traj(slot, t, q));
    }
    const bots = {};
    for (const [id, samples] of Object.entries(H.logs.botSamples)) {
      const idx = Number(id.slice(4));
      bots[id] = evalSet(samples, (t, q) => botTraj(idx, t, q));
    }
    return { players: out, bots };
  };

  H.state = () => {
    const n = H.net;
    return {
      name: H.name, myPeer: n.myPeer, isHost: n.isHost, connected: n.connected, code: n.code,
      players: n.players, match: n.match, stats: { ...n.stats }, playing: H.playing, ep: H.ep,
      debug: n.api && n.api._debug ? null : null,
      combatantSource,
    };
  };

  H.render = () => {
    const n = H.net;
    if (!n) return '';
    const m = n.match;
    const lines = [];
    lines.push(`Combatant : ${combatantSource}`);
    lines.push(`moi        : ${H.name}  [${n.myPeer}]  ${n.isHost ? 'HÔTE' : 'invité'}  connecté=${n.connected}`);
    lines.push(`match      : ${m ? `${m.st} ep=${m.ep} carte=${m.map} diff=${m.diff} tl=${m.tl.toFixed(1)} tc=${m.tc} w=${m.w} res=${JSON.stringify(m.res)}` : '—'}`);
    lines.push(`présence   : envois=${n.stats.sends} dernier=${n.stats.lastBytes} o  max=${n.stats.maxBytes} o  réductions=${n.stats.trims} refus=${n.stats.rejects}`);
    lines.push('');
    lines.push('joueurs :');
    for (const p of n.players) {
      lines.push(`  ${p.isHost ? '★' : ' '} ${p.name.padEnd(16)} équipe ${p.team}  arme ${p.weapon}  couleur ${p.colorIndex}  ping ${p.ping == null ? '—' : p.ping + ' ms'}${p.isMe ? '  (moi)' : ''}`);
    }
    lines.push('');
    lines.push('distants (interpolés) :');
    for (const c of H.game.combatants) {
      if (c.kind !== 'remote') continue;
      const p = c.renderPos;
      lines.push(`  ${c.name.padEnd(16)} ${c.alive ? 'vivant' : 'mort  '} pos ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}  pv ${c.health}  nage=${c.swimming ? 1 : 0} roule=${c.rolling ? 1 : 0} charge=${Number(c.charge).toFixed(2)}  grappin=${c.body.grapple.state}`);
    }
    if (!n.isHost) {
      lines.push('');
      lines.push(`bots de l'hôte : ${H.logs.botsMeta.map((b) => `${b.id}(${b.name}, éq.${b.team}, arme ${b.weaponType})`).join('  ') || '—'}`);
    } else {
      lines.push('');
      lines.push(`bots simulés ici : ${bots.map((b) => `${b.id}(éq.${b.team})`).join('  ') || '—'}`);
    }
    lines.push('');
    lines.push(`reçu : tirs ${H.logs.shotsRecv.length}  morts ${H.logs.deathsRecv.length}  états de match ${H.logs.matchStates.length}  hôte→ ${H.logs.hostChanges.map((h) => h[1]).join(',') || '—'}`);
    lines.push(`envoyé : tirs ${H.logs.shotsSent.length}  tirs de bots ${H.logs.botShotsSent.length}`);
    return lines.join('\n');
  };
  return H;
}

/* ------------------------------------------------------------------ mode session (3 onglets) */

async function runSession() {
  const name = URLQ.get('name') || 'Alice';
  const code = URLQ.get('code') || 'test';
  TITLE.textContent = `Banc réseau — ${name}`;
  const det = await detectRoom(2000);
  if (!det.kind) { OUT.textContent = 'detectRoom : ' + det.message; return; }
  const H = makeHarness({ name });
  window.__h = H;
  const net = new NetSession(H.game, det.kind, det.api);
  H.net = net;
  H.epoch = epoch;
  let last = performance.now();
  setInterval(() => {
    const t = performance.now();
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    try { H.frame(dt); } catch (e) { console.error('frame', e); }
  }, 16);
  setInterval(() => { OUT.textContent = H.render(); }, 250);
  try {
    await net.join(code, { name });
  } catch (e) {
    OUT.textContent = 'join a échoué : ' + e.message;
    console.error('join', e);
    return;
  }
  net.setWeapon(WPN[H.slot % 5]);
  H.joined = true;
}

/* ------------------------------------------------------------------ adaptateur strict */

function makeStrictWorld() {
  const violations = [];
  const stats = { rejected: 0, maxBytes: 0, calls: new Map(), deliveries: 0 };
  const peers = new Map(); // peer -> { presence, updatedAt }
  const subs = new Set();
  let flushT = 0;

  const guard = (target, allowed, label) => new Proxy(target, {
    get(t, p, r) {
      if (typeof p === 'symbol') return Reflect.get(t, p, r);
      if (p === 'then') return undefined; // vérifié par await / Promise.resolve
      if (!allowed.includes(p)) {
        violations.push(`${label}.${p}`);
        throw new Error(`API room non documentée : ${label}.${p}`);
      }
      return Reflect.get(t, p, r);
    },
    set(t, p) { violations.push(`écriture ${label}.${String(p)}`); return false; },
    defineProperty(t, p) { violations.push(`définition ${label}.${String(p)}`); return false; },
    deleteProperty(t, p) { violations.push(`suppression ${label}.${String(p)}`); return false; },
  });

  const freezeDeep = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const k of Object.keys(o)) freezeDeep(o[k]); } return o; };
  const entryOf = (peer, forPeer) => {
    const p = peers.get(peer);
    return guard(Object.freeze({ peer, by: 'user-' + peer, isMe: peer === forPeer, sameTab: peer === forPeer, kind: 'user', guest: false, presence: p.presence, updatedAt: p.updatedAt }),
      ['peer', 'by', 'isMe', 'sameTab', 'kind', 'guest', 'presence', 'updatedAt'], 'pair');
  };
  const snapshot = (forPeer) => Object.freeze([...peers.keys()].map((p) => entryOf(p, forPeer)));

  const mark = (kind, peer) => {
    for (const s of subs) {
      if (kind === 'left') { s.pend.joined.delete(peer); s.pend.updated.delete(peer); s.pend.left.add(peer); }
      else if (kind === 'joined') { s.pend.left.delete(peer); s.pend.joined.add(peer); }
      else s.pend.updated.add(peer);
    }
    if (!flushT) flushT = setTimeout(flush, 16);
  };
  function flush() {
    flushT = 0;
    for (const s of [...subs]) {
      if (!peers.has(s.peer)) continue;
      const list = snapshot(s.peer);
      let ev;
      if (s.first) { s.first = false; ev = { peers: list, joined: [...peers.keys()], left: [], updated: [] }; }
      else if (s.pend.joined.size || s.pend.left.size || s.pend.updated.size) {
        ev = { peers: list, joined: [...s.pend.joined], left: [...s.pend.left], updated: [...s.pend.updated].filter((p) => !s.pend.joined.has(p)) };
      } else continue;
      s.pend = { joined: new Set(), left: new Set(), updated: new Set() };
      stats.deliveries++;
      // forme « identifiants » (chaînes) pour joined/left/updated : l'autre forme est couverte par le transport local
      s.fn(guard(Object.freeze(ev), ['peers', 'joined', 'left', 'updated'], 'événement'));
    }
  }

  const utf8 = (s) => new TextEncoder().encode(s).length;
  let n = 0;
  const namespace = guard(Object.freeze({
    async join(name) {
      if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(name)) {
        const e = new Error('invalid_argument'); e.code = 'invalid_argument'; throw e;
      }
      const peer = `tab-${++n}-` + Array.from({ length: 110 }, () => Math.floor(Math.random() * 36).toString(36)).join(''); // étiquette opaque longue : pire cas
      peers.set(peer, { presence: freezeDeep({}), updatedAt: Date.now() });
      mark('joined', peer);
      let open = true;
      const room = {
        presence(patch) {
          const times = stats.calls.get(peer) || []; times.push(performance.now()); stats.calls.set(peer, times);
          if (!open) return Promise.reject(Object.assign(new Error('closed'), { code: 'failed_precondition' }));
          if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return Promise.reject(Object.assign(new Error('invalid_argument'), { code: 'invalid_argument' }));
          const merged = { ...peers.get(peer).presence };
          for (const k of Object.keys(patch)) { if (patch[k] === null) delete merged[k]; else merged[k] = patch[k]; }
          const json = JSON.stringify(merged);
          const bytes = utf8(json);
          if (bytes > 4096) { stats.rejected++; return Promise.reject(Object.assign(new Error('invalid_argument'), { code: 'invalid_argument' })); }
          if (bytes > stats.maxBytes) stats.maxBytes = bytes;
          peers.set(peer, { presence: freezeDeep(JSON.parse(json)), updatedAt: Date.now() });
          mark('updated', peer);
          return Promise.resolve();
        },
        peers() { return snapshot(peer); },
        onPeers(fn, onError) {
          const s = { peer, fn, onError, first: true, pend: { joined: new Set(), left: new Set(), updated: new Set() } };
          subs.add(s);
          if (!flushT) flushT = setTimeout(flush, 16);
          return () => subs.delete(s);
        },
        connected() { return open; },
        onConnection(fn) { return () => {}; }, // eslint-disable-line no-unused-vars
        async leave() {
          if (!open) return;
          open = false;
          peers.delete(peer);
          for (const s of [...subs]) if (s.peer === peer) subs.delete(s);
          mark('left', peer);
        },
        emit() { violations.push('emit appelé'); },
        on() { violations.push('on appelé'); },
      };
      return guard(room, ['presence', 'peers', 'onPeers', 'connected', 'onConnection', 'leave'], 'salon');
    },
  }), ['join'], 'room');
  return { namespace, violations, stats };
}

async function waitFor(fn, ms = 3000) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    try { if (fn()) return true; } catch { /* ignore */ }
    await sleep(30);
  }
  return false;
}

async function runStrict() {
  TITLE.textContent = 'Banc réseau — adaptateur strict';
  const rows = [];
  const row = (name, pass, detail = '') => { rows.push({ name, pass: !!pass, detail: String(detail) }); OUT.textContent = rows.map((r) => `${r.pass ? 'PASS' : 'FAIL'}  ${r.name}  ${r.detail}`).join('\n'); };
  let loop = 0;
  try {
    // ---- detectRoom
    try { delete window.claude; } catch { window.claude = undefined; }
    let r = await detectRoom(300);
    row('detectRoom sans plateforme → null + message', r.kind === null && r.api === null && r.message === ONLINE_UNAVAILABLE_MESSAGE, r.message.slice(0, 40) + '…');
    window.claude = { use: () => new Promise(() => {}) };
    let t0 = performance.now();
    r = await detectRoom(300);
    row('detectRoom : use() sans réponse → null au délai', r.kind === null && performance.now() - t0 < 1500 && !!r.message, `${Math.round(performance.now() - t0)} ms`);
    window.claude = { use() { throw new Error('boom'); } };
    r = await detectRoom(300);
    row('detectRoom : use() qui lève → null sans exception', r.kind === null);
    window.claude = { use: async () => null };
    r = await detectRoom(300);
    row('detectRoom : use() → null', r.kind === null && !!r.message);
    window.claude = {};
    r = await detectRoom(300);
    row('detectRoom : window.claude sans use → null', r.kind === null);
    const world = makeStrictWorld();
    window.claude = { use: async (n) => (n === 'room' ? world.namespace : null) };
    r = await detectRoom(1000);
    row('detectRoom : espace room → kind claude', r.kind === 'claude' && r.api === world.namespace);

    // ---- sessions sur l'adaptateur strict
    const HA = makeHarness({ name: 'Ana' });
    const HB = makeHarness({ name: 'Béa' });
    HA.net = new NetSession(HA.game, 'claude', r.api);
    HB.net = new NetSession(HB.game, 'claude', r.api);
    let bad = null;
    try { await HA.net.join('!!', { name: 'x' }); } catch (e) { bad = e; }
    row('join avec code invalide → Error en français', bad instanceof Error && /code/i.test(bad.message), bad && bad.message);
    let last = performance.now();
    loop = setInterval(() => {
      const t = performance.now(); const dt = (t - last) / 1000; last = t;
      try { HA.frame(dt); HB.frame(dt); } catch (e) { console.error('frame', e); }
    }, 16);
    await HA.net.join('ABCD', { name: 'Ana' });
    await HB.net.join('ABCD', { name: 'Béa' });
    HA.net.setWeapon(5);
    HB.net.setWeapon(6);
    await waitFor(() => {
      const a = HB.net.players.find((p) => p.peer === HA.net.myPeer);
      const b = HA.net.players.find((p) => p.peer === HB.net.myPeer);
      return a && b && a.weapon === 5 && b.weapon === 6 && a.team > 0 && b.team > 0;
    }, 3000);
    row('hôte = premier arrivé', HA.net.isHost && !HB.net.isHost && HB.net.players[0].peer === HA.net.myPeer);
    const pa = HB.net.players.find((p) => p.peer === HA.net.myPeer);
    const pb = HA.net.players.find((p) => p.peer === HB.net.myPeer);
    row('équipes 1 contre 1 et armes vues', pa && pb && pa.team !== pb.team && pa.team > 0 && pb.team > 0 && pa.weapon === 5 && pb.weapon === 6, JSON.stringify({ a: pa && [pa.team, pa.weapon], b: pb && [pb.team, pb.weapon] }));
    HA.net.setLobbyOptions({ mapIndex: 2, difficulty: 2 });
    await waitFor(() => HB.net.match && HB.net.match.map === 2 && HB.net.match.diff === 2, 2000);
    row('options du salon reçues', HB.net.match && HB.net.match.map === 2 && HB.net.match.diff === 2);
    HA.net.startMatch();
    await waitFor(() => HB.net.match?.st === 'playing' && HA.playing && HB.playing, 3000);
    row('partie lancée chez l’invité (même epoch, même paire de couleurs)', HB.net.match?.st === 'playing' && HB.net.match.ep === HA.net.match.ep && HB.net.match.tc === HA.net.match.tc);
    await sleep(1600);
    HB.die(HA.net.myPeer, 2);
    HA.killBot(0, HB.net.myPeer, 1);
    await sleep(300);
    HA.firing = HB.firing = false; HA.botFiring = false;
    await sleep(600);
    const once = (sent, recv, owner) => {
      const got = recv.filter((x) => x[0] === owner);
      const ids = got.map((x) => x[1]);
      const dup = ids.length - new Set(ids).size;
      const miss = sent.filter((s) => !ids.includes(s[0])).length;
      const xbad = got.filter((g) => { const s = sent.find((q) => q[0] === g[1]); return !s || s[1] !== g[2] || Math.abs(s[2] - g[3]) > 1e-6; }).length;
      return { n: sent.length, dup, miss, xbad };
    };
    const ab = once(HA.logs.shotsSent, HB.logs.shotsRecv, HA.net.myPeer);
    const ba = once(HB.logs.shotsSent, HA.logs.shotsRecv, HB.net.myPeer);
    row('tirs reçus une fois, w et x intacts (A→B, B→A)', ab.n > 2 && ba.n > 2 && !ab.dup && !ab.miss && !ab.xbad && !ba.dup && !ba.miss && !ba.xbad, JSON.stringify({ ab, ba }));
    const botSent = HA.logs.botShotsSent.map(([id, n, w, x]) => [id + '#' + n, w, x]);
    const botRecv = HB.logs.shotsRecv.filter((x) => x[0].startsWith('bot-')).map(([o, n, w, x]) => ['bot', o + '#' + n, w, x]);
    const bb = once(botSent, botRecv, 'bot');
    row('tirs des bots reçus une fois', bb.n > 3 && !bb.dup && !bb.miss && !bb.xbad, JSON.stringify(bb));
    const dA = HA.logs.deathsRecv.filter((d) => d[0] === HB.net.myPeer);
    const flick = HA.logs.aliveChanges.filter((a) => a[0] === HB.net.myPeer).map((a) => a[2]).join();
    row('mort d’un distant : alive faux dès l’annonce, sans clignotement', flick === 'true,false,true' || flick === 'true,false', flick);
    const dB = HB.logs.deathsRecv.filter((d) => d[0] === 'bot-0');
    row('morts reçues une fois (joueur, bot)', dA.length === 1 && dA[0][1] === HA.net.myPeer && dA[0][2] === 2 && dB.length === 1 && dB[0][1] === HB.net.myPeer && dB[0][2] === 1, JSON.stringify({ dA, dB }));
    row('bots de l’hôte chez l’invité (8 = 4 + 4)', HB.logs.botsMeta.length === 8 && HB.logs.botsMeta.filter((b) => b.team === 1).length === 4, JSON.stringify(HB.logs.botsMeta.map((b) => b.team)));
    // pire cas de taille
    HA.longIds = HB.longIds = true;
    HA.stressBots = 12; HA.spawnBots(); HA.burst = HB.burst = true; HA.firing = HB.firing = HA.botFiring = true; HA.stressDeaths = HB.stressDeaths = true;
    await sleep(1800);
    HA.stressBots = 0; HA.burst = HB.burst = false; HA.firing = HB.firing = HA.botFiring = false; HA.stressDeaths = HB.stressDeaths = false;
    await sleep(300);
    // réduction directe d'une présence trop grosse (boîte blanche sur _fit)
    {
      const long = (k) => k + '-' + 'z'.repeat(118 - k.length);
      const P = { v: 1, r: 'abcdef', n: '🐙'.repeat(14), c: 7, t0: Date.now(), ph: 'play', wp: 2, k: 99, d: 99, ts: 123456789,
        s: Array.from({ length: 21 }, (_, i) => -1234.56 + i),
        sh: Array.from({ length: 10 }, (_, i) => [1000 + i, 2, -123.45, 67.89, -10.11, -55.5, 22.2, -33.3, 0.83]),
        dt: Array.from({ length: 4 }, (_, i) => [500 + i, long('killer' + i), 4]),
        ec: Array.from({ length: 8 }, (_, i) => ['k' + i + 'abcd', 123456789 + i, 1999]),
        m: { st: 'playing', ep: 2147483000, map: 2, diff: 2, tl: 179.9, w: -1, tc: 3, tm: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [long('peer' + i), 1 + (i % 2)])), res: null, ta: 123456789 },
        b: Array.from({ length: 12 }, (_, i) => [i, 1 + (i % 2), i % 3, -123.45, 67.89, -10.11, 0.123, -0.456, 0.789, 0.123, -0.456, 0.789, 100, 1, 12, 34, 2, -123.45, 67.89, -10.11, 7, 0.5]),
        bs: Array.from({ length: 16 }, (_, i) => [i % 12, 2000 + i, 1, -123.45, 67.89, -10.11, -55.5, 22.2, -33.3, 123456]),
        bd: Array.from({ length: 6 }, (_, i) => [i, 700 + i, long('tueur' + i), 3]),
      };
      const before = new TextEncoder().encode(JSON.stringify(P)).length;
      const lastSh = P.sh[P.sh.length - 1][0], lastBs = P.bs[P.bs.length - 1][1];
      const probe = new NetSession({}, 'claude', null);
      const after = probe._fit(P);
      const real = new TextEncoder().encode(JSON.stringify(P)).length;
      row('présence trop grosse réduite sous le budget (tirs récents gardés)', before > 4096 && real === after && after <= 3968 && P.sh && P.sh[P.sh.length - 1][0] === lastSh && P.bs && P.bs[P.bs.length - 1][1] === lastBs && P.m && P.s,
        `${before} o → ${after} o (sh ${P.sh ? P.sh.length : 0}, bs ${P.bs ? P.bs.length : 0}, b ${P.b ? P.b.length : 0})`);
    }
    row('pire cas : présence < 4096 o, aucun refus', world.stats.rejected === 0 && world.stats.maxBytes < 4096 && HA.net.stats.rejects === 0, `max ${world.stats.maxBytes} o, réductions ${HA.net.stats.trims}`);
    let maxRate = 0;
    for (const times of world.stats.calls.values()) {
      for (let i = 0; i < times.length; i++) { let j = i; while (j < times.length && times[j] - times[i] < 1000) j++; maxRate = Math.max(maxRate, j - i); }
    }
    row('débit ≤ 20 envois par seconde glissante', maxRate <= 20, `${maxRate}/s`);
    // fin de partie
    HA.net.endMatch(2, [40, 60]);
    await waitFor(() => HB.net.match?.st === 'results', 2000);
    const mr = HB.net.match;
    row('résultats reçus (w, res)', mr && mr.st === 'results' && mr.w === 2 && mr.res && mr.res[0] === 40 && mr.res[1] === 60, JSON.stringify(mr && { st: mr.st, w: mr.w, res: mr.res }));
    HA.net.backToLobby();
    await waitFor(() => HB.net.match?.st === 'lobby', 2000);
    HA.net.startMatch();
    await waitFor(() => HB.net.match?.st === 'playing', 2000);
    // départ de l'hôte
    await HA.net.leave();
    await waitFor(() => HB.net.isHost, 3000);
    row('départ de l’hôte : l’invité reprend, st conservé', HB.net.isHost && HB.net.match?.st === 'playing' && HB.logs.hostChanges.some((h) => h[1] === true), JSON.stringify(HB.net.match && { st: HB.net.match.st, tl: +HB.net.match.tl.toFixed(1) }));
    await HB.net.leave();
    clearInterval(loop);
    // 8 arrivées simultanées puis un 9e
    {
      const many = Array.from({ length: 10 }, (_, i) => makeHarness({ name: 'Joueur' + (i + 1) }));
      for (const h of many) h.net = new NetSession(h.game, 'claude', r.api);
      let lastM = performance.now();
      const loopM = setInterval(() => { const t = performance.now(); const d = (t - lastM) / 1000; lastM = t; for (const h of many) { try { h.frame(d); } catch (e) { console.error(e); } } }, 16);
      const res = await Promise.allSettled(many.map((h) => h.net.join('huit', { name: h.name })));
      await waitFor(() => many.every((h) => h.net.players.length === 10 && h.net.players.every((p) => p.team > 0)
        && new Set(h.net.players.map((p) => p.colorIndex)).size === 10), 5000);
      const view = many[0].net.players;
      const hosts = many.filter((h) => h.net.isHost).length;
      const agree = many.every((h) => h.net.players.every((p) => { const q = view.find((x) => x.peer === p.peer); return q && q.colorIndex === p.colorIndex && q.team === p.team; }));
      const n1 = view.filter((p) => p.team === 1).length;
      row('10 arrivées simultanées : un hôte, couleurs distinctes, 5 contre 5', res.every((x) => x.status === 'fulfilled') && hosts === 1 && agree && n1 === 5 && new Set(view.map((p) => p.colorIndex)).size === 10,
        `hôtes ${hosts}, couleurs ${view.map((p) => p.colorIndex).join('')}, éq.1=${n1}`);
      const ninth = makeHarness({ name: 'Onzième' });
      ninth.net = new NetSession(ninth.game, 'claude', r.api);
      let err = null;
      try { await ninth.net.join('huit', { name: 'Onzième' }); } catch (e) { err = e; }
      row('le 11e est refusé (salon plein)', err instanceof Error && /plein/.test(err.message), err && err.message);
      for (const h of many) await h.net.leave();
      clearInterval(loopM);
    }
    row('aucun appel hors de l’API documentée (emit/on compris)', world.violations.length === 0, world.violations.join(', ') || 'aucun');
    row('joined/left/updated en identifiants : livraisons traitées', world.stats.deliveries > 10, `${world.stats.deliveries} livraisons`);
  } catch (e) {
    console.error('strict', e);
    row('déroulé sans exception', false, e && e.stack);
  } finally {
    clearInterval(loop);
    window.__strict = { done: true, rows };
  }
}

if (URLQ.get('mode') === 'strict') runStrict();
else runSession();
