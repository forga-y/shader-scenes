import { useEffect, useState, type ReactNode } from 'react';

interface EffectCoverProps {
  src: string;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  decoding?: 'async' | 'sync' | 'auto';
  fallback: ReactNode;
}

/**
 * 首页封面 / 视口加载占位统一封装：
 * 加载失败时回退到调用方提供的降级内容，避免破图图标破坏暗色视觉。
 */
export function EffectCover({
  src,
  alt,
  className,
  loading = 'lazy',
  decoding = 'async',
  fallback,
}: EffectCoverProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={loading}
      decoding={decoding}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
