import { TAU } from '../../utils/math';

/**
 * 《霜蝶 · 翅上的星图》的叙事包络（纯函数，只依赖归一化进度 0..1）。
 *
 * 脚本把 30 秒切成八幕：0–3.75 / 3.75–7.5 / 7.5–11.25 / 11.25–15 /
 * 15–18.75 / 18.75–22.5 / 22.5–26.25 / 26.25–30s。
 * 这里把蝶的位姿、霜 / 暖 / 旧暖线、星图成形与回收、灯、夜空和暗角写成曲线。
 *
 * 约定：每条曲线在 p=0 与 p=1 取值相同，分段 smoothstep 让端点导数为零；
 * 不存任何状态——seek / 暂停 / 循环 / 单次定格都得到同一帧画面。
 */

export type CurveKey = readonly [progress: number, value: number];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** 分段 smoothstep 采样：每个关键点处速度为零，起停自然、循环端点连续。 */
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

/** 霜覆盖：开场满霜 → 暖融时退到脉 → 空翅 → 回收时从边缘重新盖上。 */
const FROST_KEYS: CurveKey[] = [
  [0.0, 1.0],
  [0.125, 1.0],
  [0.25, 0.78],
  [0.375, 0.16],
  [0.5, 0.0],
  [0.625, 0.0],
  [0.75, 0.24],
  [0.8125, 0.62],
  [0.875, 0.88],
  [0.9375, 1.0],
  [1.0, 1.0],
];

/** 暖沿脉心向外推进的归一化距离：化霜时走一遍，回收时再走一遍。 */
const WARM_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.125, 0.05],
  [0.25, 0.42],
  [0.375, 1.0],
  [0.5, 0.82],
  [0.625, 0.24],
  [0.75, 0.68],
  [0.8125, 1.0],
  [0.875, 0.35],
  [0.9375, 0.0],
  [1.0, 0.0],
];

/** 旧暖线：首尾都在，回收瞬间比开场亮一档。 */
const OLD_LINE_KEYS: CurveKey[] = [
  [0.0, 0.22],
  [0.125, 0.32],
  [0.25, 0.68],
  [0.375, 0.92],
  [0.5, 0.38],
  [0.625, 0.42],
  [0.75, 0.7],
  [0.8125, 1.0],
  [0.875, 0.44],
  [0.9375, 0.22],
  [1.0, 0.22],
];

/** 星图成形度：第一颗星离翅后开始排布，15s 完整，18.75s 后开始回收。 */
const STAR_FORM_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.25, 0.0],
  [0.375, 0.28],
  [0.4375, 0.86],
  [0.5, 1.0],
  [0.625, 1.0],
  [0.75, 0.52],
  [0.8125, 0.0],
  [1.0, 0.0],
];

/** 星图回收度：外圈先回，22.5s 后加速，24.5s 最后一颗归脉。 */
const STAR_RETURN_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.625, 0.0],
  [0.6875, 0.16],
  [0.75, 0.72],
  [0.8125, 1.0],
  [1.0, 1.0],
];

/** 累计自转角：内快外慢由 shader 按半径再分配，这里只给整体转角。 */
const SPIN_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.375, 0.0],
  [0.5, 0.42],
  [0.625, 0.78],
  [0.75, 1.05],
  [0.8125, 0.0],
  [1.0, 0.0],
];

/** 灯芯：开场未点燃，靠近时亮起，交换完成后熄灭。 */
const LAMP_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.125, 0.12],
  [0.25, 0.74],
  [0.375, 1.0],
  [0.5, 0.72],
  [0.625, 0.9],
  [0.75, 0.62],
  [0.8125, 0.24],
  [0.875, 0.0],
  [1.0, 0.0],
];

/** 夜空：星图完整时只被照亮一档，不抢主体。 */
const SKY_KEYS: CurveKey[] = [
  [0.0, 0.6],
  [0.25, 0.74],
  [0.5, 0.96],
  [0.5625, 1.0],
  [0.75, 0.82],
  [0.875, 0.68],
  [1.0, 0.6],
];

/** 回响：旧暖线比开场亮一档的一瞬，随后收敛。 */
const ECHO_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.75, 0.0],
  [0.79, 0.58],
  [0.8125, 1.0],
  [0.85, 0.7],
  [0.875, 0.32],
  [0.9375, 0.0],
  [1.0, 0.0],
];

interface PoseKey {
  at: number;
  position: readonly [number, number, number];
  yaw: number;
  pitch: number;
  roll: number;
  wingOpen: number;
}

/** 蝶的位姿关键帧：枝 → 灯 → 星图下 → 高潮悬停 → 循图回飞 → 枝。 */
const POSE_KEYS: PoseKey[] = [
  { at: 0.0, position: [0, 0.95, 0], yaw: 0.0, pitch: 0.0, roll: 0.0, wingOpen: 0.0 },
  { at: 0.125, position: [0, 0.95, 0], yaw: 0.08, pitch: 0.0, roll: 0.0, wingOpen: 0.05 },
  { at: 0.25, position: [0.42, 1.12, 0.14], yaw: -0.34, pitch: 0.06, roll: -0.08, wingOpen: 0.62 },
  { at: 0.375, position: [0.46, 1.38, 0.18], yaw: -0.5, pitch: 0.1, roll: -0.1, wingOpen: 0.86 },
  { at: 0.5, position: [0.08, 1.78, 0.05], yaw: 0.0, pitch: -0.04, roll: 0.02, wingOpen: 1.0 },
  { at: 0.625, position: [0, 1.9, 0], yaw: 0.0, pitch: 0.0, roll: 0.0, wingOpen: 1.0 },
  { at: 0.75, position: [0.34, 1.42, 0.12], yaw: -0.4, pitch: 0.08, roll: -0.06, wingOpen: 0.86 },
  { at: 0.8125, position: [0.48, 1.03, 0.08], yaw: -0.5, pitch: 0.02, roll: -0.04, wingOpen: 0.52 },
  { at: 0.875, position: [0.1, 0.95, 0.02], yaw: 0.1, pitch: 0.0, roll: 0.0, wingOpen: 0.12 },
  { at: 1.0, position: [0, 0.95, 0], yaw: 0.0, pitch: 0.0, roll: 0.0, wingOpen: 0.0 },
];

export interface ButterflyPose {
  position: [number, number, number];
  yaw: number;
  pitch: number;
  roll: number;
  wingOpen: number;
  flap: number;
}

/** 位姿按关键点之间的 smoothstep 插值；振翅是整数倍频，首尾都为零。 */
export function butterflyPose(progress: number, reducedMotion = false): ButterflyPose {
  const p = clamp01(progress);
  let a = POSE_KEYS[0];
  let b = POSE_KEYS[POSE_KEYS.length - 1];
  for (let i = 0; i < POSE_KEYS.length - 1; i += 1) {
    if (p <= POSE_KEYS[i + 1].at) {
      a = POSE_KEYS[i];
      b = POSE_KEYS[i + 1];
      break;
    }
  }
  const u = (p - a.at) / Math.max(1e-6, b.at - a.at);
  const s = u * u * (3 - 2 * u);
  const wingOpen = a.wingOpen + (b.wingOpen - a.wingOpen) * s;
  const flapScale = reducedMotion ? 0.4 : 1;
  const flap = Math.sin(p * TAU * 9) * 0.22 * (0.25 + 0.75 * wingOpen) * flapScale;
  return {
    position: [
      a.position[0] + (b.position[0] - a.position[0]) * s,
      a.position[1] + (b.position[1] - a.position[1]) * s,
      a.position[2] + (b.position[2] - a.position[2]) * s,
    ],
    yaw: a.yaw + (b.yaw - a.yaw) * s,
    pitch: a.pitch + (b.pitch - a.pitch) * s,
    roll: a.roll + (b.roll - a.roll) * s,
    wingOpen,
    flap,
  };
}

export function frostCoverage(progress: number): number {
  return sampleCurve(FROST_KEYS, progress);
}

export function warmFlow(progress: number): number {
  return sampleCurve(WARM_KEYS, progress);
}

export function oldLineEnergy(progress: number): number {
  return sampleCurve(OLD_LINE_KEYS, progress);
}

export function starForm(progress: number): number {
  return sampleCurve(STAR_FORM_KEYS, progress);
}

export function starReturn(progress: number): number {
  return sampleCurve(STAR_RETURN_KEYS, progress);
}

export function starSpin(progress: number, rate = 1): number {
  return sampleCurve(SPIN_KEYS, progress) * rate;
}

export function lampEnergy(progress: number): number {
  return sampleCurve(LAMP_KEYS, progress);
}

export function skyEnergy(progress: number): number {
  return sampleCurve(SKY_KEYS, progress);
}

export function echoEnergy(progress: number): number {
  return sampleCurve(ECHO_KEYS, progress);
}

/** 暗角：星图完整时略收，让「空翅、星满」的上下对照同时在场。 */
export function vignetteFor(progress: number): number {
  return 0.34 - 0.05 * starForm(progress);
}
