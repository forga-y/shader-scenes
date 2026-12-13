/**
 * 牡丹形态定义（Morphology Spec）
 *
 * 把“花由哪些轮层、多少花瓣、每轮多大、何时开始打开”从装配代码中抽离为数据。
 * 装配器 PeonyBuilder 只负责解释这份定义，不再把品种结构写死在循环里。
 * 后续若要新增花型变体，只需提供另一份 PeonyMorphology。
 */

/** 运行时盛开度上限；与 PEONY_PARAMS 的 slider max 共用同一常量 */
export const PEONY_OPENNESS_MAX = 1.2;

export interface PeonyWhorlSpec {
  /** 本轮花瓣数量 */
  count: number;
  /** 花瓣基部距离花心的径向偏移 */
  radius: number;
  baseY: number;
  width: number;
  length: number;
  cupDepth: number;
  edgeCurl: number;
  tipRecurve: number;
  ruffleAmp: number;
  ruffleFreq: number;
  baseTilt: number;
  openTiltBoost: number;
  /**
   * 层叠开合延迟（0–1，相对于盛开度进度）。
   * 内层更大，外层接近 0，形成由外向内逐步打开的自然节奏。
   */
  openDelay: number;
  hasDew: boolean;
}

export interface PeonyMorphology {
  whorls: readonly PeonyWhorlSpec[];
  stamenCount: number;
  filamentHeight: number;
  /** 默认盛开度下的主体横向半宽（世界单位，不含花茎） */
  subjectHalfWidth: number;
  /** 主体纵向半高；花茎允许在竖屏中自然出画 */
  subjectHalfHeight: number;
  /** 主体取景中心 */
  subjectTarget: [number, number, number];
  /** 完整植株的叶节点与叶柄 */
  leafNodes: readonly PeonyLeafNodeSpec[];
  /** 可选侧生花苞，强化草本植物的生长结构 */
  sideBud?: PeonySideBudSpec;
  /** 全株视图的取景覆盖 */
  plantFrame: PeonyPlantFrameSpec;
}

export interface PeonyLeafNodeSpec {
  /** 附着在花茎曲线上的归一化位置 */
  t: number;
  /** 叶柄绕主茎的朝向 */
  yaw: number;
  /** 叶片相对叶柄末端的俯仰 */
  pitch: number;
  /** 叶柄长度，0 表示叶片直接贴茎 */
  petioleLength: number;
  /** 叶柄末端抬起高度 */
  petioleLift: number;
  leafletScale: number;
  swayPhase: number;
}

export interface PeonySideBudSpec {
  t: number;
  yaw: number;
  scale: number;
}

export interface PeonyPlantFrameSpec {
  target: [number, number, number];
  halfWidth: number;
  halfHeight: number;
  padding: number;
}

/**
 * 五层重瓣牡丹：内层紧抱花蕊的小瓣逐层过渡到外层舒展大瓣。
 * 数值保持与当前视觉一致，仅新增 openDelay 用于分层开合。
 */
export const PEONY_MORPHOLOGY: PeonyMorphology = {
  whorls: [
    {
      count: 7,
      radius: 0.4,
      baseY: 0.14,
      width: 0.94,
      length: 1.08,
      cupDepth: 0.28,
      edgeCurl: 0.22,
      tipRecurve: -0.09,
      ruffleAmp: 0.032,
      ruffleFreq: 1.6,
      baseTilt: 0.16,
      openTiltBoost: 0.24,
      openDelay: 0.18,
      hasDew: false,
    },
    {
      count: 9,
      radius: 0.48,
      baseY: 0.1,
      width: 1.18,
      length: 1.28,
      cupDepth: 0.3,
      edgeCurl: 0.2,
      tipRecurve: -0.02,
      ruffleAmp: 0.04,
      ruffleFreq: 1.8,
      baseTilt: 0.32,
      openTiltBoost: 0.32,
      openDelay: 0.135,
      hasDew: true,
    },
    {
      count: 11,
      radius: 0.56,
      baseY: 0.05,
      width: 1.44,
      length: 1.48,
      cupDepth: 0.28,
      edgeCurl: 0.18,
      tipRecurve: 0.08,
      ruffleAmp: 0.044,
      ruffleFreq: 2.0,
      baseTilt: 0.5,
      openTiltBoost: 0.38,
      openDelay: 0.09,
      hasDew: true,
    },
    {
      count: 12,
      radius: 0.64,
      baseY: 0.0,
      width: 1.66,
      length: 1.64,
      cupDepth: 0.22,
      edgeCurl: 0.14,
      tipRecurve: 0.18,
      ruffleAmp: 0.042,
      ruffleFreq: 1.7,
      baseTilt: 0.72,
      openTiltBoost: 0.42,
      openDelay: 0.045,
      hasDew: true,
    },
    {
      count: 11,
      radius: 0.7,
      baseY: -0.05,
      width: 1.82,
      length: 1.74,
      cupDepth: 0.16,
      edgeCurl: 0.1,
      tipRecurve: 0.28,
      ruffleAmp: 0.038,
      ruffleFreq: 1.5,
      baseTilt: 0.94,
      openTiltBoost: 0.38,
      openDelay: 0,
      hasDew: true,
    },
  ],
  stamenCount: 128,
  filamentHeight: 0.44,
  subjectHalfWidth: 2.55,
  subjectHalfHeight: 1.6,
  subjectTarget: [0, 0.38, 0],
  leafNodes: [
    {
      t: 0.38,
      yaw: 0.65,
      pitch: 1.3,
      petioleLength: 0.46,
      petioleLift: 0.12,
      leafletScale: 0.98,
      swayPhase: 0.0,
    },
    {
      t: 0.56,
      yaw: 2.9,
      pitch: 1.36,
      petioleLength: 0.54,
      petioleLift: 0.08,
      leafletScale: 1.04,
      swayPhase: 1.7,
    },
    {
      t: 0.74,
      yaw: -1.4,
      pitch: 1.42,
      petioleLength: 0.42,
      petioleLift: 0.03,
      leafletScale: 0.9,
      swayPhase: 3.2,
    },
  ],
  sideBud: {
    t: 0.64,
    yaw: -2.35,
    scale: 0.72,
  },
  plantFrame: {
    target: [0, -0.8, 0],
    halfWidth: 3.0,
    halfHeight: 3.0,
    padding: 1.06,
  },
};
