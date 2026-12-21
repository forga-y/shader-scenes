import type { SceneTimelineSpec, TimelinePhase, TimelineSnapshot } from '../types/scene';
import { clamp } from '../utils/math';

export const DEFAULT_TIMELINE_PHASES: TimelinePhase[] = [
  { id: 'gather', label: '聚能入场', start: 0.0, end: 0.25 },
  { id: 'bloom', label: '主态演化', start: 0.25, end: 0.68 },
  { id: 'peak', label: '光能巅峰', start: 0.68, end: 0.88 },
  { id: 'settle', label: '余韵回环', start: 0.88, end: 1.0 },
];

export const DEFAULT_TIMELINE_SPEC: SceneTimelineSpec = {
  duration: 12,
  phases: DEFAULT_TIMELINE_PHASES,
};

/**
 * 统一时间轴控制器：
 * 将 3D 动效与物理真实时钟解耦，提供播放/暂停、倍速、进度拖拽（Seek）、
 * 单次/循环模式切换以及多幕分镜阶段解析，支持暂停状态下精细拖拽检视任意瞬间。
 */
export class TimelineController {
  private isPlaying = true;
  // 默认单次播放：一次「唤醒」演完就停在结尾（火种重新亮起的定格），由用户决定是否重播或切循环；
  // 开场即无限循环会让叙事没有终点，也更容易让人误以为动效在「卡住重播」。
  private loop = false;
  private playbackRate = 1;
  private currentTime = 0;
  private duration: number;
  private phases: TimelinePhase[];
  private listeners = new Set<(snapshot: TimelineSnapshot) => void>();

  constructor(spec: SceneTimelineSpec = DEFAULT_TIMELINE_SPEC, reducedMotion = false) {
    this.duration = Math.max(2, spec.duration);
    this.phases = spec.phases.length > 0 ? spec.phases : DEFAULT_TIMELINE_PHASES;
    if (reducedMotion) {
      // 无障碍减动模式下仍保留时间轴可交互性，默认定格在主态高光帧
      this.isPlaying = false;
      this.currentTime = this.duration * 0.45;
    }
  }

  public configure(spec: SceneTimelineSpec): void {
    this.duration = Math.max(2, spec.duration);
    this.phases = spec.phases.length > 0 ? spec.phases : DEFAULT_TIMELINE_PHASES;
    this.currentTime = clamp(this.currentTime, 0, this.duration);
    this.emit();
  }

  /** 按帧间隔步进时间轴；返回实际推进的时间增量（暂停时为 0） */
  public advance(rawDelta: number): number {
    if (!this.isPlaying) {
      return 0;
    }

    const scaledDelta = rawDelta * this.playbackRate;
    const nextTime = this.currentTime + scaledDelta;

    if (nextTime >= this.duration) {
      if (this.loop) {
        this.currentTime = nextTime % this.duration;
      } else {
        this.currentTime = this.duration;
        this.isPlaying = false;
      }
    } else {
      this.currentTime = nextTime;
    }

    this.emit();
    return scaledDelta;
  }

  public play(): void {
    if (!this.loop && this.currentTime >= this.duration - 0.001) {
      this.currentTime = 0;
    }
    this.isPlaying = true;
    this.emit();
  }

  public pause(): void {
    this.isPlaying = false;
    this.emit();
  }

  public togglePlay(): boolean {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
    return this.isPlaying;
  }

  public restart(): void {
    this.currentTime = 0;
    this.isPlaying = true;
    this.emit();
  }

  public seekByProgress(progress: number): void {
    this.currentTime = clamp(progress, 0, 1) * this.duration;
    this.emit();
  }

  public seekTime(seconds: number): void {
    this.currentTime = clamp(seconds, 0, this.duration);
    this.emit();
  }

  public setPlaybackRate(rate: number): void {
    this.playbackRate = clamp(rate, 0.25, 4);
    this.emit();
  }

  public setLoop(loop: boolean): void {
    this.loop = loop;
    this.emit();
  }

  public getSnapshot(): TimelineSnapshot {
    const progress = this.duration > 0 ? clamp(this.currentTime / this.duration, 0, 1) : 0;
    const activePhase = this.resolvePhase(progress);

    return {
      isPlaying: this.isPlaying,
      currentTime: this.currentTime,
      duration: this.duration,
      progress,
      loop: this.loop,
      playbackRate: this.playbackRate,
      activePhaseId: activePhase.id,
      activePhaseLabel: activePhase.label,
      phases: this.phases,
    };
  }

  public subscribe(listener: (snapshot: TimelineSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public dispose(): void {
    this.listeners.clear();
  }

  private resolvePhase(progress: number): TimelinePhase {
    for (let i = 0; i < this.phases.length; i += 1) {
      const phase = this.phases[i];
      if (progress >= phase.start && (progress < phase.end || i === this.phases.length - 1)) {
        return phase;
      }
    }
    return this.phases[0];
  }

  private emit(): void {
    if (this.listeners.size === 0) return;
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
