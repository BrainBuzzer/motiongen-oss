# Security policy

## Supported versions

LinkageLab is pre-1.0 software. Security fixes are applied to the current main development line; old snapshots and unofficial binaries are not supported.

## Reporting a vulnerability

Please do not open a public issue for an exploitable vulnerability. If this repository is hosted on GitHub, use its **Security → Report a vulnerability** private advisory form. If no private reporting channel is available, open a minimal issue asking maintainers for a private contact without publishing reproduction steps, malicious files, or secrets.

Include, when possible:

- affected version or commit;
- browser/OS and whether the web, Docker, or Electron build is affected;
- a minimal proof of concept;
- impact and preconditions;
- whether a crafted LinkageLab JSON, SVG, CSV, URL, or desktop file is involved; and
- a suggested mitigation.

Maintainers should acknowledge a complete report within seven days. Disclosure timing is coordinated after a fix is available; this is a target, not a service-level agreement.

## Security model

LinkageLab has no authentication, cloud account, hosted project database, or required remote API. That removes credential and multi-tenant authorization surfaces, but it does not make imported files or the Electron runtime trusted.

Treat the following as untrusted input:

- LinkageLab project JSON;
- imported or pasted SVG/raster content;
- CSV data and filenames;
- future plugin or model files;
- links opened from the application; and
- IPC messages between a desktop renderer and its host.

Parsers should validate type, size, finite numeric values, identifier references, supported schema versions, and bounded collection lengths before allocating or rendering. Exported HTML/SVG must not preserve executable scripts, event attributes, foreign content, or remote resource loads from an import.

The Electron application preserves a narrow bridge: context isolation and sandboxing enabled; Node integration and webviews disabled; a confined `linkagelab://app/` production protocol; restrictive CSP/navigation/permission controls; explicit IPC allowlists; and security fuses that disable run-as-Node/debug environment paths while enforcing ASAR integrity/loading. Any deviation belongs in the threat model and tests.

The Docker image is a static web server, not a security boundary for hostile project files. Operators remain responsible for TLS, network exposure, image updates, reverse-proxy limits, and container runtime hardening.

## Out of scope

The following are not security vulnerabilities by themselves:

- numerical non-convergence or a physically invalid mechanism when a warning is shown;
- loss caused by closing an unsaved local project;
- denial of service requiring an operator to import an obviously enormous file, unless normal size limits are bypassed;
- findings that require enabling unsupported browser extensions or modifying the distributed code; and
- missing sign-in, permissions, cloud backup, or classroom controls—those features are intentionally absent.

Crashes, hangs, path traversal, script execution, unsafe external navigation, arbitrary IPC, or unexpected local-file access caused by a realistically sized imported file are in scope.

## Secrets and privacy

The repository and default application should contain no production credentials. Never commit signing certificates, API tokens, analytics identifiers, private URLs, or user project data. LinkageLab is designed to work offline; any future optional network feature must be conspicuous, documented, disabled or unnecessary for core operation, and reviewed for data minimization.
