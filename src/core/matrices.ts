// The AAS 27-530 graph figures (Figs. 7, 8, 9, 11) and their measure (flux-weighted) counterparts, transition-induced
// representation (next distinct symbol), CR3BP.
//
// Topological (paper): A_ij = 1 on admissible edges; h_top = log2 lambda(A); Parry P_ij = A_ij nu_j / (lambda nu_i);
// Perron edge sensitivity D_<i,j> = d log2 lambda / d eps = 2 nu_i nu_j / (lambda ln 2), nu = unit Perron vector.
// Sinks: physically E_C and M_C (impacts) absorb trajectories. With sinks, their rows are empty, they belong to no
// irreducible component, the Perron vector vanishes on them, and Parry assigns them zero probability; h_top and the
// sensitivities are those of the graph without E_C, M_C. Without sinks: the paper's reciprocal graph.
//
// Measure (ours): P_ij = flux-weighted probability that the next distinct region after being in i is j (impacts =
// columns E_C, M_C; leaving the interaction region r > R_OUT = Pout_i, see flux.ts). Each sample is followed until it enters a new region; the very rare samples that do not within the
// propagation limit are left out (reported as `unresolved`). Rows sum to 1 over all outcomes, so the full matrix
// has eigenvalue 1 and log2(1) = 0: the entropy is instead the entropy RATE under the flux (invariant) measure,
//   h_mu = - sum_i w_i sum_j P_ij log2 P_ij,   w_i = flux into i / total flux          [bits per transition]
// and 2^h_mu (effective number of branches per transition) is the counterpart of lambda = 2^h_top.
// Both entropies have the same form h = sum_i (weight_i) H(row i): Parry uses pi_i = nu_i^2 and the Parry rows
// (giving exactly h_top), the flux measure uses w_i and the trajectory rows. Edge decomposition (Fig. 9), same formula
// for both:  c_<i,j> = - q_i P_ij log2 P_ij - q_j P_ji log2 P_ji   (q = pi or w; sum + impact terms = h).
// Memory: P_ij above averages over where the trajectory came from (first order, like the paper's matrix). The data keep
// P(k | prev -> i); with that one extra symbol, h_mem = sum_e (F_e / F) H(P(. | e)) <= h_mu. For Parry (a first-order
// Markov measure) the previous symbol never matters.
import { EDGES_BY_REGIME, NODE_REGIME, NAMES, ID } from './symbols';
import { regimeIndex } from './constants';
import { vertexProbs, OUT, type LibEntry } from './flux';

/** symbol order of the paper (Eq. 27) */
export const ORDER: number[] = [ID.XL, ID.XT, ID.XB, ID.ET, ID.EB, ID.ER, ID.EC, ID.ML, ID.MT1, ID.MT2, ID.MB1, ID.MB2, ID.MR, ID.MC];
export const ORDER_NAMES = ORDER.map((i) => NAMES[i]);
const POS = new Map<number, number>(ORDER.map((id, k) => [id as number, k]));
const SINK = new Set<number>([ID.EC, ID.MC]);
const LN2 = Math.LN2;

/** Fig. 7b: first regime in which each entry (row = current, col = next) becomes active; 0 = never */
export function activationMatrix(): number[][] {
  const M = Array.from({ length: 14 }, () => new Array<number>(14).fill(0));
  EDGES_BY_REGIME.forEach((list, k0) => {
    for (const [a, b] of list) {
      const r = Math.max(k0 + 1, NODE_REGIME[a], NODE_REGIME[b]);
      const i = POS.get(a)!, j = POS.get(b)!;
      if (!M[i][j] || r < M[i][j]) { M[i][j] = r; M[j][i] = r; }
    }
  });
  return M;
}

/** adjacency of G(regime) in paper order; sinks: rows of E_C, M_C emptied */
export function adjacency(regime: number, sinks: boolean): number[][] {
  const act = activationMatrix();
  return act.map((row, i) => row.map((r) => (r && r <= regime && !(sinks && SINK.has(ORDER[i])) ? 1 : 0)));
}

/** connected components of the symmetric part (vertices with at least one edge) */
function components(A: number[][]): number[][] {
  const n = A.length, seen = new Array(n).fill(false), out: number[][] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || !A[s].some((x, j) => x > 0 && A[j][s] > 0)) continue;
    const comp: number[] = [], st = [s]; seen[s] = true;
    while (st.length) { const a = st.pop()!; comp.push(a); for (let b = 0; b < n; b++) if (!seen[b] && A[a][b] > 0 && A[b][a] > 0) { seen[b] = true; st.push(b); } }
    out.push(comp.sort((x, y) => x - y));
  }
  return out;
}

/** Perron pair of a nonnegative matrix restricted to idx (power iteration on M + I) */
function perron(M: number[][], idx: number[], left = false) {
  let x = idx.map(() => 1), lam = 0;
  for (let it = 0; it < 50000; it++) {
    const y = idx.map((a, p) => x[p] + idx.reduce((s, b, q) => s + (left ? M[b][a] : M[a][b]) * x[q], 0));
    const m = Math.max(...y);
    if (!(m > 0)) return { x, lam: 0 };
    let d = 0;
    for (let p = 0; p < y.length; p++) { y[p] /= m; d = Math.max(d, Math.abs(y[p] - x[p])); }
    x = y; lam = m - 1;
    if (d < 1e-14) break;
  }
  return { x, lam };
}

export interface Topo {
  regime: number; lambda: number; hBits: number; P: number[][];
  pi: number[]; // Parry stationary distribution (dominant component): pi_i = nu_i^2
  D: Map<string, number>; // paper Eq. 37 (derivative of log2 lambda)
  contrib: Map<string, number>; // entropy decomposition under the Parry measure (sums to h_top)
}

/** Parry matrix, h_top and Perron edge sensitivities of G(regime(C)); per component as in the paper */
export function topological(C: number, sinks: boolean): Topo {
  const regime = regimeIndex(C), A = adjacency(regime, sinks);
  // with sinks, E_C / M_C are not in any (two-way) component
  const comps = components(A.map((row, i) => row.map((x, j) => (sinks && (SINK.has(ORDER[i]) || SINK.has(ORDER[j])) ? 0 : x))));
  const P = Array.from({ length: 14 }, () => new Array<number>(14).fill(0));
  let best = { lam: 0, nu: new Array<number>(14).fill(0) };
  for (const comp of comps) {
    const { x, lam } = perron(A, comp);
    comp.forEach((i, p) => comp.forEach((j, q) => { if (A[i][j]) P[i][j] = (A[i][j] * x[q]) / (lam * x[p]); }));
    if (lam > best.lam) {
      const nrm = Math.hypot(...x), nu = new Array<number>(14).fill(0);
      comp.forEach((i, p) => { nu[i] = x[p] / nrm; });
      best = { lam, nu };
    }
  }
  const D = new Map<string, number>(), contrib = new Map<string, number>();
  const pi = best.nu.map((v) => v * v); // unit-norm nu: sum pi = 1
  const term = (p: number) => (p > 0 ? -p * Math.log2(p) : 0);
  for (const [a, b] of reciprocalEdges(regime)) {
    const i = POS.get(a)!, j = POS.get(b)!;
    D.set(edgeKey(a, b), (2 * best.nu[i] * best.nu[j]) / (best.lam * LN2));
    if (pi[i] > 0 || pi[j] > 0) contrib.set(edgeKey(a, b), pi[i] * term(P[i][j]) + pi[j] * term(P[j][i]));
  }
  return { regime, lambda: best.lam, hBits: Math.log2(best.lam), P, pi, D, contrib };
}

/** reciprocal edges active in a regime, in the order they first appear (Fig. 9 axis) */
export function reciprocalEdges(regime = 9): [number, number][] {
  const out: [number, number][] = [];
  EDGES_BY_REGIME.forEach((list, k0) => { for (const [a, b] of list) if (Math.max(k0 + 1, NODE_REGIME[a], NODE_REGIME[b]) <= regime) out.push([a, b]); });
  return out;
}
export const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export interface Emp {
  C: number;
  P: number[][]; // 14 x 14, row = current region (flux-weighted over entry edges), col = next distinct region
  Pout: number[]; // probability of leaving the interaction region (r > R_OUT) next, per row; P + Pout sums to 1
  unresolved: number; // share of samples (flux-weighted) left out because they entered no new region in time
  w: number[]; // flux weight of each row
  hBits: number; // entropy rate under the flux measure [bits per transition]
  branches: number; // 2^hBits, effective number of branches per transition (counterpart of lambda)
  contrib: Map<string, number>; // entropy contribution per reciprocal edge [bits per transition]
  hTerminal: number; // contribution of impacts and of leaving (r > R_OUT)
  hOut: number; // contribution of leaving alone
  hMemBits: number; // entropy rate with one symbol of memory: sum_e (F_e / F) H(P(. | e)), e = edge prev -> current
  byEdge: Map<number, { from: number; flux: number; next: Map<number, number> }[]>; // current region -> entry edges
}

/** empirical (flux-weighted) matrix from the library entries at one C */
export function empirical(list: LibEntry[], C: number): Emp {
  const VP = vertexProbs(list), Fin = new Map<number, number>();
  for (const e of list) Fin.set(e.tgt, (Fin.get(e.tgt) ?? 0) + e.flux);
  const F = [...Fin.values()].reduce((a, b) => a + b, 0);
  const P = Array.from({ length: 14 }, () => new Array<number>(14).fill(0)), w = new Array<number>(14).fill(0), Pout = new Array<number>(14).fill(0);
  const term = (p: number) => (p > 0 ? -p * Math.log2(p) : 0);
  let h = 0, hT = 0, hO = 0;
  for (const [j, m] of VP) {
    const i = POS.get(j)!;
    w[i] = (Fin.get(j) ?? 0) / F;
    for (const [k, p] of m) {
      h += w[i] * term(p);
      if (k === OUT) { Pout[i] = p; hT += w[i] * term(p); hO += w[i] * term(p); continue; }
      P[i][POS.get(k)!] = p;
      if (SINK.has(k)) hT += w[i] * term(p);
    }
  }
  const contrib = new Map<string, number>();
  for (const [a, b] of reciprocalEdges(regimeIndex(C))) {
    if (SINK.has(a) || SINK.has(b)) continue; // impacts are counted in hTerminal
    const i = POS.get(a)!, j = POS.get(b)!;
    contrib.set(edgeKey(a, b), w[i] * term(P[i][j]) + w[j] * term(P[j][i]));
  }
  // one symbol of memory: the edge prev -> current is the state
  let hm = 0;
  const byEdge = new Map<number, { from: number; flux: number; next: Map<number, number> }[]>();
  for (const e of list) {
    const next = new Map(Object.entries(e.next).map(([k, c]) => [+k, c / e.n]));
    hm += (e.flux / F) * [...next.values()].reduce((s2, p) => s2 + term(p), 0);
    (byEdge.get(e.tgt) ?? byEdge.set(e.tgt, []).get(e.tgt)!).push({ from: e.src, flux: e.flux, next });
  }
  const unresolved = list.reduce((a, e) => a + (e.flux / F) * (e.unresolved / (e.n + e.unresolved || 1)), 0);
  return { C, P, Pout, unresolved, w, hBits: h, branches: 2 ** h, contrib, hTerminal: hT, hOut: hO, hMemBits: hm, byEdge };
}

/** one CSV row per C: graph and flux-weighted entropies, lambda and effective branches, edge contributions */
export function aasCSVRows(entriesByC: { C: number; list: LibEntry[] }[]) {
  return entriesByC.map(({ C, list }) => {
    const t0 = topological(C, false), t1 = topological(C, true), e = empirical(list, C);
    return {
      C, regime: t0.regime, h_top_bits: t0.hBits, lambda: t0.lambda, h_top_sinks_bits: t1.hBits, lambda_sinks: t1.lambda,
      h_flux_bits: e.hBits, branches: e.branches, h_flux_memory_bits: e.hMemBits, branches_memory: 2 ** e.hMemBits, h_terminal_bits: e.hTerminal, h_out_bits: e.hOut, unresolved_share: e.unresolved,
      ...Object.fromEntries(e.w.map((v, i) => [`w_${ORDER_NAMES[i]}`, v]).filter(([, v]) => (v as number) > 0)),
      ...Object.fromEntries(e.Pout.map((v, i) => [`P_out_${ORDER_NAMES[i]}`, v]).filter(([, v]) => (v as number) > 0)),
      ...Object.fromEntries([...e.contrib].map(([k, v]) => { const [a, b] = k.split('-').map(Number); return [`c_flux_${NAMES[a]}-${NAMES[b]}`, v]; })),
      ...Object.fromEntries([...t1.contrib].map(([k, v]) => { const [a, b] = k.split('-').map(Number); return [`c_parry_sinks_${NAMES[a]}-${NAMES[b]}`, v]; })),
    };
  });
}

/** topological entropy staircase on a fine C grid (for the Fig. 8 analog) */
export function hTopCurve(sinks: boolean, cHi = 3.2, cLo = 2.95, n = 501) {
  return Array.from({ length: n }, (_, k) => { const C = cHi - ((cHi - cLo) * k) / (n - 1), t = topological(C, sinks); return { C, h: t.hBits, lambda: t.lambda }; });
}
