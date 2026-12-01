import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
// "Export figure": a publication figure of the current screen (vector lines and text, map cells as an embedded
// image) as PDF, SVG or PNG, with a settings file that reproduces it (and, optionally, the computed results so
// it opens without recomputing, plus reference trajectories for an independent check).
import { useEffect, useRef, useState } from 'react';
import { exportFigure, loadFonts, STYLE0, WIDTHS } from './figure';
import { APP_VERSION } from '../core/record';
const keep = { style: { ...STYLE0 }, format: 'pdf', dpi: 600, json: true, results: true, refs: true };
const MAPLIKE = new Set(['map', 'grid', 'pair']);
export function ExportDialog({ kind, base, build, record, onClose, classMode = false }) {
    const [st, setSt] = useState(() => ({ ...STYLE0, ...keep.style, legend: keep.style.legend === 'right' && !MAPLIKE.has(kind) ? 'below' : keep.style.legend }));
    const [format, setFormat] = useState(keep.format);
    const [dpi, setDpi] = useState(keep.dpi);
    const [json, setJson] = useState(keep.json);
    const [results, setResults] = useState(keep.results);
    const [refs, setRefs] = useState(keep.refs);
    const [name, setName] = useState(base);
    const [svg, setSvg] = useState('');
    const [size, setSize] = useState('');
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const fig = useRef(null);
    useEffect(() => { Object.assign(keep, { style: st, format, dpi, json, results, refs }); }, [st, format, dpi, json, results, refs]);
    useEffect(() => {
        let live = true;
        const id = setTimeout(async () => {
            try {
                await loadFonts();
                if (!live)
                    return;
                const b = build(st);
                fig.current = b;
                if (b) {
                    setSvg(b.toString());
                    setSize(`${(b.W / 2.8346).toFixed(0)} × ${(b.H / 2.8346).toFixed(0)} mm`);
                    setErr('');
                }
                else
                    setErr('Nothing to draw yet: compute the map first.');
            }
            catch (e) {
                setErr(String(e?.message ?? e));
            }
        }, 200);
        return () => { live = false; clearTimeout(id); };
    }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
    const set = (p) => setSt((s) => ({ ...s, ...p }));
    const go = async () => {
        if (!fig.current)
            return;
        setErr('');
        setBusy(`writing the ${format.toUpperCase()}…`);
        try {
            const file = await exportFigure(fig.current, format, name, dpi);
            if (json) {
                setBusy('writing the settings file…');
                const rec = await record({ results, refs, file, format, style: st, dpi });
                const blob = new Blob([JSON.stringify(rec)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${name}.json`;
                setTimeout(() => a.click(), 400); // a second download right after the first
            }
            setBusy('');
            onClose();
        }
        catch (e) {
            setBusy('');
            setErr(String(e?.message ?? e));
        }
    };
    const wSel = WIDTHS.some(([, w]) => w === st.widthMm) ? String(st.widthMm) : 'custom';
    return (_jsx("div", { className: "fig-modal", onClick: onClose, children: _jsxs("div", { className: "fig-box", onClick: (e) => e.stopPropagation(), children: [_jsxs("div", { className: "fig-preview", children: [svg ? _jsx("div", { className: "fig-svg", dangerouslySetInnerHTML: { __html: svg } }) : _jsx("div", { className: "dim", children: err || 'Drawing the figure…' }), _jsxs("div", { className: "dim small", children: [size, " \u00B7 preview; the file has the exact size"] })] }), _jsxs("div", { className: "fig-side", children: [_jsxs("div", { className: "row", children: [_jsx("b", { children: "Export figure" }), _jsx("button", { className: "link", style: { marginLeft: 'auto' }, onClick: onClose, children: "close \u2715" })] }), _jsxs("div", { className: "dim small", children: ["Only the figure is saved: no buttons or menus. Axes, text, legend, lines and trajectories are vector; ", kind === 'graph' ? 'the whole graph is vector.' : _jsxs(_Fragment, { children: [kind === 'traj' || kind === 'regions' ? 'the region colors are' : kind === 'pair' ? 'the map cells and region colors are' : 'the map cells are', " an embedded image.", kind === 'pair' ? ' 150 mm or wider: side by side, else stacked.' : ''] })] }), _jsxs("div", { className: "row small", children: [_jsx("span", { children: "Format" }), _jsx("div", { className: "seg", children: ['pdf', 'svg', 'png'].map((f) => _jsx("button", { className: format === f ? 'on' : '', onClick: () => setFormat(f), children: f.toUpperCase() }, f)) })] }), _jsx("div", { className: "dim small", children: format === 'pdf' ? 'PDF: for the paper (Overleaf: \\includegraphics{file.pdf}). The font is embedded.' : format === 'svg' ? 'SVG: to edit in Inkscape or Illustrator, then save as PDF for the paper.' : 'PNG: for slides and sharing.' }), format === 'png' && _jsxs("label", { className: "row small", children: ["Resolution ", _jsx("select", { value: dpi, onChange: (e) => setDpi(+e.target.value), children: [300, 600, 1200].map((d) => _jsxs("option", { value: d, children: [d, " dpi"] }, d)) })] }), _jsxs("label", { className: "row small", children: ["Width", _jsxs("select", { value: wSel, onChange: (e) => e.target.value !== 'custom' && set({ widthMm: +e.target.value }), children: [WIDTHS.map(([l, w]) => _jsx("option", { value: w, children: l }, w)), _jsx("option", { value: "custom", children: "custom" })] }), _jsx("input", { type: "number", min: 40, max: 300, step: 1, value: st.widthMm, style: { width: 60 }, onChange: (e) => set({ widthMm: Math.max(40, Math.min(300, +e.target.value || 88)) }) }), " mm"] }), _jsxs("label", { className: "row small", children: ["Font size", _jsx("select", { value: st.fontPt, onChange: (e) => set({ fontPt: +e.target.value }), children: [5, 6, 7, 8, 9, 10].map((p) => _jsxs("option", { value: p, children: [p, " pt"] }, p)) }), _jsx("span", { className: "dim", children: "Liberation Sans (same metrics as Arial)" })] }), _jsxs("div", { className: "row small", children: [_jsx("span", { children: "Legend" }), _jsx("div", { className: "seg", children: ['right', 'below', 'none'].filter((l) => MAPLIKE.has(kind) || l !== 'right').map((l) => _jsx("button", { className: st.legend === l ? 'on' : '', onClick: () => set({ legend: l }), children: l }, l)) })] }), MAPLIKE.has(kind) && (_jsxs(_Fragment, { children: [classMode && (_jsxs("div", { className: "row small", children: [_jsx("span", { children: "Map colors" }), _jsxs("div", { className: "seg", children: [_jsx("button", { className: !st.allClasses ? 'on' : '', onClick: () => set({ allClasses: false }), title: "the colors of the screen, with the classes beyond the screen's count in \"Other\"", children: "as on screen" }), _jsx("button", { className: st.allClasses ? 'on' : '', onClick: () => set({ allClasses: true }), title: "every class gets its own color in the figure (no \"Other\")", children: "every class its own color" })] })] })), _jsxs("div", { className: "row small", children: [_jsx("span", { children: "Legend lists" }), _jsx("select", { value: st.legendMax, onChange: (e) => set({ legendMax: +e.target.value }), children: [5, 8, 10, 12, 15, 20, 30, 0].map((n) => _jsx("option", { value: n, children: n ? `${n} classes` : 'all classes' }, n)) }), _jsx("span", { children: "ordered by" }), _jsx("div", { className: "seg", children: ['area', 'color', 'name'].map((o) => _jsx("button", { className: st.legendOrder === o ? 'on' : '', onClick: () => set({ legendOrder: o }), title: o === 'area' ? 'largest area first' : o === 'color' ? 'by hue (red, orange, yellow, green, blue, purple), grays last' : 'alphabetical by class word', children: o }, o)) })] }), _jsx("div", { className: "dim small", children: "Classes beyond the list keep their colors on the map and are counted in a note under the legend." })] })), MAPLIKE.has(kind) && (_jsxs("div", { className: "row small", children: [_jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: st.lines, onChange: (e) => set({ lines: e.target.checked }) }), " class boundary lines"] }), _jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: st.pick, onChange: (e) => set({ pick: e.target.checked }) }), " picked point"] }), _jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: st.marks, onChange: (e) => set({ marks: e.target.checked }) }), " mission crossings"] })] })), (kind === 'traj' || kind === 'regions' || kind === 'pair') && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "row small", children: [_jsx("span", { children: "View" }), _jsx("div", { className: "seg", children: ['earth-moon', 'moon', 'fit'].map((v) => _jsx("button", { className: st.view === v ? 'on' : '', onClick: () => set({ view: v }), children: v === 'earth-moon' ? 'Earth–Moon' : v === 'moon' ? 'Moon' : 'fit the trajectory' }, v)) })] }), _jsxs("div", { className: "row small", children: [_jsx("span", { children: "Regions" }), _jsx("div", { className: "seg", children: ['color', 'pale', 'none'].map((v) => _jsx("button", { className: st.regions === v ? 'on' : '', onClick: () => set({ regions: v }), children: v }, v)) }), _jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: st.labels, onChange: (e) => set({ labels: e.target.checked }) }), " region names"] })] })] })), _jsxs("label", { className: "row small", children: ["Title ", _jsx("input", { type: "text", value: st.title, placeholder: "none (put it in the caption)", style: { flex: 1 }, onChange: (e) => set({ title: e.target.value }) })] }), _jsxs("label", { className: "row small", children: ["File name ", _jsx("input", { type: "text", value: name, style: { flex: 1 }, onChange: (e) => setName(e.target.value.replace(/[\\/:*?"<>|]/g, '_')) })] }), _jsxs("div", { className: "fig-rec", children: [_jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: json, onChange: (e) => setJson(e.target.checked) }), " also save the settings file ", _jsxs("code", { children: [name, ".json"] })] }), _jsxs("div", { className: "dim small", children: ["Model, epoch and phases, C, section and window, z and \u03C8\u2083, word, horizon, resolution, figure style, app ", APP_VERSION, ". Open it with \"Open\u2026\" to get the same figure again."] }), json && MAPLIKE.has(kind) && _jsxs("label", { className: "switch small", children: [_jsx("input", { type: "checkbox", checked: results, onChange: (e) => setResults(e.target.checked) }), " include the computed map", kind === 'grid' ? 's' : '', " (opens without recomputing; larger file)"] }), json && kind !== 'regions' && kind !== 'graph' && _jsxs("label", { className: "switch small", children: [_jsx("input", { type: "checkbox", checked: refs, onChange: (e) => setRefs(e.target.checked) }), " include reference trajectories (initial states, words, entry times, samples) for a check in MATLAB"] })] }), err && _jsx("div", { className: "badtxt small", children: err }), _jsx("div", { className: "row", children: _jsx("button", { className: "primary", disabled: !svg || !!busy, onClick: go, children: busy || `Save ${format.toUpperCase()}${json ? ' + settings' : ''}` }) })] })] }) }));
}
