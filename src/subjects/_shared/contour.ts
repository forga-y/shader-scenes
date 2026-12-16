/**
 * 轮廓 → 剪影 → IoU：主体形体拟合的公共基础设施。
 *
 * 这套东西解决的是**一个通用问题**：
 * "我要一个形体，它在前视投影下必须是这个轮廓。"
 *
 * 为什么要它：
 * 直接手调三维形体的参数（椭球位置/半径/融合半径）是一个**没有目标**的搜索。
 * 十几个参数互相耦合，改一处崩三处，肉眼在"像熊/像狮/像猫"之间反复漂移，
 * 永远不会收敛——这不是能力问题，是**缺少可度量目标**的方法问题。
 *
 * 有了轮廓，问题就变成有唯一最优解的形状拟合：
 *   IoU(渲染剪影, 目标轮廓) → max
 * 轮廓是**人能看、能改、能一眼判断对错**的唯一介入点；
 * 其余全部交给优化器。
 *
 * 换主体（蝴蝶 / 鹿 / 狼 / 花）时：只换轮廓数据，这套代码一行不动。
 */

export type ContourPoint = readonly [number, number];

export interface Bounds2 {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Mask {
  data: Uint8Array;
  width: number;
  height: number;
}

/**
 * 把右半边轮廓镜像成闭合多边形。
 *
 * 主体几乎都是左右对称的（虎、蝶、鹿），只标半边能省一半标注量，
 * 也天然保证左右严格对称——手标两边永远会有几像素的不对称，
 * 那种不对称在缩略图上会读成"歪"。
 *
 * @param half 从顶部中线出发、沿右侧下行到底部中线的点序列（含两端的中线点）
 */
export function mirrorContour(half: readonly ContourPoint[]): ContourPoint[] {
  const full: ContourPoint[] = [...half];
  // 反转后镜像，去掉首尾两个中线点避免重复顶点
  for (let i = half.length - 2; i >= 1; i -= 1) {
    full.push([-half[i][0], half[i][1]]);
  }
  return full;
}

/** 轮廓的轴对齐包围盒 */
export function contourBounds(points: readonly ContourPoint[]): Bounds2 {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * 射线法多边形栅格化。
 *
 * @param points 闭合多边形顶点
 * @param width 输出宽
 * @param height 输出高
 * @param bounds 世界坐标范围；null 时用轮廓自身包围盒
 */
export function rasterizePolygon(
  points: readonly ContourPoint[],
  width: number,
  height: number,
  bounds?: Bounds2 | null,
): Mask {
  const b = bounds ?? contourBounds(points);
  const spanX = b.maxX - b.minX || 1;
  const spanY = b.maxY - b.minY || 1;
  const data = new Uint8Array(width * height);
  const xs: number[] = [];

  for (let py = 0; py < height; py += 1) {
    // 像素中心映射到世界坐标（y 轴翻转：图像行向下，世界 y 向上）
    const wy = b.maxY - ((py + 0.5) / height) * spanY;
    xs.length = 0;

    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const c = points[(i + 1) % points.length];
      const ay = a[1];
      const cy = c[1];
      if (ay === cy) continue;
      // 半开区间，避免顶点被重复计数
      if (wy >= Math.min(ay, cy) && wy < Math.max(ay, cy)) {
        const t = (wy - ay) / (cy - ay);
        xs.push(a[0] + (c[0] - a[0]) * t);
      }
    }

    if (xs.length < 2) continue;
    xs.sort((m, n) => m - n);

    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(b.minX, xs[k]);
      const x1 = Math.min(b.maxX, xs[k + 1]);
      if (x1 <= x0) continue;
      let px0 = Math.floor(((x0 - b.minX) / spanX) * width);
      let px1 = Math.ceil(((x1 - b.minX) / spanX) * width);
      if (px0 < 0) px0 = 0;
      if (px1 > width) px1 = width;
      for (let px = px0; px < px1; px += 1) data[py * width + px] = 1;
    }
  }

  return { data, width, height };
}

/**
 * SDF 的前视剪影。
 *
 * 判据：沿 -z 方向是否存在 sdf < 0 的采样点。
 * 用从前往后的粗步进 + 命中即返回，大多数像素几步就命中，代价很低。
 */
export function sdfSilhouette(
  sdf: (x: number, y: number, z: number) => number,
  width: number,
  height: number,
  bounds: Bounds2,
  zMax: number,
  zMin: number,
  zSteps = 48,
): Mask {
  const spanX = bounds.maxX - bounds.minX;
  const spanY = bounds.maxY - bounds.minY;
  const data = new Uint8Array(width * height);
  const dz = (zMax - zMin) / zSteps;

  for (let py = 0; py < height; py += 1) {
    const wy = bounds.maxY - ((py + 0.5) / height) * spanY;
    for (let px = 0; px < width; px += 1) {
      const wx = bounds.minX + ((px + 0.5) / width) * spanX;
      for (let s = 0; s <= zSteps; s += 1) {
        if (sdf(wx, wy, zMax - s * dz) < 0) {
          data[py * width + px] = 1;
          break;
        }
      }
    }
  }

  return { data, width, height };
}

/** 裁到紧包围盒；全空时返回 1×1 空掩码 */
export function tightCrop(mask: Mask): Mask {
  const { data, width, height } = mask;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!data[y * width + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) return { data: new Uint8Array(1), width: 1, height: 1 };

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      out[y * w + x] = data[(y + minY) * width + (x + minX)];
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * 归一化到 N×N。
 *
 * 这一步让 IoU 对**整体缩放与平移不敏感**——拟合只关心形状，
 * 不关心这个形体在头部单位里到底多大。否则优化器会先去调全局尺寸，
 * 而全局尺寸对"像不像"没有任何贡献。
 */
export function normalizeMask(mask: Mask, size: number): Uint8Array {
  const out = new Uint8Array(size * size);
  const { data, width, height } = mask;
  for (let y = 0; y < size; y += 1) {
    const sy = Math.min(height - 1, Math.floor((y / size) * height));
    for (let x = 0; x < size; x += 1) {
      const sx = Math.min(width - 1, Math.floor((x / size) * width));
      out[y * size + x] = data[sy * width + sx];
    }
  }
  return out;
}

/** 交并比；两个同尺寸的 0/1 掩码 */
export function iou(a: Uint8Array, b: Uint8Array): number {
  let inter = 0;
  let union = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const p = a[i] !== 0;
    const q = b[i] !== 0;
    if (p && q) inter += 1;
    if (p || q) union += 1;
  }
  return union === 0 ? 0 : inter / union;
}

/** 一行式：把轮廓与 SDF 剪影都归一化后求 IoU */
export function silhouetteScore(
  targetNormalized: Uint8Array,
  candidateMask: Mask,
  size: number,
): number {
  return iou(targetNormalized, normalizeMask(tightCrop(candidateMask), size));
}
