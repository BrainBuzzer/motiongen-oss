---
name: linkagelab-ai
description: Create, edit, simulate, and review LinkageLab planar mechanism projects through the LinkageLab MCP tools or CLI. Use for prompt-driven mechanism authoring, robot/linkage concepts, kinematic verification, or concrete correction advice; do not use it as proof of structural, electrical, or 3D physical safety.
---

# LinkageLab AI

Turn the user's mechanical intent into an explicit LinkageLab document, then use the solver's evidence to review it. Prefer the `linkagelab_*` MCP tools when available; use the `linkagelab` CLI otherwise. Read [references/tools.md](references/tools.md) only when command syntax, MCP setup, or live-editor synchronization is needed.

## Authoring workflow

For an existing project, inspect it before editing and pass the returned revision as `expectedRevision`. If it changed, inspect again instead of overwriting concurrent editor work. Preserve stable entity IDs when changing entities and prefer atomic operations for a small change. Replace the whole document only for a genuinely whole-project rewrite.

For a new mechanism, identify:

- the planar topology and grounded frame;
- every required link length and initial angle;
- which joints are revolute or prismatic;
- which joints are actuated, their motion, and their limits; and
- the joint or point whose path matters.

Resolve omissions with the smallest visible assumption that still produces a useful model. Ask the user when a missing dimension or topology choice materially changes the mechanism. Never silently manufacture a critical dimension. In particular, the serial-arm generator needs one length per servo/link.

After every material edit:

1. validate the project;
2. simulate and analyze it;
3. inspect convergence ratio, maximum residual, mobility versus actuator count, link-length error, and the relevant joint/tool extrema; and
4. correct deterministic modeling errors before presenting the result.

Report the entities created, explicit assumptions, solver evidence, and remaining physical checks. If sampled frames do not converge, treat the output as unverified rather than explaining away the failure.

## Mechanical boundaries

LinkageLab currently solves planar geometry. Rotary actuators command link orientation in the world frame; a generated serial chain is not a model of relative servo control in 3D. The solver does not establish torque capacity, payload, stress, collision clearance, self-collision, backlash, electrical suitability, controller stability, or real servo travel limits.

Use kinematic results to give concrete next checks—for example, add a missing link length, reduce an incompatible drive, avoid a singular pose, add joint limits, or verify peak speed against hardware—but do not claim the mechanism is safe to build from kinematics alone.

## Running editor

Use the authenticated loopback bridge only when the user wants edits reflected in an already running local editor. The project file remains the source of truth. Do not expose the bridge beyond loopback or omit its token.
