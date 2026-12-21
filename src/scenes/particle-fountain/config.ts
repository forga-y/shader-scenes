import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';

/**
 * 《星屑琉璃瓶 · 倒出一片星海》v2.0 配置（30s 八幕）。
 *
 * 一套配色 = 瓶与光海（物理主体的色槽）+ 粒子（暖白 / 冷青 / 核球）+ 夜空与石台。
 * 换配色只换色槽，不换结构：冷 78% / 暖 22%，暖只允许出现在光核、星海核球与瓶口回响。
 */
export interface FountainPaletteSpec extends ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  backgroundStars: string;
  glass: string;
  rim: string;
  seaDeep: string;
  seaSurface: string;
  core: string;
  mote: string;
  starWarm: string;
  starCool: string;
  starCore: string;
  plinth: string;
  footGlow: string;
  mouthGlow: string;
}

export const FOUNTAIN_PALETTES: FountainPaletteSpec[] = [
  {
    id: 'celestial-azure',
    name: '星穹蔚蓝',
    swatch: '#7cc8ff',
    secondarySwatch: '#ffe9b8',
    skyTop: '#05070f',
    skyMid: '#0d1830',
    skyBottom: '#070b16',
    horizonGlow: '#1b3a5c',
    backgroundStars: '#c7d2f0',
    glass: '#9fd6e8',
    rim: '#e8fbff',
    seaDeep: '#1c5fb8',
    seaSurface: '#7cc8ff',
    core: '#ffe9b8',
    mote: '#d8f2ff',
    starWarm: '#fff4e0',
    starCool: '#8fd3ff',
    starCore: '#ffe9b8',
    plinth: '#10151c',
    footGlow: '#3d8fd6',
    mouthGlow: '#bfe6ff',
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
    glass: '#e8d6b8',
    rim: '#fff6e0',
    seaDeep: '#8a5a1e',
    seaSurface: '#f5cf8a',
    core: '#fff2cc',
    mote: '#fff0d0',
    starWarm: '#fff0d0',
    starCool: '#f2c27a',
    starCore: '#fff6e0',
    plinth: '#161310',
    footGlow: '#c9923f',
    mouthGlow: '#ffe9bf',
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
    glass: '#c9b8f0',
    rim: '#f1eaff',
    seaDeep: '#4a2a9a',
    seaSurface: '#b79bff',
    core: '#ffe6f4',
    mote: '#eadfff',
    starWarm: '#ffe6f4',
    starCool: '#b79bff',
    starCore: '#fff0fa',
    plinth: '#12101a',
    footGlow: '#7a5ad6',
    mouthGlow: '#e2d4ff',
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
    glass: '#cfe0ea',
    rim: '#ffffff',
    seaDeep: '#5d7f9a',
    seaSurface: '#e6f2f8',
    core: '#ffffff',
    mote: '#ffffff',
    starWarm: '#ffffff',
    starCool: '#cfe6f5',
    starCore: '#ffffff',
    plinth: '#12161b',
    footGlow: '#9fc0d6',
    mouthGlow: '#eef7ff',
  },
];

export const FOUNTAIN_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'fountainPower',
    label: '涌泉高度',
    min: 0.7,
    max: 1.3,
    step: 0.02,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'starDensity',
    label: '星屑密度',
    min: 0.4,
    max: 1.0,
    step: 0.02,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'galaxySpin',
    label: '星海转速',
    min: 0.4,
    max: 1.8,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'seaGlow',
    label: '光海亮度',
    min: 0.5,
    max: 1.5,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bokehStrength',
    label: '散景强度',
    min: 0.0,
    max: 1.0,
    step: 0.05,
    defaultValue: 0.4,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0.0,
    max: 1.0,
    step: 0.04,
    defaultValue: 0.55,
  },
];

/**
 * 机位预设：默认全幅把「瓶 → 瓶口 → 羽流 → 星海」这条垂直轴完整放进来；
 * 近景看瓶口与液面；高位俯瞰看盘面与旋臂。
 */
export const FOUNTAIN_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'vessel-and-galaxy',
    label: '瓶与星海',
    position: [0.0, 2.25, 8.2],
    target: [0.0, 2.25, 0.0],
  },
  {
    id: 'mouth-surge',
    label: '瓶口涌光',
    position: [1.35, 1.95, 3.4],
    target: [0.0, 1.6, 0.0],
    subjectFrame: {
      target: [0.0, 1.6, 0.0],
      halfWidth: 1.1,
      halfHeight: 0.95,
      padding: 1.06,
      portrait: {
        target: [0.0, 1.62, 0.0],
        halfWidth: 0.9,
        halfHeight: 1.2,
        padding: 1.06,
      },
    },
  },
  {
    id: 'galaxy-overlook',
    label: '星海俯瞰',
    position: [0.0, 6.6, 8.4],
    target: [0.0, 3.3, 0.0],
    subjectFrame: {
      target: [0.0, 3.3, 0.0],
      halfWidth: 2.7,
      halfHeight: 1.7,
      padding: 1.06,
      portrait: {
        target: [0.0, 3.2, 0.0],
        halfWidth: 2.3,
        halfHeight: 2.1,
        padding: 1.06,
      },
    },
  },
];
