import type { CameraMove, CameraMoveKey, CameraShot, CameraShotEase } from '../types/scene';

/**
 * 运镜采样器（纯函数，无 three.js 依赖）。
 *
 * 支持两种导演写法：
 *
 * 1. **连续运镜**（`move.keys`）：一条覆盖 [0,1] 的周期三次 Hermite 样条。
 *    切线用周期中心差分（首尾相接），循环回绕时位置与速度都连续。
 * 2. **分镜运镜**（`move.shots`）：一组按时间轴区间排列的镜头，相邻镜头在边界处
 *    硬切。每个镜头内部是独立样条：两端切线为零（镜头起停柔和），中间关键帧用
 *    中心差分切线（经过中间点时不减速）。镜头内可再叠加 `ease` 重映射局部时间。
 *
 * 采样结果额外写出 `shotIndex`：相机控制器据此识别"切镜头"，在边界帧直接落位，
 * 不做阻尼过渡——阻尼会把硬切抹成一段不可控的滑行。
 *
 * 采样结果写入可复用的 sample 对象，逐帧零分配。
 */

export const CAMERA_MOVE_CHANNELS = 8;

export interface CameraMoveSample {
  dolly: number;
  orbit: number;
  elevation: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  zoom: number;
  roll: number;
  /** 当前镜头编号（连续运镜恒为 0）；编号变化即代表一次硬切 */
  shotIndex: number;
}

export function createCameraMoveSample(): CameraMoveSample {
  return {
    dolly: 1,
    orbit: 0,
    elevation: 0,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    zoom: 1,
    roll: 0,
    shotIndex: 0,
  };
}

interface Knot {
  at: number;
  values: Float64Array;
  tangents: Float64Array;
}

export type CameraMoveSampler = (progress: number, out: CameraMoveSample) => CameraMoveSample;

const EASES: Record<CameraShotEase, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => t * t * (3 - 2 * t),
};

function channelValues(key: CameraMoveKey): number[] {
  const target = key.target ?? [0, 0, 0];
  return [
    key.dolly ?? 1,
    key.orbit ?? 0,
    key.elevation ?? 0,
    target[0],
    target[1],
    target[2],
    key.zoom ?? 1,
    key.roll ?? 0,
  ];
}

function writeSample(values: Float64Array, out: CameraMoveSample): CameraMoveSample {
  out.dolly = values[0];
  out.orbit = values[1];
  out.elevation = values[2];
  out.targetX = values[3];
  out.targetY = values[4];
  out.targetZ = values[5];
  out.zoom = values[6];
  out.roll = values[7];
  return out;
}

/** 把关键帧整理为覆盖 [0,1] 的循环结点：缺首尾时用另一端补齐 */
function normalizePeriodicKeys(keys: CameraMoveKey[]): CameraMoveKey[] {
  if (keys.length === 0) return [];
  const sorted = [...keys].sort((a, b) => a.at - b.at);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const normalized: CameraMoveKey[] = [];
  if (first.at > 1e-6) {
    normalized.push({ ...last, at: 0 });
  }
  for (const key of sorted) {
    normalized.push({ ...key, at: Math.max(0, Math.min(1, key.at)) });
  }
  if (last.at < 1 - 1e-6) {
    normalized.push({ ...first, at: 1 });
  }
  return normalized;
}

/** 把关键帧整理为覆盖 [0,1] 的单程结点：缺首尾时用最近的一帧补齐（不循环） */
function normalizeShotKeys(keys: CameraMoveKey[]): CameraMoveKey[] {
  if (keys.length === 0) return [];
  const sorted = [...keys].sort((a, b) => a.at - b.at);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const normalized: CameraMoveKey[] = [];
  if (first.at > 1e-6) {
    normalized.push({ ...first, at: 0 });
  }
  for (const key of sorted) {
    normalized.push({ ...key, at: Math.max(0, Math.min(1, key.at)) });
  }
  if (last.at < 1 - 1e-6) {
    normalized.push({ ...last, at: 1 });
  }
  return normalized;
}

/** 编译结点并计算切线：periodic = 周期中心差分；非周期 = 两端零切线 + 内部中心差分 */
function compileKnots(keys: CameraMoveKey[], periodic: boolean): Knot[] {
  const knots: Knot[] = keys.map((key) => ({
    at: key.at,
    values: Float64Array.from(channelValues(key)),
    tangents: new Float64Array(CAMERA_MOVE_CHANNELS),
  }));
  const count = knots.length;
  if (count < 2) return knots;

  if (periodic) {
    for (let i = 0; i < count; i += 1) {
      const prev = knots[(i - 1 + count) % count];
      const next = knots[(i + 1) % count];
      let span = next.at - prev.at;
      // 跨过 0/1 边界时把环展开成连续时间
      if (span <= 1e-6) span += 1;
      const inv = 1 / Math.max(1e-6, span);
      for (let c = 0; c < CAMERA_MOVE_CHANNELS; c += 1) {
        knots[i].tangents[c] = (next.values[c] - prev.values[c]) * inv;
      }
    }
    return knots;
  }

  // 非周期：首尾切线为 0（镜头起停自然减速），中间结点中心差分
  for (let i = 1; i < count - 1; i += 1) {
    const prev = knots[i - 1];
    const next = knots[i + 1];
    const span = Math.max(1e-6, next.at - prev.at);
    const inv = 1 / span;
    for (let c = 0; c < CAMERA_MOVE_CHANNELS; c += 1) {
      knots[i].tangents[c] = (next.values[c] - prev.values[c]) * inv;
    }
  }
  return knots;
}

function sampleKnots(knots: Knot[], t: number, work: Float64Array): Float64Array {
  const count = knots.length;
  if (count === 0) return work;
  if (count === 1) {
    work.set(knots[0].values);
    return work;
  }
  const p = Math.max(0, Math.min(1, t));
  let index = count - 2;
  for (let i = 0; i < count - 1; i += 1) {
    if (p >= knots[i].at && p < knots[i + 1].at) {
      index = i;
      break;
    }
  }
  const a = knots[index];
  const b = knots[index + 1];
  const h = Math.max(1e-6, b.at - a.at);
  const s = Math.max(0, Math.min(1, (p - a.at) / h));
  const s2 = s * s;
  const s3 = s2 * s;
  // Hermite 基函数
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  for (let c = 0; c < CAMERA_MOVE_CHANNELS; c += 1) {
    work[c] =
      h00 * a.values[c] +
      h10 * h * a.tangents[c] +
      h01 * b.values[c] +
      h11 * h * b.tangents[c];
  }
  return work;
}

interface CompiledShot {
  from: number;
  to: number;
  knots: Knot[];
  ease: (t: number) => number;
  breathe: CameraMove['breathe'] | null | undefined;
}

function compileShots(shots: CameraShot[]): CompiledShot[] {
  return [...shots]
    .sort((a, b) => a.from - b.from)
    .map((shot) => ({
      from: shot.from,
      to: shot.to,
      knots: compileKnots(normalizeShotKeys(shot.keys), false),
      ease: EASES[shot.ease ?? 'linear'] ?? EASES.linear,
      breathe: shot.breathe,
    }));
}

export function createCameraMoveSampler(move: CameraMove): CameraMoveSampler {
  const looping = move.loop !== false;
  const shots = move.shots && move.shots.length > 0 ? compileShots(move.shots) : null;
  // 单次叙事（loop: false）：进度钳制在 [0,1]，连续关键帧按单程样条编译（两端零切线）
  const knots = shots
    ? []
    : compileKnots(
        looping ? normalizePeriodicKeys(move.keys ?? []) : normalizeShotKeys(move.keys ?? []),
        looping,
      );
  const count = knots.length;

  const breathe = move.breathe ?? null;
  const cycles = Math.max(1, Math.round(breathe?.cycles ?? 4));
  const phase = breathe?.phase ?? 0;
  const work = new Float64Array(CAMERA_MOVE_CHANNELS);
  const tau = Math.PI * 2;

  const applyBreathe = (
    progress: number,
    out: CameraMoveSample,
    config: CameraMove['breathe'] | null | undefined,
  ): void => {
    if (!config) return;
    const angle = tau * cycles * progress + phase;
    out.dolly *= 1 + (config.dolly ?? 0) * Math.sin(angle);
    out.orbit += (config.orbit ?? 0) * Math.sin(angle + 1.3);
    out.elevation += (config.elevation ?? 0) * Math.sin(angle + 2.1);
    out.roll += (config.roll ?? 0) * Math.sin(angle + 0.7);
  };

  return (progress: number, out: CameraMoveSample): CameraMoveSample => {
    const wrapped = looping
      ? ((progress % 1) + 1) % 1
      : Math.max(0, Math.min(1, progress));

    if (shots) {
      // 定位镜头：区间左闭右开；最后一个镜头包含终点（wrapped=1 已被取模回 0）
      let index = shots.length - 1;
      for (let i = 0; i < shots.length; i += 1) {
        const shot = shots[i];
        if (wrapped >= shot.from && wrapped < shot.to) {
          index = i;
          break;
        }
        // 区间缺口 / 越界时取最近的后续镜头
        if (wrapped < shot.from) {
          index = i;
          break;
        }
      }
      const shot = shots[index];
      const span = Math.max(1e-6, shot.to - shot.from);
      const local = Math.max(0, Math.min(1, (wrapped - shot.from) / span));
      sampleKnots(shot.knots, shot.ease(local), work);
      writeSample(work, out);
      out.shotIndex = index;
      // 镜头专属呼吸：显式 null 关闭，省略沿用全局
      applyBreathe(progress, out, shot.breathe === undefined ? breathe : shot.breathe);
      return out;
    }

    out.shotIndex = 0;
    if (count === 0) return out;
    if (count === 1) {
      writeSample(knots[0].values, out);
    } else {
      let index = count - 2;
      for (let i = 0; i < count - 1; i += 1) {
        if (wrapped >= knots[i].at && wrapped < knots[i + 1].at) {
          index = i;
          break;
        }
      }
      const a = knots[index];
      const b = knots[index + 1];
      const h = Math.max(1e-6, b.at - a.at);
      const s = Math.max(0, Math.min(1, (wrapped - a.at) / h));
      const s2 = s * s;
      const s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1;
      const h10 = s3 - 2 * s2 + s;
      const h01 = -2 * s3 + 3 * s2;
      const h11 = s3 - s2;
      for (let c = 0; c < CAMERA_MOVE_CHANNELS; c += 1) {
        work[c] =
          h00 * a.values[c] +
          h10 * h * a.tangents[c] +
          h01 * b.values[c] +
          h11 * h * b.tangents[c];
      }
      writeSample(work, out);
    }
    applyBreathe(progress, out, breathe);
    return out;
  };
}
