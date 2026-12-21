import type { CameraMove } from '../../types/scene';

/**
 * 《星屑琉璃瓶 · 倒出一片星海》的 30 秒闭环分镜（6 镜头，与脚本八幕对齐）。
 *
 * 基准机位（预设 `vessel-and-galaxy`）：机位 [0, 2.25, 8.2]，注视点 [0, 2.25, 0]，
 * 距离 8.2、水平视线。瓶立在画面正中偏下，星海盘面占画面上半；所有通道都是相对基准机位的偏移。
 *
 * 相邻镜头的边界值刻意保持连续（硬切不可见），但每个镜头内部是独立样条——
 * 两端切线为零，于是每一幕的交界处镜头会自然减速、换气，像剪辑台上的呼吸。
 *
 * 注视点偏移的上限被压在 +0.5 以内：再高就会把瓶底与石台推出画面下缘，
 * 而「瓶空、星海满」的上下对照必须同框。
 *
 * | # | 时间 | 幕 | 运镜 | 画面任务 |
 * | :- | :--- | :--- | :--- | :--- |
 * | 1 | 0–7s | 1–2 | 极慢推镜 1.05→1.00，微升 0→0.6° | 静帧式起幅：瓶、光海、瓶脚柔光 |
 * | 2 | 7–11.5s | 3 | 注视点随羽流上移 +0.5，略拉远 1.00→1.06，俯角 +0.6→+2.0° | 跟着第一束光从瓶口升到顶 |
 * | 3 | 11.5–16s | 4 | 升高俯瞰：俯角 +2.0→+8.0°，环绕 0→8° | 看雾团展开成盘面 |
 * | 4 | 16–20.5s | 5 | 高位缓环绕 8°→16°，推近 1.06→1.02 | 瓶空、星海满；瓶与盘面同框 |
 * | 5 | 20.5–24.5s | 6 | 随漏斗下降：俯角 +9.0→+1.5°，注视点 +0.3→+0.2，环绕 16°→6° | 跟着光回到瓶口 |
 * | 6 | 24.5–30s | 7–8 | 精准回位：推拉 →1.05，环绕 →0，俯角 →0，注视点 →0 | 与镜 1 起幅完全重合，闭环 |
 */
export const FOUNTAIN_CAMERA_MOVE: CameraMove = {
  shots: [
    {
      id: 'still-vessel',
      from: 0.0,
      to: 0.2333,
      ease: 'linear',
      keys: [
        { at: 0, dolly: 1.05, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
        { at: 0.5, dolly: 1.025, orbit: 0, elevation: 0.3, zoom: 1.0, roll: 0.04, target: [0, 0.01, 0] },
        { at: 1, dolly: 1.0, orbit: 0, elevation: 0.6, zoom: 1.0, roll: 0, target: [0, 0.02, 0] },
      ],
    },
    {
      id: 'first-plume',
      from: 0.2333,
      to: 0.3833,
      keys: [
        { at: 0, dolly: 1.0, orbit: 0, elevation: 0.6, zoom: 1.0, roll: 0, target: [0, 0.02, 0] },
        { at: 1, dolly: 1.06, orbit: 0, elevation: 2.0, zoom: 1.0, roll: 0.05, target: [0, 0.5, 0] },
      ],
    },
    {
      id: 'unfold',
      from: 0.3833,
      to: 0.5333,
      keys: [
        { at: 0, dolly: 1.06, orbit: 0, elevation: 2.0, zoom: 1.0, roll: 0.05, target: [0, 0.5, 0] },
        { at: 1, dolly: 1.06, orbit: 8, elevation: 8.0, zoom: 1.0, roll: 0, target: [0, 0.4, 0] },
      ],
    },
    {
      id: 'empty-vessel',
      from: 0.5333,
      to: 0.6833,
      keys: [
        { at: 0, dolly: 1.06, orbit: 8, elevation: 8.0, zoom: 1.0, roll: 0, target: [0, 0.4, 0] },
        { at: 1, dolly: 1.02, orbit: 16, elevation: 9.0, zoom: 1.0, roll: -0.06, target: [0, 0.3, 0] },
      ],
    },
    {
      id: 'funnel',
      from: 0.6833,
      to: 0.8167,
      keys: [
        { at: 0, dolly: 1.02, orbit: 16, elevation: 9.0, zoom: 1.0, roll: -0.06, target: [0, 0.3, 0] },
        { at: 1, dolly: 1.0, orbit: 6, elevation: 1.5, zoom: 1.0, roll: 0, target: [0, 0.2, 0] },
      ],
    },
    {
      id: 'echo-close',
      from: 0.8167,
      to: 1.0,
      keys: [
        { at: 0, dolly: 1.0, orbit: 6, elevation: 1.5, zoom: 1.0, roll: 0, target: [0, 0.2, 0] },
        { at: 1, dolly: 1.05, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      ],
    },
  ],
  breathe: {
    cycles: 6,
    phase: 0.3,
    dolly: 0.004,
    orbit: 0.35,
    elevation: 0.2,
    roll: 0.08,
  },
};
