import type { CameraMove, CameraShot } from '../../types/scene';

/**
 * 《风过枫林》30 秒八幕分镜：与创作母本八幕一一对应，镜头之间硬切。
 *
 * 基准机位 `clearing`：[0, 2.7, 13.2] 看向 [0, 3.1, 0]，距离约 13.2，FOV 42°。
 * 所有通道都是相对基准的偏移；第 1 幕起幅（dolly 1 / orbit 0 / elevation 0）
 * 与第 8 幕落幅完全相同，F1801 ≡ F0001。
 *
 * 竖屏取景交给 `CameraController` 的 `subjectFrame.portrait`：它会按画幅抬高
 * 基准距离并限制最近距离。这里不再叠加 dolly / zoom 补偿，否则会二次退开，
 * 把树冠、空中叶带、地上红点与光柱一起缩成贴纸。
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
    id: 'still-grove',
    from: 0,
    to: 0.125,
    keys: [
      { at: 0, dolly: 1.0, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      { at: 1, dolly: 0.95, orbit: 6, elevation: 2, zoom: 1.0, roll: 0.06, target: [0, 0, 0] },
    ],
  },
  {
    id: 'wind-arrives',
    from: 0.125,
    to: 0.25,
    keys: [
      { at: 0, dolly: 0.94, orbit: 8, elevation: 2, zoom: 1.0, roll: 0.06, target: [0, 0, 0] },
      { at: 1, dolly: 0.9, orbit: 18, elevation: -3, zoom: 1.0, roll: -0.08, target: [0, -0.05, 0] },
    ],
  },
  {
    id: 'leaves-let-go',
    from: 0.25,
    to: 0.375,
    keys: [
      { at: 0, dolly: 0.9, orbit: 20, elevation: -4, zoom: 1.0, roll: -0.08, target: [0, -0.15, 0] },
      { at: 1, dolly: 0.86, orbit: 28, elevation: 1, zoom: 1.0, roll: 0.1, target: [0, -0.12, 0] },
    ],
  },
  {
    id: 'airborne-band',
    from: 0.375,
    to: 0.5,
    keys: [
      { at: 0, dolly: 0.8, orbit: 30, elevation: -7, zoom: 1.0, roll: 0.12, target: [0, -0.35, 0] },
      { at: 1, dolly: 0.84, orbit: 38, elevation: -5, zoom: 1.0, roll: -0.05, target: [0, -0.3, 0] },
    ],
  },
  {
    id: 'light-reads-back',
    from: 0.5,
    to: 0.625,
    keys: [
      { at: 0, dolly: 0.86, orbit: 40, elevation: 2, zoom: 1.0, roll: -0.05, target: [0, 0.05, 0] },
      { at: 0.5, dolly: 0.88, orbit: 43, elevation: 5, zoom: 1.0, roll: 0, target: [0, 0.12, 0] },
      { at: 1, dolly: 0.9, orbit: 46, elevation: 5, zoom: 1.0, roll: 0.06, target: [0, 0.12, 0] },
    ],
  },
  {
    id: 'return-to-earth',
    from: 0.625,
    to: 0.75,
    keys: [
      { at: 0, dolly: 0.92, orbit: 48, elevation: 4, zoom: 1.0, roll: 0.06, target: [0, 0.05, 0] },
      { at: 1, dolly: 0.98, orbit: 56, elevation: 1, zoom: 1.0, roll: -0.06, target: [0, -0.1, 0] },
    ],
  },
  {
    id: 'afterwind',
    from: 0.75,
    to: 0.875,
    keys: [
      { at: 0, dolly: 1.0, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
      { at: 1, dolly: 1.0, orbit: 10, elevation: 2, zoom: 1.0, roll: 0.05, target: [0, 0, 0] },
    ],
  },
  {
    id: 'home',
    from: 0.875,
    to: 1,
    keys: [
      { at: 0, dolly: 1.0, orbit: 10, elevation: 2, zoom: 1.0, roll: 0.05, target: [0, 0, 0] },
      { at: 1, dolly: 1.0, orbit: 0, elevation: 0, zoom: 1.0, roll: 0, target: [0, 0, 0] },
    ],
  },
];

export function createWindMapleCameraMove(_aspect = 4 / 3): CameraMove {
  // 画幅适配由 CameraController 的 subjectFrame.portrait 完成；这里保持原始
  // dolly / zoom，避免与控制器各自退开一次，把竖屏里的树缩成贴纸。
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
      orbit: 0.22,
      elevation: 0.14,
      roll: 0.04,
    },
  };
}

export const WIND_MAPLE_CAMERA_MOVE = createWindMapleCameraMove(4 / 3);
