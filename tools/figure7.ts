// Figure 7 recipe (paper, "epoch"): the E_R . M_L section of Figs. 1 and 4 (C_ref = 3.11) swept over four weeks of
// epochs in the ER3BP, HR4BP, QHR4BP-ecc and HFEM, and over z0 and psi3 in the CR3BP. Output: the numbers
// (epoch_data.json, drawn by paper/epoch_figure.ts) and a strip of HFEM class maps at four epochs (epoch_maps.svg).
import { runMap, displayIndex, type MapState } from '../src/core/mapEngine';
import { edgePieces, widest } from '../src/core/boundary';
import { sectionOpts } from '../src/core/icmap';
import { NAMES, COLORS } from '../src/core/symbols';
import { TSTAR_DAYS } from '../src/core/constants';
import { buildModel, epochInfo } from '../src/core/modelSetup';
import { makeDyn, ECC, SMA, type ModelKind } from '../src/core/models';
import { isoToTdb, tdbToIso } from '../src/core/mission';
import { buildLegend, type Legend } from '../src/ui/palette';
import { mapFigure, exportFigure, loadFonts, STYLE0, type FigStyle, type LegendItem } from '../src/ui/figure';
import { panelOf, countsOf } from '../src/ui/figData';
import { APP_VERSION } from '../src/core/record';

const q = new URLSearchParams(location.search);
const SPEC = {
  C: 3.11, section: ['E_R', 'M_L'], epoch0: '2025-12-04T17:09:00', days: 30, window: [162, 224, 362, 432],
  stepDays: +(q.get('step') ?? 2), spanDays: 28, levels: +(q.get('levels') ?? 4), stripLevels: +(q.get('strip') ?? 5), stripDays: [0, 7, 14, 21],
  z0: [0, 0.005, 0.01, 0.02, 0.04], psi3: [0, 2, 5, 10, 20],
  design: 'E_R M_L M_B1 M_B2 M_T2 M_T1 M_L E_R',
};
const KINDS: ModelKind[] = ['er3bp', 'hr4bp', 'qhr4bp_ecc', 'hfem'];
const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];
const NOT_TRAJ = new Set(['forbidden', 'outgoing']);
const ending = (w: string) => { const t = w.split(' ').filter(Boolean); return t[t.length - 1] ?? ''; };
const GROUP = (w: string) => { const e = ending(w); return e === 'E_R' || e === 'E_T' || e === 'E_B' ? 'earth' : e === 'M_C*' ? 'impact' : e.startsWith('X_') ? 'exit' : e === 'M_*' ? 'lunar' : 'other'; };

async function make(say: (s: string) => void) {
  await loadFonts();
  const user = SPEC.section.map(idOf), [src, tgt] = user, C = SPEC.C;
  const piece = widest(edgePieces(src, tgt, C))!, win = { p1a: SPEC.window[0], p1b: SPEC.window[1], p2a: SPEC.window[2], p2b: SPEC.window[3] };
  const jd0 = isoToTdb(SPEC.epoch0, 'TDB'), tEnd = SPEC.days / TSTAR_DAYS;
  const run = async (kind: ModelKind, jd: number, levels: number, slice: { z: number; psi3: number }, tag: string) => {
    const params = await buildModel(kind, jd, SPEC.days, null), dyn = makeDyn(params);
    const h = runMap({ C, tEnd, user, userB: [], piece, sopt: sectionOpts(kind, dyn, { mapping: 'rate', ...slice }), axes: 'spsi', fixed: { s: 0, psi2: 0 }, win, base: 12, levels,
      model: params, modelKey: kind === 'cr3bp' ? `cr3bp` : `${kind}@${jd.toFixed(5)}@h${SPEC.days}` }, (_s, m) => say(`${tag}: ${m}`));
    return h.promise as Promise<MapState>;
  };
  const keysOf = (st: MapState, lg: Legend) => { const n = st.n1, a = new Array<string | null>(n * n).fill(null); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined; if (r) a[j * n + i] = lg.keyOf(r); } return a; };
  const stats = (K: (string | null)[], R: (string | null)[] | null) => {
    let t = 0, d = 0, s = 0, tr = 0; const g: Record<string, number> = { earth: 0, impact: 0, exit: 0, lunar: 0, other: 0 };
    for (let k = 0; k < K.length; k++) {
      const x = K[k]; if (!x || NOT_TRAJ.has(x)) continue;
      t++; g[GROUP(x)]++; if (x === SPEC.design) d++;
      if (R) { const y = R[k]; if (y && !NOT_TRAJ.has(y)) { tr++; if (x === y) s++; } }
    }
    return { cells: t, share: Object.fromEntries(Object.entries(g).map(([k, v]) => [k, 100 * v / t])), design_pct: 100 * d / t, same_as_ref_pct: R ? 100 * s / tr : null };
  };
  // epoch sweep
  const offs = Array.from({ length: Math.floor(SPEC.spanDays / SPEC.stepDays) + 1 }, (_, k) => k * SPEC.stepDays);
  const states: Record<string, MapState[]> = {};
  for (const kind of KINDS) { states[kind] = []; for (const d of offs) states[kind].push(await run(kind, jd0 + d, SPEC.levels, { z: 0, psi3: 0 }, `${kind} +${d} d`)); }
  // out-of-plane (CR3BP)
  const zs: MapState[] = [], ps: MapState[] = [];
  for (const z of SPEC.z0) zs.push(await run('cr3bp', jd0, SPEC.levels, { z, psi3: 0 }, `CR3BP z0 = ${z}`));
  for (const a of SPEC.psi3) ps.push(await run('cr3bp', jd0, SPEC.levels, { z: 0, psi3: a }, `CR3BP psi3 = ${a}`));
  const all = [...Object.values(states).flat(), ...zs, ...ps];
  const lg = buildLegend([...countsOf(all).keys()], countsOf(all), 'classes', false, user, [], { maxClasses: 1e6, depth: 0, highlight: null });
  const sweep = [];
  for (const kind of KINDS) {
    const K = states[kind].map((s) => keysOf(s, lg)), R = K[0];
    for (let m = 0; m < offs.length; m++) {
      const jd = jd0 + offs[m], E = await epochInfo(jd);
      sweep.push({ model: kind, day: offs[m], epoch: tdbToIso(jd, false), f0_deg: E.f0 * 180 / Math.PI, theta2_hr_deg: E.hrPhase * 360, em_km_er3bp: SMA * (1 - ECC * ECC) / (1 + ECC * Math.cos(E.f0)), ...stats(K[m], R) });
    }
  }
  const Kz = zs.map((s) => keysOf(s, lg)), Kp = ps.map((s) => keysOf(s, lg));
  const outOfPlane = { z0: SPEC.z0.map((z, i) => ({ z0: z, ...stats(Kz[i], Kz[0]) })), psi3: SPEC.psi3.map((a, i) => ({ psi3_deg: a, ...stats(Kp[i], Kp[0]) })) };
  // strip: HFEM class maps at four epochs, colored by where the class ends (as Fig. 4)
  const strip: MapState[] = [];
  for (const d of SPEC.stripDays) strip.push(await run('hfem', jd0 + d, SPEC.stripLevels, { z: 0, psi3: 0 }, `HFEM strip +${d} d`));
  const lgS = buildLegend([...countsOf(strip).keys()], countsOf(strip), 'classes', false, user, [], { maxClasses: 1e6, depth: 0, highlight: null });
  const KS = strip.map((s) => keysOf(s, lgS));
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
  const area = new Map<string, number>(); for (const K of KS) for (const x of K) if (x && !NOT_TRAJ.has(x)) area.set(x, (area.get(x) ?? 0) + 1);
  const SH = [0, 0.35, -0.35, 0.6, -0.55, 0.18, -0.18, 0.48, -0.45, 0.25, -0.25, 0.7, -0.65];
  const shadeOf = (c: number[], t: number) => (t < 0 ? c.map((v) => v + (255 - v) * -t) : c.map((v) => v * (1 - 0.65 * t))).map(Math.round);
  const colorOf = new Map<string, number[]>(), nFam = FAM.map(() => 0);
  for (const [w] of [...area].sort((a, b) => b[1] - a[1])) { const f = famOf(w); colorOf.set(w, w === SPEC.design ? [22, 163, 74] : shadeOf(FAM[f].rgb, SH[nFam[f] % SH.length])); nFam[f]++; }
  const panels = strip.map((s, k) => panelOf(s, lgS, { title: `HFEM, ${tdbToIso(jd0 + SPEC.stripDays[k], false).slice(0, 10)} (+${SPEC.stripDays[k]} d)` }, (i, j) => { const x = KS[k][j * s.n1 + i]; return x && colorOf.has(x) ? colorOf.get(x)! : null; }));
  const items: LegendItem[] = [...FAM.map((F, f) => ({ label: F.name, rgb: F.rgb })).filter((_, f) => nFam[f] > 0), { label: 'design itinerary of Fig. 1, E_R . M_L M_B1 M_B2 M_T2 M_T1 M_L E_R', rgb: [22, 163, 74] }];
  const st: FigStyle = { ...STYLE0, widthMm: 180, fontPt: 7, legend: 'below', title: '', allClasses: false, legendMax: 20, legendOrder: 'area' };
  const fig = mapFigure(panels, items, st, piece.shape.label, 'ψ₂ [deg]', 4);
  const data = { figure: 'epoch', app_version: APP_VERSION, spec: SPEC, grid: `${states.er3bp[0].n1} x ${states.er3bp[0].n1}`, sweep, outOfPlane,
    strip: SPEC.stripDays.map((d, k) => ({ day: d, ...stats(KS[k], KS[0]) })) };
  return { fig, data };
}

const msg = document.getElementById('msg')!;
(window as unknown as { makeFigure7: () => Promise<unknown> }).makeFigure7 = async () => {
  const r = await make((s) => { msg.textContent = s; console.log(s); });
  await exportFigure(r.fig, 'svg', 'epoch_maps', 600);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 1)], { type: 'application/json' })); a.download = 'epoch_data.json'; a.click();
  msg.textContent = 'done';
  return 'ok';
};
document.getElementById('go')!.onclick = () => (window as unknown as { makeFigure7: () => Promise<unknown> }).makeFigure7();
