import type { CameraMove } from '../../types/scene';

/**
 * 《淤泥与天光》的 30 秒闭环分镜（8 镜头，与脚本八段时间严格对齐）。
 *
 * 基准机位（预设 `water-skim`）：机位 [-0.7, 0.5, 6.0]，注视点 [-0.7, 0.26, 0]，
 * 距离 6.00、俯角约 2.3°。水线（y=0 无穷远地平线）落在画面约 55% 高度，
 * 莲花在画面右侧约三分之一处且推近到最近时也不出画，左侧留给天光与留白。
 *
 * 所有通道都是相对基准机位的偏移；`at` 是镜头内局部进度 0..1。
 * 镜头之间硬切；最后一个镜头的落幅与第一个镜头的起幅完全一致，循环无缝。
 *
 * | # | 时间 | 段 | 镜头 | dolly | orbit | elev | zoom | target 偏移 | 画面任务 |
 * | :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
 * | 1 | 0–4s | 泥中·未明 | 贴水低机位，极慢推镜 | 1.06→1.00 | 0→0 | 0→0 | 1.00→1.00 | [0,0]→[0.02,0] | 近乎墨黑，先见水下藕节琥珀底暖，再见花苞轮廓 |
 * | 2 | 4–8s | 天光·落缝 | 微侧移 | 1.00→0.985 | −1→+4 | 0→0.3 | 1.00→0.995 | [0.02,0]→[0.05,0.01] | 远景残荷剪影渐显尺度 |
 * | 3 | 8–12s | 莲开·承光 | 推镜放缓 | 0.985→0.94 | 4→6 | 0.3→0.2 | 0.995→0.985 | [0.05,0.01]→[0.04,0.02] | 光束扫过花轴，外层花瓣外张 |
 * | 4 | 12–16s | 露成·初坠 | 呼吸式微仰 | 0.94→0.90 | 6→8 | 0.2→−2.6 | 0.985→0.95 | [0.04,0.02]→[0.03,0.06] | 焦点落在花心透光与弯月面 |
 * | 5 | 16–20s | 泥应·悬停 | 悬停微晃，视差拉满 | 0.90→0.895 | 8→11 | −2.6→−2.0 | 0.95→0.945 | [0.03,0.06]→[−0.02,0.05] | 前后景深视差 |
 * | 6 | 20–24s | 露落·泥明 | 低机位侧逆 | 0.895→0.94 | 11→18 | −2.0→−3.6 | 0.945→0.985 | [−0.02,0.05]→[0,0.04] | 远近明暗对比最强，白气环 |
 * | 7 | 24–27s | 光收·花合 | 平滑回退 | 0.94→1.10 | 18→5 | −3.6→0.4 | 0.985→1.03 | [0,0.04]→[0,0] | 焦点从花心拉回水天切分 |
 * | 8 | 27–30s | 归泥·待明 | 精准回到起幅 | 1.10→1.06 | 5→0 | 0.4→0 | 1.03→1.00 | [0,0]→[0,0] | 与镜头 1 起幅完全重合 |
 *
 * 校核：最低机位出现在镜头 6 末段（俯角约 −1.3°，机位 y≈0.2），仍在水面之上；
 * 镜头 5 的微晃与镜头 7/8 的回退都保持注视点在花体附近，不会把花挤出画面。
 */
export const SKYLIGHT_CAMERA_MOVE: CameraMove = {
  shots: [
    {
      id: 'ink-still',
      from: 0.0,
      to: 0.1333,
      ease: 'linear',
      keys: [
        { at: 0, dolly: 1.06, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
        { at: 0.5, dolly: 1.028, orbit: 0, elevation: 0.05, zoom: 1.0, roll: 0.05, target: [0.01, 0, 0] },
        { at: 1, dolly: 1.0, orbit: 0, elevation: 0.1, zoom: 1.0, roll: 0, target: [0.02, 0, 0] },
      ],
    },
    {
      id: 'slit-dawn',
      from: 0.1333,
      to: 0.2667,
      keys: [
        { at: 0, dolly: 1.0, orbit: -1, elevation: 0.1, zoom: 1.0, roll: 0, target: [0.02, 0, 0] },
        { at: 1, dolly: 0.985, orbit: 4, elevation: 0.3, zoom: 0.995, roll: 0.1, target: [0.05, 0.01, 0] },
      ],
    },
    {
      id: 'first-open',
      from: 0.2667,
      to: 0.4,
      keys: [
        { at: 0, dolly: 0.985, orbit: 4, elevation: 0.3, zoom: 0.995, roll: 0.1, target: [0.05, 0.01, 0] },
        { at: 1, dolly: 0.94, orbit: 6, elevation: 0.2, zoom: 0.985, roll: 0, target: [0.04, 0.02, 0] },
      ],
    },
    {
      id: 'dew-interference',
      from: 0.4,
      to: 0.5333,
      keys: [
        { at: 0, dolly: 0.94, orbit: 6, elevation: 0.2, zoom: 0.985, roll: 0, target: [0.04, 0.02, 0] },
        { at: 0.45, dolly: 0.915, orbit: 7, elevation: -1.6, zoom: 0.965, roll: -0.2, target: [0.035, 0.045, 0] },
        { at: 1, dolly: 0.9, orbit: 8, elevation: -2.6, zoom: 0.95, roll: -0.1, target: [0.03, 0.06, 0] },
      ],
    },
    {
      id: 'bloom-hover',
      from: 0.5333,
      to: 0.6667,
      keys: [
        { at: 0, dolly: 0.9, orbit: 8, elevation: -2.6, zoom: 0.95, roll: -0.1, target: [0.03, 0.06, 0] },
        { at: 0.5, dolly: 0.893, orbit: 9.5, elevation: -2.3, zoom: 0.945, roll: 0.15, target: [0.005, 0.055, 0] },
        { at: 1, dolly: 0.895, orbit: 11, elevation: -2.0, zoom: 0.945, roll: 0, target: [-0.02, 0.05, 0] },
      ],
    },
    {
      id: 'mist-push',
      from: 0.6667,
      to: 0.8,
      keys: [
        { at: 0, dolly: 0.895, orbit: 11, elevation: -2.0, zoom: 0.945, roll: 0, target: [-0.02, 0.05, 0] },
        { at: 0.5, dolly: 0.915, orbit: 15, elevation: -3.0, zoom: 0.965, roll: -0.2, target: [-0.01, 0.045, 0] },
        { at: 1, dolly: 0.94, orbit: 18, elevation: -3.6, zoom: 0.985, roll: -0.1, target: [0, 0.04, 0] },
      ],
    },
    {
      id: 'ebb',
      from: 0.8,
      to: 0.9,
      keys: [
        { at: 0, dolly: 0.94, orbit: 18, elevation: -3.6, zoom: 0.985, roll: -0.1, target: [0, 0.04, 0] },
        { at: 1, dolly: 1.1, orbit: 5, elevation: 0.4, zoom: 1.03, roll: 0, target: [0, 0.0, 0] },
      ],
    },
    {
      id: 'return',
      from: 0.9,
      to: 1.0,
      keys: [
        { at: 0, dolly: 1.1, orbit: 5, elevation: 0.4, zoom: 1.03, roll: 0, target: [0, 0, 0] },
        { at: 1, dolly: 1.06, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      ],
    },
  ],
  breathe: {
    cycles: 8,
    phase: 0.4,
    dolly: 0.004,
    orbit: 0.35,
    elevation: 0.22,
    roll: 0.08,
  },
};
