import { TECH_BLUEPRINTS } from './studioContent';

/**
 * 以微光牡丹为案例，说明共享内核之上单个作品的技术构成。
 * 工程说明页承担“如何实现”，不再挤占首页。
 */
export function TechBlueprint() {
  return (
    <section id="tech-blueprint" className="mt-20 scroll-mt-24 border-t border-white/8 pt-16">
      <div className="max-w-2xl">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
          Case Study · Peony Glow
        </p>
        <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-zinc-50">
          案例研究：微光牡丹的实现构思
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          要在网页端还原高质感夜间发光牡丹与晶莹露珠，核心不是导入高面数静态模型，而是通过数学参数化曲面、PBR 物理材质着色器注入以及多通道 HDR 泛光协同实现。
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
        {TECH_BLUEPRINTS.map((item) => (
          <div key={item.index} className="space-y-2.5 border-t border-white/10 pt-5">
            <p className="font-mono text-xs text-rose-400">{item.index}</p>
            <h3 className="text-base font-semibold text-zinc-100">{item.title}</h3>
            <p className="text-sm leading-relaxed text-zinc-400">{item.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
