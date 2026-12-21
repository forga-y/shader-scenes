import * as THREE from 'three';
import { GOLDEN_ANGLE, TAU, clamp, lerp, smoothstep } from '../../../utils/math';
import type { TreeSegment } from './types';

/**
 * 根系模块：平滑的**根颈—板根—侧根**系统（v6.1 的资产，v7.1 从 `proceduralTree.ts` 抽出共享）。
 *
 * 背景：场景叫「根脉光流」，但剪影 subject（docs/17）没有根系，波前只能从主干基部起步。
 * v6.1 在程序化树里做过一套根系并验证过（docs/16 §10），后来随场景的 `treeGeometry.ts` 一起
 * 被删掉，只在保留资产 `proceduralTree.ts` 里留下 `growRoot`。这里把它抽成独立模块，
 * 程序化树与剪影树共用同一套根系生成器——两个 subject 都能"长在地上"。
 *
 * 结构（全部来自 docs/16 §10.1 的结论，不要重新发明）：
 * 1. **平滑参数曲线**：方位角 = 初始方位 + 整体偏转·s + 低频摆动·sin(s·kπ + φ)，没有逐段随机抖动；
 * 2. **根颈下降段**：从主干不同高度平滑下落到地面（sGround 0.26–0.38）；
 * 3. **贴地起伏**：中心离地 = r·embed（每条根不同：有的半埋、有的浮在土面），部分根中段轻微拱起；
 * 4. **末段入土**：s > 0.76 中心平滑沉到地面以下，根尖收细到 8% 半径；
 * 5. **侧根**：主根 1–2 条、侧根 1 条，从父根表面斜出；
 * 6. **截面**：根颈处横向椭圆化（flute），向外渐圆——读成"肋"而不是圆管；
 * 7. **连续管**：相邻环共享顶点、平行输运标架。分段管在弯曲处会被加法混合叠亮成环纹（竹节 / 蚯蚓）。
 *
 * 旧版根系的问题（v6.1 重建的依据，原样保留）：
 * - 每条根只有 5 段直管 + 逐步随机抖动 → 折线感、机械感；
 * - 从主干侧面突然伸出一根细管，没有根颈过渡；
 * - 第一段先横着走再垂直落地 → 肘状折角；
 * - 根尖停在 42% 半径的开口截面上，像被剪断的水管；
 * - 截面永远是正圆，贴地像几根并排的水管。
 *
 * flow 约定：`growRoot` 产出的是**原始负值**（根颈 0 → 根尖 = −路径弧长），
 * 由调用方归一化——程序化树映射到 0–0.16（树 0.16–1.0），剪影树映射到 −0.16–0（树 0–1）。
 */

/** 几何累加器（与 `treeGeometry.ts` / `proceduralTree.ts` 的 Accum 同构） */
export interface TubeAccum {
  positions: number[];
  normals: number[];
  flows: number[];
  heights: number[];
  /** 周向坐标（0..1，绕管一圈） */
  angles: number[];
  /** 每个顶点的截面半径（世界单位）：实体遮挡体按它区分粗枝与细枝（v7.3） */
  radii: number[];
  /** 是否属于"主干实体"（1 = 主干链合并后的连续管，0 = 其余）：遮挡体只渲染主干（v7.3） */
  core: number[];
  /** 每个顶点的管轴切向（v8.10）：树皮纹理沿轴走向，横向枝上才不会出现"螺纹软管" */
  axes?: number[];
  /** 每个顶点沿管的弧长（v8.10）：与 angles 组成树皮的 (s, θ) 坐标 */
  arcs?: number[];
  indices: number[];
  vertexCount: number;
}

/** 一条连续的管（根用它）：相邻环共享顶点，没有段间接缝 */
export interface RootTubePath {
  points: THREE.Vector3[];
  radii: number[];
  flows: number[];
  flutes: number[];
  phase: number;
}

const _pos = new THREE.Vector3();
const _radial = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * 追加一圈截面顶点。
 *
 * 截面：R(θ) = r·(1 + flute·cos2θ + 0.35·flute·cos(3θ + phase))
 * cos2θ 让根颈横向（n1 方向）展宽、纵向收窄，读成"肋"而不是圆管；
 * 三次谐波只给一点不规则起伏，避免每条根都是同一个椭圆。
 * 法线取截面曲线的真实法线 ∝ R·e − R'·e'（e = cosT·n1 + sinT·n2，e' = −sinT·n1 + cosT·n2）；
 * flute = 0 时退化为径向法线，与旧版完全一致。
 */
export function pushFlutedRing(
  acc: TubeAccum,
  center: THREE.Vector3,
  radius: number,
  flow: number,
  flute: number,
  phase: number,
  radial: number,
  n1: THREE.Vector3,
  n2: THREE.Vector3,
  axis?: THREE.Vector3,
  arc = 0,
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
    acc.radii.push(rr);
    acc.core.push(0);
    if (acc.axes && axis) acc.axes.push(axis.x, axis.y, axis.z);
    if (acc.arcs) acc.arcs.push(arc);
  }
}

/**
 * 追加一条**连续**的管：沿折线逐环建截面，环与环之间共享顶点。
 *
 * 根必须是连续管而不是"一段段直管拼起来"：分段管在弯曲处会有重叠或缝隙，
 * 加法混合会把重叠的那一圈叠亮成一道道"环纹"（看起来像竹节 / 蚯蚓）。
 * 标架用**平行输运**沿程传递，避免截面随曲率扭转。
 */
export function pushRootTube(acc: TubeAccum, path: RootTubePath, radial: number): void {
  const n = path.points.length;
  if (n < 2) return;
  const base = acc.vertexCount;

  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const n2 = new THREE.Vector3();
  const rotAxis = new THREE.Vector3();
  let arc = 0;

  for (let ring = 0; ring < n; ring += 1) {
    const p = path.points[ring];
    if (ring > 0) arc += p.distanceTo(path.points[ring - 1]);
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

    pushFlutedRing(
      acc,
      p,
      path.radii[ring],
      path.flows[ring],
      path.flutes[ring],
      path.phase,
      radial,
      n1,
      n2,
      tangent,
      arc,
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
      // 绕序 (i0, i1, j0)：反过来法线朝内，FrontSide 只剩内壁远侧，整根管子被刷平（docs/14 §3.1）
      acc.indices.push(i0, i1, j0, i1, j1, j0);
    }
  }
}

export interface RootPathOptions {
  /** 中心埋深比：中心离地 = r·embed（0.3 半埋，0.85 几乎整根浮在土面） */
  embed: number;
  /** 中段拱起幅度（0 = 不拱） */
  archAmp: number;
  /** 根颈处截面椭圆化强度 */
  fluteBase: number;
  /** 从根颈落到地面占整条根的比例 */
  sGround: number;
}

/**
 * 长出一条根（主根 / 侧根 / 根须共用）：平滑参数曲线 + 根颈下降 + 贴地起伏 + 末段入土。
 * `baseFlow` 是这条根起点的原始 flow（根颈 0，向根尖递减为负的路径弧长）。
 */
export function growRoot(
  segments: TreeSegment[],
  paths: RootTubePath[],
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

  // 网格用一条连续管（共享环），不用分段管——分段在弯曲处会叠亮成环纹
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

export interface RootSystemOptions {
  /** 地面高度函数（x, z → y）：根贴着它走、末段沉到它下面 */
  ground: (x: number, z: number) => number;
  random: () => number;
  /** 主根数量，默认 9（方位角黄金角递进——等分圆周会左右对称，读成"章鱼腿"） */
  count?: number;
  /** 根系外展尺度基准：主根长 = radius·(1.05–1.6)，默认 0.85 */
  radius?: number;
  /** 侧根代数（0 = 只有主根，1 = 主根 + 侧根，2 = 侧根再分根须），默认 2 */
  depth?: number;
  /** 主干基部轴线采样：height = 距树基的世界高度 */
  trunkAxisAt: (height: number) => THREE.Vector3;
  /** 主干在给定高度处的半径 */
  trunkRadiusAt: (height: number) => number;
  /** 根颈起始高度范围（世界单位），默认 [0.07, 0.30] */
  collarHeight?: [number, number];
}

export interface RootSystemResult {
  /** 根段（`root: true`，flow 为原始负值：根颈 0 → 根尖 −路径弧长） */
  segments: TreeSegment[];
  /** 连续管路径（同上，flow 未归一化） */
  paths: RootTubePath[];
  /** 各条主根的方位角 */
  azimuths: number[];
}

/**
 * 生成一整套根系：从主干根颈不同高度长出 `count` 条主根，每条主根斜出 1–2 条侧根、
 * 侧根再分根须。起点略微埋进主干表面（0.78 倍半径），衔接处不留缝。
 */
export function growRootSystem(options: RootSystemOptions): RootSystemResult {
  const count = options.count ?? 9;
  const radius = options.radius ?? 0.85;
  const depth = Math.max(0, Math.round(options.depth ?? 2));
  const [hMin, hMax] = options.collarHeight ?? [0.07, 0.3];
  const { random, ground } = options;

  const segments: TreeSegment[] = [];
  const paths: RootTubePath[] = [];
  const azimuths: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const azimuth = i * GOLDEN_ANGLE + (random() - 0.5) * 0.5;
    azimuths.push(azimuth);
    const cos = Math.cos(azimuth);
    const sin = Math.sin(azimuth);
    // 根颈高度：真实树木的板根从主干基部一段高度内长出，而不是集中在同一点
    const startH = hMin + random() * (hMax - hMin);
    const axis = options.trunkAxisAt(startH);
    const trunkR = options.trunkRadiusAt(startH);
    const origin = new THREE.Vector3(
      axis.x + cos * trunkR * 0.78,
      axis.y,
      axis.z + sin * trunkR * 0.78,
    );
    // 根颈粗度 0.34–0.46 倍主干半径，配合根颈外扩（×1.22）读成"肋"，不再是细铁丝
    const length = radius * (1.05 + random() * 0.55);
    const rStart = trunkR * (0.34 + random() * 0.12);
    growRoot(segments, paths, random, ground, origin, azimuth, length, rStart, depth, 0, {
      embed: 0.42 + random() * 0.34,
      archAmp: random() < 0.4 ? 0.025 + random() * 0.045 : 0,
      fluteBase: 0.28 + random() * 0.1,
      sGround: 0.26 + random() * 0.12,
    });
  }

  return { segments, paths, azimuths };
}

/** 把原始负 flow 归一化到 [−span, 0]（根颈 0，根尖 −span），段与连续管用同一套映射 */
export function normalizeRootFlow(
  segments: TreeSegment[],
  paths: RootTubePath[],
  span: number,
): void {
  let minFlow = 0;
  for (const seg of segments) {
    minFlow = Math.min(minFlow, seg.flow0, seg.flow1);
  }
  const total = Math.max(1e-6, -minFlow);
  for (const seg of segments) {
    seg.flow0 = (span * seg.flow0) / total;
    seg.flow1 = (span * seg.flow1) / total;
  }
  for (const path of paths) {
    for (let i = 0; i < path.flows.length; i += 1) {
      path.flows[i] = (span * path.flows[i]) / total;
    }
  }
}
