import { Download, Loader2, Volume2, VolumeX } from 'lucide-react';
import { useAmbientAudio } from '../audio/AmbientAudioProvider';
import { routeHref } from '../routing';

interface SiteHeaderProps {
  current: 'home' | 'detail' | 'studio';
  onDownloadZip: () => void;
  isExporting: boolean;
}

/**
 * 全站路由型顶栏：作品与工程说明是两个稳定的页面目的地，
 * 不再依赖首页内的分区滚动，保证任意页面都能快速切换上下文。
 */
export function SiteHeader({ current, onDownloadZip, isExporting }: SiteHeaderProps) {
  const isWorkPage = current !== 'studio';
  const { enabled: audioEnabled, supported: audioSupported, toggle: onToggleAudio } =
    useAmbientAudio();

  return (
    <header className="sticky top-0 z-40 border-b border-white/8 bg-[#050408]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-6">
        <a
          href={routeHref.home}
          onClick={(event) => {
            if (current === 'home') {
              event.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
          className="flex min-w-0 items-baseline gap-2 whitespace-nowrap"
        >
          <span className="font-display text-xl font-semibold tracking-tight text-zinc-50">
            Luminaria
          </span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.24em] text-rose-300/80 sm:inline">
            Studio
          </span>
        </a>

        <nav aria-label="主导航" className="flex items-center gap-1">
          <a
            href={routeHref.home}
            onClick={(event) => {
              if (current === 'home') {
                event.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            aria-current={isWorkPage ? 'page' : undefined}
            className={`inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium transition-colors ${
              isWorkPage
                ? 'bg-white/6 text-zinc-50'
                : 'text-zinc-400 hover:bg-white/4 hover:text-zinc-100'
            }`}
          >
            作品
          </a>
          <a
            href={routeHref.studio}
            aria-current={current === 'studio' ? 'page' : undefined}
            className={`inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium transition-colors ${
              current === 'studio'
                ? 'bg-white/6 text-zinc-50'
                : 'text-zinc-400 hover:bg-white/4 hover:text-zinc-100'
            }`}
          >
            工程说明
          </a>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {audioSupported && (
            <button
              type="button"
              onClick={onToggleAudio}
              aria-label={audioEnabled ? '关闭环境声' : '开启环境声'}
              aria-pressed={audioEnabled}
              title={audioEnabled ? '关闭环境声' : '开启环境声'}
              className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                audioEnabled
                  ? 'border-rose-500/45 bg-rose-600/15 text-rose-100'
                  : 'border-white/12 bg-white/4 text-zinc-200 hover:border-white/25 hover:bg-white/8'
              }`}
            >
              {audioEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span className="hidden md:inline">环境声</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isExporting}
            aria-label="导出完整工程源码 ZIP"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-white/12 bg-white/4 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/8 disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isExporting ? '打包中' : '源码 ZIP'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
