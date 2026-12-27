/**
 * HUD de match, d'après docs/design/Main.dc.html.
 * update() est appelée à chaque image : aucune création d'élément, aucune mesure ; chaque valeur est comparée
 * à celle déjà affichée et seuls transform, opacity, classes ou textes changés sont écrits.
 */
import { RULES } from '../game/pvp.js';
import { CREW } from '../game/crew.js';
import { NAVY, safeColor, teamPalette } from './couleurs.js';
import { clamp01, cleanName, el, findWeapon, heroArt, icon, refs, ringHTML, ringParts, setRing, tpl, weaponArt, weaponIndex, weaponInfo } from './dom.js';
import { techOf } from '../game/moves.js';
import { traceSVG } from './mouvements.js';
import { Minimap } from './minimap.js';

const TEAM_SIZE = 5;
export const DEFAULT_TEAM_COLORS = ['#ff6a1f', '#3a6bff'];
const STREAKS = { 3: 'Courant', 5: 'Déferlante', 8: 'Léviathan' };
const NO_MOVE = { name: '', id: null, charges: 0, max: 0, cd: 0, cdMax: 0 };

const EASE = 'cubic-bezier(.2,.8,.3,1)';
const KF_HIT = [{ opacity: 1, transform: 'scale(1.25)' }, { opacity: 0, transform: 'scale(1)' }];
const KF_HIT_KILL = [{ opacity: 1, transform: 'scale(1.8)' }, { opacity: 1, transform: 'scale(1.3)', offset: 0.35 }, { opacity: 0, transform: 'scale(1.2)' }];
const KF_SQUEEZE = [{ transform: 'scale(1)' }, { transform: 'scale(.62)', offset: 0.4 }, { transform: 'scale(1)' }];
const KF_DMG = [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }];
const KF_FRAME = [{ opacity: 0.85 }, { opacity: 0 }];
const KF_IN = [{ opacity: 0 }, { opacity: 1 }];
const KF_FADE = [{ opacity: 1 }, { opacity: 0 }];
const KF_POP = [{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'scale(1.04)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }];
const KF_KILL = [{ opacity: 0, transform: 'translateY(1.5rem) rotate(-5deg) scale(.8)' }, { opacity: 1, transform: 'translateY(0) rotate(1.5deg) scale(1.08)', offset: .06 }, { opacity: 1, transform: 'none', offset: .12 }, { opacity: 1, transform: 'none', offset: .88 }, { opacity: 0, transform: 'translateY(-.5rem)' }];
const KF_CONFIRM_CALM = [{ opacity: 0 }, { opacity: 1, offset: 0.09 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }];
const KF_STREAK = [{ opacity: 0, transform: 'rotate(-7deg) scale(.7)' }, { opacity: 1, transform: 'rotate(-2deg) scale(1.05)', offset: 0.2 }, { opacity: 1, transform: 'rotate(-2deg)', offset: 0.32 }, { opacity: 1, transform: 'rotate(-2deg)', offset: 0.82 }, { opacity: 0, transform: 'rotate(-2deg) translateY(-10px)' }];
const KF_ROW = [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }];
const KF_NUM = [{ opacity: 1, transform: 'translateY(0) scale(1.15)' }, { opacity: 1, transform: 'translateY(-14px)', offset: 0.55 }, { opacity: 0, transform: 'translateY(-26px)' }];

const TOUCH_BTNS = [['fire', 'Tir'], ['jump', 'Saut'], ['tech', 'Technique'], ['atout', 'Capacité'], ['grapple', 'Corde'], ['surf', 'Surf'], ['encre', 'Encre']];
const TABLE = `<table class="gp-table"><thead><tr><th scope="col" class="gp-c-name"></th><th scope="col" class="gp-c-num">Élim<span class="gp-long">inations</span><span class="gp-short">.</span></th><th scope="col" class="gp-c-num">Morts</th><th scope="col" class="gp-c-num">Meilleure série</th><th scope="col" class="gp-c-num gp-c-ping">Ping</th></tr></thead><tbody></tbody></table>`;

const HTML = `<div class="gp-hud">
  <div class="gp-frame gp-frame--dmg" data-ref="frameDmg"></div>
  <div class="gp-frame gp-frame--low"></div>
  <div class="gp-frame gp-frame--protect"></div>

  <div class="gp-scope" data-ref="scope" aria-hidden="true"><svg viewBox="-160 -90 320 180" preserveAspectRatio="xMidYMid slice"><path class="gp-scope__noir" fill-rule="evenodd" d="M-400-400H400V400H-400ZM0-78A78 78 0 1 0 0 78A78 78 0 1 0 0-78Z"/><circle class="gp-scope__bague" r="78"/><circle class="gp-scope__filet" r="73.5"/><path class="gp-scope__mire" d="M-73 0H-9M9 0H73M0-73V-9M0 9V73M-24-3V3M-40-3V3M24-3V3M40-3V3M-3 18H3M-2 27H2M-3 36H3"/><circle class="gp-scope__point" r="1.1"/></svg></div>
  <canvas class="gp-map" data-ref="map" role="img" aria-label="Plan du terrain : alliés, adversaires et peinture"></canvas>
  <div class="gp-tl">
    <div class="gp-chip gp-fps" data-ref="fps">60 fps</div>
    <div class="gp-chip gp-onl" data-ref="online">En ligne</div>
  </div>

  <div class="gp-top">
    <div class="gp-teams">
      <div class="gp-side gp-side--my">
        <div class="gp-squad gp-squad--my" data-ref="squadMy" role="img" aria-label="Ton équipe">${'<span class="gp-mate"><img alt=""></span>'.repeat(TEAM_SIZE)}</div>
        <b class="gp-score" data-ref="scoreMy">0</b>
      </div>
      <div class="gp-mode"><span class="gp-mode__name" data-ref="mode"></span><span class="gp-mode__sub" data-ref="sub" data-zone="none"></span></div>
      <div class="gp-side gp-side--en">
        <b class="gp-score" data-ref="scoreEn">0</b>
        <div class="gp-squad gp-squad--en" data-ref="squadEn" role="img" aria-label="Équipe adverse">${'<span class="gp-mate"><img alt=""></span>'.repeat(TEAM_SIZE)}</div>
      </div>
    </div>
  </div>

  <div class="gp-kf" data-ref="kf"></div>
  <div class="gp-line gp-line--streak"><div class="gp-streak" data-ref="streak"><b data-ref="streakN"></b><span data-ref="streakT"></span></div></div>
  <div class="gp-line gp-line--toast"><div class="gp-toast" data-ref="toast" role="status"></div></div>
  <div class="gp-line gp-line--big"><div class="gp-big" data-ref="big" aria-live="polite"><div class="gp-big__t" data-ref="bigT"></div><div class="gp-big__s" data-ref="bigS"></div></div></div>

  <div class="gp-center">
    <div class="gp-dmg" data-ref="dmg">${'<svg class="gp-dmg__arc" viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-40 -85.5A94.4 94.4 0 0 1 40 -85.5"/><path d="M-40 -85.5A94.4 94.4 0 0 1 40 -85.5"/></svg>'.repeat(6)}</div>
    <div class="gp-charge" data-ref="charge">${ringHTML()}<b class="gp-balles" data-ref="balles" hidden></b></div>
    <svg class="gp-arc" data-ref="arc" viewBox="-60 -60 120 120" aria-hidden="true"><path d="M-38 26A46 46 0 0 0 38 26"/><path data-ref="arcEau" pathLength="100" d="M-38 26A46 46 0 0 0 38 26"/></svg>
    <div class="gp-xh" data-ref="xh"><i class="gp-xh__l" style="--r:0deg"></i><i class="gp-xh__l" style="--r:90deg"></i><i class="gp-xh__l" style="--r:180deg"></i><i class="gp-xh__l" style="--r:270deg"></i><i class="gp-xh__dot"></i></div>
    <div class="gp-grap" data-ref="grap" data-state="none"></div>
    <div class="gp-hit" data-ref="hit"><i style="--r:45deg"></i><i style="--r:135deg"></i><i style="--r:225deg"></i><i style="--r:315deg"></i></div>
    <div class="gp-nums" data-ref="nums">${'<b></b>'.repeat(6)}</div>
    <div class="gp-aim"><span data-ref="aim"></span></div>
  </div>

  <div class="gp-vitals">
    <div class="gp-chip gp-protect">Protégé</div>
    <img class="gp-portrait" data-ref="portrait" alt="">
    <div class="gp-hp">
      <div class="gp-hp__top"><span class="gp-hp__name" data-ref="heroName"></span><b class="gp-hp__num" data-ref="hpNum">100</b></div>
      <div class="gp-hp__bar"><i class="gp-hp__ghost" data-ref="hpGhost"></i><i class="gp-hp__fill" data-ref="hpFill"></i><i class="gp-hp__bulle" data-ref="hpBulle"></i></div>
    </div>
  </div>

  <ul class="gp-hints" data-ref="hints" aria-label="Rappel des commandes">
    <li><kbd class="gp-key">Clic</kbd>tirer</li><li><kbd class="gp-key" data-k="surf"></kbd>surfer sur ton eau</li><li><kbd class="gp-key" data-k="encre"></kbd>nuage d’encre</li><li><kbd class="gp-key" data-k="jump"></kbd>sauter, grimper</li><li><kbd class="gp-key">Clic droit</kbd><span data-ref="droit">se balancer</span></li><li><kbd class="gp-key" data-k="tech"></kbd>technique</li><li><kbd class="gp-key" data-k="atout"></kbd>capacité de l’arme</li><li><kbd class="gp-key">Tab</kbd>scores</li><li><kbd class="gp-key">Échap</kbd>pause</li>
  </ul>

  <div class="gp-touch">
    <div class="gp-joy" aria-hidden="true"><i></i></div>
    ${TOUCH_BTNS.map(([n, lab]) => `<button type="button" tabindex="-1" class="gp-tb gp-tb--${n}" data-touch="${n}" aria-label="${lab}">${n === 'tech' || n === 'atout' || n === 'encre' ? '' : `${icon(n)}<span>${lab}</span>`}</button>`).join('')}
    <button type="button" class="gp-tb gp-tb--pause" data-ref="pauseBtn" aria-label="Pause">${icon('pause')}</button>
  </div>

  <div class="gp-water" data-ref="water" data-state="none"><span data-ref="waterT"></span></div>

  <div class="gp-kit">
    <div class="gp-move gp-move--encre" data-ref="encre">
      <div class="gp-move__disc">${ringHTML()}<span class="gp-move__cuve"><i data-ref="cuveE"><svg viewBox="0 0 240 120" aria-hidden="true"><path d="M0 8q15-9 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0v112H0z"/></svg></i></span><span class="gp-move__ic" data-ref="encreIc"></span></div>
      <div class="gp-move__pips" data-ref="pipsE"><i></i><i></i><i></i></div>
      <p class="gp-move__nom"><kbd class="gp-key gp-move__key" data-k="encre"></kbd><span data-ref="encreNom"></span></p>
    </div>
    <div class="gp-move" data-ref="move">
      <div class="gp-move__disc">${ringHTML()}<span class="gp-move__cuve"><i data-ref="cuve"><svg viewBox="0 0 240 120" aria-hidden="true"><path d="M0 8q15-9 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0v112H0z"/></svg></i></span><span class="gp-move__ic" data-ref="moveIc"></span></div>
      <div class="gp-move__pips" data-ref="pips"><i></i><i></i><i></i></div>
      <p class="gp-move__nom"><kbd class="gp-key gp-move__key" data-k="tech"></kbd><span data-ref="moveNom"></span></p>
    </div>
    <div class="gp-move gp-move--atout" data-ref="atout">
      <div class="gp-move__disc">${ringHTML()}<span class="gp-move__cuve"><i data-ref="cuveA"><svg viewBox="0 0 240 120" aria-hidden="true"><path d="M0 8q15-9 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0v112H0z"/></svg></i></span><span class="gp-move__ic" data-ref="atoutIc"></span></div>
      <div class="gp-move__pips" data-ref="pipsA"><i></i><i></i><i></i></div>
      <p class="gp-move__nom"><kbd class="gp-key gp-move__key" data-k="atout"></kbd><span data-ref="atoutNom"></span></p>
    </div>
    <div class="gp-tank" data-ref="tank">
      <div class="gp-tank__top"><span data-ref="wpnName"></span><img data-ref="wpnImg" alt=""></div>
      <div class="gp-tank__bar"><div class="gp-tank__level" data-ref="level"><svg class="gp-tank__wave" viewBox="0 0 444 26" preserveAspectRatio="none" aria-hidden="true"><path class="gp-tank__water" d="M0 7${'c18.5 -6 37 6 55.5 0s37 -6 55.5 0'.repeat(4)}V26H0z"/><path class="gp-tank__crest" d="M0 7${'c18.5 -6 37 6 55.5 0s37 -6 55.5 0'.repeat(4)}"/></svg></div></div>
      <div class="gp-tank__lab" data-ref="tankLab">Pression d’eau</div>
    </div>
  </div>

  <div class="gp-sb" data-ref="sb" role="dialog" aria-label="Scores">
    <div class="gp-sb__head"><h3 class="gp-sb__title" data-ref="sbTitle">Scores</h3><b class="gp-sb__score" data-ref="sbScore"></b></div>
    <div class="gp-sb__team gp-sb__team--my" data-ref="sbMy">${TABLE}</div>
    <div class="gp-sb__team gp-sb__team--en" data-ref="sbEn">${TABLE}</div>
  </div>

  <div class="gp-line gp-line--kills"><div class="gp-kills" data-ref="kills" aria-live="polite"></div></div>
  <div class="gp-cam" aria-hidden="true"><i></i><i></i><p>Revue de l’action</p></div>
  <div class="gp-line gp-line--death"><div class="gp-death" data-ref="death" role="status">
    <img class="gp-death__face" data-ref="dFace" alt="" hidden><img class="gp-death__w" data-ref="dImg" alt="">
    <div class="gp-death__txt"><p class="gp-death__title" data-ref="dTitle"></p><p class="gp-death__by" data-ref="dBy"></p></div>
    <div class="gp-death__count" data-ref="dCount">${ringHTML()}<b data-ref="dSec"></b></div>
  </div></div>
</div>`;

export class Hud {
  /** Lunette de l'Espadon. */
  scope(on) { if (on !== this.scoped) { this.scoped = on; this.root.classList.toggle('is-scoped', on); } }

  constructor(ui) {
    this.ui = ui;
    this.root = tpl(HTML);
    const r = this.r = refs(this.root);
    this.map = new Minimap(r.map);
    this.c = Object.create(null); // dernières valeurs affichées
    this.arcs = [...r.dmg.children];
    this.arcAnims = [];
    this.arcIdx = 0;
    this.nums = [...r.nums.children];
    this.numAnims = [];
    this.numIdx = 0;
    this.anims = Object.create(null); // une animation en cours par élément éphémère
    this.heads = [r.squadMy, r.squadEn].map((s) => [...s.children].map((e) => ({ e, img: e.firstElementChild, k: -2, n: null, h: null })));
    this.disques = [
      { box: r.move, ic: r.moveIc, nom: r.moveNom, cuve: r.cuve, pips: [...r.pips.children], ring: ringParts(r.move), k: {} },
      { box: r.atout, ic: r.atoutIc, nom: r.atoutNom, cuve: r.cuveA, pips: [...r.pipsA.children], ring: ringParts(r.atout), k: {} },
      { box: r.encre, ic: r.encreIc, nom: r.encreNom, cuve: r.cuveE, pips: [...r.pipsE.children], ring: ringParts(r.encre), k: {} },
    ];
    this.chargeRing = ringParts(r.charge);
    this.deathRing = ringParts(r.dCount);
    this.tables = { my: this._table(r.sbMy, 'Ton équipe'), en: this._table(r.sbEn, 'Équipe adverse') };
    this.kfTimers = new Set();
    this.toastTimer = 0;
    this.bigTimer = 0;
    this.deathTotal = 0;
    this.deathOn = false;
    this._setTeams(DEFAULT_TEAM_COLORS[0], DEFAULT_TEAM_COLORS[1]);
    this._bindTouch();
  }

  get reduced() { return this.ui.reducedMotion; }

  /**
   * Fait passer une fois chaque effet du HUD par le compositeur avant le premier combat, sur une copie presque
   * transparente : le premier tir touché ne provoque pas de saccade et le vrai HUD ne reçoit aucune fausse valeur.
   */
  primeCombat() {
    if (this.primed) return;
    this.primed = true;
    const sample = new Hud(this.ui);
    const layer = sample.root;
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    layer.classList.add('gp-hud--prime');
    this.root.after(layer);
    const move = { ...NO_MOVE, name: ' ', id: 'volt-a', max: 2, cd: 1, cdMax: 3 };
    const state = { pressure: 0.65, health: 84, weaponIndex: 5, hero: 0, spread: 0.2, move, atout: { ...move, id: 'roulade' }, encre: { ...move, id: 'encre' } };
    sample.update(state);
    sample.damageNumber(18);
    sample.hitmarker(false);
    sample.damage(0.7);
    sample.confirmKill('Atlas');
    sample.streak(3);
    sample.killfeed({ killer: 'Volt', victim: 'Atlas', weapon: 'Requin', mine: true });
    const start = performance.now();
    let killed = false;
    const tick = (now) => {
      if (now - start > 900 || !layer.isConnected) {
        for (const t of sample.kfTimers) clearTimeout(t);
        layer.remove();
        return;
      }
      state.pressure = 0.6 - (now - start) / 2000;
      state.health = 44;
      state.lowHealth = true;
      state.spread = 0.65;
      move.cd = 0.8;
      sample.update(state);
      if (!killed && now - start > 250) { killed = true; sample.hitmarker(true); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  _setTeams(mine, other) {
    const st = this.root.style;
    const my = teamPalette(mine, DEFAULT_TEAM_COLORS[0]);
    const en = teamPalette(other, DEFAULT_TEAM_COLORS[1]);
    st.setProperty('--my', my.fill);
    st.setProperty('--my-ink', my.ink);
    st.setProperty('--en', en.fill);
    st.setProperty('--en-ink', en.ink);
  }

  /* ----------------------------- état par image ----------------------------- */

  update(s) {
    if (!s) return;
    const c = this.c, r = this.r;

    const myTeam = s.myTeam === 2 ? 2 : 1;
    const tc = s.teamColors;
    const mine = tc ? tc[myTeam - 1] : null, other = tc ? tc[2 - myTeam] : null;
    if (mine !== c.mine || other !== c.other) {
      c.mine = mine; c.other = other;
      this._setTeams(mine ?? DEFAULT_TEAM_COLORS[0], other ?? DEFAULT_TEAM_COLORS[1]);
    }
    c.myTeam = myTeam;
    this._squad(this.heads[0], myTeam === 2 ? s.team2 : s.team1);
    this._squad(this.heads[1], myTeam === 2 ? s.team1 : s.team2);
    this._mode(s, myTeam);

    // Vie
    const maxH = s.maxHealth > 0 ? s.maxHealth : 100;
    const health = s.health > 0 ? s.health : 0;
    const hp = Math.ceil(health);
    if (hp !== c.hp || maxH !== c.maxH) {
      c.hp = hp; c.maxH = maxH;
      r.hpNum.textContent = hp;
      const x = 'translateX(' + (clamp01(health / maxH) * 100 - 100).toFixed(1) + '%)';
      r.hpFill.style.transform = x;
      r.hpGhost.style.transform = x;
    }
    const bulle = Math.round(clamp01((s.shield || 0) / (s.shieldMax || 50)) * 100);
    if (bulle !== c.bulle) { c.bulle = bulle; r.hpBulle.style.transform = 'translateX(' + (bulle - 100) + '%)'; }
    this._flag('stun', !!s.stun, 'is-stun');
    this._flag('low', !!s.lowHealth, 'is-low');
    this._flag('prot', !!s.protect, 'is-protect');
    const hero = s.hero ?? 0;
    if (hero !== c.hero) {
      c.hero = hero;
      r.portrait.src = heroArt(hero);
      r.heroName.textContent = CREW[hero]?.[0] || '';
    }

    // Arme et pression
    if (s.weaponIndex !== this.c.droit) { this.c.droit = s.weaponIndex; this.r.droit.textContent = s.weaponIndex === 2 ? 'lunette (balancier : A)' : 'se balancer'; }
    const wi = weaponIndex(s.weaponIndex | 0);
    if (wi !== c.wi) {
      c.wi = wi;
      this.root.dataset.weapon = weaponInfo(wi).id;
      r.wpnName.textContent = weaponInfo(wi).name;
      r.wpnImg.src = weaponArt(wi, this.ui.skinOf(wi));
    }
    const water = Math.round(clamp01(s.pressure ?? 1) * 200);
    if (water !== c.water) { c.water = water; r.level.style.transform = 'translateX(' + (water / 2 - 100) + '%)'; r.arcEau.style.strokeDashoffset = 100 - water / 2; this._flag('plein', water >= 200, 'is-plein'); }
    const dry = !!(s.pressureLow);
    if (dry !== c.dry) { c.dry = dry; r.tank.classList.toggle('is-dry', dry); r.arc.classList.toggle('is-dry', dry); r.tankLab.textContent = dry ? 'Pression basse' : 'Pression d’eau'; }

    this._water(s);
    this._disque(this.disques[0], s.move || { ...NO_MOVE, ...techOf(hero, this.ui.techOf(hero)) });
    if (s.atout) this._disque(this.disques[1], s.atout);
    if (s.encre) this._disque(this.disques[2], s.encre);

    // Viseur
    const spr = Math.round(clamp01(s.spread || 0) * 40);
    if (spr !== c.spr) { c.spr = spr; r.xh.style.setProperty('--spread', spr / 40); }
    const charging = s.charge != null && s.charge > 0;
    this._flag('chg', charging, 'is-charging');
    const bal = charging ? s.balles : null; if (bal !== c.bal) { c.bal = bal; r.balles.hidden = bal == null; if (bal != null) r.balles.textContent = bal; }
    if (charging) { setRing(this.chargeRing, s.charge); this._flag('full', s.charge >= 1, 'is-charged'); }
    const g = s.grapple || 'none';
    if (g !== c.g) { c.g = g; r.grap.dataset.state = g; }
    const an = s.aimName || null;
    if (an !== c.an) {
      c.an = an;
      if (an) r.aim.textContent = cleanName(an, 18);
      r.aim.classList.toggle('is-on', !!an);
      r.xh.classList.toggle('is-target', !!an);
    }

    // Images par seconde (4 écritures par seconde au plus) et salon
    const fps = s.fps == null ? -1 : Math.round(s.fps);
    this._flag('fpsOn', fps >= 0, 'has-fps');
    if (fps >= 0 && fps !== c.fps) {
      const now = performance.now();
      if (!(now - c.fpsT < 250)) { c.fpsT = now; c.fps = fps; r.fps.textContent = fps + ' fps' + (s.gpu ? ' · ' + s.gpu : ''); }
    }
    this._flag('on', !!s.online, 'is-online');
    if (s.online && s.players !== c.np) { c.np = s.players; r.online.textContent = s.players + ' en ligne'; }
  }

  /** Score, mode et état de la zone. zone : 0 libre, 1 ou 2 tenue par une équipe, 3 contestée. */
  _mode(s, myTeam) {
    const p = s.pvp, c = this.c, r = this.r;
    if (!p) return;
    const a = Math.floor(p.score[myTeam - 1]), b = Math.floor(p.score[2 - myTeam]);
    if (a !== c.a) { c.a = a; r.scoreMy.textContent = a; }
    if (b !== c.b) { c.b = b; r.scoreEn.textContent = b; }
    const rule = s.range ? -1 : p.rule;
    const detail = rule === -1 ? s.rangeHits | 0 : rule === 0 ? s.lives | 0 : rule === 1 || rule === 3 ? 0 : s.aboveZone ? 9 : p.zone | 0;
    if (rule === c.rule && detail === c.detail && myTeam === c.modeTeam) return;
    this.root.classList.toggle('is-duel', rule === 3);
    c.rule = rule; c.detail = detail; c.modeTeam = myTeam;
    r.mode.textContent = rule === -1 ? 'Stand de tir' : RULES[rule];
    let zone = 'none', sub;
    if (rule === -1) sub = detail + (detail > 1 ? ' touches' : ' touche');
    else if (rule === 0) sub = detail > 1 ? detail + ' vies' : detail === 1 ? 'dernière vie' : 'éliminé';
    else if (rule === 1) sub = 'premier à 100';
    else if (rule === 3) sub = 'premier à 10';
    else if (detail === 9) { sub = 'Descends pour capturer'; zone = 'free'; }
    else if (detail === 3) { sub = 'Zone contestée'; zone = 'both'; }
    else if (!detail) { sub = 'Zone libre'; zone = 'free'; }
    else if (detail === myTeam) { sub = 'Zone à vous'; zone = 'my'; }
    else { sub = 'Zone adverse'; zone = 'en'; }
    r.sub.textContent = sub;
    r.sub.dataset.zone = zone;
  }

  /** Libellés des touches, d'après le clavier et le remappage. */
  setKeys() { for (const k of this.root.querySelectorAll('[data-k]')) k.textContent = this.ui.keyName(k.dataset.k); }

  /** État sur l'eau : ce que la piste sous les pieds permet, et le geste en cours. */
  _water(s) {
    const state = s.glide || (s.water === 'enemy' ? 'enemy' : s.water ? 'ally' : 'none');
    if (state === this.c.wet) return;
    this.c.wet = state;
    this.r.water.dataset.state = state;
    const t = { surf: 'Surf', climb: 'Ascension', enemy: 'Eau adverse', ally: 'Ton eau' }[state];
    if (t) this.r.waterT.textContent = t;
  }

  /** Un disque : tracé, charges, recharge de la prochaine charge. `d` : technique du poulpe ou capacité de l'arme. */
  _disque(d, m) {
    const c = d.k;
    if (m.id !== c.id) {
      c.id = m.id;
      d.ic.innerHTML = traceSVG(m.id);
      d.box.title = d.nom.textContent = m.name;
    }
    const max = Math.min(3, m.max || 1);
    const n = Math.min(max, m.charges | 0);
    if (max !== c.max || n !== c.n) {
      if (n > c.n && !this.reduced) this._play('ready' + this.disques.indexOf(d), d.ic, KF_POP, 260);
      c.max = max; c.n = n;
      for (let i = 0; i < 3; i++) { const cl = d.pips[i].classList; cl.toggle('is-on', i < n); cl.toggle('is-off', i >= max); }
      d.box.classList.toggle('is-empty', n === 0);
      d.box.classList.toggle('has-pips', max > 1);
    }
    const plein = n >= max ? 1 : 1 - m.cd / (m.cdMax || 1), haut = n > 0 ? 0 : Math.round((1 - plein) * 200);
    if (haut !== c.cuve) { c.cuve = haut; d.cuve.style.transform = 'translateY(' + haut / 2 + '%)'; }
    setRing(d.ring, plein);
  }

  _flag(key, v, cls) {
    if (v === this.c[key]) return;
    this.c[key] = v;
    this.root.classList.toggle(cls, v);
  }

  _squad(heads, arr) {
    for (let i = 0; i < heads.length; i++) {
      const h = heads[i], m = arr && arr[i];
      const k = m ? (m.alive === false ? 0 : 1) + (m.isMe ? 2 : 0) : -1;
      if (k !== h.k) {
        h.k = k;
        const cl = h.e.classList;
        cl.toggle('is-empty', k < 0);
        cl.toggle('is-dead', k >= 0 && !(k & 1));
        cl.toggle('is-me', k >= 0 && !!(k & 2));
      }
      const face = m ? m.hero ?? 0 : null;
      if (face !== h.h) { h.h = face; if (face != null) h.img.src = heroArt(face); }
      const n = m ? m.name : null;
      if (n !== h.n) { h.n = n; h.e.title = n ? cleanName(n, 18) : ''; }
    }
  }

  /* ----------------------------- événements ----------------------------- */

  _play(key, node, frames, duration, easing = EASE) {
    this.anims[key]?.cancel();
    return (this.anims[key] = node.animate(frames, { duration, easing }));
  }

  damageNumber(value, tete = false, bulle = false) {
    const i = this.numIdx;
    this.numIdx = (i + 1) % this.nums.length;
    const n = this.nums[i];
    n.textContent = Math.round(value);
    n.className = bulle ? 'is-bulle' : tete ? 'is-tete' : '';
    this.numAnims[i]?.cancel();
    this.numAnims[i] = n.animate(this.reduced ? KF_FADE : KF_NUM, { duration: 540, easing: 'ease-out' });
  }

  hitmarker(kill, tete = false) {
    const k = !!kill;
    if (tete !== this.c.hitTete) { this.c.hitTete = tete; this.r.hit.classList.toggle('is-tete', tete); }
    if (k !== this.c.hitKill) { this.c.hitKill = k; this.r.hit.classList.toggle('is-kill', k); }
    this._play('hit', this.r.hit, k ? KF_HIT_KILL : KF_HIT, k ? 460 : 190);
    if (k && !this.reduced) this._play('squeeze', this.r.xh, KF_SQUEEZE, 90, 'ease-out');
  }

  /** « Ventouse éclaboussé » sous le viseur pendant 1,4 s. */
  /** Élimination réussie : une carte s'empile en bas, trois au plus. Portrait renversé, arme, nom. */
  confirmKill(name, color, hero = 0, weapon = 5) {
    const box = this.r.kills, n = el('div', 'gp-kill');
    n.style.setProperty('--c', safeColor(color));
    const face = el('span', 'gp-kill__face'), img = el('img'); img.src = heroArt(hero); img.alt = ''; face.append(img);
    const arme = el('img', 'gp-kill__w'); arme.src = weaponArt(weapon); arme.alt = '';
    const t = el('span', 'gp-kill__n'); t.textContent = cleanName(name);
    n.append(arme, t, face);
    while (box.children.length > 2) box.lastElementChild.remove();
    box.prepend(n);
    const vie = this.reduced ? KF_CONFIRM_CALM : KF_KILL;
    n.animate(vie, { duration: 2600, easing: 'linear', fill: 'forwards' }).onfinish = () => n.remove();
  }

  /** Badge de série, 0,75 s, au-dessus du viseur et hors de la ligne de tir. */
  streak(n, name) {
    const label = name || STREAKS[n];
    if (!label) return;
    this.r.streakN.textContent = n;
    this.r.streakT.textContent = String(label);
    this._play('streak', this.r.streak, this.reduced ? KF_CONFIRM_CALM : KF_STREAK, 750, 'ease-out');
  }

  damage(angle) {
    const i = this.arcIdx;
    this.arcIdx = (i + 1) % this.arcs.length;
    const a = this.arcs[i];
    a.style.transform = 'rotate(' + (+angle || 0).toFixed(3) + 'rad)';
    this.arcAnims[i]?.cancel();
    this.arcAnims[i] = a.animate(KF_DMG, { duration: 1000, easing: 'ease-out' });
    if (!this.reduced) this._play('frame', this.r.frameDmg, KF_FRAME, 420, 'ease-out');
  }

  killfeed(e) {
    if (!e) return;
    const row = el('div', 'gp-kf__row' + (e.mine ? ' is-mine' : ''));
    const who = (n, col) => {
      const s = el('span', 'gp-kf__name', cleanName(n, 18));
      s.style.setProperty('--c', safeColor(col, NAVY));
      return s;
    };
    const w = findWeapon(e.weapon);
    const how = tpl(w ? `<img class="gp-kf__w" src="${weaponArt(w.idx)}" alt="${w.name}">` : `<span class="gp-kf__fall">${icon('fall')}</span>`);
    if (e.killer && e.killer !== e.victim) row.append(who(e.killer, e.killerColor));
    row.append(how, who(e.victim, e.victimColor));
    if (!w) row.title = cleanName(e.victim, 18) + ' est tombé';
    const box = this.r.kf;
    box.prepend(row);
    while (box.children.length > 4) box.lastElementChild.remove();
    row.animate(this.reduced ? KF_IN : KF_ROW, { duration: 220, easing: EASE });
    const t = setTimeout(() => {
      this.kfTimers.delete(t);
      if (row.isConnected) row.animate(KF_FADE, { duration: 300, fill: 'forwards' }).onfinish = () => row.remove();
    }, 5000);
    this.kfTimers.add(t);
  }

  toast(text, ms = 2200) {
    const t = this.r.toast;
    clearTimeout(this.toastTimer);
    t.textContent = String(text ?? '');
    t.classList.add('is-on');
    this._play('toast', t, this.reduced ? KF_IN : KF_POP, 260);
    this.toastTimer = setTimeout(() => {
      this._play('toast', t, KF_FADE, 200).onfinish = () => t.classList.remove('is-on');
    }, Math.max(400, ms));
  }

  bigMessage(text, sub, ms = 1100) {
    const b = this.r.big;
    clearTimeout(this.bigTimer);
    this.r.bigT.textContent = String(text ?? '');
    this.r.bigS.textContent = sub ? String(sub) : '';
    b.classList.toggle('has-sub', !!sub);
    b.classList.add('is-on');
    this._play('big', b, this.reduced ? KF_IN : KF_POP, 300);
    this.bigTimer = setTimeout(() => {
      this._play('big', b, KF_FADE, 240).onfinish = () => b.classList.remove('is-on');
    }, Math.max(300, ms ?? 1100));
  }

  /** Rappel des commandes au début d'un match (masqué en tactile par la feuille de style). */
  keysHint(ms = 8000) {
    clearTimeout(this.hintsTimer);
    this.r.hints.classList.toggle('is-on', ms > 0);
    if (ms > 0) this.hintsTimer = setTimeout(() => this.r.hints.classList.remove('is-on'), ms);
  }

  /* ----------------------------- tableau des scores ----------------------------- */

  _table(box, title) {
    const table = box.querySelector('table');
    table.querySelector('th').textContent = title;
    return { body: table.tBodies[0], rows: [] };
  }

  scoreboard(show, rows) {
    const on = !!show, c = this.c;
    if (on !== c.sbOn) { c.sbOn = on; this.r.sb.classList.toggle('is-on', on); this.root.classList.toggle('has-sb', on); }
    if (!on) return;
    const title = c.rule === -1 ? 'Stand de tir' : RULES[c.rule] || 'Scores';
    if (title !== c.sbTitle) { c.sbTitle = title; this.r.sbTitle.textContent = title; }
    const score = (c.a ?? 0) + ' à ' + (c.b ?? 0);
    if (score !== c.sbScore) { c.sbScore = score; this.r.sbScore.textContent = score; }
    if (!Array.isArray(rows)) return;
    const team = c.myTeam || 1;
    this._fill(this.tables.my, rows.filter((x) => (x.team === 2 ? 2 : 1) === team));
    this._fill(this.tables.en, rows.filter((x) => (x.team === 2 ? 2 : 1) !== team));
    this._flag('sbPing', rows.some((x) => x.ping != null), 'has-ping');
  }

  _fill(t, rows) {
    rows.sort(byRank);
    while (t.rows.length < rows.length) {
      const tr = playerRow();
      t.body.append(tr);
      t.rows.push({ tr, c: tr.children, v: [] });
    }
    for (let i = 0; i < t.rows.length; i++) {
      const { tr, c, v } = t.rows[i], p = rows[i];
      if (tr.hidden === !!p) tr.hidden = !p;
      if (!p) continue;
      const values = playerValues(p);
      if (v[0] !== values[0]) { v[0] = values[0]; c[0].querySelector('.gp-nm').textContent = values[0]; }
      if (v[1] !== values[1]) { v[1] = values[1]; setRowArt(c[0], p); }
      for (let k = 2; k < 6; k++) if (v[k] !== values[k]) { v[k] = values[k]; c[k - 1].textContent = values[k]; }
      const state = (p.isMe ? 1 : 0) + (p.alive === false ? 2 : 0);
      if (v[6] !== state) { v[6] = state; tr.classList.toggle('is-me', !!p.isMe); tr.classList.toggle('is-dead', p.alive === false); }
    }
  }

  /* ----------------------------- mort et spectateur ----------------------------- */

  death(info) {
    const r = this.r, c = this.c;
    if (!info) {
      if (!this.deathOn) return;
      this.deathOn = false;
      r.death.classList.remove('is-on');
      this.root.classList.remove('is-dead', 'is-cam');
      c.dKey = c.dSec = null;
      return;
    }
    if (!this.deathOn) {
      this.deathOn = true;
      this.deathTotal = 0;
      r.death.classList.add('is-on');
      this.root.classList.add('is-dead');
      this.releaseTouch();
      this._play('death', r.death, this.reduced ? KF_IN : KF_POP, 260);
    }
    const out = !!info.eliminated;
    this.root.classList.toggle('is-cam', !!info.cam);
    const key = info.killerName + '|' + info.weaponName + '|' + out;
    if (key !== c.dKey) {
      c.dKey = key;
      const w = info.killerName ? findWeapon(info.weaponName) : null;
      r.dImg.hidden = !w;
      if (w) r.dImg.src = weaponArt(w.idx);
      r.dTitle.textContent = out ? 'Plus de vies' : info.killerName ? 'Éclaboussé' : 'Tombé dans le vide';
      r.dFace.hidden = !info.killerName;
      if (info.killerName) r.dFace.src = heroArt(info.hero ?? 0);
      const recu = info.recu ? `${Math.round(info.recu.total)} dégâts en ${info.recu.n} touche${info.recu.n > 1 ? 's' : ''}. Il lui restait ${info.reste} PV.` : '';
      const by = info.killerName ? 'par ' + cleanName(info.killerName, 18) + (w ? ', ' + w.name : '') : '';
      r.dBy.textContent = out ? (by ? 'Éclaboussé ' + by + '. ' : '') + 'Tu suis ton équipe.' : by ? by.charAt(0).toUpperCase() + by.slice(1) + '. ' + recu : 'Retour à la base.';
      r.dCount.hidden = out;
    }
    if (out) return;
    const left = Math.max(0, +info.respawnIn || 0);
    if (left > this.deathTotal) this.deathTotal = left;
    const sec = Math.ceil(left);
    if (sec !== c.dSec) { c.dSec = sec; r.dSec.textContent = sec || ''; }
    setRing(this.deathRing, this.deathTotal ? 1 - left / this.deathTotal : 1);
  }

  /** Vide les éléments éphémères (début et fin de partie). */
  reset() {
    for (const t of this.kfTimers) clearTimeout(t);
    this.kfTimers.clear();
    this.r.kf.textContent = '';
    clearTimeout(this.toastTimer);
    clearTimeout(this.bigTimer);
    for (const k in this.anims) this.anims[k]?.cancel();
    for (const a of [...this.arcAnims, ...this.numAnims]) a?.cancel();
    this.r.toast.classList.remove('is-on');
    this.r.big.classList.remove('is-on');
    this.c.wi = null; // relit le skin choisi depuis le dernier match
    this.keysHint(0);
    this.scoreboard(false);
    this.death(null);
    this.releaseTouch();
  }

  /* ----------------------------- tactile ----------------------------- */

  _bindTouch() {
    this.r.pauseBtn.addEventListener('click', () => this.ui._pause());
    this.r.pauseBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    this.touchBtns = [...this.root.querySelectorAll('[data-touch]')];
    for (const b of this.touchBtns) {
      const name = b.dataset.touch;
      b._down = false;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { b.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
        if (b._down) return;
        b._down = true;
        b.classList.add('is-down');
        this.ui._emit('onTouch', name, true);
      });
      b._up = () => {
        if (!b._down) return;
        b._down = false;
        b.classList.remove('is-down');
        this.ui._emit('onTouch', name, false);
      };
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, b._up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  releaseTouch() { for (const b of this.touchBtns) b._up(); }
}

/* ------------------------------------------------------------------ lignes de joueurs (scores et résultats) */

export const byRank = (a, b) => b.kills - a.kills || a.deaths - b.deaths;
export const playerRow = () => tpl('<table><tbody><tr><td class="gp-c-name"><span class="gp-who"><img alt=""><span class="gp-nm"></span></span></td><td class="gp-c-num"></td><td class="gp-c-num"></td><td class="gp-c-num"></td><td class="gp-c-num gp-c-ping"></td></tr></tbody></table>').querySelector('tr');

/** [nom, image, éliminations, morts, meilleure série, ping] ; « – » quand le jeu ne fournit pas la valeur. */
export function playerValues(p) {
  const best = p.bestStreak ?? p.best;
  return [cleanName(p.name, 18), p.hero ?? 'w' + p.weapon, p.kills | 0, p.deaths | 0, best == null ? '–' : best | 0, p.ping == null ? '' : Math.round(p.ping) + ' ms'];
}
export function setRowArt(cell, p) {
  const img = cell.querySelector('img');
  img.src = p.hero != null ? heroArt(p.hero) : weaponArt(weaponIndex(p.weapon));
  img.classList.toggle('is-weapon', p.hero == null);
}
