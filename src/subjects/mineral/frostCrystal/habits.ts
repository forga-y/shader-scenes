import { TAU } from '../../../utils/math';
import { createSeededRandom } from '../../../utils/random';
import type { CrystalSpec } from './geometry';

/**
 * 冰晶形态语法（确定性）。
 *
 * 真实霜花不是一种六臂雪花，而是板 / 针 / 星状枝晶 / 蕨叶 / 粒状雾凇并存。
 * 本模块只负责生成「一段枝在何时、从何处、朝哪长」；几何编译与着色在别处。
 * 每段枝的出生时刻都由母枝尖端到达该处的时间推导，因此不会出现侧枝先于母枝出现。
 */

export type CrystalHabit = 'plate' | 'needle' | 'stellar' | 'fern' | 'rime';

export interface LocalBranch {
  x0: number;
  y0: number;
  dir: number;
  length: number;
  radius: number;
  birth: number;
  grow: number;
  depth: number;
  tone: number;
}

interface HabitParams {
  armLength: [number, number];
  sideCount: number;
  sideLength: [number, number];
  sideRadius: number;
  secondary: number;
  tipFork: number;
  jitter: number;
  stagger: number;
  radiusScale: number;
}

const SIDE_ANGLE = Math.PI / 3;

function clampTiming(birth: number, grow: number): [number, number] {
  const b = Math.min(Math.max(birth, 0), 0.95);
  const g = Math.max(0.03, Math.min(grow, 1 - b));
  return [b, g];
}

/** 着色器里的 habit 编号：0 板 / 1 针 / 2 星状枝晶 / 3 蕨叶 / 4 粒状雾凇 */
export function habitIndex(habit: CrystalHabit | undefined): number {
  switch (habit) {
    case 'plate': return 0;
    case 'needle': return 1;
    case 'fern': return 3;
    case 'rime': return 4;
    case 'stellar':
    default: return 2;
  }
}

function paramsFor(habit: CrystalHabit, coarse: boolean): HabitParams {
  switch (habit) {
    case 'plate':
      return {
        armLength: [0.5, 0.68],
        sideCount: 2,
        sideLength: [0.1, 0.16],
        sideRadius: 0.34,
        secondary: 0,
        tipFork: 0.25,
        jitter: 0.02,
        stagger: 0,
        radiusScale: 1.35,
      };
    case 'needle':
      return {
        armLength: [1.02, 1.2],
        sideCount: 1.6,
        sideLength: [0.12, 0.2],
        sideRadius: 0.28,
        secondary: 0,
        tipFork: 0.35,
        jitter: 0.05,
        stagger: 0.004,
        radiusScale: 0.68,
      };
    case 'fern':
      return {
        armLength: [0.62, 1.18],
        sideCount: coarse ? 12 : 26,
        sideLength: [0.34, 0.5],
        sideRadius: 0.3,
        secondary: coarse ? 2 : 6,
        tipFork: 0.92,
        jitter: 0.09,
        stagger: 0.05,
        radiusScale: 0.72,
      };
    case 'rime':
      return {
        armLength: [0.38, 0.62],
        sideCount: 4,
        sideLength: [0.12, 0.24],
        sideRadius: 0.5,
        secondary: coarse ? 0 : 1,
        tipFork: 0.3,
        jitter: 0.36,
        stagger: 0.018,
        radiusScale: 1.25,
      };
    case 'stellar':
    default:
      return {
        armLength: [0.84, 1.0],
        sideCount: coarse ? 6 : 10,
        sideLength: [0.34, 0.5],
        sideRadius: 0.46,
        secondary: coarse ? 1 : 3,
        tipFork: 0.62,
        jitter: 0.1,
        stagger: 0.008,
        radiusScale: 1,
      };
  }
}

/**
 * 生成一株晶体在晶面局部坐标里的全部枝段。
 * `birth / grow` 是相对该晶体自身的进度；全局出生由 `spec.birth` 在几何编译时写入。
 */
export function buildCrystalHabit(spec: CrystalSpec): LocalBranch[] {
  const rng = createSeededRandom(spec.seed);
  const habit = spec.habit ?? 'stellar';
  const detail = Math.max(0.4, spec.detail ?? 1);
  const coarse = spec.coarse === true;
  const params = paramsFor(habit, coarse);
  // 蕨叶霜不是完整六臂雪花：冷边给出一个主生长方向，通常只有 2–3 条主导枝
  const arms = habit === 'fern' ? Math.max(3, Math.round((spec.arms ?? 6) * 0.55)) : (spec.arms ?? 6);
  const R = spec.radius;
  const branches: LocalBranch[] = [];

  const push = (branch: LocalBranch): void => {
    const [birth, grow] = clampTiming(branch.birth, branch.grow);
    branches.push({ ...branch, birth, grow });
  };

  for (let k = 0; k < arms; k += 1) {
    const angle = (k / arms) * TAU + (rng() - 0.5) * params.jitter;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const len = R * (
      params.armLength[0]
      + (params.armLength[1] - params.armLength[0]) * rng()
    );
    const r0 = spec.thickness * (0.88 + 0.22 * rng()) * params.radiusScale;
    const birth = 0.008 + 0.018 * rng() + k * params.stagger;
    const grow = 0.28 + 0.12 * rng();
    const baseX = dirX * R * 0.012;
    const baseY = dirY * R * 0.012;

    push({
      x0: baseX,
      y0: baseY,
      dir: angle,
      length: len,
      radius: r0,
      birth,
      grow,
      depth: 0,
      tone: rng(),
    });

    const sideCount = Math.max(2, Math.round(params.sideCount * detail));
    let sideFlip = rng() < 0.5 ? 1 : -1;
    for (let j = 0; j < sideCount; j += 1) {
      const t = Math.min(
        0.95,
        Math.max(0.12, 0.14 + 0.82 * (j / Math.max(1, sideCount - 1)) + (rng() - 0.5) * 0.025),
      );
      const sameSide = rng() < (habit === 'fern' ? 0.1 : 0.16);
      const sgn = sameSide ? sideFlip : (sideFlip = -sideFlip);
      const sAngle = angle + sgn * (SIDE_ANGLE + (rng() - 0.5) * params.jitter * 0.5);
      const taper = Math.pow(1 - t, habit === 'fern' ? 0.52 : 0.72);
      const sLen = R * (
        params.sideLength[0]
        + (params.sideLength[1] - params.sideLength[0]) * rng()
      ) * taper * (0.82 + 0.3 * rng()) + R * 0.018;
      const sRad = r0 * params.sideRadius * (0.5 + 0.5 * (1 - t));
      // 母枝尖端到达此处之后才凝出侧枝：生长有因果，不是全局一起展开
      const arrival = birth + grow * t;
      const sBirth = arrival + 0.003 + 0.008 * rng();
      const sGrow = 0.1 + 0.08 * rng();
      const sBaseX = baseX + dirX * len * t;
      const sBaseY = baseY + dirY * len * t;

      push({
        x0: sBaseX,
        y0: sBaseY,
        dir: sAngle,
        length: sLen,
        radius: sRad,
        birth: sBirth,
        grow: sGrow,
        depth: 1,
        tone: rng(),
      });

      if (!coarse && params.secondary > 0 && sLen > R * 0.045) {
        const subCount = Math.max(1, Math.round(params.secondary * Math.min(1.2, detail)));
        for (let m = 0; m < subCount; m += 1) {
          const s = Math.min(
            0.88,
            Math.max(0.26, 0.3 + 0.55 * ((m + 0.5) / subCount) + (rng() - 0.5) * 0.06),
          );
          const subSgn = rng() < 0.78 ? sgn : -sgn;
          const subAngle = sAngle + subSgn * (SIDE_ANGLE + (rng() - 0.5) * 0.08);
          const subLen = sLen * (0.26 + 0.12 * rng()) * (1 - s * 0.45);
          const subRad = sRad * (0.48 + 0.14 * rng());
          push({
            x0: sBaseX + Math.cos(sAngle) * sLen * s,
            y0: sBaseY + Math.sin(sAngle) * sLen * s,
            dir: subAngle,
            length: subLen,
            radius: subRad,
            birth: sBirth + sGrow * s + 0.004,
            grow: 0.08 + 0.06 * rng(),
            depth: 2,
            tone: rng(),
          });
        }
        if (rng() < params.tipFork) {
          const forkSign = rng() < 0.5 ? 1 : -1;
          push({
            x0: sBaseX + Math.cos(sAngle) * sLen * 0.94,
            y0: sBaseY + Math.sin(sAngle) * sLen * 0.94,
            dir: sAngle + forkSign * (0.42 + 0.1 * rng()),
            length: sLen * (0.16 + 0.08 * rng()),
            radius: sRad * 0.46,
            birth: sBirth + sGrow * 0.93,
            grow: 0.06 + 0.04 * rng(),
            depth: 2,
            tone: rng(),
          });
        }
      }
    }

    const forkCount = coarse ? 1 : 2;
    for (let f = 0; f < forkCount; f += 1) {
      const forkSign = forkCount === 1 ? (rng() < 0.5 ? 1 : -1) : f === 0 ? 1 : -1;
      push({
        x0: baseX + dirX * len * 0.95,
        y0: baseY + dirY * len * 0.95,
        dir: angle + forkSign * (0.42 + 0.12 * rng()),
        length: len * (0.1 + 0.05 * rng()),
        radius: r0 * (0.36 + 0.08 * rng()),
        birth: birth + grow * 0.94,
        grow: 0.07 + 0.04 * rng(),
        depth: 1,
        tone: rng(),
      });
    }
  }

  return branches;
}
