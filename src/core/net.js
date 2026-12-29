/**
 * GRAVIPOULPE — couche réseau.
 *
 * Seul canal temps réel : la capacité `room` de la page publiée sur claude.ai
 * (`await window.claude.use('room')`). Tout passe par la PRÉSENCE de chaque onglet
 * (fusion par champ, ≤ 4 KiB de JSON UTF-8, ~30 Hz) : jamais emit/on (réservés aux éditeurs).
 * Hors plateforme, `?net=local` active un transport BroadcastChannel qui imite la même API
 * (plusieurs onglets du même serveur Vite se voient).
 *
 * Modèle : chacun publie son état, ses derniers tirs et ses dernières morts ; chacun simule
 * tous les tirs ; la victime décide des dégâts ; l'hôte (plus petit `t0`, départage par `peer`)
 * attribue les équipes, simule les bots et annonce le résultat.
 *
 * Protocole de présence (v = 3). Arrondis : positions 2 décimales, vitesses 1, directions 3.
 *   v: 3, r: nonce de session, n: nom (≤ 14), c: couleur perso, t0: arrivée (ms epoch), ph: 'lobby'|'play',
 *   wp: arme principale, sk: skin, hero: pilote 0..4, va: technique E 0..1, k, d, sr: série en cours
 *   s:  [px,py,pz, vx,vy,vz, ux,uy,uz, lx,ly,lz, hp, alive, grapple(0..3), gx,gy,gz, grounded, fl, ch, ...mouvement]
 *        fl = bit 4 en charge, 8 surf, 16 libre (ancienne plongée), 32 ascension, 64 bulle ; ch = charge 0..1
 *        gx,gy,gz = point du grappin, ou sortie visée pendant un Tunnel d'eau
 *        mouvement = [code, progression 0..1, cap (rad), dy], omis hors mouvement
 *        code = numéro 1..8 + 16 × phase + 32 × (côté + 1) ; l'instant de départ se déduit de la progression et de ts
 *   sh: [[seq, w, px,py,pz, vx,vy,vz, x], ...]   10 derniers tirs ; x : charge, ou -2 pour un signal d'équipe
 *   dt: [[seq, killerId|'', w], ...]            4 dernières morts du joueur local
 *   ts: horloge de l'émetteur (ms, performance.now) — horodatage des instantanés et du ping
 *   ec: [[clé du pair, son ts, ms de rétention], ...] — écho pour estimer le ping
 *   hôte uniquement :
 *   m:  { st, ep, map, diff, tl, w, tc, tm: { peer: 1|2 }, res: [p1,p2]|null, ta }
 *        ta = horloge de l'hôte à laquelle `tl` était juste
 *   b:  [[idx, team, wp, px,py,pz, lx,ly,lz, série, au sol, hp, alive, k, d, grapple, gx,gy,gz, fl, ch, ...mouvement], ...]
 *   bs: [[idx, seq, w, px,py,pz, vx,vy,vz, x], ...]   16 derniers tirs des bots
 *   bd: [[idx, seq, killerId|'', w], ...]             6 dernières morts des bots
 * Les zones mouillées ne sont pas transmises : chacun les recalcule depuis les mêmes tirs et les mêmes techniques,
 * et elles sèchent en 8 s, ce qui efface tout écart (arrivée en cours de match, tir perdu, changement d'hôte).
 * La pression d'eau n'est pas transmise : seul le tireur en a besoin, et ses tirs le sont déjà.
 */
import * as THREE from 'three';
import { Peer } from 'peerjs';
import { TUNE } from '../config.js';
import { techNumber, techByNumber } from '../game/moves.js';
import { every, after, cancel } from './ticker.js';
import * as WORLD from '../world/maps.js';

/* ================================================================== constantes */

export const ONLINE_UNAVAILABLE_MESSAGE =
  'Le multijoueur en ligne fonctionne dans la page publiée sur claude.ai, avec les personnes à qui tu la partages. Ici, joue contre des bots.';
const ROOM_TIMEOUT_MESSAGE =
  'Le service de salons ne répond pas pour l’instant. Réessaie dans un moment, ou joue contre des bots.';

const PROTO = 10; // 10 : liaisons allégées (seules les nouveautés circulent) ; 9 : Orque Turbo et sonar ; 8 : nuage d'encre à la place de la plongée ; 7 : capacités d'arme (dix-sept gestes), bulle bouclier, dégâts exacts ; 6 : mode Duel ; 5 : le tireur décide de ses touches et les envoie (`ht`)
const VERSION_MESSAGE = 'Ce salon utilise une autre version du jeu. Recharge la page, et demande à l’hôte de faire pareil.';
const ROOM_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const PRESENCE_LIMIT = 4096; // limite de la plateforme (JSON UTF-8 de l'objet fusionné)
const PRESENCE_BUDGET = 3968; // ce qu'on s'autorise (marge)
const SEND_INTERVAL = 50; // ms → au plus ~20 envois/s
const MAX_SENDS_PER_S = 20; // plafond strict sur une seconde glissante
const KEEPALIVE = 2000; // ms : rafraîchit ts/écho (ping) même sans changement
const INTERP_DELAY = 100; // ms de retard d'interpolation
const INTERP_MAX = 320; // quand la liaison d'un joueur tremble, on l'affiche un peu plus tard plutôt que de le voir sauter
const EXTRAP_MAX = 250; // ms d'extrapolation au plus
const SETTLE_MS = 1000; // attente après l'arrivée pour voir les autres (couleur, t0)
const SETTLE_MAX_MS = 5000;
const JOIN_TIMEOUT_MS = 30000;
const STALE_SHOT_MS = 1500; // un tir reçu il y a plus longtemps n'est plus rejoué
const MAX_PLAYERS = 10;
const TEAM_SIZE = 5;
const MAX_BOTS_SENT = 12;
const HT_KEEP = 24, HT_MAX_AGE = 1500; // touches : renvoyées jusqu'à 1,5 s, dédoublonnées par numéro
const SH_KEEP = 14, DT_KEEP = 4, BS_KEEP = 24, BD_KEEP = 6;
const SH_MAX_AGE = 2500, BS_MAX_AGE = 2500, DT_MAX_AGE = 15000, BD_MAX_AGE = 15000;
const SNAP_KEEP = 32;
const POS_LIM = 5000, VEL_LIM = 600;
const OFF_CREEP = 0.01; // dérive autorisée de l'estimation de décalage d'horloge (10 ms/s)
const W_MAX = 15; // index d'arme le plus grand accepté pour un tir (0..6)
const MAIN_WEAPONS = [0,1,2,5,10,11,12,13,14,15];
const MAX_COLORS = 10;
const wpOk = (x, def = 0) => (Number.isInteger(x) && MAIN_WEAPONS.includes(x) ? x : def);
const GRAPPLE_STATES = ['idle', 'shoot', 'attached', 'retract'];
const GRAPPLE_CODE = { idle: 0, shoot: 1, attached: 2, retract: 3 };
const FL_CHARGE = 4, FL_SURF = 8, FL_CLIMB = 32, FL_SHIELD = 64;
/** Gestes communs d'un poulpe distant, lus par les modèles, les tirs et les bots. */
export function setGlide(b, fl) {
  b.surf = (fl & FL_SURF) !== 0;
  b.climb = (fl & FL_CLIMB) !== 0;
}

const MAPS_COUNT = () => (Array.isArray(WORLD.MAPS) && WORLD.MAPS.length ? WORLD.MAPS.length : 1);
const TEAM_COLOR_COUNT = () => (Array.isArray(WORLD.TEAM_COLORS) && WORLD.TEAM_COLORS.length ? WORLD.TEAM_COLORS.length : 4);
const botName = (idx) => {
  const names = Array.isArray(WORLD.BOT_NAMES) && WORLD.BOT_NAMES.length ? WORLD.BOT_NAMES : ['Bot'];
  return names[idx % names.length];
};
const matchTime = () => (isNum(TUNE.matchTime) && TUNE.matchTime > 0 ? TUNE.matchTime : 180);

/* ================================================================== utilitaires */

const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function isNum(x) { return typeof x === 'number' && Number.isFinite(x); }
const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const fin = (x, def = 0) => (isNum(x) ? x : def);
/** Nombre borné (sinon `def`). */
const num = (x, lo, hi, def) => (isNum(x) ? clampN(x, lo, hi) : def);
/** Entier arrondi puis borné (sinon `def`). */
const intC = (x, lo, hi, def) => (isNum(x) ? clampN(Math.round(x), lo, hi) : def);
/** Entier exact dans [lo, hi] (sinon `def`). */
const intS = (x, lo, hi, def) => (Number.isSafeInteger(x) && x >= lo && x <= hi ? x : def);
const idStr = (x) => (typeof x === 'string' && x.length > 0 && x.length <= 128 ? x : null);
const vecOk = (v) => !!v && isNum(v.x) && isNum(v.y) && isNum(v.z);

function utf8Len(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { n += 4; i++; } else n += 3;
    } else n += 3;
  }
  return n;
}

function randomId(len = 8) {
  let s = '';
  while (s.length < len) s += Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
  return s.slice(0, len);
}

function uuid() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch { /* ignore */ }
  return `${randomId(8)}-${randomId(4)}-${randomId(4)}-${randomId(4)}-${randomId(12)}`;
}

/** Clé courte (FNV-1a) d'un identifiant de pair, pour l'écho de ping. */
function keyOf(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/**
 * Nom affichable sûr : texte brut, sans caractères de contrôle ni d'inversion bidi,
 * ≤ 14 caractères (points de code). À afficher avec textContent, jamais innerHTML.
 */
export function sanitizeName(s, fallback = 'Poulpe') {
  if (typeof s !== 'string') return fallback;
  let t = s.slice(0, 200);
  try { t = t.normalize('NFC'); } catch { /* ignore */ }
  t = t.replace(/\s+/g, ' ').trim();
  let out = '';
  let n = 0;
  for (const ch of t) {
    const cp = ch.codePointAt(0);
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) continue;
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    if (cp === 0x200b || cp === 0x200e || cp === 0x200f || (cp >= 0x202a && cp <= 0x202e)
      || (cp >= 0x2066 && cp <= 0x2069) || cp === 0xfeff || cp === 0x2028 || cp === 0x2029) continue;
    out += ch;
    if (++n >= 14) break;
  }
  out = out.trim();
  return out || fallback;
}

function roomError(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

function withTimeout(promise, ms, label = 'timeout') {
  let t = 0;
  return Promise.race([
    promise,
    new Promise((_, rej) => { t = setTimeout(() => rej(roomError(label, label)), ms); }),
  ]).finally(() => clearTimeout(t));
}

function joinErrorMessage(e) {
  const code = String(e?.code || e?.name || e?.message || '').toLowerCase();
  if (code.includes('timeout')) return 'Le salon ne répond pas. Réessaie dans un moment.';
  if (code.includes('invalid')) return 'Code de salon invalide : utilise seulement des lettres et des chiffres.';
  if (code.includes('exhaust') || code.includes('full') || code.includes('limit')) return 'Ce salon est plein ou trop sollicité. Réessaie plus tard.';
  if (code.includes('permission') || code.includes('denied') || code.includes('auth')) return 'Accès au salon refusé.';
  if (code.includes('unavailable') || code.includes('network')) return 'Connexion impossible pour l’instant. Réessaie.';
  return 'Impossible de rejoindre le salon. Réessaie.';
}

/* ================================================================== détection */

let _useCache = null; // { owner, promise }
const TIMEOUT = Symbol('timeout');

function isRoomApi(v) {
  try { return !!v && (typeof v === 'object' || typeof v === 'function') && typeof v.join === 'function'; } catch { return false; }
}

/**
 * Cherche le canal de salons.
 * -> { kind: 'claude' | 'local' | null, api, message } ; ne lève jamais.
 * `window.claude.use('room')` peut répondre lentement : la demande en cours est gardée et
 * réutilisée par l'appel suivant.
 */
export async function detectRoom(timeoutMs = 6000) {
  const none = (message) => ({ kind: null, api: null, message });
  try {
    let params;
    try { params = new URLSearchParams(globalThis.location?.search || ''); } catch { params = new URLSearchParams(); }
    if (params.get('net') === 'local') {
      if (typeof BroadcastChannel === 'function') return { kind: 'local', api: createLocalRoomApi(), message: '' };
      return none('Ce navigateur ne permet pas le test local entre onglets.');
    }
    if (globalThis.document?.querySelector('meta[name="gravipoulpe-lan"]')) {
      return { kind: 'lan', api: { join: joinLan }, message: '' };
    }
    const p2pOk = typeof RTCPeerConnection === 'function';
    if (params.get('net') === 'p2p' && p2pOk) return { kind: 'p2p', api: { join: joinP2P }, message: '' };
    const claude = typeof window !== 'undefined' ? window.claude : undefined;
    let use = null;
    try { use = claude && (typeof claude === 'object' || typeof claude === 'function') ? claude.use : null; } catch { use = null; }
    // Hors claude.ai (Vercel, autre hébergeur) : salons pair à pair WebRTC.
    if (typeof use !== 'function') return p2pOk ? { kind: 'p2p', api: { join: joinP2P }, message: '' } : none(ONLINE_UNAVAILABLE_MESSAGE);
    if (!_useCache || _useCache.owner !== claude) {
      const promise = new Promise((resolve) => {
        try { Promise.resolve(use.call(claude, 'room')).then(resolve, () => resolve(null)); } catch { resolve(null); }
      });
      const entry = { owner: claude, promise };
      _useCache = entry;
      promise.then((v) => { if (_useCache === entry && !isRoomApi(v)) _useCache = null; });
    }
    let timer = 0;
    const v = await Promise.race([
      _useCache.promise,
      new Promise((r) => { timer = setTimeout(() => r(TIMEOUT), Math.max(0, fin(timeoutMs, 6000))); }),
    ]);
    clearTimeout(timer);
    if (v === TIMEOUT) return none(ROOM_TIMEOUT_MESSAGE);
    if (isRoomApi(v)) return { kind: 'claude', api: v, message: '' };
    return none(ONLINE_UNAVAILABLE_MESSAGE);
  } catch {
    return none(ONLINE_UNAVAILABLE_MESSAGE);
  }
}

/* ================================================================== transport local (BroadcastChannel) */

const LOCAL_PREFIX = 'gravipoulpe-room:';
const LOCAL_TIMEOUT = 9000; // un petit PC peut se figer plusieurs secondes en chargeant une carte ; un vrai départ envoie « bye »
const FROZEN_MS = 1800; // veille en retard d'autant : c'est nous qui dormions, pas les autres
const LOCAL_HEARTBEAT = 1000;
const LOCAL_COALESCE = 33;
let _tabPeer = null;
const tabPeer = () => (_tabPeer || (_tabPeer = uuid()));

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

/**
 * Imite l'espace `room` de la plateforme avec BroadcastChannel (test hors plateforme).
 * Même API : join(name) -> { presence, peers, onPeers, connected, onConnection, leave }.
 */
export function createLocalRoomApi() {
  return Object.freeze({
    async join(name) {
      if (typeof name !== 'string' || !ROOM_RE.test(name)) throw roomError('invalid_argument', 'nom de salon invalide');
      if (typeof BroadcastChannel !== 'function') throw roomError('unavailable', 'BroadcastChannel absent');
      await sleep(40);
      return new LocalRoom(name).api;
    },
  });
}

async function joinLan(name) {
  if (!ROOM_RE.test(name)) throw new Error('Salon invalide');
  const ws = new WebSocket('ws://' + location.host + '/' + name);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => ws.close(), 5000);
    ws.onopen = () => { clearTimeout(timer); resolve(); };
    ws.onclose = () => { clearTimeout(timer); reject(new Error('Salon complet ou inaccessible')); };
  });
  const channel = {
    postMessage(data) { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); },
    close() { ws.close(); },
  };
  const room = new LocalRoom(name, channel);
  ws.onmessage = e => room.onMsg(JSON.parse(e.data));
  ws.onclose = () => room.close();
  return room.api;
}

/* ================================================================== transport pair à pair (WebRTC, PeerJS) */

/*
 * Sur un hébergement statique (Vercel), pas de serveur temps réel : les navigateurs se parlent en WebRTC.
 * Le serveur public PeerJS ne sert qu'à la mise en relation (et à son relais TURN si un réseau bloque le pair à pair).
 * Topologie en étoile : le premier arrivé réserve l'identifiant du salon et relaie les messages de chacun
 * vers tous les autres, comme server.mjs. S'il part, les autres se disputent l'identifiant ; le gagnant devient
 * relais, les autres s'y reconnectent. Les présences se renvoient chaque seconde, donc rien ne se perd durablement.
 * ?peerhost=hote:port pointe vers un autre serveur PeerJS (tests locaux).
 */
const P2P_PREFIX = 'gravipoulpe-v1-';
const P2P_JOIN_MS = 15000;
/** Octets en attente sur une liaison au-delà desquels on saute des envois : mieux vaut du frais que tout, en retard. */
const FILE_MAX = 5000;
/** Listes d'événements : seules les nouvelles entrées partent, le receveur garde les dernières. */
const EVENEMENTS = { sh: 24, bs: 40, ht: 32, dt: 6, bd: 10 };

/** Cases changées d'un tableau plat, [place, valeur, place, valeur…] ; null s'il faut le renvoyer entier. */
function cases(avant, apres) {
  if (!Array.isArray(avant) || avant.length !== apres.length) return null;
  const l = [];
  for (let i = 0; i < apres.length; i++) if (avant[i] !== apres[i]) { if (typeof apres[i] === 'object') return null; l.push(i, apres[i]); }
  return l.length < apres.length ? l : null;
}
const appliquer = (base, l) => { const r = base.slice(); for (let i = 0; i + 1 < l.length; i += 2) if (l[i] >= 0 && l[i] < r.length) r[l[i]] = l[i + 1]; return r; };

/**
 * Une liaison WebRTC. L'état d'un joueur pèse jusqu'à 4 Ko et part 20 fois par seconde vers chacun : envoyé en entier,
 * il sature une box ordinaire et tout le monde se met à sauter. La liaison est ordonnée et fiable : on n'y met donc que
 * les champs changés depuis le dernier envoi réussi, et rien du tout tant qu'elle est engorgée.
 */
class Lien {
  constructor(conn) { this.conn = conn; this.vus = new Map(); this.octets = this.sautes = 0; }
  engorge() { return (this.conn.dataChannel?.bufferedAmount || 0) > FILE_MAX; }
  /** `champs` : { clé: json } de l'état, calculé une fois pour toutes les liaisons. */
  etat(d, champs) {
    const { conn } = this; if (!conn.open) return;
    const avant = this.vus.get(d.peer);
    if (!avant) { // premier état : complet, lisible par toutes les versions du jeu
      this.vus.set(d.peer, { champs, listes: this._listes(d.presence), s: d.presence.s, b: d.presence.b });
      this._pousse({ type: d.type, peer: d.peer, presence: d.presence, at: d.at }); return;
    }
    if (this.engorge()) { this.sautes++; return; } // le prochain envoi portera tout ce qui a changé d'ici là
    const s = {}, e = {}, x = [], c = {}; let q;
    for (const k in champs) if (champs[k] !== avant.champs[k]) {
      if (EVENEMENTS[k]) { const neufs = d.presence[k].filter((v) => !avant.listes[k]?.has(JSON.stringify(v))); if (neufs.length) e[k] = neufs; }
      else if (k === 's' && (q = cases(avant.s, d.presence.s))) c.s = q;
      else if (k === 'b' && Array.isArray(avant.b)) { // un poulpe de l'hôte par ligne : [numéro, cases changées] ou sa ligne entière
        c.b = d.presence.b.map((l) => { const v = avant.b.find((o) => o[0] === l[0]), z = v && cases(v, l); return z ? [l[0], z] : l; });
      } else s[k] = d.presence[k];
    }
    for (const k in avant.champs) if (!(k in champs) && !EVENEMENTS[k]) x.push(k);
    avant.champs = champs; avant.listes = this._listes(d.presence); avant.s = d.presence.s; avant.b = d.presence.b;
    const m = { type: 'd', peer: d.peer, s, at: d.at };
    if (Object.keys(e).length) m.e = e; if (x.length) m.x = x; if (c.s) m.cs = c.s; if (c.b) m.cb = c.b;
    this._pousse(m);
  }
  _listes(p) { const l = {}; for (const k in EVENEMENTS) if (p[k]) l[k] = new Set(p[k].map((v) => JSON.stringify(v))); return l; }
  brut(d) { if (d.type === 'bye') this.vus.delete(d.peer); if (this.conn.open) this._pousse(d); }
  _pousse(m) { try { this.conn.send(m); } catch { /* ignore */ } }
}
const enChamps = (p) => { const c = {}; for (const k in p) c[k] = JSON.stringify(p[k]); return c; };
function peerOptions() {
  let params;
  try { params = new URLSearchParams(globalThis.location?.search || ''); } catch { params = new URLSearchParams(); }
  const custom = params.get('peerhost');
  if (!custom || !/^[\w.-]+(:\d+)?$/.test(custom)) return { debug: 0 };
  const [host, port] = custom.split(':');
  return { debug: 0, host, port: Number(port || 9000), path: '/', secure: false, key: 'peerjs' };
}

class P2PChannel {
  constructor(name) {
    this.hostId = P2P_PREFIX + name;
    this.onmessage = null;
    this.closed = false;
    this.role = null; // 'host' | 'client'
    this.peer = null;
    this.conns = new Map(); // hôte : DataConnection -> pair de jeu (ou null)
    this.liens = new Map(); // DataConnection -> Lien
    this.etats = new Map(); // pair -> dernier état complet reçu
    this.conn = null; // client : liaison vers l'hôte
    this.attempt = 0;
    this.started = false;
    this.heard = 0;
    // chien de garde : un onglet fermé ne signale pas toujours la fin de la liaison WebRTC
    this.dog = every(() => {
      const t = nowMs(), asleep = t - (this.dogAt || t) > 1000 + FROZEN_MS;
      this.dogAt = t;
      if (this.closed || this.role !== 'client') return;
      if (asleep) this.heard = Math.max(this.heard, t - LOCAL_TIMEOUT + 3000); // laisse arriver les messages en file
      if (t - this.heard > LOCAL_TIMEOUT) this.lost();
    }, 1000);
  }

  _lien(conn) { let l = this.liens.get(conn); if (!l) this.liens.set(conn, l = new Lien(conn)); return l; }

  /** Un message allégé redevient un état complet ; null s'il manque sa base. */
  complete(d) {
    if (d.type === 'bye') { this.etats.delete(d.peer); return d; }
    if (d.type !== 'd') { if (d.presence && typeof d.presence === 'object') this.etats.set(d.peer, d.presence); return d; }
    const base = this.etats.get(d.peer);
    if (!base || !d.s || typeof d.s !== 'object') return null;
    const p = { ...base, ...d.s };
    if (Array.isArray(d.cs) && Array.isArray(base.s)) p.s = appliquer(base.s, d.cs);
    if (Array.isArray(d.cb) && Array.isArray(base.b)) p.b = d.cb.map((l) => { if (!Array.isArray(l) || !Array.isArray(l[1]) || l.length !== 2) return l; const v = base.b.find((o) => o[0] === l[0]); return v ? appliquer(v, l[1]) : null; }).filter(Boolean);
    if (Array.isArray(d.x)) for (const k of d.x) delete p[k];
    if (d.e && typeof d.e === 'object') for (const k in d.e) if (EVENEMENTS[k] && Array.isArray(d.e[k])) p[k] = [...(base[k] || []), ...d.e[k]].slice(-EVENEMENTS[k]);
    this.etats.set(d.peer, p);
    return { type: 'state', peer: d.peer, presence: p, at: d.at, frais: true };
  }

  deliver(data) {
    if (this.closed || !data || typeof data !== 'object') return;
    try { this.onmessage?.({ data }); } catch { /* ignore */ }
  }

  /** Premier branchement : résout quand on est hôte ou relié à l'hôte. */
  start() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Impossible de joindre le salon (réseau ou pare-feu).')), P2P_JOIN_MS);
      this._ready = () => { clearTimeout(timer); resolve(); };
      this._fail = (e) => { clearTimeout(timer); reject(e); };
      this.claim();
    });
  }

  _ok() { this.started = true; this.heard = nowMs(); const f = this._ready; this._ready = this._fail = null; f?.(); }

  /** Tente de devenir le relais du salon ; sinon s'y connecte en client. */
  claim() {
    if (this.closed) return;
    this.reset();
    const peer = new Peer(this.hostId, peerOptions());
    this.peer = peer;
    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.role = 'host';
      this.attempt = 0;
      this._ok();
    });
    peer.on('connection', (conn) => this.accept(conn));
    peer.on('disconnected', () => { if (this.peer === peer && !this.closed && this.role === 'host') try { peer.reconnect(); } catch { /* ignore */ } });
    peer.on('error', (e) => {
      if (this.peer !== peer || this.closed) return;
      if (e.type === 'unavailable-id') this.joinHost();
      else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed') this.retry(e);
      else if (e.type === 'browser-incompatible') this._fail?.(new Error('Ce navigateur ne permet pas le jeu en ligne.'));
    });
  }

  joinHost() {
    if (this.closed) return;
    this.reset();
    const peer = new Peer(peerOptions());
    this.peer = peer;
    peer.on('open', () => {
      if (this.peer !== peer) return;
      const conn = peer.connect(this.hostId, { serialization: 'json', reliable: true });
      this.conn = conn;
      // relais fantôme (identifiant pas encore libéré) : on n'attend pas indéfiniment
      after(() => { if (this.conn === conn && !conn.open) this.lost(); }, 6000);
      conn.on('open', () => {
        if (this.conn !== conn) return;
        this.role = 'client';
        this.attempt = 0;
        this._ok();
      });
      conn.on('data', (d) => { if (this.conn === conn && d && typeof d === 'object') { this.heard = nowMs(); const q = this.complete(d); if (q) this.deliver(q); } });
      conn.on('close', () => { if (this.conn === conn) this.lost(); });
      conn.on('error', () => { if (this.conn === conn) this.lost(); });
    });
    peer.on('error', (e) => {
      if (this.peer !== peer || this.closed) return;
      // l'hôte a disparu entre-temps : on tente de prendre sa place
      if (e.type === 'peer-unavailable') this.lost();
      else this.retry(e);
    });
  }

  /** L'hôte est parti : délai aléatoire puis course à l'identifiant. */
  lost() {
    if (this.closed) return;
    this.conn = null;
    this.retry();
  }

  retry(e) {
    if (this.closed) return;
    this.attempt++;
    if (this.attempt > 8 && !this.started) {
      this._fail?.(e || new Error('Salon injoignable.'));
      this.close();
      return;
    }
    this.reset();
    after(() => this.claim(), 150 + Math.random() * 450 * Math.min(this.attempt, 6));
  }

  accept(conn) {
    if (this.closed || this.role !== 'host') { try { conn.close(); } catch { /* ignore */ } return; }
    if (this.conns.size >= 9) { conn.on('open', () => conn.close()); return; }
    this.conns.set(conn, null);
    let count = 0, t0 = nowMs();
    conn.on('data', (d) => {
      if (!d || typeof d !== 'object' || typeof d.peer !== 'string' || d.peer.length > 100 || !['hello', 'state', 'd', 'bye'].includes(d.type)) return;
      const t = nowMs();
      if (t - t0 > 1000) { t0 = t; count = 0; }
      if (++count > 120) return; // inondation : on ignore
      const known = this.conns.get(conn);
      if (known === null) this.conns.set(conn, d.peer);
      else if (known !== d.peer) return;
      const q = this.complete(d);
      if (!q) return;
      this.relay(q, conn);
      this.deliver(q);
    });
    const gone = () => {
      if (!this.conns.has(conn)) return;
      const p = this.conns.get(conn);
      this.conns.delete(conn); this.liens.delete(conn);
      if (p) { this.etats.delete(p); const bye = { type: 'bye', peer: p }; this.relay(bye, null); this.deliver(bye); }
    };
    conn.on('close', gone);
    conn.on('error', gone);
  }

  relay(d, except) {
    const etat = d.type === 'state' && d.presence, champs = etat && enChamps(d.presence);
    for (const c of this.conns.keys()) {
      if (c === except || !c.open) continue;
      if (etat) this._lien(c).etat(d, champs); else this._lien(c).brut(d);
    }
  }

  postMessage(d) {
    if (this.closed) return;
    if (this.role === 'host') this.relay(d, null);
    else if (this.conn?.open) { if (d.type === 'state') this._lien(this.conn).etat(d, enChamps(d.presence)); else this._lien(this.conn).brut(d); }
  }

  reset() {
    for (const c of this.conns.keys()) try { c.close(); } catch { /* ignore */ }
    this.conns.clear(); this.liens.clear(); this.etats.clear();
    try { this.conn?.close(); } catch { /* ignore */ }
    this.conn = null;
    const p = this.peer;
    this.peer = null;
    this.role = null;
    try { p?.destroy(); } catch { /* ignore */ }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    cancel(this.dog);
    setTimeout(() => this.reset(), 250); // laisse partir le dernier « bye »
  }
}

async function joinP2P(name) {
  if (!ROOM_RE.test(name)) throw new Error('Salon invalide');
  const channel = new P2PChannel(name.toLowerCase().replace(/[^a-z0-9-]/g, '-'));
  await channel.start();
  globalThis.__gpP2P = channel; // diagnostic (rôle, tentatives)
  const room = new LocalRoom(name, channel);
  return room.api;
}

class LocalRoom {
  constructor(name, channel) {
    this.peer = tabPeer();
    this.mine = deepFreeze({});
    this.myUpdatedAt = Date.now();
    this.others = new Map(); // peer -> { presence, json, updatedAt, heard }
    this.listeners = new Set();
    this.connListeners = new Set();
    this.open = true;
    this.pending = { joined: new Set(), left: new Map(), updated: new Set() };
    this.cache = null;
    this.flushT = 0;
    this.sendT = 0;
    this.lastSend = -1e9;
    this.waiters = [];
    this.debug = { calls: 0, sends: 0, maxBytes: 2, lastBytes: 2, rejected: 0, callTimes: [] };
    this.bc = channel || new BroadcastChannel(LOCAL_PREFIX + name);
    this.bc.onmessage = (e) => this.onMsg(e.data);
    this.hb = every(() => this.post('state'), LOCAL_HEARTBEAT);
    this.sw = every(() => this.sweep(), 500);
    this.onHide = () => this.close();
    try { globalThis.addEventListener?.('pagehide', this.onHide); } catch { /* ignore */ }
    this.post('hello');
    this.pending.joined.add(this.peer);
    this.scheduleFlush();
    const self = this;
    this.api = Object.freeze({
      presence: (patch) => self.presence(patch),
      peers: () => self.peers(),
      onPeers: (fn, onError) => self.onPeers(fn, onError),
      connected: () => self.open,
      onConnection(fn) {
        if (typeof fn !== 'function') throw roomError('invalid_argument', 'fonction attendue');
        self.connListeners.add(fn);
        return () => self.connListeners.delete(fn);
      },
      leave: async () => { self.close(); },
      emit() { throw roomError('permission_denied', 'Les sujets d’événements sont réservés aux éditeurs.'); },
      on() { throw roomError('permission_denied', 'Les sujets d’événements sont réservés aux éditeurs.'); },
      _debug: this.debug,
    });
  }

  post(type) {
    if (!this.open) return;
    try { this.bc.postMessage({ type, peer: this.peer, presence: this.mine, at: this.myUpdatedAt }); } catch { /* ignore */ }
  }

  onMsg(d) {
    if (!this.open || !d || typeof d !== 'object' || typeof d.peer !== 'string' || d.peer === this.peer) return;
    const t = nowMs();
    if (d.type === 'bye') {
      const o = this.others.get(d.peer);
      if (o) {
        this.others.delete(d.peer);
        this.pending.left.set(d.peer, this.entry(d.peer, o.presence, o.updatedAt));
        this.pending.joined.delete(d.peer);
        this.pending.updated.delete(d.peer);
        this.changed();
      }
      return;
    }
    if (d.type !== 'hello' && d.type !== 'state') return;
    const raw = d.presence && typeof d.presence === 'object' ? d.presence : {};
    let json;
    try { json = d.frais ? NaN : JSON.stringify(raw); } catch { return; } // `frais` : la liaison sait déjà que c'est nouveau
    const o = this.others.get(d.peer);
    if (!o) {
      this.others.set(d.peer, { presence: deepFreeze(raw), json, updatedAt: isNum(d.at) ? d.at : Date.now(), heard: t });
      this.pending.joined.add(d.peer);
      this.pending.left.delete(d.peer);
      this.changed();
    } else {
      o.heard = t;
      if (o.json !== json) {
        o.presence = deepFreeze(raw);
        o.json = json;
        o.updatedAt = isNum(d.at) ? d.at : Date.now();
        this.pending.updated.add(d.peer);
        this.changed();
      }
    }
    if (d.type === 'hello') this.post('state');
  }

  sweep() {
    const t = nowMs();
    if (t - (this.sweepAt || t) > 500 + FROZEN_MS) for (const o of this.others.values()) o.heard = Math.max(o.heard, t - LOCAL_TIMEOUT + 3000);
    this.sweepAt = t;
    for (const [p, o] of this.others) {
      if (t - o.heard > LOCAL_TIMEOUT) {
        this.others.delete(p);
        this.pending.left.set(p, this.entry(p, o.presence, o.updatedAt));
        this.pending.joined.delete(p);
        this.pending.updated.delete(p);
        this.changed();
      }
    }
  }

  changed() { this.cache = null; this.scheduleFlush(); }

  presence(patch) {
    this.debug.calls++;
    const t = nowMs();
    this.debug.callTimes.push(t);
    if (this.debug.callTimes.length > 400) this.debug.callTimes.splice(0, 200);
    if (!this.open) return Promise.reject(roomError('failed_precondition', 'salon quitté'));
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return Promise.reject(roomError('invalid_argument', 'objet attendu'));
    const merged = { ...this.mine };
    for (const k of Object.keys(patch)) {
      if (patch[k] === null) delete merged[k];
      else merged[k] = patch[k];
    }
    let json;
    try { json = JSON.stringify(merged); } catch { return Promise.reject(roomError('invalid_argument', 'JSON invalide')); }
    const bytes = utf8Len(json);
    if (bytes > PRESENCE_LIMIT) {
      this.debug.rejected++;
      return Promise.reject(roomError('invalid_argument', `présence trop grosse (${bytes} octets)`));
    }
    this.debug.lastBytes = bytes;
    if (bytes > this.debug.maxBytes) this.debug.maxBytes = bytes;
    this.mine = deepFreeze(JSON.parse(json));
    this.myUpdatedAt = Date.now();
    this.pending.updated.add(this.peer);
    this.changed();
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      if (this.sendT) return;
      const wait = Math.max(0, this.lastSend + LOCAL_COALESCE - nowMs());
      this.sendT = after(() => {
        this.sendT = 0;
        this.lastSend = nowMs();
        this.debug.sends++;
        this.post('state');
        const w = this.waiters;
        this.waiters = [];
        for (const f of w) f();
      }, wait);
    });
  }

  entry(peer, presence, updatedAt) {
    return Object.freeze({ peer, by: 'local-user', isMe: true, sameTab: peer === this.peer, kind: 'user', guest: false, presence, updatedAt });
  }

  peers() {
    if (!this.cache) {
      const arr = [this.entry(this.peer, this.mine, this.myUpdatedAt)];
      for (const [p, o] of this.others) arr.push(this.entry(p, o.presence, o.updatedAt));
      this.cache = Object.freeze(arr);
    }
    return this.cache;
  }

  onPeers(fn, onError) {
    if (typeof fn !== 'function') throw roomError('invalid_argument', 'fonction attendue');
    const l = { fn, onError, first: true };
    this.listeners.add(l);
    this.scheduleFlush();
    return () => this.listeners.delete(l);
  }

  scheduleFlush() {
    if (this.flushT || !this.open) return;
    const wait = Math.max(0, (this.lastFlush || -1e9) + 16 - nowMs());
    this.flushT = after(() => this.flush(), wait);
  }

  flush() {
    this.flushT = 0;
    this.lastFlush = nowMs();
    if (!this.open) return;
    const list = this.peers();
    const byId = new Map(list.map((e) => [e.peer, e]));
    const P = this.pending;
    const has = P.joined.size || P.left.size || P.updated.size;
    const joined = [...P.joined].filter((id) => byId.has(id)).map((id) => byId.get(id));
    const updated = [...P.updated].filter((id) => byId.has(id) && !P.joined.has(id)).map((id) => byId.get(id));
    const left = [...P.left.values()].filter((e) => !byId.has(e.peer));
    this.pending = { joined: new Set(), left: new Map(), updated: new Set() };
    for (const l of [...this.listeners]) {
      let ev;
      if (l.first) { l.first = false; ev = Object.freeze({ peers: list, joined: list.slice(), left: [], updated: [] }); }
      else if (has) ev = Object.freeze({ peers: list, joined, left, updated });
      else continue;
      try { l.fn(ev); } catch (e) { console.error('[net/local] onPeers', e); }
    }
  }

  close() {
    if (!this.open) return;
    this.post('bye');
    this.open = false;
    for (const id of [this.hb, this.sw, this.flushT, this.sendT]) cancel(id);
    for (const f of this.waiters) f();
    this.waiters = [];
    try { this.bc.close(); } catch { /* ignore */ }
    try { globalThis.removeEventListener?.('pagehide', this.onHide); } catch { /* ignore */ }
    for (const f of this.connListeners) { try { f(false); } catch { /* ignore */ } }
    this.listeners.clear();
    this.connListeners.clear();
  }
}

/* ================================================================== validation des présences reçues */

function parseSeqList(arr, max, parseOne) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (let i = 0; i < arr.length && i < max; i++) {
    const e = parseOne(arr[i]);
    if (e) out.push(e);
  }
  out.sort((a, b) => a.seq - b.seq);
  return out;
}

function parseX(x) {
  if (!isNum(x)) return 0;
  return clampN(x, -1e9, 1e9);
}

function parseShot(e, withIdx) {
  if (!Array.isArray(e)) return null;
  const o = withIdx ? 1 : 0;
  if (e.length < 8 + o) return null;
  const idx = withIdx ? intS(e[0], 0, 63, -1) : 0;
  const seq = intS(e[o], 1, Number.MAX_SAFE_INTEGER, -1);
  const w = intS(e[o + 1], 0, W_MAX, -1);
  if (idx < 0 || seq < 0 || w < 0) return null;
  for (let i = o + 2; i < o + 8; i++) if (!isNum(e[i])) return null;
  return {
    idx, seq, w,
    p: [clampN(e[o + 2], -POS_LIM, POS_LIM), clampN(e[o + 3], -POS_LIM, POS_LIM), clampN(e[o + 4], -POS_LIM, POS_LIM)],
    v: [clampN(e[o + 5], -VEL_LIM, VEL_LIM), clampN(e[o + 6], -VEL_LIM, VEL_LIM), clampN(e[o + 7], -VEL_LIM, VEL_LIM)],
    x: parseX(e[o + 8]),
  };
}

const HIT_LIM = 200; // aucun tir ne fait plus, tête comprise
function parseHit(e) {
  if (!Array.isArray(e) || e.length < 8) return null;
  const seq = intS(e[0], 1, Number.MAX_SAFE_INTEGER, -1), victim = idStr(e[1]), bot = intS(e[2], -1, 63, -2), w = intS(e[3], 0, W_MAX, -1);
  if (seq < 0 || !victim || bot < -1 || w < 0) return null;
  for (let i = 4; i < 8; i++) if (!isNum(e[i])) return null;
  return { seq, victim, bot, w, damage: clampN(e[4], 0, HIT_LIM), d: [clampN(e[5], -1, 1), clampN(e[6], -1, 1), clampN(e[7], -1, 1)] };
}

function parseDeath(e, withIdx) {
  if (!Array.isArray(e)) return null;
  const o = withIdx ? 1 : 0;
  if (e.length < 3 + o) return null;
  const idx = withIdx ? intS(e[0], 0, 63, -1) : 0;
  const seq = intS(e[o], 1, Number.MAX_SAFE_INTEGER, -1);
  if (idx < 0 || seq < 0) return null;
  const killer = idStr(e[o + 1]);
  const wv = intS(e[o + 2], -1, W_MAX, -1);
  return { idx, seq, killer, w: wv < 0 ? null : wv };
}

const NO_MOVE = [0, 0, 0, 0];
/** Mouvement Shift : quatre nombres après l'état. Tout champ douteux vaut « pas de mouvement ». */
function parseMove(e, at) {
  if (e.length < at + 4) return NO_MOVE;
  const code = intS(e[at], 1, 255, 0);
  if (!techByNumber(code & 31) || (code >> 6) > 2 || !isNum(e[at + 1]) || !isNum(e[at + 2]) || !isNum(e[at + 3])) return NO_MOVE;
  return [code, clampN(e[at + 1], 0, 1), clampN(e[at + 2], -7, 7), clampN(e[at + 3], -1, 1)];
}

/** État `s` d'un joueur : 21 nombres (plus le mouvement) -> tableau normalisé, ou null. */
function parseS(s) {
  if (!Array.isArray(s) || s.length < 21) return null;
  for (let i = 0; i < 21; i++) if (!isNum(s[i])) return null;
  return [
    clampN(s[0], -POS_LIM, POS_LIM), clampN(s[1], -POS_LIM, POS_LIM), clampN(s[2], -POS_LIM, POS_LIM),
    clampN(s[3], -VEL_LIM, VEL_LIM), clampN(s[4], -VEL_LIM, VEL_LIM), clampN(s[5], -VEL_LIM, VEL_LIM),
    clampN(s[6], -2, 2), clampN(s[7], -2, 2), clampN(s[8], -2, 2),
    clampN(s[9], -2, 2), clampN(s[10], -2, 2), clampN(s[11], -2, 2),
    clampN(s[12], 0, 1000), s[13] ? 1 : 0, intC(s[14], 0, 3, 0),
    clampN(s[15], -POS_LIM, POS_LIM), clampN(s[16], -POS_LIM, POS_LIM), clampN(s[17], -POS_LIM, POS_LIM),
    s[18] ? 1 : 0, intC(s[19], 0, 127, 0), clampN(s[20], 0, 1), ...parseMove(s, 21),
  ];
}

const BOT_FIELDS = 21;
/** Un bot de l'hôte : 21 nombres (plus le mouvement) -> objet normalisé, ou null. */
function parseBot(e) {
  if (!Array.isArray(e) || e.length < BOT_FIELDS) return null;
  for (let i = 0; i < BOT_FIELDS; i++) if (!isNum(e[i])) return null;
  const idx = intS(e[0], 0, 63, -1);
  if (idx < 0) return null;
  return {
    idx,
    team: intC(e[1], 0, 2, 0),
    wp: wpOk(e[2]),
    p: [clampN(e[3], -POS_LIM, POS_LIM), clampN(e[4], -POS_LIM, POS_LIM), clampN(e[5], -POS_LIM, POS_LIM)],
    l: [clampN(e[6], -2, 2), clampN(e[7], -2, 2), clampN(e[8], -2, 2)],
    sr: intC(e[9], 0, 999, 0),
    gr: e[10] ? 1 : 0,
    hp: clampN(e[11], 0, 1000),
    alive: e[12] ? 1 : 0,
    k: intC(e[13], 0, 99999, 0),
    d: intC(e[14], 0, 99999, 0),
    g: intC(e[15], 0, 3, 0),
    gp: [clampN(e[16], -POS_LIM, POS_LIM), clampN(e[17], -POS_LIM, POS_LIM), clampN(e[18], -POS_LIM, POS_LIM)],
    fl: intC(e[19], 0, 127, 0),
    ch: clampN(e[20], 0, 1),
    mv: parseMove(e, BOT_FIELDS),
  };
}

function parseTeams(tm) {
  const map = new Map();
  if (!tm || typeof tm !== 'object' || Array.isArray(tm)) return map;
  let n = 0;
  for (const k of Object.keys(tm)) {
    if (++n > 24) break;
    const v = tm[k];
    if (idStr(k) && (v === 1 || v === 2)) map.set(k, v);
  }
  return map;
}

function parseM(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const st = m.st === 'lobby' || m.st === 'playing' || m.st === 'results' ? m.st : null;
  if (!st) return null;
  let res = null;
  if (Array.isArray(m.res) && m.res.length >= 2 && isNum(m.res[0]) && isNum(m.res[1])) {
    res = [clampN(m.res[0], 0, 100), clampN(m.res[1], 0, 100)];
  }
  return {
    st,
    ep: intS(m.ep, 0, 2 ** 31, 0),
    map: intC(m.map, 0, MAPS_COUNT() - 1, 0),
    diff: intC(m.diff, 0, 2, 1),
    rule:intC(m.rule,0,3,0),zone:intC(m.zone,0,3,0),
    points:[num(m.points?.[0],0,100,0),num(m.points?.[1],0,100,0)],
    tl: num(m.tl, 0, 86400, matchTime()),
    w: intS(m.w, -1, 2, -1),
    tc: intC(m.tc, 0, TEAM_COLOR_COUNT() - 1, 0),
    tm: parseTeams(m.tm),
    res,
    ta: num(m.ta, 0, 1e13, null),
  };
}

function parsePresence(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.v !== PROTO) return null;
  const p = {
    n: sanitizeName(raw.n, 'Poulpe'),
    c: intS(raw.c, 0, MAX_COLORS - 1, -1),
    t0: isNum(raw.t0) && raw.t0 > 0 && raw.t0 < 1e14 ? raw.t0 : null,
    ph: raw.ph === 'play' ? 'play' : 'lobby',
    r: typeof raw.r === 'string' ? raw.r.slice(0, 16) : '',
    wp: wpOk(raw.wp),hero: intC(raw.hero, 0, 4, 0), va: intC(raw.va, 0, 1, 0), sk: intC(raw.sk, 0, 2, 0),
    sr: intC(raw.sr, 0, 999, 0),
    ts: num(raw.ts, 0, 1e13, null),
    k: intC(raw.k, 0, 99999, 0),
    d: intC(raw.d, 0, 99999, 0),
    s: parseS(raw.s),
    sh: parseSeqList(raw.sh, 24, (e) => parseShot(e, false)),
    ht: parseSeqList(raw.ht, 32, parseHit),
    dt: parseSeqList(raw.dt, 12, (e) => parseDeath(e, false)),
    m: raw.m != null ? parseM(raw.m) : null,
    b: null,
    bs: parseSeqList(raw.bs, 40, (e) => parseShot(e, true)),
    bd: parseSeqList(raw.bd, 16, (e) => parseDeath(e, true)),
    ec: null,
  };
  if (Array.isArray(raw.b)) {
    const seen = new Set();
    p.b = [];
    for (let i = 0; i < raw.b.length && i < 16; i++) {
      const e = parseBot(raw.b[i]);
      if (e && !seen.has(e.idx)) { seen.add(e.idx); p.b.push(e); }
    }
  }
  if (Array.isArray(raw.ec)) {
    p.ec = [];
    for (let i = 0; i < raw.ec.length && i < 16; i++) {
      const e = raw.ec[i];
      if (Array.isArray(e) && typeof e[0] === 'string' && e[0].length <= 16 && isNum(e[1]) && isNum(e[2])) {
        p.ec.push({ key: e[0], ts: e[1], hold: clampN(e[2], 0, 60000) });
      }
    }
  }
  return p;
}

const maxSeq = (list) => { let m = 0; for (const e of list) if (e.seq > m) m = e.seq; return m; };

/* ================================================================== instantanés & interpolation */

class Snap {
  constructor() {
    this.t = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.look = new THREE.Vector3(0, 0, -1);
    this.gp = new THREE.Vector3();
    this.hp = 100;
    this.alive = false;
    this.g = 0;
    this.grounded = false;
    this.fl = 0;
    this.ch = 0;
    this.mv = 0; // code du mouvement
    this.mt = 0;
    this.ma = 0;
    this.my = 0;
  }
}

/** Durée (ms) de la phase décrite par un code de mouvement. */
const moveMs = (code) => (techByNumber(code & 31)?.duration ?? 1) * 1000;

function setSnapMove(sn, m, at = 0) {
  sn.mv = m[at]; sn.mt = m[at + 1]; sn.ma = m[at + 2]; sn.my = m[at + 3];
}
const _pool = [];
const takeSnap = () => _pool.pop() || new Snap();
const dropSnap = (s) => { if (_pool.length < 1024) _pool.push(s); };
const dropAll = (buf) => { for (const s of buf) dropSnap(s); buf.length = 0; };

function copySnap(o, a) {
  o.t = a.t; o.pos.copy(a.pos); o.vel.copy(a.vel); o.up.copy(a.up); o.look.copy(a.look); o.gp.copy(a.gp);
  o.hp = a.hp; o.alive = a.alive; o.g = a.g; o.grounded = a.grounded; o.fl = a.fl; o.ch = a.ch;
  o.mv = a.mv; o.mt = a.mt; o.ma = a.ma; o.my = a.my;
}

function setDir(v, x, y, z, dx, dy, dz) {
  v.set(x, y, z);
  const l = v.lengthSq();
  if (l < 1e-6) v.set(dx, dy, dz);
  else v.multiplyScalar(1 / Math.sqrt(l));
}

function nlerp(out, a, b, f) {
  out.lerpVectors(a, b, f);
  if (out.lengthSq() < 1e-8) out.copy(b);
  else out.normalize();
}

/**
 * Échantillonne un tampon d'instantanés à l'instant `rt` (ms, horloge locale) :
 * interpolation entre les deux instantanés qui encadrent `rt`, extrapolation courte au-delà,
 * pas de lissage à travers une téléportation (réapparition) ou un changement de vie.
 */
function sampleSnaps(buf, rt, out) {
  if (!buf.length) return false;
  while (buf.length >= 2 && buf[1].t <= rt) dropSnap(buf.shift());
  const a = buf[0];
  if (buf.length === 1 || rt <= a.t) {
    copySnap(out, a);
    if (rt > a.t && a.alive) out.pos.addScaledVector(a.vel, Math.min(rt - a.t, EXTRAP_MAX) / 1000);
    if (rt > a.t) advanceMove(out, rt - a.t);
    return true;
  }
  const b = buf[1];
  const span = Math.max(1, b.t - a.t);
  const f = clampN((rt - a.t) / span, 0, 1);
  copySnap(out, a);
  const maxStep = 3 + 1.5 * Math.max(a.vel.length(), b.vel.length()) * span / 1000;
  if (a.alive !== b.alive || a.pos.distanceToSquared(b.pos) > maxStep * maxStep) return true;
  out.pos.lerpVectors(a.pos, b.pos, f);
  out.vel.lerpVectors(a.vel, b.vel, f);
  nlerp(out.up, a.up, b.up, f);
  nlerp(out.look, a.look, b.look, f);
  if (a.g !== 0 && b.g !== 0) out.gp.lerpVectors(a.gp, b.gp, f);
  out.ch = a.ch + (b.ch - a.ch) * f;
  if (a.mv && a.mv === b.mv && b.mt >= a.mt) out.mt = a.mt + (b.mt - a.mt) * f;
  else advanceMove(out, rt - a.t);
  return true;
}

/** Le mouvement continue entre deux instantanés, puis s'éteint de lui-même. */
function advanceMove(sn, ms) {
  if (!sn.mv) return;
  sn.mt += ms / moveMs(sn.mv);
  if (sn.mt >= 1) sn.mv = 0;
}

const _S = new Snap();
const makeMove = () => ({ id: null, t: 0, side: 0, phase: 0, dir: new THREE.Vector3(0, 0, -1) });
const _move = makeMove();
/** Déplie le mouvement d'un instantané au format de Combatant.move. */
function readMove(sn, out) {
  const def = sn.mv ? techByNumber(sn.mv & 31) : null;
  out.id = def ? def.id : null;
  out.t = def ? sn.mt : 0;
  out.phase = def ? (sn.mv >> 5) & 1 : 0;
  out.side = def ? (sn.mv >> 6) - 1 : 0;
  const flat = Math.sqrt(Math.max(0, 1 - sn.my * sn.my));
  out.dir.set(Math.sin(sn.ma) * flat, sn.my, Math.cos(sn.ma) * flat);
  return out;
}
/** Quatre nombres pour un mouvement en cours, rien sinon. */
function packMove(c) {
  const m = c.move, n = m && m.id ? techNumber(m.id) : 0;
  if (!n) return [];
  return [n + 32 * m.phase + 64 * (m.side + 1), r2(clampN(fin(m.t), 0, 1)),
    r2(Math.atan2(fin(m.dir.x), fin(m.dir.z))), r2(clampN(fin(m.dir.y), -1, 1))];
}

const _fwd = new THREE.Vector3();

function makeRec(peer) {
  return {
    peer,
    key: keyOf(peer),
    valid: false,
    name: 'Poulpe',
    colorIndex: -1,
    t0: null,
    ph: 'lobby',
    wp: 0,
    r: null,
    first: true,
    q: [],
    lastRaw: undefined,
    pendingLeave: false,
    missing: 0,
    lastSeen: 0,
    lastSh: 0, lastHt: 0, lastDt: 0, lastBs: 0, lastBd: 0,
    lastTs: -Infinity,
    lastStamp: 0,
    off: null,
    offAt: 0,
    theirTs: null,
    theirTsAt: 0,
    lastEcho: null,
    ping: null,
    snaps: [],
    inPlay: false,
    lastS: null,
    kills: 0,
    deaths: 0,
    streak: 0,
    hero: 0,
    variant: 0,
    wrongVersion: false,
    combatant: null,
    addRetryAt: 0,
    healAt: 0,
    appliedAlive: false,
    mJson: '',
    echoed: false,
    forceDeadUntil: 0,
  };
}

function defaultMatch() {
  return { st: 'lobby', rule:0,zone:0,points:[15,15], ep: 0, map: 0, diff: 1, tl: matchTime(), w: -1, tc: 0, tm: new Map(), res: null };
}

function botIndex(id) {
  if (typeof id !== 'string') return -1;
  const mm = /^bot-(\d{1,2})$/.exec(id);
  if (!mm) return -1;
  const i = Number(mm[1]);
  return i >= 0 && i <= 63 ? i : -1;
}

function sameArr(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function flagsOf(c) {
  if (!c) return 0;
  let f = 0;
  if (c.charging === true || (c.charging === undefined && isNum(c.charge) && c.charge > 0)) f |= FL_CHARGE;
  const b = c.body;
  if (b) f |= (b.surf ? FL_SURF : 0) | (b.climb ? FL_CLIMB : 0);
  if (c.shield > 0) f |= FL_SHIELD;
  return f;
}

const xOut = (x) => (Number.isInteger(x) ? clampN(x, -1e9, 1e9) : r3(clampN(x, -1e9, 1e9)));

/* ================================================================== session */

export class NetSession {
  /**
   * @param game  l'orchestrateur (callbacks net*, local, bots(), matchTimeLeft(), localName)
   * @param kind  'claude' | 'local'
   * @param api   l'espace `room` (ou le transport local)
   */
  constructor(game, kind, api) {
    this.game = game;
    this.kind = kind;
    this.api = api || (kind === 'local' ? createLocalRoomApi() : null);
    this._nonce = randomId(6);
    this._seqSh = 0; this._seqHt = 0; this._seqDt = 0; this._seqBs = 0; this._seqBd = 0;
    this._wp = 0;
    this._name = 'Poulpe';
    this._joinToken = 0;
    this.stats = { sends: 0, maxBytes: 0, lastBytes: 0, trims: 0, rejects: 0 };
    this._resetState();
    this._room = null;
    this._unsubs = [];
  }

  _resetState() {
    this._joined = false;
    this._code = '';
    this._myPeer = '';
    this._myKey = '';
    this._colorIndex = -1;
    this._t0 = null;
    this._recs = new Map();
    this._isHost = false;
    this._hostPeer = null;
    this._hostCbPending = false;
    this._m = null;
    this._mStamp = 0;
    this._mFrom = null;
    this._matchKey = '';
    this._lobbyKey = '';
    this._sh = []; this._ht = []; this._dt = []; this._bs = []; this._bd = [];
    this._sentJson = {};
    this._lastSendAt = -1e9;
    this._nextSendAt = 0;
    this._sendTimes = [];
    this._urgent = false;
    this._budget = PRESENCE_BUDGET;
    this._budgetUntil = 0;
    this._bots = new Map();
    this._botDeadUntil = new Map();
    this._botList = [];
    this._seenBots = new Set();
    this._hostTlBase = matchTime();
    this._hostTlAt = 0;
    this._tlSeedAt = -1e9;
    this._conn = true;
    this._lastReconcile = 0;
    this._lastGameName = undefined;
    this._warned = false;
  }

  /* ------------------------------------------------------------------ getters publics */

  get myPeer() { return this._myPeer; }
  get code() { return this._code; }
  get isHost() { return this._joined && this._isHost; }
  get connected() {
    if (!this._room || !this._joined) return false;
    try {
      const c = typeof this._room.connected === 'function' ? this._room.connected() : true;
      return c !== false && this._conn !== false;
    } catch { return false; }
  }

  /** [{ peer, name, colorIndex, team, weapon, isHost, isMe, ping }] trié hôte d'abord. */
  get players() {
    if (!this._joined) return [];
    const tm = this._m ? this._m.tm : null;
    const arr = [{
      peer: this._myPeer, name: this._name, colorIndex: this._colorIndex,
      team: (tm && tm.get(this._myPeer)) || 0, weapon: this._currentWp(), hero: this._hero,
      isHost: this._hostPeer === this._myPeer, isMe: true, ping: null, _t0: this._t0 ?? Infinity,
    }];
    for (const rec of this._recs.values()) {
      if (!rec.valid || rec.pendingLeave) continue;
      arr.push({
        peer: rec.peer, name: rec.name, colorIndex: rec.colorIndex,
        team: (tm && tm.get(rec.peer)) || 0, weapon: rec.wp, hero: rec.hero,
        isHost: rec.peer === this._hostPeer, isMe: false,
        ping: rec.ping == null ? null : Math.round(rec.ping), _t0: rec.t0 ?? Infinity,
      });
    }
    arr.sort((a, b) => (b.isHost - a.isHost) || (a._t0 - b._t0) || (a.peer < b.peer ? -1 : a.peer > b.peer ? 1 : 0));
    for (const p of arr) delete p._t0;
    return arr;
  }

  /**
   * Dernier état de match publié par l'hôte (copie neuve à chaque lecture) :
   * { st, ep, map, diff, tl, w, tc, tm: { peer: 1|2 }, res } — tl recalculé localement.
   */
  get match() {
    const m = this._m;
    if (!m) return null;
    const tm = {};
    for (const [k, v] of m.tm) tm[k] = v;
    return {
      st: m.st, ep: m.ep, map: m.map, diff: m.diff, rule:m.rule,zone:m.zone,points:m.points,
      tl: m.st === 'playing' ? Math.max(0, m.tl - (nowMs() - this._mStamp) / 1000) : m.tl,
      w: m.w >= 0 ? m.w : null,
      tc: m.tc,
      tm,
      res: m.res ? [m.res[0], m.res[1]] : null,
    };
  }

  /** Équipe d'un pair (0 si pas encore attribuée). */
  teamOf(peer) { return (this._m && this._m.tm.get(peer)) || 0; }

  /** Combien de bots l'hôte doit mettre dans chaque équipe pour faire 5 contre 5. */
  botFill() {
    const n = { 1: 0, 2: 0 };
    if (this._m) for (const p of this._presentPeers()) { const t = this._m.tm.get(p); if (t) n[t]++; }
    const taille = this._m?.rule === 3 ? Math.max(1, n[1], n[2]) : TEAM_SIZE; // duel : un bot seulement s'il manque quelqu'un en face
    return { 1: Math.max(0, taille - n[1]), 2: Math.max(0, taille - n[2]) };
  }

  /* ------------------------------------------------------------------ salon */

  async join(code, opts = {}) {
    if (this._room) await this.leave();
    const token = ++this._joinToken;
    if (!this.api || !isRoomApi(this.api)) throw new Error('Les salons en ligne ne sont pas disponibles ici. Joue contre des bots.');
    const c = typeof code === 'string' ? code.trim().toLowerCase() : '';
    const roomName = 'gp-' + c;
    if (!c || !ROOM_RE.test(roomName)) throw new Error('Code de salon invalide : utilise seulement des lettres et des chiffres.');
    this._hero = intC(opts.hero, 0, 4, 0);
    this._variant = intC(opts.variant, 0, 1, 0);
    this._sk = intC(opts.skin, 0, 2, 0);
    this._name = sanitizeName(opts?.name ?? this.game?.localName, 'Poulpe');
    if (isNum(opts?.weapon)) this._wp = wpOk(opts.weapon, this._wp);
    let room;
    try {
      room = await withTimeout(Promise.resolve().then(() => this.api.join(roomName)), JOIN_TIMEOUT_MS);
    } catch (e) {
      throw new Error(joinErrorMessage(e));
    }
    if (token !== this._joinToken) {
      try { room?.leave?.(); } catch { /* ignore */ }
      throw new Error('Connexion annulée.');
    }
    if (!room) throw new Error('Impossible de rejoindre le salon. Réessaie.');
    this._resetState();
    this._room = room;
    this._code = c;
    this._lastGameName = this.game?.localName;
    try {
      const u = room.onPeers((ev) => this._onPeers(ev), (err) => this._onPeersError(err));
      if (typeof u === 'function') this._unsubs.push(u);
    } catch {
      await this.leave();
      throw new Error('Le salon ne répond pas correctement. Réessaie.');
    }
    try {
      const u = room.onConnection((x) => this._onConnection(x));
      if (typeof u === 'function') this._unsubs.push(u);
    } catch { /* optionnel */ }
    this._reconcile(nowMs(), true);
    const start = nowMs();
    await sleep(SETTLE_MS);
    while (!this._myPeer && nowMs() - start < SETTLE_MAX_MS && token === this._joinToken) {
      await sleep(100);
      this._reconcile(nowMs(), true);
    }
    if (token !== this._joinToken || this._room !== room) throw new Error('Connexion annulée.');
    if (!this._myPeer) {
      await this.leave();
      throw new Error('Le salon n’a pas pu t’identifier. Réessaie.');
    }
    this._reconcile(nowMs(), true);
    const valid = [...this._recs.values()].filter((r) => r.valid && !r.pendingLeave);
    if (!valid.length && [...this._recs.values()].some((r) => r.wrongVersion && !r.pendingLeave)) {
      await this.leave();
      throw new Error(VERSION_MESSAGE);
    }
    if (valid.length >= MAX_PLAYERS) {
      await this.leave();
      throw new Error('Ce salon est plein (10 poulpes au maximum).');
    }
    const used = new Set(valid.map((r) => r.colorIndex));
    this._colorIndex = 0;
    while (used.has(this._colorIndex) && this._colorIndex < MAX_COLORS - 1) this._colorIndex++;
    let maxT0 = 0;
    for (const r of valid) if (r.t0 > maxT0) maxT0 = r.t0;
    this._t0 = Math.max(Date.now(), Math.floor(maxT0) + 1);
    this._joined = true;
    this._urgent = true;
    const t = nowMs();
    this._updateHost(t);
    if (this._isHost) this._assignTeams();
    this._maybeSend(t);
    return { peer: this._myPeer, colorIndex: this._colorIndex };
  }

  async leave() {
    this._joinToken++;
    const room = this._room;
    this._room = null;
    this._joined = false;
    for (const u of this._unsubs) { try { u(); } catch { /* ignore */ } }
    this._unsubs = [];
    if (room) {
      try { await withTimeout(Promise.resolve().then(() => room.leave()), 3000); } catch { /* ignore */ }
    }
    const recs = [...this._recs.values()];
    this._resetState();
    for (const rec of recs) {
      dropAll(rec.snaps);
      if (rec.combatant) this._cb('netRemoveRemote', rec.peer);
    }
  }

  /* ------------------------------------------------------------------ actions de l'hôte */

  _syncHost() {
    if (!this._joined) return false;
    const t = nowMs();
    this._processLeaves();
    this._updateHost(t);
    return this._isHost;
  }

  /** Hôte : { mapIndex, difficulty }. */
  setLobbyOptions(opts = {}) {
    if (!this._syncHost() || !this._m) return false;
    const m = this._m;
    if (opts.mapIndex !== undefined) m.map = intC(opts.mapIndex, 0, MAPS_COUNT() - 1, m.map);
    if(opts.rule!==undefined)m.rule=intC(opts.rule,0,3,0);
    if (opts.difficulty !== undefined) m.diff = intC(opts.difficulty, 0, 2, m.diff);
    this._urgent = true;
    return true;
  }

  /** Hôte : lance une partie (nouvel epoch, tl = TUNE.matchTime, paire de couleurs tirée au sort). */
  startMatch() {
    if (!this._syncHost() || !this._m) return false;
    const t = nowMs();
    const m = this._m;
    let ep;
    do { ep = 1 + Math.floor(Math.random() * 2147483646); } while (ep === m.ep);
    this._assignTeams(true);
    m.st = 'playing';
    m.ep = ep;
    m.points=m.rule===0?[15,15]:[0,0];m.zone=0;
    m.tl = matchTime();
    m.w = -1;
    m.res = null;
    m.tc = Math.floor(Math.random() * TEAM_COLOR_COUNT());
    this._mStamp = t;
    this._hostTlBase = m.tl;
    this._hostTlAt = t;
    this._tlSeedAt = t;
    this._urgent = true;
    return true;
  }

  /** Hôte : fin de partie. winnerTeam 0 (égalité) | 1 | 2 ; percents [p1, p2] en % (0..100). */
  endMatch(winnerTeam, percents) {
    if (!this._syncHost() || !this._m) return false;
    const m = this._m;
    const tlNow = m.st === 'playing' ? Math.max(0, m.tl - (nowMs() - this._mStamp) / 1000) : m.tl;
    m.st = 'results';
    m.tl = r1(tlNow);
    m.w = intC(winnerTeam, 0, 2, 0);
    let p1 = null, p2 = null;
    if (Array.isArray(percents)) { p1 = percents[0]; p2 = percents[1]; }
    else if (percents && typeof percents === 'object') { p1 = percents.t1 ?? percents[1]; p2 = percents.t2 ?? percents[2]; }
    m.res = [r1(num(p1, 0, 100, 0)), r1(num(p2, 0, 100, 0))];
    this._mStamp = nowMs();
    this._urgent = true;
    return true;
  }

  /** Hôte : retour au salon. */
  backToLobby() {
    if (!this._syncHost() || !this._m) return false;
    const m = this._m;
    m.st = 'lobby';
    m.w = -1;
    m.res = null;
    m.tl = matchTime();
    this._mStamp = nowMs();
    this._assignTeams();
    this._urgent = true;
    return true;
  }

  /** Joueur local : arme principale choisie (identifiants de MAIN_WEAPONS). */
  setWeapon(w) {
    const v = wpOk(w, this._wp);
    if (v !== this._wp) { this._wp = v; this._urgent = true; }
    return v;
  }

  /** Joueur local : skin de l'arme (0 A, 1 B, 2 C), purement visuel. */
  setSkin(k) {
    const v = intC(k, 0, 2, 0);
    if (v !== (this._sk ?? 0)) { this._sk = v; this._urgent = true; }
    return v;
  }

  /** Joueur local : technique E de son pilote. */
  setVariant(k) {
    const v = intC(k, 0, 1, 0);
    if (v !== this._variant) { this._variant = v; this._urgent = true; }
    return v;
  }

  /* ------------------------------------------------------------------ événements de jeu */

  _isLocalId(id) {
    return typeof id === 'string' && id !== '' && (id === this._myPeer || (this.game?.local && id === this.game.local.id));
  }

  /** Tir du joueur local ou d'un bot de l'hôte. x : charge (w=2) ou graine entière (w=1). */
  reportShot(shooterId, weaponIndex, pos, vel, x = 0) {
    if (!this._joined) return;
    const w = intS(weaponIndex, 0, W_MAX, -1);
    if (w < 0 || !vecOk(pos) || !vecOk(vel)) return;
    const xv = xOut(fin(x, 0));
    const t = nowMs();
    const p = [r2(clampN(pos.x, -POS_LIM, POS_LIM)), r2(clampN(pos.y, -POS_LIM, POS_LIM)), r2(clampN(pos.z, -POS_LIM, POS_LIM))];
    const v = [r1(clampN(vel.x, -VEL_LIM, VEL_LIM)), r1(clampN(vel.y, -VEL_LIM, VEL_LIM)), r1(clampN(vel.z, -VEL_LIM, VEL_LIM))];
    if (this._isLocalId(shooterId)) {
      this._sh.push({ t, e: [++this._seqSh, w, ...p, ...v, xv] });
      if (this._sh.length > SH_KEEP) this._sh.shift();
      return;
    }
    const idx = botIndex(shooterId);
    if (idx < 0 || !this._isHost) return;
    this._bs.push({ t, e: [idx, ++this._seqBs, w, ...p, ...v, xv] });
    if (this._bs.length > BS_KEEP) this._bs.shift();
  }

  /** Touche d'un tir du joueur local ou d'un bot de l'hôte. La machine qui tient la victime applique les dégâts. */
  reportHit(shooterId, victimId, weaponIndex, damage, dir) {
    if (!this._joined || typeof victimId !== 'string' || victimId.length > 128) return;
    const w = intS(weaponIndex, 0, W_MAX, -1), bot = this._isLocalId(shooterId) ? -1 : botIndex(shooterId);
    if (w < 0 || !(damage > 0) || (bot < 0 && !this._isLocalId(shooterId)) || (bot >= 0 && !this._isHost)) return;
    this._ht.push({ t: nowMs(), e: [++this._seqHt, victimId, bot, w, r1(clampN(damage, 0, HIT_LIM)), r2(fin(dir?.x)), r2(fin(dir?.y)), r2(fin(dir?.z))] });
    if (this._ht.length > HT_KEEP) this._ht.shift();
    this._urgent = true;
  }

  /** Mort du joueur local ou d'un bot de l'hôte. */
  reportDeath(victimId, killerId, weaponIndex) {
    if (!this._joined) return;
    const w = weaponIndex == null ? -1 : intC(weaponIndex, -1, W_MAX, -1);
    let killer = killerId == null ? '' : String(killerId);
    if (this._isLocalId(killer)) killer = this._myPeer;
    if (killer.length > 128) killer = '';
    const t = nowMs();
    if (this._isLocalId(victimId)) {
      this._dt.push({ t, e: [++this._seqDt, killer, w] });
      if (this._dt.length > DT_KEEP) this._dt.shift();
      this._urgent = true;
      return;
    }
    const idx = botIndex(victimId);
    if (idx < 0 || !this._isHost) return;
    this._bd.push({ t, e: [idx, ++this._seqBd, killer, w] });
    if (this._bd.length > BD_KEEP) this._bd.shift();
    this._urgent = true;
  }

  /** Recrée (via game.netAddRemote) le Combatant d'un pair connu, par ex. après un changement de carte. */
  ensureRemote(peer) {
    const rec = this._recs.get(peer);
    if (!rec || !rec.valid) return null;
    return this._addRemote(rec, nowMs());
  }

  /** ensureRemote pour tous les pairs connus. */
  resyncRemotes() {
    for (const rec of this._recs.values()) if (rec.valid && !rec.pendingLeave) this._addRemote(rec, nowMs());
  }

  /* ------------------------------------------------------------------ boucle */

  update(dt) { // eslint-disable-line no-unused-vars
    if (!this._room || !this._joined) return;
    try {
      const t = nowMs();
      if (t - this._lastReconcile > 1000) this._reconcile(t, false);
      this._processLeaves();
      this._updateHost(t);
      if (this._hostCbPending) {
        this._hostCbPending = false;
        this._cb('netHostChanged', this._isHost);
      }
      this._processQueues(t);
      this._resolveColor();
      this._updateName();
      if (this._isHost) this._assignTeams();
      this._updateMatch(t);
      this._updateLobby();
      this._updateRemotes(t);
      if (!this._isHost) this._updateBots(t);
      this._maybeSend(t);
    } catch (e) {
      console.error('[net] update', e);
    }
  }

  /* ------------------------------------------------------------------ réception */

  _cb(name, ...args) {
    const g = this.game;
    const fn = g && g[name];
    if (typeof fn !== 'function') return undefined;
    try { return fn.apply(g, args); } catch (e) {
      console.error(`[net] game.${name} a levé une erreur`, e);
      return undefined;
    }
  }

  _safePeers() {
    try {
      const list = this._room ? this._room.peers() : null;
      return Array.isArray(list) ? list : null;
    } catch { return null; }
  }

  _setMyPeer(id) {
    this._myPeer = id;
    this._myKey = keyOf(id);
    const rec = this._recs.get(id);
    if (rec) { dropAll(rec.snaps); this._recs.delete(id); }
  }

  _onPeers(ev) {
    try {
      if (!this._room) return;
      const t = nowMs();
      let list = null, joined = null, left = null, updated = null;
      try { list = ev.peers; joined = ev.joined; left = ev.left; updated = ev.updated; } catch { /* ignore */ }
      if (!Array.isArray(list)) list = this._safePeers() || [];
      const byId = new Map();
      for (const e of list) {
        let id = null;
        try { id = e && e.peer; } catch { /* ignore */ }
        if (typeof id === 'string') byId.set(id, e);
      }
      const idOf = (x) => {
        if (typeof x === 'string') return x;
        try { return x && typeof x.peer === 'string' ? x.peer : null; } catch { return null; }
      };
      if (Array.isArray(left)) {
        for (const x of left) {
          const id = idOf(x);
          if (id && !byId.has(id)) { const rec = this._recs.get(id); if (rec) rec.pendingLeave = true; }
        }
      }
      const seen = new Set();
      const ingest = (arr) => {
        if (!Array.isArray(arr)) return;
        for (const x of arr) {
          const id = idOf(x);
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const e = byId.get(id) || (x && typeof x === 'object' ? x : null);
          if (e) this._ingestEntry(e, t);
        }
      };
      ingest(joined);
      ingest(updated);
    } catch (err) {
      console.warn('[net] onPeers', err);
    }
  }

  _onPeersError(err) { console.warn('[net] erreur du salon', err); }

  _onConnection(x) {
    let c = true;
    if (typeof x === 'boolean') c = x;
    else if (x && typeof x === 'object') {
      try { c = x.connected !== undefined ? !!x.connected : x.state ? x.state === 'connected' : true; } catch { c = true; }
    }
    if (c && this._conn === false) { this._sentJson = {}; this._urgent = true; }
    this._conn = c;
  }

  _ingestEntry(e, t) {
    let id, sameTab, presence;
    try { id = e.peer; sameTab = e.sameTab; presence = e.presence; } catch { return; }
    if (typeof id !== 'string' || !id || id.length > 256) return;
    if (sameTab === true && !this._myPeer) this._setMyPeer(id);
    if (id === this._myPeer) return;
    let rec = this._recs.get(id);
    if (!rec) { rec = makeRec(id); this._recs.set(id, rec); }
    rec.pendingLeave = false;
    rec.missing = 0;
    rec.lastRaw = presence;
    let p = null;
    try { p = parsePresence(presence); } catch { p = null; }
    rec.wrongVersion = !p && isNum(presence?.v) && presence.v !== PROTO;
    if (!p) return;
    rec.q.push({ p, t });
    if (rec.q.length > 40) rec.q.shift();
    rec.name = p.n;
    rec.t0 = p.t0;
    rec.colorIndex = p.c;
    rec.wp = p.wp; rec.hero = p.hero; rec.variant = p.va; rec.sk = p.sk;
    rec.valid = p.t0 != null && p.c >= 0;
  }

  _reconcile(t, force) {
    if (!force && t - this._lastReconcile < 1000) return;
    this._lastReconcile = t;
    const list = this._safePeers();
    if (!list) return;
    const present = new Set();
    for (const e of list) {
      let id, pres, same;
      try { id = e.peer; pres = e.presence; same = e.sameTab; } catch { continue; }
      if (typeof id !== 'string') continue;
      present.add(id);
      if (same === true && !this._myPeer) this._setMyPeer(id);
      if (id === this._myPeer) continue;
      const rec = this._recs.get(id);
      if (!rec || rec.lastRaw !== pres || rec.pendingLeave) this._ingestEntry(e, t);
    }
    if (!force) {
      for (const rec of this._recs.values()) {
        if (present.has(rec.peer)) rec.missing = 0;
        else if (++rec.missing >= 2) rec.pendingLeave = true;
      }
    }
  }

  _processLeaves() {
    for (const [id, rec] of this._recs) {
      if (!rec.pendingLeave) continue;
      this._recs.delete(id);
      dropAll(rec.snaps);
      if (rec.combatant) this._cb('netRemoveRemote', id);
    }
  }

  _electHost() {
    let bp = null, bt = Infinity;
    const consider = (peer, t0) => {
      if (t0 == null) return;
      if (t0 < bt || (t0 === bt && peer < bp)) { bp = peer; bt = t0; }
    };
    if (this._joined && this._t0 != null) consider(this._myPeer, this._t0);
    for (const rec of this._recs.values()) if (rec.valid && !rec.pendingLeave) consider(rec.peer, rec.t0);
    return bp;
  }

  _updateHost(t) {
    const host = this._electHost();
    if (host === this._hostPeer) return;
    this._hostPeer = host;
    this._clearBots();
    const am = host != null && host === this._myPeer;
    if (am === this._isHost) return;
    this._isHost = am;
    if (am) {
      // Reprise : on garde st/ep/options/équipes du dernier m connu et le temps restant.
      if (this._m) {
        const m = this._m;
        if (m.st === 'playing') m.tl = r1(Math.max(0, m.tl - (t - this._mStamp) / 1000));
        this._mStamp = t;
        this._hostTlBase = m.tl;
        this._hostTlAt = t;
        this._tlSeedAt = t;
      } else {
        this._m = defaultMatch();
        this._mStamp = t;
      }
      this._mFrom = this._myPeer;
    } else {
      this._bs.length = 0;
      this._bd.length = 0;
    }
    this._urgent = true;
    this._hostCbPending = true;
  }

  _processQueues(t) {
    for (const rec of this._recs.values()) {
      if (!rec.q.length) continue;
      const isHostRec = rec.peer === this._hostPeer;
      const q = rec.q;
      rec.q = [];
      for (const item of q) {
        try { this._processPresence(rec, item.p, item.t, isHostRec, t); } catch (e) { console.warn('[net] présence ignorée', e); }
      }
    }
  }

  _stampFor(rec, ts, tr) {
    const off = tr - ts;
    if (rec.off == null || off < rec.off || off - rec.off > 1000) rec.off = off;
    else rec.off = Math.min(off, rec.off + (tr - rec.offAt) * OFF_CREEP);
    rec.offAt = tr;
    return ts + rec.off;
  }

  _processPresence(rec, p, tr, isHostRec, t) {
    rec.lastSeen = tr;
    let fresh = false;
    if (rec.first || p.r !== rec.r) {
      // Arrivée (ou nouvelle session) : on prend l'historique comme point de départ, sans le rejouer.
      rec.first = false;
      rec.r = p.r;
      rec.lastSh = maxSeq(p.sh);
      rec.lastHt = maxSeq(p.ht);
      rec.lastDt = maxSeq(p.dt);
      rec.lastBs = maxSeq(p.bs);
      rec.lastBd = maxSeq(p.bd);
      rec.lastTs = -Infinity;
      rec.off = null;
      rec.lastEcho = null;
      rec.ping = null;
      rec.lastS = null;
      rec.mJson = '';
      rec.echoed = false;
      dropAll(rec.snaps);
      fresh = true;
    }
    const newer = p.ts != null && p.ts > rec.lastTs;
    const stamp = newer ? this._stampFor(rec, p.ts, tr) : tr;
    if (newer && !fresh) { // retard de ce message sur les meilleurs : la marge monte vite, redescend doucement
      const g = clampN(tr - stamp, 0, 400);
      rec.gigue = Math.max(g, (rec.gigue || 0) * .985);
    }
    const stale = t - tr > STALE_SHOT_MS;
    if (!fresh) {
      for (const e of p.sh) {
        if (e.seq <= rec.lastSh) continue;
        rec.lastSh = e.seq;
        if (!stale) this._deliverShot(rec.peer, e);
      }
      for (const e of p.ht) {
        if (e.seq <= rec.lastHt) continue;
        rec.lastHt = e.seq;
        if (!stale && (e.bot < 0 || isHostRec)) this._cb('netRemoteHit', e.bot < 0 ? rec.peer : 'bot-' + e.bot, e.victim, e.w, e.damage, new THREE.Vector3(...e.d));
      }
      for (const e of p.dt) {
        if (e.seq <= rec.lastDt) continue;
        rec.lastDt = e.seq;
        rec.forceDeadUntil = stamp + 1; // mort tout de suite, sans attendre les 100 ms d'interpolation
        this._cb('netRemoteDeath', rec.peer, e.killer, e.w);
      }
    }
    rec.kills = p.k;
    rec.deaths = p.d;
    rec.ph = p.ph;
    rec.wp = p.wp; rec.hero = p.hero; rec.variant = p.va; rec.sk = p.sk;
    rec.streak = p.sr;
    if (p.s) {
      rec.inPlay = true;
      if (newer) this._pushPlayerSnap(rec, p.s, stamp);
      else if (p.ts == null && !sameArr(p.s, rec.lastS)) this._pushPlayerSnap(rec, p.s, tr);
      rec.lastS = p.s;
    } else if (rec.inPlay) {
      rec.inPlay = false;
      rec.lastS = null;
      dropAll(rec.snaps);
    }
    if (newer) {
      rec.lastTs = p.ts;
      rec.lastStamp = stamp;
      rec.theirTs = p.ts;
      rec.theirTsAt = tr;
      if (!rec.echoed) { rec.echoed = true; this._urgent = true; } // premier écho tout de suite : ping dès l'arrivée
    }
    if (p.ec && this._myKey) {
      for (const e of p.ec) {
        if (e.key !== this._myKey) continue;
        if (e.ts !== rec.lastEcho) {
          rec.lastEcho = e.ts;
          const sample = tr - e.ts - e.hold;
          if (sample >= 0 && sample < 30000) rec.ping = rec.ping == null ? sample : rec.ping + (sample - rec.ping) * 0.25;
        }
        break;
      }
    }
    if (isHostRec) {
      if (p.m) this._acceptMatch(rec, p.m, tr, t);
      if (p.b) { if (newer || p.ts == null) this._pushBots(p.b, newer ? stamp : tr); }
      else if (this._bots.size) this._clearBots();
      if (!fresh) {
        for (const e of p.bs) {
          if (e.seq <= rec.lastBs) continue;
          rec.lastBs = e.seq;
          if (!stale) this._deliverShot('bot-' + e.idx, e);
        }
        for (const e of p.bd) {
          if (e.seq <= rec.lastBd) continue;
          rec.lastBd = e.seq;
          this._botDeadUntil.set(e.idx, stamp + 1);
          this._cb('netRemoteDeath', 'bot-' + e.idx, e.killer, e.w);
        }
      }
    } else {
      rec.lastBs = Math.max(rec.lastBs, maxSeq(p.bs));
      rec.lastBd = Math.max(rec.lastBd, maxSeq(p.bd));
    }
  }

  _deliverShot(owner, e) {
    this._cb('netRemoteShot', owner, e.w,
      new THREE.Vector3(e.p[0], e.p[1], e.p[2]),
      new THREE.Vector3(e.v[0], e.v[1], e.v[2]),
      e.x);
  }

  _acceptMatch(rec, m, tr, t) {
    const json = JSON.stringify([m.st, m.ep, m.map, m.diff,m.rule,m.points,m.zone, m.tl, m.w, m.tc, [...m.tm], m.res, m.ta]);
    if (json === rec.mJson && this._mFrom === rec.peer) return;
    rec.mJson = json;
    const stamp = m.ta != null && rec.off != null ? m.ta + rec.off : tr;
    this._m = { st: m.st, ep: m.ep, map: m.map, diff: m.diff, rule:m.rule,zone:m.zone,points:m.points, tl: m.tl, w: m.w, tc: m.tc, tm: m.tm, res: m.res };
    this._mStamp = Math.min(stamp, t);
    this._mFrom = rec.peer;
  }

  _pushPlayerSnap(rec, s, stamp) {
    const buf = rec.snaps;
    const last = buf[buf.length - 1];
    const sn = takeSnap();
    sn.t = last && stamp <= last.t ? last.t + 1 : stamp;
    sn.pos.set(s[0], s[1], s[2]);
    sn.vel.set(s[3], s[4], s[5]);
    setDir(sn.up, s[6], s[7], s[8], 0, 1, 0);
    setDir(sn.look, s[9], s[10], s[11], 0, 0, -1);
    sn.hp = s[12];
    sn.alive = s[13] === 1;
    sn.g = s[14];
    sn.gp.set(s[15], s[16], s[17]);
    sn.grounded = s[18] === 1;
    sn.fl = s[19];
    sn.ch = s[20];
    setSnapMove(sn, s, 21);
    buf.push(sn);
    if (buf.length > SNAP_KEEP) dropSnap(buf.shift());
  }

  _clearBots() {
    for (const bb of this._bots.values()) dropAll(bb.snaps);
    this._bots.clear();
    this._botDeadUntil.clear();
  }

  _pushBots(list, stamp) {
    const seen = this._seenBots;
    seen.clear();
    for (const e of list) {
      seen.add(e.idx);
      let bb = this._bots.get(e.idx);
      if (!bb) {
        bb = {
          idx: e.idx, id: 'bot-' + e.idx, snaps: [], team: e.team, wp: e.wp, kills: 0, deaths: 0,
          out: {
            id: 'bot-' + e.idx, name: botName(e.idx), colorIndex: e.idx % 8, team: 0, weaponType: 0, weapon: 0,
            pos: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0), vel: new THREE.Vector3(),
            health: 100, alive: false, kills: 0, deaths: 0, grapple: { state: 'idle', point: new THREE.Vector3() },
            charging: false, charge: 0, glide: 0, streak: 0, grounded: true, move: makeMove(),
          },
        };
        this._bots.set(e.idx, bb);
      }
      bb.team = e.team; bb.wp = e.wp; bb.kills = e.k; bb.deaths = e.d; bb.streak = e.sr;
      const buf = bb.snaps;
      const last = buf[buf.length - 1];
      const sn = takeSnap();
      sn.t = last && stamp <= last.t ? last.t + 1 : stamp;
      sn.pos.set(e.p[0], e.p[1], e.p[2]);
      setDir(sn.look, e.l[0], e.l[1], e.l[2], 0, 0, -1);
      sn.up.set(0, 1, 0);
      sn.hp = e.hp; sn.alive = e.alive === 1; sn.g = e.g; sn.gp.set(e.gp[0], e.gp[1], e.gp[2]);
      sn.grounded = e.gr === 1; sn.fl = e.fl; sn.ch = e.ch;
      setSnapMove(sn, e.mv);
      sn.vel.set(0, 0, 0);
      if (last && last.alive === sn.alive) {
        const dts = (sn.t - last.t) / 1000;
        if (dts > 0.001 && dts < 1) {
          const d = sn.pos.distanceTo(last.pos);
          if (d < 3 + 60 * dts) sn.vel.subVectors(sn.pos, last.pos).multiplyScalar(1 / dts);
        }
      }
      buf.push(sn);
      if (buf.length > SNAP_KEEP) dropSnap(buf.shift());
    }
    for (const [idx, bb] of this._bots) if (!seen.has(idx)) { dropAll(bb.snaps); this._bots.delete(idx); }
  }

  /* ------------------------------------------------------------------ état local */

  _presentPeers() {
    const out = [];
    if (this._joined && this._t0 != null) out.push(this._myPeer);
    for (const rec of this._recs.values()) if (rec.valid && !rec.pendingLeave) out.push(rec.peer);
    return out;
  }

  _resolveColor() {
    if (this._colorIndex < 0 || this._t0 == null) return;
    let conflict = false;
    const used = new Set();
    for (const rec of this._recs.values()) {
      if (!rec.valid || rec.pendingLeave) continue;
      used.add(rec.colorIndex);
      if (rec.colorIndex === this._colorIndex && (rec.t0 < this._t0 || (rec.t0 === this._t0 && rec.peer < this._myPeer))) conflict = true;
    }
    if (!conflict) return;
    for (let i = 0; i < MAX_COLORS; i++) {
      if (!used.has(i)) { this._colorIndex = i; this._urgent = true; return; }
    }
  }

  _updateName() {
    const g = this.game?.localName;
    if (typeof g === 'string' && g !== this._lastGameName) {
      this._lastGameName = g;
      const n = sanitizeName(g, this._name);
      if (n !== this._name) { this._name = n; this._urgent = true; }
    }
  }

  _currentWp() {
    const L = this.game?.local;
    if (L && this._m && this._m.st === 'playing') {
      const w = L.weaponType;
      if (wpOk(w, -1) >= 0) return w;
    }
    return this._wp;
  }

  /** Hôte : équipes équilibrées ; un arrivant va dans l'équipe qui a le moins d'humains. */
  _assignTeams(force = false) {
    const m = this._m;
    if (!m || !this._isHost) return;
    const tm = m.tm;
    const order = [];
    if (this._t0 != null) order.push({ peer: this._myPeer, t0: this._t0 });
    for (const rec of this._recs.values()) if (rec.valid && !rec.pendingLeave) order.push({ peer: rec.peer, t0: rec.t0 });
    order.sort((a, b) => (a.t0 - b.t0) || (a.peer < b.peer ? -1 : 1));
    const present = new Set(order.map((o) => o.peer));
    // un joueur qui se fige ou perd la liaison retrouve son équipe en revenant
    const memo = this._teamMemo ??= new Map();
    if (m.st === 'lobby') memo.clear();
    for (const [k, v] of [...tm]) if (!present.has(k)) { memo.set(k, v); tm.delete(k); }
    const count = (team) => { let n = 0; for (const v of tm.values()) if (v === team) n++; return n; };
    for (const o of order) {
      if (!tm.has(o.peer)) tm.set(o.peer, memo.get(o.peer) || (count(2) < count(1) ? 2 : 1));
    }
    if (m.st === 'lobby' || force) {
      let guard = 8;
      while (guard-- > 0) {
        const n1 = count(1), n2 = count(2);
        if (Math.abs(n1 - n2) < 2) break;
        const big = n1 > n2 ? 1 : 2;
        let latest = null;
        for (const o of order) if (tm.get(o.peer) === big) latest = o.peer;
        if (!latest) break;
        tm.set(latest, big === 1 ? 2 : 1);
      }
    }
  }

  _hostTlNow(t) {
    const internal = Math.max(0, this._hostTlBase - (t - this._hostTlAt) / 1000);
    if (t - this._tlSeedAt > 3000) {
      let g;
      try { g = typeof this.game?.matchTimeLeft === 'function' ? this.game.matchTimeLeft() : undefined; } catch { g = undefined; }
      if (isNum(g) && g >= 0) return g;
    }
    return internal;
  }

  _updateMatch(t) {
    if (this._isHost) {
      if (!this._m) { this._m = defaultMatch(); this._mStamp = t; this._urgent = true; }
      const m = this._m;
      if (m.st === 'playing') {
        const tlNow = this._hostTlNow(t);
        const pvp=this.game?.pvp;
        if(pvp&&pvp.rule===m.rule){
          m.points=[Math.floor(pvp.score[0]),Math.floor(pvp.score[1])];m.zone=pvp.zone;
        }
        const pred = m.tl - (t - this._mStamp) / 1000;
        if (Math.abs(tlNow - pred) > 0.5) { m.tl = r1(Math.max(0, tlNow)); this._mStamp = t; }
      }
    }
    const m = this._m;
    if (!m) return;
    const key = `${m.st}|${m.ep}|${m.map}|${m.diff}|${m.w}|${m.tc}|${m.res ? m.res.join(',') : ''}`;
    if (key !== this._matchKey) {
      this._matchKey = key;
      this._cb('netMatchState', this.match);
    }
  }

  _updateLobby() {
    const m = this._m;
    const tm = m ? m.tm : null;
    const lobby = !m || m.st !== 'playing';
    let key = `${this._hostPeer}|${m ? m.map + ',' + m.diff + ',' + m.rule : ''}|${this._myPeer}:${this._name}:${this._colorIndex}:${(tm && tm.get(this._myPeer)) || 0}:${this._currentWp()}`;
    for (const rec of this._recs.values()) {
      if (!rec.valid || rec.pendingLeave) continue;
      key += `|${rec.peer}:${rec.name}:${rec.colorIndex}:${(tm && tm.get(rec.peer)) || 0}:${rec.wp}`;
      if (lobby && rec.ping != null) key += ':' + Math.round(rec.ping / 25);
    }
    if (key !== this._lobbyKey) {
      this._lobbyKey = key;
      this._cb('netLobbyChanged');
    }
  }

  _addRemote(rec, t) {
    const c = this._cb('netAddRemote', rec.peer, {
      name: rec.name, colorIndex: rec.colorIndex, team: this.teamOf(rec.peer), weaponType: rec.wp, hero: rec.hero, variant: rec.variant, skin: rec.sk ?? 0,
    });
    if (c && typeof c === 'object' && c.body && c.body.pos && c.renderPos && c.look) {
      if (c !== rec.combatant) {
        rec.combatant = c;
        rec.appliedAlive = !!c.alive;
      }
      if (!c.net || typeof c.net !== 'object') c.net = { lastSeen: rec.lastSeen, ping: rec.ping };
      rec.healAt = t + 1000;
      return c;
    }
    rec.addRetryAt = t + 500;
    return null;
  }

  _updateRemotes(t) {
    const pas = clampN(t - (this._retardT ?? t), 0, 100); this._retardT = t;
    const list = this.game && Array.isArray(this.game.combatants) ? this.game.combatants : null;
    for (const rec of this._recs.values()) {
      if (!rec.valid || rec.pendingLeave) continue;
      if (!rec.combatant) {
        if (t >= rec.addRetryAt) this._addRemote(rec, t);
      } else if (list && t >= rec.healAt) {
        // Le jeu a reconstruit sa liste (nouvelle carte…) : on lui redonne le pair.
        rec.healAt = t + 1000;
        if (!list.includes(rec.combatant)) { rec.combatant = null; this._addRemote(rec, t); }
      }
      const veut = clampN(62 + (rec.gigue || 0), 90, INTERP_MAX), avant = rec.retard ?? INTERP_DELAY;
      rec.retard = avant + clampN(veut - avant, -pas * .03, pas * .25);
      if (rec.combatant) this._applyRemote(rec, t - rec.retard);
    }
  }

  _applyRemote(rec, rt) {
    const c = rec.combatant;
    const b = c.body;
    let alive = false;
    if (rec.inPlay && sampleSnaps(rec.snaps, rt, _S)) {
      const S = _S;
      b.pos.copy(S.pos);
      c.renderPos.copy(S.pos);
      if (b.prevPos) b.prevPos.copy(S.pos);
      if (b.up) b.up.copy(S.up);
      if (b.vel) b.vel.copy(S.vel);
      c.look.copy(S.look);
      if (c.fwd) {
        _fwd.copy(S.look).addScaledVector(S.up, -S.look.dot(S.up));
        if (_fwd.lengthSq() > 1e-6) c.fwd.copy(_fwd.normalize());
      }
      c.health = S.hp;
      b.grounded = S.grounded;
      if (b.grapple) {
        b.grapple.state = GRAPPLE_STATES[S.g] || 'idle';
        if (b.grapple.point) b.grapple.point.copy(S.gp);
      }
      c.charging = (S.fl & FL_CHARGE) !== 0;
      c.charge = S.ch;
      alive = S.alive && !(rt < rec.forceDeadUntil);
      if (typeof c.updateEye === 'function') { try { c.updateEye(); } catch { /* ignore */ } }
      setGlide(b, S.fl);
      this._cb('netMove', c, readMove(S, _move));
      this._cb('netShield', c, (S.fl & FL_SHIELD) !== 0);
    } else {
      c.charging = false; c.charge = 0;
    }
    c.name = rec.name;
    c.team = this.teamOf(rec.peer) || c.team;
    c.weaponType = rec.wp; c.hero = rec.hero; c.variant = rec.variant; c.skin = rec.sk ?? 0;
    c.streak = rec.streak;
    c.kills = rec.kills;
    c.deaths = rec.deaths;
    if (!c.net || typeof c.net !== 'object') c.net = {};
    c.net.lastSeen = rec.lastSeen;
    c.net.ping = rec.ping == null ? null : Math.round(rec.ping);
    c.alive = alive;
    if (alive !== rec.appliedAlive) {
      rec.appliedAlive = alive;
      this._cb('netRemoteAliveChanged', c, alive);
    }
  }

  _updateBots(t) {
    const rt = t - (this._recs.get(this._hostPeer)?.retard ?? INTERP_DELAY);
    const list = this._botList;
    list.length = 0;
    const idxs = [...this._bots.keys()].sort((a, b) => a - b);
    for (const idx of idxs) {
      const bb = this._bots.get(idx);
      if (!sampleSnaps(bb.snaps, rt, _S)) continue;
      const o = bb.out;
      o.team = bb.team; o.weaponType = bb.wp; o.weapon = bb.wp;
      o.pos.copy(_S.pos); o.look.copy(_S.look); o.up.copy(_S.up); o.vel.copy(_S.vel);
      const dead = this._botDeadUntil.get(idx);
      if (dead !== undefined && rt >= dead) this._botDeadUntil.delete(idx);
      o.health = _S.hp; o.alive = _S.alive && !(dead !== undefined && rt < dead); o.kills = bb.kills; o.deaths = bb.deaths;
      o.grapple.state = GRAPPLE_STATES[_S.g] || 'idle';
      o.grapple.point.copy(_S.gp);
      o.streak = bb.streak;
      o.grounded = _S.grounded;
      readMove(_S, o.move);
      o.glide = _S.fl;
      o.charging = (_S.fl & FL_CHARGE) !== 0;
      o.charge = _S.ch;
      list.push(o);
    }
    this._cb('netBots', list);
  }

  /* ------------------------------------------------------------------ émission */

  _buildS(L) {
    const b = L.body;
    const gs = b.grapple ? (GRAPPLE_CODE[b.grapple.state] ?? 0) : 0;
    const gp = (gs || L.move?.id === 'tunnel') && b.grapple.point ? b.grapple.point : null;
    const up = b.up || { x: 0, y: 1, z: 0 };
    const look = L.look || { x: 0, y: 0, z: -1 };
    const vel = b.vel || { x: 0, y: 0, z: 0 };
    return [
      r2(clampN(fin(b.pos.x), -POS_LIM, POS_LIM)), r2(clampN(fin(b.pos.y), -POS_LIM, POS_LIM)), r2(clampN(fin(b.pos.z), -POS_LIM, POS_LIM)),
      r1(clampN(fin(vel.x), -VEL_LIM, VEL_LIM)), r1(clampN(fin(vel.y), -VEL_LIM, VEL_LIM)), r1(clampN(fin(vel.z), -VEL_LIM, VEL_LIM)),
      r3(fin(up.x)), r3(fin(up.y, 1)), r3(fin(up.z)),
      r3(fin(look.x)), r3(fin(look.y)), r3(fin(look.z, -1)),
      Math.round(clampN(fin(L.health, 0), 0, 1000)), L.alive ? 1 : 0, gs,
      gp ? r2(fin(gp.x)) : 0, gp ? r2(fin(gp.y)) : 0, gp ? r2(fin(gp.z)) : 0,
      b.grounded ? 1 : 0, flagsOf(L), r2(clampN(fin(L.charge, 0), 0, 1)), ...packMove(L),
    ];
  }

  _buildBots() {
    let list;
    try { list = typeof this.game?.bots === 'function' ? this.game.bots() : null; } catch { list = null; }
    if (!list || typeof list[Symbol.iterator] !== 'function') return null;
    const out = [];
    for (const c of list) {
      if (!c || !c.body || !c.body.pos) continue;
      const idx = botIndex(c.id);
      if (idx < 0) continue;
      const b = c.body;
      const gs = b.grapple ? (GRAPPLE_CODE[b.grapple.state] ?? 0) : 0;
      const gp = (gs || c.move?.id === 'tunnel') && b.grapple.point ? b.grapple.point : null;
      const look = c.look || { x: 0, y: 0, z: -1 };
      out.push([
        idx, intC(c.team, 0, 2, 0), wpOk(c.weaponType),
        r2(clampN(fin(b.pos.x), -POS_LIM, POS_LIM)), r2(clampN(fin(b.pos.y), -POS_LIM, POS_LIM)), r2(clampN(fin(b.pos.z), -POS_LIM, POS_LIM)),
        r3(fin(look.x)), r3(fin(look.y)), r3(fin(look.z, -1)),
        intC(c.streak, 0, 999, 0), b.grounded ? 1 : 0,
        Math.round(clampN(fin(c.health, 0), 0, 1000)), c.alive ? 1 : 0,
        intC(c.kills, 0, 99999, 0), intC(c.deaths, 0, 99999, 0), gs,
        gp ? r2(fin(gp.x)) : 0, gp ? r2(fin(gp.y)) : 0, gp ? r2(fin(gp.z)) : 0,
        flagsOf(c), r2(clampN(fin(c.charge, 0), 0, 1)), ...packMove(c),
      ]);
      if (out.length >= MAX_BOTS_SENT) break;
    }
    return out;
  }

  _buildEcho(t) {
    const out = [];
    for (const rec of this._recs.values()) {
      if (!rec.valid || rec.pendingLeave || rec.theirTs == null || t - rec.theirTsAt > 10000) continue;
      out.push([rec.key, rec.theirTs, Math.round(t - rec.theirTsAt)]);
      if (out.length >= 8) break;
    }
    return out;
  }

  _prune(list, maxAge, t) {
    while (list.length && t - list[0].t > maxAge) list.shift();
  }

  _buildPresence(t) {
    const L = this.game?.local;
    const m = this._m;
    const P = { v: PROTO, r: this._nonce, n: this._name, c: this._colorIndex, t0: this._t0, ph: 'lobby', wp: this._currentWp(), hero: this._hero, va: this._variant ?? 0, sk: this._sk ?? 0, k: 0, d: 0 };
    if (L) { P.k = intC(L.kills, 0, 99999, 0); P.d = intC(L.deaths, 0, 99999, 0); if (L.streak) P.sr = intC(L.streak, 0, 999, 0); }
    if (m && m.st === 'playing' && L && L.body && L.body.pos) {
      P.ph = 'play';
      P.s = this._buildS(L);
    }
    this._prune(this._sh, SH_MAX_AGE, t);
    this._prune(this._ht, HT_MAX_AGE, t);
    if (this._ht.length) P.ht = this._ht.map((x) => x.e);
    this._prune(this._dt, DT_MAX_AGE, t);
    if (this._sh.length) P.sh = this._sh.map((x) => x.e);
    if (this._dt.length) P.dt = this._dt.map((x) => x.e);
    if (this._isHost && m) {
      const tm = {};
      for (const [k, v] of m.tm) tm[k] = v;
      P.m = { st: m.st, ep: m.ep, map: m.map, diff: m.diff, rule:m.rule,zone:m.zone,points:m.points, tl: r1(m.tl), w: m.w, tc: m.tc, tm, res: m.res, ta: Math.round(this._mStamp) };
      if (m.st !== 'lobby') {
        const b = this._buildBots();
        if (b && b.length) P.b = b;
      }
      this._prune(this._bs, BS_MAX_AGE, t);
      this._prune(this._bd, BD_MAX_AGE, t);
      if (this._bs.length) P.bs = this._bs.map((x) => x.e);
      if (this._bd.length) P.bd = this._bd.map((x) => x.e);
    }
    return P;
  }

  /** Réduit la présence sous le budget : écho, puis tirs les plus anciens, puis morts anciennes, puis bots. */
  _fit(P) {
    const budget = this._budget;
    let bytes = utf8Len(JSON.stringify(P));
    if (bytes <= budget) return bytes;
    this.stats.trims++;
    const entryBytes = (e) => utf8Len(JSON.stringify(e)) + 1;
    const shrink = (key, keep, fromEnd = false) => {
      const arr = P[key];
      if (!arr || arr.length <= keep) return false;
      let need = bytes - budget;
      const next = arr.slice();
      while (next.length > keep && need > 0) {
        const e = fromEnd ? next.pop() : next.shift();
        need -= entryBytes(e);
      }
      if (next.length) P[key] = next; else delete P[key];
      return true;
    };
    const steps = [
      () => { if (!P.ec) return false; delete P.ec; return true; },
      () => shrink('sh', 4), () => shrink('bs', 6), () => shrink('sh', 1), () => shrink('bs', 2),
      () => shrink('dt', 1), () => shrink('bd', 2),
      () => shrink('sh', 0), () => shrink('bs', 0), () => shrink('ht', 8), () => shrink('bd', 0), () => shrink('dt', 0),
      () => shrink('b', 0, true),
    ];
    for (const step of steps) {
      while (bytes > budget && step()) bytes = utf8Len(JSON.stringify(P));
      if (bytes <= budget) break;
    }
    return bytes;
  }

  _maybeSend(t) {
    if (!this._room || !this._joined || this._t0 == null || this._conn === false) return;
    const due = t >= this._nextSendAt;
    const urgent = this._urgent && t - this._lastSendAt >= 30;
    if (!due && !urgent) return;
    if (this._sendTimes.length >= MAX_SENDS_PER_S && t - this._sendTimes[0] < 1000) return;
    if (this._budgetUntil && t > this._budgetUntil) { this._budget = PRESENCE_BUDGET; this._budgetUntil = 0; }
    const P = this._buildPresence(t);
    P.ts = Math.round(t);
    const ec = this._buildEcho(t);
    if (ec.length) P.ec = ec;
    const bytes = this._fit(P);
    const sent = {};
    const patch = {};
    let content = false;
    for (const k of Object.keys(P)) {
      const js = JSON.stringify(P[k]);
      sent[k] = js;
      if (this._sentJson[k] !== js) {
        patch[k] = P[k];
        if (k !== 'ts' && k !== 'ec') content = true;
      }
    }
    for (const k of Object.keys(this._sentJson)) {
      if (!(k in sent)) {
        patch[k] = null;
        if (k !== 'ts' && k !== 'ec') content = true;
      }
    }
    if (!content && !this._urgent && t - this._lastSendAt < KEEPALIVE) return;
    this._urgent = false;
    this._sentJson = sent;
    this._lastSendAt = t;
    this._nextSendAt = Math.max(this._nextSendAt + SEND_INTERVAL, t + SEND_INTERVAL / 2);
    this._sendTimes.push(t);
    if (this._sendTimes.length > MAX_SENDS_PER_S) this._sendTimes.shift();
    this.stats.sends++;
    this.stats.lastBytes = bytes;
    if (bytes > this.stats.maxBytes) this.stats.maxBytes = bytes;
    try {
      const r = this._room.presence(patch);
      if (r && typeof r.then === 'function') r.then(null, (e) => this._onPresenceError(e));
    } catch (e) {
      this._onPresenceError(e);
    }
  }

  _onPresenceError(e) {
    this.stats.rejects++;
    this._sentJson = {};
    this._urgent = true;
    const code = String(e?.code || e?.message || '');
    if (code.includes('invalid')) { this._budget = 3000; this._budgetUntil = nowMs() + 10000; }
    if (!this._warned) { this._warned = true; console.warn('[net] présence refusée :', code); }
  }
}
