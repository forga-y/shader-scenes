# Visual quality standard

Use this when judging whether a procedural flower is merely "a good model" or a
finished visual work.

## Four layers

1. **Natural form** — does the plant obey growth logic?
2. **Material realism** — do surfaces behave like petals, leaves and stems?
3. **Lighting and optics** — does light reveal volume, translucency and space?
4. **Art direction** — do composition, color and mood support the intent?

Optimize in this order:

```text
plant structure → geometry → materials/textures → lighting → composition → post
```

Do not stack shaders and post effects on top of unresolved form.

## The visual logic chain

"Missing texture" is rarely the real problem. The real problem is a broken chain
from natural form to artistic expression. Walk these levels in order; do not
advance until the current level answers its question in a screenshot.

| Level | Name | Question it must answer | Symptom when broken |
| :--- | :--- | :--- | :--- |
| L1 | Growth logic | Why does this plant grow like this? Whorls, imbricate overlap, phyllotaxis, calyx. | Radial spokes; copy-paste rotational symmetry |
| L2 | Form logic | Why is each petal/leaf this shape? Does it have thickness and volume? | Paper cutouts; serrated outlines; faceted crumpling |
| L3 | Value structure | Where is the darkest, where the lightest, and why there? | One flat value across the whole flower; no bowl depth |
| L4 | Colour logic | How is pigment distributed? Is transmitted light tinted by pigment? | Additive pure-colour glow washes dark petals to bright pink |
| L5 | Optical logic | Where does light come from? Do translucency, shadow and rim agree with it? | "Backlight" that does not change when the camera moves; no inter-petal shadow |
| L6 | Composition logic | How much of the frame does the subject take? What is cropped? How does the background hold it? | Cut flower floating in a void; portrait clipping; subject merges into black |
| L7 | Expression logic | What should the viewer feel? Does every technical choice serve it? | Correct parameters, no work |

Three failures that recur across projects and are worth checking first:

1. **Mixed coordinate spaces in shaders.** Dotting a view-space vector with a
   world-space direction produces a term that is geometrically meaningless. Pick
   one space — world space is usually right for lighting — and convert normals
   with `inverseTransformDirection(normal, viewMatrix)`.
2. **Grid rows collapsed to a point.** If an outline function reaches 0 at
   `v = 0` or `v = 1`, `computeVertexNormals` produces garbage and the part
   renders as crumpled paper. Clamp the outline to a minimum width.
3. **Degenerate cross-sections.** A blade with only an outline and a longitudinal
   droop has no form. Give it a midrib fold, a blade bulge and a margin curl.

## Gate questions

### Form

- Are inner, middle and outer petal layers distinct?
- Do petals have independent size, rotation, curvature and edge variation?
- Are there visible petal intersections?
- Do leaves connect through petioles and a rachis?
- Are the stem, receptacle, sepals, bud and flower structurally connected?

### Materials

- Is there a PBR identity per zone (petal, leaf, stem, sepal, anther)?
- Do petals show directional veins, thickness/translucency and color gradients?
- Are there per-petal or per-variant color/roughness differences?
- Do leaves avoid plastic/metal looks?

### Light and optics

- Is there a key, fill and rim relationship?
- Does SSS/Fresnel/backlight feel directional rather than uniform glow?
- Are shadows/AO readable without becoming dirty?
- Does bloom only catch cores and thin edges?

### Art direction

- Is the subject placement intentional?
- Is the background doing a job, including pure black if intentional?
- Is there a clear color hierarchy and mood?
- Do particles/dew/sound serve the same idea?
- For constellation / star-map / schematic layers, does the **visual grammar**
  match the intended metaphor, not just the literal topology? Anatomy (veins,
  branches, nerves) is **continuous lines converging on root singularities with
  bare endpoints** — map that literally and it reads as umbrella ribs, firework
  fuses or a botanical chart even when the meaning was "stars rising from a
  flame". A star chart / constellation grammar is **point-dominant**: staggered
  point sizes along short chains, a bright terminal star at each chain end,
  root-offset (`STAR_ROOT_CUT ≈ 0.16`) so nothing converges on a singular knot,
  and material cooling from fire-gold to ice-silver as points rise.
- **Hidden anchors vs visible skeleton:** when anchor curves are only landing
  slots for light points ("骨架只是光点着落点，不能展示"), set line opacity to
  **0**, not a faint alpha like 0.03 — faint lines still read as a dirty wire
  skeleton. Keep the causal layer separate: light lines **only where already
  ignited** (`vAlpha = base * vLit`), so "the butterfly lights the path" stays
  visible without exposing an unlit blueprint.
- Is the background sky continuous from **every** azimuth and distance? Rotate
  90°/180°/270° and pull back: a glowing rectangle or vertical cut line means
  sky atmosphere was staged on a 2D card instead of the dome.

### Motion

- Does the stem bend from a base rather than rotate as a rigid object?
- Do leaves and petals have phase lag and damping?
- Is the paused state readable?
- Are reductions respected for reduced motion and software GL?

### Engineering

- Are geometry, arrangement, materials, lighting, camera and post separated?
- Are random seeds fixed?
- Are geometry/materials/textures reused?
- Is responsive framing handled by camera, not object scale?

## Phase acceptance

| Phase | Acceptance |
| :--- | :--- |
| 1. Natural form | White/clay render still reads as the plant. |
| 2. Materials | Petals stop reading as plastic or paper at multiple angles. |
| 3. Lighting | Clear volume, translucency and spatial separation. |
| 4. Art direction | Composition, color and background form a deliberate image. |
| 5. Motion/post | Static and moving frames share the same quality. |

## Project reference

The full Shader Scenes checklist and current audit live in
`docs/guides/09-procedural-flower-quality-standard.md`.
