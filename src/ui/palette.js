// Colors for map classes (terminal-family hues, shaded by rank) and match mode.
import { classWord, matchLength, wordNames } from '../core/words';
export const FORBIDDEN_RGB = [255, 255, 255];
export const OUTGOING_RGB = [233, 229, 245];
/** legend swatch of the outgoing cells: the same stripes as on the maps */
export const OUTGOING_CSS = 'repeating-linear-gradient(135deg, rgb(233,229,245) 0 3px, rgba(91,80,140,0.55) 3px 4.5px)';
export const swatchBg = (key, rgb) => (key === 'outgoing' ? OUTGOING_CSS : `rgb(${rgb.join(',')})`);
/** Stripes over the cells whose velocity points away from the target (not sampled), so they are not mistaken for
 *  missing or forbidden (white) cells. Cells are given in map index order (i along x, j upward). */
export function hatchCells(g, n, isOut, x0, y0, pw, ph) {
    const cx = pw / n, cy = ph / n;
    g.save();
    g.beginPath();
    let any = false;
    for (let j = 0; j < n; j++) {
        let i = 0;
        while (i < n) {
            if (!isOut(i, j)) {
                i++;
                continue;
            }
            let e = i;
            while (e + 1 < n && isOut(e + 1, j))
                e++;
            g.rect(x0 + i * cx, y0 + ph - (j + 1) * cy, (e - i + 1) * cx, cy + 0.3);
            any = true;
            i = e + 1;
        }
    }
    if (any) {
        g.clip();
        g.strokeStyle = 'rgba(91, 80, 140, 0.5)';
        g.lineWidth = 1;
        g.beginPath();
        for (let d = -ph; d < pw; d += 6) {
            g.moveTo(x0 + d, y0 + ph);
            g.lineTo(x0 + d + ph, y0);
        }
        g.stroke();
    }
    g.restore();
}
const FAMILY = [
    [/⊕$/, [22, 150, 70]], // came back inside the Earth-return radius
    [/E_C\*$/, [90, 0, 0]],
    [/E_\w+$/, [217, 51, 51]],
    [/M_C\*$/, [140, 140, 140]],
    [/M_\*$/, [51, 128, 235]],
    [/X_\w+$/, [224, 184, 13]],
];
function family(word) {
    for (const [re, c] of FAMILY)
        if (re.test(word))
            return c;
    return [150, 90, 180];
}
function shade(c, s) {
    return s < 0
        ? c.map((v) => v + (255 - v) * -s)
        : c.map((v) => v * (1 - 0.6 * s));
}
const SHADES = [0, -0.4, 0.4, -0.65, 0.6, -0.2, 0.2, -0.5, 0.5, -0.3, 0.3];
// Categorical colors (Tableau-20 order without its grays, then darker / brighter extras); grays are left
// for "Other" and the Moon-impact family, white / lavender for forbidden / outgoing.
const DISTINCT = [
    [31, 119, 180], [255, 127, 14], [44, 160, 44], [214, 39, 40], [148, 103, 189], [140, 86, 75], [227, 119, 194], [188, 189, 34], [23, 190, 207],
    [174, 199, 232], [255, 187, 120], [152, 223, 138], [255, 152, 150], [197, 176, 213], [196, 156, 148], [247, 182, 210], [219, 219, 141], [158, 218, 229],
    [0, 0, 128], [128, 0, 0], [0, 100, 0], [255, 215, 0], [128, 128, 0], [255, 0, 255], [0, 128, 128], [255, 99, 71],
];
/** color number n beyond the table: golden-angle hues with alternating lightness */
function extra(n) {
    const h = (n * 137.508) % 360, l = [0.45, 0.65, 0.32, 0.75][n % 4], sat = 0.65;
    const f = (k) => { const a = (k + h / 30) % 12; return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(a - 3, 9 - a, 1)); };
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}
const nth = (n) => (n < DISTINCT.length ? DISTINCT[n] : extra(n));
// session registries: a class keeps its color across maps, models and epochs
const REG = { distinct: new Map(), branch: new Map(), ending: new Map() };
const FAM_N = new Map();
const BR_HUE = new Map();
const BR_N = new Map();
const BRANCH_HUES = [[31, 119, 180], [255, 127, 14], [44, 160, 44], [214, 39, 40], [148, 103, 189], [140, 86, 75], [227, 119, 194], [188, 189, 34], [23, 190, 207], [0, 0, 128], [128, 0, 0], [0, 100, 0]];
export const BRANCH_DEPTH = 4; // section source + target + the next two symbols
export function branchOf(w, depth = BRANCH_DEPTH) {
    const t = w.replace(' …', '').split(' ');
    return t.slice(0, depth).join(' ');
}
/** the session's class colors, saved with a design so a reopened figure has the same colors */
export function colorRegistry() {
    return { distinct: [...REG.distinct], branch: [...REG.branch], ending: [...REG.ending], famN: [...FAM_N], brHue: [...BR_HUE], brN: [...BR_N] };
}
export function setColorRegistry(r) {
    if (!r)
        return;
    for (const s of ['distinct', 'branch', 'ending'])
        if (Array.isArray(r[s])) {
            REG[s].clear();
            for (const [k, v] of r[s])
                REG[s].set(k, v);
        }
    if (Array.isArray(r.famN)) {
        FAM_N.clear();
        for (const [k, v] of r.famN)
            FAM_N.set(k, v);
    }
    if (Array.isArray(r.brHue)) {
        BR_HUE.clear();
        for (const [k, v] of r.brHue)
            BR_HUE.set(k, v);
    }
    if (Array.isArray(r.brN)) {
        BR_N.clear();
        for (const [k, v] of r.brN)
            BR_N.set(k, v);
    }
}
function stableColor(w, scheme, branchDepth = BRANCH_DEPTH) {
    const reg = REG[scheme];
    let c = reg.get(w);
    if (c)
        return c;
    if (scheme === 'distinct')
        c = nth(reg.size);
    else if (scheme === 'branch') {
        const b = branchOf(w, branchDepth);
        let base = BR_HUE.get(b);
        if (!base) {
            base = BRANCH_HUES[BR_HUE.size % BRANCH_HUES.length];
            if (BR_HUE.size >= BRANCH_HUES.length)
                base = extra(BR_HUE.size);
            BR_HUE.set(b, base);
        }
        const n = BR_N.get(b) ?? 0;
        BR_N.set(b, n + 1);
        c = shade(base, SHADES[n % SHADES.length]);
    }
    else {
        const base = family(w), key = base.join();
        const n = FAM_N.get(key) ?? 0;
        FAM_N.set(key, n + 1);
        c = shade(base, SHADES[n % SHADES.length]);
    }
    reg.set(w, c);
    return c;
}
export const OTHER = '__other';
const fade = (c) => [c[0] * 0.18 + 209, c[1] * 0.18 + 209, c[2] * 0.18 + 209];
const memo = new WeakMap();
function cached(r, k, f) {
    let m = memo.get(r);
    if (!m)
        memo.set(r, (m = new Map()));
    let v = m.get(k);
    if (v === undefined)
        m.set(k, (v = f()));
    return v;
}
export function buildLegend(results, counts, mode, coarse, user, userB = [], o = { maxClasses: 15, depth: 0, highlight: null }) {
    const { maxClasses, depth, highlight } = o;
    const scheme = o.scheme ?? 'distinct';
    const bd = depth ? Math.min(depth, BRANCH_DEPTH) : BRANCH_DEPTH;
    const fLen = wordNames(user, coarse).length;
    const bLen = userB.length > 1 ? wordNames(userB, coarse).length - 1 : 0; // source region is shared
    const userLen = fLen + bLen;
    const keyOf = (r) => {
        if (r.kind !== 'traj')
            return r.kind;
        const t = Array.from(r.tokens);
        if (mode === 'classes')
            return cached(r, `c${+coarse}d${depth}${o.wordOf ? 'w' : ''}${o.srcAlias ?? ''}`, () => {
                let w = o.wordOf ? o.wordOf(t, r.status, coarse) : classWord(t, r.status, coarse);
                if (o.srcAlias) {
                    const sp = w.indexOf(' ');
                    w = o.srcAlias + (sp >= 0 ? w.slice(sp) : '');
                }
                if (!depth)
                    return w;
                const tk = w.split(' ');
                return tk.length > depth ? tk.slice(0, depth).join(' ') + ' …' : w;
            });
        return cached(r, 'm' + +coarse + +!!o.anySrc, () => {
            const mf = matchLength(t, user, coarse, o.anySrc);
            const mb = bLen ? Math.max(0, matchLength(Array.from(r.btokens ?? []), userB, coarse, o.anySrc) - 1) : 0;
            const m = mf + mb;
            if (m < userLen)
                return `partial:${m}`;
            const names = wordNames(t, coarse);
            const next = names[fLen];
            if (next)
                return `match → ${next}`;
            return r.status === 1 ? 'match → M_C*' : r.status === 2 ? 'match → E_C*' : r.status === 4 ? 'match → ⊕ (Earth return)' : 'match (word ends at horizon)';
        });
    };
    const tally = new Map();
    for (const r of results) {
        const k = keyOf(r);
        tally.set(k, (tally.get(k) ?? 0) + (counts.get(r) ?? 1));
    }
    const colors = new Map();
    const otherSet = new Set();
    const entries = [];
    if (mode === 'classes') {
        const words = [...tally.entries()].filter(([k]) => k !== 'forbidden' && k !== 'outgoing').sort((a, b) => b[1] - a[1]);
        const top = words.slice(0, maxClasses), rest = words.slice(maxClasses);
        // colors stay fixed per class word for the whole session, so maps of different
        // models / epochs can be compared directly
        for (const [w] of top)
            colors.set(w, stableColor(w, scheme, bd));
        for (const [w, n] of top)
            entries.push({ key: w, label: w, rgb: colors.get(w), count: n });
        if (rest.length) {
            const n = rest.reduce((s, [, c]) => s + c, 0);
            entries.push({ key: OTHER, label: `Other (${rest.length} classes)`, rgb: [60, 60, 80], count: n });
            for (const [w] of rest) {
                colors.set(w, [60, 60, 80]);
                otherSet.add(w);
            }
            // "Other" opened: give each of its classes its own color and list them
            if (highlight === OTHER)
                for (const [w, c] of rest) {
                    colors.set(w, stableColor(w, scheme, bd));
                    entries.push({ key: w, label: w, rgb: colors.get(w), count: c, sub: true });
                }
        }
    }
    else {
        const matches = [...tally.entries()].filter(([k]) => k.startsWith('match')).sort((a, b) => b[1] - a[1]);
        const hues = [[22, 163, 74], [37, 99, 235], [234, 88, 12], [147, 51, 234], [8, 145, 178], [190, 18, 60], [101, 163, 13]];
        matches.forEach(([k, n], q) => { const c = hues[q % hues.length]; colors.set(k, c); entries.push({ key: k, label: k, rgb: c, count: n }); });
        for (let m = userLen - 1; m >= 0; m--) {
            const k = `partial:${m}`, n = tally.get(k);
            const g = Math.round(150 + (105 * (userLen - 1 - m)) / Math.max(1, userLen - 1)) - 20;
            colors.set(k, [g, g, g]);
            if (n)
                entries.push({ key: k, label: m === 0 ? 'no match' : `${m} of ${userLen} symbols matched`, rgb: [g, g, g], count: n });
        }
    }
    const out = tally.get('outgoing');
    if (out)
        entries.push({ key: 'outgoing', label: 'outgoing velocity (not sampled)', rgb: OUTGOING_RGB, count: out });
    const fb = tally.get('forbidden');
    if (fb)
        entries.push({ key: 'forbidden', label: 'forbidden (C)', rgb: FORBIDDEN_RGB, count: fb });
    const base = (r) => (r.kind === 'forbidden' ? FORBIDDEN_RGB : r.kind === 'outgoing' ? OUTGOING_RGB : colors.get(keyOf(r)) ?? [60, 60, 80]);
    const isOn = (r) => {
        if (!highlight)
            return true;
        if (r.kind !== 'traj')
            return false;
        const k = keyOf(r);
        return highlight === OTHER ? otherSet.has(k) : k === highlight;
    };
    return {
        entries,
        keyOf,
        isOn,
        colorOf: (r) => {
            const c = base(r);
            if (!highlight || r.kind !== 'traj')
                return c;
            return isOn(r) ? c : fade(c);
        },
    };
}
