/** Sélecteurs partagés par la préparation, le multijoueur et le salon. */
import { RULES } from '../game/pvp.js';
import { CREW } from '../game/crew.js';
import { FAMILY_BY_TYPE } from '../game/arsenal.js';
import { POINTS, UNLOCK_AT } from '../game/skins.js';
import { WEAPONS, arenaArt, cleanName, el, heroArt, icon, refs, tpl, uid, weaponArt, weaponIndex, weaponInfo } from './dom.js';
import { TECHS, atoutOf } from '../game/moves.js';
import { traceSVG } from './mouvements.js';
import { STATS, weaponStat } from './stats.js';

export const DIFF_LABELS = ['Facile', 'Normal', 'Difficile'];
/** Rappel très court de la condition de victoire, à droite de chaque mode. */
export const RULE_HINTS = ['3 vies chacun', 'premier à 100', '100 s au centre', 'un contre un, à 10'];
/** Aplat de chaque poulpe : sa couleur, assez claire pour porter du texte marine. */
export const TINTS = ['#FF8A2B', '#4FDDB0', '#7FB0FF', '#C0A2FF', '#FF86A8'];
const SKIN_HOW = `+${POINTS.match} par match, +${POINTS.kill} par élimination, +${POINTS.win} si victoire. B à ${UNLOCK_AT[1]} pts, C à ${UNLOCK_AT[2]} pts`;

/** Garde un nombre et son unité sur la même ligne. */
const unbreak = (t) => String(t || '').replace(/(\d) (?=[ms%])/g, '$1\u00a0');

/* ------------------------------------------------------------------ poulpe */

export class HeroPicker {
  constructor(onPick) {
    this.root = tpl(`<div class="gp-crew" role="group" aria-label="Ton poulpe"><div class="gp-lineup">${CREW.map(([name], i) =>
      `<button type="button" class="gp-hero" data-diver="${i}" aria-pressed="false"><img alt="" src="${heroArt(i)}"><span>${name}</span></button>`).join('')}</div></div>`);
    this.buttons = [...this.root.querySelectorAll('button')];
    this.root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) onPick(+b.dataset.diver);
    });
  }

  set(hero) { for (const b of this.buttons) b.setAttribute('aria-pressed', String(+b.dataset.diver === hero)); }
}

/* ------------------------------------------------------------------ technique E */

/** Les gestes que tous les poulpes partagent, rappelés sous le choix de la technique. */
export const COMMON = [['surf', 'glisser'], ['encre', 'nuage d’encre'], ['jump', 'grimper'], [null, 'se balancer']];

export class TechPicker {
  constructor(onPick, { compact = false, key = (n) => n } = {}) {
    this.key = key;
    this.root = tpl(`<section class="gp-moves${compact ? ' gp-moves--compact' : ''}" aria-label="Ta technique">
  <div class="gp-moves__hero"><img alt="" data-ref="img"><div><p class="gp-moves__name" data-ref="name"></p><p class="gp-moves__trait" data-ref="trait"></p><p class="gp-moves__passive" data-ref="passive"></p></div></div>
  <p class="gp-moves__h"><kbd class="gp-key gp-moves__key" data-ref="key">E</kbd><span data-ref="title">Ta technique</span></p>
  <div class="gp-moves__list" data-ref="list">${'<button type="button" class="gp-mcard" aria-pressed="false"><span class="gp-mcard__trace"></span><span class="gp-mcard__txt"><span class="gp-mcard__name"></span><span class="gp-mcard__desc"></span><span class="gp-mcard__temps"></span></span></button>'.repeat(2)}</div>
  <p class="gp-moves__all" data-ref="all"></p>
  ${compact ? '' : '<svg class="gp-moves__edge" viewBox="0 0 40 400" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H15C33 52 34 96 21 148S4 236 17 288 30 366 20 400H0Z"/></svg>'}
</section>`);
    this.r = refs(this.root);
    this.hero = -1;
    this.cards = [...this.r.list.children];
    this.cards.forEach((b, i) => { b.dataset.move = i; b.addEventListener('click', () => onPick(this.hero, i)); });
  }

  set(hero, variant) {
    if (hero !== this.hero) {
      this.hero = hero;
      this.root.style.setProperty('--tint', TINTS[hero]);
      this.r.img.src = heroArt(hero);
      this.r.name.textContent = CREW[hero][0];
      this.r.trait.textContent = CREW[hero][2];
      this.r.passive.textContent = unbreak(CREW[hero][3]);
      this.cards.forEach((b, i) => {
        const m = TECHS[hero][i];
        b.hidden = !m;
        if (!m) return;
        b.children[0].innerHTML = traceSVG(m.id);
        b.children[1].children[0].textContent = m.name;
        b.children[1].children[1].textContent = unbreak(m.desc);
        b.children[1].children[2].textContent = `Recharge ${String(m.cooldown).replace('.', ',')}\u00a0s`;
        b.title = m.desc;
      });
    }
    this.cards.forEach((b, i) => b.setAttribute('aria-pressed', String(i === variant)));
    this.labels();
  }

  /** Touches affichées, relues après un remappage. */
  labels() {
    this.r.key.textContent = this.key('tech');
    this.r.all.innerHTML = 'Tous : ' + COMMON.map(([k, what]) => `<span><kbd class="gp-key">${k ? this.key(k) : 'Clic droit'}</kbd>${what}</span>`).join('');
  }
}

/* ------------------------------------------------------------------ arme et skins */

export class WeaponPicker {
  /** skins : { info(type), pick(type, skin) } fourni par UI ; info renvoie null pour une arme sans skin. */
  constructor({ skins, onChange, key = (n) => n }) {
    this.key = key;
    const p = uid('w');
    this.skins = skins;
    this.value = 5;
    this.root = tpl(`<fieldset class="gp-fieldset gp-wpick">
  <legend class="gp-sr">Ton arme</legend>
  <div class="gp-wpick__grid">${WEAPONS.map((w) => `<label class="gp-wcard">
    <input class="gp-sr" type="radio" name="${p}" value="${w.idx}"><img class="gp-wcard__art" src="${weaponArt(w.idx)}" alt=""><span class="gp-wcard__name">${w.name}</span>
  </label>`).join('')}</div>
  <div class="gp-skins"><div class="gp-skins__txt"><p class="gp-skins__name" data-ref="name"></p><p class="gp-skins__tip" data-ref="tip"></p><div class="gp-atout"><span class="gp-mcard__trace" data-ref="aTrace"></span><div><p class="gp-atout__nom"><kbd class="gp-key" data-ref="aKey">F</kbd><b data-ref="aNom"></b><small data-ref="aTemps"></small></p><p class="gp-atout__txt" data-ref="aTxt"></p></div></div></div>
  <ul class="gp-stats">${STATS.map(([, label]) => `<li><span>${label}</span><i><b></b></i></li>`).join('')}</ul>
  <div class="gp-skins__row" data-ref="row" role="group" aria-label="Skin de l’arme"></div><p class="gp-skins__how" data-ref="how"></p></div>
</fieldset>`);
    this.r = refs(this.root);
    this.skinRow = this.r.row;
    this.bars = [...this.root.querySelectorAll('.gp-stats b')];
    this.inputs = [...this.root.querySelectorAll('input')];
    this.root.addEventListener('change', (e) => { this.set(+e.target.value); onChange(this.value); });
    this.skinRow.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-skin]');
      if (!b || b.disabled) return;
      const n = +b.dataset.skin;
      if (this.skins.pick(this.value, n)) this.skinRow.querySelector(`[data-skin="${n}"]`)?.focus({ preventScroll: true });
    });
    this.set(this.value);
  }

  set(v) {
    this.value = weaponIndex(v);
    for (const i of this.inputs) i.checked = +i.value === this.value;
    this.refresh();
  }

  get() { return this.value; }
  labels() { this.r.aKey.textContent = this.key('atout'); }

  /** Relit les skins : image portée sur chaque carte, lettres A/B/C de l'arme choisie. */
  refresh() {
    for (const i of this.inputs) {
      const src = weaponArt(+i.value, this.skins.info(+i.value)?.chosen);
      const img = i.nextElementSibling;
      if (img.getAttribute('src') !== src) img.src = src;
    }
    const w = weaponInfo(this.value);
    this.r.name.textContent = w.name;
    this.r.tip.textContent = w.tip;
    const a = atoutOf(this.value);
    this.r.aTrace.innerHTML = traceSVG(a.id);
    this.r.aNom.textContent = a.name;
    this.r.aTxt.textContent = unbreak(a.desc);
    this.r.aTemps.textContent = `${a.charges > 1 ? a.charges + ' charges, ' : ''}${String(a.cooldown).replace('.', ',')}\u00a0s`;
    this.labels();
    this.bars.forEach((b, i) => { b.style.transform = `scaleX(${weaponStat(this.value, STATS[i][0]).toFixed(3)})`; });
    const info = this.skins.info(this.value);
    if (!info || !FAMILY_BY_TYPE[this.value]) {
      this.skinRow.textContent = '';
      this.r.how.textContent = 'Une seule finition pour cette arme.';
      return;
    }
    this.r.how.textContent = info.skins.every((s) => s.unlocked) ? 'Les trois finitions sont libres.' : `Tu as ${info.points} pts. ${SKIN_HOW}`;
    this.skinRow.innerHTML = info.skins.map((s, i) => {
      const on = i === info.chosen;
      const state = s.unlocked ? '' : `, encore ${s.need} points`;
      return `<button type="button" class="gp-skin${on ? ' is-on' : ''}${s.unlocked ? '' : ' is-locked'}" data-skin="${i}" aria-pressed="${on}" aria-label="Skin ${s.letter}, ${s.name}${state}" title="${s.name}${state}"${s.unlocked ? '' : ' disabled'}><img alt="" src="${weaponArt(this.value, i)}"><span>${s.name}</span>${s.unlocked ? '' : icon('lock')}</button>`;
    }).join('');
  }
}

/* ------------------------------------------------------------------ mode, carte, bots */

export class OptionsForm {
  constructor({ compact = false, onChange = null } = {}) {
    const p = this.p = uid('o');
    this.onChange = onChange;
    this.value = { mapIndex: 0, difficulty: 1, rule: 1 };
    const seg = (name, label, i, hint = '') => `<label class="gp-opt"><input class="gp-sr" type="radio" name="${p}-${name}" value="${i}"><span>${label}</span>${hint ? `<small>${hint}</small>` : ''}${name === 'diff' ? `<i class="gp-level" aria-hidden="true">${'<b></b>'.repeat(3)}</i>` : ''}</label>`;
    this.root = tpl(`<div class="gp-opts${compact ? ' gp-opts--compact' : ''}">
  <fieldset class="gp-fieldset gp-rule"><legend class="gp-label">Mode</legend><div class="gp-optlist" data-ref="rule">${RULES.map((l, i) => seg('rule', l, i, RULE_HINTS[i])).join('')}</div></fieldset>
  <fieldset class="gp-fieldset gp-maps"><legend class="gp-label">Carte</legend><div class="gp-optlist gp-optlist--maps" data-ref="maps"></div></fieldset>
  <fieldset class="gp-fieldset gp-field"><legend class="gp-label">Bots</legend><div class="gp-optlist gp-optlist--row" data-ref="diff">${DIFF_LABELS.map((l, i) => seg('diff', l, i)).join('')}</div></fieldset>
</div>`);
    this.r = refs(this.root);
    for (const [ref, key] of [['rule', 'rule'], ['maps', 'mapIndex'], ['diff', 'difficulty']]) {
      this.r[ref].addEventListener('change', (e) => { this.value[key] = +e.target.value; if (this.onChange) this.onChange(this.get()); });
    }
    this.set(this.value);
  }

  setMaps(maps) {
    this.r.maps.textContent = '';
    maps.forEach((m, i) => {
      const lab = el('label', 'gp-opt');
      const inp = el('input', 'gp-sr');
      inp.type = 'radio';
      inp.name = this.p + '-map';
      inp.value = String(i);
      inp.disabled = !!this.disabled;
      const art = arenaArt(m.id, true);
      if (art) { const img = el('img'); img.alt = ''; img.src = art; lab.append(img); lab.classList.add('gp-opt--map'); }
      lab.prepend(inp);
      lab.append(el('span', null, cleanName(m.name, 40)));
      if (m.blurb) lab.title = String(m.blurb);
      this.r.maps.append(lab);
    });
    this.set(this.value);
  }

  set(v) {
    const n = { ...this.value, ...(v || {}) };
    n.difficulty = Math.max(0, Math.min(2, Math.round(n.difficulty ?? 1) || 0));
    n.mapIndex = Math.max(0, Math.round(n.mapIndex ?? 0) || 0);
    n.rule = RULES[n.rule] ? n.rule : 0;
    this.value = n;
    for (const [ref, key] of [['rule', 'rule'], ['maps', 'mapIndex'], ['diff', 'difficulty']]) {
      for (const i of this.r[ref].querySelectorAll('input')) i.checked = +i.value === n[key];
    }
  }

  get() { return { rule: this.value.rule, mapIndex: this.value.mapIndex, difficulty: this.value.difficulty }; }

  setDisabled(on) {
    this.disabled = !!on;
    for (const i of this.root.querySelectorAll('input')) i.disabled = !!on;
    this.root.classList.toggle('is-disabled', !!on);
  }
}
