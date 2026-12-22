import type { CameraPreset, OrbitFrame, ScenePalette, SceneParamSchema, SubjectFrame } from '../../types/scene';
import type { CoastMeadowPalette } from '../../subjects/flora/coastMeadow';
import type { StormSkyPalette } from '../../effects/atmosphere/stormSky';
import type { CoastSeaPalette } from '../../effects/atmosphere/coastSea';

export interface CloudRiftPaletteSpec {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch: string;
  sky: StormSkyPalette;
  sea: CoastSeaPalette;
  meadow: CoastMeadowPalette;
  mist: string;
  beam: string;
  hemiSky: string;
  hemiGround: string;
  fill: string;
  gradeShadow: string;
  gradeHighlight: string;
}

interface PaletteOverrides {
  zenith?: string;
  horizon?: string;
  cloudHigh?: string;
  cloudMid?: string;
  cloudLow?: string;
  haze?: string;
  warm?: string;
  deep?: string;
  shallow?: string;
  skyReflect?: string;
  glint?: string;
  grassRoot?: string;
  grassTip?: string;
  grassDry?: string;
  soil?: string;
  sand?: string;
  wetSand?: string;
  ambient?: string;
  mist?: string;
  beam?: string;
  hemiSky?: string;
  hemiGround?: string;
  fill?: string;
  gradeShadow?: string;
  gradeHighlight?: string;
}

function palette(
  id: string,
  name: string,
  swatch: string,
  secondarySwatch: string,
  overrides: PaletteOverrides = {},
): CloudRiftPaletteSpec {
  const haze = overrides.haze ?? '#a9b6bd';
  const warm = overrides.warm ?? '#f2c98a';
  const horizon = overrides.horizon ?? '#5a6a78';
  return {
    id,
    name,
    swatch,
    secondarySwatch,
    sky: {
      zenith: overrides.zenith ?? '#2f3c49',
      horizon,
      cloudHigh: overrides.cloudHigh ?? '#687684',
      cloudMid: overrides.cloudMid ?? '#4a5664',
      cloudLow: overrides.cloudLow ?? '#323c47',
      haze,
      warm,
    },
    sea: {
      deep: overrides.deep ?? '#2c3d4a',
      shallow: overrides.shallow ?? '#46586a',
      skyReflect: overrides.skyReflect ?? horizon,
      glint: overrides.glint ?? warm,
      haze,
      wetSand: overrides.wetSand ?? '#2f2e29',
    },
    meadow: {
      grassRoot: overrides.grassRoot ?? '#2f3c33',
      grassTip: overrides.grassTip ?? '#6f7554',
      grassDry: overrides.grassDry ?? '#8c825e',
      soil: overrides.soil ?? '#343a30',
      sand: overrides.sand ?? '#57534a',
      wetSand: overrides.wetSand ?? '#2f2e29',
      ambient: overrides.ambient ?? '#cfd9e2',
      sun: warm,
      fog: haze,
    },
    mist: overrides.mist ?? haze,
    beam: overrides.beam ?? warm,
    hemiSky: overrides.hemiSky ?? '#8fa2b2',
    hemiGround: overrides.hemiGround ?? '#2c333a',
    fill: overrides.fill ?? '#9fb2c2',
    gradeShadow: overrides.gradeShadow ?? '#141c24',
    gradeHighlight: overrides.gradeHighlight ?? '#e8e2d4',
  };
}

export const CLOUD_RIFT_PALETTES: CloudRiftPaletteSpec[] = [
  // 默认：风暴前，湿冷灰蓝，暖金只在云隙出现后进入
  palette('storm-front', '风暴前', '#2e3a46', '#f2c98a', {}),
  palette('after-rain', '雨后初晴', '#3f5466', '#ffe0a8', {
    zenith: '#3f5466',
    horizon: '#7f95a4',
    cloudHigh: '#66757f',
    cloudMid: '#505e69',
    cloudLow: '#3b4651',
    haze: '#c3d0d6',
    warm: '#ffe0a8',
    deep: '#2f4658',
    shallow: '#587086',
    grassRoot: '#3c5240',
    grassTip: '#89926a',
    grassDry: '#ada374',
    soil: '#474b40',
    sand: '#6f6858',
    wetSand: '#3f3b33',
    ambient: '#e2eaee',
    hemiSky: '#a8bcc9',
    hemiGround: '#343c40',
    fill: '#b4c6d2',
    gradeShadow: '#18242e',
    gradeHighlight: '#f2ead8',
  }),
  palette('dusk-siege', '暮色压境', '#272c40', '#e8b56a', {
    zenith: '#272c40',
    horizon: '#4b4f68',
    cloudHigh: '#474760',
    cloudMid: '#393a52',
    cloudLow: '#2a2b3f',
    haze: '#9a9bb2',
    warm: '#e8b56a',
    deep: '#252c40',
    shallow: '#3c465f',
    grassRoot: '#2c3036',
    grassTip: '#66635a',
    grassDry: '#837257',
    soil: '#35343a',
    sand: '#4f4a44',
    wetSand: '#2c2a2c',
    ambient: '#c8cadc',
    hemiSky: '#8a8ba8',
    hemiGround: '#262735',
    fill: '#9b9cc0',
    gradeShadow: '#151423',
    gradeHighlight: '#e8d8c0',
  }),
  palette('snow-coming', '薄雪将至', '#3a4249', '#e6d2b0', {
    zenith: '#3a4249',
    horizon: '#77828a',
    cloudHigh: '#646d74',
    cloudMid: '#525a61',
    cloudLow: '#3f464c',
    haze: '#c8d0d4',
    warm: '#e6d2b0',
    deep: '#36414a',
    shallow: '#5a6a74',
    grassRoot: '#434943',
    grassTip: '#83877a',
    grassDry: '#9c9a8c',
    soil: '#4a4c46',
    sand: '#7a786e',
    wetSand: '#484842',
    ambient: '#dde2e4',
    hemiSky: '#b2bcc2',
    hemiGround: '#383c3c',
    fill: '#b8c2c6',
    gradeShadow: '#1b2226',
    gradeHighlight: '#eceee8',
  }),
];

export const CLOUD_RIFT_PARAMS: SceneParamSchema[] = [
  { type: 'range', key: 'wind', label: '风力', min: 0.3, max: 1.5, step: 0.01, defaultValue: 1.0 },
  { type: 'range', key: 'light', label: '光强', min: 0.3, max: 1.6, step: 0.01, defaultValue: 1.0 },
  { type: 'range', key: 'mist', label: '雾浓度', min: 0, max: 1, step: 0.01, defaultValue: 0.55 },
  { type: 'range', key: 'wave', label: '浪高', min: 0.2, max: 1.6, step: 0.01, defaultValue: 1.0 },
  { type: 'range', key: 'bloom', label: '泛光强度', min: 0, max: 0.5, step: 0.01, defaultValue: 0.22 },
  { type: 'toggle', key: 'look', label: '氛围调色', defaultValue: true },
];

/** 默认机位：低机位（视高约 1.3m）望向远海，地平线在画面上部 */
export const CLOUD_RIFT_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'coast',
    label: '草甸全景',
    position: [0, 1.3, 14],
    target: [0, 2.6, -10],
    framing: 'contain',
  },
  {
    id: 'low',
    label: '低机位前景',
    position: [-1.8, 0.85, 9.5],
    target: [0.3, 2.2, -8],
    framing: 'contain',
  },
  {
    id: 'seaward',
    label: '远海侧望',
    position: [5.5, 1.6, 11.5],
    target: [0.8, 2.8, -14],
    framing: 'contain',
  },
];

/**
 * 手动环绕：旋转中心取孤岛的几何中心（自然岸线摆动后包围盒 x∈[-59,59]、z∈[-29,36]，
 * 质心 (0, 4.4)，岛面最高约 1.83m）。导演构图的注视点 [0,2.6,-10] 在岛前缘草甸上，
 * 离岛心 15m——若绕它旋转，整座岛会像被甩在一边公转，拉远时滑出画面。
 * - 旋转中心 y=0.5：接近岛面中高，默认 1.3m 视高的机位相对它仰角约 +3.9°，
 *   高于下限，首次接管不会被抬升、也不会被压低；
 * - 俯仰下限 3°：镜头始终高于沙丘与草尖（半径 12m 处地形最高 1.44m，机位 ≥2.1m）；
 * - 俯仰上限 46°：草叶是竖直薄片，接近正顶视会侧对镜头、整座岛读成一块光板；
 * - 俯仰上下限**恒定**：滚轮沿当前视线推拉，保持观察角度；不随距离抬成俯瞰，
 *   需要鸟瞰由用户主动向上拖，而不是缩放自动切换。
 */
export const CLOUD_RIFT_ORBIT: OrbitFrame = {
  target: [0, 0.5, 4.5],
  minElevation: 3,
  maxElevation: 46,
};

/** 横屏取景框刚好不超过默认机位距离（24m），竖屏抬高注视点保持 ~1.6m 视高 */
export const CLOUD_RIFT_SUBJECT_FRAME: SubjectFrame = {
  target: [0, 2.6, -10],
  halfWidth: 11.5,
  halfHeight: 6.2,
  padding: 1.05,
  // 孤岛宽约 107m：基准机位 24m，允许拉到 3.5× ≈ 84m 俯瞰全岛（16:9 下岛宽约占画面 98%）；
  // 再远会超过相机 far=400（天幕球半径 290），被裁出灰盘。
  maxDistanceScale: 3.5,
  orbit: CLOUD_RIFT_ORBIT,
  portrait: {
    target: [0, 3.0, -10],
    halfWidth: 5.4,
    halfHeight: 7.4,
    padding: 1.05,
    maxDistanceScale: 3.5,
  },
};

export interface CloudRiftRuntimeConfig {
  wind: number;
  light: number;
  mist: number;
  wave: number;
  bloom: number;
  /** 氛围调色开关：true = cinematic（深暗部 + 单主色 + 强后期），false = natural（写实风光） */
  look: boolean;
}

export const DEFAULT_CLOUD_RIFT_CONFIG: CloudRiftRuntimeConfig = {
  wind: 1,
  light: 1,
  mist: 0.55,
  wave: 1,
  bloom: 0.22,
  look: true,
};

export function toCloudRiftScenePalettes(palettes: CloudRiftPaletteSpec[]): ScenePalette[] {
  return palettes.map((item) => ({
    id: item.id,
    name: item.name,
    swatch: item.swatch,
    secondarySwatch: item.secondarySwatch,
  }));
}
