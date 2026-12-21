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
  isAudioSupported,
  readInitialAudioEnabled,
  readInitialAudioVolume,
  readStoredTrackChoice,
  storeAudioEnabled,
  storeAudioVolume,
  storeTrackChoice,
} from './audioSettings';
import { ProceduralMusic } from './music/proceduralMusic';
import { getMusicPlaylist, getSiteMusicPlaylist } from './music/scores';
import type {
  MusicCueKind,
  MusicTrackInfo,
  MusicTransportState,
} from './music/types';
import type { SceneRegistryEntry } from '../types/scene';

interface AmbientAudioValue {
  enabled: boolean;
  supported: boolean;
  volume: number;
  toggle: () => void;
  setVolume: (volume: number) => void;
  /** 当前曲目信息（曲名 / 调式速度），未开启音频时也可用于界面展示 */
  track: MusicTrackInfo | null;
  /** 当前作品可选的全部曲目（每件作品至少两首） */
  playlist: MusicTrackInfo[];
  /** 切换当前曲目；音频未开启时会在点击手势内直接开启并播放所选曲目 */
  selectTrack: (trackId: string) => void;
  /** 切到播放列表的下一首（循环） */
  nextTrack: () => void;
  /** 时间轴 → 配乐同步：进度驱动段落编排，播放态驱动暂停淡出 */
  syncTransport: (state: MusicTransportState) => void;
  /** 画面事件 → 配乐音效（露珠坠落、花瓣离枝、清音） */
  triggerCue: (kind: MusicCueKind, strength?: number) => void;
}

const AmbientAudioContext = createContext<AmbientAudioValue | null>(null);

interface AmbientAudioProviderProps {
  entry?: SceneRegistryEntry;
  /** 只有实时视口是发声场景；其它页面保留上下文与用户偏好，但不产生声音 */
  active?: boolean;
  children: ReactNode;
}

const INITIAL_TRANSPORT: MusicTransportState = {
  progress: 0,
  isPlaying: true,
  duration: 12,
};

function toTrackInfo(score: {
  id: string;
  title: string;
  subtitle: string;
  bpm: number;
}): MusicTrackInfo {
  return {
    id: score.id,
    title: score.title,
    subtitle: score.subtitle,
    bpm: score.bpm,
  };
}

/**
 * 全站配乐 Provider：
 * 每件作品有一份曲目播放列表（调式 / 速度 / 和弦进行 / 配器 / 音色各不相同），
 * 默认播放第一首，用户可切换并记住选择；由 `ProceduralMusic` 实时演奏。
 * Provider 在所有路由上保持挂载以延续状态，但**只有实时视口会真正发声**：
 * 首页 / 详情 / 工程说明 / 404 不显示配乐控制，也不启动 AudioContext。
 * 切作品或切曲时整条配乐总线淡出再淡入，而不是硬切。
 */
export function AmbientAudioProvider({
  entry,
  active = true,
  children,
}: AmbientAudioProviderProps) {
  const supported = isAudioSupported();
  const [enabled, setEnabled] = useState<boolean>(() => readInitialAudioEnabled());
  const [volume, setVolumeState] = useState<number>(() => readInitialAudioVolume());
  const engineRef = useRef<ProceduralMusic | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const transportRef = useRef<MusicTransportState>(INITIAL_TRANSPORT);

  // 每件作品独立记住选中的曲目；key 为场景 id，站内页面为 'site'
  const playlistKey = entry ? entry.id : 'site';
  const [trackOverrides, setTrackOverrides] = useState<Record<string, string>>({});

  const ensureEngine = useCallback((): ProceduralMusic => {
    if (!engineRef.current) {
      engineRef.current = new ProceduralMusic();
      engineRef.current.setVolume(volumeRef.current);
      engineRef.current.setTransport(transportRef.current);
    }
    return engineRef.current;
  }, []);

  useEffect(() => {
    if (supported) ensureEngine().setVolume(volume);
  }, [ensureEngine, supported, volume]);

  const playlistScores = useMemo(
    () => (entry ? getMusicPlaylist(entry.category, entry.id) : getSiteMusicPlaylist()),
    [entry],
  );

  const playlist = useMemo<MusicTrackInfo[]>(
    () => playlistScores.map(toTrackInfo),
    [playlistScores],
  );

  const selectedTrackId = trackOverrides[playlistKey] ?? readStoredTrackChoice(playlistKey);
  const score = useMemo(
    () => playlistScores.find((item) => item.id === selectedTrackId) ?? playlistScores[0],
    [playlistScores, selectedTrackId],
  );

  const track = useMemo<MusicTrackInfo>(() => toTrackInfo(score), [score]);

  useEffect(() => {
    if (!supported) return;

    // 非视口页面：挂起已有声音且不创建 AudioContext，但保留 enabled 偏好。
    if (!active) {
      engineRef.current?.disable();
      return;
    }

    const engine = ensureEngine();
    engine.setScore(score);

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
  }, [active, enabled, ensureEngine, score, supported]);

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

    if (!supported || !active) return;

    const engine = ensureEngine();
    engine.setScore(score);
    engine.setVolume(volumeRef.current);
    if (next) {
      // 必须保留在点击手势的调用栈内，浏览器才允许恢复 AudioContext
      void engine.enable();
    } else {
      engine.disable();
    }
  }, [active, ensureEngine, score, supported]);

  const selectTrack = useCallback(
    (trackId: string) => {
      const chosen = playlistScores.find((item) => item.id === trackId);
      if (!chosen) return;

      setTrackOverrides((prev) => ({ ...prev, [playlistKey]: trackId }));
      storeTrackChoice(playlistKey, trackId);

      if (!supported || !active) return;
      const engine = ensureEngine();
      engine.setVolume(volumeRef.current);
      engine.setScore(chosen);

      if (!enabledRef.current) {
        // 用户在界面上主动点了某首曲子：视为明确的开播意图，在手势内直接开启
        enabledRef.current = true;
        setEnabled(true);
        storeAudioEnabled(true);
        void engine.enable();
      }
    },
    [active, ensureEngine, playlistKey, playlistScores, supported],
  );

  const nextTrack = useCallback(() => {
    if (playlistScores.length <= 1) return;
    const index = playlistScores.findIndex((item) => item.id === score.id);
    const next = playlistScores[(index + 1) % playlistScores.length];
    selectTrack(next.id);
  }, [playlistScores, score.id, selectTrack]);

  const syncTransport = useCallback((state: MusicTransportState) => {
    transportRef.current = state;
    engineRef.current?.setTransport(state);
  }, []);

  const triggerCue = useCallback((kind: MusicCueKind, strength = 1) => {
    engineRef.current?.triggerCue(kind, strength);
  }, []);

  return (
    <AmbientAudioContext.Provider
      value={{
        enabled,
        supported,
        volume,
        toggle,
        setVolume,
        track,
        playlist,
        selectTrack,
        nextTrack,
        syncTransport,
        triggerCue,
      }}
    >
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
