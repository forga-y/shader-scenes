# Shader Scenes integration

This reference is for the `Shader Scenes` repository. If the skill is later
promoted to the global skills directory, keep this file as an optional project
adapter rather than a universal contract.

## Core contracts

Architecture is three layers with one-way dependency:
`src/subjects/` (what a thing is) → `src/effects/` (how it is seen) →
`src/scenes/` (this artwork). Subjects must not import effects or scenes.

| Concern | File |
| :--- | :--- |
| Scene lifecycle and types (`SceneModule`, `SceneDetail`, `SubjectFrame`) | `src/types/scene.ts` |
| Registry and lazy loading | `src/registry/scenesRegistry.ts` |
| Detail and prompt data | `src/registry/sceneDetails.ts` |
| Prompt Markdown | `src/utils/scenePrompt.ts` |
| Camera framing | `src/engine/CameraController.ts` |
| Camera move sampling (`CameraMove`, periodic/single-pass Hermite) | `src/engine/cameraMove.ts` |
| Engine lifecycle | `src/engine/EngineHost.ts` |
| Viewport UI | `src/components/SceneViewport.tsx` |
| Settings | `src/components/SettingsDrawer.tsx` |

## Adding or refactoring a scene

1. Read the existing scene folder, its `config.ts`, and its registry entry. Do a
   local-first reference/research pass first (`references/reference-research.md`):
   check reusable subjects, effects, sibling scenes, `docs/scenes/`,
   `docs/research/` and `docs/plan/` before inventing a new mechanism.
2. Fill in `templates/effect-brief.md`; include anatomy, materials, motion,
   framing and prompt notes.
3. Put "what the thing is" in `src/subjects/<kingdom>/<species>/`; put only
   orchestration (subjects + effects + timeline + cameras) in `src/scenes/<id>/`.
4. Add `getSubjectFrame()` if the composition needs responsive framing.
5. Add camera presets with explicit `framing: 'contain' | 'none'`. A `'none'`
   preset that needs its own zoom range may declare `minDistance` / `maxDistance`.
6. Add `getCameraMove()` returning a progress-sampled move in
   `src/scenes/<id>/cameraMove.ts` (offsets relative to the preset pose; start
   key = end key). Optional but strongly recommended for cinematic scenes. For
   a single-pass narrative, set `loop: false` so progress clamps to `[0, 1]`
   and the final key holds without wrapping.
7. Register metadata, palettes, params and `load()` in
   `src/registry/scenesRegistry.ts` (`SCENES_REGISTRY`).
8. Add or update `detail` in `src/registry/sceneDetails.ts` (`SCENE_DETAILS`):
   - `statement` for the detail page;
   - `prompt.version`, `summary`, `sections`, `constraints`.
9. Verify the detail page copy action and the Markdown output.
10. Run `npm run typecheck` and `npm run build`.

## Optional scroll-driven narrative

A scene can opt into scroll-driven time without changing its timeline contract.
Full contract, pacing defaults, `scrollConfig` and pitfalls live in
`references/scroll-narrative.md`; the minimal opt-in is:

- Registry entry: `interaction: 'scroll'` with optional `scrollTitle` and
  optional `scrollConfig` (pacing override; omitted = duration-adaptive defaults);
  `useSceneHost` passes `autoplay: false` so the scene opens paused at progress 0.
- `src/components/viewport/ScrollNarrative.tsx` owns the wheel / touch /
  keyboard mapping and the minimal progress indicator; `PlaybackDock` is hidden
  for these scenes.
- `EngineHost.setCameraInteractive(false)` disables OrbitControls so wheel and
  drag do not fight the narrative camera.
- Pair with `CameraMove.loop: false` (single-pass, terminal hold) and
  `framing: 'none'` presets that declare explicit `minDistance` / `maxDistance`.
- `src/scenes/frostborn/` is the reference implementation.

## Registry rules

- The registry is the single source of truth for palettes, parameter schema,
  camera preset id, cover image and lazy loader.
- `detail` is required. A new scene without a detail entry must fail type
  checking, not silently render an empty detail page.
- Keep `id` identical across the scene module, folder, registry entry and detail
  key.
- Cover images live in `public/assets/images/` and are included in the ZIP export.
- Reference images used for contour extraction are build-time inputs under
  `references/`, never under `public/`.

## Camera framing rules

`SubjectFrame` is declared by the scene module (or overridden per camera preset),
not by the page layer. The camera:

- fits `halfWidth`/`halfHeight` against the current aspect;
- uses the preset direction and a `contain` or `none` intent;
- respects user orbit/zoom until the user selects a preset again;
- refits on resize only when the user has not taken manual control.

If a whole-plant view is needed, add a preset-specific frame or a separate
preset; do not shrink the bloom frame until the flower is unusable.

## Prompt rules

- Use the existing `ScenePromptSpec` fields; do not add a parallel prompt type.
- The detail page renders `prompt.sections` in order.
- The copy action uses `formatScenePrompt()` and must remain valid Markdown.
- Bump `prompt.version` when anatomy, silhouette, material identity, motion or
  constraints change.
- The prompt must match the current registry counts and runtime parameters.

## Reference implementations

- `src/scenes/peony-glow/` — botanical physical subject, shared botanical
  framework (`src/sources/procedural/botanical/`), subject data and materials
  under `src/subjects/flora/peony/`, full-plant preset + looping camera move.
- `src/scenes/memory-tree/` — field subject; contour/envelope mask framing.
- `src/scenes/cloud-rift/` — atmosphere/coast scene with manual orbit and
  `look` grade toggle; subject data under `src/subjects/flora/coastMeadow/`.
- `src/scenes/frostborn/` — first scroll-narrative scene: `interaction: 'scroll'`,
  `autoplay: false`, `CameraMove.loop: false`, `framing: 'none'` presets with
  explicit `minDistance` / `maxDistance`; subjects in
  `src/subjects/mineral/{frostCrystal,frostPane}`; atmosphere in
  `src/effects/atmosphere/frost{Sky,Mist,Dust}.ts`. Default scroll pacing
  (40px/s → 7200px for 180s) is untouched: frostborn omits `scrollConfig`.

## Repository commands

```bash
npm run dev -- --port 3009
npm run typecheck
npm run build
```

The current dev port is 3009. The ZIP export is a lazy chunk and should not be
used as a first-screen performance signal.
