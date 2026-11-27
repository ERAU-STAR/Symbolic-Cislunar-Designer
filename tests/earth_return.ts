// Earth-return radius: trajectories that come back inside r km of the Earth end there (status 4); off = unchanged.
const { propagate } = await import('../src/core/cr3bp');
const { makeDyn } = await import('../src/core/models');
const { sectionState } = await import('../src/core/section');
const { classWord } = await import('../src/core/words');
const dyn = makeDyn({ kind: 'cr3bp' } as any);
const tEnd = 30 / 4.348;
let n = 0, ret = 0, same = 0, ok = true;
// Fig. 12 window at C = 3.1666 (low energy: perigees stay above ~79 000 km) and around the Artemis II entry at C = 2.2939
const cases: [number, number[], number[]][] = [[3.1666, [182, 203, 1], [18, 51, 1.5]], [2.2939, [140, 157, 1], [335, 362, 1.5]]];
for (const [C, A, B] of cases) for (let a = A[0]; a <= A[1]; a += A[2]) for (let b = B[0]; b <= B[1]; b += B[2]) {
  const s0 = sectionState(a, b, C); if (!s0) continue;
  const off = propagate(s0, { tEnd, C, dyn, record: true });
  const geo = propagate(s0, { tEnd, C, dyn, retKm: 42164, record: true });
  n++;
  // off must not change; with GEO the trajectory is the same up to the return
  const offAgain = propagate(s0, { tEnd, C, dyn, retKm: 0 });
  if (offAgain.tokens.join() === off.tokens.join() && offAgain.status === off.status) same++;
  if (geo.status === 4) {
    ret++;
    // the first sample inside GEO on the unchanged run happens at the return time
    const rmin = Math.min(...off.I!.filter((_, i) => off.t![i] <= geo.tEnd + 1e-9).map((I) => Math.hypot(...I.sc) * 384400));
    const last = Math.hypot(...geo.I![geo.I!.length - 1].sc) * 384400;
    if (!(last < 42164 && rmin < 42164.1)) ok = false;
    if (ret <= 3) console.log(`  psi1 ${a} psi2 ${b}: ${classWord(geo.tokens, geo.status, false)} at ${(geo.tEnd * 4.348).toFixed(2)} d, r = ${last.toFixed(0)} km`);
  } else if (geo.status !== off.status || geo.tokens.join() !== off.tokens.join()) {
    // no return: must equal the run without the radius
    const minR = Math.min(...off.I!.map((I) => Math.hypot(...I.sc) * 384400));
    if (minR < 42164) ok = false;
  }
}
console.log(`${n} trajectories: ${ret} return inside GEO within 30 d; radius off reproduces the default run in ${same}/${n}; ${ok ? 'OK' : 'FAIL'}`);
process.exit(ok && same === n && ret > 0 ? 0 : 1);
