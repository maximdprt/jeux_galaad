import * as THREE from 'three';
import { mulberry32 } from './math.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const cache = new Map();
function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

/** Soft radial dot — particles, glows. */
export function softDotTexture() {
  return cached('softdot', () => {
    const c = canvas(64, 64);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return tex(c, false);
  });
}

/** Bubble: bright rim + specular dot. */
export function bubbleTexture() {
  return cached('bubble', () => {
    const c = canvas(64, 64);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 14, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,0.05)');
    grd.addColorStop(0.75, 'rgba(255,255,255,0.35)');
    grd.addColorStop(0.92, 'rgba(255,255,255,0.95)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(32, 32, 31, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.ellipse(23, 22, 6, 4, -0.6, 0, Math.PI * 2);
    g.fill();
    return tex(c, false);
  });
}

/** Ink puff: lumpy dark cloud with soft edge. */
export function inkPuffTexture() {
  return cached('ink', () => {
    const c = canvas(128, 128);
    const g = c.getContext('2d');
    const rnd = mulberry32(7);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 26;
      const x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
      const r = 18 + rnd() * 26;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.42)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
    }
    return tex(c, false);
  });
}

function shade(hex, dh, ds, dl) {
  const c = new THREE.Color(hex);
  c.offsetHSL(dh, ds, dl);
  return '#' + c.getHexString();
}

/** Mantle skin tinted from a base colour: darker back, lighter belly, chromatophore freckles. */
export function octopusSkinTexture(base = '#ff6b55') {
  return cached('skin' + base, () => {
    const W = 512, H = 256;
    const c = canvas(W, H);
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, shade(base, -0.01, 0.0, -0.18));
    grd.addColorStop(0.45, base);
    grd.addColorStop(0.8, shade(base, 0.02, -0.05, 0.12));
    grd.addColorStop(1, shade(base, 0.03, -0.15, 0.25));
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
    const rnd = mulberry32(42);
    const dark = new THREE.Color(base).offsetHSL(0, 0.05, -0.3);
    for (let i = 0; i < 125; i++) {
      const x = rnd() * W, y = Math.pow(rnd(), 1.6) * H * 0.85;
      const r = 1.5 + rnd() * 5.5;
      g.fillStyle = `rgba(${(dark.r * 255) | 0},${(dark.g * 255) | 0},${(dark.b * 255) | 0},${0.25 + rnd() * 0.35})`;
      g.beginPath();
      g.ellipse(x, y, r, r * (0.7 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 160; i++) {
      const x = rnd() * W, y = rnd() * H;
      g.fillStyle = `rgba(255,240,225,${0.15 + rnd() * 0.25})`;
      g.beginPath();
      g.arc(x, y, 0.8 + rnd() * 1.8, 0, Math.PI * 2);
      g.fill();
    }
    const t = tex(c);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  });
}

/** Tentacle skin: u = along length (0 root .. 1 tip), v = around. Suckers drawn low on the canvas, i.e. v ≈ [0, 0.5] after flipY. */
export function tentacleSkinTexture(base = '#ff6b55') {
  return cached('tentacle' + base, () => {
    const W = 512, H = 128;
    const c = canvas(W, H);
    const g = c.getContext('2d');
    const vg = g.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, shade(base, -0.01, 0, -0.14));
    vg.addColorStop(0.3, base);
    vg.addColorStop(0.48, shade(base, 0.02, -0.05, 0.12));
    vg.addColorStop(0.56, shade(base, 0.03, -0.25, 0.26));
    vg.addColorStop(1, shade(base, 0.03, -0.3, 0.3));
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
    const rnd = mulberry32(9);
    const dark = new THREE.Color(base).offsetHSL(0, 0.05, -0.3);
    for (let i = 0; i < 105; i++) {
      const x = rnd() * W, y = rnd() * H * 0.45;
      g.fillStyle = `rgba(${(dark.r * 255) | 0},${(dark.g * 255) | 0},${(dark.b * 255) | 0},${0.2 + rnd() * 0.3})`;
      g.beginPath();
      g.arc(x, y, 1 + rnd() * 3.2, 0, Math.PI * 2);
      g.fill();
    }
    const rows = [0.65, 0.86];
    for (let r = 0; r < rows.length; r++) {
      let x = 10 + r * 9;
      while (x < W - 4) {
        const k = x / W;
        const rad = Math.max(1.6, 12 * (1 - k * 0.8));
        const y = rows[r] * H;
        const sg = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
        sg.addColorStop(0, '#ab493f');
        sg.addColorStop(.24, '#f59877');
        sg.addColorStop(.36, '#ffd4bc');
        sg.addColorStop(0.55, '#fff1ea');
        sg.addColorStop(0.8, '#f8aa92');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = sg;
        g.beginPath();
        g.ellipse(x, y, rad, rad * 0.85, 0, 0, Math.PI * 2);
        g.fill();
        x += rad * 2.2 + 3;
      }
    }
    const t = tex(c);
    t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}

/** Name tag (with optional health bar) drawn on a canvas. */
export function nameTagCanvas(name, color, health = 1) {
  const c = canvas(256, 72);
  drawNameTag(c, name, color, health);
  return c;
}

export function drawNameTag(c, name, color, health = 1) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  g.font = '600 30px Fredoka, system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(2,10,24,0.85)';
  g.strokeText(name, 128, 26);
  g.fillStyle = color;
  g.fillText(name, 128, 26);
  if (health < 1) {
    g.fillStyle = 'rgba(2,10,24,0.75)';
    g.fillRect(58, 52, 140, 12);
    g.fillStyle = health > 0.35 ? '#7dffb2' : '#ff5a6e';
    g.fillRect(60, 54, 136 * Math.max(0, health), 8);
  }
}

/** Radial gradient for blob shadow. */
export function blobShadowTexture() {
  return cached('blob', () => {
    const c = canvas(64, 64);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.65)');
    grd.addColorStop(0.6, 'rgba(0,0,0,0.3)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return tex(c, false);
  });
}

/** Star sprite (4-point sparkle). */
export function sparkleTexture() {
  return cached('sparkle', () => {
    const c = canvas(64, 64);
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.2, 'rgba(255,255,255,0.6)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(32, 2); g.lineTo(32, 62);
    g.moveTo(2, 32); g.lineTo(62, 32);
    g.stroke();
    return tex(c, false);
  });
}

// One seamless highlight and machining pattern shared by the FPS gun finishes.
export function enamelTexture(){
  return cached('enamel',()=>{
    const c=canvas(256,256),g=c.getContext('2d');
    const grad=g.createLinearGradient(0,0,0,256);
    for(const [t,col] of [[0,'#d7dcf6'],[.23,'#ffffff'],[.5,'#e3e8fa'],[.79,'#fffdf9'],[1,'#d7dcf6']])grad.addColorStop(t,col);
    g.fillStyle=grad;g.fillRect(0,0,256,256);
    g.strokeStyle='rgba(47,45,95,.15)';
    for(let i=-256;i<256;i+=32){
      g.beginPath();g.moveTo(i,0);g.lineTo(i+256,256);g.stroke();
      g.fillStyle='rgba(255,255,255,.55)';g.fillRect(i+128,127,3,3);
    }
    const map=tex(c);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    return map;
  });
}
