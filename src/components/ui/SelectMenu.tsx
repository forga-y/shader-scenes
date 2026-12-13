import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectMenuOption {
  id: string;
  label: string;
  description?: string;
  /** 序号、快捷键等短标记 */
  badge?: string;
  /** 色板圆点；与 leading 二选一 */
  swatch?: string;
  /** 自定义前缀图标或色块 */
  leading?: ReactNode;
}

interface SelectMenuProps {
  value: string;
  options: readonly SelectMenuOption[];
  onChange: (id: string) => void;
  /** 下拉面板的无障碍名称 */
  ariaLabel: string;
  /** 触发器内部内容，组件会自动追加展开箭头 */
  triggerContent: ReactNode;
  panelTitle?: string;
  className?: string;
  triggerClassName?: string;
  /**
   * 面板定位与宽度类。传入时会完全替换默认定位，
   * 便于在顶栏、侧栏或移动端使用不同的展开策略。
   */
  panelClassName?: string;
}

const DEFAULT_PANEL_CLASS =
  'absolute left-0 top-[calc(100%+0.5rem)] z-50 w-[min(22rem,calc(100vw-1.5rem))]';

/**
 * 公共下拉选择组件：统一处理开关、点外关闭、Esc、焦点归位、
 * 列表滚动与 ARIA 语义，业务侧只需提供选项与触发器内容。
 */
export function SelectMenu({
  value,
  options,
  onChange,
  ariaLabel,
  triggerContent,
  panelTitle,
  className,
  triggerClassName,
  panelClassName,
}: SelectMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const panelPosition = panelClassName ?? DEFAULT_PANEL_CLASS;

  // 选项变更后自动收起，避免切换场景后残留旧面板。
  useEffect(() => {
    setOpen(false);
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectOption = (optionId: string) => {
    setOpen(false);
    onChange(optionId);
    triggerRef.current?.focus();
  };

  return (
    <div ref={wrapperRef} className={`relative ${className ?? ''}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClassName}
      >
        {triggerContent}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={panelId}
          role="listbox"
          aria-label={ariaLabel}
          className={`${panelPosition} overflow-hidden rounded-xl border border-white/14 bg-[#0b0912]/98 p-1.5 shadow-[0_24px_64px_rgba(0,0,0,0.78)]`}
        >
          {panelTitle && (
            <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-zinc-400">
              {panelTitle}
            </div>
          )}

          <div className="studio-scrollbar max-h-[min(20rem,calc(100dvh-9rem))] space-y-0.5 overflow-y-auto overscroll-contain pr-0.5">
            {options.map((option) => {
              const active = option.id === value;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => selectOption(option.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-rose-600/20 text-white'
                      : 'text-zinc-300 hover:bg-white/6 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    {option.leading ??
                      (option.swatch ? (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: option.swatch }}
                        />
                      ) : null)}

                    {option.badge && (
                      <span className="shrink-0 font-mono text-xs tabular-nums text-rose-400">
                        {option.badge}
                      </span>
                    )}

                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{option.label}</span>
                      {option.description && (
                        <span className="block truncate text-[11px] text-zinc-400">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </span>

                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
