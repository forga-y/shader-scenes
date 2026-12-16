import JSZip from 'jszip';
import indexHtmlSource from '../../index.html?raw';
import packageJsonSource from '../../package.json?raw';
import tsconfigSource from '../../tsconfig.json?raw';
import viteConfigSource from '../../vite.config.ts?raw';
import readmeSource from '../../README.md?raw';
import gitignoreSource from '../../.gitignore?raw';

/**
 * 构建期通过 `?raw` 内联源码文本，运行时按需生成 ZIP。
 * 该模块仅在用户点击“导出源码”时动态加载，不会进入首屏包。
 */
// Relative patterns avoid Vite treating Windows drive paths as root-relative
// during production builds on this repository.
const sourceFiles = {
  ...import.meta.glob('../**/*.{ts,tsx,css,md}', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob('../../docs/**/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
} as Record<string, string>;

const rootFiles: Record<string, string> = {
  'index.html': indexHtmlSource,
  'package.json': packageJsonSource,
  'tsconfig.json': tsconfigSource,
  'vite.config.ts': viteConfigSource,
  'README.md': readmeSource,
  '.gitignore': gitignoreSource,
};

function normalizePath(path: string): string {
  return path.replace(/^\/+/, '').replace(/^(?:\.\.\/)+/, '');
}

/**
 * 公共目录资源无法在构建期以 `?raw` 内联（Vite 会将其视为静态 URL），
 * 因此导出时按需 fetch 同源文件，并写入 ZIP 的 `public/` 目录。
 */
async function fetchPublicAssets(
  publicAssetUrls: readonly string[],
): Promise<Array<[string, string]>> {
  const uniquePaths = [...new Set(publicAssetUrls)].filter((path) => path.startsWith('/'));

  const results = await Promise.all(
    uniquePaths.map(async (path): Promise<[string, string] | null> => {
      try {
        const response = await fetch(path);
        if (!response.ok) return null;
        return [`public${path}`, await response.text()];
      } catch {
        return null;
      }
    }),
  );

  return results.filter((entry): entry is [string, string] => entry !== null);
}

export async function downloadProjectSourceZip(
  publicAssetUrls: readonly string[] = [],
): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('luminaria-studio');
  if (!root) {
    throw new Error('无法创建 ZIP 根目录。');
  }

  for (const [path, content] of Object.entries(rootFiles)) {
    root.file(path, content);
  }

  for (const [path, content] of Object.entries(sourceFiles)) {
    root.file(normalizePath(path), content);
  }

  for (const [path, content] of await fetchPublicAssets(publicAssetUrls)) {
    root.file(path, content);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `luminaria-studio-${stamp}.zip`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
