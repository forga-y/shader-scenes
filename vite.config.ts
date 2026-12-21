import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    // research/ 下是第三方参考仓库（自带 HTML 入口与未安装的依赖），不参与依赖预构建扫描
    entries: ['index.html'],
    // 显式列出全部运行时依赖：启动时一次预构建完成，避免运行中懒发现触发二次优化
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'lucide-react',
      'jszip',
      'three',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/addons/postprocessing/ShaderPass.js',
      'three/addons/postprocessing/UnrealBloomPass.js',
      'three/addons/postprocessing/RenderPass.js',
      'three/addons/postprocessing/OutputPass.js',
      'three/addons/postprocessing/EffectComposer.js',
      'three/addons/loaders/SVGLoader.js',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/loaders/DRACOLoader.js',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/controls/OrbitControls.js',
      'three/addons/postprocessing/Pass.js',
      'three/tsl',
      'three/webgpu',
      'gaussian-splat-lite',
    ],
  },
  server: {
    watch: {
      // Playwright 截图 / 下载产物 / 参考仓库不应触发热更新或文件监听
      ignored: ['**/.playwright-mcp/**', '**/dist/**', '**/research/**'],
    },
  },
});
