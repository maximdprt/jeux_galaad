#!/usr/bin/env node
// qa-play.mjs : le bot joueur de l'équipe QA.
// Lance le jeu ou l'app dans Chromium, joue (aléatoire, exploration ou scénario),
// collecte erreurs, FPS, état du jeu, captures, et écrit un rapport court.
//
// Exemples :
//   node qa-play.mjs --url http://localhost:5173 --duration 60
//   node qa-play.mjs --serve ./dist --duration 90 --mode explore --seed 7
//   node qa-play.mjs --serve . --scenario qa/scenarios/saut.json
//
// Codes de sortie : 0 = rien de grave / scénario réussi, 1 = problème trouvé / scénario raté, 2 = erreur d'outil.

import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, join, extname, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';

// ---------- utilitaires ----------
export function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const key = k.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) a[key] = true;
    else { a[key] = next; i++; }
  }
  return a;
}

function rng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export async function loadModule(name) {
  try { return await import(name); } catch {}
  let globalRoot = '';
  try { globalRoot = execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
  for (const base of [process.cwd(), globalRoot].filter(Boolean)) {
    try {
      const p = createRequire(join(base, 'noop.js')).resolve(name);
      return await import(pathToFileURL(p).href);
    } catch {}
  }
  return null;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain' };

export function serveDir(dir) {
  const root = resolve(dir);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    let f = join(root, p);
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(f));
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function flatNumbers(obj, prefix = '', out = {}) {
  if (obj == null) return out;
  if (typeof obj === 'number') { out[prefix] = obj; return out; }
  if (typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) flatNumbers(v, prefix ? `${prefix}.${k}` : k, out);
  return out;
}

function median(xs) { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function pct(xs, p) { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; }

// ---------- script injecté dans la page ----------
const INIT = `(() => {
  const fr = []; let last = performance.now();
  function tick(t) { fr.push(t - last); last = t; if (fr.length > 20000) fr.splice(0, 10000); requestAnimationFrame(tick); }
  requestAnimationFrame(tick);
  window.__qaTakeFrames = () => fr.splice(0, fr.length);
})();`;

// ---------- cœur ----------
export async function run(opts) {
  const pwMod = await loadModule('playwright');
  const pw = pwMod && (pwMod.chromium ? pwMod : pwMod.default);
  if (!pw || !pw.chromium) { console.error('Playwright introuvable. Installe-le : npm i -D playwright && npx playwright install chromium'); return { exit: 2 }; }

  const mode = opts.scenario ? 'scenario' : (opts.mode || 'explore');
  const seed = Number(opts.seed ?? 1);
  const scenario = opts.scenario ? JSON.parse(readFileSync(opts.scenario, 'utf8')) : null;
  const effSeed = scenario?.seed ?? seed;
  const duration = Number(opts.duration ?? (scenario ? 0 : 60)) * 1000;
  const shotEvery = Number(opts['shots-every'] ?? 5) * 1000;
  const [vw, vh] = String(opts.viewport || '1280x720').split('x').map(Number);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const label = scenario ? `scenario-${(scenario.name || basename(opts.scenario, '.json')).replace(/[^\w-]/g, '_')}` : `${mode}-s${effSeed}`;
  const out = resolve(opts.out || join('qa', 'runs', `${stamp}-${label}`));
  mkdirSync(join(out, 'shots'), { recursive: true });

  let server = null, url = opts.url;
  if (opts.serve) { const s = await serveDir(opts.serve); server = s.server; url = s.url + (opts.entry || ''); }
  if (!url) { console.error('Donne --url <adresse> ou --serve <dossier>'); return { exit: 2 }; }
  if (!/^https?:|^file:/.test(url)) url = pathToFileURL(resolve(url)).href;

  const launchOpts = { headless: !opts.headed, args: ['--autoplay-policy=no-user-gesture-required', '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] };
  let browser;
  const exe = process.env.CHROME_PATH;
  try { browser = await pw.chromium.launch(exe ? { ...launchOpts, executablePath: exe } : launchOpts); }
  catch (e1) {
    try { browser = await pw.chromium.launch({ ...launchOpts, channel: 'chrome' }); }
    catch (e2) { console.error('Impossible de lancer Chromium. Lance : npx playwright install chromium\n' + e1.message); if (server) server.close(); return { exit: 2 }; }
  }
  const ctxOpts = { viewport: { width: vw, height: vh } };
  if (opts.video) ctxOpts.recordVideo = { dir: join(out, 'video'), size: { width: vw, height: vh } };
  const ctx = await browser.newContext(ctxOpts);
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();

  const consoleErrors = [], pageErrors = [], failedRequests = [], warnings = [];
  page.on('console', m => { if (m.type() === 'error' && /^Failed to load resource/.test(m.text())) return; if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); else if (m.type() === 'warning') warnings.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => pageErrors.push(String(e.stack || e.message || e).split('\n').slice(0, 4).join(' | ').slice(0, 400)));
  const ignored = u => /\/favicon\.ico(\?|$)/.test(u);
  page.on('requestfailed', r => !ignored(r.url()) && failedRequests.push(`${r.url()} (${r.failure()?.errorText})`));
  page.on('response', r => { if (r.status() >= 400 && !ignored(r.url())) failedRequests.push(`${r.url()} (HTTP ${r.status()})`); });
  page.on('dialog', d => d.dismiss().catch(() => {}));

  const t0 = Date.now();
  try { await page.goto(url, { waitUntil: 'load', timeout: 30000 }); }
  catch (e) { pageErrors.push('Chargement impossible : ' + e.message); }
  await page.waitForTimeout(Number(opts['boot-ms'] ?? 800));
  const hasHook = await page.evaluate(() => typeof window.__QA__ === 'object' && window.__QA__ !== null).catch(() => false);
  if (hasHook) await page.evaluate(s => { try { window.__QA__.seed?.(s); } catch {} }, effSeed).catch(() => {});
  // un clic au centre donne le focus et débloque l'audio
  await page.mouse.click(vw / 2, vh / 2).catch(() => {});

  const readState = async () => hasHook ? page.evaluate(() => { try { return JSON.parse(JSON.stringify(window.__QA__.state())); } catch (e) { return { __error: String(e) }; } }).catch(() => null) : null;
  const timeline = [], shots = [], hashes = [], frames = [];
  const actionsLog = [];
  const startState = await readState();
  let lastShot = 0, shotIdx = 0, inputsSinceShot = 0, deaths = 0, lastDeathAt = Date.now(), survivals = [], lastOver = false;

  async function shot(name) {
    const file = join(out, 'shots', `${String(shotIdx++).padStart(3, '0')}-${name}.png`);
    const buf = await page.screenshot({ path: file }).catch(() => null);
    if (buf) { shots.push(file); hashes.push({ h: createHash('sha1').update(buf).digest('hex'), t: Date.now() - t0, inputs: inputsSinceShot }); }
    inputsSinceShot = 0;
    return file;
  }
  async function sample() {
    const st = await readState();
    if (st) {
      timeline.push({ t: Date.now() - t0, s: st });
      const over = st.over === true || st.alive === false || st.gameOver === true;
      if (over && !lastOver) { deaths++; survivals.push((Date.now() - lastDeathAt) / 1000); }
      if (!over && lastOver) lastDeathAt = Date.now();
      lastOver = over;
    }
    const f = await page.evaluate(() => window.__qaTakeFrames ? window.__qaTakeFrames() : []).catch(() => []);
    frames.push(...f);
  }

  const keys = String(opts.keys || 'ArrowLeft,ArrowRight,ArrowUp,ArrowDown,KeyW,KeyA,KeyS,KeyD,Space,Enter,KeyZ,KeyX').split(',');
  const dirs = keys.filter(k => /Arrow|Key[WASD]$/.test(k));
  const acts = keys.filter(k => !dirs.includes(k));
  const r = rng(effSeed);
  const pick = xs => xs[Math.floor(r() * xs.length)];
  const doClicks = !!opts.clicks;

  async function hold(key, ms) { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); inputsSinceShot++; actionsLog.push({ t: Date.now() - t0, hold: key, ms }); }
  async function press(key) { await page.keyboard.press(key); inputsSinceShot++; actionsLog.push({ t: Date.now() - t0, press: key }); }
  async function click(x, y) { await page.mouse.click(x, y); inputsSinceShot++; actionsLog.push({ t: Date.now() - t0, click: [x, y] }); }

  const expectResults = [];
  await shot('debut');

  if (scenario) {
    for (const step of scenario.steps || []) {
      if (step.wait) await page.waitForTimeout(step.wait);
      if (step.press) await press(step.press);
      if (step.hold) await hold(step.hold, step.ms ?? 300);
      if (step.click) await click(step.click[0], step.click[1]);
      if (step.goto) await page.goto(new URL(step.goto, page.url()).href, { waitUntil: 'load' }).catch(e => pageErrors.push('goto : ' + e.message));
      if (step.clickSel) { await page.click(step.clickSel, { timeout: 5000 }).catch(e => expectResults.push({ expect: { clickSel: step.clickSel }, got: 'introuvable', ok: false })); inputsSinceShot++; actionsLog.push({ t: Date.now() - t0, clickSel: step.clickSel }); }
      if (step.fill) await page.fill(step.fill[0], step.fill[1], { timeout: 5000 }).catch(e => expectResults.push({ expect: { fill: step.fill[0] }, got: 'introuvable', ok: false }));
      if (step.eval) await page.evaluate(step.eval).catch(e => pageErrors.push('eval du scénario : ' + e.message));
      if (step.shot) await shot(step.shot);
      await sample();
    }
    await page.waitForTimeout(scenario.settleMs ?? 300);
    await sample();
    await shot('fin');
  } else {
    while (Date.now() - t0 < duration) {
      if (lastOver) { // relancer après une mort
        await press(pick(['Enter', 'Space'])); if (doClicks) await click(vw / 2, vh / 2);
      } else if (mode === 'random') {
        const k = pick(keys); if (r() < 0.5) await press(k); else await hold(k, 50 + Math.floor(r() * 600));
        if (doClicks && r() < 0.2) await click(Math.floor(r() * vw), Math.floor(r() * vh));
      } else { // explore : tenir une direction en tapant des actions
        const d = dirs.length ? pick(dirs) : pick(keys);
        const ms = 300 + Math.floor(r() * 900);
        await page.keyboard.down(d);
        const end = Date.now() + ms;
        while (Date.now() < end) { if (acts.length && r() < 0.35) await press(pick(acts)); await page.waitForTimeout(80 + Math.floor(r() * 120)); }
        await page.keyboard.up(d); inputsSinceShot++; actionsLog.push({ t: Date.now() - t0, hold: d, ms });
        if (doClicks && r() < 0.3) await click(Math.floor(vw * (0.2 + 0.6 * r())), Math.floor(vh * (0.2 + 0.6 * r())));
      }
      await sample();
      if (Date.now() - lastShot >= shotEvery) { lastShot = Date.now(); await shot(`t${Math.round((Date.now() - t0) / 1000)}s`); }
    }
    await sample();
    await shot('fin');
  }

  // ---------- analyse ----------
  const issues = [];
  const add = (severity, type, detail, evidence = '') => issues.push({ severity, type, detail, evidence });
  const uniq = xs => [...new Map(xs.map(x => [x, x])).values()];
  for (const e of uniq(pageErrors).slice(0, 10)) add('CRITIQUE', 'exception', e, 'pageerror');
  for (const e of uniq(consoleErrors).slice(0, 10)) add('MAJEUR', 'console.error', e, 'console');
  for (const e of uniq(failedRequests).slice(0, 10)) add('MAJEUR', 'ressource manquante', e, 'réseau');

  const fpsPerFrame = frames.filter(d => d > 0 && d < 2000);
  const medFrame = median(fpsPerFrame), p95Frame = pct(fpsPerFrame, 0.95);
  const medianFps = medFrame ? Math.round(1000 / medFrame) : null;
  const lowFps = p95Frame ? Math.round(1000 / p95Frame) : null;
  const longFrames = fpsPerFrame.filter(d => d > 50).length;
  const hitches = fpsPerFrame.filter(d => d > 250).length;
  if (medianFps !== null && medianFps < 50) add('MAJEUR', 'performance', `FPS médian ${medianFps}`, 'mesure rAF');
  if (hitches > 0) add('MINEUR', 'saccades', `${hitches} images de plus de 250 ms (un saut de plus de 250 ms se voit à l'œil)`, 'mesure rAF');

  // écran figé : plusieurs captures identiques d'affilée alors qu'on envoyait des touches
  let run = 1, worst = 1;
  for (let i = 1; i < hashes.length; i++) {
    if (hashes[i].h === hashes[i - 1].h && hashes[i].inputs > 0) { run++; worst = Math.max(worst, run); } else run = 1;
  }
  if (!scenario && worst >= 3) add('MAJEUR', 'écran figé', `${worst} captures identiques d'affilée malgré les touches (jeu bloqué, menu qui ne répond pas, ou pause)`, 'shots/');

  if (hasHook && timeline.length > 1) {
    const nums = timeline.map(x => flatNumbers(x.s));
    const bad = new Set();
    for (const n of nums) for (const [k, v] of Object.entries(n)) if (!Number.isFinite(v)) bad.add(k);
    for (const k of bad) add('CRITIQUE', 'valeur invalide', `${k} devient NaN ou infini`, 'état du jeu');
    const st0 = nums[0];
    const posKeys = Object.keys(st0).filter(k => /(^|\.)(x|y)$/.test(k) && /player|joueur|hero|perso/i.test(k));
    if (!scenario && posKeys.length && posKeys.every(k => nums.every(n => n[k] === st0[k]))) add('MAJEUR', 'contrôles', `le joueur ne bouge jamais (${posKeys.join(', ')}) malgré les touches`, 'état du jeu');
    const b = timeline[timeline.length - 1].s?.bounds;
    if (b && posKeys.length) {
      for (const n of nums) {
        const px = n[posKeys.find(k => k.endsWith('x'))], py = n[posKeys.find(k => k.endsWith('y'))];
        if ((px !== undefined && (px < (b.minX ?? 0) || px > (b.maxX ?? Infinity))) || (py !== undefined && (py < (b.minY ?? 0) || py > (b.maxY ?? Infinity)))) { add('MAJEUR', 'hors limites', `le joueur sort de la zone de jeu (x=${px}, y=${py})`, 'état du jeu'); break; }
      }
    }
    if (!scenario && 'score' in st0 && nums.every(n => n.score === st0.score) && duration >= 20000) add('INFO', 'progression', 'le score ne bouge jamais pendant la partie du bot', 'état du jeu');
    if (st0.__error) add('MAJEUR', 'hook QA', `window.__QA__.state() plante : ${st0.__error}`, 'état du jeu');
  }
  if (!scenario && survivals.length >= 2 && median(survivals) < 5) add('DESIGN', 'difficulté', `le bot meurt en ${median(survivals).toFixed(1)} s en médiane : début peut-être trop dur ou peu lisible`, 'état du jeu');

  // ---------- attentes du scénario ----------
  let scenarioPass = null;
  if (scenario) {
    const endState = timeline.length ? timeline[timeline.length - 1].s : await readState();
    for (const e of scenario.expect || []) {
      let ok = false, got;
      if (e.noErrors) { got = pageErrors.length + consoleErrors.length; ok = got === 0; }
      else if (e.minFps !== undefined) { got = medianFps; ok = got !== null && got >= e.minFps; }
      else if (e.selector) { got = await page.locator(e.selector).first().isVisible().catch(() => false); ok = got === (e.visible ?? true); }
      else if (e.text) { got = await page.getByText(e.text).first().isVisible().catch(() => false); ok = got === (e.visible ?? true); }
      else if (e.path) {
        got = getPath(endState, e.path); const v = e.value; const start = getPath(startState, e.path);
        ok = { '>': got > v, '>=': got >= v, '<': got < v, '<=': got <= v, '==': got === v, '!=': got !== v,
               changed: got !== start, between: Array.isArray(v) && got >= v[0] && got <= v[1] }[e.op || '=='] ?? false;
      }
      expectResults.push({ expect: e, got, ok });
    }
    scenarioPass = expectResults.every(x => x.ok) && pageErrors.length === 0;
  }

  // ---------- planche contact (une seule image à regarder) ----------
  let contact = null;
  if (shots.length) {
    const n = Math.min(12, shots.length);
    const picks = Array.from({ length: n }, (_, i) => shots[Math.round(i * (shots.length - 1) / Math.max(1, n - 1))]);
    const cols = n <= 4 ? n : (n <= 9 ? 3 : 4), w = 320, h = Math.round(320 * vh / vw);
    const cells = picks.map(f => `<figure><img src="data:image/png;base64,${readFileSync(f).toString('base64')}"><figcaption>${basename(f, '.png')}</figcaption></figure>`).join('');
    const ctx2 = await browser.newContext();
    const p2 = await ctx2.newPage();
    await p2.setViewportSize({ width: cols * (w + 8) + 8, height: Math.ceil(n / cols) * (h + 28) + 8 });
    await p2.setContent(`<style>body{margin:4px;background:#111;display:grid;grid-template-columns:repeat(${cols},${w}px);gap:4px 8px;font:12px sans-serif;color:#ddd}figure{margin:0}img{width:${w}px;height:${h}px;display:block}</style>${cells}`);
    contact = join(out, 'planche.png');
    await p2.screenshot({ path: contact, fullPage: true }).catch(() => { contact = null; });
    await ctx2.close();
  }

  await ctx.close(); await browser.close(); if (server) server.close();

  const order = { CRITIQUE: 0, MAJEUR: 1, MINEUR: 2, DESIGN: 3, INFO: 4 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  const verdict = scenario ? (scenarioPass ? 'RÉUSSI' : 'ÉCHEC') : (issues.some(i => i.severity === 'CRITIQUE' || i.severity === 'MAJEUR') ? 'PROBLÈMES' : 'RAS');
  const report = {
    verdict, mode, seed: effSeed, url: opts.serve ? `serve:${opts.serve}` : url, durationS: Math.round((Date.now() - t0) / 1000), hookQA: hasHook,
    stats: { medianFps, lowFps, longFrames, hitches, inputs: actionsLog.length, deaths, survivalMedianS: survivals.length ? +median(survivals).toFixed(1) : null, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length, failedRequests: failedRequests.length },
    issues, expect: expectResults, startState, endState: timeline.length ? timeline[timeline.length - 1].s : null,
    files: { contact, shots: shots.length, video: opts.video ? join(out, 'video') : null }, actions: actionsLog.slice(0, 500), timeline: timeline.filter((_, i) => i % Math.max(1, Math.floor(timeline.length / 120)) === 0)
  };
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));

  const lines = [];
  lines.push(`# Rapport QA : ${verdict}`, '', `mode ${mode}, graine ${effSeed}, ${report.durationS} s, hook __QA__ ${hasHook ? 'oui' : 'non (ajoute-le pour une analyse plus fine)'}`, '');
  lines.push(`FPS médian ${medianFps ?? '?'}, FPS bas ${lowFps ?? '?'}, ${longFrames} images lentes, ${actionsLog.length} actions, ${deaths} morts${survivals.length ? `, survie médiane ${report.stats.survivalMedianS} s` : ''}`, '');
  if (scenario) { lines.push('## Attentes du scénario'); for (const x of expectResults) lines.push(`- ${x.ok ? 'OK' : 'RATÉ'} : ${JSON.stringify(x.expect)} → obtenu ${JSON.stringify(x.got)}`); lines.push(''); }
  lines.push('## Problèmes');
  if (!issues.length) lines.push('- aucun détecté automatiquement. Regarde quand même la planche.');
  for (const i of issues) lines.push(`- [${i.severity}] ${i.type} : ${i.detail}${i.evidence ? ` (${i.evidence})` : ''}`);
  lines.push('', '## Fichiers', `- planche : ${contact ?? 'aucune'}`, `- captures : ${join(out, 'shots')} (${shots.length})`, `- rapport complet : ${join(out, 'report.json')}`);
  if (opts.video) lines.push(`- vidéo : ${join(out, 'video')}`);
  writeFileSync(join(out, 'summary.md'), lines.join('\n') + '\n');
  if (!opts.quiet) console.log(lines.join('\n'));
  return { exit: scenario ? (scenarioPass ? 0 : 1) : (verdict === 'PROBLÈMES' ? 1 : 0), report, out };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 12).join('\n')); process.exit(0); }
  run(opts).then(r => process.exit(r.exit)).catch(e => { console.error(e); process.exit(2); });
}
