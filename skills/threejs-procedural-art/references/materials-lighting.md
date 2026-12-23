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

### three.js material/light traps (probed on r175; re-verify after upgrades)

The repository currently pins `three@0.187.0` (see `docs/platform/39-three-r187-upgrade.md`).
Re-run the probe before relying on version-specific behavior after a renderer upgrade.

1. **`material.envMapIntensity` is ignored when the environment comes from
   `scene.environment`.** The renderer overwrites the uniform with
   `scene.environmentIntensity` (`material.envMap === null && scene.environment !== null`).
   Per-material reflection control (dew, glass) requires assigning
   `material.envMap = envTexture` explicitly — only then is the material's own
   `envMapIntensity` respected.
2. **`RoomEnvironment` PMREM is HDR and very bright.** At
   `scene.environmentIntensity = 1` it is an omnidirectional flood that supplies
   most of a lit subject's brightness and erases key/rim modelling. Probe it:
   null the environment for one frame and compare. Dark scenes need a
   mood-level `scene.environmentIntensity` around 0.10–0.16, with directional
   intensities raised into proper physical units (key ≈ 3–5).
3. **A mood is light geometry + colour + intensity + environment level**, not
   just colours. If every mood shares one key position, a "backlit" mood is
   still front-lit. Positions belong in the mood preset, and the light-direction
   snapshot shared with shaders must be mutated in place (uniforms hold the
   same Vector3/Color references).
4. **Translucency needs a backface term.** The usual forward-scatter lobe
   `pow(dot(V, -normalize(L + N*distortion)), p)` collapses to ~0 when the light
   is 50° off the view axis. Multiply it by `saturate(dot(-N, L))` so light has
   to actually hit the back of the petal, and keep the strength high enough that
   `transmitted × pigment` still reads (0.07 × pigment is invisible).
5. **Cool fill on deep red petals desaturates to grey-peach.** The green/blue
   content of a violet fill plus broad specular lifts a dark red albedo toward
   neutral. Keep the cool fill low (≈ 0.15–0.2) and let translucency carry the
   shadow side; reduce `specularIntensity` on velvet petals rather than sheen alone.
6. **Depth-of-field bokeh focus must follow the camera.** A hard-coded focus
   distance turns the whole dust field into giant discs whenever the camera
   pulls back (narrow aspect, portrait framing). Recompute
   `camera.position.distanceTo(subject)` each frame, and cap the in-focus
   particle alpha so far framings do not read as snow.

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
