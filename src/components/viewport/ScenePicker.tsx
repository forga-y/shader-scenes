import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EFFECTS_REGISTRY } from '../../registry/effectsRegistry';
import type { EffectRegistryEntry } from '../../types/effect';
import { SelectMenu, type SelectMenuOption } from '../ui/SelectMenu';

interface ScenePickerProps {
  entry: EffectRegistryEntry;
  onSelectEffect: (effectId: string) => void;
}

const SCENE_OPTIONS: SelectMenuOption[] = EFFECTS_REGISTRY.map((item) => ({
  id: item.id,
  label: item.title,
  description: item.categoryLabel,
  badge: item.indexLabel,
  swatch: item.palettes[0]?.swatch ?? '#fb7185',
}));

/**
 * 语义化场景选择器：前后步进 + 公共下拉菜单。
 * 开关、关闭与焦点逻辑由 SelectMenu 统一托管，场景数量增长时布局保持稳定。
 */
export function ScenePicker({ entry, onSelectEffect }: ScenePickerProps) {
  const currentIndex = EFFECTS_REGISTRY.findIndex((item) => item.id === entry.id);

  const stepScene = (delta: number) => {
    if (EFFECTS_REGISTRY.length === 0) return;
    const nextIndex =
      (currentIndex + delta + EFFECTS_REGISTRY.length) % EFFECTS_REGISTRY.length;
    onSelectEffect(EFFECTS_REGISTRY[nextIndex].id);
  };

  return (
    <div className="flex w-full items-center sm:w-auto">
      <div className="flex h-9 w-full items-center rounded-lg border border-white/12 bg-[#0b0912]/92 sm:w-auto">
        <button
          type="button"
          title="上一个场景"
          aria-label="上一个场景"
          onClick={() => stepScene(-1)}
          className="hidden h-full items-center px-2 text-zinc-400 transition-colors hover:text-white lg:inline-flex"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <SelectMenu
          value={entry.id}
          options={SCENE_OPTIONS}
          onChange={onSelectEffect}
          ariaLabel="切换实时三维场景"
          panelTitle={`切换实时三维场景 (${EFFECTS_REGISTRY.length})`}
          className="h-full min-w-0 flex-1 sm:flex-none"
          triggerClassName="flex h-full w-full min-w-0 items-center gap-2 px-3 text-left transition-colors hover:bg-white/5 sm:w-auto lg:border-x lg:border-white/8"
          panelClassName="absolute left-0 top-[calc(100%+0.5rem)] z-50 w-[calc(100vw-2rem)] sm:w-[22rem]"
          triggerContent={
            <>
              <span className="font-mono text-xs tabular-nums text-rose-400">
                {entry.indexLabel}
              </span>
              <span className="min-w-0 flex-1 truncate whitespace-nowrap text-xs font-semibold text-zinc-100 sm:flex-none sm:text-sm">
                {entry.title}
              </span>
              <span className="hidden whitespace-nowrap text-xs text-zinc-400 lg:inline">
                {entry.subtitle}
              </span>
            </>
          }
        />

        <button
          type="button"
          title="下一个场景"
          aria-label="下一个场景"
          onClick={() => stepScene(1)}
          className="hidden h-full items-center px-2 text-zinc-400 transition-colors hover:text-white lg:inline-flex"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
