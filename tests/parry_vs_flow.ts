// Run: npx esbuild tests/parry_vs_flow.ts --bundle --platform=node --outfile=/tmp/pf.cjs && node /tmp/pf.cjs <C> <grid>
// Parry (maximum-entropy) next-symbol probabilities of the graph vs the trajectories on one section
import { edgePieces, widest, pieceWindow, sectionStateOn, intoTarget } from '../src/core/boundary';
import { graphAt, NAMES, ID } from '../src/core/symbols';
import { regimeIndex, TSTAR_DAYS, twoU } from '../src/core/constants';
import { propagate } from '../src/core/cr3bp';
const C = +(process.argv[2] ?? 3.1666), G = +(process.argv[3] ?? 160);
const g = graphAt(regimeIndex(C)), ids = Object.keys(NAMES).map(Number);
// Parry on the transition-induced graph (component of the current vertex; G3+ irreducible)
const A = (i: number, j: number) => (g.active.has(i) && g.active.has(j) && g.adj.get(i)?.has(j) ? 1 : 0);
let v = new Map(ids.map((i) => [i, g.active.has(i) ? 1 : 0])), lam = 0;
for (let it = 0; it < 5000; it++) {
  const w = new Map(ids.map((i) => [i, ids.reduce((s, j) => s + A(i, j) * v.get(j)!, 0)]));
  const n = Math.hypot(...[...w.values()]); lam = n / Math.hypot(...[...v.values()]); v = new Map([...w].map(([k, x]) => [k, x / n]));
}
const parry = (i: number) => new Map(ids.filter((j) => A(i, j)).map((j) => [NAMES[j], (v.get(j)! / (lam * v.get(i)!))]));
console.log(`C = ${C}, G(${g.regime}), lambda = ${lam.toFixed(4)}, h = ${Math.log2(lam).toFixed(4)} bits`);
// section E_R -> M_L, grid in (psi1, psi2); weights: uniform, or the invariant (Liouville) flux through the section
const pc = widest(edgePieces(ID.ER, ID.ML, C))!, W = pieceWindow(pc);
const tally = (k: number, flux: boolean, cond: string[]) => {
  const m = new Map<string, number>(); let tot = 0;
  for (const r of rows) {
    if (cond.some((c, q) => r.w[q] !== c)) continue;
    const key = r.w[k] ?? (r.st === 1 ? '(Moon impact)' : r.st === 2 ? '(Earth impact)' : '(horizon)');
    const wt = flux ? r.f : 1; m.set(key, (m.get(key) ?? 0) + wt); tot += wt;
  }
  return [...m].map(([k2, x]) => [k2, x / tot] as [string, number]).sort((a, b) => b[1] - a[1]);
};
const rows: { w: string[]; st: number; f: number }[] = [];
const D2R = Math.PI / 180;
for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
  const s = W.p1a + ((W.p1b - W.p1a) * (i + 0.5)) / G, p2 = W.p2a + ((W.p2b - W.p2a) * (j + 0.5)) / G;
  if (!intoTarget(pc, s, p2)) continue; const st = sectionStateOn(pc, s, p2, C); if (!st) continue;
  const [x, y] = pc.shape.pt(s), [nx, ny] = pc.shape.nrm(s), sp = Math.sqrt(twoU(x, y) - C);
  const [xa, ya] = pc.shape.pt(s + 1e-4), ds = Math.hypot(xa - x, ya - y) / 1e-4;
  const flux = sp * Math.abs(Math.cos(p2 * D2R) * nx + Math.sin(p2 * D2R) * ny) * ds; // |v.n| ds dpsi2
  const r = propagate(st, { tEnd: 60 / TSTAR_DAYS, C, stop: (t) => t.length > 4 });
  rows.push({ w: r.tokens.map((t) => NAMES[t]), st: r.status, f: flux });
}
const show = (title: string, P: [string, number][]) => console.log(`  ${title.padEnd(34)} ` + P.slice(0, 6).map(([k, x]) => `${k} ${(100 * x).toFixed(1)}%`).join(', '));
console.log(`section E_R -> M_L: ${rows.length} inward states (${G} x ${G} grid, 60 d)`);
console.log('next symbol after E_R M_L:');
show('Parry row M_L (graph only)', [...parry(ID.ML)].sort((a, b) => b[1] - a[1]));
show('trajectories, uniform in (psi1, psi2)', tally(2, false, ['E_R', 'M_L']));
show('trajectories, flux-weighted', tally(2, true, ['E_R', 'M_L']));
for (const nxt of ['M_T1', 'M_B1']) {
  console.log(`next after E_R M_L ${nxt}:`);
  show(`Parry row ${nxt}`, [...parry(ID[nxt.replace('_', '') as keyof typeof ID])].sort((a, b) => b[1] - a[1]));
  show('trajectories, flux-weighted', tally(3, true, ['E_R', 'M_L', nxt]));
}
