# Shader Scenes Conventions for Scene Scripts

## Architecture (one-way dependency)

`src/subjects/` (what a thing is) → `src/effects/` (how it is seen) →
`src/scenes/` (this artwork). Subjects must not import effects or scenes.
The mother script's §8 must state this ownership explicitly so downstream
models do not put particle shaders inside a subject.

- Scene contract: `src/types/scene.ts` (`SceneModule`, `SceneDetail`,
  `ScenePromptSpec`, `SceneContext`, `SubjectFrame`, `CameraMove`).
- Registry: `src/registry/scenesRegistry.ts`; detail/prompt:
  `src/registry/sceneDetails.ts`. The scene id must match folder, registry
  entry, detail key and `docs/creative/<id>.md`.
- Prompt formatter: `src/utils/scenePrompt.ts`.
- Camera: `src/engine/CameraController.ts`, `src/engine/cameraMove.ts`.

## Two subject tracks

Decide in §4 before writing any layer:

- **Physical** (tiger, peony, bottle, lotus): anatomy, PBR/subsurface, real
  lighting, believable object. Contour is a fitting target.
- **Field** (memory-tree, plume, mist): mask/envelope/density, additive
  emission, timeline energy. Contour is a mask. Bark grain and Lambert shading
  are the wrong toolkit here.

Reference case studies: `src/scenes/memory-tree/` (field),
`src/scenes/particle-fountain/` (physical vessel + field plume),
`src/scenes/plum-rain/` (physical flora + mirror pool),
`src/scenes/mud-and-skylight/` (physical lotus + underwater world).

## Doc layout and numbering

- `docs/creative/<scene-id>.md` — mother script (this skill's output).
- `docs/creative/README.md` — index; add a row when a new mother script lands.
- `docs/scenes/<scene-id>/<NN>-<slug>.md` — implementation record. Existing
  numbers stay stable; new docs use the next unused number (currently up to 43;
  next 44).
- `docs/README.md` — master index; update both creative and scenes sections.
- `AGENTS.md` — project rules; read before changing architecture.

## Metadata sync checklist

After the script is implemented or revised:

1. `scenesRegistry`: title, subtitle, techStack, coverImage, coverCaption,
   description, highlights.
2. `sceneDetails`: statement (from §1.1 paragraph) and `prompt` with version
   bump whenever anatomy/counts/materials/motion/constraints change.
3. `src/audio/music/scores.ts`: two tracks per scene, distinct timbres,
   sections aligned to acts.
4. Cover: real rendered frame via the capture script, not SVG; update
   `scripts/capture-covers.mjs` ratio.
5. `docs/creative/README.md`, `docs/README.md`, implementation doc, memory.

## Palette and lighting conventions

- Four palettes per scene is the current norm; keep old palette ids when
  rewriting so persisted preferences survive.
- Cool/warm ratio is a contract (e.g. 78/22); warm is reserved for named
  elements (core, nucleus, echo). No rainbow/neon.
- Lighting mood comes from `SceneContext.setLightingMood`; subjects that need
  real light directions must receive `context.lighting`, not hard-coded vectors.
- Additive particle layers: cull back faces at generation, multiply alpha and
  color by `formed`, soft-compress brightness, sample by projected area.

## Camera conventions

- `SubjectFrame` with portrait override; `CameraMove.shots` are offsets relative
  to the preset pose, sampled by progress; first key equals last key.
- Target offset上限 +0.5 in particle-fountain-like compositions so the base
  stays in frame at climax; roll ≤ ~1.5°.
- `maxDistance = fitDistance × 1.28`; contain presets must not dolly closer than
  fitDistance or portrait crops the subject.
- 自由旋转缩放是默认交互：脚本写明 `framing:'none'` 预设的宽 `minDistance/maxDistance`、
  拖拽/滚轮立即接管并把自动运镜置关（`manualCamera=true, autoDrift=false`）、重开自动运镜
  或恢复默认平滑滑回导演轨迹。机位按钮与自动运镜开关由平台放在设置抽屉（数字键 `1`–`4`
  辅助切镜），**脚本不得要求新增常驻悬浮镜头栏**（见 `script-contract.md` 边界节）。
- 天空/月晕/大气光柱/地平线雾环在 §2 标为**环境壳**（360° 天幕按视线方向绘制、球心随相机），
  不要写固定世界坐标的面片尺寸与位置；只有灯芯、火种等局部光源写具体世界坐标与 `softGlow`。

## Research and reuse before implementation

Before implementation starts (or when a new subject form / material / motion /
interaction has no proven local pattern), do a bounded reference pass: check the
existing subject/effect/scene library and local docs first, then search public
references (official docs, maintained open-source implementations, showcases).
Reuse proven mechanisms, not the example's style or theme; check API version and
license; validate the riskiest part with a minimal prototype. Record source,
license and borrowed-vs-adapted decisions in the scene implementation record.
Detailed protocol: `threejs-procedural-art` skill `references/reference-research.md`.

## Reality baseline vs atmosphere look

Separate the two layers in the mother script; never treat them as either/or:

- **Reality baseline** — the credible ungraded "negative": subject form, material
  response, light direction, natural colour relationships and value range.
  Without a grade the image must still hold up; atmosphere must not hide weak
  form or plastic materials.
- **Atmosphere layer** — the default finished look: tone distribution (dark
  ratio), dominant hue, cool/warm balance, light ratio, media density (mist /
  dust / shafts), bloom / exposure, post grade and palette-slot transforms. It is
  designed, not a filter or global brightening — and it is not automatically
  dark neon.
- **Boundary**: the atmosphere layer may change palette / light multipliers /
  media / post, never subject geometry or counts, composition, camera, timeline
  causality or motion phases (same photo, different film/grade).
- **Optional `look` toggle** — `natural` (exact baseline identity) vs atmosphere
  (default finished look) is scene-level opt-in. Only specify it when the concept
  benefits from both readings; otherwise write one atmosphere direction (e.g.
  `frostborn`). If opted in, name the two states, the default, what changes, and
  acceptance (same-progress baseline diff, quantified atmosphere targets,
  toggle/palette switching, portrait and software GL).
- Implementation and detailed checks: `threejs-procedural-art` skill
  `references/atmosphere-look.md`; canonical repo guide:
  `docs/guides/42-atmosphere-look.md`.

## Scroll-driven narrative (opt-in)

Only when the work is designed to be advanced by the viewer (e.g. `frostborn`).
The mother script must state: unified progress mapping for wheel / touch drag
(never one wheel tick per act), forward/reverse/stop-hold behavior, keyboard
steps, autoplay sharing the same timeline and pausing when the viewer scrolls,
ending mode (single-pass terminal hold or loop), and reduced-motion behavior.
Keep pacing intent in §4/§6 (not implementation constants); platform opt-in
(`interaction:'scroll'`, `scrollTitle`, optional `scrollConfig`) belongs in §10.
Implementation contract and pitfalls: `threejs-procedural-art` skill
`references/scroll-narrative.md`.

## Verification conventions

- Dev server port 3009; screenshot scripts must set
  `BASE_URL=http://localhost:3009`.
- Capture before/after at identical progress values; judge regressions from
  frames, not memory.
- `npm run typecheck` and `npm run build` must pass.
- Near-view acceptance uses the close-up preset (e.g. 瓶口涌光), not the default
  wide shot; faceting and material failures only show up close.
