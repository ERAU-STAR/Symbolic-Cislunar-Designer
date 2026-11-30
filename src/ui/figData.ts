// Screen data -> figure data: a computed map as a figure panel, the legend as figure items, the map's results for
// the settings file, and reference points (the picked point and points next to class boundaries) for checking.
import { displayIndex, cacheKey, pack, stateAt, type MapState } from '../core/mapEngine';
import { encodeStored, refTrajectory, REF_UNITS, APP_VERSION } from '../core/record';
import { ENGINE_VERSION } from '../core/mapEngine';
import { TSTAR_DAYS } from '../core/constants';
import type { Dyn } from '../core/models';
import type { Legend } from './palette';
import { FORBIDDEN_RGB } from './palette';
import type { LegendItem, MapPanel } from './figure';

export function panelOf(st: MapState, lg: Legend, extra: Partial<MapPanel> = {}, color?: (i: number, j: number) => number[] | null): MapPanel {
  const n = st.n1, rgb = new Uint8ClampedArray(3 * n * n), kind = new Uint8Array(n * n), key: (string | null)[] = new Array(n * n).fill(null);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const q = j * n + i, k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined;
    const c = (color && color(i, j)) ?? (r ? lg.colorOf(r) : [235, 235, 235]);
    rgb[3 * q] = c[0]; rgb[3 * q + 1] = c[1]; rgb[3 * q + 2] = c[2];
    kind[q] = !r ? 0 : r.kind === 'traj' ? 1 : r.kind === 'forbidden' ? 2 : 3;
    key[q] = r ? c.join() : null; // by color, like the screen (classes inside "Other" are not outlined one by one)
  }
  const w = st.p.win;
  return { n, rgb, kind, key, u0: w.p1a, u1: w.p1b, v0: w.p2a, v1: w.p2b, ...extra };
}

export function legendItems(lg: Legend, withShare = false, total = 1): LegendItem[] {
  return lg.entries.map((e) => {
    const label = e.key === 'outgoing' ? 'velocity away from the target' : e.key === 'forbidden' ? 'forbidden at this C' : e.label;
    const pct = withShare ? ` (${((100 * e.count) / Math.max(1, total)).toFixed(1)} %)` : '';
    return { label: label + pct, rgb: e.key === 'forbidden' ? FORBIDDEN_RGB : e.rgb, hatch: e.key === 'outgoing' };
  });
}

export const resultsOf = (sts: MapState[]) => sts.map((s) => ({ key: cacheKey(s.p), data: encodeStored(pack(s)) }));

export function figureMeta(type: string, o: { file: string; format: string; style: object; dpi: number }, more: object) {
  return { type, file: o.file, format: o.format, style: o.style, png_dpi: o.format === 'png' ? o.dpi : undefined, created: new Date().toISOString(), app_version: APP_VERSION, engine_version: ENGINE_VERSION, ...more };
}
export const resolutionOf = (st: MapState) => ({ grid: `${st.n1} x ${st.n2}`, base: st.p.base, levels: st.p.levels, level_done: st.level, refined_where_neighbors_differ: true });
export const windowOf = (st: MapState) => (st.p.axes === 'zpsi3'
  ? { axes: 'z, psi3', z: [st.p.win.p1a, st.p.win.p1b], psi3_deg: [st.p.win.p2a, st.p.win.p2b], at: { s: st.p.fixed.s, psi2_deg: st.p.fixed.psi2 } }
  : { axes: 'psi1 (or s), psi2', psi1: [st.p.win.p1a, st.p.win.p1b], psi2_deg: [st.p.win.p2a, st.p.win.p2b] });

/** the picked point plus up to `nb` cells next to a class boundary, spread over the map, each propagated forward
 *  and backward in the map's model and written out with its initial states, word, entry times and samples */
export function referencePoints(st: MapState, lg: Legend, dyn: Dyn, pick: { u: number; v: number } | null, nb = 8, label = '') {
  const n = st.n1, w = st.p.win, cand: [number, number][] = [];
  const keyAt = (i: number, j: number) => { const k = displayIndex(st, i, j), r = k >= 0 ? st.res.get(k) : undefined; return r && r.kind === 'traj' ? lg.keyOf(r) : null; };
  for (let j = 1; j + 1 < n; j += 2) for (let i = 1; i + 1 < n; i += 2) {
    const a = keyAt(i, j); if (!a) continue;
    if ((keyAt(i + 1, j) && keyAt(i + 1, j) !== a) || (keyAt(i, j + 1) && keyAt(i, j + 1) !== a)) cand.push([i, j]);
  }
  const pts: { u: number; v: number; why: string }[] = [];
  if (pick) pts.push({ ...pick, why: 'picked point' });
  for (let q = 0; q < Math.min(nb, cand.length); q++) {
    const [i, j] = cand[Math.floor(((q + 0.5) * cand.length) / Math.min(nb, cand.length))];
    pts.push({ u: w.p1a + (i / (n - 1)) * (w.p1b - w.p1a), v: w.p2a + (j / (n - 1)) * (w.p2b - w.p2a), why: 'next to a class boundary' });
  }
  const tEnd = st.p.tEnd, out: object[] = [];
  for (const p of pts) {
    const s0 = stateAt(st.p, p.u, p.v); if (!s0) continue;
    const at = st.p.axes === 'zpsi3'
      ? { z: p.u, psi3_deg: p.v, s_or_psi1: st.p.fixed.s, psi2_deg: st.p.fixed.psi2 }
      : { s_or_psi1: p.u, psi2_deg: p.v, z: st.p.sopt.z, psi3_deg: st.p.sopt.psi3 };
    out.push(refTrajectory(dyn, Array.from(s0), st.p.C, tEnd, st.p.retKm ?? 0, `${label}${p.why}`, { ...at, horizon_days: tEnd * TSTAR_DAYS }));
  }
  return out;
}
export const refBlock = (items: object[], model: object) => ({ purpose: 'independent check of the app (e.g. against MATLAB / MEX propagation)', model, units: REF_UNITS, items });
