// Point classifier (identical to classify_region in cr3bp_symbolic_word / the
// Bayesian code) and the display raster with the graph_region_v7 rules.
import {
  MU, X_EARTH, X_MOON, R_EARTH, R_MOON, A_STAR, B_STAR, X_L1, X_L2, C_L1, C_L2,
  X_G, R_G, WEDGE_SLOPE, EXTERIOR_SPLIT_X, twoU, POCKET_1, POCKET_2,
} from './constants';
import { ID } from './symbols';

function outsideMoon(x: number, y: number): number {
  if ((x - X_G) ** 2 + y * y <= R_G * R_G) {
    if (x >= X_EARTH && y >= -WEDGE_SLOPE * (x - X_EARTH) && y <= WEDGE_SLOPE * (x - X_EARTH)) return ID.ER;
    return y >= 0 ? ID.ET : ID.EB;
  }
  if (x < EXTERIOR_SPLIT_X) return ID.XL;
  return y >= 0 ? ID.XT : ID.XB;
}

/** fine region id of a point for Jacobi constant C (trajectory word encoder) */
export function classify(x: number, y: number, C: number): number {
  if (Math.hypot(x - X_EARTH, y) <= R_EARTH) return ID.EC;
  if (Math.hypot(x - X_MOON, y) <= R_MOON) return ID.MC;
  if (((x - X_MOON) / A_STAR) ** 2 + (y / B_STAR) ** 2 <= 1) {
    let id: number;
    if (x < X_L1) id = ID.ML;
    else if (x > X_L2) id = ID.MR;
    else if (x < X_MOON && y >= 0) id = ID.MT1;
    else if (y >= 0) id = ID.MT2;
    else if (x < X_MOON) id = ID.MB1;
    else id = ID.MB2;
    if ((id === ID.ML && C > C_L1) || (id === ID.MR && C > C_L2)) return outsideMoon(x, y);
    // detached pockets (see POCKET_* in constants.ts): accessible points only
    const ay = Math.abs(y);
    if ((id === ID.MT2 || id === ID.MB2) && C > POCKET_2.cAttach && ay > POCKET_2.yCut && twoU(x, y) >= C) return ID.MR;
    if ((id === ID.MT1 || id === ID.MB1) && C > POCKET_1.cAttach && ay > POCKET_1.yCut && twoU(x, y) >= C) return y >= 0 ? ID.MT2 : ID.MB2;
    return id;
  }
  return outsideMoon(x, y);
}

export interface View { x0: number; x1: number; y0: number; y1: number }
export interface Raster {
  nx: number; ny: number; view: View;
  label: Uint8Array; // display label, 0 = forbidden
  w: Float32Array; // 2U* (for ZVC contours)
}

/**
 * Display raster: classify (which already relabels detached lunar pockets),
 * then forbidden (2U* < C) cleared.
 * Row 0 is y = view.y0.
 */
export function regionRaster(view: View, nx: number, ny: number, C: number): Raster {
  const label = new Uint8Array(nx * ny);
  const w = new Float32Array(nx * ny);
  const dx = (view.x1 - view.x0) / (nx - 1);
  const dy = (view.y1 - view.y0) / (ny - 1);
  for (let j = 0; j < ny; j++) {
    const y = view.y0 + j * dy;
    for (let i = 0; i < nx; i++) {
      const x = view.x0 + i * dx;
      const k = j * nx + i;
      label[k] = classify(x, y, C);
      w[k] = twoU(x, y);
    }
  }
  // detached lunar pockets are handled exactly in classify (AAS 27-530 rule)
  for (let k = 0; k < label.length; k++) if (w[k] < C) label[k] = 0;
  return { nx, ny, view, label, w };
}

/** which regions have an accessible (nonempty) part at C, from a raster */
export function activeLabels(r: Raster): Set<number> {
  const s = new Set<number>();
  for (let k = 0; k < r.label.length; k++) if (r.label[k]) s.add(r.label[k]);
  return s;
}

export { MU };
