import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Minimize2 } from 'lucide-react';
import { useAmbientAudio } from '../audio/AmbientAudioProvider';
import { useSceneHost } from '../hooks/useSceneHost';
import { useViewportHotkeys } from '../hooks/useViewportHotkeys';
import type {
  CameraPreset,
  SceneParamValue,
  SceneRegistryEntry,
} from '../types/scene';
import { PlaybackDock } from './PlaybackDock';
import { SceneSubtitle } from './SceneSubtitle';
import { SettingsDrawer } from './SettingsDrawer';
import { SceneCursor } from './viewport/SceneCursor';
import { ScrollNarrative } from './viewport/ScrollNarrative';
import { ViewportStatusOverlay } from './viewport/ViewportStatusOverlay';
import { ViewportTopBar } from './viewport/ViewportTopBar';

interface SceneViewportProps {
  entry: SceneRegistryEntry;
  onBackToDetail: () => void;
  onSelectEffect: (effectId: string) => void;
  onDownloadZip: () => void;
  isExporting: boolean;
}

/** 聚焦模式下鼠标静止多久后隐藏光标与退出按钮 */
const FOCUS_IDLE_MS = 2600;
/** 进入聚焦模式后底部提示停留时长 */
const FOCUS_HINT_MS = 5200;
/** 字幕显隐偏好（全局，跨场景保留） */
const SUBTITLE_STORAGE_KEY = 'shader-scenes:subtitles-visible';

export function SceneViewport({
  entry,
  onBackToDetail,
  onSelectEffect,
  onDownloadZip,
  isExporting,
}: SceneViewportProps) {
  const initialValues = useMemo(() => {
    const map: Record<string, SceneParamValue> = {};
    for (const param of entry.params) {
      map[param.key] = param.defaultValue;
    }
    return map;
  }, [entry]);

  const { toggle: toggleAudio, syncTransport, triggerCue, track } = useAmbientAudio();

  // 露珠坠落 / 花瓣离枝等画面事件经宿主转交给配乐引擎发声
  const { mountRef, hostRef, host, cameraPresets, loading, errorMessage, contextLost } =
    useSceneHost(entry, initialValues, triggerCue);

  const [paramValues, setParamValues] = useState<Record<string, SceneParamValue>>(initialValues);
  const [activePaletteId, setActivePaletteId] = useState<string>(entry.defaultPaletteId);
  const [activePresetId, setActivePresetId] = useState<string>(entry.defaultCameraPresetId);
  const [autoDrift, setAutoDrift] = useState<boolean>(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [hudHidden, setHudHidden] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [focusChromeVisible, setFocusChromeVisible] = useState<boolean>(true);
  const [focusHintVisible, setFocusHintVisible] = useState<boolean>(false);
  const [pointerOverCanvas, setPointerOverCanvas] = useState<boolean>(false);
  const [subtitlesVisible, setSubtitlesVisible] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SUBTITLE_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const toggleSubtitles = useCallback(() => {
    setSubtitlesVisible((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SUBTITLE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // 隐私模式下 localStorage 不可用：仅本次会话生效
      }
      return next;
    });
  }, []);
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  const enteredFullscreenRef = useRef(false);
  const focusIdleTimerRef = useRef<number | null>(null);
  const focusHintTimerRef = useRef<number | null>(null);

  // 切换效果时同步重置局部控制栏状态
  useEffect(() => {
    setParamValues(initialValues);
    setActivePaletteId(entry.defaultPaletteId);
    setActivePresetId(entry.defaultCameraPresetId);
    setAutoDrift(true);
    setSettingsOpen(false);
    setHudHidden(false);
    setFocusMode(false);
    setPointerOverCanvas(false);
  }, [entry, initialValues]);

  // 相机控制状态 → UI：手动拖拽 / 滚轮接管或 reducedMotion 关闭运镜时，「自动运镜」按钮同步显示「关」
  useEffect(() => {
    if (!host) return;
    setAutoDrift(host.getCameraControlState().autoDrift);
    return host.subscribeCameraControl((state) => {
      setAutoDrift(state.autoDrift);
    });
  }, [host]);

  // 时间轴快照 → 配乐引擎：进度驱动段落能量，播放态驱动暂停淡出
  useEffect(() => {
    if (!host) return;
    return host.subscribeTimeline((snap) => {
      syncTransport({
        progress: snap.progress,
        isPlaying: snap.isPlaying,
        duration: snap.duration,
      });
    });
  }, [host, syncTransport]);

  const exitFocus = useCallback(() => {
    setFocusMode(false);
    setFocusHintVisible(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  const enterFocus = useCallback(async () => {
    setSettingsOpen(false);
    setFocusMode(true);
    setFocusChromeVisible(true);
    setFocusHintVisible(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // iFrame 权限受限时退化为页面内聚焦（隐藏 HUD + 电影黑边 + 光标自隐）
    }
  }, []);

  const toggleFocus = useCallback(() => {
    if (focusModeRef.current) {
      exitFocus();
    } else {
      void enterFocus();
    }
  }, [enterFocus, exitFocus]);

  // 用户通过浏览器 Esc / 手势退出全屏时，同步退出聚焦模式
  useEffect(() => {
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        enteredFullscreenRef.current = true;
        return;
      }
      if (enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        if (focusModeRef.current) exitFocus();
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [exitFocus]);

  // 聚焦模式：鼠标静止后隐藏光标与退出按钮；进入时短暂显示提示
  useEffect(() => {
    if (!focusMode) return;

    const showChrome = () => {
      setFocusChromeVisible(true);
      if (focusIdleTimerRef.current !== null) window.clearTimeout(focusIdleTimerRef.current);
      focusIdleTimerRef.current = window.setTimeout(() => {
        setFocusChromeVisible(false);
      }, FOCUS_IDLE_MS);
    };
    showChrome();
    setFocusHintVisible(true);
    if (focusHintTimerRef.current !== null) window.clearTimeout(focusHintTimerRef.current);
    focusHintTimerRef.current = window.setTimeout(() => {
      setFocusHintVisible(false);
    }, FOCUS_HINT_MS);

    window.addEventListener('pointermove', showChrome);
    window.addEventListener('pointerdown', showChrome);
    return () => {
      window.removeEventListener('pointermove', showChrome);
      window.removeEventListener('pointerdown', showChrome);
      if (focusIdleTimerRef.current !== null) window.clearTimeout(focusIdleTimerRef.current);
      if (focusHintTimerRef.current !== null) window.clearTimeout(focusHintTimerRef.current);
      focusIdleTimerRef.current = null;
      focusHintTimerRef.current = null;
    };
  }, [focusMode]);

  useViewportHotkeys({
    onTogglePlay: () => hostRef.current?.togglePlay(),
    onToggleHud: () => setHudHidden((prev) => !prev),
    onToggleSettings: () => {
      if (focusModeRef.current) return;
      setHudHidden(false);
      setSettingsOpen((prev) => !prev);
    },
    onToggleAudio: toggleAudio,
    onToggleFocus: toggleFocus,
    onToggleSubtitles: toggleSubtitles,
    onSelectCameraPreset: (index) => {
      const preset = cameraPresets[index];
      if (preset) handlePresetSelect(preset);
    },
    onEscape: () => {
      if (focusModeRef.current) {
        exitFocus();
      } else {
        setSettingsOpen(false);
      }
    },
  });

  const handleParamChange = (key: string, value: SceneParamValue) => {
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
    const next = !autoDrift;
    hostRef.current?.setAutoDrift(next);
    setAutoDrift(next);
  };

  const handleResetDefaults = () => {
    setParamValues(initialValues);
    for (const [key, value] of Object.entries(initialValues)) {
      hostRef.current?.setParam(key, value);
    }
    setActivePaletteId(entry.defaultPaletteId);
    hostRef.current?.applyPalette(entry.defaultPaletteId);
    hostRef.current?.setAutoDrift(true);
    setAutoDrift(true);

    const defaultPreset =
      cameraPresets.find((preset) => preset.id === entry.defaultCameraPresetId) ??
      cameraPresets[0];
    if (defaultPreset) {
      setActivePresetId(defaultPreset.id);
      hostRef.current?.goToCameraPreset(defaultPreset);
    }
  };

  const showHud = !hudHidden && !focusMode;
  const focusIdle = focusMode && !focusChromeVisible;
  const customCursorActive = pointerOverCanvas && !focusIdle;
  // 沉浸视口内 HUD 强调色跟随当前激活色板 swatch（不用画廊品牌 rose 压作品色调）
  const activePalette =
    entry.palettes.find((palette) => palette.id === activePaletteId) ?? entry.palettes[0];
  const hudAccent = activePalette?.swatch ?? '#e4e4e7';
  const cursorAccent = hudAccent;
  const scrollNarrative = entry.interaction === 'scroll';
  const viewportStyle: CSSProperties & { '--hud-accent': string } = {
    '--hud-accent': hudAccent,
    ...(focusIdle || customCursorActive
      ? { cursor: 'none' }
      : scrollNarrative
        ? { touchAction: 'none' }
        : {}),
  };

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#050308]"
      style={viewportStyle}
    >
      {/* 与 React HUD 完全隔离的 WebGL 挂载容器 */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        style={scrollNarrative ? { touchAction: 'none' } : undefined}
        onPointerEnter={() => setPointerOverCanvas(true)}
        onPointerMove={() => setPointerOverCanvas((previous) => (previous ? previous : true))}
        onPointerLeave={() => setPointerOverCanvas(false)}
      />

      {/* 场景专属指针：只覆盖画布，HUD 控件仍使用系统光标 */}
      <SceneCursor
        variant={entry.cursor ?? 'ember'}
        accent={cursorAccent}
        active={customCursorActive}
      />

      {/* 摄影式暗角：压低边缘、保留花心亮度，比纯黑背景更有空间层次 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, transparent 36%, rgba(4,3,8,0.28) 72%, rgba(4,3,8,0.58) 100%)',
        }}
      />

      {/* 聚焦模式电影黑边：始终挂载，靠高度过渡展开 / 收起 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-black transition-[height] duration-700 ease-out"
        style={{ height: focusMode ? '5.5vh' : '0vh' }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-black transition-[height] duration-700 ease-out"
        style={{ height: focusMode ? '5.5vh' : '0vh' }}
      />

      <ViewportStatusOverlay
        entry={entry}
        loading={loading}
        contextLost={contextLost}
        errorMessage={errorMessage}
      />

      {/* 纯净预览（H）时仍保留顶栏的「显示界面」按钮，聚焦模式下整条隐藏 */}
      {!focusMode && (
        <ViewportTopBar
          entry={entry}
          hudHidden={hudHidden}
          settingsOpen={settingsOpen}
          isExporting={isExporting}
          onBackToDetail={onBackToDetail}
          onSelectEffect={onSelectEffect}
          onToggleSettings={() => setSettingsOpen((prev) => !prev)}
          onToggleHud={() => setHudHidden((prev) => !prev)}
          onToggleFocus={toggleFocus}
          onDownloadZip={onDownloadZip}
        />
      )}

      {/* 右上角独立参数与镜头设置抽屉（与底部播放栏完全解耦） */}
      {showHud && (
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

      {/* 底部纯粹时间轴与圆形媒体播放控制栏（滚轮叙事作品改由极简指示器呈现） */}
      {showHud && !scrollNarrative && (
        <PlaybackDock
          host={host}
          focusMode={focusMode}
          settingsOpen={settingsOpen}
          onToggleFocus={toggleFocus}
          subtitlesVisible={subtitlesVisible}
          onToggleSubtitles={toggleSubtitles}
        />
      )}

      {scrollNarrative && (
        <ScrollNarrative
          host={host}
          targetRef={mountRef}
          title={entry.scrollTitle ?? entry.title}
          config={entry.scrollConfig}
          visible={!hudHidden}
        />
      )}

      {/* 画面字幕：当前幕名称（左下角，不挡内容；纯净预览与聚焦模式仍可显示，可用播放条开关或 C 键隐藏） */}
      <SceneSubtitle host={host} visible={subtitlesVisible} focusMode={focusMode} />

      {/* 聚焦模式：随鼠标显隐的退出按钮 + 底部提示 */}
      {focusMode && (
        <>
          <div
            className={`fixed right-4 top-4 z-40 transition-opacity duration-500 ${
              focusChromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <button
              type="button"
              onClick={exitFocus}
              aria-label="退出聚焦模式"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3.5 text-xs font-medium text-zinc-100 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-black/75 cursor-pointer"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>退出聚焦</span>
              <kbd className="ml-0.5 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                Esc
              </kbd>
            </button>
          </div>

          <div
            className={`pointer-events-none fixed inset-x-0 bottom-[7.5vh] z-40 flex justify-center px-4 transition-opacity duration-700 ${
              focusHintVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span className="max-w-[92vw] truncate rounded-full bg-black/45 px-4 py-1.5 text-[11px] tracking-wide text-zinc-200/90 backdrop-blur-sm">
              {track ? `♪ ${track.title} · ` : ''}聚焦模式 · 按 F 或 Esc 退出
            </span>
          </div>
        </>
      )}
    </div>
  );
}
