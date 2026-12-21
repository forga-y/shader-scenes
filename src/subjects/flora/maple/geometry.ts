import * as THREE from 'three';
import { TAU } from '../../../utils/math';
import { createLcg, floorY, noise2, sat, smoothstep } from '../shared/terrain';

/**
 * 红枫骨架：按参考实现 `wind-maple`（Gaussian-Splat-Lite 预览分支）的
 * 手工分镜枝条坐标逐点复刻——斜倚 S 形主干、六条主枝与多级侧枝、十二条
 * 板根；小枝与叶片由参考的枝梢生长规则（顶芽 + 错落侧芽、对生叶对）生成。
 *
 * 坐标单位为米，Y 向上；所有随机量来自确定性 LCG，换画质只改叶片抽样率。
 */

const { sin, cos, sqrt, abs, max, min, PI, floor, ceil, exp, pow } = Math;

// ---------------------------------------------------------------------------
// 向量小工具（不分配临时对象的版本用于热路径）
// ---------------------------------------------------------------------------
type Vec3 = [number, number, number];

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: Vec3): number => sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const UP: Vec3 = [0, 1, 0];
const X_AXIS: Vec3 = [1, 0, 0];
const sideOf = (a: Vec3): Vec3 => unit(cross(a, abs(a[1]) > 0.95 ? X_AXIS : UP));
const mixN = (a: number, b: number, t: number): number => a + t * (b - a);

function toThree(a: Vec3): THREE.Vector3 {
  return new THREE.Vector3(a[0], a[1], a[2]);
}
function fromThree(v: THREE.Vector3): Vec3 {
  return [v.x, v.y, v.z];
}

// ---------------------------------------------------------------------------
// 契约类型
// ---------------------------------------------------------------------------

export interface MapleLimb {
  id: number;
  path: THREE.Vector3[];
  total: number;
  radius: number;
  tip: number;
  seed: number;
  kind: 'trunk' | 'limb' | 'root';
  bole: boolean;
  junction?: { radius: number; length: number; fine?: boolean };
  /** 沿弧长比例 t 的半径（主干带根部扩张与节疤，侧枝带枝领过渡） */
  radiusAt(t: number): number;
}

export interface MapleShoot {
  nodes: THREE.Vector3[];
  widths: number[];
  level: number;
  hue: number;
  /** 距树心水平距离（柔度门控用） */
  reach: number;
}

export interface MapleLeader {
  stem: MapleLimb;
  idx: number;
  axis: Vec3;
  hue: number;
}

export interface MapleLeafAnchor {
  /** 叶片中心（叶面卡片的原点） */
  position: THREE.Vector3;
  /** 叶柄与叶片交点（翻动支点） */
  stem: THREE.Vector3;
  /** 中裂片朝向（叶片长轴，单位向量） */
  dir: THREE.Vector3;
  /** 叶片侧向轴（单位向量） */
  span: THREE.Vector3;
  /** 叶面法线 */
  normal: THREE.Vector3;
  size: number;
  /** 翻动相位 0..TAU */
  phase: number;
  /** 线性 RGB（按参考调色与响应曲线预计算） */
  color: THREE.Color;
  /** 树冠柔度 0..1 */
  flex: number;
  hue: number;
}

export interface MapleSkeleton {
  limbs: MapleLimb[];
  /** 带叶小枝（0/1 级） */
  shoots: MapleShoot[];
  /** 全部小枝（1/2/3 级，用于细枝几何） */
  twigShoots: MapleShoot[];
  leaders: MapleLeader[];
  anchors: MapleLeafAnchor[];
  /** 主干与主枝的包围盒（取景/碰撞用） */
  bounds: { min: THREE.Vector3; max: THREE.Vector3 };
  stats: { limbs: number; shoots: number; leaves: number; twigs: number };
}

export interface MapleSkeletonOptions {
  /** 1 = 完整（约 5.8 万片叶）；0.5 = 软件光栅（约 1.5 万片叶，省略末端细枝几何） */
  detail?: number;
}

/** 树冠柔度：低枝看水平伸展，高枝看高度；和参考 `canopyFlex` 一致 */
export function canopyFlex(reach: number, y: number): number {
  const low = smoothstep(1.08, 4.24, reach) * smoothstep(0.94, 1.7, y);
  const high = smoothstep(2.32, 5.94, y);
  return Math.max(low, high);
}

// ---------------------------------------------------------------------------
// 参考 branches.js：手工分镜的主干、主枝、侧枝与板根坐标
// ---------------------------------------------------------------------------
function layOutBranches(
  branch: (path: Vec3[], r: number, tip?: number, buds?: number, kind?: 'trunk' | 'limb' | 'root') => void,
  rnd: () => number,
  between: (a: number, b: number) => number,
): void {
  const A: Vec3 = [-0.32, 0.03, 0];
  const B: Vec3 = [-0.3, 0.67, 0.085];
  const D: Vec3 = [-0.22, 1.24, 0.145];
  const E: Vec3 = [0.002, 1.63, 0.105];
  const F: Vec3 = [0.21, 2.04, -0.12];
  const G: Vec3 = [0.18, 2.54, -0.16];
  const H: Vec3 = [0.48, 3.12, 0];
  const J: Vec3 = [0.39, 3.63, 0.17];
  const K: Vec3 = [0.71, 4.08, 0.22];
  branch(
    [
      A,
      [-0.285, 0.42, 0.048],
      B,
      [-0.254, 1.035, 0.116],
      D,
      [-0.172, 1.39, 0.157],
      E,
      [0.107, 1.784, 0.023],
      F,
      G,
      H,
      J,
      K,
      [0.56, 4.62, 0.1],
      [0.81, 5.1, -0.1],
    ],
    0.299,
    0.029,
    2,
    'trunk',
  );
  const L: Vec3 = [-0.764, 1.864, 0.23];
  const M: Vec3 = [-1.29, 2.11, 0.02];
  const N: Vec3 = [-1.62, 2.55, -0.16];
  const R: Vec3 = [0.93, 2.18, -0.09];
  const T: Vec3 = [1.55, 2.59, 0.13];
  const W: Vec3 = [2.21, 2.58, 0.27];
  branch(
    [
      D,
      [-0.414, 1.505, 0.208],
      [-0.554, 1.697, 0.222],
      L,
      [-0.991, 1.928, 0.125],
      M,
      N,
      [-2.11, 2.9, -0.36],
      [-2.49, 3.39, -0.38],
    ],
    0.166,
    0.034,
    2,
  );
  branch(
    [L, [-0.948, 1.791, 0.389], [-1.19, 1.82, 0.52], [-1.84, 1.93, 0.67], [-2.35, 2.09, 0.66], [-2.96, 2.03, 0.75]],
    0.079,
    0.018,
    2,
  );
  branch([M, [-1.75, 2.17, -0.43], [-2.37, 2.56, -1.05], [-2.97, 2.72, -1.25]], 0.095, 0.027, 2);
  branch([N, [-1.8, 3.23, -0.1], [-1.68, 3.67, 0.27], [-1.92, 4.06, 0.57]], 0.075, 0.025, 2);
  branch(
    [F, [0.433, 2.176, -0.167], [0.666, 2.157, -0.112], R, T, W, [2.69, 2.88, 0.19], [3.07, 3.01, 0.18]],
    0.157,
    0.028,
    2,
  );
  branch([W, [2.57, 2.72, 0.86], [2.83, 2.88, 1.22]], 0.063, 0.021, 1);
  branch([R, [1.24, 2.08, -0.65], [1.87, 2.24, -0.97], [2.27, 2.12, -1.53]], 0.105, 0.023, 2);
  branch([T, [1.69, 3.03, 0.19], [1.86, 3.46, -0.08], [2.35, 3.91, -0.46]], 0.084, 0.026, 1);
  branch(
    [G, [-0.29, 2.98, -0.35], [-0.66, 3.32, -0.4], [-0.78, 3.93, -0.76], [-1.19, 4.42, -0.88], [-1.32, 4.75, -0.83]],
    0.135,
    0.034,
    2,
  );
  branch([[-0.66, 3.32, -0.4], [-1.13, 3.54, -0.86], [-1.21, 3.64, -1.49], [-1.73, 3.91, -1.95]], 0.065, 0.022, 2);
  branch([H, [0.88, 3.42, 0.49], [1.12, 3.93, 0.93], [1.48, 4.04, 1.44], [1.87, 4.12, 1.68]], 0.092, 0.032, 2);
  branch([J, [-0.17, 3.72, 0.37], [-0.58, 3.94, 0.92], [-0.98, 4.04, 1.51]], 0.08, 0.023, 2);
  branch([K, [1.2, 4.31, 0.18], [1.59, 4.71, 0.17], [1.99, 4.83, -0.24]], 0.073, 0.024, 2);
  branch([H, [0.67, 3.56, -0.76], [0.53, 3.95, -1.38], [0.86, 4.07, -2.02]], 0.088, 0.03, 2);
  branch([G, [-0.04, 2.82, -0.92], [-0.41, 3.02, -1.38], [-0.52, 3.13, -2.19]], 0.098, 0.025, 2);
  branch([F, [0.24, 2.42, 0.42], [0.13, 2.84, 0.98], [0.55, 3.11, 1.43], [0.92, 3.39, 2.02]], 0.095, 0.022, 2);
  branch([[0.13, 2.84, 0.98], [-0.45, 3.06, 1.43], [-0.77, 3.17, 1.89]], 0.057, 0.021, 1);
  branch([J, [0.26, 4.14, 0.12], [-0.16, 4.76, -0.04], [-0.43, 5.27, -0.16]], 0.091, 0.021, 2);

  // 十二条放射板根：从树干 y≈0.7 处扎向地面，末端贴地收细
  for (let i = 0; i < 12; i += 1) {
    const a = (i * TAU) / 12 + rnd() * 0.19;
    const r = between(0.81, 1.68);
    const p: Vec3[] = [[-0.291, 0.7, 0.071]];
    for (let j = 1; j <= 5; j += 1) {
      const t = j / 5;
      const x = A[0] + r * t * Math.cos(a + t * 0.32 + rnd() * 0.09);
      const z = r * t * Math.sin(a + t * 0.32 + rnd() * 0.09);
      p.push([x, floorY(x, z) + 0.19 * (1 - t) ** 2 - 0.032, z]);
    }
    branch(p, between(0.11, 0.191), 0.018, 0, 'root');
  }

  branch([[-1.84, 1.93, 0.67], [-1.96, 2.05, 1.11], [-2.39, 1.96, 1.51]], 0.041, 0.014, 1);
  branch([[-2.35, 2.09, 0.66], [-2.69, 2.2, 1.08], [-3.34, 1.76, 1.24]], 0.036, 0.013, 1);
  branch([[1.87, 2.24, -0.97], [2.54, 2.08, -0.63], [2.95, 1.89, -0.79]], 0.042, 0.016, 1);
  branch([[0.92, 3.39, 2.02], [1.34, 3.15, 2.35], [1.63, 2.95, 2.71]], 0.039, 0.011, 1);
  branch([[-1.8, 3.23, -0.1], [-2.29, 3.57, 0.51], [-2.81, 3.28, 0.82]], 0.054, 0.018, 1);
  branch([G, [0.419, 2.69, 0.27], [0.588, 2.782, 0.61], [0.71, 2.761, 0.91], [0.853, 2.817, 1.19]], 0.036, 0.007, 1);
}

// ---------------------------------------------------------------------------
// 骨架构建
// ---------------------------------------------------------------------------
export function buildMapleSkeleton(options: MapleSkeletonOptions = {}): MapleSkeleton {
  const detail = Math.max(0.2, Math.min(1, options.detail ?? 1));
  const full = detail >= 0.99;
  const woodLcg = createLcg(3025);
  const crownLcg = createLcg(3025 + 991);
  const limbs: MapleLimb[] = [];
  const leaders: MapleLeader[] = [];
  const shootLcg = crownLcg;

  function limb(points: Vec3[], radius: number, tip: number, seed: number, kind: MapleLimb['kind']): MapleLimb {
    const path: THREE.Vector3[] = [toThree(points[0])];
    for (let j = 0; j < points.length - 1; j += 1) {
      const a = points[max(0, j - 1)];
      const b = points[j];
      const c = points[j + 1];
      const d = points[min(points.length - 1, j + 2)];
      const steps = max(1, ceil(len(add(c, b, -1)) / 0.045));
      for (let n = 1; n <= steps; n += 1) {
        const u = n / steps;
        const t = u * u;
        const p: Vec3 = [0, 0, 0];
        for (let i = 0; i < 3; i += 1) {
          p[i] =
            b[i] +
            0.5 *
              ((c[i] - a[i]) * u +
                (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t +
                (3 * (b[i] - c[i]) + d[i] - a[i]) * t * u);
        }
        path.push(toThree(p));
      }
    }
    let total = 0;
    for (let j = 1; j < path.length; j += 1) total += path[j].distanceTo(path[j - 1]);

    const id = limbs.length;
    const junction: MapleLimb['junction'] = (() => {
      if (points[0][1] <= 0.8 || id === 0) return undefined;
      let best = Infinity;
      let host = 0;
      for (let s = 0; s < id; s += 1) {
        const other = limbs[s];
        for (let k = 0; k < other.path.length; k += 1) {
          const d = other.path[k].distanceToSquared(path[0]);
          if (d < best) {
            best = d;
            host = other.radiusAt(k / (other.path.length - 1));
          }
        }
      }
      if (sqrt(best) < 0.03 && host > 0 && 1.31 * radius > host * 0.86) {
        const fine = host < 0.042 && radius < 0.045;
        return {
          fine,
          radius: min(host * (fine ? 0.79 : 0.65), radius),
          length: min(0.23, (1.65 * radius) / max(total, 0.001)),
        };
      }
      return undefined;
    })();

    const radiusAt = (t: number): number => {
      let base = mixN(tip, radius, pow(max(0, 1 - t), 1.25));
      if (id === 0) {
        base *=
          1 +
          1.22 * exp(-t * 13) +
          0.156 * exp(-((t - 0.25) ** 2) * 410) -
          0.158 * sat((t - 0.264) * 24);
      } else {
        base *=
          1 +
          0.31 * exp(-t * 21) +
          0.099 * exp(-((t - 0.249) ** 2) * 230) -
          0.066 * sat((t - 0.27) * 14);
      }
      if (junction?.fine) {
        const taper = mixN(tip * 0.934, junction.radius, pow(max(0, 1 - t), 1.15));
        return taper * (1 + 0.025 * sin(t * 17) * sin(t * PI));
      }
      if (junction && t < junction.length) {
        const u = t / junction.length;
        base = mixN(junction.radius, base, u * (2 - u));
      }
      return base;
    };

    const result: MapleLimb = {
      id,
      path,
      total,
      radius,
      tip,
      seed,
      kind,
      bole: id === 0,
      junction,
      radiusAt,
    };
    limbs.push(result);
    return result;
  }

  function branch(
    path: Vec3[],
    r: number,
    tip = 0.02,
    buds = 0,
    kind: MapleLimb['kind'] = 'limb',
  ): void {
    const stem = limb(path, r * 0.78, tip * 0.58, woodLcg.rand() * 23, kind);
    for (let i = 0; i < buds; i += 1) {
      const k = path.length - 1 - min(i, path.length - 2);
      let idx = 0;
      let best = Infinity;
      for (let j = 0; j < stem.path.length; j += 1) {
        const d = stem.path[j].distanceToSquared(toThree(path[k]));
        if (d < best) {
          best = d;
          idx = j;
        }
      }
      leaders.push({
        stem,
        idx,
        axis: unit(add(path[k], path[k - 1], -1)),
        hue: woodLcg.rand(),
      });
    }
  }

  layOutBranches(branch, () => woodLcg.rnd(), (a, b) => woodLcg.between(a, b));

  // ---- 参考 crown.js：顶芽与错落侧芽长成小枝，小枝上对生叶片 ----
  const shoots: MapleShoot[] = [];
  const twigShoots: MapleShoot[] = [];

  function shoot(start: Vec3, axisIn: Vec3, length: number, radius: number, level: number, hue: number): void {
    const low = sat((2.32 - start[1]) / 1.08);
    const high = sat((start[1] - 4.64) * 0.84);
    const rise = axisIn[1] * (1 - 0.61 * high - 0.44 * low) + low * 0.375 - high * 0.17;
    const axis = unit([axisIn[0], rise, axisIn[2]]);
    const sideAxis = sideOf(axis);
    const bend = shootLcg.rnd() * 0.068;
    const weight = shootLcg.between(-0.023, 0.082);
    const steps = max(3, ceil(length / (level > 1 ? 0.039 : 0.034)));
    const nodes: Vec3[] = [start];
    const tint = shootLcg.between(0.215, 0.324);
    const phase = shootLcg.rand() * TAU;
    const tip = radius * (level === 0 ? 0.28 : 0.59);
    const young = 1 - sat((radius - 0.0015) / 0.006);
    const width = (t: number): number => mixN(tip, radius, 1 - t);
    const widths: number[] = [radius];
    for (let j = 1; j <= steps; j += 1) {
      const t = j / steps;
      const envelope = 4 * t * (1 - t);
      const offset =
        length * envelope * (bend + 0.019 * sin(t * 6.3 + phase) + 0.006 * sin(t * 14 - phase));
      const p = add(add(start, axis, length * t), sideAxis, offset);
      p[1] += length * envelope * (weight + 0.013 * sin(t * 9.6 + phase));
      const w = width((j - 0.5) / steps) * (0.735 + 0.066 * sin(phase + j * 1.72));
      const widthAtNode = w * (1 - 0.24 * young * t);
      nodes.push(p);
      widths.push(widthAtNode);
      void tint;
      void young;
    }
    let reach = 0;
    for (const n of nodes) reach = max(reach, Math.hypot(n[0], n[2]));
    const record: MapleShoot = { nodes: nodes.map(toThree), widths, level, hue, reach };
    twigShoots.push(record);
    // 参考中只有 0/1 级小枝带叶；2/3 级是承重枝梢，只留木质
    if (level < 2) shoots.push(record);
    if (level === 0) return;
    const n = full ? (level === 3 ? 4 : 3) : level === 3 ? 3 : level === 2 ? 2 : 1;
    for (let j = 0; j < n; j += 1) {
      const k =
        j === 0
          ? steps
          : max(1, Math.round(steps * (1 - ((j + shootLcg.between(-0.26, 0.26)) / n) * 0.91)));
      const tangent = unit(add(nodes[min(steps, k + 1)], nodes[k - 1], -1));
      const az = phase + j * 2.67 + shootLcg.rnd() * 0.33;
      const arm: Vec3 = [cos(az), shootLcg.between(-0.61, 0.38), sin(az)];
      const lateralArm = add(arm, tangent, -dot(arm, tangent));
      const d = unit(add(tangent, unit(lateralArm), j === 0 ? 0.23 : 1.27 + 0.44 * sin(az)));
      const lateral = length * shootLcg.between(0.5, 0.72) * (j === 0 ? 1.11 : 1);
      shoot(
        nodes[k],
        d,
        lateral,
        width(k / steps) * (j === 0 ? 0.92 : shootLcg.between(0.48, 0.69)),
        level - 1,
        hue + shootLcg.rnd() * 0.08,
      );
    }
  }

  for (const leader of leaders) {
    const { stem, idx, axis, hue } = leader;
    const path = stem.path;
    const at = fromThree(path[idx]);
    const interior = at[1] < 3.6 && Math.hypot(at[0], at[2]) < 1.65;
    const length = shootLcg.between(0.62, 0.873);
    const phase = TAU * shootLcg.rand();
    for (let j = 0; j < (interior ? 2 : 4); j += 1) {
      const k = max(1, idx - (j < 2 ? 0 : Math.round((j - 1) * shootLcg.between(3, 5))));
      const a = phase + j * 2.41 + shootLcg.rnd() * 0.41;
      const outward: Vec3 = [cos(a), shootLcg.between(-0.16, 0.69), sin(a)];
      const d = unit(add(mul(axis, j === 0 ? 1.34 : 0.71), outward, j === 0 ? 0.56 : 1));
      const r = min(0.018, stem.radiusAt(k / (path.length - 1)) * (j === 0 ? 0.84 : 0.63));
      shoot(
        fromThree(path[k]),
        d,
        length * shootLcg.between(0.72, 1.25) * (interior ? 0.54 : 1),
        r,
        interior ? 2 : 3,
        hue,
      );
    }
    if (!interior && shootLcg.rand() < 0.8) {
      const d = unit([
        axis[0] + shootLcg.rnd() * 0.64,
        shootLcg.between(-0.74, -0.08),
        axis[2] + shootLcg.rnd() * 0.64,
      ]);
      shoot(fromThree(path[max(1, idx - 3)]), d, shootLcg.between(0.51, 0.86), 0.009, 2, hue);
    }
  }

  // ---- 叶片锚点：对生叶对 + 短叶柄，五裂叶片按参考色彩公式上色 ----
  const anchors: MapleLeafAnchor[] = [];
  const response = (x: number): number => {
    const a = max(0, x - 0.018);
    return a < 0.67 ? a : 0.67 + (a - 0.67) / (1 + (a - 0.67) * 2.65);
  };

  for (const item of shoots) {
    const { nodes, level, hue } = item;
    const offset = shootLcg.rand() * TAU;
    const pairs = level ? 2 : full ? 4 + (shootLcg.rand() < 0.34 ? 1 : 0) : 2;
    for (let i = 0; i < pairs; i += 1) {
      const f = (0.23 + (0.77 * (i + shootLcg.between(0.48, 0.99))) / pairs) * (nodes.length - 1);
      const j = min(nodes.length - 2, floor(f));
      const pa = nodes[j];
      const pb = nodes[j + 1];
      const step = add(fromThree(pb), fromThree(pa), -1);
      const d = unit(step);
      const bud = add(fromThree(pa), step, f - j);
      for (let sign = 0; sign < 2; sign += 1) {
        const angle = offset + i * 1.57 + sign * PI + shootLcg.rnd() * 0.43;
        const dir = unit([
          cos(angle) + 0.45 * d[0],
          shootLcg.between(-1.05, 0.34) + d[1] * 0.31,
          sin(angle) + 0.45 * d[2],
        ]);
        const span = unit(cross(dir, [shootLcg.rnd() * 0.77, 1, shootLcg.rnd() * 0.8]));
        const size = shootLcg.between(0.047, 0.106);
        const L = size * shootLcg.between(0.19, 0.36);
        const stalk = unit(add(dir, UP, 0.28));
        const bladeBase = add(bud, stalk, L);
        const center = add(bladeBase, dir, size * 0.51);
        const normal = unit(cross(dir, span));

        // 参考 model.js 的 blade() 上色
        const [x, y, z] = center;
        const pigment = 0.72 + 0.22 * shootLcg.rand();
        const autumn = sat(hue + 0.24 * shootLcg.rnd() + 0.125 * (y - 3.7) + 0.056 * x - 0.08);
        const gold =
          sat(0.56 * autumn + 0.12 + 0.42 * noise2(x * 0.89 + z * 0.67, y * 1.47)) ** 2;
        const green = autumn < 0.065 && shootLcg.rand() < 0.113;
        const baseR = green ? 0.48 : 0.715 + shootLcg.rand() * 0.21;
        const baseG = green ? 0.335 : 0.125 + 0.263 * gold + shootLcg.rand() * 0.068;
        const baseB = green ? 0.067 : 0.073 + shootLcg.rand() * 0.051;
        const lightK = pigment * (1 + 0.1 * shootLcg.rnd());
        let r = baseR * lightK;
        let g = baseG * lightK;
        let b = baseB * lightK;

        // 参考 grow.js 的树冠调色：外层与受光面偏金，内层压深
        const lightNoise = 0.344 + 0.117 * noise2(x * 1.38 + z * 0.7, y * 1.06);
        const outer = sat((y - 2.8) * 0.22 + 0.084 * (x * x + z * z) - 0.19);
        const beam = 0.301 + outer * 0.074 + 1.026 * lightNoise;
        const canopy = noise2(x * 1.71 + z * 0.63, y * 1.64) + 0.31 * noise2(z * 3.5, y * 3.35);
        const fac = beam * (0.94 + 0.235 * canopy);
        const red = r * fac;
        const gg = g * fac;
        r = red * 1.002 + 0.086 + 0.119 * lightNoise;
        g = gg * (0.68 + 0.6 * lightNoise) + 0.082 * red + 0.039 + 0.15 * lightNoise * lightNoise;
        b = b * (0.32 + 0.49 * lightNoise) + 0.057 + 0.052 * red;

        // 全局响应曲线：保高光、暗部保留日光色
        const l = 0.24 * r + 0.67 * g + 0.09 * b;
        const satScale = 0.918 - 0.095 * sat((max(r, g, b) - min(r, g, b)) * 0.95);
        const cool = sat((0.32 - l) * 3.6);
        r = response((l + satScale * (r - l)) * 1.052 + 0.013);
        g = response((l + satScale * (g - l)) * 1.039 + 0.014 + 0.005 * cool);
        b = response((l + satScale * (b - l)) * 1.029 + 0.019 + 0.007 * cool);

        anchors.push({
          position: toThree(center),
          stem: toThree(bladeBase),
          dir: toThree(dir),
          span: toThree(span),
          normal: toThree(normal),
          size,
          phase: shootLcg.rand() * TAU,
          color: new THREE.Color(r, g, b),
          flex: canopyFlex(item.reach, y),
          hue,
        });
      }
    }
  }

  // 软件光栅已通过截断低层分叉把叶量降到约 1/4，这里不再抽稀
  const anchorsOut = anchors;

  // 包围盒（主干 + 主枝 + 叶）
  const minB = new THREE.Vector3(Infinity, Infinity, Infinity);
  const maxB = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const a of anchorsOut) {
    minB.min(a.position);
    maxB.max(a.position);
  }

  const twigs = twigShoots.filter((s) => (full ? s.level >= 1 : s.level >= 2)).length;
  return {
    limbs,
    shoots,
    twigShoots,
    leaders,
    anchors: anchorsOut,
    bounds: { min: minB, max: maxB },
    stats: { limbs: limbs.length, shoots: shoots.length, leaves: anchorsOut.length, twigs },
  };
}

// ---------------------------------------------------------------------------
// 树皮几何：主干/主枝/板根（带根部隆起与纵向沟槽）+ 小枝（细管）
// ---------------------------------------------------------------------------
export interface MapleWoodGeometry {
  geometry: THREE.BufferGeometry;
  triangles: number;
}

/**
 * 把所有木质部件合并成一张带属性网格：
 * - `uv` = (周向角 theta, 沿枝弧长 arc)，着色器按周期函数采样树皮；
 * - `aT` = 沿所在枝的比例 0..1；`aRadius` = 局部基半径；`aBole` = 是否主干；
 * - `aYoung` = 0 老树皮 / 1 当年生小枝；`aSeed` = 每根枝的随机种子。
 */
export function buildMapleWoodGeometry(skeleton: MapleSkeleton, detail = 1): MapleWoodGeometry {
  const full = detail >= 0.99;
  const positions: number[] = [];
  const uvs: number[] = [];
  const arcs: number[] = [];
  const ts: number[] = [];
  const radii: number[] = [];
  const boles: number[] = [];
  const youngs: number[] = [];
  const seeds: number[] = [];
  const indices: number[] = [];

  function ring(
    center: THREE.Vector3,
    U: THREE.Vector3,
    V: THREE.Vector3,
    radius: number,
    segments: number,
    thetaOffset: number,
    arc: number,
    t: number,
    baseRadius: number,
    bole: number,
    young: number,
    seed: number,
    radial: (theta: number) => number,
  ): number {
    const start = positions.length / 3;
    for (let m = 0; m <= segments; m += 1) {
      const theta = thetaOffset + (m / segments) * TAU;
      const r = radius * radial(theta);
      const cx = Math.cos(theta);
      const sx = Math.sin(theta);
      positions.push(
        center.x + (U.x * cx + V.x * sx) * r,
        center.y + (U.y * cx + V.y * sx) * r,
        center.z + (U.z * cx + V.z * sx) * r,
      );
      uvs.push(theta, arc);
      arcs.push(arc);
      ts.push(t);
      radii.push(baseRadius);
      boles.push(bole);
      youngs.push(young);
      seeds.push(seed);
    }
    return start;
  }

  // ---- 主干 / 主枝 / 板根 ----
  for (const limb of skeleton.limbs) {
    const path = limb.path;
    const n = path.length;
    if (n < 2) continue;
    const bole = limb.bole ? 1 : 0;
    const isRoot = limb.kind === 'root' ? 1 : 0;
    // 平行输运框架
    const U = new THREE.Vector3();
    const V = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const prevDir = new THREE.Vector3();
    const tangent = (i: number): THREE.Vector3 => {
      const a = path[max(0, i - 1)];
      const b = path[min(n - 1, i + 1)];
      return dir.copy(b).sub(a).normalize().clone();
    };
    const t0 = tangent(0);
    const s0 = sideOf([t0.x, t0.y, t0.z]);
    U.set(s0[0], s0[1], s0[2]);
    let arc = 0;
    const arcsAt: number[] = [0];
    for (let i = 1; i < n; i += 1) {
      arc += path[i].distanceTo(path[i - 1]);
      arcsAt.push(arc);
    }
    const maxRadius = limb.radiusAt(0);
    const segments = max(6, min(22, Math.round((TAU * maxRadius) / 0.055)));
    const seed = limb.seed;
    let startRing = -1;
    let prevRing = -1;
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      const r = limb.radiusAt(t);
      const d = arcsAt[i];
      const dirNow = tangent(i);
      if (i > 0) {
        // 平行输运：把上一帧的 U 投影到新法平面
        const axis = new THREE.Vector3().crossVectors(prevDir, dirNow);
        const sinA = axis.length();
        if (sinA > 1e-5) {
          axis.normalize();
          const angle = Math.asin(Math.min(1, sinA));
          U.applyAxisAngle(axis, angle);
        }
        U.addScaledVector(dirNow, -U.dot(dirNow)).normalize();
      }
      prevDir.copy(dirNow);
      V.crossVectors(dirNow, U).normalize();

      const radial = (theta: number): number => {
        if (isRoot) return 1 + 0.06 * sin(theta * 3 + d * 2.2 + seed) + 0.03 * sin(theta * 5 - d * 4 + seed);
        const twist = theta + 0.22 * d + 0.069 * sin(theta * 3 - d * 2 + seed) + 0.045 * sin(d * 4 + theta * 6);
        const flute = sin(twist * 6 + seed) + 0.49 * sin(twist * 11 + d) + 0.39 * sin(theta * 3 - d * 3);
        const amp = bole ? 0.048 + 0.145 * exp(-t * 11) : 0.045;
        const rib = sin(theta * 5 + 0.48 * sin(3 * theta + 2 * d) + d * 0.78 + seed);
        const ridge = pow(sat(0.56 + 0.48 * rib), 3);
        const collar = exp(-((d - 1.34) ** 2) * 12);
        const buttress = bole
          ? (ridge - 0.28) * (0.38 * exp(-t * 9) + 0.107 + 0.137 * collar)
          : 0.029 * ridge;
        return 1 + amp * flute + buttress;
      };

      const ringStart = ring(
        path[i],
        U,
        V,
        r,
        segments,
        0,
        d,
        t,
        r,
        bole,
        0,
        seed,
        radial,
      );
      if (startRing < 0) startRing = ringStart;
      if (prevRing >= 0) {
        const stride = segments + 1;
        for (let m = 0; m < segments; m += 1) {
          const a0 = prevRing + m;
          const a1 = prevRing + m + 1;
          const b0 = ringStart + m;
          const b1 = ringStart + m + 1;
          indices.push(a0, b0, a1, a1, b0, b1);
        }
      }
      prevRing = ringStart;
    }
  }

  // ---- 小枝：level>=1 的枝梢细管（level 0 的末梢亚像素，交给叶片读） ----
  for (const item of skeleton.twigShoots) {
    if (full ? item.level < 1 : item.level < 2) continue;
    const nodes = item.nodes;
    const n = nodes.length;
    if (n < 3) continue;
    const rings = min(10, max(3, n - 1));
    const segments = item.level >= 3 ? 5 : 4;
    const baseRadius = item.widths[0];
    const seed = item.hue * 23;
    let U = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    let prevDir = new THREE.Vector3();
    let prevRing = -1;
    let arc = 0;
    let prevPoint = nodes[0];
    for (let r = 0; r < rings; r += 1) {
      const f = (r / (rings - 1)) * (n - 1);
      const i0 = min(n - 2, floor(f));
      const frac = f - i0;
      const p = new THREE.Vector3().lerpVectors(nodes[i0], nodes[i0 + 1], frac);
      const w = item.widths[i0] + (item.widths[i0 + 1] - item.widths[i0]) * frac;
      const rr = max(0.0009, w);
      dir.copy(nodes[min(n - 1, i0 + 1)]).sub(nodes[max(0, i0)]).normalize();
      if (r === 0) {
        const s = sideOf([dir.x, dir.y, dir.z]);
        U.set(s[0], s[1], s[2]);
      } else {
        const axis = new THREE.Vector3().crossVectors(prevDir, dir);
        const sinA = axis.length();
        if (sinA > 1e-5) {
          axis.normalize();
          U.applyAxisAngle(axis, Math.asin(Math.min(1, sinA)));
        }
        U.addScaledVector(dir, -U.dot(dir)).normalize();
        arc += p.distanceTo(prevPoint);
      }
      prevDir.copy(dir);
      prevPoint = p;
      const V = new THREE.Vector3().crossVectors(dir, U).normalize();
      const ringStart = ring(
        p,
        U,
        V,
        rr,
        segments,
        0,
        arc,
        r / (rings - 1),
        rr,
        0,
        1,
        seed,
        () => 1,
      );
      if (prevRing >= 0) {
        const stride = segments + 1;
        for (let m = 0; m < segments; m += 1) {
          const a0 = prevRing + m;
          const a1 = prevRing + m + 1;
          const b0 = ringStart + m;
          const b1 = ringStart + m + 1;
          indices.push(a0, b0, a1, a1, b0, b1);
        }
      }
      prevRing = ringStart;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aArc', new THREE.Float32BufferAttribute(arcs, 1));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  geometry.setAttribute('aRadius', new THREE.Float32BufferAttribute(radii, 1));
  geometry.setAttribute('aBole', new THREE.Float32BufferAttribute(boles, 1));
  geometry.setAttribute('aYoung', new THREE.Float32BufferAttribute(youngs, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, triangles: indices.length / 3 };
}
