# 24 · 记忆之树 v7.7 —— 终帧定格最终效果 + 播放模式按钮

> 反馈：① 循环图标不合理（两个环形箭头容易被读成"重播 / 刷新"）；② 单次播放到结尾时树又暗下去、回到只有火种的开场，看着像"重置"，应该定格在最终效果。

## 1. 终帧定格在「整树炽亮 + 倒影」（`scenes/memory-tree/index.ts`）

原来的叙事为了循环无缝，在 S8 俯视水镜后半段加了 `sleep`：全树熄灭、火种重新亮起，回到与 S1 同态。
默认改成单次播放后，这个结尾就被读成"播完重置了"。

v7.7 取消 `sleep`：

| 量 | v7.5 | v7.7 |
| :--- | :--- | :--- |
| `awake`（uIgnite） | `easeOutCubic(frontRaw/0.06) · (1 − sleep)` | `easeOutCubic(frontRaw/0.06)`，此后一直亮到结尾 |
| `ignite` / `fieldIgnite` | `… · (1 − sleep)` | 去掉 `(1 − sleep)` |
| `resonance` | `phaseBell(p, 0.66, 0.94) · (1 − sleep)`（0.80 峰值后回落，0.94 归零） | `easeInOutCubic(clamp((p − 0.64) / 0.20))`：S6 末 → S7 升到峰值，**保持满值到终帧** |
| `seedFade` | `max(emberOut, sleep)` | `emberOut`（S2 送出能量后熄灭，此后不再点亮） |
| `pulseStrength` | `… · (1 − sleep) · (0.95 + 0.30·resonance)` | 去掉 `(1 − sleep)` |

- 终帧（p = 1.0）：`awake = 1`、`ignite = 1`、`resonance = 1`、`ember = 0` → 整树炽亮、倒影完整，镜头已由 S8 升起拉回定场机位（S1 起幅），定格在"整树燃尽 + 月轮 + 水面倒影"的全景。
- 单次播放走到 30.0s 停在结尾（`isPlaying = false`），画面保持这一帧不动。
- 手动开循环时，1.0 → 0.0 是一次干净的硬切（终帧全景 → 开场黑场 + 火种），不再追求"熄灭过渡"。
- `sceneDetails` prompt → v7.7（叙事、S8 描述、包络公式、约束"终帧必须定格在整树炽亮"全部同步），`scenesRegistry` 描述与 statement 同步。

## 2. 播放模式按钮改成「图标 + 文字」（`PlaybackDock.tsx`）

- 单次（默认）：`ArrowRightToLine` + 「单次」，暗灰（zinc-400）。
- 循环：`Repeat` + 「循环」，玫瑰色高亮。
- tooltip 说明：单次 = "演完停在最终效果"；循环 = "循环播放中"。
- 文字用 `font-cn`，与字幕同一套中文字体；`aria-label` / `aria-pressed` 不变。

## 验证

- 0.80 英雄帧、0.90 俯视水镜、0.96、30.0s 终帧：整树保持炽亮，倒影与月轮完整；停在 `30.0s / 30s`、播放键为「播放」、1.5s 后仍保持不动。
- 播放条：模式按钮显示 `⏭ 单次`；点击切到 `↻ 循环` 玫瑰色高亮。
- S1 0.06 仍是只有火种的暗场（不受影响）。
- `npm run typecheck` / `npm run build` 通过。
