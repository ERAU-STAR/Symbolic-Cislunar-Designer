// KPLO check: propagate the reference entry state (crossing X_B . M_R on 2022-11-28) in HFEM and report the closest
// approaches to the Moon, next to the perilunes of the reference trajectory itself.
import { propagate } from '../src/core/cr3bp';
import { sectionStateOn } from '../src/core/boundary';
import { sectionOpts } from '../src/core/icmap';
import { NAMES } from '../src/core/symbols';
import { MU, TSTAR_DAYS } from '../src/core/constants';
import { buildModel, ephemRange } from '../src/core/modelSetup';
import { makeDyn } from '../src/core/models';
import { parseMission, processMission, isoToTdb, tdbToIso, moonFrom } from '../src/core/mission';

const R_MOON = 1737.4;
const idOf = (n: string) => +Object.entries(NAMES).find(([, v]) => v === n)![0];
(window as unknown as { check: () => Promise<unknown> }).check = async () => {
  const text = await (await fetch(`${import.meta.env.BASE_URL}data/missions/KPLO_horizons.txt`)).text();
  const M = await processMission(parseMission(text, 'KPLO'));
  const jdE = isoToTdb('2022-11-28T18:14:26', 'TDB');
  const c = M.crossings.filter((x) => x.src === idOf('X_B') && x.tgt === idOf('M_R') && x.piece).reduce((a, b) => (Math.abs(b.jd - jdE) < Math.abs(a.jd - jdE) ? b : a));
  const days = 20, E = await ephemRange(c.jd - 2, c.jd + days + 2);
  const P0 = await buildModel('hfem', c.jd, days + 2, null), dyn = makeDyn(P0);
  const s0 = sectionStateOn(c.piece!, c.s, c.psi2, c.C, sectionOpts('hfem', dyn, { mapping: 'rate', z: c.z, psi3: c.psi3 }))!;
  const r = propagate(s0, { tEnd: days / TSTAR_DAYS, C: c.C, dyn, record: true, hMax: 0.0002 });
  // distance to the Moon [km]: pulsating position minus the Moon (1 - mu, 0, 0), times the Earth-Moon distance
  const dist = r.t!.map((t, k) => { const jd = c.jd + t * TSTAR_DAYS, l = Math.hypot(...moonFrom(E, jd).r); const p = r.P![k]; return { jd, d: Math.hypot(p[0] - (1 - MU), p[1], p[2]) * l }; });
  const minima = (arr: { jd: number; d: number }[]) => arr.filter((x, k) => k > 0 && k < arr.length - 1 && x.d < arr[k - 1].d && x.d <= arr[k + 1].d).map((x) => ({ epoch: tdbToIso(x.jd), days_after_entry: +(x.jd - c.jd).toFixed(3), altitude_km: +(x.d - R_MOON).toFixed(1) }));
  // the reference trajectory itself (geocentric km, Moon from the same ephemeris)
  const ref = M.jd.map((jd, k) => ({ jd, d: Math.hypot(M.X[k][0] - moonFrom(E, jd).r[0], M.X[k][1] - moonFrom(E, jd).r[1], M.X[k][2] - moonFrom(E, jd).r[2]) })).filter((x) => x.jd >= c.jd && x.jd <= c.jd + days);
  return { entry: tdbToIso(c.jd), status: r.status, hfem_perilunes: minima(dist), reference_perilunes: minima(ref), burns: M.burns.map((b) => ({ epoch: tdbToIso(b.jd), dv: +b.mag.toFixed(2) })) };
};
document.getElementById('msg')!.textContent = 'ready';
