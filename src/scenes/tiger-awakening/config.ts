import type { CameraPreset, SceneParamSchema } from '../../types/scene';
import type { TigerPalette } from '../../subjects/fauna/tiger';

/**
 * 场景层的配色规格：继承物体的身份色（虎首自己声明的五个色素位），
 * 再补上展示层需要的色板。依赖方向是场景 → 物体，绝不反向。
 */
export interface TigerPaletteSpec extends TigerPalette {
  swatch: string;
  secondarySwatch: string;
}

export const TIGER_PALETTES: TigerPaletteSpec[] = [
  {
    // 默认配色：鎏金。暖金毛色 + 象牙白高光 + 深褐条纹，在冷蓝夜色里对比最强，
    // 也是"光之觉醒"最直接的仪式感来源。
    id: 'molten-gold',
    name: '鎏金圣辉',
    fur: '#e3a23c',
    furLight: '#fff1d2',
    stripe: '#3a1a07',
    beam: '#ffe3ad',
    eye: '#ffcf63',
    swatch: '#e3a23c',
    secondarySwatch: '#ffe3ad',
  },
  {
    id: 'ice-cyan-gold',
    name: '寒蓝鎏金',
    fur: '#5ab6e6',
    furLight: '#eef8ff',
    stripe: '#0a1f3c',
    beam: '#cfeaff',
    eye: '#ffd27a',
    swatch: '#5ab6e6',
    secondarySwatch: '#ffd27a',
  },
  {
    id: 'astral-violet',
    name: '星渊紫晶',
    fur: '#9a8cf9',
    furLight: '#f0eeff',
    stripe: '#1c1240',
    beam: '#c4b5fd',
    eye: '#7de3ff',
    swatch: '#8b8cf9',
    secondarySwatch: '#7de3ff',
  },
];

export const TIGER_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'beamLevel',
    label: '光束强度',
    min: 0,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'sculptureEnergy',
    label: '雕塑辉度',
    min: 0.4,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'pointSize',
    label: '粒子粒径',
    min: 1.2,
    max: 6.0,
    step: 0.1,
    defaultValue: 4.6,
  },
  {
    type: 'range',
    key: 'bloomStrength',
    label: '泛光强度',
    min: 0,
    max: 1.2,
    step: 0.04,
    defaultValue: 0.62,
  },
];

export const TIGER_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'frontal',
    label: '正面凝视',
    position: [0, 0.1, 9.2],
    target: [0, 0.05, 0.3],
    framing: 'contain',
  },
  {
    id: 'oblique',
    label: '侧颜浮雕',
    position: [4.8, 0.9, 7.6],
    target: [0, 0.05, 0.4],
    framing: 'contain',
  },
  {
    id: 'eye-detail',
    label: '双眸光核',
    position: [-1.15, 0.55, 4.4],
    target: [0, 0.32, 1.0],
    framing: 'none',
  },
];
