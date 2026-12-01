import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useMemo, useRef, useState } from 'react';
import { RegionView } from './RegionView';
import { GraphView, edgePath, P as gP, R as gR, LPTS, GRAPH_BOX } from './GraphView';
import { ExportDialog } from './ExportDialog';
import { trajFigure, graphFigure } from './figure';
import { figureMeta } from './figData';
import { ALL_IDS, COLORS, textOn } from '../core/symbols';
import { CSlider, Chip, ReturnSel, COLOR0 } from './widgets';
import { CompareScreen } from './CompareScreen';
import { ModelPanel, ModelQuick, modelOf, phaseText, useEpochInfo } from './ModelPanel';
import { jdOf, buildModel } from '../core/modelSetup';
import { makeDyn } from '../core/models';
import { sectionOpts } from '../core/icmap';
import { fitMissionBurns } from '../core/missionFit';
import { MapScreen } from './MapScreen';
import { TrajScreen } from './TrajScreen';
import { ManeuverScreen } from './ManeuverScreen';
import { MissionPanel, loadMissionFrom } from './MissionPanel';
import { Splash } from './Splash';
import { tdbToIso } from '../core/mission';
import { graphAt, NAMES, ID } from '../core/symbols';
import { edgePieces, widest, sectionStateOn, joinedSection, wrapInto } from '../core/boundary';
import { regimeIndex } from '../core/constants';
import { APP_VERSION, decodeStored } from '../core/record';
import { cachePut } from '../core/cache';
import { setMapKeep } from './MapScreen';
import { colorRegistry, setColorRegistry } from './palette';
import { setCompareKeep } from './CompareScreen';
export function App() {
    const [screen, setScreen] = useState('word');
    const [C, setC] = useState(3.1666);
    const [view, setView] = useState('regions');
    const [word, setWord] = useState([]);
    const [perturb, setPerturb] = useState({ ecc: false, sun: false, inc: false, ephem: false });
    const [epoch, setEpoch] = useState('2026-04-05T01:08');
    const [horizonDays, setHorizonDays] = useState(65);
    const [coarse, setCoarse] = useState(false);
    const [win, setWin] = useState(null);
    const [pick, setPick] = useState(null);
    const [showModel, setShowModel] = useState(false);
    const [present, setPresent] = useState(1); // section = transition word[present-1] -> word[present]
    const [pieceIdx, setPieceIdx] = useState(0);
    const [slice, setSlice] = useState({ mapping: 'rate', z: 0, psi3: 0 });
    const [mapView, setMapView] = useState(null);
    const [burns, setBurns] = useState([]);
    const [phaseOv, setPhaseOv] = useState(null);
    const [mission, setMission] = useState(null);
    const [crossing, setCrossing] = useState(null);
    const [showMission, setShowMission] = useState(false);
    const [missionOverlay, setMissionOverlay] = useState(true);
    const pendingPiece = useRef(null);
    const [splash, setSplash] = useState(true);
    const [focus, setFocus] = useState(null);
    const [fitBurns, setFitBurns] = useState(true);
    const [missionBusy, setMissionBusy] = useState('');
    const [missionSrc, setMissionSrc] = useState(null);
    const [nonce, setNonce] = useState(0); // remounts the screens after opening a design
    const [wordExport, setWordExport] = useState(false);
    // several numbered points on the map; they belong to one section context (C, word, now marker, piece, joined)
    const [ptsState, setPtsState] = useState({ key: '', list: [] });
    const graph = useMemo(() => graphAt(regimeIndex(C)), [C]);
    const allowed = useMemo(() => {
        // E_C / M_C are cylinders of the body radius: in the plane entering them is an impact (E_C* / M_C*), but an
        // out-of-plane trajectory can pass over a pole and go on, so they are ordinary symbols of a word
        if (!word.length)
            return new Set([...graph.active]);
        const last = word[word.length - 1];
        return new Set([...(graph.adj.get(last) ?? [])].filter((i) => graph.active.has(i)));
    }, [graph, word]);
    // edges of the word that are not admissible at the current C (after moving the slider)
    const badSteps = useMemo(() => word.map((id, q) => (q === 0 ? !graph.active.has(id) : !graph.adj.get(word[q - 1])?.has(id))), [word, graph]);
    const model = modelOf(perturb);
    const p = Math.min(Math.max(1, present), Math.max(1, word.length - 1));
    const src = word[p - 1], tgt = word[p];
    const pieces = useMemo(() => (word.length >= 2 ? edgePieces(src, tgt, C) : []), [src, tgt, C, word.length]);
    useEffect(() => {
        // a section taken from a mission crossing picks the piece that contains it, otherwise the widest piece
        const pp = pendingPiece.current;
        if (pp) {
            const k = pieces.findIndex((pc) => pc.shape.id === pp.shape && pp.s >= pc.s0 - 0.5 && pp.s <= pc.s1 + 0.5);
            if (k >= 0) {
                setPieceIdx(k);
                pendingPiece.current = null;
                return;
            }
        }
        const w = widest(pieces);
        setPieceIdx(w ? pieces.indexOf(w) : 0);
    }, [pieces]);
    const rawPiece = pieces[Math.min(pieceIdx, pieces.length - 1)] ?? null;
    // joined section: the piece plus its neighbors on the same boundary that lead into the same target from other regions
    const [joined, setJoined] = useState(true);
    const [retKm, setRetKm] = useState(0); // Earth-return radius [km], 0 = off
    const [color, setColor] = useState(COLOR0); // color setting of screens 2 and 3
    const jsec = useMemo(() => (rawPiece && word.length >= 2 ? joinedSection(rawPiece, src, tgt, C) : null), [rawPiece, src, tgt, C, word.length]);
    const joinOn = joined && !!jsec && jsec.parts.length > 1;
    const piece = joinOn ? jsec.piece : rawPiece;
    // a periodic joined section has one canonical psi1 range: keep the picked point inside it
    useEffect(() => {
        if (!pick || !piece || !piece.shape.periodic)
            return;
        const u = wrapInto(piece, pick.psi1);
        if (u !== pick.psi1)
            setPick({ ...pick, psi1: u });
    }, [piece?.shape.id, piece?.s0, piece?.s1, pick?.psi1]); // eslint-disable-line react-hooks/exhaustive-deps
    const userF = useMemo(() => word.slice(p - 1), [word, p]);
    const userB = useMemo(() => (p > 1 ? word.slice(0, p).reverse() : []), [word, p]);
    // on a joined section the picked point may start in a neighboring region: screens 4 and 5 match from that region
    const pickSrc = useMemo(() => {
        if (!joinOn || !pick)
            return src;
        for (const q of jsec.parts)
            for (const k of [0, -360, 360])
                if (pick.psi1 + k >= q.s0 - 1e-6 && pick.psi1 + k <= q.s1 + 1e-6)
                    return q.src;
        return src;
    }, [joinOn, jsec, pick, src]);
    const userF3 = useMemo(() => (pickSrc === src ? userF : [pickSrc, ...userF.slice(1)]), [pickSrc, src, userF]);
    const userB3 = useMemo(() => (pickSrc === src || !userB.length ? userB : [pickSrc, ...userB.slice(1)]), [pickSrc, src, userB]);
    const bodyEdge = word.length >= 2 && (src === ID.EC || src === ID.MC || tgt === ID.EC || tgt === ID.MC);
    const entryOk = word.length >= 2 && !badSteps.some(Boolean) && pieces.length > 0;
    const canMap = entryOk && model.valid;
    const anyPert = perturb.sun || perturb.ecc || perturb.inc || perturb.ephem;
    const jd = useMemo(() => jdOf(epoch), [epoch]);
    const E = useEpochInfo(epoch, anyPert);
    const Eeff = E && phaseOv && model.kind !== 'hfem' ? { ...E, ...phaseOv } : E;
    const phase = anyPert ? phaseText(model.kind, Eeff) + (phaseOv && model.kind !== 'hfem' ? ' (set by hand)' : '') : '';
    // take the section from a real mission crossing
    // the app epoch keeps whole seconds: burn times and fits are relative to that epoch
    const jdOfCrossing = (c) => jdOf(tdbToIso(c.jd, true));
    const burnsFor = (c) => {
        if (!mission)
            return [];
        const j0 = jdOfCrossing(c);
        return mission.burns.filter((b) => Math.abs(b.jd - j0) < horizonDays).map((b, q) => ({
            id: q + 1, tDays: +(b.jd - j0).toFixed(6), frame: 'vnb-moon', mag: +b.mag.toFixed(4), alpha: +b.alpha.toFixed(3), beta: +b.beta.toFixed(3), on: true,
            note: `detected ${b.mag.toFixed(2)} m/s`,
            // burns after the crossing change the future, burns before it the past; applied outwards from the section
            side: (b.jd >= j0 ? 'future' : 'past'),
        })).sort((a, b) => Math.abs(a.tDays) - Math.abs(b.tDays));
    };
    /** re-solve the detected maneuvers in the app's HFEM so the designed trajectory passes through the real positions */
    const fittedBurnsFor = async (c, onProgress) => {
        const list = burnsFor(c);
        if (!mission || !c.piece || !list.length)
            return list;
        const j0 = jdOfCrossing(c);
        const dyn = makeDyn(await buildModel('hfem', j0, horizonDays));
        const s0 = sectionStateOn(c.piece, c.s, c.psi2, c.C, sectionOpts('hfem', dyn, { mapping: 'rate', z: c.z, psi3: c.psi3 }));
        if (!s0)
            return list;
        const F = await fitMissionBurns(dyn, s0, c.C, j0, horizonDays, list, mission, onProgress);
        return F.burns.map((b) => {
            const f = F.info.find((x) => x.id === b.id);
            if (f?.noData)
                return { ...b, note: `detected ${f.detected.toFixed(2)} m/s after the end of the data or too close to it: switched off` };
            return f ? { ...b, note: `fitted to the real trajectory: ${f.fitted.toFixed(2)} m/s (detected ${f.detected.toFixed(2)}), miss ${Number.isFinite(f.missKm) ? f.missKm.toFixed(2) + ' km' : '–'} at ${f.targetDays >= 0 ? '+' : ''}${f.targetDays.toFixed(2)} d${f.ok ? '' : ' (not converged: detected value kept as start)'}` } : b;
        });
    };
    const useCrossing = async (c, withBurns, go = 'traj', fit = true, onProgress) => {
        const list = withBurns ? (fit ? await fittedBurnsFor(c, onProgress) : burnsFor(c)) : null;
        if (!mission || !c.piece)
            return;
        const g = graphAt(regimeIndex(c.C));
        const w = [c.src, c.tgt];
        const k0 = mission.tokJd.findIndex((t) => t >= c.jd - 1e-9);
        for (let q = k0 + 1; q < mission.tokens.length && w.length < 6; q++) {
            const id = mission.tokens[q];
            if (!g.active.has(id) || !g.adj.get(w[w.length - 1])?.has(id))
                break;
            w.push(id);
        }
        pendingPiece.current = { shape: c.piece.shape.id, s: c.s };
        setC(c.C);
        setWord(w);
        setPresent(1);
        setWin(null);
        setPerturb({ ecc: false, sun: false, inc: false, ephem: true });
        setPhaseOv(null);
        setEpoch(tdbToIso(c.jd, true));
        setPick({ psi1: c.s, psi2: c.psi2 });
        setSlice({ mapping: 'rate', z: c.z, psi3: c.psi3 });
        setCrossing(c);
        if (list)
            setBurns(list);
        setShowMission(false);
        setScreen(go);
        return list;
    };
    // a mission maneuver: use the last usable crossing before it (with the mission's burns), then open its dv map
    const focusMissionBurn = async (b) => {
        if (!mission)
            return;
        let c = crossing && crossing.jd < b.jd && b.jd - crossing.jd < horizonDays ? crossing : null;
        if (!c) {
            const before = mission.crossings.filter((x) => x.piece && x.jd < b.jd && b.jd - x.jd < horizonDays);
            const lunar = before.filter((x) => NAMES[x.tgt].startsWith('M_') && !NAMES[x.src].startsWith('M_'));
            c = lunar[lunar.length - 1] ?? before[before.length - 1] ?? null;
        }
        if (!c) {
            alert('No crossing usable as a section within the horizon before this maneuver. Increase the horizon or pick a crossing.');
            return;
        }
        const list = (await useCrossing(c, true, 'man', fitBurns, setMissionBusy)) ?? [];
        setMissionBusy('');
        const id = list.find((x) => Math.abs(x.tDays - (b.jd - jdOfCrossing(c))) < 1e-4)?.id;
        if (id)
            setFocus({ id, nonce: Date.now() });
    };
    // mission samples in the pulsating frame (whole mission on screen 1, +- horizon around the crossing on 3 and 4)
    const missionAll = useMemo(() => (mission ? { x: mission.puls.map((p) => p[0]), y: mission.puls.map((p) => p[1]) } : null), [mission]);
    const missionNear = useMemo(() => {
        if (!mission || !crossing)
            return missionAll;
        const x = [], y = [];
        mission.jd.forEach((j, k) => { if (Math.abs(j - crossing.jd) <= horizonDays) {
            x.push(mission.puls[k][0]);
            y.push(mission.puls[k][1]);
        } });
        return { x, y };
    }, [mission, crossing, horizonDays, missionAll]);
    const ovAll = missionOverlay ? missionAll : null, ovNear = missionOverlay ? missionNear : null;
    const marks = useMemo(() => {
        if (!mission || !missionOverlay || !piece || word.length < 2)
            return [];
        const srcs = new Set(joinOn ? jsec.parts.map((q) => q.src) : [src]);
        return mission.crossings.filter((c) => srcs.has(c.src) && c.tgt === tgt && c.piece && c.piece.shape.id === piece.shape.id && c.piece.sign === piece.sign)
            .map((c) => ({ u: wrapInto(piece, c.s), v: c.psi2, cur: !!crossing && crossing.jd === c.jd, label: `${mission.name} ${tdbToIso(c.jd).replace('T', ' ')} TDB · C ${c.C.toFixed(4)} · z ${c.z.toFixed(4)}, ψ₃ ${c.psi3.toFixed(2)}°` }));
    }, [mission, missionOverlay, piece, src, tgt, crossing, word.length, joinOn, jsec]);
    const add = (id) => {
        if (!allowed.has(id))
            return;
        setWord((w) => [...w, id]);
        if (word.length < 2)
            setPresent(1);
        setWin(null);
        setPick(null);
    };
    const setCAndReset = (c) => { setC(c); setWin(null); setPick(null); };
    const hint = !word.length
        ? 'Tap regions (or graph nodes) in order. Only admissible next symbols stay bright.'
        : word.length === 1
            ? 'Next: pick the region it crosses into. Any transition can be the section.'
            : !entryOk
                ? badSteps.some(Boolean)
                    ? 'Some transitions are not admissible at this C (red). Undo them or change C.'
                    : bodyEdge
                        ? 'The section cannot be an impact (E_C / M_C). Tap another symbol to move the "now" marker.'
                        : `The ${NAMES[src]} → ${NAMES[tgt]} boundary is not accessible at this C. Lower C or move the "now" marker.`
                : !model.valid
                    ? 'This perturbation combination has no model. Open the Model menu to change it.'
                    : `Ready: the section is ${NAMES[src]} → ${NAMES[tgt]} (green line)${p > 1 ? '; symbols before "now" are matched backward in time' : ''}. Tap a later symbol to move "now".${word.some((i) => i === ID.EC || i === ID.MC) ? ' E_C / M_C are the body cylinders: in the plane they mean an impact (E_C* / M_C*); out of the plane a trajectory can pass over a pole and continue.' : ''}`;
    // ---------------------------------------------------------------- save / open the whole design
    const fileIn = useRef(null);
    const [ioMsg, setIoMsg] = useState('');
    const ptsKey = (c, w, pr, pi, jn) => JSON.stringify([+c.toFixed(6), w, pr, pi, jn]);
    const curKey = ptsKey(C, word, p, pieceIdx, joined);
    const points = ptsState.key === curKey ? ptsState.list : [];
    const setPoints = (l) => setPtsState({ key: curKey, list: l });
    /** the whole design as saved by Save (and inside every figure settings file), with a readable summary */
    const designOf = () => ({
        app: 'symbolic-cislunar-designer', kind: 'design', version: APP_VERSION, saved: new Date().toISOString(),
        screen, view, C, word: word.map((i) => NAMES[i]), present: p,
        piece: rawPiece ? { shape: rawPiece.shape.id, sign: rawPiece.sign, s0: rawPiece.s0, s1: rawPiece.s1 } : null, joined,
        perturb, epoch, phaseOv, horizonDays, slice, coarse, color, retKm, win, pick, burns, points,
        mission: missionSrc ? { ...missionSrc, crossingJd: crossing?.jd ?? null, overlay: missionOverlay, fit: fitBurns } : null,
        class_colors: colorRegistry(),
        summary: {
            model: model.name, model_kind: model.kind, epoch_tdb: anyPert ? epoch : null, epoch_jd_tdb: anyPert ? jd : null,
            phases: phase || null, phases_set_by_hand: phaseOv,
            C_ref: C, section: word.length >= 2 ? `${NAMES[src]} -> ${NAMES[tgt]}` : null,
            boundary: piece ? { curve: piece.shape.id, coordinate: piece.shape.label, range: [piece.s0, piece.s1], target_side: piece.sign, joined_parts: joinOn ? jsec.parts.map((q) => ({ src: NAMES[q.src], range: [q.s0, q.s1] })) : null } : null,
            word_future: userF.map((i) => NAMES[i]), word_past_reversed: userB.map((i) => NAMES[i]),
            z_ndim: slice.z, psi3_deg: slice.psi3, ic_mapping: slice.mapping, horizon_days: horizonDays,
            earth_return_km: retKm || null, symbols: coarse ? 'coarse' : 'fine', app_version: APP_VERSION,
        },
    });
    const saveDesign = () => {
        const d = designOf();
        const blob = new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `design_${word.map((i) => NAMES[i].replace('_', '')).join('-') || 'empty'}_C${C.toFixed(4)}.json`;
        a.click();
        setIoMsg('design saved');
        setTimeout(() => setIoMsg(''), 2500);
    };
    const openDesign = async (f) => {
        try {
            const d = JSON.parse(await f.text());
            if (d?.app !== 'symbolic-cislunar-designer' || d?.kind !== 'design')
                throw new Error('this is not a saved design of the Symbolic Cislunar Designer (maneuver-plan and trajectory JSON files cannot be opened here)');
            const w = (d.word ?? []).map((n) => { const k = Object.entries(NAMES).find(([, v]) => v === n)?.[0]; if (k === undefined)
                throw new Error(`unknown symbol ${n}`); return +k; });
            const c = +d.C;
            if (!(c >= 0 && c <= 3.25))
                throw new Error('C is missing or out of range');
            // the section piece: the same curve and side as when saved
            const pr = Math.min(Math.max(1, d.present ?? 1), Math.max(1, w.length - 1));
            if (d.piece && w.length >= 2) {
                const ps = edgePieces(w[pr - 1], w[pr], c);
                const k = ps.findIndex((q) => q.shape.id === d.piece.shape && q.sign === d.piece.sign && q.s1 >= d.piece.s0 - 0.5 && q.s0 <= d.piece.s1 + 0.5);
                if (k >= 0) {
                    setPieceIdx(k);
                    pendingPiece.current = { shape: ps[k].shape.id, s: (ps[k].s0 + ps[k].s1) / 2 };
                }
            }
            setC(c);
            setWord(w);
            setPresent(pr);
            setView(d.view === 'graph' ? 'graph' : 'regions');
            setJoined(d.joined !== false);
            if (d.perturb)
                setPerturb(d.perturb);
            if (d.epoch)
                setEpoch(d.epoch);
            setPhaseOv(d.phaseOv ?? null);
            if (d.horizonDays)
                setHorizonDays(+d.horizonDays);
            if (d.slice)
                setSlice(d.slice);
            setCoarse(!!d.coarse);
            if (d.color)
                setColor(d.color);
            setRetKm(+d.retKm || 0);
            setWin(d.win ?? null);
            setPick(d.pick ?? null);
            {
                const ps = w.length >= 2 ? edgePieces(w[pr - 1], w[pr], c) : [];
                const k = d.piece ? ps.findIndex((q) => q.shape.id === d.piece.shape && q.sign === d.piece.sign && q.s1 >= d.piece.s0 - 0.5 && q.s0 <= d.piece.s1 + 0.5) : -1;
                const pi = k >= 0 ? k : (() => { const wd = widest(ps); return wd ? ps.indexOf(wd) : 0; })();
                setPtsState({ key: ptsKey(c, w, pr, pi, d.joined !== false), list: Array.isArray(d.points) ? d.points.filter((q) => Number.isFinite(q?.u) && Number.isFinite(q?.v)) : [] });
            }
            setBurns(Array.isArray(d.burns) ? d.burns : []);
            setFocus(null);
            const scr = ['word', 'map', 'cmp', 'traj', 'man'].includes(d.screen) ? d.screen : 'word';
            setScreen((scr === 'traj' || scr === 'man') && !d.pick ? 'map' : scr);
            // a figure settings file: put its computed maps into the device cache and restore the screen's options,
            // so the same figure appears without recomputing
            if (Array.isArray(d.results))
                for (const r of d.results) {
                    try {
                        await cachePut(r.key, decodeStored(r.data));
                    }
                    catch { /* recompute instead */ }
                }
            if (d.map_view)
                setMapKeep(d.map_view);
            setColorRegistry(d.class_colors);
            if (d.compare)
                setCompareKeep({ ...d.compare, autorun: true });
            setNonce((k) => k + 1);
            setMission(null);
            setCrossing(null);
            setMissionSrc(null);
            if (d.mission) {
                const ms = { builtin: d.mission.builtin, name: d.mission.name, text: d.mission.text, thr: +d.mission.thr || 1 };
                setMissionOverlay(d.mission.overlay !== false);
                setFitBurns(d.mission.fit !== false);
                setIoMsg(`loading the mission ${ms.name}…`);
                const m = await loadMissionFrom(ms, (s) => setIoMsg(`mission: ${s}`));
                setMission(m);
                setMissionSrc(ms);
                const cj = d.mission.crossingJd;
                setCrossing(cj != null ? m.crossings.find((x) => Math.abs(x.jd - cj) < 1e-7) ?? null : null);
            }
            setIoMsg(`opened ${f.name}`);
            setTimeout(() => setIoMsg(''), 3000);
        }
        catch (e) {
            setIoMsg('');
            alert(`Could not open the design: ${String(e?.message ?? e)}`);
        }
    };
    // ---------------------------------------------------------------- screen 1 figures (partition or graph)
    const wordText = word.length ? `word: ${word.map((i) => NAMES[i]).join(' → ')}` : '';
    const regionsFig = (st) => trajFigure({ C, x: [], y: [], start: 0, section: entryOk ? piece : null, overlay: ovAll, emph: word.length ? new Set(word) : null, wordLine: wordText ? `${wordText}   (C = ${C.toFixed(4)})` : `C = ${C.toFixed(4)}` }, st, NAMES);
    const graphFig = (st) => graphFigure({
        nodes: ALL_IDS.map((id) => { const q = gP(id); return { id, x: q.x, y: q.y, name: NAMES[id], rgb: COLORS[id].map((c) => Math.round(c * 255)), text: textOn(COLORS[id]), active: graph.active.has(id), visits: word.map((w, k) => (w === id ? k + 1 : 0)).filter(Boolean) }; }),
        edges: graph.edges.map((e) => ({ d: edgePath(e.a, e.b, graph.active), hot: word.some((_, q) => q > 0 && [word[q - 1], word[q]].sort().join() === [e.a, e.b].sort().join()) })),
        lpts: LPTS.map(([n, x, y]) => [n, x, -y]), box: GRAPH_BOX, R: gR,
        wordLine: `G(${graph.regime}) at C = ${C.toFixed(4)}${wordText ? ` · ${wordText}` : ''}`,
    }, st);
    const wordRecord = async (o) => ({
        ...designOf(), purpose: 'figure', screen: 'word',
        figure: figureMeta(view === 'graph' ? 'symbolic graph' : 'partition (regions)', o, { C_ref: C, regime: graph.regime, word: word.map((i) => NAMES[i]), section: entryOk ? `${NAMES[src]} -> ${NAMES[tgt]}` : null, mission_overlay: !!ovAll }),
    });
    // shared model box of screens 2-5, with the Earth-return radius
    const controls = (_jsxs("div", { className: "model-and-ret", children: [_jsx(ModelQuick, { p: perturb, set: setPerturb, epoch: epoch, setEpoch: setEpoch, ov: phaseOv, setOv: setPhaseOv }), _jsx(ReturnSel, { km: retKm, setKm: setRetKm })] }));
    return (_jsxs("div", { className: "app", children: [splash && _jsx(Splash, { onStart: () => setSplash(false) }), _jsxs("header", { children: [_jsxs("div", { className: "brand", children: [_jsx("img", { className: "brand-icon", src: "brand/logo-icon.png", alt: "", onClick: () => setSplash(true), title: "start screen" }), "Symbolic Cislunar Designer ", _jsxs("span", { className: "ver", children: ["v", APP_VERSION.replace(/\.0$/, ''), " \u00B7 by Seur Gi Jo"] })] }), _jsxs("nav", { children: [_jsx("button", { onClick: saveDesign, title: "save the whole design (word, C, section, model, epoch, point, window, maneuvers, colors and the mission) to a file", children: "Save" }), _jsx("button", { onClick: () => fileIn.current?.click(), title: "open a saved design file", children: "Open\u2026" }), _jsx("input", { ref: fileIn, type: "file", accept: ".json,application/json", style: { display: 'none' }, onChange: (e) => { const f = e.target.files?.[0]; if (f)
                                    openDesign(f); e.target.value = ''; } }), ioMsg && _jsx("span", { className: "dim small io-msg", children: ioMsg }), _jsx("span", { className: "nav-gap" }), _jsxs("button", { className: showMission ? 'on' : '', onClick: () => setShowMission((v) => !v), title: "load Artemis I/II or your own OEM / Horizons file", children: ["Missions", mission ? ` · ${mission.name}` : ''] }), _jsx("button", { className: screen === 'word' ? 'on' : '', onClick: () => setScreen('word'), children: "1 \u00B7 Word" }), _jsx("button", { className: screen === 'map' ? 'on' : '', disabled: !canMap, onClick: () => setScreen('map'), children: "2 \u00B7 Symbolic map" }), _jsx("button", { className: screen === 'cmp' ? 'on' : '', disabled: !canMap, onClick: () => setScreen('cmp'), title: "the section map across models, epochs, \u03C8\u2083 or z, side by side", children: "3 \u00B7 Perturbations" }), _jsx("button", { className: screen === 'traj' ? 'on' : '', disabled: !pick || !canMap, onClick: () => setScreen('traj'), children: "4 \u00B7 Trajectory" }), _jsxs("button", { className: screen === 'man' ? 'on' : '', disabled: !pick || !canMap, onClick: () => setScreen('man'), children: ["5 \u00B7 Maneuvers", burns.length ? ` (${burns.length})` : ''] })] })] }), showMission && (_jsx(MissionPanel, { mission: mission, setMission: (m, ms) => { setMission(m); setMissionSrc(m ? ms ?? null : null); setCrossing(null); }, current: crossing, onUse: async (c, wb) => { await useCrossing(c, wb, 'traj', fitBurns, setMissionBusy); setMissionBusy(''); }, onBurn: focusMissionBurn, fit: fitBurns, setFit: setFitBurns, appBusy: missionBusy, overlay: missionOverlay, setOverlay: setMissionOverlay, onClose: () => setShowMission(false) })), screen === 'word' && (_jsxs("main", { className: "word-screen", children: [_jsxs("div", { className: "stage", children: [_jsxs("div", { className: "seg overlay right", children: [_jsx("button", { className: view === 'regions' ? 'on' : '', onClick: () => setView('regions'), children: "Regions" }), _jsx("button", { className: view === 'graph' ? 'on' : '', onClick: () => setView('graph'), children: "Graph" })] }), _jsx("button", { className: "overlay export-btn", onClick: () => setWordExport(true), title: "a publication figure of this view (PDF / SVG / PNG) with its settings file", children: "Export figure\u2026" }), wordExport && _jsx(ExportDialog, { kind: view === 'graph' ? 'graph' : 'regions', base: `${view === 'graph' ? 'graph' : 'regions'}_C${C.toFixed(4)}${word.length ? '_' + word.map((i) => NAMES[i].replace('_', '')).join('-') : ''}`, build: view === 'graph' ? graphFig : regionsFig, record: wordRecord, onClose: () => setWordExport(false) }), _jsxs("button", { className: "overlay left model-btn", onClick: () => setShowModel((s) => !s), children: ["Model: ", _jsx("b", { className: model.valid ? '' : 'badtxt', children: model.name }), " \u25BE"] }), showModel && (_jsx("div", { className: "overlay left model-pop", children: _jsx(ModelPanel, { p: perturb, set: setPerturb, epoch: epoch, setEpoch: setEpoch }) })), view === 'regions'
                                ? _jsx(RegionView, { C: C, word: word, allowed: allowed, onPick: add, section: entryOk ? piece : null, overlay: ovAll })
                                : _jsx(GraphView, { graph: graph, word: word, allowed: allowed, onPick: add })] }), _jsx(CSlider, { C: C, onChange: setCAndReset })] })), screen === 'map' && canMap && (_jsx("main", { className: "full", children: _jsx(MapScreen, { design: designOf, points: points, setPoints: setPoints, join: jsec && jsec.parts.length > 1 ? { piece: jsec.piece, parts: jsec.parts, on: joined, set: (b) => { setJoined(b); setWin(null); } } : null, C: C, user: userF, userB: userB, pieces: pieces, pieceIdx: pieceIdx, setPieceIdx: setPieceIdx, horizonDays: horizonDays, setHorizonDays: setHorizonDays, coarse: coarse, setCoarse: setCoarse, win: win, setWin: setWin, pick: pick, onPick: (p) => { setPick(p); setScreen('traj'); }, modelKind: model.kind, modelName: model.name, jd: jd, phase: phase, ov: phaseOv, modelControls: controls, retKm: retKm, slice: slice, setSlice: setSlice, onMapState: setMapView, marks: marks, color: color, setColor: setColor }, nonce) })), screen === 'traj' && pick && (_jsx("main", { className: "full", children: _jsx(TrajScreen, { design: designOf, C: C, pick: pick, piece: piece, horizonDays: horizonDays, user: userF3, userB: userB3, coarse: coarse, modelName: model.name, modelKind: model.kind, jd: jd, phase: phase, ov: phaseOv, modelControls: controls, retKm: retKm, slice: slice, setSlice: setSlice, setPick: setPick, mapView: mapView, overlay: ovNear, onZoomMap: (a, b) => { setWin({ p1a: pick.psi1 - a / 2, p1b: pick.psi1 + a / 2, p2a: pick.psi2 - b / 2, p2b: pick.psi2 + b / 2 }); setScreen('map'); } }, nonce) })), screen === 'man' && pick && canMap && (_jsx("main", { className: "full", children: _jsx(ManeuverScreen, { C: C, pick: pick, piece: piece, horizonDays: horizonDays, setHorizonDays: setHorizonDays, user: userF3, userB: userB3, coarse: coarse, modelName: model.name, modelKind: model.kind, jd: jd, phase: phase, ov: phaseOv, modelControls: controls, retKm: retKm, slice: slice, burns: burns, setBurns: setBurns, overlay: ovNear, focus: focus }) })), screen === 'cmp' && canMap && piece && (_jsx("main", { className: "full", children: _jsx(CompareScreen, { design: designOf, C: C, user: userF, userB: userB, piece: piece, win: win, slice: slice, horizonDays: horizonDays, retKm: retKm, coarse: coarse, anySrc: joinOn, srcAlias: joinOn ? (() => { const L = new Set(jsec.parts.map((q) => NAMES[q.src][0])); return L.size === 1 ? [...L][0] : '·'; })() : undefined, modelKind: model.kind ?? 'cr3bp', jd: jd, ov: phaseOv, pick: pick, color: color, setColor: setColor, setCoarse: setCoarse, onApply: (pp, st) => {
                        // the chosen point becomes the pick of screens 2, 4 and 5; optionally with the panel's model, epoch and slice
                        setPick(pp);
                        if (st) {
                            const P = { cr3bp: { ecc: false, sun: false, inc: false, ephem: false }, er3bp: { ecc: true, sun: false, inc: false, ephem: false },
                                hr4bp: { ecc: false, sun: true, inc: false, ephem: false }, qhr4bp_ecc: { ecc: true, sun: true, inc: false, ephem: false },
                                qhr4bp_inc: { ecc: false, sun: true, inc: true, ephem: false }, hfem: { ecc: false, sun: false, inc: false, ephem: true } };
                            setPerturb(P[st.kind]);
                            setEpoch(tdbToIso(st.jd, false));
                            setSlice(st.slice);
                            setPhaseOv(st.ov);
                            // another C (C axis): keep the same boundary piece and the point; the window is kept too
                            if (Math.abs(st.C - C) > 1e-9) {
                                if (rawPiece)
                                    pendingPiece.current = { shape: rawPiece.shape.id, s: (rawPiece.s0 + rawPiece.s1) / 2 };
                                setC(st.C);
                            }
                        }
                    } }, nonce) })), _jsxs("footer", { className: "wordbar", children: [_jsxs("div", { className: "chips", children: [word.length === 0 && _jsx("span", { className: "dim", children: "Symbolic word" }), word.map((id, q) => (_jsxs("span", { className: badSteps[q] ? 'bad' : '', children: [q > 0 && (q === p && word.length > 1 ? _jsx("span", { className: "now-mark", title: "section: now", children: "\u2502now" }) : _jsx("span", { className: "arrow", children: "\u2192" })), _jsx(Chip, { id: id, n: q + 1, onClick: q > 0 ? () => { setPresent(q); setWin(null); setPick(null); } : undefined })] }, q)))] }), _jsxs("div", { className: "actions", children: [_jsx("button", { onClick: () => { setWord((w) => w.slice(0, -1)); setPresent((q) => Math.min(q, Math.max(1, word.length - 2))); setWin(null); setPick(null); }, disabled: !word.length, title: "Remove last symbol", children: "\u232B Undo" }), _jsx("button", { onClick: () => { setWord([]); setPresent(1); setWin(null); setPick(null); setScreen('word'); }, disabled: !word.length, children: "Clear" }), screen === 'word' && _jsx("button", { className: "primary", disabled: !canMap, onClick: () => setScreen('map'), children: "Find trajectories \u2192" }), screen === 'traj' && _jsx("button", { onClick: () => setScreen('map'), children: "\u2190 Back to map" }), screen === 'traj' && _jsx("button", { className: "primary", onClick: () => setScreen('man'), children: "Maneuvers \u2192" }), screen === 'man' && _jsx("button", { onClick: () => setScreen('traj'), children: "\u2190 Back to trajectory" })] }), _jsxs("div", { className: "hint", children: [hint, " ", _jsxs("span", { className: "dim", children: ["C = ", C.toFixed(4), ", G", _jsxs("sup", { children: ["(", graph.regime, ")"] }), " \u00B7 word: ", word.map((i) => NAMES[i]).join(' ')] })] })] })] }));
}
