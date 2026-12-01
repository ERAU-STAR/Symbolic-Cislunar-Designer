// How a section point (rho, psi2, C, slice) becomes each model's initial state.
import { ECC, SMA } from './models';
export const MAPPING_LABEL = {
    rate: 'Same position, angular-rate-normalized velocity (default)',
    energy: "Model's own Jacobi-like value at the epoch: speed² = (p/l₀)·2U − C",
    numbers: 'Same pulsating numbers as CR3BP (no rate scaling)',
};
export function sectionOpts(kind, dyn, s) {
    if (!dyn || kind === 'cr3bp')
        return { z: s.z, psi3: s.psi3, kappa: 1, vscale: 1 };
    const p = SMA * (1 - ECC * ECC); // semi-latus rectum of the ER3BP Moon orbit [km]
    return {
        z: s.z, psi3: s.psi3,
        kappa: s.mapping === 'energy' ? p / dyn.l0 : 1,
        vscale: s.mapping === 'numbers' ? 1 / dyn.k : 1,
    };
}
