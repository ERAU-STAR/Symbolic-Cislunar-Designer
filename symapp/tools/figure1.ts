// Figure 1 recipe (paper): a. regions and symbols, b. required word and start section on the symbolic graph,
// c. the symbolic map of the section with the initial conditions that realize the word and three representative
// points, d. their trajectories, each with its actual word. CR3BP, one energy, planar (z0 = vz0 = 0).
// Everything is computed with the app's engine and drawn with the app's figure renderer.
import { runMap, displayIndex, type MapState, type PointResult } from '../src/core/mapEngine';
import { edgePieces, widest, sectionStateOn, type Window } from '../src/core/boundary';
import { sectionOpts } from '../src/core/icmap';
import { propagate } from '../src/core/cr3bp';
import { NAMES, COLORS, ALL_IDS, textOn, graphAt } from '../src/core/symbols';
import { regimeIndex, TSTAR_DAYS } from '../src/core/constants';
import { buildLegend } from '../src/ui/palette';
import { trajFigure, mapFigure, graphFigure, compose, exportFigure, loadFonts, STYLE0, PT_PER_MM, type FigStyle } from '../src/ui/figure';
import { panelOf, resultsOf, refBlock } from '../src/ui/figData';
import { edgePath, P as gP, R as gR, LPTS, GRAPH_BOX } from '../src/ui/GraphView';
import { makeDyn } from '../src/core/models';
import { refTrajectory, APP_VERSION } from '../src/core/record';
import { ENGINE_VERSION } from '../src/core/mapEngine';

export const SPEC = {
  C: 3.06,
  word: ['E_R', 'M_L', 'M_B1', 'M_B2', 'M_R', 'X_B'],
  section: ['E_R', 'M_L'],
  window: { p1a: 168, p1b: 226, p2a: 358, p2b: 408 } as Window,
  horizon_days: 30,
  resolution: { base: 16, levels: 4 }, // 257 x 257
  points_psi1: [183, 197, 211], // representative points: the middle of the band at these psi1
  after_exit_days: 3, // trajectories drawn until the exterior entry plus this
  width_mm: 180, font_pt: 7,
};
const PCOL = ['#2563eb', '#dc2626', '#9333ea'];
const MATCH = [22, 163, 74];
const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];

async function make(say: (s: string) => void) {
  await loadFonts();
  const C = SPEC.C, user = SPEC.word.map(idOf), [src, tgt] = SPEC.section.map(idOf);
  const piece = widest(edgePieces(src, tgt, C))!;
  const tEnd = SPEC.horizon_days / TSTAR_DAYS, sopt = sectionOpts('cr3bp', null, { mapping: 'rate', z: 0, psi3: 0 });
  say('computing the symbolic map…');
  const h = runMap({ C, tEnd, user, userB: [], piece, sopt, axes: 'spsi', fixed: { s: 0, psi2: 0 }, win: SPEC.window, base: SPEC.resolution.base, levels: SPEC.resolution.levels, model: { kind: 'cr3bp' }, modelKey: 'cr3bp' },
    (s, m) => say(`map: ${m} (${s.computed} points)`));
  const st: MapState = await h.promise;
  const counts = new Map<PointResult, number>();
  for (let j = 0; j < st.n1; j++) for (let i = 0; i < st.n1; i++) { const k = displayIndex(st, i, j); const r = k >= 0 ? st.res.get(k) : undefined; if (r) counts.set(r, (counts.get(r) ?? 0) + 1); }
  const lg = buildLegend([...counts.keys()], counts, 'match', false, user, [], { maxClasses: 15, depth: 0, highlight: null });
  const isMatch = (i: number, j: number) => { const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined; return !!r && lg.keyOf(r).startsWith('match'); };
  // representative points: in each chosen column, the middle of the realized band, away from its edges
  const n = st.n1, w = st.p.win, U = (i: number) => w.p1a + (i / (n - 1)) * (w.p1b - w.p1a), V = (j: number) => w.p2a + (j / (n - 1)) * (w.p2b - w.p2a);
  const pts = SPEC.points_psi1.map((u0, q) => {
    const i = Math.round(((u0 - w.p1a) / (w.p1b - w.p1a)) * (n - 1)), js: number[] = [];
    for (let j = 2; j < n - 2; j++) if ([-2, -1, 0, 1, 2].every((d) => isMatch(i, j + d) && isMatch(i - 2, j + d) && isMatch(i + 2, j + d))) js.push(j);
    if (!js.length) throw new Error(`no interior realized point at psi1 = ${u0}`);
    const j = js[Math.floor(js.length / 2)];
    return { u: +U(i).toFixed(4), v: +V(j).toFixed(4), label: String(q + 1), color: PCOL[q] };
  });
  // trajectories, until the exterior entry + a few days
  const trajs = pts.map((p) => {
    const s0 = sectionStateOn(piece, p.u, p.v, C, sopt)!;
    const r = propagate(s0, { tEnd, C, record: true, hMax: 0.005 });
    const kx = r.tokens.findIndex((t) => NAMES[t].startsWith('X'));
    const tCut = kx >= 0 ? r.times[kx] + SPEC.after_exit_days / TSTAR_DAYS : r.tEnd;
    const m = r.t!.findIndex((t) => t > tCut);
    const P = r.P!.slice(0, m < 0 ? undefined : m);
    const word = r.tokens.slice(0, kx >= 0 ? kx + 1 : undefined).map((t) => NAMES[t]);
    return { s0, x: P.map((q) => q[0]), y: P.map((q) => q[1]), word, days: kx >= 0 ? r.times[kx] * TSTAR_DAYS : NaN, full: r.tokens.map((t) => NAMES[t]) };
  });
  say('drawing…');
  const half = (SPEC.width_mm - 4) / 2, base: FigStyle = { ...STYLE0, fontPt: SPEC.font_pt, widthMm: half, legend: 'below', title: '', lines: true, pick: false, marks: false, labels: true };
  const req = SPEC.word.join(' → ');
  // a. regions and symbols
  const A = trajFigure({ C, x: [], y: [], start: 0 }, { ...base, view: 'earth-moon', regions: 'color', legend: 'none' }, NAMES);
  // b. the required word and the start section on the graph
  const g = graphAt(regimeIndex(C));
  const hot = new Set(user.slice(1).map((id, q) => [user[q], id].sort().join()));
  const B = graphFigure({
    nodes: ALL_IDS.map((id) => { const q = gP(id); return { id, x: q.x, y: q.y, name: NAMES[id], rgb: COLORS[id].map((c) => Math.round(c * 255)), text: textOn(COLORS[id]), active: g.active.has(id), visits: user.map((u, k) => (u === id ? k + 1 : 0)).filter(Boolean) }; }),
    edges: g.edges.map((e) => { const k = [e.a, e.b].sort().join(); return { d: edgePath(e.a, e.b, g.active), hot: hot.has(k), section: k === [src, tgt].sort().join() }; }),
    lpts: LPTS.map(([nm, x, y]) => [nm, x, -y] as [string, number, number]), box: GRAPH_BOX, R: gR,
    wordLine: `required word: ${req}\nstart section: ${SPEC.section.join(' → ')} (green edge)`, bodyLabels: false,
  }, base);
  // c. the symbolic map
  const P = panelOf(st, lg, { points: pts }, (i, j) => (isMatch(i, j) ? MATCH : null));
  const L = 6;
  const shades = lg.entries.filter((e) => e.key.startsWith('partial:')).map((e) => ({ label: e.key === 'partial:1' ? `leaves the word after ${SPEC.word[0].replace('_', '')}` : e.label, rgb: e.rgb }));
  const items = [{ label: `realizes ${req}`, rgb: MATCH }, ...shades.map((s) => ({ ...s, label: s.label.replace(`of ${L} symbols matched`, `of ${L} symbols, then diverges`) })), ...(lg.entries.some((e) => e.key === 'outgoing') ? [{ label: 'velocity away from the target', rgb: [233, 229, 245], hatch: true }] : [])];
  const Cfig = mapFigure([P], items, base, piece.shape.label, 'ψ₂ [deg]');
  // d. trajectories with their actual words
  const D = trajFigure({ C, x: trajs[0].x, y: trajs[0].y, start: 0, extra: trajs.map((t, q) => ({ x: t.x, y: t.y, color: PCOL[q], label: `point ${q + 1}`, num: String(q + 1) })), noExtraLegend: true,
    notes: [{ text: `required: ${req}`, color: '#000' }, ...trajs.map((t, q) => ({ text: `${t.word.join(' → ')}  (exterior at ${t.days.toFixed(1)} d)`, color: PCOL[q], num: String(q + 1) }))] },
  { ...base, view: 'moon', regions: 'pale', legend: 'none' }, NAMES);
  const gap = 4 * PT_PER_MM, row2 = Math.max(A.H, B.H) + gap * 0.6;
  const fig = compose([{ svg: A, x: 0, y: 0, letter: 'a' }, { svg: B, x: A.W + gap, y: 0, letter: 'b' }, { svg: Cfig, x: 0, y: row2, letter: 'c' }, { svg: D, x: A.W + gap, y: row2, letter: 'd' }]);
  const dyn = makeDyn({ kind: 'cr3bp' });
  const record = {
    app: 'symbolic-cislunar-designer', kind: 'design', version: APP_VERSION, purpose: 'figure', saved: new Date().toISOString(),
    screen: 'map', view: 'regions', C, word: SPEC.word, present: 1, piece: { shape: piece.shape.id, sign: piece.sign, s0: piece.s0, s1: piece.s1 }, joined: false,
    perturb: { ecc: false, sun: false, inc: false, ephem: false }, epoch: '2026-04-05T01:08', phaseOv: null, horizonDays: SPEC.horizon_days, slice: { mapping: 'rate', z: 0, psi3: 0 },
    coarse: false, color: { by: 'match', max: 15, depth: 0 }, retKm: 0, win: SPEC.window, pick: { psi1: pts[0].u, psi2: pts[0].v }, burns: [], mission: null,
    map_view: { axes: 'spsi', res: 'fine' },
    summary: { model: 'CR3BP', C_ref: C, section: `${SPEC.section.join(' -> ')}`, boundary: { curve: piece.shape.id, coordinate: piece.shape.label, range: [piece.s0, piece.s1] }, word_future: SPEC.word, z_ndim: 0, vz0: 0, psi3_deg: 0, horizon_days: SPEC.horizon_days, app_version: APP_VERSION },
    figure: { type: 'Figure 1 (a regions, b required word and section, c symbolic map, d representative trajectories)', recipe: 'tools/figure1.ts', spec: SPEC, created: new Date().toISOString(), app_version: APP_VERSION, engine_version: ENGINE_VERSION,
      resolution: { grid: `${st.n1} x ${st.n2}`, ...SPEC.resolution }, realized_share_of_window_pct: +(100 * (lg.entries.filter((e) => e.key.startsWith('match')).reduce((a, e) => a + e.count, 0) / (st.n1 * st.n2))).toFixed(2),
      points: pts.map((p, q) => ({ number: q + 1, psi1_deg: p.u, psi2_deg: p.v, word_to_exterior: trajs[q].word, exterior_entry_days: +trajs[q].days.toFixed(4), word_over_horizon: trajs[q].full })) },
    results: resultsOf([st]),
    reference_trajectories: refBlock(pts.map((p, q) => refTrajectory(dyn, trajs[q].s0, C, tEnd, 0, `point ${q + 1}`, { s_or_psi1: p.u, psi2_deg: p.v, z: 0, psi3_deg: 0, horizon_days: SPEC.horizon_days })), { kind: 'cr3bp', name: 'CR3BP', mu: 0.012153663111117432 }),
  };
  return { fig, record, pts, trajs };
}

const msg = document.getElementById('msg')!;
(window as unknown as { makeFigure1: () => Promise<unknown> }).makeFigure1 = async () => {
  const r = await make((s) => { msg.textContent = s; });
  document.getElementById('out')!.innerHTML = r.fig.toString();
  for (const f of ['pdf', 'png', 'svg'] as const) await exportFigure(r.fig, f, 'figure1_symbols_to_transfer', 600);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.record)], { type: 'application/json' })); a.download = 'figure1_symbols_to_transfer.json'; a.click();
  msg.textContent = 'done';
  return { pts: r.pts, words: r.trajs.map((t) => t.word.join(' ')), days: r.trajs.map((t) => t.days) };
};
document.getElementById('go')!.onclick = () => (window as unknown as { makeFigure1: () => Promise<unknown> }).makeFigure1();
