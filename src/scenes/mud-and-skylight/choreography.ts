/**
 * 《淤泥与天光》的叙事包络（纯函数，只依赖归一化进度 0..1）。
 *
 * 脚本把 30 秒切成八段：0–4 / 4–8 / 8–12 / 12–16 / 16–20 / 20–24 / 24–27 / 27–30s。
 * 这里把每一路信号（天光、暖芯、花瓣外张、光束扫掠、尘埃风、焦散、白气环、低雾、
 * 倒影、远景剪影、暗角）写成进度到数值的曲线，场景每帧按同一份曲线驱动主体与效果层。
 *
 * 约定：
 * - 每条曲线在 p=0 与 p=1 取值相同、且端点导数为零（smoothstep 分段），保证首尾无缝；
 * - 不存任何状态——seek / 循环 / 单次定格都得到同一帧画面。
 */

export type CurveKey = readonly [progress: number, value: number];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));

/** 分段 smoothstep 采样：每个关键点处速度为零，起停自然、循环端点连续 */
export function sampleCurve(keys: readonly CurveKey[], progress: number): number {
  const p = clamp01(progress);
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const [a, va] = keys[i];
    const [b, vb] = keys[i + 1];
    if (p <= b) {
      const u = (p - a) / Math.max(1e-6, b - a);
      const s = u * u * (3 - 2 * u);
      return va + (vb - va) * s;
    }
  }
  return keys[keys.length - 1][1];
}

/** 天光强度：开场只有底噪 → 4–8s 渐显 → 8–12s 扫过花轴 → 12–20s 稳定 → 24–30s 收回底噪 */
const BEAM_KEYS: CurveKey[] = [
  [0.0, 0.06],
  [0.1333, 0.24],
  [0.2667, 0.64],
  [0.4, 0.86],
  [0.5333, 0.98],
  [0.6667, 1.0],
  [0.8, 0.94],
  [0.9, 0.36],
  [1.0, 0.06],
];

/** 暖蜡芯：克制，随天光亮起形成对峙；12–16s 第一轮呼吸峰值，20–24s 略强，24–30s 同步收暗 */
const CORE_KEYS: CurveKey[] = [
  [0.0, 0.05],
  [0.1333, 0.14],
  [0.2667, 0.3],
  [0.36, 0.46],
  [0.44, 0.8],
  [0.48, 0.88],
  [0.5333, 0.8],
  [0.6, 0.86],
  [0.6667, 0.82],
  [0.73, 0.9],
  [0.8, 0.84],
  [0.9, 0.26],
  [1.0, 0.05],
];

/** 天幕云隙裂隙辉光：比天光略早亮起、略晚收 */
const SLIT_KEYS: CurveKey[] = [
  [0.0, 0.05],
  [0.1333, 0.32],
  [0.2667, 0.72],
  [0.4, 0.9],
  [0.6667, 0.96],
  [0.8, 0.86],
  [0.9, 0.3],
  [1.0, 0.05],
];

/** 花瓣叙事外张：8–12s 外层缓缓外张 → 12–16s 到首轮峰值 → 16–24s 微悬停 → 24–27s 回合 → 归零 */
const PETAL_OPEN_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.2667, 0.0],
  [0.33, 0.3],
  [0.4, 0.66],
  [0.46, 0.93],
  [0.5333, 1.0],
  [0.6, 0.985],
  [0.6667, 1.0],
  [0.75, 0.985],
  [0.8, 0.93],
  [0.85, 0.5],
  [0.9, 0.05],
  [0.93, 0.0],
  [1.0, 0.0],
];

/** 光束在花体处的横向扫掠（世界 x）：8–12s 扫过花瓣中轴，16–20s 极轻回摆 */
const BEAM_SWEEP_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.2667, 0.0],
  [0.33, -0.75],
  [0.4, 0.35],
  [0.5, 0.05],
  [0.6, -0.16],
  [0.7, 0.18],
  [0.8, 0.05],
  [0.9, 0.0],
  [1.0, 0.0],
];

/** 焦散细丝：F1 几乎只有散点 → 4–8s 由散点聚成细丝 → 8–20s 满值 → 24–30s 变淡归零 */
const CAUSTIC_GROW_KEYS: CurveKey[] = [
  [0.0, 0.04],
  [0.1333, 0.16],
  [0.2, 0.46],
  [0.2667, 0.82],
  [0.4, 1.0],
  [0.6667, 0.96],
  [0.8, 0.86],
  [0.9, 0.24],
  [1.0, 0.04],
];

/** 白气环：20–24s 贴水低雾受波纹推挤，在花脚外侧形成一圈极淡白气环，随后被暗流吃掉 */
const VAPOR_RING_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.6667, 0.0],
  [0.7, 0.18],
  [0.74, 0.86],
  [0.78, 1.0],
  [0.8, 0.92],
  [0.85, 0.36],
  [0.9, 0.06],
  [1.0, 0.0],
];

/** 贴水低雾浓度包络：开场淡、随天光变浓、退潮时变薄 */
const MIST_ENERGY_KEYS: CurveKey[] = [
  [0.0, 0.28],
  [0.1333, 0.34],
  [0.2667, 0.76],
  [0.4, 0.92],
  [0.5333, 1.0],
  [0.6667, 1.0],
  [0.8, 0.9],
  [0.9, 0.36],
  [1.0, 0.28],
];

/** 水下倒影残线强度：8–12s 随波纹拉长错位而清晰，退潮时变淡 */
const REFLECTION_GAIN_KEYS: CurveKey[] = [
  [0.0, 0.12],
  [0.1333, 0.28],
  [0.2667, 0.74],
  [0.4, 1.0],
  [0.6667, 0.95],
  [0.8, 0.8],
  [0.9, 0.3],
  [1.0, 0.12],
];

/** 远景残荷/枯苇剪影：开场几乎隐入暗雾，4–8s 渐显尺度，归寂时重新隐去 */
const SILHOUETTE_KEYS: CurveKey[] = [
  [0.0, 0.08],
  [0.1333, 0.12],
  [0.2667, 0.72],
  [0.4, 0.9],
  [0.6667, 0.95],
  [0.8, 0.86],
  [0.9, 0.3],
  [1.0, 0.08],
];

/** 尘埃密度：20–24s 降到阶段低点，归寂时回到开场水平 */
const DUST_DENSITY_KEYS: CurveKey[] = [
  [0.0, 0.42],
  [0.1333, 0.5],
  [0.2667, 0.9],
  [0.4, 1.0],
  [0.6667, 0.95],
  [0.75, 0.46],
  [0.8, 0.4],
  [0.9, 0.46],
  [1.0, 0.42],
];

export const beamEnergy = (p: number): number => sampleCurve(BEAM_KEYS, p);
export const coreEnergy = (p: number): number => sampleCurve(CORE_KEYS, p);
export const slitEnergy = (p: number): number => sampleCurve(SLIT_KEYS, p);
export const petalOpen = (p: number): number => sampleCurve(PETAL_OPEN_KEYS, p);
export const beamSweep = (p: number): number => sampleCurve(BEAM_SWEEP_KEYS, p);
export const causticGrow = (p: number): number => sampleCurve(CAUSTIC_GROW_KEYS, p);
export const vaporRing = (p: number): number => sampleCurve(VAPOR_RING_KEYS, p);
export const mistEnergy = (p: number): number => sampleCurve(MIST_ENERGY_KEYS, p);
export const reflectionGain = (p: number): number => sampleCurve(REFLECTION_GAIN_KEYS, p);
export const silhouetteVisibility = (p: number): number => sampleCurve(SILHOUETTE_KEYS, p);
export const dustDensity = (p: number): number => sampleCurve(DUST_DENSITY_KEYS, p);

/**
 * 泥的底暖：开场即有、归寂仍在的琥珀呼吸。
 * 0.26 + 0.10·sin(4 个整周期) 保证 p=0 与 p=1 相等，再叠一层随莲心同步的抬升。
 */
export function mudPulse(p: number): number {
  const c = clamp01(p);
  return 0.26 + 0.1 * Math.sin(c * Math.PI * 2 * 4) + 0.28 * coreEnergy(c);
}

/**
 * 泥醒：露 A 的涟漪传到水底（0.447 起）→ 琥珀沿藕节与根扩散 → 露 B 落水后（0.722–0.78）
 * 达到最亮（泥明）→ 退潮收暗，归寂归零。是「莲把光还给泥」的唯一量化曲线。
 */
const MUD_WAKE_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.1333, 0.02],
  [0.2667, 0.1],
  [0.36, 0.14],
  [0.447, 0.26],
  [0.5333, 0.46],
  [0.6, 0.54],
  [0.6667, 0.68],
  [0.722, 0.88],
  [0.78, 1.0],
  [0.8, 0.95],
  [0.85, 0.48],
  [0.9, 0.12],
  [1.0, 0.0],
];

export const mudWake = (p: number): number => sampleCurve(MUD_WAKE_KEYS, p);

/**
 * 顺风漂移量：p - sin(2πp)/(2π)。
 * 满足 f(0)=0、f(1)=1（正好卷绕一个跨度回到起点）且两端导数为零（开场/终帧近乎静止）。
 */
export function dustWind(p: number): number {
  const clamped = clamp01(p);
  return clamped - Math.sin(clamped * Math.PI * 2) / (Math.PI * 2);
}

/** 呼吸暗角：光越强，暗角略微收拢（数值越小越轻） */
export function vignetteFor(core: number, beam: number): number {
  const light = clamp01(core * 0.6 + beam * 0.4);
  return 0.5 - 0.1 * light;
}
