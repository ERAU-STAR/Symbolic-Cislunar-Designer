// "Export figure": a publication figure of the current screen (vector lines and text, map cells as an embedded
// image) as PDF, SVG or PNG, with a settings file that reproduces it (and, optionally, the computed results so
// it opens without recomputing, plus reference trajectories for an independent check).
import { useEffect, useRef, useState } from 'react';
import { exportFigure, loadFonts, STYLE0, WIDTHS, type FigFormat, type FigStyle, type Svg } from './figure';
import { APP_VERSION } from '../core/record';

const keep = { style: { ...STYLE0 }, format: 'pdf' as FigFormat, dpi: 600, json: true, results: true, refs: true };

export interface FigRecordOpts { results: boolean; refs: boolean; file: string; format: FigFormat; style: FigStyle; dpi: number }
const MAPLIKE = new Set(['map', 'grid', 'pair']);
interface Props {
  kind: 'map' | 'grid' | 'traj' | 'regions' | 'graph' | 'pair';
  base: string;
  build: (st: FigStyle) => Svg | null;
  record: (o: FigRecordOpts) => Promise<object>;
  onClose: () => void;
  /** the map is colored by class (not by your word): the "every class" option applies */
  classMode?: boolean;
}

export function ExportDialog({ kind, base, build, record, onClose, classMode = false }: Props) {
  const [st, setSt] = useState<FigStyle>(() => ({ ...STYLE0, ...keep.style, legend: keep.style.legend === 'right' && !MAPLIKE.has(kind) ? 'below' : keep.style.legend }));
  const [format, setFormat] = useState<FigFormat>(keep.format);
  const [dpi, setDpi] = useState(keep.dpi);
  const [json, setJson] = useState(keep.json);
  const [results, setResults] = useState(keep.results);
  const [refs, setRefs] = useState(keep.refs);
  const [name, setName] = useState(base);
  const [svg, setSvg] = useState('');
  const [size, setSize] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fig = useRef<Svg | null>(null);
  useEffect(() => { Object.assign(keep, { style: st, format, dpi, json, results, refs }); }, [st, format, dpi, json, results, refs]);
  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      try {
        await loadFonts(); if (!live) return;
        const b = build(st); fig.current = b;
        if (b) { setSvg(b.toString()); setSize(`${(b.W / 2.8346).toFixed(0)} × ${(b.H / 2.8346).toFixed(0)} mm`); setErr(''); }
        else setErr('Nothing to draw yet: compute the map first.');
      } catch (e) { setErr(String((e as Error)?.message ?? e)); }
    }, 200);
    return () => { live = false; clearTimeout(id); };
  }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<FigStyle>) => setSt((s) => ({ ...s, ...p }));
  const go = async () => {
    if (!fig.current) return;
    setErr(''); setBusy(`writing the ${format.toUpperCase()}…`);
    try {
      const file = await exportFigure(fig.current, format, name, dpi);
      if (json) {
        setBusy('writing the settings file…');
        const rec = await record({ results, refs, file, format, style: st, dpi });
        const blob = new Blob([JSON.stringify(rec)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.json`;
        setTimeout(() => a.click(), 400); // a second download right after the first
      }
      setBusy(''); onClose();
    } catch (e) { setBusy(''); setErr(String((e as Error)?.message ?? e)); }
  };
  const wSel = WIDTHS.some(([, w]) => w === st.widthMm) ? String(st.widthMm) : 'custom';
  return (
    <div className="fig-modal" onClick={onClose}>
      <div className="fig-box" onClick={(e) => e.stopPropagation()}>
        <div className="fig-preview">
          {svg ? <div className="fig-svg" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="dim">{err || 'Drawing the figure…'}</div>}
          <div className="dim small">{size} · preview; the file has the exact size</div>
        </div>
        <div className="fig-side">
          <div className="row"><b>Export figure</b><button className="link" style={{ marginLeft: 'auto' }} onClick={onClose}>close ✕</button></div>
          <div className="dim small">Only the figure is saved: no buttons or menus. Axes, text, legend, lines and trajectories are vector; {kind === 'graph' ? 'the whole graph is vector.' : <>{kind === 'traj' || kind === 'regions' ? 'the region colors are' : kind === 'pair' ? 'the map cells and region colors are' : 'the map cells are'} an embedded image.{kind === 'pair' ? ' 150 mm or wider: side by side, else stacked.' : ''}</>}</div>
          <div className="row small"><span>Format</span>
            <div className="seg">{(['pdf', 'svg', 'png'] as FigFormat[]).map((f) => <button key={f} className={format === f ? 'on' : ''} onClick={() => setFormat(f)}>{f.toUpperCase()}</button>)}</div>
          </div>
          <div className="dim small">{format === 'pdf' ? 'PDF: for the paper (Overleaf: \\includegraphics{file.pdf}). The font is embedded.' : format === 'svg' ? 'SVG: to edit in Inkscape or Illustrator, then save as PDF for the paper.' : 'PNG: for slides and sharing.'}</div>
          {format === 'png' && <label className="row small">Resolution <select value={dpi} onChange={(e) => setDpi(+e.target.value)}>{[300, 600, 1200].map((d) => <option key={d} value={d}>{d} dpi</option>)}</select></label>}
          <label className="row small">Width
            <select value={wSel} onChange={(e) => e.target.value !== 'custom' && set({ widthMm: +e.target.value })}>
              {WIDTHS.map(([l, w]) => <option key={w} value={w}>{l}</option>)}<option value="custom">custom</option>
            </select>
            <input type="number" min={40} max={300} step={1} value={st.widthMm} style={{ width: 60 }} onChange={(e) => set({ widthMm: Math.max(40, Math.min(300, +e.target.value || 88)) })} /> mm
          </label>
          <label className="row small">Font size
            <select value={st.fontPt} onChange={(e) => set({ fontPt: +e.target.value })}>{[5, 6, 7, 8, 9, 10].map((p) => <option key={p} value={p}>{p} pt</option>)}</select>
            <span className="dim">Liberation Sans (same metrics as Arial)</span>
          </label>
          <div className="row small"><span>Legend</span>
            <div className="seg">{(['right', 'below', 'none'] as const).filter((l) => MAPLIKE.has(kind) || l !== 'right').map((l) => <button key={l} className={st.legend === l ? 'on' : ''} onClick={() => set({ legend: l })}>{l}</button>)}</div>
          </div>
          {MAPLIKE.has(kind) && (
            <>
              {classMode && (
                <div className="row small"><span>Map colors</span>
                  <div className="seg">
                    <button className={!st.allClasses ? 'on' : ''} onClick={() => set({ allClasses: false })} title="the colors of the screen, with the classes beyond the screen's count in &quot;Other&quot;">as on screen</button>
                    <button className={st.allClasses ? 'on' : ''} onClick={() => set({ allClasses: true })} title="every class gets its own color in the figure (no &quot;Other&quot;)">every class its own color</button>
                  </div>
                </div>
              )}
              <div className="row small"><span>Legend lists</span>
                <select value={st.legendMax} onChange={(e) => set({ legendMax: +e.target.value })}>{[5, 8, 10, 12, 15, 20, 30, 0].map((n) => <option key={n} value={n}>{n ? `${n} classes` : 'all classes'}</option>)}</select>
                <span>ordered by</span>
                <div className="seg">{(['area', 'color', 'name'] as const).map((o) => <button key={o} className={st.legendOrder === o ? 'on' : ''} onClick={() => set({ legendOrder: o })} title={o === 'area' ? 'largest area first' : o === 'color' ? 'by hue (red, orange, yellow, green, blue, purple), grays last' : 'alphabetical by class word'}>{o}</button>)}</div>
              </div>
              <div className="dim small">Classes beyond the list keep their colors on the map and are counted in a note under the legend.</div>
            </>
          )}
          {MAPLIKE.has(kind) && (
            <div className="row small">
              <label className="switch"><input type="checkbox" checked={st.lines} onChange={(e) => set({ lines: e.target.checked })} /> class boundary lines</label>
              <label className="switch"><input type="checkbox" checked={st.pick} onChange={(e) => set({ pick: e.target.checked })} /> picked point</label>
              <label className="switch"><input type="checkbox" checked={st.marks} onChange={(e) => set({ marks: e.target.checked })} /> mission crossings</label>
            </div>
          )}
          {(kind === 'traj' || kind === 'regions' || kind === 'pair') && (
            <>
              <div className="row small"><span>View</span>
                <div className="seg">{(['earth-moon', 'moon', 'fit'] as const).map((v) => <button key={v} className={st.view === v ? 'on' : ''} onClick={() => set({ view: v })}>{v === 'earth-moon' ? 'Earth–Moon' : v === 'moon' ? 'Moon' : 'fit the trajectory'}</button>)}</div>
              </div>
              <div className="row small"><span>Regions</span>
                <div className="seg">{(['color', 'pale', 'none'] as const).map((v) => <button key={v} className={st.regions === v ? 'on' : ''} onClick={() => set({ regions: v })}>{v}</button>)}</div>
                <label className="switch"><input type="checkbox" checked={st.labels} onChange={(e) => set({ labels: e.target.checked })} /> region names</label>
              </div>
            </>
          )}
          <label className="row small">Title <input type="text" value={st.title} placeholder="none (put it in the caption)" style={{ flex: 1 }} onChange={(e) => set({ title: e.target.value })} /></label>
          <label className="row small">File name <input type="text" value={name} style={{ flex: 1 }} onChange={(e) => setName(e.target.value.replace(/[\\/:*?"<>|]/g, '_'))} /></label>
          <div className="fig-rec">
            <label className="switch"><input type="checkbox" checked={json} onChange={(e) => setJson(e.target.checked)} /> also save the settings file <code>{name}.json</code></label>
            <div className="dim small">Model, epoch and phases, C, section and window, z and ψ₃, word, horizon, resolution, figure style, app {APP_VERSION}. Open it with "Open…" to get the same figure again.</div>
            {json && MAPLIKE.has(kind) && <label className="switch small"><input type="checkbox" checked={results} onChange={(e) => setResults(e.target.checked)} /> include the computed map{kind === 'grid' ? 's' : ''} (opens without recomputing; larger file)</label>}
            {json && kind !== 'regions' && kind !== 'graph' && <label className="switch small"><input type="checkbox" checked={refs} onChange={(e) => setRefs(e.target.checked)} /> include reference trajectories (initial states, words, entry times, samples) for a check in MATLAB</label>}
          </div>
          {err && <div className="badtxt small">{err}</div>}
          <div className="row">
            <button className="primary" disabled={!svg || !!busy} onClick={go}>{busy || `Save ${format.toUpperCase()}${json ? ' + settings' : ''}`}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
