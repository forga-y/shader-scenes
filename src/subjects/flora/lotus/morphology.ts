import type { PetalProfile } from '../../../sources/procedural/botanical/petalProfile';

/**
 * 莲花形态数据（纯数据，不含任何渲染逻辑）。
 *
 * 《淤泥与天光》里这朵莲是**物理主体**：半开未全开的素白淡青、瓣尖微绯莲，三层花瓣，
 * 花托浸在水面，没有花茎与立叶（那些只作为远处剪影存在）。
 *
 * 姿态约定：
 * - 每一轮花瓣给一个 `closedTilt`（花苞近直立）与 `openTilt`（半开基准姿态）；
 *   场景参数 `bloomOpen` 在两者之间插值出「半开」基准，叙事包络 `narrativeOpen`
 *   再叠加 `narrativeBoost` 做 8–12s 的缓缓外张与 24–27s 的回合。
 * - `baseTilt` 是花瓣自身绕横轴的外倾角（0 = 竖直向上，π/2 = 平摊水面）。
 * - `tipRecurve` 正值把瓣尖推向 +Z（外侧）——外轮瓣尖外翻、内轮瓣尖内扣，
 *   这是莲花与「郁金香杯」在剪影上最大的区别。
 *
 * 轮廓参数（`apexTaper` 0.46–0.5、`shoulder` 0.09–0.1）让花瓣从最宽处向瓣尖收成
 * 宽圆的倒卵形（顶端留约一半宽度再接小尖），而不是尖卵形叶片；`bellyPosition` 略靠上，
 * 让最宽处在瓣身中段偏上，符合莲瓣「宽肩、长楔形花爪」的比例。
 */

export interface LotusPetalTierSpec {
  id: string;
  /** 本轮花瓣数 */
  count: number;
  /** 花瓣基部离花轴的径向距离 */
  radius: number;
  /** 花瓣基部高度 */
  baseY: number;
  /** 本轮曲面参数（含基础相位；width / length / phase 会在装配时加个体扰动） */
  profile: PetalProfile;
  /** 花苞姿态外倾角（弧度） */
  closedTilt: number;
  /** 半开基准姿态外倾角（弧度） */
  openTilt: number;
  /** 叙事盛放段额外外张角（弧度） */
  narrativeBoost: number;
  /** 覆瓦状卷叠：每片向同一侧微倾 */
  imbricateRoll: number;
  /** 相邻花瓣径向错位，避免共面穿插 */
  shingle: number;
  /** 薄壳厚度（世界单位）：0 为单层曲面；>0 生成带边条的封闭薄壳，近景有瓣缘厚度 */
  thickness: number;
}

/** 三层莲瓣：外轮舒展外翻、中轮半拢、内轮抱心内扣 */
export const LOTUS_TIERS: LotusPetalTierSpec[] = [
  {
    id: 'outer',
    count: 12,
    radius: 0.2,
    baseY: 0.02,
    closedTilt: 0.34,
    openTilt: 1.12,
    narrativeBoost: 0.15,
    imbricateRoll: 0.1,
    shingle: 0.012,
    thickness: 0.003,
    profile: {
      width: 0.96,
      length: 1.38,
      clawWidth: 0.2,
      bellyPosition: 0.58,
      bellySharpness: 0.58,
      apexTaper: 0.5,
      shoulder: 0.1,
      shoulderPower: 2.0,
      notchCount: 0,
      notchDepth: 0,
      marginWave: 0.024,
      marginWaveFreq: 1.1,
      asymmetry: 0.045,
      cupDepth: 0.22,
      cupBias: 0.34,
      edgeCurl: 0.18,
      tipRecurve: 0.07,
      ruffleAmp: 0.026,
      ruffleFreq: 1.4,
      twist: 0.03,
      phase: 0,
    },
  },
  {
    id: 'middle',
    count: 10,
    radius: 0.17,
    baseY: 0.06,
    closedTilt: 0.22,
    openTilt: 0.88,
    narrativeBoost: 0.1,
    imbricateRoll: 0.09,
    shingle: -0.01,
    thickness: 0.0025,
    profile: {
      width: 0.84,
      length: 1.22,
      clawWidth: 0.2,
      bellyPosition: 0.58,
      bellySharpness: 0.6,
      apexTaper: 0.48,
      shoulder: 0.095,
      shoulderPower: 2.0,
      notchCount: 0,
      notchDepth: 0,
      marginWave: 0.022,
      marginWaveFreq: 1.05,
      asymmetry: 0.04,
      cupDepth: 0.21,
      cupBias: 0.36,
      edgeCurl: 0.19,
      tipRecurve: 0.035,
      ruffleAmp: 0.022,
      ruffleFreq: 1.35,
      twist: 0.03,
      phase: 1.7,
    },
  },
  {
    id: 'inner',
    count: 8,
    radius: 0.13,
    baseY: 0.12,
    closedTilt: 0.1,
    openTilt: 0.56,
    narrativeBoost: 0.06,
    imbricateRoll: 0.07,
    shingle: 0.008,
    thickness: 0.002,
    profile: {
      width: 0.68,
      length: 0.98,
      clawWidth: 0.22,
      bellyPosition: 0.58,
      bellySharpness: 0.62,
      apexTaper: 0.46,
      shoulder: 0.09,
      shoulderPower: 2.0,
      notchCount: 0,
      notchDepth: 0,
      marginWave: 0.02,
      marginWaveFreq: 1.0,
      asymmetry: 0.035,
      cupDepth: 0.2,
      cupBias: 0.38,
      edgeCurl: 0.21,
      tipRecurve: -0.02,
      ruffleAmp: 0.02,
      ruffleFreq: 1.3,
      twist: 0.025,
      phase: 3.4,
    },
  },
];

/** 花托（莲蓬）车削轮廓：[半径, 高度]；底部细收成颈，整段埋进荷梗顶端的粗口里 */
export const LOTUS_RECEPTACLE_PROFILE: [number, number][] = [
  [0.048, -0.2],
  [0.052, -0.12],
  [0.06, -0.04],
  [0.082, 0.03],
  [0.108, 0.1],
  [0.142, 0.18],
  [0.175, 0.26],
  [0.19, 0.32],
  [0.185, 0.352],
  [0.165, 0.372],
  [0.105, 0.384],
  [0.0, 0.39],
];

/** 莲蓬顶面：种子孔环（半径、方位角、尺寸） */
export const LOTUS_SEED_HOLES: { radius: number; angle: number; size: number }[] = [
  { radius: 0.042, angle: 0.0, size: 0.024 },
  { radius: 0.042, angle: 1.05, size: 0.022 },
  { radius: 0.042, angle: 2.1, size: 0.024 },
  { radius: 0.042, angle: 3.14, size: 0.022 },
  { radius: 0.042, angle: 4.19, size: 0.023 },
  { radius: 0.042, angle: 5.24, size: 0.022 },
  { radius: 0.105, angle: 0.52, size: 0.021 },
  { radius: 0.105, angle: 1.57, size: 0.022 },
  { radius: 0.105, angle: 2.62, size: 0.02 },
  { radius: 0.105, angle: 3.67, size: 0.022 },
  { radius: 0.105, angle: 4.71, size: 0.021 },
  { radius: 0.105, angle: 5.76, size: 0.021 },
  { radius: 0.0, angle: 0.0, size: 0.02 },
];

/** 雄蕊环：围绕花托基部的细丝与花药（数量多、细、短，才像莲的雄蕊群而不是一圈蜡烛） */
export const LOTUS_STAMENS = {
  count: 72,
  innerRadius: 0.2,
  outerRadius: 0.3,
  baseY: 0.23,
  heightMin: 0.1,
  heightMax: 0.2,
  leanMin: 0.12,
  leanMax: 0.4,
};

/**
 * 两滴会凝出并坠落的露珠：分别落在右前与左前外轮花瓣的瓣尖。
 * 外轮 12 片从方位角 0（正前）起每 30° 一片：1 = 右前、10 = 左前，
 * 两颗露珠都在镜头可见的一侧。
 */
export const LOTUS_DEW_SITES = {
  /** 右侧露珠（12–16s 坠落 → 偏心微澜 A） */
  right: { tier: 0, petal: 1 },
  /** 左侧露珠（20–24s 坠落 → 偏心微澜 B） */
  left: { tier: 0, petal: 10 },
} as const;

/** 取景框（半开莲冠 + 水面留白） */
export const LOTUS_FRAME = {
  target: [0, 0.46, 0] as [number, number, number],
  halfWidth: 1.55,
  halfHeight: 0.85,
  padding: 1.35,
};

/** 花体在世界中的落点：水面 y = 0 */
export const LOTUS_WATER_Y = 0;

/**
 * 花头抬离水面的高度（世界单位）：由一段出水荷梗（花梗）把花托托起。
 * 荷花是挺水植物，没有梗、花托直接坐在水面上在低机位会读成「浮水的碗 / 睡莲」；
 * 抬 0.42 后梗在水面上露出约 0.3–0.36，花脚弯月面收到梗与水的交界处。
 */
export const LOTUS_HEAD_LIFT = 0.42;
