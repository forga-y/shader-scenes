import { useEffect, useRef, type CSSProperties } from 'react';
import type { SceneCursorVariant } from '../../types/scene';

let lastPointer: { x: number; y: number } | null = null;

interface SceneCursorProps {
  variant: SceneCursorVariant;
  accent: string;
  active: boolean;
}

/**
 * 画布内的场景指针：不接管 UI 控件，只在 WebGL 画布上替换系统箭头。
 * 每种形态只取作品的一个语义——火种 / 花瓣 / 涟漪 / 星屑 / 波带，
 * 不做粒子尾迹表演，避免把观众注意力从作品上抢走。
 */
export function SceneCursor({ variant, accent, active }: SceneCursorProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    if (!active) {
      root.style.opacity = '0';
    } else if (lastPointer) {
      root.style.transform = `translate3d(${lastPointer.x}px, ${lastPointer.y}px, 0)`;
      root.style.opacity = '1';
    }

    const move = (event: PointerEvent) => {
      lastPointer = { x: event.clientX, y: event.clientY };
      root.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      if (active) root.style.opacity = '1';
    };
    const hide = () => {
      root.style.opacity = '0';
    };
    const down = () => root.classList.add('is-down');
    const up = () => root.classList.remove('is-down');

    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    document.addEventListener('pointerleave', hide);

    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.removeEventListener('pointerleave', hide);
    };
  }, [active]);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className={`scene-cursor scene-cursor--${variant}`}
      style={{ '--cursor-accent': accent } as CSSProperties}
    >
      <span className="scene-cursor__ring" />
      <span className="scene-cursor__core" />
      <span className="scene-cursor__petal" />
      <span className="scene-cursor__ripple" />
      <span className="scene-cursor__cross" />
      <span className="scene-cursor__wave" />
      <span className="scene-cursor__spark scene-cursor__spark--a" />
      <span className="scene-cursor__spark scene-cursor__spark--b" />
      <span className="scene-cursor__spark scene-cursor__spark--c" />
    </div>
  );
}
