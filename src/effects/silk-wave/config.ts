import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface SilkPaletteSpec extends EffectPalette {
  primaryColor: string;
  sheenColor: string;
  emissiveColor: string;
}

export const SILK_PALETTES: SilkPaletteSpec[] = [
  {
    id: 'pearlescent-rose',
    name: '珍珠玫瑰金',
    swatch: '#f472b6',
    secondarySwatch: '#fbcfe8',
    primaryColor: '#4a1d42',
    sheenColor: '#fde68a',
    emissiveColor: '#ec4899',
  },
  {
    id: 'aurora-indigo',
    name: '极光靛蓝',
    swatch: '#6366f1',
    secondarySwatch: '#a5f3fc',
    primaryColor: '#1e1b4b',
    sheenColor: '#67e8f9',
    emissiveColor: '#818cf8',
  },
  {
    id: 'champagne-gold',
    name: '流光香槟',
    swatch: '#eab308',
    secondarySwatch: '#fef3c7',
    primaryColor: '#422006',
    sheenColor: '#fef08a',
    emissiveColor: '#f59e0b',
  },
];

export const SILK_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'waveAmplitude',
    label: '流体波幅',
    min: 0.15,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.72,
  },
  {
    type: 'range',
    key: 'flowSpeed',
    label: '流动速率',
    min: 0,
    max: 2.0,
    step: 0.05,
    defaultValue: 0.9,
  },
  {
    type: 'range',
    key: 'iridescence',
    label: '薄膜虹彩',
    min: 0,
    max: 1.0,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.4,
    step: 0.05,
    defaultValue: 0.68,
  },
];

export const SILK_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'sculpt',
    label: '雕塑全景',
    position: [0.2, 2.2, 6.2],
    target: [0, 0, 0],
  },
  {
    id: 'close-fold',
    label: '褶皱质感',
    position: [2.5, 1.4, 2.9],
    target: [0, 0, 0],
  },
  {
    id: 'side-sweep',
    label: '侧向流线',
    position: [-5.6, 0.8, 2.2],
    target: [0, 0, 0],
  },
];
