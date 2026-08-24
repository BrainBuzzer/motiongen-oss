# Docker operation

The Docker distribution serves the compiled LinkageLab web editor as static files. It has no application database, login service, cloud project store, or solver daemon. Simulation runs in the visitor's browser.

## Start with Compose

From the repository root:

```bash
docker compose up --build
```

Open `http://localhost:8080`. The checked-in `docker-compose.yml` publishes `${LINKAGELAB_PORT:-8080}` on the host, so `LINKAGELAB_PORT=8081 docker compose up --build` uses `http://localhost:8081`. Use detached mode for a persistent local service:

```bash
docker compose up --build -d
docker compose ps
docker compose logs -f
```

Stop and remove the container/network with:

```bash
docker compose down
```

Project files downloaded through the browser go to the user's browser download location, not into the container. No application volume is required.

## Build without Compose

```bash
docker build -t linkagelab:local .
docker run --rm -p 8080:8080 linkagelab:local
```

The runtime is `nginxinc/nginx-unprivileged:1.29-alpine` listening on 8080. The multi-stage build uses Node 22 and pnpm only in the build stage. Do not run a development Vite server as the public production process.

## Health and smoke checks

After startup:

```bash
curl --fail http://localhost:8080/healthz
```

Then verify in a browser that:

1. the editor loads with JavaScript enabled;
2. an example opens and simulates;
3. browser refresh returns the application instead of a server 404;
4. a project can be downloaded and reopened; and
5. developer tools show no required request to an identity or hosted solver service.

The endpoint returns `ok`. The first image build can take longer because pnpm dependencies and the web bundle are populated. Subsequent builds should reuse Docker layers unless lockfiles or package manifests change.

The final 2026-08-24 verification built `linkagelab:local` from the checked-in
sources and exercised the served editor and playback through a browser. Because
host port 8080 was already occupied by an unrelated service, the smoke test used
the supported `LINKAGELAB_PORT=18080` override. The container became healthy,
ran as UID/GID 101, used a read-only root filesystem with all capabilities
dropped, returned `ok` from `/healthz`, and emitted the documented security
headers. The validation container/network were removed afterward; the image was
retained. See [release verification](verification.md).

## Reverse proxy

Terminate TLS at a trusted reverse proxy and forward to the published container port. A minimal deployment should add:

- HTTPS and an HTTP-to-HTTPS redirect;
- a restrictive Content Security Policy compatible with the shipped bundle;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: no-referrer` or a similarly strict policy;
- clickjacking protection (`frame-ancestors` in CSP); and
- sensible request/body and connection limits.

The checked-in Nginx layer already supplies a restrictive CSP, cross-origin isolation/resource policy, permissions policy, referrer policy, MIME sniffing protection, and frame denial. Preserve or strengthen them at the proxy. The app does not use login cookies or server-side sessions. Adding proxy authentication is an operator decision and is outside LinkageLab's standalone application design.

## Offline deployments

Once built, the static runtime should not need Internet access. For an air-gapped environment:

1. build and inspect the image in a networked staging environment;
2. export/import it using the platform's approved image workflow;
3. block container egress; and
4. test examples, save/open, analysis, and export without network connectivity.

Fonts, icons, and runtime assets should be bundled locally. Report an unexpected third-party request as a privacy or supply-chain issue.

## Updating

Containers contain no authoritative application data, so upgrades are replace-in-place:

```bash
docker compose build --pull
docker compose up -d
```

Back up user project files separately. Pin an image digest or repository commit for reproducible deployments, and scan both the build and runtime stages with the organization's normal image scanner.

## Troubleshooting

- **Port already allocated:** set `LINKAGELAB_PORT=8081`, change the host side of the mapping, or stop the conflicting service.
- **Blank page:** inspect the browser console and confirm static asset requests return JavaScript/CSS rather than an HTML error page.
- **Refresh returns 404:** the static server must fall back to `index.html` for client-side routes.
- **Old UI after rebuild:** rebuild without stale layers and hard-refresh the browser; do not assume an old service worker or proxy cache is current.
- **Cannot save into the container:** this is expected. Save uses the client device, not a server filesystem.

More cases are in [Troubleshooting](troubleshooting.md).
