// Captures déterministes du modèle de poulpe + mesure du coût de update().
// Prérequis : `npx vite --port 5179 --strictPort --bypass-lock` lancé depuis la racine du projet.
// Usage : node qa/model-run.mjs [état[@cam] ...]      ex. node qa/model-run.mjs idle swim@front
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'captures');
mkdirSync(out, { recursive: true });
const BASE = process.env.MODEL_URL || 'http://localhost:5179/qa/model-harness.html';
const DEFAULT = [
  'idle', 'idle@front', 'idle0', 'idle1', 'idle2', 'idle0@front', 'idle1@front', 'idle2@front', 'idle5', 'idle5@front', 'idle6', 'idle6@front', 'idle6@side', 'fire6',
  'walk', 'walk0', 'walk0@side', 'roll', 'roll@side', 'flick', 'charge50', 'charge100', 'charge100@front',
  'swim', 'swim@front', 'swimmove', 'swimmove@top', 'dive', 'pop', 'pop2', 'air', 'hit', 'dead', 'colors', 'bomb',
];
const states = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
const MAX_UPDATE_MS = 0.4;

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
  for (const spec of states) {
    const [s, cam] = spec.split('@');
    // le serveur Vite recharge la page quand un autre fichier du projet change : on réessaie
    for (let attempt = 1; ; attempt++) {
      try {
        await page.goto(`${BASE}?state=${s}${cam ? `&cam=${cam}` : ''}`, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__MODEL__ && window.__MODEL__.ready, null, { timeout: 60000 });
        await page.waitForTimeout(200);
        if (await page.evaluate(() => !!(window.__MODEL__ && window.__MODEL__.ready))) break;
      } catch (e) {
        if (attempt >= 3) throw e;
      }
    }
    const file = join(out, `model-${s}${cam ? `-${cam}` : ''}.png`);
    await page.screenshot({ path: file });
    console.log('capture', file);
  }
  await page.goto(`${BASE}?state=idle`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__MODEL__ && window.__MODEL__.ready, null, { timeout: 60000 });
  const ms = await page.evaluate(() => window.__MODEL__.bench(2400));
  console.log(`update() moyen par poulpe : mêlé ${ms.mixed.toFixed(4)} ms, marche ${ms.walking.toFixed(4)} ms (limite ${MAX_UPDATE_MS} ms)`);
  if (!(ms.mixed < MAX_UPDATE_MS && ms.walking < MAX_UPDATE_MS)) { console.error('ECHEC : update() trop lent'); failed = true; }
  // un rendu après le bench : les shaders doivent encore compiler sans erreur
  await page.evaluate(() => window.__MODEL__.render());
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
