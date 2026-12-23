import type {
  CameraPreset,
  ScenePalette,
  SceneParamSchema,
  SubjectFrame,
} from '../../types/scene';
import type { FrostCrystalPalette } from '../../subjects/mineral/frostCrystal';
import type { FrostSkyPalette } from '../../effects/atmosphere/frostSky';

/**
 * 《霜脉 · FROSTBORN》配色、参数与机位配置。
 * 四套配色只换色槽，不换结构：冰晶、冻面、天幕、冷雾与调色各占一组槽位。
 */

export interface FrostbornPaletteSpec {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch: string;
  crystal: FrostCrystalPalette;
  sky: FrostSkyPalette;
  mist: string;
  gradeShadow: string;
  gradeHighlight: string;
}

interface PaletteOverrides {
  ice?: string;
  silver?: string;
  frost?: string;
  deep?: string;
  mist?: string;
  warm?: string;
  skyTop?: string;
  skyMid?: string;
  skyHorizon?: string;
  coldGlow?: string;
  gradeShadow?: string;
  gradeHighlight?: string;
}

function palette(
  id: string,
  name: string,
  swatch: string,
  secondarySwatch: string,
  overrides: PaletteOverrides = {},
): FrostbornPaletteSpec {
  const ice = overrides.ice ?? '#8fc4e8';
  const silver = overrides.silver ?? '#f4faff';
  const frost = overrides.frost ?? '#dcecf6';
  const deep = overrides.deep ?? '#081726';
  const mist = overrides.mist ?? '#7d9ab6';
  const warm = overrides.warm ?? '#f2d4a0';
  return {
    id,
    name,
    swatch,
    secondarySwatch,
    crystal: { ice, silver, frost, deep, mist, warm },
    sky: {
      top: overrides.skyTop ?? '#060d17',
      mid: overrides.skyMid ?? '#12233a',
      horizon: overrides.skyHorizon ?? '#2d4a68',
      coldGlow: overrides.coldGlow ?? '#d2e9ff',
      warm,
    },
    mist,
    gradeShadow: overrides.gradeShadow ?? '#3a5d84',
    gradeHighlight: overrides.gradeHighlight ?? '#eaf5ff',
  };
}

export const FROSTBORN_PALETTES: FrostbornPaletteSpec[] = [
  palette('frost-silver', '霜银', '#8fc4e8', '#f4faff'),
  palette('glacier-blue', '冰川深蓝', '#7fb0d4', '#dcecf7', {
    ice: '#86b4d6',
    silver: '#e2f0fa',
    frost: '#cfe2ee',
    deep: '#0e2036',
    mist: '#7d9cb8',
    warm: '#f0dcb6',
    skyTop: '#0f1c2e',
    skyMid: '#1d334c',
    skyHorizon: '#365a7a',
    coldGlow: '#a8cbe8',
    gradeShadow: '#4d6682',
    gradeHighlight: '#e6f0f8',
  }),
  palette('dawn-gold', '破晓金', '#ecd9b4', '#b6cdd9', {
    ice: '#b6cdd9',
    silver: '#f4f1e6',
    frost: '#e8e4d6',
    deep: '#1d2c3a',
    mist: '#a9b3b4',
    warm: '#f3dfb4',
    skyTop: '#1f2a36',
    skyMid: '#36485a',
    skyHorizon: '#6a7380',
    coldGlow: '#d6d6cc',
    gradeShadow: '#5c6b7a',
    gradeHighlight: '#f5eedc',
  }),
  palette('ash-frost', '灰霜', '#b3c2cb', '#f1f3f4', {
    ice: '#b3c2cb',
    silver: '#f1f3f4',
    frost: '#e2e6e8',
    deep: '#1d2830',
    mist: '#9aa6ae',
    warm: '#e6dcc8',
    skyTop: '#202830',
    skyMid: '#333f4a',
    skyHorizon: '#55626d',
    coldGlow: '#c8d2d8',
    gradeShadow: '#5f6c76',
    gradeHighlight: '#eef0f2',
  }),
];

export const FROSTBORN_SCENE_PALETTES: ScenePalette[] = FROSTBORN_PALETTES.map((item) => ({
  id: item.id,
  name: item.name,
  swatch: item.swatch,
  secondarySwatch: item.secondarySwatch,
}));

export const FROSTBORN_PARAMS: SceneParamSchema[] = [
  { type: 'range', key: 'bloom', label: '辉光强度', min: 0, max: 2, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'mist', label: '冷雾浓度', min: 0, max: 1.8, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'warmth', label: '破晓暖光', min: 0, max: 1.6, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'frost', label: '霜面细节', min: 0, max: 1.6, step: 0.05, defaultValue: 1 },
];

export interface FrostbornRuntimeConfig {
  bloom: number;
  mist: number;
  warmth: number;
  frost: number;
}

export const DEFAULT_FROSTBORN_CONFIG: FrostbornRuntimeConfig = {
  bloom: 1,
  mist: 1,
  warmth: 1,
  frost: 1,
};

/**
 * 机位预设（均 framing: 'none'）：导演运镜以 `wide` 为基准叠加相对偏移，
 * 预设用于检视不同尺度；minDistance 允许微距推近到 0.2，maxDistance 允许拉远到 60。
 */
export const FROSTBORN_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'wide',
    label: '全景',
    position: [0, 1.8, 20],
    target: [0, 0.05, 0],
    framing: 'none',
    minDistance: 0.2,
    maxDistance: 60,
  },
  {
    id: 'crystal',
    label: '主体',
    position: [0, 0.9, 7.2],
    target: [0, 0.05, 0],
    framing: 'none',
    minDistance: 0.2,
    maxDistance: 30,
  },
  {
    id: 'macro',
    label: '近景',
    position: [-0.55, 0.39, -0.65],
    target: [-0.55, 0.35, -1.15],
    framing: 'none',
    minDistance: 0.2,
    maxDistance: 20,
  },
];

export const FROSTBORN_SUBJECT_FRAME: SubjectFrame = {
  target: [0, 0.05, 0],
  halfWidth: 7.2,
  halfHeight: 4.6,
  padding: 1.04,
  maxDistanceScale: 1.8,
};
