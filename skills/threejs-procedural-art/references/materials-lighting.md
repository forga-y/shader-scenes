# Materials and lighting

## Principle

Realism comes from **contrast between material zones**, not from making
everything glossy or emissive. Each part should have a distinct response to
light: petals scatter, leaves transmit a little, stems stay waxy, anthers glow,
dew refracts.

Use physically based values where possible and keep the bloom threshold high.
A scene where every part blooms reads as a toy, not a plant.

## Material zones

### Petals

- `MeshPhysicalMaterial` with sheen, low clearcoat, roughness ~0.55–0.75.
- Base → mid → tip color gradient; per-petal variation, not one uniform hue.
- Normal map, thickness map, subtle fiber/vein detail.
- Subsurface approximation: backlit wrap + Fresnel edge + distance-to-heart
  attenuation. Keep it directional; avoid uniform emissive fill.
- Outer guard petals: larger, slightly thicker, less saturated, different
  opening curve.

### Leaves

- `MeshPhysicalMaterial` with double-sided geometry and correct normals.
- Roughness map or procedural variation; midrib and vein normal map.
- Small transmission or custom backlit translucency; leaves should darken
  against the light but glow at thin edges.
- Sheen for the waxy cuticle; clearcoat very low.
- Do not make leaves flat black. Add a weak rim/back light so the silhouette
  separates from the background.

### Stem and petioles

- Waxy green, roughness ~0.45–0.65, clearcoat ~0.1.
- Vertical striation via subtle normal/roughness variation.
- Node rings and slight color shift at attachment points.
- Taper the stem and petioles; avoid a constant-radius cylinder.

### Calyx and sepals

- Waxy green with a rose/purple edge; underside darker.
- Normal map for fine surface grain.
- Contact shadow at the receptacle; sepals should wrap the flower base.

### Stamens

- Filaments: matte warm color, low metalness, slight curvature variation.
- Anthers: emissive core with a rougher pollen coating; avoid a single flat
  emissive color.
- Pollen: optional instanced grains or point sprite; keep separate from anther
  geometry so it can animate.

### Dew

- IOR ~1.333, transmission high on hardware, clearcoat.
- Flatten along the surface normal to suggest surface tension.
- Anchor using the analytical petal surface, not a guessed local offset.
- Optional runoff: a few hero drops slide slowly; do not simulate all drops.

## Lighting

A three-point studio rig is a starting point, not a guarantee of realism.

1. **Key** — defines the main form; place high and slightly to one side.
2. **Fill** — lifts the shadow side without flattening it.
3. **Rim/back** — separates petals and foliage from a dark background; essential
   for stems and leaves.

Add:

- environment IBL for subtle reflections;
- a warm core light inside the flower;
- contact shadows at the receptacle, leaf axils and stem base;
- an exposure/bloom calibration pass; bloom threshold should only catch the
  core, anthers and thin petal edges.

## Procedural texture rules

- Generate textures at 512 or 1024; share them across all petals/leaflets.
- Set color space correctly: color maps in sRGB, normal/roughness/thickness in
  linear/no color space.
- Use Sobel or similar for normal maps; do not fake veins with high-frequency
  color noise alone.
- Set anisotropy from renderer capabilities, with a software-GL fallback.
- Dispose every generated canvas texture through the disposable registry.

## Anti-patterns

- Uniform emissive glow across petals, leaves or stem.
- Plastic leaves with no vein or roughness variation.
- Bloom so strong that material zones disappear.
- Dew floating above the surface or not following petal motion.
- Reusing one material for petals, sepals and leaves with only color changes.
- High-frequency texture noise that aliases at mobile resolution.
