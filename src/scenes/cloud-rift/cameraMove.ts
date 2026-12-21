import type { CameraMove, CameraShot } from '../../types/scene';

/**
 * 《云隙》30 秒八幕连续运镜：与创作母本八幕一一对齐，镜头之间不硬切。
 *
 * 基准机位 `coast`：[0, 1.3, 14] 看向 [0, 1.6, -10]（视高约 1.3m）。
 * 所有通道都是相对基准的偏移；第 1 幕起幅与第 8 幕落幅完全相同，
 * F1801 ≡ F0001。极慢推进 / 抬视线 / 稳定 / 前推 / 向远海偏移 / 拉宽 / 回位。
 */

interface ShotKeySpec {
  at: number;
  dolly: number;
  orbit: number;
  elevation: number;
  zoom: number;
  roll: number;
  target: [number, number, number];
}

interface ShotSpec {
  id: string;
  from: number;
  to: number;
  keys: ShotKeySpec[];
}

const SHOTS: ShotSpec[] = [
  {
    id: 'before-silence',
    from: 0,
    to: 0.1333,
    keys: [
      { at: 0, dolly: 1.0, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      { at: 1, dolly: 0.97, orbit: 0.4, elevation: -0.5, zoom: 1.0, roll: 0.04, target: [0, -0.05, 0] },
    ],
  },
  {
    id: 'wind-letter',
    from: 0.1333,
    to: 0.2333,
    keys: [
      { at: 0, dolly: 0.97, orbit: 0.4, elevation: -0.5, zoom: 1.0, roll: 0.04, target: [0, -0.05, 0] },
      { at: 1, dolly: 0.95, orbit: 0.9, elevation: -0.2, zoom: 1.0, roll: 0.02, target: [0, 0, 0] },
    ],
  },
  {
    id: 'low-sky',
    from: 0.2333,
    to: 0.3333,
    keys: [
      { at: 0, dolly: 0.95, orbit: 0.9, elevation: -0.2, zoom: 1.0, roll: 0.02, target: [0, 0, 0] },
      { at: 1, dolly: 0.945, orbit: 1.2, elevation: 1.5, zoom: 1.0, roll: -0.03, target: [0, 0.35, 0] },
    ],
  },
  {
    id: 'rift-opens',
    from: 0.3333,
    to: 0.4667,
    keys: [
      { at: 0, dolly: 0.945, orbit: 1.2, elevation: 1.5, zoom: 1.0, roll: -0.03, target: [0, 0.35, 0] },
      { at: 0.6, dolly: 0.938, orbit: 1.1, elevation: 1.3, zoom: 1.0, roll: -0.01, target: [0, 0.31, 0] },
      { at: 1, dolly: 0.93, orbit: 1.0, elevation: 1.1, zoom: 1.0, roll: 0.02, target: [0, 0.28, 0] },
    ],
  },
  {
    id: 'light-over-land',
    from: 0.4667,
    to: 0.6,
    keys: [
      { at: 0, dolly: 0.93, orbit: 1.0, elevation: 1.1, zoom: 1.0, roll: 0.02, target: [0, 0.28, 0] },
      { at: 0.55, dolly: 0.912, orbit: 0.8, elevation: 0.6, zoom: 1.0, roll: 0, target: [0, 0.18, 0] },
      { at: 1, dolly: 0.895, orbit: 0.6, elevation: 0.1, zoom: 1.0, roll: -0.02, target: [0, 0.08, 0] },
    ],
  },
  {
    id: 'sea-answers',
    from: 0.6,
    to: 0.7333,
    keys: [
      { at: 0, dolly: 0.895, orbit: 0.6, elevation: 0.1, zoom: 1.0, roll: -0.02, target: [0, 0.08, 0] },
      { at: 0.55, dolly: 0.912, orbit: 0.2, elevation: 0.4, zoom: 1.0, roll: 0.01, target: [0.5, 0.02, -0.8] },
      { at: 1, dolly: 0.92, orbit: -0.2, elevation: 0.55, zoom: 1.0, roll: 0.03, target: [0.55, 0.02, -0.9] },
    ],
  },
  {
    id: 'light-leaves',
    from: 0.7333,
    to: 0.8667,
    keys: [
      { at: 0, dolly: 0.92, orbit: -0.2, elevation: 0.55, zoom: 1.0, roll: 0.03, target: [0.55, 0.02, -0.9] },
      { at: 0.55, dolly: 0.965, orbit: -0.05, elevation: 0.38, zoom: 1.0, roll: 0, target: [0.3, 0, -0.4] },
      { at: 1, dolly: 1.0, orbit: 0, elevation: 0.25, zoom: 1.0, roll: 0, target: [0.12, 0, 0] },
    ],
  },
  {
    id: 'wind-remembers',
    from: 0.8667,
    to: 1,
    keys: [
      { at: 0, dolly: 1.0, orbit: 0, elevation: 0.25, zoom: 1.0, roll: 0, target: [0.12, 0, 0] },
      { at: 0.6, dolly: 1.0, orbit: 0, elevation: 0.1, zoom: 1.0, roll: 0, target: [0.04, 0, 0] },
      { at: 1, dolly: 1.0, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
    ],
  },
];

export function createCloudRiftCameraMove(_aspect = 4 / 3): CameraMove {
  // 画幅适配交给 CameraController 的 subjectFrame.portrait，这里保持原始通道
  void _aspect;
  const shots: CameraShot[] = SHOTS.map((shot) => ({
    id: shot.id,
    from: shot.from,
    to: shot.to,
    ease: 'linear',
    keys: shot.keys,
  }));
  return {
    shots,
    breathe: {
      cycles: 6,
      phase: 0.25,
      dolly: 0.004,
      orbit: 0.18,
      elevation: 0.12,
      roll: 0.03,
    },
  };
}

export const CLOUD_RIFT_CAMERA_MOVE = createCloudRiftCameraMove(4 / 3);
