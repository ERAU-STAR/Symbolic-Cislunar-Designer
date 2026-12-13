// SVG helpers for the paper figures (units: mm; font sizes in pt)
// ---------------------------------------------------------------- SVG helpers (units: mm; font sizes in pt)
export const PT = 0.3528;
export const FAMILY = "'Liberation Sans', Arial, Helvetica, sans-serif";
export const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** text with region symbols X_Y (and X_Y*) set with subscripts (and a superscript star); shifts in mm */
export function richText(x: number, y: number, s: string, o: { size: number; anchor?: string; bold?: boolean; fill?: string; rot?: number }) {
  const fs = o.size * PT, sub = 0.3 * fs, sup = -0.42 * fs;
  let body = '', cur = 0; // current baseline offset
  const span = (t: string, off: number, small = false) => { const dy = off - cur; cur = off; return `<tspan dy="${f(dy)}"${small ? ' font-size="72%"' : ''}>${esc(t)}</tspan>`; };
  for (const p of s.split(/(\b[A-Z]_[A-Z0-9]+\*?|\bX\*|\bh_(?:top|mem)|2\^h(?:_mem)?)/)) {
    if (!p) continue;
    const m = /^([A-Z])(?:_([A-Z0-9]+))?(\*?)$/.exec(p), hm = /^h_(top|mem)$/.exec(p), pw = /^2\^h(_mem)?$/.exec(p);
    if (m && (m[2] || m[3])) { body += span(m[1], 0); if (m[2]) body += span(m[2], sub, true); if (m[3]) body += span('*', sup, true); }
    else if (hm) { body += span('h', 0) + span(hm[1], sub, true); }
    else if (pw) { body += span('2', 0) + span('h', sup, true); if (pw[1]) body += `<tspan dy="${f(0.2 * fs)}" font-size="52%">mem</tspan>`, cur += 0.2 * fs; }
    else body += span(p, 0);
  }
  const tr = o.rot ? ` transform="rotate(${o.rot} ${f(x)} ${f(y)})"` : '';
  return `<text x="${f(x)}" y="${f(y)}" font-size="${f(fs)}" text-anchor="${o.anchor ?? 'start'}"${o.bold ? ' font-weight="bold"' : ''} fill="${o.fill ?? '#111'}"${tr} xml:space="preserve">${body}</text>`;
}
export const T = (x: number, y: number, s: string, size: number, o: { anchor?: string; bold?: boolean; fill?: string; rot?: number } = {}) => richText(x, y, s, { size, ...o });
export const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${extra}/>`;
export const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 0.2, extra = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${stroke}" stroke-width="${f(w)}"${extra}/>`;
export const svgDoc = (W: number, H: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="${FAMILY}">${body}</svg>`;
export const panel = (x: number, y: number, l: string) => T(x, y, l, 8, { bold: true });
