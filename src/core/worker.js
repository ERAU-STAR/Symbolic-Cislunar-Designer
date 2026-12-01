/// <reference lib="webworker" />
// Map worker: propagates batches of section states in the selected model.
import { propagate, classEnd } from './cr3bp';
import { wordNames } from './words';
import { makeDyn } from './models';
const models = new Map();
self.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'init') {
        models.clear();
        models.set(m.modelId, makeDyn(m.model));
        return;
    }
    const { id, C, tEnd, user, userB, states } = m;
    const k0 = m.anySrc ? 1 : 0; // symbols compared from here (joined sections skip the source region)
    const n = states.length / (m.t0 !== undefined ? m.stride : 6);
    const out = { id, tokens: [], times: [], status: new Uint8Array(n), tEnd: new Float32Array(n), btokens: [], bstatus: new Uint8Array(n) };
    const dyn = models.get(m.modelId);
    if (!dyn) {
        out.error = 'model not initialized';
        self.postMessage(out);
        return;
    }
    const userFine = wordNames(user, false);
    const userCoarse = wordNames(user, true);
    // stop once the paper class word is complete AND the user word is either
    // fully matched (plus one more symbol) or no longer matched; divergence is
    // tested in the coarse alphabet (implies fine divergence) so both stay exact
    const retKm = m.retKm ?? 0;
    const stop = (tok) => {
        if (retKm > 0)
            return false; // with an Earth-return radius every trajectory runs until it returns, hits or ends
        if (classEnd(tok) < 0)
            return false;
        const c = wordNames(tok, true);
        let k = Math.min(k0, c.length, userCoarse.length);
        while (k < c.length && k < userCoarse.length && c[k] === userCoarse[k])
            k++;
        const diverged = k < Math.min(c.length, userCoarse.length);
        return diverged || wordNames(tok, false).length > userFine.length;
    };
    if (m.t0 !== undefined) {
        const st = m.stride, maxSym = m.maxSym ?? 10;
        for (let k = 0; k < n; k++) {
            const r = propagate([], { y0: states.subarray(st * k, st * k + st), t0: m.t0, tEnd: Math.abs(tEnd - m.t0), dir: tEnd >= m.t0 ? 1 : -1, C: m.Cs[k], dyn, retKm, stop: (tok) => tok.length > maxSym });
            out.tokens.push(Int8Array.from(r.tokens));
            out.times.push(Float32Array.from(r.times));
            out.status[k] = r.status;
            out.tEnd[k] = r.tEnd;
            out.btokens.push(new Int8Array());
        }
        self.postMessage(out);
        return;
    }
    for (let k = 0; k < n; k++) {
        const s = Array.from(states.subarray(6 * k, 6 * k + 6));
        const r = propagate(s, { tEnd, C, stop, dyn, retKm });
        out.tokens.push(Int8Array.from(r.tokens));
        out.times.push(Float32Array.from(r.times));
        out.status[k] = r.status;
        out.tEnd[k] = r.tEnd;
        if (userB.length > 1 && r.tokens.length) {
            // backward: stop once the past word is decided (diverged, or matched plus one symbol)
            const bc = wordNames(userB, true), bf = wordNames(userB, false);
            const stopB = (tok) => {
                const c = wordNames(tok, true);
                let q = Math.min(k0, c.length, bc.length);
                while (q < c.length && q < bc.length && c[q] === bc[q])
                    q++;
                return q < Math.min(c.length, bc.length) || wordNames(tok, false).length > bf.length;
            };
            const b = propagate(s, { tEnd, C, stop: stopB, dyn, dir: -1, retKm });
            out.btokens.push(Int8Array.from(b.tokens));
            out.bstatus[k] = b.status;
        }
        else
            out.btokens.push(new Int8Array());
    }
    self.postMessage(out);
};
