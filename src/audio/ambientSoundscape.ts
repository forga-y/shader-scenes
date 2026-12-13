import type { EffectCategory } from '../types/effect';

export interface AmbientProfile {
  root: number;
  fifth: number;
  octave: number;
  filterHz: number;
  windHz: number;
  windLevel: number;
  chimeNotes: number[];
  /** 钟声间隔区间（毫秒）。留空用默认 7000–15000。 */
  chimeDelay?: [number, number];
  /** 单次钟声峰值增益。留空用默认 0.035。 */
  chimeLevel?: number;
  /** 钟声衰减时长（秒）。留空用默认 4.4。 */
  chimeDecay?: number;
}

const CATEGORY_PROFILES: Record<EffectCategory, AmbientProfile> = {
  botanical: {
    root: 110,
    fifth: 164.81,
    octave: 220,
    filterHz: 760,
    windHz: 420,
    windLevel: 0.018,
    chimeNotes: [440, 523.25, 659.25, 783.99],
  },
  shader: {
    root: 146.83,
    fifth: 220,
    octave: 293.66,
    filterHz: 1080,
    windHz: 560,
    windLevel: 0.014,
    chimeNotes: [587.33, 739.99, 880, 1174.66],
  },
  optics: {
    root: 196,
    fifth: 293.66,
    octave: 392,
    filterHz: 1500,
    windHz: 720,
    windLevel: 0.01,
    chimeNotes: [783.99, 987.77, 1174.66, 1567.98],
  },
  particles: {
    root: 130.81,
    fifth: 196,
    octave: 261.63,
    filterHz: 960,
    windHz: 480,
    windLevel: 0.016,
    chimeNotes: [523.25, 659.25, 783.99, 1046.5],
  },
};

const SITE_PROFILE: AmbientProfile = {
  root: 98,
  fifth: 146.83,
  octave: 196,
  filterHz: 680,
  windHz: 360,
  windLevel: 0.012,
  chimeNotes: [392, 493.88, 587.33, 783.99],
};

const EFFECT_PROFILE_OVERRIDES: Record<string, Partial<AmbientProfile>> = {
  'peony-glow': {
    // 冷夜独花：以 D 小调空五度为底（D2/A2/D3），刻意不放入三音，
    // 避免出现明确的“大/小调情绪”，留下悬而未决的漂浮感。
    root: 73.42,
    fifth: 110,
    octave: 146.83,
    // 低通压到 520Hz，高频几乎全被吃掉，声音退到画面后景。
    filterHz: 520,
    windHz: 300,
    // 风噪降到 0.009：夜里的空气是几乎静止的，只有极轻的气流。
    windLevel: 0.009,
    // 钟声取 A 小调五声（A C E G），去掉明亮的大三度，
    // 频率整体下移一个八度，听感更像远处水珠落地而非风铃。
    chimeNotes: [220, 261.63, 329.63, 392],
    // 间隔拉长到 11–23 秒：稀疏到“几乎以为是错觉”，正是氛围的关键。
    chimeDelay: [11000, 23000],
    chimeLevel: 0.022,
    chimeDecay: 6.2,
  },
  'silk-wave': {
    root: 146.83,
    fifth: 220,
    octave: 293.66,
    filterHz: 1120,
    windHz: 560,
    windLevel: 0.012,
    chimeNotes: [587.33, 739.99, 880, 1174.66],
  },
  'crystal-lotus': {
    root: 196,
    fifth: 293.66,
    octave: 392,
    filterHz: 1600,
    windHz: 720,
    windLevel: 0.007,
    chimeNotes: [783.99, 987.77, 1174.66, 1567.98],
  },
  'tiger-awakening': {
    root: 98,
    fifth: 146.83,
    octave: 196,
    filterHz: 620,
    windHz: 300,
    windLevel: 0.01,
    chimeNotes: [392, 493.88, 587.33, 783.99],
  },
  'vesper-bloom': {
    root: 110,
    fifth: 164.81,
    octave: 220,
    filterHz: 700,
    windHz: 380,
    windLevel: 0.02,
    chimeNotes: [440, 554.37, 659.25, 880],
  },
  'memory-tree': {
    root: 146.83,
    fifth: 220,
    octave: 293.66,
    filterHz: 900,
    windHz: 460,
    windLevel: 0.014,
    chimeNotes: [587.33, 698.46, 880, 1046.5],
  },
  'plum-rain': {
    root: 196,
    fifth: 293.66,
    octave: 392,
    filterHz: 1000,
    windHz: 520,
    windLevel: 0.012,
    chimeNotes: [783.99, 880, 1046.5, 1174.66],
  },
  'particle-fountain': {
    root: 130.81,
    fifth: 196,
    octave: 261.63,
    filterHz: 1100,
    windHz: 480,
    windLevel: 0.016,
    chimeNotes: [523.25, 659.25, 783.99, 1046.5],
  },
  'nocturnal-wings': {
    root: 146.83,
    fifth: 220,
    octave: 293.66,
    filterHz: 680,
    windHz: 340,
    windLevel: 0.01,
    chimeNotes: [587.33, 739.99, 880, 1174.66],
  },
  'garden-of-light': {
    root: 174.61,
    fifth: 261.63,
    octave: 349.23,
    filterHz: 1250,
    windHz: 540,
    windLevel: 0.014,
    chimeNotes: [698.46, 880, 1046.5, 1396.91],
  },
};

export function getAmbientProfile(
  category: EffectCategory,
  effectId?: string,
): AmbientProfile {
  const base = CATEGORY_PROFILES[category];
  const override = effectId ? EFFECT_PROFILE_OVERRIDES[effectId] : undefined;
  return override ? { ...base, ...override } : base;
}

/** 首页 / 详情 / 工程说明等非视口页面的共享氛围 */
export function getSiteAmbientProfile(): AmbientProfile {
  return SITE_PROFILE;
}

const STORAGE_KEY = 'luminaria:ambient-audio';
const VOLUME_STORAGE_KEY = 'luminaria:ambient-volume';
const MAX_MASTER_GAIN = 0.26;
const DEFAULT_VOLUME = 0.7;

function readStoredAudioEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function storeAudioEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 隐私模式不可写时仅当前会话生效。
  }
}

export function readInitialAudioVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw === null ? DEFAULT_VOLUME : Number(raw);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function storeAudioVolume(volume: number): void {
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
  } catch {
    // 隐私模式不可写时仅当前会话生效。
  }
}

export function isAudioSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined';
}

/** 读取阶段供 hook 初始化；未支持音频时返回 false */
export function readInitialAudioEnabled(): boolean {
  return isAudioSupported() && readStoredAudioEnabled();
}

function createReverbImpulse(context: AudioContext, seconds = 3.2): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  const dataL = buffer.getChannelData(0);
  const dataR = buffer.getChannelData(1);
  for (let i = 0; i < length; i += 1) {
    const decay = Math.pow(1 - i / length, 2.7);
    dataL[i] = (Math.random() * 2 - 1) * decay;
    dataR[i] = (Math.random() * 2 - 1) * decay;
  }
  return buffer;
}

/**
 * 程序化环境声：低频持续音垫 + 风噪 + 稀疏钟声。
 * 零音频素材依赖；只在用户开启后创建 AudioContext，离开视口即销毁。
 */
export class AmbientSoundscape {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padBus: GainNode | null = null;
  private padOscillators: OscillatorNode[] = [];
  private padGains: GainNode[] = [];
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private modulators: OscillatorNode[] = [];
  private chimeTimer: number | null = null;
  private enabled = false;
  private volume = 0.7;
  private profile: AmbientProfile = getAmbientProfile('botanical');

  public setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.context && this.master && this.enabled) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(MAX_MASTER_GAIN * this.volume, now, 0.12);
    }
  }

  public async enable(): Promise<boolean> {
    if (this.enabled) return true;
    if (!this.context) this.build();
    if (!this.context || !this.master) return false;

    try {
      await this.context.resume();
    } catch {
      return false;
    }
    if (this.context.state !== 'running') return false;

    this.enabled = true;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(MAX_MASTER_GAIN * this.volume, now, 1.1);
    this.scheduleChime();
    return true;
  }

  public disable(): void {
    this.enabled = false;
    this.clearChime();
    if (this.context && this.master) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0, now, 0.7);
    }
  }

  public setProfile(profile: AmbientProfile): void {
    this.profile = profile;
    if (!this.context) return;
    const now = this.context.currentTime;
    const frequencies = [profile.root, profile.fifth, profile.octave];

    this.padOscillators.forEach((oscillator, index) => {
      const target = frequencies[index] ?? profile.root;
      oscillator.frequency.setTargetAtTime(target, now, 1.6);
    });
    this.padFilter?.frequency.setTargetAtTime(profile.filterHz, now, 2.2);
    this.windGain?.gain.setTargetAtTime(profile.windLevel, now, 2.2);
  }

  public dispose(): void {
    this.disable();
    this.clearChime();
    this.context?.close().catch(() => undefined);
    this.context = null;
    this.master = null;
    this.padFilter = null;
    this.padBus = null;
    this.padOscillators = [];
    this.padGains = [];
    this.windSource = null;
    this.windGain = null;
    this.convolver = null;
    this.modulators = [];
  }

  private build(): void {
    if (this.context) return;
    if (!isAudioSupported()) return;

    try {
      const context = new window.AudioContext();
      const master = context.createGain();
      master.gain.value = 0;

      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.06;
      compressor.release.value = 0.4;

      master.connect(compressor);
      compressor.connect(context.destination);

      const convolver = context.createConvolver();
      convolver.buffer = createReverbImpulse(context);
      const wet = context.createGain();
      wet.gain.value = 0.28;
      convolver.connect(wet);
      wet.connect(master);

      const padFilter = context.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = this.profile.filterHz;
      padFilter.Q.value = 0.55;

      const padBus = context.createGain();
      padBus.gain.value = 0.09;
      padFilter.connect(padBus);
      padBus.connect(master);
      padBus.connect(convolver);

      const padFrequencies = [this.profile.root, this.profile.fifth, this.profile.octave];
      padFrequencies.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        oscillator.type = index === 2 ? 'triangle' : 'sine';
        oscillator.frequency.value = frequency;
        oscillator.detune.value = index === 1 ? 3 : index === 2 ? -4 : 0;

        const gain = context.createGain();
        gain.gain.value = index === 0 ? 0.09 : index === 1 ? 0.055 : 0.035;
        oscillator.connect(gain);
        gain.connect(padFilter);
        oscillator.start();

        this.padOscillators.push(oscillator);
        this.padGains.push(gain);
      });

      const padLfo = context.createOscillator();
      padLfo.frequency.value = 0.045;
      const padLfoGain = context.createGain();
      padLfoGain.gain.value = 110;
      padLfo.connect(padLfoGain);
      padLfoGain.connect(padFilter.frequency);
      padLfo.start();
      this.modulators.push(padLfo);

      const noiseBuffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
      const noiseData = noiseBuffer.getChannelData(0);
      for (let i = 0; i < noiseData.length; i += 1) {
        noiseData[i] = Math.random() * 2 - 1;
      }
      const windSource = context.createBufferSource();
      windSource.buffer = noiseBuffer;
      windSource.loop = true;

      const windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = this.profile.windHz;
      windFilter.Q.value = 0.62;

      const windGain = context.createGain();
      windGain.gain.value = this.profile.windLevel;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windGain.connect(convolver);
      windSource.start();

      const windLfo = context.createOscillator();
      windLfo.frequency.value = 0.067;
      const windLfoGain = context.createGain();
      windLfoGain.gain.value = this.profile.windLevel * 0.45;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windGain.gain);
      windLfo.start();
      this.modulators.push(windLfo);

      this.context = context;
      this.master = master;
      this.padFilter = padFilter;
      this.padBus = padBus;
      this.windSource = windSource;
      this.windGain = windGain;
      this.convolver = convolver;
    } catch {
      this.context = null;
      this.master = null;
    }
  }

  private scheduleChime(): void {
    this.clearChime();
    if (!this.enabled || !this.context) return;
    const [minDelay, maxDelay] = this.profile.chimeDelay ?? [7000, 15000];
    const delay = minDelay + Math.random() * Math.max(0, maxDelay - minDelay);
    this.chimeTimer = window.setTimeout(() => {
      this.playChime();
      this.scheduleChime();
    }, delay);
  }

  private playChime(): void {
    if (!this.context || !this.master) return;
    const context = this.context;
    const now = context.currentTime;
    const notes = this.profile.chimeNotes;
    const frequency = notes[Math.floor(Math.random() * notes.length)] ?? notes[0];

    const oscillator = context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;

    const peak = this.profile.chimeLevel ?? 0.035;
    const decay = this.profile.chimeDecay ?? 4.4;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    oscillator.connect(gain);
    gain.connect(this.master);
    if (this.convolver) gain.connect(this.convolver);

    oscillator.start(now);
    oscillator.stop(now + decay + 0.1);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  private clearChime(): void {
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
  }
}
