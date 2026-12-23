import { tintDisplayColor } from '../../rendering/post/displayTint';
import type { ChrysalisPalette } from '../../subjects/fauna/chrysalis/palette';
import type { ChrysalisPaletteSpec } from './config';

/**
 * 画面「look」：同一套时间轴 / 运镜 / 主体之上，只换「胶片」。
 *
 * - `natural`：写实基线，逐项恒等（叶背冷青墨绿、壳暖橙、光尘暖白、无低阈值泛光）；
 * - `amber`（默认「琥珀暮色」）：背景压暗 1.2 档、叶背偏青墨绿、壳与光尘提纯偏琥珀，
 *   泛光阈值 0.72 只抓光尘核 / 亮缝 / 旧斑，轻暗角与 0.03 颗粒，暖高光不溢出。
 * 时间轴、机位、主体形态与运动一律不动。
 */
export interface ChrysalisLook {
  id: 'natural' | 'amber';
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
  /** 冷色槽（叶背 / 天幕 / 雾 / 丝 / 卵 / 冷银脉）：饱和度、亮度、通道偏移 */
  cool: { sat: number; gain: number; shift: readonly [number, number, number] };
  /** 暖色槽（壳 / 亮缝 / 光尘 / 旧斑 / 眼斑）：只提纯，不过曝 */
  warm: { sat: number; gain: number; shift: readonly [number, number, number] };
  /** 叶背逆光倍率 */
  backlightScale: number;
  /** 空气浮尘 / 近镜光斑能量倍率（介质） */
  moteScale: number;
  /** 叶背与壳之间的散射光晕能量倍率（介质） */
  hazeScale: number;
  /** 场景雾密度（介质） */
  fogDensity: number;
}

export const CHRYSALIS_LOOKS: Record<ChrysalisLook['id'], ChrysalisLook> = {
  natural: {
    id: 'natural',
    label: '写实',
    grade: {
      vignette: 0.18,
      grain: 0.022,
      contrast: 0.06,
      lift: 0.014,
      saturation: 1.0,
      chromatic: 0,
      shadowTint: '#101a16',
      highlightTint: '#ffe8cc',
    },
    bloom: { threshold: 0.86, radius: 0.55, strengthScale: 0.85 },
    exposure: 1.0,
    cool: { sat: 1, gain: 1, shift: [1, 1, 1] },
    warm: { sat: 1, gain: 1, shift: [1, 1, 1] },
    backlightScale: 1,
    moteScale: 1,
    hazeScale: 1,
    fogDensity: 0.02,
  },
  amber: {
    id: 'amber',
    label: '琥珀暮色',
    grade: {
      vignette: 0.44,
      grain: 0.038,
      contrast: 0.26,
      lift: 0.026,
      saturation: 1.2,
      chromatic: 0.0008,
      shadowTint: '#0a221e',
      highlightTint: '#ffe0b0',
    },
    bloom: { threshold: 0.68, radius: 0.66, strengthScale: 1.05 },
    exposure: 0.94,
    cool: { sat: 1.32, gain: 0.74, shift: [0.86, 1.0, 1.04] },
    warm: { sat: 1.28, gain: 1.05, shift: [1.06, 0.95, 0.8] },
    backlightScale: 1.3,
    moteScale: 1.2,
    hazeScale: 1.2,
    fogDensity: 0.03,
  },
};

export const DEFAULT_CHRYSALIS_LOOK = 'amber' as const;

/** 把一套配色按 look 变换成实际使用的色板（natural 时逐项恒等） */
export function transformPalette(spec: ChrysalisPaletteSpec, look: ChrysalisLook): ChrysalisPaletteSpec {
  const c = (hex: string): string => tintDisplayColor(hex, look.cool.sat, look.cool.gain, look.cool.shift);
  const w = (hex: string): string => tintDisplayColor(hex, look.warm.sat, look.warm.gain, look.warm.shift);
  const p = spec.palette;
  const next: ChrysalisPalette = {
    ...p,
    shell: w(p.shell),
    shellRim: w(p.shellRim),
    shellDark: w(p.shellDark),
    shellInner: w(p.shellInner),
    grub: c(p.grub),
    grubEdge: w(p.grubEdge),
    primordia: c(p.primordia),
    speckCore: w(p.speckCore),
    speckRim: w(p.speckRim),
    dustVein: c(p.dustVein),
    dustScale: w(p.dustScale),
    dustBody: w(p.dustBody),
    seam: w(p.seam),
    interior: w(p.interior),
    membrane: w(p.membrane),
    membraneShade: c(p.membraneShade),
    vein: w(p.vein),
    eyespotPupil: w(p.eyespotPupil),
    eyespotIris: w(p.eyespotIris),
    eyespotRing: w(p.eyespotRing),
    eyespotCream: w(p.eyespotCream),
    body: c(p.body),
    leafDeep: c(p.leafDeep),
    leafMid: c(p.leafMid),
    leafVein: c(p.leafVein),
    leafEdge: c(p.leafEdge),
    leafWarm: w(p.leafWarm),
    silk: c(p.silk),
    egg: c(p.egg),
    background: c(p.background),
    dome: {
      top: c(p.dome.top),
      mid: c(p.dome.mid),
      bottom: c(p.dome.bottom),
      glow: c(p.dome.glow),
    },
    fog: c(p.fog),
    gradeShadow: look.grade.shadowTint,
    gradeHighlight: look.grade.highlightTint,
  };
  return { ...spec, palette: next };
}
