// Zones mouillées : l'eau d'équipe laissée par les tirs sur les sols et les murs, pendant 8 s.
//
// Un seul champ 3D sert au jeu et à l'image : une case tous les 50 cm, un canal par équipe. La surface
// est mouillée là où le champ dépasse 0,5 ; l'eau la plus récente chasse l'autre. Ce que le joueur voit
// est donc exactement ce sur quoi il peut glisser, plonger ou grimper.
import { HALF_X, HALF_Z } from './plans.js';

export const WET_LIFE = 8;
const FADE = 1, TICK = .1, SOFT = 1.5; // assèchement, cadence, largeur du bord (m)
const S = 2; // cases par mètre
export const NX = 2 * HALF_X * S + 1, NY = 24, NZ = 2 * HALF_Z * S + 1;
const OX = HALF_X * S, OZ = HALF_Z * S, ROW = NX, SLICE = NX * NY;
export const BRICK = 16;
const BX = Math.ceil(NX / BRICK), BZ = Math.ceil(NZ / BRICK);

export class Wet {
  constructor() {
    const n = NX * NY * NZ;
    this.data = new Uint8Array(n * 2); // valeur affichée
    this.peak = new Uint8Array(n * 2);
    this.until = new Float32Array(n * 2);
    this.dirty = new Uint8Array(BX * BZ);
    this.changed = false;
    this.time = 0;
    this.next = 0;
    this.stamps = [];
  }

  clear() {
    this.data.fill(0); this.peak.fill(0); this.until.fill(0);
    this.stamps.length = 0;
    this.dirty.fill(1);
    this.changed = true;
    this.next = 0;
  }

  /** Flaque de rayon `r` posée au point `p` d'une surface de normale `n`. */
  stamp(team, p, n, r) {
    if (team !== 1 && team !== 2) return;
    const R = r + SOFT / 2, { data, peak, until } = this, end = this.time + WET_LIFE;
    const x0 = Math.max(0, Math.ceil((p.x - R) * S + OX)), x1 = Math.min(NX - 1, Math.floor((p.x + R) * S + OX));
    const y0 = Math.max(0, Math.ceil((p.y - R) * S)), y1 = Math.min(NY - 1, Math.floor((p.y + R) * S));
    const z0 = Math.max(0, Math.ceil((p.z - R) * S + OZ)), z1 = Math.min(NZ - 1, Math.floor((p.z + R) * S + OZ));
    if (x0 > x1 || y0 > y1 || z0 > z1) return;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x - OX) / S - p.x, dy = y / S - p.y, dz = (z - OZ) / S - p.z;
      const h = dx * n.x + dy * n.y + dz * n.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz + h * h); // l'éclaboussure s'étale plus qu'elle ne monte
      const f = Math.min(255, Math.round((.5 + (r - d) / SOFT) * 255));
      if (f <= 0) continue;
      const k = (z * SLICE + y * ROW + x) * 2, mine = k + team - 1, other = k + 2 - team;
      if (f >= data[mine]) { peak[mine] = data[mine] = f; until[mine] = end; } else if (f > 90) until[mine] = end, data[mine] = peak[mine];
      if (data[other] > 255 - f) peak[other] = data[other] = 255 - f;
    }
    const box = { x0, x1, y0, y1, z0, z1, end };
    this._touch(box);
    this.stamps.push(box);
  }

  _touch(b) {
    this.changed = true;
    for (let j = b.z0 / BRICK | 0; j <= (b.z1 / BRICK | 0); j++) for (let i = b.x0 / BRICK | 0; i <= (b.x1 / BRICK | 0); i++) this.dirty[j * BX + i] = 1;
  }

  update(time) {
    this.time = time;
    if (time < this.next) return;
    this.next = time + TICK;
    const { data, peak, until, stamps } = this;
    let gone = 0;
    for (const b of stamps) { // rangées par date : les plus anciennes d'abord
      if (b.end - FADE > time) break;
      for (let z = b.z0; z <= b.z1; z++) for (let y = b.y0; y <= b.y1; y++) {
        let k = (z * SLICE + y * ROW + b.x0) * 2;
        for (let x = b.x0; x <= b.x1; x++) for (let c = 0; c < 2; c++, k++) {
          if (!peak[k]) continue;
          const left = until[k] - time;
          if (left < FADE) data[k] = left <= 0 ? peak[k] = 0 : peak[k] * left / FADE;
        }
      }
      this._touch(b);
      if (b.end + TICK < time) gone++;
    }
    if (gone) stamps.splice(0, gone);
  }

  /** Équipe dont l'eau couvre ce point (1 ou 2), 0 au sec. */
  at(x, y, z) {
    const fx = x * S + OX, fy = Math.max(0, y * S), fz = z * S + OZ;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i < 0 || k < 0 || i >= NX - 1 || j >= NY - 1 || k >= NZ - 1) return 0;
    const u = fx - i, v = fy - j, w = fz - k, d = this.data;
    let a = 0, b = 0;
    for (let q = 0; q < 8; q++) {
      const di = q & 1, dj = q >> 1 & 1, dk = q >> 2;
      const m = (di ? u : 1 - u) * (dj ? v : 1 - v) * (dk ? w : 1 - w);
      if (!m) continue;
      const o = ((k + dk) * SLICE + (j + dj) * ROW + i + di) * 2;
      a += m * d[o]; b += m * d[o + 1];
    }
    return Math.max(a, b) < 127.5 ? 0 : a >= b ? 1 : 2;
  }

  /** Appelle `send(x, z, largeur, profondeur, octets)` pour les briques modifiées, `max` par image : le reste attend la suivante. */
  drain(send, max = 16) {
    if (!this.changed) return;
    this.changed = false;
    this.cursor ??= 0;
    const total = BX * BZ;
    this.brick ??= new Uint8Array(BRICK * BRICK * NY * 2);
    for (let n = 0; n < total; n++) {
      const q = (this.cursor + n) % total, i = q % BX, j = q / BX | 0;
      if (!this.dirty[q]) continue;
      if (!max--) { this.changed = true; this.cursor = q; return; }
      this.dirty[q] = 0;
      const x = i * BRICK, z = j * BRICK, w = Math.min(BRICK, NX - x), d = Math.min(BRICK, NZ - z);
      let o = 0;
      for (let c = z; c < z + d; c++) for (let y = 0; y < NY; y++, o += w * 2) {
        const k = (c * SLICE + y * ROW + x) * 2;
        this.brick.set(this.data.subarray(k, k + w * 2), o);
      }
      send(x, z, w, d, this.brick);
    }
  }
}
