import { ArrowUpRight } from 'lucide-react';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="home" />

      <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-[1600px] flex-col justify-center px-5 py-20 sm:px-8">
        <p className="ui-eyebrow">404 · Route Not Found</p>
        <h1 className="ui-cjk-title mt-6 text-[4rem] leading-none sm:text-[7rem]">这件作品不存在</h1>
        <div className="mt-8 max-w-xl border-t border-white/10 pt-6">
          <p className="text-sm leading-relaxed text-zinc-500">
            地址可能已被修改，或作品尚未注册。回到作品集，继续浏览当前可用的实时场景。
          </p>
          <a href={routeHref.home} className="ui-primary mt-8">
            返回作品集
            <ArrowUpRight className="h-4 w-4" />
          </a>
        </div>
      </main>
    </div>
  );
}
