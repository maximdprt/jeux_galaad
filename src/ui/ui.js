/**
 * Interface DOM de GRAVIPOULPE, d'après la planche docs/design : écrans de menu ici, HUD dans hud.js,
 * sélecteurs partagés dans choix.js.
 * Les données venant des joueurs (noms, couleurs) passent UNIQUEMENT par textContent ou safeColor() ;
 * innerHTML ne reçoit que des gabarits statiques.
 */
import './ui.css';
import './preparation.css';
import './hud.css';
import './maree.css';
import { DUEL, RULES } from '../game/pvp.js';
import { UNLOCK_AT } from '../game/skins.js';
import { TECHS, atoutOf } from '../game/moves.js';
import { teamPalette } from './couleurs.js';
import { RANGS, decrire, lireRang, niveau, rotation } from '../game/rang.js';
import { arenaArt, clamp01, cleanName, el, heroArt, poulpeArt, icon, refs, tpl, uid, weaponArt, weaponIndex, weaponInfo } from './dom.js';
import { DIFF_LABELS, TINTS, HeroPicker, TechPicker, OptionsForm, RULE_HINTS, WeaponPicker } from './choix.js';
import { DEFAULT_KEYS, RESERVED_KEYS, cleanKeys } from '../core/input.js';

const KEY_NAMES = { ShiftLeft: 'Maj', ShiftRight: 'Maj droite', Space: 'Espace', ControlLeft: 'Ctrl', ControlRight: 'Ctrl droite', AltLeft: 'Alt', AltRight: 'Alt Gr', Enter: 'Entrée', Backspace: 'Retour', CapsLock: 'Verr. maj' };
import { DEFAULT_TEAM_COLORS, Hud, byRank, playerRow, playerValues, setRowArt } from './hud.js';

const NAME_MAX = 14;
const DEFAULT_NAME = 'Poulpe';
const TEAM_SIZE = 5;
const DEFAULT_MAPS = [{ id: 'lagon', name: 'Quai Azur' }, { id: 'recif', name: 'Docks Corail' }, { id: 'siphon', name: 'Prisme Abyssal' }];
const DEFAULT_SETTINGS = { sensitivity: 1, scopeSens: 1, invertY: false, fov: 90, master: 0.8, music: 0.55, sfx: 0.9, showFps: false, graphismes: 'auto', name: '', moves: [0, 0, 0, 0, 0] };
const SCREENS = ['loading', 'title', 'ranked', 'solo', 'online', 'lobby', 'settings', 'controls', 'pause', 'results'];

const fmtNum = (v, d) => v.toFixed(d).replace('.', ',');
/** Nappe d'eau qui défile : une seule translation, faite par le compositeur. */
const HOULE = '<svg class="gp-houle" viewBox="0 0 1920 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20q40-18 80 0t80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0v40H0z"/></svg>';
const ECUSSON = '<svg viewBox="0 0 190 190"><path class="gp-ecusson__f" d="M95 6l27 30 40 4-4 41 26 32-34 23-10 40-41-12-41 12-10-40-34-23 26-32-4-41 40-4z"/><path class="gp-ecusson__p" d="M95 34c-30 0-46 22-42 48 3 20 12 30 12 46 0 8 8 10 11 3l5-12 5 20c2 8 12 8 14 0l2-10 4 10c3 7 12 6 13-2l3-16 6 10c4 6 12 3 11-5-1-15 6-26 8-44 3-26-13-48-52-48z"/><circle cx="78" cy="82" r="9"/><circle cx="112" cy="82" r="9"/></svg>';
const WORDMARK = '<span class="gp-wordmark">Gravi<b>poulpe</b></span>';

export class UI {
  constructor(root, handlers = {}) {
    this.root = root;
    this.h = handlers || {};
    this.maps = DEFAULT_MAPS;
    this.settings = { ...DEFAULT_SETTINGS };
    this.screen = null;
    this.backTarget = 'title';
    this.inGame = false;
    this.touchMode = false;
    this.lobbyState = null;
    this.onlineStatus = 'checking';
    this.weapon = 5;
    this.hero = 0;
    this.skinSrc = null;
    this.heroPickers = [];
    this.techPickers = [];
    this.weaponPickers = [];
    this.stages = {};
    this.keyLabels = { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyE: 'E', KeyF: 'F', KeyV: 'V', KeyC: 'C' };
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reducedMotion = !!mq?.matches;
    mq?.addEventListener?.('change', (e) => { this.reducedMotion = e.matches; });

    root.classList.add('gpui');
    root.dataset.screen = 'none';
    this.hud = new Hud(this);
    root.append(this.hud.root);
    this._buildLockHint();

    this.screens = {};
    this._buildLoading();
    this._buildTitle();
    this._buildRanked();
    this._buildSolo();
    this._buildOnline();
    this._buildLobby();
    this._buildSettings();
    this._buildControls();
    this._buildPause();
    this._buildResults();
    this.setMaps(DEFAULT_MAPS);
    this._syncLoadout();

    this._bindGlobal();
    this._fillSettings();
    this.setOnline({ status: 'checking' });
    this._detectLayout();
    this.showScreen('loading');
  }

  /** Écran affiché ('none' en jeu). */
  get currentScreen() { return this.screen; }

  /* ----------------------------- plomberie ----------------------------- */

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

  _screenEl(name, label, cls = '') {
    const s = el('section', `gp-screen gp-screen--${name} ${cls}`.trim());
    s.dataset.screen = name;
    s.setAttribute('aria-label', label);
    s.inert = true;
    this.screens[name] = s;
    this.root.append(s);
    return s;
  }

  _head(title, extra = '', backLabel = 'Retour') {
    return `<header class="gp-head"><button type="button" class="gp-back" data-ref="back" data-sound="back" aria-label="${backLabel}" title="${backLabel} (Échap)">${icon('back')}</button><h2 class="gp-h1">${title}</h2>${extra}</header>`;
  }

  _bindGlobal() {
    const root = this.root;
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const t = e.target.closest?.('button, .gp-wcard, .gp-opt, .gp-switch');
      if (!t || t === this._hoverEl || t.disabled || t.closest('.gp-touch, [inert]') || t.querySelector('input:disabled')) return;
      this._hoverEl = t;
      this._sound('uiHover');
    });
    root.addEventListener('pointerout', (e) => {
      if (this._hoverEl && !this._hoverEl.contains(e.relatedTarget)) this._hoverEl = null;
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (!b || b.disabled || b.closest('.gp-touch')) return;
      this._sound(b.dataset.sound === 'back' ? 'uiBack' : 'uiClick');
    });
    root.addEventListener('change', (e) => { if (e.target.matches?.('input[type=radio], input[type=checkbox]')) this._sound('uiClick'); });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      if (!this.screen || ['none', 'loading', 'title'].includes(this.screen)) return;
      e.preventDefault();
      this._sound('uiBack');
      this._back();
    });
  }

  _back() {
    switch (this.screen) {
      case 'solo': this.showScreen(this.ranked ? 'ranked' : 'title'); break;
      case 'ranked':
      case 'online': this.showScreen('title'); break;
      case 'settings':
      case 'controls': this.showScreen(this.backTarget || 'title'); break;
      case 'lobby': if (!this._emit('onLeaveRoom')) this.showScreen('online'); break;
      case 'pause': if (!this._emit('onResume')) this.showScreen('none'); break;
      case 'results': if (!this._emit('onBackToMenu')) this.showScreen('title'); break;
      default: break;
    }
  }

  async _detectLayout() {
    try {
      const map = await navigator.keyboard?.getLayoutMap?.();
      if (!map) return;
      for (const [code, v] of map) {
        if (/^[^\s]$/.test(v)) this.keyLabels[code] = v.toUpperCase();
      }
      this._keysChanged();
    } catch { /* API absente ou refusée : libellés par défaut */ }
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
    this.root.dataset.screen = name;
    if (name === 'solo' || name === 'online' || name === 'lobby') for (const p of this.weaponPickers) p.refresh();
    for (const key of SCREENS) {
      const s = this.screens[key], on = key === name;
      s.classList.toggle('is-active', on);
      s.inert = !on;
      if (on) { s.scrollTop = 0; const body = s.querySelector('.gp-body'); if (body) body.scrollTop = 0; }
    }
    if (name === 'title' || name === 'ranked') this._syncProfil();
    this._syncStage();
    if (name !== 'online' && name !== 'lobby') this._clearBusy();
    const ae = document.activeElement;
    const target = name === 'none' ? null : this.screens[name].querySelector('[data-autofocus]:not([disabled]):not([hidden])');
    if (target) requestAnimationFrame(() => { if (this.screen === name) target.focus({ preventScroll: true }); });
    else if (ae && this.root.contains(ae)) ae.blur();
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
    this.loadR.fill.style.transform = `translateX(${(v * 100 - 100).toFixed(1)}%)`;
    this.loadR.bar.setAttribute('aria-valuenow', Math.round(v * 100));
    if (text != null) this.loadR.text.textContent = String(text);
  }

  setMaps(maps) {
    if (!Array.isArray(maps) || !maps.length) return;
    this.maps = maps;
    for (const o of [this.soloOpts, this.onlineOpts, this.lobbyOpts]) o.setMaps(maps);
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
    if (!on) this.hud.releaseTouch();
  }

  /* ----------------------------- poulpe, mouvement, arme : un seul choix pour tous les écrans ----------------------------- */

  /** Branche la progression des skins (lecture seule) et rafraîchit les sélecteurs. */
  setSkins(src) {
    this.skinSrc = src;
    for (const p of this.weaponPickers) p.refresh();
  }

  skinOf(type) { return this.skinSrc?.(type)?.chosen | 0; }
  techOf(hero) { return this.settings.techs?.[hero] | 0; }

  /** Nom affiché de la touche d'une action, selon le clavier du joueur. */
  keyName(action) {
    const code = cleanKeys(this.settings.keys)[action];
    return this.keyLabels[code] ?? KEY_NAMES[code] ?? code.replace(/^(Key|Digit|Numpad)/, '');
  }

  _heroPicker() {
    const p = new HeroPicker((h) => { this.hero = h; this._syncLoadout(); });
    this.heroPickers.push(p);
    return p.root;
  }

  _techPicker(opts) {
    const p = new TechPicker((hero, variant) => this._pickTech(hero, variant), { ...opts, key: (n) => this.keyName(n) });
    this.techPickers.push(p);
    return p.root;
  }

  _weaponPicker(onChange) {
    const p = new WeaponPicker({
      skins: {
        info: (t) => (this.skinSrc ? this.skinSrc(t) : null),
        pick: (t, s) => {
          const f = this.h.onSelectSkin;
          if (typeof f !== 'function' || !f(t, s)) return false;
          for (const q of this.weaponPickers) q.refresh();
          this._syncStage();
          return true;
        },
      },
      onChange: (w) => { this._setWeapon(w); onChange?.(w); },
      key: (n) => this.keyName(n),
    });
    this.weaponPickers.push(p);
    return p;
  }

  _pickTech(hero, variant) {
    this.stage3d?.tech(TECHS[hero][variant].id);
    this.settings.techs = [0, 1, 2, 3, 4].map((h) => (h === hero ? variant : this.techOf(h)));
    this._syncLoadout();
    // sans gestionnaire dédié dans le jeu, le choix est tout de même enregistré avec les réglages
    if (!this._emit('onSelectMove', hero, variant)) this._emit('onSettings', { ...this.settings });
  }

  /* ----------------------------- décor et poulpe en 3D ----------------------------- */

  /** Décor de la préparation : l'arène choisie, et la place du poulpe. */
  _stageEl(name) {
    const s = this.stages[name] = tpl('<div class="gp-stage" aria-hidden="true"><i class="gp-stage__bg"></i><i class="gp-stage__bg"></i><img class="gp-stage__still" alt=""></div>');
    return s;
  }

  _opts(name = this.screen) { return name === 'online' ? this.onlineOpts : this.ranked ? { get: () => this._tour } : this.soloOpts; }

  /**
   * Met la scène à jour. Le jeu fournit createStage(toile) → { set, tech, show } ; sans lui (banc de test,
   * WebGL refusé), le portrait du poulpe prend la place du modèle.
   */
  _syncStage() {
    const el3 = this.stages[this.screen];
    if (!el3) { this.stage3d?.show(false); return; }
    const map = (this.maps[this._opts().get().mapIndex] || this.maps[0]).id;
    if (el3.dataset.map !== map) {
      const [a, b] = el3.querySelectorAll('.gp-stage__bg');
      const next = a.classList.contains('is-on') ? b : a;
      next.style.backgroundImage = `url("${arenaArt(map)}")`;
      a.classList.toggle('is-on', next === a);
      b.classList.toggle('is-on', next === b);
      el3.dataset.map = map;
    }
    if (this.stage3d === undefined) {
      this.stage3d = null;
      if (this.h.createStage) {
        const canvas = el('canvas', 'gp-stage__3d');
        el3.append(canvas);
        try { this.stage3d = this.h.createStage(canvas, { still: this.reducedMotion }); this.stageCanvas = canvas; } catch (err) { canvas.remove(); console.warn('[UI] vestiaire 3D indisponible', err); }
      }
    }
    el3.classList.toggle('is-3d', !!this.stage3d);
    if (!this.stage3d) { el3.querySelector('.gp-stage__still').src = heroArt(this.hero); return; }
    if (this.stageCanvas.parentNode !== el3) el3.append(this.stageCanvas);
    this.stage3d.set({ hero: this.hero, weapon: this.weapon, skin: this.skinOf(this.weapon), map });
    this.stage3d.show(true);
  }

  _syncLoadout() {
    for (const p of this.heroPickers) p.set(this.hero);
    for (const p of this.techPickers) p.set(this.hero, this.techOf(this.hero));
    for (const k of ['solo', 'online']) this.screens[k]?.querySelector('.gp-page--prep')?.style.setProperty('--tint', TINTS[this.hero]);
    this._syncStage();
  }

  _setWeapon(w) {
    const neuf = this.weapon !== weaponIndex(w);
    this.weapon = weaponIndex(w);
    for (const p of this.weaponPickers) if (p.value !== this.weapon) p.set(this.weapon);
    this._syncStage();
    if (neuf) this.stage3d?.tech(atoutOf(this.weapon).id); // il montre sa capacité
  }

  /* ----------------------------- chargement ----------------------------- */

  _buildLoading() {
    const s = this._screenEl('loading', 'Chargement');
    s.append(tpl(`<div class="gp-loading">${WORDMARK}
  <div class="gp-progress" data-ref="bar" role="progressbar" aria-label="Chargement" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i data-ref="fill"></i></div>
  <p data-ref="text">Remplissage de l’océan…</p></div>`));
    this.loadR = refs(s);
    this.setLoading(0);
  }

  /* ----------------------------- titre ----------------------------- */

  _buildTitle() {
    const s = this._screenEl('title', 'Menu principal');
    s.append(tpl(`<div class="gp-title"><div class="gp-title__art" aria-hidden="true"></div>
  <div class="gp-title__col">
    <h1 aria-label="Gravipoulpe">${WORDMARK}</h1>
    <p class="gp-title__tag">Bataille d’eau à cinq contre cinq</p>
    <nav aria-label="Menu principal">
      <button type="button" class="gp-mode-c gp-mode-c--rang" data-ref="ranked" data-autofocus>${HOULE}<span class="gp-mode-c__t"><b>Compétitif</b><span data-ref="tour"></span></span><span class="gp-ecusson" data-ref="ecusson" aria-hidden="true">${ECUSSON}</span></button>
      <div class="gp-row"><button type="button" class="gp-mode-c gp-mode-c--ligne" data-ref="online"><span class="gp-mode-c__t"><b>En ligne</b><span>Avec tes amis</span></span></button><button type="button" class="gp-mode-c gp-mode-c--bots" data-ref="solo"><span class="gp-mode-c__t"><b>Contre les bots</b><span>5 contre 5</span></span></button><button type="button" class="gp-mode-c gp-mode-c--duel" data-ref="duel"><span class="gp-mode-c__t"><b>Duel</b><span>1 contre 1, pour t’entraîner</span></span></button></div>
      <div class="gp-row"><button type="button" class="gp-btn gp-btn--navy" data-ref="range">Stand de tir</button><button type="button" class="gp-btn gp-btn--navy" data-ref="settings">Réglages</button><button type="button" class="gp-btn gp-btn--navy" data-ref="controls">Commandes</button></div>
    </nav>
    <button type="button" class="gp-profil" data-ref="profil" aria-label="Changer de poulpe et d’arme"><img data-ref="tete" alt=""><span class="gp-profil__t"><b data-ref="nom"></b><span><i class="gp-rang" data-ref="rang"></i><span data-ref="pts"></span></span></span><img class="gp-profil__arme" data-ref="arme" alt=""></button>
  </div></div>`));
    const r = this.titleR = refs(s);
    for (const k of ['ranked', 'online', 'settings', 'controls']) r[k].addEventListener('click', () => this.showScreen(k));
    r.solo.addEventListener('click', () => { if (this.soloOpts.get().rule === DUEL) this.soloOpts.set({ rule: 1 }); this._prepare(false); });
    r.duel.addEventListener('click', () => { this.soloOpts.set({ rule: DUEL }); this._prepare(false); });
    r.profil.addEventListener('click', () => this._prepare(false, 'poulpe'));
    r.range.addEventListener('click', () => { this._lock(); this._emit('onPlaySolo', { range: true, name: this.settings.name || DEFAULT_NAME, hero: this.hero, weapon: this.weapon }); });
  }

  /** Ouvre la préparation : `ranked` impose le mode, la carte et le niveau de la rotation. */
  _prepare(ranked, onglet = ranked ? 'poulpe' : 'partie') {
    this.ranked = ranked;
    this.screens.solo.firstElementChild.classList.toggle('is-ranked', ranked);
    if (ranked) { const t = rotation(); this._tour = { rule: t.rule, mapIndex: t.mapIndex, difficulty: niveau(lireRang()) }; }
    this.tab(onglet, 'solo');
    this.showScreen('solo');
  }

  /** Onglet de la préparation (grand écran ; sur téléphone tout se suit). */
  tab(nom, ecran = this.screen) {
    const page = this.screens[ecran]?.querySelector('.gp-page--prep'); if (!page) return;
    page.dataset.tab = nom;
    for (const b of page.querySelectorAll('.gp-onglets button')) b.setAttribute('aria-pressed', String(b.dataset.tab === nom));
    this.stage3d?.reveille?.();
  }
  _onglets(noms) { return `<div class="gp-onglets" role="group" aria-label="Étapes">${noms.map(([id, l]) => `<button type="button" data-tab="${id}" aria-pressed="false">${l}</button>`).join('')}</div>`; }
  _bindOnglets(ecran, premier) { for (const b of this.screens[ecran].querySelectorAll('.gp-onglets button')) b.addEventListener('click', () => this.tab(b.dataset.tab, ecran)); this.tab(premier, ecran); }

  /** Carte du joueur, rang et rotation : relus à chaque passage par l'accueil. */
  _syncProfil() {
    const r = this.titleR, d = decrire(lireRang()), t = rotation(), q = this.rankedR;
    const reste = Math.max(1, Math.ceil((t.fin - Date.now()) / 60e3)), encore = reste >= 60 ? `${Math.floor(reste / 60)} h ${String(reste % 60).padStart(2, '0')}` : `${reste} min`;
    const carte = (i) => cleanName((this.maps[i] || this.maps[0]).name, 40);
    r.tete.src = heroArt(this.hero); r.arme.src = weaponArt(this.weapon, this.skinOf(this.weapon)); r.nom.textContent = this.settings.name || DEFAULT_NAME;
    r.rang.textContent = d.nom; r.pts.textContent = `${d.dans} sur ${d.sur}`;
    r.tour.textContent = `${RULES[t.rule]}, ${carte(t.mapIndex)}, encore ${encore}`;
    q.mode.textContent = RULES[t.rule]; q.carte.textContent = `${carte(t.mapIndex)}, ${RULE_HINTS[t.rule]}`; q.reste.textContent = `Change dans ${encore}`;
    q.fond.style.backgroundImage = `url("${arenaArt((this.maps[t.mapIndex] || this.maps[0]).id)}")`;
    q.rang.textContent = d.nom; q.pts.textContent = `${d.dans} sur ${d.sur}`; q.jauge.style.transform = `translateX(${(d.dans / d.sur * 100 - 100).toFixed(1)}%)`;
    [...q.rangs.children].forEach((e, i) => { e.classList.toggle('is-on', i === d.index); e.classList.toggle('is-fait', i < d.index); });
    q.suite.replaceChildren(...[1, 2].map((k) => { const n = rotation(Date.now(), k), li = tpl('<li><img alt=""><span><b></b><span></span></span></li>'); li.querySelector('img').src = arenaArt((this.maps[n.mapIndex] || this.maps[0]).id, true); li.querySelector('b').textContent = RULES[n.rule]; li.querySelector('span > span').textContent = `${carte(n.mapIndex)}, ${new Date(n.debut).getHours()} h`; return li; }));
  }

  _buildRanked() {
    const s = this._screenEl('ranked', 'Compétitif');
    s.append(tpl(`<div class="gp-comp"><div class="gp-comp__haut"><i data-ref="fond"></i>${HOULE}</div>
  <button type="button" class="gp-back" data-ref="back" data-sound="back" aria-label="Retour" title="Retour (Échap)">${icon('back')}</button>
  <div class="gp-comp__tour"><h2 data-ref="mode"></h2><p data-ref="carte"></p></div><p class="gp-comp__reste" data-ref="reste"></p>
  <section class="gp-comp__suite"><h3>Ensuite</h3><ul data-ref="suite"></ul></section>
  <section class="gp-comp__rang"><span class="gp-ecusson" aria-hidden="true">${ECUSSON}</span><div><p class="gp-comp__nom"><b data-ref="rang"></b><span data-ref="pts"></span></p><div class="gp-eau"><i data-ref="jauge">${HOULE}</i></div><ol data-ref="rangs">${RANGS.map((n) => `<li>${n}</li>`).join('')}</ol></div></section>
  <button type="button" class="gp-go" data-ref="jouer" data-autofocus>Jouer</button></div>`));
    const r = this.rankedR = refs(s);
    r.back.addEventListener('click', () => this._back());
    r.jouer.addEventListener('click', () => this._prepare(true));
  }

  /* ----------------------------- nom ----------------------------- */

  _nameField() {
    const id = uid('name');
    return `<div class="gp-name"><label class="gp-label" for="${id}">Ton nom</label><input id="${id}" class="gp-input" data-ref="name" type="text" maxlength="${NAME_MAX}" autocomplete="nickname" spellcheck="false" placeholder="${DEFAULT_NAME}"></div>`;
  }

  _bindName(input) {
    input.addEventListener('change', () => {
      const n = cleanName(input.value, NAME_MAX);
      if (n === this.settings.name) return;
      this.settings.name = n;
      this._syncNames(input);
      this._emit('onSettings', { ...this.settings });
    });
  }

  _syncNames(except) {
    for (const i of [this.soloR.name, this.onlineR.name]) if (i !== except) i.value = this.settings.name || '';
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

  _choice(form, name) {
    return { name: this._readName(name), ...form.get(), hero: this.hero, weapon: this.weapon };
  }

  /* ----------------------------- préparation ----------------------------- */

  _buildSolo() {
    const s = this._screenEl('solo', 'Prépare ton poulpe');
    s.append(tpl(`<form class="gp-page gp-page--prep" data-ref="form" novalidate autocomplete="off">
  ${this._head('Prépare ton poulpe', this._onglets([['partie', 'Partie'], ['poulpe', 'Poulpe'], ['arme', 'Arme']]))}
  <svg class="gp-dock" viewBox="0 0 1920 330" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40q40-24 80 0t80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0v290H0z"/></svg>
  <div class="gp-body" data-ref="body"><div class="gp-party" data-ref="party">${this._nameField()}</div></div>
  <footer class="gp-foot" data-ref="foot"><button class="gp-btn gp-btn--sand gp-foot__alt" type="button" data-ref="range">Stand de tir</button><button type="submit" class="gp-btn gp-btn--go gp-btn--xl" data-autofocus>C'est parti</button></footer>
</form>`));
    const r = this.soloR = refs(s);
    this.soloWeapon = this._weaponPicker();
    this.soloOpts = new OptionsForm({ onChange: () => this._syncStage() });
    r.party.append(this.soloOpts.root);
    r.party.before(this._stageEl('solo'), this._heroPicker(), this._techPicker(), this.soloWeapon.root);
    this._bindName(r.name);
    this._bindOnglets('solo', 'partie');
    r.back.addEventListener('click', () => this._back());
    r.range.addEventListener('click', () => {
      this._lock();
      this._emit('onPlaySolo', { range: true, name: this._readName(r.name), hero: this.hero, weapon: this.weapon });
    });
    r.form.addEventListener('submit', (e) => {
      e.preventDefault();
      this._lock();
      this._emit('onPlaySolo', this.ranked ? { ...this._choice(this.soloOpts, r.name), ...this._tour, ranked: true } : this._choice(this.soloOpts, r.name));
    });
  }

  /* ----------------------------- en ligne ----------------------------- */

  _buildOnline() {
    const s = this._screenEl('online', 'Multijoueur en ligne');
    const cid = uid('code');
    s.append(tpl(`<form class="gp-page gp-page--prep gp-page--online" data-ref="form" novalidate autocomplete="off">
  ${this._head('Multijoueur', this._onglets([['partie', 'Salon'], ['poulpe', 'Poulpe'], ['arme', 'Arme']]))}
  <svg class="gp-dock" viewBox="0 0 1920 330" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40q40-24 80 0t80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0 80 0v290H0z"/></svg>
  <div class="gp-body" data-ref="body"><div class="gp-party" data-ref="party">
    <p class="gp-status" data-ref="status" data-status="checking" role="status"><span data-ref="statusIc"></span><span data-ref="statusText"></span></p>
    ${this._nameField()}
    <section class="gp-join" data-ref="joinCard" aria-label="Rejoindre un salon">
      <label class="gp-label" for="${cid}">Code d’un ami</label>
      <div class="gp-row"><input id="${cid}" class="gp-input gp-input--code" data-ref="code" type="text" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD"><button type="button" class="gp-btn gp-btn--navy" data-ref="join" disabled><span data-ref="joinTxt">Rejoindre</span></button></div>
    </section>
    <section class="gp-create" data-ref="createCard" aria-label="Créer un salon"></section>
  </div></div>
  <footer class="gp-foot"><button type="button" class="gp-btn gp-btn--go gp-btn--lg" data-ref="create"><span data-ref="createTxt">Créer un salon</span></button></footer>
</form>`));
    const r = this.onlineR = refs(s);
    this.onlineWeapon = this._weaponPicker();
    this.onlineOpts = new OptionsForm({ compact: true, onChange: () => this._syncStage() });
    r.createCard.append(this.onlineOpts.root);
    r.party.before(this._stageEl('online'), this._heroPicker(), this._techPicker(), this.onlineWeapon.root);
    this._bindName(r.name);
    this._bindOnglets('online', 'partie');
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
      this._emit('onCreateRoom', this._choice(this.onlineOpts, r.name));
    });
    r.join.addEventListener('click', () => {
      if (this.onlineStatus !== 'available' || r.code.value.length !== 4) return;
      this._setBusy(r.join, r.joinTxt, 'Connexion…');
      this._emit('onJoinRoom', { name: this._readName(r.name), code: r.code.value, hero: this.hero, weapon: this.weapon });
    });
    r.form.addEventListener('submit', (e) => { e.preventDefault(); if (!r.create.disabled) r.create.click(); });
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
    const status = this.onlineStatus = st?.status || 'checking';
    const r = this.onlineR;
    r.status.dataset.status = status;
    r.statusText.textContent = (st?.message ? String(st.message) : '') || (status === 'checking'
      ? 'Vérification du multijoueur…'
      : status === 'available'
        ? 'Crée un salon ou entre le code d’un ami.'
        : 'Le multijoueur n’est pas disponible ici. Joue contre des bots.');
    r.statusIc.innerHTML = status === 'checking' ? '<i class="gp-spin"></i>' : icon(status === 'available' ? 'wifi' : 'info');
    const off = status !== 'available';
    this.onlineOpts.setDisabled(off);
    r.code.disabled = off;
    this._clearBusy();
  }

  /* ----------------------------- salon ----------------------------- */

  _buildLobby() {
    const s = this._screenEl('lobby', 'Salon en ligne');
    s.append(tpl(`<div class="gp-page gp-page--lobby">
  ${this._head('Salon', `<div class="gp-codebar"><span class="gp-label">Code à partager</span><div class="gp-code" data-ref="code" role="img"></div><button type="button" class="gp-btn gp-btn--navy" data-ref="copy"><span data-ref="copyIc">${icon('copy')}</span><span data-ref="copyTxt">Copier</span></button></div>`, 'Quitter le salon')}
  <svg class="gp-vague" viewBox="0 0 1440 810" preserveAspectRatio="none" aria-hidden="true"><path class="gp-vague__a" d="M0 0h740q-40 66 0 132t0 132 0 132 0 132 0 132 0 150H0z"/><path class="gp-vague__b" d="M1440 0H740q-40 66 0 132t0 132 0 132 0 132 0 132 0 150h700z"/></svg>
  <div class="gp-body">
    <div class="gp-lteams" data-ref="teams"></div>
    <div class="gp-lbas"><button type="button" class="gp-lmode" data-ref="modeBtn" aria-expanded="false"><img data-ref="modeImg" alt=""><span><b data-ref="modeT"></b><span data-ref="modeC"></span></span></button><button type="button" class="gp-lmode" data-ref="kitBtn" aria-expanded="false"><img data-ref="kitImg" alt=""><span><b>Mon arme</b><span data-ref="kitT"></span></span></button></div>
    <div class="gp-loadout" data-ref="loadout"></div>
    <div class="gp-party" data-ref="party"><dl class="gp-ro" data-ref="read"></dl></div>
  </div>
  <footer class="gp-foot"><p class="gp-foot__status" data-ref="status" role="status"></p><button type="button" class="gp-btn gp-btn--go gp-btn--lg" data-ref="start" data-autofocus>Lancer la partie</button><p class="gp-wait" data-ref="wait"><i class="gp-spin"></i><span data-ref="waitTxt"></span></p></footer>
</div>`));
    const r = this.lobbyR = refs(s);
    this.lobbyWeapon = this._weaponPicker((w) => this._emit('onSelectWeapon', w));
    this.lobbyOpts = new OptionsForm({ compact: true, onChange: (v) => this._emit('onLobbyOptions', v) });
    r.loadout.append(this.lobbyWeapon.root, this._techPicker({ compact: true }));
    r.party.prepend(this.lobbyOpts.root);
    r.back.addEventListener('click', () => this._back());
    const ouvre = (b, cls) => b.addEventListener('click', () => { const p = s.firstElementChild, on = !p.classList.contains(cls); p.classList.remove('has-mode', 'has-kit'); p.classList.toggle(cls, on); r.modeBtn.setAttribute('aria-expanded', String(on && cls === 'has-mode')); r.kitBtn.setAttribute('aria-expanded', String(on && cls === 'has-kit')); });
    ouvre(r.modeBtn, 'has-mode'); ouvre(r.kitBtn, 'has-kit');
    r.start.addEventListener('click', () => { this._lock(); this._emit('onStartOnline'); });
    r.copy.addEventListener('click', () => this._copyCode());
  }

  async _copyCode() {
    const r = this.lobbyR, code = this._lobbyCode;
    if (!code) return;
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch {
      getSelection()?.selectAllChildren(r.code); // presse-papiers refusé : le code reste sélectionné
    }
    r.copyTxt.textContent = ok ? 'Copié' : 'Ctrl+C';
    r.copyIc.innerHTML = icon(ok ? 'check' : 'copy');
    clearTimeout(this._copyT);
    this._copyT = setTimeout(() => { r.copyTxt.textContent = 'Copier'; r.copyIc.innerHTML = icon('copy'); }, 1800);
  }

  setLobby(l) {
    if (!l) return;
    this.lobbyState = l;
    const r = this.lobbyR;
    this._clearBusy();
    const code = this._lobbyCode = String(l.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (r.code.dataset.code !== code) {
      r.code.dataset.code = code;
      r.code.replaceChildren(...Array.from(code.padEnd(4, '·'), (ch) => el('span', null, ch)));
      r.code.setAttribute('aria-label', 'Code ' + code.split('').join(' '));
    }

    const colors = Array.isArray(l.teamColors) ? l.teamColors : DEFAULT_TEAM_COLORS;
    const players = Array.isArray(l.players) ? l.players : [];
    const me = players.find((p) => p.isMe);
    const myTeam = me?.team === 2 ? 2 : 1;
    r.teams.replaceChildren(...[myTeam, 3 - myTeam].map((team) => this._teamCard(team, players, colors, team === myTeam)));
    if (me?.weapon != null) this._setWeapon(me.weapon);

    const host = !!l.isHost, page = r.teams.closest('.gp-page');
    page.style.setProperty('--ta', teamPalette(colors[myTeam - 1], DEFAULT_TEAM_COLORS[0]).fill); page.style.setProperty('--tb', teamPalette(colors[2 - myTeam], DEFAULT_TEAM_COLORS[1]).fill);
    const carte = this.maps[l.mapIndex] || this.maps[0];
    r.modeImg.src = arenaArt(carte.id, true); r.modeT.textContent = RULES[l.rule] || RULES[0]; r.modeC.textContent = cleanName(carte.name, 40); r.modeBtn.disabled = !host;
    r.kitImg.src = weaponArt(this.weapon, this.skinOf(this.weapon)); r.kitT.textContent = weaponInfo(this.weapon).name;
    this.lobbyOpts.set({ rule: l.rule, mapIndex: l.mapIndex, difficulty: l.difficulty });
    this.lobbyOpts.root.hidden = !host;
    r.read.hidden = host;
    if (!host) this._renderLobbyRead();
    const wasHost = !r.start.hidden;
    r.start.hidden = !host;
    r.wait.hidden = host;
    if (host && !wasHost && this.screen === 'lobby') requestAnimationFrame(() => r.start.focus({ preventScroll: true }));
    r.status.textContent = host && l.status ? String(l.status) : '';
    r.waitTxt.textContent = l.status ? String(l.status) : 'En attente de l’hôte…';
  }

  _teamCard(team, players, colors, mine) {
    const pal = teamPalette(colors[team - 1], DEFAULT_TEAM_COLORS[team - 1]);
    const members = players.filter((p) => (p.team === 2 ? 2 : 1) === team).slice(0, TEAM_SIZE);
    const sec = el('section', 'gp-lteam');
    sec.style.setProperty('--tc', pal.fill);
    sec.style.setProperty('--tc-ink', pal.ink);
    const h = el('h3', 'gp-lteam__h');
    h.append(el('span', null, mine ? 'Ton équipe' : 'Équipe adverse'), el('span', null, members.length + ' sur ' + TEAM_SIZE));
    const ul = el('ul');
    for (let i = 0; i < TEAM_SIZE; i++) {
      const p = members[i];
      const li = el('li', p ? (p.isMe ? 'is-me' : '') : 'is-bot');
      ul.append(li);
      if (!p) { li.append(el('span', 'gp-nm', 'Bot')); continue; }
      if (p.hero != null) li.append(tpl(`<img class="is-hero" alt="" src="${heroArt(p.hero)}">`));
      const w = weaponInfo(p.weapon);
      const img = tpl(`<img alt="${w.name}" title="${w.name}" src="${weaponArt(w.idx)}">`);
      li.append(el('span', 'gp-nm', cleanName(p.name, 18) || DEFAULT_NAME));
      if (p.isHost) li.append(el('span', 'gp-tag', 'hôte'));
      if (p.isMe) li.append(el('span', 'gp-tag', 'toi'));
      if (p.ping != null && !p.isMe) li.append(el('span', 'gp-ping', Math.round(p.ping) + ' ms'));
      li.append(img);
    }
    sec.append(h, ul);
    return sec;
  }

  _renderLobbyRead() {
    const v = this.lobbyOpts.get();
    const rows = [['Mode', `${RULES[v.rule]}, ${RULE_HINTS[v.rule]}`], ['Carte', cleanName((this.maps[v.mapIndex] || this.maps[0]).name, 40)], ['Bots', DIFF_LABELS[v.difficulty]]];
    this.lobbyR.read.replaceChildren(...rows.flatMap(([a, b]) => [el('dt', null, a), el('dd', null, b)]));
  }

  /* ----------------------------- réglages ----------------------------- */

  _buildSettings() {
    const s = this._screenEl('settings', 'Réglages');
    const u = uid('set');
    const range = (key, label, min, max, step) => `<div class="gp-range"><label for="${u}-${key}">${label}</label><output data-ref="${key}Out" for="${u}-${key}"></output><input id="${u}-${key}" data-ref="${key}" type="range" min="${min}" max="${max}" step="${step}"></div>`;
    const sw = (key, label) => `<label class="gp-switch"><span>${label}</span><input class="gp-sr" type="checkbox" role="switch" data-ref="${key}"><i aria-hidden="true"></i></label>`;
    s.append(tpl(`<form class="gp-page gp-page--plain" data-ref="form" novalidate autocomplete="off">
  ${this._head('Réglages')}
  <div class="gp-body gp-settings">
    <section class="gp-card"><h3 class="gp-h3">Caméra</h3>${range('sensitivity', 'Sensibilité', 0.2, 3, 0.01)}${range('scopeSens', 'Sensibilité dans la lunette', 0.3, 2, 0.01)}${range('fov', 'Champ de vision', 60, 100, 1)}${sw('invertY', 'Inverser l’axe vertical')}</section>
    <section class="gp-card"><h3 class="gp-h3">Son</h3>${range('master', 'Volume général', 0, 1, 0.01)}${range('music', 'Musique', 0, 1, 0.01)}${range('sfx', 'Effets', 0, 1, 0.01)}</section>
    <section class="gp-card"><h3 class="gp-h3">Affichage</h3><div class="gp-gfx" role="radiogroup" aria-label="Graphismes" data-ref="gfx">${[['auto', 'Auto'], ['leger', 'Léger'], ['beau', 'Beau']].map(([v, l]) => `<label class="gp-opt"><input class="gp-sr" type="radio" name="${u}-gfx" value="${v}"><span>${l}</span></label>`).join('')}</div><p class="gp-gfx__txt">Ça saccade ? Choisis Léger. Pris en compte à la prochaine partie.</p>${sw('showFps', 'Afficher les images par seconde')}</section>
  </div>
  <footer class="gp-foot"><button type="submit" class="gp-btn gp-btn--navy gp-btn--lg" data-sound="back" data-autofocus>Terminé</button></footer>
</form>`));
    const r = this.setR = refs(s);
    const pct = (v) => Math.round(v * 100) + '\u202f%';
    this._fmtSet = { sensitivity: (v) => fmtNum(v, 2), scopeSens: (v) => '× ' + fmtNum(v, 2), fov: (v) => Math.round(v) + '°', master: pct, music: pct, sfx: pct };
    for (const key of Object.keys(this._fmtSet)) {
      r[key].addEventListener('input', () => {
        this.settings[key] = +r[key].value;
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
    r.gfx.addEventListener('change', (e) => { this.settings.graphismes = e.target.value; this._emit('onSettings', { ...this.settings }); });
    r.back.addEventListener('click', () => this._back());
    r.form.addEventListener('submit', (e) => { e.preventDefault(); this._back(); });
  }

  /** Le navigateur dessine sans la carte graphique : aucune optimisation ne rattrape ça, il faut le dire. */
  alerteCarte() {
    const a = tpl('<div class="gp-alerte" role="alert"><p><b>Ton navigateur n’utilise pas ta carte graphique.</b> Le jeu va ramer. Dans Chrome ou Edge : Paramètres, Système, active « Utiliser l’accélération graphique », puis relance le navigateur.</p><button type="button" class="gp-btn gp-btn--navy">J’ai compris</button></div>');
    a.querySelector('button').addEventListener('click', () => a.remove());
    this.screens.title.append(a);
  }

  _paintRange(key) {
    const inp = this.setR[key], min = +inp.min;
    inp.style.setProperty('--p', (clamp01((+inp.value - min) / (+inp.max - min)) * 100).toFixed(1) + '%');
    this.setR[key + 'Out'].textContent = this._fmtSet[key](+inp.value);
  }

  setSettings(s) {
    if (!s) return;
    Object.assign(this.settings, s);
    this._fillSettings();
    this._keysChanged();
    this._syncLoadout();
  }

  _fillSettings() {
    const r = this.setR, st = this.settings;
    for (const key of Object.keys(this._fmtSet)) {
      if (st[key] != null) r[key].value = st[key];
      this._paintRange(key);
    }
    r.invertY.checked = !!st.invertY;
    r.showFps.checked = !!st.showFps;
    for (const i of r.gfx.querySelectorAll('input')) i.checked = i.value === (st.graphismes || 'auto');
    st.name = cleanName(st.name, NAME_MAX);
    this._syncNames(null);
  }

  /* ----------------------------- commandes ----------------------------- */

  _buildControls() {
    const s = this._screenEl('controls', 'Commandes');
    const u = uid('tab');
    const tabs = ['Clavier et souris', 'Manette', 'Tactile'];
    s.append(tpl(`<div class="gp-page gp-page--plain">
  ${this._head('Commandes')}
  <div class="gp-body">
    <div class="gp-tabs" role="tablist" aria-label="Type de commandes" data-ref="tabs">${tabs.map((lab, i) => `<button type="button" role="tab" id="${u}-t${i}" aria-controls="${u}-p${i}">${lab}</button>`).join('')}</div>
    ${tabs.map((_, i) => `<div role="tabpanel" id="${u}-p${i}" aria-labelledby="${u}-t${i}" data-ref="panel${i}"></div>`).join('')}
  </div>
</div>`));
    const r = this.ctrlR = refs(s);
    r.back.addEventListener('click', () => this._back());
    this.tabBtns = [...r.tabs.children];
    this.tabBtns.forEach((b, i) => b.addEventListener('click', () => this._selectTab(i, true)));
    r.tabs.addEventListener('keydown', (e) => {
      const i = this.tabBtns.indexOf(document.activeElement);
      const n = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
      if (i < 0 || n == null) return;
      e.preventDefault();
      this._selectTab(n, true);
      this.tabBtns[n].focus();
    });
    this._renderKeyboardRows();
    r.panel1.append(this._keyList([
      ['Se déplacer', ['Stick gauche']], ['Regarder', ['Stick droit']], ['Tirer', ['RT', 'R2']], ['Surf sur ton eau, maintenu', ['LB', 'L1']], ['Nuage d’encre', ['B', 'rond']], ['Technique du poulpe', ['X', 'carré']], ['Capacité de l’arme', ['RB', 'R1']],
      ['Sauter ; rebondir contre un mur ; grimper à un mur mouillé, maintenu', ['A', 'croix']], ['Balancier, maintenu', ['LT', 'L2']], ['Scores', ['Affichage', 'Share']], ['Pause', ['Menu', 'Options']],
    ], true));
    r.panel2.append(this._keyList([
      ['Se déplacer', ['Glisse à gauche']], ['Regarder', ['Glisse à droite']], ['Tirer', ['Tir']], ['Surf : un appui pour entrer, un autre pour sortir', ['Surf']],
      ['Technique du poulpe, capacité de l’arme, nuage d’encre', ['Les trois disques']], ['Sauter ; rebondir contre un mur ; grimper à un mur mouillé, maintenu', ['Saut']], ['Balancier, maintenu', ['Corde']], ['Pause', ['Bouton en haut à droite']],
    ]));
    this._selectTab(0, false);
  }

  _selectTab(i, user) {
    if (user) this._ctrlTabChosen = true;
    this.tabBtns.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      b.toggleAttribute('data-autofocus', i === j);
      this.ctrlR['panel' + j].hidden = i !== j;
    });
  }

  _renderKeyboardRows() {
    const k = this.keyLabels;
    const detected = [k.KeyW, k.KeyA, k.KeyS, k.KeyD];
    this.ctrlR.panel0.replaceChildren(this._keyList([
      ['Se déplacer', detected.join('') === 'WASD' ? ['Z', 'Q', 'S', 'D', null, 'W', 'A', 'S', 'D'] : detected],
      ['Regarder', ['Souris']], ['Tirer, et laisser ton eau au sol et aux murs', ['Clic gauche']],
      ['Surf sur ton eau, maintenu', { action: 'surf' }], ['Nuage d’encre, et fuite en arrière', { action: 'encre' }],
      ['Sauter ; rebondir contre un mur ; grimper à un mur mouillé, maintenu', { action: 'jump' }], ['Balancier, maintenu', ['Clic droit']], ['Lunette de l’Espadon, maintenue (le balancier passe sur A)', ['Clic droit']],
      ['Technique du poulpe', { action: 'tech' }], ['Capacité de l’arme', { action: 'atout' }], ['Signaler une position', { action: 'ping' }], ['Scores, maintenu', ['Tab']], ['Pause', ['Échap']],
    ]));
    const foot = tpl('<div class="gp-remap"><p role="status">Clique sur une touche en couleur pour la changer.</p><button type="button" class="gp-btn gp-btn--sand">Touches d’origine</button></div>');
    foot.querySelector('button').addEventListener('click', () => this._setKeys({ ...DEFAULT_KEYS }));
    this.ctrlR.panel0.append(foot);
    this.remapNote = foot.querySelector('p');
  }

  /** Attend la prochaine touche et l'affecte à l'action ; une touche déjà prise est échangée. */
  _listenKey(action, button) {
    this._stopListen?.();
    const was = button.textContent;
    button.textContent = 'Appuie…';
    button.classList.add('is-listening');
    const done = () => { removeEventListener('keydown', on, true); this._stopListen = null; button.textContent = was; button.classList.remove('is-listening'); };
    const on = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      done();
      if (e.code === 'Escape') return;
      if (!e.code || RESERVED_KEYS.includes(e.code)) { this.remapNote.textContent = 'Cette touche est déjà réservée au jeu. Choisis-en une autre.'; return; }
      const keys = cleanKeys(this.settings.keys), other = Object.keys(keys).find((n) => keys[n] === e.code);
      if (other) keys[other] = keys[action];
      keys[action] = e.code;
      this._setKeys(keys);
      this.ctrlR.panel0.querySelector(`[data-key="${action}"]`)?.focus({ preventScroll: true });
    };
    this._stopListen = done;
    addEventListener('keydown', on, true);
  }

  _setKeys(keys) {
    this.settings.keys = cleanKeys(keys);
    this._emit('onSettings', { ...this.settings });
    this._keysChanged();
  }

  _keysChanged() {
    if (this.ctrlR) this._renderKeyboardRows();
    for (const p of this.techPickers) p.labels();
    for (const p of this.weaponPickers) p.labels();
    this.hud.setKeys?.();
  }

  /** rows : [action, touches] ; null = « ou ». pairs : les touches vont par deux, bouton Xbox puis PlayStation. */
  _keyList(rows, pairs = false) {
    const list = el('ul', 'gp-klist');
    for (const [label, keys] of rows) {
      const li = el('li'), box = el('span', 'gp-klist__k');
      if (keys.action) {
        const b = el('button', 'gp-key gp-key--set', this.keyName(keys.action));
        b.type = 'button';
        b.dataset.key = keys.action;
        b.setAttribute('aria-label', `${label} : ${b.textContent}. Changer la touche`);
        b.addEventListener('click', () => this._listenKey(keys.action, b));
        box.append(b);
        li.append(el('span', null, label), box);
        list.append(li);
        continue;
      }
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] === null) { box.append('ou'); continue; }
        const kb = el('kbd', 'gp-key', keys[i]);
        if (pairs && keys[i + 1]) kb.append(el('small', null, keys[++i]));
        box.append(kb);
      }
      li.append(el('span', null, label), box);
      list.append(li);
    }
    return list;
  }

  /* ----------------------------- pause ----------------------------- */

  _buildPause() {
    const s = this._screenEl('pause', 'Pause');
    s.append(tpl(`<div class="gp-pause"><h2 class="gp-h1">Pause</h2>
  <button type="button" class="gp-btn gp-btn--go gp-btn--xl" data-ref="resume" data-autofocus>Reprendre</button>
  <div class="gp-row"><button type="button" class="gp-btn gp-btn--sand" data-ref="settings">Réglages</button><button type="button" class="gp-btn gp-btn--sand" data-ref="controls">Commandes</button></div>
  <button type="button" class="gp-btn gp-btn--sand" data-ref="quit" data-sound="back">Quitter la partie</button>
  <p class="gp-pause__hint"><span class="gp-pause__kbd"><kbd class="gp-key">Échap</kbd> pour reprendre</span><span class="gp-pause__tap">Touche Reprendre pour continuer</span></p>
</div>`));
    const r = refs(s);
    r.resume.addEventListener('click', () => { this._lock(); if (!this._emit('onResume')) this.showScreen('none'); });
    r.settings.addEventListener('click', () => this.showScreen('settings'));
    r.controls.addEventListener('click', () => this.showScreen('controls'));
    r.quit.addEventListener('click', () => { if (!this._emit('onQuitMatch')) this.showScreen('title'); });
  }

  /* ----------------------------- résultats ----------------------------- */

  _buildResults() {
    const s = this._screenEl('results', 'Résultats');
    const table = '<table class="gp-table"><thead><tr><th scope="col" class="gp-c-name"></th><th scope="col" class="gp-c-num">Élim<span class="gp-long">inations</span><span class="gp-short">.</span></th><th scope="col" class="gp-c-num">Morts</th><th scope="col" class="gp-c-num">Meilleure série</th></tr></thead><tbody></tbody></table>';
    s.append(tpl(`<div class="gp-results" data-ref="panel">
  <svg class="gp-results__wave" viewBox="0 0 1440 980" preserveAspectRatio="none" aria-hidden="true"><path d="M0-140h770q-46 35 0 70t0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70H0z"/></svg>
  <img class="gp-results__poulpe" data-ref="poulpe" alt="">
  <div class="gp-results__sum"><h2 data-ref="verdict"></h2><p class="gp-results__score"><b data-ref="ptsMy"></b><span>à</span><b data-ref="ptsEn"></b></p><p class="gp-results__map" data-ref="map"></p></div>
  <section class="gp-reward" data-ref="reward" aria-label="Progression de l’arme"><img data-ref="rwImg" alt=""><div><p class="gp-reward__name" data-ref="rwName"></p><p data-ref="rwTxt"></p></div><div class="gp-reward__bar" data-ref="rwBar"><i data-ref="rwFill"></i></div></section>
  <div class="gp-results__tables"><div class="gp-rteam gp-rteam--my" data-ref="tMy">${table}</div><div class="gp-rteam gp-rteam--en" data-ref="tEn">${table}</div></div>
  <section class="gp-rrang" data-ref="rrang" aria-label="Ton rang"><i class="gp-rang" data-ref="rrNom"></i><div class="gp-eau"><i data-ref="rrBar"></i></div><b data-ref="rrGain"></b></section>
  <footer class="gp-results__foot"><p data-ref="note">Seul l’hôte peut relancer une partie.</p><button type="button" class="gp-btn gp-btn--navy gp-btn--xl" data-ref="rematch">Rejouer</button><button type="button" class="gp-btn gp-btn--xl" data-ref="change">Changer d’arme</button><button type="button" class="gp-btn gp-btn--xl gp-btn--icon" data-ref="menu" data-sound="back" aria-label="Retour au menu" title="Retour au menu">${icon('home')}<span>Retour au menu</span></button></footer>
</div>`));
    const r = this.resR = refs(s);
    const menu = () => { if (!this._emit('onBackToMenu')) this.showScreen('title'); };
    r.menu.addEventListener('click', menu);
    r.change.addEventListener('click', () => { menu(); this._prepare(!!this.ranked, 'arme'); });
    r.rematch.addEventListener('click', () => { this._lock(); this._emit('onRematch'); });
  }

  showResults(res) {
    if (!res) return;
    const r = this.resR;
    const myTeam = res.myTeam === 2 ? 2 : 1;
    const colors = Array.isArray(res.teamColors) ? res.teamColors : DEFAULT_TEAM_COLORS;
    const my = teamPalette(colors[myTeam - 1], DEFAULT_TEAM_COLORS[0]);
    const en = teamPalette(colors[2 - myTeam], DEFAULT_TEAM_COLORS[1]);
    const win = res.winnerTeam | 0;
    const outcome = win === 0 ? 'tie' : win === myTeam ? 'win' : 'lose';
    const bg = outcome === 'win' ? my : outcome === 'lose' ? en : teamPalette('#EADFC9');
    const st = r.panel.style;
    st.setProperty('--bg', bg.fill);
    st.setProperty('--bg-ink', bg.ink);
    st.setProperty('--wave', bg.wave);
    st.setProperty('--my', my.fill);
    st.setProperty('--en', en.fill);
    r.panel.dataset.outcome = outcome;
    r.verdict.textContent = { win: 'Victoire', lose: 'Défaite', tie: 'Égalité' }[outcome];
    const pc = Array.isArray(res.percent) ? res.percent : [0, 0];
    r.ptsMy.textContent = Math.floor(+pc[myTeam - 1] || 0);
    r.ptsEn.textContent = Math.floor(+pc[2 - myTeam] || 0);
    r.map.textContent = `${RULES[res.rule] || RULES[0]}, ${cleanName(res.mapName, 40)}`;

    const rows = Array.isArray(res.rows) ? res.rows : [], moi = rows.find((x) => x.isMe);
    r.poulpe.src = poulpeArt(moi?.hero ?? this.hero);
    r.rrang.hidden = !res.rang;
    if (res.rang) { const { avant, apres, gain } = res.rang; r.rrNom.textContent = apres.nom; r.rrGain.textContent = (gain > 0 ? '+' : gain < 0 ? '−' : '') + Math.abs(gain); r.rrBar.style.transform = `translateX(${apres.index === avant.index ? avant.dans - 100 : -100}%)`; setTimeout(() => { r.rrBar.style.transform = `translateX(${apres.dans / apres.sur * 100 - 100}%)`; }, 450); }
    this._resultTable(r.tMy, 'Ton équipe', rows.filter((x) => (x.team === 2 ? 2 : 1) === myTeam));
    this._resultTable(r.tEn, 'Équipe adverse', rows.filter((x) => (x.team === 2 ? 2 : 1) !== myTeam));
    this._reward(res.reward, rows.find((x) => x.isMe)?.weapon ?? this.weapon);

    const canRematch = !res.online || !!res.isHost;
    r.rematch.hidden = !canRematch;
    r.change.hidden = !!res.online;
    r.note.hidden = canRematch;
    r.rematch.toggleAttribute('data-autofocus', canRematch);
    r.menu.toggleAttribute('data-autofocus', !canRematch);
  }

  _resultTable(box, title, rows) {
    box.querySelector('th').textContent = title;
    box.querySelector('tbody').replaceChildren(...rows.sort(byRank).map((p) => {
      const tr = playerRow(), v = playerValues(p);
      setRowArt(tr.cells[0], p);
      tr.querySelector('.gp-nm').textContent = v[0];
      for (let k = 2; k < 5; k++) tr.cells[k - 1].textContent = v[k];
      tr.cells[4].remove();
      tr.classList.toggle('is-me', !!p.isMe);
      return tr;
    }));
  }

  /** Points gagnés avec l'arme jouée et chemin jusqu'au prochain skin. */
  _reward(rw, weapon) {
    const r = this.resR, w = weaponInfo(weapon);
    r.reward.hidden = !rw;
    if (!rw) return;
    r.rwImg.src = weaponArt(w.idx, this.skinOf(w.idx));
    r.rwName.textContent = w.name;
    r.rwBar.hidden = !rw.gained;
    if (!rw.gained) { r.rwTxt.textContent = 'Pas de skin pour cette arme'; return; }
    const pts = rw.points ?? rw.gained;
    const next = UNLOCK_AT.find((n) => n > pts);
    const got = (rw.unlocked || []).map((u) => `skin ${u.letter} « ${u.name} » débloqué`).join(', ');
    r.rwTxt.textContent = `+${rw.gained} points avec cette arme` + (got ? ', ' + got : next ? `, encore ${next - pts} pour le skin ${'ABC'[UNLOCK_AT.indexOf(next)]}` : '');
    r.rwFill.style.transform = `translateX(${(clamp01(next ? pts / next : 1) * 100 - 100).toFixed(1)}%)`;
  }

  /* ----------------------------- invite « Clique pour jouer » ----------------------------- */

  _buildLockHint() {
    const b = this.lockHint = tpl(`<button type="button" class="gp-lock"><span class="gp-lock__card">${icon('mouse')}<b>Clique pour jouer</b><span><kbd class="gp-key">Échap</kbd> ouvre la pause</span></span></button>`);
    b.inert = true;
    b.addEventListener('click', () => this._lock());
    this.root.append(b);
  }
}
