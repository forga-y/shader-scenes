import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { EFFECTS_REGISTRY } from '../registry/effectsRegistry';
import { routeHref } from '../routing';
import type { EffectRegistryEntry } from '../types/effect';
import { formatEffectPrompt } from '../utils/effectPrompt';
import { EffectCover } from './common/EffectCover';
import { SiteHeader } from './SiteHeader';

interface EffectDetailPageProps {
  entry: EffectRegistryEntry;
  onDownloadZip: () => void;
  isExporting: boolean;
}

type CopyState = 'idle' | 'copied' | 'error';

function copyViaTextarea(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

function usePromptCopy(entry: EffectRegistryEntry) {
  const [copyState, setCopyState] = useState<CopyState>('idle');

  useEffect(() => {
    setCopyState('idle');
  }, [entry.id]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2400);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const copy = async () => {
    const text = formatEffectPrompt(entry);
    let copied = false;

    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = copyViaTextarea(text);
    }

    setCopyState(copied ? 'copied' : 'error');
  };

  return { copyState, copy };
}

function CopyPromptButton({
  copyState,
  onCopy,
  variant = 'secondary',
}: {
  copyState: CopyState;
  onCopy: () => void;
  variant?: 'primary' | 'secondary';
}) {
  const label =
    copyState === 'copied'
      ? '提示词已复制'
      : copyState === 'error'
        ? '复制失败，请重试'
        : '复制生成提示词';

  const base =
    'inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors';
  const tone =
    variant === 'primary'
      ? 'bg-rose-600 text-white hover:bg-rose-500'
      : 'border border-white/12 bg-white/4 text-zinc-200 hover:border-white/25 hover:bg-white/8';

  return (
    <button type="button" onClick={onCopy} className={`${base} ${tone}`}>
      {copyState === 'copied' ? (
        <Check className="h-4 w-4 text-emerald-300" />
      ) : (
        <Copy className="h-4 w-4" />
      )}
      <span>{label}</span>
    </button>
  );
}

/**
 * 详情页 = 理解层。承接首页的作品发现，并在进入实时视口前
 * 完整交代创作陈述、实现要点、配色与可复制的结构化提示词。
 */
export function EffectDetailPage({ entry, onDownloadZip, isExporting }: EffectDetailPageProps) {
  const { copyState, copy } = usePromptCopy(entry);

  const currentIndex = EFFECTS_REGISTRY.findIndex((item) => item.id === entry.id);
  const total = EFFECTS_REGISTRY.length;
  const prevEntry = EFFECTS_REGISTRY[(currentIndex - 1 + total) % total];
  const nextEntry = EFFECTS_REGISTRY[(currentIndex + 1) % total];

  const related = useMemo(() => {
    const others = EFFECTS_REGISTRY.filter((item) => item.id !== entry.id);
    const sameCategory = others.filter((item) => item.category === entry.category);
    const otherCategories = others.filter((item) => item.category !== entry.category);
    return [...sameCategory, ...otherCategories].slice(0, 3);
  }, [entry.id, entry.category]);

  const prompt = entry.detail.prompt;

  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="detail" onDownloadZip={onDownloadZip} isExporting={isExporting} />

      <main className="mx-auto max-w-[1280px] px-5 pb-20 pt-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <a
            href={routeHref.home}
            className="inline-flex items-center gap-1.5 text-zinc-400 transition-colors hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回作品集
          </a>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
            作品 {entry.indexLabel} / {String(total).padStart(2, '0')}
          </span>
        </div>

        <section className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0b0912]">
              <EffectCover
                src={entry.coverImage}
                alt={entry.title}
                loading="eager"
                decoding="async"
                className="aspect-[4/3] w-full object-cover"
                fallback={
                  <div className="flex aspect-[4/3] w-full items-center justify-center bg-gradient-to-br from-rose-950/50 via-[#0b0912] to-violet-950/40 px-8">
                    <span className="font-display text-3xl text-rose-100">{entry.title}</span>
                  </div>
                }
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" />

              <div className="absolute left-4 top-4 flex items-center gap-2">
                <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-1 font-mono text-[10px] tabular-nums text-white/90 backdrop-blur-sm">
                  {entry.indexLabel}
                </span>
                <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-zinc-200 backdrop-blur-sm">
                  {entry.categoryLabel}
                </span>
              </div>

              {entry.coverCaption && (
                <p className="absolute inset-x-4 bottom-4 text-xs text-zinc-200">
                  {entry.coverCaption}
                </p>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-4 border-t border-white/8 pt-4">
              <div>
                <dt className="text-[11px] text-zinc-500">配色方案</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-zinc-200">
                  {entry.palettes.length} 套
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-zinc-500">实时参数</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-zinc-200">
                  {entry.params.length} 项
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-zinc-500">发布年份</dt>
                <dd className="mt-1 font-mono text-sm tabular-nums text-zinc-200">{entry.year}</dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col lg:col-span-5 lg:pt-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
              {entry.categoryLabel} · {entry.year}
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-zinc-50 sm:text-5xl">
              {entry.title}
            </h1>
            <p className="mt-2 text-sm font-medium tracking-wide text-zinc-400">{entry.subtitle}</p>

            <div className="mt-7 space-y-4 text-[15px] leading-relaxed text-zinc-300">
              {entry.detail.statement.map((paragraph, index) => (
                <p key={index} className={index === 0 ? 'text-zinc-200' : undefined}>
                  {paragraph}
                </p>
              ))}
            </div>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href={routeHref.viewport(entry.id)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
              >
                <Play className="h-4 w-4 fill-current" />
                进入实时场景
              </a>
              <CopyPromptButton copyState={copyState} onCopy={copy} />
            </div>

            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs leading-relaxed text-zinc-500">
              <span>实时场景支持切换配色、调节参数、拖拽时间轴，并可随时返回本页继续阅读。</span>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('prompt')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="font-medium text-rose-300/90 transition-colors hover:text-rose-200"
              >
                查看生成提示词 ↓
              </button>
            </p>
            <span role="status" className="sr-only">
              {copyState === 'copied'
                ? '提示词已复制到剪贴板'
                : copyState === 'error'
                  ? '提示词复制失败，请重试'
                  : ''}
            </span>
          </div>
        </section>

        <section className="mt-16 grid grid-cols-1 gap-12 border-t border-white/8 pt-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
              Implementation
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
              实现要点
            </h2>
            <ol className="mt-7 space-y-5">
              {entry.highlights.map((highlight, index) => (
                <li
                  key={highlight}
                  className="flex gap-4 border-b border-white/8 pb-5 last:border-b-0 last:pb-0"
                >
                  <span className="mt-0.5 font-mono text-[11px] tabular-nums text-rose-300/80">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <p className="text-sm leading-relaxed text-zinc-300">{highlight}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-9 lg:col-span-5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">技术栈</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {entry.techStack.map((tech) => (
                  <li
                    key={tech}
                    className="rounded-full border border-white/10 bg-white/4 px-3 py-1.5 text-xs text-zinc-300"
                  >
                    {tech}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-zinc-100">配色方案</h2>
              <ul className="mt-3 space-y-2">
                {entry.palettes.map((palette) => (
                  <li
                    key={palette.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0a0810] px-3 py-2.5"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex -space-x-1" aria-hidden="true">
                        <span
                          className="h-4 w-4 rounded-full border border-white/25"
                          style={{ backgroundColor: palette.swatch }}
                        />
                        {palette.secondarySwatch && (
                          <span
                            className="h-4 w-4 rounded-full border border-white/25"
                            style={{ backgroundColor: palette.secondarySwatch }}
                          />
                        )}
                      </span>
                      <span className="truncate text-sm text-zinc-300">{palette.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                      {palette.swatch}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="prompt" className="mt-16 scroll-mt-24 border-t border-white/8 pt-12">
          <div className="rounded-2xl border border-white/10 bg-[#0a0810] p-6 sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="max-w-xl">
                <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
                  Generation Prompt
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
                  专业生成提示词
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                  提示词与作品实现同源维护，可直接交给后续 Skill 或生成式流程，保持构图、材质与工程约束一致。
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <span className="rounded-full border border-white/12 bg-white/4 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-300">
                  {prompt.version}
                </span>
                <CopyPromptButton copyState={copyState} onCopy={copy} />
              </div>
            </div>

            <p className="mt-7 border-l-2 border-rose-400/60 pl-4 text-sm leading-relaxed text-zinc-200">
              {prompt.summary}
            </p>

            <div className="mt-7 grid grid-cols-1 gap-x-10 gap-y-7 md:grid-cols-2">
              {prompt.sections.map((section) => (
                <div key={section.label} className="border-t border-white/8 pt-4">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-rose-300/80">
                    {section.label}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-300">{section.content}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 border-t border-white/8 pt-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <ShieldCheck className="h-4 w-4 text-rose-300" />
                硬性约束
              </h3>
              <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
                {prompt.constraints.map((constraint, index) => (
                  <li key={constraint} className="flex gap-2.5 text-sm leading-relaxed text-zinc-400">
                    <span className="mt-1 font-mono text-[10px] tabular-nums text-rose-300/70">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{constraint}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <nav aria-label="相邻作品" className="mt-16 grid grid-cols-1 gap-4 border-t border-white/8 pt-8 sm:grid-cols-2">
          <a
            href={routeHref.detail(prevEntry.id)}
            className="group flex items-center gap-4 rounded-xl border border-white/10 bg-[#0a0810] p-4 transition-colors hover:border-rose-400/40"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-rose-300" />
            <span className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                上一件 · {prevEntry.indexLabel}
              </span>
              <span className="mt-1 block truncate font-display text-lg font-semibold text-zinc-100">
                {prevEntry.title}
              </span>
            </span>
          </a>

          <a
            href={routeHref.detail(nextEntry.id)}
            className="group flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#0a0810] p-4 text-right transition-colors hover:border-rose-400/40 sm:text-right"
          >
            <span className="min-w-0">
              <span className="block font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                下一件 · {nextEntry.indexLabel}
              </span>
              <span className="mt-1 block truncate font-display text-lg font-semibold text-zinc-100">
                {nextEntry.title}
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-rose-300" />
          </a>
        </nav>

        <section className="mt-16">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
              继续浏览
            </h2>
            <a
              href={routeHref.home}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-100"
            >
              全部作品
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {related.map((item) => (
              <a
                key={item.id}
                href={routeHref.detail(item.id)}
                className="group overflow-hidden rounded-xl border border-white/10 bg-[#0a0810] transition-colors hover:border-rose-400/40"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[#110d1a]">
                  <EffectCover
                    src={item.coverImage}
                    alt={item.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    fallback={
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-rose-950/50 to-zinc-900">
                        <span className="font-display text-sm text-zinc-300">{item.title}</span>
                      </div>
                    }
                  />
                </div>
                <div className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-[11px] text-zinc-500">{item.categoryLabel}</p>
                    <h3 className="mt-1 truncate font-display text-lg font-semibold text-zinc-100 transition-colors group-hover:text-rose-100">
                      {item.title}
                    </h3>
                  </div>
                  <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-zinc-500 transition-colors group-hover:text-rose-300" />
                </div>
              </a>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/8">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-5 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Luminaria Studio · 实时生成艺术</span>
          <a href={routeHref.studio} className="transition-colors hover:text-zinc-200">
            工程说明
          </a>
        </div>
      </footer>
    </div>
  );
}
