---
name: contour-driven-subject
description: Derive a procedural subject's silhouette from a real reference image instead of hand-tuning parameters or hand-writing contour points. Use when building or replacing a Shader Scenes subject (animal, tree, insect, flower) whose front-view shape must be objective and repeatable, when adding a new subject by swapping a reference image, or when auditing a subject whose form was guessed.
---

# Contour-driven subject

Use this skill whenever a subject's **shape** must come from an objective source.
It replaces "stare at a render and tweak a dozen coupled parameters" with a
one-command pipeline: reference image → binary mask → contour → subject module.

The pipeline is subject-agnostic. Adding a new subject is: drop in an image,
run one command, add one export line. The algorithm code never changes.

## What this skill is for

- Turning a high-contrast silhouette image into a `ContourPoint[]` module.
- Producing a subject that lives under `src/subjects/<kingdom>/<species>/`.
- Replacing a subject whose contour was hand-written or whose form was guessed.
- Reusing the same pipeline for a butterfly, tiger, tree or any front-view form.

## What this skill is not for

- Choosing the artistic subject, palette, timeline or camera — those belong to
  `src/scenes/` and the Three.js Procedural Art skill.
- Extracting contours from natural photographs with complex backgrounds. Use a
  clean silhouette; semantic segmentation is out of scope.
- Fitting internal 3D topology. A contour fixes the **front-view silhouette**;
  branches/bones inside it remain procedural. Do not force the silhouette into
  every growth step (see Hard rules).

## The key concept: method vs subject

Three ways to obtain a form, in increasing order of objectivity:

| Method | Source of truth | Status |
| :--- | :--- | :--- |
| Hand-tuned parameters | eyeball on a render | rejected — no objective function |
| Hand-written contour | a person's memory of the shape | transitional — still subjective |
| **Image-extracted contour** | a real reference image | **the standard** |

A **method** is how the form is obtained. A **subject** is the validated object
that results — the thing that lives in `src/subjects/` and is consumed by scenes.
All method discussion converges on a concrete subject. Once a subject passes
visual review, it is frozen as generated data and never hand-edited again.

## Two consumers of the same contour

The contour module does not decide what kind of artwork it serves. Classify the
scene before consuming it:

- **Physical subject** — the contour is an SDF/anatomy fitting target. The
  result must support PBR, texture and real lighting (tiger, peony).
- **Field subject** — the contour is a raster mask / envelope / density field.
  The result is particles, beams and additive emission (memory-tree). Do not
  add bark, wood grain or Lambert shading to a field subject; that is a
  different track, not extra realism.

`references/integration.md` shows both consumption modes and the hard boundary
between them.

### Trees need the branch skeleton, not just the outer contour

For a tree field subject, an outer per-row envelope throws away the internal
branch architecture; regenerating branches procedurally inside the scene makes
every tree swap a hand-tuning exercise and breaks reuse. Run the second
extractor on the same silhouette:

```bash
npm run extract-tree -- \
  --image references/subjects/tree/<name>-silhouette.png \
  --out src/subjects/flora/tree --name <NAME>
```

This thins the ink strokes (Zhang-Suen), measures stroke half-width (distance
transform), decomposes the pixel graph into branch chains, merges degree-2
nodes and writes `<name>-branches.ts`. Scenes consume the result only through
`createTreeSubject(source, options)` from `src/subjects/flora/tree/` (geometry,
segments, foliage/crown-field sampling). No growth parameters live in scenes.

## Workflow

### 1. Get a clean reference image

First check existing subjects (`src/subjects/`, `references/subjects/`) for a
reusable or closer match; for a new one, prefer a clean single-subject silhouette
with clear license/attribution and record it in `SOURCES.md`. If the shape logic
or extractor behavior is unfamiliar, do a short local-first research pass
(`threejs-procedural-art` skill `references/reference-research.md`) before
changing extractor code.

Requirements: single subject, front view, high contrast (dark subject on light
background or the reverse), no text, no watermark. Wikimedia Commons silhouette
files are a good source.

Save to `references/subjects/<species>/<name>-silhouette.png` and record source,
author and license in `SOURCES.md` in the same directory. Reference images are
build-time inputs — they must **not** go under `public/`, so they never ship.

### 2. Extract the contour

```bash
npm run extract -- \
  --image references/subjects/<species>/<name>-silhouette.png \
  --out src/subjects/<kingdom>/<species> \
  --name <NAME> \
  --samples 72
```

What the script does, in order: PNG decode (no dependency) → Otsu auto-threshold
(threshold is never hand-picked) → largest-connected-component filter →
per-row left/right envelope → equidistant resample → writes `<name>-contour.ts`
and a diagnostic PNG to `D:/tmp/contour`.

The output is **self-contained**: one file exports both `<NAME>_CONTOUR` and
`<NAME>_ENVELOPE`. One file = one subject.

### 3. Verify the extraction

Open `D:/tmp/contour/<name>-contour.png`. Red dots must hug the subject's outer
edge; no drift, no partial coverage. If they do not, check `--polarity` (dark vs
light foreground) before touching anything else.

### 4. Register the subject

Add one export line to `src/subjects/<kingdom>/<species>/index.ts`:

```ts
export { NAME_CONTOUR, NAME_ENVELOPE } from './name-contour';
```

The species directory is already re-exported through `<kingdom>/index.ts` and
`src/subjects/index.ts`. No scene or algorithm code changes.

### 5. Consume the subject

A scene imports the contour for masks/point sampling, or the envelope for
macro proportions (e.g. framing aspect = `envelope.height / (2 * envelope.halfWidth)`).
See `references/integration.md`.

### 6. Repeat for a new subject

Drop in a new image, run step 2 with a new `--name`, add one line in step 4.
Nothing else changes. That is the whole point of the pipeline.

## Hard rules

1. **Never hand-edit a generated `<name>-contour.ts`.** Regenerate from the image.
   The file is a build artifact; editing it reintroduces the subjectivity the
   pipeline exists to remove.
2. **Otsu threshold is automatic, and stray components are dropped
   automatically.** Do not add a hand-tuned `--threshold` flag or hand-crop the
   image to remove a speck; the extractor keeps only the largest connected
   component. Fix image contrast instead.
3. **The half-contour must run monotonically from top-centre to bottom-centre**
   and never return to x=0 mid-way, or `mirrorContour` pinches the polygon and
   splits the form into two pieces. The script enforces this at the endpoints.
4. **Do not force the per-row envelope into every growth step** of a recursive
   generator. `crownSoft` changing every step with a fixed pull-back bandwidth
   accumulates overshoot and curls branches into spirals. Use the envelope for
   macro calibration (framing, crown radius/height ratio), not as a per-step
   constraint. This was measured and rolled back — do not repeat it.
5. **Reference images are not runtime assets.** They stay under `references/`,
   never `public/`.
6. **Diagnostics never enter the source tree.** `extract-contour.mjs` writes the
   diagnostic PNG to `D:/tmp/contour` by default.
7. **A tree subject must come from `extract` + `extract-tree`, not from a
   scene-local procedural generator.** If the rendered tree does not match the
   reference silhouette, fix the reference image or the extractor — do not
   reintroduce hand-tuned branch parameters in `src/scenes/`.

## Reference map

- `references/directory-conventions.md` — where each artifact lives, naming rules.
- `references/integration.md` — how scenes consume contour and envelope.
- `references/troubleshooting.md` — symptoms and their real causes.

## Shader Scenes quick map

- Shared core: `src/subjects/_shared/contour.ts`, `_shared/crownEnvelope.ts`
- Subject library kingdoms: `flora/` plants, `fauna/` animals, `mineral/` crystals/minerals (`frostCrystal`, `frostPane`), `objects/` reusable decor
- Extractor: `scripts/extract-contour.mjs` (npm: `npm run extract`)
- Fitting consumer: `scripts/fit-subject.mjs` (npm: `npm run fit`)
- Example subjects: `src/subjects/fauna/tiger/`, `src/subjects/flora/tree/`
- Reference inputs: `references/subjects/tree/` (with `SOURCES.md`)
