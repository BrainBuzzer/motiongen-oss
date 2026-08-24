# Contributing to LinkageLab

Thank you for improving LinkageLab. The project values small, reviewable changes, deterministic numerical behavior, accessible interaction, and an auditable clean-room history.

## Before you begin

Please read:

- [Architecture](docs/architecture.md)
- [Solver and numerical model](docs/solver.md) for kinematics changes
- [Project format](docs/project-format.md) for persistence changes
- [Clean-room boundary](docs/clean-room.md) for any parity work
- [Security policy](SECURITY.md) for vulnerabilities

Do not submit copied or mechanically translated MotionGen code, text, icons, artwork, examples, project files, screenshots, network responses, or bundled assets. Public behavior and peer-reviewed algorithms may inform an independently written implementation; record the source and the design decision in the pull request.

## Development setup

Requirements are Node.js 22+ and pnpm 10.33+.

```bash
corepack enable
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Run the web editor with `pnpm dev` and the Electron shell with `pnpm dev:desktop`. The [setup guide](docs/setup.md) has platform-specific details.

## Change workflow

1. Open or reference an issue that states the user problem and acceptance criteria.
2. Keep unrelated formatting or dependency churn out of the change.
3. Add or update tests before changing a numerical contract.
4. Run `pnpm check`.
5. Update the relevant manual, schema, limitation, or parity entry.
6. In the pull request, describe observable behavior, numerical tolerances, file-format impact, and provenance.

Recommended commit subjects are imperative and scoped, for example `solver: preserve slider bounds during projection`.

## Test expectations

Every solver or synthesis change should cover at least one successful case and one failure or degenerate case. Prefer invariants over screenshots:

- grounded positions stay fixed;
- rigid link distances remain within the declared tolerance;
- prismatic joints remain on their axes and within bounds;
- simulation results are finite and deterministic for a fixed input;
- infeasible or malformed mechanisms produce actionable diagnostics;
- serialization round-trips without silently changing meaning.

UI changes should be checked at narrow and wide viewports, with keyboard-only interaction, and in both light and dark application themes when those paths are affected. Desktop changes should be exercised through Electron as well as the browser build. Docker changes should be verified from a clean image build.

The default verification command is:

```bash
pnpm check
```

During development, target a workspace:

```bash
pnpm --filter @linkagelab/kinematics test
pnpm --filter @linkagelab/web typecheck
pnpm --filter @linkagelab/desktop build
```

If a package does not define the requested script yet, document that gap rather than reporting the check as passed.

## Numerical changes

A looser tolerance, larger iteration budget, or extra damping can hide a model defect while slowing every frame. A solver pull request should therefore state:

- the constraint or topology affected;
- the previous and new residual behavior;
- iteration counts for representative examples;
- any new singularity, branch, or ordering behavior; and
- whether existing project files produce different trajectories.

Use seeded randomness for synthesis tests. Do not make tests depend on wall-clock time, host locale, network access, GPU availability, or object iteration accidents.

## Project schema changes

`schemaVersion` is a compatibility contract. Adding a required field, changing units or semantics, renaming an entity property, or changing how coordinates are interpreted requires:

- an explicit version/migration decision;
- fixtures for the oldest supported input and the new output;
- parser validation with useful error messages; and
- updates to [project-format.md](docs/project-format.md).

Never silently reinterpret an older file. Unknown future schema versions must fail closed without overwriting the original.

## Dependencies and third-party material

Prefer small, maintained dependencies with a clear SPDX license. In the pull request, link the upstream repository and license. AGPL, noncommercial, research-only, source-available, custom, or unlicensed code may not be copied into this MIT repository without an explicit maintainer decision and legal review.

Research papers describe ideas; they do not grant permission to reproduce accompanying software or figures. Datasets and model weights have licenses independent of their papers.

## Documentation and parity status

Use these labels consistently:

- **Implemented** — the documented user workflow exists in checked-in code and has been exercised.
- **Partial** — a meaningful subset works, with the missing portion stated.
- **Planned** — no usable checked-in workflow exists yet.
- **Out of scope** — intentionally excluded, such as account creation.

When closing a parity gap, update the verification checklist at the end of [feature-parity.md](docs/feature-parity.md) and cite the relevant tests or files.

## Reporting results

Please do not say “all tests pass” unless you ran the full command in the current checkout. Include the exact command and its exit status. If a check is unavailable because of platform, signing, or packaging requirements, name it explicitly.
