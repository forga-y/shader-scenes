# AGENTS.md

## Project scope

Shader Scenes (着色器场景) is a React + TypeScript + Three.js gallery of procedural visual
artworks. Reuse the existing contracts, registry, subject library and effect
primitives. Do not invent a parallel architecture.

## Non-negotiable architecture

`src/subjects/` (what a thing is) → `src/effects/` (how it is seen) →
`src/scenes/` (this artwork). Dependency direction is one-way: files under
`src/subjects/` must not import effects or scenes.

- Scene lifecycle and types: `src/types/scene.ts` — `SceneModule`,
  `SceneDetail`, `ScenePromptSpec`, `SceneContext`, `SubjectFrame`.
- Registry: `src/registry/scenesRegistry.ts` (`SCENES_REGISTRY`) and
  `src/registry/sceneDetails.ts` (`SCENE_DETAILS`). The scene `id` must match
  across folder, registry entry and detail key. A `detail` entry is required.
- Prompt Markdown: `src/utils/scenePrompt.ts` (`formatScenePrompt(entry)`).
- Viewport: `src/components/SceneViewport.tsx`.
- Camera framing: `src/engine/CameraController.ts`.
- A scene module owns orchestration: subjects + effects + timeline + cameras.
  Anatomy, form and material facts belong in subjects/effects.

## Module boundaries, file size and naming

Code layout is part of the contract. A new file must have an obvious owner and
one sentence explaining why it exists; if neither can be stated, do not create
it.

### File size — split by responsibility, not by line count

- Soft limit **400 lines**, hard limit **600 lines** of logic per file. A file
  past the hard limit is technical debt: split it at the next change that
  touches it, not in a separate cleanup pass.
- Split along *reasons to change*: form/geometry, shaders, material identity,
  sampled data, timeline/choreography, public factory. Two unrelated reasons
  in one file justify a split even below 400 lines.
- **Generated data is exempt**: `<name>-contour.ts`, `<name>-branches.ts`,
  `<name>-envelope.ts`, music/camera tables. These are build outputs with a
  "generated, do not hand-edit" header; never split or hand-tune them.
- Do not split into one function per file. A tightly coupled algorithm of a
  few hundred lines reads better whole than scattered across five files.

### Canonical shapes by layer

| Location | Files | Rule |
| :--- | :--- | :--- |
| `src/subjects/<kingdom>/<thing>/` | `geometry.ts`, `shaders.ts`, `index.ts` | `index.ts` = public factory + palette/state types + lifecycle. Move form data and GLSL out as soon as they dominate the file. |
| `src/effects/<kind>/` | one file per reusable effect | An effect with two independent behaviours becomes two files, re-exported from the layer barrel. |
| `src/scenes/<id>/` | `config.ts`, `choreography.ts`, `cameraMove.ts`, `index.ts` | Scene-only logic stays here. It does not migrate into subjects/effects merely to be reusable. |
| `src/subjects/*/shared/`, `src/subjects/_shared/` | one concern per file | Only for code with two or more real consumers. A single-user helper stays next to its user. |

- Library-root barrels (`src/subjects/index.ts`, `src/effects/index.ts`,
  `src/subjects/flora/index.ts`) export only. Module `index.ts` files are entry
  points and may hold the factory and orchestration — that is the existing
  contract, not a violation.
- Cross-layer imports stay one-way (subjects → effects → scenes). Within a
  layer, import the specific module path; do not force everything through a
  barrel or reach into another module's private internals.

### Naming contract

| Kind | Pattern | Example |
| :--- | :--- | :--- |
| Scene / module directory | `kebab-case`, equals the scene `id` | `wind-maple/`, `fire-silver-bloom/` |
| Source file | `camelCase.ts`; generated data `<name>-<kind>.ts` | `cameraMove.ts`, `willow-branches.ts` |
| Factory | `create<Thing>Subject` / `create<Thing>Effect` / `create<Thing>Layer` | `createMapleSubject`, `createAutumnSky` |
| Types | `<Thing>Palette`, `<Thing>State`, `<Thing>Spec`, `<Thing>Config` | `MeadowPalette`, `SubjectFrame` |
| Defaults | `DEFAULT_<THING>_PALETTE` / `_PARAMS` | `DEFAULT_MAPLE_PALETTE` |
| GLSL strings | `<THING>_GLSL`, colocated with the uniforms they feed | `WIND_GLSL`, `BLADE_FRAGMENT` |
| Helpers | verb-first and domain-specific | `computeLeafExposure`, `groundGrade`, `bakeTerrain` |

- Name by **domain**, never by mechanism: no `util`, `helper`, `misc`, `data`,
  `v2`, `fix`, `temp`, `manager`.
- A name stays true when the implementation changes. If a function grows a
  second job, split and rename it instead of stretching the old name.

### Before creating a file, answer three questions

1. Which layer owns it — what a thing is (subjects), how it is seen (effects),
   or this artwork (scenes)?
2. What single reason would change it? Write that reason in the module header
   when it is not obvious.
3. Will a second scene or subject actually import it with different parameters?
   If not, keep it private to its scene.

### Lifecycle and boundary conventions

Borrowed from the reference project's module discipline; these are contracts,
not style preferences:

- Every factory returns a small handle: public fields/actions plus an explicit
  `dispose()`. Resources created inside the factory (geometries, materials,
  textures, event listeners, render targets) are owned by that handle and
  released there. Do not rely on GC or on the scene to clean them up.
- Module entry files export the factory and its public types. Helpers, shader
  strings and generated tables stay private to the module. Never add a
  test-only export; validation scripts live in `D:/tmp/`.
- Interactive state changes request a frame explicitly instead of being polled
  every frame. A disabled cue, pointer effect or post layer must not be
  evaluated in `update()`.
- Data textures and captured textures document their coordinate and colour
  contract at creation: UV origin/flip, byte alignment, colour space and
  decoding formula. A default that happens to work on one backend is not a
  contract.
- Keep shader strings next to the uniforms they feed. Promote a GLSL helper to
  a shared file only when a second real consumer exists; until then it stays
  in the material that uses it.

## Two subject tracks — decide before modelling

Never apply one track's toolkit to the other.

| Track | Examples | Goal | What a contour is for |
| :--- | :--- | :--- | :--- |
| Physical subject | tiger, peony, oak | A believable object | SDF / anatomy / fitting target |
| Field subject | memory-tree, beams, particles | A distribution of light | mask / envelope / density field |

- Physical subjects need anatomy, PBR/subsurface, textures and real lighting.
  Without them they read as fake.
- Field subjects need particle topology, additive emission and timeline energy.
  Bark grain, Lambert shading and literal roots are not "more realistic" here —
  they are the wrong track. See `src/scenes/memory-tree/` as the reference:
  `fieldSampling.ts` uses the contour as a mask; `createFilamentMaterial()`
  carries only `aFlow` and the timeline pulse.

## Subject workflow

A subject is the validated final object (tiger, oak, pine, peony). A contour,
a fitted SDF or an extracted mask is only a method for obtaining that object.
All methods must converge into a module under `src/subjects/`.

1. Prefer an image-extracted contour. Put the source silhouette under
   `references/subjects/<kingdom>/<subject>/`, then run `npm run extract -- ...`.
   Use a hand-written contour only when no usable reference exists.
   For field-subject trees (branch architecture matters), also extract the
   branch skeleton with `npm run extract-tree -- ...` into `<name>-branches.ts`
   and consume it through `createTreeSubject()` — never regenerate tree form
   with hand-tuned procedural parameters inside a scene (see docs/17).
2. Never hand-tune fitted shape parameters. Change the contour, run
   `npm run fit`, inspect the overlay, then write the fitted block back.
3. The extractor automatically keeps only the largest connected component.
   Do not hand-crop stray specks or hand-edit generated contours; replace the
   source image or regenerate. A generated `<name>-contour.ts` is a build output.
4. `ContourPoint` contract: the half-contour runs monotonically from top centre
   to bottom centre. It must not return to `x = 0` mid-way, or mirroring will
   pinch/cut the silhouette.
5. Contour/envelope data is for **macro calibration only** — aspect ratio,
   subject frame, crown/height ratio. Never feed per-row envelope values into
   every recursive growth step; that caused overshoot, spiral branches and an
   inverted canopy.
6. Reference images are build-time inputs and stay under `references/`; never
   put them in `public/`. Contour diagnostics stay outside the source tree
   (on this machine: `D:/tmp/contour`).

## Rendering and visual rules

- Additive point clouds with `depthWrite: false`: cull back faces during
  generation (`nz < -0.1`), multiply both alpha and colour by `formed`, and
  soft-compress brightness (`base = 1.25 * base / (1 + base * 0.62)`). Sample
  by projected area, not surface area.
- For tapered procedural tubes, use winding `(i0, i1, j0)`. Reversed winding
  makes normals point inward and flattens lighting.
- Remove temporary shader probes (`return;`, `DEBUG`) before evaluating any
  visual change. A leftover probe invalidates all subsequent tuning.
- Diagnose colour problems with channel probes before changing parameters.
- Volume comes from many low-alpha soft points, not isolated bright dots.
- Keep the luminous pulse and the dark structural skeleton as separate layers.
  Timeline-driven energy must follow `progress`, not `fract(time * speed)`.
- Soft edges come from probability ramps, not hard height/flow thresholds.
- The generated prompt must describe the same anatomy, counts, materials,
  motion and constraints as the running scene. Bump `prompt.version` when any
  of those change.
- World environment contract: sky gradients, moon haze, atmospheric light
  shafts and horizon mist belong on the 360° sky dome evaluated in view-direction
  space (`gradientDome` `setAtmosphere`, with sphere center following the camera
  via `update({ camera })`). Never stage ambient sky/mist as fixed-position 2D
  billboard or plane cards — they expose rectangular edges when orbiting or
  zooming out. `softGlow` billboards are only for local light sources attached to
  a subject (wick, flame core). Periodic scenes must feed periodic time into
  `dome.update` so `p=0` equals `p=1`.
- Free orbit and zoom are the platform default: declare `SubjectFrame.orbit` and
  generous preset `minDistance`/`maxDistance`. Any drag or wheel immediately
  yields the camera to manual control and turns `autoDrift` off; UI toggles read
  `host.getCameraControlState()` / `host.subscribeCameraControl()` so the button
  shows `自动运镜 · 关` during manual control. Clicking it back on (`setAutoDrift(true)`)
  clears `manualCamera` and glides smoothly back to the director pose. Camera
  presets and the auto-drift toggle live in `SettingsDrawer` (plus hotkeys `1`–`4`),
  never as a persistent floating preset bar over the artwork.

## Editing discipline

- Do not blindly adjust parameters to "draw" a shape. Establish the target
  form first, then fit or extract.
- Do not delete hard-earned iterations silently. Preserve the reasoning in
  `docs/` before replacing the implementation. The procedural tree generator
  is a preserved asset in `src/subjects/flora/tree/proceduralTree.ts`
  (`createProceduralTreeSubject`); never delete it — migrate and reuse.
- Capture before/after screenshots at identical timeline progress values.
  Do not judge regression from memory. State which camera preset, aspect ratio
  and quality tier were exercised; an unverified path is not a verified change.
- Do not add defensive branches for hypothetical callers. Keep the boundary
  checks required by correctness and data integrity, and do not duplicate a
  validation already done at the entry point.
- Disabled features must not be evaluated in the frame loop. A cue, pointer or
  post effect that is off should cost nothing per frame.
- Keep generated output out of commits. `research/` (root-anchored),
  `.workbuddy-ai/`, `dist/` and packaging artifacts such as `*.zip` are local
  or build outputs; research notes under `docs/research/` are source and are
  committed.
- The dev server runs on port 3009. Screenshot scripts must explicitly set
  `BASE_URL=http://localhost:3009`.
- Validate changes with `npm run typecheck` and `npm run build`.
- Validation scripts live outside the source tree (on this machine `D:/tmp/`).
  Do not add test-only exports or test files to `src/`.

## Required reading

- `docs/plan/README.md` — the living backlog and decision log (what to build next, what is
  deliberately deferred, completed archive). Read it before picking up work; update it
  first when a task is finished, deferred or a new follow-up is discovered.
- `docs/architecture/11-subject-effect-scene-architecture.md` — layer contracts.
- `docs/scenes/tiger-awakening/13-tiger-awakening-redesign.md` — contour-driven fitting and beam VFX.
- `docs/scenes/memory-tree/14-memory-tree-rewrite.md` — mandatory before touching `memory-tree`;
  contains the winding, debug-probe, pulse, volume and envelope lessons.
- `docs/scenes/memory-tree/17-contour-tree-subject.md` — contour/skeleton-driven tree subject:
  `extract-tree` pipeline, `createTreeSubject()` contract and flow thresholds.
- `docs/scenes/memory-tree/18-wishing-tree-decorations.md` — reusable decor subjects
  (`subjects/objects/`: lantern, wishing plaque, drift bottle) and scene placement.
- `skills/scene-mother-script/` — write, revise and validate the creative mother script
  (`docs/creative/<scene-id>.md`) before any scene code; brief-driven or seeded
  random concept entry. Run its validator before implementation.
- `skills/contour-driven-subject/` — image → contour → subject workflow.
- `skills/threejs-procedural-art/` — scene anatomy, materials, motion, framing,
  prompts and QA.

## Commands

```bash
npm run dev            # port 3009
npm run typecheck
npm run build
npm run fit            # fit tiger params to its contour
npm run extract        # image → contour subject generation
npm run extract-tree   # silhouette → tree branch-skeleton subject data
```
