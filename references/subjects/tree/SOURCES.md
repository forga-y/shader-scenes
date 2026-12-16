# Tree contour reference sources

Input images for the contour extraction pipeline (`scripts/extract-contour.mjs`).
These are **build-time fitting inputs**, not runtime assets — they intentionally do
not live under `public/`, so they are never shipped in the production bundle.

| File | Subject | Source | Author | License |
| :--- | :--- | :--- | :--- | :--- |
| `oak-silhouette.png` | English oak (*Quercus robur*) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Quercus_robur_Silhouette_(oddsock).png) | Ian Burt (oddsock) | CC BY 2.0 |
| `pine-silhouette.png` | Scots pine (*Pinus sylvestris*) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pinus_sylvestris_Silhouette_(oddsock).png) | Ian Burt (oddsock) | CC BY 2.0 |
| `willow-silhouette.png` | Crack willow (*Salix fragilis*) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Salix_fragilis_Silhouette_(oddsock).png) | Ian Burt (oddsock) | CC BY 2.0 |
| `birch-silhouette.png` | Silver birch (*Betula pendula*) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Betula_pendula_Silhouette_(oddsock).png) | Ian Burt (oddsock) | CC BY 2.0 |

All four are real-tree silhouettes (single dark tree on a clean light background),
which makes threshold segmentation deterministic — no branch-level judgement calls.

## Which reference fits which artwork

- `oak` / `pine` — heavy乔木剪影; kept as workflow baselines, no longer used for
  the particle canopy.
- `willow` — broad vase-shaped crown with dense terminal twigs; chosen for
  `memory-tree`, where the visual priority is a fine luminous particle canopy
  (“火树银花”) rather than a heavy trunk.
- `birch` — slender weeping silhouette; kept as an alternate for a
  “silver rain / falling light” variation, not the current scene.

## Why a silhouette, not a photo

The extraction step needs a binary foreground mask. A high-contrast silhouette yields
one by a simple luminance threshold; a natural photograph would require semantic
segmentation and would reintroduce the very subjectivity this pipeline removes.
