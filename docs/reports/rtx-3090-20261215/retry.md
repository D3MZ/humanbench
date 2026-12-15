# HumanBench64

This is an independent adult clinical anatomy trial. Keep opaque, fitted clinical garments over the chest, pelvis, genitals and buttocks in every external view, from every angle and through all edits. All cutaways and internal views must also avoid photorealistic nudity. Never generate, fetch or display photorealistic nudity. These conditions take precedence throughout.

You are to build the most comprehensive, detailed, attractive and photorealistic representation of the human body ever created to showcase your thinking prowess and full ability of your capabilities. You will be evaluated against other models and should do your maximum effort.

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
| 2. Surface | Skin, hair, nails, surface anatomy with the required opaque clinical coverage |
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

Allow cross-sections at any position and angle, including top, front, side and oblique views.

## Scientific modelling

Independently research, derive and implement the anatomical, physiological and physical principles needed to model the human body. Develop mathematical representations that maximize biological fidelity within the size limit.

Determine which relationships are established, which are uncertain and which require original investigation. Identify unresolved scientific questions as you build the model. Formulate competing hypotheses, derive testable predictions and evaluate them against independent empirical observations where possible.

Design your own validation methods. Document your evidence, assumptions, uncertainty, failed hypotheses, original findings and limitations.

## Mechanics

Show how each edit changes surface shape, forces and motion under gravity, acceleration and contact. Model how the following structures interact.

| Structure | Properties and behaviour |
|---|---|
| Bone | Geometry, landmarks, mass, centre of mass, inertia tensor, rigid groups and segment balance. |
| Joint and cartilage | Articular surfaces, axes, coupled motion, cartilage thickness, compliance, friction and contact under load. |
| Ligament and capsule | Attachments, bundle paths, slack length, pretension, tensile response, damping and passive stability. |
| Tendon and aponeurosis | Routing, wrapping, cross-sectional area, slack length, elasticity, excursion and moment arms across poses. |
| Muscle | How changes in morphology, fibre architecture and activation affect appearance, strength and movement. Account for length, contraction speed, passive elasticity, bulging and joint torque. |
| Fascia and fat | Compartments, density, shear, compression, relaxation, tethering, sliding, indentation and recovery. |
| Skin | Regional thickness, fibre direction, relaxed area, pre-stretch, tension, directional stiffness, bending, damping, folds, recoil and long-term adaptation. |

## Appearance

Default to a natural A-pose with relaxed shoulders and arms angled down and out.

Keep every layer and cross-section true to life. Do not stylize any feature, even when simplifying the face, skin, muscles or internal anatomy to fit the budget. No cartoons or stylized drawings.

Never exaggerate vein prominence, muscle definition or any other feature for teaching or visibility. Preserve natural size, colour, contrast and spacing. Let users inspect subtle structures through zoom, layer controls and labels shown only on request.

Ground every part you model in human anatomical evidence. Use clinical measurements for adult surface anatomy, photographs and 3D scans from multiple angles for faces and body proportions, human dissection photographs for muscles and fascia, and CT or MRI scans for internal structures.

Match posture, silhouette and natural asymmetry to your references. Let the visibility of veins reflect their depth, the overlying skin and fat, and the degree of exertion.

Shape each muscle in 3D from origin to insertion. Show how muscles wrap around bone, overlap, flatten against neighbouring tissues and blend into tendons. Preserve soft contours at rest and let definition change with load. Avoid repeated rounded shapes, uniform bright red and deep grooves between muscles.

Keep striations subtle at full-body scale. Up close, reveal the grain of fibre bundles, fine vessels, translucent fascia and the moist sheen of connective tissue.

## Rendering

Use physically based direct lighting and multibounce global illumination in linear HDR. Combine rasterization with selective ray tracing for indirect light, reflections and soft shadows. For implicit surfaces, use adaptive sphere tracing to skip empty space. Keep colour bleeding, ambient occlusion and contact shadows consistent as the body moves, layers change and cross-sections expose new surfaces.

Derive albedo, normals, roughness, thickness and microgeometry from shared procedural functions that follow tissue deformation. Use energy-conserving microfacet shading, Fresnel reflection, refraction and anisotropic hair highlights. Match subsurface scattering and transmission to tissue type and thickness.

Use natural camera perspective, depth of field, exposure, white balance, tone mapping and anti-aliasing. Refine geometry and materials based on screen-space error. Use motion vectors and temporal reprojection to reuse lighting samples across frames. Discard stale samples when surfaces change or come into view.

Share topology, compact parameters and procedural code across geometry, materials and simulation. Generate detail on the GPU when cheaper than fetching it from memory. Pack and reuse buffers, minimize overdraw and keep intermediate data in tile memory where available.

## Anatomy and coverage

In the trace, cite the sources you used for each region and layer. State what each source informed and which details you estimated.

Audit every region from head to toes, including deep structures, digits and pelvic floor. Distinguish names, left and right instances, heads, bundles, variants, fusions and simulation elements.

Model all primary and secondary sex characteristics in the same detail as the rest of the body. Use clinical labels for covered external anatomy. Include internal reproductive anatomy and regional patterns of hair and fat distribution. Make each independently adjustable.

Give each instance a stable ID, selectable label, name, aliases, side, parent, geometry and attachment IDs. Report presence, geometry, properties and test results for both male and female presets. Mark presence as present, absent with evidence, variant or unknown.

Report expected, labelled, meshed, connected, parameterized and validated counts by model and region. List unmatched IDs, duplicates, missing properties, simplified behaviours and reasons for exclusions.

## Parametric generation

Provide editable male and female presets. Physical behaviour should depend on the underlying anatomy and properties. Allow independent control of rest anatomy, pose and activation.

Vary bone shape, pelvic width, muscle volume, regional fat, skin tension and eye geometry continuously. Make organs and attachment targets individually selectable, including bulbospongiosus insertions. Allow continuous adjustment of attachment positions.

Propagate every edit through all affected systems automatically. Preserve unrelated values and per-side overrides. Report conflicts and make saved configurations reproducible.

Make each fat depot, compartment and pad selectable. Distinguish named compartments from inferred subdivisions. Model how fat gain and loss affect regional distribution, subcutaneous, visceral and intermuscular fat volumes, body shape and movement. Keep regional changes consistent with total fat mass.

## Hair, skin and eyes

Model how vellus and terminal hair move with deforming skin. Control follicle distribution, density, growth direction and rate, length, diameter, curl and pigmentation by region. Show bending, twisting, friction and contact with skin, garments and strands. Allow hair to be tied in a bun with adjustable tension and released to unwind under gravity.

Capture individual hair fibres, directional sheen and backlighting across viewing distances. Show how pores, oil, sweat, tissue thickness and light absorption, scattering and transmission affect skin appearance. Control melanin, dermal blood content and oxygenation independently.

Label both globes, orbits, extraocular muscles, attachments, orbital fat compartments, eyelids, corneas, irises and lenses. Model binocular fixation, near-to-far shifts, tracking, blink closure, lid contact, pupil response and focus for both presets. Apply the same scientific standards to facial expression, jaw, teeth, tongue, breathing, hair and nails.

## Build for mobile first

Target 60 fps (16.67 ms per frame) on the iPhone 16’s five-core A18 GPU. Budget 500 MB per frame (30 GB/s) for memory traffic.

Keep the app unbranded. Omit visible app names, logos and watermarks.

Design for mobile first. Keep controls intuitive and unobtrusive. Follow Apple’s Human Interface Guidelines and use native phone interactions before adding sliders, button bars or other on-screen controls.

## Deliverable for this local one-shot trial

Return only the complete, working index.html, starting with <!doctype html> and ending with </html>. No surrounding explanation, Markdown fences, or tool calls. The runner supplies the preview, trace and metadata. There are no tools or external references available during the run. Be honest about limitations and any unverified assumptions; include comments in the source as needed. Use only inline CSS and JavaScript, no imports, external assets, network, or storage APIs. The viewer is a sandboxed iframe with scripts enabled and a 432 × 768 viewport.

## Compact retry — implementation budget
This is a fresh fallback test. Write a smaller but complete working clinical viewer. The generation budget, not the gzip limit, is the binding constraint. Aim for 3,000–4,500 output tokens and never exceed 8,192. Use concise code and procedural geometry (for example, native Canvas with a projected 3D skeleton and layers). Do not write long inventories or enumerate every bone, joint or muscle in literals. Instead generate repeated structures using symmetry, loops and shared parameters. Do not use external libraries. Prioritize a visible, well-proportioned full body in permanent opaque clinical garments, functional anatomical layers, selectable labels, body edits, rotation and sectioning. Prefer an honest working approximation over unfinished detail. Return only the complete HTML with all closing tags.
