import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { AmbientAudioProvider } from './audio/AmbientAudioProvider';
import { EffectDetailPage } from './components/EffectDetailPage';
import { HomePortal } from './components/HomePortal';
import { NotFoundPage } from './components/NotFoundPage';
import { StudioPage } from './components/StudioPage';
import { EFFECTS_REGISTRY, getEffectById } from './registry/effectsRegistry';
import { parseRoute, routeHref, type AppRoute } from './routing';

// 3D 视口及其 Three.js 依赖按需加载，避免首页与详情页首屏下载整个渲染内核
const EffectViewport = lazy(() =>
  import('./components/EffectViewport').then((mod) => ({ default: mod.EffectViewport })),
);

function ViewportLoadingFallback() {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#050308] text-sm text-zinc-300">
      正在加载 3D 渲染内核…
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.hash));
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRoute(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const routeEffect =
    route.view === 'detail' || route.view === 'viewport'
      ? getEffectById(route.effectId)
      : undefined;

  useEffect(() => {
    const brand = 'Luminaria Studio';

    if (route.view === 'home') {
      document.title = `${brand} — 实时生成艺术`;
    } else if (route.view === 'studio') {
      document.title = `工程说明 · ${brand}`;
    } else if (route.view === 'detail') {
      document.title = routeEffect ? `${routeEffect.title} · ${brand}` : `作品未找到 · ${brand}`;
    } else if (route.view === 'viewport') {
      document.title = routeEffect
        ? `${routeEffect.title} · 实时场景 · ${brand}`
        : `作品未找到 · ${brand}`;
    } else {
      document.title = `页面未找到 · ${brand}`;
    }
  }, [route, routeEffect]);

  const handleDownloadZip = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      // ZIP 打包器与全部源码文本仅在用户导出时加载
      const { downloadProjectSourceZip } = await import('./utils/zipExporter');
      await downloadProjectSourceZip([
        '/favicon.svg',
        ...EFFECTS_REGISTRY.map((entry) => entry.coverImage),
      ]);
    } catch (error) {
      console.error('导出源码 ZIP 失败：', error);
    } finally {
      setIsExporting(false);
    }
  };

  let content: ReactNode;

  if (route.view === 'viewport' && routeEffect) {
    content = (
      <Suspense fallback={<ViewportLoadingFallback />}>
        <EffectViewport
          entry={routeEffect}
          onBackToDetail={() => {
            window.location.hash = routeHref.detail(routeEffect.id);
          }}
          onSelectEffect={(effectId) => {
            window.location.hash = routeHref.viewport(effectId);
          }}
          onDownloadZip={handleDownloadZip}
          isExporting={isExporting}
        />
      </Suspense>
    );
  } else if (route.view === 'detail' && routeEffect) {
    content = (
      <EffectDetailPage
        entry={routeEffect}
        onDownloadZip={handleDownloadZip}
        isExporting={isExporting}
      />
    );
  } else if (route.view === 'studio') {
    content = <StudioPage onDownloadZip={handleDownloadZip} isExporting={isExporting} />;
  } else if (route.view === 'home') {
    content = <HomePortal onDownloadZip={handleDownloadZip} isExporting={isExporting} />;
  } else {
    content = <NotFoundPage onDownloadZip={handleDownloadZip} isExporting={isExporting} />;
  }

  return (
    <AmbientAudioProvider entry={routeEffect}>
      {content}
    </AmbientAudioProvider>
  );
}
