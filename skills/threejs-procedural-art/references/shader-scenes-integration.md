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
| Camera move sampling (`CameraMove`, periodic Hermite) | `src/engine/cameraMove.ts` |
| Engine lifecycle | `src/engine/EngineHost.ts` |
| Viewport UI | `src/components/SceneViewport.tsx` |
| Settings | `src/components/SettingsDrawer.tsx` |

## Adding or refactoring a scene

1. Read the existing scene folder, its `config.ts`, and its registry entry.
2. Fill in `templates/effect-brief.md`; include anatomy, materials, motion,
   framing and prompt notes.
3. Put "what the thing is" in `src/subjects/<kingdom>/<species>/`; put only
   orchestration (subjects + effects + timeline + cameras) in `src/scenes/<id>/`.
4. Add `getSubjectFrame()` if the composition needs responsive framing.
5. Add camera presets with explicit `framing: 'contain' | 'none'`.
6. Add `getCameraMove()` returning a looping, progress-sampled move in
   `src/scenes/<id>/cameraMove.ts` (offsets relative to the preset pose; start
   key = end key). Optional but strongly recommended for cinematic scenes.
6. Register metadata, palettes, params and `load()` in
   `src/registry/scenesRegistry.ts` (`SCENES_REGISTRY`).
7. Add or update `detail` in `src/registry/sceneDetails.ts` (`SCENE_DETAILS`):
   - `statement` for the detail page;
   - `prompt.version`, `summary`, `sections`, `constraints`.
8. Verify the detail page copy action and the Markdown output.
9. Run `npm run typecheck` and `npm run build`.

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

## Current peony pilot

The peony scene is the reference implementation for the current pilot:

- `src/subjects/flora/peony/morphology.ts` — flower and plant morphology
  (whorls, stamen counts, leaf nodes, side bud, bloom and plant frames); pure data;
- `src/sources/procedural/botanical/` — the shared botanical framework
  (`petalProfile`, `leafProfile`, `flowerSpec`, `buildFlower`,
  `heightFieldTextures`). Assembly, petioles, compound leaves, side bud and the
  leaf spring rig live here, not in a species-specific builder;
- `src/subjects/flora/peony/index.ts` — material-kit wiring only;
- `src/subjects/flora/peony/materials/leafMaterial.ts` — procedural leaf veins,
  normal map and leaf material;
- `src/scenes/peony-glow/index.ts` — runtime, params, reduced-motion factor and
  subject frame;
- `src/scenes/peony-glow/config.ts` — palettes, params, camera presets,
  including the full-plant preset;
- `src/registry/sceneDetails.ts` — peony statement and v2 prompt;
- `docs/guides/09-procedural-flower-quality-standard.md` — full visual quality checklist
  and current audit.

Implemented in this pass:

- visible petioles and five-leaflet compound leaves with a short rachis;
- closed petal shells (0.008 thickness) with cavity shading instead of petal self-shadow;
- side bud with pedicel and 256 anther pollen grains;
- procedural leaf vein/color textures;
- tapered stem and petioles;
- stem vertex-shader bend with synchronized leaf/base/head offsets;
- shared wind + leaf spring rig and independent flower-head lag;
- full-plant camera preset with `CameraPreset.subjectFrame`;
- prompt sections for anatomy, materials, physical motion and framing;
- procedural ambient soundscape with a site-wide provider, `M` toggle and per-scene profiles.

Known next stage: true segmented stem bones, petal collision approximation and
more per-scene sound design. Use the peony as the pilot before generalizing to
other floral scenes.

## Repository commands

```bash
npm run dev -- --port 3009
npm run typecheck
npm run build
```

The current dev port is 3009. The ZIP export is a lazy chunk and should not be
used as a first-screen performance signal.
