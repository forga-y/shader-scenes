import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';

/**
 * 《火树银花 · 灰烬里的春》v1.0 配置（30s 八幕）。
 *
 * 冷 70% / 暖 30%：暖只允许出现在引线、爆心、旧芽与灰入树皮的一瞬。
 * 换配色只换色槽，不换焦树骨架、432 颗粒子与八幕叙事。
 */
export interface FireBloomPaletteSpec extends ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  backgroundStars: string;
  bark: string;
  crack: string;
  ash: string;
  silver: string;
  warm: string;
  bud: string;
  ground: string;
  glow: string;
}

export const FIRE_BLOOM_PALETTES: FireBloomPaletteSpec[] = [
  {
    id: 'candle-paper',
    name: '烛暖纸白',
    swatch: '#f4f7ff',
    secondarySwatch: '#ffd9a0',
    skyTop: '#05070f',
    skyMid: '#0d1830',
    skyBottom: '#070b16',
    horizonGlow: '#1b3a5c',
    backgroundStars: '#c7d2e8',
    bark: '#1b1714',
    crack: '#5b4a3e',
    ash: '#d8e4ea',
    silver: '#f4f7ff',
    warm: '#ffd9a0',
    bud: '#ffcf98',
    ground: '#0b0d10',
    glow: '#bfe6ff',
  },
  {
    id: 'champagne-gold',
    name: '香槟金雨',
    swatch: '#f5cf8a',
    secondarySwatch: '#fff6e0',
    skyTop: '#0a0708',
    skyMid: '#1c1512',
    skyBottom: '#0e0a09',
    horizonGlow: '#4a3620',
    backgroundStars: '#e6d9c7',
    bark: '#201914',
    crack: '#6b5541',
    ash: '#e8ddc9',
    silver: '#fff4d8',
    warm: '#ffd9a0',
    bud: '#ffcf98',
    ground: '#100d0a',
    glow: '#f0d6a0',
  },
  {
    id: 'frost-white',
    name: '霜白月海',
    swatch: '#e6f2f8',
    secondarySwatch: '#ffffff',
    skyTop: '#06090e',
    skyMid: '#141c26',
    skyBottom: '#080b10',
    horizonGlow: '#2c3e50',
    backgroundStars: '#dfe8f0',
    bark: '#17191c',
    crack: '#4d5962',
    ash: '#d8e4ea',
    silver: '#ffffff',
    warm: '#ffe9c4',
    bud: '#ffd9a0',
    ground: '#0b0e12',
    glow: '#eef7ff',
  },
  {
    id: 'amethyst-prism',
    name: '紫晶幻昼',
    swatch: '#b79bff',
    secondarySwatch: '#ffe6f4',
    skyTop: '#070512',
    skyMid: '#171033',
    skyBottom: '#0a0816',
    horizonGlow: '#352a6a',
    backgroundStars: '#d6cdf0',
    bark: '#191522',
    crack: '#54496d',
    ash: '#e2d9f0',
    silver: '#f7efff',
    warm: '#ffe9c4',
    bud: '#ffcfa8',
    ground: '#0c0a12',
    glow: '#cbb8ff',
  },
];

export const FIRE_BLOOM_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'fireworkEnergy',
    label: '烟花亮度',
    min: 0.5,
    max: 1.5,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'ashDensity',
    label: '银灰密度',
    min: 0.4,
    max: 1.0,
    step: 0.02,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'flowerSize',
    label: '花簇大小',
    min: 0.6,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'budGlow',
    label: '旧芽亮度',
    min: 0.4,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bokehStrength',
    label: '散景强度',
    min: 0.0,
    max: 1.0,
    step: 0.02,
    defaultValue: 0.06,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: 0.5,
  },
];

/**
 * 机位预设：默认全景同时容纳焦树、裂纹银花与上方烟花爆点；
 * 焦枝微距看裂纹与旧芽，花冠俯瞰看十二簇烟花。
 */
export const FIRE_BLOOM_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'tree-and-sky',
    label: '焦树与夜空',
    position: [0, 2.25, 7.6],
    target: [0, 2.05, 0],
  },
  {
    id: 'bark-macro',
    label: '焦枝微距',
    position: [1.28, 1.38, 3.1],
    target: [0, 1.12, 0],
    subjectFrame: {
      target: [0, 1.12, 0],
      halfWidth: 0.92,
      halfHeight: 0.8,
      padding: 1.06,
      portrait: {
        target: [0, 1.15, 0],
        halfWidth: 0.78,
        halfHeight: 1.05,
        padding: 1.06,
      },
    },
  },
  {
    id: 'burst-overlook',
    label: '花冠俯瞰',
    position: [0, 5.4, 7.2],
    target: [0, 3.05, 0],
    subjectFrame: {
      target: [0, 3.05, 0],
      halfWidth: 2.6,
      halfHeight: 1.9,
      padding: 1.06,
      portrait: {
        target: [0, 3.05, 0],
        halfWidth: 2.2,
        halfHeight: 2.4,
        padding: 1.06,
      },
    },
  },
];
