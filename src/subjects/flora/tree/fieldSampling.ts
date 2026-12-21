import { contourBounds, rasterizePolygon, type ContourPoint } from '../../_shared/contour';
import { clamp } from '../../../utils/math';
import { clumpNoise } from './foliage';
import type { CrownFieldOptions, CrownFieldResult } from './types';

const MASK_SIZE = 128;

/**
 * 场主体的体积采样：把参考剪影栅格化成可接受区域，再在其中撒粒子。
 *
 * 记忆树属于场主体（docs/14 §5.3）：这里不关心解剖、材质或受光，只关心
 * 光在哪些空间位置被允许出现。粒子的外缘继承参考树的枝冠起伏；
 * z 方向用椭圆截面给出体积厚度。
 */
export function sampleCrownField(
  contour: readonly ContourPoint[],
  options: CrownFieldOptions,
  random: () => number,
): CrownFieldResult {
  const { count, baseY, topY, depth } = options;
  const bounds = contourBounds(contour);
  const mask = rasterizePolygon(contour, MASK_SIZE, MASK_SIZE, bounds);

  // 每一行的实际半宽来自轮廓：枝冠的起伏必须留下来
  const rowHalf = new Float32Array(MASK_SIZE);
  for (let py = 0; py < MASK_SIZE; py += 1) {
    let first = -1;
    let last = -1;
    for (let px = 0; px < MASK_SIZE; px += 1) {
      if (!mask.data[py * MASK_SIZE + px]) continue;
      if (first < 0) first = px;
      last = px;
    }
    rowHalf[py] = first < 0 ? 0 : ((last - first + 1) / MASK_SIZE) * bounds.maxX;
  }
  const maxRowHalf = Math.max(1e-6, ...rowHalf);
  const halfWidth = options.halfWidth ?? maxRowHalf;

  const positions: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const minWidth = halfWidth * 0.04;
  let guard = 0;

  while (positions.length < count * 3 && guard < count * 12) {
    guard += 1;
    // t=0 冠底，t=1 冠顶；轻微偏向宽冠下半部
    const t = Math.pow(random(), 1.05);
    const py = Math.min(MASK_SIZE - 1, Math.floor((1 - t) * MASK_SIZE));
    const row = (rowHalf[py] / maxRowHalf) * halfWidth;
    if (row < minWidth) continue;

    const x = (random() * 2 - 1) * row;
    const nx = x / row;
    const localDepth = depth * Math.sqrt(Math.max(0, 1 - nx * nx));
    const z = (random() * 2 - 1) * localDepth;
    const y = baseY + t * (topY - baseY);

    // 体积雾跟随团块噪声：光雾聚在叶团里
    const clump = clumpNoise(x, y, z);
    const gateT = clamp((clump - 0.36) / 0.32, 0, 1);
    const clumpGate = gateT * gateT * (3 - 2 * gateT);
    if (random() > clamp(0.18 + 1.5 * clumpGate, 0, 1)) continue;

    positions.push(x, y, z);
    phases.push(random());
    flows.push(0.28 + 0.72 * t);
  }

  return {
    positions: new Float32Array(positions),
    phases: new Float32Array(phases),
    flows: new Float32Array(flows),
    count: phases.length,
  };
}
