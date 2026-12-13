# Paper computations (CR3BP)

Numbers and figures for the manuscript, computed with the app's own engine (`src/core`), so the app and the paper
always agree. Two ways to run the same computation, with identical numbers (same chunks, seeds and run indices):

- **Transport statistics screen in the app** (button "6 · Transport statistics"): choose planar or out-of-plane, enter C values (or a range), Run. Results
  are saved on this computer automatically (browser storage) and survive reloads. Export the library to share it.
- **Command line**: `npm run paper:r2` with the settings in `paper/config.json`.

## Library file `edge_prob_all.json` (format version 3)

Random (Monte Carlo) samples of the flux measure, stored as counts per RUN. Every run has an id, and its samples come
from a seed derived from that id:

- The first run of an edge has the reproducible id `s1r0` (seed 1): anyone who computes an edge for the first time with
  the defaults gets exactly the same samples. A longer `s1r0` contains a shorter one (same chunks), so when two
  libraries both have `s1r0` the one with more samples is kept.
- Later runs get a random id (`x` + 8 hex digits), so runs from different people or computers are independent.
- Merging takes the union of runs by id: a run is counted once, however often files are merged.

How the data flows:

- The app ships `public/edge_prob_all.json` (from git). On start it merges that file with the runs saved in this
  browser, so everybody starts from the shared data and computes only if they want more.
- Transport statistics: "only C values without data" fills gaps; unchecked, it adds a new run (new samples) to every listed C.
- "export all (for git)": everything; commit it as `public/edge_prob_all.json`.
- "export my runs": only the runs computed in this browser; send it to be merged.
- "import + merge" is safe to repeat. "reset to git data" drops the local runs.
- Older files (version 1 or 2) are read and converted.

## The shipped library (v2)

`public/edge_prob_all.json` is computed from scratch with the current code: the 0.001 grid C = 3.25 ... 2.95, the
0.0001 grid within +-0.002 of every graph threshold (this includes the narrow G(6), 3.0121503 < C < 3.0125077), and
C = 3.1666; 5000 samples per directed edge, give up after 500 TU, first run `s1r0` (558 C in `paper/runs/C_list.txt`).
On Windows, from the repository folder:

1. `paper\runs\run_all.bat` runs the 8 parts (`paper/runs/config_1.json` ... `config_8.json`) at the same time, each
   in its own window; each part saves after every C in `paper/out/partN/`.
2. When all windows show `total ... s`: `paper\runs\merge.bat` merges the parts (`paper/merge.ts`), writes the tables
   in `paper/out/all/` and copies the library to `public/edge_prob_all.json`.
3. Commit `public/edge_prob_all.json` (`paper/out/` is not in git).

A part that stopped can be continued: in its config set `"merge": true` and remove the C values it already has.

## Figures

Every figure of the "AAS figures" tab (Transport statistics screen) has SVG and PNG buttons (PNG at 4x). Colorbars and regime legends are
drawn inside the exported figure. The CSV buttons export the numbers behind them.

## `paper/config.json`

| key | meaning |
| --- | --- |
| `C` | Jacobi constants |
| `mode` | `planar` or `spatial` (out-of-plane) |
| `zMax` | spatial only: limit on abs(z) (0 = the whole accessible range) |
| `samples` | samples per directed edge and run (4000: about 30 s per C on a laptop, planar) |
| `horizonTU` | give up after this many TU without a new region (default 500, 1 TU = 4.35 days); such samples are left out and reported |
| `runId` | id of the new runs (empty = random); an edge without data starts with `s1r0` |
| `merge` | `true`: add to `out/edge_prob_all.json` if it exists; `false`: new library |
| `out` | output folder |

Outputs in `out`: `edge_prob_all.json`, `edges_<mode>_C<C>.csv`, `edge_summary.csv`, `aas_figures.csv`, `summary.txt`.

## Definitions

- Section measure (flux at fixed C): planar `v cos(alpha) ds dalpha`; out-of-plane `v^2 cos(theta) dA dOmega` over
  the cylinder above each partition curve (symbols are those of the (x, y) projection). Flux values of the two modes
  have different units: compare within a mode.
- Closed region: trajectories that leave r = R_OUT (barycentric, x-y plane; `"rOut"` in the config, default 3.91: the Hill radius 3.909 rounded) end with an escape, written X_L*, X_T* or X_B*
  for the exterior region it leaves from (like the impacts E_C*, M_C*: a star marks the end of a trajectory); input
  edges `X* . X_*` (from the circle) and `E_C / M_C . neighbours` (launches from the surfaces, planar) supply the flux
  that comes in. `flux_balance.csv`: for every region j and outcome k, the flux carried from the entries of j,
  sum_i F(i . j) P(k | i . j), against the flux measured on that boundary (for an escape or an impact, the input edge
  k . j); `z` = deviation in standard errors.
- R_OUT sensitivity: `paper\runs\run_sens.bat` runs 5 C with R_OUT = 2.5 and 3.0 (`paper/out/sens_r2.5`, `sens_r3.0`); `npx tsx paper/compare_rout.ts`
  compares them with the main library. F(i . j) on the partition boundaries and the Earth and Moon rows should not change;
  the circle inflow 2 R ∫ v dθ, the exterior rows, w and h change.
- `P(k | i . j)`: probability that the next new region after crossing i . j is k (or an impact E_C* / M_C*, or an escape X_*). Each sample is followed until it enters a new region; samples that have not after the limit are left out (`unresolved`; 0.002% of the samples at the old 20 TU limit, none at 500 TU in tests).
- `H1 = H(k | edge)`, `H2 = H(k | previous region, edge)` [bits]; memory = H1 - H2.
- AAS 27-530 figures (Transport statistics tab "AAS figures", `aas_figures.csv`), transition-induced representation:
  - Fig. 7b: first graph regime in which each entry becomes active.
  - Fig. 11: Parry (maximal-entropy) matrix of the graph vs the flux-weighted matrix P_ij (next distinct region j
    after region i, flux-weighted over the edges into i; impacts in columns E_C, M_C; "stay" = no new region).
  - Fig. 8: both entropies are entropy rates of a measure on the same graph, h = sum_i q_i H(row i) [bits per
    transition]: Parry uses q = nu^2 and the Parry rows (exactly h_top = log2 lambda), the trajectories use the flux
    weights w_i (flux into i / total) and the trajectory rows. 2^h (effective branches per transition) is compared
    with lambda = 2^h_top (probability rows sum to 1, so their largest eigenvalue is always 1).
    Memory: the rows above average over the previous region (first order, like the paper's matrix). With one previous
    region remembered, h_mem = sum_e (F_e / F) H(P(. | e)) (dashed lines; the memory panel shows the rows by origin).
  - Fig. 9: entropy carried by each interface, the same formula for both measures:
    - q_i P_ij log2 P_ij - q_j P_ji log2 P_ji (grey: Parry, sums to h_top; blue: flux, sums to h minus impacts).
    The paper's Perron sensitivity 2 nu_i nu_j / (lambda ln 2) is available as an option (graph only).
  - Sinks (toggle, default on): E_C and M_C absorb trajectories; the graph values are then those of the graph
    without E_C, M_C. Off: the paper's reciprocal graph (reproduces h_tr 1.6942 ... 2.4641 bits).

## C_eff pilot

`npx tsx tests/ceff_pilot.ts 40` (see the header of that file).
