/**
 * 表达式与相机动效进阶：渐变线 / 渐变虚线、圆角 3D 挤出、建筑缩放着色、
 * 高俯仰 LOD 控制、环绕相机、灭点 padding、跟随鼠标符号。
 *
 * 对齐 MapLibre 官方案例：
 * - create-a-gradient-line-using-an-expression
 * - create-a-gradient-dashed-line-using-an-expression
 * - fill-extrusion-rounded-corners
 * - change-building-color-based-on-zoom-level
 * - level-of-detail-control
 * - animate-map-camera-around-a-point
 * - offset-the-vanishing-point-using-padding
 * - animate-symbol-to-follow-the-mouse
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection, LngLat } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreExpressionDeps {
  map: maplibregl.Map;
  layers?: MapLibreLayerManager;
}

export interface MapLibreGradientLineOptions {
  id?: string;
  name?: string;
  features: GeoJsonFeatureCollection;
  /** [progress, color] 色带插值停止点 */
  stops?: Array<[number, string]>;
  width?: number;
  dasharray?: number[];
  opacity?: number;
  zIndex?: number;
}

export interface MapLibreRoundedExtrusionOptions {
  id?: string;
  source?: string;
  sourceLayer?: string;
  filter?: unknown;
  cornerRadius?: number;
  heightField?: string;
  baseField?: string;
  color?: unknown;
  opacity?: number;
  minzoom?: number;
  beforeId?: string;
}

export interface MapLibreOrbitOptions {
  /** 每秒转过的角度，默认 10°/s */
  degreesPerSecond?: number;
  pitch?: number;
  bearing?: number;
}

export interface MapLibreFollowMouseOptions {
  id?: string;
  radius?: number;
  color?: string;
  wrap?: boolean;
}

/** 渐变线 / 渐变虚线：GeoJSON source 必须开启 lineMetrics，paint 使用 ['line-progress'] 插值 */
export function addGradientLine(
  deps: MapLibreExpressionDeps,
  opts: MapLibreGradientLineOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-gradient-line');
  const sourceId = `${id}-src`;
  const stops = opts.stops ?? [
    [0, 'blue'], [0.1, 'royalblue'], [0.3, 'cyan'], [0.5, 'lime'], [0.7, 'yellow'], [1, 'red'],
  ];
  const srcSpec = { type: 'geojson', lineMetrics: true, data: opts.features as never };
  const lyrSpec = {
    id, type: 'line', source: sourceId,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': 'red',
      'line-width': opts.width ?? 12,
      'line-opacity': opts.opacity ?? 1,
      'line-gradient': ['interpolate', ['linear'], ['line-progress'], ...stops.flat()],
      ...(opts.dasharray ? { 'line-dasharray': opts.dasharray } : {}),
    },
  };
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? '渐变线', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [lyrSpec], features: opts.features },
    );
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

/** 圆角 3D 挤出：fill-extrusion-rounded-corner-distance + 高度与透明度可调 */
export function addRoundedExtrusion(
  deps: MapLibreExpressionDeps,
  opts: MapLibreRoundedExtrusionOptions = {},
): {
  id: string;
  setCornerRadius(radius: number): void;
  setHeightMultiplier(multiplier: number): void;
  setOpacity(opacity: number): void;
  remove(): void;
} {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-round-extrusion');
  const heightField = opts.heightField ?? 'render_height';
  const baseField = opts.baseField ?? 'render_min_height';
  whenStyleReady(map, () => {
    const layers = map.getStyle()?.layers ?? [];
    const source = opts.source ?? (layers.find((l) => (l as { 'source-layer'?: string })['source-layer'] === 'building') as { source?: string } | undefined)?.source;
    const beforeId = opts.beforeId ?? layers.find((l) => l.type === 'symbol' && (l.layout as Record<string, unknown> | undefined)?.['text-field'])?.id;
    if (!source) return;
    if (map.getLayer(id)) map.removeLayer(id);
    map.addLayer({
      id, type: 'fill-extrusion', source,
      ...(opts.sourceLayer ? { 'source-layer': opts.sourceLayer } : {}),
      minzoom: opts.minzoom ?? 14,
      filter: opts.filter ?? ['!=', ['get', 'hide_3d'], true],
      layout: { 'fill-extrusion-rounded-corner-distance': opts.cornerRadius ?? 2 },
      paint: {
        'fill-extrusion-color': opts.color ?? [
          'interpolate', ['linear'], ['get', heightField],
          0, 'lightgray', 200, 'royalblue', 400, 'lightblue',
        ],
        'fill-extrusion-height': ['get', heightField],
        'fill-extrusion-base': ['get', baseField],
        'fill-extrusion-opacity': opts.opacity ?? 0.8,
      },
    } as never, beforeId);
  });
  return {
    id,
    setCornerRadius(radius) {
      whenStyleReady(map, () => map.setLayoutProperty(id, 'fill-extrusion-rounded-corner-distance', radius as never));
    },
    setHeightMultiplier(multiplier) {
      whenStyleReady(map, () => {
        map.setPaintProperty(id, 'fill-extrusion-height', ['*', multiplier, ['get', heightField]] as never);
        map.setPaintProperty(id, 'fill-extrusion-base', ['*', multiplier, ['get', baseField]] as never);
      });
    },
    setOpacity(opacity) {
      whenStyleReady(map, () => map.setPaintProperty(id, 'fill-extrusion-opacity', opacity as never));
    },
    remove() { whenStyleReady(map, () => { if (map.getLayer(id)) map.removeLayer(id); }); },
  };
}

/** 建筑随缩放平滑渐变着色：interpolate(['exponential', 0.5], ['zoom']) */
export function setZoomBuildingColor(
  map: maplibregl.Map,
  layerId: string,
  opts: { startZoom?: number; endZoom?: number; startColor?: string; endColor?: string; fadeIn?: boolean } = {},
): void {
  const z0 = opts.startZoom ?? 15;
  const z1 = opts.endZoom ?? 22;
  whenStyleReady(map, () => {
    map.setPaintProperty(layerId, 'fill-color', [
      'interpolate', ['exponential', 0.5], ['zoom'], z0, opts.startColor ?? '#e2714b', z1, opts.endColor ?? '#eee695',
    ] as never);
    if (opts.fadeIn !== false) {
      map.setPaintProperty(layerId, 'fill-opacity', [
        'interpolate', ['exponential', 0.5], ['zoom'], z0, 0, z1, 1,
      ] as never);
    }
  });
}

/** 高俯仰角瓦片 LOD 控制：setSourceTileLodParams，官方案例 level-of-detail-control */
export function setSourceTileLod(
  map: maplibregl.Map,
  maxZoomLevelsOnScreen: number,
  tileCountMaxMinRatio: number,
  sourceId?: string,
): void {
  map.setSourceTileLodParams(maxZoomLevelsOnScreen, tileCountMaxMinRatio, sourceId);
}

/** 相机绕点环绕：requestAnimationFrame 驱动 rotateTo，返回 stop */
export function startCameraOrbit(
  map: maplibregl.Map,
  opts: MapLibreOrbitOptions = {},
): { stop(): void } {
  let raf = 0;
  let angle = map.getBearing();
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    angle = (angle + (opts.degreesPerSecond ?? 10) * dt) % 360;
    map.rotateTo(angle, { duration: 0 });
    raf = requestAnimationFrame(tick);
  };
  if (opts.pitch !== undefined) map.setPitch(opts.pitch);
  if (opts.bearing !== undefined) { angle = opts.bearing; map.setBearing(angle); }
  raf = requestAnimationFrame(tick);
  return { stop() { if (raf) cancelAnimationFrame(raf); } };
}

/** 灭点偏移：通过 padding 平移地图视觉中心，适配侧边栏浮动面板 */
export function setVanishingPointPadding(
  map: maplibregl.Map,
  padding: { top?: number; bottom?: number; left?: number; right?: number },
  duration = 600,
): void {
  map.easeTo({ padding: padding as never, duration });
}

/** 跟随鼠标符号：mousemove 更新 GeoJSON 点源，销毁时移除监听与图层 */
export function addFollowMouseSymbol(
  deps: MapLibreExpressionDeps,
  opts: MapLibreFollowMouseOptions = {},
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-follow-mouse');
  const sourceId = `${id}-src`;
  whenStyleReady(map, () => {
    map.addSource(sourceId, { type: 'geojson', data: { type: 'Point', coordinates: [0, 0] } } as never);
    map.addLayer({
      id, type: 'circle', source: sourceId,
      paint: { 'circle-radius': opts.radius ?? 10, 'circle-color': opts.color ?? '#007cbf', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 },
    } as never);
  });
  const onMove = (e: maplibregl.MapMouseEvent) => {
    const source = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    const ll = opts.wrap === false ? e.lngLat : e.lngLat.wrap();
    source.setData({ type: 'Point', coordinates: [ll.lng, ll.lat] } as never);
  };
  map.on('mousemove', onMove);
  return {
    id,
    remove() {
      map.off('mousemove', onMove);
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

export type { LngLat };
