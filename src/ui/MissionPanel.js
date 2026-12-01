import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
// Real missions: load a built-in one or an OEM / Horizons file, see its symbolic word,
// its boundary crossings (each usable as the section) and the maneuvers found in it.
import { useMemo, useRef, useState } from 'react';
import { parseMission, processMission, tdbToIso, BUILTIN } from '../core/mission';
import { NAMES, COLORS, css, textOn, isLunar } from '../core/symbols';
import { Sym } from './widgets';
const dataUrl = (f) => new URL(`data/missions/${f}`, document.baseURI).toString();
/** load and process a mission from its source (built-in missions are downloaded again) */
export async function loadMissionFrom(src, onProgress) {
    let text = src.text;
    if (src.builtin) {
        const b = BUILTIN.find((x) => x.id === src.builtin);
        if (!b)
            throw new Error(`unknown built-in mission ${src.builtin}`);
        onProgress?.(`downloading ${b.name}…`);
        const r = await fetch(dataUrl(b.file));
        if (!r.ok)
            throw new Error(`could not load ${b.file}`);
        text = await r.text();
    }
    if (!text)
        throw new Error('the mission file is missing');
    return processMission(parseMission(text, src.name), { burnThreshold: src.thr, onProgress });
}
export function MissionPanel({ mission, setMission, current, onUse, onBurn, fit, setFit, appBusy, overlay, setOverlay, onClose }) {
    const [busy, setBusy] = useState('');
    const [err, setErr] = useState('');
    const [thr, setThr] = useState(1);
    const [filter, setFilter] = useState('lunar');
    const [withBurns, setWithBurns] = useState(true);
    const [showAllWord, setShowAllWord] = useState(false);
    const lastText = useRef(null);
    const run = async (text, name, builtin) => {
        setErr('');
        setBusy('reading…');
        lastText.current = { text, name, builtin };
        try {
            const raw = parseMission(text, name);
            const m = await processMission(raw, { burnThreshold: thr, onProgress: setBusy });
            // a built-in mission is saved by its id, a file with its text
            setMission(m, builtin ? { builtin, name, thr } : { name, text, thr });
        }
        catch (e) {
            setErr(String(e?.message ?? e));
        }
        setBusy('');
    };
    const loadBuiltin = async (b) => {
        setBusy(`downloading ${b.name}…`);
        try {
            const r = await fetch(dataUrl(b.file));
            if (!r.ok)
                throw new Error(`could not load ${b.file}`);
            await run(await r.text(), b.name, b.id);
        }
        catch (e) {
            setErr(String(e?.message ?? e));
            setBusy('');
        }
    };
    const loadFile = async (f) => run(await f.text(), f.name.replace(/\.[^.]+$/, ''));
    const crossings = useMemo(() => {
        if (!mission)
            return [];
        const c = mission.crossings;
        if (filter === 'all')
            return c;
        if (filter === 'usable')
            return c.filter((x) => x.piece);
        return c.filter((x) => x.piece && !isLunar(x.src) && isLunar(x.tgt));
    }, [mission, filter]);
    const chip = (id) => _jsx("span", { className: "chip", style: { background: css(COLORS[id]), color: textOn(COLORS[id]) }, children: _jsx(Sym, { name: NAMES[id] }) });
    const W = showAllWord ? 100000 : 60;
    return (_jsxs("div", { className: "mission-pop", children: [_jsxs("div", { className: "row", children: [_jsx("b", { children: "Real missions" }), _jsx("span", { className: "dim small", children: "built-in: Artemis I/II \u00B7 any other mission: load a CCSDS OEM or JPL Horizons vector table (Earth- or Moon-centered, km and km/s)" }), _jsx("button", { className: "link", style: { marginLeft: 'auto' }, onClick: onClose, children: "close \u2715" })] }), _jsxs("div", { className: "row", children: [BUILTIN.map((b) => _jsx("button", { disabled: !!busy, onClick: () => loadBuiltin(b), title: b.note, children: b.name }, b.id)), _jsxs("label", { className: "filebtn", children: ["Load a file\u2026", _jsx("input", { type: "file", accept: ".txt,.oem,.csv,.xml,*", onChange: (e) => { const f = e.target.files?.[0]; if (f)
                                    loadFile(f); e.target.value = ''; } })] })] }), _jsxs("div", { className: "row small", children: [_jsxs("label", { children: ["maneuver threshold ", _jsx("input", { type: "number", min: 0.05, step: 0.1, value: thr, style: { width: 60 }, onChange: (e) => setThr(Math.max(0.01, +e.target.value)) }), " m/s"] }), lastText.current && _jsx("button", { className: "link small", disabled: !!busy, onClick: () => run(lastText.current.text, lastText.current.name, lastText.current.builtin), children: "re-detect" }), busy && _jsx("span", { className: "dim", children: busy }), err && _jsx("span", { className: "badtxt", children: err })] }), mission && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mission-sum small", children: [_jsx("b", { children: mission.name }), " \u00B7 ", mission.source, ", ", mission.frame, ", center ", mission.center, " \u00B7 ", mission.jd.length, " states \u00B7 ", tdbToIso(mission.jd[0], false), " \u2026 ", tdbToIso(mission.jd[mission.jd.length - 1], false), " TDB \u00B7 C from ", Math.min(...mission.C).toFixed(3), " to ", Math.max(...mission.C).toFixed(3), _jsxs("label", { className: "switch", style: { marginLeft: 8 }, children: [_jsx("input", { type: "checkbox", checked: overlay, onChange: (e) => setOverlay(e.target.checked) }), " draw it on the screens"] }), _jsx("button", { className: "small", style: { marginLeft: 8 }, disabled: !!busy || !!appBusy, title: "unload the mission: its trajectory, crossing marks and section link are removed (your word, point and maneuvers stay)", onClick: () => { setMission(null); lastText.current = null; setErr(''); }, children: "\u2715 Remove mission" })] }), _jsxs("div", { className: "small", children: [_jsx("b", { children: "Symbolic word" }), " (", mission.tokens.length, " symbols; each sample classified at its own C)"] }), _jsxs("div", { className: "mission-word", children: [mission.tokens.slice(0, W).map((id, q) => (_jsxs("span", { className: "mw", title: tdbToIso(mission.tokJd[q]), children: [chip(id), _jsx("span", { className: "dim", children: tdbToIso(mission.tokJd[q], false).slice(5, 16).replace('T', ' ') })] }, q))), mission.tokens.length > W && _jsxs("button", { className: "link small", onClick: () => setShowAllWord(true), children: ["show all ", mission.tokens.length] })] }), _jsxs("div", { className: "row small", children: [_jsx("b", { children: "Crossings" }), _jsxs("select", { value: filter, onChange: (e) => setFilter(e.target.value), children: [_jsx("option", { value: "lunar", children: "into the lunar region (M_*)" }), _jsx("option", { value: "usable", children: "all usable as a section" }), _jsx("option", { value: "all", children: "all" })] }), _jsxs("label", { className: "switch", children: [_jsx("input", { type: "checkbox", checked: withBurns, onChange: (e) => setWithBurns(e.target.checked) }), " also load the maneuvers into screen 5"] }), _jsxs("label", { className: "switch", title: "re-solve each maneuver in the app's HFEM so that the trajectory passes through the real position after it (the detected impulses alone drift away)", children: [_jsx("input", { type: "checkbox", checked: fit, onChange: (e) => setFit(e.target.checked) }), " fit them to the real trajectory"] }), appBusy && _jsx("span", { className: "dim", children: appBusy })] }), _jsxs("div", { className: "mission-table", children: [_jsxs("table", { children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", {}), _jsx("th", { children: "date (TDB)" }), _jsx("th", { children: "edge" }), _jsx("th", { children: "C" }), _jsx("th", { children: "\u03C8\u2081 / s" }), _jsx("th", { children: "\u03C8\u2082" }), _jsx("th", { children: "z" }), _jsx("th", { children: "\u03C8\u2083" })] }) }), _jsx("tbody", { children: crossings.slice(0, 400).map((c, q) => (_jsxs("tr", { className: current && current.jd === c.jd ? 'cur' : '', children: [_jsx("td", { children: c.piece ? _jsx("button", { className: "primary", disabled: !!appBusy, onClick: () => onUse(c, withBurns), children: "Use" }) : _jsx("span", { className: "dim", title: "this crossing is not on a section boundary piece at its C", children: "\u2013" }) }), _jsx("td", { children: tdbToIso(c.jd).replace('T', ' ') }), _jsxs("td", { children: [chip(c.src), " \u2192 ", chip(c.tgt)] }), _jsx("td", { children: c.C.toFixed(4) }), _jsx("td", { children: Number.isFinite(c.s) ? c.s.toFixed(3) : '–' }), _jsxs("td", { children: [c.psi2.toFixed(2), "\u00B0"] }), _jsx("td", { children: c.z.toFixed(4) }), _jsxs("td", { children: [c.psi3.toFixed(2), "\u00B0"] })] }, q))) })] }), crossings.length > 400 && _jsxs("div", { className: "dim small", children: ["first 400 of ", crossings.length] })] }), _jsxs("div", { className: "small", children: [_jsx("b", { children: "Maneuvers found" }), " \u2014 click one to open its \u0394v map with the executed \u0394v marked (", mission.burns.length, "; velocity jumps against HFEM propagation between samples, as one impulse at the middle of each burn; directions in VNB about the Moon)"] }), _jsx("div", { className: "mission-table", children: _jsxs("table", { children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", {}), _jsx("th", { children: "date (TDB)" }), _jsx("th", { children: "|\u0394v| m/s" }), _jsx("th", { children: "\u03B1" }), _jsx("th", { children: "\u03B2" }), _jsx("th", { children: "to Moon km" }), _jsx("th", { children: "to Earth km" })] }) }), _jsx("tbody", { children: mission.burns.map((b, q) => (_jsxs("tr", { className: "clickable", onClick: () => onBurn(b), title: "open the \u0394v map at this maneuver (screen 5) with the executed \u0394v marked", children: [_jsx("td", { children: _jsx("button", { disabled: !!appBusy, children: "\u0394v map \u2192" }) }), _jsx("td", { children: tdbToIso(b.jd).replace('T', ' ') }), _jsx("td", { children: b.mag.toFixed(3) }), _jsxs("td", { children: [b.alpha.toFixed(1), "\u00B0"] }), _jsxs("td", { children: [b.beta.toFixed(1), "\u00B0"] }), _jsx("td", { children: b.rMoon.toFixed(0) }), _jsx("td", { children: b.rEarth.toFixed(0) })] }, q))) })] }) }), _jsx("div", { className: "dim small", children: "Use a crossing: C, the word, the section point (\u03C8\u2081 or s, \u03C8\u2082, z, \u03C8\u2083), the HFEM model and the epoch are set from it, so screens 2\u20135 start from the real state; the real trajectory is drawn in purple for comparison. Samples are hourly (Horizons) or minutes apart (OEM); close to the Earth or in low lunar orbit the point-mass HFEM cannot separate small maneuvers from model error, so raise the threshold there." })] }))] }));
}
