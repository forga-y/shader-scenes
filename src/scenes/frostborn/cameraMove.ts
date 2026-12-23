import type { CameraMove, CameraMoveKey } from '../../types/scene';

/**
 * 《霜脉》180 秒单程运镜（loop: false）：一条连续的、不循环的导演样条。
 *
 * 基准机位 `wide`：[0, 1.8, 20] → [0, 0.05, 0]（基准距离约 20.08，俯仰约 5°）。
 * 主霜枝成核点位于 (-0.55, 0.35, -1.05)，冻面正面在 z ≈ -1.15。
 * 所有通道相对基准叠加，整体保持微距摄影的克制景别：
 * - 0–24s 静默：贴冻面微距（距离 0.6 → 0.45）慢推，看划痕、水珠与第一簇羽芽；
 * - 24–48s 诞生：贴近看主霜枝沿玻璃蔓延，然后缓缓退开；
 * - 48–81s 枝晶生长：持续后退 + 轻微横移，第一次高潮让主霜枝完整入画；
 * - 81–117s 蔓延：渐次放宽，冷边次级霜枝进入画面；
 * - 117–147s 冰境：退至能看见整片凝华与中央通透窗的景别，前景暗枝框景；
 * - 147–168s 破晓：缓推收束，机位渐稳；
 * - 168–180s 凝定：末三键完全相等，机位停稳，无呼吸漂移。
 */

const KEYS: CameraMoveKey[] = [
  // 静默：微距贴冻面，看划痕、水珠与凝核羽芽（不要太贴近以免把小芽放大成粗刺）
  { at: 0, dolly: 0.055, orbit: 0, elevation: -1.0, zoom: 0.9, roll: 0.2, target: [-0.55, 0.3, -1.2] },
  { at: 0.0667, dolly: 0.05, orbit: -0.4, elevation: -1.2, zoom: 0.88, roll: 0.1, target: [-0.55, 0.32, -1.2] },
  // 诞生
  { at: 0.1333, dolly: 0.031, orbit: 0.2, elevation: -0.8, zoom: 0.9, roll: 0.05, target: [-0.55, 0.3, -1.1] },
  { at: 0.1667, dolly: 0.06, orbit: 1.2, elevation: 0.2, zoom: 0.95, roll: 0, target: [-0.5, 0.28, -0.95] },
  { at: 0.2, dolly: 0.15, orbit: 2.4, elevation: 0.8, zoom: 0.98, roll: -0.1, target: [-0.38, 0.25, -0.8] },
  { at: 0.2333, dolly: 0.25, orbit: 3.2, elevation: 1.2, zoom: 1.0, roll: -0.2, target: [-0.3, 0.2, -0.55] },
  { at: 0.2667, dolly: 0.36, orbit: 3.5, elevation: 1.5, zoom: 1.0, roll: -0.2, target: [-0.25, 0.18, -0.38] },
  // 枝晶生长（第一次高潮：主霜枝完整入画，保持微距景别与克制横移）
  { at: 0.35, dolly: 0.34, orbit: 0.6, elevation: 1.8, zoom: 1.02, roll: -0.1, target: [-0.3, 0.2, -0.35] },
  { at: 0.4, dolly: 0.38, orbit: -0.4, elevation: 1.8, zoom: 1.03, roll: -0.04, target: [-0.25, 0.18, -0.3] },
  { at: 0.45, dolly: 0.42, orbit: -1.4, elevation: 1.6, zoom: 1.03, roll: 0, target: [-0.16, 0.15, -0.25] },
  // 蔓延
  { at: 0.55, dolly: 0.62, orbit: 1.6, elevation: 1.3, zoom: 1.0, roll: 0.12, target: [0.02, 0.1, -0.18] },
  { at: 0.65, dolly: 0.55, orbit: -0.4, elevation: 1.0, zoom: 1.0, roll: -0.1, target: [0.02, 0.08, -0.12] },
  // 冰境：整片凝华与中央通透窗同框，前景暗枝框景
  { at: 0.7333, dolly: 0.5, orbit: -2.2, elevation: 0.7, zoom: 1.0, roll: 0.12, target: [0.06, 0.08, -0.1] },
  { at: 0.8167, dolly: 0.5, orbit: -1.0, elevation: 0.4, zoom: 1.0, roll: 0, target: [0.04, 0.06, 0] },
  // 破晓
  { at: 0.8833, dolly: 0.48, orbit: -1.4, elevation: 0.2, zoom: 0.97, roll: -0.06, target: [-0.08, 0.08, -0.1] },
  // 凝定：三键相等，机位停稳
  { at: 0.9333, dolly: 0.46, orbit: -1.3, elevation: 0.2, zoom: 0.97, roll: -0.06, target: [-0.12, 0.1, -0.15] },
  { at: 0.95, dolly: 0.46, orbit: -1.3, elevation: 0.2, zoom: 0.97, roll: -0.06, target: [-0.12, 0.1, -0.15] },
  { at: 1.0, dolly: 0.46, orbit: -1.3, elevation: 0.2, zoom: 0.97, roll: -0.06, target: [-0.12, 0.1, -0.15] },
];

export function createFrostbornCameraMove(): CameraMove {
  return {
    keys: KEYS,
    loop: false,
  };
}
