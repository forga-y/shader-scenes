import { createSeededRandom } from '../../utils/random';
import { getTimbre, type TimbreSpec } from './timbres';
import { DEFAULT_ARRANGEMENT } from './types';
import type {
  ArrangementSection,
  ChordQuality,
  ChordSpec,
  MusicCueKind,
  MusicLayerName,
  MusicScore,
  MusicTrackInfo,
  MusicTransportState,
} from './types';

/**
 * 程序化配乐引擎（WebAudio，零素材依赖）。
 *
 * 与旧的环境声垫音的区别：
 * - 环境声只有一组持续音高，换作品只是换音高；
 * - 本引擎演奏一份**谱面**（MusicScore）：调式、和弦进行、速度、琶音型、旋律动机、
 *   段落编排与配器，每件作品是十首不同的曲子。
 *
 * 结构：
 * ```
 * pad/bass/arp/bell/air/pulse 六个声部总线
 *   ├─→ 混响（卷积，时长 = score.space）
 *   ├─→ 延迟（点八分，仅 arp/bell）
 *   └─→ scoreBus → scoreGain（换曲淡入淡出）
 *                    → transportGain（暂停淡出）
 *                    → masterGain（音量） → 压缩器 → 输出
 * ```
 *
 * 调度：
 * - 16 分音符为一步，前瞻 0.28s、每 55ms 补一次事件；
 * - 时间轴进度决定 `energy`（段落能量），平滑驱动各声部增益与琶音密度；
 * - 拖拽 seek / 循环回绕时把步进游标对齐到进度对应的小节位置；
 * - 谱面内全部随机性来自 `score.seed`，同一次演奏可复现。
 */

// 实测（探针接在输出端测 RMS）：0.5 时铺底段 RMS ≈ 0.024、高潮段 ≈ 0.07，峰值 0.13，
// 作为背景音乐偏轻；提到 0.66 后约 -22 dBFS，既听得清又不压过画面。
// v28 音色柔化后整体电平略降；v29 为「安静下来」再收一档，留出更多动态余量。
const MAX_MASTER_GAIN = 0.55;
const LOOKAHEAD_SECONDS = 0.28;
const SCHEDULER_INTERVAL_MS = 55;
const STEPS_PER_BEAT = 4;
const MIN_GAIN = 0.0001;

const QUALITY_INTERVALS: Record<ChordQuality, number[]> = {
  open5: [0, 7, 12],
  sus2: [0, 2, 7, 12],
  sus4: [0, 5, 7, 12],
  min: [0, 3, 7, 12],
  maj: [0, 4, 7, 12],
  min7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  add9: [0, 4, 7, 14],
  min9: [0, 3, 7, 10, 14],
};

/** 各声部总线的静态配重：让谱面里的 layers 0..1 直接对应可听比例 */
const LAYER_BASE_GAIN: Record<MusicLayerName, number> = {
  pad: 0.6,
  bass: 0.5,
  arp: 0.44,
  bell: 0.4,
  air: 0.8,
  pulse: 0.68,
};

/** 声部送往混响的比例（卷积后的湿声增益；v29 进一步收干，避免长尾糊成一片） */
const LAYER_REVERB_SEND: Record<MusicLayerName, number> = {
  pad: 0.3,
  bass: 0.02,
  arp: 0.28,
  bell: 0.4,
  air: 0.24,
  pulse: 0.015,
};

const ALL_LAYERS: MusicLayerName[] = ['pad', 'bass', 'arp', 'bell', 'air', 'pulse'];

interface ChordSegment {
  /** 在「和弦进行循环」中的起始 / 结束步 */
  startStep: number;
  endStep: number;
  spec: ChordSpec;
  rootMidi: number;
  tones: number[];
}

interface LayerBuses {
  pad: GainNode;
  bass: GainNode;
  arp: GainNode;
  bell: GainNode;
  air: GainNode;
  pulse: GainNode;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function degreeToMidi(rootMidi: number, scale: number[], degree: number): number {
  const len = scale.length;
  const octave = Math.floor(degree / len);
  const index = ((degree % len) + len) % len;
  return rootMidi + scale[index] + 12 * octave;
}

function clampMidi(midi: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, midi));
}

/**
 * 混响脉冲：低通随时间收窄的指数衰减噪声。
 *
 * 旧版直接用满带宽白噪声卷积，尾音是一层 4–5 秒的高频嘶声（「听着有杂音」的主因之一）。
 * 这里给噪声过一个单极点低通，系数从 0.53 随进度降到 0.03（damping 越大降得越快），
 * 高频比低频先衰减，听感是温暖的厅堂而不是白噪回声。
 */
function createReverbImpulse(
  context: AudioContext,
  seconds: number,
  seed: number,
  damping: number,
): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(2, length, context.sampleRate);
  const rng = createSeededRandom(seed);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      // 指数衰减的噪声尾：2.6 次方让尾音先密后疏
      const decay = Math.pow(1 - t, 2.6);
      // 前 20ms 淡入，避免混响起始处出现硬边
      const attack = Math.min(1, i / (context.sampleRate * 0.02));
      const white = rng() * 2 - 1;
      // 单极点低通：越到尾部系数越小，高频被逐层削掉
      const coeff = 0.03 + 0.5 * Math.pow(1 - t, 0.6 + damping * 2.2);
      lp += (white - lp) * coeff;
      data[i] = lp * decay * attack;
    }
  }
  return buffer;
}

export class ProceduralMusic {
  private context: AudioContext | null = null;
  private score: MusicScore | null = null;
  private enabled = false;
  private volume = 0.7;

  // 节点链
  private scoreGain: GainNode | null = null;
  private transportGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private buses: LayerBuses | null = null;
  private reverb: ConvolverNode | null = null;
  private delay: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private reverbReturn: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private delayTone: BiquadFilterNode | null = null;
  private timbre: TimbreSpec = getTimbre('harp');

  // 谱面解析结果
  private segments: ChordSegment[] = [];
  private progressionSteps = 16;
  private stepsPerBar = 16;
  private totalSteps = 64;
  private sections: ArrangementSection[] = DEFAULT_ARRANGEMENT;
  private rng: () => number = createSeededRandom(1);

  // 调度状态
  private intervalId: number | null = null;
  private swapTimer: number | null = null;
  private suspendTimer: number | null = null;
  private stepCursor = 0;
  private nextStepTime = 0;
  private activeChordKey = -1;
  private melodyCursor = 0;
  private energy = 0.4;
  private appliedLayerGains: Partial<Record<MusicLayerName, number>> = {};
  private transport: MusicTransportState = { progress: 0, isPlaying: true, duration: 12 };

  // ---- 公开 API ----

  public getTrack(): MusicTrackInfo | null {
    if (!this.score) return null;
    return {
      id: this.score.id,
      title: this.score.title,
      subtitle: this.score.subtitle,
      bpm: this.score.bpm,
    };
  }

  public setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.context && this.masterGain && this.enabled) {
      const now = this.context.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(MAX_MASTER_GAIN * this.volume, now, 0.12);
    }
  }

  public setScore(score: MusicScore): void {
    if (this.score && this.score.id === score.id) return;
    if (!this.context) {
      this.applyScore(score);
      return;
    }
    // 换曲：先把整条配乐总线淡出，再替换谱面并淡入，避免两首曲子的音符交叠
    const now = this.context.currentTime;
    this.scoreGain?.gain.cancelScheduledValues(now);
    this.scoreGain?.gain.setTargetAtTime(MIN_GAIN, now, 0.32);
    if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
    this.swapTimer = window.setTimeout(() => {
      this.swapTimer = null;
      this.applyScore(score);
      if (!this.context || !this.scoreGain) return;
      const t = this.context.currentTime;
      this.scoreGain.gain.cancelScheduledValues(t);
      this.scoreGain.gain.setTargetAtTime(1, t, 0.55);
    }, 950);
  }

  /** 每帧由视口时间轴驱动的同步：进度 → 段落能量；拖拽 / 回绕 → 节拍网格对齐 */
  public setTransport(state: MusicTransportState): void {
    const prev = this.transport;
    this.transport = state;
    if (!this.context) return;

    const now = this.context.currentTime;
    if (state.isPlaying !== prev.isPlaying) {
      if (this.transportGain) {
        this.transportGain.gain.cancelScheduledValues(now);
        this.transportGain.gain.setTargetAtTime(state.isPlaying ? 1 : MIN_GAIN, now, state.isPlaying ? 0.3 : 0.22);
      }
      if (state.isPlaying) this.resync(now + 0.08);
    }

    if (state.duration !== prev.duration) {
      this.recomputeTotalSteps();
      this.resync(now + 0.08);
    } else if (Math.abs(state.progress - prev.progress) > 0.05) {
      // 拖拽 seek 或循环回绕：把游标对齐到新进度对应的步
      this.resync(now + 0.08);
    }
  }

  public async enable(): Promise<boolean> {
    if (this.enabled) return true;
    if (!this.context) this.build();
    if (!this.context || !this.masterGain) return false;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }

    try {
      await this.context.resume();
    } catch {
      return false;
    }
    if (this.context.state !== 'running') return false;

    this.enabled = true;
    const now = this.context.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(MAX_MASTER_GAIN * this.volume, now, 0.9);
    if (this.transportGain) {
      this.transportGain.gain.cancelScheduledValues(now);
      this.transportGain.gain.setTargetAtTime(this.transport.isPlaying ? 1 : MIN_GAIN, now, 0.3);
    }
    this.energy = this.energyAt(this.transport.progress);
    this.resync(now + 0.1);
    this.startScheduler();
    return true;
  }

  public disable(): void {
    this.enabled = false;
    this.stopScheduler();
    if (!this.context || !this.masterGain) return;
    const now = this.context.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0, now, 0.45);
    // 淡出完成后挂起上下文，省电且不产生后台噪声
    if (this.suspendTimer !== null) window.clearTimeout(this.suspendTimer);
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if (!this.enabled && this.context && this.context.state === 'running') {
        void this.context.suspend().catch(() => undefined);
      }
    }, 1400);
  }

  /** 画面事件驱动的音效：露珠坠落、花瓣离枝、清音 */
  public triggerCue(kind: MusicCueKind, strength = 1): void {
    if (!this.context || !this.buses || !this.enabled) return;
    const ctx = this.context;
    const now = ctx.currentTime + 0.012;
    const level = Math.max(0.4, Math.min(1, strength));
    if (kind === 'dew') {
      this.playDewDrop(now, level);
    } else if (kind === 'petal') {
      this.playPetalFlutter(now, level);
    } else {
      this.playChime(now, level);
    }
  }

  public dispose(): void {
    this.stopScheduler();
    if (this.swapTimer !== null) window.clearTimeout(this.swapTimer);
    if (this.suspendTimer !== null) window.clearTimeout(this.suspendTimer);
    this.swapTimer = null;
    this.suspendTimer = null;
    this.context?.close().catch(() => undefined);
    this.context = null;
    this.masterGain = null;
    this.transportGain = null;
    this.scoreGain = null;
    this.buses = null;
    this.reverb = null;
    this.delay = null;
    this.delayFeedback = null;
    this.reverbReturn = null;
    this.delaySend = null;
    this.delayTone = null;
    this.enabled = false;
  }

  // ---- 谱面解析 ----

  private applyScore(score: MusicScore): void {
    this.score = score;
    this.timbre = getTimbre(score.timbre);
    this.sections = score.sections && score.sections.length > 0 ? score.sections : DEFAULT_ARRANGEMENT;
    this.rng = createSeededRandom(score.seed);
    this.stepsPerBar = score.beatsPerBar * STEPS_PER_BEAT;
    this.melodyCursor = 0;
    this.activeChordKey = -1;

    // 和弦进行 → 步进区间
    const segments: ChordSegment[] = [];
    let cursor = 0;
    for (const spec of score.progression) {
      const beats = spec.beats ?? score.beatsPerBar;
      const lengthSteps = Math.max(1, Math.round(beats * STEPS_PER_BEAT));
      const rootMidi = degreeToMidi(score.rootMidi, score.scale, spec.degree);
      const intervals = QUALITY_INTERVALS[spec.quality];
      segments.push({
        startStep: cursor,
        endStep: cursor + lengthSteps,
        spec,
        rootMidi,
        tones: intervals.map((interval) => rootMidi + interval),
      });
      cursor += lengthSteps;
    }
    this.segments = segments;
    this.progressionSteps = Math.max(1, cursor);
    this.recomputeTotalSteps();

    this.energy = this.energyAt(this.transport.progress);
    this.appliedLayerGains = {};

    if (!this.context) return;
    const now = this.context.currentTime;

    const timbre = this.timbre;
    // 混响空间与阻尼随曲目变化：重建卷积脉冲
    if (this.reverb) {
      this.reverb.buffer = createReverbImpulse(
        this.context,
        score.space,
        score.seed + 7,
        timbre.reverb.damping,
      );
    }
    if (this.reverbReturn) {
      this.reverbReturn.gain.setTargetAtTime(timbre.reverb.return, now, 0.08);
    }
    // 延迟时间取点八分，跟着速度走
    if (this.delay && this.delayFeedback) {
      const dottedEighth = (60 / score.bpm) * 0.75;
      this.delay.delayTime.setTargetAtTime(Math.min(1.2, dottedEighth), now, 0.05);
      this.delayFeedback.gain.setTargetAtTime(timbre.delay.feedback, now, 0.05);
    }
    if (this.delaySend) this.delaySend.gain.setTargetAtTime(timbre.delay.send, now, 0.08);
    if (this.delayTone) this.delayTone.frequency.setTargetAtTime(timbre.delay.tone, now, 0.08);
    this.resync(now + 0.06);
    this.applyLayerGains(now, true);
  }

  private recomputeTotalSteps(): void {
    if (!this.score) return;
    const beatsPerSecond = this.score.bpm / 60;
    const totalBeats = Math.max(1, this.transport.duration * beatsPerSecond);
    const bars = Math.max(1, Math.round(totalBeats / this.score.beatsPerBar));
    this.totalSteps = bars * this.stepsPerBar;
  }

  private energyAt(progress: number): number {
    const p = Math.max(0, Math.min(1, progress));
    for (const section of this.sections) {
      if (p >= section.range[0] && p < section.range[1]) return section.energy;
    }
    return this.sections[this.sections.length - 1]?.energy ?? 0.5;
  }

  private segmentAt(step: number): ChordSegment {
    const pos = ((step % this.progressionSteps) + this.progressionSteps) % this.progressionSteps;
    for (const segment of this.segments) {
      if (pos >= segment.startStep && pos < segment.endStep) return segment;
    }
    return this.segments[0];
  }

  // ---- 构建 ----

  private build(): void {
    if (this.context) return;
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return;

    try {
      const ctx = new window.AudioContext();

      const master = ctx.createGain();
      master.gain.value = 0;
      // 母带音色：30Hz 高通去掉次声与低频噗声，8.5kHz 低通削掉高频毛刺，让整体更柔更暗
      const highpass = ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 30;
      highpass.Q.value = 0.5;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 8500;
      lowpass.Q.value = 0.5;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -20;
      compressor.knee.value = 24;
      compressor.ratio.value = 2.2;
      compressor.attack.value = 0.03;
      compressor.release.value = 0.4;
      master.connect(highpass);
      highpass.connect(lowpass);
      lowpass.connect(compressor);
      compressor.connect(ctx.destination);

      const transport = ctx.createGain();
      transport.gain.value = 1;
      transport.connect(master);

      const scoreGain = ctx.createGain();
      scoreGain.gain.value = 1;
      scoreGain.connect(transport);

      const makeBus = (): GainNode => {
        const bus = ctx.createGain();
        bus.gain.value = 0;
        bus.connect(scoreGain);
        return bus;
      };
      const buses: LayerBuses = {
        pad: makeBus(),
        bass: makeBus(),
        arp: makeBus(),
        bell: makeBus(),
        air: makeBus(),
        pulse: makeBus(),
      };

      // 混响：卷积 + 湿声回送
      const timbre = this.timbre;
      const convolver = ctx.createConvolver();
      const space = this.score?.space ?? 4.2;
      convolver.buffer = createReverbImpulse(
        ctx,
        space,
        (this.score?.seed ?? 1) + 7,
        timbre.reverb.damping,
      );
      const reverbReturn = ctx.createGain();
      reverbReturn.gain.value = timbre.reverb.return;
      convolver.connect(reverbReturn);
      reverbReturn.connect(scoreGain);
      for (const name of ALL_LAYERS) {
        const send = ctx.createGain();
        send.gain.value = LAYER_REVERB_SEND[name];
        buses[name].connect(send);
        send.connect(convolver);
      }

      // 延迟：点八分回声，只服务拨弦与钟琴
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = 0.42;
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = timbre.delay.feedback;
      const delayTone = ctx.createBiquadFilter();
      delayTone.type = 'lowpass';
      delayTone.frequency.value = timbre.delay.tone;
      const delaySend = ctx.createGain();
      delaySend.gain.value = timbre.delay.send;
      const delayReturn = ctx.createGain();
      delayReturn.gain.value = 0.35;
      buses.arp.connect(delaySend);
      buses.bell.connect(delaySend);
      delaySend.connect(delay);
      delay.connect(delayTone);
      delayTone.connect(delayFeedback);
      delayFeedback.connect(delay);
      delayTone.connect(delayReturn);
      delayReturn.connect(scoreGain);

      // v29：不再创建任何噪声源。`air` 声部改由 playHalo 以极低电平正弦光晕发声。

      this.context = ctx;
      this.masterGain = master;
      this.transportGain = transport;
      this.scoreGain = scoreGain;
      this.buses = buses;
      this.reverb = convolver;
      this.reverbReturn = reverbReturn;
      this.delay = delay;
      this.delayFeedback = delayFeedback;
      this.delaySend = delaySend;
      this.delayTone = delayTone;

      this.applyLayerGains(ctx.currentTime, true);
    } catch {
      this.context = null;
      this.masterGain = null;
      this.transportGain = null;
      this.scoreGain = null;
      this.buses = null;
    }
  }

  // ---- 调度 ----

  private startScheduler(): void {
    if (this.intervalId !== null) return;
    this.intervalId = window.setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
  }

  private stopScheduler(): void {
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private resync(time: number): void {
    const progress = Math.max(0, Math.min(1, this.transport.progress));
    this.stepCursor = Math.round(progress * this.totalSteps) % Math.max(1, this.totalSteps);
    this.nextStepTime = time;
    // 对齐后强制在第一步重新铺开当前和弦的铺底，避免 seek 后出现长达一小节的空白
    this.activeChordKey = -1;
  }

  private tick(): void {
    const ctx = this.context;
    const score = this.score;
    if (!ctx || !score || !this.buses) return;

    const now = ctx.currentTime;
    // 段落能量平滑跟随，避免跨幕瞬间的增益跳变
    const target = this.energyAt(this.transport.progress);
    this.energy += (target - this.energy) * 0.16;
    this.applyLayerGains(now, false);

    if (!this.enabled || !this.transport.isPlaying) {
      this.nextStepTime = now + 0.06;
      return;
    }

    // 标签页切后台后回来：当前时间已远超前瞻窗口，直接对齐到「现在」
    if (this.nextStepTime < now - 0.6) {
      this.nextStepTime = now + 0.04;
    }

    const stepDur = 60 / score.bpm / STEPS_PER_BEAT;
    let guard = 0;
    while (this.nextStepTime < now + LOOKAHEAD_SECONDS && guard < 32) {
      this.scheduleStep(this.stepCursor, this.nextStepTime, stepDur);
      this.stepCursor = (this.stepCursor + 1) % Math.max(1, this.totalSteps);
      this.nextStepTime += stepDur;
      guard += 1;
    }
  }

  private applyLayerGains(time: number, force: boolean): void {
    if (!this.buses || !this.score) return;
    const energy = Math.max(0, Math.min(1, this.energy));
    const layers = this.score.layers;
    for (const name of ALL_LAYERS) {
      const layerValue = layers[name] ?? 0;
      // 各声部对能量的响应不同：节奏声部随能量开合更大，铺底保持稳定
      const energyCurve =
        name === 'pad'
          ? 0.62 + 0.38 * energy
          : name === 'bass'
            ? 0.55 + 0.45 * energy
            : name === 'arp'
              ? 0.3 + 0.7 * energy
              : name === 'bell'
                ? 0.42 + 0.58 * energy
                : name === 'pulse'
                  ? 0.25 + 0.75 * energy
                  : 0.55 + 0.45 * energy;
      const target = layerValue * energyCurve * LAYER_BASE_GAIN[name];
      const prev = this.appliedLayerGains[name];
      if (!force && prev !== undefined && Math.abs(prev - target) < 0.012) continue;
      this.appliedLayerGains[name] = target;
      const gain = this.buses[name].gain;
      gain.setTargetAtTime(Math.max(MIN_GAIN, target), time, 0.45);
    }
  }

  private scheduleStep(step: number, time: number, stepDur: number): void {
    const ctx = this.context;
    const score = this.score;
    if (!ctx || !score || !this.buses) return;

    const layers = score.layers;
    const energy = Math.max(0, Math.min(1, this.energy));
    const segment = this.segmentAt(step);
    const stepInBar = step % this.stepsPerBar;
    const posInCycle = ((step % this.progressionSteps) + this.progressionSteps) % this.progressionSteps;
    const isChordStart = posInCycle === segment.startStep;
    const chordLengthSteps = segment.endStep - segment.startStep;
    const chordKey = step - (posInCycle - segment.startStep);

    // 每四小节留一小节「呼吸」：琶音与钟琴大幅稀疏，让音乐有安静的留白
    const barIndex = Math.floor(step / this.stepsPerBar);
    const breath = barIndex % 4 === 3;

    // ---- 铺底和弦 + 正弦光晕：在和弦起点（或 seek 对齐后的第一步）铺开 ----
    if ((isChordStart || this.activeChordKey === -1) && (layers.pad ?? 0) > 0) {
      const remainingSteps = isChordStart ? chordLengthSteps : Math.max(4, segment.endStep - posInCycle);
      const chordSeconds = remainingSteps * stepDur;
      this.playPadChord(segment, chordSeconds, time, energy);
      if ((layers.air ?? 0) > 0) {
        this.playHalo(segment, chordSeconds, time, energy, layers.air ?? 0);
      }
      this.activeChordKey = chordKey;
    } else if (isChordStart) {
      this.activeChordKey = chordKey;
    }

    // ---- 低音：每小节第 1 拍起音，第 3 拍仅在能量较高时轻轻补一下 ----
    if ((layers.bass ?? 0) > 0) {
      const bassRoot = clampMidi(segment.rootMidi - 12, 28, 57);
      if (stepInBar === 0) {
        this.playBass(bassRoot, time, stepDur * 6.2, 0.4 * (0.75 + 0.25 * energy));
      } else if (stepInBar === 8 && energy > 0.5) {
        this.playBass(bassRoot, time, stepDur * 4.5, 0.24 * (0.7 + 0.3 * energy));
      } else if (stepInBar === 14 && energy > 0.88) {
        const passing = clampMidi(bassRoot + 7, 28, 60);
        this.playBass(passing, time, stepDur * 2.2, 0.15);
      }
    }

    // ---- 拨弦琶音：八分音符为骨架、低概率出现；只有高潮才补十六分经过音 ----
    if ((layers.arp ?? 0) > 0) {
      const pattern = score.arpPattern ?? [0, 2, 1, 3];
      const isEighth = stepInBar % 2 === 0;
      const probability = isEighth
        ? (0.14 + 0.36 * energy) * (breath ? 0.35 : 1)
        : Math.max(0, energy - 0.72) * 0.5 * (breath ? 0.25 : 1);
      if (this.rng() < probability) {
        const patternIndex = pattern[step % pattern.length] ?? 0;
        const toneCount = segment.tones.length;
        const octave = Math.floor(patternIndex / toneCount);
        const midi = segment.tones[patternIndex % toneCount] + 12 * octave + 12;
        const accent =
          stepInBar === 0
            ? 1
            : stepInBar % 4 === 0
              ? 0.82
              : isEighth
                ? 0.64
                : 0.46;
        const jitter = (this.rng() - 0.5) * 0.012;
        this.playPluck(
          midi,
          time + Math.max(0, jitter),
          0.24 * accent * (0.7 + 0.3 * energy),
          0.5 + 0.4 * energy,
        );
      }
    }

    // ---- 钟琴旋律：稀疏出现，并把旋律音吸附到当前和弦音，避免与和声打架 ----
    if ((layers.bell ?? 0) > 0 && score.melody && score.melody.length > 0) {
      const probability =
        stepInBar === 0
          ? (0.2 + 0.32 * energy) * (breath ? 0.5 : 1)
          : stepInBar === 8
            ? (0.03 + 0.18 * energy) * (breath ? 0.5 : 1)
            : stepInBar === 12 && energy > 0.88
              ? 0.1
              : 0;
      if (probability > 0 && this.rng() < probability) {
        const degree = score.melody[this.melodyCursor % score.melody.length];
        this.melodyCursor += 1;
        const target = degreeToMidi(score.rootMidi + 12, score.scale, degree);
        const midi = this.snapToChordTone(target, segment.tones);
        const humanize = (this.rng() - 0.5) * 0.02;
        this.playBell(midi, time + Math.max(0, humanize), 0.2 * (0.7 + 0.3 * energy));
      }
    }

    // ---- 心跳脉冲：两拍一组 lub-dub，高能量时双组 ----
    if ((layers.pulse ?? 0) > 0) {
      if (stepInBar === 0) {
        this.playPulse(time, 0.62 * (0.6 + 0.4 * energy), 1);
      } else if (stepInBar === 3) {
        this.playPulse(time, 0.4 * (0.6 + 0.4 * energy), 0.86);
      } else if (energy > 0.7 && stepInBar === 8) {
        this.playPulse(time, 0.42 * energy, 1);
      } else if (energy > 0.7 && stepInBar === 11) {
        this.playPulse(time, 0.28 * energy, 0.86);
      }
    }
  }

  /** 把旋律音吸附到当前和弦音（允许跨八度），保证钟琴永远落在协和音上 */
  private snapToChordTone(midi: number, tones: number[]): number {
    let best = midi;
    let bestDistance = Infinity;
    for (let octave = -1; octave <= 2; octave += 1) {
      for (const tone of tones) {
        const candidate = tone + octave * 12;
        const distance = Math.abs(candidate - midi);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = candidate;
        }
      }
    }
    return best;
  }

  // ---- 声部合成 ----

  /** 铺底：按音色表决定波形与截止；三角/正弦为底，慢起慢落，双低通压掉锯齿毛刺 */
  private playPadChord(segment: ChordSegment, duration: number, time: number, energy: number): void {
    const ctx = this.context;
    const bus = this.buses?.pad;
    if (!ctx || !bus) return;

    const pad = this.timbre.pad;
    const tones = segment.tones;
    const allVoices = [
      // 低八度声部不低于 G2（98Hz），避免超低频嗡鸣让人静不下来
      { midi: Math.max(43, tones[0] - 12), gain: 0.085 },
      { midi: tones[0], gain: 0.072 },
      { midi: tones[1] ?? tones[0] + 7, gain: 0.062 },
      { midi: tones[2] ?? tones[0] + 12, gain: 0.05 },
    ];
    const voices = allVoices.slice(0, Math.max(2, Math.min(4, pad.voices)));
    if (energy > 0.82 && voices.length >= 4) {
      voices.push({ midi: tones[tones.length - 1] + 12, gain: 0.016 * energy });
    }

    const attack = Math.min(1.9, Math.max(0.5, duration * 0.34 * pad.attackScale));
    const release = 1.8;
    const sustainUntil = time + Math.max(attack + 0.1, duration - 0.12);
    const stopAt = sustainUntil + release + 0.1;
    const cutoff = pad.cutoffBase + energy * pad.cutoffRange;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = pad.q;
    filter.frequency.setValueAtTime(cutoff * 0.55, time);
    filter.frequency.linearRampToValueAtTime(cutoff, time + attack);
    filter.frequency.linearRampToValueAtTime(cutoff * 0.78, sustainUntil);
    // 第二级低通拉开斜率，把锯齿谐波压得更干净
    const filter2 = ctx.createBiquadFilter();
    filter2.type = 'lowpass';
    filter2.Q.value = 0.4;
    filter2.frequency.setValueAtTime(cutoff * 1.5, time);
    filter2.frequency.linearRampToValueAtTime(cutoff * 2.1, time + attack);
    filter2.frequency.linearRampToValueAtTime(cutoff * 1.6, sustainUntil);
    filter.connect(filter2);
    filter2.connect(bus);

    for (const voice of voices) {
      const freq = midiToFreq(voice.midi);
      const gain = ctx.createGain();
      const peak = voice.gain * pad.gain;
      gain.gain.setValueAtTime(MIN_GAIN, time);
      gain.gain.linearRampToValueAtTime(peak, time + attack);
      gain.gain.setValueAtTime(peak, sustainUntil);
      gain.gain.exponentialRampToValueAtTime(MIN_GAIN, stopAt);
      gain.connect(filter);

      // 主振荡器 + 副振荡器（副波形以 0.45 增益叠加，避免锯齿声部过重）
      const altGain = ctx.createGain();
      altGain.gain.value = 0.45;
      altGain.connect(gain);

      const oscA = ctx.createOscillator();
      oscA.type = pad.wave;
      oscA.frequency.value = freq;
      oscA.detune.value = -pad.detune + (this.rng() - 0.5) * 3;
      oscA.connect(gain);
      oscA.start(time);
      oscA.stop(stopAt + 0.05);

      const oscB = ctx.createOscillator();
      oscB.type = pad.altWave;
      oscB.frequency.value = freq;
      oscB.detune.value = pad.detune + (this.rng() - 0.5) * 3;
      oscB.connect(altGain);
      oscB.start(time);
      oscB.stop(stopAt + 0.05);

      oscB.onended = () => {
        oscA.disconnect();
        oscB.disconnect();
        altGain.disconnect();
        gain.disconnect();
      };
    }

    // 整组声部结束后再断开滤波器；定时器按音频时钟的剩余时长换算
    const cleanupDelay = Math.max(0, (stopAt - ctx.currentTime) * 1000) + 300;
    window.setTimeout(() => {
      filter.disconnect();
      filter2.disconnect();
    }, cleanupDelay);
  }

  /**
   * 空气光晕：v29 起不用任何噪声。用两条极低电平的正弦长音（和弦五度 + 高八度）
   * 做「空气感」——有音高、慢起慢落、不产生嘶声。
   */
  private playHalo(
    segment: ChordSegment,
    duration: number,
    time: number,
    energy: number,
    level: number,
  ): void {
    const ctx = this.context;
    const bus = this.buses?.air;
    if (!ctx || !bus || level <= 0) return;

    const tones = segment.tones;
    const root = tones[Math.min(1, tones.length - 1)] + 12;
    const fifth = tones[Math.min(2, tones.length - 1)] + 12;
    const peak = 0.11 * level * (0.6 + 0.4 * energy);
    const attack = Math.min(3.2, Math.max(1.6, duration * 0.45));
    const release = 2.2;
    const sustainUntil = time + Math.max(attack + 0.1, duration - 0.1);
    const stopAt = sustainUntil + release + 0.1;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    filter.Q.value = 0.4;
    filter.connect(bus);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + attack);
    gain.gain.setValueAtTime(peak, sustainUntil);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, stopAt);
    gain.connect(filter);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = midiToFreq(root);
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = midiToFreq(fifth);
    oscB.detune.value = 3;
    const gB = ctx.createGain();
    gB.gain.value = 0.55;
    oscA.connect(gain);
    oscB.connect(gB);
    gB.connect(gain);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(stopAt + 0.05);
    oscB.stop(stopAt + 0.05);
    oscB.onended = () => {
      oscA.disconnect();
      oscB.disconnect();
      gB.disconnect();
      gain.disconnect();
      filter.disconnect();
    };
  }

  /** 低音：正弦 + 三角副音，低通压掉高频毛刺，长衰减 */
  private playBass(midi: number, time: number, duration: number, peak: number): void {
    const ctx = this.context;
    const bus = this.buses?.bass;
    if (!ctx || !bus) return;

    const bass = this.timbre.bass;
    const freq = midiToFreq(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.min(bass.cutoffMax, Math.max(160, freq * 4.2));
    filter.Q.value = 0.5;
    filter.connect(bus);

    const gain = ctx.createGain();
    const end = time + duration;
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.035);
    gain.gain.exponentialRampToValueAtTime(Math.max(MIN_GAIN, peak * 0.45), time + duration * 0.55);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, end);
    gain.connect(filter);

    const oscA = ctx.createOscillator();
    oscA.type = bass.wave;
    oscA.frequency.value = freq;
    const oscB = ctx.createOscillator();
    oscB.type = bass.subWave;
    oscB.frequency.value = freq;
    oscB.detune.value = 4;
    const subGain = ctx.createGain();
    subGain.gain.value = bass.subGain;
    oscA.connect(gain);
    oscB.connect(subGain);
    subGain.connect(gain);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(end + 0.05);
    oscB.stop(end + 0.05);
    oscA.onended = () => {
      oscA.disconnect();
      oscB.disconnect();
      subGain.disconnect();
      gain.disconnect();
      filter.disconnect();
    };
  }

  /** 拨弦：按音色表决定波形与泛音，滤波包络从亮到暗，快速衰减 */
  private playPluck(midi: number, time: number, peak: number, brightness: number): void {
    const ctx = this.context;
    const bus = this.buses?.arp;
    if (!ctx || !bus) return;

    const pluck = this.timbre.pluck;
    const freq = midiToFreq(midi);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = pluck.q;
    const openHz = pluck.openHz + pluck.brightnessHz * brightness;
    filter.frequency.setValueAtTime(openHz, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(380, openHz * 0.26), time + 0.22);
    filter.connect(bus);

    const gain = ctx.createGain();
    const decay = pluck.decay;
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + decay);
    gain.connect(filter);

    const body = ctx.createOscillator();
    body.type = pluck.wave;
    body.frequency.value = freq;
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * pluck.harmonicRatio;
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = pluck.harmonicGain;
    body.connect(gain);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(gain);

    const end = time + decay + 0.05;
    body.start(time);
    shimmer.start(time);
    body.stop(end);
    shimmer.stop(end);
    body.onended = () => {
      body.disconnect();
      shimmer.disconnect();
      shimmerGain.disconnect();
      gain.disconnect();
      filter.disconnect();
    };
  }

  /** 钟琴：正弦载波 + 整数比 FM 击点 + 泛音，长衰减 */
  private playBell(midi: number, time: number, peak: number): void {
    const ctx = this.context;
    const bus = this.buses?.bell;
    if (!ctx || !bus) return;

    const bell = this.timbre.bell;
    const freq = midiToFreq(midi);
    const decay = bell.decay;
    const scaledPeak = peak * bell.level;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(scaledPeak, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + decay);
    gain.connect(bus);

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.value = freq;

    // FM 击点：整数比调制、低指数快速归零，给钟琴一点金属的「叮」而不刺耳
    const modulator = ctx.createOscillator();
    modulator.type = 'sine';
    modulator.frequency.value = freq * bell.ratio;
    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(freq * bell.index, time);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.015, time + bell.indexDecay);
    modulator.connect(modGain);
    modGain.connect(carrier.frequency);

    const partial = ctx.createOscillator();
    partial.type = 'sine';
    partial.frequency.value = freq * bell.partialRatio;
    const partialGain = ctx.createGain();
    partialGain.gain.setValueAtTime(scaledPeak * bell.partialGain, time);
    partialGain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + decay * 0.42);

    carrier.connect(gain);
    partial.connect(partialGain);
    partialGain.connect(gain);

    const end = time + decay + 0.05;
    carrier.start(time);
    modulator.start(time);
    partial.start(time);
    carrier.stop(end);
    modulator.stop(end);
    partial.stop(end);
    carrier.onended = () => {
      carrier.disconnect();
      modulator.disconnect();
      modGain.disconnect();
      partial.disconnect();
      partialGain.disconnect();
      gain.disconnect();
    };
  }

  /** 心跳脉冲：低频正弦从 58Hz 滑到 40Hz，极快衰减 */
  private playPulse(time: number, peak: number, pitchScale: number): void {
    const ctx = this.context;
    const bus = this.buses?.pulse;
    if (!ctx || !bus) return;

    const pulse = this.timbre.pulse;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const base = pulse.freq * pitchScale;
    osc.frequency.setValueAtTime(base, time);
    osc.frequency.exponentialRampToValueAtTime(base * pulse.drop, time + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + pulse.decay);

    osc.connect(gain);
    gain.connect(bus);
    osc.start(time);
    osc.stop(time + pulse.decay + 0.04);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  // ---- 画面事件音效 ----

  /** 露珠坠落：短促上行滑音的气泡「嘀嗒」 */
  private playDewDrop(time: number, strength: number): void {
    const ctx = this.context;
    const master = this.transportGain;
    if (!ctx || !master) return;

    const base = 620 + this.rng() * 340;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, time);
    osc.frequency.exponentialRampToValueAtTime(base * 1.85, time + 0.055);

    const gain = ctx.createGain();
    const peak = 0.075 * strength;
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.24);

    osc.connect(gain);
    gain.connect(master);
    if (this.reverb) gain.connect(this.reverb);

    osc.start(time);
    osc.stop(time + 0.3);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** 花瓣离枝：v29 起不用噪声——两条下行正弦轻滑，模拟一口气流掠过，柔和不刺耳 */
  private playPetalFlutter(time: number, strength: number): void {
    const ctx = this.context;
    const master = this.transportGain;
    if (!ctx || !master) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.5;

    const gain = ctx.createGain();
    const peak = 0.032 * strength;
    gain.gain.setValueAtTime(MIN_GAIN, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.12);
    gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.6);
    filter.connect(gain);
    gain.connect(master);
    if (this.reverb) gain.connect(this.reverb);

    const end = time + 0.68;
    const voices: Array<{ from: number; to: number; level: number }> = [
      { from: 520, to: 360, level: 1 },
      { from: 780, to: 540, level: 0.5 },
    ];
    const oscillators: OscillatorNode[] = [];
    const levelGains: GainNode[] = [];
    for (const voice of voices) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(voice.from, time);
      osc.frequency.exponentialRampToValueAtTime(voice.to, time + 0.55);
      const level = ctx.createGain();
      level.gain.value = voice.level;
      osc.connect(level);
      level.connect(filter);
      osc.start(time);
      osc.stop(end);
      oscillators.push(osc);
      levelGains.push(level);
    }
    oscillators[1].onended = () => {
      oscillators.forEach((osc) => osc.disconnect());
      levelGains.forEach((node) => node.disconnect());
      filter.disconnect();
      gain.disconnect();
    };
  }

  /** 清音：取当前和弦的高音区钟琴音 */
  private playChime(time: number, strength: number): void {
    if (!this.score) return;
    const segment = this.segmentAt(this.stepCursor);
    const tones = segment.tones;
    const midi = tones[tones.length - 1] + 12;
    this.playBell(midi, time, 0.12 * strength);
  }
}
