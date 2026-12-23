import { tintDisplayColor, type DisplayTintShift } from '../../rendering/post/displayTint';
import type { ButterflyPaletteSpec } from './config';

/**
 * 《霜蝶 · 翅上的星图》v3.0「雪夜炉火」氛围胶片（42 号规范）。
 *
 * - `natural`（氛围调色关）：逐项恒等于视觉方向基线——原色板、原曝光/泛光/调色、
 *   地平线辉光 0.24 原倍率、雾密度 0.011；新增 look 增强层（天幕月晕薄雾 / 天幕月光束 /
 *   天幕低空雾环 / 前景冰尘 / 灯外暖晕）能量一律为 0（前三者画在 360° 天幕球壳上）。
 * - 故事本体层（真实火焰 / 火星 / 暖流 / 融霜崩落 / 风雪 / 星图逐星点亮 /
 *   火光 PointLight / 灯焰暖空气域 / 火种亮核）在两种 look 下都存在且动画一致，
 *   倍率在 natural 下恒为 1，保证关→开→关往返像素恒等。
 * - `cinematic`（默认「雪夜炉火」）：墨蓝靛青为底 + 琥珀炉火双主色。
 *   压掉天幕中部横贯亮蓝接缝、给下半幅一点深海蓝雾地板、天幕右上月光晕与光束给出冷光方向、
 *   灯芯暖 PointLight 把暖真实洒在枯枝上、星图心与旧暖线提纯成金琥珀。
 *   时间轴、机位、主体形态与因果链一律不动。
 */
export interface ChannelTint {
  sat: number;
  gain: number;
  shift: DisplayTintShift;
}

export interface ButterflyLook {
  id: 'natural' | 'cinematic';
  label: string;
  grade: {
    vignette: number;
    grain: number;
    contrast: number;
    lift: number;
    saturation: number;
    chromatic: number;
    shadowTint: string;
    highlightTint: string;
  };
  bloom: { threshold: number; radius: number; strengthScale: number };
  exposure: number;
  /** 天幕顶 / 中色与地平线辉光色 */
  sky: ChannelTint;
  /** 天幕底色额外亮度倍率（避免下半幅死黑成真空） */
  skyBottomGain: number;
  /** 冷色槽：翅脉、蝶身、背景星 */
  cool: ChannelTint;
  /** 霜色槽：翅膜与霜晶（保持冰银明亮、略降纯蓝饱和） */
  frost: ChannelTint;
  /** 暖色槽：旧暖线、灯、暖星 */
  warm: ChannelTint;
  /** 星图心 */
  starCore: ChannelTint;
  /** PBR 枯枝 / 灯杯的色板倍率（避免线性化后双重压暗） */
  pbrWood: ChannelTint;
  /** 雾色倍率 */
  fogColor: ChannelTint;
  /** look 增强介质（natural 全为 0） */
  moonHazeScale: number;
  shaftEnergy: number;
  mistEnergy: number;
  dustEnergy: number;
  lampHaloScale: number;
  /** 故事本体倍率（natural 恒为 1，保证 story 层在两种 look 下完全一致） */
  oldLineScale: number;
  lampSubjectScale: number;
  lampLight: number;
  lampGlowScale: number;
  warmWashScale: number;
  starGlowScale: number;
  starEnergyScale: number;
  lineOpacity: number;
  domeGlowScale: number;
  fogDensity: number;
}

const IDENTITY_TINT: ChannelTint = { sat: 1, gain: 1, shift: [1, 1, 1] };

export const BUTTERFLY_LOOKS: Record<ButterflyLook['id'], ButterflyLook> = {
  natural: {
    id: 'natural',
    label: '写实',
    grade: {
      vignette: 0.34,
      grain: 0.035,
      contrast: 0.16,
      lift: 0.025,
      saturation: 0.98,
      chromatic: 0.001,
      shadowTint: '#24344a',
      highlightTint: '#f6ecd8',
    },
    bloom: { threshold: 0.88, radius: 0.5, strengthScale: 1 },
    exposure: 1.0,
    sky: IDENTITY_TINT,
    skyBottomGain: 1,
    cool: IDENTITY_TINT,
    frost: IDENTITY_TINT,
    warm: IDENTITY_TINT,
    starCore: IDENTITY_TINT,
    pbrWood: IDENTITY_TINT,
    fogColor: IDENTITY_TINT,
    moonHazeScale: 0,
    shaftEnergy: 0,
    mistEnergy: 0,
    dustEnergy: 0,
    lampHaloScale: 0,
    oldLineScale: 1,
    lampSubjectScale: 1,
    lampLight: 1,
    lampGlowScale: 1,
    warmWashScale: 1,
    starGlowScale: 1,
    starEnergyScale: 1,
    lineOpacity: 0,
    domeGlowScale: 1,
    fogDensity: 0.011,
  },
  cinematic: {
    id: 'cinematic',
    label: '雪夜炉火',
    grade: {
      vignette: 0.42,
      grain: 0.036,
      contrast: 0.17,
      lift: 0.024,
      saturation: 1.1,
      chromatic: 0.001,
      shadowTint: '#0d1f36',
      highlightTint: '#ffe4bc',
    },
    bloom: { threshold: 0.8, radius: 0.56, strengthScale: 1.15 },
    exposure: 1.0,
    sky: { sat: 1.1, gain: 0.76, shift: [0.85, 0.97, 1.1] },
    skyBottomGain: 1.55,
    cool: { sat: 1.12, gain: 0.88, shift: [0.9, 0.98, 1.08] },
    frost: { sat: 0.9, gain: 1.06, shift: [0.95, 1.0, 1.05] },
    warm: { sat: 1.24, gain: 1.08, shift: [1.1, 0.94, 0.74] },
    starCore: { sat: 1.1, gain: 1.0, shift: [1.03, 1.0, 0.92] },
    pbrWood: { sat: 1.05, gain: 1.22, shift: [1.02, 1.0, 0.98] },
    fogColor: { sat: 1.08, gain: 0.85, shift: [0.86, 0.98, 1.1] },
    moonHazeScale: 0.68,
    shaftEnergy: 1.0,
    mistEnergy: 0.62,
    dustEnergy: 0.68,
    lampHaloScale: 0.68,
    oldLineScale: 1.32,
    lampSubjectScale: 1.0,
    lampLight: 1.15,
    lampGlowScale: 1.35,
    warmWashScale: 1.0,
    starGlowScale: 1.3,
    starEnergyScale: 1.3,
    lineOpacity: 0,
    domeGlowScale: 0.42,
    fogDensity: 0.014,
  },
};

export const DEFAULT_BUTTERFLY_LOOK = 'cinematic' as const;

export function transformButterflyPalette(
  spec: ButterflyPaletteSpec,
  look: ButterflyLook,
): ButterflyPaletteSpec {
  const apply = (hex: string, t: ChannelTint): string =>
    tintDisplayColor(hex, t.sat, t.gain, t.shift);
  const skyBottom = apply(apply(spec.skyBottom, look.sky), {
    sat: 1,
    gain: look.skyBottomGain,
    shift: [1, 1, 1],
  });
  return {
    ...spec,
    skyTop: apply(spec.skyTop, look.sky),
    skyMid: apply(spec.skyMid, look.sky),
    skyBottom,
    horizonGlow: apply(spec.horizonGlow, look.sky),
    backgroundStars: apply(spec.backgroundStars, look.cool),
    membrane: apply(spec.membrane, look.frost),
    frost: apply(spec.frost, look.frost),
    vein: apply(spec.vein, look.cool),
    oldWarm: apply(spec.oldWarm, look.warm),
    body: apply(spec.body, look.cool),
    starCool: apply(spec.starCool, look.frost),
    starWarm: apply(spec.starWarm, look.warm),
    starCore: apply(spec.starCore, look.starCore),
    lamp: apply(spec.lamp, look.warm),
    branch: apply(spec.branch, look.pbrWood),
    holder: apply(spec.holder, look.pbrWood),
    glow: apply(spec.glow, look.frost),
  };
}
