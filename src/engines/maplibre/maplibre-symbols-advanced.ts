/**
 * 图标与字体进阶：远程 SVG 解析、Canvas 动画图标、图像序列轮播、Web Font / Font Faces。
 *
 * 对齐 MapLibre 官方案例：
 * - display-a-remote-svg-symbol（setMissingStyleImageResolver）
 * - add-an-animated-icon-to-the-map（StyleImageInterface + triggerRepaint）
 * - animate-a-series-of-images（image source + updateImage）
 * - style-labels-with-web-fonts（document.fonts.load + Web Font 字体栈）
 * - style-labels-with-font-faces（style font-faces 指定字体文件与 unicode-range）
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreSymbolDeps {
  map: MLMap;
  layers?: MapLibreLayerManager;
}

/** 远程 SVG / 图标解析回调：返回可交给 map.addImage 的 HTMLImageElement 或 ImageBitmap */
export type MapLibreMissingImageResolver = (id: string) => Promise<HTMLImageElement | ImageBitmap | void>;

/** 默认远程 SVG 解析器：把 URL 响应转成 data:image/svg+xml 后加载为 Image */
export function createRemoteSvgResolver(): MapLibreMissingImageResolver {
  return async (id) => {
    if (!/^https?:\/\//i.test(id) && !/^data:image\/svg\+xml/i.test(id)) return;
    const response = await fetch(id);
    const text = await response.text();
    const dataUrl = /^data:image\/svg\+xml/i.test(id)
      ? id
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`SVG 图标加载失败：${id}`));
      image.src = dataUrl;
    });
    return image;
  };
}

/** 注册缺失样式图标解析器，使 symbol 层可直接以远程 SVG URL 作为 icon-image */
export function setMissingStyleImageResolver(
  map: MLMap,
  resolver: MapLibreMissingImageResolver = createRemoteSvgResolver(),
): void {
  map.setMissingStyleImageResolver((async (id: string) => {
    const image = await resolver(id);
    if (image && !map.hasImage(id)) map.addImage(id, image);
  }) as never);
}

export interface MapLibreRemoteSvgOptions {
  id?: string;
  name?: string;
  /** 远程 SVG 图标 URL */
  url: string;
  features: GeoJsonFeatureCollection;
  iconSize?: number;
  zIndex?: number;
}

/** 以远程 SVG URL 作为 icon-image 加载符号图层 */
export function addRemoteSvgSymbol(
  deps: MapLibreSymbolDeps,
  opts: MapLibreRemoteSvgOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-svg');
  const sourceId = `${id}-src`;
  setMissingStyleImageResolver(map);
  whenStyleReady(map, () => {
    deps.layers?.register(
      { id, name: opts.name ?? '远程 SVG 符号', type: 'symbol' },
      {
        sources: [[sourceId, { type: 'geojson', data: opts.features }]],
        layers: [{
          id, type: 'symbol', source: sourceId,
          layout: {
            'icon-image': opts.url,
            'icon-size': opts.iconSize ?? 1,
            'icon-overlap': 'always',
            'text-overlap': 'always',
          },
        }],
      },
    );
  });
  return { id, remove: () => deps.layers?.remove(id) };
}

export interface MapLibreAnimatedIconOptions {
  id?: string;
  name?: string;
  /** 图标像素边长，默认 200 */
  size?: number;
  /** 动画周期毫秒，默认 1000 */
  durationMs?: number;
  /** 图标颜色，默认红色脉冲 */
  color?: string;
  /** 自定义 Canvas 绘制回调；返回 true 表示帧已更新 */
  draw?: (ctx: CanvasRenderingContext2D, size: number, t: number) => void;
  features: GeoJsonFeatureCollection;
  pixelRatio?: number;
  zIndex?: number;
}

/** Canvas 运行时生成的动画图标（StyleImageInterface），逐帧触发 triggerRepaint */
export function addAnimatedIcon(
  deps: MapLibreSymbolDeps,
  opts: MapLibreAnimatedIconOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-anim-icon');
  const sourceId = `${id}-src`;
  const size = opts.size ?? 200;
  const duration = opts.durationMs ?? 1000;
  const color = opts.color ?? 'rgba(255, 100, 100, 1)';
  const icon: maplibregl.StyleImageInterface & { context?: CanvasRenderingContext2D } = {
    width: size,
    height: size,
    data: new Uint8Array(size * size * 4),
    onAdd() {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      this.context = canvas.getContext('2d') ?? undefined;
    },
    render() {
      const ctx = this.context;
      if (!ctx) return false;
      const t = (performance.now() % duration) / duration;
      ctx.clearRect(0, 0, size, size);
      if (opts.draw) {
        opts.draw(ctx, size, t);
      } else {
        const radius = (size / 2) * 0.3;
        const outerRadius = (size / 2) * 0.7 * t + radius;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, outerRadius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 200, 200, ${1 - t})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2 + 4 * (1 - t);
        ctx.fill();
        ctx.stroke();
      }
      this.data = ctx.getImageData(0, 0, size, size).data;
      map.triggerRepaint();
      return true;
    },
  };
  whenStyleReady(map, () => {
    if (map.hasImage(id)) map.removeImage(id);
    map.addImage(id, icon, { pixelRatio: opts.pixelRatio ?? 2 });
    deps.layers?.register(
      { id, name: opts.name ?? 'Canvas 动画图标', type: 'symbol' },
      {
        sources: [[sourceId, { type: 'geojson', data: opts.features }]],
        layers: [{ id, type: 'symbol', source: sourceId, layout: { 'icon-image': id } }],
      },
    );
  });
  return {
    id,
    remove() {
      deps.layers?.remove(id);
      if (map.hasImage(id)) map.removeImage(id);
    },
  };
}

export interface MapLibreImageSeriesOptions {
  id?: string;
  name?: string;
  /** 逐帧图片 URL 列表 */
  urls: string[];
  /** 图像四角坐标 [西北, 东北, 东南, 西南] */
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
  /** 帧间隔毫秒，默认 250 */
  intervalMs?: number;
  opacity?: number;
  zIndex?: number;
}

/** 多帧 image source 轮播动画（雷达 / 云图时序） */
export function addImageSeries(
  deps: MapLibreSymbolDeps,
  opts: MapLibreImageSeriesOptions,
): { id: string; stop(): void; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-img-series');
  const sourceId = `${id}-src`;
  let frame = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  whenStyleReady(map, () => {
    deps.layers?.register(
      { id, name: opts.name ?? '图像序列动画', type: 'raster' },
      {
        sources: [[sourceId, {
          type: 'image',
          url: opts.urls[0],
          coordinates: opts.coordinates,
        }]],
        layers: [{
          id, type: 'raster', source: sourceId,
          paint: { 'raster-fade-duration': 0, 'raster-opacity': opts.opacity ?? 0.9 },
        }],
      },
    );
    timer = setInterval(() => {
      frame = (frame + 1) % opts.urls.length;
      const src = map.getSource(sourceId) as maplibregl.ImageSource | undefined;
      src?.updateImage({ url: opts.urls[frame] });
    }, opts.intervalMs ?? 250);
  });
  return {
    id,
    stop() { if (timer !== null) { clearInterval(timer); timer = null; } },
    remove() {
      if (timer !== null) { clearInterval(timer); timer = null; }
      deps.layers?.remove(id);
    },
  };
}

/** style font-faces：按字体栈指定字体文件与 unicode-range（MapLibre 6 原生） */
export function setFontFaces(map: MLMap, faces: Record<string, unknown> | null): void {
  whenStyleReady(map, () => map.setFontFaces(faces as never));
}

export interface MapLibreWebFontOptions {
  /** CSS 字体名（需 @font-face 或 Google Fonts 已加载） */
  family: string;
  /** CSS font 简写，如 "24px 'Rampart One'" */
  fontSpec?: string;
  /** 需要应用该字体的 symbol 图层 ID；不传则不改图层 */
  layerIds?: string[];
  /** text-font 值，默认 [family] */
  textFont?: string[];
}

/** Web Font 标注：等待浏览器字体加载后更新 symbol 图层 text-font */
export async function useWebFont(map: MLMap, opts: MapLibreWebFontOptions): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  try {
    await document.fonts.load(opts.fontSpec ?? `24px '${opts.family}'`);
  } catch {
    return false;
  }
  whenStyleReady(map, () => {
    for (const lid of opts.layerIds ?? []) {
      if (map.getLayer(lid)) map.setLayoutProperty(lid, 'text-font', opts.textFont ?? [opts.family] as never);
    }
  });
  return true;
}
