/**
 * 配乐开关与音量的持久化，以及浏览器音频能力探测。
 * 与具体合成引擎解耦：Provider 只关心「用户偏好」与「是否可用」。
 */

const STORAGE_KEY = 'shader-scenes:ambient-audio';
const VOLUME_STORAGE_KEY = 'shader-scenes:ambient-volume';
const TRACK_STORAGE_PREFIX = 'shader-scenes:music-track:';
const DEFAULT_VOLUME = 0.7;

function readStoredAudioEnabled(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function storeAudioEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 隐私模式不可写时仅当前会话生效。
  }
}

export function readInitialAudioVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw === null ? DEFAULT_VOLUME : Number(raw);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function storeAudioVolume(volume: number): void {
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
  } catch {
    // 隐私模式不可写时仅当前会话生效。
  }
}

/** 读取某件作品上次选中的曲目 id；没有记录时返回 null（使用播放列表第一首） */
export function readStoredTrackChoice(playlistKey: string): string | null {
  try {
    return window.localStorage.getItem(`${TRACK_STORAGE_PREFIX}${playlistKey}`);
  } catch {
    return null;
  }
}

/** 记住某件作品选中的曲目，下次进入该作品时沿用 */
export function storeTrackChoice(playlistKey: string, trackId: string): void {
  try {
    window.localStorage.setItem(`${TRACK_STORAGE_PREFIX}${playlistKey}`, trackId);
  } catch {
    // 隐私模式不可写时仅当前会话生效。
  }
}

export function isAudioSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined';
}

/** 读取阶段供 hook 初始化；未支持音频时返回 false */
export function readInitialAudioEnabled(): boolean {
  return isAudioSupported() && readStoredAudioEnabled();
}
