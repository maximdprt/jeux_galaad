/**
 * Banc d'essai de l'interface, sans WebGL : ?screen=<nom> (voir SCENES), &couleurs=0..3 pour les couples d'équipe.
 * Expose window.__ui, window.__log (appels des handlers), window.__fx() (effets éphémères) et window.__freeze().
 */
import '@fontsource-variable/fredoka';
import { UI } from '../src/ui/ui.js';
import { skinInfo } from '../src/game/skins.js';
import { TEAM_COLORS as COUPLES } from '../src/world/maps.js';

const P = new URLSearchParams(location.search);
const sceneName = P.get('screen') || 'title';
const TEAM_COLORS = COUPLES[+P.get('couleurs') || 0];
const [ALLY, FOE] = TEAM_COLORS;
const log = (window.__log = []);

let ui;
const handlers = {};
for (const k of ['onPlaySolo', 'onCreateRoom', 'onJoinRoom', 'onStartOnline', 'onLobbyOptions', 'onSelectWeapon', 'onSelectMove', 'onLeaveRoom',
  'onResume', 'onQuitMatch', 'onRematch', 'onBackToMenu', 'onSettings', 'onRequestPointerLock', 'onUiSound', 'onTouch', 'onScreenChange']) {
  handlers[k] = (...a) => { log.push([k, ...a]); };
}
handlers.onPlaySolo = (o) => { log.push(['onPlaySolo', o]); match(); };
handlers.onResume = () => ui.showScreen('none');
handlers.onQuitMatch = () => { ui.setInGame(false); ui.showScreen('title'); };
handlers.onBackToMenu = () => ui.showScreen('title');
handlers.onLeaveRoom = () => ui.showScreen('online');
handlers.onCreateRoom = () => { lobby(true); ui.showScreen('lobby'); };
handlers.onJoinRoom = () => { lobby(false); ui.showScreen('lobby'); };

const skins = { points: { 5: 38 }, chosen: { 5: 0 } };
handlers.onSelectSkin = (t, s) => { skins.chosen[t] = s; return true; };

ui = window.__ui = new UI(document.getElementById('ui'), handlers);
ui.setSkins((t) => skinInfo(skins, t));
ui.setSettings({ sensitivity: 1.25, invertY: false, fov: 90, master: 0.8, music: 0.55, sfx: 0.9, showFps: true, name: 'Galaad', moves: [0, 1, 0, 2, 0] });

/* ------------------------------------------------------------------ données d'exemple */

function lobby(isHost) {
  ui.setLobby({
    code: 'KRAB', teamColors: TEAM_COLORS, isHost, rule: 1, mapIndex: 1, difficulty: 1, status: isHost ? 'Tu es l’hôte' : 'En attente de l’hôte…',
    players: [
      { name: 'Galaad', team: 1, weapon: 1, isHost, isMe: true, ping: null },
      { name: 'Margaux', team: 1, weapon: 2, isHost: false, isMe: false, ping: 74 },
      { name: 'WWWWWWWWWWWWWW', team: 2, weapon: 0, isHost: !isHost, isMe: false, ping: 132 },
      { name: '<b>Pirate</b>', color: 'red;background:url(x)', team: 2, weapon: 12, isHost: false, isMe: false, ping: 210 },
    ],
  });
}

const row = (name, team, hero, weapon, kills, deaths, bestStreak, extra) => ({ name, team, hero, weapon, kills, deaths, bestStreak, color: team === 1 ? ALLY : FOE, alive: true, ...extra });
const ROWS = [
  row('Galaad', 1, 0, 5, 26, 14, 6, { isMe: true }), row('Octave', 1, 1, 0, 22, 17, 4), row('Bulle', 1, 3, 1, 20, 15, 5), row('Kraken Jr', 1, 2, 6, 17, 18, 3, { alive: false }), row('Tentacool', 1, 4, 8, 15, 19, 3),
  row('Ventouse', 2, 4, 5, 21, 19, 5), row('Sépia', 2, 1, 2, 19, 20, 4, { alive: false }), row('Calamar Joe', 2, 2, 10, 16, 21, 3), row('Encre-Noire', 2, 3, 7, 14, 20, 3), row('WWWWWWWWWWWWWW', 2, 0, 9, 13, 20, 2, { alive: false }),
];

const base = {
  health: 78, maxHealth: 100, pressure: 0.62, pressureLow: false, weaponIndex: 5, hero: 0, charge: null,
  myTeam: 1, teamColors: TEAM_COLORS, team1: ROWS.slice(0, 5), team2: ROWS.slice(5),
  pvp: { rule: 1, score: [64, 58], zone: 0 }, lives: 2, grapple: 'ready', aimName: null, spread: 0.1, protect: false, lowHealth: false,
  fps: null, online: false, players: 10, move: { name: 'Double vrille', id: 'volt-a', charges: 1, max: 2, cd: 0.93, cdMax: 3 },
};
let state = base, running = false;
function match(over = {}) {
  state = { ...base, ...over };
  ui.setInGame(true);
  ui.showScreen('none');
  ui.hud.keysHint(0);
  if (running) return;
  running = true;
  const loop = () => { ui.hud.update(state); requestAnimationFrame(loop); };
  loop();
}
const touch = () => ui.setTouchMode(true);

function effects() {
  const h = ui.hud;
  h.killfeed({ killer: 'Octave', killerColor: ALLY, victim: 'Sépia', victimColor: FOE, weapon: 'Dauphins' });
  h.killfeed({ killer: null, victim: 'Kraken Jr', victimColor: ALLY, weapon: 'le vide' });
  h.killfeed({ killer: 'Galaad', killerColor: ALLY, victim: 'Ventouse', victimColor: FOE, weapon: 'Requin', mine: true });
  h.confirmKill('Ventouse', FOE);
  h.streak(5, 'Déferlante');
  h.hitmarker(true);
  h.damage(-0.9);
  h.damageNumber(18);
}

function results(outcome, extra = {}) {
  const winnerTeam = { win: 1, lose: 2, tie: 0 }[outcome];
  ui.showResults({ rule: 1, mapName: 'Quai Azur', teamColors: TEAM_COLORS, percent: { win: [100, 83], lose: [61, 100], tie: [44, 44] }[outcome], winnerTeam, myTeam: 1, rows: ROWS,
    online: false, isHost: false, reward: { gained: 38, points: 53, family: 'Requin', unlocked: [] }, ...extra });
  ui.showScreen('results');
}

/* ------------------------------------------------------------------ scènes */

const SCENES = {
  loading() { ui.setLoading(0.62, 'Préparation des arènes…'); },
  title() { ui.showScreen('title'); },
  solo() { ui.showScreen('solo'); },
  online() { ui.setOnline({ status: 'available' }); ui.showScreen('online'); },
  'online-off'() { ui.setOnline({ status: 'unavailable', message: 'Le multijoueur ne répond pas. Joue contre des bots en attendant.' }); ui.showScreen('online'); },
  'lobby-host'() { ui.setOnline({ status: 'available' }); lobby(true); ui.showScreen('lobby'); },
  'lobby-guest'() { ui.setOnline({ status: 'available' }); lobby(false); ui.showScreen('lobby'); },
  settings() { ui.showScreen('title'); ui.showScreen('settings'); },
  controls() { ui.showScreen('title'); ui.showScreen('controls'); },
  'controls-pad'() { ui.showScreen('title'); ui.showScreen('controls'); ui._selectTab(1, true); },
  pause() { match(); ui.showScreen('pause'); },
  'results-win'() { results('win'); },
  'results-lose'() { results('lose', { online: true, reward: { gained: 21, points: 27, family: 'Requin', unlocked: [{ letter: 'B', name: 'Marteau' }] } }); },
  'results-tie'() { results('tie', { online: true, isHost: true, reward: { gained: 0, unlocked: [] } }); },
  hud() { match(); },
  'hud-start'() { match({ protect: true, health: 100, pressure: 1 }); ui.hud.keysHint(60000); ui.hud.bigMessage('Capture', 'Tiens le cercle central pendant 100 s cumulées.', 60000); },
  'hud-count'() { match(); ui.hud.bigMessage('3', '', 60000); },
  'hud-low'() { match({ health: 18, lowHealth: true, pressure: 0.08, pressureLow: true, weaponIndex: 2, charge: 0.7, spread: 0.9, aimName: 'Ventouse', fps: 58, online: true, pvp: { rule: 2, score: [41.2, 66.8], zone: 2 }, move: { name: 'Cloche', id: 'perle-b', charges: 0, max: 1, cd: 2, cdMax: 3 }, hero: 1 }); ui.hud.toast('Tu es maintenant l’hôte', 60000); },
  'hud-scores'() { match(); requestAnimationFrame(() => ui.hud.scoreboard(true, ROWS)); },
  'hud-death'() { match(); ui.hud.death({ killerName: 'Ventouse', weaponName: 'Requin', respawnIn: 3 }); ui.hud.death({ killerName: 'Ventouse', weaponName: 'Requin', respawnIn: 1.9 }); },
  'hud-spectator'() { match({ pvp: { rule: 0, score: [4, 6], zone: 0 }, lives: 0 }); ui.hud.death({ killerName: 'Ventouse', weaponName: 'Homard', eliminated: true, respawnIn: 0 }); },
  'hud-hint'() { match(); ui.setPointerHint(true); },
  'hud-touch'() { touch(); match(); },
  'hud-touch-low'() { touch(); SCENES['hud-low'](); },
  'hud-touch-start'() { touch(); SCENES['hud-start'](); },
  'pause-touch'() { touch(); SCENES.pause(); },
};

window.__fx = () => { if (sceneName === 'hud' || sceneName === 'hud-touch') effects(); };
window.__freeze = () => { for (const a of document.getAnimations()) a.pause(); };
window.__ready = false;

(SCENES[sceneName] || SCENES.title)();
document.fonts.ready.then(() => { window.__ready = true; });
