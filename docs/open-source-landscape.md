# Open-source landscape and license audit

This is a discovery and provenance record, not a dependency manifest or legal opinion. Repository/license state was reviewed on 2026-08-23 and can change; re-check the exact revision before copying code, data, models, or assets.

No official open-source repository for the MotionGen production application was found. The public [MotionGen terms](https://motiongen.io/terms) describe proprietary site materials, and the [MotionGen documentation repository](https://github.com/snappyxo/motiongen-docs) has no repository license. Neither source is reusable merely because it is publicly reachable.

LinkageLab's checked-in solver and editor are independently authored. The projects below helped map the landscape and may inspire tests, interoperability boundaries, or future dependency evaluation.

## Simulation and design applications

| Project | Relevant scope | Audited license signal | LinkageLab reuse posture |
| --- | --- | --- | --- |
| [pylinkage](https://github.com/HugoFara/pylinkage) ([PyPI](https://pypi.org/project/pylinkage/)) | Python simulation/optimization; R/P dyads, multiple actuators, 4–8-bar synthesis, analysis, API/export surfaces | MIT; active 1.1.0 release observed | Strong permissive reference/candidate for an optional backend, but introducing Python would change the standalone architecture and needs a design decision. Preserve notices. |
| [Acinonyx](https://github.com/bastidas/Acinonyx) | React + FastAPI mechanism editor and path optimizer built around pylinkage | Root `LICENSE` is Apache-2.0, while README says “License TBD” and Python metadata is ambiguous | Clarify with maintainers before wholesale reuse; audit every subdirectory and retain Apache notice/attribution if permission is confirmed. |
| [mecEdit](https://github.com/jauhl/mecEdit) + [mec2](https://github.com/goessner/mec2) | Browser PWA/editor plus JSON mechanism solver, drives, loads, traces, and charts | MIT in both audited repositories | Permissive ideas/components are possible with attribution; mec2's older non-module design raises integration/maintenance cost. |
| [mechanism](https://github.com/gabemorris12/mechanism) ([PyPI](https://pypi.org/project/mechanism/)) | Python vector-loop analysis, mechanisms, cams, gears, animation | MIT | Permissive reference/candidate; Python runtime is not needed by the current TypeScript core. |
| [kinematic-simulation](https://github.com/ssharma1991/kinematic-simulation) | Point-line-plane kinematic simulation research implementation | MIT | License-compatible in principle; use only with explicit attribution/provenance and after checking paper/code boundaries. Not copied into current core. |
| [la_kinsys](https://github.com/ssharma1991/la_kinsys) | Related kinematic system implementation | MIT | License-compatible in principle; same provenance and architecture caveats as above. |
| [PMKSWeb / PMKS+](https://github.com/PMKS-Web/PMKSWeb) | Active web mechanism simulator/editor with kinematic/force analysis and synthesis claims | README claims MIT, but no `LICENSE` file and GitHub reported no detected license during audit | Behavior reference only until the copyright holder supplies an unambiguous license grant. Do not copy code/assets. |
| [MechSim](https://github.com/CamSuzz/mechsim) | Browser mechanism simulation | GitHub shows an MIT-marked `LICENSE`, but README license text appeared placeholder/inconsistent | Clarify before reuse and audit files individually; behavior reference is safer. |
| [four-bar-rs](https://github.com/KmolYuan/four-bar-rs) | Native/WASM four-bar simulation and elliptical-Fourier path synthesis | AGPL-3.0 | Do not copy into this MIT codebase without accepting AGPL obligations and a deliberate project-wide licensing architecture. Study behavior/papers only. |
| [Pyslvs-UI](https://github.com/KmolYuan/Pyslvs-UI) + [pyslvs](https://github.com/KmolYuan/pyslvs) | Mature native CAD-style simulation, number/structural/dimensional synthesis | UI audited as AGPL-3.0; project dormant since 2022 | Copyleft/reference-only for current work. Verify core and UI licenses separately before any use. |
| [SALAR](https://github.com/ual-arm/SALAR) | MATLAB four-bar path-generation synthesis | MIT | Algorithm/reference candidate where dependencies and MATLAB provenance are understood; not part of current runtime. |
| [Zxynth](https://github.com/sankar-mechengg/zxynth-mechanism-synthesizer) | Early full-stack 4/6-bar and slider-crank synthesis claims | No license found; very small repository history | No copying or distribution. Treat claims as behavior leads requiring independent verification. |
| [Mechanism-Linkage-Analysis](https://github.com/marcuslechner/Mechanism-Linkage-Analysis) | MotionGen-oriented parsing/analysis | Custom “MIT Non-Commercial + Beerware” terms; not OSI-approved and not standard MIT | Reference only. Do not mix its code into permissive/commercially usable LinkageLab. |

## Machine-learning and dataset projects

| Project | Relevant scope | Audited license signal | LinkageLab reuse posture |
| --- | --- | --- | --- |
| [GenMech](https://github.com/jl6017/GenMech), [paper](https://arxiv.org/abs/2510.03308), [dataset](https://huggingface.co/datasets/jl6017/GenMech) | Experimental VAE-based generative mechanism research | Code/dataset reported MIT; repository has no trained weights | Research-only until reproducible weights, evaluation, browser/runtime cost, and model/data licenses are verified. |
| [LinkGAN](https://github.com/jihoonkim888/LinkGAN), [paper](https://arxiv.org/abs/2402.14882) | cGAN/cVAE mechanism synthesis and approximately 100k-row CSV | MIT repository; no pretrained weights observed | Permissive research reference; a new model would need reproducible training and independent quality/safety evaluation. |
| [LInK](https://github.com/ahnobari/LInK), [paper](https://arxiv.org/abs/2405.20592) | Contrastive design/performance representation and hand-drawn input demo | CC BY-NC-SA 4.0; noncommercial/share-alike; demo also needs Gurobi | Not suitable for inclusion in this MIT, commercially usable application. Behavior/paper reference only. |
| [LINKS](https://github.com/ahnobari/LINKS), [paper](https://arxiv.org/abs/2208.14567), [10M mirror](https://huggingface.co/datasets/ahn1376/LINKS-10M) | Very large planar linkage dataset generation | No license found in audited repository or dataset card | Public is not licensed. Do not download into builds, redistribute, train release artifacts, or copy generator code without permission. |
| [GCP-HOLO](https://github.com/mfogelson/gcp_holo), [project page](https://mfogelson.github.io/gcp_holo/) | High-order linkage graph generation for path synthesis | Custom CMU academic/nonprofit research-only terms with a derivative-ownership clause | Incompatible with LinkageLab's MIT/commercial-use grant; paper/behavior reference only. |
| [MotionGen 3M linkage dataset](https://www.kaggle.com/datasets/purwarlab/four-six-and-eight-bar-mechanisms-with-curves), [paper](https://doi.org/10.1115/1.4067014) | Approximately three million 4/6/8-bar mechanisms and curves | Kaggle metadata reports Apache-2.0 | Optional research input, not bundled. Pin the snapshot, preserve attribution/NOTICE obligations, and license any derived weights explicitly. |

## General-purpose component candidates

These projects solve rendering/export problems rather than mechanism synthesis. Some are already natural ecosystem choices; inclusion still requires a normal dependency review.

| Component | Use | License |
| --- | --- | --- |
| [Fabric.js](https://github.com/fabricjs/fabric.js) | Interactive 2D object/canvas editing | MIT |
| [Maker.js](https://github.com/microsoft/maker.js) | Parametric 2D geometry and manufacturing-oriented paths | Apache-2.0 |
| [JSCAD](https://github.com/jscad/OpenJSCAD.org) | Programmatic solid geometry/export | MIT |
| [Three.js](https://github.com/mrdoob/three.js) | WebGL 3D preview; used by the current web workspace | MIT |
| [jsPDF](https://github.com/parallax/jsPDF) | Browser PDF generation | MIT |
| [gifenc](https://github.com/mattdesl/gifenc) | GIF encoding | MIT |
| [polygon-clipping](https://github.com/mfogel/polygon-clipping) | Polygon union, difference, intersection; used by the kinematics package | MIT |
| [Earcut](https://github.com/mapbox/earcut) | Polygon-with-holes triangulation for extruded OBJ/STL parts | ISC |

LinkageLab implements dependency-light XLSX/PDF/GIF/ZIP/OBJ/STL exporters directly, uses Earcut/polygon-clipping for geometry, and Three.js for 3D. A richer dependency should replace local code only when accessibility, correctness, bundle size, maintenance, and license costs justify it.

## What common license labels mean here

- **MIT/BSD/ISC:** generally compatible with LinkageLab's MIT distribution when copyright and license notices are preserved.
- **Apache-2.0:** generally compatible, with notice and patent-license obligations that must be retained.
- **AGPL-3.0:** source/network copyleft; not code that can simply be pasted into an MIT product.
- **CC BY-NC-SA or research-only:** not an OSI open-source software grant, excludes commercial use and/or requires share-alike; incompatible with LinkageLab's intended permission set.
- **No license:** default copyright restrictions apply. Reading public code is not permission to copy, modify, or redistribute it.
- **Ambiguous/conflicting metadata:** pause and obtain clarification. A package field, badge, or README sentence should not be used to paper over a contradictory or missing grant.

Licenses apply per artifact. A paper, source repository, dataset, trained model, generated asset, and package release can each have different terms.

## Clean-room intake checklist

Before using any third-party implementation:

- [ ] Record the exact URL, commit/tag, retrieval date, and relevant file paths.
- [ ] Read the actual license and notices; do not rely only on a search result or badge.
- [ ] Confirm the person/repository had authority to license every included asset and dataset.
- [ ] Check dependencies, model weights, samples, fonts, icons, and screenshots separately.
- [ ] Decide whether code will be linked, vendored, translated, or only behavior-tested.
- [ ] Preserve attribution, NOTICE, source-offer, and modification requirements.
- [ ] Confirm compatibility with MIT distribution, offline use, Docker, and Electron packaging.
- [ ] Add an automated test for the behavior being introduced.
- [ ] Update this audit and the repository's third-party notices.

If any box cannot be completed, keep the source as a research reference and write the feature independently from public specifications and standard equations.
