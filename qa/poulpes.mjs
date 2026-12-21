// Animation des poulpes : planches de poses et mesures.
//   node qa/poulpes.mjs planche <sortie.jpg> <héros 0-4> <arme> <actions,…> [vue cote|avant|dos|trois] [zoom]
//   node qa/poulpes.mjs lot <dossier> <fichier.json : [[nom, héros, arme, actions, vue, zoom], …]>
//   node qa/poulpes.mjs mesure
import {createServer} from 'vite';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const [mode = 'mesure', ...arg] = process.argv.slice(2);
const root = new URL('..', import.meta.url).pathname;
const server = await createServer({root, configFile: false, cacheDir: '/tmp/vite-poulpes', logLevel: 'error', server: {host: '127.0.0.1', port: 0, hmr: false}});
await server.listen();
const browser = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc']});
let failed = false;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.log('ERREUR', e.stack?.slice(0, 600)); });
  await page.goto(server.resolvedUrls.local[0] + 'qa/poulpes-banc.html');
  await page.waitForFunction(() => window.banc, null, {timeout: 120000});
  const save = async (file, hero, weapon, names, view, zoom) => {
    const list = names === 'tout' ? null : names.split(',');
    const data = await page.evaluate(a => banc.strips(a.hero, a.weapon, a.list || banc.ACTIONS, a.view || null, a.zoom || 1), {hero, weapon, list, view, zoom});
    fs.writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
    console.log(file);
  };
  if (mode === 'planche') await save(arg[0], +arg[1], +arg[2], arg[3], arg[4], +arg[5] || 1);
  else if (mode === 'lot') {
    fs.mkdirSync(arg[0], {recursive: true});
    for (const [name, ...rest] of JSON.parse(fs.readFileSync(arg[1]))) await save(`${arg[0]}/${name}.jpg`, ...rest);
  } else {
    const held = ['repos', 'course', 'marche', 'chasse', 'recul', 'depart', 'saut', 'tir', 'touche', 'regard', 'tourne'];
    let grip = 0, slip = 0;
    for (const [hero, weapon] of [[0, 5], [1, 0], [2, 6], [3, 10], [4, 1], [0, 2], [2, 8]]) {
      const all = await page.evaluate(([h, w]) => banc.measure(h, w, banc.ACTIONS.filter(n => n !== 'ko' && n !== 'retour')), [hero, weapon]);
      console.log(`héros ${hero} arme ${weapon} (cm) prise ${Math.max(...Object.values(all).flatMap(r => [r.arriere, r.avant]))}`);
      if (weapon === 5) for (const [n, r] of Object.entries(all)) console.log(n.padEnd(9), JSON.stringify(r));
      for (const [n, r] of Object.entries(all)) {
        assert.ok(!r.nan, 'valeur invalide ' + n);
        grip = Math.max(grip, r.arriere, r.avant);
        if (held.includes(n)) slip = Math.max(slip, r.glisse);
      }
    }
    const cost = await page.evaluate(() => banc.cost());
    console.log({grip, slip, cost, budget: await page.evaluate(() => banc.budget(0, 5)), bouches: await page.evaluate(() => banc.muzzle(0))});
    assert.ok(grip < 4, 'prise ' + grip + ' cm');
    assert.ok(slip < 6, 'glissement ' + slip + ' cm');
  }
  assert.deepEqual(errors, []);
} catch (e) { failed = true; console.log(e.message); }
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
