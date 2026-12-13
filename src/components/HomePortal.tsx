import { EFFECTS_REGISTRY } from '../registry/effectsRegistry';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';
import { EffectGallery } from './home/EffectGallery';
import { HomeHero } from './home/HomeHero';

interface HomePortalProps {
  onDownloadZip: () => void;
  isExporting: boolean;
}

const FEATURED_EFFECT_ID = 'peony-glow';

/**
 * 首页 = 发现层。只保留品牌主张、精选入口与作品索引，
 * 工程说明与作品细节分别由 #/studio 与 #/effects/<id> 承载。
 */
export function HomePortal({ onDownloadZip, isExporting }: HomePortalProps) {
  const featured =
    EFFECTS_REGISTRY.find((item) => item.id === FEATURED_EFFECT_ID) ?? EFFECTS_REGISTRY[0];
  const categoryCount = new Set(EFFECTS_REGISTRY.map((item) => item.category)).size;

  return (
    <div id="top" className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="home" onDownloadZip={onDownloadZip} isExporting={isExporting} />

      <main className="mx-auto max-w-[1280px] px-5 sm:px-6">
        <HomeHero
          featured={featured}
          effectCount={EFFECTS_REGISTRY.length}
          categoryCount={categoryCount}
        />
        <EffectGallery effects={EFFECTS_REGISTRY} />
      </main>

      <footer className="mt-20 border-t border-white/8">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-5 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Luminaria Studio · 实时生成艺术</p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href={routeHref.studio} className="transition-colors hover:text-zinc-200">
              工程说明
            </a>
            <a
              href={routeHref.detail(featured.id)}
              className="transition-colors hover:text-zinc-200"
            >
              本期精选 · {featured.title}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
