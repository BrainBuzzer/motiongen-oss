# Solver and numerical model

LinkageLab version 0.1 uses a local hybrid geometric-constraint solver: fast position projection followed, when necessary, by a damped Levenberg–Marquardt refinement. It is designed for interactive planar kinematics and transparent diagnostics, not force/dynamic simulation or certified mechanism design.

## What is solved

At a requested time `t`, the solver finds 2D joint positions subject to:

- fixed positions for grounded joints;
- fixed pairwise distances within rigid links;
- a time-dependent target position for each rotary-driven joint;
- a time-dependent separation for each linear actuator; and
- projection of each ungrounded prismatic joint onto its rail and optional limits.

A link containing more than two joints contributes a distance constraint for every pair. That preserves the full cluster shape, not only consecutive edges.

The result contains positions, convergence state, iteration count, maximum sweep residual, and diagnostic messages. A returned position map is useful for inspection even when `converged` is false, but it must be rendered as a failed/approximate state rather than silently presented as valid.

## Position solve

`solvePosition(document, time, previous?, options?)` uses these defaults:

| Option | Default | Meaning |
| --- | ---: | --- |
| `maxIterations` | `220` | Maximum projection sweeps |
| `tolerance` | `1e-3` | Maximum allowed positional error in document units |
| `relaxation` | `0.92` | Fraction of each distance error corrected per visit |

The initial guess is the previous frame when available, otherwise the design/rest positions. Warm starting usually preserves a continuous assembly branch and reduces iteration count.

For each iteration:

1. grounded and rotary-driven targets are pinned;
2. every active distance constraint is visited;
3. its length error is split equally between two free endpoints, or applied wholly to the free endpoint when the other is pinned;
4. prismatic joints are projected to their normalized rail coordinate and clamped to `min`/`max`; and
5. pins are reapplied.

The projection stage stops when the maximum error observed during a sweep is at or below tolerance. If it exhausts the projection budget, a dense damped least-squares refinement assembles distance and prismatic residual/Jacobian terms for every free joint. It solves damped normal equations, tries decreasing step sizes, accepts only a lower-cost candidate, and adapts damping for up to 90 further iterations. The reported iteration count can therefore reach `maxIterations + 90`.

This independently authored projection-plus-Levenberg–Marquardt hybrid is not the same algorithm described in the cited MotionGen N-bar paper, which uses graph/mobility analysis, prismatic reinterpretation, dyadic decomposition, and optimization. LinkageLab currently favors a compact general constraint model over topology-specific analytical speed.

## Rotary actuation

For a rotary actuator, the initial pivot-to-driven vector provides rest radius and rest angle. At time `t`:

```text
angle = restAngle + phaseDeg + 2π × turns(t)
target = pivot + radius × [cos(angle), sin(angle)]
```

With a constant input, `turns(t) = rpm × t / 60`. A keyframed profile integrates velocity over time; profile values are RPM.

The driven joint is pinned to the target for the current solve. A moving/non-grounded motor pivot produces a validation warning because the current approximation does not model a fully relative drive as robustly as a grounded input.

## Linear actuation

A linear actuator defines a time-dependent target separation between two joints. Constant `speed` is expressed in document units per second. Keyframed values use the same units.

Travel is folded between `minLength` and `maxLength`, producing a triangular reciprocating motion rather than stopping permanently at an endpoint. `phase` is a distance offset. Both bounds must describe a positive span for meaningful motion.

A matching `linear` link uses the actuator's target distance. A linear actuator can also contribute its pair constraint even when no link already declares that pair.

Slots and cylinder records are presentation/authoring entities backed by these same solver primitives. A slot's slider joints are prismatic joints on its endpoint rail. A cylinder is paired with a linear link and actuator; its body/rod radii do not add kinematic constraints. A driving distance/angle dimension edits rest geometry when the user applies it rather than adding a continuously solved equation.

## Velocity profiles

A `VelocityProfile` contains duration, loop state, and keyframes:

- `hold` keeps the current velocity through the segment;
- `linear` integrates the trapezoid between current and next velocities; and
- `loop: true` adds the integral of complete cycles before the current partial cycle.

Keyframes are sorted by time during integration. Authors should still store them in ascending order, begin at `t = 0`, avoid duplicate times, and keep them inside the declared duration. The current validator does not reject every malformed profile.

## Frame simulation

`simulateMechanism` rounds FPS to at least 1, clamps duration to at least 0, and samples:

```text
frameCount = floor(duration × fps) + 1
time(frame) = frame / fps
```

The final sample is at or immediately before the requested duration when the duration is not an exact frame multiple. Each successful result becomes the warm start for the next frame. The returned summary includes converged frame count and maximum finite residual.

For an animation to be trustworthy, inspect both the convergence ratio and residual. One failed frame can indicate a singular configuration, assembly-branch jump, overconstraint, infeasible input, or insufficient iteration budget.

## Kinematic analysis

Joint analysis samples `x` and `y`, then uses finite differences:

- `velocityX`/`velocityY` are differentiated position components and `speed` is their magnitude; and
- `accelerationX`/`accelerationY` are differentiated velocity components and `acceleration` is their vector magnitude.

Link analysis uses the first two joints on a link to define angle. Angles are unwrapped across ±π before differentiating into angular velocity and angular acceleration. Edge samples use the nearest available interval; interior samples use the surrounding two samples.

Differentiation magnifies positional jitter. Increase FPS and tighten solver tolerance before interpreting sharp velocity or acceleration peaks. The current output is kinematic and unit-derived (for example mm/s and rad/s); it has no mass or force meaning.

## Mobility estimate

`estimateMobility` implements an approximate planar lower-pair count related to the Kutzbach criterion:

```text
M ≈ 3(L − 1) − 2J
```

Multi-link joint incidence is expanded into lower pairs and the result is clamped to zero. It is a design diagnostic, not a full rigidity proof: special geometry, redundant constraints, welded clusters, higher pairs, rolling contact, and actuator independence can make the true mobility differ.

## Graphical two/three-position synthesis

`geometry-advanced.ts` implements classical construction helpers separately from the iterative mechanism solver. Two-position synthesis constructs compatible fixed/moving RR dyads from prescribed rigid-body poses. Three-position synthesis supports finding fixed pivots from moving pivots or the inverted case with supplied fixed pivots.

Results include guide geometry, link lengths, per-pose configurations, maximum closure error, exact/approximate state, Grashof/reachability classification, input-rotation capability, and diagnostics for degenerate targets/linkages, unreachable geometry, toggles/near toggles, branch defects, and off-bisector fixed pivots. Opening a valid result creates an ordinary solver document; guides themselves do not become dynamic constraints.

## Ranked motion synthesis

`synthesizeThreePositionFourBar` accepts exactly three planar coupler poses `(x, y, angleDeg)` plus a coupler span. Two local moving pivots are placed symmetrically on the coupler. Each pivot's three transformed locations define a circumcenter, producing two RR dyads and a four-bar at the first pose.

This geometric construction is exact for the selected pivot locations when both point triples are non-collinear and the two fixed pivots are distinct. Degenerate pose sets throw an error.

`synthesizeMotionFourBar` additionally accepts 3–12 poses and performs a seeded numerical RR-dyad fit. It least-squares-fits circular pivot trajectories, can constrain a left/right fixed or moving pivot to a point, and can penalize/project pivots onto supplied lines. It reports normalized combined, left, and right radial errors.

`synthesizeMotionCandidates` repeats that fit with deterministic seeds, adds the alternate open/crossed assembly where possible, optionally derives approximate RR-RP and PR-RR variants, deduplicates dimension signatures, simulates every candidate, and ranks error plus non-convergence penalty. Options filter open/crossed/both, RR-only, result count, verification duration/FPS, and the underlying point/line pivot constraints. Candidate warnings call out approximate mixed dyads, alternate-circuit branch/order risk, and failed frames.

This is a practical ranked design set, not a proof of order-defect freedom, collision avoidance, transmission-angle optimality, or simultaneous global type/dimensional optimality.

## Weighted multi-topology path synthesis

`synthesizeTopologyPath` accepts an ordered closed target plus inline/parallel point weights, segment weights, emphasized/de-emphasized ranges, circle/polygon obstacles, requested topology families, clearance scoring, result/diversity settings, deterministic seed, cancellation, and progress callbacks.

The supported labels are:

```text
RRRR, RRRP, RRPR,
Watt I, Watt II,
Stephenson I, Stephenson II, Stephenson III,
Generic eight-bar
```

The search:

1. require at least six drawn points;
2. closes and resamples it while carrying segment/point weights;
3. evolves both four-bar and slider candidate pools, tracking branch/circuit continuity;
4. scores weighted normalized RMS point error and soft obstacle clearance penalties/rewards;
5. adds passive dyads to a fitted four-bar for Watt/Stephenson/generic-eight-bar documents;
6. solver-simulates every requested family through a full revolution and rejects candidates below the convergence threshold; and
7. ranks an error/clearance/diversity objective while retaining at least one result per requested family.

The browser runs the synchronous core function in a dedicated Worker and translates callbacks into staged progress. Cancelling terminates the worker, so no stale partial result replaces the current document.

Important interpretation limits:

- obstacles are soft objective terms. A solver-converged candidate can still have clearance below the requested amount; read the reported signed clearance;
- six/eight-bar documents are a fitted base four-bar plus passive dyads. Their displayed `generatedPath` and `normalizedPathError` come from the pre-augmentation analytic candidate, not a re-fit/re-measurement of a distinct appended coupler point;
- path comparison is ordered/weighted RMS after resampling, not cyclic alignment, DTW, or Chamfer distance; and
- topology labels describe the generated clean-room graph templates, not ML classification/equivalence to MotionGen training families.

The older `synthesizePath` four-bar-only API remains for compatibility, but the production Synthesis panel uses ranked topology synthesis.

The three-million-mechanism dataset cited in [research.md](research.md) is not bundled, downloaded, queried, or required by this implementation.

## Known numerical limitations

- Projection and dense refinement may converge slowly or not at all near singular/dead-center poses.
- `Link.grounded` alone affects mobility/presentation but does not pin its joints; the UI's Ground link action explicitly mirrors ground state onto member joints. Hand-authored JSON must ground joints intentionally.
- Warm starts can preserve one branch but do not formally prevent branch or circuit changes.
- Multiple actuators can overconstrain a mechanism; the solver does not automatically choose independent inputs.
- Coincident points and zero-length geometry can make a direction undefined.
- Projection constraint order and least-squares conditioning can affect convergence and transient branch behavior.
- Residual is measured in document units, so a tolerance appropriate for millimeters may not suit inches.
- No adaptive time stepping detects a narrow infeasible interval between frames.
- No collision, link thickness, joint clearance, or fabrication tolerance enters the mathematical model.
- Obstacle-aware synthesis scores sampled segment clearance but does not add collision/contact constraints to playback.
- Motion mixed-dyad and multi-bar path variants need manual branch/order/transmission-angle review even after convergence verification.

## Choosing solve settings

Start with defaults. If frames fail:

1. validate grounds, link references, actuator pivots, slider axes, and geometry;
2. reduce FPS only to diagnose performance, not to hide a singularity;
3. inspect the first failing time and residual;
4. try a smaller time step and a previous valid pose;
5. increase `maxIterations` moderately;
6. adjust relaxation only with a regression test; and
7. loosen tolerance only when the physical scale justifies the larger error.

Always report tolerance and units alongside quantitative results.
