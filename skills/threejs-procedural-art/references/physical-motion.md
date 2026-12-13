# Physical motion

## Principle

Use **physically inspired procedural motion**, not a full physics engine. The
goal is weight, stiffness, lag and wind response, not rigid-body accuracy.

A plant is a hierarchy of spring chains:

- stem: stiff near the root, softer near the flower;
- petioles: short chains with visible lag;
- leaves: light, low-damping flutter and slight torsion;
- petals: openness driven by a curve, with per-whorl delay;
- dew: follows the petal surface, with optional runoff.

Random jitter is not physics. Every motion needs a source, a stiffness, a damping
and a phase relationship.

## Wind field

Use one shared wind model for the whole subject:

```ts
wind(t) = baseDirection * (lowFrequencyNoise(t) + gustEnvelope(t))
```

- low-frequency noise for steady sway;
- a slower gust envelope for larger excursions;
- a global direction;
- per-part phase offsets, not per-part random directions;
- clamp `delta` and use substeps for stiff springs;
- preallocate vectors; no allocations in the frame loop.

## Spring chain

A simple damped spring per segment:

```ts
const stiffness = k;      // higher near the root
const damping = c;        // avoid endless oscillation
const force = (target - current) * stiffness - velocity * damping;
velocity += force * dt;
current += velocity * dt;
```

Build 3–4 stem segments and 1–2 petiole segments. The flower head should lag
behind the stem tip. Leaves should inherit petiole motion and add a small
independent flutter.

Do not rotate the whole root and call it wind. That reads as a floating object,
not a plant.

## Petal motion

- `setOpenness(value, stagger)` drives tilt and radial expansion.
- Per-whorl `openDelay`: outer whorls open first, inner whorls follow.
- Petal shader sway should be driven by `uTime` and `uSwaySpeed`; use per-layer
  phase offsets to avoid synchronized motion.
- Add a subtle secondary oscillation after the main opening so petals do not
  freeze at the end of the curve.
- Approximate collision by clamping tilt/overlap; full petal self-collision is
  not worth the cost.

## Dew and runoff

- Anchor dew to the analytical petal surface.
- Flatten along the normal to suggest surface tension.
- Tilt with the petal; do not leave drops in world space.
- Optional: a few hero drops slide along the surface and disappear; keep the
  rest static.
- If runoff is added, it must respect density controls and reduced motion.

## Collision approximation

Full collision is unnecessary. Use one of:

- clamp petal tilt against a maximum overlap angle;
- treat petals as planes and reject deep intersections;
- offset inner whorls slightly in the radial direction;
- reduce opening scale for layers with high overlap.

State the approximation in the prompt. Do not claim real collision if you are
clamping.

## Reduced motion and fallback

- `prefers-reduced-motion`: reduce wind amplitude, stem sway and petal flutter;
  keep the opening curve slow but stable.
- Software WebGL: reduce update frequency or use a simpler leaf flutter; avoid
  per-frame matrix churn.
- Keep a stable rest pose so the scene is readable when paused.

## Performance budget

- 3–5 spring chains, not one per leaflet.
- Instanced or merged leaf/petal geometry.
- No per-frame `new Vector3()`/`Matrix4()`.
- Clamp `delta` to avoid post-background jumps.
- Test with the timeline paused and playing; motion should look plausible in both.

## Anti-patterns

- Root rotation as the only wind response.
- Independent random sine waves with no shared direction.
- High-frequency jitter that aliases on mobile.
- Full rigid-body engine for a few leaves.
- Dew that drifts away from the petal or ignores opening motion.
- Claiming collision when only visual offsets were used.
