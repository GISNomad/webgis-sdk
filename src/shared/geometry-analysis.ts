/**
 * 几何分析纯逻辑（–）
 * 基于 turf 的 GeoJSON 运算，零引擎依赖，可跨 OL / Leaflet / MapLibre 复用。
 */

import turfBuffer from '@turf/buffer';
import turfIntersect from '@turf/intersect';
import turfUnion from '@turf/union';
import turfDifference from '@turf/difference';
import turfBooleanIntersects from '@turf/boolean-intersects';
import turfCircle from '@turf/circle';
import turfDistance from '@turf/distance';
import type { Feature, FeatureCollection, Geometry, Polygon, MultiPolygon, Position } from 'geojson';

import type { GeoJsonFeature, LngLat } from '../types/common';
import type {
  BufferOptions,
  GeoJsonFeatureCollection,
  GeoJsonGeometry,
  NearestPointOptions,
  NearestPointResult,
  SpatialQueryOptions,
} from '../types/analysis';

type TurfFeature = Feature<Geometry | null, Record<string, unknown>>;
type PolygonFeature = Feature<Polygon | MultiPolygon, Record<string, unknown>>;

/** SDK 简化 GeoJSON 几何 → 标准 GeoJSON Geometry */
export function toTurfGeometry(g: GeoJsonGeometry): Geometry {
  if (g.type === 'GeometryCollection') {
    return {
      type: 'GeometryCollection',
      geometries: (g.geometries ?? []).map((x) => toTurfGeometry(x as GeoJsonGeometry)),
    };
  }
  return { type: g.type, coordinates: g.coordinates as Position | Position[] | Position[][] | Position[][][] } as unknown as Geometry;
}

export function asTurfFeature(f: GeoJsonFeature): TurfFeature {
  return {
    type: 'Feature',
    ...(f.id !== undefined ? { id: f.id } : {}),
    geometry: f.geometry ? toTurfGeometry(f.geometry) : null,
    properties: (f.properties ?? {}) as Record<string, unknown>,
  };
}

export function fromTurfFeature(f: Feature | null | undefined): GeoJsonFeature | null {
  if (!f) return null;
  return {
    type: 'Feature',
    ...(f.id !== undefined ? { id: f.id } : {}),
    geometry: f.geometry ? (f.geometry as unknown as GeoJsonGeometry) : null,
    properties: (f.properties ?? {}) as Record<string, unknown>,
  };
}

export function toFeatureCollection(features: Array<GeoJsonFeature | null | undefined>): GeoJsonFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.filter((f): f is GeoJsonFeature => Boolean(f)),
  };
}

/** 递归收集几何中所有坐标点（EPSG:4326） */
export function collectPositions(geom: GeoJsonGeometry | null | undefined): LngLat[] {
  if (!geom) return [];
  if (geom.type === 'GeometryCollection') {
    return (geom.geometries ?? []).flatMap((g) => collectPositions(g as GeoJsonGeometry));
  }
  const out: LngLat[] = [];
  const walk = (v: unknown): void => {
    if (!Array.isArray(v)) return;
    if (typeof v[0] === 'number' && typeof v[1] === 'number') {
      out.push([v[0], v[1]]);
      return;
    }
    for (const child of v) walk(child);
  };
  walk(geom.coordinates);
  return out;
}

/** 缓冲区分析 */
export function analyzeBuffer(
  geometry: GeoJsonGeometry,
  distance: number,
  opts: BufferOptions = {},
): GeoJsonFeatureCollection {
  const units = opts.units ?? 'kilometers';
  const steps = opts.steps ?? 16;
  const result = turfBuffer(toTurfGeometry(geometry) as never, distance, { units, steps }) as
    | Feature<Polygon | MultiPolygon>
    | FeatureCollection<Polygon | MultiPolygon>
    | undefined;
  if (!result) return toFeatureCollection([]);
  const features = result.type === 'FeatureCollection' ? result.features : [result];
  return toFeatureCollection(features.map((f, i) => ({
    ...fromTurfFeature(f)!,
    properties: { ...(f.properties ?? {}), analysis: 'buffer', distance, units, index: i },
  })));
}

/** 生成查询用圆多边形（GeoJSON 4326） */
export function buildCircleGeometry(center: LngLat, radius: number, opts: SpatialQueryOptions = {}): GeoJsonGeometry {
  const poly = turfCircle(center, radius, { units: opts.units ?? 'meters', steps: opts.steps ?? 64 });
  return poly.geometry as unknown as GeoJsonGeometry;
}

/** 判断要素是否与查询几何相交（含点在多边形内、线/面相交） */
export function featureIntersects(f: GeoJsonFeature, query: GeoJsonGeometry): boolean {
  if (!f.geometry) return false;
  try {
    return turfBooleanIntersects(asTurfFeature(f), toTurfGeometry(query));
  } catch {
    const positions = collectPositions(f.geometry);
    const queryPos = collectPositions(query);
    if (!positions.length || !queryPos.length) return false;
    const qLon = queryPos.map((p) => p[0]);
    const qLat = queryPos.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...qLon), Math.max(...qLon), Math.min(...qLat), Math.max(...qLat)];
    return positions.some(([x, y]) => x >= minX && x <= maxX && y >= minY && y <= maxY);
  }
}

/** 几何布尔运算（turf 7 接收 FeatureCollection） */
export function analyzeGeometryOp(
  op: 'clip' | 'intersect' | 'union' | 'difference',
  a: GeoJsonGeometry,
  b: GeoJsonGeometry,
  props: Record<string, unknown> = {},
): GeoJsonFeatureCollection {
  const ga = toTurfGeometry(a);
  const gb = toTurfGeometry(b);
  const isPolygon = (g: Geometry): g is Polygon | MultiPolygon => g.type === 'Polygon' || g.type === 'MultiPolygon';
  const fa: TurfFeature = { type: 'Feature', properties: {}, geometry: ga };
  const fb: TurfFeature = { type: 'Feature', properties: {}, geometry: gb };
  if (!isPolygon(ga) || !isPolygon(gb)) {
    if (op === 'clip' || op === 'intersect') {
      return turfBooleanIntersects(fa, fb)
        ? toFeatureCollection([{ type: 'Feature', geometry: a, properties: { ...props, analysis: op } }])
        : toFeatureCollection([]);
    }
    return toFeatureCollection([{
      type: 'Feature',
      geometry: a,
      properties: { ...props, analysis: op, note: '非面几何不支持该运算，已原样返回' },
    }]);
  }
  const fc: FeatureCollection<Polygon | MultiPolygon> = {
    type: 'FeatureCollection',
    features: [fa as PolygonFeature, fb as PolygonFeature],
  };
  const result = op === 'union' ? turfUnion(fc) : op === 'difference' ? turfDifference(fc) : turfIntersect(fc);
  return toFeatureCollection([fromTurfFeature(result)]);
}

/** 最近要素（按点到要素所有顶点的球面距离取最小） */
export function findNearestFeature(
  point: LngLat,
  features: Array<{ feature: GeoJsonFeature; layerId?: string }>,
  opts: NearestPointOptions = {},
): NearestPointResult | null {
  const units = opts.units ?? 'kilometers';
  let best: NearestPointResult | null = null;
  for (const item of features) {
    const positions = collectPositions(item.feature.geometry);
    let localDist = Infinity;
    let localPos: LngLat | null = null;
    for (const pos of positions) {
      const d = turfDistance(point, pos, { units });
      if (d < localDist) {
        localDist = d;
        localPos = pos;
      }
    }
    if (localPos && (!best || localDist < best.distance)) {
      best = { feature: item.feature, distance: localDist, coordinates: localPos, layerId: item.layerId };
    }
  }
  return best;
}
