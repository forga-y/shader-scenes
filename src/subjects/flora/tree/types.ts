import type * as THREE from 'three';
import type { ContourPoint } from '../../_shared/contour';
import type { CrownEnvelope } from '../../_shared/crownEnvelope';

/**
 * 树形 subject（场主体轨道）的数据契约。
 *
 * 这里描述的是「树是什么」——形态与光分布载体，而不是「怎么被看」：
 * 材质、时间轴、镜头与调色都在 effects/ 与 scenes/ 里。
 */

/** 枝链采样点：[x, y, r, flow]，x ∈ [-1,1]（halfWidth=1），y 从 0 起，r 为笔画半宽，flow 为根→梢路径归一化 */
export type TreeBranchPoint = readonly [x: number, y: number, r: number, flow: number];

/**
 * 一条枝链（骨架折线）。from/to 为骨架节点编号，供 3D 深度沿分叉连续传递；
 * 数据由 `scripts/extract-tree.mjs` 从参考剪影自动采集，不手写。
 */
export interface TreeBranch {
  readonly from: number;
  readonly to: number;
  readonly pts: readonly TreeBranchPoint[];
}

/** 一份从参考图采集得到的树 subject 原始数据（归一化坐标） */
export interface TreeSubjectSource {
  readonly id: string;
  readonly name: string;
  readonly branches: readonly TreeBranch[];
  readonly contour: readonly ContourPoint[];
  readonly envelope: CrownEnvelope;
}

/** 折线段（供沿枝采样光叶等使用），世界坐标 */
export interface TreeSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r0: number;
  r1: number;
  flow0: number;
  flow1: number;
  /** 是否属于根系（仅程序化树 subject 使用；flow 归一化时根与主干分开映射） */
  root?: boolean;
}

/** 根系选项：剪影骨架只有地上部分，根系由 `rootSystem.ts` 程序化生成后接到主干基部 */
export interface TreeRootOptions {
  /** 地面高度函数（x, z → y）：根贴着它走、末段沉到它下面 */
  ground: (x: number, z: number) => number;
  /** 主根数量，默认 9 */
  count?: number;
  /** 根系外展尺度基准：主根长 = radius·(1.05–1.6)，默认 0.85 */
  radius?: number;
  /** 侧根代数（0 = 只有主根，1 = 主根 + 侧根，2 = 侧根再分根须），默认 2 */
  depth?: number;
  /** 根颈起始高度范围（相对主干基部，世界单位），默认 [0.02, 0.25] */
  collarHeight?: [number, number];
  /** 随机种子，默认 0x5eed */
  seed?: number;
}

export interface TreeSubjectOptions {
  /** 树的世界高度（底部 y=0 → 冠顶），默认 5.8 */
  height?: number;
  /** 冠层前后深度半幅（世界单位），默认 2.0 */
  depthSpread?: number;
  radialSegments?: number;
  /**
   * 3D 补充分叉密度（每世界单位枝长新增的细枝数，默认 0.55）。
   * 在「原始骨架 + ±120° 径向扩展枝」之上再自由长出前后向细枝，填充真实冠层体积。
   * 传 0 可关闭，只保留原始骨架与径向扩展枝。
   */
  extraTwigDensity?: number;
  /** 程序化根系（根颈—板根—侧根）。缺省不生成根系；根段 `root: true`，flow ∈ [−0.16, 0] */
  roots?: TreeRootOptions;
}

export interface FoliageOptions {
  /** 每单位细枝长度撒多少片光叶 */
  density?: number;
  /** 横向抖动半径：光叶不能精确落在枝条中心线上，否则读成"珠链" */
  jitter?: number;
  /** 只有半径小于该值的枝段才承载光叶 */
  maxTwigRadius?: number;
  /** 光叶最低高度（世界 y） */
  minHeight?: number;
  /** 下缘过渡带高度 */
  rampHeight?: number;
  /**
   * 密度归一化：每个 0.5 世界单位体素最多保留多少片光叶（0 / 缺省 = 不封顶）。
   * 细枝最密处（参考剪影的顶部中央）会挤进全树一成以上的光叶并叠成白球，封顶后密度拉平。
   */
  maxPerCell?: number;
}

export interface FoliageResult {
  positions: Float32Array;
  phases: Float32Array;
  flows: Float32Array;
  sizes: Float32Array;
  tiers: Float32Array;
  count: number;
}

export interface CrownFieldOptions {
  /** 采样目标数量 */
  count: number;
  /** 冠层底部（主干分叉处）与顶部，世界单位 */
  baseY: number;
  topY: number;
  /** 冠层最大横向半宽，世界单位（缺省用 subject 实际半宽） */
  halfWidth?: number;
  /** 前后深度半轴，世界单位 */
  depth: number;
}

export interface CrownFieldResult {
  positions: Float32Array;
  phases: Float32Array;
  flows: Float32Array;
  count: number;
}

/**
 * 独立可复用的树 subject 实例：只产出形态、路径与采样结果，
 * 不创建材质/灯光/相机。任何场景都可以直接消费。
 */
export interface TreeSubject {
  readonly id: string;
  /** 采集型 subject 的原始数据；程序化 subject（preserved procedural generator）没有 source */
  readonly source?: TreeSubjectSource;
  /** 能量丝管状几何（position/normal/aFlow/aHeight/aAngle） */
  readonly geometry: THREE.BufferGeometry;
  /** 全部枝段（世界坐标，供采样/避让/定位） */
  readonly segments: readonly TreeSegment[];
  readonly bounds: THREE.Box3;
  /** 世界高度与最大横向半宽 */
  readonly height: number;
  readonly halfWidth: number;
  /** 世界坐标下的分叉高度（主干裸高） */
  readonly crownBaseY: number;
  /** 主干基部（根颈）世界坐标：根系从这里长出，火种落点以它为圆心找空地 */
  readonly trunkBase: THREE.Vector3;
  /** 沿细枝采样冠层光叶（确定性：只依赖传入的随机数发生器） */
  sampleFoliage(random: () => number, options?: FoliageOptions): FoliageResult;
  /** 用外轮廓 mask 采样冠层体积雾（场主体的密度场） */
  sampleCrownField(random: () => number, options: CrownFieldOptions): CrownFieldResult;
  dispose(): void;
}
