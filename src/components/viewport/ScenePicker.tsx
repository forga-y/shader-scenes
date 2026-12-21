import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SCENES_REGISTRY } from '../../registry/scenesRegistry';
import type { SceneRegistryEntry } from '../../types/scene';
import { SelectMenu, type SelectMenuOption } from '../ui/SelectMenu';

interface ScenePickerProps {
  entry: SceneRegistryEntry;
  onSelectEffect: (effectId: string) => void;
}

const SCENE_OPTIONS: SelectMenuOption[] = SCENES_REGISTRY.map((item) => ({
  id: item.id,
  label: item.title,
  description: item.categoryLabel,
  badge: item.indexLabel,
  swatch: item.palettes[0]?.swatch ?? '#fb7185',
}));

/**
 * 语义化场景选择器：前后步进 + 公共下拉菜单。
 * 开关、关闭与焦点逻辑由 SelectMenu 统一托管，场景数量增长时布局保持稳定。
 * v7.8：顶栏改为画廊展签——去掉带框卡片，编号 / 中文标题 / 拉丁副题直接落在画面上。
 */
export function ScenePicker({ entry, onSelectEffect }: ScenePickerProps) {
  const currentIndex = SCENES_REGISTRY.findIndex((item) => item.id === entry.id);

  const stepScene = (delta: number) => {
    if (SCENES_REGISTRY.length === 0) return;
    const nextIndex =
      (currentIndex + delta + SCENES_REGISTRY.length) % SCENES_REGISTRY.length;
    onSelectEffect(SCENES_REGISTRY[nextIndex].id);
  };

  return (
    <div className="flex w-full items-center sm:w-auto">
      <div className="flex h-8 w-full items-center gap-0.5 sm:w-auto">
        <button
          type="button"
          title="上一个场景"
          aria-label="上一个场景"
          onClick={() => stepScene(-1)}
          className="hidden h-8 w-6 items-center justify-center text-zinc-500 transition-colors hover:text-white lg:inline-flex"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <SelectMenu
          value={entry.id}
          options={SCENE_OPTIONS}
          onChange={onSelectEffect}
          ariaLabel="切换实时三维场景"
          panelTitle={`切换实时三维场景 (${SCENES_REGISTRY.length})`}
          className="h-full min-w-0 flex-1 sm:flex-none"
          triggerClassName="flex h-full w-full min-w-0 items-center gap-2 px-0.5 text-left transition-colors hover:text-white sm:w-auto"
          panelClassName="absolute left-0 top-[calc(100%+0.75rem)] z-50 w-[calc(100vw-2rem)] sm:w-[22rem]"
          triggerContent={
            <>
              <span className="font-mono text-[11px] tracking-[0.18em] text-rose-300/90">
                {entry.indexLabel}
              </span>
              <span className="min-w-0 flex-1 truncate whitespace-nowrap font-cn text-[15px] tracking-[0.12em] text-zinc-50 sm:flex-none">
                {entry.title}
              </span>
              <span className="hidden whitespace-nowrap font-display text-[13px] italic tracking-wide text-zinc-400 xl:inline">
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
          className="hidden h-8 w-6 items-center justify-center text-zinc-500 transition-colors hover:text-white lg:inline-flex"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
