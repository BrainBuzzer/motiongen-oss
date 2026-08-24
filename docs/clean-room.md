# Clean-room and legal boundary

LinkageLab is an independent open-source project. Its broad functional parity is an outcome comparison, not a redistribution, fork, decompilation, skin, or official offline edition of MotionGen.

**No MotionGen source code, minified implementation, artwork, icons, logos, screenshots, video, documentation text, proprietary examples, project files, datasets, fonts, or other assets were copied into this repository.** LinkageLab code, examples, prose, branding, and interface assets are original or come from separately licensed dependencies recorded by the project.

MotionGen, Mechanismic, SnappyXO, Stony Brook University, and the names/logos of other products or institutions belong to their respective owners. MotionGen is a third-party trademark. Use of the name in this repository is limited to identifying a comparison target, citing research, and describing optional file interoperability; it does not imply affiliation, endorsement, certification, or sponsorship.

This page documents project policy and is not legal advice.

## What was studied

The clean-room research side may study publicly available, lawfully accessed material such as:

- the [MotionGen marketing/citation site](https://motiongen.io/);
- the [public MotionGen manual](https://docs.motiongen.io/);
- peer-reviewed papers and author-posted manuscripts listed in [research.md](research.md);
- user-visible behavior in the publicly accessible application;
- a file supplied by its owner for interoperability testing; and
- independently licensed/open-source mechanism projects listed in [open-source-landscape.md](open-source-landscape.md).

These sources can establish what an engineering workflow does. They do not grant permission to reproduce copyrightable expression.

## What may be implemented

LinkageLab may independently implement:

- standard planar kinematics equations and geometric constructions;
- public research algorithms where copyright, patent, and license review permit it, with citation;
- user-visible workflows such as drawing a link, grounding a pivot, playing a simulation, plotting kinematics, or exporting a neutral format;
- an original project schema and interface for the same general class of engineering problem; and
- a narrow, best-effort adapter for a user-supplied third-party file, based on independently documented/observed semantics.

Implementation names, organization, control flow, UI composition, wording, tests, icons, examples, and assets must be newly authored. Matching an outcome is not a reason to match creative expression.

The ranked synthesis implementations are original deterministic geometric/optimization code. They do not include or claim equivalence to MotionGen's hosted ML/KNN implementation, training data, model weights, ranking distribution, or numerical answers.

## What must not enter the repository

- copied, translated, or lightly renamed MotionGen JavaScript/source;
- extracted CSS, SVG, Canvas commands, shaders, fonts, icons, logos, color tokens, or illustrations;
- screenshots or recordings used as distributable application assets;
- copied manual passages, tooltip text, tours, glossary entries, or tutorial narration;
- downloaded MotionGen sample projects, thumbnails, cloud responses, or private account/class data;
- reverse-engineered credentials, endpoints intended to bypass access controls, or calls to MotionGen services from LinkageLab;
- paper figures/tables or author code without a compatible license;
- code/data with no license, noncommercial restrictions, research-only terms, or incompatible copyleft mixed into MIT sources; or
- generated assets trained or conditioned on unlicensed proprietary material without a documented right to use them.

Reference screenshots and notes used during research must stay outside release assets and must not be committed unless their redistribution permission is clear.

## MotionGen file adapter

The web workspace contains an independently written, best-effort converter for a limited MotionGen 1.x JSON shape. Its purpose is user data portability. It is not official, complete, endorsed, or guaranteed lossless.

The adapter:

- operates only on a file the user selects;
- does not connect to MotionGen or use an account/token;
- maps recognized joints/links, slot rails, cylinder-like linear links, basic actuators, first-path shapes, embedded images, traces, and units into LinkageLab's smaller schema;
- assigns fresh LinkageLab metadata and leaves unsupported features behind; and
- is inherently lossy and must never imply that a converted mechanism is equivalent without inspection.

The current UI reports whether the project opened but does not yet provide a field-by-field loss summary. This is tracked as a release-hardening gap; users are instructed to preserve the source and save the conversion under a new name.

No MotionGen sample file is bundled as a test fixture. Synthetic fixtures should use only the minimum independently authored fields required to exercise the adapter. “MotionGen” may appear in compatibility UI/prose only as nominative identification.

## UI and brand boundary

The requested engineering parity is tracked in [feature-parity.md](feature-parity.md), but LinkageLab does not promise a pixel-for-pixel clone. Its name, logo, iconography, component styling, layout details, copy, and examples must remain recognizably original.

Do not use “MotionGen OSS,” “Open MotionGen,” or another name likely to suggest origin. Do not place MotionGen logos in the app or repository. Comparative screenshots, if ever needed for commentary or testing, require a separate fair-use/permission review and should not become product marketing.

## Contributor provenance record

Parity pull requests should include:

1. the user outcome being implemented;
2. public behavior/specification/research links consulted;
3. the independent design chosen and how it differs;
4. a statement that no third-party source/assets were copied;
5. every dependency/artifact license and notice; and
6. tests demonstrating the behavior without proprietary fixtures.

Reviewers should reject a change when its expression is suspiciously identical, provenance is missing, an upstream license is ambiguous, or a third-party sample is the only test evidence.

## Repository audit checklist

- [x] Search source/assets/docs for MotionGen logos, screenshots, copied copy, sample filenames, and extracted resource hashes.
- [x] Confirm every distributable binary/asset has a documented source and license; generated packages remain ignored build outputs.
- [x] Confirm examples are original and mechanically generic.
- [x] Confirm the compatibility adapter has synthetic committed fixtures and an explicit best-effort/loss warning.
- [x] Confirm the UI contains the trademark/independence disclaimer in About and the repository documentation.
- [x] Confirm no production MotionGen endpoint, Firebase configuration, user token, account route, or cloud ID is present.
- [x] Review dependency and dataset licenses against [open-source-landscape.md](open-source-landscape.md).
- [x] Run source/secret scanning, production dependency audit, and the normal test/build suite before release.

If a rights holder reports accidental inclusion of protected material, preserve evidence privately, stop distributing the disputed asset where feasible, follow [SECURITY.md](../SECURITY.md) for private contact when sensitive, and replace it with an independently authored alternative after review.
