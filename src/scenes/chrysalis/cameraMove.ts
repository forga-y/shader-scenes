import type { CameraMove, CameraShot } from '../../types/scene';

/**
 * 《化蛹》30 秒循环运镜：6 个分镜与八幕对齐，边界硬切（剪辑台式），
 * 镜头内是起停柔和的样条；首镜首键与末镜末键相同，循环无缝。
 *
 * 基准机位 `pupa`：[0.16, 1.5, 3.15] → [0, 1.47, 0]（距离约 3.15，蛹占画面约六成）。
 * 所有通道相对基准叠加：dolly < 1 推近，orbit 绕壳，target 偏移以壳局部尺度计。
 *
 * - 镜 1（0–0.25）悬蛹微距：沿腹节下移再绕回正面，看虫影、4 处原基与旧斑；
 * - 镜 2（0.25–0.5）壳内透镜：推到壳内看光尘漩涡、翅脉抽出与旧斑被流带走；
 * - 镜 3（0.5–0.625）空壳·有翅（高潮）：缓推 + 微绕，四翅与眼斑瞳孔同框；
 * - 镜 4（0.625–0.75）裂壳羽化：绕到侧位看背缝裂开、湿翅出壳皱缩；
 * - 镜 5（0.75–0.875）晾翅试飞：近看定色 → 跟飞到叶背卵点 → 回到空壳；
 * - 镜 6（0.875–1）新蛹归位：推向丝垫看新幼虫化蛹，再退回开场机位。
 */
const SHOTS: CameraShot[] = [
  {
    id: 'rest',
    from: 0,
    to: 0.25,
    ease: 'inOut',
    keys: [
      { at: 0, dolly: 0.86, orbit: 0, elevation: 0, roll: 0.2, target: [0, 0, 0] },
      { at: 0.3, dolly: 0.78, orbit: -6, elevation: -2, roll: 0.1, target: [0, -0.12, 0] },
      { at: 0.6, dolly: 0.74, orbit: 8, elevation: 1, roll: -0.1, target: [0.02, -0.2, 0] },
      { at: 0.8, dolly: 0.85, orbit: 4, elevation: 0, roll: 0, target: [0, -0.1, 0] },
      { at: 1, dolly: 0.85, orbit: 2, elevation: 0, roll: 0, target: [0, -0.06, 0] },
    ],
  },
  {
    id: 'dissolve-veins',
    from: 0.25,
    to: 0.5,
    ease: 'linear',
    keys: [
      { at: 0, dolly: 0.96, orbit: -8, elevation: 0, roll: 0, target: [0, -0.05, 0] },
      { at: 0.35, dolly: 0.62, orbit: 4, elevation: 2, roll: 0.08, target: [0.02, 0, 0.02] },
      { at: 0.7, dolly: 0.5, orbit: 14, elevation: 3, roll: -0.06, target: [0.1, -0.15, 0.05] },
      { at: 1, dolly: 0.46, orbit: 6, elevation: 1, roll: 0, target: [0.08, -0.2, 0.06] },
    ],
  },
  {
    id: 'wings',
    from: 0.5,
    to: 0.625,
    ease: 'inOut',
    keys: [
      { at: 0, dolly: 0.66, orbit: 0, elevation: 2, roll: 0, target: [0.04, -0.08, 0.04] },
      { at: 0.5, dolly: 0.62, orbit: -4, elevation: 1, roll: -0.08, target: [0.06, -0.12, 0.05] },
      { at: 1, dolly: 0.58, orbit: -8, elevation: 0, roll: -0.1, target: [0.08, -0.16, 0.06] },
    ],
  },
  {
    id: 'crack',
    from: 0.625,
    to: 0.75,
    ease: 'linear',
    keys: [
      { at: 0, dolly: 0.58, orbit: 10, elevation: 3, roll: -0.08, target: [0, 0.08, 0.05] },
      { at: 0.4, dolly: 0.6, orbit: 26, elevation: 0, roll: 0.06, target: [0.02, 0.05, 0.08] },
      { at: 0.75, dolly: 0.64, orbit: 34, elevation: -2, roll: 0.1, target: [0.02, 0.02, 0.1] },
      { at: 1, dolly: 0.66, orbit: 30, elevation: -1, roll: 0.04, target: [0.02, 0, 0.1] },
    ],
  },
  {
    id: 'dry-flight',
    from: 0.75,
    to: 0.875,
    ease: 'linear',
    keys: [
      { at: 0, dolly: 0.62, orbit: 24, elevation: 0, roll: 0.04, target: [0.02, 0, 0.1] },
      { at: 0.3, dolly: 0.66, orbit: 12, elevation: 2, roll: -0.04, target: [0, 0.02, 0.08] },
      { at: 0.5, dolly: 0.86, orbit: -2, elevation: 3, roll: -0.1, target: [-0.05, 0.1, 0.02] },
      { at: 0.68, dolly: 1.12, orbit: -14, elevation: 5, roll: 0.12, target: [-0.35, 0.32, -0.2] },
      { at: 0.8, dolly: 1.05, orbit: -8, elevation: 3, roll: 0.06, target: [0.15, 0.45, 0] },
      { at: 0.92, dolly: 0.86, orbit: 0, elevation: 0, roll: 0, target: [0, 0.12, 0.05] },
      { at: 1, dolly: 0.82, orbit: -4, elevation: -1, roll: 0, target: [0, 0.05, 0.06] },
    ],
  },
  {
    id: 'return',
    from: 0.875,
    to: 1,
    ease: 'inOut',
    keys: [
      { at: 0, dolly: 0.9, orbit: 4, elevation: 0, roll: 0, target: [0, 0.15, 0] },
      { at: 0.25, dolly: 0.62, orbit: 8, elevation: 2, roll: 0.06, target: [0, 0.32, 0] },
      { at: 0.55, dolly: 0.66, orbit: 2, elevation: 1, roll: 0.03, target: [0, 0.25, 0] },
      { at: 0.8, dolly: 0.84, orbit: -2, elevation: 0, roll: 0, target: [0, 0.02, 0] },
      { at: 1, dolly: 0.86, orbit: 0, elevation: 0, roll: 0.2, target: [0, 0, 0] },
    ],
  },
];

export function createChrysalisCameraMove(): CameraMove {
  return {
    shots: SHOTS,
    loop: true,
    breathe: { cycles: 2, dolly: 0.004, orbit: 0.3, elevation: 0.15 },
  };
}
