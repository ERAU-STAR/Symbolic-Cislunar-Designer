// Flux balance of the closed interaction region (R_OUT, input edges) at one C: the flux carried from the entries of a
// region to each outcome must equal the flux measured on that boundary. npx tsx tests/flux_balance.ts [C] [samples]
import { edgesAt, edgeSampler, edgeStatsChunked, emptyLibrary, addRun, fluxBalance, symName, libCs } from '../src/core/flux';
import { empirical, ORDER_NAMES } from '../src/core/matrices';
import { NAMES } from '../src/core/symbols';

const C = +(process.argv[2] ?? 3.11), N = +(process.argv[3] ?? 1000);
const lib = emptyLibrary(500), t0 = Date.now();
const edges = edgesAt(C);
for (const [a, b] of edges) {
  const sm = edgeSampler(a, b, C);
  if (!(sm.flux > 0)) continue;
  const st = edgeStatsChunked(sm, N, { horizonTU: 500, seed: 1, run: 0 });
  addRun(lib, st, 's1r0');
  process.stdout.write(`\r${symName(a)}>${NAMES[b]} flux ${sm.flux.toFixed(4)} n ${st.n} bad ${st.bad}          `);
}
console.log(`\nC = ${C}: ${edges.length} edges (inputs: ${edges.filter(([a]) => a >= 15 || a === 5 || a === 11).length}), ${N} samples each, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
const list = lib.entries.filter((e) => e.C === libCs(lib, 'planar')[0]);
const bal = fluxBalance(list);
console.log('region -> outcome      transported   boundary    rel. diff   (1 sigma)');
let worst = 0;
for (const r of bal.rows) {
  if (r.boundary < 1e-4 && r.transported < 1e-4) continue;
  const z = Number.isFinite(r.rel) && r.sigma > 0 ? Math.abs(r.rel) / r.sigma : NaN;
  if (Number.isFinite(z)) worst = Math.max(worst, z);
  console.log(`${(r.from + ' -> ' + r.to).padEnd(20)} ${r.transported.toFixed(4).padStart(11)} ${r.boundary.toFixed(4).padStart(10)} ${(100 * r.rel).toFixed(2).padStart(9)} % ${(100 * r.sigma).toFixed(2).padStart(7)} %${z > 3 ? '  <-- ' + z.toFixed(1) + ' sigma' : ''}`);
}
console.log(`largest deviation: ${worst.toFixed(1)} sigma`);
const e = empirical(list, C);
console.log('weights w:', ORDER_NAMES.map((n, i) => (e.w[i] ? `${n} ${(100 * e.w[i]).toFixed(1)}%` : '')).filter(Boolean).join(', '));
console.log('P(out) per region:', ORDER_NAMES.map((n, i) => (e.Pout[i] ? `${n} ${(100 * e.Pout[i]).toFixed(1)}%` : '')).filter(Boolean).join(', '));
console.log(`h = ${e.hBits.toFixed(4)} bits, 2^h = ${e.branches.toFixed(3)}, h_out = ${e.hOut.toFixed(4)}, unresolved ${(100 * e.unresolved).toFixed(4)} %`);
