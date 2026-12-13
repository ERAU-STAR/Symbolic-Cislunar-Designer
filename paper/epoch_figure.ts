// Epoch figure (paper): charts from epoch_data.json (tools/figure7.ts) composed with the HFEM map strip
// (epoch_maps.svg).  npx tsx paper/epoch_figure.ts <epoch_data.json> <epoch_maps.svg> [out.svg]
// then: node paper/svg2pdf.cjs <out.svg>
import { readFileSync, writeFileSync } from 'node:fs';
import { f, T, rect, line, svgDoc, panel } from './svgkit';

const [dataPath, mapsPath, outPath = 'paper/figs/epoch.svg'] = process.argv.slice(2);
const D = JSON.parse(readFileSync(dataPath, 'utf8'));
const maps = readFileSync(mapsPath, 'utf8');
type Row = { model: string; day: number; em_km_er3bp: number; f0_deg: number; share: Record<string, number>; design_pct: number; same_as_ref_pct: number | null };
const sweep: Row[] = D.sweep;
const MODELS = ['er3bp', 'qhr4bp_ecc', 'hr4bp', 'hfem'];
const NAME: Record<string, string> = { er3bp: 'ER3BP', hr4bp: 'HR4BP', qhr4bp_ecc: 'QHR4BP-ecc', hfem: 'HFEM' };
const COL: Record<string, string> = { er3bp: '#2563eb', hr4bp: '#f59e0b', qhr4bp_ecc: '#16a34a', hfem: '#dc2626' };
const W = 180;

interface Series { pts: { x: number; y: number }[]; color: string; dash?: string; width?: number; dots?: boolean }
function chart(x0: number, y0: number, w: number, h: number, o: { xLo: number; xHi: number; xTicks: number[]; xLabel: string; yLo: number; yHi: number; yTicks: number[]; yLabel: string; series: Series[]; fmtX?: (v: number) => string }) {
  const ml = 9, mb = 7.5, pw = w - ml - 1.5, ph = h - mb - 1;
  const X = (v: number) => x0 + ml + ((v - o.xLo) / (o.xHi - o.xLo)) * pw, Y = (v: number) => y0 + ph - ((v - o.yLo) / (o.yHi - o.yLo)) * ph;
  let s = rect(x0 + ml, y0, pw, ph, 'none', ' stroke="#333" stroke-width="0.2"');
  for (const v of o.xTicks) s += line(X(v), y0 + ph, X(v), y0 + ph + 0.8, '#333', 0.2) + T(X(v), y0 + ph + 3.3, o.fmtX ? o.fmtX(v) : String(v), 5.5, { anchor: 'middle' });
  for (const v of o.yTicks) s += line(x0 + ml - 0.8, Y(v), x0 + ml, Y(v), '#333', 0.2) + T(x0 + ml - 1.3, Y(v) + 0.7, String(v), 5.5, { anchor: 'end' }) + line(x0 + ml, Y(v), x0 + ml + pw, Y(v), '#eceff3', 0.15);
  s += T(x0 + ml + pw / 2, y0 + ph + 6.6, o.xLabel, 6, { anchor: 'middle' }) + T(x0 + 2.2, y0 + ph / 2, o.yLabel, 6, { anchor: 'middle', rot: -90 });
  for (const sr of o.series) {
    const d = sr.pts.map((p, q) => `${q ? 'L' : 'M'}${f(X(p.x))},${f(Y(p.y))}`).join('');
    s += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="${f(sr.width ?? 0.45)}"${sr.dash ? ` stroke-dasharray="${sr.dash}"` : ''} stroke-linejoin="round"/>`;
    if (sr.dots) for (const p of sr.pts) s += `<circle cx="${f(X(p.x))}" cy="${f(Y(p.y))}" r="0.55" fill="${sr.color}"/>`;
  }
  return s;
}
const ser = (key: (r: Row) => number | null, dash?: string) => MODELS.map((m) => ({ color: COL[m], dash, dots: true, pts: sweep.filter((r) => r.model === m).map((r) => ({ x: r.day, y: key(r)! })).filter((p) => p.y != null) }));
const days = sweep.filter((r) => r.model === 'er3bp').map((r) => r.day), dMax = Math.max(...days);
const dTicks = Array.from({ length: Math.floor(dMax / 7) + 1 }, (_, k) => 7 * k);
const xl = `days after ${D.spec.epoch0.slice(0, 10)} (17:09 TDB)`;
const nice = (lo: number, hi: number, step: number) => { const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step; return { lo: a, hi: b, ticks: Array.from({ length: Math.round((b - a) / step) + 1 }, (_, k) => +(a + k * step).toFixed(6)) }; };

let s = '', y = 0;
// legend of the models
let lx = 0;
for (const m of MODELS) { s += line(lx, 2, lx + 5, 2, COL[m], 0.6) + `<circle cx="${f(lx + 2.5)}" cy="2" r="0.6" fill="${COL[m]}"/>` + T(lx + 6, 2.8, NAME[m], 6); lx += 26; }
s += line(lx + 2, 2, lx + 7, 2, '#6b7280', 0.45, ' stroke-dasharray="1.2 0.8"') + T(lx + 8, 2.8, 'Earth–Moon distance (ER3BP), right axis in a', 6);
y = 7;
const hC = 40, wC = 89, xb = 99, wb = 81;
// a: share returning to the Earth side, with the Earth-Moon distance
const em = sweep.filter((r) => r.model === 'er3bp').map((r) => ({ x: r.day, y: r.em_km_er3bp / 1000 }));
const ya = nice(Math.min(...sweep.map((r) => r.share.earth)) - 2, Math.max(...sweep.map((r) => r.share.earth)) + 2, 10);
const emLo = 355, emHi = 410, toA = (v: number) => ya.lo + ((v - emLo) / (emHi - emLo)) * (ya.hi - ya.lo);
s += panel(0, y + 1, 'a') + chart(2, y, wC, hC, { xLo: 0, xHi: dMax, xTicks: dTicks, xLabel: xl, yLo: ya.lo, yHi: ya.hi, yTicks: ya.ticks, yLabel: 'returns to the Earth side [%]',
  series: [{ pts: em.map((p) => ({ x: p.x, y: toA(p.y) })), color: '#6b7280', dash: '1.2 0.8', width: 0.35 }, ...ser((r) => r.share.earth)] });
// right axis of a (distance, 1000 km)
{ const x0 = 2 + 9 + (wC - 9 - 1.5), ph = hC - 7.5 - 1; for (const v of [360, 380, 400]) { const yy = y + ph - ((toA(v) - ya.lo) / (ya.hi - ya.lo)) * ph; s += line(x0, yy, x0 + 0.8, yy, '#6b7280', 0.2) + T(x0 + 1.2, yy + 0.7, String(v), 5, { fill: '#6b7280' }); } s += T(x0 + 6.5, y + ph / 2, '10³ km', 5, { fill: '#6b7280', anchor: 'middle', rot: 90 }); }
// b: Moon impacts
const yb = nice(0, Math.max(...sweep.map((r) => r.share.impact)) + 1, 10);
s += panel(xb - 4, y + 1, 'b') + chart(xb - 2, y, wb, hC, { xLo: 0, xHi: dMax, xTicks: dTicks, xLabel: xl, yLo: yb.lo, yHi: yb.hi, yTicks: yb.ticks, yLabel: 'Moon impact [%]', series: ser((r) => r.share.impact) });
y += hC + 3;
// c: same class as at the reference epoch (fixed state)
s += panel(0, y + 1, 'c') + chart(2, y, wC, hC, { xLo: 0, xHi: dMax, xTicks: dTicks, xLabel: xl, yLo: 0, yHi: 100, yTicks: [0, 25, 50, 75, 100], yLabel: 'same class as on day 0 [%]', series: ser((r) => r.same_as_ref_pct) });
// d: area of the design itinerary of Fig. 1
const yd = nice(0, Math.max(...sweep.map((r) => r.design_pct)) + 0.5, 2);
s += panel(xb - 4, y + 1, 'd') + chart(xb - 2, y, wb, hC, { xLo: 0, xHi: dMax, xTicks: dTicks, xLabel: xl, yLo: yd.lo, yHi: yd.hi, yTicks: yd.ticks, yLabel: 'design itinerary of Fig. 1 [% of section]', series: ser((r) => r.design_pct) });
y += hC + 3;
// e: map strip
const mw = +/width="([\d.]+)mm"/.exec(maps)![1], mh = +/height="([\d.]+)mm"/.exec(maps)![1], vb = /viewBox="([^"]+)"/.exec(maps)![1];
const inner = maps.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/id="c(\d+)"/g, 'id="e$1"').replace(/url\(#c(\d+)\)/g, 'url(#e$1)');
const sc = W / mw;
s += panel(0, y + 2, 'e') + `<svg x="0" y="${f(y)}" width="${f(W)}" height="${f(mh * sc)}" viewBox="${vb}">${inner}</svg>`;
y += mh * sc + 7;
// f, g: out-of-plane (CR3BP)
const oz = D.outOfPlane.z0 as { z0: number; same_as_ref_pct: number; design_pct: number }[], op = D.outOfPlane.psi3 as { psi3_deg: number; same_as_ref_pct: number; design_pct: number }[];
const zKm = (z: number) => z * 384.4; // 10^3 km
s += panel(0, y + 1, 'f') + chart(2, y, wC, hC, { xLo: 0, xHi: zKm(Math.max(...oz.map((r) => r.z0))), xTicks: [0, 5, 10, 15], xLabel: 'out-of-plane position z₀ [10³ km]', yLo: 0, yHi: 100, yTicks: [0, 25, 50, 75, 100], yLabel: 'same class as planar [%]',
  series: [{ pts: oz.map((r) => ({ x: zKm(r.z0), y: r.same_as_ref_pct })), color: '#111', dots: true }] });
s += panel(xb - 4, y + 1, 'g') + chart(xb - 2, y, wb, hC, { xLo: 0, xHi: Math.max(...op.map((r) => r.psi3_deg)), xTicks: [0, 5, 10, 15, 20], xLabel: 'velocity elevation ψ₃ [deg]', yLo: 0, yHi: 100, yTicks: [0, 25, 50, 75, 100], yLabel: 'same class as planar [%]',
  series: [{ pts: op.map((r) => ({ x: r.psi3_deg, y: r.same_as_ref_pct })), color: '#111', dots: true }] });
y += hC;
writeFileSync(outPath, svgDoc(W, y + 1, s));
console.log('->', outPath);
