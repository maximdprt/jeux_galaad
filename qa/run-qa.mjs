// Full-game QA: plays every map with scripted input through window.__QA__, takes screenshots,
// and fails on any console error. Usage: node qa/run-qa.mjs [baseUrl]
// Default base URL serves the production build (npm run build && npx vite preview --port 4173).
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2] || 'http://localhost:4173/';
mkdirSync('qa/captures', { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error' && !/favicon|404 \(Not Found\)|GPU stall|accounts\.google/i.test(t)) problems.push('console: ' + t);
});
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const wait = (ms) => page.waitForTimeout(ms);
const st = () => page.evaluate(() => window.__QA__.state());

await page.goto(base);
await page.waitForFunction(() => window.__QA__ && window.__QA__.state().mode === 'title', null, { timeout: 90000 });
await wait(2500);
await page.screenshot({ path: 'qa/captures/game-title.png' });
let s = await st();
check('écran titre', s.screen === 'title', `bots en fond: ${s.combatants.length}`);

for (const map of [0, 1, 2]) {
  await page.evaluate((m) => window.__QA__.startSolo({ mapIndex: m, bots: 5 }), map);
  await wait(4200); // countdown
  s = await st();
  check(`carte ${map} : match lancé`, s.mode === 'match' && s.matchState === 'playing', `${s.map}, ${s.combatants.length} poulpes`);
  check(`carte ${map} : joueur au sol`, !!s.local && s.local.grounded, JSON.stringify(s.local?.pos));
  await page.screenshot({ path: `qa/captures/game-${map}-spawn.png` });

  // walk forward + strafe, look around
  await page.evaluate(() => window.__QA__.input({ moveY: 1, moveX: 0.3 }));
  await wait(1500);
  const s1 = await st();
  const moved = Math.hypot(...s1.local.pos.map((v, i) => v - s.local.pos[i]));
  check(`carte ${map} : déplacement`, moved > 4, `${moved.toFixed(1)} u en 1,5 s`);

  // jump
  await page.evaluate(() => window.__QA__.input({ moveY: 1, jumpPressed: true, jumpHeld: true }));
  await wait(60);
  await page.evaluate(() => window.__QA__.input({ moveY: 1, jumpHeld: true }));
  await wait(250);
  const s2 = await st();
  check(`carte ${map} : saut`, !s2.local.grounded, `au sol=${s2.local.grounded}`);
  await wait(900);

  // aim at the closest octopus and fire the squirter
  const target = await page.evaluate(() => window.__QA__.closest());
  if (target) await page.evaluate((p) => window.__QA__.lookAt(p[0], p[1], p[2]), target.pos);
  await page.evaluate(() => window.__QA__.input({ fireHeld: true, firePressed: true }));
  await wait(700);
  await page.screenshot({ path: `qa/captures/game-${map}-fire.png` });
  const s3 = await st();
  check(`carte ${map} : tir`, s3.local.ammo[0] < 32 || s3.projectiles > 0, `munitions ${s3.local.ammo[0]}, projectiles ${s3.projectiles}`);

  // switch to bomb + fire, then harpoon
  await page.evaluate(() => window.__QA__.input({ weaponSel: 1 }));
  await wait(60);
  await page.evaluate(() => window.__QA__.input({ fireHeld: true, firePressed: true }));
  await wait(900);
  await page.evaluate(() => window.__QA__.input({ weaponSel: 2 }));
  await wait(60);
  await page.evaluate(() => window.__QA__.input({ firePressed: true, fireHeld: true }));
  await wait(400);
  const s4 = await st();
  check(`carte ${map} : armes 2 et 3`, s4.local.weapon === 2 && s4.local.ammo[1] < 4, `arme ${s4.local.weapon}, bombes ${s4.local.ammo[1]}, harpons ${s4.local.ammo[2]}`);

  // gravity well
  await page.evaluate(() => window.__QA__.input({ wellPressed: true }));
  await wait(60);
  await page.evaluate(() => window.__QA__.input({}));
  await wait(1300);
  const s5 = await st();
  check(`carte ${map} : trou noir de poche`, s5.wells > 0, `puits actifs ${s5.wells}`);
  await page.screenshot({ path: `qa/captures/game-${map}-well.png` });

  // ink dash
  const before = (await st()).local.pos;
  await page.evaluate(() => window.__QA__.input({ inkPressed: true, moveY: 1 }));
  await wait(60);
  await page.evaluate(() => window.__QA__.input({ moveY: 1 }));
  await wait(400);
  const s6 = await st();
  const dash = Math.hypot(...s6.local.pos.map((v, i) => v - before[i]));
  check(`carte ${map} : jet d'encre`, s6.local.ink < 0.9 && dash > 3, `encre ${s6.local.ink.toFixed(2)}, ${dash.toFixed(1)} u`);

  // grapple toward the planet below/front: look slightly down, hold
  await page.evaluate(() => { window.__QA__.look(0, -0.6); window.__QA__.input({ grapplePressed: true, grappleHeld: true }); });
  await wait(60);
  await page.evaluate(() => window.__QA__.input({ grappleHeld: true }));
  await wait(350);
  const s7 = await st();
  check(`carte ${map} : grappin`, s7.local.grapple !== 'idle', `état ${s7.local.grapple}`);
  await page.screenshot({ path: `qa/captures/game-${map}-grapple.png` });
  await page.evaluate(() => window.__QA__.clearInput());

  // let the bots fight for a while
  await wait(9000);
  const s8 = await st();
  const totalKills = s8.combatants.reduce((a, c) => a + c.kills, 0);
  check(`carte ${map} : les bots se battent`, totalKills > 0 || s8.combatants.some((c) => c.deaths > 0), `éliminations ${totalKills}`);
  await page.screenshot({ path: `qa/captures/game-${map}-action.png` });

  // death + respawn
  await page.evaluate(() => window.__QA__.killLocal());
  await wait(800);
  await page.screenshot({ path: `qa/captures/game-${map}-dead.png` });
  await wait(3200);
  const s9 = await st();
  check(`carte ${map} : réapparition`, s9.local.alive, `vivant=${s9.local.alive}`);

  // end of match → results
  await page.evaluate(() => window.__QA__.endMatch());
  await wait(2600);
  const s10 = await st();
  check(`carte ${map} : écran de résultats`, s10.screen === 'results', `écran ${s10.screen}`);
  await page.screenshot({ path: `qa/captures/game-${map}-results.png` });
  s = s10;
  check(`carte ${map} : aucune erreur interne`, s10.errors.length === 0, s10.errors.slice(0, 3).join(' | '));
}

const fps = (await st()).fps;
await page.evaluate(() => window.__QA__.title());
await wait(800);
check('retour au titre', (await st()).screen === 'title');
check('aucune erreur console', problems.length === 0, problems.slice(0, 5).join(' | '));
console.log(`fps (swiftshader, indicatif): ${fps.toFixed(1)}`);
writeFileSync('qa/captures/qa-report.json', JSON.stringify({ results, problems }, null, 2));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
