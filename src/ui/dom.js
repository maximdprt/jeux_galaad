import { FAMILY_BY_TYPE } from '../game/arsenal.js';

let UID = 0;
export const uid = (p = 'gp') => `${p}${++UID}`;
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** Gabarit STATIQUE → élément. Ne jamais y injecter de données de joueur. */
export function tpl(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

export function refs(root) {
  const out = {};
  for (const n of root.querySelectorAll('[data-ref]')) out[n.dataset.ref] = n;
  return out;
}

export function cleanName(n, max = 24) {
  // eslint-disable-next-line no-control-regex
  return String(n ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

/* ------------------------------------------------------------------ images des vrais modèles du jeu */

const ART = import.meta.glob('./icons/{hero,w}*.webp', { eager: true, query: '?url', import: 'default' });
const SKIN_ART = import.meta.glob('./skins/*.webp', { eager: true, query: '?url', import: 'default' });

const ARENA_ART = import.meta.glob('./arenes/*.webp', { eager: true, query: '?url', import: 'default' });
/** Décor d'une arène, ou sa vignette ; capturés dans le jeu par qa/arenes-menu.mjs. */
export const arenaArt = (id, small = false) => ARENA_ART[`./arenes/${id}${small ? '-vignette' : ''}.webp`] || '';

const POULPE_ART = import.meta.glob('./poulpes/*.webp', { eager: true, query: '?url', import: 'default' });
/** Poulpe entier, arme en main, fond transparent. */
export const poulpeArt = (h) => POULPE_ART[`./poulpes/poulpe${h | 0}.webp`] || '';
export const heroArt = (h) => ART[`./icons/hero${h | 0}.webp`] || ART['./icons/hero0.webp'];
export function weaponArt(type, skin = 0) {
  const f = FAMILY_BY_TYPE[type];
  return (skin && (ART[`./icons/w${type}-${skin}.webp`] || (f && SKIN_ART[`./skins/${f.id}-${skin}.webp`]))) || ART[`./icons/w${type}.webp`] || '';
}

/* ------------------------------------------------------------------ armes */

/** Ordre et textes de la planche. idx = identifiant de l'arme dans le jeu. */
export const WEAPONS = [
  { idx: 0, id: 'dauphins', name: 'Dauphins', tip: 'Deux jets alternés, et deux roulades pour ne jamais être là où on tire.' },
  { idx: 5, id: 'requin', name: 'Requin', tip: 'Arrose très vite. L’eau retombe fort : vise au-dessus.' },
  { idx: 10, id: 'hippocampe', name: 'Hippocampe', tip: 'Trois perles à chaque pression, et une vague qui balaie tout devant.' },
  { idx: 1, id: 'manta', name: 'Manta', tip: 'Pompe : énorme au contact, plus rien à 8 m.' },
  { idx: 2, id: 'espadon', name: 'Espadon', tip: 'Charge à fond et vise la tête : c’est la seule arme qui tue d’un tir.' },
  { idx: 11, id: 'marteau', name: 'Marteau', tip: 'Fonce et frappe. Le sol gicle juste devant.' },
  { idx: 12, id: 'huitre', name: 'Huître', tip: 'Fronde : tends, vise, lâche. La perle peint sa route.' },
  { idx: 13, id: 'meduse', name: 'Méduse', tip: 'La méduse file droit et paralyse une seconde.' },
  { idx: 14, id: 'nautile', name: 'Nautile', tip: 'Seau : un grand trait d’eau par-dessus les murs.' },
];
const BY_IDX = new Map(WEAPONS.map((w) => [w.idx, w]));
const BY_NAME = new Map(WEAPONS.map((w) => [w.name.toLowerCase(), w]));
export const weaponInfo = (i) => BY_IDX.get(+i) || WEAPONS[1];
export const weaponIndex = (i) => (BY_IDX.has(+i) ? +i : 5);
/** Arme d'après son numéro ou son nom ; null pour une chute ou un nom inconnu. */
export function findWeapon(v) {
  if (typeof v === 'number') return BY_IDX.get(v) || null;
  return BY_NAME.get(String(v ?? '').toLowerCase()) || null;
}

/* ------------------------------------------------------------------ icônes (24×24, trait = currentColor) */

const PATHS = {
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  home: '<path d="M4 11.2L12 4.5l8 6.7M6.3 9.6v9.9h11.4V9.6"/>',
  check: '<path d="M5 12.8l4.4 4.4L19 7.6"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="3"/><path d="M5 15.2V7.4A2.4 2.4 0 0 1 7.4 5h7.8"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="3"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.4M12 7.7v.01"/>',
  wifi: '<path d="M2.8 9.4a13.4 13.4 0 0 1 18.4 0M6 12.8a8.8 8.8 0 0 1 12 0M9.2 16.1a4.2 4.2 0 0 1 5.6 0"/><circle cx="12" cy="19.2" r=".9" fill="currentColor"/>',
  mouse: '<rect x="6.8" y="3.4" width="10.4" height="17.2" rx="5.2"/><path d="M12 7v3.4"/>',
  fire: '<circle cx="12" cy="12" r="6.2"/><path d="M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  jump: '<path d="M6 11.6l6-6 6 6M6 18.6l6-6 6 6"/>',
  grapple: '<path d="M4.5 20c3.6-.8 5.6-3.6 5.6-7.6 0-3.6 1.9-6.9 5.7-6.9a3.4 3.4 0 0 1 0 6.8c-1.5 0-2.4-1-2.4-2.1"/>',
  surf: '<path d="M2.8 18c2.300-1.700 4.600 1.700 6.900 0s4.600 1.700 6.900 0 3.400-.7 4.600 0M4 9.500h12M11.500 4.700l4.800 4.800-4.800 4.800"/>',
  dive: '<path d="M2.800 9.500c2.300-1.800 4.600 1.800 6.900 0s4.600 1.800 6.900 0 3.400-.8 4.600 0M12 13v8M8.500 17.700l3.500 3.300 3.500-3.300"/>',
  move: '<path d="M4 17h7l7-9M18 13V8h-5"/>',
  fall: '<path d="M12 4v13M6 11.5l6 6 6-6M5 21h14"/>',
};
export function icon(name, cls = 'gp-ic') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name] || ''}</svg>`;
}

/* ------------------------------------------------------------------ anneau de progression */

/** Anneau rempli par deux demi-cercles tournés : aucune mise en page ni tracé SVG à refaire pendant une recharge. */
export const ringHTML = (cls = '') => `<span class="gp-ring ${cls}" aria-hidden="true"><span class="gp-ring__half gp-ring__half--r"><i></i></span><span class="gp-ring__half gp-ring__half--l"><i></i></span></span>`;
export function ringParts(root) {
  const h = root.querySelectorAll('.gp-ring__half > i');
  return { r: h[0], l: h[1], v: -1 };
}
/** p de 0 à 1 ; ne touche au DOM que si le degré affiché change. */
export function setRing(ring, p) {
  const v = Math.round(clamp01(p) * 180) * 2;
  if (v === ring.v) return;
  ring.v = v;
  ring.r.style.transform = `rotate(${v < 180 ? v : 180}deg)`;
  ring.l.style.transform = `rotate(${v > 180 ? v - 180 : 0}deg)`;
}
