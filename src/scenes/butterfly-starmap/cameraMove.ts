import type { CameraMove } from '../../types/scene';

/**
 * 《霜蝶 · 翅上的星图》v3.0 连续导演运镜（无 shots 硬切）。
 *
 * 一条覆盖 [0,1] 的周期 Hermite 样条叠加在预设基准机位之上：相邻帧只差几度与几厘米，
 * 不再每 3.75 秒跳切。`dolly` 在 `framing:'none'` 预设下不被 containMinDistance 钳制，
 * 推拉与变焦都能真实生效。所有预设共享这组温和的相对偏移，用户切换预设不会被拽离主体。
 *
 * 首末键逐项相等；`breathe` 为整数周期，保证 p=0 与 p=1 机位与朝向一致。
 */
export const BUTTERFLY_CAMERA_MOVE: CameraMove = {
  keys: [
    { at: 0.0, dolly: 0.72, orbit: 10, elevation: 1.5, zoom: 0.94, roll: 0, target: [0.04, -0.24, 0] },
    { at: 0.125, dolly: 0.72, orbit: 6, elevation: 2, zoom: 0.92, roll: 0, target: [0.06, -0.23, 0] },
    { at: 0.25, dolly: 0.68, orbit: -6, elevation: 3, zoom: 0.88, roll: 0, target: [0.13, -0.27, 0] },
    { at: 0.375, dolly: 0.65, orbit: -10, elevation: 4, zoom: 0.86, roll: 0, target: [0.16, -0.29, 0] },
    { at: 0.41, dolly: 0.67, orbit: -9, elevation: 3, zoom: 0.87, roll: 0, target: [0.15, -0.29, 0] },
    { at: 0.5, dolly: 0.63, orbit: -8, elevation: 3, zoom: 0.86, roll: 0, target: [0.15, -0.28, 0] },
    { at: 0.535, dolly: 0.67, orbit: -5, elevation: 4, zoom: 0.88, roll: 0, target: [0.13, -0.23, 0] },
    { at: 0.625, dolly: 0.96, orbit: 2, elevation: 6, zoom: 1.0, roll: 0, target: [0.0, 0.12, 0] },
    { at: 0.7, dolly: 0.94, orbit: -4, elevation: 7, zoom: 0.98, roll: 0, target: [0.0, 0.14, 0] },
    { at: 0.75, dolly: 0.97, orbit: -2, elevation: 6, zoom: 1.0, roll: 0, target: [0.0, 0.12, 0] },
    { at: 0.805, dolly: 0.82, orbit: -7, elevation: 4, zoom: 0.94, roll: 0, target: [0.05, -0.06, 0] },
    { at: 0.875, dolly: 0.78, orbit: -2, elevation: 2, zoom: 0.92, roll: 0, target: [0.04, -0.24, 0] },
    { at: 1.0, dolly: 0.72, orbit: 10, elevation: 1.5, zoom: 0.94, roll: 0, target: [0.04, -0.24, 0] },
  ],
  breathe: {
    cycles: 5,
    phase: 0.25,
    dolly: 0.008,
    orbit: 0.6,
    elevation: 0.2,
    roll: 0.05,
  },
};
