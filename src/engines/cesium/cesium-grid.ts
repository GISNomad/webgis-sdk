/** 离线经纬网影像 Provider：无网络与 key 时提供与 OL 一致的深蓝网格底图 */

import * as Cesium from 'cesium';

export function createOfflineGridProvider(): Cesium.ImageryProvider {
  const tilingScheme = new Cesium.WebMercatorTilingScheme();
  const size = 256;
  const cells = 4;
  const step = size / cells;
  return {
    tilingScheme,
    tileWidth: size,
    tileHeight: size,
    maximumLevel: 22,
    rectangle: tilingScheme.rectangle,
    hasAlphaChannel: false,
    requestImage(): Promise<HTMLCanvasElement> {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0b1b2f';
        ctx.fillRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 2;
        for (let i = 0; i <= cells; i++) {
          const p = i * step;
          ctx.beginPath();
          ctx.moveTo(p, 0); ctx.lineTo(p, size);
          ctx.moveTo(0, p); ctx.lineTo(size, p);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
      }
      return Promise.resolve(canvas);
    },
  } as unknown as Cesium.ImageryProvider;
}
