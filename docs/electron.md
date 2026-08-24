# Electron desktop application

The Electron application is a native host for the same LinkageLab editor used on the web. It does not maintain a separate mechanism model or solver and does not require an account or background server.

## Development

Install the workspace and launch:

```bash
corepack enable
pnpm install
pnpm dev:desktop
```

The desktop workspace coordinates the renderer development server and Electron lifecycle. If startup fails, first confirm the web editor runs with `pnpm dev` and no earlier process is holding its port.

Build the desktop workspace with:

```bash
pnpm build:desktop
```

This compiles the main and preload processes only. Packaging also builds the production web renderer:

```bash
pnpm --filter @linkagelab/desktop package
# or one host family
pnpm --filter @linkagelab/desktop package:mac
pnpm --filter @linkagelab/desktop package:win
pnpm --filter @linkagelab/desktop package:linux
```

Artifacts are written under `apps/desktop/release`. A distributable installer remains a signing/release concern; do not describe an unsigned local artifact as an official release.

### Install a locally built macOS app

After `package:mac` completes, install the unpacked signed application with Finder or:

```bash
ditto apps/desktop/release/mac-arm64/LinkageLab.app /Applications/LinkageLab.app
open -n /Applications/LinkageLab.app
```

Verify the installed bundle independently of the build directory:

```bash
codesign --verify --deep --strict --verbose=2 /Applications/LinkageLab.app
```

A valid Developer ID signature does not replace notarization. Until the app is submitted, accepted, and stapled, `spctl --assess --type execute` reports `Unnotarized Developer ID`; downloaded artifacts can still be blocked by Gatekeeper. Do not remove quarantine attributes or disable Gatekeeper as a substitute for notarization.

## Files and privacy

Desktop open/save should operate on explicit files selected by the user. LinkageLab does not create a cloud copy, associate a file with an identity, or send its mechanism contents to a hosted service. Operating-system recent-file lists, backups, antivirus, and sync-folder behavior remain under the operator's control.

Save before upgrading or closing a project. Until automatic crash recovery is explicitly implemented and tested, assume unsaved edits can be lost.

## Security boundary

Electron 43.4.1 is configured with a sandboxed, context-isolated renderer, no Node integration or webviews, strict navigation/window/permission policies, and a local bundled production renderer served through the confined `linkagelab://app/` protocol. Development URLs are restricted to HTTP loopback hosts, and packaged builds ignore the development URL override. Desktop contributions must preserve:

- `contextIsolation: true`;
- no Node.js integration in the renderer;
- a sandboxed renderer where compatible;
- a small typed preload bridge;
- explicit IPC channel and argument validation;
- navigation/window-open restrictions; and
- no shell command, arbitrary path, `eval`, or remote module exposure.

Only the host reads/writes selected local files through typed open/save/export IPC. Requests are sender-validated, project input is capped at 20 MiB, export at 100 MiB, filenames are sanitized, and export MIME types are allowlisted. External windows/navigation are denied. Packaging flips Electron fuses to disable run-as-Node, `NODE_OPTIONS`/inspect flags, and file-protocol extra privileges while enabling ASAR integrity and ASAR-only application loading. Imported content remains untrusted even when it came from the local disk. See [SECURITY.md](../SECURITY.md).

## Packaging status

Development and build support are tracked separately from platform distribution. Release packaging requires all of the following to be genuinely complete:

| Requirement | Status |
| --- | --- |
| Electron development launch | Implemented and tested |
| Production renderer load from local assets | Packaged smoke and interactive playback passed on macOS arm64 |
| macOS packaging | DMG/ZIP configured; final `.app` is Developer ID-signed and passes strict code-sign verification; notarization remains |
| Windows packaging | NSIS/ZIP configured; not built on the current macOS host and code signing is not supplied |
| Linux packaging | AppImage/deb configured; not built on the current macOS host |
| Auto-update feed and signature verification | Planned; optional, must not be required for offline use |

An unsigned development build may trigger Gatekeeper, SmartScreen, antivirus, or desktop-environment warnings. Do not advise users to disable security controls globally. Official releases should be reproducible, checksummed, signed/notarized where the platform supports it, and accompanied by provenance metadata.

## Desktop smoke test

Before a release candidate:

1. launch with networking disabled;
2. create, edit, simulate, and analyze an example;
3. save to a new path, close, and reopen it;
4. attempt to open malformed and future-version projects and confirm they fail without overwrite;
5. verify external links open only after an explicit action;
6. confirm developer tools show no authentication or telemetry requests; and
7. repeat on each claimed target OS and CPU architecture.

The packaged smoke test builds an unpacked distribution and launches its actual executable:

```bash
pnpm --filter @linkagelab/desktop test:smoke
```

The 2026-08-24 release verification rebuilt the final renderer, packaged the
actual macOS arm64 application, flipped and audited the security fuses, launched
the executable to `LINKAGELAB_ELECTRON_SMOKE_OK`, and then exercised playback
through the packaged renderer. `codesign --verify --deep --strict` passed.
Apple notarization credentials were unavailable, so the current artifact has
no stapled notarization ticket and should not yet be presented as a public macOS
release. See [release verification](verification.md).

## Common issues

- **Electron downloads during `pnpm install`:** package installation may need network access once even though the built app does not.
- **Window opens blank:** build/run the renderer independently, then inspect CSP, the `linkagelab://app/` protocol handler, and asset base paths.
- **macOS says the app is damaged/unidentified:** use a signed official artifact when available; development builds are not notarized automatically.
- **File dialog works but save fails:** check directory permissions and make sure a sync/backup program is not locking the file.
- **GPU rendering issue:** the core solver does not need WebGPU. Test current graphics drivers and Chromium fallback behavior before disabling hardware acceleration.
