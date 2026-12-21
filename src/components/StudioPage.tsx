import { ArrowUpRight } from 'lucide-react';
import { SCENES_REGISTRY } from '../registry/scenesRegistry';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';
import { ArchitectureAudit } from './studio/ArchitectureAudit';
import { ExtensibilityGuide } from './studio/ExtensibilityGuide';
import { TechBlueprint } from './studio/TechBlueprint';
import { STUDIO_METRICS } from './studio/studioContent';

/**
 * 工程说明独立页：只回答「这套作品如何持续生长」。
 * 信息按证据链排列：共享内核 → 单件案例 → 架构评审 → 扩展方式。
 * 全页唯一的主动作是底部的「打开作品集」。
 */
export function StudioPage() {
  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="studio" />

      <main className="mx-auto max-w-[1600px] px-5 sm:px-8">
        <section className="border-b border-white/10 pb-14 pt-10 lg:pb-20 lg:pt-14">
          <div className="flex items-start justify-between gap-6">
            <p className="ui-eyebrow">Engineering Notes · 2026</p>
            <a href={routeHref.home} className="ui-quiet shrink-0">
              返回作品集
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <h1
            className="ui-cjk-title mt-12 max-w-4xl text-[2.75rem] leading-[1.08] sm:text-6xl lg:text-[4.5rem]"
            style={{ textWrap: 'balance' }}
          >
            让作品持续生长的
            <br />
            基础设施
          </h1>

          <p className="mt-7 max-w-2xl text-[15px] leading-relaxed text-zinc-400">
            Luminaria Studio 由一套共享渲染内核驱动，每个作品都是独立插件。
            首页负责发现，详情页负责理解，实时视口负责体验；三者共享同一份注册表与详情数据。
          </p>

          <dl className="mt-14 grid grid-cols-2 border-t border-white/10 pt-6 sm:grid-cols-4">
            {STUDIO_METRICS.map((metric, index) => (
              <div
                key={metric.id}
                className={index === 0 ? undefined : 'border-l border-white/10 pl-5 sm:pl-6'}
              >
                <dt className="text-[11px] text-zinc-600">{metric.label}</dt>
                <dd className="ui-num mt-2 text-lg text-zinc-100">
                  {metric.id === 'effects' ? `${SCENES_REGISTRY.length} 件` : metric.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <TechBlueprint />
        <ArchitectureAudit />
        <ExtensibilityGuide />

        <section className="flex flex-col gap-7 border-t border-white/10 py-14 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-eyebrow">Gallery</p>
            <h2 className="ui-cjk-title mt-3 text-2xl">继续浏览作品</h2>
            <p className="mt-2 text-sm text-zinc-500">
              回到画廊，选择一件作品阅读它的创作设定与生成提示词。
            </p>
          </div>
          <a href={routeHref.home} className="ui-primary shrink-0">
            打开作品集
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </section>
      </main>

      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-5 py-8 text-xs text-zinc-600 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>Luminaria Studio · 工程说明</span>
          <span>共享渲染内核 · 插件式效果注册 · 详情与提示词同源</span>
        </div>
      </footer>
    </div>
  );
}
