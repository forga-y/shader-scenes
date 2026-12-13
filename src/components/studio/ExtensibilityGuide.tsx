const EXTENSION_STEPS = [
  {
    step: 'Step 1',
    title: '创建效果目录',
    detail:
      '在 src/effects/<id>/ 下编写 config.ts 与专属几何 / 着色器，导出实现 EffectModule 的主类与工厂函数。',
  },
  {
    step: 'Step 2',
    title: '实现生命周期',
    detail:
      '完成异步 init / update / setParam / dispose 契约，并通过 disposables 托管 GPU 资源与非 Three.js 清理项。',
  },
  {
    step: 'Step 3',
    title: '注册作品入口',
    detail:
      '在 effectsRegistry.ts 追加元数据、配色、参数 Schema 与动态 import()，首页、筛选、详情与视口自动生成。',
  },
  {
    step: 'Step 4',
    title: '补齐详情与提示词',
    detail:
      '在 effectDetails.ts 编写创作陈述、提示词 sections 与硬性约束，并在注册条目挂载 detail，详情页即可复制。',
  },
];

export function ExtensibilityGuide() {
  return (
    <section id="extensibility" className="mt-20 scroll-mt-24 border-t border-white/8 pt-16">
      <div className="rounded-2xl border border-white/10 bg-[#0b0912] p-6 sm:p-8">
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
            Extending
          </p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
            如何接入第 N 个作品？
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            引擎与效果解耦后，新增作品只需固定四步，无需改动渲染内核与控制栏 UI。注册表是唯一事实来源，详情与提示词也随作品一起维护。
          </p>
        </div>

        <ol className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {EXTENSION_STEPS.map((item) => (
            <li key={item.step} className="rounded-xl border border-white/8 bg-[#050408] p-4">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-rose-400">
                {item.step}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-zinc-100">{item.title}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{item.detail}</p>
            </li>
          ))}
        </ol>

        <p className="mt-6 border-t border-white/8 pt-5 text-xs leading-relaxed text-zinc-500">
          约定：新增作品必须同时补全 <code className="text-zinc-300">detail.statement</code> 与{' '}
          <code className="text-zinc-300">detail.prompt</code>。提示词与实现同源，才能保证后续 Skill
          生成结果与实时场景不脱节。
        </p>
      </div>
    </section>
  );
}
