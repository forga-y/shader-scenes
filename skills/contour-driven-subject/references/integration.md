# Integrating a subject into a scene

The subject layer answers "what is it"; the scene layer answers "how is it seen".
A scene may import a subject. A subject must never import a scene or an effect.

## Two ways to consume a subject

### 1. Contour as a mask / sampling source

`<NAME>_CONTOUR` is a closed polygon of `ContourPoint` (readonly `[x, y]`).
Use the shared facilities in `_shared/contour.ts`:

- `rasterizePolygon(contour, width, height, bounds)` → binary silhouette mask
- `contourBounds(contour)` → world-space AABB
- `sdfSilhouette(sdf, ...)` + `iou(...)` → fit a parametric SDF to the contour

This is the path the tiger uses: the contour is an immutable target and
`fit-subject.mjs` optimises SDF parameters against it by IoU.

### 2. Envelope as macro calibration

`<NAME>_ENVELOPE` exposes:

- `halfWidthAt(t)` — normalised half-width at crown height `t` (0 base, 1 top)
- `height`, `halfWidth` — source proportions
- `peakAt` — where the crown is widest
- `topWidth` — how blunt the crown top is

Use these for **macro** decisions that must follow the real shape:
framing aspect ratio, crown radius/height ratio, canopy target bounds.

```ts
const aspect = OAK_ENVELOPE.height / (2 * OAK_ENVELOPE.halfWidth);
// getSubjectFrame(): halfHeight = halfWidth * aspect
```

### The boundary you must not cross

Do **not** feed `halfWidthAt()` into a per-step constraint of a recursive
generator. Measured result: branches curl into spirals and the crown collapses,
because a per-step-changing boundary plus a fixed pull-back bandwidth
accumulates overshoot. Keep growth stable and let the contour set only the
outer scale. If a subject genuinely needs its interior shaped by the image,
that is a fitting problem — solve it with an IoU objective, not a hard clamp.

## Scene example (memory-tree)

`src/scenes/memory-tree/index.ts` imports both `WILLOW_CONTOUR` and
`WILLOW_ENVELOPE`. The contour is rasterized by `fieldSampling.ts` into a
particle mask; the envelope derives the subject frame aspect. `treeGeometry.ts`
keeps its own stable flow topology and is rendered as energy filaments, not
wood. Swapping to `BIRCH_CONTOUR` changes both field silhouette and framing
proportion with no algorithmic edit; oak/pine remain workflow baselines.
