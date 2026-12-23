# Mother Script Contract

The mother script lives at `docs/creative/<scene-id>.md`. It is code-free and is
the single source of truth for the artwork. Implementation records live at
`docs/scenes/<scene-id>/<NN>-<slug>.md` and must reference the mother script.

## Required sections

| § | Title | Must contain |
| :--- | :--- | :--- |
| 0 | 先回答三个问题 | What relationship/change is filmed; what the viewer retells; how each frame serves causality. For rewrites, §0.1 names the structural failure of the old version. |
| 1 | 故事 | 1-sentence / 3-sentence / 1-paragraph; kernel + allusion + anti-cliché; character table; emotional curve with exactly one climax. |
| 2 | 世界观与空间 | Layer table with world Y coordinates; composition and sight axis; negative space; color/temperature contract; material language. |
| 3 | 因果链 | Numbered cause → effect → visible evidence (frame ids). Every visual change must have a cause. |
| 4 | 效果与技术规格 | Per-layer spec: shape, counts, material, color, motion, coupling, upper bounds, forbidden forms. No code. |
| 5 | 时间轴（幕表） | Act index, seconds, progress, act name, picture task, key events. Boundaries on frame boundaries. |
| 6 | 逐帧分镜 | One row per 0.5s (30 frames at 60fps). Columns: frame range, seconds, camera, subject, light/volume, event, emotion. |
| 7 | 关键帧锚点 | Frame-exact acceptance points, including opening and ending anchors (loop closure or single-pass terminal hold). |
| 8 | 下游发散指令 | A copy-paste prompt block naming the same parts/counts/materials/motions/constraints as §4–§7. |
| 9 | 验收清单 | ≥10 checkable "viewer can see/say" items, including ending contract (loop closure or single-pass terminal hold), climax readability, portrait framing, forbidden-form checks. |
| 10 | 与当前实现的关系 | Table mapping each layer to its owning file/module and status; links the implementation doc. |

## Script boundaries: what a mother script must not prescribe

A script is the source of truth for **what is seen in the frame and how it
behaves over time**, not for app UI chrome.

- **Do not prescribe HUD components or placements** (e.g. "add a minimal preset
  bar floating above the bottom playback dock"). Mother script v3.0 of
  `butterfly-starmap` prescribed that bar and produced `CameraLensBar` on top of
  the platform's existing `SettingsDrawer`, duplicating controls and covering
  the artwork until the user asked to remove it. Instead, specify **interaction
  capabilities**: camera preset ids/labels, `framing` intent, `minDistance` /
  `maxDistance`, manual orbit/zoom yielding immediately, how auto-drift resumes,
  and optional hotkeys (`1`–`4`). Where buttons live (settings drawer, top bar)
  is a platform UX decision (`docs/platform/06-ux-information-architecture.md`).
- **Classify every atmospheric medium by ownership in §2 / §4.8** — write in
  the layer table whether it is an **environment shell** (moon haze, atmospheric
  shafts, horizon mist → 360° sky dome shaded by view direction, seamless at any
  camera azimuth/zoom) or a **local light medium** (wick halo, flame wash →
  billboard at a subject-attached position). Never write ambient sky/mist specs
  like "place a 12 m × 2 m glow plane at z = −2.8", which directly translate into
  visible 2D cards when the user orbits or zooms out.

## Frame math

- `totalFrames = duration × fps` (30s × 60fps = 1800).
- Frame id at time `t` seconds: `F = round(fps × t) + 1`, zero-padded to at
  least 4 digits (`F0001`, `F0421`). Five digits appear naturally beyond 9999
  (`F10801` for 180s at 60fps).
- A 0.5s row covers `fps / 2 = 30` frames. Row `k` (0-based) spans
  `[k·30 + 1, (k+1)·30]` and seconds `[k·0.5, (k+1)·0.5)`.
- Progress `p = t / duration`. Act boundary progress must equal its seconds /
  duration to 4 decimals.
- Loop closure: `F0001 ≡ F(totalFrames + 1)`. The script must state that
  envelopes, camera keys and particle lifetimes make this true by construction.

## Act structure defaults

Default 30s / 8 acts. Recommended skeleton (adapt names, keep one climax):

1. 静（establish the container/subject at rest）
2. 蓄（pressure/energy builds）
3. 发（first release）
4. 展（the released thing takes its shape）
5. **高潮：空与满 / 借与还 / 泥明**（a relationship, not peak brightness）
6. 收（return begins）
7. 盈/回响（brighter than opening, then settles）
8. 归（equals opening exactly）

Act lengths need not be equal; the climax act should be long enough to read
(≥ 3s). Every act boundary must appear in both §5 and §6.

## Ending modes

Declare the ending contract in the header, §6/§7 and §9:

- **Loop（首尾无缝闭环）**: `F0001 ≡ F(totalFrames + 1)`. Envelopes, camera keys
  and transient particle lifetimes must make this true by construction.
- **Single-pass（单程叙事 / 终帧定格）**: `F(totalFrames + 1)` is the terminal
  frame anchor, not a wrap of `F0001`. State the final state and held duration,
  and confirm nothing resets. `check_script.py` accepts either mode as long as
  the opening `F0001` and ending `F(totalFrames + 1)` anchors exist.

## Anchors

Each anchor row: frame id, seconds, progress, event, acceptance point. Minimum
anchors: opening, first release, shape legible, climax peak, return start,
return complete, echo peak, ending anchor (equals-opening for loop, terminal
hold for single-pass). Anchors must be findable inside a §6 row; never place an
anchor between rows.

## Downstream prompt (§8)

Write as a blockquote that another model can copy verbatim. Include:

- story in three sentences and the required retell sentence;
- space/composition with numeric coordinates and negative-space ratios;
- color contract with hex values and warm/cool ratio;
- subject anatomy/material with counts and forbidden forms;
- particle/field topology if applicable;
- act-by-act narrative with seconds;
- motion/interaction/ending-contract constraints;
- layer ownership (`src/subjects` vs `src/effects` vs `src/scenes`).

The prompt must not contain numbers that contradict §4–§7. When implementation
changes a count, curve or material, bump the prompt version in
`sceneDetails.ts` and write the change back here.

## Acceptance list (§9)

At least 10 items. Each item must be observable in a frame or retellable by a
viewer. Include at least:

1. retell sentence after 30s;
2. opening calm state;
3. first release readability;
4. shape/structure legibility mid-piece;
5. climax relationship readability;
6. return completeness (nothing vanishes without cause);
7. echo brighter than opening;
8. ending contract: loop closure equality (`F0001 ≡ F(totalFrames + 1)`) or
   single-pass terminal hold (final anchor holds without reset);
9. portrait framing keeps subject + climax in frame;
10. one forbidden-form check (no rainbow, no hard rings, no floating dot, etc.).

If the work declares a switchable `look`: add checks that `natural` matches the
baseline exactly, the default atmosphere state meets its tone/hue targets, and
switching only changes the atmosphere layer (subject, composition, camera,
timeline and motion unchanged).

## Versioning

Header line: `> 版本 vX.Y · 时长 / 帧率 / 总帧数 / 循环方式 · 画幅`.
Bump Y for layer/frame changes, X for story restructuring. Record the reason in
§0 or §10. `sceneDetails.prompt.version` must be bumped whenever anatomy,
counts, materials, motion or constraints change.
