/**
 * OL 引擎几何输入/输出桥接：WKT ↔ GeoJSON（EPSG:4326）
 * 供 几何分析与 分级填色复用
 */

import GeoJSONFormat from 'ol/format/GeoJSON';
import WKTFormat from 'ol/format/WKT';
import type { FeatureLike } from 'ol/Feature';
import Geometry from 'ol/geom/Geometry';

import { SdkError, type GeoJsonFeature } from '../../types';
import type { GeoJsonFeatureCollection, GeoJsonGeometry, GeoJsonInput } from '../../types';
import { toFeatureCollection } from '../../shared/geometry-analysis';

const GEOJSON = new GeoJSONFormat();
const WKT = new WKTFormat();

const GEOMETRY_TYPES = new Set([
  'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection',
]);

/** 地图视图几何（EPSG:3857）→ 经纬度 GeoJSON（EPSG:4326） */
export function olGeometryToGeoJson(geometry: Geometry): GeoJsonGeometry {
  return GEOJSON.writeGeometryObject(geometry, {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  }) as unknown as GeoJsonGeometry;
}

/** 经纬度 GeoJSON（EPSG:4326）→ 地图视图几何（EPSG:3857） */
export function geoJsonToOlGeometry(geometry: GeoJsonGeometry): Geometry {
  return GEOJSON.readGeometry(geometry as never, {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  })!;
}

/** WKT（EPSG:4326）→ GeoJSON 几何（EPSG:4326，不做投影变换） */
export function wktToGeoJson(wkt: string): GeoJsonGeometry {
  try {
    const geom = WKT.readGeometry(wkt.trim(), {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:4326',
    });
    return GEOJSON.writeGeometryObject(geom, { dataProjection: 'EPSG:4326' }) as unknown as GeoJsonGeometry;
  } catch (err) {
    throw new SdkError('INVALID_CONFIG', `WKT 解析失败：${(err as Error)?.message ?? String(err)}`, { cause: err });
  }
}

export function geoJsonToWkt(geometry: GeoJsonGeometry): string {
  return WKT.writeGeometry(geoJsonToOlGeometry(geometry), {
    dataProjection: 'EPSG:4326',
    featureProjection: 'EPSG:3857',
  });
}

/** 将 OL 要素完整转成带坐标的 SDK GeoJSON 要素（EPSG:4326） */
export function olFeatureToGeoJson(f: FeatureLike): GeoJsonFeature {
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f.getProperties())) {
    if (!(v instanceof Geometry)) props[k] = v;
  }
  const geom = f.getGeometry();
  return {
    type: 'Feature',
    ...(f.getId() !== undefined ? { id: f.getId() as string | number } : {}),
    geometry: geom ? olGeometryToGeoJson(geom as Geometry) : null,
    properties: props,
  };
}

/** 统一解析 WKT 字符串 / GeoJSON 字符串 / 几何对象 / Feature / FeatureCollection */
export function parseGeometryInput(input: GeoJsonInput): GeoJsonGeometry {
  let raw: unknown = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      try {
        raw = JSON.parse(trimmed);
      } catch (err) {
        throw new SdkError('INVALID_CONFIG', `GeoJSON 解析失败：${(err as Error).message}`, { cause: err });
      }
    } else {
      return wktToGeoJson(trimmed);
    }
  }
  if (!raw || typeof raw !== 'object') {
    throw new SdkError('INVALID_CONFIG', '几何输入无效：需要 WKT 字符串或 GeoJSON 对象');
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.type === 'string' && GEOMETRY_TYPES.has(obj.type)) {
    return obj as unknown as GeoJsonGeometry;
  }
  if (obj.type === 'Feature') {
    const g = obj.geometry as GeoJsonGeometry | null;
    if (!g) throw new SdkError('INVALID_CONFIG', 'GeoJSON Feature 缺少 geometry');
    return g;
  }
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    const geoms = (obj.features as Array<{ geometry?: GeoJsonGeometry }>)
      .map((f) => f.geometry)
      .filter((g): g is GeoJsonGeometry => Boolean(g));
    if (!geoms.length) throw new SdkError('INVALID_CONFIG', 'FeatureCollection 中没有有效几何');
    return geoms.length === 1 ? geoms[0] : { type: 'GeometryCollection', geometries: geoms };
  }
  throw new SdkError('INVALID_CONFIG', `不支持的几何输入类型：${String(obj.type)}`);
}

/** 将分析结果归一化为 FeatureCollection */
export function normalizeResultFeatures(result: unknown): GeoJsonFeatureCollection {
  if (result && typeof result === 'object') {
    const obj = result as Record<string, unknown>;
    if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
      return toFeatureCollection(obj.features as GeoJsonFeature[]);
    }
    if (obj.type === 'Feature') {
      return toFeatureCollection([obj as unknown as GeoJsonFeature]);
    }
  }
  return toFeatureCollection([]);
}
