import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AmbientSoundscape,
  getAmbientProfile,
  getSiteAmbientProfile,
  isAudioSupported,
  readInitialAudioEnabled,
  readInitialAudioVolume,
  storeAudioEnabled,
  storeAudioVolume,
} from './ambientSoundscape';
import type { EffectRegistryEntry } from '../types/effect';

interface AmbientAudioValue {
  enabled: boolean;
  supported: boolean;
  volume: number;
  toggle: () => void;
  setVolume: (volume: number) => void;
}

const AmbientAudioContext = createContext<AmbientAudioValue | null>(null);

interface AmbientAudioProviderProps {
  entry?: EffectRegistryEntry;
  children: ReactNode;
}

/**
 * 全站环境声 Provider：
 * 音乐在首页、详情、工程说明与实时视口之间连续存在，只随当前作品平滑换 profile，
 * 不再因为离开视口而中断。AudioContext 随应用卸载销毁。
 */
export function AmbientAudioProvider({ entry, children }: AmbientAudioProviderProps) {
  const supported = isAudioSupported();
  const [enabled, setEnabled] = useState<boolean>(() => readInitialAudioEnabled());
  const [volume, setVolumeState] = useState<number>(() => readInitialAudioVolume());
  const engineRef = useRef<AmbientSoundscape | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const ensureEngine = useCallback((): AmbientSoundscape => {
    if (!engineRef.current) {
      engineRef.current = new AmbientSoundscape();
      engineRef.current.setVolume(volume);
    }
    return engineRef.current;
  }, [volume]);

  useEffect(() => {
    if (supported) ensureEngine().setVolume(volume);
  }, [ensureEngine, supported, volume]);

  const profile = useMemo(
    () =>
      entry
        ? getAmbientProfile(entry.category, entry.id)
        : getSiteAmbientProfile(),
    [entry],
  );

  useEffect(() => {
    if (!supported) return;

    const engine = ensureEngine();
    engine.setProfile(profile);

    if (!enabled) {
      engine.disable();
      return;
    }

    let cancelled = false;
    const start = async () => {
      if (cancelled) return;
      await engine.enable();
    };

    // 恢复上次开启状态时不主动创建/恢复 AudioContext：
    // 等待首次 pointer/key 手势，避免浏览器的 autoplay 警告。
    const onGesture = () => {
      void start();
    };
    window.addEventListener('pointerdown', onGesture, { once: true, capture: true });
    window.addEventListener('keydown', onGesture, { once: true, capture: true });

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', onGesture, { capture: true });
      window.removeEventListener('keydown', onGesture, { capture: true });
    };
  }, [enabled, ensureEngine, profile, supported]);

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  const setVolume = useCallback(
    (next: number) => {
      const clamped = Math.min(1, Math.max(0, next));
      setVolumeState(clamped);
      storeAudioVolume(clamped);
      if (supported) ensureEngine().setVolume(clamped);
    },
    [ensureEngine, supported],
  );

  const toggle = useCallback(() => {
    const next = !enabledRef.current;
    enabledRef.current = next;
    setEnabled(next);
    storeAudioEnabled(next);

    if (!supported) return;

    const engine = ensureEngine();
    engine.setProfile(profile);
    engine.setVolume(volume);
    if (next) {
      // 必须保留在点击手势的调用栈内，浏览器才允许恢复 AudioContext
      void engine.enable();
    } else {
      engine.disable();
    }
  }, [ensureEngine, profile, supported, volume]);

  return (
    <AmbientAudioContext.Provider value={{ enabled, supported, volume, toggle, setVolume }}>
      {children}
    </AmbientAudioContext.Provider>
  );
}

export function useAmbientAudio(): AmbientAudioValue {
  const context = useContext(AmbientAudioContext);
  if (!context) {
    throw new Error('useAmbientAudio must be used inside AmbientAudioProvider');
  }
  return context;
}
