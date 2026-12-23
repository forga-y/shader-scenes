import type {
  CameraPreset,
  ScenePalette,
  SceneParamSchema,
  SubjectFrame,
} from '../../types/scene';
import { DEFAULT_CHRYSALIS_PALETTE, type ChrysalisPalette } from '../../subjects/fauna/chrysalis/palette';

/**
 * 《化蛹 · 化不开的那一粒》配色、参数与机位配置。
 * 四套配色只换色槽，不换结构：壳 / 虫影 / 光尘 / 翅 / 眼斑 / 叶背各占一组槽位。
 */
export interface ChrysalisPaletteSpec {
  id: string;
  name: string;
  swatch: string;
  secondarySwatch: string;
  palette: ChrysalisPalette;
}

function variant(overrides: Partial<ChrysalisPalette> & { dome?: ChrysalisPalette['dome'] }): ChrysalisPalette {
  return { ...DEFAULT_CHRYSALIS_PALETTE, ...overrides };
}

export const CHRYSALIS_PALETTES: ChrysalisPaletteSpec[] = [
  {
    id: 'amber-leaf',
    name: '琥珀叶背',
    swatch: '#c97a2e',
    secondarySwatch: '#16302a',
    palette: variant({}),
  },
  {
    id: 'moon-paper',
    name: '月白纸茧',
    swatch: '#e8dcc6',
    secondarySwatch: '#1c2a24',
    palette: variant({
      shell: '#e8dcc6',
      shellRim: '#fff6e4',
      shellDark: '#8a7a5e',
      shellInner: '#b09a78',
      grub: '#3a3228',
      grubEdge: '#ffe6bc',
      primordia: '#9fd6e4',
      speckCore: '#a4662c',
      speckRim: '#ffe2b0',
      dustVein: '#e6f2f6',
      dustScale: '#fff6e2',
      dustBody: '#ffe0a8',
      seam: '#fffaf0',
      interior: '#ffd9a0',
      membrane: '#f4f0e4',
      membraneShade: '#d8d0bc',
      vein: '#7a6a54',
      body: '#4a3c2c',
      leafDeep: '#141c19',
      leafMid: '#2a3e36',
      leafVein: '#5c7a68',
      leafEdge: '#35493e',
      leafWarm: '#fff4e0',
      silk: '#f0e8d6',
      egg: '#e2d8c2',
      background: '#0d1311',
      dome: { top: '#0a1010', mid: '#17211d', bottom: '#0b1210', glow: '#4a6258' },
      fog: '#182422',
      gradeShadow: '#16201e',
      gradeHighlight: '#fff2d8',
    }),
  },
  {
    id: 'verdigris',
    name: '铜绿苔影',
    swatch: '#6f8f6a',
    secondarySwatch: '#142a1c',
    palette: variant({
      shell: '#6f8f6a',
      shellRim: '#cfe0b0',
      shellDark: '#2f3f2a',
      shellInner: '#4a5f40',
      grub: '#141a12',
      grubEdge: '#e0d79a',
      speckCore: '#7a5a22',
      speckRim: '#f0d78a',
      dustVein: '#d8ecf2',
      dustScale: '#eef4d8',
      dustBody: '#d8e0a0',
      seam: '#f4f4d8',
      interior: '#c8d878',
      membrane: '#e8e6cc',
      membraneShade: '#c2bf9e',
      vein: '#5a5a40',
      eyespotPupil: '#e8b04a',
      eyespotIris: '#d8c060',
      eyespotRing: '#2a3020',
      eyespotCream: '#f4f2d8',
      body: '#2e3020',
      leafDeep: '#0e1f15',
      leafMid: '#1c3c28',
      leafVein: '#48764e',
      leafEdge: '#264f36',
      leafWarm: '#f4f2c8',
      silk: '#dfe0c8',
      egg: '#d0ccb0',
      background: '#08130d',
      dome: { top: '#07110b', mid: '#12261a', bottom: '#09150e', glow: '#3a6644' },
      fog: '#0e1e14',
      gradeShadow: '#10241a',
      gradeHighlight: '#eef0c8',
    }),
  },
  {
    id: 'amethyst',
    name: '紫晶幻昼',
    swatch: '#9a6ab0',
    secondarySwatch: '#1a1a32',
    palette: variant({
      shell: '#9a6ab0',
      shellRim: '#e6c8ff',
      shellDark: '#3a2448',
      shellInner: '#5e3a74',
      grub: '#181020',
      grubEdge: '#e0c0ff',
      primordia: '#9ccbe8',
      speckCore: '#7a3a6a',
      speckRim: '#ffc8f0',
      dustVein: '#d8e6ff',
      dustScale: '#f4e0ff',
      dustBody: '#d0a8ff',
      seam: '#fff0ff',
      interior: '#c88aff',
      membrane: '#efe8f4',
      membraneShade: '#c8bcd8',
      vein: '#5a4a66',
      eyespotPupil: '#ff9ad0',
      eyespotIris: '#ffc8e8',
      eyespotRing: '#2a1a36',
      eyespotCream: '#fff0fa',
      body: '#2c2036',
      leafDeep: '#12122a',
      leafMid: '#26264a',
      leafVein: '#52528e',
      leafEdge: '#34346a',
      leafWarm: '#f2e6ff',
      silk: '#e0dcf0',
      egg: '#d8d0e4',
      background: '#0c0b1a',
      dome: { top: '#0a0818', mid: '#1a1634', bottom: '#0d0a1c', glow: '#4a4288' },
      fog: '#141228',
      gradeShadow: '#1a1638',
      gradeHighlight: '#f0e0ff',
    }),
  },
];

export const CHRYSALIS_SCENE_PALETTES: ScenePalette[] = CHRYSALIS_PALETTES.map((item) => ({
  id: item.id,
  name: item.name,
  swatch: item.swatch,
  secondarySwatch: item.secondarySwatch,
}));

export const CHRYSALIS_PARAMS: SceneParamSchema[] = [
  { type: 'range', key: 'dissolve', label: '溶解速度', min: 0.7, max: 1.4, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'dust', label: '光尘密度', min: 0.3, max: 1, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'shell', label: '壳透光度', min: 0.6, max: 1.3, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'speck', label: '旧斑亮度', min: 0.4, max: 2, step: 0.05, defaultValue: 1 },
  { type: 'range', key: 'bloom', label: '泛光强度', min: 0, max: 2, step: 0.05, defaultValue: 1 },
  { type: 'toggle', key: 'look', label: '氛围调色', defaultValue: true },
];

export interface ChrysalisRuntimeConfig {
  dissolve: number;
  dust: number;
  shell: number;
  speck: number;
  bloom: number;
  look: boolean;
}

export const DEFAULT_CHRYSALIS_CONFIG: ChrysalisRuntimeConfig = {
  dissolve: 1,
  dust: 1,
  shell: 1,
  speck: 1,
  bloom: 1,
  look: true,
};

/**
 * 机位预设（均 framing: 'none'）：导演运镜以 `pupa` 为基准叠加相对偏移。
 * minDistance 允许壳内微距推到 0.4，maxDistance 允许退到 9 看全景与起飞。
 */
export const CHRYSALIS_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'pupa',
    label: '悬蛹微距',
    position: [0.16, 1.5, 3.15],
    target: [0.0, 1.47, 0.0],
    framing: 'none',
    minDistance: 0.5,
    maxDistance: 9,
  },
  {
    id: 'wing',
    label: '壳内翅面',
    position: [0.24, 1.4, 1.45],
    target: [0.08, 1.38, 0.04],
    framing: 'none',
    minDistance: 0.35,
    maxDistance: 6,
  },
  {
    id: 'emerge',
    label: '羽化侧位',
    position: [1.5, 1.66, 2.1],
    target: [0.05, 1.58, 0.05],
    framing: 'none',
    minDistance: 0.5,
    maxDistance: 8,
  },
];

export const CHRYSALIS_SUBJECT_FRAME: SubjectFrame = {
  target: [0.02, 1.5, 0.0],
  halfWidth: 0.95,
  halfHeight: 1.15,
  padding: 1.06,
  maxDistanceScale: 1.6,
  portrait: {
    target: [0.0, 1.6, 0.0],
    halfWidth: 0.8,
    halfHeight: 1.35,
    padding: 1.06,
  },
};
