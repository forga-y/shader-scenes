import type { CameraPreset, EffectPalette, EffectParamSchema } from '../../types/effect';

export interface FountainPaletteSpec extends EffectPalette {
  bgColor: number;
  vesselTint: number;
  vesselRim: number;
  trailHead: number;
  trailTail: number;
  sparklePrimary: number;
  sparkleSecondary: number;
  coreLight: number;
}

export const FOUNTAIN_PALETTES: FountainPaletteSpec[] = [
  {
    id: 'celestial-azure',
    name: '星穹蔚蓝',
    swatch: '#7dd3fc',
    secondarySwatch: '#fef08a',
    bgColor: 0x040712,
    vesselTint: 0x164e63,
    vesselRim: 0xbae6fd,
    trailHead: 0xfef9c3,
    trailTail: 0x38bdf8,
    sparklePrimary: 0x7dd3fc,
    sparkleSecondary: 0xfef08a,
    coreLight: 0x38bdf8,
  },
  {
    id: 'champagne-gold',
    name: '香槟金雨',
    swatch: '#fbbf24',
    secondarySwatch: '#fffbeb',
    bgColor: 0x09060b,
    vesselTint: 0x452b16,
    vesselRim: 0xfde68a,
    trailHead: 0xffffff,
    trailTail: 0xf59e0b,
    sparklePrimary: 0xfbbf24,
    sparkleSecondary: 0xfffbeb,
    coreLight: 0xfbbf24,
  },
  {
    id: 'amethyst-prism',
    name: '紫晶幻昼',
    swatch: '#c084fc',
    secondarySwatch: '#fbcfe8',
    bgColor: 0x070412,
    vesselTint: 0x3b0764,
    vesselRim: 0xe9d5ff,
    trailHead: 0xfce7f3,
    trailTail: 0xa855f7,
    sparklePrimary: 0xc084fc,
    sparkleSecondary: 0xf9a8d4,
    coreLight: 0xc084fc,
  },
];

export const FOUNTAIN_PARAMS: EffectParamSchema[] = [
  {
    type: 'range',
    key: 'fountainPower',
    label: '喷涌高度',
    min: 0.55,
    max: 1.45,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'sparkleDensity',
    label: '星芒闪烁',
    min: 0.3,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.05,
  },
  {
    type: 'range',
    key: 'trailLength',
    label: '拖尾流长',
    min: 0.35,
    max: 1.5,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.1,
    step: 0.04,
    defaultValue: 0.62,
  },
];

export const FOUNTAIN_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'fountain-full',
    label: '喷泉全景',
    position: [0.0, 1.35, 7.6],
    target: [0.0, 0.45, 0.0],
  },
  {
    id: 'neck-eruption',
    label: '瓶口涌星',
    position: [1.85, 0.65, 3.85],
    target: [0.0, -0.35, 0.0],
  },
  {
    id: 'canopy-bokeh',
    label: '星芒散景',
    position: [-2.1, 2.35, 4.6],
    target: [0.0, 1.2, 0.0],
  },
];
