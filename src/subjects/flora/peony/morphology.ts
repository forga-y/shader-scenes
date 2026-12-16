import type {
  FlowerMorphology,
  PetalProfile,
} from '../../../sources/procedural/botanical';
import { createLeafProfile, createPetalProfile } from '../../../sources/procedural/botanical';

/**
 * 牡丹形态定义（Morphology Spec）
 *
 * 这里只有数据：花由哪些轮层、每轮多大、花瓣长什么样、茎叶怎么接。
 * 装配逻辑全部在通用的 `buildFlower` 里，牡丹不再拥有自己的 Builder。
 * 新增花型（玫瑰、莲、山茶）只需要再写一份 FlowerMorphology。
 */

/** 运行时盛开度上限；与 PEONY_PARAMS 的 slider max 共用同一常量 */
export const PEONY_OPENNESS_MAX = 1.2;

/**
 * 牡丹花瓣的曲面参数。
 *
 * 与上一版的差别集中在轮廓：真实牡丹花瓣是**宽圆倒卵形**，
 * 最宽处在上三分之一，顶缘是一段宽弧带 1–2 个柔和缺刻。
 * 之前那种“顶缘收窄 + 高频起伏”的组合会读成锯齿纸片。
 */
const PEONY_PETAL_BASE: Partial<PetalProfile> = {
  clawWidth: 0.16,
  bellyPosition: 0.7,
  bellySharpness: 0.68,
  apexTaper: 0.12,
  shoulder: 0.2,
  shoulderPower: 2.8,
  notchCount: 2,
  notchDepth: 0.045,
  marginWave: 0.016,
  marginWaveFreq: 1.2,
  asymmetry: 0.04,
  cupBias: 0.3,
  twist: 0.04,
};

const peonyPetal = (overrides: Partial<PetalProfile>): PetalProfile =>
  createPetalProfile({ ...PEONY_PETAL_BASE, ...overrides });

export const PEONY_MORPHOLOGY: FlowerMorphology = {
  id: 'peony',

  whorls: [
    {
      // 内轮：紧抱花蕊的小瓣，几乎直立
      count: 7,
      radius: 0.34,
      baseY: 0.16,
      profile: peonyPetal({
        width: 0.82,
        length: 0.98,
        cupDepth: 0.3,
        edgeCurl: 0.24,
        tipRecurve: -0.07,
        ruffleAmp: 0.02,
        ruffleFreq: 1.3,
      }),
      baseTilt: 0.1,
      openTiltBoost: 0.14,
      openDelay: 0.2,
      hasDew: false,
    },
    {
      count: 9,
      radius: 0.42,
      baseY: 0.12,
      profile: peonyPetal({
        width: 1.04,
        length: 1.18,
        cupDepth: 0.32,
        edgeCurl: 0.22,
        tipRecurve: -0.03,
        ruffleAmp: 0.024,
        ruffleFreq: 1.4,
      }),
      baseTilt: 0.22,
      openTiltBoost: 0.2,
      openDelay: 0.15,
      hasDew: true,
    },
    {
      count: 11,
      radius: 0.5,
      baseY: 0.07,
      profile: peonyPetal({
        width: 1.28,
        length: 1.38,
        cupDepth: 0.3,
        edgeCurl: 0.2,
        tipRecurve: 0.03,
        ruffleAmp: 0.028,
        ruffleFreq: 1.5,
      }),
      baseTilt: 0.36,
      openTiltBoost: 0.26,
      openDelay: 0.1,
      hasDew: true,
    },
    {
      count: 12,
      radius: 0.58,
      baseY: 0.02,
      profile: peonyPetal({
        width: 1.52,
        length: 1.56,
        cupDepth: 0.27,
        edgeCurl: 0.17,
        tipRecurve: 0.09,
        ruffleAmp: 0.028,
        ruffleFreq: 1.4,
      }),
      baseTilt: 0.52,
      openTiltBoost: 0.3,
      openDelay: 0.05,
      hasDew: true,
    },
    {
      // 外轮：舒展的大瓣，略微外翻但仍保持碗状轮廓
      count: 11,
      radius: 0.66,
      baseY: -0.03,
      profile: peonyPetal({
        width: 1.72,
        length: 1.7,
        cupDepth: 0.23,
        edgeCurl: 0.14,
        tipRecurve: 0.14,
        ruffleAmp: 0.026,
        ruffleFreq: 1.3,
      }),
      baseTilt: 0.66,
      openTiltBoost: 0.32,
      openDelay: 0,
      hasDew: true,
    },
  ],

  variance: {
    sizeJitter: [0.93, 1.07],
    lengthJitter: [0.94, 1.06],
    tiltJitter: 0.045,
    /** 覆瓦状卷叠：让每片花瓣压住相邻的一片，形成真实花冠的螺旋叠压 */
    imbricateRoll: 0.17,
    /** 相邻花瓣径向错位，避免共面穿插 */
    shingleOffset: 0.02,
    tintJitter: 0.04,
    valueJitter: 0.15,
    roughnessJitter: 0.04,
    phaseJitter: 1.6,
  },

  reproductive: {
    carpelCount: 5,
    carpelRadius: 0.072,
    carpelHeight: 0.2,
    carpelRingRadius: 0.088,
    filamentCount: 128,
    filamentHeight: 0.44,
    filamentRadiusInner: 0.15,
    filamentRadiusOuter: 0.42,
    pollenPerAnther: 2,
  },

  calyx: {
    receptacleProfile: [
      [0.06, -0.22],
      [0.22, -0.14],
      [0.4, -0.04],
      [0.3, 0.06],
      [0.0, 0.08],
    ],
    receptacleSegments: 24,
    sepalCount: 5,
    sepalProfile: createPetalProfile({
      width: 0.52,
      length: 0.88,
      cupDepth: 0.12,
      edgeCurl: 0.08,
      tipRecurve: 0.28,
      ruffleAmp: 0.018,
      ruffleFreq: 1.4,
      clawWidth: 0.2,
      bellyPosition: 0.45,
      bellySharpness: 0.76,
      apexTaper: 0.8,
      shoulder: 0.1,
      shoulderPower: 2.0,
      notchCount: 0,
      notchDepth: 0,
      marginWave: 0,
      cupBias: 0.2,
      twist: 0,
    }),
    sepalRadius: 0.4,
    sepalBaseY: -0.06,
    sepalTilt: 1.22,
  },

  stem: {
    // 茎刻意画到画外很远：植物插画里茎的下端应当出画，
    // 而不是让观众看见一个“切花悬在虚空里”的断口。
    points: [
      [0, -0.02, 0],
      [0.03, -0.8, 0.02],
      [-0.06, -1.8, 0.06],
      [-0.16, -3.5, 0.12],
      [-0.3, -8.0, 0.26],
    ],
    radiusStart: 0.082,
    radiusEnd: 0.06,
    tubularSegments: 56,
    radialSegments: 12,
    // 叶序钉在这段可见高度上；把茎向画外延长不会带动叶片
    foliageSpan: [-0.3, -2.9],
  },

  foliage: {
    // 牡丹小叶：卵状披针形，带少数深裂。
    // 横截面必须有折角与鼓起，否则叶片在渲染里必然读成剪纸。
    leafProfile: createLeafProfile({
      length: 1.2,
      width: 0.56,
      ovateness: 0.35,
      tipFalloff: 1.3,
      serration: 0.012,
      serrationFreq: 8,
      lobeCount: 2,
      lobeDepth: 0.13,
      lobeWidth: 0.12,
      lobeStart: 0.28,
      lobeSpan: 0.5,
      midribCrease: 0.34,
      bladeBulge: 0.16,
      marginCurl: 0.22,
      bladeArch: 0.1,
      droop: 0.3,
      waveAmp: 0.05,
      waveFreq: 1.6,
      twist: 0.14,
    }),
    rachisLength: 0.5,
    rachisLift: 0.03,
    leaflets: [
      { angle: -0.58, scale: 0.66, t: 0.4 },
      { angle: -0.3, scale: 0.84, t: 0.68 },
      { angle: 0, scale: 1.0, t: 0.96 },
      { angle: 0.3, scale: 0.84, t: 0.68 },
      { angle: 0.58, scale: 0.66, t: 0.4 },
    ],
    nodes: [
      {
        t: 0.2,
        yaw: -0.4,
        pitch: 1.22,
        petioleLength: 0.62,
        petioleLift: 0.16,
        leafletScale: 1.32,
        swayPhase: 4.6,
      },
      {
        t: 0.38,
        yaw: 0.65,
        pitch: 1.3,
        petioleLength: 0.5,
        petioleLift: 0.12,
        leafletScale: 1.18,
        swayPhase: 0.0,
      },
      {
        t: 0.56,
        yaw: 2.9,
        pitch: 1.36,
        petioleLength: 0.54,
        petioleLift: 0.08,
        leafletScale: 1.22,
        swayPhase: 1.7,
      },
      {
        t: 0.74,
        yaw: -1.4,
        pitch: 1.42,
        petioleLength: 0.42,
        petioleLift: 0.03,
        leafletScale: 1.02,
        swayPhase: 3.2,
      },
    ],
    uSegments: 20,
    vSegments: 44,
  },

  sideBud: {
    t: 0.64,
    yaw: -2.35,
    scale: 0.95,
    pedicelLength: 0.26,
  },

  bloomFrame: {
    target: [0, 0.42, 0],
    // 半宽按花冠最外轮的实际展开半径取值；窄屏下取景距离由它决定，
    // 取小了花瓣会在竖屏里被画框裁掉。
    halfWidth: 2.5,
    halfHeight: 1.3,
    padding: 1.05,
    // 竖屏受横向限制：把花冠上移、让茎叶进入下半画面，
    // 而不是把花冠缩在正中、上下各留一大片空。
    portrait: {
      target: [0, -0.25, 0],
      halfWidth: 2.4,
      halfHeight: 3.0,
      padding: 1.03,
    },
  },

  // 植株全景刻意让茎的下端出画：这是植物插画的常规处理，
  // 避免出现“切花悬在虚空里”的不完整感。
  plantFrame: {
    // 花冠顶不可出画；茎的下端仍应出画（切花悬空是不完整感）
    target: [0, -0.35, 0],
    halfWidth: 2.6,
    halfHeight: 2.3,
    padding: 1.03,
  },

  petalSegments: { u: 34, v: 38 },
  petalThickness: 0.008,
};
