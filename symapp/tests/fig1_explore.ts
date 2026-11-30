// Exploration for Figure 1: class words over a whole section piece (CR3BP, planar)
import { edgePieces, pieceWindow, sectionStateOn, intoTarget, widest } from '../src/core/boundary';
import { ID, NAMES } from '../src/core/symbols';
import { propagate } from '../src/core/cr3bp';
import { TSTAR_DAYS } from '../src/core/constants';
const C = +(process.argv[2] ?? 3.1666), src = ID[process.argv[3] as keyof typeof ID] ?? ID.ER, tgt = ID[process.argv[4] as keyof typeof ID] ?? ID.ML, days = +(process.argv[5] ?? 30), G = 70;
const pc = widest(edgePieces(src, tgt, C))!; const W = pieceWindow(pc);
console.log(`C=${C} ${NAMES[src]}->${NAMES[tgt]} ${pc.shape.id} [${pc.s0},${pc.s1}] psi2 [${W.p2a},${W.p2b}]`);
const tally = new Map<string, number>(); let n = 0;
for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
  const s = W.p1a + ((W.p1b - W.p1a) * (i + 0.5)) / G, p2 = W.p2a + ((W.p2b - W.p2a) * (j + 0.5)) / G;
  if (!intoTarget(pc, s, p2)) continue; const st = sectionStateOn(pc, s, p2, C); if (!st) continue;
  const r = propagate(st, { tEnd: days / TSTAR_DAYS, C, stop: (t) => t.length > 12 || NAMES[t[t.length - 1]].startsWith('X') || (t.length > 3 && NAMES[t[t.length - 1]].startsWith('E')) });
  const ix = r.tokens.findIndex((t) => NAMES[t].startsWith('X'));
  if (ix < 0) continue;
  const w = r.tokens.slice(0, ix + 1).map((t) => NAMES[t]).join(' ');
  tally.set(w, (tally.get(w) ?? 0) + 1); n++;
}
const tot = [...tally.values()].reduce((a, b) => a + b, 0); console.log(`exits ${tot} of ${n} inward states`);
for (const [w, c] of [...tally].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log((100 * c / n).toFixed(2).padStart(6), w);
