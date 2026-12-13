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

Current parts in `src/effects/peony-glow/objects/PeonyBuilder.ts`:

| Part | Current state | Risk |
| :--- | :--- | :--- |
| Petals | 5 whorls, 7/9/11/12/11 = 50 meshes; SSS and dew | Strongest area; check overlap and outer guard petals |
| Stem | One CatmullRom tube, constant radius | No nodes, taper, petioles or bend hierarchy |
| Leaves | 3 leaf nodes × 3 leaflets, one shared blade | No petioles, veins, translucency or independent motion |
| Calyx | Receptacle + 5 sepals | Wax/underside color and contact shadow are weak |
| Stamens | 128 instanced filaments + anthers, 5 carpels | Pollen grains and filament elasticity are missing |
| Dew | 80+ instanced drops anchored to petal surfaces | Good; add runoff only if it earns its cost |
| Pollen | Particle field | Keep separate from stamen geometry |

Recommended plant tree:

```text
PeonyPlant
├── Stem
│   ├── StemNode[]              # taper, color shift, bend segments
│   ├── LeafNode[]
│   │   ├── Petiole             # visible connection to the stem
│   │   └── CompoundLeaf
│   │       ├── Leaflet[]       # serration, midrib, veins
│   │       └── LeafMaterial    # sheen, translucency, roughness map
│   └── SideBud?                # optional; adds plant architecture
├── Receptacle
│   ├── Calyx / Sepals
│   └── FlowerHead
│       ├── PetalWhorl[]        # count, radius, tilt, open delay
│       ├── StamenCrown
│       ├── Carpels
│       ├── DewAnchors
│       └── Pollen
```

### Morphology vs runtime

Keep flower-head morphology and whole-plant morphology separate:

```ts
interface PeonyWhorlSpec {
  count: number;
  radius: number;
  width: number;
  length: number;
  baseTilt: number;
  openTiltBoost: number;
  openDelay: number;
  hasDew: boolean;
}

interface PeonyPlantMorphology {
  stem: StemSegmentSpec[];
  leafNodes: LeafNodeSpec[];
  flower: { whorls: PeonyWhorlSpec[]; stamenCount: number };
  bud?: BudSpec;
}
```

The plant spec should not contain runtime spring state. The assembly should
expose named parts, bounds and a frame; the physical rig should read their
local pivots.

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
