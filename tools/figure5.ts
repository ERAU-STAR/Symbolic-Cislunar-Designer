// Figure 5 recipe (paper): mission trajectories in the symbolic description. For each mission: the ballistic arc
// (reference trajectory) over the partition, its entry state on the HFEM class map of the entry section, and the
// itinerary of the entry state in the six models (propagated from the same section state, as the Missions panel's
// "Use" does). Reference data: public/data/missions (Artemis II OEM, KPLO Horizons vectors).
import { runMap, displayIndex, type MapState } from '../src/core/mapEngine';
import { endingPalette } from './endingColors';
import { sectionStateOn } from '../src/core/boundary';
import { sectionOpts } from '../src/core/icmap';
import { propagate } from '../src/core/cr3bp';
import { NAMES } from '../src/core/symbols';
import { TSTAR_DAYS } from '../src/core/constants';
import { buildModel } from '../src/core/modelSetup';
import { makeDyn, type ModelKind } from '../src/core/models';
import { parseMission, processMission, isoToTdb, tdbToIso, type Mission, type Crossing } from '../src/core/mission';
import { classWord, dotWord } from '../src/core/words';
import { classEnd } from '../src/core/cr3bp';
import { buildLegend } from '../src/ui/palette';
import { mapFigure, trajFigure, compose, exportFigure, loadFonts, STYLE0, PT_PER_MM, type FigStyle } from '../src/ui/figure';
import { panelOf, legendItems, countsOf } from '../src/ui/figData';
import { APP_VERSION } from '../src/core/record';

interface MSpec { key: string; label: string; file: string; scale: string; entry: string; arc: [string, string]; src: string; tgt: string; half: [number, number]; view: 'moon' | 'earth-moon' }
const HK = +(new URLSearchParams(location.search).get('kplohalf') ?? 0.5);
const MISSIONS: MSpec[] = [
  { key: 'artemis2', label: 'Artemis II', file: 'Artemis_II_OEM.txt', scale: 'UTC', entry: '2026-04-05T01:06:48.8', arc: ['2026-04-03T00:06:00', '2026-04-10T12:00:00'], src: 'E_R', tgt: 'M_L', half: [8, 10], view: 'moon' },
  { key: 'kplo', label: 'KPLO', file: 'KPLO_horizons.txt', scale: 'TDB', entry: '2022-11-28T18:14:26', arc: ['2022-11-15T19:52:00', '2022-12-16T15:52:00'], src: 'X_B', tgt: 'M_R', half: [HK, 1.25 * HK], view: 'moon' },
];
const q = new URLSearchParams(location.search);
const ONLY = q.get('only'), LEVELS = +(q.get('levels') ?? 5), DAYS = +(q.get('days') ?? 25);
const KINDS: ModelKind[] = ['cr3bp', 'er3bp', 'hr4bp', 'qhr4bp_ecc', 'qhr4bp_inc', 'hfem'];
const SHORT: Record<string, string> = { cr3bp: 'CR3BP', er3bp: 'ER3BP', hr4bp: 'HR4BP', qhr4bp_ecc: 'QHR4BP-ecc', qhr4bp_inc: 'QHR4BP-inc', hfem: 'HFEM' };
const MCOL: Record<string, string> = { cr3bp: '#6b7280', er3bp: '#2563eb', hr4bp: '#f59e0b', qhr4bp_ecc: '#16a34a', qhr4bp_inc: '#9333ea', hfem: '#dc2626' };
const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];

async function oneMission(ms: MSpec, say: (s: string) => void) {
  const text = await (await fetch(`${import.meta.env.BASE_URL}data/missions/${ms.file}`)).text();
  const M: Mission = await processMission(parseMission(text, ms.label), { onProgress: (s) => say(`${ms.label}: ${s}`) });
  const jdE = isoToTdb(ms.entry, ms.scale), jdA = isoToTdb(ms.arc[0], ms.scale), jdB = isoToTdb(ms.arc[1], ms.scale);
  const src = idOf(ms.src), tgt = idOf(ms.tgt);
  const cands = M.crossings.filter((c) => c.src === src && c.tgt === tgt && c.piece);
  if (!cands.length) throw new Error(`${ms.label}: no ${ms.src} . ${ms.tgt} crossing`);
  const c: Crossing = cands.reduce((a, b) => (Math.abs(b.jd - jdE) < Math.abs(a.jd - jdE) ? b : a));
  const slice = { mapping: 'rate' as const, z: c.z, psi3: c.psi3 }, tEnd = DAYS / TSTAR_DAYS;
  // HFEM class map around the entry state
  const win = { p1a: c.s - ms.half[0], p1b: c.s + ms.half[0], p2a: c.psi2 - ms.half[1], p2b: c.psi2 + ms.half[1] };
  const P0 = await buildModel('hfem', c.jd, DAYS, null), D0 = makeDyn(P0);
  const h = runMap({ C: c.C, tEnd, user: [src, tgt], userB: [], piece: c.piece!, sopt: sectionOpts('hfem', D0, slice), axes: 'spsi', fixed: { s: 0, psi2: 0 }, win, base: 12, levels: LEVELS,
    model: P0, modelKey: `hfem@${c.jd.toFixed(5)}@h${DAYS}` }, (_s, m) => say(`${ms.label} HFEM map: ${m}`));
  const st: MapState = await h.promise;
  const lg = buildLegend([...countsOf([st]).keys()], countsOf([st]), 'classes', false, [src, tgt], [], { maxClasses: 8, depth: 0, highlight: null });
  // the entry state in the six models
  const runs = [];
  for (const kind of KINDS) {
    say(`${ms.label}: ${SHORT[kind]}`);
    const params = await buildModel(kind, c.jd, DAYS, null), dyn = makeDyn(params);
    const s0 = sectionStateOn(c.piece!, c.s, c.psi2, c.C, sectionOpts(kind, dyn, slice))!;
    const r = propagate(s0, { tEnd, C: c.C, dyn, record: true, hMax: 0.005 });
    const tok = Array.from(r.tokens), word = classWord(tok, r.status, false);
    const k = classEnd(tok), tCut = k >= 0 && r.times ? r.times[k] + 1.5 / TSTAR_DAYS : r.tEnd;
    const m = r.t!.findIndex((t) => t > tCut), P = r.P!.slice(0, m < 0 ? undefined : m);
    const ws = dotWord(word, 1).split(' '), short = ws.length > 10 ? `${ws.slice(0, 9).join(' ')} … (${word.endsWith('M_*') ? `still lunar at ${DAYS} d` : `${ws.length - 2} symbols`})` : ws.join(' ');
    runs.push({ kind, word: short, raw: word, full: dotWord(word, 1), x: P.map((p) => p[0]), y: P.map((p) => p[1]), status: r.status, days: (k >= 0 && r.times ? r.times[k] : r.tEnd) * TSTAR_DAYS });
  }
  // the reference arc in the pulsating frame
  const idx = M.jd.map((j, i) => [j, i] as const).filter(([j]) => j >= jdA && j <= jdB).map(([, i]) => i);
  const arc = { x: idx.map((i) => M.puls[i][0]), y: idx.map((i) => M.puls[i][1]) }, start = idx.findIndex((i) => M.jd[i] >= c.jd);
  return { ms, c, st, lg, runs, arc, start, burns: M.burns.map((b) => ({ utc_or_tdb: tdbToIso(b.jd), dv_mps: +b.mag.toFixed(3) })) };
}

async function make(say: (s: string) => void) {
  await loadFonts();
  const out = [];
  for (const ms of MISSIONS.filter((m) => !ONLY || m.key === ONLY)) out.push(await oneMission(ms, say));
  say('drawing…');
  const W = 180, half = (W - 4) / 2, base: FigStyle = { ...STYLE0, fontPt: 7, widthMm: half, legend: 'below', title: '', lines: true, pick: false, marks: false, labels: true, labelMin: 0.0003 };
  const parts: { svg: ReturnType<typeof trajFigure>; x: number; y: number; letter?: string }[] = [];
  const gap = 4 * PT_PER_MM; let y = 0;
  out.forEach((o, k) => {
    const wA = 80, wB = W - wA - 4;
    const A = trajFigure({ C: o.c.C, x: o.arc.x, y: o.arc.y, start: Math.max(0, o.start), wordLine: `${o.ms.label} arc · entry ${tdbToIso(o.c.jd, false).replace('T', ' ')} TDB · C_ref = ${o.c.C.toFixed(3)}` },
      { ...base, widthMm: wA, view: 'earth-moon', regions: 'pale', legend: 'none' }, NAMES);
    // class map colored by where each class ends; the class of the entry state (captured: every class still in
    // the lunar region at the horizon) in green
    const n = o.st.n1, K: (string | null)[] = new Array(n * n).fill(null);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = displayIndex(o.st, i, j), r = q >= 0 ? o.st.res.get(q) : undefined; if (r) K[j * n + i] = o.lg.keyOf(r); }
    const entry = o.runs.find((r) => r.kind === 'hfem')!.raw, captured = entry.endsWith('M_*');
    const pal = endingPalette([K], captured
      ? { test: (w) => w.endsWith('M_*'), label: `still lunar at ${DAYS} d (as ${o.ms.label})` }
      : { test: (w) => w === entry, label: `${o.ms.label} entry class` });
    const P = panelOf(o.st, o.lg, { title: `HFEM class map, ${o.ms.src} . ${o.ms.tgt} section`, points: [{ u: o.c.s, v: o.c.psi2, label: '★', color: '#000' }] },
      (i, j) => { const x = K[j * n + i]; return x && pal.colorOf.has(x) ? pal.colorOf.get(x)! : null; });
    const B = mapFigure([P], [...pal.items, ...legendItems(o.lg, {}).filter((e) => /velocity away|forbidden/.test(e.label))], { ...base, widthMm: wB, legend: 'right' }, o.c.piece!.shape.label, 'ψ₂ [deg]');
    parts.push({ svg: A, x: 0, y, letter: String.fromCharCode(97 + k) }, { svg: B, x: A.W + gap, y });
    y += Math.max(A.H, B.H) + gap;
  });
  // c: the entry state in the six models
  const cs = out.map((o) => trajFigure({ C: o.c.C, x: o.runs[5].x, y: o.runs[5].y, start: 0, noExtraLegend: true,
    extra: o.runs.map((r) => ({ x: r.x, y: r.y, color: MCOL[r.kind], label: SHORT[r.kind] })),
    notes: o.runs.map((r) => ({ text: `${SHORT[r.kind]}: ${r.word}`, color: MCOL[r.kind] })) }, { ...base, view: 'moon', regions: 'pale', legend: 'none' }, NAMES));
  const fig = compose(parts);
  // the six-model itineraries as a separate figure, one panel per mission
  const figC = compose(cs.map((C, k) => ({ svg: C, x: k * (C.W + gap), y: 0, letter: String.fromCharCode(97 + k) })));
  const record = { figure: 'missions', app_version: APP_VERSION, horizon_days: DAYS, missions: out.map((o) => ({ mission: o.ms, entry: { jd_tdb: o.c.jd, iso_tdb: tdbToIso(o.c.jd), psi1_deg: o.c.s, psi2_deg: o.c.psi2, z: o.c.z, psi3_deg: o.c.psi3, C_ref: o.c.C, section: o.c.piece!.shape.id },
    itineraries: Object.fromEntries(o.runs.map((r) => [r.kind, { word: r.full, status: r.status, class_end_days: +r.days.toFixed(3) }])), burns: o.burns })) };
  return { fig, figC, record };
}

const msg = document.getElementById('msg')!;
(window as unknown as { makeFigure5: () => Promise<unknown> }).makeFigure5 = async () => {
  const r = await make((s) => { msg.textContent = s; console.log(s); });
  document.getElementById('out')!.innerHTML = r.fig.toString();
  for (const f of ['pdf', 'png', 'svg'] as const) { await exportFigure(r.fig, f, 'missions', 600); await exportFigure(r.figC, f, 'missions-models', 600); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r.record, null, 1)], { type: 'application/json' })); a.download = 'missions.json'; a.click();
  msg.textContent = 'done';
  return r.record.missions.map((m) => ({ mission: m.mission.label, entry: m.entry, it: m.itineraries }));
};
document.getElementById('go')!.onclick = () => (window as unknown as { makeFigure5: () => Promise<unknown> }).makeFigure5();
