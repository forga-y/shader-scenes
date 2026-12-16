import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Music,
  SlidersHorizontal,
  Volume2,
  VolumeX,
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
  const {
    enabled: audioEnabled,
    supported: audioSupported,
    toggle: onToggleAudio,
    track,
    playlist,
    nextTrack,
  } = useAmbientAudio();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-wrap items-center gap-2.5 px-4 py-3.5 lg:flex-nowrap lg:px-5">
      <div className="pointer-events-auto flex items-center gap-2.5">
        <button
          type="button"
          onClick={onBackToDetail}
          aria-label="返回作品详情"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0912]/92 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">返回作品详情</span>
        </button>
      </div>

      {!hudHidden && (
        <div className="pointer-events-auto order-3 w-full lg:order-none lg:w-auto">
          <ScenePicker entry={entry} onSelectEffect={onSelectEffect} />
        </div>
      )}

      {/* 正在播放的配乐曲目：点击切到下一首，让背景音乐成为作品信息的一部分 */}
      {!hudHidden && audioEnabled && track && (
        <button
          type="button"
          onClick={nextTrack}
          disabled={playlist.length <= 1}
          title={
            playlist.length > 1
              ? `切换配乐：下一首（本作品 ${playlist.length} 首可选）`
              : `正在播放：${track.title}`
          }
          aria-label={playlist.length > 1 ? '切换配乐，下一首' : '当前配乐曲目'}
          className="pointer-events-auto hidden min-w-0 items-center gap-2 rounded-full border border-white/10 bg-[#0b0912]/70 px-3 py-1.5 transition-colors hover:border-rose-400/45 hover:bg-[#0b0912]/90 disabled:cursor-default xl:inline-flex"
        >
          <Music className="h-3 w-3 shrink-0 text-rose-300" />
          <span className="truncate text-[11px] font-medium text-zinc-200">{track.title}</span>
          <span className="shrink-0 font-mono text-[10px] text-zinc-500">{track.subtitle}</span>
          {playlist.length > 1 && (
            <span className="shrink-0 font-mono text-[10px] text-rose-300/80">↻ 换曲</span>
          )}
        </button>
      )}

      <div className="pointer-events-auto ml-auto flex items-center gap-2">
        {!hudHidden && (
          <button
            type="button"
            title="展开或收起场景参数设置 (S)"
            aria-label="场景参数设置"
            aria-expanded={settingsOpen}
            onClick={onToggleSettings}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              settingsOpen
                ? 'border-rose-500/60 bg-rose-600/20 text-rose-100'
                : 'border-white/12 bg-[#0b0912]/92 text-zinc-200 hover:border-white/25 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-rose-400" />
            <span className="hidden lg:inline">参数设置</span>
          </button>
        )}

        {!hudHidden && audioSupported && (
          <button
            type="button"
            title={
              audioEnabled
                ? `关闭配乐 (M)${track ? ` · ${track.title}` : ''}`
                : `开启配乐 (M)${track ? ` · ${track.title}` : ''}`
            }
            aria-label={audioEnabled ? '关闭配乐' : '开启配乐'}
            aria-pressed={audioEnabled}
            onClick={onToggleAudio}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
              audioEnabled
                ? 'border-rose-500/45 bg-rose-600/15 text-rose-100'
                : 'border-white/12 bg-[#0b0912]/92 text-zinc-200 hover:border-white/25 hover:text-white'
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
            )}
            <span className="hidden lg:inline">配乐</span>
          </button>
        )}

        {!hudHidden && (
          <button
            type="button"
            title="进入聚焦模式：全屏 + 隐藏界面 + 电影黑边 (F)"
            aria-label="进入聚焦模式"
            onClick={onToggleFocus}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0912]/92 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-rose-400/50 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">聚焦</span>
          </button>
        )}

        <button
          type="button"
          title={hudHidden ? '恢复控制界面 (H)' : '隐藏控制界面进入纯净预览 (H)'}
          aria-label={hudHidden ? '显示控制界面' : '隐藏控制界面进入纯净预览'}
          onClick={onToggleHud}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0912]/92 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
        >
          {hudHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span className="hidden lg:inline">{hudHidden ? '显示界面' : '纯净预览'}</span>
        </button>

        {!hudHidden && (
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isExporting}
            aria-label="导出源码 ZIP"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-[#0b0912]/92 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-rose-400/50 hover:text-white disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span className="hidden lg:inline">源码 ZIP</span>
          </button>
        )}
      </div>
    </div>
  );
}
