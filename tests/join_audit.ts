// Audit of joined sections: every point of a merged piece must be accessible, have the target on its
// target side and one of the parts' source regions on the other side.
import { edgePieces, joinedSection, pieceWindow } from '../src/core/boundary';
import { graphAt, NAMES } from '../src/core/symbols';
import { regimeIndex, twoU } from '../src/core/constants';
import { classify } from '../src/core/partition';
const Cs = (process.argv[2] ?? '3.19,3.1666,3.15,3.12,3.1,3.05,3.02,3.0').split(',').map(Number);
let bad = 0, joins = 0;
for (const C of Cs) {
  const g = graphAt(regimeIndex(C));
  for (const e of g.edges) for (const [src, tgt] of [[e.a, e.b], [e.b, e.a]]) {
    for (const pc of edgePieces(src, tgt, C)) {
      const J = joinedSection(pc, src, tgt, C);
      if (J.parts.length < 2) continue;
      joins++;
      const P = J.piece, sh = P.shape, N = 2000;
      let forb = 0, wrongT = 0, wrongS = 0, ex = '';
      for (let k = 0; k <= N; k++) {
        const s = P.s0 + ((P.s1 - P.s0) * k) / N;
        const [x, y] = sh.pt(s), [nx, ny] = sh.nrm(s), d = 1e-6 * P.sign;
        if (!(twoU(x, y) > C)) { forb++; if (!ex) ex = `forbidden at s=${s.toFixed(3)}`; continue; }
        const a = classify(x + d * nx, y + d * ny, C), b = classify(x - d * nx, y - d * ny, C);
        if (a !== tgt) { wrongT++; if (!ex) ex = `target side ${NAMES[a] ?? a} at s=${s.toFixed(3)}`; }
        if (!J.parts.some((q) => q.src === b)) { wrongS++; if (!ex) ex = `source side ${NAMES[b] ?? b} at s=${s.toFixed(3)}`; }
      }
      const w = pieceWindow(P);
      const msg = `C=${C} ${NAMES[src]}->${NAMES[tgt]} ${sh.id} [${P.s0.toFixed(2)},${P.s1.toFixed(2)}] parts ${J.parts.map((q) => `${NAMES[q.src]}[${q.s0.toFixed(2)},${q.s1.toFixed(2)}]`).join(' ')} psi2 [${w.p2a.toFixed(0)},${w.p2b.toFixed(0)}]`;
      if (forb + wrongT + wrongS) { bad++; console.log('BAD ', msg, `forb ${forb} tgt ${wrongT} src ${wrongS}: ${ex}`); }
      else if (process.argv[3]) console.log('ok  ', msg);
    }
  }
}
console.log(`${joins} joined sections, ${bad} with problems`);
