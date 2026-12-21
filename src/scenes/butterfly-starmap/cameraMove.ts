import type { CameraMove } from '../../types/scene';

/**
 * 《霜蝶 · 翅上的星图》的 30 秒闭环分镜（6 镜头，与脚本八幕对齐）。
 *
 * 基准机位（预设 `frost-wings`）：机位 [0, 1.95, 7.2]，注视点 [0, 1.9, 0]。
 * 视线轴不是垂直喷发，而是「翅脉 → 星图 → 归途」的斜向闭环：
 * 起幅看枝上霜翅，中段随蝶靠近灯，高潮抬到星图，末段跟着蝶回到枝上。
 *
 * 注视点偏移上限 +0.45：再高就会把栖枝推出画面下缘，而「空翅、星满」必须同框。
 * 镜 1 与镜 6 的起止通道完全一致，闭环无跳变。
 */
export const BUTTERFLY_CAMERA_MOVE: CameraMove = {
  shots: [
    {
      id: 'frost-still',
      from: 0.0,
      to: 0.25,
      ease: 'linear',
      keys: [
        { at: 0, dolly: 1.04, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
        { at: 0.5, dolly: 1.02, orbit: 0.6, elevation: 0.4, zoom: 1.0, roll: 0.03, target: [0, 0.08, 0] },
        { at: 1, dolly: 1.0, orbit: 1.2, elevation: 0.8, zoom: 1.0, roll: 0, target: [0, 0.16, 0] },
      ],
    },
    {
      id: 'approach-lamp',
      from: 0.25,
      to: 0.375,
      keys: [
        { at: 0, dolly: 1.0, orbit: 1.2, elevation: 0.8, zoom: 1.0, roll: 0, target: [0, 0.16, 0] },
        { at: 1, dolly: 0.98, orbit: -3.0, elevation: 2.2, zoom: 1.0, roll: -0.05, target: [0.12, 0.3, 0] },
      ],
    },
    {
      id: 'rise-to-map',
      from: 0.375,
      to: 0.5,
      keys: [
        { at: 0, dolly: 0.98, orbit: -3.0, elevation: 2.2, zoom: 1.0, roll: -0.05, target: [0.12, 0.3, 0] },
        { at: 1, dolly: 1.06, orbit: 2.0, elevation: 7.0, zoom: 1.0, roll: 0.02, target: [0, 0.45, 0] },
      ],
    },
    {
      id: 'empty-wings-full-map',
      from: 0.5,
      to: 0.625,
      keys: [
        { at: 0, dolly: 1.06, orbit: 2.0, elevation: 7.0, zoom: 1.0, roll: 0.02, target: [0, 0.45, 0] },
        { at: 1, dolly: 1.04, orbit: 8.0, elevation: 8.0, zoom: 1.0, roll: -0.04, target: [0, 0.42, 0] },
      ],
    },
    {
      id: 'follow-return',
      from: 0.625,
      to: 0.8125,
      keys: [
        { at: 0, dolly: 1.04, orbit: 8.0, elevation: 8.0, zoom: 1.0, roll: -0.04, target: [0, 0.42, 0] },
        { at: 0.5, dolly: 1.0, orbit: 3.0, elevation: 3.0, zoom: 1.0, roll: 0.0, target: [0.1, 0.22, 0] },
        { at: 1, dolly: 0.99, orbit: -1.5, elevation: 0.8, zoom: 1.0, roll: 0.03, target: [0.06, 0.08, 0] },
      ],
    },
    {
      id: 'frost-return',
      from: 0.8125,
      to: 1.0,
      keys: [
        { at: 0, dolly: 0.99, orbit: -1.5, elevation: 0.8, zoom: 1.0, roll: 0.03, target: [0.06, 0.08, 0] },
        { at: 1, dolly: 1.04, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      ],
    },
  ],
  breathe: {
    cycles: 6,
    phase: 0.25,
    dolly: 0.004,
    orbit: 0.3,
    elevation: 0.18,
    roll: 0.06,
  },
};
