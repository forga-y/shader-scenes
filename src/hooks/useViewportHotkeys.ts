import { useEffect, useRef } from 'react';

export interface ViewportHotkeyActions {
  onTogglePlay: () => void;
  onToggleHud: () => void;
  onToggleSettings: () => void;
  onToggleAudio: () => void;
  /** F：进入 / 退出聚焦模式（全屏 + 隐藏 HUD + 电影黑边） */
  onToggleFocus: () => void;
  /** C：显示 / 隐藏画面字幕（当前幕名称） */
  onToggleSubtitles: () => void;
  /** 数字键 1–4（含小键盘）：直接切换对应机位预设；未提供时不拦截数字键 */
  onSelectCameraPreset?: (index: number) => void;
  onEscape: () => void;
}

/**
 * 全屏视口快捷键：Space 播放/暂停、H 纯净预览、S 参数面板、M 配乐开关、
 * F 聚焦模式、C 字幕开关、Esc 关闭浮层 / 退出聚焦。输入框聚焦时不拦截按键，避免影响可访问性。
 */
export function useViewportHotkeys(actions: ViewportHotkeyActions): void {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      // 文本输入中不拦截任何按键
      const isTextEntry =
        target?.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isTextEntry) return;
      // 焦点在按钮 / 链接上时把空格让给它自己的点击行为，其余快捷键照常生效
      const isButtonLike = tag === 'BUTTON' || tag === 'A';

      switch (event.code) {
        case 'Space':
          if (isButtonLike) return;
          event.preventDefault();
          actionsRef.current.onTogglePlay();
          break;
        case 'Escape':
          actionsRef.current.onEscape();
          break;
        case 'Digit1':
        case 'Numpad1':
        case 'Digit2':
        case 'Numpad2':
        case 'Digit3':
        case 'Numpad3':
        case 'Digit4':
        case 'Numpad4': {
          if (!actionsRef.current.onSelectCameraPreset) return;
          event.preventDefault();
          const index = Number(event.code.slice(-1)) - 1;
          actionsRef.current.onSelectCameraPreset(index);
          break;
        }
        default:
          if (event.key === 'h' || event.key === 'H') {
            actionsRef.current.onToggleHud();
          } else if (event.key === 's' || event.key === 'S') {
            actionsRef.current.onToggleSettings();
          } else if (event.key === 'm' || event.key === 'M') {
            actionsRef.current.onToggleAudio();
          } else if (event.key === 'f' || event.key === 'F') {
            actionsRef.current.onToggleFocus();
          } else if (event.key === 'c' || event.key === 'C') {
            actionsRef.current.onToggleSubtitles();
          }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
