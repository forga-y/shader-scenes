import { clamp, smoothstep } from '../../utils/math';
import type { FrostbornRuntimeConfig } from './config';

/**
 * 《霜脉》七幕解析编排：所有通道都是归一化进度 p 的纯函数。
 * 时间轴、生长、光、雾、破晓与后处理共用同一个 p，回滚与任意 seek 同帧。
 * 全片 180s（三分钟）：七幕占比与全部通道的归一化进度不变，时长只是把
 * 「同一段变化」拉慢三倍，让滚动与观察都有足够呼吸。
 */

export const FROSTBORN_DURATION = 180;
/** 主体枝晶出生与生长时长（进度单位）：24.0s 出生，78.0s 完成 */
export const HERO_BIRTH = 24 / 180;
export const HERO_GROW = 54 / 180;
/** 破晓包络：147.0s 起，162.0s 达到稳定并保持到终帧 */
export const DAWN_START = 147 / 180;
export const DAWN_FULL = 162 / 180;
/** 画面事件锚点 */
export const CUE_ANCHORS = {
  birth: HERO_BIRTH,
  heroFull: 78 / 180,
  spread: 81 / 180,
  group: 99 / 180,
  forest: 117 / 180,
  dawn: DAWN_START,
  settle: 168 / 180,
} as const;

export interface FrostbornFrame {
  progress: number;
  seconds: number;
  /** 破晓强度 0..1（单调升至稳定，不回落） */
  dawn: number;
  /** 冻面霜化量 */
  paneFrost: number;
  /** 枝面霜量 */
  crystalFrost: number;
  exposure: number;
  bloom: number;
  mist: number;
  keyEnergy: number;
  fogDensity: number;
}

function bell(p: number, start: number, end: number): number {
  if (end <= start) return 0;
  const u = clamp((p - start) / (end - start), 0, 1);
  return Math.sin(u * Math.PI);
}

export function evaluateFrostborn(
  progress: number,
  config: FrostbornRuntimeConfig,
): FrostbornFrame {
  const p = clamp(progress, 0, 1);
  // 暖光强度参数只缩放破晓包络，不改变冷段与生长结构
  const dawn = Math.min(1, smoothstep(DAWN_START, DAWN_FULL, p) * Math.max(0, config.warmth));
  const paneFrost = (0.62 + 0.38 * smoothstep(0, 0.45, p)) * config.frost;
  const crystalFrost = (0.85 + 0.15 * smoothstep(0.2, 0.6, p)) * config.frost;

  // 开场偏暗偏冷，生长段回到基准，破晓略抬
  const exposure =
    0.88 + 0.1 * smoothstep(0.04, 0.27, p) + 0.04 * smoothstep(0.62, 0.9, p);

  // Bloom：开场 0.30 → 第一次高潮 0.54 → 冰境 0.49 → 破晓后 0.46
  const bloomEnv =
    0.3 +
    0.24 * smoothstep(0.24, 0.42, p) -
    0.05 * smoothstep(0.5, 0.68, p) -
    0.03 * smoothstep(0.84, 0.94, p) +
    0.03 * bell(p, 0.64, 0.78);

  // 冷雾：开场稍浓（冷面外有雾），生长段略收，冰境轻抬（不吞掉霜枝），破晓只极轻抬
  const mistEnv =
    0.54 +
    0.16 * smoothstep(0.45, 0.68, p) +
    0.05 * smoothstep(0.8, 0.92, p) -
    0.08 * smoothstep(0.05, 0.25, p);

  // 冷侧逆光在破晓时略降但不归零
  const keyEnergy = 1 - 0.2 * dawn;

  return {
    progress: p,
    seconds: p * FROSTBORN_DURATION,
    dawn,
    paneFrost,
    crystalFrost,
    exposure,
    bloom: bloomEnv * config.bloom,
    mist: mistEnv * config.mist,
    keyEnergy,
    fogDensity: 0.0045 + 0.002 * mistEnv,
  };
}
