const EXTENSION_STEPS = [
  {
    step: '01',
    title: '创建作品目录',
    detail:
      '在 src/scenes/<id>/ 下编写 config.ts 与专属几何 / 着色器，导出实现 SceneModule 的主类与工厂函数。',
  },
  {
    step: '02',
    title: '实现生命周期',
    detail:
      '完成异步 init / update / setParam / dispose 契约，并通过 disposables 托管 GPU 资源与非 Three.js 清理项。',
  },
  {
    step: '03',
    title: '注册作品入口',
    detail:
      '在 scenesRegistry.ts 追加元数据、配色、参数 Schema 与动态 import()，首页、筛选、详情与视口自动生成。',
  },
  {
    step: '04',
    title: '补齐详情与提示词',
    detail:
      '在 sceneDetails.ts 编写创作陈述、提示词 sections 与硬性约束，并在注册条目挂载 detail，详情页即可复制。',
  },
];

/**
 * 扩展指南：把四步做成同一条流程线上的四个刻度，
 * 不再用四个小卡片制造「四件同等重要的事」的错觉。
 */
export function ExtensibilityGuide() {
  return (
    <section id="extensibility" className="scroll-mt-24 border-b border-white/10 py-16">
      <div className="max-w-2xl">
        <p className="ui-eyebrow">Extending</p>
        <h2 className="ui-cjk-title mt-3 text-2xl sm:text-3xl">如何接入第 N 个作品？</h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-500">
          引擎与场景解耦后，新增作品只需固定四步，无需改动渲染内核与控制栏 UI。
          注册表是唯一事实来源，详情与提示词也随作品一起维护。
        </p>
      </div>

      <ol className="mt-11 grid grid-cols-1 gap-y-8 border-t border-white/10 pt-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-y-0">
        {EXTENSION_STEPS.map((item, index) => (
          <li
            key={item.step}
            className={`lg:border-l lg:border-white/10 lg:pl-6 ${
              index === 0 ? 'lg:border-l-0 lg:pl-0' : ''
            }`}
          >
            <p className="ui-num text-[11px] text-rose-300/80">{item.step}</p>
            <h3 className="ui-cjk-title mt-3 text-base">{item.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">{item.detail}</p>
          </li>
        ))}
      </ol>

      <p className="mt-10 border-t border-white/10 pt-5 text-xs leading-relaxed text-zinc-600">
        约定：新增作品必须同时补全 <code className="text-zinc-300">detail.statement</code> 与{' '}
        <code className="text-zinc-300">detail.prompt</code>。提示词与实现同源，
        才能保证后续 Skill 生成结果与实时场景不脱节。
      </p>
    </section>
  );
}
