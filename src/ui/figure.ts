// Publication figures: the symbolic map, the perturbation panels and the trajectory are drawn again as SVG
// (not a screen capture). Map cells and region colors are embedded images; axes, ticks, text, legend, section
// dividers, markers, region boundaries and trajectories are vector. The SVG is saved as is, converted to PDF
// (jsPDF + svg2pdf, Liberation Sans embedded) or rendered to PNG at a chosen dpi.
import { regionRaster, type View } from '../core/partition';
import { COLORS } from '../core/symbols';
import { X_EARTH, X_MOON, A_STAR, B_STAR, X_L1, X_L2, X_L3, L4, X_G, R_G, R_MOON, R_EARTH } from '../core/constants';
import type { Piece } from '../core/boundary';

export const PT_PER_MM = 72 / 25.4;
export const FONT = 'Liberation Sans';
const FAMILY = `'${FONT}', Arial, Helvetica, sans-serif`;
export const WIDTHS: [string, number][] = [['single column 88 mm', 88], ['1.5 column 120 mm', 120], ['double column 180 mm', 180]];

export interface FigStyle {
  widthMm: number;
  fontPt: number;
  legend: 'right' | 'below' | 'none';
  title: string; // '' = none (the caption belongs in the paper)
  lines: boolean; // class boundary lines (maps)
  pick: boolean; // the picked point (maps)
  marks: boolean; // mission crossings (maps)
  view: 'earth-moon' | 'moon' | 'fit'; // trajectory figures
  regions: 'color' | 'pale' | 'none';
  labels: boolean; // region names (trajectory figures)
  labelMin?: number; // smallest region (share of the plot's pixels) that gets a name; default 0.004
  allClasses: boolean; // maps: every class its own color (no "Other"), whatever the screen's class count
  legendMax: number; // maps: classes listed in the legend (0 = all); the others stay colored and are counted in a note
  legendOrder: 'area' | 'color' | 'name'; // maps: order of the classes in the legend
}
export const STYLE0: FigStyle = { widthMm: 88, fontPt: 7, legend: 'below', title: '', lines: true, pick: false, marks: true, view: 'earth-moon', regions: 'pale', labels: true, allClasses: false, legendMax: 15, legendOrder: 'area' };

// ------------------------------------------------------------------ fonts
let fontBufs: Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }> | null = null;
const fontUrl = (f: string) => new URL(`fonts/${f}`, document.baseURI).toString();
/** load Liberation Sans (metric-compatible with Arial) once, for measuring, the preview, PDF and PNG */
export function loadFonts() {
  fontBufs ??= (async () => {
    const [regular, bold] = await Promise.all(['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf'].map(async (f) => {
      const r = await fetch(fontUrl(f)); if (!r.ok) throw new Error(`could not load the font ${f}`); return r.arrayBuffer();
    }));
    try {
      const a = new FontFace(FONT, regular.slice(0), { weight: '400' }), b = new FontFace(FONT, bold.slice(0), { weight: '700' });
      await Promise.all([a.load(), b.load()]); document.fonts.add(a); document.fonts.add(b);
    } catch { /* measuring falls back to the browser's sans-serif */ }
    return { regular, bold };
  })();
  return fontBufs;
}
const b64 = (buf: ArrayBuffer) => {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

// ------------------------------------------------------------------ rich text (symbol subscripts)
export interface Run { t: string; sub?: boolean }
const SUB = 0.7, SUB_DY = 0.25;
/** "X_T M_R ⊕" -> runs with subscripts; ⊕ is written out (not in the embedded font) */
export function runsOf(label: string): Run[] {
  const out: Run[] = [];
  const toks = label.replace(/⊕/g, '(Earth return)').replace(/\s+\(Earth return\)/g, ' (Earth return)').split(/(\s+)/);
  for (const w of toks) {
    const m = /^([A-Za-z·])_([A-Za-z0-9,]+)(\**)$/.exec(w);
    if (m) { out.push({ t: m[1] }, { t: m[2], sub: true }); if (m[3]) out.push({ t: m[3] }); }
    else if (w) out.push({ t: w.replace(/_/g, '') });
  }
  return out;
}
let mctx: CanvasRenderingContext2D | null = null;
export function textWidth(t: string, size: number, bold = false) {
  mctx ??= document.createElement('canvas').getContext('2d');
  mctx!.font = `${bold ? '700 ' : ''}${size}px '${FONT}', Arial, sans-serif`;
  return mctx!.measureText(t).width;
}
export const runsWidth = (rs: Run[], size: number, bold = false) => rs.reduce((a, r) => a + textWidth(r.t, r.sub ? size * SUB : size, bold), 0);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f2 = (v: number) => +v.toFixed(2);

// ------------------------------------------------------------------ SVG builder (user units = pt)
let NID = 0; // ids unique across figures, so panels can be composed into one figure
export class Svg {
  out: string[] = [];
  defs: string[] = [];
  constructor(public W: number, public H: number) {}
  id(p: string) { return `${p}${++NID}`; }
  raw(s: string) { this.out.push(s); }
  rect(x: number, y: number, w: number, h: number, a: string) { this.out.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" ${a}/>`); }
  line(x1: number, y1: number, x2: number, y2: number, a: string) { this.out.push(`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" ${a}/>`); }
  path(d: string, a: string) { if (d) this.out.push(`<path d="${d}" ${a}/>`); }
  circle(x: number, y: number, r: number, a: string) { this.out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}" ${a}/>`); }
  image(href: string, x: number, y: number, w: number, h: number) {
    this.out.push(`<image x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}" preserveAspectRatio="none" style="image-rendering:pixelated" href="${href}" xlink:href="${href}"/>`);
  }
  /** a clip rectangle; returns the attribute to put on a group */
  clip(x: number, y: number, w: number, h: number) {
    const id = this.id('c');
    this.defs.push(`<clipPath id="${id}"><rect x="${f2(x)}" y="${f2(y)}" width="${f2(w)}" height="${f2(h)}"/></clipPath>`);
    return `clip-path="url(#${id})"`;
  }
  /** rich text, each run its own <text> at a measured position (robust in browsers, Inkscape and svg2pdf) */
  text(rs: Run[] | string, x: number, y: number, size: number, o: { anchor?: 'start' | 'middle' | 'end'; bold?: boolean; fill?: string; rotate?: boolean } = {}) {
    const runs = typeof rs === 'string' ? [{ t: rs }] : rs;
    const w = runsWidth(runs, size, o.bold);
    let cx = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0;
    const parts: string[] = [];
    for (const r of runs) {
      const s = r.sub ? size * SUB : size, dy = r.sub ? size * SUB_DY : 0;
      parts.push(`<text x="${f2(cx)}" y="${f2(dy)}" font-family="${FAMILY}" font-size="${f2(s)}"${o.bold ? ' font-weight="bold"' : ''} fill="${o.fill ?? '#000'}" xml:space="preserve">${esc(r.t)}</text>`);
      cx += textWidth(r.t, s, o.bold);
    }
    this.out.push(`<g transform="translate(${f2(x)} ${f2(y)})${o.rotate ? ' rotate(-90)' : ''}">${parts.join('')}</g>`);
  }
  toString(embedFonts?: { regular: ArrayBuffer; bold: ArrayBuffer }) {
    const style = embedFonts
      ? `<style>@font-face{font-family:'${FONT}';font-weight:400;src:url(data:font/ttf;base64,${b64(embedFonts.regular)})}@font-face{font-family:'${FONT}';font-weight:700;src:url(data:font/ttf;base64,${b64(embedFonts.bold)})}</style>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${f2(this.W / PT_PER_MM)}mm" height="${f2(this.H / PT_PER_MM)}mm" viewBox="0 0 ${f2(this.W)} ${f2(this.H)}"><defs>${style}${this.defs.join('')}</defs><rect width="100%" height="100%" fill="#fff"/>${this.out.join('')}</svg>`;
  }
}

// ------------------------------------------------------------------ axes
export function niceTicks(a: number, b: number, want = 5) {
  const span = Math.abs(b - a); if (!(span > 0)) return { ticks: [a], dec: 2 };
  const raw = span / want, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const lo = Math.min(a, b), hi = Math.max(a, b), ticks: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return { ticks, dec: Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) };
}
const fmt = (v: number, dec: number) => v.toFixed(dec).replace('-', '−');

interface AxisOpts { xTicks: boolean; yTicks: boolean; xLabel?: string; yLabel?: string }
function axes(b: Svg, x: number, y: number, w: number, h: number, u0: number, u1: number, v0: number, v1: number, fs: number, o: AxisOpts) {
  const tk = fs * 0.35, lw = 0.5;
  b.rect(x, y, w, h, `fill="none" stroke="#000" stroke-width="${lw}"`);
  const tx = niceTicks(u0, u1, w / (fs * 6) > 6 ? 6 : Math.max(3, Math.round(w / (fs * 6)))), ty = niceTicks(v0, v1, Math.max(3, Math.min(6, Math.round(h / (fs * 4)))));
  for (const v of tx.ticks) {
    const X = x + ((v - u0) / (u1 - u0)) * w;
    b.line(X, y + h, X, y + h - tk, `stroke="#000" stroke-width="${lw}"`); b.line(X, y, X, y + tk, `stroke="#000" stroke-width="${lw}"`);
    if (o.xTicks) b.text(fmt(v, tx.dec), X, y + h + fs * 1.15, fs, { anchor: 'middle' });
  }
  for (const v of ty.ticks) {
    const Y = y + h - ((v - v0) / (v1 - v0)) * h;
    b.line(x, Y, x + tk, Y, `stroke="#000" stroke-width="${lw}"`); b.line(x + w, Y, x + w - tk, Y, `stroke="#000" stroke-width="${lw}"`);
    if (o.yTicks) b.text(fmt(v, ty.dec), x - fs * 0.35, Y + fs * 0.35, fs, { anchor: 'end' });
  }
  const yw = Math.max(...ty.ticks.map((v) => textWidth(fmt(v, ty.dec), fs)));
  if (o.xLabel) b.text(runsOf(o.xLabel), x + w / 2, y + h + fs * 2.4, fs, { anchor: 'middle' });
  if (o.yLabel) b.text(runsOf(o.yLabel), x - yw - fs * 0.9, y + h / 2, fs, { anchor: 'middle', rotate: true });
}

// ------------------------------------------------------------------ legend
export interface LegendItem { label: string; rgb?: number[]; hatch?: boolean; line?: { color: string; dash?: string; width?: number }; dot?: string; note?: boolean }
function legendSize(items: LegendItem[], fs: number, maxW: number) {
  const sw = fs * 1.1, gap = fs * 0.5, rowH = fs * 1.55;
  const ws = items.map((e) => (e.note ? 0 : sw + gap) + runsWidth(runsOf(e.label), fs) + fs * 1.2);
  const colW = Math.min(maxW, Math.max(...ws, 0));
  const cols = Math.max(1, Math.floor((maxW + fs * 0.2) / colW));
  const rows = Math.ceil(items.length / cols);
  return { colW, cols, rows, rowH, h: rows * rowH, w: cols * colW, sw, gap };
}
function drawLegend(b: Svg, items: LegendItem[], x: number, y: number, fs: number, maxW: number) {
  const L = legendSize(items, fs, maxW);
  items.forEach((e, q) => {
    const c = Math.floor(q / L.rows), r = q % L.rows, X = x + c * L.colW, Y = y + r * L.rowH, cy = Y + L.rowH / 2; // column by column
    if (e.note) { b.text(runsOf(e.label), X, cy + fs * 0.35, fs, { fill: '#475569' }); return; }
    if (e.line) b.line(X, cy, X + L.sw * 1.4, cy, `stroke="${e.line.color}" stroke-width="${e.line.width ?? 0.8}"${e.line.dash ? ` stroke-dasharray="${e.line.dash}"` : ''}`);
    else if (e.dot) b.circle(X + L.sw * 0.7, cy, fs * 0.3, `fill="${e.dot}" stroke="#000" stroke-width="0.3"`);
    else {
      b.rect(X, cy - L.sw / 2, L.sw, L.sw, `fill="rgb(${(e.rgb ?? [255, 255, 255]).join(',')})" stroke="#555" stroke-width="0.3"`);
      if (e.hatch) {
        const cl = b.clip(X, cy - L.sw / 2, L.sw, L.sw); let d = '';
        for (let k = -L.sw; k < L.sw; k += L.sw / 3) d += `M${f2(X + k)} ${f2(cy + L.sw / 2)}L${f2(X + k + L.sw)} ${f2(cy - L.sw / 2)}`;
        b.raw(`<g ${cl}><path d="${d}" stroke="rgb(91,80,140)" stroke-width="0.35" fill="none"/></g>`);
      }
    }
    // a label wider than its column loses symbols from the end ("…")
    let rs = runsOf(e.label);
    const room = L.colW - (e.line ? L.sw * 1.4 : L.sw) - L.gap - fs * 0.4;
    if (runsWidth(rs, fs) > room) {
      const ell = textWidth(' …', fs);
      while (rs.length > 1 && runsWidth(rs, fs) + ell > room) rs = rs.slice(0, -1);
      rs = [...rs.filter((r, k) => !(k === rs.length - 1 && !r.sub && r.t.trim() === '')), { t: ' …' }];
    }
    b.text(rs, X + (e.line ? L.sw * 1.4 : L.sw) + L.gap, cy + fs * 0.35, fs);
  });
  return L;
}

// ------------------------------------------------------------------ map panels
/** one map as data: n x n cells (i along psi1/z, j upward), with colors, kinds and class keys */
export interface MapPanel {
  n: number;
  rgb: Uint8ClampedArray; // 3 n^2
  kind: Uint8Array; // 0 none, 1 trajectory, 2 forbidden, 3 outgoing
  key: (string | null)[];
  u0: number; u1: number; v0: number; v1: number;
  dividers?: number[]; parts?: { u0: number; u1: number; label: string }[];
  marks?: { u: number; v: number }[]; pick?: { u: number; v: number } | null;
  title?: string;
  /** numbered points (e.g. representative initial conditions) */
  points?: { u: number; v: number; label: string; color: string }[];
}
/** the cells as an image: nearest-neighbor upscaled (no smoothing in any viewer), striped where the velocity
 *  points away from the target */
function cellImage(p: MapPanel, sidePt: number, maxPx: number) {
  const up = Math.max(1, Math.min(16, Math.floor(maxPx / p.n))), N = p.n * up;
  const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const g = cv.getContext('2d')!, img = g.createImageData(N, N);
  const period = Math.max(4, Math.round((N / sidePt) * 3.2)), thick = Math.max(1, Math.round(period * 0.16)); // ~1.1 mm stripes
  for (let J = 0; J < N; J++) for (let I = 0; I < N; I++) {
    const i = Math.floor(I / up), j = p.n - 1 - Math.floor(J / up), q = j * p.n + i, o = (J * N + I) * 4;
    let r = p.rgb[3 * q], gg = p.rgb[3 * q + 1], bb = p.rgb[3 * q + 2];
    if (p.kind[q] === 3 && (I + J) % period < thick) { r = 91; gg = 80; bb = 140; }
    img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = bb; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}
/** class boundary lines as merged vector segments */
function boundaryPath(p: MapPanel, x: number, y: number, s: number) {
  const n = p.n, c = s / n; let d = '';
  for (let i = 0; i + 1 < n; i++) { // vertical edges between columns i and i+1
    let j = 0;
    while (j < n) {
      const diff = (jj: number) => p.key[jj * n + i] !== p.key[jj * n + i + 1];
      if (!diff(j)) { j++; continue; }
      let e = j; while (e + 1 < n && diff(e + 1)) e++;
      const X = x + (i + 1) * c; d += `M${f2(X)} ${f2(y + s - (e + 1) * c)}V${f2(y + s - j * c)}`; j = e + 1;
    }
  }
  for (let j = 0; j + 1 < n; j++) {
    let i = 0;
    while (i < n) {
      const diff = (ii: number) => p.key[j * n + ii] !== p.key[(j + 1) * n + ii];
      if (!diff(i)) { i++; continue; }
      let e = i; while (e + 1 < n && diff(e + 1)) e++;
      const Y = y + s - (j + 1) * c; d += `M${f2(x + i * c)} ${f2(Y)}H${f2(x + (e + 1) * c)}`; i = e + 1;
    }
  }
  return d;
}
function drawPanel(b: Svg, p: MapPanel, x: number, y: number, s: number, fs: number, st: FigStyle, ax: AxisOpts, maxPx: number) {
  b.image(cellImage(p, s, maxPx), x, y, s, s);
  const X = (u: number) => x + ((u - p.u0) / (p.u1 - p.u0)) * s, Y = (v: number) => y + s - ((v - p.v0) / (p.v1 - p.v0)) * s;
  const cl = b.clip(x, y, s, s);
  b.raw(`<g ${cl}>`);
  if (st.lines) b.path(boundaryPath(p, x, y, s), `fill="none" stroke="#4b5563" stroke-width="0.25"`);
  for (const u of p.dividers ?? []) if (u > p.u0 && u < p.u1) {
    b.line(X(u), y, X(u), y + s, `stroke="#fff" stroke-width="1.6"`);
    b.line(X(u), y, X(u), y + s, `stroke="#0f172a" stroke-width="0.7" stroke-dasharray="2.5 1.6"`);
  }
  if (st.marks) for (const m of p.marks ?? []) {
    const cx = X(m.u), cy = Y(m.v), r = fs * 0.42;
    b.path(`M${f2(cx)} ${f2(cy - r)}L${f2(cx + r)} ${f2(cy)}L${f2(cx)} ${f2(cy + r)}L${f2(cx - r)} ${f2(cy)}Z`, `fill="#a855f7" stroke="#fff" stroke-width="0.4"`);
  }
  if (st.pick && p.pick) b.circle(X(p.pick.u), Y(p.pick.v), fs * 0.35, `fill="#fff" stroke="#000" stroke-width="0.6"`);
  b.raw('</g>');
  for (const q of p.points ?? []) numbered(b, X(q.u), Y(q.v), q.label, q.color, fs);
  for (const pt of p.parts ?? []) {
    const a = Math.max(p.u0, pt.u0), e = Math.min(p.u1, pt.u1);
    if (e - a < 0.12 * (p.u1 - p.u0)) continue;
    const rs = runsOf(pt.label), w = runsWidth(rs, fs * 0.9) + fs * 0.8, cx = (X(a) + X(e)) / 2, cy = y + fs * 1.1;
    b.rect(cx - w / 2, cy - fs * 0.8, w, fs * 1.35, `rx="${f2(fs * 0.3)}" fill="#fff" fill-opacity="0.9" stroke="#0f172a" stroke-width="0.35"`);
    b.text(rs, cx, cy + fs * 0.25, fs * 0.9, { anchor: 'middle' });
  }
  axes(b, x, y, s, s, p.u0, p.u1, p.v0, p.v1, fs, ax);
}

/** symbolic map (screen 2) or a grid of panels (screen 3) with one legend */
export function mapFigure(panels: MapPanel[], legend: LegendItem[], st: FigStyle, xLabel: string, yLabel: string, cols0?: number) {
  const fs = st.fontPt, W = st.widthMm * PT_PER_MM;
  const cols = Math.max(1, Math.min(cols0 ?? (panels.length > 1 ? Math.min(4, panels.length) : 1), panels.length));
  const rows = Math.ceil(panels.length / cols);
  const yTickW = fs * 3.2, left = fs * 1.6 + yTickW, right = fs * 0.6, gap = panels.length > 1 ? fs * 1.2 : 0;
  const titleH = panels.some((p) => p.title) ? fs * 1.6 : 0, top = (st.title ? fs * 1.9 : fs * 0.4) + titleH;
  const xLabH = fs * 3.0;
  let legW = 0;
  if (st.legend === 'right' && legend.length) legW = Math.min(W * 0.42, legendSize(legend, fs, W * 0.42).colW) + fs * 0.8;
  const side = (W - left - right - legW - (cols - 1) * gap) / cols;
  const gridH = rows * side + (rows - 1) * (gap + titleH);
  let legH = 0;
  if (st.legend === 'below' && legend.length) legH = legendSize(legend, fs, W - fs).h + fs * 0.6;
  const H = Math.max(top + gridH + xLabH + legH, st.legend === 'right' ? top + legendSize(legend, fs, W * 0.42).h + fs : 0);
  const b = new Svg(W, H);
  if (st.title) b.text(runsOf(st.title), fs * 0.3, fs * 1.2, fs, { bold: true });
  panels.forEach((p, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    const x = left + c * (side + gap), y = top + r * (side + gap + titleH);
    if (p.title) { const rs = runsOf(p.title), tw = runsWidth(rs, fs, true); b.text(rs, x, y - fs * 0.5, tw > side ? Math.max(fs * 0.6, (fs * side) / tw) : fs, { bold: true }); }
    const last = r === rows - 1 || k + cols >= panels.length;
    drawPanel(b, p, x, y, side, fs, st, { xTicks: last, yTicks: c === 0 }, panels.length > 1 ? 1400 : 2400);
  });
  // axis labels once for the whole grid
  b.text(runsOf(xLabel), left + (cols * side + (cols - 1) * gap) / 2, top + gridH + fs * 2.45, fs, { anchor: 'middle' });
  b.text(runsOf(yLabel), fs * 0.9, top + gridH / 2, fs, { anchor: 'middle', rotate: true });
  if (st.legend === 'right' && legend.length) drawLegend(b, legend, W - legW + fs * 0.5, top, fs, legW - fs * 0.6);
  if (st.legend === 'below' && legend.length) drawLegend(b, legend, fs * 0.5, top + gridH + xLabH + fs * 0.2, fs, W - fs);
  return b;
}

// ------------------------------------------------------------------ trajectory (rotating, pulsating frame)
export const VIEWS: Record<'earth-moon' | 'moon', View> = { 'earth-moon': { x0: -1.3, x1: 1.5, y0: -1.08, y1: 1.08 }, moon: { x0: 0.58, x1: 1.4, y0: -0.56, y1: 0.56 } };
export interface TrajFigData {
  C: number;
  x: number[]; y: number[]; start: number; // samples; past = [0, start], future = [start, end]
  overlay?: { x: number[]; y: number[] } | null;
  section?: Piece | null;
  extra?: { x: number[]; y: number[]; color: string; label: string; num?: string }[]; // several trajectories (screen 3); num = marker at the start
  /** partition figure (screen 1): the regions of the word in full color, the others pale */
  emph?: Set<number> | null;
  /** a line of text under the figure (e.g. the word) */
  wordLine?: string;
  /** colored text lines under the figure (e.g. the word of each trajectory) */
  notes?: { text: string; color: string; num?: string }[];
  /** hide the legend items of the extra trajectories (when notes list them) */
  noExtraLegend?: boolean;
  /** plot window (overrides the style's view) */
  view?: View;
  /** region names placed at these points (x, y) instead of the automatic place */
  labelAt?: Record<number, [number, number]>;
}
const NAME_OF: Record<number, string> = {};
export function trajFigure(d: TrajFigData, st: FigStyle, names: Record<number, string>) {
  Object.assign(NAME_OF, names);
  const fs = st.fontPt, W = st.widthMm * PT_PER_MM;
  let v: View;
  if (d.view) v = { ...d.view };
  else if (st.view === 'fit' && (d.x.length || d.extra?.length)) {
    const xs = [...d.x, ...(d.extra ?? []).flatMap((e) => e.x)], ys = [...d.y, ...(d.extra ?? []).flatMap((e) => e.y)];
    const a = Math.min(...xs), bx = Math.max(...xs), c = Math.min(...ys), e = Math.max(...ys), m = 0.08 * Math.max(bx - a, e - c, 0.05);
    v = { x0: a - m, x1: bx + m, y0: c - m, y1: e + m };
  } else v = VIEWS[st.view === 'fit' ? 'earth-moon' : st.view];
  const left = fs * 4.4, right = fs * 0.6, top = st.title ? fs * 1.9 : fs * 0.5, xLabH = fs * 3.0;
  const pw = W - left - right, ph = Math.min(pw * ((v.y1 - v.y0) / (v.x1 - v.x0)), pw * 1.3);
  // equal axes: widen the shorter side
  const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2; let sx = v.x1 - v.x0, sy = v.y1 - v.y0;
  if (sx / sy > pw / ph) sy = (sx * ph) / pw; else sx = (sy * pw) / ph;
  v = { x0: cx - sx / 2, x1: cx + sx / 2, y0: cy - sy / 2, y1: cy + sy / 2 };
  const items: LegendItem[] = [];
  if (d.extra?.length) { if (!d.noExtraLegend) d.extra.forEach((e) => items.push({ label: e.label, line: { color: e.color } })); }
  else if (d.x.length) {
    if (d.start > 0) items.push({ label: 'past (backward)', line: { color: '#6b7280', dash: '2 1.2' } });
    items.push({ label: d.start > 0 ? 'future (forward)' : 'trajectory', line: { color: '#000' } });
  }
  if (d.section && !d.x.length) items.push({ label: 'section', line: { color: '#16a34a', width: 1.4 } });
  if (d.overlay) items.push({ label: 'real mission', line: { color: '#9333ea', width: 0.6 } });
  if (d.x.length) items.push({ label: 'section point', dot: '#dc2626' });
  const legH = st.legend === 'none' || !items.length ? 0 : legendSize(items, fs, W - fs).h + fs * 0.4;
  const wordRuns = d.wordLine ? runsOf(d.wordLine) : null;
  const notesH = (d.notes?.length ?? 0) * fs * 1.6;
  const H = top + ph + xLabH + legH + (wordRuns ? fs * 1.8 : 0) + notesH + (notesH ? fs * 0.4 : 0);
  const b = new Svg(W, H);
  if (st.title) b.text(runsOf(st.title), fs * 0.3, fs * 1.2, fs, { bold: true });
  const x = left, y = top;
  const X = (u: number) => x + ((u - v.x0) / (v.x1 - v.x0)) * pw, Y = (w: number) => y + ph - ((w - v.y0) / (v.y1 - v.y0)) * ph;
  // regions (image), forbidden white, ZVC outline as dark pixels
  const nx = Math.min(2000, Math.round(pw * 8)), ny = Math.round((nx * ph) / pw);
  const R = regionRaster(v, nx, ny, d.C);
  {
    const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
    const g = cv.getContext('2d')!, img = g.createImageData(nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = ((ny - 1 - j) * nx + i) * 4, lab = R.label[k];
      let c = [1, 1, 1];
      if (lab) {
        c = st.regions === 'none' ? [0.97, 0.97, 0.97] : [...COLORS[lab]];
        if (st.regions === 'pale' || (d.emph && !d.emph.has(lab))) c = c.map((q) => 0.42 * q + 0.58);
        const edge = (i > 0 && R.w[k - 1] < d.C) || (i < nx - 1 && R.w[k + 1] < d.C) || (j > 0 && R.w[k - nx] < d.C) || (j < ny - 1 && R.w[k + nx] < d.C);
        if (edge) c = [0.25, 0.25, 0.25];
      }
      img.data[o] = c[0] * 255; img.data[o + 1] = c[1] * 255; img.data[o + 2] = c[2] * 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    b.image(cv.toDataURL('image/png'), x, y, pw, ph);
  }
  const cl = b.clip(x, y, pw, ph);
  b.raw(`<g ${cl}>`);
  const poly = (pts: [number, number][]) => pts.map(([u, w], q) => `${q ? 'L' : 'M'}${f2(X(u))} ${f2(Y(w))}`).join('');
  const bl = `fill="none" stroke="#333" stroke-width="0.35"`;
  const th = Array.from({ length: 361 }, (_, q) => (q * Math.PI) / 180);
  b.path(poly(th.map((t) => [X_G + R_G * Math.cos(t), R_G * Math.sin(t)])), `${bl} stroke-dasharray="2 1.5"`);
  b.path(poly(th.map((t) => [X_MOON + A_STAR * Math.cos(t), B_STAR * Math.sin(t)])), `fill="none" stroke="#111" stroke-width="0.5"`);
  for (const xc of [X_L1, X_MOON, X_L2]) { const yy = B_STAR * Math.sqrt(Math.max(0, 1 - ((xc - X_MOON) / A_STAR) ** 2)); b.path(poly([[xc, -yy], [xc, yy]]), bl); }
  b.path(poly([[X_L1, 0], [X_L2, 0]]), bl);
  b.path(poly([[X_EARTH, 0], [L4[0], L4[1]]]), bl); b.path(poly([[X_EARTH, 0], [L4[0], -L4[1]]]), bl);
  b.path(poly([[X_G - R_G, 0], [X_EARTH, 0]]), bl); b.path(poly([[X_MOON + A_STAR, 0], [v.x1 + 1, 0]]), bl);
  const yTop = Math.sqrt(Math.max(0, R_G * R_G - X_G * X_G));
  b.path(poly([[0, yTop], [0, v.y1 + 1]]), bl); b.path(poly([[0, -yTop], [0, v.y0 - 1]]), bl);
  if (d.section) {
    const pc = d.section, n = 120, pts: [number, number][] = [];
    for (let q = 0; q <= n; q++) pts.push(pc.shape.pt(pc.s0 + ((pc.s1 - pc.s0) * q) / n));
    b.path(poly(pts), `fill="none" stroke="#16a34a" stroke-width="1.4"`);
  }
  // bodies and libration points
  const S = (r: number) => (r / (v.x1 - v.x0)) * pw;
  b.circle(X(X_EARTH), Y(0), Math.max(1.4, S(R_EARTH)), `fill="#5a0000"`);
  b.circle(X(X_MOON), Y(0), Math.max(1.0, S(R_MOON)), `fill="#8c8c8c"`);
  const star = (u: number, w: number, col: string) => {
    let p = '';
    for (let q = 0; q < 10; q++) { const r = q % 2 ? fs * 0.18 : fs * 0.45, a = -Math.PI / 2 + (q * Math.PI) / 5; p += `${q ? 'L' : 'M'}${f2(X(u) + r * Math.cos(a))} ${f2(Y(w) + r * Math.sin(a))}`; }
    b.path(p + 'Z', `fill="${col}"`);
  };
  star(X_L1, 0, '#e11d48'); star(X_L2, 0, '#d946ef'); star(X_L3, 0, '#333'); star(L4[0], L4[1], '#333'); star(L4[0], -L4[1], '#333');
  if (d.overlay) b.path(poly(d.overlay.x.map((u, q) => [u, d.overlay!.y[q]])), `fill="none" stroke="#9333ea" stroke-width="0.6"`);
  for (const e of d.extra ?? []) b.path(poly(e.x.map((u, q) => [u, e.y[q]])), `fill="none" stroke="${e.color}" stroke-width="0.7"`);
  for (const e of d.extra ?? []) if (e.num && e.x.length) { b.raw('</g>'); numbered(b, X(e.x[0]), Y(e.y[0]), e.num, e.color, fs); b.raw(`<g ${cl}>`); }
  if (!d.extra?.length) {
    if (d.start > 0) b.path(poly(d.x.slice(0, d.start + 1).map((u, q) => [u, d.y[q]])), `fill="none" stroke="#6b7280" stroke-width="0.7" stroke-dasharray="2 1.2"`);
    b.path(poly(d.x.slice(d.start).map((u, q) => [u, d.y[q + d.start]])), `fill="none" stroke="#000" stroke-width="0.8"`);
  }
  if (d.x.length && !d.extra?.length) b.circle(X(d.x[d.start] ?? d.x[0]), Y(d.y[d.start] ?? d.y[0]), fs * 0.3, `fill="#dc2626" stroke="#000" stroke-width="0.3"`);
  b.raw('</g>');
  // region names at the accessible pixel nearest to each centroid
  if (st.labels && st.regions !== 'none') {
    const acc = new Map<number, [number, number, number]>();
    for (let k = 0; k < R.label.length; k++) { const l = R.label[k]; if (!l) continue; const a = acc.get(l) ?? [0, 0, 0]; a[0] += k % nx; a[1] += Math.floor(k / nx); a[2]++; acc.set(l, a); }
    for (const [l, [sx2, sy2, n]] of acc) {
      const at = d.labelAt?.[l];
      if (at) { b.text(runsOf(NAME_OF[l] ?? ''), X(at[0]), Y(at[1]) + fs * 0.3, fs * 0.85, { anchor: 'middle', fill: '#1f2937' }); continue; }
      if (n < nx * ny * (st.labelMin ?? 0.004)) continue;
      let ci = Math.round(sx2 / n), cj = Math.round(sy2 / n);
      if (R.label[cj * nx + ci] !== l) {
        let best = Infinity;
        for (let k = 0; k < R.label.length; k += 7) if (R.label[k] === l) { const i = k % nx, j = Math.floor(k / nx), dd = (i - sx2 / n) ** 2 + (j - sy2 / n) ** 2; if (dd < best) { best = dd; ci = i; cj = j; } }
      }
      const u = R.view.x0 + (ci / (nx - 1)) * (R.view.x1 - R.view.x0), w = R.view.y0 + (cj / (ny - 1)) * (R.view.y1 - R.view.y0);
      b.text(runsOf(NAME_OF[l] ?? ''), X(u), Y(w) + fs * 0.3, fs * 0.85, { anchor: 'middle', fill: '#1f2937' });
    }
  }
  axes(b, x, y, pw, ph, v.x0, v.x1, v.y0, v.y1, fs, { xTicks: true, yTicks: true, xLabel: 'x [Earth–Moon units, rotating pulsating frame]', yLabel: 'y [Earth–Moon units]' });
  if (st.legend !== 'none' && items.length) drawLegend(b, items, fs * 0.5, y + ph + xLabH, fs, W - fs);
  let ny0 = y + ph + xLabH + legH + (wordRuns ? fs * 1.8 : 0);
  if (wordRuns) b.text(wordRuns, fs * 0.5, y + ph + xLabH + legH + fs * 1.2, fs);
  for (const n of d.notes ?? []) {
    ny0 += fs * 1.6; let x0 = fs * 0.5;
    if (n.num) { numbered(b, x0 + fs * 0.6, ny0 - fs * 0.35, n.num, n.color, fs); x0 += fs * 1.6; }
    b.text(runsOf(n.text), x0, ny0, fs, { fill: n.num ? '#000' : n.color });
  }
  return b;
}

/** a numbered marker: colored disc with a white number */
export function numbered(b: Svg, x: number, y: number, label: string, color: string, fs: number) {
  const r = fs * 0.62;
  b.circle(x, y, r, `fill="${color}" stroke="#fff" stroke-width="0.6"`);
  b.text(label, x, y + fs * 0.27, fs * 0.8, { anchor: 'middle', bold: true, fill: '#fff' });
}

/** several figures side by side / stacked in one figure, each with a bold panel letter */
export function compose(parts: { svg: Svg; x: number; y: number; letter?: string }[], letterPt = 9) {
  const W = Math.max(...parts.map((p) => p.x + p.svg.W)), H = Math.max(...parts.map((p) => p.y + p.svg.H));
  const b = new Svg(W, H + 0);
  for (const p of parts) {
    b.defs.push(...p.svg.defs);
    b.raw(`<g transform="translate(${f2(p.x)} ${f2(p.y)})">${p.svg.out.join('')}</g>`);
    if (p.letter) b.text(p.letter, p.x + 1, p.y + letterPt * 0.95, letterPt, { bold: true });
  }
  return b;
}

// ------------------------------------------------------------------ symbolic graph (screen 1)
export interface GraphFigData {
  nodes: { id: number; x: number; y: number; name: string; rgb: number[]; text: string; active: boolean; visits: number[] }[];
  edges: { d: string; hot: boolean; section?: boolean }[]; // SVG paths in graph units (y down); section = the start edge
  lpts: [string, number, number][]; // name, x, y (y down)
  box: [number, number, number, number]; // x0, y0, w, h in graph units
  R: number;
  wordLine?: string; // lines separated by \n
  bodyLabels?: boolean; // 'Earth' / 'Moon' under E_C / M_C (default on)
}
const blend = (c: number[], a: number) => c.map((q) => Math.round(q * a + 255 * (1 - a)));
export function graphFigure(d: GraphFigData, st: FigStyle) {
  const fs = st.fontPt, W = st.widthMm * PT_PER_MM, [gx, gy, gw, gh] = d.box;
  const top = st.title ? fs * 1.9 : fs * 0.4, sc = (W - fs) / gw, ph = gh * sc;
  const lines = d.wordLine ? d.wordLine.split('\n').map(runsOf) : [];
  const H = top + ph + (lines.length ? fs * (0.6 + 1.5 * lines.length) : fs * 0.4);
  const b = new Svg(W, H);
  if (st.title) b.text(runsOf(st.title), fs * 0.3, fs * 1.2, fs, { bold: true });
  const X = (u: number) => fs * 0.5 + (u - gx) * sc, Y = (w: number) => top + (w - gy) * sc;
  const arrow = (tip: [number, number], from: [number, number], col: string, size: number) => {
    const dx = tip[0] - from[0], dy = tip[1] - from[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    const bx = tip[0] - ux * size, by = tip[1] - uy * size, w = size * 0.45;
    b.path(`M${f2(tip[0])} ${f2(tip[1])}L${f2(bx - uy * w)} ${f2(by + ux * w)}L${f2(bx + uy * w)} ${f2(by - ux * w)}Z`, `fill="${col}"`);
  };
  for (const e of d.edges) {
    const nums = (e.d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    if (nums.length < 4) continue;
    const pts: [number, number][] = []; for (let q = 0; q + 1 < nums.length; q += 2) pts.push([X(nums[q]), Y(nums[q + 1])]);
    const cmds = e.d.replace(/[\d.,\-e\s]+/g, ' ').trim().split(/\s+/);
    let dd = '', k = 0;
    for (const c of cmds) {
      const n = c === 'M' || c === 'L' ? 1 : c === 'Q' ? 2 : c === 'C' ? 3 : 0;
      dd += c + pts.slice(k, k + n).map(([u, w]) => `${f2(u)} ${f2(w)}`).join(' '); k += n;
    }
    const col = e.section ? '#16a34a' : e.hot ? '#0f172a' : '#666', size = fs * (e.hot || e.section ? 0.75 : 0.55);
    if (e.section) b.path(dd, `fill="none" stroke="#bbf7d0" stroke-width="4"`);
    b.path(dd, `fill="none" stroke="${col}" stroke-width="${e.hot || e.section ? 1.3 : 0.45}"`);
    arrow(pts[0], pts[1], col, size); arrow(pts[pts.length - 1], pts[pts.length - 2], col, size);
  }
  for (const [n, u, w] of d.lpts) {
    let p = '';
    for (let q = 0; q < 10; q++) { const r = q % 2 ? fs * 0.2 : fs * 0.5, a = -Math.PI / 2 + (q * Math.PI) / 5; p += `${q ? 'L' : 'M'}${f2(X(u) + r * Math.cos(a))} ${f2(Y(w) + r * Math.sin(a))}`; }
    b.path(p + 'Z', `fill="#c81e1e"`);
    b.text(n, X(u), Y(w) + (w > 0 ? fs * 1.25 : -fs * 0.75), fs * 0.8, { anchor: 'middle', fill: '#c81e1e' });
  }
  const r = d.R * sc;
  for (const nd of d.nodes) {
    const a = nd.active ? 1 : 0.12, fill = blend(nd.rgb, a);
    b.circle(X(nd.x), Y(nd.y), r, `fill="rgb(${fill.join(',')})" stroke="rgb(${blend([17, 17, 17], a).join(',')})" stroke-width="0.5"`);
    b.text(runsOf(nd.name), X(nd.x), Y(nd.y) + fs * 0.35, fs * 1.05, { anchor: 'middle', bold: true, fill: nd.active ? nd.text : `rgb(${blend([0, 0, 0], a).join(',')})` });
    if (nd.visits.length) {
      const lab = nd.visits.length <= 2 ? nd.visits.join(',') : `${nd.visits[0]},${nd.visits[1]}+${nd.visits.length - 2}`;
      const w = Math.max(fs * 1.2, textWidth(lab, fs * 0.75, true) + fs * 0.6), cx = X(nd.x) + r * 0.85, cy = Y(nd.y) - r * 0.85;
      b.rect(cx - w / 2, cy - fs * 0.6, w, fs * 1.2, `rx="${f2(fs * 0.6)}" fill="#0f172a"`);
      b.text(lab, cx, cy + fs * 0.27, fs * 0.75, { anchor: 'middle', bold: true, fill: '#fff' });
    }
  }
  if (d.bodyLabels !== false) {
    b.text('Earth', X(-0.75), Y(0.47), fs * 0.85, { anchor: 'middle', fill: '#c81e1e' });
    b.text('Moon', X(2.5), Y(0.47), fs * 0.85, { anchor: 'middle', fill: '#c81e1e' });
  }
  lines.forEach((r, q) => b.text(r, fs * 0.5, top + ph + fs * (1.4 + 1.5 * q), fs));
  return b;
}

// ------------------------------------------------------------------ output
export type FigFormat = 'pdf' | 'png' | 'svg';
function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function exportFigure(b: Svg, format: FigFormat, base: string, dpi = 600): Promise<string> {
  const fonts = await loadFonts();
  if (format === 'svg') { save(new Blob([b.toString()], { type: 'image/svg+xml' }), `${base}.svg`); return `${base}.svg`; }
  if (format === 'png') {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([b.toString(fonts)], { type: 'image/svg+xml' }));
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('the figure could not be rendered')); img.src = url; });
    const sc = dpi / 72, cv = document.createElement('canvas');
    cv.width = Math.round(b.W * sc); cv.height = Math.round(b.H * sc);
    const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise<Blob>((res) => cv.toBlob((x) => res(x!), 'image/png'));
    save(blob, `${base}.png`); return `${base}.png`;
  }
  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const doc = new jsPDF({ unit: 'pt', format: [b.W, b.H], orientation: b.W > b.H ? 'landscape' : 'portrait', compress: true });
  doc.addFileToVFS('LiberationSans-Regular.ttf', b64(fonts.regular)); doc.addFont('LiberationSans-Regular.ttf', FONT, 'normal');
  doc.addFileToVFS('LiberationSans-Bold.ttf', b64(fonts.bold)); doc.addFont('LiberationSans-Bold.ttf', FONT, 'bold');
  doc.setFont(FONT, 'normal');
  const el = new DOMParser().parseFromString(b.toString(), 'image/svg+xml').documentElement as unknown as Element;
  await doc.svg(el, { x: 0, y: 0, width: b.W, height: b.H });
  doc.setProperties({ title: base, creator: 'Symbolic Cislunar Designer' });
  save(doc.output('blob'), `${base}.pdf`); return `${base}.pdf`;
}
