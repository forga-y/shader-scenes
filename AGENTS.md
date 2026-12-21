# AGENTS.md

## Project scope

Luminaria Studio is a React + TypeScript + Three.js gallery of procedural visual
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

## Editing discipline

- Do not blindly adjust parameters to "draw" a shape. Establish the target
  form first, then fit or extract.
- Do not delete hard-earned iterations silently. Preserve the reasoning in
  `docs/` before replacing the implementation. The procedural tree generator
  is a preserved asset in `src/subjects/flora/tree/proceduralTree.ts`
  (`createProceduralTreeSubject`); never delete it — migrate and reuse.
- Capture before/after screenshots at identical timeline progress values.
  Do not judge regression from memory.
- The dev server runs on port 3009. Screenshot scripts must explicitly set
  `BASE_URL=http://localhost:3009`.
- Validate changes with `npm run typecheck` and `npm run build`.

## Required reading

- `docs/architecture/11-subject-effect-scene-architecture.md` — layer contracts.
- `docs/scenes/tiger-awakening/13-tiger-awakening-redesign.md` — contour-driven fitting and beam VFX.
- `docs/scenes/memory-tree/14-memory-tree-rewrite.md` — mandatory before touching `memory-tree`;
  contains the winding, debug-probe, pulse, volume and envelope lessons.
- `docs/scenes/memory-tree/17-contour-tree-subject.md` — contour/skeleton-driven tree subject:
  `extract-tree` pipeline, `createTreeSubject()` contract and flow thresholds.
- `docs/scenes/memory-tree/18-wishing-tree-decorations.md` — reusable decor subjects
  (`subjects/objects/`: lantern, wishing plaque, drift bottle) and scene placement.
- `skills/scene-script/` — write, revise and validate the creative mother script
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
