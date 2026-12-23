import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';

/**
 * 《霜蝶 · 翅上的星图》v3.0「饲灯成星」配置（30s 八幕）。
 *
 * 双主色契约：墨蓝冷青为底，琥珀暖只出现在灯芯与火舌、暖流、旧暖线、被点亮星与火种；
 * `look` 默认开（雪夜炉火），关掉逐项回到视觉方向写实基线。
 * 换配色只换色槽，不换翅脉拓扑、粒子数量或叙事结构。
 */
export interface ButterflyPaletteSpec extends ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  backgroundStars: string;
  membrane: string;
  frost: string;
  vein: string;
  oldWarm: string;
  body: string;
  starCool: string;
  starWarm: string;
  starCore: string;
  lamp: string;
  branch: string;
  holder: string;
  glow: string;
}

export const BUTTERFLY_PALETTES: ButterflyPaletteSpec[] = [
  {
    id: 'frost-moon',
    name: '霜白月海',
    swatch: '#d8f2ff',
    secondarySwatch: '#ffd9a0',
    skyTop: '#070b16',
    skyMid: '#12254a',
    skyBottom: '#0a1020',
    horizonGlow: '#2b557e',
    backgroundStars: '#d8e6f4',
    membrane: '#cfe4ee',
    frost: '#eaf7ff',
    vein: '#8fa8b4',
    oldWarm: '#ffd9a0',
    body: '#435663',
    starCool: '#d8f2ff',
    starWarm: '#ffe9c4',
    starCore: '#fff5dc',
    lamp: '#ffb46b',
    branch: '#1a2026',
    holder: '#2b241d',
    glow: '#bfe6ff',
  },
  {
    id: 'verdigris-moon',
    name: '铜绿月灰',
    swatch: '#9fc7bc',
    secondarySwatch: '#ffd7a0',
    skyTop: '#050a0b',
    skyMid: '#0d2022',
    skyBottom: '#071012',
    horizonGlow: '#183f3d',
    backgroundStars: '#c6d8d2',
    membrane: '#bcd9d1',
    frost: '#e4f7f1',
    vein: '#7fa79d',
    oldWarm: '#ffd7a0',
    body: '#1d2c2a',
    starCool: '#cdeee5',
    starWarm: '#ffe7c0',
    starCore: '#fff3d8',
    lamp: '#ffb46b',
    branch: '#14201e',
    holder: '#25302c',
    glow: '#a7d9cd',
  },
  {
    id: 'candle-paper',
    name: '烛暖纸白',
    swatch: '#f0d9b4',
    secondarySwatch: '#d8f2ff',
    skyTop: '#09070a',
    skyMid: '#1c1720',
    skyBottom: '#0d0a0e',
    horizonGlow: '#4a3240',
    backgroundStars: '#e8dcd0',
    membrane: '#e3d6c3',
    frost: '#fff7e8',
    vein: '#a79483',
    oldWarm: '#ffcf98',
    body: '#332a28',
    starCool: '#e8f2ff',
    starWarm: '#ffe0ae',
    starCore: '#fff1d2',
    lamp: '#ff9f5a',
    branch: '#251d1a',
    holder: '#3a2c22',
    glow: '#f2d5a8',
  },
  {
    id: 'amethyst-daydream',
    name: '紫晶幻昼',
    swatch: '#c1a9f0',
    secondarySwatch: '#ffe9c4',
    skyTop: '#070512',
    skyMid: '#171033',
    skyBottom: '#0a0816',
    horizonGlow: '#352a6a',
    backgroundStars: '#d6cdf0',
    membrane: '#d6c9f0',
    frost: '#f3ebff',
    vein: '#9d8fc0',
    oldWarm: '#ffe9c4',
    body: '#292337',
    starCool: '#e3d9ff',
    starWarm: '#ffe7c4',
    starCore: '#fff1dc',
    lamp: '#ffb46b',
    branch: '#1a1626',
    holder: '#302840',
    glow: '#cbb8ff',
  },
];

export const BUTTERFLY_PARAMS: SceneParamSchema[] = [
  {
    type: 'toggle',
    key: 'look',
    label: '氛围调色',
    defaultValue: true,
  },
  {
    type: 'range',
    key: 'oldLineGlow',
    label: '旧暖线亮度',
    min: 0.3,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'starDensity',
    label: '星点密度',
    min: 0.4,
    max: 1.0,
    step: 0.02,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'mapSpin',
    label: '星图转速',
    min: 0.4,
    max: 1.8,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'frostGlow',
    label: '霜晶亮度',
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
    defaultValue: 0.35,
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
 * v3.0 镜头预设（4 个）：全部 framing:'none' 并显式给宽缩放范围，
 * 鼠标滚轮可自由推近拉远（0.55–1.2m 到 14–24m），切换预设不被导演偏移拽离主体。
 */
export const BUTTERFLY_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'frost-wings',
    label: '主镜 · 灯与霜蝶',
    position: [0.12, 1.78, 5.8],
    target: [0.14, 1.72, 0],
    framing: 'none',
    minDistance: 0.9,
    maxDistance: 24,
  },
  {
    id: 'vein-macro',
    label: '近景 · 扇翅饲灯',
    position: [1.15, 1.38, 2.6],
    target: [0.3, 1.16, 0.06],
    framing: 'none',
    minDistance: 0.55,
    maxDistance: 14,
  },
  {
    id: 'star-map-overlook',
    label: '仰拍 · 火升成星',
    position: [-0.9, 1.15, 4.6],
    target: [0.2, 2.05, 0],
    framing: 'none',
    minDistance: 1.2,
    maxDistance: 20,
  },
  {
    id: 'rim-silhouette',
    label: '侧逆光 · 霜翼轮廓',
    position: [-2.6, 1.45, 3.4],
    target: [0.05, 1.28, 0.04],
    framing: 'none',
    minDistance: 0.7,
    maxDistance: 16,
  },
];
