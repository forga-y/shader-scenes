import * as THREE from 'three';
import { TAU, clamp } from '../../../utils/math';
import type { FoliageOptions, FoliageResult, TreeSegment } from './types';

/**
 * 树冠层光叶采样（subject 形态采样，与具体场景无关）。
 *
 * 沿真实提取的细枝散布光点：枝条越密的地方叶子越密，所以冠层轮廓自动
 * 继承参考图的枝干结构，不需要任何手调包络。
 *
 * 第三轮（docs/15）加入的两条仍然保留：
 *   1. 团块密度：粗网格值噪声门控，密团与空隙交替，读出"一团一团亮起"；
 *   2. 三级亮度 + 点径随机：普通光叶 / 亮叶 / 萤火三档。
 */

/** 冠层团块的粗网格值噪声：cell 约 0.55 个世界单位 */
export function clumpNoise(x: number, y: number, z: number): number {
  const cell = 0.55;
  const fx = x / cell;
  const fy = y / cell;
  const fz = z / cell;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const ty = fy - y0;
  const tz = fz - z0;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);
  const uz = tz * tz * (3 - 2 * tz);

  const hash = (i: number, j: number, k: number): number => {
    let h = i * 374761393 + j * 668265263 + k * 2147483647;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967295;
  };

  const c000 = hash(x0, y0, z0);
  const c100 = hash(x0 + 1, y0, z0);
  const c010 = hash(x0, y0 + 1, z0);
  const c110 = hash(x0 + 1, y0 + 1, z0);
  const c001 = hash(x0, y0, z0 + 1);
  const c101 = hash(x0 + 1, y0, z0 + 1);
  const c011 = hash(x0, y0 + 1, z0 + 1);
  const c111 = hash(x0 + 1, y0 + 1, z0 + 1);

  const x00 = c000 + (c100 - c000) * ux;
  const x10 = c010 + (c110 - c010) * ux;
  const x01 = c001 + (c101 - c001) * ux;
  const x11 = c011 + (c111 - c011) * ux;
  const y0v = x00 + (x10 - x00) * uy;
  const y1v = x01 + (x11 - x01) * uy;
  return y0v + (y1v - y0v) * uz;
}

export function sampleFoliage(
  segments: readonly TreeSegment[],
  random: () => number,
  options: FoliageOptions = {},
): FoliageResult {
  const {
    density = 24,
    jitter = 0.15,
    maxTwigRadius = 0.036,
    minHeight = -Infinity,
    rampHeight = 1.2,
    maxPerCell = 0,
  } = options;

  const positions: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const sizes: number[] = [];
  const tiers: number[] = [];

  const perpA = new THREE.Vector3();
  const perpB = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (const seg of segments) {
    if (seg.r0 > maxTwigRadius) continue;
    if (seg.a.y < minHeight && seg.b.y < minHeight) continue;

    axis.copy(seg.b).sub(seg.a);
    const len = axis.length();
    if (len < 1e-4) continue;
    axis.divideScalar(len);

    up.set(0, 1, 0);
    if (Math.abs(axis.y) > 0.92) up.set(1, 0, 0);
    perpA.crossVectors(axis, up).normalize();
    perpB.crossVectors(axis, perpA).normalize();

    const localJitter = jitter * (0.6 + random() * 0.8);
    const k = Math.max(1, Math.round(len * density));
    for (let i = 0; i < k; i += 1) {
      // 叶子长在枝条末端：pow(t, 0.65) 把分布推向 b 端
      const t = Math.pow((i + random()) / k, 0.65);
      const theta = random() * TAU;
      const r = localJitter * Math.sqrt(random()) * (0.4 + 0.6 * t);
      const ox = (perpA.x * Math.cos(theta) + perpB.x * Math.sin(theta)) * r;
      const oy = (perpA.y * Math.cos(theta) + perpB.y * Math.sin(theta)) * r;
      const oz = (perpA.z * Math.cos(theta) + perpB.z * Math.sin(theta)) * r;

      const x = seg.a.x + (seg.b.x - seg.a.x) * t + ox;
      const y = seg.a.y + (seg.b.y - seg.a.y) * t + oy;
      const z = seg.a.z + (seg.b.z - seg.a.z) * t + oz;
      if (y < minHeight) continue;
      if (rampHeight > 1e-4 && random() > clamp((y - minHeight) / rampHeight, 0, 1)) continue;

      const clump = clumpNoise(x, y, z);
      const gateT = clamp((clump - 0.36) / 0.32, 0, 1);
      const clumpGate = gateT * gateT * (3 - 2 * gateT);
      const densityMul = 0.10 + 1.65 * clumpGate;
      if (random() > clamp(densityMul, 0, 1)) continue;

      positions.push(x, y, z);
      phases.push(random());
      flows.push(seg.flow0 + (seg.flow1 - seg.flow0) * t);

      const roll = random();
      let tier = 0;
      if (roll > 0.94) tier = 2;
      else if (roll > 0.80) tier = 1;
      tiers.push(tier);

      const sizeBase = 1.1 + random() * 1.8;
      sizes.push(tier === 2 ? sizeBase * 1.8 : tier === 1 ? sizeBase * 1.25 : sizeBase);
    }
  }

  // ---- 密度归一化（v7）----
  // 光叶密度 ∝ 细枝长度，而参考剪影顶部中央的细枝最密：实测顶部 4 个 0.5 体素里挤了
  // 全树 10% 的光叶（单格 228 片中位数只有 6），叠到白热、细节全丢。
  // 按体素封顶后密度在整个穹顶上拉平，团块仍在（cap 是中位数的数倍），但不再有白球。
  if (maxPerCell > 0) {
    const cell = 0.5;
    const keyOf = (x: number, y: number, z: number): number =>
      ((Math.floor(x / cell) + 512) * 1024 + (Math.floor(y / cell) + 512)) * 1024 +
      (Math.floor(z / cell) + 512);
    const total = phases.length;
    const keys = new Float64Array(total);
    const counts = new Map<number, number>();
    for (let i = 0; i < total; i += 1) {
      const key = keyOf(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      keys[i] = key;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const nextPositions: number[] = [];
    const nextPhases: number[] = [];
    const nextFlows: number[] = [];
    const nextSizes: number[] = [];
    const nextTiers: number[] = [];
    for (let i = 0; i < total; i += 1) {
      const keep = random() < Math.min(1, maxPerCell / (counts.get(keys[i]) ?? 1));
      if (!keep) continue;
      nextPositions.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
      nextPhases.push(phases[i]);
      nextFlows.push(flows[i]);
      nextSizes.push(sizes[i]);
      nextTiers.push(tiers[i]);
    }
    return {
      positions: new Float32Array(nextPositions),
      phases: new Float32Array(nextPhases),
      flows: new Float32Array(nextFlows),
      sizes: new Float32Array(nextSizes),
      tiers: new Float32Array(nextTiers),
      count: nextPhases.length,
    };
  }

  return {
    positions: new Float32Array(positions),
    phases: new Float32Array(phases),
    flows: new Float32Array(flows),
    sizes: new Float32Array(sizes),
    tiers: new Float32Array(tiers),
    count: phases.length,
  };
}
