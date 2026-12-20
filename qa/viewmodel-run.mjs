// Captures déterministes du viewmodel + mesure du coût de update().
// Prérequis : `npx vite --port 5176 --strictPort` lancé depuis la racine du projet.
// Usage : node qa/viewmodel-run.mjs [état ...]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'captures');
mkdirSync(out, { recursive: true });
const BASE = process.env.VM_URL || 'http://localhost:5176/qa/viewmodel-harness.html';
const DEFAULT = ['idle0', 'idle1', 'idle2', 'run', 'fire0', 'fire1', 'fire2', 'reload', 'reload2', 'switch', 'grapple', 'dead'];
const states = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
const MAX_UPDATE_MS = 0.5;

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  for (const s of states) {
    // le serveur Vite recharge la page quand un autre fichier du projet change : on réessaie
    for (let attempt = 1; ; attempt++) {
      try {
        await page.goto(`${BASE}?state=${s}`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__VM__ && window.__VM__.ready, null, { timeout: 60000 });
        await page.waitForTimeout(150);
        if (await page.evaluate(() => !!(window.__VM__ && window.__VM__.ready))) break;
      } catch (e) {
        if (attempt >= 3) throw e;
      }
    }
    const file = join(out, `vm-${s}.png`);
    await page.screenshot({ path: file });
    console.log('capture', file);
  }
  const ms = await page.evaluate(() => window.__VM__.bench(3000));
  console.log(`update() moyen : ${ms.toFixed(4)} ms (limite ${MAX_UPDATE_MS} ms)`);
  if (!(ms < MAX_UPDATE_MS)) { console.error('ECHEC : update() trop lent'); failed = true; }
  // un rendu après le bench : les shaders doivent encore compiler sans erreur
  await page.evaluate(() => window.__VM__.render());
} catch (e) {
  console.error('ECHEC :', e.message);
  failed = true;
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(`ECHEC : ${errors.length} erreur(s) console`);
  for (const e of errors) console.error('  ' + e);
  failed = true;
}
console.log(failed ? 'RESULTAT : ECHEC' : 'RESULTAT : OK');
process.exit(failed ? 1 : 0);
