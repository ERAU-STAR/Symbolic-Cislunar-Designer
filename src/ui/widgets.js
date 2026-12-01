import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { REGIME_THRESHOLDS, regimeIndex, C_L1, C_L2, C_L3 } from '../core/constants';
import { COLORS, NAMES, css, textOn } from '../core/symbols';
export const C_MIN = 0, C_MAX = 3.25;
// the track is non-linear: the upper 80 % covers 3.25 .. 2.95 (where the graph changes), the lower 20 % 2.95 .. 0
const C_KNEE = 2.95, F_KNEE = 0.8;
const fracOf = (c) => (c >= C_KNEE ? ((C_MAX - c) / (C_MAX - C_KNEE)) * F_KNEE : F_KNEE + ((C_KNEE - c) / (C_KNEE - C_MIN)) * (1 - F_KNEE));
const cOf = (f) => (f <= F_KNEE ? C_MAX - (f / F_KNEE) * (C_MAX - C_KNEE) : C_KNEE - ((f - F_KNEE) / (1 - F_KNEE)) * (C_KNEE - C_MIN));
/** symbol name with subscript, e.g. M_T1 -> M<sub>T1</sub> (also accepts coarse names / starred) */
export function Sym({ name }) {
    const star = name.endsWith('*');
    const [m, s] = name.replace('*', '').split('_');
    return (_jsxs("span", { className: "sym", children: [m, s && _jsx("sub", { children: s }), star && _jsx("sup", { children: "\u2605" })] }));
}
export function Chip({ id, n, onClick }) {
    return (_jsxs("span", { className: "chip", style: { background: css(COLORS[id]), color: textOn(COLORS[id]) }, onClick: onClick, children: [n !== undefined && _jsx("b", { className: "chip-n", children: n }), _jsx(Sym, { name: NAMES[id] })] }));
}
const TICK_NAMES = ['L1', 'L2', '', '', '', 'L3', '', ''];
/** vertical Jacobi-constant slider with the graph-regime thresholds of Table 1 */
export function CSlider({ C, onChange }) {
    const frac = fracOf; // top = high C
    const k = regimeIndex(C);
    return (_jsxs("div", { className: "cslider", children: [_jsxs("div", { className: "cslider-head", children: [_jsx("div", { className: "clabel", children: "C" }), _jsx("input", { type: "number", step: 0.0001, min: C_MIN, max: C_MAX, value: +C.toFixed(4), onChange: (e) => { const v = +e.target.value; if (isFinite(v))
                            onChange(Math.min(C_MAX, Math.max(C_MIN, v))); } }), _jsxs("div", { className: "regime", children: ["G", _jsxs("sup", { children: ["(", k, ")"] })] })] }), _jsxs("div", { className: "cslider-track", children: [_jsx("input", { type: "range", min: 0, max: 1000, value: Math.round(1000 * frac(C)), onChange: (e) => onChange(+cOf(+e.target.value / 1000).toFixed(4)), "aria-label": "Jacobi constant" }), REGIME_THRESHOLDS.map((t, q) => {
                        // stagger labels of thresholds that sit almost on top of each other (3.0125 / C_L3)
                        const close = q > 0 && frac(t) - frac(REGIME_THRESHOLDS[q - 1]) < 0.025;
                        return (_jsx("div", { className: "tick", style: { top: `${100 * frac(t)}%` }, title: `G(${q + 2}) starts at C = ${t.toFixed(6)}`, onClick: () => onChange(t - 1e-6), children: _jsx("span", { style: close ? { top: 2 } : undefined, children: TICK_NAMES[q] ? `${TICK_NAMES[q]} ${t.toFixed(4)}` : t.toFixed(4) }) }, q));
                    }), _jsx("div", { className: "tick knee", style: { top: `${100 * F_KNEE}%` }, title: "below this line the scale is compressed (2.95 .. 0)", children: _jsx("span", { style: { top: 3 }, children: "2.95 \u25BE 0" }) })] })] }));
}
export const CRIT = { C_L1, C_L2, C_L3 };
/** Earth-return radius [km]: off, LEO, GEO or a typed value. A trajectory that comes back inside it ends there (⊕). */
export const RETURN_PRESETS = [['off', 0], ['LEO 6,578 km', 6578], ['GEO 42,164 km', 42164]];
export function ReturnSel({ km, setKm }) {
    const preset = RETURN_PRESETS.find(([, v]) => v === km);
    return (_jsxs("label", { className: "row small ret-sel", title: "a trajectory that comes back inside this distance from the Earth (3D) ends there and is marked \u2295; the regions and words are unchanged", children: [_jsx("span", { children: "Earth return" }), _jsxs("select", { value: preset ? String(km) : 'custom', onChange: (e) => { if (e.target.value !== 'custom')
                    setKm(+e.target.value);
                else if (preset)
                    setKm(km || 100000); }, children: [RETURN_PRESETS.map(([l, v]) => _jsx("option", { value: String(v), children: l }, v)), _jsx("option", { value: "custom", children: "custom\u2026" })] }), !preset && _jsxs(_Fragment, { children: [_jsx("input", { type: "number", min: 6378, step: 1000, value: km, style: { width: 90 }, onChange: (e) => { const v = +e.target.value; if (v > 6378)
                            setKm(v); } }), _jsx("span", { className: "dim", children: "km" })] })] }));
}
export const COLOR0 = { by: 'match', max: 15, depth: 0 };
export function ColorBar({ c, set, coarse, setCoarse }) {
    const cls = c.by !== 'match';
    return (_jsxs("div", { className: "color-bar", children: [_jsxs("div", { className: "row small", children: [_jsx("span", { children: "Color by" }), _jsxs("div", { className: "seg", children: [_jsx("button", { className: c.by === 'match' ? 'on' : '', onClick: () => set({ ...c, by: 'match' }), title: "how many symbols of your word each point realizes", children: "your word" }), _jsx("button", { className: c.by === 'distinct' ? 'on' : '', onClick: () => set({ ...c, by: 'distinct' }), title: "every class its own, most different color", children: "class" }), _jsx("button", { className: c.by === 'ending' ? 'on' : '', onClick: () => set({ ...c, by: 'ending' }), title: "class, colored by where it ends: E red, E_C* dark red, M gray / blue, X yellow, \u2295 green", children: "class by ending" })] }), _jsxs("div", { className: "seg", title: "lunar alphabet: fine (M_T1, M_B1, \u2026) or the paper's coarse M_1 / M_2", children: [_jsxs("button", { className: !coarse ? 'on' : '', onClick: () => setCoarse(false), children: ["M", _jsx("sub", { children: "T1" }), "/M", _jsx("sub", { children: "B1" })] }), _jsxs("button", { className: coarse ? 'on' : '', onClick: () => setCoarse(true), children: ["M", _jsx("sub", { children: "1" }), "/M", _jsx("sub", { children: "2" })] })] })] }), cls && (_jsxs("div", { className: "row small legend-opts", children: [_jsxs("label", { children: ["colors for", _jsx("select", { value: c.max, onChange: (e) => set({ ...c, max: +e.target.value }), children: [10, 15, 30, 60, 1000].map((v) => _jsxs("option", { value: v, children: [v === 1000 ? 'all' : v, " classes"] }, v)) })] }), _jsxs("label", { children: ["group by", _jsx("select", { value: c.depth, onChange: (e) => set({ ...c, depth: +e.target.value }), children: [0, 3, 4, 5, 6, 8, 10].map((v) => _jsx("option", { value: v, children: v ? `first ${v} symbols` : 'whole word' }, v)) })] })] }))] }));
}
