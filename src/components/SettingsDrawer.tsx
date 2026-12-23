import { RotateCcw, X } from 'lucide-react';
import type {
  CameraPreset,
  ScenePalette,
  SceneParamSchema,
  SceneParamValue,
} from '../types/scene';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  params: SceneParamSchema[];
  values: Record<string, SceneParamValue>;
  palettes: ScenePalette[];
  activePaletteId: string;
  cameraPresets: CameraPreset[];
  activePresetId: string;
  autoDrift: boolean;
  onParamChange: (key: string, value: SceneParamValue) => void;
  onPaletteChange: (paletteId: string) => void;
  onPresetSelect: (preset: CameraPreset) => void;
  onToggleAutoDrift: () => void;
  onResetDefaults: () => void;
}

/**
 * 右侧属性检查器：只管理镜头、配色与实时参数。
 * 配乐/音量属于底部播放条，不在这里重复出现；面板本身是一块全高磨砂层，
 * 不用圆角卡片与投影制造「可按压」的假 affordance。
 */
export function SettingsDrawer({
  open,
  onClose,
  params,
  values,
  palettes,
  activePaletteId,
  cameraPresets,
  activePresetId,
  autoDrift,
  onParamChange,
  onPaletteChange,
  onPresetSelect,
  onToggleAutoDrift,
  onResetDefaults,
}: SettingsDrawerProps) {
  if (!open) return null;

  const activePaletteName = palettes.find((p) => p.id === activePaletteId)?.name ?? '';

  const sectionClass = 'border-b border-white/10 px-5 py-5';
  const labelClass = 'ui-eyebrow';
  const quietButton =
    'inline-flex items-center gap-1.5 border-b border-white/20 pb-0.5 text-[11px] text-zinc-400 transition-colors hover:border-rose-300/70 hover:text-zinc-100';

  return (
    <aside
      aria-label="场景参数设置面板"
      className="studio-scrollbar fixed right-0 top-0 z-40 h-dvh w-[min(360px,100vw)] overflow-y-auto border-l border-white/10 bg-[#08080c]/94 backdrop-blur-xl"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#08080c]/96 px-5 py-4">
        <div>
          <p className={labelClass}>Inspector</p>
          <h2 className="ui-cjk-title mt-1 text-sm">场景参数</h2>
        </div>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onResetDefaults} className={quietButton}>
            <RotateCcw className="h-3 w-3" />
            重置
          </button>
          <button
            type="button"
            title="收起设置面板 (Esc)"
            aria-label="关闭设置面板"
            onClick={onClose}
            className="text-zinc-500 transition-colors hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <section className={sectionClass}>
        <div className="flex items-center justify-between">
          <span className={labelClass}>Camera</span>
          <button
            type="button"
            onClick={onToggleAutoDrift}
            aria-pressed={autoDrift}
            title={
              autoDrift
                ? '关闭自动运镜（拖拽或滚轮也可随时自由接管）'
                : '恢复自动运镜，平滑回到当前进度的导演镜头'
            }
            className={quietButton}
          >
            {autoDrift ? '自动运镜 · 开' : '自动运镜 · 关'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3">
          {cameraPresets.map((preset, index) => {
            const active = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                title={`${preset.label}（快捷键 ${index + 1}）`}
                onClick={() => onPresetSelect(preset)}
                style={
                  active
                    ? {
                        borderColor: 'color-mix(in srgb, var(--hud-accent, #e4e4e7) 80%, transparent)',
                        color: 'var(--hud-accent, #e4e4e7)',
                      }
                    : undefined
                }
                className={`border-b pb-1.5 text-left text-[11px] transition-colors ${
                  active ? '' : 'border-white/10 text-zinc-500 hover:text-zinc-100'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </section>

      {palettes.length > 0 && (
        <section className={sectionClass}>
          <div className="flex items-center justify-between">
            <span className={labelClass}>Palette</span>
            <span className="text-[11px] text-zinc-400">{activePaletteName}</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3">
            {palettes.map((palette) => {
              const active = palette.id === activePaletteId;
              const secondary = palette.secondarySwatch ?? palette.swatch;
              return (
                <button
                  key={palette.id}
                  type="button"
                  onClick={() => onPaletteChange(palette.id)}
                  style={
                    active
                      ? {
                          borderColor:
                            'color-mix(in srgb, var(--hud-accent, #e4e4e7) 80%, transparent)',
                        }
                      : undefined
                  }
                  className={`flex items-center gap-2 border-b pb-1.5 text-left text-[11px] transition-colors ${
                    active
                      ? 'text-zinc-50'
                      : 'border-white/10 text-zinc-500 hover:text-zinc-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-full border border-white/20"
                    style={{
                      background: `linear-gradient(135deg, ${palette.swatch} 50%, ${secondary} 50%)`,
                    }}
                  />
                  <span className="truncate">{palette.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className={sectionClass}>
        <div className="flex items-center justify-between">
          <span className={labelClass}>Parameters</span>
          <span className="ui-num text-[10px] text-zinc-600">
            {String(params.length).padStart(2, '0')}
          </span>
        </div>

        <div className="mt-5 space-y-5">
          {params.map((param) => {
            if (param.type === 'toggle') {
              const checked = Boolean(values[param.key] ?? param.defaultValue);
              return (
                <label key={param.key} className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs text-zinc-300">{param.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => onParamChange(param.key, !checked)}
                    style={
                      checked
                        ? {
                            borderColor: 'var(--hud-accent, #e4e4e7)',
                            backgroundColor:
                              'color-mix(in srgb, var(--hud-accent, #e4e4e7) 42%, rgba(12,12,18,0.88))',
                          }
                        : undefined
                    }
                    className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full border transition-colors ${
                      checked ? '' : 'border-white/20 bg-white/8'
                    }`}
                  >
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full bg-white transition-transform ${
                        checked ? 'translate-x-4' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              );
            }

            const current =
              typeof values[param.key] === 'number'
                ? (values[param.key] as number)
                : param.defaultValue;

            return (
              <label key={param.key} className="block space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{param.label}</span>
                  <span className="ui-num text-[11px] text-zinc-500">
                    {current.toFixed(2)}
                    {param.unit ? ` ${param.unit}` : ''}
                  </span>
                </div>
                <input
                  type="range"
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  value={current}
                  onChange={(event) => onParamChange(param.key, parseFloat(event.target.value))}
                  aria-label={param.label}
                  className="studio-slider w-full"
                />
              </label>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
