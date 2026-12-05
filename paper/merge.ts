// Merge the libraries of several parts into one: npx tsx paper/merge.ts <out.json> <part1.json> <part2.json> ...
// Runs are merged by id (see src/core/flux.ts), so parts with different C values simply add up.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseLibrary, mergeLibraries, serializeLibrary, emptyLibrary, libraryStats, type ProbLibrary } from '../src/core/flux';

const [out, ...parts] = process.argv.slice(2);
if (!out || !parts.length) { console.error('usage: npx tsx paper/merge.ts <out.json> <part1.json> ...'); process.exit(1); }
let lib: ProbLibrary = emptyLibrary(500);
for (const p of parts) {
  if (!existsSync(p)) { console.error(`missing: ${p} (did this part finish?)`); process.exit(1); }
  const part = parseLibrary(JSON.parse(readFileSync(p, 'utf8')));
  const s = libraryStats(part, 'planar');
  console.log(`${p}: ${s.Cs} C, ${s.entries} edges, ${s.minN}-${s.maxN} samples per edge`);
  lib = mergeLibraries(lib, part);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, serializeLibrary(lib));
const s = libraryStats(lib, 'planar');
console.log(`-> ${out}: ${s.Cs} C, ${s.entries} edges, ${s.minN}-${s.maxN} samples per edge, run ids: ${s.runIds}`);
