import { useEffect, useMemo, useState } from 'react';
import { useAmbientAudio } from '../audio/AmbientAudioProvider';
import { useEffectHost } from '../hooks/useEffectHost';
import { useViewportHotkeys } from '../hooks/useViewportHotkeys';
import type {
  CameraPreset,
  EffectParamValue,
  EffectRegistryEntry,
} from '../types/effect';
import { PlaybackDock } from './PlaybackDock';
import { SettingsDrawer } from './SettingsDrawer';
import { ViewportStatusOverlay } from './viewport/ViewportStatusOverlay';
import { ViewportTopBar } from './viewport/ViewportTopBar';

interface EffectViewportProps {
  entry: EffectRegistryEntry;
  onBackToDetail: () => void;
  onSelectEffect: (effectId: string) => void;
  onDownloadZip: () => void;
  isExporting: boolean;
}

export function EffectViewport({
  entry,
  onBackToDetail,
  onSelectEffect,
  onDownloadZip,
  isExporting,
}: EffectViewportProps) {
  const initialValues = useMemo(() => {
    const map: Record<string, EffectParamValue> = {};
    for (const param of entry.params) {
      map[param.key] = param.defaultValue;
    }
    return map;
  }, [entry]);

  const { mountRef, hostRef, host, cameraPresets, loading, errorMessage, contextLost } =
    useEffectHost(entry, initialValues);
  const { toggle: toggleAudio } = useAmbientAudio();

  const [paramValues, setParamValues] = useState<Record<string, EffectParamValue>>(initialValues);
  const [activePaletteId, setActivePaletteId] = useState<string>(entry.defaultPaletteId);
  const [activePresetId, setActivePresetId] = useState<string>(entry.defaultCameraPresetId);
  const [autoDrift, setAutoDrift] = useState<boolean>(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [hudHidden, setHudHidden] = useState<boolean>(false);

  // 切换效果时同步重置局部控制栏状态
  useEffect(() => {
    setParamValues(initialValues);
    setActivePaletteId(entry.defaultPaletteId);
    setActivePresetId(entry.defaultCameraPresetId);
    setAutoDrift(true);
    setSettingsOpen(false);
    setHudHidden(false);
  }, [entry, initialValues]);

  useViewportHotkeys({
    onTogglePlay: () => hostRef.current?.togglePlay(),
    onToggleHud: () => setHudHidden((prev) => !prev),
    onToggleSettings: () => {
      setHudHidden(false);
      setSettingsOpen((prev) => !prev);
    },
    onToggleAudio: toggleAudio,
    onEscape: () => setSettingsOpen(false),
  });

  const handleParamChange = (key: string, value: EffectParamValue) => {
    setParamValues((prev) => ({ ...prev, [key]: value }));
    hostRef.current?.setParam(key, value);
  };

  const handlePaletteChange = (paletteId: string) => {
    setActivePaletteId(paletteId);
    hostRef.current?.applyPalette(paletteId);
  };

  const handlePresetSelect = (preset: CameraPreset) => {
    setActivePresetId(preset.id);
    hostRef.current?.goToCameraPreset(preset);
  };

  const handleToggleAutoDrift = () => {
    setAutoDrift((prev) => {
      const next = !prev;
      hostRef.current?.setAutoDrift(next);
      return next;
    });
  };

  const handleResetDefaults = () => {
    setParamValues(initialValues);
    for (const [key, value] of Object.entries(initialValues)) {
      hostRef.current?.setParam(key, value);
    }
    setActivePaletteId(entry.defaultPaletteId);
    hostRef.current?.applyPalette(entry.defaultPaletteId);

    const defaultPreset =
      cameraPresets.find((preset) => preset.id === entry.defaultCameraPresetId) ??
      cameraPresets[0];
    if (defaultPreset) {
      setActivePresetId(defaultPreset.id);
      hostRef.current?.goToCameraPreset(defaultPreset);
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050308]">
      {/* 与 React HUD 完全隔离的 WebGL 挂载容器 */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* 摄影式暗角：压低边缘、保留花心亮度，比纯黑背景更有空间层次 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, transparent 36%, rgba(4,3,8,0.28) 72%, rgba(4,3,8,0.58) 100%)',
        }}
      />

      <ViewportStatusOverlay
        entry={entry}
        loading={loading}
        contextLost={contextLost}
        errorMessage={errorMessage}
      />

      <ViewportTopBar
        entry={entry}
        hudHidden={hudHidden}
        settingsOpen={settingsOpen}
        isExporting={isExporting}
        onBackToDetail={onBackToDetail}
        onSelectEffect={onSelectEffect}
        onToggleSettings={() => setSettingsOpen((prev) => !prev)}
        onToggleHud={() => setHudHidden((prev) => !prev)}
        onDownloadZip={onDownloadZip}
      />

      {/* 右上角独立参数与镜头设置抽屉（与底部播放栏完全解耦） */}
      {!hudHidden && (
        <SettingsDrawer
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          params={entry.params}
          values={paramValues}
          palettes={entry.palettes}
          activePaletteId={activePaletteId}
          cameraPresets={cameraPresets}
          activePresetId={activePresetId}
          autoDrift={autoDrift}
          onParamChange={handleParamChange}
          onPaletteChange={handlePaletteChange}
          onPresetSelect={handlePresetSelect}
          onToggleAutoDrift={handleToggleAutoDrift}
          onResetDefaults={handleResetDefaults}
        />
      )}

      {/* 底部纯粹时间轴与圆形媒体播放控制栏 */}
      {!hudHidden && (
        <PlaybackDock
          host={host}
          onFallbackPurePreview={() => setHudHidden(true)}
        />
      )}
    </div>
  );
}
