// Copies web des modèles Blender, compressées meshopt (géométrie quantifiée).
// Les originaux (atelier/blender, atelier/arsenal, src/models) ne sont jamais modifiés.
// Usage : node scripts/compress-models.mjs [lod] [hd] [arsenal]   (sans argument : tout)
// L'arsenal vient de scripts/blender/arsenal.py : python3 scripts/blender/arsenal.py, puis ce script.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const SETS = {
  lod: 'src/models',
  hd: 'atelier/blender',
  arsenal: 'scripts/blender/out',
};
const asked = process.argv.slice(2);
const names = asked.length ? asked : Object.keys(SETS);
let before = 0, after = 0;
for (const name of names) {
  const from = SETS[name], to = join('src/models/web', name);
  if (!from) throw new Error(`Jeu de modèles inconnu : ${name}`);
  if (!existsSync(from)) { console.warn(`${name} ignoré : ${from} absent (lancer scripts/blender/arsenal.py)`); continue; }
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from).filter((n) => n.endsWith('.glb'))) {
    const src = join(from, f), dst = join(to, f);
    execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'meshopt', src, dst, '--level', 'medium'], { stdio: 'ignore' });
    before += statSync(src).size; after += statSync(dst).size;
    console.log(dst, (statSync(dst).size / 1024).toFixed(0) + ' Ko');
  }
}
console.log(`total ${(before / 1e6).toFixed(1)} Mo -> ${(after / 1e6).toFixed(1)} Mo`);
