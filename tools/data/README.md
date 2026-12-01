# App data from the JPL ephemeris (DE440)

The HFEM tables and the daily phase table are generated from `de440s.bsp` (JPL DE440, short version,
1849–2150; not stored in the repository). Requires `pip install jplephem numpy scipy`.

    python tools/data/tables.py <path>/de440s.bsp public/data      # ephem440_YYYY.b64.txt (2011–2012, 2020–2035)
    python tools/data/phases.py <path>/de440s.bsp public/data/phases.json

- `ephem440_YYYY.b64.txt`: base64 of hourly rows, Moon r, v (Float64) then Sun r, v (Float32), geocentric J2000,
  km and km/s, TDB, from 130 days before to 130 days after the year. Moon = (EMB→Moon) − (EMB→Earth);
  Sun = (SSB→Sun) − (SSB→EMB) − (EMB→Earth).
- `phases.json`: per day at 0h TDB, 2020–2035: f₀ (osculating true anomaly of the Moon, GM_E + GM_M), the
  HR4BP LVO phase (Hill-frame Moon–Earth direction matched on the variation orbit), and the QHR4BP fits
  θ₁, θ₂ (DataEcc, planar) and θ₃, θ₂ (DataInc, 3D) over ±10 days (41 samples, Levenberg–Marquardt).
- `python tools/data/phases.py check` reproduces the earlier DE421 table to ~1e-6° (needs `pip install de421`).

DE440 vs the earlier DE421 tables (2026): geocentric Moon position differs by ~4 m, the Sun by ~0.2 km; 400 HFEM
trajectories over 30 d on the Fig. 12 section give identical symbol sequences.
