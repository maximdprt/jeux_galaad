#!/usr/bin/env node
// qa-compare.mjs : compare des captures entre deux versions (pixelmatch) et dit ce qui a changé.
//   node qa-compare.mjs avant.png apres.png
//   node qa-compare.mjs qa/runs/A/shots qa/runs/B/shots --max 0.5
// Associe les fichiers de même nom. Écrit une image de différence par paire.
// Code de sortie 1 si une paire dépasse --max % de pixels changés (défaut 0.5).
// Dépendances : npm i -D pixelmatch pngjs

import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join, basename, resolve, dirname } from 'node:path';
import { parseArgs, loadModule } from './qa-play.mjs';

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !args[i - 1].includes('=') && ['--max', '--threshold', '--out'].includes(args[i - 1])));
const opts = parseArgs(args);
const [a, b] = pos;
if (!a || !b) { console.error('Usage : node qa-compare.mjs <avant> <après> [--max 0.5] [--threshold 0.1] [--out dossier]'); process.exit(2); }

const pm = await loadModule('pixelmatch');
const png = await loadModule('pngjs');
if (!pm || !png) { console.error('Installe les dépendances : npm i -D pixelmatch pngjs'); process.exit(2); }
const pixelmatch = pm.default || pm;
const { PNG } = png.default || png;

const isDir = p => statSync(p).isDirectory();
let pairs = [];
if (isDir(a) && isDir(b)) {
  const strip = f => f.replace(/^\d{3}-/, '');
  const mapB = new Map(readdirSync(b).filter(f => f.endsWith('.png')).map(f => [strip(f), join(b, f)]));
  pairs = readdirSync(a).filter(f => f.endsWith('.png') && mapB.has(strip(f))).map(f => [join(a, f), mapB.get(strip(f)), strip(f)]);
} else pairs = [[a, b, basename(b)]];
if (!pairs.length) { console.error('Aucune paire de captures de même nom à comparer.'); process.exit(2); }

const out = resolve(opts.out || join(isDir(b) ? dirname(resolve(b)) : dirname(resolve(b)), 'diff'));
mkdirSync(out, { recursive: true });
const max = Number(opts.max ?? 0.5), threshold = Number(opts.threshold ?? 0.1);
let worst = 0; const rows = [];
for (const [fa, fb, name] of pairs) {
  const A = PNG.sync.read(readFileSync(fa)), B = PNG.sync.read(readFileSync(fb));
  if (A.width !== B.width || A.height !== B.height) { rows.push(`| ${name} | tailles différentes | ${A.width}x${A.height} vs ${B.width}x${B.height} |`); worst = 100; continue; }
  const D = new PNG({ width: A.width, height: A.height });
  const n = pixelmatch(A.data, B.data, D.data, A.width, A.height, { threshold });
  const p = 100 * n / (A.width * A.height);
  worst = Math.max(worst, p);
  const df = join(out, `diff-${name}`);
  writeFileSync(df, PNG.sync.write(D));
  rows.push(`| ${name} | ${p.toFixed(2)} % | ${df} |`);
}
const lines = ['| capture | pixels changés | image de différence |', '|---|---|---|', ...rows, '', worst > max ? `Changement au-dessus de ${max} % : à expliquer (voulu ou régression ?).` : `Tout est sous ${max} %.`];
console.log(lines.join('\n'));
process.exit(worst > max ? 1 : 0);
