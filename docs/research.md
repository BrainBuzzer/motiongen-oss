# Research bibliography

LinkageLab is an independent implementation informed by public mechanism-design literature. This page records the primary sources used to understand the problem space and to distinguish published ideas from LinkageLab's own code.

The canonical MotionGen bibliography reviewed for this audit is the public [MotionGen “Cite” page](https://motiongen.io/cite). DOI links below resolve to publisher records. Linked author manuscripts, theses, and datasets remain under their own terms; they are not redistributed in LinkageLab.

## The seven papers listed by MotionGen

1. Zhijie Lyu, Anurag Purwar, and Wei Liao. “A Unified Real-Time Motion Generation Algorithm for Approximate Position Analysis of Planar N-Bar Mechanisms.” *Journal of Mechanical Design* 146, no. 6 (June 2024): 063302. [https://doi.org/10.1115/1.4064132](https://doi.org/10.1115/1.4064132). [Author PDF](https://alsymiya.github.io/assets/papers/Lyu_NBar_JMD_2024.pdf), [NSF Public Access Repository copy](https://par.nsf.gov/servlets/purl/10488692).

   This is the primary reference for MotionGen's general R/P N-bar simulation approach: graph/mobility analysis, reinterpretation of prismatic elements, fast dyadic steps, and optimization for remaining constraints. LinkageLab does **not** implement that published pipeline verbatim; its current solver uses independently authored iterative distance projection plus rail projection. See [solver.md](solver.md).

2. Anurag Purwar, Shrinath Deshpande, and Q. J. Ge. “MotionGen: Interactive Design and Editing of Planar Four-Bar Motions for Generating Pose and Geometric Constraints.” *Journal of Mechanisms and Robotics* 9, no. 2 (April 2017): 024504. [https://doi.org/10.1115/1.4035899](https://doi.org/10.1115/1.4035899). [Author PDF](https://deshpandeshrinath.github.io/assets/papers/motiongen.pdf).

   This paper establishes the earlier interactive four-bar motion-design system and its pose/geometric-constraint editing model. It is a behavior/research reference only; figures, UI, examples, and implementation are not copied.

3. Shrinath Deshpande and Anurag Purwar. “An Image-Based Approach to Variational Path Synthesis of Linkages.” *Journal of Computing and Information Science in Engineering* 21, no. 2 (April 2021): 021005. [https://doi.org/10.1115/1.4048422](https://doi.org/10.1115/1.4048422).

   This work treats desired paths through an image/variational synthesis lens. LinkageLab's current seeded optimizer is a much smaller point-sequence four-bar fit; it neither reproduces the paper's model nor claims equivalent search quality.

4. Shashank Sharma and Anurag Purwar. “Using a Point-Line-Plane Representation for Unified Simulation of Planar and Spherical Mechanisms.” *Journal of Computing and Information Science in Engineering* 20, no. 6 (December 2020): 061002. [https://doi.org/10.1115/1.4046817](https://doi.org/10.1115/1.4046817).

   The point-line-plane abstraction is relevant to unified geometric constraint modeling. LinkageLab schema version 1 is planar-only and currently uses joint, distance, and slider-rail records rather than this complete representation.

5. Shrinath Deshpande and Anurag Purwar. “Computational Creativity Via Assisted Variational Synthesis of Mechanisms Using Deep Generative Models.” *Journal of Mechanical Design* 141, no. 12 (December 2019): 121402. [https://doi.org/10.1115/1.4044396](https://doi.org/10.1115/1.4044396).

   This is foundational context for data-assisted generative mechanism synthesis. LinkageLab ships no model weights or copied training data and performs its current path search locally with seeded geometric candidates.

6. Shrinath Deshpande and Anurag Purwar. “A Task-Driven Approach to Optimal Synthesis of Planar Four-Bar Linkages for Extended Burmester Problem.” *Journal of Mechanisms and Robotics* 9, no. 6 (December 2017): 061005. [https://doi.org/10.1115/1.4037801](https://doi.org/10.1115/1.4037801).

   The paper frames four-bar synthesis around task constraints and an extended Burmester problem. LinkageLab's three-position construction uses elementary circumcenters for one selected coupler span and does not claim the paper's optimality or defect handling.

7. Q. J. Ge, Anurag Purwar, Ping Zhao, and Shrinath Deshpande. “A Task-Driven Approach to Unified Synthesis of Planar Four-Bar Linkages Using Algebraic Fitting of a Pencil of G-Manifolds.” *Journal of Computing and Information Science in Engineering* 17, no. 3 (September 2017): 031011. [https://doi.org/10.1115/1.4035528](https://doi.org/10.1115/1.4035528).

   This is the algebraic fitting foundation for unified four-bar synthesis described by the MotionGen research lineage. No G-manifold fitting implementation is present in LinkageLab 0.1.

## Direct N-bar and dataset sources

### Extended N-bar treatment

Zhijie Lyu. *Real-Time Kinematic Simulation of Planar Linkage Mechanisms*. M.S. thesis, Stony Brook University, August 2022. [Author PDF](https://alsymiya.github.io/assets/papers/Lyu_MS_Thesis_2022.pdf).

The thesis is a longer treatment of the N-bar simulator research, including constraint solvers, matrix-based mechanism representation, prismatic reinterpretation, mobility-driven graph traversal, floating actuators, multi-slot cases, and complexity estimates. It is valuable for terminology and test-topology design. LinkageLab does not copy thesis pseudocode, diagrams, or implementation.

### Three-million-mechanism dataset

Anar Nurizada, Rohit Dhaipule, Zhijie Lyu, and Anurag Purwar. “A Dataset of 3M Single-DOF Planar 4-, 6-, and 8-Bar Linkage Mechanisms With Open and Closed Coupler Curves for Machine Learning-Driven Path Synthesis.” *Journal of Mechanical Design* 147, no. 4 (April 2025): 041702. [https://doi.org/10.1115/1.4067014](https://doi.org/10.1115/1.4067014). [Author PDF](https://alsymiya.github.io/assets/papers/Nurizada_Dataset_JMD_2024.pdf). [Stony Brook publication record](https://researchconnect.stonybrook.edu/en/publications/a-dataset-of-3m-single-dof-planar-4-6-and-8-bar-linkage-mechanism/).

The associated [Four, Six, and Eight Bar Mechanisms with Curves dataset](https://www.kaggle.com/datasets/purwarlab/four-six-and-eight-bar-mechanisms-with-curves) is published on Kaggle under Apache-2.0 according to its dataset metadata. The data is optional research material, is not vendored or downloaded by LinkageLab, and is not needed for local synthesis. Anyone adding a derived model must document the exact dataset version, files used, preprocessing, model/weight license, and attribution separately.

### Newer generative synthesis direction

Anar Nurizada and Anurag Purwar. “Discrete Autoregressive Transformer for Generative Mechanism Synthesis.” arXiv:2606.17409 (2026). [https://arxiv.org/abs/2606.17409](https://arxiv.org/abs/2606.17409).

This recent preprint studies conditional generation across four-, six-, and eight-bar topologies with simulation-grounded curve metrics. It postdates the seven-item MotionGen Cite list captured above. No official implementation or weights were identified in the research audit, so it is background rather than a LinkageLab dependency.

## Adjacent public dataset research

These sources are useful context but are not MotionGen publications and are not dependencies:

- Amin Heyrani Nobari et al. “LINKS: A Dataset of a Hundred Million Planar Linkage Mechanisms for Data-Driven Kinematic Design.” arXiv:2208.14567. [Paper](https://arxiv.org/abs/2208.14567), [code/data repository](https://github.com/ahnobari/LINKS), [10M Hugging Face mirror](https://huggingface.co/datasets/ahn1376/LINKS-10M). The audited repository and dataset card do not declare a reusable license; public access is not permission to redistribute.
- Amin Heyrani Nobari et al. “LInK: Learning Joint Representations of Design and Performance Spaces through Contrastive Learning for Mechanism Synthesis.” arXiv:2405.20592. [Paper](https://arxiv.org/abs/2405.20592), [code](https://github.com/ahnobari/LInK). The code uses CC BY-NC-SA 4.0 and its drawing demonstration requires Gurobi; it is unsuitable for copying into this permissive application.

See [open-source-landscape.md](open-source-landscape.md) for a broader license audit.

## How research may influence LinkageLab

Permitted, documented influence includes:

- choosing representative R/P and multi-input test topologies;
- using standard published kinematics terminology and equations;
- comparing residual, branch continuity, and frame-time metrics;
- implementing an algorithm from first principles with a citation where copyright/license permits; and
- designing an interoperable data adapter from independently observed semantics.

It does not include copying source, pseudocode expression, diagrams, figures, tables, prose, UI, assets, example files, datasets, or weights without a compatible license. A paper's availability or DOI is not a software license.

## Citation guidance for LinkageLab work

If a publication uses LinkageLab, cite the version/commit and the MIT-licensed project in addition to whichever research algorithms or datasets the work actually uses. Do not cite MotionGen as if LinkageLab were an official distribution. If experiments use the Kaggle dataset or another corpus, cite its paper and dataset record independently and record the exact snapshot.
