// "AAS figures" tab of the Lab: Figs. 7b, 8, 9, 11 of AAS 27-530 (graph only) next to their flux-weighted
// counterparts from the library, at the C chosen with the slider.
import { useMemo, useState } from 'react';
import { ORDER, ORDER_NAMES, activationMatrix, topological, empirical, reciprocalEdges, edgeKey, hTopCurve } from '../core/matrices';
import { REGIME_COLORS, NAMES, ID, css } from '../core/symbols';
import { libCs, fmtC, OUT, rOutText, outcomeName, type Mode, type ProbLibrary } from '../core/flux';
import { LineChart, ExportButtons } from './LabCharts';

function turbo(x: number) {
  const t = Math.max(0, Math.min(1, x));
  const r = 0.13572138 + t * (4.6153926 + t * (-42.66032258 + t * (132.13108234 + t * (-152.94239396 + t * 59.28637943))));
  const g = 0.09140261 + t * (2.19418839 + t * (4.84296658 + t * (-14.18503333 + t * (4.27729857 + t * 2.82956604))));
  const b = 0.1066733 + t * (12.64194608 + t * (-60.58204836 + t * (110.36276771 + t * (-89.90310912 + t * 27.34824973))));
  const f = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
const diverge = (v: number, vmax: number) => {
  const a = Math.min(1, Math.abs(v) / vmax);
  return v >= 0 ? `rgba(29,78,216,${0.1 + 0.85 * a})` : `rgba(220,38,38,${0.1 + 0.85 * a})`;
};

const CELL = 17, ML = 40, MT = 6;
const lab = (n: string) => n.replace('_', '');

function Matrix({ title, cell, tip, extra, note, legend, exportName }: {
  title: string; cell: (i: number, j: number) => { fill: string; opacity?: number } | null; tip: (i: number, j: number) => string;
  extra?: { name: string; cell: (i: number) => { fill: string } | null; tip: (i: number) => string }; note?: string;
  legend: 'prob' | 'regime' | 'diff'; exportName: string;
}) {
  const nc = 14 + (extra ? 1 : 0), w = Math.max(ML + CELL * nc + 6, 300), gy = MT + CELL * 14 + 44, h = gy + 26;
  return (
    <figure className="lab-chart mat">
      <figcaption>{title}<ExportButtons name={exportName} /></figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title}>
        <MatrixLegend kind={legend} x={ML} y={gy} />
        {ORDER_NAMES.map((n, i) => <text key={`r${n}`} x={ML - 4} y={MT + (13 - i) * CELL + 12} textAnchor="end" fontSize={9} fill="#334155">{lab(n)}</text>)}
        {[...ORDER_NAMES, ...(extra ? [extra.name] : [])].map((n, j) => (
          <text key={`c${n}`} x={0} y={0} fontSize={9} fill="#334155" textAnchor="end" transform={`translate(${ML + j * CELL + CELL / 2 + 3},${MT + 14 * CELL + 6}) rotate(-60)`}>{lab(n)}</text>
        ))}
        {ORDER.map((_, i) => ORDER.map((__, j) => {
          const c = cell(i, j), y = MT + (13 - i) * CELL, x = ML + j * CELL;
          return <rect key={`${i}-${j}`} x={x} y={y} width={CELL - 1} height={CELL - 1} fill={c ? c.fill : '#f8fafc'} opacity={c?.opacity ?? 1}><title>{tip(i, j)}</title></rect>;
        }))}
        {extra && ORDER.map((_, i) => {
          const c = extra.cell(i);
          return <rect key={`x${i}`} x={ML + 14 * CELL + 2} y={MT + (13 - i) * CELL} width={CELL - 1} height={CELL - 1} fill={c ? c.fill : '#f8fafc'}><title>{extra.tip(i)}</title></rect>;
        })}
      </svg>
      {note && <div className="dim mat-note">{note}</div>}
    </figure>
  );
}

function MatrixLegend({ kind, x, y }: { kind: 'prob' | 'regime' | 'diff'; x: number; y: number }) {
  if (kind === 'regime') return (
    <g>{REGIME_COLORS.map((c, k) => <g key={k}><rect x={x + k * 26} y={y} width={10} height={10} fill={css(c)} /><text x={x + k * 26 + 12} y={y + 9} fontSize={8} fill="#334155">{`G${k + 1}`}</text></g>)}</g>
  );
  const n = 40, bw = 3.6;
  return (
    <g>
      {Array.from({ length: n }, (_, k) => {
        const t = k / (n - 1);
        return <rect key={k} x={x + 18 + k * bw} y={y} width={bw + 0.3} height={9} fill={kind === 'prob' ? turbo(t) : diverge(2 * t - 1, 1)} />;
      })}
      <text x={x + 14} y={y + 8} fontSize={8} textAnchor="end" fill="#334155">{kind === 'prob' ? '0' : '−60%'}</text>
      <text x={x + 22 + n * bw} y={y + 8} fontSize={8} fill="#334155">{kind === 'prob' ? '100%' : '+60%'}</text>
    </g>
  );
}

function Colorbar({ max, label }: { max: number; label: string }) {
  return (
    <div className="cbar">
      <span>0</span>
      <div style={{ background: `linear-gradient(90deg, ${Array.from({ length: 11 }, (_, k) => turbo(k / 10)).join(',')})` }} />
      <span>{(100 * max).toFixed(0)}%</span>
      <span className="dim">{label}</span>
    </div>
  );
}

function Bars({ title, edges, a, b, aName, bName, exportName }: { title: string; edges: [number, number][]; a: (k: string) => number | undefined; b: (k: string) => number | undefined; aName: string; bName: string; exportName: string }) {
  const W = 920, H = 240, ml = 46, mb = 72, mt = 10;
  const vals = edges.flatMap(([x, y]) => [a(edgeKey(x, y)), b(edgeKey(x, y))]).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const vmax = Math.max(0.05, ...vals) * 1.08;
  const bw = (W - ml - 10) / edges.length, Y = (v: number) => mt + (1 - v / vmax) * (H - mt - mb);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => +(f * vmax).toPrecision(2));
  return (
    <figure className="lab-chart wide">
      <figcaption>{title}<ExportButtons name={exportName} /></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        {ticks.map((t) => <g key={t}><line x1={ml} x2={W - 10} y1={Y(t)} y2={Y(t)} stroke="#eef2f7" /><text x={ml - 5} y={Y(t) + 4} fontSize={10} textAnchor="end" fill="#64748b">{t}</text></g>)}
        {edges.map(([x, y], k) => {
          const key = edgeKey(x, y), va = a(key), vb = b(key), x0 = ml + k * bw;
          return (
            <g key={key}>
              {va !== undefined && <rect x={x0 + bw * 0.12} y={Y(va)} width={bw * 0.36} height={Y(0) - Y(va)} fill="#94a3b8"><title>{`${NAMES[x]}–${NAMES[y]} · ${aName}: ${va.toFixed(4)}`}</title></rect>}
              {vb !== undefined && <rect x={x0 + bw * 0.5} y={Y(vb)} width={bw * 0.36} height={Y(0) - Y(vb)} fill="#1d4ed8"><title>{`${NAMES[x]}–${NAMES[y]} · ${bName}: ${vb.toFixed(4)}`}</title></rect>}
              <text x={0} y={0} fontSize={9} fill="#334155" textAnchor="end" transform={`translate(${x0 + bw / 2 + 3},${H - mb + 8}) rotate(-60)`}>{`${lab(NAMES[x])}–${lab(NAMES[y])}`}</text>
            </g>
          );
        })}
        <rect x={W - 250} y={mt} width={10} height={10} fill="#94a3b8" /><text x={W - 236} y={mt + 9} fontSize={11} fill="#334155">{aName}</text>
        <rect x={W - 250} y={mt + 16} width={10} height={10} fill="#1d4ed8" /><text x={W - 236} y={mt + 25} fontSize={11} fill="#334155">{bName}</text>
      </svg>
    </figure>
  );
}

function MemoryPanel({ emp, topo, cur, setCur }: { emp: ReturnType<typeof empirical>; topo: ReturnType<typeof topological>; cur: number; setCur: (v: number) => void }) {
  const regions = ORDER.filter((id) => emp.byEdge.has(id));
  const rows0 = (emp.byEdge.get(cur) ?? []).slice().sort((a, b) => b.flux - a.flux);
  const F = rows0.reduce((s2, r) => s2 + r.flux, 0);
  const avg = new Map<number, number>();
  for (const r of rows0) for (const [k, p] of r.next) avg.set(k, (avg.get(k) ?? 0) + (r.flux / F) * p);
  const ci = ORDER.indexOf(cur);
  const parry = new Map<number, number>(ORDER.map((id, j) => [id, topo.P[ci][j]] as [number, number]).filter(([, p]) => p > 0));
  const cols = [...ORDER, OUT].filter((k) => avg.has(k) || parry.has(k) || rows0.some((r) => r.next.has(k)));
  const rows: { label: string; m: Map<number, number>; sep?: boolean }[] = [
    ...rows0.map((r) => ({ label: `from ${r.from === OUT ? `X* (in from r = ${rOutText()})` : r.from === ID.EC ? 'E_C (Earth surface)' : r.from === ID.MC ? 'M_C (Moon surface)' : lab(NAMES[r.from])} (${(100 * r.flux / F).toFixed(0)}% of flux)`, m: r.next })),
    { label: 'all, flux-weighted (Fig. 11 row)', m: avg, sep: true },
    { label: 'Parry (any history)', m: parry },
  ];
  const cw = 46, rh = 22, ml = 200, w = ml + cw * cols.length + 4, h = 22 + rh * rows.length + 6;
  return (
    <figure className="lab-chart wide">
      <figcaption>Memory · where the trajectory came from changes where it goes next
        <select className="inline-sel" value={cur} onChange={(e) => setCur(+e.target.value)}>
          {regions.map((id) => <option key={id} value={id}>current region {NAMES[id]}</option>)}
        </select>
        <ExportButtons name={`memory_${NAMES[cur]}_C${fmtC(emp.C)}`} />
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="memory panel" style={{ maxWidth: w * 1.25 }}>
        {cols.map((k, j) => <text key={k} x={ml + j * cw + cw / 2} y={14} textAnchor="middle" fontSize={10} fill="#334155">{lab(outcomeName(k, cur))}</text>)}
        {rows.map((r, i) => (
          <g key={r.label}>
            {r.sep && <line x1={4} x2={w - 4} y1={22 + i * rh - 1} y2={22 + i * rh - 1} stroke="#94a3b8" />}
            <text x={ml - 6} y={22 + i * rh + 15} textAnchor="end" fontSize={10} fill="#334155">{r.label}</text>
            {cols.map((k, j) => {
              const p = r.m.get(k) ?? 0;
              return (
                <g key={k}>
                  <rect x={ml + j * cw} y={22 + i * rh} width={cw - 2} height={rh - 2} fill={p > 0 ? turbo(p) : '#f8fafc'}><title>{`${r.label}, next ${outcomeName(k, cur)}: ${(100 * p).toFixed(1)}%`}</title></rect>
                  {p >= 0.005 && <text x={ml + j * cw + cw / 2 - 1} y={22 + i * rh + 14} textAnchor="middle" fontSize={9} fill={p > 0.2 && p < 0.75 ? '#0f172a' : '#fff'}>{(100 * p).toFixed(0)}</text>}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <div className="dim mat-note">Rows that differ from each other mean the history matters; the Fig. 11 row averages them. Parry is a first-order chain, so its row is the same whatever the history.</div>
    </figure>
  );
}

export function LabMatrices({ lib, mode }: { lib: ProbLibrary | null; mode: Mode }) {
  const Cs = libCs(lib, mode);
  const [ci, setCi] = useState(0);
  const [sinks, setSinks] = useState(true);
  const [show, setShow] = useState<'emp' | 'diff'>('emp');
  const [cur, setCur] = useState<number>(ID.ER);
  const [fig9, setFig9] = useState<'decomp' | 'paper'>('decomp');
  const [fade, setFade] = useState(true);
  const C = Cs[Math.min(ci, Cs.length - 1)];
  const act = useMemo(() => activationMatrix(), []);
  const topo = useMemo(() => (C !== undefined ? topological(C, sinks) : null), [C, sinks]);
  const emp = useMemo(() => (lib && C !== undefined ? empirical(lib.entries.filter((e) => e.mode === mode && e.C === C), C) : null), [lib, mode, C]);
  const allEmp = useMemo(() => (lib ? Cs.map((c) => empirical(lib.entries.filter((e) => e.mode === mode && e.C === c), c)) : []), [lib, mode, Cs.join(',')]);
  const curve0 = useMemo(() => hTopCurve(false, Math.max(3.2, ...(Cs.length ? [Cs[0] + 0.005] : [])), Math.min(2.95, ...(Cs.length ? [Cs[Cs.length - 1] - 0.005] : []))), [Cs.join(',')]);
  const curve = useMemo(() => hTopCurve(sinks, Math.max(3.2, ...(Cs.length ? [Cs[0] + 0.005] : [])), Math.min(2.95, ...(Cs.length ? [Cs[Cs.length - 1] - 0.005] : []))), [sinks, Cs.join(',')]);
  if (!Cs.length || C === undefined || !topo || !emp) return <p className="dim">No {mode === 'planar' ? 'planar' : 'out-of-plane'} results yet: compute some C values first.</p>;
  const pmax = 1;
  const xLo = Math.min(...Cs, 2.95) - 0.003, xHi = Math.max(...Cs, 3.2) + 0.003;
  const regEdges = reciprocalEdges(9);
  const isSink = (k: number) => ORDER[k] === ID.EC || ORDER[k] === ID.MC;
  const rowSink = (i: number) => sinks && isSink(i);

  return (
    <div className="lab-mats">
      <div className="row wrap mat-controls">
        <div className="cslide">
          <span>C = <b>{fmtC(C)}</b> · G({topo.regime})</span>
          <input type="range" min={0} max={Cs.length - 1} step={1} value={Math.min(ci, Cs.length - 1)} onChange={(e) => setCi(+e.target.value)} />
        </div>
        <span className="dim">{Cs.length} computed C values (slider steps through them; energy increases →)</span>
        <label className="inline"><input type="checkbox" checked={sinks} onChange={(e) => setSinks(e.target.checked)} /> E_C, M_C as sinks</label>
        <label className="inline"><input type="checkbox" checked={fade} onChange={(e) => setFade(e.target.checked)} /> fade transitions not yet active (off: paper Fig. 7b)</label>
      </div>

      <div className="mat-row">
        <Matrix title="Fig. 7b · first active regime (graph)" note={fade ? "faded: not yet active at this C" : "all regimes, as in the paper"} legend="regime" exportName={`fig7b_activation_C${fmtC(C)}`}
          cell={(i, j) => {
            const r = act[i][j];
            if (!r || rowSink(i)) return null;
            return { fill: css(REGIME_COLORS[r - 1]), opacity: !fade || r <= topo.regime ? 1 : 0.13 };
          }}
          tip={(i, j) => `${ORDER_NAMES[i]} ${ORDER_NAMES[j]}: ${act[i][j] && !rowSink(i) ? `G(${act[i][j]})` : 'never'}`} />
        <Matrix title={`Fig. 11 · Parry (max-entropy)${sinks ? ', sinks' : ''}`} legend="prob" exportName={`fig11_parry${sinks ? '_sinks' : ''}_C${fmtC(C)}`}
          cell={(i, j) => (topo.P[i][j] > 0 ? { fill: turbo(topo.P[i][j] / pmax) } : null)}
          tip={(i, j) => `P(${ORDER_NAMES[j]} | ${ORDER_NAMES[i]}) = ${(100 * topo.P[i][j]).toFixed(1)}%`} />
        {show === 'emp' ? (
          <Matrix title="Flux-weighted (CR3BP trajectories)" note={`each sample followed until it enters a new region; column X*: escape beyond r = ${rOutText()} from that exterior region (X_L*, X_T*, X_B*); E_C, M_C columns: impacts (E_C*, M_C*)${emp.unresolved > 0 ? ` · ${(100 * emp.unresolved).toFixed(3)}% left out (no new region in time)` : ''}`} legend="prob" exportName={`fig11_flux_${mode}_C${fmtC(C)}`}
            extra={{ name: 'X*', cell: (i) => (emp.Pout[i] > 0 ? { fill: turbo(emp.Pout[i] / pmax) } : null), tip: (i) => `P(${ORDER_NAMES[i]}* | ${ORDER_NAMES[i]}) = ${(100 * emp.Pout[i]).toFixed(1)}% (escape beyond r = ${rOutText()})` }}
            cell={(i, j) => (emp.P[i][j] > 0 ? { fill: turbo(emp.P[i][j] / pmax) } : null)}
            tip={(i, j) => `P(${ORDER_NAMES[j]} | ${ORDER_NAMES[i]}) = ${(100 * emp.P[i][j]).toFixed(1)}%`} />
        ) : (
          <Matrix title="Flux-weighted − Parry" note="blue: dynamics more likely than the graph baseline; red: less" legend="diff" exportName={`fig11_difference_${mode}_C${fmtC(C)}`}
            cell={(i, j) => { const d = emp.P[i][j] - topo.P[i][j]; return emp.w[i] > 0 && (emp.P[i][j] > 0 || topo.P[i][j] > 0) ? { fill: diverge(d, 0.6) } : null; }}
            tip={(i, j) => `P(${ORDER_NAMES[j]} | ${ORDER_NAMES[i]}) = ${(100 * emp.P[i][j]).toFixed(1)}% vs Parry ${(100 * topo.P[i][j]).toFixed(1)}%`} />
        )}
      </div>
      <div className="row wrap">
        <Colorbar max={pmax} label="probability of the next distinct region (row = current region)" />
        <div className="seg">
          <button className={show === 'emp' ? 'on' : ''} onClick={() => setShow('emp')}>flux-weighted</button>
          <button className={show === 'diff' ? 'on' : ''} onClick={() => setShow('diff')}>difference</button>
        </div>
      </div>

      <MemoryPanel emp={emp} topo={topo} cur={emp.byEdge.has(cur) ? cur : ORDER.find((id) => emp.byEdge.has(id))!} setCur={setCur} />

      <div className="mat-row two">
        <LineChart title="Fig. 8 · entropy per transition" exportName={`fig8_entropy_${mode}`} yLabel="bits / transition" xLo={xLo} xHi={xHi} markX={C} series={[
          { name: 'h_top graph (paper)', color: '#94a3b8', dash: '2 3', pts: curve0.map((p) => ({ x: p.C, y: p.h })) },
          ...(sinks ? [{ name: 'h_top graph, sinks', color: '#475569', dash: '5 4', pts: curve.map((p) => ({ x: p.C, y: p.h })) }] : []),
          { name: 'h flux-weighted', color: '#1d4ed8', pts: allEmp.map((e) => ({ x: e.C, y: e.hBits })) },
          { name: 'h flux, 1 symbol memory', color: '#60a5fa', dash: '4 3', pts: allEmp.map((e) => ({ x: e.C, y: e.hMemBits })) },
        ]} />
        <LineChart title="Fig. 8 · Perron eigenvalue λ vs effective branches 2^h" exportName={`fig8_branches_${mode}`} yLabel="branches per transition" xLo={xLo} xHi={xHi} markX={C} series={[
          { name: 'λ graph (paper)', color: '#94a3b8', dash: '2 3', pts: curve0.map((p) => ({ x: p.C, y: p.lambda })) },
          ...(sinks ? [{ name: 'λ graph, sinks', color: '#475569', dash: '5 4', pts: curve.map((p) => ({ x: p.C, y: p.lambda })) }] : []),
          { name: '2^h flux-weighted', color: '#1d4ed8', pts: allEmp.map((e) => ({ x: e.C, y: e.branches })) },
          { name: '2^h, 1 symbol memory', color: '#60a5fa', dash: '4 3', pts: allEmp.map((e) => ({ x: e.C, y: 2 ** e.hMemBits })) },
        ]} />
      </div>
      <p className="dim chart-note">With probabilities every row sums to 1, so the largest eigenvalue is always 1 and log2 λ = 0. The entropy of the trajectories is instead the entropy rate under the flux (invariant) measure, h = −Σ w_i Σ P_ij log2 P_ij, and 2^h, the effective number of branches per transition, plays the role of λ = 2^h_top. Both are entropy rates of a measure on the same graph, h = Σ q_i H(row i): Parry uses q = ν² and the Parry rows (giving exactly h_top), ours uses the flux weights and the trajectory rows. Dashed: the same with one previous region remembered.</p>

      <div className="row wrap">
        <div className="seg">
          <button className={fig9 === 'decomp' ? 'on' : ''} onClick={() => setFig9('decomp')}>entropy per interface (both)</button>
          <button className={fig9 === 'paper' ? 'on' : ''} onClick={() => setFig9('paper')}>paper Eq. 37 (graph only)</button>
        </div>
      </div>
      {fig9 === 'decomp' ? (
        <>
          <Bars title={`Fig. 9 · entropy carried by each interface at C = ${fmtC(C)} (bits / transition)`} exportName={`fig9_interface_entropy_${mode}_C${fmtC(C)}`} edges={regEdges}
            a={(k) => topo.contrib.get(k)} b={(k) => emp.contrib.get(k)} aName={`graph, Parry measure (sum ${topo.hBits.toFixed(3)} = h_top)`} bName={`trajectories, flux measure (sum ${(emp.hBits - emp.hTerminal).toFixed(3)})`} />
          <p className="dim chart-note">{`Same formula for both bars: −q_i P_ij log2 P_ij − q_j P_ji log2 P_ji, with q = ν² and Parry P (grey) or q = flux weight and trajectory P (blue). Grey bars add up to h_top; blue bars add up to h = ${emp.hBits.toFixed(3)} bits minus the share of impacts (${emp.hTerminal.toFixed(3)} bits).`}</p>
        </>
      ) : (
        <>
          <Bars title={`Fig. 9 (paper) · local entropy sensitivity d log2 λ/dε at C = ${fmtC(C)}`} exportName={`fig9_paper_sensitivity_C${fmtC(C)}`} edges={regEdges}
            a={(k) => topo.D.get(k)} b={() => undefined} aName="graph sensitivity (Eq. 37)" bName="(no trajectory counterpart)" />
          <p className="dim chart-note">The paper's sensitivity is a derivative of the graph's growth rate; it has no direct trajectory counterpart, so it is shown alone (with sinks on, edges to E_C, M_C are 0).</p>
        </>
      )}
    </div>
  );
}
