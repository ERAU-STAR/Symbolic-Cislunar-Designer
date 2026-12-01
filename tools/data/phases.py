"""Daily phase table (f0, HR4BP LVO phase, QHR4BP_Ecc theta1/theta2, QHR4BP_Inc theta3/theta2), as tests/app_data_gen.py."""
import sys, json, numpy as np
from scipy.optimize import least_squares
from scipy.integrate import solve_ivp
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from eph import DE421, DE440, DAY
# usage: python tools/data/phases.py check            (reproduce the stored table with DE421, needs the de421 package)
#        python tools/data/phases.py <de440s.bsp> <out.json>   (the app's table, from public/data/qpo_*.json)
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'data') + os.sep
GM_E, GM_M = 398600.4418, 4902.801076
MU = 0.012153663111117432
LSB = 149598058.09228115; GS_Q = 132712200000.0; GEM = GM_E + GM_M
TSB = np.sqrt(LSB**3 / GS_Q); LH = LSB * (GEM / GS_Q)**(1/3)
class Q:
    def __init__(s, fn):
        d = json.load(open(D + fn)); s.N1, s.NS, s.N2 = d['shape']
        s.c = (np.array(d['re']) + 1j*np.array(d['im'])).reshape(d['shape']); s.nuA, s.nu2 = d['nuA'], d['nu2']
        s.k1 = np.arange(s.N1) - (s.N1-1)//2; s.k2 = np.arange(s.N2) - (s.N2-1)//2
    def eval(s, tH, a0, b0):
        a = a0 + s.nuA*tH; b = b0 + s.nu2*tH
        E1 = np.exp(1j*np.outer(a, s.k1)); E2 = np.exp(1j*np.outer(b, s.k2))
        return np.einsum('ti,isj,tj->ts', E1, s.c, E2).real
def hill(e, jd):
    rM, vM = e.moon(jd); rS, vS = e.sun(jd)
    out = []
    for k in range(len(jd)):
        R = MU*rM[k] - rS[k]; V = MU*vM[k] - vS[k]; xh = R/np.linalg.norm(R); zh = np.cross(R, V); zh /= np.linalg.norm(zh)
        out.append(np.vstack([xh, np.cross(zh, xh), zh]))
    return rM, vM, out
def fit(e, q, planar, jd0, guess):
    jd = jd0 + np.linspace(-10, 10, 41); rM, vM, F = hill(e, jd)
    rH = np.array([B@r for r, B in zip(rM, F)])/LH; tH = (jd-jd0)*DAY/TSB; dims = 2 if planar else 3
    res = lambda th: (q.eval(tH, th[0], th[1])[:, :dims] - rH[:, :dims]).ravel()
    if guess is None:
        g = np.linspace(0, 2*np.pi, 37)[:-1]; best = None
        for a in g:
            for b in g:
                c = np.sum(res([a, b])**2)
                if best is None or c < best[0]: best = (c, a, b)
        guess = best[1:]
    s = least_squares(res, guess, method='lm')
    err = np.linalg.norm(s.fun.reshape(-1, dims), axis=1)*LH
    return np.mod(s.x, 2*np.pi), float(np.sqrt(np.mean(err**2)))
S0 = [1.760970177183320e-01, 0, 0, 0, 2.222954511784983e+00, 0]
def _hill(t, s):
    x, y, z, u, v, w = s; r3 = (x*x+y*y+z*z)**1.5
    return [u, v, w, 2*v+3*x-x/r3, -2*u-y/r3, -z-z/r3]
P_LVO = 2*np.pi/12.36874691
lvo = solve_ivp(_hill, (0, P_LVO), S0, rtol=1e-13, atol=1e-14, dense_output=True)
tt = np.linspace(0, P_LVO, 20001); YL = lvo.sol(tt); angL = np.arctan2(YL[1], YL[0])
def osc_f(e, jd):
    r, v = e.moon(np.array([jd])); r, v = r[0], v[0]; mu = GM_E + GM_M
    h = np.cross(r, v); ev = np.cross(v, h)/mu - r/np.linalg.norm(r)
    f = np.arctan2(np.dot(np.cross(ev, r), h)/np.linalg.norm(h), np.dot(ev, r))
    return np.mod(f, 2*np.pi)
qE, qI = Q('qpo_ecc.json'), Q('qpo_inc.json')
def table(e, jd0s, gE=None, gI=None):
    rows = []
    for jd0 in jd0s:
        (aE, bE), eE = fit(e, qE, True, jd0, gE); (aI, bI), eI = fit(e, qI, False, jd0, gI)
        dtH = DAY/TSB; gE = [aE + qE.nuA*dtH, bE + qE.nu2*dtH]; gI = [aI + qI.nuA*dtH, bI + qI.nu2*dtH]
        rM, vM, F = hill(e, np.array([jd0])); r = F[0]@rM[0]; ph = np.arctan2(r[1], r[0])
        k = np.argmin(np.abs(np.angle(np.exp(1j*(angL-ph)))))
        rows.append([round(float(osc_f(e, jd0)), 9), round(float(tt[k]/P_LVO), 7), round(float(aE), 9), round(float(bE), 9), round(float(aI), 9), round(float(bI), 9), round(eE), round(eI)])
    return rows
if __name__ == '__main__':
    P = json.load(open(D + 'phases.json')); jd0 = P['jd0']
    if sys.argv[1] == 'check':
        e = DE421(); ks = [0, 1, 2, 1000, 1001, 2287, 2288, 5000]
        # warm start as in the generator: the first day by grid search, the next from the previous day
        for k in ks:
            g = P['rows'][k-1] if k > 0 else None
            gE = None if g is None else [g[2] + qE.nuA*DAY/TSB, g[3] + qE.nu2*DAY/TSB]; gI = None if g is None else [g[4] + qI.nuA*DAY/TSB, g[5] + qI.nu2*DAY/TSB]
            new = table(e, [jd0 + k], gE, gI)[0]; old = P['rows'][k]
            d = [np.degrees(np.angle(np.exp(1j*(new[i]-old[i])))) for i in (0, 2, 3, 4, 5)] + [360*((new[1]-old[1]+0.5) % 1 - 0.5)]
            print(k, 'max |phase diff| vs stored %.2e deg' % max(abs(x) for x in d), ' f0 diff %.2e' % d[0], ' rms km', new[6:], old[6:])
    else:
        e = DE440(sys.argv[1])
        rows = table(e, [jd0 + k for k in range(len(P['rows']))])
        P['rows'] = rows; P['ephemeris'] = 'DE440 (de440s.bsp)'
        json.dump(P, open(sys.argv[2], 'w'))
        print('wrote', len(rows), 'rows')
