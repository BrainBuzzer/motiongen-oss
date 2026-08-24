# AI-native authoring

LinkageLab exposes its existing project and solver contracts to AI coding harnesses. The harness converts natural language into explicit tool arguments; LinkageLab performs deterministic mutations, validation, simulation, and analysis. No model is embedded in the application, and no network service is required.

## What is included

- `@linkagelab/ai`: the `linkagelab` command-line program;
- a stdio MCP server for Codex, Claude, and other MCP clients;
- atomic core-entity operations and complete project replacement;
- a high-level planar serial-arm generator;
- machine-readable structural and kinematic analysis;
- an opt-in authenticated bridge that synchronizes a local running editor with a project file; and
- `skills/linkagelab-ai`, a reusable workflow for prompt interpretation, verification, correction, and honest physical caveats.

The initial MCP tools are:

| Tool | Purpose |
| --- | --- |
| `linkagelab_get_project` | Read the exact document, revision, and concise entity summary |
| `linkagelab_create_serial_arm` | Create a complete planar arm with one explicit length and actuator per link |
| `linkagelab_apply_operations` | Atomically upsert/remove core joints, links, and actuators or update metadata/traces |
| `linkagelab_replace_project` | Replace a complete valid native document |
| `linkagelab_validate_project` | Return structural diagnostics without simulation |
| `linkagelab_analyze_project` | Return convergence, residual, mobility, joint/link extrema, optional sampled positions, and review recommendations |

Mutation tools accept `expectedRevision`. Pass the revision returned by `linkagelab_get_project`; if the running editor or another process changed the file, the mutation fails so the agent can inspect and reconcile instead of overwriting concurrent work.

## Build and use the CLI

```bash
pnpm install
pnpm --filter @linkagelab/ai build
pnpm ai help
```

Create and inspect a three-servo planar arm:

```bash
pnpm ai create-serial-arm \
  --project ./three-servo-arm.linkage.json \
  --name "Three-servo arm" \
  --units cm \
  --link-lengths 20,15,10 \
  --angles 0,35,-25

pnpm ai validate --project ./three-servo-arm.linkage.json
pnpm ai analyze --project ./three-servo-arm.linkage.json --joint tool --samples
```

The prompt in the motivating example specifies three servos but only two link lengths (20 cm and 10 cm). That is materially ambiguous. The harness should ask for the missing link length or state an explicit provisional assumption; the generator deliberately requires one length per servo rather than silently inventing one.

## Configure an MCP harness

Point the harness at the compiled command and use an absolute project path:

```text
command: pnpm
args:
  - --dir
  - /absolute/path/to/linkagelab
  - ai
  - mcp
  - --project
  - /absolute/path/to/project.linkage.json
```

The server writes protocol messages only to stdout and operational messages only to stderr. A tool call may override the configured project with its own `path`.

The bundled skill is at `skills/linkagelab-ai`. Install or link that folder through the harness's normal skill mechanism. The skill is intentionally vendor-neutral in its workflow and prefers MCP tools when they are present, falling back to the CLI.

### Personal Codex and Claude installation

Build and link the CLI from the repository:

```bash
pnpm --filter @linkagelab/kinematics build
pnpm --filter @linkagelab/ai build
(cd packages/ai && npm link)
```

Codex loads personal skills from `~/.agents/skills`; Claude Code loads them from `~/.claude/skills`. Both support the same checked-in Agent Skills folder:

```bash
mkdir -p ~/.agents/skills ~/.claude/skills
ln -s /absolute/path/to/linkagelab/skills/linkagelab-ai ~/.agents/skills/linkagelab-ai
ln -s /absolute/path/to/linkagelab/skills/linkagelab-ai ~/.claude/skills/linkagelab-ai
```

Register the global stdio MCP server in both harnesses:

```bash
codex mcp add linkagelab -- linkagelab mcp
claude mcp add --transport stdio --scope user linkagelab -- linkagelab mcp
```

Without a configured default project, MCP calls pass the target project's absolute `path`. Restart an already-running Codex client after first-time configuration; Claude Code watches an existing personal skill directory and normally detects additions live.

## Synchronize a running local editor

Start the local bridge against the same project file:

```bash
pnpm ai bridge --project ./three-servo-arm.linkage.json --port 4317
```

The command generates a bearer token and prints a query string. Start the local web editor or desktop renderer and append that query string, for example:

```text
http://127.0.0.1:5173/?aiBridgePort=4317&aiBridgeToken=GENERATED_TOKEN
```

The editor pulls external MCP/CLI file changes within roughly one second. Local editor changes are written back after a short debounce using revision conflict detection. The bridge rejects non-local web origins, requires the token, caps project bodies at 20 MiB, and refuses to bind to a non-loopback address. It is intended only for a trusted local development session.

## Verification contract

A responsible agent workflow is inspect → mutate → validate → analyze → correct → explain. A successful structural validation alone is insufficient. Analysis should report:

- convergence ratio and maximum residual at an explicit tolerance;
- estimated mobility versus actuator count;
- tool/joint position ranges, path length, peak sampled speed, and acceleration;
- link-length preservation and angular extrema; and
- assumptions and checks outside the solver.

The current system is a planar kinematics tool. Its rotary actuator target is an absolute world-frame link angle, including for a serial chain. It does not model relative 3D servo control, base yaw out of plane, forces, torque, payload, stress, collision, backlash, compliance, electronics, controller stability, or real joint limits. Kinematic convergence must never be presented as proof that hardware is safe or buildable.
