import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface LotusPaletteSpec extends EffectPalette {
  crystalTint: string;
  coreColor: string;
  ringColor: string;
}

export const LOTUS_PALETTES: LotusPaletteSpec[] = [
  {
    id: 'amber-sapphire',
    name: '琥珀星蓝',
    swatch: '#f59e0b',
    secondarySwatch: '#818cf8',
    crystalTint: '#e0e7ff',
    coreColor: '#ffaa33',
    ringColor: '#6366f1',
  },
  {
    id: 'celadon-jade',
    name: '青瓷琉璃',
    swatch: '#2dd4bf',
    secondarySwatch: '#fef08a',
    crystalTint: '#ccfbf1',
    coreColor: '#fde047',
    ringColor: '#14b8a6',
  },
  {
    id: 'rose-quartz',
    name: '芙蓉晶簇',
    swatch: '#fb7185',
    secondarySwatch: '#fde68a',
    crystalTint: '#ffe4e6',
    coreColor: '#ffd166',
    ringColor: '#f43f5e',
  },
];

export const LOTUS_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'bloomAngle',
    label: '晶瓣开合',
    min: 0.2,
    max: 1.15,
    step: 0.02,
    defaultValue: 0.72,
  },
  {
    type: 'range',
    key: 'corePulse',
    label: '核心辉度',
    min: 0.4,
    max: 2.4,
    step: 0.05,
    defaultValue: 1.45,
  },
  {
    type: 'range',
    key: 'rotationSpeed',
    label: '自转角速',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.35,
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

export const LOTUS_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'pedestal',
    label: '晶座平视',
    position: [0.4, 2.5, 5.8],
    target: [0, 0.35, 0],
  },
  {
    id: 'top-sacred',
    label: '曼陀罗俯视',
    position: [0, 5.8, 0.45],
    target: [0, 0.3, 0],
  },
  {
    id: 'core-orb',
    label: '光核特写',
    position: [1.6, 1.8, 2.4],
    target: [0, 0.55, 0],
  },
];
