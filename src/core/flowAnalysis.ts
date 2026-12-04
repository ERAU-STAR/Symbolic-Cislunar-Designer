// Measure-theoretic analysis of the symbolic graph from the edge-probability library (CR3BP).
//
// Weighting the graph by transition probabilities turns the adjacency matrix A (entries 1, topological entropy
// h_top = ln lambda_max(A)) into a (sub-)stochastic matrix. Two complementary quantities are computed from it.
//
// 1) Entropy under the flux measure (whole graph). The flux F_e through each directed edge section is the invariant
//    measure of the sequence of boundary crossings (the flow preserves the Liouville measure), so the stationary
//    weight of edge state e is w_e = F_e / sum F, with no eigenvector needed:
//       h_flux = - sum_e w_e sum_k P(k|e) ln P(k|e)      [nats per crossing]
//    (edge chain: one symbol of memory; vertex chain: P(k|j) flux-weighted over the edges into j). Per day: divided
//    by the flux-weighted mean time between crossings (Abramov). h_flux <= h_top; the gap is how strongly the
//    dynamics prefers some admissible routes. "terminal" = flux share that ends in an impact or stays put.
//
// 2) Escape from a domain (e.g. the lunar region). States: edges i->j with j in the domain. Leaving the domain, an
//    impact, or no new region all end the chain, so Q is sub-stochastic. With Q r = rho r, l Q = rho l:
//       escape rate  kappa = -ln rho  [per crossing, and per day]
//       entropy of the trapped trajectories (Doob h-transform): P~_ef = Q_ef r_f / (rho r_e), mu_e ~ l_e r_e,
//       h_trap = - sum mu_e P~ ln P~
//    Vertex removal: drop the states touching v; the rise of kappa says how much the trapped (long-lived) transport
//    in the domain depends on v. Entropies in nats, like h_top.
import { STAY, TU_DAYS, parryAt, vertexProbs, type LibEntry, type Mode, type ProbLibrary } from './flux';
import { ID, NAMES } from './symbols';

export type Domain = 'moon' | 'earth' | 'exterior' | 'all';
export const DOMAIN_LABEL: Record<Domain, string> = { moon: 'lunar region (M_*)', earth: 'Earth side (E_*)', exterior: 'exterior (X_*)', all: 'whole graph' };
const inDomain = (d: Domain, v: number) =>
  d === 'all' ? v !== ID.EC && v !== ID.MC
    : d === 'moon' ? v >= ID.ML && v <= ID.MR && v !== ID.MC
      : d === 'earth' ? v >= ID.ET && v <= ID.ER && v !== ID.EC
        : v >= ID.XL && v <= ID.XB;

const tauOf = (e: LibEntry) => (e.tCnt ? (e.tSum / e.tCnt) * TU_DAYS : NaN);
const H = (ps: number[]) => -ps.reduce((s, p) => (p > 0 ? s + p * Math.log(p) : s), 0);

// ---------------------------------------------------------------- 1) flux measure
export interface FluxResult { hEdge: number; hVertex: number; terminal: number; tauDays: number; hEdgePerDay: number }

function fluxStats(list: LibEntry[]): FluxResult {
  const F = list.reduce((s, e) => s + e.flux, 0);
  let hE = 0, term = 0, tau = 0, tw = 0;
  for (const e of list) {
    const w = e.flux / F, ps = Object.values(e.next).map((c) => c / e.n);
    hE += w * H(ps);
    term += w * Object.entries(e.next).filter(([k]) => +k === STAY || +k === ID.EC || +k === ID.MC).reduce((s, [, c]) => s + c / e.n, 0);
    const t = tauOf(e); if (Number.isFinite(t)) { tau += w * t; tw += w; }
  }
  const VP = vertexProbs(list), Fin = new Map<number, number>();
  for (const e of list) Fin.set(e.tgt, (Fin.get(e.tgt) ?? 0) + e.flux);
  let hV = 0;
  for (const [j, m] of VP) hV += (Fin.get(j)! / F) * H([...m.values()]);
  const tauDays = tw > 0.5 ? tau / tw : NaN;
  return { hEdge: hE, hVertex: hV, terminal: term, tauDays, hEdgePerDay: hE / tauDays };
}

// ---------------------------------------------------------------- 2) escape from a domain
export interface TrapResult { rho: number; kappa: number; h: number; tauDays: number; kappaPerDay: number; hPerDay: number; n: number }

interface Chain { touches: number[][]; Q: number[][]; tau: number[] }

function domainChain(list: LibEntry[], d: Domain): Chain {
  const st = list.filter((e) => inDomain(d, e.tgt));
  const idx = new Map(st.map((e, i) => [`${e.src},${e.tgt}`, i]));
  const n = st.length, Q = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  st.forEach((e, a) => {
    for (const [k, c] of Object.entries(e.next)) {
      const b = idx.get(`${e.tgt},${k}`);
      if (b !== undefined) Q[a][b] += c / e.n; // else: leaves the domain, impact, stay, or edge without data
    }
  });
  return { touches: st.map((e) => [e.src, e.tgt]), Q, tau: st.map(tauOf) };
}

function trap(c: Chain, keep?: boolean[]): TrapResult {
  const ids = c.Q.map((_, i) => i).filter((i) => !keep || keep[i]);
  const n = ids.length, nan = { rho: NaN, kappa: NaN, h: NaN, tauDays: NaN, kappaPerDay: NaN, hPerDay: NaN, n };
  if (!n) return nan;
  const Q = ids.map((a) => ids.map((b) => c.Q[a][b]));
  const power = (left: boolean) => {
    let x = new Array<number>(n).fill(1), lam = 0;
    for (let it = 0; it < 20000; it++) {
      const y = new Array<number>(n).fill(0);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { if (left) y[b] += x[a] * Q[a][b]; else y[a] += Q[a][b] * x[b]; }
      let m = 0;
      for (let a = 0; a < n; a++) { y[a] += x[a]; m = Math.max(m, y[a]); }
      if (!(m > 0)) return { x, lam: 0 };
      let dd = 0;
      for (let a = 0; a < n; a++) { y[a] /= m; dd = Math.max(dd, Math.abs(y[a] - x[a])); }
      x = y; lam = m - 1;
      if (dd < 1e-13) break;
    }
    return { x, lam };
  };
  const R = power(false), L = power(true), rho = R.lam;
  if (!(rho > 1e-12)) return { ...nan, rho: 0, kappa: Infinity };
  let Z = 0;
  const mu = R.x.map((r, a) => { const w = L.x[a] * r; Z += w; return w; });
  let h = 0, tau = 0, tw = 0;
  for (let a = 0; a < n; a++) {
    if (!(mu[a] > 0) || !(R.x[a] > 0)) continue;
    const m = mu[a] / Z;
    for (let b = 0; b < n; b++) { const p = (Q[a][b] * R.x[b]) / (rho * R.x[a]); if (p > 0) h -= m * p * Math.log(p); }
    const t = c.tau[ids[a]]; if (Number.isFinite(t)) { tau += m * t; tw += m; }
  }
  const tauDays = tw > 0.5 ? tau / tw : NaN, kappa = -Math.log(rho);
  return { rho, kappa, h, tauDays, kappaPerDay: kappa / tauDays, hPerDay: h / tauDays, n };
}

// ---------------------------------------------------------------- per C
export interface RemovalRow { v: number; name: string; kappa: number; h: number; dKappa: number; dH: number }
export interface AnalysisRow { mode: Mode; C: number; regime: number; hTop: number; flux: FluxResult; domain: Domain; trap: TrapResult; removal: RemovalRow[] }

export function analyseC(lib: ProbLibrary, C: number, mode: Mode, domain: Domain): AnalysisRow | null {
  const list = lib.entries.filter((e) => e.mode === mode && e.C === C);
  if (!list.length) return null;
  const parry = parryAt(C), ch = domainChain(list, domain), base = trap(ch);
  const verts = [...new Set(ch.touches.flat())].filter((v) => inDomain(domain, v)).sort((a, b) => a - b);
  const removal = verts.map((v) => {
    const r = trap(ch, ch.touches.map((t) => !t.includes(v)));
    return { v, name: NAMES[v], kappa: r.kappa, h: r.h, dKappa: r.kappa - base.kappa, dH: r.h - base.h };
  });
  return { mode, C, regime: parry.regime, hTop: parry.entropy, flux: fluxStats(list), domain, trap: base, removal };
}

export function analyseAll(lib: ProbLibrary, mode: Mode, domain: Domain): AnalysisRow[] {
  const Cs = [...new Set(lib.entries.filter((e) => e.mode === mode).map((e) => e.C))].sort((a, b) => b - a);
  return Cs.map((C) => analyseC(lib, C, mode, domain)).filter((r): r is AnalysisRow => !!r);
}

export function analysisCSVRows(rows: AnalysisRow[]) {
  return rows.map((r) => ({
    mode: r.mode, C: r.C, regime: r.regime, h_top_nats: r.hTop,
    h_flux_edge_nats_per_crossing: r.flux.hEdge, h_flux_vertex_nats_per_crossing: r.flux.hVertex,
    terminal_share: r.flux.terminal, crossing_days: r.flux.tauDays, h_flux_edge_nats_per_day: r.flux.hEdgePerDay,
    domain: r.domain, escape_per_crossing: r.trap.kappa, escape_per_day: r.trap.kappaPerDay,
    h_trapped_nats_per_crossing: r.trap.h, h_trapped_nats_per_day: r.trap.hPerDay, trapped_crossing_days: r.trap.tauDays,
    ...Object.fromEntries(r.removal.map((q) => [`dEscape_without_${q.name}`, q.dKappa])),
  }));
}
