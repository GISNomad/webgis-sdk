import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8')) as {
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
const externalPackages = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
  // 预留后续引擎入口，避免被误打包进 core / ol
  'cesium', 'leaflet', 'maplibre-gl',
];

export default defineConfig({
  build: {
    outDir: 'dist-lib',
    // 覆盖式输出：避免清空已生成的类型声明目录，同时规避批量删除保护
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),     // 默认 OL 入口（等价 webgis-sdk/ol）
        core: resolve(__dirname, 'src/core/index.ts'), // 零引擎依赖核心
        three: resolve(__dirname, 'src/three/index.ts'),
        cesium: resolve(__dirname, 'src/cesium/index.ts'),
        leaflet: resolve(__dirname, 'src/leaflet/index.ts'),
        maplibre: resolve(__dirname, 'src/maplibre/index.ts'),
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
      cssFileName: 'style',
    },
    rollupOptions: {
      // 运行时依赖由宿主工程按需安装，避免库产物重复打包引擎包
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
