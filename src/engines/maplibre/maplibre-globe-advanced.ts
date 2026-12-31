/**
 * 球体与全球进阶能力：大气/光照、世界副本、跨 180° 经线、球体地形热力图、天空雾效、球体 3D 挤出。
 *
 * 对齐 MapLibre 官方案例：
 * - display-a-globe-with-an-atmosphere
 * - render-world-copies
 * - display-line-that-crosses-180th-meridian
 * - create-a-heatmap-layer-on-a-globe-with-terrain-elevation
 * - sky-fog-terrain
 * - display-a-globe-with-a-fill-extrusion-layer
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection, LngLat } from '../../types';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { whenStyleReady } from './maplibre-utils';

export interface MapLibreGlobalDeps {
  map: maplibregl.Map;
  layers?: MapLibreLayerManager;
}

export interface MapLibreAtmosphereOptions {
  /** 大气混合强度缩放插值停止点，默认 [[0,1],[5,1],[7,0]] */
  stops?: Array<[number, number]>;
  /** 光照锚点，默认 'map' */
  anchor?: 'map' | 'viewport';
  /** 光照位置 [x, y, z]，默认 [1.5, 90, 80] */
  position?: [number, number, number];
  /** 是否同时切换为 globe 投影 */
  globe?: boolean;
}

export interface MapLibreSkyFogOptions {
  skyColor?: string;
  horizonColor?: string;
  fogColor?: string;
  skyHorizonBlend?: number;
  horizonFogBlend?: number;
  fogGroundBlend?: number;
  atmosphereBlend?: number | unknown[];
  /** 设为 null 可关闭天空雾效 */
  enabled?: boolean;
}

export interface MapLibreCrossMeridianOptions {
  id?: string;
  name?: string;
  color?: string;
  width?: number;
  label?: string;
  zIndex?: number;
}

export interface MapLibreGlobeHeatmapOptions {
  id?: string;
  features?: GeoJsonFeatureCollection | string;
  demUrl?: string;
  weightField?: string;
  maxzoom?: number;
  exaggeration?: number;
}

export interface MapLibreGlobeExtrusionOptions {
  id?: string;
  source?: string;
  sourceLayer?: string;
  color?: unknown;
  heightField?: string;
  baseField?: string;
  opacity?: number;
  minzoom?: number;
}

/** 大气与光照：setSky(atmosphere-blend) + setLight，官方案例 display-a-globe-with-an-atmosphere */
export function setGlobeAtmosphere(
  deps: MapLibreGlobalDeps,
  opts: MapLibreAtmosphereOptions = {},
): { remove(): void } {
  const map = deps.map;
  const stops = opts.stops ?? [[0, 1], [5, 1], [7, 0]];
  const apply = () => {
    if (opts.globe !== false) map.setProjection({ type: 'globe' } as never);
    map.setSky({ 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], ...stops.flat()] } as never);
    map.setLight({
      anchor: opts.anchor ?? 'map',
      position: opts.position ?? [1.5, 90, 80],
    } as never);
  };
  whenStyleReady(map, apply);
  return {
    remove() {
      whenStyleReady(map, () => {
        map.setSky({ 'atmosphere-blend': 0 } as never);
        map.setLight({ anchor: 'viewport', position: [1.5, 90, 80] } as never);
      });
    },
  };
}

/** 天空与雾效全参数：setSky(sky-color / horizon-color / fog-color / blends)，官方案例 sky-fog-terrain */
export function setSkyFog(
  map: maplibregl.Map,
  opts: MapLibreSkyFogOptions = {},
): { remove(): void } {
  const apply = () => {
    if (opts.enabled === false) {
      map.setSky(undefined as never);
      return;
    }
    const prevSky = map.getStyle()?.sky as Record<string, unknown> | undefined;
    map.setSky({
      ...(prevSky?.['atmosphere-blend'] !== undefined ? { 'atmosphere-blend': prevSky['atmosphere-blend'] } : {}),
      'sky-color': opts.skyColor ?? '#87ceeb',
      'sky-horizon-blend': opts.skyHorizonBlend ?? 0.5,
      'horizon-color': opts.horizonColor ?? '#e0f2fe',
      'horizon-fog-blend': opts.horizonFogBlend ?? 0.5,
      'fog-color': opts.fogColor ?? '#cbd5e1',
      'fog-ground-blend': opts.fogGroundBlend ?? 0.1,
      ...(opts.atmosphereBlend !== undefined ? { 'atmosphere-blend': opts.atmosphereBlend } : {}),
    } as never);
  };
  whenStyleReady(map, apply);
  return { remove() { whenStyleReady(map, () => map.setSky(undefined as never)); } };
}

/**
 * 世界副本开关：setRenderWorldCopies，官方案例 render-world-copies。
 * 注意：globe 投影下 MapLibre 不绘制平铺世界副本，视觉差异需在 mercator 投影下观察
 * （例如 setProjection({ type: 'mercator' }) 并定位到 180° 经线附近）。
 */
export function setRenderWorldCopies(map: maplibregl.Map, enabled: boolean): void {
  map.setRenderWorldCopies(enabled);
  // 用 jumpTo 而非 panTo 触发重绘，避免残留的平移动画覆盖调用方随后的 jumpTo/flyTo
  map.jumpTo({ center: map.getCenter() });
}

/**
 * 跨 180° 经线的折线：按官方案例将相邻点经度差绝对值大于 180° 时做 ±360 折返，
 * 避免 MapLibre 在墨卡托/球体上横跨整幅世界画错路径。
 */
export function splitAntimeridianLine(coords: LngLat[]): LngLat[] {
  if (coords.length === 0) return [];
  const out: LngLat[] = [[coords[0][0], coords[0][1]]];
  for (let i = 1; i < coords.length; i++) {
    const prev = out[i - 1][0];
    let lng = coords[i][0];
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    out.push([lng, coords[i][1]]);
  }
  return out;
}

/** 跨越 180° 经线的路线图层（含折线修正与沿线标注） */
export function addCrossMeridianLine(
  deps: MapLibreGlobalDeps,
  coords: LngLat[],
  opts: MapLibreCrossMeridianOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? 'wgs-cross-meridian';
  const fixed = splitAntimeridianLine(coords);
  const geojson: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: fixed } }],
  };
  const sourceId = `${id}-src`;
  const lineSpec: Record<string, unknown> = {
    id,
    type: 'line',
    source: sourceId,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': opts.color ?? '#F06317', 'line-width': opts.width ?? 4 },
  };
  const labelSpec: Record<string, unknown> = opts.label ? {
    id: `${id}-label`,
    type: 'symbol',
    source: sourceId,
    layout: { 'symbol-placement': 'line-center', 'text-field': opts.label },
  } : null as unknown as Record<string, unknown>;
  const def = { id, name: opts.name ?? '跨 180° 经线', type: 'geojson' as const, zIndex: opts.zIndex };
  const rec = deps.layers?.register(def, {
    sources: [[sourceId, { type: 'geojson', data: geojson }]],
    layers: [lineSpec, ...(opts.label ? [labelSpec] : [])],
    features: geojson,
  });
  return rec ?? ({ id, name: def.name, type: 'geojson' } as MapLibreLayerRecord);
}

/** 球面地形 + 热力图/点分层：官方案例 create-a-heatmap-layer-on-a-globe-with-terrain-elevation */
export function addGlobeTerrainHeatmap(
  deps: MapLibreGlobalDeps,
  opts: MapLibreGlobeHeatmapOptions = {},
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? 'wgs-globe-heatmap';
  const demUrl = opts.demUrl ?? 'https://tiles.mapterhorn.com/tilejson.json';
  const weightField = opts.weightField ?? 'mag';
  const data = opts.features ?? 'https://maplibre.org/maplibre-gl-js/docs/assets/earthquakes.geojson';
  const sourceId = `${id}-src`;
  const demSourceId = `${id}-dem`;
  const hillshadeId = `${id}-hillshade`;
  const circleId = `${id}-circle`;

  whenStyleReady(map, () => {
    map.setProjection({ type: 'globe' } as never);
    map.setSky({ 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 2, 0] } as never);
    if (!map.getSource(demSourceId)) {
      map.addSource(demSourceId, { type: 'raster-dem', url: demUrl } as never);
    }
    map.setTerrain({ source: demSourceId, exaggeration: opts.exaggeration ?? 1 } as never);
    if (!map.getLayer(hillshadeId)) {
      map.addLayer({
        id: hillshadeId, type: 'hillshade', source: demSourceId,
        paint: { 'hillshade-shadow-color': '#473B24' },
      } as never);
    }
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    map.addSource(sourceId, { type: 'geojson', data: data as never } as never);
    map.addLayer({
      id, type: 'heatmap', source: sourceId, maxzoom: opts.maxzoom ?? 9,
      paint: {
        'heatmap-weight': ['interpolate', ['linear'], ['get', weightField], 0, 0, 6, 1],
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1, 9, 3],
        'heatmap-color': [
          'interpolate', ['linear'], ['heatmap-density'],
          0, 'rgba(33,102,172,0)', 0.2, 'rgb(103,169,207)', 0.4, 'rgb(209,229,240)',
          0.6, 'rgb(253,219,199)', 0.8, 'rgb(239,138,98)', 1, 'rgb(178,24,43)',
        ],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 2, 9, 20],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 7, 1, 9, 0],
      },
    } as never);
    map.addLayer({
      id: circleId, type: 'circle', source: sourceId, minzoom: 7,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 3, 16, 28],
        'circle-color': ['interpolate', ['linear'], ['get', weightField], 1, 'rgb(103,169,207)', 6, 'rgb(178,24,43)'],
        'circle-stroke-color': 'white',
        'circle-stroke-width': 1,
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 8, 1],
      },
    } as never);
  });

  return {
    id,
    remove() {
      whenStyleReady(map, () => {
        for (const lid of [circleId, id, hillshadeId]) if (map.getLayer(lid)) map.removeLayer(lid);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
        if (map.getSource(demSourceId)) map.removeSource(demSourceId);
        map.setTerrain(null as never);
      });
    },
  };
}

/** 球体 3D 建筑挤出：自动探测 openfreemap 样式里的 building source-layer 并插到标注层下方 */
export function addGlobeExtrusion(
  deps: MapLibreGlobalDeps,
  opts: MapLibreGlobeExtrusionOptions = {},
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? 'wgs-globe-extrusion';
  whenStyleReady(map, () => {
    map.setProjection({ type: 'globe' } as never);
    const layers = map.getStyle()?.layers ?? [];
    const firstSymbolId = layers.find((l) => l.type === 'symbol')?.id;
    const source = opts.source ?? (layers.find((l) => (l as { 'source-layer'?: string })['source-layer'] === 'building') as { source?: string } | undefined)?.source;
    if (!source) return;
    if (map.getLayer(id)) map.removeLayer(id);
    const heightField = opts.heightField ?? 'render_height';
    const baseField = opts.baseField ?? 'render_min_height';
    map.addLayer({
      id, type: 'fill-extrusion', source,
      ...(opts.sourceLayer ? { 'source-layer': opts.sourceLayer } : {}),
      minzoom: opts.minzoom ?? 13,
      layout: { 'fill-extrusion-rounded-corner-distance': 0 },
      paint: {
        'fill-extrusion-color': opts.color ?? [
          'interpolate', ['linear'], ['get', heightField],
          0, '#e2e8f0', 100, '#94a3b8', 300, '#3b82f6',
        ],
        'fill-extrusion-height': ['get', heightField],
        'fill-extrusion-base': ['get', baseField],
        'fill-extrusion-opacity': opts.opacity ?? 0.8,
      },
    } as never, firstSymbolId);
  });
  return { id, remove() { whenStyleReady(map, () => { if (map.getLayer(id)) map.removeLayer(id); }); } };
}
