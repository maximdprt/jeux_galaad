#!/usr/bin/env node
// qa-suite.mjs : rejoue tous les scénarios de non-régression et donne un tableau RÉUSSI / ÉCHEC.
//   node qa-suite.mjs --serve ./dist --dir qa/scenarios
//   node qa-suite.mjs --url http://localhost:5173 --dir qa/scenarios
// Code de sortie 0 si tout passe, 1 sinon.

import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { run, parseArgs, serveDir } from './qa-play.mjs';

const opts = parseArgs(process.argv.slice(2));
const dir = resolve(opts.dir || 'qa/scenarios');
const files = readdirSync(dir).filter(f => f.endsWith('.json')).sort();
if (!files.length) { console.log(`Aucun scénario dans ${dir}`); process.exit(0); }

let server = null, url = opts.url;
if (opts.serve) { const s = await serveDir(opts.serve); server = s.server; url = s.url + (opts.entry || ''); }

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const base = resolve(opts.out || join('qa', 'runs', `${stamp}-suite`));
mkdirSync(base, { recursive: true });
const rows = [];
for (const f of files) {
  const r = await run({ ...opts, serve: undefined, url, scenario: join(dir, f), out: join(base, f.replace(/\.json$/, '')), quiet: true });
  const failed = (r.report?.expect || []).filter(x => !x.ok).map(x => `${JSON.stringify(x.expect)} → ${JSON.stringify(x.got)}`);
  const errs = r.report?.stats?.pageErrors || 0;
  rows.push({ scenario: f, ok: r.exit === 0, detail: failed.join(' ; ') || (errs ? `${errs} exception(s)` : '') });
}
if (server) server.close();

const lines = ['# Suite de non-régression', '', '| scénario | résultat | détail |', '|---|---|---|',
  ...rows.map(x => `| ${x.scenario} | ${x.ok ? 'RÉUSSI' : 'ÉCHEC'} | ${x.detail.replace(/\|/g, '/')} |`),
  '', `${rows.filter(x => x.ok).length}/${rows.length} réussis. Détails : ${base}`];
writeFileSync(join(base, 'suite.md'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exit(rows.every(x => x.ok) ? 0 : 1);
