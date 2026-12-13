import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface PlumPaletteSpec extends EffectPalette {
  bgGlowColor: number;
  vaseColor: number;
  vaseRimColor: number;
  branchColor: number;
  blossomColorA: number;
  blossomColorB: number;
  stamenColor: number;
  rainColorA: number;
  rainColorB: number;
  waterBaseColor: number;
  rippleColor: number;
}

export const PLUM_PALETTES: PlumPaletteSpec[] = [
  {
    id: 'nocturnal-plum',
    name: '藏青夜梅',
    swatch: '#ffd1dc',
    secondarySwatch: '#93c5fd',
    bgGlowColor: 0x162447,
    vaseColor: 0x13203d,
    vaseRimColor: 0xdbeafe,
    branchColor: 0x64748b,
    blossomColorA: 0xffffff,
    blossomColorB: 0xffd1dc,
    stamenColor: 0xfde68a,
    rainColorA: 0xffffff,
    rainColorB: 0xfbcfe8,
    waterBaseColor: 0x0b1530,
    rippleColor: 0xe0f2fe,
  },
  {
    id: 'celadon-frost',
    name: '青瓷霜雪',
    swatch: '#99f6e4',
    secondarySwatch: '#e2e8f0',
    bgGlowColor: 0x0f2b36,
    vaseColor: 0x11333a,
    vaseRimColor: 0x99f6e4,
    branchColor: 0x708b91,
    blossomColorA: 0xf8fafc,
    blossomColorB: 0xcffafe,
    stamenColor: 0x5eead4,
    rainColorA: 0xf0fdfa,
    rainColorB: 0x99f6e4,
    waterBaseColor: 0x071d24,
    rippleColor: 0xa5f3fc,
  },
  {
    id: 'cinnabar-ink',
    name: '朱砂墨韵',
    swatch: '#fb7185',
    secondarySwatch: '#fbbf24',
    bgGlowColor: 0x24101e,
    vaseColor: 0x1e131a,
    vaseRimColor: 0xfda4af,
    branchColor: 0x78626b,
    blossomColorA: 0xffe4e6,
    blossomColorB: 0xfb7185,
    stamenColor: 0xfbbf24,
    rainColorA: 0xfff1f2,
    rainColorB: 0xfda4af,
    waterBaseColor: 0x120912,
    rippleColor: 0xfecdd3,
  },
];

export const PLUM_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'rainIntensity',
    label: '落花密度',
    min: 0.25,
    max: 1.0,
    step: 0.05,
    defaultValue: 0.85,
  },
  {
    type: 'range',
    key: 'fallSpeed',
    label: '星雨飘速',
    min: 0.4,
    max: 1.8,
    step: 0.05,
    defaultValue: 0.9,
  },
  {
    type: 'range',
    key: 'rippleEnergy',
    label: '水漪光感',
    min: 0.3,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.95,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: 0.46,
  },
];

export const PLUM_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'poetic-full',
    label: '全幅雅集',
    position: [0.35, 1.35, 7.6],
    target: [-0.25, 0.25, 0],
  },
  {
    id: 'branch-macro',
    label: '疏影枝头',
    position: [-1.1, 1.85, 4.1],
    target: [-0.7, 1.35, 0.15],
  },
  {
    id: 'water-ripples',
    label: '镜水涟漪',
    position: [0.15, -0.35, 5.4],
    target: [-0.2, -1.55, 0.2],
  },
];
