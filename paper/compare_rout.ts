// R_OUT sensitivity: compares libraries computed with other R_OUT (paper/runs/run_sens.bat) with the main one (2.5),
// and prints the flux-balance mean z of the main library over all its C.
//   npx tsx paper/compare_rout.ts [base.json] [sens.json ...]
// defaults: paper/out/all/edge_prob_all.json  paper/out/sens_r2.0/edge_prob_all.json  paper/out/sens_r3.9/edge_prob_all.json
// The text is also written to paper/out/rout_compare.txt.
// Expected: boundary fluxes F(i . j) and P(k | i . j) of edges into Earth and Moon regions do not depend on R_OUT
// (those regions lie inside r < 1.32); the circle's input flux grows ~R_OUT^2, so P(X . M) falls ~1/R_OUT^2, and the
// weights w and the entropy rate h change.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { parseLibrary, fluxBalance, isInput, libCs, symName, OUT, type LibEntry, type ProbLibrary } from '../src/core/flux';
import { empirical, ORDER } from '../src/core/matrices';
import { NAMES, ID } from '../src/core/symbols';

const args = process.argv.slice(2);
const basePath = args[0] ?? 'paper/out/all/edge_prob_all.json';
const sensPaths = args.length > 1 ? args.slice(1) : ['paper/out/sens_r2.0/edge_prob_all.json', 'paper/out/sens_r3.9/edge_prob_all.json'];
const out: string[] = [];
const say = (s = '') => { console.log(s); out.push(s); };
const load = (p: string): ProbLibrary => parseLibrary(JSON.parse(readFileSync(p, 'utf8')));
const at = (lib: ProbLibrary, C: number) => lib.entries.filter((e) => e.mode === 'planar' && Math.abs(e.C - C) < 1e-9);
const EXT = new Set<number>([ID.XL, ID.XT, ID.XB]), MOON = new Set<number>([ID.ML, ID.MT1, ID.MT2, ID.MB1, ID.MB2, ID.MR]);
const ix = (id: number) => ORDER.indexOf(id);
const pct = (x: number) => `${(100 * x).toFixed(2)}%`;
const edgeName = (e: LibEntry) => `${symName(e.src)} . ${NAMES[e.tgt]}`;

const base = load(basePath);
say(`base: ${basePath}  (R_OUT ${base.rOut}, ${libCs(base, 'planar').length} C)`);

// ---------------------------------------------------------------- flux balance of the base library over all C
{
  const acc = new Map<string, [number, number]>();
  let pairs = 0, over3 = 0, over4 = 0, worst = 0;
  for (const C of libCs(base, 'planar')) for (const r of fluxBalance(at(base, C)).rows) {
    const z = r.rel / r.sigma; if (!Number.isFinite(z)) continue;
    pairs++; if (Math.abs(z) > 3) over3++; if (Math.abs(z) > 4) over4++; worst = Math.max(worst, Math.abs(z));
    const k = `${r.from} . ${r.to}`, a = acc.get(k) ?? [0, 0]; a[0] += z; a[1]++; acc.set(k, a);
  }
  say(`flux balance: ${pairs} pairs, ${over3} > 3 sigma (${(pairs * 0.0027).toFixed(0)} expected), ${over4} > 4 sigma (${(pairs * 6.3e-5).toFixed(1)} expected), max ${worst.toFixed(1)}`);
  say('largest mean z over C (noise: about 1/sqrt(n)):');
  const rows = [...acc].filter(([, [, n]]) => n >= 20).map(([k, [s, n]]) => [k, s / n, n] as const).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  for (const [k, m, n] of rows.slice(0, 8)) say(`  ${k.padEnd(18)} ${m >= 0 ? '+' : ''}${m.toFixed(2)}  over ${n} C  (1/sqrt(n) = ${(1 / Math.sqrt(n)).toFixed(2)})`);
}

// ---------------------------------------------------------------- each sensitivity library against the base
for (const sp of sensPaths) {
  if (!existsSync(sp)) { say(`\n(missing: ${sp})`); continue; }
  const sens = load(sp), R = sens.rOut, scale = (base.rOut / R) ** 2;
  say(`\n==== ${sp}: R_OUT ${R} vs ${base.rOut}   (1/R^2 law: factor ${scale.toFixed(3)} on P(X . M))`);
  for (const C of libCs(sens, 'planar')) {
    const A = at(base, C), B = at(sens, C);
    if (!A.length) { say(`C ${C}: not in the base library`); continue; }
    const key = (e: LibEntry) => `${e.src},${e.tgt}`, mapA = new Map(A.map((e) => [key(e), e]));
    // 1. boundary fluxes of the partition edges that do not lie in the exterior on both sides
    let fMax = 0, fWorst = '';
    let inA = 0, inB = 0, xxA = 0, xxB = 0;
    for (const b of B) {
      const a = mapA.get(key(b));
      if (b.src === OUT) { inB += b.flux; inA += a?.flux ?? 0; continue; }
      if (isInput(b.src) || !a) continue;
      if (EXT.has(b.src) && EXT.has(b.tgt)) { xxA += a.flux; xxB += b.flux; continue; }
      const d = Math.abs(b.flux / a.flux - 1); if (d > fMax) { fMax = d; fWorst = edgeName(b); }
    }
    // 2. P(k | i . j) for edges into Earth / Moon regions (they cannot depend on R_OUT)
    let zMax = 0, zWorst = '', nz = 0, n3 = 0;
    for (const b of B) {
      const a = mapA.get(key(b));
      if (!a || EXT.has(b.tgt) || b.src === OUT || !a.n || !b.n) continue;
      for (const k of new Set([...Object.keys(a.next), ...Object.keys(b.next)])) {
        const pa = (a.next[+k] ?? 0) / a.n, pb = (b.next[+k] ?? 0) / b.n;
        const qa = ((a.next[+k] ?? 0) + 1) / (a.n + 2), qb = ((b.next[+k] ?? 0) + 1) / (b.n + 2);
        const z = (pb - pa) / Math.sqrt(qa * (1 - qa) / a.n + qb * (1 - qb) / b.n);
        nz++; if (Math.abs(z) > 3) n3++;
        if (Math.abs(z) > zMax) { zMax = Math.abs(z); zWorst = `${edgeName(b)} -> ${symName(+k)}`; }
      }
    }
    // 3. rows of the matrix: P(X . M), escapes, weights, h
    const eA = empirical(A, C), eB = empirical(B, C);
    const toMoon = (e: ReturnType<typeof empirical>, x: number) => [...MOON].reduce((s, m) => s + e.P[ix(x)][ix(m)], 0);
    const wg = (e: ReturnType<typeof empirical>, set: number[]) => set.reduce((s, id) => s + e.w[ix(id)], 0);
    const Xs = [ID.XL, ID.XT, ID.XB], Es = [ID.ET, ID.EB, ID.ER, ID.EC], Ms = [...MOON, ID.MC];
    say(`C ${C}`);
    say(`  boundary flux, Earth/Moon edges: largest change ${pct(fMax)}${fWorst ? ` (${fWorst})` : ''}   exterior-exterior edges x${(xxB / xxA).toFixed(3)}   circle input x${(inB / inA).toFixed(3)} (R^2 law x${(1 / scale).toFixed(3)})`);
    say(`  P(k | edge) into Earth/Moon regions: ${nz} values, ${n3} > 3 sigma (${(nz * 0.0027).toFixed(1)} expected), max ${zMax.toFixed(1)} sigma${zWorst ? ` (${zWorst})` : ''}`);
    say(`  P(X . M):  ${Xs.map((x) => `${NAMES[x]} ${pct(toMoon(eA, x))} -> ${pct(toMoon(eB, x))} (x${(toMoon(eB, x) / toMoon(eA, x)).toFixed(3)})`).join('   ')}`);
    say(`  P(escape): ${Xs.map((x) => `${NAMES[x]}* ${pct(eA.Pout[ix(x)])} -> ${pct(eB.Pout[ix(x)])}`).join('   ')}`);
    say(`  weights X/E/M: ${pct(wg(eA, Xs))} / ${pct(wg(eA, Es))} / ${pct(wg(eA, Ms))}  ->  ${pct(wg(eB, Xs))} / ${pct(wg(eB, Es))} / ${pct(wg(eB, Ms))}`);
    say(`  h: ${eA.hBits.toFixed(3)} -> ${eB.hBits.toFixed(3)} bits   (h_out ${eA.hOut.toFixed(3)} -> ${eB.hOut.toFixed(3)})`);
  }
}
mkdirSync('paper/out', { recursive: true });
writeFileSync('paper/out/rout_compare.txt', out.join('\n') + '\n');
console.log('\n-> paper/out/rout_compare.txt');
