import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as {
  dependencies?: Record<string, string>;
};
const externalPackages = Object.keys(pkg.dependencies ?? {});

export default defineConfig({
  build: {
    outDir: 'dist-lib',
    // 覆盖式输出：避免清空已生成的类型声明目录，同时规避批量删除保护
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
      fileName: () => 'index.js',
      cssFileName: 'style',
    },
    rollupOptions: {
      // 运行时依赖由宿主工程安装，避免库产物重复打包 three / deck.gl / ol
      external: (id) =>
        id === 'ol' ||
        id.startsWith('ol/') ||
        externalPackages.some((name) => id === name || id.startsWith(`${name}/`)),
      output: {
        chunkFileNames: 'chunks/[name].js',
        assetFileNames: (asset) =>
          asset.name?.endsWith('.css') ? 'style.css' : 'assets/[name][extname]',
      },
    },
  },
});
