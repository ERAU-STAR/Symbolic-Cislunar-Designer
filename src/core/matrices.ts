// The AAS 27-530 graph figures (Figs. 7, 8, 9, 11) and their measure (flux-weighted) counterparts, transition-induced
// representation (next distinct symbol), CR3BP.
//
// Vertices (v2.4): the regions and the TERMINAL symbols E_C*, M_C*, X*. A trajectory ends at a terminal symbol (impact,
// or leaving the closed region r > R_OUT) and another begins there (launch from the surface, or entry through the
// circle r = R_OUT) with the same flux, so every terminal symbol is a vertex with reciprocal edges, like a region:
// E_C* <-> E_T, E_B, E_R; M_C* <-> M_T1, M_T2, M_B1, M_B2; X* <-> X_L, X_T, X_B (every regime). In planar motion E_C and
// M_C are entered only by impact, so the vertices E_C, M_C ARE E_C*, M_C*; the planar graph has 12 regions + 3 terminal
// symbols = 15 vertices, symmetric, irreducible and mixing from G(3) on. No sinks. The graph of AAS 27-530 is the same
// without X* ('paper': 14 vertices).
//
// Topological: A_ij = 1 on admissible edges; h_top = log2 lambda(A); Parry P_ij = A_ij nu_j / (lambda nu_i);
// Perron edge sensitivity D_<i,j> = d log2 lambda / d eps = 2 nu_i nu_j / (lambda ln 2), nu = unit Perron vector.
//
// Measure (ours): P_ij = flux-weighted probability that the next vertex after being in i is j. Region rows: the library
// entries into i (each sample followed until it enters a new region, hits a body or leaves r <= R_OUT). Terminal rows:
// a new trajectory starts, so P(k | T) = F(T -> k) / sum_k F(T -> k) over the input edges of the library (renewal: it
// does not depend on how the previous trajectory ended). The flux into T equals the flux out of it (the flux 2 int v dl
// of a boundary is the same both ways). Entropy rate under the flux (invariant) measure:
//   h_mu = - sum_i w_i sum_j P_ij log2 P_ij,   w_i = flux into i / total flux          [bits per transition]
// and 2^h_mu is the counterpart of lambda = 2^h_top. Both have the form h = sum_i q_i H(row i): Parry with pi = nu^2.
// Edge decomposition (Fig. 9), same formula for both:  c_<i,j> = - q_i P_ij log2 P_ij - q_j P_ji log2 P_ji (sums to h).
// Memory: with the edge prev -> current as the state, h_mem = sum_e (F_e / F) H(P(. | e)) <= h_mu; the edges into a
// terminal symbol carry its (renewal) row.
import { EDGES_BY_REGIME, NODE_REGIME, NAMES, ID } from './symbols';
import { regimeIndex } from './constants';
import { vertexProbs, OUT, type LibEntry } from './flux';

/** symbol order of the paper (Eq. 27), then the terminal symbol X* */
export const ORDER: number[] = [ID.XL, ID.XT, ID.XB, ID.ET, ID.EB, ID.ER, ID.EC, ID.ML, ID.MT1, ID.MT2, ID.MB1, ID.MB2, ID.MR, ID.MC, OUT];
export const NV = ORDER.length;
/** terminal symbols (vertices where trajectories end and begin) */
export const TERMINAL = new Set<number>([ID.EC, ID.MC, OUT]);
export const vertexName = (id: number) => (id === OUT ? 'X*' : TERMINAL.has(id) ? `${NAMES[id]}*` : NAMES[id]);
export const ORDER_NAMES = ORDER.map(vertexName);
const POS = new Map<number, number>(ORDER.map((id, k) => [id as number, k]));
const LN2 = Math.LN2;
/** X* edges: the circle r = R_OUT crosses X_L, X_T and X_B, open in every regime */
const X_EDGES: [number, number][] = [[OUT, ID.XL], [OUT, ID.XT], [OUT, ID.XB]];
export type GraphKind = 'terminal' | 'paper';

/** Fig. 7b: first regime in which each entry (row = current, col = next) becomes active; 0 = never. 'paper': without X* */
export function activationMatrix(kind: GraphKind = 'terminal'): number[][] {
  const M = Array.from({ length: NV }, () => new Array<number>(NV).fill(0));
  const set = (a: number, b: number, r: number) => { const i = POS.get(a)!, j = POS.get(b)!; if (!M[i][j] || r < M[i][j]) { M[i][j] = r; M[j][i] = r; } };
  EDGES_BY_REGIME.forEach((list, k0) => { for (const [a, b] of list) set(a, b, Math.max(k0 + 1, NODE_REGIME[a], NODE_REGIME[b])); });
  if (kind === 'terminal') for (const [a, b] of X_EDGES) set(a, b, 1);
  return M;
}

/** adjacency of G(regime) in vertex order (symmetric: every edge is reciprocal) */
export function adjacency(regime: number, kind: GraphKind = 'terminal'): number[][] {
  return activationMatrix(kind).map((row) => row.map((r) => (r && r <= regime ? 1 : 0)));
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
  components: number; // connected parts of the graph (1 from G(3) on)
}

/** Parry matrix, h_top and Perron edge sensitivities of G(regime(C)); per component as in the paper (G1, G2) */
export function topological(C: number, kind: GraphKind = 'terminal'): Topo {
  const regime = regimeIndex(C), A = adjacency(regime, kind), comps = components(A);
  const P = Array.from({ length: NV }, () => new Array<number>(NV).fill(0));
  let best = { lam: 0, nu: new Array<number>(NV).fill(0) };
  for (const comp of comps) {
    const { x, lam } = perron(A, comp);
    comp.forEach((i, p) => comp.forEach((j, q) => { if (A[i][j]) P[i][j] = (A[i][j] * x[q]) / (lam * x[p]); }));
    if (lam > best.lam) {
      const nrm = Math.hypot(...x), nu = new Array<number>(NV).fill(0);
      comp.forEach((i, p) => { nu[i] = x[p] / nrm; });
      best = { lam, nu };
    }
  }
  const D = new Map<string, number>(), contrib = new Map<string, number>();
  const pi = best.nu.map((v) => v * v); // unit-norm nu: sum pi = 1
  const term = (p: number) => (p > 0 ? -p * Math.log2(p) : 0);
  for (const [a, b] of reciprocalEdges(regime, kind)) {
    const i = POS.get(a)!, j = POS.get(b)!;
    D.set(edgeKey(a, b), (2 * best.nu[i] * best.nu[j]) / (best.lam * LN2));
    if (pi[i] > 0 || pi[j] > 0) contrib.set(edgeKey(a, b), pi[i] * term(P[i][j]) + pi[j] * term(P[j][i]));
  }
  return { regime, lambda: best.lam, hBits: Math.log2(best.lam), P, pi, D, contrib, components: comps.length };
}

/** smallest n with every entry of A^n positive (primitive graph: irreducible and aperiodic = mixing); 0 if none */
export function primitiveExponent(regime: number, kind: GraphKind = 'terminal'): number {
  const A = adjacency(regime, kind), idx = A.map((r, i) => (r.some((v) => v) ? i : -1)).filter((i) => i >= 0);
  let M = idx.map((i) => idx.map((j) => A[i][j]));
  for (let k = 1; k <= idx.length * idx.length; k++) {
    if (M.every((r) => r.every((v) => v > 0))) return k;
    M = M.map((r) => idx.map((_, q) => (r.some((v, p) => v > 0 && A[idx[p]][idx[q]] > 0) ? 1 : 0)));
  }
  return 0;
}

/** reciprocal edges active in a regime, in the order they first appear (Fig. 9 axis); X* edges with those of G(1) */
export function reciprocalEdges(regime = 9, kind: GraphKind = 'terminal'): [number, number][] {
  const out: [number, number][] = [];
  EDGES_BY_REGIME.forEach((list, k0) => {
    for (const [a, b] of list) if (Math.max(k0 + 1, NODE_REGIME[a], NODE_REGIME[b]) <= regime) out.push([a, b]);
    if (k0 === 0 && kind === 'terminal') out.push(...X_EDGES);
  });
  return out;
}
export const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export interface Emp {
  C: number;
  P: number[][]; // NV x NV, row = current vertex (flux-weighted over entry edges), col = next vertex
  Pout: number[]; // column X* of P (leaving r <= R_OUT next), kept for older callers
  unresolved: number; // share of samples (flux-weighted) left out because they entered no new region in time
  w: number[]; // flux weight of each row (share of all transitions that start there)
  F: number; // total flux (into all vertices, terminal symbols included)
  hBits: number; // entropy rate under the flux measure [bits per transition]
  branches: number; // 2^hBits, effective number of branches per transition (counterpart of lambda)
  contrib: Map<string, number>; // entropy carried by each reciprocal edge [bits per transition]; sums to hBits
  hTerminal: number; // contribution of the transitions into terminal symbols (impacts and leaving)
  hOut: number; // contribution of leaving alone
  hMemBits: number; // entropy rate with one symbol of memory: sum_e (F_e / F) H(P(. | e)), e = edge prev -> current
  edges: { from: number; to: number; flux: number; next: Map<number, number> }[]; // every edge state, terminal edges included
  byEdge: Map<number, { from: number; flux: number; next: Map<number, number> }[]>; // current vertex -> entry edges
}

/** empirical (flux-weighted) matrix from the library entries at one C, terminal symbols as vertices */
export function empirical(list: LibEntry[], C: number): Emp {
  const VP = vertexProbs(list), Fin = new Map<number, number>();
  for (const e of list) Fin.set(e.tgt, (Fin.get(e.tgt) ?? 0) + e.flux);
  // terminal rows from the input edges T -> k (a new trajectory starts at T)
  const termRow = new Map<number, Map<number, number>>();
  for (const T of TERMINAL) {
    const ins = list.filter((e) => e.src === T), FT = ins.reduce((a, e) => a + e.flux, 0);
    if (!(FT > 0)) continue;
    Fin.set(T, FT);
    termRow.set(T, new Map(ins.map((e) => [e.tgt, e.flux / FT])));
  }
  const F = [...Fin.values()].reduce((a, b) => a + b, 0);
  const P = Array.from({ length: NV }, () => new Array<number>(NV).fill(0)), w = new Array<number>(NV).fill(0);
  const term = (p: number) => (p > 0 ? -p * Math.log2(p) : 0);
  let h = 0, hT = 0, hO = 0;
  for (const [j, m] of [...VP, ...termRow]) {
    const i = POS.get(j)!;
    w[i] = (Fin.get(j) ?? 0) / F;
    for (const [k, p] of m) {
      const q = POS.get(k); if (q === undefined) continue;
      P[i][q] = p; h += w[i] * term(p);
      if (TERMINAL.has(k)) hT += w[i] * term(p);
      if (k === OUT) hO += w[i] * term(p);
    }
  }
  const contrib = new Map<string, number>();
  for (const [a, b] of reciprocalEdges(regimeIndex(C))) {
    const i = POS.get(a)!, j = POS.get(b)!;
    contrib.set(edgeKey(a, b), w[i] * term(P[i][j]) + w[j] * term(P[j][i]));
  }
  // one symbol of memory: the edge prev -> current is the state; an edge into a terminal symbol T carries T's row
  const edges: Emp['edges'] = list.map((e) => ({ from: e.src, to: e.tgt, flux: e.flux, next: new Map(Object.entries(e.next).map(([k, c]) => [+k, c / e.n])) }));
  for (const [T, row] of termRow) for (const e of list) if (e.src === T) edges.push({ from: e.tgt, to: T, flux: e.flux, next: row });
  let hm = 0;
  const byEdge = new Map<number, { from: number; flux: number; next: Map<number, number> }[]>();
  for (const e of edges) {
    hm += (e.flux / F) * [...e.next.values()].reduce((s2, p) => s2 + term(p), 0);
    (byEdge.get(e.to) ?? byEdge.set(e.to, []).get(e.to)!).push({ from: e.from, flux: e.flux, next: e.next });
  }
  const Fr = list.reduce((a, e) => a + e.flux, 0);
  const unresolved = list.reduce((a, e) => a + (e.flux / Fr) * (e.unresolved / (e.n + e.unresolved || 1)), 0);
  return { C, P, Pout: P.map((r) => r[POS.get(OUT)!]), unresolved, w, F, hBits: h, branches: 2 ** h, contrib, hTerminal: hT, hOut: hO, hMemBits: hm, edges, byEdge };
}

/** one CSV row per C: graph and flux-weighted entropies, lambda and effective branches, edge contributions */
export function aasCSVRows(entriesByC: { C: number; list: LibEntry[] }[]) {
  return entriesByC.map(({ C, list }) => {
    const t0 = topological(C), t1 = topological(C, 'paper'), e = empirical(list, C);
    return {
      C, regime: t0.regime, h_top_bits: t0.hBits, lambda: t0.lambda, h_top_paper_bits: t1.hBits, lambda_paper: t1.lambda,
      h_flux_bits: e.hBits, branches: e.branches, h_flux_memory_bits: e.hMemBits, branches_memory: 2 ** e.hMemBits, h_terminal_bits: e.hTerminal, h_out_bits: e.hOut, unresolved_share: e.unresolved,
      ...Object.fromEntries(e.w.map((v, i) => [`w_${ORDER_NAMES[i]}`, v]).filter(([, v]) => (v as number) > 0)),
      ...Object.fromEntries([...e.contrib].map(([k, v]) => { const [a, b] = k.split('-').map(Number); return [`c_flux_${vertexName(a)}-${vertexName(b)}`, v]; })),
      ...Object.fromEntries([...t0.contrib].map(([k, v]) => { const [a, b] = k.split('-').map(Number); return [`c_parry_${vertexName(a)}-${vertexName(b)}`, v]; })),
    };
  });
}

/** topological entropy staircase on a fine C grid (for the Fig. 8 analog) */
export function hTopCurve(cHi = 3.2, cLo = 2.95, n = 501, kind: GraphKind = 'terminal') {
  return Array.from({ length: n }, (_, k) => { const C = cHi - ((cHi - cLo) * k) / (n - 1), t = topological(C, kind); return { C, h: t.hBits, lambda: t.lambda }; });
}
