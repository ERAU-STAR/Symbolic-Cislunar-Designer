// Flux-weighted (Liouville) measure on graph-edge sections and one-step symbolic transition counts (CR3BP).
// Shared by the Lab screen (browser) and the paper scripts (paper/*.ts, Node).
//
// Measure. At fixed Jacobi constant C the flow induces an invariant measure on a transverse section:
//   planar:   d mu = v cos(alpha) ds dalpha                (alpha: velocity angle from the boundary normal)
//   spatial:  d mu = v^2 cos(theta) dA dOmega,  dA = ds dz  (theta: velocity angle from the normal, Omega: direction)
// with v = sqrt(2U - C). The boundaries are vertical cylinders over the planar partition curves, so the region
// symbols stay those of the (x, y) projection. Integrated over a section, mu is the flux (per unit time) crossing the
// boundary from the source into the target region. Sampling follows mu exactly, so every sample has weight 1:
//   planar:  s ~ v |dr/ds|,          alpha ~ cos(alpha)/2
//   spatial: (s, z) ~ v^2 |dr/ds|,   direction cosine-weighted on the hemisphere around the normal
//
// Transitions. Forward propagation from a sample until the next new region gives the next symbol k (a region, an
// impact E_C / M_C, leaving the interaction region (OUT), or STAY at the horizon); backward propagation until the
// previous new region gives h. The library keeps the COUNTS of every run (see the library section): runs add up, and
// merging is idempotent.
//
// Closed interaction region (since v2.1). The exterior regions are unbounded, so their flux has no natural limit.
// The region is closed at the circle r = R_OUT about the barycenter (in the x-y plane), by default the Hill radius of
// the Earth-Moon system with respect to the Sun, R_HILL = 3.909 (1.50 million km),
// used rounded to 3.91, where the solar tide equals the Earth's
// attraction and the CR3BP ceases to apply: a trajectory that leaves it ends with OUT, like an impact. Every place where trajectories
// leave is also a place where they come in, with the same flux, so the inputs are sampled as edges too:
//   OUT -> X_*            from the circle r = R_OUT inward,
//   E_C -> E_T, E_B, E_R  from the Earth's surface (launches), M_C -> M_T1, M_T2, M_B1, M_B2 from the Moon's.
// Section pieces are clipped to r <= R_OUT, and the Earth-L4 / L5 rays start at the Earth's surface. With all inputs
// present, the flux into each region equals the flux out of it, so the weights w_i are the true arrival shares
// (checked by fluxBalance). The body inputs are planar (in the spatial mode the bodies are not cylinders for the
// dynamics, so they are not sampled there).
import { propagate } from './cr3bp';
import { edgePieces, sectionStateOn, SHAPES, type Piece, type Shape } from './boundary';
import { graphAt, NAMES, ID, ID_OUT } from './symbols';
import { regimeIndex, twoU, X_EARTH, X_MOON, R_EARTH, R_MOON, LSTAR_KM } from './constants';
import { GM_EM, GM_S } from './models';
import { classify } from './partition';

export const STAY = 0; // next-symbol code: no new region before the horizon
export const NONE = 0; // previous-symbol code: no earlier region within the horizon
export const OUT = ID_OUT; // next / previous symbol: beyond R_OUT (left, or came from outside the interaction region)
/** astronomical unit [km] (IAU 2012), the Earth-Moon barycenter's mean distance from the Sun */
export const AU_KM = 149597870.7;
/** Hill radius of the Earth-Moon system with respect to the Sun, a (G(M_E + M_M) / (3 G M_S))^(1/3) in Earth-Moon
 *  distances (LSTAR_KM, the unit of the partition): 1 502 669 km = 3.90914 */
export const R_HILL = (AU_KM * Math.cbrt(GM_EM / (3 * GM_S))) / LSTAR_KM;
/** default radius of the closed interaction region: the Hill radius rounded to two decimals, 3.91 (the v2.3 library
 *  was computed with it; 3.91 / R_HILL - 1 = 0.02 %); set per library / run with setROut (sensitivity studies).
 *  Libraries before v2.3 used 2.5. */
export const R_OUT_DEFAULT = Math.round(R_HILL * 100) / 100;
/** R_OUT for texts: the default as "r_H = 3.91", other values as they are */
export const rOutText = () => (R_OUT === R_OUT_DEFAULT ? `r_H = ${R_OUT_DEFAULT}` : String(R_OUT));
export let R_OUT = R_OUT_DEFAULT;
/** change R_OUT (all later samplers, propagations and libraries use it) */
export function setROut(r: number) {
  if (!(r > 1.2 && r < 10)) throw new Error(`R_OUT = ${r} is out of range (1.2 .. 10)`);
  R_OUT = r; INPUT_SHAPES[ID_OUT] = outCircle();
}
/** source symbols of the input edges (they are not regions the sections lie between) */
export const isInput = (src: number) => src === OUT || src === ID.EC || src === ID.MC;
/** display name of a source / previous symbol: the escape code is X* (came in from beyond R_OUT), E_C / M_C are
 *  the body surfaces */
export const symName = (k: number) => (k === OUT ? 'X*' : k === STAY ? 'stay' : NAMES[k] ?? String(k));
/** display name of an outcome after region `cur`. A star marks the end of the trajectory in that region: impacts
 *  E_C*, M_C*, and escapes beyond R_OUT from the exterior region it is in, X_L*, X_T*, X_B* (X* without a region) */
export const outcomeName = (k: number, cur?: number) =>
  k === OUT ? (cur && NAMES[cur]?.startsWith('X_') ? `${NAMES[cur]}*` : 'X*') : k === ID.EC || k === ID.MC ? `${NAMES[k]}*` : symName(k);
export type Mode = 'planar' | 'spatial';
export const TU_DAYS = 2360592 / (2 * Math.PI) / 86400;

// ---------------------------------------------------------------- random numbers (seedable, same in Node and browser)
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- flux-weighted sampler on one directed edge
export interface Sample { piece: Piece; s: number; psi2: number; z: number; psi3: number }
export interface EdgeSampler {
  src: number; tgt: number; C: number; mode: Mode;
  pieces: Piece[];
  flux: number; // total flux through the edge section [ndim]
  zMax: number; // spatial: |z| range sampled
  sample(u: () => number): Sample | null;
}

const D2R = Math.PI / 180;

/** |dr/ds| of a boundary parametrization (numerical; deg-parametrized curves give per-degree lengths) */
function speedOf(pc: Piece, s: number) {
  const h = pc.shape.step * 0.5;
  const [x1, y1] = pc.shape.pt(s - h), [x2, y2] = pc.shape.pt(s + h);
  return Math.hypot(x2 - x1, y2 - y1) / (2 * h);
}

/** height where the zero-velocity surface closes above (x, y): 2U(x, y, z*) = C (0 if forbidden at z = 0) */
function zTop(x: number, y: number, C: number) {
  if (twoU(x, y, 0) <= C) return 0;
  let a = 0, b = 0.05;
  while (twoU(x, y, b) > C && b < 4) b *= 2;
  for (let i = 0; i < 50; i++) { const m = 0.5 * (a + b); if (twoU(x, y, m) > C) a = m; else b = m; }
  return a;
}

// ---------------------------------------------------------------- input boundaries (circle R_OUT, body surfaces)
const circleShape = (id: string, label: string, cx: number, r: number): Shape => ({
  id, label, unit: 'deg', s0: 0, s1: 360, step: 0.05, periodic: true,
  pt: (s) => [cx + r * Math.cos(s * D2R), r * Math.sin(s * D2R)],
  nrm: (s) => [Math.cos(s * D2R), Math.sin(s * D2R)], // outward
});
const outCircle = () => circleShape('r=R_out', `ψ₁ on the circle r = ${rOutText()} [deg]`, 0, R_OUT);
export const INPUT_SHAPES: Record<number, Shape> = {
  [ID_OUT]: outCircle(),
  [ID.EC]: circleShape('Earth surface', 'ψ₁ on the Earth surface [deg]', X_EARTH, R_EARTH),
  [ID.MC]: circleShape('Moon surface', 'ψ₁ on the Moon surface [deg]', X_MOON, R_MOON),
};
/** pieces of an input boundary that enter `tgt` (OUT: inward from the circle; bodies: outward from the surface) */
export function inputPieces(src: number, tgt: number, C: number): Piece[] {
  const sh = INPUT_SHAPES[src]; if (!sh) return [];
  const sign: 1 | -1 = src === OUT ? -1 : 1, d = 1e-6, n = Math.round((sh.s1 - sh.s0) / sh.step), out: Piece[] = [];
  let start: number | null = null;
  const flush = (end: number) => { if (start !== null && end - start > sh.step * 2) out.push({ shape: sh, s0: start, s1: end, sign }); start = null; };
  for (let k = 0; k <= n; k++) {
    const s = sh.s0 + k * sh.step, [x, y] = sh.pt(s), [nx, ny] = sh.nrm(s);
    const on = k < n && twoU(x, y) > C && classify(x + sign * d * nx, y + sign * d * ny, C) === tgt;
    if (!on) flush(s - sh.step); else if (start === null) start = s;
  }
  flush(sh.s1);
  const first = out.find((p) => p.s0 <= sh.s0 + 1e-9), last = out.find((p) => p.s1 >= sh.s1 - 2 * sh.step);
  if (first && last && first !== last) { first.s0 = last.s0 - 360; out.splice(out.indexOf(last), 1); }
  return out;
}

/** distance of a point from the nearer body surface (negative inside) */
const bodyDist = (x: number, y: number) => Math.min(Math.hypot(x - X_EARTH, y) - R_EARTH, Math.hypot(x - X_MOON, y) - R_MOON);
/** does the point s of piece p belong to the src -> tgt section (accessible, the two sides classified src and tgt)? */
function onSection(p: Piece, s: number, src: number, tgt: number, C: number, d = 1e-6) {
  const [x, y] = p.shape.pt(s), [nx, ny] = p.shape.nrm(s), g = p.sign;
  if (!(twoU(x, y) > C)) return false;
  return classify(x + g * d * nx, y + g * d * ny, C) === tgt && (isInput(src) ? bodyDist(x, y) >= -1e-12 || src === OUT : classify(x - g * d * nx, y - g * d * ny, C) === src);
}
/** move both ends of a piece to where the section really ends (the scans stop on a grid of `step`; for a narrow
 *  opening next to a zero-velocity curve, or a short arc, the missing end can be a noticeable share of its flux) */
function refineEnds(p: Piece, src: number, tgt: number, C: number): Piece {
  const q = { ...p }, st = p.shape.step;
  for (const end of ['s0', 's1'] as const) {
    const dir = end === 's0' ? -1 : 1;
    let a = q[end], b = a + dir * st; // a on the section, b (one step out) not, unless the scan stopped elsewhere
    if (!onSection(q, a, src, tgt, C) || onSection(q, b, src, tgt, C)) continue;
    for (let k = 0; k < 50; k++) { const m = 0.5 * (a + b); if (onSection(q, m, src, tgt, C)) a = m; else b = m; }
    q[end] = a;
  }
  return q;
}
/** a piece cut at the circle r = R_OUT (exactly), or null if it lies outside */
function clipOut(p: Piece): Piece | null {
  const r = (s: number) => Math.hypot(...p.shape.pt(s)) - R_OUT;
  const in0 = r(p.s0) <= 0, in1 = r(p.s1) <= 0;
  if (in0 && in1) return p;
  if (!in0 && !in1) { const m = r(0.5 * (p.s0 + p.s1)) <= 0; if (!m) return null; }
  const cut = (a: number, b: number) => { for (let k = 0; k < 60; k++) { const m = 0.5 * (a + b); if (r(m) <= 0) a = m; else b = m; } return a; };
  const q = { ...p };
  if (!in0) { const mid = 0.5 * (p.s0 + p.s1); q.s0 = cut(r(mid) <= 0 ? mid : p.s1, p.s0); }
  if (!in1) { const mid = 0.5 * (p.s0 + p.s1); q.s1 = cut(r(mid) <= 0 ? mid : p.s0, p.s1); }
  return q.s1 > q.s0 ? q : null;
}
/** the edge's boundary pieces out to R_OUT: the lines x = 0 and y = 0 (the only boundaries of the exterior regions
 *  far out) end at |s| = 2.5 in the partition's shapes, so they are scanned a little beyond R_OUT and clipOut cuts
 *  them exactly at R_OUT (the scan alone stops one step short) */
const longLines = new Map<number, Shape[]>();
function sectionPieces(src: number, tgt: number, C: number): Piece[] {
  const ids = ['x=0', 'y=0'], L = R_OUT + 0.01;
  if (!longLines.has(R_OUT)) longLines.set(R_OUT, SHAPES.filter((q) => ids.includes(q.id)).map((q) => ({ ...q, s0: -L, s1: L })));
  return [...SHAPES.filter((q) => !ids.includes(q.id)).flatMap((q) => edgePieces(src, tgt, C, q)), ...longLines.get(R_OUT)!.flatMap((q) => edgePieces(src, tgt, C, q))];
}
/** the section pieces the flux statistics use: inputs (ends refined), or the edge's pieces with the ends refined, cut
 *  at R_OUT, every end that stops short of a body moved onto its surface (the scan step of edgePieces, 0.001, is a
 *  fifth of the Moon's radius), and the Earth rays from the surface: the strip next to a body has the highest speeds
 *  and the most impacts */
export function fluxPieces(src: number, tgt: number, C: number): Piece[] {
  if (isInput(src)) return inputPieces(src, tgt, C).map((p) => refineEnds(p, src, tgt, C));
  const out: Piece[] = [];
  for (const p0 of sectionPieces(src, tgt, C)) {
    let p = refineEnds(p0.shape.id.startsWith('ray') && p0.s0 <= p0.shape.s0 + p0.shape.step ? { ...p0, s0: R_EARTH } : p0, src, tgt, C);
    const reach = 3 * p.shape.step * (speedOf(p, p.s0) || 1);
    for (const end of ['s0', 's1'] as const) {
      const s = p[end], dir = end === 's0' ? -1 : 1, [x, y] = p.shape.pt(s), d = bodyDist(x, y);
      if (!(d > 0 && d < reach)) continue;
      // bisection along the curve to the surface
      let a = s, b = s + dir * 3 * p.shape.step;
      if (bodyDist(...p.shape.pt(b)) > 0) continue;
      for (let i = 0; i < 60; i++) { const m = 0.5 * (a + b); if (bodyDist(...p.shape.pt(m)) > 0) a = m; else b = m; }
      p = { ...p, [end]: a };
    }
    const c = clipOut(p);
    if (c) out.push(c);
  }
  return out;
}
const insideOut = (x: number, y: number) => Math.hypot(x, y) <= R_OUT;

export function edgeSampler(src: number, tgt: number, C: number, mode: Mode = 'planar', zMaxUser = 0, nTab = 400): EdgeSampler {
  const pieces = mode === 'spatial' && (src === ID.EC || src === ID.MC) ? [] : fluxPieces(src, tgt, C);
  // cells over s (and z): density g, cumulative table
  const cells: { ip: number; s: number; ds: number; z: number; dz: number }[] = [];
  const cum: number[] = [];
  let tot = 0, zMax = 0;
  const NZ = 40;
  if (mode === 'spatial') {
    for (const pc of pieces) for (let s = pc.s0; s <= pc.s1; s += (pc.s1 - pc.s0) / 50) { const [x, y] = pc.shape.pt(s); if (src === OUT || insideOut(x, y)) zMax = Math.max(zMax, zTop(x, y, C)); }
    if (zMaxUser > 0) zMax = Math.min(zMax, zMaxUser);
  }
  pieces.forEach((pc, ip) => {
    const n = Math.max(20, Math.round(nTab * (pc.s1 - pc.s0) / (pc.shape.s1 - pc.shape.s0)));
    const base = (pc.s1 - pc.s0) / n;
    // cells: uniform, but at most a quarter of the distance to the nearer body surface long, so that the speed
    // (which grows towards a body) is resolved where impacts are likely; samples are uniform within a cell
    for (let a = pc.s0; a < pc.s1 - 1e-12;) {
      const [xa, ya] = pc.shape.pt(a), spa = speedOf(pc, a) || 1;
      const dB = Math.min(Math.hypot(xa - X_EARTH, ya) - R_EARTH, Math.hypot(xa - X_MOON, ya) - R_MOON);
      const ds = Math.min(base, pc.s1 - a, Math.max(0.25 * dB, 0.02 * R_MOON) / spa);
      const s = a + 0.5 * ds; a += ds;
      const [x0, y0] = pc.shape.pt(s), sp = speedOf(pc, s);
      if (src !== OUT && !insideOut(x0, y0)) continue; // beyond R_OUT: not part of the closed region
      if (mode === 'planar') {
        const v2 = twoU(x0, y0) - C;
        tot += v2 > 0 ? Math.sqrt(v2) * sp * ds : 0;
        cells.push({ ip, s, ds, z: 0, dz: 0 }); cum.push(tot);
      } else {
        const dz = (2 * zMax) / NZ;
        for (let k = 0; k < NZ; k++) {
          const z = -zMax + (k + 0.5) * dz, v2 = twoU(x0, y0, z) - C;
          tot += v2 > 0 ? v2 * sp * ds * dz : 0;
          cells.push({ ip, s, ds, z, dz }); cum.push(tot);
        }
      }
    }
  });
  // integral of cos over the half circle = 2; over the hemisphere (solid angle) = pi
  const flux = mode === 'planar' ? 2 * tot : Math.PI * tot;
  return {
    src, tgt, C, mode, pieces, flux, zMax,
    sample(u) {
      if (!(tot > 0)) return null;
      for (let tries = 0; tries < 40; tries++) {
        const r = u() * tot;
        let lo = 0, hi = cum.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
        const c = cells[lo], pc = pieces[c.ip];
        const s = c.s + (u() - 0.5) * c.ds, z = mode === 'planar' ? 0 : c.z + (u() - 0.5) * c.dz;
        const [nx0, ny0] = pc.shape.nrm(s), nx = pc.sign * nx0, ny = pc.sign * ny0; // normal into the target
        let psi2: number, psi3 = 0;
        if (mode === 'planar') {
          psi2 = (Math.atan2(ny, nx) + Math.asin(2 * u() - 1)) / D2R;
        } else {
          // cosine-weighted hemisphere: sin(theta) = sqrt(u1), azimuth phi uniform; frame (n, t, e_z)
          const st = Math.sqrt(u()), ct = Math.sqrt(1 - st * st), ph = 2 * Math.PI * u();
          const tx = -ny, ty = nx; // horizontal tangent
          const vx = ct * nx + st * Math.cos(ph) * tx, vy = ct * ny + st * Math.cos(ph) * ty, vz = st * Math.sin(ph);
          psi2 = Math.atan2(vy, vx) / D2R; psi3 = Math.asin(Math.max(-1, Math.min(1, vz))) / D2R;
        }
        const smp = { piece: pc, s, psi2, z, psi3 };
        if (stateOf(smp, C)) return smp;
      }
      return null;
    },
  };
}

export const stateOf = (m: Sample, C: number) => sectionStateOn(m.piece, m.s, m.psi2, C, { z: m.z, psi3: m.psi3, kappa: 1, vscale: 1 });

// ---------------------------------------------------------------- one-step counts on one edge
export interface EdgeStats {
  src: number; tgt: number; C: number; mode: Mode;
  flux: number;
  n: number; // usable samples
  bad: number; // samples whose second token was not tgt (numerical edge cases), excluded
  next: Record<number, number>; // k -> count  (k = region id, STAY = 0)
  prevNext: Record<string, number>; // "h,k" -> count  (h = region id, NONE = 0)
  tSum: number; tCnt: number; // time to the next symbol [TU], over samples that reached one
}

export interface StatsOpts { horizonTU: number; seed: number; chunk?: number; run?: number }

export function edgeStats(sm: EdgeSampler, N: number, o: StatsOpts): EdgeStats {
  const base = o.seed + 1000003 * (o.chunk ?? 0) + 7777777 * (o.run ?? 0) + (sm.mode === 'spatial' ? 99991 : 0);
  const u = rng(base ^ (sm.src * 7919 + sm.tgt * 104729 + Math.round(sm.C * 1e6)));
  const st: EdgeStats = { src: sm.src, tgt: sm.tgt, C: sm.C, mode: sm.mode, flux: sm.flux, n: 0, bad: 0, next: {}, prevNext: {}, tSum: 0, tCnt: 0 };
  // tokens from the section: [src, tgt, k] for an edge; [tgt, k] from outside (the start point beyond R_OUT is
  // classified as the exterior region it continues); [E_C | M_C, tgt, k] from a body surface
  const off = sm.src === OUT ? 1 : 0;
  for (let i = 0; i < N; i++) {
    const smp = sm.sample(u);
    if (!smp) { st.bad++; continue; }
    const x0 = stateOf(smp, sm.C)!;
    const f = propagate(x0, { tEnd: o.horizonTU, C: sm.C, rOut: R_OUT, bodyGuard: true, subRegions: true, stop: (t) => t.length >= 3 - off });
    let k: number = STAY, tk = NaN;
    if (sm.src === ID.EC || sm.src === ID.MC) {
      // from a body surface: the start point is inside the body and the first step can carry the state through a
      // thin corner of the target region (e.g. M_T1 next to x = x_Moon) without a sample in it; the sample is in
      // the target by construction, so the next symbol is the first one after the body that is not the target
      if (f.tokens[0] !== sm.src) { st.bad++; continue; }
      const q = f.tokens[1] === sm.tgt ? 2 : 1;
      if (f.tokens.length > q) { k = f.tokens[q]; tk = f.times[q]; }
      else if (f.status === 1 || f.status === 2 || f.status === 5) { k = f.status === 1 ? ID.MC : f.status === 2 ? ID.EC : OUT; tk = f.tEnd; }
    } else {
      if (f.tokens.length < 2 - off || f.tokens[1 - off] !== sm.tgt || (!off && f.tokens[0] !== sm.src)) { st.bad++; continue; }
      const kk = 2 - off; // impacts arrive as E_C / M_C, escapes as OUT
      if (f.tokens.length > kk) { k = f.tokens[kk]; tk = f.times[kk]; }
    }
    if (k !== STAY) { st.tSum += tk; st.tCnt++; }
    let h = sm.src;
    if (!isInput(sm.src)) {
      const b = propagate(x0, { tEnd: o.horizonTU, C: sm.C, dir: -1, rOut: R_OUT, bodyGuard: true, subRegions: true, stop: (t) => t.length >= 2 }); // [src, h]
      h = b.tokens.length >= 2 ? b.tokens[1] : NONE;
    }
    st.n++;
    st.next[k] = (st.next[k] ?? 0) + 1;
    const key = `${h},${k}`;
    st.prevNext[key] = (st.prevNext[key] ?? 0) + 1;
  }
  return st;
}

export const CHUNK = 250; // samples per chunk (the Lab yields to the browser between chunks)

/** add the counts of b into a (same edge, C and mode) */
export function mergeStats<T extends { n: number; next: Record<number, number>; prevNext: Record<string, number>; tSum: number; tCnt: number }>(a: T, b: { n: number; next: Record<number, number>; prevNext: Record<string, number>; tSum: number; tCnt: number; bad?: number }): T {
  a.n += b.n;
  if ('bad' in a && b.bad) (a as unknown as EdgeStats).bad += b.bad;
  for (const [k, c] of Object.entries(b.next)) a.next[+k] = (a.next[+k] ?? 0) + c;
  for (const [k, c] of Object.entries(b.prevNext)) a.prevNext[k] = (a.prevNext[k] ?? 0) + c;
  a.tSum += b.tSum; a.tCnt += b.tCnt;
  return a;
}

/** N samples of run `run` in chunks of CHUNK (identical numbers in the CLI and the Lab) */
export function edgeStatsChunked(sm: EdgeSampler, N: number, o: StatsOpts): EdgeStats {
  let acc: EdgeStats | null = null;
  for (let c = 0, done = 0; done < N; c++, done += CHUNK) {
    const st = edgeStats(sm, Math.min(CHUNK, N - done), { ...o, chunk: c });
    acc = acc ? mergeStats(acc, st) : st;
  }
  return acc!;
}

// ---------------------------------------------------------------- library (runs with ids; merging is idempotent)
// Every computation of an edge is a RUN with a unique id; its samples come from a seed derived from that id, so runs
// from different people or computers are independent. The library keeps the counts of every run; an entry's totals are
// the sums over its runs. Merging two libraries takes the union of runs by id (the same id is counted once, keeping
// the larger sample count: a longer run with the same id contains the shorter one), so a library can be merged with
// a copy of itself, or with the shipped file it started from, without double counting.
export interface Run { id: string; n: number; next: Record<number, number>; prevNext: Record<string, number>; tSum: number; tCnt: number }
export interface LibEntry {
  mode: Mode; C: number; src: number; tgt: number; flux: number;
  runs: Run[];
  // totals over the runs (derived, not stored in files). Samples that entered no new region before the
  // propagation limit ("stay") are counted in `unresolved` and left out of n, next and prevNext.
  n: number; next: Record<number, number>; prevNext: Record<string, number>; tSum: number; tCnt: number; unresolved: number;
}
// Format 4 (v2.1): the interaction region is closed at R_OUT (escape outcome OUT, input edges). Files of formats 1–3
// were computed with the open exterior and cannot be mixed with it, so they are refused.
export interface ProbLibrary { version: 4; model: 'cr3bp'; rOut: number; horizonTU: number; entries: LibEntry[] }

/** horizonTU: the largest propagation limit used (informational; samples that hit their limit are left out) */
export const emptyLibrary = (horizonTU: number): ProbLibrary => ({ version: 4, model: 'cr3bp', rOut: R_OUT, horizonTU, entries: [] });
const keyOf = (e: { mode: Mode; C: number; src: number; tgt: number }) => `${e.mode}|${e.C.toFixed(6)}|${e.src}|${e.tgt}`;
export const entryKey = keyOf;

/** a new run id (random, 8 hex digits) */
export function newRunId(): string {
  let v = 0;
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); v = a[0]; } catch { v = Math.floor(Math.random() * 2 ** 32); }
  return 'x' + v.toString(16).padStart(8, '0');
}

/** seed and run index of a run id: "s<seed>r<run>" (legacy / reproducible) or "x<hex>" (random) */
export function runSeed(id: string): { seed: number; run: number } {
  const m = /^s(\d+)r(\d+)$/.exec(id);
  if (m) return { seed: +m[1], run: +m[2] };
  const h = /^x([0-9a-f]{1,8})$/.exec(id);
  if (h) return { seed: parseInt(h[1], 16), run: 0 };
  let x = 2166136261; for (let i = 0; i < id.length; i++) { x ^= id.charCodeAt(i); x = Math.imul(x, 16777619); }
  return { seed: x >>> 0, run: 0 };
}

function hydrate(e: LibEntry): LibEntry {
  e.n = 0; e.next = {}; e.prevNext = {}; e.tSum = 0; e.tCnt = 0;
  for (const r of e.runs) mergeStats(e, r);
  e.unresolved = e.next[STAY] ?? 0;
  if (e.unresolved) { e.n -= e.unresolved; delete e.next[STAY]; }
  for (const k of Object.keys(e.prevNext)) if (k.endsWith(',0')) delete e.prevNext[k];
  return e;
}

/** a Jacobi constant as text: as many decimals as it has (at least 3, at most 6) */
export function fmtC(c: number): string {
  let t = c.toFixed(6).replace(/0+$/, '');
  const d = t.length - t.indexOf('.') - 1;
  if (d < 3) t = c.toFixed(3);
  return t;
}

// key -> entry index, rebuilt when the entries array changes (libraries hold ~10^4 entries)
const IDX = new WeakMap<LibEntry[], Map<string, LibEntry>>();
function index(lib: ProbLibrary) {
  let m = IDX.get(lib.entries);
  if (!m || m.size !== lib.entries.length) { m = new Map(lib.entries.map((e) => [keyOf(e), e])); IDX.set(lib.entries, m); }
  return m;
}

export function findEntry(lib: ProbLibrary, mode: Mode, C: number, src: number, tgt: number) {
  return index(lib).get(keyOf({ mode, C, src, tgt }));
}

/** run id for the next run of an edge: the reproducible default "s1r0" if the edge has no run yet, else `fresh` */
export function nextRunId(lib: ProbLibrary, mode: Mode, C: number, src: number, tgt: number, fresh: string) {
  return findEntry(lib, mode, C, src, tgt)?.runs.length ? fresh : 's1r0';
}

function putRun(lib: ProbLibrary, head: { mode: Mode; C: number; src: number; tgt: number; flux: number }, r: Run) {
  const idx = index(lib), k = keyOf(head);
  let e = idx.get(k);
  if (!e) {
    e = { mode: head.mode, C: head.C, src: head.src, tgt: head.tgt, flux: head.flux, runs: [], n: 0, next: {}, prevNext: {}, tSum: 0, tCnt: 0, unresolved: 0 };
    idx.set(k, e); lib.entries.push(e); // index first, so its size matches the entries again
  }
  const old = e.runs.findIndex((q) => q.id === r.id);
  const copy: Run = { id: r.id, n: r.n, next: { ...r.next }, prevNext: { ...r.prevNext }, tSum: r.tSum, tCnt: r.tCnt };
  if (old < 0) e.runs.push(copy); else if (r.n > e.runs[old].n) e.runs[old] = copy; else return;
  e.flux = head.flux;
  hydrate(e);
}

/** add a computed run to the library */
export function addRun(lib: ProbLibrary, st: EdgeStats, id: string) {
  putRun(lib, st, { id, n: st.n, next: st.next, prevNext: st.prevNext, tSum: st.tSum, tCnt: st.tCnt });
}

/** union of two libraries by run id (idempotent) */
export function mergeLibraries(a: ProbLibrary, b: ProbLibrary): ProbLibrary {
  if (a.rOut !== b.rOut && a.entries.length && b.entries.length) throw new Error(`cannot merge libraries with different R_OUT (${a.rOut} and ${b.rOut})`);
  const out = { ...emptyLibrary(Math.max(a.horizonTU, b.horizonTU)), rOut: a.entries.length ? a.rOut : b.rOut };
  for (const lib of [a, b]) for (const e of lib.entries) for (const r of e.runs) putRun(out, e, r);
  return out;
}

/** runs of `lib` that are not in `base` (to share only what was computed locally) */
export function libraryDelta(lib: ProbLibrary, base: ProbLibrary | null): ProbLibrary {
  const have = new Set<string>();
  if (base) for (const e of base.entries) for (const r of e.runs) have.add(`${keyOf(e)}#${r.id}#${r.n}`);
  const out = { ...emptyLibrary(lib.horizonTU), rOut: lib.rOut };
  for (const e of lib.entries) for (const r of e.runs) if (!have.has(`${keyOf(e)}#${r.id}#${r.n}`)) putRun(out, e, r);
  return out;
}

/** file form: runs only (totals are recomputed on reading) */
export function serializeLibrary(lib: ProbLibrary): string {
  return JSON.stringify({ version: 4, model: 'cr3bp', rOut: lib.rOut, horizonTU: lib.horizonTU, entries: lib.entries.map((e) => ({ mode: e.mode, C: e.C, src: e.src, tgt: e.tgt, flux: e.flux, runs: e.runs })) });
}

/** read a library file (format 4); older formats (open exterior region) are refused */
export function parseLibrary(j: unknown): ProbLibrary {
  const o = j as { version?: number; rOut?: number; horizonTU?: number; entries?: unknown[] };
  if (!o || !Array.isArray(o.entries)) throw new Error('not an edge-probability file');
  if (o.version !== 4) throw new Error(`format ${o.version ?? 1} was computed before v2.1 with the open exterior region (no R_OUT); recompute it`);
  if (!(typeof o.rOut === 'number' && o.rOut > 0)) throw new Error('no R_OUT in the file');
  const lib = { ...emptyLibrary(o.horizonTU ?? 500), rOut: o.rOut };
  for (const e of o.entries as { mode: Mode; C: number; src: number; tgt: number; flux: number; runs: Run[] }[]) for (const r of e.runs) putRun(lib, e, r);
  return lib;
}

/** samples and runs in a library (for the Lab's status line) */
export function libraryStats(lib: ProbLibrary | null, mode: Mode) {
  const es = (lib?.entries ?? []).filter((e) => e.mode === mode);
  const ns = es.map((e) => e.n), runs = new Set(es.flatMap((e) => e.runs.map((r) => r.id)));
  return { entries: es.length, Cs: new Set(es.map((e) => e.C)).size, minN: ns.length ? Math.min(...ns) : 0, maxN: ns.length ? Math.max(...ns) : 0, runIds: runs.size, samples: ns.reduce((a, b) => a + b, 0) };
}

/** C values present for a mode, descending */
export const libCs = (lib: ProbLibrary | null, mode: Mode) => [...new Set((lib?.entries ?? []).filter((e) => e.mode === mode).map((e) => e.C))].sort((a, b) => b - a);

// ---------------------------------------------------------------- Parry measure of the graph at C
export interface Parry { regime: number; lambda: number; entropy: number; v: Record<number, number>; P: (j: number, k: number) => number }

/** maximal-entropy Markov chain on the (undirected = reciprocal) graph G(regime(C)) with the terminal vertex X*: P(j->k) = A_jk v_k / (lambda v_j),
 *  computed per connected component; lambda and the topological entropy log(lambda) [nats] are those of the
 *  largest-lambda component. Power iteration on A + I (aperiodic). */
export function parryAt(C: number): Parry {
  const g0 = graphAt(regimeIndex(C));
  // v2.4: the terminal symbol X* (leaving / entering r = R_OUT) is a vertex with reciprocal edges to X_L, X_T, X_B
  // (E_C, M_C are already vertices: in planar motion they are the impacts / launches E_C*, M_C*)
  const adj = new Map<number, Set<number>>([...g0.adj].map(([k, v]) => [k, new Set(v)]));
  adj.set(OUT, new Set([ID.XL, ID.XT, ID.XB]));
  for (const x of [ID.XL, ID.XT, ID.XB]) adj.get(x)!.add(OUT);
  const g = { ...g0, active: new Set([...g0.active, OUT]), adj };
  const nodes = [...g.active];
  const comp = new Map<number, number>();
  let nc = 0;
  for (const i of nodes) {
    if (comp.has(i)) continue;
    const stack = [i]; comp.set(i, nc);
    while (stack.length) { const a = stack.pop()!; for (const b of g.adj.get(a)!) if (g.active.has(b) && !comp.has(b)) { comp.set(b, nc); stack.push(b); } }
    nc++;
  }
  const v = new Map<number, number>(), lam = new Map<number, number>();
  for (let c = 0; c < nc; c++) {
    const ns = nodes.filter((i) => comp.get(i) === c);
    let x = new Map<number, number>(ns.map((i) => [i, 1])), l = 0;
    for (let it = 0; it < 5000; it++) {
      const y = new Map<number, number>();
      let nrm = 0;
      for (const i of ns) { let s = x.get(i)!; for (const j of g.adj.get(i)!) s += x.get(j) ?? 0; y.set(i, s); nrm = Math.max(nrm, s); }
      let diff = 0;
      for (const i of ns) { const w = y.get(i)! / nrm; diff = Math.max(diff, Math.abs(w - x.get(i)!)); y.set(i, w); }
      x = y; l = nrm - 1;
      if (diff < 1e-15) break;
    }
    for (const i of ns) v.set(i, x.get(i)!);
    lam.set(c, l);
  }
  const P = (j: number, k: number) => (g.adj.get(j)?.has(k) && v.has(j) && v.has(k) ? v.get(k)! / (lam.get(comp.get(j)!)! * v.get(j)!) : 0);
  const lambda = Math.max(...lam.values());
  return { regime: g.regime, lambda, entropy: Math.log(lambda), v: Object.fromEntries(v), P };
}

// ---------------------------------------------------------------- tables
export interface EdgeRow {
  mode: Mode; C: number; src: string; tgt: string; flux: number; n: number; runs: number; next: string;
  count: number; P: number; ci95: number; Pparry: number; inGraph: boolean; tNextDays: number;
}

/** one row per next symbol of a library entry */
export function rowsOf(e: LibEntry, parry: Parry): EdgeRow[] {
  const g = graphAt(parry.regime);
  return Object.entries(e.next).sort((a, b) => b[1] - a[1]).map(([k, c]) => {
    const kk = +k, P = c / e.n;
    const terminal = kk === ID.EC || kk === ID.MC || kk === STAY || kk === OUT;
    return {
      mode: e.mode, C: e.C, src: symName(e.src), tgt: NAMES[e.tgt], flux: e.flux, n: e.n, runs: e.runs.length, next: outcomeName(kk, e.tgt), count: c, P,
      ci95: 1.96 * Math.sqrt(P * (1 - P) / e.n), Pparry: kk === STAY ? NaN : parry.P(e.tgt, kk),
      inGraph: terminal || !!g.adj.get(e.tgt)?.has(kk), tNextDays: e.tCnt ? (e.tSum / e.tCnt) * TU_DAYS : NaN,
    };
  });
}

const Hb = (counts: number[]) => { const n = counts.reduce((a, b) => a + b, 0); return n ? -counts.reduce((s, c) => (c ? s + (c / n) * Math.log2(c / n) : s), 0) : 0; };

/** per-edge entropies [bits]: H1 = H(K | edge), H2 = H(K | h, edge), KL(empirical || Parry) over graph targets */
export function entropies(e: LibEntry, parry: Parry) {
  const H1 = Hb(Object.values(e.next));
  const byH = new Map<string, number[]>();
  for (const [key, c] of Object.entries(e.prevNext)) { const h = key.split(',')[0]; (byH.get(h) ?? byH.set(h, []).get(h)!).push(c); }
  let H2 = 0;
  for (const cs of byH.values()) { const n = cs.reduce((a, b) => a + b, 0); H2 += (n / e.n) * Hb(cs); }
  if (!byH.size) H2 = NaN;
  let kl = 0;
  for (const [k, c] of Object.entries(e.next)) { const p = c / e.n, q = parry.P(e.tgt, +k); if (q > 0) kl += p * Math.log2(p / q); }
  return { H1, H2, memoryBits: H1 - H2, klParry: kl };
}

/** one summary row per edge */
export function summaryRow(e: LibEntry, parry: Parry) {
  const r = rowsOf(e, parry), h = entropies(e, parry);
  return {
    mode: e.mode, C: e.C, src: symName(e.src), tgt: NAMES[e.tgt], flux: e.flux, n: e.n, runs: e.runs.length,
    H1_bits: h.H1, H2_bits: h.H2, memory_bits: h.memoryBits, KL_parry_bits: h.klParry,
    P_back: isInput(e.src) ? 0 : r.find((x) => x.next === NAMES[e.src])?.P ?? 0, P_offgraph: r.filter((x) => !x.inGraph).reduce((s, x) => s + x.P, 0),
    tNext_days: e.tCnt ? (e.tSum / e.tCnt) * TU_DAYS : NaN,
  };
}

/** directed edges with an accessible section at C, then the input edges (OUT -> X_*, E_C / M_C -> neighbours) */
export function edgesAt(C: number, mode: Mode = 'planar'): [number, number][] {
  const g = graphAt(regimeIndex(C)), out: [number, number][] = [];
  for (const e of g.edges) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) {
    if (a === ID.EC || a === ID.MC || b === ID.EC || b === ID.MC) continue;
    if (edgePieces(a, b, C).length) out.push([a, b]);
  }
  const inputs: [number, number[]][] = [[OUT, [ID.XL, ID.XT, ID.XB]]];
  if (mode === 'planar') inputs.push([ID.EC, [ID.ET, ID.EB, ID.ER]], [ID.MC, [ID.MT1, ID.MT2, ID.MB1, ID.MB2]]);
  for (const [a, ts] of inputs) for (const b of ts) if (inputPieces(a, b, C).length) out.push([a, b]);
  return out;
}

/** Flux balance at one C (closed region): for every region j and outcome k, the flux carried from the entries of j
 *  to k, T(j->k) = sum_i F(i->j) P(k | i->j), against the flux measured on the boundary j -> k (for k = OUT / E_C /
 *  M_C: the input edge k -> j, whose flux is the same by symmetry of the measure). They agree when the weights are
 *  the true arrival shares; rel = T / F - 1. */
export function fluxBalance(list: LibEntry[]) {
  const T = new Map<string, number>(), Fgeo = new Map<string, number>(), Fin = new Map<number, number>();
  for (const e of list) {
    Fin.set(e.tgt, (Fin.get(e.tgt) ?? 0) + e.flux);
    if (isInput(e.src)) Fgeo.set(`${e.tgt},${e.src}`, (Fgeo.get(`${e.tgt},${e.src}`) ?? 0) + e.flux);
    else Fgeo.set(`${e.src},${e.tgt}`, (Fgeo.get(`${e.src},${e.tgt}`) ?? 0) + e.flux);
    for (const [k, c] of Object.entries(e.next)) { const key = `${e.tgt},${k}`; T.set(key, (T.get(key) ?? 0) + e.flux * c / e.n); }
  }
  const keys = [...new Set([...T.keys(), ...Fgeo.keys()])];
  const rows = keys.map((key) => {
    const [j, k] = key.split(',').map(Number), t = T.get(key) ?? 0, f = Fgeo.get(key) ?? 0;
    // binomial standard error of the transported flux from the samples of the entry edges of j (p from (c + 1) / (n + 2),
    // so that outcomes seen once or never still get an honest error)
    let v = 0;
    for (const e of list) if (e.tgt === j) { const p = ((e.next[k] ?? 0) + 1) / (e.n + 2); v += (e.flux ** 2) * p * (1 - p) / e.n; }
    return { from: NAMES[j], to: outcomeName(k, j), transported: t, boundary: f, rel: f > 0 ? t / f - 1 : NaN, sigma: f > 0 ? Math.sqrt(v) / f : NaN };
  }).sort((a, b) => b.boundary - a.boundary);
  const inSum = [...Fin.values()].reduce((a, b) => a + b, 0);
  return { rows, inflow: Object.fromEntries([...Fin].map(([j, f]) => [NAMES[j], f])), totalFlux: inSum };
}

/** rows -> CSV text (numbers to 6 significant digits) */
export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const f = (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? String(+v.toPrecision(6)) : '') : String(v));
  return [keys.join(','), ...rows.map((r) => keys.map((k) => f(r[k])).join(','))].join('\n') + '\n';
}

// ---------------------------------------------------------------- lookups for the graph overlay
/** entries at the C closest to C (within tol, same graph regime, same mode); null if none */
export function entriesNear(lib: ProbLibrary | null, C: number, mode: Mode = 'planar', tol = 0.01): { C: number; list: LibEntry[] } | null {
  if (!lib || !lib.entries.length) return null;
  const reg = regimeIndex(C);
  let best = NaN, bd = Infinity;
  for (const e of lib.entries) { if (e.mode !== mode) continue; const d = Math.abs(e.C - C); if (d < bd && regimeIndex(e.C) === reg) { bd = d; best = e.C; } }
  if (bd > tol) return null;
  return { C: best, list: lib.entries.filter((e) => e.mode === mode && e.C === best) };
}

/** P(next = k | arrived in j), flux-weighted over all entry edges i -> j */
export function vertexProbs(list: LibEntry[]): Map<number, Map<number, number>> {
  const out = new Map<number, Map<number, number>>(), F = new Map<number, number>();
  for (const e of list) {
    const m = out.get(e.tgt) ?? out.set(e.tgt, new Map()).get(e.tgt)!;
    for (const [k, c] of Object.entries(e.next)) m.set(+k, (m.get(+k) ?? 0) + e.flux * c / e.n);
    F.set(e.tgt, (F.get(e.tgt) ?? 0) + e.flux);
  }
  for (const [j, m] of out) for (const [k, v] of m) m.set(k, v / F.get(j)!);
  return out;
}

/** P(next = k | edge i -> j) */
export function edgeProbs(list: LibEntry[], i: number, j: number): Map<number, number> | null {
  const e = list.find((q) => q.src === i && q.tgt === j);
  return e ? new Map(Object.entries(e.next).map(([k, c]) => [+k, c / e.n])) : null;
}
