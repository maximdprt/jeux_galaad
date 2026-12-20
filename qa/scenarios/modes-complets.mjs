// Explorateur QA : chaque mode x chaque carte, avance image par image jusqu'à la fin du match.
// Usage : node qa/runs/explorateur-modes/modes.mjs [filtre "rule-map"] ; MAXSIM=secondes simulées max
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const url = 'file://' + path.join(root, 'dist/index.html') + '?qa&quality=low';
const WEAPONS = [0, 1, 2, 5, 6, 7, 8, 9, 10];
const RULES = ['Survie', 'Elimination', 'Capture'];
const MAXSIM = Number(process.env.MAXSIM || 420);   // secondes de jeu simulé au plus
const STEPMS = 33, CHUNK = 100;
const only = process.argv[2] || '';
const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const out = [];
let idx = 0;
for (let rule = 0; rule < 3; rule++) for (let map = 0; map < 3; map++) {
  const weapon = WEAPONS[idx % WEAPONS.length]; idx++;
  const tag = `r${rule}-m${map}-w${weapon}`;
  if (only && !tag.startsWith(only)) continue;
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  const pageErrors = [], consoleErrors = [];
  p.on('pageerror', (e) => pageErrors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  await p.goto(url);
  await p.waitForFunction(() => window.__game && window.__QA__);
  await p.evaluate(({ rule, map, weapon, seed }) => {
    const g = __game;
    g.renderer.setAnimationLoop(null);
    g._applySettings({ quality: 'low' }, false);
    __QA__.seed(seed);
    __QA__.start({ rule, mapIndex: map, weapon });
    // le rendu logiciel est trop lent : on ne rend qu'aux points de contrôle
    const real = g.post.render.bind(g.post);
    window.__render = real; window.__renderOn = false;
    g.post.render = (dt) => { if (window.__renderOn) real(dt); };
    g.qaInput = { fireHeld: true, moveY: 1 };
    window.__track = { prev: null, still: {}, lastScore: null, scoreT: 0, f: 0 };
  }, { rule, map, weapon, seed: 100 + idx });
  const rec = { tag, rule: RULES[rule], map, weapon, issues: [], checks: [] };
  const t0 = Date.now();
  let shotN = 0, spectChecked = false, ended = false, simS = 0;
  const shot = async (name) => {
    await p.evaluate(() => { window.__renderOn = true; __game._frame(__game.last + 33); window.__renderOn = false; });
    const f = path.join(here, `${tag}-${name}.png`);
    await p.screenshot({ path: f }); return path.basename(f);
  };
  const issue = async (sev, type, detail) => {
    if (rec.issues.some((i) => i.type === type && i.key === detail.key)) return;
    const s = await shot(`${type}-${shotN++}`);
    rec.issues.push({ sev, type, simS: Math.round(simS), ...detail, shot: s });
    console.log(`  [${sev}] ${tag} t=${Math.round(simS)}s ${type} ${JSON.stringify(detail)}`);
  };
  while (simS < MAXSIM) {
    const r = await p.evaluate(({ CHUNK, STEPMS }) => {
      const g = __game, T = window.__track;
      let thrown = null;
      for (let i = 0; i < CHUNK; i++) {
        try { g._frame(g.last + STEPMS); } catch (e) { thrown = String(e.stack || e).slice(0, 600); break; }
        T.f++;
        if (g.matchState === 'results') break;
      }
      const s = __QA__.state();
      const R = g.arena.boundsRadius;
      const cs = g.combatants.map((c) => ({ id: c.id, name: c.name, team: c.team, alive: c.alive, deaths: c.deaths, kills: c.kills, hp: Math.round(c.health),
        x: +c.body.pos.x.toFixed(2), y: +c.body.pos.y.toFixed(2), z: +c.body.pos.z.toFixed(2), local: !!c.isLocal, w: c.weaponType }));
      // bots immobiles
      const stuck = [];
      for (const c of cs) {
        const pv = T.prev?.find((o) => o.id === c.id);
        const k = c.id;
        if (pv && c.alive && pv.alive && pv.deaths === c.deaths && Math.hypot(c.x - pv.x, c.y - pv.y, c.z - pv.z) < 0.3) T.still[k] = (T.still[k] || 0) + 1; else T.still[k] = 0;
        if (T.still[k] >= 9 && !c.local) stuck.push({ ...c, checks: T.still[k] });
      }
      T.prev = cs;
      const sc = JSON.stringify(s.score.map(Math.floor));
      if (sc !== T.lastScore) { T.lastScore = sc; T.scoreT = g.time; }
      const cam = g.camera.position;
      const l = g.local;
      const ally = g.combatants.find((a) => a.alive && a.team === l.team && a !== l);
      const hud = document.querySelector('.gp-hud')?.innerText?.replace(/\s+/g, ' ').slice(0, 300) ?? null;
      return { s, cs, stuck, thrown, time: g.time, timeLeft: g.timeLeft, scoreStall: g.time - T.scoreT, R,
        oob: cs.filter((c) => Math.hypot(c.x, c.y, c.z) > R || c.y < -6 || c.y > 60 || Math.abs(c.x) > g.arena.nav.W / 2 + 1 || Math.abs(c.z) > g.arena.nav.H / 2 + 1),
        cam: [cam.x, cam.y, cam.z].map((v) => +v.toFixed(2)), camFinite: Number.isFinite(cam.x + cam.y + cam.z),
        spect: { deaths: l.deaths, alive: l.alive, ally: ally ? { name: ally.name, d: +cam.distanceTo(ally.renderPos).toFixed(2) } : null },
        hud, frames: T.f };
    }, { CHUNK, STEPMS });
    simS = r.time;
    rec.checks.push({ t: +r.time.toFixed(1), score: r.s.score.map((v) => +v.toFixed(1)), enemies: r.s.enemies, alive: r.s.alive, pl: [r.s.player.x, r.s.player.y, r.s.player.h], kd: [r.s.player.kills, r.s.player.deaths], tl: +r.timeLeft.toFixed(0) });
    if (r.thrown) { await issue('CRITIQUE', 'exception', { key: 'x', err: r.thrown }); break; }
    if (r.s.nan) await issue('CRITIQUE', 'nan', { key: 'nan' });
    if (r.s.errors.length) await issue('CRITIQUE', 'errors', { key: r.s.errors.join('|').slice(0, 80), errors: r.s.errors });
    if (!r.camFinite) await issue('CRITIQUE', 'camera-nan', { key: 'cam', cam: r.cam });
    for (const c of r.oob) await issue(c.local ? 'CRITIQUE' : 'MAJEUR', 'hors-bornes', { key: c.id, who: c.name, local: c.local, pos: [c.x, c.y, c.z], R: r.R });
    for (const c of r.stuck) await issue('MAJEUR', 'bot-immobile', { key: c.id, who: c.name, team: c.team, pos: [c.x, c.y, c.z], sec: +(c.checks * CHUNK * STEPMS / 1000).toFixed(0) });
    if (r.scoreStall > 60 && r.s.match === 'playing') await issue('MAJEUR', 'score-bloque', { key: Math.floor(r.scoreStall / 60), stallS: Math.round(r.scoreStall), score: r.s.score });
    if (r.timeLeft <= 0 && r.s.match === 'playing') await issue('INFO', 'chrono-zero', { key: 'tl', hud: r.hud, score: r.s.score });
    if (rule === 0 && !spectChecked && r.spect.deaths >= 3 && !r.spect.alive && r.s.match === 'playing') {
      // laisse la caméra converger (2 s) puis mesure
      const sp = await p.evaluate(() => { const g = __game; for (let i = 0; i < 90; i++) g._frame(g.last + 33);
        const l = g.local, cam = g.camera.position; const ally = g.combatants.find((a) => a.alive && a.team === l.team && a !== l);
        return { match: g.matchState, alive: l.alive, deaths: l.deaths, respawnT: l.respawnT, ally: ally?.name ?? null, d: ally ? +cam.distanceTo(ally.renderPos).toFixed(2) : null,
          cam: [cam.x, cam.y, cam.z].map((v) => +v.toFixed(2)), hud: document.querySelector('.gp-hud')?.innerText?.replace(/\s+/g, ' ').slice(0, 300) ?? null }; });
      spectChecked = true;
      const s = await shot('spectateur');
      rec.spectateur = { ...sp, simS: Math.round(simS), shot: s };
      console.log(`  spectateur ${tag}`, JSON.stringify(rec.spectateur));
      if (sp.match === 'playing' && (sp.alive || (sp.ally && !(sp.d < 15)))) await issue('MAJEUR', 'spectateur', { key: 'sp', ...sp });
    }
    if (r.s.over) { ended = true; break; }
  }
  const fin = await p.evaluate(() => ({ s: __QA__.state(), txt: document.querySelector('.gp-screen--results')?.innerText?.replace(/\s+/g, ' ').slice(0, 400) ?? null,
    kd: __game.combatants.map((c) => [c.name, c.team, c.kills, c.deaths]) }));
  await p.screenshot({ path: path.join(here, `${tag}-fin.png`) });
  Object.assign(rec, { ended, simS: Math.round(simS), realS: Math.round((Date.now() - t0) / 1000), finalScore: fin.s.score, screen: fin.s.screen, results: fin.txt, kd: fin.kd, pageErrors, consoleErrors });
  if (!ended) rec.issues.push({ sev: 'MAJEUR', type: 'pas-de-fin', simS: Math.round(simS), score: fin.s.score, shot: `${tag}-fin.png` });
  if (ended && fin.s.screen !== 'results') rec.issues.push({ sev: 'MAJEUR', type: 'ecran-resultats', screen: fin.s.screen });
  if (pageErrors.length) rec.issues.push({ sev: 'CRITIQUE', type: 'pageerror', pageErrors });
  console.log(`${tag} ${RULES[rule]} fin=${ended} sim=${rec.simS}s réel=${rec.realS}s score=${JSON.stringify(fin.s.score)} problèmes=${rec.issues.length} pageErr=${pageErrors.length} consErr=${consoleErrors.length}`);
  out.push(rec);
  writeFileSync(path.join('/tmp', `report${only ? '-' + only : ''}.json`), JSON.stringify(out, null, 1));
  await p.close();
}
await b.close();
