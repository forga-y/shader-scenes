import * as THREE from 'three';

/**
 * 霜蝶翅形与脉序（v2.0 真实鳞翅目重建）。
 *
 * 保留 `wingPoint(side, kind, u, v)` 参数签名与杯曲薄蜡语义，让霜晶 / 星图采样 /
 * 旧暖线 / 翅膜着色共用同一套坐标；把原来的「极坐标椭圆 + 对称叶脉」替换为
 * 真实蛱蝶轮廓与修改版 Comstock-Needham 脉序（加厚前缘 C、盘室放射分支）。
 *
 * 坐标：翅根为原点，+x 向外、+y 向上、z 为薄蜡杯曲；左右由 `side` 镜像。
 * 参数：`u` 从翅根到翅缘（0→1），`v` 从后缘到前缘（0→1）。
 */
export type WingKind = 'fore' | 'hind';
/** 左右：1 为右翅，-1 为左翅（镜像由 side 完成，不用负缩放）。 */
export type WingSide = 1 | -1;

interface PolarKey {
  /** 角向参数 v∈[0,1]（0 后缘 → 1 前缘） */
  v: number;
  /** 相对翅根的方向角（弧度） */
  angle: number;
  /** 该方向到真实轮廓的半径 */
  radius: number;
  /** 本方向的薄蜡杯曲幅度 */
  cup: number;
}

/**
 * 真实蛱蝶轮廓（极坐标关键帧，翅根为极点）：
 * - 前翅：前缘（costa）拱起、顶角圆钝、外缘略内凹、内缘较直、臀角明显；
 * - 后翅：更短更圆、外缘带轻微波浪（scalloped）与臀角。
 * 分段 Catmull-Rom 插值，保证 u=1 精确落在光滑的真实轮廓上。
 */
const OUTLINE: Record<WingKind, PolarKey[]> = {
  fore: [
    { v: 0.0, angle: -0.42, radius: 0.34, cup: 0.028 }, // 臀角 / 内缘下端
    { v: 0.16, angle: -0.20, radius: 0.41, cup: 0.042 }, // 内缘
    { v: 0.34, angle: 0.02, radius: 0.47, cup: 0.052 }, // 外缘下段，略内凹
    { v: 0.52, angle: 0.24, radius: 0.54, cup: 0.056 }, // 外缘中段
    { v: 0.70, angle: 0.46, radius: 0.62, cup: 0.052 }, // 顶角（最远、圆钝）
    { v: 0.84, angle: 0.68, radius: 0.59, cup: 0.044 }, // 顶角→前缘圆转
    { v: 0.94, angle: 0.92, radius: 0.49, cup: 0.034 }, // 前缘拱起
    { v: 1.0, angle: 1.12, radius: 0.32, cup: 0.022 }, // 前缘近翅根
  ],
  hind: [
    { v: 0.0, angle: -1.35, radius: 0.32, cup: 0.024 }, // 臀角
    { v: 0.18, angle: -1.10, radius: 0.41, cup: 0.036 }, // 外缘下波浪
    { v: 0.36, angle: -0.85, radius: 0.44, cup: 0.044 }, // 波浪峰
    { v: 0.52, angle: -0.62, radius: 0.40, cup: 0.046 }, // 波浪谷
    { v: 0.68, angle: -0.40, radius: 0.44, cup: 0.044 }, // 波浪峰
    { v: 0.84, angle: -0.18, radius: 0.41, cup: 0.036 }, // 外缘上圆转
    { v: 1.0, angle: 0.02, radius: 0.35, cup: 0.024 }, // 前缘近翅根
  ],
};

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/** 对轮廓关键帧做 1D Catmull-Rom 插值，返回 (angle, radius, cup)。 */
function sampleOutline(kind: WingKind, v: number): [number, number, number] {
  const keys = OUTLINE[kind];
  const vv = Math.max(0, Math.min(1, v));
  let i = 0;
  while (i < keys.length - 2 && vv > keys[i + 1].v) i += 1;
  const k0 = keys[Math.max(0, i - 1)];
  const k1 = keys[i];
  const k2 = keys[Math.min(keys.length - 1, i + 1)];
  const k3 = keys[Math.min(keys.length - 1, i + 2)];
  const t = (vv - k1.v) / Math.max(1e-6, k2.v - k1.v);
  return [
    catmull(k0.angle, k1.angle, k2.angle, k3.angle, t),
    Math.max(0.001, catmull(k0.radius, k1.radius, k2.radius, k3.radius, t)),
    Math.max(0, catmull(k0.cup, k1.cup, k2.cup, k3.cup, t)),
  ];
}

/**
 * 翅面参数化：u 从翅根到翅缘，v 从后缘到前缘。
 * 半径由真实轮廓给出，z 是薄蜡膜的轻微杯曲；左右侧由 side 镜像。
 */
export function wingPoint(
  side: WingSide,
  kind: WingKind,
  u: number,
  v: number,
  target = new THREE.Vector3(),
): THREE.Vector3 {
  const uu = Math.max(0, Math.min(1, u));
  const [angle, radius, cupAmp] = sampleOutline(kind, v);
  const r = radius * uu;
  const cup = cupAmp * Math.sin(Math.PI * uu) * (0.55 + 0.45 * Math.sin(Math.PI * Math.pow(uu, 0.8)));
  return target.set(side * r * Math.cos(angle), r * Math.sin(angle), side * cup);
}

/** 一条翅脉上的采样点：u 是离翅根的归一化距离，v 是脉在翅面上的位置。 */
export interface VeinPoint {
  u: number;
  v: number;
}

export interface VeinPath {
  /** 主干 / 侧支；主干用于旧暖线，侧支用于霜晶与星图拓扑。 */
  main: boolean;
  points: VeinPoint[];
}

/**
 * 修改版 Comstock-Needham 脉序（(u,v) 参数空间，v=0 后缘 → 1 前缘）：
 * 前缘加厚脉 C、盘室上壁 R / 下壁 M-Cu、远端放射分支 R / M / Cu / 臀脉。
 * `main` 是从翅根贯通到外缘的主干（旧暖线沿它走）；其余为放射侧支。
 * 每条 path 的 points 按 u 递增，兼容霜晶按 u 采样与暖沿脉推进。
 */
const VEIN_PATHS: Record<WingKind, { main: boolean; pts: [number, number][] }[]> = {
  fore: [
    { main: true, pts: [[0.04, 0.52], [0.28, 0.53], [0.54, 0.52], [0.78, 0.50], [0.96, 0.49]] },
    { main: false, pts: [[0.05, 0.86], [0.34, 0.91], [0.66, 0.93], [0.93, 0.91]] }, // 前缘脉 C
    { main: false, pts: [[0.06, 0.72], [0.34, 0.77], [0.64, 0.76], [0.94, 0.71]] }, // Sc+R
    { main: false, pts: [[0.44, 0.67], [0.68, 0.62], [0.94, 0.57]] }, // R 分支
    { main: false, pts: [[0.48, 0.52], [0.72, 0.45], [0.95, 0.38]] }, // M1
    { main: false, pts: [[0.42, 0.43], [0.68, 0.32], [0.90, 0.21]] }, // M2/Cu
    { main: false, pts: [[0.32, 0.33], [0.58, 0.20], [0.80, 0.11]] }, // CuA
    { main: false, pts: [[0.10, 0.24], [0.42, 0.14], [0.70, 0.07]] }, // 1A 臀脉
  ],
  hind: [
    { main: true, pts: [[0.04, 0.52], [0.30, 0.53], [0.56, 0.51], [0.80, 0.50], [0.96, 0.48]] },
    { main: false, pts: [[0.05, 0.86], [0.36, 0.90], [0.68, 0.89], [0.92, 0.85]] }, // Sc+R1
    { main: false, pts: [[0.06, 0.70], [0.34, 0.74], [0.64, 0.72], [0.93, 0.67]] }, // Rs
    { main: false, pts: [[0.44, 0.54], [0.70, 0.47], [0.92, 0.40]] }, // M1
    { main: false, pts: [[0.40, 0.42], [0.66, 0.30], [0.88, 0.20]] }, // M2/Cu
    { main: false, pts: [[0.30, 0.32], [0.56, 0.18], [0.78, 0.09]] }, // CuA
    { main: false, pts: [[0.10, 0.22], [0.40, 0.12], [0.66, 0.06]] }, // 1A+2A
  ],
};

/** 翅脉网络：主干 + 放射侧支，返回 (u,v) 点序列。 */
export function wingVeins(kind: WingKind): VeinPath[] {
  return VEIN_PATHS[kind].map(({ main, pts }) => ({
    main,
    points: pts.map(([u, v]) => ({ u, v })),
  }));
}

/** 生成一张翅膜：有真实杯曲与脉处厚度感的半透明网格，而不是 alpha 贴纸。 */
export function createWingGeometry(side: WingSide, kind: WingKind): THREE.BufferGeometry {
  const radialSegments = 24;
  const angularSegments = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const aU: number[] = [];
  const aV: number[] = [];
  const indices: number[] = [];
  const point = new THREE.Vector3();

  const root = wingPoint(side, kind, 0, 0.5, point);
  positions.push(root.x, root.y, root.z);
  uvs.push(0.5, 0.5);
  aU.push(0);
  aV.push(0.5);

  for (let i = 1; i <= radialSegments; i += 1) {
    const u = i / radialSegments;
    for (let j = 0; j <= angularSegments; j += 1) {
      const v = j / angularSegments;
      wingPoint(side, kind, u, v, point);
      positions.push(point.x, point.y, point.z);
      uvs.push(v, u);
      aU.push(u);
      aV.push(v);
    }
  }

  const stride = angularSegments + 1;
  for (let j = 0; j < angularSegments; j += 1) {
    indices.push(0, 1 + j, 1 + j + 1);
  }
  for (let i = 1; i < radialSegments; i += 1) {
    const base = 1 + (i - 1) * stride;
    const next = base + stride;
    for (let j = 0; j < angularSegments; j += 1) {
      indices.push(base + j, next + j, base + j + 1);
      indices.push(base + j + 1, next + j, next + j + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aU', new THREE.Float32BufferAttribute(aU, 1));
  geometry.setAttribute('aV', new THREE.Float32BufferAttribute(aV, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** 把翅脉展开成线段的端点数组（供 LineSegments 使用）。 */
export function createVeinSegments(side: WingSide, kind: WingKind): Float32Array {
  const data: number[] = [];
  const point = new THREE.Vector3();
  for (const path of wingVeins(kind)) {
    for (let i = 0; i < path.points.length - 1; i += 1) {
      const a = path.points[i];
      const b = path.points[i + 1];
      wingPoint(side, kind, a.u, a.v, point);
      data.push(point.x, point.y, point.z);
      wingPoint(side, kind, b.u, b.v, point);
      data.push(point.x, point.y, point.z);
    }
  }
  return new Float32Array(data);
}

/** 主干曲线（旧暖线沿它走，回收时星也沿它回到翅心）。 */
export function mainVeinCurve(side: WingSide, kind: WingKind): THREE.CatmullRomCurve3 {
  const path = wingVeins(kind)[0];
  const points = path.points.map((p) => wingPoint(side, kind, p.u, p.v));
  return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4);
}

/**
 * 沿样条扫掠的变径圆管：输出 position / normal，环面用平行输运帧（Frenet），
 * 绕序保证法线朝外。供蝶身腹部 / 触角 / 足等解剖部件复用。
 */
export function buildTubeGeometry(
  points: THREE.Vector3[],
  radius: (s: number) => number,
  rings = 22,
  sides = 8,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
  const frames = curve.computeFrenetFrames(rings, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= rings; i += 1) {
    const s = i / rings;
    curve.getPointAt(s, p);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const r = radius(s);
    for (let j = 0; j <= sides; j += 1) {
      const a = (j / sides) * Math.PI * 2;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const nx = n.x * cx + b.x * sx;
      const ny = n.y * cx + b.y * sx;
      const nz = n.z * cx + b.z * sx;
      positions.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      normals.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

/**
 * 星图槽位（与 starMap 层约定一致的结构，由场景桥接传入，避免 effects 反向依赖 subjects）。
 * 槽位直接由真实翅脉的 (u,v) 采样放大得到，星图因此是「翅纹被放大之后的样子」。
 */
export interface VeinStarSlot {
  position: [number, number, number];
  branch: number;
  branchIndex: number;
  t: number;
  core: number;
  returnOrder: number;
  size: number;
  /** 沿第六幕点亮路径的最近弧长顺序（0..1；大于 1 表示不在点亮路径上） */
  igniteOrder?: number;
}

/** 沿 (u,v) 控制点做 Catmull-Rom 平滑插值，让星图脉线不是折线段。 */
function sampleVeinUv(points: [number, number][], t: number): [number, number] {
  const tt = Math.max(0, Math.min(1, t));
  const n = points.length;
  if (n < 2) return points[0] ?? [0, 0];
  const segPos = tt * (n - 1);
  const i = Math.min(n - 2, Math.floor(segPos));
  const lt = segPos - i;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(n - 1, i + 2)];
  return [catmull(p0[0], p1[0], p2[0], p3[0], lt), catmull(p0[1], p1[1], p2[1], p3[1], lt)];
}

interface StarBranch {
  side: WingSide;
  kind: WingKind;
  pts: [number, number][];
  main: boolean;
}

/** 四翅 30 条真实脉（右前 8 / 左前 8 / 右后 7 / 左后 7 的顺序为 side→kind→path）。 */
function listStarBranches(): StarBranch[] {
  const branches: StarBranch[] = [];
  for (const side of [1, -1] as WingSide[]) {
    for (const kind of ['fore', 'hind'] as WingKind[]) {
      for (const path of VEIN_PATHS[kind]) {
        branches.push({ side, kind, pts: path.pts, main: path.main });
      }
    }
  }
  return branches;
}

/**
 * 四翅星图的统一坐标映射（星点槽位与连线折线共用，保证星点精确落在脉线上）：
 * 翅根不再是同一个奇点——前翅根偏上外、后翅根偏下外，留出中间的身体轴空隙，
 * 展开后读成左右四片翅的星座，而不是一点放射的烟花。
 */
function mapVeinToStar(
  branch: StarBranch,
  u: number,
  v: number,
  radius: number,
  center: [number, number, number],
  tilt: number,
  jitterX = 0,
  jitterY = 0,
  jitterZ = 0,
): [number, number, number] {
  const tmp = new THREE.Vector3();
  wingPoint(branch.side, branch.kind, u, v, tmp);
  const scale = (radius / 0.62) * 0.88;
  const rootX = (branch.kind === 'fore' ? 0.106 : 0.098) * radius;
  const rootY = (branch.kind === 'fore' ? 0.076 : -0.091) * radius;
  const lx = tmp.x * scale + branch.side * rootX + jitterX;
  const ly = tmp.y * scale + rootY + jitterY;
  const lz = tmp.z * scale * 0.6 + jitterZ;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  return [
    center[0] + lx,
    center[1] + ly * ct - lz * st,
    center[2] + ly * st + lz * ct,
  ];
}

/**
 * 由真实翅脉生成 `count` 个星图槽位：四翅 30 条平滑脉曲线采样 → 四根分离的展开翅形
 * → 放大、绕 X 轴倾斜、加中心。主干略亮，分叉给暖核，外圈先回收。
 */
/** 星链起点：避开所有脉汇于翅根的数学奇点（0.16 以下不撒星、不画线） */
const STAR_ROOT_CUT = 0.16;

export function buildVeinStarSlots(
  count: number,
  center: [number, number, number],
  radius: number,
  tiltDeg: number,
  seed: number,
): VeinStarSlot[] {
  let state = seed >>> 0;
  const rnd = (): number => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const tilt = (tiltDeg * Math.PI) / 180;
  const branches = listStarBranches();
  const weights = branches.map((b) => (b.main ? 1.5 : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const perBranch = branches.map((b, i) => Math.max(6, Math.round((weights[i] / weightSum) * count)));
  let total = perBranch.reduce((a, b) => a + b, 0);
  while (total > count) {
    const i = perBranch.indexOf(Math.max(...perBranch));
    perBranch[i] -= 1;
    total -= 1;
  }
  while (total < count) {
    const i = perBranch.indexOf(Math.min(...perBranch));
    perBranch[i] += 1;
    total += 1;
  }

  const out: VeinStarSlot[] = [];
  for (let bi = 0; bi < branches.length; bi += 1) {
    const branch = branches[bi];
    const n = perBranch[bi];
    for (let i = 0; i < n; i += 1) {
      // 裁掉翅根汇聚段（STAR_ROOT_CUT），星点沿脉外段均匀排成星链，最后一颗收在脉梢作亮尾星
      const uAlong = i === n - 1 ? 0.99 : (i + 0.12 + 0.76 * rnd()) / n;
      const t = STAR_ROOT_CUT + (1 - STAR_ROOT_CUT) * uAlong;
      const [u, v] = sampleVeinUv(branch.pts, t);
      const jitterScale = radius * 0.004;
      const position = mapVeinToStar(
        branch,
        u,
        v,
        radius,
        center,
        tilt,
        (rnd() - 0.5) * jitterScale,
        (rnd() - 0.5) * jitterScale,
        (rnd() - 0.5) * radius * 0.012,
      );
      const r = Math.hypot(position[0] - center[0], position[1] - center[1]);
      const tip = i === n - 1;
      const core = tip || branch.main || (!branch.main && i === 0) ? 1 : 0;
      out.push({
        position,
        branch: branch.main ? 0 : 1,
        branchIndex: bi,
        t,
        core,
        // returnOrder 小的先回收（shader: ret = smoothstep(order, order+0.18, uReturn)），
        // 因此外圈给更小的 order：回收时外圈星先踏上归途、近核最后归脉，全部在 0.8125 归位。
        returnOrder: Math.max(0, Math.min(0.82, (1 - Math.min(1, r / (radius * 1.08))) * 0.82)),
        // 星等分级：主干星略大、支脉星小，脉梢收尾亮星明显大一圈（星座的「主星」语法）
        size: (tip ? 0.046 : branch.main ? 0.032 : 0.024) + 0.012 * rnd(),
      });
    }
  }
  return out;
}

/**
 * 星图的脉络连线折线（与星点完全同一套 `mapVeinToStar` 映射）：
 * 每条真实脉在外段 `t ∈ [STAR_ROOT_CUT, 1]` 采样 22 点连成折线，共 30 条，交由 `starMap`
 * 用同一自转函数绘制。不画翅根汇聚段，避免 30 根线汇于两个奇点读成伞骨/引线。
 */
export function buildVeinStarSegments(
  center: [number, number, number],
  radius: number,
  tiltDeg: number,
): [number, number, number][][] {
  const tilt = (tiltDeg * Math.PI) / 180;
  const polylines: [number, number, number][][] = [];
  for (const branch of listStarBranches()) {
    const line: [number, number, number][] = [];
    for (let i = 0; i <= 21; i += 1) {
      const t = STAR_ROOT_CUT + (1 - STAR_ROOT_CUT) * (i / 21);
      const [u, v] = sampleVeinUv(branch.pts, t);
      line.push(mapVeinToStar(branch, u, v, radius, center, tilt));
    }
    polylines.push(line);
  }
  return polylines;
}

/**
 * 由同一份脉序数据生成 GLSL 距离场语句，让翅膜着色器的脉处厚度 / 霜附着 /
 * 暖融解严格沿真实翅脉（不是正弦叶脉网格）。
 * 在 (u,v) 参数空间做线段距离，主干略粗，前缘脉 C 加厚。
 */
export function buildVeinGLSL(kind: WingKind): string {
  const fmt = (n: number) => n.toFixed(4);
  const line = (path: { main: boolean; pts: [number, number][] }): string => {
    // 折线拆成相邻段，取最小距离（segDist 已在片元里定义）
    const segs: string[] = [];
    for (let i = 0; i < path.pts.length - 1; i += 1) {
      const [ax, av] = path.pts[i];
      const [bx, bv] = path.pts[i + 1];
      const w = path.main ? 0.022 : i === 0 && av > 0.8 ? 0.028 : 0.015;
      segs.push(`d = min(d, segDist(uv, vec2(${fmt(av)}, ${fmt(ax)}), vec2(${fmt(bv)}, ${fmt(bx)})) / ${w.toFixed(3)});`);
    }
    return segs.join('\n      ');
  };
  return VEIN_PATHS[kind].map(line).join('\n      ');
}
