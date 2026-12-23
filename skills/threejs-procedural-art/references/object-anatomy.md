# Object anatomy

## Principle

An object is a hierarchy of parts with responsibilities, not a pile of meshes.
Define the silhouette first, then the parts that create it, then the parts that
support it. A convincing object has visible structure, believable connections
and no unexplained floating geometry.

For procedural art, separate:

1. **Morphology** — stable data: part list, counts, dimensions, pivots, delays.
2. **Assembly** — interprets morphology and creates the Three.js scene graph.
3. **Runtime** — opens, bends, sways, changes material or reveals parts over time.
4. **Framing** — decides which parts the audience actually sees.

## Audit questions

- What are the 3–7 largest silhouette-defining parts?
- Which parts connect to which? Is the connection visible?
- Does each part have a pivot and a motion role?
- Which parts are hidden by the current camera? Remove or reframe them.
- Is the hero part over-detailed while supporting parts are placeholders?
- Does a repeated part share geometry/material?
- Can the object be described as a tree without ambiguity?

## Botanical case: peony

The peony is now assembled by the **shared botanical framework**, not by a
species-specific builder. Species identity lives in data; the framework is the
interpreter.

```text
src/sources/procedural/botanical/
├── petalProfile.ts        # species-agnostic parametric petal surface + closed thin shell
├── leafProfile.ts         # species-agnostic parametric leaflet surface
├── flowerSpec.ts          # FlowerMorphology data contract
├── buildFlower.ts         # generic assembler + FlowerMaterialKit injection contract
└── heightFieldTextures.ts # shared height field → normal / detail / thickness pipeline
```

`src/subjects/flora/peony/` owns the species data (`morphology.ts`, `palette.ts`),
the `createPeonySubject` factory (material-kit wiring) and its own `materials/`.
`src/scenes/peony-glow/` keeps only orchestration (`config.ts`, `cameraMove.ts`,
`index.ts`). A new flower needs a new `FlowerMorphology` and a material kit —
never a new builder.

Scene graph produced by `buildFlower`:

```text
FlowerRoot
├── Plant
│   ├── Stem                       # tapered tube, height-driven bend, colour gradient
│   ├── LeafNode[] → Petiole + Rachis + Leaflet[]
│   ├── SideBud
│   └── FlowerBase                 # receptacle + sepals
└── FlowerHead
    ├── PetalWhorl[]               # one unique geometry + material per petal
    └── Reproductive               # carpels + filaments + anthers + pollen
```

| Part | Current state | Remaining risk |
| :--- | :--- | :--- |
| Petals | 5 whorls, 7/9/11/12/11; unique geometry + material per petal; closed thin shell; imbricate roll | Surface still slightly smooth in macro; no real AO |
| Stem | Tapered CatmullRom tube; height-driven bend; green→purple gradient; runs out of frame | No node swellings or internode texture |
| Leaves | 4 nodes × 5 leaflets; keeled cross-section, veins, per-leaflet jitter, translucency | Lobes read slightly too pointed |
| Calyx | Receptacle + 5 sepals built from the same petal profile | Contact shadow under the head is weak |
| Stamens | 128 instanced filaments + anthers + pollen, 5 carpels | Centre runs hot in the top-down view |
| Dew | Instanced drops anchored to petal surfaces via `evaluatePetalSurface` | Good |
| Pollen | Particle field | Keep separate from stamen geometry |

### Morphology vs runtime

`FlowerMorphology` is pure data and must never contain runtime spring state.
The assembly exposes named parts, bounds and frames; the physical rig reads
their local pivots.

Two contracts worth copying for other species:

1. **`stem.foliageSpan`** — leaf nodes and side buds are positioned by height
   within a declared *visible* span, not by fraction of the whole stem curve.
   This lets the stem run out of frame without dragging the foliage with it.
2. **`FlowerMaterialKit`** — the assembler never imports a species material.
   It asks the kit for `createPetal / createLeaf / createStem / createSepal /
   createBud / createReproductive`, and the species answers.

```ts
interface FlowerMorphology {
  id: string;
  whorls: PetalWhorlSpec[];      // count, radius, baseY, profile, tilt, openDelay
  variance: PetalVarianceSpec;   // per-petal jitter, imbricate roll, shingle offset
  reproductive: ReproductiveSpec;
  calyx: CalyxSpec;
  stem: StemSpec;                // points, radii, foliageSpan
  foliage: FoliageSpec;          // leafProfile, rachis, leaflets, nodes
  sideBud?: SideBudSpec;
  bloomFrame: FrameSpec;
  plantFrame: FrameSpec;
  petalSegments: { u: number; v: number };
  petalThickness: number;
}
```

## Realism rules

1. **Connections matter.** A leaf without a petiole looks pasted on. A flower
   without a receptacle looks like a floating prop.
2. **Proportions matter more than polygon count.** Get stem length, flower
   diameter, leaf size and node spacing right before adding detail.
3. **Asymmetry is structural.** Vary leaf angle, petiole length, blade scale and
   stem curvature; do not rotate an identical fan.
4. **Respect the silhouette.** The outer guard petals define the flower; inner
   detail is secondary.
5. **Occlusion is information.** Leaves and sepals should cast contact shadows
   and slightly occlude the flower base.
6. **Visibility is a feature.** If the hero camera only sees the flower head,
   either accept that and remove invisible detail, or add a full-plant preset.
7. **Flat parts are not parts.** A leaf with only an outline and a droop is a
   paper cutout. Give every blade a cross-section: midrib fold, blade bulge,
   margin curl.
8. **Never collapse a grid row to a point.** Clamp the outline to a minimum
   width at both ends; degenerate rows produce garbage vertex normals.

## Prompt hooks

The prompt's anatomy section should name:

- the parts and their hierarchy;
- counts and proportions that matter;
- what connects to what;
- which parts are intentionally hidden or cropped.

Example fragment:

> 植株由锥形主茎、2–3 组具叶柄的复叶、花托与顶生花头构成。花头包含五层花瓣轮、
> 五枚花萼、五枚心皮与 128 根花丝；花瓣基部固定于花托，叶片通过可见叶柄连接主茎。

## Anti-patterns

- Only the hero part is finished; supporting parts are dark placeholders.
- Identical leaf fans attached directly to the stem.
- Dozens of independent meshes where one instanced or merged mesh would do.
- Anatomy described in the prompt but absent from the scene graph.
- A "whole plant" claim while the camera only shows the flower head.
