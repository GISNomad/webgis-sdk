/**
 * 动态源与实时数据：Canvas / Video 动态栅格源、可拉伸图标、降级图标、实时要素更新。
 *
 * 对齐 MapLibre 官方案例：
 * - add-a-canvas-source
 * - add-a-video
 * - add-a-stretchable-image-to-the-map
 * - use-a-fallback-image
 * - add-live-realtime-data / update-a-feature-in-realtime
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeature, GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreDynamicDeps {
  map: maplibregl.Map;
  layers?: MapLibreLayerManager;
}

export type CanvasDrawFn = (ctx: CanvasRenderingContext2D, frame: number, width: number, height: number) => void;

export interface MapLibreCanvasSourceOptions {
  id?: string;
  name?: string;
  width?: number;
  height?: number;
  /** 四角地理坐标 [西北, 东北, 东南, 西南] */
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
  draw: CanvasDrawFn;
  /** 是否持续逐帧刷新，默认 true */
  animate?: boolean;
  fps?: number;
  opacity?: number;
  zIndex?: number;
}

export interface MapLibreVideoSourceOptions {
  id?: string;
  name?: string;
  urls: string[];
  coordinates: [[number, number], [number, number], [number, number], [number, number]];
  muted?: boolean;
  loop?: boolean;
  autoplay?: boolean;
  opacity?: number;
}

export interface MapLibreStretchableImageOptions {
  id?: string;
  name?: string;
  url: string;
  stretchX?: Array<[number, number]>;
  stretchY?: Array<[number, number]>;
  content?: [number, number, number, number];
  pixelRatio?: number;
  features: GeoJsonFeatureCollection;
  textField?: unknown;
  zIndex?: number;
}

export interface MapLibreFallbackImageOptions {
  id?: string;
  name?: string;
  features: GeoJsonFeatureCollection;
  /** 图标属性字段（拼接后缀后经 coalesce 降级） */
  iconField?: string;
  suffix?: string;
  fallbackIcon?: string;
  textField?: unknown;
  zIndex?: number;
}

export interface MapLibreLiveTrackOptions {
  /** GeoJSON 源 ID；与 sourceId 等价 */
  id?: string;
  sourceId?: string;
  features: GeoJsonFeatureCollection | (() => GeoJsonFeatureCollection);
  intervalMs?: number;
  follow?: boolean;
  flySpeed?: number;
  /** 是否自动创建实时点渲染层，默认 true；已有渲染层时设为 false */
  showLayer?: boolean;
  layerColor?: string;
  layerRadius?: number;
}

/** Canvas 动态栅格源：隐藏 canvas 逐帧绘制 + source.animate，销毁时停止 RAF 并移除 DOM */
export function addCanvasSource(
  deps: MapLibreDynamicDeps,
  opts: MapLibreCanvasSourceOptions,
): { id: string; canvas: HTMLCanvasElement; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-canvas');
  const sourceId = `${id}-src`;
  const width = opts.width ?? 400;
  const height = opts.height ?? 400;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.display = 'none';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const animate = opts.animate !== false;
  const interval = 1000 / Math.max(1, opts.fps ?? 30);
  let frame = 0;
  let raf = 0;
  let last = 0;
  let removed = false;

  const drawFrame = (now: number) => {
    if (removed) return;
    if (!animate || now - last >= interval) {
      last = now;
      ctx?.clearRect(0, 0, width, height);
      if (ctx) opts.draw(ctx, frame++, width, height);
    }
    if (animate) raf = requestAnimationFrame(drawFrame);
  };
  drawFrame(0);

  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    const srcSpec = { type: 'canvas', canvas, coordinates: opts.coordinates, animate };
    const lyrSpec = { id, type: 'raster', source: sourceId, paint: { 'raster-opacity': opts.opacity ?? 1 } };
    deps.layers?.register({ id, name: opts.name ?? 'Canvas 动态源', type: 'custom' }, { sources: [[sourceId, srcSpec]], layers: [lyrSpec] });
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });

  return {
    id, canvas,
    remove() {
      removed = true;
      if (raf) cancelAnimationFrame(raf);
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
      canvas.remove();
    },
  };
}

/** Video 视频纹理源：官方案例 add-a-video */
export function addVideoSource(
  deps: MapLibreDynamicDeps,
  opts: MapLibreVideoSourceOptions,
): { id: string; video: HTMLVideoElement; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-video');
  const sourceId = `${id}-src`;
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = opts.muted !== false;
  video.loop = opts.loop !== false;
  video.autoplay = opts.autoplay !== false;
  video.playsInline = true;
  for (const url of opts.urls) {
    const s = document.createElement('source');
    s.src = url;
    video.appendChild(s);
  }
  document.body.appendChild(video);
  void video.play?.().catch(() => { /* 自动播放被浏览器阻止时由用户点击触发 */ });

  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    const srcSpec = { type: 'video', videos: opts.urls, coordinates: opts.coordinates };
    const lyrSpec = { id, type: 'raster', source: sourceId, paint: { 'raster-opacity': opts.opacity ?? 1 } };
    deps.layers?.register({ id, name: opts.name ?? 'Video 视频源', type: 'custom' }, { sources: [[sourceId, srcSpec]], layers: [lyrSpec] });
  });

  return {
    id, video,
    remove() {
      video.pause();
      video.remove();
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

/** 可拉伸九宫格图标：loadImage + addImage(stretchX/stretchY/content) + icon-text-fit */
export function addStretchableImage(
  deps: MapLibreDynamicDeps,
  opts: MapLibreStretchableImageOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-stretch');
  const sourceId = `${id}-src`;
  let disposed = false;
  void (async () => {
    const loaded = await map.loadImage(opts.url);
    if (disposed) return;
    whenStyleReady(map, () => {
      if (map.hasImage(id)) map.removeImage(id);
      map.addImage(id, loaded.data, {
        stretchX: opts.stretchX ?? [[25, 55], [85, 115]],
        stretchY: opts.stretchY ?? [[25, 100]],
        content: opts.content ?? [25, 25, 115, 100],
        pixelRatio: opts.pixelRatio ?? 2,
      } as never);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
      const srcSpec = { type: 'geojson', data: opts.features as never };
      const lyrSpec = {
        id, type: 'symbol', source: sourceId,
        layout: {
          'text-field': opts.textField ?? ['get', 'name'],
          'icon-text-fit': 'both',
          'icon-image': id,
          'icon-overlap': 'always',
          'text-overlap': 'always',
        },
      };
      deps.layers?.register({ id, name: opts.name ?? '可拉伸图标', type: 'geojson' }, { sources: [[sourceId, srcSpec]], layers: [lyrSpec], features: opts.features });
      if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
    });
  })();
  return {
    id,
    remove() {
      disposed = true;
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        if (map.hasImage(id)) map.removeImage(id);
      });
    },
  };
}

/** 降级图标：coalesce(['image', concat(icon, suffix)], ['image', fallback])，官方案例 use-a-fallback-image */
export function addFallbackImageSymbols(
  deps: MapLibreDynamicDeps,
  opts: MapLibreFallbackImageOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-fallback-icon');
  const sourceId = `${id}-src`;
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    const srcSpec = { type: 'geojson', data: opts.features as never };
    const lyrSpec = {
      id, type: 'symbol', source: sourceId,
      layout: {
        'icon-image': [
          'coalesce',
          ['image', ['concat', ['get', opts.iconField ?? 'icon'], opts.suffix ?? '_11']],
          ['image', opts.fallbackIcon ?? 'marker_11'],
        ],
        'text-field': opts.textField ?? ['get', 'title'],
        'text-offset': [0, 0.6],
        'text-anchor': 'top',
      },
    };
    deps.layers?.register({ id, name: opts.name ?? '降级图标', type: 'geojson' }, { sources: [[sourceId, srcSpec]], layers: [lyrSpec], features: opts.features });
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });
  return {
    id,
    remove() {
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

/** 实时更新单个 GeoJSON 要素（update-a-feature-in-realtime） */
export function updateGeoJsonFeature(
  map: maplibregl.Map,
  sourceId: string,
  feature: GeoJsonFeature | GeoJsonFeatureCollection,
): boolean {
  const source = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
  if (!source || typeof source.setData !== 'function') return false;
  source.setData(feature as never);
  return true;
}

/** 实时数据流：按 interval 广播 setData、默认注册可见点图层并可选跟随视角，销毁时停止定时器 */
export function startLiveTrack(
  deps: MapLibreDynamicDeps,
  opts: MapLibreLiveTrackOptions,
): { stop(): void; update(data: GeoJsonFeatureCollection): void; remove(): void } {
  const map = deps.map;
  const sourceId = opts.sourceId ?? opts.id ?? nextId('wgs-live');
  const layerId = `${sourceId}-live-point`;
  const recordId = `${sourceId}-live`;
  const showLayer = opts.showLayer !== false;
  const pointLayer = {
    id: layerId, type: 'circle', source: sourceId,
    paint: {
      'circle-radius': opts.layerRadius ?? 9,
      'circle-color': opts.layerColor ?? '#ef4444',
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 2,
    },
  };
  whenStyleReady(map, () => {
    const initial = typeof opts.features === 'function' ? opts.features() : opts.features;
    if (showLayer && deps.layers) {
      deps.layers.register(
        { id: recordId, name: '实时数据流', type: 'geojson' },
        { sources: [[sourceId, { type: 'geojson', data: initial as never }]], layers: [pointLayer], features: initial },
      );
    } else {
      if (!map.getSource(sourceId)) map.addSource(sourceId, { type: 'geojson', data: initial as never });
      if (showLayer && !map.getLayer(layerId)) map.addLayer(pointLayer as never);
    }
  });
  let timer: number | undefined;
  const push = (data: GeoJsonFeatureCollection) => {
    updateGeoJsonFeature(map, sourceId, data);
    const first = data.features[0];
    if (opts.follow && first && first.geometry && first.geometry.type === 'Point') {
      map.flyTo({ center: first.geometry.coordinates as LngLatLike, speed: opts.flySpeed ?? 0.5 });
    }
  };
  const tick = () => {
    const data = typeof opts.features === 'function' ? opts.features() : opts.features;
    if (map.getSource(sourceId)) push(data);
  };
  timer = window.setInterval(tick, opts.intervalMs ?? 2000);
  return {
    stop() { if (timer !== undefined) window.clearInterval(timer); },
    update(data) { push(data); },
    remove() {
      if (timer !== undefined) window.clearInterval(timer);
      whenStyleReady(map, () => {
        if (map.getLayer(layerId)) map.removeLayer(layerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

type LngLatLike = [number, number];
