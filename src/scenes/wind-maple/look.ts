import { tintDisplayColor, type DisplayTintShift } from '../../rendering/post/displayTint';
import type { WindMaplePaletteSpec } from './config';

/**
 * 画面「look」：同一套时间轴 / 运镜 / 主体之上，只换"胶片"。
 *
 * 氛围感来自影调分布、主色相集中度、光比、介质与后期，而不是几何或运动：
 * - 冷色槽（天空 / 远林 / 雾 / 树皮 / 土 / 苔 / 石）压暗偏青蓝，把环境沉进暮色；
 * - 暖色槽（枫叶 / 叶色偏移 / 太阳 / 光柱 / 落叶毯）提纯偏金红，让红枫成为唯一暖源；
 * - `cinematic` 压低半球天光、抬高 PBR 太阳、加粗光柱与薄雾、抬浮尘与雾密度，
 *   再用低阈值泛光 + 暗角 + 分离色调把亮部收拢到叶缘、日晕与光柱上。
 *
 * `natural` 逐项恒等：色板槽原值直出，所有倍率为 1，后期回到接入前的数值。
 * 时间轴、机位、风、叶、草一个不动。
 *
 * 注意本场景的轨道差异（docs/guides/42-atmosphere-look.md §5）：叶 / 草 / 落叶 /
 * 天幕 / 光柱 / 雾是显示域 ShaderMaterial，不吃场景灯；草叶颜色是构建期烘焙的
 * 顶点色，不随 applyPalette 变。因此草叶只受后期与空气透视影响，不要试图用
 * 色板或半球光改草色。
 */
export interface WindMapleLook {
  id: 'natural' | 'cinematic';
  label: string;
  grade: {
    vignette: number;
    grain: number;
    contrast: number;
    lift: number;
    saturation: number;
    chromatic: number;
    /** null = 沿用配色槽的 gradeShadow / gradeHighlight */
    shadowTint: string | null;
    highlightTint: string | null;
  };
  bloom: { threshold: number; radius: number; strengthScale: number };
  exposure: number;
  /** 冷色槽：饱和度倍率、亮度倍率、RGB 通道偏移 */
  cool: { sat: number; gain: number; shift: DisplayTintShift };
  /** 暖色槽：只提纯不提亮太多 */
  warm: { sat: number; gain: number; shift: DisplayTintShift };
  /** PBR 太阳（树皮 / 土 / 石 / 地形）强度倍率 */
  sunScale: number;
  /** 半球天光强度倍率（只影响 PBR 受光；天光色由冷色槽变换） */
  fillScale: number;
  /** 斜阳光柱不透明度倍率 */
  shaftScale: number;
  /** 贴地薄雾浓度倍率 */
  mistScale: number;
  /** 浮尘亮度倍率 */
  dustScale: number;
  /** 场景雾密度倍率（空气透视） */
  fogScale: number;
  /** 草叶显示域乘色（草叶颜色是烘焙顶点色，只能走这个槽压暗偏冷；natural = [1,1,1]） */
  grassTint: [number, number, number];
  /** 树皮三槽在冷色槽基础上的额外亮度倍率：暗部里保住树皮纹理，不做纯黑剪影 */
  barkGain: number;
  /** 树皮三槽的通道偏移：比环境冷色槽少蓝一点，让树皮读成「暮色里的褐」而不是青石 */
  barkShift: DisplayTintShift;
}

/** 接入前半球天光的原始色槽（natural 原样；cinematic 走冷色槽变换） */
export const WIND_MAPLE_HEMI_SKY = '#d7dfdc';
export const WIND_MAPLE_HEMI_GROUND = '#4a4030';

export const WIND_MAPLE_LOOKS: Record<WindMapleLook['id'], WindMapleLook> = {
  natural: {
    id: 'natural',
    label: '自然',
    grade: {
      vignette: 0.18,
      grain: 0.025,
      contrast: 0.06,
      lift: 0.02,
      saturation: 1.02,
      chromatic: 0,
      shadowTint: null,
      highlightTint: null,
    },
    bloom: { threshold: 0.9, radius: 0.55, strengthScale: 1 },
    exposure: 1.0,
    cool: { sat: 1, gain: 1, shift: [1, 1, 1] },
    warm: { sat: 1, gain: 1, shift: [1, 1, 1] },
    sunScale: 1,
    fillScale: 1,
    shaftScale: 1,
    mistScale: 1,
    dustScale: 1,
    fogScale: 1,
    grassTint: [1, 1, 1],
    barkGain: 1,
    barkShift: [1, 1, 1],
  },
  cinematic: {
    id: 'cinematic',
    label: '暮色胶片',
    grade: {
      vignette: 0.42,
      grain: 0.04,
      contrast: 0.22,
      lift: 0.026,
      saturation: 1.2,
      chromatic: 0.0009,
      shadowTint: '#06141e',
      highlightTint: '#ffd39a',
    },
    bloom: { threshold: 0.7, radius: 0.6, strengthScale: 1.55 },
    exposure: 0.9,
    cool: { sat: 1.3, gain: 0.54, shift: [0.8, 0.97, 1.16] },
    warm: { sat: 1.32, gain: 1.0, shift: [1.1, 0.94, 0.8] },
    sunScale: 1.3,
    fillScale: 0.72,
    shaftScale: 1.6,
    mistScale: 1.2,
    dustScale: 1.35,
    fogScale: 1.6,
    grassTint: [0.72, 0.8, 0.94],
    barkGain: 2.0,
    barkShift: [0.92, 0.97, 1.04],
  },
};

export const DEFAULT_WIND_MAPLE_LOOK = 'cinematic' as const;

/** 把一套配色按 look 变换成实际使用的色板（natural 时逐项恒等） */
export function transformWindMaplePalette(
  spec: WindMaplePaletteSpec,
  look: WindMapleLook,
): WindMaplePaletteSpec {
  const c = (hex: string): string => tintDisplayColor(hex, look.cool.sat, look.cool.gain, look.cool.shift);
  const bark = (hex: string): string =>
    tintDisplayColor(hex, look.cool.sat, look.cool.gain * look.barkGain, look.barkShift);
  const w = (hex: string): string => tintDisplayColor(hex, look.warm.sat, look.warm.gain, look.warm.shift);
  return {
    ...spec,
    maple: {
      ...spec.maple,
      bark: bark(spec.maple.bark),
      plate: bark(spec.maple.plate),
      crack: bark(spec.maple.crack),
      leaves: [w(spec.maple.leaves[0]), w(spec.maple.leaves[1]), w(spec.maple.leaves[2])],
      leafTint: spec.maple.leafTint ? w(spec.maple.leafTint) : undefined,
      sun: w(spec.maple.sun),
      fog: c(spec.maple.fog),
    },
    meadow: {
      ...spec.meadow,
      soil: c(spec.meadow.soil),
      litter: w(spec.meadow.litter),
      moss: c(spec.meadow.moss),
      grassRoot: c(spec.meadow.grassRoot),
      grassTip: c(spec.meadow.grassTip),
      stone: c(spec.meadow.stone),
      sun: w(spec.meadow.sun),
      fog: c(spec.meadow.fog),
      grassTint: [...look.grassTint],
    },
    sky: {
      ...spec.sky,
      zenith: c(spec.sky.zenith),
      horizon: c(spec.sky.horizon),
      forest: c(spec.sky.forest),
      sun: w(spec.sky.sun),
      haze: c(spec.sky.haze),
    },
    shafts: w(spec.shafts),
  };
}

/** 半球天光色：natural 原样，其余走冷色槽（与天空 / 土同一个「环境」色相） */
export function windMapleHemiColors(look: WindMapleLook): { sky: string; ground: string } {
  const c = (hex: string): string => tintDisplayColor(hex, look.cool.sat, look.cool.gain, look.cool.shift);
  return { sky: c(WIND_MAPLE_HEMI_SKY), ground: c(WIND_MAPLE_HEMI_GROUND) };
}
