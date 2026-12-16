/**
 * 配乐谱面：一件作品的「背景音乐」由一份纯数据谱面描述。
 *
 * 与旧的「环境声 Profile」的区别：Profile 只描述一组持续音高（根音/五度/八度），
 * 所有作品听起来都是同一段长音。谱面描述的是**音乐**——调式、和弦进行、
 * 速度、琶音型、旋律动机、段落编排与音色配比，由 `ProceduralMusic` 实时演奏。
 *
 * 约定：
 * - 所有音高用 MIDI 音符号（60 = C4），频率由引擎换算；
 * - `scale` 是相对主音的半音偏移数组（如自然小调 [0,2,3,5,7,8,10]）；
 * - 和弦的 `degree` 是音阶级数（0 = 主音），超过音阶长度自动升八度；
 * - 编排 `sections` 按时间轴进度 [0,1] 分段，`energy` 驱动琶音密度、
 *   钟琴概率、力度与滤波开合——画面进入高潮，音乐同步进入高潮。
 */

import type { MusicTimbreId } from './timbres';

export type ChordQuality =
  | 'open5'
  | 'sus2'
  | 'sus4'
  | 'min'
  | 'maj'
  | 'min7'
  | 'maj7'
  | 'add9'
  | 'min9';

export interface ChordSpec {
  /** 和弦根音在音阶中的级数（0 = 主音） */
  degree: number;
  quality: ChordQuality;
  /** 持续拍数；省略时占满一小节 */
  beats?: number;
}

export type MusicLayerName = 'pad' | 'bass' | 'arp' | 'bell' | 'air' | 'pulse';

export interface ArrangementSection {
  /** 时间轴归一化进度区间 [start, end) */
  range: [number, number];
  /** 0..1 能量：琶音密度、钟琴概率、力度、滤波开合 */
  energy: number;
}

export interface MusicScore {
  id: string;
  /** 曲名（显示在界面与文档中） */
  title: string;
  /** 调式 · 速度说明 */
  subtitle: string;
  bpm: number;
  beatsPerBar: number;
  /** 主音 MIDI 音符号 */
  rootMidi: number;
  /** 相对主音的音阶半音偏移 */
  scale: number[];
  progression: ChordSpec[];
  /** 段落编排；省略时用四幕默认编排 */
  sections?: ArrangementSection[];
  /** 各层配比 0..1；省略的层不演奏 */
  layers: Partial<Record<MusicLayerName, number>>;
  /** 混响空间（秒） */
  space: number;
  seed: number;
  /** 音色组合（乐器配置）；省略时按 harp 处理 */
  timbre?: MusicTimbreId;
  /** 琶音型：每个步进取和弦音数组的索引（循环） */
  arpPattern?: number[];
  /** 旋律动机：音阶级数序列（循环，带八度回绕） */
  melody?: number[];
}

/** 画面事件触发的配乐音效：露珠坠落、花瓣离枝、清音 */
export type MusicCueKind = 'dew' | 'petal' | 'chime';

/** 时间轴 → 配乐的同步状态；进度驱动段落编排，播放态驱动暂停淡出 */
export interface MusicTransportState {
  /** 时间轴归一化进度 0..1 */
  progress: number;
  isPlaying: boolean;
  /** 时间轴总时长（秒），用于把节拍网格对齐到整小节 */
  duration: number;
}

/** 供界面显示的曲目信息 */
export interface MusicTrackInfo {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
}

export const DEFAULT_ARRANGEMENT: ArrangementSection[] = [
  { range: [0.0, 0.22], energy: 0.36 },
  { range: [0.22, 0.6], energy: 0.62 },
  { range: [0.6, 0.86], energy: 0.94 },
  { range: [0.86, 1.0], energy: 0.46 },
];
