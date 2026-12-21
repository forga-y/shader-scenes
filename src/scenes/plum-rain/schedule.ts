import {
  buildPlumSkeleton,
  type PlumAnchor,
  type PlumBlossomTiming,
} from '../../subjects/flora/plum';

/**
 * 《夜梅微雨 · 落花星雨》的落花时间表（纯数据，确定性）。
 *
 * 108 朵花按「离瓶口越远越先松手」（`reach` 降序）排定名次：
 * - 离枝：5.2s（F0313）第一朵 → 11.5s 已落九成 → 15.5s 第 106 朵 → 17.0s 第 107 朵 → 18.0s（F1081）最后一朵；
 * - 落水：下落时长随名次从 0.80s 线性增到 1.10s，于是第一朵恰在 6.0s（F0361）触水、
 *   最后一朵恰在 19.1s（F1147）触水——星数 108 守恒；
 * - 归枝：26.0s（F1561）起按同一名次依次离水（26.0–27.5s），升空 1.15–1.5s，
 *   全部在 29.0s（F1741）前归位。
 *
 * 所有时刻以归一化进度（0..1）表达，与 30s 时间轴对应。
 */

export const PLUM_DURATION = 30;
export const PLUM_SEED = 20260707;

/** (秒, 截至此刻已离枝朵数)：单调不减；名次 rank（0 起）在计数越过 rank 的时刻离枝 */
const RELEASE_COUNT_KEYS: readonly (readonly [seconds: number, count: number])[] = [
  [5.2, 0],
  [6.0, 1],
  [6.5, 4],
  [7.0, 9],
  [7.5, 16],
  [8.0, 24],
  [8.5, 34],
  [9.0, 44],
  [9.5, 55],
  [10.0, 65],
  [10.5, 74],
  [11.0, 83],
  [11.5, 90],
  [12.0, 93],
  [12.5, 96],
  [13.0, 99],
  [13.5, 101],
  [14.0, 103],
  [14.5, 104],
  [15.0, 105],
  [16.5, 106],
  [18.0, 107],
];

function releaseSecondsForRank(rank: number): number {
  for (let i = 0; i < RELEASE_COUNT_KEYS.length - 1; i += 1) {
    const [tA, cA] = RELEASE_COUNT_KEYS[i];
    const [tB, cB] = RELEASE_COUNT_KEYS[i + 1];
    if (rank >= cA && rank <= cB) {
      if (cB === cA) continue;
      const u = (rank - cA) / (cB - cA);
      return tA + (tB - tA) * u;
    }
  }
  return RELEASE_COUNT_KEYS[RELEASE_COUNT_KEYS.length - 1][0];
}

export interface PlumSchedule {
  anchors: PlumAnchor[];
  /** 与 anchors 同序：每朵花的生命周期时刻（进度 0..1，fallSpeed = 1） */
  timings: PlumBlossomTiming[];
  /** 每朵花的离枝时刻（进度） */
  releaseAt: number[];
  /** 每朵花的落水时刻（进度，fallSpeed = 1） */
  landAt: number[];
  /** 每朵花的离水时刻（进度） */
  returnStart: number[];
  /** 每朵花的归位时刻（进度） */
  returnEnd: number[];
}

export function createPlumSchedule(seed = PLUM_SEED): PlumSchedule {
  const skeleton = buildPlumSkeleton(seed);
  const anchors = skeleton.anchors;
  const count = anchors.length;

  // 名次：reach 降序（梢头 → 近瓶口）；同距时高的先落，再按索引稳定排序
  const order = anchors
    .map((anchor) => anchor.index)
    .sort((a, b) => {
      const ra = anchors[a].reach;
      const rb = anchors[b].reach;
      if (Math.abs(ra - rb) > 1e-6) return rb - ra;
      const ya = anchors[a].position.y;
      const yb = anchors[b].position.y;
      if (Math.abs(ya - yb) > 1e-6) return yb - ya;
      return a - b;
    });

  const rankOf = new Int32Array(count);
  for (let rank = 0; rank < count; rank += 1) {
    rankOf[order[rank]] = rank;
  }

  const releaseAt = new Array<number>(count).fill(0);
  const landAt = new Array<number>(count).fill(0);
  const returnStart = new Array<number>(count).fill(0);
  const returnEnd = new Array<number>(count).fill(0);
  const timings: PlumBlossomTiming[] = new Array<PlumBlossomTiming>(count);

  const lastMoment = 29.0;

  for (let i = 0; i < count; i += 1) {
    const anchor = anchors[i];
    const rank = rankOf[i];
    const frac = count > 1 ? rank / (count - 1) : 0;

    const releaseSec = releaseSecondsForRank(rank);
    const fallSec = 0.8 + 0.3 * frac;
    const landSec = releaseSec + fallSec;

    const returnSec = 26.0 + 1.5 * frac;
    const heightT = Math.max(0, Math.min(1, anchor.position.y / 2.9));
    let riseSec = 1.15 + 0.35 * heightT;
    riseSec = Math.min(riseSec, Math.max(0.6, lastMoment - returnSec));
    const returnEndSec = returnSec + riseSec;

    releaseAt[i] = releaseSec / PLUM_DURATION;
    landAt[i] = landSec / PLUM_DURATION;
    returnStart[i] = returnSec / PLUM_DURATION;
    returnEnd[i] = returnEndSec / PLUM_DURATION;

    timings[i] = {
      releaseAt: releaseAt[i],
      baseFallDur: fallSec / PLUM_DURATION,
      returnStart: returnStart[i],
      riseDur: riseSec / PLUM_DURATION,
    };
  }

  return { anchors, timings, releaseAt, landAt, returnStart, returnEnd };
}
