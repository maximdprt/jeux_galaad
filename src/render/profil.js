// Quel rendu pour cette machine ? Mesuré une fois au chargement, gardé pour les visites suivantes.
/** `on` : profil léger. Lu à la création des matériaux de l'arène, donc changé seulement entre deux parties. */
export const ECO = { on: false };

const CLE = 'gp.machine', VERSION = 1;
export function lireMachine(gpu) {
  try { const m = JSON.parse(localStorage.getItem(CLE) || 'null'); return m && m.v === VERSION && m.gpu === gpu ? m : null; } catch { return null; }
}
export function garderMachine(m) { try { localStorage.setItem(CLE, JSON.stringify({ v: VERSION, ...m })); } catch { /* navigation privée */ } }

/** Vrai quand le navigateur dessine avec le processeur : accélération matérielle coupée ou pilote refusé. */
export const sansCarte = (gpu) => /swiftshader|llvmpipe|softpipe|basic render|software/i.test(gpu);

/** Coût d'une image en millisecondes, carte graphique comprise : on attend la fin du dessin en relisant un pixel. */
export function mesurer(renderer, dessiner, budget = 700) {
  const gl = renderer.getContext(), px = new Uint8Array(4), temps = [], debut = performance.now();
  const image = () => { const t = performance.now(); dessiner(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
  image(); image(); // premières images : envois et compilations, hors mesure
  while (temps.length < 9 && (temps.length < 2 || performance.now() - debut < budget)) temps.push(image());
  return temps.sort((a, b) => a - b)[temps.length >> 1];
}

/**
 * Finesse de l'image pendant la partie. Elle descend vite et d'un seul coup quand la machine peine, remonte rarement,
 * et jamais deux fois au même endroit : un va-et-vient se voit plus qu'une image un peu moins fine.
 */
export class Finesse {
  constructor() { this.valeur = 1; this.plancher = .5; this.plafond = 1; this.reset(); }
  reset() { this.t = 0; this.durees = []; this.calme = 0; this.essai = null; }
  /** Durée réelle d'une image (s). Rend la nouvelle finesse, ou null. */
  note(dt) {
    if (dt > .4) return null; // onglet en veille, chargement
    this.durees.push(dt); this.t += dt;
    if (this.t < (this.essai ? 1.4 : .9) || this.durees.length < 8) return null;
    const l = this.durees.sort((a, b) => a - b), ms = l[l.length >> 1] * 1000, lent = l[l.length * .9 | 0] * 1000;
    this.durees = []; this.t = 0; this.ms = ms;
    if (this.essai) { // la dernière baisse a-t-elle servi ? sinon ce n'est pas l'image qui coûte : on la rend
      const { avant, de } = this.essai; this.essai = null;
      if (ms > avant * .95) { this.repos = 12; this.plancher = Math.max(this.plancher, de); return this._va(de); }
    }
    if (this.repos > 0) { this.repos--; return null; }
    if (ms > 19.5 && this.valeur > this.plancher) {
      const vise = Math.max(this.plancher, Math.min(this.valeur - .08, this.valeur * Math.sqrt(15.5 / ms))); // le coût suit le nombre de pixels
      this.essai = { avant: ms, de: this.valeur }; this.calme = 0; this.plafond = Math.min(this.plafond, this.valeur - .04);
      return this._va(vise);
    }
    this.calme = ms < 17.2 && lent < 19 ? this.calme + 1 : 0;
    if (this.calme > 14 && this.valeur < this.plafond - .03) { this.calme = 0; return this._va(Math.min(this.plafond, this.valeur + .08)); }
    return null;
  }
  _va(v) { v = Math.round(v * 50) / 50; if (v === this.valeur) return null; this.valeur = v; return v; }
}
