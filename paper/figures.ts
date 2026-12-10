// Paper figures from the transition-probability library (Nature Communications draft):
//   transition-matrices: a. first regime of each transition, b. Parry, c. flux-weighted, d. E_R by previous region
//   entropy:             a. h_top, h, h_mem vs C, b. lambda vs 2^h, c. entropy per interface at C0
// npx tsx paper/figures.ts [library.json] [outDir] [C0]   -> <outDir>/*.svg (+ numbers.txt); convert with
// paper/svg2pdf.cjs (Chromium) to PDF / PNG. Same core functions as the Lab (src/core/matrices.ts).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { parseLibrary, libCs, OUT, type ProbLibrary } from '../src/core/flux';
import { ORDER, ORDER_NAMES, activationMatrix, topological, empirical, reciprocalEdges, edgeKey, hTopCurve } from '../src/core/matrices';
import { REGIME_COLORS, NAMES, ID, COLORS, css, textOn } from '../src/core/symbols';
import { REGIME_THRESHOLDS } from '../src/core/constants';

const libPath = process.argv[2] ?? 'public/edge_prob_all.json', outDir = process.argv[3] ?? 'paper/figs', C0 = +(process.argv[4] ?? 3.11);
const lib: ProbLibrary = parseLibrary(JSON.parse(readFileSync(libPath, 'utf8')));
mkdirSync(outDir, { recursive: true });
const at = (C: number) => lib.entries.filter((e) => e.mode === 'planar' && Math.abs(e.C - C) < 1e-9);
const Cs = libCs(lib, 'planar');
const ix = (id: number) => ORDER.indexOf(id);

// ---------------------------------------------------------------- SVG helpers (units: mm; font sizes in pt)
const PT = 0.3528;
const FAMILY = "'Liberation Sans', Arial, Helvetica, sans-serif";
const f = (v: number) => (Math.round(v * 1000) / 1000).toString();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** text with region symbols X_Y (and X_Y*) set with subscripts (and a superscript star); shifts in mm */
function richText(x: number, y: number, s: string, o: { size: number; anchor?: string; bold?: boolean; fill?: string; rot?: number }) {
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
const T = (x: number, y: number, s: string, size: number, o: { anchor?: string; bold?: boolean; fill?: string; rot?: number } = {}) => richText(x, y, s, { size, ...o });
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${extra}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, w = 0.2, extra = '') => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${stroke}" stroke-width="${f(w)}"${extra}/>`;
const svgDoc = (W: number, H: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="${FAMILY}">${body}</svg>`;
const panel = (x: number, y: number, l: string) => T(x, y, l, 8, { bold: true });

/** turbo color map, starting at its blue end (no near-black cells for probabilities close to 0) */
function turbo(x: number) {
  const t = 0.1 + 0.9 * Math.max(0, Math.min(1, x));
  const r = 0.13572138 + t * (4.6153926 + t * (-42.66032258 + t * (132.13108234 + t * (-152.94239396 + t * 59.28637943))));
  const g = 0.09140261 + t * (2.19418839 + t * (4.84296658 + t * (-14.18503333 + t * (4.27729857 + t * 2.82956604))));
  const b = 0.1066733 + t * (12.64194608 + t * (-60.58204836 + t * (110.36276771 + t * (-89.90310912 + t * 27.34824973))));
  const c = [r, g, b].map((v) => Math.max(0, Math.min(1, v)));
  return { fill: css(c), text: textOn(c) };
}
const LAB = ORDER_NAMES;

// ---------------------------------------------------------------- matrix panel
interface Cell { fill: string; text?: string; label?: string; opacity?: number }
function matrix(x0: number, y0: number, cell: number, cols: string[], cellOf: (i: number, j: number) => Cell | null, title: string) {
  const ml = 7.5, mt = 9.5; // row labels, column labels
  let s = T(x0 + ml + (cols.length * cell) / 2, y0 + 2.6, title, 6.5, { anchor: 'middle' });
  cols.forEach((n, j) => { s += T(x0 + ml + j * cell + cell / 2 + 0.7, y0 + mt - 0.8, n, 5.5, { rot: -90 }); });
  LAB.forEach((n, i) => { s += T(x0 + ml - 0.8, y0 + mt + i * cell + cell * 0.68, n, 5.5, { anchor: 'end' }); });
  for (let i = 0; i < 14; i++) for (let j = 0; j < cols.length; j++) {
    const c = cellOf(i, j), x = x0 + ml + j * cell, y = y0 + mt + i * cell;
    s += rect(x, y, cell - 0.18, cell - 0.18, c ? c.fill : '#f3f4f6', c?.opacity != null ? ` opacity="${c.opacity}"` : '');
    if (c?.label) s += T(x + (cell - 0.18) / 2, y + cell * 0.66, c.label, 4.3, { anchor: 'middle', fill: c.text ?? '#111' });
  }
  return { svg: s, w: ml + cols.length * cell, h: mt + 14 * cell };
}
const pctLabel = (p: number) => (p >= 0.005 ? String(Math.round(100 * p)) : p > 0 ? '<1' : '');

// ---------------------------------------------------------------- numbers used in the text
const num: string[] = [];
const say = (s: string) => { num.push(s); };

// ================================================================ Figure: transition matrices
{
  const C = C0, e = empirical(at(C), C), tp = topological(C, true), act = activationMatrix();
  const W = 180, cell = 3.35;
  let s = '';
  const sinkRow = (i: number) => ORDER[i] === ID.EC || ORDER[i] === ID.MC;
  const ma = matrix(0, 4, cell, LAB, (i, j) => {
    const r = act[i][j]; if (!r || sinkRow(i)) return null;
    const c = REGIME_COLORS[r - 1];
    return { fill: css(c), opacity: r <= tp.regime ? 1 : 0.14, label: r <= tp.regime ? String(r) : '', text: textOn(c) };
  }, 'First admissible regime');
  const mb = matrix(61, 4, cell, LAB, (i, j) => { const p = tp.P[i][j]; if (!(p > 0)) return null; const c = turbo(p); return { fill: c.fill, text: c.text, label: pctLabel(p) }; }, 'Parry (graph only)');
  const mc = matrix(122, 4, cell, [...LAB, 'X*'], (i, j) => {
    const p = j < 14 ? e.P[i][j] : e.Pout[i]; if (!(p > 0)) return null; const c = turbo(p); return { fill: c.fill, text: c.text, label: pctLabel(p) };
  }, 'Flux-weighted (trajectories)');
  s += `<g>${ma.svg}</g><g>${mb.svg}</g><g>${mc.svg}</g>`;
  s += panel(0, 3, 'a') + panel(61, 3, 'b') + panel(122, 3, 'c');
  const gy = 4 + ma.h + 2.2;
  // regime legend under a
  REGIME_COLORS.forEach((c, k) => { const x = 7.5 + k * 5.2; s += rect(x, gy, 2, 2, css(c)) + T(x + 2.4, gy + 1.75, `G${k + 1}`, 5); });
  s += T(7.5, gy + 5.2, `faded: admissible only below C = ${C.toFixed(4)}`, 5, { fill: '#555' });
  // color bar under b and c
  const bx = 61 + 7.5, bw = 100;
  for (let k = 0; k < 100; k++) s += rect(bx + (k * bw) / 100, gy, bw / 100 + 0.05, 2, turbo(k / 99).fill);
  s += T(bx, gy + 5, '0', 5, { anchor: 'middle' }) + T(bx + bw / 2, gy + 5, '50', 5, { anchor: 'middle' }) + T(bx + bw, gy + 5, '100%', 5, { anchor: 'middle' });
  s += T(bx + bw / 2, gy + 8.2, 'probability of the next region (row: current region, column: next region; numbers in %)', 5, { anchor: 'middle', fill: '#444' });

  // d: next region from E_R by previous region
  const dy0 = gy + 14;
  s += panel(0, dy0, 'd');
  const rows = (e.byEdge.get(ID.ER) ?? []).slice().sort((a, b) => b.flux - a.flux);
  const F = rows.reduce((a, r) => a + r.flux, 0);
  const avg = new Map<number, number>();
  for (const r of rows) for (const [k, p] of r.next) avg.set(k, (avg.get(k) ?? 0) + (r.flux / F) * p);
  const parry = new Map<number, number>(ORDER.map((id, j) => [id, tp.P[ix(ID.ER)][j]] as [number, number]).filter(([, p]) => p > 0));
  const outcomes = [ID.ET, ID.EB, ID.EC, ID.ML, OUT].filter((k) => avg.has(k) || parry.has(k) || rows.some((r) => r.next.has(k)));
  const nameOf = (k: number) => (k === ID.EC ? 'E_C*' : k === OUT ? 'X*' : NAMES[k]);
  const colorOf = (k: number) => (k === OUT ? [0.6, 0.6, 0.6] : COLORS[k]);
  const fromLabel = (id: number) => (id === ID.EC ? 'E_C . E_R (launch)' : `${NAMES[id]} . E_R`);
  const R = [
    ...rows.map((r) => ({ label: fromLabel(r.from), note: `${(100 * r.flux / F).toFixed(0)}% of flux`, m: r.next })),
    { label: 'E_R, all arrivals', note: 'row of c', m: avg, sep: true },
    { label: 'Parry', note: 'row of b', m: parry },
  ];
  const lx = 36, bwid = 112, rh = 5.2, top = dy0 + 4;
  R.forEach((r, q) => {
    const y = top + q * rh + ((r as { sep?: boolean }).sep ? 1.6 : 0) + (q > rows.length ? 1.6 : 0);
    s += T(lx - 1.5, y + 2.6, r.label, 6, { anchor: 'end' }) + T(lx - 1.5, y + 4.6, r.note, 4.6, { anchor: 'end', fill: '#666' });
    let x = lx;
    for (const k of outcomes) {
      const p = r.m.get(k) ?? 0; if (!(p > 0)) continue;
      const w = bwid * p, c = colorOf(k);
      s += rect(x, y, w, rh - 1, css(c), ' stroke="#fff" stroke-width="0.15"');
      if (w > 6) s += T(x + w / 2, y + (rh - 1) * 0.68, `${(100 * p).toFixed(p < 0.1 ? 1 : 0)}%`, 5.2, { anchor: 'middle', fill: textOn(c) });
      x += w;
    }
  });
  // legend of d
  let lxx = lx + bwid + 4, ly = top + 1;
  for (const k of outcomes) { s += rect(lxx, ly, 2.6, 2.6, css(colorOf(k))) + T(lxx + 3.6, ly + 2.2, `next ${nameOf(k)}`, 6); ly += 4.3; }
  const H = top + R.length * rh + 6;
  writeFileSync(`${outDir}/transition-matrices.svg`, svgDoc(W, H, s));

  say(`C = ${C}: regime G(${tp.regime}), h_top (sinks) ${tp.hBits.toFixed(3)}, lambda ${tp.lambda.toFixed(3)}`);
  say(`E_R row, Parry: ${ORDER.map((id, j) => [id, tp.P[ix(ID.ER)][j]] as const).filter(([, p]) => p > 0).map(([id, p]) => `${NAMES[id]} ${(100 * p).toFixed(1)}%`).join(', ')}`);
  say(`E_R row, flux: ${ORDER.map((id, j) => [id, e.P[ix(ID.ER)][j]] as const).filter(([, p]) => p > 0).map(([id, p]) => `${NAMES[id]} ${(100 * p).toFixed(1)}%`).join(', ')}`);
  for (const r of rows) say(`  ${fromLabel(r.from)} (${(100 * r.flux / F).toFixed(1)}% of flux): ${[...r.next].map(([k, p]) => `${nameOf(k)} ${(100 * p).toFixed(1)}%`).join(', ')}`);
}

// ================================================================ Figure: entropy
{
  const W = 180;
  const all = Cs.map((c) => empirical(at(c), c)).sort((a, b) => b.C - a.C);
  const cHi = 3.25, cLo = 2.95;
  const k0 = hTopCurve(false, cHi, cLo, 1201), k1 = hTopCurve(true, cHi, cLo, 1201);
  let s = '';
  // line chart helper: x = C (high C left: energy increases to the right)
  function chart(x0: number, y0: number, w: number, h: number, yLo: number, yHi: number, yTicks: number[], yLabel: string,
    series: { pts: { x: number; y: number }[]; color: string; dash?: string; width?: number; step?: boolean }[], legend: { name: string; color: string; dash?: string }[]) {
    const ml = 9, mb = 7.5, pw = w - ml - 1, ph = h - mb - 1;
    const X = (c: number) => x0 + ml + ((cHi - c) / (cHi - cLo)) * pw, Y = (v: number) => y0 + ph - ((v - yLo) / (yHi - yLo)) * ph;
    let o = rect(x0 + ml, y0, pw, ph, 'none', ' stroke="#333" stroke-width="0.2"');
    for (const c of REGIME_THRESHOLDS) o += line(X(c), y0, X(c), y0 + ph, '#d4d4d8', 0.15);
    for (const c of [3.25, 3.2, 3.15, 3.1, 3.05, 3.0, 2.95]) o += line(X(c), y0 + ph, X(c), y0 + ph + 0.8, '#333', 0.2) + T(X(c), y0 + ph + 3.3, c.toFixed(2), 5.5, { anchor: 'middle' });
    for (const v of yTicks) o += line(x0 + ml - 0.8, Y(v), x0 + ml, Y(v), '#333', 0.2) + T(x0 + ml - 1.3, Y(v) + 0.7, String(v), 5.5, { anchor: 'end' });
    o += T(x0 + ml + pw / 2, y0 + ph + 6.6, 'Jacobi constant C (energy increases →)', 6, { anchor: 'middle' });
    o += T(x0 + 2.2, y0 + ph / 2, yLabel, 6, { anchor: 'middle', rot: -90 });
    o += `<clipPath id="cp${x0}${y0}"><rect x="${f(x0 + ml)}" y="${f(y0)}" width="${f(pw)}" height="${f(ph)}"/></clipPath><g clip-path="url(#cp${x0}${y0})">`;
    for (const sr of series) {
      const d = sr.pts.map((p, q) => `${q ? 'L' : 'M'}${f(X(p.x))},${f(Y(p.y))}`).join('');
      o += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="${f(sr.width ?? 0.35)}"${sr.dash ? ` stroke-dasharray="${sr.dash}"` : ''} stroke-linejoin="round"/>`;
    }
    o += line(X(C0), y0, X(C0), y0 + ph, '#111', 0.15, ' stroke-dasharray="0.6 0.6"') + '</g>';
    legend.forEach((l, q) => { const lx = x0 + ml + 2, ly = y0 + 2.5 + q * 3.1; o += line(lx, ly, lx + 4.5, ly, l.color, 0.45, l.dash ? ` stroke-dasharray="${l.dash}"` : '') + T(lx + 5.5, ly + 0.8, l.name, 5.3); });
    return o;
  }
  const hp = 62;
  const thr = (pts: { C: number; v: number }[]) => pts.map((p) => ({ x: p.C, y: p.v }));
  s += panel(0, 3, 'a') + chart(2, 2, 88, hp, 0, 2.6, [0, 0.5, 1, 1.5, 2, 2.5], 'bits per transition', [
    { pts: thr(k0.map((p) => ({ C: p.C, v: p.h }))), color: '#9ca3af', dash: '1 0.8' },
    { pts: thr(k1.map((p) => ({ C: p.C, v: p.h }))), color: '#374151' },
    { pts: all.map((e) => ({ x: e.C, y: e.hBits })), color: '#1d4ed8', width: 0.45 },
    { pts: all.map((e) => ({ x: e.C, y: e.hMemBits })), color: '#60a5fa', dash: '1.4 0.8', width: 0.45 },
  ], [
    { name: 'h_top, graph', color: '#9ca3af', dash: '1 0.8' }, { name: 'h_top, graph with sinks', color: '#374151' },
    { name: 'h, trajectories', color: '#1d4ed8' }, { name: 'h_mem, one previous region', color: '#60a5fa', dash: '1.4 0.8' },
  ]);
  s += panel(92, 3, 'b') + chart(94, 2, 84, hp, 1, 5.6, [1, 2, 3, 4, 5], 'branches per transition', [
    { pts: thr(k0.map((p) => ({ C: p.C, v: p.lambda }))), color: '#9ca3af', dash: '1 0.8' },
    { pts: thr(k1.map((p) => ({ C: p.C, v: p.lambda }))), color: '#374151' },
    { pts: all.map((e) => ({ x: e.C, y: e.branches })), color: '#1d4ed8', width: 0.45 },
    { pts: all.map((e) => ({ x: e.C, y: 2 ** e.hMemBits })), color: '#60a5fa', dash: '1.4 0.8', width: 0.45 },
  ], [
    { name: 'λ, graph', color: '#9ca3af', dash: '1 0.8' }, { name: 'λ, graph with sinks', color: '#374151' },
    { name: '2^h, trajectories', color: '#1d4ed8' }, { name: '2^h_mem', color: '#60a5fa', dash: '1.4 0.8' },
  ]);
  // c: entropy per interface at C0
  const e = empirical(at(C0), C0), tp = topological(C0, true);
  const edges = reciprocalEdges(tp.regime).filter(([a, b]) => ![ID.EC, ID.MC].includes(a as never) && ![ID.EC, ID.MC].includes(b as never));
  const y0 = hp + 14, ch = 46, ml = 9, pw = W - ml - 1, ph = ch - 12;
  const vmax = Math.max(...edges.map(([a, b]) => Math.max(tp.contrib.get(edgeKey(a, b)) ?? 0, e.contrib.get(edgeKey(a, b)) ?? 0)));
  const yMax = Math.ceil(vmax * 20) / 20;
  const Y = (v: number) => y0 + ph - (v / yMax) * ph, bw = pw / edges.length;
  s += panel(0, y0 - 4.2, 'c') + rect(ml, y0, pw, ph, 'none', ' stroke="#333" stroke-width="0.2"');
  for (let v = 0; v <= yMax + 1e-9; v += 0.05) s += line(ml - 0.8, Y(v), ml, Y(v), '#333', 0.2) + T(ml - 1.3, Y(v) + 0.7, v.toFixed(2), 5.5, { anchor: 'end' });
  s += T(2.2, y0 + ph / 2, 'bits per transition', 6, { anchor: 'middle', rot: -90 });
  edges.forEach(([a, b], q) => {
    const x = ml + q * bw, vp = tp.contrib.get(edgeKey(a, b)) ?? 0, vf = e.contrib.get(edgeKey(a, b)) ?? 0;
    s += rect(x + bw * 0.12, Y(vp), bw * 0.36, y0 + ph - Y(vp), '#9ca3af') + rect(x + bw * 0.5, Y(vf), bw * 0.36, y0 + ph - Y(vf), '#1d4ed8');
    s += T(x + bw / 2 + 0.6, y0 + ph + 1.2, `${NAMES[a]}–${NAMES[b]}`, 5, { rot: 90 });
  });
  s += T(ml, y0 - 4.6, `entropy carried by each interface at C = ${C0.toFixed(4)}`, 6);
  s += rect(ml + 62, y0 - 6.6, 2.4, 2.4, '#9ca3af') + T(ml + 65.4, y0 - 4.6, `graph, Parry measure (sum ${tp.hBits.toFixed(2)} = h_top)`, 5.5);
  s += rect(ml + 118, y0 - 6.6, 2.4, 2.4, '#1d4ed8') + T(ml + 121.4, y0 - 4.6, `trajectories, flux measure (sum ${(e.hBits - e.hTerminal).toFixed(2)} = h − sinks)`, 5.5);
  writeFileSync(`${outDir}/entropy.svg`, svgDoc(W, y0 + ch + 2, s));

  const grp = (w: number[], ids: number[]) => ids.reduce((a, id) => a + w[ix(id)], 0);
  const Es = [ID.ET, ID.EB, ID.ER], Ms = [ID.ML, ID.MT1, ID.MT2, ID.MB1, ID.MB2, ID.MR], Xs = [ID.XL, ID.XT, ID.XB];
  const H = (r: number[]) => r.reduce((a, p) => a + (p > 0 ? -p * Math.log2(p) : 0), 0);
  let rowsOnly = 0, wOnly = 0; ORDER.forEach((_, i) => { rowsOnly += tp.pi[i] * H([...e.P[i], e.Pout[i]]); wOnly += e.w[i] * H(tp.P[i]); });
  // R_OUT-independent counterpart: rows of the Earth-side and lunar regions with their weights renormalized
  const EM = [...Es, ...Ms].map(ix), wEM = EM.reduce((a, i) => a + e.w[i], 0);
  const hEM = EM.reduce((a, i) => a + (e.w[i] / wEM) * H([...e.P[i], e.Pout[i]]), 0);
  say(`\nC = ${C0}: h ${e.hBits.toFixed(3)} (2^h ${e.branches.toFixed(2)}), h_mem ${e.hMemBits.toFixed(3)}, h_top sinks ${tp.hBits.toFixed(3)} (lambda ${tp.lambda.toFixed(2)}), h terminal ${e.hTerminal.toFixed(3)}, h_out ${e.hOut.toFixed(3)}`);
  say(`weights Earth/Moon/exterior: flux ${(100 * grp(e.w, Es)).toFixed(1)} / ${(100 * grp(e.w, Ms)).toFixed(1)} / ${(100 * grp(e.w, Xs)).toFixed(1)} %, Parry ${(100 * grp(tp.pi, Es)).toFixed(1)} / ${(100 * grp(tp.pi, Ms)).toFixed(1)} / ${(100 * grp(tp.pi, Xs)).toFixed(1)} %`);
  say(`Parry weights with trajectory rows ${rowsOnly.toFixed(3)} bits; flux weights with Parry rows ${wOnly.toFixed(3)} bits`);
  say(`R_OUT-independent: h over Earth-side and lunar rows (weights renormalized) ${hEM.toFixed(3)} bits`);
  say('interfaces (flux): ' + [...e.contrib].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => { const [a, b] = k.split('-').map(Number); return `${NAMES[a]}–${NAMES[b]} ${v.toFixed(3)}`; }).join(', '));
  say('interfaces (Parry): ' + [...tp.contrib].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => { const [a, b] = k.split('-').map(Number); return `${NAMES[a]}–${NAMES[b]} ${v.toFixed(3)}`; }).join(', '));
  for (const c of [3.18, 3.0]) { const q = all.find((x) => Math.abs(x.C - c) < 1e-9); if (q) say(`C = ${c}: h_top sinks ${topological(c, true).hBits.toFixed(3)}, h ${q.hBits.toFixed(3)}, h_mem ${q.hMemBits.toFixed(3)}`); }
}
writeFileSync(`${outDir}/numbers.txt`, num.join('\n') + '\n');
console.log(num.join('\n'));
