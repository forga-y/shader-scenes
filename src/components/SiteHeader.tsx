import { routeHref } from '../routing';

interface SiteHeaderProps {
  current: 'home' | 'detail' | 'studio';
}

/**
 * 全站路由型顶栏：作品与工程说明是两个稳定的页面目的地，
 * 不再依赖首页内的分区滚动，保证任意页面都能快速切换上下文。
 *
 * v7.9：这里只保留站点级导航。配乐 / 音量与源码 ZIP 是**场景内**操作：
 * 配乐静音在视口底部播放条（曲目切换在视口顶栏展签），源码 ZIP 在视口右上工具条；
 * 首页 / 详情页 / 工程说明页 / 404 不出现这两个按钮，配乐也不会在这些页面发声。
 */
export function SiteHeader({ current }: SiteHeaderProps) {
  const isWorkPage = current !== 'studio';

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
            Shader Scenes
          </span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.24em] text-rose-300/80 sm:inline">
            着色器场景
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

        {/* 右侧留空：配乐与源码 ZIP 只在进入某个场景后的视口工具条里出现 */}
        <div aria-hidden="true" className="hidden w-24 shrink-0 md:block" />
      </div>
    </header>
  );
}
