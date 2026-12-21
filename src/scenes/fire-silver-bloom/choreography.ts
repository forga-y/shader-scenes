import { TAU } from '../../utils/math';

/**
 * 《火树银花 · 灰烬里的春》的叙事包络（纯函数，只依赖归一化进度 0..1）。
 *
 * 八幕：焦枝·余烬 / 引线·升空 / 炸开·银花 / 落灰·栖枝 /
 * 焦枝·银花（高潮）/ 花谢·化灰 / 灰入·芽醒 / 夜尽·待明。
 * 每条曲线 p=0 与 p=1 相等，分段 smoothstep 端点导数为零；不存任何状态。
 */

export type CurveKey = readonly [progress: number, value: number];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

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

/** 旧芽：首尾都在，回收瞬间亮一档后收敛。 */
const BUD_KEYS: CurveKey[] = [
  [0.0, 0.18],
  [0.125, 0.24],
  [0.25, 0.34],
  [0.375, 0.3],
  [0.5, 0.26],
  [0.625, 0.34],
  [0.75, 0.68],
  [0.8125, 1.0],
  [0.875, 0.42],
  [0.9375, 0.18],
  [1.0, 0.18],
];

/** 裂纹受暖：灰落进疤里时微亮，高潮仍以冷白为主，灰入树皮时最亮后回到暗裂。 */
const CRACK_KEYS: CurveKey[] = [
  [0.0, 0.04],
  [0.125, 0.06],
  [0.25, 0.1],
  [0.375, 0.18],
  [0.5, 0.24],
  [0.5625, 0.2],
  [0.625, 0.26],
  [0.75, 0.72],
  [0.8125, 1.0],
  [0.875, 0.2],
  [0.9375, 0.04],
  [1.0, 0.04],
];

/** 烟花整体亮度：升空与炸开最亮，落灰收一档，银花期再提一档。 */
const EMBER_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.125, 0.5],
  [0.25, 1.15],
  [0.375, 0.85],
  [0.5, 0.72],
  [0.5625, 1.0],
  [0.625, 0.9],
  [0.75, 0.6],
  [0.8125, 0.45],
  [0.9, 0.0],
  [1.0, 0.0],
];

/** 银花成形度：高潮 0.5625 完整，随后谢成灰。 */
const FLOWER_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.375, 0.0],
  [0.4375, 0.22],
  [0.5625, 1.0],
  [0.625, 1.0],
  [0.75, 0.18],
  [0.8125, 0.0],
  [1.0, 0.0],
];

/** 夜空：烟花完整时只被照亮一档，背景星始终低于主体。 */
const SKY_KEYS: CurveKey[] = [
  [0.0, 0.55],
  [0.125, 0.6],
  [0.25, 0.82],
  [0.375, 1.0],
  [0.5, 0.88],
  [0.5625, 0.9],
  [0.625, 0.78],
  [0.75, 0.66],
  [0.875, 0.58],
  [1.0, 0.55],
];

/** 回响：旧芽比开场亮一档的一瞬。 */
const ECHO_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.75, 0.0],
  [0.79, 0.58],
  [0.8125, 1.0],
  [0.85, 0.68],
  [0.875, 0.3],
  [0.9375, 0.0],
  [1.0, 0.0],
];

export function budEnergy(progress: number): number {
  return sampleCurve(BUD_KEYS, progress);
}

export function crackEnergy(progress: number): number {
  return sampleCurve(CRACK_KEYS, progress);
}

export function emberEnergy(progress: number): number {
  return sampleCurve(EMBER_KEYS, progress);
}

export function flowerForm(progress: number): number {
  return sampleCurve(FLOWER_KEYS, progress);
}

export function skyEnergy(progress: number): number {
  return sampleCurve(SKY_KEYS, progress);
}

export function echoEnergy(progress: number): number {
  return sampleCurve(ECHO_KEYS, progress);
}

/** 爆点柔光：只在 0.125–0.4 之间可见。 */
export function burstGlow(progress: number): number {
  const rise = clamp01((progress - 0.13) / 0.12);
  const fade = 1 - clamp01((progress - 0.34) / 0.08);
  const s = rise * rise * (3 - 2 * rise);
  return s * fade;
}

/** 银花柔光：跟着成形度，高潮时把焦枝轻轻托起，不把整树洗白。 */
export function flowerGlow(progress: number): number {
  return flowerForm(progress) * 0.62;
}

/** 旧芽呼吸用整数倍频，保证首尾相等；只用于极轻的亮度起伏。 */
export function budBreath(progress: number): number {
  return 0.94 + 0.06 * Math.sin(progress * TAU * 4);
}

/** 暗角：高潮略收，让「空枝、银花」的上下对照更集中。 */
export function vignetteFor(progress: number): number {
  return 0.36 - 0.045 * flowerForm(progress);
}
