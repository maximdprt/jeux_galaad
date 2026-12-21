/** Couleurs de la planche (docs/design/Reperes.dc.html) et calcul de contraste pour les couleurs d'équipe du match. */
export const INK = '#0C1740';
export const NAVY = '#14225A';
export const CREAM = '#FBF4E6';

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\))$/i;
/** N'accepte qu'une vraie couleur CSS : les couleurs viennent aussi des autres joueurs. */
export function safeColor(c, fallback = '#FF7A1F') {
  if (typeof c === 'number' && Number.isFinite(c)) return '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
  if (typeof c === 'string' && COLOR_RE.test(c.trim())) return c.trim();
  if (c && typeof c.getHexString === 'function') return '#' + c.getHexString(); // THREE.Color
  return fallback;
}

function rgb(hex) {
  let h = String(hex).replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const palettes = new Map();
/**
 * Aplat d'équipe lisible : { fill, ink, wave }. Le texte est marine ou crème, le meilleur des deux ;
 * si aucun n'atteint 4,5:1 (bleu moyen), l'aplat est légèrement foncé jusqu'à ce que le crème passe.
 * `wave` est la seconde teinte des grands fonds, lisible avec le même texte.
 */
export function teamPalette(color, fallback) {
  const safe = safeColor(color, fallback);
  let p = palettes.get(safe);
  if (p) return p;
  let fill = safe[0] === '#' ? safe : NAVY;
  const dark = contrast(fill, INK), light = contrast(fill, CREAM);
  const ink = dark >= 4.5 || dark > light + 1 ? INK : CREAM;
  for (let i = 0; i < 20 && contrast(fill, ink) < 4.6; i++) fill = mix(fill, ink === CREAM ? '#000000' : '#ffffff', 0.05);
  p = { fill, ink, wave: ink === INK ? mix(fill, '#ffffff', 0.32) : mix(fill, INK, 0.3) };
  palettes.set(safe, p);
  return p;
}
