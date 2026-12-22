import * as THREE from 'three';
import { TAU } from '../../utils/math';

/**
 * 《云隙》时间轴：全部通道都是归一化进度的解析函数，p=0 与 p=1 逐项相等。
 *
 * 八幕（不等长）：
 * 1 寂静之前 0–4s  2 风的来信 4–7s  3 天幕低垂 7–10s  4 云隙初现 10–14s
 * 5 光经过大地 14–18s  6 海的回应 18–22s  7 光的离去 22–26s  8 风仍记得 26–30s
 */

/** 云隙方向（相机 → 云隙）：仰角约 15.5°，偏右约 8°（与 stormSky 的 uRiftQ 对应） */
export const RIFT_DIRECTION = new THREE.Vector3(0.1341, 0.2672, -0.9542).normalize();
/** 体积光起点：相机位置 + 云隙方向 × 210m（在远平面 400 内） */
export const LIGHT_ORIGIN = new THREE.Vector3(0, 1.3, 14).addScaledVector(RIFT_DIRECTION, 210);

function ramp(p: number, from: number, to: number): number {
  if (to <= from) return p >= to ? 1 : 0;
  const t = Math.max(0, Math.min(1, (p - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function pulse(p: number, a: number, b: number, c: number, d: number): number {
  return ramp(p, a, b) * (1 - ramp(p, c, d));
}

/** 风：开场极轻底噪（远处草叶微动），4s 起蓄力，24.5s 后回落，首尾相等 */
export function windEnvelope(p: number): number {
  return 0.04 + 0.96 * pulse(p, 0.05, 0.17, 0.78, 0.9);
}

/** 风到达前沿的世界 z：-26 → +22（4–7s 由远及近扫过草甸），归幕退回远处 */
export function frontEnvelope(p: number): number {
  return -26 + 48 * ramp(p, 0.05, 0.2333) * (1 - ramp(p, 0.86, 0.995));
}

/** 云隙张开度：10s 起错开，14s 稳定，21s 开始回补，24.5s 合拢 */
export function riftEnvelope(p: number): number {
  return ramp(p, 0.325, 0.45) * (1 - ramp(p, 0.7, 0.83));
}

/**
 * 云隙余辉：全时存在的暖光基底（0.16–1），11s 前微弱、24s 后慢慢收敛，
 * 但**永不归零**——「光离去」带走的是主光，不是海里与天边的记忆。
 * 它驱动海面光廊、雾中散射与地平线暖辉，是氛围感的空间与时间连续性来源。
 */
export function afterglowEnvelope(p: number): number {
  return 0.16 + 0.84 * pulse(p, 0.28, 0.44, 0.72, 0.9);
}

/** 云隙后方的暖金天空：9s 起在云后微亮，主光退场后仍有 0.14 的余辉 */
export function warmEnvelope(p: number): number {
  return 0.14 + 0.86 * ramp(p, 0.285, 0.36) * (1 - ramp(p, 0.7, 0.84));
}

/** 体积光能量：11s 第一束光，13s 成形，21s 起衰减；保留 0.18 的常驻弱光轴 */
export function lightEnvelope(p: number): number {
  return 0.18 + 0.82 * ramp(p, 0.36, 0.44) * (1 - ramp(p, 0.7, 0.82));
}

/** 浪尖金色高光：12.5s 起微弱，18–22s 高潮；留 0.08 底噪让远海始终有零星碎金 */
export function glintEnvelope(p: number): number {
  return (
    0.08 +
    0.92 *
      ramp(p, 0.4, 0.5) *
      (1 - ramp(p, 0.735, 0.8)) *
      (0.72 + 0.4 * pulse(p, 0.57, 0.63, 0.71, 0.77))
  );
}

/** 雾：风起时被推向一侧变浓，光走后仍留在海岸 */
export function mistEnvelope(p: number): number {
  return 0.55 + 0.25 * pulse(p, 0.08, 0.16, 0.74, 0.88);
}

/** 闭环风相位：30 秒三个整数周期，所有 sin/cos 取整数倍频 */
export function windPhase(p: number): number {
  return p * TAU * 3;
}

/**
 * 光束落点扫掠路径 [进度, 世界 x, 世界 z]（首尾相同，首尾切线连续）：
 * 远海 → 海岸线 → 远处沙丘 → 中景草甸 → 近景露珠 → 转向远海（18–22s）→ 退场。
 */
const LIGHT_PATH: readonly [number, number, number][] = [
  [0.0, 0.4, -36],
  [0.3333, 0.4, -36],
  [0.3667, 0.6, -38],
  [0.4, 1.2, -36],
  [0.44, 1.8, -30],
  [0.4667, 1.9, -25],
  [0.5, 1.1, -16],
  [0.5333, 0.2, -8],
  [0.5667, -0.7, 1.5],
  [0.5833, -0.2, -3],
  [0.605, 0.9, -27],
  [0.6333, 1.6, -40],
  [0.6667, 2.1, -50],
  [0.6833, 2.2, -54],
  [0.72, 1.5, -55],
  [0.7667, 1.0, -52],
  [0.82, 0.6, -44],
  [1.0, 0.4, -36],
];

/** 非均匀关键点的三次 Hermite 采样（切线用相邻关键点有限差分），首尾键相同即闭环 */
function sampleSweep(p: number): [number, number] {
  const keys = LIGHT_PATH;
  const n = keys.length;
  if (p <= keys[0][0]) return [keys[0][1], keys[0][2]];
  if (p >= keys[n - 1][0]) return [keys[n - 1][1], keys[n - 1][2]];
  let i = 0;
  while (i < n - 2 && p > keys[i + 1][0]) i += 1;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const kPrev = keys[Math.max(0, i - 1)];
  const kNext = keys[Math.min(n - 1, i + 2)];
  const h = k1[0] - k0[0];
  const t = (p - k0[0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  const out: [number, number] = [0, 0];
  for (let c = 1; c <= 2; c += 1) {
    const m0 = ((k1[c] - kPrev[c]) / Math.max(1e-6, k1[0] - kPrev[0])) * h;
    const m1 = ((kNext[c] - k0[c]) / Math.max(1e-6, kNext[0] - k0[0])) * h;
    out[c - 1] = h00 * k0[c] + h10 * m0 + h01 * k1[c] + h11 * m1;
  }
  return out;
}

export interface CloudRiftFrame {
  progress: number;
  wind: number;
  frontZ: number;
  rift: number;
  warm: number;
  /** 常驻余辉（0.16–1）：驱动海面光廊 / 雾中散射 / 地平线暖辉 */
  afterglow: number;
  light: number;
  glint: number;
  mist: number;
  phase: number;
  windShift: [number, number];
  lightTarget: [number, number];
  lightRadius: number;
  beamNarrow: number;
  riftDirection: THREE.Vector3;
  lightOrigin: THREE.Vector3;
}

export function evaluateCloudRift(progress: number, windScale: number): CloudRiftFrame {
  const wind = windEnvelope(progress) * windScale;
  const rift = riftEnvelope(progress);
  return {
    progress,
    wind,
    frontZ: frontEnvelope(progress),
    rift,
    warm: warmEnvelope(progress),
    afterglow: afterglowEnvelope(progress),
    light: lightEnvelope(progress),
    glint: glintEnvelope(progress),
    mist: mistEnvelope(progress),
    phase: windPhase(progress),
    // 风把雾推向一侧：圆周函数，首尾为 0
    windShift: [Math.sin(TAU * progress) * 0.55 * wind, (1 - Math.cos(TAU * progress)) * 0.18 * wind],
    lightTarget: sampleSweep(progress),
    lightRadius: 7 + 8 * pulse(progress, 0.45, 0.55, 0.76, 0.86),
    beamNarrow: 0.35 + 0.65 * rift,
    riftDirection: RIFT_DIRECTION,
    lightOrigin: LIGHT_ORIGIN,
  };
}
