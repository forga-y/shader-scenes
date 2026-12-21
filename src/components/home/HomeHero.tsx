import { ArrowDown, ArrowUpRight, MoveRight } from 'lucide-react';
import type { SceneRegistryEntry } from '../../types/scene';
import { routeHref } from '../../routing';
import { SceneCover } from '../common/SceneCover';

interface HomeHeroProps {
  featured: SceneRegistryEntry;
  effectCount: number;
  categoryCount: number;
}

/**
 * 首页只负责“发现”。首屏是一张全铺展签：作品图直接铺满右半屏，
 * 文案压在左侧渐隐层上；只有一个主 CTA 指向本期精选，另一个入口是安静的索引跳转。
 */
export function HomeHero({ featured, effectCount, categoryCount }: HomeHeroProps) {
  const scrollToGallery = () => {
    document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="relative min-h-[520px] overflow-hidden border-b border-white/10 lg:min-h-[620px]">
      <div className="absolute inset-0">
        <SceneCover
          src={featured.coverImage}
          alt={featured.title}
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-center opacity-80"
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/60 via-[#0d0a14] to-violet-950/50">
              <span className="ui-cjk-title text-4xl text-rose-100">{featured.title}</span>
            </div>
          }
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#050408] via-[#050408]/92 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050408] via-transparent to-black/40" />
      </div>

      <div className="editorial-in relative mx-auto flex min-h-[520px] max-w-[1600px] flex-col justify-end px-5 pb-12 pt-24 sm:px-8 lg:min-h-[620px] lg:pb-16">
        <div className="flex items-center gap-3">
          <span className="ui-eyebrow">Featured · {featured.indexLabel}</span>
          <span aria-hidden="true" className="h-px w-10 bg-rose-400/45" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-500">
            Three.js / GLSL
          </span>
        </div>

        <h1
          className="ui-cjk-title mt-6 max-w-4xl text-[2.75rem] leading-[1.04] sm:text-6xl lg:text-[4.75rem]"
          style={{ textWrap: 'balance' }}
        >
          每一束微光，
          <br />
          都从代码里生长
        </h1>

        <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-zinc-300">
          一个以程序化几何、物理光学与粒子系统为材料的实时作品集。从作品索引进入详情，
          理解创作设定，再进入可交互的三维场景。
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
          <a href={routeHref.detail(featured.id)} className="ui-primary">
            查看本期精选 · {featured.title}
            <ArrowUpRight className="h-4 w-4" />
          </a>
          <button type="button" onClick={scrollToGallery} className="ui-quiet">
            浏览作品索引
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>

        <dl className="mt-12 grid max-w-2xl grid-cols-3 border-t border-white/10 pt-5">
          <div>
            <dt className="text-[11px] text-zinc-500">实时作品</dt>
            <dd className="ui-num mt-1 text-lg text-zinc-100">{String(effectCount).padStart(2, '0')}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">创作系列</dt>
            <dd className="ui-num mt-1 text-lg text-zinc-100">{String(categoryCount).padStart(2, '0')}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-zinc-500">精选作品</dt>
            <dd className="mt-1 flex items-center gap-1.5 text-sm text-zinc-100">
              {featured.subtitle}
              <MoveRight className="h-3.5 w-3.5 text-rose-300/80" />
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
