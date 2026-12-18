# Symbolic Cislunar Designer

Interactive symbolic trajectory design for the Earth–Moon system.

**Run it online:** https://erau-star.github.io/Symbolic-Cislunar-Designer/

Developed by Seur Gi Jo · STAR Group, Embry-Riddle Aeronautical University.
This work is supported by the National Science Foundation under ERI Award CMMI-2501408 (PI: Dr. David Canales).

## Background
The app implements the symbolic framework of

> Jo, Sahin, and Canales, "Symbolic Dynamics of Cislunar Transport: Graphs, Entropy, and Trajectory
> Families," AAS 27-530, 37th AAS/AIAA Space Flight Mechanics Meeting, New Orleans, Louisiana,
> January 17–21, 2027.

A journal article on this program is in preparation.

The framework works like this:
- The Earth–Moon plane is divided into 14 regions, called *symbols*.
- A trajectory is encoded by the sequence of regions it visits, called its *word*. For example, E_R M_L M_T1 …
  is a trajectory that leaves the Earth region on the Moon side, enters the lunar region from the L1 side and
  moves to the upper-left lunar sub-region.
- Which transitions are possible depends on the Jacobi constant C. For each energy regime they form a directed
  graph, G(1) … G(9).
- On a section (a boundary between two regions), the initial conditions that produce the same word form
  connected regions. This is the *symbolic map*. A trajectory family is a class of words, and its region on the
  map shows where that family can be reached and how robust it is.

The app turns this into a design workflow:

1. choose the word you want;
2. map where on the section it is realized;
3. open, inspect and fine-tune a trajectory;
4. modify it with impulsive maneuvers, and see how each Δv changes the word.

It covers six dynamical models, from the CR3BP to a full ephemeris model, and it can read real mission
ephemerides. A flown trajectory (for example Artemis I) can therefore be placed on the same maps and redesigned
from its real state.

All computation runs in the browser, using Web Workers for the maps. Nothing is sent to a server. Results are
cached in the browser, so a map you have computed once opens instantly the next time.

---

## Contents
- [Quick start](#quick-start)
- [The symbolic partition](#the-symbolic-partition)
- [Using the app](#using-the-app)
- [Transport statistics](#6--transport-statistics)
- [Publication figures](#publication-figures)
- [Notation](#notation)
- [Dynamical models](#dynamical-models)
- [Real missions](#real-missions)
- [How it works](#how-it-works)
- [Code map](#code-map)
- [Validation and tests](#validation-and-tests)
- [License](#license)

## Quick start
The online version needs nothing but a modern browser (Chrome, Edge, Firefox or Safari). A desktop screen is
recommended.

To run it locally (Node.js 18 or later, 22 recommended):
```
npm install
npm run dev        # development server, http://localhost:5173
npm run build      # type check + static site in dist/
npm run preview    # serve the built site, http://localhost:4173
```

## The symbolic partition
Everything is in the Earth–Moon rotating frame (CR3BP units: 1 = Earth–Moon distance, 1 TU ≈ 4.348 days,
μ = 0.0121537).

| family | symbols | where |
|---|---|---|
| Lunar | M_L, M_T1, M_T2, M_B1, M_B2, M_R | inside the lunar ellipse (semi-axes 0.3275 × 0.4945 around the Moon) |
| Lunar | M_C | the cylinder of the lunar radius around the Moon (z-axis) |
| Earth | E_T, E_B, E_R | inside the circle through L3, L4 and L5, outside the lunar ellipse |
| Earth | E_C | the cylinder of the Earth radius around the Earth (z-axis) |
| Exterior | X_L, X_T, X_B | outside that circle |

The sub-regions are split as follows:
- **Lunar**: M_L is left of x_L1 and M_R is right of x_L2. Between L1 and L2 the ellipse is split at the Moon's
  x into the upper pair (M_T1, M_T2) and the lower pair (M_B1, M_B2).
- **Earth**: E_R is a wedge from the Earth toward the Moon. E_T is the rest of the upper half and E_B the rest
  of the lower half.
- **Exterior**: X_L is behind the Earth. X_T is the rest of the upper half and X_B the rest of the lower half.

M_L and M_R only exist once the L1 or L2 neck is open (C below C_L1 or C_L2). Above that, those points belong
to the Earth or exterior regions.

As C decreases, more transitions open. The thresholds between the graph regimes G(1) … G(9) are C_L1, C_L2,
3.1330708, 3.0309277, 3.0125077, C_L3, 3.0051828 and 2.9928182. Each is the C at which two regions of the
trajectory classifier first touch, so trajectory words never use an edge the graph does not have. A detached pocket
of a lunar quadrant belongs to the lunar region it touches (M_T2 pocket -> M_R for 3.1330708 < C <= 3.1590742,
M_T1 pocket -> M_T2 for 3.0309277 < C <= 3.040518; B rows by symmetry); the trajectory classifier and the map
use the same rule. Below that the plane is fully connected. The app allows
C down to 0.

**Coarse alphabet.** The paper's section maps merge M_T1 and M_B1 into M_1, and M_T2 and M_B2 into M_2. Maps
can use either this coarse alphabet or the fine one.

## Using the app
A start screen comes first; click the logo or **Start** to begin. The logo in the header takes you back to it.
The header also holds the five screens, the **Missions** panel and **Save** / **Open…** (Open also reads the
settings files saved with figures, see [Publication figures](#publication-figures)). A status bar at the
bottom shows the current word, C and the regime.

**Save / Open…** keep a whole design in one JSON file and bring it back as it was:
- the word, the dot (time zero), C, the section piece and whether it is joined, the screen and the Regions / Graph
  view;
- the model switches, the epoch, hand-set phases, the horizon, z / ψ₃ and the IC mapping, fine or coarse
  symbols, the color setting and the Earth-return radius;
- the map window, the picked point and every maneuver of screen 5;
- the mission: a built-in mission by its name (downloaded and processed again on opening), a loaded file with its
  text, plus the detection threshold, the crossing in use and the overlay / fit switches.

Maneuver-plan and trajectory JSON files from screens 4 and 5 are exports only; Open refuses them.

### 1 · Word
Here you choose the energy and the word.
- **Jacobi constant C**:
  - The slider is split: its upper 80 % covers 3.25 to 2.95, where the regime changes happen, and the lower 20 %
    covers 2.95 to 0.
  - You can also type a value.
  - The zero-velocity curves (forbidden regions) and the regime thresholds update live.
- **Two views**:
  - the partition in the plane;
  - the symbolic graph of the current regime, where nodes are symbols and arrows are allowed transitions.
- **Building a word**: tap regions or nodes to build the word. Only transitions allowed at the current C can be
  added. You can remove the last symbol (Undo) or start over (Clear).
- **E_C and M_C**: cylinders of the Earth and Moon radii (along z). In the plane, entering one is an impact; the
  trajectory ends there and the symbol is starred (E_C*, M_C*). An out-of-plane trajectory can pass through a
  cylinder over a pole without hitting the body and go on, so E_C and M_C are ordinary symbols of a word and
  can be followed by others. The star tells the two cases apart.
- **The section**: the transition into one symbol of the word is the section where the design starts. By
  default it is the first transition. Tap a later symbol in the word bar to move this point. It is shown by the
  dot of symbolic dynamics, placed before the symbol entered at time zero: `E_R . M_L M_B1 M_B2` starts on the
  E_R . M_L section. Symbols after the dot are matched forward in time, and symbols before it are matched by
  backward propagation.

### 2 · Symbolic map
Here you see which initial conditions on the section realize the word.
- **Section**: any non-impact edge of the graph can be the section. Each edge belongs to one of these boundary
  curves:

  | boundary | coordinate |
  |---|---|
  | the lunar ellipse | angle ψ₁ |
  | the L3–L4–L5 circle | angle ψ₁ |
  | the lines x = x_L1, x_Moon, x_L2 and 0 | position s |
  | the line y = 0 | position s |
  | the Earth–L4 and Earth–L5 rays | position s |

  Only the pieces of the curve that separate the two regions and are accessible at C are used. Velocities are
  sampled pointing into the target region, with speed from C.
- **Joined sections** (on by default): the section piece is extended along its boundary by the neighboring
  pieces that lead into the same region from other regions. For example X_T . M_R and X_B . M_R meet at
  ψ₁ = 0° on the lunar ellipse, and M_T1 . M_L and M_B1 . M_L meet at y = 0 on x = x_L1. One map covers all the
  parts:
  - a dashed line marks where the source region changes, and each part is labeled on top (e.g. X_B . M_R);
  - each part keeps its own first symbol, and classes are colored by what follows it, so a family keeps one
    color across the line;
  - in "Your word" mode the first symbol matches whichever part a point starts in;
  - the checkbox under the map turns the joining off.
- **Axes**:
  - the default map is (ψ₁ or s, ψ₂);
  - a *slice* fixes z and ψ₃ for a spatial (3D) section;
  - the (z, ψ₃) map fixes the section point and varies height and out-of-plane angle.
- **Color by** (one setting, shared with screen 3):
  - **your word**: the number of symbols of your word that the trajectory realizes, before and after the
    section;
  - **class**: the class of word that each point produces, each class its own, most different color;
  - **class by ending**: the same classes, colored by where they end (E red, E_C* dark red, M gray or blue,
    X yellow, ⊕ green);
  - for the class colors: how many classes get their own color, and whether to group them by the first n
    symbols; the lunar alphabet (fine M_T1 / M_B1 or the paper's M_1 / M_2) sits next to it.
  - A class keeps its color for the whole session, so maps from different models or epochs compare
    directly. Thin class-boundary lines can be shown.
- **Adaptive refinement**:
  - The map is computed on a coarse grid first.
  - Only the blocks whose corners give different words are refined, level by level, so boundaries are sharp
    without computing every pixel.
  - Each level is saved in the browser (IndexedDB).
- **Navigation**:
  - type the window limits, or draw a zoom box;
  - zoom out, or go back to the previous view;
  - zooming has no practical limit: the window keeps about three significant digits of its size, down to
    spans of about 10⁻⁹ (degrees or ndim), and the axis labels gain decimals as you zoom;
  - the map keeps its place when you switch modes.
- **3D volume**:
  - a stack of maps, one per layer of ψ₃ (or z): 7, 13 or 25 layers at 49² or 97² points each;
  - shown as voxels, either as *boundaries* (voxels whose class differs from a neighbor) or as a *cloud*;
  - the selected layer is drawn as a plane and as the 2D map below;
  - click a voxel to open its trajectory.
- **Missions**: when a mission is loaded, its crossings of the current section edge are drawn as purple
  diamonds. Hover over one for its date and C.
- Click any point on the map to open its trajectory on screen 4.
- **Points** (several initial conditions side by side): switch the tap to "tap adds a point" and tap up to nine
  points; each gets a number and a color on the map. The list gives each point's actual word, whether it
  realizes your word (✓, or how many symbols match and where it diverges) and when the word is complete; a
  small view overlays their trajectories (until the word is complete + 3 d, or the whole horizon).
  **Auto: 3 points in your word's region** places three points inside the region that realizes your word:
  columns at 1/6, 1/2 and 5/6 of its ψ₁ extent, in each the middle of the cells whose ±2 neighbors also
  realize it. **Export map + trajectories…** saves the map with the numbered points and their trajectories with
  their words as one figure (side by side at 150 mm or wider, else stacked); its settings file lists the points
  and their reference trajectories. The points are kept by Save / Open.
- **White and striped cells**: white is forbidden (no speed at this C: next to the zero-velocity curve, off the
  plane for z ≠ 0, or everywhere the "energy" IC mapping lowers the speed). Striped cells have a velocity
  pointing away from the target, so they are not trajectories into it; on a curved boundary (the lunar
  ellipse, the L3–L4–L5 circle) this band moves with ψ₁ and is wide on long joined sections. A note under the
  legend says which applies.

### 3 · Perturbations
Here you see how the symbolic map of screen 2 changes with the dynamical model, the epoch, a phase angle, the
Jacobi constant C, the out-of-plane angle ψ₃ or the height z.
- **Compare**: choose one axis. Eight panels by default (two rows of four); edit the list to add or remove.
  - **models**: any of the six models at the current epoch.
  - **epochs**: one model at offsets in days from the epoch (default 0 … 24.5 d in 3.5 d steps, about one lunar
    month).
  - **phases**: one phase angle of a model set by hand, the other angles at the epoch's values: f₀ (ER3BP), θ₂
    (HR4BP), θ₁ or θ₂ (QHR4BP eccentricity), θ₃ or θ₂ (QHR4BP inclination); default 0° … 315° in 45° steps.
  - **C**: one model at offsets ΔC from the C of the word screen (default −0.03 … +0.02; the reference is
    ΔC = 0). Each panel uses the partition and the speed of its own C on the same section curve and window, so
    a larger C shows the accessible part shrinking (white) and the families moving; the panel title gives
    the regime G⁽ᵏ⁾ and warns when the word is not admissible at that C.
  - **ψ₃** or **z**: one model at the listed values.
- **Panels**: the same section, C (except on the C axis), word, window, horizon and Earth-return radius as screen 2, at 97 × 97 or
  193 × 193. They are computed one after the other and kept in the device cache. A class has the same color in
  every panel.
- **Reference and differences**: the reference panel (CR3BP, or the value 0, or any panel you choose) is
  outlined. "difference" colors each cell red where its class differs from the reference, gray where it is the
  same.
- **Numbers** (forbidden and striped cells are left out):
  - a bar chart of the share of the accessible section that keeps the reference class;
  - a table of the area of the reference panel's main classes in every panel.
- **Effective C** (any axis except C): every panel is also matched against a *ladder* of maps of one model at
  other Jacobi constants, C + ΔC (default ΔC −0.02 … +0.02). The ladder model is either the **CR3BP** or the
  **reference panel** (its model, epoch and phases), so the comparison works both ways: a QHR4BP phase scan
  read on a CR3BP energy ladder, or the CR3BP panel read on a QHR4BP ladder.
  - Agreement of a panel with a ladder map: the share of the cells where at least one of the two maps has a
    trajectory into the target whose class is the same in both (a cell accessible in one map and forbidden in
    the other disagrees). Classes follow the "Color by" setting (your word, class words, depth).
  - **C_eff** of a panel is the ladder C with the highest agreement, refined by a parabola through the best
    three; ΔC_eff > 0 reads as a lower energy. A flag marks a best match at the end of the ladder.
  - Shown: C_eff under every panel title; ΔC_eff along the panels (e.g. C_eff(θ₁)); the agreement curves against
    ΔC; a table with C_eff, the best agreement, the agreement at ΔC = 0 and the gain (how much a change of
    energy explains). **vs C_eff** colors every panel against its own best ladder map: what is left after the
    energy change.
  - The ladder maps are computed after the panels and kept in the cache; the CSV, the figure settings file and
    the saved design carry the ladder and the curves. Agreement is dominated by the largest class, so narrow the
    window on screen 2 to the families you want to compare.
- **Colors**: the same "Color by" setting as screen 2 (your word, class, class by ending).
- **Phases**: each panel shows its model's phase angles at its epoch (f₀, θ₁, θ₂, θ₃), so an epoch comparison
  shows how the geometry moves.
- **Point inspector**: click any panel. It lists the word of that point in every panel and draws the
  trajectories of all panels together in the rotating frame, each in its own color, with how each one ends.
  - **✓ Apply this point** makes it the point of the symbolic map, the trajectory and the maneuver screens.
  - **Apply with \<panel\>** also switches the model, the epoch, C and z / ψ₃ to that panel's.
- **Export**: the panels with their titles and legend as a PNG, and the numbers as a CSV.

Examples (Fig. 12 window, C = 3.1666, 97 × 97):
- share of the section with the same class as the CR3BP: HR4BP 75 %, QHR4BP-i 73 %, ER3BP 37 %, QHR4BP-e 38 %,
  HFEM 38 %. The lunar eccentricity dominates and the Sun is a smaller correction.
- QHR4BP-e with θ₁ from 0° to 315° (θ₂ = 31.8°): the share that keeps the θ₁ = 0° class falls from 94 % (315°)
  and 85 % (45°) to 52 % at 180°, so θ₁ (the phase along the eccentric lunar orbit) moves the families
  strongly.

### 4 · Trajectory
Here you look at the trajectory and adjust it.
- **Views**:
  - **Rotating**: the trajectory over the partition.
  - **Side (x–z)**: the out-of-plane motion.
  - **Inertial**: Earth-centered, in the epoch's Earth–Moon plane.
  - **3D** (three.js): the trajectory colored by region, the zero-velocity surface, the section, the lunar
    ellipse cylinder and the L3–L4–L5 circle. In the inertial frame it also shows the Moon's path and the Sun
    direction. Cameras: 3D, x–y, x–z or y–z; centered on the Earth–Moon system (default) or on the Moon.
- **Word timeline**: every symbol with its time. Symbols before the dot (time zero) come from backward propagation. Clicking
  a symbol jumps the time slider there.
- **Fine-tune**:
  - a small symbolic map around the point, zoomed ×1 to ×1024 relative to the main map; it is recomputed
    (33 × 33 adaptive) whenever the point, the zoom, z or ψ₃ changes; drag on it to move the point;
  - −/+ nudges for ψ₁ / s, ψ₂, z and ψ₃ with a step slider from 1° down to 10⁻¹⁰° for angles (10⁻² to 10⁻¹²
    for lengths). Finer steps are not meaningful: the integrator's relative tolerance is 10⁻¹⁰, and near
    ψ₁ = 190° a double-precision number resolves only about 3 × 10⁻¹⁴°;
  - or type exact values.

  The trajectory updates live.
- **Export**: the initial condition (section coordinates, model state, model, epoch) can be exported.

### 5 · Maneuvers
Here you add impulsive burns to the trajectory from screen 4 and see how they change the word.
- **Burns**:
  - each burn has a time in days from the section crossing, from −horizon to +horizon;
  - a magnitude |Δv| in m/s;
  - an in-plane direction α and an out-of-plane angle β;
  - a frame: VNB about the Moon, VNB about the Earth, or the rotating frame.
  - Values can be typed, set with sliders, or changed with −/+ buttons. The "−/+ button size" sets how much one
    press changes |Δv| and the angles.
  - Any number of burns; each can be switched off.
- **Each burn changes either the future or the past**, chosen in its own card:
  - **changes the future →**: the state before the burn is kept, and the trajectory after it is propagated from
    (state + Δv).
  - **← changes the past**: the state after the burn is kept, and the trajectory before it is propagated
    backward from (state − Δv).
- **Burns are applied in the order they are made** (Δv1, Δv2, …). Each one acts on the trajectory left by the
  burns before it. Editing a burn re-applies the later ones on top of it.
- **Designing a burn**:
  1. Move the time slider. With no burn selected, the Δv map shows what a new burn at that time would do.
     "Next burn" chooses whether it changes the future or the past.
  2. Click the map, or press **+ New Δv**, to place a draft burn. While it is a draft, its time follows the time
     slider, so you can look for the best place to burn. You can also switch its side and set |Δv|, α and β.
  3. Press **Done** to fix it. The map then follows the time slider again, ready for the next burn.
  4. Click a burn (its card or its mark on the timeline) to see its own Δv map again and edit it. **Close** goes
     back to the map for a new burn.
- **Feedback**:
  - the trajectory is re-propagated on every change, in about 1–5 ms (CR3BP) to 10–35 ms (HFEM);
  - you see the trajectory without burns, the new word with the changed symbols outlined, the total Δv, and
    C before and after each burn.
- **Δv map**: a symbolic map over (α, |Δv|) at fixed β, or over (α, β) at fixed |Δv|.
  - The burns made before this one are applied; later ones are ignored. The map therefore shows what this one
    burn can do on the trajectory it acts on.
  - Colors: the word after the burn, for a burn that changes the future, or the word before it, read backward,
    for one that changes the past. For a burn after the section that changes the future, the map can also show
    how much of your word the whole trajectory realizes.
  - **colors by next symbol** (default): a class takes the region color of the first symbol after the burn
    (Earth red, Moon blue, exterior yellow, in the shade of that region), mixed a quarter of the way toward the
    symbol after it and toward the realm the word reaches later when it leaves that realm (e.g. an Earth-side
    word that later visits the Moon turns violet). Classes that share all three are lighter or darker shades;
    impacts are darker. Colors stay with a class for the session, so maps at different times and burns can be
    compared. **distinct** gives one categorical color per class.
  - Click or drag on the map to set the burn.
- **Real missions**: maneuvers loaded from a mission are applied outwards from the section. Burns after the
  crossing change the future and burns before it change the past.
- **Export**: the plan as JSON (order, side, burn times, Δv in the chosen frame, rotating and inertial components,
  model states and C before and after each burn).

### 6 · Transport statistics
How likely each transition of the symbolic graph is, in the planar or out-of-plane CR3BP, and how this compares
with the graph's maximum-entropy (Parry) reference of AAS 27-530.
- **Flux measure**: every directed edge i . j of the graph is a section; its states are sampled with the flux
  weight (planar v cos α ds dα; out-of-plane v² cos θ dA dΩ) and followed until they enter a new region k, hit
  E_C / M_C, or leave the interaction region. Samples that have not done any of these after the limit (default
  500 TU) are left out and reported as unresolved.
- **Closed interaction region** (since v2.1): the exterior regions are unbounded, so the region is closed at the
  circle r = R_OUT about the barycenter, by default the Hill radius of the Earth–Moon system with respect to the Sun,
  R_HILL = a (G(M_E + M_M) / 3GM_S)^(1/3) = 1 502 669 km = 3.909 Earth–Moon distances, used rounded to 3.91, where the solar tide equals the Earth's attraction and the CR3BP ceases to apply (libraries
  before v2.3 used 2.5; the structure of the partition ends at r ≈ 1.32). R_OUT is stored in the library file; a new
  library can use another value (Lab field "closed region r ≤ R_OUT", or `"rOut"` in a paper config), and libraries
  with different R_OUT are not merged. The boundary fluxes F(i . j) and the Earth and Moon rows do not depend on R_OUT;
  the inflow through the circle, 2 R ∫ v dθ, does, and with it the exterior rows, the weights w and the entropy rate h. Leaving it is an outcome, written with a star like an impact: X_L*, X_T*, X_B* for the
  exterior region it leaves from (E_C*, M_C*: impacts; a star marks the end of a trajectory; in the matrix one column
  X*). Where trajectories leave, others come in with the same flux, so the inputs are sampled as edges too: X* . X_L /
  X_T / X_B from the circle, and
  launches E_C . E_T / E_B / E_R and M_C . M_T1 / M_T2 / M_B1 / M_B2 from the body surfaces (planar). Section
  pieces stop exactly at R_OUT, the Earth rays start at the Earth's surface, the pieces next to a body reach its
  surface, and every other piece end is located by bisection (not on the 0.05° / 0.001 scan grid). Along the
  trajectories, a step that changes the region is sub-sampled (16 points, cubic Hermite), so a thin corner crossed
  within one step (e.g. M_R next to the ellipse at x = x_L2) is recorded, and steps near a body are limited so that
  none jumps over it. These refinements are used by the statistics only; the maps are unchanged.
  With all inputs, the flux into every region equals the flux out of it, so the row weights are true arrival shares;
  **flux balance** (CSV, and `flux_balance.csv` of `npm run paper:r2`) checks this for every region and outcome, and
  `npx tsx tests/flux_balance.ts <C> <samples>` prints it (all pairs within ~2–3 sigma at C = 3.2, 3.11, 3.0124, 3.0,
  2.96). Library files of earlier versions (open exterior) are refused.
- **Terminal symbols are vertices** (since v2.4): E_C*, M_C* (impacts and launches) and X* (leaving and entering
  r = R_OUT) are where trajectories end and where others begin, with the same flux, so each is a vertex with
  reciprocal edges: E_C* – E_T / E_B / E_R, M_C* – M_T1 / M_T2 / M_B1 / M_B2, X* – X_L / X_T / X_B (every regime). In
  planar motion E_C and M_C are entered only by impact, so they are E_C* and M_C*: the planar graph has 12 regions and
  3 terminal symbols, 15 vertices, and is irreducible and mixing from G(3) on (A^n > 0 for n ≥ 7 in G(3), n ≥ 3 in
  G(9)). There are no sinks. The Parry chain and h_top use this graph (the AAS 27-530 graph, without X*, is drawn
  dashed for comparison); the row of a terminal symbol in the flux-weighted matrix is the share of the new
  trajectories that start into each neighbour (input edges), whatever the previous trajectory did.
- **Results**: P(k | i . j) per edge, the one-step matrix P(next | current vertex), first- and second-order
  entropies (memory), and the AAS figures redone with the data (Fig. 7b regimes, Fig. 11 Parry vs flux, Fig. 8
  entropy rates, Fig. 9 interface entropy), each with SVG / PNG / CSV.
- **Data**: the app ships `public/edge_prob_all.json` (planar CR3BP, C = 3.25 … 2.95) and merges it with the runs
  computed in this browser. Only the runs computed here are saved on this computer, so a new shipped file replaces
  the old one completely. Runs have ids, so files can be merged in any order. "export all (for git)" writes the file
  to commit; "reset to git data" drops the local runs.
- **On the graph** (screen 1, Graph view): the **P** button draws the probabilities at the nearest C with data.
- The same computation runs from the command line: `npm run paper:r2` (see `paper/README.md`).

### Model box (screens 2–5)
- Perturbation switches choose the model (see [Dynamical models](#dynamical-models)).
- **Earth return** (off by default): LEO (6,578 km), GEO (42,164 km) or a typed radius. A trajectory that comes
  back inside that 3D distance from the Earth ends there and its word gets a ⊕ (green in "class by ending"
  colors). The 14 regions and the words before the return are unchanged, so the default maps stay as they were.
  With a radius set, every map trajectory runs until it returns, hits a body or reaches the horizon, so maps take
  longer. Applies to the symbolic map, the trajectory, the maneuver plan and the Δv map.
- The epoch (date and time) sets the model's phase angles, or the ephemeris for HFEM. Buttons step it by ±1 or
  ±7 days.
- In ER3BP, HR4BP and the QHR4BP models the phase angles (f₀, θ₁, θ₂, θ₃) can also be set by hand with sliders.
  Each set of phases is cached as its own map.
- **Closest real epoch**: searches 2020–2035 for the date whose phase angles are closest to the hand-set ones.
  HFEM can then be run with about the same geometry.
- **θ → epoch** (in every model): set target values for any of θ₁ (eccentricity phase), θ₂ (Sun phase), θ₃
  (nodal phase) and f₀, and a year range; the app lists the six real dates whose angles are jointly closest
  (at least 3 days apart, ranked by the RMS angle error, with the largest error). The table is scanned every 2 h
  and each minimum refined to about a minute. The angles turn at different rates, so they rarely line up
  exactly: θ₁ = θ₂ = θ₃ = 0 is best met on 2020-04-07 12:14 TDB (RMS 6.2°, max 8.4°), then 2020-03-10 and
  2025-12-04. "Use" sets the epoch and switches hand-set angles off, so every model, HFEM included, runs at that
  date.

## Publication figures
**Export figure…** (screen 1 regions or graph, screen 2, screen 3 panels and its point trajectories, screen 4)
draws the figure again, without buttons or menus:
- **PDF** for the paper (Overleaf: `\includegraphics{file.pdf}`), **SVG** to edit in Inkscape / Illustrator,
  **PNG** at 300, 600 or 1200 dpi for slides.
- Axes, ticks, text, legend, section dividers and part labels, class boundary lines, mission crossings, region
  boundaries, bodies and trajectories are **vector**. The map cells (and the region colors of a trajectory
  figure) are an embedded image, upscaled without smoothing, so cell edges stay sharp in every viewer.
- Width 88 mm (single column), 120 mm or 180 mm (double column) or custom; font size 5–10 pt (7 pt default);
  legend right, below or none; optional title (usually the caption belongs in the paper). The font is
  Liberation Sans (metric-compatible with Arial, SIL Open Font License, embedded in the PDF).
- Map legends (screen 2, the screen-3 panels, map + trajectories): **Map colors** "as on screen" or "every class
  its own color" (no "Other", whatever the screen's class count; class coloring only); **Legend lists** 5–30 or
  all classes, always the largest ones by area; **ordered by** area, color (red, orange, yellow, green, blue,
  purple, then grays) or name. Classes that are colored but not listed are counted in a note. Legends are filled
  column by column.
- Trajectory figures: Earth–Moon view, Moon view or a view fitted to the trajectory; region colors full, pale
  or none; region names on or off. Past (backward) parts are dashed.

**Figure recipes.** A multi-panel paper figure can be scripted with the same engine and renderer. `tools/figure1.ts`
makes Figure 1 (a: regions and symbols; b: the required word and the start section on the symbolic graph; c:
the symbolic map of the section with the initial conditions that realize the word and three representative
points; d: their trajectories with their actual words). Run `npx vite`, open `/tools/figure1.html` and press
the button: it writes the figure as PDF, PNG and SVG plus its settings file (spec, results and reference
trajectories). The parameters are presets at the top of the file, chosen with `?preset=` (`loop`, the default: CR3BP, C = 3.11,
E_R . M_L M_B1 M_B2 M_T2 M_T1 M_L E_R, one loop around the Moon and back to the Earth side;
`transfer`: C = 3.06, E_R . M_L M_B1 M_B2 M_R X_B). Without fixed columns the three points follow the
same rule as "Auto" on screen 2. Check the recipes with `npx tsc -p tsconfig.tools.json`.

**Settings file.** With every figure the app can save `<name>.json` next to it. It is a full design file (Open…
reads it) plus:
- `summary`: model, epoch (TDB) and phase angles (hand-set ones too), C_ref, the section edge and boundary
  with its range (and the joined parts), the required word (future and past), z, ψ₃, the IC mapping, horizon,
  Earth-return radius, symbols, app version;
- `figure`: the figure type, file, format and style, the map window (ψ₁ / s and ψ₂, or z and ψ₃), the
  resolution (grid, base, levels), the color setting, app and engine versions, and for screen 3 every panel
  (model, epoch, C, z, ψ₃, phases, % same);
- `class_colors`: the session's class colors, so a reopened figure has the same colors;
- `results` (optional): the computed maps. Opening the file puts them in the device cache, so the figure
  appears without recomputing (screen 3 recomputes its panels from that cache automatically);
- `reference_trajectories` (optional): the picked point and up to eight points next to class boundaries (screen
  2), or the inspected point in every panel (screen 3), each with its section state, the model's initial
  state, the word with entry times, how it ends, the final model state and up to ~400 samples (pulsating
  position and Earth-centered inertial position in km), forward and backward. Units are written in the
  file. This is the input for an independent check, e.g. propagating the same initial states with MATLAB /
  MEX and comparing the symbol order and the states.

## Notation
Symbol sequences follow symbolic dynamics: symbols are separated by spaces, without arrows, and the dot stands
before x₀, the region entered at time zero (… x₋₂ x₋₁ . x₀ x₁ x₂ …). A section is written by its two sides,
`E_R . M_L`; a class word of the map, `E_R . M_L M_B1 M_B2 M_R X_B`. A star marks a terminal symbol, where a
trajectory ends and another begins (impacts and launches E_C*, M_C*; leaving and entering r = R_OUT X*, written X_L*,
X_T*, X_B* for the exterior region it leaves from).

| symbol | meaning |
|---|---|
| ψ₁ | position angle on a curved section boundary (lunar ellipse, L3–L4–L5 circle) [deg] |
| s | coordinate along a straight section boundary (x = const, y = 0, Earth–L4/L5 rays) [ndim] |
| ψ₂ | in-plane velocity angle, from +x in the rotating frame [deg] |
| z | height of the section point above the Earth–Moon plane [ndim] |
| ψ₃ | out-of-plane velocity angle (elevation above the Earth–Moon plane) [deg] |
| θ₁, θ₂, θ₃, f₀ | epoch phase angles of the perturbation models (QPO angles, ER3BP true anomaly) |
| C | Jacobi constant (other models: the CR3BP-equivalent value at the section) |
| \|Δv\|, α, β | burn magnitude [m/s], in-plane direction, out-of-plane angle [deg] |

Burn directions:

| frame | α | β |
|---|---|---|
| VNB | measured from V toward B (0° prograde, 90° outward, 180° retrograde) | toward N, the orbit normal |
| rotating | measured from +x toward +y | toward +z |

In VNB, V is the velocity relative to the body (Moon or Earth), N is the orbit normal, and B = V × N.

## Dynamical models
| switch | model | phase set by the epoch |
|---|---|---|
| none | CR3BP | none |
| Moon eccentricity | ER3BP | f₀ (Moon's true anomaly) |
| Sun | HR4BP (bicircular) | θ₂ (Sun angle) |
| Sun + eccentricity | QHR4BP (eccentricity data) | θ₁, θ₂ |
| Sun + inclination | QHR4BP (inclination data) | θ₃, θ₂ |
| full ephemeris | HFEM: Earth, Moon and Sun point masses, JPL DE440 | ephemeris |

- **Phases**: for each epoch (TDB) the phases come from `public/data/phases.json`. These are the same per-epoch
  fits as the Python/MATLAB pipeline. The QHR4BP quasi-periodic data are in `qpo_ecc.json` and `qpo_inc.json`.
- **HFEM**: uses hourly JPL DE440 tables, `public/data/ephem440_YYYY.b64.txt` (Moon in Float64, Sun in Float32), for 2011–2012 and 2020–2035; see `tools/data/README.md`.
  It can be built over any span inside them.
- **Same section point in every model**: section states use the "same position + instantaneous angular rate"
  convention in the pulsating instantaneous Earth–Moon frame. A point (ψ₁ or s, ψ₂, z, ψ₃, C) therefore means
  the same physical state in every model, and maps from different models can be compared directly.
- **Words in non-CR3BP models**: the trajectory is classified with the CR3BP partition. C is the CR3BP-equivalent
  value at the section.

## Real missions
**Missions** (header) loads a mission:
- **Built in**: Artemis I and Artemis II (NASA/JSC OEM files in `public/data/missions`).
- **Load a file…**: any CCSDS OEM or JPL Horizons vector table.
- **✕ Remove mission** unloads it: its trajectory, the crossing marks and the section link go away; the word, the
  point and the maneuvers stay.
  - Earth- or Moon-centered, in km and km/s.
  - Time in UTC, TAI, TT or TDB (leap seconds are handled).
  - For Horizons, ask for a vector table (position and velocity) of the spacecraft with the Earth or the Moon
    as the center.

The states are converted to geocentric TDB and then to the app's pulsating Earth–Moon frame. For the mission,
the panel then shows:
- **Symbolic word**: each sample is classified at its own C. The crossing times are refined by Hermite
  interpolation and bisection.
- **Crossings**: every boundary crossing with its date, edge, C and section coordinates (ψ₁ or s, ψ₂, z, ψ₃).
  Filter them by "into the lunar region", "usable as a section" or "all".
  - **Use** on a crossing sets C, the word, the section point, HFEM and the epoch (to the second) from it.
  - Screens 2–5 then start from the real state. Optionally, the mission's maneuvers are loaded into screen 5.
  - The real trajectory is drawn in purple for comparison.
- **Maneuvers found**:
  - Detection: velocity jumps against HFEM propagation between consecutive samples. A jump counts when it is
    above a threshold (default 1 m/s) and above 8× the local median. A finite burn spanning several samples
    becomes one impulse at its middle. The threshold can be changed and the detection re-run.
  - Clicking a maneuver opens screen 5 at it, with its Δv map and the executed Δv marked.
  - **Fit to the real trajectory** (default on): the detected impulses alone drift away, because the
    point-mass model differs from the real dynamics and a finite burn is not an impulse. So each burn is
    re-solved by Newton iteration in the app's own model, so that the trajectory passes through the real
    position:
    - up to 2 days after the burn, for a burn after the section;
    - up to 2 days before the burn, for a burn before the section.

    A burn with no real data to aim at is switched off.
  - Artemis I with fitted burns stays within a few tens of km of the flown trajectory over three weeks.
    Artemis II stays within 1 km over 5 days.

Limits:
- Samples close to the Earth, or in low lunar orbit, are dominated by effects the model does not include
  (atmosphere, Earth oblateness, lunar gravity field). Maneuvers detected there are not reliable; raise the
  threshold.
- Artemis I ends with "Earth impact" in the model because re-entry is atmospheric.

## How it works
- **Partition** (`partition.ts`, `symbols.ts`):
  - `classify(x, y, C)` returns one of the 14 symbols. It is identical to the classifier in the Python code
    used for the paper.
  - `boundary.ts` parametrizes every boundary curve and finds each edge's pieces that are accessible at C.
- **Propagation** (`cr3bp.ts`):
  - an adaptive DOP853 integrator (8th order) with on-line region tracking, forward or backward in time;
  - it returns the word, the transition times, the final state and, on request, the samples;
  - the last step lands exactly on the end time, and impacts with the Earth or the Moon end the propagation;
  - a step that would end inside the Earth or the Moon is retried shorter, so regions crossed just before an
    impact are not skipped.
- **Models** (`models.ts`, `modelSetup.ts`, `icmap.ts`): each model provides three things through one
  interface:
  - its equations of motion;
  - the mapping from a section point to its initial state;
  - an inertial snapshot (spacecraft, Moon and Sun positions).

  The screens and the maneuver code are therefore model-independent.
- **Maps** (`mapEngine.ts`, `worker.ts`, `cache.ts`):
  - adaptive dyadic refinement on a pool of Web Workers (one per CPU core);
  - each level is checkpointed in IndexedDB, keyed by the model, epoch or phases, C, section and window;
  - 2D maps, slices, 3D volumes and Δv maps all use the same engine. A Δv map is a *custom* map with one model
    state and one C per grid point.
- **Maneuvers** (`maneuver.ts`):
  - **Applying Δv**: a burn is an inertial velocity change. It is applied to the model state as A⁻¹Δv, where
    A = dI/dx is the Jacobian of the model's inertial snapshot with respect to its state. One code path
    therefore serves every model and frame.
  - **C after a burn**: in the CR3BP this is the exact Jacobi constant. In the other models it is the
    CR3BP-equivalent change of the pulsating speed.
  - **Plans**: `runPlanSeq` applies the burns in the order they were made, each changing the future or the past;
    the trajectory is kept as a chain of pieces, each defined by one anchor state. (`runPlan`, `runPlanBackward`
    and `runPlanAnchored` are the earlier forward, keep-the-end and section-anchored plans, kept for the tests.)
  - **Δv maps**: `prepareDvMapSeq` precomputes the state at the burn and its Jacobian, so each Δv-map point costs one
    linear update plus its propagation.
- **Missions** (`mission.ts`, `missionFit.ts`):
  - file parsing and time scales;
  - conversion to the section convention;
  - the word and crossings;
  - maneuver detection;
  - Newton fitting (finite-difference Jacobian, step halving).

### Speed
Everything is computed in your own browser, in Web Workers (one per CPU core). GitHub Pages only sends the
static files once, so other people using the site at the same time do not slow you down. What does take time:
- the model: HFEM is the slowest, the CR3BP the fastest;
- the number of maps: the Perturbations screen (8 panels), the 3D volume (up to 25 layers) and the
  193 × 193 resolution;
- an Earth-return radius: every trajectory then runs to the horizon;
- an empty device cache (first time a map is computed, or after "Clear device cache");
- the first download of each year of ephemeris for HFEM, and of the mission files;
- the browser: a background tab, battery saving or a laptop on low power slows the workers down.

The map status line gives the points propagated and the number of threads.

## Code map
```
src/
  brand.ts              credit and funding text for the start screen
  core/
    constants.ts        CR3BP constants, libration points, partition geometry, regimes
    symbols.ts          alphabet, colors, graph layout, edges
    partition.ts        point classifier and region raster
    boundary.ts         section boundaries on any edge, accessible pieces
    section.ts          section states and default windows
    icmap.ts            section point -> initial state for each model
    cr3bp.ts            DOP853 propagation with region tracking
    dop853_coeffs.ts    integrator coefficients
    models.ts           ER3BP, HR4BP, QHR4BP, HFEM dynamics
    modelSetup.ts       building a model for an epoch, phases, closest real epoch
    words.ts            class words, prefix match, coarse alphabet
    mapEngine.ts        adaptive maps, worker pool
    worker.ts           map worker
    cache.ts            IndexedDB cache
    maneuver.ts         burns, frames, plans, Δv-map preparation
    mission.ts          OEM / Horizons parsing, mission word, crossings, maneuver detection
    missionFit.ts       fitting mission maneuvers to the real trajectory
    record.ts           app version, packed map results and reference trajectories for figure settings files
    flux.ts             flux-measure sampling, edge probabilities, probability library (screen 6, paper scripts)
    matrices.ts         Parry and flux matrices, entropy rates, AAS figure data
    flowAnalysis.ts     measure-theoretic analysis of the graph from the probability library (not used by the screens)
  ui/
    App.tsx             screens, header, shared state
    Splash.tsx          start screen
    GraphView.tsx       symbolic graph
    RegionView.tsx      2D partition / trajectory view
    MapScreen.tsx       symbolic maps, legend, slices
    Volume3D.tsx        3D symbolic map
    TrajScreen.tsx      trajectory screen
    FineTune.tsx        fine-tune panel
    Traj3D.tsx          3D trajectory viewer
    ManeuverScreen.tsx  maneuver screen
    CompareScreen.tsx   perturbation analysis (screen 3)
    DvMap.tsx           Δv symbolic map
    LabScreen.tsx, LabMatrices.tsx, LabCharts.tsx   transport statistics (screen 6) and its AAS figures
    MissionPanel.tsx    real missions
    ModelPanel.tsx      model and epoch box
    palette.ts          class color schemes
    figure.ts, figData.ts, ExportDialog.tsx   publication figures (SVG -> PDF / PNG) and their settings files
    widgets.tsx, styles.css
public/
  brand/                logo, STAR Group mark, NSF logo
  data/                 ephemeris tables, phase table, QPO data
  data/missions/        Artemis I / II OEM files
  edge_prob_all.json    flux-weighted edge probabilities (planar CR3BP), shipped with the app
paper/                  command-line computations for the manuscript (npm run paper:r2)
tests/                  checks (run with npx tsx tests/<name>.ts)
validation/             Fig. 12 reference map from the paper
```

## Validation and tests
Run a check with `npx tsx tests/<name>.ts`:

| test | what it checks |
|---|---|
| `fig12.ts` | the paper's Fig. 12 class map (C = 3.1666, ψ₁ 181–204°, ψ₂ 17–52°): 98.7 % of 864 sampled cells give the same class; the rest are isolated boundary cells |
| `edges.ts`, `mapping.ts`, `slice3d.ts` | section pieces on every edge, section-state mapping per model, 3D slices |
| `models_dump.ts`, `backward_dump.ts` | the models against the Python engine (60 points): ER3BP, HR4BP, both QHR4BP models and HFEM 60/60; CR3BP 59/60, where the app records one more lunar sub-region just before a Moon impact that the Python engine steps over (the app's result does not change with a 100× smaller step). Backward QHR4BP / HFEM agree to ~1e-5 / 1e-8; the CR3BP backward run equals the mirrored forward run |
| `maneuver.ts` | measured inertial Δv equals the request to 1e-4 m/s in every model and frame; the no-burn plan equals plain propagation; CR3BP C after a burn equals the Jacobi constant of the new state; the Δv-map state equals the plan state |
| `maneuver_seq.ts` | the sequential design: with the default sides it equals the section-anchored plan, with all burns changing the past it equals the keep-the-end plan, and the Δv map reproduces the plan state for mixed sides |
| `maneuver_back.ts`, `maneuver_anchored.ts` | backward and anchored plans: the section point is kept, burns re-apply exactly (1e-12 to 1e-15), the Δv map at a past burn reproduces the plan |
| `earth_return.ts` | the Earth-return radius: off reproduces the default runs exactly; with GEO, 208 of 848 trajectories near the Artemis II entry (C = 2.2939) return within 30 d, none in the Fig. 12 window (perigees stay above ~79 000 km) |
| `join_audit.ts`, `join_maps.ts`, `join_models.ts` | joined sections: 150 joined sections over 16 values of C, every point accessible with the target on one side and a part's source on the other; every sampled inward state starts with its part's source and the target in all six models (rate and numbers mappings; the energy mapping closes the sections next to the zero-velocity curve) |
| `missions.ts`, `mission_fit.ts` | mission parsing and detected maneuvers (Artemis I: OPF 179, DRI 111, DRDB 138, RPF 292 m/s); deviation from the real trajectory with fitted burns |

`validation/` holds the class map extracted from the paper's Fig. 12. `tests/app_data_gen.py` regenerates
`public/data` (it needs the QHR4BP Python package).

## License
Copyright © STAR Group, Embry-Riddle Aeronautical University. All rights reserved.

The figure font, Liberation Sans (`public/fonts`), is under the SIL Open Font License 1.1
(`public/fonts/LICENSE-LiberationSans.txt`). PDF output uses jsPDF and svg2pdf.js (MIT).
