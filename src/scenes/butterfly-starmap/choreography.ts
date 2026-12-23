import { TAU } from '../../utils/math';
import { LAMP_WICK_POS } from '../../subjects/fauna/frostButterfly/lamp';

/**
 * 《霜蝶 · 翅上的星图》v3.0「饲灯成星」解析包络与飞行物理（纯函数，无渲染状态）。
 *
 * 全部曲线只依赖归一化进度 p∈[0,1]，分段 smoothstep 或零端点切线 Hermite 插值；
 * 振翅与沉浮为整数倍频（FLAP_CYCLES=84），所有包络在 p=0 与 p=1 逐项相等。
 *
 * 局部坐标（霜蝶主体）：头朝 +Y、右翼 +X、背侧 -Z（合翅方向）、足与腹侧 +Z。
 * 采用 Euler 'YXZ'：pitch 为绕局部 X 旋转角——pitch=π/2 时机身水平头朝局部 +Z（即 yaw 方向），
 * pitch<π/2 时头朝上仰起（静栖 / 悬停扇风），背侧 -Z 朝天空、足侧 +Z 朝地面。
 */

export type CurveKey = readonly [progress: number, value: number];

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (u: number): number => u * u * (3 - 2 * u);

export function sampleCurve(keys: readonly CurveKey[], progress: number): number {
  const p = clamp01(progress);
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const [a, va] = keys[i];
    const [b, vb] = keys[i + 1];
    if (p <= b) {
      const u = (p - a) / Math.max(1e-6, b - a);
      return va + (vb - va) * smooth(u);
    }
  }
  return keys[keys.length - 1][1];
}

/** 平滑钟形窗口：start → peak 升起，peak → end 落下，端点精确为 0 */
function windowEnvelope(p: number, start: number, peak: number, end: number): number {
  if (p <= start || p >= end) return 0;
  if (p <= peak) return smooth((p - start) / Math.max(1e-6, peak - start));
  return 1 - smooth((p - peak) / Math.max(1e-6, end - peak));
}

type Vec3 = [number, number, number];
interface VecKey {
  at: number;
  pos: Vec3;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 非均匀时间关键点的三次 Hermite 插值：内部结点中心差分切线，首尾切线为 0（起停柔和） */
function sampleVecCurve(keys: readonly VecKey[], progress: number): Vec3 {
  const p = Math.max(keys[0].at, Math.min(keys[keys.length - 1].at, progress));
  const n = keys.length;
  const tangents: Vec3[] = keys.map((k, i) => {
    if (i === 0 || i === n - 1) return [0, 0, 0];
    const prev = keys[i - 1];
    const next = keys[i + 1];
    const span = Math.max(1e-6, next.at - prev.at);
    return [
      (next.pos[0] - prev.pos[0]) / span,
      (next.pos[1] - prev.pos[1]) / span,
      (next.pos[2] - prev.pos[2]) / span,
    ];
  });
  let idx = n - 2;
  for (let i = 0; i < n - 1; i += 1) {
    if (p <= keys[i + 1].at) {
      idx = i;
      break;
    }
  }
  const a = keys[idx];
  const b = keys[idx + 1];
  const h = Math.max(1e-6, b.at - a.at);
  const t = Math.max(0, Math.min(1, (p - a.at) / h));
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return [
    h00 * a.pos[0] + h10 * h * tangents[idx][0] + h01 * b.pos[0] + h11 * h * tangents[idx + 1][0],
    h00 * a.pos[1] + h10 * h * tangents[idx][1] + h01 * b.pos[1] + h11 * h * tangents[idx + 1][1],
    h00 * a.pos[2] + h10 * h * tangents[idx][2] + h01 * b.pos[2] + h11 * h * tangents[idx + 1][2],
  ];
}

// ---------------------------------------------------------------------------
// 第六幕「循脉点星路」3D 路径：位置与点亮进度共用同一条曲线弧长
// ---------------------------------------------------------------------------

export const STAR_CENTER: Vec3 = [0.18, 2.35, -0.05];
export const STAR_RADIUS = 1.08;
export const STAR_TILT = 22;
export const FLAP_CYCLES = 84;

export const IGNITION_CONTROL_POINTS: Vec3[] = [
  [0.12, 1.36, 0.1],
  [-0.14, 1.56, 0.07],
  [-0.42, 1.98, 0.02],
  [-0.14, 2.16, -0.01],
  [0.18, 2.35, 0.0],
  [0.54, 2.48, -0.04],
  [0.88, 2.68, -0.06],
];

function catmullRomVec(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const t2 = t * t;
  const t3 = t2 * t;
  const out: Vec3 = [0, 0, 0];
  for (let k = 0; k < 3; k += 1) {
    out[k] =
      0.5 *
      (2 * p1[k] +
        (-p0[k] + p2[k]) * t +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
  }
  return out;
}

interface PathSample {
  pos: Vec3;
  s: number;
}

const PATH_SAMPLES: PathSample[] = (() => {
  const raw: Vec3[] = [];
  const pts = IGNITION_CONTROL_POINTS;
  const segs = pts.length - 1;
  const sub = 80;
  for (let i = 0; i <= segs * sub; i += 1) {
    const u = (i / (segs * sub)) * segs;
    const seg = Math.min(segs - 1, Math.floor(u));
    const t = u - seg;
    const p0 = pts[Math.max(0, seg - 1)];
    const p1 = pts[seg];
    const p2 = pts[seg + 1];
    const p3 = pts[Math.min(segs, seg + 2)];
    raw.push(catmullRomVec(p0, p1, p2, p3, t));
  }
  const cum: number[] = [0];
  for (let i = 1; i < raw.length; i += 1) {
    const a = raw[i - 1];
    const b = raw[i];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const total = cum[cum.length - 1] || 1;
  return raw.map((pos, i) => ({ pos, s: cum[i] / total }));
})();

/** 弧长参数 s∈[0,1] → 曲线路径点 */
export function ignitionPathAt(sRaw: number): Vec3 {
  const s = clamp01(sRaw);
  const samples = PATH_SAMPLES;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const u = (s - a.s) / Math.max(1e-6, b.s - a.s);
  return [lerp(a.pos[0], b.pos[0], u), lerp(a.pos[1], b.pos[1], u), lerp(a.pos[2], b.pos[2], u)];
}

/** 给星槽位计算沿路径的最近弧长参数 s 与到路径的距离（用于 igniteOrder） */
export function ignitionPathParamNear(pos: readonly [number, number, number]): { s: number; dist: number } {
  let best = Infinity;
  let s = 0;
  for (let i = 0; i < PATH_SAMPLES.length; i += 4) {
    const p = PATH_SAMPLES[i].pos;
    const d2 = (p[0] - pos[0]) ** 2 + (p[1] - pos[1]) ** 2 + (p[2] - pos[2]) ** 2;
    if (d2 < best) {
      best = d2;
      s = PATH_SAMPLES[i].s;
    }
  }
  return { s, dist: Math.sqrt(best) };
}

const pathS = (pt: Vec3): number => ignitionPathParamNear(pt).s;

const IGNITE_KEYS: CurveKey[] = [
  [0.0, 0.0],
  [0.625, 0.0],
  [0.675, pathS(IGNITION_CONTROL_POINTS[2])],
  [0.71, pathS(IGNITION_CONTROL_POINTS[4])],
  [0.75, 1.0],
  [0.86, 1.0],
  [0.89, 0.0],
  [1.0, 0.0],
];

/** 前段飞行（栖枝 → 三次短跳 → 灯左扇暖 → 复燃小盘旋），终点接星路起点 */
const PRE_PATH_KEYS: VecKey[] = [
  { at: 0.0, pos: [-0.2, 0.965, 0.055] },
  { at: 0.115, pos: [-0.2, 0.965, 0.055] },
  { at: 0.138, pos: [-0.135, 1.075, 0.08] },
  { at: 0.158, pos: [-0.09, 1.02, 0.078] },
  { at: 0.182, pos: [-0.01, 1.125, 0.11] },
  { at: 0.202, pos: [0.035, 1.11, 0.115] },
  { at: 0.224, pos: [0.065, 1.195, 0.12] },
  { at: 0.255, pos: [-0.1, 1.2, 0.12] },
  { at: 0.3, pos: [-0.105, 1.205, 0.125] },
  { at: 0.345, pos: [-0.09, 1.2, 0.125] },
  { at: 0.375, pos: [-0.075, 1.19, 0.125] },
  { at: 0.398, pos: [-0.06, 1.165, 0.13] },
  { at: 0.425, pos: [-0.045, 1.16, 0.13] },
  { at: 0.455, pos: [-0.065, 1.195, 0.125] },
  { at: 0.5, pos: [-0.09, 1.21, 0.125] },
  { at: 0.54, pos: [0.08, 1.3, 0.13] },
  { at: 0.57, pos: [0.17, 1.38, 0.11] },
  { at: 0.6, pos: [0.11, 1.36, 0.11] },
  { at: 0.625, pos: IGNITION_CONTROL_POINTS[0] },
];

/** 后段飞行（星路终点折返 → 接火种 → 短促扑翼下降 → 落回原栖点） */
const POST_PATH_KEYS: VecKey[] = [
  { at: 0.75, pos: IGNITION_CONTROL_POINTS[IGNITION_CONTROL_POINTS.length - 1] },
  { at: 0.768, pos: [0.62, 2.38, 0.04] },
  { at: 0.785, pos: [0.34, 2.04, 0.08] },
  { at: 0.8, pos: [0.18, 1.8, 0.12] },
  { at: 0.82, pos: [0.08, 1.6, 0.12] },
  { at: 0.84, pos: [-0.08, 1.32, 0.1] },
  { at: 0.855, pos: [-0.16, 1.15, 0.08] },
  { at: 0.865, pos: [-0.21, 1.035, 0.06] },
  { at: 0.875, pos: [-0.2, 0.965, 0.055] },
  { at: 1.0, pos: [-0.2, 0.965, 0.055] },
];

function pathBasePosition(p: number): Vec3 {
  if (p <= 0.625) return sampleVecCurve(PRE_PATH_KEYS, p);
  if (p <= 0.75) return ignitionPathAt(sampleCurve(IGNITE_KEYS, p));
  return sampleVecCurve(POST_PATH_KEYS, p);
}

// ---------------------------------------------------------------------------
// 叙事包络
// ---------------------------------------------------------------------------

const FROST_KEYS: CurveKey[] = [
  [0, 1],
  [0.25, 1],
  [0.31, 0.86],
  [0.375, 0.62],
  [0.5, 0.48],
  [0.56, 0.24],
  [0.625, 0.14],
  [0.75, 0.12],
  [0.875, 0.24],
  [0.9375, 0.72],
  [1, 1],
];

const WARM_KEYS: CurveKey[] = [
  [0, 0.0],
  [0.125, 0.05],
  [0.25, 0.38],
  [0.32, 0.86],
  [0.375, 0.78],
  [0.425, 0.35],
  [0.48, 0.92],
  [0.545, 1.0],
  [0.625, 0.62],
  [0.75, 0.5],
  [0.85, 0.95],
  [0.875, 0.6],
  [0.9375, 0.0],
  [1, 0.0],
];

const OLD_LINE_KEYS: CurveKey[] = [
  [0, 0.12],
  [0.125, 0.16],
  [0.21, 0.34],
  [0.25, 0.42],
  [0.32, 0.5],
  [0.39, 0.32],
  [0.415, 0.32],
  [0.445, 0.98],
  [0.5, 1.05],
  [0.545, 1.12],
  [0.625, 0.72],
  [0.75, 0.85],
  [0.80, 1.05],
  [0.85, 1.35],
  [0.875, 1.12],
  [0.9375, 0.34],
  [1, 0.12],
];

const LAMP_KEYS: CurveKey[] = [
  [0, 0.08],
  [0.125, 0.12],
  [0.17, 0.07],
  [0.21, 0.16],
  [0.25, 0.24],
  [0.29, 0.72],
  [0.32, 0.8],
  [0.345, 0.52],
  [0.37, 0.24],
  [0.39, 0.0],
  [0.425, 0.0],
  [0.455, 0.05],
  [0.5, 0.2],
  [0.52, 0.85],
  [0.535, 1.22],
  [0.57, 1.12],
  [0.625, 1.05],
  [0.75, 0.96],
  [0.82, 0.62],
  [0.875, 0.3],
  [0.94, 0.11],
  [1, 0.08],
];

const WIND_KEYS: CurveKey[] = [
  [0, 0.45],
  [0.125, 0.5],
  [0.25, 0.55],
  [0.32, 0.6],
  [0.365, 0.95],
  [0.39, 1.35],
  [0.42, 1.25],
  [0.46, 0.9],
  [0.5, 0.55],
  [0.55, 0.22],
  [0.625, 0.18],
  [0.75, 0.2],
  [0.875, 0.42],
  [0.9375, 0.5],
  [1, 0.45],
];

const BRANCH_FROST_KEYS: CurveKey[] = [
  [0, 0.72],
  [0.125, 0.76],
  [0.3, 0.88],
  [0.39, 0.96],
  [0.425, 0.96],
  [0.52, 0.52],
  [0.625, 0.24],
  [0.75, 0.26],
  [0.875, 0.36],
  [0.94, 0.62],
  [1, 0.72],
];

const CLEAR_RADIUS_KEYS: CurveKey[] = [
  [0, 0.03],
  [0.25, 0.05],
  [0.31, 0.14],
  [0.39, 0.04],
  [0.425, 0.04],
  [0.55, 0.5],
  [0.75, 0.48],
  [0.875, 0.28],
  [0.93, 0.06],
  [1, 0.03],
];

const SKY_KEYS: CurveKey[] = [
  [0, 0.55],
  [0.125, 0.56],
  [0.32, 0.62],
  [0.39, 0.42],
  [0.41, 0.38],
  [0.48, 0.52],
  [0.6, 0.92],
  [0.7, 1.0],
  [0.85, 0.8],
  [0.9375, 0.6],
  [1, 0.55],
];

const STAR_FORM_KEYS: CurveKey[] = [
  [0, 0],
  [0.535, 0],
  [0.56, 0.12],
  [0.595, 0.48],
  [0.63, 0.9],
  [0.655, 1],
  [0.89, 1],
  [0.905, 0],
  [1, 0],
];

const STAR_RETURN_KEYS: CurveKey[] = [
  [0, 0],
  [0.8125, 0],
  [0.85, 0.35],
  [0.875, 0.92],
  [0.885, 1],
  [0.92, 1],
  [0.935, 0],
  [1, 0],
];

const SPIN_KEYS: CurveKey[] = [
  [0, 0],
  [0.55, 0],
  [0.65, 0.09],
  [0.75, 0.17],
  [0.8125, 0.08],
  [0.875, 0],
  [1, 0],
];

const STAR_ENERGY_KEYS: CurveKey[] = [
  [0, 0],
  [0.52, 0],
  [0.56, 0.55],
  [0.625, 1.12],
  [0.75, 1.05],
  [0.85, 0.95],
  [0.89, 0.35],
  [0.905, 0],
  [1, 0],
];

const FAN_KEYS: CurveKey[] = [
  [0, 0],
  [0.245, 0],
  [0.27, 0.65],
  [0.31, 1.0],
  [0.34, 0.55],
  [0.37, 0.32],
  [0.39, 0.0],
  [0.43, 0.06],
  [0.46, 0.7],
  [0.49, 1.2],
  [0.54, 1.05],
  [0.575, 0.45],
  [0.6, 0],
  [1, 0],
];

const WING_OPEN_KEYS: CurveKey[] = [
  [0, 0.08],
  [0.125, 0.1],
  [0.145, 0.85],
  [0.165, 0.32],
  [0.19, 0.95],
  [0.21, 0.5],
  [0.23, 0.92],
  [0.25, 0.88],
  [0.375, 0.86],
  [0.398, 0.45],
  [0.42, 0.38],
  [0.44, 0.8],
  [0.5, 0.95],
  [0.54, 1.0],
  [0.625, 1.0],
  [0.75, 1.0],
  [0.8, 0.95],
  [0.845, 0.92],
  [0.865, 0.92],
  [0.875, 0.12],
  [0.895, 0.08],
  [1, 0.08],
];

const POWER_KEYS: CurveKey[] = [
  [0, 0.06],
  [0.115, 0.08],
  [0.14, 0.85],
  [0.2, 0.9],
  [0.24, 1.0],
  [0.34, 1.0],
  [0.39, 0.55],
  [0.405, 0.28],
  [0.425, 0.4],
  [0.46, 1.0],
  [0.55, 0.85],
  [0.625, 0.95],
  [0.75, 1.0],
  [0.82, 0.85],
  [0.868, 1.0],
  [0.878, 0.4],
  [0.895, 0.06],
  [1, 0.06],
];

/** 看灯权重：悬停扇暖时转头朝向灯芯，穿行星图时顺飞行切线 */
const LOOK_LAMP_WEIGHT_KEYS: CurveKey[] = [
  [0, 0.88],
  [0.125, 0.85],
  [0.18, 0.35],
  [0.24, 0.82],
  [0.375, 0.85],
  [0.41, 0.75],
  [0.45, 0.88],
  [0.6, 0.8],
  [0.625, 0.35],
  [0.65, 0.12],
  [0.75, 0.12],
  [0.8, 0.45],
  [0.86, 0.8],
  [1, 0.88],
];

const FAN_POSTURE_KEYS: CurveKey[] = [
  [0, 0],
  [0.24, 0.15],
  [0.27, 1],
  [0.34, 0.85],
  [0.39, 0.2],
  [0.425, 0.1],
  [0.46, 0.95],
  [0.55, 0.8],
  [0.61, 0.3],
  [0.625, 0],
  [1, 0],
];

const SEED_ENERGY_KEYS: CurveKey[] = [
  [0, 0],
  [0.74, 0],
  [0.765, 0.95],
  [0.8, 1],
  [0.855, 1],
  [0.885, 0],
  [1, 0],
];

export interface ButterflyPose {
  position: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  wingOpen: number;
  flap: number;
  /** 振翅拍相 [-1,1] 左右的下扑深度，用于暖流脉冲与扇翅一致性 */
  beatWave: number;
}

function mixAngle(a: number, b: number, w: number): number {
  const s = Math.sin(a) * (1 - w) + Math.sin(b) * w;
  const c = Math.cos(a) * (1 - w) + Math.cos(b) * w;
  return Math.atan2(s, c);
}

export function butterflyPose(progress: number, reducedMotion = false): ButterflyPose {
  const p = clamp01(progress);
  const base = pathBasePosition(p);
  const motionScale = reducedMotion ? 0.45 : 1;

  // 水平切线速度决定飞行朝向（身体沿实际速度方向前伸，绝不蟹行）
  const eps = 0.0018;
  const pPrev = pathBasePosition(Math.max(0, p - eps));
  const pNext = pathBasePosition(Math.min(1, p + eps));
  const vx = pNext[0] - pPrev[0];
  const vz = pNext[2] - pPrev[2];
  const vy = pNext[1] - pPrev[1];
  const vHoriz = Math.hypot(vx, vz);

  // 静栖权重：p=0 与 p=1 都为 1，锁定朝向与仰角，消除 Hermite 端点微过冲导致的 yaw 漂移
  const perchW = clamp01((1 - smooth((p - 0.115) / 0.035)) + smooth((p - 0.88) / 0.03));
  const PERCH_YAW = 0.98;

  const flightYaw = vHoriz > 1e-5 ? Math.atan2(vx, vz) : PERCH_YAW;
  // 灯向注视朝镜头侧偏约 35°，让扇翅时仍能看清四翅背侧与旧暖线，而不是纯 90° 侧影薄刃
  const rawLampYaw = Math.atan2(LAMP_WICK_POS.x - base[0], LAMP_WICK_POS.z - base[2]);
  const lookYaw = mixAngle(rawLampYaw, 0.58, 0.55);
  const lookW = sampleCurve(LOOK_LAMP_WEIGHT_KEYS, p) * (vHoriz > 0.04 ? 0.65 : 1);
  const yaw = mixAngle(mixAngle(flightYaw, lookYaw, lookW), PERCH_YAW, perchW);

  const wingOpen = sampleCurve(WING_OPEN_KEYS, p);
  const power = sampleCurve(POWER_KEYS, p);
  const phase = TAU * FLAP_CYCLES * p;
  // 下扑略快于上抬的非对称波；power=0.06 静栖时几乎不动，p=0 与 p=1 时 sin(0)=0
  const wave = (Math.sin(phase) + 0.22 * Math.sin(2 * phase)) * 0.82;
  const flap = power * 0.66 * wave * motionScale;

  // 下扑升力峰值（wave 负向极值附近为下扑）把身体向上托起：-wave 为升力项
  const bob = -0.032 * power * wave * motionScale * (1 - perchW);
  const position: Vec3 = [
    base[0] + Math.sin(yaw) * bob * 0.35,
    base[1] + bob,
    base[2] + Math.cos(yaw) * bob * 0.35,
  ];

  // 仰角（头相对水平面上扬的弧度）：静栖约 20°、扇暖悬停约 43°、爬升更仰、着陆前拉平冲刹车
  const fanPosture = sampleCurve(FAN_POSTURE_KEYS, p);
  const flightNoseUp = clampNum(0.38 + (vy / Math.max(0.02, vHoriz)) * 0.22, 0.2, 0.85);
  let noseUp = lerp(flightNoseUp, 0.78, fanPosture * 0.8);
  noseUp = lerp(noseUp, 0.34, perchW);
  noseUp += windowEnvelope(p, 0.845, 0.865, 0.878) * 0.45;
  const pitch = Math.PI / 2 - noseUp;

  // 转弯侧倾：角速度估算（小角度差）
  const yawAhead = mixAngle(
    Math.atan2(
      pathBasePosition(Math.min(1, p + eps * 3))[0] - pathBasePosition(Math.max(0, p + eps))[0],
      pathBasePosition(Math.min(1, p + eps * 3))[2] - pathBasePosition(Math.max(0, p + eps))[2],
    ),
    lookYaw,
    lookW,
  );
  const turnDelta = Math.atan2(Math.sin(yawAhead - yaw), Math.cos(yawAhead - yaw));
  const roll = clampNum(-turnDelta * 3.2 * clamp01(vHoriz / 0.06), -0.34, 0.34) * motionScale * (1 - perchW);

  return { position, yaw, pitch, roll, wingOpen, flap, beatWave: wave };
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function frostCoverage(p: number): number {
  return sampleCurve(FROST_KEYS, p);
}
export function warmFlow(p: number): number {
  return sampleCurve(WARM_KEYS, p);
}
export function oldLineEnergy(p: number): number {
  return sampleCurve(OLD_LINE_KEYS, p);
}
export function lampEnergy(p: number): number {
  const base = sampleCurve(LAMP_KEYS, p);
  // 火光呼吸闪烁：整数倍频保证 p=0 与 p=1 一致；残烬期轻微抖动、灯灭低谷严格为 0
  if (base <= 0.0001) return 0;
  const phase = p * TAU;
  const flicker = 1 + 0.06 * Math.sin(phase * 37) + 0.04 * Math.sin(phase * 61 + 1.2);
  // 第2幕风吹明灭：叠加低频大幅摆动，但不跌破 0.03
  const gustDip = windowEnvelope(p, 0.13, 0.17, 0.225) * 0.06 * (0.5 + 0.5 * Math.sin(phase * 23));
  return Math.max(0, Math.min(1.4, base * flicker - gustDip));
}
export function windEnergy(p: number): number {
  return sampleCurve(WIND_KEYS, p);
}
export function branchFrost(p: number): number {
  return sampleCurve(BRANCH_FROST_KEYS, p);
}
export function branchClearRadius(p: number): number {
  return sampleCurve(CLEAR_RADIUS_KEYS, p);
}
export function skyEnergy(p: number): number {
  return sampleCurve(SKY_KEYS, p);
}
export function starForm(p: number): number {
  return sampleCurve(STAR_FORM_KEYS, p);
}
export function starReturn(p: number): number {
  return sampleCurve(STAR_RETURN_KEYS, p);
}
export function starSpin(p: number, rate = 1): number {
  return sampleCurve(SPIN_KEYS, p) * rate;
}
export function starMapEnergy(p: number): number {
  return sampleCurve(STAR_ENERGY_KEYS, p);
}
export function fanEnergy(p: number): number {
  return sampleCurve(FAN_KEYS, p);
}
export function fanPosture(p: number): number {
  return sampleCurve(FAN_POSTURE_KEYS, p);
}
export function igniteProgress(p: number): number {
  return sampleCurve(IGNITE_KEYS, p);
}
export function igniteEnergy(p: number): number {
  const rise = smooth(clamp01((p - 0.62) / 0.012));
  const fall = 1 - smooth(clamp01((p - 0.885) / 0.012));
  return rise * fall;
}
export function seedEnergy(p: number): number {
  return sampleCurve(SEED_ENERGY_KEYS, p);
}

/** 火种三维位置：p=0 与 p=1 都落在星核（此时 seedEnergy=0 不可见），中段依次落向蝶身、贴随蝶身、汇入旧暖线 */
export function fireSeedPosition(progress: number, butterflyPos: Vec3): Vec3 {
  const p = clamp01(progress);
  const home: Vec3 = [STAR_CENTER[0], STAR_CENTER[1] + 0.03, STAR_CENTER[2]];
  if (p <= 0.76 || p >= 0.89) return home;
  if (p < 0.8) {
    const u = smooth((p - 0.76) / 0.04);
    const meet: Vec3 = [0.18, 1.8, 0.12];
    const ctrl: Vec3 = [0.24, 2.12, 0.22];
    const a: Vec3 = [lerp(home[0], ctrl[0], u), lerp(home[1], ctrl[1], u), lerp(home[2], ctrl[2], u)];
    const b: Vec3 = [lerp(ctrl[0], meet[0], u), lerp(ctrl[1], meet[1], u), lerp(ctrl[2], meet[2], u)];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  }
  // 贴随蝶胸，并在 p=0.86–0.89 缓缓沉向右前翅旧暖线方向（身体右前方）
  const sink = smooth((p - 0.86) / 0.03);
  return [
    butterflyPos[0] + 0.02 + 0.06 * sink,
    butterflyPos[1] + 0.015,
    butterflyPos[2] + 0.025 - 0.02 * sink,
  ];
}

/** 霜崩落强度：扇暖融霜、复燃融霜、短跳抖落三窗 */
export function frostShedEnergy(p: number): number {
  return (
    windowEnvelope(p, 0.255, 0.315, 0.388) * 0.85 +
    windowEnvelope(p, 0.495, 0.545, 0.62) * 0.95 +
    windowEnvelope(p, 0.13, 0.18, 0.23) * 0.25
  );
}
