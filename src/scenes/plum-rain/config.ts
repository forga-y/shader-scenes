import type { PlumFlowerPalette } from '../../subjects/flora/plum';
import type { CameraPreset, ScenePalette, SceneParamSchema } from '../../types/scene';

/**
 * 《夜梅微雨 · 落花星雨》v2.0 配置（30s 八幕）。
 *
 * 一套配色 = 物体自身配色（`PlumFlowerPalette`：瓶釉 / 石 / 枝 / 花瓣 / 花蕊 / 星）
 * + 场景环境色（天幕 / 月色 / 云 / 雨 / 水 / 涟漪 / 雾 / 环境光）。
 * 切换配色时两者一起换；天幕与水面始终留在冷调夜色里做冷暖对峙。
 */
export interface PlumPaletteSpec extends ScenePalette, PlumFlowerPalette {
  skyTop: string;
  skyHorizon: string;
  moonGlow: string;
  moonCore: string;
  cloud: string;
  rain: string;
  waterDeep: string;
  waterFar: string;
  waterSky: string;
  ripple: string;
  mist: string;
  ambient: string;
  keyColor: string;
  rimColor: string;
}

export const PLUM_PALETTES: PlumPaletteSpec[] = [
  {
    id: 'nocturnal-plum',
    name: '藏青夜梅',
    swatch: '#ffd9a8',
    secondarySwatch: '#16233a',
    // 物体
    vase: '#cfd8d2',
    vaseRim: '#e8f1f4',
    stone: '#141a20',
    stoneRim: '#46586a',
    branch: '#17141a',
    branchRim: '#a9bccb',
    petalBody: '#f2e8e4',
    petalBlush: '#e8a9b8',
    petalClaw: '#9fb6bd',
    petalWarm: '#f4c6c4',
    stamen: '#f0cf86',
    anther: '#f7d98f',
    calyx: '#5b3a3f',
    star: '#ffd9a8',
    starCore: '#fff4e0',
    starBranch: '#e8dcc8',
    // 环境
    skyTop: '#070c16',
    skyHorizon: '#16233a',
    moonGlow: '#aebfd2',
    moonCore: '#dfe9f0',
    cloud: '#22324a',
    rain: '#b9c9d6',
    waterDeep: '#06101c',
    waterFar: '#142438',
    waterSky: '#16233a',
    ripple: '#dfe9f2',
    mist: '#5d7b98',
    ambient: '#1b2a3c',
    keyColor: '#c3d3e4',
    rimColor: '#8fa7bf',
  },
  {
    id: 'celadon-frost',
    name: '青瓷霜雪',
    swatch: '#d8f0e6',
    secondarySwatch: '#12282c',
    vase: '#cfe0d8',
    vaseRim: '#eaf6f2',
    stone: '#111a1c',
    stoneRim: '#45626a',
    branch: '#151a1c',
    branchRim: '#a4c4c6',
    petalBody: '#f4f7f4',
    petalBlush: '#cfe6e2',
    petalClaw: '#8fb7b2',
    petalWarm: '#e4f0ec',
    stamen: '#cfe3c8',
    anther: '#e6f2cf',
    calyx: '#3f5450',
    star: '#e6fff4',
    starCore: '#fbfffa',
    starBranch: '#d8f0e6',
    skyTop: '#061014',
    skyHorizon: '#12282c',
    moonGlow: '#b4d6d2',
    moonCore: '#e6f4f0',
    cloud: '#1e3a3c',
    rain: '#bcd6d4',
    waterDeep: '#051214',
    waterFar: '#122a2c',
    waterSky: '#132a2e',
    ripple: '#dff5f0',
    mist: '#5f8a88',
    ambient: '#162a2c',
    keyColor: '#c9e4de',
    rimColor: '#8fbfb8',
  },
  {
    id: 'cinnabar-ink',
    name: '朱砂墨韵',
    swatch: '#e8a29a',
    secondarySwatch: '#2a1a20',
    vase: '#d8cfc8',
    vaseRim: '#f4e6dc',
    stone: '#1a1414',
    stoneRim: '#6a4a48',
    branch: '#1a1212',
    branchRim: '#c9a09a',
    petalBody: '#f6e6e2',
    petalBlush: '#d96a72',
    petalClaw: '#b08a86',
    petalWarm: '#e8a29a',
    stamen: '#f0c98a',
    anther: '#f7dba0',
    calyx: '#5a2f2f',
    star: '#ffd2a8',
    starCore: '#fff0e0',
    starBranch: '#f0d8c4',
    skyTop: '#0d0a10',
    skyHorizon: '#2a1a20',
    moonGlow: '#d8b0a8',
    moonCore: '#f4ddd4',
    cloud: '#3a2428',
    rain: '#d4b8b4',
    waterDeep: '#120a0c',
    waterFar: '#2a181a',
    waterSky: '#2a1a1e',
    ripple: '#f4dcd6',
    mist: '#8a6068',
    ambient: '#2a1c20',
    keyColor: '#e8c8be',
    rimColor: '#bf8f88',
  },
  {
    id: 'moonwhite-silhouette',
    name: '月白素影',
    swatch: '#fff2dc',
    secondarySwatch: '#1c2532',
    vase: '#e4e8ea',
    vaseRim: '#f6f8fa',
    stone: '#161a1e',
    stoneRim: '#55606c',
    branch: '#16171a',
    branchRim: '#b8c2cc',
    petalBody: '#f6f4f2',
    petalBlush: '#e2d8dc',
    petalClaw: '#a8b4bc',
    petalWarm: '#f0e4e2',
    stamen: '#e6d6b0',
    anther: '#f2e2b8',
    calyx: '#4c4448',
    star: '#fff2dc',
    starCore: '#fffaf0',
    starBranch: '#e8e6e0',
    skyTop: '#0a0d14',
    skyHorizon: '#1c2532',
    moonGlow: '#c4ced8',
    moonCore: '#eef2f6',
    cloud: '#2c3646',
    rain: '#c6d0d8',
    waterDeep: '#0a1018',
    waterFar: '#1a2634',
    waterSky: '#1c2532',
    ripple: '#e8eef4',
    mist: '#70808f',
    ambient: '#1e2834',
    keyColor: '#d0d8e0',
    rimColor: '#9aa8b8',
  },
];

export const PLUM_PARAMS: SceneParamSchema[] = [
  {
    type: 'range',
    key: 'rainDensity',
    label: '夜雨密度',
    min: 0.2,
    max: 1.4,
    step: 0.05,
    defaultValue: 0.85,
  },
  {
    type: 'range',
    key: 'fallSpeed',
    label: '落花缓急',
    min: 0.6,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'rippleEnergy',
    label: '涟漪光感',
    min: 0.3,
    max: 1.6,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'starGlow',
    label: '星子亮度',
    min: 0.4,
    max: 1.8,
    step: 0.05,
    defaultValue: 1.0,
  },
  {
    type: 'range',
    key: 'waterClarity',
    label: '水镜清浊',
    min: 0.0,
    max: 1.0,
    step: 0.02,
    defaultValue: 0.72,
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

/** 默认机位：略高于瓶肩、微微俯视水面；瓶在右三，枝向左上横斜，前景留给倒影与星枝 */
export const PLUM_CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'poetic-full',
    label: '全幅雅集',
    position: [0.35, 1.55, 6.9],
    target: [-0.32, 1.05, 0.25],
  },
  {
    id: 'branch-macro',
    label: '疏影枝头',
    position: [-1.15, 2.05, 3.75],
    target: [-0.62, 1.62, 0.05],
    subjectFrame: {
      target: [-0.62, 1.62, 0.05],
      halfWidth: 1.25,
      halfHeight: 0.95,
      padding: 1.06,
      portrait: {
        target: [-0.62, 1.55, 0.05],
        halfWidth: 0.92,
        halfHeight: 1.3,
        padding: 1.06,
      },
    },
  },
  {
    id: 'mirror-stars',
    label: '镜水星枝',
    position: [0.18, 1.05, 5.2],
    target: [-0.32, 0.22, 0.55],
    subjectFrame: {
      target: [-0.32, 0.22, 0.55],
      halfWidth: 1.9,
      halfHeight: 1.15,
      padding: 1.06,
      portrait: {
        target: [-0.3, 0.3, 0.5],
        halfWidth: 1.55,
        halfHeight: 1.3,
        padding: 1.06,
      },
    },
  },
];
