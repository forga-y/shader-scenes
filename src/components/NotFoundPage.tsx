import { ArrowLeft } from 'lucide-react';
import { routeHref } from '../routing';
import { SiteHeader } from './SiteHeader';

interface NotFoundPageProps {
  onDownloadZip: () => void;
  isExporting: boolean;
}

export function NotFoundPage({ onDownloadZip, isExporting }: NotFoundPageProps) {
  return (
    <div className="min-h-screen bg-[#050408] text-zinc-100">
      <SiteHeader current="home" onDownloadZip={onDownloadZip} isExporting={isExporting} />

      <main className="mx-auto flex max-w-[1280px] flex-col items-start px-5 pb-24 pt-24 sm:px-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-rose-300/80">
          404 · Route Not Found
        </p>
        <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-zinc-50 sm:text-5xl">
          这件作品不存在
        </h1>
        <p className="mt-4 max-w-md text-[15px] leading-relaxed text-zinc-400">
          地址可能已被修改，或作品尚未注册。回到作品集，继续浏览当前可用的实时场景。
        </p>
        <a
          href={routeHref.home}
          className="mt-8 inline-flex h-11 items-center gap-2 rounded-lg bg-rose-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-rose-500"
        >
          <ArrowLeft className="h-4 w-4" />
          返回作品集
        </a>
      </main>
    </div>
  );
}
