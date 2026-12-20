import {progress,skin,selectSkin,limits,species} from '../game/fleet.js';
import {RULES,GOALS} from '../game/pvp.js';
import {CREW} from '../game/crew.js';
const art=import.meta.glob('./icons/{hero,w}*.webp',{eager:true,query:'?url',import:'default'});
const thumb=id=>art['./icons/'+id+'.webp'];
import { MAPS as COURTS } from '../world/courts.js';
/**
 * GRAVIPOULPE : Guerre d'encre — interface DOM (menus + HUD).
 *
 * Contrat : docs/ARCHITECTURE.md + brief de l'agent UI (version « façon Splatoon »).
 * Règles maison :
 *  - les données venant des joueurs (noms, couleurs) passent UNIQUEMENT par textContent
 *    ou par safeColor() ; innerHTML ne reçoit que des gabarits statiques de ce fichier ;
 *  - hud.update() est appelée à chaque image : aucune création de DOM (sauf quand le NOMBRE
 *    de planètes change), valeurs en cache, seulement transform / opacity / variables CSS /
 *    textContent quand la valeur change.
 */
import './ui.css';
import { FAMILY_BY_TYPE, FAMILIES } from '../game/arsenal.js';
const FAMILY_BY_ID = Object.fromEntries(FAMILIES.map((f) => [f.id, f.type]));
import { POINTS, UNLOCK_AT } from '../game/skins.js';

/* Comment gagner les points de skin (mêmes constantes que le jeu). */
const SKIN_HOW = `+${POINTS.match} par match, +${POINTS.kill} par élimination, +${POINTS.win} si victoire · B à ${UNLOCK_AT[1]} pts, C à ${UNLOCK_AT[2]} pts`;

/* Vignettes des skins : rendus des vrais modèles du jeu (qa/arsenal-thumbs.html). */
const SKIN_THUMBS = import.meta.glob('./skins/*.webp', { eager: true, import: 'default' });
const skinThumb = (fam, i) => { const t = FAMILY_BY_ID[fam]; return (t != null && thumb('w' + t + (i ? '-' + i : ''))) || SKIN_THUMBS[`./skins/${fam}-${i}.webp`] || ''; };
let SKIN_SRC = null; // (type) => skinInfo | null, fourni par le jeu
let SKIN_PICK = null; // (type, skin) => bool
const PICKERS = new Set();

/* ------------------------------------------------------------------------------------------ */
/* Constantes                                                                                 */
/* ------------------------------------------------------------------------------------------ */

const DIFF_LABELS = ['Facile', 'Normal', 'Coriace'];
const NAME_MAX = 14;
const DEFAULT_NAME = 'Poulpe';
const STAT_LABELS = ['Portée', 'Cadence', 'Puissance'];
/** Armes principales, identifiées par leur index de jeu (0, 1, 2, 5, 6). */
const WEAPONS = [
  {idx:7,id:'resonance',name:'Résonance',tip:'Une impulsion qui rebondit une fois sur le sol ou un mur.',stats:[4,3,3],color:'#5be8fc'},
  {idx:8,id:'meduse',name:'Anguille',tip:'Un arc frappe un deuxième adversaire proche de ta cible.',stats:[2,3,4],color:'#ed86ff'},
  {idx:9,id:'eclipse',name:'Éclipse',tip:'Charge puis relâche un disque qui dévie vers les ennemis.',stats:[5,4,5],color:'#ff9546'},
  {idx:10,id:'naja',name:'Hippocampe',tip:'Tire trois balles en rafale serrée.',stats:[4,5,3],color:'#48f5bc'},
  { idx: 0, id: 'squirt', name: 'Dauphins', tip: 'Deux pistolets à tir alterné.', stats: [2, 3, 2], color: '#ff6b55' },
  { idx: 1, id: 'roller', name: 'Manta', tip: 'Sept projectiles en éventail à courte portée.', stats: [1, 5, 4], color: '#2fe0c8' },
  { idx: 2, id: 'charger', name: 'Espadon', tip: 'Maintiens pour charger, relâche pour tirer.', stats: [5, 2, 5], color: '#ffc23d' },
  { idx: 5, id: 'smg', name: 'Requin', tip: 'Rafale très rapide, courte portée.', stats: [1, 3, 2], color: '#ff7ad9' },
  { idx: 6, id: 'blunder', name: 'Homard', tip: 'Obus à détonation de proximité.', stats: [2, 2, 5], color: '#8fe36a' },
];
const WEAPON_IDX = WEAPONS.map(w=>w.idx);
const TEAM_SIZE = 5;
const wInfo = (i) => WEAPONS.find((w) => w.idx === +i) || WEAPONS[0];
const wIndex = (i) => (WEAPON_IDX.includes(+i) ? +i : 0);
const DEFAULT_MAPS = COURTS;
const DEFAULT_SETTINGS = {
  sensitivity: 1, invertY: false, fov: 80, master: 0.8, music: 0.6, sfx: 0.9,
  showFps: false, name: '',
};
const DEFAULT_TEAM_COLORS = ['#ff7a2f', '#3f7bff'];
const SCREENS = ['loading', 'title', 'solo', 'online', 'lobby', 'settings', 'controls', 'pause', 'results'];
const RING_C = 2 * Math.PI * 27; // anneau r = 27 (viewBox 64)
const DEATH_C = 2 * Math.PI * 30;
const CHARGE_C = 2 * Math.PI * 24;

/* ------------------------------------------------------------------------------------------ */
/* Petits utilitaires                                                                         */
/* ------------------------------------------------------------------------------------------ */

let UID = 0;
const uid = (p = 'gp') => `${p}${++UID}`;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Gabarit STATIQUE → élément. Ne jamais y injecter de données de joueur. */
function tpl(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

function refs(root) {
  const out = {};
  for (const n of root.querySelectorAll('[data-ref]')) out[n.dataset.ref] = n;
  return out;
}

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\))$/i;
function safeColor(c, fallback = '#ff6b55') {
  if (typeof c === 'number' && Number.isFinite(c)) return '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
  if (typeof c === 'string' && COLOR_RE.test(c.trim())) return c.trim();
  if (c && typeof c.getHexString === 'function') return '#' + c.getHexString(); // THREE.Color
  return fallback;
}

function cleanName(n, max = 24) {
  // eslint-disable-next-line no-control-regex
  return String(n ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

function fmtClock(sec) {
  const s = Math.max(0, Math.ceil(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}

const fmtNum = (v, d) => v.toFixed(d).replace('.', ',');
const fmtPct = (p) => fmtNum(Math.max(0, +p || 0), 1) + '\u202f%';
const fmtPts = (p) => Math.round(+p || 0).toLocaleString('fr-FR');

/** « au Manta », « à la Bombe », « au Espadon »… */
function withWeapon(name) {
  const n = cleanName(name, 40);
  if (!n) return '';
  const l = n.toLowerCase();
  if (['résonance','méduse','éclipse','naja'].includes(l))return 'avec '+n;
  if (l.startsWith('bombe')) return 'à la ' + n;
  if (/^[aeiouyéèêàâîôû]/.test(l)) return 'à l’' + n;
  return 'au ' + n;
}

function weaponKind(name) {
  const entry=WEAPONS.find(w=>w.idx===name||w.name===name);
  if(entry)return entry.id;
  if (typeof name === 'number') return ({ 0: 'squirt', 1: 'roller', 2: 'charger', 3: 'bomb', 4: 'swirl', 5: 'smg', 6: 'blunder' })[name] || null;
  const l = String(name || '').toLowerCase();
  if (l.includes('nautil') || l.includes('gicl')) return 'squirt';
  if (l.includes('rafale') || l.includes('mitra')) return 'smg';
  if (l.includes('abyssal') || l.includes('tromb')) return 'blunder';
  if (l.includes('gyro') || l.includes('roul') || l.includes('écras')) return 'roller';
  if (l.includes('harp') || l.includes('charg')) return 'charger';
  if (l.includes('bomb')) return 'bomb';
  if (l.includes('trou') || l.includes('noir') || l.includes('spécial') || l.includes('siphon')) return 'swirl';
  return null;
}

function mapKind(m, i) {
  const id = String((m && (m.id || m.name)) || '').toLowerCase();
  if (id.includes('siph')) return 'siphon';
  if (id.includes('rec') || id.includes('réc')) return 'recif';
  if (id.includes('lag')) return 'lagon';
  return ['lagon', 'recif', 'siphon'][i % 3];
}

/* ------------------------------------------------------------------------------------------ */
/* Icônes SVG (dessinées à la main, 24×24, trait = currentColor)                              */
/* ------------------------------------------------------------------------------------------ */

const ICON_PATHS = {
  play: '<path d="M8.5 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L10.03 4.75a1 1 0 0 0-1.53.85z" fill="currentColor" stroke="none"/>',
  online: '<circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/><path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5.1 5.1a9.8 9.8 0 0 0 0 13.8M18.9 5.1a9.8 9.8 0 0 1 0 13.8"/>',
  sliders: '<path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20"/><circle cx="15" cy="7.5" r="2.4"/><circle cx="9" cy="16.5" r="2.4"/>',
  pad: '<path d="M7.2 7.5h9.6a4.6 4.6 0 0 1 4.4 5.9l-1.1 3.7a2.3 2.3 0 0 1-3.95.85L14.4 15.6H9.6l-1.75 2.35a2.3 2.3 0 0 1-3.95-.85l-1.1-3.7A4.6 4.6 0 0 1 7.2 7.5z"/><path d="M8 10.4v3.2M6.4 12h3.2"/><circle cx="15.6" cy="11" r=".6" fill="currentColor"/><circle cx="17.6" cy="13" r=".6" fill="currentColor"/>',
  back: '<path d="M19 12H6.5M11.5 6l-6 6 6 6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="3"/><path d="M5 15.2V7.4A2.4 2.4 0 0 1 7.4 5h7.8"/>',
  check: '<path d="M5 12.8l4.4 4.4L19 7.6"/>',
  crown: '<path d="M4 18l-1.3-9.2 5.2 3.8L12 5.5l4.1 7.1 5.2-3.8L20 18z" fill="currentColor" stroke-linejoin="round"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  exit: '<path d="M14 4.5h3.5A2.5 2.5 0 0 1 20 7v10a2.5 2.5 0 0 1-2.5 2.5H14M10 8l-4 4 4 4M6.2 12H15"/>',
  replay: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4.2h4.2"/>',
  home: '<path d="M4 11.2L12 4.5l8 6.7M6.3 9.6V19.5h11.4V9.6"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13" stroke-width="3.6"/>',
  bubble: '<circle cx="12" cy="12" r="8.2"/><path d="M8 9.6a4.6 4.6 0 0 1 3-2.6" />',
  drop: '<path d="M12 3.6c3 3.9 6 7.1 6 10.4a6 6 0 0 1-12 0c0-3.3 3-6.5 6-10.4z"/>',
  swirl: '<path d="M12 12a1.6 1.6 0 0 1 3.2 0a3.2 3.2 0 0 1-6.4 0a4.8 4.8 0 0 1 9.6 0a6.4 6.4 0 0 1-12.8 0"/>',
  squirt: '<path d="M3.5 10h12.2v3.6H10.4l-1.7 6.2H5.2l1.6-6.2H3.5z" stroke-linejoin="round"/><circle cx="10.6" cy="6.6" r="2.3"/><path d="M15.7 11.8h3.3M21.3 9.6v.01M21.6 14.2v.01"/>',
  roller: '<rect x="2.8" y="3.6" width="13.4" height="6.6" rx="2.6"/><path d="M16.2 6.9h3.4v5.6l-7.4 1.9v2.4"/><rect x="10.5" y="16.6" width="3.4" height="5" rx="1.3"/>',
  charger: '<path d="M2.8 12.2h13"/><rect x="6.6" y="9" width="7.2" height="6.4" rx="2.4"/><path d="M15.8 9.6L21.6 12.2l-5.8 2.6z" fill="currentColor" stroke-linejoin="round"/><path d="M2.8 12.2v4.4h3.6l1.2-1.4"/>',
  smg: '<path d="M3 9.5h13.5v4.2H11l-1 2.3H7.6l.6-2.3H3z" stroke-linejoin="round"/><path d="M16.5 11.6h4.5M8 13.7l-1.2 6.3h3l1-4.6M12.6 9.5V6.8h2.6"/><path d="M21.6 8.4v.01M22 14.8v.01"/>',
  blunder: '<path d="M3 15.5l9-3.6M12 11.9l7.6-5.2a1.6 1.6 0 0 1 2.2.6l.4.8a1.6 1.6 0 0 1-.7 2.1L13.4 14"/><path d="M3 15.5v3.2h3.8l2-2.2"/><circle cx="19.5" cy="15.5" r="2.6"/>',
  bomb: '<circle cx="10.5" cy="14" r="6.3"/><path d="M14.8 9.4l1.9-1.9M17.6 6.2c.9-.9 2.2-.8 2.8.2"/><path d="M8 11.6a3 3 0 0 1 2.4-1.4"/>',
  swim: '<circle cx="8.6" cy="8" r="2.1"/><circle cx="15.4" cy="8" r="2.1"/><path d="M2.5 14.2c1.9 0 1.9-1.7 3.9-1.7s1.9 1.7 3.9 1.7 1.9-1.7 3.8-1.7 2 1.7 3.9 1.7 1.9-1.7 3.5-1.7M4.5 19c1.6 0 1.6-1.4 3.2-1.4s1.6 1.4 3.2 1.4 1.6-1.4 3.2-1.4 1.6 1.4 3.2 1.4"/>',
  tentacle: '<path d="M4.5 20c3.6-.8 5.6-3.6 5.6-7.6 0-3.6 1.9-6.9 5.7-6.9a3.4 3.4 0 0 1 0 6.8c-1.5 0-2.4-1-2.4-2.1"/><circle cx="9.2" cy="17.4" r=".7" fill="currentColor"/><circle cx="11" cy="13.6" r=".7" fill="currentColor"/>',
  jump: '<path d="M6 11.6l6-6 6 6M6 18.6l6-6 6 6"/>',
  fire: '<circle cx="12" cy="12" r="6.2"/><path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.4M12 7.7v.01"/>',
  mouse: '<rect x="6.8" y="3.4" width="10.4" height="17.2" rx="5.2"/><path d="M12 7v3.4"/>',
  keyboard: '<rect x="2.8" y="6.4" width="18.4" height="11.2" rx="2.6"/><path d="M6.4 10h.01M9.4 10h.01M12.4 10h.01M15.4 10h.01M18 10h.01M7.6 14h8.8"/>',
  hand: '<path d="M9 11.2V5.6a1.5 1.5 0 0 1 3 0v5m0-1.3a1.5 1.5 0 0 1 3 0v2.2m0-1.2a1.5 1.5 0 0 1 3 0v3.6a6.4 6.4 0 0 1-6.4 6.4 5.4 5.4 0 0 1-4.5-2.4l-2.7-4.3a1.4 1.4 0 0 1 2.3-1.6L9 15"/>',
  users: '<circle cx="9" cy="9" r="3.4"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.6 5.8a3.2 3.2 0 0 1 0 6.3M17.6 14.3a5.6 5.6 0 0 1 3.4 5.2"/>',
  wifi: '<path d="M2.8 9.4a13.4 13.4 0 0 1 18.4 0M6 12.8a8.8 8.8 0 0 1 12 0M9.2 16.1a4.2 4.2 0 0 1 5.6 0"/><circle cx="12" cy="19.2" r=".9" fill="currentColor"/>',
  speaker: '<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" stroke-linejoin="round"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  planet: '<circle cx="12" cy="12" r="5.6"/><path d="M4.4 15.6c-2.2 2.2-2.6 3.8-1.6 4.4 1.8 1 7.2-1.7 11.4-6s7-9.6 6-11.4c-.6-1-2.2-.6-4.4 1.6"/>',
  splat: '<path d="M12 4.2c1.3 0 1.6 2.3 2.7 2.6 1.2.3 2.6-1.5 3.6-.7.9.8-.6 2.5-.1 3.6.4 1 2.8 1.2 2.8 2.4s-2.4 1.3-2.8 2.4c-.4 1.1 1 2.9.1 3.6-.9.8-2.4-.9-3.6-.6-1.1.3-1.4 2.6-2.7 2.6s-1.6-2.3-2.7-2.6c-1.2-.3-2.7 1.4-3.6.6-.9-.7.5-2.5.1-3.6C5.4 13.4 3 13.2 3 12s2.4-1.4 2.8-2.4c.5-1.1-1-2.8-.1-3.6 1-.8 2.4 1 3.6.7C10.4 6.5 10.7 4.2 12 4.2z" fill="currentColor" stroke="none"/>',
};

function icon(name, cls = 'gp-ic') {
  const entry=WEAPONS.find(w=>w.id===name);
  if(entry&&entry.idx>=7)return '<img alt="" class="'+cls+'" src="'+thumb('w'+entry.idx)+'">';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name] || ''}</svg>`;
}

/** Grandes illustrations d'armes (96×64). L'encre prend la couleur --c. */
function weaponArt(kind) {
  const item=WEAPONS.find(w=>w.id===kind);
  if(item)return '<img alt="" class="gp-wart" src="'+thumb('w'+item.idx+(skin(item.idx)?'-'+skin(item.idx):''))+'">';
  const o = 'stroke="#0a1430" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
  if (kind === 'roller') {
    return `<svg class="gp-wart" viewBox="0 0 96 64" aria-hidden="true">
      <path d="M7 40L42 28 45 39 10 51Z" fill="#ffcb64" ${o}/>
      <path d="M27 29Q54 0 74 9L75 15Q52 10 35 33L38 39Q63 53 81 30L87 34Q70 63 31 48Z" fill="#f3f5ff" ${o}/>
      <circle cx="65" cy="27" r="15" class="gp-ink-fill" ${o}/>
      <ellipse cx="65" cy="27" rx="26" ry="9" transform="rotate(-35 65 27)" stroke="#ffce69" stroke-width="4" fill="none"/>
      <circle cx="61" cy="20" r="3" fill="white"/>
    </svg>`;
  }
  if (kind === 'smg') {
    return `<svg class="gp-wart" viewBox="0 0 96 64" aria-hidden="true" focusable="false">
  <path d="M30 38l-5 18a3.5 3.5 0 0 0 3.4 4.4h6.4a3.5 3.5 0 0 0 3.4-2.7L42 40" fill="#2d3f66" ${o}/>
  <rect x="46" y="38" width="10" height="20" rx="3.5" class="gp-ink-fill" ${o}/>
  <rect x="10" y="22" width="62" height="17" rx="7" fill="#e9eefc" ${o}/>
  <rect x="15" y="25" width="44" height="4" rx="2" fill="#fff" opacity=".85"/>
  <rect x="70" y="26" width="16" height="8" rx="3" fill="#2d3f66" ${o}/>
  <path d="M86 30h4" ${o} fill="none"/>
  <rect x="26" y="12" width="22" height="10" rx="4" class="gp-ink-fill" ${o}/>
  <path d="M6 26v10" ${o} fill="none" stroke-width="4"/>
  <circle cx="92" cy="22" r="2" class="gp-ink-fill"/><circle cx="93" cy="38" r="2.4" class="gp-ink-fill"/>
</svg>`;
  }
  if (kind === 'blunder') {
    return `<svg class="gp-wart" viewBox="0 0 96 64" aria-hidden="true" focusable="false">
  <path d="M6 44l8-12h16l4 8-6 12H12z" fill="#2d3f66" ${o}/>
  <path d="M28 34l36-16 6 14-36 14z" fill="#e9eefc" ${o}/>
  <path d="M64 14c6-4 16-4 20 2s2 18-4 22c-6 4-12 0-14-4z" class="gp-ink-fill" ${o}/>
  <path d="M70 18c3-2 8-2 10 1" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".55"/>
  <path d="M36 44l-2 10a3 3 0 0 0 3 3.6h4l3-11" fill="#2d3f66" ${o}/>
  <circle cx="88" cy="48" r="6" class="gp-ink-fill" ${o}/>
  <circle cx="86" cy="46" r="1.8" fill="#fff" opacity=".6"/>
</svg>`;
  }
  if (kind === 'charger') {
    return `<svg class="gp-wart" viewBox="0 0 96 64" aria-hidden="true" focusable="false">
  <path d="M6 30l4-10h14l4 6v12l-6 8H12l-2-6z" fill="#2d3f66" ${o}/>
  <rect x="24" y="27" width="56" height="8" rx="4" fill="#e9eefc" ${o}/>
  <path d="M78 23l14 8-14 8z" class="gp-ink-fill" ${o}/>
  <path d="M74 27l-4-5M74 35l-4 5" ${o} fill="none"/>
  <rect x="34" y="18" width="28" height="26" rx="11" class="gp-ink-fill" ${o}/>
  <rect x="38" y="21" width="20" height="5" rx="2.5" fill="#fff" opacity=".45"/>
  <circle cx="44" cy="34" r="2.4" fill="#fff" opacity=".55"/><circle cx="51" cy="38.5" r="1.5" fill="#fff" opacity=".5"/><circle cx="54" cy="31" r="1.2" fill="#fff" opacity=".5"/>
  <rect x="40" y="10" width="16" height="7" rx="3" fill="#e9eefc" ${o}/>
  <path d="M30 44l-3 9a3 3 0 0 0 2.8 4h4.4l3.8-13" fill="#2d3f66" ${o}/>
</svg>`;
  }
  return `<svg class="gp-wart" viewBox="0 0 96 64" aria-hidden="true" focusable="false">
  <path d="M26 40l-6 15a4 4 0 0 0 3.7 5.4h7.6a4 4 0 0 0 3.8-2.8L40 42" fill="#2d3f66" ${o}/>
  <path d="M38 42c1.5 3.4 1.2 6.4-1 8.6" fill="none" ${o}/>
  <rect x="64" y="26" width="16" height="10" rx="3.5" class="gp-ink-fill" ${o}/>
  <rect x="12" y="22" width="56" height="20" rx="9" fill="#e9eefc" ${o}/>
  <rect x="17" y="25.5" width="40" height="4.5" rx="2.2" fill="#fff" opacity=".85"/>
  <path d="M20 42h30" stroke="#b9c6e4" stroke-width="2" stroke-linecap="round"/>
  <circle cx="38" cy="15" r="11" class="gp-ink-fill" ${o}/>
  <ellipse cx="34.5" cy="11.5" rx="4" ry="2.6" transform="rotate(-30 34.5 11.5)" fill="#fff" opacity=".5"/>
  <path d="M86 24c0 2.4 1.6 3.4 1.6 5a1.6 1.6 0 0 1-3.2 0c0-1.6 1.6-2.6 1.6-5zM90 34c0 2.8 2 4 2 6a2 2 0 0 1-4 0c0-2 2-3.2 2-6z" class="gp-ink-fill" ${o} stroke-width="1.8"/>
</svg>`;
}

/** Petit poulpe dessiné à la main. La couleur vient de la variable CSS --c. */
function octoSVG(cls = '') {
  return `<svg class="gp-octo ${cls}" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
  <g class="gp-octo__tent" fill="none" stroke-linecap="round" stroke-width="9.5">
    <path class="gp-octo__wave" d="M31 66C19 67 9 62 8 53c-.6-5.4 5.6-7.4 8-2.6"/>
    <path d="M36 74C25 82 17 91 21 101c3 7 12 6 11-1"/>
    <path d="M47 78C44 90 42 100 49 107c5 4.4 11-.6 7-5.4"/>
    <path d="M60 80C61 92 60 102 67 108c5 3.6 10-2 5.6-6"/>
    <path d="M72 78C77 89 83 97 91 99c6 1.4 8-5.4 3-7.2"/>
    <path d="M84 72C94 79 104 82 110 77c4.4-3.6 .6-9.6-3.8-7"/>
  </g>
  <g fill="#fff" opacity=".34">
    <circle cx="23" cy="94" r="1.8"/><circle cx="45" cy="96" r="1.8"/><circle cx="62" cy="97" r="1.8"/><circle cx="83" cy="94" r="1.8"/><circle cx="101" cy="80" r="1.8"/>
  </g>
  <path class="gp-octo__body" d="M60 9c24.5 0 40.5 18 40.5 42.5C100.5 68 90 81 60 81S19.5 68 19.5 51.5C19.5 27 35.5 9 60 9z"/>
  <path d="M60 81c-30 0-40.5-13-40.5-29.5 0-3 .3-5.8.9-8.5 2.6 15 15 25 39.6 25s37-10 39.6-25c.6 2.7.9 5.5.9 8.5C100.5 68 90 81 60 81z" fill="#2a0618" opacity=".16"/>
  <ellipse cx="42" cy="27" rx="13" ry="7.5" transform="rotate(-28 42 27)" fill="#fff" opacity=".42"/>
  <circle cx="33.5" cy="39" r="2.6" fill="#fff" opacity=".5"/>
  <g fill="#fff" opacity=".2"><circle cx="78" cy="25" r="4.6"/><circle cx="88" cy="37" r="3"/><circle cx="70" cy="17" r="2.2"/></g>
  <ellipse cx="46" cy="54" rx="8.6" ry="10" fill="#fff"/>
  <ellipse cx="74" cy="54" rx="8.6" ry="10" fill="#fff"/>
  <circle cx="48.5" cy="56.5" r="5" fill="#0a1430"/>
  <circle cx="76.5" cy="56.5" r="5" fill="#0a1430"/>
  <circle cx="50.6" cy="54" r="1.8" fill="#fff"/><circle cx="78.6" cy="54" r="1.8" fill="#fff"/>
  <ellipse cx="35.5" cy="66" rx="5.4" ry="3.2" fill="#ff2f6d" opacity=".32"/>
  <ellipse cx="84.5" cy="66" rx="5.4" ry="3.2" fill="#ff2f6d" opacity=".32"/>
  <path d="M55.5 67.5q4.5 4.4 9 0" fill="none" stroke="#0a1430" stroke-width="2.6" stroke-linecap="round"/>
</svg>`;
}

/** Petite tête de poulpe pour la barre d'équipes du HUD (couleur --c). */
const HEAD_SVG = `<svg class="gp-mate__svg" viewBox="0 0 40 38" aria-hidden="true" focusable="false"><path class="gp-mate__b" d="M20 2.5c10.2 0 17 7.4 17 16.3 0 4.2-1.6 7.4-4.4 9.4l1.6 5.3c.4 1.3-1 2.3-2.1 1.5l-3.6-2.7-2.6 3.3c-.8 1-2.3.9-3-.2L20 32.9l-2.9 3.2c-.7 1.1-2.2 1.2-3 .2l-2.6-3.3-3.6 2.7c-1.1.8-2.5-.2-2.1-1.5l1.6-5.3C4.6 26.2 3 23 3 18.8 3 9.9 9.8 2.5 20 2.5z"/><ellipse cx="13" cy="9.5" rx="4.5" ry="2.6" transform="rotate(-25 13 9.5)" fill="#fff" opacity=".42"/><ellipse cx="14.5" cy="18.5" rx="3.4" ry="4" fill="#fff"/><ellipse cx="25.5" cy="18.5" rx="3.4" ry="4" fill="#fff"/><circle cx="15.3" cy="19.4" r="2" fill="#0a1430"/><circle cx="26.3" cy="19.4" r="2" fill="#0a1430"/></svg>`;

/** Le juge : un petit nautile qui lève un drapeau (couleur --flag). */
const JUDGE_SVG = `<svg class="gp-judge__svg" viewBox="0 0 150 150" aria-hidden="true" focusable="false">
  <g class="gp-judge__flag">
    <path d="M40 112V22" stroke="#e9eefc" stroke-width="5" stroke-linecap="round"/>
    <path d="M40 112V22" stroke="#0a1430" stroke-width="1.6" stroke-linecap="round" opacity=".25"/>
    <circle cx="40" cy="20" r="4.6" fill="#ffd36b" stroke="#0a1430" stroke-width="2"/>
    <path class="gp-judge__cloth" d="M42 25c12-5 22 5 36 0s18-4 22-2v30c-6-3-12-1-22 2s-24-5-36 0z" stroke="#0a1430" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M48 31c8-2.6 14 1 22-.6" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".45" fill="none"/>
  </g>
  <g class="gp-judge__body">
    <path d="M36 110c-8 4-14 10-12 16M44 114c-3 6-4 12 0 17M52 116c1 6 3 11 8 13" fill="none" stroke="#f2a58e" stroke-width="5" stroke-linecap="round"/>
    <circle cx="92" cy="96" r="44" fill="#ffeedd" stroke="#0a1430" stroke-width="3"/>
    <path d="M92 52c-8 10-10 22-6 32M120 62c-12 6-20 16-22 28M134 92c-14-2-26 2-34 10M126 124c-10-8-22-12-32-10" fill="none" stroke="#e0754f" stroke-width="7" stroke-linecap="round" opacity=".85"/>
    <path d="M92 96a10 10 0 1 1 10 10 16 16 0 0 1-24-14 22 22 0 0 1 36-14" fill="none" stroke="#c35a3f" stroke-width="3" stroke-linecap="round" opacity=".7"/>
    <path d="M56 70c-12 4-20 16-20 30 0 12 6 20 16 22 10-2 16-12 16-26 0-12-4-22-12-26z" fill="#c86b5a" stroke="#0a1430" stroke-width="3" stroke-linejoin="round"/>
    <path d="M44 84c4-6 10-8 16-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".4"/>
    <ellipse cx="50" cy="96" rx="7.5" ry="8.5" fill="#fff" stroke="#0a1430" stroke-width="2"/>
    <circle cx="48.5" cy="97.5" r="4" fill="#0a1430"/><circle cx="47" cy="95.5" r="1.4" fill="#fff"/>
    <path d="M42 86l12-3" stroke="#0a1430" stroke-width="2.6" stroke-linecap="round"/>
  </g>
</svg>`;

/* ------------------------------------------------------------------------------------------ */
/* Vignettes de cartes (SVG, aucun fichier externe)                                           */
/* ------------------------------------------------------------------------------------------ */

function mapThumb(kind) {
  const map=COURTS.find(m=>m.id===kind)||COURTS[0];
  const color='#'+map.accent.toString(16).padStart(6,'0');
  return `<svg class="gp-thumb" viewBox="0 0 160 96" aria-hidden="true">
    <rect width="160" height="96" fill="#061a34"/>
    <path d="M12 5H148V91H12Z" stroke="${color}" fill="#173958"/>
    <path d="M80 5V91" stroke="white" opacity=".45" stroke-dasharray="3 3"/>
    <path d="M19 11V85" stroke="#ff7622" stroke-width="8"/>
    <path d="M141 11V85" stroke="#488aff" stroke-width="8"/>
    ${map.towers.map(([x,z,r])=>`<circle cx="${80+z*2}" cy="${48+x*1.72}" r="${r*2}" stroke="#fff" fill="${color}"/>`).join('')}
    ${map.blocks.map(([x,z,w,d])=>`<rect x="${80+(z-d/2)*2}" y="${48+(x-w/2)*1.72}" width="${d*2}" height="${w*1.72}" rx="2" fill="${color}" stroke="#061a34"/>`).join('')}
  </svg>`;
}

/* ------------------------------------------------------------------------------------------ */
/* Choix de l'arme (3 cartes avec stats)                                                      */
/* ------------------------------------------------------------------------------------------ */

class WeaponPicker {
  constructor({ compact = false, onChange = null } = {}) {
    const p = uid('w');
    this.onChange = onChange;
    this.value = 0;
    this.root = tpl(`<fieldset class="gp-fieldset gp-wpick${compact ? ' gp-wpick--compact' : ''}">
  <legend class="gp-label">Ton arme</legend>
  <div class="gp-cq"><div class="gp-wpick__grid">
    ${WEAPONS.map((w) => `<label class="gp-wcard" style="--c:${w.color}">
      <input class="gp-sr" type="radio" name="${p}" value="${w.idx}">
      <span class="gp-wcard__art">${weaponArt(w.id)}</span>
      <span class="gp-wcard__txt">
        <span class="gp-wcard__name">${w.name}</span>${FAMILY_BY_TYPE[w.idx] ? `<span class="gp-wcard__fam">${FAMILY_BY_TYPE[w.idx].name}</span>` : ''}
        <span class="gp-wcard__tip">${w.tip}</span>
      </span>
      <span class="gp-wcard__stats">
        ${w.stats.map((v, k) => `<span class="gp-stat"><span class="gp-stat__lab">${STAT_LABELS[k]}</span><span class="gp-stat__bar" role="img" aria-label="${STAT_LABELS[k]} ${v} sur 5">${'<i class="is-on"></i>'.repeat(v)}${'<i></i>'.repeat(5 - v)}</span></span>`).join('')}
      </span>
      <span class="gp-wcard__check">${icon('check')}</span>
    </label>`).join('')}
  </div></div>
</fieldset>`);
    this.inputs = Array.from(this.root.querySelectorAll('input'));
    this.root.addEventListener('change', (e) => {
      this.value = +e.target.value;
      if (this.onChange) this.onChange(this.value);
    });
    this.note=el('p','gp-weapon-note');
    if(!compact)this.root.append(this.note);
    this.skinRow=el('div','gp-skins');
    this.root.append(this.skinRow);
    this.skinRow.addEventListener('click',(e)=>{
      const b=e.target.closest('button[data-skin]');
      if(!b||b.disabled||!SKIN_PICK)return;
      if(SKIN_PICK(this.value,+b.dataset.skin))for(const p of PICKERS)p.renderSkins();
    });
    PICKERS.add(this);
    this.root.addEventListener('change',()=>{this.note.textContent=wInfo(this.value).tip;this.renderSkins();});
    this.set(5);
  }

  /** Rangée A/B/C du skin de l'arme choisie, avec cadenas et points restants. */
  renderSkins() {
    // vignette de la carte = skin équipé de chaque famille
    if (SKIN_SRC) for (const inp of this.inputs) {
      const t = +inp.value, fam = FAMILY_BY_TYPE[t], si = fam && SKIN_SRC(t);
      if (!si) continue;
      const art = inp.parentElement.querySelector('.gp-wcard__art');
      const src = skinThumb(fam.id, si.chosen);
      if (art && art.dataset.skin !== src) { art.dataset.skin = src; art.innerHTML = `<img class="gp-wcard__thumb" src="${src}" alt="">`; }
    }
    const info = SKIN_SRC && SKIN_SRC(this.value);
    const f = FAMILY_BY_TYPE[this.value];
    // la rangée n'est jamais masquée (hidden) : basculer l'affichage d'un enfant du fieldset avant la première mise en page
    // empêchait Chrome de dessiner la grille d'armes (conteneur de requêtes .gp-cq) ; vide, elle ne prend aucune place (CSS :empty)
    if (!info || !f) { this.skinRow.innerHTML = SKIN_SRC ? '<p class="gp-skins__how gp-skins__none">Pas de skin pour cette arme</p>' : ''; return; }
    this.skinRow.innerHTML = `<p class="gp-skins__h"><span>Skin ${f.name}</span><span class="gp-skins__pts">${info.points} pts</span></p>
      <div class="gp-skins__row">${info.skins.map((s, i) => `<button type="button" class="gp-skin${i === info.chosen ? ' is-on' : ''}${s.unlocked ? '' : ' is-locked'}" data-skin="${i}" ${s.unlocked ? '' : 'disabled'} aria-pressed="${i === info.chosen}" title="${s.unlocked ? s.name : `Encore ${s.need} points avec ${f.name}`}">
        <img src="${skinThumb(f.id, i)}" alt="" loading="lazy">
        <span class="gp-skin__l">${s.letter} · ${s.name}</span>
        <span class="gp-skin__s">${s.unlocked ? (i === info.chosen ? 'Équipé' : 'Débloqué') : `🔒 ${s.at} pts`}</span>
      </button>`).join('')}</div>
      <p class="gp-skins__how">${SKIN_HOW}</p>`;
  }

  set(v) {
    const n = wIndex(v);
    this.value = n;
    this.note.textContent=wInfo(n).tip;
    for (const i of this.inputs) i.checked = +i.value === n;
    this.renderSkins();
  }

  refresh(){
    const id=this.value;
    this.skins.replaceChildren();
    for(const input of this.inputs){
      const key=+input.value,n=skin(key);
      const img=input.closest('label').querySelector('img');
      if(img)img.src=thumb('w'+key+(n?'-'+n:''));
    }
    this.skins.hidden=!species[id];
    if(!species[id])return;
    const k=progress(id);
    this.skins.append(el('span',null,'Skins · '+k+' élim.'));
    limits.forEach((v,i)=>{
      const btn=el('button',null,'ABC'[i]+(v>k?' · '+v+' élim.':''));
      const preview=document.createElement('img');
      preview.alt='';
      preview.src=thumb('w'+id+(i?'-'+i:''));
      btn.prepend(preview);
      btn.type='button';btn.disabled=v>k;
      btn.title=v>k?'Obtiens '+v+' éliminations avec cette arme':'Équiper';
      btn.setAttribute('aria-pressed',String(skin(id)===i));
      btn.onclick=()=>{selectSkin(id,i);this.refresh()};
      this.skins.append(btn);
    });
  }
  get() { return this.value; }
}

/* ------------------------------------------------------------------------------------------ */
/* Options de partie : carte + difficulté des bots                                            */
/* ------------------------------------------------------------------------------------------ */

class OptionsForm {
  constructor({ compact = false, onChange = null } = {}) {
    const p = uid('o');
    this.p = p;
    this.onChange = onChange;
    this.value = { mapIndex: 0, difficulty: 0,rule:0 };
    this.root = tpl(`<div class="gp-opts${compact ? ' gp-opts--compact' : ''}">
  <fieldset class="gp-fieldset gp-rule">
    <legend class="gp-label">Mode 5v5</legend>
    <div class="gp-seg" data-ref="rules">
      ${RULES.map((label,i)=>`<label class="gp-seg__opt"><input class="gp-sr" type="radio" name="${p}-rule" value="${i}"><span>${label}</span></label>`).join('')}
    </div>
    <small data-ref="goal"></small>
  </fieldset>
  <fieldset class="gp-fieldset gp-maps">
    <legend class="gp-label">Carte</legend>
    <div class="gp-cq"><div class="gp-maps__grid" data-ref="maps"></div></div>
  </fieldset>
  <fieldset class="gp-fieldset gp-field">
    <legend class="gp-label">Difficulté des bots</legend>
    <div class="gp-seg" data-ref="diff">
      ${DIFF_LABELS.map((d, i) => `<label class="gp-seg__opt"><input class="gp-sr" type="radio" name="${p}-diff" value="${i}"><span>${d}</span></label>`).join('')}
    </div>
  </fieldset>
</div>`);
    this.r = refs(this.root);
    this.r.rules.addEventListener('change',e=>{this.set({rule:+e.target.value});this._changed()});
    this.r.diff.addEventListener('change', (e) => { this.value.difficulty = +e.target.value; this._changed(); });
    this.r.maps.addEventListener('change', (e) => { this.value.mapIndex = +e.target.value; this._changed(); });
    this.setMaps(DEFAULT_MAPS);
  }

  _changed() { if (this.onChange) this.onChange(this.get()); }

  setMaps(maps) {
    const box = this.r.maps;
    box.textContent = '';
    maps.forEach((m, i) => {
      const lab = el('label', 'gp-map');
      const inp = el('input', 'gp-sr');
      inp.type = 'radio';
      inp.name = this.p + '-map';
      inp.value = String(i);
      inp.disabled = !!this.disabled;
      lab.append(inp);
      lab.append(tpl(`<span class="gp-map__thumb">${mapThumb(mapKind(m, i))}<span class="gp-map__check">${icon('check')}</span></span>`));
      const txt = el('span', 'gp-map__txt');
      txt.append(el('span', 'gp-map__name', cleanName(m.name, 40)));
      if (m.blurb) txt.append(el('span', 'gp-map__blurb', String(m.blurb)));
      lab.append(txt);
      box.append(lab);
    });
    this.set(this.value);
  }

  set(v) {
    const n = { ...this.value, ...(v || {}) };
    n.difficulty = Math.max(0, Math.min(2, Math.round(n.difficulty ?? 1) || 0));
    n.mapIndex = Math.max(0, Math.round(n.mapIndex ?? 0) || 0);
    n.rule=n.rule??0;
    this.r.goal.textContent=GOALS[n.rule];
    for(const i of this.r.rules.querySelectorAll('input'))i.checked=+i.value===n.rule;
    this.value = n;
    for (const i of this.r.maps.querySelectorAll('input')) i.checked = +i.value === n.mapIndex;
    for (const i of this.r.diff.querySelectorAll('input')) i.checked = +i.value === n.difficulty;
  }

  get() { return { rule:this.value.rule,mapIndex: this.value.mapIndex, difficulty: this.value.difficulty }; }

  setDisabled(on) {
    this.disabled = !!on;
    for (const i of this.root.querySelectorAll('input')) i.disabled = !!on;
    this.root.classList.toggle('is-disabled', !!on);
  }
}

/* ------------------------------------------------------------------------------------------ */
/* HUD                                                                                        */
/* ------------------------------------------------------------------------------------------ */

const KF_HIT = [
  { opacity: 1, transform: 'scale(1.3)' },
  { opacity: 0, transform: 'scale(1)' },
];
const KF_HIT_KILL = [
  { opacity: 1, transform: 'scale(1.9)' },
  { opacity: 1, transform: 'scale(1.45)', offset: 0.35 },
  { opacity: 0, transform: 'scale(1.3)' },
];
const KF_DMG = [{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }];
const KF_VIG = [{ opacity: 1 }, { opacity: 0 }];
const KF_POP = [
  { opacity: 0, transform: 'translate(-50%, -8px) scale(.86)' },
  { opacity: 1, transform: 'translate(-50%, 0) scale(1.04)', offset: 0.6 },
  { opacity: 1, transform: 'translate(-50%, 0) scale(1)' },
];
const KF_POP_OUT = [
  { opacity: 1, transform: 'translate(-50%, 0) scale(1)' },
  { opacity: 0, transform: 'translate(-50%, -6px) scale(.96)' },
];
const KF_BIG = [
  { opacity: 0, transform: 'scale(1.6)' },
  { opacity: 1, transform: 'scale(.94)', offset: 0.55 },
  { opacity: 1, transform: 'scale(1)' },
];
const KF_FADE = [{ opacity: 1 }, { opacity: 0 }];
const KF_IN = [{ opacity: 0 }, { opacity: 1 }];
const KF_KF_IN = [
  { opacity: 0, transform: 'translateX(24px)' },
  { opacity: 1, transform: 'translateX(0)' },
];
const KF_PULSE = [
  { transform: 'scale(1)' },
  { transform: 'scale(1.2)', offset: 0.35 },
  { transform: 'scale(1)' },
];
const KF_FLIP = [
  { transform: 'scale(1)' },
  { transform: 'scale(1.35)', offset: 0.4 },
  { transform: 'scale(1)' },
];

const TOUCH_BTNS = [
  ['fire', 'fire', 'Tir'],
  ['swim', 'swim', 'Glisser'],
  ['jump', 'jump', 'Saut'],
  ['dash', 'play', 'Dash'],
  ['grapple', 'tentacle', 'Tentacule'],
];

const HUD_HTML = `<div class="gp-hud" data-weapon="squirt">
  <div class="gp-vig gp-vig--dmg" data-ref="vigDmg"></div>
  <div class="gp-vig gp-vig--low"></div>
  <div class="gp-vig gp-vig--protect"></div>
  <div class="gp-vig gp-vig--swim"></div>

  <div class="gp-tl">
    <div class="gp-fps" data-ref="fps">60 fps</div>
    <div class="gp-onl"><i class="gp-onl__dot"></i><span data-ref="onlineText">En ligne</span></div>
  </div>

  <div class="gp-top">
    <div class="gp-teams">
      <div class="gp-squad gp-squad--my" data-ref="squadMy" aria-label="Ton équipe">${('<span class="gp-mate">' + HEAD_SVG + '</span>').repeat(TEAM_SIZE)}</div>
      <div class="gp-timer" data-ref="timer" role="timer" aria-label="Temps restant">3:00</div>
      <div class="gp-squad gp-squad--en" data-ref="squadEn" aria-label="Équipe adverse">${('<span class="gp-mate">' + HEAD_SVG + '</span>').repeat(TEAM_SIZE)}</div>
    </div>
    <div class="gp-planets" data-ref="planets" aria-label="Score des équipes"></div>
  </div>

  <div class="gp-kf" data-ref="kf" aria-live="polite"></div>
  <div class="gp-toast" data-ref="toast" role="status"></div>
  <div class="gp-big" data-ref="big" aria-live="assertive"><div class="gp-big__t" data-ref="bigT"></div><div class="gp-big__s" data-ref="bigS"></div></div>

  <div class="gp-center">
    <div class="gp-dmg" data-ref="dmg">${'<svg class="gp-dmg__arc" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-46 -82.5A94.5 94.5 0 0 1 46 -82.5" /></svg>'.repeat(6)}</div>
    <svg class="gp-charge" viewBox="-30 -30 60 60" aria-hidden="true"><circle r="24" class="gp-charge__track"/><circle r="24" class="gp-charge__prog" data-ref="chargeProg" stroke-dasharray="${CHARGE_C.toFixed(2)}" stroke-dashoffset="${CHARGE_C.toFixed(2)}" transform="rotate(-90)"/></svg>
    <div class="gp-xh" data-ref="xh">
      <i class="gp-xh__l" style="--r:0deg"></i><i class="gp-xh__l" style="--r:90deg"></i><i class="gp-xh__l" style="--r:180deg"></i><i class="gp-xh__l" style="--r:270deg"></i>
      <i class="gp-xh__dot"></i><i class="gp-xh__fan"></i><i class="gp-xh__pin"></i>
    </div>
    <div class="gp-swim">${icon('swim')}</div>
    <div class="gp-hit" data-ref="hit"><i style="--r:45deg"></i><i style="--r:135deg"></i><i style="--r:225deg"></i><i style="--r:315deg"></i></div>
    <div class="gp-tank" data-ref="tank"><div class="gp-tank__glass"><i class="gp-tank__fill" data-ref="tankFill"></i></div>${icon('drop', 'gp-ic gp-tank__ic')}</div>
    <div class="gp-grap" data-ref="grap" data-state="none"><i></i></div>
    <div class="gp-aim" data-ref="aim"></div>
  </div>

  <div class="gp-vitals" data-ref="vitals" data-tier="0">
    <div class="gp-protect">${icon('bubble')}<span>Bulle de protection</span></div>
    <div class="gp-dash" data-ref="dash"><kbd>E</kbd><b data-ref="dashText">Dash</b><i data-ref="dashFill"></i></div>
    <div class="gp-hp">
      <div class="gp-hp__ic">${icon('plus')}</div>
      <div class="gp-hp__num" data-ref="hpNum">100</div>
      <div class="gp-hp__bar"><i class="gp-hp__ghost" data-ref="hpGhost"></i><i class="gp-hp__fill" data-ref="hpFill"></i></div>
    </div>
  </div>

  <div class="gp-kit">
    <div class="gp-pilot" data-ref="pilot"></div><div class="gp-wpn"><span class="gp-wpn__ic" data-ref="wpnIc">${icon('squirt')}</span><span data-ref="wpnName">Dauphins</span></div>
  </div>

  <ul class="gp-keys" data-ref="keys" aria-label="Rappel des commandes">
    <li><kbd>Clic</kbd>tirer</li><li><kbd>Espace</kbd>sauter ×2</li><li><kbd>Maj</kbd>nager</li><li><kbd>E</kbd>dash</li><li><kbd>Clic droit</kbd>grappin</li><li><kbd>Tab</kbd>scores</li><li><kbd>Échap</kbd>pause</li>
  </ul>

  <div class="gp-touch">
    <button type="button" tabindex="-1" class="gp-tb gp-tb--pause" data-ref="pauseBtn" aria-label="Pause">${icon('pause')}</button>
    <div class="gp-joy" aria-hidden="true"><i class="gp-joy__knob"></i></div>
    <div class="gp-tpad">
      ${TOUCH_BTNS.map(([n, ic, lab]) => `<button type="button" tabindex="-1" class="gp-tb gp-tb--${n}" data-touch="${n}" aria-label="${lab}">${icon(ic)}<span class="gp-tb__lab">${lab}</span></button>`).join('')}
    </div>
  </div>

  <div class="gp-sb" data-ref="sb" role="dialog" aria-label="Scores">
    <div class="gp-sb__head"><h3 class="gp-sb__title">${icon('planet')}<span data-ref="sbTitle">Scores</span></h3><span class="gp-sb__info" data-ref="sbInfo"></span></div>
    <div class="gp-sb__planets" data-ref="sbPlanets"></div>
    <div class="gp-sb__teams">
      <section class="gp-sb__team gp-sb__team--my"><h4 class="gp-sb__th"><i class="gp-swatch"></i>Ton équipe</h4>
        <table class="gp-table gp-table--sb"><thead><tr><th scope="col" class="gp-c-name">Joueur</th><th scope="col" class="gp-c-num" title="Bilan = éliminations moins morts">Bilan</th><th scope="col" class="gp-c-num">Élim.</th><th scope="col" class="gp-c-num">Morts</th><th scope="col" class="gp-c-ping">Ping</th></tr></thead><tbody data-ref="sbMy"></tbody></table>
      </section>
      <section class="gp-sb__team gp-sb__team--en"><h4 class="gp-sb__th"><i class="gp-swatch"></i>Équipe adverse</h4>
        <table class="gp-table gp-table--sb"><thead><tr><th scope="col" class="gp-c-name">Joueur</th><th scope="col" class="gp-c-num" title="Bilan = éliminations moins morts">Bilan</th><th scope="col" class="gp-c-num">Élim.</th><th scope="col" class="gp-c-num">Morts</th><th scope="col" class="gp-c-ping">Ping</th></tr></thead><tbody data-ref="sbEn"></tbody></table>
      </section>
    </div>
    <p class="gp-sb__note">Bilan = éliminations − morts</p>
  </div>

  <div class="gp-death" data-ref="death" role="status">
    <div class="gp-death__card">
      <div class="gp-death__splat">${icon('splat')}</div>
      <p class="gp-death__title" data-ref="dTitle">Éclaboussé !</p>
      <p class="gp-death__by"><span data-ref="dPre">par</span> <b data-ref="dKiller"></b> <span data-ref="dWeapon"></span></p>
      <div class="gp-death__respawn">
        <svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" class="gp-death__track"/><circle cx="36" cy="36" r="30" class="gp-death__prog" data-ref="dProg" stroke-dasharray="${DEATH_C.toFixed(2)}" stroke-dashoffset="${DEATH_C.toFixed(2)}" transform="rotate(-90 36 36)"/></svg>
        <span data-ref="dCount">4</span>
      </div>
      <p class="gp-death__hint" data-ref="dHint">Retour à la base dans 3 s</p>
    </div>
  </div>
</div>`;

class Hud {
  constructor(ui) {
    this.ui = ui;
    this.root = tpl(HUD_HTML);
    this.r = refs(this.root);
    this.c = Object.create(null); // cache des valeurs affichées
    this.arcs = Array.from(this.r.dmg.children);
    this.arcIdx = 0;
    this.headsMy = Array.from(this.r.squadMy.children).map((e) => ({ e, k: null, n: null }));
    this.headsEn = Array.from(this.r.squadEn.children).map((e) => ({ e, k: null, n: null }));
    this.planetEls = [];
    this.sbPlanetEls = [];
    this.sbRows = { my: [], en: [] };
    this.kfTimers = new Set();
    this.toastTimer = 0;
    this.bigTimer = 0;
    this.deathTotal = 4;
    this.deathOn = false;
    this.planetsRef = null;
    this._setTeamVars(DEFAULT_TEAM_COLORS, 1);
    this._bindTouch();
  }

  // Warm the browser's 2D compositor separately from the WebGL scene.
  // Never send synthetic hits, scores or timers to the live HUD.
  primeCombat(){
    if(this.primed)return;
    this.primed=true;
    const sample=new Hud(this.ui);
    const layer=sample.root;
    layer.inert=true;
    layer.setAttribute('aria-hidden','true');
    layer.style.cssText='opacity:.005;visibility:visible;transition:none;pointer-events:none;z-index:20';
    this.root.after(layer);
    sample.update({ink:.65,health:84,dashCd:1,weaponIndex:5,hero:0});
    sample.damageNumber(18);
    sample.hitmarker(false);
    sample.damage(.7);
    sample.killfeed({killer:'Volt',victim:'Atlas',weapon:'Requin',mine:true});
    const start=performance.now();
    const tick=now=>{
      if(now-start>900||!layer.isConnected){
        for(const timer of sample.kfTimers)clearTimeout(timer);
        layer.remove();
        return;
      }
      sample.update({ink:.6-(now-start)/2000,health:44,spread:.65,dashCd:.8,weaponIndex:5,hero:0,lowHealth:true,swimming:true});
      if(now-start>250&&!sample.c.hitKill)sample.hitmarker(true);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  get reduced() { return this.ui.reducedMotion; }

  _setTeamVars(tc, myTeam) {
    const c1 = safeColor(tc && tc[0], DEFAULT_TEAM_COLORS[0]);
    const c2 = safeColor(tc && tc[1], DEFAULT_TEAM_COLORS[1]);
    const mine = myTeam === 2 ? c2 : c1;
    const other = myTeam === 2 ? c1 : c2;
    const st = this.root.style;
    st.setProperty('--my', mine);
    st.setProperty('--en', other);
    this.myColor = mine;
    this.enColor = other;
  }

  /* ----------------------------- état par image ----------------------------- */
  update(s) {
    if (!s) return;
    const c = this.c;
    const r = this.r;
    const root = this.root;

    // Équipes et couleurs
    const myTeam = s.myTeam === 2 ? 2 : 1;
    const tc = s.teamColors;
    const tc0 = tc && tc[0];
    const tc1 = tc && tc[1];
    if (myTeam !== c.myTeam || tc0 !== c.tc0 || tc1 !== c.tc1) {
      c.myTeam = myTeam; c.tc0 = tc0; c.tc1 = tc1;
      this._setTeamVars(tc, myTeam);
    }
    this._squad(this.headsMy, myTeam === 2 ? s.team2 : s.team1);
    this._squad(this.headsEn, myTeam === 2 ? s.team1 : s.team2);

    if(s.pvp){
      const {rule,zone,score}=s.pvp;
      const a=Math.floor(score[myTeam-1]),b=Math.floor(score[2-myTeam]);
      const status=s.range?'Cibles · '+s.rangeHits:s.aboveZone?'Descends pour capturer':rule===0?('Survie · '+s.lives+(s.lives>1?' vies':' vie')):rule===1?'Éliminations / 100':
        (zone===3?'Contestée':!zone?'Centre libre':zone===myTeam?'Sous contrôle':'Zone adverse')+' / 100 s';
      if(c.status!==status||c.aPct!==a||c.bPct!==b){
        c.status=status;c.aPct=a;c.bPct=b;
        r.planets.innerHTML='<b>'+a+'</b><strong>'+status+'</strong><b>'+b+'</b>';
      }
    }

    const dash=Math.ceil((s.dashCd||0)*10);
    if(c.dash!==dash){
      c.dash=dash;
      r.dashText.textContent=dash?(dash/10).toFixed(1)+' s':'Dash';
      r.dashFill.style.transform='scaleX('+(1-dash/(10*(s.dashMax||2.4)))+')';
      r.dash.classList.toggle('charging',dash>0);
    }
    // Vie
    const maxH = s.maxHealth > 0 ? s.maxHealth : 100;
    const health = s.health > 0 ? s.health : 0;
    const hp = Math.ceil(health);
    if (hp !== c.hp) { c.hp = hp; r.hpNum.textContent = hp; }
    const hf = Math.round(clamp01(health / maxH) * 500) / 500;
    if (hf !== c.hf) {
      c.hf = hf;
      const t = 'scaleX(' + hf + ')';
      r.hpFill.style.transform = t;
      r.hpGhost.style.transform = t;
      const tier = hf <= 0.3 ? 2 : hf <= 0.6 ? 1 : 0;
      if (tier !== c.tier) { c.tier = tier; r.vitals.dataset.tier = tier; }
    }
    this._flag('low', !!s.lowHealth, 'is-low');
    this._flag('prot', !!s.protect, 'is-protect');

    // Réservoir d'encre
    const ink = clamp01(s.ink ?? 1);
    const inkQ = Math.round(ink * 300) / 300;
    if (inkQ !== c.ink) { c.ink = inkQ; r.tankFill.style.transform = 'scaleY(' + inkQ + ')'; }
    this._flag('inkLow', !!s.inkLow, 'is-inklow');
    // Arme + états
    if(s.hero!==undefined && c.hero!==s.hero){
      c.hero=s.hero;
      r.pilot.innerHTML='<img alt="" src="'+thumb('hero'+s.hero)+'">'+CREW[s.hero][0]+' · '+CREW[s.hero][2];
    }
    const wi = wIndex(s.weaponIndex | 0);
    if (wi !== c.wi || c.skin!==skin(wi)) {
      c.skin=skin(wi);
      c.wi = wi;
      const w = wInfo(wi);
      root.dataset.weapon = w.id;
      r.wpnIc.innerHTML = weaponArt(w.id);
    }
    const wn = s.weaponName || wInfo(wi).name;
    if (wn !== c.wn) { c.wn = wn; r.wpnName.textContent = wn; }
    this._flag('swim', !!s.swimming, 'is-swimming');
    this._flag('roll', !!s.rolling, 'is-rolling');
    const ch = s.charge == null ? -1 : Math.round(clamp01(s.charge) * 100) / 100;
    if (ch !== c.ch) {
      c.ch = ch;
      if (ch < 0) root.classList.remove('is-charging');
      else {
        root.classList.add('is-charging');
        r.chargeProg.style.strokeDashoffset = (CHARGE_C * (1 - ch)).toFixed(1);
      }
      const full = ch >= 1;
      if (full !== c.chFull) { c.chFull = full; root.classList.toggle('is-charged', full); }
    }

    // Chrono
    const t = Math.max(0, Math.ceil(s.timeLeft ?? 0));
    if (t !== c.t || c.rule!==s.pvp?.rule || c.range!==s.range) {
      c.range=s.range;
      c.rule=s.pvp?.rule;
      c.t = t;
      r.timer.textContent = s.range?'Stand de tir':s.pvp?RULES[s.pvp.rule]:fmtClock(t);
      this._flag('urgent', !s.pvp && t <= 30, 'is-urgent');
    }

    // Réticule
    const spr = Math.round(clamp01(s.spread || 0) * 100);
    if (spr !== c.spr) { c.spr = spr; r.xh.style.setProperty('--spread', spr / 100); }
    const g = s.grapple || 'none';
    if (g !== c.g) { c.g = g; r.grap.dataset.state = g; }
    const an = s.aimName ? String(s.aimName) : null;
    if (an !== c.an) {
      c.an = an;
      if (an) r.aim.textContent = cleanName(an, 18);
      r.aim.classList.toggle('is-on', !!an);
    }
    if (an && s.aimColor !== c.ac) { c.ac = s.aimColor; r.aim.style.color = safeColor(s.aimColor, '#f4f1ff'); }

    // FPS (rafraîchi 4 fois par seconde au plus)
    const fps = s.fps == null ? null : Math.round(s.fps);
    this._flag('fpsOn', fps !== null, 'has-fps');
    if (fps !== null && fps !== c.fps) {
      const now = performance.now();
      if (!(now - (c.fpsT || 0) < 250)) { c.fpsT = now; c.fps = fps; r.fps.textContent = fps + ' fps' + (s.gpu?' · '+s.gpu:''); }
    }

    // En ligne
    const on = !!s.online;
    this._flag('on', on, 'is-online');
    const np = s.players | 0;
    if (on && np !== c.np) { c.np = np; r.onlineText.textContent = 'En ligne · ' + np + (np > 1 ? ' joueurs' : ' joueur'); }
  }

  _flag(key, v, cls) {
    if (v === this.c[key]) return;
    this.c[key] = v;
    this.root.classList.toggle(cls, v);
  }

  _squad(heads, arr) {
    for (let i = 0; i < heads.length; i++) {
      const h = heads[i];
      const m = arr && arr[i];
      const k = m ? (m.alive === false ? 0 : 1) + (m.specialReady ? 2 : 0) + (m.isMe ? 4 : 0) : -1;
      if (k !== h.k) {
        h.k = k;
        const cl = h.e.classList;
        cl.toggle('is-empty', k < 0);
        cl.toggle('is-dead', k >= 0 && !(k & 1));
        cl.toggle('is-ready', k >= 0 && !!(k & 2));
        cl.toggle('is-me', k >= 0 && !!(k & 4));
      }
      const n = m ? m.name : null;
      if (n !== h.n) { h.n = n; h.e.title = n ? cleanName(n, 18) : ''; }
    }
  }

  /** Camemberts de planètes : ma part à gauche depuis midi, l'adversaire à droite. */
  _pies(pool, box, planets, myTeam, cls) {
    if (pool.length !== planets.length) {
      while (pool.length < planets.length) {
        const e = el('span', cls);
        e.append(el('i', cls + '__core'));
        box.append(e);
        pool.push({ e, a: -1, b: -1, lead: null });
      }
      while (pool.length > planets.length) pool.pop().e.remove();
    }
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i] || {};
      const q = pool[i];
      const a = Math.round(clamp01(myTeam === 2 ? p.t2 : p.t1) * 200) / 200;
      const b = Math.round(clamp01(myTeam === 2 ? p.t1 : p.t2) * 200) / 200;
      if (a !== q.a) { q.a = a; q.e.style.setProperty('--a', a); }
      if (b !== q.b) { q.b = b; q.e.style.setProperty('--b', b); }
      const lead = a > b + 0.001 ? 'my' : b > a + 0.001 ? 'en' : '';
      if (lead !== q.lead) {
        const prev = q.lead;
        q.lead = lead;
        q.e.dataset.lead = lead;
        if (prev !== null && lead && !this.reduced) q.e.animate(KF_FLIP, { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
      }
      if (q.txt) {
        const ta = Math.round(a * 100) + '\u202f%';
        const tb = Math.round(b * 100) + '\u202f%';
        if (ta !== q.ta) { q.ta = ta; q.txt[0].textContent = ta; }
        if (tb !== q.tb) { q.tb = tb; q.txt[1].textContent = tb; }
      }
    }
  }

  /* ----------------------------- événements ----------------------------- */
  damageNumber(value) {
    const n=document.createElement('strong');
    n.className='gp-dmg-num';
    n.textContent=Math.round(value);
    this.r.xh.parentNode.append(n);
    setTimeout(()=>n.remove(),540);
  }

  hitmarker(kill) {
    const h = this.r.hit;
    const k = !!kill;
    if (k !== this.c.hitKill) { this.c.hitKill = k; h.classList.toggle('is-kill', k); }
    if (this.hitAnim) this.hitAnim.cancel();
    this.hitAnim = h.animate(k ? KF_HIT_KILL : KF_HIT, { duration: k ? 460 : 190, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }

  damage(angle) {
    const a = this.arcs[this.arcIdx];
    this.arcIdx = (this.arcIdx + 1) % this.arcs.length;
    a.style.transform = 'rotate(' + (+angle || 0).toFixed(3) + 'rad)';
    if (a._anim) a._anim.cancel();
    a._anim = a.animate(KF_DMG, { duration: 1000, easing: 'ease-out' });
    if (this.vigAnim) this.vigAnim.cancel();
    this.vigAnim = this.r.vigDmg.animate(KF_VIG, { duration: 700, easing: 'ease-out' });
  }

  killfeed(e) {
    if (!e) return;
    const box = this.r.kf;
    const row = el('div', 'gp-kf__row' + (e.mine ? ' is-mine' : ''));
    const name = (n, col) => {
      const s = el('span', 'gp-kf__name', cleanName(n, 18));
      s.style.color = safeColor(col, '#f4f1ff');
      return s;
    };
    const kind = weaponKind(e.weapon);
    const weaponNode = () => {
      if (kind) {
        const wrap = tpl(`<span class="gp-kf__w">${icon(kind)}</span>`);
        wrap.title = cleanName(e.weapon, 40);
        return wrap;
      }
      return el('span', 'gp-kf__w gp-kf__w--txt', cleanName(e.weapon, 24) || '·');
    };
    if (e.killer == null || e.killer === '') {
      row.append(tpl(`<span class="gp-kf__w">${icon('swirl')}</span>`), name(e.victim, e.victimColor), el('span', 'gp-kf__verb', 'a été aspiré'));
    } else if (e.killer === e.victim) {
      row.append(weaponNode(), name(e.victim, e.victimColor), el('span', 'gp-kf__verb', 's’est éclaboussé'));
    } else {
      row.append(name(e.killer, e.killerColor), weaponNode(), name(e.victim, e.victimColor));
    }
    box.prepend(row);
    while (box.children.length > 5) box.lastElementChild.remove();
    if (!this.reduced) row.animate(KF_KF_IN, { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' });
    const t = setTimeout(() => {
      this.kfTimers.delete(t);
      if (!row.isConnected) return;
      const a = row.animate(KF_FADE, { duration: 400, fill: 'forwards' });
      a.onfinish = () => row.remove();
    }, 5000);
    this.kfTimers.add(t);
  }

  toast(text, ms = 2200) {
    const t = this.r.toast;
    clearTimeout(this.toastTimer);
    t.textContent = String(text ?? '');
    t.classList.add('is-on');
    if (this.toastAnim) this.toastAnim.cancel();
    this.toastAnim = t.animate(this.reduced ? KF_IN : KF_POP, { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1.2)' });
    this.toastTimer = setTimeout(() => {
      const a = t.animate(this.reduced ? KF_FADE : KF_POP_OUT, { duration: 260, easing: 'ease-in' });
      this.toastAnim = a;
      a.onfinish = () => t.classList.remove('is-on');
    }, Math.max(400, ms));
  }

  bigMessage(text, sub, ms = 1100) {
    const b = this.r.big;
    clearTimeout(this.bigTimer);
    this.r.bigT.textContent = String(text ?? '');
    this.r.bigS.textContent = sub ? String(sub) : '';
    b.classList.toggle('has-sub', !!sub);
    b.classList.add('is-on');
    if (this.bigOut) { this.bigOut.cancel(); this.bigOut = null; }
    if (this.bigAnim) this.bigAnim.cancel();
    this.bigAnim = this.r.bigT.animate(this.reduced ? KF_IN : KF_BIG, { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1.3)' });
    this.bigTimer = setTimeout(() => {
      const a = b.animate(KF_FADE, { duration: 280, easing: 'ease-in' });
      this.bigOut = a;
      a.onfinish = () => { b.classList.remove('is-on'); this.bigOut = null; };
    }, Math.max(300, ms ?? 1100));
  }

  /** Rappel des commandes, visible quelques secondes au début d'un match (masqué en tactile par le CSS). */
  keysHint(ms = 8000) {
    clearTimeout(this.keysTimer);
    this.r.keys.classList.toggle('is-on', ms > 0);
    if (ms > 0) this.keysTimer = setTimeout(() => this.r.keys.classList.remove('is-on'), ms);
  }

  scoreboard(show, rows) {
    const on = !!show;
    if (on !== this.c.sbOn) { this.c.sbOn = on; this.r.sb.classList.toggle('is-on', on); }
    if (!on) return;
    const mode = RULES[this.c.rule];
    const title = mode ? 'Scores · ' + mode : 'Scores';
    if (title !== this.c.sbTitle) { this.c.sbTitle = title; this.r.sbTitle.textContent = title; }
    const info = this.c.t != null ? fmtClock(this.c.t) + ' restantes' : '';
    if (info !== this.c.sbInfo) { this.c.sbInfo = info; this.r.sbInfo.textContent = info; }
    if (this.planetsRef) this._sbPies(this.planetsRef);
    if (!Array.isArray(rows)) return;
    const myTeam = this.c.myTeam || 1;
    const byPaint = (a, b) => b.kills-a.kills || a.deaths-b.deaths;
    this._sbTable(this.sbRows.my, this.r.sbMy, rows.filter((x) => (x.team === 2 ? 2 : 1) === myTeam).sort(byPaint));
    this._sbTable(this.sbRows.en, this.r.sbEn, rows.filter((x) => (x.team === 2 ? 2 : 1) !== myTeam).sort(byPaint));
  }

  _sbPies(planets) {
    const pool = this.sbPlanetEls;
    if (pool.length !== planets.length) {
      while (pool.length < planets.length) {
        const wrap = el('div', 'gp-sbp');
        const pie = el('span', 'gp-pl gp-pl--lg');
        pie.append(el('i', 'gp-pl__core'));
        const lab = el('div', 'gp-sbp__lab');
        const a = el('span', 'gp-sbp__a');
        const b = el('span', 'gp-sbp__b');
        lab.append(a, b);
        wrap.append(pie, lab);
        this.r.sbPlanets.append(wrap);
        pool.push({ e: pie, wrap, a: -1, b: -1, lead: null, txt: [a, b] });
      }
      while (pool.length > planets.length) pool.pop().wrap.remove();
    }
    this._pies(pool, null, planets, this.c.myTeam || 1, 'gp-pl');
  }

  _sbTable(pool, body, rows) {
    while (pool.length < rows.length) {
      const tr = tpl('<table><tbody><tr><td class="gp-c-name"><span class="gp-dotc"></span><span class="gp-wi"></span><span class="gp-nm"></span><span class="gp-tag"></span></td><td class="gp-c-num"></td><td class="gp-c-num"></td><td class="gp-c-num"></td><td class="gp-c-ping"></td></tr></tbody></table>').querySelector('tr');
      const cells = tr.children;
      const n = cells[0].children;
      tr._r = { dot: n[0], wi: n[1], name: n[2], tag: n[3], paint: cells[1], kills: cells[2], deaths: cells[3], ping: cells[4], c: {} };
      body.append(tr);
      pool.push(tr);
    }
    for (let i = 0; i < pool.length; i++) {
      const tr = pool[i];
      const row = rows[i];
      if (!row) { if (!tr.hidden) tr.hidden = true; continue; }
      if (tr.hidden) tr.hidden = false;
      const x = tr._r;
      const cc = x.c;
      const nm = cleanName(row.name, 18);
      if (cc.name !== nm) { cc.name = nm; x.name.textContent = nm; }
      const col = safeColor(row.color);
      if (cc.col !== col) { cc.col = col; x.dot.style.background = col; }
      const wk = weaponKind(row.weapon ?? row.weaponName);
      if (cc.wk !== wk) { cc.wk = wk; x.wi.innerHTML = wk ? icon(wk) : ''; }
      const me = !!row.isMe;
      if (cc.me !== me) { cc.me = me; tr.classList.toggle('is-me', me); x.tag.textContent = me ? 'toi' : ''; }
      const pt = String(row.kills-row.deaths);
      if (cc.pt !== pt) { cc.pt = pt; x.paint.textContent = pt; }
      const k = row.kills | 0;
      if (cc.k !== k) { cc.k = k; x.kills.textContent = k; }
      const d = row.deaths | 0;
      if (cc.d !== d) { cc.d = d; x.deaths.textContent = d; }
      const ping = row.isBot ? 'bot' : row.ping == null ? '—' : Math.round(row.ping) + ' ms';
      if (cc.ping !== ping) { cc.ping = ping; x.ping.textContent = ping; x.ping.classList.toggle('is-bot', !!row.isBot); }
    }
  }

  death(info) {
    const r = this.r;
    if (!info) {
      if (this.deathOn) {
        this.deathOn = false;
        r.death.classList.remove('is-on');
        this.root.classList.remove('is-dead');
        this.c.dKey = null; this.c.dSec = null; this.c.dP = null;
      }
      return;
    }
    if (!this.deathOn) {
      this.deathOn = true;
      this.deathTotal = 0;
      r.death.classList.add('is-on');
      this.root.classList.add('is-dead');
    }
    const key = (info.killerName ?? '') + '|' + (info.weaponName ?? '') + '|' + (info.killerColor ?? '');
    if (key !== this.c.dKey) {
      this.c.dKey = key;
      if (info.killerName) {
        r.dTitle.textContent = 'Éclaboussé !';
        r.dPre.textContent = 'par';
        r.dKiller.textContent = cleanName(info.killerName, 18);
        r.dKiller.style.color = safeColor(info.killerColor, '#ff6b55');
        r.dWeapon.textContent = withWeapon(info.weaponName);
      } else {
        r.dTitle.textContent = 'Aspiré !';
        r.dPre.textContent = info.weaponName ? 'par le' : 'Le vide ne pardonne pas.';
        r.dKiller.textContent = '';
        r.dWeapon.textContent = info.weaponName ? cleanName(info.weaponName, 30) : '';
      }
    }
    const left = Math.max(0, +info.respawnIn || 0);
    if (left > this.deathTotal) this.deathTotal = left;
    const sec = Math.ceil(left);
    if (sec !== this.c.dSec) {
      this.c.dSec = sec;
      r.dCount.textContent = sec > 0 ? sec : '';
      r.dHint.textContent = info.eliminated?'Éliminé · Vue équipe':sec > 0 ? 'Retour à la base dans ' + sec + ' s' : 'Plongeon !';
    }
    const p = this.deathTotal > 0 ? 1 - left / this.deathTotal : 1;
    const q = Math.round(p * 100);
    if (q !== this.c.dP) { this.c.dP = q; r.dProg.style.strokeDashoffset = (DEATH_C * (1 - q / 100)).toFixed(1); }
  }

  /** Vide les éléments éphémères (début / fin de partie). */
  reset() {
    for (const t of this.kfTimers) clearTimeout(t);
    this.kfTimers.clear();
    this.r.kf.textContent = '';
    clearTimeout(this.toastTimer);
    clearTimeout(this.bigTimer);
    this.r.toast.classList.remove('is-on');
    this.r.big.classList.remove('is-on');
    this.keysHint(0);
    this.scoreboard(false);
    this.death(null);
    this._releaseTouch();
  }

  /* ----------------------------- tactile ----------------------------- */
  _bindTouch() {
    this.r.pauseBtn.addEventListener('click', () => this.ui._pause());
    this.r.pauseBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    this.touchBtns = Array.from(this.root.querySelectorAll('[data-touch]'));
    for (const b of this.touchBtns) {
      const name = b.dataset.touch;
      b._down = false;
      const down = (e) => {
        e.preventDefault();
        try { b.setPointerCapture(e.pointerId); } catch { /* rien */ }
        if (b._down) return;
        b._down = true;
        b.classList.add('is-down');
        this.ui._emit('onTouch', name, true);
      };
      const up = () => {
        if (!b._down) return;
        b._down = false;
        b.classList.remove('is-down');
        this.ui._emit('onTouch', name, false);
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      b._up = up;
    }
  }

  _releaseTouch() {
    if (this.touchBtns) for (const b of this.touchBtns) b._up();
  }
}

/* ------------------------------------------------------------------------------------------ */
/* UI                                                                                         */
/* ------------------------------------------------------------------------------------------ */

export class UI {
  constructor(root, handlers = {}) {
    this.root = root;
    this.h = handlers || {};
    this.maps = DEFAULT_MAPS.slice();
    this.settings = { ...DEFAULT_SETTINGS };
    this.screen = null;
    this.backTarget = 'title';
    this.inGame = false;
    this.touchMode = false;
    this.lobbyState = null;
    this.onlineStatus = 'checking';
    this.weapon = 5;this.hero=0;
    this.resultAnims = [];
    this.keyLabels = { KeyQ: 'Q', KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyE: 'E', KeyF: 'F' };
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reducedMotion = !!(mq && mq.matches);
    if (mq && mq.addEventListener) mq.addEventListener('change', (e) => { this.reducedMotion = e.matches; });

    root.classList.add('gpui');
    root.dataset.screen = 'none';

    this.hud = new Hud(this);
    root.append(this.hud.root);
    this._buildLockHint();

    this.screens = {};
    this._buildLoading();
    this._buildTitle();
    this._buildSolo();
    this._buildOnline();
    this._buildLobby();
    this._buildSettings();
    this._buildControls();
    this._buildPause();
    this._buildResults();

    this._bindGlobal();
    this._fillSettings();
    this.setOnline({ status: 'checking' });
    this._detectLayout();
    this.showScreen('loading');
  }

  /** Écran affiché ('none' en jeu). */
  get currentScreen() { return this.screen; }

  /* ----------------------------- plomberie ----------------------------- */
  /** Branche la progression des skins (lecture) et rafraîchit les sélecteurs. */
  setSkins(src) {
    SKIN_SRC = src;
    SKIN_PICK = (t, s) => { const f = this.h.onSelectSkin; return typeof f === 'function' ? !!f(t, s) : false; };
    for (const p of PICKERS) p.renderSkins();
  }

  _emit(name, ...args) {
    const f = this.h[name];
    if (typeof f !== 'function') return false;
    try { f(...args); } catch (err) { console.error('[UI] handler ' + name, err); }
    return true;
  }

  _sound(name) {
    const now = performance.now();
    if (name === 'uiHover') {
      if (now - (this._lastHover || 0) < 45) return;
      this._lastHover = now;
    }
    this._emit('onUiSound', name);
  }

  _lock() { this._emit('onRequestPointerLock'); }

  /** Bouton pause tactile : gestionnaire onPause du jeu s'il existe, sinon le même chemin que la touche Échap. */
  _pause() {
    if (!this.inGame || this.screen !== 'none') return;
    if (this._emit('onPause')) return;
    for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true }));
  }

  _screenEl(name, label, extraCls = '') {
    const s = el('section', 'gp-screen gp-screen--' + name + (extraCls ? ' ' + extraCls : ''));
    s.dataset.screen = name;
    s.setAttribute('aria-label', label);
    s.inert = true;
    this.screens[name] = s;
    this.root.append(s);
    return s;
  }

  _head(title, sub, backLabel = 'Retour') {
    return `<header class="gp-head">
  <button type="button" class="gp-back" data-ref="back" data-sound="back" aria-label="${backLabel}" title="${backLabel} (Échap)">${icon('back')}</button>
  <div class="gp-head__txt"><h2 class="gp-h2">${title}</h2>${sub ? `<p class="gp-sub" data-ref="sub">${sub}</p>` : ''}</div>
</header>`;
  }

  _bindGlobal() {
    const root = this.root;
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const t = e.target.closest && e.target.closest('button, .gp-map, .gp-wcard, .gp-seg__opt, .gp-switch');
      if (!t || t === this._hoverEl || t.disabled || t.closest('.gp-touch') || t.closest('[inert]')) return;
      if (t.querySelector && t.querySelector('input:disabled')) return;
      this._hoverEl = t;
      this._sound('uiHover');
    });
    root.addEventListener('pointerout', (e) => {
      if (this._hoverEl && !this._hoverEl.contains(e.relatedTarget)) this._hoverEl = null;
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('button');
      if (!b || b.disabled || b.closest('.gp-touch')) return;
      this._sound(b.dataset.sound === 'back' ? 'uiBack' : 'uiClick');
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches && t.matches('input[type=radio], input[type=checkbox]')) this._sound('uiClick');
    });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      const s = this.screen;
      if (!s || s === 'none' || s === 'loading' || s === 'title') return;
      e.preventDefault();
      this._sound('uiBack');
      this._back();
    });
  }

  _back() {
    switch (this.screen) {
      case 'solo':
      case 'online':
        this.showScreen('title');
        break;
      case 'settings':
      case 'controls':
        this.showScreen(this.backTarget || 'title');
        break;
      case 'lobby':
        if (!this._emit('onLeaveRoom')) this.showScreen('online');
        break;
      case 'pause':
        if (!this._emit('onResume')) this.showScreen('none');
        break;
      case 'results':
        if (!this._emit('onBackToMenu')) this.showScreen('title');
        break;
      default:
        break;
    }
  }

  async _detectLayout() {
    try {
      const kb = navigator.keyboard;
      if (!kb || !kb.getLayoutMap) return;
      const map = await kb.getLayoutMap();
      for (const code of Object.keys(this.keyLabels)) {
        const v = map.get(code);
        if (v && /^[a-z]$/i.test(v)) this.keyLabels[code] = v.toUpperCase();
      }
      this._renderKeyboardRows();
    } catch { /* API absente ou refusée : on garde les libellés par défaut */ }
  }

  /* ----------------------------- écrans ----------------------------- */
  showScreen(name) {
    if (name !== 'none' && !this.screens[name]) return;
    const prev = this.screen;
    if (name === prev) return;
    if ((name === 'settings' || name === 'controls') && prev !== 'settings' && prev !== 'controls') {
      this.backTarget = prev && prev !== 'none' && prev !== 'loading' ? prev : this.inGame ? 'pause' : 'title';
    }
    this.screen = name;
    if(name==='solo')this.soloWeapon?.refresh();
    if(name==='online')this.onlineWeapon?.refresh();
    if(name==='lobby')this.lobbyWeapon?.refresh();
    this.root.dataset.screen = name;
    for (const key of SCREENS) {
      const s = this.screens[key];
      const on = key === name;
      s.classList.toggle('is-active', on);
      s.inert = !on;
      if (on) { s.scrollTop = 0; const body = s.querySelector('.gp-panel__body'); if (body) body.scrollTop = 0; }
    }
    if (name !== 'online' && name !== 'lobby') this._clearBusy();
    if (prev === 'results' && name !== 'results') this._stopResultAnims();
    const ae = document.activeElement;
    if (name === 'none') {
      if (ae && this.root.contains(ae)) ae.blur();
    } else {
      const target = this.screens[name].querySelector('[data-autofocus]:not([disabled]):not([hidden])');
      if (target) requestAnimationFrame(() => { if (this.screen === name) target.focus({ preventScroll: true }); });
      else if (ae && this.root.contains(ae)) ae.blur();
    }
    if (name === 'controls' && this.touchMode && !this._ctrlTabChosen) this._selectTab(2, false);
    if (name === 'none' && prev !== 'pause' && prev !== 'settings' && prev !== 'controls') this.hud.keysHint();
    this._emit('onScreenChange', name, prev);
  }

  setInGame(on) {
    on = !!on;
    if (on === this.inGame) return;
    this.inGame = on;
    this.root.classList.toggle('is-ingame', on);
    this.hud.reset();
    if (!on) this.setPointerHint(false);
  }

  setLoading(p, text) {
    const v = clamp01(p);
    this.loadR.fill.style.transform = 'scaleX(' + v.toFixed(3) + ')';
    this.loadR.bar.setAttribute('aria-valuenow', Math.round(v * 100));
    if (text != null) this.loadR.text.textContent = String(text);
  }

  setMaps(maps) {
    if (!Array.isArray(maps) || !maps.length) return;
    this.maps = maps.map((m) => ({ id: m.id, name: m.name, blurb: m.blurb }));
    this.soloOpts.setMaps(this.maps);
    this.onlineOpts.setMaps(this.maps);
    this.lobbyOpts.setMaps(this.maps);
    if (this.lobbyState) this._renderLobbyRead();
  }

  setPointerHint(on) {
    this.root.classList.toggle('has-lockhint', !!on);
    this.lockHint.inert = !on;
  }

  setTouchMode(on) {
    on = !!on;
    if (on === this.touchMode) return;
    this.touchMode = on;
    this.root.classList.toggle('is-touch', on);
    if (!on) this.hud._releaseTouch();
  }

  _crew(parent){
    const box=el('div','gp-crew');
    box.innerHTML='<div class="gp-label">Ton poulpe</div><div class="gp-lineup">'+CREW.map(([name,color],i)=>
      '<button type="button" style="--accent:'+color+'" data-diver="'+i+'"><img alt="" src="'+thumb('hero'+i)+'">'+name+'</button>'
    ).join('')+'</div><p></p>';
    parent.prepend(box);
    this.crews??=[];
    this.crews.push(box);
    const select=id=>{
      this.hero=id;
      for(const row of this.crews){
        for(const b of row.querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.dataset.diver===id));
        row.querySelector('p').textContent=CREW[id][2]+' · '+CREW[id][3];
      }
    };
    box.addEventListener('click',e=>{const b=e.target.closest('button');if(b)select(+b.dataset.diver);});
    select(this.hero);
  }

  _setWeapon(w, except) {
    this.weapon = wIndex(w);
    for (const p of [this.soloWeapon, this.onlineWeapon, this.lobbyWeapon]) if (p && p !== except) p.set(this.weapon);
  }

  /* ----------------------------- chargement ----------------------------- */
  _buildLoading() {
    const s = this._screenEl('loading', 'Chargement', 'gp-screen--bg');
    s.append(tpl(`<div class="gp-loading">
  <div class="gp-loading__octo" style="--c:#ff6b55">${octoSVG('gp-octo--bob')}</div>
  <div class="gp-wordmark" aria-hidden="true"><span class="gp-logo__a">GRAVI</span><span class="gp-logo__b">POULPE</span></div>
  <div class="gp-progress" data-ref="bar" role="progressbar" aria-label="Chargement" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-ref="fill"></i></div>
  <p class="gp-loading__text" data-ref="text">On remplit l'océan…</p>
</div>`));
    this.loadR = refs(s);
    this.setLoading(0);
  }

  /* ----------------------------- titre ----------------------------- */
  _buildTitle() {
    const s = this._screenEl('title', 'Menu principal');
    const letters = (w, start) => Array.from(w).map((ch, i) => `<span style="--i:${start + i}">${ch}</span>`).join('');
    s.append(tpl(`<div class="gp-title">
  <div class="gp-title__scrim" aria-hidden="true"></div>
  <div class="gp-title__col">
    <div class="gp-logo">
      <div class="gp-logo__octo" style="--c:#ff6b55">${octoSVG('gp-octo--logo')}</div>
      <h1 class="gp-logo__h" aria-label="GRAVIPOULPE"><span class="gp-logo__a" aria-hidden="true">${letters('GRAVI', 0)}</span><span class="gp-logo__b" aria-hidden="true">${letters('POULPE', 5)}</span></h1>
    </div>
    <p class="gp-tagline">Arènes abyssales <i aria-hidden="true"></i> 5 contre 5</p>
    <nav class="gp-title__menu" aria-label="Menu principal">
      <button type="button" class="gp-btn gp-btn--primary gp-btn--xl" data-ref="solo" data-autofocus><span class="gp-btn__ic">${icon('play')}</span><span>Jouer contre des bots</span></button>
      <button type="button" class="gp-btn gp-btn--cyan gp-btn--lg" data-ref="online"><span class="gp-btn__ic">${icon('online')}</span><span>Multijoueur en ligne</span></button>
      <div class="gp-title__row">
        <button type="button" class="gp-btn" data-ref="settings">${icon('sliders')}<span>Réglages</span></button>
        <button type="button" class="gp-btn" data-ref="controls">${icon('pad')}<span>Commandes</span></button>
      </div>
    </nav>
  </div>
</div>`));
    const r = refs(s);
    r.solo.addEventListener('click', () => this.showScreen('solo'));
    r.online.addEventListener('click', () => this.showScreen('online'));
    r.settings.addEventListener('click', () => this.showScreen('settings'));
    r.controls.addEventListener('click', () => this.showScreen('controls'));
  }

  /* ----------------------------- nom ----------------------------- */
  _nameField(id) {
    return `<div class="gp-field gp-field--name">
  <label class="gp-label" for="${id}">Ton nom</label>
  <div class="gp-input-wrap"><input id="${id}" class="gp-input" data-ref="name" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" spellcheck="false" placeholder="${DEFAULT_NAME}"><span class="gp-input__count" data-ref="nameCount" aria-hidden="true">0/${NAME_MAX}</span></div>
</div>`;
  }

  _bindName(input, counter) {
    const upd = () => { counter.textContent = input.value.length + '/' + NAME_MAX; };
    input.addEventListener('input', () => {
      if (input.value.length > NAME_MAX) input.value = input.value.slice(0, NAME_MAX);
      upd();
    });
    input.addEventListener('change', () => {
      const n = cleanName(input.value, NAME_MAX);
      if (n === this.settings.name) return;
      this.settings.name = n;
      this._syncNames(input);
      this._emit('onSettings', { ...this.settings });
    });
    input._upd = upd;
    upd();
  }

  _syncNames(except) {
    for (const i of [this.soloR && this.soloR.name, this.onlineR && this.onlineR.name]) {
      if (i && i !== except) { i.value = this.settings.name || ''; if (i._upd) i._upd(); }
    }
  }

  _readName(input) {
    const typed = cleanName(input.value, NAME_MAX);
    if (typed && typed !== this.settings.name) {
      this.settings.name = typed;
      this._syncNames(input);
      this._emit('onSettings', { ...this.settings });
    }
    return typed || DEFAULT_NAME;
  }

  /* ----------------------------- solo ----------------------------- */
  _buildSolo() {
    const s = this._screenEl('solo', 'Jouer contre des bots', 'gp-screen--dim');
    const nid = uid('name');
    s.append(tpl(`<div class="gp-sheet">
<form class="gp-panel" data-ref="form" novalidate autocomplete="off">
  ${this._head('Prépare ton équipe', '5 contre 5 · Choisis ton mode, ton arme et ton poulpe.')}
  <div class="gp-panel__body gp-split" data-ref="body">
    <div class="gp-split__col">
      ${this._nameField(nid)}
      <div data-ref="weapon"></div>
    </div>
    <div class="gp-split__col" data-ref="opts"></div>
  </div>
  <footer class="gp-foot" data-ref="foot">
    <span class="gp-foot__more" aria-hidden="true">Fais défiler pour voir la suite</span>
    <p class="gp-foot__hint"><kbd class="gp-key gp-key--xs">Entrée</kbd> pour lancer</p>
    <button class="gp-btn" type="button" data-ref="range">Stand de tir</button>
    <button type="submit" class="gp-btn gp-btn--primary gp-btn--xl" data-autofocus><span class="gp-btn__ic">${icon('play')}</span><span>C'est parti</span></button>
  </footer>
</form></div>`));
    const r = this.soloR = refs(s);
    r.range.addEventListener('click',()=>{
      this._lock();
      this._emit('onPlaySolo',{range:true,name:this._readName(r.name),hero:this.hero,weapon:this.weapon});
    });
    this.soloWeapon = new WeaponPicker({ onChange: (w) => this._setWeapon(w, this.soloWeapon) });
    r.weapon.replaceWith(this.soloWeapon.root);
    this.soloOpts = new OptionsForm({});
    this._crew(r.opts);
    r.opts.append(this.soloOpts.root);
    this._bindName(r.name, r.nameCount);
    // le formulaire défile dans le corps du panneau, au-dessus du pied (jamais dessous) :
    // hauteur du corps = hauteur de l'écran moins tout le reste (en-tête, pied, marges) ; indice tant qu'il reste du contenu plus bas
    const more = () => r.foot.classList.toggle('has-more', r.body.scrollHeight - r.body.scrollTop - r.body.clientHeight > 8);
    const fit = () => {
      const cs = getComputedStyle(s);
      const avail = s.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const h = Math.max(120, Math.floor(avail - (r.form.offsetHeight - r.body.offsetHeight)));
      if (avail > 0 && h !== this._soloBodyH) { this._soloBodyH = h; r.body.style.maxHeight = h + 'px'; }
      more();
    };
    r.body.addEventListener('scroll', more, { passive: true });
    if (typeof ResizeObserver === 'function') {
      // jamais de mesure ni de changement de style dans le rappel lui-même : on attend l'image suivante
      const later = () => { if (!this._soloRaf) this._soloRaf = requestAnimationFrame(() => { this._soloRaf = 0; fit(); }); };
      const ro = new ResizeObserver(later);
      for (const c of [s, r.body, ...r.body.children, r.foot, r.form.querySelector('.gp-head')]) ro.observe(c);
    }
    r.back.addEventListener('click', () => this.showScreen('title'));
    r.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this._lock();
      const o = this.soloOpts.get();
      this._emit('onPlaySolo', { name: this._readName(r.name), rule:o.rule,mapIndex: o.mapIndex, hero:this.hero, weapon: this.weapon, difficulty: o.difficulty });
    });
  }

  /* ----------------------------- en ligne ----------------------------- */
  _buildOnline() {
    const s = this._screenEl('online', 'Multijoueur en ligne', 'gp-screen--dim');
    const nid = uid('name');
    const cid = uid('code');
    s.append(tpl(`<div class="gp-sheet">
<form class="gp-panel" data-ref="form" novalidate autocomplete="off">
  ${this._head('Multijoueur en ligne', 'Joue avec tes amis grâce à un code de salon. Des bots complètent les équipes.')}
  <div class="gp-panel__body">
    <div class="gp-status" data-ref="status" data-status="checking" role="status">
      <span class="gp-status__ic" data-ref="statusIc"></span><span class="gp-status__txt" data-ref="statusText"></span>
    </div>
    <div class="gp-split">
      <div class="gp-split__col">
        ${this._nameField(nid)}
        <div data-ref="weapon"></div>
      </div>
      <div class="gp-split__col">
        <section class="gp-card gp-card--create" data-ref="createCard" aria-labelledby="${cid}-c">
          <h3 class="gp-h3" id="${cid}-c">${icon('users')}Créer un salon</h3>
          <div data-ref="opts"></div>
          <div class="gp-card__foot"><button type="button" class="gp-btn gp-btn--primary gp-btn--lg" data-ref="create"><span class="gp-btn__ic">${icon('plus')}</span><span data-ref="createTxt">Créer le salon</span></button></div>
        </section>
        <section class="gp-card gp-card--join" data-ref="joinCard" aria-labelledby="${cid}-j">
          <h3 class="gp-h3" id="${cid}-j">${icon('online')}Rejoindre</h3>
          <div class="gp-join">
            <div class="gp-join__field">
              <label class="gp-label" for="${cid}">Code du salon</label>
              <input id="${cid}" class="gp-input gp-input--code" data-ref="code" type="text" inputmode="text" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" aria-describedby="${cid}-h">
            </div>
            <button type="button" class="gp-btn gp-btn--cyan gp-btn--lg" data-ref="join" disabled><span class="gp-btn__ic">${icon('play')}</span><span data-ref="joinTxt">Rejoindre</span></button>
          </div>
          <p class="gp-hint" id="${cid}-h">Demande les 4 lettres à l'hôte du salon.</p>
        </section>
      </div>
    </div>
  </div>
</form></div>`));
    const r = this.onlineR = refs(s);
    this.onlineWeapon = new WeaponPicker({ onChange: (w) => this._setWeapon(w, this.onlineWeapon) });
    this._crew(r.weapon.parentElement);
    r.weapon.replaceWith(this.onlineWeapon.root);
    this.onlineOpts = new OptionsForm({ compact: true });
    r.opts.replaceWith(this.onlineOpts.root);
    this._bindName(r.name, r.nameCount);
    r.back.addEventListener('click', () => this.showScreen('title'));
    r.code.addEventListener('input', () => {
      const v = r.code.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== r.code.value) r.code.value = v;
      this._updateJoin();
    });
    r.code.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); if (!r.join.disabled) r.join.click(); }
    });
    r.create.addEventListener('click', () => {
      if (this.onlineStatus !== 'available') return;
      this._setBusy(r.create, r.createTxt, 'Création…');
      const o = this.onlineOpts.get();
      this._emit('onCreateRoom', { name: this._readName(r.name), rule:o.rule,mapIndex: o.mapIndex, hero:this.hero, weapon: this.weapon, difficulty: o.difficulty });
    });
    r.join.addEventListener('click', () => {
      if (this.onlineStatus !== 'available' || r.code.value.length !== 4) return;
      this._setBusy(r.join, r.joinTxt, 'Connexion…');
      this._emit('onJoinRoom', { name: this._readName(r.name), code: r.code.value, hero:this.hero, weapon: this.weapon });
    });
    r.form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (document.activeElement === r.code) { if (!r.join.disabled) r.join.click(); } else if (!r.create.disabled) r.create.click();
    });
  }

  _updateJoin() {
    const r = this.onlineR;
    if (r.join.getAttribute('aria-busy') === 'true') return;
    r.join.disabled = this.onlineStatus !== 'available' || r.code.value.length !== 4;
  }

  _setBusy(btn, txt, label) {
    btn.setAttribute('aria-busy', 'true');
    btn.disabled = true;
    btn._label = btn._label || txt.textContent;
    btn._txt = txt;
    txt.textContent = label;
    clearTimeout(btn._busyT);
    btn._busyT = setTimeout(() => this._clearBusy(), 10000);
  }

  _clearBusy() {
    const r = this.onlineR;
    if (!r) return;
    for (const b of [r.create, r.join]) {
      if (b.getAttribute('aria-busy') !== 'true') continue;
      clearTimeout(b._busyT);
      b.removeAttribute('aria-busy');
      b._txt.textContent = b._label;
    }
    r.create.disabled = this.onlineStatus !== 'available';
    this._updateJoin();
  }

  setOnline(st) {
    const status = (st && st.status) || 'checking';
    this.onlineStatus = status;
    const r = this.onlineR;
    r.status.dataset.status = status;
    const msg = st && st.message ? String(st.message) : '';
    const text = msg || (status === 'checking'
      ? 'Vérification du multijoueur…'
      : status === 'available'
        ? 'Multijoueur disponible : crée un salon ou rejoins tes amis.'
        : 'Le multijoueur en ligne n\'est pas disponible ici. Joue contre des bots.');
    r.statusText.textContent = text;
    r.statusIc.innerHTML = status === 'checking' ? '<i class="gp-spin"></i>' : status === 'available' ? icon('wifi') : icon('info');
    const off = status !== 'available';
    this.onlineOpts.setDisabled(off);
    r.code.disabled = off;
    r.createCard.classList.toggle('is-off', off);
    r.joinCard.classList.toggle('is-off', off);
    this._clearBusy();
  }

  /* ----------------------------- salon ----------------------------- */
  _buildLobby() {
    const s = this._screenEl('lobby', 'Salon en ligne', 'gp-screen--dim');
    s.append(tpl(`<div class="gp-sheet gp-sheet--wide">
<div class="gp-panel">
  ${this._head('Salon en ligne', '', 'Quitter le salon')}
  <div class="gp-panel__body">
    <div class="gp-lobby__code">
      <div class="gp-lobby__codecol">
        <span class="gp-label">Code du salon</span>
        <div class="gp-code" data-ref="code"><span>·</span><span>·</span><span>·</span><span>·</span></div>
      </div>
      <div class="gp-lobby__share">
        <button type="button" class="gp-btn gp-btn--sm" data-ref="copy"><span class="gp-copy__ic" data-ref="copyIc">${icon('copy')}</span><span data-ref="copyTxt">Copier</span></button>
        <p class="gp-hint">Tes amis tapent ce code dans « Rejoindre ». Les places libres sont prises par des bots.</p>
      </div>
    </div>
    <div class="gp-lobby__grid">
      <div class="gp-lobby__teams" data-ref="teams"></div>
      <div class="gp-lobby__side">
        <section class="gp-card"><div data-ref="weapon"></div></section>
        <section class="gp-card">
          <h3 class="gp-h3">${icon('sliders')}Partie</h3>
          <div data-ref="opts"></div>
          <dl class="gp-ro" data-ref="read"></dl>
        </section>
      </div>
    </div>
  </div>
  <footer class="gp-foot">
    <p class="gp-foot__status" data-ref="status" role="status"></p>
    <button type="button" class="gp-btn gp-btn--ghost" data-ref="leave" data-sound="back">${icon('exit')}<span>Quitter le salon</span></button>
    <button type="button" class="gp-btn gp-btn--primary gp-btn--xl" data-ref="start" data-autofocus><span class="gp-btn__ic">${icon('play')}</span><span>Lancer la partie</span></button>
    <div class="gp-wait" data-ref="wait"><i class="gp-spin"></i><span>En attente de l'hôte…</span></div>
  </footer>
</div></div>`));
    const r = this.lobbyR = refs(s);
    this.lobbyWeapon = new WeaponPicker({
      compact: true,
      onChange: (w) => { this._setWeapon(w, this.lobbyWeapon); this._emit('onSelectWeapon', this.weapon); },
    });
    r.weapon.replaceWith(this.lobbyWeapon.root);
    this.lobbyOpts = new OptionsForm({ compact: true, onChange: (v) => this._emit('onLobbyOptions', v) });
    r.opts.replaceWith(this.lobbyOpts.root);
    r.opts = this.lobbyOpts.root;
    const leave = () => { if (!this._emit('onLeaveRoom')) this.showScreen('online'); };
    r.back.addEventListener('click', leave);
    r.leave.addEventListener('click', leave);
    r.start.addEventListener('click', () => { this._lock(); this._emit('onStartOnline'); });
    r.copy.addEventListener('click', () => this._copyCode());
  }

  async _copyCode() {
    const r = this.lobbyR;
    const code = this._lobbyCode || '';
    if (!code) return;
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(code); ok = true; }
    } catch { ok = false; }
    if (!ok) {
      try {
        const sel = getSelection();
        const range = document.createRange();
        range.selectNodeContents(r.code);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch { /* rien */ }
    }
    r.copyTxt.textContent = ok ? 'Copié' : 'Sélectionné : Ctrl+C';
    r.copyIc.innerHTML = icon(ok ? 'check' : 'copy');
    r.copy.classList.toggle('is-done', ok);
    clearTimeout(this._copyT);
    this._copyT = setTimeout(() => {
      r.copyTxt.textContent = 'Copier';
      r.copyIc.innerHTML = icon('copy');
      r.copy.classList.remove('is-done');
    }, 1800);
  }

  setLobby(l) {
    if (!l) return;
    this.lobbyState = l;
    const r = this.lobbyR;
    this._clearBusy();
    const code = String(l.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    this._lobbyCode = code;
    const chars = code.padEnd(4, '·').split('');
    while (r.code.children.length < chars.length) r.code.append(el('span'));
    const tiles = r.code.children;
    for (let i = 0; i < tiles.length; i++) {
      tiles[i].hidden = i >= chars.length;
      if (i < chars.length && tiles[i].textContent !== chars[i]) tiles[i].textContent = chars[i];
    }
    r.code.setAttribute('aria-label', 'Code ' + code.split('').join(' '));

    // Équipes
    const tc = Array.isArray(l.teamColors) ? l.teamColors : DEFAULT_TEAM_COLORS;
    const players = Array.isArray(l.players) ? l.players : [];
    const me = players.find((p) => p.isMe);
    const myTeam = me && me.team === 2 ? 2 : 1;
    r.teams.textContent = '';
    for (const team of [1, 2]) {
      const col = safeColor(tc[team - 1], DEFAULT_TEAM_COLORS[team - 1]);
      const sec = el('section', 'gp-team' + (team === myTeam ? ' is-mine' : ''));
      sec.style.setProperty('--tc', col);
      const members = players.filter((p) => (p.team === 2 ? 2 : 1) === team);
      const h = el('h3', 'gp-team__h');
      h.append(el('i', 'gp-swatch'), el('span', null, 'Équipe ' + team));
      if (team === myTeam) h.append(el('span', 'gp-team__mine', 'la tienne'));
      h.append(el('span', 'gp-team__count', Math.min(TEAM_SIZE, members.length) + '/' + TEAM_SIZE));
      const ul = el('ul', 'gp-players');
      for (let i = 0; i < TEAM_SIZE; i++) {
        const p = members[i];
        if (!p) {
          const li = el('li', 'gp-player is-bot');
          li.append(tpl(`<span class="gp-player__av gp-player__av--empty">${octoSVG('gp-octo--av')}</span>`), el('span', 'gp-player__name', 'Bot'), el('span', 'gp-player__wpn', 'complète l\'équipe'));
          ul.append(li);
          continue;
        }
        const li = el('li', 'gp-player' + (p.isMe ? ' is-me' : ''));
        const av = tpl(`<span class="gp-player__av">${octoSVG('gp-octo--av')}</span>`);
        av.style.setProperty('--c', safeColor(p.color, col));
        const info = el('span', 'gp-player__info');
        const nm = el('span', 'gp-player__name', cleanName(p.name, 18) || DEFAULT_NAME);
        const w = wInfo(wIndex(p.weapon | 0));
        const wp = tpl(`<span class="gp-player__wpn">${icon(w.id)}<span>${w.name}</span></span>`);
        info.append(nm, wp);
        li.append(av, info);
        if (p.isHost) li.append(tpl(`<span class="gp-badge gp-badge--host" title="Hôte">${icon('crown')}<span>Hôte</span></span>`));
        if (p.isMe) li.append(el('span', 'gp-badge gp-badge--me', 'Toi'));
        const ping = el('span', 'gp-player__ping', p.ping == null ? '' : Math.round(p.ping) + ' ms');
        if (p.ping != null) ping.dataset.q = p.ping < 80 ? 'good' : p.ping < 160 ? 'ok' : 'bad';
        li.append(ping);
        ul.append(li);
      }
      sec.append(h, ul);
      r.teams.append(sec);
    }
    if (me && me.weapon != null && document.activeElement?.closest?.('.gp-wpick') !== this.lobbyWeapon.root) this._setWeapon(me.weapon);
    else this.lobbyWeapon.set(this.weapon);

    const host = !!l.isHost;
    this.lobbyOpts.set({ rule:l.rule,mapIndex: l.mapIndex, difficulty: l.difficulty });
    r.opts.hidden = !host;
    r.read.hidden = host;
    if (!host) this._renderLobbyRead();
    const wasHost = !r.start.hidden;
    r.start.hidden = !host;
    r.wait.hidden = host;
    if (host && !wasHost && this.screen === 'lobby') requestAnimationFrame(() => r.start.focus({ preventScroll: true }));
    r.status.textContent = l.status ? String(l.status) : host ? 'Tu es l\'hôte : choisis la carte puis lance la partie.' : '';
  }

  _renderLobbyRead() {
    const r = this.lobbyR;
    const v = this.lobbyOpts.get();
    const m = this.maps[v.mapIndex] || this.maps[0];
    r.read.textContent = '';
    const mapRow = el('div', 'gp-ro__map');
    mapRow.append(tpl(`<span class="gp-ro__thumb">${mapThumb(mapKind(m, v.mapIndex))}</span>`));
    const t = el('div', 'gp-ro__maptxt');
    t.append(el('dt', null, 'Carte'), el('dd', 'gp-ro__mapname', cleanName(m && m.name, 40)));
    if (m && m.blurb) t.append(el('dd', 'gp-ro__blurb', String(m.blurb)));
    mapRow.append(t);
    r.read.append(mapRow,el('div','gp-ro__row',RULES[v.rule]+' · '+GOALS[v.rule]));
    const d = el('div', 'gp-ro__row');
    d.append(el('dt', null, 'Difficulté des bots'), el('dd', null, DIFF_LABELS[v.difficulty] || 'Normal'));
    r.read.append(d);
  }

  /* ----------------------------- réglages ----------------------------- */
  _buildSettings() {
    const s = this._screenEl('settings', 'Réglages', 'gp-screen--dim');
    const u = uid('set');
    const range = (key, label, min, max, step) => `<div class="gp-range">
  <div class="gp-range__top"><label class="gp-range__lab" for="${u}-${key}">${label}</label><output class="gp-range__out" data-ref="${key}Out" for="${u}-${key}"></output></div>
  <input class="gp-range__in" id="${u}-${key}" data-ref="${key}" type="range" min="${min}" max="${max}" step="${step}">
</div>`;
    const sw = (key, label) => `<label class="gp-switch"><span class="gp-switch__lab">${label}</span><input class="gp-sr" type="checkbox" role="switch" data-ref="${key}"><span class="gp-switch__track" aria-hidden="true"><i></i></span></label>`;
    s.append(tpl(`<div class="gp-sheet">
<form class="gp-panel" data-ref="form" novalidate autocomplete="off">
  ${this._head('Réglages', 'Tout est appliqué dès que tu changes quelque chose.')}
  <div class="gp-panel__body gp-settings">
    <section class="gp-card">
      <h3 class="gp-h3">${icon('mouse')}Caméra</h3>
      ${range('sensitivity', 'Sensibilité de la caméra', 0.2, 3, 0.05)}
      ${sw('invertY', 'Inverser l\'axe vertical')}
      ${range('fov', 'Champ de vision', 60, 100, 1)}
    </section>
    <section class="gp-card">
      <h3 class="gp-h3">${icon('speaker')}Son</h3>
      ${range('master', 'Volume général', 0, 1, 0.01)}
      ${range('music', 'Musique', 0, 1, 0.01)}
      ${range('sfx', 'Effets', 0, 1, 0.01)}
    </section>
    <section class="gp-card">
      <h3 class="gp-h3">${icon('eye')}Affichage</h3>
      ${sw('showFps', 'Afficher les FPS')}
    </section>
  </div>
  <footer class="gp-foot"><button type="submit" class="gp-btn gp-btn--cyan gp-btn--lg" data-ref="done" data-sound="back" data-autofocus><span class="gp-btn__ic">${icon('check')}</span><span>Terminé</span></button></footer>
</form></div>`));
    const r = this.setR = refs(s);
    const pct = (v) => Math.round(v * 100) + '\u202f%';
    const fmt = {
      sensitivity: (v) => fmtNum(v, 2) + '×',
      fov: (v) => Math.round(v) + '°',
      master: pct,
      music: pct,
      sfx: pct,
    };
    this._fmtSet = fmt;
    for (const key of Object.keys(fmt)) {
      const inp = r[key];
      inp.addEventListener('input', () => {
        this.settings[key] = +inp.value;
        this._paintRange(key);
        this._emit('onSettings', { ...this.settings });
      });
    }
    for (const key of ['invertY', 'showFps']) {
      r[key].addEventListener('change', () => {
        this.settings[key] = r[key].checked;
        this._emit('onSettings', { ...this.settings });
      });
    }
    const back = () => this.showScreen(this.backTarget || 'title');
    r.back.addEventListener('click', back);
    r.form.addEventListener('submit', (e) => { e.preventDefault(); back(); });
  }

  _paintRange(key) {
    const r = this.setR;
    const inp = r[key];
    const min = +inp.min, max = +inp.max;
    const p = (+inp.value - min) / (max - min);
    inp.style.setProperty('--p', (clamp01(p) * 100).toFixed(1) + '%');
    r[key + 'Out'].textContent = this._fmtSet[key](+inp.value);
  }

  setSettings(s) {
    if (!s) return;
    Object.assign(this.settings, s);
    this._fillSettings();
  }

  _fillSettings() {
    const r = this.setR;
    const st = this.settings;
    for (const key of Object.keys(this._fmtSet)) {
      if (st[key] != null) r[key].value = st[key];
      this._paintRange(key);
    }
    r.invertY.checked = !!st.invertY;
    r.showFps.checked = !!st.showFps;
    this.settings.name = cleanName(st.name, NAME_MAX);
    this._syncNames(null);
  }

  /* ----------------------------- commandes ----------------------------- */
  _buildControls() {
    const s = this._screenEl('controls', 'Commandes', 'gp-screen--dim');
    const u = uid('tab');
    const tabs = [['keyboard', 'Clavier et souris'], ['pad', 'Manette'], ['hand', 'Tactile']];
    s.append(tpl(`<div class="gp-sheet">
<div class="gp-panel">
  ${this._head('Commandes', 'Les touches suivent la disposition de ton clavier : ZQSD et WASD marchent tous les deux.')}
  <div class="gp-panel__body">
    <div class="gp-tabs" role="tablist" aria-label="Type de commandes" data-ref="tabs">
      ${tabs.map(([ic, lab], i) => `<button type="button" role="tab" class="gp-tab" id="${u}-t${i}" aria-controls="${u}-p${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" ${i === 0 ? 'data-autofocus' : ''}>${icon(ic)}<span>${lab}</span></button>`).join('')}
    </div>
    ${tabs.map((_, i) => `<div class="gp-tabpanel" role="tabpanel" id="${u}-p${i}" aria-labelledby="${u}-t${i}" ${i === 0 ? '' : 'hidden'} data-ref="panel${i}"></div>`).join('')}
  </div>
</div></div>`));
    const r = this.ctrlR = refs(s);
    r.back.addEventListener('click', () => this.showScreen(this.backTarget || 'title'));
    this.tabBtns = Array.from(r.tabs.children);
    this.tabBtns.forEach((b, i) => b.addEventListener('click', () => this._selectTab(i, true)));
    r.tabs.addEventListener('keydown', (e) => {
      const i = this.tabBtns.indexOf(document.activeElement);
      if (i < 0) return;
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % 3;
      else if (e.key === 'ArrowLeft') n = (i + 2) % 3;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = 2;
      if (n < 0) return;
      e.preventDefault();
      this._selectTab(n, true);
      this.tabBtns[n].focus();
    });
    this._renderKeyboardRows();
    r.panel1.append(this._keyList([
      ['Se déplacer', [['Stick gauche']]],
      ['Caméra', [['Stick droit']]],
      ['Tirer, rouler, charger', [['RT', 'R2']]],
      ['Glisser et recharger (maintenu)', [['LT', 'L2']]],
      ['Double saut · LT/L2 en chute pour écraser', [['A', 'croix']]],
      ['Dash directionnel', [['B', 'rond']]],
      ['Tentacule-grappin (maintenu)', [['LB', 'L1'], null, ['X', 'carré']]],
      ['Contrôle du terrain et scores', [['Affichage', 'Share']]],
      ['Menu', [['Menu', 'Options']]],
    ], 'Noms des boutons Xbox, avec l\'équivalent PlayStation en petit.'));
    r.panel2.append(this._touchList());
  }

  _selectTab(i, user) {
    if (user) this._ctrlTabChosen = true;
    this.tabBtns.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      if (i === j) b.dataset.autofocus = ''; else delete b.dataset.autofocus;
      this.ctrlR['panel' + j].hidden = i !== j;
    });
  }

  _renderKeyboardRows() {
    const r = this.ctrlR;
    if (!r) return;
    const k = this.keyLabels;
    const detected = [k.KeyW, k.KeyA, k.KeyS, k.KeyD];
    const move = detected.join('') !== 'WASD'
      ? detected.map((x) => [x])
      : [['Z'], ['Q'], ['S'], ['D'], null, ['W'], ['A'], ['S'], ['D']];
    r.panel0.textContent = '';
    r.panel0.append(this._keyList([
      ['Se déplacer', move],
      ['Caméra', [['Souris']]],
      ['Tirer, rouler, charger', [['Clic gauche']]],
      ['Glisser et recharger (maintenu)', [['Maj']]],
      ['Signaler une position', [['F']]],
      ['Double saut · Maj en chute pour écraser', [['Espace']]],
      ['Tentacule-grappin (maintenu)', [['Clic droit']]],
      ['Dash directionnel', [[k.KeyE]]],
      ['Contrôle du terrain et scores (maintenu)', [['Tab']]],
      ['Menu', [['Échap']]],
    ]));
  }

  /** rows: [label, keys[]] ; une clé = [texte, petit texte?] ; null = « ou ». */
  _keyList(rows, note) {
    const wrap = el('div', 'gp-keys');
    const list = el('ul', 'gp-keys__list');
    for (const [label, keys] of rows) {
      const li = el('li', 'gp-krow');
      const box = el('span', 'gp-keys__k');
      for (const k of keys) {
        if (k === null) { box.append(el('span', 'gp-or', 'ou')); continue; }
        const kb = el('kbd', 'gp-key', k[0]);
        if (k[1]) kb.append(el('small', null, k[1]));
        box.append(kb);
      }
      li.append(el('span', 'gp-krow__act', label), box);
      list.append(li);
    }
    wrap.append(list);
    if (note) wrap.append(el('p', 'gp-hint', note));
    return wrap;
  }

  _touchList() {
    const rows = [
      ['Se déplacer', null, 'Glisse à gauche de l\'écran'],
      ['Caméra', null, 'Glisse à droite'],
      ['Tirer, rouler, charger', 'fire', 'Tir'],
      ['Glisser et recharger (maintenu)', 'swim', 'Glisser'],
      ['Sauter', 'jump', 'Saut'],
      ['Dash directionnel', 'play', 'Dash'],
      ['Tentacule-grappin (maintenu)', 'tentacle', 'Tentacule'],
    ];
    const wrap = el('div', 'gp-keys');
    const list = el('ul', 'gp-keys__list');
    for (const [label, ic, txt] of rows) {
      const li = el('li', 'gp-krow');
      const box = el('span', 'gp-keys__k');
      if (ic) box.append(tpl(`<span class="gp-tico">${icon(ic)}</span>`));
      box.append(el('span', ic ? 'gp-tlab' : 'gp-tlab gp-tlab--gest', txt));
      li.append(el('span', 'gp-krow__act', label), box);
      list.append(li);
    }
    wrap.append(list);
    return wrap;
  }

  /* ----------------------------- pause ----------------------------- */
  _buildPause() {
    const s = this._screenEl('pause', 'Pause', 'gp-screen--veil');
    s.append(tpl(`<div class="gp-sheet gp-sheet--narrow">
<div class="gp-panel gp-pause">
  <div class="gp-pause__octo" style="--c:#ff6b55">${octoSVG('gp-octo--bob')}</div>
  <h2 class="gp-h2 gp-pause__title">Pause</h2>
  <div class="gp-pause__menu">
    <button type="button" class="gp-btn gp-btn--primary gp-btn--xl" data-ref="resume" data-autofocus><span class="gp-btn__ic">${icon('play')}</span><span>Reprendre</span></button>
    <div class="gp-pause__row">
      <button type="button" class="gp-btn" data-ref="settings">${icon('sliders')}<span>Réglages</span></button>
      <button type="button" class="gp-btn" data-ref="controls">${icon('pad')}<span>Commandes</span></button>
    </div>
    <button type="button" class="gp-btn gp-btn--danger" data-ref="quit" data-sound="back">${icon('exit')}<span>Quitter la partie</span></button>
  </div>
  <p class="gp-hint gp-pause__hint"><span class="gp-pause__kbd"><kbd class="gp-key gp-key--xs">Échap</kbd> pour reprendre</span><span class="gp-pause__tap">Touche Reprendre</span></p>
</div></div>`));
    const r = refs(s);
    r.resume.addEventListener('click', () => {
      this._lock();
      if (!this._emit('onResume')) this.showScreen('none');
    });
    r.settings.addEventListener('click', () => this.showScreen('settings'));
    r.controls.addEventListener('click', () => this.showScreen('controls'));
    r.quit.addEventListener('click', () => { if (!this._emit('onQuitMatch')) this.showScreen('title'); });
  }

  /* ----------------------------- résultats ----------------------------- */
  _buildResults() {
    const s = this._screenEl('results', 'Résultats', 'gp-screen--dim');
    s.append(tpl(`<div class="gp-sheet gp-sheet--wide">
<div class="gp-panel gp-results" data-ref="panel">
  <header class="gp-results__head">
    <p class="gp-eyebrow" data-ref="map"></p>
    <h2 class="gp-sr" data-ref="srTitle">Résultats</h2>
  </header>
  <div class="gp-results__body">
    <div class="gp-judge" data-ref="judge">
      <div class="gp-verdict" data-ref="verdict" aria-live="polite"></div>
      <div class="gp-judge__stage">
        <div class="gp-jbar gp-jbar--my" data-ref="barMy">
          <span class="gp-jbar__pct" data-ref="pctMy"></span>
          <div class="gp-jbar__track"><i class="gp-jbar__fill" data-ref="fillMy"></i><i class="gp-jbar__shine"></i></div>
          <span class="gp-jbar__lab">Ton équipe</span>
        </div>
        <div class="gp-judge__nautile" data-ref="nautile">${JUDGE_SVG}<span class="gp-judge__say" data-ref="say">Le juge compte…</span></div>
        <div class="gp-jbar gp-jbar--en" data-ref="barEn">
          <span class="gp-jbar__pct" data-ref="pctEn"></span>
          <div class="gp-jbar__track"><i class="gp-jbar__fill" data-ref="fillEn"></i><i class="gp-jbar__shine"></i></div>
          <span class="gp-jbar__lab">Adversaires</span>
        </div>
      </div>
    </div>
    <div class="gp-results__teams" data-ref="teams"></div>
  </div>
  <footer class="gp-foot">
    <p class="gp-foot__status" data-ref="note"></p>
    <button type="button" class="gp-btn gp-btn--ghost" data-ref="menu" data-sound="back">${icon('home')}<span>Retour au menu</span></button>
    <button type="button" class="gp-btn gp-btn--primary gp-btn--xl" data-ref="rematch" data-autofocus><span class="gp-btn__ic">${icon('replay')}</span><span>Rejouer</span></button>
  </footer>
</div></div>`));
    const r = this.resR = refs(s);
    r.menu.addEventListener('click', () => { if (!this._emit('onBackToMenu')) this.showScreen('title'); });
    r.rematch.addEventListener('click', () => { this._lock(); this._emit('onRematch'); });
    r.judge.addEventListener('click', () => this._finishResultAnims());
  }

  _stopResultAnims() {
    for (const a of this.resultAnims) { try { a.cancel(); } catch { /* rien */ } }
    this.resultAnims = [];
    clearTimeout(this._resT);
  }

  _finishResultAnims() {
    for (const a of this.resultAnims) { try { a.finish(); } catch { /* rien */ } }
    if (this._resFinal) this._resFinal();
  }

  showResults(res) {
    if (!res) return;
    this._stopResultAnims();
    const r = this.resR;
    const myTeam = res.myTeam === 2 ? 2 : 1;
    const tc = Array.isArray(res.teamColors) ? res.teamColors : DEFAULT_TEAM_COLORS;
    const cMy = safeColor(tc[myTeam - 1], DEFAULT_TEAM_COLORS[myTeam - 1]);
    const cEn = safeColor(tc[2 - myTeam], DEFAULT_TEAM_COLORS[2 - myTeam]);
    const pc = Array.isArray(res.percent) ? res.percent : [0, 0];
    const pMy = Math.max(0, +pc[myTeam - 1] || 0);
    const pEn = Math.max(0, +pc[2 - myTeam] || 0);
    const win = res.winnerTeam | 0;
    const outcome = win === 0 ? 'tie' : win === myTeam ? 'win' : 'lose';
    const panel = r.panel;
    panel.style.setProperty('--my', cMy);
    panel.style.setProperty('--en', cEn);
    panel.style.setProperty('--flag', outcome === 'tie' ? '#f4f1ff' : outcome === 'win' ? cMy : cEn);
    panel.dataset.outcome = outcome;
    panel.classList.remove('is-revealed');
    r.map.textContent = RULES[res.rule??0]+' · '+cleanName(res.mapName,40);
    const verdictText = outcome === 'win' ? 'VICTOIRE !' : outcome === 'lose' ? 'DÉFAITE…' : 'ÉGALITÉ';
    r.verdict.textContent = '';
    r.srTitle.textContent = 'Résultats : ' + verdictText;
    r.pctMy.textContent = String(pMy);
    r.pctEn.textContent = String(pEn);
    r.say.textContent = 'Décompte…';
    if (!this._rewardEl) { this._rewardEl = el('p', 'gp-reward'); r.say.after(this._rewardEl); }
    const rw = res.reward;
    this._rewardEl.hidden = !rw || !rw.gained;
    if (rw && rw.gained) {
      this._rewardEl.textContent = `+${rw.gained} points ${rw.family} (${rw.points})` +
        (rw.unlocked.length ? ' · ' + rw.unlocked.map((u) => `skin ${u.letter} « ${u.name} » débloqué !`).join(' · ') : '');
      this._rewardEl.classList.toggle('is-unlock', rw.unlocked.length > 0);
    }

    // Hauteurs : la barre la plus haute atteint presque le sommet
    const top = Math.max(pMy,pEn,1);
    const hMy = Math.min(1, pMy / top) * 0.94;
    const hEn = Math.min(1, pEn / top) * 0.94;

    // Tableaux d'équipe
    const rows = Array.isArray(res.rows) ? res.rows : [];
    const byPaint = (a, b) => b.kills-a.kills || a.deaths-b.deaths;
    r.teams.textContent = '';
    const mkTable = (team, label, col) => {
      const sec = el('section', 'gp-rteam');
      sec.style.setProperty('--tc', col);
      const h = el('h3', 'gp-rteam__h');
      h.append(el('i', 'gp-swatch'), el('span', null, label));
      const table = tpl('<table class="gp-table gp-table--res"><thead><tr><th scope="col" class="gp-c-name">Joueur</th><th scope="col" class="gp-c-num" title="Bilan = éliminations moins morts">Bilan</th><th scope="col" class="gp-c-num">Élim.</th><th scope="col" class="gp-c-num">Morts</th></tr></thead><tbody></tbody></table>');
      const tb = table.querySelector('tbody');
      rows.filter((x) => (x.team === 2 ? 2 : 1) === team).sort(byPaint).forEach((p) => {
        const tr = el('tr', p.isMe ? 'is-me' : '');
        const name = el('td', 'gp-c-name');
        const dot = el('span', 'gp-dotc');
        dot.style.background = safeColor(p.color, col);
        name.append(dot);
        const wk = weaponKind(p.weapon ?? p.weaponName);
        if (wk) name.append(tpl(`<span class="gp-wi">${icon(wk)}</span>`));
        name.append(el('span', 'gp-nm', cleanName(p.name, 18)));
        if (p.isMe) name.append(el('span', 'gp-tag', 'toi'));
        else if (p.isBot) name.append(el('span', 'gp-tag gp-tag--bot', 'bot'));
        tr.append(name, el('td', 'gp-c-num gp-c-paint', String(p.kills-p.deaths)), el('td', 'gp-c-num', String(p.kills | 0)), el('td', 'gp-c-num', String(p.deaths | 0)));
        tb.append(tr);
      });
      sec.append(h, table);
      return sec;
    };
    r.teams.append(mkTable(myTeam, 'Ton équipe', cMy), mkTable(3 - myTeam, 'Adversaires', cEn));

    const canRematch = !res.online || !!res.isHost;
    r.rematch.hidden = !canRematch;
    r.note.textContent = canRematch ? '' : 'Seul l\'hôte peut relancer une partie.';
    if (canRematch) delete r.menu.dataset.autofocus; else r.menu.dataset.autofocus = '';

    // Séquence du jugement
    const finalState = () => {
      r.fillMy.style.transform = 'scaleY(' + hMy.toFixed(3) + ')';
      r.fillEn.style.transform = 'scaleY(' + hEn.toFixed(3) + ')';
      r.verdict.textContent = verdictText;
      r.say.textContent = outcome === 'tie' ? 'Personne ne gagne !' : outcome === 'win' ? 'Ton équipe gagne !' : 'L\'autre équipe gagne.';
      panel.classList.add('is-revealed');
      this._resFinal = null;
    };
    r.fillMy.style.transform = 'scaleY(0)';
    r.fillEn.style.transform = 'scaleY(0)';
    if (this.reducedMotion) { finalState(); return; }
    this._resFinal = finalState;
    const m = Math.min(hMy, hEn);
    const rise = (h) => [
      { transform: 'scaleY(0)' },
      { transform: `scaleY(${(m * 0.42).toFixed(3)})`, offset: 0.28 },
      { transform: `scaleY(${(m * 0.46).toFixed(3)})`, offset: 0.42 },
      { transform: `scaleY(${(m * 0.82).toFixed(3)})`, offset: 0.68 },
      { transform: `scaleY(${(m * 0.86).toFixed(3)})`, offset: 0.84 },
      { transform: `scaleY(${h.toFixed(3)})` },
    ];
    const opts = { duration: 900, delay: 150, easing: 'cubic-bezier(.3,.9,.4,1)', fill: 'both' };
    this.resultAnims.push(r.fillMy.animate(rise(hMy), opts), r.fillEn.animate(rise(hEn), opts));
    const shake = [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }];
    this.resultAnims.push(r.nautile.animate(shake, { duration: 180, delay: 150, iterations: 5 }));
    this._resT = setTimeout(finalState, 1100);
  }

  /* ----------------------------- invite « Clique pour jouer » ----------------------------- */
  _buildLockHint() {
    const b = tpl(`<button type="button" class="gp-lock">
  <span class="gp-lock__card">${icon('mouse', 'gp-ic gp-lock__ic')}<span class="gp-lock__t">Clique pour jouer</span><span class="gp-lock__s"><kbd class="gp-key gp-key--xs">Échap</kbd> ouvre le menu</span></span>
</button>`);
    b.inert = true;
    b.addEventListener('click', () => { this._lock(); });
    this.lockHint = b;
    this.root.append(b);
  }
}
