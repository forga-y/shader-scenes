import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, LayoutGrid, Rows3 } from 'lucide-react';
import type { EffectCategory, EffectRegistryEntry } from '../../types/effect';
import { routeHref } from '../../routing';
import { EffectCover } from '../common/EffectCover';

type GalleryView = 'grid' | 'list';

const VIEW_STORAGE_KEY = 'luminaria:gallery-view';

const FILTER_OPTIONS: { id: 'all' | EffectCategory; label: string }[] = [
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

function PaletteSwatches({ entry, className = '' }: { entry: EffectRegistryEntry; className?: string }) {
  return (
    <span className={`flex -space-x-1 ${className}`} aria-hidden="true">
      {entry.palettes.slice(0, 3).map((palette) => (
        <span
          key={palette.id}
          title={palette.name}
          className="h-2.5 w-2.5 rounded-full border border-black/50"
          style={{ backgroundColor: palette.swatch }}
        />
      ))}
    </span>
  );
}

function GridCard({ entry }: { entry: EffectRegistryEntry }) {
  return (
    <a
      href={routeHref.detail(entry.id)}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0a0810] transition-colors hover:border-rose-400/40"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#110d1a]">
        <EffectCover
          src={entry.coverImage}
          alt={entry.title}
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 to-zinc-900 px-6">
              <span className="font-display text-xl text-zinc-200">{entry.title}</span>
            </div>
          }
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

        <div className="absolute left-3 top-3 flex items-center gap-2">
          <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-1 font-mono text-[10px] tabular-nums text-white/90 backdrop-blur-sm">
            {entry.indexLabel}
          </span>
          <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
            {entry.categoryLabel}
          </span>
        </div>

        <span className="absolute bottom-3 right-3 flex h-9 w-9 translate-y-1 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4 p-5">
        <div>
          <h3 className="font-display text-[1.35rem] font-semibold leading-tight text-zinc-50 transition-colors group-hover:text-rose-100">
            {entry.title}
          </h3>
          <p className="mt-1 truncate text-xs text-zinc-400">{entry.subtitle}</p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">{entry.year}</span>
          <PaletteSwatches entry={entry} />
        </div>
      </div>
    </a>
  );
}

function ListRow({ entry }: { entry: EffectRegistryEntry }) {
  return (
    <li>
      <a
        href={routeHref.detail(entry.id)}
        className="group grid grid-cols-[2.25rem_1fr_auto] items-center gap-4 py-4 sm:grid-cols-[2.5rem_7.5rem_1fr_auto] sm:gap-5"
      >
        <span className="font-mono text-xs tabular-nums text-zinc-500 transition-colors group-hover:text-rose-300">
          {entry.indexLabel}
        </span>

        <div className="hidden aspect-[4/3] w-full overflow-hidden rounded-md border border-white/8 bg-[#110d1a] sm:block">
          <EffectCover
            src={entry.coverImage}
            alt={entry.title}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 to-zinc-900">
                <span className="font-display text-sm text-zinc-300">{entry.indexLabel}</span>
              </div>
            }
          />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className="font-display text-xl font-semibold text-zinc-50 transition-colors group-hover:text-rose-100">
              {entry.title}
            </h3>
            <span className="hidden truncate text-xs text-zinc-500 md:inline">{entry.subtitle}</span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-400">
            {entry.categoryLabel}
            <span aria-hidden="true" className="mx-1.5 text-zinc-600">
              ·
            </span>
            <span className="tabular-nums">{entry.year}</span>
          </p>
        </div>

        <div className="flex items-center gap-4">
          <PaletteSwatches entry={entry} className="hidden md:flex" />
          <ArrowUpRight className="h-4 w-4 text-zinc-500 transition-colors group-hover:text-rose-300" />
        </div>
      </a>
    </li>
  );
}

interface EffectGalleryProps {
  effects: EffectRegistryEntry[];
}

/**
 * 作品发现区：网格用于快速浏览封面，列表用于安静地扫描标题与分类。
 * 两种视图都只承载作品识别信息，不重复详情页的技术说明。
 */
export function EffectGallery({ effects }: EffectGalleryProps) {
  const [filter, setFilter] = useState<'all' | EffectCategory>('all');
  const [view, setView] = useState<GalleryView>(readStoredView);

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

  return (
    <section id="gallery" className="scroll-mt-24 border-t border-white/8 pt-12">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
            作品索引 / {String(effects.length).padStart(2, '0')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
            浏览作品
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            点击作品进入详情，了解创作设定、实现要点与可直接复用的生成提示词。
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="group" aria-label="按系列筛选作品" className="flex flex-wrap items-center gap-1.5">
            {FILTER_OPTIONS.map((option) => {
              const active = filter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(option.id)}
                  className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                      : 'border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-100'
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
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-white/10 bg-[#0b0912] p-0.5"
          >
            <button
              type="button"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
              title="网格视图"
              className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                view === 'grid'
                  ? 'bg-white/10 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">网格</span>
            </button>
            <button
              type="button"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              title="列表视图"
              className={`inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                view === 'list'
                  ? 'bg-white/10 text-zinc-50'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Rows3 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">列表</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-white/8 pt-3 text-[11px] text-zinc-500">
        <span aria-live="polite">
          {visibleEffects.length} 件作品
          {filter !== 'all' && activeFilterLabel ? ` · ${activeFilterLabel}` : ' · 全部系列'}
        </span>
        <span className="hidden sm:inline">当前为{view === 'grid' ? '网格' : '列表'}视图</span>
      </div>

      {visibleEffects.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-white/12 px-6 py-16 text-center">
          <p className="font-display text-xl text-zinc-200">该系列暂无作品</p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-4 text-sm font-medium text-rose-300 transition-colors hover:text-rose-200"
          >
            查看全部作品
          </button>
        </div>
      ) : view === 'grid' ? (
        <ul className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:gap-6">
          {visibleEffects.map((entry) => (
            <li key={entry.id} className="h-full">
              <GridCard entry={entry} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-3 divide-y divide-white/8 border-b border-white/8">
          {visibleEffects.map((entry) => (
            <ListRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  );
}
