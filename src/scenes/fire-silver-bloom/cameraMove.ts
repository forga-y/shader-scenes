import type { CameraMove, CameraMoveKey, CameraShot } from '../../types/scene';

/**
 * 《火树银花 · 灰烬里的春》的 30 秒闭环分镜（8 镜头，与创作母本八幕一一对齐）。
 *
 * 基准机位（默认预设 `tree-and-sky`）：机位 [0, 2.25, 7.6]，注视点 [0, 2.05, 0]，
 * 基准距离 7.6，FOV 42°。所有关键帧都是相对这个基准的偏移：
 * - `target` 的 y 以 2.05 为原点：−0.68 ≈ 树心 y 1.37，−0.03 ≈ 枝梢旧芽 y 2.02，
 *   +0.55 ≈ 爆点取景中心 y 2.6；
 * - `dolly < 1` 推近、`zoom < 1` 长焦收窄：开场微距用「推近 0.71 + 长焦 0.56」，
 *   在距离 5.4 处把视场收到约 2.3 高 × 3.1 宽，上半树冠的焦皮、裂纹与旧芽同框；
 * - 第 3 幕「炸开·银花」拉全（`dolly 0.95`、`target +0.55`、`zoom 1.0`）：距离 7.2 时
 *   视场约 5.5 高 × 7.4 宽，焦树（0–2.4）与十二簇爆点环（环半径 1.8 + 簇半径 0.75）完整同框；
 * - 第 5 幕「焦枝·银花」高潮（F1013）推近到 `dolly 0.56`（contain 下限 ≈0.61 时由控制器夹住）、
 *   `zoom 0.9`、`target −0.68`：视场约 3.2 高 × 4.3 宽，焦树与枝上十二簇银花占约 76% 高，
 *   左右各留约 12% 空白、顶部留约 14%，地面（y=0）刚好在画面下缘上方；
 * - 第 7 幕「灰入·芽醒」贴到右前枝梢（`target [0.42, 0.05, 0.75]`、`zoom 0.5`），
 *   看裂纹接住灰后透暖、旧芽亮一档。
 *
 * 镜头之间硬切，镜内为起停柔和的样条；镜 1 起幅 = 镜 8 落幅，闭环无跳变。
 *
 * 竖屏（aspect < 1）横向视场更窄：逐关键帧按「本镜头至少需要容纳的半宽」抬高 dolly
 * （上限 1.28，对应 CameraController 的 maxDistance）并补足 zoom，保证十二簇烟花与满树银花
 * 都完整入画；zoom / target 偏移不变。
 */
const BASE_DISTANCE = 7.6;
const BASE_FOV = 42;
/** CameraController：contain 预设的 maxDistance = 基准距离 × 1.28 */
const MAX_DOLLY = 1.28;
/** 竖屏补足横向取景时允许的最大 zoom（FOV 42° × 1.6 = 67°，仍不变形） */
const MAX_ZOOM = 1.6;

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
  /** 本镜头画面里必须容纳的横向半宽（世界单位） */
  minHalfWidth: number;
  ease?: CameraShot['ease'];
  keys: ShotKeySpec[];
}

const SHOTS: ShotSpec[] = [
  {
    // 第1幕 焦枝·余烬：枝梢微距（焦皮 / 裂纹 / 旧芽）→ 沿枝滑 → 退到半身
    id: 'charred-ember',
    from: 0.0,
    to: 0.125,
    minHalfWidth: 1.55,
    keys: [
      { at: 0, dolly: 0.68, orbit: 5, elevation: -5.0, zoom: 0.56, roll: 0.18, target: [0.3, -0.03, 0.15] },
      { at: 0.5, dolly: 0.74, orbit: 0, elevation: 2.0, zoom: 0.68, roll: 0.05, target: [0.12, -0.35, 0.05] },
      { at: 1, dolly: 0.86, orbit: -4, elevation: 3.0, zoom: 0.84, roll: -0.08, target: [0, -0.3, 0] },
    ],
  },
  {
    // 第2幕 引线·升空：退开、上仰，看十二束引线从地面升到 y=4.2
    id: 'fuse-rise',
    from: 0.125,
    to: 0.25,
    minHalfWidth: 2.0,
    keys: [
      { at: 0, dolly: 0.86, orbit: -4, elevation: 3.0, zoom: 0.84, roll: -0.08, target: [0, -0.3, 0] },
      { at: 0.55, dolly: 0.9, orbit: 0, elevation: 0.0, zoom: 0.95, roll: 0.04, target: [0, 0.1, 0] },
      { at: 1, dolly: 0.95, orbit: 4, elevation: -4.0, zoom: 1.0, roll: 0.08, target: [0, 0.55, 0] },
    ],
  },
  {
    // 第3幕 炸开·银花：第一簇炸开，拉全看十二簇齐放（火树成立）
    id: 'burst-silver',
    from: 0.25,
    to: 0.375,
    minHalfWidth: 2.65,
    keys: [
      { at: 0, dolly: 0.95, orbit: 4, elevation: -4.0, zoom: 1.0, roll: 0.08, target: [0, 0.55, 0] },
      { at: 0.5, dolly: 0.96, orbit: 0, elevation: -1.0, zoom: 1.0, roll: 0, target: [0, 0.58, 0] },
      { at: 1, dolly: 0.94, orbit: 8, elevation: 1.5, zoom: 1.0, roll: -0.1, target: [0, 0.5, 0] },
    ],
  },
  {
    // 第4幕 落灰·栖枝：镜头随银灰下落，压向焦枝与沿裂纹初生的花
    id: 'ash-roost',
    from: 0.375,
    to: 0.5,
    minHalfWidth: 1.8,
    keys: [
      { at: 0, dolly: 0.94, orbit: 8, elevation: 1.5, zoom: 1.0, roll: -0.1, target: [0, 0.5, 0] },
      { at: 0.5, dolly: 0.8, orbit: 3, elevation: 2.5, zoom: 0.9, roll: 0.04, target: [0.02, -0.25, 0] },
      { at: 1, dolly: 0.72, orbit: -3, elevation: 3.0, zoom: 0.86, roll: 0.1, target: [0.04, -0.45, 0] },
    ],
  },
  {
    // 第5幕 焦枝·银花（高潮 F1013）：推近焦树，空枝、银花满，伤痕不被盖住
    id: 'silver-bloom',
    from: 0.5,
    to: 0.625,
    minHalfWidth: 1.75,
    keys: [
      { at: 0, dolly: 0.72, orbit: -3, elevation: 3.0, zoom: 0.86, roll: 0.1, target: [0.04, -0.45, 0] },
      { at: 0.4, dolly: 0.56, orbit: 0, elevation: 0.0, zoom: 0.9, roll: 0, target: [0, -0.68, 0] },
      { at: 0.72, dolly: 0.56, orbit: 3.5, elevation: 1.5, zoom: 0.9, roll: -0.07, target: [0, -0.66, 0] },
      { at: 1, dolly: 0.6, orbit: 6, elevation: 2.0, zoom: 0.9, roll: -0.1, target: [0, -0.6, 0] },
    ],
  },
  {
    // 第6幕 花谢·化灰：花冠从外缘谢成灰，镜头缓缓退开看灰贴回树皮
    id: 'wither-ash',
    from: 0.625,
    to: 0.75,
    minHalfWidth: 1.8,
    keys: [
      { at: 0, dolly: 0.6, orbit: 6, elevation: 2.0, zoom: 0.9, roll: -0.1, target: [0, -0.6, 0] },
      { at: 0.5, dolly: 0.72, orbit: 2, elevation: 2.0, zoom: 0.92, roll: 0.04, target: [0.02, -0.45, 0] },
      { at: 1, dolly: 0.82, orbit: -3, elevation: 3.0, zoom: 0.94, roll: 0.1, target: [0.05, -0.3, 0] },
    ],
  },
  {
    // 第7幕 灰入·芽醒（回响峰值 F1463）：贴近右前枝梢旧芽，看裂纹接住灰后亮一档
    id: 'ash-enter-bud',
    from: 0.75,
    to: 0.875,
    minHalfWidth: 0.95,
    keys: [
      { at: 0, dolly: 0.82, orbit: -3, elevation: 3.0, zoom: 0.94, roll: 0.1, target: [0.05, -0.3, 0] },
      { at: 0.5, dolly: 0.6, orbit: 4, elevation: 5.0, zoom: 0.52, roll: -0.06, target: [0.45, 0.02, 0.95] },
      { at: 1, dolly: 0.58, orbit: 8, elevation: 6.0, zoom: 0.5, roll: -0.12, target: [0.45, 0.02, 0.95] },
    ],
  },
  {
    // 第8幕 夜尽·待明：退回开场枝梢微距，逐项归位（F1801 ≡ F0001）
    id: 'night-await',
    from: 0.875,
    to: 1.0,
    minHalfWidth: 1.55,
    keys: [
      { at: 0, dolly: 0.58, orbit: 8, elevation: 6.0, zoom: 0.5, roll: -0.12, target: [0.45, 0.02, 0.95] },
      { at: 0.55, dolly: 0.66, orbit: 1, elevation: 3.0, zoom: 0.6, roll: 0.0, target: [0.18, -0.3, 0.2] },
      { at: 1, dolly: 0.68, orbit: 5, elevation: -5.0, zoom: 0.56, roll: 0.18, target: [0.3, -0.03, 0.15] },
    ],
  },
];

/** 按画幅解析关键帧：竖屏时逐帧保证本镜头横向容纳半宽（先抬 dolly 到上限，再补 zoom） */
function resolveKeys(
  keys: ShotKeySpec[],
  minHalfWidth: number,
  aspect: number,
  tanHalfV: number,
): CameraMoveKey[] {
  return keys.map((key) => {
    let dolly = key.dolly;
    let zoom = key.zoom;
    const needDolly = minHalfWidth / (BASE_DISTANCE * tanHalfV * zoom * Math.max(0.3, aspect));
    if (dolly < needDolly) {
      dolly = Math.min(MAX_DOLLY, needDolly);
      const remaining = needDolly / dolly;
      if (remaining > 1.001) zoom = Math.min(MAX_ZOOM, zoom * remaining);
    }
    return {
      at: key.at,
      dolly,
      orbit: key.orbit,
      elevation: key.elevation,
      zoom,
      roll: key.roll,
      target: [key.target[0], key.target[1], key.target[2]],
    };
  });
}

/** 按画幅构造运镜：横屏保持分镜原样，竖屏逐镜头补足横向取景 */
export function createFireBloomCameraMove(aspect = 4 / 3): CameraMove {
  const tanHalfV = Math.tan((BASE_FOV * Math.PI) / 360);
  return {
    shots: SHOTS.map((shot) => ({
      id: shot.id,
      from: shot.from,
      to: shot.to,
      ease: shot.ease ?? 'linear',
      keys: resolveKeys(shot.keys, shot.minHalfWidth, aspect, tanHalfV),
    })),
    breathe: {
      cycles: 8,
      phase: 0.25,
      dolly: 0.004,
      orbit: 0.25,
      elevation: 0.15,
      roll: 0.05,
    },
  };
}

export const FIRE_BLOOM_CAMERA_MOVE: CameraMove = createFireBloomCameraMove(4 / 3);
