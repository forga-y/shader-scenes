# Troubleshooting

Symptom → real cause → fix. Diagnose before changing parameters.

## Extraction

**Red diagnostic dots sit inside the subject or drift from the edge.**
The threshold split the wrong polarity. Try `--polarity light` if the subject
is light-on-dark. Do not hand-tune a threshold.

**No foreground pixels / "图中没有前景像素".**
Wrong polarity, or the image contrast is too low for Otsu to separate. Use a
cleaner silhouette rather than lowering the threshold by hand.

**A false tail appears below the subject / extracted height is too large.**
A stray dark speck, crop mark or signature below the subject was included in the
foreground bounding box. The extractor now keeps only the largest connected
component and logs how many pixels it ignored. If a tail still appears, the
stray mark is connected to the subject — use a cleaner source image, not a
hand-edited contour.

**Contour has a notch or pinch on the centre line.**
The half-contour returned to x=0 mid-way. `mirrorContour` then self-closes and
splits the shape in two. The generator forces only the two endpoints to x=0;
if a middle sample also reached 0, the source image likely has two disconnected
blobs. Use a single-subject image.

**Red dots sit inside the subject even with correct polarity.**
The silhouette is sparse or strongly asymmetric (for example a pine with
one-sided branch tiers). The per-row left/right average is forced into a single
symmetric `x(y)` by the `ContourPoint` contract, so it necessarily falls in
gaps on the narrower side. This is not a polarity bug. Use the envelope only
for macro calibration, or choose a more symmetric reference if exact outline
sampling matters.

**Diagnostic PNG not found in the source tree.**
By design — it goes to `D:/tmp/contour`. Override with `--diag-dir` only when
archiving diagnostics alongside a subject.

## Integration

**Branches curl into spirals / crown collapses into an inverted cone.**
A per-row envelope was used as a per-step growth constraint. This is the single
most expensive mistake in this pipeline: `crownSoft` changing every step with a
fixed `crownHard` / pull-back over-corrects and accumulates. Roll back to a
stable growth curve and use the envelope only for macro calibration.

**Framing crops the subject.**
`getSubjectFrame()` is missing or its aspect ignores the subject's proportion.
Derive `halfHeight = halfWidth * envelope.height / (2 * envelope.halfWidth)`.

**Changing the subject seems to require code changes.**
Only if the contour was hand-written into a scene. With generated self-contained
subject files, swapping is: new image → `npm run extract` → one export line.

## Verification discipline

Always capture a render at the same timeline ratios before and after a change,
and inspect it. Do not rely on memory of "how the previous version looked" —
several iterations were lost to assuming a regression that never happened.
Keep a stable baseline screenshot for comparison.
