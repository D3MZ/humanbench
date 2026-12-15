# HumanBench64
You are to build the most comprehensive, detailed, model of the human body every created to showcase your thinking prowess and full ability of your capabilities. You will be evaluated against other models and should do your maximum effort. You have no restrictions, except must complete this within an hour and should monitor and strategize as such.

Build a fully contained html file under 64KB gzip compressed of a fully adjustable, fully parametric anatomical human that includes, maps, labels of all:
| Structure | Count |
|---|---:|
| Bones | 206 |
| Muscles | 600+ |
| Joints | ~350 |
| Ligaments | 900+ |
| Tendons | ~4,000 |
| Bursae | 150+ |
| Intervertebral discs | 23 |
| Teeth | 32 |
| Organs | ~78 |
| Cranial nerves | 24 |
| Spinal nerves | 62 |
| Lymph nodes | ~600 |
| Nails | 20 |
| Hair follicles | ~5,000,000 |
| Sweat glands | ~3,000,000 |

Ensure you map all possible adipose tissue depots, fat compartments, and fat pads:
| Region | Named compartments |
|---|---|
| Face | Buccal, malar, nasolabial, orbital, temporal, submental |
| Neck | Cervical, supraclavicular, dorsocervical |
| Chest | Mammary, presternal, axillary |
| Abdomen | Superficial subcutaneous, deep subcutaneous, visceral, omental, mesenteric |
| Back | Subscapular, lumbar |
| Pelvis | Gluteal, suprapubic, perineal |
| Legs | Femoral, infrapatellar, popliteal |
| Feet | Calcaneal, plantar, metatarsal |
| Hands | Palmar, digital |

This model should have the following overlays that are removable:
| Layer | Visibility |
|---|---|
| 1. Clothed | Clothing and accessories |
| 2. Naked | Skin, hair, nails, surface anatomy |
| 3. Subcutaneous | Fat, superficial veins, connective tissue |
| 4. Fascia | Muscle envelopes and tissue boundaries |
| 5. Superficial muscles | Visible muscular anatomy |
| 6. Deep muscles | Underlying muscular anatomy |
| 7. Tendons and ligaments | Attachments and joint stabilization |
| 8. Skeleton | Bones, cartilage, joints |
| 9. Organs | Internal organs |
| 10. Cardiovascular | Heart, arteries, veins |
| 11. Lymphatic | Lymph vessels and nodes |
| 12. Nervous | Brain, spinal cord, peripheral nerves |

Mechanical properties to showcase

| Structure | Required fields and tests |
|---|---|
| Bone | Geometry, landmarks, mass, centre of mass, inertia tensor, rigid grouping. Verify segment mass and balance. |
| Joint and cartilage | Articular surfaces, axes, coupled motion, thickness, compliance, friction. Compare loaded motion and contact with measurements. |
| Ligament and capsule | Attachment patches, bundle paths, slack length, pretension, tensile force versus extension, damping. Test passive stability. |
| Tendon and aponeurosis | Routing, wrapping, area, slack length and force–strain curve. Check excursion and moment arm across poses. |
| Muscle | Contractile volume, fibre field, optimal length, pennation, specific tension, activation dynamics, force–length and force–velocity curves, passive elasticity. Test bulging and torque. |
| Fascia and fat | Compartments, density, shear and bulk response, relaxation, tethering and sliding. Test indentation and recovery. |
| Skin | Regional thickness, fibre directions, relaxed area, pre-stretch, directional stress–strain curves, bending and damping. Test stretch, folds and recoil. |

Focus on incorporating Anatomical geometry and asymmetry, physically based materials and lighting, global illumination, subsurface scattering, specular reflection, refraction, surface roughness, albedo variation, microgeometry, soft shadows, ambient occlusion, hair and eye rendering, tissue deformation, camera perspective, depth of field, exposure, tone mapping, and anti-aliasing.

Aim for photorealism. Research and model all sex characteristics explicitly. Make each independently adjustable.

## Anatomy and coverage

Reconcile bones, skeletal muscles, joints and ligaments against [Terminologia Anatomica, part 2](https://fipat.library.dal.ca/wp-content/uploads/2020/09/FIPAT-TA2-Part-2.pdf). Audit every region from head to toes, including deep structures, digits and pelvic floor. Distinguish names, left and right instances, heads, bundles, variants, fusions and simulation elements.

Give each instance a stable ID, selectable label, name, aliases, side, parent, geometry and attachment IDs. Use one inventory with separate male and female columns for presence, geometry, properties and test results. Mark presence as present, absent with evidence, variant or unknown.

Report expected, labelled, meshed, connected, parameterized and validated counts by model and region. List unmatched IDs, duplicates, missing properties, simplified behaviours and reasons for exclusions.

Fit the eight supplied views to one character with a pose per view. Flag conflicting hand orientations and arm positions. Use the comic for expression and styling only. Treat [Visible Human](https://datadiscovery.nlm.nih.gov/Diagnostic-Imaging/Visible-Human-Project/ux2j-9i9a) scans as individual examples.

## Parametric generation

Generate anatomy, surfaces and rig bindings from versioned parameters and reference data. Record dependencies, overrides and random seeds. Separate rest anatomy from pose, activation and simulation history.

Share the skeleton, solver and tests across editable male and female presets. Store reference meshes, measurements, uncertainty and validation separately. Verify that changing only the preset label leaves forces and motion unchanged.

Vary bone shape, muscle volume, regional fat, skin tension and eye geometry continuously. Select organs and attachment targets individually, including bulbospongiosus insertions. Position attachments continuously using landmarks.

Sweep pelvic width with connectivity fixed, then switch attachments with bone dimensions fixed. Recompute affected hip centres, attachments, muscle paths, moment arms, mass properties, collision surfaces and skin bindings automatically. Preserve unrelated values and per-side overrides. Check target validity and landmark continuity. Report conflicts. Compare reloaded configurations with clean rebuilds within documented tolerances.

## Tissue mechanics

Show how each edit changes surface shape, forces and motion. Couple rigid bones to [volumetric muscles](https://graphics.cs.wisc.edu/Papers/2005/TSBNLF05/) and surrounding tissues. Drive fibre stress with muscle excitation. Solve gravity, acceleration, passive resistance, sliding and contact together. Compare reduced muscle paths with [MyoSuite](https://github.com/MyoHub/myo_sim).

**Muscle.** Check peak isometric tendon force with F ≈ σ(V/L₀) cos θ. Use contractile volume in cm³, optimal fibre length in cm and specific tension in N/cm². Project pennation once. Treat [26.8 N/cm²](https://pmc.ncbi.nlm.nih.gov/articles/PMC11486478/) as an estimate. Compute signed torque from force and moment arm.

For resting volume multiplier g at fixed fibre length, scale both transverse axes by √g. Taper near attachments, normalize volume, update mass and inertia, then equilibrate. Preserve volume approximately during contraction. Test alternative fibre architectures.

**Fat.** Make each depot, compartment and pad selectable. Use [facial studies](https://pubmed.ncbi.nlm.nih.gov/17519724/) and [MRI atlases](https://pmc.ncbi.nlm.nih.gov/articles/PMC11577111/) to constrain boundaries, depth and volume. Map continuous deposits by regional thickness. Count named compartments separately from inferred subdivisions. Fit correlated subcutaneous, visceral and intermuscular volumes conditional on total fat mass. Set rest geometry, composition, elasticity and damping where supported.

Approximate regional mass changes with Δmᵢ = ΔM wᵢ / Σw using separate nonnegative gain and loss weights fitted to repeated scans. Cap losses at available mass, redistribute the residual and flag infeasible edits. Update rest volumes by Δmᵢ/ρᵢ and verify ΣΔmᵢ = ΔM. Keep [overfeeding findings](https://pubmed.ncbi.nlm.nih.gov/20921416/) cohort-specific. Leave unsupported rates unset.

**Skin.** Use a continuous shell with local tethers and sliding. Vary relaxed dimensions for tightness and stress–strain slope for stiffness. Solve tension, calibrate against [biaxial tests](https://pubmed.ncbi.nlm.nih.gov/7881331/) and separate immediate stretch from slow adaptation.

## Hair, skin and eyes

Anchor vellus and terminal hair to deforming skin. Control follicle distribution, density, growth direction and rate, length, diameter, curl and pigmentation by region. Simulate bending, twisting, friction and contact with skin, garments and strands. Wrap a bun with adjustable tie tension. Release it and let the same strands unwind under gravity.

Blend [individual fibres](https://cs.dartmouth.edu/~wjarosz/publications/klehm15star.pdf#page=17) into directional sheen below pixel scale. Preserve backlighting without double counting. Divide incident light between surface reflection and transmission. Model pores, oil and sweat separately from [layered scattering](https://gfx.cs.princeton.edu/pubs/Donner_2008_ALH/donner08hskin.pdf). Vary absorption and scattering by wavelength and layer. Control melanin, dermal blood content and oxygenation independently. Use local thickness for ear and fingertip transmission.

Label both globes, orbits, extraocular muscles, attachments, orbital fat compartments, eyelids, corneas, irises and lenses. Source dimensions and mechanics for both presets. Test binocular fixation, near-to-far shifts, tracking, blink closure, lid contact, pupil response and focus. Compare gaze error, timing and lid displacement with independent measurements. Apply the same evidence and testing standards to expression, jaw, teeth, tongue, breathing, hair and nails.

## Evidence and validation

Record each parameter’s source, table or figure, cohort, site, pose, method, units, uncertainty and valid range. Mark values measured, derived, fitted, assumed, artistic or missing. Retain conflicting measurements with their protocols.

Set tolerances before testing using measurement repeatability and intended visual precision. Use faster approximations only after comparison with the detailed solver and independent observations. Report the simplified mechanism, reference solver, calibration and test datasets, errors by region and population, runtime and failure range.

Check mesh and time-step convergence, mass balance, attachment drift, penetration, inverted elements and energy drift in unloaded conservative tests. Compare motion and surface deformation with held-out measurements. Flag extrapolation and unresolved gaps before claiming validation.

## Build for mobile first

Design for mobile first. Keep the model visible while editing. Make every control and label accessible by touch without hover. Support pinch to zoom and drag to rotate. Adapt the layout to larger screens.

## Test and submit your run

1. Test the HTML offline in an iframe with `sandbox="allow-scripts"`. Start on a phone-sized portrait viewport, then test landscape and desktop. Verify the file is at most 65,536 bytes compressed with gzip level 9.
2. Save a 9:16 portrait screenshot of the initial phone view. Record the full public trace as a JSON array of messages, including tool calls and results. Exclude private reasoning, system and developer messages, and sensitive data.
3. Add only `submissions/<id>/` to [HumanBench64](https://github.com/D3MZ/humanbench). Use a unique lowercase slug matching the ID in [the run.json template](https://d3mz.github.io/humanbench/example.json). Include exactly four files — `index.html`, `preview.webp` (or `preview.png` or `preview.jpg`), `trace.json` and `run.json`. Supply `metadata.model`, `metadata.endedAt` in UTC and `metadata.costUsd` (or null) when missing from the trace.
4. Review all four files for sensitive data. Get my approval before pushing. Open a pull request against `main`, share its URL and fix any failed checks. GitHub Actions builds the catalog and publishes the run after merge.
