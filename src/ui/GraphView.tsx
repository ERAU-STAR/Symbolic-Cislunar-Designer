import { ALL_IDS, COLORS, NODE_POS, NAMES, css, textOn, type GraphState } from '../core/symbols';

/** transition probabilities drawn on the arrows: from -> (to -> P). mode 'edge': only the arrows leaving the last
 *  node of the word (conditioned on the word's last edge); 'vertex': every arrow, flux-weighted over entry edges */
export interface ArrowProbs { mode: 'vertex' | 'edge'; P: Map<number, Map<number, number>>; terminal?: string }

interface Props {
  graph: GraphState;
  word: number[];
  allowed: Set<number> | null;
  onPick: (id: number) => void;
  probs?: ArrowProbs | null;
}

type Pt = { x: number; y: number };
interface Geom { d: string; at: (t: number) => Pt }
const lin = (A: Pt, B: Pt): Geom => ({ d: `M${A.x},${A.y} L${B.x},${B.y}`, at: (t) => ({ x: A.x + t * (B.x - A.x), y: A.y + t * (B.y - A.y) }) });
const quad = (A: Pt, Q: Pt, B: Pt): Geom => ({
  d: `M${A.x},${A.y} Q${Q.x},${Q.y} ${B.x},${B.y}`,
  at: (t) => ({ x: (1 - t) ** 2 * A.x + 2 * (1 - t) * t * Q.x + t * t * B.x, y: (1 - t) ** 2 * A.y + 2 * (1 - t) * t * Q.y + t * t * B.y }),
});
const cub = (A: Pt, c1: Pt, c2: Pt, B: Pt): Geom => ({
  d: `M${A.x},${A.y} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${B.x},${B.y}`,
  at: (t) => {
    const u = 1 - t;
    return { x: u ** 3 * A.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t ** 3 * B.x, y: u ** 3 * A.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t ** 3 * B.y };
  },
});

export const R = 0.3;
export const P = (id: number) => ({ x: NODE_POS[id][0], y: -NODE_POS[id][1] }); // svg y down

// move an end point from a node center to its circle, toward a control point
function trim(A: { x: number; y: number }, Q: { x: number; y: number }, r = R + 0.02) {
  const d = Math.hypot(Q.x - A.x, Q.y - A.y) || 1;
  return { x: A.x + (r * (Q.x - A.x)) / d, y: A.y + (r * (Q.y - A.y)) / d };
}

/** svg path of a graph edge (also used by the figure export) */
export function edgePath(a: number, b: number, active: Set<number>): string {
  return edgeGeom(a, b, active).d;
}

/** edge path with a point evaluator (for the probability labels) */
function edgeGeom(a: number, b: number, active: Set<number>): Geom {
  const A0 = P(a), B0 = P(b);
  const key = [NAMES[a], NAMES[b]].sort().join('-');
  if (key === 'X_B-X_T') {
    const c1 = { x: 5.6, y: A0.y - 0.4 }, c2 = { x: 5.6, y: B0.y + 0.4 };
    const A = trim(A0, c1), B = trim(B0, c2);
    return cub(A, c1, c2, B);
  }
  // hand-routed edges that would otherwise run over a neighboring node
  const ctrl: Record<string, [number, number]> = {
    'M_R-X_T': [4.15, 1.75], 'M_R-X_B': [4.15, -1.75], // outside M_T2 / M_B2
    'X_L-X_T': [-2.55, 2.0], 'X_B-X_L': [-2.55, -2.0], // outside E_T / E_B
  };
  const c = ctrl[key];
  if (c) {
    const Q = { x: c[0], y: -c[1] }, a2 = trim(A0, Q), b2 = trim(B0, Q);
    return quad(a2, Q, b2);
  }
  const A = A0, B = B0;
  // bend edges that would pass through another node, away from the graph center
  const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
  let near = false;
  for (const id of ALL_IDS) {
    if (id === a || id === b || !active.has(id)) continue;
    const p = P(id), dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2));
    if (Math.hypot(A.x + t * dx - p.x, A.y + t * dy - p.y) < 0.42) near = true;
  }
  if (!near) { const a2 = trim(A, B), b2 = trim(B, A); return lin(a2, b2); }
  const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
  let nx = -dy / L, ny = dx / L;
  if ((mx - 0.7) * nx + my * ny < 0) { nx = -nx; ny = -ny; }
  const k = 0.75;
  const Q = { x: mx + k * nx, y: my + k * ny }, a2 = trim(A, Q), b2 = trim(B, Q);
  return quad(a2, Q, b2);
}

function Label({ id, x, y }: { id: number; x: number; y: number }) {
  const [m, s] = NAMES[id].split('_');
  return (
    <text x={x} y={y + 0.07} textAnchor="middle" fontSize={0.24} fontWeight={700} fill={textOn(COLORS[id])} pointerEvents="none">
      {m}
      <tspan fontSize={0.15} dy={0.06}>{s}</tspan>
    </text>
  );
}

/** libration points on their true lines: L1/L2/L3 on the Earth-Moon axis, L4/L5 between E_T/E_B and E_R (y up) */
export const LPTS: [string, number, number][] = [['L1', 1.6, 0], ['L2', 3.43, 0], ['L3', -1.98, 0], ['L4', -0.42, 1.0], ['L5', -0.42, -1.0]];
export const GRAPH_BOX: [number, number, number, number] = [-3.1, -2.75, 9.1, 5.5];

export function GraphView({ graph, word, allowed, onPick, probs }: Props) {
  const onWord = new Set<string>();
  for (let q = 1; q < word.length; q++) onWord.add([word[q - 1], word[q]].sort().join('-'));
  return (
    <svg className="graph-view" viewBox="-3.1 -2.75 9.1 5.5" preserveAspectRatio="xMidYMid meet">
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="0.13" markerHeight="0.13" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#555" />
        </marker>
        <marker id="arr1" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="0.12" markerHeight="0.12" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#475569" />
        </marker>
        <marker id="arr1s" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="0.16" markerHeight="0.16" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#1d4ed8" />
        </marker>
      </defs>
      {graph.edges.map((e) => {
        const hot = onWord.has([e.a, e.b].sort().join('-'));
        return (
          <path key={`${e.a}-${e.b}`} d={edgePath(e.a, e.b, graph.active)} fill="none"
            stroke={hot ? '#0f172a' : probs ? '#e2e8f0' : '#666'} strokeWidth={hot ? 0.07 : 0.025}
            markerStart={probs ? undefined : 'url(#arr)'} markerEnd={probs ? undefined : 'url(#arr)'} className="edge" />
        );
      })}
      {probs?.terminal && <text x={1.45} y={2.6} fontSize={0.14} fill="#1d4ed8" textAnchor="middle">{probs.terminal}</text>}
      {/* libration points on their true lines: L1/L2/L3 on the Earth-Moon axis, L4/L5 between E_T/E_B and E_R */}
      {LPTS.map(([n, x, y]) => (
        <g key={n}>
          <text x={x} y={-y} fontSize={0.2} fill="#c81e1e" textAnchor="middle" dominantBaseline="central">★</text>
          <text x={x} y={-y + (y < 0 ? 0.2 : -0.2)} fontSize={0.14} fill="#c81e1e" textAnchor="middle" dominantBaseline="central">{n}</text>
        </g>
      ))}
      {ALL_IDS.map((id) => {
        const p = P(id);
        const act = graph.active.has(id);
        const ok = act && (!allowed || allowed.has(id));
        const order = word.map((w, q) => (w === id ? q + 1 : 0)).filter(Boolean);
        return (
          <g key={id} className="node" style={{ opacity: act ? (ok ? 1 : 0.3) : 0.08, cursor: ok ? 'pointer' : 'default' }}
            onClick={() => ok && onPick(id)}>
            <circle cx={p.x} cy={p.y} r={R} fill={css(COLORS[id])} stroke="#111" strokeWidth={0.025} />
            <Label id={id} x={p.x} y={p.y} />
            {order.length > 0 && (() => {
              // visit numbers; long words show the first two and the count ("3,5+2")
              const lab = order.length <= 2 ? order.join(',') : `${order[0]},${order[1]}+${order.length - 2}`;
              const w = Math.max(0.26, 0.075 * lab.length + 0.08);
              return (
                <g>
                  <title>{`visits: ${order.join(', ')}`}</title>
                  <rect x={p.x + R * 0.85 - w / 2} y={p.y - R * 0.85 - 0.13} width={w} height={0.26} rx={0.13} fill="#0f172a" />
                  <text x={p.x + R * 0.85} y={p.y - R * 0.85 + 0.05} fontSize={0.13} textAnchor="middle" fill="#fff" fontWeight={700}>{lab}</text>
                </g>
              );
            })()}
          </g>
        );
      })}
      {probs && graph.edges.map((e) => {
        // with probabilities on, each two-way edge is drawn as two one-way arcs, offset to the right of their travel
        // direction, each with one arrowhead and its own label: P(f -> t) sits on the arc that points at t
        const g = edgeGeom(e.a, e.b, graph.active);
        return ([[e.a, e.b, 1], [e.b, e.a, -1]] as [number, number, number][]).map(([f, t, dir]) => {
          const p = probs.P.get(f)?.get(t);
          const strong = probs.mode === 'edge';
          if (p === undefined || (strong && p < 0.005)) return null;
          const N = 28, off = 0.07, pts: Pt[] = [];
          for (let q = 0; q <= N; q++) {
            const u = dir > 0 ? q / N : 1 - q / N; // run from f to t
            const c = g.at(u), c1 = g.at(Math.min(1, u + 0.005)), c0 = g.at(Math.max(0, u - 0.005));
            const tx = (c1.x - c0.x) * dir, ty = (c1.y - c0.y) * dir, tl = Math.hypot(tx, ty) || 1;
            pts.push({ x: c.x - (ty / tl) * off, y: c.y + (tx / tl) * off }); // right of travel (svg y down)
          }
          const d = 'M' + pts.map((q) => `${q.x.toFixed(4)},${q.y.toFixed(4)}`).join(' L');
          const mid = pts[Math.round(N * 0.55)], m1 = pts[Math.round(N * 0.55) + 1], m0 = pts[Math.round(N * 0.55) - 1];
          const tx = m1.x - m0.x, ty = m1.y - m0.y, tl = Math.hypot(tx, ty) || 1;
          const lp = { x: mid.x - (ty / tl) * 0.11, y: mid.y + (tx / tl) * 0.11 };
          const lab = p < 0.005 ? '<1%' : p >= 0.995 ? '100%' : `${(100 * p).toFixed(p < 0.1 ? 1 : 0)}%`;
          const col = strong ? '#1d4ed8' : p < 0.05 ? '#94a3b8' : '#334155';
          return (
            <g key={`p${f}-${t}`} pointerEvents="none" className="edge-prob">
              <path d={d} fill="none" stroke={col} strokeWidth={strong ? 0.035 : 0.018 + 0.03 * p} markerEnd={strong ? 'url(#arr1s)' : 'url(#arr1)'} />
              <text x={lp.x} y={lp.y + 0.04} fontSize={strong ? 0.15 : 0.115} textAnchor="middle" fontWeight={strong ? 700 : 500}
                fill={col} stroke="#fff" strokeWidth={0.05} paintOrder="stroke">
                {lab}
                <title>{`P(next = ${NAMES[t]} | ${strong ? 'word so far' : `in ${NAMES[f]}`}) = ${(100 * p).toFixed(1)}%`}</title>
              </text>
            </g>
          );
        });
      })}
      <text x={-0.75} y={0.47} fontSize={0.15} fill="#c81e1e" textAnchor="middle">Earth</text>
      <text x={2.5} y={0.47} fontSize={0.15} fill="#c81e1e" textAnchor="middle">Moon</text>
    </svg>
  );
}
