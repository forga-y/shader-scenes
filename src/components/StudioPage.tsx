import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { EFFECTS_REGISTRY } from '../registry/effectsRegistry';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';
import { ArchitectureAudit } from './studio/ArchitectureAudit';
import { ExtensibilityGuide } from './studio/ExtensibilityGuide';
import { TechBlueprint } from './studio/TechBlueprint';
import { EXPERIENCE_LAYERS, STUDIO_METRICS } from './studio/studioContent';

interface StudioPageProps {
  onDownloadZip: () => void;
  isExporting: boolean;
}

/**
 * 工程说明独立页：承接原首页中的架构评审、案例研究与扩展指南，
 * 让首页保持轻量，同时为需要深入工程细节的读者保留完整上下文。
 */
export function StudioPage({ onDownloadZip, isExporting }: StudioPageProps) {
  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="studio" onDownloadZip={onDownloadZip} isExporting={isExporting} />

      <main className="mx-auto max-w-[1280px] px-5 pb-20 sm:px-6">
        <section className="grid grid-cols-1 gap-10 pb-14 pt-12 lg:grid-cols-12 lg:pt-16">
          <div className="lg:col-span-8">
            <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
              <span aria-hidden="true" className="h-px w-8 bg-rose-400/60" />
              Engineering Notes · 2026
            </p>
            <h1
              className="mt-6 max-w-3xl font-display text-4xl font-semibold leading-[1.08] tracking-tight text-zinc-50 sm:text-5xl"
              style={{ textWrap: 'balance' }}
            >
              让作品持续生长的
              <br className="hidden sm:block" />
              基础设施
            </h1>
            <p className="mt-6 max-w-2xl text-[15px] leading-relaxed text-zinc-300">
              Luminaria Studio 由一套共享渲染内核驱动，每个作品都是独立插件。首页负责发现，详情页负责理解，实时视口负责体验；三者共享同一份注册表与详情数据。
            </p>
          </div>

          <div className="flex items-end lg:col-span-4 lg:justify-end">
            <a
              href={routeHref.home}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/12 bg-white/4 px-4 text-sm font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/8"
            >
              <ArrowLeft className="h-4 w-4" />
              返回作品集
            </a>
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-6 border-y border-white/8 py-6 sm:grid-cols-4">
          {STUDIO_METRICS.map((metric) => (
            <div key={metric.id}>
              <dt className="text-[11px] text-zinc-500">{metric.label}</dt>
              <dd className="mt-1 font-mono text-base font-medium text-zinc-100">
                {metric.id === 'effects' ? `${EFFECTS_REGISTRY.length} 件` : metric.value}
              </dd>
            </div>
          ))}
        </dl>

        <section className="mt-16">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
              Information Architecture
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
              三层信息架构
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              每一层只回答一个问题：有什么作品、这件作品为什么成立、以及它在实时场景中如何被体验。
            </p>
          </div>

          <ol className="mt-8 grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/8 md:grid-cols-3">
            {EXPERIENCE_LAYERS.map((layer) => (
              <li key={layer.index} className="flex flex-col bg-[#0a0810] p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] tabular-nums text-rose-300/80">
                    {layer.index}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/4 px-2.5 py-1 text-[10px] font-medium text-zinc-300">
                    {layer.layer}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-xl font-semibold text-zinc-50">{layer.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-zinc-400">{layer.detail}</p>
                <code className="mt-5 block font-mono text-[11px] text-zinc-500">{layer.route}</code>
              </li>
            ))}
          </ol>
        </section>

        <TechBlueprint />

        <ArchitectureAudit onDownloadZip={onDownloadZip} isExporting={isExporting} />

        <ExtensibilityGuide />

        <section className="mt-20 flex flex-col items-start justify-between gap-5 rounded-2xl border border-white/10 bg-[#0b0912] p-6 sm:flex-row sm:items-center sm:p-8">
          <div>
            <h2 className="font-display text-2xl font-semibold text-zinc-50">继续浏览作品</h2>
            <p className="mt-1 text-sm text-zinc-400">
              回到画廊，选择一件作品阅读它的创作设定与生成提示词。
            </p>
          </div>
          <a
            href={routeHref.home}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
          >
            打开作品集
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </section>
      </main>

      <footer className="border-t border-white/8">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-5 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Luminaria Studio · 工程说明</span>
          <span>共享渲染内核 · 插件式效果注册 · 详情与提示词同源</span>
        </div>
      </footer>
    </div>
  );
}
