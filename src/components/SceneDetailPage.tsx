import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import { SCENES_REGISTRY } from '../registry/scenesRegistry';
import { routeHref } from '../routing';
import type { SceneRegistryEntry } from '../types/scene';
import { SceneCover } from './common/SceneCover';
import { PromptReader } from './PromptReader';
import { SiteHeader } from './SiteHeader';

interface SceneDetailPageProps {
  entry: SceneRegistryEntry;
}

const PAGE_NAV = [
  { id: 'overview', label: '概览', index: '01' },
  { id: 'implementation', label: '实现', index: '02' },
  { id: 'prompt', label: '提示词', index: '03' },
  { id: 'related', label: '相关', index: '04' },
];

/**
 * 详情页 = 理解层，不再是一份长文档。
 * 页面只保留概览、实现、提示词入口与相关作品；完整规格按需在全屏阅读器中逐段查看。
 */
export function SceneDetailPage({ entry }: SceneDetailPageProps) {
  const [promptOpen, setPromptOpen] = useState(false);

  const currentIndex = SCENES_REGISTRY.findIndex((item) => item.id === entry.id);
  const total = SCENES_REGISTRY.length;
  const prevEntry = SCENES_REGISTRY[(currentIndex - 1 + total) % total];
  const nextEntry = SCENES_REGISTRY[(currentIndex + 1) % total];

  const related = useMemo(() => {
    const others = SCENES_REGISTRY.filter((item) => item.id !== entry.id);
    const sameCategory = others.filter((item) => item.category === entry.category);
    const otherCategories = others.filter((item) => item.category !== entry.category);
    return [...sameCategory, ...otherCategories].slice(0, 3);
  }, [entry.id, entry.category]);

  const prompt = entry.detail.prompt;

  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="detail" />

      <nav
        aria-label="详情页章节导航"
        className="sticky top-16 z-30 border-b border-white/10 bg-[#050408]/92 backdrop-blur-xl"
      >
        <div className="mx-auto flex max-w-[1600px] items-center gap-7 overflow-x-auto px-5 py-3 sm:px-8">
          {PAGE_NAV.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className="group flex shrink-0 items-baseline gap-2 text-[11px] text-zinc-500 transition-colors hover:text-zinc-100"
            >
              <span className="ui-num text-[10px] text-rose-300/70">{item.index}</span>
              <span className="border-b border-transparent pb-0.5 group-hover:border-rose-300/70">
                {item.label}
              </span>
            </a>
          ))}
          <span className="ui-num ml-auto hidden shrink-0 text-[10px] text-zinc-600 sm:inline">
            {entry.indexLabel} / {String(total).padStart(2, '0')}
          </span>
        </div>
      </nav>

      <main className="mx-auto max-w-[1600px] px-5 sm:px-8">
        <section id="overview" className="scroll-mt-32">
          <div className="flex items-center justify-between border-b border-white/10 py-5 text-xs">
            <a href={routeHref.home} className="ui-quiet">
              <ArrowLeft className="h-3.5 w-3.5" />
              返回作品集
            </a>
            <span className="ui-num text-zinc-500">
              {entry.indexLabel} / {String(total).padStart(2, '0')}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-12 pb-14 pt-10 lg:grid-cols-12 lg:gap-14">
            <div className="editorial-in lg:col-span-7">
              <div className="relative h-[340px] w-full overflow-hidden bg-[#0d0a14] sm:h-[420px] lg:h-[480px]">
                <SceneCover
                  src={entry.coverImage}
                  alt={entry.title}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                  fallback={
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 via-[#0d0a14] to-violet-950/40">
                      <span className="ui-cjk-title text-4xl text-rose-100">{entry.title}</span>
                    </div>
                  }
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />

                <div className="absolute left-0 top-0 flex items-center gap-4 border-b border-white/10 bg-black/35 px-4 py-2 backdrop-blur-sm">
                  <span className="ui-num text-[11px] text-zinc-200">{entry.indexLabel}</span>
                  <span className="text-[11px] text-zinc-300">{entry.categoryLabel}</span>
                </div>

                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                  <p className="ui-eyebrow">{entry.subtitle}</p>
                  <h1 className="ui-cjk-title mt-2 text-3xl sm:text-4xl">{entry.title}</h1>
                  {entry.coverCaption && (
                    <p className="mt-2 max-w-xl text-xs text-zinc-300">{entry.coverCaption}</p>
                  )}
                </div>
              </div>

              <dl className="mt-6 grid grid-cols-3 border-y border-white/10 py-5">
                <div>
                  <dt className="text-[11px] text-zinc-500">配色方案</dt>
                  <dd className="ui-num mt-1 text-base text-zinc-100">
                    {String(entry.palettes.length).padStart(2, '0')}
                  </dd>
                </div>
                <div className="border-l border-white/10 pl-5">
                  <dt className="text-[11px] text-zinc-500">实时参数</dt>
                  <dd className="ui-num mt-1 text-base text-zinc-100">
                    {String(entry.params.length).padStart(2, '0')}
                  </dd>
                </div>
                <div className="border-l border-white/10 pl-5">
                  <dt className="text-[11px] text-zinc-500">发布年份</dt>
                  <dd className="ui-num mt-1 text-base text-zinc-100">{entry.year}</dd>
                </div>
              </dl>
            </div>

            <div className="editorial-in editorial-in-delay flex flex-col lg:col-span-5">
              <p className="ui-eyebrow">Artist Statement</p>
              <h2 className="ui-cjk-title mt-4 text-2xl leading-tight">{entry.title}</h2>

              <div className="mt-7 space-y-5 text-[15px] leading-[1.85] text-zinc-300">
                {entry.detail.statement.map((paragraph, index) => (
                  <p key={index} className={index === 0 ? 'text-zinc-200' : undefined}>
                    {paragraph}
                  </p>
                ))}
              </div>

              <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
                <a href={routeHref.viewport(entry.id)} className="ui-primary">
                  进入实时场景
                  <Play className="h-4 w-4 fill-current" />
                </a>
                <button
                  type="button"
                  onClick={() => setPromptOpen(true)}
                  className="ui-quiet"
                >
                  查看生成提示词
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-6 border-l border-rose-400/50 pl-4 text-xs leading-relaxed text-zinc-500">
                实时场景支持切换配色、调节参数、拖拽时间轴，并可随时返回本页继续阅读。
              </p>
            </div>
          </div>
        </section>

        <section
          id="implementation"
          className="grid grid-cols-1 gap-12 border-t border-white/10 py-12 lg:grid-cols-12 lg:gap-14 scroll-mt-32"
        >
          <div className="lg:col-span-7">
            <p className="ui-eyebrow">Implementation</p>
            <h2 className="ui-cjk-title mt-3 text-2xl">实现要点</h2>
            <ol className="mt-6">
              {entry.highlights.map((highlight, index) => (
                <li
                  key={highlight}
                  className="flex gap-5 border-b border-white/8 py-3.5 last:border-b-0"
                >
                  <span className="ui-num mt-0.5 text-[11px] text-rose-300/80">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <p className="text-sm leading-relaxed text-zinc-300">{highlight}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-8 lg:col-span-5">
            <div>
              <p className="ui-eyebrow">Stack</p>
              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                {entry.techStack.join(' · ')}
              </p>
            </div>

            <div>
              <p className="ui-eyebrow">Palettes</p>
              <ul className="mt-3">
                {entry.palettes.map((palette) => (
                  <li
                    key={palette.id}
                    className="flex items-center justify-between gap-4 border-b border-white/8 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full border border-white/25"
                        style={{ backgroundColor: palette.swatch }}
                      />
                      <span className="truncate text-sm text-zinc-300">{palette.name}</span>
                    </span>
                    <span className="ui-num shrink-0 text-[10px] text-zinc-600">
                      {palette.swatch}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section
          id="prompt"
          className="scroll-mt-32 border-t border-white/10 py-10"
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-3xl">
              <p className="ui-eyebrow">Generation Prompt · {prompt.version}</p>
              <h2 className="ui-cjk-title mt-3 text-xl">结构化提示词</h2>
              <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-zinc-500">
                {prompt.summary}
              </p>
            </div>
            <button type="button" onClick={() => setPromptOpen(true)} className="ui-quiet shrink-0">
              打开规格阅读器
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        <nav
          aria-label="相邻作品"
          className="grid grid-cols-1 gap-x-10 border-t border-white/10 sm:grid-cols-2"
        >
          <a
            href={routeHref.detail(prevEntry.id)}
            className="group flex items-center gap-4 border-b border-white/8 py-5"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-zinc-600 transition-colors group-hover:text-rose-300" />
            <span className="min-w-0">
              <span className="ui-num block text-[10px] text-zinc-600">
                上一件 · {prevEntry.indexLabel}
              </span>
              <span className="ui-cjk-title mt-1 block truncate text-lg text-zinc-100">
                {prevEntry.title}
              </span>
            </span>
          </a>
          <a
            href={routeHref.detail(nextEntry.id)}
            className="group flex items-center justify-between gap-4 border-b border-white/8 py-5 text-right"
          >
            <span className="min-w-0">
              <span className="ui-num block text-[10px] text-zinc-600">
                下一件 · {nextEntry.indexLabel}
              </span>
              <span className="ui-cjk-title mt-1 block truncate text-lg text-zinc-100">
                {nextEntry.title}
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-zinc-600 transition-colors group-hover:text-rose-300" />
          </a>
        </nav>

        <section id="related" className="scroll-mt-32 py-12">
          <div className="flex items-end justify-between gap-4">
            <h2 className="ui-cjk-title text-2xl">继续浏览</h2>
            <a href={routeHref.home} className="ui-quiet">
              全部作品
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <ul className="mt-5 divide-y divide-white/8 border-b border-white/10">
            {related.map((item) => (
              <li key={item.id}>
                <a
                  href={routeHref.detail(item.id)}
                  className="group grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 py-3.5 sm:grid-cols-[2.5rem_7rem_1fr_auto]"
                >
                  <span className="ui-num text-[11px] text-zinc-600">{item.indexLabel}</span>
                  <div className="hidden aspect-[4/3] w-full overflow-hidden bg-[#0d0a14] sm:block">
                    <SceneCover
                      src={item.coverImage}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      fallback={<div className="h-full w-full bg-[#0d0a14]" />}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-zinc-600">{item.categoryLabel}</p>
                    <p className="ui-cjk-title mt-1 truncate text-base text-zinc-100 transition-colors group-hover:text-rose-100">
                      {item.title}
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-zinc-600 transition-colors group-hover:text-rose-300" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <PromptReader entry={entry} open={promptOpen} onClose={() => setPromptOpen(false)} />

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-5 py-8 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>Shader Scenes · 实时程序化着色器场景</span>
          <a href={routeHref.studio} className="transition-colors hover:text-zinc-200">
            工程说明
          </a>
        </div>
      </footer>
    </div>
  );
}
