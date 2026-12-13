import { useEffect, useRef } from 'react';

export interface ViewportHotkeyActions {
  onTogglePlay: () => void;
  onToggleHud: () => void;
  onToggleSettings: () => void;
  onToggleAudio: () => void;
  onEscape: () => void;
}

/**
 * 全屏视口快捷键：Space 播放/暂停、H 纯净预览、S 参数面板、M 环境声、Esc 关闭浮层。
 * 输入框聚焦时不拦截按键，避免影响可访问性。
 */
export function useViewportHotkeys(actions: ViewportHotkeyActions): void {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInteractive =
        target?.isContentEditable ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.tagName === 'BUTTON' ||
        target?.tagName === 'A';
      if (isInteractive) {
        return;
      }

      switch (event.code) {
        case 'Space':
          event.preventDefault();
          actionsRef.current.onTogglePlay();
          break;
        case 'Escape':
          actionsRef.current.onEscape();
          break;
        default:
          if (event.key === 'h' || event.key === 'H') {
            actionsRef.current.onToggleHud();
          } else if (event.key === 's' || event.key === 'S') {
            actionsRef.current.onToggleSettings();
          } else if (event.key === 'm' || event.key === 'M') {
            actionsRef.current.onToggleAudio();
          }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
