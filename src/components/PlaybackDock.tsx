import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import type { EngineHost } from '../engine/EngineHost';
import type { TimelinePhase } from '../types/effect';
import { clamp } from '../utils/math';

interface PlaybackDockProps {
  host: EngineHost | null;
  onFallbackPurePreview: () => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;

/**
 * 底部纯粹播放与时间轴控制条（Playback & Timeline Transport）：
 * 与右上角“参数设置面板”彻底解耦，仅保留时间轴进度条与圆形媒体播放控制组，
 * 高频进度更新通过 DOM Ref 直写，保证 60fps 渲染与零 React 抖动。
 */
export function PlaybackDock({ host, onFallbackPurePreview }: PlaybackDockProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [loop, setLoop] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [duration, setDuration] = useState(12);
  const [phases, setPhases] = useState<TimelinePhase[]>([]);
  const [activePhaseId, setActivePhaseId] = useState('');
  const [activePhaseLabel, setActivePhaseLabel] = useState('主态演化');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);
  const hostRef = useRef<EngineHost | null>(host);
  hostRef.current = host;

  useEffect(() => {
    if (!host) return;

    return host.subscribeTimeline((snap) => {
      const pct = `${(snap.progress * 100).toFixed(3)}%`;
      if (fillRef.current) fillRef.current.style.width = pct;
      if (thumbRef.current) thumbRef.current.style.left = pct;
      if (timeTextRef.current) {
        timeTextRef.current.textContent = `${snap.currentTime.toFixed(1)}s / ${snap.duration.toFixed(0)}s`;
      }

      setIsPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));
      setLoop((prev) => (prev === snap.loop ? prev : snap.loop));
      setPlaybackRate((prev) => (prev === snap.playbackRate ? prev : snap.playbackRate));
      setDuration((prev) => (prev === snap.duration ? prev : snap.duration));
      setActivePhaseId((prev) => (prev === snap.activePhaseId ? prev : snap.activePhaseId));
      setActivePhaseLabel((prev) =>
        prev === snap.activePhaseLabel ? prev : snap.activePhaseLabel,
      );
      setPhases((prev) => (prev === snap.phases ? prev : snap.phases));
    });
  }, [host]);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const seekAtClientX = (clientX: number) => {
    if (!trackRef.current || !hostRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    hostRef.current.seekTimelineProgress(ratio);
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!isScrubbingRef.current) return;
      seekAtClientX(e.clientX);
    };
    const handlePointerUp = () => {
      isScrubbingRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleTrackPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isScrubbingRef.current = true;
    seekAtClientX(e.clientX);
  };

  const handleCycleRate = () => {
    if (!host) return;
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    host.setPlaybackRate(nextRate);
  };

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        onFallbackPurePreview();
      }
    } catch {
      // iFrame 权限受限时优雅降级为纯净无 HUD 预览
      onFallbackPurePreview();
    }
  };

  const circularBtnBase =
    'inline-flex items-center justify-center rounded-full border border-white/14 text-zinc-100 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 active:scale-95 shrink-0';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-3 sm:px-6">
      {/* 单行拉长影院级时间轴播放条：左侧播控 + 中间自适应长进度条 + 右侧循环/倍速/全屏 */}
      <div className="pointer-events-auto flex w-full max-w-[920px] items-center gap-3 rounded-full border border-white/12 bg-[#0b0c13]/90 px-2.5 py-2 shadow-[0_16px_42px_rgba(0,0,0,0.62)] sm:gap-4 sm:px-3.5">
        {/* 左侧核心播控：播放/暂停 + 重播 */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title={isPlaying ? '暂停动效 (Space)' : '播放动效 (Space)'}
            aria-label={isPlaying ? '暂停' : '播放'}
            onClick={() => host?.togglePlay()}
            className={`${circularBtnBase} h-9 w-9 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.22),rgba(24,27,36,0.94))] hover:border-white/35 hover:scale-105`}
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
            )}
          </button>

          <button
            type="button"
            title="从 0.0s 重播开场"
            aria-label="重播"
            onClick={() => host?.restartTimeline()}
            className={`${circularBtnBase} h-8 w-8 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.15),rgba(22,25,33,0.92))] hover:border-white/30 hover:scale-105`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* 中间弹性拉长进度条：单行分幕导航 + 60fps 进度轨道 + 时刻读数 */}
        <div className="min-w-0 flex-1 px-0.5">
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] leading-none">
            {/* 小屏显示当前幕名称，桌面端展示完整四幕（无重复前缀） */}
            <span className="font-medium text-rose-300 truncate sm:hidden">
              {activePhaseLabel}
            </span>

            {phases.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 overflow-hidden text-zinc-500">
                {phases.map((phase, idx) => {
                  const isCurrent = phase.id === activePhaseId;
                  return (
                    <span key={phase.id} className="inline-flex items-center gap-1.5 shrink-0">
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => host?.seekTimelineProgress(phase.start + 0.001)}
                        className={`transition-colors cursor-pointer whitespace-nowrap ${
                          isCurrent
                            ? 'font-semibold text-rose-300'
                            : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        {phase.label}
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <span
              ref={timeTextRef}
              className="font-mono text-[11px] tabular-nums text-zinc-400 whitespace-nowrap shrink-0 ml-auto"
            >
              0.0s / {duration.toFixed(0)}s
            </span>
          </div>

          <div
            ref={trackRef}
            role="slider"
            aria-label="三维动效时间轴进度条"
            aria-valuemin={0}
            aria-valuemax={duration}
            tabIndex={0}
            onPointerDown={handleTrackPointerDown}
            className="group relative flex h-3.5 w-full items-center cursor-pointer select-none touch-none"
          >
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/16 transition-all group-hover:h-[5px]">
              <div
                ref={fillRef}
                className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-300"
                style={{ width: '0%' }}
              />
              {phases.slice(1).map((phase) => (
                <span
                  key={phase.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-px bg-[#0b0c13]"
                  style={{ left: `${phase.start * 100}%` }}
                />
              ))}
            </div>
            <div
              ref={thumbRef}
              className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-rose-400 bg-white shadow transition-transform group-hover:scale-125"
              style={{ left: '0%' }}
            />
          </div>
        </div>

        {/* 右侧辅助控制：循环 + 倍速 + 全屏 */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title={loop ? '循环播放中（点击切换为单次播放）' : '单次播放（点击开启循环）'}
            aria-label={loop ? '循环播放' : '单次播放'}
            aria-pressed={loop}
            onClick={() => host?.setLoop(!loop)}
            className={`${circularBtnBase} h-8 w-8 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.15),rgba(22,25,33,0.92))] hover:scale-105 ${
              loop
                ? 'border-rose-400/55 text-rose-200 hover:border-rose-300'
                : 'text-zinc-400 hover:border-white/30 hover:text-zinc-100'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title="切换播放倍速 (0.5x / 1x / 1.5x / 2x)"
            aria-label={`播放倍速 ${playbackRate}x`}
            onClick={handleCycleRate}
            className={`${circularBtnBase} h-8 min-w-[36px] px-2 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.15),rgba(22,25,33,0.92))] font-mono text-[11px] font-semibold tabular-nums hover:border-white/30 hover:scale-105`}
          >
            {playbackRate}x
          </button>

          <button
            type="button"
            title={isFullscreen ? '退出全屏' : '进入全屏视口'}
            aria-label={isFullscreen ? '退出全屏' : '全屏'}
            onClick={() => void handleToggleFullscreen()}
            className={`${circularBtnBase} h-8 w-8 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,0.15),rgba(22,25,33,0.92))] hover:border-white/30 hover:scale-105`}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
