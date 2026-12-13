import { ArrowDown, ArrowUpRight } from 'lucide-react';
import type { EffectRegistryEntry } from '../../types/effect';
import { routeHref } from '../../routing';
import { EffectCover } from '../common/EffectCover';

interface HomeHeroProps {
  featured: EffectRegistryEntry;
  effectCount: number;
  categoryCount: number;
}

/**
 * 首页只负责“发现”：一句主张、一个精选入口和进入作品集的路径。
 * 技术细节与创作陈述全部下沉到详情页，避免首屏信息过载。
 */
export function HomeHero({ featured, effectCount, categoryCount }: HomeHeroProps) {
  const scrollToGallery = () => {
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="grid grid-cols-1 gap-12 pb-16 pt-12 lg:grid-cols-12 lg:gap-10 lg:pb-24 lg:pt-20">
      <div className="flex flex-col justify-between gap-10 lg:col-span-5 lg:py-2">
        <div>
          <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
            <span aria-hidden="true" className="h-px w-8 bg-rose-400/60" />
            实时生成艺术 · Three.js / GLSL
          </p>

          <h1
            className="mt-6 font-display text-[2.75rem] font-semibold leading-[1.04] tracking-tight text-zinc-50 sm:text-6xl lg:text-[4.25rem]"
            style={{ textWrap: 'balance' }}
          >
            每一束微光，
            <br />
            都从代码里生长
          </h1>

          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-zinc-300">
            一个以程序化几何、物理光学与粒子系统为材料的实时作品集。先在详情页理解每件作品的创作设定，再进入可交互的三维场景。
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <button
              type="button"
              onClick={scrollToGallery}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
            >
              浏览作品集
              <ArrowDown className="h-4 w-4" />
            </button>
            <a
              href={routeHref.studio}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              了解工程结构
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-t border-white/8 pt-6">
          <div>
            <dt className="text-[11px] text-zinc-500">实时作品</dt>
            <dd className="mt-1 font-mono text-lg tabular-nums text-zinc-100">{effectCount} 件</dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">创作系列</dt>
            <dd className="mt-1 font-mono text-lg tabular-nums text-zinc-100">{categoryCount} 个</dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">作品详情</dt>
            <dd className="mt-1 font-mono text-lg text-zinc-100">含提示词</dd>
          </div>
        </dl>
      </div>

      <div className="lg:col-span-7">
        <a
          href={routeHref.detail(featured.id)}
          className="group relative block h-full min-h-[340px] overflow-hidden rounded-2xl border border-white/10 bg-[#0d0a14]"
        >
          <EffectCover
            src={featured.coverImage}
            alt={featured.title}
            loading="eager"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.025]"
            fallback={
              <div className="flex h-full min-h-[340px] items-center justify-center bg-gradient-to-br from-rose-950/60 via-[#0d0a14] to-violet-950/50 p-8">
                <span className="font-display text-2xl text-rose-200">{featured.title}</span>
              </div>
            }
          />

          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/25" />

          <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4 sm:p-5">
            <span className="rounded-full border border-white/15 bg-black/50 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-white/90 backdrop-blur-sm">
              本期精选 · {featured.indexLabel}
            </span>
            <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
              {featured.categoryLabel}
            </span>
          </div>

          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-7">
            <div className="min-w-0">
              {featured.coverCaption && (
                <p className="mb-2 text-[11px] text-zinc-300">{featured.coverCaption}</p>
              )}
              <h2 className="font-display text-2xl font-semibold leading-tight text-white sm:text-3xl">
                {featured.title}
              </h2>
              <p className="mt-1 text-xs font-medium tracking-wide text-zinc-300">
                {featured.subtitle}
              </p>
              <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                查看作品详情
                <ArrowUpRight className="h-3.5 w-3.5" />
              </p>
            </div>
          </div>
        </a>
      </div>
    </section>
  );
}
