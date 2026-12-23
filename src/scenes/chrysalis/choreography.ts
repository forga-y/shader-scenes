import { clamp, smoothstep } from '../../utils/math';
import { SPECK_START, THORAX_LOCAL } from '../../subjects/fauna/chrysalis/geometry';
import { eyespotCenterAt } from '../../subjects/fauna/chrysalis/wings';
import type { ChrysalisRuntimeConfig } from './config';

/**
 * 《化蛹》八幕解析编排：所有通道都是归一化进度 p 的纯函数。
 *
 * 幕次（进度）：
 *   1 悬蛹·静 0–0.125 | 2 起溶·尾先化 0.125–0.25 | 3 化尽·只余一粒 0.25–0.375
 *   4 成脉·归位 0.375–0.5 | 5 空壳·有翅 0.5–0.625（高潮）| 6 裂壳·羽化 0.625–0.75
 *   7 晾翅·试飞 0.75–0.875 | 8 新蛹·归 0.875–1（延时摄影）
 * 闭环由构造保证：壳 / 虫影 / 原基 / 旧斑 / 叶背 / 后期包络在 p=0 与 p=1 逐项相等。
 */

export const CHRYSALIS_DURATION = 30;

/** 画面事件锚点（帧号 F = round(60 × 秒) + 1） */
export const CUE_ANCHORS = {
  /** F0226 第一条溶解纹 */
  dissolve: 0.125,
  /** F0901 高潮：空壳·有翅 */
  bloom: 0.5,
  /** F1126 亮缝起 */
  crack: 0.625,
  /** F1681 新蛹成形 */
  pupa: 0.9333,
} as const;

export interface ChrysalisFrame {
  progress: number;
  seconds: number;
  /** 蛹壳 */
  shellOpacity: number;
  shellCrack: number;
  shellLowerFade: number;
  shellInterior: number;
  seamProgress: number;
  seamEnergy: number;
  flutter: number;
  detach: { visible: boolean; position: [number, number, number]; rotation: [number, number, number] };
  /** 虫影与 4 处翅原基 */
  grubDissolve: number;
  primordiaReveal: number;
  primordiaGlow: number;
  /** 旧斑（成蝶局部坐标，相对胸节） */
  speckPosition: [number, number, number];
  speckGlow: number;
  speckVisible: boolean;
  /** 成蝶 */
  veinReveal: number;
  membraneReveal: number;
  unfold: number;
  expand: number;
  dry: number;
  fade: number;
  flap: number;
  bodyReveal: number;
  emerged: boolean;
  pose: { position: [number, number, number]; rotation: [number, number, number] };
  /** 光尘 */
  dustEnergy: number;
  /** 下一代 */
  successorVisible: boolean;
  larvaOpacity: number;
  larvaHarden: number;
  succShellGrow: number;
  succShellOpacity: number;
  succInterior: number;
  succGrubOpacity: number;
  succPrimordiaReveal: number;
  succSpeckGlow: number;
  succSpeckVisible: boolean;
  /** 叶背与后期 */
  backlight: number;
  sweep: number;
  sweepAmount: number;
  cold: number;
  silkEnergy: number;
  eggOpacity: number;
  openEnv: number;
  echoEnv: number;
  timelapseEnv: number;
}

interface PoseKey {
  at: number;
  pos: [number, number, number];
  rot: [number, number, number];
}

/**
 * 成蝶在壳局部坐标里的姿态关键帧：
 * 壳内（胸节原点）→ 裂口探出 → 挂在壳裂口下缘泵体液 → 晾翅 → 合翅再开 → 首振
 * → 起飞掠过叶背卵点 → 向右上出画。
 */
const POSE_KEYS: PoseKey[] = [
  { at: 0, pos: [0, 0.05, 0], rot: [0, 0, 0] },
  { at: 0.645, pos: [0, 0.05, 0], rot: [0, 0, 0] },
  { at: 0.672, pos: [0.0, 0.4, 0.11], rot: [-0.12, 0.0, 0.06] },
  { at: 0.7, pos: [0.01, 0.34, 0.16], rot: [-0.5, 0.1, 0.08] },
  { at: 0.75, pos: [0.01, 0.33, 0.17], rot: [-0.55, 0.12, 0.06] },
  { at: 0.8, pos: [0.01, 0.35, 0.17], rot: [-0.5, 0.12, 0.04] },
  { at: 0.8167, pos: [0.0, 0.4, 0.16], rot: [-0.36, 0.1, 0.02] },
  { at: 0.8333, pos: [0.02, 0.42, 0.15], rot: [-0.3, 0.08, 0.0] },
  { at: 0.84, pos: [-0.22, 0.62, -0.28], rot: [0.1, -0.1, -0.12] },
  { at: 0.8455, pos: [-0.48, 0.63, -0.52], rot: [0.14, -0.14, -0.16] },
  { at: 0.85, pos: [-0.2, 0.85, -0.3], rot: [0.2, 0.0, -0.1] },
  { at: 0.86, pos: [0.65, 1.25, 0.05], rot: [0.2, 0.2, 0.0] },
  { at: 0.868, pos: [1.8, 1.9, 0.4], rot: [0.2, 0.25, 0.05] },
  { at: 1, pos: [1.8, 1.9, 0.4], rot: [0.2, 0.25, 0.05] },
];

function samplePose(p: number): { position: [number, number, number]; rotation: [number, number, number] } {
  let i = 0;
  while (i < POSE_KEYS.length - 2 && p > POSE_KEYS[i + 1].at) i++;
  const a = POSE_KEYS[i];
  const b = POSE_KEYS[i + 1];
  const span = Math.max(1e-6, b.at - a.at);
  const t = smoothstep(0, 1, clamp((p - a.at) / span, 0, 1));
  return {
    position: [
      a.pos[0] + (b.pos[0] - a.pos[0]) * t,
      a.pos[1] + (b.pos[1] - a.pos[1]) * t,
      a.pos[2] + (b.pos[2] - a.pos[2]) * t,
    ],
    rotation: [
      a.rot[0] + (b.rot[0] - a.rot[0]) * t,
      a.rot[1] + (b.rot[1] - a.rot[1]) * t,
      a.rot[2] + (b.rot[2] - a.rot[2]) * t,
    ],
  };
}

const SPECK_START_BFLY: [number, number, number] = [
  SPECK_START[0] - THORAX_LOCAL[0],
  SPECK_START[1] - THORAX_LOCAL[1],
  SPECK_START[2] - THORAX_LOCAL[2],
];
/** 旧斑被流带走的弧线控制点（沿后翅主脉方向绕行，不是直线瞬移） */
const SPECK_CTRL_BFLY: [number, number, number] = [
  0.1 - THORAX_LOCAL[0],
  -0.3 - THORAX_LOCAL[1],
  0.06 - THORAX_LOCAL[2],
];

function speckPositionAt(
  p: number,
  unfold: number,
  expand: number,
  flap: number,
): [number, number, number] {
  // 眼斑中心实时坐标（与 WING_VERT 逐字对应）：入位后旧斑钉在此处随翅展开 / 振翅
  const end = eyespotCenterAt(unfold, expand, flap);
  const u = clamp((p - 0.3111) / (0.4833 - 0.3111), 0, 1);
  if (u >= 1) return end;
  // 入位前减速：旧斑在眼斑外缘慢慢停下；此时 unfold=expand=flap=0，end 即折拢态眼斑落点
  const t = 1 - Math.pow(1 - u, 1.8);
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  return [
    a * SPECK_START_BFLY[0] + b * SPECK_CTRL_BFLY[0] + c * end[0],
    a * SPECK_START_BFLY[1] + b * SPECK_CTRL_BFLY[1] + c * end[1],
    a * SPECK_START_BFLY[2] + b * SPECK_CTRL_BFLY[2] + c * end[2],
  ];
}

function gauss(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

export function evaluateChrysalis(
  progress: number,
  config: ChrysalisRuntimeConfig,
  reducedMotion = false,
): ChrysalisFrame {
  const p = clamp(progress, 0, 1);
  const seconds = p * CHRYSALIS_DURATION;

  // ---- 共用包络 ----
  const openEnv = smoothstep(0.2, 0.5, p) * (1 - smoothstep(0.64, 0.74, p));
  const echoEnv = gauss(p, 0.8122, 0.02);
  const timelapseEnv = smoothstep(0.878, 0.895, p) * (1 - smoothstep(0.972, 0.995, p));

  // ---- 蛹壳 ----
  const shellOpacity =
    (0.55 + 0.3 * smoothstep(0.25, 0.5, p) + 0.05 * smoothstep(0.5, 0.65, p)) * config.shell;
  const shellCrack = smoothstep(0.635, 0.68, p);
  const shellLowerFade = smoothstep(0.66, 0.72, p);
  const shellInterior =
    0.1 +
    0.15 * smoothstep(0.125, 0.26, p) +
    0.2 * smoothstep(0.28, 0.46, p) -
    0.42 * smoothstep(0.63, 0.7, p);
  const seamProgress = smoothstep(0.625, 0.662, p);
  const seamEnergy =
    (0.18 * smoothstep(0.585, 0.625, p) + 0.82 * smoothstep(0.625, 0.64, p)) *
    (1 - 0.85 * smoothstep(0.65, 0.685, p));
  const flutter =
    0.006 *
    Math.sin(p * Math.PI * 2 * 4) *
    (1 - smoothstep(0.64, 0.7, p)) *
    (reducedMotion ? 0.4 : 1);

  // 空壳：起飞下压的翅风（0.8333）→ 打转 → 丝柄松脱（0.875）→ 坠落出画
  const wobble = smoothstep(0.83, 0.845, p) * (1 - smoothstep(0.875, 0.878, p));
  const fallU = clamp((p - 0.875) / 0.02, 0, 1);
  const detachVisible = p < 0.896;
  const swing = wobble * 0.22 * Math.sin(((p - 0.8333) / 0.0104) * Math.PI * 2);
  const twist = smoothstep(0.8333, 0.875, p) * 2.2 + fallU * 3.0;
  const detach = {
    visible: detachVisible,
    position: [
      0.02 * wobble + 0.4 * fallU * fallU,
      -2.4 * fallU * fallU,
      0.25 * fallU * fallU,
    ] as [number, number, number],
    rotation: [fallU * 3.2, twist, swing + fallU * 1.6] as [number, number, number],
  };

  // ---- 虫影与翅原基 ----
  const dissolveEnd = 0.125 + 0.145 / Math.max(0.4, config.dissolve);
  const grubDissolve = smoothstep(0.125, dissolveEnd, p);
  const primordiaReveal =
    1 - 0.75 * smoothstep(0.36, 0.42, p) - 0.25 * smoothstep(0.42, 0.47, p);
  const primordiaGlow = 0.04 + 0.1 * smoothstep(0.25, 0.34, p) - 0.14 * smoothstep(0.42, 0.47, p);

  // ---- 旧斑：腹中 → 被流带动 → 入位成瞳核 ----
  const speckGlow =
    (0.18 +
      0.22 * gauss(p, 0.05, 0.012) +
      0.34 * gauss(p, 0.0833, 0.012) +
      0.4 * smoothstep(0.45, 0.5, p) +
      0.22 * gauss(p, 0.5622, 0.05) +
      0.35 * gauss(p, 0.8122, 0.02)) *
    config.speck;

  // ---- 成蝶 ----
  const veinReveal = smoothstep(0.285, 0.385, p);
  const membraneReveal = smoothstep(0.37, 0.445, p);
  const unfold = smoothstep(0.645, 0.675, p);
  const expand = smoothstep(0.665, 0.75, p);
  const dry = smoothstep(0.75, 0.795, p);
  const fade = 1 - smoothstep(0.855, 0.868, p);
  const bodyReveal = smoothstep(0.642, 0.662, p);
  const emerged = p >= 0.645;
  let flap = 0;
  const closeOpen = Math.sin(clamp((p - 0.7833) / 0.0167, 0, 1) * Math.PI);
  flap += closeOpen * 0.55;
  if (p >= 0.8167 && p < 0.8333) {
    flap += Math.sin(((p - 0.8167) / 0.0167) * Math.PI * 2) * 0.95;
  }
  if (p >= 0.8333) {
    const period = 1 / (7 * 30);
    const env = 1 - 0.5 * smoothstep(0.86, 0.868, p);
    flap += Math.sin(((p - 0.8333) / period) * Math.PI * 2) * 1.15 * env;
  }

  // ---- 光尘 ----
  const dustEnergy = 1 - smoothstep(0.6, 0.655, p);

  // ---- 下一代：新幼虫挂下 → 硬化 → 新蛹成形 → 回到开场姿态 ----
  const successorVisible = p > 0.875;
  const larvaOpacity =
    smoothstep(0.8867, 0.898, p) * (1 - smoothstep(0.945, 0.956, p));
  const larvaHarden = smoothstep(0.9267, 0.9533, p);
  const succShellGrow = smoothstep(0.9267, 0.9533, p);
  const succEcho = smoothstep(0.925, 0.935, p) * (1 - smoothstep(0.94, 0.978, p));
  const succInterior = 0.12 + 0.4 * succEcho;
  const succGrubOpacity = smoothstep(0.9333, 0.9467, p);
  const speckBEcho = smoothstep(0.945, 0.955, p) * (1 - smoothstep(0.962, 0.982, p));

  // ---- 叶背与丝 ----
  const backlight =
    0.42 +
    0.13 * smoothstep(0.125, 0.26, p) +
    0.1 * smoothstep(0.28, 0.48, p) -
    0.23 * smoothstep(0.86, 0.885, p);
  const silkEnergy =
    0.55 +
    0.2 * smoothstep(0.1, 0.3, p) +
    0.1 * smoothstep(0.28, 0.5, p) -
    0.3 * smoothstep(0.86, 0.885, p);
  const sweepAmount = smoothstep(0.88, 0.895, p) * (1 - smoothstep(0.975, 0.995, p));
  const sweep = sweepAmount > 0.001 ? ((p - 0.875) / 0.02) % 1 : 0;
  const cold = timelapseEnv * 0.85;
  const eggOpacity =
    1 - 0.75 * smoothstep(0.888, 0.905, p) * (1 - smoothstep(0.975, 0.998, p));

  return {
    progress: p,
    seconds,
    shellOpacity,
    shellCrack,
    shellLowerFade,
    shellInterior,
    seamProgress,
    seamEnergy,
    flutter,
    detach,
    grubDissolve,
    primordiaReveal,
    primordiaGlow,
    speckPosition: speckPositionAt(p, unfold, expand, flap),
    speckGlow,
    speckVisible: p < 0.868,
    veinReveal,
    membraneReveal,
    unfold,
    expand,
    dry,
    fade,
    flap,
    bodyReveal,
    emerged,
    pose: samplePose(p),
    dustEnergy,
    successorVisible,
    larvaOpacity,
    larvaHarden,
    succShellGrow,
    succShellOpacity: 0.55 * config.shell,
    succInterior,
    succGrubOpacity,
    succPrimordiaReveal: succGrubOpacity,
    succSpeckGlow: (0.18 + 0.35 * speckBEcho) * config.speck,
    succSpeckVisible: p >= 0.94,
    backlight,
    sweep,
    sweepAmount,
    cold,
    silkEnergy,
    eggOpacity,
    openEnv,
    echoEnv,
    timelapseEnv,
  };
}
