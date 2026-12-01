import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { epochInfo, jdOf, closestEpoch, searchEpochs, EPOCH_MAX } from '../core/modelSetup';
export function modelOf(p) {
    if (p.ephem)
        return { kind: 'hfem', name: 'HFEM', valid: true, note: 'Full ephemeris: Earth, Moon and Sun from JPL DE440.' };
    if (!p.sun && !p.ecc && !p.inc)
        return { kind: 'cr3bp', name: 'CR3BP', valid: true, note: 'Circular Earth-Moon problem; C is conserved.' };
    if (!p.sun && p.ecc && !p.inc)
        return { kind: 'er3bp', name: 'ER3BP', valid: true, note: 'Eccentric Moon orbit (e = 0.055); phase f0 from the epoch.' };
    if (p.sun && !p.ecc && !p.inc)
        return { kind: 'hr4bp', name: 'HR4BP', valid: true, note: 'Sun added; Earth-Moon on the circular Hill variation orbit.' };
    if (p.sun && p.ecc && !p.inc)
        return { kind: 'qhr4bp_ecc', name: 'QHR4BP (eccentricity)', valid: true, note: 'Sun + quasi-periodic eccentric Earth-Moon orbit (theta1, theta2).' };
    if (p.sun && !p.ecc && p.inc)
        return { kind: 'qhr4bp_inc', name: 'QHR4BP (inclination)', valid: true, note: 'Sun + quasi-periodic inclined Earth-Moon orbit (theta3, theta2).' };
    return { kind: null, name: 'no model', valid: false, note: p.inc && !p.sun ? "The inclined Earth-Moon orbit model needs the Sun's gravity. Turn it on too." : 'Eccentricity and inclination together are only in the full ephemeris. Turn on "Full ephemeris".' };
}
const deg = (r) => ((r * 180) / Math.PI).toFixed(1) + '°';
export function phaseText(kind, E) {
    if (!E || !kind)
        return '';
    switch (kind) {
        case 'er3bp': return `f₀ = ${deg(E.f0)}`;
        case 'hr4bp': return `θ₂ = ${deg(E.hrPhase * 2 * Math.PI)}`;
        case 'qhr4bp_ecc': return `θ₁ = ${deg(E.ecc[0])}, θ₂ = ${deg(E.ecc[1])}`;
        case 'qhr4bp_inc': return `θ₃ = ${deg(E.inc[0])}, θ₂ = ${deg(E.inc[1])}`;
        case 'hfem': return `f₀ = ${deg(E.f0)}, θ₁ = ${deg(E.ecc[0])}, θ₂ = ${deg(E.ecc[1])}, θ₃ = ${deg(E.inc[0])}`;
        default: return '';
    }
}
export function useEpochInfo(epoch, on) {
    const [E, setE] = useState(null);
    useEffect(() => {
        if (!on)
            return;
        let live = true;
        epochInfo(jdOf(epoch)).then((e) => live && setE(e), () => live && setE(null));
        return () => { live = false; };
    }, [epoch, on]);
    return on ? E : null;
}
export function ModelPanel({ p, set, epoch, setEpoch }) {
    const m = modelOf(p);
    const any = p.sun || p.ecc || p.inc || p.ephem;
    const E = useEpochInfo(epoch, any);
    const sw = (key, label, disabled = false) => (_jsxs("label", { className: `switch ${disabled ? 'off' : ''}`, children: [_jsx("input", { type: "checkbox", checked: p[key], disabled: disabled, onChange: (e) => set({ ...p, [key]: e.target.checked }) }), _jsx("span", { children: label })] }));
    return (_jsxs("div", { className: "model-panel", children: [_jsx("div", { className: "mp-title", children: "Perturbations" }), sw('ecc', "Moon's orbital eccentricity", p.ephem), sw('sun', "Sun's gravity", p.ephem), sw('inc', "Moon's orbital inclination", p.ephem), sw('ephem', 'Full ephemeris (everything)'), _jsxs("div", { className: `mp-model ${m.valid ? '' : 'bad'}`, children: ["Model: ", _jsx("b", { children: m.name })] }), _jsx("div", { className: "mp-note", children: m.note }), any && (_jsxs("label", { className: "epoch", children: ["Epoch (TDB)", _jsx("input", { type: "datetime-local", step: 1, min: "2011-01-01T00:00", max: EPOCH_MAX, value: epoch, onChange: (e) => e.target.value && setEpoch(e.target.value) })] })), any && m.valid && _jsx("div", { className: "mp-phase", children: phaseText(m.kind, E) || 'loading phases…' }), any && _jsx("div", { className: "mp-note", children: "With perturbations C is not conserved. C is set at the section in each model's own Earth-Moon frame (same position and angular-rate-normalized velocity); the regions and the graph show the CR3BP reference." })] }));
}
/** compact model + epoch switcher for the map / trajectory screens */
const QUICK = [
    { label: 'CR3BP', p: { ecc: false, sun: false, inc: false, ephem: false } },
    { label: 'ER3BP', p: { ecc: true, sun: false, inc: false, ephem: false } },
    { label: 'HR4BP', p: { ecc: false, sun: true, inc: false, ephem: false } },
    { label: 'QHR4BP-e', p: { ecc: true, sun: true, inc: false, ephem: false } },
    { label: 'QHR4BP-i', p: { ecc: false, sun: true, inc: true, ephem: false } },
    { label: 'HFEM', p: { ecc: false, sun: false, inc: false, ephem: true } },
];
const same = (a, b) => a.ecc === b.ecc && a.sun === b.sun && a.inc === b.inc && a.ephem === b.ephem;
function shiftEpoch(s, days) {
    const ms = Date.parse((s.length === 16 ? s + ':00' : s) + 'Z') + days * 864e5;
    return new Date(ms).toISOString().slice(0, s.length === 16 ? 16 : 19);
}
const R2D = 180 / Math.PI;
const PHASES = {
    er3bp: [{ label: 'f₀', title: "Moon's true anomaly at the epoch", get: (E) => E.f0 * R2D, set: (o, _E, d) => ({ ...o, f0: d / R2D }) }],
    hr4bp: [{ label: 'θ₂', title: 'Sun phase (angle of the Sun in the Earth-Moon frame)', get: (E) => E.hrPhase * 360, set: (o, _E, d) => ({ ...o, hrPhase: d / 360 }) }],
    qhr4bp_ecc: [
        { label: 'θ₁', title: 'eccentricity (apsidal) phase of the quasi-periodic Earth-Moon orbit', get: (E) => E.ecc[0] * R2D, set: (o, E, d) => ({ ...o, ecc: [d / R2D, (o.ecc ?? E.ecc)[1]] }) },
        { label: 'θ₂', title: 'Sun phase', get: (E) => E.ecc[1] * R2D, set: (o, E, d) => ({ ...o, ecc: [(o.ecc ?? E.ecc)[0], d / R2D] }) },
    ],
    qhr4bp_inc: [
        { label: 'θ₃', title: 'inclination (nodal) phase of the quasi-periodic Earth-Moon orbit', get: (E) => E.inc[0] * R2D, set: (o, E, d) => ({ ...o, inc: [d / R2D, (o.inc ?? E.inc)[1]] }) },
        { label: 'θ₂', title: 'Sun phase', get: (E) => E.inc[1] * R2D, set: (o, E, d) => ({ ...o, inc: [(o.inc ?? E.inc)[0], d / R2D] }) },
    ],
};
const wrap360 = (d) => ((d % 360) + 360) % 360;
/** compact model + epoch switcher for the map / trajectory screens, with hand-set phase angles */
export function ModelQuick({ p, set, epoch, setEpoch, ov, setOv }) {
    const any = p.sun || p.ecc || p.inc || p.ephem;
    const kind = modelOf(p).kind;
    const E0 = useEpochInfo(epoch, any);
    const specs = kind ? PHASES[kind] : undefined;
    const custom = !!ov && !!specs;
    const Eeff = E0 && ov ? { ...E0, ...ov } : E0;
    // slider values are local while dragging; the model is rebuilt 250 ms after the last move
    const [draft, setDraft] = useState(ov ?? null);
    useEffect(() => { setDraft(ov ?? null); }, [ov]);
    useEffect(() => {
        if (!setOv || !draft || JSON.stringify(draft) === JSON.stringify(ov))
            return;
        const id = setTimeout(() => setOv(draft), 250);
        return () => clearTimeout(id);
    }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
    const Ed = E0 && draft ? { ...E0, ...draft } : Eeff;
    const [found, setFound] = useState('');
    const findEpoch = async () => {
        if (!kind || !E0)
            return;
        const T = { ...E0, ...(draft ?? ov ?? {}) };
        setFound('searching 2020–2035…');
        const r = await closestEpoch(kind, T);
        const iso = new Date((r.jd - 2440587.5) * 864e5).toISOString().slice(0, 16);
        setEpoch(iso);
        setOv?.(null);
        setFound(`epoch set to ${iso.replace('T', ' ')} TDB, phase angles within ${r.errDeg.toFixed(1)}° (${r.angles.map((a) => ((a % 360) + 360) % 360).map((a) => a.toFixed(1) + '°').join(', ')}); HFEM now runs at this date`);
    };
    return (_jsxs("div", { className: "model-quick", children: [_jsx("div", { className: "seg wrap", children: QUICK.map((q) => (_jsx("button", { className: same(q.p, p) ? 'on' : '', onClick: () => set(q.p), children: q.label }, q.label))) }), _jsxs("div", { className: `row epoch-row ${any ? '' : 'dimmed'}`, title: any ? '' : 'CR3BP does not depend on the epoch', children: [_jsx("span", { children: "Epoch" }), _jsx("button", { onClick: () => setEpoch(shiftEpoch(epoch, -7)), children: "\u22127 d" }), _jsx("button", { onClick: () => setEpoch(shiftEpoch(epoch, -1)), children: "\u22121 d" }), _jsx("input", { type: "datetime-local", step: 1, min: "2011-01-01T00:00", max: EPOCH_MAX, value: epoch, onChange: (e) => e.target.value && setEpoch(e.target.value) }), _jsx("button", { onClick: () => setEpoch(shiftEpoch(epoch, 1)), children: "+1 d" }), _jsx("button", { onClick: () => setEpoch(shiftEpoch(epoch, 7)), children: "+7 d" })] }), _jsx(EpochByPhase, { setEpoch: (iso) => { setEpoch(iso); setOv?.(null); } }), specs && setOv && E0 && (_jsxs("div", { className: "phase-box", children: [_jsxs("label", { className: "switch small", children: [_jsx("input", { type: "checkbox", checked: custom, onChange: (e) => setOv(e.target.checked ? {} : null) }), " set the phase angles by hand (instead of from the epoch)"] }), specs.map((sp) => {
                        const v = wrap360(sp.get(custom ? Ed : E0));
                        return (_jsxs("label", { className: `row slider phase ${custom ? '' : 'dimmed'}`, title: sp.title, children: [_jsxs("span", { children: [_jsx("b", { children: sp.label }), " = ", v.toFixed(1), "\u00B0 ", _jsxs("span", { className: "dim", children: [sp.title, custom ? ` · epoch value ${wrap360(sp.get(E0)).toFixed(1)}°` : ''] })] }), _jsx("input", { type: "range", min: 0, max: 360, step: 0.5, value: v, disabled: !custom, onChange: (e) => setDraft(sp.set(draft ?? {}, E0, +e.target.value)) })] }, sp.label));
                    })] })), specs && setOv && E0 && custom && (_jsxs("div", { className: "row small", children: [_jsx("button", { onClick: findEpoch, title: "search the 2020-2035 phase table for the date whose phases are closest to these angles", children: "\u2192 closest real epoch" }), _jsx("span", { className: "dim", children: "so that HFEM (real ephemeris) can be run with about the same geometry" })] })), found && _jsx("div", { className: "dim small", children: found }), kind === 'hfem' && _jsx("div", { className: "dim small", children: "HFEM phases come from the ephemeris at the epoch (hand-set angles are not used; use \"closest real epoch\" in the other models first)." })] }));
}
/** find real epochs whose phase angles (theta1, theta2, theta3, optionally f0) are jointly closest to target values */
const ebp = { open: false, on: { th1: true, th2: true, th3: true, f0: false }, val: { th1: 0, th2: 0, th3: 0, f0: 0 }, y0: 2020, y1: 2035 };
const ANG = [
    { k: 'th1', label: 'θ₁', title: 'eccentricity (apsidal) phase of the quasi-periodic Earth–Moon orbit' },
    { k: 'th2', label: 'θ₂', title: 'Sun phase (mean of the eccentricity and inclination fits, which agree within ~2.4°)' },
    { k: 'th3', label: 'θ₃', title: 'inclination (nodal) phase of the quasi-periodic Earth–Moon orbit' },
    { k: 'f0', label: 'f₀', title: "Moon's true anomaly (ER3BP)" },
];
function EpochByPhase({ setEpoch }) {
    const [open, setOpen] = useState(ebp.open);
    const [on, setOn] = useState(ebp.on);
    const [val, setVal] = useState(ebp.val);
    const [y0, setY0] = useState(ebp.y0), [y1, setY1] = useState(ebp.y1);
    const [hits, setHits] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => { Object.assign(ebp, { open, on, val, y0, y1 }); }, [open, on, val, y0, y1]);
    const iso = (jd) => new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 16);
    const go = async () => {
        setBusy(true);
        const t = {};
        for (const a of ANG)
            if (on[a.k])
                t[a.k] = val[a.k];
        setHits(await searchEpochs(t, { jdA: jdOf(`${y0}-01-01T00:00`), jdB: jdOf(`${y1}-12-31T23:59`), n: 6 }));
        setBusy(false);
    };
    const years = Array.from({ length: 16 }, (_, k) => 2020 + k);
    if (!open)
        return _jsx("div", { className: "row small", children: _jsx("button", { onClick: () => setOpen(true), title: "find the real dates whose phase angles are closest to the values you set, all at once", children: "\u03B8 \u2192 epoch: find a date by its phase angles\u2026" }) });
    return (_jsxs("div", { className: "phase-box ebp", children: [_jsxs("div", { className: "row small", children: [_jsx("b", { children: "Find an epoch by its phase angles" }), _jsx("button", { className: "link small", style: { marginLeft: 'auto' }, onClick: () => setOpen(false), children: "close" })] }), _jsx("div", { className: "ebp-grid small", children: ANG.map((a) => (_jsxs("label", { className: `row ${on[a.k] ? '' : 'dimmed'}`, title: a.title, children: [_jsx("input", { type: "checkbox", checked: on[a.k], onChange: (e) => setOn({ ...on, [a.k]: e.target.checked }) }), _jsx("b", { children: a.label }), " = ", _jsx("input", { type: "number", step: 1, value: val[a.k], disabled: !on[a.k], style: { width: 64 }, onChange: (e) => setVal({ ...val, [a.k]: +e.target.value }) }), "\u00B0"] }, a.k))) }), _jsxs("div", { className: "row small", children: ["between", _jsx("select", { value: y0, onChange: (e) => setY0(+e.target.value), children: years.map((y) => _jsx("option", { value: y, children: y }, y)) }), " and", _jsx("select", { value: y1, onChange: (e) => setY1(+e.target.value), children: years.map((y) => _jsx("option", { value: y, children: y }, y)) }), _jsx("button", { className: "primary", onClick: go, disabled: busy || !ANG.some((a) => on[a.k]) || y1 < y0, children: busy ? 'searching…' : 'Search' })] }), hits && (hits.length ? (_jsx("div", { className: "ebp-wrap", children: _jsxs("table", { className: "small ebp-table", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "epoch (TDB)" }), _jsx("th", { children: "RMS" }), _jsx("th", { children: "max" }), ANG.filter((a) => on[a.k]).map((a) => _jsx("th", { children: a.label }, a.k)), _jsx("th", {})] }) }), _jsx("tbody", { children: hits.map((h) => (_jsxs("tr", { children: [_jsx("td", { children: iso(h.jd).replace('T', ' ') }), _jsxs("td", { children: [h.rmsDeg.toFixed(1), "\u00B0"] }), _jsxs("td", { children: [h.maxDeg.toFixed(1), "\u00B0"] }), ANG.filter((a) => on[a.k]).map((a) => _jsx("td", { children: h[a.k].toFixed(1) }, a.k)), _jsx("td", { children: _jsx("button", { onClick: () => setEpoch(iso(h.jd)), children: "Use" }) })] }, h.jd))) })] }) })) : _jsx("div", { className: "dim small", children: "no epoch found" })), _jsx("div", { className: "dim small", children: "The angles turn at different rates, so they rarely line up exactly; the list gives the best matches at least 3 days apart, ranked by the RMS of the angle errors. \"Use\" sets the epoch (and switches hand-set angles off), so every model, HFEM included, runs at that real date." })] }));
}
