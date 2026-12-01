"""Geocentric Moon and Sun from either DE421 (jplephem old API, the app's current tables) or a DE440 SPK."""
import numpy as np
DAY = 86400.0
class DE421:
    name = 'DE421'
    def __init__(self):
        from jplephem.ephem import Ephemeris
        import de421
        self.E = Ephemeris(de421); self.EMRAT = 81.30056907419062
    def moon(self, jd):
        p, v = self.E.position_and_velocity('moon', jd); return p.T, (v / DAY).T
    def sun(self, jd):
        emb = self.E.position('earthmoon', jd); moon = self.E.position('moon', jd)
        earth = emb - moon / (1 + self.EMRAT)
        s = (self.E.position('sun', jd) - earth).T
        s2e = self.E.position('earthmoon', jd + 1e-3) - self.E.position('moon', jd + 1e-3) / (1 + self.EMRAT)
        s2 = (self.E.position('sun', jd + 1e-3) - s2e).T
        return s, (s2 - s) / (1e-3 * DAY)   # same finite difference as the original generator
class DE440:
    name = 'DE440'
    def __init__(self, path):
        from jplephem.spk import SPK
        self.k = SPK.open(path)
    def _pv(self, c, t, jd):
        p, v = self.k[c, t].compute_and_differentiate(jd); return p.T, (v / DAY).T
    def moon(self, jd):
        pm, vm = self._pv(3, 301, jd); pe, ve = self._pv(3, 399, jd); return pm - pe, vm - ve
    def sun(self, jd):
        ps, vs = self._pv(0, 10, jd); pb, vb = self._pv(0, 3, jd); pe, ve = self._pv(3, 399, jd)
        return ps - pb - pe, vs - vb - ve
