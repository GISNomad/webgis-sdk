/** Cesium 专题图补齐：热力、聚合、分级填色、网格统计、六边形聚合、等值线 */

import * as Cesium from 'cesium';
import type {
  Bounds, ChoroplethOptions, ClusterOptions, EventHandler, GeoJsonFeature,
  GeoJsonFeatureCollection, GridStatOptions, HeatmapOptions, HexbinOptions,
  IsolineGridData, IsolineOptions, LegendItem, ThematicPointInput,
} from '../../types';
import {
  classifyValues, computeGridStat, computeHexbin, computeIsolines, parseThematicPoints,
} from '../../shared/thematic-core';
import { SdkError } from '../../types/common';
import type { CesiumEngine } from './cesium-engine';

const DEFAULT_CHORO_COLORS = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'];
const DEFAULT_STAT_COLORS = ['#38bdf8', '#22c55e', '#facc15', '#f97316', '#ef4444'];
const DEFAULT_HEAT_COLORS = ['#1d4ed8', '#06b6d4', '#22c55e', '#facc15', '#ef4444'];

type ThematicHandle = ReturnType<CesiumEngine['addGeoJSON']> & { legend: LegendItem[] };

function toGeoJson(features: GeoJsonFeature[]): GeoJsonFeatureCollection {
  return { type: 'FeatureCollection', features };
}

/** 同时支持 #rgb / #rrggbb / rgb(...) / rgba(...) 色标解析 */
function parseColorStop(s: string): [number, number, number, number] {
  const text = s.trim();
  if (text.startsWith('#')) {
    const hex = text.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const n = [0, 1, 2, 3].map((i) => parseInt((hex[i] ?? 'f').repeat(2), 16));
      return [n[0], n[1], n[2], (n[3] ?? 255) / 255];
    }
    if (hex.length === 6 || hex.length === 8) {
      const n = [0, 2, 4, 6].map((i) => (i < hex.length ? parseInt(hex.slice(i, i + 2), 16) : 255));
      return [n[0], n[1], n[2], n[3] / 255];
    }
  }
  const m = text.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
  return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0, m[3] ?? 1];
}

function paletteColor(t: number, stops: readonly string[]): [number, number, number, number] {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = parseColorStop(stops[i]);
  const b = parseColorStop(stops[i + 1]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
    a[3] + (b[3] - a[3]) * f,
  ];
}

/** 基于 Canvas 瓦片的离线热力密度 Provider（无需第三方热力库） */
function createHeatmapImageryProvider(
  points: Array<{ lng: number; lat: number; weight: number }>,
  opts: HeatmapOptions,
): Cesium.ImageryProvider {
  const scheme = new Cesium.WebMercatorTilingScheme();
  const size = 256;
  const radius = Math.max(8, opts.radius ?? 26);
  const blur = Math.max(4, opts.blur ?? 16);
  const intensity = Math.max(0.1, opts.intensity ?? 1);
  const gradient = opts.gradient?.length ? [...opts.gradient] : DEFAULT_HEAT_COLORS;
  const maxWeight = Math.max(1, ...points.map((p) => p.weight));
  const canvasForTile = (x: number, y: number, level: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    const rect = scheme.tileXYToRectangle(x, y, level);
    const west = Cesium.Math.toDegrees(rect.west);
    const east = Cesium.Math.toDegrees(rect.east);
    const south = Cesium.Math.toDegrees(rect.south);
    const north = Cesium.Math.toDegrees(rect.north);
    if (east <= west || north <= south) return canvas;
    const alpha = document.createElement('canvas');
    alpha.width = size;
    alpha.height = size;
    const actx = alpha.getContext('2d');
    if (!actx) return canvas;
    for (const p of points) {
      if (p.lng < west || p.lng > east || p.lat < south || p.lat > north) continue;
      const px = ((p.lng - west) / (east - west)) * size;
      const py = ((north - p.lat) / (north - south)) * size;
      const r = radius + blur;
      const g = actx.createRadialGradient(px, py, 0, px, py, r);
      const peak = Math.max(0.05, Math.min(0.75, (0.28 + 0.42 * (p.weight / maxWeight)) * intensity));
      g.addColorStop(0, `rgba(0,0,0,${peak})`);
      g.addColorStop(0.55, `rgba(0,0,0,${peak * 0.35})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      actx.fillStyle = g;
      actx.beginPath();
      actx.arc(px, py, r, 0, Math.PI * 2);
      actx.fill();
    }
    const img = actx.getImageData(0, 0, size, size);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a <= 0.01) continue;
      const [r, g, b, oa] = paletteColor(a, gradient);
      const boost = Math.min(1, Math.pow(a, 0.85));
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
      data[i + 3] = Math.round(Math.min(1, boost * oa) * 255);
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  };
  return {
    tilingScheme: scheme,
    tileWidth: size,
    tileHeight: size,
    maximumLevel: 18,
    rectangle: scheme.rectangle,
    hasAlphaChannel: true,
    requestImage(x: number, y: number, level: number): Promise<HTMLCanvasElement> {
      return Promise.resolve(canvasForTile(x, y, level));
    },
  } as unknown as Cesium.ImageryProvider;
}

export function createCesiumThematic(engine: CesiumEngine) {
  const addGeoJSON = engine.addGeoJSON.bind(engine);
  const bus = (engine as unknown as { bus: { emit(e: string, p?: unknown): void } }).bus;

  const withLegend = (handle: ReturnType<CesiumEngine['addGeoJSON']>, legend: LegendItem[]): ThematicHandle => {
    const rec = engine.getLayer(String((handle as { id?: string }).id ?? ''));
    if (rec && typeof rec === 'object') (rec as unknown as { legend?: LegendItem[] }).legend = legend;
    return Object.assign(handle as object, { legend }) as ThematicHandle;
  };

  return {
    addHeatmap(points: unknown, opts: HeatmapOptions = {}): ThematicHandle {
      const id = String(opts.id ?? `heatmap-${Date.now()}`);
      const datum = parseThematicPoints(points as ThematicPointInput, opts.weightField);
      const weighted = datum.map((d) => ({ lng: d.lng, lat: d.lat, weight: d.value }));
      const provider = createHeatmapImageryProvider(weighted, opts);
      const rec = (engine as unknown as {
        layers: { addImageryProvider(id: string, name: string, p: Cesium.ImageryProvider, z?: number): unknown };
      }).layers.addImageryProvider(id, opts.name ?? '热力图', provider, opts.zIndex ?? 20);
      if (typeof opts.opacity === 'number') {
        const img = (rec as { imagery?: Cesium.ImageryLayer }).imagery;
        if (img) img.alpha = opts.opacity;
      }
      const legend: LegendItem[] = [{ label: opts.name ?? '热力密度', color: '#ef4444', shape: 'gradient', note: '低 → 高' }];
      bus.emit('layer:change', { action: 'add', id });
      return withLegend({
        id, remove: () => engine.removeLayer(id),
        update: () => { /* 热力瓦片参数在构造时确定 */ },
        on: (e: string, cb: EventHandler) => engine.on(e, cb),
        off: (e: string, cb: EventHandler) => engine.off(e, cb),
      }, legend);
    },

    addCluster(points: unknown, opts: ClusterOptions = {}): ThematicHandle {
      const id = String(opts.id ?? `cluster-${Date.now()}`);
      const fs: GeoJsonFeature[] = parseThematicPoints(points as ThematicPointInput).map((d, i) => ({
        type: 'Feature',
        id: `${id}-${i}`,
        properties: { name: (d as unknown as { name?: string }).name ?? `点 ${i + 1}`, color: opts.color ?? '#2563eb', pointSize: opts.radius ?? 8 },
        geometry: { type: 'Point', coordinates: [d.lng, d.lat] },
      }));
      const handle = addGeoJSON(toGeoJson(fs), {
        id, name: opts.name ?? '点聚合', visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      const ds = engine.getLayer(id) as unknown as { dataSource?: Cesium.DataSource } | undefined;
      if (ds?.dataSource) {
        const cluster = (engine.viewer.dataSources as unknown as { clustering?: Cesium.EntityCluster }).clustering;
        if (cluster) {
          cluster.enabled = true;
          cluster.pixelRange = opts.distance ?? 50;
          cluster.minimumClusterSize = opts.minDistance ?? 2;
          (cluster as unknown as Record<string, unknown>).clusterEventEnabled = true;
        }
      }
      return withLegend(handle, [{
        label: opts.name ?? '聚合点', color: opts.color ?? '#2563eb', shape: 'circle',
        note: `聚合像素半径 ${opts.distance ?? 50}`,
      }]);
    },

    addChoropleth(geojson: unknown, valueField: string, opts: ChoroplethOptions = {}): ThematicHandle {
      const obj = geojson as GeoJsonFeatureCollection | GeoJsonFeature | null;
      const features: GeoJsonFeature[] = obj?.type === 'FeatureCollection'
        ? [...(obj.features ?? [])]
        : obj?.type === 'Feature' ? [obj] : [];
      const values = features.map((f) => Number((f.properties ?? {})[valueField])).filter(Number.isFinite).sort((a, b) => a - b);
      const colors = opts.colors?.length ? [...opts.colors] : DEFAULT_CHORO_COLORS;
      const thresholds = opts.breaks?.length
        ? [...opts.breaks].sort((a, b) => a - b)
        : (() => {
            const n = Math.max(1, opts.classes ?? colors.length);
            return values.length ? Array.from({ length: n - 1 }, (_, i) =>
              values[Math.min(values.length - 1, Math.floor((values.length * (i + 1)) / n))]) : [];
          })();
      const classification = classifyValues(values, { breaks: thresholds, colors, legendTitle: opts.legendTitle });
      const styled = features.map((f) => {
        const v = Number((f.properties ?? {})[valueField]);
        const level = Number.isFinite(v) ? classification.indexOf(v) : -1;
        const color = level < 0 ? opts.noDataColor ?? '#e5e7eb' : colors[Math.min(level, colors.length - 1)];
        return {
          ...f,
          properties: {
            ...(f.properties ?? {}),
            color,
            fill: color,
            stroke: opts.outlineColor ?? '#334155',
            'fill-opacity': opts.fillOpacity ?? 0.75,
          },
        };
      });
      const handle = addGeoJSON(toGeoJson(styled), {
        id: opts.id, name: opts.name ?? `分级填色·${valueField}`,
        visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      opts.onSuccess?.({ id: String((handle as { id?: string }).id ?? ''), legend: classification.legend });
      return withLegend(handle, classification.legend);
    },

    addGridStat(bounds: Bounds, cellSize: number, data: ThematicPointInput, opts: GridStatOptions = {}): ThematicHandle {
      const id = String(opts.id ?? `gridstat-${Date.now()}`);
      const result = computeGridStat(bounds, cellSize, parseThematicPoints(data), opts);
      const colors = opts.colors?.length ? [...opts.colors] : DEFAULT_STAT_COLORS;
      const features: GeoJsonFeature[] = result.cells
        .filter((c) => c.count > 0)
        .map((c, i) => ({
          type: 'Feature', id: `${id}-${i}`,
          properties: {
            value: c.value, count: c.count, level: c.level,
            fill: c.level < 0 ? '#94a3b8' : colors[Math.min(c.level, colors.length - 1)],
            stroke: opts.outlineColor ?? '#0f172a', 'stroke-width': 1.5,
            'fill-opacity': opts.fillOpacity ?? 0.85,
          },
          geometry: { type: 'Polygon', coordinates: [c.polygon] },
        }));
      const handle = addGeoJSON(toGeoJson(features), {
        id, name: opts.name ?? '网格统计', visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      opts.onSuccess?.({ id, legend: result.classification.legend, count: features.length, total: result.total });
      return withLegend(handle, result.classification.legend);
    },

    addHexbin(data: ThematicPointInput, opts: HexbinOptions = {}): ThematicHandle {
      const id = String(opts.id ?? `hexbin-${Date.now()}`);
      const result = computeHexbin(parseThematicPoints(data), opts);
      const colors = opts.colors?.length ? [...opts.colors] : DEFAULT_STAT_COLORS;
      const features: GeoJsonFeature[] = result.cells
        .filter((c) => c.count > 0)
        .map((c, i) => ({
          type: 'Feature', id: `${id}-${i}`,
          properties: {
            value: c.value, count: c.count, level: c.level,
            fill: c.level < 0 ? '#94a3b8' : colors[Math.min(c.level, colors.length - 1)],
            stroke: opts.outlineColor ?? '#0f172a', 'stroke-width': 1.5,
            'fill-opacity': opts.fillOpacity ?? 0.85,
          },
          geometry: { type: 'Polygon', coordinates: [c.polygon] },
        }));
      const handle = addGeoJSON(toGeoJson(features), {
        id, name: opts.name ?? '六边形聚合', visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      opts.onSuccess?.({ id, legend: result.classification.legend, count: features.length, total: result.total });
      return withLegend(handle, result.classification.legend);
    },

    addIsoline(gridData: IsolineGridData, opts: IsolineOptions = {}): ThematicHandle {
      const id = String(opts.id ?? `isoline-${Date.now()}`);
      const result = computeIsolines(gridData, opts);
      const features: GeoJsonFeature[] = [];
      result.bands.forEach((band, bi) => {
        band.polygons.forEach((poly, pi) => features.push({
          type: 'Feature', id: `${id}-band-${bi}-${pi}`,
          properties: { fill: band.color, stroke: band.color, 'fill-opacity': 0.35, level: band.level },
          geometry: { type: 'Polygon', coordinates: [poly] },
        }));
      });
      result.lines.forEach((line, li) => features.push({
        type: 'Feature', id: `${id}-line-${li}`,
        properties: { color: opts.lineColor ?? '#1e3a8a', stroke: opts.lineColor ?? '#1e3a8a', 'stroke-width': opts.lineWidth ?? 2, level: line.level },
        geometry: { type: 'LineString', coordinates: line.coordinates },
      }));
      if (opts.showLabels !== false) {
        result.labels.forEach((l, li) => features.push({
          type: 'Feature', id: `${id}-label-${li}`,
          properties: { name: String(l.level), color: opts.lineColor ?? '#1e3a8a', pointSize: 1 },
          geometry: { type: 'Point', coordinates: l.coordinate },
        }));
      }
      if (!features.length) throw new SdkError('INVALID_CONFIG', '等值线输入栅格没有有效数据');
      const handle = addGeoJSON(toGeoJson(features), {
        id, name: opts.name ?? '等值线', visible: opts.visible, opacity: opts.opacity, zIndex: opts.zIndex,
      });
      opts.onSuccess?.({ id, legend: result.legend, count: features.length, total: result.lines.length });
      return withLegend(handle, result.legend);
    },
  };
}
