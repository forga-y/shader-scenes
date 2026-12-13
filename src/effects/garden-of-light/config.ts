import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface GardenPaletteSpec extends EffectPalette {
  bgColor: number;
  fogColor: number;
  petalColorA: number;
  petalColorB: number;
  stamenColor: number;
  butterflyColorA: number;
  butterflyColorB: number;
  sunColor: number;
}

export const GARDEN_PALETTES: GardenPaletteSpec[] = [
  {
    id: 'morning-mist',
    name: '晨曦微露',
    swatch: '#a7f3d0',
    secondarySwatch: '#fef08a',
    bgColor: 0x05131a,
    fogColor: 0x0a2228,
    petalColorA: 0xffffff,
    petalColorB: 0xe2e8f0,
    stamenColor: 0xfde047,
    butterflyColorA: 0xfbcfe8,
    butterflyColorB: 0xe9d5ff,
    sunColor: 0xfffbeb,
  },
  {
    id: 'emerald-dream',
    name: '翡翠梦境',
    swatch: '#34d399',
    secondarySwatch: '#f472b6',
    bgColor: 0x031810,
    fogColor: 0x06281a,
    petalColorA: 0xf8fafc,
    petalColorB: 0xa7f3d0,
    stamenColor: 0xfbbf24,
    butterflyColorA: 0xf472b6,
    butterflyColorB: 0xc084fc,
    sunColor: 0xfff7ed,
  },
  {
    id: 'golden-whisper',
    name: '金色呢喃',
    swatch: '#fde047',
    secondarySwatch: '#38bdf8',
    bgColor: 0x0e1017,
    fogColor: 0x171c28,
    petalColorA: 0xffffff,
    petalColorB: 0xfef08a,
    stamenColor: 0xf59e0b,
    butterflyColorA: 0x38bdf8,
    butterflyColorB: 0xfbcfe8,
    sunColor: 0xfffbeb,
  },
];

export const GARDEN_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'bloomSpeed',
    label: '绽放速度',
    min: 0.6,
    max: 1.8,
    step: 0.1,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'pollenDensity',
    label: '花粉浓度',
    min: 0.4,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'butterflyCount',
    label: '蝶群繁盛',
    min: 0.5,
    max: 1.5,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '逆光泛光',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: 0.52,
  },
];

export const GARDEN_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'macro-bloom',
    label: '微距花苞',
    position: [0.0, 0.4, 3.8],
    target: [0.0, 0.15, 0.0],
  },
  {
    id: 'garden-epic',
    label: '万物全景',
    position: [0.0, 1.8, 6.5],
    target: [0.0, 0.3, 0.0],
  },
  {
    id: 'butterfly-vortex',
    label: '蝶舞流光',
    position: [2.2, 1.2, 3.5],
    target: [0.0, 0.5, 0.0],
  },
];
