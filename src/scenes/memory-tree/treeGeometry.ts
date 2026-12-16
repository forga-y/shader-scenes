import * as THREE from 'three';
import { GOLDEN_ANGLE, TAU, clamp, lerp, smoothstep } from '../../utils/math';
import { createSeededRandom } from '../../utils/random';

/**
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

export interface TreeSegment {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r0: number;
  r1: number;
  flow0: number;
  flow1: number;
  /** 是否属于根系（flow 归一化时根系与主干分开映射，见 buildTree 末尾） */
  root?: boolean;
}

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
  indices: number[];
  vertexCount: number;
}

const _dir = new THREE.Vector3();
const _n1 = new THREE.Vector3();
const _n2 = new THREE.Vector3();
const _up = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _pos = new THREE.Vector3();

/**
 * 追加一圈截面顶点。
 *
 * 截面：R(θ) = r·(1 + flute·cos2θ + 0.35·flute·cos(3θ + phase))
 * cos2θ 让根颈横向（n1 方向）展宽、纵向收窄，读成"肋"而不是圆管；
 * 三次谐波只给一点不规则起伏，避免每条根都是同一个椭圆。
 * 法线取截面曲线的真实法线 ∝ R·e − R'·e'（e = cosT·n1 + sinT·n2，e' = −sinT·n1 + cosT·n2）；
 * flute = 0 时退化为径向法线，与旧版完全一致。
 */
function pushRing(
  acc: Accum,
  center: THREE.Vector3,
  radius: number,
  flow: number,
  flute: number,
  phase: number,
  radial: number,
  n1: THREE.Vector3,
  n2: THREE.Vector3,
): void {
  const lobes = 0.35 * flute;
  for (let i = 0; i < radial; i += 1) {
    const t = (i / radial) * TAU;
    const cosT = Math.cos(t);
    const sinT = Math.sin(t);
    const rr = radius * (1 + flute * Math.cos(2 * t) + lobes * Math.cos(3 * t + phase));
    const dR = radius * (-2 * flute * Math.sin(2 * t) - 3 * lobes * Math.sin(3 * t + phase));
    _pos.copy(n1).multiplyScalar(cosT * rr).addScaledVector(n2, sinT * rr);
    acc.positions.push(center.x + _pos.x, center.y + _pos.y, center.z + _pos.z);
    const nx = rr * cosT + dR * sinT;
    const ny = rr * sinT - dR * cosT;
    _radial.copy(n1).multiplyScalar(nx).addScaledVector(n2, ny).normalize();
    acc.normals.push(_radial.x, _radial.y, _radial.z);
    acc.flows.push(flow);
    acc.heights.push(center.y);
    acc.angles.push(i / radial);
  }
}

/** 追加一段锥形管（半径沿段连续插值）。根不用它——根是连续管，见 `pushTubePath` */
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

  pushRing(acc, a, r0, flow0, 0, 0, radial, _n1, _n2);
  pushRing(acc, b, r1, flow1, 0, 0, radial, _n1, _n2);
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

/** 一条连续的管（根用它）：相邻环共享顶点，没有段间接缝 */
interface TubePath {
  points: THREE.Vector3[];
  radii: number[];
  flows: number[];
  flutes: number[];
  phase: number;
}

/**
 * 追加一条**连续**的管：沿折线逐环建截面，环与环之间共享顶点。
 *
 * 根必须是连续管而不是"一段段直管拼起来"：分段管在弯曲处会有重叠或缝隙，
 * 加法混合会把重叠的那一圈叠亮成一道道"环纹"（看起来像竹节 / 蚯蚓）。
 * 标架用**平行输运**沿程传递，避免截面随曲率扭转。
 */
function pushTubePath(acc: Accum, path: TubePath, radial: number): void {
  const n = path.points.length;
  if (n < 2) return;
  const base = acc.vertexCount;

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const rotAxis = new THREE.Vector3();

  for (let ring = 0; ring < n; ring += 1) {
    const p = path.points[ring];
    if (ring === 0) tangent.copy(path.points[1]).sub(p);
    else if (ring === n - 1) tangent.copy(p).sub(path.points[n - 2]);
    else tangent.copy(path.points[ring + 1]).sub(path.points[ring - 1]);
    if (tangent.lengthSq() < 1e-12) tangent.copy(prevTangent);
    if (tangent.lengthSq() < 1e-12) tangent.set(1, 0, 0);
    tangent.normalize();

    if (ring === 0) {
      // 初始标架：n1 = 切向 × 上方向（水平横向），θ=0 对应"横向展宽"方向
      _up.set(0, 1, 0);
      if (Math.abs(tangent.y) > 0.92) _up.set(1, 0, 0);
      n1.crossVectors(tangent, _up).normalize();
    } else {
      // 平行输运：把上一环的 n1 绕 (prev × cur) 旋到新的切向上
      rotAxis.crossVectors(prevTangent, tangent);
      const sin = rotAxis.length();
      if (sin > 1e-6) {
        rotAxis.divideScalar(sin);
        const angle = Math.atan2(sin, prevTangent.dot(tangent));
        n1.applyAxisAngle(rotAxis, angle);
      }
      // 正交化，防止数值漂移
      n1.addScaledVector(tangent, -n1.dot(tangent)).normalize();
    }
    n2.crossVectors(tangent, n1).normalize();
    prevTangent.copy(tangent);

    pushRing(
      acc,
      p,
      path.radii[ring],
      path.flows[ring],
      path.flutes[ring],
      path.phase,
      radial,
      n1,
      n2,
    );
  }
  acc.vertexCount += n * radial;

  for (let ring = 0; ring < n - 1; ring += 1) {
    const r0 = base + ring * radial;
    const r1 = r0 + radial;
    for (let i = 0; i < radial; i += 1) {
      const i0 = r0 + i;
      const i1 = r0 + ((i + 1) % radial);
      const j0 = r1 + i;
      const j1 = r1 + ((i + 1) % radial);
      acc.indices.push(i0, i1, j0, i1, j1, j0);
    }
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

/**
 * 根系（v6.1）：真实的物理树根形态。
 *
 * 旧版根系的问题（即使现在看不见，形态本身也是错的）：
 * - 每条根只有 5 段直管 + 逐步随机抖动 → 折线感、机械感；
 * - 从主干侧面突然伸出一根细管，没有根颈过渡；
 * - 第一段先横着走再垂直落地 → 肘状折角；
 * - 根尖停在 42% 半径的开口截面上，像被剪断的水管；
 * - 截面永远是正圆，贴地像几根并排的水管。
 *
 * 新版按真实树木的根颈—板根—侧根结构重建：
 * 1. **平滑参数曲线**：方位角 = 初始方位 + 整体偏转·s + 低频摆动·sin(s·kπ + φ)，
 *    没有任何逐段随机抖动——根是"长"出来的弧线，不是折线；
 * 2. **根颈下降段**：从主干不同高度（0.12–0.38 m）平滑下落到地面（sGround 0.26–0.38），
 *    根颈处半径额外外扩（1 + 0.22·e^(−10s)），与主干基部融为一体；
 * 3. **贴地起伏**：中心离地 = r·embed（embed 每条根不同：有的浮在土面、有的半埋），
 *    部分根中段轻微拱起越过土面；
 * 4. **末段入土**：s > 0.76 中心平滑沉到地面以下 0.16–0.26，根尖收细到 8% 半径——
 *    根是"扎进土里"而不是"被剪断"；
 * 5. **侧根**：每条主根在 28%–68% 处斜出 1–2 条侧根，侧根再分根须（rootDepth 控制代数），
 *    侧根半径 = 分叉处父根半径 × 0.66–0.80，长度递减；
 * 6. **截面**：根颈处横向椭圆化（flute = 0.28–0.38，cos2θ + 小三次谐波），向外渐圆——
 *    读成"肋"而不是圆管。
 */
interface RootPathOptions {
  /** 中心埋深比：中心离地 = r·embed（0.3 半埋，0.85 几乎整根浮在土面） */
  embed: number;
  /** 中段拱起幅度（0 = 不拱） */
  archAmp: number;
  /** 根颈处截面椭圆化强度 */
  fluteBase: number;
  /** 从根颈落到地面占整条根的比例 */
  sGround: number;
}

function growRoot(
  segments: TreeSegment[],
  paths: TubePath[],
  random: () => number,
  ground: (x: number, z: number) => number,
  start: THREE.Vector3,
  azimuth: number,
  length: number,
  rStart: number,
  depth: number,
  baseFlow: number,
  opts: RootPathOptions,
): void {
  const steps = depth >= 2 ? 18 : depth === 1 ? 13 : 10;
  const stepLen = length / steps;

  // 低频有机弯曲（无逐段抖动）；短根须加大摆幅，否则读成一根直钉
  const bend = (random() - 0.5) * 0.85;
  const wobble = (0.08 + random() * 0.14) * (length < 0.45 ? 1.7 : 1.0);
  const wobFreq = 1.4 + random() * 1.5;
  const wobPhase = random() * TAU;
  const phase = random() * TAU;

  const startGround = ground(start.x, start.z);
  const startLift = Math.max(0.015, start.y - startGround);
  const sGround = clamp(opts.sGround, 0.16, 0.5);
  const archAmp = opts.archAmp;
  const embed = opts.embed;
  const diveDepth = 0.16 + random() * 0.1;

  const angleAt = (s: number) =>
    azimuth + bend * s + wobble * Math.sin(s * wobFreq * Math.PI + wobPhase);
  // 半径：根颈外扩 + 向外收细到 8%（根尖几乎闭合，不是开口管）
  const radiusAt = (s: number) =>
    rStart * (0.08 + 0.92 * Math.pow(1 - s, 1.2)) * (1 + 0.22 * Math.exp(-s * 10));
  const fluteAt = (s: number) => opts.fluteBase * Math.exp(-s * 5.0);

  const points: THREE.Vector3[] = [start.clone()];
  const cursor = start.clone();
  for (let i = 1; i <= steps; i += 1) {
    const s = i / steps;
    const ang = angleAt(s);
    cursor.x += Math.cos(ang) * stepLen;
    cursor.z += Math.sin(ang) * stepLen;
    const g = ground(cursor.x, cursor.z);
    const r = radiusAt(s);
    // 根颈下降：s = 0 在主干上，s = sGround 时贴到地面
    const descend = smoothstep(0, 1, clamp(s / sGround, 0, 1));
    // 贴地后的离地高度：一部分半径埋进土里 + 可选中段拱起
    const archT = clamp((s - sGround) / Math.max(0.001, 0.86 - sGround), 0, 1);
    const arch = archAmp * Math.sin(archT * Math.PI);
    const surfaceLift = r * embed + arch;
    // 末段入土
    const dive = (r * embed + diveDepth) * smoothstep(0.76, 1.0, s);
    cursor.y = g + lerp(startLift, surfaceLift, descend) - dive;
    points.push(cursor.clone());
  }

  for (let s = 0; s < steps; s += 1) {
    const t0 = s / steps;
    const t1 = (s + 1) / steps;
    segments.push({
      a: points[s],
      b: points[s + 1],
      r0: radiusAt(t0),
      r1: radiusAt(t1),
      flow0: baseFlow - stepLen * s,
      flow1: baseFlow - stepLen * (s + 1),
      root: true,
    });
  }

  // 网格用一条连续管（共享环），不用分段管——分段在弯曲处会叠出环纹
  paths.push({
    points,
    radii: points.map((_, i) => radiusAt(i / steps)),
    flows: points.map((_, i) => baseFlow - stepLen * i),
    flutes: points.map((_, i) => fluteAt(i / steps)),
    phase,
  });

  if (depth <= 0) return;

  // 侧根：主根 1–2 条、侧根 1 条，斜出后同样贴地并末段入土
  const forkCount = length > 0.95 ? 2 : 1;
  for (let f = 0; f < forkCount; f += 1) {
    const sFrac =
      forkCount === 1
        ? 0.42 + random() * 0.16
        : f === 0
          ? 0.28 + random() * 0.1
          : 0.56 + random() * 0.12;
    const idx = Math.max(1, Math.min(steps - 1, Math.round(sFrac * steps)));
    const sActual = idx / steps;
    const parentAngle = angleAt(sActual);
    const side = random() < 0.5 ? 1 : -1;
    const latAngle = parentAngle + side * (0.38 + random() * 0.4);
    const parentR = radiusAt(sActual);
    // 从父根表面斜出（不从头心分叉），减少重叠叠加
    const forkPoint = points[idx].clone();
    forkPoint.x += Math.cos(latAngle) * parentR * 0.45;
    forkPoint.z += Math.sin(latAngle) * parentR * 0.45;
    const latLen = length * (0.34 + random() * 0.22) * (1 - 0.3 * sActual);
    const latR = parentR * (0.66 + random() * 0.14);
    growRoot(
      segments,
      paths,
      random,
      ground,
      forkPoint,
      latAngle,
      latLen,
      latR,
      depth - 1,
      baseFlow - stepLen * idx,
      {
        embed: clamp(embed + (random() - 0.5) * 0.15, 0.3, 0.85),
        archAmp: random() < 0.35 ? 0.02 + random() * 0.04 : 0,
        fluteBase: opts.fluteBase * 0.45,
        sGround: 0.22,
      },
    );
  }
}

/**
 * 构建整棵树。
 *
 * 拓扑：主干（0 → trunkHeight）→ 顶部 limbCount 条主枝
 * → 每条主枝递归二叉分叉 branchDepth 层。
 * 另加两组副主枝（主干上部 / 中段）填补冠层内部，
 * 否则冠层只有外壳、内部是空的，逆光时会看穿。
 */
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
  const rootPaths: TubePath[] = [];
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
    indices: [],
    vertexCount: 0,
  };
  for (const seg of segments) {
    // 根由下面的连续管负责（分段管会在弯曲处叠出环纹）
    if (seg.root) continue;
    pushTaperedSegment(acc, seg.a, seg.b, seg.r0, seg.r1, seg.flow0, seg.flow1, radialSegments);
  }
  for (const path of rootPaths) {
    pushTubePath(acc, path, radialSegments);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geometry.setAttribute('aFlow', new THREE.Float32BufferAttribute(acc.flows, 1));
  geometry.setAttribute('aHeight', new THREE.Float32BufferAttribute(acc.heights, 1));
  geometry.setAttribute('aAngle', new THREE.Float32BufferAttribute(acc.angles, 1));
  geometry.setIndex(acc.indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const bounds = geometry.boundingBox?.clone() ?? new THREE.Box3();

  return { geometry, segments, tips, rootOrigin, rootAzimuths, bounds };
}

export interface FoliageOptions {
  /** 每单位**细枝长度**撒多少片光叶 */
  density?: number;
  /** 横向抖动半径：光叶不能精确落在枝条中心线上，否则读成"珠链" */
  jitter?: number;
  /** 只有半径小于该值的枝段才承载光叶 */
  maxTwigRadius?: number;
  /**
   * 光叶的最低高度。
   *
   * 这里**必须用高度而不是 flow** 来裁冠层下缘。flow 是从基部算起的
   * 路径长度，等值面是斜的：低处的短枝 flow 小、被裁掉，冠层下缘于是
   * 出现一条对角线硬边。高度等值面是水平的，冠层下缘才是平的。
   */
  minHeight?: number;
  /**
   * 下缘过渡带高度。硬切会在画面上留下一条水平直线，
   * 冠层读成"云搁在架子上"。用概率从 0 渐变到 1，边缘才化得开。
   */
  rampHeight?: number;
}

export interface FoliageResult {
  positions: Float32Array;
  phases: Float32Array;
  flows: Float32Array;
  /** 每片叶的点径基数（着色器再乘纵深衰减与闪烁） */
  sizes: Float32Array;
  /** 亮度档位：0 普通光叶 / 1 亮叶 / 2 萤火 */
  tiers: Float32Array;
  count: number;
}

/**
 * 冠层光叶：**沿细枝散布**，不是撒在末梢点上。
 *
 * v2 把 13 个点塞进每个末梢周围 0.26 半径的球里 —— 于是冠层由
 * 88 个独立小球组成，每个小球在画面上是一个 4–10px 的亮斑。
 * 眼睛读到的是"88 个绒球"，不是一个冠层。
 *
 * 这一版改成：遍历所有半径足够小的枝段，按长度撒点。
 * 光叶于是成为细枝结构的延伸 —— 枝条越密的地方叶子越密，
 * 冠层轮廓自动跟随生长，不需要额外做包络。
 *
 * 抖动半径**按枝段随机**（0.6–1.4 倍）：固定抖动会让每根枝条周围
 * 形成同样大小的圆斑，圆斑之间留下规则的圆孔，一眼就能看出是程序生成。
 *
 * 第三轮（docs/15）再加两条：
 *   1. **团块密度**：按枝段中点做粗网格值噪声，密度乘 `0.15 + 2.2·noise^1.5`，
 *      于是冠层内部有密团与空隙交替，不再是"撒了一把沙"；
 *   2. **三级亮度 + 点径随机**：普通光叶 / 亮叶 / 萤火三档，
 *      每片叶有独立点径，前排大颗粒后排小颗粒。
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

/**
 * 冠层光叶：**沿细枝散布**，不是撒在末梢点上。
 *
 * v2 把 13 个点塞进每个末梢周围 0.26 半径的球里 —— 于是冠层由
 * 88 个独立小球组成，每个小球在画面上是一个 4–10px 的亮斑。
 * 眼睛读到的是"88 个绒球"，不是一个冠层。
 *
 * 这一版改成：遍历所有半径足够小的枝段，按长度撒点。
 * 光叶于是成为细枝结构的延伸 —— 枝条越密的地方叶子越密，
 * 冠层轮廓自动跟随生长，不需要额外做包络。
 *
 * 抖动半径**按枝段随机**（0.6–1.4 倍）：固定抖动会让每根枝条周围
 * 形成同样大小的圆斑，圆斑之间留下规则的圆孔，一眼就能看出是程序生成。
 */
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
      // 叶子长在枝条**末端**，不是沿枝条均匀铺开。
      // `pow(t, 0.65)` 把分布整体推向 b 端（平均 t≈0.6）。
      // 均匀分布会让冠层读成"撒了一把沙子"——没有团块，只有噪点。
      const t = Math.pow((i + random()) / k, 0.65);
      const theta = random() * TAU;
      // 抖动半径随 sqrt 分布：叶团是"实心的"而不是"贴壳的"
      const r = localJitter * Math.sqrt(random()) * (0.4 + 0.6 * t);
      const ox = (perpA.x * Math.cos(theta) + perpB.x * Math.sin(theta)) * r;
      const oy = (perpA.y * Math.cos(theta) + perpB.y * Math.sin(theta)) * r;
      const oz = (perpA.z * Math.cos(theta) + perpB.z * Math.sin(theta)) * r;

      const x = seg.a.x + (seg.b.x - seg.a.x) * t + ox;
      const y = seg.a.y + (seg.b.y - seg.a.y) * t + oy;
      const z = seg.a.z + (seg.b.z - seg.a.z) * t + oz;
      if (y < minHeight) continue;
      // 概率衰减代替硬切：minHeight 处密度为 0，往上 rampHeight 处满密度
      if (rampHeight > 1e-4 && random() > clamp((y - minHeight) / rampHeight, 0, 1)) continue;

      // ---- 团块密度 ----
      // 用采样点的粗网格噪声决定这团位置要不要长叶子：
      // 密团与空隙交替，冠层内部才有结构。
      // 用 smoothstep 门（0.36–0.68）而不是线性噪声：线性映射的
      // 密度对比只有 3 倍，远看仍是一片均匀的"沙"；门控把密团与
      // 空隙拉开到 10 倍，才读得出"一团一团亮起"。
      // 下限 0.10 保留零星散叶，避免出现真正的空洞。
      const clump = clumpNoise(x, y, z);
      const gateT = clamp((clump - 0.36) / 0.32, 0, 1);
      const clumpGate = gateT * gateT * (3 - 2 * gateT);
      const densityMul = 0.10 + 1.65 * clumpGate;
      if (random() > clamp(densityMul, 0, 1)) continue;

      positions.push(x, y, z);
      phases.push(random());
      flows.push(seg.flow0 + (seg.flow1 - seg.flow0) * t);

      // ---- 三级亮度 ----
      // 普通光叶 80% / 亮叶 14% / 萤火 6%。
      // 萤火接近暖白、点径 1.8 倍、闪烁幅度最大；亮叶更暖更亮。
      const roll = random();
      let tier = 0;
      if (roll > 0.94) tier = 2;
      else if (roll > 0.80) tier = 1;
      tiers.push(tier);

      // 点径随机：普通 1.1–2.9，亮叶 ×1.25，萤火 ×1.8
      const sizeBase = 1.1 + random() * 1.8;
      sizes.push(tier === 2 ? sizeBase * 1.8 : tier === 1 ? sizeBase * 1.25 : sizeBase);
    }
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
