import type { CameraMove, CameraMoveKey } from '../../types/scene';

/**
 * 《霜脉》60 秒单程运镜（loop: false）：一条连续的、不循环的导演样条。
 *
 * 基准机位 `wide`：[0, 1.8, 20] → [0, 0.05, 0]（基准距离约 20.08，俯仰约 5°）。
 * 主体枝晶中心位于 (-0.55, 0.35, -1.05)，冻面正面在 z ≈ -1.15。
 * 所有通道相对基准叠加：
 * - 0–8s 静默：微距贴冻面（距离 0.60 → 0.45）极慢推进，注视点落在冻面中心偏左；
 * - 8–16s 诞生：先贴近看晶核伸出六臂，再快速拉远让第一株枝晶完整入画；
 * - 16–27s 枝晶生长：持续后退 + 左右缓慢横移，构图逐层放宽；
 * - 27–39s 蔓延：继续后退并交替横移，让新核从不同方位进入画面；
 * - 39–49s 冰境：后退至全景并缓慢横移，前景枝从画幅两侧入画；
 * - 49–56s 破晓：缓推收束到代表枝群，机位逐渐稳定；
 * - 56–60s 凝定：末三键完全相等，机位停稳，无呼吸漂移。
 */

const KEYS: CameraMoveKey[] = [
  // 静默
  { at: 0, dolly: 0.03, orbit: 0, elevation: -1.0, zoom: 0.9, roll: 0.2, target: [-0.55, 0.3, -1.2] },
  { at: 0.0667, dolly: 0.0224, orbit: -0.4, elevation: -1.2, zoom: 0.88, roll: 0.1, target: [-0.55, 0.32, -1.2] },
  // 诞生
  { at: 0.1333, dolly: 0.031, orbit: 0.2, elevation: -0.8, zoom: 0.9, roll: 0.05, target: [-0.55, 0.3, -1.1] },
  { at: 0.1667, dolly: 0.06, orbit: 1.2, elevation: 0.2, zoom: 0.95, roll: 0, target: [-0.5, 0.28, -0.95] },
  { at: 0.2, dolly: 0.15, orbit: 2.4, elevation: 0.8, zoom: 0.98, roll: -0.1, target: [-0.38, 0.25, -0.8] },
  { at: 0.2333, dolly: 0.25, orbit: 3.2, elevation: 1.2, zoom: 1.0, roll: -0.2, target: [-0.3, 0.2, -0.55] },
  { at: 0.2667, dolly: 0.36, orbit: 3.5, elevation: 1.5, zoom: 1.0, roll: -0.2, target: [-0.25, 0.18, -0.38] },
  // 枝晶生长（第一次高潮：主体完整入画，保持足够近的景别与缓慢横移）
  { at: 0.35, dolly: 0.37, orbit: 0.8, elevation: 2.2, zoom: 1.02, roll: -0.15, target: [-0.22, 0.16, -0.3] },
  { at: 0.4, dolly: 0.41, orbit: -0.6, elevation: 2.2, zoom: 1.04, roll: -0.05, target: [-0.16, 0.13, -0.24] },
  { at: 0.45, dolly: 0.47, orbit: -2.0, elevation: 2.0, zoom: 1.04, roll: 0, target: [-0.06, 0.1, -0.2] },
  // 蔓延
  { at: 0.55, dolly: 0.72, orbit: 2.5, elevation: 1.5, zoom: 1.0, roll: 0.2, target: [0.1, 0.06, -0.15] },
  { at: 0.65, dolly: 0.86, orbit: -0.5, elevation: 1.2, zoom: 1.0, roll: -0.15, target: [0.05, 0.06, -0.1] },
  // 冰境
  { at: 0.7333, dolly: 1.0, orbit: -3.0, elevation: 0.8, zoom: 1.0, roll: 0.2, target: [0.1, 0.08, -0.1] },
  { at: 0.8167, dolly: 0.99, orbit: -1.2, elevation: 0.4, zoom: 1.0, roll: 0, target: [0.05, 0.06, 0] },
  // 破晓
  { at: 0.8833, dolly: 0.85, orbit: -1.6, elevation: 0.2, zoom: 0.96, roll: -0.1, target: [-0.1, 0.08, -0.1] },
  // 凝定：三键相等，机位停稳
  { at: 0.9333, dolly: 0.8, orbit: -1.4, elevation: 0.2, zoom: 0.96, roll: -0.1, target: [-0.15, 0.1, -0.15] },
  { at: 0.95, dolly: 0.8, orbit: -1.4, elevation: 0.2, zoom: 0.96, roll: -0.1, target: [-0.15, 0.1, -0.15] },
  { at: 1.0, dolly: 0.8, orbit: -1.4, elevation: 0.2, zoom: 0.96, roll: -0.1, target: [-0.15, 0.1, -0.15] },
];

export function createFrostbornCameraMove(): CameraMove {
  return {
    keys: KEYS,
    loop: false,
  };
}
