import type { LeafProfile } from './leafProfile';
import type { PetalProfile } from './petalProfile';

/**
 * 与物种无关的花卉形态定义。
 *
 * 原则：形态是**数据**，装配是**解释器**。
 * 新增一种花（玫瑰、莲、梅、山茶）只需要写一份 FlowerMorphology，
 * 不应该再复制一份 Builder，也不应该在 Builder 里写死任何品种常数。
 */

/** 一轮花瓣 */
export interface PetalWhorlSpec {
  count: number;
  /** 花瓣基部到花轴的径向偏移 */
  radius: number;
  /** 花瓣基部高度 */
  baseY: number;
  /** 本轮花瓣的曲面参数 */
  profile: PetalProfile;
  /** 闭合姿态下的倾角（绕花瓣自身横轴） */
  baseTilt: number;
  /** 盛开时额外增加的倾角 */
  openTiltBoost: number;
  /** 层叠开合延迟（0–1，相对于盛开度进度）；外轮接近 0，内轮更大 */
  openDelay: number;
  /** 是否允许承载露珠 */
  hasDew: boolean;
}

/** 每片花瓣的个体差异：让“同一轮”看起来不是复制粘贴 */
export interface PetalVarianceSpec {
  sizeJitter: [number, number];
  lengthJitter: [number, number];
  tiltJitter: number;
  /** 覆瓦状卷叠：每片花瓣向同一侧倾靠，形成真实花冠的螺旋叠压 */
  imbricateRoll: number;
  /** 相邻花瓣之间的径向错位，避免共面穿插 */
  shingleOffset: number;
  /** 每片花瓣的色相/明度/粗糙度微差 */
  tintJitter: number;
  valueJitter: number;
  roughnessJitter: number;
  /** 轮廓随机相位偏移 */
  phaseJitter: number;
}

export interface ReproductiveSpec {
  carpelCount: number;
  carpelRadius: number;
  carpelHeight: number;
  carpelRingRadius: number;
  filamentCount: number;
  filamentHeight: number;
  filamentRadiusInner: number;
  filamentRadiusOuter: number;
  pollenPerAnther: number;
}

export interface CalyxSpec {
  /** 花托车削轮廓（LatheGeometry 的 [半径, 高度] 点列） */
  receptacleProfile: [number, number][];
  receptacleSegments: number;
  sepalCount: number;
  sepalProfile: PetalProfile;
  sepalRadius: number;
  sepalBaseY: number;
  sepalTilt: number;
}

export interface StemSpec {
  points: [number, number, number][];
  radiusStart: number;
  radiusEnd: number;
  tubularSegments: number;
  radialSegments: number;
  /**
   * 叶节点与侧苞的附着高度区间 `[顶部 y, 底部 y]`。
   *
   * 节点的 `t` 在这个区间内解释（0 = 顶部，1 = 底部），而不是沿整条茎曲线。
   * 这样把茎向画外延长、让茎的下端出画时，叶片位置不会跟着漂移——
   * 植物插画里“茎出画”是常规处理，而叶序必须钉在看得见的高度上。
   */
  foliageSpan: [number, number];
}

export interface LeafletSpec {
  /** 绕叶轴的展开角 */
  angle: number;
  scale: number;
  /** 沿叶轴的位置（0–1） */
  t: number;
}

export interface LeafNodeSpec {
  /** 附着高度：在 `stem.foliageSpan` 内的归一化位置（0 = 区间顶部，1 = 区间底部） */
  t: number;
  yaw: number;
  pitch: number;
  petioleLength: number;
  petioleLift: number;
  leafletScale: number;
  swayPhase: number;
}

export interface FoliageSpec {
  leafProfile: LeafProfile;
  rachisLength: number;
  rachisLift: number;
  leaflets: LeafletSpec[];
  nodes: LeafNodeSpec[];
  /** 叶片几何分段 */
  uSegments: number;
  vSegments: number;
}

export interface SideBudSpec {
  /** 附着高度：在 `stem.foliageSpan` 内的归一化位置（0 = 区间顶部，1 = 区间底部） */
  t: number;
  yaw: number;
  scale: number;
  pedicelLength: number;
}

export interface FrameSpec {
  target: [number, number, number];
  halfWidth: number;
  halfHeight: number;
  padding: number;
  /** 竖屏（宽高比 < 1）专用取景；省略时与横屏共用同一框 */
  portrait?: Omit<FrameSpec, 'portrait'>;
}

/** 盛开度上限：运行时与参数滑杆共用同一常量 */
export interface FlowerMorphology {
  id: string;
  whorls: PetalWhorlSpec[];
  variance: PetalVarianceSpec;
  reproductive: ReproductiveSpec;
  calyx: CalyxSpec;
  stem: StemSpec;
  foliage: FoliageSpec;
  sideBud?: SideBudSpec;
  /** 花冠近景取景 */
  bloomFrame: FrameSpec;
  /** 植株全景取景 */
  plantFrame: FrameSpec;
  /** 花瓣几何细分 */
  petalSegments: { u: number; v: number };
  /** 薄壳厚度；0 表示单层曲面 */
  petalThickness: number;
}
