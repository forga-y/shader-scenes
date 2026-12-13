import type { EffectRegistryEntry } from '../../types/effect';
import { EffectCover } from '../common/EffectCover';

interface ViewportStatusOverlayProps {
  entry: EffectRegistryEntry;
  loading: boolean;
  contextLost: boolean;
  errorMessage: string | null;
}

export function ViewportStatusOverlay({
  entry,
  loading,
  contextLost,
  errorMessage,
}: ViewportStatusOverlayProps) {
  if (!loading && !contextLost && !errorMessage) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#050308]/85 px-6 text-center">
      <EffectCover
        src={entry.coverImage}
        alt={entry.title}
        className="mb-5 h-44 w-60 rounded-xl border border-white/10 object-cover opacity-80"
        fallback={
          <div className="mb-5 flex h-44 w-60 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-rose-950/60 via-[#0d0a14] to-violet-950/50">
            <span className="font-display text-lg text-rose-200">{entry.title}</span>
          </div>
        }
      />
      <p className="text-sm font-medium text-zinc-200">
        {errorMessage
          ? `场景初始化失败：${errorMessage}`
          : contextLost
            ? 'WebGL 上下文已暂停，正在恢复渲染…'
            : '正在采样点云并编译三维着色器…'}
      </p>
    </div>
  );
}
