// Screen 3: perturbation analysis. The same section map is computed along one axis (model, epoch, phase angle,
// Jacobi constant C, out-of-plane angle psi3 or height z) and shown side by side with one color per class, a difference map against a reference
// panel, the share of the section that keeps its class, the area of the main classes, and a point inspector.
// Effective C: every panel is also matched against a ladder of maps of one model (CR3BP, or the reference panel's
// model, epoch and phases) at other Jacobi constants; the best-matching C is the panel's effective C, so the change
// of a map along the axis (e.g. a QHR4BP phase) can be read as a change of energy, and what remains is shown.
import { useEffect, useMemo, useRef, useState } from 'react';
import { runMap, displayIndex, type MapState, type PointResult, type RunHandle } from '../core/mapEngine';
import { propagate } from '../core/cr3bp';
import { sectionStateOn } from '../core/boundary';
import { pieceWindow, type Piece, type Window } from '../core/boundary';
import { TSTAR_DAYS } from '../core/constants';
import { buildModel, ovKey, epochInfo, MODEL_LABEL, type PhaseOverride, type EpochInfo } from '../core/modelSetup';
import { makeDyn, type ModelKind, type ModelParams } from '../core/models';
import { sectionOpts, type Slice } from '../core/icmap';
import { classWord, dotWord } from '../core/words';
import { buildLegend, hatchCells, swatchBg, type Legend } from './palette';
import { graphAt, NAMES } from '../core/symbols';
import { regimeIndex } from '../core/constants';
import { Sym, ColorBar, type Color } from './widgets';
import { RegionView, FULL_VIEW } from './RegionView';
import { ExportDialog } from './ExportDialog';
import { mapFigure, trajFigure, type FigStyle } from './figure';
import { panelOf, legendItems, countsOf, resultsOf, figureMeta, resolutionOf, windowOf, refBlock } from './figData';
import { refTrajectory } from '../core/record';
import { tdbToIso } from '../core/mission';
import { phaseText } from './ModelPanel';
import type { Pick } from './MapScreen';

type Axis = 'model' | 'epoch' | 'phase' | 'C' | 'psi3' | 'z';
type Angle = 'f0' | 'th1' | 'th2' | 'th3';
const ANGLES: Record<ModelKind, Angle[]> = { cr3bp: [], er3bp: ['f0'], hr4bp: ['th2'], qhr4bp_ecc: ['th1', 'th2'], qhr4bp_inc: ['th3', 'th2'], hfem: [] };
const ANGLE_LABEL: Record<Angle, string> = { f0: 'f₀', th1: 'θ₁', th2: 'θ₂', th3: 'θ₃' };
const KINDS: ModelKind[] = ['cr3bp', 'er3bp', 'hr4bp', 'qhr4bp_ecc', 'qhr4bp_inc', 'hfem'];
const SHORT: Record<ModelKind, string> = { cr3bp: 'CR3BP', er3bp: 'ER3BP', hr4bp: 'HR4BP', qhr4bp_ecc: 'QHR4BP-e', qhr4bp_inc: 'QHR4BP-i', hfem: 'HFEM' };
// eight panels by default (two rows of four); the epochs span about one lunar month
const DEFAULTS: Record<Exclude<Axis, 'model'>, string> = { epoch: '0, 3.5, 7, 10.5, 14, 17.5, 21, 24.5', phase: '0, 45, 90, 135, 180, 225, 270, 315', C: '-0.03, -0.02, -0.01, -0.005, 0, 0.005, 0.01, 0.02', psi3: '-15, -10, -5, -2, 0, 2, 5, 10', z: '-0.03, -0.02, -0.01, -0.005, 0, 0.005, 0.01, 0.02' };
const RES = { quick: { base: 12, levels: 3, label: '97 × 97' }, standard: { base: 12, levels: 4, label: '193 × 193' } } as const;
type View = 'maps' | 'diff' | 'resid';
type Ladder = 'cr3bp' | 'ref';
const CEFF_DEFAULT = '-0.02, -0.015, -0.01, -0.0075, -0.005, -0.0025, 0, 0.0025, 0.005, 0.0075, 0.01, 0.015, 0.02';
const keep = { axis: 'model' as Axis, kinds: [...KINDS], vals: { ...DEFAULTS }, kind: null as ModelKind | null, angle: 'th1' as Angle, res: 'quick' as keyof typeof RES, view: 'maps' as View, ref: -1, autorun: false,
  ceff: { on: false, ladder: 'cr3bp' as Ladder, vals: CEFF_DEFAULT } };
/** restore the panel setup saved with a figure; autorun computes it on opening (from the restored cache) */
export function setCompareKeep(k: Partial<typeof keep>) {
  Object.assign(keep, k, { vals: { ...DEFAULTS, ...(k.vals ?? {}) }, ceff: { ...keep.ceff, ...(k.ceff ?? {}) } });
}

interface Props {
  C: number; user: number[]; userB: number[]; piece: Piece; win: Window | null; slice: Slice; horizonDays: number;
  retKm: number; coarse: boolean; anySrc: boolean; srcAlias?: string;
  modelKind: ModelKind; jd: number; ov?: PhaseOverride | null;
  pick: Pick | null;
  color: Color; setColor: (c: Color) => void; setCoarse: (b: boolean) => void;
  /** apply a point (and optionally the panel's model, epoch and slice) to the other screens */
  onApply: (p: Pick, panel?: { kind: ModelKind; jd: number; slice: Slice; ov: PhaseOverride | null; C: number }) => void;
  design?: () => object;
}
interface Panel { label: string; kind: ModelKind; jd: number; slice: Slice; C: number; value: number | string; angle?: { name: Angle; deg: number } }
/** the phase override a panel runs with: the screen's hand-set phases, plus the panel's own angle on the phase axis */
function panelOv(pn: Panel, ov: PhaseOverride | null | undefined, E: EpochInfo | null): PhaseOverride | null {
  if (pn.kind === 'hfem' || pn.kind === 'cr3bp') return null;
  if (!pn.angle) return ov ?? null;
  const r = (pn.angle.deg * Math.PI) / 180, base: PhaseOverride = { ...(ov ?? {}) };
  const ecc = ov?.ecc ?? E?.ecc ?? [0, 0], inc = ov?.inc ?? E?.inc ?? [0, 0];
  switch (pn.angle.name) {
    case 'f0': return { ...base, f0: r };
    case 'th1': return { ...base, ecc: [r, ecc[1]] };
    case 'th3': return { ...base, inc: [r, inc[1]] };
    case 'th2': return pn.kind === 'hr4bp' ? { ...base, hrPhase: pn.angle.deg / 360 } : pn.kind === 'qhr4bp_ecc' ? { ...base, ecc: [ecc[0], r] } : { ...base, inc: [inc[0], r] };
  }
}
const NOT_TRAJ = new Set(['forbidden', 'outgoing']); // cells without a trajectory into the target
/** agreement of two maps in % over the cells where at least one of them has a trajectory into the target:
 *  a cell agrees when both have the same class (a cell accessible in one map and forbidden in the other disagrees) */
function agreement(a: (string | null)[] | null, b: (string | null)[] | null) {
  if (!a || !b || a.length !== b.length) return null;
  let s = 0, t = 0;
  for (let q = 0; q < a.length; q++) {
    const x = a[q], y = b[q]; if (x === null || y === null) continue;
    const tx = !NOT_TRAJ.has(x), ty = !NOT_TRAJ.has(y);
    if (!tx && !ty) continue;
    t++; if (tx && ty && x === y) s++;
  }
  return t ? (100 * s) / t : null;
}
/** the maximum of a sampled curve, refined by a parabola through its neighbors */
function peak(xs: number[], ys: (number | null)[]) {
  let m = -1;
  ys.forEach((y, q) => { if (y != null && (m < 0 || y > ys[m]!)) m = q; });
  if (m < 0) return null;
  const edge = m === 0 || m === xs.length - 1;
  let x = xs[m], y = ys[m]!;
  if (!edge && ys[m - 1] != null && ys[m + 1] != null) {
    const [x0, x1, x2] = [xs[m - 1], xs[m], xs[m + 1]], [y0, y1, y2] = [ys[m - 1]!, ys[m]!, ys[m + 1]!];
    const d = (x0 - x1) * (x0 - x2) * (x1 - x2);
    const A = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d, B = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    if (A < 0) { const xv = -B / (2 * A); if (xv > x0 && xv < x2) { x = xv; y = Math.min(100, A * xv * xv + B * xv + (y0 - A * x0 * x0 - B * x0)); } }
  }
  return { m, x, y, edge };
}
const isoDay = (jd: number) => new Date((jd - 2440587.5) * 86400000).toISOString().slice(0, 16).replace('T', ' ');

export function CompareScreen({ C, user, userB, piece, win, slice, horizonDays, retKm, coarse, anySrc, srcAlias, modelKind, jd, ov, pick, color, setColor, setCoarse, onApply, design }: Props) {
  const mode = color.by === 'match' ? 'match' as const : 'classes' as const, scheme = color.by === 'ending' ? 'ending' as const : 'distinct' as const;
  const [axis, setAxisS] = useState<Axis>(keep.axis);
  const [kinds, setKinds] = useState<ModelKind[]>(keep.kinds);
  const [vals, setVals] = useState(keep.vals);
  const [kind, setKind] = useState<ModelKind>(keep.kind ?? (modelKind === 'cr3bp' ? 'hfem' : modelKind));
  const [angle, setAngle] = useState<Angle>(keep.angle);
  // the phase axis needs a model with hand-settable phases
  const pkind: ModelKind = ANGLES[kind].length ? kind : 'qhr4bp_ecc';
  const pangle: Angle = ANGLES[pkind].includes(angle) ? angle : ANGLES[pkind][0];
  const [res, setRes] = useState(keep.res);
  const [view, setView] = useState<View>(keep.view);
  const [ceff, setCeff] = useState(keep.ceff);
  const [refIdx, setRefIdx] = useState(keep.ref);
  const setAxis = (a: Axis) => { setAxisS(a); setRefIdx(-1); };
  useEffect(() => { Object.assign(keep, { axis, kinds, vals, kind, angle, res, view, ref: refIdx, ceff }); }, [axis, kinds, vals, kind, angle, res, view, refIdx, ceff]);
  const W = win ?? pieceWindow(piece);

  // the panels along the chosen axis
  const panels = useMemo<Panel[]>(() => {
    if (axis === 'model') return kinds.map((k) => ({ label: SHORT[k], kind: k, jd, slice, C, value: SHORT[k] }));
    const xs = vals[axis].split(/[,\s]+/).filter(Boolean).map(Number).filter((v) => Number.isFinite(v)).slice(0, 12);
    if (axis === 'epoch') return xs.map((d) => ({ label: `${d >= 0 ? '+' : ''}${d} d`, kind, jd: jd + d, slice, C, value: d }));
    if (axis === 'phase') return xs.map((v) => ({ label: `${ANGLE_LABEL[pangle]} = ${v}°`, kind: pkind, jd, slice, C, value: v, angle: { name: pangle, deg: v } }));
    // Jacobi constant: offsets from the C of the word screen (the reference is the offset 0)
    if (axis === 'C') return xs.map((d) => { const c = +(C + d).toFixed(6); return { label: `C = ${c.toFixed(4)}`, kind, jd, slice, C: c, value: d }; });
    if (axis === 'psi3') return xs.map((v) => ({ label: `ψ₃ = ${v}°`, kind, jd, slice: { ...slice, psi3: v }, C, value: v }));
    return xs.map((v) => ({ label: `z = ${v}`, kind, jd, slice: { ...slice, z: v }, C, value: v }));
  }, [axis, kinds, vals, kind, pkind, pangle, jd, slice, C]);
  // the word may not be admissible at a panel's C (a neck closes or a region splits)
  const wordOk = (c: number) => {
    const g = graphAt(regimeIndex(c)), w = [...[...userB].reverse(), ...user.slice(1)];
    for (let q = anySrc ? 2 : 1; q < w.length; q++) if (!g.adj.get(w[q - 1])?.has(w[q])) return `${NAMES[w[q - 1]]} ${NAMES[w[q]]} is not admissible here`;
    return '';
  };
  // reference: CR3BP for models, the value 0 for the other axes, else the first panel
  const refAuto = Math.max(0, panels.findIndex((p) => p.value === 0 || p.value === 'CR3BP'));
  const ref = refIdx >= 0 && refIdx < panels.length ? refIdx : refAuto;
  // effective-C ladder: one model at the reference panel's C + dC (not on the C axis, where C is the axis itself)
  const ceffOn = ceff.on && axis !== 'C' && panels.length > 0;
  const ladder = useMemo<Panel[]>(() => {
    if (!ceffOn) return [];
    const rp = panels[ref] ?? panels[0];
    const ds = [...new Set(ceff.vals.split(/[,\s]+/).filter(Boolean).map(Number).filter((v) => Number.isFinite(v) && Math.abs(v) < 0.5))].sort((a, b) => a - b).slice(0, 41);
    return ds.map((d) => {
      const c = +(rp.C + d).toFixed(6), base = { label: `ΔC = ${d >= 0 ? '+' : ''}${d}`, C: c, value: d };
      return ceff.ladder === 'cr3bp' ? { ...base, kind: 'cr3bp' as ModelKind, jd: rp.jd, slice: rp.slice } : { ...base, kind: rp.kind, jd: rp.jd, slice: rp.slice, angle: rp.angle };
    });
  }, [ceffOn, ceff.vals, ceff.ladder, panels, ref]);
  const ladderName = ceff.ladder === 'cr3bp' ? 'CR3BP' : `${panels[ref]?.label ?? 'reference'}${axis === 'model' ? '' : ` (${SHORT[panels[ref]?.kind ?? kind]})`}`;

  // compute the panels one after the other (the worker pool holds one model at a time)
  const [states, setStates] = useState<(MapState | null)[]>([]);
  const [errs, setErrs] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);
  const runId = useRef(0);
  const cur = useRef<RunHandle | null>(null);
  const runKey = JSON.stringify([panels.map((p) => [p.kind, p.jd, p.slice, p.angle, p.C]), ladder.map((p) => [p.kind, p.jd, p.slice, p.angle, p.C]), user, userB, piece.shape.id, piece.s0, piece.s1, piece.sign, W, horizonDays, retKm, anySrc, res, ovKey(ov)]);
  const [ranKey, setRanKey] = useState('');
  const paramsRef = useRef<(ModelParams | null)[]>([]);
  const [lstates, setLstates] = useState<(MapState | null)[]>([]);
  const compute = async () => {
    const id = ++runId.current;
    cur.current?.cancel();
    setStates(panels.map(() => null)); setLstates(ladder.map(() => null)); setErrs({}); setRanKey(runKey); paramsRef.current = panels.map(() => null);
    const out: (MapState | null)[] = panels.map(() => null), lout: (MapState | null)[] = ladder.map(() => null);
    const all = [...panels.map((pn, k) => ({ pn, k, lad: false })), ...ladder.map((pn, k) => ({ pn, k, lad: true }))];
    for (const { pn, k, lad } of all) {
      if (id !== runId.current) return;
      const tag = lad ? `ladder map ${k + 1} of ${ladder.length} (${ceff.ladder === 'cr3bp' ? 'CR3BP' : SHORT[pn.kind]}, ${pn.label})` : `panel ${k + 1} of ${panels.length} (${pn.label})`;
      setMsg(`${tag}: loading the model…`);
      try {
        const pov = panelOv(pn, ov, pn.angle ? await epochInfo(pn.jd) : null);
        const params = await buildModel(pn.kind, pn.jd, horizonDays, pov);
        const dyn = makeDyn(params); if (!lad) paramsRef.current[k] = params;
        const mkey = pn.kind === 'cr3bp' ? 'cr3bp' : `${pn.kind}@${pn.jd.toFixed(5)}@h${horizonDays}${ovKey(pov)}`;
        const h = runMap({
          C: pn.C, tEnd: horizonDays / TSTAR_DAYS, user, userB, piece, anySrc, retKm, axes: 'spsi', fixed: { s: 0, psi2: 0 },
          sopt: sectionOpts(pn.kind, dyn, pn.slice), win: W, base: RES[res].base, levels: RES[res].levels, model: params, modelKey: mkey,
        }, (s, m) => {
          if (id !== runId.current) return;
          if (lad) { lout[k] = s; setLstates([...lout]); } else { out[k] = s; setStates([...out]); }
          setTick((t) => t + 1); setMsg(`${tag}: ${m}`);
        });
        cur.current = h;
        await h.promise;
      } catch (e) {
        const t = String((e as Error)?.message ?? e);
        if (lad) setMsg(`${tag}: ${t}`); else setErrs((x) => ({ ...x, [k]: t }));
      }
    }
    if (id === runId.current) setMsg(`done: ${panels.length} panels${ladder.length ? ` and ${ladder.length} ladder maps` : ''}`);
  };
  useEffect(() => () => { runId.current++; cur.current?.cancel(); }, []);
  useEffect(() => { if (keep.autorun) { keep.autorun = false; compute(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stale = ranKey !== '' && ranKey !== runKey;

  // one legend for all panels, so a class has the same color everywhere
  const legend = useMemo<Legend | null>(() => {
    const counts = new Map<PointResult, number>();
    for (const st of states) if (st) for (let j = 0; j < st.n1; j++) for (let i = 0; i < st.n1; i++) {
      const k = displayIndex(st, i, j); if (k < 0) continue;
      const r = st.res.get(k); if (r) counts.set(r, (counts.get(r) ?? 0) + 1);
    }
    if (!counts.size) return null;
    return buildLegend([...counts.keys()], counts, mode, coarse, user, userB, { maxClasses: color.max, depth: color.depth, highlight: null, scheme, anySrc, srcAlias });
  }, [states, tick, coarse, anySrc, srcAlias, mode, scheme, color.max, color.depth]); // eslint-disable-line react-hooks/exhaustive-deps

  // per-cell class keys, the share that keeps the reference class, and class areas
  const stats = useMemo(() => {
    if (!legend) return null;
    const keysOf = (st: MapState | null) => {
      if (!st) return null;
      const n = st.n1, a = new Array<string | null>(n * n).fill(null);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined; if (r) a[j * n + i] = legend.keyOf(r); }
      return a;
    };
    const keys = states.map(keysOf);
    const R = keys[ref];
    const same = keys.map((a) => {
      if (!a || !R || a.length !== R.length) return null;
      let s = 0, t = 0;
      for (let q = 0; q < a.length; q++) if (a[q] !== null && R[q] !== null && !NOT_TRAJ.has(a[q]!) && !NOT_TRAJ.has(R[q]!)) { t++; if (a[q] === R[q]) s++; }
      return t ? (100 * s) / t : null;
    });
    // the classes of the reference panel by area, then their area in every panel
    const area = keys.map((a) => { const m = new Map<string, number>(); if (a) { let t = 0; for (const k of a) if (k && !NOT_TRAJ.has(k)) { m.set(k, (m.get(k) ?? 0) + 1); t++; } for (const [k, v] of m) m.set(k, (100 * v) / Math.max(1, t)); } return m; });
    const top = R ? [...area[ref].entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k]) => k) : [];
    // effective C: agreement of every panel with every ladder map, its maximum and the agreement at dC = 0
    const lkeys = ladder.map((_, m) => keysOf(lstates[m] ?? null));
    const xs = ladder.map((l) => Number(l.value));
    const curves = keys.map((a) => lkeys.map((b) => agreement(a, b)));
    const m0 = xs.indexOf(0);
    const best = curves.map((cv) => (cv.some((v) => v != null) ? peak(xs, cv) : null));
    const ce = { xs, curves, best, at0: curves.map((cv) => (m0 >= 0 ? cv[m0] : null)), lkeys, complete: ladder.length > 0 && lkeys.every(Boolean) };
    return { keys, same, area, top, ce };
  }, [legend, states, lstates, ladder, ref, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  /** the keys a panel's difference view compares with: the reference panel, or (residual view) its best ladder map */
  const cmpKeys = (k: number) => {
    if (!stats) return null;
    if (view === 'resid') { const b = stats.ce.best[k]; return b ? stats.ce.lkeys[b.m] : null; }
    return k === ref ? null : stats.keys[ref];
  };

  // point inspector
  const [probe, setProbe] = useState<{ u: number; v: number; k: number } | null>(null);
  const [applied, setApplied] = useState('');
  const probeRows = useMemo(() => {
    if (!probe) return [];
    return states.map((st) => {
      if (!st) return null;
      const n = st.n1, w = st.p.win;
      const i = Math.round(((probe.u - w.p1a) / (w.p1b - w.p1a)) * (n - 1)), j = Math.round(((probe.v - w.p2a) / (w.p2b - w.p2a)) * (n - 1));
      if (i < 0 || j < 0 || i >= n || j >= n) return null;
      const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined;
      if (!r) return null;
      return r.kind === 'traj' ? { word: dotWord(classWord(Array.from(r.tokens!), r.status!, coarse), 1), rgb: legend?.colorOf(r) } : { word: r.kind, rgb: legend?.colorOf(r) };
    });
  }, [probe, states, coarse, legend, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const S = 230; // panel size [px]
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  useEffect(() => {
    panels.forEach((_, k) => {
      const c = canvases.current[k]; if (!c) return;
      const dpr = window.devicePixelRatio || 1; c.width = S * dpr; c.height = S * dpr;
      const g = c.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = '#eef0f3'; g.fillRect(0, 0, S, S);
      const st = states[k];
      if (st && legend) {
        const n = st.n1, img = new ImageData(n, n), K = stats?.keys[k], R = cmpKeys(k);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const q = displayIndex(st, i, j), r = q >= 0 ? st.res.get(q) : undefined, o = ((n - 1 - j) * n + i) * 4;
          let col = r ? legend.colorOf(r) : [235, 235, 235];
          if (view !== 'maps' && K && R) {
            const a = K[j * n + i], b = R[j * n + i];
            col = a === null || b === null ? [235, 235, 235] : a === 'forbidden' ? [255, 255, 255] : a === b ? [214, 219, 226] : [220, 38, 38];
          }
          img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
        }
        const off = new OffscreenCanvas(n, n); off.getContext('2d')!.putImageData(img, 0, 0);
        g.imageSmoothingEnabled = false; g.drawImage(off, 0, 0, S, S);
        if (view === 'maps') hatchCells(g, n, (i, j) => { const q = displayIndex(st, i, j); return q >= 0 && st.res.get(q)?.kind === 'outgoing'; }, 0, 0, S, S);
      }
      const mk = probe ?? (pick ? { u: pick.psi1, v: pick.psi2 } : null);
      if (mk) {
        const x = ((mk.u - W.p1a) / (W.p1b - W.p1a)) * S, y = S - ((mk.v - W.p2a) / (W.p2b - W.p2a)) * S;
        g.fillStyle = probe ? '#f59e0b' : '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.stroke();
      }
      g.strokeStyle = k === ref ? '#0f172a' : '#94a3b8'; g.lineWidth = k === ref ? 3 : 1; g.strokeRect(0.5, 0.5, S - 1, S - 1);
    });
  });
  const clickPanel = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = (e.target as HTMLCanvasElement).getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    const k = canvases.current.indexOf(e.target as HTMLCanvasElement);
    setProbe({ u: W.p1a + fx * (W.p1b - W.p1a), v: W.p2a + (1 - fy) * (W.p2b - W.p2a), k: Math.max(0, k) });
  };
  // the trajectories of the probed point in every panel (forward over the horizon), drawn together
  const PCOL = ['#111827', '#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#be185d', '#65a30d', '#4f46e5', '#b45309', '#0f766e'];
  const trajs = useMemo(() => {
    if (!probe) return null;
    return panels.map((pn, k) => {
      const params = paramsRef.current[k]; if (!params) return null;
      const dyn = makeDyn(params);
      const s0 = sectionStateOn(piece, probe.u, probe.v, pn.C, sectionOpts(pn.kind, dyn, pn.slice));
      if (!s0) return null;
      const r = propagate(s0, { tEnd: horizonDays / TSTAR_DAYS, C: pn.C, dyn, record: true, hMax: 0.01, retKm });
      return { x: r.P!.map((q) => q[0]), y: r.P!.map((q) => q[1]), color: PCOL[k % PCOL.length], days: r.tEnd * TSTAR_DAYS, status: r.status };
    });
  }, [probe, panels, piece, C, horizonDays, retKm, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // phase angles of every panel's model at its epoch (hand-set phases win for the non-ephemeris models)
  const [phases, setPhases] = useState<Record<string, EpochInfo>>({});
  useEffect(() => {
    let live = true;
    const need = [...new Set(panels.map((p) => p.jd))].filter((j) => !phases[j.toFixed(6)]);
    Promise.all(need.map((j) => epochInfo(j).then((E) => [j, E] as const).catch(() => null))).then((rs) => {
      if (!live) return;
      const add: Record<string, EpochInfo> = {};
      for (const r of rs) if (r) add[r[0].toFixed(6)] = r[1];
      if (Object.keys(add).length) setPhases((x) => ({ ...x, ...add }));
    });
    return () => { live = false; };
  }, [panels]); // eslint-disable-line react-hooks/exhaustive-deps
  const phaseOf = (pn: Panel) => {
    if (pn.kind === 'cr3bp') return 'autonomous';
    const E = phases[pn.jd.toFixed(6)]; if (!E) return '';
    const pov = panelOv(pn, ov, E);
    const Ee = pov ? { ...E, ...pov } : E;
    return phaseText(pn.kind, Ee as EpochInfo).replace(/theta(\d)/g, 'θ$1') + (ov && pn.kind !== 'hfem' && !pn.angle ? ' (set by hand)' : '');
  };

  // exports
  const csv = () => {
    if (!stats) return;
    const ce = ceffOn ? stats.ce : null, C0 = panels[ref]?.C ?? C;
    const rows = [['panel', 'model', 'epoch_TDB', 'C', 'z', 'psi3_deg', 'same_class_as_reference_pct', ...stats.top.map((k) => `area_pct: ${k}`),
      ...(ce ? [`C_eff (${ladderName})`, 'dC_eff', 'agreement_at_C_eff_pct', 'agreement_at_dC0_pct', 'C_eff_at_ladder_end', ...ce.xs.map((x) => `agreement_pct at dC ${x}`)] : [])]];
    panels.forEach((p, k) => {
      const b = ce?.best[k];
      rows.push([p.label, p.kind, isoDay(p.jd), p.C.toFixed(6), String(p.slice.z), String(p.slice.psi3), stats.same[k] === null ? '' : stats.same[k]!.toFixed(2), ...stats.top.map((t) => (stats.area[k].get(t) ?? 0).toFixed(2)),
        ...(ce ? [b ? (C0 + b.x).toFixed(6) : '', b ? b.x.toFixed(6) : '', b ? b.y.toFixed(2) : '', ce.at0[k] != null ? ce.at0[k]!.toFixed(2) : '', b ? String(b.edge) : '', ...ce.curves[k].map((v) => (v == null ? '' : v.toFixed(2)))] : [])]);
    });
    const blob = new Blob([rows.map((r) => r.map((c) => (/[",]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `perturbation_${axis}_C${C.toFixed(4)}.csv`; a.click();
  };
  const png = () => {
    const cols = Math.min(4, panels.length), rows = Math.ceil(panels.length / cols), P = 2 * S, pad = 60, top = 70;
    const lw = 520, Wd = cols * (P + pad) + pad + lw, Hd = top + rows * (P + pad + 30) + pad;
    const c = document.createElement('canvas'); c.width = Wd; c.height = Math.max(Hd, 900);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#0f172a'; g.font = 'bold 28px system-ui'; g.fillText(`Symbolic maps by ${axis === 'model' ? 'model' : axis === 'epoch' ? `epoch (${SHORT[kind]})` : axis === 'psi3' ? 'ψ₃' : axis === 'C' ? `Jacobi constant (${SHORT[kind]})` : 'z'}${axis === 'C' ? '' : ` · C = ${C.toFixed(4)}`}`, pad, 44);
    panels.forEach((pn, k) => {
      const cv = canvases.current[k]; if (!cv) return;
      const x = pad + (k % cols) * (P + pad), y = top + Math.floor(k / cols) * (P + pad + 30) + 34;
      g.font = 'bold 22px system-ui'; g.fillStyle = '#0f172a';
      g.fillText(`${pn.label}${stats?.same[k] != null && k !== ref ? `  ·  ${stats.same[k]!.toFixed(1)} % same` : k === ref ? '  ·  reference' : ''}`, x, y - 10);
      g.drawImage(cv, x, y, P, P);
    });
    if (legend) {
      let y = top + 30; const x = cols * (P + pad) + pad;
      g.font = 'bold 22px system-ui'; g.fillText(view === 'diff' ? 'Difference to the reference' : view === 'resid' ? 'Difference to the C_eff map' : 'Classes', x, y); y += 16;
      const items = view !== 'maps' ? [{ label: 'same class', rgb: [214, 219, 226] }, { label: 'different class', rgb: [220, 38, 38] }] : legend.entries.filter((e) => !e.sub).slice(0, 18);
      g.font = '17px system-ui';
      for (const e of items) { y += 30; g.fillStyle = `rgb(${e.rgb.join(',')})`; g.fillRect(x, y - 18, 26, 22); g.strokeStyle = '#555'; g.strokeRect(x, y - 18, 26, 22); g.fillStyle = '#0f172a'; g.fillText(e.label.replace(/_/g, ''), x + 36, y); }
    }
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `perturbation_${axis}_C${C.toFixed(4)}.png`; a.click();
  };

  // ---------------------------------------------------------------- publication figures
  const [exp, setExp] = useState<null | 'grid' | 'traj'>(null);
  const diffColor = (k: number) => (i: number, j: number) => {
    const st = states[k], K = stats?.keys[k], R = cmpKeys(k);
    if (view === 'maps' || !st || !K || !R) return null;
    const a = K[j * st.n1 + i], b = R[j * st.n1 + i];
    return a === null || b === null ? [235, 235, 235] : a === 'forbidden' ? [255, 255, 255] : a === 'outgoing' ? null : a === b ? [214, 219, 226] : [220, 38, 38];
  };
  const figGrid = (st: FigStyle) => {
    if (!legend || !states.some(Boolean)) return null;
    const lgF = st.allClasses && mode === 'classes' && view === 'maps' ? (() => { const c = countsOf(states.filter(Boolean) as MapState[]); return buildLegend([...c.keys()], c, mode, coarse, user, userB, { maxClasses: 1e6, depth: color.depth, highlight: null, scheme, anySrc, srcAlias }); })() : legend;
    const ttl = (pn: Panel, k: number) => {
      if (view === 'resid') { const b = stats?.ce.best[k]; return b ? `${pn.label} · ΔC_eff ${b.x >= 0 ? '+' : ''}${b.x.toFixed(4)}, ${b.y.toFixed(0)} %` : pn.label; }
      return `${pn.label}${k === ref ? ' (reference)' : stats?.same[k] != null ? ` · ${stats.same[k]!.toFixed(0)} % same` : ''}`;
    };
    const ps = panels.map((pn, k) => (states[k] ? panelOf(states[k]!, lgF, { title: ttl(pn, k), pick: pick ? { u: pick.psi1, v: pick.psi2 } : null }, diffColor(k)) : null)).filter(Boolean) as ReturnType<typeof panelOf>[];
    const items = view !== 'maps' ? [{ label: view === 'resid' ? 'same class as the best-matching ladder map' : 'same class as the reference', rgb: [214, 219, 226] }, { label: 'different class', rgb: [220, 38, 38] }, { label: 'forbidden at this C', rgb: [255, 255, 255] }] : legendItems(lgF, { max: st.legendMax, order: st.legendOrder });
    return mapFigure(ps, items, st, piece.shape.label, 'ψ₂ [deg]', st.widthMm < 120 ? 2 : 4);
  };
  const figTraj = (st: FigStyle) => {
    if (!trajs) return null;
    const ex = panels.map((pn, k) => (trajs[k] ? { x: trajs[k]!.x, y: trajs[k]!.y, color: trajs[k]!.color, label: pn.label } : null)).filter(Boolean) as { x: number[]; y: number[]; color: string; label: string }[];
    if (!ex.length) return null;
    return trajFigure({ C, x: ex[0].x, y: ex[0].y, start: 0, extra: ex, section: piece }, st, NAMES);
  };
  const panelInfo = () => panels.map((pn, k) => ({ label: pn.label, model: pn.kind, epoch_tdb: pn.kind === 'cr3bp' ? null : tdbToIso(pn.jd), epoch_jd_tdb: pn.jd, C: pn.C, z: pn.slice.z, psi3_deg: pn.slice.psi3, ic_mapping: pn.slice.mapping, phase_override: panelOv(pn, ov, phases[pn.jd.toFixed(6)] ?? null), phases: phaseOf(pn) || null, same_class_pct: stats?.same[k] ?? null, reference: k === ref }));
  const figRecord = async (fk: 'grid' | 'traj', o: { results: boolean; refs: boolean; file: string; format: string; style: object; dpi: number }) => {
    const st0 = states.find(Boolean)!;
    const pt = probe ? { u: probe.u, v: probe.v } : pick ? { u: pick.psi1, v: pick.psi2 } : null;
    const refs: object[] = [];
    if (o.refs && pt) panels.forEach((pn, k) => {
      const params = paramsRef.current[k]; if (!params) return;
      const dyn = makeDyn(params), s0 = sectionStateOn(piece, pt.u, pt.v, pn.C, sectionOpts(pn.kind, dyn, pn.slice));
      if (s0) refs.push(refTrajectory(dyn, s0, pn.C, horizonDays / TSTAR_DAYS, retKm, pn.label, { model: pn.kind, epoch_jd_tdb: pn.jd, s_or_psi1: pt.u, psi2_deg: pt.v, z: pn.slice.z, psi3_deg: pn.slice.psi3, horizon_days: horizonDays }));
    });
    return {
      ...(design?.() ?? {}), purpose: 'figure', screen: 'cmp',
      figure: figureMeta(fk === 'grid' ? 'perturbation panels' : 'trajectories of one point in every panel', o, {
        axis, C_ref: C, panels: panelInfo(), point: pt, window: st0 ? windowOf(st0) : null, resolution: st0 ? resolutionOf(st0) : null,
        horizon_days: horizonDays, view, joined_section: anySrc, color: { by: color.by, classes: color.max, depth: color.depth, symbols: coarse ? 'coarse' : 'fine' },
      }),
      compare: { axis, kinds, vals, kind, angle, res, view, ref: refIdx, ceff },
      effective_C: ceffOn && stats ? { ladder_model: ladderName, C_base: panels[ref]?.C ?? C, dC: stats.ce.xs, metric: 'agreement over cells where at least one map has a trajectory into the target; peak refined by a parabola',
        panels: panels.map((pn, k) => ({ label: pn.label, dC_eff: stats.ce.best[k]?.x ?? null, agreement_pct: stats.ce.best[k]?.y ?? null, at_ladder_end: stats.ce.best[k]?.edge ?? null, agreement_at_dC0_pct: stats.ce.at0[k], curve_pct: stats.ce.curves[k] })) } : undefined,
      results: o.results && fk === 'grid' ? resultsOf([...states, ...lstates].filter(Boolean) as MapState[]) : undefined,
      reference_trajectories: refs.length ? refBlock(refs, { per_item: 'model and epoch are given in each item' }) : undefined,
    };
  };
  const figBase = `perturbations_${axis}${axis === 'model' ? '' : `_${SHORT[axis === 'phase' ? pkind : kind]}`}_C${C.toFixed(4)}`;

  const done = states.filter(Boolean).length;
  return (
    <div className="cmp-screen">
      {exp && <ExportDialog kind={exp} classMode={mode === 'classes' && view === 'maps'} base={exp === 'grid' ? figBase : `${figBase}_trajectories`} build={exp === 'grid' ? figGrid : figTraj} record={(o) => figRecord(exp, o)} onClose={() => setExp(null)} />}
      <div className="cmp-main">
        <div className="cmp-grid">
          {panels.map((pn, k) => (
            <div key={k} className={`cmp-panel ${k === ref ? 'ref' : ''}`}>
              <div className="cmp-title small">
                <b>{pn.label}</b>
                {k === ref ? <span className="dim"> · reference</span> : stats?.same[k] != null && <span className="dim"> · {stats.same[k]!.toFixed(1)} % same</span>}
                {axis === 'epoch' && <div className="dim">{isoDay(pn.jd)} TDB</div>}
                {phaseOf(pn) && <div className="dim">{phaseOf(pn)}</div>}
                {stats?.ce.best[k] && <div className="dim">C_eff ({ladderName}) = {(panels[ref].C + stats.ce.best[k]!.x).toFixed(4)} · ΔC {stats.ce.best[k]!.x >= 0 ? '+' : ''}{stats.ce.best[k]!.x.toFixed(4)} · {stats.ce.best[k]!.y.toFixed(0)} %{stats.ce.best[k]!.edge && <span className="badtxt"> · at the ladder's end</span>}</div>}
                {axis === 'C' && <div className="dim">{pn.value === 0 ? 'C of the word screen' : `ΔC = ${Number(pn.value) > 0 ? '+' : ''}${pn.value}`} · G<sup>({graphAt(regimeIndex(pn.C)).regime})</sup>{wordOk(pn.C) && <span className="badtxt"> · {wordOk(pn.C)}</span>}</div>}
              </div>
              <canvas ref={(el) => { canvases.current[k] = el; }} style={{ width: S, height: S, cursor: 'crosshair' }} onClick={clickPanel} />
              {errs[k] && <div className="badtxt small">{errs[k]}</div>}
              <button className="link small" onClick={() => setRefIdx(k)} disabled={k === ref}>use as reference</button>
            </div>
          ))}
        </div>
        <div className="dim small">ψ₁ {W.p1a.toFixed(2)} … {W.p1b.toFixed(2)}, ψ₂ {W.p2a.toFixed(2)} … {W.p2b.toFixed(2)} (the window of the symbolic map) · click a panel to compare that point in every panel.</div>
        {legend && view === 'maps' && (
          <div className="cmp-legend">
            {legend.entries.filter((e) => !e.sub).slice(0, 16).map((e) => (
              <span key={e.key} className="lg"><span className="sw" style={{ background: swatchBg(e.key, e.rgb) }} />
                <span className="lt">{e.label.split(' ').map((w, q) => (w === '…' ? <span key={q}>…</span> : <Sym key={q} name={w} />))}</span></span>
            ))}
          </div>
        )}
        {view !== 'maps' && <div className="small"><span className="sw inl" style={{ background: 'rgb(214,219,226)' }} /> same class as {view === 'resid' ? `the best-matching ${ladderName} ladder map (each panel against its own C_eff)` : 'the reference'} · <span className="sw inl" style={{ background: 'rgb(220,38,38)' }} /> different class</div>}
        {probe && trajs && (
          <div className="cmp-traj">
            <div className="small row"><b>Trajectories of the point</b> <span className="dim">(rotating frame, forward over the horizon; the dot is the end)</span>
              <button className="small" style={{ marginLeft: 'auto' }} onClick={() => setExp('traj')}>Export figure…</button></div>
            <div className="cmp-traj-row">
              <div className="cmp-traj-view">
                <RegionView C={C} multi={trajs.filter(Boolean).map((t) => ({ x: t!.x, y: t!.y, color: t!.color }))} initialView={FULL_VIEW} />
              </div>
              <div className="cmp-traj-key small">
                {panels.map((pn, k) => trajs[k] && (
                  <div key={k}><span className="sw inl" style={{ background: trajs[k]!.color }} /><b>{pn.label}</b>
                    <span className="dim"> · {trajs[k]!.status === 1 ? 'Moon impact' : trajs[k]!.status === 2 ? 'Earth impact' : trajs[k]!.status === 4 ? 'Earth return ⊕' : 'horizon'} at {trajs[k]!.days.toFixed(1)} d</span></div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="cmp-side">
        <b>Perturbation analysis</b>
        <div className="dim small">The section map of screen 2 along one axis, side by side, with one color per class.</div>
        <div className="row small">
          <span>Compare</span>
          <div className="seg">
            {(['model', 'epoch', 'phase', 'C', 'psi3', 'z'] as Axis[]).map((a) => <button key={a} className={axis === a ? 'on' : ''} onClick={() => setAxis(a)} title={a === 'C' ? 'the Jacobi constant (energy) around the C of the word screen' : undefined}>{a === 'model' ? 'models' : a === 'epoch' ? 'epochs' : a === 'phase' ? 'phases' : a === 'C' ? 'C' : a === 'psi3' ? 'ψ₃' : 'z'}</button>)}
          </div>
        </div>
        {axis === 'model' ? (
          <div className="row small">
            {KINDS.map((k) => <label key={k} className="switch"><input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? KINDS.filter((x) => x === k || kinds.includes(x)) : kinds.filter((x) => x !== k))} /> {SHORT[k]}</label>)}
          </div>
        ) : (
          <>
            <label className="row small">model
              <select value={axis === 'phase' ? pkind : kind} onChange={(e) => setKind(e.target.value as ModelKind)}>
                {KINDS.filter((k) => axis !== 'phase' || ANGLES[k].length).map((k) => <option key={k} value={k}>{MODEL_LABEL[k]}</option>)}
              </select>
            </label>
            {axis === 'phase' && (
              <div className="row small"><span>angle</span>
                <div className="seg">{ANGLES[pkind].map((a) => <button key={a} className={pangle === a ? 'on' : ''} onClick={() => setAngle(a)}>{ANGLE_LABEL[a]}</button>)}</div>
                <span className="dim">the other angles stay at the epoch's{ov ? ' (or hand-set)' : ''} values</span>
              </div>
            )}
            <label className="row small">{axis === 'epoch' ? 'days from the epoch' : axis === 'C' ? `ΔC from C = ${C.toFixed(4)}` : axis === 'phase' ? `${ANGLE_LABEL[pangle]} values [deg]` : axis === 'psi3' ? 'ψ₃ values [deg]' : 'z values [ndim]'}
              <input type="text" value={vals[axis]} style={{ width: 210 }} onChange={(e) => setVals({ ...vals, [axis]: e.target.value })} />
            </label>
            {axis === 'epoch' && kind === 'cr3bp' && <div className="warn small">The CR3BP has no epoch: every panel is the same.</div>}
            {axis === 'C' && <div className="dim small">Every panel keeps the section curve, side and window of screen 2; a larger C shrinks the accessible part (white) and can close the L1 / L2 necks. The partition is taken at each panel's own C.</div>}
          </>
        )}
        <div className="ceff-box">
          <label className="switch small" title={axis === 'C' ? 'not on the C axis (C is the axis itself)' : undefined}>
            <input type="checkbox" checked={ceff.on} disabled={axis === 'C'} onChange={(e) => setCeff({ ...ceff, on: e.target.checked })} /> <b>Effective C</b>
            <span className="dim"> — match every panel with maps of one model at other C</span>
          </label>
          {ceffOn && (
            <>
              <div className="row small"><span>ladder model</span>
                <div className="seg">
                  <button className={ceff.ladder === 'cr3bp' ? 'on' : ''} onClick={() => setCeff({ ...ceff, ladder: 'cr3bp' })} title="the autonomous CR3BP: each panel's map is explained as a CR3BP map at another energy">CR3BP</button>
                  <button className={ceff.ladder === 'ref' ? 'on' : ''} onClick={() => setCeff({ ...ceff, ladder: 'ref' })} title="the reference panel's model, epoch and phases at other C (e.g. the CR3BP panel read in a QHR4BP ladder)">reference panel</button>
                </div>
              </div>
              <label className="row small">ΔC from C = {(panels[ref]?.C ?? C).toFixed(4)}
                <input type="text" value={ceff.vals} style={{ width: 210 }} onChange={(e) => setCeff({ ...ceff, vals: e.target.value })} />
              </label>
              <div className="dim small">{ladder.length} ladder maps of {ladderName}, computed after the panels. A panel's C_eff is the ladder C whose map agrees best with it (cells where at least one map has a trajectory; parabola through the best three). ΔC_eff &gt; 0 reads as lower energy. "vs C_eff" shows what the energy change does not explain.</div>
            </>
          )}
        </div>
        <ColorBar c={color} set={setColor} coarse={coarse} setCoarse={setCoarse} />
        <div className="row small">
          <span>Resolution</span>
          <div className="seg">{(Object.keys(RES) as (keyof typeof RES)[]).map((r) => <button key={r} className={res === r ? 'on' : ''} onClick={() => setRes(r)}>{RES[r].label}</button>)}</div>
        </div>
        <div className="row">
          <button className="primary" onClick={compute} disabled={!panels.length}>{ranKey ? (stale ? 'Recompute (settings changed)' : 'Recompute') : `Compute ${panels.length + ladder.length} maps`}</button>
          <div className="seg">
            <button className={view === 'maps' ? 'on' : ''} onClick={() => setView('maps')}>classes</button>
            <button className={view === 'diff' ? 'on' : ''} onClick={() => setView('diff')}>difference</button>
            {ceffOn && <button className={view === 'resid' ? 'on' : ''} onClick={() => setView('resid')} title="each panel against the ladder map of its effective C: what a change of energy does not explain">vs C_eff</button>}
          </div>
        </div>
        <div className="dim small">{msg || 'Press Compute. Panels are computed one after the other and kept in the device cache.'}{done ? ` · ${done} of ${panels.length} shown` : ''}</div>

        {stats && (
          <>
            <div className="small"><b>Same class as the reference</b> ({panels[ref]?.label})</div>
            <svg className="cmp-bars" viewBox={`0 0 ${Math.max(1, panels.length) * 60 + 30} 130`} style={{ width: "100%", height: 140 }} preserveAspectRatio="xMinYMid meet">
              {[0, 50, 100].map((v) => <g key={v}><line x1={26} x2={panels.length * 60 + 30} y1={110 - v} y2={110 - v} stroke="#e2e8f0" /><text x={22} y={114 - v} fontSize={10} textAnchor="end" fill="#64748b">{v}</text></g>)}
              {panels.map((pn, k) => {
                const v = stats.same[k];
                return (
                  <g key={k}>
                    {v != null && <rect x={34 + k * 60} y={110 - v} width={44} height={v} fill={k === ref ? '#94a3b8' : '#2563eb'} />}
                    {v != null && <text x={56 + k * 60} y={104 - v} fontSize={10} textAnchor="middle" fill="#0f172a">{v.toFixed(0)}</text>}
                    <text x={56 + k * 60} y={124} fontSize={9.5} textAnchor="middle" fill="#334155">{String(pn.value).slice(0, 8)}</text>
                  </g>
                );
              })}
            </svg>
            <div className="small"><b>Area of the main classes</b> (% of the accessible section)</div>
            <div className="cmp-table">
              <table>
                <thead><tr><th className="cls">class</th>{panels.map((p, k) => <th key={k}>{String(p.value).slice(0, 8)}</th>)}</tr></thead>
                <tbody>
                  {stats.top.map((t) => {
                    const e = legend?.entries.find((x) => x.key === t);
                    return (
                      <tr key={t}>
                        <td className="cls"><span className="cls-w"><span className="sw inl" style={{ background: e ? `rgb(${e.rgb.join(',')})` : '#ccc' }} />{(e?.label ?? t).split(' ').slice(0, 6).map((w, q) => <Sym key={q} name={w} />)}</span></td>
                        {panels.map((_, k) => <td key={k}>{states[k] ? (stats.area[k].get(t) ?? 0).toFixed(1) : ''}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {ceffOn && stats.ce.best.some(Boolean) && <CeffBlock panels={panels} ce={stats.ce} C0={panels[ref]?.C ?? C} ladderName={ladderName} colors={PCOL} />}
            <div className="row">
              <button className="primary" onClick={() => setExp('grid')} title="the panels with their titles and one legend, as PDF / SVG / PNG, with a settings file">Export figure…</button>
              <button onClick={png}>Quick PNG</button>
              <button onClick={csv}>Download numbers (CSV)</button>
            </div>
          </>
        )}

        {applied && !probe && <div className="ok small">✓ {applied}</div>}
        {probe && (
          <div className="cmp-probe">
            <div className="small"><b>Point</b> ψ₁ = {probe.u.toFixed(4)}, ψ₂ = {probe.v.toFixed(4)} <span className="dim">(clicked in {panels[probe.k]?.label})</span>
              <button className="link small" onClick={() => setProbe(null)}>clear</button></div>
            <div className="row">
              <button className="primary" onClick={() => { onApply({ psi1: probe.u, psi2: probe.v }); setApplied(`ψ₁ = ${probe.u.toFixed(4)}, ψ₂ = ${probe.v.toFixed(4)} is now the point of the symbolic map, the trajectory and the maneuvers.`); setProbe(null); }} title="the symbolic map, the trajectory and the maneuver screens use this point (model and epoch unchanged)">✓ Apply this point</button>
              {panels[probe.k] && <button onClick={() => { const pn = panels[probe.k]; onApply({ psi1: probe.u, psi2: probe.v }, { kind: pn.kind, jd: pn.jd, slice: pn.slice, ov: panelOv(pn, ov, phases[pn.jd.toFixed(6)] ?? null), C: pn.C }); setApplied(`ψ₁ = ${probe.u.toFixed(4)}, ψ₂ = ${probe.v.toFixed(4)} with ${pn.label} is now used by the other screens.`); setProbe(null); }}
                title="also switch the model, epoch, C and z / ψ₃ to the panel's">Apply with {panels[probe.k].label}</button>}
            </div>
            <table className="small"><tbody>
              {panels.map((pn, k) => (
                <tr key={k}><td><b>{pn.label}</b></td>
                  <td>{probeRows[k] ? <><span className="sw inl" style={{ background: probeRows[k]!.rgb ? `rgb(${probeRows[k]!.rgb!.join(',')})` : '#ccc' }} /><span className="cls-w">{probeRows[k]!.word.split(' ').map((w, q) => <Sym key={q} name={w} />)}</span></> : <span className="dim">–</span>}</td></tr>
              ))}
            </tbody></table>
          </div>
        )}
        <div className="dim small">Uses the section, C (except on the C axis), word, window, horizon, z / ψ₃ and Earth-return radius of screen 2; epochs and phases from the model box. A class is the paper's class word (up to the first exit from the lunar region); "% same" counts the accessible grid cells whose class equals the reference panel's.</div>
      </div>
    </div>
  );
}

type Ce = { xs: number[]; curves: (number | null)[][]; best: (ReturnType<typeof peak>)[]; at0: (number | null)[]; complete: boolean };
/** effective C per panel, and every panel's agreement with the ladder maps as a function of dC */
function CeffBlock({ panels, ce, C0, ladderName, colors }: { panels: Panel[]; ce: Ce; C0: number; ladderName: string; colors: string[] }) {
  const W = 360, H = 150, L = 46, R = 10, T = 10, B = 30;
  const bx = ce.best.map((b) => (b ? b.x : null)), lo = Math.min(...ce.xs), hi = Math.max(...ce.xs);
  // (a) dC_eff along the panels
  const ylo = Math.min(lo, 0), yhi = Math.max(hi, 0), n = panels.length;
  const X1 = (k: number) => L + (n > 1 ? (k / (n - 1)) * (W - L - R) : (W - L - R) / 2), Y1 = (v: number) => T + (1 - (v - ylo) / (yhi - ylo || 1)) * (H - T - B);
  const pts = bx.map((v, k) => (v == null ? null : [X1(k), Y1(v)] as const)).filter(Boolean) as (readonly [number, number])[];
  // (b) agreement vs dC
  const X2 = (x: number) => L + ((x - lo) / (hi - lo || 1)) * (W - L - R), Y2 = (v: number) => T + (1 - v / 100) * (H - T - B);
  const tick = (v: number) => (Math.abs(v) < 1e-12 ? '0' : v.toFixed(Math.abs(v) < 0.01 ? 4 : 3));
  return (
    <>
      <div className="small"><b>Effective C</b> <span className="dim">(ladder: {ladderName}, C = {C0.toFixed(4)} + ΔC{ce.complete ? '' : ', still computing'})</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
        {[ylo, 0, yhi].map((v, q) => <g key={q}><line x1={L} x2={W - R} y1={Y1(v)} y2={Y1(v)} stroke={v === 0 ? '#94a3b8' : '#e2e8f0'} /><text x={L - 4} y={Y1(v) + 3} fontSize={9} textAnchor="end" fill="#64748b">{tick(v)}</text></g>)}
        <text x={10} y={T + (H - T - B) / 2} fontSize={9} fill="#334155" transform={`rotate(-90 10 ${T + (H - T - B) / 2})`} textAnchor="middle">ΔC_eff</text>
        {pts.length > 1 && <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="#2563eb" strokeWidth={1.5} />}
        {bx.map((v, k) => v != null && <circle key={k} cx={X1(k)} cy={Y1(v)} r={3.2} fill={ce.best[k]!.edge ? '#fff' : '#2563eb'} stroke="#2563eb" />)}
        {panels.map((pn, k) => <text key={k} x={X1(k)} y={H - B + 13} fontSize={9} textAnchor="middle" fill="#334155">{String(pn.value).slice(0, 8)}</text>)}
      </svg>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
        {[0, 50, 100].map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y2(v)} y2={Y2(v)} stroke="#e2e8f0" /><text x={L - 4} y={Y2(v) + 3} fontSize={9} textAnchor="end" fill="#64748b">{v}</text></g>)}
        {[lo, 0, hi].filter((v, q, a) => a.indexOf(v) === q && v >= lo && v <= hi).map((v) => <g key={v}><line x1={X2(v)} x2={X2(v)} y1={T} y2={H - B} stroke={v === 0 ? '#94a3b8' : '#e2e8f0'} /><text x={X2(v)} y={H - B + 12} fontSize={9} textAnchor="middle" fill="#64748b">{tick(v)}</text></g>)}
        <text x={(L + W - R) / 2} y={H - 3} fontSize={9} textAnchor="middle" fill="#334155">ΔC of the ladder map</text>
        <text x={10} y={T + (H - T - B) / 2} fontSize={9} fill="#334155" transform={`rotate(-90 10 ${T + (H - T - B) / 2})`} textAnchor="middle">agreement [%]</text>
        {ce.curves.map((cv, k) => {
          const p = cv.map((v, m) => (v == null ? null : `${X2(ce.xs[m])},${Y2(v)}`)).filter(Boolean);
          return p.length > 1 && <polyline key={k} points={p.join(' ')} fill="none" stroke={colors[k % colors.length]} strokeWidth={1.3} />;
        })}
        {ce.best.map((b, k) => b && <circle key={k} cx={X2(b.x)} cy={Y2(b.y)} r={2.8} fill={colors[k % colors.length]} />)}
      </svg>
      <div className="cmp-table">
        <table>
          <thead><tr><th className="cls">panel</th><th>C_eff</th><th>ΔC_eff</th><th>best %</th><th>% at ΔC = 0</th><th>gain</th></tr></thead>
          <tbody>
            {panels.map((pn, k) => {
              const b = ce.best[k], z = ce.at0[k];
              return (
                <tr key={k}>
                  <td className="cls"><span className="sw inl" style={{ background: colors[k % colors.length] }} />{pn.label}</td>
                  <td>{b ? (C0 + b.x).toFixed(4) : ''}</td><td>{b ? `${b.x >= 0 ? '+' : ''}${b.x.toFixed(4)}${b.edge ? ' ⚠' : ''}` : ''}</td>
                  <td>{b ? b.y.toFixed(1) : ''}</td><td>{z != null ? z.toFixed(1) : ''}</td><td>{b && z != null ? `+${(b.y - z).toFixed(1)}` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="dim small">gain = how much of the disagreement with the ΔC = 0 map a change of energy removes; 100 − best % is what it does not explain. ⚠ = the best match is at the end of the ladder (widen it).</div>
    </>
  );
}
