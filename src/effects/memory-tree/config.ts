import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface TreePaletteSpec extends EffectPalette {
  trunkColor: number;
  rootColor: number;
  leafColorA: number;
  leafColorB: number;
  heartLightColor: number;
}

export const TREE_PALETTES: TreePaletteSpec[] = [
  {
    id: 'petrol-amber',
    name: '青碧琥珀',
    swatch: '#2c9f9d',
    secondarySwatch: '#d7b078',
    trunkColor: 0xd7b078,
    rootColor: 0xdba66c,
    leafColorA: 0x2c9f9d,
    leafColorB: 0xc0dba5,
    heartLightColor: 0x8fe5c9,
  },
  {
    id: 'indigo-starlight',
    name: '星夜靛蓝',
    swatch: '#6366f1',
    secondarySwatch: '#67e8f9',
    trunkColor: 0x818cf8,
    rootColor: 0x67e8f9,
    leafColorA: 0x38bdf8,
    leafColorB: 0xe0e7ff,
    heartLightColor: 0x67e8f9,
  },
  {
    id: 'autumn-lantern',
    name: '秋枫金脉',
    swatch: '#f59e0b',
    secondarySwatch: '#fb7185',
    trunkColor: 0xf59e0b,
    rootColor: 0xfb7185,
    leafColorA: 0xf97316,
    leafColorB: 0xfef08a,
    heartLightColor: 0xfbbf24,
  },
];

export const TREE_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'motionAmplitude',
    label: '光流速率',
    min: 0,
    max: 2.0,
    step: 0.05,
    defaultValue: 0.72,
  },
  {
    type: 'range',
    key: 'lightEnergy',
    label: '冠层辉度',
    min: 0.3,
    max: 1.8,
    step: 0.05,
    defaultValue: 0.85,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.82,
  },
];

export const TREE_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'full-tree',
    label: '全树远景',
    position: [0, -0.1, 13.6],
    target: [0, -0.75, 0],
  },
  {
    id: 'crown-canopy',
    label: '冠层光点',
    position: [1.8, 2.6, 7.4],
    target: [0, 1.4, 0],
  },
  {
    id: 'root-network',
    label: '根系脉络',
    position: [-2.4, -2.5, 6.8],
    target: [0, -3.5, 0],
  },
];
