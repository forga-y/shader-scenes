import { Compass, RotateCcw, X } from 'lucide-react';
import { useAmbientAudio } from '../audio/AmbientAudioProvider';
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
 * 右上角展开式「参数与镜头设置」抽屉：
 * 专注于相机机位、自动运镜开关、光影配色与实时着色器参数调节，
 * 避免与底部时间轴播放条混淆，保持画布主体开阔通透。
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
  const {
    enabled: audioEnabled,
    supported: audioSupported,
    volume,
    setVolume,
    toggle: toggleAudio,
    track,
    playlist,
    selectTrack,
  } = useAmbientAudio();

  if (!open) return null;

  const activePaletteName = palettes.find((p) => p.id === activePaletteId)?.name ?? '';

  return (
    <aside
      aria-label="场景参数设置面板"
      className="studio-scrollbar fixed right-4 top-[7.25rem] z-30 max-h-[calc(100vh-180px)] w-[min(352px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white/12 bg-[#0b0a12]/94 shadow-[0_24px_64px_rgba(0,0,0,0.75)] lg:right-5 lg:top-16 lg:max-h-[calc(100vh-160px)]"
    >
      {/* 头部标题与重置/收起操作 */}
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/8 bg-[#0b0a12]/98 px-4 py-3">
        <span className="text-xs font-semibold tracking-wide text-zinc-100">
          场景参数设置
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title="恢复默认参数、配色与机位"
            onClick={onResetDefaults}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            <span>重置</span>
          </button>

          <button
            type="button"
            title="收起设置面板 (Esc)"
            aria-label="关闭设置面板"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="divide-y divide-white/8 px-4">
        {/* 0. 全站配乐：曲目信息、开关与音量 */}
        {audioSupported && (
          <section className="space-y-2.5 py-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-400">背景音乐</span>
              <button
                type="button"
                aria-pressed={audioEnabled}
                onClick={toggleAudio}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  audioEnabled
                    ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                    : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {audioEnabled ? '配乐开启' : '已静音'}
              </button>
            </div>

            {playlist.length > 0 && (
              <div className="space-y-1.5" role="radiogroup" aria-label="配乐曲目">
                {playlist.map((item) => {
                  const active = track?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => selectTrack(item.id)}
                      title={`播放《${item.title}》`}
                      className={`flex w-full items-baseline justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-rose-500/55 bg-rose-500/12 text-zinc-100'
                          : 'border-white/8 bg-white/4 text-zinc-300 hover:border-white/20 hover:bg-white/8'
                      }`}
                    >
                      <span className="truncate text-[11px] font-medium">
                        {active ? '♪' : '·'} {item.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                        {item.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <p className="text-[10px] leading-relaxed text-zinc-500">
              {playlist.length > 1
                ? `本作品有 ${playlist.length} 首配乐可选，每首的调式、速度与乐器不同；点选即切换并开启配乐。`
                : '每首曲子的调式、速度与乐器各不相同。'}
            </p>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">音量</span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                  {Math.round(volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(event) => setVolume(parseFloat(event.target.value))}
                aria-label="背景音乐音量"
                className="studio-slider w-full"
              />
            </label>
          </section>
        )}

        {/* 1. 镜头机位与自动运镜 */}
        <section className="py-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400">镜头视角</span>
            <button
              type="button"
              onClick={onToggleAutoDrift}
              aria-pressed={autoDrift}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                autoDrift
                  ? 'border-rose-500/45 bg-rose-500/15 text-rose-200'
                  : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Compass className="h-3 w-3" />
              <span>自动运镜</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {cameraPresets.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onPresetSelect(preset)}
                  className={`rounded-lg px-2.5 py-1.5 text-center text-[11px] font-medium transition-colors cursor-pointer truncate ${
                    active
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/6 text-zinc-300 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. 光影配色方案 */}
        {palettes.length > 0 && (
          <section className="py-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-400">光影配色</span>
              {activePaletteName && (
                <span className="font-medium text-zinc-200">{activePaletteName}</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {palettes.map((palette) => {
                const active = palette.id === activePaletteId;
                const secondary = palette.secondarySwatch ?? palette.swatch;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => onPaletteChange(palette.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-rose-500/60 bg-rose-500/12 text-white'
                        : 'border-white/8 bg-white/4 text-zinc-300 hover:border-white/20 hover:bg-white/8'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full shrink-0 border border-white/20"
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

        {/* 3. 着色器与动力学参数滑块 */}
        <section className="py-3.5 space-y-3.5">
          <div className="text-[11px] font-medium text-zinc-400">着色器与粒子参数</div>

          {params.map((param) => {
            if (param.type === 'toggle') {
              const checked = Boolean(values[param.key] ?? param.defaultValue);
              return (
                <label
                  key={param.key}
                  className="flex items-center justify-between gap-3 cursor-pointer"
                >
                  <span className="text-xs font-medium text-zinc-200">{param.label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => onParamChange(param.key, !checked)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      checked ? 'bg-rose-600' : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                        checked ? 'translate-x-4.5' : 'translate-x-1'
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
              <label key={param.key} className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">{param.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-400">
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
                  onChange={(e) => onParamChange(param.key, parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </label>
            );
          })}
        </section>
      </div>
    </aside>
  );
}
