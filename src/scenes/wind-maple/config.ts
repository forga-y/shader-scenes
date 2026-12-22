import type { CameraPreset, ScenePalette, SceneParamSchema, SubjectFrame } from '../../types/scene';
import type { MaplePalette } from '../../subjects/flora/maple';
import type { MeadowPalette } from '../../subjects/flora/meadow';
import type { AutumnSkyPalette } from '../../effects/atmosphere/autumnSky';

export interface WindMaplePaletteSpec {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch?: string;
  maple: MaplePalette;
  meadow: MeadowPalette;
  sky: AutumnSkyPalette;
  shafts: string;
  gradeShadow: string;
  gradeHighlight: string;
}

interface PaletteOverrides {
  bark?: string;
  plate?: string;
  crack?: string;
  leaves?: [string, string, string];
  leafTint?: string;
  leafTintAmount?: number;
  sun?: string;
  fog?: string;
  soil?: string;
  litter?: string;
  moss?: string;
  grassRoot?: string;
  grassTip?: string;
  stone?: string;
  zenith?: string;
  horizon?: string;
  forest?: string;
  haze?: string;
  shafts?: string;
  gradeShadow?: string;
  gradeHighlight?: string;
}

function palette(
  id: string,
  name: string,
  swatch: string,
  secondarySwatch: string,
  overrides: PaletteOverrides = {},
): WindMaplePaletteSpec {
  const sun = overrides.sun ?? '#ffd2a0';
  const fog = overrides.fog ?? '#a9b3b6';
  return {
    id,
    name,
    swatch,
    secondarySwatch,
    maple: {
      bark: overrides.bark ?? '#4d4038',
      plate: overrides.plate ?? '#6d5b4c',
      crack: overrides.crack ?? '#2a211b',
      leaves: overrides.leaves ?? ['#a85a44', '#8a4a3a', '#6f4034'],
      sun,
      fog,
      leafTint: overrides.leafTint,
      leafTintAmount: overrides.leafTintAmount,
    },
    meadow: {
      soil: overrides.soil ?? '#5a4a38',
      litter: overrides.litter ?? '#8a3d24',
      moss: overrides.moss ?? '#4d5a2c',
      grassRoot: overrides.grassRoot ?? '#5d6b34',
      grassTip: overrides.grassTip ?? '#c2a45c',
      stone: overrides.stone ?? '#8f8a80',
      sun,
      fog,
    },
    sky: {
      zenith: overrides.zenith ?? '#5f7a8f',
      horizon: overrides.horizon ?? '#b9b6a8',
      forest: overrides.forest ?? '#4f5740',
      sun,
      haze: overrides.haze ?? fog,
    },
    shafts: overrides.shafts ?? '#ffe0b0',
    gradeShadow: overrides.gradeShadow ?? '#1c2a33',
    gradeHighlight: overrides.gradeHighlight ?? '#f3e2c6',
  };
}

export const WIND_MAPLE_PALETTES: WindMaplePaletteSpec[] = [
  // 默认配色：逐项对齐参考 Gaussian-Splat-Lite `wind-maple` 的秋晨薄雾调
  palette('amber-dusk', '晚照枫林', '#a85a44', '#c98a52', {}),
  palette('frost-gold', '晨霜金枫', '#d9a04a', '#a9c3d0', {
    leafTint: '#e8b24a',
    leafTintAmount: 0.52,
    bark: '#4f463d',
    soil: '#5d5040',
    litter: '#9a6a2c',
    moss: '#56603a',
    grassRoot: '#6a6e3c',
    grassTip: '#d4b66a',
    stone: '#9a968c',
    zenith: '#6f8ba1',
    horizon: '#c9c6b6',
    forest: '#5a5e40',
    fog: '#b3c2c7',
    haze: '#b3c2c7',
    shafts: '#ffe9c2',
    gradeShadow: '#22303a',
    gradeHighlight: '#f6e8cf',
  }),
  palette('crimson-vesper', '绛霞暮色', '#8f3a3c', '#c97a58', {
    leafTint: '#a8323a',
    leafTintAmount: 0.46,
    bark: '#43363a',
    plate: '#654b50',
    crack: '#241b22',
    soil: '#4d3a3a',
    litter: '#8f3232',
    moss: '#4b5238',
    grassRoot: '#5a5a3c',
    grassTip: '#bd9560',
    stone: '#8a807e',
    zenith: '#56617f',
    horizon: '#b99f9a',
    forest: '#4a4650',
    haze: '#a9a6b5',
    fog: '#a9a6b5',
    sun: '#ffc39c',
    shafts: '#ffd0ae',
    gradeShadow: '#26243a',
    gradeHighlight: '#f5d9c0',
  }),
  palette('rain-washed', '灰碧雨后', '#8a6157', '#a89a80', {
    leafTint: '#9c6f5e',
    leafTintAmount: 0.4,
    bark: '#4a4741',
    plate: '#6a665b',
    soil: '#4b4c44',
    litter: '#7d4a3c',
    moss: '#4f5f4a',
    grassRoot: '#586a4c',
    grassTip: '#a8ad80',
    stone: '#8e938c',
    zenith: '#5e7278',
    horizon: '#b4bcb6',
    forest: '#485a50',
    haze: '#b4c5c5',
    fog: '#b4c5c5',
    sun: '#f3dfbb',
    shafts: '#f4e6cd',
    gradeShadow: '#1b2a2c',
    gradeHighlight: '#e6e7d8',
  }),
];

export const WIND_MAPLE_PARAMS: SceneParamSchema[] = [
  { type: 'range', key: 'wind', label: '风力', min: 0.2, max: 1.6, step: 0.01, defaultValue: 1.0 },
  { type: 'range', key: 'leafDensity', label: '落叶密度', min: 0.25, max: 1.4, step: 0.01, defaultValue: 1.0 },
  { type: 'range', key: 'sunAngle', label: '阳光角度', min: 15, max: 75, step: 0.5, defaultValue: 42.5, unit: '°' },
  { type: 'range', key: 'mist', label: '薄雾浓度', min: 0, max: 1, step: 0.01, defaultValue: 0.5 },
  { type: 'range', key: 'dust', label: '浮尘亮度', min: 0, max: 1.5, step: 0.01, defaultValue: 0.85 },
  { type: 'range', key: 'bloomStrength', label: '泛光强度', min: 0, max: 0.6, step: 0.01, defaultValue: 0.16 },
  { type: 'toggle', key: 'look', label: '氛围调色', defaultValue: true },
];

/** 参考默认机位：低机位仰看树冠（target [0.15,2.98,0]，距离约 13.2m，fov 38.6≈42） */
export const WIND_MAPLE_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'clearing',
    label: '林间全景',
    position: [-0.4, 1.32, 13.0],
    target: [0.15, 2.98, 0],
    framing: 'contain',
  },
  {
    id: 'meadow',
    label: '草间低机位',
    position: [-3.9, 0.95, 8.4],
    target: [0.2, 2.7, 0],
    framing: 'contain',
  },
  {
    id: 'canopy',
    label: '树冠侧望',
    position: [6.4, 3.9, 7.4],
    target: [0.6, 4.1, 0],
    framing: 'none',
  },
];

/** 取景框只包树冠与树干，草面在下方自然入画；竖屏保持四件高潮元素同框。 */
export const WIND_MAPLE_SUBJECT_FRAME: SubjectFrame = {
  target: [0.15, 3.05, 0],
  halfWidth: 5.3,
  halfHeight: 3.45,
  padding: 1.04,
  portrait: {
    // 竖屏按宽度退到 ~24m；取景中心抬高，让相机保持 ~1.5m 的视高，
    // 否则沿预设方向等比例退开会把相机压到贴地（0.3m），前景只剩稀疏草根。
    target: [0.15, 4.55, 0],
    halfWidth: 4.9,
    halfHeight: 5.2,
    padding: 1.06,
  },
};

export interface WindMapleRuntimeConfig {
  wind: number;
  leafDensity: number;
  sunAngle: number;
  mist: number;
  dust: number;
  bloomStrength: number;
  /** 氛围调色开关：true = cinematic（暮色胶片），false = natural（写实原样） */
  look: boolean;
}

export const DEFAULT_WIND_MAPLE_CONFIG: WindMapleRuntimeConfig = {
  wind: 1,
  leafDensity: 1,
  sunAngle: 42.5,
  mist: 0.5,
  dust: 0.85,
  bloomStrength: 0.16,
  look: true,
};

export function toWindMapleScenePalettes(palettes: WindMaplePaletteSpec[]): ScenePalette[] {
  return palettes.map((item) => ({
    id: item.id,
    name: item.name,
    swatch: item.swatch,
    secondarySwatch: item.secondarySwatch,
  }));
}
