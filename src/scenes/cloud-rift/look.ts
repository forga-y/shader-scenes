import type { CloudRiftPaletteSpec } from './config';

/**
 * 画面「look」：同一套时间轴 / 运镜 / 主体之上，只换"胶片"。
 *
 * 氛围感来自显示域的调色与影调，而不是几何或物理：更深的暗部、更集中的主色相、
 * 更亮的主光（云隙光柱与金色浪尖），外加分离色调 / 暗角 / 颗粒 / 色散 / 低阈值泛光。
 * `natural` 保持"写实风光"参数；`cinematic` 把色板压暗加饱和并偏冷，暖色槽推向金，
 * 同时压低环境光与雾、抬高光束与泛光——时间轴、机位、风、云、浪一个不动。
 */
export interface CloudRiftLook {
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
  /** 冷色槽（天 / 海 / 草 / 土 / 雾）：饱和度倍率、亮度倍率、RGB 通道偏移 */
  cool: { sat: number; gain: number; shift: readonly [number, number, number] };
  /** 暖色槽（云隙暖光 / 光束 / 浪尖 / 草甸受光色）：只提纯不提亮太多 */
  warm: { sat: number; gain: number; shift: readonly [number, number, number] };
  /** 光束不透明度倍率 / 低空雾浓度倍率 / 聚光强度倍率 */
  beamScale: number;
  mistScale: number;
  lightScale: number;
  /** 半球天光与冷补光倍率（只影响地形 PBR 受光，草叶用 ambient 色槽） */
  hemiScale: number;
  fillScale: number;
  /** 场景雾密度倍率（空气透视） */
  fogScale: number;
}

export const CLOUD_RIFT_LOOKS: Record<CloudRiftLook['id'], CloudRiftLook> = {
  natural: {
    id: 'natural',
    label: '自然',
    grade: {
      vignette: 0.22,
      grain: 0.03,
      contrast: 0.07,
      lift: 0.018,
      saturation: 1.0,
      chromatic: 0,
      shadowTint: '#141c24',
      highlightTint: '#e8e2d4',
    },
    bloom: { threshold: 0.86, radius: 0.6, strengthScale: 1 },
    exposure: 1.0,
    cool: { sat: 1, gain: 1, shift: [1, 1, 1] },
    warm: { sat: 1, gain: 1, shift: [1, 1, 1] },
    beamScale: 1,
    mistScale: 1,
    lightScale: 1,
    hemiScale: 1,
    fillScale: 1,
    fogScale: 1,
  },
  cinematic: {
    id: 'cinematic',
    label: '电影调色',
    grade: {
      vignette: 0.45,
      grain: 0.04,
      contrast: 0.2,
      lift: 0.056,
      saturation: 1.28,
      chromatic: 0.0012,
      shadowTint: '#0c2a38',
      highlightTint: '#ffe3ae',
    },
    bloom: { threshold: 0.58, radius: 0.6, strengthScale: 1.65 },
    exposure: 0.98,
    cool: { sat: 1.55, gain: 0.68, shift: [0.86, 1.0, 1.08] },
    warm: { sat: 1.3, gain: 1.0, shift: [1.06, 0.96, 0.84] },
    beamScale: 1.2,
    mistScale: 0.85,
    lightScale: 1.3,
    hemiScale: 0.5,
    fillScale: 0.3,
    fogScale: 1.9,
  },
};

export const DEFAULT_CLOUD_RIFT_LOOK = 'cinematic' as const;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 显示域色板变换：按亮度做饱和拉伸 → 乘亮度 → 通道偏移（冷偏 / 暖偏），再编码回 #rrggbb */
export function tintColor(
  hex: string,
  sat: number,
  gain: number,
  shift: readonly [number, number, number],
): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const rr = clamp01((l + (r - l) * sat) * gain * shift[0]);
  const gg = clamp01((l + (g - l) * sat) * gain * shift[1]);
  const bb = clamp01((l + (b - l) * sat) * gain * shift[2]);
  const to = (v: number): string => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${to(rr)}${to(gg)}${to(bb)}`;
}

/** 把一套配色按 look 变换成实际使用的色板（natural 时逐项恒等） */
export function transformPalette(spec: CloudRiftPaletteSpec, look: CloudRiftLook): CloudRiftPaletteSpec {
  const c = (hex: string): string => tintColor(hex, look.cool.sat, look.cool.gain, look.cool.shift);
  const w = (hex: string): string => tintColor(hex, look.warm.sat, look.warm.gain, look.warm.shift);
  return {
    ...spec,
    sky: {
      zenith: c(spec.sky.zenith),
      horizon: c(spec.sky.horizon),
      cloudHigh: c(spec.sky.cloudHigh),
      cloudMid: c(spec.sky.cloudMid),
      cloudLow: c(spec.sky.cloudLow),
      haze: c(spec.sky.haze),
      warm: w(spec.sky.warm),
    },
    sea: {
      deep: c(spec.sea.deep),
      shallow: c(spec.sea.shallow),
      skyReflect: c(spec.sea.skyReflect),
      glint: w(spec.sea.glint),
      haze: c(spec.sea.haze),
    },
    meadow: {
      grassRoot: c(spec.meadow.grassRoot),
      grassTip: c(spec.meadow.grassTip),
      grassDry: c(spec.meadow.grassDry),
      soil: c(spec.meadow.soil),
      sand: c(spec.meadow.sand),
      wetSand: c(spec.meadow.wetSand),
      ambient: c(spec.meadow.ambient),
      sun: w(spec.meadow.sun),
      fog: c(spec.meadow.fog),
    },
    mist: c(spec.mist),
    beam: w(spec.beam),
    hemiSky: c(spec.hemiSky),
    hemiGround: c(spec.hemiGround),
    fill: c(spec.fill),
    gradeShadow: look.grade.shadowTint,
    gradeHighlight: look.grade.highlightTint,
  };
}
