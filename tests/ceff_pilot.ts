// C_eff pilot: does the lunar-eccentricity phase, through an effective Jacobi constant, predict how the
// ER3BP symbolic map differs from the CR3BP map at the same section?
//
// ER3BP, planar, pulsating coordinates, independent variable f (true anomaly):
//   rho'' + 2 J rho' = grad w,  w = Omega / (1 + e cos f),  2 Omega = twoU(x, y)
// Jacobi-like J = 2w - |rho'|^2 is not conserved. The instantaneous ZVC is the CR3BP ZVC of
//   C_eff(f) = J (1 + e cos f) = twoU - (1 + e cos f) |rho'|^2,
// and along any trajectory  dC_eff/df = e sin f |rho'|^2  (checked numerically below, test 0).
// The app's section state uses rho' = d rho / d(frame angle) and C_ref = twoU - |rho'|^2, so at the section
//   C_eff0 = C_ref - e cos f0 |rho'|^2.
//
// Predictor B1: CR3BP map at the same (psi1, psi2) with Jacobi constant C_eff0 instead of C_ref.
// Predictor B2: B1 plus the drift of C_eff over a characteristic lunar transit time Delta (one parameter), from
//   dC_eff/df = e sin f |rho'|^2 with |rho'|^2 frozen at its section value and f ~ f0 + tau:
//   C_B2 = C_eff0 + e |rho'|^2 [cos f0 - (sin(f0 + Delta) - sin f0) / Delta]   (mean over [f0, f0 + Delta])
// Control Bc: B1 with the sign of the shift reversed (C_ref + e cos f0 |rho'|^2). If the mechanism is real, Bc must do
//   worse than B0; if Bc ~ B1, the gain only reflects 'some perturbation of that size'.
// Baseline B0: CR3BP map at C_ref (what the app shows as the "unperturbed" map).
// Truth: ER3BP map at f0. Symbols are classified with the C_ref partition in all three, so only the dynamics differ.
//
// Tests
//   0  identity check dC_eff/df = e sin f |rho'|^2 along ER3BP trajectories
//   1  map agreement (Fig. 12 window, C_ref = 3.1666): A0 = agree(B0, ER3BP), A1 = agree(B1, ER3BP),
//      explained fraction R = (A1 - A0) / (1 - A0), per f0 and horizon (H4: section value vs horizon length)
//   2  gateway test (C_ref between C_L2 and C_L1, L2 closed in the CR3BP): escape fraction through L2 in ER3BP vs f0,
//      predicted fraction from B1, and, for every L2 neck crossing, whether the SECTION value C_eff0 was already
//      below C_L2 or the crossing needed the drift of C_eff along the path (C_eff < 2U <= C_L2 at any crossing of
//      x = x_L2 holds identically, so the open question is predictability from the section, not the gate itself)
//
// run:  npx tsx tests/ceff_pilot.ts [grid=40] [out=ceff_pilot.json]
import { writeFileSync } from 'node:fs';
import { propagate } from '../src/core/cr3bp';
import { makeDyn, ECC, TSTAR_S, SMA, GM_EM, type Dyn } from '../src/core/models';
import { sectionState, inward, defaultWindow } from '../src/core/section';
import { classWord, wordNames } from '../src/core/words';
import { C_L1, C_L2, X_L1, X_L2, twoU } from '../src/core/constants';
import { ID, isExterior } from '../src/core/symbols';

const NG = +(process.argv[2] ?? 40);
const OUT = process.argv[3] ?? 'ceff_pilot.json';
const D2R = Math.PI / 180;
const F0_DEG = [0, 45, 90, 135, 180, 225, 270, 315];
const DELTAS = [0.5, 1, 2, 3]; // [TU ~ rad of f]
const TU_DAYS = TSTAR_S / 86400;

// ---------------------------------------------------------------- ER3BP helpers (same constants as models.ts)
const pp = SMA * (1 - ECC * ECC), hh = Math.sqrt(GM_EM * pp);
const fdot = (f: number) => { const l = pp / (1 + ECC * Math.cos(f)); return hh / (l * l); }; // df/dt [rad/s]
/** C_eff of an ER3BP model state y = [rho, d rho/d tau, f] (tau = t / TSTAR) */
function ceffER(y: ArrayLike<number>): number {
  const f = y[6], s = 1 / (fdot(f) * TSTAR_S); // d tau / d f
  const v2 = (y[3] * s) ** 2 + (y[4] * s) ** 2 + (y[5] * s) ** 2; // |rho'|^2, ' = d/df
  return twoU(y[0], y[1], y[2]) - (1 + ECC * Math.cos(f)) * v2;
}
function rhoP2(y: ArrayLike<number>): number {
  const s = 1 / (fdot(y[6]) * TSTAR_S);
  return (y[3] * s) ** 2 + (y[4] * s) ** 2 + (y[5] * s) ** 2;
}

/** wrap an ER3BP Dyn so every accepted step is seen: records neck crossings at L1 / L2 and C_eff there */
interface Probe { l1: number[]; l2: number[]; ceffMin: number; series?: { f: number; c: number; v2: number }[] }
function probed(dyn: Dyn, probe: Probe, keepSeries = false): Dyn {
  let px = NaN, py = NaN;
  return {
    ...dyn,
    puls(t, y, o) {
      dyn.puls(t, y, o);
      const c = ceffER(y);
      if (c < probe.ceffMin) probe.ceffMin = c;
      if (keepSeries) probe.series!.push({ f: y[6], c, v2: rhoP2(y) });
      const x = o[0], yy = o[1];
      if (isFinite(px)) {
        if ((px - X_L2) * (x - X_L2) < 0 && Math.abs(yy) < 0.15) probe.l2.push(c);
        if ((px - X_L1) * (x - X_L1) < 0 && Math.abs(yy) < 0.15) probe.l1.push(c);
      }
      px = x; py = yy;
    },
  };
}

// ---------------------------------------------------------------- grid
function grid(C: number, win: { p1a: number; p1b: number; p2a: number; p2b: number }) {
  const pts: [number, number][] = [];
  for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) {
    const a = win.p1a + ((i + 0.5) / NG) * (win.p1b - win.p1a), b = win.p2a + ((j + 0.5) / NG) * (win.p2b - win.p2a);
    if (sectionState(a, b, C) && inward(a, b)) pts.push([a, b]);
  }
  return pts;
}
const fullWord = (r: { tokens: number[]; status: number }) => wordNames(r.tokens, true).join(' ') + (r.status === 1 || r.status === 2 ? '*' : '');
const escaped = (tok: number[]) => tok.some((id) => isExterior(id));

const results: any = { meta: { NG, ECC, C_L1, C_L2, F0_DEG, TU_DAYS, date: new Date().toISOString() } };

// ---------------------------------------------------------------- test 0: identity
{
  const C = 3.1666, s = sectionState(190, 30, C)!;
  const probe: Probe = { l1: [], l2: [], ceffMin: Infinity, series: [] };
  const dyn = probed(makeDyn({ kind: 'er3bp', f0: 60 * D2R }), probe, true);
  propagate(s, { tEnd: 6, C, dyn, hMax: 0.005 });
  const S = probe.series!;
  let maxErr = 0, span = 0;
  for (let k = 1; k < S.length; k++) {
    const df = S[k].f - S[k - 1].f;
    const pred = 0.5 * (ECC * Math.sin(S[k].f) * S[k].v2 + ECC * Math.sin(S[k - 1].f) * S[k - 1].v2) * df; // trapezoid
    maxErr = Math.max(maxErr, Math.abs(S[k].c - S[k - 1].c - pred));
  }
  const cs = S.map((p) => p.c); span = Math.max(...cs) - Math.min(...cs);
  results.test0 = { steps: S.length, ceffRange: span, maxStepResidual: maxErr };
  console.log(`test0  dC_eff/df identity: ${S.length} steps, C_eff range ${span.toFixed(4)}, max step residual ${maxErr.toExponential(2)}`);
}

// ---------------------------------------------------------------- test 1: Fig. 12 window
{
  const C = 3.1666, win = { p1a: 181, p1b: 204, p2a: 17, p2b: 52 };
  const pts = grid(C, win);
  const rows: any[] = [];
  for (const H of [5, 15]) { // ~22 d (< anomalistic month 27.55 d) and ~65 d
    const t0 = Date.now();
    const base = pts.map(([a, b]) => propagate(sectionState(a, b, C)!, { tEnd: H, C }));
    const baseCls = base.map((r) => classWord(r.tokens, r.status, true));
    const baseFull = base.map(fullWord);
    for (const fd of F0_DEG) {
      const f0 = fd * D2R, er = makeDyn({ kind: 'er3bp', f0 });
      let a0 = 0, a1 = 0, a0f = 0, a1f = 0, n = 0, dCsum = 0, ac = 0;
      const a2 = DELTAS.map(() => 0), a2f = DELTAS.map(() => 0);
      for (let k = 0; k < pts.length; k++) {
        const [a, b] = pts[k], s = sectionState(a, b, C)!;
        const v2 = s[3] ** 2 + s[4] ** 2, Ceff0 = C - ECC * Math.cos(f0) * v2;
        dCsum += Ceff0 - C;
        const rT = propagate(s, { tEnd: H, C, dyn: er });
        const sP = sectionState(a, b, Ceff0);
        if (!sP) continue;
        const rP = propagate(sP, { tEnd: H, C }); // CR3BP dynamics, C_ref partition
        const wT = classWord(rT.tokens, rT.status, true), wTf = fullWord(rT);
        n++;
        const sC = sectionState(a, b, 2 * C - Ceff0);
        if (sC) { const rC = propagate(sC, { tEnd: H, C }); if (classWord(rC.tokens, rC.status, true) === wT) ac++; }
        DELTAS.forEach((D, q) => {
          const Cb2 = Ceff0 + ECC * v2 * (Math.cos(f0) - (Math.sin(f0 + D) - Math.sin(f0)) / D);
          const s2 = sectionState(a, b, Cb2);
          if (!s2) return;
          const r2 = propagate(s2, { tEnd: H, C });
          if (classWord(r2.tokens, r2.status, true) === wT) a2[q]++;
          if (fullWord(r2) === wTf) a2f[q]++;
        });
        if (baseCls[k] === wT) a0++;
        if (classWord(rP.tokens, rP.status, true) === wT) a1++;
        if (baseFull[k] === wTf) a0f++;
        if (fullWord(rP) === wTf) a1f++;
      }
      const A0 = a0 / n, A1 = a1 / n, A0f = a0f / n, A1f = a1f / n;
      const R = A0 < 1 ? (A1 - A0) / (1 - A0) : NaN, Rf = A0f < 1 ? (A1f - A0f) / (1 - A0f) : NaN;
      const A2 = a2.map((x) => x / n), A2f = a2f.map((x) => x / n);
      const R2 = A2.map((x) => (A0 < 1 ? (x - A0) / (1 - A0) : NaN)), R2f = A2f.map((x) => (A0f < 1 ? (x - A0f) / (1 - A0f) : NaN));
      const Ac = ac / n, Rc = A0 < 1 ? (Ac - A0) / (1 - A0) : NaN;
      rows.push({ horizonTU: H, horizonDays: H * TU_DAYS, f0: fd, n, Ac, Rc, meanDC: dCsum / pts.length, A0, A1, R, A0full: A0f, A1full: A1f, Rfull: Rf, deltas: DELTAS, A2, R2, A2full: A2f, R2full: R2f });
      console.log(`test1  H=${(H * TU_DAYS).toFixed(0)}d f0=${String(fd).padStart(3)}  mean dC=${(dCsum / pts.length).toFixed(4)}  class: A0=${(100 * A0).toFixed(1)}% A1=${(100 * A1).toFixed(1)}% R=${R.toFixed(2)}  | full word: A0=${(100 * A0f).toFixed(1)}% A1=${(100 * A1f).toFixed(1)}% R=${Rf.toFixed(2)}  | control R=${Rc.toFixed(2)} | B2 class R(D=${DELTAS.join('/')}) = ${R2.map((x) => x.toFixed(2)).join('/')}`);
    }
    console.log(`       (${((Date.now() - t0) / 1000).toFixed(0)} s, ${pts.length} points)`);
  }
  results.test1 = { C, win, rows };
}

// ---------------------------------------------------------------- test 2: L2 gateway (closed in the CR3BP)
{
  const C = C_L2 + 0.004; // L1 open, L2 closed in the CR3BP (gap 0.004 < typical |C_eff - C_ref|)
  const win = defaultWindow(ID.ER, ID.ML, C);
  if (!win) { console.log('test2  no E_R -> M_L window at C =', C); }
  else {
    const pts = grid(C, win), H = 15, rows: any[] = [];
    const baseEsc = pts.filter(([a, b]) => escaped(propagate(sectionState(a, b, C)!, { tEnd: H, C }).tokens)).length / pts.length;
    console.log(`test2  C_ref=${C.toFixed(5)} (C_L2=${C_L2.toFixed(5)}, C_L1=${C_L1.toFixed(5)}), window psi1 ${win.p1a.toFixed(1)}-${win.p1b.toFixed(1)}, psi2 ${win.p2a.toFixed(1)}-${win.p2b.toFixed(1)}, ${pts.length} pts, CR3BP escape ${(100 * baseEsc).toFixed(1)}%`);
    for (const fd of F0_DEG) {
      const f0 = fd * D2R;
      let escT = 0, escP = 0, both = 0, l2cross = 0, l2below = 0, n = 0;
      const ceffAtL2: number[] = [];
      for (const [a, b] of pts) {
        const s = sectionState(a, b, C)!, v2 = s[3] ** 2 + s[4] ** 2, Ceff0 = C - ECC * Math.cos(f0) * v2;
        const probe: Probe = { l1: [], l2: [], ceffMin: Infinity };
        const rT = propagate(s, { tEnd: H, C, dyn: probed(makeDyn({ kind: 'er3bp', f0 }), probe) });
        const sP = sectionState(a, b, Ceff0);
        const eT = escaped(rT.tokens), eP = !!sP && escaped(propagate(sP, { tEnd: H, C }).tokens);
        n++; if (eT) escT++; if (eP) escP++; if (eT && eP) both++;
        for (const c of probe.l2) { l2cross++; if (Ceff0 < C_L2) l2below++; ceffAtL2.push(c - Ceff0); }
      }
      const r = { f0: fd, n, escER3BP: escT / n, escPred: escP / n, escBoth: both / n, l2Crossings: l2cross, l2SectionOpen: l2cross ? l2below / l2cross : NaN, driftAtL2Median: ceffAtL2.length ? ceffAtL2.sort((x, y) => x - y)[ceffAtL2.length >> 1] : NaN };
      rows.push(r);
      console.log(`test2  f0=${String(fd).padStart(3)}  escape ER3BP ${(100 * r.escER3BP).toFixed(1)}%  predicted ${(100 * r.escPred).toFixed(1)}%  both ${(100 * r.escBoth).toFixed(1)}%  | L2 crossings ${l2cross}, section C_eff0<C_L2 for ${(100 * r.l2SectionOpen).toFixed(1)}%, median drift ${r.driftAtL2Median.toFixed(4)}`);
    }
    results.test2 = { C, win, baseEsc, rows };
  }
}

writeFileSync(OUT, JSON.stringify(results, null, 1));
console.log('wrote', OUT);
