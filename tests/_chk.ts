import { readFileSync } from 'node:fs';
import { parseLibrary, libCs } from '../src/core/flux';
import { empirical, topological, ORDER, ORDER_NAMES } from '../src/core/matrices';
import { ID, NAMES } from '../src/core/symbols';
const lib = parseLibrary(JSON.parse(readFileSync('public/edge_prob_all.json', 'utf8')));
const at = (C: number) => lib.entries.filter((e) => e.mode === 'planar' && Math.abs(e.C - C) < 1e-9);
const ix = (id: number) => ORDER.indexOf(id);
const C = 3.11, e = empirical(at(C), C), t = topological(C, true), t0 = topological(C, false);
const row = (P: number[][], id: number) => ORDER_NAMES.map((n, j) => [n, P[ix(id)][j]] as const).filter(([, p]) => p > 0.001).map(([n, p]) => `${n} ${(100 * p).toFixed(1)}`).join(', ');
console.log('Parry E_R:', row(t.P, ID.ER)); console.log('flux E_R:', row(e.P, ID.ER), 'out', e.Pout[ix(ID.ER)]);
console.log('h', e.hBits.toFixed(3), '2^h', e.branches.toFixed(2), 'hmem', e.hMemBits.toFixed(3), 'htop sinks', t.hBits.toFixed(3), 'lambda', t.lambda.toFixed(3), 'htop', t0.hBits.toFixed(3), t0.lambda.toFixed(3));
const grp = (w: number[], ids: number[]) => ids.reduce((s, i) => s + w[ix(i)], 0);
const E = [ID.ET, ID.EB, ID.ER, ID.EC], M = [ID.ML, ID.MT1, ID.MT2, ID.MB1, ID.MB2, ID.MR, ID.MC], X = [ID.XL, ID.XT, ID.XB];
console.log('w E/M/X', grp(e.w, E).toFixed(3), grp(e.w, M).toFixed(3), grp(e.w, X).toFixed(3), ' pi E/M/X', grp(t.pi, E).toFixed(3), grp(t.pi, M).toFixed(3), grp(t.pi, X).toFixed(3));
// mixed: Parry weights with traj rows, traj weights with Parry rows
const H = (r: number[]) => r.reduce((s, p) => s + (p > 0 ? -p * Math.log2(p) : 0), 0);
const rowsT = ORDER.map((_, i) => [...e.P[i], e.Pout[i]]);
const rowsP = ORDER.map((_, i) => [...t.P[i]]);
let a = 0, b = 0; ORDER.forEach((_, i) => { a += t.pi[i] * H(rowsT[i]); b += e.w[i] * H(rowsP[i]); });
console.log('pi x traj rows', a.toFixed(3), ' w x parry rows', b.toFixed(3));
for (const [from, lab] of [[ID.ET, 'E_T'], [ID.EB, 'E_B'], [ID.ML, 'M_L'], [ID.EC, 'E_C']] as const) {
  const r = e.byEdge.get(ID.ER)!.find((q) => q.from === from); if (!r) continue;
  console.log(lab, '. E_R ->', [...r.next].map(([k, p]) => `${NAMES[k] ?? 'X*'} ${(100 * p).toFixed(1)}`).join(', '));
}
for (const c of [3.17, 3.15, 3.11]) { const q = empirical(at(c), c); console.log('M_T2->M_R', c, (100 * q.P[ix(ID.MT2)][ix(ID.MR)]).toFixed(2)); }
for (const c of [3.18, 3.0]) { const q = empirical(at(c), c), tt = topological(c, true); console.log(c, 'htop sinks', tt.hBits.toFixed(3), 'h', q.hBits.toFixed(3)); }
const top = [...e.contrib].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => { const [p, q] = k.split('-').map(Number); return `${NAMES[p]}-${NAMES[q]} ${v.toFixed(3)}`; });
const topP = [...t.contrib].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => { const [p, q] = k.split('-').map(Number); return `${NAMES[p]}-${NAMES[q]} ${v.toFixed(3)}`; });
console.log('flux contrib', top.join(', ')); console.log('parry contrib', topP.join(', '));
let N = 0; for (const x of lib.entries) N += x.n; console.log('total samples', N, 'entries', lib.entries.length, 'Cs', libCs(lib, 'planar').length);
