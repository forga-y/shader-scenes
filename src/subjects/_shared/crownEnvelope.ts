import type { ContourPoint } from './contour';

/**
 * 轮廓 → 冠层包络：主体无关的通用核心。
 *
 * 与 `contour.ts`（轮廓 → 剪影）并列，都是"形体来源"公共设施。
 * 新增任意主体（树、蝶、兽）时这两个文件一行不改，只换 contour 数据。
 *
 * 为什么需要包络：从参考图采集的是**整棵**剪影，底部那段细的是树干
 * 而不是树冠。若把整树高度直接当冠层高度，冠层底部会落在树干段、
 * 被错误收窄。`crownStart` 把轮廓里的树干段裁掉，再把冠层段
 * [crownStart, 1] 拉伸到 [0, 1]。
 */

export interface CrownEnvelope {
  /**
   * 冠层归一化高度（0 = 冠层底 / 主干分叉处，1 = 树顶）
   * → 该处最大半宽（0..1，1 = 最大冠幅）
   */
  halfWidthAt: (normalizedHeight: number) => number;
  /** 轮廓最高点，单位由采集时的纵横比决定 */
  readonly height: number;
  /** 轮廓最大半宽，恒为 1（采集时归一化） */
  readonly halfWidth: number;
  /** 冠层最宽处的归一化高度：圆冠偏下、尖冠偏上 */
  readonly peakAt: number;
  /** 冠顶圆钝度：圆冠 ≈0.5，尖冠 ≈0 */
  readonly topWidth: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * 把采集到的右半边轮廓转成冠层包络查询。
 *
 * @param contour 右半边轮廓点（x>=0，y 单调，顶端→底端）
 * @param crownStart 冠层在整树高度里的起点比例；树干段在此之下被裁掉
 */
export function createCrownEnvelope(
  contour: readonly ContourPoint[],
  crownStart = 0.28,
): CrownEnvelope {
  const right = contour
    .filter(([x]) => x >= 0)
    .map(([x, y]) => ({ x, y }))
    .sort((a, b) => a.y - b.y);

  const height = right[right.length - 1].y;
  const halfWidth = right.reduce((m, p) => Math.max(m, p.x), 0);
  const crownBaseY = crownStart * height;

  const halfWidthAt = (normalizedHeight: number): number => {
    const crownT = clamp01(normalizedHeight);
    const h = crownBaseY + crownT * (height - crownBaseY);
    // 二分定位 h 落在哪两个采样点之间（点列按 y 升序）
    let lo = 0;
    let hi = right.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (right[mid].y <= h) lo = mid;
      else hi = mid;
    }
    const a = right[lo];
    const b = right[hi];
    const span = b.y - a.y;
    const t = span > 1e-9 ? (h - a.y) / span : 0;
    return (a.x + (b.x - a.x) * t) / halfWidth;
  };

  let peakY = crownBaseY;
  let peakW = -1;
  for (const p of right) {
    if (p.y < crownBaseY || p.x <= peakW) continue;
    peakW = p.x;
    peakY = p.y;
  }
  const peakAt = clamp01((peakY - crownBaseY) / (height - crownBaseY));
  const topWidth = clamp01(halfWidthAt(0.92));

  return { halfWidthAt, height, halfWidth, peakAt, topWidth };
}
