---
name: threejs-procedural-art
description: Author and review real-time Three.js / WebGL procedural artworks, including botanical or object anatomy, PBR and subsurface materials, physically inspired motion, subject-aware camera framing, performance budgets, and structured generation prompts. Use when creating or refactoring a Shader Scenes-style 3D scene, improving realism, or writing the matching SceneDetail prompt.
---

# Three.js Procedural Art

Use this skill for real-time procedural 3D work where the visual result must be
convincing at multiple viewport sizes and the written prompt must describe the
same object that the code actually builds.

## What this skill is for

- Building or extending a Three.js scene under `src/scenes/<id>/`.
- Making a procedural subject feel anatomically or structurally complete.
- Improving material, lighting and motion realism without adding external assets.
- Adding subject-aware responsive framing.
- Writing or reviewing a structured generation prompt for a scene.
- Auditing an existing scene for the "only the hero part is finished" problem.

## What this skill is not for

- Generating arbitrary 3D models from text at runtime.
- Full rigid-body or fluid simulation.
- Replacing the project's `SceneModule`, `scenesRegistry`, `SceneDetail`, or
  `SubjectFrame` contracts.
- Writing marketing copy disconnected from implementation.

## The four layers

Treat every scene as four separate concerns. Do not collapse them into one
"make it look better" pass.

| Layer | Question | Owner |
| :--- | :--- | :--- |
| Subject | What parts exist, and how are they connected? | morphology / scene graph |
| Surface | What is it made of, and how does light enter it? | materials / lighting |
| Motion | What has mass, stiffness and wind response? | physical rig / timeline |
| Framing | How is the subject seen at every viewport? | camera / SubjectFrame |

A prompt is derived from the same four layers, not invented afterwards.

## First decision: physical subject or field subject

Before using any of the four layers, classify the artwork:

- **Physical subject** (tiger, peony, oak): the goal is a believable object.
  Anatomy, PBR/subsurface, textures and real lighting are mandatory. A contour
  is a fitting target for SDF or anatomy.
- **Field subject** (memory-tree, beams, particle clouds): the goal is a
  distribution of light. The contour is a mask/envelope/density field;
  particle topology, additive emission and timeline energy are the craft.
  Bark grain, Lambert shading and literal roots are the wrong toolkit here.

Do not mix the two. If the scene is a field subject, skip the anatomy and
material-realism steps below and read `src/scenes/memory-tree/` instead.

## Workflow

Before writing new geometry, materials or effects, do a short research & reuse
pass (`references/reference-research.md`): check the existing subject/effect/
scene library and local docs first; only then search public references. Borrow
the proven mechanism, not the style; check API/version and license; verify with
a minimal prototype before integrating.

### 1. Write the brief before the code

Fill in `templates/effect-brief.md`. It must include intent, subject anatomy,
composition, materials, physical motion, framing, performance budget and
acceptance criteria. If a section is unknown, mark it as an open question; do
not silently guess.

### 2. Define the subject hierarchy

Read `references/object-anatomy.md`. List parts, parent-child relationships,
geometry source, pivot, material zone, motion role and whether each part is
visible in the chosen composition.

For botanical subjects, a flower head is not the whole plant. Check whether the
composition needs stem nodes, petioles, compound leaves, sepals, a side bud or a
receptacle. If they are invisible, remove them or reframe the composition; do
not leave invisible low-quality geometry in the scene.

### 3. Define materials and lighting

Read `references/materials-lighting.md`. Every part needs a material identity:
base color, roughness range, metalness, sheen/clearcoat, transmission or
subsurface approximation, normal/roughness/thickness textures, and a lighting
role. Keep the bloom threshold high enough that only emissive cores and thin
edges glow.

For a distinct atmosphere grade or a switchable `look`, also read
`references/atmosphere-look.md`: establish a credible reality baseline (natural
light/color/material) first, then design the atmosphere layer (tone
distribution, dominant hue, light ratio, media, bloom/exposure, post grade)
without changing subject, composition, camera or timeline. A `natural` /
`cinematic` look toggle is opt-in, not required for every scene.

### 4. Define physical motion

Read `references/physical-motion.md`. Prefer a procedural spring hierarchy and a
shared wind field over a physics engine. Define:

- stem segments, stiffness, damping and tip lag;
- petiole/leaf chains and independent phase;
- petal openness, per-whorl delay and collision approximation;
- dew adhesion and optional runoff;
- reduced-motion and software-GL fallbacks.

### 5. Add subject-aware framing and a camera move

If the scene is scroll-driven, also read `references/scroll-narrative.md` for the opt-in contract (`interaction: 'scroll'`, `autoplay: false`, `CameraMove.loop: false`, `scrollConfig`) and common pitfalls.

Read `references/framing-performance.md`. Declare a `SubjectFrame` when the
composition should adapt to portrait, square or ultrawide viewports. Move the
camera; never scale the world object to fake responsiveness. Presets may opt out
of containment for intentional macro crops.

If everything in the frame moves except the lens, the piece is a still life.
Declare `getCameraMove()` as keyframed **offsets relative to the preset pose**
(dolly, orbit, elevation, zoom, roll, target) so the lens has an arc: establish,
approach, glide, crane, release. Keep the start key equal to the end key, sample
by timeline progress (scrub = scrub, pause = freeze), keep roll ≤ ~1.5°, and
yield to the user on any drag.

### 6. Generate the prompt from the brief

Read `references/prompt-contract.md` and use `templates/effect-prompt.md`.
The prompt must name the same parts, counts, materials, motions and constraints
as the implementation. If the code changes a count, curve or material, bump the
prompt version.

For botanical work, the prompt must contain an explicit anatomy section and a
physical-motion section. A prompt that only describes petals is incomplete.

### 7. Verify with evidence

Use `references/qa-checklist.md`. Capture at least:

- a landscape screenshot and a portrait screenshot;
- a close-up of the hero part and a wider view of the whole subject;
- ~6 progress stops of the camera move when the scene declares one;
- a performance sanity check;
- the final prompt Markdown;
- `npm run typecheck` and `npm run build` when this repository is involved.

## Hard rules

1. Procedural geometry unless the brief explicitly allows external assets.
2. Reuse shared geometry, materials and textures; do not duplicate them per part.
3. Prefer `InstancedMesh` or merged geometry for repeated parts; keep draw calls
   and per-frame allocations under control.
4. A prompt is not done until it matches the code that renders the scene.
5. Responsive framing is a camera concern, not an object-scale concern.
6. Physical motion must have a stiffness/damping/phase model; random jitter is
   not physics.
7. Every animated part must respect `prefers-reduced-motion` and degrade on
   software WebGL.
8. No hidden placeholder geometry: if a part is not visible, remove it from the
   scene or give it a composition role.
9. Research before re-inventing: check local subjects/effects/scenes and docs
   first, then public references; record source, version, license and what was
   borrowed vs adapted. Never paste unverified snippet code into the scene.
10. Environment media (moon haze, sky shafts, horizon mist) belong on the 360°
    view-direction sky dome (`gradientDome.setAtmosphere`, sphere following
    camera, periodic clock for loop noise), never on fixed 2D planes or floating
    billboards that show edges on orbit/zoom. Verify at 4 azimuths and multiple
    distances (`references/atmosphere-look.md`).
11. Free orbit/zoom is the default: drag/wheel immediately sets
    `manualCamera = true` and `autoDrift = false` and syncs the UI auto-drift
    toggle via state subscription; turning it back on glides back smoothly.
    Presets and auto-drift controls live in `SettingsDrawer` (+ hotkeys `1`–`4`),
    never as a persistent floating preset bar (`references/framing-performance.md`).
12. Anchor curves that are only landing slots for light points stay hidden
    (`lineOpacity = 0`), not faintly visible; if the metaphor is a star chart,
    use point-chain grammar with terminal stars and no root convergence
    (`references/visual-quality-standard.md`).

## Reference map

| File | Load when |
| :--- | :--- |
| `references/object-anatomy.md` | Defining or auditing parts and their hierarchy |
| `references/materials-lighting.md` | Choosing materials, textures and lighting |
| `references/atmosphere-look.md` | Separating reality baseline vs atmosphere layer; adding or auditing a switchable `look` |
| `references/reference-research.md` | Starting a new subject/effect/material/motion: local-first reuse + public reference research |
| `references/physical-motion.md` | Adding wind, springs, collisions or dew motion |
| `references/framing-performance.md` | Adding responsive framing, a camera move, or checking budgets |
| `references/scroll-narrative.md` | Adding or auditing a scroll-driven narrative scene (`interaction: 'scroll'`) |
| `references/prompt-contract.md` | Writing or reviewing the structured prompt |
| `references/visual-quality-standard.md` | Auditing form, materials, optics, motion and art direction |
| `references/shader-scenes-integration.md` | Working inside this repository's contracts |
| `references/qa-checklist.md` | Final review and evidence collection |

Templates:

- `templates/effect-brief.md`
- `templates/effect-prompt.md`

## Shader Scenes quick map

Current architecture is three layers with one-way dependency:
`src/subjects/` (what a thing is) → `src/effects/` (how it is seen) →
`src/scenes/` (this artwork). Subjects must not import effects or scenes.

- Scene contract (SceneModule / SceneDetail / SubjectFrame): `src/types/scene.ts`
- Registry: `src/registry/scenesRegistry.ts` (`SCENES_REGISTRY`)
- Detail and prompt data: `src/registry/sceneDetails.ts` (`SCENE_DETAILS`)
- Camera framing: `src/engine/CameraController.ts`
- Prompt formatter: `src/utils/scenePrompt.ts`
- Case studies: `src/scenes/peony-glow/`, `src/scenes/memory-tree/`, `src/scenes/frostborn/`
- Subject library: `src/subjects/` (`flora/`, `fauna/`, `mineral/`, `objects/`, `_shared/`)

For a subject whose form comes from a reference image, also read the
`contour-driven-subject` skill.

Read `references/shader-scenes-integration.md` before changing a registered scene.
