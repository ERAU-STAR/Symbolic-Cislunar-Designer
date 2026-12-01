import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
// Screen 4: impulsive maneuvers on the chosen trajectory. Every change re-propagates
// the whole plan at once (one trajectory, a few ms to ~100 ms depending on the model).
// Sequential design: burns are applied in the order they are made. Each burn either changes the
// future (the state before it is kept) or the past (the state after it is kept; before = after - dv).
// A new burn is a draft: its time follows the time slider until "Done".
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { sectionStateOn } from '../core/boundary';
import { TSTAR_DAYS, LSTAR_KM, MU } from '../core/constants';
import { COLORS, css, textOn } from '../core/symbols';
import { matchLength, wordNames } from '../core/words';
import { buildModel, ovKey } from '../core/modelSetup';
import { makeDyn } from '../core/models';
import { sectionOpts } from '../core/icmap';
import { runPlanSeq, sideOf, FRAME_LABEL, COMP_LABEL, ALPHA_HINT, BETA_HINT, dvOf } from '../core/maneuver';
import { DvMap } from './DvMap';
import { RegionView, FULL_VIEW } from './RegionView';
import { Sym } from './widgets';
import { display, Inertial } from './TrajScreen';
const Traj3D = lazy(() => import('./Traj3D').then((m) => ({ default: m.Traj3D })));
const SEG_COL = ['#000000', '#1d4ed8', '#c2410c', '#15803d', '#7e22ce', '#be123c', '#0e7490'];
const keep = { frame: 'rot', e: 0, sel: 0, showMap: true, newSide: 'future', t: null };
function NumField({ value, dec, onCommit, w = 96 }) {
    const [txt, setTxt] = useState(value.toFixed(dec));
    const [edit, setEdit] = useState(false);
    useEffect(() => { if (!edit)
        setTxt(value.toFixed(dec)); }, [value, dec, edit]);
    const commit = () => { setEdit(false); const v = parseFloat(txt); if (Number.isFinite(v) && v !== value)
        onCommit(v);
    else
        setTxt(value.toFixed(dec)); };
    return _jsx("input", { className: "numf", style: { width: w }, type: "text", inputMode: "decimal", value: txt, onFocus: () => setEdit(true), onChange: (e) => setTxt(e.target.value), onBlur: commit, onKeyDown: (e) => { if (e.key === 'Enter')
            e.target.blur(); if (e.key === 'Escape') {
            setTxt(value.toFixed(dec));
            setEdit(false);
        } } });
}
export function ManeuverScreen({ C, pick, piece, horizonDays, setHorizonDays, user, userB, coarse, modelName, modelKind, jd, phase, modelControls, slice, burns, setBurns, ov, overlay, focus, retKm = 0 }) {
    const [dyn, setDyn] = useState(null);
    const [params, setParams] = useState(null);
    useEffect(() => {
        let live = true;
        setDyn(null);
        buildModel(modelKind, jd, horizonDays, ov).then((p) => { if (live) {
            setParams(p);
            setDyn(makeDyn(p));
        } });
        return () => { live = false; };
    }, [modelKind, jd, horizonDays, ovKey(ov)]); // eslint-disable-line react-hooks/exhaustive-deps
    const modelKey = modelKind === 'cr3bp' ? 'cr3bp' : `${modelKind}@${jd.toFixed(5)}@h${horizonDays}${modelKind !== 'hfem' ? ovKey(ov) : ''}`;
    const sopt = useMemo(() => sectionOpts(modelKind, dyn, slice), [modelKind, dyn, slice]);
    const s0 = useMemo(() => sectionStateOn(piece, pick.psi1, pick.psi2, C, sopt), [pick, C, piece, sopt]);
    const [frame, setFrameS] = useState(keep.frame);
    const setFrame = (f) => { keep.frame = f; setFrameS(f); };
    const [e10, setE10S] = useState(keep.e); // nudge size: 10^e m/s and 10^e deg
    const setE10 = (e) => { keep.e = e; setE10S(e); };
    const [sel, setSelS] = useState(keep.sel);
    const setSel = (id) => { keep.sel = id; setSelS(id); };
    const [showMap, setShowMapS] = useState(keep.showMap);
    const setShowMap = (b) => { keep.showMap = b; setShowMapS(b); };
    const [newSide, setNewSideS] = useState(keep.newSide); // side of the next burn
    const setNewSide = (b) => { keep.newSide = b; setNewSideS(b); };
    const [tSel, setTSelS] = useState(keep.t); // time slider [days]; null = end of the trajectory
    const setTSel = (t) => { keep.t = t; setTSelS(t); };
    const [showGhost, setShowGhost] = useState(true);
    const [copied, setCopied] = useState('');
    void userB;
    const t0 = performance.now();
    const plan = useMemo(() => (s0 && dyn ? runPlanSeq(dyn, s0, C, horizonDays, burns, retKm) : null), [s0, dyn, C, horizonDays, burns, retKm]);
    const ms = performance.now() - t0;
    const ghost = useMemo(() => (s0 && dyn ? runPlanSeq(dyn, s0, C, horizonDays, [], retKm) : null), [s0, dyn, C, horizonDays, retKm]);
    const selBurn = burns.find((b) => b.id === sel) ?? null;
    // focus a burn (from the mission panel): select it, show its dv map, move the time slider there
    const focused = useRef(0);
    useEffect(() => {
        if (!focus || focus.nonce === focused.current)
            return;
        const b = burns.find((x) => x.id === focus.id);
        if (!b)
            return;
        setSel(b.id);
        setShowMap(true);
        setTSel(b.tDays);
        focused.current = focus.nonce;
    }, [focus?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
    // a selection that no longer exists (burns replaced) is dropped
    useEffect(() => { if (sel && !burns.some((b) => b.id === sel))
        setSel(0); }, [burns, sel]); // eslint-disable-line react-hooks/exhaustive-deps
    if (!s0 || !plan || !ghost || !dyn || !params) {
        return (_jsxs("div", { className: "traj-screen", children: [_jsx("div", { className: "traj-view empty", children: !s0 ? `This point is forbidden at C = ${C.toFixed(4)}.` : `Loading the ${modelName} model…` }), _jsx("div", { className: "traj-side", children: modelControls })] }));
    }
    const T = plan.t, PP = plan.P, II = plan.I, breaks = plan.breaks, n = T.length;
    const tMin = -horizonDays + 0.01, tMax = horizonDays - 0.01;
    const okTime = (t) => t > tMin && t < tMax && Math.abs(t) > 1e-4;
    const tEndD = plan.tEnd * TSTAR_DAYS, tStartD = (T[0] ?? 0) * TSTAR_DAYS;
    const tNowD = Math.min(tMax, Math.max(tMin, tSel ?? tEndD)), tNow = tNowD / TSTAR_DAYS;
    let upto = 1;
    for (let i = 1; i < n; i++)
        if (T[i] <= tNow + 1e-12)
            upto = i;
    const xs = PP.slice(0, upto + 1).map((p) => p[0]), ys = PP.slice(0, upto + 1).map((p) => p[1]);
    const G = display(ghost.tokens, ghost.times, coarse), F = display(plan.tokens, plan.times, coarse);
    // changed symbols: everything between the common beginning and the common end of the two words
    let pre = 0;
    while (pre < F.names.length && pre < G.names.length && F.names[pre] === G.names[pre])
        pre++;
    let suf = 0;
    while (suf < F.names.length - pre && suf < G.names.length - pre && F.names[F.names.length - 1 - suf] === G.names[G.names.length - 1 - suf])
        suf++;
    const anyOn = burns.some((b) => b.on);
    const changed = (q) => anyOn && q >= pre && q < F.names.length - suf;
    const sameWord = F.names.length === G.names.length && F.names.every((nm, q) => nm === G.names[q]);
    // your word is matched from the symbol at the section time
    const userLen = wordNames(user, coarse).length;
    let k0 = 0;
    for (let q = 0; q < plan.times.length; q++)
        if (plan.times[q] <= 0)
            k0 = q;
    const m = matchLength(plan.tokens.slice(k0), user, coarse);
    const stop = (st) => (st === 1 ? 'Moon impact' : st === 2 ? 'Earth impact' : st === 4 ? 'Earth return ⊕' : 'horizon');
    const nextId = () => Math.max(0, ...burns.map((b) => b.id)) + 1;
    const upd = (id, f) => setBurns(burns.map((b) => (b.id === id ? f(b) : b)));
    /** a new burn is a draft at the time slider; only one draft at a time */
    const newDraft = (v) => {
        if (!okTime(tNowD))
            return;
        const id = nextId();
        setBurns([...burns.filter((b) => !b.draft), { id, tDays: +tNowD.toFixed(4), frame: 'vnb-moon', mag: v?.mag ?? 0, alpha: v?.alpha ?? 0, beta: v?.beta ?? 0, on: true, side: newSide, draft: true }]);
        setSel(id);
    };
    const done = (id) => { upd(id, (x) => ({ ...x, draft: false })); setSel(0); };
    const remove = (id) => { setBurns(burns.filter((x) => x.id !== id)); if (sel === id)
        setSel(0); };
    const onTime = (t) => {
        setTSel(t);
        if (selBurn?.draft && okTime(t))
            upd(selBurn.id, (x) => ({ ...x, tDays: +t.toFixed(4) }));
    };
    const step = 10 ** e10, astep = 10 ** Math.min(1, e10);
    const r6 = (v) => +v.toFixed(6);
    const label = (b) => (b.draft ? 'new Δv' : `Δv${burns.filter((x) => !x.draft).indexOf(b) + 1}`);
    // the dv map: the selected burn (its time; a draft follows the slider), or a new burn at the time slider
    const selIdx = selBurn ? burns.indexOf(selBurn) : -1;
    const mapT = selBurn ? (selBurn.draft ? tNowD : selBurn.tDays) : tNowD;
    const mapPrior = selBurn ? burns.slice(0, selIdx).filter((b) => b.on) : burns.filter((b) => b.on && !b.draft);
    const mapSide = selBurn ? sideOf(selBurn) : newSide;
    const mapFrame = selBurn?.frame ?? 'vnb-moon';
    const onMapSet = (mag, alpha, beta) => {
        if (selBurn)
            upd(selBurn.id, (x) => ({ ...x, mag, alpha, beta, ...(x.draft ? { tDays: +mapT.toFixed(4) } : {}) }));
        else
            newDraft({ mag, alpha, beta });
    };
    const exportData = () => ({
        model: modelName, epoch_jd_tdb: modelKind === 'cr3bp' ? null : jd, phases: phase || null, C_section: C,
        design: 'sequential: burns applied in the order listed; "future" keeps the state before the burn, "past" keeps the state after it',
        section: { boundary: piece.shape.id, ...(piece.shape.unit === 'deg' ? { psi1_deg: pick.psi1 } : { s_ndim: pick.psi1 }), psi2_deg: pick.psi2, z_ndim: slice.z, psi3_deg: slice.psi3, ic_mapping: slice.mapping },
        section_state: s0, units: { length_km: LSTAR_KM, time_days_per_TU: TSTAR_DAYS, mu: MU }, horizon_days: horizonDays,
        burns: plan.burns.map((r, q) => ({
            order: q + 1, label: label(r.burn), draft: !!r.burn.draft, changes: sideOf(r.burn), on: r.burn.on, reached: r.reached, t_days: r.burn.tDays, frame: r.burn.frame,
            dv_mag_ms: r.dvMag, alpha_deg: r.burn.alpha, beta_deg: r.burn.beta,
            dv_components_ms: { [COMP_LABEL[r.burn.frame].join('')]: dvOf(r.burn) },
            dv_rotating_xyz_ms: r.dvRot ?? null, dv_inertial_kms: r.dvInertial ?? null, C_before: r.CBefore ?? null, C_after: r.CAfter ?? null,
            model_state_before: r.yBefore ?? null, model_state_after: r.yAfter ?? null,
        })),
        total_dv_ms: plan.totalDv, start_days: tStartD, end: { stop: stop(plan.status), days: tEndD },
        word_without_burns: G.names, word_with_burns: F.names, entry_days: F.t.map((t) => t * TSTAR_DAYS),
    });
    const download = () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' }));
        a.download = `maneuvers_${modelKind}_C${C.toFixed(4)}_${burns.length}burns.json`;
        a.click();
    };
    const jump = (tau) => onTime(+(tau * TSTAR_DAYS).toFixed(4));
    const timeline = [
        ...F.names.map((nm, q) => ({ k: 'tok', nm, id: F.ids[q], t: F.t[q], q })),
        ...plan.burns.filter((r) => r.reached).map((r) => ({ k: 'burn', b: r.burn, t: r.tau })),
        { k: 'now', t: 0 },
    ].sort((a, b) => a.t - b.t || (a.k === 'tok' ? 1 : -1));
    // label of the burn at each break of the drawn trajectory (breaks are in time order, labels in design order)
    const reachedB = plan.burns.filter((r) => r.reached);
    const breakLabels = breaks.map((b) => { const t = T[b]; let best = reachedB[0], d = Infinity; for (const r of reachedB) {
        const e = Math.abs(r.tau - t);
        if (e < d) {
            d = e;
            best = r;
        }
    } return best ? label(best.burn) : ''; });
    const trajView = frame === 'rot'
        ? _jsx(RegionView, { C: C, overlay: overlay, traj: { x: xs, y: ys, start: 0, breaks, breakLabels, ghost: showGhost && anyOn ? { x: ghost.P.map((p) => p[0]), y: ghost.P.map((p) => p[1]) } : undefined }, marker: [xs[xs.length - 1], ys[ys.length - 1]], initialView: FULL_VIEW })
        : frame === 'inertial'
            ? _jsx(Inertial, { P: II.slice(0, upto + 1), breaks: breaks })
            : _jsx(Suspense, { fallback: _jsx("div", { className: "empty", children: "Loading the 3D viewer\u2026" }), children: _jsx(Traj3D, { P: PP, I: II, start: 0, upto: upto, C: C, piece: piece, zSec: slice.z, breaks: breaks }) });
    const sideButtons = (v, set) => (_jsxs("div", { className: "seg side-seg", children: [_jsx("button", { className: v === 'future' ? 'on' : '', onClick: (e) => { e.stopPropagation(); set('future'); }, title: "the state before the burn is kept; the trajectory after it changes", children: "changes the future \u2192" }), _jsx("button", { className: v === 'past' ? 'on' : '', onClick: (e) => { e.stopPropagation(); set('past'); }, title: "the state after the burn is kept; the trajectory before it changes (state before = state after \u2212 \u0394v)", children: "\u2190 changes the past" })] }));
    return (_jsxs("div", { className: "traj-screen man-screen", children: [_jsxs("div", { className: `man-views ${showMap ? 'with-map' : ''}`, children: [_jsxs("div", { className: "traj-view", children: [_jsxs("div", { className: "seg overlay", children: [_jsx("button", { className: frame === 'rot' ? 'on' : '', onClick: () => setFrame('rot'), children: "Rotating" }), _jsx("button", { className: frame === 'inertial' ? 'on' : '', onClick: () => setFrame('inertial'), children: "Inertial" }), _jsx("button", { className: frame === '3d' ? 'on' : '', onClick: () => setFrame('3d'), children: "3D" })] }), trajView] }), showMap && (_jsxs("div", { className: "man-map", children: [_jsx("div", { className: "small map-for", children: selBurn
                                    ? _jsxs(_Fragment, { children: ["\u0394v map for ", _jsx("b", { children: label(selBurn) }), selBurn.draft ? ' (follows the time slider until Done)' : '', " ", _jsx("button", { className: "link small", onClick: () => setSel(0), children: "show a new burn instead" })] })
                                    : _jsxs(_Fragment, { children: ["\u0394v map for a ", _jsx("b", { children: "new burn" }), " at the time slider \u00B7 click the map to place it"] }) }), _jsx(DvMap, { dyn: dyn, params: params, modelKey: modelKey, s0: s0, C: C, horizonDays: horizonDays, prior: mapPrior, tDays: mapT, frame: mapFrame, side: mapSide, current: selBurn && Math.abs(selBurn.tDays - mapT) < 1e-3 ? selBurn : null, piece: piece, user: user, coarse: coarse, onSet: onMapSet, retKm: retKm, focus: focus && selBurn && selBurn.id === focus.id ? { nonce: focus.nonce, mag: selBurn.mag, beta: selBurn.beta } : null })] }))] }), _jsxs("div", { className: "traj-side", children: [modelControls, _jsxs("div", { className: "man-head", children: [_jsx("b", { children: "Maneuvers" }), _jsxs("span", { className: "dim small", children: [modelName, " \u00B7 C = ", C.toFixed(4), " at the section \u00B7 ", ms < 1 ? '<1' : ms.toFixed(0), " ms per update"] })] }), _jsxs("label", { className: "row small", children: [_jsx("input", { type: "checkbox", checked: showMap, onChange: (e) => setShowMap(e.target.checked) }), " \u0394v map next to the trajectory"] }), _jsxs("label", { className: "row slider", children: ["Time ", _jsxs("b", { children: [tNowD.toFixed(3), " d"] }), _jsxs("span", { className: "dim", children: [tStartD.toFixed(1), " \u2026 ", tEndD.toFixed(1), " d (", stop(plan.status), ")"] }), _jsx("input", { type: "range", min: tMin, max: tMax, step: 0.01, value: tNowD, onChange: (e) => onTime(+e.target.value) })] }), !selBurn?.draft && (_jsxs("div", { className: "new-burn", children: [_jsxs("div", { className: "row small", children: [_jsx("span", { children: "Next burn" }), sideButtons(newSide, setNewSide)] }), _jsxs("div", { className: "row", children: [_jsxs("button", { className: "primary", disabled: !okTime(tNowD), onClick: () => newDraft(), children: ["+ New \u0394v at ", tNowD.toFixed(2), " d"] }), burns.length > 0 && _jsx("button", { onClick: () => { setBurns([]); setSel(0); }, children: "Remove all" })] })] })), _jsxs("label", { className: "row small", children: [_jsx("input", { type: "checkbox", checked: showGhost, onChange: (e) => setShowGhost(e.target.checked) }), " show the trajectory without burns"] }), _jsxs("label", { className: "row small step-sl", title: "how much one press of a \u2212 / + button changes |\u0394v| (m/s) and the angles \u03B1, \u03B2 (degrees)", children: ["\u2212/+ button size", _jsx("input", { type: "range", min: -3, max: 2, step: 1, value: e10, onChange: (e) => setE10(+e.target.value) }), _jsxs("span", { className: "dim", children: [step >= 1 ? step.toFixed(0) : step, " m/s \u00B7 ", astep >= 1 ? astep.toFixed(0) : astep, "\u00B0 per press"] })] }), burns.map((b, q) => {
                        const r = plan.burns[q];
                        const segIdx = plan.burns.filter((x) => x.reached && x.burn.tDays <= b.tDays).length;
                        const isSel = sel === b.id;
                        return (_jsxs("div", { className: `burn ${isSel ? 'sel' : ''} ${!b.on ? 'off' : ''} ${b.draft ? 'draft' : ''}`, onClick: () => { if (!isSel) {
                                setSel(b.id);
                                if (!b.draft)
                                    setTSel(b.tDays);
                            } }, children: [_jsxs("div", { className: "row", children: [_jsx("span", { className: "burn-tag", style: { background: b.draft ? '#f59e0b' : SEG_COL[segIdx % SEG_COL.length] }, children: label(b) }), _jsx("span", { children: "at" }), _jsx(NumField, { value: b.tDays, dec: 4, w: 84, onCommit: (v) => { const t = Math.min(tMax, Math.max(tMin, v)); upd(b.id, (x) => ({ ...x, tDays: t })); if (isSel)
                                                setTSel(t); } }), _jsx("span", { children: "d" }), !b.draft && _jsxs("label", { className: "switch small", onClick: (e) => e.stopPropagation(), children: [_jsx("input", { type: "checkbox", checked: b.on, onChange: (e) => upd(b.id, (x) => ({ ...x, on: e.target.checked })) }), " on"] }), _jsx("button", { className: "link small", onClick: (e) => { e.stopPropagation(); remove(b.id); }, children: b.draft ? 'cancel' : 'remove' })] }), sideButtons(sideOf(b), (sd) => upd(b.id, (x) => ({ ...x, side: sd }))), !b.draft && _jsx("input", { type: "range", className: "burn-t", min: tMin, max: tMax, step: 0.01, value: b.tDays, onChange: (e) => { const t = +e.target.value; upd(b.id, (x) => ({ ...x, tDays: t })); if (isSel)
                                        setTSel(t); } }), b.draft && _jsx("div", { className: "dim small", children: "Move the time slider to choose where to burn, pick the \u0394v on the map or below, then press Done." }), _jsxs("div", { className: "row small", children: [_jsx("select", { value: b.frame, onChange: (e) => upd(b.id, (x) => ({ ...x, frame: e.target.value })), children: Object.keys(FRAME_LABEL).map((f) => _jsx("option", { value: f, children: FRAME_LABEL[f] }, f)) }), !b.draft && _jsx("button", { className: "link small", onClick: () => jump(r.tau), children: "go to" })] }), _jsxs("div", { className: "nudge", children: [_jsx("span", { children: "|\u0394v|" }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, mag: r6(Math.max(0, x.mag - step)) })), children: "\u2212" }), _jsx(NumField, { value: b.mag, dec: 4, onCommit: (v) => upd(b.id, (x) => ({ ...x, mag: Math.max(0, v) })) }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, mag: r6(x.mag + step) })), children: "+" }), _jsx("span", { className: "dim small", children: "m/s" })] }), _jsxs("div", { className: "nudge", children: [_jsx("span", { children: "\u03B1" }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, alpha: r6(x.alpha - astep) })), children: "\u2212" }), _jsx(NumField, { value: b.alpha, dec: 3, onCommit: (v) => upd(b.id, (x) => ({ ...x, alpha: v })) }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, alpha: r6(x.alpha + astep) })), children: "+" }), _jsx("span", { className: "dim small", children: "\u00B0 in-plane" })] }), _jsxs("div", { className: "nudge", children: [_jsx("span", { children: "\u03B2" }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, beta: r6(Math.max(-90, x.beta - astep)) })), children: "\u2212" }), _jsx(NumField, { value: b.beta, dec: 3, onCommit: (v) => upd(b.id, (x) => ({ ...x, beta: Math.max(-90, Math.min(90, v)) })) }), _jsx("button", { onClick: () => upd(b.id, (x) => ({ ...x, beta: r6(Math.min(90, x.beta + astep)) })), children: "+" }), _jsx("span", { className: "dim small", children: "\u00B0 out of plane" })] }), _jsxs("div", { className: "dim small", children: ["\u03B1: ", ALPHA_HINT[b.frame], " \u00B7 \u03B2: ", BETA_HINT[b.frame], sideOf(b) === 'past' ? ' · directions measured on the kept velocity (after the burn)' : ''] }), b.note && _jsx("div", { className: "small burn-note", children: b.note }), _jsxs("div", { className: "dim small", children: [COMP_LABEL[b.frame].map((c, i) => `${c} ${dvOf(b)[i].toFixed(3)}`).join(', '), " m/s", r.reached ? _jsxs(_Fragment, { children: [" \u00B7 C ", r.CBefore.toFixed(5), " \u2192 ", r.CAfter.toFixed(5), r.dvRot && _jsxs(_Fragment, { children: [" \u00B7 rotating x, y, z = ", r.dvRot.map((v) => v.toFixed(2)).join(', '), " m/s"] })] })
                                            : b.on ? (okTime(b.tDays) ? ' · not reached (the trajectory does not exist at this time)' : ' · not at the section time t = 0') : ' · off'] }), b.draft
                                    ? _jsxs("div", { className: "row", children: [_jsx("button", { className: "primary", disabled: !r.reached, onClick: (e) => { e.stopPropagation(); done(b.id); }, children: "\u2713 Done" }), _jsx("button", { onClick: (e) => { e.stopPropagation(); remove(b.id); }, children: "Cancel" })] })
                                    : isSel && _jsx("div", { className: "row", children: _jsx("button", { onClick: (e) => { e.stopPropagation(); setSel(0); }, children: "Close" }) })] }, b.id));
                    }), burns.length === 0 && _jsx("div", { className: "dim small", children: "Move the time slider: the \u0394v map shows what a burn at that time would do. Click the map (or \"+ New \u0394v\") to place a burn, choose whether it changes the future or the past, set |\u0394v|, \u03B1 and \u03B2, then press Done. Burns are applied in the order they are made; click a burn to see its map again." }), _jsxs("div", { className: "man-sum", children: [_jsxs("div", { children: ["Total \u0394v ", _jsxs("b", { children: [plan.totalDv.toFixed(3), " m/s"] }), " in ", plan.burns.filter((r) => r.reached).length, " burn(s) \u00B7 ", tStartD.toFixed(2), " \u2026 ", tEndD.toFixed(2), " d (", stop(plan.status), ")"] }), _jsxs("div", { children: [m >= userLen ? _jsxs("span", { className: "ok", children: ["Realizes your word (", userLen, " symbols from the section)"] }) : _jsxs("span", { className: "warn", children: ["Your word: ", m, " of ", userLen, " symbols from the section"] }), anyOn && _jsxs("span", { className: "dim", children: [" \u00B7 ", sameWord ? 'same word as without burns' : 'changed symbols are outlined in red'] })] })] }), _jsxs("div", { className: "timeline", children: [timeline.map((e, q) => e.k === 'burn'
                                ? _jsxs("div", { className: "tl burnmark", onClick: () => { setSel(e.b.id); jump(e.t); }, children: [_jsx("span", { className: "burn-tag small", style: e.b.draft ? { background: '#f59e0b' } : undefined, children: label(e.b) }), _jsxs("span", { className: "dim", children: [(e.t * TSTAR_DAYS).toFixed(2), " d"] })] }, 'b' + q)
                                : e.k === 'now'
                                    ? _jsx("div", { className: "tl now", children: "now" }, 'n' + q)
                                    : (_jsxs("div", { className: `tl ${e.t <= tNow ? '' : 'future'} ${changed(e.q) ? 'changed' : ''}`, onClick: () => jump(e.t), children: [_jsx("span", { className: "chip", style: { background: css(COLORS[e.id]), color: textOn(COLORS[e.id]) }, children: _jsx(Sym, { name: e.nm }) }), _jsxs("span", { className: "dim", children: [(e.t * TSTAR_DAYS).toFixed(2), " d"] })] }, q))), (plan.status === 1 || plan.status === 2) && _jsx("div", { className: "tl", children: _jsx("span", { className: "dim", children: "impact \u2605" }) }), plan.status === 4 && _jsx("div", { className: "tl", children: _jsx("span", { className: "ret-mark", children: "\u2295 Earth return" }) })] }), anyOn && (_jsxs("details", { children: [_jsx("summary", { className: "small", children: "Word without the burns" }), _jsx("div", { className: "small", children: G.names.map((nm, q) => _jsxs("span", { children: [_jsx(Sym, { name: nm }), " "] }, q)) })] })), _jsxs("label", { className: "row slider", children: ["Horizon ", _jsxs("b", { children: [horizonDays.toFixed(0), " d"] }), _jsx("input", { type: "range", min: 5, max: 120, step: 1, value: horizonDays, onChange: (e) => setHorizonDays(+e.target.value) })] }), _jsxs("div", { className: "row", children: [_jsx("button", { onClick: download, children: "Download maneuver plan (JSON)" }), _jsx("button", { onClick: () => navigator.clipboard?.writeText(JSON.stringify(exportData(), null, 2)).then(() => setCopied('Copied'), () => setCopied('Copy blocked')), children: "Copy JSON" }), copied && _jsx("span", { className: "dim small", children: copied })] }), _jsx("div", { className: "dim small", children: "Words after a burn are classified with the new C (the burn changes the Jacobi constant). The regions drawn are those of the section C. \u0394v is applied as an instantaneous inertial velocity change in the selected model." })] })] }));
}
