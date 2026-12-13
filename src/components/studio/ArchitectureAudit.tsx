import { Layers } from 'lucide-react';
import { ARCHITECTURE_AUDIT_ITEMS, PROJECT_TREE } from './studioContent';

interface ArchitectureAuditProps {
  onDownloadZip: () => void;
  isExporting: boolean;
}

export function ArchitectureAudit({ onDownloadZip, isExporting }: ArchitectureAuditProps) {
  return (
    <section id="architecture" className="mt-20 scroll-mt-24 border-t border-white/8 pt-16">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
              Architecture Review
            </p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
              从单页 Demo 到可扩展作品集
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              原参考目录适合单页 Demo，但若要长期扩展多个 3D 作品，存在以下 4 项关键架构问题。当前工程已按右列方向落地，并随作品数量增长持续收敛目录边界：
            </p>
          </div>

          <div className="space-y-6">
            {ARCHITECTURE_AUDIT_ITEMS.map((item) => (
              <div key={item.index} className="border-b border-white/8 pb-5 last:border-b-0 last:pb-0">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-xs text-rose-400">{item.index}</span>
                  <h3 className="text-sm font-semibold text-zinc-100">{item.issue}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-500">{item.detail}</p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300">{item.solution}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-2xl border border-white/10 bg-[#0b0912] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-3">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <Layers className="h-4 w-4 text-rose-400" />
                <span>重构后的可扩展工程目录结构</span>
              </div>
              <button
                type="button"
                onClick={onDownloadZip}
                disabled={isExporting}
                className="text-xs font-medium text-rose-400 transition-colors hover:text-rose-300 disabled:opacity-60"
              >
                {isExporting ? '打包中…' : '打包下载此架构 (.zip)'}
              </button>
            </div>

            <pre className="overflow-x-auto font-mono text-[12px] leading-[1.65] text-zinc-300">
              {PROJECT_TREE}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
