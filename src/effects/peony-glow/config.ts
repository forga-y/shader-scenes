import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';
import {
  PEONY_MORPHOLOGY,
  PEONY_OPENNESS_MAX,
  type PeonyPalette,
} from '../../subjects/flora/peony';

/**
 * 效果层的配色条目 = 物体配色 + 展示信息。
 *
 * `PeonyPalette` 由物体库定义（六个色素槽位 + id/name），
 * 这里只追加页面需要的色卡与粒子颜色。
 * 依赖方向永远是 effects → subjects，物体不知道色卡的存在。
 */
export interface PeonyPaletteSpec extends PeonyPalette {
  swatch: string;
  secondarySwatch: string;
  particleColor: string;
}

export const PEONY_PALETTES: PeonyPaletteSpec[] = [
  {
    id: 'crimson-velvet',
    name: '绯红夜牡丹',
    swatch: '#e11d48',
    secondarySwatch: '#fb7185',
    base: '#1c0309',
    mid: '#6e0e2a',
    tip: '#de2f62',
    glow: '#fb7185',
    core: '#ff9d2e',
    stamen: '#ffc845',
    particleColor: '#fda4af',
  },
  {
    id: 'moonlit-blush',
    name: '月光粉霜',
    swatch: '#ec4899',
    secondarySwatch: '#f9a8d4',
    base: '#2c0719',
    mid: '#96205a',
    tip: '#f070b0',
    glow: '#f9a8d4',
    core: '#ffc857',
    stamen: '#fde047',
    particleColor: '#fbcfe8',
  },
  {
    id: 'obsidian-orchid',
    name: '幻夜紫罗兰',
    swatch: '#9333ea',
    secondarySwatch: '#c084fc',
    base: '#150530',
    mid: '#4d1688',
    tip: '#a85ef0',
    glow: '#c084fc',
    core: '#8fa4ff',
    stamen: '#f0abfc',
    particleColor: '#d8b4fe',
  },
  {
    id: 'golden-dawn',
    name: '金辉晨露',
    swatch: '#d97706',
    secondarySwatch: '#fbbf24',
    base: '#331006',
    mid: '#8c2d0e',
    tip: '#f09a1c',
    glow: '#fbbf24',
    core: '#fde68a',
    stamen: '#fef08a',
    particleColor: '#fcd34d',
  },
];

export interface PeonyRuntimeConfig {
  flowerScale: number;
  bloomOpenness: number;
  layerStagger: number;
  glowIntensity: number;
  dewDensity: number;
  swaySpeed: number;
  bloomStrength: number;
}

export const DEFAULT_PEONY_CONFIG: PeonyRuntimeConfig = {
  flowerScale: 1,
  bloomOpenness: 0.78,
  layerStagger: 0.55,
  glowIntensity: 0.72,
  dewDensity: 0.85,
  swaySpeed: 0.85,
  bloomStrength: 0.36,
};

export const PEONY_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'flowerScale',
    label: '花体尺度',
    min: 0.78,
    max: 1.22,
    step: 0.01,
    defaultValue: DEFAULT_PEONY_CONFIG.flowerScale,
  },
  {
    type: 'range',
    key: 'bloomOpenness',
    label: '盛开度',
    min: 0.25,
    max: PEONY_OPENNESS_MAX,
    step: 0.01,
    defaultValue: DEFAULT_PEONY_CONFIG.bloomOpenness,
  },
  {
    type: 'range',
    key: 'layerStagger',
    label: '层叠开合',
    min: 0,
    max: 1,
    step: 0.05,
    defaultValue: DEFAULT_PEONY_CONFIG.layerStagger,
  },
  {
    type: 'range',
    key: 'glowIntensity',
    label: '透光辉度',
    min: 0.2,
    max: 1.6,
    step: 0.01,
    defaultValue: DEFAULT_PEONY_CONFIG.glowIntensity,
  },
  {
    type: 'range',
    key: 'dewDensity',
    label: '露珠密度',
    min: 0,
    max: 1.0,
    step: 0.05,
    defaultValue: DEFAULT_PEONY_CONFIG.dewDensity,
  },
  {
    type: 'range',
    key: 'swaySpeed',
    label: '呼吸律动',
    min: 0,
    max: 2.0,
    step: 0.05,
    defaultValue: DEFAULT_PEONY_CONFIG.swaySpeed,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: DEFAULT_PEONY_CONFIG.bloomStrength,
  },
];

export const PEONY_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'hero',
    label: '经典视角',
    position: [0.25, 2.2, 4.4],
    target: [0, 0.45, 0],
    framing: 'contain',
  },
  {
    id: 'macro-heart',
    label: '花蕊微距',
    // 必须越过内轮花瓣的杯口俯视，才能真正看见花蕊；
    // 低机位只会拍到一片互相遮挡的花瓣侧壁。
    position: [0.14, 2.6, 1.7],
    target: [0, 0.42, 0],
    framing: 'none',
  },
  {
    id: 'mandala',
    label: '俯视花盘',
    position: [0.0, 4.6, 0.6],
    target: [0, 0.4, 0],
    framing: 'contain',
  },
  {
    id: 'calyx',
    label: '侧逆光剪影',
    // 机位必须落在主光的背侧：主光方向与机位方向点乘为负，
    // 观众看到的才是主光的暗面，轮廓光只在边缘勾出一道亮边。
    position: [-5.1, 0.9, 1.33],
    target: [0, 0.3, 0],
    framing: 'contain',
  },
  {
    id: 'plant',
    label: '植株全景',
    position: [2.06, 0.81, 4.53],
    target: [0, -0.5, 0],
    framing: 'contain',
    subjectFrame: PEONY_MORPHOLOGY.plantFrame,
  },
];

export function toEffectPalettes(specs: PeonyPaletteSpec[]): EffectPalette[] {
  return specs.map((p) => ({
    id: p.id,
    name: p.name,
    swatch: p.swatch,
    secondarySwatch: p.secondarySwatch,
  }));
}
