// Copies web des modèles Blender, compressées meshopt (géométrie quantifiée).
// Les originaux (atelier/blender, atelier/arsenal, src/models) ne sont jamais modifiés.
// Usage : node scripts/compress-models.mjs   (relancer après chaque export Blender)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const SETS = [
  ['src/models', 'src/models/web/lod'],
  ['atelier/blender', 'src/models/web/hd'],
  ['atelier/arsenal', 'src/models/web/arsenal'],
];
let before = 0, after = 0;
for (const [from, to] of SETS) {
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from).filter((n) => n.endsWith('.glb'))) {
    const src = join(from, f), dst = join(to, f);
    execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'meshopt', src, dst, '--level', 'medium'], { stdio: 'ignore' });
    before += statSync(src).size; after += statSync(dst).size;
    console.log(dst, (statSync(dst).size / 1024).toFixed(0) + ' Ko');
  }
}
console.log(`total ${(before / 1e6).toFixed(1)} Mo -> ${(after / 1e6).toFixed(1)} Mo`);
