import * as THREE from 'three';
import { GOLDEN_ANGLE, TAU, clamp, lerp, smoothstep } from '../../../utils/math';
import { createSeededRandom } from '../../../utils/random';
import { sampleFoliage } from './foliage';
import { sampleCrownField } from './fieldSampling';
import {
  growRoot,
  pushFlutedRing,
  pushRootTube,
  type RootTubePath,
} from './rootSystem';
import type { ContourPoint } from '../../_shared/contour';
import type { TreeSegment, TreeSubject } from './types';

/**
 * 程序化树木几何（**保留资产**）：原 `src/scenes/memory-tree/treeGeometry.ts`。
 *
 * docs/17 改版时它曾从场景删除；现按「不丢弃耗时迭代」原则原样迁入
 * `subjects/flora/tree/`，收进 `createProceduralTreeSubject()` 复用接口。
 * 它仍是有效的程序化树形态生成器（v1–v6.1 的递归分叉 / 冠层穹顶 / 根颈板根），
 * 场景可自由选择它或剪影采集型 `createTreeSubject()`，不要再次删除。
 *
 * 程序化树木几何：**递归末端分叉 + 连续锥度 + 冠层穹顶约束**。
 *
 * 三代演进（每一代都是被渲染结果否掉之后才改的）：
 *
 *   v1  `TubeGeometry` 等粗圆棍 + 成对侧枝 + z≈0 平面 + 加法混合
 *       → "霓虹管 + 飘浮噪点"
 *   v2  连续锥度 + 黄金角三维分叉 + 不透明着色
 *       → 拓扑对了，但**比例错了**：主干 1:39、只有 88 个末梢、
 *         冠层 1144 个大点。读成"细铁丝网扎的一把绒球"。
 *   v3（本版）
 *
 * v3 修正的是**比例与密度**，不是形状：
 *   1. 主干半径按真实树的水力学比例给（高:径 ≈ 1:19），
 *      因为"树看起来像树"首先取决于粗细比，而不是分枝形状；
 *   2. 末梢数从 88 提到 ~480。冠层要读成**一团体积**，
 *      前提是末梢足够多、足够短，让它们自己在视觉上互相叠加；
 *   3. 冠层穹顶约束：枝条接近 `crownRadius` 时按越界量成比例回拉、
 *      接近 `crownTop` 时压制向上分量。没有这一层，顶端枝条会
 *      刺出画框，轮廓碎成锯齿；
 *   4. 向光性随层级衰减（`plagiotropy`）：越靠外的枝条越平。
 *      旧版每层都给同样的向上偏置，累积六层之后整个冠层被吹成扫帚。
 *
 * 三维分布靠**黄金角滚转**：每次分叉绕父枝轴旋转一个黄金角。
 *
 * 每段带 `aFlow`（0 = 根尖 → 1 = 冠梢）与 `aHeight`（世界 y）。
 * 前者驱动能量上行，后者让根系随深度沉入黑暗。
 *
 * v6.1：根系重做为平滑的根颈—板根—侧根系统（见 `growRoot`），
 * 管体新增周向坐标 `aAngle`（树皮纵向纤维纹理）与可选的截面椭圆化（板根的"肋"）。
 */

export interface TreeBuildOptions {
  seed?: number;
  /** 主干**裸高**：从基部到第一个分叉 */
  trunkHeight?: number;
  trunkRadius?: number;
  crownRadius?: number;
  crownTop?: number;
  /** 根系外展尺度基准：主根长度 = rootRadius · (1.05–1.6) */
  rootRadius?: number;
  /** 侧根代数（0 = 只有主根，1 = 主根 + 侧根，2 = 侧根再分根须） */
  rootDepth?: number;
  /** 顶部主枝数（周向均分） */
  limbCount?: number;
  /** 主枝递归层数；末梢数 ≈ limbCount × 2^branchDepth */
  branchDepth?: number;
  radialSegments?: number;
  /** 子枝长度比：越接近 1 冠层越舒展，越小越紧凑 */
  childLengthRatio?: number;
  /** 子枝半径比：0.707 = 截面积守恒（真实树接近这个值） */
  childRadiusRatio?: number;
  /** 地面高度函数（x, z → y）。树长在岛上时传入，根系才会贴着坡面并埋入土里 */
  ground?: (x: number, z: number) => number;
}

export interface TreeGeometryResult {
  geometry: THREE.BufferGeometry;
  /** 全部枝段（供冠层采样复用，避免重复遍历场景图） */
  segments: TreeSegment[];
  tips: THREE.Vector3[];
  rootOrigin: THREE.Vector3;
  /** 各条板根的方位角（弧度，atan2(z, x)）：火种要找"两根根之间的凹处"落脚 */
  rootAzimuths: number[];
  bounds: THREE.Box3;
}

interface Accum {
  positions: number[];
  normals: number[];
  flows: number[];
  heights: number[];
  /** 周向坐标（0..1，绕管一圈）：树皮 / 根的纵向纤维纹理靠它区分"脊"与"沟" */
  angles: number[];
  /** 每个顶点的截面半径（世界单位）：实体遮挡体按它区分粗枝与细枝（v7.3） */
  radii: number[];
  /** 是否属于"主干实体"（v7.3；程序化树全部为 0） */
  core: number[];
  /** 管轴切向（v8.10）：与 treeGeometry 共用树皮着色，纹理沿管轴走向 */
  axes: number[];
  /** 沿管弧长（v8.10）：与 aAngle 组成树皮的 (s, θ) 坐标 */
  arcs: number[];
  indices: number[];
  vertexCount: number;
}

const _dir = new THREE.Vector3();
const _n1 = new THREE.Vector3();
const _n2 = new THREE.Vector3();
const _up = new THREE.Vector3();
const _axis = new THREE.Vector3();

/** 追加一段锥形管（半径沿段连续插值）。根不用它——根是连续管，见 `pushRootTube` */
function pushTaperedSegment(
  acc: Accum,
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  flow0: number,
  flow1: number,
  radial: number,
): void {
  _dir.copy(b).sub(a);
  const len = _dir.length();
  if (len < 1e-5) return;
  _dir.divideScalar(len);

  _up.set(0, 1, 0);
  if (Math.abs(_dir.y) > 0.92) _up.set(1, 0, 0);
  _n1.crossVectors(_dir, _up).normalize();
  _n2.crossVectors(_dir, _n1).normalize();

  const base = acc.vertexCount;

  pushFlutedRing(acc, a, r0, flow0, 0, 0, radial, _n1, _n2, _dir, 0);
  pushFlutedRing(acc, b, r1, flow1, 0, 0, radial, _n1, _n2, _dir, len);
  acc.vertexCount += radial * 2;

  for (let i = 0; i < radial; i += 1) {
    const i0 = base + i;
    const i1 = base + ((i + 1) % radial);
    const j0 = base + radial + i;
    const j1 = base + radial + ((i + 1) % radial);
    // 绕序必须是 (a, a_next, b) 而不是 (a, b, a_next)。
    // 三角面法线 = (b - a) × (c - a)：取 (i0, j0, i1) 时，
    // (j0-i0) 沿轴向、(i1-i0) 沿切向，叉积 = dir × tangent = **-radial**，
    // 也就是法线朝内。FrontSide 会剔掉近壁、只留下内壁远侧，
    // 那里的顶点法线背对相机 → dot(N,V) < 0 → 菲涅尔恒为 1、
    // 兰伯特恒为 0。整棵树因此被同一层边缘光刷平，粗枝读成纸片。
    acc.indices.push(i0, i1, j0, i1, j1, j0);
  }
}

interface GrowContext {
  segments: TreeSegment[];
  tips: THREE.Vector3[];
  random: () => number;
  crownRadius: number;
  crownTop: number;
  /** 冠层起始高度（主干分叉处），用于按相对高度收窄冠幅 */
  crownBase: number;
  childLengthRatio: number;
  childRadiusRatio: number;
  /** 分叉序号：用于黄金角滚转，保证子枝不在同一平面 */
  serial: { n: number };
}

/**
 * 沿一个方向长出若干短段（带弯曲），返回途经点。
 *
 * `plagiotropy` 是**向光性衰减系数**：主枝强烈向上，末梢几乎水平。
 * 真实树的侧枝外层是横向伸展的（受光最优化），只有主枝朝上。
 * 旧版每层都用同一个向上偏置，六层累积后冠层被整体吹成扫帚形。
 */
function traceLimb(
  ctx: GrowContext,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  upwardBias: number,
  plagiotropy: number,
): THREE.Vector3[] {
  const { random, crownRadius, crownTop, crownBase } = ctx;
  const steps = 3;
  const points: THREE.Vector3[] = [origin.clone()];
  const cursor = origin.clone();
  const heading = dir.clone().normalize();
  // 冠幅外缘来自真实参考图采集的轮廓包络，不再是手写的 taper 公式。
  // 把枝条的绝对高度映射到轮廓的归一化高度（0 树基 → 1 树顶），
  // 查表得到该高度允许的最大半宽。冠层外形由此跟真实橡树一致。
  const crownSoftBase = crownRadius * 0.85;
  const crownHard = Math.max(0.001, crownRadius - crownSoftBase);

  for (let s = 0; s < steps; s += 1) {
    const t = (s + 1) / steps;
    // 向光性 + 梢部下垂：枝条是弧线而不是直线
    heading.y += upwardBias * plagiotropy * (1 - t * 0.35) + 0.01 * t;
    heading.x += (random() - 0.5) * 0.2;
    heading.z += (random() - 0.5) * 0.2;

    // 冠层穹顶：枝条接近 crownSoft 时把水平速度转成向上速度，
    // 沿穹顶爬升而不是被折回中心（扁盘）或继续横飞（螃蟹腿）。
    const nh = clamp(
      (cursor.y - crownBase) / Math.max(0.001, crownTop - crownBase),
      0,
      1,
    );
    // 收窄曲线：下半冠接近满宽、上半冠收圆。
    const taper = nh < 0.45
      ? 1.0 - 0.12 * (1.0 - nh / 0.45)
      : 1.0 - 0.58 * Math.pow(clamp((nh - 0.45) / 0.55, 0, 1), 1.4);
    const crownSoft = crownSoftBase * taper;

    const outward = Math.hypot(cursor.x, cursor.z);
    if (outward > crownSoft) {
      // 越界时把水平速度转成向上速度：枝条触到冠幅边界后沿穹顶爬升。
      const over = clamp((outward - crownSoft) / crownHard, 0, 1);
      const pull = over * 0.58;
      heading.x -= (cursor.x / outward) * pull;
      heading.z -= (cursor.z / outward) * pull;
      heading.y += over * 0.38;
      heading.normalize();
    }
    // 顶部软天花板：避免顶端枝条刺出画框。触发高度低、强度适中。
    if (cursor.y > crownTop - 2.2) {
      heading.y -= clamp((cursor.y - (crownTop - 2.2)) / 2.2, 0, 1) * 0.75;
    }

    heading.normalize();
    cursor.addScaledVector(heading, length / steps);
    points.push(cursor.clone());
  }

  return points;
}

/**
 * 递归分叉：在**末端**分成两枝，长度与半径逐级收缩。
 *
 * 这是真树的生长方式。v1 把子枝挂在父枝 72% 处、张角很小，
 * 视觉上根本不"分叉"——只是长棍末端顶着一团点。
 */
function growLimb(
  ctx: GrowContext,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  radius: number,
  depth: number,
  maxDepth: number,
  baseFlow: number,
): void {
  const { random } = ctx;
  const depthFrac = maxDepth > 0 ? depth / maxDepth : 0;
  // 主枝向上 0.14，末梢几乎水平。旧版给 0.22 并在每一层重复施加，
  // 六层累积之后主枝在第一段就转成垂直，整个冠层变成一圈竖弧。
  const upwardBias = 0.08 + 0.08 * depthFrac;
  const plagiotropy = 0.45 + 0.45 * depthFrac;

  const points = traceLimb(ctx, origin, dir, length, upwardBias, plagiotropy);

  // flow = 从主干基部算起的**绝对路径长度**。
  // v2 用过"按层级压缩的归一化区间"，结果大量细枝挤在同一个 flow 值上，
  // 能量脉冲会把一整片枝梢同时点亮，读成一团团光斑而不是一道上行的波。
  const endRadius = radius * (1 - (1 - ctx.childRadiusRatio) * 0.9);
  const stepLen = length / (points.length - 1);
  for (let s = 0; s < points.length - 1; s += 1) {
    const t0 = s / (points.length - 1);
    const t1 = (s + 1) / (points.length - 1);
    ctx.segments.push({
      a: points[s],
      b: points[s + 1],
      r0: radius + (endRadius - radius) * t0,
      r1: radius + (endRadius - radius) * t1,
      flow0: baseFlow + stepLen * s,
      flow1: baseFlow + stepLen * (s + 1),
    });
  }

  const tip = points[points.length - 1];
  if (depth <= 0) {
    ctx.tips.push(tip.clone());
    return;
  }

  // 末端分两叉
  const heading = _dir.copy(tip).sub(points[points.length - 2]).normalize();
  _up.set(0, 1, 0);
  if (Math.abs(heading.y) > 0.92) _up.set(1, 0, 0);
  _n1.crossVectors(heading, _up).normalize();
  _n2.crossVectors(heading, _n1).normalize();

  // 张角随层级收窄：外层枝条更"抱团"，冠层才有团块感而不是放射状
  const spread = 0.18 + random() * 0.08 + depthFrac * 0.10;
  const childLength = length * (ctx.childLengthRatio + (random() - 0.5) * 0.05);
  const childRadius = radius * ctx.childRadiusRatio;

  for (let c = 0; c < 2; c += 1) {
    // 绕父轴的滚转用黄金角递进，子枝自然错落到三维空间
    ctx.serial.n += 1;
    const roll = ctx.serial.n * GOLDEN_ANGLE + (random() - 0.5) * 0.35;
    _axis.copy(_n1).multiplyScalar(Math.cos(roll)).addScaledVector(_n2, Math.sin(roll));

    const childDir = heading.clone().applyAxisAngle(_axis, (c === 0 ? 1 : -1) * spread);
    // 少量向上修正，避免分叉后整体下垂
    childDir.y += 0.05;
    childDir.normalize();

    growLimb(
      ctx,
      tip.clone(),
      childDir,
      childLength,
      childRadius,
      depth - 1,
      maxDepth,
      baseFlow + length,
    );
  }
}

export function buildTree(options: TreeBuildOptions = {}): TreeGeometryResult {
  const {
    seed = 20261214,
    trunkHeight = 2.4,
    trunkRadius = 0.26,
    crownRadius = 2.85,
    crownTop = 6.4,
    rootRadius = 1.5,
    rootDepth = 1,
    limbCount = 5,
    branchDepth = 6,
    radialSegments = 9,
    childLengthRatio = 0.76,
    childRadiusRatio = 0.66,
    ground = () => 0,
  } = options;

  const random = createSeededRandom(seed);
  const segments: TreeSegment[] = [];
  const tips: THREE.Vector3[] = [];
  const ctx: GrowContext = {
    segments,
    tips,
    random,
    crownRadius,
    crownTop,
    crownBase: trunkHeight,
    childLengthRatio,
    childRadiusRatio,
    serial: { n: 0 },
  };

  // ---- 主干：略带弧度的斜干（顶部偏 +x 约 0.23，约 5.6°） ----
  // 旧版主干笔直，近景里就是一根管子；斜得太狠（约 9°）又像要倒。
  // 现在是"站稳但有性格"：C 形弧线 + 连续锥度，任何角度都不是一条竖轴。
  // 12 段（v6.1）：根颈外扩（exp(−t·9)）需要足够的采样才是一段光滑的"裙"，
  // 8 段时外扩只会落成两截折线。
  const trunkSteps = 12;
  const trunkPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= trunkSteps; i += 1) {
    const t = i / trunkSteps;
    trunkPoints.push(
      new THREE.Vector3(
        Math.sin(t * 1.2) * 0.2 + t * t * 0.04,
        t * trunkHeight,
        (Math.cos(t * 1.1) - 1) * 0.1,
      ),
    );
  }
  // 锥度 0.62 + **根颈外扩**（v6.1：0.32·exp(−t·9)，基部 1.32 倍 → 0.6 m 内回落到正常粗细）。
  // 真实的根颈是主干本身在贴地一段向外张开成"裙"，板根从这段裙上分出去；
  // 旧版只给 0.15 倍，结果 9 条根像是从一根细圆柱侧面插出来的。
  // 但不能做成"灯罩式"的圆锥裙摆（那样像套了一圈喇叭），所以指数衰减要快。
  const trunkTaper = 0.62;
  const rAt = (t: number) =>
    trunkRadius * (1 + 0.32 * Math.exp(-t * 9)) * (1 - t * trunkTaper);
  for (let i = 0; i < trunkPoints.length - 1; i += 1) {
    const t0 = i / (trunkPoints.length - 1);
    const t1 = (i + 1) / (trunkPoints.length - 1);
    segments.push({
      a: trunkPoints[i],
      b: trunkPoints[i + 1],
      r0: rAt(t0),
      r1: rAt(t1),
      flow0: t0 * trunkHeight,
      flow1: t1 * trunkHeight,
    });
  }

  const upperTrunkRadius = trunkRadius * (1 - trunkTaper);

  /** 沿主干取 t 处的点（x/y/z 都跟着主干弯曲走，否则低层主枝会从弯干外悬空发出） */
  const trunkPointAt = (t: number): THREE.Vector3 => {
    const f = clamp(t, 0, 1) * (trunkPoints.length - 1);
    const i0 = Math.min(trunkPoints.length - 2, Math.floor(f));
    return trunkPoints[i0].clone().lerp(trunkPoints[i0 + 1], f - i0);
  };

  // ---- 主枝：三层错落，仰角从平展到收顶 ----
  // 同一高度、同一仰角的一圈主枝（v3）在近景里是一把对称的"许愿骨"。
  // 现在分三层：低层平展铺开（lift 0.40，约 22°）、中层斜出、顶层收顶（lift 0.95）；
  // 每层再叠随机的仰角与长度扰动，任何角度都数不出"一模一样的两根枝"。
  const primaryRadius = upperTrunkRadius * 0.80;
  const pathSum = (1 - Math.pow(childLengthRatio, branchDepth + 1)) / (1 - childLengthRatio);
  const reach = Math.hypot(crownRadius * 0.78, crownTop - trunkHeight) * 1.02;
  const primaryLength = (reach / pathSum) * 0.92;

  const ringCount = Math.max(3, Math.round(limbCount / 3));
  const topRings = [
    { t: 0.5, count: ringCount, roll: 0.4, radiusScale: 1.0, lengthScale: 1.0, lift: 0.4 },
    { t: 0.75, count: ringCount, roll: 1.9, radiusScale: 0.9, lengthScale: 0.95, lift: 0.62 },
    {
      t: 1.0,
      count: Math.max(2, limbCount - ringCount * 2),
      roll: 3.2,
      radiusScale: 0.82,
      lengthScale: 0.88,
      lift: 0.95,
    },
  ];
  for (const ring of topRings) {
    // 错层：起点沿主干高度错开，x/z 跟着主干弯曲走
    const ringOrigin = trunkPointAt(ring.t);
    for (let i = 0; i < ring.count; i += 1) {
      // 方位同样用黄金角递进（层间再加一个起始偏移），避免"每层等分圆周"
      // 在某个视角恰好投影成左右对称的一把扇子。
      const azimuth = ring.roll + i * GOLDEN_ANGLE + (random() - 0.5) * 0.4;
      // 仰角：层间由平展到收顶，层内再抖动
      const lift = ring.lift + (random() - 0.5) * 0.22;
      const dir = new THREE.Vector3(
        Math.cos(azimuth) * 0.94,
        lift,
        Math.sin(azimuth) * 0.94,
      ).normalize();
      growLimb(
        ctx,
        ringOrigin,
        dir,
        primaryLength * ring.lengthScale * (0.66 + random() * 0.42),
        primaryRadius * ring.radiusScale,
        branchDepth,
        branchDepth,
        ring.t * trunkHeight,
      );
    }
  }

  // ---- 副主枝：沿主干交错螺旋分布 ----
  // 真树没有"同一高度的轮生枝条"，只有因为缩短节间距离而**看似**轮生的芽。
  // 副枝数跟随 limbCount：相邻两条高度差 0.08–0.12，
  // 方向角每次推进 137.5°（黄金角），彻底破坏"伞骨"感。
  const scaffoldCount = limbCount + 1;
  for (let i = 0; i < scaffoldCount; i += 1) {
    const t = 0.18 + (i / (scaffoldCount - 1)) * 0.45;
    const idx = Math.min(trunkPoints.length - 2, Math.floor(t * (trunkPoints.length - 1)));
    const origin = trunkPoints[idx].clone();
    const azimuth = i * GOLDEN_ANGLE + (random() - 0.5) * 0.3;
    // 越低越仰：低处副枝必须先向上走，再展开，否则会横飞成前景电缆。
    const lift = 0.68 + t * 0.20;
    const dir = new THREE.Vector3(
      Math.cos(azimuth) * 1.0,
      lift,
      Math.sin(azimuth) * 1.0,
    ).normalize();
    // 半径随高度衰减
    const scale = 0.32 + t * 0.26;
    growLimb(
      ctx,
      origin,
      dir,
      primaryLength * scale * (0.88 + random() * 0.1),
      primaryRadius * scale * 0.55,
      branchDepth - (i % 2 === 0 ? 1 : 2),
      branchDepth,
      t * trunkHeight,
    );
  }

  // ---- 冠心补枝：填住冠层中心 ----
  // 顶部两层主枝 + 螺旋副枝都向外放射，冠心（半径 < 1 的上半部）细枝稀少，
  // 逆光时中央会透出一块黑，读成"空心鸟笼"。这几条枝近乎垂直、较短，
  // 专门在冠心生成一簇细枝；雾层随细枝采样，中心自然被填实。
  const heartCount = 5;
  for (let i = 0; i < heartCount; i += 1) {
    const t = 0.68 + (i / heartCount) * 0.26;
    const idx = Math.min(trunkPoints.length - 2, Math.floor(t * (trunkPoints.length - 1)));
    const origin = trunkPoints[idx].clone();
    const azimuth = i * GOLDEN_ANGLE + 0.5;
    const dir = new THREE.Vector3(
      Math.cos(azimuth) * 0.32,
      1.0,
      Math.sin(azimuth) * 0.32,
    ).normalize();
    growLimb(
      ctx,
      origin,
      dir,
      primaryLength * (0.42 + random() * 0.1),
      primaryRadius * 0.34,
      branchDepth - 1,
      branchDepth,
      t * trunkHeight,
    );
  }

  // ---- 根系（v6.1）：平滑根颈—板根—侧根系统，贴着岛面外展、末段入土 ----
  // 主根 9 条：方位角黄金角递进（等分圆周会左右对称，读成"章鱼腿"），
  // 从主干根颈（0.12–0.38 m 高）平滑下落到地面，再贴地外展；
  // 每条主根斜出 1–2 条侧根，侧根再分根须（rootDepth 为侧根代数）。
  // 根部 flow 为负（根颈 0 → 根尖最负），归一化时单独映射到 0–0.16。
  const rootOrigin = trunkPoints[0].clone();
  const rootCount = 9;
  const rootAzimuths: number[] = [];
  const rootPaths: RootTubePath[] = [];
  const rootGenerations = Math.max(0, Math.round(rootDepth));
  for (let i = 0; i < rootCount; i += 1) {
    const azimuth = i * GOLDEN_ANGLE + (random() - 0.5) * 0.5;
    rootAzimuths.push(azimuth);
    const cos = Math.cos(azimuth);
    const sin = Math.sin(azimuth);
    // 根颈高度：真实树木的板根从主干基部一段高度内长出，而不是集中在同一点
    const startT = 0.03 + random() * 0.1;
    const axis = trunkPointAt(startT);
    const trunkR = rAt(startT);
    // 起点略微埋进主干表面（管体一半在主干内），衔接处不留缝
    const origin = new THREE.Vector3(
      axis.x + cos * trunkR * 0.78,
      axis.y,
      axis.z + sin * trunkR * 0.78,
    );
    // 主根长度 0.89–1.36（rootRadius = 0.85 为尺度基准），根尖落点约在半径 1.1–1.6，
    // 仍在岛面范围内；根颈粗度 0.34–0.46 倍主干半径（≈0.08–0.11），
    // 配合根颈外扩（×1.22）读成"肋"，不再是细铁丝。
    const length = rootRadius * (1.05 + random() * 0.55);
    const rStart = trunkRadius * (0.34 + random() * 0.12);
    growRoot(
      segments,
      rootPaths,
      random,
      ground,
      origin,
      azimuth,
      length,
      rStart,
      rootGenerations,
      0,
      {
        embed: 0.42 + random() * 0.34,
        archAmp: random() < 0.4 ? 0.025 + random() * 0.045 : 0,
        fluteBase: 0.28 + random() * 0.1,
        sGround: 0.26 + random() * 0.12,
      },
    );
  }

  // ---- flow 归一化：根系 0–0.16（根尖 → 根颈），主干基部 0.16 → 冠梢 1.0 ----
  // 根与树分开映射：根系的长短、分叉代数变化不会挤占主干与冠层的 flow 区间，
  // 着色器里 rootCarry（0.16→0.26）与 litGate（0.18→0.30）的阈值因此始终落在
  // "根颈 → 主干基部"上，波前不会因为根变长而跑到根上去。
  const ROOT_FLOW_TOP = 0.16;
  let minRootFlow = 0;
  let maxTreeFlow = 1e-6;
  for (const seg of segments) {
    if (seg.root) {
      minRootFlow = Math.min(minRootFlow, seg.flow0, seg.flow1);
    } else {
      maxTreeFlow = Math.max(maxTreeFlow, seg.flow0, seg.flow1);
    }
  }
  const rootSpan = Math.max(1e-6, -minRootFlow);
  for (const seg of segments) {
    if (seg.root) {
      seg.flow0 = ROOT_FLOW_TOP * (1 + seg.flow0 / rootSpan);
      seg.flow1 = ROOT_FLOW_TOP * (1 + seg.flow1 / rootSpan);
    } else {
      seg.flow0 = ROOT_FLOW_TOP + (1 - ROOT_FLOW_TOP) * (seg.flow0 / maxTreeFlow);
      seg.flow1 = ROOT_FLOW_TOP + (1 - ROOT_FLOW_TOP) * (seg.flow1 / maxTreeFlow);
    }
  }
  // 连续根管用同一套映射（路径 flow 与根段的原始值同源）
  for (const path of rootPaths) {
    for (let i = 0; i < path.flows.length; i += 1) {
      path.flows[i] = ROOT_FLOW_TOP * (1 + path.flows[i] / rootSpan);
    }
  }

  // ---- 合批 ----
  const acc: Accum = {
    positions: [],
    normals: [],
    flows: [],
    heights: [],
    angles: [],
    radii: [],
    core: [],
    axes: [],
    arcs: [],
    indices: [],
    vertexCount: 0,
  };
  for (const seg of segments) {
    // 根由下面的连续管负责（分段管会在弯曲处叠出环纹）
    if (seg.root) continue;
    pushTaperedSegment(acc, seg.a, seg.b, seg.r0, seg.r1, seg.flow0, seg.flow1, radialSegments);
  }
  for (const path of rootPaths) {
    pushRootTube(acc, path, radialSegments);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(acc.flows, 1));
  geometry.setAttribute('aHeight', new THREE.Float32BufferAttribute(acc.heights, 1));
  geometry.setAttribute('aAngle', new THREE.Float32BufferAttribute(acc.angles, 1));
  geometry.setAttribute('aRadius', new THREE.Float32BufferAttribute(acc.radii, 1));
  geometry.setAttribute('aCore', new THREE.Float32BufferAttribute(acc.core, 1));
  if (acc.axes.length === acc.positions.length) {
    geometry.setAttribute('aAxis', new THREE.Float32BufferAttribute(acc.axes, 3));
  }
  if (acc.arcs.length === acc.positions.length / 3) {
    geometry.setAttribute('aArc', new THREE.Float32BufferAttribute(acc.arcs, 1));
  }
  geometry.setIndex(acc.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const bounds = geometry.boundingBox?.clone() ?? new THREE.Box3();

  return { geometry, segments, tips, rootOrigin, rootAzimuths, bounds };
}

export interface ProceduralTreeSubjectOptions extends TreeBuildOptions {
  /** 场主体外轮廓（供冠层体积雾采样；缺省时 sampleCrownField 返回空集） */
  contour?: readonly ContourPoint[];
}

/**
 * 创建旧的程序化树 subject（保留资产）。
 *
 * 与剪影采集型 subject 实现同一个 TreeSubject 契约：
 * - 形态来自 buildTree() 的递归分叉参数（docs/14-16 记录的全套迭代）；
 * - 可注入 ground 回调（贴地根系）与外轮廓（冠层雾采样）；
 * - 不依赖任何 scene，可被其它场景复用。
 */
export function createProceduralTreeSubject(
  options: ProceduralTreeSubjectOptions = {},
): TreeSubject {
  const { contour = [], ...buildOptions } = options;
  const tree = buildTree(buildOptions);
  const bounds = tree.bounds;
  const height = bounds.max.y - bounds.min.y;
  const halfWidth = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x));
  return {
    id: 'procedural-tree',
    geometry: tree.geometry,
    segments: tree.segments,
    bounds,
    height,
    halfWidth,
    crownBaseY: options.trunkHeight ?? 2.4,
    trunkBase: tree.rootOrigin,
    sampleFoliage(random, foliageOptions) {
      return sampleFoliage(tree.segments, random, foliageOptions);
    },
    sampleCrownField(random, fieldOptions) {
      if (contour.length === 0) {
        return {
          positions: new Float32Array(0),
          phases: new Float32Array(0),
          flows: new Float32Array(0),
          count: 0,
        };
      }
      return sampleCrownField(contour, fieldOptions, random);
    },
    dispose() {
      tree.geometry.dispose();
    },
  };
}
