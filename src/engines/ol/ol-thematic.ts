/**
 * E4/E5/E6 专题图 OpenLayers 特征构造：把 shared/thematic-core 的纯几何结果转为 OL Feature 与样式规则
 */

import Feature from 'ol/Feature';
import type Geometry from 'ol/geom/Geometry';
import Polygon from 'ol/geom/Polygon';
import MultiPolygon from 'ol/geom/MultiPolygon';
import LineString from 'ol/geom/LineString';
import Point from 'ol/geom/Point';
import { fromLonLat } from 'ol/proj';

import type { LegendItem, StyleRuleFn } from '../../types';
import type {
  GridStatOptions,
  HexbinOptions,
  IsolineOptions,
  IsolineResult,
  ThematicPointInput,
} from '../../types/thematic';
import {
  classifyValues,
  computeGridStat,
  computeHexbin,
  computeIsolines,
  parseThematicPoints,
} from '../../shared/thematic-core';

const DEFAULT_GRID_COLORS = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'];
const DEFAULT_ISO_COLORS = ['#deebf7', '#9ecae1', '#6baed6', '#3182bd', '#08519c', '#08306b'];

type Coord = [number, number];

function projectRing(ring: readonly Coord[]): Coord[] {
  return ring.map(([lng, lat]): Coord => {
    const p = fromLonLat([lng, lat]);
    return [p[0], p[1]];
  });
}

function featureOf(geometry: Geometry, props: Record<string, unknown>): Feature<Geometry> {
  return new Feature<Geometry>({ geometry, ...props });
}

function polygonFeature(ring: readonly Coord[], props: Record<string, unknown>): Feature<Geometry> {
  return featureOf(new Polygon([projectRing(ring)]), props);
}

/** 2D 引擎的伪拉伸：按级别向东南偏移生成深色阴影面 */
function extrudedShadow(
  ring: readonly Coord[],
  offsetDeg: number,
  props: Record<string, unknown>,
): Feature<Geometry> {
  const shifted = ring.map(([lng, lat]) => [lng + offsetDeg, lat - offsetDeg * 0.7] as Coord);
  return polygonFeature(shifted, { ...props, kind: 'shadow' });
}

export interface ThematicLayerBuild {
  features: Feature<Geometry>[];
  style: StyleRuleFn;
  legend: LegendItem[];
  total: number;
  count: number;
}

/** E4 网格统计图层 */
export function buildGridStatLayer(
  bounds: [number, number, number, number],
  cellSize: number,
  data: ThematicPointInput,
  opts: GridStatOptions = {},
): ThematicLayerBuild {
  const points = parseThematicPoints(data, opts.valueField);
  const res = computeGridStat(bounds, cellSize, points, opts);
  const colors = opts.colors?.length ? [...opts.colors] : [...DEFAULT_GRID_COLORS];
  const shift = Math.min(res.cellSizeMeters, 2000) * 0.0000009;
  const features: Feature<Geometry>[] = [];
  for (const cell of res.cells) {
    const props = { kind: 'cell', level: cell.level, value: cell.value, count: cell.count };
    if (opts.extruded && cell.level >= 0) {
      features.push(extrudedShadow(cell.polygon, shift * (cell.level + 1) * 4, {
        level: cell.level,
        value: cell.value,
      }));
    }
    features.push(polygonFeature(cell.polygon, props));
  }
  const style: StyleRuleFn = (f) => {
    const p = f.properties ?? {};
    const level = Number(p.level ?? -1);
    if (p.kind === 'shadow') {
      return { type: 'fill', fillColor: '#0f172a', fillOutlineColor: '#0f172a', opacity: 0.22 };
    }
    return {
      type: 'fill',
      fillColor: level < 0 ? (opts.noDataColor ?? '#e5e7eb') : colors[Math.min(level, colors.length - 1)],
      fillOutlineColor: opts.outlineColor ?? '#94a3b8',
      opacity: opts.fillOpacity ?? 0.75,
    };
  };
  return { features, style, legend: res.classification.legend, total: res.total, count: res.cells.length };
}

/** E5 六边形聚合图层 */
export function buildHexbinLayer(
  data: ThematicPointInput,
  opts: HexbinOptions = {},
): ThematicLayerBuild {
  const points = parseThematicPoints(data, opts.valueField);
  const res = computeHexbin(points, opts);
  const colors = opts.colors?.length ? [...opts.colors] : [...DEFAULT_GRID_COLORS];
  const shift = Math.min(res.radius, 2000) * 0.0000012;
  const features: Feature<Geometry>[] = [];
  for (const cell of res.cells) {
    const props = { kind: 'cell', level: cell.level, value: cell.value, count: cell.count };
    if (opts.extruded && cell.level >= 0) {
      features.push(extrudedShadow(cell.polygon, shift * (cell.level + 1) * 4, {
        level: cell.level,
        value: cell.value,
      }));
    }
    features.push(polygonFeature(cell.polygon, props));
  }
  const style: StyleRuleFn = (f) => {
    const p = f.properties ?? {};
    const level = Number(p.level ?? -1);
    if (p.kind === 'shadow') {
      return { type: 'fill', fillColor: '#0f172a', fillOutlineColor: '#0f172a', opacity: 0.22 };
    }
    return {
      type: 'fill',
      fillColor: level < 0 ? (opts.noDataColor ?? '#e5e7eb') : colors[Math.min(level, colors.length - 1)],
      fillOutlineColor: opts.outlineColor ?? '#94a3b8',
      opacity: opts.fillOpacity ?? 0.75,
    };
  };
  return { features, style, legend: res.classification.legend, total: res.total, count: res.cells.length };
}

/** E6 等值线/等值面图层 */
export function buildIsolineLayer(
  grid: IsolineResult,
  opts: IsolineOptions = {},
): ThematicLayerBuild {
  const colors = opts.colors?.length ? [...opts.colors] : [...DEFAULT_ISO_COLORS];
  const lineColor = opts.lineColor ?? '#1e3a8a';
  const lineWidth = opts.lineWidth ?? 1.5;
  const features: Feature<Geometry>[] = [];
  for (const band of grid.bands) {
    const polygons = band.polygons.map((ring) => projectRing(ring));
    features.push(featureOf(
      new MultiPolygon(polygons.map((r) => [r])),
      { kind: 'band', level: band.level, label: band.level === 0 ? `< ${band.max}` : band.min === Number.NEGATIVE_INFINITY ? `< ${band.max}` : `≥ ${band.min}` },
    ));
  }
  for (const line of grid.lines) {
    if (line.coordinates.length < 2) continue;
    features.push(featureOf(
      new LineString(line.coordinates.map(([lng, lat]) => fromLonLat([lng, lat]))),
      { kind: 'line', level: line.level, label: String(line.level) },
    ));
  }
  for (const label of grid.labels) {
    features.push(featureOf(
      new Point(fromLonLat(label.coordinate)),
      { kind: 'label', level: label.level, label: String(label.level) },
    ));
  }
  const style: StyleRuleFn = (f) => {
    const p = f.properties ?? {};
    if (p.kind === 'label') {
      return {
        type: 'symbol',
        textField: String(p.label ?? ''),
        textColor: lineColor,
        textSize: 10,
        textHaloColor: '#ffffff',
        textHaloWidth: 2,
      };
    }
    if (p.kind === 'line') {
      const level = Number(p.level ?? 0);
      return { type: 'line', lineColor, lineWidth: level % 3 === 0 ? lineWidth * 1.5 : lineWidth };
    }
    const level = Number(p.level ?? 0);
    return {
      type: 'fill',
      fillColor: colors[level % colors.length],
      fillOutlineColor: 'rgba(100,116,139,0.25)',
      opacity: opts.fillOpacity ?? 0.45,
    };
  };
  return { features, style, legend: grid.legend, total: grid.lines.length, count: features.length };
}

/** 便捷入口：由规则栅格直接构造等值线图层 */
export function buildIsolineFromGrid(
  data: Parameters<typeof computeIsolines>[0],
  opts: IsolineOptions = {},
): ThematicLayerBuild {
  return buildIsolineLayer(computeIsolines(data, opts), opts);
}

/** 便捷入口：按分位数生成色阶（供独立的等值线数值表复用） */
export function thematicColors(values: readonly number[], opts: GridStatOptions = {}): LegendItem[] {
  return classifyValues(values, opts).legend;
}
