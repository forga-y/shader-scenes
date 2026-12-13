import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface VesperPaletteSpec extends EffectPalette {
  ringColors: [number, number, number];
  veinColorA: number;
  veinColorB: number;
  keyLightColor: number;
  rimLightColor: number;
}

export const VESPER_PALETTES: VesperPaletteSpec[] = [
  {
    id: 'teal-mineral',
    name: '青黛暮紫',
    swatch: '#5cdbcf',
    secondarySwatch: '#9a83e8',
    ringColors: [0x5cdbcf, 0x9a83e8, 0xd99ac2],
    veinColorA: 0x8ef0df,
    veinColorB: 0xd4b4ff,
    keyLightColor: 0x74ded3,
    rimLightColor: 0xb18cff,
  },
  {
    id: 'moon-glacier',
    name: '冰月幽蓝',
    swatch: '#38bdf8',
    secondarySwatch: '#e0f2fe',
    ringColors: [0x38bdf8, 0x818cf8, 0xe0f2fe],
    veinColorA: 0x7dd3fc,
    veinColorB: 0xc7d2fe,
    keyLightColor: 0x38bdf8,
    rimLightColor: 0x818cf8,
  },
  {
    id: 'ember-orchid',
    name: '暮霞珊瑚',
    swatch: '#fb7185',
    secondarySwatch: '#fbbf24',
    ringColors: [0xfb7185, 0xc084fc, 0xfbbf24],
    veinColorA: 0xfda4af,
    veinColorB: 0xfde68a,
    keyLightColor: 0xfb7185,
    rimLightColor: 0xf59e0b,
  },
];

export const VESPER_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'motionAmplitude',
    label: '呼吸律动',
    min: 0,
    max: 1.8,
    step: 0.05,
    defaultValue: 0.65,
  },
  {
    type: 'range',
    key: 'lightEnergy',
    label: '光脉辉度',
    min: 0.3,
    max: 1.8,
    step: 0.05,
    defaultValue: 0.85,
  },
  {
    type: 'range',
    key: 'bloomOpenness',
    label: '花瓣绽放',
    min: 0.15,
    max: 1.0,
    step: 0.02,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.78,
  },
];

export const VESPER_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'front-bloom',
    label: '正面全株',
    position: [0, -0.3, 8.8],
    target: [0, -0.4, 0],
  },
  {
    id: 'stamen-macro',
    label: '花蕊脉络',
    position: [0.4, 0.5, 4.2],
    target: [0, 0.1, 0.3],
  },
  {
    id: 'silhouette',
    label: '侧向茎叶',
    position: [5.4, -0.6, 5.2],
    target: [0, -0.8, 0],
  },
];
