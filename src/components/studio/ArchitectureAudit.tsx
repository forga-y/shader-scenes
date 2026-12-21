import { ARCHITECTURE_AUDIT_ITEMS, PROJECT_TREE } from './studioContent';

/**
 * 架构评审：左侧是判断依据，右侧是结果证据。
 * 两者同处一条全铺版面，不再用卡片包裹目录树。
 */
export function ArchitectureAudit() {
  return (
    <section id="architecture" className="scroll-mt-24 border-b border-white/10 py-16">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-6">
          <p className="ui-eyebrow">Architecture Review</p>
          <h2 className="ui-cjk-title mt-3 text-2xl sm:text-3xl">从单页 Demo 到可扩展作品集</h2>
          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            原参考目录适合单页 Demo，但若要长期扩展多个 3D 作品，存在以下 4 项关键架构问题。
            当前工程已按右列方向落地，并随作品数量增长持续收敛目录边界。
          </p>

          <div className="mt-10">
            {ARCHITECTURE_AUDIT_ITEMS.map((item) => (
              <div key={item.index} className="border-t border-white/10 py-5 last:border-b">
                <div className="flex items-baseline gap-4">
                  <span className="ui-num text-xs text-rose-400">{item.index}</span>
                  <h3 className="text-sm font-semibold text-zinc-100">{item.issue}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">{item.detail}</p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300">{item.solution}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="lg:sticky lg:top-24">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <p className="ui-eyebrow">Resulting Tree</p>
              <span className="ui-num text-[10px] text-zinc-600">src/</span>
            </div>
            <pre className="studio-scrollbar mt-5 max-h-[520px] overflow-auto bg-[#08070d] p-5 font-mono text-[11px] leading-[1.8] text-zinc-400">
              {PROJECT_TREE}
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
