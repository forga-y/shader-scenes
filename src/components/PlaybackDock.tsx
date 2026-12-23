import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowRightToLine,
  CaptionsOff,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAmbientAudio } from '../audio/AmbientAudioProvider';
import type { EngineHost } from '../engine/EngineHost';
import type { TimelinePhase } from '../types/scene';
import { clamp } from '../utils/math';

interface PlaybackDockProps {
  host: EngineHost | null;
  focusMode: boolean;
  settingsOpen: boolean;
  onToggleFocus: () => void;
  subtitlesVisible: boolean;
  onToggleSubtitles: () => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;

/**
 * 底部播放条：媒体播放器语汇，平板化的磨砂 HUD。
 * 没有径向渐变、投影和 scale 按压反馈；状态只靠颜色与 1px 边界表达。
 */
export function PlaybackDock({
  host,
  focusMode,
  settingsOpen,
  onToggleFocus,
  subtitlesVisible,
  onToggleSubtitles,
}: PlaybackDockProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [loop, setLoop] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [duration, setDuration] = useState(12);
  const [phases, setPhases] = useState<TimelinePhase[]>([]);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const {
    enabled: audioEnabled,
    supported: audioSupported,
    toggle: toggleAudio,
    volume,
    setVolume,
  } = useAmbientAudio();

  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const isScrubbingRef = useRef(false);
  const hostRef = useRef<EngineHost | null>(host);
  hostRef.current = host;
  const volumeRef = useRef<HTMLDivElement | null>(null);
  const volumeCloseTimerRef = useRef<number | null>(null);
  const volumeDraggingRef = useRef(false);

  const openVolume = () => {
    if (volumeCloseTimerRef.current !== null) {
      window.clearTimeout(volumeCloseTimerRef.current);
      volumeCloseTimerRef.current = null;
    }
    setVolumeOpen(true);
  };

  const closeVolumeSoon = () => {
    if (volumeDraggingRef.current) return;
    if (volumeCloseTimerRef.current !== null) window.clearTimeout(volumeCloseTimerRef.current);
    volumeCloseTimerRef.current = window.setTimeout(() => {
      volumeCloseTimerRef.current = null;
      setVolumeOpen(false);
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (volumeCloseTimerRef.current !== null) window.clearTimeout(volumeCloseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!host) return;

    return host.subscribeTimeline((snap) => {
      const pct = `${(snap.progress * 100).toFixed(3)}%`;
      // 填充用整条轨道宽度的单色阶渐变 + clip-path 裁切：每个时刻位置的颜色固定，
      // 不会因为进度条变长而把色板渐变压缩/拉伸。
      if (fillRef.current) {
        fillRef.current.style.clipPath = `inset(0 ${((1 - snap.progress) * 100).toFixed(3)}% 0 0)`;
      }
      if (thumbRef.current) thumbRef.current.style.left = pct;
      if (timeTextRef.current) {
        timeTextRef.current.textContent = `${snap.currentTime.toFixed(1)}s / ${snap.duration.toFixed(0)}s`;
      }

      setIsPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));
      setLoop((prev) => (prev === snap.loop ? prev : snap.loop));
      setPlaybackRate((prev) => (prev === snap.playbackRate ? prev : snap.playbackRate));
      setDuration((prev) => (prev === snap.duration ? prev : snap.duration));
      setPhases((prev) => (prev === snap.phases ? prev : snap.phases));
    });
  }, [host]);

  const seekAtClientX = (clientX: number) => {
    if (!trackRef.current || !hostRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    hostRef.current.seekTimelineProgress(ratio);
  };

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (!isScrubbingRef.current) return;
      seekAtClientX(event.clientX);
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

  const handleTrackPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    isScrubbingRef.current = true;
    seekAtClientX(event.clientX);
  };

  const handleCycleRate = () => {
    if (!host) return;
    const index = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const nextRate = PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length];
    host.setPlaybackRate(nextRate);
  };

  const hudButton =
    'inline-flex shrink-0 items-center justify-center rounded-full border border-white/12 text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/6 hover:text-white';

  // 进度填充与滑块光晕统一取当前色板 --hud-accent（SceneViewport 下发），避免固定暖粉在冷色画面上跳色；
  // 填充渐变锚定整条轨道宽度 + clip-path 裁切，进度推进时位置色不漂移。
  const accentVar = 'var(--hud-accent, #e4e4e7)';
  const fillStyle: CSSProperties = {
    clipPath: 'inset(0 100% 0 0)',
    backgroundImage: `linear-gradient(90deg, color-mix(in srgb, ${accentVar} 82%, #ffffff) 0%, ${accentVar} 100%)`,
  };
  const thumbStyle: CSSProperties = {
    left: '0%',
    borderColor: accentVar,
    boxShadow: `0 0 6px color-mix(in srgb, ${accentVar} 42%, transparent)`,
    transition: 'transform 150ms ease, border-color 200ms ease, box-shadow 200ms ease',
  };
  const activeHudStyle: CSSProperties = {
    borderColor: `color-mix(in srgb, ${accentVar} 58%, transparent)`,
    color: accentVar,
  };

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-3 transition-[padding] duration-300 sm:px-6 ${
        settingsOpen ? 'lg:pr-[384px]' : ''
      }`}
    >
      <div className="ui-hud pointer-events-auto flex w-full max-w-[900px] items-center gap-2.5 rounded-full px-3 py-2 sm:gap-3.5 sm:px-4">
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title={isPlaying ? '暂停动效 (Space)' : '播放动效 (Space)'}
            aria-label={isPlaying ? '暂停' : '播放'}
            onClick={() => host?.togglePlay()}
            className={`${hudButton} h-9 w-9 border-white/20 bg-white/8 text-zinc-100`}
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
            className={`${hudButton} hidden h-8 w-8 sm:inline-flex`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-3 px-0.5">
          <div
            ref={trackRef}
            role="slider"
            aria-label="三维动效时间轴进度条"
            aria-valuemin={0}
            aria-valuemax={duration}
            tabIndex={0}
            onPointerDown={handleTrackPointerDown}
            className="group relative flex h-4 min-w-0 flex-1 cursor-pointer select-none touch-none items-center"
          >
            {/* 轨道与滑块共用同一个垂直中心：h-4 容器 items-center，滑块 top-1/2 */}
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/12 transition-[height] duration-150 group-hover:h-[4px]">
              <div
                ref={fillRef}
                className="absolute inset-0 rounded-full"
                style={fillStyle}
              />
              {phases.slice(1).map((phase) => (
                <span
                  key={phase.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 bg-[#08080c]/90"
                  style={{ left: `${phase.start * 100}%` }}
                />
              ))}
            </div>
            <div
              ref={thumbRef}
              className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border bg-zinc-50 group-hover:scale-110 group-active:scale-125"
              style={thumbStyle}
            />
          </div>

          <span
            ref={timeTextRef}
            className="ui-num hidden w-[84px] shrink-0 text-right text-[11px] leading-none text-zinc-400 sm:block"
          >
            0.0s / {duration.toFixed(0)}s
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title={
              loop
                ? '循环播放中（点击切换为单次播放）'
                : '单次播放：演完停在最终效果（点击切换为循环播放）'
            }
            aria-label={loop ? '循环播放' : '单次播放'}
            aria-pressed={loop}
            onClick={() => host?.setLoop(!loop)}
            style={loop ? activeHudStyle : undefined}
            className={`${hudButton} h-8 gap-1.5 rounded-full px-2 sm:px-2.5 ${
              loop ? '' : 'text-zinc-500'
            }`}
          >
            {loop ? <Repeat className="h-3.5 w-3.5" /> : <ArrowRightToLine className="h-3.5 w-3.5" />}
            <span className="font-cn hidden text-[11px] font-medium leading-none tracking-[0.08em] sm:inline">
              {loop ? '循环' : '单次'}
            </span>
          </button>

          <button
            type="button"
            title="切换播放倍速 (0.5x / 1x / 1.5x / 2x)"
            aria-label={`播放倍速 ${playbackRate}x`}
            onClick={handleCycleRate}
            className={`${hudButton} ui-num hidden h-8 min-w-[36px] px-2 text-[11px] font-semibold sm:inline-flex`}
          >
            {playbackRate}x
          </button>

          {audioSupported && (
            <div
              ref={volumeRef}
              className="relative flex shrink-0 items-center"
              onPointerEnter={openVolume}
              onPointerLeave={closeVolumeSoon}
              onFocusCapture={openVolume}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  closeVolumeSoon();
                }
              }}
            >
              <button
                type="button"
                title={
                  audioEnabled
                    ? `静音 (M) · 当前音量 ${Math.round(volume * 100)}%`
                    : '取消静音 (M)'
                }
                aria-label={audioEnabled ? '静音' : '取消静音'}
                aria-pressed={!audioEnabled}
                aria-expanded={volumeOpen}
                onClick={toggleAudio}
                className={`${hudButton} h-8 w-8 ${audioEnabled ? 'text-zinc-200' : 'text-zinc-600'}`}
              >
                {audioEnabled && volume > 0 ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
              </button>

              {/* 竖向音量：弹出层自带 12px 桥接区，鼠标从按钮移到面板不会掉出 hover */}
              <div
                aria-hidden={!volumeOpen}
                className={`absolute bottom-full left-1/2 z-10 -translate-x-1/2 pb-3 transition-all duration-200 ${
                  volumeOpen
                    ? 'pointer-events-auto translate-y-0 opacity-100'
                    : 'pointer-events-none translate-y-1 opacity-0'
                }`}
              >
                <div className="ui-hud flex h-[132px] w-11 flex-col items-center justify-center rounded-md py-2">
                  <span className="ui-num text-[10px] text-zinc-400">
                    {Math.round(volume * 100)}
                  </span>
                  <div className="relative mt-1 h-24 w-8">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={volume}
                      onChange={(event) => setVolume(parseFloat(event.target.value))}
                      onPointerDown={() => {
                        volumeDraggingRef.current = true;
                        openVolume();
                      }}
                      onPointerUp={() => {
                        volumeDraggingRef.current = false;
                        closeVolumeSoon();
                      }}
                      onPointerCancel={() => {
                        volumeDraggingRef.current = false;
                      }}
                      aria-label="配乐音量"
                      className="studio-slider absolute left-1/2 top-1/2 w-24 -translate-x-1/2 -translate-y-1/2 -rotate-90 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            title={subtitlesVisible ? '隐藏字幕 (C)' : '显示字幕 (C)'}
            aria-label={subtitlesVisible ? '隐藏字幕' : '显示字幕'}
            aria-pressed={subtitlesVisible}
            onClick={onToggleSubtitles}
            style={subtitlesVisible ? activeHudStyle : undefined}
            className={`${hudButton} h-8 w-8 ${subtitlesVisible ? '' : 'text-zinc-500'}`}
          >
            {subtitlesVisible ? (
              <Subtitles className="h-3.5 w-3.5" />
            ) : (
              <CaptionsOff className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            title={focusMode ? '退出聚焦模式 (F / Esc)' : '进入聚焦模式：全屏 + 隐藏界面 + 电影黑边 (F)'}
            aria-label={focusMode ? '退出聚焦模式' : '进入聚焦模式'}
            aria-pressed={focusMode}
            onClick={onToggleFocus}
            style={focusMode ? activeHudStyle : undefined}
            className={`${hudButton} h-8 w-8 ${focusMode ? '' : 'text-zinc-500'}`}
          >
            {focusMode ? (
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
