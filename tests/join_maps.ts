// Headless joined-section maps (CR3BP): per part, the share of inward states whose second symbol is the target
import { edgePieces, joinedSection, pieceWindow, sectionStateOn, intoTarget } from '../src/core/boundary';
import { graphAt, NAMES } from '../src/core/symbols';
import { regimeIndex } from '../src/core/constants';
import { propagate } from '../src/core/cr3bp';
const Cs = (process.argv[2] ?? '3.1666,3.12').split(',').map(Number), G = +(process.argv[3] ?? 24);
for (const C of Cs) {
  const g = graphAt(regimeIndex(C)); const seen = new Set<string>();
  for (const e of g.edges) for (const [src, tgt] of [[e.a, e.b], [e.b, e.a]]) for (const pc of edgePieces(src, tgt, C)) {
    const J = joinedSection(pc, src, tgt, C); if (J.parts.length < 2) continue;
    const key = `${J.piece.shape.id}${J.piece.s0.toFixed(2)}${tgt}`; if (seen.has(key)) continue; seen.add(key);
    const W = pieceWindow(J.piece);
    const line: string[] = [];
    for (const q of J.parts) {
      let n = 0, ok = 0, forb = 0, out = 0; const bad: string[] = [];
      for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
        const s = q.s0 + ((q.s1 - q.s0) * (i + 0.5)) / G, p2 = W.p2a + ((W.p2b - W.p2a) * (j + 0.5)) / G;
        const st = sectionStateOn(J.piece, s, p2, C); if (!st) { forb++; continue; }
        if (!intoTarget(J.piece, s, p2)) { out++; continue; }
        n++; const r = propagate(st, { tEnd: 0.3, C, stop: (t) => t.length >= 2 });
        if (r.tokens[0] === q.src && r.tokens[1] === tgt) ok++; else if (bad.length < 2) bad.push(r.tokens.map((t) => NAMES[t]).join(' '));
      }
      line.push(`${NAMES[q.src]}: ${ok}/${n} ok, forb ${forb}, out ${out}${bad.length ? ' e.g. ' + bad.join(' | ') : ''}`);
    }
    console.log(`C=${C} ->${NAMES[tgt]} ${J.piece.shape.id} [${J.piece.s0.toFixed(1)},${J.piece.s1.toFixed(1)}] ψ2[${W.p2a.toFixed(0)},${W.p2b.toFixed(0)}]  ` + line.join(' ; '));
  }
}
