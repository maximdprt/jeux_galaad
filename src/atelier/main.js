// Atelier VFX : une page à part qui rejoue, avec le moteur du jeu, les tirs, les éliminations, les techniques
// et les propositions. Maxim coche ce qu'il veut, puis copie sa liste.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import fontUrl from '@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2?url';
import { loadFleet } from '../game/fleet.js';
import { Plateau, EAU_ALLIEE, EQUIPE, RAYON, OEIL } from '../render/plateau.js';
import { ELIMINATIONS } from '../fx/eliminations.js';
import { COMPETENCES } from '../fx/competences.js';
import { MOUVEMENTS, MECANIQUES } from '../fx/mecaniques.js';
import { TECHS } from '../game/moves.js';
import { CREW } from '../game/crew.js';
import { ARMES, X0, vol, chiffres } from './armes.js';
import './atelier.css';

const icones = import.meta.glob('../ui/icons/w*.webp', { eager: true, query: '?url', import: 'default' });
const vignettes = import.meta.glob('./vignettes/*.webp', { eager: true, query: '?url', import: 'default' });
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

/* ------------------------------------------------------------------ démonstrations des techniques et éliminations */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TECH_JEU = {
  demitour(P, a) { a.body.surf = true; for (let x = -6; x < 4; x += .8) P.sol.tache(x, 0, 1, a.c); a.va([2.4, 0], .9); P.apres(.9, () => a.look.set(-1, 0, 0)); a.pose('demitour', .3, { attente: .9, dir: V(-1, 0, 0), fx: true }); a.va([-5, 0], .9, { attente: 1 }); },
  tornade(P, a) { const b = P.acteur(4, { pos: [1.9, .8], vers: [-1, 0], equipe: 2 }), c = P.acteur(2, { pos: [-1.7, -1.4], vers: [1, 0], equipe: 2 }); a.renderPos.set(0, RAYON, 0); a.pose('tornade', .62, { attente: .5, fx: true }); b.va([5.4, 2], .5, { attente: .62, saut: 1 }); c.va([-4.6, -3.4], .5, { attente: .66, saut: 1 }); },
  vague(P, a) {
    a.renderPos.x = -5; const b = P.acteur(0, { pos: [1.6, .4], vers: [-1, 0], equipe: 2 }); a.pose('vague', .5, { attente: .5, fx: true });
    const w = { pos: V(-4, 0, 0), dir: V(1, 0, 0), age: 0, fade: 1, dead: false, team: 1 }; let pris = false;
    P.suite(.95, (t, dt, k) => { w.age = t; w.pos.x = -4 + 10 * k; w.fade = 1 - Math.max(0, k - .88) * 8; P.fx.crests([w], () => EAU_ALLIEE, dt); P.sol.tache(w.pos.x, 0, 1.6, a.c);
      if (!pris && w.pos.x > b.pos.x - .8) { pris = true; P.onProjectileHit({ pos: b.pos.clone(), shooter: a }, b, 35, V(1, 0, 0)); b.va([5.6, .8], .75, { saut: 1.5 }); b.pose('salto', .75); } }, .72);
  },
  tunnel(P, a) { a.renderPos.x = -4; a.but = V(4, 0, 0); for (const x of [-4, 4]) P.sol.tache(x, 0, 1.7, a.c); a.pose('tunnel', .4, { attente: .5, fx: true }); P.apres(.9, () => { a.renderPos.x = 4; a.avant.copy(a.renderPos); a.model.avatar?.spawn(); a.va([4, 0, 1.5], .22, { ease: (k) => 1 - (1 - k) ** 2 }); a.va([4, 0, 0], .3, { attente: .22, ease: (k) => k * k }); }); },
  meteore(P, a) { const b = P.acteur(0, { pos: [2, .6], vers: [-1, 0], equipe: 2 }); a.va([0, 0, 5], .7, { attente: .2, ease: (k) => 1 - (1 - k) ** 2 }); a.pose('meteore', 1, { attente: .9, fx: true }); a.va([0, 0, 0], .24, { attente: 1.17, ease: (k) => k * k }); a.pose('meteore', .5, { attente: 1.41, phase: 1, fx: true }); P.apres(1.41, () => P.E.peindre(V(0, 0, 0), 2.6, a.c)); b.va([5.4, 1.6], .5, { attente: 1.45, saut: 1.1 }); },
  rebond(P, a) { a.pose('rebond', .8, { attente: .3, fx: true }); a.pose('rebond', .4, { attente: .95, phase: 1, fx: true }); a.va([.6, 0, 4.6], .55, { attente: .95, ease: (k) => 1 - (1 - k) ** 2 }); a.va([2.4, 0, 0], .6, { attente: 1.5, ease: (k) => k * k }); },
  propulsion(P, a) { a.renderPos.x = -5; a.va([-4, 0, 2.2], .4, { attente: .2 }); a.pose('propulsion', 1.5, { attente: .55, dir: V(1, .3, 0), fx: true }); a.va([5, 0, 3.6], 1.5, { attente: .55 }); a.va([6.4, 0, 0], .6, { attente: 2.05, ease: (k) => k * k }); },
  ventouses(P, a) { P.bloc([.4, 3.6, 0, 6, .5, 4]); a.renderPos.x = -3; a.va([0, 0, 2.55], .45, { attente: .2 }); a.pose('ventouses', 2, { attente: .6, fx: true }); P.suite(2, () => { a.body.grounded = false; }, .6); a.mitraille(.6, 2.6); a.va([1, 0, 0], .5, { attente: 2.65, ease: (k) => k * k }); },
};
const techniques = TECHS.flatMap((l, hero) => l.map((t) => ({
  id: t.id, nom: t.name, tag: CREW[hero][0], texte: t.desc, plus: `Recharge : ${t.cooldown} s. Même technique, nouvelle animation.`, dejaLa: true, dur: 3.4,
  cam: t.id === 'ventouses' ? [[-2.4, 2.1, 7], [0, 2.2, 0]] : ['meteore', 'rebond'].includes(t.id) ? [[-1.5, 4, 10], [.3, 1.9, 0]] : [[-1, 4.2, 9.6], [.2, .9, 0]],
  jouer(P) { TECH_JEU[t.id](P, P.acteur(hero, { pos: [0, 0], vers: [1, 0] })); },
})));
const eliminations = ELIMINATIONS.map((k, i) => ({
  ...k, id: 'kill-' + k.id, dejaLa: i === 0, plus: i === 0 ? 'C’est celle qui est branchée dans le jeu en ce moment.' : null, dur: 3.3, cam: [[-2.6, 3, 7.4], [.7, 1.2 + ([1, 4].includes(i) ? 1 : 0), 0]],
  jouer(P) {
    P.style = i;
    const a = P.acteur(3, { pos: [-4.6, 0], arme: 5 }), b = P.acteur([4, 0, 1, 2, 0, 4, 1, 3, 4, 2][i], { pos: [.6, 0], vers: [-1, 0], equipe: 2, vie: 44 });
    a.mitraille(.6, .35); b.va([.9, 0], .6);
  },
}));

const LETTRE = { tornade: 'A', meteore: 'B', tunnel: 'C', vague: 'D' };
for (const t of techniques) t.lettre = LETTRE[t.id];
techniques.push({ id: 'plongee', lettre: 'N', nom: 'Plongée', tag: 'Tous', texte: 'Dans ta flaque, tu t’enfonces jusqu’aux yeux et tu avances sous la surface. Ta réserve se remplit, un sillage en V te trahit.', plus: 'Commune à tous les pilotes, touche C.', dejaLa: true, sansChoix: true, dur: 4, cam: [[-1, 4, 9], [0, .4, 0]],
  jouer(P) { const a = P.acteur(1, { pos: [-4.6, 0] }); for (let x = -3.6; x < 3.8; x += .8) P.sol.tache(x, 0, 1.5, a.c); a.va([-3, 0], .5, { attente: .2 }); P.apres(.7, () => { a.body.dive = true; P.E.couronne(V(-3, .02, 0), .4, 1.4, .7, .35, a.c); }); a.va([2.8, 0], 1.9, { attente: .8, ease: (k) => k * k * (3 - 2 * k) }); P.apres(2.8, () => { a.body.dive = false; P.E.gerbe(V(2.8, .1, 0), 10, 3, 5.5, .12, 1, a.c, 0); P.E.anneau(V(2.8, .05, 0), .4, 2, .4, a.c); }); a.va([4.4, 0], .5, { attente: 2.9 }); } });
techniques.sort((a, b) => (a.lettre || 'Z').localeCompare(b.lettre || 'Z'));
for (const t of techniques) t.sansChoix = true;

const PAGES = [
  { id: 'armes', nom: 'Armes', titre: 'Les 9 armes', note: 'Pointillé : blanc tout droit, jaune l’eau freine, orange elle tombe.', liste: ARMES },
  { id: 'retenues', nom: 'Retenues', titre: 'Tes techniques', note: 'A, B, C, D et N suivent tes planches et sont dans le jeu.', liste: techniques, sansNumero: true },
  { id: 'competences', nom: 'À choisir', titre: `${COMPETENCES.length} compétences`, note: 'E à M viennent de tes planches, les autres sont de moi. Aucune n’est dans le jeu.', liste: COMPETENCES, sansNumero: true },
  { id: 'kills', nom: 'Kills', titre: '10 éliminations', note: 'La couleur est toujours celle du tueur.', liste: eliminations },
  { id: 'mouvements', nom: 'Mouvements', titre: '10 mouvements', note: 'Le premier est déjà refait, les autres sont à choisir.', liste: MOUVEMENTS },
  { id: 'mecaniques', nom: 'Mécaniques', titre: '8 mécaniques', note: 'Des règles de jeu, pas seulement des effets.', liste: MECANIQUES },
];

/* ------------------------------------------------------------------ scène */
class Scene {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .95;
    const s = this.s = new THREE.Scene(); s.background = new THREE.Color(0x1d2f73); s.fog = new THREE.Fog(0x1d2f73, 26, 78);
    const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .5; pm.dispose();
    const cle = new THREE.DirectionalLight(0xfff4e2, 2.5); cle.position.set(-3, 7, 6);
    const dos = new THREE.DirectionalLight(0x8fdcff, 1.7); dos.position.set(4, 4, -6);
    s.add(new THREE.HemisphereLight(0xe4f2ff, 0x3a4a94, 1), cle, dos);
    const large = new THREE.Mesh(new THREE.CircleGeometry(160, 40), new THREE.MeshStandardMaterial({ color: 0x33479b, roughness: .8 })); large.rotation.x = -Math.PI / 2; large.position.y = -.03; s.add(large);
    s.add(this.sol(false), this.regle = this.sol(true));
    this.P = new Plateau(s, { taille: [68, 24], px: 30, traces: true });
    this.cam = new THREE.PerspectiveCamera(36, 1, .1, 160);
    this.but = [V(0, 4, 10), V(0, 1, 0)]; this.reg = V(0, 1, 0); this.tour = 0; this.haut = 0; this.zoom = 1;
    this.nombres();
    this.vitesse = 1;
  }
  sol(regle) {
    const c = document.createElement('canvas'), k = 24; c.width = 68 * k; c.height = 24 * k; const x = c.getContext('2d');
    if (!regle) {
      x.fillStyle = '#33479b'; x.fillRect(0, 0, c.width, c.height);
      x.strokeStyle = '#4259b3'; x.lineWidth = 2; for (let i = 0; i <= 68; i += 2) { x.beginPath(); x.moveTo(i * k, 0); x.lineTo(i * k, c.height); x.stroke(); } for (let i = 0; i <= 24; i += 2) { x.beginPath(); x.moveTo(0, i * k); x.lineTo(c.width, i * k); x.stroke(); }
    } else { // règle en mètres, devant la ligne de tir
      x.fillStyle = '#FBF4E6'; x.font = `700 ${k * .85}px Fredoka, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (let m = 0; m <= 60; m += 5) { const X = (m + X0 + 34) * k; x.fillRect(X - 2, 10.2 * k, 4, 3.9 * k); if (m) x.fillText(`${m} m`, X, 14.9 * k); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(68, 24), regle ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }) : new THREE.MeshStandardMaterial({ map: t, roughness: .8 }));
    m.rotation.x = -Math.PI / 2; m.position.y = regle ? .02 : 0; m.renderOrder = regle ? 1 : 0; return m;
  }
  /** Dégâts affichés à l'impact, regroupés par rafale. */
  nombres() {
    const zone = $('#degats'), libre = [];
    for (let i = 0; i < 14; i++) { const n = el('b'); n.hidden = true; zone.append(n); libre.push({ n, t: 9, p: V(0, 0, 0) }); }
    this.deg = libre;
    this.P.chiffres = (p, d, mort) => {
      let o = libre.find((q) => q.t < .16 && q.p.distanceTo(p) < 1.4);
      if (!o) { o = libre.reduce((a, b) => (a.t > b.t ? a : b)); o.v = 0; o.p.copy(p); o.p.y += .75; }
      o.v += d; o.t = 0; o.n.textContent = Math.round(o.v); o.n.className = mort || o.v >= 90 ? 'gros' : '';
    };
  }
  joue(d, vue = 'cam') {
    this.d = d; this.P.vide(); this.t = 0; this.regle.visible = !!d.regle;
    for (const o of this.deg) o.t = 9; $('#ecran').replaceChildren();
    d.jouer(this.P); this.vue(vue);
  }
  vue(v) { const c = (v === 'cote' && this.d.cote) || (v === 'cote' ? [[this.d.cam[1][0], 1.6, Math.max(9, this.d.cam[0][2] * 1.05)], this.d.cam[1]] : v === 'pres' ? [[this.d.regle ? X0 + 2.6 : this.d.cam[1][0] - 1.4, 1.9, this.d.regle ? 3.4 : 4.6], [this.d.regle ? X0 + 1.4 : this.d.cam[1][0], 1, 0]] : this.d.cam); this.but[0].set(...c[0]); this.but[1].set(...c[1]); this.fixe = v; }
  taille() {
    const c = this.r.domElement, w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false); this.P.traces.material.uniforms.uPx.value = 5 * this.r.getPixelRatio(); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  cadre(k) {
    const [o, r] = this.but, d = o.clone().sub(r); // écran étroit : on recule pour garder la largeur de scène
    d.multiplyScalar(Math.max(1, 1.95 / this.cam.aspect) * this.zoom); d.applyAxisAngle(V(0, 1, 0), this.tour); d.y = Math.max(.3 - r.y, d.y + this.haut * d.length());
    this.cam.position.lerp(d.add(r), k); this.reg.lerp(r, k); this.cam.lookAt(this.reg);
  }
  avance(dt, k = 1 - Math.exp(-dt * 7)) {
    this.t += dt * this.vitesse;
    this.P.update(dt * this.vitesse, this.cam.position);
    this.cadre(k);
    const w = this.r.domElement.clientWidth, h = this.r.domElement.clientHeight;
    for (const o of this.deg) { o.t += dt * this.vitesse; o.n.hidden = o.t > .8; if (o.t > .8) continue; const q = _p.copy(o.p); q.y += o.t * .7; q.project(this.cam); o.n.style.transform = `translate(${(q.x + 1) / 2 * w}px, ${(1 - q.y) / 2 * h}px) translate(-50%,-50%) scale(${1 + .5 * Math.max(0, 1 - o.t * 9)})`; o.n.style.opacity = Math.min(1, (.8 - o.t) * 4); }
    this.r.render(this.s, this.cam);
  }
}
const _p = new THREE.Vector3();

/* ------------------------------------------------------------------ graphique de chute */
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, a, txt) { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (txt != null) n.textContent = txt; return n; }
function courbe(type) {
  const W = 380, H = 150, g = 26, b = 122, mx = 45, my = 2.6, X = (x) => g + x / mx * (W - g - 8), Y = (y) => b - y / my * (b - 10);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Hauteur du tir selon la distance' });
  for (let m = 0; m <= 40; m += 10) { s.append(svg('line', { x1: X(m), x2: X(m), y1: 10, y2: b, class: 'g' }), svg('text', { x: X(m), y: b + 17, 'text-anchor': m ? 'middle' : 'start' }, `${m} m`)); }
  s.append(svg('line', { x1: X(0), x2: X(mx), y1: Y(RAYON + OEIL), y2: Y(RAYON + OEIL), class: 'mire' }), svg('text', { x: W - 8, y: Y(RAYON + OEIL) - 6, 'text-anchor': 'end' }, 'là où tu vises'), svg('line', { x1: X(0), x2: X(mx), y1: b, y2: b, class: 'sol' }));
  const trace = (t, c, w) => { if (t === 11) return; const p = vol(t).filter((q, i) => i % 3 === 0 && q[0] <= mx); s.append(svg('path', { d: 'M' + p.map((q) => `${X(q[0]).toFixed(1)} ${Y(Math.min(my, q[1])).toFixed(1)}`).join('L'), fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); return p[p.length - 1]; };
  for (const a of ARMES) if (a.arme !== type) trace(a.arme, '#d6cbb2', 1.6);
  trace(type, ARMES.find((a) => a.arme === type).couleur, 4.5);
  return s;
}

/* ------------------------------------------------------------------ interface */
const CLE = 'gravipoulpe-atelier';
let choix = {}; try { choix = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* stockage indisponible : la liste reste en mémoire */ }
const garde = () => { try { localStorage.setItem(CLE, JSON.stringify(choix)); } catch { /* idem */ } };

function interface_(S) {
  let page = PAGES[0], d = page.liste[0], vue = 'cam', enchaine = false, pause = false;
  const onglets = $('#onglets'), liste = $('#liste');
  PAGES.forEach((p) => { const b = el('button', '', p.nom); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.page = p.id; b.onclick = () => ouvre(p); onglets.append(b); });

  const compte = () => { const n = Object.values(choix).filter((v) => v === 'oui').length; $('#copier span').textContent = n ? `Copier mes choix (${n})` : 'Copier mes choix'; $('#copier').disabled = !Object.keys(choix).length; };
  function ouvre(p, item = p.liste[0]) {
    page = p; for (const b of onglets.children) b.setAttribute('aria-selected', b.dataset.page === p.id);
    $('#titre').textContent = p.titre; $('#note').textContent = p.note;
    liste.replaceChildren(...p.liste.map((it, i) => {
      const b = el('button', 'carte'); b.type = 'button'; b.dataset.id = it.id; b.onclick = () => montre(it);
      const img = it.arme != null ? icones[`../ui/icons/w${it.arme}.webp`] : vignettes[`./vignettes/${it.id}.webp`];
      const v = el('span', 'vue' + (it.arme != null ? ' arme' : '')); if (img) { const m = el('img'); m.src = img; m.alt = ''; v.append(m); } b.append(v);
      const t = el('span', 'nom'); t.append(el('b', '', p.sansNumero || it.arme != null ? `${it.lettre ? it.lettre + '. ' : ''}${it.nom}` : `${i + 1}. ${it.nom}`)); if (it.tag) t.append(el('small', '', it.tag)); b.append(t);
      const m = el('i', 'marque'); b.append(m); return b;
    }));
    marques(); montre(item);
  }
  const marques = () => { for (const b of liste.children) { b.classList.toggle('oui', choix[b.dataset.id] === 'oui'); b.classList.toggle('non', choix[b.dataset.id] === 'non'); } compte(); };
  function montre(it) {
    d = it; for (const b of liste.children) { const on = b.dataset.id === it.id; b.setAttribute('aria-current', on); if (on) { const z = liste, r = b.getBoundingClientRect(), q = z.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom) z.scrollTop += r.top - q.top - 20; if (r.left < q.left || r.right > q.right) z.scrollLeft += r.left - q.left - 20; } }
    $('#nom').textContent = it.nom; $('#texte').textContent = it.texte; $('#plus').textContent = it.plus || ''; $('#plus').hidden = !it.plus;
    const e = $('#etat'); e.textContent = it.dejaLa ? 'Dans le jeu' : 'Proposition'; e.className = it.dejaLa ? 'la' : '';
    const k = $('#touche'); k.hidden = !it.touche; k.textContent = it.touche ? (it.touche) : '';
    const f = $('#fiche'); f.hidden = it.arme == null;
    if (it.arme != null) { const c = chiffres(it.arme); $('#mode').textContent = c.mode; $('#courbe').replaceChildren(courbe(it.arme)); $('#chiffres').replaceChildren(...c.lignes.flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)])); }
    $('#vote').hidden = !!it.sansChoix; vote();
    S.tour = S.haut = 0; S.zoom = 1; if (vue === 'pres') vue = 'cam'; S.joue(it, vue); boutons();
  }
  const vote = () => { $('#oui').setAttribute('aria-pressed', choix[d.id] === 'oui'); $('#non').setAttribute('aria-pressed', choix[d.id] === 'non'); };
  const pose = (v) => { if (choix[d.id] === v) delete choix[d.id]; else choix[d.id] = v; garde(); vote(); marques(); };
  $('#oui').onclick = () => pose('oui'); $('#non').onclick = () => pose('non');
  const boutons = () => { for (const b of document.querySelectorAll('[data-vue]')) b.setAttribute('aria-pressed', b.dataset.vue === vue); $('#lent').setAttribute('aria-pressed', S.vitesse < 1); $('#pause').setAttribute('aria-pressed', pause); $('#pause').textContent = pause ? 'Lire' : 'Pause'; $('#suite').setAttribute('aria-pressed', enchaine); };
  for (const b of document.querySelectorAll('[data-vue]')) b.onclick = () => { vue = b.dataset.vue; S.tour = S.haut = 0; S.zoom = 1; S.vue(vue); boutons(); };
  $('#lent').onclick = () => { S.vitesse = S.vitesse < 1 ? 1 : .25; boutons(); };
  $('#pause').onclick = () => { pause = !pause; boutons(); };
  $('#suite').onclick = () => { enchaine = !enchaine; boutons(); };
  const pas = (n) => { const l = page.liste; montre(l[(l.indexOf(d) + n + l.length) % l.length]); };
  addEventListener('keydown', (e) => { if (e.target.closest?.('input,textarea')) return; if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); pas(1); } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); pas(-1); } });
  $('#copier').onclick = async () => {
    const lignes = ['Mes choix pour Gravipoulpe :'];
    for (const p of PAGES) for (const [v, nom] of [['oui', 'je garde'], ['non', 'je ne veux pas']]) { const l = p.liste.filter((i) => choix[i.id] === v).map((i) => i.nom); if (l.length) lignes.push(`${p.nom}, ${nom} : ${l.join(', ')}`); }
    const texte = lignes.join('\n'), b = $('#copier span');
    try { await navigator.clipboard.writeText(texte); b.textContent = 'Copié, colle-le dans le chat'; }
    catch { const z = $('#secours'); z.hidden = false; z.value = texte; z.focus(); z.select(); b.textContent = 'Copie le texte ci-dessous'; }
    setTimeout(compte, 2600);
  };
  S.P.gicle = (c) => { // taches sur l'écran, vers les bords
    const z = $('#ecran'); if (z.children.length > 16) return; const n = svg('svg', { viewBox: '-50 -50 100 100' }), a = Math.random() * 6.3; let q = '';
    for (let i = 0; i <= 40; i++) { const t = i / 40 * 6.283, r = 30 + 8 * Math.cos(t * 9 + a) + 5 * Math.sin(t * 4); q += `${i ? 'L' : 'M'}${(Math.cos(t) * r).toFixed(1)} ${(Math.sin(t) * r).toFixed(1)}`; }
    n.append(svg('path', { d: q + 'Z', fill: c })); for (let i = 0; i < 4; i++) n.append(svg('circle', { cx: Math.cos(a + i * 1.7) * 42, cy: Math.sin(a + i * 1.7) * 42, r: 2 + Math.random() * 4, fill: c }));
    const cote = Math.random() < .7 ? 1 : 0; n.style.left = `${cote ? 72 + Math.random() * 24 : Math.random() * 90}%`; n.style.top = `${cote ? Math.random() * 90 : Math.random() < .5 ? -6 : 84}%`; n.style.width = `${10 + Math.random() * 12}%`; z.append(n); setTimeout(() => n.remove(), 1700);
  };
  // orbite
  const c = S.r.domElement; let g = null;
  c.addEventListener('pointerdown', (e) => { g = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => { if (!g) return; S.tour -= (e.clientX - g[0]) * .007; S.haut = Math.max(-.4, Math.min(.9, S.haut + (e.clientY - g[1]) * .004)); g = [e.clientX, e.clientY]; });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { g = null; });
  c.addEventListener('wheel', (e) => { e.preventDefault(); S.zoom = Math.max(.45, Math.min(2, S.zoom * (1 + Math.sign(e.deltaY) * .08))); }, { passive: false });
  new ResizeObserver(() => S.taille()).observe(c); S.taille();
  const voulu = new URLSearchParams(location.search).get('voir') || location.hash.slice(1); const p0 = PAGES.find((p) => p.id === voulu || p.liste.some((i) => i.id === voulu)) || PAGES[0];
  ouvre(p0, p0.liste.find((i) => i.id === voulu) || p0.liste[0]); S.cadre(1);
  let avant = performance.now();
  const boucle = (n) => {
    if (!window.__arret) requestAnimationFrame(boucle);
    const dt = Math.min(.05, (n - avant) / 1000); avant = n; if (dt <= 0) return;
    if (pause) { S.cadre(1 - Math.exp(-dt * 7)); S.r.render(S.s, S.cam); return; }
    S.avance(dt);
    if (S.t > d.dur) { if (enchaine) pas(1); else S.joue(d, vue); }
  };
  requestAnimationFrame(boucle);
  window.__atelier = { S, PAGES, ouvre, montre, pas };
}

(async () => {
  try {
    const f = new FontFace('Fredoka', `url(${fontUrl}) format('woff2')`, { weight: '300 700' });
    await Promise.all([loadFleet(), Promise.race([f.load().then((x) => document.fonts.add(x)), new Promise((r) => setTimeout(r, 1500))])]);
    interface_(new Scene($('#scene'))); $('#attente').remove();
  } catch (e) { console.error(e); $('#attente').textContent = /webgl/i.test(e.message) ? 'Ton navigateur ne peut pas afficher la 3D.' : 'Le chargement a échoué. Recharge la page.'; }
})();
