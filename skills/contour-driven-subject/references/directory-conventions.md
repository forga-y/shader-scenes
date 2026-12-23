# Directory conventions

## Where each artifact lives

```
references/subjects/<species>/      build-time input images (never shipped)
  <name>-silhouette.png             high-contrast reference
  SOURCES.md                        source / author / license table

scripts/
  extract-contour.mjs               image → subject generator (subject-agnostic)
  fit-subject.mjs                   contour → SDF parameter fitting
  subject-specs.mjs                 per-subject fitting descriptors

src/subjects/_shared/
  contour.ts                        ContourPoint, mirrorContour, rasterizePolygon, IoU
  crownEnvelope.ts                  createCrownEnvelope (subject-agnostic)

src/subjects/<kingdom>/<species>/
  <name>-contour.ts                 GENERATED: contour + envelope, one file = one subject
  index.ts                          re-exports (one line per subject)
  (morphology.ts / palette.ts / materials/ for richer subjects)

src/scenes/<scene-id>/              orchestration only — imports subjects
```

Kingdoms follow the existing library: `fauna/` for animals, `flora/` for plants,
`mineral/` for crystals and minerals (e.g. `frostCrystal`, `frostPane`);
`objects/` holds reusable decor subjects (lantern, wishing plaque, drift bottle);
`_shared/` holds cross-subject utilities.
A species directory is the unit of reuse; add a new subject beside its peers.

## Naming rules

| Thing | Rule | Example |
| :--- | :--- | :--- |
| Reference image | `<name>-silhouette.png`, lowercase kebab | `oak-silhouette.png` |
| Generated file | `<name>-contour.ts`, lowercase kebab | `oak-contour.ts` |
| Contour const | `<NAME>_CONTOUR`, UPPER_SNAKE | `OAK_CONTOUR` |
| Envelope const | `<NAME>_ENVELOPE`, UPPER_SNAKE | `OAK_ENVELOPE` |
| CLI flag | kebab-case, `--flag value` | `--half-width 1` |
| npm script | single verb | `npm run extract` |

`--name` drives the const names (uppercased) and the file name (lowercased),
so a subject called `--name OAK` always produces `oak-contour.ts` exporting
`OAK_CONTOUR` and `OAK_ENVELOPE`. Keep `--name` a single uppercase word.

## Why reference inputs are outside public/

`public/` is copied verbatim into the production bundle. Reference images are
authoring inputs with third-party licenses; shipping them would bloat the build
and complicate attribution. The generated contour is pure numeric data and is
the only part that needs to live in the app source.
