/**
 * MapLibre 专题图：原生 heatmap / GeoJSON cluster / 数据驱动分级填色 / 网格 / 六边形 / 等值线。
 * 热力、聚合与分级着色全部由 GPU 与 Style Spec 表达式完成，无需逐帧重绘。
 */

import type {
  Bounds, GeoJsonFeature, GeoJsonFeatureCollection, GridStatOptions, HexbinOptions,
  IsolineGridData, IsolineOptions, LegendItem, ThematicPointInput, ThematicValueAccessor,
} from '../../types';
import type { ChoroplethOptions, ClusterOptions, HeatmapOptions } from '../../types/analysis';
import {
  classifyValues, computeGridStat, computeHexbin, computeIsolines, parseThematicPoints,
} from '../../shared/thematic-core';
import { buildGeoJsonSpec, styleToPaint } from './maplibre-layers';
import type { MapLibreLayerManager, MapLibreLayerRecord } from './maplibre-layers';
import { nextId, normalizeFeatureCollection, stepExpression } from './maplibre-utils';

const PALETTE = ['#dbeafe', '#93c5fd', '#60a5fa', '#3b82f6', '#1d4ed8', '#1e3a8a'];

function collectorColors(opts: { colors?: readonly string[] }, fallback: readonly string[]): string[] {
  return opts.colors?.length ? [...opts.colors] : [...fallback];
}

function featuresOfPoints(points: unknown, valueField?: ThematicValueAccessor): GeoJsonFeature[] {
  return parseThematicPoints(points as ThematicPointInput, valueField).map((p, i) => ({
    type: 'Feature',
    id: `pt-${i}`,
    geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    properties: { weight: p.value },
  }));
}

function gradientExpression(gradient: readonly string[] | undefined): unknown[] {
  const colors = gradient?.length ? gradient : ['#38bdf8', '#22c55e', '#f59e0b', '#ef4444'];
  const expr: unknown[] = ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)'];
  colors.forEach((c, i) => expr.push(0.15 + (0.85 * (i + 1)) / colors.length, c));
  return expr;
}

function classificationLegend(classification: ReturnType<typeof classifyValues>, colors: readonly string[]): LegendItem[] {
  return classification.breaks.map((b, i) => ({
    label: b.label, color: colors[i % colors.length], shape: 'fill', range: [b.min, b.max],
  }));
}

/** 原生 GPU heatmap layer */
export function addMapLibreHeatmap(
  layers: MapLibreLayerManager,
  points: unknown,
  opts: HeatmapOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('heatmap');
  const fc: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: featuresOfPoints(points, opts.weightField),
  };
  const spec = buildGeoJsonSpec(id, fc, {
    heatmap: true,
    minZoom: opts.minZoom,
    maxZoom: opts.maxZoom,
    style: {
      type: 'heatmap',
      heatmapRadius: opts.radius ?? 24,
      heatmapIntensity: opts.intensity ?? 1.3,
      heatmapWeight: ['get', 'weight'],
      heatmapColor: gradientExpression(opts.gradient),
    } as never,
  });
  return layers.register(
    {
      id, name: opts.name ?? '热力图', type: 'heatmap', opacity: opts.opacity,
      visible: opts.visible, zIndex: opts.zIndex,
    },
    spec,
  );
}

/** 原生 GeoJSON cluster 聚合：GPU 聚合圆与数量标注 */
export function addMapLibreCluster(
  layers: MapLibreLayerManager,
  points: unknown,
  opts: ClusterOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('cluster');
  const fc: GeoJsonFeatureCollection = {
    type: 'FeatureCollection',
    features: featuresOfPoints(points),
  };
  const sourceId = `wgs-s-${id}`;
  const radius = opts.radius ?? opts.distance ?? 45;
  const color = opts.color ?? '#2563eb';
  const textColor = opts.textColor ?? '#ffffff';
  const override = opts.style ? styleToPaint(opts.style) : {};
  return layers.register(
    {
      id, name: opts.name ?? '点聚合', type: 'cluster', opacity: opts.opacity,
      visible: opts.visible, zIndex: opts.zIndex,
    },
    {
      sources: [[sourceId, {
        type: 'geojson',
        data: fc as never,
        cluster: true,
        clusterMaxZoom: opts.maxZoom ?? 14,
        clusterRadius: radius,
      }]],
      layers: [
        {
          id: `wgs-l-${id}-clusters`, type: 'circle', source: sourceId, filter: ['has', 'point_count'],
          paint: {
            'circle-color': ['step', ['get', 'point_count'], color, 10, '#0ea5e9', 30, '#f59e0b', 60, '#ef4444'],
            'circle-radius': ['step', ['get', 'point_count'], 16, 10, 22, 30, 28],
            'circle-opacity': 0.88, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
            ...Object.fromEntries(Object.entries(override).filter(([k]) => k.startsWith('circle-'))),
          },
        },
        {
          id: `wgs-l-${id}-count`, type: 'symbol', source: sourceId, filter: ['has', 'point_count'],
          layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12 },
          paint: { 'text-color': textColor },
        },
        {
          id: `wgs-l-${id}-unclustered`, type: 'circle', source: sourceId, filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-color': color, 'circle-radius': 6,
            'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
          },
        },
      ],
    },
  );
}

/** 分级填色：数据驱动 step 表达式，样式下沉到 GPU */
export function addMapLibreChoropleth(
  layers: MapLibreLayerManager,
  geojson: unknown,
  valueField: string,
  opts: ChoroplethOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('choropleth');
  const fc = normalizeFeatureCollection(geojson);
  const values = fc.features.map((f) => Number(f.properties?.[valueField])).filter(Number.isFinite);
  const colors = collectorColors(opts, PALETTE);
  const cls = classifyValues(values, { ...opts, colors });
  const step = stepExpression(valueField, cls.thresholds, colors);
  const fillColor = opts.noDataColor
    ? ['case', ['has', valueField], step, opts.noDataColor]
    : step;
  const spec = buildGeoJsonSpec(id, fc, {
    style: {
      type: 'fill',
      fillColor,
      fillOpacity: opts.fillOpacity ?? opts.opacity ?? 0.72,
      lineColor: opts.outlineColor ?? '#ffffff',
      lineWidth: 1,
    } as never,
  });
  const legend = classificationLegend(cls, colors);
  opts.onSuccess?.({ id, legend });
  return layers.register(
    {
      id, name: opts.name ?? '分级填色', type: 'choropleth',
      opacity: opts.opacity, visible: opts.visible, zIndex: opts.zIndex, legend,
    },
    spec,
  );
}

/** 网格统计：共享分类核心 + 数据驱动颜色属性 */
export function addMapLibreGridStat(
  layers: MapLibreLayerManager,
  bounds: Bounds,
  cellSize: number,
  data: unknown,
  opts: GridStatOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('grid');
  const points = parseThematicPoints(data as ThematicPointInput, opts.valueField);
  const { cells, classification, total } = computeGridStat(bounds, cellSize, points, opts);
  const colors = collectorColors(opts, PALETTE);
  const features: GeoJsonFeature[] = cells.map((c, i) => {
    const idx = Math.max(0, classification.indexOf(c.value));
    return {
      type: 'Feature', id: `cell-${i}`,
      geometry: { type: 'Polygon', coordinates: [[...c.polygon, c.polygon[0]]] },
      properties: { count: c.count, value: c.value, level: c.level, color: colors[idx % colors.length] },
    };
  });
  const legend = classificationLegend(classification, colors);
  const spec = buildGeoJsonSpec(id, { type: 'FeatureCollection', features }, {
    style: {
      type: 'fill',
      fillColor: ['get', 'color'],
      fillOpacity: opts.fillOpacity ?? opts.opacity ?? 0.7,
      lineColor: opts.outlineColor ?? '#ffffff',
      lineWidth: 0.8,
    } as never,
  });
  opts.onSuccess?.({ id, legend, count: cells.length, total });
  return layers.register(
    {
      id, name: opts.name ?? '网格统计', type: 'gridstat',
      opacity: opts.opacity, visible: opts.visible, zIndex: opts.zIndex, legend,
    },
    spec,
  );
}

/** 六边形聚合：共享分类核心 + 数据驱动颜色属性 */
export function addMapLibreHexbin(
  layers: MapLibreLayerManager,
  points: unknown,
  opts: HexbinOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('hexbin');
  const data = parseThematicPoints(points as ThematicPointInput, opts.valueField);
  const { cells, classification, total } = computeHexbin(data, opts);
  const colors = collectorColors(opts, ['#dcfce7', '#86efac', '#22c55e', '#15803d']);
  const features: GeoJsonFeature[] = cells.map((c, i) => {
    const idx = Math.max(0, classification.indexOf(c.value));
    return {
      type: 'Feature', id: `hex-${i}`,
      geometry: { type: 'Polygon', coordinates: [[...c.polygon, c.polygon[0]]] },
      properties: { count: c.count, value: c.value, level: c.level, color: colors[idx % colors.length] },
    };
  });
  const legend = classificationLegend(classification, colors);
  const spec = buildGeoJsonSpec(id, { type: 'FeatureCollection', features }, {
    style: {
      type: 'fill',
      fillColor: ['get', 'color'],
      fillOpacity: opts.fillOpacity ?? opts.opacity ?? 0.75,
      lineColor: opts.outlineColor ?? '#ffffff',
      lineWidth: 0.8,
    } as never,
  });
  opts.onSuccess?.({ id, legend, count: cells.length, total });
  return layers.register(
    {
      id, name: opts.name ?? '六边形聚合', type: 'hexbin',
      opacity: opts.opacity, visible: opts.visible, zIndex: opts.zIndex, legend,
    },
    spec,
  );
}

/** 等值线 / 等值面：填色带 + 等值线 + 标注三层原生渲染 */
export function addMapLibreIsoline(
  layers: MapLibreLayerManager,
  gridData: IsolineGridData,
  opts: IsolineOptions = {},
): MapLibreLayerRecord {
  const id = opts.id ?? nextId('isoline');
  const result = computeIsolines(gridData, opts);
  const bandFeatures: GeoJsonFeature[] = (opts.bands === false ? [] : result.bands).flatMap((b, bi) =>
    b.polygons.map((poly, pi) => ({
      type: 'Feature' as const,
      id: `band-${bi}-${pi}`,
      geometry: { type: 'Polygon' as const, coordinates: [[...poly, poly[0]]] },
      properties: { level: b.level, min: b.min, max: b.max, color: b.color },
    })),
  );
  const lineFeatures: GeoJsonFeature[] = result.lines.map((l, i) => ({
    type: 'Feature', id: `iso-${i}`,
    geometry: { type: 'LineString', coordinates: l.coordinates },
    properties: { level: l.level },
  }));
  const labelFeatures: GeoJsonFeature[] = (opts.showLabels === false ? [] : result.labels).map((l, i) => ({
    type: 'Feature', id: `iso-label-${i}`,
    geometry: { type: 'Point', coordinates: l.coordinate },
    properties: { level: l.level, label: String(l.level) },
  }));
  const sourceId = `wgs-s-${id}`;
  const mlLayers: Array<Record<string, unknown>> = [];
  const common = { source: sourceId, minzoom: 0, maxzoom: 24 };
  if (bandFeatures.length) {
    mlLayers.push({
      id: `wgs-l-${id}-bands`, type: 'fill', ...common,
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': opts.fillOpacity ?? 0.45 },
    });
  }
  if (lineFeatures.length) {
    mlLayers.push({
      id: `wgs-l-${id}-lines`, type: 'line', ...common,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': opts.lineColor ?? '#1e3a8a', 'line-width': opts.lineWidth ?? 1.5 },
    });
  }
  if (labelFeatures.length) {
    mlLayers.push({
      id: `wgs-l-${id}-labels`, type: 'symbol', ...common,
      layout: { 'text-field': ['get', 'label'], 'text-size': 11 },
      paint: { 'text-color': opts.lineColor ?? '#1e3a8a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    });
  }
  opts.onSuccess?.({
    id, legend: result.legend, count: result.lines.length, total: result.levels.length,
  });
  return layers.register(
    {
      id, name: opts.name ?? '等值线', type: 'isoline',
      opacity: opts.opacity, visible: opts.visible, zIndex: opts.zIndex, legend: result.legend,
    },
    {
      sources: [[sourceId, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [...bandFeatures, ...lineFeatures, ...labelFeatures] } as never,
      }]],
      layers: mlLayers,
    },
  );
}

export { styleToPaint };
