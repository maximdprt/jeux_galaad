// Minimap : tout le terrain vu de dessus, sa base en bas. Peinture en direct, alliés, adversaires, tirs, vagues,
// éliminations et zone. Un seul canvas : aucune écriture dans la page pendant le match.
import * as THREE from 'three';
import { NX, NY, NZ } from '../world/wet.js';
import { HALF_X, HALF_Z } from '../world/plans.js';
import { CREW } from '../game/crew.js';

const ROW = NX, SLICE = NX * NY, PAS = 2; // cases par mètre du champ mouillé
const _o = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), _c = new THREE.Color();
const octets = (h) => { _c.set(h); return [_c.r, _c.g, _c.b].map((v) => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055))); };

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas; this.x = canvas.getContext('2d');
    this.fond = document.createElement('canvas'); this.fond.width = NX; this.fond.height = NZ;
    this.peint = document.createElement('canvas'); this.peint.width = NX; this.peint.height = NZ;
    this.px = this.peint.getContext('2d'); this.img = this.px.createImageData(NX, NZ);
    this.morts = []; this.pings = []; this.vies = new Map(); this.prochain = 0; this.vu = true;
    new ResizeObserver(() => { this.k = 0; }).observe(canvas);
  }

  /** Plan du terrain : hauteur du sol sous chaque case, relevée une fois par arène. */
  plan(arena) {
    this.arena = arena; this.h = new Uint8Array(NX * NZ); this.vies.clear(); this.morts.length = 0;
    const x = this.fond.getContext('2d'), im = x.createImageData(NX, NZ), H = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const r = arena.raycast(_o.set(i / PAS - HALF_X, 26, j / PAS - HALF_Z), DOWN, 40); H[j * NX + i] = r ? r.point.y : -9; }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, y = H[k], o = k * 4; if (y < -2) continue;
      this.h[k] = Math.max(0, Math.min(NY - 1, Math.round(y * PAS)));
      let bord = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = H[Math.min(NZ - 1, Math.max(0, j + b)) * NX + Math.min(NX - 1, Math.max(0, i + a))]; if (y - q > .7) bord = 1; }
      const t = Math.min(1, Math.max(0, y) / 7), c = bord ? [251, 244, 230] : [52 + 88 * t, 74 + 96 * t, 146 + 74 * t];
      im.data.set([c[0], c[1], c[2], 255], o);
    }
    x.putImageData(im, 0, 0);
  }

  _peinture(wet, couleurs) {
    const d = this.img.data, w = wet.data, [a, b] = couleurs.map(octets);
    for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++, k++) {
      const q = (j * SLICE + this.h[k] * ROW + i) * 2, u = w[q], v = w[q + 1], o = k * 4, c = u >= v ? a : b;
      if (Math.max(u, v) < 110) { d[o + 3] = 0; continue; }
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 235;
    }
    this.px.putImageData(this.img, 0, 0);
  }

  ping(pos, couleur) { this.pings.push({ x: pos.x, z: pos.z, t: 0, c: couleur }); }

  montre(on) { if (on !== this.vu) { this.vu = on; this.canvas.style.visibility = on ? '' : 'hidden'; } }

  /** jeu : l'objet Game. Trente images par seconde suffisent. */
  tick(jeu) {
    const pas = jeu.realTime - (this.quand ?? -1); if (pas >= 0 && pas < 1 / 31) return; this.quand = jeu.realTime;
    if (pas < 0 || pas > .5) return;
    const cv = this.canvas, moi = jeu.local; if (!moi) return;
    if (this.arena !== jeu.arena) this.plan(jeu.arena);
    if (!this.k) { const w = cv.clientWidth, h = cv.clientHeight, p = Math.min(devicePixelRatio || 1, 2); if (!w) return; cv.width = Math.round(w * p); cv.height = Math.round(h * p); this.k = Math.min(cv.width / (2 * HALF_X), cv.height / (2 * HALF_Z)); this.p = p; }
    if ((this.prochain -= pas) <= 0) { this.prochain = .12; this._peinture(jeu.arena.wet, jeu.teamColors); }
    const x = this.x, k = this.k, s = moi.team === 1 ? 1 : -1, W = cv.width, H = cv.height, u = this.p * Math.max(.72, cv.clientWidth / 158);
    const X = (p) => W / 2 + p.x * k * s, Y = (p) => H / 2 + p.z * k * s;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
    x.save(); x.translate(W / 2, H / 2); x.scale(s * k / PAS, s * k / PAS); x.imageSmoothingEnabled = true; x.drawImage(this.fond, -NX / 2, -NZ / 2); x.drawImage(this.peint, -NX / 2, -NZ / 2); x.restore();
    const col = (t) => jeu.teamColors[t - 1], rond = (px, py, r) => { x.beginPath(); x.arc(px, py, r, 0, 7); };
    if (jeu.pvp?.rule === 2) { x.lineWidth = 3 * u; x.strokeStyle = '#fff'; x.setLineDash([5 * u, 4 * u]); rond(W / 2, H / 2, 5.8 * k); x.stroke(); x.setLineDash([]); }
    for (const w of jeu.arena.waves || []) { x.strokeStyle = '#fff'; x.lineWidth = 3 * u; const px = X(w.pos), py = Y(w.pos), a = w.dir.x * s, b = w.dir.z * s; x.beginPath(); x.moveTo(px - b * 2.1 * k, py + a * 2.1 * k); x.quadraticCurveTo(px + a * 1.6 * k, py + b * 1.6 * k, px + b * 2.1 * k, py - a * 2.1 * k); x.stroke(); }
    for (const p of jeu.projectiles.list) { if (p.delay > 0) continue; x.fillStyle = p.team === moi.team ? '#fff' : col(p.team); rond(X(p.pos), Y(p.pos), (p.w.kind === 'lob' ? 2.2 : 1.3) * u); x.fill(); }
    // éliminations : une croix qui s'efface
    for (const c of jeu.combatants) { if (c.dummy) continue; const avant = this.vies.get(c.id); if (avant && !c.alive) this.morts.push({ x: c.renderPos.x, z: c.renderPos.z, t: 0, c: col(c.team) }); this.vies.set(c.id, c.alive); }
    this.morts = this.morts.filter((m) => (m.t += pas) < 3);
    for (const m of this.morts) { const a = Math.min(1, 3 - m.t), r = (m.t < .25 ? 9 - m.t * 16 : 5) * u, px = X(m), py = Y(m); x.globalAlpha = a; x.lineCap = 'round'; for (const [l, c] of [[5.5, '#0C1740'], [2.6, m.c]]) { x.lineWidth = l * u; x.strokeStyle = c; x.beginPath(); x.moveTo(px - r, py - r); x.lineTo(px + r, py + r); x.moveTo(px + r, py - r); x.lineTo(px - r, py + r); x.stroke(); } x.globalAlpha = 1; }
    this.pings = this.pings.filter((m) => (m.t += pas) < 2.4);
    for (const m of this.pings) { x.strokeStyle = '#FFD84A'; x.lineWidth = 2.5 * u; x.globalAlpha = Math.min(1, 2.4 - m.t); rond(X(m), Y(m), (4 + (m.t * 14) % 14) * u); x.stroke(); x.globalAlpha = 1; }
    // poulpes : une goutte qui pointe où il regarde ; soi-même en dernier, avec son champ de vue
    for (const c of [...jeu.combatants.filter((c) => c !== moi), moi]) {
      if (!c.alive || c.dummy) continue;
      if (c.team !== moi.team && jeu.atouts?.voile(moi.eye, c.renderPos, moi.team)) continue; // caché par l'encre
      const px = X(c.renderPos), py = Y(c.renderPos), a = Math.atan2(c.look.z * s, c.look.x * s), r = (c === moi ? 6.2 : 5) * u, allie = c.team === moi.team;
      if (c === moi) { x.fillStyle = 'rgba(255,255,255,.26)'; x.beginPath(); x.moveTo(px, py); x.arc(px, py, 11 * k, a - .62, a + .62); x.fill(); }
      x.save(); x.translate(px, py); x.rotate(a);
      x.beginPath(); x.arc(0, 0, r, .62, 5.66); x.lineTo(r * 1.95, 0); x.closePath();
      x.lineJoin = 'round'; x.lineWidth = 3.2 * u; x.strokeStyle = allie ? '#fff' : '#0C1740'; x.stroke(); x.fillStyle = col(c.team); x.fill();
      x.fillStyle = allie ? CREW[c.hero][1] : '#0C1740'; rond(0, 0, r * .46); x.fill();
      x.restore();
    }
  }
}
