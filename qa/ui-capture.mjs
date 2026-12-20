/**
 * Captures de l'interface (banc qa/ui-harness.html).
 * Usage : node qa/ui-capture.mjs [port] [filtre]   (serveur Vite déjà lancé)
 * Vérifie : aucune erreur console, aucun débordement horizontal ; écrit qa/captures/ui-*.png
 */
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'captures');
mkdirSync(out, { recursive: true });
const PORT = process.argv[2] || '5174';
const FILTER = process.argv[3] || '';
const BASE = `http://localhost:${PORT}/qa/ui-harness.html`;

const SCREENS = [
  'loading', 'title', 'solo', 'online', 'online-off', 'lobby-host', 'lobby-guest', 'settings', 'controls', 'controls-touch',
  'pause', 'results-win', 'results-lose', 'results-tie',
  'hud', 'hud-charge', 'hud-swim', 'hud-roller', 'hud-scores', 'hud-death', 'hud-touch', 'hud-hint', 'hud-countdown', 'hud-start',
];
const SIZES = [
  [1280, 720],
  [720, 800],
];
const PHONE = [844, 390];
const PHONE_SCREENS = ['title', 'solo', 'online', 'lobby-host', 'results-win', 'hud', 'hud-touch', 'hud-scores', 'pause'];

const WAIT = { 'results-win': 3600, 'results-lose': 3600, 'results-tie': 3600 };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--disable-gpu'] });
const problems = [];
let count = 0;

async function shoot(name, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?screen=${name}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 10000 });
  await page.waitForTimeout(WAIT[name] || 650);
  await page.evaluate(() => window.__fx && window.__fx());
  await page.waitForTimeout(110);
  await page.evaluate(() => window.__freeze && window.__freeze());
  const overflow = await page.evaluate(() => {
    const W = innerWidth;
    const bad = [];
    if (document.documentElement.scrollWidth > W + 1) bad.push('document scrollWidth ' + document.documentElement.scrollWidth);
    const desc = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + (e.textContent ? ' «' + e.textContent.trim().slice(0, 30) + '»' : '');
    for (const e of document.querySelectorAll('.gpui *')) {
      if (e.closest('.gp-sr')) continue;
      if (e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > W + 1 || r.left < -1) bad.push(desc(e) + ` [${Math.round(r.left)}→${Math.round(r.right)}]`);
      const cs = getComputedStyle(e);
      if (e.children.length === 0 && e.textContent.trim() && cs.overflowX === 'visible' && cs.display !== 'inline' && e.scrollWidth > e.clientWidth + 1 && !e.closest('[style*="ellipsis"]')) {
        let p = e; let ell = false;
        while (p && p !== document.body) { if (getComputedStyle(p).textOverflow === 'ellipsis') { ell = true; break; } p = p.parentElement; }
        if (!ell) bad.push(desc(e) + ` texte ${e.scrollWidth}>${e.clientWidth}`);
      }
    }
    return bad.slice(0, 12);
  });
  const file = join(out, `ui-${name}-${w}x${h}.png`);
  await page.screenshot({ path: file });
  count++;
  if (errors.length) problems.push(`${name} ${w}x${h} : erreurs console : ${errors.join(' | ')}`);
  if (overflow.length) problems.push(`${name} ${w}x${h} : débordements : ${overflow.join(' ; ')}`);
  await ctx.close();
}

for (const [w, h] of SIZES) {
  for (const s of SCREENS) if (!FILTER || s.includes(FILTER)) await shoot(s, w, h);
}
for (const s of PHONE_SCREENS) if (!FILTER || s.includes(FILTER)) await shoot(s, PHONE[0], PHONE[1]);

await browser.close();
console.log(`${count} captures dans ${out}`);
if (problems.length) {
  console.log('PROBLÈMES :\n- ' + problems.join('\n- '));
  process.exitCode = 1;
} else {
  console.log('OK : aucune erreur console, aucun débordement horizontal.');
}
