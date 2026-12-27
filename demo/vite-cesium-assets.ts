/**
 * Demo 开发/预览/构建服务器上的 Cesium 静态资源服务（Assets / Widgets / Workers / ThirdParty）
 * 仅用于 SDK 示例工程，不进入 SDK 运行时代码。
 * 宿主工程按需自行配置 CESIUM_BASE_URL 与静态资源拷贝。
 */

import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, resolve, sep } from 'node:path';
import type { Connect, Plugin, ResolvedConfig } from 'vite';

const MIME: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
};

const ASSET_DIRS = ['Assets', 'Widgets', 'Workers', 'ThirdParty'] as const;

export function cesiumAssetsPlugin(): Plugin {
  const base = resolve(process.cwd(), 'node_modules/cesium/Build/Cesium');
  let outDir = resolve(process.cwd(), 'dist');

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const target = resolve(base, `.${urlPath}`);
    if (target !== base && !target.startsWith(base + sep)) return next();
    if (!existsSync(target) || !statSync(target).isFile()) return next();
    res.setHeader('Content-Type', MIME[extname(target).toLowerCase()] ?? 'application/octet-stream');
    createReadStream(target).pipe(res);
  };

  return {
    name: 'wgs-cesium-assets',
    configResolved(config: ResolvedConfig) {
      outDir = isAbsolute(config.build.outDir)
        ? config.build.outDir
        : resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/cesium', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/cesium', middleware);
    },
    closeBundle() {
      if (!existsSync(base)) return;
      for (const dir of ASSET_DIRS) {
        const from = join(base, dir);
        if (existsSync(from)) cpSync(from, join(outDir, 'cesium', dir), { recursive: true });
      }
    },
  };
}
