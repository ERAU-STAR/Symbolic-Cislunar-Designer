// Earth-Moon CR3BP constants and the geometry of the symbolic partition
// (AAS 27-530, Jo, Sahin & Canales; graph_region_v7 / make_true_symbolic_examples_v9).

export const MU = 0.012153663111117432;
export const X_EARTH = -MU;
export const X_MOON = 1 - MU;
export const R_EARTH = 6378.137 / 384399; // planar E_C radius [ndim]
export const R_MOON = 1737.4 / 384399; // planar M_C radius [ndim]
export const A_STAR = 0.3275; // lunar ellipse semi-axes
export const B_STAR = 0.4945;
export const LSTAR_KM = 384399;
export const TSTAR_DAYS = 2360592 / (2 * Math.PI) / 86400; // 1 TU in days (~4.348 d)

/** 2U*(x,y,0) = x^2+y^2+2(1-mu)/r1+2mu/r2 ; the ZVC is 2U* = C. */
export function twoU(x: number, y: number, z = 0): number {
  const r1 = Math.sqrt((x + MU) ** 2 + y * y + z * z);
  const r2 = Math.sqrt((x - 1 + MU) ** 2 + y * y + z * z);
  return x * x + y * y + (2 * (1 - MU)) / r1 + (2 * MU) / r2;
}

function collinear(lo: number, hi: number): number {
  // root of dU/dx on the x axis, bisection then Newton polish
  const f = (x: number) =>
    x - ((1 - MU) * (x + MU)) / Math.abs(x + MU) ** 3 - (MU * (x - 1 + MU)) / Math.abs(x - 1 + MU) ** 3;
  let a = lo,
    b = hi;
  for (let k = 0; k < 200; k++) {
    const m = 0.5 * (a + b);
    if (f(a) * f(m) <= 0) b = m;
    else a = m;
  }
  return 0.5 * (a + b);
}

export const X_L1 = collinear(X_EARTH + 1e-6, X_MOON - 1e-6);
export const X_L2 = collinear(X_MOON + 1e-6, 2);
export const X_L3 = collinear(-2, X_EARTH - 1e-6);
export const L4 = [0.5 - MU, Math.sqrt(3) / 2] as const;
export const C_L1 = twoU(X_L1, 0);
export const C_L2 = twoU(X_L2, 0);
export const C_L3 = twoU(X_L3, 0);

// Earth-side / exterior separator: circle through L3, L4, L5
export const X_G = (L4[0] ** 2 + L4[1] ** 2 - X_L3 ** 2) / (2 * (L4[0] - X_L3));
export const R_G = Math.abs(X_L3 - X_G);
export const WEDGE_SLOPE = L4[1] / (L4[0] - X_EARTH); // Earth->L4 ray (E_R wedge)
export const EXTERIOR_SPLIT_X = 0; // X_L | X_T/X_B split

// Detached lunar pockets (AAS 27-530 rule: a detached fragment of a lunar
// quadrant belongs to the lunar region it touches). Inside the ellipse the
// region {2U* >= C} of M_T2 splits into the main part and a pocket next to the
// X_T arc while C is above the minimum of 2U* along the M_T2|M_R divider
// x = X_L2; the pocket touches only M_R and X_T, so it is labelled M_R. Same for
// M_T1 along the M_T1|M_T2 divider x = X_MOON; that pocket is labelled M_T2.
// The cut y = yCut separates pocket and main for every C above cAttach
// (max of 2U* along the cut equals cAttach, at the divider). B rows by symmetry.
function dividerMin(x: number): { cAttach: number; yCut: number } {
  const yTop = B_STAR * Math.sqrt(Math.max(0, 1 - ((x - X_MOON) / A_STAR) ** 2));
  let cAttach = Infinity, yCut = 0;
  for (let y = 0.05; y <= yTop; y += 1e-5) { const v = twoU(x, y); if (v < cAttach) { cAttach = v; yCut = y; } }
  return { cAttach, yCut };
}
export const POCKET_2 = dividerMin(X_L2); // cAttach 3.1330708, yCut 0.25645
export const POCKET_1 = dividerMin(X_MOON); // cAttach 3.0309277, yCut 0.39156

// Graph regimes (Table 1). Each threshold is the C at which two regions of the
// trajectory classifier (classify in partition.ts, with the pocket rule above)
// first touch through the accessible set, so the graph and the trajectory words
// always agree:
//   X_T|M_T2 3.1330708 (pocket joins M_T2)   X_T|M_T1 3.0309277 (pocket joins M_T1)
//   E_R|M_T1 3.0125077 (ellipse, 117.45 deg) E_R|X_T 3.0051828 (G circle, 27.75 deg)
//   E_T|X_T  2.9928182 (G circle, 89.57 deg)  (B rows by symmetry)
// Earlier values (graph_region_zvc_connection_analysis_v13: 3.13711, 3.029583,
// 3.012508, 3.00485, 2.992784) are the same events located on a coarse raster.
// Equality belongs to the newly activated lower-C regime.
export const REGIME_THRESHOLDS = [C_L1, C_L2, POCKET_2.cAttach, POCKET_1.cAttach, 3.0125077, C_L3, 3.0051828, 2.9928182];
export function regimeIndex(C: number): number {
  let k = 1;
  for (const t of REGIME_THRESHOLDS) {
    if (C > t) return k;
    k++;
  }
  return 9;
}
