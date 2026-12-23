# Framing and performance

## Principle

The object lives in world units. The viewport is a camera problem. Never scale
the object to fake responsiveness: that changes lighting, depth, bloom, contact
shadows and interaction scale.

Use a `SubjectFrame` and let the shared camera fit it.

## SubjectFrame

```ts
interface SubjectFrame {
  target: [number, number, number];
  halfWidth: number;
  halfHeight?: number;
  padding?: number;
  /** Optional frame used when aspect < 1; omit to share the landscape frame. */
  portrait?: Omit<SubjectFrame, 'portrait'>;
}

interface SceneModule {
  getSubjectFrame?(): SubjectFrame;
}
```

- `halfWidth` / `halfHeight` are the subject's half extents in world units;
- `padding` ≥ 1, usually 1.03–1.10;
- `target` is the composition center for `contain` presets;
- return the current frame after runtime scale changes.

### Landscape and portrait are different compositions

Landscape is limited by height, portrait by width. The same frame therefore
produces a wide, letterboxed-looking composition in portrait: either the subject
is clipped, or it is shrunk into the middle with empty bands above and below.

When the subject is wider than it is tall, declare a `portrait` frame instead of
accepting that. Usually the right move is to lower `target` so the subject sits
in the upper half and the supporting structure (stem, foliage, base) fills the
lower half — a portrait is a tall picture, not a wide picture with bars.

## Fit math

For a perspective camera:

```ts
const vFov = camera.fov * Math.PI / 180;
const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
const distanceH = (halfWidth * padding) / Math.tan(hFov / 2);
const distanceV = (halfHeight * padding) / Math.tan(vFov / 2);
const fitDistance = Math.max(distanceH, distanceV);
const distance = Math.max(nominalPresetDistance, fitDistance);
```

Place the camera along the preset's observation direction at that distance.
Keep the preset's look direction; only the distance changes.

## Preset intents

`CameraPreset.framing`:

- `contain` — the full subject should be visible; camera may pull back.
- `none` — keep the preset distance; use for intentional macro crops or tight
  compositions. A `none` preset may declare `minDistance` / `maxDistance` for
  deliberate macro push-ins (e.g. `minDistance` below the default) or wide
  overviews (larger `maxDistance`). Omit them to keep engine defaults.

Do not mark every preset `contain`. A macro shot that always shows the whole
flower is not a macro shot.

## Manual camera control

Free orbit and zoom are the platform default, not an optional bonus. The user's
orbit/zoom is authoritative; once the user interacts, a viewport resize or the
timeline must not steal the camera back.

**Two separate flags — keep them in sync.** In `CameraController`, `manualCamera`
(user holds the current pose) and `autoDrift` (director move is enabled) are
different things. The classic bug: `OrbitControls` `start` sets
`manualCamera = true`, so the director move stops internally, but `autoDrift`
and the React state stay `true` — the UI still reads `自动运镜 · 开` and clicking
it calls `setAutoDrift(false)` (a no-op for recovery), forcing a double-click to
get the director camera back.

The contract that works (`CameraController` → `EngineHost` → `SceneViewport`):

1. On `controls` `start` (drag or wheel): stop transitions, set
   `manualCamera = true` **and** `autoDrift = false`, and broadcast
   `CameraControlState`. Scroll-narrative scenes disable `controls.enabled`
   first, so their wheel never fires `start` or hijacks scroll progress.
2. Expose `getControlState()` / `subscribeControlState()` on `CameraController`
   and forward them on `EngineHost` (`getCameraControlState` /
   `subscribeCameraControl`). React reads initial state on `host` mount (also
   covers `reducedMotion` turning `autoDrift` off during bootstrap) and syncs
   via `useEffect(() => host.subscribeCameraControl(...), [host])` so the
   auto-drift toggle immediately reads off during manual control.
3. In React handlers, never call `host.setAutoDrift()` inside a `setState`
   updater (StrictMode double-invokes updater side effects). Compute
   `const next = !autoDrift`, call host and setter side by side.
4. `setAutoDrift(true)` must clear `manualCamera`, reset `lastShotIndex = -1`
   (so the first resumed frame is not treated as a shot cut), and glide back via
   damping (`isTransitioning = true` when a `moveSampler` exists) — never snap.
   `handleResetDefaults` must also call `setAutoDrift(true)` so reset always
   restores the director camera.

**Orbit & zoom ranges:**

- For `framing: 'none'` presets that advertise free zoom, declare explicit wide
  `minDistance` / `maxDistance` (e.g. 0.55–24 m for a tabletop-scale subject);
  otherwise camera `minDistance` defaults or `maxDistanceScale` can make zoom
  feel locked.
- Large or manually explored scenes should declare `SubjectFrame.orbit` around
  the subject/world centre; keep elevation limits **constant** (never raise the
  floor as distance grows), settle `controls.target` before enabling polar
  limits, and for open-sky scenes without a floor allow a generous pitch range
  (e.g. −35° to +74°).

**Where the controls live in UI:** camera presets and the auto-drift toggle
belong in `SettingsDrawer` (shortcut `S`), supplemented by keyboard presets
(`1`–`4` via `useViewportHotkeys`). Do **not** add a persistent floating preset
bar over the artwork bottom — it covers the piece and duplicates the drawer
(`SettingsDrawer` preset buttons can carry shortcut numbers in `title`).

## Safe areas

The HUD occupies space. On mobile, the top bar and bottom playback dock can cover
the subject. Either:

- add extra padding or a vertical offset to the frame; or
- reserve a safe-area factor per breakpoint.

Do not let the hero flower sit under the bottom playback dock.

## When one frame is not enough

A flower head and a whole plant need different frames. Options:

- add a per-preset `CameraPreset.subjectFrame` override;
- add a `portrait` variant to the frame;
- expose a separate "plant portrait" scene preset.

`getSubjectFrame()` has no preset argument in the current contract. If per-preset
lookup is genuinely needed, change `src/types/scene.ts` deliberately instead of
documenting a non-existent API.

Do not shrink the whole plant frame until the flower head is unusably small.

## Camera choreography (运镜)

A scene with moving petals and a frozen camera still reads as a still life.
If everything in frame moves except the lens, the piece has no cinematography.
Declare a camera move as **offsets relative to the resolved preset pose**:

```ts
interface CameraMoveKey {
  at: number;            // 0..1 timeline progress
  dolly?: number;        // distance multiplier, default 1
  orbit?: number;        // azimuth offset, degrees
  elevation?: number;    // pitch offset, degrees
  zoom?: number;         // FOV multiplier, default 1 (a smaller value narrows the lens)
  roll?: number;         // Dutch angle, degrees
  target?: [number, number, number]; // look-at offset
}

interface CameraMove {
  keys: CameraMoveKey[];          // start key should equal end key (looping)
  loop?: boolean;                 // default true; false = single-pass clamped to [0,1]
  breathe?: {                     // integer-cycle micro motion on top
    cycles?: number; phase?: number;
    dolly?: number; orbit?: number; elevation?: number; roll?: number;
  };
}

interface SceneModule {
  getCameraMove?(): CameraMove | null;
}
```

`src/engine/cameraMove.ts` samples this with periodic cubic Hermite
(Catmull-Rom tangents, wrap-around) by **timeline progress**, and
`CameraController` adds the offsets to the preset's cached spherical pose.
Rules that keep it cinematic instead of nauseating:

- **Relative only.** Never write absolute positions. The preset decides *where
  to look*; the move decides *how to approach, circle and rise*. One move then
  works on every preset (hero, macro, mandala, calyx, plant).
- **Progress, not wall time.** Scrub the timeline = scrub the lens; pause =
  freeze the frame. `fract(time * speed)` desynchronises the loop from the UI.
- **Start key = end key, C1 at the seam (looping default).** Single-pass
  narratives set `loop: false`: progress is clamped to `[0, 1]`, keys compile as
  a one-way spline with zero tangents at both ends, and `progress = 1` holds the
  final key instead of wrapping to the opening. `breathe.cycles` must be an
  integer.
- **One long take with an arc.** Establish far → push in while arcing right →
  glide low and lateral → crane up to a top-down → pull back to the opening.
  Change direction (e.g. orbit +25° then back to −5°) and height (low → high)
  so the move has a beginning, turn and release.
- **Match angles to the story beat.** Low angles only when the subject's
  silhouette is at its best; top-down only when the interior is fully open.
- **Small doses.** Dutch roll ≤ ~1.5°, FOV zoom within ±10%, orbit rarely past
  ~30° from the base pose. The move should feel like a dolly, not a spin.
- **Clamp in the engine.** Distance stays above the camera minimum, elevation
  stays inside the polar limits, FOV inside [18°, 78°]. Macro presets are the
  test: a dolly of 0.82 must not put the lens inside the subject.
- **Roll after `controls.update()`.** OrbitControls calls `lookAt` every frame;
  `camera.rotateZ(roll)` must run after it.
- **Yield to the user.** Any drag or wheel sets `manualCamera`, which disables
  the move until a preset is re-selected or the auto-move toggle is turned on
  again (glide back with damping, never snap). Scenes without a move keep the
  legacy gentle drift.

## Performance budgets

Measure, do not guess.

- Draw calls: merge static parts; use `InstancedMesh` for repeated petals,
  stamens, leaves, dew, pollen. A few dozen petals as separate meshes is usually
  acceptable; hundreds are not.
- Geometry: share geometries across variants; avoid rebuilding on slider input.
- Textures: one shared procedural texture set per material family; 512 is often
  enough on mobile.
- Per-frame allocations: no `new Vector3()` or `Matrix4()` inside the loop.
- DPR: cap at ~1.65; software WebGL gets lower quality.
- Bloom: high threshold; do not bloom foliage.
- Physics: 3–5 spring chains; not one per leaf.
- LOD: if petal/leaf counts grow, reduce distant detail before reducing quality
  of the hero close-up.

Add a development-only toggle for `renderer.info` and frame timing if needed; do
not ship UI for it.

## Test matrix

At minimum:

- 390×844 portrait;
- 768×1024 tablet portrait;
- 1024×768 landscape;
- 1440×900 desktop;
- one ultrawide or square aspect if the composition depends on it.

Check:

- subject fully visible in `contain` presets;
- intentional crop remains intentional in `none` presets;
- no HUD overlap;
- no horizontal page overflow;
- manual zoom persists across resize;
- preset selection restores framing.

## Anti-patterns

- `window.innerWidth < 768 ? 0.7 : 1` object scale.
- Rebuilding geometry on every slider tick.
- One frame for both a macro shot and a whole-plant shot.
- One frame for both landscape and portrait when the subject is wide.
- Ignoring the HUD safe area.
- Refitting the camera while the user is orbiting.
- Using bloom to hide weak material/lighting work.
- Everything in the frame moving while the camera sits still.
- Absolute camera keyframes hard-coded in a scene instead of offsets over the preset.
- Camera motion driven by wall-clock time so it ignores pause and timeline scrub.
- Large Dutch angles, FOV whips or full orbits in a quiet, contemplative piece.
