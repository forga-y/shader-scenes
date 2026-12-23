import { createSeededRandom } from '../../../utils/random';
import type { CrystalSpec } from './geometry';

/**
 * 羽状霜枝语法（确定性，单套规则）。
 *
 * 真实窗霜不是「许多完整六臂雪花」也不是「五种互不相干的图标」，而是贴附在冷玻璃上、
 * 从划痕 / 冷边成核并沿表面蔓延的羽状凝华。本模块生成「一条晶膜枝从何处、朝哪、
 * 以怎样的弯曲长」；每条枝是一整条连续路径（不是短段拼接），几何编译成连续的
 * 柳叶晶膜带，微距下没有分段接缝。
 *
 * 一条霜枝 = 一条缓慢蜿蜒、逐级收细的主轴 + 沿主轴交替长出、长度呈羽状包络的
 * 一级羽枝 + 羽枝上的三级微刺。每段枝的出生时刻都由母枝尖端到达该处的时间反解
 * （gEase = 1-(1-g)^2 的逆），因此侧枝绝不先于母枝出现；结构与时序一次生成，
 * 播放 / 回退 / seek 只改一个全局进度 uniform。
 */

export interface FrostBranch {
  /** 枝基点（晶面局部坐标，核在原点） */
  x0: number;
  y0: number;
  /** 初始生长方向角（弧度） */
  dir: number;
  /** 枝长（世界单位） */
  length: number;
  /** 基部半宽（世界单位） */
  radius: number;
  /** 面内蜿蜒：(幅度比例, 频率, 相位)；位移 = amp·sin(t·freq+phase)·t·length */
  bend: [number, number, number];
  /** 相对该霜枝的出生进度与生长时长 */
  birth: number;
  grow: number;
  /** 0 主轴 / 1 一级羽枝 / 2 三级微刺 */
  depth: number;
  /** 色调抖动 0..1 */
  tone: number;
}

const SIDE_ANGLE = 1.02; // ~58.5°，真实霜枝的典型分叉角

function clampTiming(birth: number, grow: number): [number, number] {
  const b = Math.min(Math.max(birth, 0), 0.95);
  const g = Math.max(0.025, Math.min(grow, 1 - b));
  return [b, g];
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** 顶点着色器 gEase = 1-(1-g)^2 的逆：枝尖端到达弧长比例 t 时的生长进度 g */
function easeInv(t: number): number {
  return 1 - Math.sqrt(Math.max(0, 1 - Math.min(1, Math.max(0, t))));
}

/** 枝上弧长比例 t 处的中心点坐标与切向角（与顶点着色器的弯曲公式严格一致） */
function pointOn(branch: FrostBranch, t: number): { x: number; y: number; dir: number } {
  const [amp, freq, phase] = branch.bend;
  const off = amp * Math.sin(t * freq + phase) * t * branch.length;
  const slope = amp * (freq * Math.cos(t * freq + phase) * t + Math.sin(t * freq + phase));
  const c = Math.cos(branch.dir);
  const s = Math.sin(branch.dir);
  return {
    x: branch.x0 + c * branch.length * t - s * off,
    y: branch.y0 + s * branch.length * t + c * off,
    dir: branch.dir + Math.atan(slope),
  };
}

/**
 * 生成一株羽状霜枝的全部枝路径。
 * `birth / grow` 相对该霜枝自身，全局出生由 `spec.birth` 在几何编译时写入。
 */
export function buildFrostFrond(spec: CrystalSpec): FrostBranch[] {
  const rng = createSeededRandom(spec.seed);
  const R = spec.radius;
  const detail = Math.max(0.4, spec.detail ?? 1);
  const coarse = spec.coarse === true;
  const axes = Math.max(1, spec.arms ?? 1);
  const spread = spec.spread ?? 0;
  const curve = spec.curve ?? 0.16;
  const branches: FrostBranch[] = [];

  const push = (branch: FrostBranch): void => {
    const [birth, grow] = clampTiming(branch.birth, branch.grow);
    branches.push({ ...branch, birth, grow });
  };

  for (let a = 0; a < axes; a += 1) {
    const fanFrac = axes > 1 ? a / (axes - 1) - 0.5 : 0;
    const baseDir = fanFrac * spread + (rng() - 0.5) * 0.08;
    const axisLen = R * (0.86 + 0.14 * rng()) * (1 - 0.22 * Math.abs(fanFrac));
    const axisR = spec.thickness * (0.85 + 0.25 * rng());
    const mainBirth = 0.006 + 0.012 * rng() + a * 0.018;
    const mainGrow = 0.34 + 0.08 * rng();
    const mainBend: [number, number, number] = [
      curve * (rng() < 0.5 ? 1 : -1),
      1.2 + rng() * 0.7,
      rng() * Math.PI * 2,
    ];
    const main: FrostBranch = {
      x0: 0,
      y0: 0,
      dir: baseDir,
      length: axisLen,
      radius: axisR,
      bend: mainBend,
      birth: mainBirth,
      grow: mainGrow,
      depth: 0,
      tone: rng(),
    };
    push(main);

    // 一级羽枝：沿主轴交替分出，但疏密、长度、角度都有真实凝华的参差，
    // 不做等距对称的「羽毛图标」——局部成簇、偶有缺口、长短起伏
    const sideCount = Math.max(3, Math.round((coarse ? 14 : 56) * detail));
    const clusterPhase = rng() * Math.PI * 2;
    let flip = rng() < 0.5 ? 1 : -1;
    for (let j = 0; j < sideCount; j += 1) {
      const u = j / Math.max(1, sideCount - 1);
      const t = 0.05 + 0.91 * u + (rng() - 0.5) * 0.026;
      if (rng() < 0.07) continue; // 自然缺口，打破严格等距
      const node = pointOn(main, t);
      flip = rng() < 0.84 ? -flip : flip; // 多数交替，偶尔同侧成簇
      const sideAngle = SIDE_ANGLE + (rng() - 0.5) * 0.34;
      const sAngle = node.dir + flip * sideAngle;
      const env = Math.pow(Math.max(0, 1 - t), 0.5) * smoothstep01(0.0, 0.14, t);
      // 局部簇状起伏：低频正弦 + 随机，让羽缘参差而非光滑曲线
      const cluster = 0.72 + 0.34 * Math.sin(u * 17.0 + clusterPhase) + (rng() - 0.5) * 0.42;
      const sLen = R * (0.22 + 0.1 * rng()) * env * Math.max(0.35, cluster);
      if (sLen < R * 0.012) continue;
      const sRad = Math.max(axisR * 0.28, axisR * (1 - 0.7 * t) * 0.68) * (0.8 + 0.4 * rng());
      const sBirth = mainBirth + mainGrow * easeInv(t) + 0.004 + 0.006 * rng();
      const sGrow = 0.085 + 0.055 * rng();
      const side: FrostBranch = {
        x0: node.x,
        y0: node.y,
        dir: sAngle,
        length: sLen,
        radius: sRad,
        bend: [(0.04 + 0.06 * rng()) * flip, 1.6 + rng() * 1.2, rng() * Math.PI * 2],
        birth: sBirth,
        grow: sGrow,
        depth: 1,
        tone: rng(),
      };
      push(side);

      // 三级微刺：沿一级羽枝再分出更细更短的羽刺，形成蓬松的真实霜缘
      if (!coarse && sLen > R * 0.035) {
        const barbCount = Math.max(4, Math.round((9 + 6 * rng()) * Math.min(1.3, detail)));
        let bSign = flip;
        for (let m = 0; m < barbCount; m += 1) {
          const s = 0.08 + 0.88 * (m / Math.max(1, barbCount - 1)) + (rng() - 0.5) * 0.035;
          bSign = rng() < 0.86 ? -bSign : bSign;
          const bNode = pointOn(side, s);
          const bAngle = bNode.dir + bSign * (SIDE_ANGLE + (rng() - 0.5) * 0.28);
          const bEnv = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, s))), 0.55);
          const bLen = sLen * (0.17 + 0.13 * rng()) * bEnv;
          push({
            x0: bNode.x,
            y0: bNode.y,
            dir: bAngle,
            length: bLen,
            radius: sRad * 0.58 * (0.75 + 0.5 * rng()),
            bend: [0.05 * bSign * rng(), 2.0, rng() * Math.PI * 2],
            birth: sBirth + sGrow * easeInv(s) + 0.003,
            grow: 0.055 + 0.035 * rng(),
            depth: 2,
            tone: rng(),
          });
        }
      }
    }
  }

  return branches;
}
