import { easeInOutCubic, lerp, phaseBell } from '../../utils/math';
import type { Effect, EffectFrameState } from '../types';

export interface BloomCycleOptions {
  /** 含苞时的开合系数（相对于目标盛开度） */
  budScale: number;
  /** 从含苞到全开所占的进度区间 */
  openRange: [number, number];
  /** 循环模式下回敛所占的进度区间；null 表示不回敛（单次播放） */
  closeRange: [number, number] | null;
  /** 光浪峰值所在区间 */
  surgeRange: [number, number];
  /** 光浪扫掠所覆盖的进度区间 */
  surgeWaveRange: [number, number];
  /** 光浪对透光辉度的额外增益 */
  surgeGain: number;
  /**
   * 含苞 / 归静时透光辉度相对目标值的下限（1 = 不压暗）。
   * 光在初绽过程中由暗转亮，而不是全程等亮——这是「苏醒」的叙事。
   */
  glowLow?: number;
  /** 辉度由 glowLow 升到 1 的进度区间；回敛段会按同样节奏降回 glowLow */
  glowRamp?: [number, number];
}

/** 每帧由花期动效算出的、交给物体与材质的驱动量 */
export interface BloomCycleOutput {
  /** 实际盛开度 = 目标盛开度 × 开合系数 */
  openness: number;
  /** 实际透光辉度 = 目标辉度 × 唤醒系数（glowLow→1）× (1 + 光浪增益) */
  glowIntensity: number;
  /** 沿花瓣纵向流动的光浪位置（0 为瓣基，1 为瓣尖） */
  surgeWave: number;
}

export interface BloomCycleEffect extends Effect {
  /** 读取本帧结果；场景把它喂给花朵物体 */
  readonly output: BloomCycleOutput;
  /** 目标盛开度（滑杆值），动效在其上叠加开合包络 */
  setTargetOpenness(value: number): void;
  /** 目标透光辉度 */
  setTargetGlow(value: number): void;
}

/**
 * 花期开合动效。
 *
 * 这是第二个从 `peony-glow` 抽出的**效果**。
 * 原来的场景文件里有这么一段：含苞 → 绽放 → 极光流脉 → 循环回敛，
 * 外加 `phaseBell` 算出的光浪峰值与沿花瓣流动的位置。
 * 这套东西**与牡丹无关**——任何有开合概念的花朵（莲、山茶、玫瑰）都适用，
 * 任何有多幕时间轴的作品也都能借用它的包络写法。
 *
 * 抽成效果之后，场景只需要：
 *
 * ```ts
 * const bloom = createBloomCycle({ ... });
 * // 每帧
 * bloom.update({ elapsed, delta, progress, reducedMotion });
 * flower.setOpenness(bloom.output.openness, stagger);
 * flower.update(elapsed, delta, sway, bloom.output.glowIntensity, bloom.output.surgeWave);
 * ```
 */
export function createBloomCycle(options: BloomCycleOptions): BloomCycleEffect {
  const output: BloomCycleOutput = { openness: 1, glowIntensity: 1, surgeWave: 0 };
  let targetOpenness = 1;
  let targetGlow = 1;
  let lastOpenness = -1;

  return {
    id: 'bloom-cycle',
    output,

    attach() {
      // 纯数值动效，不往场景里加任何东西
    },

    update(state: EffectFrameState) {
      const { progress } = state;

      // 开合包络：含苞 → 全开 → （循环时）优雅回敛衔接下一轮
      let openScale = 1;
      const [openStart, openEnd] = options.openRange;
      if (progress < openEnd) {
        const t = openEnd > openStart ? (progress - openStart) / (openEnd - openStart) : 1;
        // 初绽用 S 曲线：先试探、再舒展、末端收住，比 easeOut 的「猛地弹开」更像花
        openScale = lerp(options.budScale, 1, easeInOutCubic(Math.min(1, Math.max(0, t))));
      } else if (options.closeRange) {
        const [closeStart, closeEnd] = options.closeRange;
        if (progress > closeStart) {
          const t = closeEnd > closeStart ? (progress - closeStart) / (closeEnd - closeStart) : 1;
          openScale = lerp(1, options.budScale, easeInOutCubic(Math.min(1, Math.max(0, t))));
        }
      }

      output.openness = targetOpenness * openScale;

      // 光浪：一个柔和的正弦包络 + 一段线性扫掠位置
      const surge = phaseBell(progress, options.surgeRange[0], options.surgeRange[1]);

      // 辉度唤醒：含苞时偏暗，随绽放升到目标值，回敛时重新暗下去
      let glowScale = 1;
      if (options.glowLow !== undefined && options.glowRamp) {
        const [rampStart, rampEnd] = options.glowRamp;
        const riseT =
          rampEnd > rampStart ? (progress - rampStart) / (rampEnd - rampStart) : 1;
        glowScale = lerp(options.glowLow, 1, easeInOutCubic(Math.min(1, Math.max(0, riseT))));
        if (options.closeRange && progress > options.closeRange[0]) {
          const [closeStart, closeEnd] = options.closeRange;
          const closeT =
            closeEnd > closeStart ? (progress - closeStart) / (closeEnd - closeStart) : 1;
          glowScale = lerp(glowScale, options.glowLow, easeInOutCubic(Math.min(1, Math.max(0, closeT))));
        }
      }

      output.glowIntensity = targetGlow * glowScale * (1 + surge * options.surgeGain);

      const [waveStart, waveEnd] = options.surgeWaveRange;
      output.surgeWave =
        progress >= waveStart && progress <= waveEnd
          ? (progress - waveStart) / Math.max(1e-6, waveEnd - waveStart)
          : 0;

      // 供调用方做变化检测，避免每帧重算开合
      lastOpenness = output.openness;
    },

    setTargetOpenness(value: number) {
      targetOpenness = value;
    },

    setTargetGlow(value: number) {
      targetGlow = value;
    },

    setParam(key: string, value: number | boolean | string) {
      if (typeof value !== 'number') return;
      if (key === 'openness') targetOpenness = value;
      if (key === 'glow') targetGlow = value;
    },

    dispose() {
      lastOpenness = -1;
    },
  };
}

/**
 * 开合度的变化检测。
 *
 * 花朵重新摆位（每片花瓣重算变换 + 水珠重新贴合）是重活，
 * 只在开合度真正变化超过阈值时才值得做。
 */
export function hasOpennessChanged(previous: number, next: number, epsilon = 0.0008): boolean {
  return Math.abs(next - previous) > epsilon;
}
