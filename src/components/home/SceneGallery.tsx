import { useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowUpRight, LayoutGrid, Rows3 } from 'lucide-react';
import type { SceneCategory, SceneRegistryEntry } from '../../types/scene';
import { routeHref } from '../../routing';
import { SceneCover } from '../common/SceneCover';

type GalleryView = 'grid' | 'list';

const VIEW_STORAGE_KEY = 'shader-scenes:gallery-view';

const FILTER_OPTIONS: { id: 'all' | SceneCategory; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'botanical', label: '植物学' },
  { id: 'particles', label: '粒子' },
  { id: 'shader', label: '着色器' },
  { id: 'optics', label: '光学' },
];

function readStoredView(): GalleryView {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

interface HoverPreview {
  entry: SceneRegistryEntry;
  x: number;
  y: number;
}

function GridTile({ entry }: { entry: SceneRegistryEntry }) {
  return (
    <a
      href={routeHref.detail(entry.id)}
      className="group flex h-full flex-col bg-[#050408] p-4 transition-colors hover:bg-white/[0.025]"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0d0a14]">
        <SceneCover
          src={entry.coverImage}
          alt={entry.title}
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 to-zinc-900 px-6">
              <span className="ui-cjk-title text-xl text-zinc-200">{entry.title}</span>
            </div>
          }
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
        <span className="absolute bottom-3 right-3 flex h-8 w-8 translate-y-1 items-center justify-center text-white opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>

      <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
        <div>
          <h3 className="ui-cjk-title text-lg leading-tight text-zinc-50 transition-colors group-hover:text-rose-100">
            {entry.title}
          </h3>
          <p className="mt-1 truncate text-xs text-zinc-500">{entry.subtitle}</p>
        </div>
        <div className="flex items-center justify-between border-t border-white/8 pt-3">
          <span className="ui-num text-[11px] text-zinc-500">{entry.year}</span>
          <span className="text-[11px] text-zinc-500">{entry.categoryLabel}</span>
        </div>
      </div>
    </a>
  );
}

function ListRow({
  entry,
  onPreview,
  onHidePreview,
}: {
  entry: SceneRegistryEntry;
  onPreview: (event: ReactPointerEvent<HTMLAnchorElement>, entry: SceneRegistryEntry) => void;
  onHidePreview: () => void;
}) {
  return (
    <li>
      <a
        href={routeHref.detail(entry.id)}
        onPointerMove={(event) => onPreview(event, entry)}
        onPointerLeave={onHidePreview}
        className="group grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 py-5 transition-colors hover:bg-white/[0.025] sm:grid-cols-[2.75rem_9rem_1fr_7rem_auto] sm:gap-5"
      >
        <span className="ui-num text-xs text-zinc-500 transition-colors group-hover:text-rose-300">
          {entry.indexLabel}
        </span>

        <div className="hidden aspect-[4/3] w-full overflow-hidden bg-[#0d0a14] sm:block">
          <SceneCover
            src={entry.coverImage}
            alt={entry.title}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 to-zinc-900">
                <span className="ui-num text-xs text-zinc-300">{entry.indexLabel}</span>
              </div>
            }
          />
        </div>

        <div className="min-w-0">
          <h3 className="ui-cjk-title truncate text-xl text-zinc-50 transition-colors group-hover:text-rose-100">
            {entry.title}
          </h3>
          <p className="mt-1 truncate text-xs text-zinc-500">{entry.subtitle}</p>
        </div>

        <div className="hidden sm:block">
          <p className="text-xs text-zinc-400">{entry.categoryLabel}</p>
          <p className="ui-num mt-1 text-[11px] text-zinc-600">{entry.year}</p>
        </div>

        <ArrowUpRight className="h-4 w-4 text-zinc-600 transition-colors group-hover:text-rose-300" />
      </a>
    </li>
  );
}

/**
 * 作品发现区：网格用于快速扫封面，列表用于安静地扫描标题。
 * 列表模式加入跟随指针的封面预览，避免点开前无法判断作品气质。
 */
export function SceneGallery({ effects }: { effects: SceneRegistryEntry[] }) {
  const [filter, setFilter] = useState<'all' | SceneCategory>('all');
  const [view, setView] = useState<GalleryView>(readStoredView);
  const [preview, setPreview] = useState<HoverPreview | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // 隐私模式下 localStorage 可能不可写，视图仍在当前会话内生效。
    }
  }, [view]);

  const visibleEffects = useMemo(() => {
    if (filter === 'all') return effects;
    return effects.filter((item) => item.category === filter);
  }, [effects, filter]);

  const activeFilterLabel = FILTER_OPTIONS.find((option) => option.id === filter)?.label;

  const handlePreview = (event: ReactPointerEvent<HTMLAnchorElement>, entry: SceneRegistryEntry) => {
    if (window.innerWidth < 1280) return;
    setPreview({ entry, x: event.clientX, y: event.clientY });
  };

  const previewLeft = preview
    ? Math.min(Math.max(preview.x + 28, 24), window.innerWidth - 288)
    : 0;
  const previewTop = preview
    ? Math.min(Math.max(preview.y - 96, 88), window.innerHeight - 240)
    : 0;

  return (
    <section id="gallery" className="scroll-mt-24 border-t border-white/10 pt-14">
      <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="ui-eyebrow">Index · {String(effects.length).padStart(2, '0')}</p>
            <h2 className="ui-cjk-title mt-3 text-3xl sm:text-4xl">浏览作品</h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-zinc-500">
              每件作品都包含创作陈述、实现要点与结构化提示词；进入详情页后再决定是否打开实时场景。
            </p>
          </div>

          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            <div role="group" aria-label="按系列筛选作品" className="flex flex-wrap items-center gap-x-5 gap-y-2">
              {FILTER_OPTIONS.map((option) => {
                const active = filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(option.id)}
                    className={`border-b pb-1 text-xs transition-colors ${
                      active
                        ? 'border-rose-400/80 text-zinc-50'
                        : 'border-transparent text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="切换浏览模式"
              className="flex items-center gap-3 border-l border-white/10 pl-6"
            >
              <button
                type="button"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
                title="网格视图"
                className={`inline-flex items-center gap-1.5 text-xs transition-colors ${
                  view === 'grid' ? 'text-rose-200' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>网格</span>
              </button>
              <button
                type="button"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                title="列表视图"
                className={`inline-flex items-center gap-1.5 text-xs transition-colors ${
                  view === 'list' ? 'text-rose-200' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" />
                <span>列表</span>
              </button>
            </div>
          </div>
        </div>

        <div className="mt-10 flex items-center justify-between border-y border-white/10 py-3 text-[11px] text-zinc-500">
          <span aria-live="polite">
            <span className="ui-num text-zinc-300">{String(visibleEffects.length).padStart(2, '0')}</span>
            {' 件作品'}
            {filter !== 'all' && activeFilterLabel ? ` · ${activeFilterLabel}` : ' · 全部系列'}
          </span>
          <span className="hidden sm:inline">当前为{view === 'grid' ? '网格' : '列表'}视图</span>
        </div>

        {visibleEffects.length === 0 ? (
          <div className="border-b border-white/10 py-20 text-center">
            <p className="ui-cjk-title text-xl text-zinc-200">该系列暂无作品</p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="ui-quiet mt-5"
            >
              查看全部作品
            </button>
          </div>
        ) : view === 'grid' ? (
          <ul className="mt-8 grid grid-cols-1 border-l border-t border-white/10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleEffects.map((entry) => (
              <li key={entry.id} className="h-full border-b border-r border-white/10">
                <GridTile entry={entry} />
              </li>
            ))}
          </ul>
        ) : (
          <ul className="mt-2 divide-y divide-white/8 border-b border-white/10">
            {visibleEffects.map((entry) => (
              <ListRow
                key={entry.id}
                entry={entry}
                onPreview={handlePreview}
                onHidePreview={() => setPreview(null)}
              />
            ))}
          </ul>
        )}
      </div>

      {view === 'list' && preview && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-40 hidden xl:block"
          style={{ left: previewLeft, top: previewTop }}
        >
          <div className="ui-hud relative h-[168px] w-[264px] overflow-hidden">
            <SceneCover
              src={preview.entry.coverImage}
              alt=""
              className="h-full w-full object-cover"
              fallback={<div className="h-full w-full bg-[#0d0a14]" />}
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-3 pb-2 pt-8">
              <p className="ui-cjk-title truncate text-sm text-zinc-50">{preview.entry.title}</p>
              <p className="ui-num mt-0.5 text-[10px] text-zinc-400">
                {preview.entry.indexLabel} · {preview.entry.categoryLabel}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
