import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface TigerPaletteSpec extends EffectPalette {
  primaryParticle: number;
  secondaryParticle: number;
  eyeCoreColor: number;
  ringColors: [number, number, number];
  filamentColorA: number;
  filamentColorB: number;
  glowTint: number;
}

export const TIGER_PALETTES: TigerPaletteSpec[] = [
  {
    id: 'ice-cyan-gold',
    name: '冰青古金',
    swatch: '#4ddbd3',
    secondarySwatch: '#f0b96b',
    primaryParticle: 0x4ddbd3,
    secondaryParticle: 0xf4c474,
    eyeCoreColor: 0xffd166,
    ringColors: [0x4ddbd3, 0xb18cff, 0xf0b96b],
    filamentColorA: 0xf0b96b,
    filamentColorB: 0x7ef2e8,
    glowTint: 0x1a5366,
  },
  {
    id: 'amber-crimson',
    name: '赤金余烬',
    swatch: '#f59e0b',
    secondarySwatch: '#fb7185',
    primaryParticle: 0xfb7185,
    secondaryParticle: 0xfde047,
    eyeCoreColor: 0xfff3b0,
    ringColors: [0xf59e0b, 0xfb7185, 0xfde68a],
    filamentColorA: 0xfde68a,
    filamentColorB: 0xfb7185,
    glowTint: 0x5c1d18,
  },
  {
    id: 'astral-violet',
    name: '星渊紫晶',
    swatch: '#818cf8',
    secondarySwatch: '#67e8f9',
    primaryParticle: 0x818cf8,
    secondaryParticle: 0x67e8f9,
    eyeCoreColor: 0x67e8f9,
    ringColors: [0x818cf8, 0x67e8f9, 0xe879f9],
    filamentColorA: 0xe879f9,
    filamentColorB: 0x67e8f9,
    glowTint: 0x2d1b63,
  },
];

export const TIGER_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'motionAmplitude',
    label: '呼吸律动',
    min: 0,
    max: 1.8,
    step: 0.05,
    defaultValue: 0.72,
  },
  {
    type: 'range',
    key: 'lightEnergy',
    label: '粒子辉度',
    min: 0.3,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.84,
  },
  {
    type: 'range',
    key: 'scatterSpread',
    label: '涡流离散',
    min: 0,
    max: 0.9,
    step: 0.02,
    defaultValue: 0.03,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.1,
    step: 0.04,
    defaultValue: 0.48,
  },
];

export const TIGER_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'frontal',
    label: '正面凝视',
    position: [0, 0.15, 10.6],
    target: [0, 0, 0.35],
  },
  {
    id: 'oblique',
    label: '侧颜浮雕',
    position: [5.4, 1.0, 8.6],
    target: [0, 0.05, 0.4],
  },
  {
    id: 'eye-detail',
    label: '双眸光核',
    position: [-0.95, 0.42, 4.9],
    target: [0, 0.2, 0.95],
  },
];
