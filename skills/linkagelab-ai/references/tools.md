# LinkageLab AI tools

## CLI

Build the workspace before using the compiled CLI:

```bash
pnpm --filter @linkagelab/ai build
```

Useful commands from the repository root:

```bash
pnpm ai inspect --project ./arm.linkage.json
pnpm ai validate --project ./arm.linkage.json
pnpm ai analyze --project ./arm.linkage.json --joint tool --samples
pnpm ai create-serial-arm --project ./arm.linkage.json --name "Three-servo arm" --units cm --link-lengths 20,15,10 --angles 0,35,-25
```

`--rpm` is optional and accepts one comma-separated world-frame angular speed per link. Omit it for a static pose.

## MCP server

Configure the harness to run:

```bash
pnpm --dir /absolute/path/to/linkagelab ai mcp --project /absolute/path/to/project.linkage.json
```

The server exposes these tools:

- `linkagelab_get_project`
- `linkagelab_create_serial_arm`
- `linkagelab_apply_operations`
- `linkagelab_replace_project`
- `linkagelab_validate_project`
- `linkagelab_analyze_project`

The configured project path is the default. A tool call can pass `path` explicitly when working on another file.
Pass the revision from `linkagelab_get_project` as `expectedRevision` to edit/replace calls so concurrent editor changes are detected.

## Live local editor

Start the bridge in a separate terminal:

```bash
pnpm ai bridge --project ./arm.linkage.json --port 4317
```

The command prints a local editor query string containing a generated bearer token. Append it to the local web editor URL, for example:

```text
http://127.0.0.1:5173/?aiBridgePort=4317&aiBridgeToken=GENERATED_TOKEN
```

The editor polls external file changes and writes local edits back with revision conflict detection. The bridge accepts only authenticated loopback/local-app origins and binds only to loopback.
