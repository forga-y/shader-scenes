import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    watch: {
      // Playwright 截图 / 下载产物不应触发热更新或文件监听
      ignored: ['**/.playwright-mcp/**', '**/dist/**'],
    },
  },
});
