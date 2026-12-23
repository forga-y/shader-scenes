import { useEffect, useRef, useState, type RefObject } from 'react';
import { Pause, Play } from 'lucide-react';
import type { EngineHost } from '../../engine/EngineHost';
import type { SceneScrollConfig } from '../../types/scene';

interface ScrollNarrativeProps {
  host: EngineHost | null;
  /** 接收滚轮 / 触摸的画布挂载容器（HUD 浮层在其上，不会误拦设置面板滚动） */
  targetRef: RefObject<HTMLDivElement | null>;
  /** 边缘极简提示的作品标识，如 FROSTBORN */
  title: string;
  /** 可选节奏覆盖；省略时使用平台默认（按时长自适应） */
  config?: SceneScrollConfig;
  visible: boolean;
}

/** 缺省滚轮节奏：40px = 1s（标准滚轮一格约 100px ≈ 2.5s）；全片像素 = 时长 × 40 */
const DEFAULT_WHEEL_PIXELS_PER_SECOND = 40;
/** 缺省触摸灵敏度：全片像素为滚轮的 5/6（180s 时 6000px：滑过一屏约 24s） */
const DEFAULT_TOUCH_PIXELS_PER_FILM_RATIO = 5 / 6;
/** 缺省输入平滑：指数收敛速率（1/s），停止输入后约 0.4s 内定格 */
const DEFAULT_SMOOTH_RATE = 7;
/** 缺省单次输入上限：最多跨过全片的 5%，避免一记猛滚直接跳过整幕 */
const DEFAULT_MAX_STEP = 0.05;
/** 方向键 / PageUp / PageDown 每次跨过的影片秒数（与时长无关） */
const KEY_SECONDS = 2;
const PAGE_SECONDS = 6;

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(whole / 60);
  const ss = whole % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * 滚轮叙事控制器与极简指示器（`interaction: 'scroll'` 的作品专用）。
 *
 * 滚轮 / 触控板 / 触摸 / 方向键只做一件事：改写时间轴进度目标值，再由本组件
 * 按指数平滑写入 `EngineHost.seekTimelineProgress()`。所有画面通道都从
 * `progress × duration` 解析求值，因此同进度必得同帧；空格自动播放与滚轮
 * 共用同一条时间轴，自动播放中一旦滚动立即暂停并接管。
 */
export function ScrollNarrative({ host, targetRef, title, config, visible }: ScrollNarrativeProps) {
  const [playing, setPlaying] = useState(false);
  const timeRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  // 滚轮叙事期间关闭手动环绕：滚轮与拖拽都不再抢走导演机位
  useEffect(() => {
    if (!host) return;
    host.setCameraInteractive(false);
    // 确定性起点：无论 reduced-motion 初始定格在哪里，都从进度 0 开始
    host.seekTimelineProgress(0);
    return () => host.setCameraInteractive(true);
  }, [host]);

  // 指示器：直接写 DOM，避免每帧触发 React 重渲染
  useEffect(() => {
    if (!host) return;
    let lastText = '';
    return host.subscribeTimeline((snap) => {
      const text = `${title} · ${formatClock(Math.min(snap.currentTime, snap.duration))} / ${formatClock(snap.duration)}`;
      if (timeRef.current && text !== lastText) {
        lastText = text;
        timeRef.current.textContent = text;
      }
      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${snap.progress.toFixed(4)})`;
      }
      setPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));
    });
  }, [host, title]);

  // 输入采集 + 平滑推进
  useEffect(() => {
    if (!host) return;
    const target = targetRef.current;
    if (!target) return;

    let currentProgress = 0;
    let isPlaying = false;
    let duration = 1;
    // 节奏默认按当前作品时长自适应；只有显式 scrollConfig 才覆盖
    const wheelPixelsPerFilm = (): number =>
      Math.max(1, config?.pixelsPerFilm ?? duration * DEFAULT_WHEEL_PIXELS_PER_SECOND);
    const touchPixelsPerFilm = (): number =>
      Math.max(1, config?.touchPixelsPerFilm ?? wheelPixelsPerFilm() * DEFAULT_TOUCH_PIXELS_PER_FILM_RATIO);
    const maxStep = Math.max(0.005, config?.maxStep ?? DEFAULT_MAX_STEP);
    const smoothRate = Math.max(0.5, config?.smoothRate ?? DEFAULT_SMOOTH_RATE);
    const state = {
      target: 0,
      smooth: 0,
      /** 用户输入驱动的平滑进行中；为 false 时目标跟随时间轴（自动播放 / 外部 seek） */
      engaged: false,
      touchY: 0,
      touchActive: false,
    };

    const unsubscribe = host.subscribeTimeline((snap) => {
      currentProgress = snap.progress;
      isPlaying = snap.isPlaying;
      if (snap.duration > 0) duration = snap.duration;
    });

    const nudge = (delta: number): void => {
      if (isPlaying) {
        host.togglePlay();
        isPlaying = false;
      }
      if (!state.engaged) {
        state.target = currentProgress;
        state.smooth = currentProgress;
      }
      state.target = Math.max(0, Math.min(1, state.target + delta));
      state.engaged = true;
    };

    const onWheel = (event: WheelEvent): void => {
      // 触控板捏合（ctrl + wheel）与横向滚动不拦截
      if (event.ctrlKey) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const dy = event.deltaY * unit;
      if (Math.abs(dy) < 0.01) return;
      event.preventDefault();
      const delta = dy / wheelPixelsPerFilm();
      nudge(Math.max(-maxStep, Math.min(maxStep, delta)));
    };

    const onTouchStart = (event: TouchEvent): void => {
      if (event.touches.length !== 1) return;
      state.touchActive = true;
      state.touchY = event.touches[0].clientY;
    };
    const onTouchMove = (event: TouchEvent): void => {
      if (!state.touchActive || event.touches.length !== 1) return;
      const y = event.touches[0].clientY;
      const dy = state.touchY - y;
      state.touchY = y;
      if (Math.abs(dy) < 0.01) return;
      if (event.cancelable) event.preventDefault();
      const delta = dy / touchPixelsPerFilm();
      nudge(Math.max(-maxStep, Math.min(maxStep, delta)));
    };
    const onTouchEnd = (): void => {
      state.touchActive = false;
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      const el = event.target as HTMLElement | null;
      const tag = el?.tagName;
      if (el?.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      switch (event.code) {
        case 'ArrowDown':
        case 'ArrowRight':
          event.preventDefault();
          nudge(KEY_SECONDS / duration);
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
          event.preventDefault();
          nudge(-KEY_SECONDS / duration);
          break;
        case 'PageDown':
          event.preventDefault();
          nudge(PAGE_SECONDS / duration);
          break;
        case 'PageUp':
          event.preventDefault();
          nudge(-PAGE_SECONDS / duration);
          break;
        case 'Home':
          event.preventDefault();
          nudge(-1);
          break;
        case 'End':
          event.preventDefault();
          nudge(1);
          break;
        default:
          break;
      }
    };

    target.addEventListener('wheel', onWheel, { passive: false });
    target.addEventListener('touchstart', onTouchStart, { passive: true });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd, { passive: true });
    target.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number): void => {
      raf = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (isPlaying) {
        // 自动播放：时间轴自行推进，滚动目标保持同步，接管时从当前位置继续
        state.target = currentProgress;
        state.smooth = currentProgress;
        state.engaged = false;
        return;
      }
      if (!state.engaged) {
        // 外部 seek / 播放结束：目标跟随时间轴
        state.target = currentProgress;
        state.smooth = currentProgress;
        return;
      }
      const diff = state.target - state.smooth;
      if (Math.abs(diff) < 1e-5) {
        state.smooth = state.target;
        state.engaged = false;
        return;
      }
      const k = 1 - Math.exp(-smoothRate * dt);
      state.smooth += diff * k;
      if (Math.abs(state.target - state.smooth) < 0.0002) {
        state.smooth = state.target;
        state.engaged = false;
      }
      host.seekTimelineProgress(state.smooth);
    };
    raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      unsubscribe();
      target.removeEventListener('wheel', onWheel);
      target.removeEventListener('touchstart', onTouchStart);
      target.removeEventListener('touchmove', onTouchMove);
      target.removeEventListener('touchend', onTouchEnd);
      target.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [host, targetRef, config]);

  return (
    <>
      {/* 底部 1px 进度细线 */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-px bg-white/[0.06]">
        <div
          ref={barRef}
          className="h-full w-full origin-left bg-sky-100/40"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>

      {/* 左下角极简提示：作品标识 · mm:ss / mm:ss */}
      <div
        className={`pointer-events-none fixed bottom-4 left-5 z-30 select-none transition-opacity duration-500 sm:left-8 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="pointer-events-auto inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => host?.togglePlay()}
            aria-label={playing ? '暂停自动播放' : '自动播放'}
            title={playing ? '暂停（空格）' : '自动播放（空格）'}
            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-white/15 text-zinc-300/80 transition-colors hover:border-white/35 hover:text-zinc-100 cursor-pointer"
          >
            {playing ? <Pause className="h-2.5 w-2.5" /> : <Play className="ml-px h-2.5 w-2.5" />}
          </button>
          <span
            ref={timeRef}
            className="font-mono text-[10px] font-medium tracking-[0.24em] text-zinc-300/75 tabular-nums"
          >
            {title}
          </span>
        </div>
      </div>
    </>
  );
}
