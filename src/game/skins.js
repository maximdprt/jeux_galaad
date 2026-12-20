import { FAMILIES, FAMILY_BY_TYPE, SKIN_LETTERS } from './arsenal.js';
import { URLP } from '../config.js';

/*
 * Skins d'armes à débloquer en jouant. Progression locale (localStorage), par famille :
 *   +2 points par élimination avec l'arme, +5 par match terminé, +5 de plus en cas de victoire.
 * Skin A d'office, B à 25 points (2 à 3 matchs), C à 70 points (5 à 6 matchs).
 * Par défaut tout est débloqué (essais) ; ?skins=lock active le déblocage par points.
 */

const KEY = 'gravipoulpe.skins.v1';
export const UNLOCK_AT = [0, 25, 70];
export const POINTS = { kill: 2, match: 5, win: 5 };

function blank() {
  return { points: {}, chosen: {} };
}

export function loadSkins() {
  let s = blank();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      for (const f of FAMILIES) {
        const p = Number(raw.points?.[f.type]);
        if (Number.isFinite(p) && p > 0) s.points[f.type] = Math.min(1e6, Math.floor(p));
        const c = Number(raw.chosen?.[f.type]);
        if (c === 1 || c === 2) s.chosen[f.type] = c;
      }
    }
  } catch { /* stockage indisponible : progression de session */ }
  return s;
}

export function saveSkins(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

// Brief de reprise : tous les skins restent libres pendant les essais. ?skins=lock rétablit le déblocage en jouant.
const ALL = URLP.get('skins') !== 'lock';

export function isUnlocked(s, type, skin) {
  if (!FAMILY_BY_TYPE[type]) return skin === 0;
  return ALL || (s.points[type] || 0) >= UNLOCK_AT[skin | 0];
}

/** Skin réellement porté : celui choisi s'il est débloqué, sinon A. */
export function equippedSkin(s, type) {
  const c = s.chosen[type] | 0;
  return isUnlocked(s, type, c) ? c : 0;
}

export function chooseSkin(s, type, skin) {
  if (!isUnlocked(s, type, skin)) return false;
  s.chosen[type] = skin | 0;
  saveSkins(s);
  return true;
}

/** Infos pour le menu : [{ letter, name, unlocked, need }] */
export function skinInfo(s, type) {
  const f = FAMILY_BY_TYPE[type];
  if (!f) return null;
  const pts = s.points[type] || 0;
  return {
    family: f.name,
    points: pts,
    chosen: equippedSkin(s, type),
    skins: f.skins.map((name, i) => ({ letter: SKIN_LETTERS[i], name, unlocked: isUnlocked(s, type, i), need: Math.max(0, UNLOCK_AT[i] - pts), at: UNLOCK_AT[i] })),
  };
}

/** Fin de match : crédite l'arme jouée, renvoie les skins débloqués [{ family, letter, name }]. */
export function awardMatch(s, { type, kills = 0, won = false }) {
  const f = FAMILY_BY_TYPE[type];
  if (!f) return { gained: 0, unlocked: [] };
  const before = s.points[type] || 0;
  const gained = POINTS.match + Math.max(0, kills | 0) * POINTS.kill + (won ? POINTS.win : 0);
  s.points[type] = before + gained;
  const unlocked = [];
  for (let i = 1; i < 3; i++) if (before < UNLOCK_AT[i] && s.points[type] >= UNLOCK_AT[i]) unlocked.push({ family: f.name, letter: SKIN_LETTERS[i], name: f.skins[i], type, skin: i });
  saveSkins(s);
  return { gained, unlocked, points: s.points[type], family: f.name };
}
