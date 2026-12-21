import type { CameraMove } from '../../types/scene';

/**
 * 《夜梅微雨 · 落花星雨》的 30 秒闭环分镜（8 镜头，与脚本八幕严格对齐）。
 *
 * 基准机位（预设 `poetic-full`）：机位 [0.35, 1.55, 6.9]，注视点 [-0.32, 1.05, 0.25]，
 * 距离 6.70、俯角约 4.3°。瓶在右三，枝向左上横斜，水线落在画面约 66–70% 高，
 * 前景水面留给倒影与星枝。所有通道都是相对基准机位的偏移；`at` 是镜头内局部进度 0..1。
 * 镜头之间硬切；第 8 镜落幅与第 1 镜起幅完全一致，循环无缝。
 *
 * | # | 时间 | 幕 | 镜头 | dolly | orbit | elev | target 偏移 y | 画面任务 |
 * | :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
 * | 1 | 0–3.5s | 瓶中·一枝 | 极慢推镜 | 1.06→1.00 | 0→0 | 0→0.2 | 0 | 静帧式起幅：瓶、枝、倒影、无雨无星 |
 * | 2 | 3.5–7s | 夜雨·初湿 | 缓侧移略推 | 1.00→0.97 | −1→3 | 0.2→0.6 | 0.03 | 随雨丝飘向枝头，看第一朵松手、落水 |
 * | 3 | 7–11.5s | 落花·成星 | 推近压低 | 0.97→0.93 | 3→6 | 0.6→0.5 | 0.03→−0.16 | 视线跟落花从枝头滑到水面 |
 * | 4 | 11.5–16s | 星雨·最盛 | 继续压向水面 | 0.93→0.89 | 6→9 | 0.5→1.3 | −0.16→−0.42 | 星群与涟漪铺满前景，枝只剩半幅 |
 * | 5 | 16–20.5s | 枝空·见骨 | 微仰看枝骨 | 0.89→0.86 | 9→15 | 1.3→−4.2 | −0.42→+0.32 | 折角、节、短刺成为主角；最后一朵落下 |
 * | 6 | 20.5–24.5s | 水满·星枝 | 升高俯瞰 | 0.86→1.02 | 15→10 | −4.2→+12.0 | +0.32→−0.7 | 俯瞰星枝成形，上下两株梅对照 |
 * | 7 | 24.5–27.5s | 雨歇·星升 | 缓缓抬起 | 1.02→1.04 | 10→4 | +12.0→+1.0 | −0.7→−0.12 | 跟着星子离水、升空、飞回枝头 |
 * | 8 | 27.5–30s | 归枝·待明 | 精准回位 | 1.02→1.06 | 4→0 | 1.0→0 | −0.12→0 | 与镜 1 起幅完全重合，闭环 |
 */
export const PLUM_CAMERA_MOVE: CameraMove = {
  shots: [
    {
      id: 'still-branch',
      from: 0.0,
      to: 0.1167,
      ease: 'linear',
      keys: [
        { at: 0, dolly: 1.06, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
        { at: 0.5, dolly: 1.03, orbit: 0, elevation: 0.1, zoom: 1.0, roll: 0.03, target: [0.01, 0, 0] },
        { at: 1, dolly: 1.0, orbit: 0, elevation: 0.2, zoom: 1.0, roll: 0, target: [0.02, 0.01, 0] },
      ],
    },
    {
      id: 'first-rain',
      from: 0.1167,
      to: 0.2333,
      keys: [
        { at: 0, dolly: 1.0, orbit: -1, elevation: 0.2, zoom: 1.0, roll: 0, target: [0.02, 0.01, 0] },
        { at: 1, dolly: 0.97, orbit: 3, elevation: 0.6, zoom: 1.0, roll: 0.06, target: [0.0, 0.03, 0] },
      ],
    },
    {
      id: 'falling-stars',
      from: 0.2333,
      to: 0.3833,
      keys: [
        { at: 0, dolly: 0.97, orbit: 3, elevation: 0.6, zoom: 1.0, roll: 0.06, target: [0.0, 0.03, 0] },
        { at: 0.5, dolly: 0.95, orbit: 4.5, elevation: 0.6, zoom: 1.01, roll: 0, target: [0.01, -0.06, 0.05] },
        { at: 1, dolly: 0.93, orbit: 6, elevation: 0.5, zoom: 1.02, roll: 0, target: [0.02, -0.16, 0.1] },
      ],
    },
    {
      id: 'star-rain',
      from: 0.3833,
      to: 0.5333,
      keys: [
        { at: 0, dolly: 0.93, orbit: 6, elevation: 0.5, zoom: 1.02, roll: 0, target: [0.02, -0.16, 0.1] },
        { at: 0.5, dolly: 0.91, orbit: 7.5, elevation: 0.9, zoom: 1.03, roll: -0.12, target: [0.04, -0.3, 0.16] },
        { at: 1, dolly: 0.89, orbit: 9, elevation: 1.3, zoom: 1.04, roll: 0, target: [0.05, -0.42, 0.22] },
      ],
    },
    {
      id: 'bare-branch',
      from: 0.5333,
      to: 0.6833,
      keys: [
        { at: 0, dolly: 0.89, orbit: 9, elevation: 1.3, zoom: 1.04, roll: 0, target: [0.05, -0.42, 0.22] },
        { at: 0.55, dolly: 0.87, orbit: 12, elevation: -2.0, zoom: 1.02, roll: 0.1, target: [0.04, 0.02, 0.12] },
        { at: 1, dolly: 0.86, orbit: 15, elevation: -4.2, zoom: 1.0, roll: 0, target: [0.03, 0.32, 0.05] },
      ],
    },
    {
      id: 'starry-branch',
      from: 0.6833,
      to: 0.8167,
      keys: [
        { at: 0, dolly: 0.86, orbit: 15, elevation: -4.2, zoom: 1.0, roll: 0, target: [0.03, 0.32, 0.05] },
        { at: 0.12, dolly: 0.95, orbit: 13.2, elevation: 8.5, zoom: 1.1, roll: 0.05, target: [0.03, -0.75, 0.24] },
        { at: 0.55, dolly: 1.0, orbit: 11.2, elevation: 11.0, zoom: 1.13, roll: 0, target: [0.025, -0.7, 0.28] },
        { at: 1, dolly: 1.02, orbit: 10, elevation: 12.0, zoom: 1.14, roll: 0, target: [0.02, -0.7, 0.3] },
      ],
    },
    {
      id: 'stars-return',
      from: 0.8167,
      to: 0.9167,
      keys: [
        { at: 0, dolly: 1.02, orbit: 10, elevation: 12.0, zoom: 1.14, roll: 0, target: [0.02, -0.7, 0.3] },
        { at: 1, dolly: 1.04, orbit: 4, elevation: 1.0, zoom: 1.0, roll: 0, target: [0.0, -0.12, 0.1] },
      ],
    },
    {
      id: 'loop-close',
      from: 0.9167,
      to: 1.0,
      keys: [
        { at: 0, dolly: 1.04, orbit: 4, elevation: 1.0, zoom: 1.0, roll: 0, target: [0, -0.12, 0.1] },
        { at: 1, dolly: 1.06, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      ],
    },
  ],
  breathe: {
    cycles: 8,
    phase: 0.4,
    dolly: 0.004,
    orbit: 0.3,
    elevation: 0.18,
    roll: 0.06,
  },
};
