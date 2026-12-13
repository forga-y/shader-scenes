/**
 * 轻量哈希路由：无需引入路由库，既保证静态部署可直接刷新，
 * 也让页面层级（发现 → 理解 → 体验）拥有稳定、可分享的地址。
 */
export type AppRoute =
  | { view: 'home' }
  | { view: 'detail'; effectId: string }
  | { view: 'viewport'; effectId: string }
  | { view: 'studio' }
  | { view: 'not-found'; hash: string };

export const routeHref = {
  home: '#/',
  studio: '#/studio',
  detail: (effectId: string) => `#/effects/${encodeURIComponent(effectId)}`,
  viewport: (effectId: string) => `#/effect/${encodeURIComponent(effectId)}`,
} as const;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseRoute(hash: string): AppRoute {
  const raw = hash.replace(/^#\/?/, '').trim();

  if (!raw) {
    return { view: 'home' };
  }

  const segments = raw
    .split('/')
    .filter(Boolean)
    .map(safeDecode);

  if (segments.length === 1 && segments[0] === 'studio') {
    return { view: 'studio' };
  }

  if (segments.length === 2) {
    const [namespace, effectId] = segments;
    if (namespace === 'effects') {
      return { view: 'detail', effectId };
    }
    if (namespace === 'effect') {
      return { view: 'viewport', effectId };
    }
  }

  return { view: 'not-found', hash };
}
