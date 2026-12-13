// R2: flux-weighted one-step transition counts on the symbolic graph (CR3BP), planar or out-of-plane.
//
// run (from the repository root):   npm run paper:r2            (settings in paper/config.json)
//                               or:   npx tsx paper/r2_edges.ts paper/config.json
// output (folder "out" in the config):
//   edge_prob_all.json   library (runs with ids; runs add up when "merge" is true; an edge's first run is the
//                        reproducible "s1r0", later runs get a random id). Same format as the Lab's files:
//                        copy it to public/ to ship it with the app, or load it in the Lab.
//   edges_<mode>_C<C>.csv  one row per (edge, next symbol): P with 95% CI, Parry P, in-graph flag
//   edge_summary.csv     one row per edge and mode: flux, samples, runs, H1, H2, memory bits, KL to Parry
//   aas_figures.csv      per C and mode: h_top and lambda (graph, with/without sinks), flux entropy rate h, 2^h,
//                        entropy contribution of every interface (AAS 27-530 Figs. 8 and 9 counterparts)
//   summary.txt          short overview for the paper text
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import {
  symName,
  edgeSampler, edgeStatsChunked, parryAt, rowsOf, summaryRow, edgesAt, addRun, nextRunId, newRunId, runSeed, emptyLibrary, parseLibrary,
  serializeLibrary, toCSV, libCs, fluxBalance, R_OUT, R_OUT_DEFAULT, R_HILL, setROut, type Mode, type ProbLibrary,
} from '../src/core/flux';
import { aasCSVRows } from '../src/core/matrices';
import { NAMES } from '../src/core/symbols';

const cfgPath = process.argv[2] ?? 'paper/config.json';
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8')) as { C: number[]; mode?: Mode; zMax?: number; samples: number; horizonTU: number; rOut?: number; runId?: string; merge?: boolean; out: string };
const mode: Mode = cfg.mode ?? 'planar';
mkdirSync(cfg.out, { recursive: true });
const libPath = `${cfg.out}/edge_prob_all.json`;
setROut(cfg.rOut ?? R_OUT_DEFAULT); // radius of the closed region ("rOut" in the config, default 3.91: the Hill radius R_HILL = 3.90914 rounded)
let lib: ProbLibrary = emptyLibrary(cfg.horizonTU);
if (cfg.merge !== false && existsSync(libPath)) {
  lib = parseLibrary(JSON.parse(readFileSync(libPath, 'utf8')));
  if (lib.rOut !== R_OUT) { console.error(`${libPath} was computed with rOut = ${lib.rOut}, this config has ${R_OUT}: use another "out" folder`); process.exit(1); }
  lib.horizonTU = Math.max(lib.horizonTU, cfg.horizonTU);
  console.log(`adding to ${libPath} (${lib.entries.length} edges)`);
}
const t00 = Date.now(), fresh = cfg.runId || newRunId();
for (const C of cfg.C) {
  const t0 = Date.now(), edges = edgesAt(C, mode);
  edges.forEach(([a, b], ie) => {
    const sm = edgeSampler(a, b, C, mode, cfg.zMax ?? 0);
    if (!(sm.flux > 0)) return;
    const id = nextRunId(lib, mode, C, a, b, fresh), { seed, run } = runSeed(id);
    const st = edgeStatsChunked(sm, cfg.samples, { horizonTU: cfg.horizonTU, seed, run });
    if (st.n) addRun(lib, st, id);
    process.stdout.write(`\r${mode} C=${C}  edge ${ie + 1}/${edges.length}  ${symName(a)}>${NAMES[b]}            `);
  });
  console.log(`\r${mode} C=${C.toFixed(4)}  ${edges.length} edges  (${((Date.now() - t0) / 1000).toFixed(0)} s)                    `);
  writeFileSync(libPath, serializeLibrary(lib)); // save after every C
}

// tables from the whole library (this mode and the other one, if present)
const summary: Record<string, unknown>[] = [];
const aas: Record<string, unknown>[] = [];
const balance: Record<string, unknown>[] = [];
const text: string[] = [`R2 (CR3BP)  region closed at R_OUT = ${R_OUT}${R_OUT === R_OUT_DEFAULT ? ` (Hill radius ${R_HILL.toFixed(5)}, rounded)` : ''}  give up after ${cfg.horizonTU} TU without a new region  ${lib.entries.length} edge entries  (this run: ${mode}, ${cfg.samples} samples/edge, run id ${fresh} for edges that already had data)`, ''];
for (const m of ['planar', 'spatial'] as Mode[]) {
  aas.push(...aasCSVRows(libCs(lib, m).map((c) => ({ C: c, list: lib.entries.filter((e) => e.mode === m && e.C === c) }))).map((r) => ({ mode: m, ...r })));
  for (const C of libCs(lib, m)) {
    const parry = parryAt(C), list = lib.entries.filter((e) => e.mode === m && e.C === C);
    const rows = list.flatMap((e) => rowsOf(e, parry));
    writeFileSync(`${cfg.out}/edges_${m}_C${C.toFixed(6).replace(/0+$/, '')}.csv`, toCSV(rows as unknown as Record<string, unknown>[]));
    summary.push(...list.map((e) => summaryRow(e, parry)));
    const b = fluxBalance(list);
    balance.push(...b.rows.map((r) => ({ mode: m, C, ...r, z: Number.isFinite(r.rel) && r.sigma > 0 ? r.rel / r.sigma : NaN })));
  }
  for (const r of aas.filter((q) => q.mode === m) as { C: number; regime: number; h_top_bits: number; lambda: number; h_top_sinks_bits: number; h_flux_bits: number; branches: number }[]) {
    text.push(`${m.padEnd(7)} C=${r.C.toFixed(4)} G(${r.regime})  h_top=${r.h_top_bits.toFixed(4)} bits (lambda ${r.lambda.toFixed(3)})  h_top,sinks=${r.h_top_sinks_bits.toFixed(4)}  h_flux=${r.h_flux_bits.toFixed(4)} bits (2^h ${r.branches.toFixed(3)})`);
  }
}
writeFileSync(`${cfg.out}/edge_summary.csv`, toCSV(summary));
writeFileSync(`${cfg.out}/aas_figures.csv`, toCSV(aas));
writeFileSync(`${cfg.out}/flux_balance.csv`, toCSV(balance));
const zs = balance.map((r) => Math.abs(r.z as number)).filter(Number.isFinite);
if (zs.length) text.push('', `flux balance (flux_balance.csv): ${zs.length} region . outcome pairs, largest deviation ${Math.max(...zs).toFixed(1)} sigma, ${zs.filter((z) => z > 3).length} above 3 sigma (expected about ${(0.0027 * zs.length).toFixed(1)})`);
text.push('', 'h_top = log2 lambda of the graph (sinks: E_C, M_C absorbing). h_flux: entropy rate of the next region under the flux (invariant) measure; 2^h = effective branches per transition.',
  `total ${((Date.now() - t00) / 1000).toFixed(0)} s`);
writeFileSync(`${cfg.out}/summary.txt`, text.join('\n') + '\n');
console.log(text.join('\n'));
