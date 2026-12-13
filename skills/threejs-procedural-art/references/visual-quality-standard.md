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

The full Luminaria checklist and current audit live in
`docs/09-procedural-flower-quality-standard.md`.
