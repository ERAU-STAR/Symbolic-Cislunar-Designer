// Figure 1: where the required word lies on the E_R -> M_L section (CR3BP, planar)
import { edgePieces, pieceWindow, sectionStateOn, intoTarget, widest } from '../src/core/boundary';
import { ID, NAMES } from '../src/core/symbols';
import { propagate } from '../src/core/cr3bp';
import { TSTAR_DAYS } from '../src/core/constants';
const C = +process.argv[2], req = process.argv[3].split(' '), G = 220;
const pc = widest(edgePieces(ID.ER, ID.ML, C))!; const W = pieceWindow(pc);
let a = 1e9, b = -1e9, c = 1e9, d = -1e9, n = 0, tot = 0; const pts: number[][] = [];
for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
  const s = W.p1a + ((W.p1b - W.p1a) * (i + 0.5)) / G, p2 = W.p2a + ((W.p2b - W.p2a) * (j + 0.5)) / G;
  if (!intoTarget(pc, s, p2)) continue; const st = sectionStateOn(pc, s, p2, C); if (!st) continue; tot++;
  const r = propagate(st, { tEnd: 30 / TSTAR_DAYS, C, stop: (t) => t.length > req.length });
  const w = r.tokens.slice(0, req.length).map((t) => NAMES[t]);
  if (w.join(' ') === req.join(' ')) { n++; a = Math.min(a, s); b = Math.max(b, s); c = Math.min(c, p2); d = Math.max(d, p2); pts.push([s, p2]); }
}
console.log(`C=${C}: ${n} of ${tot} (${(100 * n / tot).toFixed(2)} %) psi1 [${a.toFixed(2)}, ${b.toFixed(2)}] psi2 [${c.toFixed(2)}, ${d.toFixed(2)}]`);
// clusters along psi1
const h = new Map<number, number>(); for (const [s] of pts) { const k = Math.round(s); h.set(k, (h.get(k) ?? 0) + 1); }
console.log([...h].sort((x, y) => x[0] - y[0]).map(([k, v]) => `${k}:${v}`).join(' '));
