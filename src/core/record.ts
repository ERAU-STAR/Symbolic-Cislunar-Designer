// What a figure was made from: computed map results packed for a JSON file (so a saved figure opens without
// recomputing), and reference trajectories written out for an independent check (e.g. MATLAB / MEX).
import { propagate } from './cr3bp';
import { NAMES } from './symbols';
import { TSTAR_DAYS, LSTAR_KM, MU } from './constants';
import type { Dyn } from './models';
import type { Stored } from './mapEngine';

export const APP_VERSION = '2.1.2';

// ------------------------------------------------------------------ typed arrays <-> base64
const toB64 = (a: ArrayBufferView) => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (s: string) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
/** concatenate a list of typed arrays (lengths kept separately) */
function cat<T extends Int8Array | Float32Array>(xs: T[], C: { new (n: number): T }) {
  const len = Int32Array.from(xs.map((x) => x.length)), out = new C(len.reduce((a, b) => a + b, 0));
  let o = 0; for (const x of xs) { (out as Int8Array).set(x as Int8Array, o); o += x.length; }
  return { len: toB64(len), data: toB64(out) };
}
function split<T extends Int8Array | Float32Array>(p: { len: string; data: string }, C: { new (b: ArrayBuffer): T }): T[] {
  const len = new Int32Array(fromB64(p.len)), all = new C(fromB64(p.data)), out: T[] = []; let o = 0;
  for (const n of len) { out.push(all.slice(o, o + n) as T); o += n; }
  return out;
}
export interface PackedMap { level: number; src: string; idx: string; kind: string; status: string; tEnd: string; tok: { len: string; data: string }; tim: { len: string; data: string }; btok: { len: string; data: string }; bst: string }
export function encodeStored(s: Stored): PackedMap {
  return { level: s.level, src: toB64(s.src), idx: toB64(s.idx), kind: toB64(s.kind), status: toB64(s.status), tEnd: toB64(s.tEnd),
    tok: cat(s.tok, Int8Array), tim: cat(s.tim, Float32Array), btok: cat(s.btok, Int8Array), bst: toB64(s.bst) };
}
export function decodeStored(p: PackedMap): Stored {
  return { level: p.level, src: new Int32Array(fromB64(p.src)), idx: new Int32Array(fromB64(p.idx)), kind: new Uint8Array(fromB64(p.kind)), status: new Uint8Array(fromB64(p.status)),
    tEnd: new Float32Array(fromB64(p.tEnd)), tok: split(p.tok, Int8Array), tim: split(p.tim, Float32Array), btok: split(p.btok, Int8Array), bst: new Uint8Array(fromB64(p.bst)) };
}

// ------------------------------------------------------------------ reference trajectories
const STOP = ['horizon', 'Moon impact', 'Earth impact', 'stopped', 'Earth return', 'escape'];
export const REF_UNITS = {
  section_state: 'pulsating Earth-Moon rotating frame, barycentric: position in Earth-Moon distances, velocity d/d tau (tau = t / TSTAR)',
  model_initial_state: 'the model\'s own state vector at the epoch: CR3BP/ER3BP pulsating (ER3BP adds the true anomaly), HR4BP/QHR4BP Hill units (LH, 1/n) in the Sun-EMB rotating frame (+ Earth-Moon state), HFEM km and km/s geocentric J2000',
  samples: 't_days from the section; pulsating x, y, z [Earth-Moon distances]; inertial_km = Earth-centered, axes of the Earth-Moon plane at the epoch, Moon on +x at t = 0',
  constants: { length_km: LSTAR_KM, tstar_days: TSTAR_DAYS, mu: MU },
};
/** one trajectory written out for comparison: initial states, the word with entry times, how it ends, and samples */
export function refTrajectory(dyn: Dyn, s0: number[], C: number, tEndTU: number, retKm: number, label: string, at: Record<string, number | string>, nSamp = 300) {
  const one = (dir: 1 | -1) => {
    const r = propagate(s0, { tEnd: tEndTU, C, dyn, record: true, hMax: 0.01, dir, retKm });
    const n = r.t!.length, step = Math.max(1, Math.floor(n / nSamp)), ks: number[] = [];
    for (let k = 0; k < n; k += step) ks.push(k);
    if (ks[ks.length - 1] !== n - 1) ks.push(n - 1);
    return {
      word: r.tokens.map((i) => NAMES[i]), entry_days: r.times.map((t) => +(t * TSTAR_DAYS).toFixed(9)),
      end: STOP[r.status], end_days: +(r.tEnd * TSTAR_DAYS).toFixed(9), model_final_state: r.yEnd,
      samples: ks.map((k) => ({ t_days: +(r.t![k] * TSTAR_DAYS).toFixed(9), pulsating: r.P![k].map((v) => +v.toPrecision(12)), inertial_km: r.I![k].sc.map((v) => +(v * 384400).toFixed(4)) })),
      model_initial_state: r.Y0,
    };
  };
  const f = one(1), b = one(-1);
  return { label, ...at, C, section_state: s0, model_initial_state: f.model_initial_state, forward: { ...f, model_initial_state: undefined }, backward: { ...b, model_initial_state: undefined } };
}
