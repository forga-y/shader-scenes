import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';
import type { LotusFlowerPalette } from '../../subjects/flora/lotus';

/**
 * 《淤泥与天光》场景配置：配色、实时参数、机位预设。
 *
 * 配色分两半：
 * - 花本身（花瓣/花托/雄蕊/暖芯）走 `LotusFlowerPalette`，交给莲花主体；
 * - 环境（水面/天幕/光束/雾/剪影）属于场景，只在这里定义。
 * 切换配色时两半一起换，但物体层永远不需要知道夜色是什么颜色。
 */
export interface SkylightPalette extends ScenePalette, LotusFlowerPalette {
  /** 水面深墨色 */
  waterDeep: string;
  /** 水面近处反光色 */
  waterShallow: string;
  /** 水面远处的天光倒影色（也是地平雾色） */
  waterSky: string;
  /** 天幕顶部墨蓝 */
  skyTop: string;
  /** 地平线雾蓝 */
  skyHorizon: string;
  /** 丁达尔光束外缘色 */
  beam: string;
  /** 丁达尔光束轴线芯色 */
  beamCore: string;
  /** 贴水低雾色 */
  mist: string;
  /** 白气环色 */
  ring: string;
  /** 水下焦散细丝色 */
  caustic: string;
  /** 浮尘色 */
  dust: string;
  /** 远景剪影墨色 */
  silhouetteInk: string;
  /** 远景剪影雾色 */
  silhouetteMist: string;
  /** 暖芯在水面的反光色 */
  coreWater: string;
  /** 水下：淤泥底色 */
  mudDeep: string;
  /** 水下：沉积垄受光面 */
  mudSilt: string;
  /** 水下：藕节赭石色 */
  rhizome: string;
  /** 水下：根须色 */
  root: string;
}

export const SKYLIGHT_PALETTES: SkylightPalette[] = [
  {
    id: 'ink-moon',
    name: '青黛·月白',
    swatch: '#b6cdc4',
    secondarySwatch: '#ffb05e',
    claw: '#97b5b8',
    body: '#e3ebe5',
    tip: '#d2e5e4',
    blush: '#e4b2bd',
    ink: '#587687',
    rim: '#b0d9e2',
    core: '#ffb466',
    coreLight: '#ffb66c',
    pod: '#607a6c',
    seed: '#26342e',
    filament: '#d6c8a4',
    anther: '#e3b05a',
    // 青黛破晓：暗部是有色相的深靛青 / 深松石，而不是死黑
    waterDeep: '#06141a',
    waterShallow: '#0e252d',
    waterSky: '#233d47',
    skyTop: '#0a1820',
    skyHorizon: '#2b444d',
    beam: '#c2dde2',
    beamCore: '#f0f7f7',
    mist: '#a0bcc2',
    ring: '#e2eef0',
    caustic: '#a8d8dc',
    dust: '#d6e8ea',
    silhouetteInk: '#04101a',
    silhouetteMist: '#1f3640',
    coreWater: '#ffb66c',
    // 水下淤泥世界：墨褐的泥、赭石的藕、几乎融进泥里的根；暖光沿用 coreWater
    mudDeep: '#0a0f10',
    mudSilt: '#34302a',
    rhizome: '#c2925f',
    root: '#7d6449',
  },
  {
    id: 'frost-blue',
    name: '苍蓝·霜白',
    swatch: '#b3c4d8',
    secondarySwatch: '#ffc070',
    claw: '#8fa9c6',
    body: '#e0e9f4',
    tip: '#c9dcf2',
    blush: '#e8c1cd',
    ink: '#536a86',
    rim: '#a8d0f2',
    core: '#ffc070',
    coreLight: '#ffc27a',
    pod: '#647586',
    seed: '#1f2c38',
    filament: '#d4ccb4',
    anther: '#e6b866',
    waterDeep: '#05121b',
    waterShallow: '#0c202f',
    waterSky: '#20374a',
    skyTop: '#081522',
    skyHorizon: '#283f54',
    beam: '#c2d9f0',
    beamCore: '#f2f7fd',
    mist: '#a4bad0',
    ring: '#e2ebf4',
    caustic: '#afd0ee',
    dust: '#dbe7f5',
    silhouetteInk: '#030d1a',
    silhouetteMist: '#1c3244',
    coreWater: '#ffc27a',
    mudDeep: '#080f16',
    mudSilt: '#2e2f31',
    rhizome: '#b98d6b',
    root: '#75675a',
  },
  {
    id: 'ash-dusk',
    name: '残照·灰金',
    swatch: '#c6c4ae',
    secondarySwatch: '#ffb85f',
    claw: '#b0ac95',
    body: '#e9e4d6',
    tip: '#ded6c0',
    blush: '#e6b49e',
    ink: '#6b6654',
    rim: '#d6dfd8',
    core: '#ffb85f',
    coreLight: '#ffbb66',
    pod: '#74725f',
    seed: '#2c2f26',
    filament: '#d8cba6',
    anther: '#e8b45c',
    waterDeep: '#081210',
    waterShallow: '#16241e',
    waterSky: '#2c3a31',
    skyTop: '#0e1411',
    skyHorizon: '#363d33',
    beam: '#ded9c4',
    beamCore: '#f7f2e2',
    mist: '#b4b7a2',
    ring: '#efeade',
    caustic: '#e0d9bb',
    dust: '#efe9d4',
    silhouetteInk: '#050b09',
    silhouetteMist: '#243128',
    coreWater: '#ffbb66',
    mudDeep: '#0b100d',
    mudSilt: '#3a3423',
    rhizome: '#c79b60',
    root: '#82704d',
  },
  {
    id: 'rose-lotus',
    name: '绯莲·粉霞',
    swatch: '#d99cae',
    secondarySwatch: '#ffc08a',
    // 现实里的莲（Nelumbo nucifera）本就有粉红品种：瓣根白、瓣尖绯，
    // 所以这一套只改花瓣色素与来光色温，天幕/水面仍留在青黛夜色里做冷暖对峙。
    claw: '#cfa2ac',
    body: '#eec4cc',
    tip: '#f2d6db',
    blush: '#d97e98',
    ink: '#9a6f7c',
    rim: '#f0c8d2',
    core: '#ffc08a',
    coreLight: '#ffc294',
    pod: '#7c8167',
    seed: '#2d3028',
    filament: '#e9d9bd',
    anther: '#e9b96e',
    waterDeep: '#0a151b',
    waterShallow: '#152630',
    waterSky: '#2c3e48',
    skyTop: '#0c1821',
    skyHorizon: '#2d3d46',
    beam: '#e8d4d6',
    beamCore: '#fff2f0',
    mist: '#c3b2b6',
    ring: '#f0dfe2',
    caustic: '#d4b0bb',
    dust: '#efdcdf',
    silhouetteInk: '#0a0f18',
    silhouetteMist: '#2a2c35',
    coreWater: '#ffc294',
    mudDeep: '#0d1218',
    mudSilt: '#362d2e',
    rhizome: '#c59474',
    root: '#83695b',
  },
];

export const SKYLIGHT_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'bloomOpen',
    label: '半开度',
    min: 0.25,
    max: 0.95,
    step: 0.01,
    defaultValue: 0.62,
  },
  {
    type: 'range',
    key: 'beamIntensity',
    label: '天光强度',
    min: 0.2,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'coreGlow',
    label: '莲心暖度',
    min: 0.2,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'mistDensity',
    label: '低雾浓度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.85,
  },
  {
    type: 'range',
    key: 'rippleStrength',
    label: '涟漪强度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.55,
  },
];

/**
 * 机位预设。三个预设都使用 `framing: 'none'`：
 * 本作的构图是「下 55% 水面 / 上 45% 天幕」的固定切分，主体偏右三分线、
 * 左侧留给天光与留白——自动 contain 会把注视点拉回花心、破坏留白，
 * 所以基准机位就是导演校核过的构图，运镜在其上叠加。
 */
export const SKYLIGHT_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'water-skim',
    label: '贴水低机位',
    position: [-0.7, 0.5, 6.0],
    target: [-0.7, 0.26, 0],
    framing: 'none',
  },
  {
    id: 'side-backlight',
    label: '侧逆微距',
    position: [3.0, 0.92, 3.9],
    target: [0.0, 0.74, 0],
    framing: 'none',
  },
  {
    id: 'top-macro',
    label: '俯瞰微距',
    position: [0.3, 3.95, 2.75],
    target: [0, 0.72, 0],
    framing: 'none',
  },
];

export interface SkylightRuntimeConfig {
  bloomOpen: number;
  beamIntensity: number;
  coreGlow: number;
  mistDensity: number;
  rippleStrength: number;
  bloomStrength: number;
}

export const DEFAULT_SKYLIGHT_CONFIG: SkylightRuntimeConfig = {
  bloomOpen: 0.62,
  beamIntensity: 1.0,
  coreGlow: 1.0,
  mistDensity: 0.85,
  rippleStrength: 1.0,
  bloomStrength: 0.55,
};

/**
 * 天光轴线（场景内唯一事实来源）：
 * - `target`：光束轴线经过花体处的参考点；
 * - `towardSource`：表面 → 光源方向（左后上方，与竖直方向约成 32°）；
 * - `angleDeg`：仅作注释用，与 `towardSource` 一致。
 * 丁达尔薄纱、尘埃受光、花瓣着色器与天幕裂隙都从这里取值，不允许各自写死方向。
 */
export const SKYLIGHT_BEAM = {
  target: [0.05, 0.55, 0.0] as [number, number, number],
  towardSource: [-0.53, 0.848, -0.14] as [number, number, number],
  angleDeg: 32,
  /** 光束在花体处的横向半宽（世界单位） */
  halfWidth: 0.95,
} as const;

export const SKYLIGHT_TIMELINE = {
  duration: 30,
  /** 主涟漪（花脚）与两次露珠落水的出生进度 */
  ripples: {
    main: 0.4,
    dewA: 0.447,
    dewB: 0.722,
    closing: 0.78,
  },
  dew: {
    right: { condenseStart: 0.267, detachAt: 0.427, impactAt: 0.447, radius: 0.055 },
    left: { condenseStart: 0.533, detachAt: 0.707, impactAt: 0.722, radius: 0.05 },
  },
} as const;
