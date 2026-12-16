import { createSeededRandom } from '../../../utils/random';

/**
 * 程序化虎首：SDF 组合 → Surface Nets 网格 → 面积加权表面撒点。
 *
 * 为什么不用图片/线稿：
 * 旧版把一张手写贝塞尔 SVG 线稿光栅化后采样，得到的是**一层线框**——
 * 没有面、没有厚度、没有明暗，而且手写曲线画不出老虎的体量关系。
 * 老虎的识别特征（宽颊、圆耳、阔鼻、粗颈、条纹）是体量，不是几条曲线的走向。
 *
 * 这里改为直接定义三维形体：
 *   1. 用平滑并集把颅顶、颊、颊鬃、吻、鼻梁、下颌、眉骨、耳、颈拼成一个 SDF；
 *   2. 用平滑差集挖出眼窝；
 *   3. Surface Nets 提取等值面网格；
 *   4. 按面积（再乘以"面部更密"的权重）在网格上撒点，并从 SDF 梯度取法线。
 *
 * 性能：SDF 一次求值约 0.8µs（17 个图元），所以**不能**用"包围盒内随机取点 +
 * 薄壳筛选"——那需要 370 万次求值（约 3 秒）。Surface Nets 只需要在网格节点上
 * 求值一次（约 15 万次，~120ms），其余都是廉价的线性代数。
 */

/** 平滑阶跃；允许 a > b（递减） */
const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 平滑并集 */
const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** 平滑差集（从 a 里挖掉 b） */
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** 椭球近似 SDF（iq 的两段式，误差在平滑并集里可接受） */
const sdEllipsoid = (
  px: number, py: number, pz: number,
  cx: number, cy: number, cz: number,
  rx: number, ry: number, rz: number,
): number => {
  const x = px - cx;
  const y = py - cy;
  const z = pz - cz;
  const ax = x / rx;
  const ay = y / ry;
  const az = z / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / rx;
  const by = ay / ry;
  const bz = az / rz;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  if (k1 < 1e-9) return -Math.min(rx, ry, rz);
  return (k0 * (k0 - 1)) / k1;
};

const sdCapsule = (
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  r: number,
): number => {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  let h = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz);
  h = h < 0 ? 0 : h > 1 ? 1 : h;
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
};

/** 眼窝中心（头部单位）；双眸光核就落在这里 */
export const TIGER_EYE_CENTER: readonly [number, number, number] = [0.32, 0.13, 0.66];

/**
 * 虎首形体参数。
 *
 * 这些数字**不该**由手调。它们是拟合的产物：
 * 给定一条显式轮廓（`contour.ts`），由 `scripts/fit-subject.mjs`
 * 最大化「渲染剪影 ∩ 目标轮廓」的 IoU 求解得到。
 *
 * 为什么必须这样：手调 20 多个 SDF 数字、靠肉眼判断"像不像虎"，
 * 是一个没有目标的搜索——必然在熊/狮/猫之间来回漂。
 * 有了轮廓就有了**可度量的目标**，剩下的交给优化器。
 *
 * 换主体（蝴蝶、鹿、狼）时，换的是轮廓，不是这段代码。
 */
export interface TigerHeadParams {
  crownY: number; crownZ: number;
  crownRx: number; crownRy: number; crownRz: number;
  grooveY: number; grooveZ: number;
  grooveRx: number; grooveRy: number; grooveRz: number; grooveK: number;
  cheekX: number; cheekY: number; cheekZ: number;
  cheekRx: number; cheekRy: number; cheekRz: number; cheekK: number;
  cheek2X: number; cheek2Y: number; cheek2Z: number;
  cheek2Rx: number; cheek2Ry: number; cheek2Rz: number; cheek2K: number;
  muzzleY: number; muzzleZ: number;
  muzzleRx: number; muzzleRy: number; muzzleRz: number; muzzleK: number;
  noseY: number; noseZ: number;
  noseRx: number; noseRy: number; noseRz: number; noseK: number;
  bridgeAY: number; bridgeAZ: number; bridgeBY: number; bridgeBZ: number;
  bridgeR: number; bridgeK: number;
  jawY: number; jawZ: number;
  jawRx: number; jawRy: number; jawRz: number; jawK: number;
  browX: number; browY: number; browZ: number;
  browRx: number; browRy: number; browRz: number; browK: number;
  earX: number; earY: number; earZ: number;
  earRx: number; earRy: number; earRz: number; earK: number;
  neckY: number; neckZ: number;
  neckRx: number; neckRy: number; neckRz: number; neckK: number;
}

/**
 * 默认形体。数值来自 `scripts/fit-subject.mjs` 对轮廓的拟合结果。
 * 直接改这里只会破坏拟合一致性——要改形体请改轮廓后重跑拟合。
 */
export const TIGER_HEAD_PARAMS: TigerHeadParams = {
  crownY: 0.23,
  crownZ: -0.08,
  crownRx: 0.7,
  crownRy: 0.665,
  crownRz: 0.72,
  grooveY: 0.32,
  grooveZ: -0.02,
  grooveRx: 0.2,
  grooveRy: 0.07,
  grooveRz: 0.3,
  grooveK: 0.05,
  cheekX: 0.52,
  cheekY: -0.04,
  cheekZ: 0.04,
  cheekRx: 0.363,
  cheekRy: 0.39,
  cheekRz: 0.36,
  cheekK: 0.18,
  cheek2X: 0.75,
  cheek2Y: -0.298,
  cheek2Z: -0.1,
  cheek2Rx: 0.29,
  cheek2Ry: 0.4,
  cheek2Rz: 0.26,
  cheek2K: 0.14,
  muzzleY: -0.24,
  muzzleZ: 0.58,
  muzzleRx: 0.34,
  muzzleRy: 0.22,
  muzzleRz: 0.3,
  muzzleK: 0.16,
  noseY: -0.12,
  noseZ: 0.86,
  noseRx: 0.15,
  noseRy: 0.1,
  noseRz: 0.1,
  noseK: 0.06,
  bridgeAY: 0.1,
  bridgeAZ: 0.5,
  bridgeBY: -0.14,
  bridgeBZ: 0.78,
  bridgeR: 0.115,
  bridgeK: 0.1,
  jawY: -0.5,
  jawZ: 0.42,
  jawRx: 0.26,
  jawRy: 0.15,
  jawRz: 0.24,
  jawK: 0.12,
  browX: 0.34,
  browY: 0.28,
  browZ: 0.44,
  browRx: 0.22,
  browRy: 0.11,
  browRz: 0.17,
  browK: 0.08,
  earX: 0.342,
  earY: 0.72,
  earZ: -0.06,
  earRx: 0.27,
  earRy: 0.337,
  earRz: 0.1,
  earK: 0.07,
  neckY: -0.916,
  neckZ: -0.32,
  neckRx: 0.595,
  neckRy: 0.58,
  neckRz: 0.5,
  neckK: 0.22,
};

/**
 * 由参数构造虎首 SDF。
 *
 * 坐标：x 右、y 上、z 朝向观众；头部半宽约 1.0。
 *
 * 体量关系按真实虎首的前视比例摆放——**上窄下宽**是虎与熊/猫的第一分界：
 *   颅顶宽而平（两耳间有浅沟，形成「M」形顶线）→ 太阳穴略凹 →
 *   颊在眼下外扩 → 颊鬃再外再低（"虎"的关键）→
 *   吻部宽而短 → 鼻头是独立凸起 → 下颌收在吻下方 → 颈托住半身像。
 */
export function createTigerHeadSdf(p: TigerHeadParams): (x: number, y: number, z: number) => number {
  return (x: number, y: number, z: number): number => {
    const ax = Math.abs(x);

    // 颅顶：宽而扁，为「M」形顶线打底
    let d = sdEllipsoid(x, y, z, 0, p.crownY, p.crownZ, p.crownRx, p.crownRy, p.crownRz);

    // 两耳之间的中央浅沟：强化老虎头顶的「M」轮廓，避免圆顶读成熊
    d = smax(d, -sdEllipsoid(x, y, z, 0, p.grooveY, p.grooveZ, p.grooveRx, p.grooveRy, p.grooveRz), p.grooveK);

    // 颊：从眼下开始外扩（太阳穴处后缩）
    d = smin(d, sdEllipsoid(ax, y, z, p.cheekX, p.cheekY, p.cheekZ, p.cheekRx, p.cheekRy, p.cheekRz), p.cheekK);
    // 颊鬃：更外、更低、更靠后 —— 虎脸的宽度来自这里
    d = smin(d, sdEllipsoid(ax, y, z, p.cheek2X, p.cheek2Y, p.cheek2Z, p.cheek2Rx, p.cheek2Ry, p.cheek2Rz), p.cheek2K);

    // 吻部：宽、短、略靠前
    d = smin(d, sdEllipsoid(x, y, z, 0, p.muzzleY, p.muzzleZ, p.muzzleRx, p.muzzleRy, p.muzzleRz), p.muzzleK);
    // 鼻头：一颗独立凸起，让鼻梁在侧光下有落点
    d = smin(d, sdEllipsoid(x, y, z, 0, p.noseY, p.noseZ, p.noseRx, p.noseRy, p.noseRz), p.noseK);
    // 鼻梁
    d = smin(d, sdCapsule(x, y, z, 0, p.bridgeAY, p.bridgeAZ, 0, p.bridgeBY, p.bridgeBZ, p.bridgeR), p.bridgeK);
    // 下颌
    d = smin(d, sdEllipsoid(x, y, z, 0, p.jawY, p.jawZ, p.jawRx, p.jawRy, p.jawRz), p.jawK);

    // 眉骨：更突出，压暗眼上阴影带
    d = smin(d, sdEllipsoid(ax, y, z, p.browX, p.browY, p.browZ, p.browRx, p.browRy, p.browRz), p.browK);

    // 耳：顶角，略大、略圆
    d = smin(d, sdEllipsoid(ax, y, z, p.earX, p.earY, p.earZ, p.earRx, p.earRy, p.earRz), p.earK);

    // 颈：宽而低，托住头部
    d = smin(d, sdEllipsoid(x, y, z, 0, p.neckY, p.neckZ, p.neckRx, p.neckRy, p.neckRz), p.neckK);

    // 眼窝（平滑挖除）
    d = smax(d, -sdEllipsoid(ax, y, z, TIGER_EYE_CENTER[0], TIGER_EYE_CENTER[1], TIGER_EYE_CENTER[2], 0.1, 0.075, 0.1), 0.05);

    return d;
  };
}

/** 默认形体的 SDF（拟合结果） */
export const tigerHeadSdf = createTigerHeadSdf(TIGER_HEAD_PARAMS);

/** 头部单位下的包围盒；四周留出 > 1 个网格单元的余量，避免等值面被边界切断 */
const BOUNDS_MIN: readonly [number, number, number] = [-1.1, -1.32, -0.88];
const BOUNDS_MAX: readonly [number, number, number] = [1.1, 1.06, 1.02];

interface SurfaceNetMesh {
  verts: Float32Array;
  quads: Int32Array;
}

/**
 * Naive Surface Nets：每个存在符号变化的单元生成一个顶点（位于各条穿越边的中点平均），
 * 每条存在符号变化的网格边生成一个四边形（连接共享该边的 4 个单元）。
 *
 * 只需要顶点位置与四边形连接关系——法线另外从 SDF 梯度取，
 * 所以不需要关心绕序（渲染是加法混合、无深度写入、背面按法线剔除）。
 */
function buildSurfaceNets(
  sdf: (x: number, y: number, z: number) => number,
  cell: number,
): SurfaceNetMesh {
  const nx = Math.ceil((BOUNDS_MAX[0] - BOUNDS_MIN[0]) / cell);
  const ny = Math.ceil((BOUNDS_MAX[1] - BOUNDS_MIN[1]) / cell);
  const nz = Math.ceil((BOUNDS_MAX[2] - BOUNDS_MIN[2]) / cell);
  const sx = nx + 1;
  const sy = ny + 1;
  const sz = nz + 1;

  const values = new Float32Array(sx * sy * sz);
  let p = 0;
  for (let k = 0; k < sz; k += 1) {
    const z = BOUNDS_MIN[2] + k * cell;
    for (let j = 0; j < sy; j += 1) {
      const y = BOUNDS_MIN[1] + j * cell;
      for (let i = 0; i < sx; i += 1) {
        values[p] = sdf(BOUNDS_MIN[0] + i * cell, y, z);
        p += 1;
      }
    }
  }
  const at = (i: number, j: number, k: number): number => values[i + sx * (j + sy * k)];

  const CORNER: readonly (readonly [number, number, number])[] = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const EDGE: readonly (readonly [number, number])[] = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const verts: number[] = [];
  const cv = new Float32Array(8);

  for (let k = 0; k < nz; k += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        let mask = 0;
        for (let c = 0; c < 8; c += 1) {
          const off = CORNER[c];
          const v = at(i + off[0], j + off[1], k + off[2]);
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let ax = 0;
        let ay = 0;
        let az = 0;
        let crossings = 0;
        for (const [a, b] of EDGE) {
          const va = cv[a];
          const vb = cv[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const ca = CORNER[a];
          const cb = CORNER[b];
          ax += ca[0] + (cb[0] - ca[0]) * t;
          ay += ca[1] + (cb[1] - ca[1]) * t;
          az += ca[2] + (cb[2] - ca[2]) * t;
          crossings += 1;
        }
        cellVert[i + nx * (j + ny * k)] = verts.length / 3;
        verts.push(
          BOUNDS_MIN[0] + (i + ax / crossings) * cell,
          BOUNDS_MIN[1] + (j + ay / crossings) * cell,
          BOUNDS_MIN[2] + (k + az / crossings) * cell,
        );
      }
    }
  }

  const cellAt = (i: number, j: number, k: number): number => cellVert[i + nx * (j + ny * k)];
  const quads: number[] = [];
  for (let k = 1; k < nz; k += 1) {
    for (let j = 1; j < ny; j += 1) {
      for (let i = 1; i < nx; i += 1) {
        const v0 = at(i, j, k);
        // x 向边
        if (v0 < 0 !== at(i + 1, j, k) < 0) {
          const a = cellAt(i, j - 1, k - 1);
          const b = cellAt(i, j, k - 1);
          const c = cellAt(i, j, k);
          const d = cellAt(i, j - 1, k);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d);
        }
        // y 向边
        if (v0 < 0 !== at(i, j + 1, k) < 0) {
          const a = cellAt(i - 1, j, k - 1);
          const b = cellAt(i, j, k - 1);
          const c = cellAt(i, j, k);
          const d = cellAt(i - 1, j, k);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d);
        }
        // z 向边
        if (v0 < 0 !== at(i, j, k + 1) < 0) {
          const a = cellAt(i - 1, j - 1, k);
          const b = cellAt(i, j - 1, k);
          const c = cellAt(i, j, k);
          const d = cellAt(i - 1, j, k);
          if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d);
        }
      }
    }
  }

  return { verts: new Float32Array(verts), quads: new Int32Array(quads) };
}

/** SDF 梯度（归一化），用前向差分：4 次求值 */
function sdfNormal(
  sdf: (x: number, y: number, z: number) => number,
  x: number,
  y: number,
  z: number,
  out: Float32Array,
  offset: number,
): void {
  const e = 0.004;
  const d0 = sdf(x, y, z);
  let gx = sdf(x + e, y, z) - d0;
  let gy = sdf(x, y + e, z) - d0;
  let gz = sdf(x, y, z + e) - d0;
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  gx /= len;
  gy /= len;
  gz /= len;
  out[offset] = gx;
  out[offset + 1] = gy;
  out[offset + 2] = gz;
}

/**
 * 表面识别特征：条纹压暗与白毛增益。
 *
 * 这是"像不像老虎"的一半答案（另一半是体量）。
 * 条纹的走向按真实虎首分区：
 *   - 颊与颈：竖向弧形条带；
 *   - 额头：横向条带（"王"字意象）；
 *   - 吻部、鼻梁中线、下颌：留白。
 * 另外补三处"五官"：鼻头、嘴线 + 人中、眼周暗环。
 * 没有它们，头就是一个带条纹的球。
 */
function surfaceFeatures(x: number, y: number, z: number): [number, number] {
  const ax = Math.abs(x);

  // --- 白毛区：吻周、下颌、眼下颊斑 ---
  const muzzle = sstep(0.31, 0.19, Math.sqrt(x * x + (y + 0.27) * (y + 0.27) * 1.5)) * sstep(0.3, 0.5, z);
  const chin =
    sstep(0.24, 0.11, Math.sqrt(x * x * 0.8 + (y + 0.56) * (y + 0.56) * 1.9)) * sstep(0.2, 0.4, z);
  const cheekPatch =
    sstep(0.18, 0.06, Math.sqrt((ax - 0.47) * (ax - 0.47) + (y + 0.14) * (y + 0.14))) * sstep(0.15, 0.4, z);
  // 白毛不能太强：白斑一旦过曝，体积会被压平成一块亮斑（旧版渲染就是这样塌的）
  const white = Math.max(muzzle * 0.85, chin, cheekPatch * 0.45);

  // --- 条纹 ---
  // 1) 颊侧与颈侧：竖向弧形条带。阈值收窄到 0.52–0.66（暗部约占 1/5）：
  //    虎纹是**细而清晰的条**，粗黑带会把脸读成斑马或熊猫。
  const cheekBand = Math.sin(x * 23 + Math.sin(y * 3.1 + z * 2.4) * 2.1);
  let stripe = sstep(0.52, 0.66, cheekBand);

  // 2) 额头："王"字纹 —— 额心三道横向短纹 + 一道中竖纹。
  //    旧版用连续正弦横带铺满额头，渲染出来是两条粗黑"眉毛"，
  //    整张脸立刻读成熊猫/浣熊。虎的额纹是断开的短笔画，中心留出"王"字结构。
  //    笔画收细、收短，并让上横最长、中横最短——太齐整会读成印刷体。
  const foreheadMask = sstep(0.22, 0.34, y) * sstep(0.36, 0.22, ax);
  const wangH = Math.max(
    sstep(0.032, 0.015, Math.abs(y - (0.36 + 0.05 * ax))) * sstep(0.30, 0.17, ax),
    Math.max(
      sstep(0.026, 0.012, Math.abs(y - 0.475)) * sstep(0.25, 0.14, ax),
      sstep(0.028, 0.013, Math.abs(y - 0.595)) * sstep(0.33, 0.20, ax),
    ),
  );
  const wangV = sstep(0.028, 0.012, ax) * sstep(0.29, 0.34, y) * sstep(0.65, 0.59, y);
  const forehead = Math.max(wangH, wangV) * foreheadMask;
  // 额头区域用"王"字纹替换连续的颊纹
  stripe = Math.max(stripe * (1 - foreheadMask * 0.88), forehead);
  stripe *= (1 - muzzle) * (1 - chin);

  // 颈部（下颌以下）不留条纹：竖向颊纹延续到脖子会读成"柱子"，
  // 也把半身像的底座压得太重。
  stripe *= sstep(-0.98, -0.72, y);

  // 内耳：耳廓里侧压暗，让两只小圆耳从颅顶上分出来
  const earInner =
    sstep(0.17, 0.06, Math.sqrt((ax - 0.40) * (ax - 0.40) * 1.1 + (y - 0.85) * (y - 0.85) * 0.9)) *
    sstep(-0.05, 0.25, z);
  stripe = Math.max(stripe, earInner * 0.8);

  // 鼻梁中线留白
  const bridge = sstep(0.16, 0.05, ax) * sstep(0.34, 0.08, Math.abs(y + 0.02)) * sstep(0.35, 0.55, z);
  stripe *= 1 - bridge;

  // 眼周暗环：虎眼有深色眼线，这也是眼睛在缩略图里读得出来的原因。
  // 收窄、减弱：大块黑眼圈会变成熊猫眼罩。
  const eyeDist = Math.sqrt((ax - 0.32) * (ax - 0.32) + (y - 0.13) * (y - 0.13));
  stripe = Math.max(stripe, sstep(0.15, 0.085, eyeDist) * sstep(0.3, 0.5, z) * 0.55);

  // 鼻头：深色三角（略扁、略小，读成鼻镜而不是熊鼻子）
  const nose =
    sstep(0.145, 0.075, Math.sqrt(ax * ax * 1.2 + (y + 0.15) * (y + 0.15) * 2.6)) * sstep(0.62, 0.78, z);
  stripe = Math.max(stripe, nose);

  // 嘴线（自人中向两侧下撇）与人中（鼻头到嘴的竖线）
  const mouthY = -0.37 - 0.24 * ax;
  const mouth = sstep(0.034, 0.013, Math.abs(y - mouthY)) * sstep(0.23, 0.15, ax) * sstep(0.42, 0.6, z);
  const philtrum =
    sstep(0.022, 0.008, ax) * sstep(-0.38, -0.33, y) * sstep(-0.14, -0.19, y) * sstep(0.6, 0.75, z);
  stripe = Math.max(stripe, mouth, philtrum);

  return [Math.min(1, stripe), white];
}

/** 从正前方沿 -z 找到第一个等值面穿越点（眼窝底壁），返回其 z */
function surfaceZAt(sdf: (x: number, y: number, z: number) => number, x: number, y: number): number {
  let z = BOUNDS_MAX[2];
  let prev = sdf(x, y, z);
  while (z > BOUNDS_MIN[2]) {
    const next = z - 0.02;
    const v = sdf(x, y, next);
    if (prev >= 0 && v < 0) {
      let lo = next;
      let hi = z;
      for (let i = 0; i < 14; i += 1) {
        const mid = (lo + hi) * 0.5;
        if (sdf(x, y, mid) < 0) lo = mid;
        else hi = mid;
      }
      return (lo + hi) * 0.5;
    }
    prev = v;
    z = next;
  }
  return 0;
}

export interface TigerHeadSurface {
  /** 世界单位下的表面点 */
  positions: Float32Array;
  /** 世界单位下的单位法线 */
  normals: Float32Array;
  /** x = 条纹压暗 0..1，y = 白毛增益 0..1，z = 随机种子 */
  features: Float32Array;
  count: number;
  /**
   * 正面壳体网格（世界单位）：把 Surface Nets 的等值面直接交给效果层做
   * "全息底光层"。点云是加法混合的离散采样，单靠点永远有统计涨落（盐粒噪声）；
   * 一层平滑的壳体在底下托住体积，点云只负责纹理、条纹与闪烁。
   */
  skin: {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
  };
  /** 双眸锚点（世界单位），已略微前移使光核浮在眼窝里 */
  eyeAnchors: [number, number, number][];
  /** 主体取景框（世界单位） */
  frame: {
    target: [number, number, number];
    halfWidth: number;
    halfHeight: number;
  };
}

export interface TigerHeadSurfaceOptions {
  /** 头部单位 → 世界单位的缩放；1.0 时头部半宽约 1 */
  scale?: number;
  /** 目标点数 */
  count?: number;
  /** Surface Nets 网格单元（头部单位）。越小越精细，求值次数按立方增长 */
  cell?: number;
  seed?: number;
  /** 形体参数；默认用拟合结果 TIGER_HEAD_PARAMS */
  params?: TigerHeadParams;
}

/**
 * 生成虎首表面点云数据。
 *
 * 采样权重 = 四边形面积 × 区域密度（面部更密、颈部更疏）× 背面剔除。
 * 背面必须在生成阶段就剔除：点云是加法混合且不写深度，
 * 背面的点会穿透正面叠上来，把体积糊成一片。
 */
export function createTigerHeadSurface(options: TigerHeadSurfaceOptions = {}): TigerHeadSurface {
  const scale = options.scale ?? 2.6;
  const targetCount = options.count ?? 130_000;
  const cell = options.cell ?? 0.04;
  const random = createSeededRandom(options.seed ?? 20261213);
  const sdf = createTigerHeadSdf(options.params ?? TIGER_HEAD_PARAMS);

  const { verts, quads } = buildSurfaceNets(sdf, cell);
  const vertCount = verts.length / 3;

  // 顶点法线：每个顶点只求一次梯度，采样点用双线性插值
  const vertNormals = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i += 1) {
    sdfNormal(sdf, verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2], vertNormals, i * 3);
  }

  // 每个四边形的采样权重
  const quadCount = quads.length / 4;
  const cumulative = new Float64Array(quadCount);
  const quadWeight = new Float32Array(quadCount);
  let total = 0;
  for (let q = 0; q < quadCount; q += 1) {
    const a = quads[q * 4] * 3;
    const b = quads[q * 4 + 1] * 3;
    const c = quads[q * 4 + 2] * 3;
    const d = quads[q * 4 + 3] * 3;

    // 四边形面积 ≈ 两条对角线叉积的一半
    const d1x = verts[c] - verts[a];
    const d1y = verts[c + 1] - verts[a + 1];
    const d1z = verts[c + 2] - verts[a + 2];
    const d2x = verts[d] - verts[b];
    const d2y = verts[d + 1] - verts[b + 1];
    const d2z = verts[d + 2] - verts[b + 2];
    const cx = d1y * d2z - d1z * d2y;
    const cy = d1z * d2x - d1x * d2z;
    const cz = d1x * d2y - d1y * d2x;
    const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);

    const mx = (verts[a] + verts[b] + verts[c] + verts[d]) * 0.25;
    const my = (verts[a + 1] + verts[b + 1] + verts[c + 1] + verts[d + 1]) * 0.25;
    const mz = (verts[a + 2] + verts[b + 2] + verts[c + 2] + verts[d + 2]) * 0.25;
    const nz = (vertNormals[a + 2] + vertNormals[b + 2] + vertNormals[c + 2] + vertNormals[d + 2]) * 0.25;

    // 背面剔除：法线明显背向观众的整块四边形直接不采样
    if (nz < -0.1) {
      quadWeight[q] = 0;
      cumulative[q] = total;
      continue;
    }

    // 采样权重按**投影面积**而不是表面积：area × nz。
    // 表面积加权会让轮廓处（表面与视线近乎平行）挤进大量点，
    // 投影后轮廓亮、内部暗——点云会读成"一圈描边"，正是旧版线框的病。
    // 按投影面积加权后屏幕密度均匀，体积交给着色器的兰伯特与菲涅尔去表达。
    const projected = Math.max(0.05, nz);
    // 面部更密、颈部更疏：把有限的点数花在识别特征上
    const faceDensity = 0.42 + 0.58 * sstep(-0.75, -0.05, my) * sstep(-0.3, 0.3, mz);

    const w = area * projected * faceDensity;
    quadWeight[q] = w;
    total += w;
    cumulative[q] = total;
  }

  const positions = new Float32Array(targetCount * 3);
  const normals = new Float32Array(targetCount * 3);
  const features = new Float32Array(targetCount * 3);

  let written = 0;
  let guard = 0;
  while (written < targetCount && guard < targetCount * 4) {
    guard += 1;
    // 二分查找落在哪个四边形
    const r = random() * total;
    let lo = 0;
    let hi = quadCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] < r) lo = mid + 1;
      else hi = mid;
    }
    if (quadWeight[lo] <= 0) continue;

    const ia = quads[lo * 4] * 3;
    const ib = quads[lo * 4 + 1] * 3;
    const ic = quads[lo * 4 + 2] * 3;
    const id = quads[lo * 4 + 3] * 3;

    const u = random();
    const v = random();
    const w00 = (1 - u) * (1 - v);
    const w10 = u * (1 - v);
    const w11 = u * v;
    const w01 = (1 - u) * v;

    const hx = verts[ia] * w00 + verts[ib] * w10 + verts[ic] * w11 + verts[id] * w01;
    const hy = verts[ia + 1] * w00 + verts[ib + 1] * w10 + verts[ic + 1] * w11 + verts[id + 1] * w01;
    const hz = verts[ia + 2] * w00 + verts[ib + 2] * w10 + verts[ic + 2] * w11 + verts[id + 2] * w01;

    let nx = vertNormals[ia] * w00 + vertNormals[ib] * w10 + vertNormals[ic] * w11 + vertNormals[id] * w01;
    let ny =
      vertNormals[ia + 1] * w00 + vertNormals[ib + 1] * w10 + vertNormals[ic + 1] * w11 + vertNormals[id + 1] * w01;
    let nz =
      vertNormals[ia + 2] * w00 + vertNormals[ib + 2] * w10 + vertNormals[ic + 2] * w11 + vertNormals[id + 2] * w01;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    // 剔除法线背向观众的面片边缘（双线性插值后可能翻到背面）
    if (nz < -0.1) continue;

    const [stripe, white] = surfaceFeatures(hx, hy, hz);

    positions[written * 3] = hx * scale;
    positions[written * 3 + 1] = hy * scale;
    positions[written * 3 + 2] = hz * scale;
    normals[written * 3] = nx;
    normals[written * 3 + 1] = ny;
    normals[written * 3 + 2] = nz;
    features[written * 3] = stripe;
    features[written * 3 + 1] = white;
    features[written * 3 + 2] = random();
    written += 1;
  }

  const eyeZ = surfaceZAt(sdf, TIGER_EYE_CENTER[0], TIGER_EYE_CENTER[1]) + 0.06;
  const eyeAnchors: [number, number, number][] = [
    [-TIGER_EYE_CENTER[0] * scale, TIGER_EYE_CENTER[1] * scale, eyeZ * scale],
    [TIGER_EYE_CENTER[0] * scale, TIGER_EYE_CENTER[1] * scale, eyeZ * scale],
  ];

  // ---- 正面壳体：只保留朝向观众的四边形，避免后脑勺在加法混合下透出来 ----
  const skinPositions = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i += 1) {
    skinPositions[i * 3] = verts[i * 3] * scale;
    skinPositions[i * 3 + 1] = verts[i * 3 + 1] * scale;
    skinPositions[i * 3 + 2] = verts[i * 3 + 2] * scale;
  }
  const skinIndices: number[] = [];
  for (let q = 0; q < quadCount; q += 1) {
    const a = quads[q * 4];
    const b = quads[q * 4 + 1];
    const c = quads[q * 4 + 2];
    const d = quads[q * 4 + 3];
    const nz =
      (vertNormals[a * 3 + 2] + vertNormals[b * 3 + 2] + vertNormals[c * 3 + 2] + vertNormals[d * 3 + 2]) * 0.25;
    if (nz < -0.12) continue;
    skinIndices.push(a, b, c, a, c, d);
  }

  return {
    positions: positions.subarray(0, written * 3),
    normals: normals.subarray(0, written * 3),
    features: features.subarray(0, written * 3),
    count: written,
    eyeAnchors,
    skin: {
      positions: skinPositions,
      normals: vertNormals,
      indices: new Uint32Array(skinIndices),
    },
    frame: {
      // 头部（不含颈）的视觉中心
      target: [0, 0.02 * scale, 0.1 * scale],
      halfWidth: 1.02 * scale,
      halfHeight: 1.06 * scale,
    },
  };
}
