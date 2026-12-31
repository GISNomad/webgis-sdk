/**
 * 室内 3D 与 HTML 聚类进阶：楼层平面挤出、带自定义属性的 HTML 环形图聚类、人口密度热力。
 *
 * 对齐 MapLibre 官方案例：
 * - extrude-polygons-for-3d-indoor-mapping
 * - display-html-clusters-with-custom-properties
 * - visualize-population-density
 */

import * as maplibregl from 'maplibre-gl';
import type { GeoJsonFeatureCollection } from '../../types';
import type { MapLibreLayerManager } from './maplibre-layers';
import { nextId, whenStyleReady } from './maplibre-utils';

export interface MapLibreIndoorClusterDeps {
  map: maplibregl.Map;
  layers?: MapLibreLayerManager;
}

export interface MapLibreIndoorExtrusionOptions {
  id?: string;
  name?: string;
  data: GeoJsonFeatureCollection | string;
  floor?: number;
  floorField?: string;
  colorField?: string;
  heightField?: string;
  baseField?: string;
  opacity?: number;
  zIndex?: number;
}

export interface MapLibreHtmlClustersOptions {
  id?: string;
  name?: string;
  data: GeoJsonFeatureCollection | string;
  clusterRadius?: number;
  /** 分级阈值与颜色，默认 5 级震级色带 */
  bins?: Array<{ max?: number; color: string }>;
  valueField?: string;
  onClusterClick?: (props: Record<string, unknown>) => void;
}

export interface MapLibreDensityOptions {
  id?: string;
  name?: string;
  features: GeoJsonFeatureCollection;
  valueField?: string;
  /** 热力半径像素值或 zoom 插值表达式 */
  radius?: number | unknown[];
  zIndex?: number;
}

/** 室内 3D 楼层挤出：fill-extrusion-color / height / base_height + 楼层过滤 */
export function addIndoorExtrusion(
  deps: MapLibreIndoorClusterDeps,
  opts: MapLibreIndoorExtrusionOptions,
): { id: string; setFloor(floor?: number): void; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-indoor');
  const sourceId = `${id}-src`;
  const floorField = opts.floorField ?? 'level';
  const colorField = opts.colorField ?? 'color';
  const heightField = opts.heightField ?? 'height';
  const baseField = opts.baseField ?? 'base_height';
  const filter = opts.floor !== undefined ? ['==', ['get', floorField], opts.floor] : undefined;
  const srcSpec = { type: 'geojson', data: opts.data as never };
  const lyrSpec = {
    id, type: 'fill-extrusion', source: sourceId,
    ...(filter ? { filter } : {}),
    paint: {
      'fill-extrusion-color': ['get', colorField],
      'fill-extrusion-height': ['get', heightField],
      'fill-extrusion-base': ['get', baseField],
      'fill-extrusion-opacity': opts.opacity ?? 0.5,
    },
  };
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? '室内 3D 楼层', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [lyrSpec] },
    );
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });
  return {
    id,
    setFloor(floor) {
      whenStyleReady(map, () => map.setFilter(id, floor !== undefined ? ['==', ['get', floorField], floor] as never : null as never));
    },
    remove() {
      whenStyleReady(map, () => {
        if (map.getLayer(id)) map.removeLayer(id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

/** 生成 SVG 环形图 DOM，按自定义 clusterProperties 分段着色 */
function createDonutChart(
  props: Record<string, unknown>,
  counts: number[],
  colors: string[],
  onClick?: (props: Record<string, unknown>) => void,
): HTMLElement {
  const offsets: number[] = [];
  const total = counts.reduce((sum, n) => { offsets.push(sum); return sum + n; }, 0) || 1;
  const r = total >= 1000 ? 50 : total >= 100 ? 32 : total >= 10 ? 24 : 18;
  const r0 = Math.round(r * 0.6);
  const w = r * 2;
  const fontSize = total >= 1000 ? 22 : total >= 100 ? 20 : total >= 10 ? 18 : 16;
  let html = `<svg width="${w}" height="${w}" viewBox="0 0 ${w} ${w}" text-anchor="middle" style="font:${fontSize}px sans-serif;display:block">`;
  for (let i = 0; i < counts.length; i++) {
    const start = offsets[i] / total;
    const end = Math.min(1, (offsets[i] + counts[i]) / total);
    if (end - start <= 0) continue;
    const a0 = 2 * Math.PI * (start - 0.25);
    const a1 = 2 * Math.PI * (end - 0.25 - (end - start >= 1 ? 0.00001 : 0));
    const x0 = Math.cos(a0), y0 = Math.sin(a0), x1 = Math.cos(a1), y1 = Math.sin(a1);
    const largeArc = end - start > 0.5 ? 1 : 0;
    html += `<path d="M ${r + r0 * x0} ${r + r0 * y0} L ${r + r * x0} ${r + r * y0} A ${r} ${r} 0 ${largeArc} 1 ${r + r * x1} ${r + r * y1} L ${r + r0 * x1} ${r + r0 * y1} A ${r0} ${r0} 0 ${largeArc} 0 ${r + r0 * x0} ${r + r0 * y0} Z" fill="${colors[i]}" />`;
  }
  html += `<circle cx="${r}" cy="${r}" r="${r0}" fill="white" /><text dominant-baseline="central" transform="translate(${r},${r})">${total.toLocaleString()}</text></svg>`;
  const el = document.createElement('div');
  el.innerHTML = html;
  const svg = el.firstChild as HTMLElement;
  svg.style.cursor = 'pointer';
  svg.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick?.(props);
  });
  return svg;
}

/** HTML 聚类：clusterProperties 分段统计 + 缓存 Marker 随视角更新，官方案例 display-html-clusters-with-custom-properties */
export function addHtmlClusters(
  deps: MapLibreIndoorClusterDeps,
  opts: MapLibreHtmlClustersOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-html-cluster');
  const sourceId = `${id}-src`;
  const field = opts.valueField ?? 'mag';
  const bins = opts.bins ?? [
    { max: 2, color: '#fed976' }, { max: 3, color: '#feb24c' },
    { max: 4, color: '#fd8d3c' }, { max: 5, color: '#fc4e2a' }, { color: '#e31a1c' },
  ];
  const colors = bins.map((b) => b.color);
  const binExprs = bins.map((b, i) =>
    b.max !== undefined
      ? ['+', ['case', ['all', ['>=', ['get', field], i], ['<', ['get', field], b.max]], 1, 0]]
      : ['+', ['case', ['>=', ['get', field], bins.length - 1], 1, 0]],
  );
  const clusterProperties: Record<string, unknown> = {};
  bins.forEach((_, i) => { clusterProperties[`bin${i}`] = binExprs[i]; });

  const srcSpec = {
    type: 'geojson', data: opts.data as never,
    cluster: true, clusterRadius: opts.clusterRadius ?? 80, clusterProperties,
  };
  const pointSpec = {
    id: `${id}-points`, type: 'circle', source: sourceId,
    filter: ['!=', 'cluster', true],
    paint: { 'circle-radius': 6, 'circle-color': colors[0], 'circle-opacity': 0.7 },
  };
  const markers = new Map<string | number, maplibregl.Marker>();
  let onScreen = new Map<string | number, maplibregl.Marker>();
  let disposed = false;

  /** HTML Marker 不受 MapLibre 图层 visibility/paint 控制，需按图层记录显式同步显隐与透明度 */
  const syncMarkerAppearance = () => {
    const rec = deps.layers?.get(id);
    const visible = rec?.visible !== false;
    const opacity = rec?.opacity ?? 1;
    for (const marker of onScreen.values()) {
      const el = marker.getElement();
      el.style.display = visible ? '' : 'none';
      el.style.opacity = String(opacity);
      el.style.pointerEvents = visible ? 'auto' : 'none';
    }
  };
  const unsubscribe = deps.layers?.onLayerChange((e) => {
    if (!e.id || e.id === id) syncMarkerAppearance();
  });

  const updateMarkers = () => {
    if (disposed) return;
    const features = map.querySourceFeatures(sourceId);
    const next = new Map<string | number, maplibregl.Marker>();
    for (const f of features) {
      const props = f.properties ?? {};
      if (!props.cluster) continue;
      const cid = props.cluster_id as string | number;
      let marker = markers.get(cid);
      if (!marker) {
        const counts = bins.map((_, i) => Number(props[`bin${i}`] ?? 0));
        const el = createDonutChart(props, counts, colors, opts.onClusterClick);
        marker = new maplibregl.Marker({ element: el }).setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]);
        markers.set(cid, marker);
      }
      next.set(cid, marker);
      if (!onScreen.has(cid)) marker.addTo(map);
    }
    for (const [cid, marker] of onScreen) if (!next.has(cid)) marker.remove();
    onScreen = next;
    syncMarkerAppearance();
  };

  const onData = (e: maplibregl.MapSourceDataEvent | maplibregl.MapStyleDataEvent) => {
    if ('sourceId' in e && e.sourceId !== sourceId) return;
    updateMarkers();
  };
  const onIdle = () => updateMarkers();
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? 'HTML 聚类', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [pointSpec] },
    );
    map.on('move', updateMarkers);
    map.on('moveend', updateMarkers);
    map.on('idle', onIdle);
    map.on('data', onData);
    map.on('sourcedata', onData);
    updateMarkers();
  });

  return {
    id,
    remove() {
      disposed = true;
      unsubscribe?.();
      map.off('data', onData);
      map.off('sourcedata', onData);
      map.off('idle', onIdle);
      map.off('move', updateMarkers);
      map.off('moveend', updateMarkers);
      for (const m of onScreen.values()) m.remove();
      onScreen.clear();
      markers.clear();
      whenStyleReady(map, () => {
        if (map.getLayer(pointSpec.id)) map.removeLayer(pointSpec.id);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}

/** 人口密度热力图：按 valueField 加权的热力 + 高值圆点，官方案例 visualize-population-density */
export function addPopulationDensity(
  deps: MapLibreIndoorClusterDeps,
  opts: MapLibreDensityOptions,
): { id: string; remove(): void } {
  const map = deps.map;
  const id = opts.id ?? nextId('wgs-density');
  const sourceId = `${id}-src`;
  const circleId = `${id}-circle`;
  const value = opts.valueField ?? 'pop';
  const srcSpec = { type: 'geojson', data: opts.features as never };
  const heatSpec = {
    id, type: 'heatmap', source: sourceId,
    paint: {
      // 低权重也保留可见亮度，避免少量城市点在国家级缩放下几乎不可见
      'heatmap-weight': ['interpolate', ['linear'], ['get', value], 0, 0.15, 100, 1],
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1.6, 9, 3],
      'heatmap-color': [
        'interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(0,0,255,0)', 0.2, 'rgb(0,0,255)', 0.4, 'rgb(0,255,255)',
        0.6, 'rgb(0,255,0)', 0.8, 'rgb(255,255,0)', 1, 'rgb(255,0,0)',
      ],
      'heatmap-radius': opts.radius ?? ['interpolate', ['linear'], ['zoom'], 3, 38, 9, 64],
      'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.95, 7, 0.9, 10, 0.15],
    },
  };
  const circleSpec = {
    id: circleId, type: 'circle', source: sourceId,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['get', value], 0, 5, 100, 14],
      'circle-color': ['interpolate', ['linear'], ['get', value], 0, '#3b82f6', 50, '#eab308', 100, '#ef4444'],
      'circle-stroke-color': '#fff', 'circle-stroke-width': 1,
      'circle-opacity': 0.9,
    },
  };
  whenStyleReady(map, () => {
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    deps.layers?.register(
      { id, name: opts.name ?? '人口密度', type: 'geojson' },
      { sources: [[sourceId, srcSpec]], layers: [heatSpec, circleSpec], features: opts.features },
    );
    if (opts.zIndex !== undefined) deps.layers?.setZIndex(id, opts.zIndex);
  });
  return {
    id,
    remove() {
      whenStyleReady(map, () => {
        for (const lid of [circleId, id]) if (map.getLayer(lid)) map.removeLayer(lid);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      });
    },
  };
}
