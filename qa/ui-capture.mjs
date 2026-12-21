/**
 * Captures de l'interface sur le banc qa/ui-harness.html (aucun WebGL), avec contrôles automatiques.
 * Usage : qa/verrou.sh node qa/ui-capture.mjs [dossier] [filtre de scène] [tailles 1280x720,390x844,844x390] [couple de couleurs]
 * Contrôles : erreurs de page, débordement horizontal, texte coupé, contraste du texte sous 4,5:1, texte sous 13 px, cible tactile sous 44 px.
 */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';

const [out = 'qa/runs/ui', filter = '', sizes = '1280x720,390x844,844x390', couleurs = '0'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const SCREENS = ['loading', 'title', 'solo', 'online', 'online-off', 'lobby-host', 'lobby-guest', 'settings', 'controls', 'controls-pad', 'pause',
  'results-win', 'results-lose', 'results-tie', 'hud', 'hud-start', 'hud-count', 'hud-low', 'hud-scores', 'hud-death', 'hud-spectator', 'hud-hint'];
const TOUCH = { hud: 'hud-touch', 'hud-low': 'hud-touch-low', 'hud-start': 'hud-touch-start', pause: 'pause-touch' };

const server = await createServer({ configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0] + 'qa/ui-harness.html';
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
const problems = [];
let count = 0;

/** Exécuté dans la page. */
function audit(small) {
  const bad = [];
  const name = (e) => (e.className?.baseVal ?? e.className ?? '').toString().split(' ')[0] + ' « ' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24) + ' »';
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length < 4 ? [...m, 1] : m; };
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const under = (e) => { // premier fond plein, couches translucides mélangées ; null sur une image
    const layers = [];
    for (let a = e; a; a = a.parentElement) {
      const cs = getComputedStyle(a), c = parse(cs.backgroundColor);
      if (cs.backgroundImage.includes('url')) return null;
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) return layers.reverse().reduce((b, t) => t.slice(0, 3).map((v, i) => v * t[3] + b[i] * (1 - t[3])), [0, 0, 0]);
    }
    return null;
  };
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page plus large que la fenêtre');
  for (const e of document.querySelectorAll('.gpui *')) {
    if (e.closest('svg') || e.closest('.gp-sr') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('[inert]')) continue;
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (!r.width || !r.height) continue;
    const clipped = e.closest('.gp-tank__bar, .gp-hp__bar, .gp-progress, .gp-reward__bar, .gp-ring');
    if (!clipped && (r.right > innerWidth + 1 || r.left < -1)) bad.push('déborde ' + name(e));
    if (e.matches('button, .gp-opt, .gp-wcard') && small && (r.height < 43.5 || r.width < 43.5)) bad.push(`cible ${Math.round(r.width)}×${Math.round(r.height)} ` + name(e));
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    if (e.scrollWidth > e.clientWidth + 1 && !(small && e.matches('.gp-nm')) && cs.display !== 'inline') bad.push('texte coupé ' + name(e));
    if (parseFloat(cs.fontSize) < 12.9) bad.push('petit texte ' + cs.fontSize + ' ' + name(e));
    const bg = under(e);
    if (!bg) continue;
    const a = lum(parse(cs.color)), b = lum(bg), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (k < 4.5) bad.push('contraste ' + k.toFixed(2) + ' ' + name(e));
  }
  return [...new Set(bad)].slice(0, 14);
}

for (const size of sizes.split(',')) {
  const [width, height] = size.split('x').map(Number), small = width < 1000;
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const s of SCREENS) {
    if (filter && !new RegExp(filter).test(s)) continue;
    const scene = (small && TOUCH[s]) || s;
    await page.goto(`${url}?screen=${scene}&couleurs=${couleurs}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
    await page.waitForTimeout(450);
    await page.evaluate(() => window.__fx());
    await page.waitForTimeout(170);
    await page.evaluate(() => window.__freeze());
    const bad = await page.evaluate(audit, small);
    await page.screenshot({ path: `${out}/${size}-${s}.jpg`, type: 'jpeg', quality: 88 });
    count++;
    for (const x of [...errors.splice(0).map((e) => 'erreur ' + e), ...bad]) problems.push(`${size} ${s} : ${x}`);
  }
  await page.close();
}
await browser.close();
await server.close();
console.log(`${count} captures dans ${out}`);
if (problems.length) { console.log('PROBLÈMES\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('RÉUSSI ui-capture : ni erreur, ni débordement, ni texte coupé, contraste et tailles corrects');
