import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { mockOgcPlugin } from './demo/vite-mock-ogc';
import { cesiumAssetsPlugin } from './demo/vite-cesium-assets';
import type { Connect, Plugin } from 'vite';

function docsRedirectPlugin(): Plugin {
  const redirect: Connect.NextHandleFunction = (req, res, next) => {
    if (req.url === '/docs/sdk-api.md') {
      res.writeHead(302, { Location: '/docs.html' });
      res.end();
      return;
    }
    next();
  };
  return { name: 'docs-redirect', configureServer(server) { server.middlewares.use(redirect); }, configurePreviewServer(server) { server.middlewares.use(redirect); } };
}

export default defineConfig(({ command }) => ({
  plugins: [mockOgcPlugin(), cesiumAssetsPlugin(), docsRedirectPlugin()],
  // 开发服务与构建进程分开缓存，避免 HTML inline-proxy 模块冲突
  cacheDir: command === 'build' ? 'node_modules/.vite-build-cache' : 'node_modules/.vite-cache-v8',
  server: { host: '127.0.0.1', port: 5173, watch: { ignored: ['**/.tmp-*/**', '**/.workbuddy/**'] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        example: resolve(__dirname, 'example.html'),
        legacy: resolve(__dirname, 'legacy.html'),
        docs: resolve(__dirname, 'docs.html'),
      },
    },
  },
}));
