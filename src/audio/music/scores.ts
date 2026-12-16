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

  'crystal-lotus': [
    {
      id: 'crystal-lotus',
      title: '晶莲 · C 吕底亚',
      subtitle: 'C Lydian · 78 BPM',
      bpm: 78,
      beatsPerBar: 4,
      rootMidi: 48,
      scale: [0, 2, 4, 6, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 1, quality: 'maj', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 4, quality: 'add9', beats: 4 },
      ],
      layers: { pad: 0.74, bass: 0.52, arp: 0.92, bell: 0.78, air: 0.2 },
      // 玻璃质的高音区分解和弦：密集、跳跃
      arpPattern: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 4, 2, 3, 1],
      melody: [4, 6, 7, 9, 7, 6, 4, 2, 4, 7, 9, 11, 9, 7, 6, 4],
      space: 2.6,
      seed: 20260303,
      timbre: 'glass',
    },
    {
      id: 'crystal-lotus-frost',
      title: '霜璃 · A 大调',
      subtitle: 'A major · 66 BPM',
      bpm: 66,
      beatsPerBar: 4,
      rootMidi: 57,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 3, quality: 'min7', beats: 4 },
        { degree: 5, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'add9', beats: 4 },
      ],
      layers: { pad: 0.76, bass: 0.48, arp: 0.36, bell: 0.94, air: 0.18 },
      arpPattern: [0, 2, 1, 3, 0, 4, 2, 1, 0, 2, 3, 1, 4, 2, 1, 0],
      melody: [7, 11, 9, 7, 6, 9, 7, 4, 6, 9, 11, 9, 7, 6, 4, 2],
      space: 2.9,
      seed: 20260304,
      timbre: 'musicbox',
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
      subtitle: 'G major · 100 BPM',
      bpm: 100,
      beatsPerBar: 4,
      rootMidi: 55,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'add9', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'maj7', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.68, bass: 0.78, arp: 1.0, bell: 0.45, pulse: 0.5, air: 0.16 },
      arpPattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 3, 4, 5, 4, 3, 2],
      melody: [7, 9, 11, 9, 7, 5, 4, 5, 7, 9, 7, 5, 4, 2, 4, 2],
      space: 2.0,
      seed: 20260808,
      timbre: 'fountain',
    },
    {
      id: 'particle-fountain-spray',
      title: '水光 · D 大调飞沫',
      subtitle: 'D major · 112 BPM',
      bpm: 112,
      beatsPerBar: 4,
      rootMidi: 50,
      scale: [0, 2, 4, 5, 7, 9, 11],
      progression: [
        { degree: 0, quality: 'maj7', beats: 4 },
        { degree: 5, quality: 'min7', beats: 4 },
        { degree: 3, quality: 'add9', beats: 4 },
        { degree: 4, quality: 'sus4', beats: 4 },
      ],
      layers: { pad: 0.62, bass: 0.68, arp: 1.0, bell: 0.5, pulse: 0.35, air: 0.16 },
      arpPattern: [0, 1, 3, 2, 4, 3, 5, 4, 2, 1, 3, 2, 4, 5, 3, 2],
      melody: [7, 9, 11, 9, 7, 9, 11, 12, 9, 7, 6, 7, 9, 7, 5, 4],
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
};

/** 首页 / 详情 / 工程说明的站内序曲播放列表 */
const SITE_PLAYLIST: MusicScore[] = [
  {
    id: 'site',
    title: 'Luminaria · 序',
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
  optics: 'crystal-lotus',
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
