import { useEffect, useState } from 'react';
import type { EngineHost } from '../engine/EngineHost';

interface SceneSubtitleProps {
  host: EngineHost | null;
  /** 字幕开关（可在播放条或按 C 切换，偏好写入 localStorage） */
  visible: boolean;
  /** 聚焦模式：字幕抬到电影黑边之上 */
  focusMode: boolean;
}

/**
 * 画面字幕（Scene Subtitle）：
 *
 * 分幕名称不再挤在底部时间轴里（8 幕的名字排成一行会盖住进度条、抢走画面的注意力）。
 * 这里把「当前幕」当作电影字幕处理：左下角、一行、宋体 / 思源宋体（`font-cn`）、
 * 带 01/08 序号与一道暖金细线，`pointer-events-none` 不挡任何交互，换幕时淡入上浮。
 *
 * 位置在播放条上方（bottom 104px），不压住画面主体（树 / 花 / 虎首都在画面中上部）。
 */
export function SceneSubtitle({ host, visible, focusMode }: SceneSubtitleProps) {
  const [activeId, setActiveId] = useState('');
  const [label, setLabel] = useState('');
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (!host) return;

    return host.subscribeTimeline((snap) => {
      setActiveId((prev) => (prev === snap.activePhaseId ? prev : snap.activePhaseId));
      setLabel((prev) => (prev === snap.activePhaseLabel ? prev : snap.activePhaseLabel));
      setTotal((prev) => (prev === snap.phases.length ? prev : snap.phases.length));
      const idx = snap.phases.findIndex((phase) => phase.id === snap.activePhaseId) + 1;
      setIndex((prev) => (prev === idx ? prev : idx));
    });
  }, [host]);

  if (!visible || !label) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed left-5 z-30 select-none sm:left-8"
      style={{ bottom: focusMode ? 'calc(5.5vh + 22px)' : '104px' }}
    >
      {/* key 换成当前幕 id：每次换幕重新挂载，重放淡入上浮动画 */}
      <div key={activeId} className="subtitle-enter flex items-center gap-2.5 sm:gap-3">
        {total > 0 && index > 0 && (
          <span className="font-mono text-[11px] font-medium tabular-nums tracking-[0.16em] text-amber-200/80">
            {String(index).padStart(2, '0')}
            <span className="text-zinc-500/80">/{String(total).padStart(2, '0')}</span>
          </span>
        )}
        <span
          aria-hidden="true"
          className="h-px w-5 bg-gradient-to-r from-amber-200/80 via-amber-200/45 to-transparent sm:w-7"
        />
        <span className="font-cn text-[15px] font-medium leading-none tracking-[0.24em] text-[#f6efe2] [text-shadow:0_1px_2px_rgba(0,0,0,0.85),0_4px_16px_rgba(0,0,0,0.65)] sm:text-[17px]">
          {label}
        </span>
      </div>
    </div>
  );
}
