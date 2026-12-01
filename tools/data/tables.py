"""ephem440_YYYY.b64.txt: rows of Moon r, v (Float64, geocentric J2000, km, km/s) + Sun r, v (Float32), 1 h step,
from YYYY-01-01 0h TDB minus 130 d to 130 d after the year, DE440 (de440s.bsp)."""
import sys, base64, datetime as dt, numpy as np
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from eph import DE440
# usage: python tools/data/tables.py <de440s.bsp> public/data
e = DE440(sys.argv[1]); out = sys.argv[2]; JD2020 = 2458849.5
for year in [2011, 2012] + list(range(2020, 2036)):
    jd0 = JD2020 + (dt.date(year, 1, 1) - dt.date(2020, 1, 1)).days - 130
    n = int((130 + 366 + 130) * 24) + 1; jd = jd0 + np.arange(n) / 24.0
    rM, vM = e.moon(jd); rS, vS = e.sun(jd)
    rec = np.zeros(n, dtype=[('m', '<f8', 6), ('s', '<f4', 6)]); rec['m'] = np.c_[rM, vM]; rec['s'] = np.c_[rS, vS]
    open(f'{out}/ephem440_{year}.b64.txt', 'w').write(base64.b64encode(rec.tobytes()).decode())
    print(year, n, 'rows')
