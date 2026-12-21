import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';

export interface TreePaletteSpec extends ScenePalette {
  /** 能量丝核心色；不是树皮，只是光路的基色 */
  veinColor: number;
  /** 根系色：比主干更冷更暗，读成"埋在地下的那部分" */
  rootColor: number;
  /** 边缘光与能量脉冲色 —— 整棵树"活着"的部分 */
  glowColor: number;
  /** 光叶主色 */
  leafColorA: number;
  /** 光叶点缀色（少量，制造层次） */
  leafColorB: number;
  /** 背景色 */
  bgColor: number;
  /** 雾色：与背景同族但略亮，远枝才融得进去 */
  fogColor: number;
  /**
   * 夜的颜色：月光 / 天幕地平辉光 / 远岸雾 / 远水碎光。
   * **不跟主体配色走**——它是"夜"，在所有配色里都必须保持冷色，
   * 否则秋枫配色会整幅同色相（铜枝 + 金叶 + 金灯 + 金色夜空）。
   */
  nightColor: number;
}

export const TREE_PALETTES: TreePaletteSpec[] = [
  {
    // 默认配色：冷青能量 + 暖金火花。
    // 脉络用青蓝（不是草绿），冠层体积是青蓝光雾，光叶是暖金与银白——
    // 冷暖对比让"骨架/光雾/火花"三层一眼分得开，而不是一团棕黄。
    id: 'petrol-amber',
    name: '青碧琥珀',
    swatch: '#ffc66b',
    secondarySwatch: '#3fc8e0',
    veinColor: 0x2f93b3,
    rootColor: 0x0c3542,
    glowColor: 0x3fc8e0,
    leafColorA: 0xffb23a,
    leafColorB: 0xf4fbff,
    bgColor: 0x03080b,
    fogColor: 0x06161c,
    nightColor: 0x7fb8cc,
  },
  {
    id: 'indigo-starlight',
    name: '星夜靛蓝',
    swatch: '#6366f1',
    secondarySwatch: '#67e8f9',
    veinColor: 0x5b6bd6,
    rootColor: 0x1a2450,
    glowColor: 0x67c8f5,
    leafColorA: 0x8adcfb,
    leafColorB: 0xe0e7ff,
    bgColor: 0x04060f,
    fogColor: 0x0a1024,
    nightColor: 0x8ea2e6,
  },
  {
    id: 'autumn-lantern',
    name: '秋枫金脉',
    swatch: '#f59e0b',
    secondarySwatch: '#fb7185',
    veinColor: 0xb4622a,
    rootColor: 0x3a1c14,
    glowColor: 0xfbbf24,
    leafColorA: 0xffb347,
    leafColorB: 0xfff3c4,
    bgColor: 0x0a0604,
    fogColor: 0x1a0f08,
    // 秋枫配色里主体全是暖色：夜必须自己保持冷色，否则整幅同色相
    nightColor: 0x86a9c4,
  },
];

export const TREE_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'motionAmplitude',
    label: '光流速率',
    min: 0,
    max: 2.0,
    step: 0.05,
    defaultValue: 0.72,
  },
  {
    type: 'range',
    key: 'lightEnergy',
    label: '冠层辉度',
    min: 0.3,
    max: 1.8,
    step: 0.05,
    defaultValue: 1.06,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.5,
    step: 0.05,
    defaultValue: 0.86,
  },
];

export const TREE_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'full-tree',
    label: '全树远景',
    position: [0, 3.0, 10.2],
    target: [0, 3.0, 0],
  },
  {
    id: 'crown-canopy',
    label: '冠层光点',
    position: [2.4, 5.0, 7.2],
    target: [0, 4.9, 0],
  },
  {
    id: 'root-network',
    label: '根系脉络',
    position: [-2.4, 0.35, 6.2],
    target: [0, -0.45, 0],
  },
];
