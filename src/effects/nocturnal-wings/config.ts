import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface WingsPaletteSpec extends EffectPalette {
  bgColor: number;
  metalColor: number;
  rimColor: number;
  iridescentA: number;
  iridescentB: number;
  coreLight: number;
}

export const WINGS_PALETTES: WingsPaletteSpec[] = [
  {
    id: 'titanium-chrome',
    name: '钛灰铬金',
    swatch: '#cbd5e1',
    secondarySwatch: '#38bdf8',
    bgColor: 0x030305,
    metalColor: 0x1e293b,
    rimColor: 0xf8fafc,
    iridescentA: 0x38bdf8,
    iridescentB: 0xc084fc,
    coreLight: 0xf8fafc,
  },
  {
    id: 'obsidian-prism',
    name: '黑曜棱镜',
    swatch: '#94a3b8',
    secondarySwatch: '#f43f5e',
    bgColor: 0x020204,
    metalColor: 0x0f172a,
    rimColor: 0xe2e8f0,
    iridescentA: 0xf43f5e,
    iridescentB: 0x818cf8,
    coreLight: 0xffe4e6,
  },
  {
    id: 'celestial-silver',
    name: '月白冷银',
    swatch: '#e2e8f0',
    secondarySwatch: '#2dd4bf',
    bgColor: 0x040407,
    metalColor: 0x1e293b,
    rimColor: 0xffffff,
    iridescentA: 0x2dd4bf,
    iridescentB: 0x38bdf8,
    coreLight: 0xffffff,
  },
];

export const WINGS_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'flapFrequency',
    label: '振翅频段',
    min: 0.5,
    max: 2.5,
    step: 0.1,
    defaultValue: 1.2,
  },
  {
    type: 'range',
    key: 'swarmScale',
    label: '蝴蝶群密度',
    min: 0.4,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'iridescence',
    label: '薄膜虹彩',
    min: 0.2,
    max: 1.8,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: 0.45,
  },
];

export const WINGS_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'cinematic-front',
    label: '正面几何',
    position: [0.0, 0.2, 5.8],
    target: [0.0, 0.0, 0.0],
  },
  {
    id: 'side-profile',
    label: '斜侧微距',
    position: [3.4, 1.2, 3.2],
    target: [0.0, 0.1, 0.0],
  },
  {
    id: 'swarm-epic',
    label: '蝶群风暴',
    position: [0.0, 2.8, 7.5],
    target: [0.0, 0.0, 0.0],
  },
];
