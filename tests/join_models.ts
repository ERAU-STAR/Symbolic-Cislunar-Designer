// Joined sections in every model: per part, share of inward states whose word starts <part source> <target>
import { readFileSync } from 'node:fs';
(globalThis as any).document = { baseURI: 'file:///home/claude/symapp/public/' };
(globalThis as any).fetch = async (u: string) => {
  const p = new URL(u).pathname; const b = readFileSync(p);
  return { ok: true, text: async () => b.toString(), json: async () => JSON.parse(b.toString()), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const { buildModel } = await import('../src/core/modelSetup');
const { makeDyn } = await import('../src/core/models');
const { propagate } = await import('../src/core/cr3bp');
const B = await import('../src/core/boundary');
const { sectionOpts } = await import('../src/core/icmap');
const { graphAt, NAMES } = await import('../src/core/symbols');
const { regimeIndex } = await import('../src/core/constants');
const jd = 2461135.5, G = 14;
for (const kind of ['cr3bp', 'er3bp', 'hr4bp', 'qhr4bp_ecc', 'qhr4bp_inc', 'hfem'] as const) {
  const dyn = makeDyn(await buildModel(kind, jd, 20));
  for (const mapping of ['rate', 'energy', 'numbers'] as const) {
    if (kind === 'cr3bp' && mapping !== 'rate') continue;
    const so = B.PLANAR; const sopt = sectionOpts(kind, dyn, { mapping, z: 0, psi3: 0 });
    const rows: string[] = [];
    for (const C of [3.1666, 3.12]) {
      const g = graphAt(regimeIndex(C)); const seen = new Set<string>();
      for (const e of g.edges) for (const [src, tgt] of [[e.a, e.b], [e.b, e.a]]) for (const pc of B.edgePieces(src, tgt, C)) {
        const J = B.joinedSection(pc, src, tgt, C); if (J.parts.length < 2) continue;
        const key = `${J.piece.shape.id}${tgt}`; if (seen.has(key)) continue; seen.add(key);
        const W = B.pieceWindow(J.piece);
        for (const q of J.parts) {
          let n = 0, ok = 0, forb = 0; const bad = new Map<string, number>();
          for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
            const s = q.s0 + ((q.s1 - q.s0) * (i + 0.5)) / G, p2 = W.p2a + ((W.p2b - W.p2a) * (j + 0.5)) / G;
            if (!B.intoTarget(J.piece, s, p2)) continue;
            const st = B.sectionStateOn(J.piece, s, p2, C, sopt); if (!st) { forb++; continue; }
            n++; const r = propagate(st, { tEnd: 0.5, C, dyn, stop: (t) => t.length >= 2 });
            if (r.tokens[1] === tgt) ok++; else { const k = r.tokens.map((t) => NAMES[t]).join(' '); bad.set(k, (bad.get(k) ?? 0) + 1); }
          }
          if (ok < n || forb) rows.push(`  C=${C} ${NAMES[q.src]}->${NAMES[tgt]} (${J.piece.shape.id}): ${ok}/${n} ok, forbidden ${forb} ${[...bad].slice(0, 3).map(([k, v]) => `${k}×${v}`).join(', ')}`);
        }
      }
    }
    console.log(kind, mapping, rows.length ? '\n' + rows.join('\n') : 'all ok');
  }
}
