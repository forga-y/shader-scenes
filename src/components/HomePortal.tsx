import { SCENES_REGISTRY } from '../registry/scenesRegistry';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';
import { SceneGallery } from './home/SceneGallery';
import { HomeHero } from './home/HomeHero';

const FEATURED_EFFECT_ID = 'peony-glow';

/**
 * 首页 = 发现层。全铺首屏负责建立气质，索引区负责扫描与筛选；
 * 工程说明与作品细节分别由 #/studio 与 #/effects/<id> 承载。
 */
export function HomePortal() {
  const featured =
    SCENES_REGISTRY.find((item) => item.id === FEATURED_EFFECT_ID) ?? SCENES_REGISTRY[0];
  const categoryCount = new Set(SCENES_REGISTRY.map((item) => item.category)).size;

  return (
    <div id="top" className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="home" />

      <main>
        <HomeHero
          featured={featured}
          effectCount={SCENES_REGISTRY.length}
          categoryCount={categoryCount}
        />
        <SceneGallery effects={SCENES_REGISTRY} />
      </main>

      <footer className="mt-4 border-t border-white/10">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-5 py-8 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Shader Scenes · 实时程序化着色器场景</p>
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
