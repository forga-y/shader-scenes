import { contourBounds, rasterizePolygon, type ContourPoint } from '../../subjects/_shared/contour';
import { clamp } from '../../utils/math';
import { clumpNoise } from './treeGeometry';

/**
 * 场主体的体积采样：把真实剪影栅格化成可接受区域，再在其中撒粒子。
 *
 * 这是「物理主体」与「场主体」的分界线：这里不关心解剖、材质或受光，
 * 只关心光在哪些空间位置被允许出现。直接用 contour 而不是手写椭球，
 * 粒子的外缘才会继承参考树的枝冠起伏；z 方向用椭圆截面给出体积厚度。
 */
export interface CrownFieldResult {
  positions: Float32Array;
  phases: Float32Array;
  flows: Float32Array;
  count: number;
}

export interface CrownFieldOptions {
  contour: readonly ContourPoint[];
  count: number;
  /** 冠层底部（主干分叉处）与顶部，世界单位 */
  baseY: number;
  topY: number;
  /** 冠层最大横向半宽，世界单位 */
  halfWidth: number;
  /** 前后深度半轴，世界单位 */
  depth: number;
  random: () => number;
}

const MASK_SIZE = 128;

export interface RootSeedOptions {
  count: number;
  baseY: number;
  radius: number;
  height: number;
  random: () => number;
}

/**
 * 开场焦点：根部能量种子。
 *
 * 场主体没有实体根系，但第一幕仍然需要一个明确的视觉落点。
 * 用一小团低 flow 的暖光点代替被照亮的根，既保留"能量从这里出发"的叙事，
 * 又不会画出几根像图形噪点的根须。
 */
export function sampleRootSeed(options: RootSeedOptions): CrownFieldResult {
  const { count, baseY, radius, height, random } = options;
  const positions: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const tau = Math.PI * 2;

  for (let i = 0; i < count; i += 1) {
    // 核心密、外缘疏：pow(u, 1.7) 把绝大多数点压进很小的核里，
    // 只有少数点落在外圈形成一层极淡的暖晕。旧版 pow(u, 0.55) 偏向外壳，
    // 点摊成一颗能数清的"绒球"——火种应当是一块烧透的炭，不是一个球。
    const v = random() * 2 - 1;
    const ring = Math.sqrt(Math.max(0, 1 - v * v));
    const angle = random() * tau;
    const r = Math.pow(random(), 1.7) * ring * radius;
    positions.push(
      Math.cos(angle) * r,
      baseY + (v * 0.5 + 0.5) * height,
      Math.sin(angle) * r * 0.7,
    );
    phases.push(random());
    flows.push(0.02 + random() * 0.08);
  }

  return {
    positions: new Float32Array(positions),
    phases: new Float32Array(phases),
    flows: new Float32Array(flows),
    count,
  };
}

export function sampleCrownField(options: CrownFieldOptions): CrownFieldResult {
  const { contour, count, baseY, topY, halfWidth, depth, random } = options;
  const bounds = contourBounds(contour);
  const mask = rasterizePolygon(contour, MASK_SIZE, MASK_SIZE, bounds);

  // 每一行的实际半宽来自轮廓，而不是平滑公式：枝冠的起伏必须留下来。
  const rowHalf = new Float32Array(MASK_SIZE);
  for (let py = 0; py < MASK_SIZE; py += 1) {
    let first = -1;
    let last = -1;
    for (let px = 0; px < MASK_SIZE; px += 1) {
      if (!mask.data[py * MASK_SIZE + px]) continue;
      if (first < 0) first = px;
      last = px;
    }
    rowHalf[py] = first < 0 ? 0 : ((last - first + 1) / MASK_SIZE) * halfWidth;
  }

  const positions: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const minWidth = halfWidth * 0.04;
  let guard = 0;

  while (positions.length < count * 3 && guard < count * 12) {
    guard += 1;
    // t=0 冠底，t=1 冠顶；轻微偏向宽冠下半部。
    const t = Math.pow(random(), 1.05);
    const py = Math.min(MASK_SIZE - 1, Math.floor((1 - t) * MASK_SIZE));
    const row = rowHalf[py];
    if (row < minWidth) continue;

    const x = (random() * 2 - 1) * row;
    const nx = x / row;
    const localDepth = depth * Math.sqrt(Math.max(0, 1 - nx * nx));
    const z = (random() * 2 - 1) * localDepth;
    const y = baseY + t * (topY - baseY);

    // 体积雾也跟随团块噪声：冠层的"光雾"应当聚在叶团里，
    // 均匀铺满剪影只会把暖金光叶泡成一片青蓝。
    const clump = clumpNoise(x, y, z);
    const gateT = clamp((clump - 0.36) / 0.32, 0, 1);
    const clumpGate = gateT * gateT * (3 - 2 * gateT);
    if (random() > clamp(0.18 + 1.5 * clumpGate, 0, 1)) continue;

    positions.push(x, y, z);
    phases.push(random());
    // 场粒子属于冠层能量：flow 从 0.28 起，随上行波依次点亮。
    flows.push(0.28 + 0.72 * t);
  }

  return {
    positions: new Float32Array(positions),
    phases: new Float32Array(phases),
    flows: new Float32Array(flows),
    count: phases.length,
  };
}
