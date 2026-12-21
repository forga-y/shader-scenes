/**
 * 《星屑琉璃瓶 · 倒出一片星海》的叙事包络（纯函数，只依赖归一化进度 0..1）。
 *
 * 脚本把 30 秒切成八幕：0–3.5 / 3.5–7 / 7–11.5 / 11.5–16 / 16–20.5 / 20.5–24.5 / 24.5–27.5 / 27.5–30s。
 * 这里把每一路信号（液面、光核、涌泉门控、星海成形、自转、核球、瓶口光晕、第一缕光丝、
 * 回响、夜空、暗角）写成进度到数值的曲线，场景每帧按同一份曲线驱动主体与效果层。
 *
 * 约定：
 * - 每条曲线在 p=0 与 p=1 取值相同、且端点导数为零（分段 smoothstep），保证首尾无缝；
 * - 不存任何状态——seek / 循环 / 单次定格都得到同一帧画面。
 */

import { TAU } from '../../utils/math';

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

/**
 * 液面高度（内腔高度比例）——全片最重要的读数：瓶里还剩多少光。
 * 0.52（开场）→ 0.80（蓄光）→ 0.42 → 0.20（发射关闭）→ 0.12（倒空）→ 0.62 → 0.70（回响）→ 0.52。
 */
const LEVEL_KEYS: CurveKey[] = [
  [0.0, 0.52],
  [0.1167, 0.55],
  [0.2333, 0.8],
  [0.3833, 0.42],
  [0.5333, 0.2],
  [0.6833, 0.12],
  [0.8167, 0.62],
  [0.8667, 0.7],
  [0.9167, 0.6],
  [0.9667, 0.52],
  [1.0, 0.52],
];

/** 光核 / 液体亮度：蓄光到顶 1.0 → 倒空 0.15 → 回响 1.0 → 回到 0.35 */
const PRESSURE_KEYS: CurveKey[] = [
  [0.0, 0.35],
  [0.1167, 0.4],
  [0.2333, 1.0],
  [0.3833, 0.45],
  [0.5333, 0.25],
  [0.6833, 0.15],
  [0.8167, 0.7],
  [0.8667, 1.0],
  [0.9167, 0.6],
  [0.9667, 0.35],
  [1.0, 0.35],
];

/** 星海成形度：羽流到顶（0.3111）起由雾团展开，0.5333（16.0s）完整 */
const FORM_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.3111, 0.0],
  [0.5333, 1.0],
  [1.0, 1.0],
];

/** 核球亮度：旋臂可辨时 0.5 → 18.5s（0.6167）达峰 1.0 → 归潮时回落 */
const CORE_GLOW_KEYS: CurveKey[] = [
  [0.0, 0.3],
  [0.45, 0.5],
  [0.6167, 1.0],
  [0.6833, 0.92],
  [0.8167, 0.45],
  [1.0, 0.3],
];

/** 瓶口光晕：蓄光出现 → 第一束冲出最亮 → 发射关闭后收住 → 归潮最盛 → 回响峰值 → 归零 */
const MOUTH_GLOW_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.1167, 0.0],
  [0.18, 0.35],
  [0.2333, 1.0],
  [0.3, 0.8],
  [0.5333, 0.4],
  [0.6, 0.15],
  [0.6833, 0.3],
  [0.7667, 1.0],
  [0.8167, 0.75],
  [0.8667, 1.0],
  [0.9167, 0.35],
  [0.9667, 0.0],
  [1.0, 0.0],
];

/** 第一缕光丝（约 F0401）：蓄光到顶的信号——探出又收回 */
const FILAMENT_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.205, 0.0],
  [0.2222, 1.0],
  [0.2325, 0.0],
  [1.0, 0.0],
];

/** 回响：瓶比倒出去之前更亮的一瞬（0.8667 达峰） */
const ECHO_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.8167, 0.0],
  [0.85, 0.6],
  [0.8667, 1.0],
  [0.8833, 0.7],
  [0.9167, 0.4],
  [0.9667, 0.0],
  [1.0, 0.0],
];

/** 夜空亮度：0.6 → 星海完整时被「照亮」到 1.0 → 回到 0.6 */
const SKY_KEYS: CurveKey[] = [
  [0.0, 0.6],
  [0.2333, 0.7],
  [0.3833, 0.85],
  [0.5333, 1.0],
  [0.6833, 1.0],
  [0.8167, 0.8],
  [0.9167, 0.7],
  [1.0, 0.6],
];

/** 粒子整体亮度：高潮时略提，其余为 1 */
const PLUME_ENERGY_KEYS: CurveKey[] = [
  [0.0, 1.0],
  [0.5333, 1.0],
  [0.6167, 1.12],
  [0.6833, 1.0],
  [1.0, 1.0],
];

export function seaLevel(progress: number): number {
  // 开场的「微澜」：整数倍频的缓慢起伏，首尾相等
  return sampleCurve(LEVEL_KEYS, progress) + 0.012 * Math.sin(progress * TAU * 3);
}

export function corePressure(progress: number): number {
  return sampleCurve(PRESSURE_KEYS, progress);
}

export function galaxyForm(progress: number): number {
  return sampleCurve(FORM_KEYS, progress);
}

/**
 * 星海累计自转角（弧度）：0.3833 起转、0.8167 止转，两端角速度为零。
 * 粒子只在 0.2333–0.88 之间在场，因此不需要周期闭合。
 */
export function galaxySpin(progress: number, rate = 1): number {
  const u = clamp01((progress - 0.3833) / (0.8167 - 0.3833));
  return 1.6 * rate * (u - Math.sin(TAU * u) / TAU);
}

export function coreGlow(progress: number): number {
  return sampleCurve(CORE_GLOW_KEYS, progress);
}

export function mouthGlow(progress: number): number {
  return sampleCurve(MOUTH_GLOW_KEYS, progress);
}

export function firstFilament(progress: number): number {
  return sampleCurve(FILAMENT_KEYS, progress);
}

export function echoEnergy(progress: number): number {
  return sampleCurve(ECHO_KEYS, progress);
}

export function skyEnergy(progress: number): number {
  return sampleCurve(SKY_KEYS, progress);
}

export function plumeEnergy(progress: number): number {
  return sampleCurve(PLUME_ENERGY_KEYS, progress);
}

/** 瓶脚柔光：跟着光核走（倒空时最暗） */
export function footGlowFor(progress: number): number {
  return 0.25 + 0.75 * corePressure(progress);
}

/** 暗角：星海完整时略收，让上下对照同时在场 */
export function vignetteFor(progress: number): number {
  return 0.38 - 0.05 * galaxyForm(progress);
}
