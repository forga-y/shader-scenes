import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';
import { PEONY_MORPHOLOGY, PEONY_OPENNESS_MAX } from './objects/PeonyMorphology';

export interface PeonyPaletteSpec {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch: string;
  baseColor: string;
  midColor: string;
  tipColor: string;
  glowColor: string;
  coreLightColor: string;
  stamenColor: string;
  particleColor: string;
}

export const PEONY_PALETTES: PeonyPaletteSpec[] = [
  {
    id: 'crimson-velvet',
    name: '绯红夜牡丹',
    swatch: '#e11d48',
    secondarySwatch: '#fb7185',
    baseColor: '#24030e',
    midColor: '#881337',
    tipColor: '#f43f7d',
    glowColor: '#fb7185',
    coreLightColor: '#ff9d2e',
    stamenColor: '#ffc845',
    particleColor: '#fda4af',
  },
  {
    id: 'moonlit-blush',
    name: '月光粉霜',
    swatch: '#ec4899',
    secondarySwatch: '#f9a8d4',
    baseColor: '#360924',
    midColor: '#a21c5e',
    tipColor: '#f472b6',
    glowColor: '#f9a8d4',
    coreLightColor: '#ffc857',
    stamenColor: '#fde047',
    particleColor: '#fbcfe8',
  },
  {
    id: 'obsidian-orchid',
    name: '幻夜紫罗兰',
    swatch: '#9333ea',
    secondarySwatch: '#c084fc',
    baseColor: '#1a073a',
    midColor: '#5b189a',
    tipColor: '#b76ef7',
    glowColor: '#c084fc',
    coreLightColor: '#8fa4ff',
    stamenColor: '#f0abfc',
    particleColor: '#d8b4fe',
  },
  {
    id: 'golden-dawn',
    name: '金辉晨露',
    swatch: '#d97706',
    secondarySwatch: '#fbbf24',
    baseColor: '#3d1308',
    midColor: '#9a3412',
    tipColor: '#f59e0b',
    glowColor: '#fbbf24',
    coreLightColor: '#fde68a',
    stamenColor: '#fef08a',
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
    position: [0.2, 2.35, 4.75],
    target: [0, 0.38, 0],
    framing: 'contain',
  },
  {
    id: 'macro-heart',
    label: '花蕊微距',
    position: [0.12, 1.92, 2.35],
    target: [0, 0.42, 0],
    framing: 'none',
  },
  {
    id: 'mandala',
    label: '俯视花盘',
    position: [0.0, 4.75, 0.55],
    target: [0, 0.32, 0],
    framing: 'contain',
  },
  {
    id: 'calyx',
    label: '侧逆光剪影',
    position: [-4.15, 1.15, 3.05],
    target: [0, 0.25, 0],
    framing: 'contain',
  },
  {
    id: 'plant',
    label: '植株全景',
    position: [3.0, 1.8, 7.2],
    target: [0, -0.8, 0],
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
