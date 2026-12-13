// Figure 4 recipe (paper): class maps of one lunar entry section in the six models at one epoch, with one legend
// (shared colors = shared classes) and the agreement with HFEM; plus the effective Jacobi constant of every
// time-dependent model (best agreement with a ladder of CR3BP maps). Computed with the app's engine and drawn
// with its figure renderer; the numbers go to the settings file.
import { runMap, displayIndex, type MapState } from '../src/core/mapEngine';
import { edgePieces, widest, pieceWindow } from '../src/core/boundary';
import { sectionOpts } from '../src/core/icmap';
import { NAMES, COLORS } from '../src/core/symbols';
import { TSTAR_DAYS } from '../src/core/constants';
import { buildModel, epochInfo } from '../src/core/modelSetup';
import { makeDyn, type ModelKind } from '../src/core/models';
import { isoToTdb } from '../src/core/mission';
import { buildLegend, type Legend } from '../src/ui/palette';
import { mapFigure, exportFigure, loadFonts, STYLE0, type FigStyle } from '../src/ui/figure';
import type { LegendItem } from '../src/ui/figure';
import { panelOf, legendItems, countsOf } from '../src/ui/figData';
import { APP_VERSION } from '../src/core/record';

const q = new URLSearchParams(location.search);
const SPEC = {
  name: 'symbolic-design2', C: +(q.get('C') ?? 3.11), section: ['E_R', 'M_L'], epoch_tdb: q.get('epoch') ?? '2025-12-04T17:09:00',
  horizon_days: +(q.get('days') ?? 30), base: 12, levels: +(q.get('levels') ?? 5), maxClasses: 16,
  /** psi1 / psi2 window [deg]: the lunar part of the section (the rest is the direct return E_R . M_L E_R) */
  window: (q.get('win') ?? '162,224,362,432').split(',').map(Number),
  ladder: { dC: 0.0025, n: +(q.get('ladder') ?? 12) }, // CR3BP maps at C +- n dC
  width_mm: 180, font_pt: 7,
};
const KINDS: ModelKind[] = ['cr3bp', 'er3bp', 'hr4bp', 'qhr4bp_ecc', 'qhr4bp_inc', 'hfem'];
const SHORT: Record<ModelKind, string> = { cr3bp: 'CR3BP', er3bp: 'ER3BP', hr4bp: 'HR4BP', qhr4bp_ecc: 'QHR4BP-ecc', qhr4bp_inc: 'QHR4BP-inc', hfem: 'HFEM' } as Record<ModelKind, string>;
const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];
const NOT_TRAJ = new Set(['forbidden', 'outgoing']);

function keysOf(st: MapState, lg: Legend) {
  const n = st.n1, a = new Array<string | null>(n * n).fill(null);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined; if (r) a[j * n + i] = lg.keyOf(r); }
  return a;
}
/** % of the cells with a trajectory in both maps that have the same class (Compare screen's "% same") */
function same(a: (string | null)[], b: (string | null)[]) {
  let s = 0, t = 0;
  for (let k = 0; k < a.length; k++) if (a[k] !== null && b[k] !== null && !NOT_TRAJ.has(a[k]!) && !NOT_TRAJ.has(b[k]!)) { t++; if (a[k] === b[k]) s++; }
  return t ? (100 * s) / t : NaN;
}
/** effective-C agreement: cells where at least one map has a trajectory (forbidden in one = disagreement) */
function agree(a: (string | null)[], b: (string | null)[]) {
  let s = 0, t = 0;
  for (let k = 0; k < a.length; k++) {
    const x = a[k], y = b[k]; if (x === null || y === null) continue;
    const tx = !NOT_TRAJ.has(x), ty = !NOT_TRAJ.has(y); if (!tx && !ty) continue;
    t++; if (tx && ty && x === y) s++;
  }
  return t ? (100 * s) / t : NaN;
}

async function make(say: (s: string) => void) {
  await loadFonts();
  const C = SPEC.C, user = SPEC.section.map(idOf), [src, tgt] = user;
  const piece = widest(edgePieces(src, tgt, C))!, full = pieceWindow(piece);
  const win = SPEC.window.length === 4 ? { p1a: SPEC.window[0], p1b: SPEC.window[1], p2a: SPEC.window[2], p2b: SPEC.window[3] } : full;
  const jd = isoToTdb(SPEC.epoch_tdb, 'TDB'), tEnd = SPEC.horizon_days / TSTAR_DAYS, slice = { mapping: 'rate' as const, z: 0, psi3: 0 };
  const run = async (kind: ModelKind, Cx: number, tag: string) => {
    const params = await buildModel(kind, jd, SPEC.horizon_days, null), dyn = makeDyn(params);
    const h = runMap({ C: Cx, tEnd, user, userB: [], piece, sopt: sectionOpts(kind, dyn, slice), axes: 'spsi', fixed: { s: 0, psi2: 0 }, win, base: SPEC.base, levels: SPEC.levels,
      model: params, modelKey: kind === 'cr3bp' ? 'cr3bp' : `${kind}@${jd.toFixed(5)}@h${SPEC.horizon_days}` }, (s, m) => say(`${tag}: ${m}`));
    return { st: await h.promise, params };
  };
  const states: MapState[] = [], info: object[] = [];
  for (const kind of KINDS) { const r = await run(kind, C, SHORT[kind]); states.push(r.st); info.push({ model: kind, params: (r.params as { phases?: object }).phases ?? null }); }
  const lg = buildLegend([...countsOf(states).keys()], countsOf(states), 'classes', false, user, [], { maxClasses: SPEC.maxClasses, depth: 0, highlight: null });
  const keys = states.map((s) => keysOf(s, lg)), H = keys[KINDS.indexOf('hfem')];
  const pct = keys.map((k) => same(k, H));
  // effective C: CR3BP ladder
  const ladder: { C: number; keys: (string | null)[] }[] = [];
  for (let m = -SPEC.ladder.n; m <= SPEC.ladder.n; m++) {
    const Cx = +(C + m * SPEC.ladder.dC).toFixed(6), r = await run('cr3bp', Cx, `ladder C = ${Cx}`);
    ladder.push({ C: Cx, keys: keysOf(r.st, lg) });
  }
  const ceff = KINDS.map((kind, k) => {
    const curve = ladder.map((l) => ({ C: l.C, pct: agree(keys[k], l.keys) }));
    const best = curve.reduce((a, b) => (b.pct > a.pct ? b : a));
    return { model: kind, at_C_ref_pct: curve.find((c) => Math.abs(c.C - C) < 1e-9)?.pct ?? null, best_C: best.C, best_pct: best.pct, at_ladder_end: best.C === ladder[0].C || best.C === ladder[ladder.length - 1].C, curve };
  });
  const st: FigStyle = { ...STYLE0, widthMm: SPEC.width_mm, fontPt: SPEC.font_pt, legend: 'below', title: '', allClasses: false, legendMax: SPEC.maxClasses, legendOrder: 'area' };
  // every class its own shade, the hue set by where the class ends (its last symbol)
  const ending = (w: string) => { const t = w.split(' ').filter(Boolean); return t[t.length - 1] ?? ''; };
  const FAM: { test: (e: string) => boolean; name: string; rgb: number[] }[] = [
    { test: (e) => e === 'E_R', name: 'returns to E_R', rgb: COLORS[idOf('E_R')].map((v) => Math.round(255 * v)) },
    { test: (e) => e === 'E_T' || e === 'E_B', name: 'returns to E_T / E_B', rgb: [240, 150, 150] },
    { test: (e) => e === 'E_C*', name: 'Earth impact, E_C*', rgb: [90, 0, 0] },
    { test: (e) => e === 'X_T', name: 'leaves to X_T', rgb: [250, 215, 60] },
    { test: (e) => e === 'X_B', name: 'leaves to X_B', rgb: [200, 150, 0] },
    { test: (e) => e === 'M_C*', name: 'Moon impact, M_C*', rgb: [120, 120, 120] },
    { test: (e) => e === 'M_*', name: 'still lunar at the horizon', rgb: [51, 110, 225] },
    { test: () => true, name: 'other ending', rgb: [150, 90, 180] },
  ];
  const famOf = (w: string) => FAM.findIndex((F) => F.test(ending(w)));
  const area = new Map<string, number>();
  for (const K of keys) for (const x of K) if (x && !NOT_TRAJ.has(x)) area.set(x, (area.get(x) ?? 0) + 1);
  const SH = [0, 0.35, -0.35, 0.6, -0.55, 0.18, -0.18, 0.48, -0.45, 0.25, -0.25, 0.7, -0.65];
  const shadeOf = (c: number[], t: number) => (t < 0 ? c.map((v) => v + (255 - v) * -t) : c.map((v) => v * (1 - 0.65 * t))).map(Math.round);
  const colorOf = new Map<string, number[]>(), nFam = FAM.map(() => 0);
  for (const [w] of [...area].sort((a, b) => b[1] - a[1])) { const f = famOf(w); colorOf.set(w, shadeOf(FAM[f].rgb, SH[nFam[f] % SH.length])); nFam[f]++; }
  const cellColor = (k: number) => (i: number, j: number) => { const x = keys[k][j * states[k].n1 + i]; return x && colorOf.has(x) ? colorOf.get(x)! : null; };
  const panels = states.map((s, k) => panelOf(s, lg, { title: `${SHORT[KINDS[k]]}${KINDS[k] === 'hfem' ? ' (reference)' : ` · ${pct[k].toFixed(0)} % same as HFEM`}` }, cellColor(k)));
  const items: LegendItem[] = [
    ...FAM.map((F, f) => ({ label: `${F.name} (${nFam[f]} class${nFam[f] === 1 ? '' : 'es'})`, rgb: F.rgb })).filter((_, f) => nFam[f] > 0),
    { label: 'shades: individual classes (itinerary until the first exit from the lunar region)', note: true },
    ...legendItems(lg, {}).filter((e) => /velocity away|forbidden/.test(e.label)),
  ];
  const fig = mapFigure(panels, items, st, piece.shape.label, 'ψ₂ [deg]', 3);
  const E = await epochInfo(jd);
  const record = { figure: SPEC.name, app_version: APP_VERSION, spec: SPEC, epoch_jd_tdb: jd, epoch_phases: E, grid: `${states[0].n1} x ${states[0].n1}`, window: win,
    piece: { shape: piece.shape.id, s0: piece.s0, s1: piece.s1 }, same_as_hfem_pct: Object.fromEntries(KINDS.map((k, i) => [k, pct[i]])), effective_C: ceff, models: info,
    class_area_pct: Object.fromEntries(KINDS.map((kind, i) => { const m = new Map<string, number>(); let t = 0; for (const x of keys[i]) if (x && !NOT_TRAJ.has(x)) { m.set(x, (m.get(x) ?? 0) + 1); t++; } return [kind, Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([a, v]) => [a, +(100 * v / t).toFixed(2)]))]; })) };
  return { fig, record, pct, ceff };
}

const msg = document.getElementById('msg')!;
(window as unknown as { makeFigure4: () => Promise<unknown> }).makeFigure4 = async () => {
  const r = await make((s) => { msg.textContent = s; });
  document.getElementById('out')!.innerHTML = r.fig.toString();
  for (const f of ['pdf', 'png', 'svg'] as const) await exportFigure(r.fig, f, SPEC.name, 600);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.record, null, 1)], { type: 'application/json' })); a.download = `${SPEC.name}.json`; a.click();
  msg.textContent = 'done';
  return { pct: r.pct, ceff: r.ceff.map((c) => ({ model: c.model, at0: c.at_C_ref_pct, C: c.best_C, pct: c.best_pct, edge: c.at_ladder_end })) };
};
document.getElementById('go')!.onclick = () => (window as unknown as { makeFigure4: () => Promise<unknown> }).makeFigure4();
