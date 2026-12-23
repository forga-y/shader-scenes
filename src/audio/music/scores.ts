import type { SceneCategory } from '../../types/scene';
import { DEFAULT_ARRANGEMENT, type MusicScore } from './types';

/**
 * 各作品的配乐播放列表。
 *
 * 每一件作品都有一组（2 首）气质不同、但都与画面情绪相容的曲目，
 * 默认播放第一首，用户可在设置抽屉或视口顶栏曲目 chip 切换：
 * - 同一场景的两首曲子使用不同的调式、速度、拍号、和声进行、旋律动机与音色组合；
 * - 不同场景之间也不共用旋律动机与配器，避免「同一首曲子换个调」的听感。
 *
 * 音色组合见 `timbres.ts`：harp / glass / musicbox / pulse / rain / fountain / choir / strings。
 */

/** 牡丹五幕与谱面段落严格对齐（32s，60 BPM 4/4 或 90 BPM 3/4 下每幕都落在小节线上） */
const PEONY_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.3 },
  { range: [0.125, 0.375], energy: 0.52 },
  { range: [0.375, 0.625], energy: 0.76 },
  { range: [0.625, 0.875], energy: 0.98 },
  { range: [0.875, 1.0], energy: 0.42 },
];

/**
 * 记忆之树八镜头与谱面段落严格对齐（30s）：
 * - 64 BPM 4/4：每小节 3.75s = 一个镜头，8 小节 = 30s；
 * - 96 BPM 3/4：每小节 1.875s，两小节 = 一个镜头，16 小节 = 30s。
 * 能量曲线：静水定场最轻 → 火种/上行逐步累积 → 冠层共鸣与英雄帧到顶 → 俯视归位回落。
 */
const TREE_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.24 },
  { range: [0.125, 0.25], energy: 0.44 },
  { range: [0.25, 0.375], energy: 0.58 },
  { range: [0.375, 0.5], energy: 0.66 },
  { range: [0.5, 0.625], energy: 0.78 },
  { range: [0.625, 0.75], energy: 0.9 },
  { range: [0.75, 0.875], energy: 1.0 },
  { range: [0.875, 1.0], energy: 0.5 },
];

/**
 * 《淤泥与天光》八段 30 秒闭环的段落能量（与画面八幕严格对齐）：
 * 墨寂最轻 → 破晓/初张累积 → 露坠与悬停最饱满 → 雾涌略强 → 退潮回落 → 归寂回到开场水平。
 */
const SKYLIGHT_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.1333], energy: 0.2 },
  { range: [0.1333, 0.2667], energy: 0.38 },
  { range: [0.2667, 0.4], energy: 0.58 },
  { range: [0.4, 0.5333], energy: 0.74 },
  { range: [0.5333, 0.6667], energy: 0.78 },
  { range: [0.6667, 0.8], energy: 0.84 },
  { range: [0.8, 0.9], energy: 0.46 },
  { range: [0.9, 1.0], energy: 0.2 },
];

/**
 * 《星屑琉璃瓶 · 倒出一片星海》八幕 30 秒闭环的段落能量（与画面八幕严格对齐）：
 * 瓶中微澜最轻 → 蓄光累积 → 涌出与旋开逐步推高 → 空瓶星海（高潮）到顶 → 归潮回落 → 回响 → 归静。
 */
const FOUNTAIN_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.1167], energy: 0.22 },
  { range: [0.1167, 0.2333], energy: 0.42 },
  { range: [0.2333, 0.3833], energy: 0.66 },
  { range: [0.3833, 0.5333], energy: 0.8 },
  { range: [0.5333, 0.6833], energy: 1.0 },
  { range: [0.6833, 0.8167], energy: 0.78 },
  { range: [0.8167, 0.9167], energy: 0.6 },
  { range: [0.9167, 1.0], energy: 0.26 },
];

/**
 * 《霜蝶 · 翅上的星图》八幕 30 秒闭环的段落能量（与画面八幕严格对齐）：
 * 霜翅最轻 → 靠近灯 → 霜融星生 → 展图推高 → 空翅星满到顶 → 循路回落 → 收星回暖 → 霜复。
 */
const BUTTERFLY_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.18 },
  { range: [0.125, 0.25], energy: 0.34 },
  { range: [0.25, 0.375], energy: 0.56 },
  { range: [0.375, 0.5], energy: 0.78 },
  { range: [0.5, 0.625], energy: 1.0 },
  { range: [0.625, 0.75], energy: 0.76 },
  { range: [0.75, 0.875], energy: 0.52 },
  { range: [0.875, 1.0], energy: 0.2 },
];

/**
 * 《火树银花 · 灰烬里的春》八幕 30 秒闭环的段落能量（与画面八幕严格对齐）：
 * 焦枝余烬最静 → 引线升空蓄力 → 炸开推高 → 落灰回落 → 空枝银花到顶 →
 * 花谢渐弱 → 灰入芽醒回响 → 夜尽归静。
 */
const FIRE_BLOOM_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.2 },
  { range: [0.125, 0.25], energy: 0.42 },
  { range: [0.25, 0.375], energy: 0.86 },
  { range: [0.375, 0.5], energy: 0.62 },
  { range: [0.5, 0.625], energy: 1.0 },
  { range: [0.625, 0.75], energy: 0.58 },
  { range: [0.75, 0.875], energy: 0.72 },
  { range: [0.875, 1.0], energy: 0.22 },
];

/**
 * 《风过枫林》八幕 30 秒闭环的段落能量（与画面八幕严格对齐）：
 * 静林最轻 → 风起蓄力 → 离枝拨弦 → 漫天推高 → 掠光读回红色到顶 →
 * 归根回落 → 余响略亮 → 归静。
 */
const WIND_MAPLE_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.22 },
  { range: [0.125, 0.25], energy: 0.44 },
  { range: [0.25, 0.375], energy: 0.68 },
  { range: [0.375, 0.5], energy: 0.82 },
  { range: [0.5, 0.625], energy: 1.0 },
  { range: [0.625, 0.75], energy: 0.58 },
  { range: [0.75, 0.875], energy: 0.66 },
  { range: [0.875, 1.0], energy: 0.24 },
];

/**
 * 《云隙》八幕 30 秒闭环的段落能量（与母本 §5 八幕严格对齐，不等长）：
 * 寂静最轻 → 风来信蓄力 → 天幕低垂累积 → 云隙初现打开 → 光经过大地推高 →
 * 海的回应（高潮）到顶 → 光的离去回落 → 风仍记得归静。
 */
const CLOUD_RIFT_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.1333], energy: 0.2 },
  { range: [0.1333, 0.2333], energy: 0.42 },
  { range: [0.2333, 0.3333], energy: 0.56 },
  { range: [0.3333, 0.4667], energy: 0.72 },
  { range: [0.4667, 0.6], energy: 0.88 },
  { range: [0.6, 0.7333], energy: 1.0 },
  { range: [0.7333, 0.8667], energy: 0.6 },
  { range: [0.8667, 1.0], energy: 0.24 },
];

/**
 * 《霜脉》七幕 180 秒单次叙事的段落能量（与母本 §5 七幕严格对齐，不等长）：
 * 静默最轻 → 诞生抬头 → 枝晶生长第一次高潮 → 蔓延铺开 → 冰境（高潮）到顶 →
 * 破晓转暖回落 → 凝定收在持续音。
 */
const FROSTBORN_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.1333], energy: 0.18 },
  { range: [0.1333, 0.2667], energy: 0.34 },
  { range: [0.2667, 0.45], energy: 0.66 },
  { range: [0.45, 0.65], energy: 0.78 },
  { range: [0.65, 0.8167], energy: 0.94 },
  { range: [0.8167, 0.9333], energy: 0.68 },
  { range: [0.9333, 1.0], energy: 0.38 },
];

/**
 * 《化蛹》八幕 30 秒闭环的段落能量（与母本 §5 八幕等分对齐）：
 * 悬蛹静 → 起溶蓄力 → 化尽只余一粒 → 成脉归位推高 → 空壳有翅（高潮）→
 * 裂壳羽化到顶 → 晾翅试飞回落 → 新蛹归静。
 */
const CHRYSALIS_SECTIONS: MusicScore['sections'] = [
  { range: [0.0, 0.125], energy: 0.18 },
  { range: [0.125, 0.25], energy: 0.4 },
  { range: [0.25, 0.375], energy: 0.5 },
  { range: [0.375, 0.5], energy: 0.66 },
  { range: [0.5, 0.625], energy: 0.9 },
  { range: [0.625, 0.75], energy: 0.96 },
  { range: [0.75, 0.875], energy: 0.8 },
  { range: [0.875, 1.0], energy: 0.34 },
];

const SCENE_PLAYLISTS: Record<string, MusicScore[]> = {
  'peony-glow': [
    {
      id: 'peony-glow',
      title: '夜露 · D 小调夜曲',
      subtitle: 'D minor · 60 BPM',
      bpm: 60,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // i9 – VImaj7 – iv7 – Vsus4：小调夜曲的经典循环，悬而未决
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: PEONY_SECTIONS,
      layers: { pad: 0.86, bass: 0.72, arp: 0.58, bell: 0.64, air: 0.26 },
      // 竖琴式的上行—回落分解和弦
      arpPattern: [0, 2, 1, 3, 2, 4, 1, 3, 0, 2, 3, 4, 2, 1, 3, 2],
      // D 小调：A C Bb A · Bb G F D · A Bb C E · C Bb A F
      melody: [4, 7, 6, 4, 5, 3, 2, 0, 4, 5, 7, 9, 7, 6, 4, 2],
      space: 2.7,
      seed: 20260412,
      timbre: 'harp',
    },
    {
      id: 'peony-glow-dawn',
      title: '朝露 · F 大调圆舞曲',
      subtitle: 'F major waltz · 90 BPM',
      bpm: 90,
      beatsPerBar: 3,
      rootMidi: 53,
      scale: [0, 2, 4, 5, 7, 9, 11],
      // I – vi – IV – V：三拍子圆舞曲，明亮而克制
      progression: [
        { degree: 0, quality: 'maj7', beats: 3 },
        { degree: 5, quality: 'min7', beats: 3 },
        { degree: 3, quality: 'maj7', beats: 3 },
        { degree: 4, quality: 'sus4', beats: 3 },
      ],
      sections: PEONY_SECTIONS,
      layers: { pad: 0.72, bass: 0.6, arp: 0.78, bell: 0.46, air: 0.2 },
      arpPattern: [0, 1, 2, 3, 2, 1, 0, 2, 1, 3, 2, 1],
      melody: [4, 6, 7, 9, 7, 6, 5, 4, 2, 4, 5, 7, 6, 4, 2, 0],
      space: 2.4,
      seed: 20260413,
      timbre: 'strings',
    },
  ],

  'silk-wave': [
    {
      id: 'silk-wave',
      title: '流光 · E 小调绸带',
      subtitle: 'E minor · 72 BPM',
      bpm: 72,
      beatsPerBar: 4,
      rootMidi: 52,
      scale: [0, 2, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 2, quality: 'add9', beats: 4 },
        { degree: 6, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.82, bass: 0.68, arp: 0.86, bell: 0.3, air: 0.22 },
      arpPattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 4, 3, 2, 1, 2],
      melody: [2, 4, 5, 7, 5, 4, 2, 0, 2, 4, 7, 9, 7, 5, 4, 2],
      space: 2.4,
      seed: 20260202,
      timbre: 'glass',
    },
    {
      id: 'silk-wave-ripple',
      title: '涟漪 · D 大调',
      subtitle: 'D major · 84 BPM',
      bpm: 84,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'add9', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.7, bass: 0.62, arp: 0.92, bell: 0.35, air: 0.2 },
      arpPattern: [0, 2, 4, 3, 1, 2, 4, 2, 0, 3, 2, 4, 1, 3, 2, 1],
      melody: [7, 9, 11, 9, 7, 6, 4, 6, 7, 9, 7, 6, 4, 2, 4, 2],
      space: 2.1,
      seed: 20260203,
      timbre: 'fountain',
    },
  ],

  'mud-and-skylight': [
    {
      id: 'mud-and-skylight',
      title: '墨泽 · D 多利亚',
      subtitle: 'D Dorian · 64 BPM',
      bpm: 64,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 9, 10],
      // i9 – IVmaj7 – bVIIm7 – Vsus4：多利亚的 IV 大七给暗色一点克制的亮
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 6, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: SKYLIGHT_SECTIONS,
      layers: { pad: 0.96, bass: 0.52, arp: 0.22, bell: 0.46, air: 0.3 },
      // 稀疏的上行—回落：留白比音符多
      arpPattern: [0, 2, 1, 4, 2, 3, 1, 2, 0, 2, 3, 1, 4, 2, 1, 3],
      // D 多利亚：A F E D · G F E C · A B C E · D C A G
      melody: [4, 7, 6, 4, 5, 3, 2, 1, 4, 6, 7, 9, 7, 6, 4, 2],
      space: 3.2,
      seed: 20260621,
      timbre: 'choir',
    },
    {
      id: 'mud-and-skylight-dew',
      title: '露坠 · E 小调三拍',
      subtitle: 'E minor waltz · 60 BPM',
      bpm: 60,
      beatsPerBar: 3,
      rootMidi: 52,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // i – VI – iv – v：三拍子的水波，像两次露珠落水后的余澜
      progression: [
        { degree: 0, quality: 'min7', beats: 3 },
        { degree: 5, quality: 'maj7', beats: 3 },
        { degree: 3, quality: 'min7', beats: 3 },
        { degree: 4, quality: 'min7', beats: 3 },
      ],
      sections: SKYLIGHT_SECTIONS,
      layers: { pad: 0.86, bass: 0.46, arp: 0.42, bell: 0.56, air: 0.22 },
      arpPattern: [0, 2, 1, 3, 2, 1, 0, 2, 3, 1, 2, 0],
      melody: [4, 5, 7, 6, 4, 3, 2, 0, 4, 7, 6, 4, 5, 3, 2, 4],
      space: 3.0,
      seed: 20260622,
      timbre: 'harp',
    },
  ],

  'tiger-awakening': [
    {
      id: 'tiger-awakening',
      title: '醒 · D 多利亚心跳',
      subtitle: 'D Dorian · 84 BPM',
      bpm: 84,
      beatsPerBar: 4,
      rootMidi: 38,
      scale: [0, 2, 3, 5, 7, 9, 10],
      progression: [
        { degree: 0, quality: 'open5', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 6, quality: 'maj', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.82, bass: 0.95, pulse: 0.9, arp: 0.2, bell: 0.26, air: 0.16 },
      arpPattern: [0, 0, 2, 0, 1, 0, 2, 0],
      melody: [0, 2, 4, 3, 2, 0, 4, 2],
      space: 2.1,
      seed: 20260404,
      timbre: 'pulse',
    },
    {
      id: 'tiger-awakening-ridge',
      title: '山脊 · A 弗里几亚',
      subtitle: 'A Phrygian · 72 BPM',
      bpm: 72,
      beatsPerBar: 4,
      rootMidi: 45,
      scale: [0, 1, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'open5', beats: 4 },
        { degree: 1, quality: 'maj', beats: 4 },
        { degree: 0, quality: 'min7', beats: 4 },
        { degree: 6, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.92, bass: 0.95, pulse: 0.68, arp: 0.14, bell: 0.16, air: 0.18 },
      arpPattern: [0, 1, 2, 1],
      melody: [0, 1, 3, 1, 0, 4, 3, 1],
      space: 2.5,
      seed: 20260405,
      timbre: 'strings',
    },
  ],

  'vesper-bloom': [
    {
      id: 'vesper-bloom',
      title: '暮放 · F 大调晚祷',
      subtitle: 'F major · 64 BPM',
      bpm: 64,
      beatsPerBar: 4,
      rootMidi: 53,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'add9', beats: 4 },
      ],
      layers: { pad: 1.0, bass: 0.68, arp: 0.5, bell: 0.6, air: 0.22 },
      arpPattern: [0, 1, 2, 4, 3, 2, 1, 3, 0, 2, 3, 4, 2, 3, 1, 2],
      melody: [5, 7, 9, 11, 9, 7, 6, 5, 4, 6, 7, 9, 7, 6, 4, 2],
      space: 2.7,
      seed: 20260505,
      timbre: 'choir',
    },
    {
      id: 'vesper-bloom-bell',
      title: '晚钟 · D 小调',
      subtitle: 'D minor · 58 BPM',
      bpm: 58,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 6, quality: 'maj', beats: 4 },
        { degree: 4, quality: 'min7', beats: 4 },
      ],
      layers: { pad: 0.8, bass: 0.6, arp: 0.26, bell: 0.86, air: 0.22 },
      arpPattern: [0, 2, 1, 3, 2, 1, 0, 2, 1, 3, 2, 4, 1, 2, 3, 1],
      melody: [7, 6, 4, 2, 4, 6, 7, 9, 7, 6, 4, 5, 3, 2, 0, 2],
      space: 3.0,
      seed: 20260506,
      timbre: 'harp',
    },
  ],

  'memory-tree': [
    {
      id: 'memory-tree',
      title: '忆 · A 小调八音盒',
      subtitle: 'A minor · 64 BPM',
      bpm: 64,
      beatsPerBar: 4,
      rootMidi: 57,
      scale: [0, 2, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 2, quality: 'maj7', beats: 4 },
        { degree: 6, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.82, bass: 0.52, arp: 0.42, bell: 0.94, air: 0.14 },
      sections: TREE_SECTIONS,
      arpPattern: [0, 2, 1, 3, 2, 4, 1, 3],
      // 八音盒动机：上行三度 + 回落，带一点怀旧的回旋
      melody: [4, 7, 6, 4, 5, 3, 2, 4, 4, 7, 9, 7, 6, 5, 4, 2],
      space: 2.9,
      seed: 20260606,
      timbre: 'musicbox',
    },
    {
      id: 'memory-tree-lullaby',
      title: '年轮 · C 大调摇篮',
      // 96 BPM 3/4：一小节 1.875s，两小节正好一个镜头（3.75s），30s 共 16 小节
      subtitle: 'C major waltz · 96 BPM',
      bpm: 96,
      beatsPerBar: 3,
      rootMidi: 48,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 3 },
        { degree: 3, quality: 'maj7', beats: 3 },
        { degree: 5, quality: 'min7', beats: 3 },
        { degree: 4, quality: 'add9', beats: 3 },
      ],
      layers: { pad: 0.8, bass: 0.54, arp: 0.5, bell: 0.7, air: 0.16 },
      sections: TREE_SECTIONS,
      arpPattern: [0, 2, 1, 3, 2, 4, 3, 1, 2, 3, 1, 4],
      melody: [4, 6, 7, 6, 4, 2, 4, 6, 7, 9, 7, 6, 4, 2, 0, 2],
      space: 2.6,
      seed: 20260607,
      timbre: 'harp',
    },
  ],

  'plum-rain': [
    {
      id: 'plum-rain',
      title: '梅雨 · E 五声滴落',
      subtitle: 'E pentatonic · 70 BPM',
      bpm: 70,
      beatsPerBar: 4,
      rootMidi: 52,
      scale: [0, 2, 4, 7, 9],
      progression: [
        { degree: 0, quality: 'sus2', beats: 4 },
        { degree: 3, quality: 'sus2', beats: 4 },
        { degree: 1, quality: 'sus4', beats: 4 },
        { degree: 4, quality: 'open5', beats: 4 },
      ],
      layers: { pad: 0.7, bass: 0.48, arp: 0.82, bell: 0.68, air: 0.62 },
      // 五声音阶的雨点式分解：不协和音程极少，怎么落都清透
      arpPattern: [0, 2, 4, 3, 1, 4, 2, 3, 0, 3, 4, 2, 1, 3, 2, 4],
      melody: [4, 3, 2, 4, 1, 2, 0, 2, 4, 3, 1, 4, 2, 0, 2, 3],
      space: 2.2,
      seed: 20260707,
      timbre: 'rain',
    },
    {
      id: 'plum-rain-eaves',
      title: '檐雨 · D 五声',
      subtitle: 'D pentatonic · 62 BPM',
      bpm: 62,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 4, 7, 9],
      progression: [
        { degree: 0, quality: 'sus2', beats: 4 },
        { degree: 3, quality: 'sus4', beats: 4 },
        { degree: 1, quality: 'add9', beats: 4 },
        { degree: 4, quality: 'open5', beats: 4 },
      ],
      layers: { pad: 0.78, bass: 0.52, arp: 0.56, bell: 0.52, air: 0.4 },
      arpPattern: [0, 3, 2, 4, 1, 3, 2, 0, 4, 2, 3, 1, 2, 4, 0, 2],
      melody: [4, 3, 2, 0, 2, 3, 4, 6, 4, 2, 3, 4, 2, 0, 1, 2],
      space: 2.4,
      seed: 20260708,
      timbre: 'harp',
    },
  ],

  'particle-fountain': [
    {
      id: 'particle-fountain',
      title: '涌泉 · G 大调',
      subtitle: 'G major · 64 BPM',
      bpm: 64,
      beatsPerBar: 4,
      rootMidi: 55,
      scale: [0, 2, 4, 5, 7, 9, 11],
      // 每小节 3.75s，8 小节 = 30s；I – vi – IV – Vsus4 两轮
      progression: [
        { degree: 0, quality: 'add9', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: FOUNTAIN_SECTIONS,
      layers: { pad: 0.68, bass: 0.78, arp: 1.0, bell: 0.45, pulse: 0.5, air: 0.16 },
      arpPattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 3, 4, 5, 4, 3, 2],
      melody: [7, 9, 11, 9, 7, 5, 4, 5, 7, 9, 7, 5, 4, 2, 4, 2],
      space: 2.0,
      seed: 20260808,
      timbre: 'fountain',
    },
    {
      id: 'particle-fountain-spray',
      title: '水光 · D 大调圆舞',
      subtitle: 'D major waltz · 96 BPM',
      bpm: 96,
      beatsPerBar: 3,
      rootMidi: 50,
      scale: [0, 2, 4, 5, 7, 9, 11],
      // 每小节 1.875s，16 小节 = 30s；四轮三拍子
      progression: [
        { degree: 0, quality: 'maj7', beats: 3 },
        { degree: 5, quality: 'min7', beats: 3 },
        { degree: 3, quality: 'add9', beats: 3 },
        { degree: 4, quality: 'sus4', beats: 3 },
      ],
      sections: FOUNTAIN_SECTIONS,
      layers: { pad: 0.62, bass: 0.68, arp: 1.0, bell: 0.5, pulse: 0.35, air: 0.16 },
      arpPattern: [0, 1, 3, 2, 4, 3, 5, 4, 2, 1, 3, 2],
      melody: [7, 9, 11, 9, 7, 9, 11, 12, 9, 7, 6, 7],
      space: 2.0,
      seed: 20260809,
      timbre: 'glass',
    },
  ],

  'nocturnal-wings': [
    {
      id: 'nocturnal-wings',
      title: '夜翼 · E 小调',
      subtitle: 'E minor · 68 BPM',
      bpm: 68,
      beatsPerBar: 4,
      rootMidi: 52,
      scale: [0, 2, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.94, bass: 0.68, arp: 0.4, bell: 0.54, air: 0.26 },
      arpPattern: [0, 2, 1, 3, 2, 1, 3, 2],
      melody: [4, 3, 2, 0, 2, 4, 5, 3, 4, 7, 6, 4, 5, 3, 2, 0],
      space: 3.0,
      seed: 20260909,
      timbre: 'choir',
    },
    {
      id: 'nocturnal-wings-fall',
      title: '羽落 · C 小调',
      subtitle: 'C minor · 56 BPM',
      bpm: 56,
      beatsPerBar: 4,
      rootMidi: 48,
      scale: [0, 2, 3, 5, 7, 8, 10],
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.92, bass: 0.62, arp: 0.28, bell: 0.76, air: 0.28 },
      arpPattern: [0, 2, 1, 3, 2, 1, 3, 2],
      melody: [7, 6, 4, 5, 3, 2, 0, 2, 4, 6, 7, 9, 7, 6, 4, 2],
      space: 3.1,
      seed: 20260910,
      timbre: 'glass',
    },
  ],

  'garden-of-light': [
    {
      id: 'garden-of-light',
      title: '光庭 · G 大调',
      subtitle: 'G major · 86 BPM',
      bpm: 86,
      beatsPerBar: 4,
      rootMidi: 55,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'add9', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.84, bass: 0.72, arp: 0.88, bell: 0.58, air: 0.2 },
      arpPattern: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 4, 2, 3, 1],
      melody: [7, 9, 11, 12, 11, 9, 7, 6, 4, 6, 7, 9, 7, 6, 4, 2],
      space: 2.4,
      seed: 20261010,
      timbre: 'strings',
    },
    {
      id: 'garden-of-light-dawn',
      title: '晨曦 · D 大调',
      subtitle: 'D major · 92 BPM',
      bpm: 92,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'add9', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.74, bass: 0.64, arp: 0.88, bell: 0.55, air: 0.2 },
      arpPattern: [0, 2, 4, 3, 1, 3, 5, 4, 2, 3, 4, 2, 1, 3, 2, 0],
      melody: [4, 6, 7, 9, 11, 9, 7, 6, 4, 7, 9, 11, 12, 11, 9, 7],
      space: 2.2,
      seed: 20261011,
      timbre: 'fountain',
    },
  ],

  'butterfly-starmap': [
    {
      id: 'butterfly-starmap',
      title: '霜路 · D 小调夜曲',
      subtitle: 'D minor · 52 BPM',
      bpm: 52,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节约 4.615s，前 6.5 小节覆盖 30s 八幕
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: BUTTERFLY_SECTIONS,
      layers: { pad: 0.82, bass: 0.54, arp: 0.66, bell: 0.58, air: 0.22 },
      arpPattern: [0, 2, 1, 3, 2, 4, 1, 3, 0, 2, 3, 4, 2, 1, 3, 2],
      melody: [4, 7, 6, 4, 5, 3, 2, 0, 4, 5, 7, 9, 7, 6, 4, 2],
      space: 2.9,
      seed: 20261221,
      timbre: 'harp',
    },
    {
      id: 'butterfly-starmap-return',
      title: '归脉 · A 小调圆舞',
      subtitle: 'A minor waltz · 84 BPM',
      bpm: 84,
      beatsPerBar: 3,
      rootMidi: 57,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节约 2.143s，14 小节 = 30s；三拍子归途
      progression: [
        { degree: 0, quality: 'min7', beats: 3 },
        { degree: 4, quality: 'sus4', beats: 3 },
        { degree: 2, quality: 'maj7', beats: 3 },
        { degree: 3, quality: 'min9', beats: 3 },
      ],
      sections: BUTTERFLY_SECTIONS,
      layers: { pad: 0.68, bass: 0.5, arp: 0.86, bell: 0.5, air: 0.18 },
      arpPattern: [0, 1, 2, 3, 2, 1, 4, 3, 2, 1, 0, 2],
      melody: [4, 6, 7, 9, 7, 6, 5, 4, 2, 4, 5, 7],
      space: 2.5,
      seed: 20261222,
      timbre: 'musicbox',
    },
  ],

  'fire-silver-bloom': [
    {
      id: 'fire-silver-bloom',
      title: '余烬 · G 小调夜曲',
      subtitle: 'G minor · 60 BPM',
      bpm: 60,
      beatsPerBar: 4,
      rootMidi: 55,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 4s，7.5 小节覆盖 30s 八幕；i9 – VImaj7 – IIIm7 – Vsus4 的悬置夜曲
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: FIRE_BLOOM_SECTIONS,
      layers: { pad: 0.84, bass: 0.56, arp: 0.6, bell: 0.62, air: 0.24 },
      arpPattern: [0, 2, 1, 3, 2, 4, 1, 3, 0, 2, 3, 4, 2, 1, 3, 2],
      melody: [4, 7, 6, 4, 5, 3, 2, 0, 4, 5, 7, 8, 7, 6, 4, 2],
      space: 2.8,
      seed: 20261221,
      timbre: 'rain',
    },
    {
      id: 'fire-silver-bloom-bud',
      title: '春芽 · D 小调圆舞',
      subtitle: 'D minor waltz · 92 BPM',
      bpm: 92,
      beatsPerBar: 3,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节约 1.957s，15 小节 ≈ 29.4s；三拍子写「灰入·芽醒」的回响
      progression: [
        { degree: 0, quality: 'min7', beats: 3 },
        { degree: 4, quality: 'sus4', beats: 3 },
        { degree: 2, quality: 'maj7', beats: 3 },
        { degree: 3, quality: 'min9', beats: 3 },
      ],
      sections: FIRE_BLOOM_SECTIONS,
      layers: { pad: 0.66, bass: 0.58, pulse: 0.44, arp: 0.82, bell: 0.52, air: 0.18 },
      arpPattern: [0, 1, 2, 3, 2, 1, 4, 3, 2, 1, 0, 2],
      melody: [4, 6, 7, 9, 7, 6, 5, 4, 2, 4, 5, 7],
      space: 2.4,
      seed: 20261222,
      timbre: 'pulse',
    },
  ],

  'wind-maple': [
    {
      id: 'wind-maple',
      title: '晚照 · A 大调林间行板',
      subtitle: 'A major · 72 BPM',
      bpm: 72,
      beatsPerBar: 4,
      rootMidi: 57,
      scale: [0, 2, 4, 5, 7, 9, 11],
      // 每小节约 3.333s，9 小节覆盖 30s；I – V – vi – IV 的开阔秋日进行
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'maj', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
      ],
      sections: WIND_MAPLE_SECTIONS,
      layers: { pad: 0.78, bass: 0.52, arp: 0.62, bell: 0.48, air: 0.3 },
      arpPattern: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 4, 2, 1, 3],
      melody: [4, 5, 7, 6, 4, 2, 0, 2, 4, 7, 9, 7, 6, 4, 2, 0],
      space: 2.6,
      seed: 20261221,
      timbre: 'strings',
    },
    {
      id: 'wind-maple-bud',
      title: '落叶 · E 小调圆舞',
      subtitle: 'E minor waltz · 96 BPM',
      bpm: 96,
      beatsPerBar: 3,
      rootMidi: 52,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 1.875s，16 小节 = 30s；三拍子写叶子离枝与回落
      progression: [
        { degree: 0, quality: 'min7', beats: 3 },
        { degree: 6, quality: 'maj7', beats: 3 },
        { degree: 2, quality: 'maj', beats: 3 },
        { degree: 4, quality: 'min7', beats: 3 },
      ],
      sections: WIND_MAPLE_SECTIONS,
      layers: { pad: 0.62, bass: 0.48, pulse: 0.36, arp: 0.84, bell: 0.56, air: 0.2 },
      arpPattern: [0, 2, 4, 3, 1, 2, 4, 6, 5, 3, 2, 0],
      melody: [4, 6, 7, 9, 7, 6, 4, 2, 4, 5, 7, 5],
      space: 2.2,
      seed: 20261222,
      timbre: 'musicbox',
    },
  ],

  'cloud-rift': [
    {
      id: 'cloud-rift',
      title: '潮前 · D 小调低弦',
      subtitle: 'D minor · 60 BPM',
      bpm: 60,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 4s，7.5 小节覆盖 30s；i9 – VImaj7 – IIImaj7 – iv7 的风暴前低弦
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 2, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
      ],
      sections: CLOUD_RIFT_SECTIONS,
      layers: { pad: 0.86, bass: 0.62, arp: 0.34, bell: 0.3, air: 0.28 },
      arpPattern: [0, 1, 2, 4, 3, 2, 1, 0, 2, 4, 5, 4, 3, 2, 1, 0],
      melody: [4, 5, 7, 6, 4, 2, 3, 0, 4, 7, 8, 7, 5, 4, 2, 0],
      space: 3.0,
      seed: 20261223,
      timbre: 'strings',
    },
    {
      id: 'cloud-rift-ray',
      title: '一线光 · G 大调风琴',
      subtitle: 'G major · 64 BPM',
      bpm: 64,
      beatsPerBar: 4,
      rootMidi: 55,
      scale: [0, 2, 4, 5, 7, 9, 11],
      // 每小节 3.75s，8 小节 = 30s；I – V – vi – IV 的一线天光
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'maj', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
      ],
      sections: CLOUD_RIFT_SECTIONS,
      layers: { pad: 0.8, bass: 0.5, arp: 0.54, bell: 0.52, air: 0.26 },
      arpPattern: [0, 2, 4, 6, 4, 2, 1, 3, 5, 4, 2, 0, 2, 4, 3, 1],
      melody: [4, 7, 9, 7, 5, 4, 2, 4, 7, 9, 11, 9, 7, 5, 4, 2],
      space: 2.8,
      seed: 20261224,
      timbre: 'choir',
    },
  ],

  'frostborn': [
    {
      id: 'frostborn',
      title: '霜脉 · C 小调玻璃',
      subtitle: 'C minor · 60 BPM',
      bpm: 60,
      beatsPerBar: 4,
      rootMidi: 48,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 4s，45 小节 = 180s；i9 – VImaj7 – iv7 – Vsus4 的冷色长音
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: FROSTBORN_SECTIONS,
      layers: { pad: 0.84, bass: 0.56, arp: 0.48, bell: 0.42, air: 0.3 },
      arpPattern: [0, 2, 4, 3, 1, 2, 5, 4, 2, 0, 3, 4, 6, 5, 3, 2],
      melody: [4, 6, 7, 9, 8, 6, 4, 2, 4, 7, 9, 8, 6, 5, 4, 2],
      space: 3.2,
      seed: 20261225,
      timbre: 'glass',
    },
    {
      id: 'frostborn-forest',
      title: '冰晶森林 · A 小调音乐盒',
      subtitle: 'A minor · 60 BPM',
      bpm: 60,
      beatsPerBar: 4,
      rootMidi: 57,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 4s，45 小节 = 180s；更稀疏透明的音乐盒动机
      progression: [
        { degree: 0, quality: 'min7', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 2, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
      ],
      sections: FROSTBORN_SECTIONS,
      layers: { pad: 0.62, bass: 0.44, arp: 0.68, bell: 0.78, air: 0.24 },
      arpPattern: [0, 3, 5, 4, 2, 0, 4, 6, 5, 3, 1, 2, 4, 3, 5, 2],
      melody: [4, 7, 9, 11, 9, 7, 5, 4, 2, 4, 7, 9, 7, 5, 4, 2],
      space: 2.6,
      seed: 20261226,
      timbre: 'musicbox',
    },
  ],

  'chrysalis': [
    {
      id: 'chrysalis',
      title: '化蛹 · D 小调悬丝',
      subtitle: 'D minor · 48 BPM',
      bpm: 48,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 5s，6 小节 = 30s；i9 – VImaj7 – iv7 – Vsus4 的慢长音，像丝上悬着的一口气
      progression: [
        { degree: 0, quality: 'min9', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      sections: CHRYSALIS_SECTIONS,
      layers: { pad: 0.86, bass: 0.6, arp: 0.4, bell: 0.34, air: 0.26 },
      arpPattern: [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 4, 3, 1, 2, 3, 0],
      melody: [4, 7, 6, 4, 2, 4, 5, 7, 9, 7, 5, 4, 2, 0, 2, 4],
      space: 3.1,
      seed: 20261227,
      timbre: 'strings',
    },
    {
      id: 'chrysalis-wings',
      title: '成翅 · A 小调拨弦',
      subtitle: 'A minor waltz · 72 BPM',
      bpm: 72,
      beatsPerBar: 3,
      rootMidi: 57,
      scale: [0, 2, 3, 5, 7, 8, 10],
      // 每小节 2.5s，12 小节 = 30s；i7 – VImaj7 – iv7 – v7 的三拍子拨弦，像翅膜一点点撑开
      progression: [
        { degree: 0, quality: 'min7', beats: 3 },
        { degree: 5, quality: 'maj7', beats: 3 },
        { degree: 3, quality: 'min7', beats: 3 },
        { degree: 4, quality: 'min7', beats: 3 },
      ],
      sections: CHRYSALIS_SECTIONS,
      layers: { pad: 0.66, bass: 0.46, arp: 0.74, bell: 0.6, air: 0.2 },
      arpPattern: [0, 2, 3, 1, 2, 4, 3, 1, 0, 3, 2, 4, 1, 2, 3, 1],
      melody: [4, 5, 7, 8, 7, 5, 4, 2, 4, 7, 8, 9, 8, 7, 5, 4],
      space: 2.7,
      seed: 20261228,
      timbre: 'harp',
    },
  ],
};

/** 首页 / 详情 / 工程说明的站内序曲播放列表 */
const SITE_PLAYLIST: MusicScore[] = [
  {
    id: 'site',
    title: 'Shader Scenes · 序',
    subtitle: 'A minor · 56 BPM',
    bpm: 56,
    beatsPerBar: 4,
    rootMidi: 45,
    scale: [0, 2, 3, 5, 7, 8, 10],
    progression: [
      { degree: 0, quality: 'open5', beats: 4 },
      { degree: 5, quality: 'maj7', beats: 4 },
      { degree: 3, quality: 'min7', beats: 4 },
      { degree: 4, quality: 'sus4', beats: 4 },
    ],
    layers: { pad: 1.0, bass: 0.5, arp: 0.38, bell: 0.48, air: 0.24 },
    arpPattern: [0, 2, 1, 3, 2, 4, 1, 3],
    melody: [4, 5, 7, 6, 4, 3, 2, 0, 4, 7, 6, 4, 5, 3, 2, 4],
    space: 3.0,
    seed: 20260001,
    timbre: 'choir',
  },
  {
    id: 'site-starmap',
    title: '星图 · C 大调',
    subtitle: 'C major · 66 BPM',
    bpm: 66,
    beatsPerBar: 4,
    rootMidi: 48,
    scale: [0, 2, 4, 5, 7, 9, 11],
    progression: [
      { degree: 0, quality: 'maj7', beats: 4 },
      { degree: 5, quality: 'min7', beats: 4 },
      { degree: 3, quality: 'maj7', beats: 4 },
      { degree: 4, quality: 'sus4', beats: 4 },
    ],
    layers: { pad: 0.88, bass: 0.54, arp: 0.44, bell: 0.6, air: 0.22 },
    arpPattern: [0, 2, 1, 4, 3, 2, 1, 3, 0, 2, 4, 3, 1, 2, 3, 1],
    melody: [7, 9, 11, 9, 7, 6, 4, 2, 4, 6, 7, 9, 7, 6, 4, 2],
    space: 2.9,
    seed: 20260002,
    timbre: 'glass',
  },
];

/** 未登记场景按分类回落到气质相近的作品播放列表 */
const CATEGORY_FALLBACK: Record<SceneCategory, string> = {
  botanical: 'peony-glow',
  shader: 'silk-wave',
  optics: 'mud-and-skylight',
  particles: 'particle-fountain',
};

function withSections(score: MusicScore): MusicScore {
  return score.sections ? score : { ...score, sections: DEFAULT_ARRANGEMENT };
}

export function getMusicPlaylist(category: SceneCategory, sceneId?: string): MusicScore[] {
  const playlist = sceneId ? SCENE_PLAYLISTS[sceneId] : undefined;
  const resolved = playlist ?? SCENE_PLAYLISTS[CATEGORY_FALLBACK[category]] ?? SITE_PLAYLIST;
  return resolved.map(withSections);
}

export function getSiteMusicPlaylist(): MusicScore[] {
  return SITE_PLAYLIST.map(withSections);
}

/** 兼容旧调用：按场景取默认曲目（或指定 trackId） */
export function getMusicScore(
  category: SceneCategory,
  sceneId?: string,
  trackId?: string,
): MusicScore {
  const playlist = getMusicPlaylist(category, sceneId);
  return playlist.find((score) => score.id === trackId) ?? playlist[0];
}

export function getSiteMusicScore(): MusicScore {
  return getSiteMusicPlaylist()[0];
}
