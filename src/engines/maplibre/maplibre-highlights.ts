/**
 * MapLibre 特有亮点能力（区别于 DOM/SVG 二维引擎）：
 * - GPU 原生矢量瓦片（MVT / PMTiles）要素拾取与高亮
 * - 3D 地形（raster-dem + setTerrain + hillshade + sky）与 fill-extrusion 建筑
 * - 自由旋转 / 俯仰 / Globe 投影 / flyTo 相机动画
 * - MapLibre Style Spec 表达式运行时直通（setPaintProperty）
 * - CustomLayerInterface 自定义 WebGL 图层（与 Three.js / deck.gl 共享上下文）
 */

import * as maplibregl from 'maplibre-gl';
import type { Bounds, GeoJsonFeatureCollection, LngLat } from '../../types';
import type { MapLibreCameraOptions, MapLibreExtrusionOptions } from '../../types/maplibre';
import { buildGeoJsonSpec, styleToPaint } from './maplibre-layers';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

type MLMap = maplibregl.Map;

export interface MapLibreHighlightDeps {
  readonly map: MLMap;
  readonly layers: MapLibreLayerManager;
}

/** 相机姿态：原生 flyTo / easeTo，支持 bearing / pitch 连续动画 */
export function setCamera(deps: MapLibreHighlightDeps, opts: MapLibreCameraOptions): void {
  const map = deps.map;
  const hasCurve = opts.curve !== undefined || opts.speed !== undefined || opts.screenSpeed !== undefined;
  const target = {
    ...(opts.center ? { center: opts.center as never } : {}),
    ...(opts.zoom !== undefined ? { zoom: opts.zoom } : {}),
    ...(opts.bearing !== undefined ? { bearing: opts.bearing } : {}),
    ...(opts.pitch !== undefined ? { pitch: opts.pitch } : {}),
    duration: opts.duration ?? 1200,
    essential: opts.essential ?? true,
    ...(hasCurve ? { curve: opts.curve, speed: opts.speed, screenSpeed: opts.screenSpeed } : {}),
  };
  if (hasCurve || opts.duration) map.flyTo(target as never);
  else map.jumpTo(target as never);
}

export function setPitch(deps: MapLibreHighlightDeps, pitch: number, duration = 600): void {
  const target = Math.max(0, Math.min(85, pitch));
  if (target > deps.map.getMaxPitch()) deps.map.setMaxPitch(target);
  deps.map.easeTo({ pitch: target, duration });
}

export function rotateView(deps: MapLibreHighlightDeps, angle: number, opts: { duration?: number; onComplete?: () => void } = {}): void {
  deps.map.easeTo({ bearing: angle, duration: opts.duration ?? 600 });
  if (opts.onComplete) deps.map.once('moveend', opts.onComplete);
}

export function resetRotation(deps: MapLibreHighlightDeps, opts: { duration?: number; onComplete?: () => void } = {}): void {
  deps.map.easeTo({ bearing: 0, pitch: 0, duration: opts.duration ?? 600 });
  if (opts.onComplete) deps.map.once('moveend', opts.onComplete);
}

export function setProjection(deps: MapLibreHighlightDeps, type: 'mercator' | 'globe'): void {
  try { deps.map.setProjection({ type }); } catch (err) { console.warn('[MapLibre] 投影切换失败', err); }
}

export function setSky(
  deps: MapLibreHighlightDeps,
  opts: { skyColor?: string; horizonColor?: string; blend?: number; fogColor?: string; fogGroundBlend?: number } = {},
): void {
  try {
    deps.map.setSky({
      'sky-color': opts.skyColor ?? '#7dd3fc',
      'horizon-color': opts.horizonColor ?? '#e0f2fe',
      'sky-horizon-blend': opts.blend ?? 0.5,
      ...(opts.fogColor ? { 'fog-color': opts.fogColor } : {}),
      ...(opts.fogGroundBlend !== undefined ? { 'fog-ground-blend': opts.fogGroundBlend } : {}),
    } as never);
  } catch (err) { console.warn('[MapLibre] 天空设置失败', err); }
}

export function setLight(deps: MapLibreHighlightDeps, opts: { anchor?: 'viewport' | 'map'; color?: string; intensity?: number; position?: [number, number, number] } = {}): void {
  try {
    deps.map.setLight({
      anchor: opts.anchor ?? 'viewport',
      color: opts.color ?? '#ffffff',
      intensity: opts.intensity ?? 0.4,
      position: opts.position ?? [1.5, 210, 30],
    } as never);
  } catch (err) { console.warn('[MapLibre] 光照设置失败', err); }
}

/** 3D 建筑挤出（fill-extrusion），原生 GPU 高度与垂直渐变 */
export function addExtrusion(
  deps: MapLibreHighlightDeps,
  data: GeoJsonFeatureCollection | LngLat[] | string,
  opts: MapLibreExtrusionOptions = {},
): { id: string; remove(): void; update(next: MapLibreExtrusionOptions): void } {
  const id = opts.id || nextId('extrusion');
  const sourceId = `wgs-s-${id}`;
  const heightField = opts.heightField ?? 'height';
  const baseField = opts.baseHeightField ?? 'min_height';
  const heightExpr = opts.height !== undefined ? opts.height : ['coalesce', ['to-number', ['get', heightField]], 30];
  const baseExpr = opts.baseHeightField ? ['coalesce', ['to-number', ['get', baseField]], 0] : 0;
  let collection: GeoJsonFeatureCollection;
  if (typeof data === 'string') {
    collection = { type: 'FeatureCollection', features: [] };
  } else if (Array.isArray(data)) {
    collection = {
      type: 'FeatureCollection',
      features: data.map((c, i) => ({
        type: 'Feature', id: `b-${i}`,
        properties: { height: opts.height ?? 40 + (i % 5) * 25 },
        geometry: { type: 'Polygon', coordinates: [[
          [c[0] - 0.0008, c[1] - 0.0006], [c[0] + 0.0008, c[1] - 0.0006],
          [c[0] + 0.0008, c[1] + 0.0006], [c[0] - 0.0008, c[1] + 0.0006], [c[0] - 0.0008, c[1] - 0.0006],
        ]] },
      })),
    };
  } else {
    collection = data;
  }
  const paint: Record<string, unknown> = {
    'fill-extrusion-color': opts.color ?? ['interpolate', ['linear'], ['get', heightField], 0, '#38bdf8', 60, '#2563eb', 160, '#f59e0b', 300, '#ef4444'],
    'fill-extrusion-height': heightExpr,
    'fill-extrusion-base': baseExpr,
    'fill-extrusion-opacity': opts.opacity ?? 0.88,
    'fill-extrusion-vertical-gradient': opts.verticalGradient ?? true,
  };
  deps.layers.register({
    id, name: opts.name ?? id, type: 'geojson',
  }, {
    sources: [[sourceId, { type: 'geojson', data: collection as never }]],
    layers: [{ id: `wgs-l-${id}-3d`, type: 'fill-extrusion', source: sourceId, paint }],
  });
  if (opts.duration) {
    setCamera(deps, { center: [116.397, 39.908], zoom: 14.5, pitch: 58, bearing: -22, duration: opts.duration });
  }
  return {
    id,
    remove: () => deps.layers.remove(id),
    update: (next) => {
      if (next.height !== undefined) deps.map.setPaintProperty(`wgs-l-${id}-3d`, 'fill-extrusion-height', next.height as never);
      if (next.color !== undefined) deps.map.setPaintProperty(`wgs-l-${id}-3d`, 'fill-extrusion-color', next.color as never);
      if (next.opacity !== undefined) deps.map.setPaintProperty(`wgs-l-${id}-3d`, 'fill-extrusion-opacity', next.opacity);
    },
  };
}

/** 原生 Style Spec 表达式运行时更新（如 circle-radius 随 zoom 插值、fill-color 按属性分级） */
export function setPaintProperty(deps: MapLibreHighlightDeps, layerId: string, property: string, value: unknown): boolean {
  const rec = deps.layers.get(layerId);
  const targets = rec ? rec.layerIds : [layerId];
  let ok = false;
  whenStyleReady(deps.map, () => {
    for (const lid of targets) {
      if (!deps.map.getLayer(lid)) continue;
      try { deps.map.setPaintProperty(lid, property as never, value as never); ok = true; } catch { /* 属性不适用于该图层类型 */ }
    }
  });
  return ok;
}

/** 获取 MapLibre Style JSON（可用于持久化或主题切换） */
export function getStyleSpec(deps: MapLibreHighlightDeps): Record<string, unknown> {
  return deps.map.getStyle() as unknown as Record<string, unknown>;
}

/** 原生矢量瓦片要素查询（MVT / PMTiles，支持可见图层 GPU 拾取） */
export function queryVectorFeatures(
  deps: MapLibreHighlightDeps,
  layerIds: readonly string[],
  bounds?: Bounds,
): Array<Record<string, unknown>> {
  const targets = layerIds.flatMap((id) => deps.layers.get(id)?.layerIds ?? []);
  if (!targets.length) return [];
  let geometry: [[number, number], [number, number]] | undefined;
  if (bounds) {
    const p1 = deps.map.project([bounds[0], bounds[3]] as never);
    const p2 = deps.map.project([bounds[2], bounds[1]] as never);
    geometry = [[p1.x, p1.y], [p2.x, p2.y]];
  }
  return (geometry
    ? deps.map.queryRenderedFeatures(geometry, { layers: targets })
    : deps.map.queryRenderedFeatures({ layers: targets })) as unknown as Array<Record<string, unknown>>;
}

/** 对矢量瓦片 / GeoJSON 图层追加 GPU 原生 filter 高亮层（无需重建源数据） */
export function highlightVectorFeature(
  deps: MapLibreHighlightDeps,
  sdkLayerId: string,
  keyField: string,
  value: string | number,
): { remove(): void } {
  const rec = deps.layers.get(sdkLayerId);
  if (!rec?.sourceIds.length) return { remove: () => {} };
  const sourceId = rec.sourceIds[0];
  const hlId = nextId('wgs-vec-hl');
  const filter = ['==', ['to-string', ['get', keyField]], String(value)];
  const layer = deps.map.getLayer(rec.layerIds[0]) as unknown as { type?: string; 'source-layer'?: string; sourceLayer?: string } | undefined;
  // getStyle().layers 返回规范 JSON（'source-layer'）；getLayer() 返回内部 StyleLayer（sourceLayer）
  const specLayer = (deps.map.getStyle()?.layers ?? []).find((l: { id?: string }) => l.id === rec.layerIds[0]) as
    | { 'source-layer'?: string; type?: string } | undefined;
  const sourceLayer = specLayer?.['source-layer'] ?? layer?.['source-layer'] ?? layer?.sourceLayer;
  const type = layer?.type === 'line' ? 'line' : layer?.type === 'fill' ? 'fill' : 'circle';
  const paint = type === 'line'
    ? { 'line-color': '#f97316', 'line-width': 5 }
    : type === 'fill'
      ? { 'fill-color': '#f97316', 'fill-opacity': 0.55 }
      : { 'circle-radius': 13, 'circle-color': '#f97316', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 };
  whenStyleReady(deps.map, () => {
    if (!deps.map.getSource(sourceId)) return;
    deps.map.addLayer({
      id: hlId, type, source: sourceId,
      ...(sourceLayer ? { 'source-layer': sourceLayer } : {}),
      filter, paint,
    } as never);
  });
  return {
    remove: () => { if (deps.map.getLayer(hlId)) deps.map.removeLayer(hlId); },
  };
}

/** 注册自定义 WebGL 图层（MapLibre CustomLayerInterface，与 Three.js / deck.gl 共享 GL 上下文） */
export function addCustomWebGlLayer(
  deps: MapLibreHighlightDeps,
  layer: maplibregl.CustomLayerInterface,
  beforeId?: string,
): void {
  whenStyleReady(deps.map, () => {
    if (deps.map.getLayer(layer.id)) deps.map.removeLayer(layer.id);
    const before = beforeId && deps.map.getLayer(beforeId) ? beforeId : undefined;
    deps.map.addLayer(layer, before);
  });
}

/** 按 MapLibre 样式表达式生成分级或随时间变化的动态配色 */
export function makeZoomInterpolate(stops: readonly [number, string][]): unknown[] {
  return ['interpolate', ['linear'], ['zoom'], ...stops.flat()];
}

export function makeDataStep(field: string, stops: readonly [number, string][]): unknown[] {
  const expr: unknown[] = ['step', ['to-number', ['get', field]], stops[0]?.[1] ?? '#3b82f6'];
  stops.slice(1).forEach(([v, c]) => expr.push(v, c));
  return expr;
}

export { styleToPaint, buildGeoJsonSpec };
