// Class colors of the paper figures: the hue says where a class ends (its last symbol), shades tell the classes of
// one ending apart (largest class = base color), and one highlighted set of classes is green.
import { NAMES, COLORS } from '../src/core/symbols';
import type { LegendItem } from '../src/ui/figure';

const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];
export const ending = (w: string) => { const t = w.split(' ').filter(Boolean); return t[t.length - 1] ?? ''; };
export const FAMILIES: { test: (e: string) => boolean; name: string; rgb: number[] }[] = [
  { test: (e) => e === 'E_R', name: 'returns to E_R', rgb: COLORS[idOf('E_R')].map((v) => Math.round(255 * v)) },
  { test: (e) => e === 'E_T' || e === 'E_B', name: 'returns to E_T / E_B', rgb: [240, 150, 150] },
  { test: (e) => e === 'E_C*', name: 'Earth impact, E_C*', rgb: [90, 0, 0] },
  { test: (e) => e === 'X_T', name: 'leaves to X_T', rgb: [250, 215, 60] },
  { test: (e) => e === 'X_B', name: 'leaves to X_B', rgb: [200, 150, 0] },
  { test: (e) => e === 'M_C*', name: 'Moon impact, M_C*', rgb: [120, 120, 120] },
  { test: (e) => e === 'M_*', name: 'still lunar at the horizon', rgb: [51, 110, 225] },
  { test: () => true, name: 'other ending', rgb: [150, 90, 180] },
];
export const GREEN = [22, 163, 74];
const SH = [0, 0.35, -0.35, 0.6, -0.55, 0.18, -0.18, 0.48, -0.45, 0.25, -0.25, 0.7, -0.65];
const shadeOf = (c: number[], t: number) => (t < 0 ? c.map((v) => v + (255 - v) * -t) : c.map((v) => v * (1 - 0.65 * t))).map(Math.round);
const NOT_TRAJ = new Set(['forbidden', 'outgoing']);

/** colors of the class keys found in the given key grids, and the legend items (families present, then the
 *  highlighted set when it is not empty) */
export function endingPalette(grids: (string | null)[][], highlight?: { test: (w: string) => boolean; label: string }) {
  const area = new Map<string, number>();
  for (const K of grids) for (const x of K) if (x && !NOT_TRAJ.has(x)) area.set(x, (area.get(x) ?? 0) + 1);
  const fam = (w: string) => FAMILIES.findIndex((F) => F.test(ending(w)));
  const colorOf = new Map<string, number[]>(), n = FAMILIES.map(() => 0);
  let nHigh = 0;
  for (const [w] of [...area].sort((a, b) => b[1] - a[1])) {
    if (highlight?.test(w)) { colorOf.set(w, GREEN); nHigh++; continue; }
    const f = fam(w); colorOf.set(w, shadeOf(FAMILIES[f].rgb, SH[n[f] % SH.length])); n[f]++;
  }
  const items: LegendItem[] = FAMILIES.map((F, f) => ({ label: F.name, rgb: F.rgb })).filter((_, f) => n[f] > 0);
  if (highlight && nHigh) items.push({ label: highlight.label, rgb: GREEN });
  return { colorOf, items, classes: area.size };
}
