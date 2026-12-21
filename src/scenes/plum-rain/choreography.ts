/**
 * 《夜梅微雨 · 落花星雨》的叙事包络（纯函数，只依赖归一化进度 0..1）。
 *
 * 脚本把 30 秒切成八幕：0–3.5 / 3.5–7 / 7–11.5 / 11.5–16 / 16–20.5 / 20.5–24.5 / 24.5–27.5 / 27.5–30s。
 * 这里把每一路信号（雨量、湿润、星枝辉光、星子亮度、倒影安定度、云后月晕、贴水雾、暗角）
 * 写成进度到数值的曲线，场景每帧按同一份曲线驱动主体与效果层。
 *
 * 约定：
 * - 每条曲线在 p=0 与 p=1 取值相同、且端点导数为零（分段 smoothstep），保证首尾无缝；
 * - 不存任何状态——seek / 循环 / 单次定格都得到同一帧画面。
 */

export type CurveKey = readonly [progress: number, value: number];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** 分段 smoothstep 采样：每个关键点处速度为零，起停自然、循环端点连续 */
export function sampleCurve(keys: readonly CurveKey[], progress: number): number {
  const p = clamp01(progress);
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const [a, va] = keys[i];
    const [b, vb] = keys[i + 1];
    if (p <= b) {
      const u = (p - a) / Math.max(1e-6, b - a);
      const s = u * u * (3 - 2 * u);
      return va + (vb - va) * s;
    }
  }
  return keys[keys.length - 1][1];
}

/** 夜雨量：3.5s 起（0.1167）→ 7s 0.86 → 11.5–13.5s 峰值 1.0 → 16s 后回落 → 25.5s 停（0.85） */
const RAIN_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.1167, 0.0],
  [0.1333, 0.1],
  [0.2, 0.8],
  [0.2333, 0.86],
  [0.3, 0.95],
  [0.3833, 1.0],
  [0.45, 1.0],
  [0.5333, 0.9],
  [0.6, 0.55],
  [0.6833, 0.34],
  [0.75, 0.26],
  [0.8167, 0.14],
  [0.8333, 0.04],
  [0.85, 0.0],
  [1.0, 0.0],
];

/** 湿润度：开场干（0.05）→ 雨起后上升 → 14s 前满湿 → 雨歇后慢慢干回 0.05 */
const WET_KEYS: CurveKey[] = [
  [0.0, 0.05],
  [0.1167, 0.05],
  [0.1333, 0.3],
  [0.2, 0.78],
  [0.2333, 0.84],
  [0.3833, 1.0],
  [0.8167, 1.0],
  [0.8667, 0.88],
  [0.9167, 0.74],
  [0.9667, 0.08],
  [1.0, 0.05],
];

/** 星枝辉光：花落尽后（20.5s）从倒影枝骨升起，23.0s（0.7667）达峰，雨歇后收回 */
const STAR_BRANCH_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.6833, 0.0],
  [0.7, 0.12],
  [0.7167, 0.3],
  [0.7333, 0.56],
  [0.75, 0.82],
  [0.7667, 1.0],
  [0.8, 1.0],
  [0.8167, 0.9],
  [0.8333, 0.82],
  [0.85, 0.62],
  [0.8667, 0.32],
  [0.8833, 0.14],
  [0.9, 0.03],
  [0.9167, 0.0],
  [1.0, 0.0],
];

/** 星子整体亮度包络（个体可见性由每颗星的落水 / 离水时刻决定） */
const STAR_GLOW_KEYS: CurveKey[] = [
  [0.0, 1.0],
  [0.8, 1.0],
  [0.85, 0.92],
  [0.9, 0.86],
  [0.95, 0.92],
  [1.0, 1.0],
];

/** 倒影安定度：开场最静（0.86）→ 星雨最盛最碎（0.50）→ 星枝成形时最静（0.95）→ 回到 0.86 */
const STABILITY_KEYS: CurveKey[] = [
  [0.0, 0.86],
  [0.1167, 0.86],
  [0.2, 0.66],
  [0.2333, 0.62],
  [0.3833, 0.55],
  [0.45, 0.5],
  [0.5333, 0.56],
  [0.6, 0.64],
  [0.6833, 0.72],
  [0.75, 0.86],
  [0.7667, 0.95],
  [0.8167, 0.9],
  [0.8667, 0.86],
  [1.0, 0.86],
];

/** 云后月晕：开场最亮，雨幕最密时被压得很淡，星枝成形与雨歇后重新变亮 */
const MOON_GLOW_KEYS: CurveKey[] = [
  [0.0, 1.0],
  [0.1167, 0.96],
  [0.18, 0.7],
  [0.3833, 0.52],
  [0.5333, 0.5],
  [0.6, 0.66],
  [0.6833, 0.8],
  [0.75, 0.92],
  [0.8167, 0.98],
  [0.9, 1.0],
  [1.0, 1.0],
];

/** 贴水薄雾：开场一层薄雾，雨起后变厚，星枝成形时略收，雨歇后回到开场 */
const MIST_KEYS: CurveKey[] = [
  [0.0, 0.55],
  [0.1167, 0.6],
  [0.18, 0.95],
  [0.3833, 1.0],
  [0.6833, 0.95],
  [0.7667, 0.75],
  [0.8167, 0.85],
  [0.9, 0.7],
  [1.0, 0.55],
];

export function rainAmount(progress: number): number {
  return sampleCurve(RAIN_KEYS, progress);
}

export function wetness(progress: number): number {
  return sampleCurve(WET_KEYS, progress);
}

export function starBranch(progress: number): number {
  return sampleCurve(STAR_BRANCH_KEYS, progress);
}

export function starGlow(progress: number): number {
  return sampleCurve(STAR_GLOW_KEYS, progress);
}

export function reflectionStability(progress: number): number {
  return sampleCurve(STABILITY_KEYS, progress);
}

export function moonGlowEnergy(progress: number): number {
  return sampleCurve(MOON_GLOW_KEYS, progress);
}

export function mistEnergy(progress: number): number {
  return sampleCurve(MIST_KEYS, progress);
}

/** 暗角：星枝成形时略收一点，让上下两株梅同时在场；其余保持 0.4 */
export function vignetteFor(progress: number): number {
  return 0.4 - 0.03 * starBranch(progress);
}
