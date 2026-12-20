/**
 * Banc d'essai de l'interface : ?screen=<nom> (voir SCENES plus bas).
 * Expose window.__ui, window.__log (appels des handlers), window.__fx() (effets éphémères),
 * window.__freeze() (fige toutes les animations pour une capture stable).
 */
import '@fontsource-variable/fredoka';
import { UI } from '../src/ui/ui.js';

const P = new URLSearchParams(location.search);
const sceneName = P.get('screen') || 'title';
const log = (window.__log = []);

const TEAM_COLORS = ['#ff7a2f', '#3f7bff'];
const MAPS = [
  { id: 'lagon', name: 'Le Lagon', blurb: 'Deux bases de sable face à face, un grand astre d’algues au milieu. Parfait pour apprendre.' },
  { id: 'recif', name: 'Le Récif', blurb: 'Un récif corallien entouré de quatre îles flottantes. On se bat surtout dans les airs.' },
  { id: 'siphon', name: 'Le Siphon', blurb: 'Un trou noir aquatique au centre, des planètes en orbite autour. Peins vite, ne tombe pas.' },
];

let ui;
const handlers = {};
for (const k of ['onPlaySolo', 'onCreateRoom', 'onJoinRoom', 'onStartOnline', 'onLobbyOptions', 'onSelectWeapon', 'onLeaveRoom',
  'onResume', 'onQuitMatch', 'onRematch', 'onBackToMenu', 'onSettings', 'onRequestPointerLock', 'onUiSound', 'onTouch', 'onScreenChange']) {
  handlers[k] = (...a) => { log.push([k, ...a]); };
}
// Un peu de comportement de « jeu » pour que le banc soit navigable à la main
handlers.onPlaySolo = (o) => { log.push(['onPlaySolo', o]); ui.setInGame(true); ui.showScreen('none'); startHud(); };
handlers.onResume = () => { log.push(['onResume']); ui.showScreen('none'); };
handlers.onQuitMatch = () => { log.push(['onQuitMatch']); ui.setInGame(false); ui.showScreen('title'); };
handlers.onBackToMenu = () => { log.push(['onBackToMenu']); ui.showScreen('title'); };
handlers.onLeaveRoom = () => { log.push(['onLeaveRoom']); ui.showScreen('online'); };
handlers.onCreateRoom = (o) => { log.push(['onCreateRoom', o]); setTimeout(() => { lobby(true); ui.showScreen('lobby'); }, 300); };
handlers.onJoinRoom = (o) => { log.push(['onJoinRoom', o]); setTimeout(() => { lobby(false); ui.showScreen('lobby'); }, 300); };

ui = new UI(document.getElementById('ui'), handlers);
window.__ui = ui;
ui.setMaps(MAPS);
ui.setSettings({ sensitivity: 1.25, invertY: false, fov: 80, master: 0.8, music: 0.55, sfx: 0.9, quality: 'high', showFps: true, name: 'Galaad' });

/* ------------------------------------------------------------------ données d'exemple */

function lobby(isHost) {
  ui.setLobby({
    code: 'KRAB',
    teamColors: TEAM_COLORS,
    isHost,
    mapIndex: 1,
    difficulty: 1,
    status: isHost ? '' : 'L’hôte choisit la carte…',
    players: [
      { name: 'Galaad', color: '#ff7a2f', team: 1, weapon: 1, isHost, isMe: true, ping: isHost ? 0 : 48 },
      { name: 'Margaux', color: '#ff9b52', team: 1, weapon: 2, isHost: false, isMe: false, ping: 74 },
      { name: 'Théo-le-Calmar', color: '#3f7bff', team: 2, weapon: 0, isHost: !isHost, isMe: false, ping: 132 },
      { name: '<b>Pirate</b>', color: 'red;background:url(x)', team: 2, weapon: 6, isHost: false, isMe: false, ping: 210 },
      { name: 'Lou', color: '#ffb36b', team: 1, weapon: 5, isHost: false, isMe: false, ping: 59 },
    ],
  });
}

const ROWS = [
  { name: 'Galaad', color: '#ff7a2f', team: 1, weapon: 0, paint: 1840, kills: 6, deaths: 2, isMe: true, isBot: false, ping: 31 },
  { name: 'Bulle', color: '#ff9b52', team: 1, weapon: 1, paint: 2210, kills: 3, deaths: 4, isBot: true },
  { name: 'Sépia', color: '#ffb36b', team: 1, weapon: 2, paint: 960, kills: 5, deaths: 3, isBot: true },
  { name: 'Nautile', color: '#ff8a3d', team: 1, weapon: 5, paint: 1320, kills: 2, deaths: 5, isBot: true },
  { name: 'Moule Rouge', color: '#ffa25c', team: 1, weapon: 6, paint: 1010, kills: 3, deaths: 3, isBot: true },
  { name: 'Plancton', color: '#4f86ff', team: 2, weapon: 6, paint: 1222, kills: 3, deaths: 2, isBot: true },
  { name: 'Octave', color: '#3f7bff', team: 2, weapon: 2, paint: 1105, kills: 7, deaths: 4, isBot: true },
  { name: 'Kraken Jr', color: '#5d93ff', team: 2, weapon: 1, paint: 1990, kills: 2, deaths: 6, isBot: true },
  { name: 'Ventouse', color: '#2f6be8', team: 2, weapon: 0, paint: 1410, kills: 4, deaths: 4, isBot: true },
  { name: 'Gloups-le-Magnifique', color: '#6fa2ff', team: 2, weapon: 0, paint: 870, kills: 1, deaths: 5, isBot: false, ping: 88 },
];

function hudState(t, over = {}) {
  return {
    health: 72, maxHealth: 100, ink: 0.64, inkLow: false, bombCost: 0.55, special: 0.62, specialReady: false,
    weaponIndex: 0, weaponName: 'Gicleur', charge: null, swimming: false, rolling: false,
    timeLeft: 134 - t, myTeam: 1, teamColors: TEAM_COLORS,
    planets: [
      { t1: 0.42, t2: 0.18 }, { t1: 0.08, t2: 0.61 }, { t1: 0.36 + 0.05 * Math.sin(t), t2: 0.31 }, { t1: 0.12, t2: 0.1 }, { t1: 0, t2: 0 },
    ],
    team1: [
      { name: 'Galaad', alive: true, specialReady: false, isMe: true },
      { name: 'Bulle', alive: true, specialReady: true },
      { name: 'Sépia', alive: false },
      { name: 'Nautile', alive: true },
      { name: 'Moule Rouge', alive: true },
    ],
    team2: [
      { name: 'Octave', alive: true },
      { name: 'Kraken Jr', alive: false },
      { name: 'Ventouse', alive: true, specialReady: true },
      { name: 'Gloups', alive: true },
      { name: 'Plancton', alive: false },
    ],
    grapple: 'ready', aimName: 'Octave', aimColor: '#3f7bff', protect: false, lowHealth: false,
    fps: 60, online: false, players: 8, spread: 0.25,
    ...over,
  };
}

let hudOver = {};
let hudRunning = false;
function startHud(over = {}) {
  hudOver = over;
  if (hudRunning) return;
  hudRunning = true;
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    ui.hud.update(hudState(t, hudOver));
    requestAnimationFrame(loop);
  };
  loop();
}

function feed() {
  ui.hud.killfeed({ killer: 'Galaad', killerColor: '#ff7a2f', victim: 'Octave', victimColor: '#3f7bff', weapon: 'Gicleur', mine: true });
  ui.hud.killfeed({ killer: 'Ventouse', killerColor: '#3f7bff', victim: 'Sépia', victimColor: '#ffb36b', weapon: 'Tromblon', mine: false });
  ui.hud.killfeed({ killer: null, victim: 'Kraken Jr', victimColor: '#5d93ff', weapon: 'Trou noir', mine: false });
  ui.hud.killfeed({ killer: 'Bulle', killerColor: '#ff9b52', victim: 'Gloups-le-Magnifique', victimColor: '#6fa2ff', weapon: 'Harpon-charge', mine: false });
}

/* ------------------------------------------------------------------ scènes */

const SCENES = {
  loading() { ui.setLoading(0.62, 'Sculpture des planètes…'); },
  title() { ui.showScreen('title'); },
  solo() { ui.showScreen('solo'); },
  online() { ui.setOnline({ status: 'available' }); ui.showScreen('online'); },
  'online-off'() {
    ui.setOnline({ status: 'unavailable', message: 'Le multijoueur en ligne fonctionne dans la page publiée sur claude.ai, avec les personnes à qui tu la partages. Ici, joue contre des bots.' });
    ui.showScreen('online');
  },
  'online-checking'() { ui.setOnline({ status: 'checking', message: 'Recherche des salons…' }); ui.showScreen('online'); },
  'lobby-host'() { ui.setOnline({ status: 'available' }); lobby(true); ui.showScreen('lobby'); },
  'lobby-guest'() { ui.setOnline({ status: 'available' }); lobby(false); ui.showScreen('lobby'); },
  settings() { ui.showScreen('title'); ui.showScreen('settings'); },
  controls() { ui.showScreen('title'); ui.showScreen('controls'); },
  'controls-pad'() { ui.showScreen('title'); ui.showScreen('controls'); ui._selectTab(1, true); },
  'controls-touch'() { ui.showScreen('title'); ui.showScreen('controls'); ui._selectTab(2, true); },
  pause() { ui.setInGame(true); startHud(); ui.showScreen('none'); ui.showScreen('pause'); },
  'results-win'() {
    ui.showResults({ mapName: 'Le Récif', teamColors: TEAM_COLORS, percent: [48.6, 39.2], winnerTeam: 1, myTeam: 1, rows: ROWS, online: false, isHost: false });
    ui.showScreen('results');
  },
  'results-lose'() {
    ui.showResults({ mapName: 'Le Siphon', teamColors: TEAM_COLORS, percent: [31.4, 52.9], winnerTeam: 2, myTeam: 1, rows: ROWS, online: true, isHost: false });
    ui.showScreen('results');
  },
  'results-tie'() {
    ui.showResults({ mapName: 'Le Lagon', teamColors: TEAM_COLORS, percent: [44.1, 44.1], winnerTeam: 0, myTeam: 2, rows: ROWS, online: true, isHost: true });
    ui.showScreen('results');
  },
  hud() {
    ui.setInGame(true); ui.showScreen('none'); startHud();
    feed();
    ui.hud.toast('Planète prise !', 60000);
  },
  'hud-charge'() {
    ui.setInGame(true); ui.showScreen('none');
    startHud({ weaponIndex: 2, weaponName: 'Harpon-charge', charge: 0.7, spread: 0, aimName: 'Gloups', ink: 0.82, special: 1, specialReady: true, online: true, players: 6, grapple: 'hooked' });
  },
  'hud-swim'() {
    ui.setInGame(true); ui.showScreen('none');
    startHud({ weaponIndex: 5, weaponName: 'Mitraillette', swimming: true, ink: 0.35, aimName: null, special: 0.3, protect: true, timeLeft: 25, health: 100 });
  },
  'hud-roller'() {
    ui.setInGame(true); ui.showScreen('none');
    startHud({ weaponIndex: 1, weaponName: 'Rouleau', rolling: true, ink: 0.12, inkLow: true, health: 24, lowHealth: true, aimName: null, grapple: 'none', myTeam: 2 });
  },
  'hud-scores'() {
    ui.setInGame(true); ui.showScreen('none'); startHud();
    setTimeout(() => ui.hud.scoreboard(true, ROWS), 50);
  },
  'hud-death'() {
    ui.setInGame(true); ui.showScreen('none'); startHud({ health: 0 });
    ui.hud.death({ killerName: 'Octave', killerColor: '#3f7bff', weaponName: 'Harpon-charge', respawnIn: 4 });
    setTimeout(() => ui.hud.death({ killerName: 'Octave', killerColor: '#3f7bff', weaponName: 'Harpon-charge', respawnIn: 2.4 }), 60);
  },
  'hud-touch'() {
    ui.setInGame(true); ui.setTouchMode(true); ui.showScreen('none');
    startHud({ special: 1, specialReady: true, ink: 0.4, fps: null });
    feed();
  },
  'hud-hint'() { ui.setInGame(true); ui.showScreen('none'); startHud(); ui.setPointerHint(true); },
  'hud-countdown'() { ui.setInGame(true); ui.showScreen('none'); startHud({ timeLeft: 180 }); ui.hud.bigMessage('3', '', 60000); },
  'hud-start'() { ui.setInGame(true); ui.showScreen('none'); startHud({ timeLeft: 180 }); ui.hud.bigMessage('ENCRE !', 'Le Récif', 60000); },
};

/** Effets éphémères (indicateurs de dégâts, hitmarker) déclenchés juste avant une capture. */
window.__fx = () => {
  if (sceneName === 'hud') {
    ui.hud.damage(-0.9);
    ui.hud.damage(2.4);
    ui.hud.hitmarker(true);
  }
};
window.__freeze = () => { for (const a of document.getAnimations()) a.pause(); };
window.__scene = sceneName;
window.__ready = false;

(SCENES[sceneName] || SCENES.title)();
document.fonts.ready.then(() => { window.__ready = true; });
