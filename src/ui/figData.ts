// Screen data -> figure data: a computed map as a figure panel, the legend as figure items, the map's results for
// the settings file, and reference points (the picked point and points next to class boundaries) for checking.
import { displayIndex, cacheKey, pack, stateAt, type MapState, type PointResult } from '../core/mapEngine';
import { encodeStored, refTrajectory, REF_UNITS, APP_VERSION } from '../core/record';
import { ENGINE_VERSION } from '../core/mapEngine';
import { TSTAR_DAYS } from '../core/constants';
import type { Dyn } from '../core/models';
import type { Legend } from './palette';
import { FORBIDDEN_RGB, OTHER } from './palette';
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

/** grid-cell counts of the computed maps (for building a figure legend) */
export function countsOf(sts: MapState[]) {
  const counts = new Map<PointResult, number>();
  for (const st of sts) for (let j = 0; j < st.n1; j++) for (let i = 0; i < st.n1; i++) {
    const k = displayIndex(st, i, j); if (k < 0) continue;
    const r = st.res.get(k); if (r) counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  return counts;
}
const hsl = ([r, g, b]: number[]) => {
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === R ? ((G - B) / d + 6) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
};
/** colors in hue order (red, orange, yellow, green, blue, purple), darker first within a hue; grays last */
const byColor = (a: number[], b: number[]) => {
  const A = hsl(a), B = hsl(b), ga = A[1] < 0.15, gb = B[1] < 0.15;
  if (ga !== gb) return ga ? 1 : -1;
  if (ga) return A[2] - B[2];
  const ha = Math.floor(((A[0] + 15) % 360) / 20), hb = Math.floor(((B[0] + 15) % 360) / 20); // reds near 360 deg count as red
  return ha !== hb ? ha - hb : A[2] - B[2];
};
/** the legend of a figure: up to `max` classes (0 = all) in the chosen order, then "Other", a note for classes that
 *  are colored but not listed, and the outgoing / forbidden cells */
export function legendItems(lg: Legend, o: { max?: number; order?: 'area' | 'color' | 'name' } = {}): LegendItem[] {
  const special = new Set(['outgoing', 'forbidden', OTHER]);
  const isClass = (k: string) => !special.has(k) && !k.startsWith('match') && !k.startsWith('partial:');
  const cls = lg.entries.filter((e) => isClass(e.key)), rest = lg.entries.filter((e) => !isClass(e.key) && !special.has(e.key));
  // the largest classes are listed; the order only arranges them
  const order = o.order ?? 'area', byArea = [...cls].sort((a, b) => b.count - a.count);
  const max = o.max ?? 0, top = max > 0 ? byArea.slice(0, max) : byArea, hidden = byArea.length - top.length;
  const shown = order === 'color' ? [...top].sort((a, b) => byColor(a.rgb, b.rgb)) : order === 'name' ? [...top].sort((a, b) => a.label.localeCompare(b.label)) : top;
  const item = (e: Legend['entries'][number]): LegendItem => ({ label: e.key === 'outgoing' ? 'velocity away from the target' : e.key === 'forbidden' ? 'forbidden at this C' : e.label, rgb: e.key === 'forbidden' ? FORBIDDEN_RGB : e.rgb, hatch: e.key === 'outgoing' });
  const out = [...shown.map(item), ...rest.map(item)];
  const other = lg.entries.find((e) => e.key === OTHER);
  if (other) out.push(item(other));
  if (hidden > 0) out.push({ label: `+ ${hidden} more class${hidden > 1 ? 'es' : ''} (colored, not listed)`, note: true });
  for (const k of ['outgoing', 'forbidden']) { const e = lg.entries.find((x) => x.key === k); if (e) out.push(item(e)); }
  return out;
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
