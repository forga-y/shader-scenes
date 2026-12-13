import { useEffect, useRef, useState, type RefObject } from 'react';
import { EngineHost } from '../engine/EngineHost';
import type {
  CameraPreset,
  EffectParamValue,
  EffectRegistryEntry,
} from '../types/effect';

export interface EffectHostState {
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
export function useEffectHost(
  entry: EffectRegistryEntry,
  initialParams: Record<string, EffectParamValue>,
): EffectHostState {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<EngineHost | null>(null);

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
