import { TECH_BLUEPRINTS } from './studioContent';

/**
 * 技术蓝图：用一条横向证据链说明单个作品的构成，
 * 不用四张卡片重复同一个视觉权重。
 */
export function TechBlueprint() {
  return (
    <section id="tech-blueprint" className="scroll-mt-24 border-b border-white/10 py-16">
      <div className="max-w-2xl">
        <p className="ui-eyebrow">Case Study · Peony Glow</p>
        <h2 className="ui-cjk-title mt-3 text-2xl sm:text-3xl">案例研究：微光牡丹的实现构思</h2>
        <p className="mt-3 text-sm leading-relaxed text-zinc-500">
          要在网页端还原高质感夜间发光牡丹与晶莹露珠，核心不是导入高面数静态模型，
          而是通过数学参数化曲面、PBR 物理材质着色器注入以及多通道 HDR 泛光协同实现。
        </p>
      </div>

      <ol className="mt-11 grid grid-cols-1 gap-y-8 border-t border-white/10 pt-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-y-0">
        {TECH_BLUEPRINTS.map((item, index) => (
          <li
            key={item.index}
            className={`lg:border-l lg:border-white/10 lg:pl-6 ${
              index === 0 ? 'lg:border-l-0 lg:pl-0' : ''
            }`}
          >
            <p className="ui-num text-[11px] text-rose-300/80">{item.index}</p>
            <h3 className="ui-cjk-title mt-3 text-base">{item.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">{item.detail}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
