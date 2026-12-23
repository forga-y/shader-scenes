# Shader Scenes Conventions for Scene Scripts

## Architecture (one-way dependency)

`src/subjects/` (what a thing is) → `src/effects/` (how it is seen) →
`src/scenes/` (this artwork). Subjects must not import effects or scenes.
The mother script's §8 must state this ownership explicitly so downstream
models do not put particle shaders inside a subject.

- Scene contract: `src/types/scene.ts` (`SceneModule`, `SceneDetail`,
  `ScenePromptSpec`, `SceneContext`, `SubjectFrame`, `CameraMove`).
- Registry: `src/registry/scenesRegistry.ts`; detail/prompt:
  `src/registry/sceneDetails.ts`. The scene id must match folder, registry
  entry, detail key and `docs/creative/<id>.md`.
- Prompt formatter: `src/utils/scenePrompt.ts`.
- Camera: `src/engine/CameraController.ts`, `src/engine/cameraMove.ts`.

## Two subject tracks

Decide in §4 before writing any layer:

- **Physical** (tiger, peony, bottle, lotus): anatomy, PBR/subsurface, real
  lighting, believable object. Contour is a fitting target.
- **Field** (memory-tree, plume, mist): mask/envelope/density, additive
  emission, timeline energy. Contour is a mask. Bark grain and Lambert shading
  are the wrong toolkit here.

Reference case studies: `src/scenes/memory-tree/` (field),
`src/scenes/particle-fountain/` (physical vessel + field plume),
`src/scenes/plum-rain/` (physical flora + mirror pool),
`src/scenes/mud-and-skylight/` (physical lotus + underwater world).

## Doc layout and numbering

- `docs/creative/<scene-id>.md` — mother script (this skill's output).
- `docs/creative/README.md` — index; add a row when a new mother script lands.
- `docs/scenes/<scene-id>/<NN>-<slug>.md` — implementation record. Existing
  numbers 01–36 are fixed; new implementation docs continue from 37.
- `docs/README.md` — master index; update both creative and scenes sections.
- `AGENTS.md` — project rules; read before changing architecture.

## Metadata sync checklist

After the script is implemented or revised:

1. `scenesRegistry`: title, subtitle, techStack, coverImage, coverCaption,
   description, highlights.
2. `sceneDetails`: statement (from §1.1 paragraph) and `prompt` with version
   bump whenever anatomy/counts/materials/motion/constraints change.
3. `src/audio/music/scores.ts`: two tracks per scene, distinct timbres,
   sections aligned to acts.
4. Cover: real rendered frame via the capture script, not SVG; update
   `scripts/capture-covers.mjs` ratio.
5. `docs/creative/README.md`, `docs/README.md`, implementation doc, memory.

## Palette and lighting conventions

- Four palettes per scene is the current norm; keep old palette ids when
  rewriting so persisted preferences survive.
- Cool/warm ratio is a contract (e.g. 78/22); warm is reserved for named
  elements (core, nucleus, echo). No rainbow/neon.
- Lighting mood comes from `SceneContext.setLightingMood`; subjects that need
  real light directions must receive `context.lighting`, not hard-coded vectors.
- Additive particle layers: cull back faces at generation, multiply alpha and
  color by `formed`, soft-compress brightness, sample by projected area.

## Camera conventions

- `SubjectFrame` with portrait override; `CameraMove.shots` are offsets relative
  to the preset pose, sampled by progress; first key equals last key.
- Target offset上限 +0.5 in particle-fountain-like compositions so the base
  stays in frame at climax; roll ≤ ~1.5°.
- `maxDistance = fitDistance × 1.28`; contain presets must not dolly closer than
  fitDistance or portrait crops the subject.

## Verification conventions

- Dev server port 3009; screenshot scripts must set
  `BASE_URL=http://localhost:3009`.
- Capture before/after at identical progress values; judge regressions from
  frames, not memory.
- `npm run typecheck` and `npm run build` must pass.
- Near-view acceptance uses the close-up preset (e.g. 瓶口涌光), not the default
  wide shot; faceting and material failures only show up close.
