import { REGIME_THRESHOLDS, regimeIndex, C_L1, C_L2, C_L3 } from '../core/constants';
import { COLORS, NAMES, css, textOn } from '../core/symbols';

export const C_MIN = 0, C_MAX = 3.25;
// the track is non-linear: the upper 80 % covers 3.25 .. 2.95 (where the graph changes), the lower 20 % 2.95 .. 0
const C_KNEE = 2.95, F_KNEE = 0.8;
const fracOf = (c: number) => (c >= C_KNEE ? ((C_MAX - c) / (C_MAX - C_KNEE)) * F_KNEE : F_KNEE + ((C_KNEE - c) / (C_KNEE - C_MIN)) * (1 - F_KNEE));
const cOf = (f: number) => (f <= F_KNEE ? C_MAX - (f / F_KNEE) * (C_MAX - C_KNEE) : C_KNEE - ((f - F_KNEE) / (1 - F_KNEE)) * (C_KNEE - C_MIN));

/** symbol name with subscript, e.g. M_T1 -> M<sub>T1</sub> (also accepts coarse names / starred) */
export function Sym({ name }: { name: string }) {
  const star = name.endsWith('*');
  const [m, s] = name.replace('*', '').split('_');
  return (
    <span className="sym">
      {m}
      {s && <sub>{s}</sub>}
      {star && <sup>★</sup>}
    </span>
  );
}

export function Chip({ id, n, onClick }: { id: number; n?: number; onClick?: () => void }) {
  return (
    <span className="chip" style={{ background: css(COLORS[id]), color: textOn(COLORS[id]) }} onClick={onClick}>
      {n !== undefined && <b className="chip-n">{n}</b>}
      <Sym name={NAMES[id]} />
    </span>
  );
}

const TICK_NAMES = ['L1', 'L2', '', '', '', 'L3', '', ''];

/** vertical Jacobi-constant slider with the graph-regime thresholds of Table 1 */
export function CSlider({ C, onChange }: { C: number; onChange: (c: number) => void }) {
  const frac = fracOf; // top = high C
  const k = regimeIndex(C);
  return (
    <div className="cslider">
      <div className="cslider-head">
        <div className="clabel">C</div>
        <input type="number" step={0.0001} min={C_MIN} max={C_MAX} value={+C.toFixed(4)}
          onChange={(e) => { const v = +e.target.value; if (isFinite(v)) onChange(Math.min(C_MAX, Math.max(C_MIN, v))); }} />
        <div className="regime">G<sup>({k})</sup></div>
      </div>
      <div className="cslider-track">
        <input type="range" min={0} max={1000} value={Math.round(1000 * frac(C))}
          onChange={(e) => onChange(+cOf(+e.target.value / 1000).toFixed(4))}
          aria-label="Jacobi constant" />
        {REGIME_THRESHOLDS.map((t, q) => {
          // stagger labels of thresholds that sit almost on top of each other (3.0125 / C_L3)
          const close = q > 0 && frac(t) - frac(REGIME_THRESHOLDS[q - 1]) < 0.025;
          return (
            <div key={q} className="tick" style={{ top: `${100 * frac(t)}%` }}
              title={`G(${q + 2}) starts at C = ${t.toFixed(6)}`}
              onClick={() => onChange(t - 1e-6)}>
              <span style={close ? { top: 2 } : undefined}>{TICK_NAMES[q] ? `${TICK_NAMES[q]} ${t.toFixed(4)}` : t.toFixed(4)}</span>
            </div>
          );
        })}
        <div className="tick knee" style={{ top: `${100 * F_KNEE}%` }} title="below this line the scale is compressed (2.95 .. 0)"><span style={{ top: 3 }}>2.95 ▾ 0</span></div>
      </div>
    </div>
  );
}

export const CRIT = { C_L1, C_L2, C_L3 };

/** Earth-return radius [km]: off, LEO, GEO or a typed value. A trajectory that comes back inside it ends there (⊕). */
export const RETURN_PRESETS: [string, number][] = [['off', 0], ['LEO 6,578 km', 6578], ['GEO 42,164 km', 42164]];
export function ReturnSel({ km, setKm }: { km: number; setKm: (v: number) => void }) {
  const preset = RETURN_PRESETS.find(([, v]) => v === km);
  return (
    <label className="row small ret-sel" title="a trajectory that comes back inside this distance from the Earth (3D) ends there and is marked ⊕; the regions and words are unchanged">
      <span>Earth return</span>
      <select value={preset ? String(km) : 'custom'} onChange={(e) => { if (e.target.value !== 'custom') setKm(+e.target.value); else if (preset) setKm(km || 100000); }}>
        {RETURN_PRESETS.map(([l, v]) => <option key={v} value={String(v)}>{l}</option>)}
        <option value="custom">custom…</option>
      </select>
      {!preset && <><input type="number" min={6378} step={1000} value={km} style={{ width: 90 }} onChange={(e) => { const v = +e.target.value; if (v > 6378) setKm(v); }} /><span className="dim">km</span></>}
    </label>
  );
}

/** One colour setting shared by the symbolic map and the perturbation screen. */
export type ColourBy = 'match' | 'distinct' | 'ending';
export interface Colour { by: ColourBy; max: number; depth: number }
export const COLOUR0: Colour = { by: 'match', max: 15, depth: 0 };
export function ColourBar({ c, set, coarse, setCoarse }: { c: Colour; set: (c: Colour) => void; coarse: boolean; setCoarse: (b: boolean) => void }) {
  const cls = c.by !== 'match';
  return (
    <div className="colour-bar">
      <div className="row small">
        <span>Colour by</span>
        <div className="seg">
          <button className={c.by === 'match' ? 'on' : ''} onClick={() => set({ ...c, by: 'match' })} title="how many symbols of your word each point realises">your word</button>
          <button className={c.by === 'distinct' ? 'on' : ''} onClick={() => set({ ...c, by: 'distinct' })} title="every class its own, most different colour">class</button>
          <button className={c.by === 'ending' ? 'on' : ''} onClick={() => set({ ...c, by: 'ending' })} title="class, coloured by where it ends: E red, E_C* dark red, M grey / blue, X yellow, ⊕ green">class by ending</button>
        </div>
        <div className="seg" title="lunar alphabet: fine (M_T1, M_B1, …) or the paper's coarse M_1 / M_2">
          <button className={!coarse ? 'on' : ''} onClick={() => setCoarse(false)}>M<sub>T1</sub>/M<sub>B1</sub></button>
          <button className={coarse ? 'on' : ''} onClick={() => setCoarse(true)}>M<sub>1</sub>/M<sub>2</sub></button>
        </div>
      </div>
      {cls && (
        <div className="row small legend-opts">
          <label>colours for
            <select value={c.max} onChange={(e) => set({ ...c, max: +e.target.value })}>
              {[10, 15, 30, 60, 1000].map((v) => <option key={v} value={v}>{v === 1000 ? 'all' : v} classes</option>)}
            </select>
          </label>
          <label>group by
            <select value={c.depth} onChange={(e) => set({ ...c, depth: +e.target.value })}>
              {[0, 3, 4, 5, 6, 8, 10].map((v) => <option key={v} value={v}>{v ? `first ${v} symbols` : 'whole word'}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
