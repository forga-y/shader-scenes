import { useEffect, useRef, useState, type RefObject } from 'react';
import { EngineHost } from '../engine/EngineHost';
import type {
  CameraPreset,
  SceneCueKind,
  SceneParamValue,
  SceneRegistryEntry,
} from '../types/scene';

export interface SceneHostState {
  mountRef: RefObject<HTMLDivElement | null>;
  hostRef: RefObject<EngineHost | null>;
  host: EngineHost | null;
  cameraPresets: CameraPreset[];
  loading: boolean;
  errorMessage: string | null;
  contextLost: boolean;
}

/**
 * 统一托管 EngineHost 的创建、效果异步加载与销毁。
 * 将 WebGL 生命周期从视口 UI 组件中剥离，保证切换效果时确定性释放上下文。
 */
export function useSceneHost(
  entry: SceneRegistryEntry,
  initialParams: Record<string, SceneParamValue>,
  onCue?: (kind: SceneCueKind, strength: number) => void,
): SceneHostState {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<EngineHost | null>(null);
  // 回调放进 ref：音频层重渲染不应重建 WebGL 上下文
  const onCueRef = useRef(onCue);
  onCueRef.current = onCue;

  const [host, setHost] = useState<EngineHost | null>(null);
  const [cameraPresets, setCameraPresets] = useState<CameraPreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    let cancelled = false;
    setLoading(true);
    setErrorMessage(null);
    setContextLost(false);
    setHost(null);
    setCameraPresets([]);

    entry
      .load()
      .then((effectModule) => {
        if (cancelled || !mountRef.current) {
          effectModule.dispose();
          return;
        }

        const nextHost = new EngineHost({
          container: mountRef.current,
          effect: effectModule,
          initialPresetId: entry.defaultCameraPresetId,
          initialParams,
          initialPaletteId: entry.defaultPaletteId,
          // 滚轮叙事作品开场停在进度 0，由视口滚动驱动；其余作品照旧自动播放
          autoplay: entry.interaction !== 'scroll',
          onReady: () => {
            if (!cancelled) {
              setLoading(false);
            }
          },
          onError: (err) => {
            if (!cancelled) {
              setErrorMessage(err.message);
              setLoading(false);
            }
          },
          onContextLost: () => {
            if (!cancelled) setContextLost(true);
          },
          onContextRestored: () => {
            if (!cancelled) setContextLost(false);
          },
          onCue: (kind, strength) => {
            if (!cancelled) onCueRef.current?.(kind, strength);
          },
        });

        hostRef.current = nextHost;
        setHost(nextHost);
        setCameraPresets(effectModule.getCameraPresets());
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMessage(err instanceof Error ? err.message : '加载 3D 效果模块失败。');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      hostRef.current?.dispose();
      hostRef.current = null;
      setHost(null);
    };
  }, [entry, initialParams]);

  return {
    mountRef,
    hostRef,
    host,
    cameraPresets,
    loading,
    errorMessage,
    contextLost,
  };
}
