/**
 * Leaflet 专题图：热力、聚合、分级填色、网格统计、六边形聚合与等值线。
 * 纯计算复用 shared/thematic-core，渲染使用 Leaflet 独立 pane。
 */

import * as L from 'leaflet';
import type { Bounds, GeoJsonFeatureCollection, LegendItem } from '../../types';
import type { ChoroplethOptions, HeatmapOptions, ClusterOptions } from '../../types/analysis';
import type {
  GridStatOptions, HexbinOptions, IsolineGridData, IsolineOptions, ThematicBaseOptions,
} from '../../types/thematic';
import {
  classifyValues, computeGridStat, computeHexbin, computeIsolines, parseThematicPoints,
} from '../../shared/thematic-core';
import { toLatLng } from './leaflet-utils';
import type { LeafletLayerRecord } from './leaflet-layers';

export interface LeafletThematicHost {
  readonly map: L.Map;
  addLayer(def: import('../../types').LayerDef): LeafletLayerRecord;
  removeLayer(id: string): boolean;
  getLayer(id: string): LeafletLayerRecord | undefined;
}

let thSeq = 0;

function ensurePane(map: L.Map, name: string, zIndex = 260): string {
  if (!map.getPane(name)) {
    const el = map.createPane(name);
    el.style.zIndex = String(zIndex);
    el.style.pointerEvents = 'none';
  }
  return name;
}

function defaultColors(opts: ThematicBaseOptions): string[] {
  return opts.colors?.length ? [...opts.colors]
    : ['#fee5d9', '#fcae91', '#fb6a4a', '#de2d26', '#a50f15'];
}

/** 热力图：按瓦片绘制高斯核径向渐变 */
export function addLeafletHeatmap(host: LeafletThematicHost, points: unknown, opts: HeatmapOptions = {}): LeafletLayerRecord {
  const data = parseThematicPoints(points as never, (opts as { valueField?: import('../../types').ThematicValueAccessor }).valueField);
  const id = opts.id ?? `heatmap-${++thSeq}`;
  const radius = Math.max(4, Number(opts.radius ?? 22));
  const blur = Math.max(1, Number(opts.blur ?? 0.85));
  const maxVal = Math.max(1, ...data.map((d) => Math.abs(d.value)));
  const pane = ensurePane(host.map, 'wgs-heatmap-pane', 250);
  const layer = new (class extends L.GridLayer {
    createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
      const tile = document.createElement('canvas');
      const size = 256;
      tile.width = size; tile.height = size;
      tile.style.width = `${size}px`; tile.style.height = `${size}px`;
      const ctx = tile.getContext('2d');
      if (ctx) {
        const origin = L.point(coords.x * size, coords.y * size);
        for (const d of data) {
          const p = host.map.project(toLatLng([d.lng, d.lat]), coords.z).subtract(origin);
          const r = radius * (blur + 0.15);
          if (p.x < -r || p.y < -r || p.x > size + r || p.y > size + r) continue;
          const intensity = Math.max(0.05, Math.min(1, Math.abs(d.value) / maxVal));
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          grad.addColorStop(0, `rgba(239, 68, 68, ${0.65 * intensity})`);
          grad.addColorStop(0.5, `rgba(249, 115, 22, ${0.3 * intensity})`);
          grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Leaflet 的 .leaflet-tile 默认 visibility:hidden，同步调用 done 会在 _tiles[key] 入库前触发
      // _tileReady 而提前返回，导致 leaflet-tile-loaded 永不添加、画布永久隐藏；需下一帧再回调
      requestAnimationFrame(() => done(undefined, tile));
      return tile;
    }
  })();
  (layer as unknown as { options: L.GridLayerOptions }).options.pane = pane;
  layer.setOpacity(Math.max(0, Math.min(1, opts.opacity ?? 0.85)));
  const rec = host.addLayer({
    id, name: opts.name ?? '热力图', type: 'heatmap', visible: opts.visible !== false,
    opacity: opts.opacity ?? 0.85, zIndex: opts.zIndex ?? 25,
    legend: [{ label: '低', color: '#facc15', shape: 'circle' }, { label: '高', color: '#ef4444', shape: 'circle' }],
  });
  rec.layer = layer;
  rec.features = [];
  host.map.addLayer(layer);
  return rec;
}

/** 点聚合：按像素距离分桶，缩放结束重算 */
export function addLeafletCluster(host: LeafletThematicHost, points: unknown, opts: ClusterOptions = {}): LeafletLayerRecord {
  const data = parseThematicPoints(points as never, (opts as { valueField?: import('../../types').ThematicValueAccessor }).valueField);
  const id = opts.id ?? `cluster-${++thSeq}`;
  const pane = ensurePane(host.map, 'wgs-cluster-pane', 270);
  const pixelRadius = Math.max(10, Number(opts.radius ?? 45));
  const color = String(opts.color ?? '#2563eb');
  const group = L.layerGroup().addTo(host.map);
  const rebuild = (): void => {
    group.clearLayers();
    const buckets = new Map<string, { x: number; y: number; items: typeof data }>();
    for (const d of data) {
      const p = host.map.latLngToContainerPoint(toLatLng([d.lng, d.lat]));
      const key = `${Math.floor(p.x / pixelRadius)}:${Math.floor(p.y / pixelRadius)}`;
      const b = buckets.get(key);
      if (b) b.items.push(d);
      else buckets.set(key, { x: p.x, y: p.y, items: [d] });
    }
    for (const b of buckets.values()) {
      const ll = host.map.containerPointToLatLng([b.x, b.y]);
      const sum = b.items.reduce((s, it) => s + (Number(it.value) || 0), 0);
      const marker = L.circleMarker(ll, {
        pane, radius: Math.min(32, 8 + Math.sqrt(b.items.length) * 4),
        color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 0.85,
      });
      marker.bindTooltip(b.items.length > 1 ? `${b.items.length} 点 · ${sum}` : String(b.items[0].value ?? ''), {
        permanent: b.items.length > 1, direction: 'center', className: 'wgs-cluster-label',
      });
      marker.addTo(group);
    }
  };
  const onZoom = (): void => rebuild();
  host.map.on('zoomend', onZoom);
  rebuild();
  const rec = host.addLayer({
    id, name: opts.name ?? '点聚合', type: 'cluster', visible: opts.visible !== false,
    zIndex: opts.zIndex ?? 27,
  });
  rec.layer = group;
  rec.features = [];
  (rec as unknown as { _dispose?: () => void })._dispose = () => host.map.off('zoomend', onZoom);
  return rec;
}

/** 分级填色专题图 */
export function addLeafletChoropleth(
  host: LeafletThematicHost,
  geojson: unknown,
  valueField: string,
  opts: ChoroplethOptions = {},
): LeafletLayerRecord {
  const fc = (typeof geojson === 'string' ? JSON.parse(geojson) : geojson) as GeoJsonFeatureCollection;
  const values = (fc.features ?? [])
    .map((f) => Number(f.properties?.[valueField]))
    .filter((v) => Number.isFinite(v));
  const colors = defaultColors(opts);
  const cls = classifyValues(values, { ...opts, colors });
  const legend: LegendItem[] = cls.breaks.map((b, i) => ({
    label: b.label, color: colors[i % colors.length], shape: 'fill',
  }));
  const rec = host.addLayer({
    id: opts.id ?? `choropleth-${++thSeq}`, name: opts.name ?? '分级填色',
    type: 'choropleth', data: fc, legend,
    style: (f) => {
      const v = Number(f.properties?.[valueField]);
      const idx = cls.indexOf(v);
      const color = colors[Math.max(0, idx) % colors.length];
      return { fill: { color, opacity: opts.opacity ?? 0.7 }, stroke: { color: '#ffffff', width: 1 } };
    },
    ...(opts.visible !== undefined ? { visible: opts.visible } : {}),
    ...(opts.zIndex !== undefined ? { zIndex: opts.zIndex } : {}),
  });
  return rec;
}

/** 网格统计 */
export function addLeafletGridStat(
  host: LeafletThematicHost,
  bounds: Bounds,
  cellSize: number,
  data: unknown,
  opts: GridStatOptions = {},
): LeafletLayerRecord {
  const points = parseThematicPoints(data as never, opts.valueField);
  const { cells, classification } = computeGridStat(bounds, cellSize, points, opts);
  const colors = opts.colors?.length ? opts.colors : ['#dbeafe', '#93c5fd', '#3b82f6', '#1d4ed8'];
  const pane = ensurePane(host.map, 'wgs-gridstat-pane', 265);
  const group = L.layerGroup().addTo(host.map);
  for (const c of cells) {
    const idx = Math.max(0, classification.indexOf(c.value));
    L.polygon(c.polygon.map(([lng, lat]) => [lat, lng] as L.LatLngExpression), {
      pane, stroke: true, color: '#ffffff', weight: 0.6,
      fillColor: colors[idx % colors.length], fillOpacity: opts.opacity ?? 0.72,
    }).bindTooltip(`${c.count} 点 / ${c.value}`).addTo(group);
  }
  const legend: LegendItem[] = classification.breaks.map((b, i) => ({
    label: b.label, color: colors[i % colors.length], shape: 'fill',
  }));
  const rec = host.addLayer({
    id: opts.id ?? `gridstat-${++thSeq}`, name: opts.name ?? '网格统计',
    type: 'gridstat', visible: opts.visible !== false, legend,
    zIndex: opts.zIndex ?? 26,
  });
  rec.layer = group;
  rec.features = [];
  return rec;
}

/** 六边形聚合 */
export function addLeafletHexbin(
  host: LeafletThematicHost,
  points: unknown,
  opts: HexbinOptions = {},
): LeafletLayerRecord {
  const data = parseThematicPoints(points as never, opts.valueField);
  const { cells, classification } = computeHexbin(data, opts);
  const colors = opts.colors?.length ? opts.colors : ['#dcfce7', '#86efac', '#22c55e', '#15803d'];
  const pane = ensurePane(host.map, 'wgs-hexbin-pane', 266);
  const group = L.layerGroup().addTo(host.map);
  for (const c of cells) {
    const idx = Math.max(0, classification.indexOf(c.value));
    L.polygon(c.polygon.map(([lng, lat]) => [lat, lng] as L.LatLngExpression), {
      pane, color: '#ffffff', weight: 0.7,
      fillColor: colors[idx % colors.length], fillOpacity: opts.opacity ?? 0.75,
    }).bindTooltip(`${c.count} 点 / ${c.value}`).addTo(group);
  }
  const legend: LegendItem[] = classification.breaks.map((b, i) => ({
    label: b.label, color: colors[i % colors.length], shape: 'fill',
  }));
  const rec = host.addLayer({
    id: opts.id ?? `hexbin-${++thSeq}`, name: opts.name ?? '六边形聚合',
    type: 'hexbin', visible: opts.visible !== false, legend, zIndex: opts.zIndex ?? 26,
  });
  rec.layer = group;
  rec.features = [];
  return rec;
}

/** 等值线 */
export function addLeafletIsoline(
  host: LeafletThematicHost,
  gridData: IsolineGridData,
  opts: IsolineOptions = {},
): LeafletLayerRecord {
  const result = computeIsolines(gridData, opts);
  const pane = ensurePane(host.map, 'wgs-isoline-pane', 267);
  const group = L.layerGroup().addTo(host.map);
  for (const line of result.lines) {
    if (line.coordinates.length < 2) continue;
    L.polyline(line.coordinates.map(([lng, lat]) => [lat, lng] as L.LatLngExpression), {
      pane, color: String(opts.lineColor ?? '#1e3a8a'), weight: Number(opts.lineWidth ?? 1.5),
      opacity: Number(opts.opacity ?? 0.8),
    }).bindTooltip(String(line.level)).addTo(group);
  }
  const rec = host.addLayer({
    id: opts.id ?? `isoline-${++thSeq}`, name: opts.name ?? '等值线',
    type: 'isoline', visible: opts.visible !== false, zIndex: opts.zIndex ?? 27,
  });
  rec.layer = group;
  rec.features = [];
  return rec;
}
