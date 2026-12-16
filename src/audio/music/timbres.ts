/**
 * 配乐音色表：同一套谱面引擎用不同的「乐器组合」演奏，让每首曲子在音色层面
 * 也能被区分开，而不是同一套合成器换个调。
 *
 * 设计约束（v28–v29 重构，针对「听着有杂音 / 不舒服 / 安静不下来」）：
 * - **彻底移除噪声源**：不再有任何噪声缓冲（白噪 / 粉噪都没有）。空气感由 `air` 声部
 *   以极低电平的正弦光晕承担（见 `playHalo`），从根源上消灭「嘶嘶 / 呼呼」底噪。
 * - 混响脉冲由「低通随时间收窄」的噪声生成：高频比低频衰减快得多（damping 0.82–0.92），
 *   卷积尾音是短而暖的厅堂，而不是 4 秒长的高频嘶声。
 * - pad 用三角波 / 正弦为底，只允许 `strings` 叠一层低增益锯齿；两级低通串联，截止压得更低，
 *   避免锯齿谐波堆叠成嗡嗡声与声部拍频。
 * - 钟琴的 FM 调制比只用整数/简单分数比（1.5–4×）且调制指数更低、衰减更短，去掉金属敲击感；
 *   母带低通压到 8.5kHz 削掉高频毛刺。
 * - 拨弦 / 钟琴的衰减与延迟反馈整体收短，让每个音之间留出安静的空隙。
 */

export type MusicTimbreId =
  | 'harp'
  | 'glass'
  | 'musicbox'
  | 'pulse'
  | 'rain'
  | 'fountain'
  | 'choir'
  | 'strings';

export interface PadTimbre {
  wave: OscillatorType;
  altWave: OscillatorType;
  /** 两把振荡器各自的微失谐（cent），越小越干净 */
  detune: number;
  /** 能量 0 时的低通截止（Hz） */
  cutoffBase: number;
  /** 能量 1 时低通额外打开的量（Hz） */
  cutoffRange: number;
  q: number;
  /** 整体电平系数 */
  gain: number;
  /** 起音时长系数（1 = 和弦时长的 32%） */
  attackScale: number;
  /** 同时发声的和弦声部数（2–4） */
  voices: number;
}

export interface PluckTimbre {
  wave: OscillatorType;
  /** 泛音相对基频的倍率 */
  harmonicRatio: number;
  harmonicGain: number;
  /** 衰减时长（秒） */
  decay: number;
  /** 低通包络起始截止（Hz） */
  openHz: number;
  /** 随亮度参数额外打开的截止（Hz） */
  brightnessHz: number;
  q: number;
}

export interface BellTimbre {
  /** FM 调制比（整数或简单分数比，避免不协和边带） */
  ratio: number;
  /** FM 调制指数 */
  index: number;
  /** 调制指数归零时长（秒） */
  indexDecay: number;
  decay: number;
  partialRatio: number;
  partialGain: number;
  level: number;
}

export interface BassTimbre {
  wave: OscillatorType;
  subWave: OscillatorType;
  subGain: number;
  cutoffMax: number;
}

export interface PulseTimbre {
  freq: number;
  /** 下滑终点相对起始频率的比例 */
  drop: number;
  decay: number;
}

export interface TimbreSpec {
  pad: PadTimbre;
  pluck: PluckTimbre;
  bell: BellTimbre;
  bass: BassTimbre;
  pulse: PulseTimbre;
  delay: { send: number; feedback: number; tone: number };
  reverb: { return: number; damping: number };
}

const TIMBRES: Record<MusicTimbreId, TimbreSpec> = {
  /** 夜曲竖琴：暖三角铺底 + 竖琴拨弦 + 钢片琴钟音 */
  harp: {
    pad: { wave: 'triangle', altWave: 'sine', detune: 4, cutoffBase: 240, cutoffRange: 300, q: 0.6, gain: 0.68, attackScale: 1.1, voices: 3 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.16, decay: 0.8, openHz: 1200, brightnessHz: 1700, q: 0.8 },
    bell: { ratio: 2, index: 0.42, indexDecay: 0.2, decay: 1.8, partialRatio: 2, partialGain: 0.12, level: 0.72 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.22, cutoffMax: 320 },
    pulse: { freq: 58, drop: 0.68, decay: 0.38 },
    delay: { send: 0.16, feedback: 0.12, tone: 1800 },
    reverb: { return: 0.22, damping: 0.86 },
  },

  /** 玻璃：正弦铺底 + 三倍泛音拨弦 + 高调制比钟音 */
  glass: {
    pad: { wave: 'sine', altWave: 'triangle', detune: 3, cutoffBase: 300, cutoffRange: 360, q: 0.5, gain: 0.6, attackScale: 1.25, voices: 3 },
    pluck: { wave: 'sine', harmonicRatio: 3, harmonicGain: 0.12, decay: 0.9, openHz: 1400, brightnessHz: 2000, q: 1.0 },
    bell: { ratio: 3, index: 0.36, indexDecay: 0.16, decay: 2.2, partialRatio: 2, partialGain: 0.08, level: 0.68 },
    bass: { wave: 'sine', subWave: 'sine', subGain: 0.14, cutoffMax: 300 },
    pulse: { freq: 60, drop: 0.7, decay: 0.35 },
    delay: { send: 0.18, feedback: 0.12, tone: 1900 },
    reverb: { return: 0.24, damping: 0.82 },
  },

  /** 八音盒：干净的三声部暖垫 + 短促拨弦 + 4 倍频金属簧片 */
  musicbox: {
    pad: { wave: 'triangle', altWave: 'triangle', detune: 2, cutoffBase: 220, cutoffRange: 240, q: 0.6, gain: 0.58, attackScale: 1.0, voices: 3 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.14, decay: 0.5, openHz: 1100, brightnessHz: 1400, q: 0.8 },
    bell: { ratio: 4, index: 0.28, indexDecay: 0.1, decay: 1.3, partialRatio: 3, partialGain: 0.1, level: 0.78 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.2, cutoffMax: 320 },
    pulse: { freq: 58, drop: 0.68, decay: 0.38 },
    delay: { send: 0.14, feedback: 0.1, tone: 1700 },
    reverb: { return: 0.2, damping: 0.88 },
  },

  /** 心跳低鸣：暗色低通锯齿垫 + 厚重低音 + 低频脉冲 */
  pulse: {
    pad: { wave: 'sawtooth', altWave: 'triangle', detune: 4, cutoffBase: 170, cutoffRange: 200, q: 0.7, gain: 0.54, attackScale: 1.15, voices: 3 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.1, decay: 0.5, openHz: 800, brightnessHz: 1000, q: 0.8 },
    bell: { ratio: 1.5, index: 0.18, indexDecay: 0.18, decay: 1.8, partialRatio: 2, partialGain: 0.06, level: 0.5 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.34, cutoffMax: 280 },
    pulse: { freq: 56, drop: 0.66, decay: 0.42 },
    delay: { send: 0.12, feedback: 0.1, tone: 1300 },
    reverb: { return: 0.18, damping: 0.9 },
  },

  /** 梅雨：无噪声的柔和铺底 + 清透拨弦（雨意由稀疏拨弦表达，不再用噪声幕） */
  rain: {
    pad: { wave: 'sine', altWave: 'triangle', detune: 3, cutoffBase: 260, cutoffRange: 320, q: 0.5, gain: 0.62, attackScale: 1.2, voices: 3 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.16, decay: 0.7, openHz: 1300, brightnessHz: 1900, q: 0.8 },
    bell: { ratio: 2, index: 0.4, indexDecay: 0.18, decay: 1.8, partialRatio: 2, partialGain: 0.1, level: 0.68 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.18, cutoffMax: 320 },
    pulse: { freq: 58, drop: 0.68, decay: 0.38 },
    delay: { send: 0.16, feedback: 0.12, tone: 1800 },
    reverb: { return: 0.22, damping: 0.88 },
  },

  /** 涌泉：明亮三角拨弦 + 木琴式短钟音 + 轻快低音 */
  fountain: {
    pad: { wave: 'triangle', altWave: 'sine', detune: 3, cutoffBase: 280, cutoffRange: 340, q: 0.55, gain: 0.58, attackScale: 0.9, voices: 3 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.2, decay: 0.55, openHz: 1500, brightnessHz: 2200, q: 0.9 },
    bell: { ratio: 2, index: 0.24, indexDecay: 0.1, decay: 0.9, partialRatio: 4, partialGain: 0.08, level: 0.62 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.24, cutoffMax: 340 },
    pulse: { freq: 60, drop: 0.7, decay: 0.32 },
    delay: { send: 0.16, feedback: 0.12, tone: 1900 },
    reverb: { return: 0.2, damping: 0.86 },
  },

  /** 晚祷合唱：长起音正弦垫 + 克制的钟音 */
  choir: {
    pad: { wave: 'sine', altWave: 'triangle', detune: 5, cutoffBase: 230, cutoffRange: 340, q: 0.4, gain: 0.74, attackScale: 1.5, voices: 4 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.12, decay: 0.9, openHz: 1100, brightnessHz: 1400, q: 0.7 },
    bell: { ratio: 2, index: 0.34, indexDecay: 0.22, decay: 2.0, partialRatio: 2, partialGain: 0.08, level: 0.6 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.18, cutoffMax: 300 },
    pulse: { freq: 56, drop: 0.68, decay: 0.4 },
    delay: { send: 0.14, feedback: 0.1, tone: 1600 },
    reverb: { return: 0.26, damping: 0.84 },
  },

  /** 弦乐：三角 + 低增益锯齿的弦垫，慢起慢落 */
  strings: {
    pad: { wave: 'triangle', altWave: 'sawtooth', detune: 4, cutoffBase: 230, cutoffRange: 300, q: 0.5, gain: 0.66, attackScale: 1.35, voices: 4 },
    pluck: { wave: 'triangle', harmonicRatio: 2, harmonicGain: 0.14, decay: 0.8, openHz: 1200, brightnessHz: 1600, q: 0.8 },
    bell: { ratio: 2, index: 0.38, indexDecay: 0.2, decay: 1.9, partialRatio: 2, partialGain: 0.1, level: 0.62 },
    bass: { wave: 'sine', subWave: 'triangle', subGain: 0.22, cutoffMax: 330 },
    pulse: { freq: 58, drop: 0.68, decay: 0.38 },
    delay: { send: 0.15, feedback: 0.1, tone: 1700 },
    reverb: { return: 0.22, damping: 0.88 },
  },
};

export function getTimbre(id: MusicTimbreId | undefined): TimbreSpec {
  return TIMBRES[id ?? 'harp'] ?? TIMBRES.harp;
}
