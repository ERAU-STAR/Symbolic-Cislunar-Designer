import { jsxs as _jsxs, jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
// Stage 2 of the maneuver design: symbolic map of the dv space for a burn at one time.
// Grid over (alpha, |dv|) at fixed beta, or (alpha, beta) at fixed |dv|. The burns made before this one are
// applied (sequential design). A burn that changes the future: every point is propagated forward from the burn and
// colored by the word after it. A burn that changes the past: the trajectory after the burn is kept and every
// point is propagated backward, colored by the word before the burn (read backward in time).
import { useEffect, useMemo, useRef, useState } from 'react';
import { runMap, displayIndex, workerCount } from '../core/mapEngine';
import { TSTAR_DAYS } from '../core/constants';
import { wordNames } from '../core/words';
import { isLunar } from '../core/symbols';
import { prepareDvMapSeq, sideOf, ALPHA_HINT, BETA_HINT } from '../core/maneuver';
import { buildLegend, OTHER } from './palette';
import { Sym } from './widgets';
const keep = { axes: 'amag', magMax: 30, alpha: [-180, 180], beta: [-60, 60], fixedBeta: 0, fixedMag: 10, levels: 2, mode: 'classes', maxSym: 8 };
export function DvMap({ dyn, params, modelKey, s0, C, horizonDays, prior, tDays, frame, side: burnSide, current, piece, user, coarse, onSet, focus, retKm = 0 }) {
    const side0 = burnSide, backward = side0 === 'past';
    const [axes, setAxes] = useState(keep.axes);
    const [magMax, setMagMax] = useState(keep.magMax);
    const [alphaW, setAlphaW] = useState(keep.alpha);
    const [betaW, setBetaW] = useState(keep.beta);
    const [fixedBeta, setFixedBeta] = useState(keep.fixedBeta);
    const [fixedMag, setFixedMag] = useState(keep.fixedMag);
    const [levels, setLevels] = useState(keep.levels);
    const [modeS, setMode] = useState(keep.mode);
    // "your word" is matched from the section, so it needs a burn that changes the future after the section
    const matchOk = !backward && tDays > 0;
    const mode = matchOk ? modeS : 'classes';
    const [maxSym, setMaxSym] = useState(keep.maxSym);
    const [highlight, setHighlight] = useState(null);
    const [state, setState] = useState(null);
    const [msg, setMsg] = useState('');
    const [tick, setTick] = useState(0);
    const [hover, setHover] = useState('');
    useEffect(() => {
        if (!focus)
            return;
        const nice = (v) => { const e = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / e) * e; };
        setAxes('amag');
        setMagMax(Math.max(30, nice(focus.mag * 1.5)));
        setFixedBeta(+focus.beta.toFixed(2));
        setAlphaW([-180, 180]);
    }, [focus?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { Object.assign(keep, { axes, magMax, alpha: alphaW, beta: betaW, fixedBeta, fixedMag, levels, mode: modeS, maxSym }); }, [axes, magMax, alphaW, betaW, fixedBeta, fixedMag, levels, modeS, maxSym]);
    // the map depends on the time, the frame and the other burns, not on the dv of the burn being designed
    const tq = +tDays.toFixed(3);
    const prepKey = JSON.stringify([tq, frame, side0, prior.map((b) => [b.tDays, b.frame, b.mag, b.alpha, b.beta, sideOf(b), b.on]), s0, C, horizonDays, retKm]);
    const prep = useMemo(() => prepareDvMapSeq(dyn, s0, C, horizonDays, prior, tq, frame, side0, retKm), [dyn, prepKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const win = axes === 'amag' ? { p1a: alphaW[0], p1b: alphaW[1], p2a: 0, p2b: magMax } : { p1a: alphaW[0], p1b: alphaW[1], p2a: betaW[0], p2b: betaW[1] };
    const preLen = prep ? wordNames(prep.prefix, false).length : 0;
    const run = useRef(null);
    useEffect(() => {
        if (!prep) {
            setState(null);
            setMsg('');
            return;
        }
        const id = setTimeout(() => {
            run.current?.cancel();
            const t0 = performance.now();
            const fb = fixedBeta, fm = fixedMag;
            const H = horizonDays / TSTAR_DAYS;
            const h = runMap({
                C, tEnd: backward ? -H : H, user, userB: [], piece, sopt: { z: 0, psi3: 0, kappa: 1, vscale: 1 }, axes: 'spsi', fixed: { s: 0, psi2: 0 },
                win, base: 12, levels, model: params, modelKey, retKm,
                custom: {
                    key: JSON.stringify([prepKey, axes, axes === 'amag' ? fb : fm]),
                    state: (u, v) => (axes === 'amag' ? prep.state(v, u, fb) : prep.state(fm, u, v)),
                    t0: prep.tau, stride: prep.n, maxSym, prefix: prep.prefix,
                },
            }, (s, m) => { setState(s); setMsg(m); setTick((t) => t + 1); });
            run.current = h;
            h.promise.then(() => setMsg((m) => `${m} · ${((performance.now() - t0) / 1000).toFixed(1)} s`), () => { });
        }, 350);
        return () => { clearTimeout(id); run.current?.cancel(); };
    }, [prep, axes, magMax, alphaW[0], alphaW[1], betaW[0], betaW[1], fixedBeta, fixedMag, levels, maxSym, modelKey, horizonDays]); // eslint-disable-line react-hooks/exhaustive-deps
    // word on the designed side of the burn (forward: after it; backward: before it, read backward)
    const wordOf = useMemo(() => (t, status, co) => {
        const names = wordNames(t, co);
        const pre = wordNames(prep?.prefix ?? [], co).length;
        const post = names.slice(Math.max(0, pre - 1));
        let w = backward ? '← ' + post.join(' ') : post.join(' ');
        if (status === 1 || status === 2)
            w += '*';
        else if (status === 4)
            w += ' ⊕';
        else if (status === 3)
            w += ' …';
        else if (t.length && isLunar(t[t.length - 1]))
            w += ' (M at the end)';
        return w;
    }, [prep, backward]);
    const legend = useMemo(() => {
        if (!state)
            return null;
        const counts = new Map();
        const n = state.n1;
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const k = displayIndex(state, i, j);
                if (k < 0)
                    continue;
                const r = state.res.get(k);
                if (r)
                    counts.set(r, (counts.get(r) ?? 0) + 1);
            }
        return buildLegend([...counts.keys()], counts, mode, coarse, user, [], { maxClasses: 15, depth: 0, highlight, scheme: 'distinct', wordOf });
    }, [state, tick, mode, coarse, highlight, wordOf]); // eslint-disable-line react-hooks/exhaustive-deps
    // ---- drawing
    const cv = useRef(null);
    const box = useRef(null);
    const [side, setSide] = useState(420);
    useEffect(() => {
        const el = box.current;
        const fit = () => setSide(Math.max(220, Math.min(el.clientWidth, Math.round(window.innerHeight * 0.55))));
        const ro = new ResizeObserver(fit);
        ro.observe(el);
        window.addEventListener('resize', fit);
        return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
    }, []);
    const M = { l: 46, r: 8, t: 8, b: 38 };
    const cur = current ? (axes === 'amag' ? { u: current.alpha, v: current.mag } : { u: current.alpha, v: current.beta }) : null;
    useEffect(() => {
        const c = cv.current;
        if (!c)
            return;
        const dpr = window.devicePixelRatio || 1;
        c.width = side * dpr;
        c.height = side * dpr;
        const g = c.getContext('2d');
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = '#fff';
        g.fillRect(0, 0, side, side);
        const pw = side - M.l - M.r, ph = side - M.t - M.b;
        if (state && legend) {
            const n = state.n1, img = new ImageData(n, n), key = new Array(n * n);
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const k = displayIndex(state, i, j), r = k >= 0 ? state.res.get(k) : undefined;
                    const col = r ? legend.colorOf(r) : [235, 235, 235], o = ((n - 1 - j) * n + i) * 4;
                    img.data[o] = col[0];
                    img.data[o + 1] = col[1];
                    img.data[o + 2] = col[2];
                    img.data[o + 3] = 255;
                    key[j * n + i] = col.join();
                }
            const off = new OffscreenCanvas(n, n);
            off.getContext('2d').putImageData(img, 0, 0);
            g.imageSmoothingEnabled = false;
            g.drawImage(off, M.l, M.t, pw, ph);
            const cx = pw / n, cy = ph / n;
            g.beginPath();
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const a = key[j * n + i];
                    if (i + 1 < n && key[j * n + i + 1] !== a) {
                        const x = M.l + (i + 1) * cx, y = M.t + ph - (j + 1) * cy;
                        g.moveTo(x, y);
                        g.lineTo(x, y + cy);
                    }
                    if (j + 1 < n && key[(j + 1) * n + i] !== a) {
                        const x = M.l + i * cx, y = M.t + ph - (j + 1) * cy;
                        g.moveTo(x, y);
                        g.lineTo(x + cx, y);
                    }
                }
            g.strokeStyle = 'rgba(17, 24, 39, 0.6)';
            g.lineWidth = Math.max(0.6, Math.min(1.2, cx * 0.35));
            g.stroke();
            g.lineWidth = 1;
        }
        else if (!prep) {
            g.fillStyle = '#6b7280';
            g.font = '13px system-ui';
            g.textAlign = 'center';
            g.fillText('no Δv map at this time (not at the section itself,', M.l + pw / 2, M.t + ph / 2 - 8);
            g.fillText('inside the horizon, and the trajectory must still exist there)', M.l + pw / 2, M.t + ph / 2 + 10);
            g.textAlign = 'left';
        }
        g.strokeStyle = '#333';
        g.strokeRect(M.l, M.t, pw, ph);
        g.fillStyle = '#222';
        g.font = '11px system-ui';
        g.textAlign = 'center';
        for (let q = 0; q <= 4; q++) {
            const v = win.p1a + (q / 4) * (win.p1b - win.p1a);
            g.fillText(v.toFixed(0), M.l + (q / 4) * pw, side - M.b + 14);
            const u = win.p2a + (q / 4) * (win.p2b - win.p2a);
            g.save();
            g.textAlign = 'right';
            g.fillText(u.toFixed(axes === 'amag' && magMax < 5 ? 2 : 1), M.l - 4, M.t + ph - (q / 4) * ph + 4);
            g.restore();
        }
        g.fillText('in-plane direction α [deg]', M.l + pw / 2, side - 4);
        g.save();
        g.translate(11, M.t + ph / 2);
        g.rotate(-Math.PI / 2);
        g.fillText(axes === 'amag' ? '|Δv| [m/s]' : 'out-of-plane angle β [deg]', 0, 0);
        g.restore();
        if (cur && cur.u >= win.p1a && cur.u <= win.p1b && cur.v >= win.p2a && cur.v <= win.p2b) {
            const x = M.l + ((cur.u - win.p1a) / (win.p1b - win.p1a)) * pw, y = M.t + ph - ((cur.v - win.p2a) / (win.p2b - win.p2a)) * ph;
            g.fillStyle = '#dc2626';
            g.strokeStyle = '#fff';
            g.lineWidth = 1.5;
            g.beginPath();
            g.moveTo(x, y - 8);
            g.lineTo(x + 7, y + 5);
            g.lineTo(x - 7, y + 5);
            g.closePath();
            g.fill();
            g.stroke();
            g.lineWidth = 1;
        }
    });
    const at = (e) => {
        const r = cv.current.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        const pw = side - M.l - M.r, ph = side - M.t - M.b;
        return { u: win.p1a + ((x - M.l) / pw) * (win.p1b - win.p1a), v: win.p2a + ((M.t + ph - y) / ph) * (win.p2b - win.p2a), inside: x >= M.l && x <= M.l + pw && y >= M.t && y <= M.t + ph };
    };
    const total = state ? state.n1 * state.n2 : 0;
    const down = useRef(false);
    const setFrom = (q) => {
        if (!prep)
            return;
        const a = +q.u.toFixed(2);
        if (axes === 'amag')
            onSet(+Math.max(0, q.v).toFixed(3), a, fixedBeta);
        else
            onSet(fixedMag, a, +q.v.toFixed(2));
    };
    return (_jsxs("div", { className: "dvmap", children: [_jsxs("div", { className: "row small dvmap-title", children: [_jsxs("b", { children: ["\u0394v map \u00B7 burn at ", tq.toFixed(3), " d"] }), _jsx("span", { className: "dim", children: backward ? 'color = word before the burn (read backward)' : 'color = word after the burn' })] }), _jsxs("div", { className: "dvmap-main", ref: box, children: [_jsx("canvas", { ref: cv, style: { width: side, height: side, touchAction: 'none', cursor: 'crosshair' }, onPointerDown: (e) => { const q = at(e); if (!q.inside)
                            return; e.target.setPointerCapture(e.pointerId); down.current = true; setFrom(q); }, onPointerMove: (e) => {
                            const q = at(e);
                            if (down.current && q.inside) {
                                setFrom(q);
                                return;
                            }
                            if (!state || !legend || !q.inside) {
                                setHover('');
                                return;
                            }
                            const n = state.n1, i = Math.round(((q.u - win.p1a) / (win.p1b - win.p1a)) * (n - 1)), j = Math.round(((q.v - win.p2a) / (win.p2b - win.p2a)) * (n - 1));
                            const k = displayIndex(state, i, j), r = k >= 0 ? state.res.get(k) : undefined;
                            if (!r || r.kind !== 'traj') {
                                setHover('');
                                return;
                            }
                            setHover(`α ${q.u.toFixed(1)}°, ${axes === 'amag' ? `|Δv| ${q.v.toFixed(2)} m/s` : `β ${q.v.toFixed(1)}°`}: ${wordOf(Array.from(r.tokens), r.status, coarse)}`);
                        }, onPointerUp: () => { down.current = false; }, onPointerLeave: () => setHover('') }), _jsx("div", { className: "hover small", children: hover || 'Click or drag on the map to set the burn; the trajectory updates at once.' })] }), _jsxs("div", { className: "dvmap-side", children: [_jsxs("div", { className: "dim small", children: [msg, state ? ` · ${state.computed} of ${total} points · ${workerCount()} threads` : ''] }), _jsxs("div", { className: "row small", children: [_jsxs("div", { className: "seg", children: [_jsx("button", { className: axes === 'amag' ? 'on' : '', onClick: () => setAxes('amag'), children: "(\u03B1, |\u0394v|)" }), _jsx("button", { className: axes === 'ab' ? 'on' : '', onClick: () => setAxes('ab'), children: "(\u03B1, \u03B2)" })] }), matchOk && _jsxs("div", { className: "seg", children: [_jsx("button", { className: mode === 'classes' ? 'on' : '', onClick: () => setMode('classes'), children: "Words after the burn" }), _jsx("button", { className: mode === 'match' ? 'on' : '', onClick: () => setMode('match'), children: "Your word" })] })] }), _jsxs("div", { className: "row win small", children: [_jsx("span", { children: "\u03B1" }), _jsx("input", { type: "number", step: 5, value: alphaW[0], onChange: (e) => setAlphaW([+e.target.value, alphaW[1]]) }), _jsx("input", { type: "number", step: 5, value: alphaW[1], onChange: (e) => setAlphaW([alphaW[0], +e.target.value]) }), axes === 'amag'
                                ? _jsxs(_Fragment, { children: [_jsx("span", { children: "|\u0394v| \u2264" }), _jsx("input", { type: "number", step: 1, min: 0.01, value: magMax, onChange: (e) => setMagMax(Math.max(0.01, +e.target.value)) }), _jsx("span", { children: "\u03B2 =" }), _jsx("input", { type: "number", step: 1, value: fixedBeta, onChange: (e) => setFixedBeta(+e.target.value) })] })
                                : _jsxs(_Fragment, { children: [_jsx("span", { children: "\u03B2" }), _jsx("input", { type: "number", step: 5, value: betaW[0], onChange: (e) => setBetaW([+e.target.value, betaW[1]]) }), _jsx("input", { type: "number", step: 5, value: betaW[1], onChange: (e) => setBetaW([betaW[0], +e.target.value]) }), _jsx("span", { children: "|\u0394v| =" }), _jsx("input", { type: "number", step: 1, value: fixedMag, onChange: (e) => setFixedMag(+e.target.value) })] })] }), _jsxs("div", { className: "row small", children: [_jsxs("select", { value: levels, onChange: (e) => setLevels(+e.target.value), children: [_jsx("option", { value: 2, children: "49 \u00D7 49" }), _jsx("option", { value: 3, children: "97 \u00D7 97" }), _jsx("option", { value: 4, children: "193 \u00D7 193" })] }), _jsxs("label", { children: ["symbols ", backward ? 'before' : 'after', " the burn", _jsx("select", { value: maxSym, onChange: (e) => setMaxSym(+e.target.value), children: [4, 6, 8, 12, 20].map((v) => _jsx("option", { value: v, children: v }, v)) })] }), _jsx("button", { className: "link small", onClick: () => { setAlphaW([-180, 180]); setMagMax(30); setBetaW([-60, 60]); }, children: "reset range" })] }), _jsxs("div", { className: "dim small", children: ["\u03B1: ", ALPHA_HINT[frame], ". \u03B2: ", BETA_HINT[frame], ". ", prior.length ? 'The burns made before this one are applied, later ones ignored. ' : '', backward ? 'The trajectory after this burn is kept.' : `The trajectory before this burn is kept.${preLen > 1 ? ` The first ${preLen - 1} symbols from the section are fixed.` : ''}`] }), _jsx("div", { className: "legend", children: legend?.entries.map((e) => {
                            const plain = /^(partial|match|no |Other|out|forb|\d+ of )/.test(e.label);
                            return (_jsxs("div", { className: `lg ${highlight === e.key ? 'hl' : ''} ${e.sub ? 'sub' : ''}`, onClick: () => setHighlight((h) => (h === e.key ? null : e.key)), children: [_jsx("span", { className: "sw", style: { background: `rgb(${e.rgb.join(',')})` } }), _jsx("span", { className: "lt", children: plain ? e.label : e.label.split(' ').map((w, q) => (/^[EMX]_/.test(w) ? _jsx(Sym, { name: w.replace('*', '') }, q) : _jsx("span", { children: w }, q))) }), _jsxs("span", { className: "lc", children: [((100 * e.count) / Math.max(1, total)).toFixed(1), "%"] })] }, e.key));
                        }) }), highlight && _jsxs("button", { className: "link small", onClick: () => setHighlight(null), children: ["show all again", highlight === OTHER ? '' : ''] })] })] }));
}
