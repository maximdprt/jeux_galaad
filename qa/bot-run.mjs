/**
 * Runs the bot test bench (Turf War, 5 v 5) in headless Chrome and checks the targets.
 *   node qa/bot-run.mjs [--port 5175] [--dur 180] [--seed 1] [--maps 0,1,2] [--diff 1] [--extra] [--no-shots] [--env] [--stuck]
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
const DIFF = +opt('diff', 1);
const MAPSEL = opt('maps', '0,1,2').split(',').map(Number);
const EXTRA = args.includes('--extra');
const SHOTS = !args.includes('--no-shots');
const ENVLOG = args.includes('--env');
const STUCKLOG = args.includes('--stuck');
const here = path.dirname(fileURLToPath(import.meta.url));
const capDir = path.join(here, 'captures');
fs.mkdirSync(capDir, { recursive: true });
const DN = ['facile', 'normal', 'coriace'];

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
  await page.evaluate((o) => window.__bot.init(o), { map, diff, seed, duration: DUR });
  // captures: an action shot mid-match, a painter, then the painted map at the end (two sides)
  const plan = shots ? [[0.35, 'action'], [0.3, 'roller'], [0.35, 'overview']] : [[1, null]];
  let wall = 0;
  for (let i = 0; i < plan.length; i++) {
    const [frac, view] = plan[i];
    const r = await page.evaluate(([s, v]) => window.__bot.run(s, v), [DUR * frac, view ? 1.5 : 0]);
    wall += r.wallMs;
    if (view) {
      const views = view === 'overview' ? ['overview', 'overview2'] : [view];
      for (const v of views) {
        const info = await page.evaluate((vv) => window.__bot.render(vv), v);
        const file = path.join(capDir, `bot-${label}-${i + 1}-${v}.png`);
        await page.screenshot({ path: file });
        console.log(`  capture ${path.basename(file)} : ${info}`);
      }
    }
  }
  const stats = await page.evaluate((k) => { window.__bot.finish(k); return window.__BOTSTATS__[k]; }, label);
  stats.wallMs = wall;
  await page.close();
  return stats;
}

function line(s) {
  return `surface ${s.coverage.total} % (éq.1 ${s.coverage.t1} % / éq.2 ${s.coverage.t2} %) | peinture par arme ${JSON.stringify(s.paintShareByWeapon)} | ` +
    `élim ${s.kills} ${JSON.stringify(s.killsByWeapon)} | morts ${s.deaths} dont vide ${s.voidDeaths}, trou noir ${s.blackHoleDeaths} (${s.envDeathPct} %) | ` +
    `nage ${s.swimSeconds} s | rampes ${s.padUses} (ratées ${s.padFails}) grappins ${s.grapples} (ratés ${s.grappleMisses}) bombes ${s.bombs} super ${s.specials} grands bonds ${s.inkLaunches} sauts ${s.jumps} | ` +
    `planètes ${s.planetChanges} | bloqués ${s.stuckEvents.length} (immobilité max ${s.maxStillSeconds} s) | modes ${JSON.stringify(s.modeSeconds)} | ${s.wallMs} ms`;
}

function check(label, s) {
  const k = DUR / 180;
  if (s.errors.length) failures.push(`${label}: ${s.errors[0]}`);
  if (s.coverage.total < 45) failures.push(`${label}: surface totale ${s.coverage.total} % < 45 %`);
  if (s.coverage.t1 < 15 || s.coverage.t2 < 15) failures.push(`${label}: une équipe sous 15 % (${s.coverage.t1} / ${s.coverage.t2})`);
  if (s.kills < 10 * k) failures.push(`${label}: ${s.kills} éliminations < 10`);
  for (const [w, p] of Object.entries(s.paintShareByWeapon)) if (p < 8) failures.push(`${label}: ${w} ne peint que ${p} % < 8 %`);
  if (s.padUses < 5 * k) failures.push(`${label}: ${s.padUses} rampes < 5`);
  if (s.specials < 3 * k) failures.push(`${label}: ${s.specials} super-attaques < 3`);
  if (s.envDeathPct >= 15) failures.push(`${label}: ${s.envDeathPct} % de morts par le vide / le trou noir`);
  if (s.stuckEvents.length > 0) failures.push(`${label}: ${s.stuckEvents.length} bot(s) bloqué(s)`);
}

const all = {};
try {
  for (const map of MAPSEL) {
    const label = `map${map}-${DN[DIFF]}`;
    console.log(`\n== carte ${map}, 5 contre 5 « ${DN[DIFF]} », ${DUR} s, graine ${SEED}`);
    const s = await runMatch({ map, diff: DIFF, seed: SEED, label, shots: SHOTS });
    all[label] = s;
    console.log('  ' + line(s));
    console.log('  planètes : ' + s.planetCoverage.map((p) => `${p.planet}:${p.t1}/${p.t2}`).join('  ') + '   évolution : ' + s.coverageTimeline.map((c) => `${c.t}s ${c.t1}/${c.t2}`).join(' '));
    for (const b of s.perBot) console.log(`    éq.${b.team} ${b.name.padEnd(12)} ${b.weapon.padEnd(8)} K/D ${b.kills}/${b.deaths} env ${b.envDeaths} peint ${String(b.painted).padStart(5)} u² nage ${b.swim}s rampes ${b.pads} grappins ${b.grapples} bombes ${b.bombs} super ${b.specials} planètes ${b.planetChanges}`);
    if (s.stuckEvents.length) {
      console.log('    bloqués : ' + s.stuckEvents.map((e) => `${e.bot}(${e.weapon}) t=${e.t} planète ${e.planet}`).join(' ; '));
      if (STUCKLOG) for (const e of s.stuckEvents.slice(0, 4)) console.log(`    STUCK ${e.bot} t=${e.t}\n      ` + e.trace.join('\n      '));
    }
    if (ENVLOG) for (const e of s.envLog) console.log(`    ENV ${e.bot} t=${e.t} ${e.cause} sinceHit=${e.sinceHit}\n      ` + e.trace.join('\n      '));
    check(label, s);
  }
  if (EXTRA) {
    console.log('\n== difficulté (informatif)');
    for (const [name, diff] of [['facile', 0], ['coriace', 2]]) {
      const s = await runMatch({ map: 0, diff, seed: SEED, label: `map0-${name}`, shots: false });
      all[`map0-${name}`] = s;
      console.log(`  carte 0, 10 bots « ${name} » : ` + line(s));
    }
    for (const map of MAPSEL) {
      // team 1 easy against team 2 tough
      const s = await runMatch({ map, diff: [0, 2], seed: SEED, label: `map${map}-facile-vs-coriace`, shots: false });
      all[`map${map}-facile-vs-coriace`] = s;
      const by = [1, 2].map((t) => {
        const bs = s.perBot.filter((b) => b.team === t);
        return `éq.${t} (${DN[bs[0].difficulty]}${bs.some((b) => b.difficulty !== bs[0].difficulty) ? ' mixte' : ''}) ${t === 1 ? s.coverage.t1 : s.coverage.t2} % K/D ${bs.reduce((a, b) => a + b.kills, 0)}/${bs.reduce((a, b) => a + b.deaths, 0)}`;
      });
      console.log(`  carte ${map} : ${by.join(' | ')} | env ${s.envDeathPct} % | bloqués ${s.stuckEvents.length}`);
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
