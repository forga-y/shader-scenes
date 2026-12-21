import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, X } from 'lucide-react';
import type { SceneRegistryEntry } from '../types/scene';
import { formatScenePrompt } from '../utils/scenePrompt';

interface PromptReaderProps {
  entry: SceneRegistryEntry;
  open: boolean;
  onClose: () => void;
}

type CopyState = 'idle' | 'copied' | 'error';

const PREVIEW_CHARS = 360;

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

/**
 * 全屏提示词阅读器：详情页面不放长文档，用户主动打开后再逐段阅读。
 * 一次只呈现一个规格段落，避免「两列文字墙」和多段内容互相抢注意力。
 */
export function PromptReader({ entry, open, onClose }: PromptReaderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const prompt = entry.detail.prompt;
  const items = useMemo(
    () => [
      { id: 'summary', label: '摘要', chars: prompt.summary.length },
      ...prompt.sections.map((section, index) => ({
        id: `section-${index}`,
        label: section.label,
        chars: section.content.length,
      })),
      {
        id: 'constraints',
        label: '硬性约束',
        chars: prompt.constraints.reduce((sum, item) => sum + item.length, 0),
      },
    ],
    [prompt],
  );

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    setExpanded(false);
    setCopyState('idle');
    closeRef.current?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const active = items[activeIndex];
  const activeSectionIndex = activeIndex - 1;
  const isSection = activeSectionIndex >= 0 && activeSectionIndex < prompt.sections.length;
  const isConstraints = active.id === 'constraints';
  const sectionContent = isSection ? prompt.sections[activeSectionIndex].content : '';
  const needsPreview = isSection && sectionContent.length > PREVIEW_CHARS;
  const shownContent =
    needsPreview && !expanded
      ? `${sectionContent.slice(0, PREVIEW_CHARS).trimEnd()}…`
      : sectionContent;

  const copyPrompt = async () => {
    const text = formatScenePrompt(entry);
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = copyViaTextarea(text);
    }
    setCopyState(copied ? 'copied' : 'error');
    window.setTimeout(() => setCopyState('idle'), 2400);
  };

  const go = (index: number) => {
    setActiveIndex(Math.max(0, Math.min(items.length - 1, index)));
    setExpanded(false);
  };

  const copyLabel =
    copyState === 'copied' ? '已复制' : copyState === 'error' ? '复制失败' : '复制完整提示词';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050408]/98 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label={`${entry.title} 生成提示词规格`}
    >
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5 sm:px-8">
        <div className="flex items-baseline gap-4">
          <p className="ui-eyebrow">Generation Prompt · {prompt.version}</p>
          <p className="ui-cjk-title hidden text-sm text-zinc-200 sm:block">{entry.title}</p>
        </div>
        <div className="flex items-center gap-6">
          <button type="button" onClick={copyPrompt} className="ui-quiet">
            {copyState === 'copied' ? (
              <Check className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copyLabel}
          </button>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭提示词阅读器"
            className="text-zinc-500 transition-colors hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="mx-auto grid h-[calc(100dvh-4rem)] max-w-[1600px] grid-cols-1 lg:grid-cols-12">
        <aside className="hidden border-r border-white/10 py-8 pr-8 lg:col-span-3 lg:block">
          <p className="ui-eyebrow">Spec Index</p>
          <ol className="mt-6">
            {items.map((item, index) => {
              const current = index === activeIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => go(index)}
                    className={`flex w-full items-baseline justify-between gap-3 border-b py-3.5 text-left text-xs transition-colors ${
                      current
                        ? 'border-rose-400/70 text-zinc-50'
                        : 'border-white/8 text-zinc-500 hover:text-zinc-100'
                    }`}
                  >
                    <span className="flex items-baseline gap-3">
                      <span className="ui-num text-[10px] text-rose-300/70">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span>{item.label}</span>
                    </span>
                    <span className="ui-num text-[10px] text-zinc-600">{item.chars}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-8 text-[11px] leading-relaxed text-zinc-600">
            一次只阅读一个段落。按 Esc 返回详情页；完整文本可通过右上角一次性复制。
          </p>
        </aside>

        <div className="studio-scrollbar overflow-y-auto px-5 py-8 sm:px-8 lg:col-span-9">
          <div className="mx-auto max-w-3xl pb-12">
            <div className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-5">
              <div className="flex items-baseline gap-4">
                <span className="ui-num text-[11px] text-rose-300/80">
                  {String(activeIndex + 1).padStart(2, '0')}
                </span>
                <h2 className="ui-cjk-title text-2xl">{active.label}</h2>
              </div>
              <span className="ui-num text-[10px] text-zinc-600">{active.chars} 字</span>
            </div>

            <div className="mt-7">
              {active.id === 'summary' && (
                <p className="border-l-2 border-rose-400/60 pl-5 text-[15px] leading-[1.95] text-zinc-200">
                  {prompt.summary}
                </p>
              )}

              {isSection && (
                <>
                  <p className="text-[13px] leading-[2] text-zinc-400">{shownContent}</p>
                  {needsPreview && (
                    <button
                      type="button"
                      onClick={() => setExpanded((previous) => !previous)}
                      className="ui-quiet mt-6"
                    >
                      {expanded ? '收起为摘要' : '展开本段全文'}
                      <ArrowRight
                        className={`h-3.5 w-3.5 transition-transform ${
                          expanded ? '-rotate-90' : ''
                        }`}
                      />
                    </button>
                  )}
                </>
              )}

              {isConstraints && (
                <ol className="divide-y divide-white/8 border-t border-white/8">
                  {prompt.constraints.map((constraint, index) => (
                    <li key={constraint} className="flex gap-4 py-4">
                      <span className="ui-num mt-0.5 shrink-0 text-[10px] text-rose-300/70">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="text-[13px] leading-[1.85] text-zinc-400">{constraint}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <div className="mt-12 flex items-center justify-between border-t border-white/10 pt-5">
              <button
                type="button"
                onClick={() => go(activeIndex - 1)}
                disabled={activeIndex === 0}
                className="ui-quiet disabled:pointer-events-none disabled:opacity-30"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                上一段
              </button>
              <span className="ui-num text-[10px] text-zinc-600">
                {activeIndex + 1} / {items.length}
              </span>
              <button
                type="button"
                onClick={() => go(activeIndex + 1)}
                disabled={activeIndex === items.length - 1}
                className="ui-quiet disabled:pointer-events-none disabled:opacity-30"
              >
                下一段
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
