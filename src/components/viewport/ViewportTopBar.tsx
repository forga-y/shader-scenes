import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Music,
  SlidersHorizontal,
} from 'lucide-react';
import type { SceneRegistryEntry } from '../../types/scene';
import { useAmbientAudio } from '../../audio/AmbientAudioProvider';
import { ScenePicker } from './ScenePicker';

interface ViewportTopBarProps {
  entry: SceneRegistryEntry;
  hudHidden: boolean;
  settingsOpen: boolean;
  isExporting: boolean;
  onBackToDetail: () => void;
  onSelectEffect: (effectId: string) => void;
  onToggleSettings: () => void;
  onToggleHud: () => void;
  onToggleFocus: () => void;
  onDownloadZip: () => void;
}

/** 右侧工具条在无操作后淡出的等待时间 */
const CHROME_IDLE_MS = 2400;
/** 鼠标进入这个右上区域时唤出右侧工具条 */
const REVEAL_ZONE_X = 360;
const REVEAL_ZONE_Y = 96;

/**
 * 视口顶栏（v7.8 · 画廊式展签，而不是工具面板）：
 *
 * - 不用一排带框的胶囊按钮：整条顶栏只有一层柔和的顶部压暗渐变，
 *   文字直接落在画面上，像美术馆的展签（作品编号 / 中文标题 / 拉丁副题 / 正在播放的配乐）。
 * - 右侧工具条是幽灵图标（无边框、无底色），默认低透明度；鼠标静止 2.4s 后淡出，
 *   把指针移回右上角区域或键盘聚焦即唤出（`SettingsDrawer` 打开时常驻）。
 * - 静音不再占顶栏位置：音量/静音属于媒体播放控制，已移到底部播放条（通用媒体播放器惯例）。
 */
export function ViewportTopBar({
  entry,
  hudHidden,
  settingsOpen,
  isExporting,
  onBackToDetail,
  onSelectEffect,
  onToggleSettings,
  onToggleHud,
  onToggleFocus,
  onDownloadZip,
}: ViewportTopBarProps) {
  const { enabled: audioEnabled, track, playlist, nextTrack } = useAmbientAudio();
  const [chromeVisible, setChromeVisible] = useState(true);
  const idleTimerRef = useRef<number | null>(null);

  const revealChrome = useCallback(() => {
    setChromeVisible(true);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    if (settingsOpen) return;
    idleTimerRef.current = window.setTimeout(() => setChromeVisible(false), CHROME_IDLE_MS);
  }, [settingsOpen]);

  useEffect(() => {
    revealChrome();
    const onPointerMove = (event: PointerEvent) => {
      // 只在右上角热区里移动才唤出；其它区域的移动不打断淡出计时
      if (event.clientY <= REVEAL_ZONE_Y && event.clientX >= window.innerWidth - REVEAL_ZONE_X) {
        revealChrome();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.clientY <= REVEAL_ZONE_Y) revealChrome();
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [revealChrome]);

  const toolsVisible = hudHidden || settingsOpen || chromeVisible;

  const ghostButton =
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300/75 transition-colors duration-200 hover:bg-white/8 hover:text-white focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400/70 cursor-pointer';

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30">
      {/* 顶栏压暗渐变：替代一排深色卡片，文字直接压在画面上 */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 via-black/28 to-transparent"
      />

      <div className="relative flex items-start gap-3 px-4 py-3 sm:px-6 lg:items-center">
        {/* 左侧展签：返回 → 作品编号 / 标题 / 副题 → 当前配乐 */}
        <div className="pointer-events-auto flex min-w-0 items-start gap-3 lg:items-center">
          <button
            type="button"
            onClick={onBackToDetail}
            aria-label="返回作品详情"
            className="group inline-flex h-8 shrink-0 items-center gap-1.5 text-zinc-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
            <span className="hidden font-cn text-[11px] tracking-[0.14em] md:inline">返回</span>
          </button>

          <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-white/15 sm:block" />

          <div className="min-w-0">
            {!hudHidden && (
              <div className="flex items-center">
                <ScenePicker entry={entry} onSelectEffect={onSelectEffect} />
              </div>
            )}

            {/* 正在播放的配乐：作为展签第二行，点一下切下一首；静音后变暗但不消失 */}
            {!hudHidden && track && (
              <button
                type="button"
                onClick={nextTrack}
                disabled={playlist.length <= 1}
                title={
                  playlist.length > 1
                    ? `切换配乐：下一首（本作品 ${playlist.length} 首）`
                    : `正在播放：${track.title}`
                }
                aria-label={playlist.length > 1 ? '切换配乐，下一首' : '当前配乐曲目'}
                className={`group mt-1 flex max-w-full items-center gap-2 text-left transition-opacity ${
                  audioEnabled ? 'opacity-90' : 'opacity-50'
                } hover:opacity-100 disabled:cursor-default`}
              >
                <Music
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ color: 'color-mix(in srgb, var(--hud-accent, #e4e4e7) 82%, transparent)' }}
                />
                <span className="max-w-[240px] truncate font-cn text-[11px] tracking-[0.08em] text-zinc-300">
                  {track.title}
                </span>
                <span className="hidden font-mono text-[10px] tracking-wide text-zinc-500 lg:inline">
                  {track.subtitle}
                </span>
                {playlist.length > 1 && (
                  <span className="hidden font-cn text-[10px] tracking-[0.1em] text-zinc-500 transition-colors group-hover:text-zinc-100 sm:inline">
                    换曲
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* 右侧工具条：幽灵图标 + 悬停/闲置自动显隐 */}
        <div
          onFocusCapture={revealChrome}
          className={`pointer-events-auto ml-auto flex shrink-0 items-center gap-0.5 transition-all duration-500 ease-out ${
            toolsVisible
              ? 'translate-x-0 opacity-100'
              : 'pointer-events-none translate-x-2 opacity-0'
          }`}
        >
          {!hudHidden && (
            <button
              type="button"
              title="展开或收起场景参数设置 (S)"
              aria-label="场景参数设置"
              aria-expanded={settingsOpen}
              onClick={onToggleSettings}
              style={settingsOpen ? { color: 'var(--hud-accent, #e4e4e7)' } : undefined}
              className={ghostButton}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          )}

          {!hudHidden && (
            <button
              type="button"
              title="进入聚焦模式：全屏 + 隐藏界面 + 电影黑边 (F)"
              aria-label="进入聚焦模式"
              onClick={onToggleFocus}
              className={ghostButton}
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            title={hudHidden ? '恢复控制界面 (H)' : '隐藏控制界面进入纯净预览 (H)'}
            aria-label={hudHidden ? '显示控制界面' : '隐藏控制界面进入纯净预览'}
            onClick={onToggleHud}
            className={ghostButton}
          >
            {hudHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>

          {!hudHidden && (
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={isExporting}
              aria-label="导出源码 ZIP"
              className={`${ghostButton} disabled:opacity-40`}
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </button>
          )}

          <span aria-hidden="true" className="ml-1 h-4 w-px bg-white/12" />
        </div>

        {/* 工具条隐去时右上角的极细提示线：暗示"移到此处唤出"，不用传统按钮框 */}
        {!toolsVisible && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-6 top-5 h-3 w-px bg-white/25"
          />
        )}
      </div>
    </div>
  );
}
