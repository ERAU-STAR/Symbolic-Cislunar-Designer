// Small SVG charts for the Lab analysis (no chart library). C runs left to right from high to low,
// so energy increases to the right; graph-regime thresholds are dashed verticals.
import { REGIME_THRESHOLDS } from '../core/constants';

export interface Series { name: string; color: string; dash?: string; pts: { x: number; y: number }[] }

const W = 640, Hh = 250, ML = 52, MR = 128, MT = 14, MB = 38;

function ticks(lo: number, hi: number, n = 5) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) out.push(+v.toPrecision(10));
  return out;
}

export function LineChart({ title, series, yLabel, xLo, xHi, markX, exportName }: { title: string; series: Series[]; yLabel: string; xLo: number; xHi: number; markX?: number; exportName?: string }) {
  const all = series.flatMap((s) => s.pts.map((p) => p.y)).filter(Number.isFinite);
  if (!all.length) return null;
  let y0 = Math.min(0, ...all), y1 = Math.max(...all);
  if (y1 - y0 < 1e-9) y1 = y0 + 1;
  y1 += 0.06 * (y1 - y0);
  const X = (c: number) => ML + ((xHi - c) / (xHi - xLo || 1)) * (W - ML - MR); // high C on the left
  const Y = (v: number) => MT + (1 - (v - y0) / (y1 - y0)) * (Hh - MT - MB);
  const xt = ticks(xLo, xHi, 6), yt = ticks(y0, y1, 5);
  // legend labels at the right end of each line, nudged apart
  const ends = series.map((s) => { const p = [...s.pts].filter((q) => Number.isFinite(q.y)).sort((a, b) => a.x - b.x)[0]; return { s, y: p ? Y(p.y) : NaN }; })
    .filter((e) => Number.isFinite(e.y)).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  return (
    <figure className="lab-chart">
      <figcaption>{title}{exportName && <ExportButtons name={exportName} />}</figcaption>
      <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={title}>
        {REGIME_THRESHOLDS.filter((t) => t > xLo && t < xHi).map((t) => (
          <line key={t} x1={X(t)} x2={X(t)} y1={MT} y2={Hh - MB} stroke="#cbd5e1" strokeDasharray="3 3" />
        ))}
        {markX !== undefined && <line x1={X(markX)} x2={X(markX)} y1={MT} y2={Hh - MB} stroke="#0f172a" strokeWidth={1.2} />}
        {yt.map((v) => (
          <g key={v}>
            <line x1={ML} x2={W - MR} y1={Y(v)} y2={Y(v)} stroke={v === 0 ? '#94a3b8' : '#eef2f7'} />
            <text x={ML - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="#64748b">{v}</text>
          </g>
        ))}
        {xt.map((c) => <text key={c} x={X(c)} y={Hh - MB + 16} textAnchor="middle" fontSize={11} fill="#64748b">{c.toFixed(2)}</text>)}
        <text x={(ML + W - MR) / 2} y={Hh - 6} textAnchor="middle" fontSize={11} fill="#64748b">Jacobi constant C (energy increases →)</text>
        <text x={12} y={(MT + Hh - MB) / 2} textAnchor="middle" fontSize={11} fill="#64748b" transform={`rotate(-90 12 ${(MT + Hh - MB) / 2})`}>{yLabel}</text>
        {series.map((s) => {
          const pts = s.pts.filter((p) => Number.isFinite(p.y)).sort((a, b) => b.x - a.x);
          return (
            <g key={s.name}>
              <polyline points={pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash} />
              {pts.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.y)} r={2.6} fill={s.color}><title>{`${s.name}, C = ${p.x.toFixed(4)}: ${p.y.toFixed(4)}`}</title></circle>)}
            </g>
          );
        })}
        {ends.map(({ s, y }) => <text key={s.name} x={W - MR + 8} y={y + 4} fontSize={11} fill={s.color}>{s.name}</text>)}
      </svg>
    </figure>
  );
}

// ---------------------------------------------------------------- figure export (SVG / PNG)
const FONT = "Helvetica, Arial, sans-serif";

/** export the first <svg> of the figure that contains the clicked button */
export async function exportFigure(btn: HTMLElement, name: string, fmt: 'svg' | 'png') {
  const svg = btn.closest('figure')?.querySelector('svg');
  if (!svg) return;
  const vb = svg.viewBox.baseVal, w = vb.width, h = vb.height;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w)); clone.setAttribute('height', String(h));
  clone.setAttribute('font-family', FONT);
  clone.removeAttribute('style');
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', String(vb.x)); bg.setAttribute('y', String(vb.y)); bg.setAttribute('width', String(w)); bg.setAttribute('height', String(h)); bg.setAttribute('fill', '#fff');
  clone.insertBefore(bg, clone.firstChild);
  clone.querySelectorAll('title').forEach((t) => t.remove()); // hover texts
  const text = new XMLSerializer().serializeToString(clone);
  const file = name.replace(/[^\w.\-]+/g, '_');
  const dl = (url: string, ext: string) => { const a = document.createElement('a'); a.href = url; a.download = `${file}.${ext}`; a.click(); };
  if (fmt === 'svg') { dl(URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), 'svg'); return; }
  const img = new Image(), scale = 4; // ~ 300 dpi for a column-width figure
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
    const g = c.getContext('2d')!; g.scale(scale, scale); g.drawImage(img, 0, 0, w, h);
    c.toBlob((b) => b && dl(URL.createObjectURL(b), 'png'), 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
}

export function ExportButtons({ name }: { name: string }) {
  return (
    <span className="fig-export">
      <button onClick={(e) => exportFigure(e.currentTarget, name, 'svg')} title="save as SVG (vector)">SVG</button>
      <button onClick={(e) => exportFigure(e.currentTarget, name, 'png')} title="save as PNG (4x)">PNG</button>
    </span>
  );
}
