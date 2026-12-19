/**
 * Runs the bot test bench in headless Chrome and checks the targets.
 *   node qa/bot-run.mjs [--port 5175] [--dur 180] [--seed 1] [--maps 0,1,2] [--no-extra] [--no-shots] [--env]
 * Exit code 1 on console errors or missed targets.
 */
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const PORT = +opt('port', 5175);
const DUR = +opt('dur', 180);
const SEED = +opt('seed', 1);
const MAPSEL = opt('maps', '0,1,2').split(',').map(Number);
const EXTRA = !args.includes('--no-extra');
const SHOTS = !args.includes('--no-shots');
const ENVLOG = args.includes('--env');
const here = path.dirname(fileURLToPath(import.meta.url));
const capDir = path.join(here, 'captures');
fs.mkdirSync(capDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const consoleErrors = [];
const failures = [];

async function runMatch({ map, diff, seed, label, shots }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${label}] ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${label}] pageerror: ${e.message}\n${e.stack || ''}`));
  await page.goto(`http://localhost:${PORT}/qa/bot-harness.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__botReady === true, null, { timeout: 60000 });
  await page.evaluate((o) => window.__bot.init(o), { map, diff, seed });
  const views = ['duel', 'chase', 'overview'];
  const chunks = shots ? 3 : 1;
  let wall = 0;
  for (let i = 0; i < chunks; i++) {
    const r = await page.evaluate(([s, v]) => window.__bot.run(s, v), [DUR / chunks, shots ? 1.5 : 0]);
    wall += r.wallMs;
    if (shots) {
      const info = await page.evaluate((v) => window.__bot.render(v), views[i]);
      const file = path.join(capDir, `bot-${label}-${i + 1}-${views[i]}.png`);
      await page.screenshot({ path: file });
      console.log(`  capture ${path.basename(file)} : ${info}`);
    }
  }
  const stats = await page.evaluate((k) => { window.__bot.finish(k); return window.__BOTSTATS__[k]; }, label);
  stats.wallMs = wall;
  await page.close();
  return stats;
}

function line(s) {
  const k = s.killsByWeapon;
  return `élim ${s.kills} (gicleur ${k.squirt} / bombe ${k.bomb} / harpon ${k.harpoon} / trou noir ${k.well}) | morts ${s.deaths} dont vide ${s.voidDeaths}, trou noir central ${s.blackHoleDeaths}, auto ${s.selfKills} (env ${s.envDeathPct} %) | ` +
    `planètes ${s.planetChanges} | sol ${s.groundPct} % (${s.avgGroundSecondsPerBot} s sol / ${s.avgAirSecondsPerBot} s air par bot) | distance ${s.distance} u | grappins ${s.grapples} (ratés ${s.grappleMisses}) jets ${s.inkJets} sauts ${s.jumps} perles ${s.pearls} | ` +
    `tirs ${JSON.stringify(s.shots)} touches ${JSON.stringify(s.hits)} | bloqués ${s.stuckEvents.length} (immobilité max ${s.maxStillSeconds} s) | ${s.wallMs} ms`;
}

const all = {};
try {
  for (const map of MAPSEL) {
    const label = `map${map}-normal`;
    console.log(`\n== carte ${map}, 6 bots « normal », ${DUR} s, graine ${SEED}`);
    const s = await runMatch({ map, diff: 1, seed: SEED, label, shots: SHOTS });
    all[label] = s;
    console.log('  ' + line(s));
    for (const b of s.perBot) console.log(`    ${b.name.padEnd(12)} K/D ${b.kills}/${b.deaths} env ${b.envDeaths} sol ${b.groundPct}% dist ${b.distance} planètes ${b.planetChanges} dégâts ${b.damage} | ${JSON.stringify(b.persona)}`);
    if (s.stuckEvents.length) console.log('    bloqués : ' + JSON.stringify(s.stuckEvents));
    if (ENVLOG) for (const e of s.envLog) console.log(`    ENV ${e.bot} t=${e.t} ${e.cause} sinceHit=${e.sinceHit}\n      ` + e.trace.join('\n      '));
    if (s.errors.length) failures.push(`${label}: ${s.errors[0]}`);
    const k = s.killsByWeapon;
    if (s.kills < 25 * DUR / 180) failures.push(`${label}: ${s.kills} éliminations < 25`);
    if (!(k.squirt > 0 && k.bomb > 0 && k.harpoon > 0)) failures.push(`${label}: une arme sans élimination ${JSON.stringify(k)}`);
    if (s.planetChanges < 10) failures.push(`${label}: ${s.planetChanges} changements de planète < 10`);
    if (s.envDeathPct >= 15) failures.push(`${label}: ${s.envDeathPct} % de morts par le vide / le trou noir`);
    if (s.stuckEvents.length > 0) failures.push(`${label}: ${s.stuckEvents.length} bot(s) bloqué(s)`);
  }
  if (EXTRA) {
    console.log('\n== difficulté (informatif)');
    for (const [name, diff] of [['facile', 0], ['coriace', 2]]) {
      const s = await runMatch({ map: 0, diff, seed: SEED, label: `map0-${name}`, shots: false });
      all[`map0-${name}`] = s;
      console.log(`  carte 0, 6 bots « ${name} » : ` + line(s));
    }
    for (const map of MAPSEL) {
      const s = await runMatch({ map, diff: [0, 1, 2], seed: SEED, label: `map${map}-mixte`, shots: false });
      all[`map${map}-mixte`] = s;
      const by = [0, 1, 2].map((d) => {
        const bs = s.perBot.filter((b) => b.difficulty === d);
        return `${['facile', 'normal', 'coriace'][d]} K/D ${bs.reduce((a, b) => a + b.kills, 0)}/${bs.reduce((a, b) => a + b.deaths, 0)} dégâts ${bs.reduce((a, b) => a + b.damage, 0)}`;
      });
      console.log(`  carte ${map}, 2 bots par niveau : ${by.join(' | ')} | env ${s.envDeathPct} %`);
    }
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(capDir, 'bot-stats.json'), JSON.stringify(all, null, 1));
if (consoleErrors.length) {
  console.error('\nERREURS CONSOLE :\n' + [...new Set(consoleErrors)].slice(0, 20).join('\n'));
  failures.push(`${consoleErrors.length} erreur(s) console`);
}
if (failures.length) {
  console.error('\nÉCHEC :\n - ' + failures.join('\n - '));
  process.exit(1);
}
console.log('\nOK : tous les objectifs sont atteints.');
