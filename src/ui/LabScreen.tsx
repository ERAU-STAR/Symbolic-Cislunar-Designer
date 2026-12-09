// Lab: flux-weighted one-step transition counts on the symbolic graph (CR3BP, planar or out-of-plane), saved on this
// computer as they are computed, and the AAS 27-530 graph figures redone with them (tab "AAS figures").
// The library the app shows = the shipped file (public/edge_prob_all.json, from git) + the runs computed here, merged by
// run id. Same computation as `npm run paper:r2` (src/core/flux.ts).
import { useMemo, useRef, useState } from 'react';
import {
  edgeSampler, edgeStats, mergeStats, CHUNK, parryAt, edgesAt, rowsOf, summaryRow, toCSV, addRun, nextRunId, newRunId, runSeed,
  emptyLibrary, parseLibrary, symName, fluxBalance, mergeLibraries, fmtC, libraryDelta, serializeLibrary, libraryStats, libCs, findEntry, R_OUT_DEFAULT, setROut, type EdgeStats, type Mode, type ProbLibrary,
} from '../core/flux';
import { aasCSVRows } from '../core/matrices';
import { NAMES } from '../core/symbols';
import { LabMatrices } from './LabMatrices';

interface Props {
  C: number;
  lib: ProbLibrary | null;
  setLib: (l: ProbLibrary | null) => void; // App saves it on this computer (IndexedDB)
  shipped: ProbLibrary | null; // the library shipped with the app (git)
  mode: Mode; setMode: (m: Mode) => void;
}

const save = (name: string, text: string, type: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const parseCs = (t: string) => [...new Set(t.split(/[\s,;]+/).map(Number).filter((x) => Number.isFinite(x) && x > 2.5 && x < 3.3).map((x) => +x.toFixed(6)))].sort((a, b) => b - a);
const MAX_RANGE = 5000;

export function LabScreen({ C, lib, setLib, shipped, mode, setMode }: Props) {
  const [cText, setCText] = useState(fmtC(C));
  const [from, setFrom] = useState(3.18), [to, setTo] = useState(3.0), [step, setStep] = useState(0.01);
  const [samples, setSamples] = useState(2000);
  const [horizon, setHorizon] = useState(500); // give up after this many TU without a new region
  const [zMax, setZMax] = useState(0);
  const [skipDone, setSkipDone] = useState(true);
  const [rOutNew, setROutNew] = useState(R_OUT_DEFAULT); // radius of the closed region for a new (empty) library
  const [busy, setBusy] = useState('');
  const [running, setRunning] = useState(false);
  const [tab, setTab] = useState<'aas' | 'table'>('aas');
  const [selC, setSelC] = useState<number | null>(null);
  const stop = useRef(false);

  const run = async () => {
    const Cs = parseCs(cText);
    if (!Cs.length) { setBusy('Enter C values, or fill the list with the range tool'); return; }
    stop.current = false; setRunning(true);
    const have = !!(lib && lib.entries.length);
    try { setROut(have ? lib!.rOut : rOutNew); } catch (e) { setBusy((e as Error).message); setRunning(false); return; }
    const out: ProbLibrary = have ? lib! : emptyLibrary(horizon);
    out.horizonTU = Math.max(out.horizonTU, horizon);
    const t0 = performance.now(), fresh = newRunId();
    try {
      for (let ic = 0; ic < Cs.length; ic++) {
        const c = Cs[ic];
        const edges = edgesAt(c, mode).filter(([a, b]) => !(skipDone && findEntry(out, mode, c, a, b)));
        if (!edges.length) continue;
        for (let ie = 0; ie < edges.length; ie++) {
          const [a, b] = edges[ie];
          const sm = edgeSampler(a, b, c, mode, zMax);
          if (!(sm.flux > 0)) continue;
          const runId = nextRunId(out, mode, c, a, b, fresh), { seed, run } = runSeed(runId);
          let st: EdgeStats | null = null;
          for (let ch = 0, done = 0; done < samples; ch++, done += CHUNK) {
            if (stop.current) { setBusy('stopped (finished C values are saved)'); return; }
            const part = edgeStats(sm, Math.min(CHUNK, samples - done), { horizonTU: horizon, seed, chunk: ch, run });
            st = st ? mergeStats(st, part) : part;
            setBusy(`${mode} · C ${ic + 1}/${Cs.length} = ${fmtC(c)} · edge ${ie + 1}/${edges.length} ${symName(a)} . ${NAMES[b]} · ${Math.min(done + CHUNK, samples)}/${samples}`);
            await tick();
          }
          if (st && st.n) addRun(out, st, runId);
        }
        setLib({ ...out, entries: [...out.entries] }); // saved after every C
        setSelC(c);
      }
      setBusy(`done in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    } finally { setRunning(false); }
  };

  const importFile = async (f: File | undefined, how: 'merge' | 'replace') => {
    if (!f) return;
    try {
      const j = parseLibrary(JSON.parse(await f.text()));
      if (how === 'replace' || !lib || !lib.entries.length) { setLib(shipped && how !== 'replace' ? mergeLibraries(shipped, j) : j); setBusy(`loaded ${j.entries.length} edges from ${f.name}`); return; }
      setLib(mergeLibraries(lib, j)); setBusy(`merged ${f.name}: runs already present are counted once`);
    } catch (e) { setBusy(`could not read ${f.name}: ${(e as Error).message}`); }
  };

  const Cs = libCs(lib, mode);
  const shownC = selC !== null && Cs.includes(selC) ? selC : Cs[0] ?? null;
  const tbl = useMemo(() => {
    if (!lib || shownC === null) return [];
    const parry = parryAt(shownC);
    return lib.entries.filter((e) => e.mode === mode && e.C === shownC).flatMap((e) => rowsOf(e, parry));
  }, [lib, mode, shownC]);
  const nModeEdges = lib?.entries.filter((e) => e.mode === mode).length ?? 0;

  return (
    <div className="lab">
      <div className="lab-side">
        <h3>Transport statistics · CR3BP</h3>
        <div className="dim small">Flux-weighted transition probabilities on the symbolic graph, compared with the graph's maximum-entropy reference.</div>
        <div className="seg">
          <button className={mode === 'planar' ? 'on' : ''} onClick={() => setMode('planar')}>Planar</button>
          <button className={mode === 'spatial' ? 'on' : ''} onClick={() => setMode('spatial')}>Out-of-plane</button>
        </div>
        {mode === 'spatial' && <label>|z| limit (0 = whole accessible range) <input type="number" min={0} step={0.05} value={zMax} onChange={(e) => setZMax(Math.max(0, +e.target.value))} /></label>}
        <label>C values <textarea rows={3} value={cText} onChange={(e) => setCText(e.target.value)} placeholder="3.16, 3.11, 3.05" /></label>
        <div className="row range">
          <input type="number" step={0.005} value={from} onChange={(e) => setFrom(+e.target.value)} title="from" />
          <span>→</span>
          <input type="number" step={0.005} value={to} onChange={(e) => setTo(+e.target.value)} title="to" />
          <span>by</span>
          <input type="number" step={0.0001} min={0.00001} value={step} onChange={(e) => setStep(Math.max(0.00001, +e.target.value))} title="step (down to 0.00001)" />
        </div>
        <div className="row wrap">
          <button onClick={() => {
            const n0 = Math.floor(Math.abs(from - to) / step + 1e-9) + 1, n = Math.min(MAX_RANGE, n0), sgn = to < from ? -1 : 1;
            if (n0 > MAX_RANGE) setBusy(`range limited to ${MAX_RANGE} values; use a larger step or a shorter range`);
            setCText(parseCs(cText + ' ' + Array.from({ length: n }, (_, i) => (from + sgn * i * step).toFixed(6)).join(' ')).map(fmtC).join(', '));
          }}>add range</button>
          <button onClick={() => setCText(parseCs(cText + ' ' + C.toFixed(6)).map(fmtC).join(', '))}>add current C</button>
          <button onClick={() => setCText('')}>clear</button>
        </div>
        <div className="dim">{parseCs(cText).length} C values</div>
        <label>samples / edge <input type="number" min={100} step={250} value={samples} onChange={(e) => setSamples(Math.max(100, +e.target.value))} /></label>
        <label>closed region r ≤ R_OUT <input type="number" min={1.3} max={9} step={0.1} value={lib?.entries.length ? lib.rOut : rOutNew} disabled={!!lib?.entries.length} onChange={(e) => setROutNew(+e.target.value)} title={lib?.entries.length ? 'set by the library shown; to compute with another R_OUT, export your runs, reset, empty the library and start again' : 'radius of the closed interaction region for the new library (default 2.5)'} /></label>
        <label>give up after [TU] (1 TU = 4.35 d) <input type="number" min={10} step={50} value={horizon} onChange={(e) => setHorizon(Math.max(10, +e.target.value))} title="each sample is followed until it enters a new region; samples that have not after this long are left out" /></label>
        <div className="dim">Each sample is followed until it enters a new region. Samples still in the same region after this time are left out and reported.</div>
        <label className="chk"><input type="checkbox" checked={skipDone} onChange={(e) => setSkipDone(e.target.checked)} /> only edges without data (off: add a new run with new samples to every edge of every listed C)</label>
        <div className="row">
          {running ? <button onClick={() => { stop.current = true; }}>Stop</button> : <button className="primary" onClick={run}>Run</button>}
        </div>
        <div className="dim">{busy}</div>

        <h4>Data</h4>
        {(() => {
          const all = libraryStats(lib, mode), sh = libraryStats(shipped, mode), mine = lib ? libraryStats(libraryDelta(lib, shipped), mode) : null;
          return (
            <div className="dim">
              {all.entries ? `${mode === 'planar' ? 'Planar' : 'Out-of-plane'}: ${all.Cs} C values, ${all.minN === all.maxN ? all.minN : `${all.minN}–${all.maxN}`} samples per edge.` : 'No data for this mode yet.'}
              <br />{`From git: ${sh.Cs} C · computed here: ${mine?.entries ?? 0} edge runs${mine?.entries ? ` (${mine.Cs} C)` : ''}. Saved on this computer automatically.`}
            </div>
          );
        })()}
        <div className="row wrap">
          <button disabled={!lib?.entries.length} onClick={() => save('edge_prob_all.json', serializeLibrary(lib!), 'application/json')} title="everything (git + computed here): commit this file as public/edge_prob_all.json">export all (for git)</button>
          <button disabled={!lib || !libraryDelta(lib, shipped).entries.length} onClick={() => save('edge_prob_my_runs.json', serializeLibrary(libraryDelta(lib!, shipped)), 'application/json')} title="only the runs computed on this computer: send this file to be merged">export my runs</button>
          <label className="filebtn">import + merge<input type="file" accept=".json" onChange={(e) => { importFile(e.target.files?.[0], 'merge'); e.target.value = ''; }} /></label>
          <button disabled={!lib?.entries.length} onClick={() => { if (confirm('Remove the runs computed on this computer and go back to the data from git? Export them first if you want to keep them.')) setLib(shipped ? mergeLibraries(shipped, emptyLibrary(shipped.horizonTU)) : null); }}>reset to git data</button>
        </div>
        <p className="dim">Each run has its own id and its own random samples, and merging counts every run once, so files can be merged in any order and more than once. To publish results, export all and commit the file as <code>public/edge_prob_all.json</code>; others then start from it and only compute more if they want.</p>
        <h4>Tables (CSV)</h4>
        <div className="row wrap">
          <button disabled={!nModeEdges} onClick={() => save(`edges_${mode}.csv`, toCSV(lib!.entries.filter((e) => e.mode === mode).flatMap((e) => rowsOf(e, parryAt(e.C))) as unknown as Record<string, unknown>[]), 'text/csv')}>edges</button>
          <button disabled={!nModeEdges} onClick={() => save(`edge_summary_${mode}.csv`, toCSV(lib!.entries.filter((e) => e.mode === mode).map((e) => summaryRow(e, parryAt(e.C)))), 'text/csv')}>edge summary</button>
          <button disabled={!nModeEdges} title="for every region and outcome: the flux carried from its entries against the flux measured on that boundary (they agree when the region is closed and the weights are right)" onClick={() => save(`flux_balance_${mode}.csv`, toCSV(Cs.flatMap((c) => fluxBalance(lib!.entries.filter((e) => e.mode === mode && e.C === c)).rows.map((r) => ({ C: c, ...r })))), 'text/csv')}>flux balance</button>
          <button disabled={!nModeEdges} onClick={() => save(`aas_figures_${mode}.csv`, toCSV(aasCSVRows(Cs.map((c) => ({ C: c, list: lib!.entries.filter((e) => e.mode === mode && e.C === c) })))), 'text/csv')}>AAS figures</button>
        </div>
      </div>

      <div className="lab-main">
        <div className="row wrap">
          <div className="seg">
            <button className={tab === 'aas' ? 'on' : ''} onClick={() => setTab('aas')}>AAS figures</button>
            <button className={tab === 'table' ? 'on' : ''} onClick={() => setTab('table')}>Edge table</button>
          </div>
          <span className="dim">{mode === 'planar' ? 'planar' : 'out-of-plane'} · {Cs.length} C values</span>
        </div>

        {!Cs.length && <p className="dim">No {mode === 'planar' ? 'planar' : 'out-of-plane'} results yet. Add C values on the left and press Run (about 1 s per 1000 samples per edge, ~40 edges per C).</p>}

        {tab === 'aas' && <LabMatrices lib={lib} mode={mode} />}

        {tab === 'table' && Cs.length > 0 && (
          <>
            <div className="seg wrap">
              {Cs.map((c) => <button key={c} className={c === shownC ? 'on' : ''} onClick={() => setSelC(c)}>{fmtC(c)}</button>)}
            </div>
            <table className="lab-table">
              <thead><tr><th>edge</th><th>flux</th><th>n</th><th>next</th><th>P</th><th>±95%</th><th>Parry</th><th>in graph</th></tr></thead>
              <tbody>
                {tbl.map((r, i) => {
                  const first = i === 0 || tbl[i - 1].src !== r.src || tbl[i - 1].tgt !== r.tgt;
                  return (
                    <tr key={i} className={first ? 'first' : ''}>
                      <td>{first ? `${r.src} . ${r.tgt}` : ''}</td><td>{first ? r.flux.toFixed(4) : ''}</td><td>{first ? r.n : ''}</td>
                      <td>{r.next}</td><td>{(100 * r.P).toFixed(1)}%</td><td>{(100 * r.ci95).toFixed(1)}</td>
                      <td>{Number.isFinite(r.Pparry) ? `${(100 * r.Pparry).toFixed(1)}%` : '–'}</td><td>{r.inGraph ? '' : 'no'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
